// A choice is scoped to this window and zone. Only confirmed turns enter remote history.
const voiceChoices=new Map()
function modelName(choice){
 return choice?(choice.backend==='codex'?'Codex':'DSH')+' · '+choice.model:'本机 · Qwen3'
}
async function chooseVoiceModel(){
 const ctx=desk
 if(!ctx||session||permission)return
 ctx.show('对话模型与隐私','layers',
   '<div id="vaSettings"><p class="hpara">语音识别和播报留在本机。工作台模型每轮发送前可核对文字，最多附上本次对话已确认的两轮问答。不会附加观察记录、场景资料或录音。天气和公开检索另行确认。</p>'+
   '<label>普通问答<select id="vaProvider"><option value="local">本机 · Qwen3（离线）</option></select></label>'+
   '<label hidden>推理强度<select id="vaEffort"></select></label>'+
   '<p id="vaSettingsInfo" class="hpara">正在读取工作台模型…</p>'+
   '<div class="hactions"><button class="hbtn hmain" id="vaApply">本次使用</button></div></div>')
 const provider=$('vaProvider'),effort=$('vaEffort'),info=$('vaSettingsInfo')
 const options=new Map()
 const active=voiceChoices.get(ctx.zone)
 function add(group,model,pref,label){
   const value=String(options.size)
   options.set(value,{group,model,pref})
   provider.add(new Option(label,value))
   if(!pref&&group.id===active?.backend&&model.id===active.model)provider.value=value
 }
 function update(){
   const row=options.get(provider.value)
   effort.parentNode.hidden=!row
   if(!row)return
   const {model,pref}=row
   effort.replaceChildren(...model.efforts.map(id=>new Option(({default:'工作台默认',low:'低',medium:'中',high:'高'})[id]||id,id)))
   const level=pref?.effort||(model.id===active?.model?active.effort:null)
   effort.value=model.efforts.includes(level)?level:model.effort
 }
 provider.onchange=update
 $('vaApply').onclick=()=>{
   if(!ctx.current())return
   const row=options.get(provider.value)
   if(row){
     const {group,model}=row
     voiceChoices.set(ctx.zone,{backend:group.id,model:model.id,effort:effort.value,revision:group.revision})
   }else voiceChoices.delete(ctx.zone)
   $('hmodal').close()
   message('普通问答使用'+modelName(voiceChoices.get(ctx.zone))+'。')
 }
 try{
   const {groups}=await api('voiceModels',{},ctx.zone)
   if(!ctx.current()||!provider.isConnected)return
   for(const scene of Object.keys(S.scenes)){
     const pref=AiPanel.preference(scene,ctx.zone)
     const group=groups.find(g=>g.id===pref.backend)
     const model=group?.models.find(m=>m.id===pref.model)
     if(model)add(group,model,pref,sc(scene)+' · '+group.name+' · '+model.id)
   }
   for(const group of groups)for(const model of group.models)add(group,model,null,group.name+' · '+model.id)
   info.textContent=groups.map(g=>g.error).filter(Boolean).join(' ')+' 选择仅在本次运行的当前资料区有效。'
   update()
 }catch{info.textContent='工作台模型目录暂时不可用。你仍可选择本机问答。'}
}
function modelText(raw){
 const text=String(raw||'').replace(/<think>[\s\S]*?(?:<\/think>|$)/gi,'').replace(/<[^>]*>/g,'').replace(/[*#_`~]/g,'')
 return /已(经)?(提[交炼]|保存|删除|执行|提醒|设置|写入|发送|完成|安排|修改|创建|记录|记住|添加)/.test(text)?
  '我只能提供建议。实际保存需要你在工作台确认。':text
}
async function previewModel(s,turn,question,history=s.confirmed){
 const data={...s.choice,question,history:history.slice(-2)}
 s.route='核对模型'
 paint()
 try{
   const view=await requestFor(s,'voicePreview',data,8000)
   if(!current(s,turn))return
   if(!view.ticket)throw Error(view.runtime?.error||'请先配置工作台模型。')
   s.preview={data,ticket:view.ticket}
   s.route='等待发送确认'
   const r=view.runtime
   factCard(s,modelName(s.choice),[r.provider,r.host,r.reasoningEffort].filter(Boolean).join(' · '),
     '<div class="va-review">'+html(view.prompt)+'</div><div class="va-actions"><button data-va="approve">确认发送</button>'+
     (data.history.length?'<button data-va="omit">仅本题</button>':'')+'</div><details><summary>查看系统指令</summary>'+html(view.instructions)+'</details>')
   speak('请核对右侧要发给工作台模型的文字。同意后请点击按钮，或说出按钮上的文字。')
 }catch(e){
   if(!current(s,turn))return
   s.route='模型不可用'
   factCard(s,'未发送',clip(e.message,120))
   speak('没有取得可用的模型预览，请结束对话后检查模型设置。')
 }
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
   const reply=clip(modelText(value.text),195)
   if(!reply)throw Error('没有可播报的文字。')
   s.confirmed=[...data.history,{question:data.question,reply}].slice(-2)
   s.route=s.choice.backend==='codex'?'Codex 回答':'DSH 回答'
   factCard(s,modelName(s.choice),'模型生成 · 未查询外部资料。可继续追问，每次发送前会重新确认。')
   s.sentences=reply.match(/[^。！？]+[。！？]*|[。！？]+/gu)||[reply]
   speak(reply,s.sentences.shift())
 }catch(e){
   if(!current(s,turn))return
   s.route='未取得回答'
   factCard(s,modelName(s.choice),clip(e.message,140))
   speak('这次没有取得工作台模型的回答。请核对右侧提示后重试。')
 }finally{
   clearInterval(timer)
   if(current(s,turn))s.stream=''
 }
}
