'use strict'
// Recovery drafts are per article and zone. Only Save creates a source version.
const KnowledgeEditor=(()=>{
 const fallback=new Map(),writes=new Map()
 const key=(zone,id)=>'symbio.markdown.v1.'+zone+'.'+id
 function draft(k){
   if(fallback.has(k))return fallback.get(k)
   try{
     const d=JSON.parse(localStorage.getItem(k))
     if(typeof d?.text==='string'&&Number.isInteger(d.base))return d
   }catch{}
 }
 function keep(k,d){
   try{
     if(d)localStorage.setItem(k,JSON.stringify(d))
     else localStorage.removeItem(k)
     fallback.delete(k)
     return true
   }catch{
     fallback.set(k,d)
     return false
   }
 }
 function create(parent,article,submit){
   const title=article?'新建 Markdown 文章':'新建子文件夹'
   const label=article?'文章标题':'文件夹名称'
   const limit=article?250:80-Array.from(parent).length-3
   modal('<div class="stack km-dialog ko-dialog"><h2>'+title+'</h2><small>所在目录　'+html(parent)+'</small>'+
     '<label>'+label+'<input id="kwName" type="text" autocomplete="off" maxlength="'+limit+'" placeholder="'+
     (article?'例如　世界模型学习笔记':'例如　入门课程')+'"></label><small id="kwHint" aria-live="polite"></small></div>',
     article?'创建并编辑':'创建文件夹',()=>submit($('kwName').value.trim()))
   const name=$('kwName'),ok=$('ok'),cancel=$('cancel')
   cancel.textContent='取消'
   $('pop').addEventListener('close',()=>{cancel.textContent='关闭';ok.disabled=false},{once:true})
   name.oninput=()=>{
     const s=name.value.trim()
     const invalid=!article&&(/[/\\]/.test(s)||s==='.'||s==='..')
     ok.disabled=!s||invalid
     name.setAttribute('aria-invalid',String(invalid))
     $('kwHint').textContent=invalid?'请填写一层子文件夹的名称。':article?'创建后在工作台中写作，按 ⌘S 保存。':'将在上面的目录中创建一个空文件夹。'
   }
   name.onkeydown=e=>{
     if(!e.isComposing&&e.key==='Enter'){e.preventDefault();ok.click()}
   }
   name.oninput()
   name.focus()
 }
 function link(ref){
   if(!ref)return null
   try{
     if(ref.startsWith('#'))return {node:{path:ref},anchor:decodeURIComponent(ref.slice(1))}
     const url=new URL(ref)
     if(url.protocol==='https:'&&!url.username&&!url.password)return {external:url.href}
   }catch{}
   return null
 }
 function preview(node,text){
   node.replaceChildren()
   if(!text.trim()){node.textContent='还没有正文。';return}
   try{
     const {images,anchors}=KnowledgeRepo.markdown(node,text,link,(_,anchor)=>{
       anchors.get(anchor)?.scrollIntoView({block:'start'})
     })
     for(const {el,target} of images){
       if(target?.inline){el.src=target.inline;el.title=el.alt;continue}
       // A local draft must never trigger a fetch to a pasted tracking URL.
       const label=document.createElement(target?.external?'a':'span')
       label.textContent='配图 · '+el.alt
       if(target?.external){label.href=target.external;label.rel='noreferrer noopener'}
       el.replaceWith(label)
     }
   }catch{node.textContent=text;toast('预览失败，已显示 Markdown 原文。')}
 }
 function tools(){
   return '<div class="kw-bar"><div class="kw-mode" role="group" aria-label="文章视图">'+
     '<button id="kwEdit">编辑</button><button id="kwPreview">预览</button></div>'+
     '<span id="kwStatus" role="status"></span><button id="kwDiscard" hidden>放弃修改</button>'+
     '<button class="kn-primary" id="kwSave" title="保存 Markdown 正文 (⌘S)">保存 <kbd>⌘S</kbd></button></div>'
 }
 function mount(x,{call,active,committed,mode}){
   const doc=x.doc,v=doc.versions[x.v-1],k=key(x.zone,doc.id)
   const body=$('knBody'),status=$('kwStatus'),button=$('kwSave'),discard=$('kwDiscard')
   const edit=$('kwEdit'),show=$('kwPreview')
   body.innerHTML='<textarea id="kwText" aria-label="Markdown 正文" spellcheck="false" autocorrect="off" autocapitalize="off" placeholder="开始写作…"></textarea>'+
     '<div id="kwView" class="kr-reading" hidden></div>'
   const field=$('kwText'),view=$('kwView'),recovery=draft(k)
   let base=recovery?.base||doc.version,dirty=false,previewing=false
   field.value=recovery?.text??v.body
   const current=()=>active()&&x.doc===doc&&field.isConnected&&x.v===doc.version
   function changed(){
     const wasDirty=dirty
     dirty=field.value!==v.body
     const count=Array.from(field.value).length
     if(!dirty)base=doc.version
     const cached=keep(k,dirty?{text:field.value,base}:null)
     const msg=!dirty?'已保存':!cached?'草稿仅在内存中':base!==doc.version?'旧版草稿，请核对':'未保存'
     status.textContent=(count>100000?'超过 10 万字':msg)+' · '+count+' 字'
     status.classList.toggle('kw-dirty',dirty)
     discard.hidden=!dirty;button.disabled=!dirty||count>100000
     body.dataset.draft=dirty?'yes':'no'
     if(wasDirty!==dirty)x.reading.sync()
   }
   function switchMode(on,focus=true){
     previewing=on
     field.hidden=on;view.hidden=!on
     edit.setAttribute('aria-pressed',String(!on))
     show.setAttribute('aria-pressed',String(on))
     if(on)preview(view,field.value)
     else{view.replaceChildren();if(focus)field.focus({preventScroll:true})}
     body.dataset.view=on?'preview':'edit'
     x.reading.sync()
   }
   function save(){
     if(!current()||!$('kdPreview').hidden)return
     if(writes.has(k))return writes.get(k)
     if(!dirty)return Promise.resolve(true)
     const text=field.value
     if(Array.from(text).length>100000){toast('正文超过 10 万字，请分篇保存。');return Promise.resolve(false)}
     if(base!==doc.version&&!confirm('这份草稿基于 v'+base+'，当前正文为 v'+doc.version+'。保留历史并将草稿保存为新版本？'))return Promise.resolve(false)
     const pos={start:field.selectionStart,end:field.selectionEnd,scroll:field.scrollTop,
       page:$('knPage').scrollTop,preview:previewing}
     field.readOnly=true;button.disabled=true;discard.disabled=true
     status.textContent='正在保存…'
     const task=call(x,'Update',{id:doc.id,rev:doc.rev,patch:{body:text}}).then(async saved=>{
       if(draft(k)?.text===text)keep(k,null)
       if(current())await committed(saved,pos)
       return true
     }).catch(e=>{
       if(current()){
         field.readOnly=false;button.disabled=false;discard.disabled=false
         status.textContent='未保存 · 请重试'
       }
       toast(e.message)
       return false
     }).finally(()=>writes.delete(k))
     writes.set(k,task)
     return task
   }
   field.oninput=changed
   field.onkeydown=e=>{
     if(!e.isComposing&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save()}
   }
   edit.onclick=()=>switchMode(false)
   show.onclick=()=>switchMode(true)
   button.onclick=save
   discard.onclick=()=>{
     if(!confirm('放弃这份未保存的草稿，恢复到当前已保存的版本？'))return
     field.value=v.body;changed();switchMode(false)
   }
   changed()
   switchMode(!!mode?.preview,false)
   if(mode){
     field.setSelectionRange(mode.start||0,mode.end||0)
     field.scrollTop=mode.scroll||0
     if(!previewing)field.focus({preventScroll:true})
   }
   return {save}
 }
 return {create,tools,mount,preview,link,flush:async()=>(await Promise.all(writes.values())).every(Boolean),
   hasDraft:(zone,id)=>!!draft(key(zone,id))||writes.has(key(zone,id)),
   atRisk:()=>[...fallback.values()].some(Boolean)}
})()
