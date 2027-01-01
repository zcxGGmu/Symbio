'use strict'
// The Firefly view uses the same journal, scopes and approval actions as the workbench.
const FireflyMemory=(()=>{
 const groups=[
   ['全部','rules'],['长期目标','grow'],['在研问题','lab'],['个人偏好','sliders'],['过往判断','check']
 ]
 const category=m=>m.kind==='目标'?(m.scene==='review'&&m.scope==='knowledge'?2:1):m.kind==='偏好'?3:m.kind==='判断'?4:0
 const scope=m=>sc(m.scene)+(m.scene==='review'?' · '+Review.scopeName(m.scope):'')
 const state=m=>`<span class="fm-status" data-on="${m.active}">${html(m.effective)}</span>`
 const reason={
   '候选':'等待你批准。候选不会用于起草。',
   '来源待核':'原始依据发生了变化。请先核对来源，当前版本已暂停引用。',
   '自动暂停':'本版已收到两次或更多有误反馈。请检查依据并修订。',
   '已到期':'已过复查日。核对内容后，可修订日期并重新送审。',
   '停用':'已停止引用。历史版本和依据仍可查看。',
   '驳回':'未通过审阅。可修改后重新提交。'
 }
 function ribbon(){
   const waves=Array.from({length:29},(_,i)=>{
     const a=i*2.8
     return `<path d="M0 ${75+a*.26} C82 ${76-a},110 ${12+a},180 ${48+a*.4} S298 ${-12+a},380 ${86-a*.5} S483 ${128-a*1.7},560 ${34+a*.5}" opacity="${.15+.35*Math.sin(i*.1)}"/>`
   }).join('')
   return `<svg class="fm-waves" viewBox="0 0 560 122" fill="none" aria-hidden="true" stroke="currentColor" stroke-width=".85">${waves}</svg>`
 }
 // A device-local reminder is separate from approval for drafting. No memory text is persisted here.
 const prefix='symbio.firefly.revisit.v1.'
 const storageKey=(zone,m)=>prefix+(zone?'practice.':'local.')+m.id
 const periods={'仅一次':0,'每 7 天':7,'每 30 天':30}
 function schedule(m,zone){
   if(!m.active)return null
   try{
     const p=JSON.parse(localStorage.getItem(storageKey(zone,m)))
     if(p&&p.rev===m.rev&&p.at===m.at&&Object.hasOwn(periods,p.repeat)&&typeof p.next==='string'&&
       /^\d{4}-\d\d-\d\d$/.test(p.next)&&(!m.until||p.next<=m.until))return p
   }catch{}
   return null
 }
 // Use accepted work in the same scope. Matching words alone never change a memory.
 function signals(m,state){
   const tags=(m.tags||'').toLowerCase().split(/[\s，,、]+/).filter(t=>t.length>=2)
   const corrections=new Map(state.votes.filter(v=>v.memory===m.id&&v.version===m.rev&&v.result==='有误').map(v=>[v.task,v]))
   const rows=[]
   for(const t of state.tasks){
     if(t.blocked||t.scene!==m.scene||(t.scope||'')!==(m.scope||''))continue
     const vote=corrections.get(t.id)
     if(vote)rows.push({token:'v'+vote.id,task:t,why:'v'+vote.taskRev+' 反馈有误'})
     if(t.state!=='已验收')continue
     const cited=t.recall?.some(r=>r.id===m.id&&r.rev===m.rev)
     const same=m.basis?.kind==='knowledge'&&t.basis?.kind==='knowledge'&&m.basis.id===t.basis.id&&
       m.basis.version===t.basis.version&&(t.basis.epoch||1)===(m.basis.epoch||1)
     const tag=tags.find(k=>t.title.toLowerCase().includes(k))
     if(cited||same||tag)rows.push({token:'t'+t.id+'.'+(t.epoch||1),task:t,
       why:'已验收 · '+(cited?'引用本版':same?'同一材料':'标题含「'+tag+'」')})
   }
   return rows
 }
 function changes(m,p,state){
   if(!Array.isArray(p?.seen)||p.hold&&p.next>state.today)return []
   const seen=new Set(p.seen)
   return signals(m,state).filter(row=>!seen.has(row.token))
 }
 function due(m,p,state){
   return !!p&&(p.next<=state.today||changes(m,p,state).length>0)
 }
 function dueCount(state){
   return state.memories.filter(m=>due(m,schedule(m,state.practice),state)).length
 }
 function reminder(m,p){
   const updates=changes(m,p,S)
   const ready=due(m,p,S)
   const changeLink=({why,task})=>`<button data-signal="${task.id}"><span>${html(why)}</span>${html(task.title)} ↗</button>`
   const prompt=['这条记忆现在还适用吗？','目标有了什么进展？下一步可以做什么？','有没有新证据改变了你的想法？','最近有过例外吗？这条偏好还适用吗？','当时的判断经得起哪些反例？'][category(m)]
   const next=p?`${updates.length&&p.next>S.today?'提前回看 · 原定':ready?'待回看':'下次回看'} · ${p.next}　${p.repeat}`:'仅在本机首页提醒'
   return `<div class="fm-reminder"><span>${icon('bell',16)}${next}</span>
     <button data-review="set">${p?'调整':'安排回看'}</button>
     ${p?'<button data-review="off">取消安排</button>':''}
     ${updates.length?`<div class="fm-events"><strong>有 ${updates.length} 条新进展</strong>
       ${updates.slice(0,3).map(changeLink).join('')}
       ${updates.length>3?`<details><summary>其余 ${updates.length-3} 条</summary>${updates.slice(3).map(changeLink).join('')}</details>`:''}</div>`:''}
     ${ready?`<p>${prompt}</p><button data-review="done">已回看</button>${!m.until||m.until>S.today?'<button data-review="later">明天再看</button>':''}`:''}
     <small role="status"></small></div>`
 }
 function open(selected='',scheduled=false,filterScene=selected&&$('fmScene')?.value||''){
   // Filtering personal memory must not navigate into a workspace widget.
   if(selected&&getMemory(selected)?.scene!==filterScene)filterScene=''
   const ms=S.memories.filter(m=>!filterScene||m.scene===filterScene),zone=practice
   let group=0,key=selected,shown,plan
   const plans=new Map(ms.map(m=>[m.id,schedule(m,zone)]).filter(([,p])=>p))
   const pool=scheduled?ms.filter(m=>plans.has(m.id)):ms
   const ready=new Set(ms.filter(m=>due(m,plans.get(m.id),S)).map(m=>m.id))
   setMain(`<section id="fmDesk">
     <header>${ribbon()}<div><small>${icon('shield',15)}${zone?'隔离练习区':'本机正式库'}　/　个人空间</small>
       <h1>长期记忆</h1><p>${ms.filter(m=>m.active).length} 条生效　·　${ms.filter(m=>m.effective==='候选').length} 条待批准</p></div>
       <div class="fm-actions"><button id="fmSchedule" aria-pressed="${scheduled}">${icon('bell',16)}回看安排 · ${plans.size}</button><button data-fm-new>${icon('plus',16)}记录记忆</button></div>
     </header>
     <div class="fm-groups">${groups.map(([label,symbol],i)=>`<button data-group="${i}" aria-pressed="${!i}">${icon(symbol)}${label}<b>${i?pool.filter(m=>category(m)===i).length:pool.length}</b></button>`).join('')}</div>
     <div class="fm-filter"><input id="find" type="search" placeholder="搜索主题、内容、匹配词或来源" aria-label="搜索记忆">
       <select id="fmScene" aria-label="场景">${['',...Object.keys(S.scenes)].map(s=>`<option value="${s}" ${s===filterScene?'selected':''}>${html(sc(s))}</option>`).join('')}</select>
       <select id="kindsel" aria-label="类别">${options(['全部类别',...S.kinds])}</select>
       <select id="eff" aria-label="状态">${options(['全部状态','候选','有效','自动暂停','已到期','来源待核','停用','驳回'])}</select>
     </div>
     <div class="fm-panes"><div id="memlist" aria-label="记忆列表"></div>
       <section id="fmDetail" aria-label="记忆详情"></section></div>
   </section>`,'rules')
   const root=$('fmDesk'),list=$('memlist'),detail=$('fmDetail')
   function render(){
     const query=val('find').toLowerCase(),kind=val('kindsel'),status=val('eff')
     const rows=pool.filter(m=>(!group||category(m)===group)&&(kind==='全部类别'||kind===m.kind)&&
       (status==='全部状态'||status===m.effective)&&
       [m.topic,m.rule,m.except,m.tags,m.evidence,m.basis?.title,m.origin].join(' ').toLowerCase().includes(query))
     if(scheduled)rows.sort((a,b)=>Number(ready.has(b.id))-Number(ready.has(a.id))||plans.get(a.id).next.localeCompare(plans.get(b.id).next))
     list.innerHTML=rows.map(m=>`<button data-mem="${m.id}">
       <span>${html(scope(m))}${state(m)}</span><strong>${html(m.topic)}</strong>
       <small>${scheduled?(ready.has(m.id)?'待回看':'下次 · '+plans.get(m.id).next):html(m.rule)}</small></button>`).join('')||
       `<div class="fm-empty">${icon('rules',30)}<p>${ms.length?'没有匹配的记忆':'还没有记忆'}</p>${ms.length?'<button data-clear>清除筛选</button>':''}</div>`
     focus(rows.find(m=>m.id===key)||rows[0])
     const current=list.querySelector('[aria-current=true]')
     if(current)list.scrollTop+=current.getBoundingClientRect().top-list.getBoundingClientRect().top
   }
   function focus(m){
     shown=m;plan=plans.get(m?.id)
     key=m?.id
     for(const b of list.querySelectorAll('[data-mem]'))b.setAttribute('aria-current',String(b.dataset.mem===key))
     detail.scrollTop=0
     if(!m){
       if(scheduled){
         detail.innerHTML=`<div class="fm-empty">${icon('bell',32)}<h2>当前筛选下没有回看安排</h2>
           <p>选一条生效的记忆，点「安排回看」设置日期。</p><button data-clear>查看记忆</button></div>`
         return
       }
       detail.innerHTML=`<div class="fm-empty">${icon('grow',38)}<h2>想让流萤记住什么？</h2>
         <p>从一个长期目标或一条个人偏好开始。<br>写下依据和例外，批准后才会用于对应场景。</p><button data-fm-new>记录一条记忆</button></div>`
       return
     }
     const track=m.counts
     detail.innerHTML=`<div class="fm-label">${icon(groups[category(m)][1])}${html(category(m)===2?'在研问题':m.kind)}
       <span>v${m.rev}　·　${html(m.at.slice(0,10))}</span>${state(m)}</div>
       <h2>${html(m.topic)}</h2><p class="fm-rule">${html(m.rule)}</p>
       ${m.active?reminder(m,plan):''}
       <dl><dt>适用范围</dt><dd>${html(scope(m))}　·　${m.pin?'常驻优先':'按内容匹配'}</dd>
       <dt>例外与边界</dt><dd>${html(m.except)}</dd>
       <dt>依据</dt><dd><span>${html(m.evidence||m.origin||'任务提炼')}</span>
        ${m.basis?`<small>${html(m.basis.title)} · v${m.basis.rev}</small>`:''}
        ${m.sources.map(p=>`<small>${html(getTask(p.id)?.title||p.id)} · v${p.rev}</small>`).join('')}</dd>
       ${m.tags?`<dt>匹配词</dt><dd>${html(m.tags)}</dd>`:''}
       <dt>有效期</dt><dd>${m.until?'至 '+html(m.until):'长期'}</dd>
       <dt>本版反馈</dt><dd>有用 ${track.有用||0}　无关 ${track.无关||0}　有误 ${track.有误||0}</dd></dl>
       <p class="fm-hint">${m.active?'可在适用范围内匹配起草。修订会暂停旧版，新版需要重新批准。':reason[m.effective]||''}</p>
       <div class="fm-actions">
       ${m.effective==='候选'?button('approve','批准',m.id,'primary'):''}
       ${m.status==='候选'?button('reject','驳回',m.id):''}
       ${m.basis?button('sourceView','查看当前原文',m.id):''}
       ${button('history','依据与版本',m.id)+button('revise','修订',m.id)}
       ${m.status==='有效'?button('retire','停用',m.id,'danger'):''}</div>`
   }
   async function change(b){
     const m=shown,previous=plan,action=b.dataset.review
     const store=async(next,repeat,form,watch=Array.isArray(previous?.seen))=>{
       const fresh=await api('state',{},zone)
       if(!root.isConnected||shown!==m||zone!==practice||fresh.practice!==zone||!b.isConnected||
         (form&&(!form.isConnected||!$('pop').open)))return
       const current=fresh.memories.find(r=>r.id===m.id)
       if(!current?.active||m.rev!==current.rev||m.at!==current.at||fresh.today!==S.today||
         JSON.stringify(schedule(m,zone)||undefined)!==JSON.stringify(previous))
         throw Error('记忆、日期或回看安排已变化，请重新打开长期记忆。')
       if(b.dataset.signal){
         const row=changes(current,previous,fresh).find(r=>r.task.id===b.dataset.signal)
         if(!row||row.task.rev!==getTask(row.task.id)?.rev)throw Error('相关任务有变化，请刷新后再查看。')
         S=fresh;applySceneOrder()
         return doAction('open',row.task.id)
       }
       if(next&&(next<fresh.today||m.until&&next>m.until))throw Error('请选择今天起、记忆有效期内的日期。')
       const entry={rev:m.rev,at:m.at,next,repeat}
       if(next&&watch){
         if(action==='later')Object.assign(entry,{seen:previous.seen,hold:true})
         else{
           const seen=signals(m,S).map(r=>r.token).sort()
           if(seen.join()!==signals(current,fresh).map(r=>r.token).sort().join())
             throw Error('刚有新进展，请重新打开记忆后再确认。')
           entry.seen=seen
         }
       }
       try{
         const name=storageKey(zone,m)
         if(next)localStorage.setItem(name,JSON.stringify(entry))
         else localStorage.removeItem(name)
       }catch{throw Error('本机无法保存回看安排，请检查存储设置。')}
       S=fresh;applySceneOrder()
       open(scheduled&&action==='done'?'':m.id,scheduled,filterScene)
       toast(next?'下次回看 · '+next:action==='done'?'已完成回看，记忆内容保持不变。':'已取消回看安排。')
     }
     if(action==='set'){
       modal(`<div class="stack" id="fmConsent"><h2>安排回看</h2>
         <strong>${html(m.topic)} · v${m.rev}</strong>
         <p>到期后在流萤首页显示待回看数量。只有打开回看安排才显示内容，不会朗读或发送给模型。</p>
         ${field('fmDate','回看日期',previous?.next>=S.today?previous.next:S.today,0,'','date')}
         ${select('fmRepeat','完成后再提醒',Object.keys(periods),previous?.repeat||'仅一次')}
         <div class="checks"><label><input type="checkbox" id="fmWatch" ${Array.isArray(previous?.seen)?'checked':''}>相关任务有新进展时提前回看</label></div>
         <small>确认后，留意同一范围内对本版的「有误」反馈，以及新验收的任务。任务需引用本版、来自同一知识材料，或标题含至少两字的匹配词。只在本机比对。</small>
         <small>仅在这台设备的当前资料区生效。修订、停用、到期或依据失效时暂停。回看不会自动续期。${m.until?'有效至 '+html(m.until):''}</small></div>`,'确认安排',async()=>{
           if(!val('fmDate'))throw Error('请选择回看日期。')
           await store(val('fmDate'),val('fmRepeat'),$('fmConsent'),$('fmWatch').checked)
         })
       $('fmDate').min=S.today
       if(m.until)$('fmDate').max=m.until
       return
     }
     b.disabled=true
     try{
       if(b.dataset.signal)return await store()
       const days=action==='later'?1:action==='done'?periods[previous.repeat]:0
       const next=days?plusDays(days):''
       await store(m.until&&next>m.until?'':next,previous.repeat)
     }catch(error){
       if(b.isConnected)b.closest('.fm-reminder').querySelector('small').textContent=error.message
     }finally{b.disabled=false}
   }
   root.onclick=e=>{
     const b=e.target.closest('button')
     if(!b||zone!==practice)return
     if(b.dataset.review||b.dataset.signal)return change(b)
     if(b.id==='fmSchedule')return open('',!scheduled,filterScene)
     if(b.hasAttribute('data-fm-new')){
       const research=group===2
       memoryForm({kind:['经验','目标','目标','偏好','判断'][group],scene:research?'review':filterScene||'review',scope:research?'knowledge':''})
       if(research)$('mtopic').placeholder='在研问题将作为「个人复盘 · 知识收集」的目标保存'
     }
     if(b.dataset.mem)focus(ms.find(m=>m.id===b.dataset.mem))
     if(b.hasAttribute('data-clear')||b.hasAttribute('data-group')){
       if(b.hasAttribute('data-clear'))return open()
       group=Number(b.dataset.group||0)
       for(const tab of root.querySelectorAll('[data-group]'))tab.setAttribute('aria-pressed',String(Number(tab.dataset.group)===group))
       $('kindsel').selectedIndex=0
       render()
     }
   }
   $('find').oninput=render
   $('eff').onchange=$('kindsel').onchange=render
   $('fmScene').onchange=()=>open('',scheduled,$('fmScene').value)
   render()
 }
 globalThis.addEventListener?.('symbio-interface',()=>{
   if(typeof view!=='undefined'&&view==='rules'&&!scene&&!!$('fmDesk')!==document.documentElement.hasAttribute('data-helix'))rules()
 })
 return {open,dueCount,prefix}
})()
