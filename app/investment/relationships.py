"""Directed scope-limited claims. Topic membership never creates an edge."""
import heapq
import re
import desk
import invest_store as store
from . import fingerprint, industry

KINDS=('试制','供货','技术合作','应用')
DENIAL=re.compile(r'未|无|不|否认|終止|终止|中止|传闻|拟|可能|尚待|计划|取消|预计|澄清|或将|争议|没有|并非|待核|？|\?')


def endpoints(t,a,b):
    nodes={n['id']:n for n in t['nodes']}
    desk.check(a in nodes and b in nodes and a!=b and nodes[a]['code']!=nodes[b]['code'],
               '请选择两家不同的企业。')
    return nodes[a],nodes[b]


def support(t,x):
    a,b=endpoints(t,x['a'],x['b'])
    for ref in x['refs']:
        item=t['sources'][ref]
        if item.get('ocr') or item['index'] or item['code'] not in (a['code'],b['code']):
            continue
        # A conservative eligibility check. A person still has to review the original sentence.
        for sentence in re.split('[。；;！\\n]',item['text']):
            if (a['name']!=b['name'] and all(k in sentence for k in (a['name'],b['name'],x['kind']))
                    and not DENIAL.search(sentence)):
                return True
    return False


def statuses(db,t):
    edges=t.get('edges',[])
    valid=set(industry.fresh(db,t,list(dict.fromkeys(r for x in edges for r in x['refs'])))) if edges else set()
    today=store.clock().date().isoformat()
    result={}
    for x in edges:
        if not all(r in valid for r in x['refs']):
            state='资料已变'
        elif not x['verified']:
            state='待核'
        elif x['until'] and x['until']<today:
            state='已到期'
        elif not support(t,x):
            state='待核'
        else:
            state='原文支持'
        result[x['id']]=state
    return result


def check_edit(t,nodes):
    keys={x['id'] for x in nodes}
    desk.check(all(e['a'] in keys and e['b'] in keys for e in t.get('edges',[])),
               '请先移除相关连线，再更换企业环节。')


def action(db,t,d):
    if d['op']=='investRelationRead':
        return dict(states=statuses(db,t),rev=t['rev'])
    edges=t.setdefault('edges',[])
    if d['op']=='investRelationRemove':
        old=next((r for r in edges if r['id']==d.get('edge')),None)
        desk.check(old,industry.STALE)
        edges.remove(old)
        return industry.save(db,t)
    a,b=endpoints(t,d.get('a'),d.get('b'))
    refs=d.get('refs')
    desk.check(type(refs) is list and len(refs)<=6 and all(type(k) is str and k in t.get('sources',{}) for k in refs)
               and len(set(refs))==len(refs) and industry.fresh(db,t,refs)==refs,'请核对关系原文，最多六条。')
    kind=d.get('kind')
    desk.check(kind in KINDS and type(d.get('verified')) is bool,'请核对关系类型。')
    key=fingerprint([t['id'],a['id'],b['id'],kind])[:16]
    old=next((e for e in edges if e['id']==key),None)
    desk.check(d.get('edge','')==(key if old else ''),'该关系已存在，请在原关系上修改。')
    start=desk.valid_date(desk.clean(d.get('since'),10))
    end=desk.valid_date(desk.clean(d.get('until'),10))
    desk.check(start and start<=store.clock().date().isoformat() and (not end or end>=start),'请核对观察起止日期。')
    item=dict(id=key,a=a['id'],b=b['id'],kind=kind,scope=industry.clean(d.get('scope'),180),
              since=start,until=end,verified=d['verified'],refs=refs,at=store.clock().isoformat())
    if item['verified']:
        desk.check(support(t,item),'缺少同句明确提及两家公司及关系类型的当前原文，请保留为待核。')
    if old:
        edges[edges.index(old)]=item
    else:
        edges.append(item)
    return industry.save(db,t)


