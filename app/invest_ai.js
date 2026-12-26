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
 return {view,bind,action,memo,queue}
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
   if(a==='alertStock'){const next=c.focus(k);next.go('AI 投研');return}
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
