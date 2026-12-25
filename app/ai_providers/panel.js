'use strict'
// Drafts stay in memory. Only backend, model and effort choices enter localStorage.
const AiPanel=(()=>{
 const states=new Map(),levels={low:'低',medium:'中',high:'高'}
 let visible=null
 function state(scene,practice){
   const key='symbio.ai.'+(practice?'practice.':'main.')+scene
   if(!states.has(key)){
     let pref={}
     try{pref=JSON.parse(localStorage.getItem(key))||{}}catch{}
     states.set(key,{key,scene,practice,backend:pref.backend==='codex'?'codex':'dsh',
       model:pref.model,effort:pref.effort,drafts:new Map(),job:null,error:'',version:0})
   }
   return states.get(key)
 }
 function remember(s){
   const {backend,model,effort}=s
   try{localStorage.setItem(s.key,JSON.stringify({backend,model,effort}))}catch{}
 }
 function select(scene,practice,backend){
   const s=state(scene,practice)
   if(!['codex','dsh'].includes(backend))return false
   if(s.job||s.view?.busy||s.saving){toast('请先停止生成或等待会话更新完成。');return false}
   s.backend=backend
   remember(s)
   return true
 }
 const active=(scene,practice)=>state(scene,practice).backend==='codex'
 const running=()=>[...states.values()].some(s=>!!s.job||!!s.saving)
 const hasDraft=()=>[...states.values()].some(s=>[...s.drafts.values()].some(v=>v.trim()))
 const draft=s=>s.drafts.get(s.view?.id)||''
 const call=(s,op,data={})=>api('aiPanel'+op,{...data,scene:s.scene},s.practice)
 const bound=s=>({id:s.view.id,rev:s.view.rev})
 const find=(s,q)=>s.el.querySelector(q)
 function hide(){
   if(!visible)return
   const s=visible
   visible=null
   s.confirmation=null
   s.version++
   s.el.remove()
   s.el=null
 }
 function mount({box,scene,practice,onSwitch,onExtract}){
   hide()
   if(!active(scene,practice))return false
   const s=visible=state(scene,practice)
   s.onSwitch=onSwitch
   s.onExtract=onExtract
   s.el=document.createElement('div')
   s.el.className='cx'
   s.el.onclick=e=>{
     const btn=e.target.closest('[data-cx]')
     if(btn&&!btn.disabled)action(s,btn.dataset.cx)
     else if(!e.target.closest('.cx-pop'))closeMenu(s)
   }
   s.el.onkeydown=e=>{
     if(e.key==='Escape'){
       if(s.confirmation||find(s,'.cx-pop')){e.stopPropagation();dismiss(s)}
       return
     }
     if(e.target.tagName==='TEXTAREA'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){
       e.preventDefault()
       action(s,'preview')
     }
   }
   box.append(s.el)
   if(s.job||s.saving)render(s)
   else read(s)
   return true
 }
 function update(s,v){
   if(v.scene!==s.scene||v.practice!==s.practice||v.backend!=='codex')throw Error('资料区已切换，请重新载入。')
   s.view=v
   if(!v.models.includes(s.model))s.model=v.models[0]
   if(!v.efforts.includes(s.effort))s.effort='medium'
 }
 async function read(s,op='Open',data={}){
   if(s.saving||s.job)return
   const version=++s.version
   s.confirmation=null
   s.loading=true
   s.saving=op!=='Open'
   s.error=''
   render(s)
   try{
     const v=await call(s,op,data)
     if(version===s.version||s.saving)update(s,v)
   }catch(e){
     if(version===s.version||s.saving){s.error=e.message;s.view=null}
   }finally{
     if(version===s.version||s.saving){
       s.saving=false
       s.loading=false
       render(s)
     }
   }
 }
 const stamp='<span class="cx-mark"><svg class="ic" viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M7 18H6a4.5 4.5 0 0 1-.2-9 6.5 6.5 0 0 1 12.6-.6A5 5 0 0 1 18 18h-6M8 9l3 3-3 3m5-1h3"/></svg></span>'
 const button=(cmd,content,label='',cls='',disabled=false)=>'<button type="button" data-cx="'+cmd+'" class="'+cls+'"'+
   (label?' aria-label="'+label+'" title="'+label+'"':'')+(disabled?' disabled':'')+'>'+content+'</button>'
 const switcher=()=>button('back','切回 DSH 原生会话')
 function turn(t,i,pending=false){
   const tail=pending?'<small class="cx-status">正在生成…</small>':
     '<details><summary>已完成</summary><small>'+html(t.model)+' · 推理强度'+html(levels[t.effort])+' · '+html(t.at.slice(0,16).replace('T',' '))+'</small></details>'
   return '<div class="cx-turn"><div class="cx-q">'+html(t.text)+'</div><div class="cx-agent">'+stamp+'<b>Codex</b>'+tail+'</div>'+
     '<div class="cx-answer'+(pending?' cx-live':'')+'">'+html(t.answer)+'</div>'+
     (pending?'':'<div class="cx-actions">'+button('extract:'+i,icon('newmem',14)+'摘取')+
       button('reply:'+i,icon('back',14)+'引用回复')+button('copy:'+i,'复制')+'</div>')+'</div>'
 }
 function selector(key,values,value,label){
   return '<label class="cx-select" title="'+label+'"><span>'+html(levels[value]||value)+'</span>'+icon('down',12)+
     '<select aria-label="'+label+'" data-choice="'+key+'">'+values.map(v=>'<option value="'+html(v)+'"'+
       (value===v?' selected':'')+'>'+html(levels[v]||v)+'</option>').join('')+'</select></label>'
 }
 function render(s){
   if(s!==visible)return
   const v=s.view,job=s.job
   if(s.loading||!v||v.busy){
     s.el.innerHTML='<div class="cx-empty">'+stamp+'<small role="status">'+html(s.loading?'正在打开会话…':s.error||'另一个窗口正在生成，请稍后刷新。')+
       '</small>'+(s.loading?'':button('refresh','重新载入')+(v?.busy?'':switcher()))+'</div>'
     return
   }
   const log=v.turns.map((t,i)=>turn(t,i)).join('')+(job?turn(job,0,true):'')
   const welcome='<div class="cx-empty">'+stamp+'<h2>和 Codex 开始新会话</h2><small>'+html(sc(s.scene))+
     ' · 不带入其他会话的内容</small><div>'+button('attach',icon('plus',15)+'添加引用')+button('history',icon('due',15)+'打开历史')+'</div></div>'
   const send=job?button('stop','<i></i>',job.stopping?'正在停止':'停止生成','cx-up',job.stopping):
     button('preview','<svg class="ic" width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>','预览发送内容','cx-up')
   const tools=button('attach',icon('plus'),'添加引用','cx-add',!!job)+'<span class="cx-space"></span>'+
     button('backend','Codex'+icon('down',12),'切换后端，当前 Codex','cx-backend',!!job)+
     selector('model',v.models,s.model,'选择模型')+selector('effort',v.efforts,s.effort,'推理强度')+send
   s.el.innerHTML='<div class="cx-top">'+icon('due',15)+'<b>'+html(v.title)+'</b>'+
     button('history','历史','会话历史','',!!job)+button('new',icon('plus',14)+'新会话','新建会话','',!!job||!v.turns.length)+'</div>'+
     '<div class="cx-log">'+(log?'<div class="cx-inner">'+log+'</div>':welcome)+'</div>'+
     '<div class="cx-bottom cx-inner">'+(s.error?'<div class="cx-error" role="alert">'+html(s.error)+button('refresh','重新载入')+'</div>':'')+
     '<div class="cx-box"><textarea rows="2" maxlength="19000" aria-label="消息内容" placeholder="'+
       (job?'正在等待 Codex 回复…':'给 Codex 发消息，Enter 预览，Shift + Enter 换行')+'"></textarea>'+
       '<div class="cx-tools">'+tools+'</div></div><div class="cx-foot">'+icon('shield',13)+
       (s.practice?'练习区':'正式库')+' · 仅发送核对过的文字</div></div>'
   const input=find(s,'textarea')
   input.value=job?'':draft(s)
   input.readOnly=!!job
   input.oninput=()=>{
     s.drafts.set(v.id,input.value)
     sync(s)
   }
   for(const el of s.el.querySelectorAll('select')){
     el.disabled=!!job
     el.onchange=()=>{
       if(job||s.confirmation)return
       s[el.dataset.choice]=el.value
       el.parentElement.querySelector('span').textContent=levels[el.value]||el.value
       remember(s)
     }
   }
   sync(s)
   const area=find(s,'.cx-log')
   if(job||v.turns.length>1)area.scrollTop=area.scrollHeight
 }
 function sync(s){
   const input=find(s,'textarea')
   input.style.height='auto'
   input.style.height=Math.min(112,Math.max(52,input.scrollHeight))+'px'
   if(!s.job)find(s,'[data-cx="preview"]').disabled=!draft(s).trim()
 }
 function insert(scene,practice,text){
   const s=visible
   if(!s||s.scene!==scene||s.practice!==practice||s.job||s.loading||s.confirmation||!find(s,'textarea'))return false
   const value=[draft(s),text].filter(Boolean).join('\n\n')
   if(value.length>19000){toast('草稿过长，请缩短后再引用。');return false}
   const input=find(s,'textarea')
   input.value=value
   input.oninput()
   input.focus()
   return true
 }
 function closeMenu(s){find(s,'.cx-pop')?.remove()}
 function dismiss(s){
   s.confirmation=null
   closeMenu(s)
   const sheet=find(s,'.cx-sheet')
   if(sheet){
     sheet.remove()
     for(const el of s.el.children)el.inert=false
   }
   find(s,'textarea')?.focus({preventScroll:true})
 }
 function sheet(s,title,content,footer=''){
   for(const el of s.el.children)el.inert=true
   s.el.insertAdjacentHTML('beforeend','<div class="cx-sheet" role="dialog" aria-label="'+title+'"><div class="cx-top"><b>'+
     title+'</b>'+button('close','关闭')+'</div><div class="cx-paper">'+content+'</div>'+footer+'</div>')
   find(s,'.cx-sheet button').focus({preventScroll:true})
 }
 async function preview(s){
   if(s.job||s.loading||s.confirmation||!draft(s).trim()||find(s,'.cx-sheet'))return
   const version=++s.version,data={...bound(s),model:s.model,effort:s.effort,text:draft(s)}
   const btn=find(s,'[data-cx="preview"]')
   btn.disabled=true
   try{
     const x=await call(s,'Preview',data)
     if(s!==visible||s.version!==version||s.job||find(s,'.cx-sheet')||data.text!==draft(s)||
        s.model!==data.model||s.effort!==data.effort)return
     if(!x.ticket)throw Error(x.runtime.error||'请检查 Codex 配置。')
     const r=x.runtime
     s.confirmation={...data,ticket:x.ticket}
     sheet(s,'核对本轮输入','<strong>Codex · OpenAI · '+html(r.model)+' · 推理强度'+levels[r.reasoningEffort]+'</strong>'+
       '<p>'+html(sc(s.scene))+' · '+(s.practice?'练习区':'正式库')+' · 包含本会话 '+x.prior+' 轮历史。确认后由本机 Codex 发送以下文字，回复保存在本机。</p>'+
       '<details><summary>查看场景指令</summary><pre>'+html(x.instructions)+'</pre></details><b>发送正文</b><pre>'+html(x.prompt)+'</pre>',
       '<div class="cx-ok">'+button('close','返回编辑')+button('send','确认发送','','primary')+'</div>')
   }catch(e){
     if(s===visible&&version===s.version){s.error=e.message;render(s)}
   }finally{btn.disabled=false}
 }
 async function poll(s,job){
   if(s.job!==job)return
   try{
     const p=await call(s,'Open',{ticket:job.ticket,progress:true})
     if(s.job!==job)return
     if(p.pending){
       job.answer=p.answer
       if(visible===s){
         const area=find(s,'.cx-log'),follow=area.scrollHeight-area.scrollTop-area.clientHeight<72
         find(s,'.cx-live').textContent=job.answer
         find(s,'.cx-status').textContent=job.stopping?'正在停止…':'正在生成…'
         if(follow)area.scrollTop=area.scrollHeight
       }
     }
   }catch{} // The send request remains authoritative, even if a progress read fails.
   if(s.job===job&&!job.stopping)setTimeout(()=>poll(s,job),380)
 }
 async function send(s){
   if(!s.confirmation||s.job)return
   const data=s.confirmation
   s.confirmation=null
   s.error=''
   const job=s.job={text:data.text,ticket:data.ticket,answer:'',stopping:false}
   render(s)
   try{
     const request=call(s,'Send',data)
     setTimeout(()=>poll(s,job),220)
     const v=await request
     update(s,v)
     s.drafts.delete(data.id)
   }catch(e){s.error=e.message}
   finally{
     s.job=null
     clearTimeout(job.retry)
     render(s)
     if(s===visible){
       const area=find(s,'.cx-log')
       if(area)area.scrollTop=area.scrollHeight
       find(s,'textarea')?.focus({preventScroll:true})
     }
   }
 }
 async function stop(s,job){
   if(!job||job!==s.job)return
   job.stopping=true
   if(visible===s){
     find(s,'[data-cx="stop"]').disabled=true
     find(s,'.cx-status').textContent='正在停止…'
   }
   try{
     const p=await call(s,'Cancel',{ticket:job.ticket})
     if(s.job!==job||p.pending)return
     job.retries=(job.retries||0)+1
     if(job.retries>10)throw Error('未确认停止')
     job.retry=setTimeout(()=>stop(s,job),180)
   }catch{
     if(s.job!==job)return
     job.stopping=false
     if(visible===s){render(s);toast('未确认停止，请再试一次。')}
     poll(s,job)
   }
 }
 async function action(s,cmd){
   if(s!==visible)return
   const [op,id]=cmd.split(':')
   if(op!=='backend')closeMenu(s)
   if(op==='stop')return stop(s,s.job)
   if(s.job||s.loading)return
   switch(op){
     case 'back':
       if(draft(s).trim()&&!confirm('草稿会留在当前 Codex 会话，不会转交给 DSH。确认切换？'))return
       return s.onSwitch()
     case 'refresh':return read(s)
     case 'preview':return preview(s)
     case 'send':return send(s)
     case 'close':return dismiss(s)
     case 'backend':
       if(find(s,'.cx-pop'))return closeMenu(s)
       s.el.insertAdjacentHTML('beforeend','<div class="cx-pop"><small>会话后端</small>'+
         button('close',stamp+'<span>Codex<small>共生统一会话</small></span>'+icon('check',15))+
         button('back',icon('rules',18)+'<span>DeepSeek Harness<small>DSH 原生会话</small></span>')+'</div>')
       find(s,'.cx-pop button').focus({preventScroll:true})
       return
     case 'history':
       sheet(s,'会话历史',s.view.history.map(t=>button('thread:'+t.id,
         '<span>'+html(t.title)+'<small>'+html(t.at.slice(0,10))+' · '+t.count+' 轮'+(s.drafts.get(t.id)?.trim()?' · 有草稿':'')+
         '</small></span>'+(t.id===s.view.id?icon('check',16):''),'','cx-item')).join('')||'<small>还没有历史会话。</small>')
       return
     case 'thread':
       if(id===s.view.id)return dismiss(s)
       return read(s,'Select',{...bound(s),target:id})
     case 'new':return read(s,'New',bound(s))
     case 'attach':{
       const target=s.el.closest('#p-native')?.querySelector('#investQuote,[data-board="quote"]')
       if(target)target.click()
       else toast('请先结束布局编辑，再添加引用。')
       return
     }
   }
   const t=s.view.turns[id]
   if(!t)return
   if(op==='extract'){
     const sel=window.getSelection(),el=s.el.querySelectorAll('.cx-answer')[id]
     const part=sel&&!sel.isCollapsed&&el.contains(sel.anchorNode)&&el.contains(sel.focusNode)?sel.toString():''
     if((part||t.answer).length>40000)return toast('回复较长，请选中需要的部分后摘取。')
     return s.onExtract(part||t.answer)
   }
   if(op==='reply')return insert(s.scene,s.practice,'> '+t.answer.replaceAll('\n','\n> ')+'\n\n')
   if(op==='copy'){
     try{await navigator.clipboard.writeText(t.answer);if(s===visible)toast('已复制回复。')}
     catch{if(s===visible)toast('无法复制，请选中文字后手动复制。')}
   }
 }
 return {mount,select,active,hide,insert,hasDraft,running}
})()
