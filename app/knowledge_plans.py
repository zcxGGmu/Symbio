"""Durable research checkpoints. Only process-local, reviewed steps can run."""
import json
import re
import threading
import time

import desk
import knowledge as lib
import knowledge_library as shelf
import knowledge_tasks as tasks
import knowledge_web as web
from desk import check, clean, ident

PREVIEWS = {}
RUNNING = {}
TTL = 600
LEASE = 1800
LIMIT = 50


def folder():
    path = lib.base()/'plans'
    check(not path.is_symlink(), '研究任务目录异常。')
    return path


def file(key):
    path = folder()/(ident(key)+'.json')
    check(not path.is_symlink(), '研究任务路径异常。')
    return path


def read(key):
    path = file(key)
    check(path.is_file() and path.stat().st_size <= 1900000, '未找到研究任务或记录过大。')
    try:
        job = json.loads(path.read_text('utf8'))
        check(job['id']==key and type(job['rev']) is int and isinstance(job['done'],list)
              and isinstance(job['steps'],list) and all(isinstance(x,dict) for x in job['steps']+job['done']) and job['phase'] in
              ('ready','running','paused','failed','choose','review','complete','stopped'), '研究任务记录无效。')
        return job
    except (TypeError, KeyError, ValueError, RecursionError):
        raise ValueError('研究任务记录损坏，未自动覆盖。') from None


def active(job):
    run = RUNNING.get(lib.base())
    return run and run['id']==job['id'] and run['rev']==job['rev']


def view(job):
    if job['phase']=='running' and not active(job):
        return dict(job,phase='paused',status='执行已中断，请重新核对剩余步骤')
    return job


def get(d):
    job = view(read(d.get('id')))
    check(job['rev']==d.get('rev'), '研究任务进度已变化，请重新打开。')
    return job


def put(job,phase,status):
    updated = dict(job,rev=job['rev']+1,phase=phase,status=status,at=lib.now())
    folder().mkdir(exist_ok=True)
    lib.write(file(job['id']),updated)
    job.update(updated)
    return job


def normalize(d,done=()):
    root = shelf.path(d.get('folder'))
    goal = clean(d.get('body'),600)
    title = clean(d.get('title'),100)
    report = d.get('report',True)
    check(goal and title and '\n' not in title and type(report) is bool, '请填写任务名称和研究目标。')
    steps = d.get('steps')
    seen = {r['key'] for r in done if 'key' in r}
    check(isinstance(steps,list) and (steps or done) and len(steps)+len(seen)<=LIMIT and len(done)+len(steps)<=180,
          '请检查研究步骤，最多 50 项（含已收录资料）。')
    todo = []
    for step in steps:
        check(isinstance(step,dict), '研究步骤格式错误。')
        source = clean(step.get('source'),1500)
        sub = shelf.path(step['sub']) if step.get('sub') else ''
        dest = shelf.path(root+' / '+sub) if sub else root
        engine,_,query = source.partition(':')
        if engine in web.ENGINES:
            query = web.keywords(query)
            todo.append(dict(source=engine+':'+query,sub=sub,folder=dest,engine=engine,query=query))
        else:
            url = tasks.public(source)
            key = shelf.key_for(url)
            check(key not in seen, '计划中已有相同来源，请移除重复链接。')
            seen.add(key)
            todo.append(dict(source=url,sub=sub,folder=dest,url=url,key=key))
    return dict(title=title,body=goal,folder=root,steps=todo,report=report)


