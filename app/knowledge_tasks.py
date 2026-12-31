"""Approved public imports run sequentially per zone. Disk records never authorize work."""
import json
import threading
import time
from types import SimpleNamespace
from urllib.parse import urlsplit

import desk
import knowledge as lib
import knowledge_assets as assets
import knowledge_library as shelf
import knowledge_pdf as pdf
import knowledge_session as session
import knowledge_web as web
from desk import check, ident

# Access under desk.LOCK. The process holds the only executable copies.
QUEUES={}
PREVIEWS={}
RETENTION=7*86400
ACTIVE=('queued','running')


def public(url):
    return pdf.target(web.public(url))


def history(*,prune=False):
    file=lib.base()/'tasks.json'
    check(not file.is_symlink(),'收集记录路径无效。')
    if not file.exists():return []
    try:
        check(file.stat().st_size<=1900000,'收集记录过大，请核对文件。')
        rows=json.loads(file.read_text('utf8'))
        check(isinstance(rows,list) and len(rows)<=30,'收集记录无效。')
        for job in rows:
            ident(job['id'])
            shelf.path(job['folder'])
            check(isinstance(job['items'],list) and 1<=len(job['items'])<=8,'收集记录无效。')
            for row in job['items']:
                check(isinstance(row['url'],str) and isinstance(row['state'],str),'收集记录无效。')
        kept=[job for job in rows if job['created']>=time.time()-RETENTION]
        if prune and len(kept)!=len(rows):archive()
        return kept
    except (ValueError,TypeError,KeyError,RecursionError):
        raise ValueError('收集任务记录损坏，未自动覆盖。') from None


def active_jobs(root):
    return {j['id'] for j in QUEUES.get(root,[]) if any(i['state'] in ACTIVE for i in j['items'])}


def archive(job=None,clear=False):
    # Only retain bounded URL/status metadata. Excluded from material backups.
    with lib.writing():
        rows=history()
        active=active_jobs(lib.base())
        if job:
            rows=[r for r in rows if r['id']!=job['id']]
            rows.insert(0,job)
        if clear:rows=[r for r in rows if r['id'] in active]
        while len(rows)>30:
            pos=next(i for i in range(len(rows)-1,-1,-1) if rows[i]['id'] not in active)
            rows.pop(pos)
        lib.write(lib.base()/'tasks.json',rows)


def remember(folder,urls):
    """Keep only safe failed public inputs for explicit, local retry from a chat receipt."""
    try:
        folder=shelf.path(folder)
        safe=[]
        for url in urls[:8]:
            try:url=public(url)
            except (ValueError,TypeError,UnicodeError):continue
            if url not in safe:safe.append(url)
        if not safe:return ''
        job=dict(id=desk.uid(),created=time.time(),folder=folder,assistant=True,
                 items=[dict(url=u,state='failed',status='会话收录失败') for u in safe])
        archive(job)
        return job['id']
    except (OSError,ValueError,TypeError):
        return ''  # Retry metadata must never invalidate another successful operation.


def directory(folder):
    # Implicit directories also need an identity. Pin one existing member in that case.
    uid=session.directory_id(folder)
    if uid:return dict(directory=uid)
    member=next((r['id'] for r in lib.listing({})['rows'] if session.in_folder(r,folder)),None)
    check(member,'未找到目标目录，请重新选择。')
    return dict(directory=None,member=member)


def validate(job):
    key=job['folder']
    check(job['directory']==session.directory_id(key),'目标目录已变化，请重新确认。')
    if 'member' in job:
        row=lib.read(job['member'])
        check(not row.get('trashed') and session.in_folder(row,key),'目标目录已变化，请重新确认。')


def preview(d):
    folder=shelf.destination(d.get('folder'))
    links=d.get('urls')
    check(isinstance(links,list) and 1<=len(links)<=8,'请提供 1 至 8 个公开链接。')
    seen=set()
    items=[]
    for raw in links:
        url=public(raw)
        key=shelf.key_for(url)
        check(key not in seen,'同批有重复来源，请去重后再核对。')
        seen.add(key)
        item=dict(url=url,state='queued',status='收录公开原文')
        if (lib.base()/(key+'.json')).exists():
            row=lib.read(key)
            check(session.active(row) and not row.get('trashed'),'已有来源已撤回、忽略或删除，请先处理该来源。')
            item.update(id=key,title=row.get('displayTitle') or lib.version(row)['title'],rev=row['rev'])
            if folder in shelf.paths(row):
                item.update(state='skipped',status='本目录已有，跳过')
            else:
                item.update(status='关联已有资料，不重复下载')
        items.append(item)
    packet=dict(id=desk.uid(),folder=folder,items=items,**directory(folder))
    now=time.monotonic()
    for token,(_,expires,_) in list(PREVIEWS.items()):
        if expires<=now:del PREVIEWS[token]
    if len(PREVIEWS)>=32:del PREVIEWS[next(iter(PREVIEWS))]
    PREVIEWS[packet['id']]=(lib.base(),now+600,packet)
    return dict(token=packet['id'],folder=folder,items=[dict(i) for i in items])


