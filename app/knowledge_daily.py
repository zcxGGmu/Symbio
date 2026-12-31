"""Daily subject briefings. Only public feed entries enter the local cache."""
from datetime import date, timedelta
from functools import lru_cache
import hashlib
import json
import re

import desk
import knowledge as lib
import knowledge_library as shelf
from desk import check, clean

TOPICS={
    '世界模型':('世界模型,world model,world models,video prediction,action-conditioned,latent dynamics,V-JEPA,DreamerV3,环境建模,动作预测',
             '模型怎样预测动作后果？预测能否改善规划和决策？'),
    '具身智能':('具身智能,机器人,embodied AI,embodied agent,robotics,robot,robots,robotic,VLA,vision-language-action,robot manipulation',
             '如何把理解转为可靠动作？新任务和新环境下是否有效？'),
    'Agent':('智能体,agent,agents,agentic,tool use,tool calling,computer use,SWE-bench,智能体评测,工具调用',
             '智能体怎样完成任务、利用反馈并减少重复失败？'),
    'Agent 架构':('多智能体,记忆管理,上下文工程,智能体架构,智能体编排,multi-agent,multiagent,agent architecture,agent architectures,agent memory,agentic workflow,agent framework,context engineering,agent harness,orchestration,agentic workflows',
             '在 Symbio 中怎样设计记忆、任务分工、工具调用和独立复核？')
}
PRESETS=['arXiv · 人工智能','arXiv · 信息检索','arXiv · 机器人','arXiv · 计算机视觉',
         'arXiv · 机器学习','OpenAI','DeepMind','Google AI','NVIDIA 技术博客']
DEFAULT={k:dict(enabled=True,include=words,exclude='',question=q) for k,(words,q) in TOPICS.items()}
DEFAULTS=dict(topics=DEFAULT,priority='世界模型',limit=4)
DAY=re.compile(r'\d{4}-\d\d-\d\d')
LIMIT=120


def normalize(settings):
    check(isinstance(settings,dict) and isinstance(settings.get('topics'),dict)
          and set(settings['topics'])==set(TOPICS) and settings.get('priority') in TOPICS
          and settings.get('limit') in (2,4,6,8,12),'请核对每日知识设置。')
    result={}
    for k in TOPICS:
        t=settings['topics'][k]
        check(type(t.get('enabled')) is bool,'请核对专题开关。')
        value=dict(enabled=t['enabled'],include=clean(t['include'],300),
                   exclude=clean(t['exclude'],240),question=clean(t['question'],300))
        check(value['question'] and re.search(r'[^，、,\s]',value['include']),'请填写专题问题和匹配词。')
        result[k]=value
    return dict(topics=result,priority=settings['priority'],limit=settings['limit'])


def tokens(text):
    return [s.strip() for s in re.split('[，,、\n]',text) if s.strip()]


@lru_cache(maxsize=512)
def pattern(word):
    # Match VLA but not "Vladimir", agent but not reagent. Accept typographic hyphens.
    escaped=re.sub(r'\\[ -]',r'[\\s‐‑–-]+',re.escape(lib.fold(word)))
    edge=r'[a-z0-9]'
    return re.compile(('(?<!'+edge+')' if word[0].isascii() else '')+escaped+
                      ('(?!'+edge+')' if word[-1].isascii() else ''))


def rules(cfg):
    return {k:tuple([(w,pattern(w)) for w in tokens(t[field])] for field in ('include','exclude'))
            for k,t in cfg['topics'].items() if t['enabled']}


def match(text,compiled):
    out={}
    for k,(include,exclude) in compiled.items():
        hits=[word for word,regex in include if regex.search(text)]
        if hits and not any(regex.search(text) for _,regex in exclude):out[k]=hits[:8]
    return out


def identity(entry):
    key,publication=lib.canonical(lib.address(entry['url']))
    return hashlib.sha256((key+'\n'+publication).encode()).hexdigest()[:24]


def title_key(title):
    return re.sub(r'[\W_]+','',lib.fold(title))


def without_templates(text):
    return re.sub('年度工作总结|年度报告|研究进展|工作汇报',' ',text)


def terms(title):
    title=without_templates(title)
    words=re.findall(r'[a-z][a-z0-9-]{2,}',lib.fold(title))
    words.extend(s[i:i+2] for s in re.findall(r'[\u4e00-\u9fff]+',title) for i in range(len(s)-1))
    return set(words)-set('the and for with from through are how can using based into via new model models language large'.split())


def index():
    # No notebook annotations, conversations, or private text leave the machine.
    result={}
    titles={}
    related=[]
    for file in lib.base().glob('*.json'):
        if not re.fullmatch('[a-f0-9]{16}',file.stem):continue
        try:
            row=lib.read(file.stem)
            v=lib.version(row)
            result[row['key']]=(file.stem,{s['publication'] for s in row['versions']},
                row.get('trashed') or row['state'] in ('已撤回','已忽略'))
            if result[row['key']][2]:continue
            title=row.get('displayTitle') or v['title']
            for text in (title,v['title']):
                key=title_key(text)
                if len(key)>=12:titles.setdefault(key,file.stem)
            related.append((file.stem,terms(title)))
        except (KeyError,ValueError,TypeError,IndexError,OSError):
            continue
    return result,titles,related