def save(d):
    check(d.get('confirm') is True, '请确认保存研究计划。')
    if d.get('id'):
        job = get(d)
        check(job['phase'] in ('ready','paused','choose','failed','review'), '请先暂停任务，已结束的任务无法修改。')
    else:
        job = dict(id=desk.uid(),rev=0,done=[],attempts=0,calls=0,created=lib.now(),reportId=desk.uid())
        check(not file(job['id']).exists(), '任务编号冲突。')
    plan = normalize(d,job['done'])
    check(not job['done'] or plan['folder']==job['folder'], '已有执行记录，不能更换根目录。')
    if plan['report'] and not job.get('report'):
        # Adding a report must not silently treat previously collected bookmarks as evidence.
        for ref in job['done']:
            if 'key' in ref:
                snap = lib.read(ref['id'])['versions'][ref['version']-1]
                check(snap['body'].strip(), '已完成的步骤含仅标题资料。请补全后新建报告任务，或保留原收集计划。')
    if job.get('draft'):
        check(d.get('resetDraft') is True,'调整计划会清除未发布的草稿，请先确认。')
        job.pop('draft')
    job.update(plan)
    job.pop('candidates',None)
    if not job['steps']:
        return finish(job)
    return put(job,'ready','计划已保存，等待核对')


def summary(job):
    result = {k:job[k] for k in ('id','title','rev','folder','status','phase','at','attempts','calls','report')}
    saved = [s for s in job['done'] if 'key' in s]
    return dict(result,directory=job.get('directory'),count=len(saved),completed=len(job['done']),remaining=len(job['steps']),
                last=job['done'][-1] if job['done'] else None)


def listing():
    jobs = []
    bad = 0
    for path in folder().glob('*.json'):
        if not re.fullmatch('[0-9a-f]{16}',path.stem):continue
        try:jobs.append(summary(view(read(path.stem))))
        except (ValueError,KeyError,TypeError,OSError):bad+=1
    return dict(jobs=sorted(jobs,key=lambda r:(r['phase']=='running',r['at']),reverse=True),bad=bad)


def bindings(paths):
    rows = lib.listing({})['rows']
    catalog = shelf.catalog(rows)
    ids = {f['path']:f['id'] for f in shelf.folders()}
    result = {}
    for path in paths:
        actual = catalog.get(lib.fold(path))
        check(not actual or actual==path, '目录名称大小写与书架不符，请使用已有路径。')
        if not actual:result[path] = None
        elif path in ids:result[path] = ids[path]
        else:
            # Implicit folders are identified by a member, including empty subtrees.
            members = [r['id'] for r in rows if any(p==path or p.startswith(path+' / ') for p in shelf.paths(r))]
            members.extend(uid for p,uid in ids.items() if p.startswith(path+' / '))
            result[path] = 'implicit:'+min(members)
    return result


def prepare(step):
    if 'engine' in step:return dict(step,kind='search')
    key = step['key']
    if not (lib.base()/(key+'.json')).exists():return dict(step,kind='collect')
    row = lib.read(key)
    check(not row.get('pending') and not row.get('trashed') and row['state'] not in ('已撤回','已忽略')
          and step['folder'] not in row.get('removed',{}), '来源已删除、撤回、忽略或有待核新版，请先核对。')
    paths = shelf.paths(row)
    v = lib.version(row)
    kind = 'reuse' if step['folder'] in paths else 'link'
    return dict(step,kind=kind,id=key,rev=row['rev'],title=v['title'],originFolder=paths[0],
                version=row['version'],coverage=v['coverage'],hasBody=bool(v['body'].strip()))


def scope(job,mode):
    check(job['phase'] in ('ready','paused','failed') and job['steps'] and mode in ('one','all'),
          '请先核对未完成的研究步骤。')
    operations = []
    paths = {}
    for step in normalize(job,job['done'])['steps']:
        check(step==job['steps'][len(operations)],'计划已损坏，请重新编辑。')
        op = prepare(step)
        operations.append(op)
        parts = step['folder'].split(' / ')
        for n in range(1,len(parts)+1):
            paths[' / '.join(parts[:n])] = None
        # Search results are new, unapproved URLs. They never inherit a run grant.
        if mode=='one' or op['kind']=='search':break
    pins = bindings(paths)
    if job.get('directory'):
        check(job['directory']==pins[job['folder']], '原任务目录已变化，请恢复目录或创建新任务。')
    blocked = job['report'] and any(op.get('hasBody') is False for op in operations)
    return dict(id=job['id'],rev=job['rev'],mode=mode,ops=operations,pins=pins,blocked=blocked)


