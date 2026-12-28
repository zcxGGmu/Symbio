"""Opt-in desktop clock. Authorization is local to this installation, never restored from backup."""
import json
import re
import threading
import secrets
import time
from datetime import date, timedelta

import desk
import engine
import invest_brief as brief
import invest_disclosure as disclosure
import invest_store as store
import native_host

LOCK = threading.RLock()
RUNNING = threading.Lock()
PREVIEWS = {}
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


def consent(obj):
    # Detect drift in the approved settings. Keep transient run messages outside the snapshot.
    return brief.fingerprint({k:obj[k] for k in ('token','model','route','scope','time','start','until','budget')})


def active(obj):
    # Older open-ended grants must be reviewed before any automatic I/O.
    try:
        scope = obj['scope']
        codes = scope['codes']
        return (obj.get('consent')==consent(obj) and type(scope) is dict and set(scope)=={'codes','limit'} and type(codes) is list
                and 0 < len(codes) <= store.MAX_STOCKS and all(type(x) is str for x in codes)
                and codes==sorted(set(codes)) and type(scope['limit']) is int and 0<=scope['limit']<=brief.CAP
                and type(obj['budget']) is int and 0 < obj['budget'] <= 31
                and type(obj['spent']) is int and 0 <= obj['spent'] < obj['budget']
                and date.fromisoformat(obj['start']) <= store.clock().date() <= date.fromisoformat(obj['until'])
                <= date.fromisoformat(obj['start'])+timedelta(days=30))
    except (ValueError, TypeError, KeyError):
        return False


def status():
    if getattr(desk.ZONE,'practice',False):
        return None
    with LOCK:
        current = config()
        fields = {k:current[k] for k in DEFAULT}
        try:
            if current.get('consent')==consent(current):
                fields.update({k:current[k] for k in ('scope','budget','spent','until','start')})
        except KeyError:
            pass  # A legacy grant can be disabled, never expanded or reactivated silently.
        return dict(fields, running=RUNNING.locked(), review=current['enabled'] and not active(current))


def model():
    route, _ = engine.scoped_profile({'op':'investBrief'})
    return dict(model=route['info']['model'], route=engine.digest('investBrief',{},route).hex())


def terms(d):
    value, days, budget = d.get('time'), d.get('days'), d.get('budget')
    desk.check(isinstance(value,str) and re.fullmatch(r'(?:1[789]|2[0-3]):[0-5][0-9]',value)
               and value>='17:15','请选择 17:15 至 23:59 之间的时间。')
    desk.check(type(days) is int and type(budget) is int and 1<=budget<=days<=31,
               '授权 1 至 31 天，调用预算不得超过天数。')
    desk.check(type(d.get('scope')) is dict, '请明确选择自动简报范围。')
    scope = brief.selection(store.snapshot(),d['scope'])
    start = store.clock().date()
    return dict(time=value, scope=scope, start=str(start), until=str(start+timedelta(days=days-1)),
                budget=budget, **model())


def action(d):
    desk.check(not getattr(desk.ZONE,'practice',False), '仅正式库可以设置自动简报。')
    if d['op']=='investClockStatus':
        return status()
    preview = d['op']=='investClockPreview'
    if not preview:
        desk.check(type(d.get('enabled')) is bool, '请确认是否启用每日简报。')
    # Do not hold the settings lock across snapshot reads or provider resolution.
    if preview or d['enabled']:
        with LOCK:
            revision = config().get('token')
        proposal = terms(d)
    with LOCK:
        obj = config()
        if preview:
            desk.check(revision==obj.get('token'), '设置已变化，请重新核对。')
            key = secrets.token_urlsafe(24)
            if len(PREVIEWS)>=32:
                PREVIEWS.pop(next(iter(PREVIEWS)))
            PREVIEWS[key] = (time.monotonic()+600,revision,proposal)
            return dict(proposal,ticket=key)
        if d['enabled']:
            ticket = d.get('ticket')
            expires,version,expected = PREVIEWS.pop(ticket,(0,None,None)) if type(ticket) is str else (0,None,None)
            desk.check(expires>=time.monotonic() and version==obj.get('token') and proposal==expected
                       and proposal['route']==d.get('route'), '授权过期或设置、服务、模型已有变化，请重新核对。')
            desk.check(not RUNNING.locked(), '请等待当前轮完成。')
            obj.update(proposal, spent=0, last=obj['sent'], message='已开启，等待收盘后的检查。')
        else:
            obj = dict(DEFAULT, time=obj['time'], last=obj['last'], sent=obj['sent'],
                       message='已关闭，已发出的请求仍会完成。')
        obj.update(enabled=d['enabled'], token=desk.uid())
        if d['enabled']:
            obj['consent'] = consent(obj)
        save(obj)
        PREVIEWS.clear()
        return status()


