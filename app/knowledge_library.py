"""Named local folders and source-bound reports. Call mutations inside knowledge.writing()."""
from copy import deepcopy
import hashlib
import json
import re

import desk
import knowledge as lib
import knowledge_study as study
import knowledge_evidence as evidence
from desk import check, clean, ident


def path(value):
    parts=[s.strip() for s in clean(value,80).split('/')]
    check(len(parts)<=6 and all(s and s not in ('.','..') and not re.search(r'[\x00-\x1f\\]',s)
          for s in parts),'请填写目录名，最多六层，用 / 分隔。')
    return clean(' / '.join(parts),80)


def validate(index):
    check(isinstance(index,list) and len(index)<=5000,'知识目录格式错误。')
    seen=set()
    for f in index:
        check(ident(f['id']) and path(f['path'])==f['path'] and lib.fold(f['path']) not in seen,
              '知识目录名称重复或异常。')
        seen.add(lib.fold(f['path']))
    return index


def folders():
    p=lib.base()/'folders.json'
    check(not p.is_symlink(),'目录清单路径无效。')
    return validate(json.loads(p.read_text('utf8'))) if p.exists() else []


def paths(item):
    return list(dict.fromkeys(' / '.join(p.strip() for p in name.split('/') if p.strip())
                for name in [item['subject'],*item.get('also',[])]))


def catalog(rows):
    result={}
    for name in [f['path'] for f in folders()]+[s for r in rows for s in paths(r)]:
        parts=name.split(' / ')
        for i in range(1,len(parts)+1):
            key=' / '.join(parts[:i])
            result.setdefault(lib.fold(key),key)
    return result


def create(name):
    name=path(name)
    known=catalog(lib.listing({})['rows'])
    check(lib.fold(name) not in known,'该目录已存在。')
    index=folders()
    for i in range(1,len(name.split(' / '))+1):
        parent=' / '.join(name.split(' / ')[:i])
        if not any(lib.fold(f['path'])==lib.fold(parent) for f in index):
            index.append(dict(id=desk.uid(),path=parent,at=lib.now()))
    lib.write(lib.base()/'folders.json',validate(index))
    return index[-1]


def destination(value, rows=None):
    name=catalog(lib.listing({})['rows'] if rows is None else rows).get(lib.fold(path(value)))
    check(name,'未找到目标目录，请先创建并确认。')
    return name


def relocate(ref, target, link):
    row=lib.require(ref)
    check(row['state'] not in ('已撤回','已忽略'),'请先核对材料状态。')
    target=destination(target)
    old=paths(row)
    check(target!=old[0] and not (link and target in old),'该目录已有此材料。')
    row['events'].append(dict(at=lib.now(),before=dict(subject=row['subject'],also=old[1:])))
    if link:row['also']=old[1:]+[target]
    else:
        row['subject']=target
        row['also']=[s for s in old[1:] if s!=target]
    return lib.commit(row)


def change_plan(op,folder,ids):
    check(op in ('delete','restore') and ids,'请明确选择要删除或恢复的文章。')
    changes=[]
    for key in ids:
        row=lib.read(key)
        paths_now=[] if row.get('trashed') else paths(row)
        if op=='delete':
            check(folder in paths_now and row['state'] not in ('已撤回','已忽略'),
                  '有文章已移走、不可用或不直属于此目录。请重新列出目录。')
        else:
            check(folder in row.get('removed',{}) and folder not in paths_now,'此目录的回收站已变化。')
        changes.append(dict(id=key,rev=row['rev'],title=row.get('displayTitle') or lib.version(row)['title'],kind=row['kind'],
                            version=row['version'],remaining=[f for f in paths_now if f!=folder]))
    return changes


def change_row(row,folder,op,now,group=None):
    # One row can lose several directory associations in the same manual batch.
    old=dict(subject=row['subject'],also=row.get('also',[]),state=row['state'])
    remaining=[f for f in paths(row) if f!=folder]
    removed=row.setdefault('removed',{})
    if op=='delete':
        removed[folder]=dict(at=now,state=row['state'])
        if group:removed[folder]['group']=group
        if remaining:
            row['subject']=remaining[0]
            row['also']=remaining[1:]
        else:
            row.update(trashed=True,state='已撤回',epoch=row.get('epoch',1)+1)
    else:
        event=removed.pop(folder)
        if row.pop('trashed',False):
            row.update(subject=folder,also=[],state=event['state'],epoch=row.get('epoch',1)+1)
        else:
            row.setdefault('also',[]).append(folder)
    row['events'].append(dict(at=now,action=op,folder=folder,before=old))


