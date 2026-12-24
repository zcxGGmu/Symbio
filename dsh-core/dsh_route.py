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

def load():
    if not DSH.is_file():raise ValueError('请先安装或恢复 DeepSeek Harness 桌面版。')
    entries=read_config(DESKTOP/'profiles/desktop/cordis.patch.yml')
    try:
        plugins={item['id']:item['config'] for item in entries if isinstance(item,dict)
                 and not item.get('disabled') and 'config' in item and 'id' in item}
        default=plugins['agent-default-model']
        provider=identifier(default['provider'])
        model=identifier(default['model'])
        if provider=='deepseek-account':
            raise ValueError('共生暂不支持 DSH 账号直连。请在 DSH 桌面版将已配置的 HTTPS 自定义服务（llm-pi-ai）设为默认模型，再重新打开共生。')
        original=plugins['llm-pi-ai']['providers'][provider]
        host=remote_host(original['baseURL'])
        keyname=original['apiKeyEnv']
        if not re.fullmatch('[A-Za-z_][A-Za-z_0-9]{0,127}',keyname):raise KeyError()
        selected=next(m for m in original['models'] if m['id']==model)
        safe_model={k:selected[k] for k in ('id','name','reasoningEfforts','contextWindow','maxTokens','reasoning','input') if k in selected}
        service=dict(api=identifier(original['api']),apiKeyEnv=keyname,baseURL=original['baseURL'],
                     displayName=host,models=[safe_model])
        choice=dict(provider=provider,model=model)
        if default.get('reasoningEffort'):choice['reasoningEffort']=identifier(default['reasoningEffort'])
    except (KeyError,TypeError,AttributeError,StopIteration):
        raise ValueError('请在 DSH 桌面版选择已配置的远程服务与默认模型。') from None
    credentials=DESKTOP/'.credentials.yaml'
    if not credentials.is_file():raise ValueError('请在 DSH 桌面版保存远程服务凭据。')
    patch=[dict(id='agent-default-model',config=choice),
           dict(id='llm-pi-ai',config=dict(providers={provider:service})),
           dict(id='credentials',disabled=False,config=dict(path=str(credentials)))]
    return dict(info=dict(choice,host=host,configured=True),patch=patch)

def web(session_root):
    route=load()
    # DSH Web writes login state in its own home. Only the model plugin
    # gets a separate, scoped desktop credential provider.
    model,service,creds=route['patch']
    scope={'credentials':'desktop-model'}
    creds.update(id='desktop-model-credentials',name='@deepseek-ai/dsh-credentials-local',isolate=scope)
    service.update(isolate=scope)
    route['patch']=[model,dict(insert=[creds]),service]
    # Standalone checkouts use the bundled template. Honor an existing
    # companion installation without requiring a second repository.
    components=read_config(WEB if WEB.is_file() else Path(__file__).with_name('remote.yml'))
    for entry in components:
        if entry['id']=='session-persistence-jsonl':
            entry['config']['root']=str(session_root)
    route['patch'].extend(components)
    return route

if __name__=='__main__':
    try:
        if len(sys.argv)!=3 or sys.argv[1]!='--web':raise ValueError('需要使用工作台启动。')
        print(json.dumps(web(sys.argv[2]),ensure_ascii=False))
    except ValueError as exc:
        print(str(exc),file=sys.stderr)
        sys.exit(1)