def preview(d):
    plan = scope(get(d),d.get('mode'))
    token = desk.uid()
    now = time.monotonic()
    for key,(_,expiry,_) in list(PREVIEWS.items()):
        if expiry<=now:del PREVIEWS[key]
    if len(PREVIEWS)>=32:del PREVIEWS[next(iter(PREVIEWS))]
    PREVIEWS[token] = (lib.base(),now+TTL,plan)
    return dict(token=token,ops=plan['ops'],blocked=plan['blocked'],create=[p for p,v in plan['pins'].items() if not v
                and any(op['kind']!='search' and (op['folder']+' / ').startswith(p+' / ') for op in plan['ops'])],
                seconds=LEASE,mode=plan['mode'])


def finish(job):
    if job['report'] and any('key' in r for r in job['done']):
        return put(job,'review','材料已就绪，请核对报告草稿')
    return put(job,'complete','步骤已完成' if any('key' in r for r in job['done']) else '已结束，未收录材料')


def valid(root,run):
    if lib.base()!=root or RUNNING.get(root) is not run:return None
    job = read(run['id'])
    if job['phase']!='running' or job['rev']!=run['rev']:return None
    if time.monotonic()>=run['expires']:
        put(job,'paused','本次授权已到期，未完成步骤需要重新核对')
        return None
    return job


def verify(run,op,step):
    check(bindings(run['pins'])==run['pins'], '目录已变化')
    check(prepare(step)==op,'来源已被收录或修订')


def results(op,hits):
    choices=[]
    seen=set()
    for row in hits[:10]:
        try:url=tasks.public(row['url'])
        except (TypeError,ValueError):continue
        key = shelf.key_for(url)
        if key in seen:continue
        seen.add(key)
        choices.append(dict(title=clean(row['title'],250),source=url,sub=op['sub']))
    check(choices,'没有可用的公开来源。')
    return choices


def execute(root,practice,run):
    desk.ZONE.practice = practice
    try:
        for op in run['ops']:
            with lib.writing():
                job = valid(root,run)
                if not job:return
                step = job['steps'][0]
                verify(run,op,step)
                job['attempts']+=1
                run['rev']=put(job,'running',LABELS[op['kind']]+' · '+op['source'])['rev']
            data = None
            if op['kind']=='search':
                data = results(op,web.search(op['query'],op['engine']))
            elif op['kind']=='collect':
                data = tasks.fetch(op)
                check(shelf.key_for(data['url'])==op['key'],'来源重定向，请改用最终原始链接。')
                check(not job['report'] or data['body'].strip(),'未提取到正文。')
            with lib.writing():
                job = valid(root,run)
                if not job:return
                verify(run,op,step)
                if op['kind']=='search':
                    job['done'].append(dict(step,kind='search',count=len(data)))
                    job['candidates']=data
                    job['steps'].pop(0)
                    put(job,'choose','请选择检索结果，重新核对后再收录')
                    return
                dest=op['folder']
                if run['pins'][dest] is None:
                    shelf.create(dest)
                if op['kind']!='reuse':
                    tasks.save(dict(folder=dest,directory=tasks.session.directory_id(dest)),op,data,locked=True)
                run['pins']=bindings(run['pins'])
                job['directory']=run['pins'][job['folder']]
                row=lib.read(op['key'])
                v=lib.version(row)
                job['steps'].pop(0)
                job['done'].append(dict(step,id=row['id'],kind=op['kind'],title=v['title'],
                                        version=row['version'],epoch=row.get('epoch',1),coverage=v['coverage']))
                if not job['steps']:finish(job)
                elif run['mode']=='one':put(job,'paused','本步已完成，请核对下一步')
                else:put(job,'running','已处理 · '+op['source'])
                run['rev']=job['rev']
            if op['kind']=='collect':
                try:tasks.assets.schedule(op['key'])
                except (ValueError,OSError,RuntimeError):pass
    except Exception as exc:
        with lib.writing():
            job=valid(root,run)
            if job:
                message=tasks.failure(exc)
                if isinstance(exc,ValueError) and '重定向' in str(exc):message='链接发生跳转，请改用最终原始链接'
                if isinstance(exc,ValueError) and ('正文' in str(exc) or '无可读文本' in str(exc)):
                    message='未提取到正文，请重试、手动补充原文或跳过此步'
                put(job,'failed',message+'，已完成步骤保留')
    finally:
        with desk.LOCK:
            if RUNNING.get(root) is run:del RUNNING[root]


