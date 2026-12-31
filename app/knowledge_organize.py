"""Move and rename shelf entries without rewriting any original document or citation."""
from copy import deepcopy
import json
import re

import knowledge as lib
import knowledge_feeds as feeds
import knowledge_library as shelf
import knowledge_removal as removal
from desk import check,clean


def parent(folder):
    return folder.rpartition(' / ')[0]


def leaf(folder):
    return folder.rpartition(' / ')[2]


def validate_orders(data):
    check(isinstance(data,dict),'书架排序格式不正确。')
    for scope,keys in data.items():
        check((scope=='' or shelf.path(scope)==scope) and isinstance(keys,list)
              and all(isinstance(k,str) and (re.fullmatch(r'i:[a-f0-9]{16}',k) or
                      (k.startswith('d:') and '/' not in k and shelf.path(k[2:])==k[2:])) for k in keys)
              and len(set(keys))==len(keys),'书架排序项目无效。')
    return data


def orders():
    path=lib.base()/'order.json'
    check(not path.is_symlink(),'书架排序路径异常。')
    return validate_orders(json.loads(path.read_bytes())) if path.exists() else {}


def siblings(scope,previous):
    """Include unfiltered siblings, in the same default order as the topic tree."""
    listing=lib.listing({})
    check(not listing['bad'],'部分资料无法读取，未更改顺序。')
    folders={}
    items=[]
    prefix=scope+' / ' if scope else ''
    def include(path):
        if path.startswith(prefix):
            folders['d:'+path[len(prefix):].split(' / ',1)[0]]=None
    for f in shelf.folders():include(f['path'])
    for row in listing['rows']:
        for path in shelf.paths(row):
            if path==scope:items.append('i:'+row['id'])
            else:include(path)
    keys=[*folders,*items]
    rank={k:i for i,k in enumerate(previous)}
    return sorted(keys,key=lambda k:rank.get(k,len(rank)))


def reorder(d):
    scope=d['folder']
    check(scope=='' or shelf.path(scope)==scope,'请在同一目录内调整顺序。')
    data=orders()
    previous=data.get(scope,[])
    check(d['previous']==previous,'目录顺序已变化，请刷新后重试。')
    current=siblings(scope,previous)
    if 'restore' in d:
        updated=d['restore']
        validate_orders({scope:updated})
        check(set(updated)<=set(current) and current==previous,'目录内容已变化，无法撤销此次排序。')
    else:
        keys,anchor,side=d['keys'],d['anchor'],d['side']
        check(isinstance(keys,list) and keys and all(isinstance(k,str) for k in keys)
              and side in ('before','after') and anchor in current and anchor not in keys,
              '请选择同一目录下的其他项目作为排序位置。')
        picked=set(keys)
        check(len(keys)==len(picked) and picked<=set(current),'目录项目已变化，请刷新后重新排序。')
        updated=[k for k in current if k not in picked]
        at=updated.index(anchor)+int(side=='after')
        # A multi-selection moves as one block, independent of checkbox click order.
        updated[at:at]=[k for k in current if k in picked]
        if updated==current:return dict(order=previous,unchanged=True)
    if updated:data[scope]=updated
    else:data.pop(scope,None)
    lib.write(lib.base()/'order.json',validate_orders(data))
    live=set(current)
    return dict(order=updated,undo=[k for k in previous if k in live])


def relocate_orders(moves,direct,files):
    source=orders()
    if not source:return
    result={}
    for scope,keys in source.items():
        # An earlier, deleted folder at the destination must not displace the incoming tree.
        if any(removal.under(scope,new) for new in moves.values()):continue
        target=rebase(scope,moves)
        kept=[]
        for key in keys:
            if key.startswith('i:'):
                if scope in direct.get(key[2:],()):continue
            else:
                path=(scope+' / ' if scope else '')+key[2:]
                if path in moves:
                    if parent(moves[path])!=scope:continue
                    key='d:'+leaf(moves[path])
                elif path in moves.values():continue
            kept.append(key)
        if kept:result[target]=kept
    if result!=source:files['order.json']=validate_orders(result)


