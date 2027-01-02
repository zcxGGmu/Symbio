"""Fixed operations on the private desktop control pipe. No browser completion API."""
import base64
from datetime import datetime
import json
import re
import secrets
import threading
import time

import desk
from desk import check, clean

TOOLS = {
    'finder': ('访达','打开应用','只打开当前资料区的协作导出目录。'),
    'browser': ('默认浏览器','外部发送','把本次公开 HTTPS 地址交给浏览器。打开后可能使用浏览器的登录状态，无法撤回访问。'),
    'calendar': ('新建日历日程','系统写入','向默认日历新增一项。日历可能同步到其他设备。需在日历中自行修改或删除。'),
    'reminder': ('新建提醒事项','系统写入','向默认列表新增提醒。系统可能请求完整提醒权限，本工具不浏览现有事项。删除需在提醒事项中完成。'),
}
MODE = ''
_lock = threading.Lock()
_waiting = {}
_closing = False


def prepare_stop():
    global _closing
    with _lock:
        check(not _waiting,'请先处理系统工具确认，并等候回执。')
        _closing=True


def exports():
    path=desk.root()/'导出'/'team'
    check(path.is_dir() and not path.is_symlink() and not path.parent.is_symlink(),'先验收协作并导出一份 Markdown。')
    return str(path.resolve())


def prepare(key,args):
    if key=='finder':
        return dict(path=exports()),exports()
    if key=='browser':
        from voice import research
        url=research.validate(dict(op='voiceRead',url=args['url']))['url']
        return dict(url=url),url
    title=clean(args['title'],110)
    check(title and not re.search(r'[\x00-\x1f\x7f]',title),'请填写单行标题。')
    local=clean(args['when'],16)
    try:
        dt=datetime.strptime(local,'%Y-%m-%dT%H:%M').astimezone()
    except (ValueError,OSError,OverflowError):
        raise ValueError('请选择有效的本机日期和时间。') from None
    check(dt.strftime('%Y-%m-%dT%H:%M')==local and dt.timestamp()>time.time(),'请选择将来的本机时间。')
    minutes=args.get('minutes') if key=='calendar' else 0
    check(key=='reminder' or type(minutes) is int and 1<=minutes<=1440,'日程时长应为 1 至 1440 分钟。')
    stamp=dt.strftime('%Y-%m-%d %H:%M %z')
    data=dict(title=title,epoch=int(dt.timestamp()),minutes=minutes)
    return data,title+'\n'+stamp+(f'　·　{minutes} 分钟' if minutes else '')


def reply(line):
    fields=line.strip().split()
    if len(fields)!=3:
        return
    _,ident,status=fields
    with _lock:
        pending=_waiting.get(ident)
        if pending and not pending['done'].is_set():
            pending['status']=status
            pending['done'].set()


def request(packet):
    ident=secrets.token_hex(16)
    pending=dict(done=threading.Event())
    with _lock:
        check(not _closing,'应用正在退出，请稍后重试。')
        check(not _waiting,'请先处理上一条系统确认。')
        _waiting[ident]=pending
    try:
        payload=json.dumps(dict(packet,id=ident,deadline=int(time.time())+150)).encode()
        print('FIREFLY '+base64.b64encode(payload).decode(),flush=True)
        if not pending['done'].wait(165):
            return 'unknown'
        return pending['status']
    finally:
        with _lock:
            _waiting.pop(ident,None)


def run(key,args):
    if desk.ZONE.practice and MODE!='qa':
        return dict(simulated=True,message='练习区已演练，未操作系统应用。')
    check(MODE in ('desktop','qa'),'请从流萤桌面应用打开。')
    if key=='finder':
        check(args['path']==exports(),'导出目录已经变化。')
    result=request(dict(tool=key,practice=desk.ZONE.practice,**args))
    if result=='simulated':
        return dict(simulated=True,message='原生验收已演练，未操作系统应用。')
    if result=='unknown':
        return dict(uncertain=True,message='没有收到系统回执，请先到对应应用核对，避免重复执行。')
    if result=='cancelled':
        return dict(declined=True,message='已取消本次系统操作。')
    check(result=='done','系统操作没有完成，请检查应用权限和默认列表。')
    return dict(message='已收到 macOS 的完成回执。')
