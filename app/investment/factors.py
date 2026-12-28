"""Versioned, closed set of factors for the research lab. No expression evaluator."""
from decimal import Decimal as D
from hashlib import sha256
from pathlib import Path

from desk import check
from . import samples, strategy

# Keep definitions, direction and the tie rule consistent with the strategy panel.
INPUTS = {
    'quality': ('归母净利润、营业收入 · 同币种',
                '营业收入必须为正，允许亏损。不剔除行业差异。'),
    'value': ('归母净利润、原收盘、总股数、折算汇率',
              '只用单一类别股本。港股股本不超过 65 天，跨币种取七天内可见的汇率。同币种按 1。'),
    'momentum': ('复权首尾收盘 · 2–250 个交易日',
                 '按公司行动调整，信号日为窗口末日。'),
    'volatility': ('逐日复权收盘 · 2–250 个交易日',
                   '日收益率为当日收盘除以前收再减 1，方差除以窗口天数，不年化。')
}


def catalog():
    return dict(version='1.0',items=[
        dict(strategy.FACTORS[key],key=key,inputs=inputs,limits=limits,version='1.0')
        for key,(inputs,limits) in INPUTS.items()],
        annual='只用信号日前已披露、当时已收录的完整年报，期末距信号日不超过 550 天。开启的因子缺件即停止。',
        rule='逐项与同一截面的其他公司比较。胜记 1，负记 −1，平记 0。净胜数乘以整数权重后相加，同分按证券代码升序排列。')


def source_id():
    return sha256(Path(__file__).read_bytes()).hexdigest()


def recalculate(row,weights,span):
    proof=row['proof']
    fields=proof['fields']
    profit=D(str(fields['parent']['value']))
    closes=row['closes']
    check(len(closes)==span+1 and all(c>0 for c in closes),'复权收盘窗口不完整。')
    values=samples.price_signal([dict(adjusted=c) for c in closes])
    if weights['quality']:
        sales=D(str(fields['sales']['value']))
        check(sales>0,'营业收入非正。')
        values['quality']=float(profit/sales)
    if weights['value']:
        rate=D(str(proof.get('fx',{}).get('value',1)))
        cap=D(str(row['price']))*proof['capital']['value']*rate
        check(cap>0 and cap==D(proof['marketCap']),'市值与冻结输入不符。')
        values['value']=float(profit/cap)
    check(values==row['values'],'因子与冻结原值不符，请核对计算版本。')
    return values


def compare(batch,p):
    trial={k:p[k] for k in ('quality','value')}
    base=dict(momentum=batch['weight'],volatility=100-batch['weight'])
    rows={r['code']:recalculate(r,trial,batch['span']) for r in batch['rows']}
    check(len(rows)==batch['count'] and len(rows)>=2,'每个截面至少需要两家可比公司。')
    points,order=strategy.scores(rows,trial)
    reference,baseline=strategy.scores(rows,base)
    check(baseline==batch['baseline'],'对照组与冻结排名不符。')
    wins={k:strategy.scores(rows,{k:1})[0] for k,w in {**trial,**base}.items() if w}
    return dict(id=batch['id'],trial=order,base=baseline,points=points,reference=reference,wins=wins)


def evaluate(snapshot):
    p=snapshot['plan']['settings']
    check(snapshot['catalog']==catalog(),'因子定义已变化，请保留原结果。')
    return dict(mode='factor',periods=[compare(b,p) for b in snapshot['batches']])