def prepare(d):
    op=d['operation']
    targets=d['targets']
    check(op in ('move','rename') and isinstance(targets,list) and (op=='move' or len(targets)==1),
          '请选择要移动的项目，或只选择一项重命名。')
    listing=lib.listing({})
    selection=removal.plan(targets,listing=listing)
    index=shelf.folders()
    destinations=sorted(shelf.catalog(listing['rows']).values(),key=lib.fold)
    roots=[g['folder'] for g in selection['groups']]
    inputs=[]
    for group in selection['groups']:
        root=group['folder']
        suffixes=[path[len(root):] for path in group['paths']]
        inputs.append(dict(folder=root,title=leaf(root),extraDepth=max(s.count(' / ') for s in suffixes),
                           extraLength=max(map(len,suffixes))))
    for c in selection['changes']:
        for source in c['remove']:
            if not any(removal.under(source,r) for r in roots):
                inputs.append(dict(id=c['id'],folder=source,title=c['title'],shared=bool(c['remaining'])))
    # Include empty folders and target identities. A stale confirmation cannot move new descendants.
    token=removal.fingerprint([op,selection['token'],destinations,index,inputs])
    result=dict(operation=op,token=token,entries=inputs,destinations=destinations,
                count=len(selection['changes']),tracks=sum(len(g['tracks']) for g in selection['groups']))
    if op=='rename' and inputs[0].get('id'):
        result['original']=lib.version(lib.read(inputs[0]['id']))['title']
    return result,selection,index


def title_change(entry,value):
    original=lib.read(entry['id'])
    check(entry['title']!=value,'名称没有变化。')
    row=deepcopy(original)
    row['events'].append(dict(at=lib.now(),action='rename',before=dict(displayTitle=entry['title'])))
    if lib.version(row)['title']==value:row.pop('displayTitle',None)
    else:row['displayTitle']=value
    lib.commit(row)
    return dict(organized=True,status='已重命名',changed=[row['id']],moves=[],items=[],destination=entry['folder'])


def rebase(folder,moves):
    for old,new in moves.items():
        if removal.under(folder,old):
            return shelf.path(new+folder[len(old):])
    return folder


def rebase_context(folder,moves):
    # Ephemeral selections may refer to folders that no longer exist. These
    # must not turn a committed, validated move into a failed confirmation.
    try:return rebase(folder,moves)
    except ValueError:return ''


def remap(values,moves):
    updated={rebase(p,moves):v for p,v in values.items()}
    check(len(updated)==len(values),'目标位置已有同名记录，未覆盖。请更换名称或位置。')
    return updated


def sidecars(moves,files):
    """Keep deleted entries restorable under their new parents, and subscriptions attached."""
    groups=removal.recycle()
    changed=False
    for group in groups:
        new=rebase(group['folder'],moves)
        if new!=group['folder']:
            group.update(folder=new,paths=[rebase(p,moves) for p in group['paths']],
                         tracks=remap(group['tracks'],moves))
            changed=True
    if changed:files['recycle.json']=removal.validate(groups)
    cfg=feeds.config()
    tracks=remap(cfg['tracks'],moves)
    if tracks!=cfg['tracks']:files['subscriptions.json']=feeds.normalize(dict(cfg,tracks=tracks))
    candidates=feeds.inbox()
    changed=False
    for item in candidates:
        watched=item.get('watched',[])
        updated=[rebase(p,moves) for p in watched]
        if updated!=watched:
            item['watched']=updated
            changed=True
    if changed:files['candidates.json']=candidates


def new_name(d):
    name=clean(d['name'],250)
    check(name and not re.search(r'[\x00-\x1f\x7f]',name),'请填写单行名称。')
    return name


def placements(d,preview):
    """Validate new paths before showing a proposal and again under the write lock."""
    items=preview['entries']
    rename=preview['operation']=='rename'
    if rename:
        name=new_name(d)
        check('/' not in name,'文件夹名称不能含有 /，调整层级请使用移动。')
        dest=parent(items[0]['folder'])
    else:
        dest=d['destination']
        check(dest in preview['destinations'] or (dest=='' and all('id' not in t for t in items)),
              '请指定已有的目标文件夹，只有文件夹可以移到顶层。')
    occupied={lib.fold(p) for p in preview['destinations']}
    moves={}
    direct={}
    preserve=set()
    for item in items:
        source=item['folder']
        if 'id' in item:
            if source!=dest:
                direct.setdefault(item['id'],set()).add(source)
                preserve.add(source)
            continue
        check(not removal.under(dest,source),'不能把文件夹移入自身或其子目录。')
        new=shelf.path(' / '.join(filter(None,[dest,name if rename else leaf(source)])))
        if new==source:continue
        check(lib.fold(new)==lib.fold(source) or lib.fold(new) not in occupied,
              '目标位置已有同名文件夹「'+leaf(new)+'」，请先重命名。')
        occupied.add(lib.fold(new))
        moves[source]=new
        preserve.add(parent(source))
    check(moves or direct,'名称或位置没有变化。')
    # Validate every path before touching disk, including descendants of implicit folders.
    relocated=[rebase(p,moves) for p in preview['destinations']]
    check(len(set(map(lib.fold,relocated)))==len(relocated),'目标位置存在同名目录。')
    return dest,moves,direct,preserve


