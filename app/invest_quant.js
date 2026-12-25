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
 function view(c){
   const q=state(c),r=q.result
   return `<main class="quant">${settings(c,q)}<section class="backtest">
   <header><strong>多因子轮动</strong><span class="tag">${c.v.live?'不复权 · 模拟':'模拟回测'}</span><i></i>${r?`<small>${r.curve[0].date}　—　${last(r.curve).date}</small>`:''}${c.btn('rules','计算口径 ↗','','accent')}</header>
   ${q.error?`<div class="empty">${html(q.error)}</div>`:`${headline(c,r)}${chart(c,r,q.month)}
   <div class="tabs">${c.tabs('panel',['月度收益','模拟成交'],q.panel)}<i></i>${q.month?c.btn('month',q.month+'　×','','active'):''}<small>${q.panel==='月度收益'?'选择月份查看成交':r.opt.unit+'　·　含估算费用'}</small></div>
   <div class="scroll">${q.panel==='月度收益'?heatmap(c,r,q.month):trades(c,q)}</div>`}</section></main>`
 }
 function bind(c){
   const form=c.q('#params'),input=form.elements.weight
   form.oninput=()=>c.q('.weights').textContent='动量 '+input.value+'%　/　低波 '+(100-input.value)+'%'
   form.oninput()
   form.onsubmit=e=>{e.preventDefault();action(c,'run')}
 }
 function action(c,a,k){
   if(!['run','month','panel','rules','resetQuant'].includes(a))return false
   const q=state(c)
   if(a==='rules'){
     c.dialog('计算口径与限制',`<p>按币种划分固定股票池，忽略自选隐藏状态。仅用日期完全一致且有量的日线，按输入的复权口径计算。首个信号需回看期加一条收盘记录。</p><p>以前一日收盘可见的区间收益和日收益标准差分别做动量与低波排名，加权选前 N 名，等权并受单股上限约束。下一期开盘先卖后买，可用现金不足时按比例缩小买入。</p><p>单边总成本以基点估算，1 bp 为万分之一。基准按首个成交日开盘等额买入全池，持有至末日，不计费用。回撤从初始净值 1 起算。样本外超额为末段两者收益率之差，单位为百分点。</p><p>仅为历史研究，支持小数份额。未模拟整手、涨跌停、停牌成交、分红再投与逐笔税费。固定样本可能有幸存者偏差，反复调参会削弱样本外检验。</p>`)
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
 return {run,rank,defaults,state,view,bind,action,chart,recalculate}
})()
if(typeof module!=='undefined')module.exports=InvestQuant
else Invest.register('量化',InvestQuant)