def classification(entry,idx):
    key,publication=lib.canonical(entry['url'])
    found=idx[0].get(key)
    if found:
        uid,pubs,inactive=found
        if inactive:return '排除',''
        if publication and publication not in pubs and all(
                not p or int(p[1:])<int(publication[1:]) for p in pubs):
            return '新版',uid
        return '库内已有',uid
    same=idx[1].get(title_key(entry['title']))
    if same:return '同名待核',same
    words=terms(entry['title'])
    if len(words)>1:
        overlap,uid=max(((len(words&t),uid) for uid,t in idx[2]),default=(0,''))
        if overlap>=2:return '相关研究',uid
    return '新线索',''


def directory():
    root=lib.base()/'briefs'
    check(not root.is_symlink(),'简报目录异常。')
    return root


def days():
    return sorted((p.stem for p in directory().glob('*.json') if DAY.fullmatch(p.stem)
                   and p.is_file() and not p.is_symlink()),reverse=True)


def path(day):
    check(isinstance(day,str) and DAY.fullmatch(day) and date.fromisoformat(day),'简报日期无效。')
    p=directory()/(day+'.json')
    check(not p.is_symlink(),'简报路径无效。')
    return p


def load(day):
    p=path(day)
    if p.is_file():return json.loads(p.read_text('utf-8'))
    return dict(day=day,at='',items=[],results=[],duplicates=0,known=0,repeated=0,older=0)


def store(report):
    directory().mkdir(exist_ok=True)
    lib.write(path(report['day']),report)


def rank(row):
    title=lib.fold(row['title'])
    score=sum(pattern(word).search(title) is not None for words in row.get('topics',{}).values() for word in words)
    return (row['locator'],bool(row['body']),score,len(row['body']))


def fair(rows,topics,limit):
    """Round-robin distinct papers, preferring a title hit over an incidental mention."""
    if limit<=0:return
    buckets={k:[] for k in topics}
    other=[]
    for r in sorted(rows,key=rank,reverse=True):
        owners=[k for k in buckets if k in r.get('topics',{})]
        if not owners:other.append(r)
        for k in owners:buckets[k].append(r)
    used=set()
    for k,bucket in buckets.items():
        bucket.sort(key=lambda r:any(pattern(w).search(lib.fold(r['title'])) for w in r['topics'][k]),reverse=True)
    while len(used)<limit:
        progress=False
        for k,items in buckets.items():
            while items and items[0]['url'] in used:items.pop(0)
            if not items:continue
            r=items.pop(0)
            used.add(r['url'])
            progress=True
            yield r
            if len(used)>=limit:return
        if not progress:break
    yield from other[:limit-len(used)]


def order(settings):
    return list(dict.fromkeys([settings['priority'],*TOPICS]))


def extract(row):
    """Choose a source sentence, never turn a title into an asserted finding."""
    body=row['body'].strip()
    if not body:return ''
    pieces=re.split(r'(?<=[.!?])\s+|(?<=[。！？])',body)
    regexes=[pattern(w) for hits in row['topics'].values() for w in hits]
    def score(s):
        return (45<=len(s)<=470, bool(re.search(
            r'\b(we|our|introduce|propose|present|show|results?)\b|提出|发现|实验',s,re.I)),
            sum(bool(regex.search(lib.fold(s))) for regex in regexes))
    s=max(pieces,key=score)
    return s[:440]+('…' if len(s)>440 else '')


def summarize(report,cfg):
    """Generate a distinct lead for each active topic, even without a model."""
    leads=[]
    active=[k for k in order(cfg) if cfg['topics'][k]['enabled']]
    # Assign scarce leads first so a multi-topic paper doesn't crowd out a specialist.
    for k in sorted(active,key=lambda t:sum(t in r['topics'] and not r.get('skip') for r in report['items'])):
        t=cfg['topics'][k]
        candidates=[r for r in report['items'] if k in r['topics'] and not r.get('skip')
                    and r['kindOfMatch']!='同名待核' and not r.get('hidden')]
        distinct=[r for r in candidates if all(r['key']!=l['key'] for l in leads)]
        def relevant(row):
            words=row['topics'][k]
            return (any(pattern(w).search(lib.fold(row['title'])) for w in words),
                    row['locator'],len(row['topics'])==1,len(words),rank(row))
        winner=max(distinct,key=relevant) if distinct else {}
        leads.append(dict(topic=k,question=t['question'],key=winner.get('key',''),count=len(candidates)))
    report['leads']=sorted(leads,key=lambda r:active.index(r['topic']))


