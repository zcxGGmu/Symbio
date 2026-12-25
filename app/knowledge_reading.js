'use strict'
// Keep DOM selections out of drafts, preferences and the URL. Only the native user turn
// can consume a position. Collapsing WebKit's range on iframe focus is not a deselection.
const KnowledgeReading=(()=>{
 let stamp=0
 function selected(body,file,selection){
   if(!selection?.rangeCount||selection.isCollapsed)return null
   const range=selection.getRangeAt(0)
   if(!body.contains(range.startContainer)||!body.contains(range.endContainer))return null
   const fragment=range.cloneContents()
   const controls=fragment.querySelectorAll('button,input,textarea,select,[contenteditable]')
   for(const el of controls)el.remove()
   const start=range.startContainer.nodeType===1?range.startContainer:range.startContainer.parentElement
   if(start.closest('button,input,textarea,select,[contenteditable]'))return null
   const code=start.closest('pre code')
   const exact=code&&code.contains(range.endContainer)
   const raw=exact?range.toString():controls.length?fragment.textContent:selection.toString()
   const text=raw.trim()
   if(!text)return null
   const chars=Array.from(text.slice(0,12002)),quote=chars.slice(0,6000).join('')
   const result={quote,truncated:chars.length>6000,label:chars.length>6000?'仅前 6000 字':chars.length+' 字'}
   const unit=start.closest('section[id^="kdUnit"]')
   if(unit&&unit.contains(range.endContainer))result.unit=Number(unit.id.slice(6))
   if(exact&&file?.text){
     const before=document.createRange()
     before.selectNodeContents(code);before.setEnd(range.startContainer,range.startOffset)
     const prefix=before.toString()+raw.slice(0,raw.length-raw.trimStart().length)
     const whole=code.textContent===file.text
     const pos=whole?prefix.length:file.text.indexOf(quote)
     if(pos>=0&&file.text.startsWith(quote,pos)&&(whole||file.text.indexOf(quote,pos+1)<0)){
       const head=file.text.slice(0,pos),first=head.split('\n').length,last=first+quote.split('\n').length-1
       result.offset=Array.from(head).length
       result.label='第 '+first+(last===first?'':'–'+last)+' 行'+(chars.length>6000?' · 仅前 6000 字':'')
     }
   }
   return result
 }
 function connect(x,{active,call}){
   const pref='symbio.reading.paused.'+x.zone
   let paused=false,body,file,section,identity,session,last='',sent=0,pending=0,dragging=false,retry=false
   try{paused=localStorage.getItem(pref)==='1'}catch{}
   $('nativeBox').insertAdjacentHTML('beforebegin',
     '<div id="kdReading" hidden><span id="kdScope"></span><strong id="kdFilename"></strong>'+
     '<button id="kdClear" aria-label="清除选区" title="清除选区，只跟随当前文件" hidden>×</button>'+
     '<button id="kdFollow"></button></div>')
   const bar=$('kdReading'),scope=$('kdScope'),title=$('kdFilename'),clear=$('kdClear'),toggle=$('kdFollow')
   function publish(reading){
     stamp=Math.max(Date.now()*1000,stamp+1)
     sent=Date.now()
     pending=stamp;retry=false
     call(x,'Reading',{stamp,session,reading}).then(res=>{
       if(reading&&pending===stamp&&active()&&!res.linked)failed()
     }).catch(()=>{if(pending===stamp&&active())failed()})
   }
   function failed(){
     scope.textContent='未关联 · 重试中'
     retry=true
   }
   function sync(){
     if(!active())return
     const sid=Board.knowledgeSession(),doc=x.doc,v=doc?.versions[x.v-1]
     const current=v?.origin?.archive?x.repo.current():null
     const key=doc&&[doc.id,doc.rev,x.v,x.folder,current?.file].join(':')
     const node=$('knBody')
     if(node!==body||key!==identity||session&&session!==sid||!$('kdPreview').hidden)section=null
     body=node;identity=key;session=sid;file=current
     const available=body&&v&&$('kdPreview').hidden&&(!v.origin?.archive||file)
     const live=available&&x.v===doc.version&&!['已撤回','已忽略'].includes(doc.state)&&!doc.trashed
     const online=Board.knowledgeLive()
     bar.hidden=!available
     if(available){
       title.textContent=file?.path.split('/').slice(-2).join('/')||v.title
       clear.hidden=paused||!section||!live
       toggle.hidden=!live
       toggle.textContent=paused?'恢复跟随':'暂停跟随'
       toggle.title=paused?'提问时关联当前文件':'停止自动附带文件和选区，已发送的会话记录不变'
       bar.classList.toggle('has-selection',!clear.hidden)
       bar.title=[v.title+' · v'+x.v,file?.path,!clear.hidden&&section.quote.slice(0,300),
         '发送问题时，文件信息、选区及匹配的邻近代码会交给远程模型，并保留在本次会话中。'].filter(Boolean).join('\n')
       scope.textContent=!live?'未关联此版本':paused?'已暂停':!online?'等待连接':section?'已选 · '+section.label:'跟随阅读'
     }
     const reading=live&&online&&!paused?{id:doc.id,version:x.v,rev:doc.rev,folder:x.folder,
       file:file?.file,quote:section?.quote,offset:section?.offset,unit:section?.unit,truncated:section?.truncated}:null
     const token=reading?JSON.stringify([sid,reading]):''
     if(retry||token!==last||reading&&Date.now()-sent>5500){last=token;publish(reading)}
   }
   function capture(){
     if(!active()||dragging||paused||!body||bar.hidden||toggle.hidden)return
     const pick=selected(body,file,document.getSelection())
     if(pick){section=pick;sync()}
   }
   function reset(){
     section=null
     const s=document.getSelection()
     if(s?.anchorNode&&body?.contains(s.anchorNode))s.removeAllRanges()
     sync()
   }
   function down(e){
     if(body?.contains(e.target)){
       dragging=true
       if(section){section=null;sync()}
     }
   }
   function up(){if(dragging){dragging=false;capture()}}
   function keyup(e){
     if(!section)return
     if(e.key==='Escape'||e.key.startsWith('Arrow')&&document.getSelection()?.isCollapsed)reset()
   }
   clear.onclick=reset
   toggle.onclick=()=>{
     paused=!paused
     try{localStorage.setItem(pref,paused?'1':'0')}catch{}
     reset()
   }
   const handlers={selectionchange:capture,pointerdown:down,pointerup:up,pointercancel:up,keyup}
   for(const [name,fn] of Object.entries(handlers))document.addEventListener(name,fn,true)
   function close(){
     for(const [name,fn] of Object.entries(handlers))document.removeEventListener(name,fn,true)
     if(last||retry)publish(null)
     bar.remove()
   }
   return {sync,close}
 }
 return {connect,selected}
})()
