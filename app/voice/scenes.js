// Only the displayed rows can be proposed for a one-off model review.
const sceneNames={投资研究:'invest',投资:'invest',自选股:'invest',自选:'invest',书架:'read',在读:'read',读书:'read',
 阅读:'read',视频:'video',复盘:'review',灵感:'inspiration',副业:'radar',自媒体:'media',工作:'career'}
function sceneKey(name){
 return Object.hasOwn(sceneNames,name)?sceneNames[name]:Object.keys(S.scenes).find(k=>sc(k)===name)
}
function sceneQuery(raw){
 const text=raw.trim().replace(/[。？！!?]+$/,'').replace(/^(?:请|请你|帮我|给我|麻烦你|我想|我想要)*/,'')
 const source=text.match(/^(?:在|从|去|搜一下|查一下|搜索|查找|查询|搜|查)?(?:我的)?知识库(?:里|中)?(?:搜索一下|搜一下|查一下|找一下|查找|搜索|检索|查询|查查|找找|搜|查|找|关于|里的)?[：:，, ]*(.*)$/)
 if(source)return {scene:'knowledge',query:source[1].trim()}
 const k=text.replace(/\s/g,'').replace(/^(?:看看|查看|看一下|查一下|说说|汇报一下|打开|查查|查询|我的|我|最近|目前|现在|当前)*/,'')
 if(/^(?:在做什么|在忙什么|有什么任务|有哪些任务|任务列表|待办|待办事项|工作进度|任务进度|工作任务|任务)(?:呢|怎么样|有哪些)?$/.test(k))return {scene:'overview'}
 if(/^(?:个人偏好|偏好|有效偏好)(?:是什么|有哪些)?$/.test(k))return {scene:'preferences'}
 if(/^(?:读到哪[里儿]?了?|在读什么书?|书读到哪[里儿]?了?|看书进度|书架上有什么书)$/.test(k))return {scene:'read'}
 const name=k.replace(/(?:的)?(?:项目|工作)?(?:进展如何|进度如何|进度怎么样|进度|进展|进展怎么样|任务|做得怎么样|做到哪[里儿]?了?|读到哪[里儿]?了?|有哪些任务|怎么样了)(?:呢|了)?$/,'')
 const scene=sceneKey(name)
 if(scene&&(name!==k||/^(?:自选股?|书架|在读|投资研究)$/.test(k)))return {scene}
 return null
}
function openScene(scene){
 end('',true)
 if(scene==='preferences')doAction('global','rules')
 else doAction('workspace',scene==='knowledge'?'review':scene)
}
async function readScene(s,turn,params){
 s.route='本机查询';s.continuous=null;s.confirmed=[];s.work=null
 s.waitWeather=false;s.weather=s.report=s.lookup=s.retry=s.article=s.results=null
 paint()
 try{
   const card=await requestFor(s,'voiceWorkspace',desk.source?{...params,source:desk.source}:params,8000)
   if(!!card.linked!==!!desk.source)throw Error('资料区已变化，请重新查询。')
   if(!current(s,turn))return
   s.work=card
   s.route=(card.linked?'正式工作台 · ':'本机 · ')+card.label
   const rows=card.rows.map((r,i)=>'<div class="va-hit"><b>'+html(r.title)+'</b><span>'+html(r.detail)+'</span>'+
     (card.linked&&['待处理','进行中'].includes(r.state)?'<button data-va="advance" data-index="'+i+'">'+(r.state==='待处理'?'开始任务':'提交待验收')+'</button>':'')+'</div>').join('')
   const summary=card.total?'共 '+card.total+' 项'+(card.total>card.rows.length?'，显示前 '+card.rows.length+' 项':''):'没有匹配的记录'
   const actions=(card.scene==='invest'&&s.choice?'<button data-va="studyWatch">联合研究自选股</button>':'')+
     (card.rows.length&&s.choice?'<button data-va="summarize">让 '+providerName(s.choice)+' 梳理</button>':'')+
     (card.linked||card.scene==='overview'?'':'<button data-va="openScene">'+(card.scene==='knowledge'?'打开个人复盘':card.scene==='preferences'?'打开记忆':'打开场景')+'</button>')
   factCard(s,card.label+(card.query?' · '+card.query:''),summary+' · '+(card.linked?'正式工作台':s.zone?'练习区':'语音版本机库')+'，未发送给模型',rows+'<div class="va-actions">'+actions+'</div>')
   const first=card.rows[0]
   speak(card.label+'，'+summary+'。'+(first?first.title+'，'+first.detail+'。'+(s.choice?'可在右侧预览要发给模型的摘要。':''):''))
 }catch(e){
   if(!current(s,turn))return
   s.route='未读取';factCard(s,'本地查询',clip(e.message,120))
   speak('未能核对本地记录，请检查右侧提示。')
 }
}
async function sceneIntent(s,turn,text){
 const work=s.work
 s.work=null
 if(work&&/^(?:帮我|请)?(?:梳理进度|梳理一下|下一步做什么|接下来做什么|总结一下)[。？！!?]?$/.test(text)){
   if(!work.rows.length||!s.choice)speak('需要先查到记录，并在左下角选好工作台模型。')
   else{
     const question=work.forecast?'请结合这份预报和工作进度，给出可行的安排和备选方案。':
       work.plan?'请结合各场景记录，说明优先顺序的理由和每项可执行的下一步。':'请简述当前进度，并建议一个可核对的下一步。'
     await previewModel(s,turn,question,[],null,work)
   }
   return true
 }
 const query=sceneQuery(text)
 if(!query)return false
 await readScene(s,turn,query)
 return true
}
