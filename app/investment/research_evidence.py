"""Immutable research inputs, independently addressable citations and local arithmetic."""
from datetime import datetime
from decimal import Decimal, localcontext

import desk
import invest_ai as ai
import invest_filings as filings
import invest_store as store
from . import as_of, fingerprint, research_runs as runs, statements

FORMULAS = {'conversion': '经营现金流 ÷ 合并净利润 × 100',
            'growth': '(期末收盘 ÷ 期初收盘 − 1) × 100'}
SUBJECTS = {'net':'合并净利润','cfo':'经营活动现金流量净额','receivable':'应收账款'}


def instant(value):
    try:
        stamp = datetime.fromisoformat(value)
        desk.check(stamp.tzinfo is not None,'核验时间需要时区。')
        return stamp
    except (TypeError, ValueError) as exc:
        raise ValueError('请指定含时区的核验时间。') from exc


def latest(*values):
    return max(values,key=instant)


def span(doc, locator, pages):
    page = locator['page']
    desk.check(type(page) is int and 1<=page<=doc['pages'] and page<=len(pages),
               '原件页码无效。')
    row = pages[page-1]
    desk.check(row['page']==page and row['ocr']==locator['ocr'], '原件页码或识别方式不符。')
    quote = locator['quote']
    if 'line' in locator:
        end = locator['line']
        lines = row['text'].splitlines()
        start = end-len(quote.splitlines())
        desk.check(not row['ocr'] and 0<=start<end<=len(lines) and
                   '\n'.join(lines[start:end]).strip()==quote,'原表行与引用不符。')
    else:
        pos = locator['offset']
        desk.check(type(pos) is int and pos>=0 and row['text'][pos:pos+len(quote)]==quote,
                   '原始选段与引用不符。')


def verify_file(code, loc):
    doc = filings.read(loc['file'])
    desk.check(doc['code']==code and doc['digest']==loc['digest'], '原件归属或版本不符。')
    span(doc,loc,filings.verified_pages(doc))
    return doc


def formula(name, a, b, reason=''):
    desk.check(a['code']==b['code'] and a['unit']==b['unit'] and
               a['scale']==b['scale']==1, '证券、币种或单位不可比。')
    if name=='conversion':
        desk.check((a['field'],b['field'])==('cfo','net') and a['version']==b['version'] and
                   a['start']==b['start'] and a['term']==b['term'], '净现比科目或期间不符。')
    else:
        desk.check(name=='growth' and a['field']==b['field']=='close' and a['term']>b['term'],
                   '区间收盘输入无效。')
    value = None
    if not reason:
        if a['value'] is None or b['value'] is None:
            reason='缺少公式输入'
        elif b['value']<=0:
            reason='分母非正'
        else:
            with localcontext() as ctx:
                ctx.prec=32
                ratio=Decimal(str(a['value']))/Decimal(str(b['value']))
                value=str((ratio-(1 if name=='growth' else 0))*100)
    return dict(code=a['code'],name=name,formula=FORMULAS[name],formulaVersion=1,
                inputs=[a['id'],b['id']],term=a['term'],unit='%',value=value,reason=reason,
                visible=latest(a['visible'],b['visible']))


def identify(value):
    return dict(value,id=fingerprint(value))


