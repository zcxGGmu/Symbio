'use strict'
// Runs against the real frontend and local test records in an offscreen WKWebView.
;(async()=>{
 const lan=document.currentScript.dataset.ui==='lanhuan'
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
   assert(width>0&&height>0&&!el.closest('[inert]')&&el.contains(target),'hidden or covered '+label+' by '+target?.id)
 }
 function key(el,key,options={}){
   el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options}))
 }
 async function click(selector){
   await until(()=>q(selector)&&!busy&&!pending,selector)
   if(q(selector).closest('#hscenes')&&document.body.dataset.rail==='drawer'&&!$('railDrawer').open)
     await click('#railSwitch')
   const el=q(selector)
   el.scrollIntoView({block:'nearest',inline:'nearest'})
   await sleep()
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
 try{
   await until(()=>q('#hlake')&&$('hlake').width>500,'dashboard')
   const root=document.documentElement
   assert(root.dataset.ui==='classic','default classic')
   if(lan){
     Appearance.open()
     await click('[data-interface=lanhuan]')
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
   const frames=[...document.querySelectorAll('iframe')]
   const original=localStorage.getItem('symbio.appearance.v1')
   Appearance.open()
   const requests=performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/api')).length
   for(const ui of ['lanhuan','classic']){
     await click('[data-interface='+ui+']')
     assert(root.dataset.ui===ui&&localStorage.getItem('symbio.interface.v1')===ui,'interface preference')
     assert($('title')===input&&input.selectionStart===1&&input.selectionEnd===5&&input.selectionDirection==='backward','interface selection')
     assert(frames.every((frame,i)=>document.querySelectorAll('iframe')[i]===frame),'iframe identity')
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
     if(id==='inspiration'){
       await until(()=>$('boardStatus'),'board ready')
       for(const k of ['native','work','note']){
         const panel=$('p-'+k)
         assert(!panel.hidden&&panel.offsetWidth>0,'missing '+k)
         if(innerWidth>=900)hit(panel.querySelector('.moveZone'),k)
       }
       hit(q('[data-board=catalog]'),'catalog')
       await snapshot(id)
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
