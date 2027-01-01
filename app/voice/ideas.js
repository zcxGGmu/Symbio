// Keep reading thoughts in the current view only. Voice history contains counts and actions.
function ideaQuery(text){
 const k=text.replace(/[^\p{L}\p{N}]/gu,'')
 return document.documentElement.hasAttribute('data-helix')&&
   /读书|阅读|看书/.test(k)&&/灵感|想法|批注|划线/.test(k)&&/视频|选题|试拍|短片/.test(k)
}
function offerIdeas(s){
 s.work=s.draft=s.lookup=s.retry=s.weather=s.report=s.article=s.results=s.proposal=s.continuous=null
 s.waitWeather=false;s.confirmed=[]
 s.execution={kind:'ideas',state:'review'}
 s.route='等待确认整理'
 factCard(s,'阅读想法转选题',planOrigin(s)+' · 仅本机核对')
 speak('可以把最近三条读书想法和已有的灵感、视频任务对照，看看哪些值得试拍。请先核对右侧范围。')
}
function stopIdeas(s,run){
 run.reason=run.state==='review'?'未读取读书想法。':'已停止核对，不再使用本轮结果。'
 run.state='cancelled'
 s.route='整理已取消';s.line='已取消，没有保存任务。'
 factCard(s,s.route,run.reason)
}
function ideaActions(run){
 if(run.state==='review')return '<button data-va="stopPlan">取消</button><button class="ff-primary" data-va="runIdeas">确认整理</button>'
 if(run.state==='reading')return '<button data-va="stopPlan">取消执行</button>'
 return '<button data-va="resetIdeas">重新核对范围</button>'
}
function ideaNote(run){
 return run.state==='done'?'本机规则初筛。起草前会复核来源，保存需另行确认。':
   '只读本次核对需要的资料。不会联网或发送给模型。'
}
function ideaSource(r){
 return ['《'+r.title+'》',r.edition,r.chapter.replace(/^c(\d+)$/,'第 $1 节')].filter(Boolean).join(' · ')
}
function ideaBody(s,run){
 const header='<div class="ff-track">'+html(planOrigin(s))+'<span>阅读 → 灵感 → 视频</span></div>'
 if(run.result){
   const rows=run.result.rows
   if(!rows.length)return header+'<p class="ff-problem">没有找到读书想法。可以在书籍阅读里给划线添加想法，或写一条 PDF 手记。</p>'
   return header+'<ol class="ff-ideas">'+rows.map((r,i)=>
     '<li><div><small>'+String(i+1).padStart(2,'0')+'　'+html(r.angle)+'</small><em>'+html(r.priority)+'</em></div>'+
     '<b>'+html(r.thought)+'</b><small>'+html(ideaSource(r))+'</small><p>'+html(r.reason)+'</p>'+
     r.matches.map(m=>'<small>相似标题 · '+html(sc(m.scene)+' · '+m.title)+'</small>').join('')+
     '<div class="ff-go"><button data-va="ideaDraft" data-index="'+i+'" data-target="inspiration">起草灵感</button>'+
     '<button data-va="ideaDraft" data-index="'+i+'" data-target="video">起草视频任务</button></div></li>').join('')+'</ol>'
 }
 if(run.state!=='review')return header+'<p class="ff-problem" role="status">'+html(run.reason||s.route)+'</p>'
 return header+'<ol class="ff-steps ff-idea-plan">'+[
   ['整理最近的读书想法','取最近保存的三条划线想法或 PDF 手记，每条最多 180 字。排除归档书籍。'],
   ['核对已有灵感与视频任务','只比对在办任务的标题，标出文字相似的记录供你核对。'],
   ['筛选视频选题','根据画面、对照和提问线索给出拍摄建议。由你选择要起草的内容和场景。']
 ].map(([title,detail])=>'<li><i></i><div><b>'+title+'</b><span>'+detail+'</span></div></li>').join('')+'</ol>'
}
async function compareIdeas(s,turn,prior,index,target){
 const run=s.execution={kind:'ideas',state:'reading'}
 s.route=prior?'重新核对选题来源':'对照读书想法、灵感和视频任务'
 paint()
 try{
   const data={confirmed:true}
   if(desk.source)data.source=desk.source
   if(prior)data.revision=prior.revision
   const result=await requestFor(s,'voiceIdeas',data,11000)
   if(!current(s,turn))return
   if(!!result.linked!==!!desk.source)throw Error('资料区已变化，请重新核对。')
   if(prior){
     const row=result.rows[index]
     if(!row||result.revision!==prior.revision)throw Error('没有匹配的想法，请重新整理。')
     const text=['读书想法 · '+ideaSource(row),row.thought,'',row.angle+' · '+row.reason,
       ...row.matches.map(m=>'相似标题 · '+sc(m.scene)+' · '+m.title)].join('\n')
     s.execution=null
     showDraft(s,{kind:'任务',scene:target,value:(target==='video'?'视频选题':'阅读灵感')+' · '+clip(row.thought,60),text})
     return
   }
   run.state='done';run.result=result
   const count=result.rows.length,ready=result.rows.filter(r=>r.priority==='可试拍').length
   s.route='已整理 '+count+' 条读书想法'
   factCard(s,'阅读想法转选题',s.route)
   speak(count?'找到'+count+'条想法，按画面和对照线索初筛，有'+ready+'条可以试拍。可选择一项起草。':'没有找到已保存的读书想法。')
 }catch(e){
   if(!current(s,turn))return
   run.state='failed';run.reason=clip(e.message,130)
   s.route='整理已停止';factCard(s,s.route,run.reason);speak(run.reason)
 }
}
async function ideaIntent(s,turn,text,prior){
 const k=text.replace(/[^\p{L}\p{N}]/gu,'')
 if(prior?.kind==='ideas'){
   if(cancelPlanPhrase(text)){
     if(prior.state==='done'){s.execution=null;speak('本轮整理已经结束，没有写入任务。')}
     else{stopExecution(s);speak('已取消，没有保存任务。')}
     return true
   }
   if(prior.state==='review'&&k==='确认整理'){
     await compareIdeas(s,turn)
     return true
   }
   const match=k.match(/^(?:把|给|为)?第([123一二三])项(?:起草|生成)(视频任务|灵感)(?:草稿)?$/)
   if(prior.result&&match){
     const i='一二三'.indexOf(match[1])
     await compareIdeas(s,turn,prior.result,i<0?Number(match[1])-1:i,match[2]==='灵感'?'inspiration':'video')
     return true
   }
 }
 if(ideaQuery(text)){offerIdeas(s);return true}
 if(k==='确认整理'&&document.documentElement.hasAttribute('data-helix')){
   speak('请先说明需要整理哪些读书想法，然后核对范围。')
   return true
 }
 return false
}
