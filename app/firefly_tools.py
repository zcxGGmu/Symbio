"""Single-use grants for desktop tools. Only deliberately pinned extracts persist."""
import secrets
import threading
import time
from copy import deepcopy

import desk
import firefly_native as native
from desk import check, clean

GROUP = '工具记录'
TTL = 120
_pending = {}
_live = {}
_extracts = {}
TOOLS = {
    **native.TOOLS,
    'file': ('文件摘录','本机只读','只向本机服务提交选中的单个文件。摘录至多六处，不改动原件，不执行脚本或公式。'),
    'search': ('公开搜索','外部发送','向 Exa 发送以下检索词。结果仅作线索，读取原文需要再次确认。已发出的请求无法撤回。'),
    'page': ('网页摘录','外部发送','访问以下公开 HTTPS 网页，不发送本机材料。提取静态正文中的原句。已发出的请求无法撤回。'),
    'library': ('本机检索','本机只读','在明确选择的知识资料和读书想法中各查找至多四条。'),
    'pin': ('保存摘录','本机写入','将预览的摘录和出处存入当前资料区，可撤回后续引用。'),
    'withdraw': ('撤回引用','撤回授权','停用这份摘录，相关协作会隐藏旧成果。历史版本和已导出的文件仍会保留。'),
}


def zone():
    return str(desk.root()), desk.ZONE.practice


def location():
    base = desk.root()
    check(not desk.DATA.is_symlink() and not base.is_symlink() and not (base/GROUP).is_symlink(),
          '请核对工具记录目录。')
    if not base.exists():
        return zone(), None
    stat = base.stat()
    return zone(), (stat.st_dev,stat.st_ino)


def read(key):
    location()
    path = desk.folder(GROUP,key)
    check(not path.is_symlink() and not any(p.is_symlink() for p in desk.versions(GROUP,key)),
          '请核对工具记录路径。')
    row = desk.read(GROUP,key)
    check(row['practice'] is desk.ZONE.practice and row['id']==key,'工具记录不属于当前资料区。')
    return row


def write(row,status):
    location()
    check(not desk.folder(GROUP,row['id']).is_symlink(),'请核对工具记录目录。')
    row['status']=status
    return desk.append(GROUP,row)


def ref(row):
    return dict(id=row['id'],rev=row['rev'])


def source(pointer):
    row = read(pointer['id'])
    check(row['tool']=='pin' and row['status']=='完成' and ref(row)==pointer,'摘录已撤回或变更。')
    return dict(row['extract'], **ref(row))


def catalog():
    receipts, sources, bad = [], [], 0
    location()
    for path in (desk.root()/GROUP).glob('*'):
        if path.name.startswith('.'):
            continue
        try:
            item = read(path.name)
            key = item['tool']
            status = item['status']
            if status=='执行中' and not any(job['id']==item['id'] for job in _live.values()):
                status = '未确认结果'
            receipts.append(dict(**ref(item),tool=key,label=TOOLS[key][0],kind=TOOLS[key][1],
                                 at=item['at'],status=status))
            if key=='pin' and status=='完成':
                saved = source(ref(item))
                sources.append({k:saved[k] for k in ('id','rev','title','kind','checked')})
        except (OSError,ValueError,KeyError,TypeError,AttributeError):
            bad += 1
    return dict(tools=[dict(id=k,label=v[0],kind=v[1],detail=v[2]) for k,v in TOOLS.items()],
                native=bool(native.MODE),simulated=desk.ZONE.practice or native.MODE=='qa',
                receipts=sorted(receipts,key=lambda x:x['at'],reverse=True)[:80],
                sources=sorted(sources,key=lambda x:x['checked'],reverse=True),unreadable=bad,
                practice=desk.ZONE.practice)


def bounded(store, key, values, lifetime):
    now = time.monotonic()
    for token,entry in list(store.items()):
        if entry['expires']<=now:
            store.pop(token)
    while len(store)>=64:
        store.pop(next(iter(store)))
    store[key]=dict(**values,root=location(),expires=now+lifetime)


def get(store, token):
    item=store.get(token)
    check(item and item['root']==location() and time.monotonic()<item['expires'],
          '当前预览已过期或资料区发生变化，请重新核对。')
    return item


def prepare(key,args):
    check(key in TOOLS and isinstance(args,dict),'未知工具。')
    if key in native.TOOLS:
        check(desk.ZONE.practice or native.MODE,'请在流萤桌面应用使用系统工具。')
        params,summary=native.prepare(key,args)
        if desk.ZONE.practice or native.MODE=='qa':
            summary='仅作演练，绝不访问系统应用。\n'+summary
        return params,summary
    if key=='file':
        import firefly_files
        return firefly_files.preview(args)
    if key in ('search','page'):
        from voice import research
        if key=='search':
            q=research.validate(dict(op='voiceSearch',query=args['query'],range=args['range']))
            q['approvedQuery']=research.search_text(q,desk.date.today())
            return q,q['approvedQuery']
        q=research.validate(dict(op='voiceRead',url=args['url']))
        return q,q['url']
    if key=='library':
        query=clean(args['query'],80)
        kinds=args['kinds']
        check(len(query)>=2 and isinstance(kinds,list) and 1<=len(kinds)<=2
              and all(k in ('reading','knowledge') for k in kinds) and len(set(kinds))==len(kinds),
              '请填写至少两个字的关键词并选择本机资料范围。')
        names={'knowledge':'知识资料','reading':'读书想法'}
        return dict(query=query,kinds=kinds), query+'　·　'+'、'.join(names[k] for k in kinds)
    if key=='pin':
        x=get(_extracts,args['handle'])['extract']
        return dict(handle=args['handle']), '\n'.join([x['title'],x['locator'],x['checked'],x['text']])
    if key=='withdraw':
        x=source(args)
        return ref(x),x['title']+'　·　'+x['checked']
    raise ValueError('工具不可用。')


