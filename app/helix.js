'use strict'
// Local desktop search. No query, snippets or reading targets are written to history.
const HelixDesk=(()=>{
const active=()=>document.documentElement.hasAttribute('data-helix')
const scope=()=>practice?'练习区':window.VoiceA?.sourceId()?'仅语音版本机库':'本机正式库'
function search({show,I,recent,recentTask,scenes,destinations,tools}){
 const filters=['全部','场景','任务','书籍','笔记','知识库','记忆','操作']
 const zone=practice
 show('全局搜索','search','<div id="ffFind">'+
   '<div class="ff-query">'+I('search')+'<input type="search" id="hquery" autofocus maxlength="160" autocomplete="off" spellcheck="false" '+
   'aria-label="搜索本机工作台" role="combobox" aria-controls="hresults" aria-expanded="true" aria-autocomplete="list" placeholder="搜索任务、书籍、笔记、资料或操作">'+
   '<span>'+scope()+'</span><button data-home="close" aria-label="关闭搜索">Esc</button></div>'+
   '<div class="ff-filters" role="group" aria-label="搜索类型">'+filters.map((n,i)=>'<button data-filter="'+i+'">'+n+'</button>').join('')+'</div>'+
   '<div id="hresults" role="listbox" aria-label="搜索结果"></div>'+
   '<div class="ff-hints"><span role="status"></span><span>↑ ↓  选择　 ↵  打开</span></div></div>')
 const root=$('ffFind'),modal=$('hmodal'),input=$('hquery'),list=$('hresults'),status=root.querySelector('[role=status]')
 // Keep the selection when the shell cannot accept navigation.
 list.onclick=e=>{
   if(!e.target.closest('[data-act]')||!busy&&!pending)return
   e.stopPropagation()
   status.textContent='工作台正在处理其他操作，请稍后重试。'
   input.focus()
 }
 let filter=0,seq=0,timer,rows=[],selected=0
 const current=id=>seq===id&&input.isConnected&&modal.open&&practice===zone&&active()
 const choose=(i,scroll=false)=>{
   if(!rows.length){input.removeAttribute('aria-activedescendant');return}
   list.children[selected]?.setAttribute('aria-selected','false')
   selected=(i+rows.length)%rows.length
   const el=list.children[selected]
   el.setAttribute('aria-selected','true')
   input.setAttribute('aria-activedescendant',el.id)
   if(scroll)el.scrollIntoView({block:'nearest'})
 }
 function paint(all,loading,failed,more){
   const old=rows[selected],top=list.scrollTop
   const matches=filter?all.filter(r=>r.type===filters[filter]):all
   rows=matches.slice(0,100)
   const highlight=value=>{
     const text=String(value||''),q=input.value.trim()
     const i=q?text.toLowerCase().indexOf(q.toLowerCase()):-1
     if(i<0)return html(text)
     return html(text.slice(0,i))+'<mark>'+html(text.slice(i,i+q.length))+'</mark>'+html(text.slice(i+q.length))
   }
   list.innerHTML=rows.map((r,i)=>'<button role="option" aria-selected="false" tabindex="-1" id="ffOpt'+i+
     '" data-act="'+r.action+'" data-key="'+html(r.key)+'"><i>'+I(r.icon)+'</i><span><b>'+highlight(r.title)+
     '</b><small>'+highlight(r.detail)+'</small></span><em>'+r.type+'</em>'+I('ne')+'</button>').join('')||
     '<div class="ff-nohit">'+I('search')+(loading?'正在查找本机资料':failed.length?'部分资料读取失败，请重试':'没有匹配结果，换个关键词或类型试试')+'</div>'
   const index=old?rows.findIndex(r=>r.action===old.action&&r.key===old.key):-1
   choose(Math.max(0,index));list.scrollTop=top
   status.textContent=[loading?'正在查找…':rows.length+' 项'+(more||matches.length>100?' · 请缩小范围':''),
     filter===4&&!input.value.trim()?'输入关键词可查读书想法':'',
     failed.length?failed.join('、')+' 部分不可用':''].filter(Boolean).join('　')
 }
 function refresh(){
   const id=++seq,q=input.value.trim(),terms=q.toLowerCase().split(/\s+/)
   clearTimeout(timer);list.scrollTop=0;rows=[];selected=0
   root.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.filter)===filter))
   const wants=t=>!filter||filters[filter]===t
   const hit=(...parts)=>terms.every(term=>parts.some(p=>String(p||'').toLowerCase().includes(term)))
   const local=[],failed=[]
   const add=(type,icon,title,detail,action,key='')=>local.push({type,icon,title,detail,action,key})
   const task=t=>add('任务','tasks',t.title,[sc(t.scene),t.blocked||t.state,t.step,t.due&&t.due+' 复查'].filter(Boolean).join(' · '),'open',t.id)
   const sceneRow=k=>add('场景',scenes[k][0],k==='home'?'工作台':sc(k),destinations[k]||'返回首页',k==='home'?'home':'workspace',k)
   if(!q&&!filter)for(const k of recent().slice(0,3)){
     const t=recentTask(k)
     if(t)task(t)
     else sceneRow(k)
   }
   if(q||filter===1)for(const k of ['home',...Object.keys(S.scenes)]){
     if(hit(k,k==='home'?'工作台':sc(k),destinations[k]))sceneRow(k)
   }
   if(q||filter===2)for(const t of S.tasks){
     if(hit(sc(t.scene),t.title,...t.fields,t.text,t.next,t.proof,t.step,t.source,t.state))task(t)
   }
   if(q||filter===6)for(const m of S.memories){
     if(hit(m.topic,m.rule,m.tags,m.evidence,m.except))add('记忆','layers',m.topic,sc(m.scene)+' · '+m.effective,'history',m.id)
   }
   for(const [name,icon,sub,action] of [['新建任务','plus','选择工作场景','new'],['记录记忆','pen','添加长期偏好','addmem']]){
     if(hit(name,sub))add('操作',icon,name,sub,action)
   }
   if(hit('待处理中心','逾期','待验收','今日复查'))add('操作','inbox','待处理中心','复查任务与查看待办','attention')
   for(const [key,[name,icon]] of Object.entries(tools)){
     if(hit(name,key==='mail'?'协作箱':''))add('操作',icon,name,'个人空间',key==='due'?'allDue':key==='help'?'help':'global',key)
   }
   const sources=[]
   function load(type,name,op,body,render){
     if(!wants(type)||!q&&!filter)return
     sources.push(async()=>{
       try{
         const data=await api(op,body,zone)
         if(!current(id))return []
         if(data.unreadable||data.bad)failed.push(name)
         return render(data)
       }catch{failed.push(name);return []}
     })
   }
   let more=false
   const target=({book,version,editionRev,chapter,id,rev})=>JSON.stringify({book,version,editionRev,chapter,id,rev})
   load('书籍','书架','bookLibrary',{scene:'read'},d=>d.items.filter(b=>!b.archived&&hit(b.title,b.author,b.translator,b.edition)).map(b=>({
     type:'书籍',icon:'readbook',title:b.title,detail:[b.author,b.edition,d.positions[b.version]?'继续阅读':'打开书籍'].filter(Boolean).join(' · '),
     action:'findBook',key:target({...b,editionRev:b.rev})})))
   load('笔记','复盘笔记','reviewList',{scene:'review'},d=>d.notes.filter(n=>hit(n.title,n.body,Review.scopeName(n.topic))).map(n=>({
     type:'笔记',icon:'note',title:n.title||'未命名笔记',detail:'复盘 · '+Review.scopeName(n.topic)+' · '+n.date,action:'reviewNote',key:n.id})))
   if(q)load('笔记','读书想法','bookThoughts',{scene:'read',q},d=>{
     more=d.more
     return d.items.map(m=>({type:'笔记',icon:'pen',title:m.snippet,detail:'读书想法 · '+m.title+' · '+m.edition,action:'findBook',key:target(m)}))
   })
   load('知识库','知识库','knowledgeList',{scene:'review',q},d=>d.rows.map(r=>({
     type:'知识库',icon:'layers',title:r.title,detail:r.snippet||r.subject||'知识收集 · v'+r.version,action:'findKnowledge',key:r.id})))
   paint(local,sources.length,[],false)
   if(sources.length)timer=setTimeout(async()=>{
     if(!current(id))return
     const parts=await Promise.all(sources.map(fn=>fn()))
     if(current(id))paint([...local,...parts.flat()],false,failed,more)
   },160)
 }
 input.oninput=e=>{if(!e.isComposing)refresh()}
 input.oncompositionend=refresh
 input.onkeydown=e=>{
   if(e.isComposing||e.keyCode===229||!['ArrowDown','ArrowUp','Enter'].includes(e.key))return
   e.preventDefault();e.stopPropagation()
   if(e.key==='Enter')list.children[selected]?.click()
   else choose(selected+(e.key==='ArrowDown'?1:-1),true)
 }
 root.querySelector('.ff-filters').onclick=e=>{
   const b=e.target.closest('[data-filter]')
   if(b){filter=Number(b.dataset.filter);refresh();input.focus()}
 }
 list.onpointermove=e=>{
   const item=e.target.closest('[role=option]')
   if(item&&item!==list.children[selected])choose(Array.prototype.indexOf.call(list.children,item))
 }
 modal.addEventListener('close',()=>{clearTimeout(timer);seq++},{once:true})
 refresh();input.focus()
}
function dueTasks(state){
 const rows=state.tasks.filter(t=>progress(t)&&(t.state==='待验收'||t.due&&t.due<=state.today))
 const group=[()=>true,t=>t.due&&t.due<state.today,t=>t.due===state.today,t=>t.state==='待验收']
 rows.sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
 return group.map(fn=>rows.filter(fn))
}
function attentionLabel(){
 if(!practice&&window.VoiceA?.sourceId())return ''
 const [all,late,today,check]=dueTasks(S)
 const memories=active()?FireflyMemory.dueCount(S):0
 return '<span class="ff-due">'+(all.length?'任务 '+all.length+' 项':'暂无到期或待验收任务')+
   (late.length?'　<b>逾期 '+late.length+'</b>':'')+(today.length?'　今日复查 '+today.length:'')+
   (check.length?'　待验收 '+check.length:'')+(memories?'　<b>记忆回看 '+memories+'</b>':'')+'</span>'
}
function queuePanel(){
 return '<section id="ffDue" aria-label="待办任务"><div role="status">正在核对本机任务…</div></section>'
}
// Own a snapshot for each dialog. A stale target can never open the wrong revision.
function mountQueue(dialog,leave=()=>true){
 const root=$('ffDue'),zone=practice
 if(!root)return
 const labels=['全部','已逾期','今日复查','待验收']
 let groups,today,memories,filter=0,request=0
 const valid=n=>n===request&&practice===zone&&dialog.open&&root.isConnected&&view==='home'&&!scene
 function draw(message=''){
   const rows=groups[filter]
   const full=!!root.closest('#commitments')
   root.innerHTML=(memories?'<button id="ffRevisit">记忆回看 · '+memories+' 条　查看安排 ↗</button>':'')+
     '<button id="frInbox">长期项目　·　查看待决策和推进进度 ↗</button>'+
     '<div class="ff-due-title"><strong>需要处理的任务</strong>'+
     (full?'':'<small>'+scope()+'</small><button data-due-refresh>刷新任务</button>')+'</div><div class="ff-due-tabs">'+
     labels.map((label,i)=>'<button data-due-filter="'+i+'" aria-pressed="'+(filter===i)+'">'+label+
       '<b>'+groups[i].length+'</b></button>').join('')+'</div>'+
     '<div class="ff-due-list">'+(rows.length?rows.map((t,i)=>{
       const due=t.due&&t.due<today?'已逾期':t.due===today?'今日复查':''
       return '<button data-due-row="'+i+'"><span><b>'+html(t.title)+'</b><small>'+html(sc(t.scene)+' · '+t.step)+
         '</small></span><span><em class="'+(due==='已逾期'?'ff-late':'')+'">'+
         html([due,t.state==='待验收'?'待验收':''].filter(Boolean).join(' · '))+'</em><small>'+
         html(t.due||'未设复查日')+'</small></span><i aria-hidden="true">↗</i></button>'
     }).join(''):'<p>当前没有'+(filter?labels[filter]:'需要处理的')+'任务。</p>')+
     '</div><div role="status">'+html(message)+'</div>'
 }
 async function refresh(target){
   const n=++request
   try{
     const state=await api('state',{},zone)
     if(!valid(n)||state.practice!==zone)return
     groups=dueTasks(state);today=state.today;memories=FireflyMemory.dueCount(state)
     if(!target)return draw()
     if(target==='revisit'){
       if(!memories)return draw('回看安排已更新，当前没有到期记忆。')
       if(!leave())return
       S=state;applySceneOrder()
       return FireflyMemory.open('',true)
     }
     if(!groups[0].some(t=>t.id===target.id&&t.scene===target.scene&&t.rev===target.rev)){
       draw('这项任务已有变化，已刷新列表，请重新选择。')
       return
     }
     if(!leave())return
     S=state;applySceneOrder()
     Hub.openRecord(dialog,target)
   }catch(e){
     if(valid(n))root.innerHTML='<div role="alert">'+html(e.message)+'</div><button data-due-refresh>重新核对</button>'
   }
 }
 root.onclick=e=>{
   const b=e.target.closest('button')
   if(!b||!valid(request))return
   if(b.id==='frInbox'){
     if(!leave())return
     const source=window.VoiceA?.sourceId()
     dialog.addEventListener('close',()=>{
       if(zone===practice&&source===window.VoiceA?.sourceId())Home.openTeam('','','inbox')
     },{once:true})
     dialog.close()
   }else if(b.hasAttribute('data-due-filter')){
     request++;filter=Number(b.dataset.dueFilter);draw()
     root.querySelector('[aria-pressed=true]').focus({preventScroll:true})
   }else if(b.id==='ffRevisit')refresh('revisit')
   else refresh(b.hasAttribute('data-due-row')?groups[filter][Number(b.dataset.dueRow)]:null)
 }
 refresh()
}
// Refresh local summaries without rebuilding the voice stage or losing a draft.
let unwatch
function watchDashboard(root,render){
 unwatch?.()
 if(!root)return
 const zone=practice,controller=new AbortController(),{signal}=controller
 let timer,seq=0
 const current=()=>!signal.aborted&&root.isConnected&&active()&&view==='home'&&!scene&&practice===zone&&
   (zone||!window.VoiceA?.sourceId())
 const quiet=()=>current()&&!document.hidden&&!busy&&!pending&&!backingUp&&!dirty&&!Chat.running()&&
   !document.querySelector('dialog[open]')&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]')&&
   !$('vaText')?.value&&(!$('vaDesk')||$('vaDesk').dataset.phase==='idle')
 const badge=FireflyBrief.watch(root,signal,quiet,current)
 function queue(wait){
   clearTimeout(timer)
   if(current()&&!document.hidden)timer=setTimeout(check,wait)
 }
 const version=state=>JSON.stringify([state.today,FireflyMemory.dueCount(state),state.patterns.length,state.votes.length,state.tasks.map(t=>[t.id,t.rev,t.blocked]),
   state.memories.map(m=>[m.id,m.rev,m.effective]),state.letters.map(h=>[h.id,h.rev,h.effective])])
 // Some dialogs call sync() without rebuilding the underlying dashboard.
 let displayed=version(S)
 async function check(){
   if(!quiet())return queue(15000)
   const before=S,id=++seq
   try{
     const fresh=await api('state',{},zone)
     if(id!==seq||S!==before||fresh.practice!==zone||!quiet())return
     const next=version(fresh)
     if(next!==displayed||next!==version(S)){
       for(const k of ['today','tasks','memories','patterns','letters','votes'])S[k]=fresh[k]
       render()
       displayed=next
     }
     badge?.()
   }catch{/* Leave the last verified dashboard intact and retry on the next wake. */}
   finally{if(id===seq)queue(60000)}
 }
 function wake(){seq++;queue(180)}
 window.addEventListener('storage',e=>{if(e.key===null||e.key.startsWith(FireflyMemory.prefix))wake()},{signal})
 for(const event of ['focus','pageshow','symbio-interface'])window.addEventListener(event,wake,{signal})
 for(const event of ['visibilitychange','close'])document.addEventListener(event,wake,{signal,capture:true})
 document.addEventListener('focusout',e=>{
   if(e.target.matches('input,textarea,select,[contenteditable=true]'))wake()
 },{signal})
 const phase=new MutationObserver(changes=>{
   if($('vaDesk')?.dataset.phase==='idle'&&changes.some(c=>c.oldValue!=='idle'))wake()
 })
 if($('vaDesk'))phase.observe($('vaDesk'),{attributes:true,attributeFilter:['data-phase'],attributeOldValue:true})
 unwatch=()=>{controller.abort();phase.disconnect();clearTimeout(timer)}
 queue(60000)
}
return {search,attentionLabel,queuePanel,mountQueue,watchDashboard}
})()
