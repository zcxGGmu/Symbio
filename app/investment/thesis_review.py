"""Private thesis checks. Only the issuer's public evidence labels can reach daily AI."""
from collections import defaultdict
from datetime import datetime,timedelta
from decimal import Decimal
import json
import re

import desk
from desk import check
import invest_filings as filings
import invest_store as store
from . import as_of, commitments, financial_review, fingerprint, statements as st, theses

FIELDS = dict(zip(theses.METRICS,('sales','parent','cfo')))
# Restrict direction to complete, unqualified issuer sentences. Mere keywords stay unclassified.
ACTIONS = {
    '回购': ('回购|回購',r'(?:股份|股票)?回购(?:股份|股票)?(?:方案|计划)?','实施完毕|完成','终止|取消'),
    '分红': ('派息|分红|分紅|股息|股利|权益分派',r'(?:年度|中期)?(?:权益分派|分红|派息|现金股利|股息)(?:方案)?',
           '实施完毕|派发完毕|完成','取消|终止'),
    '项目投产': ('投产|投產|扩产|擴產|项目|項目',r'(?:[\u4e00-\u9fff]{2,30})?项目','正式投产|投产','终止|取消|延期'),
}
TRANSLATE = str.maketrans('購實施畢劃終權益紅現發項產擴遲', '购实施毕划终权益红现发项产扩迟')
POSITIVE = {'同比增长','本期为正','由负转正','已有落实原话'}
NEGATIVE = {'同比下降','本期为负','由正转负','低于管理层下限','低于管理层目标',
            '经营现金流同比回落','已有终止或延期原话','净现比同比回落'}
CHANGES = POSITIVE|NEGATIVE|{'同比持平','本期为零'}
UNKNOWN = '未知'


def publication(event):
    meta = event['evidence']
    if meta['revision']>1:
        return meta['visible']
    stamp = meta['published']
    if not stamp:
        return None
    dt = datetime.fromisoformat(stamp).replace(tzinfo=store.CN)
    if meta['precision']=='date':
        dt += timedelta(days=1)
    return dt.isoformat()


def materials(db,code,now):
    originals = filings.catalogue(db,code)
    history = defaultdict(list)
    for file in originals:
        if file['code']==code and file['created']<=now.isoformat():
            history[file['uid']].append(file)
    out = []
    for row in db.execute("""SELECT ident,payload FROM events WHERE code=? AND
               (ident LIKE 'cn-AN%' OR ident LIKE 'hk-%' OR ident LIKE 'period-%')
               ORDER BY published DESC,ident LIMIT 300""",(code,)):
        event = as_of(store.event_versions(code,row['ident'],json.loads(row['payload'])),now)
        if not event:
            continue
        listing = next(filings.listings(dict(code=code,events=[event])),None)
        if not listing and not event['uid'].startswith('period-'):
            continue
        files = [x for x in history[event['uid']] if listing and all(x.get(k)==v for k,v in listing.items())]
        changed = len({x['digest'] for x in files})>1
        file = files[0] if files else None
        out.append(dict(event=event,file=file,at=file['created'] if changed else publication(event),
                        changed=changed or event['evidence']['revision']>1))
    return sorted(out,key=lambda i:i['at'] or '',reverse=True)


def citation(code,item,pin=None,statement=None):
    e,f = item['event'],item['file']
    ref = dict(code=code,uid=e['uid'],title=e['title'],source=e['source'],date=e['date'],time=e['time'],
               version=e['evidence']['version'],visible=e['evidence']['visible'],changed=item['changed'])
    if f:
        ref.update(file=f['id'],digest=f['digest'],pages=f['pages'])
    if pin:
        check(f and f['id']==pin['id'] and f['digest']==pin['digest'] and
              1<=pin['page']<=f['pages'],'引用与原件不符。')
        ref.update(page=pin['page'],line=pin['line'],
                   text=pin['quote'],headers=pin.get('headers',[]),scale=pin.get('scale'))
    if statement:
        ref.update(term=statement['term'],start=statement['start'],unit=statement['unit'],
                   statement=statement['version'],standard=statement['standard'])
    return ref


