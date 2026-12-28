"""Compare public report snapshots. Never consult a ledger, model or live market."""
from collections import defaultdict
from datetime import datetime
import re

from . import fingerprint, statements, valuation

# Per-share price, issued shares and FX are observations. Scenario sliders stay private.
RATIOS={'pe':'V1','pcf':'V2'}


def valuation_at(db,code,cut,anchor,pinned=None):
    """Only use inputs collected by the exact cutoff, including intraday corrections."""
    day=cut.date().isoformat()
    timeline=valuation.Timeline(db,code,False)
    timeline.history=statements.history(db,code,cut)
    for k,rows in timeline.raw.items():
        timeline.raw[k]=[x for x in rows if datetime.fromisoformat(x['seen'])<=cut]
        if pinned and k[0] in ('capital','fx'):
            allowed=[pinned['capital']]+[s['rate'] for s in pinned['lines'].values()]
            timeline.raw[k]=[x for x in timeline.raw[k] if x in allowed]
    prices=valuation.prices(db,code,valuation.later(day,-7))
    quotes=[]
    for date in sorted(prices,reverse=True):
        if date<=day:
            quotes=[q for q in prices[date] if datetime.fromisoformat(q['acquired'])<=cut
                    and (not pinned or timeline.price([q],day)==pinned['price'])]
            if quotes:
                break
    if not quotes:
        return
    point=timeline.point(quotes,day)
    capital=point['capital']
    if not capital or capital['multi']:
        return
    out={}
    for k in RATIOS:
        if pinned and k not in pinned['lines']:
            continue
        line=point['ratios'][k]
        # The latest visible financials must start with this report's own statement.
        if not line['refs'] or line['refs'][0]!=anchor or line['value'] is None:
            continue
        title,field,label=valuation.MULTIPLES[k]
        rows=[timeline.terms[uid] for uid in line['refs']]
        out[k]=dict(title=title,label=label,value=line['value'],total=line['denominator'],
                    refs=line['refs'],periods=[row['term'] for row in rows],
                    amounts=[row['values'][field] for row in rows],unit=line['unit'],
                    rate=point['rates'].get(line['unit']))
    if out:
        return dict(trade=point['trade'],price=point['price'],capital=capital,lines=out)


def valuation_sources(snapshot):
    price,capital=snapshot['price'],snapshot['capital']
    for k,x in snapshot['lines'].items():
        fx=x['rate']
        values=''.join(sign+f"{amount:,}" for sign,amount in zip(['',' + ',' − '],x['amounts']))
        formula=(f"未复权收盘 {price['close']} {snapshot['trade']} × {capital['value']:,} 股"
                 +(f" × 汇率 {fx['value']}（{fx['date']} · {fx['source']}）" if fx else '')
                 +f" ÷ {x['label']}（{values} {x['unit']}）。"
                 +f" 收盘 {price['date']} · {price['source']}，{price['seen'][:16].replace('T',' ')} 收录。"
                 +f" 股本 {capital['date']} · {capital['source']}，{capital['published']} 披露。"
                 +' 报表期末 '+' / '.join(x['periods'])+'。')
        yield RATIOS[k],x['title'],f"{x['value']:.2f} 倍",fingerprint([price,capital,x]),price['date'],formula


def multiples(left,right):
    records=[]
    for k,key in RATIOS.items():
        def line(book):
            snapshot=book['extras'].get('valuation')
            if snapshot and k in snapshot['lines']:
                x=snapshot['lines'][k]
                return dict(value=x['value'],price=snapshot['price']['close'],shares=snapshot['capital']['value'],
                            rate=(x['rate'] or {}).get('value',1),unit=x['unit'],amounts=x['amounts'],
                            periods=x['periods'],version=book['sources'][key]['version'])
        a,b=line(left),line(right)
        labels=dict(price='收盘价',shares='股本',rate='汇率',unit='币种',amounts='财报原值',periods='报告期')
        drivers=[v for field,v in labels.items() if a and b and a[field]!=b[field]]
        if not (a and b):
            status='缺资料'
        elif a['unit']!=b['unit']:
            status='口径变'
        elif a['value']!=b['value']:
            status='变化'
        elif drivers or a['version']!=b['version']:
            status='依据变'
        else:
            status='一致'
        records.append(dict(title=valuation.MULTIPLES[k][0],old=key if a else None,new=key if b else None,
                            drivers=drivers,status=status))
    return records


def wording(text):
    # No numeric rounding, dropped qualifiers or inference of semantic equivalence.
    text=re.sub(r'(?<=[一-鿿])\s+(?=[一-鿿])','',text.strip()).rstrip('。')
    return text.replace('同比上升','同比增长').replace('尚需核对','仍需核对').replace('，',',')


def evidence_id(s):
    return fingerprint([s[k] for k in ('code','title','version','term','text','locator','raw','unit','formula')])


def analysis(left,right,added,removed):
    def opinions(book):
        return {x['label']:x for s in book['sections'] for x in s['blocks'] if x['kind']=='ai'}
    def cited(book,x):
        return sorted(evidence_id(book['sources'][k]) for k in x['refs']) if x else []
    a,b=opinions(left),opinions(right)
    views=[]
    for key in dict.fromkeys([*a,*b]):
        x,y=a.get(key),b.get(key)
        changed=cited(left,x)!=cited(right,y)
        if not x or not y:
            status='新增' if y else '未列出'
        elif x['text']==y['text']:
            status='引文变动' if changed else '一致'
        elif wording(x['text'])==wording(y['text']):
            status='措辞及引文' if changed else '仅措辞'
        else:
            status='解释待核'
        views.append(dict(label=key,old=x,new=y,refsChanged=changed,status=status))
    def gaps(book):
        return {(s['title'],v) for s in book['sections'] for v in s['gaps']}
    old,new=gaps(left),gaps(right)
    issues=[dict(chapter=chapter,text=text,status=status)
            for status,group in [('新增',new-old),('新版未列',old-new),('仍缺',old&new)]
            for chapter,text in sorted(group)]
    def group(book,keys):
        result=defaultdict(list)
        for key in keys:
            s=book['sources'][key]
            if not s['formula'] or key in RATIOS.values():
                result[s['code'],s['term'],s['title']].append(key)
        return result
    # Pair only unique, same-issuer, same-period records. Ambiguous material stays separate.
    l,r=group(left,removed),group(right,added)
    revised=[]
    for pair,keys in l.items():
        if len(keys)==len(r[pair])==1:
            x,y=left['sources'][keys[0]],right['sources'][r[pair][0]]
            if x['formula'] and y['formula']:
                status='估值依据变动'
            elif x['raw']!=y['raw'] or x['unit']!=y['unit']:
                status='原值修订'
            elif x['text']==y['text']:
                status='版本或定位变动'
            elif wording(x['text'])==wording(y['text']):
                status='措辞调整'
            else:
                status='原文有变'
            revised.append(dict(old=keys[0],new=r[pair][0],status=status))
    return dict(views=views,gaps=issues,revised=revised,multiples=multiples(left,right))
