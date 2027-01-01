// The home robot is a separate scene in the shared preferences. Local speech
// synthesis does not dictate which backend receives an approved question.
const voiceChoices=new Map()
const offlineKey=zone=>'symbio.voice.offline.'+(zone?'practice':'main')
const offlineModel={backend:'local',model:'Qwen3',effort:'offline'}
const providerName=choice=>choice?(choice.backend==='codex'?'Codex':'DSH'):'本机'
function modelName(choice){
 return providerName(choice)+(choice?(choice.model?' · '+choice.model:''):' · Qwen3')
}
function preferred(zone){
 // A fresh installation has a bundled model and needs no provider account.
 try{
   const saved=localStorage.getItem(offlineKey(zone))
   if(saved==='1'||(installedVoice&&saved===null))return null
 }catch{if(installedVoice)return null}
 return AiPanel.preference('voice',zone)
}
function resolveVoice(pref,groups){
 if(!pref)return null
 const group=groups.find(g=>g.id===pref.backend)
 const model=group?.models.find(m=>m.id===(pref.model||group.model))||(!pref.model&&group?.models[0])
 if(!model)return {...pref,error:group?.error||'所选模型不可用，请点击左下角重新选择。'}
 const effort=model.efforts.includes(pref.effort)?pref.effort:model.effort
 return {backend:group.id,model:model.id,effort,revision:group.revision}
}
function loadVoiceModels(ctx){
 const pref=preferred(ctx.zone)
 voiceChoices.set(ctx.zone,pref)
 ctx.models=api('voiceModels',{},ctx.zone).then(v=>v.groups).catch(()=>[]).then(groups=>{
   if(ctx.current()&&voiceChoices.get(ctx.zone)===pref){
     voiceChoices.set(ctx.zone,resolveVoice(pref,groups))
     paint()
   }
   return groups
 })
}
function sceneChoices(groups,zone){
 const models=[]
 for(const scene of Object.keys(S.scenes)){
   const pref=AiPanel.preference(scene,zone)
   if(!pref.model)continue
   const source=resolveVoice(pref,groups)
   if(source.error)continue
   const group=groups.find(g=>g.id===source.backend)
   const row=group.models.find(m=>m.id===source.model)
   models.push({...row,id:sc(scene)+' · '+modelName(source),effort:source.effort,source})
 }
 return models
}
async function chooseVoiceModel(){
 const ctx=desk,anchor=$('vaModel')
 if(!ctx||permission||!anchor||session&&!session.ready)return
 if(ChatPicker.isOpen()){ChatPicker.close(true);return}
 const {groups}=await api('voiceModels',{},ctx.zone).catch(()=>({groups:[]}))
 if(!ctx.current()||!anchor.isConnected||permission||session&&!session.ready)return
 const copies=sceneChoices(groups,ctx.zone)
 const menu=[...groups,{id:'local',name:'本机',models:[{id:'Qwen3',efforts:['offline'],effort:'offline'}]}]
 if(copies.length)menu.push({id:'scene',name:'场景',models:copies})
 if(!groups.length)message('暂时无法读取模型目录，请重试。仍可手动选择本机问答。')
 const active=voiceChoices.get(ctx.zone)
 ChatPicker.open(anchor,menu,active||offlineModel,pick=>{
   if(!ctx.current()||permission)return false
   if(pick.backend==='scene'){
     const copy=copies.find(m=>m.id===pick.model)
     if(!copy)return false
     pick={...copy.source,effort:pick.effort}
   }
   const choice=pick.backend==='local'?null:resolveVoice(pick,groups)
   if(choice&&(choice.error||!AiPanel.select('voice',ctx.zone,choice.backend,choice)))return false
   try{localStorage.setItem(offlineKey(ctx.zone),choice?'0':'1')}catch{}
   voiceChoices.set(ctx.zone,choice)
   const note='普通问答使用'+modelName(choice)+'。'
   if(session){
     const s=session
     if(s.ready)interrupt()
     s.execution=s.study=s.findings=s.draft=s.proposal=s.work=s.lookup=s.retry=null;s.continuous=null;s.choice=choice;s.confirmed=[];s.history=[];s.preview=null;s.card='';s.stream=''
     s.route='已切换模型';s.line=note;s.waitWeather=false;s.fallback=false;s.soundError=false
     if(s.report)showForecast(s,s.report)
     paint()
   }else message(note)
   ctx.activity()
 })
}
function modelText(raw){
 const text=String(raw||'').replace(/<think>[\s\S]*?(?:<\/think>|$)/gi,'').replace(/<[^>]*>/g,'').replace(/[*#_`~]/g,'')
 return /已(经)?(提[交炼]|保存|删除|执行|提醒|设置|写入|发送|完成|安排|修改|创建|记录|记住|添加)/.test(text)?
  '我只能提供建议。实际保存需要你在工作台确认。':text
}
function revokeContinuous(){
 const s=session
 if(!s?.continuous)return
 interrupt()
 s.waitWeather=false;s.lookup=s.retry=s.proposal=null
 s.continuous=null;s.preview=null;s.confirmed=[];s.card='';s.route='逐条确认'
 s.line='已停止连续发送。下一次问答会先给你预览。'
 paint()
}
async function previewModel(s,turn,question,history=s.confirmed,report=null,work=null){
 const groups=await desk.models
 if(!current(s,turn))return
 if(!s.choice.model||s.choice.error)s.choice=resolveVoice(s.choice,groups)
 if(s.choice.error){
   s.continuous=null;s.route='模型不可用'
   factCard(s,providerName(s.choice)+' 未发送',s.choice.error)
   speak('当前模型不可用，请在左下角选择其他模型。')
   return
 }
 const data={...s.choice,question,history:history.slice(-2)}
 if(work?.linked)data.source=desk.source
 if(work)data.material=work.plan?{plan:work.plan,revision:work.revision}:{scene:work.scene,query:work.query,revision:work.revision}
 if(work?.forecastId)data.forecastId=work.forecastId
 if(report)data.forecastId=report.forecastId
 s.route='核对模型'
 paint()
 try{
   const view=await requestFor(s,'voicePreview',data,8000)
   if(!current(s,turn))return
   if(!view.ticket)throw Error(view.runtime?.error||'请先配置工作台模型。')
   const scope=report||work?null:view.voiceScope
   const preview={data,ticket:view.ticket,report,work,scope}
   if(!report&&!work&&s.continuous){
     if(scope&&s.continuous===scope)return sendModel(s,turn,preview)
     s.continuous=null
     if(data.history.length)return previewModel(s,turn,question,[])
   }
   s.preview=preview
   s.route='等待发送确认'
   const r=view.runtime
   factCard(s,modelName(s.choice),[r.provider,r.host,r.reasoningEffort].filter(Boolean).join(' · '),
     '<div class="va-review">'+html(view.prompt)+'</div><div class="va-actions"><button data-va="approve">确认发送</button>'+
     (data.history.length?'<button data-va="omit">仅本题</button>':'')+'</div>'+
     (scope?'<div class="va-consent"><button data-va="continuous">本轮连续发送</button><p>本次对话内，普通提问和最近两轮问答将直接发给此模型。随时可停，查资料另行确认。</p></div>':'')+
     '<details><summary>查看系统指令</summary>'+html(view.instructions)+'</details>')
   speak('要发给'+providerName(s.choice)+'吗？请核对右侧文字，点击按钮或说出按钮上的文字。')
 }catch(e){
   if(!current(s,turn))return
   s.continuous=null;s.route='模型不可用'
   factCard(s,'未发送',clip(e.message,120))
   speak(work?clip(e.message,110):report?'未能解读这份预报。'+clip(e.message,90):'没有取得可用的模型预览，请在左下角检查模型设置。')
 }
}
function offerTool(s,proposal){
 const {tool,city,day,period,query,range,scene,label}=proposal
 s.confirmed=[];s.stream=''
 if(tool==='plan')return offerPlan(s,proposal.plan,true)
 if(tool==='clock')return clockAnswer(s,'现在几点')
 // Never reuse earlier weather consent for a model-chosen target.
 if(tool==='weather')return offerWeather(s,{city,day,period},true)
 if(tool==='search')return offerSearch(s,query,range)
 if(tool!=='workspace')throw Error('这项查询暂不支持。')
 s.proposal={scene,query}
 s.route='等待本机查询确认'
 factCard(s,providerName(s.choice)+' 建议查看'+label,'只查当前资料区。结果不会自动发给模型。',
   (query?'<div class="va-review">'+html(query)+'</div>':'')+'<button data-va="checkScene">确认查看</button>')
 speak('需要在本机查看'+label+'吗？请核对右侧的查询内容。')
}
async function sendModel(s,turn,preview){
 const {data,ticket}=preview
 s.route='正在生成回答'
 deadline(s,100000)
 factCard(s,modelName(s.choice),'正在处理已确认的文字，可随时打断。')
 paint()
 const result=requestFor(s,'voiceSend',{...data,ticket},90000)
 const request=s.request
 let pending=false
 const timer=setInterval(async()=>{
   if(pending||!current(s,turn)||s.request!==request)return
   pending=true
   try{
     const {partial}=await api('voiceProgress',{request},s.zone)
     if(partial&&current(s,turn)&&s.request===request){
       s.stream=clip(modelText(partial),205)
       paint()
     }
   }catch{}finally{pending=false}
 },360)
 try{
   const value=await result
   if(!current(s,turn))return
   if(value.proposal)return offerTool(s,value.proposal)
   const display=modelText(value.text)
   const reply=clip(display,195)
   if(!reply)throw Error('没有可播报的文字。')
   s.confirmed=preview.report||preview.work?[]:[...data.history,{question:data.question,reply}].slice(-2)
   s.route=s.choice.backend==='codex'?'Codex 回答':'DSH 回答'
   if(preview.work){
     if(preview.work.plan)s.work=preview.work
     factCard(s,modelName(s.choice),'AI 建议 · 仅依据本次确认的「'+preview.work.label+'」摘要。',
       preview.work.plan?planLog(preview.work)+planRows(preview.work):'')
   }else if(preview.report){
     const r=preview.report
     factCard(s,modelName(s.choice),'AI 建议 · 依据'+r.city+'预报，'+r.checked+' 查询',
       '<a href="'+html(r.url)+'" rel="noreferrer">Open-Meteo ↗</a>')
   }else factCard(s,modelName(s.choice),s.continuous?'普通提问连续发送中。可说「停止连续发送」恢复逐条确认。':'模型生成 · 未查询外部资料。可继续追问，每次发送前会重新确认。')
   s.sentences=reply.match(/[^。！？]+[。！？]*|[。！？]+/gu)||[reply]
   speak(reply,s.sentences.shift(),true,display)
 }catch(e){
   if(!current(s,turn))return
   s.continuous=null;s.route='未取得回答'
   factCard(s,modelName(s.choice),clip(e.message,140))
   speak('这次没有取得工作台模型的回答。请核对右侧提示后重试。')
 }finally{
   clearInterval(timer)
   if(current(s,turn))s.stream=''
 }
}