def finding(code,item,reason,*,state=UNKNOWN,obs=(),refs=None,counter=None):
    refs = refs or [citation(code,item)]
    refs = [dict(r,label='原证 '+str(i+1)) for i,r in enumerate(refs)]
    ident = fingerprint([code,refs])
    return dict(id=ident,at=item['at'],state=state,reason=reason,refs=refs,
                observations=list(obs),counter=counter or '',key=fingerprint(['pdf',refs[0]['digest']])
                if refs[0].get('digest') else None)


def direction(idea,a,b):
    """Two independent opt-in tests. Absence of disproof is not confirmation."""
    support = idea.get('support',theses.SUPPORT[0])
    trigger = idea['trigger']
    signs = ['本期为正' if a>0 else '本期为负' if a<0 else '本期为零']
    growth = None
    if b is not None:
        if a<0<b:
            signs.append('由正转负')
        if a>0>b:
            signs.append('由负转正')
        if b>0:
            growth = (a/b-1)*100
            signs.append('同比增长' if a>b else '同比下降' if a<b else '同比持平')
    if support=='增速双阈值':
        if growth is None:
            return UNKNOWN,signs,growth
        # Compare unrounded amounts, even at the exact user boundary.
        delta = (a-b)*100
        return ('削弱' if delta<b*Decimal(idea['weakBelow']) else
                '支持' if delta>=b*Decimal(idea['strongAt']) else UNKNOWN),signs,growth
    if trigger in signs and support in signs:
        return '分歧',signs,growth
    return ('削弱' if trigger in signs else '支持' if support in signs else UNKNOWN),signs,growth


def conversion(idea,current,prior,items):
    """An opt-in alert. Use full precision and independently pinned consolidated rows."""
    code=idea['code']
    item=items[current['term']]
    refs=[]
    def point(doc):
        if not doc or doc['term'] not in items or any(k not in doc['pins'] for k in ('cfo','net')):
            return
        cash,net=(Decimal(str(doc['values'][k])) for k in ('cfo','net'))
        if net<=0:
            return
        for key in ('cfo','net'):
            refs.append(citation(code,items[doc['term']],doc['pins'][key],doc))
        return cash,net

    now=point(current)
    if not now:
        return finding(code,item,'净现比待核。需同一期经营现金流与正的合并净利润原页。')
    cash,net=now
    gap=st.comparable(current,prior)
    old=point(prior) if not gap else None
    if old and any(Decimal(current['pins'][key]['comparison'])!=v for key,v in zip(('cfo','net'),old)):
        return finding(code,item,'比较列与前版原值不一致，先核实重述。',refs=refs)
    if prior and gap:
        return finding(code,item,gap+'，暂停方向判断。',refs=refs)
    sign,obs,_=direction(idea,cash,old[0] if old else None)
    if old and cash*old[1]<old[0]*net:
        obs.append('净现比同比回落')
    low=cash*100<net*80
    if not low and sign!='支持':
        return
    state=('分歧' if sign=='支持' else '削弱') if low else sign
    def entry(doc,values):
        a,b=values
        return dict(term=doc['term'],cash=str(a),net=str(b),value=f'{a*100/b:.2f}',unit=doc['unit'])
    why='低于本人复核线 80%' if low else '达到本人选择的现金流支持条件'
    if not old:
        why+='。上期缺少同口径原页'
    if state=='分歧':
        why+='。现金流支持条件同时触发'
    fact=finding(code,item,why+'。仅提示复查，不自动改变判断。',state=state,obs=obs,refs=refs,
                 counter='核对客户账龄、信用条款及采购支出，区分结算时差与持续性变化。')
    fact['conversion']=([entry(prior,old)] if old else [])+[entry(current,now)]
    return fact


