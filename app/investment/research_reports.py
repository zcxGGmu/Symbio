"""Immutable public report pages. No model call, private notebook or live quote on read."""
from datetime import datetime
from decimal import Decimal
import json

import desk
import invest_store as store
from . import comparisons, counter_review, fingerprint, financial_review, research_changes, statements

TITLES='研究摘要 公司画像 经营趋势 财务质量 行业竞争 管理层 估值情景 支持依据 反向依据 未知事项 后续验证 证据附录'.split()
FIELDS={'net':'合并净利润','cfo':'经营现金流','receivable':'应收账款','sales':'营业收入',
        'salesCash':'销售收现','stock':'存货','liabilities':'负债总额','impairment':'信用减值损益'}
ERROR='报告内容、期间或原始引文无法核对。'


def amount(n,unit):
    v=Decimal(str(n))
    return f'{v/100000000:,.2f} 亿 {unit}' if abs(v)>=1000000 else f'{v:,} {unit}'


def freeze(db,r,peers):
    """Supplement only the exact selected consolidated statements at the research cutoff."""
    plan=r['plan']
    code=r['code']
    cut=datetime.fromisoformat(plan['cutoff'])
    extras=dict(tables=[],peers=[],plans=[],gaps=[])
    if peers:
        desk.check('peers' in plan.get('options',['peers']),'研究计划已排除同行。')
        companies=comparisons.universe(code,peers)
    chart=r['proof']['figure']
    if not chart or chart['kind']!='consolidated':
        desk.check(not peers,'缺少主公司合并报表，无法补充同行。')
        return extras
    versions={p['version'] for p in chart['points']}
    packet=counter_review.history(db,code,cut)
    packet['periods']=[row for row in packet['periods'] if row['version'] in versions]
    rows=packet['periods']
    if not rows or rows[0]['version']!=chart['points'][-1]['version']:
        extras['gaps'].append('缺少当时可核对的完整三表，保留研判中的原始证据。')
        return extras
    financial_review.enrich(packet)
    anchor=rows[0]
    observed=research_changes.valuation_at(db,code,cut,anchor['version'])
    if observed:
        extras['valuation']=observed
    def table(x,keys):
        return dict(code=x['code'],term=x['term'],start=x['start'],seen=x['seen'],
                    standard=x['standard'],unit=x['unit'],report=x['report'],version=x['version'],
                    values={k:x['values'][k] for k in keys if k in x['values']})
    for row in rows:
        extras['tables'].append(table(row,FIELDS))
    for entry in packet['comparisons'][:4]:
        ev=entry['plan']
        extras['plans'].append(dict(kind=entry['kind'],label=entry['label'],term=ev['term'],
                                    file=ev['id'],digest=ev['digest'],page=ev['page'],quote=ev['quote']))
    gap=anchor['comparison']
    if gap or anchor['basis']['corrected'] or comparisons.mismatch(anchor,anchor):
        extras['gaps'].append(gap or '本期口径或修订待核。')
    if not gap and not any(row['basis']['corrected'] for row in rows):
        extras['changes']={k:v for k,v in anchor['diagnostics']['changes'].items()
                           if k in ('receivable','salesCash') and anchor['prior'] in {x['term'] for x in rows}}
        extras['prior']=anchor['prior']
    for key in peers:
        peer=counter_review.history(db,key,cut)
        row=next((x for x in peer['periods'] if x['term']==anchor['term']),None)
        issue=comparisons.mismatch(row,anchor) if row else '缺少截止时点可见的同期报告'
        if not issue and (row['basis']['corrected'] or anchor['basis']['corrected'] or comparisons.mismatch(anchor,anchor)):
            issue='报告修订或口径待核'
        if not issue:
            m=financial_review.measures(row,{row['term']:row},peer['fields'])['conversion']
            issue=m['reason'] if m['value'] is None else ''
        if issue:
            extras['gaps'].append(key+' · '+issue)
        else:
            extras['peers'].append(dict(table(row,['net','cfo']),name=companies[key]['name']))
    return extras


