'use strict'
const Chat=(()=>{
 const drafts=new Map(), requests=new Map()
 let scope='', data=null, generation=0, poll=0, paneName='talk', baseRev=null
 const options={
  review:['今天有什么事值得再看一遍？','说一件具体的事，我们一起分清事实、感受和下一步。','帮我复盘今天的一个决定','我想找出这周反复出现的一个问题'],
  inspiration:['刚才想到了什么？','一句话就够了。也可以说说是什么细节让你停了下来。','帮我保留原话，再起个短标题','帮我找出几个想法之间的联系'],
  read:['我们读到哪儿了？','贴一段原文，或说说你读完后的疑问。我们可以从一个观点开始。','和我一起拆解一段原文','帮我把读书笔记变成可验证的问题'],
  invest:['来检验一个投资判断','写下你的假设和依据，我们一起找反例，列出需要核实的数据。','帮我检查这条投资逻辑','哪些证据会推翻我的判断？'],
  video:['这期想讲清楚什么？','从一句选题到脚本、分镜和发布文案，都可以在这里接着做。','和我一起打磨选题和开场','检查一段口播的断句与节奏'],
  career:['你想了解哪种工作？','贴出岗位描述或说说你的经验，先看硬条件，再找能证明能力的事例。','帮我拆解一份岗位要求','模拟一次传统行业的面试'],
  film:['一起整理你的片单','贴出片名、年份或集号清单，按版本整理，找出重复和缺集。','帮我核对片单里的版本','按主题整理最近看过的电影'],
  media:['这期想讲给谁听？','从一个问题到母稿，再到图文和视频交付。','帮我梳理一个选题','把我的想法拆成口播稿'],
  radar:['最近发现了什么需求？','从具体的抱怨和付费证据出发，设计一次成本可控的验证。','帮我判断一条副业线索','设计一个七天验证计划']
 }
 const slot=()=>practice?'practice':'personal'
 const identity=()=>scene?slot()+'/'+scene:''
 const thread=()=>scope+'/'+(data?.id||'new')
 const currentDraft=()=>{
   const name=thread()
   if(!drafts.has(name))drafts.set(name,{text:'',attach:[]})
   return drafts.get(name)
 }
 function initial(){
   try{
     const value=localStorage.getItem('symbio.last.'+slot())
     if(value==='overview')return ''
     if(Object.hasOwn(S.scenes,value))return value
   }catch{}
   return ''
 }
 function pane(name){
   paneName=name
   if(name==='work')Board.jump('work')
 }
 function follow(where,enabled){
   clearTimeout(poll)
   const next=identity(),changed=scope!==next
   if(changed){scope=next;data=null;baseRev=null;$('chat').innerHTML='';$('chat').classList.remove('wide')}
   try{localStorage.setItem('symbio.last.'+slot(),scene||'overview')}catch{}
   const id=++generation
   $('chat').hidden=!enabled
   if(!enabled)return
   if(!data)$('chat').innerHTML='<p class="chatWait">正在载入'+html(sc(scene))+'会话…</p>'
   load(id)
 }
 function nextPoll(id){
   clearTimeout(poll)
   if(id===generation&&(data?.pending?.text||requests.has(scope)))poll=setTimeout(()=>load(id,true),900)
 }
 async function load(id=generation,progress=false){
   const stamp=baseRev
   try{
     const x=await api('chatOpen',{scene,progress:progress&&!!data})
     if(id!==generation||stamp!==baseRev||identity()!==scope||x.scene!==scene||x.practice!==practice)return
     if(x.partial){data.pending=x.pending;paintPending();nextPoll(id);return}
     const replace=!data||x.rev!==data.rev||x.id!==data.id||data.blocked!==x.blocked||data.restricted!==x.restricted
     data=x
     if(replace||!$('chatText'))render()
     else paintPending()
     nextPoll(id)
   }catch(e){
     if(id!==generation||stamp!==baseRev)return
     if(progress&&data){warn('连接中断，正在重新连接…');nextPoll(id);return}
     $('chat').innerHTML='<div class="chatWait">'+html(e.message)+'<br>'+control('refresh','重新载入')+'</div>'
   }
 }
 function control(action,label,key='',cls='',tip=''){
   return '<button type="button" class="'+cls+'" data-chat="'+action+'" data-key="'+html(key)+'" title="'+html(tip||label)+'">'+html(label)+'</button>'
 }
 function glyph(name,path,label){
   return '<button type="button" data-chat="'+name+'" class="chatGlyph" aria-label="'+label+'" title="'+label+'"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" aria-hidden="true"><path d="'+path+'"/></svg></button>'
 }
 function format(s){
   // No generated HTML, links, remote images or scripts are interpreted.
   return html(s).replace(/\*\*([^*\n]{1,180})\*\*/g,'<strong>$1</strong>').replace(/^#{1,4} +(.+)$/gm,'<strong>$1</strong>')
 }
 function clock(s){return s?new Date(s).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):''}
 function quotes(t){return t.links?.length?'<small>引用　'+t.links.map(p=>html(p.label)+' v'+p.rev).join(' · ')+'</small>':''}
 function userTurn(t){
   return '<div class="bubble me">'+html(t.text)+quotes(t)+'</div>'
 }
 function answerTurn(t,i){
   return `<article class="response"><div class="byline"><img src="/symbio.svg" alt="">共生 · ${html(sc(scene))}<time>${clock(t.at)}</time></div>
   <div class="reply">${format(t.answer)}</div><div class="msgActions">${control('copy','复制',i)}
   ${data.blocked||data.restricted?'':control('task','转为任务',i)+control('memory','提炼记忆',i)}
   ${t.materials?control('source','当时的引用',i):''}</div></article>`
 }
 function welcome(){
   const [title,hint,...examples]=options[scene]
   return `<div class="chatWelcome"><img src="/symbio.svg" alt=""><h3>${title}</h3><p>${hint}</p>
    <div class="starters">${examples.map((s,i)=>control('starter',s,i)).join('')}</div></div>`
 }
 function render(){
   const x=data, selected=currentDraft()
   const active=x.sessionId
   const info=x.route.model?x.route:S.runtime
   $('chat').innerHTML=`<div class="chatHead">
    <div><div class="chatName"><span class="chatDot"></span>${html(sc(scene))} · 经典对话</div>
     <button class="chatIdentity" data-chat="identity" title="查看当前会话绑定">${active?html(x.title.slice(0,12))+(x.title.length>12?'…':'')+' · '+html(active.slice(-8)):'新会话'} · ${x.turns.length} 轮 ${icon('down',13)}</button></div>
    <div class="chatTools">${glyph('history','M3 10a9 9 0 1 1 1 7M3 4v6h6M12 7v5l3 2','会话历史')}
    ${glyph('new','M12 5v14M5 12h14','新建会话')}
    ${glyph('wide','M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5','展开或还原对话')}</div></div>
    <div id="chatLog" tabindex="0" aria-label="聊天记录">${x.turns.map((t,i)=>userTurn(t)+answerTurn(t,i)).join('')||welcome()}<div id="chatPending" aria-live="polite"></div></div>
    <div class="composer">
    <div id="chatWarning" role="status">${html(x.blocked||(!S.available?'DSH 未配置，可以继续查看记录。':x.restricted?'含授权资料，请回到原任务验收或回执。':''))}</div>
    <div class="composeBox"><div id="chatRefs"></div>
    <textarea rows="2" id="chatText" maxlength="6000" aria-label="给${html(sc(scene))}助手发消息" placeholder="和${html(sc(scene))}助手聊一聊…" ${x.blocked?'disabled':''}></textarea>
    <div class="sendLine"><div>${control('attach','＋ 引用','','','引用当前场景的任务或已生效记忆')}${control('preview','预览','','','查看本轮输入与上下文范围')}</div>
    <button class="sendBtn" data-chat="send" title="发送给 DSH · Enter" aria-label="发送消息"><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17V3m-6 6 6-6 6 6"/></svg><span>发送</span></button></div></div>
    <div class="chatFoot"><button data-chat="identity" title="${html(info.host)}">${html(info.model||'DSH')} ${icon('down',12)}</button><span>远程推理 · 包含本会话历史</span></div>
    </div>`
   updateSendKey()
   const text=$('chatText')
   text.value=requests.has(scope)?'':selected.text
   text.oninput=()=>{selected.text=text.value;resize();buttons()}
   text.onkeydown=e=>{
     if(Settings.sendKey(e)){
       e.preventDefault()
       if(!$('chat').querySelector('.sendBtn').disabled)$('chat').querySelector('.sendBtn').click()
     }
   }
   paintRefs();paintPending();resize()
   $('chatLog').scrollTop=x.turns.length||x.pending?.text||requests.has(scope)?$('chatLog').scrollHeight:0
 }
 function updateSendKey(){
   const send=$('chat').querySelector('.sendBtn')
   if(send)send.title='发送给 DSH · '+(Settings.get('sendKey')==='command'?'⌘ + Enter':'Enter')
 }
 function resize(){
   const input=$('chatText')
   input.style.height='auto'
   input.style.height=Math.max(54,Math.min(input.scrollHeight+3,145))+'px'
 }
 function paintRefs(){
   $('chatRefs').innerHTML=requests.has(scope)?'':currentDraft().attach.map((r,i)=>control('remove',r.label+' ×',i)).join('')
 }
 function buttons(){
   const wait=!!data.pending?.text||requests.has(scope)
   const disabled=wait||!!data.blocked
   $('chat').querySelectorAll('[data-chat]').forEach(b=>{
     const a=b.dataset.chat
     if(['send','preview','attach','remove','starter'].includes(a))b.disabled=disabled||
         (['send','preview'].includes(a)&&!$('chatText').value.trim())||(a==='send'&&!S.available)
     if(['new','history'].includes(a))b.disabled=wait
   })
   $('chatText').readOnly=wait
 }
 function paintPending(){
   const target=$('chatPending'),log=$('chatLog')
   if(!target)return
   const r=data.pending?.text?data.pending:requests.get(scope)
   const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<95
   const welcome=log.querySelector('.chatWelcome')
   if(welcome)welcome.hidden=!!r
   target.innerHTML=r?userTurn(r)+'<div class="reply waiting">'+(r.answer?format(r.answer):'<span class="pulse"></span> 共生正在思考…')+'</div>':''
   if(bottom||r&&!data.turns.length)log.scrollTop=log.scrollHeight
   buttons()
 }
 function binding(){
   return {scene,id:data.id,rev:data.rev}
 }
 function makeRequest(){
   const d=currentDraft()
   return {...binding(),text:d.text.trim(),attach:d.attach.map(({id,rev,kind})=>({id,rev,kind}))}
 }
 function ensure(req){
   if(!data||scene!==req.scene||data.id!==req.id||data.rev!==req.rev||data.practice!==practice)throw Error('会话已切换，请重新确认。')
 }
 function contextPanel(){
   const items=[
    ...S.tasks.filter(t=>t.scene===scene&&!t.blocked).map(t=>({...ptr(t),label:t.title,kind:'task'})),
    ...S.memories.filter(m=>m.scene===scene&&m.active).map(m=>({...ptr(m),label:'['+m.kind+'] '+(m.topic||m.rule.slice(0,32)),kind:'memory'}))
   ]
   const d=currentDraft()
   modal(`<div class="stack"><h2>引用 · ${html(sc(scene))}</h2><p>只列出已保存的任务和生效记忆。最多选择四项，发送前会显示实际内容。</p>
    ${items.length?'<div class="checks chatChecks">'+items.map((p,i)=>'<label><input type="checkbox" name="chatRef" value="'+i+'" '+(d.attach.some(v=>v.id===p.id)?'checked':'')+'>'+html((p.kind==='task'?'任务':'记忆')+' · '+p.label)+' v'+p.rev+'</label>').join('')+'</div>':'<div class="tip">当前场景还没有可引用的资料。可以先在工作区保存一张任务卡，或批准一条长期记忆。</div>'}
    <small>材料位置不会随请求发送。已发送的引用会留在本会话中，如需清空上下文，请新建会话。</small></div>`,items.length?'加入本轮':'',async()=>{
      const refs=[...document.querySelectorAll('[name=chatRef]:checked')].map(el=>items[Number(el.value)])
      if(refs.length>4)throw Error('最多选择四项。')
      d.attach=refs;paintRefs();buttons()
    })
 }
 function infoPanel(){
   modal(`<div class="stack"><h2>${html(sc(scene))} · 会话信息</h2>
    ${routeCard(data.route.model?data.route:S.runtime)}
    <p><b>交流方式</b><br>${html(S.scenes[scene].voice)}</p>
    <p>对话绑定当前场景。你可以在「长期记忆」里保留自己的偏好，批准后通过「引用」带进这段对话。</p>
    <p class="tip">${practice?'练习区':'正式库'} · ${data.turns.length} 轮<br>${html(data.sessionId||'首次成功回复后由 DSH 分配会话 ID')}</p>
    <p>发送时，DSH 会将本轮消息和本会话的历史上下文交给远程服务，可能产生费用。未引用的任务、长期记忆和其他场景的对话不会自动加入。</p>
    <small>聊天记录和 DSH 会话保存在本地。新建会话可以从空白开始，已批准的长期记忆仍可手动引用。</small></div>`)
 }
 async function change(op,target){
   const req=binding()
   const reply=await api(op,{...req,target})
   ensure(req)
   data=reply;baseRev=reply.at;render()
   if($('pop').open)$('pop').close()
   $('chatText').focus()
 }
 function history(){
   const items=data.history
   modal(`<div class="stack"><h2>${html(sc(scene))} · 会话历史</h2><p class="muted">选择一段会话继续。其他场景和资料区的对话互相独立。</p>
    ${items.map(t=>`<button class="historyRow" data-chat="resume" data-key="${t.id}" ${t.id===data.id?'disabled':''}><b>${html(t.title)}</b><small>${t.at.slice(0,10)} · ${t.count} 轮${t.id===data.id?' · 当前会话':''}</small></button>`).join('')||'<div class="tip">首次成功发送后，这里会保留会话记录。</div>'}</div>`)
 }
 function newSession(){
   if(!data.turns.length){toast('当前已经是空白会话。');return}
   modal('<div class="stack"><h2>新建'+html(sc(scene))+'会话</h2><p>原对话将留在会话历史中。新会话不带旧消息或旧引用，需要时可以重新引用已保存的任务和记忆。</p></div>','新建空白会话',()=>change('chatNew'))
 }
 function warn(msg){
   if($('chatWarning')){
     $('chatWarning').textContent=msg
     if(msg.includes('重新载入'))$('chatWarning').insertAdjacentHTML('beforeend',control('refresh','重新载入'))
   }
   else toast(msg)
 }
 async function prepare(force){
   const req=makeRequest()
   const selected=scope
   if(!req.text||requests.has(scope))return
   const p=await api('chatPreview',req)
   ensure(req)
   if(selected!==identity())return
   if(!force&&!Settings.get('preview')&&!req.attach.length&&p.ticket&&['host','provider','model'].every(k=>p.runtime[k]===S.runtime[k])){
      return submit(req,p)
   }
   modal(`<div class="stack"><h2>本轮对话 · ${html(sc(scene))}</h2>${routeCard(p.runtime)}
    <p>将发送本轮输入、场景指令及本会话的 ${p.prior} 轮历史上下文，可能产生服务费用。关闭窗口可取消。</p>
    <details><summary>本场景指令</summary><pre>${html(p.instructions)}</pre></details>
    ${data.turns.length?'<details><summary>历史消息与之前的引用</summary><pre>'+html(data.turns.map(t=>(t.materials||t.text)+'\n\n'+t.answer).join('\n\n'))+'</pre></details>':''}
    <pre>${html(p.prompt)}</pre></div>`,p.ticket?'确认发送':'',async()=>{
      $('pop').close()
      await submit(req,p)
    })
 }
 async function submit(req,preview){
   ensure(req)
   const bound=scope,slotId=thread()
   if(requests.has(bound))return
   if(JSON.stringify(req)!==JSON.stringify(makeRequest()))throw Error('消息有变化，请重新预览。')
   const run={text:req.text,links:preview.links}
   requests.set(bound,run);renderMode()
   $('chatWarning').textContent=''
   $('chatText').value='';resize()
   $('chatRefs').innerHTML=''
   clearTimeout(poll)
   paintPending();nextPoll(generation)
   $('chatLog').scrollTop=$('chatLog').scrollHeight
   let reply,err
   try{
     reply=await api('chatSend',{...req,ticket:preview.ticket})
     drafts.delete(slotId)
   }catch(e){err=e}
   finally{requests.delete(bound);S.busy=false;renderMode()}
   if(bound!==identity()||scope!==bound||$('chat').hidden){
     if(err)toast(sc(req.scene)+' · 发送失败，输入已保留')
     else Settings.notify('replies',sc(req.scene)+' · 收到新回复')
     const rail=$('sceneRail').querySelector('[data-key="'+req.scene+'"] .pendingDot')
     if(rail)rail.remove()
     return
   }
   clearTimeout(poll)
   baseRev=Symbol()
   if(err){
     if(!data){await load();warn(err.message);return}
     data.pending={}
     render();warn(err.message)
     if(err.message.includes('重新载入'))await load()
     return
   }
   data=reply;render()
   if(Settings.isOpen())Settings.notify('replies',sc(req.scene)+' · 收到新回复')
   else if(!matchMedia('(max-width:959px)').matches)$('chatText').focus({preventScroll:true})
 }
 function transfer(t,a,i){
   if(data.blocked||data.restricted||!leave())return
   $('chat').classList.remove('wide')
   const from='共生 · '+sc(scene)+' · 会话 '+data.sessionId.slice(-8)+' · 第 '+(i+1)+' 轮'
   if(a==='task'){
     edit({scene,title:t.text.slice(0,75),fields:[t.text.slice(0,3200),'','',''],source:from,text:t.answer.slice(0,40000),state:'待验收'})
     dirty=true;pane('work')
     toast(t.answer.length>40000||t.text.length>3200?'已取部分内容填入草稿，完整原文保留在对话中。':'已填入任务草稿，核对后再保存。')
   }else{
     memoryForm({scene,kind:'经验',topic:t.text.slice(0,55),rule:t.answer.slice(0,250),evidence:from,raw:t.answer},'chat')
   }
 }
 async function click(a,key){
   if(a==='talk'||a==='work'){pane(a);return}
   if(a==='refresh'){if($('chatWarning'))$('chatWarning').textContent='';await load();return}
   if(!data||data.scene!==scene||data.practice!==practice)return toast('正在载入会话，请稍后再试。')
   const d=currentDraft(),i=Number(key),t=data.turns[i]
   switch(a){
   case 'identity':infoPanel();break
   case 'history':history();break
   case 'resume':await change('chatSelect',key);break
   case 'new':newSession();break
   case 'wide':$('chat').classList.toggle('wide');break
   case 'starter':{
     const input=$('chatText')
     input.value=(input.value?input.value+'\n':'')+options[scene][i+2]+'。'
     input.oninput();input.focus();break
   }
   case 'copy':await navigator.clipboard.writeText(t.answer);toast('已复制回复');break
   case 'source':modal('<h2>当时的输入</h2><pre>'+html(t.materials)+'</pre>');break
   case 'memory':case 'task':transfer(t,a,i);break
   case 'attach':{
     const req=binding(),where=scope
     await sync();ensure(req);if(where===scope)contextPanel();break
   }
   case 'quoteTask':{
     if(data.blocked||data.pending?.text||requests.has(scope))return toast('当前会话暂时无法添加引用。')
     if(dirty)return toast('请先保存任务，再引用最新内容。')
     if(!current?.id||current.scene!==scene||current.blocked)return
     const items=d.attach.filter(p=>p.id!==current.id)
     if(items.length>=4)return toast('最多选择四项，请先移除一项引用。')
     d.attach=[...items,{...ptr(current),kind:'task',label:current.title}]
     paintRefs();pane('talk');$('chatText').focus();break
   }
   case 'remove':d.attach.splice(i,1);paintRefs();buttons();break
   case 'preview':case 'send':await prepare(a==='preview');break
   }
 }
 document.addEventListener('click',e=>{
   const el=e.target.closest('[data-chat]')
   if(!el||busy||pending)return
   const at=scope
   click(el.dataset.chat,el.dataset.key||'').catch(err=>{if(at===scope)warn(err.message);else toast(err.message)})
 })
 document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!$('pop').open)$('chat').classList.remove('wide')
 })
 addEventListener('beforeunload',e=>{
   if(requests.size||[...drafts.values()].some(v=>v.text.trim())){e.preventDefault();e.returnValue=''}
 })
 return {follow,pane,initial,updateSendKey,hasDraft:()=>[...drafts.values()].some(x=>x.text.trim()||x.attach.length),quote:()=>click('quoteTask'),running:()=>requests.size>0}
})()