def fetch(item):
    if item.get('id'):return None
    data=dict(web.original(item['url']))
    desk.clean(data['body'],350000)
    # Same-host redirects are allowed by the public fetcher. Never bind a redirect
    # to an existing local record without a separate explicit review.
    end=web.public(data['url'])
    check(urlsplit(end).hostname==urlsplit(item['url']).hostname,'来源域名变化。')
    return data


def save(job,item,data,*,locked=False):
    validate(job)
    proposal=dict(folder=job['folder'],directory=job['directory'])
    if item.get('id'):
        proposal.update(action='link',id=item['id'],rev=item['rev'])
    else:
        raw=data.pop('raw',None)
        proposal.update(action='collect',data=data,raw=raw,
                        id=shelf.key_for(data['url']),rev=0)
    return session.Channel(SimpleNamespace(backend='后台收录')).execute(proposal,locked=locked)


def failure(exc):
    # Network exceptions may contain arbitrary redirects, local paths or secrets.
    text=str(exc) if isinstance(exc,ValueError) else ''
    if '目录' in text:return '目标目录已变化，请重新选择'
    if '已收录' in text or '已被收录' in text:return '来源已在库中，请重新核对'
    if '过大' in text or '上限' in text:return '来源过大，请改用较小文件'
    if '超时' in text or '限流' in text:return '访问超时或限流，稍后可重试'
    return '读取或保存失败，请核对来源和目录'


def run(root,practice):
    desk.ZONE.practice=practice
    while True:
        with desk.LOCK:
            queue=QUEUES.get(root)
            if not queue or lib.base()!=root:
                QUEUES.pop(root,None)
                return
            job=queue[0]
            item=next((x for x in job['items'] if x['state']=='queued'),None)
            if not item:
                queue.pop(0)
                continue
            item.update(state='running',status='正在关联' if item.get('id') else '正在提取')
            try:archive(job)
            except (OSError,ValueError):
                QUEUES.pop(root,None)
                return
        error=None
        try:
            data=fetch(item)
        except Exception as exc:
            error=failure(exc)
        with desk.LOCK:
            # A stopped job may already have been cleared while fetch was pending.
            if item['state']!='running' or lib.base()!=root:continue
            if not error:
                try:
                    result=save(job,item,data)
                    item.update(state='saved',status='已关联' if item.get('id') else '已保存',
                                id=result['id'],title=result['title'])
                except Exception as exc:
                    error=failure(exc)
            if error:item.update(state='failed',status=error)
            try:archive(job)
            except (OSError,ValueError):
                QUEUES.pop(root,None)
                return
        if item['state']=='saved' and not item.get('rev'):
            try:assets.schedule(item['id'])
            except (ValueError,OSError,RuntimeError):pass


def start(d):
    token=ident(d.get('token'))
    root=lib.base()
    bound,expires,job=PREVIEWS.get(token,(None,0,None))
    check(bound==root and time.monotonic()<expires and d.get('approve') is True,
          '本次确认已失效，请重新核对。')
    check(any(i['state']=='queued' for i in job['items']),'本目录已有全部资料。')
    check(len(active_jobs(root))<5,'已有 5 组任务，请稍后重试。')
    validate(job)
    del PREVIEWS[token]
    job['created']=time.time()
    archive(job)
    launch=root not in QUEUES
    QUEUES.setdefault(root,[]).append(job)
    if launch:
        try:
            threading.Thread(target=run,args=(root,desk.ZONE.practice),daemon=True).start()
        except RuntimeError:
            QUEUES.pop(root,None)
            raise ValueError('无法开始收集，请稍后重试。') from None


def listing():
    rows=history(prune=True)
    active=active_jobs(lib.base())
    for job in rows:
        for item in job['items']:
            if item['state'] in ACTIVE and job['id'] not in active:
                item.update(state='stopped',status='运行中断，请核对后重试')
        job['running']=any(i['state'] in ACTIVE for i in job['items'])
    return dict(jobs=rows)


def action(d):
    with desk.LOCK:
        op=d['op']
        if op=='knowledgeTaskPreview':return preview(d)
        if op=='knowledgeTaskStart':start(d)
        elif op=='knowledgeTaskStop':
            job=next((j for j in QUEUES.get(lib.base(),[]) if j['id']==ident(d.get('id'))),None)
            check(job and job['id'] in active_jobs(lib.base()),'任务已结束，请刷新。')
            for item in job['items']:
                if item['state'] in ACTIVE:item.update(state='stopped',status='已停止')
            archive(job)
        elif op=='knowledgeTaskClear':archive(clear=True)
        else:check(op=='knowledgeTaskList','未知收集操作。')
        return listing()