def impact(db,t,d):
    """Trace in either direction. Prefer fewer uncertain links, then fewer steps."""
    root,ref=d.get('root'),d.get('ref')
    event=t.get('sources',{}).get(ref) if isinstance(ref,str) else None
    desk.check(event and not event['index'] and not event.get('ocr') and
               any(n['id']==root and n['code']==event['code'] for n in t['nodes']) and
               industry.fresh(db,t,[ref]),'请选择当前有效的事件原文及对应企业环节。')
    states=statuses(db,t)
    adjacent={n['id']:[] for n in t['nodes']}
    for e in t.get('edges',[]):
        state=states[e['id']]
        if state=='原文支持' and (e['since']>event['date'] or
                                    any(t['sources'][r]['date']>event['date'] for r in e['refs'])):
            state='晚于事件'
        for a,b in [('a','b'),('b','a')]:
            adjacent[e[a]].append(dict(edge=e['id'],kind=e['kind'],state=state,
                                       start=e[a],end=e[b],reverse=a=='b'))
    seen=set()
    queue=[(0,0,0,root,[])]
    paths=[]
    serial=0
    while queue:
        unknown,length,_,node,hops=heapq.heappop(queue)
        if node in seen:
            continue
        seen.add(node)
        paths.append(dict(node=node,pending=bool(unknown),hops=hops))
        for step in adjacent[node]:
            if step['end'] not in seen:
                serial+=1
                heapq.heappush(queue,(unknown+int(step['state']!='原文支持'),length+1,serial,
                                      step['end'],hops+[step]))
    return dict(ref=ref,root=root,states=states,paths=paths,
                stamp=fingerprint([t['id'],t['rev'],ref,root,states,paths]))


def path_scope(db,t,d):
    result=impact(db,t,d)
    path=next((p for p in result['paths'] if p['node']==d.get('target')),None)
    desk.check(result['stamp']==d.get('stamp') and path and 'refs' not in d,industry.STALE)
    edges={x['id']:x for x in t.get('edges',[])}
    nodes={n['id']:n['name'] for n in t['nodes']}
    refs=[result['ref']]
    steps=[]
    for step in path['hops']:
        edge=edges[step['edge']]
        refs.extend(x for x in edge['refs'] if x not in refs)
        steps.append(dict(origin=nodes[edge['a']],destination=nodes[edge['b']],kind=edge['kind'],
                          status=step['state'],reverse=step['reverse'],since=edge['since'],until=edge['until'],
                          sources=['E'+str(refs.index(x)+1) for x in edge['refs']]))
    desk.check(len(refs)<=8,'该路径材料超过八条，请缩短路径，分段核查。')
    return refs,dict(event='E1',target=nodes[path['node']],steps=steps,
                     limit='仅核查线索。逐跳核对，待核关系、事件影响、客户身份与损失均不可推定。')


def matching(db,d):
    """Only the unlocked private view may receive these names. No balances or writeback."""
    from . import personal_daily, ledger
    book=personal_daily.read(db,d)
    selection=d.get('selection')
    desk.check(type(selection) is dict,industry.STALE)
    t=industry.load(db,dict(selection,practice=d['practice']))
    result=impact(db,t,selection)
    desk.check(result['stamp']==selection.get('stamp'),industry.STALE)
    cutoff=store.clock().strftime('%Y-%m-%d %H:%M:%S')
    held={code for a in book['accounts'] for code,p in ledger.replay(a,cutoff)['positions'].items() if p['qty']>0}
    nodes={n['id']:n for n in t['nodes']}
    rows=[]
    for path in result['paths']:
        n=nodes[path['node']]
        if n['code'] in held:
            held.remove(n['code'])
            rows.append(dict(code=n['code'],name=n['name'],role=n['role'],pending=path['pending'],
                             route=[dict(name=nodes[h['end']]['name'],kind=h['kind'],
                                         state=h['state'],reverse=h['reverse'])
                                    for h in path['hops']]))
    return dict(at=cutoff,topic=t['title'],title=t['sources'][result['ref']]['title'],
                origin=nodes[result['root']]['name'],rows=rows)
