// A spoken command can prefill the existing editor. Saving stays in that editor.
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
 const choices=scene?'<button data-va="editDraft">打开草稿</button>':
   Object.keys(S.scenes).map(k=>'<button data-va="targetScene" data-target="'+html(k)+'">'+html(sc(k))+'</button>').join('')
 factCard(s,(scene?sc(scene):'选择场景')+' · '+kind,(s.zone?'练习区':desk.source?'保存到语音版，不写入正式工作台':'语音版本机库')+' · 未保存，未发送给模型',
    '<div class="va-review">'+html(value)+'</div><div class="va-actions">'+choices+'</div>')
 speak(scene?'准备在'+sc(scene)+'起草'+kind+'。请核对右侧文字，说「打开草稿」后可以编辑。':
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
   edit({scene:pending.scene,title:pending.value})
   dirty=true
 }
 return true
}