LABELS = dict(search='检索公开候选',collect='提取公开原文',reuse='核对已有资料',link='关联已有资料')


def start(d):
    token = ident(d.get('token'))
    root = lib.base()
    bound,expiry,plan = PREVIEWS.get(token,(None,0,None))
    check(bound==root and time.monotonic()<expiry and d.get('approve') is True,'授权已失效，请重新核对。')
    check(not plan['blocked'], '报告需要正文，请先补全仅标题资料并重新核对，或调整计划跳过该步。')
    check(root not in RUNNING, '本区已有研究任务正在执行，请先暂停或稍后再试。')
    job = get(plan)
    check(scope(job,plan['mode'])==plan,'材料或目录已变化，请重新核对。')
    del PREVIEWS[token]
    job['runId']=desk.uid()
    put(job,'running','准备执行')
    run = dict(plan,rev=job['rev'],expires=time.monotonic()+LEASE)
    RUNNING[root] = run
    try:
        threading.Thread(target=execute,args=(root,desk.ZONE.practice,run),daemon=True).start()
    except RuntimeError:
        del RUNNING[root]
        put(job,'paused','任务启动失败，请重试')
        raise
    return job


def action(d):
    op = d['op'][len('knowledgePlan'):]
    if op in ('Draft','Generate','Publish','Model','Keep','Recovery','Rebind'):
        import knowledge_plan_report
        return knowledge_plan_report.action(d,op)
    with lib.writing():
        if op=='List':return listing()
        if op=='Read':return view(read(d.get('id')))
        if op=='Save':return save(d)
        if op=='Preview':return preview(d)
        if op=='Run':return start(d)
        if op in ('Pause','Stop') and d.get('runId'):
            # Progress can advance between two screen updates. Stop that run only.
            job=view(read(d.get('id')))
            check(job['phase']=='running' and job.get('runId')==d['runId'],'本次执行已结束，请刷新。')
        else:job = get(d)
        if op=='Continue':
            folder=next((r['path'] for r in shelf.folders() if r['id']==job.get('directory')),None)
            if not folder and job.get('directory','').startswith('implicit:'):
                if bindings([job['folder']])[job['folder']]==job['directory']:folder=job['folder']
            check(folder,'原目录已变化，请手动重新选择。')
            return dict(folder=folder)
        if op=='Focus':
            import knowledge_study
            last=next((s for s in reversed(job['done']) if s.get('id')),None)
            if not last:return {}
            row=lib.read(last['id'])
            if 'key' in last:knowledge_study.source(last,strict=True)
            check(row['version']==last['version'] and last['folder'] in shelf.paths(row)
                  and row['state'] not in ('已撤回','已忽略') and not row.get('trashed'),'材料已变化，请重新打开。')
            v=lib.version(row)
            return dict(title=v['title'],coverage=v['coverage'],body=v['body'][:1600],folder=last['folder'])
        if op=='Forget':
            check(job['phase']!='running' and d.get('confirm') is True, '请先暂停并确认清除记录。')
            file(job['id']).unlink()
            return {}
        check(op in ('Pause','Stop') and job['phase'] not in ('complete','stopped'),'此任务已结束。')
        if op=='Pause':check(job['phase']=='running','请刷新进度。')
        else:check(d.get('confirm') is True,'请确认结束任务。')
        if active(job):del RUNNING[lib.base()]
        return put(job,'paused' if op=='Pause' else 'stopped','已暂停，保留进度' if op=='Pause' else '已停止，保留已保存资料')
