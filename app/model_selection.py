"""A local model preference for the active DSH service. Never handles credentials."""
import hashlib
import json
import subprocess
import tempfile
import threading
from pathlib import Path
import dsh_route

_lock=threading.Lock()
_refresh=threading.Lock()
STALE='模型列表或服务已变化，请重新打开「DSH 核心」。'
FAILED='未能获取模型列表。请检查 DSH 服务的模型列表接口、授权与网络，原有选项已保留。'


def fingerprint(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True).encode()).hexdigest()


def clean_ids(items):
    ids={}
    if isinstance(items,list):
        for value in items[:1000]:
            try:ids[dsh_route.identifier(value)]=None
            except ValueError:continue
    return list(ids)


def settings_file():
    import desk
    return desk.DATA/'model-settings.json'


def read(scope):
    path=settings_file()
    try:
        data=json.loads(path.read_text(encoding='utf-8'))
    except FileNotFoundError:return [],''
    except (ValueError,OSError):
        raise ValueError('无法读取本机模型设置，请检查 model-settings.json。') from None
    if not isinstance(data,dict) or data.get('scope')!=scope:return [],''
    choice=data.get('choice')
    return clean_ids(data.get('ids')),dsh_route.identifier(choice) if choice else ''


def service_of(route):
    adapter=next(p for p in route['patch'] if p.get('id')=='llm-pi-ai')
    return adapter['config']['providers'][route['info']['provider']]


def selected(view,data):
    if data.get('revision')!=view['revision'] or view['managed']:raise ValueError(STALE)
    choice=data.get('model')
    if choice!='' and choice not in [m['id'] for m in view['models']]:
        raise ValueError('请选择当前 DSH 服务提供的模型。')
    return choice


def snapshot(web_scope=None,*,candidate=None):
    route=dsh_route.load(web_scope=web_scope,catalog=True)
    info=route['info']
    desktop=info['model']
    if info['provider']==dsh_route.ACCOUNT:
        if candidate is not None:raise ValueError(STALE)
        return route,dict(runtime=info,desktop=desktop,managed=True,revision=fingerprint(info)),{}
    service=service_of(route)
    scope=fingerprint([info['provider'],service['baseURL'],service['api'],service['apiKeyEnv']])
    ids,choice=read(scope)
    models={m['id']:m for m in service['models']}
    configured=set(models)
    # Discovery provides IDs, not a declaration of image or reasoning support.
    for mid in ids:
        models.setdefault(mid,dict(id=mid,name=mid,input=['text']))
    missing=bool(choice and choice not in models)
    if missing:
        # Never redirect scheduled jobs to a different model implicitly.
        models[choice]=dict(id=choice,name=choice,input=['text'])
    service['models']=list(models.values())
    prefs=dict(scope=scope,ids=ids,choice=choice)
    options=[dict(id=mid,image='image' in (m.get('input') or []),desktop=mid in configured)
             for mid,m in models.items()]
    view=dict(runtime=info,desktop=desktop,choice=choice,missing=missing,models=options,managed=False,
              revision=fingerprint([scope,info,service['models'],choice,missing]))
    if candidate is not None:choice=selected(view,candidate)
    if choice and choice!=desktop:
        default=next(p for p in route['patch'] if p.get('id')=='agent-default-model')['config']
        for obj in (info,default):
            obj['model']=choice
            obj.pop('reasoningEffort',None)
    return route,view,prefs


def resolve(candidate=None):
    route,view,_=snapshot(candidate=candidate)
    if not view['managed']:
        service=service_of(route)
        service['models']=[m for m in service['models'] if m['id']==route['info']['model']]
    return route


def discover(route,*,timeout=25):
    import engine
    service=service_of(route)
    config=dict(provider=route['info']['provider'],baseURL=service['baseURL'],api=service['api'])
    route['patch'].extend(dict(id=k,disabled=True) for k in engine.DISABLED)
    route['patch'].append(dict(insert=[dict(id='symbio-model-catalog',
        name=str(engine.BASE/'model-catalog.cjs'),config=config)]))
    with tempfile.TemporaryDirectory(prefix='symbio-catalog-') as temp:
        base=Path(temp)
        command,env=engine.headless_command(route,base)
        # Keep stdin open and empty: the extension exits without starting a chat.
        try:
            with subprocess.Popen(command,env=env,cwd=base,stdin=subprocess.PIPE,
                    stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) as proc:
                try:proc.wait(timeout=timeout)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    raise ValueError(FAILED) from None
            result=json.loads((base/'catalog.json').read_text(encoding='utf-8'))
        except (OSError,ValueError):
            raise ValueError(FAILED) from None
        ids=clean_ids(result.get('ids')) if isinstance(result,dict) else []
        if not ids:raise ValueError(FAILED)
        return ids


def save(view,**update):
    from native_host import atomic
    with _lock:
        _,current,prefs=snapshot()
        if current['revision']!=view['revision']:raise ValueError(STALE)
        prefs.update(update)
        atomic(settings_file(),json.dumps(prefs,ensure_ascii=False).encode())
        return snapshot()[1]


def prepare_native():
    # Populate DSH's own composer menu before constructing the Web profile.
    # A warm start, a multi-model desktop profile and account login stay offline.
    def needed(view,prefs):
        return not view['managed'] and not prefs['ids'] and len(view['models'])==1

    _,view,prefs=snapshot()
    if not needed(view,prefs):return ''
    with _refresh:
        route,view,prefs=snapshot()
        if not needed(view,prefs):return ''
        try:
            updated=save(view,ids=discover(route,timeout=9))
        except (OSError,ValueError):
            return '未能加载更多型号，已保留当前模型。可重新连接面板重试。'
        count=len(updated['models'])
        if count==1:return '当前服务仅列出一个型号。'
        return f'已加载 {count} 个型号。点输入框右下角的型号，再选「模型」即可切换。'


def action(data):
    route,view,_=snapshot()
    if data['op']=='modelCatalog':return view
    if view['managed']:raise ValueError('账号直连的模型由 DSH 管理。')
    if data.get('revision')!=view['revision']:raise ValueError(STALE)
    if data['op']=='modelRefresh':
        if not _refresh.acquire(False):raise ValueError('正在获取模型列表，请稍候。')
        try:return save(view,ids=discover(route))
        finally:_refresh.release()
    return save(view,choice=selected(view,data))
