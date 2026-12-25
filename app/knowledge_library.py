"""Named local folders and source-bound reports. Call mutations inside knowledge.writing()."""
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


def destination(value):
    name=catalog(lib.listing({})['rows']).get(lib.fold(path(value)))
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


def key_for(url):
    return hashlib.sha256(lib.canonical(lib.address(url))[0].encode()).hexdigest()[:16]


def citation(row):
    v=lib.version(row)
    return dict(study.pointer(row),title=v['title'],url=v['url'],coverage=v['coverage'],locator=v['locator'])


def report(d, session):
    target=destination(d['folder'])
    title=clean(d['title'],250)
    body=clean(d['body'],100000)
    refs=d['sources']
    check(title and body and 1<=len(refs)<=80,'请提供报告标题、正文与依据。')
    rows=[study.source(ref) for ref in refs]
    check([citation(r) for r in rows]==refs,'原文已变更，请重新读取。')
    anchors=evidence.resolve(body,rows)
    check(anchors==d.get('anchors',{}),'引用位置已改变，请重新核对。')
    snap=dict(title=title,body=body,url='',publication='',at=lib.now(),author='DSH',
              locator=lib.now()[:10],coverage='综合分析',sources=refs,session=session,anchors=anchors)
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
        uid=desk.uid()
        check(not (lib.base()/(uid+'.json')).exists(),'报告编号冲突。')
        row=dict(id=uid,rev=0,key='report:'+uid,version=1,pending=0,versions=[snap],
                 via=['知识收集 · DSH'],state='研读中',kind='研究报告',star=False,
                 subject=target,tags='',reason='',question='',reviewAt='',notes='',events=[])
    return lib.commit(row)
