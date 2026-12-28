"""Strict like-for-like industry samples. No implicit unit or currency conversion."""
import re
import statistics
from datetime import date

import desk
import invest_store as store
from . import comparisons, financial_review, industry, statements

FINANCE={'sales':'营业收入','cfo':'经营现金流','conversion':'净现比'}
OPERATIONS={'ship':'出货量','make':'产量','use':'产能利用率'}
PATTERN=re.compile(r'(20\d\d)年(?:度)?([\u4e00-\u9fffA-Za-z]{2,24}?)(出货量|产量|产能利用率)'
                   r'(?:为|达|：)?(\d{1,12}(?:\.\d{1,5})?)(万片|万台|万件|万套|片|件|台|套|%)')


def operations(t,verified,code,key,year):
    rows=[]
    stale=False
    for ref,x in t.get('sources',{}).items():
        if x['code']!=code or x.get('ocr') or x['index']:
            continue
        for sentence in re.split('[。；;！\\n]',x['text']):
            match=PATTERN.fullmatch(re.sub(r'\s+','',sentence))
            if not match:
                continue
            y,product,metric,value,unit=match.groups()
            if year!=y or metric!=OPERATIONS[key] or (unit=='%')!=(key=='use'):
                continue
            if ref not in verified:
                stale=True
                continue
            if re.search('目标|拟|预|計劃|计划|约|推测|可能|预计|估算|未达|不含',product):
                continue
            rows.append(dict(value=float(value),unit=unit,product=product,ref=ref,version=x['version'],
                             start=y+'-01-01',term=y+'-12-31',basis='年度公开披露',gap=''))
    if not rows:
        return dict(gap='原文已变化' if stale else '缺少明确的年度披露')
    if len({(r['product'],r['unit'],r['value']) for r in rows})!=1:
        return dict(gap='多项产品或数值冲突')
    return rows[0]


def financial(db,code,key,year):
    rows=[p for p in statements.history(db,code,store.clock()) if p['term'][:4]==year and p['report']=='年报']
    if len(rows)!=1:
        return dict(gap='缺少年报或同年多期')
    p=rows[0]
    fields=statements.schema(code)
    metric=financial_review.measures(p,{p['term']:p},fields).get(key)
    if not metric:
        return dict(gap='该口径无此指标')
    values=[dict(label=fields[k]['label'],column=fields[k]['column'],value=p['values'].get(k))
            for term,k in metric['refs'] if k in fields]
    return dict(value=metric['value'],formula=metric['formula'],inputs=values,version=p['version'],
                start=p['start'],term=p['term'],currency=p['unit'],basis=p['standard'],
                unit='%' if key=='conversion' else p['unit'],seen=p['seen'],issuer=p.get('issuer'),
                gap=comparisons.mismatch(p,p) or metric['reason'])


def matrix(db,t,d):
    key=d.get('metric')
    year=d.get('year')
    codes=list(dict.fromkeys(n['code'] for n in t['nodes']))
    anchor=d.get('anchor')
    desk.check(anchor in codes and isinstance(key,str) and key in {**FINANCE,**OPERATIONS}
               and type(year) is str and re.fullmatch(r'20\d\d',year)
               and int(year)<=store.clock().year,'请核对主公司、指标和年份。')
    ops=key in OPERATIONS
    valid=industry.fresh(db,t,list(t.get('sources',{}))) if ops else []
    def row(code):
        nodes=[n for n in t['nodes'] if n['code']==code]
        x=operations(t,valid,code,key,year) if ops else financial(db,code,key,year)
        if x.get('term') and date.fromisoformat(x['term'])>store.clock().date():
            x['gap']='期间尚未结束'
        return dict(x,code=code,name=nodes[0]['name'],roles=sorted(n['stage']+' · '+n['role'] for n in nodes))
    base=row(anchor)
    rows=[base]+[row(c) for c in codes if c!=anchor]
    issuers=set()
    accepted=[]
    for x in rows:
        gaps=[x['gap']] if x['gap'] else []
        if base['gap'] and x!=base:
            gaps.append('主公司缺可比原值')
        elif not base['gap'] and x.get('term'):
            if x['term']!=base['term'] or x['start']!=base['start']:
                gaps.append('期间不一致')
            if x['unit']!=base['unit'] or x.get('currency')!=base.get('currency'):
                gaps.append('单位或列报币不同')
            if x['basis']!=base['basis']:
                gaps.append('会计准则不同')
            if ops and x['product']!=base['product'] or not ops and x['roles']!=base['roles']:
                gaps.append('产品口径不同' if ops else '业务环节不同')
            if x.get('issuer') in issuers:
                gaps.append('同一发行人')
        x['gap']=' · '.join(gaps)
        if not gaps:
            if x.get('issuer'):
                issuers.add(x['issuer'])
            x['delta']=x['value']-base['value']
            accepted.append(x['value'])
    return dict(rows=rows,metric=key,year=year,anchor=anchor,operations=ops,
                count=len(accepted),median=statistics.median(accepted) if len(accepted)>1 else None)
