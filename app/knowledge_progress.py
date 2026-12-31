"""Topic-local checkpoints. Personal judgments never enter the assistant projection."""
import hashlib
import json

import desk
import knowledge as lib
import knowledge_gaps as gaps
import knowledge_plans as plans
import knowledge_research as research
from desk import clean,check,ident

STAGES=('资料收集','深入研究','实验验证','成果整理')
FIELDS=('work','conclusions','judgment','questions','gaps','nextStep')


def fields(d):
    stage=d.get('stage',STAGES[0])
    check(stage in STAGES,'请选择研究阶段。')
    return dict(stage=stage,**{k:clean(d.get(k,''),1400) for k in FIELDS})


def validate(data):
    check(isinstance(data,dict) and len(data)<=300,'专题进度文件异常。')
    for key,r in data.items():
        ident(key)
        check(isinstance(r,dict) and type(r.get('rev')) is int and r['rev']>0 and
              all(isinstance(r.get(k),str) for k in ('at','basis','directory')) and
              r==dict(fields(r),rev=r['rev'],at=clean(r['at'],64),directory=ident(r['directory']),
                      basis=clean(r['basis'],64)),'专题进度损坏，请核对备份。')
    return data


def load():
    path=lib.base()/'progress.json'
    check(not path.is_symlink(),'专题进度路径异常。')
    if not path.exists():return {}
    check(path.stat().st_size<=1900000,'专题进度文件过大。')
    return validate(json.loads(path.read_text('utf8')))


def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True).encode()).hexdigest()


def snapshot(t):
    entry=load().get(t['id'],dict(fields({}),rev=0,at='',basis='',directory=t['directory']))
    index=lib.listing({},terms=t['facets'])
    info=gaps.insights(t,index)
    rows=[r for r in index['rows'] if gaps.inside(r,t) and r['state'] not in ('已撤回','已忽略')]
    basis=digest([t['question'],t['facets'],t['directory'],
                  sorted((r['id'],r['version'],r.get('epoch',1),r['pending']) for r in rows)])
    stale=bool(entry['basis'] and entry['basis']!=basis)
    local=entry['directory']==t['directory']
    jobs=[s for s in plans.listing()['jobs'] if s.get('directory')==t['directory']]
    last=max([t['at'],entry['at']]+[r['at'] for r in rows]+[s['at'] for s in jobs])
    reports=[r for r in rows if r['kind']=='研究报告']
    series=next((r for r in reports if r.get('topicSeries')==t['series']),None)
    lines=['研究专题「'+t['title']+'」 · '+t['question'],'研究目录　'+t['folder']+'（含子目录）',
           '最近更新　'+last[:16].replace('T',' '),
           '现有材料 '+str(len(rows)-len(reports))+' 份，报告 '+str(len(reports))+' 份'+
           ('，专题长文 v'+str(series['version']) if series else '')]
    if reports:lines.append('最近报告　'+reports[0]['title']+' v'+str(reports[0]['version']))
    if info['bad']:lines.append('部分材料无法读取，统计可能不全。')
    if info['stale']:lines.append('长文有 '+str(info['stale'])+' 处引用需复核。')
    for s in jobs[:3]:
        lines.append('同目录任务　'+s['title']+' · 已处理 '+str(s['completed'])+' 步，剩余 '+str(s['remaining'])+' 步')
    for facet in info['facets']:
        counts=['原文 '+str(facet['count'])+' 份']
        counts.extend(b['label']+' '+str(b['count'])+' 份' for b in facet['buckets'] if b['kind']!='original')
        lines.append('方向线索（关键词匹配）　'+facet['term']+' · '+facet['status']+' · '+'，'.join(counts))
    if stale:lines.append('研究范围或材料有变化，请先复核上次记录。')
    if local:
        lines.append('研究阶段　'+entry['stage'])
        for k,label in [('work','已完成'),('conclusions','上次结论，需核实依据'),('questions','未解问题'),
                        ('gaps','证据缺口'),('nextStep','下一步')]:
            if entry[k]:lines.append(label+'　'+entry[k])
    else:lines.append('专题已重新关联，原目录的进度未带入。')
    text='\n'.join(lines)
    return dict(text=text,entry=entry,stages=STAGES,basis=basis,stale=stale,local=local,
                tasks=[dict(id=j['id'],title=j['title'],status=j['status']) for j in jobs[:5]],
                signature=digest([t['id'],t['rev'],entry['rev'],basis,text]))


def save(t,s,values,*,assistant=False):
    data=load()
    r=dict(fields(values),rev=s['entry']['rev']+1,at=lib.now(),directory=t['directory'],
           basis=s['entry']['basis'] if assistant and s['stale'] else s['basis'])
    data[t['id']]=r
    lib.write(lib.base()/'progress.json',validate(data))
    return dict(rev=r['rev'])


def proposal(op,folder,args):
    title=clean(args.get('title',''),80)
    matches=[t for t in research.topics() if t['folder']==folder and folder and not t['archived']
             and (not title or t['title']==title)]
    check(len(matches)==1,'请先在研究专题中选择对应目录，同目录有多项时请指定专题全名。')
    t=matches[0]
    s=snapshot(t)
    p=dict(folder=folder,title=t['title'],series=t['series'],signature=s['signature'])
    if op=='resumeResearch':return dict(p,context=s['text'])
    note=clean(args.get('body'),600)
    check(note and s['local'],'请提供进展，或先在专题里核对重新关联的目录。')
    check(len(s['entry']['work']+'\n'+note)<=1400,'进展较长，请先在专题中整理已完成工作。')
    return dict(p,addition=note)


def execute(p):
    t=research.resolve(p['series'])
    s=snapshot(t)
    check(p['signature']==s['signature'] and p['folder']==t['folder'],'专题或材料已更新，请重新核对。')
    if p['action']=='resumeResearch':
        return dict(status='已提供核对过的研究进度',folder=t['folder'],context=s['text'])
    e=s['entry']
    save(t,s,dict(e,work=e['work']+'\n'+p['addition']),assistant=True)
    return dict(status='已追加专题进展',folder=t['folder'],research=t['id'],title=t['title'])


def action(d):
    with lib.writing():
        t=research.resolve(d['series'])
        check(t['rev']==d.get('topicRev') and t['folder']==d.get('folder'),'专题或目录已变化。')
        s=snapshot(t)
        if d['op']=='knowledgeProgressRead':return s
        check(d.get('signature')==s['signature'],'进度或材料已更新，请复制修改后重新打开。')
        if d['op']=='knowledgeProgressResume':return dict(text=s['text'])
        check(d['op']=='knowledgeProgressSave' and d.get('confirm') is True,'请确认更新专题进度。')
        return save(t,s,d)
