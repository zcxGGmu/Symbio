"""Manual shelf operations. A confirmed preview binds each path, row revision and tracking rule."""
from copy import deepcopy
import hashlib
import json

import desk
from desk import check,ident
import knowledge as lib
import knowledge_feeds as feeds
import knowledge_library as shelf


def under(name,root):
    return name==root or name.startswith(root+' / ')


def validate(groups):
    check(isinstance(groups,list),'目录回收站无效。')
    seen=set()
    for g in groups:
        key=ident(g['id'])
        root=shelf.path(g['folder'])
        check(key not in seen and root==g['folder'] and isinstance(g['at'],str)
              and isinstance(g['paths'],list) and root in g['paths']
              and all(shelf.path(p)==p and under(p,root) for p in g['paths'])
              and isinstance(g['tracks'],dict) and all(under(p,root) and desk.clean(q,300)
              for p,q in g['tracks'].items()),'已删除目录格式错误。')
        seen.add(key)
    return groups


def recycle():
    p=lib.base()/'recycle.json'
    check(not p.is_symlink(),'目录回收站路径异常。')
    return validate(json.loads(p.read_bytes())) if p.exists() else []


def fingerprint(data):
    return hashlib.sha256(json.dumps(data,sort_keys=True,ensure_ascii=False).encode()).hexdigest()


def plan(targets,*,listing=None):
    check(isinstance(targets,list) and targets,'请选择资料或文件夹。')
    selected=set()
    requested={}
    for target in targets:
        folder=shelf.path(target['folder'])
        check(folder==target['folder'],'目录已变化，请刷新书架。')
        if 'id' in target:
            check(set(target)=={'id','rev','folder'},'请选择完整资料或仓库。')
            key=ident(target['id'])
            check(type(target['rev']) is int,'资料版本无效。')
            requested[(key,folder)]=target['rev']
        else:
            check(set(target)=={'folder'},'请重新选择文件夹。')
            selected.add(folder)
    roots=sorted(f for f in selected if not any(f!=r and under(f,r) for r in selected))
    if listing is None:listing=lib.listing({})
    check(not roots or not listing['bad'],'有资料无法读取，暂不能确认整目录范围，请先检查书架。')
    index=shelf.folders()
    names={f['path'] for f in index}
    changes=[]
    for row in listing['rows']:
        paths=shelf.paths(row)
        names.update(paths)
        remove=[]
        for folder in paths:
            pair=(row['id'],folder)
            if pair in requested:
                check(row['rev']==requested.pop(pair),'资料已更新，请刷新后重新选择。')
            elif not any(under(folder,r) for r in roots):continue
            remove.append(folder)
        if remove:
            changes.append(dict(id=row['id'],rev=row['rev'],title=row['title'],version=row['version'],
                                repo=bool(row.get('repoVersion')),state=row['state'],remove=remove,
                                remaining=[f for f in paths if f not in remove]))
    check(not requested,'部分资料已移动或删除，请重新选择。')
    # Include implicit parents and empty folders, independent of the current search and filters.
    names.update(' / '.join(p.split(' / ')[:i]) for p in list(names) for i in range(1,len(p.split(' / '))))
    check(all(r in names for r in roots),'文件夹已变化，请刷新书架。')
    tracks=feeds.config()['tracks'] if roots else {}
    groups=[dict(folder=r,paths=sorted(p for p in names if under(p,r)),
                 tracks={p:q for p,q in tracks.items() if under(p,r)}) for r in roots]
    changes.sort(key=lambda c:c['id'])
    affected=[f for f in index if any(under(f['path'],r) for r in roots)]
    token=fingerprint([groups,changes,affected])
    return dict(groups=groups,changes=changes,token=token)


def ensure_folders(index,names):
    seen={lib.fold(f['path']) for f in index}
    for name in sorted(names):
        if name and lib.fold(name) not in seen:
            index.append(dict(path=name,id=desk.uid(),at=lib.now()))
            seen.add(lib.fold(name))
    return shelf.validate(index)


