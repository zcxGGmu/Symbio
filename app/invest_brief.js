'use strict'
const InvestBrief=(()=>{
 const {last,pct}=InvestMarket
 const state=c=>c.v.brief??={index:0,error:'',doc:null}
 const stamp=s=>s.slice(5,16).replace('T','　')
 const label=x=>x.page?'第 '+Number(x.page)+' 页':'日线'
 function issues(c){
   const {btn,v}=c,{doc}=state(c),{day,history}=v.db.daily
   return `<aside class="issues"><header><strong>每日简报</strong><i></i><small>UTC+8</small></header>
    ${btn('bkMine','与我有关 · 解锁查看','','accent')}
    ${btn('briefToday',`<b>${day.slice(5)}　今日扫描</b><small>${v.pool.length} 只标的　/　准备材料</small>`,'','edition '+(!doc?'chosen':''))}
    <header>简报存档<i></i><small>最近 60 期</small></header>
    <div class="scroll">${history.map(x=>btn('briefOpen',`<b>${html(stamp(x.created))}</b><small>${x.count} 个问题　·　${x.files} 份原件</small>`,x.id,'edition '+(x.id===doc?.id?'chosen':''))).join('')||'<p>生成后按时间保存在本机。可回看当时的引用、日线和原件。</p>'}</div>
    ${v.db.daily.clock?btn('briefSettings',v.db.daily.clock.enabled?'●　'+html(v.db.daily.clock.time)+' 自动研读':'设置自动研读','',v.db.daily.clock.enabled?'accent':'active'):''}
    ${btn('database','管理行情库 ↗','','accent')}</aside>`
 }
 function queue(c){
   const {v,btn}=c,{picks}=v.db.daily
   return `<header><b>优先研读</b><i></i><small>近期公告与财报　·　每期最多 5 份</small></header>
    ${picks.map((x,i)=>`<div class="pick"><span>0${i+1}</span><div><b>${html(x.name)}</b>　<small>${html(x.code)}　·　${x.tag}${x.seen?'　·　往期':''}</small>
    <p>${html(x.title)}</p><small>${html(x.date)}　/　${html(x.source)}</small></div>${btn('briefFile',x.file?'原件 ↗':'收录 ↓',i,x.file?'ref':'accent')}</div>`).join('')||'<p>没有近 14 天公告或近 120 天的业绩材料。可先同步披露，再准备简报。</p>'}
    <p>按披露时间、事项类型和个股线索筛选，已研读资料降低优先级。缺少原件时只使用可核验的日线和其他有效材料。</p>`
 }
 function findings(c,d){
   const {btn}=c,b=state(c)
   return `<header><b>优先核验</b><i></i><small>AI 推断待核实　·　选择编号查看依据</small></header>
   ${d.findings.map((x,i)=>{
     const src=d.items.find(item=>item.id===x.refs[0])
     return `<div class="finding ${b.index===i?'selected':''}">
      <div class="dbinfo"><span>0${i+1}</span><b>${html(src.name)}</b><small>${html(src.code)}</small><i></i>
      ${x.refs.map(k=>btn('briefRef',html(k),i+'/'+k,'ref')).join('')}</div>
      <h3>${html(x.fact)}</h3><p>${html(x.why)}</p>
      <div class="probe"><b>待查　</b>${html(x.question)}</div>
      ${btn('briefRef','核对依据 ↗',i+'/'+x.refs[0],'accent')} ${btn('briefTask','转复查任务',i)}
      ${d.audit?btn('bkFromBrief','存为私人假设',i,'accent'):''}
     </div>`
   }).join('')||'<p>本轮没有充分依据提出新的发现。</p>'}
   <p>${d.audit?'已核引用归属与数字原句。表格、OCR 和推断请核原页。':'旧记录，引用口径请复核。'}${d.rejected?'已拦截 '+Number(d.rejected)+' 项与引用原文不符的内容。':''}</p>
   <details><summary>送读范围　·　${d.files.length} 份原件　·　跳过 ${d.missing.length} 份</summary>${scope(d)}</details>`
 }
 function scope(d){
   return d.files.map(x=>`<p>${html(x.title)}<br><small>${x.coverage.pages.length} / ${Number(x.pages)} 页　·　${Number(x.coverage.chars)} 字${x.coverage.partial?'　·　节选':''}</small></p>`).join('')+
     d.missing.map(x=>`<p class="accent">未读　${html(x.title)}</p>`).join('')
 }
 function quotes(c){
   const data=c.v.pool.map(x=>{
     const bars=x.bars,b=last(bars),prior=bars.slice(-21,-1)
     const mean=prior.length===20?prior.reduce((n,t)=>n+t.volume,0)/20:0
     return {x,b,move:pct(b.close,bars.at(-2)?.close),ratio:mean?b.volume/mean:null}
   }).sort((a,b)=>Math.abs(b.move)-Math.abs(a.move))
   return `<header><b>收盘扫描</b><i></i><small>不复权　/　按涨跌幅绝对值</small></header>
    <div class="scanrow"><span>标的</span><span>涨跌幅</span><span>量 / 20 期</span></div>
    ${data.map(({x,b,move,ratio})=>c.btn('briefMarket',`<span>${html(x.name)}<small>${b.date}　·　${html(b.provider)}</small></span>${c.colored(move)}<span class="${ratio>=1.5?'accent':''}">${ratio?c.fmt(ratio)+'×':'—'}</span>`,x.code,'scanrow')).join('')}
    <p>最新交易日可能不同。成交量对比此前 20 期均量，点击标的可看原始日线。</p>`
 }
 function evidence(c,d){
   const {btn}=c,b=state(c),x=d.findings[b.index]
   if(!x)return '<p>本期没有引用。</p>'
   const sources=x.refs.map(k=>d.items.find(t=>t.id===k))
   const active=sources.find(t=>t.id===b.ref)||sources[0]
   const rows=(active.bars||[]).slice().reverse()
   return `<header><b>证据核对</b><i></i><small>问题 0${b.index+1}　/　${sources.length} 条</small></header>
    <div class="citation"><div>${sources.map(t=>btn('briefRef',html(t.id)+' · '+label(t),b.index+'/'+t.id,t===active?'active':'')).join('')}</div>
    <h3>${html(active.title)}</h3><small>${html(active.name)}　·　${html(active.date)}　·　${html(active.source)}</small>
    <blockquote>${html(active.text)}</blockquote>
    ${active.page?`<small>PDF 第 ${Number(active.page)} 页　·　${active.ocr?'OCR · ':''}${html(active.digest.slice(0,12))}</small><p>${btn('briefJump','定位原文 ↗',active.id,'primary')}</p>`:
    `<table><thead><tr><th>日期</th><th>收盘</th><th>成交股数</th></tr></thead><tbody>${rows.map(r=>`<tr><td title="${html(r.provider)}">${html(r.date)}</td><td>${html(r.close)}</td><td>${c.fmt(r.volume,0)}</td></tr>`).join('')}</tbody></table>`}</div>`
 }
 function view(c){
   const {v,btn}=c,{doc:d,error,loading}=state(c),daily=v.db.daily
   const title=d?'AI 投资简报':'今日研究重点'
   const sub=d?html(d.model)+'　·　'+html(stamp(d.created))+(d.automatic?'　·　自动生成':'　·　手动生成'):'本地扫描　·　尚未发送模型'
   const pending=v.reviewBusy==='brief'
   return `<main class="bulletin">${issues(c)}<section class="scroll briefBody">
    <div class="briefTop"><small>${html(d?.day||daily.day)}　 /　 A 股　+　港股</small><h2>${title}</h2>
    <div class="dbinfo"><span>${sub}</span><i></i>${d?btn('briefToday','今日扫描 ↗','','active'):btn('briefPreview',pending?'研读中…':'准备并预览 ↗','','primary')}</div>
    <div class="briefStat"><span><b>${Number(d?.pool??v.pool.length)}</b>股票</span><span><b>${d?.files.length??daily.picks.length}</b>${d?'送读原件':'候选原件'}</span>
    <span><b>${d?.findings.length??daily.picks.filter(x=>x.file).length}</b>${d?'核验问题':'已收录'}</span></div>
    ${d?'':'<p>使用本机最新日线，自动补取候选 PDF 并选段。确认后由 DSH 研读。行情较早时请先更新行情库。</p>'}
    ${!d&&daily.clock?.enabled?'<p class="clockNote">'+html(daily.clock.updated.slice(0,16).replace('T',' ')+'　'+daily.clock.message)+'</p>':''}
    ${d?.incomplete?.length?'<p class="accent">部分来源刷新失败，使用缓存　'+html(d.incomplete.join('、'))+'</p>':''}
    ${error||loading?`<p role="status" class="accent">${html(error||loading)}</p>`:''}</div>
    ${d?findings(c,d):queue(c)}</section>
    <aside class="scroll briefSide">${d?evidence(c,d):quotes(c)}</aside></main>`
 }
 async function run(c,a,k){
   const {v,btn}=c,b=state(c)
   if(b.loading||v.reviewBusy||v.progress||v.reading){toast('请等待当前分析或同步完成。');return}
   const show=()=>c.active()&&v.live&&v.page==='简报'
   b.error=''
   if(a==='briefSend')c.pop.close()
   b.loading=a==='briefOpen'?'正在读取历史简报…':a==='briefSend'?'DSH 正在核对原文与行情…':'正在读取候选公告，核对文件指纹…'
   v.reviewBusy='brief';c.render()
   try{
     if(a==='briefOpen'){
       b.doc=await api('investBriefOpen',{id:k.split('/')[0]},c.zone)
     }else if(a==='briefPreview'){
       await api('investBriefPrepare',{},c.zone)
       const data=await api('investStore',{},c.zone)
       if(!v.live)return
       InvestData.install(c,data)
       if(!show()||c.pop.open)return
       const p=await api('investBriefPreview',{},c.zone)
       if(!show()||c.pop.open)return
       b.ticket=p.ticket
       c.dialog('每日简报　/　发送预览',`<div class="aiPrompt"><small>${html(p.runtime?.model||'DSH')}　·　${p.files.length} 份原件　·　跳过 ${p.missing.length} 份</small>
        <p>仅发送跟踪中的股票名称、代码、日线摘要和所列公开选段。包含自选中隐藏的标的。请核对资料时点及送读范围。</p>
        <details><summary>原件覆盖与缺失清单</summary>${scope(p)}</details><pre>${html(p.prompt)}</pre>
        ${p.ticket?btn('briefSend','确认并生成简报','','primary'):html(p.runtime?.error||'请先配置 DSH')} ${btn('close','取消')}</div>`)
     }else{
       const ticket=b.ticket
       delete b.ticket
       b.doc=await api('investBriefGenerate',{ticket},c.zone)
       const data=await api('investStore',{},c.zone)
       if(v.live)InvestData.install(c,data)
       if(c.active())toast('简报已生成，可逐项核对原始资料。')
     }
     b.index=a==='briefOpen'?Number(k.split('/')[1]||1)-1:0
     b.ref=''
   }catch(e){b.error=e.message;if(c.active())toast(e.message)}
   finally{
     v.reviewBusy='';b.loading=''
     if(show()){c.render();if(b.index)c.q('.finding.selected')?.scrollIntoView({block:'center'})}
   }
 }
 function jump(c,item,task){
   const {v}=c
   const s=v.pool.find(x=>x.code===item.code)
   if(!s&&task){toast('请先在行情库重新跟踪该标的。');return}
   if(s){v.code=s.code;v.offset=0}
   if(task){
     const {row,doc}=task
     const evidence=row.refs.map(k=>{
       const x=doc.items.find(t=>t.id===k)
       return k+'　'+x.title.slice(0,90)+'　'+x.source+'　'+x.date+'\n'+x.text+(x.page?'\n'+x.url+'#page='+x.page:'')
     }).join('\n')
     c.draft({title:'简报复查',snapshot:true,date:doc.day,question:row.question,evidence,
       thesis:'AI 待核验　'+row.fact+'\n'+row.why,source:'本机简报 '+doc.id+'　'+doc.created})
   }else if(item.page||item.uid){
     InvestFilings.open({...c,s:s||c.s},item.file?'pdfOpen':'pdfCollect',item.file||item.uid,item.page||1,item.page?item:null)
   }else c.go('盯盘')
 }
 async function clock(c,a){
   const {v,btn}=c,b=state(c),prev=v.db.daily.clock
   try{
     if(a==='briefSettings'){
       const info=await api('investClockPreview',{},false).catch(e=>({error:e.message}))
       if(!c.active()||v.page!=='简报'||!v.live||c.pop.open)return
       b.route=info.route
       c.dialog('每日简报　/　自动研读',`<div class="clockPanel">
        <div class="dbinfo"><b class="accent">${prev.enabled?'已开启　·　'+html(prev.model):'未开启'}</b><i></i>
        <input type="time" min="17:15" max="23:59" value="${html(prev.time)}" id="briefTime" aria-label="自动简报时间"> UTC+8</div>
        <p>每天在设定时间后检查一次，需 Symbio 保持运行。当晚重新打开可补跑。当日已有简报，或日线未变且没有未读原件时，跳过模型调用。</p>
        <p>自动更新正式库全部跟踪股票的日线与披露，含隐藏标的。收录最多 5 份公开 PDF，每份最多选取 2,350 字。</p>
        <p>开启后无需逐次确认，股票名称、代码、日线摘要和公开选段将发送给当前 DSH 模型，可能产生费用。不会发送个人任务、笔记和持仓。变更模型或服务需重新授权。</p>
        <p>${html(info.error||'本次授权模型　'+info.model)}</p>
        <p class="accent" role="status">${html(prev.message)}</p>
        ${info.route?btn('briefEnable',prev.enabled?'更新授权与时间':'确认开启自动研读','','primary'):''} ${prev.enabled?btn('briefDisable','关闭自动研读','','active'):btn('close','暂不开启')}</div>`)
       return
     }
     const enabled=a==='briefEnable'
     const result=await api('investClockSet',{enabled,time:c.q('#briefTime').value,route:b.route},false)
     v.db.daily.clock=result
     if(c.active()){c.pop.close();c.render();toast(result.message)}
   }catch(e){
     if(c.active()&&c.q('.clockPanel [role=status]'))c.q('.clockPanel [role=status]').textContent=e.message
     else if(c.active())toast(e.message)
   }
 }
 async function check(c){
   const {v}=c
   if(!c.active()||!v.live||v.empty||!v.db||v.cut||v.pending||v.reviewBusy||v.reading||v.progress||v.clockPending||c.pop.open)return
   const d=v.db.daily,old=d.clock
   const sameDay=d.day===new Date(Date.now()+28800000).toISOString().slice(0,10)
   if(!old?.enabled&&sameDay)return
   v.clockPending=true
   try{
     const now=old?.enabled?await api('investClockStatus',{},c.zone):null
     if(sameDay&&now?.updated===old?.updated&&now?.running===old?.running)return
     const data=now?.running?null:await api('investStore',{},c.zone)
     if(!c.active()||!v.live||v.cut||v.reviewBusy||v.progress||v.reading||c.pop.open)return
     if(data){
       InvestData.install(c,data)
       if(data.daily.history[0]?.id&&d.history[0]?.id!==data.daily.history[0].id)toast('新的投资简报已生成，点击「简报」核对原文。')
     }else d.clock=now
     if(!now?.running||v.page==='简报')c.render()
   }catch(e){if(c.active()&&v.page==='简报')toast(e.message)}
   finally{v.clockPending=false}
 }
 function action(c,a,k){
   if(!a.startsWith('brief')||!c.v.live)return false
   const b=state(c),d=b.doc
   switch(a){
   case 'briefSettings':case 'briefEnable':case 'briefDisable':
     if(!c.zone)clock(c,a)
     break
   case 'briefLatest':c.go('简报');run(c,'briefOpen',k);break
   case 'briefToday':b.doc=null;b.error='';c.render();break
   case 'briefOpen':case 'briefPreview':case 'briefSend':run(c,a,k);break
   case 'briefRef':{
     const [index,key]=k.split('/')
     b.index=Number(index);b.ref=key
     const pos=c.q('.briefBody').scrollTop
     c.render();c.q('.briefBody').scrollTop=pos;break
   }
   case 'briefTask':{
     const row=d.findings[Number(k)]
     jump(c,d.items.find(x=>x.id===row.refs[0]),{row,doc:d});break
   }
   case 'briefJump':jump(c,d.items.find(x=>x.id===k));break
   case 'briefMarket':jump(c,{code:k});break
   case 'briefFile':jump(c,c.v.db.daily.picks[Number(k)]);break
   default:return false
   }
   return true
 }
 return {view,action,check}
})()
Invest.register('简报',InvestBrief)
