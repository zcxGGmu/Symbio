'use strict'
// A proposal only persists a recipe. The runner accepts a single-use server preview.
const KnowledgePlans=(()=>{
 const labels={search:'检索',collect:'新增',link:'关联',reuse:'复用',report:'报告'}
 const button=(action,label,primary=false)=>'<button type="button" data-kp="'+html(action)+'" class="'+(primary?'kn-primary':'')+'">'+html(label)+'</button>'
 const ref=j=>({id:j.id,rev:j.rev})
 const line=s=>(s.sub?s.sub+' | ':'')+s.source
 function parse(raw){
   return raw.split('\n').map(s=>s.trim()).filter(Boolean).map(s=>{
     const i=s.indexOf(' | ')
     return i<0?{source:s}:{sub:s.slice(0,i).trim(),source:s.slice(i+3).trim()}
   })
 }
 const card=j=>'<button type="button" class="krx-card" data-kp="'+html(j.id)+'"><strong>'+html(j.title)+'</strong>'+
   '<span>'+html(j.status)+'</span><small>'+html(j.folder)+'　·　已处理 '+j.completed+' 步　·　剩余 '+j.remaining+' 步</small></button>'
 function steps(j){
   const stats=['collect','link','reuse'].map(k=>labels[k]+' '+j.done.filter(s=>s.kind===k).length)
   const extra=j.report&&!j.done.some(s=>s.kind==='report')?1:0
   const total=j.done.length+j.steps.length+extra
   return '<strong>'+html(j.status)+'</strong><progress value="'+j.done.length+'" max="'+total+'"></progress>'+
     '<small>'+j.done.length+' / '+total+' 步　·　'+stats.join('　')+'　·　尝试 '+j.attempts+' 次　·　报告生成 '+j.calls+' 次</small>'+
     '<ol class="kp-steps">'+j.done.map((s,i)=>'<li>✓ '+labels[s.kind]+' · '+html(s.title||s.source)+
       (s.id?(s.coverage?' · v'+s.version+' · '+html(s.coverage):'')+' '+button('file:'+i,'打开'):' · '+s.count+' 条候选')+'<small>'+html(s.folder)+'</small></li>').join('')+
     j.steps.map((s,i)=>'<li class="'+(!i?'kp-next':'')+'">'+html(s.source)+'<small>→ '+html(s.folder)+'</small></li>').join('')+
     (extra?'<li>核订并保存研究报告</li>':'')+'</ol>'
 }
 function connect(x,{call,active,refresh,locate}){
   let timer,serial=0
   const request=(op,data={})=>call(x,'Plan'+op,data)
   const here=node=>active()&&$('pop').open&&node===$('kpPanel')
   function show(title,body,act,submit='',save){
     modal('<div id="kpPanel" class="stack krx"><h2>'+html(title)+'</h2>'+body+'</div>',submit,save)
     const node=$('kpPanel')
     node.onclick=async e=>{
       const b=e.target.closest('[data-kp]')
       if(!b||b.disabled)return
       b.disabled=true
       try{await act(b.dataset.kp,node)}catch(err){if(here(node))alert(err.message)}
       finally{b.disabled=false}
     }
     return node
   }
   async function open(id=''){
     const n=++serial,old=$('content').firstElementChild
     const data=await request(id?'Read':'List',id?{id}:{})
     if(!active()||n!==serial||($('pop').open&&old!==$('content').firstElementChild))return
     if(id)return detail(data)
     show('研究任务','<small>可在底部 AI 会话中提出研究目标，或从这里直接编排公开来源。长期自动归档仍由持续关注规则管理。</small>'+
       '<div class="krx-actions">'+button('new','新建计划',true)+'</div>'+
       (data.bad?'<small>有 '+data.bad+' 条记录无法读取，原件已保留。</small>':'')+data.jobs.map(card).join(''),
       k=>k==='new'?edit({title:'',folder:x.destination||x.folder,body:'',steps:[],done:[],report:true}):open(k))
   }
   function fromMaterial(doc,verify){
     const title=doc.displayTitle||doc.versions[doc.version-1].title
     edit({title:Array.from(title).slice(0,100).join(''),folder:x.folder||doc.subject,
       body:doc.question||'核对《'+title+'》的主要判断、证据和反例。',steps:[],done:[],report:true},verify)
   }
   function edit(j,verify){
     const candidates=(j.candidates||[]).map((s,i)=>'<label class="kp-check"><input type="checkbox" data-hit="'+i+'"><span>'+
       html(s.title)+'<small>'+html(line(s))+'</small></span></label>').join('')
     const node=show(j.id?'调整未完成步骤':'新建研究计划',
       (verify?'<small>已带入标题、研究目标和当前目录。请自行填写公开检索步骤。保存后仍需核对才能执行。</small>':'')+
       field('kpTitle','任务与报告名称',j.title,0,'如 Agent 长期记忆','text',100)+
       field('kpGoal','研究目标',j.body,2,'需要回答什么问题？','text',600)+
       field('kpFolder','保存目录',j.folder,0,'人工智能 / Agent / 长期记忆','text',80)+
       (candidates?'<div class="krx-gap"><b>选择要收录的候选</b><small>所选来源会排在剩余步骤之前。可不选，直接跳过。</small>'+candidates+'</div>':'')+
       field('kpSteps','剩余步骤 · 每行一项，可增删或调序',j.steps.map(line).join('\n'),6,
         '记忆检索 | papers:agent memory retrieval\n记忆更新 | code:memory conflict\nweb:agent memory benchmark\nhttps://example.org/article','text',90000)+
       '<small>公开 HTTPS 链接，或以 papers:、code:、web: 开头的检索词。相对子目录后加空格 | 空格。删除该行即可跳过。最多 50 项，含已处理的资料。</small>'+
       '<label class="kp-check"><input id="kpReport" type="checkbox" '+(j.report?'checked':'')+'>最后核订研究报告</label>',
       null,'保存计划',async()=>{
         if(verify){
           await verify()
           if(!here(node))return
         }
         if(j.draft&&!confirm('调整计划将清除本任务已存的报告草稿，是否继续？'))throw Error('已保留原计划。')
         const chosen=[...node.querySelectorAll('[data-hit]:checked')].map(el=>j.candidates[el.dataset.hit])
         const job=await request('Save',{...ref(j),title:val('kpTitle'),folder:val('kpFolder'),body:val('kpGoal'),
           report:$('kpReport').checked,steps:[...chosen,...parse(val('kpSteps'))],confirm:true,resetDraft:!!j.draft})
         if(here(node))detail(job)
       })
     $('kpFolder').disabled=!!j.done.length
   }
   function detail(j){
     if(watched?.id===j.id&&j.rev>=watched.rev){watched=j;badge()}
     const running=j.phase==='running',ended=['complete','stopped'].includes(j.phase)
     const actions=running?button('Pause','暂停任务',true)+button('follow','跟随执行')+button('hide','后台执行'):ended?
       (j.done.some(s=>s.id)?button('continue','带到会话继续研究',true):'')+button('Forget','清除记录'):
       (j.phase==='review'?button('draft','核订报告',true):j.phase==='choose'?'':button('one','核对下一步')+
       button('all',j.phase==='failed'?'核对并重试':j.phase==='paused'?'核对并继续':'核对连续执行',true))+
       button('edit',j.phase==='choose'?'筛选候选与调整步骤':'调整或跳过步骤',j.phase==='choose')
     const node=show(j.title,'<small>'+html(j.folder)+'</small><span>'+html(j.body)+'</span>'+
       '<div class="krx-actions">'+actions+(!ended?button('Stop','结束任务'):'')+button('list','任务列表')+'</div>'+
       '<div class="stack krx-gap" id="kpProgress">'+steps(j)+'</div>',async(k,root)=>{
         if(k==='hide'||k==='follow'){
           $('pop').close()
           if(k==='follow')return follow(j)
           unfollow()
           return
         }
         if(k==='list')return open()
         if(k==='edit')return edit(j)
         if(k==='draft')return draft(j,root)
         if(k==='continue'){
           if(x.doc&&KnowledgeEditor.hasDraft(x.zone,x.doc.id))throw Error('请先保存当前文档草稿。')
           const scope=await request('Continue',ref(j))
           if(!here(root))return
           $('pop').close()
           await Knowledge.start({folder:scope.folder})
           if(!active()||x.folder!==scope.folder||x.doc)return
           Review.expandKnowledgeChat?.()
           return Board.insertReview('继续研究「'+j.title+'」。目标为'+j.body+'\n请先核对「'+scope.folder+'」及其子目录中的现有成果，指出证据缺口和下一步，暂不联网或写入。')
         }
         if(k.startsWith('file:')){
           const s=j.done[k.slice(5)]
           if(x.doc&&KnowledgeEditor.hasDraft(x.zone,x.doc.id))throw Error('请先保存当前文档草稿。')
           $('pop').close()
           return locate(s.id,s.folder)
         }
         if(k==='one'||k==='all'){
           const p=await request('Preview',{...ref(j),mode:k})
           if(here(root))scope(j,p)
           return
         }
         if(k!=='Pause'&&!confirm((k==='Stop'?'结束后无法恢复。':'清除任务进度及其草稿。')+'已保存的资料和报告都会保留，继续吗？'))return
         const result=await request(k,{...ref(j),runId:running?j.runId:undefined,confirm:true})
         if(k==='Forget'&&watched?.id===j.id){unfollow();watched=null;badge()}
         if(here(root))return k==='Forget'?open():detail(result)
       })
     if(running)monitor(j,next=>{
       if(!here(node))return
       j=next
       if(j.phase!=='running')return detail(j)
       $('kpProgress').innerHTML=steps(j)
     })
   }
   function scope(j,p){
     const search=p.ops.some(s=>s.kind==='search')
     const missing=p.ops.some(s=>s.hasBody===false)
     const preview=(s,i)=>'<li>'+labels[s.kind]+' · '+html(s.source)+
       (s.id?'<small>'+html(s.title)+' · v'+s.version+' · '+html(s.coverage)+'</small>'+
         (s.hasBody?'':button('source:'+i,'打开材料补全')):'')+
       '<small>→ '+html(s.folder)+'</small></li>'
     const node=show('核对本次授权','<strong>'+html(j.title)+'</strong><small>仅限下列 '+p.ops.length+' 步，最多新增 '+
       p.ops.filter(s=>s.kind==='collect').length+' 份原文。授权 '+p.seconds/60+' 分钟，暂停或中断即失效。</small>'+
       (missing?'<div class="krx-gap"><b>'+(p.blocked?'报告缺少正文，尚不能执行':'部分材料只有链接')+
         '</b><small>打开材料，从「更多操作」补全原文并核对新版，或用「整理」粘贴正文。回到研究任务重新核对。也可以删去对应步骤。</small>'+
         button('edit','调整或跳过步骤')+'</div>':'')+
       (p.create.length?'<div class="krx-gap">允许新建目录'+p.create.map(s=>'<small>'+html(s)+'</small>').join('')+'</div>':'')+
       '<ol class="kp-steps">'+p.ops.map(preview).join('')+'</ol>'+
       '<small>收录会访问公开原文及其附属资源，GitHub 项目默认下载仓库。仅新增、关联或复用，不删除、不改写、不调用报告模型。'+
       (search?'遇到公开检索即停，选定新来源后需重新授权。':'')+'</small>'+button('back','返回计划'),
       async k=>{
         if(k==='edit')return edit(j)
         if(k==='back')return detail(j)
         if(x.doc&&KnowledgeEditor.hasDraft(x.zone,x.doc.id))throw Error('请先保存当前文档草稿。')
         const s=p.ops[k.slice(7)]
         $('pop').close()
         await locate(s.id,s.originFolder)
       },p.blocked?'':p.mode==='one'?'确认执行此步':'授权执行以上步骤',async()=>{
         if(p.blocked)throw Error('请先补全正文或调整计划。')
         const result=await request('Run',{token:p.token,approve:true})
         if(here(node))detail(result)
         else if(active())monitor(result)
       })
   }
   function recovery(j,p){
     const old=p.text?'<label>已存草稿 · 只读，可复制<textarea rows="6" id="kpOriginal" readonly>'+html(p.text)+'</textarea></label>':''
     const body=p.reason?'<p>'+html(p.reason)+'</p><small>可返回计划打开材料。先处理待核版本或恢复原来的资料和目录，再核订报告。</small>':
       '<p>以下来源的版本或使用记录有变化。请核对新摘录，逐一检查原来的结论与引用标记。</p>'+
       p.changes.map(s=>'<details class="krx-gap" open><summary>['+s.index+'] '+html(s.title)+' · v'+s.oldVersion+(s.oldVersion===s.version?'（已切回）':' → v'+s.version)+
         ' · '+html(s.coverage)+'</summary><pre>'+s.parts.map(a=>html(a.marker+' '+a.text)).join('\n\n')+'</pre>'+
         '<label class="kp-check"><input type="checkbox" data-recheck="'+s.index+'">已核对来源 '+s.index+' 的结论和引用</label></details>').join('')+
       field('kpRevision','修订稿 · 确认后替换原草稿，仍需单独发布',p.suggested,9,'','text',36000)
     const node=show('重新核对报告依据',old+body+button('back','返回计划'),()=>detail(j),
       p.signature?'确认引用并保存修订稿':'',async()=>{
         const confirmed=[...node.querySelectorAll('[data-recheck]:checked')].map(el=>Number(el.dataset.recheck))
         const job=await request('Rebind',{...ref(j),signature:p.signature,confirmed,confirm:true,text:val('kpRevision')})
         if(here(node))detail(job)
       })
   }
   async function draft(j,root){
     let p
     try{p=await request('Draft',ref(j))}
     catch{
       if(!here(root))return
       const result=await request('Recovery',ref(j))
       if(here(root))recovery(j,result)
       return
     }
     if(!here(root))return
     const args=()=>({...ref(j),signature:p.signature})
     const node=show('核订研究报告','<strong>'+html(j.title)+' → '+html(j.folder)+'</strong>'+
       '<small>本地摘录仅供起草。请核对结论，保留每份来源的引用标记。</small><details><summary>'+p.sources.length+' 份依据</summary>'+
       p.sources.map((s,i)=>'<small>'+(i+1)+' · '+html(s.title)+' · v'+s.version+' · '+html(s.coverage)+'</small>').join('')+'</details>'+
       field('kpText','报告正文 · Markdown',p.text,12,'','text',36000)+
       '<div class="krx-actions">'+button('keep','保存草稿')+button('dsh','预览 DSH 输入')+button('codex','预览 Codex 输入')+'</div>'+
       '<div id="kpModel"></div>',async k=>{
         if(k==='keep'){
           const job=await request('Keep',{...args(),text:val('kpText'),confirm:true})
           if(here(node))detail(job)
           return
         }
         const cfg={...args(),backend:k}
         const m=await request('Model',cfg)
         if(!here(node))return
         const box=$('kpModel')
         box.innerHTML='<small>'+html(m.runtime?.error||m.runtime?.model||k)+' · 仅发送以下目标和证据，不含手写草稿。</small>'+
           '<pre>'+html((m.instructions||'')+'\n'+m.prompt)+'</pre>'+(m.ticket?'<button id="kpGenerate" type="button">确认生成候选稿</button>':'')
         if(!m.ticket)return
         $('kpGenerate').onclick=async e=>{
           const b=e.currentTarget,prior=$('kpText').value
           b.disabled=true
           try{
             const r=await request('Generate',{...cfg,ticket:m.ticket,confirm:true})
             if(!here(node))return
             j=r.job;p.signature=r.signature
             box.innerHTML='<small>'+html(r.warning||'引用标记齐全，仍需核对事实和出处。')+'</small>'+
               field('kpCandidate','候选稿 · 尚未保存',r.text,8,'','text',36000)+'<button type="button" id="kpAdopt">采用候选稿</button>'
             $('kpAdopt').onclick=()=>{
               if(($('kpText').value!==prior||prior!==p.text||j.draft)&&!confirm('用候选稿替换编辑框内容？已存草稿暂时不变。'))return
               $('kpText').value=$('kpCandidate').value;box.replaceChildren()
             }
           }catch(err){if(here(node))alert(err.message)}
         }
         box.scrollIntoView({block:'nearest'})
       },'核对并保存新报告',async()=>{
         const job=await request('Publish',{...args(),text:val('kpText'),confirm:true})
         if(!active())return
         if(watched?.id===job.id){watched=job;badge()}
         if(here(node))detail(job)
         await refresh(j.folder)
       })
   }
   let watched,followed,sequence=0
   function badge(){
     const el=$('kdPlans')
     if(!el)return
     const j=watched
     const label=j?.phase==='running'?'研究 '+j.done.length+'/'+(j.done.length+j.steps.length+Number(j.report)):
       j?.phase==='failed'?'研究 · 待重试':j?.phase==='review'?'研究 · 待核订':j?.phase==='choose'?'研究 · 待选':'研究任务'
     if(el.textContent!==label)el.textContent=label
     el.title=j?j.title+' · '+j.status:'研究任务'
   }
   function unfollow(){
     if(!followed)return
     const state=followed
     followed=null
     x.actions?.researchView?.('')
     const live=$('kpLive')
     live.hidden=true;live.replaceChildren()
     $('knPage').scrollTop=state.pos
     x.reading.sync()
   }
   async function paint(j){
     if(followed?.id!==j.id)return
     const paths=j.done.slice(followed.count).filter(s=>s.id).map(s=>s.folder)
     followed.count=j.done.length
     x.actions?.researchView?.(j.folder,paths)
     const live=$('kpLive')
     const actions=button('return','返回阅读')+button('detail',j.phase==='review'?'核订报告':'查看任务')+
       (j.phase==='running'?button('pause','暂停任务'):'')
     const count=j.done.length,total=count+j.steps.length+Number(j.report&&!j.done.some(s=>s.kind==='report'))
     live.innerHTML='<div class="kn-paper"><div class="kp-actions">'+actions+'</div><h2>'+html(j.title)+'</h2>'+
       '<p role="status">'+html(j.status)+'</p><progress max="'+total+'" value="'+count+'"></progress>'+
       '<small>'+count+' / '+total+' 步　·　'+html(j.steps[0]?.folder||j.folder)+'</small><section id="kpSample"></section></div>'
     live.onclick=async e=>{
       const k=e.target.closest('[data-kp]')?.dataset.kp
       if(!k)return
       if(k==='return')return unfollow()
       try{
         if(k==='pause')await request('Pause',{...ref(j),runId:j.runId})
         else{unfollow();await open(j.id)}
       }catch(err){toast(err.message)}
     }
     const sample=$('kpSample')
     if(!j.done.some(s=>s.id))return
     try{
       const r=await request('Focus',ref(j))
       if(sample.isConnected&&r.title)sample.innerHTML='<h3>最近保存 · '+html(r.title)+'</h3><small>'+
         html(r.folder)+'　·　'+html(r.coverage)+'　·　开头节选</small><p>'+html(r.body)+'</p>'
     }catch{if(sample.isConnected)sample.textContent='材料或进度有变化，请打开任务核对。'}
   }
   function follow(j){
     if(!$('kdPreview').hidden)throw Error('请先返回阅读，关闭当前核对预览。')
     followed={id:j.id,count:0,pos:$('knPage').scrollTop}
     $('kpLive').hidden=false
     x.reading.sync()
     return paint(j)
   }
   function monitor(initial,update=()=>{}){
     clearTimeout(timer)
     const n=++sequence
     if(followed)unfollow()
     let j=watched=initial
     badge()
     async function poll(){
       if(!active()||sequence!==n)return
       try{
         const next=await request('Read',{id:j.id})
         if(!active()||sequence!==n)return
         if(next.rev!==j.rev||next.phase!==j.phase){
           const changed=next.done.slice(j.done.length).filter(s=>s.id)
           j=watched=next
           badge();update(j);paint(j)
           if(changed.length)await refresh(j.folder,changed.map(s=>s.folder))
           if(active()&&j.phase!=='running')toast(j.title+' · '+j.status)
         }
       }catch(err){
         if(!active()||sequence!==n)return
         toast(err.message)
         if(err.message.includes('未找到研究任务')){unfollow();watched=null;badge();return}
       }
       if(active()&&sequence===n&&j.phase==='running')timer=setTimeout(poll,900)
     }
     timer=setTimeout(poll,450)
   }
   async function restore(){
     try{
       const data=await request('List')
       const current=data.jobs.find(j=>j.phase==='running')
       if(!active()||watched||!current)return
       const j=await request('Read',{id:current.id})
       if(active()&&!watched){monitor(j);await refresh(j.folder,j.done.map(s=>s.folder))}
     }catch(err){if(active())toast(err.message)}
   }
   return {open,fromMaterial,restore,badge,unfollow,following:()=>!!followed,close(){serial++;sequence++;clearTimeout(timer);if(followed)x.actions?.researchView?.('')}}
 }
 return {connect,parse,line,steps}
})()
