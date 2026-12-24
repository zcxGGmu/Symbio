"""Run a native DSH conversation in a private scratch profile; persist only successful turns."""
import base64
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import engine

ID=re.compile('session-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}')
# DSH encodes non-ASCII UTF-16 units as ~XXXX and truncates its slug at
# 251 characters, occasionally in the middle of the final escape.
BUCKET=re.compile(r'(?=.{1,255}\Z)(?!\.{1,2}\Z)(?:[A-Za-z0-9_.-]+'
                  r'|--(?:[A-Za-z0-9_.-]|~[0-9A-F]{4})+--'
                  r'|(?=.{255}\Z)--(?:[A-Za-z0-9_.-]|~[0-9A-F]{4})*~[0-9A-F]{0,3}--)')
FILENAME='session.v4.jsonl.zstd'
MAX_ARCHIVE=6000000

def workspace():
    # DSH requires the same cwd on resume. Each run mounts only its own
    # session log in a separate temporary DSH_HOME, never the user's files.
    path=Path(tempfile.gettempdir()).resolve()/('symbio-dialogue-'+str(os.getuid()))
    path.mkdir(mode=0o700,exist_ok=True)
    if path.is_symlink() or not path.is_dir() or path.stat().st_uid!=os.getuid() or path.stat().st_mode & 0o077:
        raise ValueError('会话工作目录不可用，请检查本机临时目录。')
    return path

def restore(base,native):
    sid=native['id']
    bucket=native['bucket']
    if not ID.fullmatch(sid) or not BUCKET.fullmatch(bucket) or bucket in ('.','..'):
        raise ValueError('会话身份校验失败。')
    dest=base/bucket/sid/FILENAME
    dest.parent.mkdir(parents=True)
    dest.write_bytes(base64.b64decode(native['archive'],validate=True))
    return sid

def run(route,prompt,native,progress):
    with tempfile.TemporaryDirectory(prefix='symbio-turn-') as temp:
        root=Path(temp)
        patch=root/'profile.yml'
        patch.write_text(json.dumps(route['patch'],ensure_ascii=False),encoding='utf-8')
        env=dict(PATH='/usr/bin:/bin:/usr/sbin:/sbin',HOME=temp,TMPDIR=temp,
                 LANG='zh_CN.UTF-8',DSH_HOME=str(root/'dsh'),DSH_AGENTS_HOME=str(root/'agents'),
                 DSH_TELEMETRY_DISABLED='1')
        env.update({k:os.environ[k] for k in engine.NETWORK if k in os.environ})
        sessions=root/'dsh'/'sessions'
        command=[str(engine.dsh_route.DSH),'headless','--patch',str(patch),'--json',
                 '--permission-mode','read-only','--approval-policy','never']
        sid=restore(sessions,native) if native else ''
        if sid:command+=['--session-id',sid]
        final=None
        expired=threading.Event()
        with tempfile.TemporaryFile() as error,subprocess.Popen(command+['-'],env=env,cwd=workspace(),
                stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=error,text=True,encoding='utf-8') as proc:
            def stop():
                expired.set()
                proc.kill()
            timeout=threading.Timer(330,stop)
            timeout.daemon=True
            timeout.start()
            try:
                proc.stdin.write(prompt)
                proc.stdin.close()
                for line in proc.stdout:
                    try:event=json.loads(line)
                    except ValueError:continue
                    if event.get('type')=='text':progress(event.get('text',''))
                    elif event.get('type')=='final':final=event
                proc.wait()
            finally:
                timeout.cancel()
                if proc.poll() is None:proc.kill()
            if expired.is_set():raise ValueError('DSH 等待超时，输入已保留。')
            if proc.returncode or not final or final.get('reason',{}).get('kind')!='completed':
                error.seek(0)
                info=error.read().decode('utf-8','replace')
                engine.check_account_error(route,info)
                if 'was recorded in' in info or 'unknown session' in info.lower():
                    raise ValueError('原会话运行目录已变更，请从历史核对后新开会话。')
                raise ValueError('DSH 未完成对话，请检查网络、服务额度或桌面版配置。原会话未改变。')
        actual=final['sessionId']
        if not ID.fullmatch(actual) or (sid and sid!=actual):
            raise ValueError('DSH 返回了其他会话，已阻止写入。')
        result=final.get('text','').strip()
        if not result or len(result)>60000:raise ValueError('回复为空或过长，请拆分问题。')
        files=list(sessions.glob('*/'+actual+'/'+FILENAME))
        if len(files)!=1:raise ValueError('未找到唯一的 DSH 会话文件，没有更新历史。')
        path=files[0]
        if path.stat().st_size>MAX_ARCHIVE:raise ValueError('此会话过长，请整理交接后新开会话。')
        return result,dict(id=actual,bucket=path.parent.parent.name,archive=base64.b64encode(path.read_bytes()).decode('ascii'))