def remove(d):
    preview=plan(d['targets'])
    check(preview['token']==d['token'],'目录内容有变化，本次未删除。请重新核对清单。')
    groups,changes=preview['groups'],preview['changes']
    now=lib.now()
    files={}
    group_of={}
    parents=set()
    if groups:
        deleted=recycle()
        cfg=feeds.config()
        for g in groups:
            g.update(id=desk.uid(),at=now)
            deleted.append(g)
            parents.add(g['folder'].rpartition(' / ')[0])
            group_of.update(dict.fromkeys(g['paths'],g['id']))
            for name in g['tracks']:cfg['tracks'].pop(name)
        files['recycle.json']=validate(deleted)
        if any(g['tracks'] for g in groups):
            files['subscriptions.json']=feeds.normalize(cfg)
            feeds.rules.retain(cfg,files)
    originals=[lib.require(c) for c in changes]
    rows=deepcopy(originals)
    for row,c in zip(rows,changes):
        for folder in c['remove']:
            if folder not in group_of:parents.add(folder)
            shelf.change_row(row,folder,'delete',now,group_of.get(folder))
    index=shelf.folders()
    kept=ensure_folders([f for f in index if f['path'] not in group_of],parents)
    if kept!=index:files['folders.json']=kept
    shelf.save_changes(originals,rows,files)
    labels=[]
    if groups:labels.append(f'{len(groups)} 个文件夹')
    if changes:labels.append(f'{len(changes)} 份资料')
    return dict(status='已删除 '+'、'.join(labels)+'，可从回收站恢复',changed=[c['id'] for c in changes],
                folders=[g['folder'] for g in groups],tracking='subscriptions.json' in files)


def members(group,rows):
    return sorted([r for r in rows if r.get('group')==group['id']],key=lambda r:(r['id'],r['folder']))


def trash():
    rows=lib.listing({},removed=True)['rows']
    groups=recycle()
    keys={g['id'] for g in groups}
    result=[r for r in rows if r.get('group') not in keys]
    for g in groups:
        items=members(g,rows)
        result.append(dict(directory=g['id'],folder=g['folder'],title=g['folder'],at=g['at'],
                           token=fingerprint([g,items]),count=len({r['id'] for r in items}),
                           subfolders=len(g['paths'])-1,tracks=len(g['tracks'])))
    return sorted(result,key=lambda r:r['at'],reverse=True)


def restore(d):
    groups=recycle()
    group=next((g for g in groups if g['id']==d['directory']),None)
    check(group,'该文件夹已恢复，请刷新回收站。')
    listing=lib.listing({},removed=True)
    items=members(group,listing['rows'])
    check(not listing['bad'] and fingerprint([group,items])==d['token'],'回收站内容有变化，请重新核对。')
    originals={r['id']:lib.read(r['id']) for r in items}
    rows=deepcopy(originals)
    now=lib.now()
    for item in items:
        row=rows[item['id']]
        check(item['folder'] in group['paths'],'已删除资料与目录不符。')
        shelf.change_row(row,item['folder'],'restore',now)
    groups.remove(group)
    files={'recycle.json':groups,'folders.json':ensure_folders(shelf.folders(),group['paths'])}
    if group['tracks']:
        cfg=feeds.config()
        for name,query in group['tracks'].items():
            if len(cfg['tracks'])<32:cfg['tracks'].setdefault(name,query)
        files['subscriptions.json']=feeds.normalize(cfg)
    shelf.save_changes(originals.values(),rows.values(),files)
    status=f"已恢复文件夹及 {len(rows)} 份资料"
    if group['tracks'] and any(name not in cfg['tracks'] for name in group['tracks']):
        status+='。跟踪目录已满，部分规则未恢复。'
    return dict(status=status,folder=group['folder'],
                changed=list(rows),operation='restore',tracking=bool(group['tracks']))
