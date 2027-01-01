const arms=new Set(),reminders=new Set()
let exercise=null,sourceId='',accepted=null,remembered=false,linkInitialized=false,restoring=false
function count(n){
 accepted=n
 if($('vaCount'))$('vaCount').textContent=String(n)
}
async function library(status){
 if(!desk?.current()||desk.zone||dirty||busy||pending)return
 if(status==='forget-error'){message('无法清除已记住的连接，请检查语音版目录权限。');return}
 linkInitialized=true
 restoring=false
 remembered=status.startsWith('saved-')
 if(remembered)status=status.slice(6)
 const linked=/^[a-f0-9]{64}$/.test(status)
 arms.delete(false)
 sourceId=linked?status:''
 accepted=null
 home()
 if(!linked){
   message(status==='off'?'已断开连接，恢复查询当前工作台。':status==='current'?'已在使用此工作台，无需连接。':'未找到正式资料，请选「本地资料」或其上级目录。')
   return
 }
 const ctx=desk
 try{
   const records=await ctx.list(false)
   if(!ctx.current())return
   ctx.enable(records)
   message('已连接正式工作台。可以问「我的任务」或「我读到哪儿了」。')
 }catch(error){if(ctx.current())message(error.message)}
}
const track=ctx=>'symbio.voice.notice.v1.'+(ctx.zone?'practice':ctx.source||'personal')
function ledger(ctx){
 try{return JSON.parse(localStorage.getItem(track(ctx)))||{}}catch{return {}}
}
function locked(ctx,key){
 if(reminders.has(key)||exercise?.key===key)return false
 const d=ledger(ctx),now=Date.now()
 return now-(d.last||0)<1800000||now-(d.keys?.[key]||0)<86400000||
   (d.day===new Date().toDateString()&&d.count>=3)
}
function announced(s){
 s.announced=true
 const key=s.item.key
 reminders.delete(key)
 // Consume only after audio really starts or a subtitle fallback is shown.
 // A new evidence epoch can re-arm this topic, a cosmetic edit cannot.
 try{desk.feedback(s.item,'mute',s.items)}catch{disable()}
 if(s.trial){exercise=null;return}
 const now=Date.now(),day=new Date().toDateString(),d=ledger(desk)
 const keys=Object.fromEntries(Object.entries(d.keys||{}).filter(([,at])=>now-at<86400000))
 keys[key]=now
 try{localStorage.setItem(track(desk),JSON.stringify({keys,day,last:now,count:d.day===day?d.count+1:1}))}
 catch{arms.delete(desk.zone)}
}
function armed(){return !!desk&&arms.has(desk.zone)&&desk.enabled()}
function disable(){
 if(!desk)return
 arms.delete(desk.zone);exercise=null;paint()
}
function feedback(item,op){
 if(op==='resume'||op==='later')reminders.add(item.key)
 else reminders.delete(item.key)
}
async function offer(items,gate){
 const ctx=desk
 if(!ctx||ChatPicker.isOpen()||(!armed()&&!exercise)||session||permission||!gate()||chat.phase!=='idle'||$('vaText').value.trim())return
 const box=$('vaHost').getBoundingClientRect()
 if(box.top+box.height*.6<0||box.top+box.height*.4>innerHeight)return
 const candidate=items.find(i=>i.key===exercise?.key)||
   items.find(i=>!locked(ctx,i.key))
 if(!candidate)return
 try{
   const fresh=(await ctx.list(true)).find(i=>i.revision===candidate.revision)
   if(!fresh||ctx!==desk||!gate()||session||permission)return
   const trial=exercise?.key===fresh.key
   if(!trial&&!armed())return
   begin(fresh,trial?exercise.mic:true,{automatic:true,gate,trial})
 }catch{if(ctx.current())message('暂时不能核对验收记录，请稍后重试。')}
}
function message(note){lastMessage=note;paint()}
async function talk(item=null,text=''){
 const ctx=desk
 if(!ctx||session||permission)return
 try{
   if(!text)await authorize(ctx)
   if(!ctx.current())return
   if(!item&&ctx.enabled()){
     const all=await ctx.list(true)
     if(!ctx.current())return
     item=all.find(i=>i.key===exercise?.key)||all[0]
   }
   if(ctx.current())begin(item,!text,{text,trial:!!item&&exercise?.key===item.key})
 }catch(err){if(ctx.current())message(err.message)}
}
function vAction(){if(!isOpen())talk()}

