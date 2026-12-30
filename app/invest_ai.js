'use strict'
const InvestAI=(()=>{
 const labels={finding:'可以核对的变化',hypothesis:'待验证的解释',counter:'反方观点',test:'下一次如何验证'}
 const tasks=['解释变化','寻找反证','跟踪假设']
 const {last,pct}=InvestMarket
 function current(c){
   const {v,s}=c,r=s.research
   const store=v.work.reviews??=new Map()
   if(!store.has(s.code))store.set(s.code,{task:r.changed?'跟踪假设':'解释变化',question:'',selected:'',ref:''})
   const form=store.get(s.code),previous=r.history.find(x=>x.id===form.selected)||r.history[0]
   const question=form.question||(form.task==='跟踪假设'?'新材料支持还是削弱了上次的假设？请解释变化，并检查上次设定的失效条件。':r.lead?.question||r.question)
   return {r,form,previous,question}
 }
 function queue(c){
   const {v,s,btn,badge}=c
   const list=v.db.agenda?.agenda||[]
   const order=x=>list.findIndex(row=>row.code===x.code)
   const alerts=InvestAlerts.pending(v)
   const lead=x=>alerts.find(a=>a.code===x.code)
   const score=x=>lead(x)?120+lead(x).score:order(x)>=0?100-order(x):x.research.lead?50-x.research.lead.rank:x.research.priority
   const stocks=[...v.pool].sort((a,b)=>score(b)-score(a))
   return `<section class="radar"><header><strong>研究队列</strong><i></i>${v.db.daily.history[0]?.day===v.db.daily.day?btn('briefLatest','● 今日简报',v.db.daily.history[0].id,'accent'):btn('page','每日简报 ↗','简报','accent')}</header>
    <div class="queueHint">${list.length?'AI 议程 · '+list.length+' 个优先问题':stocks[0].research.lead?'今日简报 · 优先核验':'本地扫描 · 复查优先级'}<i></i>${btn('aiAgenda',v.reviewBusy==='agenda'?'分析中…':'✦ 全池研判','','active')}</div>
    ${alerts.length?btn('alertDetail','待核验　'+alerts.length+'　·　'+html(alerts[0].title)+' ↗',alerts[0].id,'alertLead'):''}
    <div class="scroll">${stocks.map(x=>{
      const r=x.research
      return btn('aiSelect',`${badge(x)}<div><b>${html(x.name)}</b><small>${x.code}</small><span>${lead(x)?'● '+html(lead(x).title):order(x)>=0?'✦ '+(order(x)+1)+' · '+html(r.label):r.lead?'简报 '+r.lead.rank+' · '+html(r.label):(r.changed?'新证据 · ':'')+html(r.label)}</span></div>${c.spark(x.bars.slice(-30).map(b=>b.close),'accent')}`,x.code,'candidate '+(x===s?'selected':''))
    }).join('')}</div>
    ${btn('database','管理行情库　↗','','accent')}</section>`
 }
 function trend(c){
   const {s,bars,v,fmt,colored}=c
   const key=s.code.endsWith('.HK')?'HSI.HK':'000300.SH',index=v.db.indices.find(x=>x.code===key)
   const rows=bars.slice(-41)
   if(rows.length<2)return ''
   const match=new Map(index?.bars.map(x=>[x.date,x.close]))
   const a=rows.map(x=>pct(x.close,rows[0].close)),b=rows.every(x=>match.has(x.date))?rows.map(x=>pct(match.get(x.date),match.get(rows[0].date))):[]
   const hi=Math.max(...a,...b),lo=Math.min(...a,...b)
   const y=n=>12+126*(hi-n)/(hi-lo||1)
   const line=arr=>arr.map((n,i)=>700*i/(arr.length-1)+','+y(n)).join(' ')
   return `<div class="aitrend"><div class="key"><span class="legend">${rows.length-1} 期　${colored(last(a))}</span>${b.length?`<span class="legend blue">${html(index.name)}　${colored(last(b))}</span>`:''}<i></i><small>不复权</small></div>
   <svg viewBox="0 0 700 150" preserveAspectRatio="none" aria-label="近期相对起始收盘价变化">
    <defs><linearGradient id="aifade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--a)" stop-opacity=".2"/><stop offset="1" stop-color="var(--a)" stop-opacity=".01"/></linearGradient></defs>
    <path d="M0 ${y(0)}H700" stroke="#555966" stroke-dasharray="4 4"/>
    <polygon points="0,150 ${line(a)} 700,150" fill="url(#aifade)"/>
    <polyline points="${line(b)}" stroke="var(--ref)" stroke-width="1.35" fill="none" vector-effect="non-scaling-stroke"/>
    <polyline points="${line(a)}" stroke="var(--a)" stroke-width="2" fill="none" vector-effect="non-scaling-stroke"/></svg>
    <div class="obsrow"><small>${rows[0].date}</small><small>区间　${fmt(lo)}%　至　${fmt(hi)}%</small><small>${last(rows).date}</small></div></div>`
 }
 function evidence(c){
   const {s,btn,bars}=c,{r}=current(c),price=last(bars)
   const plan=c.v.db.agenda,idea=plan?.agenda.find(x=>x.code===s.code)
   const lead=r.lead
   const suggestion=idea?`<small>✦ AI 议程　/　${html(plan.model)}　${html(plan.created.slice(5,16).replace('T',' '))}</small>
     <h3>${html(idea.question)}</h3><p>${html(idea.reason)}　${idea.refs.map(id=>btn('aiSource',html(id),id,'ref')).join(' ')}</p>
     ${btn('aiAdopt','采用此问题 ↗','','accent')}`:lead?`<small>✦ 今日简报　/　优先核验 0${lead.rank}</small>
     <h3>${html(lead.question)}</h3><p>当时的依据　${lead.refs.map(id=>btn('aiSource',html(id),id,'ref')).join(' ')}</p>
     ${btn('aiIssue','带着证据追问 ↗','','accent')}　${btn('briefLatest','简报详情',lead.id+'/'+lead.rank)}`:`<small>当前线索　/　${html(r.label)}</small><h3>${html(r.question)}</h3>`
   return `<section class="proof scroll">
    <header>${btn('page',c.badge(s)+'<strong>'+html(s.name)+'</strong><small>'+s.code+'</small>','盯盘')}<i></i><strong>${c.fmt(price.close)}</strong><small>${s.currency}</small>${c.colored(pct(price.close,bars.at(-2)?.close))}</header>
    ${trend(c)}<div class="alertFocus">${InvestAlerts.focus(c)}</div><div class="askline">${suggestion}</div>
    ${r.invalidHistory?`<p class="accent">已隔离 ${Number(r.invalidHistory)} 份与证据快照不符的研判，请核对备份。</p>`:''}
    <header><b>本轮证据</b><small>${r.items.length} 条</small><i></i>${btn('pdfList','原文库','','active')}${btn('discloseSync',c.v.reading?'同步中…':'同步披露 ↻','','accent')}</header>
    ${r.items.map(x=>btn('aiSource',`<span>${html(x.id)}</span><div><b>${html(x.title)}</b>　<small>${html(x.date)}　·　${html(x.source)}</small><p>${html(x.text)}</p></div>↗`,x.id,'proofitem')).join('')}
    </section>`
 }
 function response(c,h){
   const {btn}=c
   return `<div class="answer"><small>${html(h.created.slice(0,16).replace('T',' '))}　·　${html(h.model)}　·　${h.audit?'已核引用与数字原句，推断待核验':'旧记录 · 请重新核对引用'}</small>
     <p>${html(h.question)}</p>
     ${Object.entries(labels).map(([key,label])=>{
       const block=h.result[key]
       return `<h4>${label}　${block.refs.map(id=>btn('aiRef',html(id),id,'ref')).join(' ')}</h4><p>${html(block.text)}</p>`
     }).join('')}
     ${btn('aiExpand','展开回答',h.id,'active')} ${btn('aiFollow','继续追问　↗','','accent')} ${btn('aiDraft','转为复查任务','','accent')}</div>`
 }
 function assistant(c){
   const {r,form,previous,question}=current(c),{btn,v}=c
   const stale=previous&&(previous.result.poolVersion&&r.history[0]===previous?r.changed:JSON.stringify(r.items)!==JSON.stringify(previous.items))
   return `<aside class="assistant scroll"><header><strong class="accent">✦　AI 投研</strong><i></i><small>${S.available?'DSH 已配置':'DSH 未配置'}</small></header>
    <div class="compose"><div class="tabs">${c.tabs('aiTask',previous?tasks:tasks.slice(0,2),form.task)}</div>
    ${stale?'<p class="alert">本轮证据与所选历史版本不同。可用「跟踪假设」复核。</p>':''}
    <textarea id="aiQuestion" rows="4" maxlength="500" aria-label="研究问题">${html(question)}</textarea>
    <div class="dbinfo">${btn('aiPreview',v.reviewBusy?'分析中…':'预览并请求分析　↗','','primary')}<i></i>${btn('dsh','AI 会话')}</div>
    <small>仅在确认后发送所列证据与问题。跟踪时附加所选历史判断。</small>
    <p class="alert" role="status">${html(form.error||'')}</p></div>
    <header><b>研判记录</b><i></i>${previous?`<select id="aiVersion" aria-label="历史版本">${r.history.map((x,i)=>`<option value="${html(x.id)}" ${x===previous?'selected':''}>${i===0?'最新 · ':''}${html(x.created.slice(5,16).replace('T',' '))}</option>`).join('')}</select>`:'<small>本机保存</small>'}</header>
    ${previous?response(c,previous):`<div class="guide"><h3>第一轮先查什么？</h3><p>从左侧选择标的，核对中间列的证据。可以修改问题，或切到「寻找反证」写下你的假设。</p><h4>收到分析后</h4><p>逐段打开证据编号，检查推断是否站得住。把值得继续验证的判断转为有复查日的任务。</p>${btn('tasks','查看投资任务 ↗','','accent')}</div>`}</aside>`
 }
 const glyph={
   search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
   check:'M4 12l5 5 11-11',
   next:'M4 12h16m-7-7 7 7-7 7',
   file:'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h6',
   back:'M20 12H4m7-7-7 7 7 7',
   book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
   swap:'M3 7h17l-4-4m5 14H4l4 4',
   nodes:'M9 3h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4M6 16v-4h12v4',
   clip:'M20 11l-8 8a6 6 0 0 1-8-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8',
   arrow:'M12 20V4m-7 7 7-7 7 7',
   spark:'M10 4Q10 12 2 13Q10 14 10 22Q11 14 19 13Q11 12 10 4ZM19 2v6m-3-3h6',
   fold:'M3 4h18v16H3zM10 4v16',
   plus:'M12 4v16M4 12h16',
   daily:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M16 8l-2.5 5.5L8 16l2.5-5.5Z',
   queue:'M9 5h11M9 12h11M9 19h11M3 5h1M3 12h1M3 19h1',
   flag:'M5 21V4q4-2 8 0t7 0v10q-3 2-7 0t-8 0',
   message:'M3 4h18v13H9l-6 4zM7 9h10M7 13h6',
   shield:'M12 2l8 3v6q0 6-8 11-8-5-8-11V5zM9 11l2 2 4-4',
   lab:'M8 3h8M10 3v6l-6 10q-1 2 2 2h12q3 0 2-2L14 9V3M8 14h8',
   archive:'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
   lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
   calendar:'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4M8 14h2'
 }
 const symbol=key=>`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" aria-hidden="true"><path d="${glyph[key]}"/></svg>`
 function recent(v){
   return v.pool.filter(x=>x.research.history.length).sort((a,b)=>
     b.research.history[0].created.localeCompare(a.research.history[0].created)).slice(0,4)
 }
 // Industry topics live independently of the stock hosting the AI view.
 const sector=c=>c.v.chain?.open&&c.v.chain.zone===c.zone&&c.v.chain.host===c.s.code?c.v.chain:null
 const sectorTopic=d=>d.topics.find(x=>x.id===d.id)
 const chainUI=d=>d.views[d.id]??=( {tab:'课题',pick:'',mode:'图谱'} )
 const industryCall=(c,op,args={})=>api((op.startsWith('Relation')?'invest':'investIndustry')+op,{scene:'invest',code:c.s.code,...args},c.zone)
 const pinned=t=>({id:t.id,rev:t.rev})
 const choicesOf=(list,value)=>list.map(([k,n])=>`<option value="${html(k)}" ${value===k?'selected':''}>${html(n)}</option>`).join('')
 function selectTopic(c,d,id){
   d.id=id
   const t=sectorTopic(d)
   if(t){
     const u=chainUI(d)
     if(!t.nodes.some(n=>n.id===u.pick))u.pick=t.nodes[0].id
     if(links(t).length&&!links(t).some(e=>e.id===u.edge)){
       const e=links(t)[0];u.edge=e.id;u.pick=e.b
     }
     if(u.tab==='事件推演')return loadImpact(c,d,t,u)
     if(u.tab==='行业对照')return loadComparison(c,d,t,u)
     if(links(t).length&&u.tab==='产业链')checkEdges(c,d,t,u)
   }
   c.render()
 }
 function applyTopic(c,d,t){
   const i=d.topics.findIndex(x=>x.id===t.id)
   if(i<0)d.topics.unshift(t)
   else d.topics[i]=t
   return selectTopic(c,d,t.id)
 }
 async function openIndustry(c,question=''){
   const wait=panel(c,'sector','产业链研究',tip('正在读取本机行业课题…'),c.btn('close','取消'))
   try{
     const data=await industryCall(c,'Read')
     if(!wait.valid()||data.practice!==c.zone)return
     const prior=c.v.chain?.zone===c.zone?c.v.chain:null,topics=data.topics
     const d={parent:sector(c)?.parent||c.readPosition?.(),host:c.s.code,zone:c.zone,topics,day:data.day,request:0,views:prior?.views||{},open:true}
     const matched=question&&topics.find(t=>question.includes(t.title))
     const t=matched||topics.find(t=>t.id===prior?.id&&(prior.host===d.host||t.nodes.some(n=>n.code===d.host)))||
       topics.find(t=>t.nodes.some(n=>n.code===d.host))||topics[0]
     c.pop.close();c.v.chain=d
     selectTopic(c,d,t?.id)
     if(question)sectorEditor(c,d,matched||null,question)
   }catch(e){if(wait.valid())c.pop.close();throw e}
 }
 function sectorEditor(c,d,t,question='',seed=null){
   const pool=c.v.pool.filter(s=>s.kind!=='index').map(s=>[s.code,s.name+' · '+s.code])
   for(const n of t?.nodes||seed?.nodes||[])if(!pool.some(([code])=>n.code===code))pool.push([n.code,n.name+' · '+n.code+' · 已移出'])
   const types=['行业','技术','产品','政策','主题'].map(x=>[x,x])
   const stages=['上游','中游','下游'].map(x=>[x,x])
   const line=(n={})=>`<div class="sc-line">
     <select aria-label="上市公司">${choicesOf(pool,n.code||d.host)}</select>
     <select aria-label="产业环节">${choicesOf(stages,n.stage||'中游')}</select>
     <input aria-label="产品或环节" placeholder="产品或环节" maxlength="40" value="${html(n.role||'')}">
     ${c.btn('aiSectorRemove','×','','','移除环节')}</div>`
   const form=panel(c,'sector',t?'编辑行业课题':'新建行业课题',`<div class="sc-edit">
     <div class="sc-title"><label>课题类型<select id="scKind">${choicesOf(types,t?.kind)}</select></label>
     <label>课题名称<input id="scTitle" maxlength="48" value="${html(t?.title||'')}" placeholder="例如，光学制造"></label></div>
     <label>研究问题<textarea id="scQuestion" maxlength="350" placeholder="想核实哪项需求、技术或政策变化？">${html(question||t?.question||'')}</textarea></label>
     <div class="mist-row"><b>公司与产业环节</b><i></i>${c.btn('aiSectorAdd','＋ 添加环节','','accent')}</div>
     ${seed?tip('沿用「'+html(seed.title)+'」v'+seed.rev+' 的成员新建独立课题，原课题不变。'):''}
     <div id="scNodes">${(t?.nodes||seed?.nodes||[{}]).map(line).join('')}</div>
     ${tip('本机公开研究档案。请勿填写账户或持仓。企业归类只定义研究范围，交易关系需单独核查。')}</div>`,
     c.btn('close','取消')+command(c,'persist','保存课题','primary'),async()=>{
       if(form.busy)return
       const get=k=>c.q('#sc'+k).value.trim()
       const nodes=Array.from(c.q('#scNodes').children,r=>({code:r.children[0].value,stage:r.children[1].value,role:r.children[2].value}))
       form.busy=true
       try{
         const saved=await industryCall(c,'Save',{id:t?.id||'',rev:t?.rev||0,title:get('Title'),kind:get('Kind'),question:get('Question'),nodes})
         if(form.valid()&&sector(c)===d){c.pop.close();applyTopic(c,d,saved)}
       }catch(e){if(form.valid())c.q('.mist-end [role=status]').textContent=e.message}
       finally{form.busy=false}
     })
   const list=c.q('#scNodes')
   list.onclick=e=>{e.target.closest('[data-i=aiSectorRemove]')?.closest('.sc-line')?.remove()}
   c.q('[data-i=aiSectorAdd]').onclick=()=>{
     if(list.children.length>=24)return toast('最多 24 个企业环节。')
     list.insertAdjacentHTML('beforeend',line());list.lastElementChild.firstElementChild.focus()
   }
   c.q('#scTitle').focus()
 }
 const frame={
   '需求':'客户验收节奏与在手订单能否相互印证？',
   '供给':'产能、交付及批量供货分别处于什么阶段？',
   '技术':'样品验证与量产之间还有哪些工艺限制？',
   '竞争':'可替代产品、客户选择与竞争格局如何变化？',
   '政策':'适用范围、执行日期与企业披露是否一致？'
 }
 const firm=(t,code)=>t.nodes.find(n=>n.code===code)?.name||code
 const pinLabel=x=>[x.source,x.date,x.file?'第 '+x.page+' 页':x.index?'仅标题':'披露摘录','v'+x.revision].join('　·　')
 function sectorPin(c,t,x,id,tools=''){
   return `<div class="sc-pin"><div class="mist-row"><span class="vol-tag">${html(id)}</span><b>${html(x.title)}</b><i></i>
     ${tools}</div><p>${html(x.text)}</p><div class="mist-row"><small>${html(x.code+'　·　'+pinLabel(x))}</small>
     ${x.ocr?'<small>OCR 待核</small>':''}
     ${x.file?c.btn('aiSectorPDF','核对原页 ↗',x.id,'accent'):''}</div>
     <details><summary>来源与版本</summary>可见时间　${html(folioTime(x.visible))}<br>披露　${html(x.uid)}　/　${html(x.version)}
     ${x.file?'<br>原件　'+html(x.digest)+'　·　段落偏移 '+x.offset:''}</details></div>`
 }
 function reviewedPath(path){
   if(!path)return ''
   return `<div class="sc-snapshot">核查对象　${html(path.target)}
     ${path.steps.map(h=>`<small>${html(h.origin+' → '+h.destination+'　·　'+h.kind+'　·　'+h.status+(h.reverse?'　·　逆向回查':''))}<br>
       ${html(h.since+' 起　'+(h.until?'至 '+h.until:'期限待核')+'　 /　'+(h.sources.join('、')||'缺少原文'))}</small>`).join('')}</div>`
 }
 function inquiryPreview(p){
   const x=p.packet
   if(!x)return `<pre>${html(p.prompt)}</pre>`
   return `<div class="sc-scope"><b>${html(x.title+'　/　'+x.chapter)}</b><p>${html(x.question)}</p>
     ${reviewedPath(x.path)}
     ${x.materials.map(m=>`<article><b>${html(m.id+'　'+m.title)}</b><small>${html(m.code+'　·　'+m.date+'　·　'+m.source)}</small>${html(m.text)}</article>`).join('')}</div>
     <p>只发送本次预览的课题、核查要求和公开材料。组合及个人判断不随附。</p>
     <details><summary>查看完整发送文本</summary><pre>${html(p.prompt)}</pre></details>`
 }
 function inquiryCard(c,t,r){
   return `<div class="sc-ai" tabindex="-1" aria-label="AI 核查记录"><div class="mist-row">${symbol('spark')}<b>AI 核查记录　·　${html(r.chapter)}</b>
     <i></i><small>${html(r.model)}　·　${html(folioTime(r.at))}</small></div>
     <div class="sc-steps">01　回查原文　 →　 02　授权研读　 →　 03　核对引用编号</div>
     <p><b>核查</b>${html(r.result.check)}</p><p><b>反证</b>${html(r.result.counter)}</p>
     <small>供进一步核实　·　按研读时的材料保存</small>
     ${r.path?`<details><summary>当时路径与全部 ${r.items.length} 条材料</summary>${reviewedPath(r.path)}
       ${r.items.map((x,i)=>sectorPin(c,t,x,'E'+(i+1))).join('')}</details>`:''}
     <div class="mist-row">${r.result.refs.map(id=>c.btn('aiSectorCitation',id+'　'+html(r.items[Number(id.slice(1))-1].title),t.inquiries.indexOf(r)+'/'+id,'active')).join('')}</div></div>`
 }
 function chapterPage(c,t,u){
   const k=u.chapter||'需求',refs=t.chapters?.[k]||[]
   const inquiries=(t.inquiries||[]).filter(r=>r.chapter===k).reverse()
   return `<div class="sc-sections"><div class="sc-menu">${Object.keys(frame).map((s,i)=>c.btn('aiSectorChapter',
     `<small>0${i+1}</small>${s}<i></i><small>${t.chapters?.[s]?.length||'待补'}</small>`,s,k===s?'active':'')).join('')}</div>
     <div class="sc-card"><div class="mist-row vol-kicker"><b>${k}　/　核查问题</b><i></i>
       ${c.btn('aiSectorMaterials',symbol('clip')+'选择材料',k,'active')}</div><h3>${frame[k]}</h3>
       <small>研究模板　·　仅提供核查方向</small>
       ${refs.length?`<div class="sc-references">${refs.map((ref,i)=>sectorPin(c,t,t.sources[ref],'0'+(i+1),
         c.btn('aiSectorUnpin','移除',ref,'accent'))).join('')}</div>`:tip('本章还没有选入披露或原页。补充材料后才能请 AI 核查。')}
       ${refs.length?`<div class="mist-row sc-controls"><small>先勾选要发送的原文</small><i></i>${c.btn('aiSectorAsk',symbol('spark')+'AI 核查',k,'primary')}</div>`:''}
       ${inquiries.map(r=>inquiryCard(c,t,r)).join('')}</div></div>`
 }
 async function sectorRead(c,d,t,op,args={}){
   const scope=c.v.mistPanel
   let data
   try{data=await industryCall(c,op,{...pinned(t),...args})}
   catch(e){
     if(['Preview','Materials'].includes(op)&&scope?.valid())c.pop.close()
     throw e
   }
   if(!c.active()||c.v.page!=='AI 投研'||sector(c)!==d||sectorTopic(d)!==t)return null
   return data
 }
 async function sectorMaterials(c,d,t,chapter){
   const wait=panel(c,'sector','选择'+chapter+'材料',tip('核对当前披露版本…'),c.btn('close','取消'))
   const data=await sectorRead(c,d,t,'Materials')
   if(!wait.valid()||!data)return
   const pins=t.chapters?.[chapter]||[],options=data.docs.map((x,i)=>[String(i),x.title+(x.file?' · PDF':' · 披露')])
   if(!options.length)return panel(c,'sector','材料待补',tip('尚无已入库的公司披露，请先在资讯或原文库收录。'),c.btn('close','返回'))
   const form=panel(c,'sector',chapter+' · 选取原文',`<div class="sc-edit">
     <label>当前课题的公司披露<select id="scDoc">${choicesOf(options,'0')}</select></label><div id="scExtract"></div></div>`,
     c.btn('close','取消')+command(c,'pin','加入本章','primary'),async()=>{
       const item=rows[Number(c.q('#scPart')?.value)]
       if(!item||form.busy)return
       form.busy=true
       try{
         const updated=await sectorRead(c,d,t,'Pin',{key:item.key,page:item.page||0,chapter,ref:item.id})
         if(form.valid()&&updated){c.pop.close();applyTopic(c,d,updated)}
       }finally{form.busy=false}
     })
   let rows=[],seq=0
   const q=c.q,select=q('#scDoc'),slot=q('#scExtract')
   async function read(doc,page){
     const ticket=++seq
     rows=[];slot.innerHTML=tip('正在定位披露…')
     try{
       const r=await sectorRead(c,d,t,'Page',{key:doc.key,page})
       if(!r||!form.valid()||seq!==ticket)return
       rows=r.items.filter(x=>!pins.includes(x.id))
       slot.innerHTML=(doc.file?`<label>原件页码　/　${doc.pages}<input type="number" id="scPage" value="${page}" min="1" max="${doc.pages}"></label>`:'')+
         (rows.length?`<select id="scPart" aria-label="原文段落">${choicesOf(rows.map((x,i)=>[String(i),'片段 '+(i+1)+'　'+x.text.slice(0,30)]),'0')}</select><div id="scSample"></div>`:tip('本页没有可添加的段落，或材料已经选入。'))
       if(doc.file)q('#scPage').onchange=e=>read(doc,Number(e.target.value))
       if(rows.length){
         const pick=q('#scPart')
         pick.onchange=()=>{const x=rows[Number(pick.value)];q('#scSample').innerHTML=`<p>${html(x.text)}</p><small>${html(x.code+' · '+pinLabel(x))}</small>`}
         pick.onchange()
       }
     }catch(e){if(form.valid()&&seq===ticket)slot.innerHTML=tip(html(e.message),true)}
   }
   select.onchange=()=>{const doc=data.docs[Number(select.value)];return read(doc,doc.file?1:0)}
   await select.onchange()
 }
 async function chooseInquiry(c,d,t,chapter){
   const wait=panel(c,'sector','核对材料',tip('比对当前披露及原件…'),c.btn('close','取消'))
   const data=await sectorRead(c,d,t,'Materials')
   if(!wait.valid()||!data)return
   const refs=t.chapters[chapter],usable=refs.filter(x=>data.current.includes(x)&&!t.sources[x].index&&!t.sources[x].ocr)
   const form=panel(c,'sector','选择 AI 核查依据',`<div class="sc-checks">${refs.map(ref=>{
     const x=t.sources[ref],ok=usable.includes(ref)
     return `<label><input type="checkbox" value="${ref}" ${ok?'checked':'disabled'}><span><b>${html(x.title)}</b>
       <small>${ok?html(pinLabel(x)):'标题、OCR、原件缺失或已更正，需重新选材'}</small>${html(x.text)}</span></label>`
   }).join('')}</div>`+tip('最多选 8 项。行业问题和选中原文会进入授权预览，未发送给模型。'),
   c.btn('close','取消')+(usable.length?command(c,'preview','核对发送范围','primary'):''),()=>{
     const ids=Array.from(form.node.querySelectorAll('input:checked'),x=>x.value)
     if(!ids.length||ids.length>8)throw Error('请选择 1 至 8 项原文。')
     return previewInquiry(c,d,t,{chapter,refs:ids})
   })
 }
 async function previewInquiry(c,d,t,args){
   const wait=panel(c,'sector','核对授权',tip('重新读取原件和模型配置…'),c.btn('close','取消'))
   const p=await sectorRead(c,d,t,'Preview',args)
   if(!wait.valid()||!p)return
   const route=p.runtime||{}
   const auth=panel(c,'sector','AI 行业研究 · 发送预览',`<div class="sc-preview"><b>${html(route.model||'未配置')}　·　${html(route.provider||'')}</b>
     <p>${html(route.host||route.error||'')}</p><p>${html(p.instructions||'')}</p>${inquiryPreview(p)}</div>`,
     c.btn('close','取消')+(p.ticket?command(c,'send','确认并核查一次','primary'):''),async()=>{
       if(auth.busy)return
       auth.busy=true
       const progress=panel(c,'sector','AI 行业核查',`<div class="sc-ai"><b>${symbol('spark')}　${html(t.title)} · ${html(args.chapter)}</b>
          <p>01　已核对选材与版本</p><p>02　已提交授权，等待模型返回</p><p>03　待校验引用与原件版本</p></div>`+
          tip('关闭仅收起界面。已提交的请求可能继续执行并保存核查记录。'),c.btn('close','收起'))
       try{
         const updated=await sectorRead(c,d,t,'Generate',{...args,ticket:p.ticket})
         if(progress.valid()&&updated){
           c.pop.close()
           await applyTopic(c,d,updated)
           if(sector(c)===d&&sectorTopic(d)===updated&&c.v.page==='AI 投研'){
             const result=c.q('.sc-scroll .sc-ai')
             result?.focus({preventScroll:true})
             result?.scrollIntoView({block:'nearest'})
           }
         }
       }catch(e){if(progress.valid())panel(c,'sector','未保存核查结果',tip(html(e.message),true),c.btn('close','返回'))}
     })
 }
 const member=(t,id)=>t.nodes.find(n=>n.id===id)
 const links=t=>t.edges||[]
 const edgeState=(u,e)=>u.states?.[e.id]||'待核对'
 const known=(u,e)=>edgeState(u,e)==='原文支持'
 const pair=(t,e)=>member(t,e.a).name+' → '+member(t,e.b).name
 function paintSector(c,focus=''){
   const y=c.q('.sc-scroll')?.scrollTop||0
   c.render()
   const body=c.q('.sc-scroll')
   if(body)body.scrollTop=y
   if(focus)c.q(focus)?.focus({preventScroll:true})
 }
 async function checkEdges(c,d,t,u){
   const id=++d.request
   delete u.states
   if(!links(t).length)return
   try{
     const res=await sectorRead(c,d,t,'RelationRead')
     if(res&&d.request===id&&res.rev===t.rev){u.states=res.states;paintSector(c)}
   }catch(e){if(sector(c)===d)toast(e.message)}
 }
 function stageMark(stage){
   const shape=stage==='上游'?'<path d="M5 25l19 10 19-10M5 33l19 10 19-10"/><path d="M5 16 24 6l19 10-19 10z" fill="currentColor" fill-opacity=".15"/>':
    stage==='中游'?'<ellipse cx="18" cy="24" rx="9" ry="16" fill="currentColor" fill-opacity=".11"/><ellipse cx="30" cy="24" rx="9" ry="16"/><path d="M18 8h12M18 40h12M3 24h42" stroke-dasharray="4 3"/>':
    '<rect x="5" y="7" width="38" height="30" rx="6"/><circle cx="24" cy="22" r="9" fill="currentColor" fill-opacity=".1"/><circle cx="24" cy="22" r="4"/><path d="M16 42h16M10 13h3"/>'
   return `<svg viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`
 }
 function edgeRoute(t,e){
   const left=links(t).find(x=>x.b===e.a&&x.a!==e.b)
   const right=links(t).find(x=>x.a===e.b&&x.b!==e.a)
   return left?[left,e]:right?[e,right]:[e]
 }
 function graphPage(c,t,u){
   const {btn}=c,edges=links(t),sel=edges.find(e=>e.id===u.edge)||edges[0]
   const head=`<div class="mist-row sc-graph-head"><b>${symbol('nodes')}　产业路径</b><i></i>${btn('aiSectorLink','＋ 关联企业','','accent')}
     <div class="sc-segment">${['图谱','关系列表'].map(x=>btn('aiSectorMode',x,x,u.mode===x?'active':'')).join('')}</div></div>`
   if(!sel)return `<div class="sc-card">${head}${tip('尚未建立连线。请先选入原文，再核实关系。资料不足时可以记录为待核。')}</div>${sectorOverview(c,t,u)}`
   const path=edgeRoute(t,sel)
   const nodes=[path[0].a,...path.map(x=>x.b)]
   const node=(n,i)=>btn('aiSectorNode',`<span>${html(n.stage)}　/　0${i+1}</span>${stageMark(n.stage)}
     <b>${html(n.role)}</b><span>${html(n.name)}</span><small>${html(n.code)}</small>`,n.id,'sc-node '+(u.pick===n.id?'chosen':''))
   const bridge=x=>btn('aiSectorEdge',`<span>${html(x.kind)}</span><div></div><small>${html(edgeState(u,x))}</small>`,x.id,
     'sc-bridge '+(known(u,x)?'solid':'dotted')+(x===sel?' chosen':''),pair(t,x)+' · '+edgeState(u,x))
   const map=`<div class="sc-canvas"><div class="sc-flow">${nodes.map((id,i)=>node(member(t,id),i)+(path[i]?bridge(path[i]):'')).join('')}</div></div>`
   const list=`<div class="sc-list">${edges.map(e=>btn('aiSectorEdge',`<strong>${html(pair(t,e))}</strong><span>${html(e.kind)}　·　${e.refs.length} 条材料</span>
      <small class="sc-status ${known(u,e)?'good':''}">${html(edgeState(u,e))}</small>`,e.id,e===sel?'active':'')).join('')}</div>`
   const current=[sel.a,sel.b].includes(u.pick)?member(t,u.pick):member(t,sel.b)
   return `<div class="sc-card sc-graph">${head}
      ${u.mode==='图谱'?map:list}
      <div class="mist-row sc-legend"><span>实线　原文支持</span><span>虚线　待核或资料已变</span><i></i>
       ${edges.length>path.length&&u.mode==='图谱'?btn('aiSectorMode','查看全部 '+edges.length+' 条关系','关系列表','accent'):'<small>选择连线或企业查看依据</small>'}</div></div>
     <section class="sc-card sc-focus"><div class="sc-focus-info">
       <div class="mist-row"><span class="sc-status ${known(u,sel)?'good':''}">${html(edgeState(u,sel))}</span>
         <small>${html(sel.kind)}　·　${html(sel.since)} 起　${html(sel.until?'至 '+sel.until:'期限待核')}</small></div>
       <h3>${html(pair(t,sel))}</h3><p>${html(sel.scope)}</p>
       <div class="mist-row">${btn('aiSectorProof',symbol('file')+'关系依据　'+sel.refs.length,sel.id,'active')}
       ${btn('aiSectorLink','编辑关系',sel.id,'accent')}</div></div>
       <div class="sc-company"><small>当前环节　/　${html(current.role)}</small><b>${html(current.name)}</b>
        <small>${html(current.code)}</small><div class="mist-row">${companyLinks(c,current.id)}</div></div></section>`
 }
 function edgeProof(c,t,u,e){
   const later=u.tab==='事件推演'&&u.impact?.paths.find(p=>p.node===u.target)?.hops.some(h=>h.edge===e.id&&h.state==='晚于事件')
   const sources=e.refs.map((k,i)=>sectorPin(c,t,t.sources[k],'R'+(i+1))).join('')
   return panel(c,'sector','关系依据 · '+html(e.kind),`<div class="sc-detail"><h3>${html(pair(t,e))}</h3>
     <p>${html(e.scope)}</p><small>${html(e.since)} 至 ${html(e.until||'待核')}　·　${html(edgeState(u,e))}</small>
     ${tip(known(u,e)?'仅在所列业务范围内使用。试制或验证不能证明批量采购。':'缺少充分依据或已过期，不能作为确定交易。',!known(u,e))}
     ${later?tip('关系开始日或材料日期晚于事件，这一跳在本次推演中仍需核实。',true):''}
     ${sources}</div>`,c.btn('close','返回')+c.btn('aiSectorLink','修改关系',e.id,'active'),null,true)
 }
 function edgeEditor(c,d,t,u,e){
   const pool=t.nodes.map(n=>[n.id,n.name+' · '+n.role])
   const opts=['试制','供货','技术合作','应用'].map(x=>[x,x])
   const pins=Object.values(t.sources||{})
   const form=panel(c,'sector',e?'编辑关系':'关联企业',`<div class="sc-edit">
     <div class="sc-pair"><label>起点<select id="scFrom" ${e?'disabled':''}>${choicesOf(pool,e?.a)}</select></label>
     <label>终点<select id="scTo" ${e?'disabled':''}>${choicesOf(pool,e?.b||pool[1]?.[0])}</select></label></div>
     <div class="sc-pair"><label>类型<select id="scType" ${e?'disabled':''}>${choicesOf(opts,e?.kind)}</select></label>
     <label>证据状态<select id="scVerify">${choicesOf([['no','待核线索'],['yes','我已核对原文']],e?.verified?'yes':'no')}</select></label></div>
     <div class="sc-pair"><label>观察起点<input id="scSince" type="date" value="${html(e?.since||d.day)}"></label>
      <label>有效至 · 未知可空<input id="scUntil" type="date" value="${html(e?.until||'')}"></label></div>
     <label>适用范围与限制<input id="scScope" maxlength="180" placeholder="例如，仅限样机试制" value="${html(e?.scope||'')}"></label>
     <b>选择章节原文</b><div class="sc-checks">${pins.map(x=>`<label><input type="checkbox" value="${x.id}" ${e?.refs.includes(x.id)?'checked':''}><span>
       <b>${html(x.title)}</b><small>${html(pinLabel(x))}</small>${html(x.text)}</span></label>`).join('')||tip('尚无已选材料，目前只能记录待核线索。')}</div></div>`,
     (e?command(c,'remove','移除连线'):'')+c.btn('close','取消')+command(c,'save','保存关系','primary'),async key=>{
       if(form.busy)return
       if(key==='remove'&&!form.warn){form.warn=true;c.q('.mist-end [role=status]').textContent='再次点击移除，保留原始材料。';return}
       const read=id=>c.q('#sc'+id).value
       const opts=key==='remove'?{edge:e.id}:{edge:e?.id||'',a:read('From'),b:read('To'),kind:read('Type'),
          since:read('Since'),until:read('Until'),scope:read('Scope'),verified:read('Verify')==='yes',
          refs:Array.from(form.node.querySelectorAll('input:checked'),el=>el.value)}
       try{
         form.busy=true
         const next=await sectorRead(c,d,t,key==='remove'?'RelationRemove':'RelationSave',opts)
         if(next&&form.valid()){
           u.edge=key==='remove'?'':e?.id||next.edges.at(-1).id
           c.pop.close();applyTopic(c,d,next)
         }
       }catch(err){if(form.valid())c.q('.mist-end [role=status]').textContent=err.message}
       finally{form.busy=false}
     })
 }
 const industryMetrics={ship:'出货量',make:'产量',use:'产能利用率',sales:'营业收入',cfo:'经营现金流',conversion:'净现比'}
 const sectorNumber=x=>Number.isFinite(x)?x.toLocaleString('zh-CN',{maximumFractionDigits:3}):'—'
 const withUnit=x=>x.value==null?'—':sectorNumber(x.value)+' '+x.unit
 async function loadComparison(c,d,t,u){
   const token=++d.request
   const codes=new Set(t.nodes.map(n=>n.code))
   if(!codes.has(u.anchor))u.anchor=codes.has(c.s.code)?c.s.code:t.nodes[0].code
   u.year||=String(Number((d.day||t.updated).slice(0,4))-1)
   u.metric||='ship'
   delete u.table;delete u.error
   c.render()
   try{
     const r=await sectorRead(c,d,t,'Matrix',{anchor:u.anchor,year:u.year,metric:u.metric})
     if(!r||d.request!==token||u.tab!=='行业对照')return
     u.table=r
   }catch(e){if(d.request!==token||sector(c)!==d)return;u.error=e.message}
   paintSector(c)
 }
 function comparePage(c,d,t,u){
   const {btn}=c,data=u.table
   const codes=[...new Set(t.nodes.map(n=>n.code))].map(k=>[k,firm(t,k)+' · '+k])
   const control=`<div class="sc-card sc-compare"><div class="sc-compare-pick">
      <label>对照主公司<select id="scAnchor">${choicesOf(codes,u.anchor)}</select></label>
      <label>年度<input type="number" min="2000" max="${d.day.slice(0,4)}" id="scYear" value="${html(u.year)}"></label>
      ${btn('aiSectorCompare','重新核对','','active')}</div>
      <div class="mist-row sc-switch">${Object.entries(industryMetrics).map(([key,label])=>btn('aiSectorMetric',label,key,u.metric===key?'active':'')).join('')}</div>`
   if(!data)return control+tip(html(u.error||'正在核对期间、单位及业务范围…'))+'</div>'
   const base=data.rows[0],maximum=Math.max(1,...data.rows.filter(x=>!x.gap).map(x=>Math.abs(x.value)))
   const signed=data.rows.some(x=>!x.gap&&x.value<0)
   const render=(x,i)=>{
     const amount=withUnit(x)
     const delta=i===0?'主公司':x.delta==null?'单列':(x.delta>0?'+':'')+sectorNumber(x.delta)+' '+(x.unit==='%'?'个百分点':x.unit)
     const n=t.nodes.find(n=>n.code===x.code)
     return `<div class="sc-metric ${x.gap?'excluded':''}"><div><b>${html(x.name)}</b><small>${html(x.code)}</small></div>
        <div><span>${html(x.product||x.roles.join(' / '))}</span><small>${html(x.term?x.start+' 至 '+x.term:'期间待核')}</small></div>
        <div><b>${html(amount)}</b>${x.gap?'':`<div class="sc-meter${signed?' signed':''}"><span style="width:${(signed?50:100)*Math.abs(x.value)/maximum}%;margin-left:${signed?50+50*Math.min(x.value,0)/maximum:0}%"></span></div>`}
        <small>${html(x.gap||delta)}</small></div>
        <div>${btn('aiSectorCell',symbol('file')+'依据',String(i),'accent')}${btn('aiSectorStudy','研究公司 ↗',n.id)}</div></div>`
   }
   return control+`<div class="sc-benchmark">
     <div><small>${html(data.year)} 年　/　${industryMetrics[data.metric]}</small><h3>${html(base.product||base.roles.join(' / '))}</h3>
       <span>${data.operations?'同年、同产品、同单位的已选披露':'同业环节、期间、会计准则及列报币一致的合并年报'}</span></div>
     <div><small>课题样本中位数</small><b>${data.median==null?'样本不足':html(sectorNumber(data.median)+' '+base.unit)}</b></div>
     <div><small>符合口径</small><b>${data.count} / ${data.rows.length}</b></div></div>
     <div class="sc-metric-label">${data.count?'可比口径　·　差值相对主公司':'暂无可比样本'}</div>
     ${data.rows.map((x,i)=>x.gap?'':render(x,i)).join('')}
     ${data.count<data.rows.length?'<div class="sc-metric-label">单列核查　·　不计入差值与中位数</div>':''}
     ${data.rows.map((x,i)=>x.gap?render(x,i):'').join('')}
     <p>仅代表本课题内的可比样本。${data.operations?'仅识别明确披露的年度产品指标，缺项可在材料与框架中补充。':'业务按课题中指定的环节核对，请另查分部收入与经营范围。'}</p></div>`
 }
 function metricDetail(c,t,m,i){
   const x=m.rows[i]
   const body=x.ref?sectorPin(c,t,t.sources[x.ref],'原文'):x.formula?`<div class="sc-pin">${html(x.basis+' · '+x.currency)}<br>${html(x.formula)}
     ${x.inputs.map(v=>`<p>${html(v.label+' · '+v.column)}　${sectorNumber(v.value)}</p>`).join('')}
     <small>${html('本机合并三表　'+folioTime(x.seen))}<br>${html(x.version)}</small></div>`:''
   return panel(c,'sector','核对指标依据',`<div class="sc-detail"><h3>${html(x.name+' · '+industryMetrics[m.metric])}</h3>
      <p>${html(withUnit(x))}</p>${tip(html(x.gap||'期间、产品或业务及单位已核对。'),!!x.gap)}${body}</div>`,c.btn('close','返回'),null,true)
 }
 const eventItems=t=>Object.values(t.sources||{}).filter(x=>!x.index&&!x.ocr)
 async function loadImpact(c,d,t,u){
   const id=++d.request,items=eventItems(t)
   delete u.impact;delete u.error;delete u.states
   const event=items.find(x=>x.id===u.ref)||items.find(x=>t.chapters?.['需求']?.includes(x.id))||items[0]
   if(!event){c.render();return}
   const roles=t.nodes.filter(n=>n.code===event.code)
   u.ref=event.id
   u.root=(roles.find(n=>n.id===u.root)||roles[0]).id
   c.render()
   try{
     const r=await sectorRead(c,d,t,'Impact',{ref:u.ref,root:u.root})
     if(!r||d.request!==id||u.tab!=='事件推演')return
     u.impact=r;u.states=r.states
     if(!r.paths.some(x=>x.node===u.target))u.target=(r.paths[1]||r.paths[0]).node
   }catch(e){if(d.request!==id||sector(c)!==d||u.tab!=='事件推演')return;u.error=e.message}
   paintSector(c)
 }
 const impactKey=u=>({root:u.root,ref:u.ref,stamp:u.impact.stamp})
 function impactPage(c,t,u){
   const {btn}=c,r=u.impact,event=t.sources?.[u.ref],items=eventItems(t)
   if(!items.length)return `<div class="sc-card">${tip('请先在研究章节中选择有正文的事件材料。仅有标题或待核文字识别的材料无法推演。')}
     ${btn('aiSectorTab','选择材料','材料与框架','active')}</div>`
   const roles=t.nodes.filter(n=>n.code===event.code)
   const header=`<div class="sc-compare-pick sc-event-pick"><label>01　事件原文<select id="scEvent">
     ${choicesOf(items.map(x=>[x.id,x.date+'　'+x.title+(x.file?' · p.'+x.page+'　'+x.text.slice(0,14):'')]),u.ref)}</select></label>
     <label>起点环节<select id="scRole">${choicesOf(roles.map(n=>[n.id,n.stage+' · '+n.role]),u.root)}</select></label>
     ${btn('aiSectorSource',symbol('file')+'核对原文','','active')}</div>`
   if(!r)return `<div class="sc-card">${header}${tip(u.error||'正在逐跳核对原件、时点与企业关系…',!!u.error)}</div>`
   const chosen=r.paths.find(x=>x.node===u.target),target=member(t,u.target)
   const history=(t.inquiries||[]).filter(x=>x.ref===u.ref&&x.root===u.root&&x.target===u.target).reverse()
   const selection=JSON.stringify({...pinned(t),...impactKey(u)})
   const badge=p=>p.pending?'路径待核':p.hops.length?'关系有据':'事件公司'
   const explanation=!chosen.hops.length?'从披露核对变化范围，实际影响仍需后续原文。':chosen.pending?
     '路径含未核实关系。需补双方披露，不推定客户身份、交易或损失。':'原文仅支持所列关系。订单、结算和实际影响须另查合同与后续披露。'
   return `<div class="sc-card sc-event">${header}
     <div class="sc-fact"><span class="sc-status good">披露原文</span><div>${html(event.text)}</div></div>
     <div class="mist-row"><b>02　逐跳核查</b><small>${r.paths.length} 个可达环节　·　优先有据，再选短路径</small><i></i>
       ${btn('bkIndustryRisk','解锁核对组合 ↗',selection,'accent')}</div>
     <div class="sc-paths"><div class="sc-targets">${r.paths.map(p=>{
       const n=member(t,p.node)
       return btn('aiSectorTarget',`<b>${html(n.name)}</b><span class="sc-status ${p.pending?'':'good'}">${badge(p)}</span>
         <small>${html(n.role)}　·　${p.hops.length?p.hops.length+' 跳':'起点'}</small>`,n.id,p===chosen?'chosen':'')
     }).join('')}</div>
     <div class="sc-route" aria-live="polite"><div class="mist-row"><strong>${html(target.name)}</strong><small>${html(target.code)}</small><i></i>
       ${btn('aiSectorStudy','带入公司研究 ↗',u.target,'accent')}</div>
       ${chosen.hops.map((h,i)=>{
          const e=links(t).find(x=>x.id===h.edge)
          return `<div class="mist-row sc-hop"><b>${String(i+1).padStart(2,'0')}</b>
            <div>${html(pair(t,e))}<small>${html(h.kind+'　·　'+h.state+(h.reverse?'　·　逆向回查':''))}</small></div><i></i>
            ${btn('aiSectorProof','依据 '+e.refs.length,e.id,'active')}${btn('aiSectorTrace','看图谱',e.id,'accent')}</div>`
       }).join('')}
       <p>${html(explanation)}</p>
       <div class="mist-row"><small>03　预览所选路径的公开材料</small><i></i>${btn('aiSectorProject',symbol('spark')+'AI 反证核查','','primary')}</div>
     </div></div>
     ${history.map(x=>inquiryCard(c,t,x)).join('')}</div>`
 }
 function sectorOverview(c,t,u){
   return `<div class="sc-card"><div class="mist-row vol-kicker"><b>公司与环节</b><i></i><small>按完整上市代码区分 A 股与港股</small></div>
     <div class="sc-members">${t.nodes.map(n=>c.btn('aiSectorPick',`<small>${html(n.stage)}　·　${html(n.role)}</small>
       <b>${html(n.name)}</b><small>${html(n.code)}</small>`,n.id,n.id===u.pick?'active':'')).join('')}</div>
     <div class="mist-row"><small>课题成员关系不代表存在交易</small><i></i>${companyLinks(c,u.pick)}</div></div>`
 }
 function companyLinks(c,id){
   return c.btn('aiSectorArchive','公司档案 ↗',id,'accent')+c.btn('aiSectorStudy',symbol('spark')+'研究公司',id,'primary')
 }
 function sectorPage(c,d){
   const {btn}=c,t=sectorTopic(d),u=t&&chainUI(d)
   const tabs=['课题','产业链','材料与框架','行业对照','事件推演']
   return `<section class="folio sc-page"><div class="vol-head mist-row">
     ${btn('aiSectorExit',symbol('back')+'返回','','accent')}<b>产业链研究</b><i></i>
     ${t?btn('aiLab',symbol('lab')+'验证假设','','accent'):''}
     ${u?.tab==='事件推演'&&t.inquiries?.some(x=>x.path)?btn('aiSectorHistory','历次推演','','accent'):''}
     ${btn('aiSector','刷新')}${t?btn('aiSectorEdit','编辑课题'):''}${btn('aiSectorNew','＋ 新课题','','active')}</div>
     <div class="sc-scroll scroll"><div class="sc-inner">
      ${t?`<div class="sc-heading"><div><div class="vol-kicker mist-row"><b>${html(t.kind)}研究</b><small>${new Set(t.nodes.map(n=>n.code)).size} 家公司　·　${t.nodes.length} 个环节</small></div>
       <h2>${html(t.title)}</h2><p>${html(t.question)}</p></div>
       <label>切换课题<select id="scTopic">${choicesOf(d.topics.map(x=>[x.id,x.title]),d.id)}</select></label></div>
       <div class="mist-row sc-tabs">${tabs.map(x=>btn('aiSectorTab',x,x,x===u.tab?'active':'')).join('')}</div>
       ${sectorBody(c,d,t,u)}`:`<div class="sc-empty">${symbol('nodes')}<h2>从一个行业问题开始</h2>
       <p>选择产业环节和相关公司，分别核对需求、供给与技术变化。</p>${btn('aiSectorNew','建立第一个课题','','primary')}</div>`}
     </div></div></section>`
 }
 function sectorBody(c,d,t,u){
   if(u.tab==='事件推演')return impactPage(c,t,u)
   if(u.tab==='行业对照')return comparePage(c,d,t,u)
   if(u.tab==='产业链')return graphPage(c,t,u)
   if(u.tab==='材料与框架')return chapterPage(c,t,u)
   return sectorOverview(c,t,u)
 }
 async function sectorAction(c,a,k){
   if(a==='aiSector')return openIndustry(c)
   const d=sector(c)
   if(!d)return
   const t=sectorTopic(d),u=t&&chainUI(d)
   if(a==='aiSectorExit'){d.open=false;c.render();c.applyPosition?.(d.parent);return}
   if(a==='aiSectorNew'||a==='aiSectorEdit')return sectorEditor(c,d,a==='aiSectorNew'?null:t)
   if(!t)return
   if(a==='aiSectorTab'){
     u.tab=k
     if(k==='事件推演')return loadImpact(c,d,t,u)
     if(k==='行业对照')return loadComparison(c,d,t,u)
     if(k==='产业链')checkEdges(c,d,t,u)
     c.render();return
   }
   if(a==='aiSectorEvent'){
     u.ref=c.q('#scEvent').value;u.root=c.q('#scRole').value
     delete u.target
     return loadImpact(c,d,t,u)
   }
   if(a==='aiSectorSource')return panel(c,'sector','事件原文',sectorPin(c,t,t.sources[u.ref],'E1'),c.btn('close','返回'),null,true)
   if(a==='aiSectorTarget'){
     u.target=k;paintSector(c,'[data-i=aiSectorTarget][data-v="'+k+'"]');return
   }
   if(a==='aiSectorHistory'){
     const saved=t.inquiries.filter(x=>x.path).reverse()
     return panel(c,'sector','历次推演 · 保存时的公开材料',saved.map(x=>inquiryCard(c,t,x)).join(''),c.btn('close','返回'),null,true)
   }
   if(a==='aiSectorProject')return previewInquiry(c,d,t,{chapter:'事件推演',target:u.target,...impactKey(u)})
   if(a==='aiSectorMetric'||a==='aiSectorCompare'){
     if(a==='aiSectorMetric')u.metric=k
     u.anchor=c.q('#scAnchor').value;u.year=c.q('#scYear').value
     return loadComparison(c,d,t,u)
   }
   if(a==='aiSectorCell')return metricDetail(c,t,u.table,Number(k))
   const edge=links(t).find(e=>e.id===k)
   if(a==='aiSectorLink'){
     if(new Set(t.nodes.map(n=>n.code)).size<2)throw Error('请先在课题中加入另一家企业。')
     return edgeEditor(c,d,t,u,edge)
   }
   if(a==='aiSectorTrace'&&edge){
     u.mode='图谱';u.edge=k;u.pick=member(t,u.target)&&[edge.a,edge.b].includes(u.target)?u.target:edge.b
     return sectorAction(c,'aiSectorTab','产业链')
   }
   if(a==='aiSectorProof'&&edge)return edgeProof(c,t,u,edge)
   if(a==='aiSectorMode'){u.mode=k;paintSector(c);return}
   if(a==='aiSectorEdge'&&edge){
     u.edge=k;u.pick=edge.b;paintSector(c,'[data-i=aiSectorEdge][data-v="'+k+'"]');return
   }
   if(a==='aiSectorNode'){
     const adjacent=links(t).filter(e=>e.a===k||e.b===k)
     u.pick=k;u.edge=(adjacent.find(e=>e.id===u.edge)||adjacent[0])?.id
     paintSector(c,'[data-i=aiSectorNode][data-v="'+k+'"]');return
   }
   if(a==='aiSectorChapter'){u.chapter=k;c.render();return}
   if(a==='aiSectorMaterials')return sectorMaterials(c,d,t,k)
   if(a==='aiSectorAsk')return chooseInquiry(c,d,t,k)
   if(a==='aiSectorUnpin'){
     const updated=await sectorRead(c,d,t,'Unpin',{chapter:u.chapter||'需求',ref:k})
     if(updated)applyTopic(c,d,updated)
     return
   }
   if(a==='aiSectorCitation'){
     const [i,ref]=k.split('/'),r=t.inquiries[i],x=r.items[Number(ref.slice(1))-1]
     return panel(c,'sector','AI 引用 · 当时原文',sectorPin(c,t,x,ref)+tip(html(r.question)),c.btn('close','返回'))
   }
   if(a==='aiSectorPDF'){
     const x=t.sources[k]||t.inquiries?.flatMap(r=>r.items).find(x=>x.id===k)
     if(x?.file)return InvestFilings.open(c,'pdfOpen',x.file,x.page,x)
     return
   }
   const n=t.nodes.find(x=>x.id===k)
   if(!n)return
   if(a==='aiSectorPick'){
     u.pick=k
     u.edge=links(t).find(e=>e.a===k||e.b===k)?.id
     c.render();return
   }
   if(a==='aiSectorStudy'||a==='aiSectorArchive'){
     if(!c.v.pool.some(x=>x.code===n.code))throw Error('该公司已移出行情库，请先恢复。')
     u.pick=k
     const next=c.go('AI 投研',{code:n.code,checkpoint:true,prepare:ctx=>{
       d.open=false;delete ctx.v.aiAnswer;ctx.v.aiQueue=false
       if(shelf(ctx))shelf(ctx).opened=false
     }})
     if(!next)return
     if(a==='aiSectorArchive')return loadShelf(next)
     const path=u.impact?.paths.find(x=>x.node===k)
     const trace=path?.hops.map(h=>h.kind+'（'+h.state+'）').join('、')
     const question=u.tab==='事件推演'&&path?'围绕「'+t.sources[u.ref].title.slice(0,150)+'」，'+
       (trace?'请复查'+trace.slice(0,130)+'这条线索。':'')+'哪些影响有原文支持，哪些仍待核实？':t.question
     editPlan(next,{task:'公司深度研究',text:'结合「'+t.title+'」的'+n.role+'环节，'+question,
       picks:next.s.research.items.map(identity),transfer:true,
       pageNote:'来自行业课题，已选本公司公开材料。行业假设需另行核实，尚未发送给模型。'})
   }
 }
 // The company shelf holds public summaries only. Private views are owned by InvestPortfolio.
 function shelf(c){
   const index=c.v.dossier
   return index?.code===c.s.code&&index.zone===c.zone?index:null
 }
 const emptyFilters=()=>({start:'',until:'',source:'',state:''})
 async function loadShelf(c,category='全部',subject='',offset=0,filters=null,code=c.s.code){
   if(!c.v.pool.some(x=>x.code===code))throw Error('请重新选择证券。')
   const wait=panel(c,'shelf',filters?'研究资料库':'公司档案',tip('正在关联本机报告、原件与冻结实验…'),c.btn('close','取消'))
   try{
     const data=await api(filters?'investResearchLibrary':'investCompanyArchive',
       {scene:'invest',code,category,subject,offset,...filters},c.zone)
     if(!wait.valid()||data.code!==code||data.practice!==c.zone)return
     c.pop.close()
     const index={data,code,category,subject,offset,filters,zone:c.zone,opened:true,pick:0,
       parent:code===c.s.code?(shelf(c)?.opened?shelf(c).parent:c.readPosition?.()):null}
     if(code!==c.s.code)return c.go('AI 投研',{code,prepare:next=>{next.v.dossier=index}})
     c.v.dossier=index
     c.render()
   }catch(e){if(wait.valid())c.pop.close();throw e}
 }
 function libraryForm(c,d){
   const {btn}=c,{filters:f,data}=d
   const select=(id,label,choices,current)=>`<label>${label}<select id="shelf${id}">
     ${choices.map(([k,text])=>`<option value="${html(k)}" ${current===k?'selected':''}>${html(text)}</option>`).join('')}</select></label>`
   const choices=(values,value)=>[['','全部'],...Array.from(new Set([...values,value])).filter(Boolean).map(k=>[k,k])]
   const pool=c.v.pool.filter(s=>s.kind!=='index').map(s=>[s.code,s.name+' · '+s.code])
   return `<div class="library-form">
     <div class="library-main">
       ${select('Code','公司与证券',pool,d.code)}
       <label>检索内容<input id="shelfQuery" maxlength="80" placeholder="公司、年度、报告正文或原文摘录" value="${html(d.subject)}"></label>
       ${btn('aiShelfFind',symbol('search')+'检索','','primary')}${btn('aiShelfReset','清除筛选','','accent')}
     </div>
     <div class="library-limits">
       ${select('Source','来源',choices(data.providers,f.source),f.source)}
       ${select('State','状态',choices(data.states,f.state),f.state)}
       <label>起始日期<span class="library-date"><input type="date" id="shelfStart" data-empty="${!f.start}" value="${html(f.start)}"><span>不限日期</span></span></label>
       <label>资料截止 · 北京时间<span class="library-date"><input type="datetime-local" id="shelfUntil" data-empty="${!f.until}" value="${html(f.until)}"><span>截至现在</span></span></label>
     </div>
    </div>
    <div class="library-notice mist-row" role="status">${symbol(f.until?'calendar':'shield')}
      <strong>${f.until?'历史回看　'+html(f.until.replace('T',' ')):'公开资料'}</strong>
      <span>${f.until?'仅收录截至该分钟已可见、已取得的版本':'个人判断单独解锁，不计入结果'}</span><i></i>
      <small>${html(data.name)}　·　${html(data.code)}　/　${data.counts[d.category]} 条</small>
    </div>`
 }
 function libraryPicks(c,x){
   if(!x.proof&&x.type!=='pdf')return []
   return c.s.research.items.filter(i=>i.code===c.s.code&&(
     x.type==='pdf'&&i.file===x.id&&i.digest===x.digest&&i.page===x.page||
     x.proof&&i.version===x.proof))
 }
 function shelfPage(c,d){
   const {btn}=c,{data,subject,category,offset,pick}=d,{items,counts}=data,row=items[pick]
   const library=!!d.filters
   const icons={report:'archive',pdf:'archive',event:'daily',run:'spark',task:'calendar',strategy:'lab',hyp:'lab',sample:'lab'}
   const icon=x=>symbol(x.gap?'flag':x.type==='pdf'?'file':icons[x.type]||'message')
   const cards=items.map((x,i)=>btn('aiShelfPick',`<span>${icon(x)}</span>
     <span><small>${html((library?(x.gap?'待补':x.topic)+'　·　':'')+x.detail)}</small><b>${html(x.title)}</b></span>
     <small>${html(x.at.slice(5,10).replace('-',' / '))}</small>`,String(i),'shelf-item'+(i===pick?' active':''),x.at)).join('')
   const detail=x=>{
     const first=x.type==='report'&&!x.gap,local=x.type==='pdf'
     const verb={report:'阅读原报告',run:'查看研究过程',task:'查看任务记录',pdf:'核对原件',sample:'查看冻结样本',strategy:'查看策略记录',hyp:'查看假设实验',lab:'查看冻结实验'}
     return `<div class="mist-row vol-kicker"><b>${html(x.group)}</b><i></i><small>${html(folioTime(x.at))}</small></div>
       <h2>${html(x.title)}</h2><p>${html(x.detail)}　·　${html(data.code)}</p>
       ${library?`<div class="library-tags"><span>${html(x.source)}</span><span>${html(x.state)}</span>${x.revision&&x.group==='原始资料'?'<span>披露 v'+x.revision+'</span>':''}</div>`:''}
       ${x.match?`<p class="mist-quote">${html(x.match)}</p>`+(first?tip('命中第 '+(x.chapter+1)+' 章。打开原报告核对原句与出处。'):''):''}
       ${x.gap?tip('来自「'+html(x.excerpt)+'」。这是当时的缺口，后续版本可能已补齐。'):''}
       ${first&&!x.match?`<div class="shelf-numbers">${[['章节',x.chapters],['引用与计算',x.sources],['待核章节',x.gaps]].map(([a,n])=>`<div><b>${n}</b><small>${a}</small></div>`).join('')}</div>
         <div class="vol-note">${symbol('shield')}<div>${x.previous?'有前版可比，原版依据仍可回查。':'保留当时研判和原件定位。'}<br>个人判断需单独解锁。</div></div>`:''}
       ${x.type==='run'?tip(html(runState(x))+' · 已记录 '+x.calls+' 次模型调用，打开可逐步查看依据。'):''}
       ${x.type==='event'?(x.match?'':`<p class="mist-quote">${html(x.excerpt||'本机仅有公告标题。')}</p>`)+tip('未匹配到可回看的原件，不能核对原页。'):''}
       ${local?tip('原件指纹 '+html(x.digest.slice(0,12))+' · 从第 '+x.page+' 页打开。'):''}
       ${x.related?.length?`<h3>引用这份材料的报告</h3>`+x.related.map((z,i)=>btn('aiShelfRelated','报告 v'+z.number+(z.page?' · 第 '+z.page+' 页':'')+' ↗',String(i),'active')).join(''):''}
       ${x.type==='lab'?tip('按实验发起证券归档。打开冻结版本，保留资料库回看时点。'):x.group==='实验档案'?tip('按本股在冻结样本中的成员记录关联，仅回看已存版本。'):''}
       <div class="mist-row shelf-act">${verb[x.type]?btn('aiShelfOpen',(x.gap?'查看缺口所在章节':verb[x.type])+' ↗','','primary'):''}
       ${library&&libraryPicks(c,x).length?btn('aiShelfPlan','加入新研究','','active'):''}
       ${first&&x.previous?btn('aiShelfCompare','比较前版','','active'):''}</div>`
   }
   return `<section class="folio shelf${library?' research-library':''}">
     <div class="vol-head mist-row">${btn('aiShelfExit',symbol('back')+'返回','','accent')}<b>${library?'研究资料库':'公司档案'}</b><i></i>
      ${library?btn('aiShelf','公司档案'):btn('aiShelfLibrary','研究资料库')}
      ${btn('aiShelfRefresh','刷新')}${btn('bkDossier',symbol('lock')+(library?'历史判断':'我的判断'),d.filters?.until||'','accent')}</div>
     <div class="shelf-body scroll">
      ${library?libraryForm(c,d):`<div class="shelf-name mist-row"><h2>${html(data.name)}</h2><span class="vol-tag">${data.market} · ${html(data.code)}</span><i></i>
       <small>报价 ${html(data.currency)}　/　列报 ${html(data.unit||'待核')}　·　${data.issuer?'主体 '+html(data.issuer):'按上市证券归集'}</small></div>`}
      <div class="shelf-bar mist-row">${Object.entries(counts).map(([k,n])=>btn('aiShelfFilter',k+'　'+n,k,category===k?'active':'')).join('')}<i></i>
       ${library?'':`<div><input id="shelfQuery" maxlength="80" aria-label="按主题筛选公司档案" placeholder="主题、报告或年度" value="${html(subject)}">${btn('aiShelfFind','筛选','','accent')}</div>`}</div>
      ${row?`<div class="shelf-grid"><div class="shelf-items scroll">${cards}</div>
       <article class="shelf-detail scroll">${detail(row)}</article></div>`:`<div class="shelf-none">当前条件下暂无公开记录。 ${btn('aiShelfReset','查看全部','','active')}</div>`}
      <div class="mist-row shelf-end"><small>本机公开研究　·　私人判断独立保存</small><i></i>
       ${offset?btn('aiShelfPrev','上一页'):''}${row?'<small>'+(offset+1)+' – '+(offset+items.length)+' / '+counts[category]+'</small>':''}${data.more?btn('aiShelfNext','下一页'):''}</div>
     </div></section>`
 }
 async function shelfAction(c,a,k){
   const d=shelf(c)
   if(a==='aiShelfLibrary'||a==='aiShelfReset'&&d?.filters)return loadShelf(c,'全部','',0,emptyFilters())
   if(a==='aiShelf'||a==='aiShelfReset')return loadShelf(c)
   if(!d)return
   const x=d.data.items[d.pick]
   switch(a){
   case 'aiShelfExit':d.opened=false;c.render();c.applyPosition?.(d.parent);return
   case 'aiShelfBack':d.opened=true;c.render();c.applyPosition?.(d.position);return
   case 'aiShelfFilter':case 'aiShelfFind':{
     const value=name=>{
       const input=c.q('#shelf'+name)
       if(input.validity?.badInput)throw Error('请填写完整时间，再重新检索。')
       return input.value.trim()
     }
     const category=a==='aiShelfFilter'?k:d.category
     if(!d.filters)return loadShelf(c,category,a==='aiShelfFilter'?d.subject:value('Query'))
     return loadShelf(c,category,value('Query'),0,{source:value('Source'),state:value('State'),
       start:value('Start'),until:value('Until')},value('Code'))
   }
   case 'aiShelfRefresh':return loadShelf(c,d.category,d.subject,d.offset,d.filters)
   case 'aiShelfPrev':case 'aiShelfNext':return loadShelf(c,d.category,d.subject,d.offset+(a==='aiShelfNext'?24:-24),d.filters)
   case 'aiShelfPick':{
     const list=c.q('.shelf-items'),scroll=list?.scrollTop||0
     d.pick=Number(k);c.render()
     const next=c.q('.shelf-items')
     if(next){next.scrollTop=scroll;next.querySelector('.active')?.focus({preventScroll:true})}
     return
   }
   }
   if(!x)return
   if(a==='aiShelfPlan'){
     const picks=libraryPicks(c,x)
     if(!d.filters||!picks.length)throw Error('当前可用材料中找不到同一版本，请刷新后核对。')
     if(c.v.reviewBusy||c.v.reading||c.v.progress)throw Error('请等待当前研究完成。')
     return editPlan(c,{task:'公司深度研究',text:'「'+x.title+'」中的哪些事实值得进一步核查？',
       picks:picks.map(identity),transfer:true,pageNote:'仅带入'+picks.map(i=>i.title).join('、')+'。请核对选材，本次未发送给模型。'})
   }
   if(a==='aiShelfRelated'||x.type==='report'){
     const target=a==='aiShelfRelated'?x.related[Number(k)]:x
     const wait=panel(c,'shelf','研究报告',tip('正在校验当时的版本…'),c.btn('close','取消'))
     try{
       const packet=await reportCall(c,'Read',{id:target.id})
       if(!wait.valid()||shelf(c)!==d)return
       const r=packet.report
       if(r.id!==target.id||r.number!==target.number||r.practice!==c.zone||r.code!==d.code)throw Error('原报告与档案不匹配，请刷新。')
       c.pop.close();d.position=c.readPosition?.();d.opened=false
       showAnswer(c,packet.review,packet);volume(c,packet,[],a==='aiShelfRelated'?11:target.chapter||0)
       if(a==='aiShelfRelated')bookReference(c,c.v.aiAnswer.volume,target.ref)
       if(a==='aiShelfCompare')return compareBook(c,c.v.aiAnswer.volume,'aiBookCompare')
     }catch(e){if(wait.valid())c.pop.close();throw e}
   }else if(x.type==='pdf'){
     return InvestFilings.open(c,'pdfOpen',x.id,x.page,{code:d.code,file:x.id,digest:x.digest,page:x.page})
   }else if(x.type==='run'){
     const r=await runCall(c,'Read',{id:x.id,code:d.code})
     if(c.active()&&shelf(c)===d&&d.opened&&d.data.items[d.pick]===x&&c.v.page==='AI 投研'&&!c.pop.open){
       if(d.filters&&(x.revision!==r.revision||x.at!==r.updated))throw Error('该研究已更新，请刷新资料库。')
       runDetail(c,r,0)
     }
   }else if(x.type==='task'){
     panel(c,'shelf','任务记录',`<h3>${html(x.title)}</h3><p>${html(x.detail)} · v${x.rev}</p>`+
       tip('只显示本证券关联的投资任务摘要，编辑请进入投资任务。'),c.btn('close','返回档案')+c.btn('tasks','投资任务','', 'primary'))
   }else if(x.type==='lab'){
     openLab(c)
     const state=lab(c)
     if(d.filters){state.asOf=d.data.cutoff;state.readOnly=true;c.render()}
     return labAction(c,'aiLabRead',x.id)
   }else if(x.group==='实验档案'){
     const key={sample:'read',hyp:'hypRead',strategy:'strategyRead'}[x.type]
     return InvestQuant.sampleOpen(c,key+':'+x.id)
   }
 }
 function sidebar(c){
   const {v,btn,s}=c
   const item=(icon,text,op,value='',cls='')=>btn(op,symbol(icon)+'<span>'+text+'</span>',value,cls)
   const history=recent(v)
   return `<aside class="mist-side scroll" id="researchSide" aria-label="投研工具">
     ${item('plus','新建研究','aiHome','','mist-new')}
     ${item('daily','今日发现','page','简报')}
     ${item('nodes','产业链研究','aiSector','',sector(c)&&!lab(c)?'active':'')}
     ${item('archive','公司档案','aiShelf','',shelf(c)?.opened&&!shelf(c)?.filters?'active':'')}
     ${item('search','研究资料库','aiShelfLibrary','',shelf(c)?.opened&&shelf(c)?.filters?'active':'')}
     ${item('queue','研究记录','aiRuns')}
     ${item('calendar','研究日历','bkAgenda')}
     ${item('flag','投资任务','tasks')}
     ${item('flag','我的判断','bkDossier')}
     ${history.length?'<small>近期研究</small>'+history.map(x=>item('message',html(x.name),'aiRecent',x.code,x===s&&!shelf(c)?.opened&&!sector(c)?'active':'')).join(''):''}
     <small>研究工具</small>
     ${item('shield','反证核查','aiCounter')}
     ${item('lab','假设验证','aiLab','',lab(c)?'active':'')}
     ${item('archive','原文库','pdfList')}
     <div class="mist-side-end">${item('lock','资料与权限','aiScope')}</div>
   </aside>`
 }
 function shell(c,body,answer=false){
   return `<main class="mist-shell">
    ${sidebar(c)}
    <button type="button" class="mist-scrim" tabindex="-1" aria-label="关闭侧栏"></button>
    <div class="mist-stage ${c.v.aiQueue||answer?'':'mist-landing'}">
     <div class="mist-rail">
      <button type="button" aria-label="展开或收起研究侧栏" aria-controls="researchSide" class="mist-fold">${symbol('fold')}</button>
      ${answer?c.btn('aiHome',symbol('back'),'','','返回新建研究'):''}
      ${c.btn('search','<span>'+html(c.s.name)+'　'+html(c.s.code)+'　⌄</span>','','mist-object','切换研究标的')}
      ${!lab(c)&&c.v.labReturn?.lab.code===c.s.code&&c.v.labReturn.lab.zone===c.zone?c.btn('aiLabBack','返回实验诊断','','active'):''}
      <i></i>${c.v.activeStep?.code===c.s.code?c.btn('aiProgress',symbol('queue')+'研究进度','','active'):''}${c.btn('aiBasis',c.s.code.endsWith('.HK')?'港股口径':'证券核对','','mist-hk')}${c.v.aiQueue?c.btn('aiHome',symbol('plus')+'新建研究','','accent'):c.btn('aiQueue',symbol('queue')+'研究队列','','accent')}
     </div>
     ${body}
    </div>
   </main>`
 }
 function bindSide(c){
   const main=c.q('.mist-shell'),side=c.q('#researchSide'),fold=c.q('.mist-fold')
   const scrim=c.q('.mist-scrim'),stage=c.q('.mist-stage')
   let narrow,open=false
   function update(){
     const visible=narrow?open:!c.v.sideFolded
     fold.setAttribute('aria-expanded',String(visible))
     main.classList.toggle('side-open',visible)
     side.hidden=!visible
     stage.inert=open
     if(open)side.querySelector('button').focus()
   }
   function size(){
     const small=main.clientWidth<=785
     if(small===narrow)return
     const refocus=side.matches(':focus-within')
     narrow=small;open=false;update()
     if(refocus&&side.hidden)fold.focus({preventScroll:true})
   }
   function close(){
     open=false;update();fold.focus({preventScroll:true})
   }
   fold.onclick=()=>{
     if(narrow)open=true
     else c.v.sideFolded=!c.v.sideFolded
     update()
     if(!narrow)fold.focus({preventScroll:true})
   }
   scrim.onclick=close
   main.onkeydown=e=>{
     if(open&&e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
   }
   side.addEventListener('click',e=>{if(open&&e.target.closest('button'))close()})
   size()
   const observer=new ResizeObserver(size)
   observer.observe(main)
   return ()=>observer.disconnect()
 }
 // A study draft belongs to this in-memory session and symbol. No browser persistence.
 function studyDraft({v,s}){
   const drafts=v.studyDrafts??=new Map()
   if(!drafts.has(s.code))drafts.set(s.code,{text:'',task:'快速问答'})
   const draft=drafts.get(s.code)
   if(!s.research.history.length&&draft.task===tasks[2])draft.task='快速问答'
   return draft
 }
 function halo(){
   // Smooth closed ribbons, sampled once for all renders.
   const lines=Array.from({length:34},(_,i)=>{
     const t=i/33
     const points=Array.from({length:32},(_,j)=>{
       const a=j*Math.PI/16
       const r=40-8*t+6*Math.sin(3*a+3*t)+4*Math.cos(2*a-5*t)+2*Math.sin(4*a+t)
       return [75+r*Math.cos(a)+6*Math.sin(4*t+a),60+r*Math.sin(a)+5*Math.cos(4*t+2*a)]
     })
     const pt=([x,y])=>x.toFixed(1)+' '+y.toFixed(1)
     const mid=j=>pt(points[j].map((n,k)=>(n+points[(j+1)%32][k])/2))
     return '<path d="M'+mid(31)+points.map((p,j)=>'Q'+pt(p)+' '+mid(j)).join('')+'Z"/>'
   })
   return `<svg class="mist-halo" viewBox="0 0 150 124" aria-hidden="true">
    <defs>
     <linearGradient id="mistRing" gradientUnits="userSpaceOnUse" x1="34" y1="19" x2="113" y2="92">
      <stop stop-color="#66cbea"/><stop offset=".39" stop-color="#9878fd"/><stop offset=".71" stop-color="#7152df"/><stop offset="1" stop-color="#df99e5"/>
     </linearGradient>
     <radialGradient id="mistCore"><stop stop-color="var(--panel)"/><stop offset=".65" stop-color="var(--panel)" stop-opacity=".9"/><stop offset="1" stop-color="var(--glow,var(--a))" stop-opacity="0"/></radialGradient>
    </defs>
    <circle cx="75" cy="60" r="50" fill="url(#mistCore)"/>
    <g fill="none" stroke="url(#mistRing)" stroke-width="1" opacity=".6">${lines.join('')}</g>
    <path d="M74 45Q76 58 88 60Q76 62 74 75Q72 62 60 60Q72 58 74 45M89 39Q90 45 96 46Q90 47 89 53Q88 47 82 46Q88 45 89 39" fill="url(#mistRing)"/>
   </svg>`
 }
 const mark=halo()
 function cue(c){
   const {s,v}=c,r=s.research
   const lead=v.db.agenda?.agenda.find(x=>x.code===s.code)||r.lead
   return {question:lead?.question||r.question,source:lead?'研究线索':'本机扫描'}
 }
 function welcome(c){
   const {v,s,btn}=c,r=s.research,draft=studyDraft(c),lastStock=recent(v)[0],tip=cue(c)
   const shortcut=(key,label,op,value='')=>btn(op,symbol(key)+label,value)
   const date=c.bars.at(-1)?.date
   const today=v.db.daily.day
   const currentTip=r.label!=='例行复核'&&!!today&&
     (r.items.some(item=>item.date===today)||date===today||r.lead&&v.db.daily.history[0]?.day===today)
   return `<section class="mist-welcome scroll" aria-label="新建研究">
    <div class="mist-column">
     ${mark}
     <h1>今天想研究什么？</h1>
     <p>从一个问题开始，查财报、找反证、验证假设。</p>
     <div class="mist-composer">
      <textarea id="mistQuestion" rows="2" maxlength="500" aria-label="关于${html(s.name)}的研究问题" placeholder="输入关于${html(s.name)}的问题，或想验证的想法…">${html(draft.text)}</textarea>
      <div class="mist-actions">
       ${btn('aiMaterials',symbol('clip')+'<span>资料 '+itemCount(s,draft)+'</span>','','mist-docs','选择本轮证据')}
       <button type="button" class="mist-mode" id="mistMode" data-i="aiModes">${symbol('spark')}<span>${html(draft.task)}</span></button>
       <i></i><small>${v.reviewBusy?'研究中':S.available?'AI 已配置':'AI 未配置'}</small>
       <button class="mist-submit primary" type="button" data-i="aiStudy" data-v="" title="预览发送内容" aria-label="预览发送内容"${v.reviewBusy?' disabled':''}>${symbol('arrow')}</button>
      </div>
     </div>
     <div class="mist-feedback" role="status"></div>
     <div class="mist-quick">
      ${shortcut('book','精读财报','pdfList','reports')}${shortcut('swap','对比同行','aiDeep','同行比较')}
      ${shortcut('lab','验证假设','aiLab')}${shortcut('nodes','研究产业','aiSector')}
     </div>
     ${r.items.length?`<section class="mist-tip">
      <div>${symbol('spark')}<b>${currentTip?'今日发现':'研究线索'}</b><small>${html(r.label)}</small><i></i>${btn('aiFill','带入问题','','accent')}</div>
      <h2>${html(s.name)} · ${html(tip.question)}</h2>
      <div><span>${tip.source}　·　${r.items.length} 条依据${date?'　·　日线 '+html(date):''}</span><i></i>
       ${btn('guideTo','跟着 AI 研究','1','primary')}</div>
     </section>`:`<section class="mist-tip"><h2>当前标的还没有可核对的材料</h2>${btn('database','查看行情库','','accent')}</section>`}
     ${lastStock?`<div class="mist-continue"><span>上次研究　·　${html(lastStock.name)}</span>${btn('aiRecent','继续研究　→',lastStock.code,'accent')}</div>`:''}
    </div>
   </section>`
 }
 // A reader is pinned to one saved review. Never fall back to another version's evidence.
 function reading(c){
   const {s,v}=c,key=v.aiAnswer
   if(!key||key.code!==s.code||v.aiQueue)return
   if(key.archive?.review.id===key.id&&key.archive.report.practice===c.zone)return key.archive.review
   return s.research.history.find(h=>h.id===key.id)||key.saved
 }
 function showAnswer(c,h,archive){
   const {s,v}=c
   if(shelf(c))shelf(c).opened=false
   v.aiQueue=false
   v.aiAnswer={code:s.code,id:h.id}
   if(archive)v.aiAnswer.archive=archive
   else if(!s.research.history.some(x=>x.id===h.id))v.aiAnswer.saved=h
   current(c).form.selected=h.id
   c.render()
   c.q('.mist-thread')?.focus({preventScroll:true})
 }
 function followDraft(c,h){
   const drafts=current(c).form.follow??=new Map()
   if(!drafts.has(h.id))drafts.set(h.id,{text:'',task:tasks[2],scroll:0,
     picks:h.result.poolVersion?h.items.map(identity):undefined})
   return drafts.get(h.id)
 }
 function citation(c,h,id){
   const matches=h.items.filter(x=>x.id===id)
   if(matches.length!==1||(h.audit||matches[0].code)&&matches[0].code!==c.s.code)return null
   return matches[0]
 }
 function refs(c,h,key){
   return h.result[key].refs.map(id=>{
     const item=citation(c,h,id)
     if(!item)return '<span class="mist-warning">引用失效</span>'
     return c.btn('aiCite',html(id.replace(/^E/,'').padStart(2,'0')),id,'mist-ref','查看 '+id+' · '+item.title)
   }).join('')
 }
 const subjects={net:'合并净利润',cfo:'经营现金流',receivable:'应收账款'}
 function graphic(c,h){
   const f=h.result.figure
   if(!h.audit||!f||f.code!==c.s.code||!h.result.finding.refs.includes(f.ref)||
      citation(c,h,f.ref)?.code!==f.code||!Array.isArray(f.points)||!f.points.length)return
   const price=f.kind==='price'
   if(!['price','consolidated','summary'].includes(f.kind)||f.points.length>(price?21:3))return
   if(f.points.every(p=>price?Number.isFinite(p.close):Number.isFinite(p.cash)&&Number.isFinite(p.profit)))return f
 }
 const exact=n=>n.toLocaleString('en-US',{maximumSignificantDigits:16})
 const shown=(n,places=2)=>Math.abs(n)>0&&Math.abs(n)<.5*10**-places?n.toPrecision(2):n.toFixed(places)
 const delta=n=>(n>0?'+':'')+shown(n)
 const units=(code,scale=1e8)=>({1:'',1000:'千',10000:'万',1000000:'百万',100000000:'亿'}[scale]??exact(scale)+' ')+({CNY:'元',HKD:'港元',USD:'美元'}[code]||' '+code)
 const amount=(f,n)=>f.kind==='summary'?n:n/1e8
 const period=p=>p.start.endsWith('-01-01')&&p.term.endsWith('-12-31')?p.term.slice(0,4)+' 年':p.term
 function indicator(f){
   const now=last(f.points),prev=f.points.at(-2)
   if(f.kind==='price'){
     return {label:f.points.length===2?'收盘变化':'区间变化',date:now.date,
       value:f.growth==null?'不可比':delta(f.growth)+'%',note:'不复权 · '+f.unit,
       formula:'（期末收盘价 ÷ 期初收盘价 − 1）× 100%',detail:f.points[0].date+' 至 '+now.date}
   }
   if(f.kind==='summary'){
     return {label:'经营现金流同比',date:period(now),
       value:f.growth==null?'不可比':delta(f.growth)+'%',note:'归母口径，未计算净现比',
       formula:'（本期经营现金流 ÷ 上年同期经营现金流 − 1）× 100%',
       detail:f.growth==null?prev?'上年同期基数非正':'缺上年同期金额':'上年同期 '+exact(prev.cash)+' 亿 '+f.unit}
   }
   return {label:'净现比',date:period(now),value:now.ratio==null?'不可比':shown(now.ratio)+'%',
     note:'按合并净利润计算，含少数股东损益',formula:'经营现金流 ÷ 合并净利润 × 100%',
     detail:now.reason||(prev?.ratio==null?'缺少可比的上期比率':'同比 '+delta(now.ratio-prev.ratio)+' 个百分点')}
 }
 function financialBars(c,f){
   const {points}=f
   const nums=points.flatMap(p=>[p.profit,p.cash])
   const hi=Math.max(0,...nums),lo=Math.min(0,...nums),span=hi-lo||1
   const labelWidth=Math.max(...nums.map(n=>shown(amount(f,n)).length))
   const width=points.length*(2*Math.max(33,labelWidth*7)+10)
   const bar=(p,k,title)=>{
     const n=p[k],value=exact(amount(f,n)),label=period(p)+' '+title+' '+value+' 亿 '+f.unit
     const pos=100*Math.abs(n)/span
     return `<span class="mist-bar-space" title="${html(label)}">
       <span class="mist-stick ${k} ${n<0?'negative':''}" style="height:${pos}%;${n<0?'top:'+100*hi/span:'bottom:'+(-100*lo/span)}%">
       <span>${shown(amount(f,n))}</span></span></span>`
   }
   const profit=f.kind==='summary'?'归母净利润':'合并净利润'
   return `<div class="mist-keys"><span>${profit}</span><span>经营现金流净额</span></div>
    <div class="mist-scale"><div class="mist-bars ${lo<0?'mixed':''}" style="--zero:${-100*lo/span}%;min-width:${width}px;--bar-width:${Math.max(labelWidth*7,42)}px">
     ${points.map((p,i)=>c.btn('aiCalc',bar(p,'profit',profit)+bar(p,'cash','经营现金流')+
      '<small>'+html(period(p))+'</small>',i,'mist-pair',period(p)+' · '+profit+' '+exact(amount(f,p.profit))+' 亿，经营现金流 '+exact(amount(f,p.cash))+' 亿 '+f.unit+'，查看原值')).join('')}
    </div></div>`
 }
 function priceLine(c,f){
   const values=f.points.map(p=>p.close),hi=Math.max(...values),lo=Math.min(...values)
   const coords=values.map((n,i)=>[500*i/(values.length-1),hi===lo?57:10+94*(hi-n)/(hi-lo)])
   return `<div class="mist-keys"><span>收盘价 · 不复权</span></div>
    ${c.btn('aiCalc',`<svg viewBox="0 0 500 114" preserveAspectRatio="none" aria-hidden="true">
      <polygon fill="var(--high)" points="0,114 ${coords.join(' ')} 500,114"/>
      <polyline points="${coords.join(' ')}" fill="none" stroke="var(--a)" stroke-width="2" vector-effect="non-scaling-stroke"/>
    </svg><span>${html(f.points[0].date)} · ${exact(values[0])}</span><span>${html(last(f.points).date)} · ${exact(last(values))}</span>`,'','mist-plot','查看不复权收盘价与计算过程')}`
 }
 function pinLinks(c,f){
   return Object.entries(subjects).filter(([k])=>f?.pins?.[k]).map(([k,title])=>
     c.btn('aiPin',symbol('file')+title+' '+Number(f.pins[k].page)+' 页',k,'accent')).join('')
 }
 function chartPanel(c,h){
   const f=graphic(c,h)
   if(!f){
     // A text-only review still has a path to its original evidence.
     const item=h.result.finding.refs.map(id=>citation(c,h,id)).find(Boolean)
     if(!item)return '<p class="mist-warning">本版没有可定位的核心依据，请先复核材料。</p>'
     return `<div class="mist-excerpt">
      <div class="mist-row">${symbol('file')}<b>${html(item.title)}</b>
       <small>${html(item.source)} · ${html(item.date)}${item.ocr?' · OCR':''}</small><i></i>
       ${c.btn('aiCite','查看依据 →',item.id,'accent')}</div>
      <p>${html(item.text)}</p>
     </div>`
   }
   const metric=indicator(f),price=f.kind==='price'
   return `<div class="mist-figures">
    <div class="mist-visual">
     <div class="mist-row"><h3>${price?'收盘走势':'利润与经营现金流'}</h3><i></i><small>${price?html(f.unit):(f.report?html(f.report)+' · ':'')+html(units(f.unit))+' · '+html(f.unit)}</small></div>
     ${price?priceLine(c,f):financialBars(c,f)}
    </div>
    <div class="mist-stat">
     <div class="mist-row"><h3>${metric.label}</h3><i></i><small>${html(metric.date)}</small></div>
     ${c.btn('aiCalc',html(metric.value),'','mist-value',metric.label+' '+metric.value+'，查看计算')}
     <span>${html(metric.detail)}</span>
     ${c.btn('aiCalc',symbol('lab')+'查看计算过程','','active')}
     <small>本机计算 · ${html(metric.note)}</small>
    </div>
   </div><div class="mist-row mist-sources">${pinLinks(c,f)}
     ${c.btn('aiCite',symbol('book')+html(citation(c,h,f.ref).title),f.ref,'accent')}
   </div>`
 }
 function answerPage(c,h){
   const {s,btn,v}=c,r=s.research,draft=followDraft(c,h)
   const {finding,hypothesis,counter,test,ask}=h.result
   const stale=h.result.poolVersion&&r.history[0]===h?r.changed:JSON.stringify(r.items)!==JSON.stringify(h.items)
   const valid=new Set(Object.keys(labels).flatMap(key=>h.result[key].refs).filter(id=>citation(c,h,id)))
   const archived=v.aiAnswer?.archive
   const versions=r.history.map((x,i)=>`<option value="${html(x.id)}" ${x.id===h.id&&!archived?'selected':''}>${i===0?'最新 · ':''}${html(x.created.slice(0,16).replace('T',' '))}</option>`)
   if(v.aiAnswer?.saved)versions.push('<option selected value="'+html(h.id)+'">历史研判 · '+html(h.created.slice(0,10))+'</option>')
   if(archived){
     const option=`<option selected value="${html(h.id)}">已存报告 v${archived.report.number} · ${html(h.created.slice(0,10))}</option>`
     const index=r.history.findIndex(x=>x.id===h.id)
     if(index<0)versions.push(option)
     else versions[index]=option
   }
   return `<section class="mist-thread scroll" tabindex="-1" aria-label="研判回答">
    <div class="mist-paper">
     <div class="mist-row mist-subnav">
      <div class="mist-links"><span aria-current="page">AI 对话</span>${btn('pdfList','财报精读','reports')}${btn('aiDeep','管理层','管理层')}${btn('aiDeep','同行对比','同行比较')}${btn('aiDeep','反证核查','反证研究')}${btn(h.run?'aiBook':'aiSummary','研究报告')}</div>
      <i></i><select id="mistVersion" aria-label="切换研判版本">${versions.join('')}</select>
     </div>
     <div class="mist-bubble">${html(h.question)}</div>
     <div class="mist-row mist-author"><span>${symbol('spark')}</span><b>Symbio AI</b><small>${html(h.task)}</small>
      <i></i><small>${html(h.model)} · ${valid.size} 处引用</small>
      ${h.audit&&valid.size&&Object.keys(labels).every(key=>h.result[key].refs.every(id=>valid.has(id)))?'<small class="mist-audited">'+symbol('shield')+'已核引用</small>':'<small class="mist-warning">引用待复核</small>'}
     </div>
     <h2 class="${finding.text.length>55?'mist-long':''}">${html(finding.text)}${refs(c,h,'finding')}</h2>
     <p class="mist-explain"><b>可能解释</b>${html(hypothesis.text)}${refs(c,h,'hypothesis')}</p>
     ${chartPanel(c,h)}
     <div class="mist-qualify">
      <p><b>反向线索</b>${html(counter.text)}${refs(c,h,'counter')}</p>
      <p><b>还需核实</b>${html(test.text)}${refs(c,h,'test')}</p>
     </div>
     <div class="mist-row mist-tools-row">
      ${btn('aiDraft',symbol('calendar')+'建复查任务','','primary')}
      ${btn('aiChallenge',symbol('shield')+'查找反证')}
      ${btn('page',symbol('calendar')+'核对公告','资讯')}
      ${btn('aiLab',symbol('lab')+'验证假设')}
      ${btn('aiSector',symbol('nodes')+'产业链')}
      ${ask?btn('aiSuggest',symbol('message')+html(ask),'ask','mist-suggestion'):''}
     </div>
     ${stale?'<p class="mist-warning">材料已有变化。上方保留原版，追问将预览当前资料与这版判断。</p>':''}
    </div>
   </section>
   <div class="mist-dock">
    <div class="mist-composer">
     <textarea id="mistQuestion" rows="1" maxlength="500" aria-label="继续追问" placeholder="继续追问，或核实这份判断…">${html(draft.text)}</textarea>
     <div class="mist-actions">
      ${btn('aiMaterials',symbol('clip')+'<span>资料 '+itemCount(s,draft)+'</span>','','mist-docs','选择追问材料')}
      <small data-task="${html(draft.task)}">${v.reviewBusy?'分析中…':html(draft.task)}</small>
      <button class="mist-submit primary" type="button" data-i="aiStudy" data-v="" title="预览追问" aria-label="预览追问"${v.reviewBusy?' disabled':''}>${symbol('arrow')}</button>
     </div>
    </div>
    <div class="mist-feedback" role="status"></div>
   </div>`
 }
 function detail(c,h,title,body){
   const stamp=[c.s.name,c.s.code,h.created.slice(0,16).replace('T',' ')].join(' · ')
   c.dialog(title,`<div class="mist-detail">
    <small>${html(stamp)}</small>${body}
    ${c.btn('close','返回回答','','primary')}</div>`)
   c.pop.scrollTop=0
   c.q('dialog header button')?.focus({preventScroll:true})
 }
 function calculation(c,h,k){
   const f=graphic(c,h)
   if(!f)return
   const price=f.kind==='price',full=f.kind==='consolidated'
   if(k==='return')k=followDraft(c,h).calc??''
   const selected=k!==''&&f.points[k]?Number(k):f.points.length-1
   followDraft(c,h).calc=String(selected)
   const latest=selected===f.points.length-1
   const m=indicator(latest?f:{...f,points:f.points.slice(0,selected+1),growth:null})
   const label=full?'合并净利润':'归母净利润'
   const rows=f.points.map((p,i)=>{
     if(price)return `<div class="mist-row"><span>${html(p.date)} · ${html(p.source)}</span><i></i><b>${exact(p.close)}</b></div>`
     return `<div class="mist-inputs ${i===selected?'chosen':''}">
       <div class="mist-row"><b>${html(p.start)} 至 ${html(p.term)}</b><i></i>
        ${full?'<b class="accent">'+(p.ratio==null?'不可比':shown(p.ratio)+'%')+'</b>':''}</div>
       <div class="mist-row"><span>${label}</span><i></i>${exact(amount(f,p.profit))}</div>
       <div class="mist-row"><span>经营现金流</span><i></i>${exact(amount(f,p.cash))}</div>
       <small>${html(p.source||f.source)} · 版本 ${html(p.version.slice(0,12))}</small>
       ${p.reason?'<small>'+html(p.reason)+'</small>':''}
      </div>`
   }).reverse().join('')
   detail(c,h,'计算过程',`<div class="mist-eq"><h3>${m.label} · ${html(m.date)}</h3>
     <strong>${html(m.value)}</strong><p>${m.formula}</p><small>${html(m.detail)}</small></div>
     <div class="mist-row"><h3>计算输入</h3><i></i><small>${price?'不复权 · ':html(units(f.unit))+' · '}${html(f.unit)}</small></div>
     ${rows}
     <p>本机按原值计算，展示时舍入。${full?'三表仅用于本机核算。合并净利润包含少数股东损益。':''}</p>
     <div class="mist-row mist-sources">${latest?pinLinks(c,f):''}
     ${h.run&&(full||price)?c.btn('aiVerifyCalc','核对原值记录',String(selected),'active'):''}
     ${c.btn('aiCite',symbol('book')+'引用 '+html(f.ref),f.ref,'accent')}
     ${c.btn('aiCalcPage',price?'查看行情 ↗':'查阅公司财报 ↗',String(selected),'active')}</div>`)
 }
 async function verifyCalculation(c,h,k){
   const f=graphic(c,h)
   if(!h.run||!f||!['consolidated','price'].includes(f.kind))return
   const price=f.kind==='price',point=f.points[k]
   const key=price?f.ref+':growth':point.term+':conversion'
   const wait=panel(c,'06','核对计算记录',tip('正在核对当时的报告版本与原值…'),c.btn('close','关闭'))
   const valid=()=>wait.valid()&&reading(c)===h
   try{
     const refs=c.v.aiAnswer.archive?.references||
       (await runCall(c,'Read',{id:h.run,code:c.s.code})).references
     if(!valid())return
     const id=refs.calculations[key]
     if(!id)throw Error('此版本没有对应的计算记录。')
     const request={scene:'invest',code:c.s.code,run:h.run,planVersion:h.planVersion,id}
     const {record,inputs}=await api('investCalculationRead',request,c.zone)
     if(!valid())return
     const expected=price?[last(f.points).close,f.points[0].close]:[point.cash,point.profit]
     if(record.id!==id||record.code!==c.s.code||inputs.length!==2||inputs.some((x,i)=>
          x.id!==record.inputs[i]||x.code!==c.s.code||x.unit!==f.unit||x.value!==expected[i]||
          !price&&(x.term!==point.term||x.version!==point.version)))throw Error('计算与本版回答不一致，请核对来源。')
     const rows=inputs.map((x,i)=>`<div class="mist-inputs"><div class="mist-row">
       <b>${html(x.title||(i?'期初收盘':'期末收盘'))}</b><i></i>${exact(x.value)} ${html(x.unit)}</div>
       <small>${html(x.term)} · ${html(x.source)} · 版本 ${html(x.version.slice(0,12))}</small>
       ${x.locator?c.btn('aiPin',symbol('file')+'第 '+Number(x.locator.page)+' 页',x.field,'accent'):''}</div>`).join('')
     detail(c,h,'已核对计算记录',`<div class="mist-eq"><h3>${html(record.formula)} · v${record.formulaVersion}</h3>
       <strong>${record.value==null?'不可比':shown(Number(record.value))+'%'}</strong>
       <small>${html(record.reason||'引用与本版计算输入一致')}</small></div>
       ${rows}<p>原值按基础单位列示，结果仅在显示时舍入。</p>${c.btn('aiCalc','返回计算',k,'active')}`)
   }catch(e){
     if(valid())detail(c,h,'计算记录暂不可用',`<p role="alert">${html(e.message)}</p>${c.btn('aiCalc','返回计算',k,'active')}`)
   }
 }
 function citedText(c,h,id){
   const item=citation(c,h,id)
   if(!item)return detail(c,h,'引用失效','<p>无法在这版回答中确认材料归属。</p>')
   const calc=item.calculation
   detail(c,h,'引用 '+html(id),`<h3>${html(item.title)}</h3>
    <small>${html(item.date)} · ${html(item.source)} · ${html((item.version||item.digest)?.slice(0,12)||'旧版本')}</small>
    <p class="mist-quote">${html(item.text)}</p>
    ${calc?'<h3>'+html(calc.formula)+'</h3>'+calc.values.map(x=>'<p>'+html(x)+'</p>').join(''):''}
    ${item.file?c.btn('aiPage','查看原文第 '+Number(item.page)+' 页',id,'active'):''}
    ${c.btn('aiAskHere','结合引用追问','cite/'+id,'active')}
    ${graphic(c,h)?.ref===id?c.btn('aiCalc',symbol('lab')+'查看图表计算','','active'):''}`)
 }
 // Bind the viewer to the document that just passed the issuer, digest and span checks.
 function bindPlate(c,h,request){
   const text=c.q('.mist-page'),pane=c.q('.mist-scan')
   const toggle=c.q('.mist-original'),zoom=c.q('.mist-zoom')
   const retry=c.q('.mist-retry'),status=c.q('.mist-issue'),image=c.q('.mist-scan img')
   let busy=false,ready=false
   const valid=()=>pane.isConnected&&c.pop.open&&c.active()&&c.v.code===c.s.code&&reading(c)===h
   function fail(message){
     busy=false
     if(!valid())return
     status.textContent=message
     retry.hidden=false
   }
   async function fetchPage(){
     if(busy||ready||!valid())return
     busy=true
     retry.hidden=true
     status.textContent='正在载入原页图…'
     try{
       const data=await api('investFilingImage',request,c.zone)
       if(!valid())return
       if(!data.image?.startsWith('data:image/jpeg;base64,'))throw Error('原页图格式无效。')
       image.onload=()=>{
         if(!valid())return
         ready=true;busy=false;image.hidden=false
         status.textContent=''
         zoom.hidden=pane.hidden
       }
       image.onerror=()=>fail('无法显示原页图，可重试或切回提取文字。')
       image.src=data.image
     }catch(e){fail(e.message)}
   }
   toggle.onclick=()=>{
     const show=pane.hidden
     pane.hidden=!show;text.hidden=show
     toggle.textContent=show?'提取文字':'原页图'
     zoom.hidden=!show||!ready
     if(show)fetchPage()
     else text.querySelector('mark')?.scrollIntoView({block:'center'})
   }
   retry.onclick=fetchPage
   zoom.onclick=()=>{
     const large=image.classList.toggle('enlarged')
     zoom.textContent=large?'适合宽度':'放大'
     if(!large)pane.scrollLeft=0
   }
 }
 async function pageText(c,h,a,k){
   const pin=a==='aiPin'&&graphic(c,h)?.pins?.[k]
   const ref=pin||citation(c,h,k),id=pin?pin.id:ref?.file
   const page=ref?.page,digest=ref?.digest
   if(!id||!digest||!Number.isInteger(page)||page<1){
     detail(c,h,'无法定位','<p>没有可核验的页码和原件版本。</p>');return
   }
   detail(c,h,'核对原文','<p class="mist-wait" role="status">正在核对本机原件…</p>')
   const wait=c.q('.mist-wait')
   const valid=()=>wait?.isConnected&&c.active()&&c.pop.open&&c.v.code===c.s.code&&reading(c)===h
   try{
     const request={id,page,expectedDigest:digest}
     const {doc,pages}=await api('investFilingOpen',request,c.zone)
     if(!valid())return
     const row=pages[page-1]
     if(doc.id!==id||doc.code!==c.s.code||doc.digest!==digest||row?.page!==page||
        (pin&&row.ocr))throw Error('原件版本、归属或页码不符。')
     const text=pin?pin.quote:ref.text
     const start=pin?pin.line-text.split('\n').length:null
     const offset=pin?row.text.split('\n').slice(0,start).reduce((n,x)=>n+x.length+1,0)
       :Number.isInteger(ref.offset)&&ref.offset>=0?[...row.text].slice(0,ref.offset).join('').length:-1
     if(!Number.isInteger(offset)||offset<0||!text||row.text.slice(offset,offset+text.length)!==text)
       throw Error('原件文字与记录不符，请核对版本。')
     detail(c,h,'原文 · 第 '+page+' 页',`<h3>${html(doc.title)}</h3>
      <small>${html(doc.source)} · ${html(doc.date)} · ${html(digest.slice(0,12))}</small>
      <div class="mist-row mist-page-actions"><span>${row.ocr?'OCR 文字，请核对原件。':''}${pin?subjects[k]+' · 原表单位为'+html(units(graphic(c,h).unit,pin.scale))+'（'+html(graphic(c,h).unit)+'）':''}</span><i></i>
        <button type="button" class="mist-zoom" hidden>放大</button>
        <button type="button" class="mist-original active">原页图</button>
      </div>
      <div class="mist-scan scroll" hidden>
       <div class="mist-issue" role="status"></div>
       <button class="mist-retry active" type="button" hidden>重新载入</button>
       <img alt="第 ${page} 页原件" hidden>
      </div>
      <div class="mist-page scroll">${html(row.text.slice(0,offset))}<mark>${html(text)}</mark>${html(row.text.slice(offset+text.length))}</div>
      ${c.btn('aiAskHere','结合本页追问',(pin?'pin/':'page/')+k,'active')}
      ${pin?c.btn('aiCalc','返回计算','return','active'):c.btn('aiCite','返回引用',k,'active')}`)
     bindPlate(c,h,request)
     c.q('.mist-page mark')?.scrollIntoView({block:'center'})
   }catch(e){
     if(valid())detail(c,h,'原文暂不可用',`<p role="alert">${html(e.message)}</p>
       ${c.btn(a,'重新核对',k,'active')}`)
   }
 }
 function suggest(c,h,key){
   const box=c.q('#mistQuestion')
   const text=key==='ask'?h.result.ask:'请挑战这版假设，列出最有力的反证，说明还缺什么材料。'
   if(!box||!text)return
   if(c.pop.open)c.pop.close()
   if(box.value.trim()&&box.value!==text){
     c.q('.mist-feedback').textContent='已保留你写的追问。清空后可填入建议。'
   }else{box.value=text;box.oninput()}
   box.focus()
 }
 // A volume is owned by this particular answer, never by the current ticker alone.
 const folioNum=n=>String(n+1).padStart(2,'0')
 const folioTime=t=>t.slice(0,16).replace('T',' ')
 function volume(c,data,peers=[],chapter=0){
   const key=c.v.aiAnswer,b=data.book
   if(!b||b.schema!==1||b.code!==c.s.code||b.review!==key.id||b.planVersion!==reading(c)?.planVersion||
      b.sections.length!==12||data.report&&data.report.practice!==c.zone)throw Error('报告与研判版本不匹配。')
   if(data.report)key.archive=data
   if(c.pop.open)c.pop.close()
   key.volume={data,peers,chapter}
   c.render()
 }
 async function loadVolume(c,h,peers=[],chapter=0){
   const key=c.v.aiAnswer
   if(key.archive?.book){volume(c,key.archive,[],chapter);return}
   const wait=panel(c,'book','研究报告',tip('正在核对章节、引文和原始版本…'),c.btn('close','取消'))
   const valid=()=>wait.valid()&&key===c.v.aiAnswer&&reading(c)===h
   try{
     const r=await runCall(c,'Read',{id:h.run,code:c.s.code})
     if(!valid())return
     if(r.review!==h.id||r.planVersion!==h.planVersion)throw Error('报告对应的研判版本不符。')
     const result=await api('investReportDraft',{...runKey(r),peers},c.zone)
     if(!valid())return
     c.pop.close()
     volume(c,result,peers,chapter)
   }catch(e){if(valid())c.pop.close();throw e}
 }
 function bookGraph(c,b){
   const {periods:list,sources}=b
   if(!list.length)return ''
   const max=Math.max(1,...list.flatMap(r=>[Math.abs(r.net),Math.abs(r.cfo)]))
   const series=(r,k)=>c.btn('aiBookRef',
     `<span class="vol-track"><span style="width:${Math.abs(r[k])/max*100}%"></span></span><b>${html(shown(r[k]/1e8))}</b>`,
     r.refs[k],'vol-'+k,sources[r.refs[k]].title+' '+sources[r.refs[k]].text)
   const negative=list.some(x=>x.net<0||x.cfo<0)
   return `<section class="vol-graph">
    <div class="mist-row"><b>利润与经营现金流</b><i></i><small>亿 ${html(sources[list[0].refs.net].unit)} · 点数字查依据</small></div>
    <div class="vol-axis"><small>报告期</small><small>合并净利润</small><small>经营现金流</small><small>净现比</small></div>
    ${list.map(r=>`<div class="vol-axis"><span>${html(r.term)}</span>${series(r,'net')}${series(r,'cfo')}
       ${c.btn('aiBookRef',html(sources[r.refs.conversion].text),r.refs.conversion,'active')}</div>`).join('')}
    ${negative?'<small>条长表示绝对值，正负以原值为准。</small>':''}
   </section>`
 }
 function volumePage(c,state){
   if(state.diff)return bookDiff(c,state)
   const {data,chapter:i}=state,{book:b,report:r}=data,{btn}=c,here=b.sections[i]
   const title=r?'已存报告 v'+r.number:'研究草稿'
   const links={2:'多期分析',3:'财务核查',4:'同行比较',5:'管理层',6:'估值分析',7:'反证研究',8:'反证研究'}
   const proof=(id,full=false)=>{
     const x=b.sources[id]
     return btn('aiBookRef',full?`<b>${html(id)}</b><span>${html(x.title)}<small>${html(x.code)} · ${html(x.term)} · ${html(x.version.slice(0,10))}</small></span><i></i>${x.locator?'第 '+x.locator.page+' 页':x.formula?'公式':'依据'} ↗`:html(id)+' ↗',id,full?'vol-index':'vol-cite',x.title+' · '+x.term)
   }
   const line=(v,n)=>`<section class="vol-block ${v.kind}"><div class="mist-row">
     <span>${v.kind==='ai'?symbol('spark')+' AI · ':''}${html(v.label)}</span>
     ${v.refs.map(id=>proof(id)).join('')}<i></i>${v.refs.length?btn('aiBookAsk','追问这段',String(n),'vol-inline'):''}</div><p>${html(v.text)}</p></section>`
   const gaps=b.sections.flatMap((s,n)=>s.gaps.map(text=>({n,text})))
   const shownGaps=i===9?gaps:gaps.filter(x=>x.n===i)
   const nav=(s,n)=>btn('aiBookChapter',`<span>${folioNum(n)}</span>${s.title}<i></i>${s.gaps.length?'<span class="vol-dot"></span>':''}`,String(n),n===i?'active':'',s.title+(s.gaps.length?' · 待补':''))
   const current=r?'已保存 · '+folioTime(r.created):'本机整理 · 未发送新请求'
   return `<section class="folio" aria-label="公司研究报告">
     <div class="vol-head mist-row">${btn('aiBookExit',symbol('back')+'研判回答','','accent')}
       <b>${html(b.name)} · 研究报告</b><span class="vol-tag">${title}</span><i></i>
       ${btn(shelf(c)?'aiShelfBack':'aiShelf',shelf(c)?.filters?'研究资料库':'公司档案')}
       ${r?.previous?btn('aiBookCompare','版本比较','','active'):''}
       ${r?btn('aiBookUpdate','补充材料','','accent'):''}
       ${btn('aiBookList',symbol('archive')+'已存报告')}
       ${!r?btn('aiBookSave',state.pending?'正在核对…':'保存本版','','primary'):''}
     </div>
     <div class="vol-layout">
      <aside class="vol-nav scroll"><small>章节目录　 /　12</small>${b.sections.map(nav).join('')}
        <small class="vol-key"><span class="vol-dot"></span> 本章有待核事项</small></aside>
      <select id="volSelect" aria-label="章节目录">${b.sections.map((s,n)=>`<option value="${n}" ${n===i?'selected':''}>${folioNum(n)}　${s.title}${s.gaps.length?' · 待补':''}</option>`).join('')}</select>
      <section class="vol-scroll scroll" tabindex="-1">
       <div class="vol-leaf"><div class="mist-row vol-kicker"><b>第 ${folioNum(i)} 章　/　12</b><i></i><small>${html(current)}</small></div>
       <h2>${i===0?html(b.question):here.title}</h2>
       <div class="vol-meta">${html(b.code)}　·　原研判截至 ${html(folioTime(b.cutoff))}${b.extras.updates?.length?'　·　另附 '+b.extras.updates.length+' 份补件':''}　·　原研判 ${html(b.model)}</div>
       ${i===11?here.blocks.map(x=>`<p>${html(x.text)}</p>${x.refs.map(k=>proof(k,true)).join('')}`).join(''):here.blocks.map(line).join('')}
       ${i===0||i===2?bookGraph(c,b):''}
       ${i===0?`<div class="vol-note">${symbol('shield')}<div>12 章中 ${b.sections.filter(x=>x.blocks.length).length} 章有内容，${Object.keys(b.sources).length} 条引用及计算。<br>本机按原研判和对应报表整理，AI 未审阅新增的本地对照。</div>
        ${btn('aiBookChapter','未知事项 ↗','9','accent')}</div>`:''}
       ${shownGaps.map(x=>`<div class="vol-note">${i===9&&x.n!==9?btn('aiBookChapter',b.sections[x.n].title+' ↗',String(x.n),'accent'):'<b>待核</b>'}<div>${html(x.text)}</div></div>`).join('')}
       <div class="mist-row vol-links">
        ${links[i]?btn('aiBookLink','打开'+links[i]+' ↗',links[i],'active'):''}
        ${i===4&&!r&&b.allowPeers&&b.periods.length?btn('aiBookPeers','选择报告同行','','accent'):''}
        ${i===10?btn('aiDraft','建立复查任务','','accent'):''}
        ${i===0?btn('aiBookChapter','查看证据附录 ↗','11','accent'):''}
        ${i===8?btn('bkMine','单独解锁我的判断 ↗','','accent'):''}
       </div></div>
      </section>
     </div>
     <div class="vol-foot mist-row">
      ${i?btn('aiBookChapter',symbol('back')+'上一章',String(i-1)):''}
      ${Object.keys(b.sources).length?btn('aiBookAsk',symbol('spark')+'结合本章追问','-1','accent'):''}
      ${btn('aiLab',symbol('lab')+'验证假设','','accent')}
      ${btn('aiSector',symbol('nodes')+'研究产业','','accent')}
      ${r?btn('bkAgenda',symbol('calendar')+'研究日历',r.id,'accent'):''}
      ${r?btn('aiBookIdea',symbol('flag')+'建立个人判断','','active'):''}
      ${state.turn?btn('aiBookReply','上轮讨论'):''}
      <i></i><small>${folioNum(i)}　/　12</small>
      ${i<11?btn('aiBookChapter','下一章'+symbol('next'),String(i+1),'active'):btn('aiBookChapter','回到摘要','0','active')}
     </div></section>`
 }
 function bookReference(c,state,id,returnTo=null){
   const b=state.data.book,s=b.sources[id]
   if(!s)return
   const loc=s.locator
   // Frozen change records retain chronological order. Show operands in formula order.
   const inputs=s.formula==='本期原值 − 上年同期原值'
     ?[...s.inputs].sort((left,right)=>b.sources[right].term.localeCompare(b.sources[left].term)):s.inputs
   const proof=inputs.map(key=>{
     const x=b.sources[key]
     const label='<span><small>'+html(key+' · '+x.term)+'</small>'+html(x.title)+'</span>'
     return command(c,'ref:'+key,label+'<b>'+html(x.text)+'</b>'+symbol('next'),'active vol-operand')
   }).join('')
   const back=()=>bookReference(c,state,id,returnTo)
   const ref=panel(c,'book',id+' · '+s.title,`<div class="vol-proof">
     <small>${html(s.code)}　·　${html(s.term)}　·　${s.formula?'本机复算':'当时材料'}</small>
     <h3>${html(s.text)}</h3>
     ${s.raw!=null?`<small>原值　${exact(s.raw)} ${html(s.unit)}</small>`:''}
     ${s.formula?`<p>${html(s.formula)}</p>${proof}`:''}
     ${loc?`<p class="mist-quote">${html(loc.quote)}</p><small>第 ${loc.page} 页　·　${loc.ocr?'OCR 待核':'原文'}　·　${html(loc.digest.slice(0,12))}</small>`:
       s.formula?'':tip('该条保留版本与原值，未定位原页。')}
     <p><small>记录版本　${html(s.version.slice(0,16))}</small></p></div>`,
     command(c,'back',returnTo?'返回上层':'返回报告')+(loc?command(c,'page','原件第 '+loc.page+' 页','primary'):''),async k=>{
       if(k.startsWith('ref:'))return bookReference(c,state,k.slice(4),back)
       if(k!=='page'||!loc)return returnTo?returnTo():c.pop.close()
       const show=(msg,image='')=>{
         const screen=panel(c,'book','第 '+loc.page+' 页 · '+s.title,msg+(image?`<img class="vol-page" alt="核对原件" src="${html(image)}">`:''),
            command(c,'back','返回依据'),back,true)
         screen.back=back
         return screen
       }
       const wait=show(tip('正在核对原件指纹…'))
       try{
         const res=await api('investFilingImage',{scene:'invest',id:loc.file,expectedDigest:loc.digest,page:loc.page},c.zone)
         if(wait.valid())show('',res.image)
       }catch(e){if(wait.valid())show(tip('原页暂不可用，保留已保存的引文。'+html(e.message)))}
     },true)
   ref.back=returnTo
   return ref
 }
 function bookPeers(c,h,state){
   const choices=c.v.pool.filter(x=>x.code!==c.s.code&&x.kind!=='index')
   const peers=state.peers.length?state.peers:typeof InvestResearch!=='undefined'?InvestResearch.reportPeers(c):[]
   const list=choices.map(x=>`<label><input type="checkbox" value="${html(x.code)}" ${peers.includes(x.code)?'checked':''}> ${html(x.name)}　${html(x.code)}</label>`).join('')
   panel(c,'book','选择报告同行',tip('仅在本机加入最多三家同期净现比。默认带入同行面板选择，保存后固定版本。')+
     `<div class="vol-choices">${list||'本资料区暂无其他企业。'}</div>`,command(c,'back','取消')+command(c,'add','刷新草稿','primary'),k=>{
      if(k!=='add')return c.pop.close()
      const codes=[...c.q('.vol-choices').querySelectorAll('input:checked')].map(x=>x.value)
      if(codes.length>3){toast('至多选择三家对照企业。');return}
      return loadVolume(c,h,codes,4)
   })
 }
 const reportCall=(c,op,body)=>api('investReport'+op,{scene:'invest',code:c.s.code,...body},c.zone)
 function canCompare(c,d){
   // Missing analysis is an incompatible response, never evidence that a chapter is unchanged.
   if(['added','removed','chapters','figures'].every(k=>Array.isArray(d?.[k]))&&
      ['views','gaps','revised','multiples'].every(k=>Array.isArray(d.analysis?.[k])))return true
   panel(c,'11','暂时无法比较版本',tip('比较资料不完整。已保留当前报告和阅读位置，请重新核对版本后再试。',true),
     c.btn('close','返回当前章节','','primary'))
   return false
 }
 function bookDiff(c,state){
   const {before,after,changes:d,number,params}=state.diff,{btn}=c
   const first='v'+number,next=params?'新草稿':'v'+state.data.report.number
   const sample=d.added.find(k=>/^S\d+$/.test(k))
   const ref=(side,key,full=false)=>{
     const s=(side==='old'?before:after).sources[key]
     if(!s)return '<small>无记录</small>'
     const label=s.title+' · '+s.term+(s.locator?' · 第 '+s.locator.page+' 页':'')
     const content=full?`<small>${html(key+'　'+label)}</small>${html(s.text)} ↗`:html(s.text)+' ↗'
     return btn('aiBookDiffRef',content,side+':'+key,full?'vol-change':'accent',label)
   }
   const finding=b=>b.sections[0].blocks.filter(x=>x.kind==='ai').map(x=>x.text).join(' ')||'缺少原研判。'
   const {views,gaps,revised,multiples}=d.analysis
   const lens=state.diff.lens||'all'
   const same=d.figures.filter(x=>x.same).length
   const substantive=views.filter(x=>!['一致','仅措辞'].includes(x.status)).length
   const valChanges=multiples.filter(x=>['变化','口径变','依据变'].includes(x.status)).length
   const financialLabel=d.figures.length?same+' 项财务一致':'缺财务原值'
   const headline=[['all','变化概览',d.chapters.length+' 章变动'],
      ['metrics','财务与估值',valChanges?valChanges+' 项估值变动':financialLabel],
      ['views','观点与反证',substantive?substantive+' 段待核':d.unchanged?'原研判未变':'仅措辞调整'],
      ['gaps','资料缺口',gaps.filter(x=>x.status!=='新版未列').length+' 条待查']]
   const tabs=headline.map(([k,label,hint])=>btn('aiBookLens',
     '<b>'+label+'</b><small>'+hint+'</small>',k,'delta-tab'+(lens===k?' active':''))).join('')
   const item=x=>`<div class="vol-row"><span>${html(x.title)}<small>${html(x.term)}</small></span>
       ${ref('old',x.old)}${ref('new',x.new)}<small class="${x.same?'steady':''}">${x.same?'一致':!x.old?'新增':!x.new?'缺项':'变化'}</small></div>`
   const major=d.figures.filter(x=>!x.same||x.term===d.figures[0].term&&['conversion','net','cfo','receivable'].includes(x.field))
   const rest=d.figures.filter(x=>!major.includes(x))
   const header=(label,hint)=>`<div class="mist-row vol-kicker"><b>${label}</b><i></i><small>${hint}</small></div>`
   const table=(label,rows)=>`<div class="vol-metrics"><div class="vol-row"><b>${label}</b><b>${first}</b><b>${next}</b><small>对照</small></div>${rows}</div>`
   const figures=()=>major.length?table('财务核对',major.map(item).join('')+(rest.length?
     `<details><summary>其余 ${rest.length} 项 · 点击数值查看当时的计算和原页</summary>${rest.map(item).join('')}</details>`:'')):
     tip('缺少同口径财务原值。')
   const pair=(a,b)=>`<div class="delta-pair"><div><small>${first}</small>${a}</div><div><small>${next}</small>${b}</div></div>`
   const metrics=()=>{
     const base=b=>{
       const v=b.extras.valuation
       return v?`<b>${html(v.price.date)}　·　${v.price.close} ${html(v.trade)}</b><small>未复权收盘　/　${exact(v.capital.value)} 股</small><small>收录于 ${html(folioTime(v.price.seen))}</small>`:
         '未记录可核算的估值输入'
     }
     return header('当时估值','本机按研究时点复算 · 未纳入假设情景')+pair(base(before),base(after))+
       table('估值倍数',multiples.map(x=>`<div class="vol-row"><span>${html(x.title)}<small>${html(x.drivers.join(' · '))}</small></span>
         ${ref('old',x.old)}${ref('new',x.new)}<small class="${x.status==='一致'?'steady':''}">${html(x.status)}</small></div>`).join(''))+
       header('财务原值与计算',financialLabel+' · 选择数值查看依据')+figures()
   }
   const opinions=()=>{
     const show=(x,side)=>!x?'本版未列出':`<p>${html(x.text)}</p>`+
        x.refs.map(k=>btn('aiBookDiffRef',html(k)+' ↗',side+':'+k,'vol-cite')).join('')
     return header('AI 原研判','本机核对文字和引文 · 语义变化需人工核实')+
       views.map(x=>`<div class="delta-claim"><div class="mist-row"><b>${html(x.label)}</b><i></i>
         <span class="vol-tag">${html(x.status)}${x.status==='解释待核'&&x.refsChanged?' · 引文变动':''}</span></div>
         ${pair(show(x.old,'old'),show(x.new,'new'))}</div>`).join('')
   }
   const issues=()=>header('待补资料','新版未列出的事项仍需查证')+
     gaps.map(x=>`<div class="delta-issue"><span class="vol-tag">${html(x.status)}</span><b>${html(x.chapter)}</b><span>${html(x.text)}</span></div>`).join('')
   const overview=()=>{
     const unique=(side,keys)=>keys.filter(k=>!revised.some(x=>x[side]===k)).map(k=>ref(side,k,true)).join('')
     const removed=unique('old',d.removed)
     const textSame=substantive?'待复核':d.unchanged?'未变':'仅措辞调整'
     return revised.map(x=>header('版本核对',html(x.status))+pair(ref('old',x.old,true),ref('new',x.new,true))).join('')+
       unique('new',d.added)+(removed?'<small>仅见于 '+first+'</small>'+removed:'')+
       (!d.added.length&&!d.removed.length?tip('两版引用的依据相同。'):'')+
       (sample?`<p>${html(after.sections[8].blocks.find(x=>x.refs.includes(sample))?.text||'请核对补件适用范围。')}</p>`:'')+
       figures()+header('AI 研判'+textSame,'本机逐段核对 · 未调用模型')+
       (d.unchanged?`<p>${html(finding(after))}</p>`:pair(html(finding(before)),html(finding(after))))+
       '<small>变动章节　'+(d.chapters.map(i=>html(after.sections[i].title)).join('　/　')||'无')+'</small>'
   }
   return `<section class="folio" aria-label="报告版本比较">
    <div class="vol-head mist-row">${btn('aiBookBack',symbol('back')+'返回报告','','accent')}
     <b>${html(after.name)} · 版本比较</b><span class="vol-tag">${first}　→　${next}</span><i></i>
     ${params?'<small>本机预览 · 尚未保存</small>':btn('aiBookOlder','阅读 '+first+' 原版','','active')}
    </div>
    <div class="vol-scroll scroll"><div class="vol-leaf vol-delta">
     ${header('证据变化','新增 '+(d.added.length-revised.length)+'　·　变动 '+revised.length+'　·　仅前版 '+(d.removed.length-revised.length)+'　·　本机比对')}
     <h2>${html(after.question)}</h2>
     <div class="delta-tabs" aria-label="差异分类">${tabs}</div>
     ${({all:overview,metrics,views:opinions,gaps:issues})[lens]()}
    </div></div>
    <div class="vol-foot mist-row"><small>${params?'另存新版，保留原版全部依据':'两版均已保存'}</small><i></i>
     ${!params?btn('bkDossier',symbol('lock')+'我的判断','','accent'):''}
     ${state.turn?btn('aiBookReply','上轮讨论'):''}
    ${params?btn('aiBookBack','放弃草稿')+btn('aiBookCommit','保存为新版本','','primary'):
      btn('aiBookDeltaAsk',symbol('spark')+'围绕变化追问','','primary')}
    </div></section>`
 }
 async function bookUpdate(c,state){
   const id=state.data.report.id
   const wait=panel(c,'book','补充材料',tip('正在核对本地披露版本…'),c.btn('close','取消'))
   const valid=scope=>scope.valid()&&state===c.v.aiAnswer?.volume
   let items
   try{({items}=await reportCall(c,'Sources',{id}))}
   catch(e){if(valid(wait))c.pop.close();throw e}
   if(!valid(wait))return
   function pick(index=0,page=1){
     if(!items.length)return panel(c,'book','补充材料',tip('本机暂无新收录的公司披露原件。可先到财报精读收录新材料，再从本版补充。'),c.btn('close','返回报告'))
     const scope=panel(c,'book','补充材料',`<h3>从新收录的原件选一段</h3>
       <p>仅列原研判时点之后可见、尚未用于本版的本公司披露。</p>
       <select id="volFile" aria-label="补充原件">${items.map((x,n)=>`<option value="${n}" ${index===n?'selected':''}>${html(x.title+' · '+x.date+' · '+x.pages+' 页')}</option>`).join('')}</select>
       <div class="mist-row vol-picker"><label for="volPage">原文页码</label><input id="volPage" type="number" min="1" step="1" value="${page}"></div>
       ${tip('先在本机核对原件指纹与页码。扫描识别页不用于补件。')}`,
       c.btn('close','取消')+command(c,'parts','查看原文','primary'),async k=>{
         if(k!=='parts')return
         const n=Number(c.q('#volFile').value),f=items[n],p=Number(c.q('#volPage').value)
         if(!Number.isInteger(p)||p<1||p>f.pages)throw Error('请填写这份材料内的页码。')
         const key={id,file:f.file,page:p}
         const parts=await reportCall(c,'Excerpts',key)
         if(!valid(scope))return
         const back=()=>pick(n,p)
         const select=panel(c,'book','选择补充原文',`<h3>${html(f.title)}</h3>
           <p>第 ${p} 页　·　原件 ${html(f.digest.slice(0,12))}　·　选一段预览变化</p>
           ${parts.items.map((x,i)=>command(c,'part:'+i,html(x.text)+' ↗','vol-change')).join('')||tip('本页没有符合研究范围的可用段落。')}`,
           command(c,'back','重选原页'),async cmd=>{
             if(cmd==='back')return back()
             const part=parts.items.find((_,i)=>cmd==='part:'+i)
             if(!part)return
             const input={...key,selection:part.selection}
             const draft=await reportCall(c,'Update',input)
             if(!valid(select)||!canCompare(c,draft.changes))return
             c.pop.close()
             state.diff={before:state.data.book,after:draft.book,changes:draft.changes,number:state.data.report.number,
               params:{...input,digest:draft.digest}}
             c.render()
           },true)
         select.back=back
       })
   }
   pick()
 }
 async function compareBook(c,state,action){
   const {report,book}=state.data,diff=state.diff
   const saving=action==='aiBookCommit'
   const wait=panel(c,'book','报告版本',tip(saving?'正在核对并保存新版…':'正在核对两版记录…'),saving?'':c.btn('close','取消'))
   const valid=()=>wait.valid()&&state===c.v.aiAnswer?.volume
   try{
     if(action==='aiBookCompare'){
       const r=await reportCall(c,'Compare',{id:report.id})
       if(!valid())return
       if(r.old!==report.previous||r.book.code!==book.code)throw Error('前版不匹配。')
       if(!canCompare(c,r.changes))return
       state.diff={before:r.book,after:book,number:r.number,changes:r.changes}
       c.pop.close();c.render();return
     }
     const id=saving?(await reportCall(c,'Append',diff.params)).id:report.previous
     if(!valid())return
     const packet=await reportCall(c,'Read',{id})
     if(!valid())return
     if(packet.report.id!==id||packet.report.code!==c.s.code||packet.report.practice!==c.zone||
        saving&&packet.report.previous!==report.id)throw Error('版本不匹配，请从已存报告重开。')
     c.pop.close()
     showAnswer(c,packet.review,packet)
     volume(c,packet,[],state.chapter)
     if(saving){
       c.v.aiAnswer.volume.diff={...diff,after:packet.book,params:null}
       c.render()
     }
   }catch(e){if(valid())c.pop.close();throw e}
 }
 // Follow-ups live only in the open reader. Every turn rebuilds its own authorization.
 function bookAsk(c,state,chapter,paragraph=-1,turn=null,edited=null){
   const {data}=state,{book:b,report:r}=data,section=b.sections[chapter]
   const block=section.blocks[paragraph]
   const options=block?block.refs:section.blocks.flatMap(x=>x.refs)
   const chosen=edited?.refs||turn?.request.refs||[...new Set(options)].slice(0,12)
   const text=edited?.question??(turn?'':block?'这段证据能说明什么，还有哪些解释需要核对？':'')
   const choices=[...new Set([...chosen,...Object.keys(b.sources)])].map(k=>{
     const s=b.sources[k]
     return `<label><input type="checkbox" value="${html(k)}" ${chosen.includes(k)?'checked':''}>
       <span><b>${html(k+'　'+s.title)}</b><small>${html(s.term)}${s.locator?' · 第 '+s.locator.page+' 页':''} · ${html(s.text)}</small></span></label>`
   }).join('')
   const title=(r?'v'+r.number:'草稿')+'　/　'+folioNum(chapter)+'　'+section.title
   const scope=panel(c,'book','结合报告追问',`<div class="mist-head">${symbol('spark')}<h3>${html(title)}</h3></div>
     ${block?`<p class="mist-quote">${html(block.text)}</p>`:''}
     <textarea id="volQuestion" maxlength="500" rows="3" aria-label="追问内容" placeholder="写下想核实的问题…">${html(text)}</textarea>
     <div class="mist-row"><b>本版依据</b><i></i><small id="volCount" aria-live="polite"></small></div>
     <div class="vol-select scroll">${choices}</div>
     ${turn?`<label><input type="checkbox" id="volPrior" ${!edited||edited.previous?'checked':''}> 带上上轮讨论</label><p>${html(turn.request.question)}</p>`:''}
     ${tip('只发送勾选材料。取消段落或上轮所用的任一依据，对应上下文会一并移除。讨论仅在本次阅读中保留。')}`,
     c.btn('close','取消')+command(c,'preview','预览发送范围','primary'),async k=>{
       if(k!=='preview')return
       const refs=picked(),question=c.q('#volQuestion').value.trim()
       if(!question||!refs.length||refs.length>12)throw Error('请填写问题并选取 1 至 12 条依据。')
       const prior=turn&&turn.request.refs.every(x=>refs.includes(x))&&c.q('#volPrior').checked
       const previous=prior?{question:turn.request.question,answer:turn.reply.answer,limit:turn.reply.limit,refs:turn.reply.refs}:null
       const anchor=r?{id:r.id}:{run:b.run,revision:data.revision,peers:state.peers,digest:data.digest}
       const request={anchor,chapter,paragraph,question,refs,previous}
       const preview=await reportCall(c,'AskPreview',request)
       if(!scope.valid()||state!==c.v.aiAnswer?.volume)return
       if(question!==c.q('#volQuestion').value.trim()||JSON.stringify(refs)!==JSON.stringify(picked())||
          turn&&!!prior!==c.q('#volPrior').checked)throw Error('追问内容已变化，请重新预览。')
       const edit=()=>bookAsk(c,state,chapter,paragraph,turn,request)
       const m=preview.runtime||{}
       const confirm=panel(c,'book','确认本次追问',`<div class="mist-head">${symbol('lock')}<h3>${html(title)}</h3><i></i><small>尚未发送</small></div>
         <p class="mist-query"><small>研究问题</small>${html(question)}</p>
         <div class="mist-facts"><div><span>模型</span><b>${html([m.provider,m.model].filter(Boolean).join(' · ')||'未配置')}</b></div>
          <div><span>服务</span><b>${html(m.host||m.backend||'未知')}</b></div>
          <div><span>上下文</span><b>${refs.length} 条依据${previous?' · 上轮讨论':''} · 仅调用 1 次</b></div></div>
         ${block&&block.refs.length&&block.refs.every(key=>refs.includes(key))?`<p class="mist-quote"><small>${html(block.label)}　·　作为问题背景</small><br>${html(block.text)}</p>`:''}
         ${preview.materials.map(x=>`<div class="vol-material"><b>${html(x.id+'　'+x.title)}</b><small>${html(x.term)}${x.page?' · 第 '+x.page+' 页':''}</small><p>${html(x.text)}</p></div>`).join('')}
         <details><summary>查看完整指令与发送正文</summary><pre>${html(preview.instructions||'')}\n${html(preview.prompt)}</pre></details>
         ${preview.ticket?tip('确认后发送至模型服务，可能产生费用。本次追问不改写报告。'):tip(html(m.error||'请配置模型服务。'),true)}`,
         command(c,'edit','返回修改')+(preview.ticket?command(c,'confirm','确认发送','primary'):''),async cmd=>{
           if(cmd==='edit')return edit()
           if(cmd!=='confirm'||!preview.ticket)return
           const wait=panel(c,'book','核对所选依据',tip('模型正在分析。返回后将复核版本、引用和数字…'),c.btn('close','关闭'))
           try{
             const reply=await reportCall(c,'AskGenerate',{...request,ticket:preview.ticket})
             if(!wait.valid()||state!==c.v.aiAnswer?.volume)return
             const result={request,reply}
             state.turn=result
             const pos=c.q('.vol-scroll')?.scrollTop||0
             c.pop.close()
             c.render()
             const page=c.q('.vol-scroll')
             if(page)page.scrollTop=pos
             bookReply(c,state,result)
           }catch(e){
             if(wait.valid())panel(c,'book','未完成追问',tip(html(e.message),true),command(c,'edit','重新核对问题'),edit,true)
           }
         },true)
       confirm.back=edit
     },true)
   const choicesNode=c.q('.vol-select')
   const picked=()=>[...choicesNode.querySelectorAll('input:checked')].map(x=>x.value)
   choicesNode.onchange=()=>{
     const refs=picked()
     c.q('#volCount').textContent='已选 '+refs.length+' / 12'+(block?.refs.length&&!block.refs.every(k=>refs.includes(k))?' · 已移除段落':'')
     if(turn){
       const box=c.q('#volPrior')
       box.disabled=!turn.request.refs.every(x=>refs.includes(x))
       if(box.disabled)box.checked=false
     }
   }
   choicesNode.onchange()
   c.q('#volQuestion').focus({preventScroll:true})
 }
 function bookReply(c,state,turn){
   const {request:x,reply:y}=turn,{book:b,report:r}=state.data
   const context=b.sections[x.chapter].blocks[x.paragraph]
   const scope=panel(c,'book','报告追问',`<div class="mist-head">${symbol('spark')}<h3>${r?'v'+r.number:'草稿'}　/　${html(b.sections[x.chapter].title)}</h3><i></i><small>本轮已完成</small></div>
     <p class="mist-query">${html(x.question)}</p>
     ${context?.refs.length&&context.refs.every(k=>x.refs.includes(k))?`<p class="mist-quote"><small>${html(context.label)}</small><br>${html(context.text)}</p>`:''}
     <div class="vol-reply"><small>AI 核查　·　${html(y.model)}</small>
       <p>${html(y.answer)}</p>
       ${y.refs.map(k=>command(c,'cite:'+k,html(k+' · '+b.sources[k].title)+' ↗','active')).join('')}
       <div class="vol-note"><b>待核</b><div>${html(y.limit)}</div></div></div>
     <h3>本轮研究过程</h3>
     <div class="vol-process"><span>01</span>本机核对版本与 ${x.refs.length} 条依据
       <span>02</span>按本次授权调用模型 1 次
       <span>03</span>复核版本和 ${y.refs.length} 条引用编号，检查数字格式</div>
     ${tip('引用编号已核对，解释仍需对照原文。关闭本次阅读后不保留讨论。')}`,
     c.btn('close','返回阅读')+command(c,'again','继续追问','primary'),k=>{
       if(k==='again')return bookAsk(c,state,x.chapter,x.paragraph,turn)
       if(k.startsWith('cite:')&&y.refs.includes(k.slice(5)))bookReference(c,state,k.slice(5),()=>bookReply(c,state,turn))
     },true)
   return scope
 }
 // Model calls finish on the public side. An unlock passes only the pinned report
 // reference and an optional unconfirmed suggestion into the private editor.
 const ideaLabels={logic:'候选假设',holds:'成立条件',failure:'失效条件',alternative:'竞争解释',measure:'观察指标'}
 function bookIdea(c,state,selected){
   const {book:b,report:r}=state.data
   if(!r)return
   const chapter=b.sections[state.chapter]
   const defaults=[...chapter.blocks.flatMap(x=>x.refs),...Object.keys(b.sources).filter(k=>/^S\d+$/.test(k)),
     last(b.periods)?.refs.conversion,...b.sections[8].blocks.flatMap(x=>x.refs)].filter(Boolean)
   const picked=selected||[...new Set(defaults)].slice(0,6)
   const htmlRows=[...new Set([...picked,...Object.keys(b.sources)])].map(k=>{
     const x=b.sources[k]
     return `<label><input type="checkbox" value="${html(k)}" ${picked.includes(k)?'checked':''}>
       <span><b>${html(k+'　'+x.title)}</b><small>${html(x.term+' · '+x.text)}</small></span></label>`
   }).join('')
   const valid=scope=>scope.valid()&&c.v.aiAnswer?.volume===state
   const scope=panel(c,'book','从报告建立判断',`<div class="mist-head">${symbol('shield')}<h3>报告 v${r.number}　/　选择依据</h3></div>
      <p class="mist-query">${html(b.question)}</p>
      <div class="mist-row"><b>公开引文与计算</b><i></i><small>请选择 1 至 8 条</small></div>
      <div class="vol-select scroll">${htmlRows}</div>${tip('可直接解锁后自己填写，或先请 AI 整理候选。个人判断和账本内容不参与这次模型调用。')}`,
      command(c,'manual','解锁后自己写')+command(c,'suggest',symbol('spark')+'预览 AI 整理范围','primary'),async k=>{
        const refs=[...c.q('.vol-select').querySelectorAll('input:checked')].map(x=>x.value)
        if(!refs.length||refs.length>8)throw Error('请保留 1 至 8 条依据。')
        const ref={kind:'report',id:r.id,code:b.code,number:r.number,refs}
        if(k==='manual')return InvestPortfolio.fromReport(c,ref)
        const preview=await reportCall(c,'IdeaPreview',{ref})
        if(!valid(scope))return
        const route=preview.runtime||{},back=()=>bookIdea(c,state,refs)
        const confirm=panel(c,'book','确认本次 AI 整理',`<div class="mist-head">${symbol('lock')}<h3>仅报告 v${r.number} · ${refs.length} 条依据</h3><i></i><small>尚未发送</small></div>
          <p class="mist-query">${html(b.question)}</p>
          <p>${html([route.provider,route.model,route.host||route.backend].filter(Boolean).join(' · '))}</p>
          ${preview.materials.map(x=>`<div class="vol-material"><b>${html(x.id+'　'+x.title)}</b><p>${html(x.text)}</p></div>`).join('')}
          <details><summary>完整指令与正文</summary><pre>${html(preview.instructions||'')}\n${html(preview.prompt)}</pre></details>
          ${tip(preview.ticket?'仅调用一次，可能产生费用。生成候选后由本人核对，不自动保存。':html(route.error||'暂无可用模型。'))}`,
          command(c,'edit','调整选材')+(preview.ticket?command(c,'send','确认并生成候选','primary'):''),async key=>{
            if(key==='edit')return back()
            if(key!=='send'||!preview.ticket)return
            const wait=panel(c,'book','整理判断候选',tip('正在根据本次授权整理假设与反证，完成后复核引用。'),c.btn('close','关闭'))
            try{
              const res=await reportCall(c,'IdeaGenerate',{ref,ticket:preview.ticket})
              if(!valid(wait))return
              const x=res.candidate
              const show=()=>{
                const reply=panel(c,'book','AI 整理的判断候选',`<div class="mist-head">${symbol('spark')}<h3>报告 v${r.number}　·　${html(res.model)}</h3><i></i><small>待本人核对</small></div>
                  <div class="idea-summary">${Object.entries(ideaLabels).map(([key,label])=>`<div><small>${label}</small><p>${html(x[key])}</p></div>`).join('')}</div>
                  <div class="mist-row idea-cites">${x.refs.map(id=>command(c,'cite:'+id,html(id+' · '+b.sources[id].title)+' ↗','active')).join('')}</div>
                  <div class="vol-process"><span>01</span>按本次授权读取 ${refs.length} 条公开依据<span>02</span>调用模型 1 次，整理假设和相反解释<span>03</span>核对 ${x.refs.length} 个引用编号，仍需人工核实内容</div>
                  ${tip('候选尚未保存。解锁后可以修改、标注证据方向，并填写复查日和本人理由。')}`,
                  command(c,'edit','重新选材')+command(c,'take','解锁并核对','primary'),cmd=>{
                    if(cmd==='edit')return back()
                    if(cmd.startsWith('cite:')&&x.refs.includes(cmd.slice(5)))return bookReference(c,state,cmd.slice(5),show)
                    if(cmd==='take'&&valid(reply))InvestPortfolio.fromReport(c,ref,x)
                  },true)
                reply.back=back
              }
              show()
            }catch(e){if(valid(wait))panel(c,'book','未完成整理',tip(html(e.message),true),command(c,'back','返回选材'),back,true)}
          },true)
        confirm.back=back
      },true)
 }
 function returnReport(c,data){
   const {report:r,review:h,book:b}=data
   if(r.practice!==c.zone||!c.v.pool.some(s=>s.code===r.code)||b.review!==h.id||b.code!==r.code)throw Error('无法在当前资料区打开原报告。')
   c.go('AI 投研',{code:r.code,prepare:next=>{
     if(shelf(next))shelf(next).opened=false
     next.v.aiQueue=false
     next.v.aiAnswer={code:r.code,id:h.id,archive:data,volume:{data,peers:[],chapter:0}}
   }})
 }
 async function bookAction(c,h,a,k){
   if(a==='aiBook')return loadVolume(c,h)
   const key=c.v.aiAnswer,state=key.volume
   if(!state||state.pending)return
   const {data}=state
   switch(a){
   case 'aiBookIdea':return bookIdea(c,state)
   case 'aiBookAsk':return bookAsk(c,state,state.chapter,Number(k))
   case 'aiBookReply':return bookReply(c,state,state.turn)
   case 'aiBookUpdate':return bookUpdate(c,state)
   case 'aiBookBack':delete state.diff;c.render();break
   case 'aiBookLens':
     if(state.diff&&['all','metrics','views','gaps'].includes(k)){
       state.diff.lens=k;c.render()
       c.q('.vol-scroll')?.scrollTo?.(0,0)
     }
     break
   case 'aiBookDiffRef':{
     const [side,id]=k.split(':')
     return bookReference(c,{data:{book:side==='old'?state.diff.before:state.diff.after}},id)
   }
   case 'aiBookCompare':case 'aiBookOlder':case 'aiBookCommit':
     if(!data.report||c.pop.open)return
     return compareBook(c,state,a)
   case 'aiBookDeltaAsk':{
     const {book:b}=data
     const added=state.diff.changes.added
     const update=added.find(k=>/^S\d+$/.test(k))
     const ratio=last(b.periods)?.refs.conversion
     const j=b.sections[0].blocks.findIndex(x=>x.kind==='ai'&&x.label==='待验证的解释')
     const claim=b.sections[0].blocks[j]
     const {lens,changes}=state.diff
     if(lens==='metrics'){
       const refs=[...changes.analysis.multiples.map(x=>x.new),ratio].filter(Boolean)
       if(refs.length)return bookAsk(c,state,refs.some(k=>k.startsWith('V'))?6:2,-1,null,
         {question:'仅按本版依据，财务与估值计算分别受哪些输入影响？哪些口径还需要核对？',refs})
     }
     const selected=update?[update,ratio]:added
     const refs=[...new Set([...selected,...(claim?.refs||[])].filter(Boolean))].slice(0,12)
     const question=lens==='gaps'?'所选材料仍不能回答什么？下一步优先补哪项资料？':
       lens==='views'?'请检查本版解释的反向证据，区分已知事实和待核实的假设。':
       update?'补件改变了原来的解释吗？还需要核对什么？':'本版证据能否支持研究结论？'
     return bookAsk(c,state,0,j,null,{question,refs})
   }
   case 'aiBookExit':delete key.volume;c.render();break
   case 'aiBookRef':bookReference(c,state,k);break
   case 'aiBookPeers':bookPeers(c,h,state);break
   case 'aiBookList':return reportList(c)
   case 'aiBookChapter':
     if(!data.book.sections[k])return
     state.chapter=Number(k);c.render()
     c.q('.vol-scroll')?.focus({preventScroll:true});break
   case 'aiBookLink':{
     const x=last(data.book.periods)
     const t={mode:k}
     if(x&&k!=='估值分析')Object.assign(t,{term:x.term,version:data.book.sources[x.refs.net].version})
     if(k==='同行比较'&&data.book.extras.peers.length)t.reportPeers=data.book.extras.peers.map(row=>row.code)
     c.go('研究',{prepare:next=>{next.v.work.finTarget=t}})
     break
   }
   case 'aiBookSave':{
     if(data.report)return
     state.pending=true;c.render()
     const valid=()=>c.active()&&c.v.aiAnswer===key&&key.volume===state&&c.v.page==='AI 投研'&&c.v.code===c.s.code
     try{
       const packet=await api('investReportSave',{...runKey({code:c.s.code,id:h.run,revision:data.revision}),
          peers:state.peers,digest:data.digest},c.zone)
       if(valid())volume(c,packet,state.peers,state.chapter)
     }finally{state.pending=false;if(valid())c.render()}
     break
   }
   }
 }
 function summary(c,h,version){
   detail(c,h,'研究报告 · '+(version?'已保存 v'+version:'本轮摘要'),`<h3>${html(h.question)}</h3>
     <p>${h.run?'只保存这版研判与引用，个人判断仍留在加密账本。':'历史研判仅可查看本轮摘要。'}</p>
     ${Object.entries(labels).map(([key,label])=>'<h3>'+label+'</h3><p>'+html(h.result[key].text)+refs(c,h,key)+'</p>').join('')}
     ${h.run&&!version?c.btn('aiSaveReport',symbol('archive')+'保存本版','','active'):''}
     ${c.btn('aiCompare','比较研判版本','','active')}
     ${c.btn('aiDraft','转为复查任务','','active')}`)
 }
 async function saveReport(c,h){
   if(!h.run||!h.planVersion)return
   const wait=panel(c,'reports','保存本版',tip('正在核对本轮引用…'),c.btn('close','关闭'))
   const r=await runCall(c,'Read',{id:h.run,code:c.s.code})
   const valid=()=>wait.valid()&&reading(c)===h
   if(!valid())return
   if(r.review!==h.id||r.planVersion!==h.planVersion)throw Error('报告对应的研判版本不符。')
   const {report}=await api('investReportSave',runKey(r),c.zone)
   if(valid())summary(c,h,report.number)
 }
 async function reportList(c,offset=0){
   const wait=panel(c,'reports','已存报告',tip('正在读取报告…'),c.btn('close','关闭'),null,true)
   const key={scene:'invest',code:c.s.code}
   const {items,more}=await api('investReportList',{...key,limit:8,offset},c.zone)
   if(!wait.valid())return
   const rows=items.map(x=>command(c,x.id,`${symbol('archive')}<span>${html(x.question)}
     <small>v${x.number} · ${html(x.created.slice(0,16).replace('T',' '))}</small></span>${symbol('next')}`))
   const scope=panel(c,'reports','已存报告',rows.length?`<div class="mist-modes">${rows.join('')}</div>`:
     tip('暂无报告。可在研判回答的「研究报告」中保存本版。'),
     command(c,'back','研究记录')+(offset?command(c,'prev','上一页'):'')+(more?command(c,'next','下一页'):''),async k=>{
       if(k==='back')return runsPanel(c)
       if(k==='prev'||k==='next')return reportList(c,offset+(k==='prev'?-8:8))
       const item=items.find(x=>x.id===k)
       if(!item)return
       const data=await api('investReportRead',{...key,id:k},c.zone)
       if(!scope.valid())return
       if(data.report.id!==k||data.report.code!==key.code||data.report.practice!==c.zone||
          data.review.id!==item.review||data.review.planVersion!==item.planVersion)throw Error('报告版本不符。')
       c.pop.close()
       showAnswer(c,data.review,data)
       if(data.book)volume(c,data)
     },true)
   scope.back=()=>runsPanel(c).catch(e=>toast(e.message))
 }
 function readingAction(c,h,a,k){
   switch(a){
   case 'aiAsOf':timeline(c,h);break
   case 'aiAskHere':askHere(c,h,k);break
   case 'aiCompare':compare(c,h);break
   case 'aiCite':citedText(c,h,k);break
   case 'aiPin':case 'aiPage':pageText(c,h,a,k).catch(e=>toast(e.message));break
   case 'aiCalc':calculation(c,h,k);break
   case 'aiCalcPage':{
     const f=graphic(c,h),pt=f?.points[k]
     if(!pt)return true
     c.go(f.kind==='price'?'盯盘':'研究',{reopen:{id:h.id,index:k},prepare:next=>{
       if(f.kind!=='price')next.v.work.finTarget={term:pt.term,version:pt.version,summary:f.kind==='summary'}
     }})
     break
   }
   case 'aiVerifyCalc':verifyCalculation(c,h,k).catch(e=>toast(e.message));break
   case 'aiCounter':case 'aiChallenge':
     detail(c,h,'反证核查',`<h3>待验证的解释</h3><p>${html(h.result.hypothesis.text)}${refs(c,h,'hypothesis')}</p>
      <h3>反向线索</h3><p>${html(h.result.counter.text)}${refs(c,h,'counter')}</p>
      <h3>验证条件</h3><p>${html(h.result.test.text)}${refs(c,h,'test')}</p>
      ${c.btn('aiAsOf','证据时点验证','','active')}
      ${c.btn('aiDeep','多角度反证研究','反证研究','active')} ${c.btn('aiSuggest','继续查反证','challenge','active')}`)
     break
   case 'aiSummary':summary(c,h,c.v.aiAnswer?.archive?.report.number);break
   case 'aiSaveReport':saveReport(c,h).catch(e=>toast(e.message));break
   case 'aiSuggest':suggest(c,h,k);break
   default:return false
   }
   return true
 }
 function bindComposer(c,h){
   const draft=h?followDraft(c,h):studyDraft(c),box=c.q('#mistQuestion')
   if(h){
     const thread=c.q('.mist-thread')
     thread.scrollTop=draft.scroll
     thread.onscroll=()=>{draft.scroll=thread.scrollTop}
     c.q('#mistVersion').onchange=e=>{
       const selected=c.s.research.history.find(x=>x.id===e.target.value)
       if(selected)showAnswer(c,selected)
     }
   }
   const changed=()=>{
     delete c.v.studyPreview
     const note=c.q('.mist-feedback')
     note.textContent=''
     if(!h&&!composing){
       if(!draft.manual)draft.task=intent(draft.text)
       c.q('#mistMode span').textContent=draft.task
       const {unknown,matches}=recognize(c,draft.text)
       if(unknown.length)note.textContent='当前行情库未找到 '+unknown.join('、')
       else if(matches.length)note.textContent=matches.length>1?'匹配 '+matches.length+' 只证券，预览前请确认主标的。':
         '识别到 '+matches[0].name+' · '+matches[0].code
     }
   }
   function fit(){
     if(!h)return
     box.style.height='auto'
     box.style.height=Math.min(box.scrollHeight,108)+'px'
   }
   if(h)fit()
   box.oninput=()=>{draft.text=box.value;changed();fit()}
   let composing=false
   box.addEventListener('compositionstart',()=>{composing=true})
   box.addEventListener('compositionend',()=>{composing=false;box.oninput()})
   box.onkeydown=e=>{
     if(e.key!=='Enter'||e.shiftKey||e.isComposing||composing||e.keyCode===229)return
     e.preventDefault()
     if(!e.repeat)action(c,'aiStudy')
   }
 }
 // One native dialog, including nested views. Keep edits local until the user applies them.
 const command=(c,k,text,cls='')=>c.btn('aiPanel',text,k,cls)
 const stamp=h=>h.created.slice(0,16).replace('T',' ')
 const identity=x=>JSON.stringify([x.id,x.code,x.version,x.digest,x.page,x.text,x.title,x.date,x.source,x.file,x.offset,x.uid])
 const selected=(s,draft)=>draft.picks?s.research.items.filter(x=>draft.picks.includes(identity(x))):s.research.items
 const itemCount=(s,draft)=>selected(s,draft).length
 const studyForm=c=>reading(c)?followDraft(c,reading(c)):studyDraft(c)
 const tip=(text,warn=false)=>`<div class="mist-note ${warn?'attention':''}">${symbol(warn?'flag':'shield')}<span>${text}</span></div>`
 const runKey=r=>({scene:'invest',code:r.code,run:r.id,revision:r.revision})
 const runCall=(c,op,r)=>api('investRun'+op,runKey(r),c.zone)
 const runBody=(code,{question,task,items,previous,options})=>({code,question,task,items,selection:items.map(x=>x.id),previous,options})
 function revoke(c,r){
   // A late revoke cannot affect a subsequent preview because each revision is unique.
   return runCall(c,'Revoke',r).catch(()=>{if(c.active())toast('未能核实撤权，请在研究记录中检查。')})
 }
 function forget(c){
   const p=c.v.confirm
   delete c.v.confirm
   if(p?.run)p.edit.revoking=revoke(c,p.run)
 }
 async function stepPreview(c,body,edit,valid){
   const signature=JSON.stringify(body)
   const args={scene:'invest',...body}
   if(edit.revoking)await edit.revoking
   if(!valid())return
   if(edit.run){
     let r=await runCall(c,'Read',edit.run)
     if(!valid())return
     if(edit.signature===signature){
       if(r.status==='failed')r=await runCall(c,'Resume',r)
       if(!valid())return
       return api('investStepPreview',runKey(r),c.zone)
     }
     Object.assign(args,{replaces:r.id,revision:r.revision})
   }
   if(edit.request?.signature!==signature){
     edit.request={signature,id:crypto.getRandomValues(new Uint32Array(4)).join('-')}
   }
   return api('investStepPreview',{...args,requestId:edit.request.id},c.zone)
 }
 const states={awaiting:'待确认',running:'AI 分析中',failed:'未完成',paused:'已暂停',cancelled:'已取消',
   superseded:'已修改',completed:'已完成',pending:'未开始',done:'已完成'}
 async function runsPanel(c,offset=0){
   const wait=panel(c,'runs','研究记录',tip('正在读取本机记录…'),c.btn('close','关闭'),null,true)
   const {items,more}=await api('investRunList',{scene:'invest',code:c.s.code,limit:8,offset},c.zone)
   if(!wait.valid())return
   const rows=items.map(r=>command(c,r.id,`${symbol('message')}<span>${html(r.question)}
     <small>${html(r.created.slice(0,16).replace('T',' '))} · ${runState(r)} · 已完成 ${r.done}/3 步 · ${html(r.id.slice(-6))}</small></span>${symbol('next')}`))
   const list=panel(c,'runs','研究记录',rows.length?`<div class="mist-modes">${rows.join('')}</div>`:tip('这只证券还没有分步研究记录。'),
     command(c,'reports','已存报告')+(offset?command(c,'prev','上一页'):'')+(more?command(c,'next','下一页'):'')+command(c,'refresh','刷新','active'),async k=>{
       if(k==='reports')return reportList(c)
       if(k==='prev'||k==='next'||k==='refresh')return runsPanel(c,offset+(k==='prev'?-8:k==='next'?8:0))
       const item=items.find(x=>x.id===k)
       if(!item)return
       const r=await runCall(c,'Read',item)
       if(list.valid())runDetail(c,r,offset)
     },true)
 }
 const runState=r=>({running:'AI 分析中',timeout:'请求超时',busy:'引擎繁忙',invalid:'核验未通过',empty:'已查待补',expired:'需重新核对',
   interrupted:'执行中断',capacity:'容量不足'}[r.error]||states[r.status])
 const clockText=t=>t?new Date(Date.parse(t)+28800000).toISOString().slice(11,19):'—'
 function elapsed(a){
   if(!a?.started)return ''
   const seconds=Math.max(0,Math.round(((a.ended?Date.parse(a.ended):Date.now())-Date.parse(a.started))/1000))
   return Number.isFinite(seconds)?(seconds>=60?Math.floor(seconds/60)+' 分 ':'')+seconds%60+' 秒':''
 }
 function stepEvidence(c,r,index){
   const items=r.plan?.items||[],calc=r.metrics||[],answer=r.answer
   const citations=part=>{
     const codes=new Set(part.refs)
     const links=items.map((x,i)=>codes.has(x.id)?command(c,'source-'+i,
       symbol('next')+html(x.id+' · '+x.title),'mist-step-ref'):'').join('')
     return links?`<div class="mist-step-refs">${links}</div>`:''
   }
   const facts=items.map((x,i)=>`<details class="mist-source" data-run-ref="${i}"><summary><b>${html(x.id)}</b>${html(x.title)}</summary>
     <small>${html(x.source)} · ${html(x.date)} · ${html((x.version||x.digest||'').slice(0,10))}</small>
     <p>${html(x.text)}</p></details>`).join('')
   const gaps=r.gaps||[]
   const gapRows=gaps.length?`<div class="mist-missing"><b>已查待补</b>${gaps.map(t=>'<p>'+html(t)+'</p>').join('')}</div>`:''
   if(index===0)return `<h3>材料与本机计算</h3><p>${items.length} 份公开材料 · 截至 ${html(r.plan?.cutoff?.slice(0,16).replace('T',' '))}</p>
     ${facts}${calc.map(x=>`<details class="mist-source"><summary>${html(x.term)} · ${x.name==='conversion'?'净现比':'收盘变化'}<i></i><b>${x.value==null?'不可比':shown(Number(x.value))+'%'}</b></summary>
     <p>${html(x.reason||x.formula)}</p></details>`).join('')}${gapRows}`
   if(index===2)return `<h3>核验与保存</h3>${answer?`<p>引用与选材版本已核对，回答已保存。</p>
     <div class="mist-checks">${Object.keys(labels).map(k=>`<div>${symbol('check')}${labels[k]}<i></i>${html(answer.result[k].refs.join(' · '))}</div>`).join('')}</div>
     <small>核验覆盖引文与数字，因果解释仍需本人复核。</small>`:
     '<p>仅在回答通过结构、材料版本与引用检查后保存。本轮尚未写入研判。</p>'}${gapRows}`
   const goal=modes.find(x=>x[1]===r.task)?.[3]||'检查问题所依据的变化，寻找反向线索与可验证条件。'
   const trace=(r.attempts||[]).slice().reverse()
   return `<h3>AI 分析 · ${html(r.task)}</h3>
     ${r.plan?.agenda?'<p>本轮范围　'+r.plan.agenda.map(x=>html(x.title)).join(' · ')+'</p>':''}
     ${answer?`<p class="mist-extract">${html(answer.result.finding.text)}</p>${citations(answer.result.finding)}
       <small>反向线索</small><p>${html(answer.result.counter.text)}</p>${citations(answer.result.counter)}`:
       `<p>${html(goal)}</p><div class="mist-chips">${items.map(x=>'<span>'+html(x.id+' · '+x.title)+'</span>').join('')}</div>`}
     ${trace.length?'<h4>调用记录</h4>':'<p>等待本次授权，尚未请求模型。</p>'}
     ${trace.map((a,i)=>`<div class="mist-call"><div class="mist-row"><b>第 ${trace.length-i} 次 · ${html(a.route?.model||'未报告型号')}</b>
       <i></i><small data-elapsed="${i}">${elapsed(a)}</small></div>
       <small>${clockText(a.started)} · ${html(a.route?.provider||'模型服务')} · ${a.sent===false?'未发送':a.sent===true?'已调用':a.ended?'外发状态未知':'等待返回'} · ${a.status==='done'?'已返回':runState({status:a.status,error:a.status})||'未完成'}</small></div>`).join('')}
     ${gapRows}`
 }
 function runDetail(c,r,offset=0,chosen=null){
   const back=()=>runsPanel(c,offset).catch(e=>toast(e.message))
   const ended=['cancelled','completed','superseded'].includes(r.status)
   const retry=r.status==='failed'&&r.error!=='empty'
   const canPreview=(r.status==='awaiting'||retry)&&r.budget.remaining&&!c.v.reviewBusy&&!c.v.aiQueue
   const index=chosen??(r.status==='completed'?2:1)
   const items=r.plan?.items||[],count=r.steps.length,attempt=r.attempts?.at(-1)
   const titles=['核对材料与版本','AI 分析与反证','核验引用并保存']
   const desc=[items.length+' 份材料 · '+(r.metrics||[]).length+' 项计算',attempt?.route?.model||r.task,
     r.review?'已保存至本机':'检查材料、数字与原文']
   const content=`<div class="mist-progress" data-p1>
    <div class="mist-pr-head"><div class="mist-row"><span>${symbol('spark')}${html(r.task)}</span><i></i><b>${runState(r)}</b></div>
     <h2>${html(r.question)}</h2><div class="mist-row"><div class="mist-meter">${r.steps.map(x=>`<i class="${x.status}"></i>`).join('')}</div>
     <small>已完成 ${r.done}/${count} 步</small></div></div>
    <div class="mist-process"><div><h3>执行步骤</h3><div class="mist-step-list">
    ${r.steps.map((x,i)=>command(c,'step-'+i,`<span>${x.status==='done'?symbol('check'):String(i+1).padStart(2,'0')}</span>
      <span><b>${titles[i]}</b><small>${html(desc[i])}</small></span>
      <small>${i===1&&x.status==='failed'?runState(r):states[x.status]}</small>`,
      'mist-node '+x.status+(index===i?' chosen':''))).join('')}</div>
      <div class="mist-pr-budget">${symbol('lock')}<span>已确认调用 ${r.budget.calls} 次 · 剩余 ${r.budget.remaining} 次
      <small>${r.budget.uncertain?'外发待核实 '+r.budget.uncertain+' 次 · ':''}费用未知 · 每次调用单独确认</small></span></div></div>
    <section class="mist-product">${stepEvidence(c,r,index)}</section></div></div>
    ${r.message?tip(html(r.message),true):''}
    ${r.inFlight?tip('已提交的请求可能产生费用。暂停会保留返回结果，取消后不会写入研判。'):''}
    ${r.status==='paused'&&r.done===2?tip('回复已暂存。恢复后核验并保存，无需再次调用模型。'):''}`
   const pending=!ended&&r.status!=='failed'
   const buttons=command(c,'back','研究记录')+(ended?'':command(c,'Cancel','取消研究'))+
     (pending?(r.status==='paused'?command(c,'Resume','恢复','primary'):command(c,'Pause','暂停','active')):'')+
     (!ended&&!r.inFlight&&(r.error||r.gaps?.length)?command(c,'materials','核对材料','active'):'')+
     (canPreview?command(c,'preview',retry?'重新预览第 2 步':'核对授权','primary'):'')+
     (r.answer?command(c,'answer','阅读回答'+symbol('next'),'primary'):'')
   const scope=panel(c,'progress','研究进度',content,buttons,async k=>{
     if(scope.busy)return
     if(k==='back')return back()
     if(/^(step|source)-\d+$/.test(k)){
       const source=k.startsWith('source-')?Number(k.slice(7)):null
       if(source!==null&&!r.plan?.items[source])return
       const selected=source===null?Number(k.slice(5)):0
       if(!r.steps[selected])return
       scope.chosen=selected
       const product=c.q('.mist-product')
       product.innerHTML=stepEvidence(c,r,selected)
       scope.node.querySelectorAll('.mist-node').forEach((x,i)=>x.classList.toggle('chosen',i===selected))
       const ref=source===null?null:product.querySelector(`[data-run-ref="${source}"]`)
       if(ref){
         ref.open=true
         ref.querySelector('summary').focus({preventScroll:true})
         ref.scrollIntoView({block:'nearest'})
       }else if(scope.node.clientWidth<740)product.scrollIntoView({block:'nearest'})
       return
     }
     if(k==='answer'&&r.answer){
       c.pop.close()
       showAnswer(c,r.answer)
       return
     }
     const body=r.plan&&runBody(r.code,r.plan)
     if(k==='materials'||k==='preview'&&canPreview){
       const edit={run:r,signature:JSON.stringify(body),text:r.question,task:r.task,options:r.plan.options,picks:r.plan.items.map(identity),
         history:c.s.research.history.find(x=>x.id===body.previous),reopened:true}
       if(k==='materials'){
         if(r.error==='expired')edit.picks=c.s.research.items.map(identity)
         return materials(c,edit)
       }
       scope.busy=true
       return preview(c,body,edit,scope)
     }
     if(!['Cancel','Pause','Resume'].includes(k))return
     scope.busy=true
     try{
       let next=await runCall(c,k,r)
       if(!scope.valid())return
       if(next.status==='completed'){
         next=await runCall(c,'Read',r)
         if(!scope.valid())return
         if(next.answer&&!c.s.research.history.some(x=>x.id===next.review))c.s.research.history.unshift(next.answer)
       }
       runDetail(c,next,offset,scope.chosen)
     }finally{scope.busy=false}
   })
   Object.assign(scope,{back,chosen,runId:r.id})
   async function refresh(){
     if(!scope.valid()||scope.busy)return
     try{
       const next=await runCall(c,'Read',r)
       if(!scope.valid()||scope.busy)return
       if(next.revision!==r.revision){
         const top=c.q('.mist-inner').scrollTop
         runDetail(c,next,offset,scope.chosen)
         c.q('.mist-inner').scrollTop=top
         return
       }
       const timer=c.q('[data-elapsed="0"]')
       if(timer)timer.textContent=elapsed(attempt)
       setTimeout(refresh,1500)
     }catch(e){if(scope.valid())c.q('.mist-end [role=status]').textContent='更新中断，请从研究记录重新打开。'}
   }
   if(r.inFlight)setTimeout(refresh,1500)
 }
 function panel(c,num,title,content,buttons,run,drawer=false){
   const {v,s,pop}=c
   delete v.studyPreview;forget(c)
   c.dialog(title,`<div class="mist-panel ${drawer?'drawer':''}" data-panel="${num}">
     <div class="mist-inner scroll">
      <div class="mist-context">${symbol(num==='sector'?'nodes':'daily')}<b>${num==='sector'?'产业链研究':html(s.name)}</b><span>${num==='sector'?'本机公开资料':html(s.code)}</span><i></i>${c.zone?'练习区':'正式区'}</div>
      ${content}
     </div>
     <div class="mist-end"><span role="status"></span>${buttons}</div>
    </div>`)
   const node=c.q('.mist-panel')
   const scope={node,run,num,valid:()=>c.active()&&v.live&&v.pool.includes(s)&&v.code===s.code&&
     v.page==='AI 投研'&&pop.open&&v.mistPanel===scope&&node?.isConnected}
   v.mistPanel=scope
   pop.scrollTop=0
   pop.oncancel=e=>{
     if(scope.valid()&&scope.back){e.preventDefault();scope.back()}
   }
   pop.onclose=()=>{
     if(pop.open)return
     pop.oncancel=pop.onclose=null
     delete v.mistPanel;delete v.studyPreview;forget(c)
   }
   c.q('dialog header button')?.focus({preventScroll:true})
   return scope
 }
 // A snapshot may contain later revisions. Match investment.as_of in ingestion order.
 const instant=value=>typeof value==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(value)?Date.parse(value):NaN
 const localTime=ms=>new Date(ms+28800000).toISOString().slice(0,16)
 function visibleAt(s,limit){
   return (s.events||[]).map(e=>[...(e.earlier||[]),e].reverse().find(row=>
     row.evidence?.version&&instant(row.evidence.visible)<=limit))
     .filter(Boolean).sort((a,b)=>instant(b.evidence.visible)-instant(a.evidence.visible))
 }
 function timeline(c,h){
   const limit=instant(c.v.db.now)
   const bound=Number.isFinite(limit)?new Date(limit+28800000).toISOString().slice(0,19):''
   const back=()=>readingAction(c,h,'aiChallenge')
   const scope=panel(c,'10','证据时点验证',`<div class="mist-row"><h3>查询时点</h3><i></i><small>北京时间 · UTC+8</small></div>
     <div class="mist-row mist-cut"><input type="datetime-local" step="1" aria-label="查询时点" id="mistAt" max="${bound}" value="${bound}">${command(c,'reset','恢复最新','active')}</div>
     <div class="mist-results" aria-live="polite"></div>
     ${tip('只核对本机已收录的披露版本。时点不明的材料已排除，原回答和研究范围保持不变。')}`,
     command(c,'back','返回反证核查')+c.btn('close','完成','','primary'),k=>{
       if(k==='back')return back()
       if(k==='reset'){field.value=bound;update()}
     },true)
   scope.back=back
   const field=c.q('#mistAt'),area=c.q('.mist-results')
   function update(){
     const time=instant(field.value+'+08:00')
     if(!bound||!Number.isFinite(time)||time>limit||field.validity?.valid===false){
       area.innerHTML=tip(!bound?'资料库没有可靠的时间戳，暂时无法核查。':'请选择不晚于本机快照的完整时间。',true)
       return
     }
     const events=visibleAt(c.s,time)
     const results=events.map(x=>
         `<details><summary><b>${html(x.title)}</b><small>${html(localTime(instant(x.evidence.visible)).replace('T',' '))} · ${html(x.source)}</small></summary>
          <p>${html(x.text)}</p><small>版本 ${html(x.evidence.version.slice(0,12))}</small></details>`).join('')||'<p>这个时点还没有可核验的资料。可调整时间再查。</p>'
     area.innerHTML=`<div class="mist-row"><h3>当时可见</h3><i></i><small>${events.length} 份材料</small></div><div class="mist-events">${results}</div>`
   }
   field.oninput=update
   update()
 }
 function basis(c,h){
   const {s}=c,code=s.code,exchange=({SH:'上海证券交易所',SZ:'深圳证券交易所',BJ:'北京证券交易所',HK:'香港交易所'})[code.split('.')[1]]
   const f=h&&graphic(c,h)
   // A saved answer never inherits a newer period, issuer, original or FX input.
   const financial=h&&f&&f.kind!=='price'?f:null
   const latest=!h&&s.research.profile?.code===code?s.research.profile:null
   const summaries=h?[]:visibleAt(s,instant(c.v.db.now)).filter(e=>
     e.uid?.startsWith('period-')&&e.term&&e.start&&e.unit&&(!e.code||e.code===code))
     .sort((a,b)=>b.term.localeCompare(a.term))
   const summary=summaries.find(x=>!latest||x.term===latest.term)
   const period=h?financial?.points?.at(-1):latest||summary
   const quote=s.currency,unit=financial?.unit||period?.unit,bar=s.bars?.at(-1)
   const pub=latest?.publication,annual=(financial||period)?.report==='年报'
   const row=(label,value)=>`<div><span>${label}</span><b>${html(value||'待核对')}</b></div>`
   const warning=!period?'缺少可核实的报告，无法确认财年与列报币种。':
     !quote||!unit?'币种不完整，无法核对换算范围。':
     quote!==unit?'同币种的利润和现金流可直接比较。报价与列报币种不同，缺少同日汇率时已阻止直接换算。':
     '两项币种一致。跨公司比较仍需核实报告期和会计口径。'
   const conflict=latest&&[summary?.unit,latest.previousUnit].find(x=>x&&x!==unit)
   const duplicate=c.v.pool.some(x=>x.code!==code&&x.name===s.name)
   const fx=!h&&quote&&unit&&unit!==quote&&Number.isFinite(bar?.close)
   panel(c,'07',code.endsWith('.HK')?'港股口径核对':'公司与证券核对',`<div class="mist-head">${symbol('shield')}<h3>${html(exchange)} · ${html(code)}</h3><i></i><small>${h?'本轮研判':'当前资料库'}</small></div>
     <div class="basis-currencies"><div><small>当前报价币种</small><b>${html(quote||'待核')}</b></div>
     ${symbol('swap')}<div><small>财报列报币种</small><b>${html(unit||'待核')}</b></div></div>
     ${duplicate?tip('存在同名证券，仅核对 '+html(code)+' 的材料，未合并其他市场的资料。',true):''}
     ${conflict?tip('来源币种存在差异　'+html(conflict)+' → '+html(unit)+'。本页展示最新三表标记，历史版本保留，请对照原文。',true):''}
     <div class="mist-facts">${row('发行人标识',latest?.issuer||'未提供 · 按上市证券隔离')}
      ${row('报告期间',period&&period.start+' 至 '+period.term)}
      ${row('财年截止',latest?.fiscal||(annual?period?.term:'需年报确认'))}
      ${row('会计准则',latest?.standard)}
      ${row('财报来源',financial?.source||period?.source)}
      ${row('材料版本',(period?.version||period?.evidence?.version)?.slice(0,12))}
      ${pub?row(latest.kind,pub.date+' · '+pub.source):''}
      ${pub?row('原文',pub.title):''}
      ${row('文件摘要',latest?.digest?.slice(0,12)||(h?'请核对当期引用':'未匹配原件'))}</div>
     ${tip(warning,!period||!quote||!unit||quote!==unit)}
     ${fx?`<details class="basis-rate"><summary>按收盘日手动核算 · ${html(bar.date)}</summary>
       <p>仅限本次试算，汇率由本人核对，不写回财报或用于自动估值。</p>
       <label>1 ${html(quote)} 兑换 ${html(unit)}<input id="basisRate" type="number" min="0" step="any"></label>
       <label>汇率日期<input id="basisDay" type="date" value="${html(bar.date)}"></label>
       <label>来源<input id="basisFrom" maxlength="80" placeholder="填写同日汇率来源"></label>
       <p role="status" id="basisResult">请填写同日汇率和来源。</p></details>`:''}`,
     c.btn('close','返回')+c.btn('aiOpenPage','查阅公司财报','研究','primary'),null,true)
   const out=c.q('#basisResult')
   if(fx&&out){
     const fields=['#basisRate','#basisDay','#basisFrom'].map(k=>c.q(k))
     for(const el of fields)el.oninput=()=>{
       const [rate,day,source]=fields.map(x=>x.value.trim()),n=Number(rate),value=n*bar.close
       out.textContent=day===bar.date&&source&&n>0&&Number.isFinite(value)?
         `${bar.close} ${quote} × ${rate} ≈ ${value.toFixed(2)} ${unit}　·　${day}　${source}`:'请填写同日正汇率及来源。'
     }
   }
 }
 function askHere(c,h,ref){
   const [from,key]=ref.split('/')
   const f=graphic(c,h),pin=from==='pin'&&f?.pins?.[key]
   const item=citation(c,h,pin?f.ref:key)
   if(!item)return
   const page=pin?.page||item.page
   const place=page?'第 '+page+' 页 · ':''
   const label=place+(pin?subjects[key]:item.title)
   const quote=pin?pin.quote:item.text
   const note=pin?'页码与选段写在可编辑问题中，独立材料为 '+item.title+'。':'仅预选这条引用，下一步可以增减材料。'
   const drafts=followDraft(c,h).excerpts??=new Map()
   const draft=drafts.get(ref)??`请结合${label}${pin?'「'+quote.slice(0,125)+'」':''}，核对这版判断还有哪些证据缺口？`
   const back=()=>from==='cite'?citedText(c,h,key):pageText(c,h,pin?'aiPin':'aiPage',key)
   const scope=panel(c,'08','结合本页追问',`<h3>${html(label)}</h3>
     <small>${html(stamp(h))} · 版本 ${html((pin?.digest||item.version||item.digest)?.slice(0,12)||'待核对')}</small>
     <p class="mist-quote">${html(quote)}</p><h3>追问内容</h3>
     <textarea id="mistFollow" rows="4" maxlength="500" aria-label="追问内容">${html(draft)}</textarea>
     ${tip(html(note)+' 核对授权范围时将更新下方追问草稿。')}`,
     command(c,'back','返回材料')+command(c,'plan','查看计划'+symbol('next'),'primary'),k=>{
       if(k==='back')return back()
       if(k!=='plan')return
       const edit={text:box.value,task:tasks[2],history:h,pageNote:label+' · '+note,picks:[identity(item)]}
       if(!selected(c.s,edit).length)return gap(c,edit,'这份材料已更新或移除。旧版原文仍可查阅，请重新核对可用材料。')
       editPlan(c,edit)
     })
   scope.back=back
   const box=c.q('#mistFollow')
   box.oninput=()=>drafts.set(ref,box.value)
   box.focus({preventScroll:true})
 }
 function compare(c,h,other){
   const list=c.s.research.history.filter(x=>x.id!==h.id)
   const peer=list.find(x=>x.id===other)||list[0]
   const back=()=>readingAction(c,h,'aiSummary')
   let body=tip('只有一版已保存研判。完成下一次研判后，可在这里核对变化。')
   if(peer){
     const ordered=c.s.research.history.filter(x=>x===h||x===peer)
     const [fresh,old]=ordered
     const oldIds=new Set(old.items.map(identity)),newIds=new Set(fresh.items.map(identity))
     const changes=(x,ids)=>x.items.filter(i=>!ids.has(identity(i)))
     const added=changes(fresh,oldIds),removed=changes(old,newIds)
     const head=(x,label)=>`<div><small>${label}${x===h?' · 当前阅读':''}</small><b>${html(stamp(x))}</b></div>`
     const field=(label,a,b)=>`<h3>${label}<small>${a===b?'相同':'有变化'}</small></h3><div class="mist-diff"><p><small>较早 · ${html(stamp(old))}</small>${html(a)}</p><p><small>较新 · ${html(stamp(fresh))}</small>${html(b)}</p></div>`
     const diff=(label,items)=>items.map(x=>`<details><summary>${label} · ${html(x.title)}　${html(x.date)}</summary><p>${html(x.text)}</p></details>`).join('')
     body=`<div class="mist-row"><h3>对照研判</h3><i></i>
       <select id="mistCompare" aria-label="选择对照研判">${list.map((x,i)=>`<option value="${i}" ${x===peer?'selected':''}>${html(stamp(x))} · ${html(x.question.slice(0,12))}</option>`).join('')}</select></div>
       <div class="mist-diff mist-diff-head">${head(old,'较早')+head(fresh,'较新')}</div>
       <div class="mist-chips"><span>新增材料 ${added.length}</span><span>移出材料 ${removed.length}</span></div>
       ${diff('新增',added)+diff('移出',removed)}
       ${old.question!==fresh.question?field('研究问题',old.question,fresh.question):''}
       ${Object.entries(labels).map(([key,name])=>field(name,old.result[key].text,fresh.result[key].text)).join('')}
       ${tip('仅比较两轮已保存的研判摘要。材料版本替换会分别计入新增与移出，旧记录不会改写。')}`
   }
   const scope=panel(c,'09','研究版本比较',body,command(c,'back','返回摘要')+
     (peer?command(c,'read','阅读对照版','primary'):''),k=>{
       if(k==='read'&&peer){c.pop.close();showAnswer(c,peer)}
       else back()
     },true)
   scope.back=back
   if(peer)c.q('#mistCompare').onchange=e=>{
     compare(c,h,list[e.target.value]?.id)
     c.q('#mistCompare').focus()
   }
 }
 function permissions(c,notice=''){
   const {v,zone}=c,daily=v.db.daily,clock=!zone&&daily.clock,grant=v.inbox?.auto
   const row=(label,text,key)=>`<div><span>${label}</span><b>${html(text)}</b>${key?command(c,key,'撤销','active'):''}</div>`
   const scope=panel(c,'12','资料与权限',`<div class="mist-head">${symbol('lock')}<h3>本次研究范围</h3><i></i><small>逐次确认</small></div>
     <div class="mist-facts">
       ${row('公开证据',c.s.research.items.length+' 条可选')}
       ${row('模型服务',S.available?'已配置 · 发送前核对':'未配置')}
       ${row('个人账本','不在本次授权范围内')}
     </div><h3>自动功能</h3>
     <div class="mist-facts">
       ${row('每日简报',zone?'练习区不可用':clock?.review?'待重新授权':clock?.enabled?clock.time+' · '+clock.model+
         (clock.scope?' · '+clock.scope.codes.length+' 只 · 剩余 '+(clock.budget-clock.spent)+' 次':''):clock?'已关闭':'状态未知',clock?.enabled?'clock':'')}
       ${row('异动核验',grant?grant.code+' · 剩余 '+grant.remaining+' 次':v.inbox?'无授权':'尚未读取',grant?'alerts':'')}
     </div>
     <p>单次研判只发送预览中的问题、指令与材料。跟踪假设会附带所选的历史判断。</p>
     ${tip('账本需单独解锁。撤销自动功能会阻止后续请求，已经发出的请求无法撤回。模型服务由公共设置管理。')}`,
     c.btn('database','管理行情库')+c.btn('close','完成','','primary'),async k=>{
       if(scope.busy||!(k==='clock'&&clock?.enabled||k==='alerts'&&grant))return
       scope.busy=true
       const status=c.q('.mist-end [role=status]')
       status.textContent='正在撤销…'
       try{
         const result=k==='clock'?await api('investClockSet',{enabled:false},false):
           await api('investAlertPermit',{scene:'invest',enabled:false},zone)
         if(result?.enabled!==false)throw Error('未确认撤销，请重试。')
         if(k==='clock'&&daily.clock===clock)daily.clock=result
         if(k==='alerts'&&v.inbox?.auto===grant)v.inbox.auto=null
         if(scope.valid())permissions(c,'已撤销'+(k==='clock'?'每日简报':'异动核验')+'授权。')
       }catch(e){
         if(scope.valid())status.textContent=e.message
       }finally{scope.busy=false}
     },true)
   if(notice)c.q('.mist-end [role=status]').textContent=notice
 }
 const modes=[
   ['message','快速问答','解释概念或已有材料','聚焦一个问题，区分原文与解释。'],
   ['spark','公司深度研究','业务、财务质量与风险','核对业务线索、利润与现金流，列出竞争解释和缺口。'],
   ['book','财报精读','核查科目与披露版本','核对披露期间、币种和科目。缺少原文时标明待补。'],
   ['swap','同行对比','准备同口径比较材料','只分析本公司，列出可比指标和待补的同行数据。'],
   ['nodes','产业研究','产品与上下游线索','只核对本公司披露的产业关系，列出待验证环节。'],
   ['shield','反证研究','寻找相反证据与失效条件','寻找相反证据，说明什么情况会推翻原判断。'],
   ['lab','假设验证','进入本机历史样本实验'],
   ['lock','组合复核','单独解锁个人账本']
 ]
 const studyModes=modes.slice(0,6).map(x=>x[1])
 function intent(text){
   if(/我的?(?:持仓|账户|仓位|组合)|组合复核|持仓成本|账本/.test(text))return '组合复核'
   if(/回测|假设验证|历史样本|胜率|因子实验|验证假设|净现比.*(?:次年|分组)|质量.*权重/.test(text))return '假设验证'
   if(/推翻|反证|质疑|反向证据/.test(text))return '反证研究'
   if(/同行|同业|对标|横向对比/.test(text))return '同行对比'
   if(/产业|行业|上游|下游|供应链/.test(text))return '产业研究'
   if(/财报|年报|季报|半年报|中报|附注/.test(text))return '财报精读'
   if(/深度|深入|全面|业务|盈利质量|经营风险/.test(text))return '公司深度研究'
   return '快速问答'
 }
 function recognize(c,text){
   const src=text.normalize('NFKC').toUpperCase()
   const codes=Array.from(src.matchAll(/(?:^|[^\d])(\d{5,6})(?:\.(SH|SZ|BJ|HK))?(?!\d)/g))
   const named=c.v.pool.filter(x=>[x.name,c.v.db.watch?.[x.code]?.alias].some(name=>
     name&&name.length>=2&&src.includes(name.toUpperCase())))
   const found=new Set(),unknown=[]
   for(const [,num,market] of codes){
     const x=c.v.pool.find(s=>market?s.code===num+'.'+market:s.code.split('.')[0]===num)
     if(x)found.add(x)
     else if(market||!src.includes(num+'元'))unknown.push(num+(market?'.'+market:''))
   }
   for(const x of named){
     if(!codes.length||!Array.from(found).some(y=>y.name===x.name))found.add(x)
   }
   if(!found.size&&!unknown.length){
     const key=src.replace(/^(请|帮我|分析|研究|看看|深度研究|查一下)+/,'').split(/的|，|。|？|\?|最近|利润|年报|财报|如何|为什么/)[0].trim()
     if(key.length>=2)for(const s of c.v.pool)if(s.name.toUpperCase().includes(key))found.add(s)
   }
   return {matches:[...found],unknown}
 }
 function choices(c){
   const draft=studyForm(c)
   panel(c,'02','研究方式',`<div class="mist-row"><h3>这次想怎么研究？</h3><i></i>
     ${command(c,'auto','自动识别',draft.manual?'':'active')}</div>
     <div class="mist-modes mist-templates">${modes.map(([icon,name,desc])=>command(c,name,
       symbol(icon)+'<span><b>'+name+'</b><small>'+desc+'</small></span>'+(draft.task===name?symbol('check'):''),
       draft.task===name?'active':'')).join('')}</div>
     ${tip('切换方式保留问题与选材。实验和组合使用独立面板，确认前不调用模型。')}`,
    c.btn('close','取消'),k=>{
      if(k!=='auto'&&!modes.some(x=>x[1]===k))return
      draft.manual=k!=='auto'
      draft.task=draft.manual?k:intent(draft.text)
      c.pop.close()
      c.q('#mistMode span').textContent=draft.task
      c.q('#mistMode').focus()
    })
 }
 // Lab drafts stay with the originating study. Only an explicit preview crosses the AI boundary.
 const labTabs={event:'单次事件核查',cash:'历史样本实验',factor:'因子与成本'}
 const labMarkets={BOTH:'A 股 + 港股',CN:'仅 A 股',HK:'仅港股'}
 const lab=c=>c.v.lab?.code===c.s.code&&c.v.lab.zone===c.zone?c.v.lab:null
 const cashExample='净现比低于 80% 的公司，次年经营现金流增长超过 5% 的比例是否更高？'
 const factorExample='在 A 股样本中，质量占 60%、价值占 40%，与动量低波的排序有何差异？'
 function openLab(c,k){
   const d=sector(c),t=d&&sectorTopic(d),u=t&&chainUI(d),h=reading(c)
   const event=u?.tab==='事件推演'&&t.sources?.[u.ref]
   const target=event&&member(t,u.target)
   const text=event?event.title+'。'+(target?'对'+target.name+'的交付或回款有何影响？':t.question):
     t?.question||h?.question||studyDraft(c).text
   const mode=event?'event':/因子|权重|成本|回测|滑点/.test(text)?'factor':/净现比|样本|分组|历年|次年|实验/.test(text)||!text?'cash':'event'
   const today=new Date().toISOString().slice(0,10),year=Number(today.slice(0,4))
   c.v.lab={parent:c.readPosition?.(),code:c.s.code,zone:c.zone,mode,radius:3,eventRef:event?{id:t.id,rev:t.rev,target:u.target,ref:u.ref,version:event.version}:null,question:text.slice(0,400),evidence:event?{...event}:null,subjectName:target?.name||c.s.name,origin:t?t.title+' · 课题 v'+t.rev:
     h?c.s.name+' · '+(c.v.aiAnswer.volume?'报告第 '+(c.v.aiAnswer.volume.chapter+1)+' 章':'公司研判'):c.s.name+' · 研究草稿',
     source:t?'industry':h?'company':'draft',subject:target?.code||c.s.code,
     pool:t?.title||'',cash:{mode:'cash',market:'BOTH',threshold:80,growth:0},
     simulation:{capital:100000,minimum:5,participation:10,benchmark:'index'},
     factor:{mode:'factor',market:c.s.code.endsWith('.HK')?'HK':'CN',quality:60,value:40,fee:3},
     periods:{cash:{start:year-9,holdout:year-3,end:year-2},
       factor:{first:(year-1)+'-01-01',last:today,test:30,hold:5,cap:25,step:5,slip:0}}}
   c.pop.close();c.render()
 }
 function labBody(x){
   if(x.mode==='event'){
     if(!x.eventRef&&!x.doc)throw Error('请先选择有可见时点的公司披露。')
     return {question:x.question,radius:x.radius,event:x.eventRef||{version:x.doc}}
   }
   return {question:x.question,settings:{...x[x.mode]},pool:x.pool,window:{...x.periods[x.mode]},...(x.mode==='factor'&&x.simulate?{simulation:{...x.simulation}}:{})}
 }
 const labApi=(c,op,args)=>api('investExperiment'+op,{scene:'invest',code:c.s.code,...args},c.zone)
 function labDesign(x){
   const p=x[x.mode],w=x.periods[x.mode],cash=x.mode==='cash'
   return cash?[['实验组','净现比 < '+p.threshold+'%'],['对照组','净现比 ≥ '+p.threshold+'%'],
     ['评价方法','次年经营现金流增长 > '+p.growth+'% 的比例'],['探索期',w.start+' – '+(w.holdout-1)],['留出期',w.holdout+' – '+w.end]]:
     [['实验组','质量 '+p.quality+'%　价值 '+p.value+'%'],['对照组','原截面动量与低波权重'],['评价方法',x.simulate?'费后净值、回撤和相对基准':'同一截面的因子排名变化'],
     ['观察期',w.first+' 至 '+w.last],['预留样本外',w.test+'%'],['组合假设',w.hold+' 只 · 单股 ≤ '+w.cap+'% · 每 '+w.step+' 日'],
     ['成本假设','佣金 '+p.fee+' bp · 滑点 '+w.slip+' bp'],...(x.simulate?[
       ['本金及最低佣金',x.simulation.capital+' / '+x.simulation.minimum+' '+(p.market==='HK'?'HKD':'CNY')],
       ['基准及参与上限',(x.simulation.benchmark==='equal'?'同池等权':p.market==='HK'?'HSI.HK':'000300.SH')+' · '+x.simulation.participation+'%']]:[])]
 }
 function labRows(rows){
   return rows.map(([k,v])=>`<div><span>${html(k)}</span><b>${html(String(v))}</b></div>`).join('')
 }
 function labInputs(c,x){
   const cash=x.mode==='cash',p=x[x.mode],w=x.periods[x.mode]
   const input=(k,label,min,max,type='number')=>`<label>${label}<input id="xl-${k}" type="${type}" ${type==='number'?'min="'+min+'" max="'+max+'"':''} value="${html(String(w[k]??p[k]??x.simulation[k]??''))}"></label>`
   const controls=cash?`<label>次年经营现金流增长<select id="xl-growth">${choicesOf([0,5,10].map(i=>[String(i),'严格超过 '+i+'%']),String(p.growth))}</select></label>`:input('fee','佣金 · bp',0,100)
   return `<div class="xl-inputs"><label>实验市场<select id="xl-market">${choicesOf(Object.entries(labMarkets).filter(([k])=>cash||k!=='BOTH'),p.market)}</select></label>
      <label>历史样本池<input id="xl-pool" value="${html(x.pool)}" maxlength="32" placeholder="填写已有样本池名称"></label>${controls}</div>
      <div class="xl-slider ${cash?'':'xl-dual'}"><div class="mist-row"><b>${cash?'净现比分组阈值':'质量权重'}</b><i></i><strong id="xl-value">${cash?p.threshold+'%':p.quality+'%　/　价值 '+p.value+'%'}</strong></div>
      <input style="--fill:${cash?(p.threshold-60)*100/60:p.quality}%" id="xl-${cash?'threshold':'quality'}" type="range" aria-label="${cash?'分组阈值':'质量权重'}" min="${cash?60:0}" max="${cash?120:100}" step="${cash?5:1}" value="${cash?p.threshold:p.quality}">
      <div class="mist-row"><small>${cash?'60%':'价值 100%'}</small><i></i><small>${cash?'120%':'质量 100%'}</small></div></div>
      <div class="xl-inputs">${cash?input('start','起始信号年',1990,2100)+input('holdout','留出起始年',1991,2100)+input('end','末次信号年',1991,2100):
        input('first','开始日期',0,0,'date')+input('last','结束日期',0,0,'date')+input('test','留出比例 · %',1,99)}</div>
      ${cash?'':`<div class="mist-row xl-toolbar"><b>运行方式</b><i></i>${c.btn('aiLabSim','信号对照','off',x.simulate?'':'active')}${c.btn('aiLabSim','组合回测','on',x.simulate?'active':'')}</div>
      <details class="xl-advanced" ${x.simulate?'open':''}><summary>组合与成本假设</summary><div class="xl-inputs">${input('step','调仓间隔 · 日',1,250)+input('cap','单股上限 · %',1,100)+input('hold','持股数',1,20)+input('slip','滑点 · bp',0,500)}
      ${x.simulate?input('capital','虚拟本金',1,1e9)+input('minimum','最低佣金',0,10000)+input('participation','参与上限 · %',1,100)+`<label>模拟基准<select id="xl-benchmark">${choicesOf([['index','市场指数'],['equal','同池等权']],x.simulation.benchmark)}</select></label>`:''}</div></details>`}`
 }
 function labAudit(c,a){
   const bad=a.issues.length
   return `<div class="xl-audit"><div class="mist-row"><span class="sc-status ${bad?'':'good'}">${bad?'严格验证已停止':'样本检查通过'}</span>
     <i></i><small>${a.dates} 份截面　·　${a.count} 条成分记录</small></div>
     <div class="xl-checks">${a.checks.map(k=>`<span class="${a.issues.some(x=>x.check===k)?'attention':''}">${symbol(a.issues.some(x=>x.check===k)?'shield':bad?'file':'check')}${k}</span>`).join('')}</div>
     ${a.issues.map(e=>`<div class="xl-gap"><b>${html(e.group+'　·　'+e.check)}</b><p>${html(e.reason)}</p></div>`).join('')}
     <details><summary>样本规则与已选截面</summary>
       <p>历史实验每年按市场选池内最后一个已冻结信号日。按信号年前一年度的年报分组，次年结果单独观察。因子实验取所选日期内的同池截面。缺件不会改用当前自选。</p>
       <p>退市核对数 exits 仅核对覆盖。历史成分与状态必须在当时可见，公司行动须逐日核对。可在历史样本库导入资料。</p>
       ${a.periods.map(x=>`<p>${html(labMarkets[x.market]+'　'+folioTime(x.until))}　·　${x.count} 家　·　${x.id.slice(0,12)}</p>`).join('')}
     </details></div>`
 }
 const xlPct=v=>v==null?'—':(v>0?'+':'')+(v*100).toFixed(2)+'%'
 const xlDay=i=>i===0?'T':'T'+labSigned(i)
 // Shared scales and keyboard-accessible point picker for frozen research curves.
 function labChart(rows,series,axis,split,mark,precision=2){
   const vals=rows.flatMap(r=>series.map(([k])=>r[k]))
   const lo=Math.min(...vals),hi=Math.max(...vals),gap=(hi-lo||.01)*.14
   const y=v=>100*(hi+gap-v)/(hi-lo+gap*2),at=i=>100*i/(rows.length-1)
   const fmt=v=>precision===2?xlPct(v):v.toFixed(precision)
   return `<div class="xl-plot"><div class="mist-row">${series.map(([k,n],i)=>`<span class="xl-key ink${i}">${n}</span>`).join('')}
     <i></i><small>${html(axis)}</small></div>
     <div class="xl-axis"><div class="xl-area">
       ${[hi,(hi+lo)/2,lo].filter((v,i)=>lo!==hi||!i).map(v=>`<div style="top:${y(v)}%"><small>${fmt(v)}</small></div>`).join('')}
       ${split==null?'':`<span style="left:${at(split)}%"><small>${mark}</small></span>`}
       <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${html(axis)}">
       ${series.map(([k],i)=>`<polyline vector-effect="non-scaling-stroke" class="ink${i}" points="${rows.map((r,j)=>at(j)+','+y(r[k])).join(' ')}"/>`).join('')}</svg>
       ${rows.map((r,i)=>`<button type="button" class="xl-marker" data-i="aiLabPoint" data-v="${i}" style="left:${at(i)}%;width:${Math.min(8,100/rows.length)}%" aria-label="${html(r.day+' '+series.map(([k,n])=>n+' '+fmt(r[k])).join(' '))}">
         ${series.map(([k],j)=>`<i class="ink${j}" style="top:${y(r[k])}%"></i>`).join('')}</button>`).join('')}
     </div><div class="mist-row"><small>${rows[0].day}</small><i></i><small>${rows.at(-1).day}</small></div></div>
     <div class="xl-readout mist-row" aria-live="polite">${rows.map((r,i)=>`<div class="mist-row" ${i===rows.length-1?'':'hidden'}><b>${r.day}</b>
       ${series.map(([k,n],j)=>`<span class="ink${j}">${n}　${fmt(r[k])}</span>`).join('')}</div>`).join('')}</div></div>`
 }
 function eventBody(c,x){
   const s=x.approved?.snapshot,source=s?.source
   const pin=source?.pin||x.evidence,code=source?.subject||x.subject
   const docs=visibleAt(c.s,instant(c.v.db.now)).filter(e=>['公司','财报'].includes(e.kind)&&e.evidence.published)
   const picker=!source&&!x.evidence?`<label>选择公司披露<select id="xl-doc">${choicesOf([['','选择有时点的披露'],...docs.map(e=>[e.evidence.version,e.date+'　'+e.title])],x.doc||'')}</select></label>`:''
   return `<div class="sc-card"><div class="mist-row"><b>02　核对这次事件</b><i></i><span class="sc-status">单次披露 · 不推断长期规律</span></div>
     ${pin?sectorPin(c,null,pin,'E1'):picker+tip('使用本机收录且具有披露时点的原件。若尚未收录，可先在公司反证中核实。')}
     <div class="mist-row sc-controls"><strong>观察　${html(c.v.pool.find(n=>n.code===code)?.name||code)}</strong><small>${html(code)}　·　以原文可见后的首个收盘为 T</small></div>
     <div class="mist-row sc-controls">${x.source==='industry'?c.btn('aiLabExit','返回课题查原件','','active'):''}${c.btn('aiLabFact','查看公司反证','','accent')}${c.btn('aiLabMode','转到历史样本','cash','accent')}
       <i></i>${source?c.btn('aiLabRevise','调整窗口','','active'):`<select id="xl-radius" aria-label="事件窗口">${choicesOf([1,3,5].map(n=>[String(n),'前后各 '+n+' 个交易日']),String(x.radius))}</select>${c.btn('aiLabPlan','核验事件窗口','','primary')}`}</div></div>
     <div id="xl-output">${s?labResult(c,x.approved):labPrevious(c,x)}</div>`
 }
 function eventPreview(a){
   return `<div class="xl-rows">${labRows([['披露方',a.source.pin.code],['材料',a.source.pin.title],['披露时间',a.source.published.replace('T',' ')],
     ['本机可见',folioTime(a.source.pin.visible)],['观察对象',a.source.subject],['同期基准',a.index],['窗口',a.dates[0]+' 至 '+a.dates.at(-1)]])}</div>
     ${tip((a.reason?html(a.reason)+'。':'')+'单次事件仅核对同步变化，以 T−1 收盘为基点，不扣费。确认后在本机普通投资库冻结本次公开问题、材料及输入。')}`
 }
 function eventResult(e){
   const s=e.snapshot,f=s.financial,p=e.result.path,end=p.at(-1)
   return `<div class="xl-metrics">${[['窗口末 · '+s.source.subject,xlPct(end.stock)],['期末基准 · '+s.frame.index,xlPct(end.index)],['期末相差',(end.spread*100).toFixed(2)+' 个百分点']].map(([n,v])=>`<div><small>${html(n)}</small><b>${v}</b></div>`).join('')}</div>
     ${labChart(p,[['stock','观察公司'],['index','同期基准']],'相对 T−1 收盘 · 点击查看逐日数据',s.plan.window.radius,'事件日')}
     <p>${html(s.source.pin.code)} 披露　${html(s.source.published.replace('T',' '))}　·　可见 ${folioTime(s.source.pin.visible)}。阴影从可见后首个收盘开始，日线包含盘中影响，不能归因为单一事件。</p>
     <details class="xl-advanced"><summary>前后经营表现　·　${html(f.reason||('经营现金流同比 '+(e.result.growth==null?'待核':e.result.growth.toFixed(2)+'%')))}</summary>
       ${[f.prior,f.later].map((v,i)=>`<div class="sc-pin"><b>${i?'随后首份覆盖事件的年报':'可见前最新年报'}</b>${v?`<p>${v.term}　${html(v.unit)}　·　净利润 ${v.net??'缺失'}　·　经营现金流 ${v.cfo??'缺失'}</p><small>披露 ${v.published}　·　收录 ${folioTime(v.seen)}　·　${v.version.slice(0,14)}</small>`:tip('资料待补')}</div>`).join('')}</details>`
 }
 function eventProof(c,e){
   const s=e.snapshot
   return panel(c,'lab','事件窗口 · 冻结依据',tip('相对 T−1 收盘变化 = 当日收盘 ÷ T−1 收盘 − 1。基准同口径，差值以百分点表示。')+
     s.frame.rows.map(r=>`<div class="sc-pin"><b>${xlDay(r.offset)}　${r.day}</b>${['stock','index'].map((k,i)=>`<p>${i?s.frame.index:s.source.subject}　${r[k].close}　·　${html(r[k].provider)}<br>收录 ${folioTime(r[k].acquired)}　·　${r[k].version.slice(0,14)}</p>`).join('')}</div>`).join(''),c.btn('close','返回'),null,true)
 }
 function cashBreakdown(e){
   if(!e.result.annuals)return ''
   const pct=([a,n])=>n?a+' / '+n+'　'+(a*100/n).toFixed(1)+'%':'无样本'
   return `<details class="xl-advanced"><summary>逐年与分市场核查　·　${e.result.annuals.length} 份截面</summary>
     <div class="xl-ranking"><div class="scroll"><table><thead><tr><th>年度</th><th>市场</th><th>区间</th><th>实验组达标</th><th>对照组达标</th></tr></thead>
     <tbody>${e.result.annuals.map(x=>`<tr><td>${x.period}</td><td>${labMarkets[x.market]}</td><td>${Number(x.period)>=e.snapshot.plan.window.holdout?'留出':'探索'}</td><td>${pct(x.counts[0])}</td><td>${pct(x.counts[1])}</td></tr>`).join('')}</tbody></table></div></div></details>`
 }
 function cashResults(entry){
   const {groups}=entry.result,w=entry.snapshot.plan.window,p=entry.snapshot.plan.settings
   return `<div class="xl-stages">${groups.map(([a,b],i)=>{
     const gap=a.rate==null||b.rate==null?null:a.rate-b.rate
     return `<div><div class="mist-row"><b>${i?'留出期':'探索期'}　${i?w.holdout:w.start} – ${i?w.end:w.holdout-1}</b><i></i>
       <small>${gap==null?'组别不足':(gap>0?'+':'')+gap.toFixed(1)+' 个百分点'}</small></div>
       ${[a,b].map((g,j)=>`<div class="xl-rate"><span>${j?'对照组':'实验组'}　${g.hits} / ${g.count}</span><div>${g.rate==null?'':`<i style="width:${g.rate}%"></i>`}</div>
       <strong>${g.rate==null?'—':g.rate.toFixed(1)+'%'}</strong></div>`).join('')}</div>`
   }).join('')}</div><p>按净现比低于 ${p.threshold}% 分组，按公司年度统计次年经营现金流增长超过 ${p.growth}% 的比例。只展示样本差异，不推断因果。查看留出后改参属于探索。</p>`
 }
 function labFormula(c,catalog){
   const body=`<div class="xl-audit"><div class="mist-row"><b>因子字典</b><i></i><span class="sc-status good">版本 ${html(catalog.version)} · 固定公式</span></div>
     <p>${html(catalog.rule)}</p>${catalog.items.map((d,i)=>`${i===0||i===2?`<div class="vol-kicker mist-row"><b>${i?'对照组 · 冻结权重':'实验组 · 质量与价值'}</b></div>`:''}
     <div class="xl-formula"><div class="mist-row"><b>${html(d.name)}</b><i></i><small>v${html(d.version)}　·　${d.direction>0?'越高越优':'越低越优'}</small></div>
     <strong>${html(d.formula)}</strong><small>${html(d.inputs+'　/　'+d.source)}</small><p>${html(d.limits)}</p></div>`).join('')}
     ${tip(html(catalog.annual))}</div>`
   return panel(c,'lab','因子定义与适用范围',body,c.btn('close','返回'),null,true)
 }
 const labSigned=n=>(n>0?'+':'')+n
 const labPercent=v=>v==null?'未启用':(v*100).toFixed(2)+'%'
 function factorResults(c,e){
   const {periods}=e.result,s=e.snapshot,p=s.plan.settings,i=lab(c).period??periods.length-1
   const b=s.batches[i],f=periods[i],rows=new Map(b.rows.map(r=>[r.code,r]))
   const positions=new Map(f.base.map((code,j)=>[code,j+1]))
   return `<div class="xl-ranking"><div class="mist-row"><div><b>质量 ${p.quality}%　价值 ${p.value}%</b>
     <small>对照　动量 ${b.weight}%　低波 ${100-b.weight}%　·　回看 ${b.span} 日</small></div><i></i>
     <select id="xl-period" aria-label="信号截面">${choicesOf(s.batches.map((x,j)=>[String(j),x.period+'　·　'+x.count+' 家']),String(i))}</select></div>
     <div class="scroll"><table><thead><tr><th>实验排名</th><th>证券代码</th><th>质量</th><th>价值</th><th>综合分</th><th>对照排名</th><th>位次变化</th><th>依据</th></tr></thead>
     <tbody>${f.trial.map((code,j)=>{
       const r=rows.get(code),base=positions.get(code),shift=base-j-1
       return `<tr><td><span>${String(j+1).padStart(2,'0')}</span></td><td><b>${html(code)}</b></td><td>${labPercent(r.values.quality)}</td>
         <td>${labPercent(r.values.value)}</td><td><strong>${labSigned(f.points[code])}</strong></td>
         <td>${base}</td><td>${shift>0?'↑ '+shift:shift<0?'↓ '+(-shift):'持平'}</td>
         <td>${c.btn('aiLabCalc','查算式',i+':'+code,'accent','核对 '+code+' 的得分')}</td></tr>`
     }).join('')}</tbody></table></div></div>
     <p>同一信号日逐对比较，按净胜数 × 权重计分，同分按代码排列。仅比较信号，未模拟交易和费用。</p>`
 }
 function labCalc(c,e,k){
   const [idx,code]=k.split(':'),s=e.snapshot,b=s.batches[idx],period=e.result.periods[idx],r=b.rows.find(y=>y.code===code)
   const p=s.plan.settings,d=r.proof,cap=d.capital,fields=d.fields,profit=fields.parent.value
   const weights=[p.quality,p.value,b.weight,100-b.weight]
   const formulas=[profit+' ÷ '+fields.sales?.value,profit+' ÷ ('+r.price+' × '+cap?.value+' × '+(d.fx?.value??1)+')',
     r.closes.at(-1)+' ÷ '+r.closes[0]+' − 1','每日收益率的总体标准差']
   const cards=s.catalog.items.map(({key,name,version},i)=>{
     const score=period.wins[key]?.[code]
     const group=i===0||i===2?`<div class="mist-row xl-points"><b>${i?'对照组':'实验组'}　·　第 ${(i?period.base:period.trial).indexOf(code)+1} 名</b><i></i>
       <strong>${labSigned((i?period.reference:period.points)[code])} 分</strong></div>`:''
     return group+`<div class="xl-component"><div class="mist-row"><b>${html(name)}</b><i></i><small>v${html(version)}</small></div>
       ${weights[i]?`<p>${html(formulas[i])} ≈ ${labPercent(r.values[key])}</p>
         <div class="mist-row"><span>净胜 ${score} × 权重 ${weights[i]}</span><i></i><b>${labSigned(score*weights[i])} 分</b></div>`:'<p>权重为零，未计入得分。</p>'}</div>`
   }).join('')
   const refs=[d.release,cap,d.fx].filter(Boolean)
   return panel(c,'lab','手工复算 · '+html(code),`<div class="xl-audit">
     <div class="mist-row"><b>${html(b.period)}</b><i></i><small>${b.count} 家　·　回看 ${b.span} 日</small></div>
     ${cards}
     <div class="xl-source"><b>年报与价格依据</b><p>${html(d.term+'　·　'+d.unit+'　·　披露 '+d.published+'　·　收录 '+folioTime(d.seen))}</p>
       ${Object.values(fields).map(x=>`<small>${html(x.column)}　${x.value}</small>`).join('')}
       <small>年报版本　${html(d.version)}</small>
       ${refs.map(x=>`<small>${html((x===cap?'股本':x===d.fx?'汇率':'披露')+'　'+x.source+'　·　'+x.date+'　·　收录 '+folioTime(x.seen))}</small>`).join('')}
       <details><summary>回看期复权收盘与计算精度</summary>${r.closes.join('　→　')}<p>${s.catalog.items.map(x=>html(x.name)+'　'+(r.values[x.key]??'未启用')).join('<br>')}</p></details></div>
     ${tip(html(s.catalog.rule))}</div>`,c.btn('close','返回')+c.btn('aiLabRaw','查看原始截面 ↗',b.id,'active'),null,true)
 }
 function labPrevious(c,x){
   const e=x.previous
   if(!e)return ''
   const {settings:p,pool}=e.snapshot.plan
   return `<div class="mist-row xl-previous"><small>原快照已保留，当前配置须重新检查${e.result?.stability?.holdout?' · 看过留出后调参属探索':''}　·　${html(pool)}　/　${p.mode==='event'?'事件窗口':p.mode==='cash'?'阈值 '+p.threshold+'% · 增长 > '+p.growth+'%':'质量 '+p.quality+'% · 价值 '+p.value+'%'}</small>
      <i></i>${c.btn('aiLabRead','重开旧版',e.id,'accent')}</div>`
 }
 function xlSeries(e,mode){
   const {points}=e.result.simulation
   let ref=1
   const peak={trial:1,base:1,index:1}
   return points.map((p,i)=>{
     if(i)ref*=p.reference.factor
     const row={day:p.day,trial:p.trial.equity/points[0].trial.equity,base:p.base.equity/points[0].base.equity,index:ref}
     if(mode==='draw')for(const k of Object.keys(peak)){
       peak[k]=Math.max(peak[k],row[k])
       row[k]=row[k]/peak[k]-1
     }
     return row
   })
 }
 function xlPortfolio(c,e,mode='nav'){
   const {split,stats,points}=e.result.simulation,t=e.snapshot.tape
   const s=stats.all,b=s.trial,ref=e.snapshot.plan.simulation.benchmark==='equal'?'同池等权':t.frames[0].reference.code
   const yearly=new Map()
   points.slice(1).forEach((p,i)=>{
     const year=p.day.slice(0,4),v=yearly.get(year)||{start:points[i],index:1}
     v.end=p;v.index*=p.reference.factor;yearly.set(year,v)
   })
   const draw=mode==='draw'
   return `<div class="mist-row xl-toolbar"><b>${t.unit==='HKD'?'港股':'A 股'}　·　${s.days} 个交易日　/　${t.unit}</b><i></i>
     ${c.btn('aiLabView','净值','nav',draw?'':'active')}${c.btn('aiLabView','回撤','draw',draw?'active':'')}${c.btn('aiLabLedger','逐日撮合 ↗','','accent')}</div>
     <div class="xl-metrics">${[['实验组 · 费后',xlPct(b.net)],['超额 · 百分点',(b.excess>0?'+':'')+(b.excess*100).toFixed(2)],['最大回撤',xlPct(b.drawdown)],['累计费用 · '+t.unit,b.fees]].map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
     ${labChart(xlSeries(e,mode),[['trial','实验组'],['index',ref],['base','对照组']],draw?'相对历史峰值 · 点击查看':'初始净值 1 · 点击查看',stats.outside?split:null,'留出段',draw?2:4)}
     <div class="xl-ranking"><div class="scroll"><table><thead><tr><th>本机模拟</th><th>费后</th><th>加回费用</th><th>回撤</th><th>累计换手</th><th>成交 / 委托</th><th>费用</th></tr></thead><tbody>
       ${[s.trial,s.base].map((x,i)=>`<tr><td>${i?'动量低波':'质量价值'}</td><td>${xlPct(x.net)}</td><td>${xlPct(x.gross)}</td><td>${xlPct(x.drawdown)}</td><td>${(x.turnover*100).toFixed(1)}%</td><td>${x.filled} / ${x.orders}</td><td>${x.fees}</td></tr>`).join('')}
     </tbody></table></div></div>
     <p>基准 ${ref}　${xlPct(s.benchmark)}　·　收盘至收盘，不计费用。两组合均按前收限价，在下一开盘集合竞价模拟整笔成交。卖出回款下期可用，净值按原始收盘计。仅限所选历史样本。</p>
     <details class="xl-advanced"><summary>分年表现与口径</summary>${[...yearly].map(([y,v])=>`<p>${y}　${v.start.day} 至 ${v.end.day}　·　实验 ${xlPct(v.end.trial.equity/v.start.trial.equity-1)}　对照 ${xlPct(v.end.base.equity/v.start.base.equity-1)}　基准 ${xlPct(v.index-1)}</p>`).join('')}
       <small>换手按每期成交额除以期初权益累加。加回费用保持原成交量，不重做无费撮合。成交量不足整笔未成交，未模拟真实排队。</small></details>`
 }
 function xlLedger(c,e){
   const t=e.snapshot.tape,{ledger,points}=e.result.simulation
   const names={commission:'佣金',slippage:'滑点',stamp:'印花税',exchange:'交易费',sfc:'证监会征费',afrc:'会财局征费',settlement:'结算费',transfer:'过户费'}
   const side=(l,i,key)=>{
     const book=points[i+1][key],f=t.frames[i],x=l[key]
     return `<div class="xl-formula"><b>${key==='trial'?'实验组':'对照组'}　·　权益 ${book.equity} ${t.unit}</b>
      <p>现金 ${book.cash}　·　费用 ${book.costs}　·　${x.selected.length?'预选 '+html(x.selected.join('、')):'沿用上期持仓'}</p>
      ${x.orders.map(o=>{
        const call=f.calls[o.code],rule=o.rule
        return `<div class="xl-trade"><b>${html(o.code)}　${o.side==='buy'?'模拟买入':'模拟卖出'} ${o.qty} 股</b>
         <p>限价 ${o.limit}　·　竞价 ${html(call.auction.value.replace(':',' × '))} 股<br>${html(o.reason)}</p>
         ${o.price?`<b>成交 ${o.price}　·　费用 ${o.total}</b><p>${Object.entries(o.fees).map(([k,v])=>names[k]+' '+v).join('　')}</p>`:''}
         <small>${html(rule.board+'　·　'+rule.edition)}　·　起报 ${rule.minimum} 股，递增 ${rule.step} 股<br>${html(call.auction.source)}　·　竞价 ${html(call.auction.published.slice(11,19))}　·　${call.auction.version.slice(0,12)}</small></div>`
      }).join('')}${x.skipped.map(x=>`<p>${html(x.code+'　'+x.reason)}</p>`).join('')}</div>`
   }
   const list=ledger.map((l,i)=>`<details ${i?'':'open'}><summary>${l.day}　·　${l.trial.orders.length} 笔实验委托</summary>
     <small>信号 ${folioTime(l.signal)}　→　申报 ${folioTime(t.frames[i].submit)}</small>
     <p>基准 ${html(t.frames[i].reference.code||'同池等权')}　·　${xlPct(t.frames[i].reference.factor-1)}</p>
     ${(t.frames[i].reference.points||[]).map(x=>`<small>${x.date}　${x.close}　·　${html(x.provider)}　·　${x.version.slice(0,12)}</small><br>`).join('')}
     ${side(l,i,'trial')}${side(l,i,'base')}${c.btn('aiLabRaw','查看信号截面',e.snapshot.batches[i].id,'active')}</details>`).join('')
   return panel(c,'lab','逐日撮合 · '+t.unit,`<div class="xl-audit">${list}</div>`,c.btn('close','返回'),null,true)
 }
 const xlGap=n=>n==null?'无可比组':(n>0?'+':'')+(100*n).toFixed(2)+' 个百分点'
 const xlRange=r=>r.start===r.end?r.start:r.start+' 至 '+r.end
 function xlChecks(e){
   const z=e.result.stability,cash=e.result.mode==='cash'
   if(z.reason)return tip(html(z.reason)+' 全区间敏感度仅供探索，不能代替独立验证。',true)
   const chosen=z.fit.chosen,first=chosen.score,segments=[first,z.validation,z.holdout]
   const label=n=>cash?'阈值 '+n+'%':'质量 '+n+'%'
   const metric=r=>cash?xlGap(r.metric):xlPct(r.metric)
   const detail=r=>cash?r.count+' 个公司年度　·　'+r.counts.map(([a,b])=>a+' / '+b).join(' 对 '):r.count+' 个交易日　·　基准 '+xlPct(r.benchmark)
   const width=r=>cash?Number(r.end)-Number(r.start)+1:r.count
   return `<div class="xl-review">
     <div class="mist-row"><b>按时间隔离</b><i></i><span class="sc-status">${cash?'净现比':'质量权重'}　${chosen.param}%　·　训练段确定</span></div>
     <div class="xl-ribbon" aria-hidden="true">${segments.map(r=>`<i style="flex:${width(r)}"></i>`).join('')}</div>
     <div class="xl-folds">${segments.map((r,i)=>`<section><b>${['01　训练选参','02　向前验证','03　独立留出'][i]}</b>
       <small>${xlRange(r)}</small><strong>${metric(r)}</strong><small>${detail(r)}</small>
       <small>${cash?(i?'分组规则保持固定':'排除当时未知结果 '+r.excluded+' 条'):'回撤 '+xlPct(r.drawdown)+'　·　成交 '+r.filled+' 笔'}</small></section>`).join('')}</div>
     <p>${cash?'展示实验组与对照组的达标率之差。训练仅使用验证开始时已知结果，阈值独立评估。':'各段从初始本金、空仓开始，单独计费。相邻区间共用边界收盘，收益不重叠。独立结果与连续持仓净值口径不同。'}</p>
     <details class="xl-advanced"><summary>查看训练候选及取舍</summary>
       <div class="xl-rows">${z.fit.candidates.map(c=>labRows([[label(c.param)+(c.param===chosen.param?' · 采用':''),metric(c.score)]])).join('')}</div>
       <p>选择训练段${cash?'达标率差':'费后收益'}最高的一档。并列时取最接近原设的一档，再取较小值。验证和留出表现不参与选择。</p></details>
     <div class="mist-row xl-toolbar"><b>滚动验证</b><i></i><small>${z.rolling.length} 个窗口　·　不使用最终留出段</small></div>
     <div class="xl-ranking"><div class="scroll"><table><thead><tr><th>轮次</th><th>回看训练</th><th>${cash?'阈值':'质量权重'}</th><th>训练表现</th><th>随后验证</th><th>验证表现</th></tr></thead>
     <tbody>${z.rolling.map(({train:t,validation:v},i)=>`<tr><td><span>0${i+1}</span></td>${t?`<td>${xlRange(t.score)}</td><td>${t.param}%</td><td>${metric(t.score)}</td><td>${xlRange(v)}</td><td><strong>${metric(v)}</strong></td>`:'<td colspan="5">训练段无可比组</td>'}</tr>`).join('')}</tbody></table></div></div>
     <p>每轮只用此前窗口重新选参，再验证紧随其后的区间。短期样本不足以说明长期稳定性。</p></div>`
 }
 function xlStress(e){
   const {parameters:rows,costs}=e.result.stability,p=e.snapshot.plan.settings,cash=p.mode==='cash'
   const scale=Math.max(.000001,...rows.map(x=>Math.abs(x.score.metric||0)))
   const maximum=costs&&Math.max(.01,...costs.map(x=>Number(x.score.fees)))
   const active=cash?p.threshold:p.quality
   const param=n=>cash?'净现比 &lt; '+n+'%':n+'% / '+(100-n)+'%'
   return `<div class="xl-review"><div class="mist-row"><b>${cash?'分组阈值':'质量 / 价值权重'}</b><i></i><small>全区间 · ${cash?'达标率差':'费后收益'}　/　中线为零</small></div>
     <div class="xl-scenarios">${rows.map(({param:k,score:r})=>{
       const fill=Math.abs(r.metric||0)*50/scale
       return `<div class="${active===k?'original':''}"><b>${param(k)} ${active===k?'<span>原设</span>':''}</b>
          <div class="xl-delta"><i style="width:${fill}%;left:${r.metric<0?50-fill:50}%;background:var(${r.metric<0?'--ochre':'--a'})"></i></div>
          <strong>${cash?xlGap(r.metric):xlPct(r.metric)}</strong><small>${cash?r.counts.map(([a,b])=>a+' / '+b).join(' 对 '):'回撤 '+xlPct(r.drawdown)}</small></div>`
     }).join('')}</div>
     ${rows.length===1?tip('另一个因子权重为零，未冻结其输入。仅核对此配置。'):''}
     ${costs?`<div class="mist-row xl-toolbar"><b>佣金敏感度</b><i></i><small>固定原始权重 · 每档重新撮合</small></div>
       <div class="xl-ranking"><div class="scroll"><table><thead><tr><th>佣金 · bp</th><th>总费用 · ${e.snapshot.tape.unit}</th><th>费后收益</th><th>最大回撤</th><th>成交笔数</th></tr></thead>
       <tbody>${costs.map(({param:k,score:r})=>`<tr><td>${k===p.fee?`<span>${k} · 原设</span>`:k}</td><td><div class="xl-cost"><div><i style="width:${100*r.fees/maximum}%"></i></div>${r.fees}</div></td><td>${xlPct(r.metric)}</td><td>${xlPct(r.drawdown)}</td><td>${r.filled}</td></tr>`).join('')}</tbody></table></div></div>
       <p>仅改变佣金率。0 bp 仍保留最低佣金、税费和滑点。费用会影响可用现金与可成交股数。</p>`:'<p>仅调整分组阈值，保持冻结样本和增长条件一致。财务分组不扣交易费用。</p>'}
     ${tip('敏感度使用全区间数据，包含留出段。所有情景仅供探索，不回写训练结果。')}</div>`
 }
 function xlOverview(c,e){
   if(e.result.mode==='cash')return cashResults(e)+cashBreakdown(e)
   if(e.result.mode==='event')return eventResult(e)
   const x=lab(c)
   if(!e.snapshot.tape)return factorResults(c,e)
   return `<div id="xl-nav">${xlPortfolio(c,e,x.chart)}</div><details class="xl-advanced" ${x.period==null?'':'open'}><summary>逐期因子排名与得分依据</summary>${factorResults(c,e)}</details>`
 }
 function xlViews(c,e){
   const x=lab(c),cash=e.result.mode==='cash',tab=x.resultTab||'main'
   return `<div class="mist-row xl-tabs">${[['main',cash?'历史分组':'连续回测'],['test','样本外验证'],['stress','参数敏感度']].map(([k,n])=>c.btn('aiLabTab',n,k,tab===k?'active':'')).join('')}
     <i></i>${e.exploratory?'<span class="sc-status">同池已有留出结果 · 本次为探索性验证</span>':''}</div>
     ${tab==='test'?xlChecks(e):tab==='stress'?xlStress(e):xlOverview(c,e)}
     <small>查看留出表现后再调参属于探索。验证只适用于当前冻结输入。</small>`
 }

 const reviewRoutes={company:'公司深研',industry:'行业课题',counter:'反证研究'}
 function reviewSteps(r){
   return `<div class="xd-steps">${['本机提取汇总','本人授权','模型排序与选项','本机核验与归档'].map((s,i)=>`<span class="${!r&&i===2?'pending':!r&&i===3?'waiting':''}"><b>${!r&&i>=2?i+1:'✓'}</b>${s}</span>`).join('')}</div>`
 }
 function reviewBody(c,e){
   const r=e.diagnosis,f=r.findings,lead=f[0],route=r.answer.route
   const labels={test:'样本外验证',stress:'敏感度',main:e.snapshot.frame?'事件窗口':e.snapshot.tape?'连续回测':e.result.mode==='cash'?'历史分组':'因子对照'}
   const target=e.snapshot.source?.subject||e.snapshot.plan.code
   return `<div class="xd-page">
     <div class="mist-row xd-head"><span>${symbol('spark')} AI 实验诊断</span><small>${html(r.runtime.provider==='mock'?'离线替身 · '+r.runtime.model:r.runtime.model)} · ${html(folioTime(r.at))}</small><i></i>
     ${lab(c).asOf?'':c.btn('aiLabReviewRun','重新预览诊断','','accent')}${c.btn('aiLabReviewClose','返回计算结果','','active')}</div>
     <div class="xd-intro"><div><small>优先复查　/　${html(lead.label)}</small><h3>${html(lead.summary)}</h3>
       <p>${html(lead.check)}</p></div>
       <div class="xd-main"><small>${html(lead.ref)}　·　本机原值</small><strong>${html(lead.value)}</strong>${c.btn('aiLabReviewRef','核对'+labels[lead.tab]+' ↗',lead.ref,'accent')}</div></div>
     <div class="xd-audit">${reviewSteps(r)}<details class="xl-advanced"><summary>查看诊断过程与凭据</summary>
       <p>本机提取 ${f.length} 项汇总。模型决定核查顺序、每项复查方法及跟进问题。数字和边界说明来自本机，未授权重算或改参。</p>
       <div class="xl-rows">${labRows([['实际调用',r.runtime.provider+' / '+r.runtime.model],['调用耗时',r.elapsed+' ms'],['模型排序',f.map(x=>x.ref).join(' → ')],['模型选项',r.answer.order.map(o=>o.ref+' · '+(o.option+1)).join('　')],['发送摘要',r.prompt.slice(0,20)],['诊断记录',r.id.slice(0,20)]])}</div>
       </details></div>
     ${lab(c).asOf?'':`     <div class="mist-row xd-head"><b>从诊断继续研究</b><i></i><small>${html(target)}　·　带入问题与样本线索，发送前再确认</small></div>
     <div class="xd-next"><p>${html(r.question)}</p><div class="mist-row">${Object.entries(reviewRoutes).map(([k,n])=>c.btn('aiLabReviewTo',(k===route?'AI 建议 · ':'')+n+' ↗',k,k===route?'primary':'active')).join('')}</div></div>`}
     <div class="mist-row xd-head"><b>逐项复查</b><i></i><small>按模型选择排序　·　限本次冻结样本</small></div>
     <div class="xd-grid">${f.map((item,i)=>`<section><div class="mist-row"><b>${html(item.label)}</b><i></i>${c.btn('aiLabReviewRef',item.ref+' ↗',item.ref,'active')}</div>
       <strong>${html(item.value)}</strong><p>${html(item.summary)}</p><div class="xd-check">${symbol('spark')}<span>${html(item.check)}</span></div></section>`).join('')}</div>
     <p>固定样本只能说明历史差异。当前未计算统计显著性，无法据此判断因果或未来表现。</p></div>`
 }
 function reviewRefresh(c,x,open){
   x.diagnosing=open
   c.render()
   const node=c.q('.xl-result')
   node?.scrollIntoView({block:'start'});node?.focus({preventScroll:true})
 }
 async function reviewPreview(c,x,e,current){
   const req={purpose:'diagnosis',id:e.id}
   const valid=()=>current()&&x.approved===e
   const wait=panel(c,'lab','提取诊断依据',tip('正在核对实验编号及冻结结果…'),c.btn('close','取消'))
   let p
   try{p=await labApi(c,'Preview',req)}
   catch(err){if(wait.valid()){c.pop.close();throw err}return}
   if(!wait.valid()||!valid())return
   const body=`<div class="sc-preview"><div class="mist-row"><b>${html(p.runtime.model||'未配置')}　·　${html(p.runtime.provider||'')}</b><i></i>${html(p.runtime.host||p.runtime.error||'')}</div>
     <p>仅发送下列汇总、实验类别、市场和候选复查方法。本轮不发送证券、原问题、样本明细、公告正文或账本。</p>
     <div class="xl-rows">${labRows(p.rows.map(y=>[y.ref+'　'+y.label,y.value]))}</div>
     <p>AI 为证据排优先级、选择核查方法和下一步问题。本机校验每条引用后，在本区保存独立诊断。</p>
     <details><summary>核对完整发送文本</summary><pre>${html(p.instructions||'')}\n${html(p.prompt)}</pre></details></div>`
   const approval=panel(c,'lab','AI 实验诊断 · 发送预览',body,c.btn('close','取消')+
     (p.ticket?command(c,'diagnose','确认诊断一次','primary'):''),async key=>{
       if(key!=='diagnose'||!p.ticket||approval.busy||!valid())return
       approval.busy=true
       const progress=panel(c,'lab','AI 正在核对实验',reviewSteps(null)+tip('已确认 '+p.rows.length+' 项汇总，正在等待模型。收起后任务仍可能完成，可从实验档案重开。'),c.btn('close','收起'))
       try{
         const r=await labApi(c,'Generate',{...req,ticket:p.ticket,confirm:true})
         if(!progress.valid()||!valid())return
         if(r.experiment!==e.id)throw Error('实验版本已变化，请重新核对。')
         e.diagnosis=r;c.pop.close();reviewRefresh(c,x,true)
       }catch(err){
         if(progress.valid()&&valid())panel(c,'lab','未应用本次诊断',tip(html(err.message),true)+tip('原始计算和此前诊断均保留。重试需要重新预览。'),
           c.btn('close','关闭')+c.btn('aiLabReviewRun','重新预览','','active'))
       }
     })
 }
 async function reviewFollow(c,x,e,route,current){
   const r=e.diagnosis,lead=r.findings[0],s=e.snapshot,target=s.source?.subject||s.plan.code
   const text='实验 '+e.id.slice(0,10)+' · '+s.plan.question.slice(0,125)+'　'+lead.label+' '+lead.value+'。'+lead.summary+r.question
   if(route==='counter'){
     const angle=e.result.mode==='cash'?'净现比趋势':'回款假设'
     return panel(c,'lab','选择反证方向',tip(html(text))+
       '<div class="sc-menu">'+c.btn('aiLabReviewTo','围绕原问题寻找反证　↗','challenge','active')+
       c.btn('aiLabReviewTo','另查公司证据 · '+angle+'　↗','board')+'</div>'+
       tip('原问题可继续编辑并核对选材。公司核查单独查看支持与反向材料，不把财务线索当作实验结论。'),c.btn('close','取消'))
   }
   if(route==='board'){
     if(!c.v.pool.some(row=>row.code===target))throw Error('请先恢复观察公司。')
     return c.go('研究',{code:target,prepare:next=>{
       next.v.work.finTarget={mode:'反证研究',fromAnswer:{code:target,text,experiment:e.id},claim:e.result.mode==='cash'?'trend':'collection'}
     }})
   }
   const saved=capture(c)
   const leave=ctx=>{
     if(target===c.s.code||route==='industry')ctx.v.labReturn=saved
     delete ctx.v.lab;delete ctx.v.aiAnswer;ctx.v.aiQueue=false
     if(sector(ctx))sector(ctx).open=false
     if(shelf(ctx))shelf(ctx).opened=false
   }
   if(route==='industry'){
     const wait=panel(c,'sector','选择课题依据',tip('核对原课题和当前版本…'),c.btn('close','取消'))
     let data
     try{data=await industryCall(c,'Read')}
     catch(err){if(wait.valid()){c.pop.close();throw err}return}
     if(!wait.valid()||!current()||e!==x.approved||data.practice!==c.zone)return
     const original=s.source?.topic
     const t=data.topics.find(y=>original?y.id===original.id&&y.rev===original.rev:y.title===s.plan.pool)
     c.pop.close();leave(c)
     const d=c.v.chain={host:c.s.code,zone:c.zone,topics:data.topics,day:data.day,request:0,views:{},open:true}
     selectTopic(c,d,t?.id)
     return sectorEditor(c,d,null,text.slice(0,350),t)
   }
   if(!c.v.pool.some(row=>row.code===target))throw Error('请先恢复观察公司。')
   const ctx=c.go('AI 投研',{code:target,prepare:leave})
   if(ctx)editPlan(ctx,{task:route==='challenge'?'反证研究':'公司深度研究',text,picks:ctx.s.research.items.map(identity),transfer:true,
     pageNote:'从实验诊断带入待核查问题。样本结果不能推断单家公司，请重新核对本公司的公开材料。'})
 }
 function labResult(c,e){
   const {btn}=c,s=e.snapshot,w=s.plan
   return `<div class="sc-card xl-result" tabindex="-1"><div class="mist-row"><span class="sc-status good">${e.verified?'已复算 · 结果一致':'已冻结 · 本机计算'}</span>
     <small>${html(w.pool)}　/　${html(folioTime(e.at))}</small><i></i>
     ${(lab(c).asOf&&!e.diagnosis)||(lab(c).diagnosing&&e.diagnosis)?'':btn(e.diagnosis?'aiLabReviewOpen':'aiLabReviewRun',symbol('spark')+(e.diagnosis?'查看诊断':'AI 实验诊断'),'','primary')}
     ${btn('aiLabProof','逐项核对','','accent')}${e.archive?.compatible===false?'':btn('aiLabReplay','复算此快照','','active')}</div>
     ${lab(c).readOnly?`<div class="xa-question">${html(w.question)}<small>${html(editionLine(w))}</small></div>`:''}
     ${e.archive?.compatible===false?tip(e.archive.current?'计算版本已变化。保留原始结果，载入配置后须重新核查数据。':'计算文件缺失，原结果可读，暂时无法复算。',true):''}
     ${e.verification?`<div class="xa-verified">${symbol('shield')} 逐项复算一致　·　${html(folioTime(e.verification.at))}　·　结果 ${html(e.verification.output.slice(0,12))}</div>`:''}
     ${editionStamp(c,e)}
     <h3>${w.settings.mode==='cash'?'次年经营现金流达标比例':e.result.mode==='event'?'披露前后 · 同期市场对照':s.tape?'组合回测 · 历史表现':'质量与价值 · 信号截面'}</h3>
     ${lab(c).diagnosing&&e.diagnosis?reviewBody(c,e):e.result.stability?'<div id="xl-views">'+xlViews(c,e)+'</div>':xlOverview(c,e)}
     <small>实验 ${e.id.slice(0,14)}　·　计算版本 ${s.algorithm.slice(0,12)}　·　${s.frame?s.frame.rows.length+' 个交易日':s.batches.length+' 份冻结截面'}</small></div>`
 }
 function labProof(c,e){
   const s=e.snapshot
   if(s.frame)return eventProof(c,e)
   const details=s.batches.map((b,i)=>`<details><summary>${html(labMarkets[b.market]+'　'+b.period+'　·　'+b.count+' 家')}</summary>
     <p>${html(folioTime(b.until)+'　/　'+b.coverage.source)}<br>退市记录 ${b.exits.value} 家　·　${html(b.exits.source)}</p>
     ${c.btn('aiLabRaw','查看原始截面 ↗',b.id,'active')}
     ${b.rows.map(r=>r.base?`<div class="sc-pin"><b>${html(r.code)}　·　${html(r.base.unit)}</b>
       <p>净现比　${r.cfo} ÷ ${r.net} × 100 = ${(r.cfo*100/r.net).toFixed(2)}%<br>
       次年增长　(${r.next} ÷ ${r.cfo} − 1) × 100 = ${((r.next/r.cfo-1)*100).toFixed(2)}%</p>
       ${[r.base,r.outcome].map(x=>`<small>${html(x.term+'　·　披露 '+x.published+'　·　收录 '+folioTime(x.seen))}<br>${x.version.slice(0,18)}</small><br>`).join('')}</div>`:c.btn('aiLabCalc',html(r.code)+' · 查算式',i+':'+r.code,'accent')).join('')}</details>`).join('')
   return panel(c,'lab','冻结依据 · 本机复算',`<div class="xl-audit">${html(s.plan.question)}<p>${html(e.id)}</p>${details}</div>`,c.btn('close','返回'),null,true)
 }
 const editionLabels={portfolio:'组合回测',cash:'年度分组',event:'事件窗口',factor:'因子排名'}
 function editionLine(i){
   const w=i.window,p=i.settings
   if(i.mode==='event'||p.mode==='event')return '前后各 '+w.radius+' 日'
   if(p.mode==='cash')return w.start+' – '+w.end+'　·　净现比 < '+p.threshold+'%　·　增长 > '+p.growth+'%'
   return '质量 '+p.quality+'%　·　价值 '+p.value+'%'+(i.kind==='portfolio'||i.simulation?'　·　佣金 '+p.fee+' bp':'')
 }
 function editionShelf(c,x){
   const a=x.archives,p=a.page,first=a.anchor,cmp=a.compare
   const action=(i)=>`<article class="xa-item ${first?.id===i.id?'picked':''}">
       <div><div class="mist-row"><span class="sc-status">${html(i.title||labTabs[i.mode])}</span><b>${html(i.pool)}</b>
         <small>${html(folioTime(i.created))}　·　${i.id.slice(0,10)}</small></div>
         <h3>${html(i.question)}</h3><small>${html(labMarkets[i.settings.market]+'　/　'+editionLine(i))}</small></div>
       <div class="xa-act">${c.btn('aiLabRead','查看原版',i.id,'accent')}${c.btn('aiLabCopy','载入配置',i.id)}
       ${first&&first.id!==i.id?c.btn('aiLabCompare','作为 B 对比',i.id,'primary'):
         c.btn('aiLabAnchor',first?'取消 A':'选为 A',i.id,'active')}</div></article>`
   return `<section class="folio sc-page xl-lab"><div class="vol-head mist-row">
     ${c.btn('aiLabShelfBack',symbol('back')+'返回','','accent')}<b>${cmp?'版本对照':'实验档案'}</b><i></i>
     ${cmp?c.btn('aiLabSwap','交换 A / B','','active'):c.btn('aiLabLegacy','已有策略假设','','active')}</div>
     <div class="sc-scroll scroll"><div class="sc-inner">
     ${cmp?editionCompare(c,cmp):`<div class="vol-kicker mist-row">${symbol('archive')}<b>实验档案</b><small>${html(c.s.name)}　/　${p.total} 份冻结实验</small></div>
       <div class="mist-row xa-filter"><input id="xa-query" maxlength="80" placeholder="搜索研究问题、样本池、日期或编号" aria-label="查找实验" value="${html(a.query)}">
       ${c.btn('aiLabFind','检索','','active')}${c.btn('aiLabClear','清除')}</div>
       <div class="xa-band">${first?`<b>A　${first.id.slice(0,10)}</b>　${html(editionLine(first))}　${c.btn('aiLabAnchor','取消选择',first.id,'accent')}<p>再选择一个版本作为 B，比较配置、输入和历史结果。</p>`:
       '选择两份实验查看差异。载入配置只建立草稿，复算原快照需打开原版。'}</div>
       ${p.items.map(action).join('')||tip('没有匹配的实验。可清除条件或返回研究实验室。')}
       <div class="mist-row sc-controls">${p.offset?c.btn('aiLabPrev','上一页'):''}<i></i>${p.more?c.btn('aiLabNext','下一页'):''}</div>`}
     </div></div></section>`
 }
 const editionFields={market:'市场',quality:'质量权重 %',value:'价值权重 %',fee:'佣金 bp',threshold:'净现比阈值 %',growth:'增长条件 %',start:'起始年',end:'结束年',holdout:'留出年',first:'起始日',last:'结束日',radius:'前后交易日',test:'留出比例 %',step:'调仓间隔',hold:'持股数',cap:'单股上限 %',slip:'滑点 bp',capital:'虚拟本金',minimum:'最低佣金',participation:'竞价上限 %',benchmark:'基准'}
 function editionFieldsOf(p){
   const values={...p.settings,...p.window,...p.simulation}
   return Object.fromEntries(Object.entries(editionFields).filter(([k])=>values[k]!=null).map(([k,n])=>[n,
     k==='market'?labMarkets[values[k]]:k==='benchmark'?(values[k]==='index'?'市场指数':'同池等权'):values[k]]))
 }
 function editionTable(a,b,changes=false){
   const keys=[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>!changes||a[k]!==b[k])
   // Keep single-sided sensitivity values beside the matching parameter sweep.
   const rank=k=>k.startsWith('参数 · ')?1:k.startsWith('佣金 · ')?2:0
   keys.sort((x,y)=>rank(x)-rank(y)||(rank(x)?parseFloat(x.slice(5))-parseFloat(y.slice(5)):0))
   if(!keys.length)return '<p>配置参数一致。</p>'
   return `<div class="xa-table"><div><b>对照项</b><b>版本 A</b><b>版本 B</b></div>${keys.map(k=>`<div class="${a[k]===b[k]?'':'diff'}"><span>${html(k)}</span><span>${html(String(a[k]??'—'))}</span><span>${html(String(b[k]??'—'))}</span></div>`).join('')}</div>`
 }
 function editionCompare(c,p){
   const a=p.left,b=p.right
   const card=(i,k)=>`<div class="xa-version"><div class="mist-row"><b>${k}　${editionLabels[i.kind]}</b><i></i>${c.btn('aiLabRead','查看原版 ↗',i.id,'accent')}</div>
     <h3>${html(i.plan.question)}</h3><p>${html(i.plan.pool+'　·　'+editionLine(i.plan))}</p>
     <small>${html(folioTime(i.created))}　/　${i.id.slice(0,12)}</small></div>`
   const fields=i=>({'样本池':i.plan.pool,...editionFieldsOf(i.plan)})
   const records=i=>({'实验编号':i.id,'输入摘要':i.input,'计算版本':i.algorithm,'结果摘要':i.output,'运行环境':envText(i.environment),...Object.fromEntries(Object.entries(i.versions).map(([k,v])=>[({tape:'撮合与基准',batches:'冻结截面',source:'事件材料',frame:'事件窗口',financial:'前后经营'})[k],v]))})
   const dates=p.aligned&&a.path.length>1&&a.path.length===b.path.length&&a.path.every((x,i)=>x.day===b.path[i].day)
   const chosen=[a,b].map(i=>i.metrics['训练选参'])
   const checked=[a.exploratory?'A':'',b.exploratory?'B':''].filter(Boolean)
   const note=chosen.every(Boolean)?`${a.kind==='cash'?'净现比阈值':'质量权重'}${chosen[0]===chosen[1]?'均选 '+chosen[0]:'分别选 '+chosen.join(' 和 ')}。向前验证和独立留出使用训练选参，全期按原设计算。`:''
   const event=a.kind==='event'
   return `<div class="xa-comparison"><div class="vol-kicker mist-row">${symbol('lab')}<b>实验版本对照</b><small>本机只读　/　使用各版冻结结果</small></div>
     <div class="xa-pair">${card(a,'A')+card(b,'B')}</div>
     <div class="mist-row xa-state">${[['配置',a.design===b.design],['输入',a.input===b.input],['算法',a.algorithm===b.algorithm],['结果',a.output===b.output]].map(([k,v])=>`<span class="sc-status ${v?'good':''}">${k}${v?'一致':'变化'}</span>`).join('')}
     <i></i><small>${p.aligned?'输入与算法相同，可逐项核对':p.same?'数据或版本不同，禁止把差异归因于单个参数':'类别或市场不一致，仅展示配置和版本'}</small></div>
     <div class="sc-card"><b>配置差异</b>${editionTable(fields(a),fields(b),true)}
     ${a.plan.question!==b.plan.question?tip('研究问题也有变化，请核对两版原文。'):''}
     ${dates?`<div class="mist-row xa-title"><b>${event?'事件窗口':'实验组 · 连续净值'}</b><i></i><small>同日对齐　·　点击核对数据</small></div>
       ${labChart(a.path.map((x,i)=>({day:x.day,left:x.value,right:b.path[i].value})),[['left','版本 A'],['right','版本 B']],event?'相对事件前收盘':'各自初始净值为 1',null,'',event?2:4)}`:''}
     ${p.same?`<div class="mist-row xa-title xa-results"><b>历史结果</b><i></i><small>${p.aligned?'高亮显示变化项':'仅并列原值，不计算差额'}</small></div>${note||checked.length?`<div class="xa-note">${html(note)}${checked.length?'　'+checked.join('、')+' 已有同池留出结果，按探索性验证解读。':''}</div>`:''}
       ${editionTable(a.metrics,b.metrics)}`:''}
     <details class="xl-advanced"><summary>全部参数与运行版本</summary>${editionTable({...fields(a),...records(a)},{...fields(b),...records(b)})}</details></div></div>`
 }
 const envText=v=>v?v.python+' · '+v.system+' · SQLite '+v.sqlite+' · '+v.timezone:'旧版未记录环境'
 function editionStamp(c,e){
   const m=e.archive
   if(!m)return ''
   const r=e.verification,s=e.snapshot
   const proof=(title,at,env,digest)=>`<section><div class="mist-row"><b>${title}</b><i></i><small>${html(folioTime(at))}</small></div>
       <p>${html(envText(env))}</p><small>结果摘要</small><code>${html(digest)}</code></section>`
   return `<details class="xl-advanced xa-stamp"><summary>${r?'复算一致 · 查看复现记录':'快照、配置与运行环境'}</summary>
     <div class="xa-receipts">${proof('冻结原版',e.at,m.environment,m.output)}
       ${r?proof('本次复算',r.at,r.runtime,r.output):''}</div>
     <p>按冻结输入逐项核对结果。复算不重新询问模型，不读取最新行情。旧版未记录的环境保持未知。</p>
     <div class="xl-rows">${labRows([['输入摘要',m.input],['原始算法',s.algorithm],['本机算法',m.current||'实现文件不可用']])}</div>
     <details class="xl-advanced"><summary>核对原始问题和全部配置</summary>
       <div class="xl-rows">${labRows([['研究问题',s.plan.question],...Object.entries(editionFieldsOf(s.plan))])}</div></details></details>`
 }
 async function archiveAction(c,x,a,k,current){
   const v=x.archives||{},first=v.anchor
   if(a==='aiLabShelfBack'){
     if(v.compare){
       delete v.compare;c.render();c.q('.sc-scroll').scrollTop=v.scroll||0
     }else{
       c.v.lab=v.draft||x;delete c.v.lab.archives;c.render()
       if(lab(c)?.approved)c.q('.xl-result')?.scrollIntoView({block:'start'})
     }
     return
   }
   if(a==='aiLabAnchor'){
     const scroll=c.q('.sc-scroll').scrollTop
     v.anchor=first?.id===k?null:v.page.items.find(i=>i.id===k)
     c.render();c.q('.sc-scroll').scrollTop=scroll;return
   }
   if(a==='aiLabSwap'){
     const p=v.compare
     v.compare={...p,left:p.right,right:p.left}
     c.render();return
   }
   if(a==='aiLabCompare'&&!first)return
   const cmp=a==='aiLabCompare'
   const query=a==='aiLabClear'?'':c.q('#xa-query')?.value.trim()||''
   const offset=a==='aiLabNext'?v.page.offset+50:a==='aiLabPrev'?Math.max(0,v.page.offset-50):0
   const scroll=c.q('.sc-scroll')?.scrollTop
   const wait=panel(c,'lab','实验档案',tip('核对本机实验和冻结版本…'),c.btn('close','取消'))
   try{
     const r=await labApi(c,cmp?'Read':'List',cmp?{id:first.id,compare:k}:{query,offset})
     if(!wait.valid()||!current())return
     if(cmp){v.compare=r;v.scroll=scroll}
     else x.archives={page:r,query,anchor:first,draft:v.draft||{...x,periods:{...x.periods},archives:undefined}}
     c.pop.close();c.render();c.q('#xa-query')?.focus({preventScroll:true})
   }catch(err){if(wait.valid()){c.pop.close();throw err}}
 }
 async function labArchive(c,x,a,k,current){
   if(a==='aiLabCalc')return labCalc(c,x.approved,k)
   if(a==='aiLabCatalog'){
     if(x.approved?.snapshot.catalog)return labFormula(c,x.approved.snapshot.catalog)
     const loading=panel(c,'lab','读取因子定义',tip('核对本机因子版本…'),c.btn('close','取消'))
     try{
       const catalog=await labApi(c,'Catalog',{})
       if(loading.valid()&&current())return labFormula(c,catalog)
     }catch(e){if(loading.valid()){c.pop.close();throw e}}
     return
   }
   if(a==='aiLabProof')return labProof(c,x.approved)
   if(a==='aiLabRaw'){
     const s=x.approved.snapshot,b=s.batches.find(r=>r.id===k)
     if(b)return InvestQuant.sampleOpen(c,'read:'+k,{market:b.market,pool:s.plan.pool})
     return
   }
   const replay=a==='aiLabReplay',copy=a==='aiLabCopy'
   const wait=panel(c,'lab',replay?'复算冻结输入':copy?'载入实验配置':'读取原快照',tip('正在核对资料区与版本…'),c.btn('close','取消'))
   try{
     const r=await labApi(c,replay?'Replay':'Read',{id:replay?x.approved.id:k,...(x.asOf?{asOf:x.asOf}:{})})
     if(!wait.valid()||!current())return
     const plan=r.snapshot.plan
     if(!replay){
       x.mode=plan.settings.mode
       if(x.archives){x.libraryReturn=x.archives;delete x.archives}
       x.readOnly=!copy
       if(x.mode==='event'){
         const {pin,subject,topic}=r.snapshot.source
         x.subject=subject;x.evidence=pin;x.radius=plan.window.radius
         x.eventRef={...topic,version:pin.version}
       }else{x[x.mode]={...plan.settings};x.periods[x.mode]={...plan.window}
         x.simulate=!!plan.simulation;if(plan.simulation)x.simulation={...plan.simulation}}
       x.question=plan.question;x.pool=plan.pool;delete x.proposal;delete x.hint
       delete x.period;delete x.previous;delete x.resultTab;delete x.diagnosing;x.recalled=r.id.slice(0,10)
     }
     c.pop.close()
     if(copy){delete x.approved;x.previous=r;delete x.libraryReturn;x.readOnly=false}
     else x.approved=r
     c.render()
     if(copy)c.q('#xl-question')?.focus()
     else c.q('.xl-result')?.scrollIntoView({block:'start'})
   }catch(e){if(wait.valid())panel(c,'lab','未能完成核对',tip(html(e.message),true),c.btn('close','返回'))}
 }
 function labPage(c,x){
   if(x.archives)return editionShelf(c,x)
   if(x.asOf&&!x.approved)return '<section class="folio sc-page xl-lab">'+c.btn('aiLabExit','返回资料库')+tip('历史档案只读，请在资料库选择原件。')+'</section>'
   if(x.readOnly&&x.approved){
     const e=x.approved
     return `<section class="folio sc-page xl-lab"><div class="vol-head mist-row">
       ${c.btn(x.libraryReturn?'aiLabReturnList':'aiLabExit',symbol('back')+'返回','','accent')}<b>冻结原版</b><i></i>
       ${x.asOf?'<small>历史截止 '+html(folioTime(x.asOf))+'</small>':c.btn('aiLabCopy','用此配置新建',e.id,'active')+c.btn('aiLabLibrary','实验档案')}</div>
       <div class="sc-scroll scroll"><div class="sc-inner">${labResult(c,e)}</div></div></section>`
   }
   const {btn}=c,event=x.mode==='event',p=x.proposal
   return `<section class="folio sc-page xl-lab"><div class="vol-head mist-row">
     ${btn('aiLabExit',symbol('back')+'返回','','accent')}<b>假设验证</b><i></i>${btn('aiLabSamples','历史样本库') }${btn('aiLabLibrary','实验档案','','active')}</div>
     <div class="sc-scroll scroll"><div class="sc-inner"><div class="vol-kicker mist-row">${symbol('lab')}<b>研究实验室</b><small>本机计算　/　${html(x.recalled?'实验档案 '+x.recalled:x.origin)}</small></div>
     <div class="mist-row sc-tabs">${Object.entries(labTabs).map(([k,n])=>btn('aiLabMode',n,k,x.mode===k?'active':'')).join('')}</div>
     <div class="sc-card xl-question"><div class="mist-row"><b>01　研究假设</b><i></i>
       ${event?'':btn('aiLabExample','使用示例','','accent')+btn('aiLabAI',symbol('spark')+'AI 拆成参数','','active')}</div>
       <textarea id="xl-question" rows="2" maxlength="400" aria-label="研究假设" placeholder="输入可公开的研究问题，或从行业课题与公司报告带入">${html(x.question)}</textarea>
       <div class="mist-row"><small>${event?'先查原件和历史时点，再考虑跨公司验证。':'仅发送本人确认的问题与当前参数。样本、账户与报告正文留在本机。'}</small></div>
       ${p?`<div class="xl-reply">${symbol('spark')}<div><b>AI 提案　·　${html(p.model)}</b>　${html(p.summary)}<small>${x.approved?(p.modified?'已按手动调整后的参数在本机计算。':'本机已按确认配置计算。'):p.modified?'参数已手动修改，按下方配置核对。':'参数仍可编辑，尚未运行。'}</small><details><summary>查看拆参过程</summary>本人确认发送 → 模型返回参数 → 本机核对范围和取值<br>提案时间　${html(folioTime(p.at))}　·　编号 ${html(p.digest.slice(0,12))}<br>样本选择、分组、排名和复算均在本机进行。</details></div></div>`:''}
       ${x.hint?tip(html(x.hint),true):''}</div>
     ${event?eventBody(c,x):
       `<div class="xl-grid"><div class="sc-card"><div class="mist-row"><b>02　实验设置</b><i></i>${x.mode==='cash'?'<small>公司年度 · 不计交易成本</small>':btn('aiLabCatalog',symbol('file')+'因子字典','','accent')}</div>${labInputs(c,x)}</div>
       <div class="sc-card xl-proof"><b>03　比较口径</b><div id="xl-design" class="xl-rows">${labRows(labDesign(x))}</div>
       <small>${x.mode==='cash'?'同一历史样本池按年度核查。不会以当前自选或行业成员替代。':x.simulate?'仅使用连续冻结日及可核验竞价。两组沿用相同仓位与费率假设，基准不扣费用。':'当前仅比较信号排序，不模拟费用。'}</small>
       <div class="mist-row sc-controls">${btn('aiLabPlan','检查样本并预览','','primary')}</div></div></div>
       <div id="xl-output">${x.approved?labResult(c,x.approved):labPrevious(c,x)}</div>`}
     </div></div></section>`
 }
 function bindLab(c,x){
   if(x.archives){
     const search=c.q('#xa-query')
     if(search)search.onkeydown=evt=>{
       if(evt.key==='Enter'&&!evt.isComposing){evt.preventDefault();c.q('[data-i=aiLabFind]').click()}
     }
     return
   }
   const set=(k,fn)=>{
     const el=c.q('#xl-'+k)
     if(!el)return
     el.oninput=()=>{
       fn(el.value)
       x.revision=(x.revision||0)+1
       if(x.approved)x.previous=x.approved
       if(x.approved&&x.mode==='event'){
         const saved=c.q('#xl-question').selectionStart
         delete x.approved;c.render()
         const box=c.q('#xl-question');box.focus();box.setSelectionRange(saved,saved);return
       }
       delete x.period
       delete x.approved;delete x.hint
       if(k==='question')delete x.proposal
       else if(x.proposal)x.proposal.modified=true
       const result=c.q('#xl-output'),grid=c.q('#xl-design')
       if(result)result.innerHTML=labPrevious(c,x)
       if(grid)grid.innerHTML=labRows(labDesign(x))
       const badge=c.q('.xl-reply')
       if(badge){
         if(!x.proposal)badge.hidden=true
         else badge.querySelector('small').textContent='参数已手动修改，按下方配置核对。'
       }
       const hint=c.q('.xl-question .mist-note');if(hint)hint.hidden=true
     }
   }
   const period=c.q('#xl-period')
   if(period)period.onchange=()=>{
     x.period=Number(period.value);c.render()
     c.q('.xl-result')?.scrollIntoView({block:'nearest'})
     c.q('#xl-period')?.focus({preventScroll:true})
   }
   set('question',v=>x.question=v)
   if(x.mode==='event'){
     set('doc',v=>x.doc=v);set('radius',v=>x.radius=Number(v))
     return
   }
   const p=x[x.mode],w=x.periods[x.mode]
   if(x.mode==='factor'&&x.simulate)for(const k of Object.keys(x.simulation))
     set(k,v=>x.simulation[k]=k==='benchmark'?v:v===''?null:Number(v))
   set('pool',v=>x.pool=v)
   for(const k of Object.keys(w))set(k,v=>w[k]=['first','last'].includes(k)?v:v===''?null:Number(v))
   for(const k of Object.keys(p))set(k,v=>{
     p[k]=k==='market'?v:v===''?null:Number(v)
     if(k==='quality')p.value=100-p.quality
     if(k==='quality'||k==='threshold')c.q('#xl-'+k).style.setProperty('--fill',(k==='quality'?p.quality:(p.threshold-60)*100/60)+'%')
     c.q('#xl-value').textContent=p.mode==='cash'?p.threshold+'%':p.quality+'%　/　价值 '+p.value+'%'
   })
 }
 async function labAction(c,a,k){
   if(a==='aiLabBack'){
     const saved=c.v.labReturn
     if(saved?.lab.code===c.s.code&&saved.lab.zone===c.zone){
       c.pop.close();delete c.v.labReturn;restore(c,saved);reviewRefresh(c,lab(c),true)
     }
     return
   }
   if(a==='aiLab')return lab(c)?undefined:openLab(c,k)
   const x=lab(c)
   if(!x)return
   const revision=x.revision
   const current=()=>c.active()&&c.v.page==='AI 投研'&&lab(c)===x&&x.revision===revision
   if(a==='aiLabReturnList'){x.archives=x.libraryReturn;delete x.libraryReturn;c.render();return}
   if(['aiLabLibrary','aiLabShelfBack','aiLabCompare','aiLabSwap','aiLabFind','aiLabAnchor','aiLabClear','aiLabNext','aiLabPrev'].includes(a))
     return archiveAction(c,x,a,k,current)
   if(a.startsWith('aiLabReview')){
     const e=x.approved
     if(!e)return
     if(a==='aiLabReviewRun')return reviewPreview(c,x,e,current)
     if(!e.diagnosis)return
     if(a==='aiLabReviewTo')return reviewFollow(c,x,e,k,current)
     if(a==='aiLabReviewRef'){
       const item=e.diagnosis.findings.find(y=>y.ref===k)
       if(!item)return
       x.resultTab=item.tab
     }
     return reviewRefresh(c,x,a==='aiLabReviewOpen')
   }
   if(a==='aiLabExit'){delete c.v.lab;c.render();c.applyPosition?.(x.parent);return}
   if(a==='aiLabSim'){
     if(!!x.simulate===(k==='on'))return
     if(x.approved)x.previous=x.approved
     delete x.approved;delete x.period
     x.simulate=k==='on';x.revision=(x.revision||0)+1
     const top=c.q('.sc-scroll')?.scrollTop
     c.render();if(top)c.q('.sc-scroll').scrollTop=top
     return
   }
   if(a==='aiLabLedger')return xlLedger(c,x.approved)
   if(a==='aiLabTab'){
     const block=c.q('#xl-views')
     if(!block||!x.approved?.result.stability)return
     x.resultTab=k
     block.innerHTML=xlViews(c,x.approved);bindLab(c,x)
     c.q('.xl-result')?.scrollIntoView({block:'start'})
     block.querySelector('.xl-tabs .active')?.focus({preventScroll:true});return
   }
   if(a==='aiLabView'){
     const panel=c.q('#xl-nav'),scroll=c.q('.sc-scroll'),top=scroll.scrollTop
     x.chart=k;panel.innerHTML=xlPortfolio(c,x.approved,k)
     scroll.scrollTop=top
     panel.querySelector('.active')?.focus({preventScroll:true});return
   }
   if(a==='aiLabRevise'){x.previous=x.approved;delete x.approved;c.render();return}
   if(a==='aiLabPoint'){
     c.q('.xl-readout')?.querySelectorAll(':scope > div').forEach((el,i)=>{el.hidden=i!==Number(k)})
     c.q('.xl-area')?.querySelectorAll('button').forEach((el,i)=>el.classList.toggle('picked',i===Number(k)))
     return
   }
   if(a==='aiLabSamples'){
     const m=x[x.mode]?.market
     return InvestQuant.sampleOpen(c,'build',{pool:x.pool,market:m==='CN'||m==='HK'?m:(x.subject.endsWith('.HK')?'HK':'CN')})
   }
   if(a==='aiLabLegacy')return InvestQuant.sampleOpen(c,'hypList')
   if(['aiLabCopy','aiLabRead','aiLabCatalog','aiLabCalc','aiLabProof','aiLabRaw','aiLabReplay'].includes(a))return labArchive(c,x,a,k,current)
   if(a==='aiLabFact'){
     if(!x.question.trim())throw Error('请填写要核查的事件问题。')
     if(!c.v.pool.some(r=>r.code===x.subject))throw Error('请先恢复目标公司。')
     return c.go('研究',{code:x.subject,prepare:next=>{
       next.v.work.finTarget={mode:'反证研究',fromAnswer:{code:x.subject,text:x.question},claim:/净现比/.test(x.question)?'trend':'collection'}
     }})
   }
   if(a==='aiLabMode'||a==='aiLabExample'){
     if(a==='aiLabMode'){
       if(k===x.mode)return
       x.mode=k
     }
     else x.question=x.mode==='cash'?cashExample:factorExample.replace('A 股',x.factor.market==='HK'?'港股':'A 股')
     x.revision=(x.revision||0)+1
     delete x.approved;delete x.proposal;delete x.hint;delete x.previous;delete x.period;delete x.recalled
     c.render();return
   }
   const ai=a==='aiLabAI',data=ai?{question:x.question,settings:{...x[x.mode]}}:labBody(x)
   const wait=panel(c,'lab','核对实验范围',tip('正在检查参数与研究范围…'),c.btn('close','取消'))
   let p
   try{p=await labApi(c,ai?'Preview':'Check',data)}
   catch(e){if(wait.valid())c.pop.close();throw e}
   if(!wait.valid()||!current())return
   const detail=ai?`<div class="sc-preview"><b>${html(p.runtime?.model||'未配置')}　·　${html(p.runtime?.provider||'')}</b>
     <p>${html(p.runtime?.host||p.runtime?.error||'')}</p>${tip('仅请求参数建议。AI 无权运行程序或读取你的历史样本。')}
     <p>${html(data.question)}</p><details><summary>核对完整发送文本</summary><pre>${html(p.instructions||'')}\n${html(p.prompt)}</pre></details></div>`:
     x.mode==='event'?eventPreview(p):
     `${labAudit(c,p)}
      ${x.mode==='cash'||x.simulate?tip('留出前取前 2/3 区间训练，余下向前验证。仅按训练段'+(x.mode==='cash'?'达标率差比较原阈值和上下 10 个百分点':'费后收益比较原质量权重和上下 20 个百分点（单因子只核对原设）')+'，锁定后再看留出表现。原参数不变。'):''}<div class="xl-rows">${labRows([['样本池',x.pool+'　·　'+labMarkets[x[x.mode].market]],...labDesign(x)])}</div>
       ${tip(p.issues.length?'请补齐资料后重新检查。':'确认后将公开问题、参数和计算依据归档到 '+html(c.s.code)+' 的本机普通投资库。输入版本 '+p.stamp.slice(0,12)+'，不会调用模型。')}`
   const auth=panel(c,'lab',ai?'AI 拆参 · 发送预览':'确认实验配置',detail,c.btn('close','再调整')+
     (ai&&!p.ticket?'':!ai&&p.issues.length?c.btn('aiLabSamples','查看样本库','','active'):command(c,'apply',ai?'确认拆参一次':'确认并运行','primary')),async key=>{
       if(key!=='apply'||auth.busy||!current())return
       auth.busy=true
       const progress=panel(c,'lab',ai?'AI 正在拆解问题':'核对配置',tip(ai?'已确认发送范围 → 等待模型返回 → 本机校验白名单':'正在核验实验配置…'),c.btn('close','收起'))
       try{
         const r=await labApi(c,ai?'Generate':'Run',{...data,confirm:true,...(ai?{ticket:p.ticket}:{expected:p.stamp})})
         if(!current()||!progress.valid())return
         c.pop.close()
         if(!ai){x.approved=r;delete x.previous;delete x.period;delete x.resultTab;delete x.diagnosing}
         else if(r.hint){x.hint=r.hint;delete x.proposal}
         else{
           const q=r.settings
           if(x.approved)x.previous=x.approved
           x.mode=q.mode;x[q.mode]=q;delete x.hint;delete x.approved;delete x.period
           x.proposal={...r,settings:{...q},summary:labMarkets[q.market]+' · '+(q.mode==='cash'?'阈值 '+q.threshold+'% · 次年增长 > '+q.growth+'%':'质量 '+q.quality+'% · 价值 '+q.value+'% · 佣金 '+q.fee+' bp')}
         }
         c.render()
         if(!ai)c.q('.xl-result')?.scrollIntoView({block:'start'})
       }catch(e){if(progress.valid())panel(c,'lab','本次未应用',tip(html(e.message),true),c.btn('close','返回修改'))}
     })
 }
 function special(c,task){
   const book=task==='组合复核'
   if(!book&&task!=='假设验证')return false
   const note=book?'持仓、金额与私人判断只在加密账本中查看。请在组合页单独解锁。':
     '在本机选择样本、观察区间和比较条件。实验结果需按历史数据复算。'
   panel(c,'destination',task,`<div class="mist-head">${symbol(book?'lock':'lab')}<h3>${book?'私人资料 · 独立授权':'历史样本 · 本机实验'}</h3></div>
     <p>${note}</p>${tip('问题保留在当前草稿，不向模型发送，也不写入普通研究记录。')}`,
     c.btn('close','返回')+(book?c.btn('bkMine','前往个人账本','','primary'):c.btn('sampleOpen','历史样本库')+c.btn('aiLab','进入实验室','','primary')),null)
   if(book)c.q('[data-i=bkMine].primary')?.addEventListener('click',()=>c.pop.close(),{once:true})
   return true
 }
 function clarify(c,edit,back){
   const {matches,unknown}=recognize(c,edit.text)
   if(edit.resolved===edit.text||(!unknown.length&&(!matches.length||matches.length===1&&matches[0]===c.s)))return false
   const options=matches.map(x=>command(c,x.code,symbol('nodes')+`<span><b>${html(x.name)}</b>
     <small>${x.code.endsWith('.HK')?'港股':'A 股'} · ${html(x.code)} · ${html(x.currency)}</small></span>`+
     (x===c.s?'当前':symbol('next')),x===c.s?'active':'')).join('')
   const scope=panel(c,'object','核对研究对象',`<p class="mist-query">${html(edit.text)}</p>
     ${unknown.length?tip('当前行情库没有 '+html(unknown.join('、'))+'。请核对证券代码或加入行情库。',true):
       `<h3>${matches.length>1?'请选择本轮主标的':'问题指向另一只证券'}</h3><div class="mist-modes">${options}</div>
       ${tip('只使用所选证券的公开材料。切换证券会重新选材，原有草稿保留。')}`}`,
     command(c,'back','返回修改')+c.btn('search','证券目录','','active'),k=>{
       if(k==='back')return back()
       const x=matches.find(x=>x.code===k)
       if(!x||unknown.length)return
       if(x===c.s)return editPlan(c,{...edit,resolved:edit.text})
       delete c.v.aiAnswer
       const next=c.focus(x.code)
       if(next.s.code!==x.code)return
       editPlan(next,{text:edit.text,task:edit.task===tasks[2]?'快速问答':edit.task,
         history:x.research.history[0],picks:x.research.items.map(identity),resolved:edit.text,transfer:true})
     })
   scope.back=back
   return true
 }
 function scopePanel(c,peer){
   const mode=peer?'同行对比':'产业研究',r=c.s.research
   const periods=r.items.filter(x=>x.target==='研究')
   const desc=peer?'当前可先核对本公司的期间、币种和指标，同行数据将在对齐口径后比较。':
     '先从本公司披露寻找产品、客户与供应商线索。未经核实的关联不会加入产业链。'
   panel(c,'scope',mode,`<div class="mist-head">${symbol(peer?'swap':'nodes')}<h3>本公司资料</h3></div>
      <div class="mist-facts"><div><span>公开材料</span><b>${r.items.length} 份</b></div>
      <div><span>财务摘要</span><b>${periods.length} 份</b></div>
      <div><span>待补</span><b>${peer?'同行同期间财务数据':'上下游独立来源'}</b></div></div>${tip(desc)}`,
      c.btn('close','返回')+command(c,'prepare','准备研究问题','primary'),()=>{
        c.pop.close()
        const draft=studyForm(c)
        draft.manual=true
        draft.task=mode
        if(!draft.text.trim())draft.text=peer?'与同行对比前，哪些财务指标需要统一口径？':'本公司的业务涉及哪些产业环节？哪些关系缺少证据？'
        c.render()
        c.q('#mistQuestion')?.focus()
      })
 }
 function materials(c,edit){
   const {s,q}=c,items=s.research.items
   const form=edit||studyForm(c),chosen=new Set(selected(s,form))
   const cancel=()=>edit?editPlan(c,edit):c.pop.close()
   const list=items.map((x,i)=>`<div class="mist-option">
     <label><input type="checkbox" data-pick="${i}" ${chosen.has(x)?'checked':''}>
      <span><b>${html(x.title)}</b><small>${html(x.date)} · ${html(x.source)}</small></span>
      <small>${html(x.id)}</small></label>
     <details><summary>查看内容</summary><p>${html(x.text)}</p></details>
    </div>`).join('')
   function update(){
     q('.mist-count').textContent='已选 '+chosen.size+' / '+items.length
     const apply=q('[data-v="applyDocs"]')
     apply.disabled=!chosen.size
     apply.textContent='使用 '+chosen.size+' 份资料'
   }
   const scope=panel(c,'01','关联研究资料',`<div class="mist-row"><h3 class="mist-count" aria-live="polite">已选资料</h3><i></i>
     ${command(c,'all','全选','accent')}${command(c,'undo','还原')}</div>
     <div class="mist-picks">${list||'<p>还没有可核对的材料。</p>'}</div>
     ${tip('只发送勾选材料的摘要或节选，展开可核对内容。至少选一份。')}`,
     command(c,'cancel','取消')+command(c,'applyDocs','使用资料','primary'),k=>{
       if(k==='cancel')return cancel()
       if(k==='applyDocs'&&chosen.size){
         form.picks=items.filter(x=>chosen.has(x)).map(identity)
         if(edit)return editPlan(c,edit)
         c.pop.close()
         q('.mist-docs span').textContent='资料 '+chosen.size
         return
       }
       if(k!=='all'&&k!=='undo')return
       chosen.clear()
       for(const x of k==='all'?items:selected(s,form))chosen.add(x)
       scope.node.querySelectorAll('[data-pick]').forEach(el=>{el.checked=chosen.has(items[el.dataset.pick])})
       update()
     })
   if(edit)scope.back=cancel
   scope.node.onchange=e=>{
     const i=e.target.dataset.pick
     if(i==null)return
     if(e.target.checked)chosen.add(items[i])
     else chosen.delete(items[i])
     update()
   }
   update()
 }
 function makeEdit(c){
   const h=reading(c),draft=studyForm(c)
   return {...draft,picks:draft.picks||c.s.research.items.map(identity),history:h||c.s.research.history[0]}
 }
 function gap(c,edit,message,retry=false){
   panel(c,'11','资料缺口与恢复',`<div class="mist-head">${symbol('flag')}<h3>${retry?'本次研究未完成':'请先核对研究范围'}</h3></div>
     <p class="mist-quote">${html(message)}</p>
     <p class="mist-query"><small>研究问题</small>${html(edit.text)}</p>
     ${tip('问题和选择已保留。重新预览会核对最新版本，确认前不会请求模型。')}`,
     command(c,'edit','返回修改')+command(c,'docs','核对资料','active')+
     (retry?command(c,'retry','重新预览','primary'):''),
     k=>k==='docs'?materials(c,edit):k==='retry'?authorize(c,edit):editPlan(c,edit),true)
 }
 function companyPlan(c,edit){
   if(!['公司深度研究','财报精读'].includes(edit.task))return ''
   const opts=edit.options??=['peers','receipts'].filter(k=>k==='peers'?
     (edit.task==='公司深度研究'||/同行|同业/.test(edit.text))&&!/(?:不看|排除|跳过|不做|取消)(?:同行|同业)/.test(edit.text):
     /盈利质量|现金流|回款|收现|应收/.test(edit.text)&&!/(?:跳过|排除|取消)期后/.test(edit.text))
   const all=[
     ['versions','核对公司与披露版本','证券、报告期、原件与披露时间'],
     ['statements','复算利润与现金流','本机核对三表，口径不一致时标注缺口'],
     ['peers','核对同行可比条件','需要同期同口径资料，本轮仅核对缺口'],
     ['counter','检验其他解释',opts.includes('peers')?'结合三表与可比性限制，查找反向线索':'依据本公司三表，查找反向线索'],
     ['receipts','检查期后回款依据','需期后收款明细，不能用应收余额替代'],
     ['verify','核验结论与引用','逐项核对所选范围、数字原句与证据']]
   let n=0
   return `<div class="plan-scope"><div class="mist-row"><b>${4+opts.length} 项研究内容</b><i></i>本机核对 · 单次 AI 分析 · 保存</div>
     ${all.map(([key,name,desc])=>{
       const optional=['peers','receipts'].includes(key),on=!optional||opts.includes(key)
       return `<div class="plan-line ${on?'':'off'}"><span>${on?String(++n).padStart(2,'0'):'—'}</span>
        <div><b>${name}</b><small>${on?desc:'已排除，不进入本轮分析'}</small></div>
        ${optional?command(c,'option-'+key,on?'移除':'加入',on?'accent':'active'):'<small>必要</small>'}</div>`
     }).join('')}</div>`
 }
 function editPlan(c,edit){
   const {s,q}=c
   const count=itemCount(s,edit),following=edit.task===tasks[2]
   const steps=[
     ['核对材料','检查当前标的、版本及所选资料的有效性。'],
     [edit.task,modes.find(x=>x[1]===edit.task)?.[3]||(following?'复查旧假设和验证条件，核对新材料。':edit.task===tasks[1]?'检验反向证据，提出可推翻观点的条件。':'梳理变化、可能解释、反向线索和待查事项。')],
     ['核验与保存','检查引用和数字原句。在本机保存通过检查的研判。']
   ]
   const options=[...studyModes]
   if(edit.history)options.push(tasks[2])
   if(!options.includes(edit.task))options.push(edit.task)
   const scope=panel(c,'03','研究计划预览',`<div class="mist-row"><h3>研究问题</h3><i></i>
      <select aria-label="计划中的研究方式" id="mistPlanMode">${options.map(t=>'<option'+(edit.task===t?' selected':'')+'>'+t+'</option>').join('')}</select></div>
     <textarea aria-label="编辑研究问题" maxlength="500" rows="3" id="mistPlan">${html(edit.text)}</textarea>
     <div class="mist-row"><h3>研究步骤</h3><i></i>${command(c,'docs',symbol('clip')+count+' 份资料','active')}</div>
     ${edit.task==='产业研究'?command(c,'chain',symbol('nodes')+'用此问题建立行业课题','active'):''}
     ${companyPlan(c,edit)||`<ol class="mist-steps">${steps.map(([label,desc])=>`<li><b>${label}</b><small>${desc}</small></li>`).join('')}</ol>`}
     ${following&&edit.history?tip('包含 '+html(stamp(edit.history))+' 的问题、假设与验证条件，不附加旧材料正文。'):''}
     ${count!==edit.picks.length?tip('资料已有变化，请重新核对选择。',true):''}
     ${edit.pageNote?tip(html(edit.pageNote)):''}
     <p><small>进入授权预览会在本区保留问题和选材。私人判断请写入加密账本。</small></p>`,
     command(c,'cancel','取消')+command(c,'authorize','核对授权范围'+symbol('next'),'primary'),k=>{
       if(k==='chain')return openIndustry(c,edit.text.trim())
       if(k.startsWith('option-')){
         const key=k.slice(7)
         edit.options=['peers','receipts'].filter(x=>edit.options.includes(x)!==(key===x))
         editPlan(c,edit)
         q('[data-v="'+k+'"]')?.focus()
         return
       }
       if(k==='cancel')return leave()
       if(k==='docs')return materials(c,edit)
       if(k==='authorize')return authorize(c,edit)
     })
   edit.original??=edit.text
   function leave(){
     if(edit.original===edit.text)return c.pop.close()
     const guard=panel(c,'03','放弃问题修改？',tip('下方输入框会保留原问题。返回计划可继续编辑。'),
       command(c,'discard','放弃修改')+command(c,'resume','继续编辑','primary'),
       k=>k==='discard'?c.pop.close():editPlan(c,edit))
     guard.back=()=>editPlan(c,edit)
   }
   scope.back=leave
   const close=q('dialog header button')
   if(close)close.onclick=e=>{e.stopPropagation();leave()}
   q('#mistPlan').oninput=e=>{edit.text=e.target.value}
   q('#mistPlanMode').onchange=e=>{delete edit.options;edit.task=e.target.value;editPlan(c,edit);q('#mistPlanMode').focus()}
 }
 function authorize(c,edit){
   const {s,v,q}=c,items=selected(s,edit),question=edit.text.trim()
   if(v.reviewBusy||v.studyPreview||v.reading||v.progress){q('.mist-end [role=status]').textContent='请等待当前分析或材料更新完成。';return}
   if(!question){
     q('.mist-end [role=status]').textContent='请填写研究问题。'
     q('#mistPlan').focus()
     return
   }
   if(special(c,intent(question)==='组合复核'?'组合复核':edit.task)||clarify(c,edit,()=>editPlan(c,edit)))return
   if(!items.length||items.length!==edit.picks.length)return gap(c,edit,'需要重新选择本次可用的资料。')
   const previous=edit.task===tasks[2]?edit.history?.id:null
   if(previous&&!s.research.history.some(h=>h.id===previous))return gap(c,edit,'原研判已不可用，请修改研究方式。')
   edit.original=edit.text
   const draft=studyForm(c)
   if(edit.transfer&&draft.text.trim()&&draft.text!==edit.text){
     const guard=panel(c,'03','保留已有草稿？',tip('此证券已有另一份尚未发送的问题。继续将用本次问题替换。'),
       command(c,'back','返回修改')+command(c,'replace','替换并预览','primary'),k=>{
         if(k!=='replace')return editPlan(c,edit)
         edit.transfer=false
         editPlan(c,edit)
         return authorize(c,edit)
       })
     guard.back=()=>editPlan(c,edit)
     return
   }
   Object.assign(draft,{text:edit.text,task:edit.task,picks:edit.picks,options:edit.options,manual:true})
   q('#mistQuestion').value=draft.text
   q('#mistQuestion').oninput?.()
   q('.mist-docs span').textContent='资料 '+items.length
   const mode=q(reading(c)?'.mist-dock .mist-actions small':'#mistMode span')
   if(mode)mode.textContent=draft.task
   const body={code:s.code,question,task:edit.task,items,selection:items.map(x=>x.id),previous}
   if(edit.options&&['公司深度研究','财报精读'].includes(edit.task))body.options=edit.options
   const pending=panel(c,'04','核对发送材料',tip('正在核对模型和材料版本…'),command(c,'edit','返回修改'),()=>editPlan(c,edit))
   pending.back=()=>editPlan(c,edit)
   return preview(c,body,edit,pending)
 }
 function study(c){
   const {v,q}=c,edit=makeEdit(c),note=q('.mist-feedback')
   if(!note||v.studyPreview||v.reviewBusy)return
   if(edit.task==='产业研究'&&/产业链/.test(edit.text)&&intent(edit.text)!=='组合复核')return openIndustry(c,edit.text.trim()).catch(e=>toast(e.message))
   if(special(c,intent(edit.text)==='组合复核'?'组合复核':edit.task))return
   if(!edit.text.trim()){note.textContent='请先写下研究问题。';q('#mistQuestion').focus();return}
   if(clarify(c,edit,()=>{c.pop.close();q('#mistQuestion').focus()}))return
   if(!edit.picks.length)return gap(c,edit,'没有选中可核对的材料，请重新检查。')
   editPlan(c,edit)
 }
 function view(c){
   if(!c.v.live)return `<main class="empty"><h2>AI 投研使用本机行情库</h2><p>模拟和临时 CSV 会话中可以从右上角更多菜单打开 AI 会话。进入行情库后可持续跟踪判断。</p>${c.btn('database','切换到行情库','','primary')}</main>`
   if(lab(c))return shell(c,labPage(c,lab(c)),true)
   if(sector(c))return shell(c,sectorPage(c,sector(c)),true)
   if(shelf(c)?.opened)return shell(c,shelfPage(c,shelf(c)),true)
   const h=reading(c)
   if(h&&c.v.aiAnswer.volume)return shell(c,volumePage(c,c.v.aiAnswer.volume),true)
   if(h)return shell(c,answerPage(c,h),true)
   if(c.v.aiAnswer?.code===c.s.code&&!c.v.aiQueue){
     delete c.v.aiAnswer
     return shell(c,'<p class="mist-warning" role="status">无法载入所选研判，请在研究队列中核对可用版本。</p>'+welcome(c))
   }
   delete c.v.aiAnswer
   if(!c.v.aiQueue)return shell(c,welcome(c))
   return shell(c,`<div class="aiwork">${queue(c)}${evidence(c)}${assistant(c)}</div>`)
 }
 function bind(c){
   if(!c.v.live)return
   const dispose=bindSide(c)
   c.q('.mist-shell').addEventListener('click',e=>{
     const trigger=e.target.closest('button')
     if(trigger&&!trigger.closest('[hidden]'))trigger.focus({preventScroll:true})
   })
   if(lab(c)){bindLab(c,lab(c));return dispose}
   if(sector(c)){
     const d=sector(c),el=c.q('#scTopic')
     if(el)el.onchange=()=>selectTopic(c,d,el.value)
     if(c.q('#scEvent'))c.q('#scEvent').onchange=c.q('#scRole').onchange=()=>action(c,'aiSectorEvent')
     if(c.q('#scAnchor')){
       c.q('#scAnchor').onchange=c.q('#scYear').onchange=()=>action(c,'aiSectorCompare')
     }
     return dispose
   }
   if(shelf(c)?.opened){
     if(shelf(c).filters)for(const id of ['#shelfStart','#shelfUntil']){
       const limit=c.q(id)
       limit.oninput=()=>{limit.dataset.empty=String(!limit.value)}
     }
     const input=c.q('#shelfQuery')
     input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)action(c,'aiShelfFind')}
   }else if(c.v.aiQueue){
     const {form}=current(c)
     c.q('#aiQuestion').oninput=e=>{form.question=e.target.value;form.edited=true}
     const select=c.q('#aiVersion')
     if(select)select.onchange=()=>{form.selected=select.value;c.render()}
     c.q('.candidate.selected')?.scrollIntoView({block:'nearest'})
   }else if(c.v.aiAnswer?.volume){
     const picker=c.q('#volSelect')
     if(picker)picker.onchange=()=>action(c,'aiBookChapter',picker.value)
     c.q('.vol-nav .active')?.scrollIntoView({block:'nearest'})
   }else bindComposer(c,reading(c))
   return ()=>{dispose();delete c.v.studyPreview;forget(c);delete c.v.mistPanel}
 }
 function request(c){
   const {form,r,question,previous}=current(c)
   return {code:c.s.code,task:form.task,items:r.items,question:question.trim(),
     previous:form.task==='跟踪假设'?previous?.id:null}
 }
 async function preview(c,body=request(c),edit,pending){
   const {v,s,btn}=c
   if(v.reviewBusy||v.studyPreview)return
   const token={}
   v.studyPreview=token
   const valid=()=>c.active()&&v.code===s.code&&v.live&&v.page==='AI 投研'&&
     v.studyPreview===token&&v.pool.includes(s)&&(pending?pending.valid():!c.pop.open)
   try{
     const p=edit?await stepPreview(c,body,edit,valid):await api('investReviewPreview',body,c.zone)
     if(!valid()){if(p?.run&&p.ticket)await revoke(c,p.run);return}
     if(edit){
       if(!p.run||p.run.code!==s.code||p.run.practice!==c.zone)throw Error('研究范围不符，请重新预览。')
       Object.assign(edit,{run:p.run,signature:JSON.stringify(body)})
     }
     const model=p.runtime||{}
     const title=[model.provider,model.model].filter(Boolean).join(' · ')
     const count=body.items.length
     const scope=panel(c,'04','确认本次授权',`<div class="mist-head">${symbol('lock')}<h3>仅本次研究</h3><i></i><small>尚未发送</small></div>
       <div class="mist-facts">
        <div><span>模型</span><b>${html(title||'未配置')}</b></div>
        <div><span>服务</span><b>${html(model.host||model.backend||'未提供')}</b></div>
        <div><span>范围</span><b>${html(body.task)} · ${count} 份材料${body.previous?' · 历史判断':''}</b></div>
        ${p.run?`<div><span>调用额度</span><b>本次 1 次 · 剩余 ${p.run.budget.remaining} / ${p.run.budget.limit} 次</b></div>`:''}
       </div>
       ${p.run?`<p class="mist-query"><small>研究问题</small>${html(body.question)}</p>`:''}
       <h3>所选材料</h3>
       <div class="mist-chips">${body.items.map(x=>'<span>'+html(x.id+' · '+x.title)+'</span>').join('')}</div>
       <details><summary>查看完整指令与发送正文</summary><pre>${html(p.instructions||'')}</pre><pre>${html(p.prompt)}</pre></details>
       ${p.ticket?tip('确认后发送至模型服务，可能产生费用。预览最多保留 10 分钟，仅限本次。'):tip(html(model.error||'请先配置可用的模型。'),true)}`,
       (edit?command(c,'edit','返回修改'):btn('close','返回修改'))+(p.ticket?btn('aiSend','确认发送并分析','','primary'):''),()=>editPlan(c,edit))
     if(edit)scope.back=()=>editPlan(c,edit)
     if(p.ticket)v.confirm={body,run:p.run,ticket:p.ticket,home:!!edit,edit,reader:reading(c)?.id,scope}
   }catch(e){
     if(!valid())return
     if(edit)gap(c,edit,e.message,true)
     else throw e
   }finally{if(v.studyPreview===token)delete v.studyPreview}
 }
 async function send(c){
   const {v,s}=c,{form,r}=current(c),p=v.confirm
   if(!p?.ticket||!p.scope.valid()||v.reviewBusy||p.body.code!==s.code||!c.pop.open||!c.q('[data-i=aiSend]'))return
   let failure=''
   delete v.confirm;c.pop.close();v.reviewBusy=s.code;form.error=''
   if(p.run)v.activeStep=p.run
   c.render()
   // A zone or page can be left and re-entered with the same issuer and question.
   // Only the mounted conversation that sent the request may navigate on completion.
   const shell=c.q('.mist-shell')
   const sameView=()=>c.active()&&!!shell&&c.q('.mist-shell')===shell
   if(p.run)setTimeout(async()=>{
     const valid=()=>sameView()&&v.activeStep===p.run&&v.live&&v.page==='AI 投研'&&v.code===s.code&&v.pool.includes(s)&&!c.pop.open
     if(!valid())return
     try{
       const current=await runCall(c,'Read',p.run)
       if(valid()&&current.inFlight)runDetail(c,current)
     }catch(e){if(valid())toast(e.message)}
   },380)
   try{
     const h=p.run?await api('investStepGenerate',{...runKey(p.run),ticket:p.ticket},c.zone):
       await api('investReviewGenerate',{...p.body,ticket:p.ticket},c.zone)
     if(h.paused||h.stopped){
       if(c.active())toast(h.paused?'本次研究已暂停，可在研究记录中恢复。':'本次研究已停止。')
       return
     }
     if(h.empty){failure='证据不足，本轮没有形成新研判。';return}
     v.db.agenda=null
     const origin=reading(c)
     r.history.unshift(h);r.changed=false
     if(!p.home&&sameView()){
       form.selected=h.id
       if(form.question.trim()===p.body.question)delete form.edited
     }
     if(p.home&&origin?.id===p.reader&&(!c.pop.open||p.run&&v.mistPanel?.runId===p.run.id)&&sameView()&&v.page==='AI 投研'&&!v.aiQueue&&v.code===s.code&&v.pool.includes(s)){
       const draft=origin?followDraft(c,origin):studyDraft(c)
       if(!p.edit.reopened&&draft.text.trim()===p.body.question&&draft.task===p.body.task){
         if(origin)draft.text=''
         else v.studyDrafts.delete(s.code)
         v.aiAnswer={code:s.code,id:h.id}
         form.selected=h.id
       }
     }
     if(!v.pool.includes(s)&&v.live){
       const prior=v.db,data=await api('investStore',{},c.zone)
       if(v.live&&v.db===prior)InvestData.install(c,data)
     }
     if(c.active())toast(s.name+' · 已保存本轮研判，请核对引用。')
   }catch(e){failure=e.message;if(sameView())form.error=failure}
   finally{
     v.reviewBusy=''
     if(p.run===v.activeStep)delete v.activeStep
     if(c.active()){
       const scope=v.mistPanel
       if(p.run&&scope?.runId===p.run.id&&scope.valid()){
         let next
         try{next=await runCall(c,'Read',p.run)}
         catch(e){if(scope.valid())toast(e.message);return}
         if(!scope.valid())return
         c.render()
         runDetail(c,next,0,scope.chosen)
         return
       }
       const foreground=sameView()
       if(foreground&&!c.pop.open)c.render()
       else if(v.page==='AI 投研'){
         // Keep the new page's focus, IME input, filters and selection intact.
         const submit=c.q('.mist-submit'),status=c.q('.mist-actions small')
         if(submit)submit.disabled=false
         if(status&&submit)status.textContent=status.dataset.task||(S.available?'AI 已配置':'AI 未配置')
         const button=c.q('[data-i=aiPreview]')
         if(button)button.textContent='预览并请求分析　↗'
       }
       if(failure){
         if(foreground&&p.edit&&v.page==='AI 投研'&&!v.aiQueue&&v.code===s.code&&v.pool.includes(s)&&
              reading(c)?.id===p.reader&&!c.pop.open&&studyForm(c).text===p.edit.text)gap(c,p.edit,failure,true)
         else toast(failure)
       }
     }
   }
 }
 async function plan(c,submit){
   const {v,btn}=c
   if(v.reviewBusy)return
   if(!submit){
     const p=await api('investAgendaPreview',{},c.zone)
     if(!c.active()||!v.live||v.page!=='AI 投研')return
     c.dialog('全池研判 · 发送预览',`<div class="aiPrompt"><small>${html(p.runtime?.model||'DSH')}　·　未发送</small>
       <p>包含行情库全部在跟踪的股票，包括自选中隐藏的标的。发送证券名称、代码、公开证据摘要和是否有新证据。不包含持仓金额、个人笔记或研判正文。</p>
       <pre>${html(p.prompt)}</pre>${p.ticket?btn('aiPlan','确认并生成研究议程','','primary'):html(p.runtime?.error||'请配置 DSH')} ${btn('close','取消')}</div>`)
     v.agendaTicket=p.ticket
     return
   }
   const ticket=v.agendaTicket
   delete v.agendaTicket
   c.pop.close();v.reviewBusy='agenda';c.render()
   try{
     const result=await api('investAgendaGenerate',{ticket},c.zone)
     if(!c.active()||!v.live)return
     const data=await api('investStore',{},c.zone)
     if(!c.active()||!v.live||data.agenda?.created!==result.created)return
     v.db.agenda=data.agenda
     if(!result.agenda.length){toast('本轮没有证据充分的优先问题，保留本地扫描。');return}
     if(v.page==='AI 投研'){v.code=result.agenda[0].code;v.offset=0}
     toast('研究议程已生成，选择带 ✦ 的股票查看问题与依据。')
   }finally{v.reviewBusy='';if(c.active())c.render()}
 }
 function memo(c){
   if(!c.v.live)return {}
   const {previous,r,question}=current(c)
   const h=c.v.aiQueue?previous:reading(c)
   const draft=c.v.aiQueue||h?'':studyDraft(c).text.trim()
   const items=h?.items||(c.v.aiQueue?r.items:selected(c.s,studyDraft(c)))
   const block=k=>h?h.result[k].text+' ['+h.result[k].refs.join('、')+']':''
   return {title:'AI 研判复查',snapshot:true,date:items[0]?.date,question:h?.question||draft||question,
     evidence:items.map(x=>x.id+' · '+x.date+' · '+x.source+'　'+x.text).join('\n'),
     thesis:h?'AI 草稿 · '+h.model+' · '+h.created+'\n'+block('finding')+'\n假设　'+block('hypothesis')+'\n反证　'+block('counter'):'',
     failure:block('test'),source:h?'本机研判记录 '+h.id:'本机行情库'}
 }
 function original(c,item){
   if(item.target!=='简报')return false
   if(item.file){
     InvestFilings.open(c,'pdfOpen',item.file,item.page,item)
   }else{
     const rows=item.bars.map(r=>`<tr><td>${html(r.date)}</td><td>${html(r.close)}</td><td>${c.fmt(r.volume,0)}</td><td>${html(r.provider)}</td></tr>`).join('')
     c.dialog('简报依据　/　'+html(item.id),`<p>${html(item.text)}</p><table><thead><tr><th>日期</th><th>收盘</th><th>成交股数</th><th>来源</th></tr></thead><tbody>${rows}</tbody></table>`)
   }
   return true
 }
 function action(c,a,k){
   if(a.startsWith('pdf'))return InvestFilings.action(c,a,k)
   if(!a.startsWith('ai')||!c.v.live)return false
   if((c.v.progress||c.v.reading)&&['aiAgenda','aiPreview','aiStudy','aiPlan','aiSend'].includes(a)){
     toast('正在更新研究证据，请稍后再分析。');return true
   }
   const {form,previous,r}=current(c),{v}=c
   const h=reading(c)
   if(lab(c)&&a==='aiSectorPDF'&&lab(c).evidence?.id===k){
     const doc=lab(c).evidence
     InvestFilings.open(c,'pdfOpen',doc.file,doc.page,doc);return true
   }
   if(a.startsWith('aiLab')){labAction(c,a,k).catch(e=>toast(e.message));return true}
   const tools=['aiHome','aiQueue','aiRecent','aiShelf','aiShelfLibrary','aiSector','aiCounter']
   if(a==='aiRecent'&&!recent(v).some(x=>x.code===k))return true
   if(tools.includes(a)&&(lab(c)||sector(c)||shelf(c)?.opened||h&&['aiHome','aiQueue','aiRecent'].includes(a)))
     c.checkpoint?.()
   if(lab(c)&&tools.includes(a))delete v.lab
   if(a.startsWith('aiSector')){
     sectorAction(c,a,k).catch(e=>toast(e.message))
     return true
   }
   if(sector(c)&&['aiHome','aiQueue','aiRecent','aiExpand','aiShelf','aiShelfLibrary','aiCounter'].includes(a))sector(c).open=false
   if(a.startsWith('aiShelf')){
     shelfAction(c,a,k).catch(e=>toast(e.message))
     return true
   }
   if(shelf(c)?.opened&&['aiHome','aiQueue','aiRecent','aiExpand','aiCounter'].includes(a))shelf(c).opened=false
   if(h&&a.startsWith('aiBook')){
     bookAction(c,h,a,k).catch(e=>toast(e.message))
     return true
   }
   if(h&&readingAction(c,h,a,k))return true
   switch(a){
   case 'aiExpand':if(previous&&previous.id===k)showAnswer(c,previous);break
   case 'aiHome':delete v.aiAnswer;v.aiQueue=false;c.render();c.q('#mistQuestion')?.focus();break
   case 'aiProgress':{
     const step=v.activeStep
     if(step?.code===c.s.code)runCall(c,'Read',step).then(r=>{
       if(c.active()&&v.code===step.code&&v.activeStep===step&&v.page==='AI 投研'&&!c.pop.open)runDetail(c,r)
     }).catch(e=>toast(e.message))
     break
   }
   case 'aiRuns':runsPanel(c).catch(e=>toast(e.message));break
   case 'aiQueue':delete v.aiAnswer;v.aiQueue=true;c.render();c.q('.candidate.selected')?.focus();break
   case 'aiPanel':{
     const panel=v.mistPanel
     if(panel?.valid())Promise.resolve(panel.run?.(k)).catch(e=>toast(e.message))
     break
   }
   case 'aiModes':choices(c);break
   case 'aiStudy':study(c);break
   case 'aiMaterials':materials(c);break
   case 'aiDeep':
     c.pop.close()
     c.go('研究',{checkpoint:c.v.page==='研究',prepare:next=>{
       const target={mode:k}
       if(k==='反证研究'&&h?.result?.hypothesis){
         const text=h.result.hypothesis.text
         target.fromAnswer={code:c.s.code,text}
         target.claim=/回款|应收/.test(text)?'collection':/支付|采购/.test(text)?'payment':
           /同行|同业/.test(text)?'shared':/净现比/.test(text)?'trend':'collection'
       }
       next.v.work.finTarget=target
     }})
     break
   case 'aiLimit':scopePanel(c,k==='peer');break
   case 'aiOpenPage':c.pop.close();c.go(k);break
   case 'aiFill':{
     const box=c.q('#mistQuestion'),text=cue(c).question
     if(box.value.trim()&&box.value.trim()!==text){
       c.dialog('使用发现中的问题？',`<p>将替换当前标的还未发送的问题。</p><p>${html(text)}</p>${c.btn('aiReplace','替换并编辑','','primary')} ${c.btn('close','保留原问题')}`)
       break
     }
     box.value=text.slice(0,500);box.oninput();box.focus();break
   }
   case 'aiReplace':{
     c.pop.close()
     const box=c.q('#mistQuestion')
     box.value=cue(c).question.slice(0,500);box.oninput();box.focus();break
   }
   case 'aiRecent':
     {
       const s=v.pool.find(x=>x.code===k)
       v.code=k;v.offset=0
       if(v.group&&!v.db.watch?.[k]?.groups.includes(v.group))v.group=''
       if(v.market&&v.market!=='全部'&&(v.market==='港股')!==k.endsWith('.HK'))v.market='全部'
       showAnswer({...c,s},s.research.history[0])
     }
     break
   case 'aiCounter':
     delete v.aiAnswer;v.aiQueue=false;Object.assign(studyDraft(c),{task:'反证研究',manual:true});c.render();c.q('#mistQuestion').focus();break
   case 'aiScope':permissions(c);break
   case 'aiBasis':basis(c,h);break
   case 'aiAgenda':case 'aiPlan':plan(c,a==='aiPlan').catch(e=>toast(e.message));break
   case 'aiIssue':
     form.task='解释变化';form.question=r.lead.question+' 请优先核对简报引用的 '+r.lead.refs.join('、')+'，交叉检查最新材料并说明仍缺哪些证据。'
     c.render();c.q('#aiQuestion').focus();break
   case 'aiAdopt':form.task='解释变化';form.question=c.v.db.agenda.agenda.find(x=>x.code===c.s.code).question;c.render();c.q('#aiQuestion').focus();break
   case 'aiSelect':v.code=k;v.offset=0;c.render();break
   case 'aiTask':form.task=k;form.question=k==='寻找反证'?'请挑战我的假设，找出最有力的反证和证据缺口。我的假设是 ':'';c.render();c.q('#aiQuestion')?.focus();break
   case 'aiPreview':preview(c).catch(e=>toast(e.message));break
   case 'aiSend':send(c).catch(e=>toast(e.message));break
   case 'aiRef':{
     const item=previous.items.find(x=>x.id===k)
     if(original(c,item))break
     const formula=item.calculation
     c.dialog('当时的证据 · '+html(k),`<p>${html(item.date)}　${html(item.source)}　${html(item.version?.slice(0,12)||'旧版本')}</p><h3>${html(item.title)}</h3><p>${html(item.text)}</p>
       ${formula?`<details><summary>核对计算输入</summary><p>${html(formula.formula)}</p>${formula.values.map(x=>`<p>${html(x)}</p>`).join('')}</details>`:''}
       ${c.btn('close','已核对','','primary')}`)
     break
   }
   case 'aiFollow':form.task='跟踪假设';form.question=previous.result.ask;c.render();c.q('#aiQuestion').focus();break
   case 'aiDraft':if(c.pop?.open)c.pop.close();c.draft(memo(c));break
   case 'aiSource':{
     const item=r.items.find(x=>x.id===k)
     if(original(c,item))break
     const event=c.s.events.find(x=>x.uid===item.uid)
     if(event&&item.target==='研究')v.work.period=event
     if(event&&item.target==='资讯'){v.work.event=event;v.work.filter='全部'}
     c.go(item.target);break
   }
   default:return false
   }
   return true
 }
 function discover(c,x){
   const s=c.v.pool.find(t=>t.code===x.code)
   const refs=x.refs.map(r=>s?.research.items.find(i=>i.id===r.id&&(r.version?i.version===r.version:
     r.locator&&Object.entries(r.locator).every(([k,v])=>(i[k]??null)===v))))
   if(!refs.length||refs.some(i=>!i))return toast('对应材料已变化，请刷新行情库后重新核对。')
   if(c.v.reviewBusy||c.v.reading||c.v.progress)return toast('请等待当前研究或资料更新完成。')
   const next=c.visit?c.visit('AI 投研',{code:x.code}):c.focus(x.code)
   if(next?.s!==s)return
   if(!c.visit)next.go('AI 投研')
   restore(next,{queue:false});next.render()
   const history=s.research.history[0]
   const task=x.kind==='财务变化'?'财报精读':x.kind==='待复核'&&history?tasks[2]:'公司深度研究'
   editPlan(next,{text:x.question,task,history,picks:refs.map(identity),transfer:true,
     pageNote:'来自'+(x.from||'今日发现')+' · '+x.title+'。只带入匹配的资料，未发送给模型。'})
 }
 function capture(c){
   const part=captureStudy(c),x=lab(c)
   if(shelf(c)&&!part.index)part.index={...shelf(c)}
   return x?{...part,lab:JSON.parse(JSON.stringify(x)),short:'实验',label:'假设验证 · '+labTabs[x.mode]}:part
 }
 function captureStudy(c){
   const h=reading(c),answer=h?{...c.v.aiAnswer}:null
   // Keep the immutable edition, but freeze the reader's place separately from the live controls.
   if(answer?.volume){
     const {data,peers,chapter,diff,turn}=answer.volume
     answer.volume={data,peers:[...peers],chapter,diff:diff&&{...diff},turn}
   }
   if(sector(c)){
     const d=sector(c),t=sectorTopic(d)
     return {answer,queue:!!c.v.aiQueue,industry:{...d,views:JSON.parse(JSON.stringify(d.views))},
       short:'产业链',topic:t?.question,label:'产业链研究 · '+(t?.title||'课题')}
   }
   if(shelf(c)?.opened){
     const short=shelf(c).filters?'研究资料库':'公司档案'
     return {answer,queue:!!c.v.aiQueue,index:{...shelf(c)},short,topic:shelf(c).subject,label:short+' · '+c.s.name}
   }
   const topic=h?.question||''
   const report=answer?.archive?.report
   const short=answer?.volume?(report?'报告 v'+report.number:'报告草稿')+(answer.volume.diff?' · 比较':' · 第 '+(answer.volume.chapter+1)+' 章'):
      report?'报告 v'+report.number:h?'投研回答':c.v.aiQueue?'研究队列':'AI 投研'
   return {answer,queue:!!c.v.aiQueue,short,topic,label:[short,h?.created?.slice(0,10),topic].filter(Boolean).join(' · ')}
 }
 function restore(c,part){
   delete c.v.lab
   c.v.aiQueue=part.queue
   if(part.industry){
     const d=c.v.chain=part.industry,t=sectorTopic(d)
     if(t&&chainUI(d).tab==='行业对照')loadComparison(c,d,t,chainUI(d))
     else if(t&&chainUI(d).tab==='事件推演')loadImpact(c,d,t,chainUI(d))
     else if(t&&links(t).length)checkEdges(c,d,t,chainUI(d))
   }
   else if(sector(c))sector(c).open=false
   if(part.index)c.v.dossier={...part.index}
   else if(shelf(c))delete c.v.dossier
   if(part.lab)c.v.lab=part.lab
   if(part.answer){
     c.v.aiAnswer=part.answer
     if(!reading(c)){
       delete c.v.aiAnswer
       toast('原研判已无法匹配，请从研究记录核对原版。')
     }
   }else delete c.v.aiAnswer
 }
 function reopen(c,p){
   const h=reading(c)
   if(h&&h.id===p.id)calculation(c,h,p.index)
 }
 function guide(c,n){
   if(n>=4&&n<=6)return action(c,'aiDeep',['多期分析','同行比较','反证研究'][n-4])
   const {v}=c
   if(n===2){
     c.render()
     return action(c,v.activeStep?.code===c.s.code?'aiProgress':'aiRuns','')
   }
   if(n!==9)delete v.lab
   if(n!==9&&n!==8&&sector(c))sector(c).open=false
   if(n!==9&&shelf(c)?.opened)shelf(c).opened=false
   if(n==='home'){delete v.aiAnswer;v.aiQueue=false}
   if(n===3||n===7){
     const h=reading(c)||current(c).previous
     if(h){
       if(h!==reading(c))showAnswer(c,h)
       if(n===3)delete v.aiAnswer.volume
       c.render()
       if(n===7&&!v.aiAnswer.volume)action(c,h.run?'aiBook':'aiSummary','')
       return
     }
     v.aiQueue=false
     toast('尚无可读研判。请先核对材料与授权，完成研究后再打开回答或报告。')
   }
   c.render()
   if(n===8&&!sector(c))return action(c,'aiSector','')
   if(n===9&&!lab(c))return action(c,'aiLab','')
   if(n==='library')return action(c,'aiShelfLibrary','')
 }
 function hasDraft(v){
   for(const draft of v.studyDrafts?.values()||[])if(draft.text.trim())return true
   for(const form of v.work.reviews?.values()||[]){
     if(form.question.trim()&&form.edited)return true
     for(const draft of form.follow?.values()||[])if(draft.text.trim())return true
   }
   return !!(v.lab?.revision&&!v.lab.approved&&!v.lab.readOnly)
 }
 return {view,bind,action,guide,memo,queue,discover,symbol,capture,restore,reopen,returnReport,hasDraft}
})()
const InvestAlerts=(()=>{
 const call=(c,op,body={})=>api('investAlert'+op,{scene:'invest',...body},c.zone)
 const time=x=>x.slice(0,19).replace('T',' ')
 const pending=v=>(v.inbox?.items||[]).filter(x=>!x.ack&&v.inbox.settings[x.code]&&
   v.inbox.settings[x.code].mute<=v.inbox.now).sort((a,b)=>b.score-a.score)
 function badge(v){
   const n=pending(v).length
   return '异动'+(n?' <b class="accent">'+n+'</b>':'')
 }
 function focus(c){
   const a=pending(c.v).find(x=>x.code===c.s.code)
   return a?c.btn('alertDetail',`<span>${a.reviewed?'✦ AI 已研判':'待核验'} · ${html(a.title)}</span>${html(a.question)} ↗`,a.id):''
 }
 function paint(c,data){
   const {v,q}=c
   const before=pending(v)
   v.inbox=data
   const entry=q('.alertEntry')
   if(entry)entry.innerHTML=badge(v)
   const list=pending(v)
   if(JSON.stringify(before)===JSON.stringify(list))return
   const fresh=list.find(x=>!before.some(old=>old.id===x.id))
   if(fresh&&!c.pop.open)toast('待核验 · '+fresh.code+'　'+fresh.title)
   if(v.page==='AI 投研'&&q('.radar')){
     const scroll=q('.radar .scroll').scrollTop
     q('.radar').outerHTML=InvestAI.queue(c)
     q('.radar .scroll').scrollTop=scroll
     q('.alertFocus').innerHTML=focus(c)
   }
 }
 function poll(c,batch,localOnly=false){
   const {v}=c,db=v.db
   const current=()=>c.active()&&v.live&&!v.cut&&!v.empty&&v.db===db&&!document.hidden
   // CN and HK can finish together. Consume their one-use server receipts in order.
   v.alertQueue=(v.alertQueue||Promise.resolve()).then(async()=>{
     if(!current())return
     const data=await call(c,'s',{batch})
     if(!current())return
     paint({...c,s:v.pool.find(x=>x.code===v.code)},data)
     const grant=data.auto
     if(localOnly||!grant?.remaining||v.alertBusy||v.reviewBusy||v.reading||v.progress||c.pop.open)return
     const pick=pending(v).find(x=>x.code===grant.code&&!x.reviewed&&!x.attempted&&x.score>=15&&x.created>grant.since)
     if(!pick)return
     v.alertBusy=true
     call(c,'Auto',{id:pick.id}).then(r=>{
       if(current())toast(r.empty?'AI 未找到有依据的追问。':pick.code+' · AI 已生成核验问题')
     }).catch(e=>{if(current())toast(e.message)}).finally(()=>{
       v.alertBusy=false
       if(current())poll(c,undefined,true)
     })
   }).catch(e=>{if(current())toast('提醒检查失败 · '+e.message)})
   return v.alertQueue
 }
 const labels={hypothesis:'值得先查',counter:'竞争解释',test:'怎样证伪'}
 function proof(c,x){
   const event=x.kind==='event'?x.inputs[0]:null
   const link=event?.url&&/^https:\/\/(www1\.hkexnews\.hk|data\.eastmoney\.com)\//i.test(event.url)?
     `<a href="${html(event.url)}" target="_blank" rel="noopener noreferrer">打开披露来源 ↗</a>`:''
   const unit={price:'%',gap:' 个百分点',volume:' 倍'}[x.kind]||''
   const input=x.inputs?.map(r=>{
     if(!r.day)return ''
     return `<tr><td>${html(r.code)}</td><td>${html(r.day)}</td><td>${c.fmt(r.close,3)}</td><td>${c.fmt(r.volume,0)}</td><td>${html(r.provider)}</td></tr>`
   }).join('')
   return `<details id="proof-${html(x.id)}"><summary><b class="accent">${html(x.id)}</b>　${html(x.title)}　<small>${html(x.source)} · ${html(x.date)}</small></summary>
     <p>${html(x.text)}</p>
     ${x.threshold!=null?`<b>观测 ${c.fmt(x.value,4)}${unit}　阈值 ${Number(x.threshold)}${unit}</b>`:''}
     <p>${html(x.formula||'原文节选')}<br>${event?'可见时间':x.file?'原件获取时间':html(x.phase)}　${html(time(x.at))} UTC+8</p>
     ${x.file?c.btn('alertPDF','打开第 '+Number(x.page)+' 页'+(x.ocr?' · OCR':''),x.id,'active'):link}
     ${link&&c.v.inbox.settings[x.code]?c.btn('alertCollect','核对并收录 PDF',x.id,'accent'):''}
     ${event?.evidence?.visible&&c.v.inbox.settings[x.code]?c.btn('alertTimeline','收录当时 ↗',x.id,'accent'):''}
     ${input?`<table><thead><tr><th>证券</th><th>日期</th><th>收盘</th><th>成交股数</th><th>来源</th></tr></thead><tbody>${input}</tbody></table>`:''}
     <small>版本　${html(x.version)}</small>
     ${x.inputs?`<details><summary>原始观测字段</summary><pre>${html(JSON.stringify(x.inputs,null,2))}</pre></details>`:''}
     </details>`
 }
 function detail(c,doc){
   const {btn,v}=c,{packet:p,review:r}=doc,rule=v.inbox.settings[p.code]
   const result=r?.result,items=r?.items||p.items
   const refs=ids=>ids.map(id=>btn('alertRef',html(id),id,'ref')).join(' ')
   const first=items.find(x=>x.id===result?.focus)||p.items[0]
   return `<div class="dbinfo"><strong>${html(p.name)}　${html(p.code)}</strong><i></i>${rule?btn('alertRules','提醒设置',p.code):'已休眠'}</div>
    <p>${html(time(p.created))} · UTC+8　/　${doc.ack?'确认于 '+html(time(doc.ack)):'待核验'}　/　${html(p.rule)}　/　${html(p.id)}</p>
    <h3>${html(p.question)}</h3>
    ${[first,...p.items.filter(x=>x!==first&&x.id!==first.id)].map(x=>`<p>${refs([x.id])}　${html(x.text)}</p>`).join('')}
    ${r?`<div class="signalReview"><small>✦ ${html(r.model)} · ${r.automatic?'授权自动核验':'手动核验'} · ${html(time(r.created))}　推断待本人核对</small>
      ${Object.entries(labels).map(([k,name])=>`<h4>${name}　${refs(result[k].refs)}</h4><p>${html(result[k].text)}</p>`).join('')}</div>`:''}
    <div class="signalActions">${rule&&!r?btn('alertPreview','✦ 预览 AI 核验',p.id,'primary'):''}
      ${btn('alertAck',doc.ack?'恢复待核验':'确认已看',p.id,'active')}${rule?btn('alertTask','建复查任务',p.id)+btn('alertStock','个股投研 ↗',p.code):''}</div>
    <h4>触发证据与核验材料　·　${html(doc.version.slice(0,12))}</h4>
    ${items.map(x=>proof(c,x)).join('')}`
 }
 async function open(c,id){
   const {v,btn,q}=c
   const token=v.alertView={}
   c.dialog('异动与核验',`<div class="signalDesk">正在核对本机证据…</div>`)
   const box=q('.signalDesk')
   const current=()=>c.active()&&v.alertView===token&&box.isConnected&&c.pop.open
   await poll(c)
   if(!current())return
   if(!v.inbox){box.textContent='暂时无法读取提醒。';return}
   const {items,auto}=v.inbox,leads=pending(v),mode=v.alertHistory
   const list=mode?items:leads
   id=id||list[0]?.id
   box.innerHTML=`<div class="signalList"><div class="dbinfo">${btn('alertList','待核验 '+leads.length,'',mode?'':'active')}${btn('alertList','最近 100 条','history',mode?'active':'')}</div>
     ${btn('alertRules','设置 '+c.s.code+' 提醒',c.s.code,'accent')}
     ${mode?`<div class="dbinfo"><input id="signalId" maxlength="16" placeholder="历史记录编号" aria-label="异动记录编号">${btn('alertFind','查找')}</div>`:''}
     ${auto?`<p>${html(auto.code)} 自动核验余 ${auto.remaining} 次 ${btn('alertOff','停止','','accent')}</p>`:''}
     ${list.map(x=>btn('alertDetail',`<small>${html(x.code)}　${html(time(x.created).slice(5,16))}</small><b>${html(x.name)}${x.reviewed?'　✦':''}${x.ack?'　✓':''}</b>${html(x.title)}`,x.id,'signalRow '+(id===x.id?'active':''))).join('')}</div>
     <div class="signalProof"><p>${id?'正在读取证据…':'当前没有待核验项。'}</p><p>本地检查跟踪池已同步的日线和披露。盯盘刷新时检查列表内有效报价。无需模型。自动核验需另行授权。</p></div>`
   if(!id)return
   const doc=await call(c,'Detail',{id})
   if(!current())return
   v.signal=doc
   q('.signalProof').innerHTML=detail(c,doc)
 }
 function settings(c,code){
   const {v,btn}=c,r=v.inbox.settings[code]
   if(!r)return
   const muted=r.mute>v.inbox.now
   const fields={price:'涨跌幅绝对值（%）',volume:'累计股数 / 前 20 日整日均量（倍）',gap:'相对收盘基准偏离（百分点）',cooldown:'同类冷却（分钟）'}
   c.dialog('提醒规则　·　'+html(code),`<div class="signalRules">
     ${Object.entries(fields).map(([k,label])=>`<label>${label}<input id="rule-${k}" type="number" required min="0" max="${k==='cooldown'?1440:100}" step="${k==='cooldown'?1:'any'}" value="${Number(r[k])}"></label>`).join('')}
     <label>重点披露、财务背离、除权与修订<input type="checkbox" id="rule-events" ${r.events?'checked':''}></label>
     <p>数值阈值为 0 时停用该条件。基准按两次收盘日期对齐，A 股对照沪深 300，港股对照恒生指数。资料缺失时跳过。日内连续越线仅提醒一次，静音期间暂停本股检查。修改规则会撤销本股自动核验授权。</p>
     ${muted?'静音至 '+html(time(r.mute)):''}<div class="dbinfo">${btn('alertSave','保存',code,'primary')}${btn('alertMute',muted?'取消静音':'静音 24 小时',code)}<i></i>${btn('alertCenter','返回')}</div></div>`)
   v.ruleEdit={rev:r.rev,muted}
 }
 async function action(c,a,k){
   const {v,btn,q}=c,doc=v.signal
   if(a==='alertFind'){
     const id=q('#signalId').value.trim()
     if(!/^[0-9a-f]{16}$/.test(id)){toast('请填写 16 位记录编号。');return}
     return open(c,id)
   }
   if(a==='alertList')v.alertHistory=!!k
   if(['alertList','alertCenter','alertDetail'].includes(a))return open(c,a==='alertDetail'?k:'')
   if(a==='alertRules')return settings(c,k)
   if(a==='alertRef'){
     const el=q('#proof-'+CSS.escape(k));el.open=true;el.scrollIntoView({block:'nearest'});return
   }
   if(a==='alertStock'){v.aiQueue=true;const next=c.focus(k);next.go('AI 投研');return}
   if(a==='alertTimeline'){
     const event=doc.packet.items.find(x=>x.id===k&&x.kind==='event')?.inputs[0]
     if(!event)return
     const next=c.focus(doc.packet.code)
     if(next.s.code!==doc.packet.code)return
     next.v.work.event={uid:event.uid,windowVersion:event.evidence.version}
     next.go('资讯');return
   }
   if(a==='alertPDF'){
     const item=doc.review.items.find(x=>x.id===k)
     return InvestFilings.open(c.focus(doc.packet.code),'pdfOpen',item.file,item.page,item)
   }
   if(a==='alertTask'){
     const p=doc.packet,r=doc.review?.result
     const trace=key=>r?r[key].text+'　['+r[key].refs.join('、')+']':''
     return c.focus(p.code).draft({question:r?.hypothesis.text||p.question,
       evidence:(doc.review?.items||p.items).map(x=>x.id+'　'+x.source+(x.page?' 第 '+x.page+' 页':'')+'　'+x.text).join('\n'),
       thesis:r?'假设　'+trace('hypothesis')+'\n反证　'+trace('counter'):'',failure:trace('test'),
       source:'异动记录 '+p.id+' · '+doc.version.slice(0,12)})
   }
   const scope=v.alertView,valid=()=>c.active()&&c.pop.open&&scope===v.alertView&&!v.cut&&v.live
   if(a==='alertCollect'){
     const event=doc.packet.items.find(x=>x.id===k).inputs[0]
     const code=doc.packet.code
     const result=await api('investFilingCollect',{uid:event.uid,code},c.zone)
     if(!valid())return
     if(result.title!==event.title||result.listingVersion!==(event.evidence.revision>1?event.evidence.version:undefined)){
       toast('披露版本已变，当前原件不能作为这条旧提醒的依据。');return
     }
     const stock=v.pool.find(s=>s.code===code)
     if(stock&&!stock.filings.some(x=>x.id===result.id))stock.filings.unshift(result)
     toast('已收录，预览核验时可查阅同版本选段。')
     return open(c,doc.packet.id)
   }else if(a==='alertSave'||a==='alertMute'){
     const body={code:k,rev:v.ruleEdit.rev}
     if(a==='alertMute')body.mute=!v.ruleEdit.muted
     else{
       for(const key of ['price','volume','gap','cooldown']){
         const input=q('#rule-'+key)
         if(!input.reportValidity())return
         body[key]=Number(input.value)
       }
       body.events=q('#rule-events').checked
     }
     await call(c,'Rules',body)
   }else if(a==='alertAck')await call(c,'Detail',{id:k,ack:!doc.ack})
   else if(a==='alertPreview'){
     const p=await call(c,'Preview',{id:k})
     if(!valid())return
     v.alertPreview={id:k,ticket:p.ticket,offer:p.offer}
     const runtime=p.runtime
     c.dialog('核对发送内容　·　'+html(doc.packet.code),`<div class="aiPrompt">
       <p>${html([runtime.provider,runtime.model,runtime.host].filter(Boolean).join(' · ')||runtime.error||'未配置')}　当前未发送</p>
       <pre>${html(p.instructions||'')}\n${html(p.prompt)}</pre>
       ${p.ticket?btn('alertSend','仅分析这条提醒',k,'primary'):''} ${btn('alertDetail','返回',k)}
       ${p.offer?`<p>另行授权后，工作台打开期间会将本股新出现的多项异常、重点披露或财务背离按上述格式发送到同一路由，可含财务摘要和一份已入库同版本 PDF 的节选。最长两小时，当天有效，至多尝试三次。只保留一只股票的授权，可在异动列表停止。不会代替你确认提醒。</p>${btn('alertOn','仅授权后续自动核验',k,'active')}`:''}</div>`)
     return
   }else if(a==='alertOff')await call(c,'Permit',{enabled:false})
   else if(a==='alertOn'||a==='alertSend'){
     const p=v.alertPreview
     if(!p||p.id!==k)return
     delete v.alertPreview
     if(a==='alertOn')await call(c,'Permit',{enabled:true,offer:p.offer})
     else{
       c.dialog('AI 正在核验','<p>关闭后仍会保存通过引用检查的结果。</p>')
       let result
       try{result=await call(c,'Generate',{id:k,ticket:p.ticket})}
       catch(e){
         if(valid())c.dialog('本次核验未保存',`<p>${html(e.message)}</p>${btn('alertDetail','返回证据',k,'active')}`)
         return
       }
       if(valid()&&result.empty)toast('证据不足，未生成新问题。')
     }
   }
   if(valid())return open(c,a==='alertSend'||a==='alertOn'?k:'')
 }
 return {pending,badge,focus,poll,action,detail}
})()
Invest.register('AI 投研',InvestAI)
