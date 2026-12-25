"""Opt-in desktop clock. Authorization is local to this installation, never restored from backup."""
import json
import re
import threading

import desk
import engine
import invest_brief as brief
import invest_disclosure as disclosure
import invest_store as store
import native_host

LOCK = threading.RLock()
RUNNING = threading.Lock()
DEFAULT = dict(enabled=False, time='18:15', model='', last='', message='', updated='', sent='')


def file():
    path = desk.DATA/'投资'/'brief-clock.json'
    desk.check(not path.is_symlink() and not path.parent.is_symlink(), '简报设置路径异常。')
    return path


def config():
    try:
        obj = json.loads(file().read_text(encoding='utf-8'))
        if (isinstance(obj,dict) and type(obj.get('enabled')) is bool and
                re.fullmatch('[a-f0-9]{16}',obj.get('token','')) and
                all(isinstance(obj.get(k),str) for k in DEFAULT if k!='enabled') and
                (not obj['enabled'] or re.fullmatch('[a-f0-9]{64}',obj.get('route','')))):
            return obj
    except (OSError,ValueError,TypeError):
        pass
    return DEFAULT.copy()


def save(obj):
    obj['updated'] = store.clock().isoformat()
    native_host.atomic(file(),json.dumps(obj,ensure_ascii=False).encode())


def status():
    if getattr(desk.ZONE,'practice',False):
        return None
    with LOCK:
        current = config()
        return dict({k:current[k] for k in DEFAULT}, running=RUNNING.locked())


def model():
    route, _ = engine.scoped_profile({'op':'investBrief'})
    return dict(model=route['info']['model'], route=engine.digest('investBrief',{},route).hex())


def action(d):
    desk.check(not getattr(desk.ZONE,'practice',False), '仅正式库可以设置自动简报。')
    with LOCK:
        if d['op']=='investClockStatus':
            return status()
        if d['op']=='investClockPreview':
            return model()
        obj = config()
        enabled = d.get('enabled')
        desk.check(type(enabled) is bool, '请确认是否启用每日简报。')
        if enabled:
            value = d.get('time')
            desk.check(isinstance(value,str) and re.fullmatch(r'(?:1[789]|2[0-3]):[0-5]\d',value)
                       and value>='17:15','请选择 17:15 至 23:59 之间的时间。')
            current = model()
            desk.check(current['route']==d.get('route'), '服务或模型已有变化，请重新核对。')
            desk.check(not RUNNING.locked(), '请等待当前轮完成。')
            obj.update(current, time=value, last=obj['sent'], message='已开启，等待收盘后的检查。')
        else:
            obj.update(model='', route='', message='已关闭，已发出的请求仍会完成。')
        obj.update(enabled=enabled, token=desk.uid())
        save(obj)
        return status()


def update(setting, message, **fields):
    with LOCK:
        obj = config()
        desk.check(obj['enabled'] and obj.get('token')==setting['token'], '已停止自动简报。')
        obj.update(fields, message=message)
        save(obj)


def run(setting, day):
    desk.check(model()['route']==setting['route'],'服务或模型已变更，请重新开启自动简报。')
    data = store.snapshot()
    desk.check(data['stocks'],'请先在行情库添加股票。')
    if data['daily']['history'] and data['daily']['history'][0]['day']==day:
        update(setting,'今天已有简报，跳过重复生成。')
        return
    problems = []
    refreshed = False
    for s in data['stocks']:
        code = s['code']
        update(setting,'同步日线和披露　'+code)
        try:
            result = store.refresh(code, tracked=True)
            counts = disclosure.sync(code)
            refreshed |= bool(result['ok'] or counts['notices'])
            if not result['ok'] or counts['notices'] is None or counts['accounts'] is None:
                problems.append(code)
        except (OSError, ValueError):
            problems.append(code)
    desk.check(refreshed, '日线和公告均未能刷新，已跳过自动发送。')
    update(setting,'读取优先公告与财报原件…')
    brief.prepare()
    data = store.snapshot()
    daily = data['daily']
    desk.check(daily['day']==day, '已跨日，未发送。')
    if daily['history'] and daily['history'][0]['day']==day:
        update(setting,'今天已有简报，跳过重复生成。')
        return
    prepared = brief.compose(data)
    bundle, prompt, ctx = prepared
    if daily['history'] and daily['history'][0].get('marketKey')==bundle['marketKey'] and not any(
            x['file'] and not x['seen'] for x in daily['picks']):
        update(setting,'未发现新日线或未读原件，跳过模型调用。')
        return
    ctx['authorized'] = setting['route']
    ctx['incomplete'] = problems
    p = engine.preview(prompt,ctx)
    desk.check(p.get('ticket'),p['runtime'].get('error','模型暂不可用。'))
    update(setting,'正在由 DSH 研读公开材料…',sent=day)
    result = brief.generate(prepared,p['ticket'],automatic=True)
    update(setting, '已生成简报，共 '+str(len(result['findings']))+' 个问题。'+
           ('部分来源未更新，请查看覆盖范围。' if problems or result['missing'] else ''))


def check_due():
    if getattr(desk.ZONE,'practice',False) or not RUNNING.acquire(False):
        return
    try:
        with LOCK:
            setting = config()
            now = store.clock()
            day = str(now.date())
            if (not setting['enabled'] or now.strftime('%H:%M')<setting['time'] or
                    day in (setting['last'],setting['sent']) or engine.mutex.locked()):
                return
            update(setting,'开始收盘检查…',last=day)
        try:
            run(setting,day)
        except (ValueError,OSError) as exc:
            if config().get('token')==setting['token']:
                update(setting, str(exc)[:200] if isinstance(exc, ValueError) else '无法读写投资资料，请检查磁盘。')
    finally:
        RUNNING.release()


def watch(stopped):
    while not stopped.wait(45):
        try:
            check_due()
        except (OSError,ValueError,TypeError,KeyError):
            # A missing volume or incomplete setting never grants permission to send.
            continue
