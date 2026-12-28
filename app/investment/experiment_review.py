"""One-use, evidence-bound interpretation of a frozen lab result."""
import json
from time import monotonic

import desk
import engine
import invest_store as store
from . import fingerprint, hypothesis, samples, validation

KIND='experiment-diagnosis-v1'
PROMPT="""你是研究复核员。仅分析下方去标识的历史统计。找出最能限制解释的矛盾，优先核查反例、覆盖和假设敏感度。
按核查优先级排列所有依据，每条只选该条 options 中最有解释力的一项。综合所有依据选择一条后续研究路径和对应的反证问题。
只返回一个 JSON 对象，格式 {"order":[{"ref":"E1","option":0}],"route":"counter","question":0}。
order 必须用遍全部 ref 且每项一次。option、question 为从零起的整数索引，question 从 routes 中该路径的列表选取。
不复述或改写数字，不补数据，不推断因果，不作预测或交易建议。
"""
ROUTES={
    'company':['对应期间，经营现金流与利润是否同步？请回到财报原页核查。','关键披露前后，公司的回款和收入确认口径是否变化？'],
    'industry':['同一时期，上下游是否也有相同变化？请分环节核对披露时间。','将样本按行业拆开，差异是否集中在同一类企业？'],
    'counter':['哪些同期证据能推翻当前解释？请优先核查相反样本与时间错位。','排除个别时期或个别公司后，原结论是否仍有依据？']
}


def pct(n):
    return '缺少可比组' if n is None else f'{n*100:+.2f}%'


def facts(entry):
    s,r=entry['snapshot'],entry['result']
    p=s['plan']['settings']
    rows=[]

    def add(label,value,summary,options,tab='main'):
        rows.append(dict(ref='E'+str(len(rows)+1),label=label,value=value,summary=summary,options=options,tab=tab))

    if r['mode']=='event':
        moment=next(x for x in r['path'] if x['offset']==0)
        end=r['path'][-1]
        add('事件日与窗口末相对基准',f"{moment['spread']*100:+.2f} → {end['spread']*100:+.2f} 个百分点",
            '相对差距在窗口内反向。' if moment['spread']*end['spread']<0 else '同一窗口内的价格变化无法单独识别事件影响。',
            ['逐日核对同期公告，排查其他事件重叠。','改用相邻交易窗口，检查结果对终点的依赖。'])
        add('事件覆盖',f"单次披露 · {len(r['path'])} 个交易日",'单一观察对象无法代表产业链其他公司。',
            ['回查目标公司的披露，区分直接影响与关系推测。','补充同类事件，分别对照各自市场。'])
        add('前后年度经营现金流',f"变化 {r['growth']:.2f}%" if r['growth'] is not None else '资料不足',
            '年报覆盖多个经营事件，需独立核查。' if r['growth'] is not None else '缺少可比的年度变化，不能用股价替代。',
            ['先核对两期报告的期间和币种。','用后续合同及回款披露检查经营解释。'])
    else:
        n=sum(len(b['rows']) for b in s['batches'])
        m=len({row['code'] for b in s['batches'] for row in b['rows']})
        cash=r['mode']=='cash'
        add('样本覆盖',f"{m} 家 · {n} "+('个公司年度' if cash else '条截面记录'),
            '同一公司跨期重复观察，记录数不能当作独立样本数。' if n>m else '范围限于已冻结的样本。',
            ['按公司聚合，核查重复样本的影响。','分行业和市场核对集中度与退出记录。'])
        if cash:
            for title,(a,b) in zip(('探索期','留出期'),r['groups']):
                gap=None if a['rate'] is None or b['rate'] is None else a['rate']-b['rate']
                add(title+' · 原阈值达标率差',f"{a['hits']}/{a['count']} 对 {b['hits']}/{b['count']}" +
                    (f' · {gap:+.2f} 个百分点' if gap is not None else ' · 缺组'),
                    '缺少可比组，不能计算比例差。' if gap is None else '分组差异受基期现金流与样本构成影响。',
                    ['核对分母与空组，排查少量样本主导。','逐年对照增长条件与原报告可见时点。'])
        elif 'simulation' not in r:
            changed=sum(x['base']!=x['trial'] for x in r['periods'])
            add('截面排序变化',f"{changed} / {len(r['periods'])} 期",'仅比较排序，未验证持有收益或费用。',
                ['逐项重算因子及同分排序。','核实截面可见性并另行验证成交条件。'])
        else:
            stats=r['simulation']['stats']['all']
            t=stats['trial']
            add('连续回测 · 费后与基准',pct(t['net'])+' 对 '+pct(stats['benchmark']),
                '连续持仓包含整个区间，不能替代独立验证。',
                ['分年核对，查找是否依赖少数日期。','将市场基准与同池等权分开核查。'])
            add('回撤与执行',f"{pct(t['drawdown'])} · 成交 {t['filled']}/{t['orders']} 笔",
                '成交少于委托，需核对执行限制。' if t['filled']<t['orders'] else '模拟成交无法复原实际排队。',
                ['核对逐日委托、竞价量及未成交原因。','追溯最大回撤区间与当时组合构成。'])
        z=r.get('stability')
        if z:
            def metric(x):
                v=x['metric']
                return f'{v*100:+.2f} 个百分点' if cash and v is not None else pct(v)
            if 'holdout' in z:
                h=z['holdout']
                rolls=[x['validation'] for x in z['rolling'] if x['validation'] and x['validation']['metric'] is not None]
                flipped=h['metric'] is not None and any(x['metric']*h['metric']<0 for x in rolls)
                add('独立留出 · '+('达标率差' if cash else '费后收益'),metric(h),
                    '固定训练选参，未用留出结果改参。' if not entry.get('exploratory') else '同池已有留出记录，本次须按探索解释。',
                    ['对照训练与验证区间，检查方向是否延续。','预先固定参数，再准备未经查看的新样本。'],'test')
                add('滚动验证',(' / '.join(map(metric,rolls)) or '无可比窗口')+f" · 有效 {len(rolls)}/{len(z['rolling'])}",
                    '至少一轮滚动验证与独立留出方向相反。' if flipped else '各轮重新选参，区间可能相关，不宜直接泛化。',
                    ['拆开各轮的训练选择，核对切换参数后的差异。','用固定参数复查各期，区分选参变化和时间效应。'],'test')
            else:
                add('独立验证','暂缺','区间或训练样本不足。',['补充连续历史后重新划分。','核对各组有效样本与披露日期。'],'test')
            viable=[x['score'] for x in z['parameters'] if x['score']['metric'] is not None]
            if len(viable)>1:
                ordered=sorted(viable,key=lambda x:x['metric'])
                low,high=ordered[0],ordered[-1]
                add('阈值扰动' if cash else '权重扰动',metric(low)+' 至 '+metric(high),
                    '全期结果随参数改变方向。' if low['metric']*high['metric']<0 else '全区间比较包含留出段，仅用于探索。',
                    ['复查相邻参数与样本构成，排除边界效应。','核查单一分组或因子是否主导结果。'],'stress')
            if z.get('costs'):
                costs=z['costs']
                add('佣金敏感度',' → '.join(f"{x['param']} bp · "+metric(x['score']) for x in (costs[0],costs[-1])),
                    '改变佣金时按原权重重新撮合，其他费用仍保留。',
                    ['逐笔核对最低佣金及成交数量。','对照换手和费用，区分成本与信号变化。'],'stress')
    return rows


