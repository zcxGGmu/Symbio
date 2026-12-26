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
 function reportView(c){
   const {v,quote,btn,fmt,colored,spark}=c,{e,all,prior}=financials(c)
   const empty=`<div class="empty"><h3>暂无可用财报</h3>${syncButton(c)}<p>不会从股价或成交量推算财报。可录入单季数据，或带着现有行情新建研究任务。</p>${btn('report','＋ 录入财报','','primary')} ${btn('draft','新建研究任务')}</div>`
   if(!e)return `<main class="study">${quote()}${empty}</main>`
   const series=all.filter(x=>x.unit===e.unit)
   const index=series.indexOf(e),start=Math.max(0,Math.min(index-3,series.length-7)),rows=series.slice(start,start+7)
   const hi=Math.max(1,...rows.flatMap(x=>x.data.slice(1))),lo=Math.min(0,...rows.flatMap(x=>x.data.slice(1)))
   const y=n=>(n-lo)/(hi-lo)*90,zero=y(0)
   const [,profit,cash]=e.data
   const growth=i=>prior&&prior.data[i]>0?pct(e.data[i],prior.data[i]):null
   const graph=rows.map(x=>btn('quarter',x.data.slice(1).map((n,i)=>`<b class="column col${i}" style="height:${Math.abs(y(n)-zero)}%;bottom:${Math.min(zero,y(n))}%"><small>${fmt(n,n%1?1:0)}</small></b>`).join('')+`<small>${x.term}</small>`,x.term,x===e?'chosen':'')).join('')
   const ratio=(a,b)=>b>0?fmt(a/b*100)+'%':'—'
   const table=[...money,'净利率','经营现金流 / 利润'].map((label,i)=>`<tr><td>${label}</td>${rows.map(x=>`<td class="${x===e?'chosen':''}">${i<3?fmt(x.data[i]):i===3?ratio(x.data[1],x.data[0]):ratio(x.data[2],x.data[1])}</td>`).join('')}</tr>`).join('')
   return `<main class="study">${quote()}<div class="split">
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
 function select(c,e){
   c.v.work.event=e;c.v.work.filter='全部';c.go('资讯')
 }
 function feed(c){
   return events(c).slice(0,8).map((e,i)=>c.btn('event',e.date+'　'+html(e.title),i,'note')).join('')||c.btn('page','添加资讯 ↗','资讯','accent')
 }
 function active(c){
   const list=events(c).filter(x=>!c.v.work.filter||c.v.work.filter==='全部'||x.kind===c.v.work.filter)
   return {list,e:list.includes(c.v.work.event)?c.v.work.event:list[0]}
 }
 function closeTime(s){return currency(s.code)==='HKD'?'16:00':'15:00'}
 function flags(c){
   const out=[],seen=new Set(),cut=closeTime(c.s)
   for(const e of events(c)){
     if(e.start)continue
     const at=e.date+' '+e.time
     const b=c.bars.find(x=>x.date+' '+cut>=at)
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
 function news(c){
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
   switch(a){
   case 'discloseSync':syncDisclosure(c);break
   case 'report':add(c,true);break
   case 'addEvent':add(c,false);break
   case 'record':record(c);break
   case 'quarter':c.v.work.period=events(c).find(x=>x.term===k);c.go('研究');break
   case 'disclosure':select(c,events(c).find(x=>x.term===k));break
   case 'event':select(c,events(c)[+k]);break
   case 'filter':c.v.work.filter=k;c.render();break
   case 'removeEvent':{
     const e=active(c).e
     if(e&&!c.v.demo&&confirm('移除这条材料？已存任务不会变化。')){
       const rows=records(c)
       const remove=()=>{if(rows.includes(e))rows.splice(rows.indexOf(e),1);if(c.active())c.render()}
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
 return {reportView,memo,news,eventMemo,feed,action,events,flags,select,windowData,financials}
})()
if(typeof module!=='undefined')module.exports=InvestResearch
else{
 Invest.register('研究',{view:InvestResearch.reportView,memo:InvestResearch.memo,action:InvestResearch.action,feed:InvestResearch.feed})
 Invest.register('资讯',{view:InvestResearch.news,bind:c=>{c.q('.story.chosen')?.scrollIntoView({block:'nearest'})},memo:InvestResearch.eventMemo,events:InvestResearch.flags,select:(c,flag)=>InvestResearch.select(c,flag.item)})
}
