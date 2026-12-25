"""Select the active DSH desktop provider. Only DSH itself opens its credential store."""
import ipaddress
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

DSH = Path('/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh')
DESKTOP = Path.home()/'.dsh'
WEB = Path(__file__).resolve().parent.parent/'luanyujia-workbench'/'12-源码照搬'/'macOS'/'remote.yml'

def read_config(path):
    try:
        import yaml
        return yaml.safe_load(path.read_text(encoding='utf-8'))
    except ImportError:
        raise ValueError('系统 Python 缺少 PyYAML。仍可本地整理资料。') from None
    except Exception:
        raise ValueError('无法读取 DSH 配置，请检查桌面版及场景配置。') from None

def identifier(value):
    if not isinstance(value,str) or not re.fullmatch(r'[\w][\w./:+-]{0,149}',value):
        raise ValueError('DSH 模型或提供商标识无效。')
    return value

def remote_host(url):
    parsed=urlsplit(url)
    host=(parsed.hostname or '').lower().rstrip('.')
    invalid='DSH 需要启用 HTTPS 远程模型，已停止调用。'
    if (parsed.scheme!='https' or parsed.username is not None or parsed.password is not None
        or parsed.query or parsed.fragment or not host or '\\' in url or any(c.isspace() for c in url)
        or host.endswith(('.localhost','.local','.internal','.lan'))):
        raise ValueError(invalid)
    try: addr=ipaddress.ip_address(host)
    except ValueError:
        if not re.fullmatch(r'[a-z0-9.-]+\.[a-z]{2,63}',host):raise ValueError(invalid)
    else:
        if not addr.is_global:raise ValueError(invalid)
    return host

ACCOUNT = 'deepseek-account'
ACCOUNT_ROUTE = 'llm-deepseek-account'
ACCOUNT_API = 'https://api.deepseek.com'
ACCOUNT_LOGIN = '请在 DeepSeek Harness 桌面版登录 DeepSeek 账号，确认默认模型可用，再回到共生重新连接。'

def account_patch(entries, credentials, scope):
    # Do not reinterpret a private deployment as an official DeepSeek login.
    endpoints={'inferenceOrigin':ACCOUNT_API,'platformOrigin':'https://platform.deepseek.com',
               'baseURL':ACCOUNT_API+'/anthropic'}
    for entry in entries:
        if not isinstance(entry,dict) or entry.get('id') not in (
                ACCOUNT,ACCOUNT_ROUTE,'deepseek-auth','authorization','credentials'):
            continue
        if entry.get('disabled'):
            raise ValueError('DSH 桌面版已停用账号服务，请检查登录状态与默认模型。')
        config=entry.get('config') or {}
        if not isinstance(config,dict) or any(
                name in config and str(config[name]).rstrip('/')!=value for name,value in endpoints.items()):
            raise ValueError('账号直连仅支持 DeepSeek 官方服务，请在 DSH 桌面版核对账号服务地址。')
    if not credentials.is_file():
        raise ValueError(ACCOUNT_LOGIN)
    # DSH reads its own login record. Web authentication, tools and settings
    # stay on their disposable profile. Headless disables authorization and
    # the account service by default, so explicitly mount both dependencies.
    # Cordis resolves the account service in the calling model plugin's
    # context as well as in deepseek-auth. Both must see the same scope.
    consumer={'deepseekAuth':scope,'deepseekAccount':scope}
    return [
        dict(insert=[dict(id=scope+'-credentials',name='@deepseek-ai/dsh-credentials-local',
                          isolate={'credentials':scope},config=dict(path=str(credentials)))]),
        dict(id='authorization',disabled=False,isolate={'credentials':scope,'authorization':scope}),
        dict(id=ACCOUNT,disabled=False,isolate={'credentials':scope,'authorization':scope,'deepseekAccount':scope},
             config=dict(inferenceOrigin=ACCOUNT_API,platformOrigin='https://platform.deepseek.com')),
        dict(id='deepseek-auth',disabled=False,isolate=consumer.copy()),
        dict(id=ACCOUNT_ROUTE,disabled=False,isolate=consumer.copy(),
             config=dict(baseURL=ACCOUNT_API+'/anthropic')),
        dict(id='llm-pi-ai',disabled=True),
    ]

