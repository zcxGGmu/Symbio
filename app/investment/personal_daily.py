"""Daily private brief. Evidence matching is local. Only controlled categories reach the model."""
from decimal import Decimal
import json
import re
import threading

import desk
from desk import check
import engine
import invest_reading as reading
import invest_store as store
from . import as_of, fingerprint, model_json, impact, ledger, relevance, theses, thesis_review, vault

SOURCES = ('event','report','signal','news')
DEFAULT = dict(limit=3,sources=list(SOURCES),topics=[])
TOPIC = {
    '营业收入':'营收|营业收入|營業收入', '归母净利润':'利润|利潤|純利|盈利|亏损|虧損',
    '经营现金流':'现金流|現金流|回款', '分红':'分红|分紅|派息|股息|股利',
    '回购':'回购|回購', '股权变动':'减持|減持|增持|股权|股權|配股|增发|增發',
    '债务':'债|債|违约|違約|担保|擔保', '诉讼':'诉讼|訴訟|仲裁',
    '价格与成交量':'成交|收盘|收盤|价格|量价|报价', '项目投产':'投产|投產|扩产|擴產|项目|項目',
    '其他':'公告|原文|资料|材料|信息'}
LOCK = threading.Lock()


def preferences(raw):
    check(isinstance(raw,dict) and type(raw.get('limit')) is int and 0<=raw['limit']<=8,
          '每日新增材料预算为 0 至 8 条。')
    output = dict(limit=raw['limit'])
    for k,allowed in [('sources',SOURCES),('topics',theses.TOPICS)]:
        selected = raw.get(k)
        check(isinstance(selected,list) and all(x in allowed for x in selected),'请核对来源和优先主题。')
        output[k] = [x for x in allowed if x in selected]
    return output


def previous(db,code,doc,now):
    try:
        term = str(int(doc['term'][:4])-1)+doc['term'][4:]
        start = str(int(doc['start'][:4])-1)+doc['start'][4:]
    except (TypeError,ValueError,KeyError):
        return None
    row = db.execute("SELECT payload FROM events WHERE code=? AND ident=?",(code,'period-'+term)).fetchone()
    if row:
        old = as_of(store.event_versions(code,'period-'+term,json.loads(row[0])),now)
        if old and old.get('start')==start and old.get('term')==term and old.get('unit')==doc['unit']:
            return dict(old,code=code)


def compare(db,card,now):
    doc = card['evidence'][0]
    older = previous(db,card['code'],doc,now)
    if older:
        card['evidence'].append(older)
    data = {}
    for i,name in enumerate(theses.METRICS):
        current = Decimal(str(doc['data'][i]))
        prior = Decimal(str(older['data'][i])) if older else None
        hits = []
        if current<0:
            hits.append('本期为负')
        if prior is not None:
            if prior>current:
                hits.append('同比下降')
            if current<0<prior:
                hits.append('由正转负')
        data[name] = dict(hits=hits,previous=str(prior) if older else None,current=str(current),
                          unit=doc['unit'],term=doc['term'],priorTerm=older and older['term'])
    card['metrics'] = data


def public_reviews(db):
    """Reuse only findings for which all cited pages match this exact issuer document."""
    reviews = {}
    for row in db.execute("SELECT id,payload FROM notes WHERE kind='brief' ORDER BY rowid DESC LIMIT 60"):
        doc = json.loads(row['payload'])
        if not reading.audited(doc):
            continue
        for f in doc['findings']:
            cited = [x for x in doc['items'] if x['id'] in f['refs']]
            keys = {(x.get('file'),x.get('digest'),x.get('code')) for x in cited}
            if len(keys)!=1 or set(f['refs'])!={x['id'] for x in cited} or not all(cited[0].get(k) for k in ('file','digest','code')):
                continue
            if reading.supported([f[k] for k in ('fact','why','question')],cited,f['fact']):
                reviews.setdefault(next(iter(keys)),dict(brief=row['id'],finding=f,items=cited))
    return reviews


def key_of(card):
    if card.get('wire'):
        return fingerprint(['wire',card['evidence'][0]['evidence']['version']])
    if card['kind']=='news':
        e = card['evidence'][0]
        return fingerprint(['news',e.get('url') or e['source'],e['date'],e['title'],e['text']])
    if card.get('file'):
        return fingerprint(['pdf',card['file']['digest']])
    if card['kind']=='report':
        return fingerprint([e['evidence']['version'] for e in card['evidence']])
    return card['id']


