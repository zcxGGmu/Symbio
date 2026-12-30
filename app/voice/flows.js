// Local requests and proposals from either model use the same explicit plan.
function planQuery(text){
 const k=text.replace(/[^\p{L}\p{N}]/gu,'')
 if(/https?:|天气|联网|新闻|知识库/.test(text))return
 const names={...sceneNames,在读的书:'read',读的书:'read',看书:'read',求职:'career',电影:'film',工作相关:'career'}
 delete names.工作
 for(const key of Object.keys(S.scenes))names[sc(key)]=key
 const scenes=[...new Set(Object.keys(names).filter(n=>k.includes(n)).sort((a,b)=>k.indexOf(a)-k.indexOf(b)).map(n=>names[n]))]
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
 s.proposal={plan}
 s.route='等待执行确认'
 const last=plan.mode==='priorities'?'按复查日和任务状态选出最多三项':'每个场景选取一项进度'
 factCard(s,fromModel?providerName(s.choice)+' 建议的计划':'本机工作计划',planOrigin(s)+' · 本次不发送资料',
   '<div class="va-actions"><button data-va="runPlan">确认执行</button><button data-va="stopPlan">取消</button></div>'+
   '<ol class="va-plan"><li>核对今天的日期</li><li>查询 '+plan.scenes.length+' 个场景<span>'+html(plan.scenes.map(sc).join('、'))+'</span></li><li>'+last+'</li></ol>')
 // Keep the approval phrase out of playback so the native echo guard accepts it.
 speak('准备查询'+plan.scenes.length+'个场景，'+last+'。请核对右侧计划，点击或说出按钮上的文字。')
}
function planRows(card){
 return '<div class="va-priorities">'+card.rows.map((r,i)=>
   '<div title="'+html(r.title+' · '+r.detail)+'"><b>'+(i+1)+' · '+html(r.title)+'</b>'+
   '<span>'+html(r.label+' · '+r.reason)+'</span><button data-va="planDraft" title="起草跟进任务" data-index="'+i+'">跟进</button></div>').join('')+'</div>'
}
function planLog(card){
 return '<details><summary>执行记录 · '+card.steps.length+' 步</summary>'+
   card.steps.map(r=>'<div class="va-day"><span>'+html(r.label)+'</span><b>'+html(r.result)+'</b></div>').join('')+card.rows.map(r=>'<p>'+html(r.title+' · '+r.detail)+'</p>').join('')+'</details>'
}
async function runPlan(s,turn,plan,prior=null,index=-1){
 s.route=prior?'核对任务来源':'正在核对工作进度'
 factCard(s,s.route,plan.scenes.map(sc).join('、'),'<button data-va="stopPlan">取消执行</button>')
 paint()
 try{
   const data=desk.source?{source:desk.source,plan}:{plan}
   const card=await requestFor(s,'voicePlan',data,8500)
   if(!current(s,turn))return
   if(!!card.linked!==!!desk.source)throw Error('资料区发生变化，请重新核对。')
   if(prior){
     if(prior.revision!==card.revision)throw Error('工作进度已变化，请重新执行计划。')
     const row=card.rows[index]
     if(!row)throw Error('请从当前结果中选择需要跟进的项目。')
     showDraft(s,{scene:row.scene,kind:'任务',value:'跟进 '+row.title})
     return
   }
   s.route='已完成 '+card.steps.length+' 步'
   s.work=card
   const review=card.rows.length&&s.choice?'<button data-va="summarize">让 '+providerName(s.choice)+' 分析</button>':''
   factCard(s,card.label,planOrigin(s)+' · 共查到 '+card.total+' 项',
      '<div class="va-actions">'+review+'<button data-va="rerun">重新核对</button></div>'+planRows(card)+planLog(card))
   const picked=card.rows.slice(0,3).map((r,i)=>'第'+(i+1)+'项，'+clip(r.title,19)+'，'+r.reason+'。').join('')
   speak('核对了'+plan.scenes.length+'个场景。'+(picked||'目前没有可列出的记录。'))
 }catch(e){
   if(!current(s,turn))return
   s.work=null;s.route='计划已停止'
   factCard(s,'未能核对计划',clip(e.message,130))
   speak('计划已停止。'+clip(e.message,90))
 }
}
async function planIntent(s,turn,text,proposal){
 const k=text.replace(/[^\p{L}\p{N}]/gu,'')
 if(proposal?.plan&&/^(确认执行|执行计划|开始执行|确认查询)$/.test(k)){
   await runPlan(s,turn,proposal.plan)
   return true
 }
 if(/^(取消执行|取消计划|停止执行)$/.test(k)){
   s.work=null;s.route='计划已取消';speak('已取消，没有保存或发送资料。')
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
     await runPlan(s,turn,work.plan)
     return true
   }
 }
 const plan=planQuery(text)
 if(!plan)return false
 offerPlan(s,plan)
 return true
}