def validate(answer,rows):
    route=answer.get('route')
    q=answer.get('question')
    order=answer.get('order')
    desk.check(set(answer)=={'order','route','question'} and type(route) is str and route in ROUTES
               and type(q) is int and 0<=q<len(ROUTES[route]) and type(order) is list and len(order)==len(rows),
               '诊断须覆盖全部指标，且只能选择已有的核查问题。')
    refs={r['ref']:r for r in rows}
    findings=[]
    for choice in order:
        desk.check(type(choice) is dict and set(choice)=={'ref','option'} and type(choice['ref']) is str,
                   '诊断含未授权的内容或改写的数字。')
        row=refs.pop(choice['ref'],None)
        i=choice['option']
        desk.check(row and type(i) is int and 0<=i<len(row['options']),'引用重复、缺失或不在本轮诊断范围内。')
        findings.append(dict(row,check=row['options'][i]))
    return findings


def checked_diagnosis(row):
    doc=json.loads(row['payload'])
    desk.check(row['id']==fingerprint([KIND,doc]) and row['created']==doc.get('at')
               and row['asof']==row['created'][:10],'实验诊断记录或时间不一致。')
    samples.stamp(row['created'])
    return doc,validate(doc['answer'],doc['rows'])


def latest(db,entry,cut=None):
    row=db.execute("""SELECT id,asof,created,payload FROM notes WHERE kind=? AND json_extract(payload,'$.experiment')=?
                    AND (? IS NULL OR created<=?) ORDER BY rowid DESC LIMIT 1""",
                   (KIND,entry['id'],cut,cut)).fetchone()
    if not row:
        return None
    doc,findings=checked_diagnosis(row)
    return dict(doc,id=row['id'],findings=findings)


def prepare(db,d):
    entry=validation.load(db,d)
    rows=facts(entry)
    metrics=dict(market=entry['snapshot']['plan']['settings']['market'],mode=entry['result']['mode'],rows=rows,routes=ROUTES)
    prompt=PROMPT+json.dumps(metrics,ensure_ascii=False,sort_keys=True)
    context=hypothesis.scope(d,KIND,fingerprint([entry['id'],prompt]))
    return rows,prompt,context


def action(d):
    with store.connect() as db:
        db.execute('BEGIN')
        rows,prompt,context=prepare(db,d)
    if d['op']=='investExperimentPreview':
        return dict(engine.preview(prompt,context),prompt=prompt,rows=rows)
    desk.check(d.get('confirm') is True and isinstance(d.get('ticket'),str),'请先核对并确认诊断范围。')
    trace={}
    start=monotonic()
    raw=engine.generate(prompt,ticket=d['ticket'],context=context,trace=trace)
    elapsed=round((monotonic()-start)*1000)
    answer=hypothesis.strict_json(raw)
    validate(answer,rows)
    with store.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        desk.check(prepare(db,d)[2]==context,'实验状态已变，请重新预览。')
        now=store.clock()
        doc=dict(experiment=d['id'],rows=rows,answer=answer,question=ROUTES[answer['route']][answer['question']],
                 at=now.isoformat(),runtime=hypothesis.runtime(trace),elapsed=elapsed,prompt=fingerprint(prompt))
        uid=fingerprint([KIND,doc])
        if not db.execute('SELECT 1 FROM notes WHERE id=?',(uid,)).fetchone():
            samples.append(db,KIND,uid,str(now.date()),now,doc)
            samples.check_capacity(db)
        return latest(db,{'id':d['id']})
