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
return {search}
})()