def freeze(stock, plan):
    code, items = stock['code'],plan['items']
    cutoff=instant(plan['cutoff'])
    records, calculations={}, {}

    def add(key, **fields):
        row=identify(dict(code=code,**fields))
        desk.check(instant(row['visible'])<=cutoff,'证据尚不可见。')
        records[key]=row
        return row

    events = {}
    for release in stock['events']:
        row = as_of([*release.get('earlier',[]),release],cutoff)
        if row:
            events[row['uid']]=row
    all_periods=[x for x in events.values() if x.get('start') and not x['uid'].startswith('manual-')]
    for item in items:
        desk.check(item['code']==code,'证据证券不符。')
        key=item['id']
        common=dict(source=item['source'],title=item['title'],text=item['text'],
                    version=item.get('version') or fingerprint(item),date=item['date'])
        if item.get('file'):
            loc=dict(file=item['file'],digest=item['digest'],page=item['page'],
                     offset=item['offset'],quote=item['text'],ocr=item['ocr'])
            doc=verify_file(code,loc)
            release=events.get(doc['uid'])
            desk.check(release,'公告缺少可见时点。')
            meta=release['evidence']
            add(key,**common,kind='excerpt',locator=loc,publication=meta,acquired=doc['created'],
                visible=latest(meta['visible'],doc['created']))
        elif item['target'] in ('研究','资讯'):
            release=events.get(item['uid'])
            desk.check(release,'证据版本不可用。')
            deps=[release]
            if item['title']=='同口径核验':
                deps.insert(0,sorted(all_periods,key=lambda x:x['term'])[-1])
            metadata=[x['evidence'] for x in deps]
            desk.check(fingerprint([code,metadata])==item['version'],'披露版本与引文不符。')
            add(key,**common,kind='event',publications=[dict(uid=x['uid'],**x['evidence']) for x in deps],
                unit=release.get('unit'),start=release.get('start'),term=release.get('term'),
                visible=latest(*(m['visible'] for m in metadata)))
        else:
            rows=item.get('bars') or stock['bars'][-(2 if item['title']=='收盘快照' else 21):]
            times=[x['acquired'] for x in rows]
            if item['title']=='同窗基准':
                # This item also depends on the benchmark snapshot, not just the stock.
                times.append(plan['cutoff'])
            add(key,**common,kind='market',unit=stock['currency'],visible=latest(*times),
                start=rows[0]['date'],term=rows[-1]['date'])
            if item['title'] in ('收盘快照','量价变化') and len(rows)>1:
                ends=[add(key+':'+bar['date'],kind='value',field='close',term=bar['date'],
                          version=fingerprint([code,bar]),value=bar['close'],scale=1,
                          source=bar['provider'],visible=bar['acquired'],unit=stock['currency'])
                      for bar in (rows[-1],rows[0])]
                calculations[key+':growth']=identify(formula('growth',*ends))

    # The model never supplies page numbers, raw statement values or computed metrics.
    chart=ai._figure(stock,{'finding':{'refs':[x['id'] for x in items]}},cutoff)
    if chart and chart['kind']=='consolidated':
        with store.connect() as db:
            snapshots={x['version']:x for x in statements.history(db,code,cutoff)}
        for point in chart['points']:
            row=snapshots[point['version']]
            fields={}
            term=row['term']
            for field,label in SUBJECTS.items():
                if field not in row['values']:
                    continue
                seen=latest(row['seen'],records[chart['ref']]['visible'])
                pin=chart['pins'].get(field) if point is chart['points'][-1] else None
                loc=None
                if pin:
                    loc=dict(file=pin['id'],digest=pin['digest'],page=pin['page'],line=pin['line'],
                             quote=pin['quote'],scale=pin['scale'],ocr=False)
                    doc=verify_file(code,loc)
                    publication=events.get(doc['uid'])
                    desk.check(publication,'无法核对原件披露时点。')
                    loc['publication']=publication['evidence']
                    seen=latest(seen,doc['created'],publication['evidence']['visible'])
                fields[field]=add(term+':'+field,kind='statement',source=chart['source'],title=label,
                    start=row['start'],term=term,version=row['version'],field=field,unit=row['unit'],
                    scale=1,value=row['values'][field],acquired=row['seen'],visible=seen,locator=loc,
                    publications=records[chart['ref']]['publications'])
            calc=formula('conversion',fields['cfo'],fields['net'],point['reason'])
            calculations[term+':conversion']=identify(calc)
    return dict(records=records,calculations=calculations,figure=chart)


def validate(proof, plan):
    by_id={}
    for row in proof['records'].values():
        raw={k:v for k,v in row.items() if k!='id'}
        desk.check(row==identify(raw) and row['code']==plan['code'] and
                   instant(row['visible'])<=instant(plan['cutoff']), '研究引文损坏。')
        by_id[row['id']]=row
    for item in plan['items']:
        row=proof['records'][item['id']]
        desk.check(item['code']==plan['code'] and all(row[key]==item[key]
                   for key in ('text','title','source','date')) and
                   row['version']==(item.get('version') or fingerprint(item)),'材料版本与记录不一致。')
    for calc in proof['calculations'].values():
        a,b=[by_id[x] for x in calc['inputs']]
        desk.check(calc==identify(formula(calc['name'],a,b,calc['reason'])), '计算链与原值不符。')
    return by_id


def action(d):
    desk.check(set(d)<={'op','scene','practice','code','run','revision','planVersion','id','asOf'},
               '请使用研究记录中的引文与原件位置。')
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        r=runs.load(db,d)
    plan, proof=r['plan'],r['proof']
    desk.check(d.get('planVersion')==r['planVersion'] and fingerprint(proof)==plan['proofVersion'],
               '请核对研究版本。')
    by_id=validate(proof,plan)
    is_calc=d['op']=='investCalculationRead'
    source=proof['calculations'] if is_calc else by_id
    ident=d.get('id')
    desk.check(isinstance(ident,str),'请指定证据或计算编号。')
    row=next((x for x in source.values() if x['id']==ident),None)
    desk.check(row,'当前研究未引用此记录。')
    cutoff=instant(d.get('asOf',plan['cutoff']))
    desk.check(instant(row['visible'])<=cutoff<=instant(plan['cutoff']),'该时点无法查看该版本。')
    inputs=[by_id[x] for x in row['inputs']] if is_calc else [row]
    for x in inputs:
        loc=x.get('locator')
        if loc:
            verify_file(r['code'],loc)
        if 'asOf' in d:
            releases=x.get('publications',[])+[x.get('publication'),(loc or {}).get('publication')]
            desk.check(all(y is None or y['precision']!='unknown' for y in releases),
                       '披露时点不明，无法用于严格回放。')
    return dict(record=row,inputs=inputs) if is_calc else dict(record=row)
