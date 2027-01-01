'use strict'
// A local, read-only snapshot. Source links are checked again before navigation.
const FireflyBrief=(()=>{
 const tabs={today:'今日概览',changes:'近期变化'}
 const localSource=()=>!practice&&window.VoiceA?.sourceId()||''
 const dayOf=t=>t.at?.slice(0,10)||''
 const byDue=(a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||b.at.localeCompare(a.at)
 function shift(day,n){
   const d=new Date(day+'T12:00:00Z')
   d.setUTCDate(d.getUTCDate()+n)
   return d.toISOString().slice(0,10)
 }
 function snapshot(s){
   const today=s.today,yesterday=shift(today,-1),tasks=s.tasks.filter(t=>!t.blocked)
   const active=tasks.filter(progress).sort(byDue)
   const due=active.filter(t=>t.due&&t.due<=today)
   const recent=tasks.filter(t=>dayOf(t)>=yesterday&&dayOf(t)<=today).sort((a,b)=>b.at.localeCompare(a.at))
   return {s,today,yesterday,tasks,active,due,recent,reviews:FireflyMemory.dueCount(s)}
 }
 const button=(action,label,key='',attr='')=>`<button type="button" data-fb="${action}" data-key="${html(key)}" ${attr}>${label}</button>`
 const empty=label=>`<p class="fb-empty">${label}</p>`
 const heading=(label,hint='')=>`<h3>${label}<small>${hint}</small></h3>`
 const dueText=(t,day)=>!t.due?'未设日期':t.due===day?'今天到期':t.due<day?'已逾期 · '+t.due:t.due+' 到期'
 function row(t,detail,hint){
   return button('task',`<span><b>${html(t.title)}</b><small>${html(sc(t.scene))} · ${html(detail)}</small></span>
     <em>${html(hint)}</em>${icon('right',15)}`,t.id,'class="fb-row"')
 }
 function overview(x){
   const {today,recent,due,reviews}=x
   const late=due.filter(t=>t.due<today).length
   const metrics=[['逾期',late,'due'],['今天到期',due.length-late,'due'],['近期更新',recent.length,'changes'],['记忆待回看',reviews,'memory']]
   return `<div class="fb-metrics">${metrics.map(([label,n,k])=>button(k,`<strong>${n}</strong>${label}`,'',!n?'disabled':'')).join('')}</div>
     ${heading('到期与逾期','在办任务 · 按日期排列')}
     <div id="fbDue">${due.map(t=>row(t,t.next||t.state,dueText(t,today))).join('')||empty('今天没有到期或逾期的在办任务。')}</div>
     ${reviews?button('memory','有 '+reviews+' 条记忆到了回看时间　↗'):''}
     ${heading('近期更新',button('changes','全部变化　↗'))}
     ${updates(recent.slice(0,3))}`
 }
 function updates(rows){
   return rows.map(t=>row(t,t.state,t.at.slice(5,16).replace('T',' '))).join('')||empty('这段时间没有任务更新。')
 }
 function changes({recent,today,yesterday}){
   return [today,yesterday].map(day=>heading(day===today?'今天':'昨天',day)+updates(recent.filter(t=>dayOf(t)===day))).join('')
 }
 function banner(x){
   const {today,due,recent,yesterday}=x
   const day=new Date(today+'T12:00:00').toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})
   return `<header class="fb-hero">
   <svg viewBox="0 0 340 116" aria-hidden="true"><circle cx="224" cy="58" r="38" fill="var(--lh-warm)" opacity=".77"/>
     ${Array.from({length:17},(_,i)=>`<path d="M0 ${87+i*2} Q54 ${111-i*3} 140 ${67+i*3} T340 ${18+i*6}" stroke="currentColor" stroke-opacity="${.24+i*.035}" fill="none"/>`).join('')}
   </svg>
   <small>${day}　 / 　${practice?'练习区':'本机工作台'}</small>
   <h2>${due.length?'有 '+due.length+' 项任务需要留意':'今天没有到期压力'}</h2>
   <span>从 ${yesterday.slice(5)} 至今，${recent.length} 项任务有更新。按最近修改时间统计。</span></header>`
 }
 function mount(root,initial){
   const zone=practice,source=localSource(),dialog=$('hmodal')
   let tab=Object.hasOwn(tabs,initial)?initial:'today',x,working=false
   const valid=()=>root.isConnected&&dialog.open&&view==='home'&&!scene&&practice===zone&&localSource()===source
   const close=()=>dialog.close()
   function render(message=''){
     const content={today:overview,changes}
     root.innerHTML=banner(x)+`<nav>${Object.entries(tabs).map(([k,v])=>button('tab',v,k,'aria-pressed="'+(tab===k)+'"')).join('')}
       ${button('refresh',icon('refresh',15)+' 刷新')}</nav><div id="fbStatus" role="status">${html(message)}</div>`+content[tab](x)
   }
   async function load(message=''){
     const s=await api('state',{},zone)
     if(!valid()||s.practice!==zone)return
     x=snapshot(s)
     render(message)
   }
   async function perform(action,key){
     if(action==='refresh'||action==='local')return load()
     if(!x)return
     if(action==='tab'||action==='changes'){
       tab=action==='changes'?'changes':key
       render();root.parentElement.scrollTop=0
       return
     }
     if(action==='due')return $('fbDue').scrollIntoView({block:'nearest'})
     const fresh=await api('state',{},zone)
     if(!valid()||fresh.practice!==zone)return
     const original=x.tasks.find(t=>t.id===key)
     const task=fresh.tasks.find(t=>t.id===key&&!t.blocked)
     if(fresh.today!==x.today||action==='task'&&(!task||!original||task.rev!==original.rev)){
       x=snapshot(fresh);render('来源已变化，已刷新简报。请重新核对。');return
     }
     S=fresh;applySceneOrder()
     if(action==='task'){close();await doAction('open',key)}
     if(action==='memory'){close();FireflyMemory.open('',true)}
   }
   async function run(action,key){
     if(working||!valid())return
     working=true
     try{await perform(action,key)}
     catch(error){
       if(valid()){
         if(!x)root.innerHTML='<div id="fbStatus" role="alert"></div>'+button('refresh','重试')
         $('fbStatus').textContent=error.message
       }else if(!dialog.open)toast(error.message)
     }finally{working=false}
   }
   root.onclick=e=>{
     const b=e.target.closest('[data-fb]')
     if(b)run(b.dataset.fb,b.dataset.key)
   }
   if(source)root.innerHTML=empty('当前连接了正式工作台。简报只读取语音版本机库。')+button('local','打开语音版本机库')
   else{root.textContent='正在核对本机记录…';run('refresh')}
 }
 return {mount}
})()
