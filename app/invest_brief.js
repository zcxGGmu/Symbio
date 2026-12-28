'use strict'
const InvestBrief=(()=>{
 const {last,pct}=InvestMarket
 const state=c=>c.v.brief??={index:0,error:'',doc:null}
 const label=x=>x.page?'第 '+Number(x.page)+' 页':'日线'
 const icon=k=>InvestAI.symbol(k)
 const visibleScope=v=>({codes:v.pool.filter(s=>!v.hidden?.includes(s.code)).map(s=>s.code),limit:5})
 function manual(c){
   return state(c).scope??=visibleScope(c.v)
 }
 function picks(c){
   const {daily}=c.v.db,{codes,limit}=manual(c)
   return (daily.candidates||daily.picks).filter(x=>codes.includes(x.code)).slice(0,limit)
 }
 function panel(c,title,inner,end,drawer=false){
   c.dialog(title,`<div class="mist-panel daily-panel ${drawer?'drawer':''}" data-panel="brief">
     <div class="mist-inner scroll">${inner}</div>
     <div class="mist-end"><span role="status" id="briefNote"></span>${end}</div></div>`)
 }
 function history(c){
   const b=state(c),{btn}=c,list=c.v.db.daily.history
   panel(c,'历史简报',`<div class="mist-context">${icon('archive')}<b>本机存档</b>${c.zone?'练习区':'正式区'}<i></i>最近 60 期</div>
    <div class="daily-list">${list.map(x=>btn('briefOpen',`<span>
     <b>${html(x.day)}　${html(x.created.slice(11,16))}</b>
     <small>${x.automatic?'自动':'手动'} · ${html(x.model)} · ${x.count} 个问题 · ${x.files} 份原件</small></span><i></i>
     ${x.id===b.doc?.id?'阅读中':icon('next')}`,x.id,x.id===b.doc?.id?'active':'')).join('')||
     '<p>还没有简报。生成后可回看当期材料、引用和审阅问题。</p>'}</div>
     <p>时间按 UTC+8 显示。打开存档只读当期资料，不会再次请求模型。</p>`,
     btn('close','返回')+btn('briefToday','准备今日简报','','primary'),true)
 }
 function names(c,codes){
   return codes.map(k=>`<span>${html(c.v.pool.find(s=>s.code===k)?.name||'原证券')}　${html(k)}</span>`).join('')
 }
 function scopeForm(c,auto=false,prev=null){
   const {v,btn}=c,b=state(c),p=v.db.daily.clock
   const config=prev||(auto?p?.scope:null)||(auto?visibleScope(v):manual(c))
   const record=auto&&p.enabled
   const excluded=config.codes.filter(k=>!v.pool.some(s=>s.code===k))
   const days=prev?.days||7
   const options=(n,value,start=1)=>Array.from({length:n},(_,i)=>`<option ${value===i+start?'selected':''}>${i+start}</option>`).join('')
   const menu=`<div class="daily-select"><div class="mist-context"><b>选择证券</b><i></i>
     ${['当前','可见自选','清空'].map(k=>btn('briefSelect',k,k,'accent')).join('')}</div>
     <div class="daily-pool scroll">${v.pool.map(s=>`<label><input type="checkbox" value="${html(s.code)}" ${config.codes.includes(s.code)?'checked':''}>
      <b>${html(s.name)}</b><small>${html(s.code)}</small><i></i>${v.hidden?.includes(s.code)?'已隐藏':s.code.endsWith('.HK')?'港股':'A 股'}</label>`).join('')}</div></div>
     ${excluded.length?'<p class="accent">已移出，请核对范围　'+html(excluded.join('、'))+'</p>':''}
     <div class="mist-row"><b>公开原件上限</b><i></i><select aria-label="原件份数" id="briefCap">${options(6,config.limit,0)}</select> 份</div>
     <small>0 份仅研读日线。每份 PDF 最多节选 2,350 字，缺失原文会标注。</small>`
   const stateText=p?.review?'待重新授权':record?'已开启':'未开启'
   const heading=auto?`<div class="daily-note">
     <b>${icon('daily')} 自动研读 · ${stateText}</b>
     ${p?.scope?`<p>${html(p.time)}　${html(p.model)} · 截至 ${html(p.until)} · 已用 ${Number(p.spent)} / ${Number(p.budget)} 次</p>
      <details><summary>上次确认的证券与范围</summary><div class="daily-names">${names(c,p.scope.codes)}</div>每期最多 ${p.scope.limit} 份原件</details>`:''}
     <p>${html(p?.message||'仅适用于正式区。需 Symbio 保持运行，设置与手动简报相互独立。')}</p></div>
     <div class="daily-controls">
      <label>收盘后 · UTC+8<input id="briefTime" type="time" min="17:15" max="23:59" value="${html(prev?.time||p.time)}"></label>
      <label>授权天数<select id="briefDays">${options(31,days)}</select></label>
      <label>最多调用<select id="briefBudget">${options(days,prev?.budget||Math.min(days,5))}</select></label>
     </div>`:`<p>仅本次手动准备使用。默认选择可见自选，不会更改定时授权。</p>`
   delete b.approval
   panel(c,auto?'自动简报设置':'本次研读范围',heading+menu,
     (record?btn('briefDisable','关闭并撤销','','accent'):btn('close','取消'))+
     btn(auto?'briefPolicy':'briefApply',auto?'核对自动授权':'应用范围','','primary'),true)
   if(auto)c.q('#briefDays').onchange=e=>{
     const n=Number(e.target.value),budget=c.q('#briefBudget')
     budget.innerHTML=options(n,Math.min(n,Number(budget.value)))
   }
 }
 const checks=c=>Array.from(c.q('.daily-pool').querySelectorAll('input'))
 function readScope(c){
   const codes=checks(c).filter(el=>el.checked).map(el=>el.value)
   if(!codes.length){c.q('#briefNote').textContent='请至少选择一只证券';return}
   return {codes,limit:Number(c.q('#briefCap').value)}
 }
 function queue(c){
   const {btn}=c,list=picks(c)
   return `<header><b>优先研读</b><i></i><small>近期公告与财报　·　${list.length} 份</small></header>
    ${list.map((x,i)=>`<div class="pick"><span>0${i+1}</span><div><b>${html(x.name)}</b>　<small>${html(x.code)}　·　${html(x.tag)}${x.seen?'　·　往期':''}</small>
    <p>${html(x.title)}</p><small>${html(x.date)}　/　${html(x.source)}</small></div>${btn('briefFile',x.file?'原件 ↗':'收录 ↓',i,x.file?'ref':'accent')}</div>`).join('')||
    (manual(c).limit?'<p>当前范围没有近 14 天公告或近 120 天业绩材料。可先同步披露，或仅研读日线。</p>':'<p>已选择仅研读日线。本期不收录或发送公告原文。</p>')}
    <p>按披露时间、事项类型和个股线索筛选，已研读资料降低优先级。缺少原件时只使用可核验的日线和其他有效材料。</p>`
 }
 function related(c,d,index){
   const row=d.findings[index],first=d.items.find(x=>x.id===row?.refs[0])
   const s=c.v.pool.find(x=>x.code===first?.code),r=s?.research,lead=r?.lead
   if(!d.audit||!lead||lead.id!==d.id||lead.rank!==index+1||lead.question!==row.question||
      lead.refs.length!==row.refs.length)return
   const refs=lead.refs.map((id,i)=>{
     const item=r.items.find(x=>x.id===id),source=d.items.find(x=>x.id===row.refs[i])
     if(!item||!source||item.uid!==d.id||item.code!==s.code||item.text!==source.text||
        item.digest!==source.digest||item.page!==source.page)return
     return {id,locator:{uid:item.uid,text:item.text,digest:item.digest??null,page:item.page??null}}
   })
   if(refs.every(Boolean))return {code:s.code,title:row.fact,question:row.question,from:'每日简报',refs}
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
      ${btn('briefRef','核对依据 ↗',i+'/'+x.refs[0],'accent')}
      ${related(c,d,i)?btn('briefResearch','带入 AI 研究',i,'active'):''} ${btn('briefTask','转复查任务',i)}
      ${d.audit?btn('bkFromBrief','存为私人假设',i,'accent'):''}
     </div>`
   }).join('')||'<p>本轮没有充分依据提出新的发现。</p>'}
   ${d.rejected?'<p>已拦截 '+Number(d.rejected)+' 项与引用原文不符的内容。</p>':''}
   <details><summary>送读范围　·　${d.files.length} 份原件　·　跳过 ${d.missing.length} 份</summary>${d.scope?`<div class="daily-names">${d.scope.codes.map(k=>`<span>${html(k)}</span>`).join('')}</div>`:''}${scope(d)}</details>`
 }
 function scope(d){
   return d.files.map(x=>`<p>${html(x.title)}<br><small>${x.coverage.pages.length} / ${Number(x.pages)} 页　·　${Number(x.coverage.chars)} 字${x.coverage.partial?'　·　节选':''}</small></p>`).join('')+
     d.missing.map(x=>`<p class="accent">未读　${html(x.title)}</p>`).join('')
 }
 function quotes(c){
   const data=c.v.pool.filter(x=>manual(c).codes.includes(x.code)).map(x=>{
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
 const when=x=>x?x.slice(0,16).replace('T',' '):'时间未核实'
 const iconFor=x=>InvestAI.symbol(({'量价变化':'swap','科目变动':'lab','更正披露':'flag','财务变化':'book','待复核':'shield','AI 简报':'spark','公司公告':'calendar'})[x.kind]||'nodes')
 function investigate(c,x){
   if(x.brief)return c.btn('briefStudy',InvestAI.symbol('spark')+' 带着原文追问',x.id,'primary')
   return x.refs.length?c.btn('briefStudy',InvestAI.symbol('spark')+' 预览研究计划',x.id,'primary'):
     c.btn('briefCheck','核对本机资料 ↗',x.id,'primary')
 }
 function leadCard(c,x){
   const {btn}=c
   return `<section class="find-hero">
     <div class="find-orbit" aria-hidden="true">${InvestAI.symbol(x.brief?'spark':'daily')}</div>
     <div class="find-line">${InvestAI.symbol(x.brief?'spark':'daily')}<b>${x.brief?'AI 今日摘要':x.stale?'本机扫描 · 先补查':'本机扫描 · 优先核对'}</b>
       <span>${html(x.name)}　${html(x.code)}</span></div>
     <h2>${html(x.question)}</h2>
     <p>${x.summary?html(x.summary.fact+' · '+x.summary.why)+'<br>'+html(when(x.summary.created)+'　'+x.summary.model+' · '+x.sources.length+' 条引用'):html(x.title)+'　·　本次尚未发送给 AI'}</p>
     <div class="find-line">${investigate(c,x)}${btn('briefBasis','查看依据',x.id,'active')}${x.brief?btn('briefLatest','原简报 ↗',x.brief):''}</div>
   </section>`
 }
 const priority=x=>['','补查','留意','优先','先核更正'][x.priority]||'待核'
 const openItem=x=>!['已处理','误报','忽略重复'].includes(x.status)
 function matches(x,b,scope){
   return (!b.filter||b.filter==='全部'||b.filter===x.market)&&(!b.follow||x.followed)&&
     (scope==='全部状态'||(scope==='待处理'?openItem(x)&&x.status!=='稍后':scope==='已处理'?!openItem(x):scope===x.status))
 }
 function follow(c,x){
   const name=x.followed?'取消关注':'关注',id=x.followed?'unfollow':'follow'
   return c.btn('briefChange',`<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="${x.followed?'currentColor':'none'}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M12 3l3 6 6.6 1-4.8 4.6 1.2 6.6-6-3.1-6 3.1 1.2-6.6L2.4 10 9 9z"/></svg>`,id+'/'+x.id,'find-star'+(x.followed?' accent':''),name+' · '+x.name+' · '+x.title)
 }
 function line(c,x){
   return `<div class="find-row">${c.btn('briefBasis',`<span class="find-icon">${iconFor(x)}</span>
      <span><span class="find-label">${html(x.kind)}<small>${html(x.name)}　${html(x.code)}</small>
       ${x.status&&x.status!=='未读'?`<small class="find-tag">${html(x.status)}</small>`:''}</span>
      <strong>${html(x.title)}</strong></span>
      <span class="find-rank ${x.stale?'old':x.priority>=3?'first':''}">${x.stale?'待更新':priority(x)}</span>
      <span class="find-at">${html(when(x.published||x.acquired).slice(5,10))}
      <small>${x.copies?.length?'合并 '+x.copies.length+' 条转载':x.previous?.length?'含历史版本':x.sources.length+' 条依据'}</small></span>`,x.id,'find-open')}
      ${follow(c,x)}</div>`
 }
 function view(c){
   const {btn}=c,b=state(c)
   if(b.archive)return archive(c)
   const feed=b.feed,rows=feed?.items||[],filter=b.filter||'全部',status=b.status||'待处理'
   const list=rows.filter(x=>matches(x,b,status)),lead=list.find(openItem)
   const stale=feed?.feeds?.filter(f=>f.stale).length||0
   const count=k=>rows.filter(x=>matches(x,b,k)).length
   const options=['待处理','稍后','已处理','全部状态'].map(k=>btn('briefStatus',k+' '+count(k),k,k===status?'active':'')).join('')
   return `<main class="find-page scroll" data-p1="discover"><div class="find-wrap">
     <div class="find-line find-top">${btn('page','‹　AI 投研','AI 投研')}<i></i>
       ${btn('briefArchive',InvestAI.symbol('archive')+' 历史简报','history')}
       ${btn('page','自选行情 ↗','盯盘')}</div>
     <div class="find-line"><h1>今日发现</h1><i></i><div class="find-filters">${['全部','A 股','港股'].map(k=>
       btn('briefFilter',k,k,k===filter?'active':'')).join('')}
       ${btn('briefFollow',b.follow?'★ 我的关注':'☆ 我的关注','',b.follow?'active':'')}</div></div>
     <div class="find-line find-time"><span>${feed?html(when(feed.asOf))+'　本机核对　·　'+feed.count+' 只自选':'读取本机资料'}</span>
       ${btn('briefRefresh',b.checking?'核对中…':'重新核对','','accent')}<i></i>
       ${feed?btn('briefHealth',stale?stale+' 项来源待更新　›':'数据时效　›','',stale?'find-alert':''):''}</div>
     ${b.notice?`<p class="find-alert" role="alert">${html(b.notice)}${feed?'　保留上次核对结果。':''}</p>`:''}
     ${lead?leadCard(c,lead):list.length?'':`<div class="find-hero" role="status"><h2>${b.checking||!feed&&!b.notice?'正在核对本机资料…':!feed?'暂时无法读取发现':rows.length?'当前筛选下没有发现':'本机暂无符合条件的公开资料'}</h2>
       <p>${rows.length?'已处理的线索可从「全部状态」回看。':'仅查看本机已收录的公开材料。未读取私人账本。'}</p>
       ${rows.length?btn('briefClear','查看全部','','active'):btn('database','查看行情库','','active')}</div>`}
     <div class="find-line find-heading"><h3>研究线索</h3><i></i>${btn('briefArchive','准备每日简报 →','','accent')}</div>
     <div class="find-line find-tabs">${options}</div>
     <div class="find-list">${list.slice(0,b.limit||20).map(x=>line(c,x)).join('')}</div>
     ${list.length>(b.limit||20)?btn('briefMore','显示更多 ↓','','accent'):''}
     <p class="find-caption" role="status">${b.saving?'正在本机保存…':'近 30 日公开事件 · 近 120 日财报 · 本机日线 · 待复核的公开研究'}</p>
   </div></main>`
 }
 function sourceCard(s){
   return `<article><b>${html(s.title)}</b><p>${html(s.text)}</p>
     <small>${html(s.source)}　·　${html(s.version.slice(0,12))}</small>
     <small>${s.title==='上次研究'?'记录':s.inputs?'日线':'披露'}　${html(when(s.published))}　${s.acquired&&s.title!=='上次研究'?'收录　'+html(when(s.acquired)):''}</small>
     ${s.inputs?`<details><summary>核对计算 · ${s.inputs.length} 个输入</summary><p>${html(s.formula)}</p>
      ${s.inputs.map(line=>'<small>'+html(line)+'</small>').join('')}</details>`:''}</article>`
 }
 function math(m){
   if(!m)return ''
   return `<div class="find-math"><div class="find-line"><b>同口径复算</b><i></i><small>${html(m.unit)}</small></div>
     <div class="find-table"><div><span>项目</span><span>${html(m.previous||'无同期')}</span><span>${html(m.current)}</span><span>同比</span></div>
     ${m.rows.map(x=>`<div><b>${html(x.name)}</b><span>${html(String(x.previous??'—'))}</span><span>${html(String(x.current??'—'))}</span>
       <strong title="${html(x.gap)}">${html(x.pct||'不可比')}</strong></div>`).join('')}</div>
     <small>${html(m.formula)}</small>${m.note?'<small>'+html(m.note)+'</small>':''}</div>`
 }
 function basis(c,x){
   const {btn}=c
   const mark=(id,k)=>btn('briefChange',k,id+'/'+x.id,k===x.status?'active':'')
   c.dialog('发现依据',`<div class="mist-panel drawer" data-panel="discovery"><div class="mist-inner scroll">
     <div class="mist-context">${iconFor(x)}<b>${html(x.name)}</b>${html(x.market)} · ${html(x.code)}<i></i>${html(x.kind)}${follow(c,x)}</div>
     <div class="find-why"><div class="find-line"><span class="find-rank ${x.stale?'old':'first'}">${priority(x)}</span><small>${html(x.freshness)}</small></div>
       <h3>${html(x.title)}</h3><p>${html(x.rule)}</p><p>${html(x.reason)}</p></div>
     ${x.summary?'<p class="mist-query"><small>AI 解读 · '+html(x.summary.model)+'</small>'+html(x.summary.why)+'</p>':''}
     ${math(x.metrics)}
     <div class="find-line"><h3>本机依据</h3><i></i>${!x.brief&&x.refs.length&&x.kind!=='待复核'?btn('briefCheck',x.kind==='财务变化'?'财报原值 ↗':x.kind==='量价变化'?'查看行情 ↗':'查看公告 ↗',x.id,'accent'):''}</div><div class="find-docs">${x.sources.map(sourceCard).join('')}</div>
     ${x.previous?.length?`<details class="find-docs"><summary>回看旧版 · ${x.previous.length}</summary>${x.previous.map(sourceCard).join('')}</details>`:x.kind==='更正披露'?'<p>未收录可匹配的旧版，请补查原文。</p>':''}
     ${x.copies?.length?`<details class="find-docs"><summary>已归并的转载 · ${x.copies.length}</summary>${x.copies.map(sourceCard).join('')}</details>`:''}
     <p class="mist-query"><small>建议核查</small>${html(x.question)}</p>
     <small>${x.brief?'原简报引用已复核。':x.refs.length?'预览将选中 '+x.refs.length+' 份可匹配资料，确认授权前不会发送。':'没有可直接带入研究计划的对应材料，须先核对资料。'}</small>
     <div class="find-line find-feedback"><b>本机反馈</b><small>${html(x.status)} · 仅限本版本</small><i></i>
       ${x.status!=='未读'?mark('reset','恢复未读'):''}</div>
     <div class="find-line find-actions">${mark('read','已读')}${mark('later','稍后')}${mark('done','已处理')}
       ${mark('ignore','忽略重复')}${mark('falsePositive','误报')}</div>
    </div><div class="mist-end"><span role="status"></span>${btn('close','返回')}${x.brief?btn('briefLatest','原简报',x.brief):''}${investigate(c,x)}</div></div>`)
 }
 function health(c,b){
   const list=b.feed?.feeds||[]
   c.dialog('来源与时效',`<div class="mist-panel drawer" data-panel="discovery"><div class="mist-inner scroll">
     <div class="mist-context">${InvestAI.symbol('daily')}本机核对 · ${html(when(b.feed.asOf))}<i></i>UTC+8</div>
     <div class="find-why"><h3>数据按各自来源标时</h3><p>重新核对只读取本机。日线按交易日期、资讯按上次成功时间，超过 3 个自然日或最近更新失败时提示补查。休市也可能产生提示。</p></div>
     <h3>自选日线与公开资讯</h3>
     <div class="find-docs">${list.map(f=>`<article><div class="find-line"><b>${html(f.name)}</b><i></i>
       <span class="find-rank ${f.stale?'old':''}">${f.stale?'待更新':f.good?'已收录':'未收录'}</span></div>
       <small>${f.day?'日线 '+html(f.day)+'　':html(f.kind)+'　'}${f.good?'最后成功 '+html(when(f.good)):'暂无成功记录'}</small>
       ${f.warning?`<small>最近尝试 ${html(when(f.at))} · ${html(f.warning)}</small>`:''}</article>`).join('')}</div>
       <p>财报、公告的披露及实际收录时间可在各条发现依据中查看。核对时刻不会替换来源时间。</p>
    </div><div class="mist-end">${c.btn('close','返回','','primary')}</div></div>`)
 }
 function repaint(c){
   const top=c.q?.('.find-page')?.scrollTop||0
   c.render()
   const pane=c.q?.('.find-page')
   if(pane)pane.scrollTop=top
 }
 async function change(c,b,k){
   const [change,id]=k.split('/'),x=b.feed?.items.find(x=>x.id===id)
   if(!x||b.saving||b.checking||b.origin!==c.v.db)return
   const drawer=c.q?.('.mist-panel[data-panel="discovery"]'),before=c.q?.('.mist-inner')?.scrollTop
   const active=()=>c.active()&&c.v.page==='简报'&&!b.archive&&b.origin===c.v.db
   const note=c.q?.('.mist-end [role=status]')
   b.saving=true
   if(note)note.textContent='正在本机保存…'
   try{
     const reply=await api('investDiscoveryFeedback',{scene:'invest',id,revision:x.revision,change},c.zone)
     if(reply.id!==id||reply.code!==x.code||reply.practice!==c.zone)throw Error('未能确认记录，请重新核对。')
     Object.assign(x,{revision:reply.revision,status:reply.status,followed:reply.followed})
     if(!active())return
     if(drawer?.isConnected&&c.pop.open){
       basis(c,x)
       c.q('.mist-inner').scrollTop=before||0
       c.q('.mist-end [role=status]').textContent='已保存在本机 · '+x.status+(x.followed?' · 已关注':'')
     }
   }catch(e){
     if(active()){
       if(note?.isConnected)note.textContent=e.message
       else toast(e.message)
     }
   }finally{
     b.saving=false
     if(active())repaint(c)
   }
 }
 async function refresh(c,b){
   const db=c.v.db,token={}
   b.checking=token;b.origin=db;b.notice=''
   try{
     const data=await api('investDiscover',{scene:'invest'},c.zone)
     if(b.checking===token)b.feed=data
   }catch(e){if(b.checking===token)b.notice=e.message}
   finally{
     if(b.checking===token){
       b.checking=null
       if(c.active()&&c.v.page==='简报'&&!b.archive)c.render()
     }
   }
 }
 function bind(c){
   const b=state(c)
   if(!b.archive&&b.origin!==c.v.db)refresh(c,b)
   return ()=>{
     if(c.v.page!=='简报'||!c.active()){
       if(c.v.page!=='简报')b.archive=false
       b.origin=null;b.checking=null;b.job=null;delete b.grant;delete b.approval
     }
   }
 }
 function cover(day){
   const lines=Array.from({length:20},(_,i)=>`<path d="M 0 ${80+i*4} C 95 ${220-i*6} 138 ${-58+i*5} 248 ${62+i*3} S 382 ${70-i*3} 460 ${4+i*4}"/>`).join('')
   return `<div class="daily-art" aria-hidden="true"><svg viewBox="0 0 450 180" fill="none" stroke="currentColor" stroke-width=".85">${lines}</svg>
    <div><small>${Number(day.slice(5,7))} 月 · 周${'日一二三四五六'[new Date(day+'T12:00:00Z').getUTCDay()]}</small><b>${html(day.slice(-2))}</b></div></div>`
 }
 function archive(c){
   const {v,btn}=c,{doc:d,error,loading}=state(c),daily=v.db.daily,p=daily.clock
   const policy=d?.scope||manual(c),list=picks(c)
   const missing=policy.codes.filter(k=>!v.pool.some(s=>s.code===k))
   const ready=policy.codes.length&&!missing.length
   const day=d?.day||daily.day
   const tag=d?html(d.model)+' · '+(d.automatic?'自动生成':'手动生成')+' · '+html(d.created.slice(11,16)):'本机筛选 · 尚未发送给模型'
   const status=p?.review?'需要复核':p?.running?'检查中':p?.enabled?p.time:'未开启'
   const title=d?(d.findings.length?'本期有 '+d.findings.length+' 个问题值得核对':'本期没有新增问题'):'收盘后，哪些变化值得细看？'
   const sub=d?`覆盖 ${Number(d.pool)} 只证券　·　研读 ${d.files.length} 份原件　·　跳过 ${d.missing.length} 份`:
     `已选 ${policy.codes.length} 只证券　·　${list.length} 份候选原件　·　${list.filter(x=>x.file).length} 份已收录`
   const next=d?btn('briefToday',icon('plus')+'准备今日简报','','primary'):
     (ready?btn('briefPreview','准备并预览'+icon('next'),'','primary'):'')+btn('briefScope',icon('queue')+'研读范围','',ready?'':'primary')
   return `<main class="find-page daily scroll briefBody" data-p1="daily"><div class="find-wrap">
    <div class="find-line find-top">${btn('briefDiscover',icon('back')+'今日发现')}<i></i>
     ${btn('briefHistory',icon('archive')+'历史简报')}
     ${p?btn('briefSettings',icon('daily')+'自动研读 · '+html(status)):btn('briefPractice',icon('daily')+'定时说明')}
     ${btn('bkMine',icon('lock')+'与我有关')}</div>
    <div class="find-line daily-title"><h1>每日简报</h1><span>${html(day)}　/　UTC+8</span><i></i>
     ${btn('database','管理行情库 ↗','','accent')}</div>
    <div class="find-hero">${cover(day)}
     <div class="find-line">${icon(d?'spark':'book')}<b>${d?'AI 研读':'手动简报'}</b><span>${tag}</span></div>
     <h2>${title}</h2><p>${sub}</p>
     <div class="find-line">${loading?`<b role="status">${html(loading)}</b>`:next}</div>
    </div>
    <div class="daily-info">${icon('shield')}<span>${d?(d.audit?'已核引用归属与数字原句。AI 解释和 OCR 内容仍需核对。':'旧记录，请先核对引用。'):
      !ready?'选定证券为空或已移出，请重新选择研读范围。':
      policy.limit?'预览前会尝试收录所选公开原件。确认后才会发送，手动生成只调用一次。':'本次只选日线。预览后单独确认，手动生成只调用一次。'}</span></div>
    ${p?.message?`<div class="daily-status" role="status">${icon('daily')}<span>${html(p.message)}${p.review?'　自动授权已暂停。':''}</span><i></i>${btn('briefSettings','管理授权','','accent')}</div>`:''}
    ${d?.incomplete?.length?`<p class="find-alert">来源更新失败，使用缓存　${html(d.incomplete.join('、'))}</p>`:''}
    ${error?`<div class="daily-status" role="alert">${icon('flag')}${html(error)}<i></i>${btn('briefHistory','查阅存档','','accent')}</div>`:''}
    <div class="daily-columns">
     <section>${d?findings(c,d):queue(c)}</section>
     <aside class="briefSide scroll" tabindex="-1">${d?evidence(c,d):quotes(c)}</aside>
    </div></div></main>`
 }
 function preview(c,p){
   const b=state(c),{btn}=c
   if(p.existing){
     panel(c,'已有相同简报','<p>今天已研读过相同材料，可以直接核对原存档。本次没有调用模型。</p>',
       btn('close','返回')+btn('briefOpen','打开原简报',p.existing,'primary'))
     return
   }
   panel(c,'核对发送内容',`<div id="briefConsent" class="daily-note">
    <b>${icon('spark')} 单次研读　·　${html(p.runtime?.model||'模型不可用')}</b>
    <p>${c.zone?'练习区':'正式区'} · ${p.scope.codes.length} 只证券 · ${p.files.length} 份原件 · 跳过 ${p.missing.length} 份</p>
    <small>确认后调用 1 次，可能产生费用。不改变自动授权。</small></div>
    <h3>发送给模型的公开资料</h3><div class="daily-names">${names(c,p.scope.codes)}</div>
    <p>发送证券名称、代码、日线摘要和所列选段。个人笔记、持仓和复查任务不发送。</p>
    ${p.files.length+p.missing.length?`<details open><summary>原件覆盖与缺失</summary>${scope(p)}</details>`:''}
    <details><summary>查看完整请求 · ${p.prompt.length} 字符</summary><pre>${html(p.prompt)}</pre></details>
    ${!p.ticket?`<p role="alert">${html(p.runtime?.error||'模型未配置，保留本机扫描。')}</p>`:''}`,
    btn('close','取消')+(p.ticket?btn('briefSend','确认生成一次','','primary'):''))
   if(p.ticket)b.approval={ticket:p.ticket,scope:p.scope,node:c.q('#briefConsent'),db:c.v.db}
 }
 async function run(c,a,k){
   const {v}=c,b=state(c)
   if(b.loading||v.reviewBusy||v.progress||v.reading){toast('请等待当前分析或同步完成。');return}
   const approval=b.approval
   delete b.approval
   if(a==='briefSend'&&(!approval?.node?.isConnected||!c.pop.open||v.db!==approval.db||
      !c.active()||v.page!=='简报'||!b.archive))return toast('预览已失效，请重新确认。')
   if(c.pop.open)c.pop.close()
   const original=v.db,job=b.job={},show=()=>b.job===job&&c.active()&&v.live&&v.page==='简报'&&b.archive
   b.error=''
   b.loading=a==='briefOpen'?'正在读取历史简报…':a==='briefSend'?'AI 正在研读公开材料，返回后核对引用…':'正在整理选段，核对文件版本…'
   v.reviewBusy='brief';c.render()
   try{
     let doc
     if(a==='briefOpen'){
       doc=await api('investBriefOpen',{id:k.split('/')[0]},c.zone)
     }else if(a==='briefPreview'){
       const scope=manual(c)
       if(scope.limit){
         await api('investBriefPrepare',{scope},c.zone)
         if(!show()||c.pop.open)return
         const data=await api('investStore',{},c.zone)
         if(!show()||c.pop.open)return
         InvestData.install(c,data)
       }
       if(!show()||c.pop.open)return
       const p=await api('investBriefPreview',{scope},c.zone)
       if(show()&&!c.pop.open)preview(c,p)
       return
     }else{
       const {ticket,scope}=approval
       doc=await api('investBriefGenerate',{ticket,scope},c.zone)
       const daily=original.daily
       if(!daily.history.some(x=>x.id===doc.id)){
         const {id,day,created,model,automatic}=doc
         daily.history.unshift({id,day,created,model,automatic,count:doc.findings.length,files:doc.files.length})
         daily.history.length=Math.min(daily.history.length,60)
       }
       b.origin=null
       if(!show())return
       try{
         const data=await api('investStore',{},c.zone)
         if(!show())return
         InvestData.install(c,data)
       }catch(e){
         if(show())b.error='简报已保存，刷新行情库失败。请重新加载后核对相关线索。'
       }
       if(show())toast('简报已生成，可逐项核对原始资料。')
     }
     if(!show()||c.pop.open)return
     const index=Number(k?.split('/')[1]||1)-1
     if(index&&!doc.findings[index])throw Error('原问题已无法匹配，请从历史简报重新选择。')
     Object.assign(b,{doc,index,ref:''})
   }catch(e){if(show())b.error=e.message}
   finally{
     v.reviewBusy='';b.loading=''
     if(c.active()&&v.page==='简报'){
       c.render()
       if(show()&&b.index)c.q('.finding.selected')?.scrollIntoView({block:'center'})
     }
   }
 }
 function jump(c,item,task){
   const {v}=c
   const s=v.pool.find(x=>x.code===item.code)
   if(!s&&task){toast('请先在行情库重新跟踪该标的。');return}
   if(!task&&!item.page&&!item.uid){
     if(!s)return toast('原证券不在当前自选中。')
     return c.go('盯盘',{code:s.code})
   }
   if(s&&v.code!==s.code){v.code=s.code;v.offset=0}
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
   }
 }
 async function clock(c,a){
   const {v,btn}=c,b=state(c)
   if(c.zone||!c.active()||!c.pop.open||v.page!=='简报'||!b.archive)return
   const node=c.q('#briefNote'),db=v.db
   if(!node||node.dataset.wait&&a!=='briefDisable')return
   const valid=()=>c.active()&&v.page==='简报'&&b.archive&&c.pop.open&&node.isConnected&&db===v.db
   try{
     if(a==='briefPolicy'){
       const scope=readScope(c)
       if(!scope)return
       const body={scope,time:c.q('#briefTime').value,days:Number(c.q('#briefDays').value),budget:Number(c.q('#briefBudget').value)}
       node.dataset.wait='preview';node.textContent='核对模型与授权范围…'
       const proposal=await api('investClockPreview',body,c.zone)
       if(!valid()||node.dataset.wait!=='preview')return
       panel(c,'确认自动研读授权',`<div class="daily-note">
        <b>${icon('shield')} 正式区 · ${html(proposal.model)}</b>
        <p>${html(proposal.start)} 至 ${html(proposal.until)}　·　每天 ${html(proposal.time)} 后</p>
        <small>UTC+8 · 每天最多 1 次 · 本次授权累计最多 ${proposal.budget} 次</small></div>
        <h3>仅这 ${proposal.scope.codes.length} 只证券</h3><div class="daily-names">${names(c,proposal.scope.codes)}</div>
        <p>${scope.limit?'更新日线和披露，每期收录最多 '+scope.limit+' 份公开 PDF，每份节选至多 2,350 字。':'只更新日线，不下载公告。'}后续新增证券不会加入。</p>
        <p>设备需保持运行，当晚重开可补查。没有新资料时跳过。发送名称、代码、日线摘要及公开选段，不含个人笔记和持仓。</p>
        <p>授权后不再逐次询问，可能产生费用。发起请求即占用次数。到期、额度用完或模型变更后需重新核对。撤销不影响已发出的请求。</p>`,
        btn('briefEdit','返回修改')+btn('briefEnable',db.daily.clock.enabled?'替换并重新授权':'确认开启','','primary'))
       b.grant={body,proposal,node:c.q('#briefNote'),db}
       return
     }
     const g=b.grant,enabled=a==='briefEnable'
     if(enabled&&(g?.node!==node||g.db!==db))return
     delete b.grant
     node.dataset.wait='1'
     const payload=enabled?{...g.body,ticket:g.proposal.ticket,route:g.proposal.route,enabled}:{enabled}
     const result=await api('investClockSet',payload,c.zone)
     db.daily.clock=result
     if(valid()){c.pop.close();c.render();toast(result.message)}
   }catch(e){
     if(valid()){
       node.textContent=e.message
       if(a==='briefEnable')c.q('[data-i="briefEnable"]').disabled=true
     }
   }finally{delete node.dataset.wait}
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
     const refreshCode=v.code
     if(data){
       InvestData.install(c,data)
       if(data.daily.history[0]?.id&&d.history[0]?.id!==data.daily.history[0].id)toast('新的投资简报已生成，点击「简报」核对原文。')
     }else d.clock=now
     if(!now?.running||v.page==='简报')c.render({refreshCode})
   }catch(e){if(c.active()&&v.page==='简报')toast(e.message)}
   finally{v.clockPending=false}
 }
 function action(c,a,k){
   if(!a.startsWith('brief')||!c.v.live)return false
   const b=state(c),d=b.doc
   switch(a){
   case 'briefPractice':
     panel(c,'自动简报','<p>练习区仅支持手动简报。正式区可单独选择证券、授权期限和调用上限，默认关闭。</p>',c.btn('close','知道了','','primary'))
     break
   case 'briefSettings':if(!c.zone&&c.v.db.daily.clock)scopeForm(c,true);break
   case 'briefEdit':if(b.grant){scopeForm(c,true,{...b.grant.body,...b.grant.body.scope});delete b.grant}break
   case 'briefPolicy':case 'briefEnable':case 'briefDisable':clock(c,a);break
   case 'briefScope':scopeForm(c);break
   case 'briefSelect':
     for(const input of checks(c))input.checked=k==='当前'?input.value===c.v.code:k==='可见自选'&&!c.v.hidden.includes(input.value)
     break
   case 'briefApply':{
     const scope=readScope(c)
     if(scope){b.scope=scope;b.error='';c.pop.close();c.render()}
     break
   }
   case 'briefHistory':history(c);break
   case 'briefFilter':b.filter=k;b.limit=20;c.render();break
   case 'briefMore':b.limit=(b.limit||20)+20;repaint(c);break
   case 'briefClear':b.limit=20;b.filter='全部';b.status='全部状态';b.follow=false;c.render();break
   case 'briefStatus':b.status=k;b.limit=20;c.render();break
   case 'briefFollow':b.follow=!b.follow;b.limit=20;c.render();break
   case 'briefHealth':health(c,b);break
   case 'briefChange':change(c,b,k);break
   case 'briefRefresh':if(!b.checking&&!b.saving){refresh(c,b);c.render()}break
   case 'briefArchive':
     b.discoveryY=c.q?.('.find-page')?.scrollTop
     b.archive=true
     if(k!=='history'){b.doc=null;b.error=''}
     c.render()
     if(k==='history')history(c)
     break
   case 'briefDiscover':
     b.archive=false;b.job=null;c.render()
     if(b.discoveryY)c.q('.find-page').scrollTop=b.discoveryY
     break
   case 'briefStudy':case 'briefCheck':case 'briefBasis':{
     const row=b.feed?.items.find(x=>x.id===k)
     if(!row||b.origin!==c.v.db||b.checking){toast('资料正在更新，请重新核对。');break}
     if(a==='briefBasis')basis(c,row)
     else if(a==='briefStudy')InvestAI.discover(c,row)
     else locate(c,row)
     break
   }
   case 'briefLatest':
     if(c.v.page==='简报'&&!b.archive)b.discoveryY=c.q('.find-page')?.scrollTop
     c.pop.close();b.archive=true;c.go('简报');run(c,'briefOpen',k)
     break
   case 'briefToday':if(c.pop.open)c.pop.close();b.job=null;b.doc=null;b.error='';c.render();break
   case 'briefOpen':case 'briefPreview':case 'briefSend':run(c,a,k);break
   case 'briefRef':{
     const [index,key]=k.split('/')
     b.index=Number(index);b.ref=key
     const pos=c.q('.briefBody').scrollTop
     c.render();c.q('.briefBody').scrollTop=pos
     const side=c.q('.briefSide')
     side.focus({preventScroll:true})
     side.scrollIntoView({block:'nearest'})
     break
   }
   case 'briefResearch':{
     const row=related(c,d,Number(k))
     if(!row){toast('原材料已变化，请重新核对。');break}
     b.index=Number(k);b.ref=''
     InvestAI.discover(c,row)
     break
   }
   case 'briefTask':{
     const row=d.findings[Number(k)]
     jump(c,d.items.find(x=>x.id===row.refs[0]),{row,doc:d});break
   }
   case 'briefJump':jump(c,d.items.find(x=>x.id===k));break
   case 'briefMarket':jump(c,{code:k});break
   case 'briefFile':jump(c,picks(c)[Number(k)]);break
   default:return false
   }
   return true
 }
 function locate(c,x){
   const page=x.kind==='量价变化'?'盯盘':['财务变化','科目变动'].includes(x.kind)?'研究':'资讯'
   const source=x.sources[0]
   c.visit(page,{code:x.code,prepare:next=>{
     if(page==='资讯')next.v.work.event={uid:source.uid,expected:source.version}
     if(page==='研究')next.v.work.finTarget={term:x.metrics?.current,version:x.kind==='科目变动'?source.version:null}
   }})
 }
 function capture(c){
   const {archive,doc,index,ref,status,follow,filter,limit,scope}=state(c)
   const short=archive?'每日简报':'今日发现'
   return {short,label:short+' · '+(archive&&doc?doc.day:(filter||'全部')+' · '+(status||'待处理')),
     archive,doc,index,ref,status,follow,filter,limit,scope}
 }
 function restore(c,p){
   const {archive,doc,index,ref,status,follow,filter,limit,scope}=p
   Object.assign(state(c),{archive,doc,index,ref,status,follow,filter,limit,scope})
 }
 return {view,bind,action,check,capture,restore,waiting:c=>!!state(c).checking}
})()
Invest.register('简报',InvestBrief)
