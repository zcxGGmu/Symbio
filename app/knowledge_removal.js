'use strict'
// Selection is scoped to a shelf path. A ZIP is one immutable source, never its virtual children.
const KnowledgeRemoval=(()=>{
 const within=(path,root)=>path===root||path.startsWith(root+' / ')
 const key=t=>JSON.stringify([t.folder,t.id||''])
 function summary({groups,changes}){
   const shared=changes.filter(c=>c.remaining.length).length
   const inactive=changes.filter(c=>['已忽略','已撤回'].includes(c.state)).length
   const tracks=groups.reduce((n,g)=>n+Object.keys(g.tracks).length,0)
   const title=groups.length?'删除所选目录和资料？':changes.length===1?
     (changes[0].repo?'删除仓库？':'删除资料？'):'批量删除资料？'
   const folders=groups.map(g=>'<div><b>文件夹　'+html(g.folder)+'</b>'+
     (g.paths.length>1?'<small>包含 '+(g.paths.length-1)+' 个子目录　'+g.paths.slice(1).map(html).join('、')+'</small>':'')+'</div>')
   const items=changes.map(c=>'<div><b>'+(c.repo?'Git · ':'')+html(c.title)+'</b><small>v'+c.version+'　·　'+c.remove.map(html).join('、')+'</small>'+
     (c.remaining.length?'<small class="km-kept">仍保留在　'+c.remaining.map(html).join('、')+'</small>':'')+'</div>')
   const notes=[]
   if(groups.length)notes.push('整目录删除包含子目录和筛选范围外的资料。')
   if(inactive)notes.push('含 '+inactive+' 份已忽略或已撤回的资料。')
   if(tracks)notes.push('同时暂停 '+tracks+' 条目录跟踪规则。')
   if(changes.some(c=>c.repo))notes.push('仓库按整份快照移除，原始 ZIP 保留。')
   return '<div class="stack km-dialog km-confirm"><h2>'+title+'</h2>'+
     '<p>'+[groups.length?groups.length+' 个文件夹':'',changes.length-shared?(changes.length-shared)+' 份移入回收站':'',shared?shared+' 份仅移除目录引用':''].filter(Boolean).join('　·　')+'</p>'+
     '<div class="km-review">'+folders.concat(items).join('')+'</div>'+
     (notes.length?'<small>'+notes.join('')+'</small>':'')+
     '<small>可从回收站恢复。移入回收站的资料会暂停相关记忆，恢复后请重新核对引用。</small></div>'
 }
 function connect(x,{active,call,shelf,refresh,create}){
   let batch=false,context=null,pending=false
   const picks=new Map()
   const menu=$('knShelfMenu'),pane=$('knItems')
   function target(a,k,folder){
     if(a==='branch')return {folder:k}
     if(a==='repoGo'||a==='repoToggle'){
       if(k.split(':').length!==2)return null
       k=k.split(':')[0]
     }else if(a!=='read'&&a!=='pick')return null
     if(!k&&folder)return {folder}
     const row=x.rows.find(r=>r.id===k)
     return row?{id:k,rev:row.rev,folder:folder||KnowledgeDesk.paths(row)[0]}:null
   }
   function from(button){
     const d=button?.dataset
     return d?target(d.kn,d.value,d.folder):null
   }
   function covered(t){
     return [...picks.values()].some(r=>!r.id&&within(t.folder,r.folder)&&key(r)!==key(t))
   }
   function choose(t){
     if(!t||covered(t))return
     if(!picks.delete(key(t))){
       if(!t.id)for(const [id,item] of picks)if(within(item.folder,t.folder))picks.delete(id)
       picks.set(key(t),t)
     }
   }
   function wrap(content,folder,row){
     if(!batch)return content
     const t={folder,id:row?.id},inherited=covered(t),on=inherited||picks.has(key(t))
     const name=row?.title||folder
     return '<div class="km-row'+(on?' is-picked':'')+'"><button role="checkbox" aria-checked="'+on+
       '" aria-label="选择'+html(name)+'" title="'+html(inherited?'已包含在选中目录中':row?name:'选择整个目录及其子目录')+
       '" data-kn="pick" data-value="'+(row?.id||'')+'" data-folder="'+html(folder)+'"'+(inherited?' disabled':'')+
       '><i></i></button>'+content+'</div>'
   }
   function closeMenu(){
     menu.hidden=true;context=null
   }
   const organize=KnowledgeOrganize.connect(x,{active,call,shelf,refresh,from,closeMenu,end,
     selection:t=>batch&&picks.has(key(t))?[...picks.values()]:[t]})
   function header(){
     closeMenu()
     $('knGroupHead').hidden=batch
     const bar=$('knBatch')
     bar.hidden=!batch
     if(!batch)return
     bar.innerHTML='<div><b aria-live="polite">已选 '+picks.size+' 项</b><button data-kn="batchClear"'+(picks.size?'':' disabled')+'>清空</button><button data-kn="batchCancel">取消</button></div>'+
       '<div><button data-kn="batchAll" title="选择已展开或当前页列出的资料，不勾选目录">全选可见</button>'+
       '<button data-kn="batchMove"'+(picks.size?'':' disabled')+'>移动到…</button>'+
       '<button data-kn="batchDelete" class="km-delete"'+(picks.size?'':' disabled')+'>删除</button></div>'
   }
   function end(){batch=false;picks.clear();closeMenu()}
   function redraw(){
     const top=pane.scrollTop
     shelf(x);pane.scrollTop=top
   }
   async function preview(targets){
     closeMenu()
     if(!targets.length||pending)return
     pending=true
     try{
       const plan=await call(x,'DeletePlan',{targets})
       if(!active()||$('pop').open)return
       modal(summary(plan),'确认删除',async()=>{
         if(!active())return
         const result=await call(x,'Delete',{targets,token:plan.token})
         if(!active())return
         end()
         await refresh(result)
       })
       const cancel=$('cancel')
       cancel.textContent='取消'
       $('pop').addEventListener('close',()=>{cancel.textContent='关闭'},{once:true})
       cancel.focus()
     }finally{pending=false}
   }
   function outside(e){if(context&&!menu.contains(e.target))closeMenu()}
   pane.oncontextmenu=e=>{
     if(!active()||busy)return
     const b=e.target.closest('button[data-kn]')
     if(!b)return
     e.preventDefault()
     const t=from(b)
     if(!t){
       closeMenu()
       if(b.dataset.kn?.startsWith('repo'))toast('仓库内部文件只读。要整理整份仓库，请右键点击仓库名称。')
       return
     }
     context=t
     const row=t.id&&x.rows.find(r=>r.id===t.id)
     const name=row?row.title:t.folder.split(' / ').at(-1)
     const many=batch&&picks.has(key(t))&&picks.size>1
     const limit=t.folder.split(' / ').length>=6||Array.from(t.folder).length>76
     menu.innerHTML='<small>'+html(name)+'</small>'+
       (!row&&!batch?'<button role="menuitem" data-kn="newMarkdown">新建 Markdown 文章…</button>'+
         '<button role="menuitem" data-kn="newChild"'+(limit?' disabled title="已达到目录层级或路径长度上限"':'')+'>新建子文件夹…</button>'+
         '<div role="separator"></div>':'')+
       (!many?'<button role="menuitem" data-kn="manualRename">重命名…</button>':'')+
       '<button role="menuitem" data-kn="manualMove">'+(many?'移动所选 '+picks.size+' 项到…':'移动到…')+'</button>'+
       (!batch?'<button role="menuitem" data-kn="batchStart">加入批量选择</button>':'')+
       '<div role="separator"></div>'+
       '<button role="menuitem" class="km-delete" data-kn="manualDelete">'+
       (many?'删除所选 '+picks.size+' 项…':!row?'删除文件夹…':row.repoVersion?'删除仓库…':'删除…')+'</button>'
     menu.hidden=false
     const bounds=$('kn').getBoundingClientRect()
     menu.style.left=Math.max(5,Math.min(e.clientX-bounds.left,bounds.width-menu.offsetWidth-8))+'px'
     menu.style.top=Math.max(5,Math.min(e.clientY-bounds.top,bounds.height-menu.offsetHeight-8))+'px'
     menu.querySelector('button').focus({preventScroll:true})
   }
   pane.onscroll=closeMenu
   document.addEventListener('pointerdown',outside,true)
   document.addEventListener('focusin',outside,true)
   document.addEventListener('visibilitychange',closeMenu)
   function close(){
     organize.stop()
     $('koUndo')?.remove()
     document.removeEventListener('pointerdown',outside,true)
     document.removeEventListener('focusin',outside,true)
     document.removeEventListener('visibilitychange',closeMenu)
   }
   function handles(a){
     return ['newChild','newMarkdown','manualMove','manualRename','batchMove','batchStart','batchCancel','batchClear','batchAll','batchDelete','manualDelete','pick'].includes(a)||
       batch&&['read','repoGo','repoToggle'].includes(a)
   }
   async function action(a,k,folder){
     if(a==='newChild'||a==='newMarkdown'){
       if(!context||context.id)return
       const parent=context.folder
       closeMenu()
       return create(parent,a==='newMarkdown')
     }
     if(a==='batchMove')return organize.open('move',[...picks.values()])
     if(a==='manualRename'&&context)return organize.open('rename',[context])
     if(a==='manualMove'&&context)return organize.open('move',batch&&picks.has(key(context))?[...picks.values()]:[context])
     if(a==='manualDelete'){
       if(!context)return
       return preview(batch&&picks.has(key(context))?[...picks.values()]:[context])
     }
     if(a==='batchDelete')return preview([...picks.values()])
     if(a==='batchStart'){batch=true;if(context)choose(context)}
     else if(a==='batchCancel')end()
     else if(a==='batchClear')picks.clear()
     else if(a==='batchAll'){
       const items=pane.querySelectorAll('[data-kn="pick"]:not(:disabled)')
       let count=0
       for(const b of items){
         const item=from(b)
         if(item?.id){count++;picks.set(key(item),item)}
       }
       if(!count)toast('请展开文件夹，或勾选文件夹以选择全部内容。')
     }else if(batch)choose(target(a,k,folder))
     redraw()
   }
   function keyboard(e){
     if(e.key==='Escape'&&organize.cancel())return true
     if(context){
       if(e.key==='Escape'){closeMenu();return true}
       if(['ArrowDown','ArrowUp'].includes(e.key)){
         const buttons=[...menu.querySelectorAll('button:enabled')]
         const index=buttons.indexOf(document.activeElement)
         buttons[(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus()
         return true
       }
     }
     if(e.key==='Escape'&&batch){end();redraw();return true}
     if(e.metaKey&&e.key==='Backspace'&&e.target.closest('#knItems')){
       const item=from(e.target.closest('button[data-kn]'))
       const items=batch?[...picks.values()]:item?[item]:[]
       if(items.length){preview(items).catch(err=>toast(err.message));return true}
     }
     return false
   }
   return {header,wrap,end,close,keyboard,action,handles,get batch(){return batch}}
 }
 return {connect,summary,within}
})()