def assemble(r,doc,extra):
    plan,proof=r['plan'],r['proof']
    code=r['code']
    options=plan.get('options',['peers','receipts'])
    result=doc['result']
    sources={}
    sections=[dict(title=t,blocks=[],gaps=[]) for t in TITLES]
    def note(i,label,text,refs=(),kind='local'):
        desk.check(all(k in sources for k in refs),ERROR)
        sections[i-1]['blocks'].append(dict(label=label,text=text,refs=list(refs),kind=kind))
    def gap(i,why):
        sections[i-1]['gaps'].append(why)
    def ai(i,title,key):
        note(i,title,result[key]['text'],result[key]['refs'],'ai')
    def source(key,title,text,version,term,*,unit='',locator=None,ticker=code,formula='',inputs=None,raw=None):
        sources[key]=dict(title=title,text=text,version=version,term=term,code=ticker,unit=unit,
                          locator=locator,formula=formula,inputs=inputs or [],raw=raw)
        return key
    for item in plan['items']:
        rec=proof['records'][item['id']]
        source(item['id'],rec['title'],rec['text'],rec['version'],rec['date'],locator=rec.get('locator'))
    ai(1,'本轮发现','finding')
    ai(1,'待验证的解释','hypothesis')
    note(2,'研究对象',plan['name']+'　'+code+'　·　'+plan['market'])
    gap(2,'尚未逐项核实产品结构、客户集中度与分部收入。')
    # Use only the immutable input records. The latest financial catalogue never replaces a saved value.
    idx={}
    periods=[]
    tables=extra['tables']
    primary=tables[0] if tables else None
    seen={}
    for rec in proof['records'].values():
        if rec['kind']!='statement':
            continue
        term,k=rec['term'],rec['field']
        seen.setdefault(term,{})[k]=rec['value']
        key='T'+str(len(idx)+1)
        idx[term,k]=source(key,FIELDS[k],amount(rec['value'],rec['unit']),rec['version'],term,
                           unit=rec['unit'],locator=rec.get('locator'),raw=rec['value'])
    for t in tables:
        for k,n in t['values'].items():
            if (t['term'],k) not in idx:
                idx[t['term'],k]=source('T'+str(len(idx)+1),FIELDS[k],amount(n,t['unit']),t['version'],
                                        t['term'],unit=t['unit'],raw=n)
    for term,row in sorted(seen.items()):
        refs={k:val for (day,k),val in idx.items() if day==term}
        calc=proof['calculations'][term+':conversion']
        ratio=calc['value']
        refs['conversion']=source('C'+str(len(periods)+1),'净现比',
            f'{Decimal(ratio):.2f}%' if ratio is not None else calc['reason'],calc['id'],term,
            formula=calc['formula'],inputs=[refs['cfo'],refs['net']])
        periods.append(dict(term=term,net=row['net'],cfo=row['cfo'],refs=refs))
    if periods:
        last=periods[-1]['refs']
        if primary:
            note(2,'列报口径',primary['report']+' · '+primary['unit']+' · '+primary['standard'],[last['net']])
        note(3,'经营现金流与利润','净现比按同一报告期的经营现金流和合并净利润复算。',[last['conversion']])
        for k in ('receivable','stock','liabilities','impairment'):
            if k in last:
                note(4,FIELDS[k],sources[last[k]]['text'],[last[k]])
            else:
                gap(4,'缺少可追溯的'+FIELDS[k]+'原值。')
        for k,diff in extra.get('changes',{}).items():
            if 'receipts' not in options:
                continue
            refs=[idx[extra['prior'],k],last[k]]
            label=FIELDS[k]+'同比变化'
            key=source('D'+str(len(sources)),label,amount(diff,primary['unit']),fingerprint([refs,diff,primary['version']]),
                       primary['term'],formula='本期原值 − 上年同期原值',inputs=refs)
            note(4,label,sources[key]['text'],[key])
            if diff:
                supports=(diff>0)==(k=='receivable')
                note(8 if supports else 9,'回款放慢假设 · '+FIELDS[k],
                     sources[key]['text']+'　'+('值得继续核对。' if supports else '这一变化需要其他解释。')+'单项变化不能确认主因。',[key])
    else:
        gap(3,'本轮未锁定同期合并报表，不能用行情或归母利润代替。')
        gap(4,'缺少同口径三表原值。')
    if extra['peers']:
        note(5,'本公司净现比',sources[last['conversion']]['text'],[last['conversion']])
    for i,t in enumerate(extra['peers'],1):
        prefix='P'+str(i)
        refs=[source(prefix+k,FIELDS[k],amount(t['values'][k],t['unit']),t['version'],t['term'],
                     ticker=t['code'],unit=t['unit'],raw=t['values'][k]) for k in ('cfo','net')]
        value=Decimal(str(t['values']['cfo']))*100/Decimal(str(t['values']['net']))
        source(prefix,t['name']+' · 净现比',f'{value:.2f}%',t['version'],t['term'],ticker=t['code'],
               formula='经营现金流 ÷ 合并净利润 × 100',inputs=refs)
        note(5,t['name']+'　'+t['code'],f'{value:.2f}%　·　'+t['standard'],[prefix])
    if 'peers' not in options:
        gap(5,'本次计划已排除同行比较。')
    elif not extra['peers']:
        gap(5,'未纳入可比企业的同期原值。')
    else:
        gap(5,'业务结构和确认政策仍需单独核实，不能据此排名。')
    for issue in extra['gaps']:
        gap(10,issue)
    for i,t in enumerate(extra['plans'],1):
        key=source('G'+str(i),t['kind'],t['quote'],t['digest'],t['term'],
                   locator={k:t[k] for k in ('file','digest','page','quote')})
        note(6,t['label']+' · '+t['kind'],t['quote'],[key])
    gap(6,'需核实目标范围及履行条件，展望不作兑现判断。' if extra['plans'] else '未定位可复查的管理层目标原话。')
    if extra.get('valuation'):
        for key,label,text,version,day,formula in research_changes.valuation_sources(extra['valuation']):
            source(key,label,text,version,day,formula=formula)
            note(7,label+' · '+day,text,[key])
        if len(extra['valuation']['lines'])<len(research_changes.RATIOS):
            gap(7,'部分倍数缺少可比的正分母或同期依据。')
        gap(7,'仅保留当时可核算的倍数，未纳入假设情景。')
    else:
        gap(7,'未冻结估值参数与对应时点汇率。可另行试算，当前情景不会写入本版。')
    for key in result['finding']['refs']:
        note(8,sources[key]['title'],sources[key]['text'],[key],'excerpt')
    ai(9,'原研判中的反向线索','counter')
    if 'receipts' in options:
        if periods:
            gap(10,'尚缺全量账龄、信用期和匹配客户的期后收款明细，不能确定回款主因。')
    else:
        gap(10,'本次计划已排除期后回款核查。')
    ai(11,'原研判建议的验证条件','test')
    gap(11,'尚未指定复核时间。创建复查任务需本人确认。')
    for n,u in enumerate(extra.get('updates',[]),1):
        k=source('S'+str(n),u['title'],u['quote'],u['digest'],u['date'],
                 locator={key:u[key] for key in ('file','page','digest','offset','quote')})
        note(1,'补充披露 · '+u['date'],u['quote'],[k],'excerpt')
        note(10,'补充原文 · 第 '+str(u['page'])+' 页',u['quote'],[k],'excerpt')
        if 'receipts' in options and any(word in u['quote'] for word in ('回款','收回','收现','收款')):
            note(9,'补件的适用范围','仅核对披露涉及的对象。部分客户样本不能代表整体回款速度，也不改变年报原值。',[k])
        else:
            note(9,'补件的适用范围','需另行核实对原解释的影响，不改写历史财务原值。',[k])
    note(12,'引用范围','保留当时的摘录、三表版本及计算输入。缺少原页时仅展示已有依据。',list(sources))
    return dict(schema=1,run=r['id'],review=doc['id'],code=code,planVersion=r['planVersion'],cutoff=plan['cutoff'],
                name=plan['name'],model=doc['model'],question=plan['question'],sections=sections,
                sources=sources,periods=periods,extras=extra,allowPeers='peers' in options,
                allowReceipts='receipts' in options)


