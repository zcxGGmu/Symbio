'use strict'

// Silent by default. A native client may accept a currently eligible group
// after explicit opt-in. It never receives a license to approve or write tasks.
const Observation=(()=>{
 const quiet=8000, away=120000, later=600000
 const sourceFor=zone=>zone?'':window.VoiceA?.sourceId()||''
 const storageKey=zone=>'symbio.observation.v1.'+(zone?'practice':sourceFor(zone)||'personal')
 const token=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
 function read(zone){
   try{
     const data=JSON.parse(localStorage.getItem(storageKey(zone)))
     if(data?.enabled===true&&Array.isArray(data.rules)&&data.rules.every(r=>
       token(r.key)&&Array.isArray(r.members)&&r.members.every(token)&&
       Number.isSafeInteger(r.until)&&r.until>=0))return data
   }catch{}
   return null
 }
 const rule=(item,until=0)=>({key:item.key,members:item.members,until})
 function status(item,data,now){
   const saved=data.rules.find(r=>r.key===item.key)
   if(!saved||item.members.some(m=>!saved.members.includes(m)))return 'new'
   if(!saved.until)return 'quiet'
   return saved.until>now?'later':'new'
 }
 function idle(){
   return !document.hidden&&(document.hasFocus()||window.VoiceA?.synthetic)&&!busy&&!pending&&!dirty&&!backingUp&&!Chat.running()&&
     !document.querySelector('dialog[open]')&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]')&&
     ![...document.querySelectorAll('audio,video')].some(m=>!m.paused&&!m.ended)
 }
 let dispose
 function mount(button,zone,show){
   dispose?.()
   window.VoiceA?.mount(null)
   if(!button)return
   let voice
   const source=sourceFor(zone)
   const name=zone?'隔离练习区':source?'已有资料 · 只读':'正式库'
   const controller=new AbortController(),{signal}=controller
   let timer,serial=0,activeAt=Date.now(),enabled=!!read(zone)
   const current=()=>!signal.aborted&&button.isConnected&&practice===zone
   const modal=$('hmodal')
   dispose=()=>{clearTimeout(timer);controller.abort()}
   const list=async details=>{
     const result=await api('observationList',source?{details,source}:{details},zone)
     if(result.practice!==zone||(result.source||'')!==source)throw Error('资料区已变更，请重新打开。')
     if(source&&current())voice?.count(result.accepted)
     return result.items
   }
   function badge(count=0){
     button.classList.toggle('has-observation',count>0)
     button.lastElementChild.textContent=count?`${count} 条新观察`:''
   }
   function schedule(delay){
     clearTimeout(timer)
     if(enabled&&current()&&!document.hidden)timer=setTimeout(scan,delay)
   }
   function activity(){
     serial++
     activeAt=Date.now()
     if(!document.hasFocus()||document.hidden)badge()
     schedule(quiet)
   }
   async function scan(){
     if(!current()||!read(zone)||Date.now()-activeAt>away)return
     if(!idle()){schedule(quiet);return}
     const request=++serial
     try{
       const items=await list(false)
       if(!current()||request!==serial)return
       const data=read(zone)
       if(!data||!idle()){badge();schedule(quiet);return}
       const now=Date.now()
       const fresh=items.filter(i=>status(i,data,now)==='new')
       badge(fresh.length)
       if(voice&&fresh.length)voice.offer(fresh,()=>current()&&request===serial&&!!read(zone)&&idle())
       // Sleeping for a requested follow-up doesn't imply the user is present.
       const delay=data.rules.reduce((ms,r)=>r.until>now?Math.min(ms,r.until-now):ms,60000)
       schedule(delay)
     }catch{
       if(current()&&request===serial){badge();schedule(60000)}
     }
   }
   function save(data){
     if(data)localStorage.setItem(storageKey(zone),JSON.stringify(data))
     else localStorage.removeItem(storageKey(zone))
     enabled=!!data
     if(!enabled)voice?.disable()
     badge()
     activity()
   }
   const action=(id,label,primary=false)=>`<button type="button" data-observe="${id}" class="hbtn${primary?' hmain':''}">${label}</button>`
   function card(item,state,first){
     const p=item.pattern
     const caption=state==='later'?'已推迟':state==='quiet'?'静默保留':'待查看'
     const records=item.records.map(t=>`<li><strong>${html(t.title)}</strong> <span class="hmuted">v${t.rev} · 已验收</span>
       <div>${html(t.signal)}${t.fix?' · '+html(t.fix):''}</div></li>`).join('')
     return `<details class="hobs-card" data-revision="${item.revision}" ${first?'open':''}>
       <summary>${html(p.topic)} <span class="hmuted">${p.count} 项任务 · ${caption}</span></summary>
       <p class="hpara">${p.count} 项不同的视频任务都记录了这个问题。${p.count>5?'以下列出最近 5 项作为候选依据。':''}</p>
       <ol>${records}</ol>
       <div class="hactions">${state==='quiet'?'':action('mute','本组不再提示')}
       ${state==='new'?action('later','10 分钟后提醒'):action('resume','恢复提示')}
       ${voice?action('talk','语音聊聊',item.readOnly):''}${item.readOnly?'':action('draft','起草候选',true)}</div></details>`
   }
   function render(items,message=''){
     const data=read(zone)
     const header=`<p class="hmuted">${name} · 视频制作 · ${data?(voice?.armed()?'主动语音已开启':'静默观察中'):'未开启'}</p>`
     const intro='两项或更多已验收的视频任务记录了同一个问题时，共生会在你回到首页、停顿 8 秒后显示提醒。'
     const off=`<p class="hpara">${intro}</p><p class="hpara">开启前已有的发现可以手动查看，不会主动提醒。只在本机核对，不开麦、不播报，也不会自动保存经验。</p>`
     let body=off
     if(data){
       const now=Date.now()
       const grouped=items.map(item=>({item,state:status(item,data,now)}))
       const ready=grouped.filter(g=>g.state==='new')
       const silent=grouped.filter(g=>g.state!=='new')
       body=(ready.length?'<h3>有些问题重复出现了</h3>':'<h3>暂时没有新观察</h3>')+
         `<p class="hpara">${source?'只读核对原库里的视频任务。可展开静默保留的记录，再选择「语音聊聊」。':ready.length?'依据来自你在验收时填写的问题和调整。起草后仍需你提交并另行批准。':intro}</p>`+
         ready.map((g,i)=>card(g.item,g.state,i===0)).join('')+
         (silent.length?`<h3>已推迟或静默保留 · ${silent.length}</h3>`+silent.map(g=>card(g.item,g.state,false)).join(''):'')
     }
     show('共生观察','sprout',`<div id="hobs">${header}<p role="status">${html(message)}</p>${body}
       <div class="hactions">${data?action('off','关闭观察')+action('refresh','重新核对'):action('start','开启静默观察',true)}</div></div>`)
     $('hobs').onclick=operate
   }
   async function operate(event){
     const control=event.target.closest('[data-observe]')
     if(!control||busy||pending)return
     const revision=control.closest('[data-revision]')?.dataset.revision
     await update(control.dataset.observe,revision)
   }
   async function update(op,revision){
     const panel=$('hobs')
     const valid=()=>current()&&modal.open&&panel.isConnected
     if(!valid()||panel.hasAttribute('inert'))return
     panel.inert=true
     const note=panel.querySelector('[role=status]')
     try{
       if(op==='off'){save(null);render([],'已关闭并清除本区的观察偏好。');return}
       if(op!=='start'&&!read(zone)){render([]);return}
       note.textContent='正在核对本机记录…'
       const items=await list(true)
       if(!valid())return
       const data=read(zone)
       if(op==='start'&&!data){
         save({enabled:true,rules:items.map(item=>rule(item))})
         render(items,'已开启。现有记录已静默保留。')
         return
       }
       if(!data){render([]);return}
       badge()
       if(!revision){render(items);return}
       const item=items.find(i=>i.revision===revision)
       if(!item){render(items,'依据已变化，已更新列表。请重新核对。');return}
       if(op==='talk'&&voice){modal.close();voice.talk(item);return}
       if(op==='draft'){draft(item);return}
       feedback(item,op,items)
       render(items,op==='later'?'10 分钟后，回到首页时再提醒。':op==='mute'?'本组已静默。有新依据时再提醒。':'已恢复提示。')
     }catch(error){
       if(valid())note.textContent=error instanceof DOMException?'无法保存本机偏好，请检查存储权限。':'核对失败，请重试。'+error.message
     }finally{panel.inert=false}
   }
   function draft(item){
     if(source||item.readOnly)throw Error('只读连接不能提交候选。')
     if(!current()||busy||pending||dirty)throw Error('当前仍有未完成的操作，请稍后再试。')
     if(modal.open)modal.close()
     memoryForm({...item.pattern,sourceTitles:item.records.map(t=>t.title),observationRevision:item.revision,
       pattern:item.pattern.topic,kind:'流程',pin:true},'pattern')
   }
   function feedback(item,op,items){
     const data=read(zone)
     if(!current()||!data)throw Error('观察已关闭。')
     data.rules=data.rules.filter(r=>r.key!==item.key&&items.some(i=>i.key===r.key))
     if(op!=='resume')data.rules.push(rule(item,op==='later'?Date.now()+later:0))
     save(data)
     voice?.feedback(item,op)
   }
   voice=window.VoiceA?.mount({zone,source,signal,show,list,draft,feedback,current,idle,activity,
     enabled:()=>!!read(zone),
     enable(items){
       if(current()&&!read(zone))save({enabled:true,rules:items.map(item=>rule(item))})
     }
   })
   button.onclick=()=>{
     if(!current()||busy||pending||modal.open)return
     render([])
     if(read(zone))update('refresh')
   }
   for(const type of ['keydown','pointerdown','wheel','focus','blur','visibilitychange','storage']){
     window.addEventListener(type,event=>{
       if(type==='storage'){
         if(event.key!==null&&event.key!==storageKey(zone))return
         enabled=!!read(zone)
         if(!enabled)voice?.disable()
         badge()
         if(modal.open&&$('hobs'))modal.close()
       }
       activity()
     },{signal,capture:true,passive:true})
   }
   modal.addEventListener('close',activity,{signal})
   activity()
 }
 return {mount}
})()