// Create ordinary, editable practice records only on an explicit rehearsal request.
// No timer, canned dialogue or pre-recorded summary can stand in for a missing group.
async function practicePair(ctx){
 const existing=(await ctx.list(true)).find(g=>g.records.slice(0,2).every(t=>t.title.startsWith('练习 · ')))
 if(existing)return existing
 if(!ctx.zone||!ctx.current())return
 const label='关键句听不清'
 let topic=label,n=1
 while(S.memories.some(m=>m.scene==='video'&&(m.pattern===topic||m.topic===topic))||
       S.tasks.some(t=>t.scene==='video'&&t.signal===topic))topic=label+' · 练习 '+(++n)
 const source=S.scenes.video
 for(const [title,fix] of [['海岸线的开场旁白','先试听关键句和前后各一句'],['潮汐笔记的第二幕','局部重录，再和字幕逐字对照']]){
   if(!ctx.current())return
   const t=await api('save',{scene:'video',title:'练习 · '+title,fields:[source.example,'','',''],
     text:'虚构语音练习，已对照样片和字幕。',signal:topic,fix,step:source.steps[0],state:'待验收'},true)
   if(!ctx.current())return
   await api('save',{...t,state:'已验收',checks:source.checks.map((_,i)=>i),
     proof:'仅供练习的合成验收记录。',audited:true},true)
 }
 const items=await ctx.list(true)
 return items.find(i=>i.pattern.topic===topic)
}
async function enable(trial,mic){
 let ctx=desk
 try{
   if(mic)await authorize(ctx)
   if(!ctx.current())return
   if(trial&&!ctx.zone){
     if(!await switchZone(true))return
     if(scene){scene='';home()}
     ctx=desk
   }
   if(!ctx?.current()||trial&&!ctx.zone)return
   const items=await ctx.list(false)
   if(!ctx.current())return
   ctx.enable(items)
   if(trial){
     const item=await practicePair(ctx)
     if(!ctx.current())return
     if(!item)throw Error('本次练习没有形成可用的复盘依据。')
     ctx.feedback(item,'resume',[...items,item])
     if(!await sync()||!ctx.current())return
     home()
     ctx=desk
     exercise={key:item.key,mic}
   }
   if(!trial&&mic)arms.add(ctx.zone)
   ctx.activity()
   message(trial?'两项练习已就绪。请在首页停留 8 秒。':'已开启。新增的重复问题会在你回到首页时提醒。')
 }catch(error){if(ctx?.current())message(error.message)}
}
function confirmVoice(trial){
 if(!trial&&armed()){disable();message('已暂停主动语音，保留静默观察。');return}
 const ctx=desk
 const desc=trial?'切换到练习区，创建或复用两项视频验收记录。回到首页停留 8 秒，共生会根据实际记录开口。练习任务保存在本机。':
  '仅对当前资料区生效，退出应用后重新授权。已有观察保留在列表中。发现新的重复问题时，共生会在首页停顿 8 秒后主动开口。'
 ctx.show(trial?'体验一次主动对话':'开启主动语音','sprout',
  `<div id="vaConsent"><p class="hpara">${desc}</p>
   <p class="hpara">允许使用麦克风后，语音会话期间可直接回答和打断。待机时不收音。切走窗口、说「结束对话」或长时间没有回应会关麦。语音在本机识别，不保存录音。联网查询需单独确认。</p>
   <div class="hactions">${trial?'<button class="hbtn" data-allow="text">只听和打字</button>':''}
   <button class="hbtn hmain" data-allow="mic">${trial?'开始语音练习':'允许主动语音'}</button></div></div>`)
 $('vaConsent').onclick=e=>{
   const option=e.target.closest('[data-allow]')
   if(!option||!ctx.current())return
   $('hmodal').close()
   enable(trial,option.dataset.allow==='mic')
 }
}
const micSymbol='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6"/></svg>'
function markup({day,week,greet,icon}){
 const tasks=S.tasks.filter(progress)
 if(!practice&&!linkInitialized){
   linkInitialized=true
   sourceId=S.voiceConnection?.key||''
   remembered=!!S.voiceConnection?.remembered
   restoring=!!sourceId
 }
 const linked=!practice&&sourceId
 const completed=linked?accepted??'…':S.tasks.filter(t=>t.state==='已验收'&&t.scene==='video'&&!t.blocked).length
 return `<section id="vaDesk" data-phase="idle" aria-label="共生语音中枢">
   ${window.Orbit?.horizon()||''}
   <div id="vaHost"></div>
   <aside id="vaStudyAside" class="va-left" hidden></aside>
   <div id="vaWelcome" class="va-left">
    <div class="va-over"><i></i>SYMBIO <b>/</b> 共生中枢</div>
    <h1>${greet}<span>，<br>欢迎回来</span></h1><div class="va-date">${day} · ${week}</div><button type="button" class="fb-entry" data-home="brief">每日简报 ↗</button>
    <div id="vaTasks"><button data-va="agenda">今日优先级 ↗</button><button data-va="ideas" hidden>阅读选题 ↗</button><button data-va="returnResult" hidden></button>${tasks.length?' · '+html(clip(tasks[0].title,12)):''}</div>
    <div class="va-actions">
      <button type="button" class="va-fill" data-act="new">${icon('plus')}新建任务</button>
      <button type="button" data-act="addmem">${icon('pen')}记录记忆</button>
    </div>
   </div>
   <div class="va-right">
     <div class="va-toolbar"><button type="button" id="hobserve" aria-haspopup="dialog">${icon('sprout')}共生观察<span></span></button></div>
     <section id="ffReading" hidden aria-label="本次对话">
       <header><strong>本次对话</strong><span>结束后清空</span></header>
       <div id="ffTurns" tabindex="0" aria-label="本次对话内容"></div>
     </section>
     <div id="vaContext"></div>
     <div id="vaStandby">
       <div class="va-about"><b id="vaCount">${completed}</b> 项视频任务已验收</div>
       <p>${practice?'练习记录与个人资料分开保存。':linked?'正式工作台 · 写入任务需逐次确认。':installedVoice?'使用当前工作台资料。':'使用语音版本机库。'}<br>同一问题出现两次时可提醒。</p>
       <button type="button" data-va="arm"></button>
       <button type="button" data-va="demo">${icon('play')}体验一次主动对话</button>
       ${practice?'':'<button type="button" data-va="library">'+(linked?(remembered?'断开正式工作台并忘记':'断开正式工作台'):'连接正式工作台')+'</button>'}
     </div>
   </div>
   <div id="vaChat">
     <div id="vaState"><span id="vaMeter">${'<i></i>'.repeat(9)}</span><span id="vaStatus"></span></div>
     <div id="vaHeard"></div>
     <div id="vaCaption" aria-live="polite"></div>
     <button type="button" id="ffReadMore" data-va="readMore" aria-controls="ffReading" hidden>阅读完整回答 ↗</button>
     <form id="vaForm">
       <button type="button" data-va="mic" title="语音对话" aria-label="语音对话">${micSymbol}</button>
       <input id="vaText" type="text" autocomplete="off" maxlength="280" aria-label="给共生发消息" placeholder="${installedVoice?'点粒子环或打字，试试「我读到哪儿了」':'点击粒子环说话，或输入问题'}">
       <button type="button" data-va="cut">打断</button>
       <button type="submit" data-va="send" aria-label="发送">${icon('right')}</button>
       <button type="button" data-va="end">结束</button>
     </form>
   </div>
   <div class="va-foot"><button id="vaModel" data-va="model" aria-haspopup="dialog" aria-expanded="false"></button><span id="vaLocal"></span><button type="button" data-va="revoke" hidden>连续发送中 · 停止</button><div class="va-sound">
    <button type="button" id="vaSpeaker" data-va="voices" aria-haspopup="dialog">${speakerIcon}<b></b> ▾</button>
    <button type="button" data-va="motion" title="切换粒子动效"></button></div></div>
 </section>`
}
// This is an in-memory view of the current turn list. Cards and approvals
// continue to use the original DOM and click handlers alongside it.
function paintReading(root,s,aside){
 const toggle=root.querySelector('[data-va=focus]')
 const view=$('ffReading'),log=$('ffTurns'),more=$('ffReadMore')
 const available=!!toggle&&!aside
 if(!available||(!s&&root.hasAttribute('data-in-call')))root.removeAttribute('data-focus')
 root.toggleAttribute('data-in-call',!!s)
 const executing=root.hasAttribute('data-execution')
 const focused=root.hasAttribute('data-focus')&&!executing
 const last=s?.history.at(-1)
 if(toggle){
   toggle.disabled=!available
   toggle.textContent=executing?'查看对话':focused?'返回工作台':'专注对话'
   toggle.setAttribute('aria-pressed',focused)
 }
 more.hidden=focused||!available||!readingText.has(last)
 view.hidden=!focused
 if(!focused){
   if(log.childElementCount)log.replaceChildren()
   return
 }
 if(!last){
   if(!log.querySelector('.ff-empty')){
     const prompt=document.createElement('div')
     prompt.className='ff-empty'
     prompt.textContent='从一个问题开始。可以打字，也可以点麦克风说话。'
     log.replaceChildren(prompt)
   }
   return
 }
 const entries=s.history
 if(log.querySelector('.ff-empty')||log.childElementCount>entries.length)log.replaceChildren()
 if(log.childElementCount===entries.length)return
 const follow=!log.childElementCount||log.scrollHeight-log.clientHeight-log.scrollTop<32
 for(const message of entries.slice(log.childElementCount)){
   const row=document.createElement('article'),author=document.createElement('b'),body=document.createElement('div')
   row.className=message.role==='user'?'ff-user':'ff-answer'
   author.textContent=message.role==='user'?'你':'流萤'
   body.textContent=readingText.get(message)||message.text
   row.append(author,body)
   log.append(row)
 }
 if(follow){
   const newest=log.lastElementChild
   log.scrollTop+=newest.getBoundingClientRect().top-log.getBoundingClientRect().top
 }
}
function paint(){
 const root=$('vaDesk')
 if(!root||!desk)return
 const s=session,phase=chat.phase,el=key=>root.querySelector(`[data-va="${key}"]`)
 const firefly=!!root.querySelector('.firefly')
 const helix=document.documentElement.hasAttribute('data-helix')
 const run=s?.execution
 const resume=helix&&run?.minimized&&run.state==='done'&&['ideas','study'].includes(run.kind)
 el('ideas').hidden=!helix||resume
 el('agenda').hidden=!!resume
 el('returnResult').hidden=!resume
 el('returnResult').textContent=resume?(run.kind==='study'?'研究结果 · '+run.result.sources.length+' 个来源':
   '阅读选题 · '+run.result.rows.length+' 条想法')+' ↗':''
 const idle=stage?.previewing?'流萤预览':firefly?'流萤待机':'粒子环待机'
 const labels={idle,prepare:'准备中',rising:'正在汇聚',speaking:firefly?'流萤在说':'共生在说',buffering:'准备播报',reply:s?.typing?'文字回复':s?.mic?'我在听':'等待文字回复',thinking:'正在思考',falling:'正在收环'}
 root.dataset.phase=phase
 $('vaStatus').textContent=labels[phase]+' · '+(s?.mic?s.typing?'麦克风开启，暂停转写':s.duplex?'麦克风开启，可直接插话':'麦克风开启，按空格打断':s?.requestMic&&!s.ready?'正在开启麦克风':'麦克风关闭')
 $('vaHeard').textContent=s?.partial||s?.heard?'你　'+(s.partial||s.heard):''
 $('vaCaption').textContent=s?.partial?'':s?s.soundError?'播报不可用 · '+s.line:phase==='thinking'?s.stream||(s.route||'正在核对你的问题')+'…':s.line||'':lastMessage||'有什么想一起看看的？'
 $('vaSpeaker').hidden=!!s
 $('vaSpeaker').querySelector('b').textContent=chosenSpeaker[1]
 $('vaSpeaker').title='试听和选择声音 · '+chosenSpeaker[2]
 const model=$('vaModel'),choice=s?s.choice:voiceChoices.get(desk.zone)
 const title=modelName(choice)
 model.title='选择模型和智能体 · '+title+(choice?.effort?' · '+choice.effort:'')
 model.setAttribute('aria-label',model.title)
 model.disabled=!!permission||!!s&&!s.ready
 if(model.dataset.name!==title){
   model.dataset.name=title
   model.innerHTML=(choice?ChatPicker.logo(choice.backend):'')+'<b>'+html(title)+'</b> ▾'
 }
 el('revoke').hidden=!s?.continuous
 $('vaLocal').hidden=!s||!!s.continuous
 $('vaLocal').textContent=s?.fallback?'已切换到系统语音':s?.route||(s?.item?'本机工作记录':s?.choice?providerName(s.choice)+' · 待提问':modelReady?'本机处理 · Qwen3':'本机处理')
 el('mic').disabled=!!s&&!s.ready
 el('motion').textContent=still?'恢复动效':'暂停动效'
 el('arm').textContent=armed()?'主动语音已开启 · 暂停':'开启主动语音'
 el('arm').classList.toggle('va-on',armed())
 el('end').hidden=!s
 el('cut').hidden=!s?.ready||s.typing||phase==='reply'
 el('send').hidden=!$('vaText').value.trim()
 $('vaText').placeholder=s?.mic?'直接说话，或输入文字':s?'输入文字，按回车发送':firefly?'输入问题，或点麦克风说话':'点击粒子环说话，或输入问题'
 const item=s?.item,records=item?.records||[]
 $('vaStandby').hidden=!!s
 const inPanel=s?.execution?.kind==='study'&&document.documentElement.hasAttribute('data-helix')
 const aside=inPanel?'':studyAside(s)
 $('vaWelcome').hidden=!!aside
 $('vaStudyAside').hidden=!aside
 $('vaStudyAside').innerHTML=aside
 if(!paintExecution(root,s,aside))$('vaContext').innerHTML=s?.card||(s?(item?`<h3>${html(item.pattern.topic)}</h3>
   ${records.slice(0,2).map((t,i)=>`<div class="va-proof"><span>0${i+1}　已验收 · v${t.rev}</span><b>${html(clip(t.title,30))}</b></div>`).join('')}
   <div class="va-actions"><button data-va="why">为什么</button>${item.readOnly?'<span>只读</span>':'<button data-va="draft">起草候选</button>'}</div>`:
   '<h3>'+html(modelName(s.choice))+'</h3><p>直接说话，或在下方输入问题。说「结束对话」回到粒子环。</p>'):'')
 paintReading(root,s,aside)
}
// Keep a single legacy renderer. A late asset response must not replace a newer desk.
let orbitStage
function mountRenderer(ctx){
 const host=$('vaHost')
 let controller,helix
 function orbit(){
   try{
     orbitStage ||= particleStage()
     stage=orbitStage
     stage.mount(host)
   }catch{host.classList.add('va-fallback')}
 }
 function syncRenderer(){
   const selected=document.documentElement.hasAttribute('data-helix')
   if(selected===helix)return
   helix=selected
   controller?.abort()
   controller=new AbortController()
   const {signal}=controller
   stage=null
   host.replaceChildren()
   host.classList.remove('va-fallback')
   if(!helix)orbit()
   else fireflyAssets().then(art=>{
     if(signal.aborted||!ctx.current())return
     stage=fireflyStage(host,art,signal,paint)
     paint()
   }).catch(()=>{
     if(signal.aborted||!ctx.current())return
     controller.abort()
     host.replaceChildren()
     orbit()
     paint()
   })
   paint()
 }
 ctx.signal.addEventListener('abort',()=>{controller?.abort();stage=null},{once:true})
 window.addEventListener('symbio-interface',syncRenderer,{signal:ctx.signal})
 syncRenderer()
}
function mount(ctx){
 if(desk){
   stopSample()
   if(permission){
     bridge(permission.id,'end');permission.reject(Error('已离开工作台。'));permission=null
   }
   end('',true)
   exercise=null
 }
 desk=ctx
 if(!ctx)return
 const root=$('vaDesk'),input=$('vaText'),opts={signal:ctx.signal}
 loadVoiceModels(ctx)
 if(restoring&&ctx.source){
   // Read the counter once without arming speech or changing observation preferences.
   ctx.list(false).then(()=>{
     if(ctx.current())restoring=false
   }).catch(error=>{
     if(ctx.current()){count('—');message(error.message)}
   })
 }
 ctx.signal.addEventListener('abort',()=>{
   if(root.querySelector('#vaModel')?.getAttribute('aria-expanded')==='true')ChatPicker.close()
 },{once:true})
 if(!ctx.enabled())arms.delete(ctx.zone)
 still=matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('reduce-motion')
 try{still=still||localStorage.getItem('symbio.voice.still')==='1'}catch{}
 mountRenderer(ctx)
 root.addEventListener('click',e=>{
   const op=e.target.closest('[data-va]')?.dataset.va
   if(op==='focus'||op==='readMore'){
     const executing=root.hasAttribute('data-execution')
     if(executing)session.execution.minimized=true
     root.toggleAttribute('data-focus',executing||op==='readMore'||!root.hasAttribute('data-focus'))
     paint()
     if(op==='readMore')$('ffTurns').focus({preventScroll:true})
   }
   if((op==='togglePlan'||op==='returnResult')&&session?.execution){
     session.execution.minimized=!session.execution.minimized
     paint()
     root.querySelector('[data-va=togglePlan]')?.focus({preventScroll:true})
   }
   if(op==='reviewPlan'&&['failed','cancelled'].includes(session?.execution?.state)){
     const {plan,fromModel}=session.execution
     interrupt()
     offerPlan(session,plan,fromModel)
   }
   if(op==='reviewStudy'&&session?.execution?.kind==='study'&&['failed','cancelled'].includes(session.execution.state)){
     const query=session.execution.query
     interrupt()
     session.execution=null;session.card=''
     phase('thinking');deadline(session,37000)
     offerStudy(session,session.turn,query)
   }
   if(op==='cut')interrupt()
   if(op==='mic'){
     if(!session)talk()
     else if(session.mic)interrupt()
     else{const item=session.item;end('',true);talk(item)}
   }
   if(op==='arm'||op==='demo')confirmVoice(op==='demo')
   if(op==='library'&&!ctx.zone&&!session&&!permission){
     window.webkit.messageHandlers.voice.postMessage({op:'library',select:!sourceId})
   }
   if(op==='model')chooseVoiceModel()
   if(op==='voices')chooseSpeaker()
   if(op==='approve'&&session?.preview)answer('确认发送')
   if(op==='continuous'&&session?.preview?.scope)answer('确认发送',session.preview.scope)
   if(op==='revoke')revokeContinuous()
   if(op==='omit'&&session?.preview)answer('仅本题')
   if(op==='studyWatch'&&session?.work?.scene==='invest')answer('联合研究我的自选股')
   if(op==='studyPick'&&session?.study)answer('换自选第'+(Number(e.target.closest('[data-index]').dataset.index)+1)+'项')
   if(op==='startStudy'&&session?.study)answer('确认联合研究')
   if(op==='stopStudy'&&session)answer('停止研究')
   if(op==='studyDraft'&&session?.findings)answer('起草研究任务')
   if(op==='search'&&session?.lookup)answer('确认搜索')
   if(op==='retryPublic'&&session?.retry)answer('重试')
   if(op==='readPage'&&session?.lookup)answer('确认读取')
   if(op==='readHit'&&session?.results)answer('读第'+(Number(e.target.closest('[data-hit]').dataset.hit)+1)+'条')
   if(op==='formalDraft'&&session?.draft?.kind==='任务'){
     const {scene,value,text}=session.draft
     reviewFormal(session,{kind:'create',scene,title:value,text})
   }
   if(op==='advance'&&session?.work?.linked){
     const {scene,revision}=session.work
     reviewFormal(session,{kind:'advance',scene,revision,index:Number(e.target.closest('[data-index]').dataset.index)})
   }
   if(op==='editDraft'&&session?.draft)answer('打开草稿')
   if(op==='targetScene'&&session?.draft)answer(sc(e.target.closest('[data-target]').dataset.target))
   if(op==='agenda'){
     if(session)answer('今日优先级')
     else talk(null,'今日优先级')
   }
   if(op==='ideas'||op==='resetIdeas'){
     const prompt='把最近的读书想法整理成视频选题'
     if(session)answer(prompt)
     else talk(null,prompt)
   }
   if(op==='runIdeas'&&session?.execution?.kind==='ideas'&&session.execution.state==='review')answer('确认整理')
   if(op==='ideaDraft'&&session?.execution?.kind==='ideas'&&session.execution.state==='done'){
     const {index,target}=e.target.closest('[data-index]').dataset
     answer('第'+(Number(index)+1)+'项起草'+(target==='video'?'视频任务':'灵感'))
   }
   if(op==='runPlan'&&session?.proposal?.plan)answer(session.proposal.plan.weather?'确认联网执行':'确认执行')
   if(op==='stopPlan')answer('取消执行')
   if(op==='rerun'&&session?.work?.plan)answer('重新核对')
   if(op==='planDraft'&&session?.work?.plan)answer('第'+(Number(e.target.closest('[data-index]').dataset.index)+1)+'项起草跟进任务')
   if(op==='checkScene'&&session?.proposal)answer('确认查看')
   if(op==='summarize'&&session?.work)answer('梳理进度')
   if(op==='openScene'&&session?.work)openScene(session.work.scene)
   if(op==='weather')answer('确认查询')
   if(op==='explainWeather'&&session?.report)answer('给些出行和穿衣建议')
   if(op==='retryWeather')answer('再查一次')
   if(op==='why')answer('为什么？')
   if(op==='draft')answer('起草候选')
   if(op==='end')end('对话已结束 · 麦克风关闭')
   if(op==='motion'){
     still=!still
     showLevel()
     try{localStorage.setItem('symbio.voice.still',still?'1':'0')}catch{}
     stage?.draw();paint()
   }
 },opts)
 $('vaForm').onsubmit=e=>{
   e.preventDefault()
   const text=input.value.trim()
   if(!text||session&&!session.ready)return
   input.value='';input.blur()
   if(session)answer(text)
   else talk(null,text)
 }
 input.oninput=()=>{if(session?.ready&&!session.typing)interrupt(true);paint()}
 input.onblur=()=>{if(!input.value&&session?.typing)interrupt()}
 window.addEventListener('keydown',e=>{
   if(!session||e.isComposing||ChatPicker.isOpen())return
   if(e.key==='Escape'){e.preventDefault();end('对话已结束 · 麦克风关闭')}
   else if(e.code==='Space'&&!e.repeat&&!e.target.matches('input,textarea,[contenteditable=true]')){
     e.preventDefault();e.stopImmediatePropagation();interrupt()
   }
 },{...opts,capture:true})
 function quietIfHidden(){
   if(document.hidden||!$('hmodal')?.open)stopSample()
   if(session&&(document.hidden||document.querySelector('dialog[open]')))end('已结束对话 · 麦克风关闭')}
 const observer=new MutationObserver(quietIfHidden)
 document.querySelectorAll('dialog').forEach(node=>observer.observe(node,{attributes:true,attributeFilter:['open']}))
 ctx.signal.addEventListener('abort',()=>observer.disconnect(),{once:true})
 document.addEventListener('visibilitychange',quietIfHidden,opts)
 if(!synthetic)window.addEventListener('blur',()=>{stopSample();if(session)end('已结束对话 · 麦克风关闭')},opts)
 paint()
 return {offer,talk,feedback,armed,disable,count}
}
