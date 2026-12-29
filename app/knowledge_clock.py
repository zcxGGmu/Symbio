"""Independent macOS wakeups for public knowledge discovery only."""
from datetime import datetime, timedelta
import hashlib
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys
import threading

import desk
import engine
import native_host

LABEL='local.symbio.knowledge.'+hashlib.sha256(os.fsencode(engine.STORAGE)).hexdigest()[:12]
DOMAIN='gui/'+str(os.getuid())
AGENT=Path.home()/'Library'/'LaunchAgents'/(LABEL+'.plist')
LOCK=threading.Lock()


def next_run(hours,tries,now=None):
    now=now or datetime.now()
    if 0<tries<3:return now.timestamp()+tries*1800
    if hours!=24:return now.timestamp()+hours*3600
    # Local wall clock. Compute tomorrow's timestamp after changing the date (DST).
    at=now.replace(hour=8,minute=0,second=0,microsecond=0)
    if at<=now:at+=timedelta(days=1)
    return at.timestamp()


def descriptor():
    contents=engine.ROOT/'Symbio.app'/'Contents' if engine.ROOT==engine.STORAGE else engine.ROOT.parents[1]
    return dict(Label=LABEL,ProgramArguments=[str(contents/'MacOS'/'Symbio'),'--scheduled'],
                AssociatedBundleIdentifiers=['local.symbio.workbench'],
                EnvironmentVariables={'SYMBIO_SCHEDULED_TASK':'knowledge'},
                RunAtLoad=True,StartCalendarInterval=dict(Hour=8,Minute=0),StartInterval=1800,
                ProcessType='Background',Umask=0o077)


def ctl(*args):
    return subprocess.run(['/bin/launchctl',*args],capture_output=True,timeout=10)


def status():
    if getattr(desk.ZONE,'practice',False) or sys.platform!='darwin':
        return dict(available=False)
    result=ctl('print',DOMAIN+'/'+LABEL)
    code=re.search(rb'last exit code = (\d+)',result.stdout)
    return dict(available=True,installed=AGENT.is_file(),registered=result.returncode==0,
                failed=bool(code and int(code[1])))


def action(d):
    with LOCK:
        state=status()
        if 'enabled' not in d:return state
        enabled=d['enabled']
        desk.check(type(enabled) is bool and state['available'],'仅在 Mac 正式库启用后台收集。')
        desk.check(not AGENT.is_symlink() and not AGENT.parent.is_symlink(),'登录项路径无效。')
        spec=descriptor()
        if state['installed']:
            current=plistlib.loads(AGENT.read_bytes())
            desk.check(current==spec,'同名登录项内容不同，未覆盖。')
        if state['registered']:
            desk.check(state['installed'],'已加载其他同名登录项，未改动。')
            if enabled:return state
            desk.check(not ctl('bootout',DOMAIN+'/'+LABEL).returncode,'无法停止知识收集登录项。')
        if enabled:
            if not state['installed']:native_host.atomic(AGENT,plistlib.dumps(spec))
            try:
                desk.check(not ctl('bootstrap',DOMAIN,str(AGENT)).returncode,
                           'macOS 未启用后台收集，请检查登录项和后台活动权限。')
            except (OSError,ValueError,subprocess.TimeoutExpired):
                if not state['installed']:AGENT.unlink(missing_ok=True)
                raise
        elif state['installed']:
            AGENT.unlink()
        return status()


def scheduled():
    import knowledge_feeds
    os.umask(0o077)
    if knowledge_feeds.load('clock.json',{}).get('enabled'):
        knowledge_feeds.start(wait=True)
        if knowledge_feeds.status()['running']:return
        if any(r['name']=='本机简报' and r['error'] for r in knowledge_feeds.status()['results']):
            raise SystemExit(1)
        import knowledge_suggestions
        knowledge_suggestions.after_digest(knowledge_feeds.library.now()[:10],catch_up=True)
