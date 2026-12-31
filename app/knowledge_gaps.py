"""Local, explainable topic coverage and links. Never use notes or pending editions."""
import re
import desk
import knowledge as lib
import knowledge_library as shelf
import knowledge_research as research
from desk import check


def inside(r,topic):
    folder=topic['folder']
    return any(p==folder or p.startswith(folder+' / ') for p in shelf.paths(r))


def eligible(r):
    return not r.get('sources') and not r.get('repoVersion') and r['kind']!='研究报告'


def tags(r):
    return {lib.fold(s) for s in re.split(r'[,，、;；\s]+',r['tags']) if s}


def insights(t,index=None):
    terms=t['facets']
    if index is None:index=lib.listing({},terms=terms)
    rows={r['id']:r for r in index['rows'] if r['state'] not in ('已忽略','已撤回')}
    report=next((r for r in rows.values() if r.get('topicSeries')==t['series']),{})
    refs={s['id']:s for s in report.get('sources',[])}
    local={k:r for k,r in rows.items() if inside(r,t) and eligible(r)}
    common=set().union(*(tags(r) for r in local.values()))

    def current(ref):
        r=rows.get(ref['id'])
        return r and r['version']==ref['version'] and r.get('epoch',1)==ref['epoch']

    def cited(k):
        return k in refs and current(refs[k])

    facets=[]
    for term in terms:
        hits=[k for k,r in local.items() if term in r['hits']]
        bodies=[k for k in hits if local[k]['hits'][term]]
        if not hits:status='未找到材料'
        elif not bodies:status='仅标题命中'
        elif all(local[k]['coverage'] in ('摘要','日报转述') for k in bodies):status='仅有摘要或转述'
        elif len(bodies)==1:status='正文仅命中一份'
        else:status='正文命中多份'
        facets.append(dict(term=term,status=status,count=len(hits),examples=(bodies+[k for k in hits if not local[k]['hits'][term]])[:5],
                           pending=sum(bool(local[k]['pending']) for k in hits),cited=sum(bool(cited(k)) for k in hits)))

    related=[]
    for k,r in rows.items():
        if k in local or k==report.get('id'):continue
        reasons=[]
        if cited(k):reasons.append('长文已引用')
        linked=[rows[s['id']]['title'] for s in r.get('sources',[]) if s['id'] in local and current(s)]
        if linked:reasons.append('引用了「'+linked[0]+'」')
        if r.get('hits'):reasons.append('命中方向 · '+'、'.join(list(r['hits'])[:3]))
        shared=sorted(tags(r)&common)
        if shared:reasons.append('相同标签 · '+'、'.join(shared[:3]))
        if not reasons:continue
        score=10*bool(cited(k))+5*bool(linked)+2*len(r['hits'])+bool(shared)
        related.append(dict(id=k,rev=r['rev'],reasons=reasons,score=score,
                            link=eligible(r) and t['folder'] not in r.get('removed',{})))
    related.sort(key=lambda r:-r['score'])
    return dict(facets=facets,related=related[:15],total=len(related),bad=index['bad'],
                stale=sum(not current(s) for s in refs.values()),report=bool(report))


def action(d):
    change=d['op']=='knowledgeResearchLink'
    with lib.writing() if change else desk.LOCK:
        t=research.resolve(d['series'])
        check(t['rev']==d.get('topicRev') and t['folder']==d.get('folder'),'专题或目录有变，请重新打开。')
        if not change:return insights(t)
        check(d.get('confirm') is True,'请确认关联目录。')
        r=lib.require(d)
        snap=lib.version(r)
        check(not inside(r,t) and t['folder'] not in r.get('removed',{}) and
              eligible(dict(snap,kind=r['kind'])) and not snap.get('origin',{}).get('archive'),
              '材料已关联、被移除或不适合直接关联。')
        out=shelf.relocate(d,t['folder'],True)
        return dict(id=out['id'],rev=out['rev'])
