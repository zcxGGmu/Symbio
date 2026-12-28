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
   notices:['通知','bell',notices],
   scenes:['场景与布局','grid',scenes],
   chat:['对话与模型','messages',conversation],
   storage:['数据与备份','database',storage]
 }
 const defaults={start:'last',layout:'cards',motion:false,hints:true,order:[],
   replies:true,taskSaved:true,due:false,duration:'5',sendKey:'enter',preview:false,backupDays:'0'}
 const choices={duration:['3','5','8'],sendKey:['enter','command'],layout:['cards','list'],backupDays:['0','7','14','30']}
 let values={...defaults},page='general',panel,sidebar=true,original=[]
 try{
   const saved=JSON.parse(localStorage.getItem(key))
   for(const k of Object.keys(defaults)){
     if(choices[k]&&!choices[k].includes(saved?.[k]))continue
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
 function notices(){
   return group('应用内提醒',
     row('后台回复','离开经典对话后，收到新回复时提醒。',toggle('replies','后台回复'))+
     row('任务保存','手动保存任务后显示确认。',toggle('taskSaved','任务保存'))+
     row('到期复查','启动时提醒正式库中今天到期和逾期的任务数量。',toggle('due','到期复查')))+
     group('显示方式',row('停留时间','适用于上面的应用内提醒。',select('duration','停留时间',choices.duration.map(n=>[n,n+' 秒'])))+
       row('测试通知','提醒只出现在共生窗口内。','<button class="pref-action" id="testNotice">发送测试通知</button>'))+
     '<p class="pref-note">错误提示、撤销操作和需要确认的请求会始终显示。</p>'
 }
 let noticeTimer
 function notify(kind,text){
   if(kind&&!values[kind])return
   const duration=Number(values.duration)*1000
   if(!panel?.open){toast(text,duration);return}
   clearTimeout(noticeTimer)
   $('prefNotice').textContent=text
   noticeTimer=setTimeout(()=>$('prefNotice').textContent='',duration)
 }
 function conversation(){
   return '<section class="pref-section"><div class="ap-row"><h2>DSH 核心</h2>'+
     '<button class="pref-link" id="checkModels">重新检测</button></div>'+
     '<div id="prefModels"><p>正在读取本机配置…</p></div></section>'+
     group('经典对话',
       row('发送消息','Shift + Enter 始终换行。',select('sendKey','发送消息',[['enter','Enter'],['command','⌘ + Enter']]))+
       row('每次发送前预览','核对本轮消息、指令和上下文后再发送。',toggle('preview','每次发送前预览')))+
     '<p class="pref-note">附带引用或服务变更时仍需确认。原生 DSH 输入框沿用自己的发送方式。</p>'
 }
 async function loadModels(){
   const target=$('prefModels'),refresh=$('checkModels')
   refresh.disabled=true
   target.innerHTML='<p>正在读取本机配置…</p>'
   try{
     const catalog=await api('modelCatalog')
     if(!target.isConnected)return
     target.innerHTML='<div>'+routeCard(catalog.runtime)+'</div><div class="modelPanel" id="settingsModelPanel"></div>'+
       '<p>测试连接会向模型发送固定测试句，可能消耗少量额度。</p>'
     const root=$('settingsModelPanel')
     modelPanel(root,catalog)
     if(catalog.managed){
       root.insertAdjacentHTML('beforeend','<div><button>测试远程连接</button></div><small role="status"></small>')
       const button=root.querySelector('button'),status=root.querySelector('small')
       button.onclick=async()=>{
         button.disabled=true
         status.textContent='正在测试连接…'
         try{const r=await api('probe');status.textContent=r.model+' 连接测试通过。'}
         catch(e){status.textContent=e.message}
         finally{button.disabled=false}
       }
     }
   }catch(e){
     target.innerHTML='<div class="pref-disconnected">'+icon('messages',21)+
       '<div><b>暂未连接 DSH</b><p></p><small>在 DeepSeek Harness 桌面版登录并选择模型，然后点「重新检测」。</small></div></div>'
     target.querySelector('p').textContent=e.message
   }finally{refresh.disabled=false}
 }
 function sendKey(e){
   return e.key==='Enter'&&!e.shiftKey&&!e.altKey&&!e.isComposing&&e.keyCode!==229&&
     (values.sendKey==='enter'||e.metaKey||e.ctrlKey)
 }
 async function remind(due){
   const messages=[]
   if(due&&values.due)messages.push('有 '+due+' 项任务今天到期或已逾期。')
   if(values.backupDays!=='0'){
     try{
       const {recent}=await api('backupList',{},false)
       if(!recent.length||Date.now()-recent[0].modified>=Number(values.backupDays)*86400000)
         messages.push('建议在「设置 → 数据与备份」备份正式库。')
     }catch{messages.push('无法读取正式库的备份记录。')}
   }
   if(messages.length)notify(null,messages.join(' '))
 }
 function storage(){
   const zone=practice?'练习区':'正式库'
   const summary=S.tasks.length+' 项任务 · '+S.memories.length+' 条记忆 · '+S.letters.length+' 次协作'
   return group('当前资料区',row(zone,summary,desktop?
     '<button class="pref-action" data-folder="'+(practice?'practice':'data')+'">在访达中打开</button>':''))+
     '<section class="pref-section"><h2>本地备份</h2><div class="pref-group">'+
     row('备份'+zone,'仅包含已经保存的记录，创建后自动校验。','<button id="createBackup" class="pref-action primary">立即备份</button>')+
     row('备份提醒','启动时检查正式库最近一次备份的时间。',select('backupDays','备份提醒',choices.backupDays.map(n=>[n,n==='0'?'不提醒':n+' 天未备份'])))+
     '</div><p id="backupResult" role="status"></p>'+
     '<p>备份 ZIP 存放在同一磁盘，未加密，包含本区已保存的原书和私人批注。视频仅备份工程记录和版本。请将「内容视频」下的「样片」「成片」子目录（含字幕和封面）、原始素材、口播和发布包另存至可信磁盘。</p></section>'+
     '<section class="pref-section"><div class="ap-row"><h2>最近备份</h2>'+
     '<button class="pref-link" id="refreshBackups">刷新</button></div><div id="backupList">正在读取…</div></section>'
 }
 function bytes(size){
   const unit=size>=1048576?1048576:size>=1024?1024:1
   return (size/unit).toFixed(unit===1?0:1)+(unit===1?' B':unit===1024?' KB':' MB')
 }
 function backupState(){
   if(!$('createBackup'))return
   $('createBackup').disabled=backingUp
   $('createBackup').textContent=backingUp?'正在备份…':'立即备份'
 }
 async function listBackups(){
   const target=$('backupList'),refresh=$('refreshBackups')
   refresh.disabled=true
   backupState()
   try{
     const result=await api('backupList')
     if(!target.isConnected)return
     const summary=result.count?'共 '+result.count+' 份 · '+bytes(result.size)+(result.count>5?' · 显示最近 5 份':''):'当前资料区还没有本地备份。'
     target.innerHTML='<div class="pref-group">'+row(summary,result.directory,
       desktop&&result.count?'<button class="pref-link" data-folder="backups">打开备份文件夹</button>':'')+
       result.recent.map(file=>row(new Date(file.modified).toLocaleString('zh-CN',{hour12:false}),file.name,
         '<span class="pref-bytes">'+bytes(file.size)+'</span>')).join('')+'</div>'
   }catch(e){target.textContent=e.message}
   finally{refresh.disabled=false}
 }
 async function backup(){
   const task=createBackup()
   backupState()
   $('backupResult').textContent=''
   let message
   try{
     const result=await task
     message=result?'备份已创建并通过校验，共 '+result.count+' 份文件。':'已取消备份。'
   }catch(e){message='备份失败。'+e.message}
   if(panel.open&&page==='storage'){
     $('backupResult').textContent=message
     await listBackups()
   }else notify(null,message)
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
   if(page==='chat')loadModels()
   if(page==='storage')listBackups()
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
   panel.addEventListener('close',()=>{
     clearTimeout(noticeTimer)
     $('prefNotice').textContent=''
     desktopState()
   })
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
     if(button.id==='testNotice')notify(null,'这是一条测试通知，将在 '+values.duration+' 秒后消失。')
     if(button.id==='checkModels')loadModels()
     if(button.id==='createBackup')backup()
     if(button.id==='refreshBackups')listBackups()
     if(button.dataset.folder&&desktop)native('folder',button.dataset.folder)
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
     if(e.target.matches('select[data-pref]')){
       change(e.target.dataset.pref,e.target.value)
       if(e.target.dataset.pref==='sendKey')Chat.updateSendKey()
     }
   })
   panel.addEventListener('input',e=>{if(e.target.id==='shortcutSearch')filter(e.target)})
   window.addEventListener('keydown',e=>{
     if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&e.key===','){
       e.preventDefault()
       open()
     }
     if(panel.open&&!$('pop').open)e.stopPropagation()
   },true)
 }
 document.addEventListener('DOMContentLoaded',mount)
 return {open,initial,startup,orderChanged,layout,notify,sendKey,remind,get:name=>values[name],isOpen:()=>!!panel?.open,
   setSidebar(on){
     sidebar=!!on
     panel?.querySelector('[data-pref=sidebar]')?.setAttribute('aria-checked',sidebar)
   }}
})()
