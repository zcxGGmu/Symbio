const Vb=(k,x,c='',tip='')=>`<button type="button" data-v="${k}" class="${c}" ${tip?`aria-label="${tip}" title="${tip}"`:''}>${x}</button>`
const muteIcon=()=>Vb('mute',I(chat.muted?'VolumeX':'Volume2',18),'square',chat.muted?'恢复声音':'静音')
icons.Volume2='<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/>'
icons.VolumeX='<path d="M11 5 6 9H3v6h3l5 4V5ZM16 10l5 5m0-5-5 5"/>'
const atHub=()=>view===0,mainDesk=()=>view===5
const names=['共生中枢','任务调度','记忆图谱','九个场景','','视频制作']
function nav(){
 const now=mainDesk()
 let mark=B('home',logo+'Symbio<span>共生</span>','mark')
 let panel=`<div class="rail">${!atHub()?Vb('dock',I('AudioLines',17)+'<span class="docklabel"></span><span class="dock" hidden></span>','dockBtn','唤起共生'):''}${!now&&view?S('summon','Command','快捷指令'):''}<span id="muteArea">${muteIcon()}</span>${S('light',light?'Moon':'Sun',light?'切换夜间':'切换日间')}${S('settings','Settings','中枢设置')}</div>`
 let bar=now?`${B('summon',I('Search',16)+'<span>搜索任务、场景或记忆</span><kbd>⌘ J</kbd>','findkey')}`:`<nav class="tabs" aria-label="主导航">${tabs.map(([k,n],i)=>B('go:'+i,I(k,17)+n,view===i?'current':'',view===i?'aria-current="page"':'')).join('')}</nav>`
 $('#top').classList.toggle('origbar',now)
 $('#top').innerHTML=mark+bar+panel+(now?`<nav class="subtabs" aria-label="工作场景">${B('home',I('Orbit',15)+'共生中枢')}${scenes.map(([k,n,v,a],i)=>B(i===4?'go:5':a,I(k,15)+n,i===4&&view===5?'current':'')).join('')}</nav>`:'')
 $('#bottom').innerHTML=`<div class="row safety"><span class="line">${I('ShieldCheck',15,'mint')}麦克风关闭</span><span class="detail">本机处理 · 示例数据</span></div><div class="row utils"><span id="localModel"></span>${B('help',I('CircleHelp',15)+'指南')}${B('still',I(still?'Play':'Pause',14)+(still?'恢复动效':'暂停动效'))}<span class="clock" id="clock">${timeVal()}</span></div>`
}
const draftLines=['一家小店，今天卖了 100 元。','可是到了晚上，钱箱里只有 60 元。','剩下 40 元，去了哪里？','原来，熟客把 40 元记在账上了。']
let shot=1,scriptText=[...draftLines],cutDone=false,proofSaved=false
function production(){
 let current=d.counts[0],complete=cutDone||current===12
 return `<div class="studio"><div class="studiohead between wrap"><div><div class="eyebrow">视频制作　/　小店日记</div><h1>旁白与样片复验</h1></div><div class="row">${Q('go:1','任务调度','ListChecks')}${P('finishAudio',complete?'再次复验':'完成旁白复验','CheckCheck')}</div></div>
 <div class="studioGrid"><div class="cuts tile"><div class="cap"><h3>${I('Clapperboard',17,'sky')}分镜</h3>${tag('04','sky')}</div>${draftLines.map((x,i)=>B('clip:'+i,`<small>0${i+1}</small><span>${['今日营业额','钱箱里的现金','少了四十元','欠款与回款'][i]}</span>`,i===shot?'line active':'line')).join('')}</div>
 <section class="editor tile"><div class="cap"><h3>${I('AudioLines',17,'mint')}第 ${shot+1} 段旁白</h3>${tag('编辑草稿','lilac')}</div>
 <div class="timelineArt" aria-hidden="true">${Array.from({length:122},(_,i)=>`<i style="height:${4+Math.abs(Math.cos(i*.053+shot)*Math.sin(i*1.63+.1)*Math.cos(i*.4))*82}%"></i>`).join('')}</div>
 <div class="between timings"><time>00:00</time><time>00:05</time><time>00:10</time></div>
 <label><span class="label">旁白文案</span><textarea class="field" maxlength="650" rows="4" id="scriptDraft">${esc(scriptText[shot])}</textarea></label>
 <div class="between wrap bottomline"><small id="saved">${proofSaved?'草稿已保留在演示里':'切换分镜时保留草稿'}</small>${Q('saveClip','保存草稿','Check')}</div></section>
 <section class="tile progressTile"><div class="cap"><h3>${I('Activity',17,'sky')}样片复验</h3><span class="m mint" id="videoN">${current} / 12</span></div>${bar(current/12*100,'mint')}<div class="checks"><p>${I('CircleCheck',16,'mint')}段落与旁白对应</p><p>${I('CircleCheck',16,'mint')}开场时长检查</p><p>${I(complete?'Check':'CircleDashed',16,'warm')}金额与停顿复核</p></div>
 <div class="videoHint">${tag(quiet?'免打扰':complete?'复验完成':'主动提醒',quiet?'warm':'sky')}<p>${quiet?'有提醒时，点上方的共生声波图标再聊。':complete?'共生已对照两次示例复盘，结果可在动态中查看。':'完成复验后，点上方的声波图标，用语音讨论示例复盘。'}</p></div></section></div>
 <div class="workhelp">${I('ShieldCheck',15,'mint')}练习样片 · 仅演示复验流程，文案和波形均为示例。</div></div>`
}
function voiceSettings(){
 const sel=(id,text,list,index)=>`<label class="setting"><b>${text}</b><select class="field choose" id="${id}">${list.map(([k,v])=>`<option value="${k}" ${String(index)===String(k)?'selected':''}>${v}</option>`).join('')}</select></label>`
 return sel('actor','共生的声音',[[0,'情境男声 · 自由回答转系统声'],[1,'全程系统中文声']],chat.actor)+sel('hue','机器人光色',[['ice','冰川蓝'],['jade','极光绿'],['ember','琥珀金']],chat.tone)+sel('themeCase','主动交流事件',[[0,'录音复盘'],[1,'简报分歧'],[2,'自由对话']],chat.scenario)+setRow('barge','语音插话','说话时打断共生。若外放出现回声，可关闭此项，改按空格打断。',barge)+setRow('pure','纯粒子形态','隐藏面甲底色，保留发光粒子。',chat.pure)
}
function render(){
 sy.classList.toggle('light',light);sy.classList.toggle('still',still)
 sy.classList.toggle('focus',focus&&view===0)
 sy.dataset.view=view;nav()
 main.innerHTML=[home,tasks,memory,scenePage,home,production][view]()
 if(view===0){
    $('#cmd').onsubmit=e=>{e.preventDefault();command($('#query').value)}
    $('#query').oninput=e=>qtext=e.target.value
    $('#query').onkeydown=e=>{if(!e.isComposing&&e.key==='Enter'&&/叫共生|提醒我|主动交流|和我聊聊|语音对话/.test(e.target.value)){e.preventDefault();qtext=e.target.value='';vAction('start')}}
 }
 if(view===5)$('#scriptDraft').oninput=e=>{scriptText[shot]=e.target.value;proofSaved=false;$('#saved').textContent='正在编辑 · 仅本页可见'}
 updateStage()
}
