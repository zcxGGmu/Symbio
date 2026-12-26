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
 const kinds={member:'成分',status:'状态',calendar:'日历',action:'公司行动',count:'应有总数',bar:'原价'}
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
     ${saved?'':button('freeze','冻结留档','primary')}</div>
     <div class="sampleHint">${problems.length?`<b class="accent">暂停排名 · 存在幸存者偏差风险</b>　${html(problems.join('，'))}`:'成分数量与记录相符。仅对可计算的交易中标的排名。'}
       <small>来源完整性须另核，成分数量相符仍可能存在幸存者偏差。计划日历不含临时调整，缺失的公司行动可能影响信号。此截面不参与固定池回测。</small></div>
     <div class="sampleBar">${button('rows','历史成分',panel!=='calendar'?'active':'')}${button('calendar','交易日历',panel==='calendar'?'active':'')}
     <i></i><small>${panel==='calendar'?'逐日核对交易时段和来源':'点击代码查原价、因子和版本'}</small></div>${body}
     ${panel==='rows'?evidence(s.coverage):''}`
 }
 function sampleImport(year){
   return `<div class="sampleImport"><b>导入历史记录 · UTF-8 CSV</b>
     <p>成分和应有总数归当前样本池，其余记录由同市场各池共用。更正时填同一类型、日期和代码。仅在本机追加版本，不能回填过去的收录时间。</p>
     <details><summary>列名与取值说明</summary><p>kind,date,code,value,published,source<br>
     date 为生效日。published 可填 YYYY-MM-DD 或带秒和 +08:00 的时刻，只有日期时最早次日可见。source 填来源和文号。<br>
     member 为 in / out，status 为 trading / halted / delisted。状态持续至下一次变化。count 填信号日成分总数，代码留空。<br>
     calendar 逐日填 open / closed / half，代码留空。action 填 split:0.5 等除权日前价格乘数，支持 cash、rights、combined、unknown 或 none。bar 填未复权的 开:高:低:收:股数。</p></details>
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
 function sampleOpen(c){
   const {v,pop}=c,par=c.q('#params')?.elements,work=v.work,page=v.page,stock=v.code
   const opt=work.quant?.opt||defaults('CNY')
   const num=k=>Number(par?.[k]?.value||opt[k])
   const hk=(par?.unit?.value||opt.unit)==='HKD'
   c.dialog('历史样本与交易日历　·　'+(c.zone?'练习区':'本机行情库'),`<div class="sampleDesk">
     <div class="sampleControls"><label>市场<select name="market"><option value="CN">A 股</option><option value="HK" ${hk?'selected':''}>港股</option></select></label>
     <label>样本池<input name="pool" maxlength="32" required value="研究池"></label>
     <label>信号时点 · 北京时间，留空取当前<input type="datetime-local" name="at" step="1"></label>
     <label>回看期<input name="span" type="number" min="2" max="250" value="${num('span')}" required></label>
     <label>动量 %<input name="weight" type="number" min="0" max="100" value="${num('weight')}" required></label>
     ${button('build','查询截面','primary')}</div>
     <div class="sampleBar">${button('input','导入记录','accent')}${button('list','冻结留档列表')}<i></i><small>仅用已生效、已公开且已收录的资料 · UTC+8</small></div>
     <div role="status"></div><div class="sampleBody scroll"></div></div>`)
   const root=c.q('.sampleDesk'),get=s=>root.querySelector(s),body=get('.sampleBody'),notice=get('[role=status]')
   const field=k=>get('[name="'+k+'"]').value
   const active=()=>c.active()&&pop.open&&root.isConnected&&v.page===page&&v.work===work&&v.code===stock
   let sample,saved,expected,busy=false
   function invalidate(){
     sample=saved=expected=null
     body.innerHTML='';notice.textContent='参数已变，请重新查询或导入。'
   }
   root.oninput=e=>{
     if(e.target.closest('.sampleControls'))invalidate()
     else if(get('.sampleChanges')){expected=null;get('.sampleChanges').innerHTML=''}
   }
   async function handle(key,file){
     if(busy||!active())return
     const scope={market:field('market'),pool:field('pool').trim()}
     const apiCall=(op,data={})=>api('investSample'+op,{scene:'invest',...data},c.zone)
     if(key==='input'){
       if(get('textarea'))return
       expected=null;notice.textContent=''
       body.innerHTML=sampleImport(Number((field('at')||v.db?.now||new Date().toISOString()).slice(0,4)))
       return
     }
     if(key==='rows'||key==='calendar'||key.startsWith('stock:')){
       body.innerHTML=sampleView(sample,saved,key);body.scrollTop=0;return
     }
     if(key==='build'&&[...root.querySelectorAll('.sampleControls input')].some(x=>!x.reportValidity()))return
     busy=true;notice.textContent='正在核对本机记录…'
     const controls=root.querySelectorAll('button,input,select,textarea')
     controls.forEach(x=>x.disabled=true)
     try{
       if(key==='build'){
         const at=field('at')
         const until=at?at+(at.length===16?':00':'')+'+08:00':''
         const next=await apiCall('',{...scope,until,span:Number(field('span')),weight:Number(field('weight'))})
         if(!active())return
         sample=next;saved='';body.innerHTML=sampleView(sample)
       }else if(key==='freeze'||key.startsWith('read:')){
         const entry=key==='freeze'?await apiCall('Freeze',{market:sample.market,pool:sample.pool,until:sample.until,
           span:sample.span,weight:sample.weight,expected:sample.digest,confirm:true}):await apiCall('Read',{id:key.slice(5)})
         if(!active())return
         sample=entry.sample;saved=entry.saved;body.innerHTML=sampleView(sample,saved)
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
   root.onchange=e=>{if(e.target.files?.[0])return handle('file',e.target.files[0])}
   return handle('build')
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
   const form=c.q('#params'),input=form.elements.weight
   form.oninput=()=>c.q('.weights').textContent='动量 '+input.value+'%　/　低波 '+(100-input.value)+'%'
   form.oninput()
   form.onsubmit=e=>{e.preventDefault();action(c,'run')}
 }
 function action(c,a,k){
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
 return {run,rank,defaults,state,view,bind,action,chart,recalculate}
})()
if(typeof module!=='undefined')module.exports=InvestQuant
else Invest.register('量化',InvestQuant)
