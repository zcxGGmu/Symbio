'use strict'
const InvestPortfolio=(()=>{
 const M=typeof module!=='undefined'?require('./invest_market.js'):InvestMarket
 const Q=typeof module!=='undefined'?require('./invest_quant.js'):InvestQuant
 const {last,pct}=M
 const palette=['var(--a)','var(--ref)','#48b0bb','#ba8fdd','#dd8462','#789bd0','#7dba8e']
 function allocation(r){
   const nav=last(r.curve).nav*r.opt.capital
   const segments=r.holdings.slice(0,6).map((h,i)=>({name:h.s.name,weight:h.weight,color:palette[i],code:h.s.code}))
   if(r.holdings.length>6)segments.push({name:'其他持仓',color:palette[6],weight:r.holdings.slice(6).reduce((s,h)=>s+h.weight,0)})
   segments.push({name:'现金',weight:r.cash/nav*100,color:'#505868'})
   return segments
 }
 function risk(c,r){
   let acc=0
   const segments=allocation(r)
   const colors=segments.map(s=>{
     const from=acc;acc+=s.weight
     return s.color+' '+from+'% '+acc+'%'
   }).join(',')
   const max=r.holdings[0]?.weight||0
   return `<header><strong>仓位分布</strong><i></i><small>${r.opt.unit==='CNY'?'A 股':'港股'} · 单市场</small></header>
    <div class="donut" style="background:conic-gradient(${colors})"><div><strong>${c.fmt(100-last(segments).weight,1)}%</strong><small>权益仓位</small></div></div>
    <div class="weightsList">${segments.map(x=>{
      const row=`<b style="background:${x.color}"></b>${html(x.name)}<i></i>${c.fmt(x.weight)}%`
      return x.code?c.btn('select',row,x.code):`<div>${row}</div>`
    }).join('')}</div>
    <div class="limit"><small>最大单股　${c.fmt(max)}%　/　调仓目标上限　${r.opt.cap}%</small>
     <div><b style="width:${Math.min(100,max/r.opt.cap*100)}%"></b></div>
     ${max>r.opt.cap+.005?'<small class="accent">持仓随价格漂移，现已高于目标上限。</small>':''}</div>`
 }
 function review(c){
   const tasks=S.tasks.filter(t=>t.scene==='invest'&&progress(t)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
   return `<header><strong>待复查</strong><i></i>${c.btn('tasks','全部任务 ↗','','accent')}</header><div class="duelist">${tasks.map(t=>c.btn('note',`<small class="${t.due&&t.due<=S.today?'accent':''}">${html(t.due||'未定日期')}</small>${html(t.title)}`,t.id)).join('')||'<p class="dim">暂无待复查的投资任务</p>'}${c.btn('draft','＋　新建组合复盘','','accent')}</div>`
 }
 const masked=(c,n,places=2)=>c.v.work.mask?'••••••':c.fmt(n,places)
 function positions(c,r){
   return `<div class="scroll"><table><thead><tr>${['标的','模拟份额','收盘价','当日涨跌','市值','仓位',''].map(s=>'<th>'+s+'</th>').join('')}</tr></thead>
    <tbody>${r.holdings.map(({s,units,close,amount,weight})=>`<tr>
    <td>${c.btn('select',c.badge(s)+`<span>${html(s.name)}<small>${s.code}</small></span>`,s.code,'position')}</td>
    <td>${masked(c,units)}</td><td>${c.fmt(close)}</td><td>${c.colored(pct(close,s.bars.at(-2)?.close))}</td>
    <td>${masked(c,amount)}</td><td>${c.fmt(weight)}%</td><td>${c.btn('holding','研究 ↗',s.code,'accent')}</td></tr>`).join('')}</tbody></table></div>`
 }
 function view(c){
   const q=Q.state(c),r=q.result
   if(!r)return `<main class="empty"><h3>暂时没有可用的模拟组合</h3>${html(q.error)}${c.btn('page','前往量化调整参数','量化','primary')}</main>`
   const end=last(r.curve),nav=end.nav*r.opt.capital
   const stats=[['模拟总资产 · '+r.opt.unit,masked(c,nav)],['可用现金',masked(c,r.cash)],['当日收益',c.colored(pct(end.nav,r.curve.at(-2).nav))],['累计收益',c.colored(pct(end.nav,1))],['最大回撤',c.colored(r.drawdown)]]
   return `<main class="split portfolio"><section class="account"><header><strong>模拟组合</strong><span class="tag">多因子轮动 · v${q.version}</span><i></i><small>${end.date} 收盘</small>${c.btn('mask',c.v.work.mask?'显示金额':'隐藏金额','','accent')}${c.btn('page','调整策略 ↗','量化')}</header>
    <div class="stats">${stats.map(([k,n])=>`<div><small>${k}</small><strong>${n}</strong></div>`).join('')}</div>
    ${Q.chart(c,r)}<header><strong>期末持仓</strong><span class="tag">${r.holdings.length} 只</span><i></i><small>基于回测 · 小数份额 · ${r.opt.unit}</small></header>
    ${positions(c,r)}</section>
    <aside class="risk scroll">${risk(c,r)}${review(c)}</aside></main>`
 }
 function action(c,a,k){
   if(a==='mask'){c.v.work.mask=!c.v.work.mask;c.render();return true}
   if(a==='holding'){c.v.code=k;c.v.offset=0;c.go('研究');return true}
   return false
 }
 function memo(c){
   const r=Q.state(c).result
   if(!r)return {}
   const end=last(r.curve)
   return {title:'组合复盘',portfolio:true,date:end.date,question:'组合的超额收益是否稳定？集中度和调仓成本如何影响结论？',
     source:c.source()+' · 模拟组合',
     evidence:`${c.source()} · ${r.opt.unit} 模拟组合 · ${r.curve[0].date} 至 ${end.date}。回看 ${r.opt.span} 日，每 ${r.opt.step} 日调仓，动量权重 ${r.opt.weight}%，持仓上限 ${r.opt.hold} 只，目标单股上限 ${r.opt.cap}%，单边成本 ${r.opt.cost} bp。累计收益 ${c.signed(pct(end.nav,1))}，等权基准 ${c.signed(pct(end.benchmark,1))}，最大回撤 ${c.signed(r.drawdown)}，样本外超额 ${c.signed(r.excess,' 个百分点')}。仅为历史模拟，未模拟实际交易限制。`}
 }
 return {allocation,view,action,memo}
})()
if(typeof module!=='undefined')module.exports=InvestPortfolio
else Invest.register('组合',InvestPortfolio)
