// Voice can propose a task. Only the separate confirmation dialog can commit one.
async function reviewFormal(s,change){
 const ctx=desk
 if(!ctx?.current()||!ctx.source||s.zone||!s.ready||$('pop').open)return
 interrupt(true)
 const turn=s.turn
 phase('thinking')
 try{
   const plan=await requestFor(s,'voiceTaskPreview',{source:ctx.source,change},11000)
   if(!current(s,turn)||$('pop').open)return
   end('',true)
   const {ticket,title,text,before,state,scene}=plan
   const note=before?'仅将状态从「'+before+'」改为「'+state+'」。':'将新建一项「'+state+'」任务。'
   modal('<div class="kicker">正式工作台　/　'+html(sc(scene))+'</div><h2>'+html(title)+'</h2>'+
      '<p>'+html(note)+'关闭窗口可取消，本次确认两分钟内有效。</p>'+
      (text?'<pre class="va-body">'+html(text)+'</pre>':''),
      before?'确认更新进度':'确认创建任务',async()=>{
        if(!ctx.current()||practice||ctx.source!==sourceId)throw Error('资料区已变更，请重新核对。')
        const result=await api('voiceTaskSave',{source:ctx.source,ticket,request:requestID()},false)
        if(ctx.current())message('已保存到正式工作台 · '+sc(result.scene)+' · '+result.state+' · v'+result.rev)
      })
 }catch(error){
   if(current(s,turn))end(clip(error.message,150),true)
 }
}
function taskCommand(text){
 const match=text.match(/^(?:请你|请|帮我|给我|麻烦你|我想)*(?:(?:在|给|为)(.{1,12}?)(?:里面|里|中|下)?[，, ]*)?(?:新建|创建|添加|新增|建)(?:一?[个项条])?(.{0,10}?)任务(.*)$/)
 if(!match)return
 const name=(match[1]||match[2]).trim().replace(/(?:场景|工作台)的?$|的$/,'')
 const scene=sceneKey(name)
 const value=match[3].replace(/^[，,：: ]*(?:标题是|题目是|叫做|叫|名为|内容是)?[，,：: ]*/,'').trim()
 return {scene,value,kind:'任务'}
}
function preferenceCommand(text){
 const match=text.match(/^(?:请|帮我|给我|麻烦你)*(?:在(.{1,12}?)(?:场景)?(?:里|中)?[，, ]*)?(?:记住|记一下|记录|添加)(?:一下)?[，,：: ]*(?:(?:我的|个人)?(?:偏好|喜好)(?:是)?[，,：: ]*|(?=我(?:更?喜欢|希望|习惯|不喜欢|比较喜欢|想要)))(.*)$/)
 if(match)return {scene:sceneKey(match[1]),value:match[2].trim(),kind:'偏好'}
}
function showDraft(s,draft){
 s.route='本机草稿'
 s.waitWeather=false;s.continuous=null;s.confirmed=[]
 s.work=s.lookup=s.retry=s.proposal=s.weather=s.report=s.results=s.article=null
 s.draft=draft
 const preference=draft.kind==='偏好'
 if(!draft.value||draft.value.length>(preference?250:110)){
   factCard(s,preference?'请补充偏好内容':'请补充任务标题',draft.scene?sc(draft.scene):'稍后选择场景')
   draft.value=''
   speak(preference?'请说出两百五十字以内的偏好，例如，我喜欢简短的旁白。':'请说出一百一十字以内的任务标题，例如，录制海边旁白。')
   return
 }
 const {scene,value,kind}=draft
 const formal=scene&&desk.source&&!s.zone&&!preference
 const choices=scene?'<button data-va="editDraft">打开草稿</button>'+(formal?'<button data-va="formalDraft">保存到正式工作台</button>':''):
   Object.keys(S.scenes).map(k=>'<button data-va="targetScene" data-target="'+html(k)+'">'+html(sc(k))+'</button>').join('')
 factCard(s,(scene?sc(scene):'选择场景')+' · '+kind,(s.zone?'练习区':formal?'打开草稿存入语音版，写入正式库需单独确认':'语音版本机库')+' · 未保存',
    '<div class="va-review">'+html(value)+(draft.text?'<br>'+html(draft.text):'')+'</div><div class="va-actions">'+choices+'</div>')
 speak(scene?'准备在'+sc(scene)+'起草'+kind+'。核对后可点右侧按钮，或说出按钮上的文字。':
   '要在哪个场景起草？可以说出场景名称，或在右侧选择。')
}
function draftIntent(s,text){
 const pending=s.draft
 s.draft=null
 const clean=text.replace(/[。！？!?]+$/,'').trim()
 const command=taskCommand(clean)||preferenceCommand(clean)
 if(command){showDraft(s,command);return true}
 if(!pending)return false
 const scene=sceneKey(clean.replace(/^(?:换到|改到|改为|放到|放在|选择|在)/,''))
 if(scene){
   showDraft(s,{...pending,scene})
   return true
 }
 if(/^(?:取消草稿|不用|放弃|算了|不要|不保存)$/.test(clean)){
   s.route='已取消';speak('已取消草稿，没有保存。');return true
 }
 if(!/^(?:打开草稿|打开编辑器|确认起草)$/.test(clean)){
   if(pending.value)return false
   showDraft(s,{...pending,value:clean})
   return true
 }
 if(!pending.scene||!pending.value){showDraft(s,pending);return true}
 if(busy||practice!==s.zone||!desk.current()||!leave()||!leaveWorkspace()){
   speak('当前无法打开草稿，请回到工作台后重试。')
   return true
 }
 end('',true)
 if(pending.kind==='偏好'){
   memoryForm({scene:pending.scene,kind:'偏好',topic:clip(pending.value,32),rule:pending.value,
      evidence:'本人在共生对话中提出。'})
 }else{
   edit({scene:pending.scene,title:pending.value,text:pending.text||''})
   dirty=true
 }
 return true
}
