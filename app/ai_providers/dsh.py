"""Run one DSH turn from the same approved transcript as Codex, in an empty profile."""
import json
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import time

import engine
import model_selection

CANCELLED = '已停止 DSH，本轮未保存。'
FAILED = 'DSH 未完成请求，请核对桌面版登录、模型权限和网络。'


def choices(route, view):
    """Project just the public model metadata. Discovery alone grants no extra capabilities."""
    info = route['info']
    if view['managed']:
        rows = [dict(id=info['model'])]
    else:
        rows = model_selection.service_of(route)['models']
    result = []
    for row in rows:
        levels = ['default']
        offered = row.get('reasoningEfforts')
        if isinstance(offered, list):
            for item in offered:
                name = item.get('id') if isinstance(item, dict) else item
                if isinstance(name, str) and re.fullmatch(r'[a-z][a-z0-9_-]{0,31}', name) and name not in levels:
                    levels.append(name)
        if row['id'] == info['model'] and info.get('reasoningEffort') not in (None, *levels):
            levels.append(info['reasoningEffort'])
        result.append(dict(id=row['id'], efforts=levels, effort='default'))
    return dict(id='dsh', name='DSH', models=result, model=info['model'], revision=view['revision'])


def catalog():
    try:
        route, view, _ = model_selection.snapshot()
        return choices(route, view)
    except (ValueError, OSError):
        return dict(id='dsh', name='DSH', models=[], error='未读取到 DSH 的模型，请在「DSH 核心」检查配置。')


def resolve(context):
    route, view, _ = model_selection.snapshot()
    catalog = choices(route, view)
    name, level = context['model'], context['effort']
    item = next((m for m in catalog['models'] if m['id'] == name), None)
    if not item or level not in item['efforts']:
        raise ValueError('该 DSH 型号或推理强度不可用，请刷新后重新选择。')
    if context.get('revision', view['revision']) != view['revision']:
        raise ValueError(model_selection.STALE)
    info = route['info']
    if not view['managed']:
        service = model_selection.service_of(route)
        service['models'] = [m for m in service['models'] if m['id'] == name]
    default = next(p['config'] for p in route['patch'] if p.get('id') == 'agent-default-model')
    for target in (info, default):
        if name != target['model']:
            target['model'] = name
            target.pop('reasoningEffort', None)
        if level != 'default':
            target['reasoningEffort'] = level
    info['backend'] = 'dsh'
    persona = context['instructions']
    route.update(backend='dsh', knowledge=context['scene'] == 'knowledge')
    route['patch'].append(dict(id='system-prompt', config=dict(personaPrefix=persona)))
    route['patch'].extend(dict(id=k, disabled=True) for k in engine.DISABLED)
    if route['knowledge']:
        route['patch'].append(dict(insert=[dict(id='knowledge-tool', name=str(engine.BASE/'knowledge-tool.cjs'))]))
    return route, persona


def complete(route, prompt, cancel, progress, tool=None):
    if route['knowledge'] != (tool is not None):
        raise ValueError('知识工具与预览不符，请重新预览。')
    with tempfile.TemporaryDirectory(prefix='symbio-panel-') as temp:
        base = Path(temp)
        work = base/'work'
        work.mkdir()
        command, env = engine.headless_command(route, base)
        command.insert(-1, '--json')
        try:
            if tool:
                env.update(tool.start(base))
                prompt = tool.prepare_prompt(prompt)
            if cancel.is_set():
                raise ValueError(CANCELLED)
            return stream(command, env, work, prompt, cancel, progress, timeout=2250 if tool else 330)
        except (OSError, subprocess.SubprocessError, UnicodeError):
            raise ValueError(FAILED) from None
        finally:
            if tool:
                tool.close()


def stream(command, env, work, prompt, cancel, progress, *, timeout):
    # A blocked stdout read must still be cancellable before the first token arrives.
    with subprocess.Popen(command, cwd=work, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, text=True, encoding='utf-8') as proc:
        done = threading.Event()
        expired = threading.Event()

        def interrupt():
            until = time.monotonic() + timeout
            while not done.wait(.1):
                if cancel.is_set() or time.monotonic() >= until:
                    if not cancel.is_set():
                        expired.set()
                    if proc.poll() is None:
                        proc.kill()
                    return

        monitor = threading.Thread(target=interrupt, daemon=True)
        monitor.start()
        final = None
        try:
            try:
                proc.stdin.write(prompt)
                proc.stdin.close()
            except BrokenPipeError:
                pass
            for line in proc.stdout:
                try:
                    event = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(event, dict):
                    continue
                if event.get('type') == 'text' and isinstance(event.get('text'), str):
                    progress(event['text'])
                elif event.get('type') == 'final':
                    final = event
            proc.wait()
        finally:
            done.set()
            monitor.join()
            if proc.poll() is None:
                proc.kill()
        if cancel.is_set():
            raise ValueError(CANCELLED)
        if expired.is_set():
            raise ValueError('DSH 等待超时，草稿已保留。')
        if (proc.returncode or not final or not isinstance(final.get('reason'), dict)
                or final['reason'].get('kind') != 'completed' or not isinstance(final.get('text'), str)):
            raise ValueError(FAILED)
        return final['text'].strip()
