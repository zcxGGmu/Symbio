"""A plan can only publish a new reviewed report based on its exact source versions."""
import hashlib
import json
import re

import desk
import engine
import knowledge as lib
import knowledge_evidence as evidence
import knowledge_library as shelf
import knowledge_plans as plans
import knowledge_study as study
import knowledge_topic as topic
from desk import check, clean


def prepare(job,d,*,changes=None):
    root=job['folder']
    check(plans.bindings([root])[root]==job['directory'],'研究目录已变化，请先恢复。')
    refs=[ref for ref in job['done'] if 'key' in ref]
    rows,materials,allowed=[],[],{}
    def inline(text):
        return ' '.join(text.split()).replace('[','［').replace(']','］')
    lines=['## 研究目标',inline(job['body']),'','## 证据摘录']
    for i,ref in enumerate(refs,1):
        if changes is not None:
            current=lib.read(ref['id'])
            pointer=study.pointer(current)
            if any(ref.get(k)!=value for k,value in pointer.items()):
                v=lib.version(current)
                changes.append(dict(index=i,oldVersion=ref['version'],**pointer,title=v['title'],coverage=v['coverage']))
                ref.update(pointer,title=v['title'],coverage=v['coverage'])
        row=study.source(ref,strict=True)
        check(ref['folder'] in shelf.paths(row),'原文已移出研究范围，请先恢复。')
        v=lib.version(row)
        chunk,allowed[row['id']]=topic.excerpts(row,i,36000//len(refs))
        if changes and changes[-1]['index']==i:
            changes[-1]['parts']=chunk['parts']
        rows.append(row)
        materials.append(dict(index=i,title=v['title'],coverage=v['coverage'],dateOrLocator=v['locator'],**chunk))
        first=chunk['parts'][0]
        quote=inline(first['text'])
        lines.append('- '+inline(v['title'])+' · '+v['coverage']+' — '+quote[:200]+('…' if len(quote)>200 else '')+' '+first['marker'])
    lines.extend(['','## 结论与局限','待核订','','## 下一步','待补充'])
    payload=dict(topic=job['title'],question=job['body'],previous='',materials=materials)
    prompt=topic.PROMPT+json.dumps(payload,ensure_ascii=False,indent=1)
    sources=[shelf.citation(row) for row in rows]
    binding=[job['id'],job['rev'],sources,desk.ZONE.practice]
    signature=hashlib.sha256((prompt+json.dumps(binding,sort_keys=True)).encode()).hexdigest()
    backend=d.get('backend','dsh')
    check(backend in ('dsh','codex'),'请选择研读方式。')
    context=dict(op='knowledgeStudy',scene='review',topicReport=True,practice=desk.ZONE.practice,
                 signature=signature,instructions=topic.ROLE,backend=backend)
    if backend=='codex':
        from ai_providers.codex import MODELS
        context.update(model=d.get('model',MODELS[0]),effort=d.get('effort','medium'))
    plan=dict(signature=signature,sources=sources,text=job.get('draft','\n'.join(lines)))
    return plan,rows,allowed,prompt,context


def publish(job,plan,rows,allowed,text):
    key=desk.ident(job['reportId'])
    session='plan-'+job['id']
    req=dict(folder=job['folder'],title=job['title'],body=text,sources=plan['sources'],
             anchors=evidence.resolve(text,rows,allowed))
    if (lib.base()/(key+'.json')).exists():
        # A crash after committing the report must not create another copy.
        row=lib.read(key)
        v=lib.version(row)
        check(v.get('session')==session and v['body']==text and not row.get('trashed')
              and v.get('sources')==req['sources'],'报告已存在，请在书架核对。')
    else:
        row=shelf.report(req,session,author='本人核订',new_id=key)
    job['done'].append(dict(kind='report',id=key,title=job['title'],folder=job['folder'],version=row['version']))
    job.pop('draft',None)
    return plans.put(job,'complete','研究报告已保存')


def recover(job,d,op):
    # Rebuild only the pointers for completed sources, preserving identity, folder and citation order.
    candidate=dict(job,done=[dict(step) for step in job['done']])
    changes=[]
    try:
        plan,rows,allowed,_,_=prepare(candidate,d,changes=changes)
        check(changes,'当前依据未换版，请重新打开核订报告。')
    except (ValueError,OSError) as exc:
        if op=='Rebind':raise
        reason=str(exc) if isinstance(exc,ValueError) else '暂时无法读取来源，请先恢复原件。'
        return dict(text=job.get('draft',''),changes=[],signature='',reason=reason)
    if op=='Recovery':
        return dict(text=job.get('draft',''),suggested=plan['text'],changes=changes,signature=plan['signature'],reason='')
    check(d.get('signature')==plan['signature'],'材料已变化，请重新核对。')
    confirmed=d.get('confirmed')
    check(d.get('confirm') is True and isinstance(confirmed,list) and all(type(n) is int for n in confirmed)
          and confirmed==[c['index'] for c in changes],'请逐份确认受影响的引用。')
    text=clean(d.get('text'),36000)
    evidence.resolve(text,rows,allowed)
    candidate['draft']=text
    return plans.put(candidate,'review','已核对变更并保存草稿，请继续核订报告')


def action(d,op):
    with lib.writing():
        job=plans.get(d)
        check(job['phase']=='review','任务未进入报告核订阶段。')
        if op in ('Recovery','Rebind'):return recover(job,d,op)
        plan,rows,allowed,prompt,context=prepare(job,d)
        if op=='Draft':return plan
        check(d.get('signature')==plan['signature'],'材料已变化，请重新预览。')
        if op=='Model':return dict(prompt=prompt,**engine.preview(prompt,context))
        check(d.get('confirm') is True,'请确认本次操作。')
        if op in ('Keep','Publish'):
            text=clean(d.get('text'),36000)
            check(text,'请填写报告内容。')
            if op=='Publish':return publish(job,plan,rows,allowed,text)
            job['draft']=text
            return plans.put(job,'review','报告草稿已保存')
    trace={}
    raw=engine.generate(prompt,ticket=d.get('ticket'),context=context,trace=trace)
    with lib.writing():
        job=plans.get(d)
        check(prepare(job,d)[0]['signature']==plan['signature'],'原文已变化，请重新预览。')
        text=re.sub(r'^\x60{3}(?:markdown|md)?\s*|\s*\x60{3}$','',clean(raw,36000),flags=re.I)
        check(text,'没有生成正文。')
        warning=''
        try:evidence.resolve(text,rows,allowed)
        except ValueError as exc:warning=str(exc)
        job['calls']+=1
        plans.put(job,'review','已生成候选稿，请核对后保存')
        return dict(text=text,warning=warning,model=trace.get('model',''),job=job,
                    signature=prepare(job,d)[0]['signature'])