def validate(db,r,doc,book):
    extra=book['extras']
    desk.check(assemble(r,doc,extra)==book,ERROR)
    if 'valuation' in extra:
        desk.check(extra['tables'] and extra['valuation'] and extra['valuation']==research_changes.valuation_at(
            db,book['code'],datetime.fromisoformat(book['cutoff']),extra['tables'][0]['version'],extra['valuation']),ERROR)
    for t in extra['tables']+extra['peers']:
        row=db.execute('SELECT * FROM notes WHERE code=? AND kind=? AND id=?',
                       (t['code'],statements.KIND,t['version'])).fetchone()
        desk.check(row,ERROR)
        original=statements.validate(row)
        desk.check(original['seen']<=book['cutoff'] and
                   all(original[k]==t[k] for k in ('term','start','unit','standard','report','seen')) and
                   all(original['values'][k]==n for k,n in t['values'].items()),ERROR)
    updates=extra.get('updates',[])
    desk.check(len(updates)<=12 and len({u['digest'] for u in updates})==len(updates),ERROR)
    for u in updates:
        row=db.execute("SELECT * FROM notes WHERE code=? AND kind='filing' AND id=?",
                       (book['code'],u['file'])).fetchone()
        desk.check(row,ERROR)
        f=json.loads(row['payload'])
        release=db.execute("SELECT payload FROM events WHERE code=? AND ident=?",
                           (book['code'],f['uid'])).fetchone()
        desk.check(release and all(f[k]==u[k] for k in ('digest','title','date','pages')) and
                   1<=u['page']<=f['pages'] and u['page'] not in f['ocr'] and 0<len(u['quote'])<=420 and
                   u['offset']>=0 and u['visible']>book['cutoff'] and any(
                   e['evidence']['version']==u['release'] and e['evidence']['visible'] and
                   max(row['created'],e['evidence']['visible'])==u['visible']
                   for e in store.event_versions(book['code'],f['uid'],json.loads(release[0]))),ERROR)
    for t in extra['plans']:
        row=db.execute("SELECT * FROM notes WHERE code=? AND kind='filing' AND id=?",
                       (book['code'],t['file'])).fetchone()
        desk.check(row and json.loads(row['payload'])['digest']==t['digest'] and
                   1<=t['page']<=json.loads(row['payload'])['pages'],ERROR)


def draft(db,d,r,doc):
    peers=d.get('peers',[])
    desk.check(type(peers) is list,'请核对同行选择。')
    book=assemble(r,doc,freeze(db,r,peers))
    return dict(book=book,digest=fingerprint(book),revision=r['revision'])
