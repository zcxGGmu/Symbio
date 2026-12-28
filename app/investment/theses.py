"""Private research decisions. Freeze the actual source, never update shared tasks or memory."""
import json
import re

import desk
from desk import check
import invest_reading as reading
import invest_store as store
from . import fingerprint, ledger, relevance

FIELDS = {'logic':'买入逻辑','alternative':'竞争解释','measure':'观测指标','failure':'失效条件','reason':'决定理由'}
METRICS = ('营业收入','归母净利润','经营现金流')
TOPICS = METRICS+('分红','回购','股权变动','债务','诉讼','价格与成交量','项目投产','其他')
DECISIONS = ('待核实','维持','修订','暂缓','驳回','结束跟踪')
CONVERSION = '净现比低于 80%'
TRIGGERS = ('仅人工判断','同比下降','由正转负','本期为负',CONVERSION)
SUPPORT = ('仅人工判断','同比增长','由负转正','本期为正','增速双阈值','公告落实与终止')


def criteria(topic,trigger,values):
    support = values.get('support',SUPPORT[0])
    check(support in SUPPORT,'请选择支持条件。')
    check(trigger!=CONVERSION or topic=='经营现金流','净现比复核请选经营现金流主题。')
    if support==SUPPORT[-1]:
        check(topic in ('分红','回购','项目投产'),'公告落实仅适用于分红、回购和项目投产。')
    elif support!=SUPPORT[0]:
        check(topic in METRICS,'请选择财务指标。')
    result = dict(support=support)
    if support=='公告落实与终止':
        result['subject'] = desk.clean(values.get('subject',''),60)
        check(topic!='项目投产' or len(result['subject'])>=2,'请指定项目名称关键词，避免关联其他项目。')
    if support=='增速双阈值':
        check(trigger==TRIGGERS[0],'双阈值已包含削弱条件，另一个触发器请选择仅人工判断。')
        for k in ('weakBelow','strongAt'):
            val = desk.clean(values.get(k),10)
            check(re.fullmatch(r'-?\d{1,4}(?:\.\d{1,3})?',val),'请填入有效增速百分比。')
            result[k] = val
        check(-100<=float(result['weakBelow'])<float(result['strongAt']),'削弱线须不低于 -100% 且低于支持线。')
    return result


def latest(book):
    return [chain[-1] for chain in book.get('theses',{}).values()
            if chain[-1]['decision'] not in ('驳回','结束跟踪')]


def library(book):
    tasks = [dict(id=t['id'],rev=t['rev'],title=t['title'],due=t['due'])
             for t in desk.records('任务') if t['scene']=='invest']
    return dict(tasks=sorted(tasks,key=lambda t:(t['due'] or '9999',t['id'])),
                chains=book.get('theses',{}),topics=TOPICS,decisions=DECISIONS,triggers=TRIGGERS,support=SUPPORT)


def history(book,d):
    """Only return matching, already recorded versions to the unlocked reader."""
    from . import company_archive, research_runs
    query=d['history']
    check(type(query) is dict and set(query)=={'subject','until','code'},'请核对判断筛选条件。')
    code=query['code']
    if code:
        research_runs.scope(dict(d,code=code))
    else:
        check(code=='','请核对证券代码。')
    keyword=desk.clean(query['subject'],80).casefold()
    _,cut=company_archive.bounds(dict(start='',until=query['until']))
    chains={}
    for key,versions in book.get('theses',{}).items():
        for item in versions:
            if code and code!=item['code'] or company_archive.instant(item['at'])>cut:
                continue
            fields=[item.get(k,'') for k in (*FIELDS,'holds','topic','trigger','code','decision')]
            fields.append(item['source'].get('title',''))
            if keyword in ' '.join(fields).casefold():
                chains.setdefault(key,[]).append(item)
    return dict(chains=chains,history=query)


def brief(db,ident,index=None,question=None):
    row = db.execute("SELECT * FROM notes WHERE id=? AND kind='brief'",(desk.ident(ident),)).fetchone()
    check(row,'本区没有该期简报。')
    doc = json.loads(row['payload'])
    check(reading.audited(doc),'简报证据版本无法核验。')
    if question is not None:
        matches = [i for i,x in enumerate(doc['findings']) if x['question']==question]
        check(len(matches)==1,'任务问题已修改或存在歧义，请从简报原版选择。')
        index = matches[0]
    check(type(index) is int and 0<=index<len(doc['findings']),'简报问题不存在。')
    finding = doc['findings'][index]
    items = [x for x in doc['items'] if x['id'] in finding['refs']]
    check(items and {x['id'] for x in items}==set(finding['refs']) and
          reading.supported([finding[k] for k in ('fact','why','question')],items,finding['fact']),
          '简报引用与原文不匹配。')
    return dict(kind='brief',id=ident,index=index,title='简报 · '+finding['question'],
                code=items[0]['code'],at=row['created'],finding=finding,evidence=items)