def execute(key,args,cancel):
    if key in native.TOOLS:
        return native.run(key,args)
    if key in ('search','page'):
        from voice import research
        data=research.run(args,cancel)
        if key=='search':
            return data
        url=research.validate(dict(op='voiceRead',url=data['url']))['url']
        return dict(extract=dict(kind='web',title=clean(data['title'],100),text=clean(data['summary'],175),
                                 locator=url,checked=data['checked']))
    if key=='library':
        import firefly_roles
        rows=[]
        for k in args['kinds']:
            check(not cancel.is_set(),'已取消本机检索。')
            rows.extend(firefly_roles.lookup(k,dict(keyword=args['query'])))
        return dict(rows=rows)
    raise ValueError('工具不可用。')


def run(d,raw=None):
    token=d['ticket']
    with desk.LOCK:
        check(set(d)=={'op','practice','ticket','confirmed'} and d['confirmed'] is True,'请确认本次预览。')
        item=get(_pending,token)
        key,args=item['tool'],item['args']
        check((key=='file')==(raw is not None),'请核对本次工具与文件。')
        check(len(_live)<8,'正在执行多项工具，请稍后重试。')
        _pending.pop(token)
        row=dict(id=desk.uid(),rev=0,practice=d['practice'],tool=key)
        if key=='pin':
            saved=get(_extracts,args['handle'])
            row.update(extract=saved['extract'])
            write(row,'完成')
            _extracts.pop(args['handle'])
            return dict(receipt=ref(row),source=source(ref(row)))
        if key=='withdraw':
            source(args)
            old=read(args['id'])
            old.pop('extract')
            write(old,'已撤回')
            row['target']=old['id']
            return dict(receipt=ref(write(row,'完成')))
        write(row,'执行中')
        event=threading.Event()
        _live[token]=dict(id=row['id'],cancel=event,root=location(),key=key)
    try:
        if key=='file':
            import firefly_files
            result=dict(extract=firefly_files.extract(args,raw,event))
        else:
            result=execute(key,args,event)
        with desk.LOCK:
            check(not event.is_set(),'本次操作已取消。')
            check(_live[token]['root']==location(),'资料区已变化。')
            if 'extract' in result:
                result['handle']=secrets.token_hex(16)
                bounded(_extracts,result['handle'],dict(extract=result['extract']),900)
            status='演练' if result.get('simulated') else '未确认结果' if result.get('uncertain') else (
                '已取消' if result.get('declined') else '完成')
            return dict(**result,receipt=ref(write(row,status)))
    except Exception as exc:
        with desk.LOCK:
            if _live[token]['root']==location() and row['status']=='执行中':
                write(row,'已取消' if event.is_set() else '失败')
        if isinstance(exc,ValueError):
            raise
        raise ValueError('工具执行失败，请核对输入。') from None
    finally:
        with desk.LOCK:
            _live.pop(token,None)


def upload(zone_flag,token,raw):
    check(zone_flag in ('true','false'),'请确认上传资料区。')
    previous=getattr(desk.ZONE,'practice',False)
    desk.ZONE.practice=zone_flag=='true'
    try:
        return run(dict(op='toolRun',practice=desk.ZONE.practice,ticket=token,confirmed=True),raw)
    finally:
        desk.ZONE.practice=previous


def action(d):
    check(type(d.get('practice')) is bool,'请确认工具资料区。')
    op=d['op']
    if op=='toolRun':
        return run(d)
    with desk.LOCK:
        if op=='toolCatalog':
            return catalog()
        if op=='toolSource':
            return source(d['ref'])
        if op=='toolPreview':
            key=d['tool']
            args,summary=prepare(key,d['args'])
            token=secrets.token_hex(16)
            bounded(_pending,token,dict(tool=key,args=deepcopy(args)),TTL)
            label,kind,detail=TOOLS[key]
            return dict(ticket=token,kind=kind,label=label,detail=detail,summary=summary,ttl=TTL)
        if op=='toolCancel':
            token=d['ticket']
            if token in _live:
                job=_live[token]
                check(job['root']==location(),'当前资料区不符。')
                check(job['key'] not in native.TOOLS,'已交给系统处理，请在系统窗口核对。')
                job['cancel'].set()
            elif token in _pending:
                get(_pending,token)
                _pending.pop(token)
            return dict(cancelled=True)
    raise ValueError('未知的工具操作。')
