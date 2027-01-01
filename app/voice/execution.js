// Render the current turn without starting any tools or granting consent.
// Read counts are checkpoints from that request, never estimates from elapsed time.
const executionBusy=run=>run?.state==='weather'||run?.state==='reading'||run?.state==='research'
const cancelPlanPhrase=text=>/^(取消执行|取消计划|停止执行)$/.test(text.replace(/[^\p{L}\p{N}]/gu,''))
function stopExecution(s){
 const run=s.execution
 if(!run||run.state==='cancelled')return
 if(run.kind==='study')return stopStudy(s,run)
 if(run.kind==='ideas')return stopIdeas(s,run)
 const pending=run.state==='review'
 run.state='cancelled'
 run.reason=pending?'未开始查询。':run.plan.weather&&!run.checking?
   '已停止后续步骤。已发出的天气请求无法撤回。':'已停止核对，不再使用这次查询的结果。'
 s.route='计划已取消';s.line='已取消，未写入任务。'
 s.work=s.proposal=null
 factCard(s,s.route,run.reason)
}
async function readPlan(s,turn,run,data){
 const result=requestFor(s,'voicePlan',data,8500)
 if(!document.documentElement.hasAttribute('data-helix'))return result
 const request=s.request
 const valid=()=>current(s,turn)&&s.request===request&&s.execution===run
 let pending=false
 const timer=setInterval(async()=>{
   if(!valid()){clearInterval(timer);return}
   if(pending)return
   pending=true
   try{
     const {plan}=await api('voiceProgress',{request},s.zone)
     if(!valid()||!plan||plan.sceneCount!==run.plan.scenes.length)return
     const n=plan.scenesRead
     if(!Number.isInteger(n)||n<0||n>plan.sceneCount||n<=(run.scenesRead??-1))return
     run.scenesRead=n
     s.route=n===plan.sceneCount?'正在汇总结果':desk.source?'正在核对正式工作台':'正在核对'+sc(run.plan.scenes[n])
     paint()
   }catch{/* Only the original request can complete or fail a plan. */}
   finally{pending=false}
 },240)
 try{return await result}finally{clearInterval(timer)}
}

