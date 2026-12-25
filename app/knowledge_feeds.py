"""Independent public discovery, with no model, archive or notebook inputs."""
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
import news_sources
import review

CATALOG=dict(news_sources.CATALOG)
for code, label in [('AI','人工智能'),('IR','信息检索'),('LG','机器学习'),('RO','机器人'),('CV','计算机视觉')]:
    name='arXiv · '+label
    CATALOG[name]=dict(name=name,url='https://rss.arxiv.org/rss/cs.'+code,host='arxiv.org',
                       mode='paper',custom=False,category='研究',mixed=False)
DEFAULT=dict(hours=24,include='agent, memory, retrieval, benchmark, 记忆, 检索, 评测, 智能体',exclude='',
             feeds=['arXiv · 人工智能','arXiv · 信息检索','OpenAI','DeepMind'],custom=[])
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
                include=desk.clean(d['include'],500),exclude=desk.clean(d['exclude'],500))


def terms(query):
    return [library.fold(s.strip()) for s in re.split('[，,、\\n]',query) if s.strip()]


def tracking(folder):
    cfg=config()
    return dict(previous=cfg['tracks'].get(folder,''),enabled=load('clock.json',{}).get('enabled',False),
                hours=cfg['hours'],feeds=cfg['feeds'],customCount=len(cfg['custom']))


def track(folder,query,expected):
    # One approval mutates one named rule, never the schedule or any publisher.
    desk.check(tracking(folder)==expected,'订阅设置有变化，请重新核对。')
    cfg=config()
    if query:cfg['tracks'][folder]=query
    else:cfg['tracks'].pop(folder,None)
    library.write(library.base()/'subscriptions.json',normalize(cfg))
    state='下次检查生效' if expected['enabled'] else '自动检查已暂停，可手动刷新'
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
    return dict(count=len(cached),counts=counts,config=config(),catalog=list(CATALOG),enabled=state.get('enabled',False),
                last=state.get('last',''),results=state.get('results',[]),running=desk.root() in RUNNING)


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


def candidates(spec,cfg):
    raw=news_sources.download(spec)
    clock=datetime.now().astimezone()
    parse=review.model_entries if spec['mode']=='hub' else review.feed_entries
    rules=[terms(cfg[k]) for k in ('include','exclude')]
    tracks={name:terms(query) for name,query in cfg.get('tracks',{}).items()}
    matches=[]
    for row in parse(spec,raw,clock):
        if spec['mode']=='research':row=paper_entry(row)
        if datetime.fromisoformat(row['at'])>clock:continue
        text=library.fold(row['title']+' '+row['text'])
        hits=[w for w in rules[0] if w in text]
        watched=[name for name,words in tracks.items() if any(word in text for word in words)]
        if (rules[0] and not hits and not watched) or any(w in text for w in rules[1]):continue
        subject='AI 前沿'
        for pattern,category in [('memory|记忆','记忆 / 记忆架构'),('retrieval|检索','检索 / 检索方法'),
                ('agent|智能体','Agent'),('benchmark|评测','评测'),('model|模型','模型')]:
            if re.search(pattern,text):
                subject=category
                break
        matches.append(dict(watched=watched,title=row['title'],url=row['url'],author=row['source'],body=row['text'],
                   coverage='摘要' if spec['mode']=='research' or row['kind']=='摘要' else '节选',
                   locator=row['at'][:10],subject=subject,reason=', '.join(hits)[:200] or '订阅全部',
                   kind={'research':'论文','release':'项目','hub':'项目'}.get(spec['mode'],'文章')))
    matches.sort(key=lambda r:bool(r['watched']),reverse=True)
    yield from matches[:30]


def fetch(spec,cfg):
    try:
        return list(candidates(spec,cfg)),''
    except (ValueError,TypeError,KeyError,OSError,subprocess.SubprocessError) as e:
        return [],review.problem(e)


def fingerprint(data):
    return hashlib.sha256((data['url']+'\n'+data['body']).encode()).hexdigest()[:24]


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


def accept(key,subject):
    with library.writing():
        rows=inbox()
        data=next((r for r in rows if r['key']==key),None)
        desk.check(data,'候选已过期，请重新打开。')
        item=library.capture(dict(data,subject=desk.clean(subject,80) or data['subject']),
                             data['author'],filed=True)
        library.write(library.base()/'candidates.json',[r for r in rows if r['key']!=key])
        return item


def queue(rows):
    from knowledge_library import key_for
    merged={}
    size=2
    for row in rows+inbox():
        key=fingerprint(row)
        if key in merged:continue
        uid=key_for(row['url'])
        if (library.base()/(uid+'.json')).exists():
            old=library.read(uid)
            pub=library.canonical(row['url'])[1]
            if old['state'] in ('已撤回','已忽略') or any(
                    v['publication']==pub and (not row['body'] or v['body']==row['body'])
                    for v in old['versions']):continue
        data=dict(row,key=key)
        size+=len(json.dumps(data,ensure_ascii=False).encode())+1
        if size>1800000 or len(merged)>=400:break
        merged[key]=data
    library.write(library.base()/'candidates.json',list(merged.values()))


def run(root,practice,cfg,token):
    desk.ZONE.practice=practice
    try:
        results=[]
        with ThreadPoolExecutor(max_workers=4) as pool:
            jobs=[(s,pool.submit(fetch,s,cfg)) for s in specs(cfg)]
            for spec,job in jobs:
                rows,error=job.result()
                if rows:
                    try:
                        with library.writing():
                            if load('clock.json',{}).get('token')!=token:return
                            current=config()['tracks']
                            if current!=cfg['tracks']:
                                for item in rows:
                                    text=library.fold(item['title']+' '+item['body'])
                                    item['watched']=[name for name,q in current.items() if any(w in text for w in terms(q))]
                            queue(rows)
                    except (KeyError,ValueError,OSError):
                        error='候选缓存更新失败，请检查链接或存储。'
                results.append(dict(name=spec['name'],count=len(rows),error=error))
        with library.writing():
            state=load('clock.json',{})
            if state.get('token')!=token:return
            failed=all(r['error'] for r in results)
            delay=cfg['hours']*3600
            tries=state.get('tries',0)+1 if failed else 0
            if 0<tries<3:delay=1800*tries
            state.update(last=library.now(),results=results,tries=tries%3,due=time.time()+delay)
            library.write(library.base()/'clock.json',state)
    finally:
        with GUARD:RUNNING.discard(root)


def start(manual=False):
    root=desk.root()
    with GUARD:
        if root in RUNNING:return
        with library.writing():
            cfg=config()
            state=load('clock.json',{})
            if not manual and (not state.get('enabled') or state.get('due',0)>time.time()):return
            token=desk.uid()
            state.update(token=token,due=time.time()+900)
            library.write(library.base()/'clock.json',state)
        RUNNING.add(root)
        threading.Thread(target=run,args=(root,getattr(desk.ZONE,'practice',False),cfg,token),
                         name='knowledge-feeds',daemon=True).start()


def action(d):
    op=d['op']
    if op=='knowledgeInbox':return inbox()
    if op=='knowledgeAccept':return accept(d['key'],d.get('subject',''))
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
            tracks=config()['tracks']
            keep=d.get('keepTracks',tracks)
            desk.check(d.get('seenTracks',tracks)==tracks,'目录跟踪有变化，请重新打开订阅设置。')
            cfg=normalize(dict(d['config'],tracks={k:v for k,v in tracks.items() if k in keep}))
            library.write(library.base()/'subscriptions.json',cfg)
            library.write(library.base()/'clock.json',dict(enabled=d.get('enabled') is True))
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