def publish(rows,results,settings):
    """Called under the shelf write lock. Preserve previous same-day successes on retries."""
    now=lib.now()
    day=now[:10]
    report=load(day)
    idx=index()
    previous={r['key']:r for r in report['items']}
    seen=set()
    since=(date.fromisoformat(day)-timedelta(days=7)).isoformat()
    for prior in days():
        if since<=prior<day:seen.update(r['key'] for r in load(prior)['items'])
    unique={}
    older=duplicates=known=repeated=0
    for row in rows:
        if not row.get('topics'):continue
        if not since<=row['locator']<=day:
            older+=1
            continue
        key=identity(row)
        if key in unique:
            duplicates+=1
            unique[key]['topics'].update(row['topics'])
            continue
        unique[key]=dict(row,key=key)
    latest={}
    for row in unique.values():
        uid,pub=lib.canonical(row['url'])
        if pub:latest[uid]=max(latest.get(uid,0),int(pub[1:]))
    for key,row in unique.items():
        uid,pub=lib.canonical(row['url'])
        if key in previous:continue
        if key in seen:
            repeated+=1
            continue
        kind,related=classification(row,idx)
        if kind in ('库内已有','排除'):
            known+=1
            continue
        if uid in latest and (not pub or int(pub[1:])<latest[uid]):
            duplicates+=1
            continue
        row.update(kindOfMatch=kind,related=related,point=extract(row))
        previous[key]=row
    # Keep processed rows and apply new rules to the remaining same-day candidates.
    compiled=rules(settings)
    for row in previous.values():
        row['topics']=match(lib.fold(row['title']+' '+row['body']),compiled)
    retained=[r for r in report['items'] if r.get('skip') or r.get('filed')]
    items=retained+list(fair([r for r in previous.values() if r['topics'] and not r.get('skip') and not r.get('filed')],
                            order(settings),LIMIT-len(retained)))
    if not all(r['error'] for r in results) or not report['at']:
        report.update(duplicates=duplicates,known=known,repeated=repeated,older=older)
    report.update(at=now,items=items,results=results)
    summarize(report,settings)
    store(report)
    for old in days()[31:]:
        path(old).unlink(missing_ok=True)
        reviews=lib.base()/'brief-reviews'
        if not reviews.is_symlink():(reviews/(old+'.json')).unlink(missing_ok=True)
    return day



def view(d):
    import knowledge_feeds as feeds
    stamps=days()
    day=d.get('day') or (stamps[0] if stamps else lib.now()[:10])
    report=load(day)
    cfg=feeds.config()['focus']
    idx=index()
    for e in report['items']:
        kind,related=classification(e,idx)
        if kind=='排除':
            e['hidden']=True
            continue
        # Library changes can also come from the regular inbox or manual capture.
        if kind=='库内已有':e['filed']=related
        if not e.get('filed'):
            e.update(kindOfMatch=kind,related=related)
    report['items']=[e for e in report['items'] if not e.get('hidden')]
    for entry in report['items']:
        if entry.get('related'):
            known=next((tokens for uid,tokens in idx[2] if uid==entry['related']),set())
            entry['common']=sorted(terms(entry['title']) & known)[:6]
    if day==lib.now()[:10] or 'leads' not in report:
        summarize(report,cfg)
    else:
        active={r['key'] for r in report['items'] if not r.get('skip')}
        for lead in report['leads']:
            if lead['key'] not in active:lead['key']=''
    return dict(report,days=stamps,config=cfg,presets=PRESETS)


def process(d):
    import knowledge_feeds as feeds
    report=load(d['day'])
    entry=next((e for e in report['items'] if e['key']==d['key']),None)
    check(entry and identity(entry)==d['key'],'简报内容有变化，请刷新。')
    check(not entry.get('filed'),'已经收录，请刷新。')
    mode=d['mode']
    if mode in ('skip','restore'):
        entry['skip']=mode=='skip'
        store(report)
        return dict(ok=True)
    check(mode in ('save','later'),'无效的简报操作。')
    subjects=d.get('subjects',[])
    check(isinstance(subjects,list) and 0<len(subjects)<=len(TOPICS)
          and all(t in TOPICS for t in subjects),'请勾选至少一个专题。')
    catalog=shelf.catalog(lib.listing({})['rows'])
    paths=list(dict.fromkeys(catalog.get(lib.fold(t),t) for t in subjects))
    check(classification(entry,index())[0] not in ('排除','库内已有'),'资料已收录或已撤回，请刷新。')
    # Always use the saved feed entry, never title/URL/body supplied by the browser.
    row=lib.capture(dict(entry,subject=paths[0]),entry['author'],filed=True)
    before=shelf.paths(row)
    for dst in paths[1:]:
        if dst not in before:row.setdefault('also',[]).append(dst)
    if mode=='later' and row['rev']==1:row['state']='稍后'
    if before!=shelf.paths(row) or mode=='later' and row['rev']==1:lib.commit(row)
    entry['filed']=row['id']
    store(report)
    lib.write(lib.base()/'candidates.json',feeds.after_filing(feeds.inbox(),{entry['key']}))
    return dict(id=row['id'],pending=row.get('pending',0))
