function topVoice(){
 let {phase:p,pending:pendingV}=chat
 const waiting=['queued','snooze'].includes(p)
 let msg=pendingV>=0&&!waiting?'有新提醒':quiet?'免打扰':waiting?'<span class="deadline">'+(p==='queued'?'即将提醒':'稍后回访')+'</span>':pendingV>=0?'有新提醒':''
 let dock=$('.docklabel')
 if(dock){
   dock.innerHTML=isOpen()?I('ChevronRight',16):msg||'共生'
   dock.parentNode.setAttribute('aria-label',isOpen()?'收起共生':waiting?'现在聊':'唤起共生')
   dock.parentNode.title=isOpen()?'结束交流':waiting?'现在聊':'在中央唤起共生'
   $('.dock').classList.toggle('holding',pendingV>=0)
 }
 $('#muteArea').innerHTML=muteIcon()
}

function summonRow(){
 const p=chat.phase
 if(p==='prepare')return `<div class="startLine queue"><span class="liveStatus">${I('AudioLines',18)} ${originalMic?'正在准备本机收音，请允许麦克风':'正在准备声音'}</span>${Vb('end','取消','vc')}</div>`
 if(p==='snooze'||p==='queued')return `<div class="startLine queue"><span class="deadline">${p==='queued'?'共生即将主动开口':'10 秒后回访'}</span>${Vb('now','现在聊','vmain')}${Vb('end','取消','vquiet')}</div><div class="introLine">${p==='snooze'&&originalMic?'届时重新开麦，离开窗口即取消':liveMic?'麦克风已开启　·　按 Esc 结束':'本轮不开麦，可以用文字接话'}</div>`
 const r=chat.result
 const link=r.includes('候选')?'candidate':r.includes('证据')?'evidence':''
 const label=chat.scenario===2?'开始自由对话':r?'再聊一次':'开启语音体验'
 return `<div class="startLine">${Vb('start',I('Mic',17)+label,'vmain')}<label class="caseChoice"><select aria-label="选择对话情境" id="topic">${['录音复盘','简报分歧','自由对话'].map((x,i)=>`<option value="${i}" ${i===chat.scenario?'selected':''}>${x}</option>`).join('')}</select>${I('ChevronDown',14)}</label>${Vb('typeOnly','文字接话','vquiet','听共生说话，用文字回复')}</div><div class="introLine">${failedStart?`<span class="warm">${esc(failedStart)}</span>`:link?B(link,r+I('ArrowUpRight',14),'result'):r?`<span class="result">${esc(r)}</span>　·　麦克风已关闭`:barge?'本轮开麦后，共生会先说话。可直接插话或按空格打断。':'本轮开麦后，共生会先说话。按空格打断，或等它说完。'}</div>`
}
function dialogue(){
 const p=chat.phase,j=chat.step,finish=p==='falling',pending=p==='rising'
 const talk=p==='speaking',wait=p==='reply',busy=p==='thinking',ready=!(pending||finish)
 const status=finish?'麦克风关闭':pending?'正在汇聚':talk?(liveMic&&duplex?'共生在说 · 直接插话':'共生正在说话'):busy?'本机模型正在思考':p==='buffering'?'正在准备声音':typing?'文字回复中':liveMic?'正在听你说':'等待文字回复'
 const heading=finish?returnPlan?'十秒后再来问你。':chat.result||'这次先聊到这里。':pending?(chat.scenario===2?'我在，想跟我聊点什么？':chat.scenario?'有一条新材料，值得一起看看。':'两次复盘里，有一个共同的问题。'):busy?'让我想一想…':utterance||'你说，我在听。'
 const hint=liveMic?(duplex?'直接说话即可，也可以按空格打断':'按空格打断后，再直接说话'):'本轮没有开麦，输入文字或选一句回复'
 const cap=partial?'你　'+partial:heard?'你　'+heard:hint
 let ops=''
 if(ready){
   const b=(k,v,hot=false)=>Vb(k,v,hot?'vmain':'vc')
   if(chat.scenario===2)ops=b('demo','讲个笑话')+b('more','换个说法')
   else if(chat.scenario===1)ops=j===6?b('compare','并排看看',true)+b('solution','你的建议？'):b('why','哪里不同？',true)+b('solution','怎么做？')
   else ops=j===0||j===4?b('why','为什么？',true)+b('solution','你的建议？'):j===1?b('sample','举个例子',true)+b('second','第二条呢？'):b('short','说重点')+b('keep','留作候选',true)
   if(chat.scenario!==2)ops+=b('later','稍后再问')
 }
 return `<div class="dialogue">
 <div class="statusRow"><span class="liveStatus"><span class="voicebar">${'<i></i>'.repeat(15)}</span><span>${status}<span id="listenTime"></span></span></span>
 <div class="voiceTools">${talk||busy||p==='buffering'?Vb('stop',I('CircleStop',15)+'打断'):wait&&!typing&&utterance?Vb('repeat',I('RotateCcw',14)+'重听'):''}${finish?'':Vb('end',I('X',15)+'结束')}</div></div>
 <div class="remark" aria-live="polite">${esc(heading)}</div>
 ${ready?`<div class="currentReply"><span id="liveCaption" class="${partial?'mint':''}">${esc(cap)}</span><button data-v="submitNow" ${partial?'':'hidden'}>说完了</button></div><div class="replyTools">${ops}</div>
 <form class="replyBox" id="answer">${liveMic?Vb('listen',I('Mic',17),'returnMic','继续听我说'):''}<input id="reply" aria-label="文字回应" maxlength="180" autocomplete="off" value="${esc(chat.reply)}" placeholder="${liveMic?'或在这里输入回复':'输入你的回应或追问'}"><button type="submit" aria-label="发送回应">${I('ArrowUp',18)}</button></form>`:''}
 </div>`
}
function dateBadge(){
 let day=new Date()
 return day.toLocaleDateString('en-US',{weekday:'short'}).toUpperCase()+'　/　'+String(day.getMonth()+1).padStart(2,'0')+'.'+String(day.getDate()).padStart(2,'0')+'　·　'+day.toLocaleDateString('zh-CN',{weekday:'short'})
}
function sayHello(){const h=new Date().getHours();return (h<6?'夜深了':h<12?'早上好':h<18?'下午好':'晚上好')+'，欢迎回来'}

