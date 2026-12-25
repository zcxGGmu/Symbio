'use strict'
// Browser preferences are separate from the two libraries. AppKit owns the Mac
// sidebar order and visibility so changes from its menu and drag handles agree.
const Settings=(()=>{
 const key='symbio.settings.v1'
 const desktop=document.documentElement.classList.contains('desktop')
 const pages={
   general:['通用','sliders',general],
   appearance:['外观','palette'],
   shortcuts:['快捷键','keyboard',shortcuts],
   scenes:['场景与布局','grid',scenes]
 }
 const defaults={start:'last',layout:'cards',motion:false,hints:true,order:[]}
 let values={...defaults},page='general',panel,sidebar=true,original=[]
 try{
   const saved=JSON.parse(localStorage.getItem(key))
   for(const k of Object.keys(defaults)){
     if(Array.isArray(defaults[k])){
       if(Array.isArray(saved?.[k]))values[k]=saved[k].filter(x=>typeof x==='string')
     }else if(typeof saved?.[k]===typeof defaults[k])values[k]=saved[k]
   }
 }catch{}
 function save(name,value){
   values[name]=value
   try{
     localStorage.setItem(key,JSON.stringify(values))
     $('prefWarning').textContent=''
   }catch{
     $('prefWarning').textContent='无法保存到本机，本次设置仅在当前窗口生效。'
   }
 }
 function motion(){
   document.documentElement.classList.toggle('reduce-motion',values.motion)
 }
 motion()
 function initial(keys){
   original=keys
   if(desktop)return []
   return [...new Set(values.order.filter(k=>keys.includes(k)))]
 }
 function startup(){
   if(original.includes(values.start))return values.start
   return values.start==='overview'?'':Chat.initial()
 }
 function native(action,value){
   window.webkit.messageHandlers.symbio.postMessage({settingsAction:action,value})
 }
 const row=(name,detail,control)=>'<div class="pref-row"><div><b>'+html(name)+'</b>'+
   (detail?'<small>'+html(detail)+'</small>':'')+'</div>'+control+'</div>'
 const group=(title,content)=>'<section class="pref-section">'+(title?'<h2>'+html(title)+'</h2>':'')+
   '<div class="pref-group">'+content+'</div></section>'
 const toggle=(key,name,on=values[key])=>'<button class="pref-toggle" role="switch" data-pref="'+key+
   '" aria-checked="'+on+'" aria-label="'+html(name)+'"></button>'
 const select=(key,title,items,value=values[key])=>'<select aria-label="'+html(title)+'" data-pref="'+key+'">'+
   items.map(([k,name])=>'<option value="'+html(k)+'"'+(k===value?' selected':'')+'>'+html(name)+'</option>').join('')+'</select>'
 function general(){
   const start=[['last','上次使用的场景'],['overview','工作台总览'],...Object.entries(S.scenes).map(([k,s])=>[k,s.name])]
   return group('启动与窗口',
     row('启动时打开','启动后进入正式库。',select('start','启动时打开',start))+
     (desktop?row('显示主侧栏','也可以按 ⌘\\ 切换。',toggle('sidebar','显示主侧栏',sidebar)):'')+
     row('减少动态效果','减少工作台的动画与过渡效果。',toggle('motion','减少动态效果')))+
     group('关于','<div class="pref-row pref-brand"><img src="/symbio.svg" alt="" width="42" height="42">'+
       '<div><b>共生 · Symbio</b><small>人与智能，共同进化。</small></div><span>版本 '+html(S.version)+'</span></div>')
 }
 function shortcuts(){
   const commands=[
     ['常用操作',[['打开设置','⌘,'],['返回工作台','Esc'],['新建任务','⌘N'],['保存当前编辑','⌘S'],
       ['记录记忆','⇧⌘N'],['创建本地备份','⇧⌘B'],['DSH 核心','⌥⌘,']]],
     ['工作台与场景',[['工作台总览','⌘0'],...Object.values(S.scenes).map((s,i)=>[s.name,'⌘'+(i+1)]),
       ['添加组件','⇧⌘K'],['场景布局','⇧⌘L'],['搜索知识书架','⌘K']]],
     ['窗口',[['显示或隐藏侧栏','⌘\\'],['放大','⌘='],['缩小','⌘-'],['最小化','⌘M'],['关闭窗口','⌘W'],['退出共生','⌘Q']]]
   ]
   return '<div class="pref-search">'+icon('search',16)+'<input id="shortcutSearch" type="search" aria-label="搜索快捷键" placeholder="搜索操作或快捷键"></div>'+
     (desktop?group('',row('侧栏快捷键提示','只影响快捷键的显示。',toggle('hints','侧栏快捷键提示'))):'')+
     '<div id="shortcutList">'+commands.map(([label,keys])=>group(label,keys.map(([name,key])=>
       row(name,'','<kbd>'+html(key)+'</kbd>')).join(''))).join('')+'</div><p id="shortcutEmpty" hidden>没有匹配的快捷键。</p>'
 }
 function scenes(){
   const keys=Object.keys(S.scenes)
   const order=keys.map((k,i)=>{
     const name=html(S.scenes[k].name)
     const arrow=(step,label,disabled)=>'<button data-move="'+step+'" data-scene="'+k+'" aria-label="'+label+name+'"'+
       (disabled?' disabled':'')+'>'+icon('down',15)+'</button>'
     return '<div class="pref-row pref-scene">'+illustration(k)+'<span>'+name+'</span><kbd>⌘'+(i+1)+'</kbd>'+
       arrow(-1,'上移',!i)+arrow(1,'下移',i===keys.length-1)+'</div>'
   }).join('')
   return group('',row('总览中的场景','切换工作台首页的显示方式。',select('layout','场景显示方式',[['cards','卡片视图'],['list','列表视图']])))+
     '<section class="pref-section"><div class="ap-row"><h2>场景顺序</h2><button class="pref-link" id="resetOrder"'+
     (keys.join()===original.join()?' disabled':'')+'>恢复默认顺序</button></div>'+
     '<p>侧栏、工作台和数字快捷键会同步更新。各场景的组件布局保持不变。</p><div class="pref-group">'+order+'</div></section>'
 }
 function orderChanged(){
   if(panel?.open&&['scenes','shortcuts','general'].includes(page))render()
 }
 function reorder(keys){
   if(desktop)native('order',keys)
   else save('order',keys)
   window.SymbioDesktop.setSceneOrder(keys)
 }
 function layout(value){
   save('layout',value)
   listMode=value==='list'
   $('sceneTiles')?.classList.toggle('listview',listMode)
   document.querySelectorAll('[data-act="layout"]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.key===value))
 }
 function change(name,value){
   if(name==='layout')return layout(value)
   if(name==='sidebar'){
     sidebar=value
     native('sidebar',value)
     return
   }
   save(name,value)
   if(name==='motion')motion()
   if(name==='hints')desktopState()
 }
 function filter(input){
   const normalize=s=>s.toLowerCase().replace(/\s/g,'').replace(/command|cmd/g,'⌘').replace(/shift/g,'⇧').replace(/option|alt/g,'⌥')
   const q=normalize(input.value)
   let found=false
   for(const section of $('shortcutList').children){
     for(const row of section.querySelectorAll('.pref-row'))row.hidden=!normalize(row.textContent).includes(q)
     section.hidden=!section.querySelector('.pref-row:not([hidden])')
     if(!section.hidden)found=true
   }
   $('shortcutEmpty').hidden=found
 }
 function render(){
   for(const button of $('settingsCategories').querySelectorAll('button')){
     if(button.dataset.page===page)button.setAttribute('aria-current','page')
     else button.removeAttribute('aria-current')
   }
   const [title,,content]=pages[page]
   $('appearancePage').hidden=!!content
   $('preferencesPage').hidden=!content
   $('preferencesPage').innerHTML=content?'<h1>'+title+'</h1>'+content():''
 }
 function show(name){
   page=name
   render()
   panel.querySelector('.ap-scroll').scrollTop=0
 }
 function open(name){
   if(!S||!panel||panel.open||$('pop').open)return
   show(name||page)
   panel.showModal()
   desktopState()
 }
 function mount(){
   panel=$('appearance')
   $('openSettings').insertAdjacentHTML('afterbegin',icon('settings',17))
   $('openSettings').onclick=()=>open()
   $('closeSettings').onclick=()=>panel.close()
   panel.addEventListener('close',()=>desktopState())
   $('settingsCategories').innerHTML=Object.entries(pages).map(([id,[title,symbol]])=>
     (id==='scenes'?'<small>工作台</small>':'')+'<button data-page="'+id+'">'+icon(symbol,17)+title+'</button>').join('')
   panel.addEventListener('click',e=>{
     const button=e.target.closest('button')
     if(!button||button.disabled)return
     const {page:next,pref,move,scene:key}=button.dataset
     if(next)show(next)
     if(pref){
       const on=button.getAttribute('aria-checked')!=='true'
       change(pref,on)
       button.setAttribute('aria-checked',on)
     }
     if(button.id==='resetOrder')reorder(original)
     if(move){
       const keys=Object.keys(S.scenes),from=keys.indexOf(key),to=from+Number(move)
       if(from<0||!keys[to])return
       keys.splice(to,0,...keys.splice(from,1))
       reorder(keys)
       const target=panel.querySelector('[data-scene="'+key+'"][data-move="'+move+'"]')
       const focus=target.disabled?panel.querySelector('[data-scene="'+key+'"]:enabled'):target
       focus.focus({preventScroll:true})
     }
   })
   panel.addEventListener('change',e=>{
     if(e.target.matches('select[data-pref]'))change(e.target.dataset.pref,e.target.value)
   })
   panel.addEventListener('input',e=>{if(e.target.id==='shortcutSearch')filter(e.target)})
   window.addEventListener('keydown',e=>{
     if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&e.key===','){
       e.preventDefault()
       open()
     }
     if(panel.open)e.stopPropagation()
   },true)
 }
 document.addEventListener('DOMContentLoaded',mount)
 return {open,initial,startup,orderChanged,layout,get:name=>values[name],isOpen:()=>!!panel?.open,
   setSidebar(on){
     sidebar=!!on
     panel?.querySelector('[data-pref=sidebar]')?.setAttribute('aria-checked',sidebar)
   }}
})()