def match(card,ideas,prefs):
    text = ' '.join(x.get('title','')+' '+x.get('text','') for x in card['evidence'][:1]+card.get('spans',[]))
    topics = list(theses.METRICS) if card.get('metrics') else [
        k for k in TOPIC if k!='其他' and re.search(TOPIC[k],text)]
    card['topics'] = card.get('paths') or topics or ['其他']
    if set(prefs['topics']).intersection(card['topics']):
        card['score'] += 20
        card['reasons'].append('优先主题')
    bonus = 0
    for link in card['theses']:
        idea = ideas[link['id']]
        key,test = idea['topic'],idea['trigger']
        metric = card.get('metrics',{}).get(key)
        link.update(trigger=test,alternative=idea['alternative'],matched=False)
        if metric and test!='仅人工判断':
            if test in metric['hits']:
                state,points = '触及本人条件',180
                link['matched'] = True
                card.setdefault('headline',key+test+' · 复核原判断')
                link['comparison'] = (('上年同期 '+metric['previous']+' → ') if metric['previous'] else '')+(
                    '本期 '+metric['current']+' 亿 '+metric['unit'])
            elif metric['previous'] is None and test!='本期为负':
                state,points = '缺同期可比数据',45
            else:
                state,points = '本期未触及该条件',18
        elif key in card['topics'] and key!='其他':
            state,points = '主题相关，待核原文',42
        else:
            state,points = '仅同一证券，影响未知',0
        link['status'] = state
        link['priority'] = points
        if points>bonus:
            bonus = points
            card['impact'] = state
    card['theses'].sort(key=lambda i:-i['priority'])
    if bonus:
        card['score'] += bonus
        card['reasons'].append(card['impact'])


def decorate(db,card,now,ideas,prefs,reviews,extract,records):
    if card['kind']=='report':
        compare(db,card,now)
    file = card.get('file')
    if file:
        public = reviews.get((file['id'],file['digest'],card['code']))
        cached = records.get(key_of(card),{})
        prior = next((x for x in cached.get('sources',[]) if x.get('file')==file),None)
        if public:
            card.update(public=public,spans=public['items'])
        elif prior and prior.get('spans'):
            card['spans'] = prior['spans']
        elif extract:
            spans,coverage = reading.excerpts(file,limit=1400)
            card.update(spans=spans,coverage=coverage)
        else:
            card['indexOnly'] = True
    match(card,ideas,prefs)
    card['key'] = key_of(card)


def usage(book,day):
    return (sum(len(r['keys']) for r in book.get('dailyReads',{}).values() if r['day']==day)+
            sum(r['day']==day for r in book.get('retroRuns',{}).values()))


def build(db,book):
    result = relevance.scan(db,book,include_checks=True)
    prefs = book.get('dailyPrefs',DEFAULT)
    reads = book.get('dailyReads',{})
    day,now = result['day'],store.clock()
    used = usage(book,day)
    records = {k:r for r in reads.values() for k in r['keys']}
    ideas = {i['id']:i for i in theses.latest(book)}
    reviews = public_reviews(db)
    cards,filtered = [],0
    remaining = max(prefs['limit'],3)
    for card in result['items']:
        if card['kind'] in SOURCES:
            if card['kind'] not in prefs['sources']:
                filtered += 1
                continue
            try:
                decorate(db,card,now,ideas,prefs,reviews,remaining>0,records)
                if card.get('coverage'):
                    remaining -= 1
            except (ValueError,OSError,KeyError,TypeError,IndexError):
                result['errors'] += 1
                card.update(kind='gap',title='原件或原始数据核对失败',evidence=[],file=None,
                            reasons=['未用于分析，请核对本机材料和备份'])
                card.pop('key',None)
        if card['kind']=='idea':
            card['score'] += 55
        cards.append(card)
    cards = impact.consolidate(cards)
    thesis_review.enrich_cards(cards,result['checks'])
    impact.connect(cards,result['checks'],book)
    thesis_review.attach(result['checks'],records)
    relevance.order(cards)
    batch,seen = [],set()
    reused = {c['key'] for c in cards if c.get('key') and (c.get('public') or c.get('analysis'))}
    for c in cards:
        key = c.get('key')
        if not key:
            continue
        prior = records.get(key)
        if prior:
            c['status'] = prior['state']
            c['answer'] = prior.get('answers',{}).get(key)
            c['edition'] = prior['id']
            if c['answer']:
                c['score'] += max(0,9-c['answer']['rank'])
        elif c.get('public') or c.get('analysis'):
            c['status'] = '复用已核验研读'
        elif key in reused:
            c['status'] = '同源已读 · 仅引用本股资料'
        elif c.get('indexOnly'):
            c['status'] = '仅索引 · 节选上限'
        elif key in seen:
            c['status'] = '同源合并'
        elif len(batch)<prefs['limit']-used:
            batch.append(c)
            c['status'] = '待授权'
        else:
            c['status'] = '预算外'
        seen.add(key)
    relevance.order(cards)
    # Keep separate evidence cards, but use the first three places for distinct issuers.
    top,issuers = [],set()
    for card in cards:
        if card['code'] not in issuers and len(top)<3:
            top.append(card)
            issuers.add(card['code'])
        if len(top)==3:
            break
    counts = dict(holdings=sum(bool(c['held']) for c in cards if c['kind'] in SOURCES),
                  watch=sum(not c['held'] for c in cards if c['kind'] in SOURCES),
                  due=sum(c['kind'] in ('idea','task') for c in cards),gaps=sum(c['kind']=='gap' for c in cards))
    blocked = sum(r['state']!='已核验引用' for r in reads.values() if r['day']==day)
    if not prefs['limit']:
        status = '个人 AI 预算已关闭'
    elif not batch:
        status = '今日额度已用完' if used>=prefs['limit'] else '没有未研读的新材料'
    else:
        status = '等待本人预览并授权'
    history = [dict(id=r['id'],at=r['at'],state=r['state'],count=len(r['keys'])) for r in reversed(list(reads.values()))]
    return dict(result,items=cards,highlights=[c['id'] for c in top],counts=counts,used=used,
                prefs=prefs,topics=theses.TOPICS,filtered=filtered,blocked=blocked,
                status=status,history=history,batch=[c['id'] for c in batch],
                snapshot=fingerprint([day,book['rev'],cards,prefs,history,result['checks'],used]))