let previousFocus=null
function updateStage(){
 const p=chat.phase,open=isOpen(),wide=view===0
 const wasReply=$('#reply')&&document.activeElement===$('#reply'),sel=wasReply?[$('#reply').selectionStart,$('#reply').selectionEnd]:null
 sy.dataset.phase=p;sy.classList.toggle('talking',open);sy.classList.toggle('centerCall',!atHub()&&open);sy.classList.toggle('compactPage',!atHub());topVoice()
 let edge=$('#edge')
 const centerCall=!atHub()&&open
 if(centerCall&&!main.inert)previousFocus=document.activeElement
 main.inert=centerCall
 $('#top').inert=centerCall
 $('#bottom').inert=centerCall
 if(!centerCall&&previousFocus){
   if(previousFocus.isConnected)previousFocus.focus({preventScroll:true})
   previousFocus=null
 }
 if(centerCall){edge.setAttribute('aria-label','共生交流');edge.setAttribute('role','dialog');edge.setAttribute('aria-modal','true')}
 else {edge.removeAttribute('role');edge.removeAttribute('aria-modal');edge.removeAttribute('aria-label')}
 if(atHub()){
   edge.innerHTML=''
   core.mount($('#nest'))
   if(wide){
     let wait=pending(),rn=running()
     $('#greet').innerHTML=open?`<div class="headline"><div class="eyebrow">${sourceLabel()}</div><h1>${p==='falling'?'继续你的工作':chat.scenario===2?'说吧，我在听':chat.scenario?'有个判断值得核对':'关于上次的旁白'}</h1></div>`:`<div class="headline"><div class="eyebrow">${dateBadge()}</div><h1>${focus?'现在，专注一件事':sayHello()}</h1><p>${rn?`<span class="mint">${rn}</span> 项任务进行中`:'后台已安静下来'}，${wait?`<span class="warm">${wait}</span> 项决定等你确认`:'没有待确认事项'}${quiet?'　·　免打扰':''}</p></div>`
   }
   $('#begin').innerHTML=summonRow()
   $('#speak').innerHTML=open?dialogue():''
 }else if(open){
   let newCall=!$('#edgeNest');if(newCall)edge.innerHTML=`<div class="edgeTop"><span class="eyebrow">${sourceLabel()}</span><span id="micControl"></span></div><div id="edgeNest"></div><div id="speak"></div>`
   core.mount($('#edgeNest'));$('#speak').innerHTML=dialogue()
   if(newCall||$('#micControl button')?.getAttribute('aria-label')!==(chat.muted?'恢复声音':'静音'))$('#micControl').innerHTML=muteIcon()
   if(newCall)$('#micControl button').focus({preventScroll:true})
 }else{
   core.mount($('.dock'));edge.innerHTML=''
 }
 if($('#answer')){
   $('#answer').onsubmit=e=>{e.preventDefault();handleReply()}
   $('#reply').oninput=e=>{chat.reply=e.target.value;if(!typing){typing=true;sendVoice('interrupt','type');clearTimeout(clockTimer);nextAction='';chat.amplitude=0;chat.phase='reply';deadline=Date.now()+30000;let t=$('.liveStatus');if(t)t.textContent='正在输入 · 暂停识别';let cap=$('#liveCaption');if(cap)cap.textContent='按回车发送，点麦克风恢复语音'}}
   if(wasReply){$('#reply').focus({preventScroll:true});$('#reply').setSelectionRange(...sel)}
 }
 core.draw();syncStatus()
}
function actions(a,v,i){
 if((session||priming||due||isOpen())&&['go','home','summon','replay','clear','reset'].includes(v))hush()

 if(v==='go'&&i===5&&!isOpen()&&chat.pending<0)chat.scenario=0
 switch(v){
 case 'clip':shot=i;proofSaved=false;render();return true
 case 'saveClip':proofSaved=true;$('#saved').textContent='草稿已保留在演示里';log('第 '+(shot+1)+' 段旁白已保留','go:5','Clapperboard');notify('已保存到本页演示');return true
 case 'finishAudio':
  if(isOpen()){notify('请先结束这轮交流');return true}
  unlock();cutDone=true;d.counts[0]=12;d.pauses[0]=false;log('样片复验完成 · 两份记录有相同问题','go:5','CheckCheck','mint')
  render();queueEvent(0);if(quiet)notify('免打扰已开启，新提醒保留在顶栏');return true
 case 'barge':barge=!barge;settings();return true;case 'pure':chat.pure=!chat.pure;core.draw();settings();return true
 case 'memo':show('memo','个人复盘　/　草稿','记录一条记忆',`<textarea rows="4" class="field" id="memDraft" placeholder="把这次发现写下来…">${esc(d.memo||'')}</textarea>${tip('保存为本次演示的个人草稿，不会批准为长期偏好。')}${foot(Q('close','取消'),P('memoSave','保存草稿'))}`);return true
 case 'memoSave':if(!$('#memDraft').value.trim()){notify('先写下一条记忆');return true}
   d.memo=$('#memDraft').value.trim();log('已保存个人记忆草稿','memo','PencilLine');close(true);notify('已保存草稿');return true
 case 'evidence':show('evidence','个人复盘　/　小店日记','新证据能支持原判断吗？',`<div class="dual">${box('<p>老顾客多了，利润就会增加。</p>','原判断')}${box('<p>老顾客赊账增多，回款情况不明。</p>','今日简报')}</div>${tip('缺少收入、成本与回款记录。原判断保留，尚未改动专题。')}${foot(Q('close','关闭'),P('verifyItem','加入核对任务'))}`,true);return true
 case 'verifyItem':newTask('核对《小店日记》的收入、成本与回款记录',2);return true
 }
 return false
}
document.addEventListener('click',e=>{let b=e.target.closest('[data-v]');if(b&&!b.disabled)vAction(b.dataset.v)})
document.addEventListener('change',e=>{
 const x=e.target
 if(x.id==='actor')chat.actor=+x.value
 if(x.id==='hue'){chat.tone=x.value;core.draw()}
 if(x.id==='topic'||x.id==='themeCase'){if(session||priming)hush();failedStart='';chat.scenario=Number(x.value);chat.result='';chat.pending=-1;due=0;chat.phase='idle';updateStage()}
})
document.addEventListener('keydown',e=>{
 if(!sy.classList.contains('centerCall'))return
 if(e.key==='Tab'){
   const controls=[...$('#edge').querySelectorAll('button:not(:disabled),[tabindex="0"],input')]
   const i=controls.indexOf(document.activeElement)
   if(i===-1||(!e.shiftKey&&i===controls.length-1)||(e.shiftKey&&i===0)){e.preventDefault();controls[e.shiftKey?controls.length-1:0].focus()}
 }
 if((e.metaKey||e.ctrlKey)&&/^[0-9]$/.test(e.key)){e.preventDefault();e.stopImmediatePropagation()}
},true)
core=particleStage()
render()