def load(web_scope=None, *, catalog=False):
    if not DSH.is_file():raise ValueError('请先安装或恢复 DeepSeek Harness 桌面版。')
    entries=read_config(DESKTOP/'profiles/desktop/cordis.patch.yml')
    credentials=DESKTOP/'.credentials.yaml'
    try:
        plugins={item['id']:item['config'] for item in entries if isinstance(item,dict)
                 and not item.get('disabled') and 'config' in item and 'id' in item}
        default=plugins['agent-default-model']
        provider=identifier(default['provider'])
        model=identifier(default['model'])
        choice=dict(provider=provider,model=model)
        if default.get('reasoningEffort'):choice['reasoningEffort']=identifier(default['reasoningEffort'])
        model_entry=dict(id='agent-default-model',config=choice)
        if provider==ACCOUNT:
            patch=[model_entry]+account_patch(entries,credentials,web_scope or 'symbio-headless')
            return dict(info=dict(choice,host=remote_host(ACCOUNT_API),configured=True),patch=patch)
        original=plugins['llm-pi-ai']['providers'][provider]
        host=remote_host(original['baseURL'])
        keyname=original['apiKeyEnv']
        if not re.fullmatch('[A-Za-z_][A-Za-z_0-9]{0,127}',keyname):raise KeyError()
        selected=next(m for m in original['models'] if isinstance(m,dict) and m.get('id')==model)
        fields=('id','name','reasoningEfforts','contextWindow','maxTokens','reasoning','input')
        models={model:{k:selected[k] for k in fields if k in selected}}
        if catalog:
            for row in original['models']:
                if not isinstance(row,dict):continue
                try:mid=identifier(row.get('id'))
                except ValueError:continue
                models.setdefault(mid,{k:row[k] for k in fields if k in row})
        service=dict(api=identifier(original['api']),apiKeyEnv=keyname,baseURL=original['baseURL'],
                     displayName=host,models=list(models.values()))
    except (KeyError,TypeError,AttributeError,StopIteration):
        raise ValueError('请在 DSH 桌面版选择已配置的远程服务与默认模型。') from None
    if not credentials.is_file():raise ValueError('请在 DSH 桌面版保存远程服务凭据。')
    adapter=dict(id='llm-pi-ai',config=dict(providers={provider:service}))
    creds=dict(id='credentials',disabled=False,config=dict(path=str(credentials)))
    if web_scope:
        scope={'credentials':web_scope}
        creds.update(id=web_scope+'-credentials',name='@deepseek-ai/dsh-credentials-local',isolate=scope)
        adapter.update(isolate=scope)
        patch=[model_entry,dict(insert=[creds]),adapter]
    else:
        patch=[model_entry,adapter,creds]
    patch.append(dict(id=ACCOUNT_ROUTE,disabled=True))
    return dict(info=dict(choice,host=host,configured=True),patch=patch)

def web(session_root):
    route=load(web_scope='desktop-model')
    # Standalone checkouts use the bundled template. Honor an existing
    # companion installation without requiring a second repository.
    components=read_config(WEB if WEB.is_file() else Path(__file__).with_name('remote.yml'))
    for entry in components:
        if entry['id']=='session-persistence-jsonl':
            entry['config']['root']=str(session_root)
    # Older companion templates disabled the account provider unconditionally.
    route['patch'].extend(entry for entry in components if entry.get('id')!=ACCOUNT_ROUTE)
    return route

if __name__=='__main__':
    try:
        if len(sys.argv)!=3 or sys.argv[1]!='--web':raise ValueError('需要使用工作台启动。')
        print(json.dumps(web(sys.argv[2]),ensure_ascii=False))
    except ValueError as exc:
        print(str(exc),file=sys.stderr)
        sys.exit(1)