def compare(idea,current,prior,items,goals):
    if idea['trigger']==theses.CONVERSION:
        return conversion(idea,current,prior,items)
    key,code = FIELDS[idea['topic']],idea['code']
    item = items[current['term']]
    pin = current['pins'].get(key)
    if not pin:
        return finding(code,item,'缺少可核的原表行、币种或年份列，扫描件及换版数据不作判断。')
    refs = [citation(code,item,pin,current)]
    a = Decimal(str(current['values'][key]))
    b = None
    gap = st.comparable(current,prior)
    if not gap:
        old = prior['pins'].get(key)
        if old and prior['term'] in items:
            refs.append(citation(code,items[prior['term']],old,prior))
            b = Decimal(str(prior['values'][key]))
            if b!=Decimal(pin['comparison']):
                return finding(code,item,'本期比较列与旧报不一致，先核对重述，暂停判断。',refs=refs)
        else:
            gap = '上年同期原页未核准'
    if prior and gap and gap!='上年同期原页未核准':
        return finding(code,item,gap+'，暂停判断。',refs=refs)
    state,signals,growth = direction(idea,a,b)
    reason = (current['term']+'　'+idea['topic']+'　'+(f'{b:,} → ' if b is not None else '')+
              f'{a:,} '+current['unit'])
    if growth is not None:
        reason += f'　同比 {growth:+.3f}%'
    else:
        reason += '　'+(gap or '上期非正，不计算增速')
    if state==UNKNOWN:
        reason += '。未达到明确的支持或削弱条件。'
    if state=='分歧':
        reason += '。支持与削弱条件同时触发。'
    counter = ''
    for goal in goals:
        if (goal['end']==current['term'] and goal['key']==key and goal['baseline']
                and goal['status'] in ('低于下限','低于目标')):
            plan = goal['plan']
            refs.append(citation(code,items[plan['term']],plan))
            signals.append('低于管理层下限' if goal['status']=='低于下限' else '低于管理层目标')
            counter = (f"反向证据 · 管理层目标 {goal['target']['display']}，实际 {goal['actual']:.2f}%，"
                       f"相差 {goal['delta']:+.2f} 个百分点。请分开核对个人预期和管理层计划。")
            break
    if key in ('sales','parent') and growth is not None and growth>0:
        cash = current['pins'].get('cfo')
        old_cash = prior['pins'].get('cfo')
        if cash and old_cash:
            now = Decimal(str(current['values']['cfo']))
            old = Decimal(str(prior['values']['cfo']))
            if old>0 and now<old and old==Decimal(cash['comparison']):
                refs.extend((citation(code,item,cash,current),citation(code,items[prior['term']],old_cash,prior)))
                signals.append('经营现金流同比回落')
                counter += (f" 反向证据 · 经营现金流由 {old:,} 降至 {now:,} {current['unit']}。"
                            "请核对增长是否带来相应的现金流入。")
    return finding(code,item,reason,state=state,obs=signals,refs=refs,counter=counter)


