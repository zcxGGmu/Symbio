// Local requests and proposals from either model use the same explicit plan.
function planQuery(text){
 const k=text.replace(/[^\p{L}\p{N}]/gu,'')
 if(/https?:|新闻|知识库/.test(text))return
 const withWeather=/天气|气温|降雨|下雨|刮风|预报/.test(k)
 if(!withWeather&&/联网/.test(k))return
 const names={...sceneNames,在读的书:'read',读的书:'read',看书:'read',求职:'career',电影:'film',工作相关:'career'}
 delete names.工作
 for(const key of Object.keys(S.scenes))names[sc(key)]=key
 const scenes=[...new Set(Object.keys(names).filter(n=>k.includes(n)).sort((a,b)=>k.indexOf(a)-k.indexOf(b)).map(n=>names[n]))]
 if(withWeather){
   if(!scenes.length&&/外拍|拍视频|视频拍摄/.test(k))scenes.push('video')
   if(!scenes.length||!/结合|安排|计划|进度|任务|联查/.test(k))return
   const weather=weatherIntent({},k)
   if(!weather?.city)return
   return {scenes,mode:'priorities',weather}
 }
 const sort=/优先级|先做|先完成|优先做|优先完成|最值得|先处理|排个序|排一下|安排一下|工作安排|今天做什么|今天该做什么/.test(k)
 const all=/跨场景|所有场景|各个场景|全部场景|各场景|九个场景|今日简报|工作简报|今天的安排/.test(k)
 if(!all&&!sort&&!(scenes.length>=2&&/进度|进展|任务|汇总|梳理|看看|检查|总结|安排|简报|待办/.test(k)))return
 if(!all&&!scenes.length&&!/今天|今日|工作|任务|待办|优先级/.test(k))return
 return {scenes:!scenes.length||/所有场景|全部场景|各场景|九个场景/.test(k)?Object.keys(S.scenes):scenes,mode:sort?'priorities':'brief'}
}
function planOrigin(s){
 return desk.source?'正式工作台 · 只读':s.zone?'练习区':'语音版本机库'
}
function offerPlan(s,plan,fromModel=false){
 s.work=s.lookup=s.retry=s.weather=s.report=s.results=s.article=null
 s.confirmed=[];s.continuous=null;s.waitWeather=false
 s.proposal={plan,fromModel}
 s.execution={plan,state:'review',fromModel}
 s.route='等待执行确认'
 const last=plan.mode==='priorities'?'按复查日和任务状态选出最多三项':'每个场景选取一项进度'
 const q=plan.weather
 const place=q?html(q.city+q.day+q.period):''
 const step=q?'<li>联网查 '+place+'天气</li>':''
 factCard(s,fromModel?providerName(s.choice)+' 建议的计划':q?'天气与工作计划':'本机工作计划',
   planOrigin(s)+(q?' · 仅向 Open-Meteo 发送城市中心坐标和预报参数':' · 本次不发送资料'),
   '<div class="va-actions"><button data-va="runPlan">'+(q?'确认联网执行':'确认执行')+'</button><button data-va="stopPlan">取消</button></div>'+
   '<ol class="va-plan"><li>核对今天的日期</li>'+step+'<li>查询 '+plan.scenes.length+' 个场景<span>'+html(plan.scenes.map(sc).join('、'))+'</span></li><li>'+last+'</li></ol>')
 // Keep the approval phrase out of playback so the native echo guard accepts it.
 speak((q?'要联网查'+place+'天气，再核对':'准备查询')+plan.scenes.length+'个场景，'+last+'。请核对右侧计划，点击或说出按钮上的文字。')
}
function planRows(card){
 return '<div class="va-priorities">'+card.rows.map((r,i)=>
   '<div title="'+html(r.title+' · '+r.detail)+'"><b>'+(i+1)+' · '+html(r.title)+'</b>'+
   '<span>'+html(r.label+' · '+r.reason)+'</span><button data-va="planDraft" title="起草跟进任务" data-index="'+i+'">跟进</button></div>').join('')+'</div>'
}
function planLog(card){
 const w=card.forecast
 const forecast=w?'<p>'+html(w.city+w.day+w.period+' · '+card.steps[1].result)+' · <a href="'+html(w.url)+'" rel="noreferrer">预报 ↗</a></p>':''
 return forecast+'<details><summary>执行记录 · '+card.steps.length+' 步</summary>'+
   (w?'<p>'+html(w.checked+' 查询 · '+w.text)+'</p>':'')+
   card.steps.map(r=>'<div class="va-day"><span>'+html(r.label)+'</span><b>'+html(r.result)+'</b></div>').join('')+card.rows.map(r=>'<p>'+html(r.title+' · '+r.detail)+'</p>').join('')+'</details>'
}
async function runPlan(s,turn,plan,prior=null,index=-1){
 const run=s.execution={plan,state:plan.weather&&!prior?'weather':'reading',checking:!!prior,
   forecastReady:!!prior?.forecastId,scenesRead:null}
 s.route=prior?'核对任务来源':'正在核对工作进度'
 factCard(s,s.route,plan.scenes.map(sc).join('、'),'<button data-va="stopPlan">取消执行</button>')
 paint()
 try{
   const data=desk.source?{source:desk.source,plan}:{plan}
   if(plan.weather){
     if(prior)data.forecastId=prior.forecastId
     else{
       s.route='正在查询天气';paint()
       const report=await requestFor(s,'voiceWeather',plan.weather,12500)
       if(!current(s,turn))return
       data.forecastId=report.forecastId
       run.forecastReady=true;run.state='reading'
       s.route='已取得预报，正在核对进度';paint()
     }
   }
   const card=await readPlan(s,turn,run,data)
   if(!current(s,turn))return
   if(!!card.linked!==!!desk.source)throw Error('资料区发生变化，请重新核对。')
   if(prior){
     if(prior.revision!==card.revision)throw Error('工作进度已变化，请重新执行计划。')
     const row=card.rows[index]
     if(!row)throw Error('请从当前结果中选择需要跟进的项目。')
     s.execution=null
     showDraft(s,{scene:row.scene,kind:'任务',value:'跟进 '+row.title})
     return
   }
   s.route='已完成 '+card.steps.length+' 步'
   s.work=card
   run.state='done';run.result=card
   const review=card.rows.length&&s.choice?'<button data-va="summarize">让 '+providerName(s.choice)+' 分析</button>':''
   factCard(s,card.label,planOrigin(s)+' · 共查到 '+card.total+' 项',
      '<div class="va-actions">'+review+'<button data-va="rerun">重新核对</button></div>'+planRows(card)+planLog(card))
   const picked=card.rows.slice(0,3).map((r,i)=>'第'+(i+1)+'项，'+clip(r.title,19)+'，'+r.reason+'。').join('')
   const weather=card.forecast
   const note=weather?weather.city+weather.day+weather.period+'，'+card.steps[1].result+'。':''
   speak(note+'核对了'+plan.scenes.length+'个场景。'+(picked||'目前没有可列出的记录。'))
 }catch(e){
   if(!current(s,turn))return
   s.work=null;s.route='计划已停止'
   run.state='failed';run.reason=clip(e.message,130)
   factCard(s,'未能核对计划',clip(e.message,130))
   speak('计划已停止。'+clip(e.message,90))
 }
}
async function planIntent(s,turn,text,proposal){
 const k=text.replace(/[^\p{L}\p{N}]/gu,'')
 if(proposal?.plan&&/^(确认联网执行|确认执行|执行计划|开始执行|确认查询)$/.test(k)){
   if(proposal.plan.weather&&k!=='确认联网执行')offerPlan(s,proposal.plan,proposal.fromModel)
   else await runPlan(s,turn,proposal.plan)
   return true
 }
 if(cancelPlanPhrase(text)){
   if(s.execution?.state==='done'){
     s.execution=null;s.work=null;s.route='核对已结束'
     speak('这次核对已经结束，没有写入任务。')
     return true
   }
   s.work=null
   if(s.execution)stopExecution(s)
   s.route='计划已取消';speak('已取消，未写入任务。')
   return true
 }
 const work=s.work
 if(work?.plan){
   const draft=k.match(/^(?:把|为|给)?第([一二三四五六七八九1-9])项(?:起草|新建|创建|生成)?(?:跟进)?任务$/)
   if(draft){
     s.work=null
     const i='一二三四五六七八九'.indexOf(draft[1])
     await runPlan(s,turn,work.plan,work,i<0?Number(draft[1])-1:i)
     return true
   }
   if(/^(重新核对|再查一次|重新执行)$/.test(k)){
     s.work=null
     if(work.plan.weather)offerPlan(s,work.plan)
     else await runPlan(s,turn,work.plan)
     return true
   }
 }
 const plan=planQuery(text)
 if(!plan)return false
 offerPlan(s,plan)
 return true
}
