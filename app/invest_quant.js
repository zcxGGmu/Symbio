'use strict'
const InvestQuant=(()=>{
 const M=typeof module!=='undefined'?require('./invest_market.js'):InvestMarket
 const {currency,pct,last}=M
 const defaults=unit=>({unit,capital:1000000,span:40,step:10,weight:65,hold:3,cap:40,cost:12,test:25,start:'',end:''})
 function rank(inputs,i,opt){
   const rows=inputs.map(({bars},id)=>{
     let mean=0,sq=0
     for(let j=i-opt.span;j<i;j++){
       const r=bars[j].close/bars[j-1].close-1
       mean+=r;sq+=r*r
     }
     // Scores end on i-1. The open of i is only used for execution.
     return {id,mom:bars[i-1].close/bars[i-1-opt.span].close-1,
       risk:Math.sqrt(Math.max(0,sq/opt.span-(mean/opt.span)**2))}
   })
   for(const x of rows)x.score=rows.reduce((n,y)=>n+opt.weight*Math.sign(x.mom-y.mom)+(100-opt.weight)*Math.sign(y.risk-x.risk),0)
   return rows.sort((a,b)=>b.score-a.score||a.id-b.id).slice(0,opt.hold).map(x=>x.id)
 }
 function run(pool,opt){
   const stocks=pool.filter(s=>currency(s.code)===opt.unit)
   if(!stocks.length)throw Error('该市场没有标的，请切换市场或导入日线。')
   if(new Set(stocks.map(s=>s.adjust)).size>1)throw Error('同一股票池请使用一致的复权口径。')
   const inputs=stocks.map(s=>({...s,bars:s.bars.filter(b=>(!opt.start||b.date>=opt.start)&&(!opt.end||b.date<=opt.end))}))
   const base=inputs[0].bars,days=base.length-opt.span-1
   if(days<5)throw Error('至少需要 '+(opt.span+6)+' 根日线，含因子预热期。请延长区间或缩短回看期。')
   for(const s of inputs){
     if(s.bars.length!==base.length||s.bars.some((b,i)=>b.date!==base[i].date||!b.volume))
       throw Error(s.code+' 存在零成交或日期未对齐。请提供同一交易日历的有效样本。')
   }
   const units=stocks.map(()=>0),ledger=[],curve=[],months=new Map()
   const cost=opt.cost/10000,begin=opt.span+1
   let cash=opt.capital,peak=cash,drawdown=0,fees=0,prev=1
   for(let i=begin;i<base.length;i++){
     const date=base[i].date
     if((i-begin)%opt.step===0){
       const selected=rank(inputs,i,opt)
       const prices=inputs.map(s=>s.bars[i].open)
       const capital=units.reduce((sum,n,j)=>sum+n*prices[j],cash)
       const target=capital*Math.min(opt.cap/100,1/selected.length)
       const orders=units.map((n,j)=>(selected.includes(j)?target:0)-n*prices[j])
       const trade=(j,amount)=>{
         if(Math.abs(amount)<1e-7)return
         const fee=Math.abs(amount)*cost
         units[j]=Math.max(0,units[j]+amount/prices[j]);cash-=amount+fee;fees+=fee
         ledger.push({date,signal:base[i-1].date,code:stocks[j].code,price:prices[j],amount,fee})
       }
       orders.forEach((a,j)=>{if(a<0)trade(j,a)})
       const total=orders.reduce((sum,a)=>sum+Math.max(a,0),0)
       const scale=total?Math.min(1,Math.max(cash,0)/((1+cost)*total)):0
       orders.forEach((a,j)=>{if(a>0)trade(j,a*scale)})
     }
     const equity=units.reduce((sum,n,j)=>sum+n*inputs[j].bars[i].close,Math.max(0,cash))
     const benchmark=inputs.reduce((n,s)=>n+s.bars[i].close/s.bars[begin].open,0)/stocks.length
     if(!Number.isFinite(equity)||equity<=0)throw Error('净值异常，请核查价格、单位与复权。')
     peak=Math.max(peak,equity)
     const dd=pct(equity,peak),nav=equity/opt.capital,month=date.slice(0,7)
     drawdown=Math.min(drawdown,dd)
     curve.push({date,nav,dd,benchmark})
     if(!months.has(month))months.set(month,{base:prev})
     months.get(month).ret=pct(nav,months.get(month).base)
     prev=nav
   }
   const end=last(curve),split=Math.floor(days*(1-opt.test/100))
   const excess=pct(end.nav,curve[split-1].nav)-pct(end.benchmark,curve[split-1].benchmark)
   const holdings=inputs.map((s,j)=>{
     const close=last(s.bars).close,amount=units[j]*close
     return {s,close,amount,units:units[j],weight:amount/opt.capital/end.nav*100}
   }).filter(x=>x.amount>1e-6).sort((a,b)=>b.weight-a.weight)
   return {opt,curve,ledger,split,drawdown,fees,excess,months,holdings,cash:Math.max(0,cash),count:stocks.length}
 }
 function state(c){
   const w=c.v.work
   if(!w.quant){
     const opt=defaults(currency(c.s.code))
     w.quant={opt,month:'',panel:'月度收益',version:0}
     compute(w.quant,c.v.pool,opt)
   }
   return w.quant
 }
 function recalculate(q,stocks){compute(q,stocks,q.opt)}
 function compute(q,pool,opt){
   q.month='';q.opt=opt;q.result=null;q.error=''
   try{q.result=run(pool,opt);q.version++}catch(e){q.error=e.message}
 }
 function settings(c,q){
   const {btn}=c,o=q.opt
   const field=(key,name,min,max)=>`<label>${name}<input required name="${key}" type="number" value="${o[key]}" min="${min}" max="${max}"></label>`
   return `<aside class="params scroll"><header><strong>策略参数</strong><i></i><small>v${q.version}</small></header>
    <form id="params"><label class="wide">股票池 · 全部已载入标的<select name="unit">${['HKD','CNY'].map(u=>`<option value="${u}" ${u===o.unit?'selected':''}>${u==='HKD'?'港股':'A 股'} · ${u}</option>`).join('')}</select></label>
    <label class="wide">初始资金<input type="number" name="capital" min="100" max="10000000000" required value="${o.capital}"></label>
    ${field('span','回看期 / 日',2,250)}${field('step','调仓间隔 / 日',1,120)}
    ${field('hold','持股上限',1,100)}${field('cap','目标上限 %',1,100)}
    ${field('cost','单边成本 bp',0,500)}${field('test','样本外 %',5,50)}
    <label class="wide">因子权重<div class="weights"></div><input type="range" name="weight" min="0" max="100" value="${o.weight}"></label>
    <label class="wide">起始日 · 含预热<input type="date" name="start" value="${o.start}"></label>
    <label class="wide">截止日<input type="date" name="end" value="${o.end}"></label></form>
    <div class="run">${btn('run','▶　运行回测','','primary')}${btn('resetQuant','重置')}</div>
    <small>更改参数后点击运行。仅保留本次结果。</small></aside>`
 }
 function chart(c,r,month=''){
   const {curve,split}=r
   const limit=Math.max(1,Math.ceil(curve.length/1200))
   const data=curve.map((d,i)=>({...d,i})).filter(d=>d.i%limit===0||d.i===curve.length-1)
   const x=i=>i/(curve.length-1)*1000
   const max=Math.max(1,...data.flatMap(d=>[d.nav,d.benchmark])),min=Math.min(1,...data.flatMap(d=>[d.nav,d.benchmark]))
   const y=n=>20+(max-n)/(max-min||1)*191
   const line=(field,color,Y=y)=>`<polyline points="${data.map(d=>x(d.i)+','+Y(d[field])).join(' ')}" stroke="${color}" stroke-width="1.8" fill="none" vector-effect="non-scaling-stroke"/>`
   const area=data.map(d=>x(d.i)+','+(240+d.dd/(r.drawdown||-1)*52)).join(' ')
   const focus=curve.map((d,i)=>d.date.startsWith(month)?i:-1).filter(i=>i>=0)
   const region=month&&focus.length?`<rect x="${x(focus[0])}" width="${Math.max(2,x(last(focus))-x(focus[0]))}" height="300" fill="var(--a)" opacity=".13"/>`:''
   return `<div class="performance"><div class="key"><span class="legend">策略净值　${c.fmt(last(curve).nav,4)}</span><span class="legend blue">等权基准　${c.fmt(last(curve).benchmark,4)}</span><i></i><small>${r.opt.unit}　·　${r.count} 只</small></div>
    <div class="timeline"><svg viewBox="0 0 1000 300" preserveAspectRatio="none"><rect x="${x(split)}" width="${1000-x(split)}" height="300" fill="var(--ref)" opacity=".06"/>${region}
    <path d="M0 ${y(1)}H1000 M0 240H1000 M${x(split)} 0V300" stroke="#646972" stroke-dasharray="4 4"/>
    ${line('benchmark','var(--ref)')}${line('nav','var(--a)')}
    <polygon fill="var(--down)" opacity=".35" points="0,240 ${area} 1000,240"/>${line('dd','var(--down)',n=>240+n/(r.drawdown||-1)*52)}</svg>
    <small class="oos" style="left:${Math.min(86,x(split)/10)}%">样本外</small><small class="ymax">${c.fmt(max,3)}</small><small class="ymin">${c.fmt(min,3)}</small><small class="ydd">回撤</small></div>
    <div class="axis">${[0,.25,.5,.75,1].map(p=>`<small>${curve[Math.round((curve.length-1)*p)].date}</small>`).join('')}</div></div>`
 }
 function heatmap(c,r,month){
   const years=[...new Set([...r.months.keys()].map(k=>k.slice(0,4)))]
   const cells=Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'))
   return `<div class="heatmap"><small>年份</small>${cells.map(k=>`<small>${k} 月</small>`).join('')}${years.map(year=>`<b>${year}</b>${cells.map(m=>{
     const key=year+'-'+m,n=r.months.get(key)?.ret
     if(n==null)return '<small>—</small>'
     return `<button data-i="month" data-v="${key}" class="${c.tone(n)} ${month===key?'outline':''}" style="--strength:${Math.min(55,8+Math.abs(n)*3)}%">${c.fmt(n,1)}%</button>`
   }).join('')}`).join('')}</div>`
 }
 function trades(c,q){
   const list=q.result.ledger.filter(t=>t.date.startsWith(q.month)).reverse()
   return `<table><thead><tr>${['信号日','成交日','标的','方向','开盘价','成交额','估算费用'].map(k=>'<th>'+k+'</th>').join('')}</tr></thead><tbody>${list.slice(0,300).map(t=>`<tr><td>${t.signal}</td><td>${t.date}</td><td>${t.code}</td><td class="${c.tone(t.amount)}">${t.amount>0?'买入':'卖出'}</td><td>${c.fmt(t.price)}</td><td>${c.fmt(Math.abs(t.amount))}</td><td>${c.fmt(t.fee)}</td></tr>`).join('')}</tbody></table>${!list.length?'<div class="empty">本期无成交</div>':list.length>300?'<small>仅列最近 300 笔，可按月份筛选。</small>':''}`
 }
 function headline(c,r){
   const end=last(r.curve)
   return `<div class="stats">${[['累计收益',c.colored(pct(end.nav,1))],['等权基准',c.colored(pct(end.benchmark,1))],['最大回撤',c.colored(r.drawdown)],['样本外超额',c.colored(r.excess,' pp')],['累计费用',c.fmt(r.fees)]].map(([k,x])=>`<div><small>${k}</small><strong>${x}</strong></div>`).join('')}</div>`
 }

 // The historical universe never comes from v.pool. A frozen cross-section is independent
 // of the fixed-pool simulator and never overwrites its positions or estimated returns.
 const label={open:'交易日',half:'半日市',closed:'休市',missing:'待核',in:'在池',out:'调出',
   trading:'交易',halted:'停牌',delisted:'退市',unknown:'待核'}
 const kinds={notice:'除权提示',terms:'当日交易参数',auction:'竞价成交',member:'成分',status:'状态',calendar:'日历',action:'公司行动',count:'应有总数',exits:'累计退市核对数',bar:'原价'}
 const marketName=m=>m==='HK'?'港股':'A 股'
 const stamp=t=>html(t?.replace('T',' ').replace('+08:00','')||'—')
 const button=(key,title,cls='')=>`<button type="button" data-sample="${html(key)}" class="${cls}">${html(title)}</button>`
 const version=id=>`<code title="${html(id)}">${html(id.slice(0,12))}</code>`
 const table=(heads,body)=>`<div class="sampleTable"><table><thead><tr>${heads.map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${body}</tbody></table></div>`
 function evidence(x){
   const earlier=x?.earlier?.length?`<details><summary>此前可见的 ${x.earlier.length} 版</summary>${x.earlier.map(evidence).join('')}</details>`:''
   return x?`<div class="sampleSource"><b>${html(kinds[x.kind])}　${html(x.date)}　${html(label[x.value]||x.value)}</b>　${html(x.source)}　v${html(x.revision)}　${version(x.version)}
     <small>发布 ${x.published==='-'?'时间未知':stamp(x.published)}　收录 ${stamp(x.seen)}　可见 ${stamp(x.visible)}</small>${earlier}</div>`:''
 }
 function calendarPanel(s){
   return table(['日期','状态','计划时段 · UTC+8','当时采用的版本'],s.calendar.slice().reverse().map(d=>
     `<tr><td>${html(d.date)}</td><td class="${d.value==='open'?'':'accent'}">${html(label[d.value])}</td>
     <td>${html(d.sessions.map(x=>x.join('–')).join(' / ')||'—')}</td><td>${d.version?evidence(d):'无记录，未按星期推断'}</td></tr>`).join(''))
 }
 function sampleDetails(r){
   const report=r.income
   return `<div class="sampleProof">${button('rows','‹　全部成分','accent')}　<strong>${html(r.code)}</strong>　${html(r.reason)}
     ${r.gaps?.length>3?'<p>'+html(r.gaps.slice(3).join(' · '))+'</p>':''}
     ${[...r.previous,r.member,...r.statuses,...r.actions].map(evidence).join('')}
     ${r.conflicts.map(x=>`<p>冲突日 ${html(x.date)}　${x.local?html(x.local.provider+' · 收盘 '+x.local.close+' · '+x.local.volume+' 股')+'　'+version(x.local.version):''}</p>${evidence(x.input)}`).join('')}
     ${r.notices.map(x=>`<p>${html(x.title)} · ${html(x.source)}　可见 ${stamp(x.evidence.visible)}　${version(x.evidence.version)}</p>`).join('')}
     ${report?`<p>最近可核利润表　${html(report.term)} · ${html(report.unit)}　营收 ${html(report.sales??'—')}　归母 ${html(report.parent??'—')}<br>披露或更新 ${stamp(report.published)}　收录 ${stamp(report.seen)}　${version(report.version)}</p>`:'<p>未引用利润表。财务数据不参与本次量价信号。</p>'}
     ${r.bars.length?table(['日期','开 / 高 / 低 / 收 · 原价','股数','累计乘数','调整收盘','来源及本机收录','版本'],r.bars.map(x=>
       `<tr><td>${html(x.date)}</td><td>${html([x.open,x.high,x.low,x.close].join(' / '))}</td><td>${html(x.volume)}</td><td>${html(x.factor??'—')}</td>
       <td class="accent">${html(x.adjusted??'—')}</td><td>${html(x.provider)}<small>${stamp(x.acquired)}</small></td><td>${version(x.version)}</td></tr>`).join('')):''}
     ${r.bars.filter(x=>x.input).map(x=>evidence(x.input)).join('')}
     ${r.bars.flatMap(x=>x.earlier||[]).map(x=>`<p>旧版原价 ${html(x.date)} · ${html(x.provider)}　开高低收 ${html([x.open,x.high,x.low,x.close].join(' / '))}　${html(x.volume)} 股　收录 ${stamp(x.acquired)}　${version(x.version)}</p>`).join('')}</div>`
 }
 function sampleRows(s){
   if(!s.rows.length)return '<p class="sampleHint">这个时点未查到成分记录。可导入带来源的历史成分和状态，再选择收录后的信号时点。</p>'
   const rate=x=>x==null?'—':(100*x).toFixed(2)+'%'
   const rank=code=>s.ranked.indexOf(code)+1
   const rows=s.rows.slice().sort((a,b)=>(rank(a.code)||Infinity)-(rank(b.code)||Infinity))
   return table(['代码 / 依据','成分生效日','状态','动量','日波动率','排名','排除原因'],rows.map(r=>
    `<tr><td>${button('stock:'+r.code,r.code+'　↗','accent')}</td><td>${html(r.member.date)}</td><td>${html(label[r.status])}</td>
    <td>${rate(r.signal?.momentum)}</td><td>${rate(r.signal?.volatility)}</td><td>${rank(r.code)||'—'}</td><td>${html(r.reason||'—')}</td></tr>`).join(''))
 }
 function sampleView(s,saved='',panel='rows'){
   const problems=[...s.issues,...s.bias]
   const body=panel==='calendar'?calendarPanel(s):panel.startsWith('stock:')?
     sampleDetails(s.rows.find(r=>r.code===panel.slice(6))):sampleRows(s)
   return `<div class="sampleHead"><div><strong>${html(s.pool)}</strong>　${marketName(s.market)} · ${stamp(s.until)}　
     ${version(s.digest)}<small>回看 ${html(s.span)} 个交易日　动量 ${html(s.weight)}%　低波 ${100-s.weight}%　${saved?'只读留档 · '+stamp(saved):'本机当时已知'}</small></div>
     <i></i><div>成分 / 应有<strong>${html(s.count)} / ${html(s.coverage?.value||'—')}</strong></div>
     <div>可计算<strong>${s.rows.filter(r=>r.signal).length}</strong></div>
     ${saved?(s.ranked.length?button('strategy','策略实验','accent')+button('match','模拟下一开盘','primary'):''):button('freeze','冻结留档','primary')}</div>
     <div class="sampleHint">${problems.length?`<b class="accent">暂停排名 · 存在幸存者偏差风险</b>　${html(problems.join('，'))}`:'成分数量与记录相符。仅对可计算的交易中标的排名。'}
       <small>来源完整性须另核，成分数量相符仍可能存在幸存者偏差。计划日历不含临时调整，缺失的公司行动可能影响信号。此截面不参与固定池回测。</small></div>
     <div class="sampleBar">${button('rows','历史成分',panel!=='calendar'?'active':'')}${button('calendar','交易日历',panel==='calendar'?'active':'')}
     <i></i><small>${panel==='calendar'?'逐日核对交易时段和来源':'点击代码查原价、因子和版本'}</small></div>${body}
     ${panel==='rows'?evidence(s.coverage):''}`
 }
 function sampleImport(year){
   return `<div class="sampleImport"><b>导入历史记录 · UTF-8 CSV</b>
     <p>成分、应有总数与退市核对数归当前样本池，其余记录由同市场各池共用。更正时填同一类型、日期和代码。仅在本机追加版本，不能回填过去的收录时间。</p>
     <details><summary>列名与取值说明</summary><p>kind,date,code,value,published,source<br>
     date 为生效日。published 可填 YYYY-MM-DD 或带秒和 +08:00 的时刻，只有日期时最早次日可见。source 填来源和文号。<br>
     member 为 in / out，status 为 trading / halted / delisted。状态持续至下一次变化。count 填信号日成分总数。严格实验另填 exits，按信号日核对该池历次成分中累计退市家数，含零并注明来源，两项代码均留空。<br>
     calendar 逐日填 open / closed / half，代码留空。action 填 split:0.5 等除权日前价格乘数，支持 cash、rights、combined、unknown 或 none。bar 填未复权的 开:高:低:收:股数。<br>
     模拟下一开盘需要两个执行日记录。terms 填 normal:参考价 或 risk:参考价（沪深主板风险警示），港元普通股填 pos:参考价:每手股数。特殊安排填 special。须在模拟申报前收录。<br>
     auction 填开盘集合竞价成交价:成交股数，发布时间填当日实际撮合时刻，须在 09:30:00 或之前收录。不使用日线代替。</p></details>
     <div class="sampleBar"><input type="file" accept=".csv,text/csv" aria-label="历史记录 CSV">
     <input aria-label="计划日历年份" name="year" type="number" min="1900" max="2100" value="${year}">
     ${button('plan','填入缺失的计划日历')}</div>
     <textarea spellcheck="false" rows="6" aria-label="历史记录">kind,date,code,value,published,source
</textarea><div class="sampleBar">${button('preview','校验与预览','active')}<small>每批最多 3000 条、320 KB。计划日历按本机收录时刻起算。</small></div>
     <div class="sampleChanges"></div></div>`
 }
 function previewChanges(p){
   return `<div class="sampleBar">新增 ${p.changes.filter(x=>!x.prior).length}　修订 ${p.changes.filter(x=>x.prior).length}　未变 ${p.unchanged}
     <i></i>${p.changes.length?button('import','确认追加版本','primary'):''}</div>`+
     table(['生效日','代码','类型','值','发布时间','来源','新版本'],p.changes.map(({item:x,revision})=>
      `<tr>${[x.date,x.code,kinds[x.kind],x.value,x.published,x.source,'v'+revision].map(v=>'<td>'+html(v)+'</td>').join('')}</tr>`).join(''))
 }

 // Order defaults come only from the frozen ranking and its unadjusted closing prices.
 function matchForm(s,opts,input){
   const hk=s.market==='HK',price=code=>String(last(s.rows.find(x=>x.code===code).bars).close)
   const orders=input?.orders||s.ranked.slice(0,Math.min(10,opts.hold||3)).map(code=>({
     code,side:'buy',qty:hk?'':code.startsWith('688')?200:100,limit:price(code)}))
   const choices=input||{capital:opts.capital||1000000,commission:hk?8:3,minimum:hk?0:5,slip:0,participation:10}
   const field=(key,title,max,step)=>`<label>${title}<input type="number" name="${key}" required min="${key==='participation'?1:0}" max="${max}" step="${step}" value="${html(choices[key])}"></label>`
   return `<div class="matchBox">
    <div class="sampleBar">${button('rows','‹　冻结信号')}<strong>开盘模拟</strong><span class="tag">${marketName(s.market)} · ${hk?'HKD':'CNY'}</span>
    <i></i>${button('matchList','本信号的模拟留档','accent')}</div>
    <div class="sampleHint">信号　${stamp(s.until)}　${version(s.digest)}<small>按冻结排名预填，限价取未复权收盘。仅填虚拟资金与持仓。模拟留档随行情库明文备份，请勿填写私人账目。事后自选参数有回看偏差。</small></div>
    <div class="matchFields">${field('capital','期初现金',1e12,'.01')}${field('commission',hk?'佣金 bp':'含规费佣金 bp',100,'.001')}
      ${field('minimum','最低佣金',10000,'.01')}${field('slip','滑点成本 bp',500,'.001')}${field('participation','竞价参与上限 %',100,1)}</div>
    <div class="matchEdit"><b>限价委托 · 每行一笔</b>
    <p>证券代码，方向（买 / 卖），股数，限价，期初可卖股数。用英文逗号分隔。同一代码的期初数量须一致，最多 50 笔。港股数量请按当日每手股数填写。</p>
    <textarea aria-label="模拟限价委托" name="orders" rows="5" spellcheck="false">${html(orders.map(x=>[x.code,x.side==='buy'?'买':'卖',x.qty,x.limit,input?.positions[x.code]||0].join(',')).join('\n'))}</textarea>
    <div class="sampleBar">${button('matchRun','模拟下一开盘','primary')}<small>先按行预留资金，竞价按价格、同价按行优先 · 整笔撮合 · 无真实订单</small></div>
    <details open><summary>执行前需要核对的资料</summary>
    <p>在「导入记录」补齐逐日日历、交易状态、执行日 terms 与 auction。按北京时间 ${hk?'09:10 申报，09:20–09:22 竞价，须按当日每手股数填写数量':'09:19 申报，09:25 竞价'}。只读截至 09:30:00 已收录的首版竞价价量，缺少记录会标明原因。滑点按成交额单列，不改变竞价价。</p>
    <p>${hk?'仅港元普通股开市前竞价。假定券商允许即日回转，卖出款未模拟交收和提现。':'仅常规有涨跌幅限制的 A 股竞价。买入股数当日不可卖。'} 特殊安排与除权日暂停撮合。成交量上限仅为模型假设，无法还原真实排队。</p></details></div></div>`
 }
 function parseOrders(field,sample){
   const positions={},orders=[]
   for(const line of field('orders').trim().split(/\r?\n/)){
     if(!line.trim())continue
     const row=line.split(/[,，]/).map(x=>x.trim()),[code,side,qty,limit,held]=row
     if(row.length!==5||!['买','卖'].includes(side)||!/^\d+$/.test(qty)||!/^\d+$/.test(held)||!limit)
       throw Error('请检查委托第 '+(orders.length+1)+' 行的五列，数量和期初股数须为整数。')
     if(Object.hasOwn(positions,code)&&positions[code]!==Number(held))throw Error('同一代码须填写相同的期初可卖股数。')
     if(!sample.ranked.includes(code)&&Number(held))throw Error('期初股数只可填入本次有效排名中的股票。')
     if(sample.ranked.includes(code))positions[code]=Number(held)
     orders.push({code,side:side==='买'?'buy':'sell',qty:Number(qty),limit})
   }
   return {sample:sample.digest,orders,positions,capital:field('capital'),minimum:field('minimum'),
     commission:field('commission'),slip:field('slip'),participation:Number(field('participation'))}
 }
 const feeNames={commission:'佣金',stamp:'印花税',transfer:'过户费',slippage:'滑点成本',settlement:'交收费',
   exchange:'交易费',sfc:'证监会征费',afrc:'会财局征费'}
 function matchLine(t){
   const r=t.rule,p=t.proof,ok=t.result==='filled'||t.result==='partial',balance=x=>html(x.cash+' / '+x.shares+' / '+x.available)
   const facts=[p.status,p.terms,p.action,p.notice,p.execution?.calendar,p.execution?.status,p.execution?.terms,p.execution?.action,p.execution?.notice,p.auction]
   const distinct=facts.filter((x,i)=>x&&facts.findIndex(v=>v?.version===x.version)===i)
   return `<details class="matchTrade"><summary><span>#${html(t.index)}　${html(t.code)}</span>
    <span>${t.side==='buy'?'买':'卖'} ${html(t.qty)} 股 · 限 ${html(t.limit)}</span>
    <b class="${ok?'down':'accent'}">${ok?(t.result==='partial'?'部分成交　':'已成交　')+html(t.price):t.result==='pending'?'待核':t.priority?'未成交':'拒单'}</b>
    <span>${ok?'净额 '+html(t.net):html(t.reason)}</span></summary>
    <div class="matchAudit"><b>${html(t.reason)}</b>　${version(t.id)}
    <p>记账顺序 #${html(t.sequence)}　同股竞价顺序 ${html(t.priority??'—')}　信号排名 ${html(t.rank||'—')}　前收 ${html(t.priorClose||'—')}　${p.closeVersion?version(p.closeVersion):''}
    　${t.at?'成交 '+stamp(t.at):t.checked?'核对 '+stamp(t.checked):'申报前检查'}</p>
    ${r?`<p>${html(r.board)} · ${html(r.edition)}　${html(r.resale)}<br>起报 ${html(r.minimum)} 股　递增 ${html(r.step)} 股　单笔上限 ${html(r.maximum)} 股　
      ${r.board==='港股 POS'?'首阶段限价':'涨跌幅'} ±${html(r.percent)}%　${html(r.low)} – ${html(r.high)}　限价最小变动 ${html(t.tick??'—')}
      <br>印花税 ${html(r.stampBp)} bp · ${r.settlementBp?'双向　交收费 '+html(r.settlementBp)+' bp':'仅卖出　过户费 '+html(r.transferBp)+' bp'}</p>`:''}
    <p>申报可用现金 ${html(t.free)}　可卖 ${html(t.sellable)} 股　预留需求 ${html(t.required??'—')}
      ${t.capacity!=null?'　竞价容量 '+html(t.capacity)+' 股，已占 '+html(t.used)+' 股':''}</p>
    ${ok?`<p>成交额 ${html(t.gross)}　成本合计 ${html(t.total)}<br>${Object.entries(t.fees).map(([k,v])=>html(feeNames[k]+' '+v)).join('　')}</p>`:''}
    <p>现金 / 持股 / 可卖　${balance(t.before)}　→　${balance(t.after)}</p>
    ${distinct.map(evidence).join('')}</div></details>`
 }
 function matchView(r,saved){
   const fills=r.orders.filter(t=>t.result==='filled').length,o=r.input
   return `<div class="matchBox"><div class="sampleBar">${button('rows','‹　冻结信号')}<strong>模拟成交与拒单</strong><i></i>
     ${button('matchEdit','调整委托')}${button('matchList','模拟留档')}${saved?'':button('matchSave','保存本次模拟','primary')}</div>
     <div class="sampleHead"><div><strong>${marketName(r.market)} · ${html(r.unit)}</strong>　${version(r.digest)}
     <small>${saved?'只读留档 · '+stamp(saved):'开盘竞价模拟 · 不涉及真实账户'}</small></div><i></i>
     <div>成交 / 委托<strong>${fills} / ${r.orders.length}</strong></div><div>成本合计<strong>${html(r.fees)}</strong></div>
     <div>期末现金<strong>${html(r.cash)}</strong></div></div>
     <div class="sampleHint">信号　${stamp(r.signal)}　→　申报　${stamp(r.submit)}　${version(r.sample)}
     <small>期初 ${html(o.capital)}　佣金 ${html(o.commission)} bp，最低 ${html(o.minimum)}　滑点 ${html(o.slip)} bp　竞价参与上限 ${html(o.participation)}%　北京时间</small></div>
     <details class="matchPath"><summary>交易日历 · ${r.calendar.length} 条记录</summary>${r.calendar.map(evidence).join('')}</details>
     ${r.orders.map(matchLine).join('')}
     <div class="sampleHint"><small>点开委托查看价格、费用与来源。现金为模拟记账余额，不表示可提现。未重建排队，参与率和佣金均为假设。</small></div></div>`
 }
 const factors=['momentum','volatility','quality','value']
 const percent=x=>x==null?'—':(Number(x)*100).toFixed(2)+'%'
 const spread=x=>x==null?'—':(Number(x)*100).toFixed(2)+' pp'
 const portfolios={base:'动量低波',trial:'实验策略'}
 function dictionary(dict,limits){
   return `<details class="stratNotes"><summary>因子字典与计算边界</summary>
    ${table(['因子','方向','计算公式','数据依据'],factors.map(k=>{
      const x=dict[k]
      return `<tr><td>${html(x.name)}</td><td>${x.direction>0?'高优先':'低优先'}</td><td>${html(x.formula)}</td><td>${html(x.source)}</td></tr>`
    }).join(''))}
    ${limits.map(x=>`<p>${html(x)}</p>`).join('')}</details>`
 }
 function strategyForm(s,catalog,opts,preset){
   const hk=s.market==='HK',o=preset||{},fees=o.fees||{}
   const base=o.base||{hold:Math.min(opts.hold||3,20),cap:opts.cap||40,step:opts.step||10}
   const trial=o.trial||base,w=trial.weights||{momentum:s.weight,volatility:100-s.weight,quality:0,value:0}
   const field=(key,name,val,max,min=0,step=1)=>`<label>${html(name)}<input name="st_${key}" type="number" min="${min}" max="${max}" step="${step}" value="${html(val)}" required></label>`
   const group=(id,x)=>`<div class="stratSpec"><b>${portfolios[id]}</b>
      ${field(id+'hold','持股数',x.hold,20,1)}${field(id+'cap','单股上限 %',x.cap,100,1)}${field(id+'step','每 N 个交易日',x.step,250,1)}</div>`
   const ids=o.samples||[s.digest],items=catalog.items
   const missing=ids.filter(id=>!items.some(x=>x.id===id))
   return `<div class="strategyDesk">
    <div class="sampleBar">${button('rows','‹　冻结信号')}<strong>策略实验</strong><span class="tag">${marketName(s.market)} · ${html(s.pool)} · 回看 ${html(s.span)} 日</span><i></i>${button('hypStart','AI 投资假设','active')}${button('strategyRun','运行对比','primary')}</div>
    <div class="sampleHint">选择同一研究池的连续开市日，每日一份冻结版本。单日只核对排名，至少两日可模拟收益，三日起划分样本内外。
     <small>最多 50 份。末日只估值和计算信号。调仓使用下一次开盘。只填虚拟本金，留档随行情库明文备份。</small></div>
    <div class="sampleBar"><b>冻结截面</b><i></i>${button('strategyAll','全选','accent')}${button('strategyOne','仅本日')}</div>
    <div class="stratDates scroll">${items.map(x=>`<label><input type="checkbox" value="${html(x.id)}" ${ids.includes(x.id)?'checked':''}>${stamp(x.signal)} ${version(x.id)}</label>`).join('')}</div>
    ${missing.length?'<div class="sampleHint accent">原选区有截面已超出最近 50 份，请重新选定区间。旧版本仍可复算。</div>':''}
    <div class="sampleBar"><b>实验权重 · 合计 100%</b><i></i>${button('strategyOriginal','复现动量低波')}${button('strategyMix','四因子等权','accent')}</div>
    <div class="stratFields">${factors.map(k=>field(k,catalog.dictionary[k].name+' %',w[k],100)).join('')}</div>
    ${dictionary(catalog.dictionary,catalog.limits)}
    <div class="sampleHint">原策略按各日冻结权重排名，动量 ${html(s.weight)}%、低波 ${100-s.weight}%。两组独立记账，使用相同的交易日和成本假设。</div>
    <div class="stratPair">${group('base',base)}${group('trial',trial)}</div>
    <div class="stratFields">
      <label>共同基准<select name="st_benchmark"><option value="equal">前日可排名池等权</option><option value="index" ${o.benchmark==='index'?'selected':''}>${hk?'恒生指数':'沪深 300'}</option></select></label>
      ${field('capital',hk?'本金 HKD':'本金 CNY',o.capital??opts.capital??1000000,1e12,.01,.01)}
      ${field('test','样本外 %',o.test??opts.test??25,99,1)}${field('seed','种子 · 无随机抽样',o.seed??0,2147483647)}
      ${field('commission',hk?'佣金 bp':'含规费佣金 bp',fees.commission??(hk?8:3),100,0,.001)}
      ${field('minimum','最低佣金',fees.minimum??(hk?0:5),10000,0,.01)}${field('slip','滑点成本 bp',fees.slip??0,500,0,.001)}
      ${field('participation','竞价参与上限 %',fees.participation??10,100,1)}
    </div></div>`
 }
 function strategyInput(root,field){
   const get=k=>field('st_'+k),num=k=>{if(!get(k))throw Error('请完整填写策略参数。');return Number(get(k))}
   const spec=k=>({hold:num(k+'hold'),cap:num(k+'cap'),step:num(k+'step')})
   const samples=[...root.querySelectorAll('.stratDates input:checked')].map(x=>x.value)
   if(!samples.length)throw Error('请至少选择一个冻结截面。')
   const weights=Object.fromEntries(factors.map(k=>[k,num(k)]))
   if(Object.values(weights).reduce((a,b)=>a+b,0)!==100)throw Error('实验策略因子权重须合计 100%。')
   return {samples,base:spec('base'),trial:{...spec('trial'),weights},benchmark:get('benchmark'),capital:get('capital'),
     test:num('test'),seed:num('seed'),fees:{commission:get('commission'),minimum:get('minimum'),slip:get('slip'),participation:num('participation')}}
 }
 function strategyChart(r){
   const pts=r.points
   if(pts.length<2)return ''
   const lines=['base','trial'].map(k=>pts.map(p=>Number(p[k].equity)/Number(r.input.capital)))
   const ref=[1]
   if(r.periods.all.benchmark!=null){
     for(const p of pts.slice(1))ref.push(last(ref)*p.reference.factor)
     lines.push(ref)
   }
   const lo=Math.min(...lines.flat()),hi=Math.max(...lines.flat())
   const X=i=>i*1000/(pts.length-1),Y=x=>12+97*((hi-x)/(hi-lo||1))
   const cut=pts.findIndex(x=>x.day===r.cut)
   return `<div class="stratChart"><div><b>收盘净值</b>　<span>动量低波</span>　<b class="accent">实验策略</b>　${lines.length===3?'<small>共同基准</small>':'<small>基准有缺口，未连线</small>'}<i></i><small>${lo.toFixed(4)} – ${hi.toFixed(4)}</small></div>
     <svg viewBox="0 0 1000 120" preserveAspectRatio="none" role="img" aria-label="两组策略与同期基准的累计净值">
     ${cut>0&&cut<pts.length-1?`<rect x="${X(cut)}" width="${1000-X(cut)}" height="120" fill="var(--ref)" opacity=".07"/>`:''}
     <path d="M0 ${Y(1)}H1000" stroke="var(--edge)" stroke-dasharray="4 4"/>
     ${lines.map((values,j)=>`<polyline points="${values.map((v,i)=>X(i)+','+Y(v)).join(' ')}" stroke="${['var(--ref)','var(--a)','var(--dim)'][j]}" stroke-width="${j===2?1.3:2}" stroke-dasharray="${j===2?'5 4':'none'}" fill="none" vector-effect="non-scaling-stroke"/>`).join('')}</svg>
     <div><small>${html(pts[0].day)}</small><i></i>${r.periods.outside?`<small>${html(r.cut)} 收盘后为样本外</small>`:''}<i></i><small>${html(last(pts).day)}</small></div></div>`
 }
 function strategyMetrics(r){
   return Object.entries(r.periods).map(([key,p])=>`<div class="sampleBar" data-period="${html(key)}"><b>${({all:'共同有效区间',inside:'样本内',outside:'样本外'})[key]}</b>
     <small>${html(p.start)} → ${html(p.end)} · ${Number(p.days)} 期</small><i></i>基准 ${percent(p.benchmark)}　实验减原策略 ${spread(p.difference)}</div>
     ${table(['版本','毛收益','净收益','超基准','最大回撤','换手','成交率','总成本'],Object.keys(portfolios).map(k=>{
       const m=p[k]
       return `<tr><td>${portfolios[k]}</td><td>${percent(m.gross)}</td><td class="accent">${percent(m.net)}</td><td>${spread(m.excess)}</td>
        <td>${percent(m.drawdown)}</td><td>${percent(m.turnover)}</td><td>${percent(m.fillRate)} · ${Number(m.filled)}/${Number(m.orders)}</td><td>${html(m.fees)}</td></tr>`
     }).join(''))}`).join('')
 }
 function strategyProof(code,x){
   const f=x.financial
   const source=(label,a,value)=>a?`<p>${label}　${html(value)}　${html(a.source)}　${version(a.version)}
       <small>生效 ${html(a.date)}　发布 ${html(a.published)}　收录 ${stamp(a.seen)}　修订 ${html(a.revision)}</small></p>`:''
   return `<details class="stratNotes"><summary>${html(code)}　前收 ${html(x.close)}　${version(x.bar)}　${html(x.issue||'')}</summary>
      <p>原始价、调整因子与回看窗口见本期冻结信号。${f?.term?'':'本行未采用财报。'}</p>
      ${f?.term?`<p>年报 ${html(f.start)} 至 ${html(f.term)}　${html(f.unit)} · ${html(f.standard)}　${version(f.version)}
        <small>披露或更新 ${html(f.published)}　收录 ${stamp(f.seen)}　修订 ${html(f.revision)}</small></p>
        <p>${Object.values(f.fields).map(a=>html(a.column)+' '+html(a.value??'缺失')).join('　')}　${f.marketCap?'市值 '+html(f.marketCap)+' '+html(f.unit):''}</p>
        ${source('业绩公告',f.release,f.release?.uid)}
        ${source('股本',f.capital,(f.capital?.value||'')+' 股'+(f.capital?.page?' · 第 '+f.capital.page+' 页':''))}
        ${source('汇率',f.fx,'HKD → '+f.unit+' · '+f.fx?.value)}`:''}</details>`
 }
 function strategyDay(step,point){
   const r=step.ranks,rank=(k,c)=>r[k].indexOf(c)+1||'—'
   const fills=Object.keys(portfolios).map(k=>{
     const plan=step[k],x=point?.[k]
     if(!plan)return ''
     const book=x?`<small>期末现金 ${html(x.cash)}　权益 ${html(x.equity)}　持股 ${html(Object.entries(x.positions).map(([c,q])=>c+' × '+q).join('，')||'空仓')}</small>`:''
     return `<div class="sampleHint"><b>${portfolios[k]}</b>　${plan.selected?'入选 '+html(plan.selected.join('、'))+'　单股目标 '+html(plan.target):'本期不调仓'}${book}
       ${(plan.plans||[]).map(x=>`<small>${html(x.code)}　原持 ${html(x.prior)} 股　申报前可用 ${html(x.free)}　${x.terms?version(x.terms.version):''}　${html(x.skip||(x.order?'委托 #'+x.order:''))}</small>`).join('')}</div>
       ${plan.match?`<div class="sampleBar">开盘撮合 ${version(plan.match.digest)}<i></i>成本 ${html(plan.match.fees)}</div>${plan.match.orders.map(matchLine).join('')}`:''}`
   }).join('')
   const ref=point?.reference
   return `<details class="stratDay"><summary><b>${stamp(step.signal)}</b>　动量低波首位 ${html(r.base[0])}　实验首位 ${html(r.trial[0]||'待核')}　${step.submit?'下次申报 '+stamp(step.submit):'末日信号'}</summary>
     <div class="sampleBar">冻结信号　${version(step.sample)}<i></i>${button('read:'+step.sample,'查看冻结原价与因子 ↗')}</div>
     ${table(['代码','动量','日波动','归母利润率','盈利收益率','原分 / 排名','实验分 / 排名'],r.base.map(c=>{
       const v=r.entries[c].values
       return `<tr><td>${html(c)}</td>${factors.map(k=>'<td>'+percent(v[k])+'</td>').join('')}<td>${html(r.basePoints[c])} / ${rank('base',c)}</td><td>${html(r.trialPoints[c]??'—')} / ${rank('trial',c)}</td></tr>`
     }).join(''))}
     ${r.base.map(c=>strategyProof(c,r.entries[c])).join('')}
     ${step.calendar?`<details class="matchPath"><summary>申报日历</summary>${step.calendar.map(evidence).join('')}</details>`:''}
     ${fills}${ref?`<div class="sampleHint">基准本期　${percent(ref.factor==null?null:ref.factor-1)}　${html(ref.issue||ref.code||ref.count+' 只等权')}
       ${(ref.points||[]).map(x=>`<small>${html(x.date)}　${html(x.close)}　${html(x.provider)}　收录 ${stamp(x.acquired)}　${version(x.version)}</small>`).join('')}</div>`:''}</details>`
 }
 function strategyView(r,saved){
   const m=r.meta,o=r.input,all=r.periods.all
   const bench=o.benchmark==='equal'?'前日可排名池等权':m.market==='HK'?'恒生指数':'沪深 300'
   const issue=r.points.find(x=>x.reference?.issue)?.reference.issue
   return `<div class="strategyDesk"><div class="sampleBar"><strong>策略对比</strong>${version(r.digest)}
     <i></i>${saved?button('paperNew','模拟开户','active'):''}${button('strategyEdit','调整参数')}${saved?button('strategyReplay','原参数复算','primary'):button('strategySave','保存版本','primary')}</div>
     <div class="sampleHead"><div><strong>${html(m.pool)} · ${marketName(m.market)}</strong>
     <small>${saved?'只读留档 · '+stamp(saved):'本机预览 · 模拟资金'}　${html(bench)}</small></div><i></i>
     <div>实验净收益<strong>${percent(all?.trial.net)}</strong></div><div>超基准<strong>${spread(all?.trial.excess)}</strong></div>
     <div>样本外超额<strong>${spread(r.periods.outside?.trial.excess)}</strong></div></div>
     ${r.error?`<div class="sampleHint"><b class="accent">共同区间已中断</b>　${html(r.error)}<small>中断期委托仅供核查，不计入两组收益。</small></div>`:''}
     ${issue?`<div class="sampleHint">基准覆盖不全 · ${html(issue)}。该区间不计算超额。</div>`:''}
     ${!r.error&&last(r.steps).ranks.issues.length?'<div class="sampleHint accent">末日因子待核 · '+html(last(r.steps).ranks.issues[0])+'</div>':''}
     ${all?strategyChart(r)+strategyMetrics(r):'<div class="sampleHint">暂无完整收益区间。请展开下方信号核对排名和数据缺口。</div>'}
     <details class="stratNotes"><summary>版本与参数　${html(m.model)}　代码 ${version(m.code)}　数据 ${version(r.data)}</summary>
       <p>因子字典 ${version(m.dictionaryVersion)}　申报模型 ${html(m.rules)}　回看 ${html(m.span)} 日　截止 ${stamp(r.through)}　样本外 ${html(o.test)}%　种子 ${html(o.seed)}</p>
       <p>本金 ${html(o.capital)} ${m.market==='CN'?'CNY':'HKD'}　佣金 ${html(o.fees.commission)} bp　最低 ${html(o.fees.minimum)}　滑点 ${html(o.fees.slip)} bp　参与率 ${html(o.fees.participation)}%</p>
       ${Object.keys(portfolios).map(k=>`<p>${portfolios[k]}　${version(r.versions[k])}　持股 ${html(o[k].hold)}　单股上限 ${html(o[k].cap)}%　每 ${html(o[k].step)} 日
        <small>${factors.map(f=>html(m.dictionary[f].name)+' '+html(r.weights[k][f])+'%').join('　')}</small></p>`).join('')}</details>
     ${dictionary(m.dictionary,r.limits)}
     <div class="sampleBar"><b>逐期信号与撮合依据</b><i></i><small>${r.steps.length} 份信号 · 展开查看排名、证据与逐笔记录</small></div>
     ${r.steps.map((s,i)=>strategyDay(s,r.points[i+1])).join('')}</div>`
 }
 const validationPeriod={all:'共同区间',inside:'样本内',outside:'样本外'}
 const verdict={met:'满足',miss:'未满足',tie:'持平',missing:'证据不足'}
 const modelName=rt=>html([rt.provider,rt.model,rt.host].filter(Boolean).join(' · ')||rt.error||'未配置')
 function hypothesisForm(input,message=''){
   const cfg=input.config
   return `<div class="hypDesk">
     <div class="sampleBar">${button('hypSettings','‹　策略参数')}<strong>AI 投资假设</strong><i></i><span class="tag">${cfg.samples.length} 份冻结截面</span></div>
     <div class="hypBody"><b>想验证什么？</b>
      <p>可使用动量、低波、质量和价值，指定权重、持股数、单股上限、调仓间隔和比较指标。未提及的参数沿用当前实验设置。</p>
      <textarea name="hypText" aria-label="投资研究假设" rows="4" maxlength="400" placeholder="例如，质量和价值各占一半，每 5 个交易日调仓，样本外净收益能否超过动量低波？同时比较最大回撤。">${html(input.hypothesis)}</textarea>
      <small>这段文字将原样发送给你确认的模型。请只写公开假设，不含账号、个人仓位、凭据或私人笔记。不会自动附带证券、原始行情或资金。</small>
      ${message?`<p class="accent">${html(message)}</p>`:''}
      <div class="sampleBar">${button('hypPreview','预览本次发送','primary')}<small>预览不调用模型 · 确认参数后才会在本机运行</small></div>
      <p>共同区间至少需要两个连续开市日，样本外至少三个。实验仅模拟下次开盘，不支持脚本、未来字段或实盘委托。</p></div>
   </div>`
 }
 function hypothesisPreview(p,review){
   const rt=p.runtime||{}
   return `<div class="hypDesk"><div class="sampleBar"><strong>${review?'验证结果复核':'假设转换'} · 发送预览</strong><i></i><b class="accent">尚未发送</b></div>
     <div class="hypBody"><b>${modelName(rt)}</b>
     <p>${review?'仅发送指标名称、比较条件、判定状态和核验方向。原假设、金额、日期、证券和策略明细留在本机。确认后会保存通过核对的复核问题。':'发送下方假设原文与因子字典。模型只能提出实验配置，不能下单或直接运行。'}</p>
     <small>服务指令</small><pre>${html(p.instructions||'—')}</pre>
     <small>实际发送正文</small><pre>${html(p.prompt)}</pre>
     <div class="sampleBar">${button(review?'strategyBack':'hypEdit',review?'返回结果':'返回修改')}<i></i>
     ${p.ticket?button(review?'hypReviewSend':'hypSend',review?'确认发送并保存复核问题':'仅本次发送，生成方案','primary'):html(rt.error||'模型不可用，可继续手动实验。')}</div></div></div>`
 }
 function hypothesisPlan(plan){
   const o=plan.config,a=plan.original,x=plan.coverage
   const benchmark=b=>b==='equal'?'前日可排名池等权':x.market==='HK'?'恒生指数':'沪深 300'
   const allocation=w=>factors.map(k=>w[k]).join(' / ')
   const row=(name,before,after)=>`<tr><td>${html(name)}</td><td>${html(before)}</td><td class="${before!==after?'accent':''}">${html(after)}</td><td>${before===after?'沿用':'调整'}</td></tr>`
   return `<div class="sampleHint">${marketName(x.market)} · ${html(x.pool)}　${stamp(x.start)} → ${stamp(x.end)}
     <small>${o.samples.length} 个截面　回看 ${html(x.span)} 日　样本外 ${html(o.test)}%　种子 ${html(o.seed)}　模型 ${modelName(plan.model)}</small>
     <small>对照为动量 ${html(x.weight)}%、低波 ${100-x.weight}%　持股 ${html(o.base.hold)}　上限 ${html(o.base.cap)}%　每 ${html(o.base.step)} 日</small>
     <small>虚拟本金 ${html(o.capital)} ${x.market==='HK'?'HKD':'CNY'}　佣金 ${html(o.fees.commission)} bp　最低 ${html(o.fees.minimum)}　滑点 ${html(o.fees.slip)} bp　参与率 ${html(o.fees.participation)}%</small></div>
     ${table(['实验参数','原设置','拟采用','变化'],
      row('动量 / 低波 / 质量 / 价值 %',allocation(a.trial.weights),allocation(o.trial.weights))+
      row('持股数',a.trial.hold,o.trial.hold)+row('单股上限 %',a.trial.cap,o.trial.cap)+
      row('调仓间隔 · 交易日',a.trial.step,o.trial.step)+row('共同基准',benchmark(a.benchmark),benchmark(o.benchmark)))}
     <div class="hypBody"><b>验证方案 · ${validationPeriod[plan.answer.period]}</b>
      ${plan.tests.map((t,i)=>`<p>${i?'对照':'主检验'}　${html(t.label)}${html(t.condition)}</p>`).join('')}
      <p>所需资料　${html(x.fields.join('、'))}</p>
      ${x.blockCount?`<b class="accent">暂不能运行 · ${Number(x.blockCount)} 处缺口</b>`:''}
      ${x.warningCount?`<p>需核对 ${Number(x.warningCount)} 项。仅展示前 10 项，实际影响取决于持仓和成交。</p>`:''}
      ${[...x.blocked,...x.warnings].map(v=>`<p class="accent">${html(v)}</p>`).join('')}
      ${x.blockCount||x.warningCount?'':'<small>预检未发现所查字段缺口。交易规则与成交仍需本机逐笔核对。</small>'}
      <details><summary>查看完整配置与冻结编号</summary><pre>${html(JSON.stringify({config:o,period:plan.answer.period,metrics:plan.answer.metrics},null,2))}</pre></details>
     </div>`
 }
 function confirmPlan(input,p){
   return `<div class="hypDesk"><div class="sampleBar"><strong>核对 AI 方案</strong>${version(p.expected)}<i></i>${button('hypSettings','重选截面')}${button('hypEdit','修改假设')}</div>
     <div class="sampleHint">${html(input.hypothesis)}<small>请核对模型理解与原意。当前尚未运行，已有数据可能存在覆盖偏差。</small></div>
     ${hypothesisPlan(p.plan)}
     ${p.token?`<div class="hypBody"><label><input type="checkbox" name="hypRemember">同时保存假设原文（可选）</label>
       <p>确认后仅在本机模拟，方案、检验与结果随行情库明文备份。默认只保留原文指纹。确认限 10 分钟一次。</p>
       ${button('hypRun','确认参数，运行并留档','primary')}</div>`:''}</div>`
 }
 function hypothesisResult(entry){
   const doc=entry.hypothesis,review=entry.review
   const amount=(x,n)=>n==null?'—':x.metric==='fees'?html(n):percent(n)
   const jump=x=>button('hypRef:'+x.id,x.id+' ↗','accent')
   const reading=ref=>{
     const x=doc.items.find(row=>row.id===ref)
     if(x.reason)return html(x.label+'证据不足。'+x.reason)
     const target=x.metric==='benchmark'?'共同基准':'动量低波'
     if(x.state==='tie')return html(x.label+'与'+target+'持平。')
     const diff=Number(x.trial)-Number(x.control)
     const direction=x.metric==='drawdown'?(diff>0?'浅':'深'):(diff>0?'高':'低')
     const cost=x.metric==='fees'
     const magnitude=Math.abs(diff)*(cost?1:100)
     const unit=cost?(doc.plan.coverage.market==='HK'?' 港元':' 元'):' 个百分点'
     return html(x.label+'比'+target+direction+' '+(magnitude<0.005?'不足 0.01':magnitude.toFixed(2))+unit+'。')
   }
   return `<div class="hypDesk"><div class="sampleBar"><strong>假设验证</strong>${version(entry.id)}<i></i>
      ${button('hypList','假设留档')}${review?'':button('hypReview','预览 AI 复核','active')}</div>
     <div class="sampleHint">${html(doc.text||'假设原文未保存')}　${version(doc.plan.question)}
      <small>${validationPeriod[doc.plan.answer.period]}　首行为主检验　策略 ${version(doc.run)}　仅为该样本内的比较，不代表统计显著或未来表现。</small></div>
     ${table(['依据','验证条件','实验','对照','结果'],doc.items.map(x=>`<tr data-hyp-ref="${html(x.id)}"><td>${jump(x)}</td><td>${html(x.label+x.condition)}</td>
      <td>${amount(x,x.trial)}</td><td>${amount(x,x.control)}</td><td class="accent">${verdict[x.state]}</td></tr>`).join(''))}
     ${doc.items.filter(x=>x.reason).map(x=>`<div class="sampleHint">${html(x.id+' · '+x.reason)}</div>`).join('')}
     ${review?`<div class="hypBody"><b>AI 复核顺序 · ${modelName(review.model)}</b>
      ${review.items.map(x=>`<p>${button('hypEvidence:'+x.ref,x.ref+' ↗','accent')} ${reading(x.ref)}<br>${html(x.check)}　${html(x.question)}</p>`).join('')}</div>`:''}
     <details class="stratNotes"><summary>核对原方案与数据缺口　${version(doc.expected)}</summary>${hypothesisPlan(doc.plan)}</details></div>`
 }
 function paperSetup(r){
   const o=r.input
   return `<div class="paperDesk"><div class="sampleBar"><strong>开立独立模拟账户</strong>${version(r.digest)}<i></i>${button('strategyBack','返回策略')}</div>
     <div class="sampleHint">${marketName(r.meta.market)} · ${html(r.meta.pool)}　首个信号 ${stamp(r.steps[0].signal)}
       <small>使用策略留档中的虚拟本金、费率和冻结信号，从空仓开始。账户与回测、个人账本及其他模拟账户各自记账。没有券商连接。</small></div>
     ${table(['策略','版本','最多持股','单股上限','调仓间隔'],['base','trial'].map(k=>`<tr><td>${portfolios[k]}</td><td>${version(r.versions[k])}</td><td>${o[k].hold} 只</td><td>${o[k].cap}%</td><td>${o[k].step} 日</td></tr>`).join(''))}
     <div class="sampleControls"><label>选择策略<select name="paperSide"><option value="trial">实验策略</option><option value="base">动量低波</option></select></label>
       <label>账户序号（1–999）<input type="number" min="1" max="999" name="paperSlot" value="1"></label>
       ${button('paperCreate','确认开立 · '+o.capital+' '+(r.meta.market==='HK'?'HKD':'CNY'),'primary')}</div>
     <p class="sampleHint">同一留档、策略和序号会重开原账户。换序号可独立验证另一组委托。所有记录随本机行情库明文备份，请勿填写私人资料。</p></div>`
 }
 function paperList(items){
   return `<div class="paperDesk"><div class="sampleBar"><strong>独立模拟账户</strong><span class="tag">仅虚拟交易</span><i></i>${button('strategyList','从策略留档开户','primary')}</div>
    <div class="sampleHistory">${items.map(x=>{
      const s=x.spec
      return button('paperRead:'+x.id,marketName(s.market)+' · '+s.pool+'　'+portfolios[s.side]+' #'+s.slot+'　策略 '+s.version.slice(0,12)+'　账户 '+x.id.slice(0,12))
    }).join('')||'还没有独立模拟账户。请先在历史样本中运行并保存策略实验，再从策略留档开户。'}</div></div>`
 }
 function paperLog(e){
   const d=e.data,op=e.command.op
   let label,detail=''
   if(op==='Submit'){
     const n=d.rows.filter(r=>r.trade.result==='queued').length
     label=(d.plan?'策略委托':'手动委托')+' · 受理 '+n+'　拒单 '+(d.rows.length-n)
     detail=d.rows.map(({trade:t})=>`<p>${version(t.id)}　${html(t.code)}　${t.side==='buy'?'买':'卖'} ${t.qty} 股 × ${html(t.limit)}　<b class="accent">${html(t.reason)}</b>
       <small>申报 ${stamp(d.submit)}　可用 ${html(t.free)}　可卖 ${t.sellable} 股　预留需求 ${html(t.required||'—')}　${t.rule?html(t.rule.board+' · '+t.rule.edition):''}</small></p>
       ${t.risk?`<small>预计单股金额 ${html(t.risk.exposure)}　前收权益 ${html(t.risk.equity)}　上限 ${t.risk.cap}%</small>`:''}
       ${[t.proof.terms,t.proof.status,t.proof.action,t.proof.notice].filter(Boolean).map(evidence).join('')}`).join('')
     if(d.plan)detail='<p>调仓计划 '+version(d.plan.digest)+'　因子 '+version(d.plan.factors)+'</p>'+detail
   }else if(op==='Match'){
     const trades=d.report?.orders||[]
     const count=result=>trades.filter(t=>t.result===result).length
     label='开盘结算 · 全成 '+count('filled')+'　部分成交 '+count('partial')+'　未成交 '+trades.filter(t=>!t.executed).length+'　费用 '+(d.report?.fees||'0.00')
     detail=trades.map((t,i)=>`<div class="sampleBar">委托 ${version(d.orders[i])}<i></i>成交 ${t.executed||0} 股　到期未成交 ${t.qty-(t.executed||0)} 股</div>${matchLine(t)}`).join('')
   }else if(op==='Cancel'){
     label='已撤单 · 已释放预留'
     detail='原委托 '+version(d.orderId)
   }else{
     label='转入下一截面 · 收盘权益 '+d.equity
     detail=stamp(d.signal)+'　'+version(d.sample)
   }
   const when=d.submit||d.signal||e.signal
   return `<details class="stratNotes"><summary>#${e.number}　${html(when.slice(0,10))}　${html(label)}</summary>
     <p>本机记录 ${stamp(e.created)}　事件 ${version(e.id)}　信号 ${stamp(e.signal)} ${version(e.command.sample)}</p>
     ${d.calendar?`<details class="matchPath"><summary>申报 ${stamp(d.submit)} · 交易日历</summary>${d.calendar.map(evidence).join('')}</details>`:''}
     ${detail}</details>`
 }
 function paperView(x,plan){
   const {spec:s,state:b}=x,closed=b.phase==='closed',hk=s.market==='HK',fees=s.fees
   const first=x.ranked[0],positions=Object.entries(b.positions)
   const logPage=offset=>button('paperPage:'+offset,offset<x.offset?'较新':'更早')
   const isDue=b.day%s.config.step===0
   const orderTable=rows=>table(['委托','证券','方向','数量','限价','预留',''],rows.map(({id,order:o,required})=>
     `<tr><td>${id?version(id):'拟提交'}</td><td>${html(o.code)}</td><td>${o.side==='buy'?'买入':'卖出'}</td><td>${o.qty}</td><td>${html(o.limit)}</td>
       <td>${id?html(o.side==='buy'?required:o.qty+' 股'):'待检查'}</td><td>${id?button('paperCancel:'+id,'撤单','accent'):''}</td></tr>`).join(''))
   return `<div class="paperDesk"><div class="sampleBar"><strong>独立模拟账户 #${s.slot}</strong>${version(x.account)}
      <span class="tag">仅模拟 · ${hk?'港股 HKD':'A 股 CNY'}</span><i></i>${button('paperRefresh','刷新')}${button('paperList','切换账户')}</div>
     <div class="sampleHead"><div><strong>${html(s.pool)} · ${portfolios[s.side]}</strong><small>策略 ${version(s.version)}　${closed?'开盘已结算':'待模拟开盘'}</small></div><i></i>
       ${closed?'':`<div>信号权益<strong>${html(x.equity)}</strong></div>`}<div>现金<strong>${html(b.cash)}</strong></div><div>预留<strong>${html(x.reserved)}</strong></div>
       <div>可用现金<strong>${html(x.free)}</strong></div><div>累计费用<strong>${html(b.fees)}</strong></div></div>
     <div class="sampleHint">信号 ${stamp(x.signal)}　${version(b.sample)}　${b.submit?'申报 '+stamp(b.submit):'下次开盘前可撤单'}
      <small>最多 ${s.config.hold} 只 · 单股上限 ${s.config.cap}% · 每 ${s.config.step} 个开市日调仓 · 竞价参与率 ${fees.participation}% · 佣金 ${html(fees.commission)} bp · 最低 ${html(fees.minimum)} · 滑点 ${html(fees.slip)} bp</small>
      <small>独立虚拟资金，手动按历史顺序推进。开盘按价格、同价按申报顺序分配容量，部分成交后余量撤销。未还原实际排队，无真实委托。</small></div>
     ${positions.length?table(['持仓','股数',closed?'当场可卖':'下一开盘可卖','信号收盘'],positions.map(([c,n])=>`<tr><td>${html(c)}</td><td>${n}</td><td>${x.sellable[c]}</td><td>${html(x.prices[c])}</td></tr>`).join('')):''}
     ${x.duplicate?'<div class="sampleHint accent">已处理过该请求，已加载最新状态，没有重复记账。</div>':''}
     ${x.history[0]?.data.rows?.some(r=>r.trade.result!=='queued')?`<div class="sampleHint accent">拒单 · ${html(x.history[0].data.rows.find(r=>r.trade.result!=='queued').trade.reason)}　详见执行日志。</div>`:''}
     ${!x.compatible?'<div class="sampleHint accent">实现版本已变，仅可查阅与撤单。</div>':closed?
       `<div class="sampleControls">${x.next.length?`<label>下一信号<select name="paperNext">${x.next.map(y=>`<option value="${html(y.id)}">${stamp(y.signal)} · ${html(y.id.slice(0,12))}</option>`).join('')}</select></label>${button('paperAdvance','推进到当日收盘','primary')}`:
       `<b>等待 ${html(b.submit.slice(0,10))} 的同池收盘截面。请先冻结留档。</b>`}</div>`:plan?
       `<div class="sampleBar"><b>策略调仓预览</b>${version(plan.digest)}<i></i>${button('paperRefresh','放弃预览')}${plan.orders.length?button('paperBatch','确认提交虚拟委托','primary'):''}</div>
       <div class="sampleHint">选中 ${html(plan.selected.join('、'))}　单股目标 ${html(plan.target)}<small>申报时按账户逐笔风控。卖出款和空出的持仓名额下期可用。</small></div>
       ${plan.orders.length?orderTable(plan.orders.map(order=>({order}))):''}
       ${plan.plans.filter(p=>p.skip).map(p=>`<p class="sampleHint">${html(p.code+' · '+p.skip)}</p>`).join('')}`:
       `<div class="sampleControls"><label>证券<select name="paperCode">${x.ranked.map(c=>`<option value="${html(c)}">${html(c)}</option>`).join('')}</select></label>
       <label>方向<select name="paperDirection"><option value="buy">买入</option><option value="sell">卖出</option></select></label>
       <label>股数<input name="paperQty" type="number" min="1" step="1" placeholder="整数股"></label>
       <label>限价<input name="paperLimit" type="number" min="0.001" step="0.001" value="${html(x.prices[first])}"></label>
       ${button('paperSubmit','提交虚拟委托','primary')}</div>`}
     ${!closed&&!plan?`<div class="sampleBar"><strong>待撮合 · ${b.pending.length}</strong><i></i>
       ${x.compatible&&!b.pending.length?(isDue?button('paperPlan','预览策略调仓','accent'):'<small>非策略调仓日</small>'):''}
       ${x.compatible?button('paperMatch',b.pending.length?'确认开盘撮合':'空单推进开盘','active'):''}</div>
       ${b.pending.length?orderTable(b.pending):''}`:''}
     <div class="sampleBar"><strong>执行日志 · ${x.count}</strong><small>点击展开来源与收支</small><i></i>
       ${x.offset?logPage(Math.max(0,x.offset-10)):''}${x.offset+10<x.count?logPage(x.offset+10):''}</div>
     ${x.history.map(paperLog).join('')||'<div class="sampleHint">账户已开立，尚无委托。</div>'}</div>`
 }
 function sampleOpen(c,initial='build',origin=null){
   const {v,pop}=c,par=c.q('#params')?.elements,work=v.work,page=v.page,stock=v.code
   const opt=work.quant?.opt||defaults('CNY')
   const num=k=>Number(par?.[k]?.value||opt[k])
   const hk=origin?origin.market==='HK':(par?.unit?.value||opt.unit)==='HKD'
   c.dialog('历史样本与交易日历　·　'+(c.zone?'练习区':'本机行情库'),`<div class="sampleDesk">
     <div class="sampleControls"><label>市场<select name="market"><option value="CN">A 股</option><option value="HK" ${hk?'selected':''}>港股</option></select></label>
     <label>样本池<input name="pool" maxlength="32" required value="${html(origin?.pool||'研究池')}"></label>
     <label>信号时点 · 北京时间，留空取当前<input type="datetime-local" name="at" step="1"></label>
     <label>回看期<input name="span" type="number" min="2" max="250" value="${num('span')}" required></label>
     <label>动量 %<input name="weight" type="number" min="0" max="100" value="${num('weight')}" required></label>
     ${button('build','查询截面','primary')}</div>
     <div class="sampleBar">${button('input','导入记录','accent')}${button('list','冻结留档列表')}${button('strategyList','策略留档')}${button('hypList','假设留档')}${button('paperList','模拟账户','accent')}<i></i><small>仅用已生效、已公开且已收录的资料 · UTC+8</small></div>
     <div role="status"></div><div class="sampleBody scroll"></div></div>`)
   const root=c.q('.sampleDesk'),get=s=>root.querySelector(s),body=get('.sampleBody'),notice=get('[role=status]')
   const field=k=>get('[name="'+k+'"]').value
   const active=()=>c.active()&&pop.open&&root.isConnected&&v.page===page&&v.work===work&&v.code===stock
   let sample,saved,expected,report,experiment,experimentSaved,busy=false
   const showSample=key=>(experiment?'<div class="sampleBar">'+button('strategyBack','‹　返回策略对比','accent')+version(experiment.digest)+'</div>':'')+
     sampleView(sample,saved,key)
   let paperAccount,paperPlan
   async function paperAction(key){
     const send=(op,data={})=>api('investPaper'+op,{scene:'invest',...data},c.zone)
     if(key==='paperList'){
       const {items}=await send('List')
       if(active())body.innerHTML=paperList(items)
       return
     }
     if(key==='paperNew'){
       body.innerHTML=paperSetup(experiment)
       return
     }
     const [op,id]=key.split(':')
     const x=paperAccount
     let response
     if(op==='paperCreate'){
       response=await send('Create',{run:experiment.digest,side:field('paperSide'),slot:Number(field('paperSlot')),confirm:true})
     }else if(op==='paperRead'||op==='paperRefresh'||op==='paperPage'){
       response=await send('Read',{account:op==='paperRead'?id:x.account,offset:op==='paperPage'?Number(id):0})
     }else{
       const scope={account:x.account,sample:x.state.sample,expected:x.head}
       if(op==='paperPlan'){
         const plan=await send('Plan',scope)
         if(active()){
           paperPlan=plan
           body.innerHTML=paperView(x,plan)
         }
         return
       }
       const commit=(name,params={})=>send(name,{...scope,...params,confirm:true})
       if(op==='paperSubmit'){
         const order={code:field('paperCode'),side:field('paperDirection'),qty:Number(field('paperQty')),limit:field('paperLimit')}
         response=await commit('Submit',{order})
       }else if(op==='paperBatch')response=await commit('Submit',{plan:paperPlan.digest})
       else if(op==='paperCancel')response=await commit('Cancel',{orderId:id})
       else if(op==='paperMatch')response=await commit('Match')
       else if(op==='paperAdvance')response=await commit('Advance',{next:field('paperNext')})
     }
     if(!active())return
     paperPlan=null
     paperAccount=response
     body.innerHTML=paperView(response)
   }
   let intent,proposal,pending,hypEntry
   const resultView=()=>(hypEntry?hypothesisResult(hypEntry):'')+strategyView(experiment,experimentSaved)
   async function hypothesisAction(key){
     const send=(suffix,data={})=>api('investHypothesis'+suffix,{scene:'invest',...data},c.zone)
     if(key==='hypStart'){
       intent={config:strategyInput(root,field),hypothesis:''}
       proposal=pending=null
       body.innerHTML=hypothesisForm(intent)
     }else if(key==='hypEdit'){
       pending=proposal=null
       body.innerHTML=hypothesisForm(intent)
     }else if(key==='hypSettings'){
       const catalog=await api('investStrategyCatalog',{scene:'invest',sample:sample.digest},c.zone)
       if(!active())return
       pending=proposal=null
       body.innerHTML=strategyForm(sample,catalog,opt,intent.config)
     }else if(key==='hypPreview'||key==='hypReview'){
       const review=key==='hypReview'
       if(!review)intent.hypothesis=field('hypText').trim()
       const data=review?{id:hypEntry.id}:intent
       const p=await send(review?'ReviewPreview':'Preview',data)
       if(!active())return
       pending=p.ticket?{...data,ticket:p.ticket,confirm:true}:null
       body.innerHTML=hypothesisPreview(p,review)
     }else if(key==='hypSend'||key==='hypReviewSend'){
       const review=key==='hypReviewSend',data=pending
       pending=null
       if(!data)throw Error('请返回重新预览。')
       notice.textContent='正在等待本次模型回复…'
       try{
         const p=await send(review?'ReviewGenerate':'Generate',data)
         if(!active())return
         if(review){
           hypEntry.review=p
           body.innerHTML=resultView()
         }else if(p.unsupported){
           body.innerHTML=hypothesisForm(intent,p.unsupported)
         }else{
           proposal=p
           body.innerHTML=confirmPlan(intent,p)
         }
       }catch(e){
         if(active())body.innerHTML=review?resultView():hypothesisForm(intent)
         throw e
       }
     }else if(key==='hypList'){
       const {items}=await send('List')
       if(!active())return
       pending=proposal=null
       body.innerHTML='<div class="sampleHistory"><p>假设留档 · 最近 50 份</p>'+items.map(x=>
         button('hypRead:'+x.id,x.asof+'　'+marketName(x.market)+' · '+x.pool+'　'+x.metric+x.goal+'　'+x.id.slice(0,12))).join('')+(items.length?'':'尚未保存假设验证。')+'</div>'
     }else if(key==='hypRun'||key.startsWith('hypRead:')){
       const draft=proposal
       proposal=null
       let entry
       if(key==='hypRun'){
         if(!draft?.token)throw Error('方案已失效，请重新预览。')
         try{
           entry=await send('Run',{token:draft.token,expected:draft.expected,remember:get('[name="hypRemember"]').checked,confirm:true})
         }catch(e){
           if(active())body.innerHTML=hypothesisForm(intent)
           throw e
         }
       }else entry=await send('Read',{id:key.slice('hypRead:'.length)})
       if(!active())return
       intent=pending=null
       hypEntry=entry;experiment=entry.report;experimentSaved=entry.saved
       body.innerHTML=resultView()
     }
   }
   function locateHypothesis(key){
     const [op,id]=key.split(':'),item=hypEntry?.hypothesis.items.find(x=>x.id===id)
     if(!item)return
     root.querySelectorAll('.hypFocus').forEach(x=>x.classList.remove('hypFocus'))
     const period=get('[data-period="'+item.period+'"]')
     let focus=get('[data-hyp-ref="'+id+'"]')
     if(op==='hypRef'&&period&&!item.reason){
       const col={net:3,benchmark:4,drawdown:5,turnover:6,fillRate:7,fees:8}[item.metric]
       period.nextElementSibling.querySelectorAll('td:nth-child('+col+')').forEach(x=>x.classList.add('hypFocus'))
       focus=period
     }
     focus.classList.add('hypFocus')
     focus.scrollIntoView({block:'center'})
   }
   function invalidate(){
     intent=proposal=pending=hypEntry=null
     sample=saved=expected=report=experiment=null
     body.innerHTML='';notice.textContent='参数已变，请重新查询或导入。'
   }
   root.oninput=e=>{
     if(e.target.name?.startsWith('paper'))return
     if(e.target.closest('.sampleControls'))invalidate()
     else if(get('.sampleChanges')){expected=null;get('.sampleChanges').innerHTML=''}
   }
   async function handle(key,file){
     if(busy||!active())return
     const scope={market:field('market'),pool:field('pool').trim()}
     const apiCall=(op,data={})=>api('investSample'+op,{scene:'invest',...data},c.zone)
     if(key.startsWith('hypRef:')||key.startsWith('hypEvidence:'))return locateHypothesis(key)
     if(key==='strategyBack'){
       pending=null
       body.innerHTML=resultView();body.scrollTop=0;notice.textContent=''
       return
     }
     if(key==='strategyAll'||key==='strategyOne'){
       root.querySelectorAll('.stratDates input').forEach(x=>x.checked=key==='strategyAll'||x.value===sample.digest)
       return
     }
     if(key==='strategyMix'||key==='strategyOriginal'){
       const weights=key==='strategyMix'?[25,25,25,25]:[sample.weight,100-sample.weight,0,0]
       factors.forEach((k,i)=>get('[name="st_'+k+'"]').value=weights[i])
       return
     }
     if(key==='input'){
       const area=get('textarea')
       if(area&&!['orders','hypText'].includes(area.name))return
       expected=null;notice.textContent=''
       body.innerHTML=sampleImport(Number((field('at')||v.db?.now||new Date().toISOString()).slice(0,4)))
       return
     }
     if(key==='rows'||key==='calendar'||key.startsWith('stock:')){
       body.innerHTML=showSample(key);body.scrollTop=0;return
     }
     if(key==='build'&&[...root.querySelectorAll('.sampleControls input')].some(x=>!x.reportValidity()))return
     busy=true;notice.textContent='正在核对本机记录…'
     const controls=root.querySelectorAll('button,input,select,textarea')
     controls.forEach(x=>x.disabled=true)
     try{
       if(key.startsWith('paper')){
         await paperAction(key)
         if(!active())return
       }else if(key.startsWith('hyp')){
         await hypothesisAction(key)
         if(!active())return
       }else if(key.startsWith('strategy')){
         const send=(op,data={})=>api('investStrategy'+op,{scene:'invest',...data},c.zone)
         if(key==='strategyList'){
           const {items}=await send('List')
           if(!active())return
           body.innerHTML='<div class="sampleHistory"><p>最近 50 份策略版本 · 只读</p>'+items.map(x=>
             button('strategyRead:'+x.id,x.asof+'　'+marketName(x.market)+' · '+x.pool+'　保存于 '+x.created.replace('T',' ')+'　'+x.id.slice(0,12))).join('')+(items.length?'':'尚未保存策略版本。')+'</div>'
         }else if(key==='strategy'||key==='strategyEdit'){
           const preset=key==='strategyEdit'?experiment.input:null
           const id=preset?last(preset.samples):sample.digest
           if(id!==sample?.digest){
             const entry=await apiCall('Read',{id})
             if(!active())return
             sample=entry.sample;saved=entry.saved
           }
           const catalog=await send('Catalog',{sample:id})
           if(!active())return
           body.innerHTML=strategyForm(sample,catalog,opt,preset)
         }else if(key==='strategyReplay'){
           const result=await send('Replay',{id:experiment.digest})
           if(active())notice.textContent=result.same?'复算一致 · '+result.digest.slice(0,16):'复算结果有变化，原留档已保留。'
           return
         }else{
           const entry=key==='strategyRun'?{report:await send('Run',{config:strategyInput(root,field)})}:
             key==='strategySave'?await send('Save',{config:experiment.input,expected:experiment.digest,confirm:true}):
             await send('Read',{id:key.slice('strategyRead:'.length)})
           if(!active())return
           hypEntry=null
           experiment=entry.report;experimentSaved=entry.saved
           body.innerHTML=strategyView(experiment,experimentSaved)
         }
       }else if(key.startsWith('match')){
         const callMatch=(suffix,data)=>api('investMatch'+suffix,{scene:'invest',...data},c.zone)
         if(key==='matchList'){
           const {items}=await callMatch('List',{sample:sample.digest})
           if(!active())return
           body.innerHTML='<div class="sampleHistory">'+button('rows','‹　冻结信号','accent')+button('match','新建模拟')+
             '<p>最近 50 份模拟留档 · 当前信号</p>'+items.map(x=>button('matchRead:'+x.id,x.saved.replace('T',' ')+'　'+x.id.slice(0,16))).join('')+(items.length?'':'尚未保存模拟记录。')+'</div>'
         }else if(key==='match'||key==='matchEdit'){
           body.innerHTML=matchForm(sample,opt,key==='matchEdit'?report.input:null)
         }else if(key==='matchRun'){
           const fresh=await callMatch('',parseOrders(field,sample))
           if(!active()||fresh.sample!==sample.digest)return
           report=fresh;body.innerHTML=matchView(report)
         }else{
           const entry=key==='matchSave'?await callMatch('Save',{...report.input,sample:sample.digest,expected:report.digest,confirm:true})
             :await callMatch('Read',{id:key.slice(10)})
           if(!active()||entry.report.sample!==sample.digest)return
           report=entry.report;body.innerHTML=matchView(report,entry.saved)
         }
       }else if(key==='build'){
         const at=field('at')
         const until=at?at+(at.length===16?':00':'')+'+08:00':''
         const next=await apiCall('',{...scope,until,span:Number(field('span')),weight:Number(field('weight'))})
         if(!active())return
         sample=next;saved='';body.innerHTML=sampleView(sample)
       }else if(key==='freeze'||key.startsWith('read:')){
         const entry=key==='freeze'?await apiCall('Freeze',{market:sample.market,pool:sample.pool,until:sample.until,
           span:sample.span,weight:sample.weight,expected:sample.digest,confirm:true}):await apiCall('Read',{id:key.slice(5)})
         if(!active())return
         if(origin&&key.startsWith('read:')){
           for(const k of ['pool','market','span','weight'])get('[name="'+k+'"]').value=entry.sample[k]
           get('[name="at"]').value=entry.sample.until.slice(0,19)
         }
         sample=entry.sample;saved=entry.saved;body.innerHTML=showSample('rows')
       }else if(key==='list'){
         const {items}=await apiCall('List')
         if(!active())return
         body.innerHTML='<div class="sampleHistory"><p>最近 50 份留档 · 只读</p>'+items.map(i=>
           button('read:'+i.id,i.day+'　'+marketName(i.market)+' · '+i.pool+'　　保存于 '+i.saved.replace('T',' ').slice(0,19)+'　'+i.id.slice(0,12))).join('')+(items.length?'':'尚未冻结样本。')+'</div>'
       }else if(key==='plan'||key==='file'){
         if(file&&file.size>320000)throw Error('文件超过 320 KB。')
         const text=file?await file.text():(await apiCall('Plan',{...scope,year:Number(field('year'))})).csv
         if(!active())return
         const area=get('textarea')
         expected=null;get('.sampleChanges').innerHTML=''
         area.value=key==='plan'&&area.value.trim().includes('\n')?area.value.trimEnd()+'\n'+text.split('\n').slice(1).join('\n'):text
       }else if(key==='preview'||key==='import'){
         const write=key==='import'
         const packet=await apiCall(write?'Import':'Preview',{...scope,csv:get('textarea').value,
           ...(write?{expected,confirm:true}:{})})
         if(!active())return
         expected=packet.digest
         if(write)body.innerHTML=`<p class="sampleHint">已在本机追加 ${packet.changes.length} 条记录。请选择不早于收录时间的信号时点，再查询截面。</p>`
         else get('.sampleChanges').innerHTML=previewChanges(packet)
       }
       notice.textContent=''
       if(key!=='preview')body.scrollTop=0
     }catch(e){if(active())notice.textContent=e.message}
     finally{busy=false;controls.forEach(x=>x.disabled=false)}
   }
   root.onclick=e=>{
     const key=e.target.closest('[data-sample]')?.dataset.sample
     if(key)return handle(key)
   }
   root.onchange=e=>{
     if(e.target.name==='paperCode')get('[name="paperLimit"]').value=paperAccount.prices[e.target.value]
     if(e.target.files?.[0])return handle('file',e.target.files[0])
   }
   return handle(initial)
 }
 function view(c){
   const q=state(c),r=q.result
   return `<main class="quant">${settings(c,q)}<section class="backtest">
   <header><strong>多因子轮动</strong><span class="tag">固定池模拟 · 可能有幸存者偏差</span><i></i>${c.v.live?c.btn('sampleOpen','历史样本','','active'):''}${r?`<small class="quantRange">${r.curve[0].date}　—　${last(r.curve).date}</small>`:''}${c.btn('rules','计算口径 ↗','','accent')}</header>
   ${q.error?`<div class="empty">${html(q.error)}</div>`:`${headline(c,r)}${chart(c,r,q.month)}
   <div class="tabs">${c.tabs('panel',['月度收益','模拟成交'],q.panel)}<i></i>${q.month?c.btn('month',q.month+'　×','','active'):''}<small>${q.panel==='月度收益'?'选择月份查看成交':r.opt.unit+'　·　含估算费用'}</small></div>
   <div class="scroll">${q.panel==='月度收益'?heatmap(c,r,q.month):trades(c,q)}</div>`}</section></main>`
 }
 function bind(c){
   const form=c.q('#params'),input=form.elements.weight,q=state(c)
   for(const [key,value] of q.fields||[])if(form.elements[key])form.elements[key].value=value
   delete q.fields
   form.oninput=()=>c.q('.weights').textContent='动量 '+input.value+'%　/　低波 '+(100-input.value)+'%'
   form.oninput()
   form.onsubmit=e=>{e.preventDefault();action(c,'run')}
 }
 function action(c,a,k){
   if(a==='paperOpen'&&c.v.live)return sampleOpen(c,'paperList')
   if(a==='sampleOpen'&&(c.v.live||c.v.empty))return sampleOpen(c)
   if(!['run','month','panel','rules','resetQuant'].includes(a))return false
   const q=state(c)
   if(a==='rules'){
     c.dialog('计算口径与限制',`<p>本页模拟使用载入时的日线版本，可能含事后修订。历史样本单独核验各时点的成分和信号，不用于本页收益计算。</p><p>按币种划分固定股票池，忽略自选隐藏状态。仅用日期完全一致且有量的日线，按输入的复权口径计算。首个信号需回看期加一条收盘记录。</p><p>以截至前一根日线的区间收益和日收益标准差分别做动量与低波排名，加权选前 N 名，等权并受单股上限约束。下一期开盘先卖后买，可用现金不足时按比例缩小买入。</p><p>单边总成本以基点估算，1 bp 为万分之一。基准按首个成交日开盘等额买入全池，持有至末日，不计费用。回撤从初始净值 1 起算。样本外超额为末段两者收益率之差，单位为百分点。</p><p>仅为历史研究，支持小数份额。未模拟整手、涨跌停、停牌成交、分红再投与逐笔税费。固定样本可能有幸存者偏差，反复调参会削弱样本外检验。</p>`)
     return true
   }
   if(a==='run'){
     const f=c.q('#params')
     if(!f.reportValidity())return true
     const opt=Object.fromEntries([...new FormData(f)].map(([k,v])=>[k,['unit','start','end'].includes(k)?v:Number(v)]))
     compute(q,c.v.pool,opt)
   }else if(a==='resetQuant')delete c.v.work.quant
   else if(a==='month'){q.month=k;q.panel='模拟成交'}
   else q.panel=k
   c.render();return true
 }
 function capture(c){
   const q=state(c),fields=Array.from(c.q('#params')?.elements||[]).filter(x=>x.name)
   return {label:[q.panel,q.month||'全期',q.opt.unit].join(' · '),panel:q.panel,month:q.month,version:q.version,
     inputs:fields.map(x=>[x.name,x.value])}
 }
 function restore(c,p){
   const q=state(c)
   if(q.version!==p.version){toast('实验参数或样本已变化，请核对当前结果。');return}
   q.month=p.month;q.panel=p.panel;q.fields=p.inputs
 }
 return {run,rank,defaults,state,view,bind,action,chart,recalculate,capture,restore,sampleOpen}
})()
if(typeof module!=='undefined')module.exports=InvestQuant
else Invest.register('量化',InvestQuant)
