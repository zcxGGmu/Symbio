const chat={phase:'idle',scenario:0,actor:0,tone:'ice',pure:false,muted:false,amplitude:0,step:-1,reply:'',result:'',pending:-1}
let barge=true,liveMic=false,duplex=false,session=false,priming=false,brainReady=false,navPending=false,clockTimer=0,deadline=0,conversation=[],heard='',utterance='',partial='',nextAction='',typing=false,original=0,due=0,returnPlan=false,reason='',audioProblem=false,stopAfter=false,fromText=false,manualStart=false,liveEntry=0,pendingUser='',failedStart='',holdUntil=0,originalMic=false,postVoice='',locked=false
const isOpen=()=>['rising','speaking','reply','thinking','falling','buffering'].includes(chat.phase)
const sourceLabel=()=>chat.scenario===2?'共生　/　本机自由对话':chat.scenario?'个人复盘　/　简报核对':'视频制作　/　录音复盘'
const sendVoice=(op,text='',clip=-1,mic=false)=>window.webkit.messageHandlers.voice.postMessage({op,text,clip,mic,barge})
const unlock=()=>true
function move(p){chat.phase=p;updateStage();syncStatus()}
function syncStatus(){
 let state=$('.safety .line'),detail=$('.safety .detail')
 if(state)state.innerHTML=I(liveMic?'Mic':'ShieldCheck',15,liveMic?'warm':'mint')+(liveMic?(duplex?'麦克风已开启 · 可直接插话':'麦克风已开启 · 按空格打断'):'麦克风关闭')
 if(detail)detail.textContent='本机处理　·　示例数据'
 const s=$('#localModel');if(s)s.textContent=brainReady?'Qwen3 · 本机':'本机模型准备中'
}
function queueEvent(i){
 if(isOpen()||priming)return
 chat.scenario=i;chat.pending=i;chat.result='有一条新提醒';updateStage()
}
function begin(mic,code,repeatVisit=false){
 if(priming||session||dialog)return
 clearTimeout(clockTimer);deadline=0;due=0;failedStart=''
 original=code
 priming=true;originalMic=mic;heard='';partial='';utterance='';chat.reply='';chat.result='';chat.step=-1;chat.pending=-1;nextAction='';audioProblem=false;typing=false
 if(!repeatVisit){conversation=[];returnPlan=false}
 move('prepare');sendVoice('begin','',-1,mic)
}
function raise(){
 if(!session)return
 due=0;chat.pending=-1
 move('rising')
 clearTimeout(clockTimer)
 clockTimer=setTimeout(()=>{
   if(!session)return
   if(pendingUser){const x=pendingUser;pendingUser='';respond(x)}
   else speak(original)
 },still?40:1430)
}
function remember(role,text){
 conversation.push({role,text})
 if(conversation.length>12)conversation.shift()
}
function speak(j,msg='',after='',rememberIt=true){
 if(!session)return
 clearTimeout(clockTimer);deadline=0
 chat.step=j;chat.reply='';typing=false;nextAction=after;chat.amplitude=0;partial='';audioProblem=false
 utterance=j>=0?lines[j]:msg
 if(rememberIt)remember('assistant',utterance)
 if(chat.muted){
  sendVoice('listen');move('reply')
  if(after)clockTimer=setTimeout(finishSpeaking,1400)
  else waitForUser()
  return
 }
 move('buffering');sendVoice('speak',utterance,chat.actor===0?j:-1)
}
function finishSpeaking(){
 if(!session)return
 chat.amplitude=0
 if(nextAction==='end'||nextAction==='later'){
    let later=nextAction==='later'
    clockTimer=setTimeout(()=>lower(later),380);return
 }
 nextAction='';waitForUser()
}
function waitForUser(keep=false){
 deadline=Date.now()+(liveMic?16500:38000)
 if(!keep)partial=''
 move('reply')
}
function shut(){
 clearTimeout(clockTimer);due=0;deadline=0;session=false;priming=false;liveMic=false;duplex=false;chat.amplitude=0
 pendingUser='';nextAction='';typing=false;partial=''
 sendVoice('end')
}
function lower(later=false){
 const visible=isOpen()
 shut();returnPlan=later
 chat.reply=''
 if(!visible){chat.pending=-1;move('idle');return}
 move('falling')
 clockTimer=setTimeout(()=>{
   if(later&&!quiet){chat.pending=chat.scenario;due=Date.now()+10000;original=chat.scenario===1?5:chat.scenario===2?15:4}
   else chat.pending=-1
   chat.step=-1;returnPlan=false
   if(!later)conversation=[]
   move(later&&!quiet?'snooze':'idle')
   if(atHub()&&!focus&&!quiet){let area=$('.rightWing .events');if(area)area.outerHTML=events()}
 },still?80:1320)
}
function hush(){
 shut();chat.pending=-1;chat.phase='idle';chat.step=-1;chat.reply='';chat.result='';returnPlan=false;conversation=[];updateStage();syncStatus()
}
function onDialog(){if(isOpen()||priming||due)hush()}
function cancelKey(){
 if(isOpen()||priming||due){lower();return true}
 return false
}
function resetChat(){
 hush();chat.scenario=0;chat.actor=0;chat.muted=false;chat.tone='ice';chat.pure=false;shot=1;scriptText=[...draftLines];cutDone=false;proofSaved=false;failedStart=''
}
function interrupt(fromSpeech=false){
 if(!session)return
 if(!fromSpeech)sendVoice('interrupt')
 clearTimeout(clockTimer);chat.amplitude=0;nextAction='';typing=false;partial='';chat.reply=''
 waitForUser()
}
function follow(s){
 const clean=v=>v.replace(/[<>|]/g,' ').slice(0,260)
 const context=chat.scenario===0?'两个示例视频的复盘提到金额念得太快。第一次开场报价的数字挤在一起，第二次结尾促销的金额与单位之间没停顿。可先试录十秒。':chat.scenario===1?'示例《小店日记》：原先认为老顾客多了利润就增加，新材料只记录赊账增多，缺少成本、收入与回款。':'当前为自由对话，不要自己引入示例视频或店铺。'
 let prompt='<|im_start|>system\n你是共生，一个在 Mac 上运行的本机中文语音伙伴。像朋友一样自然地口头回答用户最后一句，直接回答。每次一到三句，共五十字左右。只说简体中文，不要标题、列表、表情、思考过程或括号，不要重复提问。可以聊天或帮助构思。你没有联网、查看真实文件或操作工作台的能力，不能承诺已操作。'+context+'当前本地时间'+new Date().toLocaleString('zh-CN')+'。<|im_end|>\n'
 for(const item of conversation.slice(-7))prompt+='<|im_start|>'+item.role+'\n'+clean(item.text)+(item.role==='user'?' /no_think':'')+'<|im_end|>\n'
 prompt+='<|im_start|>assistant\n<think>\n\n</think>\n\n'
 chat.step=-1;chat.amplitude=0;move('thinking')
 sendVoice('ask',prompt)
}
function respond(input){
 if(!session||!input.trim()||chat.phase==='falling')return
 const s=input.toLowerCase().replace(/[\s。？！？，、.,!;：:～…“”]/g,'')
 if(!s)return
 sendVoice('interrupt')
 clearTimeout(clockTimer);deadline=0
 heard=input.trim().slice(0,220);partial='';chat.reply='';typing=false;nextAction=''
 remember('user',heard)
 const brief=chat.scenario===1,rec=chat.scenario===0
 const j=chat.step
 if(/再见|拜拜|结束一下|关麦克风|别聊了|回到粒子环|退回粒子环|先聊到这|结束(对话|交流|聊天|会话|吧|了|语音)?$|就到这|先到这|不用了|没事了|退下|收环|变回|关掉?麦|关闭麦|先这样|不聊了|^算了$|^退出$|^谢谢(你)?$/.test(s)){chat.result=chat.result||'本轮已结束';return speak(8,'','end')}
 if(/十秒后|10秒后|稍后|晚点|等会再|过一会再/.test(s)&& !/分钟|小时|明天/.test(s))return speak(3,'','later')
 if(/^(停|停下|停一下|等一下|等一等|等下|等会|暂停|暂停一下|等等|打断|停一停|先别说了|别说了|闭嘴|先停一下)$/.test(s))return interrupt()
 if(/^(请|给我|你)?(重复|再说|再讲|再念|重听|重说|接着说|请继续)(一遍|一次|刚才的|一下|刚才那句|吧)?$/.test(s)&&utterance)return speak(chat.step,utterance,'',false)
 if(/(自由聊|换个话题|聊点别的)/.test(s)){chat.scenario=2;conversation=[];return speak(15)}
 if(/(简报|小店日记)/.test(s)&&!brief){chat.scenario=1;conversation=[];return speak(5)}
 if(/(回到录音|视频复盘|聊聊旁白)/.test(s)&&!rec){chat.scenario=0;conversation=[];return speak(0)}
 const yes=/^(嗯|好的?|可以|好啊|行|好呀|听听|一起看|说说|说吧|是的|想听听?|想|好吧|嗯好|继续|当然|没问题|有|你说|想听你的建议|给我讲讲|要)(呀|啊|吧|的)?$/.test(s)
 if(/不(用|必|想|要)|不要保存/.test(s)&&/候选|保存|留作|记住/.test(s))return speak(-1,'好，这次不保存。你还想聊什么？')
 if(rec){
   if(/第一(条|次|个|份)|第1(条|次|个|份)|开场报价/.test(s))return speak(12)
   if(/第二(条|次|个|份)|第2(条|次|个|份)|结尾促销/.test(s))return speak(13)
   if(/(留作|留下|存为|保留|保存|加入|记成|放进|记下|留个|放到).{0,6}(候选|建议|经验)|^(留作候选|保存下来|帮我记住|记下来|好帮我保存)$/.test(s)||(j===9&&yes)){
       d.candidate=true;chat.result='已留作候选';log('录音试读 · 已留作候选','candidate','BrainCircuit','mint');return speak(2,'','end')
   }
   if(/说重点|讲重点|直接说重点|简短一点|简单点|长话短说/.test(s))return speak(10)
   if(/举个例子|举例|示范|举一个例子|比如呢/.test(s)||(j===1&&yes))return speak(11)
   if((yes&&[0,4].includes(j))||/你的建议|建议是什么|有什么办法|应该怎么做|怎么改进|下次怎么|说说建议|有什么建议|怎么办$/.test(s))return speak(9)
   if(/^(你|我|那|你是|共生)?(为什么|为啥|什么原因|为什么呢|有何依据|你怎么知道的?|怎么发现的|说说原因|哪两次|具体说说|有什么证据|证据是什么|什么问题)(呢|啊|呀|了|吗)?$/.test(s)&&[0,4,15].includes(j))return speak(1)
 }
 if(/^(停止说话|停一停|等等我|暂停播放|打住|稍等|停下来|先停下|你等一下|先停一停|先别说|慢着)$/.test(s))return interrupt()
 if(brief){
    if(/说重点|怎么办|怎么(改|做)|建议/.test(s))return speak(14)
    if(/(并排|对照|放在一起|整理证据)/.test(s)||j===6&&yes){d.compared=true;chat.result='已整理证据对照';log('小店日记 · 已整理证据对照','evidence','Newspaper','sky');return speak(7,'','end')}
    if(j===5&&(yes||/为什么|哪|不同|证据|怎么回事/.test(s)))return speak(6)
 }
 follow(input)
}
function handleReply(){if(chat.reply.trim())respond(chat.reply)}
function vAction(k){
 if(k==='mute'){
   chat.muted=!chat.muted
   if(!chat.muted && session && chat.phase==='reply' && utterance){speak(chat.step,utterance,'',false);return}
   if(session&&['speaking','buffering'].includes(chat.phase)&&chat.muted)interrupt()
   else updateStage()
   return
 }
 if(k==='end'||(k==='dock'&&isOpen())){lower();return}
 if(k==='now'){if(session)raise();else begin(originalMic,original,true);return}
 if(k==='start'||k==='dock'||k==='typeOnly'||k==='free'){
   if(isOpen()||priming)return
   if(k==='free')chat.scenario=2
   if(chat.muted)notify('当前为静音，在右上角恢复声音即可听到共生。')
   begin(k!=='typeOnly',chat.scenario===2?15:chat.scenario?5:0);return
 }
 if(!session||chat.phase==='falling')return
 if(k==='stop'){interrupt();return}
 if(k==='listen'){chat.reply='';interrupt();return}
 if(k==='submitNow'){sendVoice('submit');return}
 if(k==='repeat'&&utterance){speak(chat.step,utterance,'',false);return}
 const replies={why:chat.scenario===1?'哪里不同？':'为什么？',solution:'有什么建议？',sample:'举个例子',keep:'先留作候选',second:'第二条呢？',later:'稍后再问',compare:'并排看看',more:'帮我换一种说法',demo:'讲个关于机器人的笑话',short:'说重点'}
 if(replies[k])respond(replies[k])
}
window.voiceSignal=(type,val)=>{
 if(type==='warm'){brainReady=val;syncStatus();return}
 if(type==='failed'||type==='closed'){
   if(type==='failed')failedStart=String(val)
   if(isOpen()||priming||due)lower()
   else updateStage()
   if(failedStart)notify(failedStart)
   return
 }
 if(type==='ready'&&priming){
  priming=false;session=true;liveMic=val.mic;duplex=val.aec
  if(!duplex&&liveMic&&barge)notify('设备未支持回声处理，播放时按空格键插话。')
  due=Date.now()+(chat.scenario===2||pendingUser?290:2050)
  move('queued');return
 }
 if(!session)return
 switch(type){
   case 'level':{
      const v=Math.max(0,Math.min(1,Number(val)||0))
      chat.amplitude=chat.phase==='speaking'?v:0
      if(!still)document.querySelectorAll('.voicebar i').forEach((b,i)=>b.style.height=(3+v*16*(.42+.58*Math.abs(Math.sin(Date.now()*.007+i*2.14))))+'px')
      break
   }
   case 'playing':move('speaking');break
   case 'played':finishSpeaking();break
   case 'playFailed':audioProblem=true;notify('当前声音不可用，已保留字幕');finishSpeaking();break
   case 'cut':interrupt(true);break
   case 'partial':{
      partial=val;deadline=Date.now()+22000
      if(chat.phase!=='reply')move('reply')
      const text=$('#liveCaption');if(text)text.textContent='你　'+partial
      let b=$('[data-v="submitNow"]');if(b)b.hidden=false
      break
   }
   case 'heard':respond(val);break
   case 'model':{
     if(chat.phase!=='thinking')return
     let message=String(val||'').replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/<[^>]*>/g,'').replace(/[*#_`~]/g,'').replace(/\s+/g,' ').trim()
     if(message.length>115){let sub=message.slice(0,115),i=Math.max(sub.lastIndexOf('。'),sub.lastIndexOf('！'),sub.lastIndexOf('？'));message=i>14?sub.slice(0,i+1):sub+'…'}
     speak(-1,message||'这次本机模型没有给出完整回答。你可以换个说法，或问我刚才的两次复盘。')
     break
   }
 }
}
setInterval(()=>{
 if(due){
   let n=Math.max(0,Math.ceil((due-Date.now())/1000))
   let label=n+' 秒后'+(chat.phase==='snooze'?'回访':'主动开口')
   for(let e of document.querySelectorAll('.deadline'))e.textContent=label
   if(n===0){
     due=0
     if(chat.phase==='snooze'&&document.hasFocus()&&!quiet)begin(originalMic,original,true)
     else if(chat.phase==='snooze')hush()
     else if(session)raise()
   }
 }
 if(deadline&&chat.phase==='reply'&&!typing&&!chat.reply){
   const n=Math.ceil((deadline-Date.now())*.001)
   if(n<=0){chat.result='已自动收环';lower()}
   else if($('#listenTime'))$('#listenTime').textContent=n<=8?' · '+n+' 秒后收环':''
 }
},120)
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(session||due||priming))hush()})
window.addEventListener('blur',()=>{if(due&&chat.phase==='snooze')hush()})
document.addEventListener('keydown',e=>{
 if(e.isComposing||e.repeat||dialog||e.target.matches('input,textarea,select'))return
 if(e.code==='Space'&&session&&['speaking','buffering','thinking','reply'].includes(chat.phase)){
   e.preventDefault();e.stopImmediatePropagation();interrupt()
 }
},true)
