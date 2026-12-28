"""Check the actual subject on a cover, independently of the illustrated atmosphere."""
import re

from desk import check
import studio_audit as audit
import studio_director_tools as tools
import studio_editorial as editor
import studio_inputs as inputs
import studio_topics as topics
from studio_progress import checkpoint


def phrases(title, headings, words, body):
    """Prefer complete, compact clauses over a single proper name or a statistic."""
    anchors=topics.grams(title)
    segments=[]
    for t in headings:
        if t not in body and not editor.headline(body,t):
            continue
        for part in re.split('[，。！：｜]',t):
            if (6<=len(part)<=16 and not re.search('我|你|关于|聊聊|说起|真相|是不是|震惊|^为了|^[这那让但在]|[「」…]',part)
                    and (part in body or editor.headline(body,part)) and len(anchors & topics.grams(part))>=2):
                segments.append(part)
    def grade(x):
        return len(anchors & topics.grams(x))+4*x.endswith('？')-abs(len(x)-11)*.18
    captions=[]
    for candidate in sorted(set(segments),key=lambda s:(-grade(s),s)):
        if all(topics.normalize(candidate)!=topics.normalize(x) for x in captions):
            captions.append(candidate)
    tags=sorted(dict.fromkeys(t for t in words if t in title and t in body and 3<=len(t)<=6
                              and not re.search('让|为了|的|怎么|为什么|如何|^[一这那]|[，？]',t)),key=title.index)
    if len(tags)>=2 and tags[0] not in tags[-1] and tags[-1] not in tags[0]:
        captions.insert(1,tags[0]+'与'+tags[-1])
    eligible=[s for s in words if s in body and 2<=len(s)<=10 and not re.search('^我|^这|^他|^让|^把|^为了|[，。]|[的中在上]$',s)]
    for x in sorted(dict.fromkeys(eligible),key=grade,reverse=True):
        if (not re.fullmatch('[零一二三四五六七八九十百千万亿年月日分之点]+',x)
                and not any(x in old or old in x for old in captions)):
            captions.append(x)
    return list(dict.fromkeys(captions+words[:3]))[:3]


def layout(value,words,body=''):
    from itertools import combinations
    # Choose breaks between verified expressions. Measure the final type in the renderer.
    protected=set()
    for term in [*words,'为什么','如何','怎样','到底','一个','一次','一把','哪种']:
        if 2<=len(term)<=5:
            for hit in re.finditer(re.escape(term),value):
                protected.update(range(hit.start()+1,hit.end()))
    candidates=[]
    for n in range(1,5):
        for breaks in combinations(range(1,len(value)),n-1):
            edges=(0,*breaks,len(value))
            parts=[value[a:b] for a,b in zip(edges,edges[1:])]
            lengths=list(map(len,parts))
            if max(lengths)>7 or any(part[0] in '？！、。' for part in parts):
                continue
            score=max(lengths)+n*.95+sum((x-len(value)/n)**2 for x in lengths)*.10
            # In an assembled heading, prefer a break between attested fragments.
            if value not in body:
                score+=sum(3 for i in breaks if body.count(value[i-1:i+1])>=2)
            score+=8*len(protected.intersection(breaks))+4*(min(lengths)==1)
            if any(part.endswith(('与','的','一','为')) for part in parts[:-1]):
                score+=2
            candidates.append((score,parts))
    return min(candidates)[1] if candidates else [value]


def strong(scores):
    # Require foreground evidence beyond a generic atmosphere match.
    return min(scores[:2])>.225 and min(scores[:2])-max(scores[2:])>.012


def inspect(p,pictures,shots,captions,selected,poll):
    edition=p['documents']['demo']['recipe']['edition']
    prompts=[]
    paths=[]
    by_id={s['id']:s for s in shots}
    linked=[]
    for caption,key in zip(captions,selected):
        picture=next(x for x in pictures if x['shot']==key)
        note=picture['prompt']
        subject=note.removeprefix(picture['angle']+', ').split(',')[0].strip()
        item=edition['art'][key]
        path=inputs.asset(p['projectId'],'image',item['token'])
        check(tools.media.digest(path)==item['sha256']==picture['sha256'],'封面候选图已变化。')
        paths.append(str(path))
        linked.append(len(topics.grams(caption)&topics.grams(by_id[key]['line']))>=2)
        prompts+=['a close up of a '+subject,'a large '+subject+' as the main subject']
    prompts+=['an empty room','a view of a landscape','a distant skyline','abstract shapes']
    features=tools.infer('rank',dict(images=paths,prompts=prompts),poll)
    rows=[]
    for i,row in enumerate(features['match']):
        scores=row[2*i:2*i+2]+row[-4:]
        rows.append(dict(shot=selected[i],linked=linked[i],positive=round(min(scores[:2]),4),
                         background=round(max(scores[2:]),4),passCheck=linked[i] and strong(scores)))
    return rows


def validate(p,options):
    f=p['documents'].get('film',{})
    check(f.get('mix',{}).get('director',{}).get('packaging') and
          options==dict(bundle=f['bundle']),'请打开本期独立试映。')
    audit.scope(p)


def redo(p,report,poll):
    import studio_covers
    import studio_pilot
    old=p['documents']['film']
    director=old['mix']['director']
    report('复核封面主体与原片主景，重新核对双平台包装')
    package,proof=studio_pilot.packaging(p,director['pictures'],poll)
    checkpoint(report,'封面主体检验',sum(x['passCheck'] for x in proof['checks']),3,'组通过')
    opts=dict(bundle=old['bundle'],shots=proof['shots'],captions=package['artwork'])
    return studio_covers.compose(p,opts,report,poll,edition=(package,proof))