const executionLabels={review:'待确认',weather:'查询天气',reading:'执行中',research:'研究中',done:'已完成',failed:'未完成',cancelled:'已取消'}
function executionTitle(run){
 if(run.kind==='study')return '联合研究'
 if(run.kind==='ideas')return '阅读想法转选题'
 return run.checking?'核对跟进来源':run.plan.weather?'天气与工作安排':run.plan.mode==='priorities'?'今日优先级':'跨场景简报'
}
function executionActions(s,run){
 if(run.kind==='study')return studyActions(run)
 if(run.kind==='ideas')return ideaActions(run)
 const {plan,state,result}=run
 if(state==='review')return '<button data-va="stopPlan">取消</button><button data-va="runPlan" class="ff-primary">'+
   (plan.weather?'确认联网执行':'确认执行')+'</button>'
 if(executionBusy(run))return '<button data-va="stopPlan">取消执行</button>'
 if(state==='done')return '<button data-va="rerun">重新核对</button>'+
   (result.rows.length&&s.choice?'<button class="ff-primary" data-va="summarize">让 '+providerName(s.choice)+' 分析</button>':'')
 return '<button data-va="reviewPlan">重新查看计划</button>'
}
function executionSteps(run){
 const {plan,state,scenesRead:n,forecastReady}=run
 const reading=state==='reading',review=state==='review',linked=!!desk.source
 const done=n!=null
 const scenes=plan.scenes.map((id,i)=>{
   const checked=i<n,active=reading&&n!=null&&!linked&&i===n
   return '<li class="'+(checked?'is-done':active?'is-active':'')+'"><i aria-hidden="true">'+(checked?'✓':'')+
     '</i>'+html(sc(id))+(checked?'<span class="ff-sr">已核对</span>':active?'<span class="ff-sr">核对中</span>':'')+'</li>'
 }).join('')
 const row=(title,description,completed,current,extra='')=>
   '<li class="'+(completed?'is-done':current?'is-active':'')+'"><i aria-hidden="true">'+(completed?'✓':'')+
   '</i><div><b>'+html(title)+'</b><span>'+html(description)+'</span>'+extra+'</div></li>'
 const weather=plan.weather
 const sort=plan.mode==='priorities'
 const last=sort?'按复查日和状态排序':'汇总各场景进度'
 const count=plan.scenes.length
 const status=review?'共 '+count+' 个场景':n==null?'':n+' / '+count+' 个场景'
 const sceneStep=linked&&reading&&n!==count?'批量核对正式工作台':'读取工作进度'
 return '<ol class="ff-steps">'+
   (weather?row(run.checking?'核对缓存预报':'查询公开天气',weather.city+weather.day+weather.period,forecastReady,state==='weather'):'')+
   row('核对本机日期',done?'已核对':'用于判断复查时间',done,reading&&!done)+
   row(sceneStep,status,n===count,reading&&done&&n<count,'<ul class="ff-scenes">'+scenes+'</ul>')+
   row(last,sort?'最多列出三项优先任务':'每个场景选取一项',false,reading&&n===count)+'</ol>'
}
function executionResult(card){
 const rows=card.rows.map((row,i)=>
   '<li><em>'+String(i+1).padStart(2,'0')+'</em><div><span>'+html(row.label)+'<small>'+html(row.reason)+'</small></span>'+
   '<b>'+html(row.title)+'</b><p>'+html(row.detail)+'</p></div><button data-va="planDraft" data-index="'+i+
   '" aria-label="起草第'+(i+1)+'项跟进任务">跟进</button></li>').join('')
 return '<div class="ff-result"><h4>'+html(card.plan.mode==='priorities'?'优先处理':'场景进度')+
   '<span>共查到 '+card.total+' 项 · 列出 '+card.rows.length+' 项</span></h4>'+
   (rows?'<ol>'+rows+'</ol>':'<p class="ff-empty-plan">这些场景里暂无可列出的记录。</p>')+
   planLog(card)+'</div>'
}
function executionNote(run){
 if(run.kind==='study')return studyNote(run)
 if(run.kind==='ideas')return ideaNote(run)
 if(run.state==='done')return run.result.rows.length?'跟进前会复核记录，保存草稿需另行确认。':'重新核对可以查看最新进度。'
 if(run.state==='failed'||run.state==='cancelled')return '重新查看计划不会自动执行。'
 return run.plan.weather&&!run.checking?
   '仅向 Open-Meteo 发送城市中心坐标和预报参数。工作记录留在本机。':
   '只读核对，不修改任务。发送给模型前会另行确认。'
}
function executionBody(s,run){
 if(run.kind==='study')return studyBody(s,run)
 if(run.kind==='ideas')return ideaBody(s,run)
 const {state,plan,result,reason}=run
 const total=result?.steps.length??(plan.scenes.length+2+Number(!!plan.weather))
 const completed=result?total:(run.scenesRead==null?0:1+run.scenesRead)+Number(!!run.forecastReady)
 const progress=state==='review'?'计划 '+total+' 步':'已完成 '+completed+' / '+total+' 步'
 const source=planOrigin(s)+(run.fromModel?' · '+providerName(s.choice)+' 建议':'')
 const message=reason?'<div class="ff-problem" role="status">'+html(reason)+'</div>':''
 return '<div class="ff-track"><span>'+html(source)+'</span><span role="status">'+progress+'</span></div>'+
   '<div class="ff-meter" aria-hidden="true">'+Array.from({length:total},(_,i)=>
     '<i class="'+(i<completed?'is-done':i===completed&&executionBusy(run)?'is-active':'')+'"></i>').join('')+'</div>'+
   message+(result?executionResult(result):executionSteps(run))
}
function paintExecution(root,s,aside){
 const run=s?.execution,context=$('vaContext')
 const show=!!run&&!aside&&document.documentElement.hasAttribute('data-helix')
 root.toggleAttribute('data-execution',show&&!run.minimized)
 if(!show)return false
 const state=run.state,title=executionTitle(run)
 const label=executionLabels[state]
 const key=state+(run.minimized?'-mini':'')
 let panel=context.querySelector('.ff-exec')
 // Preserve scroll, keyboard focus and an expanded receipt across speech events.
 if(panel?.dataset.view!==key||panel.run!==run){
   panel=document.createElement('section')
   panel.className='ff-exec';panel.dataset.view=key;panel.dataset.state=state;panel.run=run
   panel.setAttribute('aria-label','任务执行')
   panel.innerHTML='<div class="ff-exec-head"><strong>'+html(title)+'</strong><span>'+label+'</span>'+
     '<button data-va="togglePlan">'+(run.minimized?'展开计划':'收起')+'</button></div>'+
     (run.minimized?'':'<div class="ff-exec-body" tabindex="0" aria-label="步骤和结果"></div>'+
       '<div class="ff-privacy">'+html(executionNote(run))+'</div>')+
     (run.minimized&&!executionBusy(run)?'':'<div class="ff-exec-actions">'+executionActions(s,run)+'</div>')
   context.replaceChildren(panel)
   context.scrollTop=0
   context.parentElement.scrollTop=0
 }
 const body=panel.querySelector('.ff-exec-body')
 const revision=String(run.kind==='study'?run.stages?.length:run.scenesRead)
 if(body&&body.dataset.read!==revision){
   body.dataset.read=revision
   const top=body.scrollTop
   body.innerHTML=executionBody(s,run)
   body.scrollTop=top
 }
 return true
}