def dashboard(db,book):
    from . import retrospective
    result = build(db,book)
    result['retro'] = retrospective.briefing(db,book,result['checks'])
    return result


PROMPT = """为匿名资料安排核验顺序。只依据给出的材料类别与主题，先核对会影响判断的数据口径，
再找竞争解释。每份材料返回一个问题和一个反证问题，按优先级排序。只能写中文问句，不得写数字、
代码、交易建议或新增事实。不得把标题当作已核实的正文。问题要明确提及所选主题，
其他类请询问原文或公告。只返回 JSON 数组，每个输入编号必须恰好引用一次，主题须从该条选择。
格式 [{"ref":"E1","topic":"主题","question":"先核对哪项原文？","counter":"什么其他解释可能推翻原有判断？"}]
若含原页变化 facts，优先挑选互相矛盾或需辨别持续性的主题，检验其成立条件与反例。
该条另加 refs 数组，严格列出所选主题的全部事实编号，例如 ["E1.F1","E1.F2"]。
同时用 focus 指定其中最应核查的一个编号，用 challenge 指定其中能提出反例的另一编号，
未发现相反资料时 challenge 填空字符串。问题应围绕所选证据的持续性与竞争解释，不得替本人改判。
若条目含 paths，选最值得检验的传导环节，另加 path 字段且只填本条对应主题的路径编号。
结合 test 提问，并用 counter 追问 alternative 如何推翻假设。不得假设消息适用于任何公司。
"""
TYPES = dict(report='累计财务摘要',signal='市场异动',event='披露索引',news='资讯线索')


def compose(d,plan):
    check(plan['snapshot']==d.get('snapshot'),'资料或判断已变化，请重新扫描。')
    check(plan['batch'],plan['status'])
    lookup = {c['id']:c for c in plan['items']}
    selected = [lookup[k] for k in plan['batch']]
    cases = {}
    for i,card in enumerate(selected,1):
        # No user strings, issuer identifiers, rule triggers, weights, amounts or private data.
        safe = dict(kind=TYPES[card['kind']],topics=card['topics'])
        if card.get('spans'):
            safe['kind'] = '披露节选主题'
        if card.get('metrics'):
            safe['observations'] = {k:v['hits'] for k,v in card['metrics'].items() if v['hits']}
            if safe['observations']:
                safe['topics'] = list(safe['observations'])
        if card.get('verified'):
            facts = {}
            for topic,data in sorted(card['verified'].items()):
                check(topic in TOPIC and set(data['changes'])<=thesis_review.CHANGES,'公开标签无法核对。')
                for change in data['changes']:
                    facts[f'E{i}.F{len(facts)+1}'] = dict(topic=topic,change=change)
            safe = dict(kind='原页变化',topics=sorted(card['verified']),facts=facts)
        ref = 'E'+str(i)
        cases[ref] = impact.offer(card,ref) if card.get('wire') else safe
    prompt = PROMPT+json.dumps(cases,ensure_ascii=False,separators=(',',':'))
    ctx = dict(op='investDailyPrivate',scene='invest',practice=d['practice'],
               snapshot=fingerprint([plan['snapshot'],d['token']]))
    return selected,cases,prompt,ctx


