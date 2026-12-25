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
   const score=x=>order(x)>=0?100-order(x):x.research.lead?50-x.research.lead.rank:x.research.priority
   const stocks=[...v.pool].sort((a,b)=>score(b)-score(a))
   return `<section class="radar"><header><strong>研究队列</strong><i></i>${v.db.daily.history[0]?.day===v.db.daily.day?btn('briefLatest','● 今日简报',v.db.daily.history[0].id,'accent'):btn('page','每日简报 ↗','简报','accent')}</header>
    <div class="queueHint">${list.length?'AI 议程 · '+list.length+' 个优先问题':stocks[0].research.lead?'今日简报 · 优先核验':'本地扫描 · 复查优先级'}<i></i>${btn('aiAgenda',v.reviewBusy==='agenda'?'分析中…':'✦ 全池研判','','active')}</div>
    <div class="scroll">${stocks.map(x=>{
      const r=x.research
      return btn('aiSelect',`${badge(x)}<div><b>${html(x.name)}</b><small>${x.code}</small><span>${order(x)>=0?'✦ '+(order(x)+1)+' · ':r.lead?'简报 '+r.lead.rank+' · ':''}${r.changed?'新证据 · ':''}${html(r.label)}</span></div>${c.spark(x.bars.slice(-30).map(b=>b.close),'accent')}`,x.code,'candidate '+(x===s?'selected':''))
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
    ${trend(c)}<div class="askline">${suggestion}</div>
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
     ${btn('aiFollow','继续追问　↗','','accent')} ${btn('aiDraft','转为复查任务','','accent')}</div>`
 }
 function assistant(c){
   const {r,form,previous,question}=current(c),{btn,v}=c
   const stale=previous&&JSON.stringify(r.items)!==JSON.stringify(previous.items)
   return `<aside class="assistant scroll"><header><strong class="accent">✦　AI 投研</strong><i></i><small>${S.available?'DSH 已配置':'DSH 未配置'}</small></header>
    <div class="compose"><div class="tabs">${c.tabs('aiTask',previous?tasks:tasks.slice(0,2),form.task)}</div>
    ${stale?'<p class="alert">本轮证据与所选历史版本不同。可用「跟踪假设」复核。</p>':''}
    <textarea id="aiQuestion" rows="4" maxlength="500" aria-label="研究问题">${html(question)}</textarea>
    <div class="dbinfo">${btn('aiPreview',v.reviewBusy?'分析中…':'预览并请求分析　↗','','primary')}<i></i>${btn('dsh','DSH 会话')}</div>
    <small>仅在确认后发送所列证据与问题。跟踪时附加所选历史判断。</small>
    <p class="alert" role="status">${html(form.error||'')}</p></div>
    <header><b>研判记录</b><i></i>${previous?`<select id="aiVersion" aria-label="历史版本">${r.history.map((x,i)=>`<option value="${html(x.id)}" ${x===previous?'selected':''}>${i===0?'最新 · ':''}${html(x.created.slice(5,16).replace('T',' '))}</option>`).join('')}</select>`:'<small>本机保存</small>'}</header>
    ${previous?response(c,previous):`<div class="guide"><h3>第一轮先查什么？</h3><p>从左侧选择标的，核对中间列的证据。可以修改问题，或切到「寻找反证」写下你的假设。</p><h4>收到分析后</h4><p>逐段打开证据编号，检查推断是否站得住。把值得继续验证的判断转为有复查日的任务。</p>${btn('tasks','查看投资任务 ↗','','accent')}</div>`}</aside>`
 }
 function view(c){
   if(!c.v.live)return `<main class="empty"><h2>AI 投研使用本机行情库</h2><p>模拟和临时 CSV 会话中可以使用右上角 DSH。进入行情库后可持续跟踪判断。</p>${c.btn('database','切换到行情库','','primary')}</main>`
   return `<main class="aiwork">${queue(c)}${evidence(c)}${assistant(c)}</main>`
 }
 function bind(c){
   if(!c.v.live)return
   const {form}=current(c)
   c.q('#aiQuestion').oninput=e=>{form.question=e.target.value}
   const select=c.q('#aiVersion')
   if(select)select.onchange=()=>{form.selected=select.value;c.render()}
   c.q('.candidate.selected')?.scrollIntoView({block:'nearest'})
 }
 function request(c){
   const {form,r,question,previous}=current(c)
   return {code:c.s.code,task:form.task,items:r.items,question:question.trim(),
     previous:form.task==='跟踪假设'?previous?.id:null}
 }
 async function preview(c){
   const {v,s,btn}=c
   if(v.reviewBusy)return
   const body=request(c)
   const p=await api('investReviewPreview',body,c.zone)
   if(!c.active()||v.code!==s.code||!v.live||v.page!=='AI 投研')return
   c.dialog('核对发送材料　·　'+s.code,`<div class="aiPrompt"><small>${html(p.runtime?.model||'DSH')}　·　未发送</small><p>以下内容会发送到当前 DSH 模型。引用编号可检查，模型推断仍需本人核验。</p>
    <pre>${html(p.prompt)}</pre>${p.ticket?btn('aiSend','确认发送并分析','','primary'):html(p.runtime?.error||'请先配置 DSH')} ${btn('close','返回修改')}</div>`)
   v.confirm={body,ticket:p.ticket}
 }
 async function send(c){
   const {v,s}=c,{form,r}=current(c),p=v.confirm
   if(!p||v.reviewBusy)return
   delete v.confirm;c.pop.close();v.reviewBusy=s.code;form.error='';c.render()
   try{
     const h=await api('investReviewGenerate',{...p.body,ticket:p.ticket},c.zone)
     if(h.empty){if(c.active())toast('证据不足，本轮没有形成新研判。');return}
     v.db.agenda=null
     r.history.unshift(h);r.changed=false;form.selected=h.id
     if(!v.pool.includes(s)&&v.live){
       const data=await api('investStore',{},c.zone)
       InvestData.install(c,data)
     }
     if(c.active())toast(s.name+' · 已保存本轮研判，请核对引用。')
   }catch(e){form.error=e.message;if(c.active())toast(e.message)}
   finally{v.reviewBusy='';if(c.active())c.render()}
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
   const {previous:h,r,question}=current(c)
   const items=h?.items||r.items
   const block=k=>h?h.result[k].text+' ['+h.result[k].refs.join('、')+']':''
   return {title:'AI 研判复查',snapshot:true,date:items[0].date,question:h?.question||question,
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
   if((c.v.progress||c.v.reading)&&['aiAgenda','aiPreview','aiPlan','aiSend'].includes(a)){
     toast('正在更新研究证据，请稍后再分析。');return true
   }
   const {form,previous,r}=current(c),{v}=c
   switch(a){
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
   case 'aiDraft':c.draft(memo(c));break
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
 return {view,bind,action,memo}
})()
Invest.register('AI 投研',InvestAI)