def update(setting, message, **fields):
    with LOCK:
        obj = config()
        desk.check(obj['enabled'] and obj.get('token')==setting['token'], '已停止自动简报。')
        obj.update(fields, message=message)
        save(obj)


class Reauthorize(ValueError):
    """An explicit user decision is required before scheduling another check."""


def valid(setting, day):
    with LOCK:
        obj = config()
        desk.check(obj['enabled'] and obj.get('token')==setting['token'], '已停止自动简报。')
        desk.check(day==str(store.clock().date()) and active(obj), '授权到期或预算已用完，请重新核对。')
        desk.check(all(obj.get(k)==setting.get(k) for k in ('route','scope','time','budget','start','until','spent')),
                   '授权范围已变更，请重新核对。')
    try:
        route = model()['route']
    except (ValueError,OSError) as exc:
        raise Reauthorize('模型不可用，请重新核对自动授权。') from exc
    if route!=setting['route']:
        raise Reauthorize('服务或模型已变更，请重新开启自动简报。')


def reserve(setting, day):
    valid(setting, day)
    with LOCK:
        current = config()
        desk.check(current['sent']!=day and active(current), '今日已发送或授权已到期。')
        update(setting,'正在由 DSH 研读公开材料…',sent=day,spent=setting['spent']+1)


def run(setting, day):
    valid(setting,day)
    scope = setting['scope']
    data = store.snapshot()
    try:
        _, stocks, _ = brief.selected(data, scope)
    except ValueError as exc:
        raise Reauthorize('证券已移出，请重新核对自动授权。') from exc
    if any(h['day']==day and h.get('scope')==scope for h in data['daily']['history']):
        update(setting,'今天同范围已有简报，跳过重复生成。')
        return
    problems = []
    refreshed = False
    for s in stocks:
        code = s['code']
        update(setting,'同步日线和披露　'+code)
        valid(setting,day)
        try:
            result = store.refresh(code, tracked=True)
            refreshed |= bool(result['ok'])
        except (OSError, ValueError):
            problems.append(code)
            continue
        valid(setting,day)
        try:
            counts = disclosure.sync(code) if scope['limit'] else dict(notices=0, accounts=0)
            refreshed |= bool(counts['notices'])
            if not result['ok'] or counts['notices'] is None or counts['accounts'] is None:
                problems.append(code)
        except (OSError, ValueError):
            problems.append(code)
    desk.check(refreshed, '日线和公告均未能刷新，已跳过自动发送。')
    if scope['limit']:
        update(setting,'读取优先公告与财报原件…')
        brief.prepare(scope,lambda:valid(setting,day))
    data = store.snapshot()
    daily = data['daily']
    desk.check(daily['day']==day, '已跨日，未发送。')
    past = next((h for h in daily['history'] if h.get('scope')==scope),None)
    if past and past['day']==day:
        update(setting,'今天同范围已有简报，跳过重复生成。')
        return
    prepared = brief.compose(data,scope)
    bundle, prompt, ctx = prepared
    if past and past.get('marketKey')==bundle['marketKey'] and not any(
            x['file'] and not x['seen'] for x in brief.selected(data,scope)[2]):
        update(setting,'未发现新日线或未读原件，跳过模型调用。')
        return
    ctx['authorized'] = setting['route']
    ctx['incomplete'] = problems
    valid(setting,day)
    p = engine.preview(prompt,ctx)
    if not p.get('ticket'):
        raise Reauthorize('模型暂不可用，请重新核对自动授权。')
    result = brief.generate(prepared,p['ticket'],automatic=True,reserve=lambda:reserve(setting,day))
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
            if not setting['enabled'] or day in (setting['last'],setting['sent']):
                return
            if not active(setting):
                update(setting,'授权已到期、次数已用完或旧设置待复核，请重新授权。',last=day,enabled=False)
                return
            if now.strftime('%H:%M')<setting['time'] or engine.mutex.locked():
                return
            update(setting,'开始收盘检查…',last=day)
        try:
            run(setting,day)
        except (ValueError,OSError) as exc:
            with LOCK:
                if config().get('token')==setting['token']:
                    message = str(exc)[:200] if isinstance(exc, ValueError) else '无法读写投资资料，请检查磁盘。'
                    update(setting,message,enabled=not isinstance(exc,Reauthorize))
    finally:
        RUNNING.release()


def watch(stopped):
    while not stopped.wait(45):
        try:
            check_due()
        except (OSError,ValueError,TypeError,KeyError):
            # A missing volume or incomplete setting never grants permission to send.
            continue
