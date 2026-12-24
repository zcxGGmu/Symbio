"""User-controlled, per-user macOS scheduler for the local Symbio instance."""
from datetime import datetime, timedelta
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys
import threading

import desk
import engine
from native_host import atomic

DEFAULT = '08:00'
MUTEX = threading.Lock()
LABEL = 'local.symbio.daily.'+hashlib.sha256(os.fsencode(engine.STORAGE)).hexdigest()[:12]
AGENT = Path.home()/'Library'/'LaunchAgents'/(LABEL+'.plist')
DOMAIN = 'gui/'+str(os.getuid())


def file():
    import daily
    path=daily.storage()/'schedule.json'
    desk.check(not path.is_symlink(),'定时设置文件无效。')
    return path


def valid_time(value):
    return isinstance(value,str) and re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d',value) is not None


def settings():
    path=file()
    if path.is_file():
        try:
            item=json.loads(path.read_text(encoding='utf-8'))
            if valid_time(item.get('time')) and type(item['enabled']) is bool:
                return dict(enabled=item['enabled'],time=item['time'])
        except (ValueError,KeyError,AttributeError):
            pass
    return dict(enabled=False,time=DEFAULT)


def due(now, latest):
    config=settings()
    if not config['enabled'] or now.strftime('%H:%M')<config['time']:
        return False
    if latest.get('date')==now.date().isoformat() and latest.get('stage') not in (None,'ready'):
        try:
            last=datetime.fromisoformat(latest['at'])
            if now-last<timedelta(minutes=28):
                return False
        except (KeyError,TypeError,ValueError):
            pass
    return True


def descriptor(value):
    import daily
    hour,minute=map(int,value.split(':'))
    at=daily.clock().replace(hour=hour,minute=minute,second=0).astimezone()
    if engine.STORAGE==engine.ROOT:
        command=['/usr/bin/python3','-B']
    else:
        command=[sys.executable,'-I','-S','-B']
    return dict(Label=LABEL,ProgramArguments=command+[str(engine.BASE/'daily.py'),'--scheduled'],
                RunAtLoad=True,StartCalendarInterval=dict(Hour=at.hour, Minute=at.minute),
                StartInterval=1800,ProcessType='Background',Umask=0o077)


def ctl(*args):
    return subprocess.run(['/bin/launchctl',*args],capture_output=True,timeout=10).returncode==0


def registered():
    try:
        return AGENT.is_file() and not AGENT.is_symlink() and ctl('print',DOMAIN+'/'+LABEL)
    except (OSError,subprocess.TimeoutExpired):
        return False


def status():
    config=settings()
    return dict(config,registered=config['enabled'] and registered())


def configure(enabled, value):
    import daily
    desk.check(type(enabled) is bool and valid_time(value),'请设置有效的生成时间。')
    desk.check(not getattr(desk.ZONE,'practice',False),'请在正式库设置定时任务。')
    with MUTEX:
        desk.check(not daily.running(daily.storage()),'日报生成中，完成后再调整时间。')
        path=file()
        old=settings()
        desk.check(not AGENT.is_symlink() and not AGENT.parent.is_symlink(),'请检查登录项路径。')
        previous=AGENT.read_bytes() if AGENT.exists() else None
        if previous:
            try:
                current=plistlib.loads(previous)
                desk.check(current['Label']==LABEL and current['ProgramArguments']==descriptor(value)['ProgramArguments'],
                           '已有其他版本的同名登录项，未覆盖。')
            except (KeyError,plistlib.InvalidFileException,TypeError):
                raise ValueError('登录项配置无法识别，未覆盖。') from None
        loaded=registered()
        if enabled and old==dict(enabled=True,time=value) and loaded:
            return status()
        if loaded:
            desk.check(ctl('bootout',DOMAIN+'/'+LABEL),'无法停止当前日报计划。')
        try:
            atomic(path,json.dumps(dict(enabled=enabled,time=value)).encode())
            if enabled:
                atomic(AGENT,plistlib.dumps(descriptor(value)))
                desk.check(ctl('bootstrap',DOMAIN,str(AGENT)),'macOS 未能启用后台任务。请检查登录项和后台活动权限。')
            elif previous is not None:
                AGENT.unlink()
        except (ValueError,OSError,subprocess.TimeoutExpired):
            atomic(path,json.dumps(old).encode())
            if previous is not None:
                atomic(AGENT,previous)
                if loaded:
                    ctl('bootstrap',DOMAIN,str(AGENT))
            elif AGENT.is_file():
                AGENT.unlink()
            raise ValueError('未能保存定时计划。请检查 macOS 登录项和后台活动权限。') from None
        return status()