def task_source(db,ref):
    rev = ref.get('rev')
    check(type(rev) is int and rev>0,'请选择任务版本。')
    t = desk.read('任务',desk.ident(ref.get('id')),rev)
    check(t['scene']=='invest' and t['id']==ref['id'] and t['rev']==rev,'任务归属不匹配。')
    codes = set(relevance.CODE.findall(' '.join([t['title'],t['source'],*t['fields']]).upper()))
    check(len(codes)<=1,'任务涉及多只证券，请先按标的拆分。')
    src = dict(kind='task',id=t['id'],rev=rev,title=t['title'],at=t['at'],code=next(iter(codes),''),
               due=t['due'],fields=t['fields'],source=t['source'],evidence=[])
    match = re.fullmatch(r'本机简报 ([0-9a-f]{16})(?:\s.*)?',t['source'])
    if match:
        doc = brief(db,match[1],question=t['fields'][0])
        check(not codes or doc['code'] in codes,'原简报与任务标的不一致。')
        src.update(code=doc['code'],brief=doc['id'],finding=doc['finding'],evidence=doc['evidence'])
    return src


def source(db,book,ref):
    check(isinstance(ref,dict),'请选择原始依据。')
    kind,ident = ref.get('kind'),ref.get('id')
    if kind=='report':
        from . import report_ideas
        return report_ideas.source(db,ref)
    if kind=='brief':
        return brief(db,ident,ref.get('index'))
    if kind=='task':
        return task_source(db,ref)
    if kind=='trade':
        a = ledger.select(book,ref.get('account'))
        row = next((x for x in ledger.current(a['entries']) if x['id']==ident),None)
        check(row and row['kind'] in ('opening','buy'),'只能从有效买入或期初持仓建立逻辑。')
        return dict(kind=kind,id=ident,account=a['id'],code=row['code'],at=row['at'],
                    title='原始持仓流水 #'+str(row['order']),trade=row,evidence=[])
    if kind=='focus':
        from . import personal_daily
        x = next((x for x in personal_daily.build(db,book)['items'] if x['id']==ident),None)
        check(x and x['kind'] in personal_daily.SOURCES,'原始依据已变化，请重新扫描。')
        return dict(kind=kind,id=ident,code=x['code'],title=x['title'],at=x['at'],
                    evidence=x['evidence']+x.get('spans',[]),file=x.get('file'),url=x.get('url'),
                    finding=x.get('public',{}).get('finding'),review=x.get('answer'))
    if kind=='previous':
        chain = book.get('theses',{}).get(desk.ident(ident))
        check(chain and chain[-1]['version']==ref.get('version'),'判断版本已变化。')
        return chain[-1]['source']
    raise ValueError('请选择本机任务、简报、持仓或公开材料。')


def edit(db,book,d,*,review=None):
    src = source(db,book,d.get('ref'))
    if d['op']=='investLedgerIdeaDraft':
        return dict(source=src,stamp=fingerprint(src),**library(book))
    check(d.get('stamp')==fingerprint(src),'原始依据已变化，请重新核对。')
    values = d.get('values')
    check(isinstance(values,dict),'请核对判断内容。')
    data = {k:desk.clean(values.get(k),800) for k in FIELDS}
    check(all(data.values()),'请完整记录假设、竞争解释、指标、失效条件及本次决定理由。')
    code = values.get('code')
    store.symbol(code)
    check(code not in store.INDEX and (not src['code'] or src['code']==code),'原始依据与证券不匹配。')
    due = desk.valid_date(desk.clean(values.get('due'),10))
    choice,topic,trigger = (values.get(k) for k in ('decision','topic','trigger'))
    check(choice in DECISIONS and topic in TOPICS and trigger in TRIGGERS and
          (trigger==TRIGGERS[0] or topic in METRICS),'请核对决定、主题与财务触发条件。')
    check(due or choice in ('驳回','结束跟踪'),'追踪中的判断需要复查日。')
    if src['kind']=='report':
        check(d.get('confirm') is True,'请本人确认后再保存判断。')
        data['holds']=desk.clean(values.get('holds'),800)
        roles=values.get('roles')
        check(data['holds'] and data['holds']!=data['failure'],'请分开填写成立与失效条件。')
        check(isinstance(roles,dict) and set(roles)=={x['id'] for x in src['evidence']} and
              all(x in ('支持','反向','待核') for x in roles.values()),'请核对每条证据的方向。')
        data['roles']=roles
        check(not due or due>store.clock().date().isoformat(),'请指定未来的复查日。')
    chains = book.setdefault('theses',{})
    ident = d.get('idea')
    if ident:
        chain = chains.get(desk.ident(ident))
        check(chain and chain[-1]['code']==code and chain[-1]['version']==d.get('base'),
              '请从同一证券的最新版本修订。')
    else:
        ident,chain = desk.uid(),[]
        chains[ident] = chain
    check(d['ref']['kind']!='previous' or d['ref']['id']==ident,'不可挪用其他判断。')
    version = dict(data,id=ident,version=len(chain)+1,previous=chain[-1]['digest'] if chain else None,
                   code=code,at=store.clock().isoformat(),due=due,decision=choice,topic=topic,
                   trigger=trigger,source=src,**criteria(topic,trigger,values))
    if review is not None:
        version['review'] = review
    version['digest'] = fingerprint(version)
    chain.append(version)
    return ident
