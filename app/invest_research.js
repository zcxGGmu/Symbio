'use strict'
const InvestResearch=(()=>{
 const M=typeof module!=='undefined'?require('./invest_market.js'):InvestMarket
 const {last,currency,pct}=M
 const money=['营收','归母净利润','经营现金流']
 function fixtures(s){
   const dates=['2024-03-21','2024-05-17','2024-08-16','2024-11-15','2025-03-20','2025-05-15','2025-08-15']
   const ratio=s.code==='00700.HK'?1:(parseInt(s.code)%33+1)/53
   const rows=dates.map((date,i)=>{
     const term=['23 Q4','24 Q1','24 Q2','24 Q3','24 Q4','25 Q1','25 Q2'][i]
     const data=[[1462,288,512],[1521,339,468],[1590,371,437],[1688,416,598],[1756,447,635],[1794,482,572],[1860,526,491]][i].map(n=>M.round(n*ratio))
     return {term:'20'+term,date,time:'17:30',unit:'CNY',data,kind:'财报',title:'20'+term+' 业绩披露与现金流量表',text:'单季口径，金额以亿元计。需结合应收、预收及营运资金附注判断利润质量。'}
   })
   const other=[
     ['2025-10-21','公司','股本变动及回购进度披露','本期披露回购进度。仍需核对注销股数与股权激励新增发行量，才能判断股本净变化。'],
     ['2025-10-09','行业','行业月度跟踪数据更新','检查行业价格和销量变化，核对样本覆盖范围与上期是否可比。'],
     ['2025-09-19','公司','投资者交流纪要发布','管理层说明经营投入方向，尚需用财报核验对现金流的影响。'],
     ['2025-09-04','公司','中期分红安排说明','核对登记日、除息日和派发日，注意比较复权口径。'],
     ['2025-07-04','公司','季度末股本结构变动','对照上季度末股本，区分新增发行与股份注销。'],
     ['2025-06-11','行业','行业经营指标跟踪','行业口径可能与公司分部收入存在差异。']
   ].map(([date,kind,title,text])=>({date,time:'18:00',kind,title,text}))
   return rows.concat(other).map(e=>({...e,source:'模拟披露 · 非真实公告',label:e.data?'财':e.kind==='行业'?'行':'讯'}))
 }
 function records({v,s}){
   const store=v.work.materials??=new Map()
   if(!store.has(s.code))store.set(s.code,v.demo?fixtures(s):s.events||[])
   return store.get(s.code)
 }
 function events(c){
   const limit=c.v.cut?M.closeAt(c.s,c.v.cut):''
   const key=x=>x.date+' '+x.time
   return records(c).map(x=>{
     if(!limit)return x
     if(!c.v.live)return key(x)<=limit.slice(0,16).replace('T',' ')?x:null
     const known=y=>y.evidence?.visible&&y.evidence.visible<=limit
     return known(x)?x:x.earlier?.findLast(known)
   }).filter(Boolean).sort((a,b)=>key(b).localeCompare(key(a)))
 }
 function release(e){
   if(!e.evidence)return e.date+' '+e.time
   return e.evidence.published?.replace('T',' ')||'发布时点未知'
 }
 function provenance(e){
   const m=e.evidence
   if(!m)return ''
   return '版本 '+m.revision+' · '+m.version.slice(0,10)+' · '+
     (m.acquired?'本机取得 '+m.acquired.slice(0,19).replace('T',' '):'旧资料，收录时间未知，回放不采用')
 }
 function revisions(e,cut){
   if(!e.evidence)return ''
   const earlier=cut?[]:e.earlier||[]
   return `<p><small>${html(provenance(e))} · UTC+8</small></p>`+
     (!earlier.length?'':`<details><summary class="accent">查看此前 ${earlier.length} 个版本</summary>${earlier.slice().reverse().map(x=>
       `<p><small>${html(provenance(x))}</small><br>${html(release(x)+' · '+x.source+' · '+x.title)}<br>${html(x.text)}</p>`).join('')}</details>`)
 }
 function financials(c){
   const reports=events(c).filter(x=>x.data).sort((a,b)=>a.term.localeCompare(b.term))
   const e=reports.find(x=>x===c.v.work.period)||last(reports.filter(x=>x.start))||last(reports)
   const all=reports.filter(x=>!!x.start===!!e.start)
   const previous=s=>Number(s.slice(0,4))-1+s.slice(4)
   const prior=e&&all.find(x=>x.term===previous(e.term)&&x.unit===e.unit&&(!x.start||x.start===previous(e.start)))
   return {all,e,prior}
 }
 function evidence({fmt},e){
   return release(e)+' UTC+8 · '+e.source+' · '+e.title+'\n'+provenance(e)+'\n'+e.text+
    (e.data&&!e.start?'\n单季 · 亿 '+e.unit+' · '+money.map((label,i)=>label+' '+fmt(e.data[i])).join('，'):'')
 }
 function memo(c){
   if(live(c)&&['管理层','同行比较','反证研究','估值分析'].includes(study(c).mode))return {}
   if(live(c)&&study(c).mode==='多期分析'){
     const z=study(c),x=selected(z),key=z.trendKey||'conversion',mode=z.single?'quarter':'metrics'
     const m=x?.[mode][key]
     if(!m||m.value==null||z.missing)return {}
     const prev=m.yoy!=null?where(z,x.prior)?.[mode][key]:null
     const refs=[...m.refs,...(prev?.refs||[])]
     const lines=refs.map(([t,k])=>{
       const doc=where(z,t),pin=doc.pins[k]
       return t+' '+z.packet.fields[k].label+' '+doc.values[k]+' '+doc.unit+' · '+doc.version.slice(0,10)+
         (pin?' · 第 '+pin.page+' 页 '+pin.digest.slice(0,12):' · 原页待核')
     })
     return {title:[x.term,m.instant?'期末':z.single?'单季':'累计',m.label].join(' '),
       question:'口径是否可比？哪些附注能核对这项变化？',source:'东方财富 F10 · 原币合并报表',
       evidence:[m.formula,...lines].join('\n')}
   }
   if(live(c)&&['财务核查','财务透视'].includes(study(c).mode)){
     const z=study(c),x=selected(z),a=z.mode==='财务核查'?
       x?.alerts.find(r=>r.key===(z.qualityKey||'conversion')):x?.alerts[z.issue]
     if(!a)return {}
     const lines=a.refs.map(([t,k])=>{
       const doc=where(z,t),pin=doc.pins[k]
       return `${t} ${z.packet.fields[k].label} ${doc.values[k]} ${doc.unit} · ${doc.version.slice(0,10)} · ${pin?doc.pdf.title+' 第 '+pin.page+' 页 '+pin.digest.slice(0,12):'原页待核'}`
     })
     return {title:x.term+' '+a.title,question:a.question,evidence:lines.join('\n'),source:'东方财富 F10 · 原币合并报表'}
   }
   const {e,prior}=financials(c)
   if(!e)return {}
   return {title:e.term+' 业绩核验',question:'利润变化是否有经营现金流支持？哪些竞争解释尚未排除？',
     evidence:evidence(c,e)+(prior?'\n同期对照\n'+evidence(c,prior):''),source:e.source,
     failure:'核对营运资金、税费支付和一次性损益，复核同口径的下一期数据。'}
 }
 const options=a=>a.map(x=>`<option>${x}</option>`).join('')
 function add(c,report){
   if(c.v.cut){toast('请先退出回放，再添加材料。');return}
   const {dialog,btn,s,v}=c
   if(v.demo){
     dialog('当前为模拟行情',`<p>请先导入自己的日线，再为相应标的添加真实材料。这样可以把模拟样本和实际记录分开。</p>${btn('import','导入日线','','primary')}`)
     return
   }
   dialog((report?'记录单季财报':'关联本地资讯')+' · '+s.code,`<form id="material">
     <label>发布时间 · UTC+8<input name="at" type="datetime-local" min="1900-01-01T00:00" max="2099-12-31T23:59" required></label>
     <label>出处<input name="source" maxlength="160" required></label>
     ${report?`<label>报告期，如 2025 Q2<input name="term" placeholder="2025 Q2" pattern="[0-9]{4} Q[1-4]" required></label><label>单位 · 亿<select name="unit">${options(['CNY','HKD','USD'])}</select></label>${money.map((k,i)=>`<label>${k}<input name="n${i}" type="number" required step="any" min="-100000000" max="100000000"></label>`).join('')}`:'<label>标题<input name="title" required maxlength="120"></label>'}
     <label>摘要或原文摘录<textarea rows="3" name="text" maxlength="1000"></textarea></label></form>
     <p>${v.live?'材料将按标的保存到本机行情库，随资料库备份。':'材料仅在当前窗口保留。'}</p><div class="up" role="alert"></div>${btn('record','添加材料','','primary')}`)
 }
 async function record(c){
   const f=c.q('#material')
   if(!f.reportValidity())return
   const data=new FormData(f),val=k=>String(data.get(k)||'').trim()
   const [date,time]=val('at').split('T'),term=val('term')
   const e={date,time,source:val('source'),text:val('text'),kind:'公司',label:'讯',title:val('title')}
   const fail=msg=>c.q('[role=alert]').textContent=msg
   if(!e.source||(!term&&!e.title)||!M.dateOK(date))return fail('请检查日期、标题和出处')
   if(term){
     if(records(c).some(x=>x.term===term))return fail('本期已录入，请先移除原记录')
     const end=new Date(Date.UTC(+term.slice(0,4),+term.at(-1)*3,0)).toISOString().slice(0,10)
     if(date<end)return fail('发布日期早于报告期结束日')
     Object.assign(e,{term,unit:val('unit'),data:money.map((_,i)=>Number(val('n'+i))),kind:'财报',label:'财',title:term+' 业绩披露'})
   }
   if(c.v.live){
     const f=c.q('#material')
     if(f.dataset.pending)return
     f.dataset.pending='yes'
     try{Object.assign(e,await api('investMaterial',{code:c.s.code,event:e},c.zone))}
     catch(err){delete f.dataset.pending;f.parentNode?.querySelector('[role=alert]')?.replaceChildren(err.message);return}
     if(!c.active()||c.s.code!==c.v.code)return
   }
   records(c).push(e);c.pop.close()
   if(term){c.v.work.period=e;c.go('研究')}else select(c,e)
 }
 function syncButton(c){
   if(!c.v.live||c.v.cut)return ''
   return c.btn('discloseSync',c.v.reading?'同步中…':'同步披露 ↻','','accent')
 }
 async function syncDisclosure(c){
   const {v,s}=c
   if(v.reading||v.cut||!v.live)return
   if(v.progress||v.reviewBusy){toast('请等待当前同步或分析完成。');return}
   v.reading=true;c.render()
   try{
     const r=await api('investDisclose',{code:s.code},c.zone)
     if(!v.live||!v.pool.includes(s))return
     s.events=r.events;s.research=r.research;s.library=r.library;v.db.daily=r.daily;v.db.agenda=null
     if(c.active())c.alerts?.poll(c)
     v.work.materials.set(s.code,s.events)
     const label=(n,k)=>n==null?k+'读取失败，保留原记录':k+' '+n
     if(c.active())toast(s.code+' · '+label(r.notices,'公告')+'　'+label(r.accounts,'财报'))
   }catch(e){if(c.active())toast(e.message)}
   finally{v.reading=false;if(c.active())c.render()}
 }
 function summaryView(c){
   const {v,quote,btn,fmt,colored,spark}=c,{e,all,prior}=financials(c)
   const opening=live(c)?`<main class="study finLegacy">${quote()}<div class="finReturn">${btn('finMode','‹　返回财务透视','财务透视','accent')} <small>累计摘要与手录单季</small></div>`:`<main class="study">${quote()}`
   const empty=`<div class="empty"><h3>暂无可用财报</h3>${syncButton(c)}<p>不会从股价或成交量推算财报。可录入单季数据，或带着现有行情新建研究任务。</p>${btn('report','＋ 录入财报','','primary')} ${btn('draft','新建研究任务')}</div>`
   if(!e)return `${opening}${empty}</main>`
   const series=all.filter(x=>x.unit===e.unit)
   const index=series.indexOf(e),start=Math.max(0,Math.min(index-3,series.length-7)),rows=series.slice(start,start+7)
   const hi=Math.max(1,...rows.flatMap(x=>x.data.slice(1))),lo=Math.min(0,...rows.flatMap(x=>x.data.slice(1)))
   const y=n=>(n-lo)/(hi-lo)*90,zero=y(0)
   const [,profit,cash]=e.data
   const growth=i=>prior&&prior.data[i]>0?pct(e.data[i],prior.data[i]):null
   const graph=rows.map(x=>btn('quarter',x.data.slice(1).map((n,i)=>`<b class="column col${i}" style="height:${Math.abs(y(n)-zero)}%;bottom:${Math.min(zero,y(n))}%"><small>${fmt(n,n%1?1:0)}</small></b>`).join('')+`<small>${x.term}</small>`,x.term,x===e?'chosen':'')).join('')
   const ratio=(a,b)=>b>0?fmt(a/b*100)+'%':'—'
   const table=[...money,'净利率','经营现金流 / 利润'].map((label,i)=>`<tr><td>${label}</td>${rows.map(x=>`<td class="${x===e?'chosen':''}">${i<3?fmt(x.data[i]):i===3?ratio(x.data[1],x.data[0]):ratio(x.data[2],x.data[1])}</td>`).join('')}</tr>`).join('')
   return `${opening}<div class="split">
    <section class="financial"><header><strong>盈利与现金流</strong><i></i><span class="legend">归母净利润</span><span class="legend blue">经营现金流</span><i></i><small>${e.start?'累计':'单季'} · 亿 ${e.unit}</small>${syncButton(c)}</header>
     <div class="barplot" style="--zero:${zero}%">${graph}</div>
     <header>财务摘要<i></i><small>${e.start?'报告期累计 · 避免跨季直接比较':'单季口径'}</small>${btn('report','＋ 录入单季')}</header>
     <div class="scroll"><table><thead><tr><th>指标</th>${rows.map(x=>`<th>${btn('quarter',x.term,x.term,x===e?'accent':'')}</th>`).join('')}</tr></thead><tbody>${table}</tbody></table></div>
    </section>
    <aside class="insight"><header><strong class="accent">✦　研究助手</strong><i></i><small>本地计算</small></header><article>
    <small>${e.start?e.start+' 至 '+e.term+' · 累计':e.term+'　/　'+e.date+'　'+e.time}</small><h2>利润增长有现金流支撑吗？</h2>
    <p>归母净利润同比　${colored(growth(1))}<br>经营现金流同比　${colored(growth(2))}</p>
    <h4>本期对照</h4><p>经营现金流 ${fmt(cash)} 亿，归母净利润 ${fmt(profit)} 亿，两者相差 ${fmt(cash-profit)} 亿 ${e.unit}。${profit>0?'现金流与利润比为 '+ratio(cash,profit)+'。':'利润非正，暂不计算比值。'}</p>
    <h4>反证与待核项</h4><p>核对回款节奏、预收变化与一次性收益。本期差额不足以判断盈利质量。${prior?'':'缺少同币种上年同期数据。'}</p>
    <h4>数据来源</h4>${revisions(e,v.cut)}<p>${html(e.source)}　${btn('disclosure','查看材料 ↗',e.term,'accent')} ${v.live&&!v.cut?btn('pdfList','财报原文 ↗','reports','accent'):''}</p>
    ${v.live&&!v.cut?btn('page','✦　AI 投研','AI 投研','primary'):btn('draft','✦　用 DSH 复核','','primary')} ${btn('tasks','研究任务')}</article></aside>
    </div></main>`
 }

 // A stock object belongs to one data zone and one database snapshot.
 const studies=new WeakMap()
 function study(c){
   if(!studies.has(c.s))studies.set(c.s,{group:'核心指标',mode:'财务透视',issue:0,range:'1年',metric:'pe'})
   return studies.get(c.s)
 }
 function selected(z){return z.packet?.periods.find(x=>x.term===z.term)||z.packet?.periods[0]}
 function where(z,t){return z.packet.periods.find(x=>x.term===t)}
 function live(c){return c.v.live&&!c.v.cut}
 function visible(c,z){return c.active()&&live(c)&&c.v.page==='研究'&&c.v.code===c.s.code&&
    c.v.pool.includes(c.s)&&study(c)===z}
 const fixed=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—'
 const amount=(v,unit='元')=>v==null?'—':unit==='元'?fixed(v/1e8,Math.abs(v)<1e6&&v!==0?4:2):fixed(v)+unit
 const change=r=>r.yoy==null?`<small title="${html(r.why)}">不可比</small>`:
   `<span class="${r.yoy>0?'up':r.yoy<0?'down':''}">${r.yoy>0?'+':''}${fixed(r.yoy,1)}${r.unit==='%'?' pp':'%'}</span>`
 function reportView(c){
   if(!live(c))return summaryView(c)
   const z=study(c),{btn}=c
   applyTarget(c,z)
   const x=selected(z)
   if(z.missing)return '<main class="empty"><h2>原报告期或版本已不可用</h2><p>'+html(z.missing)+' · 未自动切到其他报告。可返回原研究或重新选择现有资料。</p>'+btn('finCurrent','查看现有资料','','primary')+'</main>'
   if(z.mode==='披露摘要')return summaryView(c)
   const busy=z.busy?'正在处理…':'↻　同步三表'
   const menu=`<div>${c.tabs('finMode',['财务透视','多期分析','财务核查','财报对照','管理层','同行比较','反证研究','估值分析','披露摘要'],z.mode)}</div>`
   if(z.mode==='估值分析')return valPage(c,z,menu)
   const historical=z.mode==='反证研究'&&z.until&&z.until!=='current'
   const bar=historical?`<header class="finBar">${menu}<i></i>${btn('finCounterTime','退出历史回看','current','active')}</header>`:`<header class="finBar">${menu}
     ${x&&z.mode!=='管理层'?`<select aria-label="报告期" id="finTerm">${z.packet.periods.map(r=>`<option ${r===x?'selected':''} value="${r.term}">${r.term}　${html(r.report)}</option>`).join('')}</select>
     <small>${html(x.start)} 至 ${x.term}　·　亿 ${x.unit}　·　${html(x.standard)}</small>`:''}
     <i></i>${x?btn('finJoint','联合研读','','accent')+btn('finSources','原始财报 ↗'):''}${btn('finSync',busy,'','active')}</header>`
   const empty=`<div class="finStart"><div><small>01　/　财务研究</small><h2>${z.busy?'正在核对报告期与币种…':'利润有多少变成了现金？'}</h2>
      <p>同步 ${html(c.s.name)} 的三张合并报表，比较同一报告期的盈利、营运资金和现金流。可逐份收录原文，核对异常。</p>
      <p>仅向公开数据源查询当前证券。AI 复核需要另行预览确认。</p>
      ${z.busy?'':btn('finSync','同步三表','','primary')} ${btn('finMode','查看已有摘要','披露摘要')}</div></div>`
   return `<main class="finDesk">${historical?'':c.quote()}${bar}${z.error?`<div role="alert">${html(z.error)} ${btn('finReload','重读本机数据')}</div>`:''}
     ${x?z.mode==='反证研究'?counterView(c,z,x):z.mode==='同行比较'?peerView(c,z,x):z.mode==='管理层'?tracker(c,z,x):z.mode==='财务核查'?qualityView(c,z,x):z.mode==='多期分析'?periodView(c,z,x):z.mode==='财报对照'?comparison(c,z,x):`<div class="finSplit"><div class="finCore">${tiles(c,x)}<div class="finPlots">${trend(c,z,x)}${flows(c,x)}</div>${matrix(c,z,x)}</div>${radar(c,z,x)}</div>`:empty}</main>`
 }


 const multiple=n=>Number.isFinite(n)?fixed(n)+'×':'—'
 const windows={'3个月':92,'1年':365,'3年':1096}
 function distribution(points,key,spot){
   const values=points.map(p=>p.ratios[key].value).filter(Number.isFinite).sort((a,b)=>a-b)
   const n=values.length
   function at(fraction){
     if(!n)return null
     const h=(n-1)*fraction,j=Math.floor(h)
     return values[j]+(values[Math.ceil(h)]-values[j])*(h-j)
   }
   return {n,at,rank:spot==null||n<20?null:values.filter(v=>v<=spot).length/n*100}
 }
 function historyPoints(z){
   const start=Date.parse(z.val.asof)-windows[z.range]*86400000
   return z.val.points.filter(p=>Date.parse(p.date)>=start)
 }
 function valPage(c,z,menu){
   const {btn}=c,d=z.val,active=z.metric||'pe',hk=c.s.code.endsWith('.HK')
   const bar=`<header class="finBar">${menu}<i></i>
    <select id="valMode" aria-label="估值时点口径"><option value="rebuild">按披露重建</option><option value="observed" ${d?.mode==='observed'?'selected':''}>本机当时已知</option></select>
    <input type="date" aria-label="估值日" id="valDate" value="${d?.asof||''}">
    ${btn('finValToday','今天')}${hk?btn('finValMore','补历史股本'):''}${btn('finValSync',z.busy?'读取中…':hk?'↻ 股本与汇率':'↻ 同步股本','','active')}</header>`
   const notice=z.error||d?.refresh?.warnings.join(' ')
   const start=`<main class="finDesk">${c.quote()}${bar}${notice?`<div role="alert">${html(notice)} ${btn('finValRetry','重读')}</div>`:''}`
   if(!d)return start+'<div class="empty">'+(z.error?'暂时无法读取本机估值，请重试。':'正在读取估值依据…')+'</div></main>'
   const rows=historyPoints(z),spot=d.spot,line=spot.ratios[active],stats=distribution(rows,active,line.value)
   const selected=d.fields[active],warn=!z.packet?.periods.length?'请先在财务透视同步三张报表。':
     d.mode==='observed'?line.reason:!spot.capital?'请同步股本'+(hk?'与汇率。港股按批次读取月报，每次最多三份。':'。'):line.reason
   const gaps=new Map()
   rows.forEach((p,i)=>{
     const reason=p.ratios[active].reason
     if(reason)gaps.set(reason,{index:i,count:(gaps.get(reason)?.count||0)+1})
   })
   const gapInfo=Array.from(gaps,([reason,{index,count}])=>
     btn('finValPoint',html(reason)+'　'+count+' 日 ↗',index,'','查看最近一个缺失日的依据')).join('')
   const cards=Object.entries(d.fields).map(([k,field])=>{
     const r=spot.ratios[k],{rank}=distribution(rows,k,r.value)
     return btn('finValMetric',`<small>${field.title}</small><strong>${multiple(r.value)}</strong>
       <small>${r.value==null?'查看缺口':rank==null?'样本不足 20 日':'历史分位　'+fixed(rank,1)+'%'}</small>
       <span><b style="width:${rank??0}%"></b></span>`,k,k===active?'sel':'',r.reason)
   }).join('')
   const band=[.9,.75,.5,.25,.1].map(q=>`<div><small>${q===.5?'中位数':q*100+'% 分位'}</small><i></i><b>${multiple(stats.n>=20?stats.at(q):null)}</b></div>`).join('')
   const mode=d.mode==='observed'?'仅使用本机在估值日末前收录的版本':'按披露日及更新日重建 · 可能包含后补数据，不供严格回测'
   return start+`<div class="valPage scroll">
    <div class="valMeta"><b>估值日　${d.asof}</b>　${mode}<i></i>${spot.price?`未复权收盘　${fixed(spot.price.close)} ${spot.trade}　/　${spot.price.date}`:'缺少收盘价'}<em></em>
    ${btn('finValPoint','查看估值依据 ↗','spot','accent')}</div>
    ${warn?`<div class="valWarn">${html(warn)} ${btn('finMode','财务透视 ↗','财务透视','accent')}</div>`:''}
    <div class="valCards">${cards}</div>
    <div class="valChart"><section><header><strong>${selected.title}　历史区间</strong><small>${stats.n} / ${rows.length} 日有效</small>
     <i></i>${c.tabs('finValRange',Object.keys(windows),z.range)}</header>
     ${valPlot(c,rows,active,stats)}
    </section><aside><header><b>估值分布</b><i></i><small>${z.range} · 倍</small></header>
     <div>${band}</div><small>按有效观测日计算，历史分位为低于或等于当前倍数的交易日占比。${stats.n<20?'不足 20 日暂不展示分位。':''}</small></aside></div>
    ${gapInfo?`<div class="valGaps">区间缺口　${gapInfo}</div>`:''}
    <div class="valLower"><section>${peerTable(c,z)}</section><aside>
    <header><b>情景推演</b><i></i><small>试算 · ${selected.title}</small></header>
    ${line.value==null?`<p>${html(line.reason)}，暂停试算。</p>`:`<div class="valAssumptions">
      <label>${selected.label}变动 %<input id="valGrowth" type="number" step="any" min="-99" max="500" value="0"></label>
      <label>假设倍数<input id="valTarget" type="number" min="0.0001" max="1000000" step="any" placeholder="${fixed(line.value)}（原值）"></label>
      </div><div id="valScenario"></div><small>分母按假设变化，股本与汇率固定。仅为算术情景。</small>`}
    </aside></div></div></main>`
 }
 function valPlot(c,rows,key,stats){
   if(!stats.n)return `<div class="empty">当前区间没有可比数据。${rows.length?c.btn('finValPoint','查看最近一期缺口',rows.length-1,'active'):''}</div>`
   const lo=stats.at(0),hi=stats.at(1),pad=(hi-lo)*.12||1,low=lo-pad,high=hi+pad
   const x=i=>rows.length===1?400:i*800/(rows.length-1),y=n=>204*(high-n)/(high-low)
   const axis=Array.from({length:5},(_,i)=>`<small style="top:${25*i}%">${fixed(high-(high-low)*i/4,1)}</small>`).join('')
   const dates=Array.from({length:Math.min(5,rows.length)},(_,i)=>rows[Math.round(i*(rows.length-1)/Math.max(1,Math.min(5,rows.length)-1))].date)
   const ribbon=stats.n>=20?`<rect x="0" y="${y(stats.at(.75))}" width="800" height="${y(stats.at(.25))-y(stats.at(.75))}" fill="var(--ref)" opacity=".11"/>
     <path d="M0 ${y(stats.at(.5))}H800" stroke="var(--ref)" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>`:''
   let paths='',fills='',dots='',first=null
   for(let i=0;i<rows.length;i++){
     const n=rows[i].ratios[key].value
     if(n==null)continue
     const X=x(i),Y=y(n)
     if(first==null){first=i;paths+=`M${X} ${Y}`;fills+=`M${X} 204L${X} ${Y}`}
     else{paths+=`L${X} ${Y}`;fills+=`L${X} ${Y}`}
     if(rows[i+1]?.ratios[key].value==null){
       fills+=`L${X} 204Z`
       dots+=`<circle cx="${X}" cy="${Y}" r="3" fill="var(--a)"/>`
       first=null
     }
   }
   return `<div class="valPlot">${axis}<svg viewBox="0 0 800 204" preserveAspectRatio="none">
   <defs><linearGradient id="valFill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--a)" stop-opacity=".22"/><stop offset="1" stop-color="var(--a)" stop-opacity=".01"/></linearGradient></defs>
   ${ribbon}<path fill="url(#valFill)" d="${fills}"/><path stroke="var(--a)" fill="none" vector-effect="non-scaling-stroke" stroke-width="1.9" d="${paths}"/>${dots}</svg>
   <div id="valCursor"></div><input type="range" min="0" max="${rows.length-1}" value="${rows.length-1}" aria-label="估值交易日，左右键定位，回车查看依据" id="valTrack">
   <div class="valDates">${dates.map(d=>`<small>${d.slice(2)}</small>`).join('')}</div></div>
   <div class="valKey"><small class="finKey">当日倍数</small>${stats.n>=20?'<small class="finKey blue">25% – 75% 区间与中位线</small>':''}<i></i>${c.btn('finValPoint','定位并查证 ↗','track','accent')}</div>`
 }
 function peerTable(c,z){
   const {val:d}=z
   const all=[d,...d.peers],keys=Object.keys(d.fields)
   const group=d.peers.map(p=>p.spot),selected=d.spot.ratios[z.metric].value
   const summary=distribution(group,z.metric,null),median=summary.at(.5)
   const diff=median&&selected?(selected/median-1)*100:null
   const compare=diff==null?'同估值日 · 有效值中位数':
     `${d.fields[z.metric].title}　较 ${summary.n} 家中位数 ${diff>0?'+':''}${fixed(diff,1)}%`
   const rows=all.map((p,i)=>`<tr><td>${c.btn('finValPoint',html(d.pool[p.code])+' <small>'+p.code+'</small>','p'+i,i?'':'accent')}</td>
     ${keys.map(k=>`<td>${c.btn('finValPoint',multiple(p.spot.ratios[k].value),'p'+i+'|'+k,'',p.spot.ratios[k].reason)}</td>`).join('')}</tr>`).join('')
   const med=keys.map(k=>`<td>${multiple(distribution(group,k,null).at(.5))}</td>`).join('')
   return `<header><strong>可比公司</strong><small>${compare}</small><i></i>${c.btn('finValSelect','选择公司　＋','','active')}</header>
     <div class="scroll"><table><thead><tr><th>标的</th>${keys.map(k=>`<th>${c.btn('finValMetric',d.fields[k].title,k,k===z.metric?'accent':'')}</th>`).join('')}</tr></thead><tbody>${rows}
     ${d.peers.length?`<tr><td>同组中位数</td>${med}</tr>`:''}</tbody></table></div>
     <small>同估值日，按各自最近可用收盘价比较。中位数排除本股及无效值，请选择业务和会计口径相近的企业。</small>`
 }
 function bindVal(c,z){
   const d=z.val
   if(!d&&!z.error&&!z.busy){loadVal(c,z);return}
   const set=(id,handler)=>{const el=c.q('#'+id);if(el)el.onchange=handler}
   set('valDate',e=>{if(e.target.value)loadVal(c,z,{asof:e.target.value})})
   set('valMode',e=>loadVal(c,z,{mode:e.target.value}))
   if(!d)return
   const track=c.q('#valTrack'),box=c.q('#valCursor'),rows=historyPoints(z)
   if(track){
     const point=()=>{
       const index=+track.value,p=rows[index],val=p.ratios[z.metric]
       const percent=rows.length===1?50:100*index/(rows.length-1)
       box.style.left=percent+'%';box.className=percent>55?'left':''
       box.innerHTML=`<b>${p.date}　${val.value==null?html(val.reason):multiple(val.value)}</b>`
     }
     const move=e=>{
       const area=track.getBoundingClientRect()
       track.value=Math.round((rows.length-1)*Math.min(1,Math.max(0,(e.clientX-area.left)/area.width)))
       point()
     }
     track.onpointermove=move;track.oninput=point
     track.onclick=e=>{if(e.detail)move(e);valProof(c,z,'track')}
     track.onkeydown=e=>{if(e.key==='Enter')valProof(c,z,'track')}
     point()
   }
   const growth=c.q('#valGrowth'),target=c.q('#valTarget')
   if(growth&&target){
     const compute=()=>{
       const line=d.spot.ratios[z.metric],factor=(1+Number(growth.value)/100)*(target.value?Number(target.value)/line.value:1)
       c.q('#valScenario').innerHTML=growth.value&&growth.checkValidity()&&target.checkValidity()?
         `<strong>${fixed(d.spot.price.close*factor)} ${d.spot.trade}</strong>　较收盘 ${fixed((factor-1)*100,1)}%`:'请核对分母变动和假设倍数。'
     }
     growth.oninput=compute;target.oninput=compute;compute()
   }
 }

 async function loadVal(c,z,patch={},sync=false){
   if(z.busy||!visible(c,z))return
   const token={},d=z.val
   const params={scene:'invest',code:c.s.code,mode:d?.mode||'rebuild',peers:d?.peers.map(p=>p.code)||[],...patch}
   if(!('asof' in patch)&&d)params.asof=d.asof
   z.busy=token;z.error='';c.render()
   const ok=()=>visible(c,z)&&z.busy===token&&z.mode==='估值分析'
   try{
     const result=await api(sync?'investValuationSync':'investValuation',params,c.zone)
     if(!ok()||result.code!==c.s.code)return
     z.val=result
     if(result.refresh)toast(`已记录 ${result.refresh.added} 条新增或更新的估值依据。`)
   }catch(e){if(ok())z.error=e.message}
   finally{
     if(token===z.busy)z.busy=null
     if(visible(c,z))c.render()
   }
 }
 function valProof(c,z,selection){
   const [which,key=z.metric]=selection.split('|'),d=z.val
   const paper=which.startsWith('p')?[d,...d.peers][Number(which.slice(1))]:d
   const point=which==='spot'||which.startsWith('p')?paper.spot:historyPoints(z)[which==='track'?+c.q('#valTrack').value:+which]
   const {price,capital}=point,r=point.ratios[key],field=d.fields[key],fx=point.rates[r.unit]
   const trade=point.trade
   const rows=r.refs.map((id,i)=>{
     const v=paper.terms[id],doc=paper===d&&z.packet&&where(z,v.term),pin=doc?.version===id&&doc.pins[field.field]
     const dates=v.dates[key==='pb'?1:key==='pcf'?2:0]
     const release=r.releases?.[i]
     const pub=dates?'公告 '+dates[0]+' · 更新 '+dates[1]:release?'公告 '+release.published:'无可信公告日'
     return `<div class="finRef"><small>${r.refs.length===3?['本期累计','＋ 上年年度','− 上年同期'][i]:field.label}　${v.term}</small>
       <b>${html(String(v.values[field.field]??'无原值'))} ${v.unit}</b><small>${html(v.standard)} · ${v.start} 至 ${v.term}</small>
       <small>东方财富 F10　${html(v.columns[field.field])}<br>${pub}<br>v${v.revision}　${id.slice(0,12)} · 本机 ${v.seen.slice(0,10)}</small>
       ${pin?c.btn('finPage',`第 ${pin.page} 页 ↗`,v.term+'|'+field.field,'accent'):
         release?`<a href="${html(release.url)}" target="_blank" rel="noopener noreferrer">业绩公告 ↗</a>`:'<small>结构化来源 · 原页待核</small>'}</div>`
   }).join('')
   const evidence=capital?`<p>股本　${capital.value.toLocaleString('en-US')} 股　·　${html(capital.reason)}<br><small>${capital.source}　${capital.date} 生效　${capital.published} 披露　·　取得 ${capital.seen.slice(0,10)}　v${capital.revision}</small>
     ${capital.document?c.btn('finValMonthly','月报第 '+capital.page+' 页 ↗','','accent'):''}</p>`:'<p>缺少已披露股本</p>'
   // 依据页保留基础单位，避免较小的原数换成亿元后显示为零。
   const raw=n=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumSignificantDigits:16}):'—'
   const rate=fx?.value??(r.unit===trade?1:null)
   const conversion=fx?`1 ${trade} = ${fx.value} ${fx.unit}　·　${html(fx.source)}　${fx.date}　v${fx.revision}　取得 ${fx.seen.slice(0,10)}`:
     rate===1?'同币种 × 1':r.unit?`${trade} → ${r.unit} · 缺少可用汇率`:'列报币种待核'
   const expression=r.value==null?'':`<small>${raw(price.close)} × ${raw(capital.value)} × ${raw(rate)} ÷ ${raw(r.denominator)} ≈ ${multiple(r.value)}</small>`
   z.valProof={capital,selection}
   c.dialog(html(paper.code+'　/　'+field.title+'　·　'+point.date),`<div class="finProof valProof">
     <section class="val-formula"><small>${r.unit?'交易 '+trade+'　/　列报 '+r.unit:'交易 '+trade}</small>
       <strong>${r.value==null?html(r.reason||'暂不可比'):multiple(r.value)}</strong>${expression}</section>
     <p>未复权收盘 × 已披露股数 × 汇率 ÷ ${field.label}。${r.refs.length===3?'滚动十二月采用本期累计 + 上年年度 − 上年同期。':''}</p>
     ${price?`<p>收盘　${raw(price.close)} ${trade}　·　${price.date}　${html(price.source)}<br><small>本机取得 ${price.seen.slice(0,19).replace('T',' ')}</small></p>`:'<p>当日缺价</p>'}
     ${evidence}
     <p>换汇　${conversion}</p>
     <section class="val-originals"><span>市值<b>${raw(r.cap)} ${r.unit||''}</b></span>
       <span>${field.label}<b>${raw(r.denominator)} ${r.unit||''}</b></span></section>
     <small>${d.mode==='observed'?'按本机实际取得日期':'按首次归档版本及公开披露重建，已知更新取较晚日，无法排除历史修订'}。股本以最近披露为准，期间变动可能尚未反映。${capital?.multi?'多类别股票按当前股价统一折算，市值为近似值。':''}</small>
     <div>${rows}</div></div>`)
   c.pop.scrollTop=0
 }
 async function valMonthly(c,z){
   const {capital,selection}=z.valProof
   c.dialog('月末股本　'+capital.date,`<div class="finOriginal"><header>
     ${c.btn('finValPoint','‹ 估值依据',selection,'accent')}<i></i>第 ${capital.page} 页　·　${capital.digest.slice(0,12)}
     </header><p>${html(capital.quote)}</p><div>正在核对原页…</div></div>`)
   const box=c.q('.finOriginal>div')
   try{
     const data=await api('investFilingImage',{scene:'invest',id:capital.document,page:capital.page,expectedDigest:capital.digest},c.zone)
     if(visible(c,z)&&c.pop.open&&box.isConnected)box.innerHTML=`<img src="${html(data.image)}" alt="月报原页 ${capital.page}">`
   }catch(e){if(visible(c,z)&&box.isConnected)box.textContent=e.message}
 }
 function valAction(c,z,a,k){
   switch(a){
   case 'finValSelect':{
     const d=z.val
     const options=Object.entries(d.pool).filter(([code])=>code!==d.code).map(([code,name])=>
       `<label><input type="checkbox" value="${html(code)}" ${d.peers.some(p=>p.code===code)?'checked':''}>${html(name)} <small>${html(code)}</small></label>`).join('')
     c.dialog('选择可比公司',`<p>从当前资料区选择最多八家企业。只使用各自已同步的报表与股本，可按名称、代码或市场筛选。</p>
       <input id="valQuery" placeholder="公司名称、代码、.HK、.SH"><div class="valPeers">${options||'当前没有其他标的'}</div>${c.btn('finValApply','重新计算','','primary')}`)
     const search=c.q('#valQuery')
     search.oninput=()=>c.q('.valPeers').querySelectorAll('label').forEach(l=>{l.hidden=!l.textContent.toLowerCase().includes(search.value.trim().toLowerCase())})
     return true
   }
   case 'finValApply':{
     const peers=Array.from(c.q('.valPeers').querySelectorAll(':checked'),e=>e.value)
     if(peers.length>8){toast('最多选择八家企业。');return true}
     c.pop.close();loadVal(c,z,{peers});return true
   }
   case 'finValToday':loadVal(c,z,{asof:undefined});return true
   case 'finValRetry':loadVal(c,z);return true
   case 'finValSync':case 'finValMore':loadVal(c,z,{more:a==='finValMore'},true);return true
   case 'finValMetric':z.metric=k;break
   case 'finValRange':z.range=k;break
   case 'finValPoint':valProof(c,z,k);return true
   case 'finValMonthly':valMonthly(c,z);return true
   default:return false
   }
   c.render();return true
 }
 function chooseComparison(z,id){
   const a=z.packet.comparisons?.find(r=>r.id===id)
   z.caseId=a?.id
   z.before=a?.plan.term
   z.term=a?.end||a?.plan.term
   z.answer=null
 }
 function comparison(c,z,x){
   const {btn}=c,all=z.packet.periods,plans=z.packet.comparisons||[]
   const prior=where(z,z.before)||where(z,x.prior)||all.find(t=>t.term<x.term)
   const fields=Object.keys(z.packet.fields).filter(k=>k in x.values||prior&&k in prior.values)
   const a=plans.find(r=>r.id===z.caseId),old=a?where(z,a.plan.term):prior,now=a?where(z,a.end):x
   const key=a?.key||(fields.includes(z.compareKey)?z.compareKey:fields[0]),row=x.metrics[key]
   const subject=a?.label||row?.label||'科目'
   const gap=a?a.reason:!prior?'缺少上年同期':x.prior!==prior.term?'选择的两份报告不属于上年同期，仅对照原值。':row?.why
   const list=plans.map(r=>btn('finCase',`<small>${r.plan.term.slice(0,4)}　→　${r.due||'期限待核'}　·　${r.kind}</small>
     <b>${r.label}　${html(r.target?.display||'')}</b><span>${r.status}</span>`,r.id,r===a?'on':'')).join('')
   const raw=fields.map(k=>btn('finCompareKey',z.packet.fields[k].label+'<i></i>'+
     (x.prior===prior?.term?change(x.metrics[k]):'—'),k,!a&&key===k?'on':'')).join('')
   const picker=`<select id="finBefore" aria-label="对照基期">${all.filter(p=>p.term<x.term).map(p=>`<option ${p===old?'selected':''} value="${p.term}">${p.term}　${html(p.report)}</option>`).join('')}</select>`
   function excerpt(ev){
     return `<blockquote>${html(ev.quote)}</blockquote>${btn('finPage',`原页 ${ev.page}　·　行 ${ev.line} ↗`,ev.term+'||'+ev.page,'active')}`
   }
   function panel(p,left){
     const ev=left&&a?a.plan:p?.pins[key],doc=p?.pdf
     const description=left&&a?'管理层原话':left?'对照基期':'经营结果'
     const explanation=!left&&a?a.explanation:p?.comments?.[key]
     const lines=p?.coverage
     const missing=!p?'等待相应报告期披露。':p.pageGap||(!doc?'原文未收录或超出阅读器限制。':'未核准此行的单位、列序和金额，请人工核页。')
     return `<section><small>${description}　/　${p?.term||'待披露'}</small>
       <h3>${html(doc?.title||p?.listing?.title||'暂无匹配的原件')}</h3>
       ${p?`<small>${p.start} 至 ${p.term}　·　${p.unit}　·　${html(p.standard)}　·　v${p.revision}</small>`:''}
       ${ev?`${ev.headers?.length?`<p>${html(ev.headers.join('　'))}　·　原表 × ${ev.scale}</p>`:''}${excerpt({...ev,term:p.term})}`:`<p>${html(missing)}</p>`}
       ${p&&!doc?btn('finLocate','查找并收录',p.term,'active'):''}
       ${doc?btn('finPage','人工核页',p.term)+btn('pdfOpen','研读全文',doc.id):''}
       ${p?.listing?`<a href="${html(p.listing.url)}" target="_blank" rel="noopener noreferrer">发行人全文 ↗</a>`:''}
       ${explanation?`<h4>${explanation.kind} · 关联性待核</h4>${excerpt(explanation.evidence)}`:''}
       ${doc?`<p>${doc.pages} 页　·　${html(doc.digest.slice(0,14))}　·　${doc.date} 披露</p>`:''}
       ${lines&&(lines.ocr.length||lines.empty.length||lines.omitted)?`<p class="accent">跳过 OCR ${lines.ocr.length} 页，空白 ${lines.empty.length} 页。未展示 ${lines.omitted} 条片段。</p>`:''}
     </section>`
   }
   const actual=a?.actual
   const unit=a?.target?.unit
   const display=p=>p&&p.values[key]!=null?amount(p.values[key])+' 亿 '+p.unit:'—'
   const qa=z.coAnswer
   const ai=qa?.empty?'<p>AI 未发现依据充分的差异。</p>':qa&&qa.focus===a?.id?`<p>核查　${html(qa.question)}</p><p>反证　${html(qa.counter)}</p>`:''
   return `<div class="coLayout">
     <aside class="scroll"><header><strong>承诺追踪</strong><i></i><small>${plans.length} 条线索</small></header>${btn('finMode','管理层承诺追踪 ↗','管理层','active')}
       ${list||'<p>收录前期财报后，将自动扫描目标和经营计划。未提取到目标不能说明公司没有作出承诺。</p>'}
       <header><b>科目变化</b><i></i><small>选择对照项目</small></header>${raw}</aside>
     <div class="coBody scroll"><header><strong>${subject}</strong>${a?`<small>${a.status}　·　${a.kind}</small>`:''}<i></i>
       ${a?btn('finCompareKey','自由对照',row?key:'sales'):picker}${btn('finCoPreview','✦　AI 发现差异','','primary')}</header>
     <div class="coKpis">${(a?[[`${a.due||'待核'} 年目标`,a.target?.display||'见原话'],['实际结果',actual==null?'待核对':fixed(actual)+unit],
        ['与目标差异',actual==null?'—':(a.delta>0?'+':'')+fixed(a.delta)+' '+a.deltaUnit]]:
        [['对照基期',display(prior)],['本期原值',display(x)],['同比',gap?'不可比':change(row)]]).map(([k,v])=>`<div><small>${k}</small><strong>${v}</strong></div>`).join('')}</div>
     <div class="coFormula">${html(gap||'同比按两期原币金额计算。原件缺失时数值仅供核对。')}
      ${a?.baseline?`<p>${a.result.value.toLocaleString('en-US')} ÷ ${a.baseline.value.toLocaleString('en-US')} − 1
        ${btn('finPage','基期第 '+a.baseline.page+' 页 ↗',a.baseline.term+'||'+a.baseline.page,'accent')}</p>`:''}</div>
     <div class="coPair">${panel(old,true)}${panel(now,false)}</div>
     <div class="coAI"><b>✦　双期复核</b>${ai||'<p>AI 从已收录的两期原文中优先查找偏差、延期与解释变化。计划与预测需结合原文核实，不能直接认定违约。</p>'}
     ${qa?.focus&&qa.focus!==a?.id?btn('finCase','回到 AI 引用的目标 ↗',qa.focus,'accent'):''}</div></div></div>`
 }
 function tiles(c,x){
   return `<div class="finTiles">${['sales','parent','cfo','conversion'].map(k=>{
     const r=x.metrics[k]
     return c.btn('finMetric',`<small>${r.label} <span>↗</span></small><strong>${amount(r.value,r.unit)}</strong><small>同比　${change(r)}</small>`,k)
   }).join('')}</div>`
 }
 function trend(c,z,x){
   const list=z.packet.periods.filter(y=>y.term<=x.term&&y.term.slice(4)===x.term.slice(4)&&
     y.start.slice(4)===x.start.slice(4)&&+y.term.slice(0,4)-y.start.slice(0,4)===+x.term.slice(0,4)-x.start.slice(0,4)&&
     ['unit','fiscal','report','standard','sector'].every(k=>x[k]===y[k])&&!y.revised&&!x.revised).slice(0,5).reverse()
   const keys=['net','cfo'],vals=list.flatMap(y=>keys.map(k=>y.values[k])).filter(Number.isFinite)
   const hi=Math.max(...vals,0),lo=Math.min(...vals,0),range=hi-lo||1
   const y=n=>10+(hi-n)/range*74
   const cols=list.map(r=>c.btn('finTerm',keys.map((k,i)=>{
     const n=r.values[k]
     return n==null?'':`<b class="finCol fc${i}" style="top:${Math.min(y(n),y(0))}%;height:${Math.abs(y(n)-y(0))}%"><span class="${n<0?'neg':''}">${fixed(n/1e8,1)}</span></b>`
   }).join('')+`<small>${r.term.slice(0,4)} · ${html(r.report)}</small>`,r.term,r===x?'finChosen':'' )).join('')
   return `<section><header><b>利润与现金流</b><i></i><small class="finKey">合并净利润</small><small class="finKey blue">经营现金流</small></header>
   ${vals.length?`<div class="finPlot" style="--base:${y(0)}%">${cols}</div>`:'<p>已换版或缺少可比数据</p>'}</section>`
 }
 function flows(c,x){
   const keys=['cfo','cfi','cff'],max=Math.max(1,...keys.map(k=>Math.abs(x.values[k]||0)))
   return `<section><header><b>资金流向</b><i></i><small>净额 · 亿 ${x.unit}</small></header><div class="finFlow">${keys.map(k=>{
     const n=x.values[k]
     return c.btn('finMetric',`<small>${x.metrics[k].label.slice(0,2)}</small><span><b class="${n<0?'neg':''}" style="width:${Math.abs(n||0)/max*50}%"></b></span>${amount(n)}`,k)
   }).join('')}${c.btn('finMetric','<small>自由现金流近似</small>'+amount(x.metrics.free.value),'free')}</div></section>`
 }
 function matrix(c,z,x){
   const rows=Object.entries(x.metrics).filter(([,r])=>r.group===z.group)
   const prior=where(z,x.prior)
   return `<div class="finMatrix"><div class="finTabs">${c.tabs('finGroup',['核心指标','利润表','资产负债表','现金流量表','附注'],z.group)}<i></i><small>点击指标查看公式与原文</small></div>
   <div class="scroll"><table><thead><tr><th>指标　/　亿 ${x.unit}</th><th>口径</th><th>${x.term}</th><th>${x.prior||'上年同期'}</th><th>同比</th></tr></thead>
   <tbody>${rows.map(([k,r])=>`<tr><td>${c.btn('finMetric',r.label+' <small>↗</small>',k)}</td><td><small>${r.instant?'期末':'累计'}</small></td>
   <td>${c.btn('finMetric',amount(r.value,r.unit),k,'',r.reason)}</td>
   <td>${c.btn('finMetric',prior&&prior.unit===x.unit?amount(r.priorValue,r.unit):'—',k)}</td><td>${c.btn('finMetric',change(r),k,'',r.why)}</td></tr>`).join('')}</tbody></table></div></div>`
 }
 function radar(c,z,x){
   const {btn}=c,alerts=x.alerts,focus=alerts[z.issue],ai=z.answer
   const candidates=alerts.concat(x.topics)
   const ready=candidates.filter(a=>a.ready).length
   const options=alerts.map((a,i)=>btn('finIssue',`<span>0${i+1}</span><div><b>${html(a.title)}</b><small>${html(a.detail)}</small></div><small>${a.ready?'有原页':'待核'}</small>`,i,i===z.issue?'sel':'')).join('')
   const sources=focus?[...new Set(focus.refs.map(([t])=>t))].map(t=>{
     const r=where(z,t),keys=focus.refs.filter(([term])=>term===t)
     const count=keys.filter(([,k])=>r.pins[k]).length
     return btn(r.pdf?'finProof':'finLocate',`<b>${t}</b>　${r.pdf?`原页 ${count}/${keys.length}　↗`:'收录原文　↓'}`,t)
   }).join(''):''
   return `<aside class="finRadar scroll"><header><strong>财务雷达</strong><span>${alerts.length}</span><i></i><small>本机筛查</small></header>
   ${z.packet.comparisons?.length?btn('finMode',`管理层目标 ${z.packet.comparisons.length} 条　·　${z.packet.comparisons[0].label}　${z.packet.comparisons[0].status} ↗`,'管理层','active'):''}
   ${[...x.gaps,x.comparison].filter(Boolean).map(g=>`<p class="finWarn">${html(g)}</p>`).join('')}
   <div class="finList">${options||`<p>${x.sector!==(x.code.endsWith('.HK')?'004':'通用')?'行业专用报表，暂停通用筛查。':'可比数据未触发筛查线。请核对缺失科目与来源。'}</p>`}</div>
   ${focus?`<div class="finInspect"><small>核验问题　/　0${z.issue+1}</small><h3>${html(focus.question)}</h3>
   ${btn('finProof','查看计算与证据 ↗',x.term,'accent')}<div>${sources}</div></div>`:''}
   <div class="finAI"><b>✦　AI 复核</b><p>${ready?`${ready} 组原文已定位，其中 ${x.topics.length} 组可供 AI 额外比对。`:'逐项定位财报原文后，可请 AI 选择优先问题，提出反证和核查步骤。'}</p>
   ${ready?btn('finPreview',z.busy?'正在处理…':'预览复核材料 ↗','','primary'):btn('finSources','核对原始财报 ↗','','active')}
   ${ai?ai.empty?'<p>AI 未找到足够依据。</p>':`<h4>优先核验 · ${html(candidates.find(a=>a.key===ai.focus).title)}</h4>${['hypothesis','counter','test'].map((k,i)=>`<p>${['假设','反证','查证'][i]}　${html(ai[k])}</p>`).join('')}${btn('finAIProof','所引原页与原值 ↗','','accent')}`:''}</div>
   <p class="finStamp">东方财富 F10　·　${x.seen.slice(0,16).replace('T',' ')} 收录<br>${btn('finReload','重读本机资料 ↻')} ${btn('pdfList','公告库 ↗','reports')}</p></aside>`
 }

 function files(c,z,terms){
   return terms.map(t=>{
     const r=where(z,t)
     if(!r)return `<p>${html(t)}　缺少报告</p>`
     const link=r.listing
     return `<div class="finFile"><b>${t}　${html(r.report)} · ${r.unit}</b>
       <p>${r.pdf?html(r.pdf.title)+' · '+r.pdf.pages+' 页 · '+r.pdf.digest.slice(0,12):'尚未收录可核验的原文'}</p>
       ${link?`<a href="${html(link.url)}" target="_blank" rel="noopener noreferrer">报告全文 ↗</a>　`:''}
       ${r.pdf?c.btn('finPage','查看原件首页',t,'active'):c.btn('finLocate','查找并收录原文',t,'primary')}
       ${r.pdf?c.btn('pdfOpen','逐页研读 ↗',r.pdf.id,'accent'):''}
       ${r.pdf&&r.results?.uid===r.pdf.uid?'<small>　使用发行人全年业绩公告</small>':''}</div>`
   }).join('')
 }
 function loadCounter(c,z){
   const kind=z.claim||'collection',x=selected(z)
   const args={term:x.term,claim:kind,until:z.until||'current'}
   if(kind==='shared')Object.assign(args,{metric:peerMetric(z),peers:z.peerCodes||[]})
   if(kind==='goal')args.track=z.trackId
   z.board=null;z.counterAnswer=null
   labRequest(c,z,'investCounterStudy',args,p=>{
     if(p.scope.code!==c.s.code||p.scope.term!==args.term||p.scope.claim!==kind||p.scope.until!==args.until||
        kind==='goal'&&(p.scope.track||null)!==(args.track||null)||
        kind==='shared'&&(p.scope.metric!==args.metric||JSON.stringify(p.scope.peers)!==JSON.stringify(args.peers)))
       throw Error('核查范围已变化，请重新读取。')
     z.board=p
   })
 }
 function firstDisclosure(x){
   return [x.pdf?.date,x.results?.date,x.listing?.date,...(x.dates||[]).map(pair=>pair?.[0])].filter(Boolean).sort()[0]
 }
 function counterView(c,z,x){
   const p=z.board,qa=z.counterAnswer,{btn}=c
   if(!p)return `<div class="empty">${z.labError?html(z.labError)+btn('finCounterReload','重读')+btn('finCounterTime','恢复当前','current'):'正在筛选已披露且已收录的证据…'}</div>`
   const live=p.scope.until==='current',kind=p.scope.claim
   const before=firstDisclosure(x)
   const previous=before&&new Date(Date.parse(before)-86400000).toISOString().slice(0,10)+'T23:59:59+08:00'
   const chips=[['collection','回款假设'],['payment','支付节奏'],['trend','净现比趋势'],['goal','目标兑现'],['shared','同行共性']]
   const evidence=side=>p.evidence.filter(e=>e.side===side)
   const support=evidence('支持'),against=evidence('反向'),context=evidence('背景')
   const sources=Object.values(p.sources)
   const copies=sources.reduce((sum,r)=>sum+r.copies,0)
   const ready=support.length+against.length>0
   const status=!ready?'证据不足':support.length&&against.length?'线索存在分歧':against.length?'存在反向证据':'仅有支持线索'
   const show=e=>btn('finCounterProof',`<div><small>${e.id}　${html(e.label)}</small><b>${html(e.detail)}</b></div><span>↗</span>`,e.id,'ref-entry')
   function column(title,list,cls){
     return `<section class="lab-card ref-side ${cls}"><div class="mist-row"><b>${title}</b><i></i><small>${list.length} 条</small></div>
      ${list.map(show).join('')||'<p>当前未找到可核对的依据。</p>'}</section>`
   }
   const showTime=p.at.slice(0,16).replace('T',' ')
   const original=live&&z.fromAnswer&&z.fromAnswer.code===c.s.code?z.fromAnswer:null
   const earlier=live&&z.since&&z.since.at<p.at?z.since:null
   const changed=earlier?Object.entries(p.sources).filter(([key,s])=>{
     const old=earlier.sources[key]
     return old?.version!==s.version||old?.file?.digest!==s.file?.digest||old?.corrected!==s.corrected
   }):[]
   const removed=earlier?Object.keys(earlier.sources).filter(key=>!p.sources[key]):[]
   const tally=rows=>['支持','反向'].map(side=>side+' '+rows.filter(r=>r.side===side).length).join(' · ')
   return `<div class="period-space scroll"><div class="period-wrap lab ref-lab">
    <div class="mist-row"><h2>反证研究</h2><small>${x.term} · 仅核对本机可见的公开材料</small><i></i>
     ${live?btn('finMode','管理层 ↗','管理层','accent')+btn('finMode','同行比较 ↗','同行比较','accent'):''}
     ${btn('finCounterDate','证据时点 · '+showTime,'','active')}</div>
    <section class="lab-card ref-lead"><div class="mist-row"><div class="lab-chips">
      ${chips.map(([id,label])=>btn('finCounterSelect',label,id,id===kind?'active':'')).join('')}</div>
      <i></i><div class="lab-chips">${before?btn('finCounterTime','披露前','before',p.scope.until===previous?'active':''):''}
      ${btn('finCounterTime','当前','current',live?'active':'')}</div></div>
      <div class="mist-row"><small class="ref-label">待核假设</small><h3>${html(p.title)}</h3><span class="lab-tag">${status}</span></div>
      <small>${live?'当前核查':'历史回看 · 其他页面仍为当前资料'}　·　${sources.length} 组公司与报告期　·　合并 ${copies} 条转载　·　同源引文不重复计数</small>
      ${original?`<details ${original.experiment?'open':''}><summary>${original.experiment?'实验诊断 · 仅作线索，需用本公司材料独立核实':'来自原研判 · 仅本机显示，另选下列方向核查'}</summary><p>${html(original.text)}</p></details>`:''}
      ${earlier?`<div class="ref-delta"><b>相较 ${html(earlier.at.slice(0,16).replace('T',' '))}</b>
        <span>${tally(earlier.evidence)}　→　${tally(p.evidence)}</span>
        ${changed.length?`<span>新增或换版　${changed.map(([key])=>html(key)).join('、')}</span>`:''}
        ${removed.length?`<span>已不再采用　${removed.map(key=>html(key)).join('、')}</span>`:''}
       </div>`:''}
      ${context.map(show).join('')}
      ${kind==='goal'&&!z.trackId&&live?btn('finMode','去选择管理层目标','管理层','active'):''}
      ${kind==='shared'&&!z.peerCodes?.length&&live?btn('finMode','去选择同行对象','同行比较','active'):''}
    </section>
    <div class="ref-sides">${column('支持线索',support,'ref-for')}${column('反向线索',against,'ref-against')}</div>
    <section class="lab-card lab-ai"><div class="mist-row"><b>✦　AI 竞争解释</b><small role="status">${z.labBusy?html(z.labBusy.label):qa?html(qa.model)+' · 本机已核对方向引用':'本机先归类 · AI 排查其他解释'}</small><i></i>
      ${ready&&!z.labBusy?btn('finCounterReview',qa?'重新核对':'预览核查材料','','primary'):''}</div>
      ${qa?`<div class="ref-tasks">${qa.reviews.map((r,i)=>`<article><b>0${i+1}　${html(r.title)}</b><p>${html(r.question)}</p>
        ${r.refs.map(id=>btn('finCounterProof',id+' ↗',id,'active')).join(' ')}</article>`).join('')}</div>`:
       `<p>${ready?'授权后，AI 根据可见材料选择两项优先核查任务并提出问题。不同解释引用同一原件时仍只算一份。':'尚无方向性证据，暂不调用模型。请调整证据时点或补齐可比材料。'}</p>`}
      <details class="lab-audit"><summary>查看本轮 AI 参与过程</summary>
       <p>本机核查　以 ${html(showTime)} 为界，筛选披露版本和三表原值，识别转载，得到 ${p.evidence.length} 项依据。</p>
       <p>模型研读　${qa?'一次调用，选择两项竞争解释及其核查顺序，提出问题并引用编号。':z.labBusy?html(z.labBusy.label):'本轮尚无通过校验的回复。预览时可检查全部发送内容。'}</p>
       <p>结果核对　${qa?'已重新读取本轮快照，核对问题结构、支持与反向引文编号。':'仅接受与当前版本相符、引用齐全的回复。'} 问题是否合理仍需人工复核。</p>
      </details>
    </section>
    <section class="lab-card ref-gaps"><div><b>仍需核实</b>${p.missing.map(t=>`<p>${html(t)}</p>`).join('')||
       '<p>核对业务结构、披露范围和统计口径，避免从共变直接归因。</p>'}</div>
       ${live?btn('finCounterPrivate','单独解锁并复核原判断 ↗','','active'):''}</section>
    ${z.labError?`<p role="alert">${html(z.labError)}</p>`:''}</div></div>`
 }
 function counterProof(c,z,id){
   const p=z.board,e=p.evidence.find(row=>row.id===id)
   if(!e)return
   const cards=e.inputs.map((r,i)=>{
     const s=p.sources[r.source],doc=s.file
     return `<div class="finRef"><small>${html(r.source)} · ${html(r.label)}</small>
       <small>${html(s.start)} 起 · ${html(s.report)} · ${html(s.standard)}</small>
       ${r.value!=null?`<b>${fixed(r.value)} ${s.unit}</b><small>${html(r.field)}</small>`:''}
       <small>三表版本 ${html(s.version.slice(0,12))}　·　收录 ${html(s.seen.slice(0,16).replace('T',' '))}</small>
       ${r.quote&&doc?`<p>${html(r.quote)}</p><small>${html(doc.title)} · ${html(doc.digest.slice(0,10))}</small>
         <small>披露 ${html(s.published||doc.date)}　·　原件收录 ${html(doc.created.slice(0,16))}</small>
         ${c.btn('finCounterImage','第 '+r.page+' 页 ↗',e.id+'|'+i,'active')}`:'<small>三表来源 · 未定位原页</small>'}</div>`
   }).join('')
   c.dialog(html(e.id+' · '+e.label),`<div class="finProof"><strong>${html(e.detail)}</strong><p>${html(e.formula)}</p>
      <small>东八区　${html(p.at.slice(0,16).replace('T',' '))} 截止　·　${e.side}线索</small><div>${cards}</div></div>`)
 }
 function counterAction(c,z,a,k){
   if(a==='finCounterProof')return counterProof(c,z,k)
   if(a==='finCounterImage'){
     const [id,i]=k.split('|'),e=z.board.evidence.find(t=>t.id===id),r=e.inputs[i]
     return labPage(c,z,z.board.sources[r.source].file,r.page,()=>counterProof(c,z,id))
   }
   if(a==='finCounterPrivate'){
     if(z.board.scope.until!=='current')return
     c.dialog('前往加密账本',`<p>解锁后只筛选 ${html(c.s.name)} 的待复核判断。不会自动改写判断，也不会将私人材料传给 AI。</p>
       ${c.btn('close','取消')} ${c.btn('bkFromCounter','进入账本并解锁','','primary')}`)
     return
   }
   if(a==='finCounterReview'){
     const p=z.board
     z.counterAnswer=null
     return labReview(c,z,'investCounter',{...p.scope,snapshot:p.snapshot},'反证研究',r=>{z.counterAnswer=r})
   }
   if(a==='finCounterDate'){
     const at=z.board.at.slice(0,16)
     c.dialog('证据时点 · 东八区',`<div class="lab"><p>按披露和实际收录时间中较晚者筛选。日期精度的披露按次日处理。历史回看会清除上次 AI 解释。</p>
       <div class="lab-inputs"><label>截止时间<input type="datetime-local" id="counterCut" required value="${at}"></label></div>
       ${c.btn('finCounterTime','恢复当前','current')} ${c.btn('finCounterTime','重查证据','custom','primary')}</div>`)
     return
   }
   if(a==='finCounterTime'){
     z.since=k==='current'&&z.board?.scope.until!=='current'?z.board:null
     if(k==='custom'){
       const input=c.q('#counterCut')
       if(!input.value||!input.checkValidity()){toast('请填写有效的截止时间。');return}
       z.until=input.value+':00+08:00'
     }else if(k==='before'){
       const day=firstDisclosure(selected(z))
       if(!day){toast('尚无可核查的披露日期。');return}
       z.until=new Date(Date.parse(day)-86400000).toISOString().slice(0,10)+'T23:59:59+08:00'
     }else z.until='current'
     if(c.pop.open)c.pop.close()
   }
   if(a==='finCounterStart'){
     z.mode='反证研究';z.until='current';z.since=null;z.fromAnswer=null
     const r=managementCase(z)
     if(k==='goal'&&r){
       z.term=r.end||z.packet.periods[0].term
       z.answer=null
     }
   }
   if(a==='finCounterStart'||a==='finCounterSelect'){z.claim=k;z.since=null}
   loadCounter(c,z)
 }
 const peerMetric=z=>z.peerMetric||'conversion'
 const peerCoins=(row,cell)=>[...new Set([row.currency,cell.unit].filter(u=>u!=='CNY'))]
 function peerValue(z,cell,k){
   if(!cell)return {text:'—'}
   const m=cell.metrics[k],v=m.value
   if(v==null)return {text:'—',reason:m.reason}
   const fx=z.fx?.[cell.term+cell.unit]
   const unit=k==='conversion'?'%':cell.unit==='CNY'||fx?'CNY':cell.unit
   const number=k==='conversion'?v:v/1e8*(fx?.rate||1)
   return {number:cell.gap||unit!=='CNY'&&unit!=='%'?null:number,
     text:fixed(number)+(unit==='%'?'%':unit==='CNY'?(fx?' *':''):' '+unit),reason:cell.gap||m.reason}
 }
 function peerView(c,z,x){
   const p=z.peer,{btn}=c,k=peerMetric(z)
   if(!p)return `<div class="empty">${z.labError?html(z.labError)+btn('finPeerReload','重读主公司'): '正在核对本机三表…'}</div>`
   const m=p.metrics[k],ratio=k==='conversion',unit=ratio?'%':'亿 CNY'
   const series=p.rows.map(r=>r.cells.map(cell=>peerValue(z,cell,k)))
   const max=Math.max(.01,...series.flat().map(d=>Math.abs(d.number||0)))
   const palettes=['var(--series,var(--a))','var(--teal,#38a599)','var(--blue,#568ede)','#ce9752']
   const line=(row,i)=>{
     const cell=row.cells[2],notes=[cell?.gap,cell?.standardNote].filter(Boolean)
     const chips=cell?peerCoins(row,cell).map(coin=>{
       const fx=z.fx?.[cell.term+coin]
       return btn('finPeerRate',coin+' → CNY '+(fx?fx.rate:'· 补汇率'),i+'|2|'+coin,fx?'active':'accent')
     }).join(''):''
     return `<div class="peer-row" style="--tone:${palettes[i]}"><div><b>${html(row.name)}</b><small>${row.code}　·　${cell?row.currency+' 报价 / '+cell.unit+' 列报':'缺同期报告'}</small></div>
       ${series[i].map((d,j)=>row.cells[j]?btn('finPeerCell',d.text,i+'|'+j,j===2?'accent':'',row.name+' '+p.years[j]+' '+m+' '+d.text+' '+(d.reason||'查原值')):'<small>—</small>').join('')}
       <div>${cell?`<small>${cell.start} 至 ${cell.term}</small><small>${html(notes.join(' · ')||cell.standard)}</small>`:''}${chips}</div></div>`
   }
   const graph=p.rows.map((row,i)=>`<div class="peer-barset" style="--tone:${palettes[i]}"><div class="mist-row"><b>${html(row.name)}</b><i></i>
     <small>${series[i][2].number==null?'缺少可比值':series[i][2].text}</small></div>
     ${series[i].map((d,j)=>`<div><small>${p.years[j]}</small><div class="peer-track">
     ${d.number==null?'<small>未对齐</small>':`<i style="width:${Math.abs(d.number)/max*100}%;${d.number<0?'background:var(--pending,#be8730)':''}"></i>`}</div>
     <span>${d.number==null?'—':d.text}</span></div>`).join('')}</div>`).join('')
   const codes=new Set(p.rows.map(r=>r.code)),qa=z.peerAnswer,selected=managementCase(z)
   const one=p.rows[0].cells[2]
   const can=one&&!one.gap&&one.metrics[k].value!=null&&p.rows.slice(1).some(r=>{
     const t=r.cells[2];return t&&!t.gap&&t.metrics[k].value!=null&&(ratio||t.unit===one.unit)})
   const involved=p.rows.filter(r=>{const t=r.cells[2];return t&&!t.gap&&t.metrics[k].value!=null})
   const available=can&&(ratio||involved.every(r=>r.cells[2].unit===one.unit))
   const busy=z.labBusy,main=`<section class="lab-card peer-panel">
     <div class="mist-row"><div class="lab-chips">${Object.entries(p.metrics).map(([id,name])=>btn('finPeerMetric',name,id,id===k?'active':'')).join('')}</div>
     <i></i><small>${html(x.report)}　/　${unit}　·　点击数字查原表</small></div>
     <div class="peer-table scroll"><div><div class="peer-row peer-head"><span>公司与币种</span>${p.years.map(y=>`<span>${y}</span>`).join('')}<span>期间与口径</span></div>
     ${p.rows.map(line).join('')}</div></div>
     <small>${ratio?'经营现金流 ÷ 合并净利润。比率使用原币输入，不受汇率影响。':'非人民币金额标原币，* 代表按自填期末汇率试算。缺汇率的外币金额不绘图。'}错期不入图，不跨准则排名。</small>
    </section>
    <section class="lab-card"><div class="mist-row"><b>${m}　·　同期趋势</b><i></i><small>统一尺度 · ${unit}　${series.flat().some(d=>d.number<0)?'条长取绝对值，负值标负号':''}</small></div>
      <div class="peer-bars">${graph}</div></section>
    <section class="lab-card lab-ai"><div class="mist-row"><b>✦　AI 差异核查</b>
     <small role="status">${busy?html(busy.label):qa?html(qa.model)+' · 引用已核对':'选中指标 · 仅取本期可比原值'}</small><i></i>
     ${available&&!busy?btn('finPeerReview','预览对照材料','','primary'):''}</div>
     ${qa?`<p>${html(qa.question)}</p><p>${html(qa.limit)}</p>${qa.citations.map(r=>btn('finPeerCell',r.id+' · '+r.code+' ↗',p.rows.findIndex(t=>t.code===r.code)+'|2','active')).join(' ')}`:
       `<p>${available?'比较经营差异与会计口径，AI 只提出待核问题。不会发送自选分组、手填汇率或情景假设。':'请添加至少一家同期可比公司。金额对照需同一列报币种。'}</p>`}</section>`
   return `<div class="period-space scroll"><div class="period-wrap lab peer-lab">
     <div class="mist-row"><h2>同行比较</h2><small>跨市场经营对照　·　${codes.size} 家</small><i></i>
      ${selected?btn('finMode','管理层 · '+selected.label+' ↗','管理层','accent'):''}
      ${btn('finCounterStart','反证研究 ↗','shared','accent')}${btn('finPeerPick','＋ 选择公司','','active')+btn('finPeerReload','刷新')}</div>
     <div class="mist-row peer-nav"><div class="lab-chips">${['财务比较','估值情景'].map(n=>btn('finPeerTab',n,n,(z.peerTab||'财务比较')===n?'active':'')).join('')}</div>
       <i></i>${btn('finPeerVal','历史估值与分布 ↗','','accent')}</div>
     ${z.labError?`<p role="alert">${html(z.labError)}</p>`:''}
     ${z.peerTab==='估值情景'?scenarioView(c,z,p):main}</div></div>`
 }
 function scenarioView(c,z,p){
   const i=Math.max(0,p.rows.findIndex(r=>r.code===z.scenarioCode)),row=p.rows[i],cell=row.cells[2]
   const sales=cell?.evidence.sales.value,coins=cell?peerCoins(row,cell):[]
   const input=(label,id,value,min,max)=>`<label>${label}<input type="number" id="lab${id}" value="${value}" min="${min}" max="${max}" step="any" required></label>`
   const preset=z.assumptions?.[row.code]||[0,10,15]
   const rates=coins.map(u=>c.btn('finPeerRate',u+' → CNY '+(z.fx?.[cell.term+u]?.rate||'· 补汇率'),i+'|2|'+u,'active')).join(' ')
   return `<section class="lab-card"><div class="mist-row"><b>估值敏感性　·　假设情景</b><i></i><div class="lab-chips">
      ${p.rows.map(r=>c.btn('finPeerScenario',html(r.name),r.code,row===r?'active':'')).join('')}</div></div>
      ${!cell||cell.gap||cell.report!=='年报'||!(sales>0)?'<p>需要同期完整年报与正营业收入。</p>':`
      <p>${c.btn('finPeerCell','基础营业收入 '+amount(sales)+' 亿 '+cell.unit+' ↗',i+'|2|sales','accent')}　${cell.term}　${rates}</p>
      <div class="lab-inputs">${input('收入增长率 %','Growth',preset[0],-99,500)+input('假设归母净利率 %','Margin',preset[1],0.1,100)+input('假设市盈率 ×','PE',preset[2],0.1,500)}</div>
      <div id="labScenario" aria-live="polite"></div>
      <p>营业收入 ×（1 ＋ 增长率）× 假设归母净利率 × 假设市盈率 × 列报币种兑报价币种汇率。</p>
      <small>初始为演算参数。按报告期末日试算，按公司分别保留本次参数。仅演算总值，不涉及每股价格。</small>`}</section>`
 }
 function bindScenario(c,z){
   const p=z.peer,row=p.rows.find(r=>r.code===z.scenarioCode)||p.rows[0],cell=row.cells[2]
   const inputs=['Growth','Margin','PE'].map(k=>c.q('#lab'+k))
   if(!inputs[0])return
   const run=()=>{
     const box=c.q('#labScenario')
     if(!inputs.every(el=>el.checkValidity()&&Number.isFinite(el.valueAsNumber))){box.textContent='请检查假设参数。';return}
     const [g,m,pe]=inputs.map(el=>el.valueAsNumber)
     ;(z.assumptions||={})[row.code]=[g,m,pe]
     const rate=u=>u==='CNY'?1:z.fx?.[cell.term+u]?.rate
     const fx=cell.unit===row.currency?1:rate(cell.unit)/rate(row.currency)
     if(!Number.isFinite(fx)){box.textContent='缺少同日汇率，跨币种估值暂停。可补入上方汇率。';return}
     const base=cell.evidence.sales.value/1e8*(1+g/100)*m/100*fx
     const original=cell.evidence.sales.value/1e8*.10*15*fx
     const source=peerCoins(row,cell).map(u=>z.fx?.[cell.term+u]?.source).filter(Boolean).join('、')
     box.innerHTML=`<div class="mg-numbers">${[.9,1,1.1].map(v=>`<div><small>${v===1?'当前假设':v<1?'倍数 −10%':'倍数 +10%'}　·　${fixed(v*pe)} ×</small><b>${fixed(base*pe*v)} 亿 ${row.currency}</b></div>`).join('')}</div>
       <small>汇率因子　1 ${cell.unit} = ${fixed(fx,6)} ${row.currency}　·　${html(source||'同币种')}　·　仅用于此情景</small><p>初始假设（0% / 10% / 15 ×）　${fixed(original)} 亿 ${row.currency}　${c.btn('finPeerReset','恢复初始参数',row.code,'accent')}</p>`
   }
   inputs.forEach(el=>el.oninput=run);run()
 }
 async function labRequest(c,z,op,data,done){
   if(z.labBusy)return
   const mode=z.mode,term=selected(z)?.version
   const token={label:op.endsWith('Generate')?'已授权 · AI 研读中，返回后核对引用…':op.endsWith('Preview')?'重读并核对材料…':'读取本机资料…'}
   z.labBusy=token;z.labError='';redraw(c)
   const valid=()=>z.labBusy===token&&visible(c,z)&&z.mode===mode&&selected(z)?.version===term
   try{
     const answer=await api(op,{...data,scene:'invest',code:c.s.code},c.zone)
     if(valid())done(answer)
   }catch(e){if(valid())z.labError=e.message}
   finally{
     if(z.labBusy===token){z.labBusy=null;if(visible(c,z))redraw(c)}
   }
 }
 function labReview(c,z,op,body,title,done){
   labRequest(c,z,op+'Preview',body,p=>{
     const rt=p.runtime
     const ctx=z.labGrant={op,body,done,mode:z.mode}
     c.dialog('核对授权 · '+title,`<div class="mist-panel"><div class="mist-inner scroll">
       <div class="mist-context"><b>${html(c.s.name)}</b>${c.zone?'练习区':'正式区'}<i></i>仅一次 · 可能产生费用</div>
       <div class="daily-note"><b>${html(rt.model||rt.error||'模型不可用')}</b>　${html(rt.host||rt.provider)}</div>
       <h3>发送范围　·　${p.refs.length} 组依据</h3>
       <p>仅发送下方材料与指令。返回后重新核对版本和引用，失效时丢弃。</p>
       <div class="lab-preview">${(p.summary||p.refs).map(t=>`<p>${html(t)}</p>`).join('')}</div>
       <details><summary>查看完整指令与实际材料</summary><pre>${html(p.instructions||'')}\n${html(p.prompt)}</pre></details></div>
       <div class="mist-end">${c.btn('close','取消')}${p.ticket?c.btn('finLabSend','确认生成一次','','primary'):''}</div></div>`)
     ctx.ticket=p.ticket;ctx.node=c.q('[data-i="finLabSend"]')
   })
 }
 function loadPeers(c,z){
   const body={version:selected(z).version,peers:z.peerCodes||[]}
   z.peer=null;z.peerAnswer=null
   labRequest(c,z,'investPeerMatrix',body,p=>{
     if(p.code!==c.s.code||p.rows[0].cells[2]?.version!==body.version)throw Error('报告版本不一致。')
     z.peer=p
   })
 }
 function peerProof(c,z,k){
   const [i,j,key=peerMetric(z)]=k.split('|'),row=z.peer.rows[i],cell=row.cells[j]
   if(!cell)return
   const m=cell.metrics[key],doc=cell.origin
   const refs=m?m.refs:[['',key]]
   const proof=refs.map(([,name])=>{
     const e=cell.evidence[name],pin=e.pin
     return `<div class="finRef"><small>${html(e.label+' · '+e.column)}</small>
       <b>${e.value==null?'缺少原值':fixed(e.value)+' '+cell.unit}</b>
       ${pin?`<small>${html(pin.headers.join('　'))}</small><p>${html(pin.quote)}</p>
       ${c.btn('finPeerImage','第 '+pin.page+' 页 · 行 '+pin.line+' ↗',k+'#'+pin.page,'active')}`:'<small>原件行待核</small>'}</div>`
   }).join('')
   const fx=z.fx?.[cell.term+cell.unit]
   c.dialog(html(row.name+' · '+(z.peer.metrics[key]||'营业收入')),`<div class="finProof">
     <b>${row.code}　${cell.start} 至 ${cell.term}　${html(cell.standard)}</b>
     <p>${html(cell.gap||cell.standardNote||'合并口径')} · ${html(cell.version.slice(0,12))}</p>
     <p>${html(m?.formula||cell.evidence.sales.column)}　${html(m?.reason||'')}</p>
     <div>${proof}</div>
     <p>${doc?html(doc.title+' · '+doc.date+' · '+doc.digest.slice(0,12)):'未收录匹配原件，暂用三表来源。'}
     ${doc?c.btn('finPeerImage','查看原件首页',k+'#1','accent'):''}</p>
     ${key==='conversion'?'':cell.unit==='CNY'?'<small>原币人民币 · 原值 ÷ 一亿</small>':
       `<p>${fx?html('原值 × '+fx.rate+' ÷ 一亿 · '+cell.term+' · '+fx.source):'缺期末汇率，保留原币。'}</p>
       ${c.btn('finPeerRate',cell.unit+' → CNY 汇率',i+'|'+j+'|'+cell.unit,'active')}`}</div>`)
 }
 async function labPage(c,z,doc,n,back){
   if(!doc||!Number.isInteger(n)||n<1||n>doc.pages)return
   const mode=z.mode
   z.labBack=back
   c.dialog(html(doc.title),`<div class="finOriginal"><header>${c.btn('finLabBack','‹ 返回依据','','accent')} 第 ${n} 页 / ${doc.pages}　·　${html(doc.digest.slice(0,12))}</header>
     <p>请核对原始列头和单位。</p><div>读取本机页图…</div></div>`)
   const box=c.q('.finOriginal>div')
   try{
     const result=await api('investFilingImage',{scene:'invest',id:doc.id,expectedDigest:doc.digest,page:n},c.zone)
     if(visible(c,z)&&z.mode===mode&&c.pop.open&&box.isConnected)box.innerHTML=`<img alt="第 ${n} 页" src="${html(result.image)}">`
   }catch(e){if(visible(c,z)&&box.isConnected)box.textContent=e.message}
 }
 function peerAction(c,z,a,k){
   const p=z.peer,{btn}=c
   if(a==='finPeerReload'){if(!p)z.peerCodes=[];loadPeers(c,z);return}
   if(!p)return
   if(a==='finPeerPick'){
     const groups=code=>c.v.db?.watch?.[code]?.groups||[]
     const related=code=>groups(code).some(g=>groups(c.s.code).includes(g))
     const all=Object.values(p.pool).filter(r=>r.code!==c.s.code).sort((a,b)=>Number(related(b.code))-Number(related(a.code)))
     c.dialog('选择对照企业',`<p>从当前资料区选取至多三家公司。同组只作提示，请自行核对主营业务。</p>
       <div class="valPeers">${all.map(r=>`<label><input type="checkbox" value="${html(r.code)}" ${z.peerCodes?.includes(r.code)?'checked':''}> ${html(r.name)}　${r.code}　<small>${related(r.code)?'同一自选分组':''}</small></label>`).join('')||'暂无其他已收录企业'}</div>${btn('finPeerApply','应用对照','','primary')}`)
     return
   }
   if(a==='finPeerApply'){
     const list=Array.from(c.q('.valPeers').querySelectorAll(':checked'),e=>e.value)
     if(list.length>3){toast('最多再选三家');return}
     c.pop.close();z.peerCodes=list;loadPeers(c,z);return
   }
   if(a==='finPeerCell')return peerProof(c,z,k)
   if(a==='finPeerImage'){
     const [path,page]=k.split('#'),[i,j]=path.split('|')
     return labPage(c,z,p.rows[i].cells[j].origin,+page,()=>peerProof(c,z,path))
   }
   if(a==='finPeerRate'){
     const [i,j,unit]=k.split('|'),cell=p.rows[i].cells[j]
     const key=cell.term+unit,fx=z.fx?.[key]
     c.dialog('手动核对汇率',`<div class="lab"><p>${cell.term}　·　1 ${unit} 等于多少 CNY</p>
       <div class="lab-inputs"><label>同日汇率<input type="number" id="peerRate" min="0.000001" max="100000" step="any" required value="${fx?.rate||''}"></label>
       <label>来源<input id="peerSource" maxlength="64" value="${html(fx?.source||'')}"></label></div>
       <p>仅按此期末日试算，不改原始金额、比率或行情。</p>
       ${btn('finPeerSaveRate','应用试算',key,'primary')} ${fx?btn('finPeerClear','移除',key):''}</div>`)
     return
   }
   if(a==='finPeerSaveRate'){
     const field=c.q('#peerRate'),source=c.q('#peerSource').value.trim()
     if(!field.checkValidity()||!Number.isFinite(field.valueAsNumber)||!source){toast('请核对汇率并填写来源。');return}
     ;(z.fx||={})[k]={rate:field.valueAsNumber,source};c.pop.close()
   }
   if(a==='finPeerClear'){delete z.fx[k];c.pop.close()}
   if(a==='finPeerReset'&&z.assumptions)delete z.assumptions[k]
   if(a==='finPeerTab')z.peerTab=k
   if(a==='finPeerScenario')z.scenarioCode=k
   if(a==='finPeerMetric'){z.peerMetric=k;z.peerAnswer=null}
   if(a==='finPeerReview'){
     z.peerAnswer=null
     return labReview(c,z,'investPeer',{version:selected(z).version,peers:z.peerCodes||[],metric:peerMetric(z),snapshot:p.snapshot},
       '同行比较',r=>{z.peerAnswer=r})
   }
   if(a==='finPeerVal'){z.mode='估值分析';z.val=null;loadVal(c,z,{peers:z.peerCodes||[]});return}
   redraw(c)
 }
 const managementCase=z=>(z.packet?.comparisons||[]).find(r=>r.id===z.trackId)
 function tracker(c,z,x){
   const {btn}=c,all=z.packet.comparisons||[],filter=z.trackFilter||'全部'
   const plans=all.filter(r=>filter==='全部'||(filter==='量化目标'?!!r.target:filter==='调整线索'?r.stage==='调整待核':!r.target))
   const a=plans.find(r=>r.id===z.trackId)||plans[0]
   z.trackId=a?.id
   const panel=`<aside class="lab-card mg-list"><div class="mist-row"><b>历史表述</b><i></i><small>${plans.length} 项</small></div>
     <div class="lab-chips">${['全部','量化目标','调整线索','定性'].map(f=>btn('finTrackFilter',f,f,f===filter?'active':'')).join('')}</div>
     ${plans.map(r=>btn('finTrack',`<small>${r.plan.term.slice(0,4)} 年　·　${r.kind}</small>
       <b>${r.label}　${html(r.target?.display||'')}</b><span>${r.due?r.due+' 年':'期限待核'}　·　${r.stage}</span>`,r.id,r===a?'active':'')).join('')||
       '<p>未找到相应原话。请核对其他类别和报告覆盖。</p>'}</aside>`
   const shell=body=>`<div class="period-space scroll"><div class="period-wrap lab">
     <div class="mist-row"><h2>管理层承诺追踪</h2><small>全期检索　·　${z.packet.periods.filter(r=>r.pdf).length} 份已匹配原件</small>
      <i></i>${btn('finMode','财报对照 ↗','财报对照','accent')}</div>
      <div class="mg-wrap">${panel}<div class="mg-main">${body}</div></div></div></div>`
   if(!a)return shell(`<section class="lab-card"><h3>等待可核对的经营目标</h3>
     <p>先收录含管理层讨论的财报。未检出原话不代表公司没有作出承诺，扫描页需要人工核对。</p>
     ${btn('finSources','查看原始财报','','active')}</section>`)
   const seen=new Set(),steps=[]
   function event(tag,ev){
     if(!ev||seen.has([ev.term,ev.page,ev.quote].join('|')))return
     seen.add([ev.term,ev.page,ev.quote].join('|'))
     const p=where(z,ev.term),doc=p?.pdf
     if(!doc||doc.digest!==ev.digest)return
     steps.push(`<article><div class="mist-row"><b>${tag}</b><small>${html(doc.date||ev.term)} · ${html(doc.title)}</small><i></i>
        ${btn('finPage','第 '+ev.page+' 页 ↗',ev.term+'||'+ev.page,'accent')}</div>
        <p>${html(ev.quote)}</p></article>`)
   }
   event('原话',a.plan)
   event('对照基数',a.baseline)
   event('结果原值',a.result)
   event('同主题线索',a.explanation?.evidence)
   for(const ev of a.delays||[])event('延期措辞 · 待核',ev)
   for(const u of a.updates||[])event('后续表述 · '+u.kind,u.evidence)
   const qa=z.coAnswer?.focus===a.id?z.coAnswer:null
   const eligible=(a.end&&(a.result||a.explanation)||a.updates?.length)&&!(a.status==='待核对'&&a.target)
   const running=z.busy&&z.finOp==='investCommitmentGenerate'
   const label=a.target?.display||'未量化'
   return shell(`<section class="lab-card mg-lead">
    <div class="mist-row"><h3>${a.label}　·　${a.kind}</h3><span class="lab-tag">${a.stage}</span><i></i>
     ${btn('finCounterStart','核查反证','goal','active')}${btn('finMode','对比同行 ↗','同行比较','accent')}${btn('finTrackCompare','双期对照 ↗',a.id,'accent')}</div>
    <div class="mg-numbers">${[[a.due?a.due+' 年目标':'期限待核',label],['同口径结果',a.actual==null?'待核对':fixed(a.actual)+a.target.unit],
       ['目标差异',a.delta==null?'—':(a.delta>0?'+':'')+fixed(a.delta)+' '+a.deltaUnit]].map(([k,v])=>`<div><small>${k}</small><b>${html(v)}</b></div>`).join('')}</div>
    <small>${html(a.reason)}${a.delays?.length?' 发现延期措辞，需核实项目身份，不能直接认定延期。':''}</small>
    </section>
    <section class="lab-card mg-events"><div class="mist-row"><b>原话与后续披露</b><i></i><small>同主题关联 · 需确认是否同一项目</small></div>
     ${steps.join('')}${a.omitted?`<small>另有 ${a.omitted} 条较早线索，请查原件。</small>`:''}
     ${steps.length===1?'<small>尚缺同主题后续原文，不能判断是否兑现。</small>':''}</section>
    <section class="lab-card lab-ai"><div class="mist-row"><b>✦　AI 核查</b><small>${running?'已授权 · 正在对照原文…':qa?html(qa.model)+' · 引用校验通过':'仅本项 · 单次授权'}</small><i></i>
      ${eligible&&!z.busy?btn('finTrackReview',qa?'重新核对':'预览研读材料',a.id,'primary'):''}</div>
     ${qa?`<p>待核　${html(qa.question)}</p><p>反证　${html(qa.counter)}</p>`:
       `<p>${z.emptyTrack===a.id?'AI 未找到充分依据。':eligible?'AI 对照管理层原话和后续披露，提出核验问题与反证。达标状态由本机按原值计算。':'缺少可核验的双期材料，暂不提交 AI。'}</p>`}
    </section>`)
 }
 function qualityView(c,z,x){
   const {btn}=c,d=x.diagnostics,v=d.changes
   const delta=n=>n==null?'—':(n>0?'+':'')+amount(n)
   const net=v.cfo,ar=v.receivable,sales=v.salesCash
   const signal=x.alerts.find(a=>a.key==='conversion')
   const title=signal?.title||(net==null?'等待同口径报表':'核对经营现金流的变化')
   const cell=(key,name)=>btn('finCell',`<small>${name}　↗</small><b>${delta(v[key])}</b>`,x.term+'|'+key,'quality-cell')
   const changeLine=(key,name,description)=>`<div class="quality-line">
      ${x.metrics[key]?cell(key,name):'<small>'+name+' · 未映射</small>'}<span>${html(description)}</span></div>`
   const selected=d.rules.find(r=>r.key===z.qualityKey)||d.rules[0],a=x.alerts.find(r=>r.key===selected.key)
   const list=d.rules.map(r=>btn('finRule',`<span>${r.label}</span><small>${r.hit?'需复核':r.why?'资料不足':'未触发'}</small>`,
      r.key,(r.key===selected.key?'active ':'')+(r.hit?'trigger':''),r.label+' · '+(r.why||r.rule))).join('')
   const all=x.alerts.concat(x.topics),ready=all.filter(s=>s.ready)
   const ai=z.answer,chosen=ai&&!ai.empty&&ready.find(s=>s.key===ai.focus)
   const running=z.busy&&z.finOp==='investFinancialGenerate'
   const card=chosen?`<div class="quality-questions"><b>${html(chosen.title)}</b>
     ${['hypothesis','counter','test'].map((k,i)=>`<p><small>${['假设','反证','待查'][i]}</small>${html(ai[k])}</p>`).join('')}
     ${btn('finAIProof','核对 '+chosen.refs.length+' 个原值与原页 ↗','','active')}</div>`:ai?.empty?'<p>AI 未找到足以提出问题的原文。</p>':''
   return `<div class="period-space scroll"><div class="period-wrap">
     <div class="mist-row"><h2>财务核查</h2><small>${x.prior||'缺上年同期'}　→　${x.term}　·　原币累计与期末余额　·　亿 ${x.unit}</small><i></i>
       ${btn('finCounterStart','查找反证 ↗','collection','active')}${btn('finMode','回看多期趋势 ↗','多期分析','accent')}</div>
     <div class="quality-grid"><div>
      <section class="quality-hero">
        <div class="mist-row"><small>01　经营现金流　/　同比增减额</small><i></i><small>${d.gap?'待核对':'两期收支已核平'}</small></div>
        <h3>${html(title)}</h3>
        ${d.gap?`<p>${html(d.gap)}</p>`:''}
        <div class="quality-math">${d.gap?'':cell('cashIn','经营流入')+'<span>−</span>'+cell('cashOut','经营流出')+'<span>＝</span>'}
          ${cell('cfo','经营净额')+cell('net','合并净利润')}</div>
        <small>两期分别核对流入减流出，再计算增减额。展示值按亿元舍入。</small>
      </section>
      <section><div class="mist-row"><small>02　交叉核对　/　回款假设</small><i></i>${btn('finJoint','查找应收附注 ↗','receivable','accent')}</div>
        ${changeLine('receivable','应收账款',ar==null?'缺少可比余额，需核对范围。':ar>0?'期末余额上升，需核对账龄、信用期及客户结构。':'期末余额未增加，仍需核对账龄构成。')}
        ${changeLine('salesCash','销售收现',d.receiptGap||(sales>0?'收现仍有增长。仅凭期末应收余额，无法判断回款是否放慢。':sales===0?'销售收现持平，需核对收入和结算节奏。':'收现下降，需核对销售规模、预收和结算节奏。'))}
        <div class="quality-note"><b>待补证</b>　本次计算未包含期后回款明细。余额与流量口径不同，尚不能判定回款是主因。</div>
      </section>
     </div><div>
      <section class="quality-ai"><div class="mist-row"><b>✦　AI 财务复核</b><i></i><small>${running?'正在生成…':chosen?html(ai.model||'已返回'):ready.length+' 组原文可核对'}</small></div>
        ${card||`<p>${running?'已提交确认过的原文。返回后逐项核对引用。':ready.length?
        '由 AI 从已定位原页的材料中选择一个优先问题，列出竞争解释和下一步要查的附注。':'本机规则可以先查。补齐两期原文定位后，再请 AI 复核。'}</p>`}
        ${z.busy?'':ready.length?btn('finPreview',ai?'重新预览材料':'预览原文与授权 ↗','','primary'):btn('finSources','核对原始财报','','active')}
      </section>
      <section><div class="mist-row"><b>本机筛查</b><i></i><small>六项规则　·　选择看依据</small></div>
        <div class="quality-rules">${list}</div>
        <p>${html(selected.rule)}</p>
        <small>${html(a?.detail||selected.why||'可比数据未触发本条规则，仍需核对附注。')}</small>
        <div class="mist-row">${a?btn('finRuleProof','核对计算和原文 ↗',selected.key,'accent'):
          x.metrics[selected.key]?btn('finCell','查看输入 ↗',x.term+'|'+selected.key,'accent'):''}</div>
      </section>
     </div></div></div></div>`
 }
 function periodView(c,z,x){
   const {btn}=c,mode=z.single?'quarter':'metrics',rows=x[mode],key=z.trendKey||'conversion'
   const current=rows[key]||rows.conversion,chosen=rows[key]?key:'conversion'
   const year=Number(x.term.slice(0,4))
   const depth=Math.min(5,Math.max(3,...z.packet.periods.filter(r=>r.report===x.report)
     .map(r=>year-Number(r.term.slice(0,4))+1)))
   const periods=Array.from({length:depth},(_,i)=>{
     const y=String(year-depth+1+i),r=where(z,y+x.term.slice(4))
     let gap=!r?'缺少该期报告':''
     if(r&&r!==x){
       if(['unit','report','sector','standard','fiscal','code'].some(k=>r[k]!==x[k])||
         (r.issuer&&x.issuer&&r.issuer!==x.issuer)||r.start.slice(4)!==x.start.slice(4)||
         year-Number(y)!==Number(x.start.slice(0,4))-Number(r.start.slice(0,4)))gap='报告期或会计口径不同'
       else if(r.revised||x.revised)gap='需核对重述'
     }
     return {y,r,gap}
   })
   const cells=k=>periods.map(({y,r,gap})=>{
     const m=gap?null:r[mode][k],v=m?.value,description=gap||m?.reason||''
     const label=v==null?'—':amount(v,m.unit),name=rows[k].label
     return {v,label,y,button:gap?`<small title="${html(gap)}">${gap==='缺少该期报告'?'—':'待核'}</small>`:
       btn('finCell',label,r.term+'|'+k,'',y+' · '+name+' · '+(description||label)+' · 查看输入')}
   })
   const delta=m=>m.yoy==null?`<small title="${html(m.why)}">—</small>`:
     `<span>${m.yoy>0?'+':''}${fixed(m.yoy)}${m.unit==='%'?' pp':'%'}</span>`
   const line=(k,group)=>{
     const m=rows[k]
     if(!m)return ''
     return `<div class="period-row ${chosen===k?'picked':''}">
       ${btn('finTrend',`<small>${group}</small>${html(m.label)}`,k,'',m.label+' · 查看走势')}
       ${cells(k).map(d=>d.button).join('')}${delta(m)}</div>`
   }
   const groups=[['衍生',['conversion']],['利润',['sales','net','parent','recurring']],
                 ['现金',['cfo','salesCash','cashIn','cashOut','cfi','cff']],['期末',['receivable','stock','assets','liabilities','endCash']]]
   const chart=cells(chosen),values=chart.map(d=>d.v).filter(Number.isFinite)
   const ceiling=Math.max(0,...values),floor=Math.min(0,...values),span=ceiling-floor||1
   const bars=chart.map(d=>`<div><b>${d.label}</b><div class="period-bar">
     ${d.v==null?'<small>缺项</small>':`<i style="height:${Math.abs(d.v)/span*100}%;bottom:${(Math.min(0,d.v)-floor)/span*100}%;"></i>`}
     </div><small>${d.y}</small></div>`).join('')
   return `<div class="period-space scroll"><div class="period-wrap">
     <div class="mist-row"><h2>三表联读</h2><small>${html(x.report)} · 截至 ${x.term}　金额单位 · 亿 ${x.unit}</small><i></i>
       <div class="period-switch">${['期间累计','单季拆分'].map((t,i)=>btn('finBasis',t,t,!!z.single===!!i?'active':'')).join('')}</div></div>
     <div class="period-grid"><section class="period-sheet scroll">
       <div style="--count:${depth};min-width:${270+depth*90}px">
         <div class="period-row period-head"><span>科目　/　选择看趋势</span>${periods.map(d=>`<span>${d.y}</span>`).join('')}<span>本期同比</span></div>
         ${groups.map(([g,keys])=>keys.map(k=>line(k,g)).join('')).join('')}
       </div></section>
       <aside><div class="mist-row"><small>趋势　/　${current.instant?'期末':z.single?'单季度':'期间累计'}</small><i></i>${btn('finCell','查看计算 ↗',x.term+'|'+chosen,'accent')}</div>
       <h3>${html(current.label)}</h3><strong>${amount(current.value,current.unit)}</strong>
       <div class="period-delta">同比　${current.yoy==null?html(current.why):delta(current)}</div>
       <div class="period-chart" style="--zero:${-floor/span*100}%">${bars}</div>
       <p>${html(current.reason||current.formula)}${current.unit==='%'?'　·　同比单位为百分点':''}</p>
       <small>${z.single?'相邻累计期相减，首季直接取值。期末余额不作差。':'选择数字核对原值与页码。缺项留空，口径不同或换版时暂停比较。'}</small></aside>
     </div></div></div>`
 }
 function signalFormula(x,a){
   const yoy='同比 =（本期值 ÷ 上年同期值 − 1）× 100%。'
   if(a.key==='impairment')return '使用带符号的信用减值损益。若本期为负且低于上年同期，复核减值损失。'
   if(['debt','grossRate'].includes(a.key))return x.metrics[a.key].formula+'。用本期比率减上年同期比率，以百分点表示。'
   if(a.key==='exception')return '|归母 − 扣非归母| ÷ 归母 × 100%'
   if(a.key==='stock'||a.key==='receivable')return (a.key==='stock'?'存货同比':'应收同比')+' − 营收同比，差值单位为百分点。'+yoy
   if(a.refs.some(([term])=>term===x.prior))return '分别计算两项指标的同比，'+yoy
   return x.metrics[a.key]?.formula||''
 }
 function proof(c,z,key,ai=false,cell=null){
   const mode=cell?.mode||'metrics',single=mode==='quarter'
   const x=cell?where(z,cell.term):selected(z),r=x[mode][key],y=where(z,x.prior)
   const a=ai?x.alerts.concat(x.topics).find(signal=>signal.key===z.answer.focus):x.alerts[z.issue]
   if(!r&&!a)return
   const refs=r?[...r.refs,...(cell&&x.comparison?[]:y?.[mode][key]?.refs||[])]:a.refs
   const terms=[...new Set(refs.map(([t])=>t))]
   const cards=refs.map(([t,k])=>{
     const row=where(z,t),f=z.packet.fields[k],pin=row?.pins[k],v=row?.values[k]
     const quote=pin?`<small>${html(pin.headers?.join('　')||'')}</small><p>${html(pin.quote)}</p>${c.btn('finPage',`第 ${pin.page} 页 · 行 ${pin.line} · × ${pin.scale} ↗`,t+'|'+k,'active')}`:'<small>原页待核</small>'
     const dates=row&&f?row.dates[f.table]:null
     return `<div class="finRef"><small>${t}　/　${html(f?.label||k)}　·　${f?.instant?'期末':row?row.start+' 起累计':'缺期'}</small>
     <b>${v==null?'缺少原值':v.toLocaleString('en-US',{maximumFractionDigits:15})+' '+row.unit}</b>
     <small>${f?html(f.report+' · '+f.column):'该市场未映射'} ${html(row?.ids[k]||'')}</small>
     ${row?`<small>v${row.revision} · ${row.version.slice(0,10)} · ${dates?'公告 '+dates[0]+' 更新 '+dates[1]:'披露时间未知'} · 本机 ${row.seen.slice(0,16).replace('T',' ')}</small>`:''}
     ${quote}${row?.earlier.length?`<details><summary>以前版本</summary>${row.earlier.map(old=>`<p>v${old.revision} · ${old.seen.slice(0,10)}　${html(String(old.values[k]??'缺失'))} ${old.unit}</p>`).join('')}</details>`:''}</div>`
   }).join('')
   const lead=r?`<strong>${cell?x.term+'　':''}${amount(r.value,r.unit)} ${r.unit==='元'?'亿 '+x.unit:''}　${cell&&r.yoy!=null?'同比 '+fixed(r.yoy)+(r.unit==='%'?' pp':'%'):change(r)}</strong>
     <p>${html(r.formula)}　·　${r.instant?'期末存量':single?'单季值，首季直接取值，其余按相邻累计期相减':'期间累计，未年化'}</p>
     <p>${html(r.reason||r.why|| (r.unit==='%'?'同比为本期比率减同期比率，单位为百分点（pp）':'同比 =（本期值 ÷ 同期值 − 1）× 100%'))}</p>`:
     `<strong>${html(a.detail)}</strong><p>${html(a.question)}</p><p>${html(signalFormula(x,a))}</p>`
   z.proof={key,ai,cell}
   c.dialog(html((r?r.label:a.title)+' · '+x.code),`<div class="finProof">${lead}
     <small>东方财富 F10 · 表内原值以元计。原文按项目、年份顺序、币种、单位与金额定位，需人工复核列头和附注。</small>
     <div>${cards}</div>${[...new Set(refs.map(([,id])=>id))].filter(id=>z.packet.fields[id]).map(id=>c.btn('finJoint','跨年查找 · '+z.packet.fields[id].label,id,'active')).join(' ')}${files(c,z,terms)}</div>`)
 }
 function bind(c){
   if(!live(c))return
   const z=study(c),field=c.q('#finTerm')
   if(z.mode==='估值分析'){bindVal(c,z);return}
   if(field)field.onchange=()=>financeAction(c,'finTerm',field.value)
   if(z.mode==='反证研究'&&selected(z)&&!z.board&&!z.busy&&!z.labBusy&&!z.labError)loadCounter(c,z)
   if(z.mode==='同行比较'&&selected(z)&&!z.busy&&!z.labBusy){
     if(!z.peer&&!z.labError)loadPeers(c,z)
     if(z.peer&&z.peerTab==='估值情景')bindScenario(c,z)
   }
   const before=c.q('#finBefore')
   if(before)before.onchange=()=>financeAction(c,'finBefore',before.value)
   if(!z.packet&&!z.busy&&!z.error&&z.mode!=='披露摘要')request(c,z,'investStatements')
 }
 function redraw(c,focus){
   const offsets=['.period-space','.finSplit','.finCore','.finRadar','.finMatrix .scroll'].map(s=>[s,c.q(s)?.scrollTop])
   c.render()
   for(const [s,top] of offsets){
     const node=c.q(s)
     if(node&&top)node.scrollTop=top
   }
   if(focus)c.q(focus)?.scrollIntoView({block:'nearest'})
 }
 async function request(c,z,op,extra={}){
   if(z.busy||!visible(c,z))return
   const token={},term=selected(z)?.term
   if(op==='investFinancialGenerate')z.answer=null
   z.busy=token;z.finOp=op;z.error='';redraw(c)
   const ok=()=>visible(c,z)&&z.busy===token&&term===selected(z)?.term
   try{
     const result=await api(op,{scene:'invest',code:c.s.code,...extra},c.zone)
     if(!ok())return
     if(op==='investFinancialPreview'||op==='investCommitmentPreview'){
       const rt=result.runtime
       z.coPreview=op==='investCommitmentPreview'
       z.ticket=result.ticket
       c.dialog('预览 · AI 财务复核',`<div class="finPreview"><b>${html(rt.configured?rt.provider+' / '+rt.model:rt.error||'请配置模型')}</b>
        <p>${html(rt.host||'')}　·　单次请求，可能产生费用。${z.coPreview?'':'仅核对已定位的原文。'}</p>
        <p>仅提交当前标的的公开报表数据与匹配原文。不会发送账户、持仓或买入理由。此次回复仅在当前视图保留。</p>
        <details><summary>查看完整指令与材料</summary><pre>${html((result.instructions||'')+'\n'+result.prompt)}</pre></details>
        ${z.ticket?c.btn('finSend','确认并复核','','primary'):''}</div>`)
     }else if(op==='investCommitmentGenerate'){
       z.coAnswer=result
       if(z.mode==='管理层')z.emptyTrack=result.empty?z.trackId:null
       else if(!result.empty)chooseComparison(z,result.focus)
     }else if(op==='investFinancialGenerate'){
       z.answer=result
       if(!result.empty)z.issue=Math.max(0,selected(z).alerts.findIndex(a=>a.key===result.focus))
     }else if(result.code===c.s.code){
       z.board=null;z.peer=null;z.labError='';z.packet=result;z.answer=null;z.coAnswer=null;z.ticket=null;z.val=null
       if(op==='investStatementLocate'){
         const {s}=c
         for(const r of result.periods){
           if(r.pdf&&!s.filings.some(f=>f.id===r.pdf.id))s.filings.unshift(r.pdf)
           for(const link of [r.listing,r.results]){
             if(link&&!s.library.some(f=>f.uid===link.uid))s.library.unshift(link)
           }
         }
       }
       if(op==='investStatementSync')z.term=''
       if(z.mode==='财报对照'&&result.comparisons?.length){
         const choice=result.comparisons.find(r=>r.id===z.caseId)||result.comparisons[0]
         chooseComparison(z,choice.id)
       }
       if(op==='investStatementLocate'){
         const doc=result.periods.find(r=>r.version===extra.version)
         if(doc?.pdf)toast(`${doc.term}　已收录 ${doc.pdf.pages} 页，定位 ${Object.keys(doc.pins).length} 个科目`)
       }
       if(op!=='investStatementLocate')z.issue=0
     }
   }catch(e){
     if(ok()){
       z.error=e.message
       if(op==='investStatementLocate'){
         try{
           const local=await api('investStatements',{scene:'invest',code:c.s.code},c.zone)
           if(ok()&&local.code===c.s.code){z.packet=local;z.answer=null}
         }catch{}
       }
     }
   }finally{
     if(z.busy===token)z.busy=null
     if(visible(c,z))redraw(c,op==='investFinancialGenerate'?(z.mode==='财务核查'?'.quality-ai':'.finAI'):op==='investCommitmentGenerate'?'.coAI':null)
   }
 }
 async function originalPage(c,z,k){
   const [t,id,requested]=k.split('|'),x=where(z,t),pin=x.pins[id],pdf=x.pdf,page=Number(requested||pin?.page||1)
   if(!pdf||!Number.isInteger(page)||page<1||page>pdf.pages){toast('页码超出原件范围');return}
   if(c.q('.valProof'))z.back={valuation:z.valProof.selection}
   else if(c.q('.finProof'))z.back=z.proof
   else if(!c.q('.finOriginal')&&!c.q('.joint-panel'))z.back=null
   const path=t+'|'+(id||'')+'|'
   c.dialog(html(pdf.title),`<div class="finOriginal"><header>
     ${z.back?c.btn('finBack',z.back.joint?'‹ 返回选段':'‹ 证据','','accent'):''}
     ${page>1?c.btn('finPage','上一页',path+(page-1)):''}
     <input id="finPageNum" type="number" min="1" max="${pdf.pages}" value="${page}" aria-label="原件页码"> / ${pdf.pages}
     ${c.btn('finJump','跳转',path)} ${page<pdf.pages?c.btn('finPage','下一页',path+(page+1)):''}
     <i></i><small>${pdf.digest.slice(0,12)}</small></header>
     <p>${html(pin?.page===page?pin.quote:'人工核页 · 以发行人列头、单位与附注为准')}</p><div>正在读取原页…</div></div>`)
   c.pop.scrollTop=0
   const box=c.q('.finOriginal>div')
   try{
     const data=await api('investFilingImage',{scene:'invest',id:pdf.id,page,expectedDigest:pin?.digest||pdf.digest},c.zone)
     if(visible(c,z)&&c.pop.open&&box.isConnected)box.innerHTML=`<img src="${html(data.image)}" alt="财报原页 ${page}">`
   }catch(e){if(visible(c,z)&&box.isConnected)box.textContent=e.message}
 }
 function jointPanel(c,z,j){
   const {btn}=c,rows=z.packet.periods,p=j.preview,r=j.answer
   const hits=j.data?.hits||[],selected=hits.filter(x=>j.picks.includes(x.id))
   const location=h=>h.term+' · 第 '+h.parts.map(x=>x.page).join('–')+' 页'
   const keyFor=(h,page)=>h.term+'||'+(page||h.parts[0].page)
   const cite=id=>{
     const h=selected[Number(id.slice(1))-1]
     return h?btn('finJointPage',id+' · '+location(h),keyFor(h),'active'):''
   }
   const old=c.q('.joint-hits')?.scrollTop??j.scroll??0
   const entries=hits.map(h=>`<article class="${j.picks.includes(h.id)?'chosen':''}">
    <div class="mist-row"><b>${html(location(h))}</b><i></i>
      ${btn('finJointPick',j.picks.includes(h.id)?'已选 ✓':'选用',h.id,j.picks.includes(h.id)?'active':'accent')}</div>
    <small>${html(h.title)} · ${html(h.digest.slice(0,10))}</small>
    ${h.parts.map(part=>`<blockquote>${html(part.text)}</blockquote>
     ${btn('finJointPage','第 '+part.page+' 页 ↗',keyFor(h,part.page),'accent')}${part.ocr?'<small>OCR · 需核原页</small>':''}`).join('')}
    </article>`).join('')
   const final=r?`<div class="joint-output"><h3>联合研读 · ${html(r.model)}</h3>
     ${r.findings.map(x=>`<article><b>${html(x.fact)}</b><p>${html(x.why)}</p><p class="accent">待核　${html(x.question)}</p>
       ${x.refs.map(cite).join(' ')}</article>`).join('')||'<p>本轮未取得可核对的发现。</p>'}
     <small>仅本次阅读。${r.rejected?'有 '+r.rejected+' 项未通过核对。':''}请核对列头、单位及原页。</small></div>`:''
   const prepared=p?`<div class="daily-note"><b>${html(p.runtime?.model||'模型不可用')} · 单次研读</b>
    <p>${html(p.runtime?.host||p.runtime?.provider||p.runtime?.error||'')}　只发送下列公开选段，可能产生费用。</p></div>
    ${selected.map((h,i)=>`<article><b>J${i+1}　${html(location(h))}</b><p>${html(h.parts.map(x=>x.text).join(' / '))}</p></article>`).join('')}
    <details><summary>指令与实际请求</summary><pre>${html(p.instructions||'')}\n${html(p.prompt)}</pre></details>`:''
   c.dialog(p?'核对联合研读授权':'多财报联合研读',`<div class="mist-panel joint-panel" data-panel="joint"><div class="mist-inner scroll">
    <div class="mist-context"><b>${html(c.s.name)}　${html(c.s.code)}</b>${c.zone?'练习区':'正式区'}<i></i>本机原件 · 按版本定位</div>
    ${prepared||`<div class="joint-search"><input aria-label="跨报告检索" id="jointQuery" maxlength="48" value="${html(j.query)}">
      ${btn('finJointFind','检索原文','','primary')}</div>
     <div class="joint-years">${rows.map(x=>btn('finJointTerm',x.term+(x.pdf?'':' · 缺原件'),x.version,j.versions.includes(x.version)?'active':'')).join('')}</div>
     <div class="joint-grid"><div class="joint-hits scroll">${entries||'<p>暂无匹配片段。可切换报告期、调整关键词，或从原始财报入口补充文件。</p>'}</div>
     <aside class="scroll">${final||`<h3>选段与覆盖</h3>
     ${(j.data?.coverage||[]).map(x=>`<p>${html(x.term)}<br><small>${html(x.reason||x.pages+' 页中取 '+x.count+' 段')}</small></p>`).join('')}
     <small>每份取前 5 个命中页，每页首处。跨页分别标明页码。</small>
     <h3>本次选用 · ${selected.length} / 8</h3>${selected.map((x,i)=>btn('finJointPick','J'+(i+1)+'　'+location(x)+' ×',x.id,'active')).join('')||
       '<p>勾选需要对照的原文。未选片段不会发送。</p>'}`}</aside></div>`}
     <p role="status" class="accent" id="jointStatus">${html(j.message||'')}</p></div>
     <div class="mist-end">${btn('finJointExit',j.from?'返回科目':'关闭')}
     ${j.busy?'':p?btn('finJointEdit','返回选段')+(p.ticket?btn('finJointSend','确认生成一次','','primary'):''):
       selected.length?btn('finJointPreview','核对发送范围 · '+selected.length,'','primary'):''}</div></div>`)
   const field=c.q('#jointQuery'),box=c.q('.joint-hits')
   if(box)box.scrollTop=j.scroll=old
   if(field){
     field.oninput=()=>{
       j.query=field.value;j.dirty=true
       c.q('#jointStatus').textContent='关键词已更改，请重新检索。'
     }
     field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)financeAction(c,'finJointFind','')}
   }
 }
 async function jointRequest(c,z,j,op){
   if(j.busy)return
   const body={scene:'invest',code:c.s.code,query:j.query,versions:j.versions}
   if(op!=='investReportSearch')Object.assign(body,{snapshot:j.data.snapshot,picks:j.picks})
   if(op==='investJointGenerate'){
     if(!j.preview?.ticket)return
     body.ticket=j.preview.ticket;delete j.preview
   }
   j.busy=true;j.message=op==='investJointGenerate'?'AI 研读中，返回后核对引用…':'正在核对本机原件…'
   jointPanel(c,z,j)
   const node=c.q('#jointStatus'),field=c.q('#jointQuery')
   if(field)field.disabled=true
   const ok=()=>visible(c,z)&&z.joint===j&&c.pop.open&&node.isConnected
   try{
     const data=await api(op,body,c.zone)
     if(!ok())return
     j.message=''
     if(op==='investReportSearch'){
       if(data.code!==c.s.code||data.coverage.some(x=>!where(z,x.term)||where(z,x.term).version!==x.version||
         x.digest&&where(z,x.term).pdf?.digest!==x.digest))throw Error('本机原件已更新，请重新读取三表。')
       j.data=data;j.dirty=false
     }else if(op==='investJointPreview')j.preview=data
     else j.answer=data
   }catch(e){j.message=e.message}
   finally{j.busy=false;if(ok())jointPanel(c,z,j)}
 }
 function jointAction(c,z,a,k){
   if(a==='finJoint'){
     const from=c.pop.open&&c.q('.finProof')?z.proof:null
     const x=from?.cell?where(z,from.cell.term):selected(z)
     const key=z.packet.fields[k]
     const query=({net:'净利润',cfo:'经营活动产生的现金流量净额',conversion:'净利润',salesCash:'销售商品、提供劳务收到的现金',cashIn:'经营活动现金流入小计',cashOut:'经营活动现金流出小计',impairment:'信用减值损失'})[k]||key?.label||'应收账款'
     const periods=[x,...z.packet.periods.filter(p=>p!==x&&p.report===x.report)].slice(0,3)
     z.joint={query,from,versions:periods.map(p=>p.version),picks:[]}
     return jointRequest(c,z,z.joint,'investReportSearch')
   }
   const j=z.joint
   if(!j||!c.pop.open)return
   if(a==='finJointExit'){
     delete z.joint
     if(j.from)proof(c,z,j.from.key,j.from.ai,j.from.cell)
     else c.pop.close()
     return
   }
   if(j.busy)return
   j.message=''
   if(a==='finJointPage'){
     j.scroll=c.q('.joint-hits')?.scrollTop
     z.back={joint:true}
     return originalPage(c,z,k)
   }
   if(a==='finJointTerm'||a==='finJointFind'){
     if(a==='finJointTerm'){
       const next=j.versions.includes(k)?j.versions.filter(x=>x!==k):[...j.versions,k]
       if(!next.length||next.length>6){toast('请选择一至六份报告。');return}
       j.versions=next
     }
     j.picks=[];j.answer=null;j.preview=null;j.data=null;j.scroll=0
     return jointRequest(c,z,j,'investReportSearch')
   }
   if(j.dirty){toast('关键词已改变，请先重新检索。');return}
   if(a==='finJointPick'){
     if(j.picks.length>=8&&!j.picks.includes(k)){toast('最多选择八条原文。');return}
     j.picks=j.data.hits.filter(x=>j.picks.includes(x.id)!==(x.id===k)).map(x=>x.id)
     j.answer=null;j.preview=null
   }
   if(a==='finJointPreview'&&j.picks.length)return jointRequest(c,z,j,'investJointPreview')
   if(a==='finJointSend')return jointRequest(c,z,j,'investJointGenerate')
   if(a==='finJointEdit')delete j.preview
   jointPanel(c,z,j)
 }
 function financeAction(c,a,k){
   if(!live(c))return false
   const z=study(c),x=selected(z)
   if(z.busy){toast('正在读取财报，请稍候。');return true}
   if(z.labBusy){toast('正在核验资料，请稍候。');return true}
   if(a==='finLabSend'){
     const grant=z.labGrant
     z.labGrant=null
     if(c.pop.open&&grant?.mode===z.mode&&grant.ticket&&grant.node?.isConnected){
       c.pop.close()
       labRequest(c,z,grant.op+'Generate',{...grant.body,ticket:grant.ticket},grant.done)
     }
     return true
   }
   if(a==='finLabBack'){z.labBack?.();return true}
   if(a.startsWith('finCounter')){counterAction(c,z,a,k);return true}
   if(a.startsWith('finPeer')){peerAction(c,z,a,k);return true}
   if(a.startsWith('finJoint')){jointAction(c,z,a,k);return true}
   if(a.startsWith('finVal'))return valAction(c,z,a,k)
   switch(a){
   case 'finCurrent':z.missing=null;z.term='';z.mode='财务透视';break
   case 'finMode':
     z.mode=k;z.issue=0;z.labError=''
     if(k==='同行比较')z.peer=null
     if(k==='反证研究'){z.board=null;z.until='current';z.since=null;z.fromAnswer=null}
     if(k==='管理层'&&z.caseId&&!z.trackId)z.trackId=z.caseId
     if(k==='估值分析')z.error=''
     if(k==='财报对照'&&z.packet?.comparisons?.length)chooseComparison(z,z.caseId||z.packet.comparisons[0].id)
     break
   case 'finRule':z.qualityKey=k;redraw(c);return true
   case 'finRuleProof':{
     const index=x.alerts.findIndex(a=>a.key===k)
     if(index>=0){z.issue=index;proof(c,z,'')}
     return true
   }
   case 'finTrend':z.trendKey=k;redraw(c);return true
   case 'finBasis':z.single=k==='单季拆分';redraw(c);return true
   case 'finCell':{
     const [term,key]=k.split('|')
     proof(c,z,key,false,{term,mode:z.mode==='多期分析'&&z.single?'quarter':'metrics'})
     return true
   }
   case 'finTrackFilter':z.trackFilter=k;z.trackId=null;break
   case 'finTrack':z.trackId=k;break
   case 'finTrackCompare':z.mode='财报对照';chooseComparison(z,k);break
   case 'finTrackReview':z.trackId=k;z.coAnswer=null;z.emptyTrack=null
     request(c,z,'investCommitmentPreview',{snapshot:z.packet.snapshot,focus:k});return true
   case 'finCase':chooseComparison(z,k);break
   case 'finCompareKey':if(z.caseId)z.before=x.prior;z.caseId=null;z.compareKey=k;break
   case 'finBefore':z.before=k;break
   case 'finTerm':z.since=null;z.board=null;z.peer=null;z.labError='';z.term=k;z.issue=0;z.answer=null;z.caseId=null;z.before=null;z.ticket=null;break
   case 'finCoPreview':request(c,z,'investCommitmentPreview',{snapshot:z.packet.snapshot});return true
   case 'finGroup':z.group=k;break
   case 'finIssue':z.issue=+k;break
   case 'finSync':request(c,z,'investStatementSync');return true
   case 'finReload':request(c,z,'investStatements');return true
   case 'finSources':
     c.dialog('原始财报 · '+x.code,`<p>按报告期查找发行人全文。港股年报无法读取时将尝试同一截止日的全年业绩公告。</p>${files(c,z,[x.term,x.prior].filter(Boolean))}`);return true
   case 'finLocate':
     if(c.pop.open)c.pop.close()
     request(c,z,'investStatementLocate',{version:where(z,k).version});return true
   case 'finAIProof':proof(c,z,'',true);return true
   case 'finMetric':case 'finProof':proof(c,z,a==='finMetric'?k:'');return true
   case 'finBack':
     if(z.back.joint&&z.joint)jointPanel(c,z,z.joint)
     else if(z.back.valuation)valProof(c,z,z.back.valuation)
     else proof(c,z,z.back.key,z.back.ai,z.back.cell)
     return true
   case 'finJump':originalPage(c,z,k+c.q('#finPageNum').value);return true
   case 'finPage':originalPage(c,z,k);return true
   case 'finPreview':request(c,z,'investFinancialPreview',{version:x.version,snapshot:z.packet.snapshot});return true
   case 'finSend':
     c.pop.close()
     request(c,z,z.coPreview?'investCommitmentGenerate':'investFinancialGenerate',{version:x.version,snapshot:z.packet.snapshot,ticket:z.ticket,...(z.mode==='管理层'?{focus:z.trackId}:{})})
     z.ticket=null;return true
   default:return false
   }
   if(a==='finIssue')redraw(c,'.finInspect')
   else c.render()
   return true
 }
 function select(c,e){
   c.v.work.event=e;c.v.work.filter='全部';c.go('资讯')
 }
 function feed(c){
   return events(c).slice(0,8).map((e,i)=>c.btn('event',e.date+'　'+html(e.title),i,'note')).join('')||c.btn('page','添加资讯 ↗','资讯','accent')
 }
 function active(c){
   if(c.v.live)return wireState(c).timeline?{e:wireState(c).timeline.target}:wireList(wireState(c))
   const list=events(c).filter(x=>!c.v.work.filter||c.v.work.filter==='全部'||x.kind===c.v.work.filter)
   return {list,e:list.includes(c.v.work.event)?c.v.work.event:list[0]}
 }
 function closeTime(s){return currency(s.code)==='HKD'?'16:00':'15:00'}
 function flags(c){
   const out=[],seen=new Set(),cut=closeTime(c.s)
   const z=wires.get(c.v)
   const chosen=z?.stock===c.s&&z.cut===c.v.cut?z.marker:null
   if(chosen&&c.bars.some(x=>x.date===chosen.date)){seen.add(chosen.date);out.push(chosen)}
   for(const e of events(c)){
     if(e.start)continue
     const at=e.evidence?.revision>1?e.evidence.visible?.slice(0,16).replace('T',' '):e.date+' '+e.time
     const b=at&&c.bars.find(x=>x.date+' '+cut>at)
     if(b&&!seen.has(b.date)&&e.date>=c.bars[0].date){
       seen.add(b.date);out.push({date:b.date,label:e.label,item:e})
     }
   }
   return out
 }
 function windowData({bars,s,v},e){
   const at=e.date+' '+e.time,cut=closeTime(s)
   const i=bars.findIndex(b=>b.date+' '+cut>=at)
   if(i<1||bars[i].date>e.date&&Date.parse(bars[i].date)-Date.parse(e.date)>7*86400000)return null
   const a=bars.slice(Math.max(0,i-22),i+23),base=bars[i-1].close
   const peer=v.pool.find(x=>x.code!==s.code&&currency(x.code)===currency(s.code)&&x.adjust===s.adjust)
   const byDate=new Map(peer?M.historyAt(peer,v.cut).map(b=>[b.date,b.close]):[])
   const other=byDate.get(bars[i-1].date)
   const values=a.map(b=>pct(b.close,base)),ref=other&&a.every(b=>byDate.has(b.date))?a.map(b=>pct(byDate.get(b.date),other)):[]
   return {a,values,ref,peer,index:a.indexOf(bars[i])}
 }
 function eventPlot(c,e){
   if(e.start)return '<div class="empty">累计报表按可见时间收录。请在公司公告中选择实际发布时间，查看事件窗口。</div>'
   const graph=windowData(c,e)
   if(!graph)return '<div class="empty">日线未覆盖该事件或缺少前收盘，无法比较。</div>'
   const {a,values,ref,peer,index}=graph,hi=Math.max(1,...values,...ref),lo=Math.min(-1,...values,...ref)
   const x=i=>i/(a.length-1)*900,y=n=>18+(hi-n)/(hi-lo)*235
   const curve=(arr,color)=>`<polyline points="${arr.map((n,i)=>x(i)+','+y(n)).join(' ')}" stroke="${color}" vector-effect="non-scaling-stroke" stroke-width="2" fill="none"/>`
   return `<div class="comparison"><div class="key"><span class="legend">${html(c.s.name)}　${c.colored(last(values))}</span>${ref.length?`<span class="legend blue">${html(peer.name)}　${c.colored(last(ref))}</span>`:''}<i></i><small>相对事件前收盘</small></div>
    <div class="plot"><svg viewBox="0 0 900 270" preserveAspectRatio="none"><path d="M0 ${y(0)}H900 M${x(index)} 0V270" stroke="#798393" stroke-dasharray="5 5"/>${curve(ref,'var(--ref)')}${curve(values,'var(--a)')}</svg>
    <small style="left:${Math.min(78,x(index)/9)}%">${a[index].date} 首个收盘</small></div>
    <small>${a[0].date}　至　${last(a).date}　·　${c.s.adjust}　·　涨跌同期出现不代表因果关系</small></div>`
 }

 const wires=new WeakMap()
 function wireState(c){
   const rows=records(c)
   let z=wires.get(c.v)
   if(!z||z.stock!==c.s||z.cut!==c.v.cut||z.rows!==rows||z.count!==rows.length){
     z={stock:c.s,cut:c.v.cut,rows,count:rows.length,filter:'全部'}
     wires.set(c.v,z)
   }
   if(c.v.work.event){
     z.id=c.v.work.event.uid;z.filter='全部';z.query=''
     z.expected=c.v.work.event.expected||c.v.work.event.evidence?.version
     if(z.expected&&!z.packet?.groups.some(g=>g.members.some(m=>m.evidence.version===z.expected)))z.packet=null
     z.timeline=null;z.job=null;z.timeBusy=false
     z.pending=c.v.work.event.windowVersion
     if(z.pending)z.packet=null
     delete c.v.work.event
   }
   return z
 }
 function wireCurrent(c,z){
   return c.active()&&c.v.live&&c.v.page==='资讯'&&c.s.code===c.v.code&&c.v.cut===z.cut&&wires.get(c.v)===z
 }
 async function wireLoad(c,z,op='investWire',extra={}){
   if(z.busy||!wireCurrent(c,z)||z.cut&&op!=='investWire')return
   z.busy=op;z.error=''
   if(op!=='investWire')c.render()
   try{
     const request={scene:'invest',code:c.s.code,until:z.cut?M.closeAt(c.s,z.cut):''}
     if(op==='investWireSync'){
       c.v.work.wireNext=Date.now()+601000
       const result=await api(op,{scene:'invest'},c.zone)
       if(!wireCurrent(c,z))return
       toast(`公开源 ${result.success} / ${result.total}　新增或修订 ${result.changed} 条`)
       op='investWire'
     }
     const packet=await api(op,{...request,...extra},c.zone)
     if(wireCurrent(c,z)){
       z.packet=packet
       if(z.returnTime){
         if(wireList(z).e)z.timeline=z.returnTime
         delete z.returnTime
       }
       if(z.pending){
         const version=z.pending;z.pending=null
         openTime(c,z,version,'then')
       }
     }
   }catch(e){if(wireCurrent(c,z))z.error=e.message}
   finally{
     z.busy=''
     if(wireCurrent(c,z))c.render()
   }
 }
 function newsBind(c){
   c.q('.story.chosen')?.scrollIntoView({block:'nearest'})
   if(!c.v.live)return
   const z=wireState(c)
   if(!z.packet&&!z.error&&!z.busy)wireLoad(c,z)
   const input=c.q('#wireQuery')
   if(input)input.onkeydown=e=>{if(e.key==='Enter')wireAction(c,'wireFind')}
   if(!c.v.work.wireAuto||z.cut||z.timeline||z.timeBusy)return
   const t=setInterval(()=>{
     if(!document.hidden&&!c.pop.open&&wireCurrent(c,z)&&!z.busy&&Date.now()>=c.v.work.wireNext)
       wireLoad(c,z,'investWireSync')
   },15000)
   return ()=>clearInterval(t)
 }
 function wireList(z){
   const filter=z.filter
   const list=(z.packet?.groups||[]).filter(g=>
     (filter==='全部'||filter==='本股'&&g.related||filter==='更正'&&g.updated||g.members.some(m=>m.channel===filter))&&
     (!z.query||g.members.some(m=>(m.title+m.source+m.text).toLowerCase().includes(z.query.toLowerCase()))))
   const group=list.find(g=>g.members.some(x=>x.uid===z.id))||(z.expected?null:list[0])
   const e=group?.members.find(x=>x.uid===z.id)||group?.members.find(x=>x.uid===group.id)
   if(z.expected&&e?.evidence?.version!==z.expected)return {list}
   return {group,e,list}
 }
 function wireAction(c,a,k){
   if(!c.v.live)return false
   const z=wireState(c)
   if(!['wireThen','wireLatest'].includes(a)){z.job=null;z.timeBusy=false}
   switch(a){
   case 'wireThen':case 'wireLatest':
     if(!z.busy)openTime(c,z,k,a==='wireThen'?'then':'latest')
     return true
   case 'wireExit':z.timeline=null;z.job=null;z.timeBusy=false;break
   case 'wireK':{
     const r=z.timeline,x=r.graph.points[1]
     const i=c.bars.findIndex(b=>b.date===x.day)
     if(i<0){toast('本机图表未覆盖该交易日。');return true}
     z.marker={date:x.day,label:'事',item:{uid:r.target.uid,windowVersion:r.target.evidence.version}}
     c.v.period='日K';c.v.line=false
     c.v.offset=Math.max(0,Math.min(c.bars.length-c.v.count,c.bars.length-i-Math.ceil(c.v.count/2)))
     c.go('盯盘');return true
   }
   case 'wireLoad':wireLoad(c,z);return true
   case 'wireSync':wireLoad(c,z,'investWireSync');return true
   case 'wireAuto':
     if(z.cut)return true
     c.v.work.wireAuto=!c.v.work.wireAuto
     if(c.v.work.wireAuto&&!c.v.work.wireNext)c.v.work.wireNext=Date.now()+601000
     break
   case 'wireStudy':studyEvent(c,wireList(z).e);return true
   case 'wireFilter':z.expected=null;z.filter=k;break
   case 'wirePick':z.expected=null;z.id=k;break
   case 'wireFind':z.expected=null;z.query=c.q('#wireQuery').value.trim();break
   case 'wireClear':z.query='';break
   case 'wireLink':{
     const {e}=wireList(z)
     if(e?.uid.startsWith('wire-')&&!z.cut&&confirm((e.linked?'解除':'建立')+'与 '+c.s.code+' 的公开资讯关联？关联保存在本机行情库，和持仓无关。'))
       wireLoad(c,z,'investWireLink',{uid:e.uid,version:e.evidence.version,link:!e.linked})
     return true
   }
   case 'wireHealth':
     c.dialog('公开资讯源 · UTC+8',`<p>固定 HTTPS 地址，仅读取公开列表。上游延迟未知。单源最多 32 条，不发送代码、自选或持仓。公司披露请另行同步。</p>
     ${(z.packet?.feeds||[]).map(f=>`<p><b>${html(f.name)}</b>　${html(f.kind)}　${f.count?f.count+' 条':html(f.warning||'未刷新')}<br><small>最近成功　${html(f.good?.slice(0,19).replace('T',' ')||'—')}</small></p>`).join('')}
     <p>每 10 分钟可更新一次。自动更新限本窗口、前台资讯页，不启动后台任务。</p>${c.btn('wireLoad','重读本机快照')}`);return true
   default:return false
   }
   c.render()
   return true
 }

 async function openTime(c,z,version,mode){
   const x=(z.packet?.groups||[]).flatMap(g=>g.members).flatMap(x=>[...x.earlier,x]).find(x=>x.evidence.version===version)
   if(!x){z.error='当前快照未收录此版，请核对原始记录。';c.render();return}
   const job=z.job={}
   z.timeBusy=true;c.render()
   try{
     const r=await api('investEventWindow',{scene:'invest',code:c.s.code,uid:x.uid,version,mode,until:z.cut?M.closeAt(c.s,z.cut):''},c.zone)
     if(!wireCurrent(c,z)||z.job!==job||r.target.evidence.version!==version)return
     z.timeline=r
   }catch(e){if(wireCurrent(c,z)&&z.job===job)toast(e.message)}
   finally{
     if(z.job===job){
       z.timeBusy=false
       if(wireCurrent(c,z))c.render()
     }
   }
 }
 function timePlot(c,r){
   const {points:p,benchmark}=r.graph
   if(!p.length)return `<p class="timeMissing">${!r.related?'此时尚无本股关联，仅保留公共线索。':r.target.start?'累计财报缺少具体交易时点，请选择原始披露。':'当时可见的日线尚未覆盖前收盘和事件后的首个收盘。'}</p>`
   const ref=benchmark==='HSI.HK'?'恒生指数':'沪深 300'
   const aligned=p[0].market!=null
   const all=p.flatMap(x=>[x.change,x.market||0]),lo=Math.min(-.5,...all),hi=Math.max(.5,...all)
   const xx=i=>4+i/(p.length-1)*792,y=n=>11+(hi-n)/(hi-lo)*140
   const line=(k,clr)=>`<polyline points="${p.map((t,i)=>xx(i)+','+y(t[k])).join(' ')}" stroke="var(--${clr})" vector-effect="non-scaling-stroke" fill="none" stroke-width="2"/>`
   const end=last(p)
   return `<div class="timeChart"><header><b class="legend">${html(c.s.name)}　${c.colored(end.change)}</b>
    <b class="legend blue">${ref}　${aligned?c.colored(end.market):'缺少同日行情'}</b>
    <i></i>${r.mode==='latest'?c.btn('wireK','定位日 K ↗','','accent'):''}</header>
    <svg viewBox="0 0 800 160" preserveAspectRatio="none"><path d="M0 ${y(0)}H800 M${xx(1)} 0V160" stroke="var(--dim)" stroke-dasharray="3 5"/>
    ${aligned?line('market','ref'):''}${line('change','a')}</svg>
    <div><small>前收　${p[0].day}</small><small>T　${p[1].day}</small><small>${end.day}　T+${end.step}</small></div>
    <details><summary>${aligned?'相差 '+c.signed(end.gap,' 个百分点')+'　·　':''}逐日核对原值与来源</summary>
    <table><thead><tr><th>日期</th><th>本股</th><th>较前收</th><th>${ref}</th><th>差值 / 百分点</th></tr></thead>
    <tbody>${p.map(x=>`<tr><td>${x.day}</td><td>${c.fmt(x.stock.close,3)}<br><small>${html(x.stock.source)}　${html(x.stock.acquired.slice(0,16))}</small></td><td>${c.colored(x.change)}</td>
      <td>${x.index?c.fmt(x.index.close,3)+'<br><small>'+html(x.index.source)+'　'+html(x.index.acquired.slice(0,16))+'</small>':'—'}</td><td>${c.fmt(x.gap)}</td></tr>`).join('')}</tbody></table></details>
    <small>不复权 · 各自相对事件前收盘，差值为两者涨跌幅之差。最多 21 个可见收盘，缺交易日、除权或停牌可能干扰比较。</small></div>`
 }
 function timeDesk(c,z){
   const r=z.timeline,e=r.target,ver=e.evidence.version,then=r.mode==='then'
   const stamp=t=>html(t.slice(0,16).replace('T',' '))
   return `<main class="wireDesk timeDesk"><header>${c.btn('wireExit','‹ 资讯','','accent')}<em></em><strong>事件时间线</strong>
    <small>${html(c.s.name)}　${c.s.code}</small><i></i>${z.timeBusy?'核对中…':''}
    ${c.btn('wireThen','收录当时',ver,then?'active':'')}${c.btn('wireLatest',z.cut?'截至回放日':'截至当前',ver,then?'':'active')}</header>
    <section class="timeRail scroll"><header><strong>本股前后事件</strong><i></i><small>${r.events.length} 组</small></header>
    <small>截至 ${stamp(r.asOf)}　UTC+8</small>
    ${r.events.map(x=>`<div class="timeItem ${x.selected?'selected':''}"><small>${stamp(x.at)}　${x.selected?'所选事件':x.overlap?'窗口重叠':'在先材料'}</small>
       ${x.selected?`<b>${html(x.title)}</b>`:c.btn('wireThen',html(x.title)+'　↗',x.version,'timeJump')}<details><summary>${html(x.source)} · ${x.count} 份</summary>
       <small>${html(x.version)}<br>可见　${stamp(x.visible)}</small> ${wireUrl(x)}</details></div>`).join('')||'<p>没有同期材料</p>'}</section>
    <section class="wireDetail scroll"><div class="wireLead"><small class="accent">${then?'收录时快照':'后续观察'}　 /　${stamp(r.anchor)}　·　${e.evidence.revision>1?'修订可见':e.evidence.precision==='date'?'发布次日':'发布时间'}</small>
     <h2>${html(e.title)}</h2><p>${html(e.text||'仅有标题，请核对原文。')}</p>
     <small>${html(e.source)}　·　${html(provenance(e))}　${wireUrl(e)}</small>
     <div class="timeNotice">${r.overlap?'截至 '+r.stop+' 的观察窗口另有 '+r.overlap+' 组事件。仅报告共现，不单独归因。':'同日价格变化不能证明事件影响。其他事项及除权可能未收录。'}</div>
     ${timePlot(c,r)}
     <header><strong>影响路径与竞争解释</strong><i></i><small>主题线索　·　待核实</small></header>
     ${r.routes.map(x=>`<div class="timePath"><b>${html(x.topic)}　 /　${html(x.path[0])}</b><p>${html(x.path[1])}　·　${html(x.path[2])}</p></div>`).join('')}
     <small>左侧展示事件前 30 日到 T+5 的资料。收盘不足时最多展示后 8 个自然日，受所选时点限制。个人影响请在「与我有关」解锁查看。</small>
    </div></section></main>`
 }
 function wireDesk(c){
   if(wireState(c).timeline)return timeDesk(c,wireState(c))
   const {btn,s,v}=c,z=wireState(c),{group:g,e,list}=wireList(z)
   const feeds=z.packet?.feeds||[],ok=feeds.filter(f=>f.count).length
   const story=b=>{
     const x=b.members.find(x=>x.uid===b.id)
     const recent=b.members.find(x=>x.uid===b.last)
     return btn('wirePick',`<small>${html(stampWire(recent).replace('T',' '))}　·　${html(b.kind)} ${b.updated?'<b>更新</b>':''}</small>
       <strong>${html(x.title)}</strong><small>${html(x.source)} ${b.related?' · 本股':''}${b.members.length>1?'　/　'+b.members.length+' 份来源':''}</small>`,b.id,'story '+(b===g?'chosen':''))
   }
   const chain=g?.members.flatMap(m=>[...m.earlier,m].map(x=>({x,m})))||[]
   const versions=chain.sort((a,b)=>stampWire(a.x).localeCompare(stampWire(b.x)))
   return `<main class="wireDesk">
    <header><strong>资讯与事件</strong><em></em>${btn('search',c.badge(s)+html(s.name)+'　'+s.code+'　⌄')}<i></i>
      ${z.cut?'<small>回放至 '+z.cut+' · 收盘可见</small>'+btn('live','退出回放','','active'):
        btn('wireHealth',feeds.length?'来源 '+ok+' / '+feeds.length:'来源状态','','dim')+
        btn('wireAuto',v.work.wireAuto?'自动 · 10 分钟':'自动更新 关','',v.work.wireAuto?'active':'dim')+
        btn('wireSync',z.busy==='investWireSync'?'刷新中…':'刷新公开资讯 ↻','','primary')+syncButton(c)+btn('rss','RSS ↗')+btn('addEvent','＋ 录入')}
    </header>
    <section class="wireQueue"><div class="wireForm"><input id="wireQuery" placeholder="搜索标题、摘要和来源" maxlength="60" value="${html(z.query||'')}">${btn('wireFind','搜索','','accent')}${z.query?btn('wireClear','清除'):''}</div>
      <div class="wireFilters">${c.tabs('wireFilter',['全部','本股','更正','公司','财报','订阅','监管','行业','宏观','政策','市场','快讯'],z.filter)}</div>
      <div class="scroll">${z.error?`<p role="alert">${html(z.error)} ${btn('wireLoad','重读本机','','accent')}</p>`:''}
      ${list.map(story).join('')||`<div class="empty">${z.busy?'正在读取…':'未找到匹配材料'}</div>`}</div>
      <div class="wireCount">${list.length} 组　·　最新 300 份个股材料 / 450 份公开资讯</div>
    </section>
    <section class="wireDetail scroll">${e?`<div class="wireLead"><small class="accent">${html(e.channel)}　 /　${html(e.relation||'公共市场')}　 /　${html(release(e))}　UTC+8</small>
      <h2>${html(e.title)}</h2>
      <p>${html(e.text||'仅有标题和发布索引。请核对原文。')}</p>
      <small>${html(e.source)}　·　${e.channel==='公司'&&/^(cn-|hk-)/.test(e.uid)||!e.text?'仅标题，不作正文判断':e.kind==='订阅'?'来源节选，影响待核':'本机材料'}　·　${html(provenance(e))}</small>
      <div class="wireOps">${e.evidence.visible?btn('wireLatest',z.timeBusy?'核对中…':'事件时间线 ↗',e.evidence.version,'primary'):''}${wireUrl(e)}
       ${z.cut?'':(e.uid.startsWith('wire-')?btn('wireLink',e.linked?'解除关联':'关联至 '+s.code,'','active'):'')+
        (s.library?.some(x=>x.uid===e.uid)?btn('pdfCollect','读取 PDF',e.uid,'active'):'')+
        (e.uid.startsWith('manual-')?btn('removeEvent','移除材料'):'')}
       ${matched(c,e)?btn('wireStudy','带入 AI 研究','','active'):''}
       ${g.related?btn('draft','建立跟踪任务','','accent'):''}
       ${e.data?btn('quarter','查看财报 ↗',e.term):btn('page','个股研究 ↗','研究')}</div></div>
      <div class="wirePath"><header><strong>来源与更正</strong><i></i><small>${versions.length} 条记录　·　同题转载待核</small></header>
        ${versions.map(({x,m},i)=>`<div class="wireStep"><small>${html(stampWire(x).replace('T',' '))}</small>
          <div>${btn('wirePick',html(m.source)+'　'+(x===m&&m===e?'● ':''),m.uid,m===e?'accent':'')}
          <small>${x.evidence.revision>1?'同源更新':x.uid===g.id?'主来源':/更正|修订|修訂/.test(x.title)?'关联更正':'同题来源'}　v${x.evidence.revision}</small> ${x.evidence.visible?btn('wireThen','收录当时 ↗',x.evidence.version,'dim'):''}
          <details><summary>${html(x.title)}</summary><p>${html(x.text||'仅有标题')}<br>${html(release(x))}　·　${html(provenance(x))}　${wireUrl(x)}</p></details></div></div>`).join('')}
      </div>
      <div class="wireBlank">${g.related?'在事件时间线查看同期披露、基准与原始收盘。':'市场资讯尚未关联本股，不推断公司影响。'}</div>`:
      z.expected&&z.packet?'<div class="empty" role="status">原披露已换版或不在当前范围，未自动替换。请从左侧重新选择。</div>':
      '<div class="empty">选择一条材料查看来源。公开资讯需要单独刷新。</div>'}</section></main>`
 }
 function wireUrl(e){
   return e.url?`<a href="${html(e.url)}" target="_blank" rel="noopener noreferrer">阅读原文 ↗</a>`:''
 }
 function stampWire(x){
   return (x.evidence.revision>1?x.evidence.acquired?.slice(0,16):x.evidence.published)||'时点未知'
 }
 function news(c){
   if(c.v.live)return wireDesk(c)
   const {btn,tabs,v,s}=c,{list,e}=active(c)
   return `<main class="news"><section><header><strong>资讯与事件</strong><i></i>${syncButton(c)}${btn('rss','订阅读取 ↗','','accent')}${btn('addEvent','＋ 录入')}</header>
   <div class="tabs">${tabs('filter',['全部','财报','公司','行业','订阅'],v.work.filter||'全部')}</div>
   <div class="scroll">${list.map(x=>btn('event',`<small>${x.start?x.term+'　·　累计':html(release(x))}　·　${x.kind}</small><strong>${html(x.title)}</strong><small>${html(x.source)}</small>`,events(c).indexOf(x),'story '+(x===e?'chosen':''))).join('')||'<div class="empty">当前分类暂无材料</div>'}</div></section>
   <section><header>${btn('search',c.badge(s)+html(s.name)+'　'+s.code+'　⌄')}<i></i><small>事件时间 · UTC+8</small></header>
    ${e?`<article><small class="accent">${e.kind}　/　${html(release(e))}　·　${html(e.source)}</small><h2>${html(e.title)}</h2>${revisions(e,v.cut)}<p>${html(e.text||'请查看来源原文')}</p>${e.url?`<a href="${html(e.url)}" target="_blank" rel="noopener noreferrer">阅读原文 ↗</a>`:''} ${v.live&&!v.cut&&s.library.some(x=>x.uid===e.uid)?btn('pdfCollect','读取 PDF',e.uid,'active'):''}</article>
    ${eventPlot(c,e)}
    <article><h4>后续核验</h4><p>对照首次披露与后续修订，检查事件窗口内是否有其他公告、行业波动或除权影响。</p>
    ${btn('draft','建立跟踪任务','','primary')} ${e.data?btn('quarter','查看财报 ↗',e.term,'accent'):btn('page','个股研究 ↗','研究','accent')} ${v.demo||v.cut||e.uid&&!e.uid.startsWith('manual-')?'':btn('removeEvent','移除材料')}</article>`:'<div class="empty">从订阅选择一条资讯，或手动录入公告。</div>'}</section></main>`
 }
 function rss(c){
   if(c.v.cut){toast('请先退出回放，再获取最新资讯。');return}
   const {dialog,btn,q,v}=c
   dialog('读取公开 RSS / Atom',`<p>按需获取，仅读取公开订阅地址，不发送自选和持仓。请使用合法授权的数据源。时间按 UTC+8 展示。</p><input id="url" type="url" placeholder="https://…" value="${html(v.work.url||'')}"><p><input id="domain" placeholder="原文域名，不填则与订阅同域"></p>${btn('fetchFeed','读取最新条目','','primary')}<div class="preview"></div>`)
 }
 async function fetchFeed(c){
   const {q,v}=c,box=q('.preview'),button=q('[data-i=fetchFeed]'),url=q('#url').value.trim()
   if(!box||button.disabled)return
   button.disabled=true;box.textContent='正在读取…'
   try{
     const rows=await api('investFeed',{url,host:q('#domain').value.trim()})
     if(!box.isConnected)return
     v.work.url=url;v.work.inbox=rows
     box.innerHTML=`<p>${rows.length} 条结果。${v.demo?'模拟模式仅预览，导入日线后可关联。':'关联至 '+c.s.code+(v.live?'，保存到本机。':'，仅保留在本窗口。')}</p>`+rows.map((r,i)=>`<p><a href="${html(r.url)}" target="_blank" rel="noopener noreferrer">${html(r.title)} ↗</a>　${v.demo?'':c.btn('attach','关联',i,'accent')}<br><small>${r.at.slice(0,16).replace('T',' ')} · ${html(r.source)}</small></p>`).join('')
   }catch(ex){box.textContent=ex.message}finally{button.disabled=false}
 }
 function action(c,a,k){
   if(a.startsWith('wire'))return wireAction(c,a,k)
   if(a.startsWith('fin'))return financeAction(c,a,k)
   switch(a){
   case 'discloseSync':syncDisclosure(c);break
   case 'report':add(c,true);break
   case 'addEvent':add(c,false);break
   case 'record':record(c);break
   case 'quarter':c.v.work.period=events(c).find(x=>x.term===k);study(c).mode='披露摘要';c.go('研究');break
   case 'disclosure':select(c,events(c).find(x=>x.term===k));break
   case 'event':select(c,events(c)[+k]);break
   case 'filter':c.v.work.filter=k;c.render();break
   case 'removeEvent':{
     const e=active(c).e
     if(e&&!c.v.demo&&confirm('移除这条材料？已存任务不会变化。')){
       const rows=records(c)
       const remove=()=>{
         const i=rows.findIndex(x=>x===e||e.uid&&x.uid===e.uid)
         if(i>=0)rows.splice(i,1)
         if(c.active())c.render()
       }
       if(c.v.live)api('investMaterial',{code:c.s.code,remove:e.uid},c.zone).then(remove).catch(e=>toast(e.message))
       else remove()
     }
     break
   }
   case 'rss':rss(c);break
   case 'fetchFeed':fetchFeed(c);break
   case 'attach':{
     const r=c.v.work.inbox[+k]
     if(!r||c.v.demo)break
     let item=records(c).find(x=>x.url===r.url)
     if(!item){
       item={...r,date:r.at.slice(0,10),time:r.at.slice(11,16),label:'讯',kind:'订阅'}
       if(c.v.live){
         const rows=records(c)
         api('investMaterial',{code:c.s.code,event:item},c.zone).then(x=>{
           if(!rows.some(t=>t.uid===x.uid))rows.push(x)
           if(c.active()&&c.v.code===c.s.code){c.pop.close();select(c,x)}
         }).catch(e=>toast(e.message))
         break
       }
       records(c).push(item)
     }
     c.pop.close();c.v.cut='';select(c,item);break
   }
   default:return false
   }
   return true
 }
 function eventMemo(c){
   const {e}=active(c)
   return e?{title:'事件跟踪',question:'这条披露是否改变原判断？还需要核验哪些材料？',evidence:evidence(c,e),source:e.url||e.source}:{}
 }
 function captureNews(c){
   const z=wireState(c),e=z.timeline?.target||wireList(z).e
   return {id:e?.uid,expected:e?.evidence?.version,filter:z.filter,query:z.query,label:e?.title||'资讯与事件',
     timeline:z.timeline||null,short:'资讯'}
 }
 function restoreNews(c,p){
   wires.delete(c.v)
   const z=wireState(c)
   Object.assign(z,{id:p.id,expected:p.expected,filter:p.filter,query:p.query,returnTime:p.timeline})
 }
 function captureFinance(c){
   const z=study(c),r=selected(z),period=c.v.work.period
   return {label:[z.mode,r?.term,r?.unit].filter(Boolean).join(' · '),mode:z.mode,term:r?.term,
     version:r?.version,before:z.before,caseId:z.caseId,compareKey:z.compareKey,group:z.group,issue:z.issue,
     fromAnswer:z.fromAnswer,claim:z.claim,until:z.until,peerCodes:z.peerCodes,peerMetric:z.peerMetric,peerTab:z.peerTab,scenarioCode:z.scenarioCode,
     trackId:z.trackId,trackFilter:z.trackFilter,qualityKey:z.qualityKey,single:z.single,trendKey:z.trendKey,metric:z.metric,range:z.range,period:period?.uid,stamp:period?.evidence?.version}
 }
 function restoreFinance(c,p){
   const z=study(c)
   Object.assign(z,{mode:p.mode,group:p.group,before:p.before,compareKey:p.compareKey,caseId:p.caseId,
     board:null,since:null,fromAnswer:p.fromAnswer,claim:p.claim,until:p.until,peer:null,labError:'',peerCodes:p.peerCodes,peerMetric:p.peerMetric,peerTab:p.peerTab,scenarioCode:p.scenarioCode,
     trackId:p.trackId,trackFilter:p.trackFilter,qualityKey:p.qualityKey,single:p.single,trendKey:p.trendKey,metric:p.metric,range:p.range,issue:p.issue,ticket:null})
   c.v.work.period=events(c).find(x=>p.period&&x.uid===p.period&&x.evidence?.version===p.stamp)
   z.missing=p.mode==='披露摘要'&&p.period&&!c.v.work.period?p.label:null
   z.target=p.mode!=='披露摘要'&&p.term?p:null
 }
 function applyTarget(c,z){
   if(c.v.work.finTarget){
     const t=c.v.work.finTarget
     delete c.v.work.finTarget
     z.target=null;z.missing=null
     if(t.reportPeers)z.peerCodes=t.reportPeers
     if(t.summary){
       z.mode='披露摘要'
       c.v.work.period=events(c).find(x=>x.term===t.term&&x.evidence?.version===t.version)
       if(!c.v.work.period)z.missing=t.term
       return
     }
     z.board=null;z.until='current';z.claim=t.claim||'collection';z.fromAnswer=t.fromAnswer;z.since=null
     z.labError='';z.peer=null;z.mode=t.mode||'财务透视';z.target=t.term?t:null
   }
   if(!z.target||!z.packet)return
   const t=z.target
   delete z.target
   const row=z.packet.periods.find(x=>x.term===t.term&&(!t.version||x.version===t.version))
   if(!row||t.trackId&&z.mode==='管理层'&&!managementCase(z)){
     z.missing=t.term;z.answer=null
     return
   }
   z.missing=null
   if(z.term!==row.term){z.answer=null;z.ticket=null}
   z.term=row.term
   z.issue=t.issue||0
 }
 function matched(c,e){
   if(!e||c.v.cut||!e.evidence?.version||!e.uid)return
   const doc=c.s.events?.find(x=>x.uid===e.uid&&x.evidence?.version===e.evidence.version)
   return doc&&c.s.research?.items.find(x=>x.uid===doc.uid&&x.version)
 }
 function studyEvent(c,e){
   const ref=matched(c,e)
   if(!ref)return toast('原始材料已变化，请重新核对。')
   const financial=!!e.data
   InvestAI.discover(c,{code:c.s.code,refs:[ref],title:e.title,kind:financial?'财务变化':'公司公告',from:'资讯',
     question:financial?'这期财报发生了哪些变化？哪些科目需要回到原文核对？':'这份披露可能改变哪项判断？请区分已披露事实与仍需补查的证据。'})
 }
 return {reportPeers:c=>study(c).peerCodes||[],captureNews,restoreNews,captureFinance,restoreFinance,newsPending:c=>!wireState(c).packet&&!wireState(c).error,
   financePending:c=>!!study(c).target&&!study(c).error,reportView,bind,memo,news,newsBind,eventMemo,feed,action,events,flags,select,windowData,financials,distribution}
})()
if(typeof module!=='undefined')module.exports=InvestResearch
else{
 Invest.register('研究',{capture:InvestResearch.captureFinance,restore:InvestResearch.restoreFinance,waiting:InvestResearch.financePending,view:InvestResearch.reportView,bind:InvestResearch.bind,memo:InvestResearch.memo,action:InvestResearch.action,feed:InvestResearch.feed})
 Invest.register('资讯',{capture:InvestResearch.captureNews,restore:InvestResearch.restoreNews,waiting:InvestResearch.newsPending,view:InvestResearch.news,bind:InvestResearch.newsBind,memo:InvestResearch.eventMemo,events:InvestResearch.flags,select:(c,flag)=>InvestResearch.select(c,flag.item)})
}
