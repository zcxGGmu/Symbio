"""Independent public discovery with optional, separately authorized brief interpretation."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import hashlib
import json
import re
import subprocess
import threading
import time

import desk
import knowledge as library
import knowledge_daily as daily
import knowledge_clock
import knowledge_rules as rules
import knowledge_library as shelf
import news_sources
import review

CATALOG=dict(news_sources.CATALOG)
for code, label in [('AI','人工智能'),('IR','信息检索'),('LG','机器学习'),('RO','机器人'),('CV','计算机视觉')]:
    name='arXiv · '+label
    CATALOG[name]=dict(name=name,url='https://rss.arxiv.org/rss/cs.'+code,host='arxiv.org',
                       mode='paper',custom=False,category='研究',mixed=False)
DEFAULT=dict(hours=24,include='agent, memory, retrieval, benchmark, 记忆, 检索, 评测, 智能体',exclude='',
             feeds=daily.PRESETS,custom=[])
RUNNING=set()
GUARD=threading.Lock()


def normalize(d):
    feeds=d['feeds']
    custom=d['custom']
    desk.check(isinstance(custom,list) and len(custom)<=12 and isinstance(feeds,list)
        and 1<=len(feeds)+len(custom)<=16 and len(set(feeds))==len(feeds)
        and all(k in CATALOG for k in feeds),'请选择 1 至 16 个独立来源。')
    desk.check(d['hours'] in (6,12,24,48,168),'请重新选择频率。')
    for u in custom:news_sources.custom(dict(name='订阅',url=u,region='world'))
    tracks=d.get('tracks',{})
    desk.check(isinstance(tracks,dict) and len(tracks)<=32,'最多跟踪 32 个目录。')
    for name,query in tracks.items():
        desk.check(desk.clean(name,80) and terms(desk.clean(query,300)),'请核对跟踪目录和关键词。')
    return dict(hours=d['hours'],feeds=feeds,tracks=tracks,custom=list(dict.fromkeys(custom)),
                focus=daily.normalize(d.get('focus',daily.DEFAULTS)),
                include=desk.clean(d['include'],500),exclude=desk.clean(d['exclude'],500))


def terms(query):
    return [library.fold(s.strip()) for s in re.split('[，,、\\n]',query) if s.strip()]


def hits(words,text):
    return [w for w in words if daily.pattern(w).search(text)]


def tracking(folder):
    cfg=config()
    return dict(previous=cfg['tracks'].get(folder,''),enabled=load('clock.json',{}).get('enabled',False),
                hours=cfg['hours'],feeds=cfg['feeds'],customCount=len(cfg['custom']),
                mode=rules.effective(cfg).get(folder,{}).get('mode','candidate'))


def track(folder,query,expected):
    # One approval mutates one named rule, never the schedule or any publisher.
    desk.check(tracking(folder)==expected,'订阅设置有变化，请重新核对。')
    cfg=config()
    if query:cfg['tracks'][folder]=query
    else:cfg['tracks'].pop(folder,None)
    files={'subscriptions.json':normalize(cfg)}
    rules.retain(cfg,files,drop=folder)
    shelf.save_changes([],[],files)
    state='仅收候选，下次检查生效' if expected['enabled'] else '仅收候选，自动检查已暂停，可手动刷新'
    return dict(tracking=True,status='已保存跟踪规则，'+state if query else '已停止跟踪，保留已有候选',folder=folder)


def load(name,default):
    p=library.base()/name
    desk.check(not p.is_symlink(),'订阅配置路径异常。')
    return json.loads(p.read_text('utf-8')) if p.is_file() else default


def config():
    return normalize(load('subscriptions.json',DEFAULT))


def status():
    state=load('clock.json',{})
    counts={}
    cached=inbox()
    for item in cached:
        for folder in item.get('watched',[]):counts[folder]=counts.get(folder,0)+1
    return dict(count=len(cached),counts=counts,config=config(),due=state.get('due',0),catalog=list(CATALOG),enabled=state.get('enabled',False),
                last=state.get('last',''),results=state.get('results',[]),running=desk.root() in RUNNING or state.get('started',0)>time.time()-900)


def specs(cfg):
    for name in cfg['feeds']:
        spec=CATALOG[name]
        # Keep replacements as well as new submissions, without changing the news filter.
        yield dict(spec,mode='research') if spec['mode']=='paper' else spec
    for i,url in enumerate(cfg['custom'],1):
        yield news_sources.custom(dict(name='订阅 '+str(i),url=url,region='world'))


def paper_entry(row):
    # arXiv RSS often links to the latest paper even for a specific replacement.
    # Pin the version only when the feed's header and the URL identify the same paper.
    header=re.match(r'arXiv:(\d{4}\.\d{4,5})(v[1-9]\d*) Announce Type: [a-z-]+ Abstract: +',row['text'])
    if not header:return row
    key,version=library.canonical(row['url'])
    if key!='arxiv:'+header[1] or version and version!=header[2]:return row
    return dict(row,url='https://arxiv.org/abs/'+header[1]+header[2],text=row['text'][header.end():])


def feed_id(spec):
    return hashlib.sha256(spec['url'].encode()).hexdigest()


def candidates(spec,cfg):
    raw=news_sources.download(spec)
    clock=datetime.now().astimezone()
    parse=review.model_entries if spec['mode']=='hub' else review.feed_entries
    rules=[terms(cfg[k]) for k in ('include','exclude')]
    tracks={name:terms(query) for name,query in cfg.get('tracks',{}).items()}
    focus=daily.rules(cfg['focus']) if 'focus' in cfg else {}
    matches=[]
    for row in parse(spec,raw,clock):
        if spec['mode']=='research':row=paper_entry(row)
        if datetime.fromisoformat(row['at'])>clock:continue
        text=library.fold(row['title']+' '+row['text'])
        matches_include=hits(rules[0],text)
        watched=[name for name,words in tracks.items() if hits(words,text)]
        topics=daily.match(text,focus)
        if (rules[0] and not matches_include and not watched and not topics) or hits(rules[1],text):continue
        subject='AI 前沿'
        for pattern,category in [('memory|记忆','记忆 / 记忆架构'),('retrieval|检索','检索 / 检索方法'),
                ('agent|智能体','Agent'),('benchmark|评测','评测'),('model|模型','模型')]:
            if hits(pattern.split('|'),text):
                subject=category
                break
        matches.append(dict(watched=watched,topics=topics,feedId=feed_id(spec),title=row['title'],url=row['url'],author=row['source'],body=row['text'],
                   coverage='摘要' if spec['mode']=='research' or row['kind']=='摘要' else '节选',
                   locator=row['at'][:10],subject=subject,reason=', '.join([*topics,*matches_include])[:200] or '订阅全部',
                   kind={'research':'论文','release':'项目','hub':'项目'}.get(spec['mode'],'文章')))
    matches.sort(key=lambda r:(bool(r['watched']),r['locator']),reverse=True)
    if not focus:
        yield from matches[:30]
        return
    # Preserve room for explicit folder subscriptions and non-topic keywords.
    reserved=[r for r in matches if r['watched'] or not r['topics']][:10]
    remaining=[r for r in matches if r not in reserved]
    yield from reserved
    yield from daily.fair(remaining,daily.order(cfg['focus']),30-len(reserved))


def fetch(spec,cfg):
    try:
        return list(candidates(spec,cfg)),''
    except (ValueError,TypeError,KeyError,OSError,subprocess.SubprocessError) as e:
        return [],review.problem(e)


def fingerprint(data):
    return daily.identity(data)


def discovery(query):
    """Search public feeds locally. Never put a model-supplied string into a URL."""
    words=desk.clean(query,300)
    desk.check(any(s.strip() for s in re.split('[，,、\\n]',words)),'请给出检索词。')
    names=['arXiv · 机器人','arXiv · 计算机视觉','arXiv · 人工智能','arXiv · 机器学习',
           'DeepMind','NVIDIA 技术博客','OpenAI','Google AI','TechCrunch','IT之家']
    cfg=dict(DEFAULT,feeds=names,include=words)
    results=[]
    merged={}
    with ThreadPoolExecutor(max_workers=6) as pool:
        jobs=[(s,pool.submit(fetch,s,cfg)) for s in specs(cfg)]
        for spec,job in jobs:
            rows,error=job.result()
            results.append(dict(name=spec['name'],count=len(rows),error=error))
            for row in rows:
                merged.setdefault(library.canonical(row['url'])[0],row)
    rows=sorted(merged.values(),key=lambda r:r['locator'],reverse=True)
    # Keep both primary research and industry coverage when a category is noisy.
    return ([r for r in rows if r['kind']=='论文'][:18]+
            [r for r in rows if r['kind']!='论文'][:12]),results


def inbox():
    return load('candidates.json',[])


def preview_id(row):
    # The stable feed key deduplicates URLs. A confirmation also binds the
    # content on screen, independently of which folders are still watching it.
    values=[row.get(k) for k in ('url','title','author','locator','kind','coverage','body','subject')]
    return hashlib.sha256(json.dumps(values,ensure_ascii=False).encode()).hexdigest()


def accept(key,subject,seen):
    with library.writing():
        return accept_locked(key,subject,seen)


def accept_locked(key,subject,seen):
    # Caller holds library.writing() through both the topic check and the capture.
    rows=inbox()
    data=next((r for r in rows if r['key']==key),None)
    desk.check(data,'候选已过期，请重新打开。')
    desk.check(seen==preview_id(data),'候选内容已变化，请关闭后重新打开，核对最新内容再收录。')
    target=shelf.path(desk.clean(subject,80) or data['subject'])
    item,known=existing(data)
    if item:
        desk.check(not item.get('trashed') and item['state'] not in ('已撤回','已忽略')
                   and target not in item.get('removed',{}),'材料已移除或不可用，请先核对书架。')
    if known:
        # The user is approving a link to an existing edition, not another
        # excerpt that could displace a manually prepared pending version.
        if target not in shelf.paths(item):
            item.setdefault('also',[]).append(target)
            library.commit(item)
    else:
        item=library.capture(dict(data,subject=target),data['author'],filed=True)
    library.write(library.base()/'candidates.json',after_filing(rows,{key}))
    return item


def existing(row):
    uid=shelf.key_for(row['url'])
    if not (library.base()/(uid+'.json')).exists():return None,False
    old=library.read(uid)
    key,pub=library.canonical(library.address(row['url']))
    desk.check(old['key']==key,'来源编号冲突，请核对书架。')
    known=any(v['publication']==pub and (pub or not row['body'] or v['body']==row['body'].strip() or v.get('origin'))
              for v in old['versions'])
    return old,known


def pending(row):
    old,known=existing(row)
    if not old:return row
    if old.get('trashed') or old['state'] in ('已撤回','已忽略'):return None
    # A known source can still need approval in another watched folder.
    # New editions remain reviewable even in folders already holding the old one.
    linked=shelf.paths(old) if known else []
    waiting=[p for p in row.get('watched',[]) if p not in linked and p not in old.get('removed',{})]
    return dict(row,watched=waiting) if waiting or not known else None


def after_filing(rows,keys):
    result=[]
    for row in rows:
        item=pending(row) if fingerprint(row) in keys else row
        if item:result.append(item)
    return result


def queue(rows):
    merged={}
    for row in rows+inbox():
        key=fingerprint(row)
        if key in merged:
            item=merged[key]
            if preview_id(item)==preview_id(row):
                item['watched']=list(dict.fromkeys(item.get('watched',[])+row.get('watched',[])))
        else:merged[key]=dict(row,key=key)
    size=2
    waiting=[]
    for row in merged.values():
        data=pending(row)
        if not data:continue
        size+=len(json.dumps(data,ensure_ascii=False).encode())+1
        if size>1800000 or len(waiting)>=400:break
        waiting.append(data)
    library.write(library.base()/'candidates.json',waiting)


def run(root,practice,cfg,token,approvals=None,resume=None):
    desk.ZONE.practice=practice
    try:
        results=[]
        batch=[]
        with ThreadPoolExecutor(max_workers=4) as pool:
            jobs=[(s,pool.submit(fetch,s,cfg)) for s in specs(cfg)]
            for spec,job in jobs:
                rows,error=job.result()
                batch.extend(rows)
                results.append(dict(name=spec['name'],count=len(rows),error=error))
        day=None
        with library.writing():
            state=load('clock.json',{})
            if state.get('token')!=token:return
            state.pop('filing',None)
            try:
                current,active=rules.snapshot(config())
                for row in batch:
                    text=library.fold(row['title']+' '+row['body'])
                    row['watched']=[k for k,v in current['tracks'].items() if hits(terms(v),text)]
                day=daily.publish(batch,results,current['focus'])
                state['filing']=rules.apply(batch,approvals or {},active)
                if batch:queue(batch)
            except (ValueError,KeyError,OSError,TypeError):
                results.append(dict(name='本机简报',count=0,error='请检查书架资料和简报存储。'))
            failed=all(r['error'] for r in results)
            tries=state.get('tries',0)+1 if failed else 0
            state.update(last=library.now(),results=results,tries=tries%3,started=0,
                         due=knowledge_clock.next_run(cfg['hours'],tries))
            # A public-only check must not consume a scheduled brief or its retry.
            if resume is not None:state.update(resume)
            library.write(library.base()/'clock.json',state)
        if day and not failed and not practice and resume is None:
            import knowledge_digest
            try:knowledge_digest.run(day)
            except (OSError,KeyError,ValueError,RuntimeError,TypeError,subprocess.SubprocessError):
                # The public brief is already saved. Never retry a paid request automatically today.
                pass
    finally:
        with GUARD:RUNNING.discard(root)


def start(manual=False,*,wait=False,public_only=False):
    root=desk.root()
    with GUARD:
        if root in RUNNING:return
        with library.writing():
            cfg=config()
            state=load('clock.json',{})
            if not manual and (not state.get('enabled') or state.get('due',0)>time.time()):return
            cfg,approvals=rules.snapshot(cfg)
            resume={k:state.get(k,0) for k in ('tries','due')} if public_only else None
            token=desk.uid()
            state.update(token=token,due=time.time()+900,started=time.time())
            library.write(library.base()/'clock.json',state)
        RUNNING.add(root)
        job=threading.Thread(target=run,args=(root,getattr(desk.ZONE,'practice',False),cfg,token,approvals,resume),
                             name='knowledge-feeds',daemon=True)
        job.start()
    if wait:job.join()


def action(d):
    op=d['op']
    if op=='knowledgeRules':return rules.action(d)
    if op=='knowledgeClock':return knowledge_clock.action(d)
    if op=='knowledgeBrief':
        import knowledge_digest
        import knowledge_suggestions
        with library.writing():
            report=daily.view(d)
            return dict(report,interpretation=knowledge_digest.status(),
                        suggestions=knowledge_suggestions.status(report['day']))
    if op=='knowledgeBriefProcess':
        with library.writing():return daily.process(d)
    if op=='knowledgeInbox':return [dict(row,previewId=preview_id(row)) for row in inbox()]
    if op=='knowledgeAccept':return accept(d['key'],d.get('subject',''),d.get('previewId'))
    if op=='knowledgeEnter' and not getattr(desk.ZONE,'practice',False):
        # Only first entry to a fresh, real shelf opts into the public presets.
        # A restored subscription intentionally has no clock and stays paused.
        with library.writing():
            if not any((library.base()/name).exists() for name in ('subscriptions.json','clock.json')):
                library.write(library.base()/'subscriptions.json',normalize(DEFAULT))
                library.write(library.base()/'clock.json',dict(enabled=True))
        start()
    if op=='knowledgeConfigure':
        with library.writing():
            previous=config()
            tracks=previous['tracks']
            desk.check(d.get('seenConfig',previous)==previous,'订阅有变动，请重新打开设置。')
            keep=d.get('keepTracks',tracks)
            desk.check(d.get('seenTracks',tracks)==tracks,'目录跟踪有变化，请重新打开订阅设置。')
            cfg=normalize(dict(d['config'],focus=d['config'].get('focus',previous['focus']),
                               tracks={k:v for k,v in tracks.items() if k in keep}))
            # The form emits catalog order, not necessarily the approved preset
            # order. Keep the original order and signatures for identical sources.
            for field in ('feeds','custom'):
                if set(cfg[field])==set(previous[field]):cfg[field]=previous[field]
            files={'subscriptions.json':cfg,'clock.json':dict(enabled=d.get('enabled') is True)}
            rules.retain(cfg,files)
            shelf.save_changes([],[],files)
        if d.get('enabled') is True:start()
    if op=='knowledgeRefresh':start(True)
    return status()


def watch(stop):
    while not stop.is_set():
        for zone in (False,True):
            desk.ZONE.practice=zone
            try:
                if load('clock.json',{}).get('enabled'):start()
            except (KeyError,TypeError,OSError,ValueError):
                pass
        stop.wait(60)
