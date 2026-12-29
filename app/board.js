'use strict'
const Board=(()=>{
 const compact=matchMedia('(max-width: 899px)')
 const records=new Map(),frames=new Map()
 const catalog={
  native:['AI 会话','在 DSH 原生会话和 Codex 之间切换，分别保留历史和草稿。','M5 4h14a2 2 0 012 2v10a2 2 0 01-2 2H9l-6 4V6a2 2 0 012-2ZM7 9h10M7 13h6'],
  work:['工作区','任务、材料、起草、验收与工作流。','M4 5h16v15H4zM8 3v4M16 3v4M8 11l2 2 5-4M8 16h8'],
  note:['便笺','随手记录素材和想法，本机自动保存。','M4 3h16v12l-6 6H4zM14 21v-6h6M8 8h8M8 12h5'],
  steps:['场景清单','从本场景的流程开始，也可添加自己的步骤。','M3 6l2 2 4-5M12 6h9M3 14l2 2 4-5M12 14h9M12 20h9'],
  memory:['长期记忆','查看生效条目、待审候选，选取内容放进对话。','M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5'],
  goals:['场景目标','记录和查看本场景希望实现的目标。','M20 12a8 8 0 11-8-8M16 12a4 4 0 11-4-4M12 12l8-8m-3 0h3v3'],
  mail:['协作箱','接收、处理和追踪跨场景授权摘要。','M3 6h18v13H3zM3 7l9 7 9-7'],
  due:['到期复查','按时间列出待复查的任务。','M12 7v5l4 2M21 12a9 9 0 11-18 0 9 9 0 0118 0'],
  overview:['场景概览','汇总在办事项、记忆和跨场景协作。','M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z'],
  growth:['成长记录','检查反复出现的问题和调整建议。','M12 21V11M12 15C5 15 3 11 3 6c7 0 9 4 9 9ZM12 11c0-6 4-8 9-8 0 5-2 8-9 8Z'],
  classic:['经典对话','保留 3.1 的历史、受授权约束的引用和回复转任务。','M3 11a9 9 0 119 10M3 5v6h6M12 7v5l4 2']
 }
 for(let n=2;n<=4;n++)catalog['note'+n]=['便笺 '+n,...catalog.note.slice(1)]
 const paths={add:'M12 5v14M5 12h14',layout:'M3 4h18v16H3zM14 4v16M14 12h7',expand:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',fold:'M4 9h5V4M15 4v5h5M20 15h-5v5M9 20v-5H4',cross:'M6 6l12 12M6 18 18 6',menu:'M5 12h.3M12 12h.3M19 12h.3',back:'M4 10h10a6 6 0 010 12h-3M9 5l-5 5 5 5',lock:'M5 10h14v11H5zM8 10V7a4 4 0 018 0v3',reload:'M20 6v5h-5M20 11a8 8 0 10-2 7',extract:'M5 4h10v5M5 4v14h4M10 9h10v12H10z'}
 const glyph=(k,size=16)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(k==='menu'?3.3:1.7)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(catalog[k]?.[2]||paths[k])+'"/></svg>'
 const control=(a,k,label,symbol='',cls='')=>'<button type="button" data-board="'+a+'" data-k="'+k+'" title="'+html(label)+'" aria-label="'+html(label)+'" class="bc '+cls+'">'+(symbol?glyph(symbol):'')+(cls.includes('only')?'':'<span>'+html(label)+'</span>')+'</button>'
 const research=()=>scene==='review'&&Review.active()&&Review.scope()==='knowledge'
 const nativeKey=()=>research()?scope()+'/knowledge':scope()
 const panelScene=()=>research()?'knowledge':scene
 const knowledgeCodex=()=>AiPanel.active('knowledge',practice)
 const nativeTitle=k=>k==='knowledge'?'知识收集':sc(k)
 const scope=()=>scene?(practice?'test':'main')+'/'+scene:''
 const panel=k=>$('p-'+k)
 const size=()=>compact.matches?'small':'wide'
 const keyTitle=k=>k==='work'?({home:'工作区',edit:'任务编辑',rules:'长期记忆',mail:'协作箱',grow:'成长记录'}[view]||'工作区'):catalog[k][0]
 const enabled=k=>!!rec?.b.wide.some(r=>r[0]===k)
 let mounted=null
 const isCodex=()=>!!(mounted?.codex&&mounted.key===nativeKey())
 const backendName=()=>isCodex()?'Codex':'DSH'
 let rec=null,serial=0,opening=null,full='',drag=null,editing=false
 function mark(r){
   if(r!==rec||!$('boardStatus'))return
   const el=$('boardStatus')
   el.textContent=r.error?'保存失败':r.pending||r.saving?'保存中…':r.b.rev?'已存本机':'本机布局'
   el.className=r.error?'fault':''
   el.title=r.error||'布局与便笺按场景保存在本机'
 }
 async function flush(r){
   clearTimeout(r.timer)
   if(r.saving||!r.pending)return
   r.saving=true;mark(r)
   try{
     while(r.pending){
       r.pending=false
       const v=await api('boardSave',{board:structuredClone(r.b),scene:r.b.scene,practice:r.b.practice},r.b.practice)
       r.b.rev=v.rev;r.error=''
     }
   }catch(e){r.error=e.message;r.pending=true;toast(e.message)}
   finally{r.saving=false;mark(r)}
 }
 function save(r=rec,delay=0){
   r.pending=true;clearTimeout(r.timer);mark(r)
   if(delay)r.timer=setTimeout(()=>flush(r),delay)
   else flush(r)
 }
 function undoPoint(){
   const {wide,small,locked}=rec.b
   rec.history.push(structuredClone({wide,small,locked}))
   if(rec.history.length>40)rec.history.shift()
 }
 function follow(where){
   const id=++serial,next=scope(),on=!!scene&&where!=='help'
   opening=null
   Review.route(where)
   Maker.route(where)
   Invest.route(where)
   BookDesk.route(where)
   if(rec?.pending)flush(rec)
   if(drag)endDrag(null,true)
   if(full)expand('')
   if(!on||rec?.key!==next){rec=null;editing=false}
   $('boardbar').hidden=!on
   document.body.classList.toggle('arranged',on)
   const workbench=on&&[Invest,Maker,BookDesk].find(module=>module.active())
   document.body.classList.toggle('component-board',on&&!workbench&&!(scene==='review'&&Review.active()))
   $('studio').className=on?'canvas':''
   $('studio').querySelectorAll('.widget').forEach(el=>el.hidden=on||el.id!=='p-work')
   hidePanel()
   if(!on){Chat.follow(where,false);return}
   if(workbench){
     rec=null;editing=false;Chat.follow(where,false)
     $('studio').hidden=true;$('boardbar').hidden=true
     workbench.open()
     return
   }
   function show(r){
     if(id!==serial||scope()!==next)return
     rec=r;records.set(next,r)
     draw(true)
     if(where!=='home'){
       if(!enabled('work'))expand('work')
       else if(compact.matches)jump('work')
     }
   }
   if(records.has(next))show(records.get(next))
   else{
     Chat.follow(where,false)
     $('boardbar').innerHTML='<small>正在打开'+html(sc(scene))+'…</small>'
     opening=api('boardOpen',{scene}).then(b=>show({key:next,b,history:[]})).catch(e=>{
       if(id!==serial)return
       rec=null
       $('boardbar').textContent=e.message;panel('work').hidden=false
     })
   }
 }
 async function shortcut(name){
   if(!['catalog','layout'].includes(name))return
   const id=serial
   if(opening)await opening
   if(id!==serial||rec?.key!==scope()||$('boardbar').hidden||$('pop').open||busy)return
   return action(name,'')
 }
 function toolbar(){
   if(Review.active()){Review.toolbar();return}
   $('boardbar').innerHTML='<div class="boardName">'+(['media','video'].includes(scene)?'<button class="bc" id="makerBack">返回创作页</button>':'')+(scene==='invest'?'<button class="bc" id="investBack">返回投资终端</button>':'')+(scene==='review'?'<button class="bc" data-rv="library">复盘笔记</button>':'')+'<b>'+html(sc(scene))+'</b><span class="boardContext">组件画布</span><button id="boardStatus" data-board="retry"></button></div><div class="boardActions">'+
    (compact.matches?control('jump','work','工作区','work'):'')+
    (editing?control('undo','','撤销','back'):'')+
    control('catalog','','添加组件','add','prominent')+
    (editing?control('done','','完成','','prominent'):control('layout','',rec.b.locked?'已锁定':'布局',rec.b.locked?'lock':'layout'))+'</div>'
   if($('investBack'))$('investBack').onclick=()=>Invest.back()
   if(scene==='read'&&BookDesk.available()){
     $('boardbar').querySelector('.boardName').insertAdjacentHTML('afterbegin','<button class="bc" id="booksBack">返回阅读工作台</button>')
     $('booksBack').onclick=BookDesk.back
   }
   if($('makerBack'))$('makerBack').onclick=()=>Maker.back()
   mark(rec)
 }
 function build(k){
   let el=panel(k)
   if(!el){
     el=document.createElement('section');el.id='p-'+k;el.className='widget'
     el.innerHTML='<div class="widgetBody"></div>'
     $('studio').append(el)
   }
   if(!el.dataset.k){
     el.dataset.k=k
     el.insertAdjacentHTML('afterbegin','<div class="widgetHead"></div>')
     el.insertAdjacentHTML('beforeend','<button class="sizer" title="拖动调整大小" aria-label="调整'+keyTitle(k)+'大小" data-board="tune" data-k="'+k+'"></button>')
   }
   return el
 }
 function header(k){
   const el=panel(k),wide=full===k
   let extras=''
   if(k==='native'&&research()){
     const tools=isCodex()?'':control('extract','','整理成笔记')+control('reload','','重新连接 DSH','reload','only')
     el.firstElementChild.innerHTML='<div class="rv-dsh-head">'+glyph('native',17)+'<b>自我复盘</b><span>知识收集 · '+backendName()+'</span>'+(isCodex()?'':'<i id="nativeLamp"></i>')+'<span id="rvFolderContext" class="rv-context" hidden></span><span id="kdLookup" role="status"></span></div><div class="panelTools">'+tools+control('expand',k,wide?'还原会话':'展开会话',wide?'fold':'expand','only')+'<button class="bc only" title="收起会话" aria-label="收起会话" data-rv="chat">'+glyph('cross')+'</button></div>'
     Review.context?.()
     return
   }
   const name=k==='native'?(isCodex()?'Codex':'DSH 原生会话'):keyTitle(k)
   const light=k==='native'&&!isCodex()?'<i id="nativeLamp" title="DSH Web"></i>':''
   if(k==='native')extras=control('quote','','引用')+(isCodex()?'':control('extract','','摘取')+control('reload','','重新连接 DSH','reload','only'))
   if(k==='native'&&Review.active()){
     el.firstElementChild.innerHTML='<div class="rv-dsh-head">'+glyph('native',17)+'<b>自我复盘</b>'+light+'<span>'+name+'</span><button data-rv="talk" id="rvContext" class="rv-context" hidden></button></div><div class="panelTools">'+extras+control('expand',k,wide?'还原会话':'展开会话',wide?'fold':'expand','only')+'<button class="bc only" aria-label="关闭会话面板" title="关闭会话面板" data-rv="chat">'+glyph('cross')+'</button></div>'
     Review.context?.()
     return
   }
   if(k==='work'&&view!=='home')extras=control('return','','返回场景')
   if(k.startsWith('note'))extras='<small class="noteLength">'+(rec.b.notes[k]||'').length+' 字</small>'
   el.firstElementChild.innerHTML='<div class="moveZone" title="拖动组件"><span class="grip"></span>'+glyph(k,17)+'<b>'+name+'</b>'+light+'</div><div class="panelTools">'+
    (editing&&!wide?control('remove',k,'移除'+name,'cross','only'):extras)+
    control('expand',k,(wide?'还原':'展开')+name,wide?'fold':'expand','only')+
    control('tune',k,name+'设置','menu','only')+'</div>'
 }
 function draw(refresh=false){
   if(!rec)return
   toolbar()
   if(Review.active()){
     editing=false
     Chat.follow(view,false)
     Review.render()
     showReviewChat()
     return
   }
   $('studio').classList.toggle('locked',rec.b.locked)
   $('studio').classList.toggle('editing',editing)
   if(!enabled('native'))hidePanel()
   for(const k of Object.keys(catalog)){
     if(!enabled(k)){if(panel(k))panel(k).hidden=true;continue}
     const el=build(k);el.hidden=false
     if(k==='native'){mount();continue}
     header(k)
     if(!['work','classic'].includes(k))fill(k)
   }
   Chat.follow(view,enabled('classic'))
   position(rec.b[size()])
   if(refresh)document.querySelectorAll('#main,.widgetBody').forEach(x=>x.scrollTop=0)
 }
 function nativeVisible(){
   if(Invest.active())return !$('studio').hidden
   return Review.active()?Review.chatOpen():enabled('native')
 }
 function investChat(show){
   if(!Invest.active())return
   $('studio').hidden=!show
   panel('native').hidden=!show
   if(!show){hidePanel();return}
   mount()
 }
 // The secondary toolbar, guide, research path and ticker can all change
 // independently of the window, including while the 840px viewport scrolls.
 let releaseDrawer
 function trackDrawer(){
   const viewport=$('investmentViewport'),terminal=$('investment').shadowRoot.querySelector('.terminal')
   const style=$('studio').style
   function fit(){
     const bounds=viewport.getBoundingClientRect()
     const start=Array.from(terminal.querySelectorAll(':scope > :is(nav,.mist-guide,.mist-path)')).at(-1)
     const end=terminal.querySelector(':scope > footer')
     style.setProperty('--invest-start',Math.max(bounds.top,start?.getBoundingClientRect().bottom||0)+'px')
     style.setProperty('--invest-end',Math.max(0,innerHeight-(end?.getBoundingClientRect().top??innerHeight))+'px')
   }
   const size=new ResizeObserver(fit)
   function bind(){
     size.disconnect()
     size.observe(viewport)
     for(const strip of terminal.querySelectorAll(':scope > :is(nav,.mist-guide,.mist-path,footer)'))size.observe(strip)
     fit()
   }
   const children=new MutationObserver(bind)
   children.observe(terminal,{childList:true})
   viewport.addEventListener('scroll',fit)
   bind()
   return ()=>{
     size.disconnect()
     children.disconnect()
     viewport.removeEventListener('scroll',fit)
     style.removeProperty('--invest-start')
     style.removeProperty('--invest-end')
   }
 }
 function investHeader(){
   releaseDrawer??=trackDrawer()
   const head=build('native').firstElementChild
   const tools=isCodex()?'':control('reload','','重新连接 DSH','reload','only')
   head.innerHTML='<b>✦　'+backendName()+(isCodex()?'':'　<i id="nativeLamp"></i>')+'</b><div class="panelTools"><button class="bc" id="investQuote">引用当前页</button>'+tools+'<button class="bc only" id="investClose" aria-label="关闭投资会话">'+glyph('cross')+'</button></div>'
   $('investQuote').onclick=()=>Invest.preview()
   $('investClose').onclick=()=>investChat(false)
 }
 function insertInvest(text){
   if(!Invest.active()||!nativeVisible())throw Error('请先打开投资会话。')
   insertText(text,true)
 }
 function showReviewChat(){
   const restore=Daily.bookmark()
   const visible=Review.chatOpen()
   if(full)expand('')
   panel('native').hidden=!visible
   $('studio').classList.toggle('rv-split',visible)
   if(visible){
     build('native');mount()
   }else hidePanel()
   if(research())Knowledge.syncReading()
   restore()
 }
 function position(rows){
   let y0=0
   for(const [k,x,y,w,h] of rows){
     const el=panel(k)
     el.style.gridColumn=(x+1)+' / span '+w
     el.style.gridRow=((compact.matches?y0:y)+1)+' / span '+h
     y0+=h
   }
 }
 function fill(k){
   const box=panel(k).querySelector('.widgetBody'),b=rec.b,s=S.scenes[scene]
   const link=(a,t,v='')=>button(a,t,v,'link')
   const tasks=scoped(S.tasks),due=tasks.filter(t=>t.due&&t.due<=S.today&&progress(t)).sort((a,b)=>a.due.localeCompare(b.due))
   if(k.startsWith('note')){
     const r=rec
     box.innerHTML='<textarea class="sheetNote" spellcheck="false" maxlength="16000" aria-label="'+keyTitle(k)+'内容" placeholder="'+html(s.fields[0])+'…"></textarea>'
     const n=box.firstChild;n.value=b.notes[k]||''
     n.oninput=()=>{b.notes[k]=n.value;panel(k).querySelector('.noteLength').textContent=n.value.length+' 字';save(r,260)}
     return
   }
   if(k==='steps'){
     const items=b.checks.length?b.checks:s.steps.map(t=>[t,false])
     box.innerHTML='<div class="line"><small>'+items.filter(x=>x[1]).length+' / '+items.length+' 已完成</small>'+control('addStep','','增加一步','add')+'</div>'+
       items.map(([t,on],i)=>'<div class="todo"><label><input type="checkbox" data-step="'+i+'" '+(on?'checked':'')+'><span>'+html(t)+'</span></label>'+control('step',String(i),'编辑步骤','menu','only')+'</div>').join('')
     return
   }
   if(k==='memory'||k==='goals'){
     const goals=k==='goals',rows=scoped(S.memories).filter(m=>goals?m.kind==='目标':true)
     box.innerHTML='<div class="line">'+link('rules','查看全部 · '+rows.length)+link('addmem',goals?'＋ 记录目标':'＋ 记录记忆',goals?'目标':'')+'</div>'+
      rows.map(m=>'<div class="miniEntry">'+tag(m.effective,m.active?'quiet':'warm')+' '+html(m.topic)+'<p>'+html(m.rule)+'</p>'+(m.active?control('citeMemory',m.id,'引用到会话'):'')+'</div>').join('')+
      (!rows.length?empty(goals?'写下希望看到的变化和判断标准。':'你批准的经验可以在这里引用。'):'')
     return
   }
   if(k==='due')box.innerHTML=due.map(item).join('')||empty('暂无到期任务。在任务里设置复查日。')
   if(k==='overview')box.innerHTML=summaryBar(tasks,due)
   if(k==='mail')box.innerHTML=link('mail','打开协作箱 →')+(mailList().map(t=>'<div class="miniEntry">'+tag(t.effective)+' '+html(t.purpose)+'</div>').join('')||empty('还没有跨场景移交。'))
   if(k==='growth')box.innerHTML=link('grow','查看成长记录 →')+(scoped(S.patterns).map(t=>'<div class="miniEntry">'+html(t.topic)+' · '+t.count+' 次<p>'+html(t.rule)+'</p></div>').join('')||empty('在独立任务中标注重复出现的问题，即可积累改进建议。'))
 }

 function lamp(f){
   if(f.el.hidden||f.key!==nativeKey()||!$('nativeLamp'))return
   $('nativeLamp').className=f.online?'online':''
   $('nativeLamp').title=f.online?(f.runtime?.model?'面板默认 · '+f.runtime.model:'DSH')+' · '+(f.id?f.id.slice(-8):'新会话'):'未连接'
 }
 function hidePanel(){
   releaseDrawer?.();releaseDrawer=null
   mounted=null
   AiPanel.hide()
   for(const f of frames.values()){
     if(!f.el.hidden)f.last=Date.now()
     f.el.hidden=true;f.extractUntil=0
   }
 }
 // Pin asynchronous callbacks to this visit, even when the same scene is reopened.
 function live(s){
   return !!s&&mounted===s&&s.key===nativeKey()&&nativeVisible()&&!panel('native').hidden
 }
 function insertText(text,dshLabel=false){
   if(!live(mounted)||isCodex()!==AiPanel.active(panelScene(),practice))throw Error('会话已切换，请重新选择。')
   if(isCodex()){
     if(dshLabel&&!confirm('当前后端是 Codex。确认只填入 Codex 草稿，暂不发送？'))throw Error('已取消填入。')
     if(AiPanel.insert(panelScene(),practice,text)===false)throw Error('无法填入 Codex 草稿，请检查当前会话。')
     return
   }
   const f=frames.get(nativeKey())
   if(!f||f.el.hidden)throw Error('请先打开 DSH 原生会话。')
   post(f,'insert',{text})
 }
 function backendMenu(f,anchor){
   const s=mounted
   if(!live(s)||s.codex||busy||frames.get(s.key)!==f||f.el.hidden)return
   AiPanel.backendMenu(f.el,anchor,'dsh',()=>toCodex(s,f).catch(e=>toast(e.message)),restore=>{
     if(f.online&&f.hasPicker)post(f,'backendClosed',{restore:restore&&live(s)})
   })
 }
 async function toCodex(s,f){
   if(!live(s)||s.codex||busy||frames.get(s.key)!==f||f.el.hidden)return
   const status=await api('nativeStatus',{scene:f.scene},f.practice)
   if(!live(s)||busy||frames.get(s.key)!==f||f.el.hidden)return
   if(status.busy||status.warning)throw Error('请等待 DSH 回复并同步完成后再切换。')
   if(f.draft&&!confirm('未发送的内容将留在当前 DSH 面板，不会转交给 Codex。确认切换？'))return
   if(research()&&Knowledge.confirming())throw Error('请先完成当前知识操作的确认。')
   if(AiPanel.select(f.scene,practice,'codex')){mount();return true}
 }
 function toDsh(s){
   if(!live(s)||!s.codex)return false
   if(research()&&Knowledge.confirming()){toast('请先完成当前知识操作的确认。');return false}
   if(!AiPanel.select(panelScene(),practice,'dsh'))return false
   mounted=null;mount();return true
 }
 async function chooseKnowledge(backend){
   const s=mounted
   if(!research()||!live(s))throw Error('请先打开知识会话。')
   if(backend!==backendName()){
     const changed=s.codex?toDsh(s):await toCodex(s,frames.get(s.key))
     if(!changed)return false
   }
   const visit=mounted
   if(isCodex())await AiPanel.ready()
   else{
     const frame=frames.get(visit.key)
     for(let i=0;i<100&&live(visit)&&frame&&!frame.online;i++)await new Promise(done=>setTimeout(done,100))
   }
   if(!research()||!live(visit)||backend!==backendName())throw Error('会话已切换，请重新核对研究问题。')
   return true
 }
 function mount(){
   const key=nativeKey()
   if(!isCodex()||!AiPanel.active(panelScene(),practice)){
     const s=mounted={key,codex:false}
     s.codex=AiPanel.mount({box:$('nativeBox'),scene:panelScene(),practice,
       onSwitch:()=>toDsh(s),
       onExtract:(text,reading)=>{
         if(!live(s)||!s.codex||!AiPanel.active(panelScene(),practice))return
         if(!research())return capture({text,id:'',backend:'codex'})
         const doc=Knowledge.reading()
         if(!Knowledge.canOrganize(doc))return toast('请先打开有效原文或报告，保存草稿后再整理。')
         if(reading){
           if(reading.id!==doc.id||reading.version!==doc.version||reading.epoch!==(doc.epoch||1))
             return toast('当前材料或版本与这条回复不符，请回到提问时的原文。')
         }else if(!confirm('这条回复没有关联单篇原文。要与当前材料一起整理，并手动核对出处吗？'))return
         try{Knowledge.organize(text,reading)}catch(err){toast(err.message)}
       }
     })
     if(!s.codex)AiPanel.hide()
   }
   if(Invest.active())investHeader();else header('native')
   for(const [id,f] of frames)if(id!==key||isCodex()){f.el.hidden=true;f.extractUntil=0}
   if(research())Knowledge.syncReading()
   if(isCodex())return
   if(frames.has(key)){
     const f=frames.get(key)
     f.el.hidden=false;f.last=Date.now();lamp(f)
     return
   }
   const el=document.createElement('div')
   el.className='frameSlot'
   $('nativeBox').append(el)
   const f={key,scene:research()?'knowledge':scene,practice,el,last:Date.now(),online:false}
   frames.set(key,f)
   el.innerHTML='<div class="startup"><span class="pulse"></span>正在打开 '+html(nativeTitle(f.scene))+' 的 DSH 原生会话…</div>'
   // Preserve access to Codex during DSH startup, on failure or on older Web clients.
   el.insertAdjacentHTML('beforeend','<div class="cx-fallback">'+AiPanel.switcher('dsh')+'</div>')
   const fallback=el.querySelector('.cx-fallback button')
   fallback.onclick=()=>{if(!f.hasPicker)backendMenu(f,fallback)}
   const fail=err=>{
     if(!el.isConnected)return
     f.online=false;lamp(f)
     f.frame?.remove()
     f.frame=null
     el.querySelector('.startup').innerHTML=html(err.message)+'<br>'+control('reload','','重新连接','reload')
   }
   api('nativeOpen',{scene:f.scene},practice).then(x=>{
     if(!el.isConnected||x.scene!==f.scene||x.practice!==f.practice)return
     f.origin=x.origin;f.runtime=x.runtime;f.revision=x.revision;f.modelNotice=x.modelNotice
     const iframe=document.createElement('iframe')
     f.frame=iframe
     iframe.title=nativeTitle(f.scene)+' · DeepSeek Harness 原生会话'
     iframe.setAttribute('allow','clipboard-write')
     iframe.src=x.path
     el.prepend(iframe)
     f.timeout=setTimeout(()=>{if(!f.online)fail(Error('原生面板未能就绪，请重新连接。'))},25000)
   }).catch(fail)
 }
 function post(f,event,payload={}){
   if(!f?.online)throw Error('请先打开 DSH 原生会话。')
   f.frame.contentWindow.postMessage({type:'symbio-panel',scene:f.scene,event,...payload},f.origin)
 }
 addEventListener('symbio-appearance',()=>{
   for(const f of frames.values())if(f.online)post(f,'appearance',Appearance.current())
 })
 addEventListener('message',e=>{
   const v=e.data
   if(!v||v.type!=='symbio-native')return
   const f=[...frames.values()].find(x=>x.origin===e.origin&&x.frame?.contentWindow===e.source&&v.scene===x.scene)
   if(!f)return
   if(v.event==='draft'){f.draft=!!v.draft;return}
   if(v.event==='ready'){
     clearTimeout(f.timeout)
     f.el.querySelector('.startup')?.remove()
     if(!f.online&&f.modelNotice&&f.key===nativeKey()&&!f.el.hidden)toast(f.modelNotice)
     f.online=true;f.id=v.id;lamp(f)
     post(f,'appearance',Appearance.current())
     if(f.scene==='knowledge'&&f.key===nativeKey())Knowledge.syncReading()
     return
   }
   if(v.event==='backendAttached'&&f.online&&typeof v.attached==='boolean'){
     f.hasPicker=v.attached
     f.el.classList.toggle('has-picker',f.hasPicker)
     return
   }
   if(f.el.hidden||f.key!==nativeKey()||!nativeVisible())return
   if(v.event==='backendMenu'&&f.online&&f.hasPicker){
     const a=v.anchor
     if(a&&[a.left,a.top,a.bottom].every(Number.isFinite)&&a.left>=0&&a.top>=0&&
        a.left<f.el.clientWidth&&a.bottom>a.top&&a.bottom<=f.el.clientHeight+1)
       backendMenu(f,{left:a.left,top:a.top,bottom:a.bottom})
     return
   }
   if(v.event==='error')toast(v.message)
   if(v.event==='inserted')toast('已放入 DSH 输入框，请核对后再发送。')
   if(v.event==='extract'&&f.extractUntil>Date.now()){
     f.extractUntil=0
     if(research()){
       if(!v.text)return toast('请选中会话中需要保留的文字，或等待完整回复。')
       if(!Knowledge.canOrganize(f.extractDoc))return toast('阅读内容已变化，请重新选择。')
       Knowledge.organize(v.text);return
     }
     capture({text:v.text,id:v.id})
   }
 })
 setInterval(async()=>{
   for(const f of frames.values()){
     if(!f.online)continue
     try{
       const status=await api('nativeStatus',{scene:f.scene},f.practice)
       if(frames.get(f.key)!==f)continue
       if(f.el.hidden||f.key!==nativeKey()||!nativeVisible()){
         if(mounted?.key!==f.key&&!status.busy&&!status.warning&&f.draft===false&&Date.now()-f.last>240000){
           f.el.remove();frames.delete(f.key);continue
         }
       }else f.last=Date.now()
       if(!status.online){
         f.online=false;f.hasPicker=false
         f.el.classList.remove('has-picker')
         f.el.insertAdjacentHTML('beforeend','<div class="startup">DSH 服务已退出。'+control('reload','','重新连接')+'</div>')
       }
       if(status.warning)toast('原生会话同步失败，请检查本机磁盘。')
       else if(status.changed&&!f.el.hidden&&nativeKey()===f.key&&!f.notified){
         f.notified=true
         toast('模型配置已更新，点面板右上角的刷新按钮重新连接 DSH。')
       }else if(!status.changed)f.notified=false
       lamp(f)
     }catch{}
   }
 },14000)
 function capture(v){
   if(!v.text){toast('请先选中想保留的文字，再点「摘取」。');return}
   const origin=mounted,from='共生 · '+sc(scene)+' · '+(v.backend==='codex'?'Codex':'原生 DSH '+String(v.id||'').slice(-8))
   modal('<div class="stack"><h2>摘取到'+html(sc(scene))+'</h2><small>'+html(from)+' · 请核对内容后保存</small>'+
    select('saveKind','保存为',[...(scene==='review'?['复盘笔记']:[]),'任务草稿','记忆候选',...(rec?['追加到便笺']:[])],scene==='review'?'复盘笔记':'任务草稿')+
    (scene==='review'?Review.topicSelect('rvCapture'):'')+
    field('capTitle','主题',v.text.split('\n')[0].slice(0,56),0,'','text',65)+
    field('capText','摘取的文字',v.text,9,'','text',40000)+'</div>','下一步',async()=>{
      if(!live(origin))throw Error('会话已切换，请重新摘取。')
      const text=val('capText').trim(),title=val('capTitle').trim(),kind=val('saveKind')
      if(!text)throw Error('请保留要摘取的内容。')
      if(kind==='复盘笔记'){
        await Review.capture(val('rvCapture'),title,text,from)
        return
      }
      if(kind==='追加到便笺'){
        const value=[rec.b.notes.note,text].filter(Boolean).join('\n\n')
        if(value.length>16000)throw Error('便笺空间不足，请缩短内容或转为任务。')
        if(Review.active())Review.board()
        if(!enabled('note'))add('note')
        rec.b.notes.note=value;save()
        fill('note');header('note');jump('note')
        return
      }
      if(!leave())return
      expand('')
      if(kind==='任务草稿'){
        edit({scene,title,source:from,text,state:'待验收',fields:['','','','']});dirty=true;jump('work')
      }else memoryForm({scene,kind:'经验',topic:title,rule:text.slice(0,250),evidence:from,raw:text},'chat')
   })
   if($('rvCapture'))$('saveKind').onchange=()=>{
     $('rvCapture').parentElement.hidden=val('saveKind')!=='复盘笔记'
   }
 }
 function picker(){
   const allowed=t=>scene!=='review'||(t.scope||'')===Review.scope()
   const tasks=scoped(S.tasks).filter(t=>allowed(t)&&!t.blocked&&!t.handoff&&!t.grants?.length)
   const mem=scoped(S.memories).filter(m=>allowed(m)&&m.active)
   modal('<div class="stack"><h2>引用到 '+backendName()+' · '+html(sc(scene))+(scene==='review'?' · '+Review.scopeName(Review.scope()):'')+'</h2><p>只将你确认的内容放进输入框。对话保留已发送的正文，资料更新不会撤回历史。带授权的协作请使用经典对话。</p>'+
    tasks.map(t=>control('citeTask',t.id,'任务 · '+t.title)).join('')+
    mem.map(m=>control('citeMemory',m.id,'记忆 · '+m.topic)).join('')+
    (!tasks.length&&!mem.length?empty('当前还没有可引用的已存任务或生效记忆。'):'')+'</div>')
 }
 async function quote(t,kind){
   if(!enabled('native')&&!Review.active()){
     if(enabled('classic')&&kind==='task'&&current?.id===t.id){jump('classic');return Chat.quote()}
     throw Error('请先从「添加组件」加入 AI 会话。')
   }
   const s=mounted,topic=Review.scope()
   if(!live(s))throw Error('请先打开会话面板。')
   if(!t||t.scene!==scene)throw Error('资料已更新，请重新选择。')
   if(scene==='review'&&(t.scope||'')!==Review.scope())throw Error('仅限「'+Review.scopeName(t.scope)+'」，请先返回该专题。')
   const ref={...ptr(t),kind}
   const request=()=>api('nativeQuote',{scene,ref,scope:topic})
   const q=await request()
   const valid=()=>live(s)&&Review.scope()===topic
   if(!valid())return
   modal('<div class="stack"><h2>核对引用 · '+html(sc(scene))+'</h2><p>只填入输入框，由你在 '+backendName()+' 中发送。发送的正文可能留在后续对话中，原始材料位置不自动附上。</p><pre>'+html(q.prompt)+'</pre>'+control('copyRef','','复制文字')+'</div>','填入 '+backendName(),async()=>{
     if(!valid()||(await request()).prompt!==q.prompt||!valid())throw Error('会话、专题或内容变化，请重新选择。')
     insertText(q.prompt);jump('native')
   })
 }
 function expand(k){
   const prev=full;full=k
   document.body.classList.toggle('enlarged',!!k)
   if(prev&&panel(prev)){
     panel(prev).classList.remove('enlarged')
     panel(prev).hidden=Review.active()?!Review.chatOpen():!enabled(prev)
     if(rec)header(prev)
   }
   if(k){const el=build(k);el.classList.add('enlarged');el.hidden=false;header(k)}
 }
 function jump(k){
   if(!rec)return
   if(full&&full!==k)expand('')
   if(!enabled(k)){
     if(k==='work')expand(k)
     else return
   }
   panel(k).scrollIntoView({behavior:'instant',block:'nearest'})
 }
 function shop(){
   modal('<div class="stack"><h2>添加组件 · '+html(sc(scene))+'</h2><p>组件只加到当前场景。移除组件会保留原始记录，便笺可添加四张。</p><div class="shelf">'+
    Object.entries(catalog).map(([k,[name,desc]])=>'<button data-board="'+(enabled(k)?'jump':'add')+'" data-k="'+k+'">'+glyph(k,19)+'<span><b>'+name+'</b><small>'+desc+'</small></span><i>'+(enabled(k)?'定位':'＋')+'</i></button>').join('')+'</div></div>')
 }
 function menu(){
   const b=rec.b
   modal('<div class="stack"><h2>场景布局 · '+html(sc(scene))+'</h2><p>拖动组件标题栏改变位置，拖动右下角调整大小。窄窗口独立记住顺序和高度。所有修改自动保存到本机。</p>'+
   '<div class="row">'+control('lock','',b.locked?'解除锁定':'锁定布局','lock')+control('edit','','编辑布局','layout')+
   control('undo','','撤销上次布局','back')+'</div><h3>排布方式</h3><div class="row">'+control('pack','','紧凑排列')+
   control('swap','',compact.matches?'上下反转':'左右互换')+control('reset','','恢复默认')+'</div><h3>快速定位</h3><div class="row">'+b[size()].map(([k])=>control('jump',k,keyTitle(k),k)).join('')+'</div></div>')
 }
 function tune(k){
   const rows=rec.b[size()],r=rows.find(x=>x[0]===k)
   if(!r)return
   const n=(id,title,value,min,max)=>'<label>'+title+'<input id="'+id+'" type="number" value="'+value+'" min="'+min+'" max="'+max+'"></label>'
   modal('<div class="stack"><h2>'+keyTitle(k)+' · 位置与大小</h2><p>'+(compact.matches?'单列模式可设置顺序和高度。':'画布共 12 列，占用同一位置的组件会自动移开。')+'</p>'+
    '<div class="duo">'+(compact.matches?'':n('gx','起始列',r[1]+1,1,12)+n('gw','宽度（列）',r[3],Grid.minW(k),12))+
    n('gy',compact.matches?'排列顺序':'起始行',r[2]+1,1,compact.matches?rows.length:121)+n('gh','高度（行）',r[4],Grid.minH(k),20)+'</div>'+
    control('remove',k,'移除此组件','cross','danger')+'<small>移除仅隐藏组件，数据保留。'+(rec.b.locked?'布局已锁定。':'')+'</small></div>',rec.b.locked?'':'应用',async()=>{
      undoPoint()
      rec.b[size()]=Grid.move(rows,k,Number($('gx')?.value||1)-1,Number(val('gy'))-1,Number($('gw')?.value||12),Number(val('gh')),compact.matches)
      save();draw();jump(k)
   })
 }
 function add(k){
   if(rec.b.locked)throw Error('请先在「布局」解除锁定。')
   undoPoint();Grid.add(rec.b,k);save();draw();jump(k)
 }
 function stepForm(i){
   const rows=rec.b.checks.length?rec.b.checks:S.scenes[scene].steps.map(t=>[t,false])
   modal('<div class="stack"><h2>场景清单</h2>'+field('stepText','步骤',rows[i]?.[0]||'',0,'填写要完成的事','text',100)+'</div>','保存步骤',async()=>{
     const value=val('stepText').trim()
     if(!value||i>=30)throw Error('请填写步骤，最多可设 30 步。')
     rows[i]=[value,rows[i]?.[1]||false]
     rec.b.checks=rows;fill('steps');save()
   })
 }

 function modelsChanged(revision){
   const f=frames.get(nativeKey())
   return !!(f?.online&&!f.el.hidden&&f.revision!==revision)
 }
 async function reconnect(){
   const s=mounted,key=nativeKey(),f=frames.get(key)
   if(!live(s)||s.codex)return false
   if(f?.online){
     const status=await api('nativeStatus',{scene:f.scene},f.practice)
     if(status.busy||status.warning)throw Error('请等待 DSH 回复并同步完成后再重新连接。')
     if(!live(s)||frames.get(key)!==f)return false
     if(!confirm('将重新连接当前 DSH 面板，保留历史对话。请先保存未发送的文字和附件。'))return false
   }
   f?.el.remove();frames.delete(key);mount();return true
 }

 async function action(a,k){
   const b=rec.b
   if(['add','remove','pack','swap','reset','undo'].includes(a)&&b.locked)throw Error('请先在「布局」中解除锁定。')
   const close=()=>{if($('pop').open)$('pop').close()}
   switch(a){
   case 'retry':if(rec.error)flush(rec);return
   case 'layout':menu();return
   case 'catalog':shop();return
   case 'return':if(leave()){expand('');home()}return
   case 'expand':expand(full===k?'':k);return
   case 'jump':close();jump(k);return
   case 'tune':tune(k);return
   case 'quote':{const s=mounted;await sync();if(live(s))picker();return}
   case 'copyRef':await navigator.clipboard.writeText($('content').querySelector('pre').innerText);toast('已复制');return
   case 'quoteCurrent':
     if(dirty)throw Error('请先保存本次编辑。')
     if(current?.handoff||current?.grants?.length){
       if(!enabled('classic'))throw Error('授权摘要请先添加「经典对话」。')
       jump('classic');return Chat.quote()
     }
     return quote(current,'task')
   case 'citeTask':return quote(getTask(k),'task')
   case 'citeMemory':return quote(getMemory(k),'memory')
   case 'extract':{
     const f=frames.get(nativeKey());if(!live(mounted)||!f?.online||f.el.hidden)throw Error('DSH 还未就绪。')
     if(research()){
       f.extractDoc=Knowledge.reading()
       if(!Knowledge.canOrganize(f.extractDoc))throw Error('请先打开有效原文或报告，保存草稿后再整理。')
     }
     f.extractUntil=Date.now()+3000;post(f,'extract');return
   }
   case 'reload':await reconnect();return
   case 'step':stepForm(Number(k));return
   case 'addStep':stepForm(b.checks.length||S.scenes[scene].steps.length);return
   case 'edit':editing=true;b.locked=false;break
   case 'done':editing=false;break
   case 'lock':b.locked=!b.locked;editing=false;break
   case 'add':close();add(k);return
   case 'undo':
     if(!rec.history.length)throw Error('当前没有可撤销的布局。')
     Object.assign(b,rec.history.pop());break
   case 'remove':
     if(b.wide.length<2)throw Error('请保留至少一个组件。')
     if(k==='work'&&dirty)throw Error('请先保存工作区内的内容。')
     if(full===k)expand('')
     undoPoint();Grid.remove(b,k);b.wide=Grid.pack(b.wide);break
   case 'pack':undoPoint();b.wide=Grid.pack(b.wide);b.small=Grid.order([...b.small].sort((a,b)=>b[4]-a[4]));break
   case 'swap':undoPoint()
     if(compact.matches)b.small=Grid.order([...b.small].reverse())
     else b.wide=b.wide.map(([k,x,y,w,h])=>[k,12-w-x,y,w,h])
     break
   case 'reset':{
     if(dirty)throw Error('请先保存工作区内的内容。')
     undoPoint()
     b.wide=[['native',0,0,7,10],['work',7,0,5,6],['note',7,6,5,4]]
     b.small=[['native',0,0,12,9],['work',0,1,12,6],['note',0,2,12,5]]
     break
   }
   default:return
   }
   close();save();draw()
 }
 document.addEventListener('click',e=>{
   const button=e.target.closest('[data-board]')
   if(!button||busy||button.dataset.cancelClick)return
   if(Invest.active()&&button.dataset.board==='reload'&&nativeVisible()){
     reconnect().catch(e=>toast(e.message));return
   }
   if(!rec)return
   action(button.dataset.board,button.dataset.k).catch(e=>{if($('pop').open)alert(e.message);else toast(e.message)})
 })
 document.addEventListener('change',e=>{
   if(!rec||!e.target.matches('input[data-step]'))return
   if(!rec.b.checks.length)rec.b.checks=S.scenes[scene].steps.map(t=>[t,false])
   rec.b.checks[Number(e.target.dataset.step)][1]=e.target.checked
   save();fill('steps')
 })
 function startDrag(e){
   const handle=e.target.closest('.moveZone,.sizer')
   if(!handle||!rec||full||drag||rec.b.locked||!e.isPrimary||e.button!==0)return
   const el=handle.closest('.widget'),k=el.dataset.k
   const grid=$('studio'),bounds=grid.getBoundingClientRect(),box=el.getBoundingClientRect()
   const rows=rec.b[size()],row=rows.find(x=>x[0]===k)
   if(!row)return
   const gap=parseFloat(getComputedStyle(grid).rowGap)
   drag={handle,el,k,rows,row,width:innerWidth,height:innerHeight,resize:handle.classList.contains('sizer'),px:e.clientX,py:e.clientY,scroll:scrollY,
     dx:(bounds.width+gap)/12,dy:(box.height+gap)/row[4],x0:box.x,y0:box.y+scrollY,
     centers:rows.filter(r=>r[0]!==k).map(r=>{const t=panel(r[0]).getBoundingClientRect();return t.y+scrollY+t.height/2})}
   handle.setPointerCapture(e.pointerId)
   e.preventDefault()
 }
 function shifting(e){
   if(!drag)return
   const d=drag,dx=e.clientX-d.px,dy=e.clientY+scrollY-d.py-d.scroll
   if(!d.live&&Math.abs(dx)+Math.abs(dy)<5)return
   if(!d.live){
     d.live=true
     $('studio').classList.add('dragging')
     d.el.classList.add('picked')
     d.handle.dataset.cancelClick='1'
   }
   const [k,x,y,w,h]=d.row
   const col=Math.round(dx/d.dx),row=Math.round(dy/d.dy)
   const target=compact.matches?d.centers.filter(center=>center<e.clientY+scrollY).length:y+row
   d.next=Grid.move(d.rows,k,d.resize?x:Grid.clamp(x+col,0,12-w),d.resize?y:target,
      d.resize?Grid.clamp(w+col,Grid.minW(k),12-x):w,d.resize?h+row:h,compact.matches)
   position(d.next)
   if(e.clientY>innerHeight-32)window.scrollBy(0,16)
   else if(e.clientY<40)window.scrollBy(0,-16)
 }
 function endDrag(e,cancel=false){
   if(!drag)return
   const d=drag;drag=null
   $('studio').classList.remove('dragging');d.el.classList.remove('picked')
   setTimeout(()=>delete d.handle.dataset.cancelClick,100)
   // A resized viewport invalidates the pointer's original grid step.
   if(d.width!==innerWidth||d.height!==innerHeight)cancel=true
   if(!cancel&&d.next&&JSON.stringify(d.next)!==JSON.stringify(d.rows)){
     undoPoint();rec.b[size()]=d.next;save();toolbar()
   }
   position(rec.b[size()])
 }
 document.getElementById('studio').addEventListener('pointerdown',startDrag)
 window.addEventListener('pointermove',shifting)
 window.addEventListener('pointerup',endDrag)
 window.addEventListener('pointercancel',e=>endDrag(e,true))
 window.addEventListener('blur',()=>endDrag(null,true))
 window.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!$('pop').open){
     if(drag)endDrag(null,true)
     else if(full)expand('')
     else if(editing){editing=false;draw()}
   }
 })
 compact.addEventListener('change',()=>{if(rec&&!Review.active()){endDrag(null,true);toolbar();position(rec.b[size()])}})
 addEventListener('beforeunload',e=>{
   const pending=[...records.values()].filter(r=>r.pending||r.saving)
   if(pending.length||AiPanel.running()||AiPanel.hasDraft()){pending.forEach(flush);e.preventDefault();e.returnValue=''}
 })
 async function prepareExit(){
   const all=[...records.values()]
   await Promise.all(all.filter(r=>r.pending&&!r.error).map(flush))
   for(let n=0;n<50&&all.some(r=>r.saving);n++)await new Promise(done=>setTimeout(done,60))
   if(AiPanel.running()||all.some(r=>r.error||r.pending||r.saving))return 'saving'
   if(AiPanel.hasDraft()||[...frames.values()].some(f=>f.draft&&f.online))return 'draft'
   return 'ready'
 }
 function reviewPrompt(){
   const visit=mounted,id=frames.get(nativeKey())?.id
   return {name:backendName(),fill:text=>{
     if(!live(visit)||research()||(!isCodex()&&id&&id!==frames.get(nativeKey())?.id))throw Error('会话已切换，请重新选择笔记。')
     insertText(text)
   }}
 }
 function insertReview(text){
   if(!Review.active()||!Review.chatOpen()||rec?.key!==scope())throw Error('请先打开复盘会话。')
   if(research()&&isCodex()){
     const visit=mounted,doc=Knowledge.reading()
     return AiPanel.ready().then(()=>{
       if(!live(visit)||!research()||Knowledge.reading()!==doc)throw Error('阅读内容已切换，请重新选择。')
       insertText(text)
     })
   }
   insertText(text,!research())
 }
 return {follow,shortcut,jump,investChat,insertInvest,modelsChanged,reconnect,prepareExit,showReviewChat,reviewPrompt,insertReview,
   chooseKnowledge,knowledgeCodex,
   knowledgeLive:()=>!!(research()&&Review.chatOpen()&&(isCodex()||frames.get(nativeKey())?.online)),
   knowledgeSession:()=>research()?(knowledgeCodex()?'codex-knowledge':frames.get(nativeKey())?.id||''):''}
})()
