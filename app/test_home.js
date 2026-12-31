'use strict'
// Runs against the real frontend and local test records in an offscreen WKWebView.
;(async()=>{
 const reviewOnly=document.currentScript.dataset.only==='review'
 const edition=document.currentScript.dataset.ui
 const lan=edition!=='classic'
 const finish=s=>window.webkit.messageHandlers.check.postMessage(s)
 window.addEventListener('error',e=>finish(e.message+' in '+scene+'/'+view+' at '+e.filename+':'+e.lineno))
 window.addEventListener('unhandledrejection',e=>finish(String(e.reason)))
 const q=selector=>document.querySelector(selector)
 const assert=(ok,label)=>{if(!ok)throw Error(label)}
 const sleep=()=>new Promise(resolve=>{window.testTick=resolve;finish('tick')})
 async function until(fn,label){
   const start=performance.now()
   while(performance.now()-start<6000){
     if(fn())return
     await sleep()
   }
   throw Error(label+' '+$('notice').textContent+' '+$('main').textContent.slice(0,100))
 }
 const snapshot=name=>new Promise(resolve=>{
   // Offscreen WKWebView can suspend CSS transitions between theme changes.
   for(const a of document.getAnimations())if(a instanceof CSSTransition)a.finish()
   window.snapshotDone=resolve
   finish({snapshot:name})
 })
 function hit(el,label){
   const {left,top,width,height}=el.getBoundingClientRect()
   const target=document.elementFromPoint(left+width/2,top+height/2)
   assert(width>0&&height>0&&!el.closest('[inert]')&&el.contains(target),'hidden or covered '+label+' at '+[left,top,width,height]+' by '+target?.outerHTML.slice(0,85))
 }
 function key(el,key,options={}){
   el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options}))
 }
 async function click(selector){
   await until(()=>q(selector)&&!busy&&!pending,selector)
   if(q(selector).closest('#hscenes')&&document.body.dataset.rail==='drawer'&&!$('railDrawer').open)
     await click('#railSwitch')
   let el=q(selector)
   el.scrollIntoView({block:el.closest('#studio')?'center':'nearest',inline:'nearest'})
   await sleep()
   // Directory refreshes may replace the clicked row between animation frames.
   if(!el.isConnected){
     await until(()=>q(selector),selector)
     el=q(selector)
     el.scrollIntoView({block:'nearest',inline:'nearest'})
   }
   hit(el,selector)
   el.click()
   await sleep()
   await until(()=>!pending,selector)
 }
 const nav=k=>'#sceneRail [data-key="'+k+'"]'
 async function go(k){
   await click(nav(k))
   await until(()=>q(nav(k)).matches('[aria-current=page]'),'active '+k)
   assert($('topNavigation').offsetHeight>0,'navigation hidden in '+k)
 }
 const composer=()=>q('#nativeBox .cx textarea')
 const legacy=()=>q('#nativeBox .frameSlot:not([hidden]) iframe')
 function setDraft(value){
   const field=composer()
   field.value=value
   field.dispatchEvent(new Event('input',{bubbles:true}))
 }
 async function shared(label){
   await until(()=>composer()&&!composer().readOnly&&q('.cx [data-cx=backend]'),label+' composer')
   assert(!legacy()&&composer().offsetWidth>0,'one shared composer in '+label)
 }
 // Run after setting a draft in checkExchange. Use WebKit's real inputs and focus model.
 function checkPickerControls(){
   const field=composer(),draft=field.value,anchor=q('#nativeBox .cx [data-cx=backend]')
   const groups=[
     {id:'codex',name:'Codex',models:[{id:'offline-test',efforts:['low','high']}]},
     {id:'dsh',name:'DSH',models:[{id:'offline-plain',efforts:[]}]}
   ]
   const value={backend:'dsh',model:'offline-plain',effort:''}
   let choice=null,reject=false
   const open=()=>ChatPicker.open(anchor,groups,value,v=>{if(reject)return false;choice=v})
   open()
   const search=q('.cx-model-picker .mp-search input'),range=q('.cx-model-picker input[type=range]')
   const option=()=>q('.cx-model-picker [role=option]')
   const find=text=>{search.value=text;search.dispatchEvent(new Event('input',{bubbles:true}))}
   const rect=q('.cx-model-picker').getBoundingClientRect()
   assert(rect.left>=0&&rect.top>=0&&rect.right<=innerWidth+1&&rect.bottom<=innerHeight+1,'picker inside viewport')
   assert(range.disabled&&option().textContent==='offline-plain','model without effort')
   find('no-such-agent')
   key(search,'Enter')
   assert(!option()&&!choice&&ChatPicker.isOpen(),'empty search cannot change target')
   find('offline-test')
   assert(option()?.textContent==='offline-test','search another backend')
   q('.cx-model-picker .mp-rail [aria-label=Codex]').click()
   key(range,'End')
   assert(!choice&&!search.value&&range.getAttribute('aria-valuetext')==='high','browse without switching')
   option().dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}))
   assert(choice?.backend==='codex'&&choice.model==='offline-test'&&choice.effort==='high'&&ChatPicker.isOpen(),'pointer pick keeps effort controls')
   reject=true
   key(range,'Home')
   assert(range.getAttribute('aria-valuetext')==='high','rejected effort restored')
   key(search,'Escape')
   assert(!ChatPicker.isOpen()&&document.activeElement===anchor,'dismiss and restore trigger focus')
   open()
   field.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))
   assert(!ChatPicker.isOpen()&&field===composer()&&field.value===draft,'outside dismissal preserves draft')
 }
 async function chooseModel(name){
   const field=composer(),draft=field.value,box=field.closest('.cx')
   await click('.cx [data-cx=backend]')
   const picker='.cx-model-picker ',rail=picker+'.mp-rail [aria-label="'+name+'"]'
   const option=picker+'.mp-list [role=option]',search=q(picker+'.mp-search input')
   assert(search&&q(rail),'agent and model picker')
   await click(rail)
   assert(q(rail).getAttribute('aria-pressed')==='true'&&q(option),'browse '+name)
   const model=q(option).textContent
   if(name==='DSH'){
     search.value='offline-tide'
     search.dispatchEvent(new Event('input',{bubbles:true}))
     assert(q(option)?.textContent==='offline-tide','search DSH by model')
     const range=q(picker+'.mp-steps input')
     key(range,'End')
     assert(range.getAttribute('aria-valuetext')==='high','DSH effort')
   }
   await click(option)
   await until(()=>!q('.cx-model-picker'),'commit '+name)
   assert(box===q('#nativeBox .cx')&&field===composer()&&field.value===draft&&!legacy(),'keep draft and composer on '+name)
   return model
 }
 async function checkSharedTools(id){
   await shared(id)
   const panel=$('p-native'),start=panel.getBoundingClientRect()
   assert(!q('#nativeBox iframe')&&!composer().value,'empty scene draft '+id)
   const draft='请帮我梳理「'+sc(id)+'」的下一步。'
   setDraft(draft)
   await chooseModel('Codex')
   await click('.cx [data-cx=backend]')
   const picker=q('.cx-model-picker').getBoundingClientRect()
   assert(picker.width<=341&&picker.height<=255&&picker.top>=0&&picker.bottom<=innerHeight+1,'compact picker '+id)
   assert(q('.mp-list [aria-selected=true]')&&q('.mp-rail [aria-pressed=true]').title==='Codex','model selection '+id)
   await snapshot('chat-'+id)
   key(q('.mp-search input'),'Escape')
   await chooseModel('DSH')
   const end=panel.getBoundingClientRect()
   assert(start.width===end.width&&start.height===end.height&&composer().value===draft,'stable panel '+id)
   setDraft('')
 }
 async function checkExchange(){
   await shared('review')
   assert(!q('#nativeBox iframe'),'default DSH does not launch the old client')
   setDraft('下一次测量要保持什么不变？')
   checkPickerControls()
   await chooseModel('Codex')
   await chooseModel('DSH')
   key(composer(),'Enter',{shiftKey:true})
   key(composer(),'Enter',{isComposing:true})
   key(composer(),'Enter',{repeat:true})
   await sleep()
   assert(!q('.cx-sheet')&&!composer().readOnly&&!q('.cx-answer'),'newline, IME and repeat do not send')
   key(composer(),'Enter')
   await until(()=>q('.cx [data-cx="extract:0"]')&&q('.cx-answer')?.textContent.includes('同一把标尺'),'DSH reply')
   assert(!q('.cx-sheet'),'Enter sends DSH without prompting')
   const first=await api('aiPanelOpen',{scene:'review'})
   assert(first.turns.length===1&&first.turns[0].backend==='dsh'&&first.turns[0].effort==='high','persist DSH turn')
   setDraft('再补充一个条件。')
   const model=await chooseModel('Codex')
   assert(q('.cx-answer')?.textContent.includes('同一把标尺'),'DSH reply stays on screen')
   await click('.cx [data-cx=send]')
   await until(()=>q('.cx [data-cx="extract:1"]')&&q('#nativeBox .cx').textContent.includes('固定观测点'),'Codex reply')
   assert(!q('.cx-sheet'),'arrow sends Codex without prompting after a backend switch')
   const second=await api('aiPanelOpen',{scene:'review'})
   assert(second.id===first.id&&second.history.length===1&&second.turns.length===2&&
     second.turns[1].backend==='codex'&&second.turns[1].model===model,'both replies share one saved conversation')
   await chooseModel('DSH')
   assert(document.querySelectorAll('#nativeBox .cx-answer').length===2&&!composer().value,'switch back keeps both replies')
   await click('#p-native [data-board=expand]')
   await snapshot('chat-review')
   await click('.cx [data-cx="reply:0"]')
   await chooseModel('Codex')
   await click('.cx [data-cx="inspect:0"]')
   assert(q('.cx-sheet pre').textContent.includes('同一把标尺'),'preserve quoted reply across models')
   await click('.cx-sheet [data-cx="remove:0"]')
   assert(q('.cx-chips').hidden&&q('.cx [data-cx=send]').disabled,'remove quoted reply')
   await click('.cx [data-cx=scope]')
   await click('.cx-range input')
   await click('.cx [data-cx=applyRange]')
   setDraft('复核另一个条件。')
   await click('.cx [data-cx=preview]')
   await until(()=>q('.cx-sheet')?.textContent.includes('固定观测点'),'include selected round')
   assert(!q('.cx-sheet').textContent.includes('同一把标尺'),'omit unchecked round')
   await click('.cx-sheet [data-cx=close]')
   assert(composer().value==='复核另一个条件。'&&q('.cx [data-cx=send]').disabled===false,'optional preview preserves editable draft')
   setDraft('')
   await chooseModel('DSH')
   await click('#p-native [data-board=expand]')
 }
 async function checkZoom(board=false){
   const width=innerWidth
   for(const zoom of [1.6,.8,1]){
     finish({zoom})
     await until(()=>Math.abs(innerWidth-width/zoom)<2,'WebKit page zoom')
     await sleep()
     if(board){
       await until(()=>$('p-native').style.gridColumnEnd==='span '+(innerWidth<900?12:7),'responsive board')
     }else{
       for(const card of document.querySelectorAll('#hresume .hentry')){
         assert(card.scrollWidth<=card.clientWidth+1&&card.querySelector('.hdesc').offsetWidth>50,'recent card text at '+zoom)
       }
     }
     assert(document.documentElement.scrollWidth<=innerWidth+1,'horizontal overflow '+innerWidth)
   }
 }
 async function shadowClick(root,selector){
   await until(()=>root.querySelector(selector)&&!busy&&!pending,selector)
   const el=root.querySelector(selector)
   el.scrollIntoView({block:'nearest',inline:'nearest'})
   await sleep()
   const {left,top,width,height}=el.getBoundingClientRect(),x=left+width/2,y=top+height/2
   assert(width&&height&&!el.disabled&&document.elementFromPoint(x,y)===root.host&&
     el.contains(root.elementFromPoint(x,y)),'covered shadow control '+selector)
   el.click()
   await sleep()
 }
 async function swapLook(){
   Appearance.open()
   await click('[data-interface=classic]')
   await click('[data-interface=lanhuan]')
   await click('#closeSettings')
   await sleep()
 }
 async function checkInvestment(){
   const host=$('investment'),root=host.shadowRoot,find=s=>root.querySelector(s)
   const press=(action,value)=>shadowClick(root,'[data-i="'+action+'"]'+(value?'[data-v="'+value+'"]':''))
   await press('demo')
   const palette=host.dataset.theme
   const tools=find('nav .mist-tools')
   assert(tools.getBoundingClientRect().right<=innerWidth,'investment tools clipped')
   assert(host.dataset.ui==='lanhuan'&&find('.graph canvas'),'market terminal')
   for(const theme of ['黑金','冰蓝','雾紫深色','雾紫浅色']){
     await press('layoutMenu')
     await press('theme',theme)
     for(const layout of ['三栏盘口','专注布局']){
       await press('layoutMenu')
       await press('layout',layout)
       assert(host.dataset.theme===theme&&!!find('.desk.triple')===(layout==='三栏盘口'),'palette and layout')
       const chart=find('.graph canvas'),box=chart.getBoundingClientRect()
       assert(box.width>90&&box.height>90&&chart.width===Math.round(chart.clientWidth*devicePixelRatio),'chart resolution')
       const x=box.left+box.width*.5,y=box.top+box.height*.46
       assert(root.elementFromPoint(x,y)===chart,'market chart covered')
       chart.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:y}))
       assert(chart.style.cursor==='crosshair'||chart.style.cursor==='pointer','chart pointer')
     }
   }
   await press('layoutMenu')
   await press('theme',palette)
   await press('period','周K')
   await press('volume')
   const volume=find('[data-i=volume]').classList.contains('accent')
   await press('replay')
   await press('cut')
   await press('step','-1')
   await press('live')
   const chart=find('.graph canvas')
   assert(!chart.dispatchEvent(new WheelEvent('wheel',{deltaY:-45,cancelable:true})),'zoom wheel')
   await swapLook()
   assert(find('.graph canvas').getAttribute('aria-label').includes('周K')&&host.dataset.theme===palette,'price interval and theme')
   assert(find('[data-i=volume]').classList.contains('accent')===volume,'volume visibility')
   await press('more')
   await press('dsh')
   await checkSharedTools('invest')
   const viewport=$('investmentViewport')
   viewport.scrollTop=viewport.scrollHeight
   await sleep()
   await sleep()
   const drawer=$('studio').getBoundingClientRect()
   assert(drawer.top>=find('nav').getBoundingClientRect().bottom-1&&drawer.bottom<=find('footer').getBoundingClientRect().top+1,'conversation bounds')
   await click('#investQuote')
   assert(find('#quoteInput').value.length>0,'quote preview')
   await press('insert')
   await click('.cx [data-cx="inspect:0"]')
   assert(q('.cx-sheet pre').textContent.length>20,'investment quote in shared composer')
   await click('.cx-sheet [data-cx="remove:0"]')
   await click('#investClose')
   assert($('studio').hidden,'close drawer')
   viewport.scrollTop=viewport.scrollLeft=0
   await press('volume')
 }
 async function checkMaker(id){
   const host=$('production'),root=host.shadowRoot
   await until(()=>root.querySelector('.nav'),'maker '+id)
   const nav=root.querySelector('.nav')
   assert(nav.querySelectorAll('[data-mk^="tab:"]').length===5,'tools '+id)
   const current=nav.querySelector('.on')
   await swapLook()
   assert(host.dataset.ui==='lanhuan'&&current.isConnected&&current.matches('.on'),'maker tab '+id)
   if(id==='video'){
     if(root.querySelector('#seek')){
       await shadowClick(root,'[data-mk="fmt:V"]')
       await shadowClick(root,'[data-mk=next]')
       const seek=root.querySelector('#seek'),position=seek.value
       await swapLook()
       assert(seek.isConnected&&position===seek.value&&root.querySelector('[data-mk="fmt:V"].active'),'timeline and format')
       await shadowClick(root,'[data-mk="fmt:H"]')
     }
     await shadowClick(root,'[data-mk=cvStart]')
     await until(()=>root.querySelector('.cv-grid'),'content mode')
     const stages=root.querySelectorAll('.cv-nav button')
     assert(stages.length===4&&stages[1].disabled,'content approvals')
     await swapLook()
     assert(stages[1].isConnected&&stages[1].disabled,'keep approvals')
     await shadowClick(root,'[data-mk=cvQuick]')
     await until(()=>root.querySelector('[data-mk="tab:cut"]'),'quick mode')
   }else{
     if(root.querySelector('.platforms')){
       await shadowClick(root,'.platforms [data-mk="channel:抖音"]')
       const selected=root.querySelector('.platforms .soft')
       await swapLook()
       assert(selected.isConnected&&selected.dataset.mk==='channel:抖音','platform selection')
     }
     for(const tab of ['ideas','library','schedule','metrics','write']){
       await shadowClick(root,'.nav [data-mk="tab:'+tab+'"]')
       // Calendar and metrics wait for the current local project to load.
       await until(()=>root.querySelector('.nav .on')?.dataset.mk==='tab:'+tab,'media '+tab)
     }
   }
   await shadowClick(root,'[data-mk=board]')
   await checkSharedTools(id)
   await click('#makerBack')
   await until(()=>!$('production').hidden,'back to '+id)
 }
 async function checkBooks(){
   const shell=$('books').firstElementChild,root=shell.shadowRoot
   await shadowClick(root,'[data-do=library]')
   await until(()=>root.querySelector('.jackets .libItem'),'local shelf')
   const search=root.querySelector('[data-field=catalogQuery]')
   search.focus()
   search.value='潮岸'
   search.dispatchEvent(new Event('input',{bubbles:true}))
   await sleep()
   await swapLook()
   assert(shell.dataset.ui==='lanhuan'&&search.isConnected&&search.value==='潮岸','keep catalog query')
   await shadowClick(root,'.libTools [data-do="open-0"]')
   await until(()=>root.querySelector('.readingColumn'),'local chapter')
   const paper=root.querySelector('.readingColumn')
   await swapLook()
   assert(paper.isConnected&&paper.textContent.includes('退潮后'),'reader identity and text')
   await until(()=>!busy&&BookDesk.closeState()!=='saving','ready for reading components')
   BookDesk.components()
   await checkSharedTools('read')
   await click('#booksBack')
   await until(()=>!$('books').hidden,'back to books')
 }
 function checkReviewWidth(){
   const body=getComputedStyle(document.body)
   const usable=document.body.clientWidth-parseFloat(body.paddingLeft)-parseFloat(body.paddingRight)
   const studio=$('studio').getBoundingClientRect(),bar=$('boardbar').getBoundingClientRect()
   assert(studio.width>=usable-42&&studio.width<=usable&&Math.abs(bar.width-studio.width)<1&&
     Math.abs(bar.left-studio.left)<1,'review fills the space between navigation and window edge')
 }
 async function checkDesk(){
   await go('review')
   if(sessionStorage.reviewRestart){
     await until(()=>$('rvMain')?.textContent.includes('这是草稿'),'restart note')
     assert($('rvMain').scrollTop>0&&$('p-native').hidden,'reading and chat restored')
     assert($('rvRows').textContent.includes('复测结论'),'linked note after reload')
     assert(q('[data-size=height]').getAttribute('aria-valuenow')==='58','saved ratio')
     assert(!localStorage.getItem('symbio.review.desk.v2.false').includes('潮间带'),'no text in preferences')
     await checkReview()
     return true
   }
   await until(()=>q('.rv-cover .rv-stream')?.width&&q('.rv-nav .rv-topic'),'review landing')
   checkReviewWidth()
   const cover=q('.rv-cover'),toggle=q('[data-rv=motion]')
   assert(cover.clientWidth>0&&q('.rv-stream').width===cover.clientWidth*2,'particle layer fits cover')
   assert(q('.rv-duo .rv-beat')&&q('.rv-duo .rv-plane'),'shortcuts when no notes are due')
   if(!toggle.disabled){
     await click('[data-rv=motion]')
     assert(toggle.title==='播放动态特效'&&q('.rv-home').dataset.kinetic==='false','pause all effects')
     await click('[data-rv=motion]')
     assert(toggle.title==='暂停动态特效','resume effects')
   }
   await snapshot('today')
   const search=$('rvSearch')
   search.value='潮间带'
   search.dispatchEvent(new Event('input',{bubbles:true}))
   assert($('rvToday').hidden&&q('.rv-row b').textContent.includes('潮间带')&&
     document.querySelectorAll('.rv-row').length===1,'search all live notes without replacing the input')
   search.value='样方 A 水位'
   search.dispatchEvent(new Event('input',{bubbles:true}))
   await until(()=>q('#rvFileHits [data-rv=material]')?.textContent.includes('岸线调查原始记录'),'search original material')
   await click('.rv-nav [data-value=star]')
   assert(!q('.rv-cover')&&q('.rv-row .rv-star'),'starred notes only')
   await click('#boardbar [data-rv=desk]')
   await until(()=>q('#rvFileRows .rv-leaf')&&q('#rvMain strong'),'review desk')
   checkReviewWidth()
   const desk=$('rvDesk'),main=$('rvMain'),chat=$('p-native')
   const mode=k=>'#boardbar [data-rv=mode][data-value='+k+']'
   const control=k=>'#boardbar [data-rv='+k+']'
   const rect=el=>el.getBoundingClientRect()
   assert(rect(chat).top>=rect(desk).bottom&&rect(chat).width===rect(desk).width,'full width review conversation')
   assert(!document.documentElement.scrollLeft&&rect(chat).bottom<=innerHeight,'no vertical overflow')
   hit(q('#rvRows .chosen'),'current note')
   hit(q('#rvMain h1'),'readable note')
   await shared('review')
   await snapshot('review')
   await click('#p-native [data-rv=chat]')
   await snapshot('reading')
   await click('#rvClosed')
   Appearance.toggle()
   await snapshot('review-alt')
   await checkExchange()
   const selected=document.createRange()
   selected.selectNodeContents(q('#rvMain strong'))
   getSelection().removeAllRanges()
   getSelection().addRange(selected)
   await click('#rvContext')
   assert($('rvPrompt').value.endsWith('对照潮位表')&&!$('rvPrompt').value.includes('天气'),'only selected text')
   await click('[data-question="查漏补缺"]')
   await click('#ok')
   await until(()=>composer()?.value.includes('证据缺口'),'explicit draft')
   const draft=composer().value
   main.scrollTop=148
   await sleep()
   const grip=q('.rv-grip[data-size=height]'),height=rect(desk).height
   key(grip,'ArrowUp')
   assert(Number(grip.getAttribute('aria-valuenow'))===58&&rect(desk).height<=height,'keyboard resize')
   await click(mode('focus'))
   assert(!$('rvBooks').offsetWidth&&!$('rvFiles').offsetWidth&&main===$('rvMain'),'focus without remount')
   key(document.body,'Escape')
   await click(mode('pair'))
   await until(()=>$('rvPeerText')?.textContent.includes('雪山'),'second document')
   assert(rect($('rvPeer')).left>=rect(main).right&&main.scrollTop>0,'independent panes')
   await snapshot('compare')
   await click(mode('desk'))
   await click('#p-native [data-board=expand]')
   assert(chat.classList.contains('enlarged'),'enlarged review')
   await click('#p-native [data-board=expand]')
   await click('#p-native [data-rv=chat]')
   assert(chat.hidden&&$('rvClosed').offsetHeight,'fold review')
   await click('#rvClosed')
   await click('#rvRows .rv-leaf:not(.chosen)')
   assert($('rvMain').textContent.includes('雪山')&&$('rvContext').textContent.includes('合成'),'context switch')
   await click('#rvRows .rv-leaf:not(.chosen)')
   assert($('rvMain').scrollTop>0,'restore reading')
   await click('[data-rv=preview]')
   await snapshot('editor')
   const editor=$('rvBody')
   editor.value+='这是草稿'
   editor.dispatchEvent(new Event('input',{bubbles:true}))
   editor.setSelectionRange(2,6,'backward')
   await click(control('books'))
   await click(control('books'))
   assert($('rvBody')===editor&&editor.selectionDirection==='backward','selection across layout')
   await go('home')
   assert(!document.body.classList.contains('rv-scene'),'leave review palette behind')
   await go('review')
   await until(()=>$('rvBody')?.value.endsWith('这是草稿'),'saved editor')
   assert($('rvBody').selectionStart===2&&$('rvBody').selectionDirection==='backward','selection across scenes')
   await click('[data-rv=preview]')
   await shared('reopened review')
   assert(composer().value===draft&&document.querySelectorAll('.cx-answer').length===2,'unchanged review draft and history')
   const folder=path=>'#rvRows [data-rv=knowledgeFolder][data-value="'+path+'"]'
   const inFolder=path=>q(folder(path)+'.chosen')&&Knowledge.readingContext().folder===path
   const files=()=>[...document.querySelectorAll('#rvFileRows .rv-leaf')]
   const showFiles=async()=>{if(!$('rvFiles').offsetWidth)await click(control('files'))}
   await click(folder(''))
   await until(()=>Board.knowledgeSession()==='dsh-knowledge'&&q(folder('自然观察')),'shelf opens shared DSH session')
   await shared('knowledge collection')
   assert(!$('p-native').hidden&&Review.scope()==='knowledge','direct chat from shelf')
   assert(!composer().value&&!q('.cx-answer'),'review and collection have separate conversations')
   await click('.cx [data-cx=backend]')
   await snapshot('chat-knowledge')
   key(q('.mp-search input'),'Escape')
   await click(control('collect'))
   await until(()=>$('rvResearch')&&$('rvProvider').value==='DSH','collection')
   $('rvResearch').value='查找公开水位记录'
   await click('#ok')
   await until(()=>composer()?.value.includes('公开水位'),'research prefill')
   assert(!composer().value.includes('潮位表'),'isolated research')
   const researchDraft=composer().value
   await click('.cx [data-cx=bind]')
   await until(()=>$('kcBind'),'link knowledge folder')
   $('kcBind').value=[...$('kcBind').options].find(o=>o.textContent==='自然观察 / 水文').value
   await click('#ok')
   assert($('kdTarget').textContent.includes('关联保存')&&composer().value===researchDraft,'bind preserves initial draft')
   const field=composer(),heightBefore=chat.offsetHeight
   await click('#kdCompact')
   assert(chat.offsetHeight<heightBefore-70&&composer()===field&&composer().value===researchDraft&&
     !q('.cx-log').offsetHeight&&$('kdTarget').offsetWidth,'compact knowledge chat keeps its real composer and target')
   await snapshot('compact')
   await go('home')
   await go('review')
   await shared('compact knowledge collection')
   assert(!q('.cx-log').offsetHeight&&composer().value===researchDraft,'restore compact preference and draft')
   composer().focus()
   await until(()=>q('.cx-log').offsetHeight&&$('p-native').offsetHeight===heightBefore,'expand on focus and keep split')
   assert(composer().value===researchDraft&&$('kdTarget').textContent.includes('自然观察 / 水文'),'restore binding and draft')
   await click('.cx [data-cx=bind]')
   await until(()=>$('kcBind'),'unlink folder')
   $('kcBind').value=''
   await click('#ok')
   assert(!$('kdTarget').textContent.includes('关联保存'),'unlink folder')
   // Only this explicit history action should mount the old Web client.
   await click('.cx [data-cx=history]')
   await click('.cx [data-cx=legacy]')
   await until(()=>legacy()?.contentDocument?.querySelector('[data-composer-input]')&&q('#nativeLamp.online'),'offline knowledge frame')
   const frame=legacy()
   assert(frame.getAttribute('src')==='/offline/knowledge'&&!frame.contentDocument.querySelector('[data-composer-input]').textContent,
     'legacy session has its own draft')
   await until(()=>q('#kdDecision [data-kn=approve]'),'directory approval')
   hit(q('#kdDecision .kd-scroll'),'proposal content')
   $('rvFind').value='无匹配'
   $('rvFind').dispatchEvent(new Event('input'))
   assert(!q(folder('潮汐复测')),'no DSH folder before approval')
   await click('#kdDecision [data-kn=approve]')
   await until(()=>$('kdCurrent').textContent==='潮汐复测','confirmed folder')
   await until(()=>inFolder('潮汐复测')&&$('rvFolderContext')?.textContent.includes('潮汐复测'),'DSH folder in shelf and chat')
   assert(!$('rvFind').value,'reveal approved folder outside previous search')
   hit(q(folder('潮汐复测')),'new DSH folder visible')
   assert(!files().length&&!Knowledge.readingContext().reading,'new DSH folder is empty')
   await click(folder('自然观察'))
   await until(()=>inFolder('自然观察')&&files().length===1,'parent includes child material')
   await showFiles()
   await click('#rvFileRows .rv-leaf')
   await until(()=>$('knBody')?.textContent.includes('样方 A'),'knowledge in center')
   assert(Knowledge.readingContext().reading?.id===files()[0].dataset.value,'DSH follows the opened file')
   assert($('rvCenter').contains($('knBody'))&&$('rvBooks').offsetWidth,'shared shelf')
   await snapshot('material')
   await click('#p-native [data-board=extract]')
   await until(()=>$('rvAI')?.value.includes('需再次测量'),'extract response into review form')
   assert(!$('rvJudgment').value,'keep personal judgment separate')
   await click('#cancel')
   assert(!$('kdReading').hidden,'current material follows the reader')
   assert(legacy()===frame,'preserve legacy frame through approvals and extraction')
   await click('#p-native [data-board=shared]')
   await shared('return from old DSH')
   assert(Board.knowledgeSession()==='dsh-knowledge'&&composer().value===researchDraft,'restore shared DSH draft')
   await click(control('collect'))
   $('rvResearch').value='再找附近河口的降雨量'
   $('rvFolder').value='潮汐复测'
   await click('#ok')
   await until(()=>composer()?.value.includes('降雨量'),'research from reading')
   assert($('kdReading').hidden&&!$('knBody')&&$('kdCurrent').textContent==='潮汐复测','new research detached from previous reading')
   assert(composer().value.includes('公开水位'),'keep previous draft')
   const previous=composer().value
   await chooseModel('Codex')
   assert(Board.knowledgeSession()==='codex-knowledge'&&composer().value===previous,'Codex keeps DSH research draft')
   await chooseModel('DSH')
   assert(Board.knowledgeSession()==='dsh-knowledge'&&composer().value===previous,'DSH keeps the same research draft')
   setDraft('')
   await click('.cx [data-cx=find]')
   assert(composer().value.includes('已有资料'),'local search starter only fills the draft')
   setDraft('')
   await click('.cx [data-cx=classify]')
   assert(composer().value.includes('不修改资料'),'organize starter')
   setDraft('')
   await click(control('collect'))
   $('rvProvider').value='Codex'
   $('rvProvider').dispatchEvent(new Event('change'))
   assert($('rvFolder').value==='','old folder is never silently appended')
   $('rvResearch').value='创建水文研究目录「河口实测/潮位」，收录河口潮位记录，再写一篇有引用的对照报告。'
   await click('#ok')
   await until(()=>composer()?.value.includes('创建水文研究目录'),'Codex knowledge draft')
   assert(Board.knowledgeSession()==='codex-knowledge'&&!composer().value.includes('降雨量')&&
     !composer().value.includes('潮汐复测'),'cleared draft and old destination excluded')
   await click('.cx [data-cx=send]')
   await until(()=>q('#kdDecision [data-kn=approve]'),'Codex folder approval')
   assert(!q('.cx-sheet'),'direct knowledge send retains separate write approval')
   const path='河口实测 / 潮位'
   assert($('kdDecision').textContent.includes(path)&&!q(folder('河口实测')),'no Codex folder before approval')
   await click('#kdDecision [data-kn=approve]')
   await until(()=>inFolder(path)&&q(folder('河口实测')),'Codex parent and empty folder in shelf')
   hit(q(folder(path)),'new nested folder visible')
   assert(!files().length&&!Knowledge.readingContext().reading,'no file before collection approval')
   await snapshot('folder')
   await until(()=>q('#kdDecision [data-kn=approve]')&&$('kdDecision').textContent.includes('河口潮位记录'),'Codex source approval')
   assert(!files().length,'preview does not save source')
   await click('#kdDecision [data-kn=approve]')
   await until(()=>q('#kdDecision [data-kn=approve]')&&$('kdDecision').textContent.includes('两次潮位对照'),'Codex report approval')
   assert(files().length===1&&files()[0].textContent.includes('河口潮位记录'),'only approved source visible')
   const original=files()[0].dataset.value
   const diagram='.kd-map[data-kind="流程图"]'
   const checkDiagram=pane=>{
     const map=pane.querySelector(diagram)
     assert(map?.offsetWidth&&map.textContent.includes('核对复测'),'rendered report diagram in '+pane.id)
     assert(map.querySelector('.kd-ref[data-kn=source]')?.dataset.value===original+':1','diagram links to the original version')
     assert(map.scrollWidth<=map.clientWidth+1&&pane.scrollWidth<=pane.clientWidth+1,'diagram fits '+pane.id)
   }
   await click('#kdDecision [data-kn=preview]')
   checkDiagram($('kdPreview'))
   await click('#kdPreview [data-kn=dismiss]')
   await click('#kdDecision [data-kn=approve]')
   await until(()=>q('.cx-answer')?.textContent.includes('目录已就绪'),'Codex receipt')
   assert(q('.cx-answer table td a')?.textContent.includes('河口潮位记录')&&
     q('.cx-answer table td strong')?.textContent==='两次潮位对照','knowledge receipt table, link and emphasis')
   await until(()=>files().length===2,'report and source in file library')
   assert(Knowledge.readingContext().reading?.id===original,'report does not take over the source')
   assert(document.querySelectorAll('.cx-receipt').length===3&&
     document.querySelectorAll('.cx-receipt [data-kn=resultFile]').length===2,'approved actions have separate receipts')
   const branch='#rvRows [data-rv-folder="'+path+'"]'
   assert(document.querySelectorAll(branch+' .rv-leaf').length===2&&
     q(branch+' [data-value="'+original+'"]')?.textContent.includes('河口潮位记录'),'shelf shows source alongside report')
   await showFiles()
   await click('#rvFiles [data-rv=allFiles]')
   await until(()=>!Knowledge.readingContext().folder&&files().length===3,'clear filter and show full library')
   await click(folder('潮汐复测'))
   await until(()=>inFolder('潮汐复测')&&!files().length,'switch to empty folder')
   assert(!Knowledge.readingContext().reading&&!$('knBody'),'old file detached on folder switch')
   await click(folder(path))
   await until(()=>inFolder(path)&&files().length===2,'return to collected files')
   assert($('rvFileRows').textContent.includes('两次潮位对照')&&$('rvFolderContext').textContent.includes(path),'report and chat target')
   await snapshot('shelf')
   await showFiles()
   await click('#rvFileRows .rv-leaf[data-value="'+original+'"]')
   await until(()=>Knowledge.readingContext().reading?.id===original&&$('knBody')?.textContent.includes('第二次两厘米'),'read collected source')
   assert(inFolder(path)&&!$('kdReading').hidden,'source remains selected in Codex')
   await click('#kdTarget')
   $('kdSaveTo').value='潮汐复测'
   await click('#ok')
   assert(Knowledge.readingContext().saveTo==='潮汐复测'&&Knowledge.readingContext().reading.id===original&&
     $('kdAccess').textContent.includes('当前材料'),'pin a separate write target without expanding access')
   const toolbar=q('#kn .kn-bar')
   if(toolbar.clientWidth>570)assert(toolbar.scrollWidth<=toolbar.clientWidth+1,'knowledge toolbar fits in reader')
   await snapshot('collected')
   const report=files().find(f=>f.textContent.includes('两次潮位对照')).dataset.value
   await showFiles()
   await click('#rvFileRows .rv-leaf[data-value="'+report+'"]')
   await until(()=>Knowledge.readingContext().reading?.id===report,'report open')
   assert(Knowledge.readingContext().saveTo==='潮汐复测','destination independent of navigation')
   await click('#kdTarget')
   $('kdSaveTo').value=''
   await click('#ok')
   assert(!Knowledge.readingContext().saveTo&&$('kdTarget').textContent.includes(path),'release target to follow reading')
   checkDiagram($('knPage'))
   q('#knPage '+diagram).scrollIntoView({block:'center'})
   await snapshot('illustrated')
   await click('#knPage '+diagram+' .kd-ref')
   await until(()=>Knowledge.readingContext().reading?.id===original&&q('#knPage [data-kn=returnReport]'),'diagram citation opens source')
   assert($('knMoreTools').hidden&&q('#knPage [data-kn=study]').offsetWidth,'common reading actions stay visible')
   await click('#knPage .kn-facts [data-kn=side]')
   assert($('knSources').offsetWidth&&$('knSources').textContent.includes(path)&&
     $('knSources').textContent.includes('观测站'),'author and paths in the property panel')
   await click('#knSources [data-kn=side]')
   await click('#knPage [data-kn=moreTools]')
   assert(q('#knMoreTools [data-kn=remember]').offsetWidth,'more reading actions')
   await click('#knPage [data-kn=illustrate]')
   await until(()=>composer()?.value.includes('图文'),'illustrated note request in composer')
   assert(!q('.cx-sheet')&&!composer().readOnly&&Knowledge.readingContext().reading?.id===original,'illustrate only drafts a question about the source')
   const illustrated=composer().value
   await go('home')
   await go('review')
   await until(()=>inFolder(path)&&Knowledge.readingContext().reading?.id===original&&files().length===2,'restore folder, document and chat')
   await shared('restored collection')
   assert(composer().value===illustrated&&Board.knowledgeSession()==='codex-knowledge','restore collection draft and backend')
   await chooseModel('DSH')
   assert(Board.knowledgeSession()==='dsh-knowledge'&&q('.cx-answer')?.textContent.includes('目录已就绪'),'show Codex history in DSH')
   await chooseModel('Codex')
   assert(Board.knowledgeSession()==='codex-knowledge'&&q('.cx-answer')?.textContent.includes('目录已就绪'),'return to Codex history')
   await click('.cx-receipt [data-kn=resultFolder]')
   await until(()=>!Knowledge.readingContext().reading&&inFolder(path),'reopen folder from history receipt')
   await click('.cx-receipt [data-kn=resultFile][data-value="'+report+'"]')
   await until(()=>Knowledge.readingContext().reading?.id===report,'open saved report from receipt')
   assert(composer().value===illustrated,'receipt navigation preserves draft')
   setDraft('')
   await click(control('collect'))
   await click('#content [data-kn=add]')
   $('knTitle').value='复测记录'
   $('knText').value='🌊 第一次记录。\n第二次水位低了两厘米。'
   $('knSubject').value='河岸观察'
   await click('#ok')
   await until(()=>$('knBody')?.textContent.includes('低了两厘米'),'manual collection')
   await click('#knPage [data-kn=study]')
   await until(()=>$('ksProvider'),'study picker')
   assert($('ksProvider').value==='Codex'&&$('ksProvider').options.length===2,'study follows chat')
   $('ksProvider').value='DSH'
   await click('#cancel')
   assert(Board.knowledgeCodex(),'standalone provider does not change chat')
   await click('#knPage [data-kn=study]')
   await until(()=>$('ksProvider'),'study picker reopened')
   await click('#ok')
   await until(()=>$('ksProgress')&&$('content').textContent.includes('本机 Codex CLI'),'Codex study preview')
   await click('#cancel')
   const range=document.createRange()
   const walker=document.createTreeWalker($('knBody'),NodeFilter.SHOW_TEXT)
   const phrase='低了两厘米'
   while(walker.nextNode()&&!walker.currentNode.textContent.includes(phrase)){}
   const node=walker.currentNode,start=node.textContent.indexOf(phrase)
   assert(node.nodeType===Node.TEXT_NODE&&start!==-1,'known phrase in reading')
   range.setStart(node,start);range.setEnd(node,start+phrase.length)
   getSelection().removeAllRanges();getSelection().addRange(range)
   await until(()=>!$('kdSelected').hidden,'selected text actions')
   await snapshot('passage')
   await click('#kdSelected [data-kn=studySelected]')
   await until(()=>$('ksText1')?.value===phrase,'study picker uses the selected quote')
   await click('#cancel')
   await click('#kdSelected [data-kn=noteSelected]')
   assert($('rvQuote')?.value===phrase,'selected passage becomes a note draft')
   await click('#cancel')
   await click('#kdSelected [data-kn=askSelected]')
   await until(()=>composer().value.includes('当前选段'),'selection question remains a draft')
   assert(!composer().readOnly&&Knowledge.readingContext().reading?.quote===phrase,'asking keeps the quote without sending')
   setDraft('')
   range.selectNodeContents($('knBody'))
   getSelection().removeAllRanges();getSelection().addRange(range)
   await until(()=>Knowledge.readingContext().reading?.quote?.includes('低了两厘米'),'Codex text selection')
   await chooseModel('DSH')
   assert(Knowledge.readingContext().reading?.quote?.includes('低了两厘米'),'keep selected passage for DSH')
   await chooseModel('Codex')
   composer().focus()
   for(const key of ['ArrowUp','Escape'])composer().dispatchEvent(new KeyboardEvent('keyup',{key,bubbles:true}))
   assert(Knowledge.readingContext().reading?.quote?.includes('低了两厘米'),'editing the draft keeps reading selection')
   await click('#kdCompact')
   hit($('kdClear'),'selection stays visible in the compact composer')
   await click('#kdCompact')
   composer().value='请核对第二次记录'
   composer().dispatchEvent(new Event('input',{bubbles:true}))
   await click('.cx [data-cx=preview]')
   await until(()=>q('.cx-sheet')?.textContent.includes('低了两厘米'),'Codex selected passage preview')
   await click('.cx-sheet [data-cx=confirm]')
   await until(()=>q('.cx [data-cx="extract:1"]'),'Codex knowledge answer')
   await snapshot('codex')
   await click('#kdClear')
   assert(!Knowledge.readingContext().reading?.quote&&$('kdSelected').hidden,'cleared current selection')
   setDraft('批量收录河岸气象记录，在同目录新建复测计划并追加提醒。')
   await click('.cx [data-cx=send]')
   const approval='#kdDecision [data-kn=approve]'
   await until(()=>q('#kdDecision [data-kd-pick="3"]'),'three batch candidates')
   assert(files().length===1&&q(approval).textContent.includes('3 份'),'no write before batch approval')
   await click('#kdDecision [data-kd-pick="2"]')
   assert(q(approval).textContent.includes('2 份'),'batch count follows selected sources')
   await snapshot('batch')
   await click(approval)
   await until(()=>q(approval)?.textContent.includes('新建 Markdown')&&files().length===3,'batch saved before note')
   assert(['气象记录1','气象记录3'].every(t=>$('rvFileRows').textContent.includes(t))&&
     !$('rvFileRows').textContent.includes('气象记录2'),'only selected sources appear')
   await click(approval)
   await until(()=>q(approval)?.textContent.includes('追加正文')&&files().length===4,'append after creating document')
   await click(approval)
   await until(()=>q('.cx [data-cx="extract:2"]')&&$('kdDecision').hidden,'batch and Markdown completed in same chat')
   assert(q('.cx-turn:last-child .cx-receipt')?.textContent.includes('跳过 1 份'),'batch counts in chat')
   assert(Knowledge.readingContext().reading?.id&&!$('knBody').textContent.includes('记录风向。'),'write does not interrupt reading')
   await snapshot('receipt')
   await click('#p-native [data-board=expand]')
   assert($('p-native').classList.contains('enlarged')&&composer().offsetWidth,'full knowledge chat')
   const latest=q('#nativeBox .cx-end')
   if(!latest.hidden)await click('#nativeBox .cx-end')
   await snapshot('results')
   await click('#p-native [data-board=expand]')
   const plan=files().find(el=>el.textContent.includes('复测计划'))
   const written=await api('knowledgeRead',{scene:'review',id:plan.dataset.value})
   assert(written.markdown&&written.subject==='河岸观察'&&written.version===2&&
     written.versions[0].body==='记录风向。'&&written.versions[1].body==='记录风向。\n\n带上标尺。','append preserves first version')
   const beforeMove=Knowledge.readingContext().reading.id
   await click('.cx-receipt [data-kn=resultFile][data-value="'+written.id+'"]')
   await until(()=>Knowledge.readingContext().reading?.id===written.id,'open plan for version comparison')
   await click('#kn .kn-bar [data-kn=side]')
   await click('#knSources [data-kn=changes]')
   await until(()=>$('kchDiff')?.textContent.includes('带上标尺'),'compare v1 and v2')
   $('kchDecision').value='补充条件'
   $('kchReason').value='补充了复测所需工具，尚未验证测量误差。'
   await snapshot('changes')
   await click('#ok')
   await until(()=>!$('pop').open&&Knowledge.reading()?.viewpoints?.length===1,'record viewpoint separately')
   assert(Knowledge.reading().version===2,'comparison never switches versions')
   if($('knSources').offsetWidth)await click('#knSources [data-kn=side]')
   await click('#kn [data-kn=shelf]')
   $('knQuery').value='气象记录1'
   $('knQuery').dispatchEvent(new Event('input'))
   await until(()=>q('#knItems [data-kn=read]')?.title==='气象记录1','find a single source')
   await click('#knItems [data-kn=read]')
   await until(()=>Knowledge.readingContext().reading&&$('knBody').textContent.includes('测站1'),'open search hit')
   const hitBefore=Knowledge.readingContext().reading
   setDraft('把这篇气象记录移到潮汐复测。')
   await click('.cx [data-cx=send]')
   await until(()=>q(approval)?.textContent.includes('移动这篇材料'),'move selected search hit')
   await click(approval)
   await until(()=>q('.cx [data-cx="extract:3"]')&&Knowledge.readingContext().reading?.rev>hitBefore.rev,'refresh reading revision while filtered')
   assert($('knQuery').value==='气象记录1'&&inFolder('潮汐复测'),'keep filter and rebase reading folder')
   setDraft('继续核对刚移动的记录。')
   await click('.cx [data-cx=send]')
   await until(()=>q('.cx-turn:last-child .cx-answer')?.textContent.includes('测站一'),'ask about the moved document without reopening')
   await click('.cx-receipt [data-kn=resultFile][data-value="'+hitBefore.id+'"]')
   await until(()=>!$('knQuery').value&&inFolder('潮汐复测'),'original batch receipt follows the moved document')
   await click(folder('河岸观察'))
   await showFiles()
   await click('#rvFileRows .rv-leaf[data-value="'+beforeMove+'"]')
   await until(()=>Knowledge.readingContext().reading?.id===beforeMove,'return to evidence')
   await click('.cx [data-cx="continue:2"]')
   await until(()=>$('kcChoices'),'continue from receipts')
   assert(document.querySelectorAll('#kcChoices input:checked').length===3&&
     !$('kcChoices').textContent.includes('气象记录2'),'saved documents only, multiple versions count once')
   await click('#ok')
   await click('.cx [data-cx=attach]')
   await until(()=>$('kcFind'),'project reference picker')
   $('kcFind').value='潮汐复测';$('kcFind').dispatchEvent(new Event('input'))
   await click('#kcChoices input[value="d:潮汐复测"]')
   await snapshot('references')
   await click('#ok')
   assert(document.querySelectorAll('.cx-chips>div').length===4,'add folder to references')
   await click('.cx [data-cx=preview]')
   await until(()=>q('.cx-sheet')?.textContent.includes('本轮指定的知识引用'),'preview explicit sources')
   await click('.cx-sheet [data-cx=close]')
   setDraft('找出提到风力的记录，再检查引用的资料有没有重复。')
   await click('.cx [data-cx=send]')
   await until(()=>q('.cx-turn:last-child .cx-answer')?.textContent.includes('两份风力记录'),'search selected knowledge across folders')
   assert($('kdDecision').hidden&&!q('.cx-chips [data-cx="remove:0"]'),'read-only search consumes references without a write approval')
   setDraft('')
   await click('#kdTasks')
   await until(()=>$('kqURLs'),'queue dialog')
   $('kqPath').value='潮汐复测'
   $('kqURLs').value='https://example.org/sky\nhttps://example.org/retry'
   await click('#kqReview')
   await until(()=>$('kqBack'),'check background imports')
   await click('#ok')
   await until(()=>!$('pop').open&&$('kdTasks').textContent.includes('未完成 1'),'background transfer with partial failure')
   await click('#kdTasks')
   await until(()=>q('#kqFeed [data-kq=retry]'),'only failed links can be retried')
   await click('#kqFeed [data-kq=retry]')
   assert($('kqURLs').value==='https://example.org/retry'&&$('kqPath').value==='潮汐复测','retry scope')
   await snapshot('tasks')
   await click('#kqReview')
   await until(()=>$('kqBack'),'new retry approval')
   await click('#ok')
   await until(()=>!$('pop').open&&$('kdTasks').textContent==='收集任务','background retry saved')
   await click('#kdTasks')
   await until(()=>q('#kqFeed section')?.textContent.includes('已保存 1'),'inspect retry receipt')
   await click('#cancel')
   assert(Knowledge.readingContext().reading?.id===beforeMove,'background jobs keep the reader in place')
   await click('.cx [data-cx="archive:5"]')
   await until(()=>$('kcQuestions'),'archive selected answer')
   await click('#kcChoices input[value="4"]')
   await click('#ok')
   await until(()=>$('kcBody'),'edit multi-turn document')
   assert($('kcBody').value.includes('记录来自测站一')&&$('kcBody').value.includes('两份风力记录')&&
     !$('kcBody').value.includes('有没有重复'),'archive only requested answers')
   const dest=$('kcDest')
   dest.selectedIndex=Array.from(dest.options).findIndex(o=>o.text==='潮汐复测')
   $('kcTitle').value='测站资料核对笔记'
   $('kcBody').value+='\n\n## 下一步\n\n核对风速单位。'
   await snapshot('archive')
   await click('#ok')
   await until(()=>q('.cx-turn:last-child .cx-receipt')?.textContent.includes('测站资料核对笔记'),'archive result in chat')
   const archive=(await api('knowledgeList',{scene:'review'})).rows.find(r=>r.title==='测站资料核对笔记')
   assert(archive?.markdown&&archive.subject==='潮汐复测'&&Knowledge.readingContext().reading?.id===beforeMove,'archive target and preserve reader')
   await click('#kdResearch')
   await click('#krxMain [data-krx=new]')
   $('krxTitle').value='河口测站长期观察'
   $('krxQuestion').value='风力变化是否影响水位测量？'
   $('krxFolder').value='潮汐复测'
   $('krxFacets').value='风力\n测量误差'
   await click('#ok')
   await until(()=>q('#krxMain [data-krx=write]'),'custom research persisted')
   assert($('krxMain').textContent.includes('气象记录1')&&!$('krxMain').textContent.includes('气象记录3'),'folder scoped research')
   await snapshot('research')
   await click('#krxMain [data-krx=coverage]')
   await until(()=>q('#krxMain [data-krx=follow]'),'analyze research gaps')
   assert($('krxMain').textContent.includes('测量误差 · 未找到材料')&&$('krxMain').textContent.includes('气象记录3'),'missing direction and related document')
   await snapshot('gaps')
   await click('#krxMain [data-krx=open]')
   await click('#krxMain [data-krx=write]')
   await until(()=>$('ktQuestion')?.value.includes('风力变化'),'custom report question')
   assert($('ktTopic').selectedOptions[0].text.includes('河口测站长期观察'),'custom topic selected')
   await click('#cancel')
   await click('#kdResearch')
   await click('#krxMain [data-krx=open]')
   await click('#krxMain [data-krx=rules]')
   await click('#krRules [data-rule=new]')
   assert($('krFolder').value==='潮汐复测'&&$('krMode').value==='candidate','topic rules require explicit automatic filing')
   $('krQuery').value='风力，风速，wind'
   await click('#ok')
   await until(()=>q('#krRules [data-rule="pause:0"]'),'save follow rule')
   const trackedSource=Knowledge.reading()
   await api('knowledgeUpdate',{scene:'review',...ptr(trackedSource),patch:{tags:'补充观测条件'}})
   await click('#krRules [data-rule="pause:0"]')
   await until(()=>q('#krRules')?.textContent.includes('编辑并恢复'),'pause topic watch')
   assert(Knowledge.reading()?.id===trackedSource.id&&Knowledge.reading().rev>trackedSource.rev,'rule refresh preserves reading and updates revision')
   await click('#cancel')
   if($('knMoreTools').hidden)await click('#knPage [data-kn=moreTools]')
   await click('#knPage [data-kn=sharing]')
   await until(()=>$('kgTarget'),'knowledge grants')
   $('kgTarget').value='review'
   $('kgText').value='低了两厘米'
   await click('#ok')
   await until(()=>$('kgBack'),'verify exact grant')
   assert($('content').textContent.includes('1 小时')&&!$('content').textContent.includes('第一次记录'),'scope and duration')
   await snapshot('sharing')
   await click('#ok')
   await until(()=>!$('pop').open,'grant saved')
   await click('#knPage [data-kn=sharing]')
   await until(()=>q('#kgHistory [data-revoke]'),'manage grants')
   await click('#cancel')
   await click('#knPage [data-kn=outcomes]')
   await until(()=>$('koKind'),'choose knowledge outcome')
   $('koQuote').value='低了两厘米'
   $('koTitle').value='核对河口测站读数'
   $('koNext').value='在同一时间、同一测点连续复测三天，同时记录风速。'
   await click('#ok')
   await until(()=>$('koReview'),'review knowledge outcome')
   assert($('koReview').textContent.includes('第 2 行')&&$('koReview').textContent.includes('低了两厘米'),'review only selected passage')
   await snapshot('outcomes')
   await click('#ok')
   await until(()=>q('#koSaved [data-act=open]'),'saved review task and refresh')
   await click('#ok')
   await click('#knPage [data-kn=outcomes]')
   $('koKind').value='memory'
   $('koKind').dispatchEvent(new Event('change'))
   $('koQuote').value='低了两厘米'
   $('koRule').value='对比测站数据前先核对观测时间。'
   $('koExcept').value='站点使用不同时区时先换算。'
   await click('#ok')
   await until(()=>$('koReview')?.textContent.includes('待本人批准'),'memory approval boundary')
   await click('#ok')
   await until(()=>q('#koSaved [data-act=history]'),'memory candidate created')
   await click('#koSaved [data-act=history]')
   await until(()=>$('content').textContent.includes('记忆依据与版本'),'inspect candidate')
   assert($('content').textContent.includes('低了两厘米')&&$('content').textContent.includes('候选'),'memory evidence and status')
   await click('#cancel')
   await click('#kdResearch')
   await click('#krxMain [data-krx=open]')
   await click('#krxMain [data-krx=coverage]')
   await click('#krxMain [data-krx=follow][data-key="1"]')
   await until(()=>composer()?.value.includes('补查「测量误差」'),'research gap draft')
   assert(Knowledge.readingContext().folder==='潮汐复测','switch to research scope before asking')
   setDraft('持续关注潮汐复测目录的测量误差，想自动归档。')
   await click('.cx [data-cx=send]')
   await until(()=>$('kdAutoFile'),'choose filing permission')
   assert(!$('kdAutoFile').checked&&q(approval).textContent.includes('仅收候选'),'no preapproved filing')
   await click('#kdAutoFile')
   assert(q(approval).textContent.includes('确认自动归档'),'explicit filing decision')
   await snapshot('watch')
   await click(approval)
   await until(()=>q('.cx-turn:last-child .cx-answer')?.textContent.includes('跟踪已保存'),'watch receipt')

   {
   // Phase 4A. Propose via the shared conversation, edit before authorization,
   // follow without granting the hidden reader, then resume the topic from disk.
   setDraft('规划长期记忆研究，分方向收集并写报告。')
   await click('.cx [data-cx=send]')
   await until(()=>q(approval)?.textContent.includes('保存研究计划'),'research proposal')
   await click(approval)
   await click('#kpPanel [data-kp=edit]')
   $('kpSteps').value=$('kpSteps').value.split('\n').slice(0,2).join('\n')
   await click('#ok')
   await click('#kpPanel [data-kp=all]')
   await until(()=>$('ok').textContent.includes('授权执行'),'review plan grant')
   assert(!$('kpPanel').textContent.includes('obsolete')&&$('kpPanel').textContent.includes('最多新增 2'),'edited scope')
   await snapshot('plan-scope')
   await click('#ok')
   await click('#kpPanel [data-kp=follow]')
   await until(()=>$('kpSample')?.textContent.includes('记忆存储对照'),'latest evidence in follow view')
   assert(!Knowledge.readingContext().folder&&!Knowledge.readingContext().reading,'follow does not authorize sources')
   await until(()=>$('rvFileRows').textContent.includes('记忆存储对照')&&
     $('rvRows').textContent.includes('记忆存储对照'),'both rails follow the committed evidence')
   await snapshot('plan-live')
   await click('#kpLive [data-kp=return]')
   assert($('rvFileScope').textContent.includes('潮汐复测'),'restore original rail scope')
   await Knowledge.start({folder:archive.subject,id:archive.id})
   await until(()=>$('kwText'),'open editable article')
   const editor=$('kwText'),initial=editor.value
   editor.value+='\n仅本机未保存的实验草稿'
   editor.dispatchEvent(new Event('input',{bubbles:true}))
   $('knPage').scrollTop=65
   const readerPosition=$('knPage').scrollTop
   await until(()=>$('kdPlans').textContent.includes('待核订'),'finish after hiding task')
   assert($('kwText')===editor&&editor.value.endsWith('实验草稿')&&!Knowledge.readingContext().reading&&
     $('knPage').scrollTop===readerPosition,'background filing preserves scroll, draft and scope')
   editor.value=initial;editor.dispatchEvent(new Event('input',{bubbles:true}))
   await click('#kdPlans')
   await click('#kpPanel .krx-card')
   await click('#kpPanel [data-kp=draft]')
   await until(()=>$('kpText')?.value.includes('[2]'),'report cites two original sources')
   $('kpText').value='## 研究结论\n\n分别评估存储 [1] 和冲突 [2]，现有节选不足以证明性能改善。\n\n## 下一步\n\n对照过期记忆的命中率。'
   await snapshot('plan-report')
   await click('#ok')
   await until(()=>$('kpProgress')?.textContent.includes('研究报告已保存'),'confirmed report')
   assert($('kdPlans').textContent==='研究任务','clear review badge after confirmed publication')
   await click('#cancel')
   const memoryFolder='Agent / 长期记忆'
   const library=await api('knowledgeList',{scene:'review'})
   const directory=library.folders.find(f=>f.path===memoryFolder).id
   assert(library.rows.filter(r=>r.subject.startsWith(memoryFolder)).length===3,'two materials and one report')
   const topic=await api('knowledgeResearchSave',{scene:'review',title:'长期记忆研究',folder:memoryFolder,
     directory,question:'如何核对失效的记忆？',facets:['冲突','遗忘'],confirm:true})
   await click('#kdResearch')
   await click('#krxMain [data-key="'+topic.id+'"]')
   await click('#krxMain [data-krx=progress]')
   await until(()=>$('kpg-work'),'topic progress')
   $('kpg-work').value='已比较两份资料'
   $('kpg-nextStep').value='复核冲突样本'
   $('kpg-judgment').value='私有选择'
   await click('#ok')
   await until(()=>q('#kpg pre')?.textContent.includes('复核冲突样本'),'saved progress appears')
   assert(!q('#kpg pre').textContent.includes('私有选择'),'local judgment excluded')
   await snapshot('plan-progress')
   await click('#kpg [data-krx=resume]')
   await until(()=>composer()?.value.includes('复核冲突样本'),'preview only, no automatic send')
   assert(!composer().value.includes('私有选择')&&Knowledge.readingContext().folder===memoryFolder,'resume folder')
   setDraft('继续上次没有完成的研究。')
   await click('.cx [data-cx=send]')
   await until(()=>q(approval)?.textContent.includes('提供专题进度'),'approve context in conversation')
   assert(!$('kdDecision').textContent.includes('私有选择'),'no judgment in approval')
   await click(approval)
   await until(()=>q('.cx-turn:last-child .cx-answer')?.textContent.includes('上次计划先复核'),'resume with saved next step')
   }

   await click(folder('河岸观察'))
   await showFiles()
   await click('#rvFileRows .rv-leaf[data-value="'+beforeMove+'"]')
   await until(()=>Knowledge.readingContext().reading?.id===beforeMove,'return after filing consent')
   await click('.cx [data-cx="extract:1"]')
   assert($('rvAI')?.value.includes('仍需复测')&&!$('rvJudgment').value,'Codex answer separate from judgment')
   assert($('rvQuote').value.includes('低了两厘米'),'verified excerpt')
   $('rvQuote').value='低了两厘米'
   $('rvHeading').value='复测结论'
   $('rvJudgment').value='样本不足，明天再测。'
   $('rvNext').value=Review.stamp()
   await click('#ok')
   await until(()=>q('#rvMain .rv-source'),'linked note')
   assert(q('#rvMain blockquote').textContent==='低了两厘米'&&$('rvMain').textContent.includes('明天再测'),'source and judgment')
   assert($('rvFileRows').textContent.includes('到期回看'),'due queue')
   await click('#rvMain [data-rv=verify]')
   await until(()=>$('rvPeerText')?.textContent.includes('第一次记录'),'compare with saved source')
   assert(q('#rvPeerText mark').textContent==='低了两厘米','highlight after non-BMP character')
   await click(mode('desk'))
   await shared('review grant')
   const originalDraft=composer().value
   await click('.cx [data-cx=attach]')
   await click('.cx [data-cx^="share:"]')
   await click('.cx [data-cx^="useShare:"]')
   setDraft('将观测结果与本次复盘对照。')
   await click('.cx [data-cx=send]')
   await until(()=>q('.cx-sheet [data-cx=confirm]'),'shared excerpt requires preview')
   assert(q('.cx-sheet').textContent.includes('低了两厘米')&&!q('.cx-sheet').textContent.includes('第一次记录'),'only the authorized excerpt')
   await snapshot('shared')
   await click('.cx-sheet [data-cx=close]')
   await click('.cx-chips [data-cx^="remove:"]')
   setDraft(originalDraft)
   const source=(await api('knowledgeList',{scene:'review'})).rows.find(r=>r.title==='复测记录')
   await api('knowledgeUpdate',{scene:'review',...ptr(source),patch:{title:source.title,body:'第三次记录。',coverage:'节选'}})
   await click('#rvMain [data-rv=verify]')
   await until(()=>q('#rvPeerText button')?.textContent.includes('当前版 v2'),'newer version available')
   assert(!$('rvEvidence').hidden,'warn immediately when the comparison finds a newer version')
   assert(q('#rvPeerText mark').textContent==='低了两厘米'&&!$('rvPeerText').textContent.includes('第三次'),'compare cited version first')
   await click('#rvPeerText button')
   assert(!q('#rvPeerText mark')&&$('rvPeerText').textContent.includes('第三次'),'explicit current version')
   await click('#rvPeerText button')
   assert(q('#rvPeerText mark').textContent==='低了两厘米','restore exact cited version')
   await click('#p-native [data-rv=chat]')
   await snapshot('evidence')
   await click('#rvClosed')
   await click(mode('desk'))
   await click('#rvMain [data-rv=basis]')
   await until(()=>q('#rvLocate mark'),'original version and selection')
   assert($('content').textContent.includes('当前已是 v2'),'open citation snapshot instead of new version')
   assert(q('#rvLocate mark').textContent==='低了两厘米'&&$('content').textContent.includes('第 2 行'),'exact return')
   await click('#ok')
   await until(()=>$('rvEvidence')&&!$('rvEvidence').hidden,'return to note and flag changed source')
   await shared('back to review')
   assert(composer().value===draft&&!draft.includes('公开水位')&&q('.cx-answer')?.textContent.includes('同一把标尺'),
     'separate review history')
   await click('#rvRows .gold')
   assert($('rvMain').textContent.includes('草稿'),'back to saved note')
   $('rvMain').scrollTop=110
   setDraft('')
   await click(control('chat'))
   sessionStorage.reviewRestart='1'
   location.reload()
   return false
 }
 async function checkReview(){
   await click('#boardbar [data-rv=overview]')
   await until(()=>q('.rv-topic'),'topics')
   const line=q('.rv-cover h2').textContent
   await click('[data-rv=next]')
   assert(line!==q('.rv-cover h2').textContent,'another prompt')
   if(reviewOnly){
     await click('.rv-row [data-rv=open]')
     await click('.rv-pagebar [data-rv=more]')
     $('rvDue').value=Review.stamp()
     await click('#ok')
     await until(()=>!$('pop').open,'save due date')
     await click('#rvMain [data-rv=result]')
     assert(q('.rv-result'),'record a result from the reader')
     await click('#cancel')
     await click('#boardbar [data-rv=overview]')
     await snapshot('due')
     await click('.rv-ticket[data-rv=result]')
     const original=q('.rv-result pre').textContent
     await click('#cancel')
     await click('.rv-nav [data-value=due]')
     await click('.rv-row [data-rv=result]')
     assert(q('.rv-result pre').textContent===original,'cancel keeps original note and date')
     $('rvOutcome').value='复查过两次'
     $('rvChange').value='固定机位'
     await click('#ok')
     await until(()=>!$('pop').open&&!q('.rv-row'),'clear due date on completion')
     await click('.rv-nav [data-value=recent]')
     await click('.rv-row [data-rv=open]')
     await click('.rv-pagebar [data-rv=preview]')
     assert($('rvBody').value===original+'\n\n## '+Review.stamp()+' 回看\n\n复查过两次\n\n下一步　固定机位','append review to original note')
     await click('#boardbar [data-rv=overview]')
   }
   await click('.rv-topic[data-value=knowledge]')
   await until(()=>q('#kn .kn-bar'),'knowledge')
   if(innerWidth<=855&&!$('p-native').hidden)await click('#boardbar [data-rv=chat]')
   const shelf=$('knShelf')
   await click('#kn [data-kn=focus]')
   assert(!$('topNavigation').offsetHeight&&document.body.classList.contains('kn-focus'),'focus')
   await click('#kn [data-kn=focus]')
   assert($('topNavigation').offsetHeight&&shelf===$('knShelf'),'restore knowledge')
   await click('#boardbar [data-rv=overview]')
   await click('.rv-topic[data-value=news]')
   await until(()=>$('dn')||q('[data-rv=daily]'),'daily reader')
   if(reviewOnly){
     await until(()=>q('.dn-cover .dn-orb #dnLight')&&q('#part0 .dn-analysis'),'daily issue')
     checkReviewWidth()
     const checkArticle=()=>{
       const box=$('dnScroll'),rect=s=>q(s).getBoundingClientRect()
       assert(box.scrollWidth===box.clientWidth&&rect('.dn-cover').width>=box.clientWidth-82,'daily cover fits reader')
       const wide=q('.dn-work').clientWidth>=1120
       for(const [a,b] of [['.dn-thesis','.dn-quick'],['#part0 .dn-events','#part0 .dn-analysis']]){
         assert(wide?rect(a).right<=rect(b).left:rect(a).bottom<=rect(b).top,'daily columns follow reader width')
       }
     }
     checkArticle()
     await snapshot('daily')
     await click('#boardbar [data-rv=chat]')
     checkArticle()
     await click('#boardbar [data-rv=chat]')
     await click('.dn-quick [data-key=part1]')
     assert($('dnScroll').scrollTop>0,'daily section navigation')
   }
   await click('#boardbar [data-rv=overview]')
   await click('#boardbar [data-rv=board]')
   await until(()=>q('.rv-scene.component-board #boardStatus'),'review component board')
   if(reviewOnly)await snapshot('review-board')
   await click('#boardbar [data-rv=library]')
   await until(()=>q('.rv-topic'),'back to library')
 }
 async function checkTaskBoard(id){
   await until(()=>$('boardStatus')&&$('query'),'task board '+id)
   await shared(id)
   const layout=()=>api('boardOpen',{scene:id}).then(b=>JSON.stringify(b))
   const before=await layout()
   hit(q('#boardbar [data-board=catalog]'),'components '+id)
   await checkSharedTools(id)
   await click('#main [data-act=new]')
   const fields=S.scenes[id].fields
   for(const [i,name] of fields.entries()){
     const field=$('f'+i)
     assert(field.closest('label').textContent.includes(name),'field '+id+' '+name)
     field.value=id+' '+i
     field.dispatchEvent(new Event('input',{bubbles:true}))
   }
   const draft=$('f0')
   draft.setSelectionRange(0,3,'backward')
   Appearance.open()
   await click('[data-interface=classic]')
   assert(!q('.boardContext').offsetWidth,'classic toolbar')
   await click('[data-interface=lanhuan]')
   await click('#closeSettings')
   assert(draft===$('f0')&&draft.selectionDirection==='backward'&&dirty,'draft '+id)
   assert(before===await layout()&&scene===id,'layout '+id)
   const confirmBefore=window.confirm
   try{
     window.confirm=()=>true
     await click('#main [data-act=back]')
   }finally{window.confirm=confirmBefore}
   assert(!dirty&&scene===id&&view==='home','back '+id)
 }
 async function checkCanvas(){
   const saved=()=>api('boardOpen',{scene:'inspiration'})
   const settle=async()=>{
     await until(()=>$('boardStatus')?.textContent==='已存本机','layout saved')
     return saved()
   }
   const action=a=>'[data-board="'+a+'"]'
   const menu=async a=>{
     await click('#boardbar '+action('layout'))
     await click('#pop '+action(a))
   }
   const input=(id,value)=>{
     const field=$(id)
     field.value=value
     field.dispatchEvent(new Event('input',{bubbles:true}))
   }
   const note=q('#p-note textarea')
   if(edition==='restart'||edition==='rollback'){
     assert(note.value==='雨声 · 线索'&&$('studio').classList.contains('locked'),'reopened layout')
     assert(!$('p-steps').hidden&&q('#p-steps input').checked,'reopened checks')
     const layout=await saved(),key=innerWidth<900?'small':'wide'
     for(const [k,x,,w,h] of layout[key]){
       const el=$('p-'+k)
       assert(el.style.gridColumnStart===String(x+1)&&el.style.gridColumnEnd==='span '+w&&el.style.gridRowEnd==='span '+h,'saved grid '+k)
     }
     return
   }
   const grid=getComputedStyle($('studio'))
   assert(grid.rowGap===grid.columnGap&&grid.rowGap==='12px','grid step')
   const original=await saved()
   await checkZoom(true)
   assert(JSON.stringify(original)===JSON.stringify(await saved()),'zoom must not write layout')
   await click('#htheme')
   await snapshot('inspiration-light')
   await checkSharedTools('inspiration')
   await click('#htheme')
   await click('#p-work '+action('expand'))
   assert($('p-work').classList.contains('enlarged'),'expand work')
   await click('#p-work '+action('expand'))
   await click('#boardbar '+action('catalog'))
   await click('#pop [data-board=add][data-k=steps]')
   await settle()
   await click('#p-steps input')
   await settle()
   await menu('undo')
   assert($('p-steps').hidden,'undo add')
   await click('#boardbar '+action('catalog'))
   await click('#pop [data-board=add][data-k=steps]')
   await settle()
   await menu('swap')
   const swapped=await settle()
   const key=innerWidth<900?'small':'wide',other=key==='wide'?'small':'wide'
   const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
   await click('#p-note .panelTools '+action('tune'))
   input('gh',6)
   await click('#ok')
   const resized=await settle()
   assert(same(swapped[other],resized[other])&&!same(swapped[key],resized[key]),'independent width')
   assert(resized[key].find(r=>r[0]==='note')[4]===6,'resized note')
   const text=q('#p-note textarea')
   text.value='雨声 · 线索'
   text.dispatchEvent(new Event('input',{bubbles:true}))
   await Board.prepareExit()
   await menu('lock')
   const locked=await settle()
   assert(locked.locked&&locked.rev>original.rev&&locked.notes.note===text.value,'locked and saved')
   assert(!q('#p-note .sizer').offsetWidth,'locked resize')
   await shared('locked canvas')
   const slot=composer()
   const field=q('#p-note textarea')
   field.focus()
   field.setSelectionRange(0,2,'backward')
   Appearance.open()
   await click('[data-interface=classic]')
   await click('[data-interface=lanhuan]')
   await click('#closeSettings')
   assert(slot===composer()&&!legacy(),'same shared composer after theme switch')
   assert(field===q('#p-note textarea')&&field.selectionDirection==='backward','note selection')
   assert(same(locked,await saved()),'no layout write on theme switch')
   await click('#main [data-act=new]')
   input('title','雨落屋檐')
   input('f0','原话')
   input('f1','补充线索')
   const confirmBefore=window.confirm
   window.confirm=()=>false
   await click(nav('career'))
   window.confirm=confirmBefore
   assert(scene==='inspiration'&&dirty&&$('f0').value==='原话','cancel draft')
   await click('#main [data-act=save]')
   assert(current.rev===1&&current.fields[0]==='原话'&&current.fields[1]==='补充线索','saved task')
   await click('#p-native [data-board=quote]')
   assert(q('#pop [data-board=citeTask]').dataset.k===current.id,'quote saved task')
   await click('#cancel')
 }
 try{
   await until(()=>q('#hlake')&&$('hlake').width>500,'dashboard')
   const root=document.documentElement
   if(reviewOnly){if(await checkDesk())finish('PASS');return}
   if(edition==='rollback'){
     await until(()=>document.readyState==='complete','rollback start')
     assert(root.dataset.ui==='classic','invalid preference fallback')
     const tasks=JSON.stringify(S.tasks)
     const visit=async(ui)=>{
       for(const id of Object.keys(S.scenes)){
         await go(id)
         assert(root.dataset.ui===ui&&scene===id,'revisit '+id)
         if(id==='inspiration'){
           await until(()=>$('boardStatus'),'saved board')
           await checkCanvas()
         }
         if(id==='invest'){
           const question=()=>$('investment').shadowRoot.querySelector('#mistQuestion')
           await until(question,'research workspace')
           const field=question()
           field.value='请检查目前的变化和反向证据'
           field.dispatchEvent(new Event('input'))
           field.focus()
           field.setSelectionRange(2,7,'backward')
           const confirmBefore=window.confirm
           let warned=false
           try{
             window.confirm=()=>{warned=true;return true}
             await SymbioDesktop.perform('video')
             assert(scene==='video'&&warned,'notice before leaving research')
             await SymbioDesktop.perform('invest')
           }finally{window.confirm=confirmBefore}
           await until(question,'research return')
           const back=question()
           assert(back.value===field.value&&back.selectionStart===2&&back.selectionEnd===7&&
             back.selectionDirection==='backward'&&back.getRootNode().activeElement===back,'return to research selection')
           back.value=''
           back.dispatchEvent(new Event('input'))
         }
         if(id==='media'){
           await until(()=>$('production').shadowRoot.querySelector('.platforms'),'saved media')
           if(ui==='lanhuan')await checkMaker(id)
         }
       }
       await go('home')
       assert(JSON.stringify(S.tasks)===tasks,'no changes to tasks')
     }
     for(const ui of ['classic','lanhuan','classic']){
       Appearance.open()
       await click('[data-interface='+ui+']')
       await click('#closeSettings')
       await visit(ui)
     }
     return finish('PASS')
   }
   if(edition==='restart'||edition.startsWith('missing')){
     await until(()=>document.readyState==='complete','styles settled')
     if(edition.startsWith('missing')){
       assert(root.dataset.ui==='classic'&&$('apWarning').textContent&&$('railSwitch').hidden,'cold start fallback')
       assert(localStorage.getItem('symbio.interface.v1')===(edition==='missing'? 'lanhuan':null),'keep saved preference')
       return finish('PASS')
     }
     assert(root.dataset.ui==='lanhuan'&&$('topNavigation').offsetHeight===54&&!$('apWarning').textContent,
       'saved appearance on cold start '+root.dataset.ui+' '+$('apWarning').textContent+' '+getComputedStyle(root).getPropertyValue('--lh-ready'))
     await go('inspiration')
     await until(()=>$('boardStatus'),'reopen')
     await checkCanvas()
     return finish('PASS')
   }
   assert(root.dataset.ui===edition,'default lanhuan or saved classic')
   assert(localStorage.getItem('symbio.interface.v1')===(lan?null:'classic'),'startup must not rewrite preference')
   if(lan){
     Appearance.open()
     await click('[data-mode=dark]')
     await click('#closeSettings')
     assert(root.dataset.ui==='lanhuan'&&$('topNavigation').offsetHeight===54,'single bar')
     if(innerWidth>=1190){
       await click('#railSwitch')
       assert(document.body.dataset.rail==='mini','mini')
       hit(q(nav('media')),'compact last scene')
       await click('#railSwitch')
       assert(document.body.dataset.rail==='full','expanded')
     }
     if(document.body.dataset.rail==='drawer'){
       assert(!$('hscenes').offsetWidth,'hidden drawer')
       await click('#railSwitch')
       assert($('railDrawer').open&&document.activeElement===q(nav('home')),'drawer focus')
       await snapshot('drawer')
       key(document.activeElement,'Escape')
       assert(!$('railDrawer').open&&document.activeElement===$('railSwitch'),'drawer restore')
       await click('#railSwitch')
     }
   }
   const ids=Object.keys(S.scenes)
   assert(ids.length===9&&$('sceneRail').childElementCount===10,'scene count')
   assert($('sceneRail').scrollWidth<=$('sceneRail').clientWidth+1,'scene rail clipped')
   for(const b of $('topNavigation').querySelectorAll('button')){
     if(b.closest('[hidden]')||$('railDrawer').open&&!b.closest('#railDrawer'))continue
     b.scrollIntoView({block:'nearest'})
     hit(b,b.getAttribute('aria-label')||b.id)
   }
   const first=q(nav('home'))
   first.focus()
   key(first,'ArrowLeft')
   assert(document.activeElement===q(nav(ids[8])),'wrap to last scene')
   key(document.activeElement,'ArrowRight')
   key(first,'ArrowRight',{isComposing:true,metaKey:true})
   assert(document.activeElement===first,'wrap to home')
   if(lan){
     key(first,'ArrowDown',{isComposing:true})
     assert(document.activeElement===first,'IME navigation')
     key(first,'ArrowUp')
     assert(document.activeElement===q(nav(ids[8])),'vertical navigation')
     Home.dismissRail()
     window.SymbioDesktop.toggleNavigation()
     assert(!$('topNavigation').offsetHeight&&getComputedStyle(document.body).paddingLeft==='0px','hide all')
     window.SymbioDesktop.toggleNavigation()
   }
   if(lan){
     await sleep()
     assert($('hscenes').scrollWidth<=$('hscenes').clientWidth+1,'side overflow')
   }
   if(lan){
     assert(!$('hMotion').hidden,'halo available')
     if(!$('hMotion').disabled){
       await click('#hMotion')
       assert($('hMotion').title==='恢复光环动效','pause halo')
       await click('#hMotion')
       assert($('hMotion').title==='暂停光环动效','resume halo')
     }
     root.classList.add('reduce-motion')
     await sleep()
     assert($('hMotion').disabled,'motion preference')
   }
   await snapshot('home')
   if(lan){
     await checkZoom()
     await click('#htheme')
     await snapshot('home-light')
     await click('#htheme')
     root.classList.remove('reduce-motion')
     const card=q('#hresume button')
     Settings.layout('list')
     hit(card,'recent list')
     Settings.layout('cards')
     assert(q('#hresume button')===card,'recent cards')
   }
   assert(q('.htitle').textContent==='检查 <原文> & 引用','task escaping')
   await click('[data-home="filter"][data-key="2"]')
   assert(!q('.htask'),'completed filter')
   await click('[data-home="tasks"]')
   assert(q('#hresults .htitle'),'all tasks')
   await click('#hmodal .hopen')
   assert(view==='edit'&&scene==='read','open task')
   const input=$('title')
   input.value='不能丢失的草稿'
   input.dispatchEvent(new Event('input',{bubbles:true}))
   input.focus()
   input.setSelectionRange(1,5,'backward')
   await shared('reading task')
   const chatInput=composer(),frames=[...document.querySelectorAll('iframe')]
   const original=localStorage.getItem('symbio.appearance.v1')
   Appearance.open()
   const requests=performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/api')).length
   for(const ui of ['lanhuan','classic']){
     await click('[data-interface='+ui+']')
     assert(root.dataset.ui===ui&&localStorage.getItem('symbio.interface.v1')===ui,'interface preference')
     assert($('title')===input&&input.selectionStart===1&&input.selectionEnd===5&&input.selectionDirection==='backward','interface selection')
     assert(frames.every((frame,i)=>document.querySelectorAll('iframe')[i]===frame),'iframe identity')
     assert(composer()===chatInput,'shared composer identity')
     assert(localStorage.getItem('symbio.appearance.v1')===original,'theme preference unchanged')
   }
   assert(performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/api')).length===requests,'interface requests')
   const css=q('link[href="/lanhuan.css"]')
   css.disabled=true
   await click('[data-interface=lanhuan]')
   assert(root.dataset.ui==='classic'&&$('apWarning').textContent,'missing stylesheet fallback')
   css.disabled=false
   if(lan)await click('[data-interface=lanhuan]')
   await click('#closeSettings')
   await click('#hmanage')
   await click('[data-home=first][data-key=video]')
   assert(q('#sceneRail button:nth-child(2)').dataset.key==='video','move to first')
   assert(q(nav('video')).getAttribute('aria-keyshortcuts')==='Meta+1','digit order')
   await click('[data-home=down][data-key=video]')
   assert(q(nav('video')).getAttribute('aria-keyshortcuts')==='Meta+2','move down')
   await click('[data-home=reset]')
   await click('#hmodal .hmain')
   assert($('title')===input&&input.value==='不能丢失的草稿'&&dirty,'draft after reorder')
   const confirmBefore=window.confirm
   window.confirm=()=>false
   await click(nav('invest'))
   assert($('title')===input&&scene==='read','cancelled navigation')
   window.confirm=()=>true
   await go('home')
   window.confirm=confirmBefore
   assert(q('#hresume .hentry').dataset.act==='open'&&q('#hresume strong').textContent==='检查 <原文> & 引用','saved task on home')
   assert(!localStorage.getItem('symbio.recent.v1.personal').includes('原文'),'no task body in browser history')
   await click('#hresume .hentry')
   assert($('title').value==='检查 <原文> & 引用','resume last saved task')
   await go('home')
   await click('[data-act=allDue]')
   assert($('pop').open&&q('#content [data-act=open]'),'due review')
   await click('#cancel')
   await click('.hfind')
   $('hquery').value='测试'
   $('hquery').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))
   assert(!$('hmodal').open,'Escape dismisses non-empty search')
   await click('.hfind')
   $('hquery').value='雪山'
   $('hquery').dispatchEvent(new Event('input'))
   await click('#hresults [data-act=reviewNote]')
   assert(Review.active()&&scene==='review','note result')
   await go('home')
   await click('#zone')
   assert(practice&&!q('.htask')&&q('.hsection h2').textContent==='快速开始','isolated practice')
   await click('#zone')
   assert(!practice&&q('.htask')&&q('.hsection h2').textContent==='继续工作','restore library')
   for(const id of ids){
     await go(id)
     assert(!$('hlake')&&!$('hMotion'),'dashboard detached')
     if(lan){
       assert($('stageTitle').textContent===sc(id),'title '+id)
       assert(document.documentElement.scrollWidth<=innerWidth+1,'overflow '+id)
       if(id==='read'&&innerWidth>=1140)assert($('books').clientWidth>=1140,'reader columns')
       if(id==='media'||id==='video'){
         const width=$('production').clientWidth
         for(const limit of [975,1192,1248])assert(innerWidth<limit||width>=limit,'maker columns '+limit)
       }
     }
     if(lan&&['video','media'].includes(id))await checkMaker(id)
     if(lan&&id==='read')await checkBooks()
     if(lan&&id==='invest')await checkInvestment()
     if(lan&&id==='review')await checkReview()
     if(lan&&['career','film','radar'].includes(id))await checkTaskBoard(id)
     if(id==='inspiration'){
       await until(()=>$('boardStatus'),'board ready')
       await shared(id)
       for(const k of ['native','work','note']){
         const panel=$('p-'+k)
         assert(!panel.hidden&&panel.offsetWidth>0,'missing '+k)
         if(innerWidth>=900)hit(panel.querySelector('.moveZone'),k)
       }
       hit(q('[data-board=catalog]'),'catalog')
       await snapshot(id)
       if(lan)await checkCanvas()
     }
     if(id==='invest'||id==='video'||id==='read'){
       const host=$(({invest:'investment',video:'production',read:'books'})[id])
       assert(!host.hidden&&host.getBoundingClientRect().top>=$('topNavigation').offsetHeight-1,'covered '+id)
     }
   }
   await go('home')
   assert(q('#hresume .hentry').dataset.key===ids[8],'recent order')
   await click('#hmainbar .havatar')
   await click('#hmodal [data-key=rules]')
   assert(view==='rules'&&!scene,'global memory scope')
   await go('invest')
   assert(Invest.active(),'scene from memory page')
   await window.SymbioDesktop.perform('home')
   assert(!scene&&q('#hlake'),'home shortcut')
   const before=Appearance.current().dark
   await click('#htheme')
   assert(Appearance.current().dark!==before,'theme switch')
   await click('#openSettings')
   assert(Settings.isOpen(),'settings')
   if(lan){
     await click('[data-interface=classic]')
     assert(q('#hmainbar #openSettings')&&!document.body.dataset.rail,'restore header')
   }
   await click('#closeSettings')
   finish('PASS')
 }catch(error){finish(String(error)+' '+error.stack)}
})()