def announcement(idea,item,pages):
    topic,code = idea['topic'],idea['code']
    pattern,noun,positive,negative = ACTIONS[topic]
    rows = {}
    subject = re.sub(r'\s+','',idea.get('subject','')).translate(TRANSLATE)
    for page in pages:
        if page['ocr']:
            continue
        for m in re.finditer(r'[^。！？；\n]+[。！？；]?',page['text']):
            text = m[0].strip()
            if len(text)>240 or not re.search(pattern,text):
                continue
            raw = re.sub(r'\s+','',text).translate(TRANSLATE).rstrip('。；')
            if subject and subject not in raw:
                continue
            state = UNKNOWN
            if text.endswith('。') and idea.get('support')=='公告落实与终止' and not re.search(
                    r'不|未|拟|预计|若|将|可能|风险|尚|待|或|子公司|关联|计划于|没有|并非|如|否|预期|计划中|過往|曾经',raw):
                for tag,verb in [('支持',positive),('削弱',negative)]:
                    if re.fullmatch(r'(?:本公司|公司|本集团|本次)(?:本次)?(?:已)?(?:'+noun+r'(?:已)?(?:'+
                                    verb+r')|(?:'+verb+r')'+noun+r')',raw):
                        state=tag
            f=item['file']
            pin = dict(id=f['id'],digest=f['digest'],page=page['page'],line=page['text'].count('\n',0,m.start())+1,
                       quote=text)
            rows.setdefault(state,citation(code,item,pin))
    if not rows:
        return None
    confirmed = [k for k in ('支持','削弱') if k in rows]
    if len(confirmed)!=1:
        return finding(code,item,'同一原文存在双向措辞。' if confirmed else '仅定位到相关文字，落实情况待核。',
                       state='分歧' if confirmed else UNKNOWN,
                       refs=[rows[k] for k in confirmed or [UNKNOWN]])
    state = confirmed[0]
    signal = '已有落实原话' if state=='支持' else '已有终止或延期原话'
    return finding(code,item,topic+' · '+signal+'。请核实事项主体、范围及完成规模。',
                   state=state,obs=[signal],refs=[rows[state]])


def candidates(chain,items):
    """An acknowledged index may be upgraded to an original. Never replay a known PDF."""
    seen,pending = set(),set()
    for version in chain:
        for fact in version.get('review',{}).get('facts',[]):
            primary = fact['refs'][0]
            if primary.get('page'):
                seen.add(primary['digest'])
            else:
                pending.add(primary['version'])
    for item in items:
        file = item['file']
        if not item['at'] or file and file['digest'] in seen:
            continue
        if item['at']>chain[-1]['at']:
            yield item
        elif file and item['event']['evidence']['version'] in pending:
            yield dict(item,upgrade=True)


def tables(db,code,now,items,since):
    """Only bind a versioned listing to its own issuer, statement term and original bytes."""
    reports = {}
    linked = {}
    for doc in st.history(db,code,now)[:12]:
        for matches in (st.matches,st.results):
            choices = [i for i in items if i['at'] and not i['event']['uid'].startswith('period-')
                       and matches(doc,i['event']['title'],i['event']['date'])]
            if len(choices)>1 and (not all(i['file'] for i in choices) or
                                  len({i['file']['digest'] for i in choices})>1):
                break
            if choices and choices[0]['file']:
                item = choices[0]
                doc['pdf'] = item['file']
                reports[doc['term']] = doc
                linked[doc['term']] = item
                break
    needed = set()
    for term,i in linked.items():
        if i['at']>since:
            needed.update((term,str(int(term[:4])-1)+term[4:]))
    for term in set(reports)-needed:
        del reports[term]
    for row in reports.values():
        row['pins'] = financial_review.pins(row)
    return reports,linked,commitments.compare(reports)


