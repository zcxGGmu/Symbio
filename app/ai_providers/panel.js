'use strict'
// Drafts stay in memory. Only backend, model and effort choices enter localStorage.
const AiPanel=(()=>{
 const states=new Map()
 const closeMenu=()=>ChatPicker.close()
 let visible=null
 const name=id=>id==='dsh'?'DSH':'Codex'
 const title=s=>s.scene==='knowledge'?'知识收集':sc(s.scene)
 const omitted=s=>[...new Set([...(s.exclusions.get(s.view.id)||[]),
   ...s.view.turns.flatMap((t,i)=>t.share?[i]:[])])]
 const pick=s=>s.picks[s.backend]||{}
 const group=(s,id=s.backend)=>s.groups?.find(g=>g.id===id)
 function state(scene,practice){
   const key='symbio.ai.'+(practice?'practice.':'main.')+scene
   if(!states.has(key)){
     let pref={}
     try{pref=JSON.parse(localStorage.getItem(key))||{}}catch{}
     const picks={codex:pref.picks?.codex||{model:pref.model,effort:pref.effort},dsh:pref.picks?.dsh}
     states.set(key,{key,scene,practice,backend:pref.backend==='codex'?'codex':'dsh',picks,
       drafts:new Map(),refs:new Map(),exclusions:new Map(),job:null,error:'',version:0})
   }
   return states.get(key)
 }
 function select(scene,practice,backend,choice){
   const s=state(scene,practice)
   if(!['codex','dsh'].includes(backend))return false
   if(s.job||s.view?.busy||s.saving||s.confirmation||s.loading){
     toast('请先完成当前操作或返回编辑。');return false
   }
   if(scene==='knowledge'&&Knowledge.confirming()){toast('请先完成当前知识操作的确认。');return false}
   const changed=s.backend!==backend
   s.version++
   s.backend=backend
   if(choice){
     s.picks[backend]={model:choice.model,effort:choice.effort}
     const selected=group(s)?.models.find(m=>m.id===choice.model)
     if(selected)selected.effort=choice.effort
   }
   try{localStorage.setItem(s.key,JSON.stringify({backend,picks:s.picks}))}catch{}
   if(s===visible&&s.view){
     updateTools(s)
     if(changed)s.onChange?.()
   }
   return true
 }
 const active=(scene,practice)=>state(scene,practice).backend==='codex'
 const running=()=>[...states.values()].some(s=>!!s.job||!!s.saving)
 const hasDraft=()=>[...states.values()].some(s=>s.refs.size||[...s.drafts.values()].some(v=>v.trim()))
 const draft=s=>s.drafts.get(s.view?.id)||''
 const call=(s,op,data={})=>api('aiPanel'+op,{...data,scene:s.scene},s.practice)
 const bound=s=>({id:s.view.id,rev:s.view.rev})
 const find=(s,q)=>s.el.querySelector(q)
 function hide(){
   closeMenu()
   if(!visible)return
   const s=visible
   visible=null
   s.logSize?.disconnect()
   s.confirmation=null
   s.version++
   s.el.remove()
   s.el=null
 }
 function mount({box,scene,practice,onChange,onLegacy,onExtract}){
   hide()
   const s=visible=state(scene,practice)
   s.onChange=onChange
   s.onLegacy=onLegacy
   s.onExtract=onExtract
   s.el=document.createElement('div')
   s.el.className='cx'
   s.el.onmousedown=e=>{
     if(e.button===0&&e.target.closest('[data-cx^="extract:"],[data-cx^="archive:"]'))e.preventDefault()
   }
   s.el.onclick=e=>{
     const btn=e.target.closest('[data-cx]')
     if(btn&&!btn.disabled)action(s,btn.dataset.cx)
   }
   s.el.onkeydown=e=>{
     if(e.key==='Escape'){
       if(s.confirmation||find(s,'.cx-sheet')){e.stopPropagation();dismiss(s)}
       return
     }
     if(e.target.tagName==='TEXTAREA'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){
       e.preventDefault()
       if(!e.repeat)action(s,'send')
     }
   }
   box.append(s.el)
   if(s.job||s.saving)render(s)
   else s.opening=read(s)
   return true
 }
 function knowledgeOptions(practice){
   const {model,effort}=state('knowledge',practice).picks.codex
   return {backend:'codex',model,effort:effort||'medium'}
 }
 function update(s,v){
   if(v.scene!==s.scene||v.practice!==s.practice||v.backend!=='codex')throw Error('资料区已切换，请重新载入。')
   s.view=v
   if(v.groups){
     s.groups=v.groups
     for(const g of s.groups){
       const saved=s.picks[g.id]
       const m=g.models.find(m=>m.id===saved?.model)||g.models.find(m=>m.id===g.model)||g.models[0]
       if(m)s.picks[g.id]={model:m.id,effort:m.efforts.includes(saved?.effort)?saved.effort:m.effort}
       else s.picks[g.id]={}
       if(m)m.effort=s.picks[g.id].effort
     }
   }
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
     const v=await call(s,op,op==='Open'?{catalog:true}:data)
     if(version===s.version||s.saving){
       if(s===visible&&s.scene==='knowledge'&&s.view&&s.view.id!==v.id)Knowledge.resetDestination()
       update(s,v)
     }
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
 const svg=path=>'<svg class="ic" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>'
 const hand=svg('M8 12V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v6a8 8 0 0 1-14 5l-4-5a1.7 1.7 0 0 1 2.5-2.3L8 15z')
 const microphone=svg('M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3')
 const device=svg('M3 4h18v6H3zM3 14h18v6H3zM6 7h.1M6 17h.1')
 const folder=svg('M3 5h7l2 2h9v13H3z')
 function updateTools(s){
   const anchor=find(s,'[data-cx="backend"]'),{model,effort}=pick(s)
   if(!anchor)return
   anchor.innerHTML=ChatPicker.logo(s.backend)+'<span>'+html(model||name(s.backend))+'</span>'+
     '<span class="cx-level">'+html(effort||'选择模型')+'</span>'+icon('down',12)
   anchor.title='选择模型和智能体 · '+name(s.backend)+(model?' · '+model+' '+effort:'')
   anchor.setAttribute('aria-label',anchor.title)
   const scope=find(s,'[data-cx="scope"]'),total=s.view.turns.length,count=total-omitted(s).length
   scope.title='历史范围 · 已选 '+count+' / '+total+' 轮'
   scope.setAttribute('aria-label',scope.title)
   scope.innerHTML='<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke-width="2.4">'+
     '<circle cx="10" cy="10" r="8" stroke="currentColor" opacity=".2"/><circle cx="10" cy="10" r="8" stroke="currentColor" pathLength="100" transform="rotate(-90 10 10)" stroke-dasharray="'+
     (total?100*count/total:6)+' 100"/></svg>'
 }
 // Only structured results returned by the local knowledge service become actionable.
 function receipts(cards){
   if(!Array.isArray(cards))return ''
   return cards.filter(c=>typeof c?.folder==='string'&&Array.isArray(c.items)).map(c=>{
     const path=' data-folder="'+html(c.folder)+'"'
     const origin=c.origin?html(c.origin)+' → ':''
     const folder=c.planId?'<button type="button" data-kn="plans" data-value="'+html(c.planId)+'">核对计划 · '+html(c.title)+'</button>':'<button type="button" data-kn="resultFolder" data-value="'+html(c.directory)+'"'+path+
       ' title="定位目录 · '+html(c.folder)+'">'+Review.ico('folder',14)+origin+html(c.folder)+'</button>'
     const rows=c.items.filter(Boolean).map(r=>{
       const label=html(r.title||('第 '+r.index+' 份'))+(r.version?' · v'+html(r.version):'')
       const detail=r.status?'<small>'+html(r.status)+'</small>':''
       return r.id?'<button type="button" data-kn="resultFile" data-value="'+html(r.id)+'"'+path+
         ' title="打开当前文档 · '+label+'">'+Review.ico('file',14)+label+detail+'</button>':
         '<span'+(r.failed?' class="cx-failed"':'')+'>'+label+detail+'</span>'
     }).join('')
     return '<section class="cx-receipt"><div><strong>'+html(c.status)+'</strong>'+folder+
       (c.research?'<button type="button" data-kn="research" data-value="'+html(c.research)+'">'+html(c.title)+'</button>':'')+
       (c.retry?'<button type="button" data-kn="tasks" data-value="'+html(c.retry)+'">重试失败项</button>':'')+'</div>'+
       (c.items.length>4?'<details><summary>查看 '+c.items.length+' 份明细</summary>'+rows+'</details>':rows)+'</section>'
   }).join('')
 }
 function turn(t,i,pending=false,rich=false){
   const backend=t.backend||'codex'
   const tail=pending?'<small class="cx-status">正在生成…</small>':
     '<small title="'+html(t.at)+'">'+html(t.at.slice(11,16))+'</small>'
   return '<div class="cx-turn"><div class="cx-q">'+html(t.text)+'</div>'+
     (t.share?'<small>本轮授权 · '+html(shareLabel(t.share))+' · 不随历史发送</small>':'')+
     (rich&&Array.isArray(t.references)?'<div class="cx-ref-list">'+t.references.map(r=>'@'+html(r?.title||r?.folder)).join(' · ')+'</div>':'')+
     '<div class="cx-agent">'+ChatPicker.logo(backend)+
     '<b>'+name(backend)+'</b><small class="cx-source" title="'+html(t.model+' · '+t.effort)+'">'+html(t.model)+' · '+html(t.effort)+'</small>'+tail+'</div>'+
     '<div class="cx-answer'+(pending?' cx-live':rich?' cx-reading':'')+'">'+(rich?Review.knowledgeAnswer(t.answer):html(t.answer))+'</div>'+
     (rich?receipts(t.operations):'')+
     (pending?'':t.share?'<div class="cx-actions">'+button('copy:'+i,'复制')+'</div>':'<div class="cx-actions">'+button('extract:'+i,icon('newmem',14)+'摘取')+
       (rich?button('archive:'+i,'存为文档','将回复、选段或多轮对话存为 Markdown'):'')+
       (rich&&KnowledgeChat.available(t.operations)?button('continue:'+i,'继续研究','引用本轮实际保存的资料'):'')+
       button('reply:'+i,icon('back',14)+'引用回复')+button('copy:'+i,'复制')+'</div>')+'</div>'
 }
 function render(s){
   if(s!==visible)return
   s.logSize?.disconnect()
   closeMenu()
   const v=s.view,job=s.job
   if(s.loading||!v||v.busy){
     s.el.innerHTML='<div class="cx-empty">'+stamp+'<small role="status">'+html(s.loading?'正在打开会话…':s.error||'另一个窗口正在生成，请稍后刷新。')+
       '</small>'+(s.loading?'':button('refresh','重新载入'))+'</div>'
     return
   }
   const knowledge=s.scene==='knowledge'
   const stopped=knowledge&&Array.isArray(v.interruptions)?v.interruptions:[]
   const before=n=>stopped.filter(b=>b?.after===n).map(b=>'<div class="cx-turn"><small>回复中断 · 以下为已执行的操作</small>'+
     receipts(b.operations)+'</div>').join('')
   const log=v.turns.map((t,i)=>before(i)+turn(t,i,false,knowledge)).join('')+before(v.turns.length)+(job?turn(job,0,true):'')
   const welcome='<div class="cx-empty">'+stamp+'<h2>开始新会话</h2><small>'+
     (knowledge?'可以新建文件夹、批量收录链接，或把读到的内容整理成文档。':html(title(s))+' · 切换模型可继续当前对话')+'</small>'+
     (knowledge?'<div>'+button('find','检索已有资料','填入检索问题')+
       button('classify','分类与查重','填入整理问题')+'</div>':'')+'</div>'
   const send=job?button('stop','<i></i>',job.stopping?'正在停止':'停止生成','cx-up',job.stopping):
     button('send',svg('M12 20V4m-7 7 7-7 7 7'),'发送消息','cx-up')
   const tools=button('attach',icon('plus',19),knowledge?'引用文件或目录（@）':'添加引用','cx-tool',!!job)+
     button('preview',hand,'预览本轮输入','cx-tool',!!job)+'<span class="cx-space"></span>'+
     '<button type="button" data-cx="backend" class="cx-backend" aria-haspopup="dialog" aria-expanded="false"'+(job?' disabled':'')+'></button>'+
     button('scope','','历史范围','cx-tool',!!job)+button('voice',microphone,'使用系统听写','cx-tool cx-voice',!!job)+send
   s.el.innerHTML='<div class="cx-top">'+icon('due',15)+'<b>'+html(v.title)+'</b>'+
     (knowledge?button('bind',v.research?'关联 · '+html(v.researchFolder||'目录已移除'):'关联目录',
       v.research?'查看或更改研究目录':'将会话长期关联到研究目录','cx-bind',!!job):'')+
     button('history','历史','会话历史','',!!job)+button('new',icon('plus',14)+'新会话','新建会话','',!!job||!v.turns.length&&!stopped.length&&!v.research)+'</div>'+
     '<div class="cx-log" role="log" aria-label="聊天记录">'+(log?'<div class="cx-inner">'+log+'</div>':welcome)+'</div>'+
     '<div class="cx-bottom cx-inner"><button type="button" data-cx="end" class="cx-end" hidden title="回到最新消息" aria-label="回到最新消息">'+
       svg('M12 4v16m-7-7 7 7 7-7')+'</button>'+(s.error?'<div class="cx-error" role="alert">'+html(s.error)+button('refresh','重新载入')+'</div>':'')+
     '<div class="cx-box"><div class="cx-chips" hidden></div><textarea rows="2" maxlength="19000" aria-label="消息内容" placeholder="'+
       (job?'正在等待 '+name(job.backend)+' 回复…':knowledge?'收集、整理或提问，输入 @ 引用文件或目录…':'输入消息，或用 + 添加引用')+'"></textarea>'+
       '<div class="cx-tools">'+tools+'</div></div><div class="cx-foot">'+device+'本机'+folder+
       '<span>'+html(title(s))+' · '+(s.practice?'练习区':'正式库')+'</span></div></div>'
   updateTools(s)
   if(knowledge)Knowledge.syncReading()
   const input=find(s,'textarea')
   chips(s)
   input.value=job?'':draft(s)
   input.readOnly=!!job
   if(knowledge)input.onfocus=()=>Review.expandKnowledgeChat?.()
   input.oninput=e=>{
     s.drafts.set(v.id,input.value)
     sync(s)
     if(knowledge&&!e?.isComposing&&e?.data==='@'&&/(^|\s)@$/.test(input.value.slice(0,input.selectionStart)))
       pickReferences(s,null,input.selectionStart)
   }
   sync(s)
   const area=find(s,'.cx-log')
   if(log){
     // Follow new text and reader resizes until the user scrolls up.
     const latest=find(s,'.cx-end')
     let pinned=true
     const follow=()=>{if(pinned&&area.isConnected)area.scrollTop=area.scrollHeight}
     area.onscroll=()=>{
       const gap=area.scrollHeight-area.scrollTop-area.clientHeight
       pinned=gap<4
       latest.hidden=gap<72
     }
     follow()
     s.logSize=new ResizeObserver(follow)
     s.logSize.observe(area)
     s.logSize.observe(find(s,'.cx-log .cx-inner'))
   }
 }
 function sync(s){
   const input=find(s,'textarea')
   input.style.height='auto'
   input.style.height=Math.min(112,Math.max(52,input.scrollHeight))+'px'
   if(!s.job)syncSend(s)
 }
 function syncSend(s){
   const disabled=s.preparing===s.version||!message(s).trim()
   for(const op of ['send','preview'])find(s,'[data-cx="'+op+'"]').disabled=disabled
 }
 const references=(s,id=s.view.id)=>s.refs.get(id)||[]
 const message=s=>[draft(s),...references(s).map(r=>r.text)].filter(Boolean).join('\n\n')
 const linked=s=>references(s).filter(r=>r.reference)
 async function pickReferences(s,cards=null,at=0){
   const v=s.view,version=s.version,field=find(s,'textarea')
   const live=()=>s===visible&&s.view===v&&version===s.version&&!s.job&&!s.confirmation&&field.isConnected
   try{
     Review.expandKnowledgeChat?.()
     await KnowledgeChat.pick(s.practice,linked(s),cards,live,items=>{
       const all=references(s).filter(r=>!r.reference).concat(items)
       if(all.length)s.refs.set(v.id,all)
       else s.refs.delete(v.id)
       if(at&&field.value[at-1]==='@')field.setRangeText('',at-1,at,'end')
       if(cards&&!field.value.trim())field.value='请根据刚才保存的资料继续研究，'
       chips(s);field.oninput()
       setTimeout(()=>{if(live())field.focus()},0)
     })
   }catch(e){if(live())toast(e.message)}
 }
 function chips(s){
   const row=find(s,'.cx-chips')
   if(!row)return
   const refs=s.job?[]:references(s)
   row.hidden=!refs.length
   row.innerHTML=refs.map((ref,i)=>'<div>'+button('inspect:'+i,html(ref.label),'查看引用')+
     button('remove:'+i,'×','移除引用')+'</div>').join('')
 }
 function insert(scene,practice,text,label){
   const s=visible
   if(!s||s.scene!==scene||s.practice!==practice||s.job||s.loading||s.confirmation||!find(s,'textarea')||find(s,'.cx-sheet'))return false
   if([message(s),text].filter(Boolean).join('\n\n').length>19000){
     toast('草稿过长，请缩短后再引用。')
     return false
   }
   const input=find(s,'textarea')
   if(label){
     const refs=references(s)
     if(!refs.some(r=>r.text===text))s.refs.set(s.view.id,[...refs,{label,text}])
     chips(s)
     sync(s)
   }else{
     input.value=[draft(s),text].filter(Boolean).join('\n\n')
     input.oninput()
   }
   input.focus()
   return true
 }
 function dismiss(s){
   s.version++
   s.confirmation=null
   closeMenu()
   const sheet=find(s,'.cx-sheet')
   if(sheet){
     sheet.remove()
     for(const el of s.el.children)el.inert=false
   }
   find(s,'textarea')?.focus({preventScroll:true})
 }
 function sheet(s,title,content,footer=''){
   s.version++
   closeMenu()
   for(const el of s.el.children)el.inert=true
   s.el.insertAdjacentHTML('beforeend','<div class="cx-sheet" role="dialog" aria-label="'+title+'"><div class="cx-top"><b>'+
     title+'</b>'+button('close','关闭')+'</div><div class="cx-paper">'+content+'</div>'+footer+'</div>')
   find(s,'.cx-sheet button').focus({preventScroll:true})
 }
 function shareLabel(r){
   return r.title+' · v'+r.version+' · '+(r.full?'全文':'第 '+(r.start+1)+'–'+(r.start+r.size)+' 字')
 }
 async function shared(s,key=''){
   const version=s.version,view=s.view
   const active=()=>s===visible&&s.version===version&&s.view===view&&!s.job
   const local=s.el.closest('#p-native')?.querySelector('#investQuote,[data-board="quote"]')?
     button('localQuote','引用当前场景','','cx-item'):''
   try{
     const result=await call(s,'Shares',{...bound(s),...(key?{share:key}:{})})
     if(!active())return
     const due=r=>' · '+new Date(r.expires*1000).toLocaleString('zh-CN',{hour12:false})+' 到期'
     const current=references(s).findIndex(r=>r.share===key)
     if(key){
       dismiss(s)
       return sheet(s,'核对授权范围','<strong>'+html(shareLabel(result))+'</strong><small>'+
         html(title(s)+due(result))+'</small><pre>'+html(result.quote)+'</pre>'+
         '<p>仅用于本轮，发送前需核对模型和正文。会话保留问答，不自动带入之后的对话。</p>',
         '<div class="cx-ok">'+(current>=0?button('remove:'+current,'移除引用'):
         button('useShare:'+key,'加入本轮','','primary'))+'</div>')
     }
     sheet(s,'添加引用',local+
       '<p>已授权知识 · '+html(title(s))+' · '+(s.practice?'练习区':'正式库')+'</p>'+
       (result.map(r=>button('share:'+r.key,'<span>'+html(shareLabel(r))+'<small>'+html(r.size+' 字'+due(r))+
         '</small></span>','','cx-item')).join('')||'<small>没有有效授权。请在「知识收集」打开资料，授权给这个场景。</small>')+
       '<p>一次可选一份，选择后可查看授权文字。再次选择会替换原有知识引用。</p>')
   }catch(e){
     if(!active())return
     if(!key&&local)sheet(s,'添加引用',local+'<p>'+html(e.message)+'</p>')
     else toast(e.message)
   }
 }
 function historyRange(s){
   const omit=omitted(s)
   const rows=s.view.turns.map((t,i)=>'<label class="cx-range"><input type="checkbox" value="'+i+'"'+
     (t.share?' disabled':omit.includes(i)?'':' checked')+'><span><small>第 '+(i+1)+' 轮 · '+name(t.backend)+
     (t.share?' · 跨场景授权仅限当轮':'')+'</small>'+
     html(t.text.slice(0,120))+'<small>'+html(t.answer.slice(0,140))+'</small></span></label>').join('')
   sheet(s,'历史范围','<p>选中的问答会随新消息发送给 '+name(s.backend)+'。取消勾选不会删除历史。</p>'+
     (rows||'<small>新会话暂无历史。</small>'),
     '<div class="cx-ok">'+button('toggleAll','全选 / 清空')+button('applyRange','确定','','primary')+'</div>')
 }
 async function prepare(s,showPreview){
   if(s.job||s.loading||s.confirmation||s.preparing===s.version||!message(s).trim()||find(s,'.cx-sheet'))return
   if(message(s).length>19000)return toast('消息和引用总长超过 19000 字，请先缩短。')
   if(!pick(s).model)return toast(group(s)?.error||'请先选择模型。')
   const version=++s.version,data={...bound(s),backend:s.backend,...pick(s),text:message(s),omit:omitted(s)}
   const share=references(s).find(r=>r.share)
   if(share)data.share=share.share
   if(s.backend==='dsh')data.revision=group(s).revision
   const knowledge=s.scene==='knowledge'
   if(knowledge){
     Object.assign(data,Knowledge.readingContext(),{references:linked(s).map(r=>r.reference),researchFolder:s.view.researchFolder||''})
     const prev=s.view.turns.at(-1)
     if(!data.references.length&&!omitted(s).includes(s.view.turns.length-1)&&
        /上(?:一轮|次)(?:收录|保存|整理|创建|得到|的资料|的结果)|刚才(?:收录|保存|整理|创建)/.test(data.text)&&
        KnowledgeChat.available(prev?.operations)&&s.offered!==prev){
       s.offered=prev
       return pickReferences(s,prev.operations)
     }
   }
   s.preparing=version
   syncSend(s)
   try{
     // Shared excerpts always require a visible, route-bound confirmation.
     const x=await call(s,'Preview',data)
     if(s!==visible||s.version!==version||s.job||find(s,'.cx-sheet')||data.text!==message(s))return
     if(!x.ticket)throw Error(x.runtime.error||'请检查模型配置。')
     const packet={...data,ticket:x.ticket}
     if(!showPreview&&!data.share)return send(s,packet)
     const r=x.runtime
     const cross=s.view.turns.some((t,i)=>!data.omit.includes(i)&&(t.backend||'codex')!==data.backend)
     const note=knowledge?(s.backend==='dsh'?'DSH 可读取本资料区的知识库，读图和复核会调用默认 DSH 模型。':
       '本轮允许按需读取'+(data.reading?'当前原文':data.folder?'目录「'+html(data.folder)+'」中的材料':'本轮新收录的材料')+(data.references.length?'及 '+data.references.length+' 项指定引用':'')+'。Codex 仅支持文字研读。'):''
     s.confirmation=packet
     sheet(s,'预览本轮输入','<strong>'+html([name(data.backend),r.host,r.model,r.reasoningEffort||data.effort].filter(Boolean).join(' · '))+'</strong>'+
       '<p>'+html(title(s))+' · '+(s.practice?'练习区':'正式库')+' · 包含本会话 '+x.prior+' 轮历史。'+
       (cross?'其中包含其他后端的回复。':'')+'确认后发给 '+name(data.backend)+'，回复保存在本机。</p>'+
       (data.share?'<p>本轮含已授权知识。请核对下方标题和文字。已发送的内容无法收回，本轮问答不会进入后续历史范围。</p>':'')+
       (note?'<p>'+note+'可检索公开资料，写入前确认，多份资料可批量勾选。</p>':'')+
       '<details><summary>查看场景指令</summary><pre>'+html(x.instructions)+'</pre></details><b>发送正文</b><pre>'+html(x.prompt)+'</pre>',
       '<div class="cx-ok">'+button('close','返回编辑')+button('confirm','确认发送','','primary')+'</div>')
   }catch(e){
     if(s===visible&&version===s.version){s.error=e.message;render(s)}
   }finally{
     if(s.preparing===version){
       s.preparing=null
       if(s===visible&&!s.job&&find(s,'textarea'))syncSend(s)
     }
   }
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
 async function send(s,data){
   if(!data||s.job)return
   if(s.scene==='knowledge'){
     const now=Knowledge.readingContext()
     if(data.folder!==now.folder||data.saveTo!==now.saveTo||JSON.stringify(data.reading)!==JSON.stringify(now.reading)){
       dismiss(s)
       toast('阅读范围或保存位置已变化，请核对后重新发送。')
       return
     }
   }
   s.confirmation=null
   s.error=''
   const job=s.job={backend:data.backend,model:data.model,effort:data.effort,text:data.text,ticket:data.ticket,answer:'',stopping:false}
   render(s)
   try{
     const request=call(s,'Send',data)
     setTimeout(()=>poll(s,job),220)
     const v=await request
     update(s,v)
     s.drafts.delete(data.id)
     s.refs.delete(data.id)
   }catch(e){
     s.error=e.message
     if(s.scene==='knowledge'){
       try{
         const v=await call(s,'Open')
         if(v.interruptions?.length&&v.rev===data.rev+1&&(v.id===data.id||!data.id&&v.rev===1)){
           for(const map of [s.drafts,s.refs])if(data.id!==v.id&&map.has(data.id)){
             map.set(v.id,map.get(data.id));map.delete(data.id)
           }
           update(s,v)
         }
       }catch{} // Keep the original error and draft if the transcript cannot be reloaded.
     }
   }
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
   if(op!=='backend')closeMenu()
   if(op==='end'){
     const area=find(s,'.cx-log')
     area.scrollTop=area.scrollHeight
     return
   }
   if(op==='stop')return stop(s,s.job)
   if(s.job||s.loading)return
   switch(op){
     case 'refresh':return read(s)
     case 'send':return prepare(s,false)
     case 'preview':return prepare(s,true)
     case 'confirm':return send(s,s.confirmation)
     case 'close':return dismiss(s)
     case 'backend':
       if(ChatPicker.isOpen())return ChatPicker.close(true)
       return ChatPicker.open(find(s,'[data-cx="backend"]'),s.groups,{backend:s.backend,...pick(s)},
         choice=>visible===s&&select(s.scene,s.practice,choice.backend,choice))
     case 'voice':
       find(s,'textarea').focus()
       return toast('已定位输入框，请使用系统听写快捷键输入。听写结束后可先核对文字。')
     case 'find':
     case 'classify':
       if(s.scene!=='knowledge')return
       return insert(s.scene,s.practice,op==='find'?
         '只查本轮可读的已有资料，列出标题、版本和命中段落。帮我找找关于':
         '请检查本轮可读资料中的同名和正文重复项，给出分类目录、理由和需要我核对的地方。只给建议，不修改资料。')
     case 'scope':return historyRange(s)
     case 'toggleAll':{
       const items=[...s.el.querySelectorAll('.cx-range input:not(:disabled)')]
       const checked=items.some(el=>!el.checked)
       items.forEach(el=>el.checked=checked)
       return
     }
     case 'applyRange':
       s.exclusions.set(s.view.id,[...s.el.querySelectorAll('.cx-range input:not(:checked)')].map(el=>Number(el.value)))
       updateTools(s)
       return dismiss(s)
     case 'inspect':{
       const ref=references(s)[id]
       if(ref.share)return shared(s,ref.share)
       if(ref.reference)return pickReferences(s)
       return sheet(s,'查看引用','<strong>'+html(ref.label)+'</strong><pre>'+html(ref.text)+'</pre>',
         '<div class="cx-ok">'+button('remove:'+id,'移除')+button('editRef:'+id,'放入正文编辑','','primary')+'</div>')
     }
     case 'editRef':
     case 'remove':{
       const refs=references(s),ref=refs[id]
       if(!ref)return
       if(op==='editRef'&&ref.share)return
       if(op==='editRef'&&message(s).length>19000)return toast('请先缩短消息。')
       refs.splice(Number(id),1)
       if(!refs.length)s.refs.delete(s.view.id)
       dismiss(s)
       if(op==='editRef')insert(s.scene,s.practice,ref.text)
       chips(s)
       return sync(s)
     }
     case 'legacy':
       dismiss(s)
       return s.onLegacy?.()
     case 'bind':{
       if(s.scene!=='knowledge')return
       const previous=s.view
       const live=()=>visible===s&&s.view===previous&&!s.saving&&!s.job
       try{
         await KnowledgeChat.bind(s.practice,previous,live,async target=>{
           if(!live())throw Error('请回到原会话。')
           s.saving=true
           try{
             const v=await call(s,'Bind',{...bound(s),...target,confirm:true})
             if(previous.id!==v.id){
               for(const map of [s.drafts,s.refs])if(map.has(previous.id)){
                 map.set(v.id,map.get(previous.id));map.delete(previous.id)
               }
             }
             update(s,v)
             if(visible===s){Knowledge.resetDestination();render(s)}
           }finally{s.saving=false}
         })
       }catch(e){if(live())toast(e.message)}
       return
     }
     case 'history':
       sheet(s,'会话历史',(s.view.history.map(t=>button('thread:'+t.id,
         '<span>'+html(t.title)+'<small>'+html(t.at.slice(0,10))+' · '+t.count+' 轮'+(s.drafts.get(t.id)?.trim()||references(s,t.id).length?' · 有草稿':'')+
         '</small></span>'+(t.id===s.view.id?icon('check',16):''),'','cx-item')).join('')||'<small>还没有历史会话。</small>')+
         button('legacy','旧版 DSH'+icon('down',12),'查看旧版 DSH 的独立会话','cx-legacy'))
       return
     case 'thread':
       if(id===s.view.id)return dismiss(s)
       return read(s,'Select',{...bound(s),target:id})
     case 'new':return read(s,'New',bound(s))
     case 'attach':
       if(s.scene==='knowledge')return pickReferences(s)
       return shared(s)
     case 'share':return shared(s,id)
     case 'useShare':{
       const label=find(s,'.cx-sheet strong')?.textContent
       if(!label)return
       s.refs.set(s.view.id,references(s).filter(r=>!r.share).concat({share:id,label}))
       dismiss(s)
       chips(s)
       return sync(s)
     }
     case 'localQuote':{
       dismiss(s)
       const target=s.el.closest('#p-native')?.querySelector('#investQuote,[data-board="quote"]')
       if(target)target.click()
       else toast('请先结束布局编辑，再添加引用。')
       return
     }
   }
   const t=s.view.turns[id]
   if(!t||t.share&&op!=='copy')return
   if(op==='continue'&&s.scene==='knowledge')return pickReferences(s,t.operations)
   if(op==='archive'||op==='extract'){
     const sel=window.getSelection(),el=s.el.querySelectorAll('.cx-answer')[id]
     const part=sel&&!sel.isCollapsed&&el.contains(sel.anchorNode)&&el.contains(sel.focusNode)?sel.toString():''
     if(op==='archive'){
       if(s.scene!=='knowledge')return
       const previous=s.view
       const live=()=>s===visible&&s.view===previous&&!s.saving&&!s.job
       try{
         await KnowledgeChat.archive(s.practice,previous,Number(id),part,live,async data=>{
           if(!live())throw Error('会话已更新，请重新打开。')
           s.saving=true
           try{
             const v=await call(s,'Archive',{...bound(s),...data,confirm:true})
             update(s,v)
             if(s!==visible)return
             const card=v.turns[id].operations.at(-1)
             render(s)
             const btn=find(s,'[data-cx="archive:'+id+'"]')
             requestAnimationFrame(()=>btn?.scrollIntoView({block:'nearest'}))
             toast('已存为文档 · '+card.folder)
             Knowledge.archived(card).catch(()=>toast('已保存，请刷新书架。'))
           }finally{s.saving=false}
         })
       }catch(e){if(live())toast(e.message)}
       return
     }
     if((part||t.answer).length>40000)return toast('回复较长，请选中需要的部分后摘取。')
     return s.onExtract(part||t.answer,t.reading,t.backend||'codex')
   }
   if(op==='reply')return insert(s.scene,s.practice,'> '+t.answer.replaceAll('\n','\n> '),name(t.backend)+' · 第 '+(Number(id)+1)+' 轮')
   if(op==='copy'){
     try{await navigator.clipboard.writeText(t.answer);if(s===visible)toast('已复制回复。')}
     catch{if(s===visible)toast('无法复制，请选中文字后手动复制。')}
   }
 }
 return {mount,select,active,hide,insert,hasDraft,running,knowledgeOptions,
   research:()=>visible?.scene==='knowledge'&&visible.view?.research?
     {id:visible.view.research,path:visible.view.researchFolder}:null,
   preference(scene,practice){
     const s=state(scene,practice)
     return {backend:s.backend,...pick(s)}
   },
   modelsChanged:revision=>!!visible&&group(visible,'dsh')?.revision!==revision,
   async refresh(){
     if(!visible||visible.job||visible.confirmation||visible.saving)return false
     await (visible.opening=read(visible));return true
   },ready:async()=>visible?.opening}
})()
/* Agent icons via stablyai/orca · agent-icons/dsh.png and provider-icons.tsx
MIT License

Copyright (c) 2026 Lovecast Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const ChatPicker=(()=>{
 const dsh='<img alt="" class="cx-agent-logo" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAAJFBMVEVHcExNa/5Na/5Nav1Na/5Na/5Na/5Na/5Na/5Na/5Na/5Na/5wJ/S4AAAAC3RSTlMAx94TQvSsdluSJwUKMW4AAAIOSURBVFiF7VZJgsQgCHTB/f//najRAGI6mTlOc0pUyqIAVamvfe2l2T/6xJLfOUMypRQz/01Jn51yhghw7ATelWoO5tTxcx9ETqY7HSvHB2IdKx2GAOgfTBFMXwtCG/BUFT8+rZbcsQIqnUOAIQcAyO6HRcagR2Vj8k2kdIW3s6n83MRPMqWED/u3KM6o7RhwKNxMZjY2MinIZHYTzGBHNBJxbqxL6flwT/ID/8GBlUpX5wmBiUCiPdUVC3CLcCXQ9QzWFnloEVWM8bPAQv9PXn+kkqaOuK39ZHfUp3e3CC5atwDUfXFPLkXhQljGMIAruL/U2tYVHRizyADw/5JYH456zxQBGECgAMoSEqaup8lSDMArbqhog2rzuOMNBzALAC4Y3RkiJcnh3NgK530qzAEFQUTXRRCBRcG63q07CTGQJtEZK0sl6+JIdxY5qHChg7BszYPaHrWcrt5SWE+gZqzsxoUjASiptxa9rIzbTDrvYVnVMy5fvGnxF274k4JeZ9R64IkJP7vvkiEWPYjyE09+IBjGruZP5+v7TgCyzYiiBxUIv73SeBt9MuzanW+Jqxpkmeg2AVEYt+qF4NL2nTYRTMjWJoqHo9AbGXY3XF8fcUlKvV+Nn7yTtk4paDS5VXL3zmpEbA7H3eWM9lv/ynR3u+1YP4Twrx7ZwO5HE96/0SHq0xL85oX/tX9oPzfJQBauYBFiAAAAAElFTkSuQmCC">'
 const codex='<svg class="cx-agent-logo" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" fill-rule="evenodd"><path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z"/></svg>'
 const logo=id=>id==='dsh'?dsh:id==='codex'?codex:''
 const icon=path=>'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>'
 const check=icon('<path d="m5 12 4 4L20 5"/>')
 const searchIcon=icon('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>')
 const clearIcon=icon('<path d="m6 6 12 12M18 6 6 18"/>')
 let dismiss=null
 function close(restore=false){dismiss?.(restore)}
 function open(anchor,groups,value,onChange){
   close()
   if(!anchor?.isConnected||!groups.length)return
   let selected={...value},browse=groups.find(g=>g.id===value.backend)||groups[0]
   let rows=[],highlight=-1,mouse=false
   // Browsing a different agent never changes the next send. Only a model pick commits it.
   const pending=new Map()
   const active=()=>browse.models.find(m=>browse.id===selected.backend&&m.id===selected.model)||browse.models[0]
   function effort(group,model){
     if(!model)return ''
     const live=selected.backend===group.id&&selected.model===model.id
     const choices=model.efforts
     return [pending.get(group.id),live?selected.effort:null,model.effort,choices[0]].find(x=>choices.includes(x))??''
   }
   const panel=document.createElement('div')
   panel.className='cx-model-picker'
   panel.setAttribute('role','dialog')
   panel.setAttribute('aria-label','选择智能体和模型')
   panel.innerHTML='<div class="mp-search">'+searchIcon+
     '<input role="combobox" aria-autocomplete="list" aria-controls="cx-model-list" aria-expanded="true" autocomplete="off" spellcheck="false" aria-label="搜索所有模型和智能体" placeholder="搜索所有模型和智能体…">'+
     '<button type="button" hidden aria-label="清空搜索">'+clearIcon+'</button></div>'+
     '<div class="mp-split"><div role="group" class="mp-rail" aria-label="智能体"></div>'+
     '<div role="listbox" id="cx-model-list" class="mp-list" aria-label="可用模型"></div></div>'+
     '<div class="mp-level"><span aria-live="polite"></span><div class="mp-steps"><div class="mp-track" aria-hidden="true"><div class="mp-fill"></div><div class="mp-ticks"></div></div>'+
     '<input aria-label="推理强度" type="range" min="0" step="0.001"></div></div>'
   const get=q=>panel.querySelector(q)
   const search=get('.mp-search input'),clear=get('.mp-search button'),rail=get('.mp-rail'),list=get('.mp-list')
   const level=get('.mp-level span'),steps=get('.mp-steps'),range=get('.mp-steps input'),ticks=get('.mp-ticks')
   const focus=el=>el.focus({preventScroll:true})
   const scope=anchor.closest('.cx,.frameSlot')||anchor.parentElement
   const events=new AbortController()
   const stop=restore=>{
     events.abort()
     size.disconnect()
     panel.remove()
     anchor.setAttribute('aria-expanded','false')
     dismiss=null
     if(restore&&anchor.isConnected)focus(anchor)
   }
   function place(){
     if(!anchor.isConnected||!anchor.getClientRects().length){stop(false);return}
     const a=anchor.getBoundingClientRect(),width=document.documentElement.clientWidth,height=window.innerHeight
     const available=scope.getBoundingClientRect().width
     const w=Math.round(Math.min(340,Math.max(272,available*.54),available-18,width-18))
     const above=a.top-12,below=height-a.bottom-12,room=Math.max(above,below)
     const row=Math.min(w>=332?31:w>=306?30:29,Math.max(26,Math.floor((room-2)*36/292)))
     panel.style.setProperty('--mp-u',row/36+'px')
     panel.style.fontSize=w>=332?'13px':w>=306?'12.5px':'12px'
     panel.style.width=Math.min(width-18,Math.max(218,w))+'px'
     panel.style.maxHeight=Math.min(height-12,Math.max(145,room))+'px'
     panel.style.left=Math.max(8,Math.min(width-panel.offsetWidth-9,a.right-panel.offsetWidth+4))+'px'
     const y=above>=panel.offsetHeight||above>=below?a.top-panel.offsetHeight-3:a.bottom+3
     panel.style.top=Math.max(6,Math.min(height-panel.offsetHeight-6,y))+'px'
   }
   function paint(x){
     const stops=active()?.efforts||[],name=stops[Math.round(x)]||'—'
     level.textContent=level.title=name
     range.setAttribute('aria-valuetext',name)
     steps.style.setProperty('--mp-at',x/Math.max(1,stops.length-1))
     Array.from(ticks.children).forEach((dot,i)=>dot.classList.toggle('mp-before',i<x))
   }
   function renderLevel(){
     const model=active(),stops=model?.efforts||[],last=stops.length-1
     steps.style.width='calc('+Math.min(194,22+Math.max(4,last)*21.5)+' * var(--mp-u))'
     steps.classList.toggle('mp-empty',!stops.length)
     range.disabled=last<1
     range.max=Math.max(1,last)
     range.value=Math.max(0,stops.indexOf(effort(browse,model)))
     ticks.innerHTML=stops.map((_,i)=>'<i style="left:'+i*100/Math.max(1,last)+'%"></i>').join('')
     paint(range.valueAsNumber)
   }
   function commit(group,model,nextEffort){
     const next={backend:group.id,model:model.id,effort:nextEffort}
     if(onChange({...next})===false||dismiss!==stop)return false
     selected=next
     pending.delete(group.id)
     if(!anchor.isConnected){stop(false);return false}
     place()
     return true
   }
   function adjust(x){
     const model=active()
     if(!model||range.disabled)return
     const i=Math.min(model.efforts.length-1,Math.max(0,Math.round(x))),next=model.efforts[i]
     if(browse.id===selected.backend&&model.id===selected.model){
       if(next!==selected.effort&&!commit(browse,model,next)){renderLevel();return}
     }else pending.set(browse.id,next)
     range.value=i
     paint(i)
   }
   function mark(pos,reveal=false){
     highlight=pos
     Array.from(list.children).forEach((el,i)=>el.classList.toggle('mp-hot',i===pos))
     const el=list.children[pos]
     if(!el){search.removeAttribute('aria-activedescendant');return}
     search.setAttribute('aria-activedescendant',el.id)
     if(reveal){
       const box=list.getBoundingClientRect(),item=el.getBoundingClientRect()
       if(item.bottom>box.bottom)list.scrollTop+=item.bottom-box.bottom
       else if(item.top<box.top)list.scrollTop+=item.top-box.top
     }
   }
   const chosen=()=>rows.findIndex(r=>r.group.id===selected.backend&&r.model?.id===selected.model)
   const initial=()=>search.value.trim()&&rows.length?0:chosen()
   function render(){
     const q=search.value.trim().toLowerCase(),words=q.split(/\s+/)
     clear.hidden=!search.value
     rows=[]
     if(q)for(const group of groups)if(group.name.toLowerCase().includes(q))rows.push({group})
     for(const group of q?groups:[browse])for(const model of group.models){
       const key=(group.name+' '+model.id).toLowerCase()
       const level=model.efforts.find(x=>words.includes(x.toLowerCase()))
       if(!q||words.every(w=>key.includes(w)||level?.toLowerCase()===w))rows.push({group,model,level})
     }
     groups.forEach((group,i)=>{
       const button=rail.children[i]
       button.setAttribute('aria-pressed',String(browse===group))
       button.className=q?(rows.some(r=>r.group===group)?'mp-match':'mp-dim'):''
     })
     const current=chosen()
     list.replaceChildren()
     rows.forEach(({group,model,level},i)=>{
       const name=model?.id||group.name
       const btn=document.createElement('button')
       btn.type='button'
       btn.id='cx-model-'+i
       btn.setAttribute('role','option')
       btn.setAttribute('aria-selected',String(current===i))
       btn.title=[model&&group.name,name,level].filter(Boolean).join(' · ')
       btn.setAttribute('aria-label',btn.title)
       btn.innerHTML=(q?logo(group.id):'')+'<span></span>'+(current===i?check:'')
       const label=btn.querySelector('span'),start=q?name.toLowerCase().indexOf(q):-1
       if(start<0)label.textContent=name
       else{
         const match=document.createElement('b')
         match.textContent=name.slice(start,start+q.length)
         label.append(name.slice(0,start),match,name.slice(start+q.length))
       }
       if(level)btn.append(level)
       btn.onclick=e=>choose(i,e.detail===0)
       btn.onpointermove=e=>{
         if(e.pointerType!=='touch'&&highlight!==i){mouse=true;mark(i)}
       }
       list.append(btn)
     })
     if(!rows.length){
       const empty=document.createElement('div')
       empty.setAttribute('role','status')
       empty.textContent=q?'未找到匹配的模型或智能体':browse.error||'暂无可用模型'
       list.append(empty)
     }
     list.scrollTop=0
     mouse=false
     mark(initial(),true)
     renderLevel()
   }
   function show(group,focusRail=false){
     browse=group
     search.value=''
     render()
     focus(focusRail?rail.children[groups.indexOf(group)]:search)
   }
   function choose(index,finish){
     const row=rows[index]
     if(!row)return
     const {group,model,level}=row
     if(!model){show(group);return}
     if(!commit(group,model,level??effort(group,model)))return
     if(finish)stop(true)
     else show(group)
   }
   for(const group of groups){
     const btn=document.createElement('button')
     btn.type='button'
     btn.title=group.name
     btn.setAttribute('aria-label',group.name)
     btn.innerHTML=logo(group.id)
     btn.onclick=()=>show(group)
     rail.append(btn)
   }
   clear.onclick=()=>show(browse)
   search.oninput=render
   list.onpointerleave=()=>{if(mouse){mouse=false;mark(initial())}}
   range.oninput=()=>paint(range.valueAsNumber)
   range.onchange=()=>adjust(range.valueAsNumber)
   range.onpointercancel=renderLevel
   panel.onmousedown=e=>{if(e.target.closest('button'))e.preventDefault()}
   panel.onclick=e=>e.stopPropagation()
   panel.onkeydown=e=>{
     e.stopPropagation()
     if(e.isComposing||e.keyCode===229)return
     const k=e.key,t=e.target
     if(k==='Escape'){e.preventDefault();stop(true);return}
     const jump=k==='Home'||k==='End',up=k==='ArrowUp',down=k==='ArrowDown'
     if(t===range){
       const step={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageDown:-1,PageUp:1}[k]
       if(step||jump){
         e.preventDefault()
         adjust(jump?(k==='Home'?0:Number(range.max)):Math.round(range.valueAsNumber)+step)
       }
       return
     }
     if(rail.contains(t)){
       if(k==='ArrowRight'){e.preventDefault();focus(search)}
       if(up||down||jump){
         e.preventDefault()
         const i=Array.from(rail.children).indexOf(t),n=groups.length
         show(groups[jump?(k==='Home'?0:n-1):(i+(up?-1:1)+n)%n],true)
       }
       return
     }
     if(t===search&&k==='Tab'&&e.shiftKey){e.preventDefault();focus(rail.children[groups.indexOf(browse)]);return}
     if(t===search&&k==='Enter'){e.preventDefault();choose(Math.max(0,highlight),true);return}
     if((t===search||list.contains(t))&&(up||down||jump)&&rows.length){
       e.preventDefault()
       mouse=false
       const i=t===search?highlight:Array.from(list.children).indexOf(t),n=rows.length
       const next=jump?(k==='Home'?0:n-1):i<0?(up?n-1:0):(i+(up?-1:1)+n)%n
       mark(next,true)
       if(t!==search)focus(list.children[next])
     }
   }
   const outside=e=>{if(!panel.contains(e.target)&&!anchor.contains(e.target))stop(false)}
   const options={capture:true,signal:events.signal}
   document.addEventListener('pointerdown',outside,options)
   document.addEventListener('focusin',outside,options)
   document.addEventListener('scroll',e=>{if(!panel.contains(e.target))place()},options)
   window.addEventListener('resize',place,options)
   const size=new ResizeObserver(place)
   size.observe(scope)
   size.observe(anchor)
   dismiss=stop
   anchor.setAttribute('aria-expanded','true')
   document.body.append(panel)
   place()
   render()
   focus(search)
 }
 return {open,close,logo,isOpen:()=>!!dismiss}
})()