def save_changes(originals,rows,files):
    previous={}
    for name in files:
        dest=lib.base()/name
        check(not dest.is_symlink(),'目录配置不能使用链接。')
        previous[name]=dest.read_bytes() if dest.exists() else None
    saved=[]
    written=[]
    try:
        for row,original in zip(rows,originals):
            lib.commit(row)
            saved.append(original)
        for name,data in files.items():
            lib.write(lib.base()/name,data)
            written.append(name)
    except Exception:
        for name in reversed(written):
            dest=lib.base()/name
            if previous[name] is None:dest.unlink(missing_ok=True)
            else:lib.native_host.atomic(dest,previous[name])
        for original in saved:lib.write(lib.base()/(original['id']+'.json'),original)
        raise


def apply_change(p):
    """Check the entire batch under the shelf write lock before committing any row."""
    folder,op=p['folder'],p['action']
    changes=p['changes']
    ids=[c['id'] for c in changes]
    check(len(ids)==len(set(ids)) and 1<=len(ids)<=80,'请逐项核对，单批最多 80 篇。')
    fresh=change_plan(op,folder,ids)
    check(all(a['rev']==b['rev'] for a,b in zip(changes,fresh)),'有文章已变化，本批未执行，请重新核对。')
    originals=[lib.read(key) for key in ids]
    rows=deepcopy(originals)
    now=lib.now()
    for row in rows:
        change_row(row,folder,op,now)
    # Keep a formerly implicit folder visible when its final item is removed.
    index=folders()
    persist=op=='delete' and not any(f['path']==folder for f in index)
    if persist:index=validate(index+[dict(id=desk.uid(),at=now,path=folder)])
    save_changes(originals,rows,{'folders.json':index} if persist else {})
    total=sum(bool(c['remaining']) for c in fresh)
    status=(f'已从目录删除 {len(ids)} 篇，其中 {total} 篇仍在其他目录' if op=='delete'
            else f'已恢复 {len(ids)} 篇')
    return dict(status=status,changed=ids,folder=folder,operation=op)


def key_for(url):
    return hashlib.sha256(lib.canonical(lib.address(url))[0].encode()).hexdigest()[:16]


def citation(row):
    v=lib.version(row)
    return dict(study.pointer(row),title=v['title'],url=v['url'],coverage=v['coverage'],locator=v['locator'])


def report(d, session, *, author='DSH', topic=None, increment=None, new_id=None):
    target=destination(d['folder'])
    title=clean(d['title'],250)
    body=clean(d['body'],100000)
    refs=d['sources']
    check(title and body and 1<=len(refs)<=80,'请提供报告标题、正文与依据。')
    rows=[study.source(ref) for ref in refs]
    check([citation(r) for r in rows]==refs,'原文已变更，请重新读取。')
    anchors=evidence.resolve(body,rows)
    check(anchors==d.get('anchors',{}),'引用位置已改变，请重新核对。')
    snap=dict(title=title,body=body,url='',publication='',at=lib.now(),author=author,
              locator=lib.now()[:10],coverage='综合分析',sources=refs,session=session,anchors=anchors)
    if increment:snap['increment']=increment
    if d.get('audit'):snap['audits']=[d['audit']]
    if d.get('observations'):snap['observations']=d['observations']
    if d.get('id'):
        row=lib.require(d)
        check(row['kind']=='研究报告' and row['id'] not in {r['id'] for r in refs}
              and row['state'] not in ('已撤回','已忽略') and target in paths(row),'请核对待修订报告。')
        row['events'].append(dict(at=lib.now(),before=dict(version=row['version'])))
        row['versions'].append(snap)
        row.update(version=len(row['versions']),epoch=row.get('epoch',1)+1)
    else:
        uid=desk.ident(new_id) if new_id else desk.uid()
        check(not (lib.base()/(uid+'.json')).exists(),'报告编号冲突。')
        row=dict(id=uid,rev=0,key='report:'+uid,version=1,pending=0,versions=[snap],
                 via=['知识收集 · '+author],state='研读中',kind='研究报告',star=False,
                 subject=target,tags='',reason='',question='',reviewAt='',notes='',events=[])
    if topic:row['topicSeries']=topic
    return lib.commit(row)