def evidence(idea,items,financials,pages,scope):
    from .personal_daily import TOPIC
    code,topic = idea['code'],idea['topic']
    reports,linked,goals = financials
    taken,periods = set(),set()
    eligible = {item['event']['uid']:item for item in items}
    if topic in FIELDS and 'report' in scope:
        for term,doc in reports.items():
            item = linked[term]
            candidate = eligible.get(item['event']['uid'])
            if not candidate or item['file']['digest'] in taken:
                continue
            older = reports.get(str(int(term[:4])-1)+term[4:])
            fact = compare(idea,doc,older,linked,goals)
            if fact and (not candidate.get('upgrade') or fact['refs'][0].get('page')):
                yield fact
            taken.add(item['file']['digest'])
            periods.add(term)
    for item in items:
        e,f = item['event'],item['file']
        if f and f['digest'] in taken:
            continue
        report = e['uid'].startswith('period-') or filings.REPORT.search(e['title'])
        if ('report' if report else 'event') not in scope:
            continue
        if report and topic in FIELDS:
            if e.get('term') in periods or item.get('upgrade'):
                continue
            yield finding(code,item,'披露索引或摘要尚未匹配原表。请同步三表、收录原件并核对版本。')
        elif not e['uid'].startswith('period-'):
            result = None
            if f:
                if f['id'] not in pages and len(pages)<8:
                    try:
                        pages[f['id']] = filings.verified_pages(f)
                    except st.ERRORS:
                        pages[f['id']] = []
                data = pages.get(f['id'],[])
                if topic in ACTIONS:
                    result = announcement(idea,item,data)
                else:
                    for page in data:
                        if page['ocr']:
                            continue
                        hit = re.search(TOPIC[topic],page['text'])
                        if hit:
                            line = page['text'].count('\n',0,hit.start())+1
                            pin = dict(id=f['id'],digest=f['digest'],page=page['page'],line=line,
                                       quote=page['text'].split('\n')[line-1][:500])
                            result = finding(code,item,'仅匹配到本人选择的主题，尚无足够依据判断方向。',
                                             refs=[citation(code,item,pin)])
                            break
            if result:
                yield result
            elif not item.get('upgrade') and re.search(TOPIC[topic],e['title']):
                yield finding(code,item,'仅标题相关，原文未核或超出扫描范围。')
        if f:
            taken.add(f['digest'])


def queue(db,book,now,active,watched,held,weights,muted):
    from .personal_daily import DEFAULT
    rows = []
    prefs = book.get('dailyPrefs',DEFAULT)
    day = now.date().isoformat()
    for code,ideas in active.items():
        gap = ('未跟踪该证券，未联网补采' if code not in watched else
                  '该证券已静音' if code in muted else '')
        items,pages = [],{}
        financials = {},{},[]
        failed = False
        if not gap and {'report','event'}.intersection(prefs['sources']):
            try:
                items = materials(db,code,now)
                if 'report' in prefs['sources'] and any(x['topic'] in FIELDS for x in ideas):
                    since = min(book['theses'][x['id']][0]['at'] for x in ideas)
                    financials = tables(db,code,now,items,since)
            except st.ERRORS:
                items = []
                failed = True
                gap = '原件或版本校验失败，请检查资料'
        for idea in ideas:
            chain = book['theses'][idea['id']]
            reason,error = gap,failed
            try:
                current = list(candidates(chain,items))
                results = evidence(idea,current,financials,pages,prefs['sources'])
                facts = list({fact['id']:fact for fact in results}.values())
            except st.ERRORS:
                facts = []
                error = True
                reason = '核验失败，需检查原文'
            facts.sort(key=lambda x:x['at'],reverse=True)
            due = idea['due']<=day
            if not facts and not due and not error:
                continue
            states = {x['state'] for x in facts}-{UNKNOWN}
            state = '分歧' if len(states)>1 else next(iter(states),UNKNOWN)
            weight = weights.get(code)
            score = (dict(削弱=160,分歧=175,支持=80,未知=35)[state]+(50 if code in held else 0)+
                     (min(25,int(Decimal(weight))) if weight else 0)+(65 if due else 0)+
                     (15 if idea['topic'] in prefs['topics'] else 0)+(35 if any(x['counter'] for x in facts) else 0))
            core = {k:idea[k] for k in ('id','version','digest','topic','trigger','at','logic','alternative',
                                         'measure','failure','holds','due','decision','support','weakBelow','strongAt','subject') if k in idea}
            ident = fingerprint([idea['digest'],sorted(x['id'] for x in facts),due])
            rows.append(dict(id=ident,code=code,name=watched.get(code,''),idea=core,initial=chain[0]['logic'],
                             held=code in held,holdings=held.get(code,[]),weight=weight,state=state,due=due,
                             facts=facts,score=score,at=facts[0]['at'] if facts else idea['due'],
                             gap=reason or ('' if facts else '已到复查日，尚无可核的新披露。')))
    return sorted(rows,key=lambda r:(r['score'],r['at'],r['id']),reverse=True)