def recycle_scope(root):
    deleted=lib.listing({},removed=True)
    check(not deleted['bad'],'有已删除的资料无法读取，请先核对回收站。')
    rows=sorted((r for r in deleted['rows'] if removal.under(r['folder'],root)),
                key=lambda r:(r['id'],r['folder']))
    groups=[g for g in removal.recycle() if removal.under(g['folder'],root)]
    return removal.fingerprint([groups,rows]),len(rows)


def folder_proposal(args):
    source=shelf.path(args.get('folder'))
    rename=args['action']=='renameFolder'
    req=dict(targets=[dict(folder=source)],operation='rename' if rename else 'move')
    if rename:
        req['name']=args.get('name')
    else:
        # The top level must be requested explicitly, never inferred from missing arguments.
        dest=args.get('destination')
        req['destination']='' if dest=='' else shelf.path(dest)
    preview,selection,_=prepare(req)
    _,moves,_,_=placements(req,preview)
    req['token']=preview['token']
    req['recycleToken'],removed=recycle_scope(source)
    return dict(folder=moves[source],origin=source,raw=req,tracks=preview['tracks'],removed=removed,
                subfolders=len(selection['groups'][0]['paths'])-1,
                changes=[dict(id=c['id'],rev=c['rev']) for c in selection['changes']])


def apply(d):
    preview,selection,index=prepare(d)
    check(d['token']==preview['token'],'资料或目录已变化，本次未执行。请重新选择。')
    items=preview['entries']
    rename=preview['operation']=='rename'
    if rename and items[0].get('id'):return title_change(items[0],new_name(d))
    dest,moves,direct,preserve=placements(d,preview)
    if 'recycleToken' in d:
        check(d['recycleToken']==recycle_scope(items[0]['folder'])[0],'回收站内容已变化，请重新确认。')
    files={}
    if moves:sidecars(moves,files)
    relocate_orders(moves,direct,files)
    for f in index:f['path']=rebase(f['path'],moves)
    kept=removal.ensure_folders(index,preserve|set(moves.values()))
    if kept!=shelf.folders():files['folders.json']=kept

    touched={c['id'] for c in selection['changes']}
    if moves:
        deleted=lib.listing({},removed=True)
        check(not deleted['bad'],'有已删除的资料无法读取，请先核对回收站。')
        touched.update(r['id'] for r in deleted['rows'] if rebase(r['folder'],moves)!=r['folder'])
    originals=[]
    rows=[]
    at=lib.now()
    for uid in sorted(touched):
        original=lib.read(uid)
        row=deepcopy(original)
        paths=shelf.paths(row)
        mapped=[dest if p in direct.get(uid,()) else rebase(p,moves) for p in paths]
        mapped=list(dict.fromkeys(mapped))
        removed=row.get('removed',{})
        updated=remap(removed,moves)
        if mapped==paths and updated==removed:continue
        if updated!=removed:row['removed']=updated
        if mapped!=paths:row.update(subject=mapped[0],also=mapped[1:])
        row['events'].append(dict(at=at,action=preview['operation'],before=dict(subject=paths[0],also=paths[1:]),
                                  after=dict(subject=mapped[0],also=mapped[1:])))
        originals.append(original)
        rows.append(row)
    shelf.save_changes(originals,rows,files)
    label='已重命名文件夹' if rename else f'已移动 {len(moves)+sum(map(len,direct.values()))} 项到「{dest or "知识目录"}」'
    return dict(organized=True,status=label,changed=[r['id'] for r in rows],destination=dest,
                moves=list(moves.items()),items=[t for t in items if 'id' in t and t['folder']!=dest],
                tracking='subscriptions.json' in files or 'candidates.json' in files)
