'use strict'
// References are local draft objects. Only the selected ids, revisions and paths go to the panel API.
const KnowledgeChat=(()=>{
 const active=r=>!['已撤回','已忽略'].includes(r.state)
 function choices({folders,rows}){
   const dirs=new Map(folders.map(f=>[f.path,f.id]))
   const available=rows.filter(active)
   const paths=new Set()
   for(const path of [...dirs.keys(),...available.flatMap(KnowledgeDesk.paths)])KnowledgeDesk.expand({tree:paths},path)
   const tree=[...paths].sort((a,b)=>a.localeCompare(b,'zh')).map(folder=>({
     key:'d:'+folder,label:folder,info:'目录 · 包含子目录',reference:{folder,directory:dirs.get(folder)||null}
   }))
   return tree.concat(available.map(r=>({key:'f:'+r.id,label:r.title,version:r.version,
     info:[r.markdown?'Markdown':r.kind,'v'+r.version,KnowledgeDesk.paths(r).join('、')].join(' · '),
     reference:{id:r.id,rev:r.rev}})))
 }
 function results(cards){
   const files=new Map(),folders=new Map()
   for(const c of Array.isArray(cards)?cards:[]){
     if(!Array.isArray(c?.items))continue
     for(const r of c.items)if(r?.id)files.set(r.id,r)
     if(['folder','renameFolder','moveFolder'].includes(c.action)&&c.directory)folders.set(c.directory,c.folder)
   }
   return {files,folders}
 }
 function available(cards){
   const {files,folders}=results(cards)
   return !!(files.size||folders.size)
 }
 function continuation(list,cards){
   const {files,folders}=results(cards)
   // Never widen a previous file selection into an entire directory.
   const matches=list.filter(v=>files.size?files.has(v.reference.id):folders.has(v.reference.directory))
   return {matches,missing:(files.size||folders.size)-matches.length,files}
 }
 async function pick(practice,refs,cards,live,apply){
   const list=choices(await api('knowledgeList',{scene:'review',q:''},practice))
   if(!live()||$('pop').open)return
   const selected=new Set(refs.map(r=>r.key))
   const {matches,missing,files}=continuation(list,cards)
   const showing=cards?matches:list
   if(cards)for(const row of showing)selected.add(row.key)
   const {reading,folder}=Knowledge.readingContext()
   const base=reading?'同时跟随当前阅读':folder?'同时保留当前目录范围':'未跟随当前阅读'
   modal('<div class="stack"><h2>'+(cards?'继续研究已保存的结果':'引用文件或目录')+'</h2>'+
     '<small>'+base+'。所选内容仅供本轮按需读取。引用目录包含其子目录，不更改保存位置。</small>'+
     (cards?'<small>按实际保存的文件编号定位，使用当前版本。'+(missing?'有 '+missing+' 项已移除或不可用。':'')+'已有的其他引用会保留。</small>':'')+
     '<input type="search" id="kcFind" placeholder="搜索资料标题或目录" aria-label="筛选知识引用">'+
     '<div id="kcChoices"></div><small id="kcCount" role="status"></small></div>','添加引用',()=>{
       if(!live())throw Error('会话已变化，请回到原会话重新添加。')
       if(selected.size>80)throw Error('每轮最多选择 80 个文件或目录。')
       const chosen=list.filter(v=>selected.has(v.key))
       if(cards&&!chosen.some(v=>showing.includes(v)))throw Error('请勾选要继续研究的资料。')
       apply(chosen.map(v=>({key:v.key,label:'@'+v.label,detail:v.info,reference:v.reference})))
     })
   const count=()=>$('kcCount').textContent='已选 '+selected.size+' 项 · 发送前可移除或预览本轮输入'
   const draw=()=>{
     const words=$('kcFind').value.trim().toLowerCase().split(/\s+/)
     const rows=showing.filter(v=>words.every(w=>(v.label+' '+v.info).toLowerCase().includes(w)))
     $('kcChoices').innerHTML=rows.map(v=>{
       const previous=files.get(v.reference.id)?.version
       const change=previous&&previous!==v.version?' · 当时为 v'+previous:''
       return '<label><input type="checkbox" value="'+html(v.key)+'" '+(selected.has(v.key)?'checked':'')+'>'+
         '<span>'+html(v.label)+'<small>'+html(v.info+change)+'</small></span></label>'
     }).join('')||'<small>没有可用的引用。</small>'
     count()
   }
   $('kcChoices').onchange=e=>{
     const box=e.target
     if(box.checked)selected.add(box.value)
     else selected.delete(box.value)
     count()
   }
   $('kcFind').oninput=draw
   draw();$('kcFind').focus()
 }
 async function bind(practice,v,live,save){
   const list=choices(await api('knowledgeList',{scene:'review',q:''},practice)).filter(r=>r.reference.folder)
   if(!live()||$('pop').open)return
   const current=list.find(r=>r.reference.directory===v.research)
   modal('<div class="stack"><h2>会话关联目录</h2>'+
     '<small>这个会话再次打开时，默认保存到关联目录。绑定不会增加 AI 的读取权限。打开目录或用 @ 引用后可以研读。临时固定位置优先。</small>'+
     (v.research&&!current?'<small>原目录已移除，可解除关联或重新选择。</small>':'')+
     '<label>研究目录<select id="kcBind"><option value="">'+(v.research?'解除关联':'请选择已有目录')+'</option>'+
     list.map((r,i)=>'<option value="'+i+'" '+(r===current?'selected':'')+'>'+html(r.label)+'</option>').join('')+'</select></label>'+
     '<small>如果目录只由资料主题形成，关联时会为它保留一个独立的文件夹。更改关联会清除临时固定位置。</small>'+
     (current?'<button type="button" id="kcLocate">打开关联的目录</button>':'')+'</div>','确认',async()=>{
       const index=$('kcBind').value
       if(!index&&!v.research)throw Error('请先选择研究目录。')
       const ref=index?list[index].reference:null
       await save({path:ref?.folder||'',directory:ref?.directory})
     })
   if(current)$('kcLocate').onclick=()=>{
     if(!live())return
     $('pop').close()
     Knowledge.start({folder:current.label}).catch(e=>toast(e.message))
   }
 }
 return {choices,pick,available,continuation,bind}
})()