def enrich_cards(cards,checks):
    """Add public observation categories to a PDF's single daily budget slot."""
    by_file = {(c['code'],c['key']):c for c in cards if c.get('file') and c.get('key')}
    for row in checks:
        topic = row['idea']['topic']
        for fact in row['facts']:
            card = by_file.get((row['code'],fact['key']))
            if not card or not fact['observations'] or card['file']['id']!=fact['refs'][0]['file']:
                continue
            topics = card.setdefault('verified',{})
            if topic in topics and topics[topic]['id']!=fact['id']:
                # Multiple projects on one page cannot share one anonymous assessment.
                continue
            topics[topic] = dict(changes=fact['observations'],refs=fact['refs'],id=fact['id'])
            if not card.get('reviewPriority'):
                card['reviewPriority'] = True
                card['score'] += row['score']
                card['reasons'].append('买入逻辑已有原页可复核')


def attach(checks,records):
    for row in checks:
        topic = row['idea']['topic']
        for fact in row['facts']:
            record = records.get(fact['key'],{})
            answer = record.get('answers',{}).get(fact['key'])
            if answer and answer['topic']==topic and any(
                    c['code']==row['code'] and c.get('verified',{}).get(topic,{}).get('id')==fact['id']
                    for c in record['sources']):
                labels = record['packet'][answer['ref']]['facts']
                chosen = []
                for field in ('focus','challenge'):
                    key = answer.get(field)
                    if not key:
                        continue
                    label = labels[key]['change']
                    if fact.get('conversion'):
                        refs = fact['refs'] if label=='净现比同比回落' else (
                            fact['refs'][:1] if label.startswith('本期') else fact['refs'][::2])
                    elif label=='经营现金流同比回落':
                        refs = fact['refs'][-2:]
                    elif label.startswith('低于管理层'):
                        refs = fact['refs'][:3]
                    elif label.startswith(('本期','已有')):
                        refs = fact['refs'][:1]
                    else:
                        refs = fact['refs'][:2]
                    chosen.append(dict(id=key,label=label,sources=[r['label'] for r in refs]))
                fact.update(ai=answer,selection=chosen,edition=record['id'])


def decide(d):
    from . import personal_daily as daily
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        book = daily.read(db,d)
        plan = daily.build(db,book)
        check(d.get('confirm') is True and plan['snapshot']==d.get('snapshot'),'请核对最新证据并由本人确认。')
        row = next((r for r in plan['checks'] if r['id']==d.get('check')),None)
        check(row,'待核事项已变化，请重新扫描。')
        base = row['idea']
        current = book['theses'][base['id']][-1]
        check(base['digest']==current['digest'],'原判断版本已变化。')
        choice = d.get('decision')
        check(choice in ('维持','修订','暂缓','结束跟踪','驳回'),'请选择本人决定。')
        closed = choice in ('结束跟踪','驳回')
        due = '' if closed else desk.valid_date(desk.clean(d.get('due'),10))
        check(closed or due>plan['day'],'继续跟踪时请指定未来的复查日。')
        values = dict(current,reason=d.get('reason'),decision=choice,due=due)
        if choice=='修订':
            values['logic'] = desk.clean(d.get('logic'),800)
            check(values['logic']!=current['logic'],'请填写修订后的判断。')
        frozen = dict(row,day=plan['day'])
        frozen['stamp'] = fingerprint(frozen)
        ref = dict(kind='previous',id=current['id'],version=current['version'])
        ident = theses.edit(db,book,dict(op=d['op'],ref=ref,base=current['version'],idea=current['id'],values=values,confirm=d['confirm'],
                                        stamp=fingerprint(current['source'])),review=frozen)
        book['rev'] = desk.uid()
        daily.save(db,d,book)
        return dict(theses.library(book),rev=book['rev'],idea=ident)
