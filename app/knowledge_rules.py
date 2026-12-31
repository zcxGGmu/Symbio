"""Local approvals for filing public feed excerpts. A backup only carries candidate keywords."""
import hashlib
import json
from urllib.parse import urlsplit

import desk
import knowledge as lib
import knowledge_library as shelf
import knowledge_web as web
from desk import check, clean, ident

LOCAL='rules.json'  # Intentionally excluded from the backup whitelist and from lib.listing.


def stamp(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False).encode()).hexdigest()


def scope(cfg):
    # Changing the publishers or relaxing exclusions needs fresh filing consent.
    return stamp([cfg['feeds'],cfg['custom'],cfg['exclude']])


def permissions():
    import knowledge_feeds as feeds
    local=feeds.load(LOCAL,{})
    check(isinstance(local,dict) and len(local)<=32,'本机归档规则格式错误。')
    for uid,r in local.items():
        check(ident(uid) and isinstance(r,dict) and r.get('mode') in ('auto','paused')
              and ident(r.get('revision')) and clean(r.get('query'),300)
              and isinstance(r.get('scope'),str),'本机归档规则无效。')
    return local


def effective(cfg,index=None):
    """Map stable folder IDs to their current names, never trust names alone for auto writes."""
    local=permissions()
    if not local:return {}
    bound={}
    sources=scope(cfg)
    for f in shelf.folders() if index is None else index:
        path=f['path']
        r=local.get(f['id'])
        if r and cfg['tracks'].get(path)==r['query'] and (r['mode']=='paused' or r['scope']==sources):
            bound[path]=dict(r,id=f['id'])
    return bound


def retain(cfg,files,drop=None):
    """Fold revocations into the same transaction as AI edits, deletions and source changes."""
    local=permissions()
    if not local:return
    valid={r['id'] for path,r in effective(cfg).items() if path!=drop}
    kept={k:r for k,r in local.items() if k in valid}
    if kept!=local:files[LOCAL]=kept


def snapshot(cfg):
    """Take one snapshot before fetching and another inside the write lock."""
    bound=effective(cfg)
    tracks={k:q for k,q in cfg['tracks'].items() if bound.get(k,{}).get('mode')!='paused'}
    approvals={k:r for k,r in bound.items() if r['mode']=='auto'}
    return dict(cfg,tracks=tracks),approvals


def state():
    import knowledge_feeds as feeds
    status=feeds.status()
    cfg=status['config']
    index=shelf.folders()
    bound=effective(cfg,index)
    rows=lib.listing({})['rows']
    paths=sorted(shelf.catalog(rows).values(),key=lib.fold)
    # Existing articles are the identity of a not-yet-explicit folder until a rule pins it.
    explicit={f['path'] for f in index}
    implicit=sorted((path,r['id']) for r in rows for path in shelf.paths(r) if path not in explicit)
    seen=stamp([str(lib.base()),cfg,index,implicit,bound,status['enabled']])
    latest=feeds.load('clock.json',{}).get('filing',{})
    groups=[]
    for path,q in cfg['tracks'].items():
        rule=bound.get(path,{})
        groups.append(dict(folder=path,query=q,mode=rule.get('mode','candidate'),
                           candidates=status['counts'].get(path,0),last=latest.get(rule.get('revision'))))
    return dict(groups=groups,folders=paths,seen=seen,enabled=status['enabled'],hours=cfg['hours'],
                running=status['running'],last=status['last'],errors=sum(bool(i['error']) for i in status['results']),
                sources=cfg['feeds']+[urlsplit(u).hostname for u in cfg['custom']],exclude=cfg['exclude'])


def edit(d):
    import knowledge_feeds as feeds
    current=state()
    check(d.get('seen')==current['seen'],'目录或规则已有变化，请重新打开后核对。')
    path=shelf.path(d.get('folder'))
    cfg=feeds.config()
    local=permissions()
    index=shelf.folders()
    uid=next((f['id'] for f in index if f['path']==path),None)
    files={}
    if d['action']=='remove':
        check(path in cfg['tracks'],'规则已经取消。')
        del cfg['tracks'][path]
        local.pop(uid,None)
    else:
        check(d['action']=='save' and path in current['folders'],'请先选择已有目录。')
        q=clean(d.get('query'),300)
        mode=d.get('mode')
        check(feeds.terms(q) and mode in ('candidate','auto','paused'),'请核对关键词和处理方式。')
        check(mode!='auto' or d.get('allowAuto') is True,'请明确确认公开订阅自动归档范围。')
        cfg['tracks'][path]=q
        if mode=='candidate':
            local.pop(uid,None)
        else:
            if not uid:
                uid=desk.uid()
                files['folders.json']=shelf.validate(index+[dict(id=uid,path=path,at=lib.now())])
            local[uid]=dict(mode=mode,query=q,revision=desk.uid(),scope=scope(cfg))
    files['subscriptions.json']=feeds.normalize(cfg)
    files[LOCAL]=local
    shelf.save_changes([],[],files)


def action(d):
    import knowledge_feeds as feeds
    if d.get('action')=='check':
        # start() takes GUARD before the shelf lock. Do not invert that order here.
        feeds.start(True,public_only=True)
    with lib.writing():
        if d.get('action') not in ('list','check'):edit(d)
        return state()


def file_entry(row,paths,stats):
    """Only a freshly fetched public excerpt may create a version. Never un-delete a link."""
    import knowledge_feeds as feeds
    url=web.public(row['url'])
    check(url==row['url'] and row['coverage'] in ('摘要','节选') and clean(row['body'],100000),'订阅来源格式无效。')
    old,known=feeds.existing(row)
    if old:
        if old.get('trashed') or old['state'] in ('已撤回','已忽略'):return
        paths=[p for p in paths if p not in old.get('removed',{})]
        if not paths:return
        # A feed may still list an older release alongside the newest replacement.
        pub=lib.canonical(url)[1]
        if pub and any(v['publication'] and int(v['publication'][1:])>int(pub[1:]) for v in old['versions']):return
    before=shelf.paths(old) if old else []
    if not known:
        record=lib.capture(dict(row,subject=paths[0]),'持续关注 · '+row['author'],automatic=True,filed=True)
    else:record=old
    extra=[p for p in paths if p not in shelf.paths(record)]
    if extra:
        record.setdefault('also',[]).extend(extra)
        lib.commit(record)
    for path in paths:
        report=stats[path]
        if not old and path==paths[0]:report['created']+=1
        elif path not in before:report['linked']+=1
        if old and not known and record['pending']:report['pending']+=1


def apply(batch,before,after):
    """Run only approvals unchanged throughout this download, never cached candidates."""
    import knowledge_feeds as feeds
    active={k:v for k,v in before.items() if v==after.get(k)}
    if not active:return {}
    stats={k:dict(matched=0,created=0,linked=0,pending=0,failed=0) for k in active}
    seen=set()
    for row in batch:
        paths=[p for p in row['watched'] if p in active]
        if not paths:continue
        try:
            key=feeds.fingerprint(row)
            paths=[p for p in paths if (p,key) not in seen]
            if not paths:continue
            for p in paths:
                seen.add((p,key))
                stats[p]['matched']+=1
            file_entry(row,paths,stats)
        except (ValueError,KeyError,TypeError,OSError):
            # Never persist a network exception, URL or body as a rule diagnostic.
            for p in paths:stats[p]['failed']+=1
    return {r['revision']:stats[path] for path,r in active.items()}
