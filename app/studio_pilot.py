"""Single project from approved public discovery to local trial. Never accepts a film."""
import os
import re

import desk
from desk import check
import studio_audit as audit
import studio_commission as commission
import studio_content as content
import studio_dossier as dossier
import studio_editorial as editor
import studio_inputs as inputs
import studio_materials as materials
import studio_progress as progress
import studio_topics as topics
import studio_visuals as visuals


def scope(p):
    check(480<=p['documents']['topic']['seconds']<=600,'自主长片的目标时长为八至十分钟。')
    trial=commission.scope(p)
    home=inputs.root(p['projectId'])
    if 'study' in trial:
        check(inputs.read(home/'委托.json').get('pilot')==1,'请从新工程启动，已有委托保持不变。')
        research=None
    else:
        check(p['rev']==1 and not p['approvals'],'仅从未审阅的新立项启动。')
        research=dossier.scope(p,[],True)
    return dict(version=1,research=research,trial=trial,visuals=visuals.scope(),extraPictures=8)


def shortlist(body,lines,title,art):
    """A short phrase on a cover can itself be a claim. Compare within one take."""
    def allowed(s):
        return (not re.fullmatch('[零一二三四五六七八九十百千万亿年月日分之点]+',s) and editor.safe(s) and not re.search(r'震惊|秘诀|颠覆|唯一|彻底|真相|竟然|实拍|绝对|[{}…]',s)
                and any(editor.headline(x,s) for x in lines))
    def score(s):
        return len(topics.grams(title) & topics.grams(s))*4 + len(s)/15
    candidates=list(dict.fromkeys(x.strip() for x in art if 3<=len(x.strip())<=12 and allowed(x.strip())))
    candidates.sort(key=score,reverse=True)
    chosen=[]
    for s in candidates:
        if not any(s in t or t in s for t in chosen):
            chosen.append(s)
    check(len(chosen)>=3,'缺少与口播相符的三组封面短句。')
    return chosen[:3]


def packaging(p,pictures,poll):
    import studio_direction
    from studio_design import validate
    docs=p['documents']
    body=docs['copy']['body']
    lines=body.splitlines()
    shots=docs['script']['shots']
    title=docs['topic']['title']
    study=p['research']['study']
    product=editor.packaging(p,poll)
    words=[]
    for s in shots:
        note=studio_direction.instructions(s)
        words.extend([s['chapter'],note['title'],*note['labels']])
    art=shortlist(body,lines,title,product['artwork']+words)
    options=product['titles']
    supported=[x for x in options if editor.headline(body,x) and not re.search('独家|实拍|真相|竟然|颠覆|揭秘',x)]
    primary=title if title in supported else next(iter(supported),None)
    check(primary,'标题与正文缺少呼应。')
    titles=list(dict.fromkeys([primary]+supported+[primary.rstrip('？')+'｜'+s for s in dict.fromkeys(words) if s in body]))
    check(len(titles)>=10,'合格备选标题不足。')
    for i,v in enumerate(product['introductions'].values()):
        # Start from verified project text, never carry through an unchecked promotional paragraph.
        heading=study['finding'] if i==0 else primary+'\n'+study['finding']
        v.update(index=1,cover=1,description=heading+'\n'+study['limit']+'\n\n{chapters}\n\n'+
                 '画面包含生成插画与动态示意，旁白为合成语音，配乐来自授权曲库。\n资料索引\n'+
                 '\n'.join('%d. %s　%s'%(n,x['title'],x['url']) for n,x in enumerate(materials.catalogue(p),1)),
                 comment=next((s for s in lines[1:] if s.endswith('？') and len(s)<60),primary))
    import studio_jacket
    art=studio_jacket.phrases(primary,titles[:12],art+words,body)
    by_id={pic['shot']:pic for pic in pictures if pic.get('role')=='主景'}
    selected=[]
    for i,caption in enumerate(art):
        def score(s):
            pic=by_id[s['id']]
            key=topics.grams(caption+(primary if i==0 else ''))
            return len(key & topics.grams(s['line']+s['chapter']))+pic['matches'][pic['selected']-1]*5
        plate=max((s for s in shots if s['id'] in by_id and s['id'] not in selected),key=score)
        selected.append(plate['id'])
    checks=studio_jacket.inspect(p,pictures,shots,art,selected,poll)
    proof=dict(lines=[studio_jacket.layout(s,words,body) for s in art],checks=checks,graphic=not all(x['passCheck'] for x in checks),shots=selected,artwork=art,retained=sum(t in titles[:12] for t in options),candidates=len(options))
    return validate(dict(product,titles=titles[:12],artwork=art)),proof


def run(p,home,job,report,poll):
    options=job['options']
    check(scope(p)==options,'自主制作范围已变化。')
    trial=options['trial']
    job['pilot']=dict(pid=os.getpid(),project=p['projectId'],started=p['rev'])
    if options['research']:
        data=dossier.gather(p,options['research'],report,poll,extended=True)
        study=dossier.archive(p,home,data,poll)
        job['study']=dict(study,extra=[],original=data['grant']['original'])
        progress.checkpoint(report,'补查归档',len(study['groups']),len(study['rounds']),'篇可用')
        check(commission.scope(p)==trial,'素材库或本机环境在补查中变化。')
        trial=commission.scope(p,study['key'])
    check(trial.get('visuals')==options['visuals'] and trial['tracks']==options['trial']['tracks'],
          '授权素材在补查中变化。')
    result=commission.run(p,home,dict(mode='pilot',options=trial),report,poll)
    film=result['documents']['film']
    check(480*30<=film['frames']<=600*30 and 'film' not in result['approvals'],'成片状态异常。')
    job.update(result=result['rev'])
    progress.checkpoint(report,'全片待验收',version=result)
    review=audit.review(result,report,poll)
    with desk.LOCK,content.database() as db:
        current=content.get(db,p['projectId'],desk.journal())
        check(commission.version(current)==commission.version(result),content.CONFLICT)
        poll()
        job.update(review=review,state='done',message='自主试映完成，审片提示 %d 处，待本人验收。'%len(review['issues']))