def interpret(raw,cases,selected):
    try:
        rows = model_json(raw)
        check(isinstance(rows,list) and len(rows)==len(cases),'')
        answers = {}
        for rank,x in enumerate(rows,1):
            ref = x['ref']
            check(ref in cases and x['topic'] in cases[ref]['topics'],'')
            wanted = [k for k,v in cases[ref].get('facts',{}).items() if v['topic']==x['topic']]
            extra = {'refs','focus','challenge'} if wanted else set()
            if cases[ref].get('paths'):
                extra.add('path')
                check(cases[ref]['paths'][x['path']]['topic']==x['topic'],'')
            check(set(x)=={'ref','topic','question','counter'}|extra,'')
            if wanted:
                check(isinstance(x['refs'],list) and sorted(x['refs'])==sorted(wanted),'')
                check(x['focus'] in wanted and x['challenge'] in ['',*wanted] and x['focus']!=x['challenge'],'')
                if x['challenge']:
                    pair = {cases[ref]['facts'][x[k]]['change'] for k in ('focus','challenge')}
                    check(pair & thesis_review.POSITIVE and pair & thesis_review.NEGATIVE,'')
            key = selected[int(ref[1:])-1]['key']
            check(key not in answers and x['question']!=x['counter'] and re.search(TOPIC[x['topic']],x['question']),'')
            for q in (x['question'],x['counter']):
                check(re.fullmatch('[一-鿿，、（）]{5,100}？',q) and
                      not re.search('买入|卖出|清仓|加仓|减仓|下单|目标价|收益率|必涨|必跌|稳赚|已证实|造假|欺诈|应当交易',q),'')
            answers[key] = dict(x,rank=rank)
        return answers
    except (ValueError,KeyError,TypeError,AttributeError):
        raise ValueError('模型问题未通过逐项引用校验。') from None


def save(db,d,book):
    s = vault.session(d['token'])
    vault.save(db,d['practice'],s['key'],s['salt'],book)


def read(db,d):
    return ledger.read_book(d,vault.read(db))


def preview(d):
    with store.connect() as db:
        db.execute('BEGIN')
        _,_,prompt,ctx = compose(d,build(db,read(db,d)))
    check(not engine.mutex.locked() and not LOCK.locked(),'模型忙碌，未发送，请稍后预览。')
    response = engine.preview(prompt,ctx)
    session = vault.session(d['token'])
    session['dailyOffer'] = (response.get('ticket'),ctx['snapshot'])
    return dict(response,prompt=prompt)


def generate(d):
    check(LOCK.acquire(False),'个人复核忙碌，未重复发送。')
    try:
        check(not engine.mutex.locked(),'模型忙碌，未发送。')
        with store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            book = read(db,d)
            plan = build(db,book)
            selected,cases,prompt,ctx = compose(d,plan)
            session = vault.session(d['token'])
            ticket = d.get('ticket')
            check(ticket and session.pop('dailyOffer',None)==(ticket,ctx['snapshot']),
                  '请先预览并确认本次发送。')
            stamp = store.clock().isoformat()
            ident = desk.uid()
            # Reserve before inference. A crash, timeout or lock leaves a visible, non-retryable entry.
            entry = dict(id=ident,day=plan['day'],at=stamp,keys=[c['key'] for c in selected],
                         state='待核对 · 不自动重试',sources=selected,packet=cases)
            book.setdefault('dailyReads',{})[ident] = entry
            save(db,d,book)
        trace = {}
        try:
            raw = engine.generate(prompt,ticket=ticket,context=ctx,trace=trace)
            answers = interpret(raw,cases,selected)
        except ValueError:
            answers = None
        with store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            book = read(db,d)
            record = book['dailyReads'].pop(ident,None)
            check(record==entry,'研读记录已变化，结果已丢弃。')
            if not answers:
                record['state'] = '生成或引用校验失败 · 未重试'
            elif build(db,book)['snapshot']!=plan['snapshot']:
                record['state'] = '证据已变 · 已丢弃结果'
            else:
                record.update(state='已核验引用',answers=answers,model=trace.get('model',''))
            book['dailyReads'][ident] = record
            save(db,d,book)
            return dashboard(db,book)
    finally:
        LOCK.release()


def action(d):
    if d['op']=='investLedgerDailyPreview':
        return preview(d)
    if d['op']=='investLedgerDailyGenerate':
        return generate(d)
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        book = read(db,d)
        if d['op']=='investLedgerDailyHistory':
            record = book.get('dailyReads',{}).get(desk.ident(d.get('id')))
            check(record,'本区无该次个人研读。')
            return record
        book['dailyPrefs'] = preferences(d.get('prefs'))
        book['rev'] = desk.uid()
        save(db,d,book)
        return dict(dashboard(db,book),rev=book['rev'])
