'use strict'
// Context menus, multi-selection and dragging all submit the same revision-bound plan.
const KnowledgeOrganize=(()=>{
 const parent=p=>p.split(' / ').slice(0,-1).join(' / ')
 const within=(path,root)=>path===root||path.startsWith(root+' / ')
 function location(path,result,id){
   for(const [from,to] of result.moves)if(within(path,from))return to+path.slice(from.length)
   return result.items.some(t=>t.id===id&&t.folder===path)?result.destination:path
 }
 function blocked(items,dest){
   if(!dest&&items.some(t=>t.id))return '仅文件夹可移到顶层'
   if(items.some(t=>!t.id&&within(dest,t.folder)))return '不能移入自身或子目录'
   if(items.every(t=>dest===(t.id?t.folder:parent(t.folder))))return '当前位置'
   return ''
 }
 const fold=s=>s.normalize('NFKC').toLowerCase()
 function folderIssue(t,dest,name,occupied){
   const path=dest?dest+' / '+name:name
   if(occupied.has(fold(path))&&fold(t.folder)!==fold(path))return '已有同名文件夹'
   if(path.split(' / ').length+t.extraDepth>6)return '超过六层'
   if([...path].length+t.extraLength>80)return '目录路径过长'
   return ''
 }
 function choices(plan){
   const folders=plan.entries.filter(t=>!t.id)
   const occupied=new Set(plan.destinations.map(fold))
   const duplicate=new Set(folders.map(t=>fold(t.title))).size!==folders.length
   return dest=>{
     const reason=blocked(plan.entries,dest)
     if(reason)return reason
     if(duplicate)return '所选文件夹同名'
     for(const t of folders){
       const error=folderIssue(t,dest,t.title,occupied)
       if(error)return error
     }
     return ''
   }
 }
 function description(plan){
   const entries=plan.entries
   const line=t=>'<div><b>'+html(t.title)+'</b><small>'+html(t.folder)+'</small></div>'
   const folders=entries.filter(t=>!t.id).length
   const summary=[folders?folders+' 个文件夹':'',plan.count?plan.count+' 份资料':'',plan.tracks?plan.tracks+' 条跟踪规则':''].filter(Boolean).join(' · ')
   const note=folders?(entries.length===1?summary+'。':'')+'包含全部子目录和筛选范围外的资料。':''
   const shared=entries.some(t=>t.shared)?'仅移动所选引用，其他目录保留。':''
   return (entries.length===1?'<div class="km-review">'+line(entries[0])+'</div>':
     '<details><summary>已选 '+entries.length+' 项　·　'+summary+'</summary><div class="km-review">'+entries.map(line).join('')+'</div></details>')+
     (note||shared?'<small>'+note+shared+'</small>':'')
 }
 function controls(){
   const cancel=$('cancel'),ok=$('ok')
   cancel.textContent='取消'
   $('pop').addEventListener('close',()=>{cancel.textContent='关闭';ok.disabled=false},{once:true})
   return ok
 }
 function rename(plan,save){
   const t=plan.entries[0]
   const hint=t.id?'只更改这份资料在书架上的显示名称，所有目录同步。原题和历史引用保留。':
     '重命名后，子目录、资料和跟踪规则会一起更新。'
   modal('<div class="stack km-dialog ko-dialog"><h2>重命名'+(t.id?'资料':'文件夹')+'</h2>'+
     '<small>'+html(t.folder)+'</small><label>新名称<input id="koName" type="text" autocomplete="off" maxlength="'+(t.id?250:80)+'" value="'+html(t.title)+'"></label>'+
     (plan.original&&plan.original!==t.title?'<button type="button" id="koReset">使用原题　'+html(plan.original)+'</button>':'')+
     '<small id="koHint" aria-live="polite">'+hint+'</small></div>','保存名称',()=>save({name:$('koName').value.trim()}))
   const input=$('koName'),ok=controls()
   const occupied=new Set(plan.destinations.map(fold))
   input.oninput=()=>{
     const name=input.value.trim()
     const issue=t.id||!name?'':/[/\\]|^\.{1,2}$/.test(name)?'请使用有效的单层文件夹名称。':
       folderIssue(t,parent(t.folder),name,occupied)
     ok.disabled=!name||name===t.title||!!issue
     input.setAttribute('aria-invalid',String(!!issue))
     $('koHint').textContent=issue||hint
   }
   input.onkeydown=e=>{
     if(!e.isComposing&&e.key==='Enter'){e.preventDefault();ok.click()}
   }
   if($('koReset'))$('koReset').onclick=()=>{input.value=plan.original;input.oninput();input.focus()}
   input.oninput();input.focus();input.select()
 }
 function move(plan,preset,save){
   let selected=preset
   const options=[...plan.destinations]
   if(plan.entries.every(t=>!t.id))options.unshift('')
   const disabled=options.map(choices(plan))
   modal('<div class="stack km-dialog ko-dialog"><h2>移动到</h2>'+description(plan)+
     '<input type="text" role="searchbox" id="koFilter" aria-label="搜索目标文件夹" placeholder="搜索目标文件夹" autocomplete="off">'+
     '<div id="koChoices" role="group" aria-label="目标文件夹"></div>'+
     '<div id="koTarget" aria-live="polite"></div></div>','确认移动',()=>save({destination:selected}))
   const ok=controls(),pane=$('koChoices'),input=$('koFilter')
   const label=path=>path||'知识目录（顶层）'
   function render(){
     const q=input.value.trim().toLowerCase()
     pane.innerHTML=options.map((d,i)=>{
       if(!label(d).toLowerCase().includes(q))return ''
       return '<button type="button" data-dest="'+i+'" aria-pressed="'+(selected===d)+'"'+(disabled[i]?' disabled':'')+'>'+
         Review.ico('folder',16)+'<span>'+html(label(d))+'</span><small>'+html(disabled[i]||(selected===d?'✓':''))+'</small></button>'
     }).join('')||'<p>没有匹配的文件夹</p>'
     ok.disabled=selected===undefined||!!disabled[options.indexOf(selected)]
     const issue=selected===undefined?'':disabled[options.indexOf(selected)]
     $('koTarget').textContent=issue?label(selected)+' · '+issue:ok.disabled?'请选择目标文件夹':'移至　'+label(selected)
   }
   pane.onclick=e=>{
     const b=e.target.closest('[data-dest]')
     if(!b||b.disabled)return
     selected=options[+b.dataset.dest]
     render()
     pane.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
   }
   input.oninput=()=>{selected=undefined;render()}
   input.onkeydown=e=>{
     if(e.isComposing)return
     if(e.key==='ArrowDown'){e.preventDefault();pane.querySelector('button:enabled')?.focus()}
     if(e.key==='Enter'){
       e.preventDefault()
       if(!ok.disabled)ok.click()
       else pane.querySelector('button:enabled')?.click()
     }
   }
   render()
   if(selected!==undefined){
     pane.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
     if(ok.disabled)input.focus();else ok.focus()
   }else input.focus()
 }
 // The middle of a folder remains a drop target for moving into it.
 function edge(folder,offset,height,toEnd){
   if(offset>height)return toEnd<=5?'after':null
   if(!folder)return offset<height/2?'before':'after'
   const band=Math.min(12,height*.3)
   return offset<=band?'before':offset>=height-band?'after':null
 }
 const owner=t=>t.id?t.folder:parent(t.folder)
 function sortable(targets){
   const folder=owner(targets[0])
   if(targets.every(t=>owner(t)===folder)){
     return {folder,keys:targets.map(t=>t.id?'i:'+t.id:'d:'+t.folder.split(' / ').at(-1))}
   }
 }
 let saving=null
 function connect(x,{active,call,shelf,refresh,from,selection,closeMenu,end}){
   const pane=$('knItems')
   let drag=null,pending=false,suppress=false
   async function open(operation,targets,preset){
     closeMenu()
     if(!targets.length||pending)return
     const request={operation,targets}
     pending=true
     try{
       const plan=await call(x,'OrganizePlan',request)
       if(!active()||$('pop').open)return
       const save=async fields=>{
         if(!active())return
         const result=await call(x,'Organize',{...request,...fields,token:plan.token})
         if(!active())return
         end()
         await refresh(result)
       }
       if(operation==='rename')rename(plan,save)
       else move(plan,preset,save)
     }finally{pending=false}
   }
   function saveOrder(request){
     if(!active()||saving)return
     saving=call(x,'Reorder',request).then(result=>{
       if(!active()||result.unchanged)return true
       x.orderEpoch++
       x.order.set(request.folder,result.order)
       const top=pane.scrollTop
       shelf(x)
       pane.scrollTop=top
       rememberOrder(result,request)
       return true
     }).catch(async err=>{
       if(active()){
         toast('排序未保存。'+err.message)
         await refresh({reloadOrder:true}).catch(()=>{})
       }
       return false
     }).finally(()=>{saving=null})
   }
   function rememberOrder(result,request){
     if(request.restore){toast('已撤销排序');return}
     toast('已保存目录顺序')
     const undo=document.createElement('button')
     undo.id='koUndo';undo.textContent='撤销'
     undo.onclick=()=>saveOrder({folder:request.folder,previous:result.order,restore:result.undo})
     $('notice').append(undo)
   }
   function insertion(el,y){
     if(!drag.sort)return
     const {folder,keys}=drag.sort
     let unit=el?.closest('.ko-unit')
     // A folder and its expanded subtree have a single position among their siblings.
     while(unit&&unit.dataset.koParent!==folder)unit=unit.parentElement.closest('.ko-unit')
     if(!unit)return
     const anchor=unit.dataset.koKey
     if(keys.includes(anchor))return
     const rect=unit.firstElementChild.getBoundingClientRect()
     const bottom=unit.getBoundingClientRect().bottom
     const side=edge(anchor.startsWith('d:'),y-rect.top,rect.height,bottom-y)
     if(side)return {unit,side,request:{folder,keys,anchor,side,previous:drag.sort.previous}}
   }
   function clearMark(){
     clearTimeout(drag.timer)
     drag.node?.classList.remove('ko-over','ko-invalid','ko-before','ko-after')
   }
   function locate(){
     const {px,py,targets,badge}=drag
     const el=document.elementFromPoint(px,py)
     const slot=insertion(el,py)
     const top=el?.closest('#knGroupHead,#knBatch')
     const node=slot?.unit||top||el?.closest('#knItems [data-kn="branch"],#knItems .km-row:has(.kn-branch)')
     const dest=slot||!node?undefined:top?'':node.dataset.value||node.querySelector('.kn-branch')?.dataset.value
     const reason=dest===undefined?'':blocked(targets,dest)
     const mark=slot?'ko-'+slot.side:reason?'ko-invalid':'ko-over'
     if(node!==drag.node||mark!==drag.mark){
       clearMark()
       drag.node=node;drag.mark=mark
       node?.classList.add(mark)
       if(dest&&!reason&&!x.tree.has(dest)){
         const current=drag
         drag.timer=setTimeout(()=>{
           if(current!==drag||!active())return
           KnowledgeDesk.expand(x,dest);shelf(x);locate()
         },550)
       }
     }
     drag.order=slot?.request
     drag.to=reason?undefined:dest
     if(slot){
       const head=node.firstElementChild
       const name=head.querySelector('span')?.textContent||''
       badge.textContent=(slot.side==='before'?'排在前面':'排在后面')+'　·　'+name
     }else badge.textContent=reason||(dest===undefined?(drag.sort?'拖到同级条目排序，或移入文件夹':'拖到目标文件夹'):'移至　'+(dest||'知识目录（顶层）'))
     badge.style.left=Math.max(4,Math.min(px+12,innerWidth-badge.offsetWidth-8))+'px'
     badge.style.top=Math.max(4,Math.min(py+16,innerHeight-badge.offsetHeight-8))+'px'
   }
   function scroll(){
     if(!drag?.badge)return
     const r=pane.getBoundingClientRect(),{px,py}=drag
     if(px>=r.left&&px<=r.right&&py>=r.top&&py<=r.bottom){
       const step=py<r.top+26?-7:py>r.bottom-26?7:0,old=pane.scrollTop
       if(step)pane.scrollTop+=step
       if(pane.scrollTop!==old)locate()
     }
     drag.frame=requestAnimationFrame(scroll)
   }
   function moving(e){
     if(!drag||e.pointerId!==drag.pointer)return
     drag.px=e.clientX;drag.py=e.clientY
     if(!drag.badge){
       if(Math.hypot(drag.px-drag.x,drag.py-drag.y)<6)return
       suppress=true
       drag.badge=document.createElement('div')
       drag.badge.id='koGhost';document.body.append(drag.badge)
       $('knShelf').classList.add('ko-dragging')
       drag.source.classList.add('ko-source')
       scroll()
     }
     e.preventDefault();locate()
   }
   function stop(){
     if(!drag)return
     clearMark()
     if(drag.badge){
       cancelAnimationFrame(drag.frame)
       drag.badge.remove()
       drag.source.classList.remove('ko-source')
       $('knShelf')?.classList.remove('ko-dragging')
     }
     drag=null
     document.removeEventListener('pointermove',moving,true)
     document.removeEventListener('pointerup',release,true)
     document.removeEventListener('pointercancel',stop,true)
     window.removeEventListener('blur',stop)
   }
   function release(e){
     if(!drag||e.pointerId!==drag.pointer)return
     if(drag.badge)moving(e)
     const {to,targets,order}=drag
     stop()
     if(order)saveOrder(order)
     else if(to!==undefined)open('move',targets,to).catch(err=>toast(err.message))
   }
   pane.onpointerdown=e=>{
     suppress=false
     if(!active()||busy||saving||!e.isPrimary||e.button!==0||e.ctrlKey||e.pointerType==='touch')return
     const source=e.target.closest('button[data-kn]')
     if(!source||source.disabled||source.dataset.kn==='pick')return
     const t=from(source)
     if(!t)return
     stop();closeMenu()
     const targets=selection(t)
     const sort=x.tab==='主题'?sortable(targets):null
     if(sort)sort.previous=x.order.get(sort.folder)||[]
     drag={source,pointer:e.pointerId,x:e.clientX,y:e.clientY,targets,sort}
     document.addEventListener('pointermove',moving,true)
     document.addEventListener('pointerup',release,true)
     document.addEventListener('pointercancel',stop,true)
     window.addEventListener('blur',stop)
   }
   pane.onclick=e=>{if(suppress&&e.detail){e.preventDefault();e.stopPropagation();suppress=false}}
   return {open,stop,cancel(){if(!drag?.badge)return false;stop();return true}}
 }
 return {connect,location,blocked,choices,sortable,edge,flush:()=>saving||true}
})()
