// Research consent is distinct from ordinary conversation and task writes.
function studyAside(s){
 if(s?.study){
   const times=s.study.data.range==='week'?'近七天':'不限日期'
   return '<div class="va-over"><i></i> 研究范围</div><ol>'+
     '<li>Exa 只搜索「'+html(s.study.topic)+'」 · '+times+'</li>'+
     '<li>'+providerName(s.choice)+' 可收到右侧摘录、搜索标题、域名、日期与网页摘录</li>'+
     '<li>最多读两篇原文、分析三轮。保存任务时再确认</li></ol>'
 }
 if(s?.findings){
   return '<div class="va-over"><i></i> 待核实的三个问题</div><ol>'+
     s.findings.result.questions.map(q=>'<li>'+html(q)+'</li>').join('')+'</ol>'
 }
 return ''
}
// The desktop panel shares the original ticket, source references and draft commands.
function studyActions(run){
 if(run.state==='review')return '<button data-va="stopStudy">取消</button><button class="ff-primary" data-va="startStudy">确认联合研究</button>'
 if(run.state==='research')return '<button data-va="stopStudy">停止研究</button>'
 if(run.state==='done')return '<button class="ff-primary" data-va="studyDraft">起草研究任务</button>'
 return '<button data-va="reviewStudy">重新核对范围</button>'
}
function studyNote(run){
 if(run.state==='review')return '确认后联网检索并向模型发送上述资料。不会自动保存任务。'
 if(run.state==='research')return '可以随时停止。已经发出的资料无法撤回。'
 if(run.state==='done')return '结论由模型整理，请核对原文。保存任务需另行确认。'
 return '重新核对只更新本机预览，联网研究需再次确认。'
}
function studyBody(s,run){
 const {state,topic,stages=[],query,result}=run
 const period=query.range==='week'?'近七天':'不限日期'
 const header='<div class="ff-track">'+html(planOrigin(s)+' · '+modelName(s.choice))+'</div>'+
   '<h4>'+html(topic||'研究范围')+'</h4>'
 let content=''
 if(state==='review'){
   const entries=Object.entries(run.excerpts)
   const local=entries.map(([id,r])=>'<div class="va-hit"><b>'+html(id+' · '+r.title+' · v'+r.version)+
     '</b><span>'+html(r.excerpt)+'</span></div>').join('')
   content='<ol class="ff-steps">'+
     '<li><i></i><div><b>检索公开资料 · '+period+'</b><span>向 Exa 发送上方关键词及检索时段。</span></div></li>'+
     '<li><i></i><div><b>由 '+providerName(s.choice)+' 对照分析</b><span>模型可收到下方知识库摘录、搜索标题、域名、日期和网页摘录。最多读两篇原文，分析三轮。</span></div></li></ol>'+
     '<h5>知识库摘录 · '+entries.length+'</h5>'+(local||'<p>没有匹配的摘录。本次只参考公开原文。</p>')+run.more
 }else{
   const running=state==='research'
   const history='<ol class="ff-stages">'+stages.map((label,i)=>
     '<li'+(running&&i===stages.length-1?' class="is-active"':'')+'><em>'+String(i+1).padStart(2,'0')+
     '</em>'+html(label)+'</li>').join('')+'</ol>'
   if(result){
     content='<small>'+html(result.rounds+' 轮分析 · 已读 '+result.reads+' 篇公开原文 · '+result.checked)+'</small>'+
       '<p class="ff-conclusion">'+html(result.conclusion)+'</p><h5>待核实的问题</h5><ol class="ff-questions">'+
       result.questions.map(q=>'<li>'+html(q)+'</li>').join('')+'</ol>'+
       '<details open><summary>核对来源 · '+result.sources.length+'</summary>'+run.refs+'</details>'+
       '<details><summary>研究过程</summary>'+history+'</details>'
   }else{
     content='<div class="ff-problem" role="status">'+html(run.reason||s.route)+'</div>'+
       (stages.length?'<h5>研究过程</h5>'+history:'')
   }
 }
 return '<div class="ff-study">'+header+content+'</div>'
}
function studyQuery(raw){
 const text=raw.trim().replace(/^(?:共生[，, ]*|帮我|请你|请|麻烦你)*/,'').replace(/[。！!？?]+$/,'')
 const match=text.match(/^(?:联合研究|联合调研|对照研究|联网研究|综合调研)[：:，, ]*(.*)$/)
 const watch=/自选股?|关注的(?:投资)?标的|投资标的/.test(text)
 if(!match&&!(watch&&/搜索|联网|调研|研究|查一下最新/.test(text)&&/知识库|行业变化|核实|原文/.test(text)))return
 const topic=watch?'':match[1].replace(/^(?:近期|最近|最新|近一周)[，, ]*/,'').trim()
 return {topic,watch,range:watch||/最新|最近|近期|近一周/.test(text)?'week':'all'}
}
const cancelStudyPhrase=text=>cancelPlanPhrase(text)||/^(停止研究|取消研究)$/.test(text.replace(/[^\p{L}\p{N}]/gu,''))
function stopStudy(s,run){
 const pending=run.state==='review'
 run.state='cancelled'
 run.reason=pending?'未启动公开检索或模型分析。':'已停止后续研究。已经发出的资料无法撤回。'
 s.study=s.findings=null
 s.route='研究已取消';s.line='已停止研究，没有保存任务。'
 factCard(s,s.route,run.reason)
}
function studyFailure(s,error,query){
 s.route='研究已停止'
 if(query)s.execution={kind:'study',query,topic:query.topic}
 s.execution.state='failed';s.execution.reason=clip(error.message,150)
 factCard(s,s.route,clip(error.message,150))
 speak(clip(error.message,120)||'本轮没有取得可核实的研究结果。')
}
async function offerStudy(s,turn,query){
 s.work=s.draft=s.lookup=s.retry=s.weather=s.report=s.article=s.results=s.proposal=null
 s.continuous=null;s.confirmed=[];s.waitWeather=false
 if(!query.watch&&!query.topic){
   speak('请说联合研究加公开关键词，也可以说联合研究我的自选股。')
   return
 }
 s.route='核对研究资料'
 paint()
 try{
   const groups=await desk.models
   if(!current(s,turn))return
   if(!s.choice)throw Error('请先在左下角选择 DSH 或 Codex。')
   const choice=s.choice=resolveVoice(s.choice,groups)
   if(choice.error)throw Error(choice.error)
   const data={...choice,...query}
   if(desk.source)data.source=desk.source
   const info=await requestFor(s,'voiceStudyPreview',data,11000)
   if(!current(s,turn))return
   s.study={data,topic:info.topic,ticket:info.ticket,choices:info.choices}
   s.route='等待研究确认'
   const excerpts=Object.entries(info.excerpts).map(([id,r])=>id+' · '+r.title+' · v'+r.version+'\n'+r.excerpt).join('\n\n')
   const options=info.choices.map((name,i)=>name===info.topic?'':'<button data-va="studyPick" data-index="'+i+'">'+html(name)+'</button>').join('')
   const more=(options?'<details><summary>换一个自选标的</summary><div class="va-actions">'+options+'</div></details>':'')+
     '<details><summary>查看研究指令</summary>'+html(info.instructions)+'</details>'
   s.execution={kind:'study',state:'review',topic:info.topic,query:{...query,topic:info.topic},excerpts:info.excerpts,more}
   factCard(s,'联合研究 · '+info.topic,planOrigin(s)+' · '+modelName(choice),
     (excerpts?'<div class="va-review">'+html(excerpts)+'</div>':'<p>知识库未匹配。继续将只参考公开原文。</p>')+
     '<div class="va-actions"><button data-va="startStudy">确认联合研究</button><button data-va="stopStudy">取消</button></div>'+more)
   speak('准备研究'+info.topic+'。请核对公开关键词、要发送给'+providerName(choice)+'的摘录和研究范围。')
 }catch(e){if(current(s,turn))studyFailure(s,e,query)}
}
function studyReport(s,result,watch){
 s.route='联合研究 · 已完成'
 s.findings={result,watch}
 const refs=result.sources.map(r=>'<div class="va-hit"><b>'+html(r.ref+' · '+r.title)+'</b>'+
   (r.url?sourceLink(r)+' · 索引日期 '+html(r.date):'知识库 · v'+html(r.version))+
   '<span>'+html(r.excerpt||r.summary)+'</span></div>').join('')
 Object.assign(s.execution,{state:'done',stages:result.stages,result,refs})
 factCard(s,result.topic,result.rounds+' 轮分析 · 已读 '+result.reads+' 篇公开原文 · '+result.checked,
   '<div class="va-actions"><button data-va="studyDraft">起草研究任务</button></div>'+
   '<p>'+html(result.conclusion)+'</p>'+
   '<details open><summary>核对来源 · '+result.sources.length+'</summary>'+refs+'</details>')
 speak(result.conclusion+' 已列出三个待核实的问题。')
}
function draftStudy(s,{result:r,watch}){
 const sources=r.sources.map(v=>v.ref+' · '+v.title+' · '+(v.url?v.date+' '+v.url:'知识库 v'+v.version)).join('\n')
 const text=['联合研究 · '+r.topic+' · '+r.checked,r.conclusion,'待核实的问题',
      ...r.questions.map((q,i)=>(i+1)+'. '+q),'参考来源',sources].join('\n')
 showDraft(s,{kind:'任务',value:'研究核实 · '+r.topic,scene:watch?'invest':null,text})
}
async function runStudy(s,turn,{data,ticket,topic}){
 const run=s.execution={kind:'study',state:'research',topic,query:{topic,watch:data.watch,range:data.range},stages:[]}
 const render=(step,stages=[])=>{
   run.stages=stages
   s.route=step
   factCard(s,'联合研究',step,'<button data-va="stopStudy">停止研究</button>')
   paint()
 }
 deadline(s,315000)
 render('正在核对研究范围')
 const future=requestFor(s,'voiceStudyRun',{...data,ticket},300000)
 const request=s.request
 let pending=false
 const timer=setInterval(async()=>{
   if(!current(s,turn)||s.request!==request){clearInterval(timer);return}
   if(pending)return
   pending=true
   try{
     const v=await api('voiceProgress',{request},s.zone)
     if(v.step&&v.step!==s.route&&current(s,turn)&&s.request===request)render(v.step,v.stages||[v.step])
   }catch{}finally{pending=false}
 },650)
 try{
   const result=await future
   if(current(s,turn))studyReport(s,result,data.watch)
 }catch(e){if(current(s,turn))studyFailure(s,e)}
 finally{clearInterval(timer)}
}
async function studyIntent(s,turn,text){
 const prior=s.study,findings=s.findings
 s.study=s.findings=null
 const k=text.replace(/[。！!？?]+$/,'').trim()
 if(prior&&k==='确认联合研究'){
   await runStudy(s,turn,prior)
   return true
 }
 if(prior&&/^换自选第[1-5]项$/.test(k)){
   const topic=prior.choices[Number(k[4])-1]
   if(topic)await offerStudy(s,turn,{topic,watch:true,range:'week'})
   else speak('请选择列表里的标的。')
   return true
 }
 if(findings&&/^(?:帮我|请)?(?:起草|创建|新建|保存)(?:一个)?研究任务$/.test(k)){
   draftStudy(s,findings)
   return true
 }
 if(s.execution?.kind==='study'&&cancelStudyPhrase(text)){
   if(['review','research'].includes(s.execution.state))stopExecution(s)
   if(s.execution.state==='cancelled')speak('已停止研究，没有保存任务。')
   else{s.findings=findings;speak('这轮研究已经结束。')}
   return true
 }
 if(k==='停止研究'||k==='取消研究'){
   s.route='已取消';speak('已停止研究，没有保存任务。')
   return true
 }
 if(k==='确认联合研究'){
   speak('请重新核对研究范围。')
   return true
 }
 const query=studyQuery(text)
 if(!query)return false
 await offerStudy(s,turn,query)
 return true
}
