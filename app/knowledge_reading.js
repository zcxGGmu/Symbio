'use strict'
// Keep DOM selections out of drafts, preferences and the URL. Only a user turn
// can consume a position. Collapsing WebKit's range on iframe focus is not a deselection.
const KnowledgeReading=(()=>{
 let stamp=0
 function inputSelection(field){
   const {value,selectionStart:start,selectionEnd:end}=field
   if(start===end)return null
   const raw=value.slice(start,end),text=raw.trim()
   if(!text)return null
   const chars=Array.from(text),offset=Array.from(value.slice(0,start+raw.indexOf(text))).length
   return {quote:chars.slice(0,6000).join(''),offset,truncated:chars.length>6000,
     label:chars.length>6000?'仅前 6000 字':chars.length+' 字'}
 }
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
 function connect(x,{active,call,layout}){
   const pref='symbio.reading.paused.'+x.zone
   let paused=false,body,file,section,identity,session,last='',sent=0,pending=0,dragging=false,retry=false
   try{paused=localStorage.getItem(pref)==='1'}catch{}
   $('nativeBox').insertAdjacentHTML('beforebegin',
     '<div id="kdReading" hidden><span id="kdScope"></span><strong id="kdFilename"></strong>'+
     '<button id="kdThumb" title="定位到框选区域" aria-label="定位到框选区域" hidden><img id="kdCrop" alt=""></button>'+
     '<button id="kdClear" aria-label="清除选区" title="清除选区，只跟随当前文件" hidden>×</button>'+
     '<div id="kdSelected" role="group" aria-label="选段操作" hidden>'+
       '<button type="button" data-kn="askSelected" title="把问题填入草稿，发送前可编辑">问 AI</button>'+
       '<button type="button" data-kn="studySelected" title="用选段开始研读">研读</button>'+
       '<button type="button" data-kn="noteSelected" title="将选段整理成复盘笔记">摘录</button></div>'+
     '<button id="kdFollow"></button></div>')
   const bar=$('kdReading'),scope=$('kdScope'),title=$('kdFilename'),clear=$('kdClear'),toggle=$('kdFollow')
   const area=KnowledgeRegion.create({
     available:()=>active()&&!Board.knowledgeCodex()&&!paused&&!toggle.hidden&&!bar.hidden,
     choose:pick=>{
       section=pick
       if(x.focus||!x.actions.chat()){x.focus=false;x.actions.chat(true);layout(x)}
       sync()
     }
   })
   $('kdThumb').onclick=area.locate
   let snapshot=null,uploaded=''
   function publish(reading,folder=''){
     stamp=Math.max(Date.now()*1000,stamp+1)
     sent=Date.now()
     pending=stamp;retry=false
     const key=reading?.region?.key
     const frames=key&&key!==uploaded?section.frames:undefined
     call(x,'Reading',{stamp,session,reading,frames,folder}).then(res=>{
       if(pending!==stamp||!active())return
       uploaded=res.linked&&key||''
       if((reading||folder)&&!res.linked)failed()
     }).catch(()=>{if(pending===stamp&&active())failed()})
   }
   function failed(){
     scope.textContent='未关联 · 重试中'
     retry=true;uploaded=''
   }
   function sync(){
     if(!active())return
     const sid=Board.knowledgeSession(),codex=Board.knowledgeCodex(),doc=x.doc,v=doc?.versions[x.v-1]
     const unified=id=>id==='codex-knowledge'||id==='dsh-knowledge'
     // Only the legacy client owns a live pointer. Keep text selections across model changes.
     if(unified(sid)&&!unified(session)&&(last||retry)){last='';publish(null)}
     const current=v?.origin?.archive?x.repo.current():null
     const node=$('knBody')
     const draft=node?.dataset?.draft==='yes'
     const key=doc&&[doc.id,doc.rev,x.v,x.folder,current?.file,node?.dataset?.page,draft,node?.dataset?.view].join(':')
     const switched=session!==undefined&&session!==sid
     const incompatible=switched&&codex&&section?.region
     if(incompatible)toast('Codex 仅支持文字研读，本次图片框选已取消。')
     if(node!==body||key!==identity||switched&&(!unified(sid)||!unified(session)||incompatible)||!$('kdPreview').hidden){
       area.clear();section=null
     }
     body=node;identity=key;session=sid;file=current
     const following=x.plans?.following()
     const available=!following&&body&&v&&$('kdPreview').hidden&&(!v.origin?.archive||file)
     const live=available&&!draft&&x.v===doc.version&&!['已撤回','已忽略'].includes(doc.state)&&!doc.trashed
     const online=Board.knowledgeLive()
     bar.hidden=!available
     const region=section?.region
     const crop=$('kdCrop')
     $('kdThumb').hidden=!region||!live||paused
     if(region&&crop.getAttribute('src')!==section.frames[1])crop.src=section.frames[1]
     if(!region&&crop.src)crop.removeAttribute('src')
     if(available){
       title.textContent=file?.path.split('/').slice(-2).join('/')||(node.dataset?.page&&!region?'第 '+node.dataset.page+' 页 · ':'')+(doc.displayTitle||v.title)
       clear.hidden=paused||!section||!live
       toggle.hidden=!live
       toggle.textContent=paused?'恢复跟随':'暂停跟随'
       toggle.title=paused?'提问时关联当前文件':'停止自动附带文件和选区，已发送的会话记录不变'
       bar.classList.toggle('has-selection',!clear.hidden)
       bar.title=[doc.displayTitle,v.title+' · v'+x.v,file?.path,!clear.hidden&&(region?.caption||section.quote.slice(0,300)),
         region?'发送时将整图与局部交给默认的 DSH 视觉模型，观察结果随会话保留。':
         '发送问题时，文件信息、选区及匹配的邻近代码会交给远程模型，并保留在本次会话中。'].filter(Boolean).join('\n')
       if(draft)bar.title='本地草稿暂不关联会话，保存后恢复跟随。'
       scope.textContent=draft?'草稿未关联':!live?'未关联此版本':paused?'已暂停':!online?'等待连接':section?(region?'已框选 · ':'已选 · ')+section.label:'跟随阅读'
     }
     const reading=live&&online&&!paused?{id:doc.id,version:x.v,rev:doc.rev,folder:x.folder,
       file:file?.file,region,page:Number(node.dataset?.page)||undefined,quote:section?.quote,offset:section?.offset,unit:section?.unit,truncated:section?.truncated}:null
     // Each shared turn binds the reading directly to its preview and send.
     snapshot=reading
     const selected=$('kdSelected')
     selected.hidden=!reading?.quote
     if(!selected.hidden){
       // Repository selections and rendered Markdown can differ from the source.
       const exact=!reading.file&&v.body?.includes(reading.quote)
       selected.querySelector('[data-kn=studySelected]').hidden=!exact
       selected.querySelector('[data-kn=noteSelected]').hidden=!exact
     }
     x.targetInfo?.(reading,codex)
     if(unified(sid)){pending=0;retry=false;return}
     // A directory is also a question target. Never downgrade a paused, draft
     // or obsolete document to a broader directory context.
     const folder=!following&&!doc&&online&&$('kdPreview').hidden?x.folder:''
     const token=reading||folder?JSON.stringify([sid,reading,folder]):''
     if(retry||token!==last||token&&Date.now()-sent>5500){last=token;publish(reading,folder)}
   }
   function capture(){
     if(!active()||dragging||paused||!body||bar.hidden||toggle.hidden)return
     const editing=body.dataset?.view==='edit'
     if(editing&&document.activeElement!==$('kwText'))return
     const pick=editing?inputSelection($('kwText')):selected(body,file,document.getSelection())
     if(pick){area.clear();section=pick;sync()}
   }
   function reset(){
     area.clear();section=null;dragging=false
     const s=document.getSelection()
     if(s?.anchorNode&&body?.contains(s.anchorNode))s.removeAllRanges()
     sync()
   }
   function down(e){
     if(body?.contains(e.target)&&!e.target.closest?.('.kd-sheet header')){
       if(section){area.clear();section=null;sync()}
       dragging=true
       area.begin(e)
     }
   }
   function up(e){
     if(!dragging)return
     dragging=false
     if(!area.finish(e))capture()
   }
   function keyup(e){
     // Escape and arrows in the chat belong to its sheets, picker or draft.
     if(e.target?.closest?.('.cx,.cx-model-picker'))return
     if(e.target?.id==='kwText'&&e.key!=='Escape'){
       if(e.target.selectionStart!==e.target.selectionEnd)capture()
       else if(section)reset()
       return
     }
     if(!section)return
     if(e.key==='Escape'||e.key.startsWith('Arrow')&&document.getSelection()?.isCollapsed)reset()
   }
   clear.onclick=reset
   toggle.onclick=()=>{
     paused=!paused
     try{localStorage.setItem(pref,paused?'1':'0')}catch{}
     reset()
   }
   const handlers={selectionchange:capture,pointerdown:down,pointermove:area.move,pointerup:up,pointercancel:up,click:area.click,keyup}
   for(const [name,fn] of Object.entries(handlers))document.addEventListener(name,fn,true)
   function close(){
     for(const [name,fn] of Object.entries(handlers))document.removeEventListener(name,fn,true)
     if(last||retry)publish(null)
     area.clear();bar.remove()
   }
   return {sync,close,locate:area.locate,frames:()=>section?.frames,snapshot:()=>{sync();return snapshot}}
 }
 return {connect,selected,inputSelection}
})()
