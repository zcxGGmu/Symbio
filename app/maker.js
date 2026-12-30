'use strict'
// The two desks share task IDs and version checks. The host owns all media paths.
const Maker=(()=>{
const root=document.getElementById('production').attachShadow({mode:'open'})
root.innerHTML='<link rel="stylesheet" href="/maker.css"><div id="sy-video-desk"><div class="base"></div></div>'
const q=s=>root.querySelector(s), all=s=>[...root.querySelectorAll(s)]
const paths={
 side:'M3 4H21V20H3Z M9 4V20',grid:'M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M14 14H21V21H14Z',
 sun:'M2 18H22M5 21H19M6 15A6 6 0 0 1 18 15M12 2V6M3 7L6 10M21 7L18 10',
 book:'M12 6Q8 3 2 5V20Q8 18 12 21Q16 18 22 20V5Q16 3 12 6V21',
 chart:'M3 3V21H22M6 15L11 8L14 12L21 4M17 4H21V8',video:'M2 5H16V19H2Z M16 10L22 6V18L16 14',
 bag:'M2 7H22V20H2Z M8 7V4H16V7M2 12H22M12 11V14',film:'M3 3H21V21H3Z M7 3V21 M17 3V21M3 12H21M3 7H7M3 17H7M17 7H21M17 17H21',
 radar:'M11 12A1 1 0 1 0 13 12A1 1 0 1 0 11 12 M8 7Q4 12 8 17M16 7Q20 12 16 17M5 4Q-2 12 5 20M19 4Q26 12 19 20',
 media:'M2 4H22V20H2Z M2 9H22M10 9V20',layers:'M2 7L12 2L22 7L12 12Z M2 12L12 17L22 12M2 17L12 22L22 17',inbox:'M2 13L6 4H18L22 13V20H2Z M2 13H8L10 16H14L16 13H22',
 leaf:'M3 21L16 8 M6 18Q1 6 14 5Q19 5 21 2Q22 23 6 18',box:'M3 4H21V8H3Z M5 8V20H19V8M10 12H14',
 flask:'M9 2H15M10 2V9L3 21H21L14 9V2M7 15H17',core:'M12 2L15 5H19V9L22 12L19 15V19H15L12 22L9 19H5V15L2 12L5 9V5H9ZM10 12L12 14L16 10',
 arrow:'M4 12H20M14 6L20 12L14 18',back:'M20 12H4M10 6L4 12L10 18',more:'M9 5L16 12L9 19',close:'M5 5L19 19M19 5L5 19',check:'M4 12L9 17L20 6',
 list:'M8 5H21M8 12H21M8 19H21M3 5H4M3 12H4M3 19H4',edit:'M4 17L17 4L21 8L8 21H4Z M14 7L18 11',clap:'M3 9H21V21H3Z M3 9L2 5L20 1L21 5Z M7 4L11 7M14 2L18 6',
 tool:'M13 6A6 6 0 0 0 12 11L3 20L5 22L14 13A6 6 0 0 0 22 6L18 10L15 7L19 3A6 6 0 0 0 13 6Z',
 img:'M3 3H21V21H3Z M3 17L8 12L12 16L16 11L21 16M8 8A1 1 0 1 0 10 8A1 1 0 1 0 8 8',
 shield:'M12 2L21 6V12Q20 19 12 22Q4 19 3 12V6Z M8 12L11 15L16 9',
 spark:'M10 3Q10 12 2 13Q10 13 10 22Q10 13 18 13Q10 12 10 3Z M19 2V9M15.5 5.5H22.5',
 play:'M6 3L21 12L6 21Z',pause:'M6 4H9V20H6Z M15 4H18V20H15Z',prev:'M4 4V20 M19 4L8 12L19 20Z',next:'M20 4V20M5 4L16 12L5 20Z',
 cc:'M2 5H22V19H2Z M10 10A3 3 0 1 0 10 14 M18 10A3 3 0 1 0 18 14',
 safe:'M3 9V4H8M16 4H21V9M3 15V20H8M16 20H21V15M8 9H16V15H8Z',sound:'M2 10V14M6 6V18M10 2V22M14 7V17M18 5V19M22 10V14',
 sync:'M3 9A9 9 0 0 1 20 8L21 10M21 4V10H15M21 15A9 9 0 0 1 4 16L3 14M3 20V14H9',
 lock:'M5 10H19V21H5Z M8 10V7A4 4 0 1 1 16 7V10M12 14V17',unlock:'M5 10H19V21H5Z M8 10V7A4 4 0 1 1 16 7',
 send:'M2 10L22 2L14 22L10 14Z M10 14L22 2',clock:'M12 3A9 9 0 1 0 12.01 3M12 7V12L16 14',warn:'M12 2L2 21H22Z M12 9V14M12 17V18'}
const I=k=>k?`<svg class="ico" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`:''
const B=(a,l,i='',c='',disabled=false,alt='')=>`<button type="button" class="cursor-interaction ${c}" data-mk="${a}" ${disabled?'disabled':''} ${alt?'aria-label="'+alt+'"':''}>${I(i)}${l}</button>`
const T=(x,c='')=>`<span class="tag ${c}">${x}</span>`

const tabs={media:[['ideas','灵感池','sun'],['write','创作台','edit'],['library','素材库','img'],['schedule','排期发布','clock'],['metrics','数据复盘','chart']],
 video:[['plan','制作计划','list'],['cut','剪辑台','clap'],['assets','素材','img'],['tools','工具调用','tool'],['review','审片交付','shield']]}
const stages=['核对分镜','检查素材','生成画面','编排运镜','整理口播','生成字幕','剪辑镜头','合成双画幅','检测交付文件']
const art={book:'书页',peaks:'山谷',note:'便笺',orbit:'星轨',steps:'阶梯',sunset:'落日'}
const colors={jade:'青绿',amber:'琥珀',indigo:'靛蓝',rose:'玫瑰'}
const motion={push:'推进',pull:'拉远',still:'静止'}
const generators={art:'StudioArt · 本机插画',sdxl:'ComfyUI · SDXL 文生图',svd:'ComfyUI · SDXL 文生图 → SVD XT 图生视频'}
const generative=()=>v.shots.some(s=>s.generator&&s.generator!=='art')
const hasSvd=()=>v.shots.some(s=>s.generator==='svd')
const chooseGenerator=key=>select('imageGenerator','画面生成方式',Object.values(generators),generators[key||'art'])
const readGenerator=()=>Object.keys(generators)[$('imageGenerator').selectedIndex]
const frameTime=n=>tc(n/30)+'.'+pad(Math.floor(n%30*100/30))
const phases={draft:'待确认计划',running:'制作中',error:'制作暂停',proof:'待审样片',final:'待验收',accepted:'已验收',sent:'已回传'}
const channels=['小红书','抖音','B 站'], selected={}, thumbs=new Map()
const pad=n=>String(n).padStart(2,'0'),tc=n=>pad(Math.floor(n/60))+':'+pad(Math.floor(n%60))
const cap=(label,icon,extra='')=>`<div class="cap">${I(icon)}<h3>${label}</h3>${extra}</div>`
const summary=(s,bad=false)=>`<div class="summary ${bad?'error':''}">${html(s)}</div>`
const group=(rows,key,curr)=>rows.map(([k,l,i])=>B(key+':'+k,l,i,k===curr?'soft':'')).join('')
let shown=false,custom=false,scope='',generation=0,timerId,tab='',part='母稿',channel=channels[0]
let t,v,profile,linked,calendar=[],idx=0,fmt='H',pos=0,hint='',acting=false
const video=()=>scene==='video', tasks=()=>S.tasks.filter(x=>x.scene===scene&&!x.blocked&&(video()||(x.identity||'default')===profile?.current))
const waiting=()=>S.letters.filter(h=>h.to==='video'&&h.effective==='待接收')
const links=()=>S.letters.filter(h=>h.to==='video'&&h.sender===t?.id)
const letter=()=>links().find(h=>['待接收','已接收','已回执'].includes(h.effective))
const count=()=>v.shots.reduce((a,x)=>a+x.seconds,0)
const start=i=>v.shots.slice(0,i).reduce((a,s)=>a+s.seconds,0)
const span=i=>tc(start(i))+' – '+tc(start(i+1))
const frozen=()=>v.phase==='running'||(!v.stale&&['accepted','sent'].includes(v.phase))
const mk=(op,data={})=>api('maker'+op,{...ptr(t),version:v.rev,...data})
const number=x=>'第 '+String(x.episode||1).padStart(3,'0')+' 期'
const videoName=x=>x.title.replace(/^协作 · /,'')
function route(where){
 clearTimeout(timerId);generation++
 const next=String(practice)+'/'+scene
 if(scope!==next||where!=='home'){
   Content.reset()
   scope=next;t=null;v=null;linked=null;profile=null;calendar=[];custom=false;tab='';part='母稿';channel=channels[0];idx=0;pos=0;hint='';fmt='H';thumbs.clear()
 }
 shown=where==='home'&&!!tabs[scene]&&!custom
 $('production').hidden=!shown;$('studio').hidden=false
 if(!shown)q('.base').replaceChildren()
}
async function open(target=null){
 const id=++generation
 if(['demo','film'].includes(target?.action))return Content.load(id,target.id,target.action==='demo'?2:3,target.rev)
 clearTimeout(timerId)
 if(Content.active())return Content.load(id)
 try{
   const p=await api('makerProfileGet')
   if(id!==generation||!shown)return
   profile=p
   const task=target?.action?tasks().find(x=>x.id===target.id&&x.rev===target.rev):
     tasks().find(x=>x.id===selected[scope])||tasks()[0]
   if(target?.action&&!task){
     t=null;v=null
     q('.base').innerHTML=summary('当前频道或任务版本已变化，请从工作台列表重新选择。',true)+
       B('choose','查看列表','inbox','outline')+B('refresh','回到工作台','sync','outline')
     return choose()
   }
   if(target?.action==='manuscript'){tab='write';part='母稿'}
   if(target?.action==='voice')tab='assets'
   if(target?.action==='quick')tab='review'
   if(t?.id!==task?.id||!v){idx=0;pos=0;hint='';q('.base').innerHTML='<p class="pad">正在读取本地工程…</p>'}
   const wasRunning=v?.phase==='running'&&task?.id===t?.id
   const project=task?await api('makerOpen',ptr(task)):null
   if(id!==generation||!shown)return
   if(wasRunning&&project?.phase==='running'&&project.run===v.run&&tab==='tools'&&
      v.cancel===project.cancel&&v.steps.length===project.steps.length&&
      JSON.stringify(v.rushes)===JSON.stringify(project.rushes)&&q('.live-step')){
     v=project
     all('.live-step').forEach((el,i)=>{el.textContent=v.steps[i]?.detail||'等待执行'})
     timerId=setTimeout(open,1200)
     return
   }
   t=task;v=project;linked=null
   if(wasRunning&&['proof','final'].includes(v?.phase)&&tab==='tools')tab='review'
   if(wasRunning&&v?.phase==='draft'&&tab==='tools')tab=v.steps[0]?.name==='本机配音'?'assets':'cut'
   if(!video()&&t){
     if(['schedule','metrics'].includes(tab)){
       const result=await mk('Calendar')
       if(id!==generation||!shown)return
       calendar=result.rows
     }
     const a=S.tasks.find(x=>x.id===letter()?.id&&!x.blocked)
     if(a){
       const result=await api('makerOpen',ptr(a))
       if(id!==generation||!shown)return
       linked=result
     }
   }
   if(!tab)tab=video()?(v?.shots.length?'cut':'plan'):'write'
   if(t)selected[scope]=t.id
   idx=Math.max(0,Math.min(idx,(v?.shots.length||0)-1))
   if(v&&pos>=count())pos=start(idx)
   paint()
   if(v?.phase==='running')timerId=setTimeout(open,950)
 }catch(e){
   if(id===generation)q('.base').innerHTML=summary(e.message,true)+B('refresh','刷新','sync','outline')
 }
}
async function go(dest,key='',page=''){
 await sync()
 if(dest==='media'&&key){
   const pid=S.tasks.find(x=>x.id===key)?.identity||'default'
   const p=await api('makerProfileGet')
   if(p.current!==pid)await api('makerSelect',{key:pid,version:p.rev})
 }
 scene=dest
 if(key)selected[String(practice)+'/'+dest]=key
 route('home');tab=page;pos=0;idx=0;hint='';part='母稿'
 home()
}
function components(){custom=true;home()}
function back(){custom=false;home()}
function head(){
 const quick=B('quick','一键成片','spark','soft',v?.phase==='running')
 const status=video()&&v?T(phases[v.phase],['sent','accepted'].includes(v.phase)?'':'amber'):''
 const top=video()?`${Content.modes()}${t?B('choose',html(videoName(t)),'more','title'):''}${status}<span class="end"></span>${quick}${B('media','自媒体工作台','media','outline')}${next()}`:
 `<h2><span class="desk-name">自媒体工作台</span><span class="channel-name">频道创作</span></h2><small class="em">●　${practice?'练习区':'本地保存'}</small><span class="end"></span>${quick}${B('board','AI 会话','core','outline')}${B('new','＋ 记灵感','','primary')}`
 const example=(profile.localSample?B('sample:local','配音示例','sound','soft'):'')+(profile.cinema?B('sample:film','光影示例','film','soft'):'')+(profile.example?B('sample','载入示例','book','outline'):'')
 return `<div class="top">${top+example}</div><nav class="nav">${video()?'':B('switch',html(profile.name)+' ﹀','book','brandname')+B('choose','期次','list','narrow')}
 ${tabs[scene].map(([k,l,i])=>B('tab:'+k,l,i,tab===k?'on':'')).join('')}<span class="end"></span>
 ${video()?B('choose','交接记录'+(waiting().length?' · '+waiting().length:''),'inbox')+B('board','组件','grid','mode'):B('profile','账号与风格','core','calm')}</nav>`
}
function next(){
 if(!t)return B('new','新建工程','edit','primary')
 if(v.stale)return B('resave','复核计划','sync','primary',frozen())
 if(v.missing)return B('proof','重新出样','sync','primary',frozen())
 if(v.phase==='running')return B('cancel',v.cancel?'正在停止':'停止制作','pause','outline',v.cancel)
 if(v.phase==='error'&&v.direct)return B('retry','继续本机制作','sync','primary')
 if(v.phase==='error'&&v.voiceOnly)return B('narrate','重新配音','sound','primary')
 if(v.phase==='error'&&v.previewOnly)return B('stills','重新生成首帧','sync','primary')
 if(!v.shots.length)return B('plan','DSH 拆分镜','spark','primary')
 const [a,l]={draft:['proof','确认制作计划'],proof:['final','确认样片并精渲'],final:['accept','验收成片'],
 accepted:t.handoff?['reply','回传成片']:['reveal','查看交付物'],sent:['media','查看平台稿'],error:[v.final?'final':'proof','重试制作']}[v.phase]
 return B(a,l,a==='proof'?'play':'arrow','primary')
}
function empty(){
 const incoming=video()&&waiting().length
 return `<div class="panel welcome">${I(video()?'clap':'book')}<h2>${incoming?'有 '+waiting().length+' 份待接收的制作需求':video()?'从一份脚本开始':'今天，想为谁讲一个故事？'}</h2>
 <p class="faint">${video()?'接收母稿或新建工程，确认分镜后制作横竖两版视频。':'先记下选题和想说的一句话。母稿完成后，可交给视频制作。'}</p>
 <div class="actions">${incoming?B('choose','查看交接','inbox','primary'):''}${B('new',video()?'新建工程':'记下第一条灵感','edit',incoming?'outline':'primary')}</div></div>`
}
function paint(){
 if(!shown||Content.active())return
 const body=!t?empty():video()?videoBody():mediaBody()
 q('.base').innerHTML=head()+(video()&&waiting().length&&t?B('choose','有 '+waiting().length+' 份待接收的交接 · 查看','inbox','block soft'):'')+
 (v?.error?summary(v.error,true):'')+(v?.missing?summary('工程没有找到媒体文件。请从备份还原「视频工程」目录或重新制作。',true):'')+
 (v?.stale?summary('任务内容已更新，旧产物不可交付。请重新核对分镜。',true):'')+body
 if(!t)return
 const player=q('video#movie')
 if(player){
   player.onloadedmetadata=()=>{if(pos>0&&pos<player.duration)player.currentTime=pos}
   player.ontimeupdate=()=>{if(player.isConnected)seek(player.currentTime,false)}
   player.onplay=player.onpause=()=>{if(player.isConnected)q('.player').innerHTML=I(player.paused?'play':'pause')}
   player.onclick=()=>player.paused?player.play():player.pause()
   player.onfullscreenchange=()=>{player.controls=!!root.fullscreenElement}
   player.onerror=()=>toast('无法播放此版本，请刷新或检查源文件。')
 }
 if(video()&&v.shots.length){
   updateTime()
   loadArt(generation)
 }
}
function img(i,f='H'){
 const raw=v.assetUrl&&v.rushes?.[i]?.image&&(tab==='tools'||v.phase==='running'||!v.shots[i].framing?.[f])
 const asset=v.url?v.url+f+i+'.png':raw?v.assetUrl+'shot'+i+'.png':thumbs.get([scope,t.id,v.rev,i,f].join('/'))
 return `<img alt="" data-pic="${i}${f}" ${asset?'src="'+asset+'"':''}>`
}
async function loadArt(id){
 if(v.url||v.phase==='running')return
 const pending=new Set(all('img[data-pic]:not([src])').map(el=>el.dataset.pic))
 for(const ref of pending){
   if(id!==generation)return
   const index=+ref.slice(0,-1),format=ref.slice(-1),key=[scope,t.id,v.rev,index,format].join('/')
   try{
     const {src}=await mk('Art',{index,format})
     if(id!==generation)return
     if(thumbs.size>55)thumbs.clear()
     thumbs.set(key,src)
     all('[data-pic="'+ref+'"]').forEach(el=>el.src=src)
   }catch(e){if(id===generation)toast(e.message);break}
 }
}

function cover(x,mini=false){
 const title=x.title||t.title
 return `<div class="poster ${mini?'mini':''}" style="--tone:${parseInt(x.id?.[0]||'0',16)%4*38}deg">
 <div class="sign">${html(profile.name)}</div><b>${html(title)}</b>
 <svg viewBox="0 0 240 178" aria-hidden="true">
 <circle cx="177" cy="42" r="35" fill="#ed8b51"/>
 <path d="M0 78Q60 14 124 65T240 40V178H0" fill="#89c3a8"/><path d="M0 76Q57 45 122 88T240 52V178H0" fill="#348a76"/>
 <path d="M0 95Q60 127 130 102T240 81V178H0" fill="#104c42"/>
 <g stroke="#16483c" stroke-width="2"><path d="M120 128Q59 105 22 112L48 48Q86 46 120 78Q154 50 186 47L218 111Q160 106 120 128" fill="#fffced"/>
 <path d="M120 78V128 M55 57L34 105Q66 103 120 128Q160 101 208 104L182 53" fill="none"/>
 </g><path d="M163 59L156 86L168 78L175 85L177 52" fill="#ec9050"/>
 <path d="M58 70L108 90M54 80L108 99M51 90L108 108M130 91L154 76M130 100L153 86M130 109L186 86" stroke="#73a189" fill="none"/>
 </svg></div>`
}
const platform=()=>v.channels[channel]||{}
const channelButtons=()=>`<div class="actions platforms">${group(channels.map(k=>[k,'●　'+k]),'channel',channel)}</div>`
function platformCard(){
 const x=platform(), ok=x.checked&&!x.stale, file=channel!=='小红书', bound=x.video&&!x.stale
 const movie=bound&&linked?.url&&x.run===linked.run
 const label=x.url?'已登记链接':ok?'已校对':'待校对'
 return `<section class="panel">${cap('平台稿','media','<span class="end">'+T(label,ok?'':'amber')+'</span>')}
 <div class="pad stack">${channelButtons()}<div class="coverbox">${movie?`<video controls playsinline preload="metadata" src="${linked.url+x.format}.mp4"></video>`:cover(x)}
 <small>${movie?(x.format==='V'?'9:16 竖版':'16:9 横版')+' · 回传成片':'3:4 图文 · 封面预览'}</small></div>
 <div class="row"><small>发布标题</small>${B('rewrite','DSH 改写','spark','end calm',!t.text)+B('platform','编辑','edit','calm')}</div><b>${html(x.title||t.title)}</b>
 ${[['发布账号',x.account||'未设置'],['计划时间',x.schedule?.replace('T',' ')||'未排期'],['交付物',file?(bound?(x.format==='H'?'横版视频':'竖版视频'):'待关联成片'):'图文稿']].map(([a,b])=>`<div class="row"><small>${a}</small><strong class="end">${html(b)}</strong></div>`).join('')}
 ${file?bindRow():summary('校对标题、正文和素材后，再准备发布包。')}</div>
 <div class="foot push">${B('tab:schedule','去排期','','end calm')}${ok?B('package','导出发布包','box','primary'):B('platform','校对平台稿','','primary')}</div></section>`
}
function bindRow(){
 const a=links().filter(h=>h.effective==='已回执'&&h.accepted)
 return a.length?a.map(h=>B('bind:'+h.id,platform().video===h.id?'已绑定 · 查看成片':'关联'+(channel==='B 站'?'横版':'竖版')+' · '+html(h.purpose.slice(0,20)),'video','soft block')).join(''):
 B('handoff',letter()?'查看交接进度':'交给视频制作','video','soft block',!t.text)
}
function connections(){
 return `<div class="stack">${links().map(h=>`<div class="flowbox stack"><div class="row"><b>${html(h.purpose)}</b>${T(html(h.effective),'end')}</div>
 <small>有效期至 ${html(h.until)}</small><p>${html(h.receipt||h.reason||h.summary.slice(0,150))}</p>
 ${['已接收','已回执','待接收'].includes(h.effective)?B('visit:'+h.id,'查看视频工程','video','outline'):''}</div>`).join('')||summary('母稿确认后，在这里交接制作要求、查看分镜与成片回执。')}
 ${B('deliver','发起视频交接','send','soft',!t.text)}</div>`
}
function mediaBody(){
 const x=platform(), status=letter()?.effective
 const side=`<section class="panel episodes">${cap('在做的内容','layers',T(tasks().length,'end'))}
 <div class="shelf">${tasks().map(a=>B('task:'+a.id,cover(a,true)+`<span class="stack tight fill"><strong class="clamp">${html(a.title)}</strong><span class="row"><small>${number(a)}</small>${T(html(a.step),'end')}</span></span>`,'','episode left '+(a.id===t.id?'slt':''))).join('')}</div>
 <div class="foot push stack tight"><small>${x.schedule?'计划于 '+html(x.schedule.replace('T',' ')):'本期尚未设置计划时间'}</small>${B('tab:schedule','查看排期','clock','calm')}</div></section>`
 const right=platformCard()
 let center=''
 if(tab==='write'){
   const parts=group(['母稿','分镜','图文','素材'].map(k=>[k,k]),'part',part)
   let text=`<h2>${html(t.title)}</h2><small>${html([t.fields[2]||'口播 + 图文',profile.name,status].filter(Boolean).join('　 ·　 '))}</small>${summary('本期目标　'+(t.fields[0]||'在母稿里补充面向谁、想讲清哪件事。'))}`
   if(part==='母稿')text+=t.text?t.text.split(/\n{2,}/).map((s,i)=>`<div class="para"><b>${html(linked?.shots[i]?.title||('段落 '+pad(i+1)))}</b><p>${html(s)}</p></div>`).join(''):`<div class="blank">${I('edit')}<h3>把灵感写成可朗读的母稿</h3>${B('draft','请 DSH 起草','spark','primary')+B('edit','自己写','edit','outline')}</div>`
   if(part==='图文')text+=`<div class="para"><b>${html(v.channels['小红书']?.title||t.title)}</b><p>${html(v.channels['小红书']?.copy||t.text||'暂无正文')}</p></div>${B('graphic','编辑图文稿','edit','outline')}`
   if(part==='分镜')text+=(linked?.shots||[]).map((s,i)=>`<div class="flowbox"><b>${pad(i+1)}　${html(s.title)}</b>　${T(s.seconds+' 秒')}<p>${html(s.line)}</p></div>`).join('')+connections()
   if(part==='素材')text+=connections()
   center=`<section class="panel">${cap(number(t),'edit',`<span class="end small em">母稿 v${t.rev}</span>${B('handoff',status||'交给视频制作','video','outline',!t.text)}`)}
   <div class="spacious copy stack"><div class="actions">${parts}</div>${text}</div>
   <div class="foot push"><small>${t.text.length} 字 · 本地稿</small>${B('draft','DSH 起草','spark','calm end')}${B('edit','编辑母稿','edit','outline')}</div></section>`
 }else{
   let body=''
   if(tab==='ideas')body=`<h2>${html(t.title)}</h2>${summary(t.fields[0]||'为这条灵感补充一个切入点。')}<p>${html(t.fields[1])}</p><div class="actions">${B('quick:idea','按此选题成片','video','soft')+B('idea','DSH 发散选题','spark','outline')+B('tab:write','开始创作','edit','primary')}</div>`
   if(tab==='library')body=`<h3>来源与授权</h3>${summary(t.fields[1]||'尚未填写依据与授权。')}${B('edit','编辑本期资料','edit','outline')}<h3>视频工程与交付物</h3>${connections()}`
   if(tab==='schedule'||tab==='metrics'){
     const scheduled=calendar.map((x,i)=>{
       if(tab==='metrics'&&!x.url||tab==='schedule'&&!x.schedule)return ''
       const detail=tab==='metrics'?Object.entries(x.stats).map(([w,m])=>w+' 小时 · '+m.text).join(' / '):x.schedule.replace('T',' ')
       return B('calendar:'+i,`<span class="stack tight"><strong>${html(x.channel+' · '+x.account+'　'+x.title)}</strong><small>${html(detail||'待记录数据')}</small></span>`,'clock','left block')
     }).join('')
     body=(scheduled?'<div class="flowbox stack tight"><h4>本频道 · '+(tab==='metrics'?'发布记录':'全部排期')+'</h4>'+scheduled+'</div>':'')+summary(tab==='metrics'?'按平台登记作品链接、观察窗口与实测结果。只记录你填写的数据。':'排期保存在本机。导出后，请手动在对应平台发布。')+channels.map(c=>{
       const a=v.channels[c]||{}
       return `<div class="flowbox stack"><div class="row"><b>${c}</b>${T(a.url?'已登记链接':a.checked?'已校对':'草稿','end')}</div><h3>${html(a.title||t.title)}</h3>
       <p class="faint">${html(tab==='metrics'?(Object.entries(a.stats||{}).map(([w,m])=>w+' 小时 · '+m.text).join(' / ')||a.url||'尚无发布数据'):(a.account||'未选账号')+' · '+(a.schedule?.replace('T',' ')||'未排期'))}</p>
       <div class="actions">${B('configure:'+c,tab==='metrics'?'登记数据':'编辑排期','edit','outline')}${B('export:'+c,'导出发布包','box','soft',!a.checked)}</div></div>`
     }).join('')+summary('复盘问题　'+(t.fields[3]||'本期希望验证什么？'))
   }
   center=`<section class="panel">${cap(tabs.media.find(a=>a[0]===tab)[1],'layers',B('tab:write','返回母稿','back','end calm'))}<div class="spacious stack">${body}</div></section>`
 }
 return `<div class="columns">${side+center+right}</div>`
}

const thumb=i=>`<span class="thumb">${img(i)}</span>`
function source(i){
 const s=v.shots[i],imported=v.files[i]
 if(imported&&(/\.(mov|mp4)$/i.test(imported)||s.generator!=='svd'))return '本机素材'
 if(s.generator==='svd')return imported?'导入图 → SVD':'SDXL → SVD'
 return s.generator==='sdxl'?'SDXL 文生图':'绘图 · '+art[s.op]
}
function generatedInfo(i){
 const s=v.shots[i],g=v.report?.generation?.[i]||v.stills?.[i]
 if(!s.prompt)return ''
 const receipt=g?.video||g?.image
 return `<details class="engine-info"><summary>${receipt?.prompt_id?'生成参数与回执':'画面提示与参数'}</summary>
 <p>${html(s.prompt)}</p><small>种子 ${s.seed}　运动强度 ${s.bucket}${s.take?'　取用 '+s.take.join('% – ')+'%':''}</small>
 ${g?Object.values(g).map(x=>`<div class="small">${html(x.model)} · ${x.frames} 帧 · ${x.cached?'复用':'生成'}<br>${html(x.prompt_id||'本机素材')}</div>`).join(''):''}</details>`
}
function engines(){
 const e=v.engines||{}
 return `<div class="stack tight flowbox"><b>生成与对齐</b>
 ${[['comfy','ComfyUI · 本机 '+e.port],['sdxl','SDXL Lightning'],['svd','Stable Video Diffusion XT'],['tts','Qwen3-TTS · MLX 8-bit'],['whisperx','WhisperX · 中文']].map(([key,label])=>`<div class="row"><small>${html(label)}</small>${T(e[key]?'已安装':'未就绪',e[key]?'end':'end amber')}</div>`).join('')}
 </div>`
}
function reviewCues(){
 const cues=v.report?.cueList
 if(!cues)return v.shots.map((s,i)=>B('jump:'+i,`<span class="num">${tc(start(i))}</span> ${html(s.line)}`,'','left block')).join('')
 return cues.map((c,i)=>B('cue:'+i,`<span class="num">${frameTime(c.start)} – ${frameTime(c.end)}</span><span>${html(c.line)}</span>`,'','left block cue')).join('')
}
function shotsBox(){
 return `<section class="panel shots">${cap('分镜','',T(pad(v.shots.length))+B('tab:plan','脚本','list','end calm'))}
 <div class="shotlist">${v.shots.map((s,i)=>B('jump:'+i,thumb(i)+`<span class="fill"><strong class="ellipsis"><span class="idx">${pad(i+1)}</span>　${html(s.title)}</strong><small>${span(i)}</small><small>${source(i)} ${s.locked?I('lock'):''}</small></span>`,'','shot '+(i===idx?'picked':''))).join('')}</div>
 <div class="foot push">${stillsButton()+B('tab:assets','制作素材','layers','calm fill')}</div></section>`
}
function frameLabel(){
 if(v.files[idx])return '导入素材'
 if(v.stills?.[idx]||v.rushes?.[idx]?.image)return 'SDXL · 真实首帧'
 return v.shots[idx]?.generator?'构图草图 · 尚未生成':'静帧'
}
function stillsButton(){
 if(!['draft','error'].includes(v.phase)||!v.shots.some((s,i)=>s.generator&&!v.files[i]))return ''
 return B('stills','仅生成首帧','img','soft')
}
function viewer(){
 const canPlay=!!v.url&&!v.stale
 return `<section class="panel viewer">${cap(canPlay?(v.phase==='proof'?'样片预览':'成片预览'):'分镜预演','',`<small>${count()} 秒 · 30 fps</small><div class="toggle end">${B('fmt:H','16:9','',fmt==='H'?'active':'')+B('fmt:V','9:16','',fmt==='V'?'active':'')}</div>${B('full','','safe','square',false,'放大预览')}`)}
 <div class="stage">${canPlay?`<video id="movie" preload="auto" playsinline poster="${v.url+fmt}0.png" src="${v.url+fmt}.mp4"></video>`:
 `<div class="screen ${fmt==='V'?'vert':''}">${img(idx,fmt)}<div class="caption">${html(v.shots[idx].line.slice(0,13))}</div></div><span class="stamp">镜头 ${pad(idx+1)}　·　${v.phase==='running'?'正在制作':frameLabel()}</span>`}
 </div><div class="transport"><span class="num"><b id="time">${tc(pos)}</b> / ${tc(count())}</span>
 <div class="row">${B('prev','','prev','square',false,'上一镜')+B(canPlay?'play':'shot:'+idx,'',canPlay?'play':'edit','primary player',!canPlay&&frozen(),canPlay?'播放或暂停':'编辑本镜')+B('next','','next','square',false,'下一镜')}</div>
 ${B('script','字幕','cc','calm')}</div></section>`
}
function timeline(){
 const s=v.shots[idx],secs=count(),n=Math.min(9,secs)
 const clips=(kind,fn)=>`<div class="strips ${kind}" style="grid-template-columns:${v.shots.map(s=>s.seconds+'fr').join(' ')}">${v.shots.map((x,i)=>B('jump:'+i,fn(x,i),'','clip',false,'跳到第 '+(i+1)+' 镜')).join('')}</div>`
 return `<section class="panel timeline">${cap('时间轴','layers',`<small id="which"></small>${B('lock',s.locked?'解锁本镜':'锁定本镜','lock','end',frozen())+B('changeShot','编辑本镜','edit','calm',frozen()||s.locked)}`)}
 <div class="tracks"><span class="tracklabel">${I('clock')}秒</span><div class="ticks">${Array.from({length:n+1},(_,i)=>`<small style="left:${100*i/n}%">${pad(Math.round(i*secs/n))}</small>`).join('')}<input type="range" id="seek" aria-label="时间轴，秒" min="0" max="${secs}" value="${pos}" step="0.1"><i class="needle"></i></div>
 <span class="tracklabel">${I('film')}画面</span>${clips('film',(x,i)=>img(i)+'<strong>'+pad(i+1)+'</strong>')}
 <span class="tracklabel">${I('cc')}字幕</span>${clips('subs',x=>html(x.line))}
 <span class="tracklabel">${I('sound')}口播</span>${v.files.voice?clips('sound',(x,i)=>wave(i)):B(v.engines.tts?'narrate':'upload:voice',v.engines.tts?'本机自动配音　·　Qwen3-TTS':'导入口播音轨','sound','block soft',frozen())}</div></section>`
}
function wave(i){
 const p=v.audio?.peaks||[]
 if(!p.length)return '已导入 · '+v.shots[i].seconds+' s'
 const rate=p.length/(v.audio?.length||count())
 const segment=Array.from({length:Math.max(2,Math.round(360*v.shots[i].seconds/count()))},(_,n)=>p[Math.floor((start(i)+n*count()/360)*rate)]||0)
 return `<svg viewBox="0 0 ${segment.length*3} 40" width="100%" height="40" preserveAspectRatio="none" aria-hidden="true">${segment.map((h,j)=>`<path d="M${3*j} ${20-h}v${2*h}" stroke="currentColor" stroke-opacity=".6" stroke-width="1.4"/>`).join('')}</svg>`
}
function director(){
 const s=v.shots[idx], tool=v.steps.at(-1)
 return `<section class="panel director">${cap('DSH 导演','spark',T(v.model?.includes('手动')?'手动':'分镜')+B('tab:tools','调用详情','tool','end calm'))}
 <div class="pad stack"><div class="msg brief">${html(t.handoff?.purpose||t.title)}</div>
 <p>${v.shots.length} 个镜头，共 ${count()} 秒。${v.narration?'本机配音 · '+html(v.narration.speaker)+'。':v.files.voice?'已导入口播。':'可在素材页使用本机配音或录音。'}${v.report?'已核验横版与竖版文件。':'样片与成片均在本机合成。'}</p>
 <div class="flowbox"><div class="row"><b>制作计划</b>${B('tab:plan','查看','arrow','end calm')}</div>
 ${[['list','分镜规划',v.model||'编辑'],['img','生成画面',hasSvd()?'SDXL → SVD XT':generative()?'ComfyUI · SDXL':'StudioArt'],['sound','口播与字幕',v.narration?'Qwen3-TTS'+(v.report?.alignment?' + WhisperX':''):v.report?.alignment?'WhisperX · 中文':v.files.voice?'录音 · SRT':'SRT'],['clap','包装与合成','FFmpeg']].map(([icon,label,info])=>`<div class="row spec">${I(icon)}${label}<small class="end ellipsis">${html(info)}</small></div>`).join('')}
 ${B('tab:tools','查看 9 步工具调用','arrow','block soft')}</div>
 ${v.phase==='running'?summary(tool?.detail||'准备制作…'):''}<div id="focusShot"></div>
 </div><div class="composer">${frozen()?B('tab:review','查看交付信息','shield','soft'):`<div class="actions">${['画面调暖','改为拉远','精简口播'].map(x=>B('hint:'+x,x,'','chip')).join('')}</div>
 <textarea id="instruction" maxlength="1200" placeholder="仅修改当前镜头，例如把便笺换成星轨">${html(hint)}</textarea>
 <div class="row"><small>${s.locked?'本镜已锁定':'发送前可核对'}</small>${B('change','预览修改','send','outline end',s.locked)}</div>`}</div></section>`
}
function reviewBox(){
 const r=v.report
 return `<section class="panel">${cap('审片交付','shield',T(phases[v.phase],'end'))}
 <div class="pad stack">${r?`<b>v${v.version} · ${v.phase==='proof'?'样片':'全高清'} · ${tc(r.duration)}</b>
 ${Object.entries(r.files).map(([f,a])=>`<div class="flowbox stack tight"><strong>${f==='H'?'B 站 · 横版':'抖音 · 竖版'}</strong><small>${a.width} × ${a.height} · ${a.frames} 帧 · ${(a.size/1048576).toFixed(1)} MB</small><small class="num ellipsis">SHA-256　${html(a.sha256)}</small></div>`).join('')}
 ${soundReceipt()}${summary((r.audio?'已检测到音轨':'无声版')+' · '+r.captions+' 条字幕 · 复用 '+r.reused+' 个片段。请实际试听并检查画面。')}
 ${r.alignment?summary('WhisperX '+html(r.alignment.version)+' · '+r.alignment.count+' 字对齐。点击左侧字幕可定位播放。'):''}
 ${!frozen()?B('proof','调整字幕或重新出样','sync','calm'):''}
 ${v.directory?B('reveal','在访达中查看','box','outline')+'<small>'+html(v.directory)+'</small>':''}`:summary('先制作样片并确认双画幅效果，再从源素材渲染成片。')}
 ${next()}${v.phase==='sent'?summary(t.handoff.receipt):''}
 <h4>制作记录</h4>${v.history.slice(-5).reverse().map(h=>`<small>v${h.version}　${h.final?'成片':'样片'}　${html(h.at.slice(0,16).replace('T',' '))}</small>`).join('')||'<small>还没有导出文件</small>'}</div></section>`
}
function rows(assets=false){
 return v.shots.map((s,i)=>`<div class="planShot">${thumb(i)}<div><b>${pad(i+1)}　${html(s.title)}</b>　<small>${span(i)}</small>
 <p>${html(assets?s.visual||s.line:s.line)}</p>
 <small class="em">${source(i)} · ${s.generator==='svd'?'运动 '+s.bucket:motion[s.motion]} ${s.locked?' · 已锁定':''}</small>${generatedInfo(i)}</div>
 <div class="actions">${assets?B('upload:'+i,v.files[i]?'替换':'导入','img','outline',frozen()||s.locked)+(v.files[i]?B('detach:'+i,'移除','','',frozen()||s.locked):''):
 (i?B('up:'+i,'↑','','square',frozen()||s.locked||v.shots[i-1].locked,'将镜头向前移动'):'')+B('shot:'+i,'编辑','edit','outline',frozen()||s.locked)+B('lock:'+i,'',s.locked?'unlock':'lock','square',frozen(),s.locked?'解锁':'锁定')}</div></div>`).join('')
}
function rushes(){
 if(!v.assetUrl||v.stale)return ''
 const clips=Object.values(v.rushes)
 const ready=clips.filter(x=>x.video).length
 const total=v.shots.filter((s,i)=>s.generator==='svd'&&!/\.(mov|mp4)$/i.test(v.files[i]||'')).length
 const status='首帧 '+clips.length+(total&&!v.previewOnly?'　视频 '+ready+' / '+total:'')
 const strip=v.shots.map((s,i)=>{
   const x=v.rushes[i]
   if(!s.generator&&!x)return ''
   const text=x?.video?'片段':x?.image?'首帧':v.files[i]?'导入':'待生成'
   return B('rush:'+i,(x?.image?img(i):'<span></span>')+'<small>'+pad(i+1)+'　'+text+'</small>',x?.video?'play':'','rush',!x?.image,'预览第 '+(i+1)+' 镜'+text)
 }).join('')
 return '<section class="rushes"><div class="row"><strong>逐镜预览</strong><small class="end">'+status+'</small></div><div class="rush-list">'+strip+'</div></section>'
}
function videoBody(){
 if(tab==='tools')return `<div class="pair"><section class="panel">${cap('工具调用','tool',T(v.steps.length+' / 9','end')+B('details','参数与回执','list','calm'))}<div class="pad">
 ${v.autoPlan?summary('DSH · 已生成母稿和 '+v.autoPlan.count+' 镜计划。'+(v.direct?'精渲完成后可在审片交付查看。':'已进入手工编辑。')):''}
 ${rushes()}
 ${stages.map((name,i)=>{const x=v.steps[i];return `<div class="line"><span class="num">${pad(i+1)}</span><b>${name}</b><span class="fill faint live-step">${html(x?.detail||'等待执行')}</span>
 ${T(x?(i===v.steps.length-1&&['running','error'].includes(v.phase)?phases[v.phase]:'完成'):'待执行')}</div>`}).join('')}</div></section>
 <section class="panel">${cap('本机工具','core')}<div class="stack pad">${engines()}${soundReceipt()}${Object.entries(v.tools).map(([k,p])=>`<b>${k}　${T(p?'已找到':'未安装')}</b><small>${html(p||'请检查应用和工具安装目录')}</small>`).join('')}
 ${summary(v.direct?'本机按口播时长编排镜头，直接输出横竖版成片。验收与发布由你决定。':'样片和精渲使用同一批生成素材，画面或音轨变动需要重审。')}${next()}</div></section></div>`
 if(tab==='assets')return `<div class="pair"><section class="panel">${cap('制作素材','img',T(v.shots.length+' 镜','end')+stillsButton())}<div class="pad">${rows(true)||summary('先在制作计划中添加分镜。')}</div></section>
 <section class="panel">${cap('中文配音','sound',T(v.engines.tts?'MLX 已就绪':'模型未安装','end'))}<div class="stack pad">
 ${soundReceipt()||summary(v.files.voice?'已导入口播 · '+v.files.voice:'选用本机音色逐镜生成，或导入自己的录音。')}
 ${B('narrate',v.narration?'更换音色或语速':'本机自动配音','sound','primary',frozen()||!v.shots.length||!v.engines.tts)}
 ${v.voiceUrl?`<audio controls preload="metadata" src="${v.voiceUrl}"></audio>`:''}
 <small>本地 Qwen3-TTS · 可选择三种普通话音色。修改台词、时长或顺序后需重新合成，未改的句子可复用。</small>
 ${B('voiceOrder','Sound 配音单与接收','sound','outline',frozen()||!v.shots.length)}
 <small>Sound 在对话中生成中文干声。接收后可用 WhisperX 对齐本期口播与画面。</small>
 ${B('upload:voice',v.files.voice?'替换口播':'导入口播','sound','outline',frozen())}${v.files.voice?B('detach:voice','移除口播','','',frozen()):''}
 <small>WAV、MP3、M4A、FLAC。画面支持 JPEG、PNG、MP4、MOV。单个文件不超过 512 MB。视频从头裁剪，保留画面，原声静音。</small>
 ${summary('上传或替换素材后，需要重新制作样片。请只使用拥有制作权限的内容。')}${B('tab:cut','返回剪辑台','back','soft')}</div></section></div>`
 if(tab==='review'&&v.shots.length)return `<div class="pair"><div class="stack">${viewer()}<section class="panel">${cap('字幕核对','cc',v.report?.alignment?T('WhisperX · 逐字对齐','end'):'')}<div class="pad cues">${reviewCues()}</div></section></div>${reviewBox()}</div>`
 if(tab==='cut'&&v.shots.length)return `<div class="edit">${shotsBox()+viewer()+timeline()+director()}</div>`
 return `<div class="pair"><section class="panel">${cap('制作计划','list',stillsButton()+`<small>${v.shots.length} 镜 · ${count()} 秒</small>${B('add','＋ 添加分镜','','end outline',frozen()||v.shots.length>=24)}`)}
 <div class="pad">${rows()||`<div class="blank">${I('clap')}<h2>从脚本到第一镜</h2><p class="faint">请 DSH 拆分镜头，或手工填写画面、时长与口播。</p>${B('plan','DSH 拆分镜','spark','primary')}</div>`}</div>
 <div class="foot push">${B('plan','DSH 重新规划','spark','calm',frozen()||v.shots.some(s=>s.locked))}${B('remove','删除末镜','','',frozen()||v.shots.length<=1||v.shots.at(-1)?.locked)}${B('tab:cut','进入剪辑台','arrow','outline end',!v.shots.length)}</div></section>
 <section class="panel">${cap('制作要求','inbox')}<div class="pad stack"><h3>${html(videoName(t))}</h3><p class="pre">${html(t.handoff?.summary||t.text||t.fields[0]||'请补充脚本')}</p>
 ${t.handoff?summary('交接有效期至 '+t.handoff.until):B('edit','编辑脚本','edit','outline',frozen())}
 ${summary('DSH 可规划本机插画、ComfyUI 文生图或图生视频。图生视频会优先使用你导入的图片作为首帧。')}${next()}</div></section></div>`
}

function updateTime(){
 if(!q('#time'))return
 q('#time').textContent=tc(pos)
 if(!q('#which'))return
 const s=v.shots[idx]
 q('#which').textContent='第 '+pad(idx+1)+' 镜　·　'+s.seconds+' 秒'
 q('#seek').value=pos
 q('.needle').style.left=(100*pos/count())+'%'
 all('.shot').forEach((el,i)=>el.classList.toggle('picked',i===idx))
 q('#focusShot').innerHTML=`<div class="row"><b>${pad(idx+1)}　${html(s.title)}</b><small class="end">${span(idx)}</small></div><p class="small">${html(s.visual||s.line)}</p>`
 q('[data-mk="lock"]').innerHTML=I(s.locked?'unlock':'lock')+(s.locked?'解锁本镜':'锁定本镜')
 q('[data-mk="changeShot"]').disabled=frozen()||s.locked
 if(q('[data-mk="change"]'))q('[data-mk="change"]').disabled=s.locked
}
function seek(n,manual=true){
 const old=idx
 pos=Math.min(count(),Math.max(0,n))
 idx=v.shots.findIndex((s,i)=>start(i+1)>pos)
 if(idx<0)idx=v.shots.length-1
 const player=q('#movie')
 if(manual&&player)player.currentTime=pos
 if(old!==idx&&q('.shotlist')){
   const list=q('.shotlist'),node=all('.shot')[idx]
   if(node){
     const d=node.getBoundingClientRect().top-list.getBoundingClientRect().top
     if(d<0||d+node.offsetHeight>list.clientHeight)list.scrollTop+=d-8
   }
 }
 if(!player&&old!==idx&&q('.screen')){
   q('.screen').innerHTML=img(idx,fmt)+'<div class="caption">'+html(v.shots[idx].line.slice(0,13))+'</div>'
   q('.stamp').textContent='镜头 '+pad(idx+1)+' · '+frameLabel()
   q('.transport .player').dataset.mk='shot:'+idx
   loadArt(generation)
 }
 updateTime()
}
function dialog(title,body,submit='',act=null){
 q('#movie')?.pause()
 q('#cvDemo')?.pause()
 q('#cvFilm')?.pause()
 q('audio')?.pause()
 stopSample()
 modal('<div class="stack"><h2>'+html(title)+'</h2>'+body+'</div>',submit,act)
 if($('sampleVoice')){
   $('sampleVoice').onclick=listenSample
   $('speaker').onchange=$('pace').onchange=stopSample
 }
}
const tip=x=>'<p class="tip">'+html(x)+'</p>'
const check=(id,l,yes=false)=>`<label class="row"><input type="checkbox" id="${id}" ${yes?'checked':''}> ${html(l)}</label>`
const speakers={Serena:'Serena · 温柔女声',Vivian:'Vivian · 明亮女声',Uncle_Fu:'Uncle Fu · 醇厚男声'}
const paceOptions=['舒缓 · 0.9×','自然 · 1.0×','轻快 · 1.1×']
const duo=(left,right)=>'<div class="duo">'+left+right+'</div>'
let demoAudio
function stopSample(){
 if(demoAudio){demoAudio.pause();demoAudio=null}
 if($('sampleVoice'))$('sampleVoice').textContent='试听音色'
}
document.getElementById('pop').addEventListener('close',stopSample)
async function listenSample(){
 if(demoAudio)return stopSample()
 const {speaker,pace}=voiceChoice()
 const audio=new Audio('/voice-'+speaker+'.mp3')
 demoAudio=audio
 audio.playbackRate=pace/100
 audio.onended=()=>{if(demoAudio===audio)stopSample()}
 $('sampleVoice').textContent='停止试听'
 try{await audio.play()}
 catch(e){if(demoAudio===audio){stopSample();toast('无法播放音色示例。')}}
}
function voiceFields(x={}){
 return duo(select('speaker','本地音色',Object.values(speakers),speakers[x.speaker]||speakers.Serena),
            select('pace','语速',paceOptions,paceOptions[[90,100,110].indexOf(x.pace)]||paceOptions[1]))+
   '<div class="row"><button type="button" id="sampleVoice">试听音色</button><small>试着把书里的一个想法，讲给一个没读过它的人。</small></div>'
}
function voiceChoice(){
 return {speaker:Object.keys(speakers)[$('speaker').selectedIndex],pace:[90,100,110][$('pace').selectedIndex]}
}
function quickFilm(fromIdea){
 const source=fromIdea?t:null
 const attach=source&&!source.text&&!source.handoff&&source.step==='选题'&&['待处理','进行中'].includes(source.state)&&!links().length
 const modes={hybrid:'动态开场 · 首镜 SVD，其余 SDXL',sdxl:'摄影图集 · SDXL 文生图',svd:'全片动态 · SDXL + SVD XT',art:'本机插画 · StudioArt'}
 const available=profile.engines
 const preferred=available.comfy&&available.sdxl?(available.svd?'hybrid':'sdxl'):'art'
 const counts=[3,5,7,10]
 const sizes=counts.map(n=>n+' 镜 · 约 '+n*5+' 秒')
 const title=source?.title.slice(0,74)||''
 if(!available.tts||!available.whisperx)return dialog('一键成片 · 本机工具',tip('需要 Qwen3-TTS 和 WhisperX 中文对齐环境。请检查 ~/.local/share/symbio-studio 下的 voice-env、qwen3-tts、align-env 和 mandarin。'))
 dialog('DSH 一键成片',field('filmTopic','选题',title,0,'例如，为什么读完一本书，转身就忘？','text',74)+
 field('filmBrief','创作要求（选填）','',2,'读者、例子、画面风格…','text',800)+
 duo(select('filmMode','画面',Object.values(modes),modes[preferred]),select('filmCount','篇幅 · 按录音调整时长',sizes,sizes[1]))+
 voiceFields()+duo(field('filmSeries','栏目名（选填）','',0,'','text',18),field('filmHeading','片头标题',title.slice(0,36),0,'默认使用选题前 36 字','text',36))+
 tip((attach?'沿用原选题时补写本期母稿。改标题会另建一期。':'在当前频道另建一期。')+'DSH 一次写出母稿与分镜。本机完成配音、画面、字幕及横竖版精渲。每个动态镜头可能需要数分钟。'),
 '预览模型输入',async()=>{
   const topic=val('filmTopic'),generator=Object.keys(modes)[$('filmMode').selectedIndex]
   const d={...voiceChoice(),topic,generator,count:counts[$('filmCount').selectedIndex],request:val('filmBrief'),
            series:val('filmSeries'),headline:val('filmHeading')||topic.slice(0,36)}
   if(attach&&topic===source.title)Object.assign(d,ptr(source))
   stopSample()
   const p=await api('makerAutoPreview',d)
   dialog('确认一键成片',routeCard(p.runtime)+'<h3>'+html(topic)+'</h3>'+tip(d.request||'按选题创作，无补充要求。')+
     '<details><summary>完整模型输入与运行指令</summary><pre class="requestText">'+html(p.prompt)+'\n\n'+html(p.instructions)+'</pre></details>'+
     '<b>本机制作 · '+d.count+' 镜 · '+html(modes[generator])+'</b>'+
     '<p>'+html(speakers[d.speaker])+'　'+d.pace/100+'×　·　WhisperX 中文对齐　·　横竖双版 1080p</p>'+
     tip('确认后向上方模型发送一次选题及创作要求，可能消耗额度。'+(d.id?'将补写本期母稿。':'将另建一期。')+'本机直接精渲，保留人工验收，不会发布。'),
     p.runtime.configured?'确认发送并一键制作':'',async()=>{
       const ids=await sending('DSH 正在创作母稿与分镜',()=>api('makerAuto',{...d,approved:true,ticket:p.ticket}))
       selected[String(practice)+'/media']=ids.media
       await go('video',ids.video,'tools')
     })
 })
 let edited=false
 $('filmHeading').oninput=()=>{edited=true}
 $('filmTopic').oninput=()=>{if(!edited)$('filmHeading').value=val('filmTopic').slice(0,36)}
}
function narrate(){
 dialog('本机自动配音',voiceFields(v.narration||v.options)+tip('使用 Qwen3-TTS 逐镜合成普通话，保留镜头原时长。过长的台词会提示调整。修改一句时只重做对应录音。')+
 tip((v.files.voice?'将替换当前口播关联，保留原始文件。':'')+'完成后可试听新音轨。需要重新制作样片。'),'生成并试听',async()=>{
    Object.assign(v,await mk('Narrate',{approved:true,options:voiceChoice()}))
    tab='tools';await open()
 })
}
function soundReceipt(){
 const n=v.narration
 if(!n)return ''
 return '<div class="stack tight flowbox"><div class="row"><b>Qwen3-TTS</b>'+T('本地合成','end')+'</div><small>'+
 html(speakers[n.speaker])+'　'+n.pace/100+'×　·　24 kHz</small><small>'+n.clips.length+' 段 · 复用 '+n.reused+' 段 · 配音用时 '+n.elapsed+' 秒</small>'+
 '<details class="engine-info"><summary>逐镜口播时长</summary>'+n.clips.map(x=>'<div class="row"><small>'+pad(x.shot)+'　'+x.spokenSeconds.toFixed(2)+' s / '+x.seconds+' s</small><small class="end">'+(x.cached?'复用':'合成')+'</small></div>').join('')+'</details></div>'
}
function create(editing=false,value=''){
 if(Content.active())return Content.handle('cvNew')
 const x=editing?t:null,labels=S.scenes[scene].fields
 dialog(video()?(x?'编辑制作脚本':'新建视频工程'):(x?'编辑母稿':'记录灵感'),
 (x&&(links().length||v.shots.length)?tip('更新正文或创作要求后，旧交接或成片会失效。请重新核对。'):'')+
 field('mt','标题',x?.title||value,0,'一句话概括本期选题','text',110)+
 labels.map((l,i)=>field('mf'+i,l,x?.fields[i]||'',i===0?2:0)).join('')+
 field('md',video()?'制作脚本':'母稿（可以稍后再写）',x?.text||'',x?9:4,'','text',40000),'保存到本机',async()=>{
   const text=val('md')
   const saved=await api('save',{...x,scene,identity:profile?.current,title:val('mt'),text,fields:labels.map((_,i)=>val('mf'+i)),state:'进行中',
      step:video()?'选题与证据':text?'母稿':'选题',checks:[],proof:''})
   await go(scene,saved.id,video()?'plan':'write')
 })
}
function choose(){
 const pending=video()?waiting():[]
 const values=[...pending.map(h=>['接收 · '+h.purpose,h.id]),...tasks().map(x=>[x.title+' · '+x.id.slice(-4),x.id]),['＋ 新建','new']]
 dialog(video()?'交接记录与工程':'切换内容',select('pick','选择要打开的内容',values.map(x=>x[0]),values[0][0])+
  pending.map(h=>tip(h.purpose+'　·　'+h.summary.slice(0,110))).join(''),'继续',async()=>{
    const key=values[$('pick').selectedIndex][1]
    if(key==='new')return create()
    if(pending.some(x=>x.id===key))return receive(key)
    await go(scene,key)
 })
}
function deliver(){
 if(!t.text)throw Error('请先写好母稿。')
 const until=new Date(S.today+'T00:00:00Z');until.setUTCDate(until.getUTCDate()+30)
 dialog('交给视频制作',tip('只交接下方摘要和制作要求。接收后再由你确认是否调用 DSH。')+
 (t.text.length>1000?tip('母稿超过 1,000 字，已预填开头部分，请自行整理摘要。'):'')+
 field('ms','授权摘要',t.text.slice(0,1000),8,'','text',1000)+field('mp','制作要求',t.title+' · '+(t.fields[2]||'45 秒横竖版成片与字幕'),2,'','text',300)+
 field('mu','有效期',until.toISOString().slice(0,10),0,'','date'),'发送至视频制作',async()=>{
   const h=await api('deliver',{...ptr(t),to:'video',summary:val('ms'),purpose:val('mp'),until:val('mu')})
   await sync()
   if(h.handoff.status==='待接收')return receive(h.id)
   await go('video',h.id)
 })
}
function receive(id){
 const h=S.letters.find(x=>x.id===id)
 dialog('接收制作任务',tip(h.purpose)+'<p style="white-space:pre-wrap">'+html(h.summary)+'</p>'+tip('有效期至 '+h.until+'，也可稍后在交接记录中接收。'),'接收并打开视频制作',async()=>{
   await api('transition',{...ptr(h),actor:'video',move:'accept'})
   await go('video',h.id,'plan')
 })
}
async function saveShots(shots,model=v.model||'手动编辑'){
 const next=await mk('Plan',{shots,model})
 hint='';tab=tab==='plan'||tab==='assets'?tab:'cut'
 if(next.phase==='draft')pos=next.shots.slice(0,idx).reduce((sum,x)=>sum+x.seconds,0)
 await open()
}
function shot(i){
 const s=v.shots[i]||{title:'',line:'',visual:'',seconds:8,op:'book',motion:'push',palette:'jade'}
 const opts=(id,l,dict)=>select(id,l,Object.values(dict),dict[s[id]])
 const key=(id,dict)=>Object.keys(dict)[$(id).selectedIndex]
 const framing=['H','V'].map(f=>{
   const coords=s.framing?.[f]||[100,50,50]
   return '<b>'+(f==='H'?'横版':'竖版')+'</b><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">'+
     ['放大 %','横向位置','纵向位置'].map((label,j)=>field('frame'+f+j,label,coords[j],0,'','number')).join('')+'</div>'
 }).join('')
 dialog('编辑第 '+pad(i+1)+' 镜',field('titleShot','标题',s.title,0,'','text',22)+field('lineShot','字幕与口播',s.line,3,'','text',100)+
 field('visualShot','画面说明 · 拍摄参考',s.visual,2,'','text',120)+field('durationShot','时长 · 2 至 60 整秒',s.seconds,0,'','number')+
 chooseGenerator(s.generator)+
 '<div id="genFields" class="stack">'+field('genPrompt','SDXL 英文提示 · 描述主体、构图与光线',s.prompt||'',4,'','text',700)+
 field('genSeed','种子 · 0 至 2147483647',s.seed??Math.floor(Math.random()*999999),0,'','number')+
 field('genBucket','SVD 运动强度 · 1 至 255',s.bucket||75,0,'','number')+
 '<details id="takeBox"><summary>选取图生视频片段</summary>'+tip('从生成原片中选用稳定的部分，至少保留 35%。重新补帧到本镜时长，不改变旁白和字幕。对直接导入的视频无效。')+
 field('takeIn','起点 %',s.take?.[0]??0,0,'','number')+field('takeOut','终点 %',s.take?.[1]??100,0,'','number')+'</details></div>'+
 '<details><summary>双画幅取景 · 照片与视频</summary>'+tip('放大 100 至 160%。位置从左到右、从上到下为 0 至 100，50 居中。调整构图会重新剪辑，可复用生成的原片。')+framing+'</details>'+
 opts('op','分镜草图主题',art)+opts('palette','草图色调',colors)+opts('motion','静帧运镜',motion)+tip('修改后需重新出样。导入的视频始终优先。SVD 接收图片或生成首帧，镜头最长 12 秒。'),'保存分镜',async()=>{
   const rows=v.shots.slice()
   rows[i]={title:val('titleShot'),line:val('lineShot'),visual:val('visualShot'),seconds:Number(val('durationShot')),
           op:key('op',art),motion:key('motion',motion),palette:key('palette',colors),locked:false}
   const generator=readGenerator()
   if(generator!=='art')Object.assign(rows[i],{generator,prompt:val('genPrompt'),seed:Number(val('genSeed')),bucket:Number(val('genBucket'))})
   if(generator==='svd')rows[i].take=[Number(val('takeIn')),Number(val('takeOut'))]
   for(const f of ['H','V']){
     const values=[0,1,2].map(j=>Number(val('frame'+f+j)))
     if(values.join()!=='100,50,50')(rows[i].framing??={})[f]=values
   }
   idx=i;await saveShots(rows)
 })
 const toggle=()=>{$('genFields').style.display=readGenerator()==='art'?'none':'grid';$('takeBox').hidden=readGenerator()!=='svd'}
 $('imageGenerator').onchange=toggle;toggle()
}
function ai(mode){
 const local=mode==='change', i=idx
 const label={channel:'改写'+channel+'平台稿',draft:'起草母稿',idea:'发散选题',plan:'拆分镜头',change:'返修第 '+(i+1)+' 镜'}[mode]
 const suggestion=local?hint:video()?'保留口播原文，按段落划分镜头。':profile.style
 const gen=local?v.shots[i].generator:v.shots[0]?.generator||(v.engines?.sdxl&&v.engines?.svd?'svd':'art')
 dialog('DSH · '+label,(video()?chooseGenerator(gen):'')+field('request','本次要求',suggestion,5,'','text',1500)+tip('下一步会显示完整输入，在确认前不会发给模型。'),'预览模型输入',async()=>{
   const d={...ptr(t),mode,request:(local?'只修改第 '+(i+1)+' 镜。':'')+val('request')}
   if(video())d.generator=readGenerator()
   if(mode==='channel')d.channel=channel
   if(local)Object.assign(d,{shots:v.shots,selected:i})
   const p=await api('studioPreview',d)
   dialog('核对 DSH 输入',routeCard(p.runtime)+tip('仅确认后才发送到上方模型，可能消耗额度。素材文件不会上传。')+
     '<pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+html(p.prompt)+'</pre><details><summary>运行指令</summary>'+html(p.instructions)+'</details>',
     p.runtime.configured?'确认发送并'+label:'',async()=>{
       const out=await sending('DSH 正在'+label,()=>api('studioGenerate',{...d,ticket:p.ticket}))
       if(out.shots){
         const lines=out.shots.map((s,n)=>local&&i!==n?'':`<p><b>${pad(n+1)}　${html(s.title)} · ${s.seconds} 秒</b><br>${html(s.line)}<br>${html(s.visual)}<br>${s.prompt?html(generators[s.generator])+' · 强度 '+s.bucket+'<br>'+html(s.prompt):art[s.op]+' / '+colors[s.palette]+' / '+motion[s.motion]}</p>`).join('')
         dialog('核对分镜 · '+out.model,lines+tip(local?'仅应用此镜。确认后，请重新核对口播与镜头时长。':'将替换现有分镜，导入素材按镜号保留。请核对画面与时长。'),'应用到剪辑台',async()=>{
           tab='cut';idx=local?i:0
           await saveShots(out.shots,out.model)
         })
       }else if(mode==='channel'){
         const [title,...lines]=out.text.split('\n')
         platformEdit({title:title.slice(0,110),copy:lines.join('\n').trim()||out.text,checked:false})
       }else if(mode==='idea'){
         const titles=out.text.split('\n').filter(x=>x.trim())
         dialog('备选切入点',select('ideaTitle','新选题',titles,titles[0]),'另存为新选题',()=>create(false,val('ideaTitle')))
       }else dialog('核对母稿 · '+out.model,field('newDraft','可继续调整，保存后更新母稿版本',out.text,12,'','text',40000)+
          (links().length?tip('更改母稿将冻结旧交接。'):''),'保存母稿',async()=>{
           await api('save',{...t,text:val('newDraft'),step:'母稿',state:'进行中',checks:[],proof:''})
           await go('media',t.id,'write')
         })
     })
 })
}
function platformEdit(overrides={}){
 const x={...platform(),...overrides}
 dialog(channel+' · 平台稿',field('channelTitle','发布标题',x.title||t.title,0,'','text',110)+field('channelCopy','平台正文',x.copy??t.text,6,'','text',10000)+
 field('channelAccount','发布账号',x.account||profile.name,0,'','text',80)+field('channelDate','本机排期（可选）',x.schedule||'',0,'','datetime-local')+
 check('channelCheck','已核对平台文案、交付版本和授权',!!x.checked)+
 field('channelUrl','已发布作品链接（可选）',x.url||'',0,'https://','url',600)+select('channelWindow','发布后观察窗口（小时）',['24','72','168'],x.window||'24')+field('channelMetric','播放与反馈',x.metric||'',2,'','text',300)+
 tip('登记链接与指标仅更新本机记录，不会调用发布接口。'),'保存平台稿',async()=>{
  await mk('Channel',{channel,title:val('channelTitle'),copy:val('channelCopy'),account:val('channelAccount'),schedule:val('channelDate'),
    checked:$('channelCheck').checked,window:val('channelWindow'),url:val('channelUrl'),metric:val('channelMetric')})
  await open()
 })
 $('channelWindow').onchange=()=>{$('channelMetric').value=x.stats?.[val('channelWindow')]?.text||''}
 for(const k of ['channelAccount','channelDate','channelTitle','channelCopy'])$(k).oninput=()=>{$('channelCheck').checked=false}
}
function upload(slot){
 const voice=slot==='voice'
 dialog(voice?'导入口播':'替换第 '+(+slot+1)+' 镜画面',`<input type="file" id="mfile" accept="${voice?'.wav,.mp3,.m4a,.flac':'.jpg,.jpeg,.png,.mov,.mp4'}">`+
 tip('复制进本区工程。同一镜头的旧素材将解除关联，样片需要重新生成。'),'导入到工程',async()=>{
  const file=$('mfile').files[0]
  if(!file||file.size>512*1024**2)throw Error('请选择 512 MB 以内的素材。')
  const ext=file.name.split('.').at(-1).toLowerCase().replace(/^jpeg$/,'jpg')
  const headers={'X-Local':document.querySelector('meta[name=local-key]').content}
  Object.entries({...ptr(t),practice:+practice,version:v.rev,slot,ext}).forEach(([k,x])=>headers['X-Maker-'+k]=String(x))
  const r=await fetch('/maker-file',{method:'POST',headers,body:file})
  if(!r.ok)throw Error((await r.json()).error)
  await open()
 })
}
async function voiceOrder(){
 const x=await mk('VoiceOrder')
 dialog('Sound 中文配音单',tip('已在下方目录生成 Sound配音单.json。将它交给对话中的 Sound 生成整段干声，保存为此目录下的「旁白.wav」，再点接收。也可关闭窗口，直接导入录音文件。')+
   field('soundPath','本期配音目录',x.directory)+tip('口播总时长 '+x.brief.seconds+' 秒。接收后需要重新制作样片。')+
   '<pre class="requestText">'+html(x.brief.transcript.map(s=>s.start+' – '+s.end+'　'+s.text).join('\n'))+'</pre>','接收旁白.wav',async()=>{
     await mk('Receive',{order:x.key})
     await open()
   })
}
function render(final){
 const x=v.options||{}
 const movie=generative()
 const local=!!v.engines?.tts
 const alignment=(!!v.files.voice||local)&&v.engines?.whisperx
 const sources=[v.files.voice?(v.narration?'保留当前合成旁白':'保留导入录音'):'无声字幕版','本机自动配音 · Qwen3-TTS']
 const preferred=v.files.voice||!local||(v.report&&!v.report.audio)?0:1
 const sound=local?select('soundSource','口播来源',sources,sources[preferred])+
   '<div class="stack" id="voiceOpts">'+voiceFields(v.narration||x)+tip('按分镜时长逐镜合成，超时会提示调整。新的配音将替换原音轨关联。')+'</div>':''
 const choices=final?tip('沿用已审的画面、字幕和声音。'):(
   sound+(alignment?check('useAlign','WhisperX 中文逐字对齐',x.timing?x.timing==='whisperx':true):tip('按文稿分配字幕。启用 WhisperX 需要已导入录音并安装中文对齐模型。'))+
   check('cinema','使用电影式片头和渐变字幕',x.cinema??movie)+field('series','栏目名（选填）',x.series??'',0,'','text',18)+field('headline','片头标题（留空则不显示）',x.headline??videoName(t).slice(0,36),0,'','text',36))

 dialog(final?'确认样片并精渲':'确认本机制作',tip(v.shots.length+' 镜 · '+count()+' 秒 · '+(final?'1920 × 1080 与 1080 × 1920':'960 × 540 与 540 × 960')+(final?' · '+(v.files.voice?'保留现有口播':'无声字幕版'):''))+
 choices+tip(movie?'本机 ComfyUI 按所选镜头生成素材。本地模型首次运行需等待，图生视频每镜生成 25 帧并运动补帧到 30 fps。':'StudioArt 和 FFmpeg 在本机制作两版 MP4。')+check('rights',final?'我已审看双画幅样片并确认可以制作成片':'我已核对分镜与素材授权，确认生成样片'),
 final?'开始精渲':'制作样片',async()=>{
  const synth=!final&&local&&$('soundSource').selectedIndex===1
  const options=final?{}:{...(synth?voiceChoice():{}),timing:alignment&&(synth||v.files.voice)&&$('useAlign').checked?'whisperx':'script',cinema:$('cinema').checked,headline:val('headline'),series:val('series')}
  await mk('Start',{approved:$('rights').checked,final,options})
  tab='tools';pos=0;idx=0;await open()
 })
 if(!final&&local){
   const toggle=()=>{
     const synth=$('soundSource').selectedIndex===1
     stopSample()
     $('voiceOpts').style.display=synth?'grid':'none'
     if(alignment)$('useAlign').disabled=!synth&&!v.files.voice
   }
   $('soundSource').onchange=toggle;toggle()
 }
}
function accept(){
 dialog('验收本次成片',check('check1','横竖版可播放，画面、时长与版本正确')+check('check2','已核对字幕、试听口播或确认无声版')+
 check('check3','已核对素材授权与交付范围，尚未对外发布')+field('verifyVideo','验收依据与关键时间点','',4,'','text',500),
 '验收并保存记录',async()=>{
   await mk('Accept',{checks:[1,2,3].map(i=>$('check'+i).checked),proof:val('verifyVideo')})
   await sync();await open()
 })
}

// Content projects use their own revisions. Never pass a content ID to quick maker.
const Content=(()=>{
 const names={topic:'选题',interview:'创作访谈',brief:'创作简报',copy:'文案',script:'分镜脚本',selection:'Demo 选段',demo:'Demo 样片',film:'成片'}
 const stages=['research','writing','demo','production','delivered']
 const labels=['选题研究','文案与脚本','Demo 审片','完整制作','已验收']
 const icons=['radar','edit','play','film']
 const gates={topic:'C1',copy:'C2 · 文案',script:'C2 · 脚本',demo:'C3 · Demo',film:'C4 · 成片'}
 const platforms=['B 站','YouTube']
 const key=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
 const text=x=>`<p class="cv-text">${html(x)}</p>`
 const clock=x=>x.slice(5,16).replace('T',' ')
 const pre=x=>`<pre class="requestText">${html(x)}</pre>`
 let session=null
 const active=()=>!!session&&shown&&video()&&session.zone===practice
 const valid=s=>s===session&&active()&&s.id===generation
 const reset=()=>{session=null}
 const call=(s,op,args={})=>{
   if(!valid(s))throw Error('已离开此工程，请重新打开。')
   return api('makerContent'+op,{scene:'video',...args},s.zone)
 }
 function modes(){
   return `<div class="cv-modes" role="group" aria-label="视频制作类型">
    ${B('cvQuick','快速视频制作','clap',active()?'':'cv-on',!active())}
    ${B('cvStart','内容类视频制作','layers',active()?'cv-on':'',active())}</div>`
 }
 const fresh=id=>({zone:practice,id,projects:[],blocked:0,project:null,step:0})
 async function load(id,projectId=session?.project?.projectId,step=3,expectedRev=null){
   const s=session=fresh(id)
   q('.base').innerHTML='<p class="pad">正在读取内容工程…</p>'
   try{
     const [listing,schedule,feed,research]=await Promise.all([call(s,'List'),call(s,'ScheduleGet'),call(s,'ResearchGet',{run:''}),call(s,'Sources').catch(e=>{
       s.researchError=e.message
       return null
     })])
     if(!valid(s))return
     Object.assign(s,{research,schedule,feed,filter:0,focus:feed.run?.topics[0]?.id})
     Object.assign(s,listing)
     const item=s.projects.find(x=>x.projectId===projectId)||(expectedRev==null?s.projects[0]:null)
     if(item)s.project=await call(s,'Open',{projectId:item.projectId})
     if(expectedRev!=null&&s.project?.rev!==expectedRev){
       s.project=null
       toast('工程已变化，请从内容工程列表重新选择。')
     }
     if(valid(s)&&s.project)s.job=await call(s,'JobGet',{projectId:item.projectId})
     follow(s)
     if(!valid(s))return
     s.step=s.project?Math.min(step,stages.indexOf(s.project.stage)):0
     s.browse=!s.project&&!!s.research
     watch(s)
     arm(s)
     draw(s)
   }catch(e){
     if(valid(s))q('.base').innerHTML=`<div class="top">${modes()}</div>${summary(e.message,true)}${B('cvReload','重新读取','sync','outline')}`
   }
 }
 function describe(part,doc){
   if(!doc)return '此版本尚未保存'+names[part]
   if(part==='topic')return [doc.title,doc.angle,tc(doc.seconds)+'　·　'+doc.platforms.join(' / ')].filter(Boolean).join('\n')
   if(part==='brief')return ['观众　'+doc.audience,'核心观点　'+doc.point,'风格　'+doc.style].join('\n')
   if(part==='copy')return doc.blocks?doc.body.split('\n').map((x,i)=>{
     const b=doc.blocks[i]
     return pad(i+1)+'　'+b.chapter+'　·　'+b.kind+(b.locked?'　·　已锁定':'')+
       b.refs.map(n=>' ['+n+']').join('')+'\n'+x
   }).join('\n\n'):doc.body
   if(part==='interview')return [...doc.turns.map((x,i)=>pad(i+1)+'　'+x.question+'\n'+x.answer),
     ...(doc.notes||[]).map(x=>x.title+'\n'+x.url+'\n'+x.note)].join('\n\n')
   if(part==='film')return `${mark(doc.frames)}　·　${doc.width} × ${doc.height}　·　${doc.chapters.length} 章　·　${doc.cues} 条字幕\n样片 v${doc.inputs.demo}　·　文案 v${doc.inputs.copy}　·　脚本 v${doc.inputs.script}\n`+doc.platforms.map(x=>x.name+'　'+x.title+'　·　封面 '+'ABC'[x.cover-1]).join('\n')
   if(part==='demo')return `脚本 v${doc.script}　·　选段 v${doc.selection}\n${mark(doc.frames)}　·　${doc.width} × ${doc.height}　·　${doc.shots} 段镜头　·　${doc.cues} 条字幕\n旁白　${doc.voice}\n配乐　${doc.music||'无配乐'}`
   if(part==='selection')return '脚本 v'+doc.scriptRev+'\n'+rangeText(doc.ranges)
   return doc.shots.map((x,i)=>pad(i+1)+'　'+x.chapter+'　·　'+x.frames+' 帧'+(x.locked?'　·　已锁定':'')+'\n'+x.line+'\n画面　'+x.visual).join('\n\n')+(doc.plan?'\n\n'+planText(doc.plan):'')
 }
 const scopes={popular:'全网热门站点',mixed:'热门与指定来源',only:'仅指定源'}
 function interests(s){
   const pref=s.research?.value
   if(!pref)return summary(s.researchError||'选题配置读取失败。',true)
   return `<section class="panel">${cap('选题研究','radar',B('cvSources','设置','edit','calm end'))}
     <div class="pad stack tight">
       <b>${scopes[pref.mode]} · ${pref.count} 题</b>
       <small>${html(pref.directions.join(' · ')||'不限关注方向')}</small>
       <small>已选 ${s.research.scope.length} 个来源</small>
       <details class="engine-info"><summary>查看来源范围</summary>
       ${s.research.sources.filter(x=>s.research.scope.includes(x.url)).map(x=>`<p>${html(x.kind)} · ${html(x.name)}</p>`).join('')}
       </details>
       ${scheduleCard(s)}
       ${s.feed.run?B('cvResults','查看最近选题','list','outline'):''}
       ${B('cvDeep','Agent 深研选题','spark','primary',s.feed.run?.state==='running'||!s.research.scope.length)}
       ${B('cvStartRun','本地初筛','radar','outline',s.feed.run?.state==='running'||!s.research.scope.length)}
     </div></section>`
 }
 function preferences(s){
   const initial=s.research.value,rev=s.research.rev,options=Object.values(scopes)
   const lines=id=>val(id).split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
   let disabled=initial.disabled
   const read=()=>({mode:Object.keys(scopes)[$('cvScope').selectedIndex],count:Number(val('cvCount')),
     directions:lines('cvDirections'),excluded:lines('cvExcluded'),urls:lines('cvUrls'),disabled})
   let actionId,last
   const save=async()=>{
     const input=read()
     const preview=await call(s,'Inspect',{value:input})
     if(!valid(s))throw Error('请重新打开选题设置。')
     const value=preview.value
     const list=preview.sources.map((x,i)=>`<div>
       ${check('cvEnabled'+i,x.kind+' · '+x.name+(x.eligible?'':'（本次范围外）'),x.enabled)}
       <small>${html(x.url)}</small></div>`).join('')
     const body=tip(scopes[value.mode]+' · '+value.count+' 题。勾选要启用的来源。下列地址仅做离线识别，内容和归属尚未核验。')+
       '<div id="cvCoverage"></div>'+list+'<button type="button" id="cvPrevious">返回编辑</button>'
     const chosen=()=>preview.sources.filter((_,i)=>!$('cvEnabled'+i).checked).map(x=>x.url)
     const scope=()=>preview.sources.filter((x,i)=>$('cvEnabled'+i).checked&&x.eligible).length
     const update=()=>{$('cvCoverage').textContent='本次范围内启用 '+scope()+' 个来源。'+
       (value.mode==='popular'&&value.urls.length?'当前仅使用热门站点，添加的其他来源保存在列表中。':'')}
     dialog('核对信息来源',body,'保存选题设置',async()=>{
       const edited={...value,disabled:chosen()}
       if(last!==JSON.stringify(edited)){last=JSON.stringify(edited);actionId=key()}
       const result=await call(s,'Preferences',{value:edited,rev,actionId})
       if(!valid(s))return
       const schedule=await call(s,'ScheduleGet')
       if(!valid(s))return
       s.research=result
       s.schedule=schedule
       arm(s)
       draw(s)
       toast('选题设置已保存。未启动联网或定时研究。')
     })
     $('cvPrevious').onclick=()=>show({...value,disabled:chosen()})
     preview.sources.forEach((x,i)=>{$('cvEnabled'+i).onchange=update})
     update()
   }
   function show(value){
     disabled=value.disabled
     const body=duo(select('cvScope','探索范围',options,scopes[value.mode]),field('cvCount','每次题数 · 1–30',value.count,0,'10','number'))+
       field('cvDirections','关注方向 · 每行一项',value.directions.join('\n'),3,'人工智能 × 商业模式\n城市与自然','text',5050)+
       field('cvExcluded','排除词 · 每行一项',value.excluded.join('\n'),2,'重复营销','text',5050)+
       field('cvUrls','精确信息源 · 每行一个公开 HTTPS 地址',value.urls.join('\n'),5,'频道、UP 主、榜单、RSS / Atom、站点或文章','text',75050)+
       tip('仅指定源模式不会扩搜。请勿粘贴含私密参数的链接。下一步可预览识别结果、停用或重新启用来源。')
     dialog('选题设置',body,'预览来源',save)
     $('cvUrls').oninput=()=>{if(val('cvUrls').trim()&&!$('cvScope').selectedIndex)$('cvScope').selectedIndex=1}
   }
   show(initial)
 }

 const weekdays=['周一','周二','周三','周四','周五','周六','周日']
 const dailyMode=x=>({codex:'Codex 会话深研',dsh:'DSH 自动深研',local:'本地初筛'})[x.value.editor||'local']
 const scheduleText=x=>x.stale?'范围已变更 · 自动选题已暂停':!x.active?'自动选题已关闭':
   (x.due?'已到时 · 等待执行':'下次 '+x.next.slice(0,16).replace('T',' '))+' · '+x.value.tz
 function scheduleCard(s){
   const x=s.schedule
   return `<hr><small>${x.active?html(dailyMode(x))+' · ':''}${html(scheduleText(x))}</small>
     ${x.last?`<small>上次自动 · ${clock(x.last.started)}　${outcomes[x.last.state]}</small>`:''}
     ${B('cvSchedule','每日计划','clock','outline')}`
 }
 function arm(s,delay=1000){
   clearTimeout(s.tick)
   if(!s.schedule.active||!valid(s))return
   s.tick=setTimeout(async()=>{
     if(!valid(s))return
     try{
       const {run}=await call(s,'ScheduleTick')
       if(!valid(s))return
       let state=await call(s,'ScheduleGet')
       if(!valid(s))return
       const changed=JSON.stringify(s.schedule)!==JSON.stringify(state)
       if(run||changed&&state.last?.id!==s.schedule.last?.id){
         const feed=await call(s,'ResearchGet',{run:''})
         if(state.last?.state==='running'&&feed.run?.id===state.last.id&&feed.run.state!=='running')state=await call(s,'ScheduleGet')
         if(!valid(s))return
         if(!s.feed.run||s.feed.run.id===feed.run?.id||s.feed.history[0]?.id===s.feed.run.id&&!$('pop').open){
           s.feed=feed
           s.filter=0;s.original=false;s.focus=feed.run?.topics[0]?.id
           watch(s)
         }
       }
       s.schedule=state
       if(changed||run)draw(s)
     }catch(e){if(valid(s))toast(e.message)}
     arm(s,60000)
   },delay)
 }
 function scheduleForm(s){
   const prior=s.schedule,config=s.research
   const methods=['Agent 深研并编审 · DSH','仅本地初筛']
   if(prior.active&&prior.value.editor==='codex')return dialog('Codex 公开资料练习计划',
     tip('该计划由绑定的 Codex 会话唤起，仅处理公开热门来源。关闭会停止接受后续结果。')+tip(scheduleText(prior)),
     '停止接收',async()=>{
       const state=await call(s,'ScheduleSet',{value:{...prior.value,enabled:false},rev:config.rev,version:prior.version,approved:true})
       if(valid(s)){s.schedule=state;arm(s);draw(s)}
     })
   const read=()=>({editor:$('cvEditor').selectedIndex?'local':'dsh',enabled:$('cvAuto').checked,tz:val('cvZone'),at:val('cvTime'),
     days:weekdays.flatMap((_,i)=>$('cvDay'+i).checked?[i]:[])})
   function show(v){
     const body=check('cvAuto','开启每日自动选题',v.enabled)+
       select('cvEditor','每天交付',methods,methods[v.editor==='local'||!v.editor&&prior.version>0?1:0])+
       duo(field('cvTime','当地时间',v.at,0,'08:00','time'),field('cvZone','时区',v.tz,0,'Asia/Shanghai','text',64))+
       '<div class="row wrap">'+weekdays.map((day,i)=>check('cvDay'+i,day,v.days.includes(i))).join('')+'</div>'+
       tip(scopeLabel(config.value))+tip('内容工作台打开时自动检查，错过时间会在当天补跑。关闭后没有系统唤醒。调整方向、题数或来源后要重新授权。')
     dialog('每日计划 · '+(s.zone?'练习区':'本机'),body,'核对计划',async()=>{
       const args={value:read(),rev:config.rev,version:prior.version}
       const next=await call(s,'SchedulePreview',args)
       if(!valid(s))return
       const details=next.active?tip(next.value.days.map(i=>weekdays[i]).join('、')+' · '+next.value.at)+
         tip(scheduleText(next))+(next.grant?routeCard(next.runtime)+
         tip('按此范围持续授权。每个执行日最多 2 次模型请求，可能计费。先研究再编审，只有足额通过证据检查的结果才入池。不会自动立项。')+
         tip('仅访问所选来源及其同站公开文章。发送关注方向、标题、来源名、日期、正文节选与本轮研究笔记。每次最多 36000 字符，不发送工程或文件。')+
         '<details><summary>查看系统指令和两次任务指令</summary>'+next.instructions.map(pre).join('')+'</details>':
         tip('仅本地初筛，模型预算为零。全部失败后可重试一次。'))+
         scopeBody(config):tip('关闭后不再自动访问来源。手动生成仍可使用。')
       dialog('核对每日计划',details+tip('更改计划会停止正在进行的自动研究。')+'<button id="cvBackPlan" type="button">返回编辑</button>',
         next.grant?'授权每日研究与编审':next.active?'同意并开启':'确认关闭',async()=>{
           const state=await call(s,'ScheduleSet',{...args,approved:true,...(next.grant?{grant:next.grant}:{})})
           if(!valid(s))return
           s.schedule=state
           arm(s)
           draw(s)
           toast(scheduleText(state))
         })
       $('cvBackPlan').onclick=()=>show(next.value)
     })
   }
   show({...prior.value,enabled:prior.active})
 }

 const outcomes={review_failed:'深研未交付',ready:'已生成',partial:'线索不足',running:'采集中',failed:'采集失败',empty:'暂无匹配',interrupted:'已中断',obsolete:'配置已变更',cancelled:'已取消'}
 const filters=['推荐','收藏','稍后','忽略']
 const factors={interest:'方向',trend:'榜位',freshness:'时效',detail:'摘要',listings:'多站',chinese:'中文',repeat:'近期重复',general:'通用'}
 const scopeLabel=v=>scopes[v.mode]+' · '+v.count+' 题 · '+(v.directions.join(' / ')||'综合热门')
 const scopeBody=c=>tip(scopeLabel(c.value))+pre(c.scope.join('\n'))
 function studyOf(x){
   if(!x.study)return ''
   return `<div class="cv-study"><b>${I('book')}　研究笔记</b>
     <div><strong>正文依据</strong>${text(x.study.finding)}</div>
     <div><strong>证据边界</strong>${text(x.study.limit)}</div>
     <div><strong>选题价值</strong>${text(x.study.why)}</div></div>`
 }
 function sourcesOf(item){
   return item.evidence.map(e=>`<div class="cv-evidence stack tight">
     <small>${html(e.source)}${e.rank?' · 第 '+e.rank+' 位':''} · ${e.readAt?'正文依据':html(e.kind)} · ${clock(e.readAt||e.checked)} 读取</small>
     <a href="${html(e.url)}" target="_blank" rel="noopener noreferrer">${html(e.title)} ↗</a>
     ${e.summary?`<small>${html(e.summary)}</small>`:''}
     <details><summary>查看链接${e.published?' · '+clock(e.published)+' 发布':''}</summary>${html(e.url)}</details>
     </div>`).join('')
 }
 function why(item){
   const scores=Object.entries(item.factors).filter(([,score])=>score).map(([k,x])=>factors[k]+(x>0?' +':' ')+x)
   return `<details class="cv-explain"><summary>初筛 ${item.score} 分 · 查看推荐依据</summary>
     ${item.interests.length?text('匹配方向　'+item.interests.join('、')):''}
     ${text(scores.join('　'))}<small>排序还会平衡来源和类别。多站转载不代表独立核实。</small></details>`
 }
 function topicsPanel(s,r){
   const items=s.original?r.initial:r.topics
   const controls=filters.map((f,i)=>B('cvFilter:'+i,f,'',s.filter===i?'picked':'calm')).join('')
   const list=items.map((x,i)=>{
     const mark=r.marks[x.id]
     if(!s.original&&(s.filter?mark!==filters[s.filter]:mark==='忽略'))return ''
     const picked=x.id===s.focus
     const label=`<span class="num">${pad(i+1)}</span><span class="stack tight"><b>${html(x.title)}</b>
       <small>${html(x.category)} · ${tc(x.seconds)} · ${html(x.evidence[0].source)}${mark?'　'+mark:''}</small></span>`
     const tools=s.original?tip('初筛版本仅供对照。切换到编审版可以立项。'):`<div class="row wrap">
       ${filters.slice(1).map((m,j)=>B('cvMark:'+(j+1),mark===m?'取消'+m:m,'',mark===m?'picked':'outline')).join('')}
       ${B('cvPick','以此立项','arrow','primary end')}</div>`
     return `<section class="cv-row${picked?' expanded':''}">
       ${B('cvFocus:'+x.id,label,'','cv-choice')}
       ${picked?`<div class="cv-detail stack">${x.hook?`<b class="em">“${html(x.hook)}”</b>`:''}
       ${text(x.angle)}${studyOf(x)}${x.visual?text('画面　'+x.visual):''}${text('待核实　'+x.question)}
       ${why(x)}${sourcesOf(x)}${tools}</div>`:''}</section>`
   }).join('')
   const swap=r.initial?B('cvVersion',s.original?'看编审版':'对照初筛','layers','soft'):
     B('cvPitch','DSH 编审','spark','soft')+B('cvExchange','导入编审','inbox','outline')
   return `<div class="foot">${s.original?T('只读 · 初筛'):controls}<span class="end"></span>${swap}</div>
     ${list||'<div class="pad">这个分组暂时没有选题。</div>'}`
 }
 function coverage(r){
   if(!r)return record(null)
   const ok=r.reports.filter(x=>x.status==='ok').length
   const counts=r.counts
   return `<aside class="panel">${cap('本轮来源','chart',T(ok+' / '+r.scope.length,'end grey'))}
     <div class="pad stack"><small>${html(scopeLabel(r.value))}</small>
     ${counts?`<b>${counts.raw} 条线索</b><small>合并 ${counts.duplicate} · 过滤 ${counts.filtered+counts.excluded} · 方向不符 ${counts.unrelated}</small>`:''}
     ${r.reports.map(x=>`<details class="cv-report"><summary>${html(x.name)} <span class="${x.status==='ok'?'em':'bad'}">${x.status==='ok'?x.count+' 条':'未取得'}</span></summary>
       <small>${html(x.reason||'本轮已读取')}<br>${html(x.url)}</small></details>`).join('')}
     <small>仅依据已取得的公开内容，热度与排名随时间变化。</small></div></aside>`
 }
 function results(s){
   const r=s.feed?.run
   if(!r)return `<section class="panel welcome">${I('radar')}<h2>从今天的热点里选一期</h2>
     <p class="faint">添加关注方向、频道或站点，也可以直接探索综合热门。</p>
     ${B('cvDeep','深研 '+s.research.value.count+' 个选题','spark','primary')}</section>`
   const running=r.state==='running'
   const progress={reading:'正在阅读正文',researching:'正在研究与对照',editing:'正在编审选题'}
   const title=running?(progress[r.phase]||'已检查 '+r.reports.length+' / '+r.scope.length+' 个来源'):outcomes[r.state]+' · '+r.topics.length+' / '+r.value.count+' 题'
   return `<article class="panel">${cap(title,'radar',B('cvRounds','往期','clock','end outline'))}
      <div class="pad stack tight"><small>${clock(r.started)} · ${r.day?'每日自动':'手动生成'} · ${r.method||outcomes[r.state]}${r.editor?' · '+html(r.editor):''}</small>
      ${r.progress?`<small>正文读取 ${r.progress.read} / ${r.progress.attempts} 页${r.edition?' · 选题引用 '+r.topics.reduce((n,x)=>n+x.evidence.filter(e=>e.readAt).length,0)+' 页':''}${r.sent?' · 模型请求 '+r.sent+' 次':''}</small>`:''}
      ${r.rev!==s.research.rev?summary('这是之前设置下的记录，重新生成可使用新设置。'):''}
      ${running?B('cvCancelRun','停止本轮','close','outline'):''}
      ${r.error?summary(r.error,true):''}
      ${['failed','partial','empty'].includes(r.state)?summary('未凑足目标题数。请检查来源状态、关注方向或排除词，再试一次。'):''}</div>
      ${r.topics.length?topicsPanel(s,r):''}</article>`
 }
 function watch(s){
   clearTimeout(s.timer)
   const run=s.feed?.run
   if(run?.state!=='running')return
   s.timer=setTimeout(async()=>{
     if(!valid(s)||s.feed.run!==run)return
     try{
       const feed=await call(s,'ResearchGet',{run:run.id})
       if(!valid(s)||s.feed.run!==run)return
       s.feed=feed
       if(feed.run.day&&feed.run.state!=='running')arm(s)
       if(feed.run.topics.length)s.focus=feed.run.topics[0].id
       draw(s)
       watch(s)
     }catch(e){if(valid(s))toast(e.message+' 请重新读取进度。')}
   },850)
 }
 function browse(s,feed){
   if(!valid(s))return
   Object.assign(s,{feed,browse:true,reels:null,step:0,filter:0,original:false,focus:feed.run?.topics[0]?.id})
   draw(s)
   watch(s)
 }
 function startRun(s){
   const config=s.research,actionId=key()
   dialog('本次选题研究',tip('仅访问下列公开来源，不登录，不发送给模型。结果保存在'+(s.zone?'练习区':'本机')+'。来源受限时会标明缺口。')+
     scopeBody(config),'开始生成',async()=>browse(s,await call(s,'ResearchStart',{approved:true,rev:config.rev,actionId})))
 }
 function editions(s){
   const history=s.feed.history
   const list=history.map((x,i)=>pad(i+1)+'　'+x.started.slice(0,19).replace('T',' ')+'　'+outcomes[x.state]+' · 设置 v'+x.rev)
   dialog('最近 50 轮选题',select('cvRounds','研究记录',list,list[history.findIndex(x=>x.id===s.feed.run.id)]),'查看本轮',
     async()=>browse(s,await call(s,'ResearchGet',{run:history[$('cvRounds').selectedIndex].id})))
 }
 async function pitch(s,exchange){
   const r=s.feed.run,args={run:r.id,edition:r.edition||0}
   const preview=await call(s,exchange?'PitchPacket':'PitchPreview',args)
   if(!valid(s))return
   const verify=choices=>{
     if(!Array.isArray(choices)||choices.length!==r.topics.length||choices.some(x=>!x?.title))throw Error('请核对编审回复的题数和格式。')
     dialog('核对编审结果',tip('保存后可对照原始初筛。每轮只能保存一次，立项后仍需确认选题。')+
       choices.map(x=>'<b>'+html(x.title)+'</b>'+pre([x.hook,x.angle,x.visual,x.question].join('\n'))).join(''),
       '保存编审版',async()=>browse(s,await call(s,'PitchApply',{...args,choices})))
   }
   if(exchange)return dialog('本轮编审材料',tip('将下方材料复制给你选定的 Agent，再粘贴返回的 JSON 数组。包含关注方向和公开摘要，请先检查。')+
     pre(preview.prompt)+field('cvReply','编审回复','',8,'[ … ]','text',90000),'预览选题',()=>verify(JSON.parse(val('cvReply'))))
   const ok=preview.runtime.configured&&preview.ticket
   dialog('核对选题编审输入',routeCard(preview.runtime)+tip('确认后才向模型发送以下材料，可能消耗额度。')+
     pre(preview.prompt)+'<details><summary>运行指令</summary>'+pre(preview.instructions)+'</details>',ok?'确认发送':'',async()=>{
       const result=await sending('选题编审',()=>call(s,'PitchGenerate',{...args,ticket:preview.ticket}))
       if(valid(s)&&$('pop').open)verify(result.choices)
     })
 }
 async function researchAction(s,a,k){
   const r=s.feed?.run
   if(a==='cvDeep'){
     const args={rev:s.research.rev,actionId:key()}
     const plan=await call(s,'ResearchDeepPreview',args)
     if(!valid(s))return
     return dialog('仅本次 · Agent 深研与编审',routeCard(plan.runtime)+
       tip('访问下列来源和同站公开正文。最多发送两次模型请求，每次不超过 36,000 字符，可能计费。材料含方向、标题、来源、日期、正文节选及本轮笔记。不启用每日计划，不自动立项。')+
       scopeBody(s.research)+'<details><summary>查看系统与任务指令</summary>'+plan.instructions.map(pre).join('')+'</details>',
       '授权并开始本轮',async()=>browse(s,await call(s,'ResearchDeepStart',{...args,approved:true,grant:plan.grant})))
   }
   if(a==='cvStartRun')return startRun(s)
   if(a==='cvResults')return browse(s,await call(s,'ResearchGet',{run:''}))
   if(a==='cvCancelRun')return browse(s,await call(s,'ResearchCancel',{run:r.id}))
   if(a==='cvRounds')return editions(s)
   if(a==='cvPitch'||a==='cvExchange')return pitch(s,a==='cvExchange')
   if(a==='cvVersion'){s.original=!s.original;s.filter=0;s.focus=(s.original?r.initial:r.topics)[0].id}
   if(a==='cvFilter'){s.filter=Number(k);s.focus=null}
   if(a==='cvFocus')s.focus=s.focus===k?null:k
   if(a==='cvMark'){
     const mark=filters[k]
     const feed=await call(s,'ResearchMark',{run:r.id,item:s.focus,mark:r.marks[s.focus]===mark?'':mark})
     if(!valid(s))return
     s.feed=feed
   }
   if(a==='cvPick'){
     const choice=r.topics.find(x=>x.id===s.focus)
     const [body,read]=form(null,'topic',{...choice,platforms})
     return dialog('以选题新建工程',tip('来源将随选题一起保留，保存后仍需你确认 C1。')+body,'新建工程',
       submit(s,'Pick',()=>({run:r.id,item:choice.id,edition:r.edition||0,value:read()})))
   }
   draw(s)
   if(a==='cvFocus')q('[data-mk="cvFocus:'+k+'"]')?.focus({preventScroll:true})
 }

 function projects(s){
   const items=s.projects.map(x=>B('cvProject:'+x.projectId,
     `<b>${html(x.title)}</b><small>${labels[stages.indexOf(x.stage)]} · v${x.rev}　${clock(x.updated)}</small>`,
     '','cv-project'+(!s.browse&&s.project?.projectId===x.projectId?' picked':''))).join('')
   const available=t&&v?.shots?.length&&!v.stale&&v.phase!=='running'
   return `<aside class="panel">${cap('本地工程','layers',B('cvReload','','sync','end square',false,'重新读取'))}
     <div class="cv-list">${items||'<small>还没有内容工程</small>'}</div>
     ${s.blocked?summary(s.blocked+' 个工程需复核授权或版本，已隐藏。'):''}
     ${available?`<div class="foot stack tight"><small>快速制作 · ${html(videoName(t))}</small>${B('cvImport','预览并另存分镜','inbox','outline block')}</div>`:''}</aside>`
 }
 function record(p,job){
   return `<aside class="panel">${cap('确认记录','shield',p?T('v'+p.rev,'end grey'):'')}
    <div class="cv-record">${Object.entries(gates).map(([k,l])=>{
      const a=p?.approvals[k]
      return `<div class="row"><span class="${a?'em':'faint'}">${I(a?'check':'clock')}</span>
        <div><b>${l}</b><br><small>${a?(a.actor==='agent'?'委托审阅 v':'已确认 v')+a.inputs[k]+' · '+clock(a.at):p?.refs[k]?'v'+p.refs[k]+' 待确认':'待完成'}</small></div></div>`
    }).join('')}</div>${p?`<div class="foot stack tight">${B('cvHistory','版本与恢复','clock','outline block',running(job))}
      ${p.archived?.demo?B('cvReels:demo','历史样片','play','block',running(job)):''}
      ${p.archived?.film?B('cvReels:film','历史成片','film','block',running(job)):''}</div>`:''}</aside>`
 }
 const writerNames={packaging:'策划发布方案',interview:'请 Agent 追问',brief:'整理访谈',copy:'起草文案',script:'编排画面'}
 function references(p){
   return [...(p.research?.evidence||[]).filter(x=>x.readAt),...(p.documents.interview?.notes||[])]
 }
 function cite(p,i){
   const entry=references(p)[i-1]
   return entry?`<a href="${html(entry.url)}" target="_blank" rel="noopener noreferrer">[${i}] ${html(entry.title)} ↗</a>`:''
 }
 function guide(s){
   const p=s.project,d=p.documents,turns=d.interview?.turns||[]
   const label=x=>x.length>40?x.slice(0,39)+'…':x
   const questions=[
     '想到「'+label(p.title)+'」，你希望哪一类观众点开视频？他们现在最想弄清什么？',
     '如果只给「'+label(turns[0]?.answer||'观众')+'」留下一句话，你会怎么回答？请写下你愿意说出口的原话。',
     '你想怎样开场？希望整期视频听起来像什么？有没有不想用的表达？',
     (p.research?.question?'立项时还有这个疑问「'+label(p.research.question)+'」。':'听到「'+label(turns[1]?.answer||p.title)+'」，有人可能会问依据在哪里。')+'你准备用哪个例子，哪些地方需要明确保留疑问？',
     '换个角度看，什么情况会让你的结论不成立？',
     '视频结束时，你希望观众能做什么？用一句话收尾。'
   ]
   const next=questions[turns.length]
   if(!next)return
   const body=tip('本地提纲 · 使用前面的回答组织问题，不调用模型。可随时改用 Agent 深入追问。')+
     (turns.length?pre('上一轮　'+turns.at(-1).answer):'')+
     field('cvAsk','第 '+(turns.length+1)+' 问',next,3,'','text',600)+
     field('cvRespond','我的回答','',5,'尽量写下你自己的说法…','text',2400)+notice(p,'interview')
   dialog('本地访谈提纲',body,'保存这一轮',submit(s,'Edit',()=>({part:'interview',value:{...d.interview,
     turns:[...turns,{question:val('cvAsk'),answer:val('cvRespond')}]}})))
   $('cvRespond').focus()
 }
 function organize(s,part){
   const p=s.project,d=p.documents,answers=d.interview?.turns.map(x=>x.answer)||[]
   if(part==='brief')return edit(s,part,false,{audience:answers[0],point:answers[1],style:answers[2]},'本地前三轮问答')
   if(part==='copy'){
     const first=p.research?.hook||d.topic.title
     const text=[first,d.brief.point,...answers.slice(3)].filter(Boolean).join('\n')
     return edit(s,part,false,{body:text},'本地访谈摘录，请补充并核对后再录制')
   }
   const shots=buildShots(p).map((x,i)=>{
     const subject=x.line.split(/[，。？！；]/).find(t=>t.length>=4&&t.length<=20)
     return {...x,chapter:d.copy.blocks?.[i]?.chapter||('第 '+(Math.floor(i/4)+1)+' 章'),
       visual:'动态图解 · '+(['轨道','刻度','波形','网络'][i%4])+(subject?'；屏幕字：'+subject:'')}
   })
   return edit(s,'script',false,{shots,plan:{assets:'逐镜动态图解和字幕，可在制作前为单镜指定图片。',
     rights:'使用本地绘制的图解。导入前核对音频与图片使用范围。',budget:'在本机制作，不额外调用外部图像服务。',
     checks:'复核来源、口播长度、断句、屏幕字和字幕。'}},'本地自动分镜')
 }
 function interview(p){
   const {interview:doc,brief}=p.documents
   const turns=doc?.turns||[],notes=doc?.notes||[],refs=references(p)
   const chat=turns.map((x,i)=>`<div class="cv-turn"><small>提问　${pad(i+1)}</small>${text(x.question)}
     <div><small>我的回答</small>${text(x.answer)}</div></div>`).join('')
   const body=chat||text('从一个想讲给谁听的问题开始。可以请 Agent 逐轮追问，也可以在这里记下已有的对话。')
   const action=p.source?'<small>另存的快速工程只在本地编辑，暂未开放模型使用。</small>':
      B('cvWriter:interview',turns.length?'继续追问':'开始访谈','spark','soft',turns.length>=32)
   const library=refs.length||p.research?.study?`<details class="cv-library stack tight">
     <summary>立项研究与补充资料　·　${refs.length} 篇</summary>${p.research?studyOf(p.research):''}
     ${p.research?.question?text('待核实　'+p.research.question):''}
     ${refs.map((x,i)=>`<div class="cv-evidence stack tight">${cite(p,i+1)}
        ${x.note?text(x.note):'<small>立项时已读正文 · '+clock(x.readAt)+'</small>'}</div>`).join('')}
     </details>`:''
   const transcript=`<div class="cv-roll stack" tabindex="0">${body}</div>`
   return `<section class="panel">${cap('创作访谈','core',T(turns.length+' 组问答','end grey'))}
     <div class="cv-paper stack">${library}${brief&&chat?`<details><summary>回看访谈记录</summary>${transcript}</details>`:transcript}</div>
     <div class="foot">${action}${turns.length<6?B('cvGuide','本地提纲','list','outline'):''}${B('cvAppend','记录问答','edit','outline',turns.length>=32)}
     ${doc?B('cvNote','补充资料','book','outline',notes.length>=12)+B('cvEdit:interview','修订记录','edit','outline end'):''}</div></section>`
 }
 async function writer(s,mode){
   const {projectId,rev,epoch}=s.project
   const args={projectId,rev,epoch,mode}
   const result=await call(s,'WriterPreview',args)
   if(!valid(s))return
   const ok=result.runtime.configured&&result.ticket
   const body=routeCard(result.runtime)+tip('本轮仅发送下方材料和运行指令。模型服务可能计费，关闭即可取消。回复供你核对，不自动保存或确认。')+
     pre(result.prompt)+'<details><summary>运行指令</summary>'+pre(result.instructions)+'</details>'
   dialog('核对发送内容 · '+writerNames[mode],body,ok?'确认发送':'',async()=>{
     const response=await sending(writerNames[mode],()=>call(s,'WriterGenerate',{...args,ticket:result.ticket}))
     if(!valid(s)||!$('pop').open)return
     if(mode==='packaging')return make(s,'film',response.suggestion,response.runtime.model||'Agent')
     const doc=mode==='interview'?{...s.project.documents.interview,turns:[...(s.project.documents.interview?.turns||[]),
       {question:response.suggestion.question,answer:''}]}:response.suggestion
     edit(s,mode,false,doc,response.runtime.model||'DSH')
   })
 }
 function card(p,k,body){
   const a=p.approvals[k],version=p.refs[k]
   const state=a?T((a.actor==='agent'?'委托审阅 · v':'已确认 · v')+version):version?T((k==='brief'?'已记录':'待确认')+' · v'+version,'amber'):''
   const canAsk=!p.source&&writerNames[k]&&(k!=='brief'||p.documents.interview)
   const organize={brief:p.documents.interview?.turns.length>=3?'从问答整理':'',copy:'用原话起稿',script:'本地自动分镜'}
   const buttons=(canAsk?B('cvWriter:'+k,writerNames[k],'spark','soft'):'')+
     (!version&&organize[k]?B('cvOrganize:'+k,organize[k],'layers','outline'):'')+
     (k==='copy'&&version&&!p.documents.copy.blocks?B('cvAnnotate','分章标注','book','outline'):'')+
     (version?B('cvEdit:'+k,'编辑','edit','outline'):'')+
     (a||k==='brief'&&version?'':version?B('cvConfirm:'+k,'确认'+names[k],'check','primary'):B('cvEdit:'+k,'编写'+names[k],'edit','primary'))
   return `<section class="panel">${cap(names[k],k==='script'?'clap':'edit',state)}
      <div class="cv-paper stack">${body}</div>${buttons?`<div class="foot"><span class="end"></span>${buttons}</div>`:''}</section>`
 }
 const kinds=['事实','分析','观点','假设','提问']
 const planLabels={assets:'素材与制作方式',rights:'使用权限',budget:'工时与预算',checks:'交付前复核'}
 const planText=plan=>Object.entries(planLabels).map(([k,l])=>l+'　'+plan[k]).join('\n\n')
 function citations(p,b){
   if(!b?.refs.length)return ''
   return `<div class="cv-citations">${b.refs.map(n=>cite(p,n)).join('')}</div>`
 }
 function reading(p){
   const {copy,topic,script}=p.documents
   const lines=copy.body.split('\n'),length=copy.body.replace(/\s/g,'').length
   const pace=length/topic.seconds
   const pacing=pace<2.3?'按目标时长分配将留出较多空白。可补充内容或编辑分镜的帧数。':pace>5?'按目标时长朗读可能过快，建议精简口播或延长分镜。':''
   const stats=`<small>${length} 字符（含标点）　·　计划 ${tc(topic.seconds)}　·　时长以实际配音为准</small>`+(pacing?summary(pacing):'')
   if(!copy.blocks)return stats+text(copy.body)
   const shots=script?.shots||buildShots(p)
   const chapters=[]
   let at=0
   copy.blocks.forEach((b,i)=>{
     if(!i||chapters.at(-1).name!==b.chapter)chapters.push({name:b.chapter,start:at,body:''})
     at+=shots[i].frames
     chapters.at(-1).end=at
     chapters.at(-1).body+=`<div class="cv-shot" id="cvPara-${i}" tabindex="-1">
       <div class="row wrap"><small>${pad(i+1)}　${b.kind}${b.locked?'　·　已锁定':''}</small>
       ${script?B('cvToShot:'+i,'看对应镜头','clap','calm end'):''}</div>
       ${text(lines[i])}${citations(p,b)}</div>`
   })
   const list=chapters.map((c,i)=>`<details class="cv-chapter" ${!i&&!script?'open':''}>
     <summary><b>${pad(i+1)}　${html(c.name)}</b><small>${tc(c.start/30)} – ${tc(c.end/30)}</small></summary>
     ${c.body}</details>`).join('')
   return stats+`<b>视频大纲　·　${chapters.length} 章　·　${lines.length} 段</b>
     <div class="cv-roll" tabindex="0">${list}</div><small>展开章节可逐段审稿。来源、标注和章节名不读入旁白。</small>`
 }
 function annotatedForm(p,doc){
   const lines=doc.body.split('\n')
   const entries=references(p).map((x,i)=>'['+(i+1)+'] '+x.title).join('\n')
   const rows=doc.blocks.map((b,i)=>`<div class="stack"><b>段落 ${pad(i+1)}</b>
     ${field('cvLine'+i,'口播',lines[i],3,'','text',4000)}
     ${duo(field('cvHeading'+i,'章名',b.chapter,0,'','text',120),select('cvKind'+i,'类别',kinds,b.kind))}
     ${field('cvRefs'+i,'来源编号',b.refs.join('、'),0,'事实段必填，多个编号用顿号隔开')}
     ${check('cvLock'+i,'锁定本段',b.locked)}</div>`).join('')
   return [tip('一段对应一镜。锁定段落先取消锁定并保存，下一次再改写。')+pre(entries||'还没有正文依据，可在访谈中补充资料。')+rows,()=>{
     const body=[],blocks=[]
     for(const [i,b] of doc.blocks.entries()){
       const line=val('cvLine'+i)
       if(!line||/[\r\n\u2028\u2029]/.test(line))throw Error('请把第 '+(i+1)+' 段写在一行内。')
       body.push(line)
       blocks.push({chapter:val('cvHeading'+i),kind:val('cvKind'+i),locked:$('cvLock'+i).checked,
         refs:val('cvRefs'+i).split(/[\s、,，]+/).filter(Boolean).map(Number)})
     }
     return {body:body.join('\n'),blocks}
   },()=>doc.blocks.forEach((b,i)=>{
     if(b.locked)for(const k of ['Line','Heading','Kind','Refs'])$('cv'+k+i).disabled=true
   })]
 }
 function storyboard(shots,p=null){
   let at=0
   const rows=shots.map((shot,i)=>{
     const start=at;at+=shot.frames
     return `<div class="cv-shot stack tight" ${p?`id="cvShot-${i}" tabindex="-1"`:''}>
      <div class="row wrap"><small>${pad(i+1)}　${html(shot.chapter)}　·　${frameTime(start)} – ${frameTime(at)}</small>
      ${p?.documents.copy.blocks?B('cvToPara:'+i,'回到原段','back','calm end'):''}
      ${p?B('cvAtShot:'+i,shot.locked?'查看锁定':'改本镜',shot.locked?'lock':'edit','calm'):''}</div>
      ${shot.locked?'<small>已锁定</small>':''}<div class="cv-pair">${text(shot.line)}<div class="cv-direction">${html(shot.visual)}</div></div>
      ${p?citations(p,p.documents.copy.blocks?.[i]):''}</div>`
   }).join('')
   return `<strong>${shots.length} 镜头　·　${frameTime(at)}　·　30 fps</strong><div class="cv-roll" tabindex="0">${rows}</div>`
 }
 const mark=frame=>tc(frame/30)+':'+pad(frame%30)
 const rangeText=ranges=>ranges.map(([a,b])=>mark(a)+' – '+mark(b)).join('\n')
 function parseRanges(){
   const parse=value=>{
     const match=/^(\d{1,4}):([0-5]\d)(?::([0-2]\d))?$/.exec(value)
     if(!match)throw Error('请按 分:秒 或 分:秒:帧 填写，例如 01:10:15。')
     return (+match[1]*60+Number(match[2]))*30+Number(match[3]||0)
   }
   return val('cvRanges').split('\n').filter(x=>x.trim()).map(line=>{
     const pair=line.trim().split(/\s*[-–—]\s*/)
     if(pair.length!==2)throw Error('每行填写一段起止时间，以短横线分隔。')
     return pair.map(parse)
   })
 }
 function selectionForm(p){
   const plan=p.demoPlan
   let at=0,previous
   const chapters=[]
   for(const x of p.documents.script.shots){
     if(previous!==x.chapter)chapters.push({at,name:x.chapter})
     previous=x.chapter
     at+=x.frames
   }
   const body=tip('时码格式为 分:秒:帧，每秒 30 帧，终点帧不计入。每行一个区间，按填写顺序拼接。')+
     select('cvChapter','从章节开始选取',['自定组合',...chapters.map(x=>mark(x.at)+'　'+x.name)],'自定组合')+
     field('cvRanges','正片区间',rangeText(plan.ranges),5,'00:00 – 01:00\n02:00 – 03:00','text',4000)+
     '<p id="cvLength" class="tip" aria-live="polite"></p>'+
     tip('正片共 '+mark(plan.filmFrames)+'。'+(plan.filmFrames<3600?'不足两分钟，按实际长度预览。':'若选择的章节到片尾不足两分钟，请手动补选其他不重复的区间。'))
   return [body,()=>({ranges:parseRanges(),scriptRev:p.refs.script}),()=>{
     function measure(){
       try{
         const sum=parseRanges().reduce((n,[a,b])=>n+b-a,0)
         $('cvLength').textContent='当前已选 '+sum+' 帧，目标 '+plan.frames+' 帧。'
       }catch(e){$('cvLength').textContent=e.message}
     }
     $('cvChapter').onchange=()=>{
       const chapter=chapters[$('cvChapter').selectedIndex-1]
       if(chapter)$('cvRanges').value=rangeText([[chapter.at,Math.min(chapter.at+3600,plan.filmFrames)]])
       measure()
     }
     $('cvRanges').oninput=()=>{$('cvChapter').selectedIndex=0;measure()}
     measure()
   }]
 }
 function shotReceipt(p,d){
   if(!d.mix?.timing)return ''
   const plates=Object.values(d.plates||{})
   const generated=d.mix.director?Object.keys(d.plates||{}).filter(id=>d.mix.director.pictures.some(x=>x.shot===id)).length:
     plates.filter(x=>x.source==='sdxl').length
   const timing=d.mix.timing==='whisperx'?'WhisperX 逐字对齐':'按时长估算'
   return '<details><summary>'+timing+' · '+d.cues+' 条字幕</summary>'+
     text('配图镜头 '+plates.length+' 个，其中本机生成 '+generated+' 个，工程导入 '+(plates.length-generated)+' 个。其余使用动态图解。')+
     text('复用 '+d.mix.reused+' / '+d.mix.segments+' 段画面。对齐依据为混音前的旁白，请听检专名、停顿与尾音。')+'</details>'
 }
 function mediaNotice(missing){
   if(!missing.length)return ''
   const labels={'film.mp4':'成片','captions.srt':'字幕','demo.mp4':'样片','poster.jpg':'样片海报'}
   const names=missing.map(name=>labels[name]||'封面 '+'ABC'[Number(name[0])-1]+(name.endsWith('wide.jpg')?' 16:9':' 4:3'))
   return `<div class="cv-paper stack amber" role="status"><b>本机文件缺失、已变化或无法读取</b>
     <span>${html(names.join('、'))}</span>
     <span>备份 ZIP 只收录工程记录和版本，不含媒体。请将「样片」「成片」子目录按原结构补回本区「内容视频」，保留工程数据库，再重新检查。无副本需重新制作。</span>
     ${B('cvRecheck','重新检查文件','sync','outline')}</div>`
 }
 function demoReview(p){
   const d=p.documents.demo,notes=p.notes||[],approved=p.approvals.demo
   const missing=p.unavailable?.demo||[],offline=missing.includes('demo.mp4')
   const ids=p.documents.script.shots.map(x=>x.id)
   const number=id=>pad(ids.indexOf(id)+1)
   const links=d.cuts.map(c=>B('cvSeek:'+c.at,'镜 '+number(c.shot)+'　'+tc(c.at/30),'','calm')).join('')
   const rows=notes.map(x=>`<div class="cv-shot">
      <div class="row wrap">${B('cvSeek:'+x.start,rangeText([[x.start,x.end]]),'play','soft')}
      <small>镜 ${x.shots.map(number).join('、')}</small></div>${text(x.body)}</div>`).join('')
   return `<section class="panel">${cap('样片审阅','film',T((approved?.actor==='agent'?'委托审阅':approved?'已确认':'待确认')+' · v'+p.refs.demo,'end '+(approved?'':'amber')))}
     ${mediaNotice(missing)}
     ${offline?'':`<video id="cvDemo" controls playsinline preload="metadata" aria-label="Demo 样片" ${missing.includes('poster.jpg')?'':'poster="'+html(p.demoUrl)+'poster.jpg"'} src="${html(p.demoUrl)}demo.mp4"></video>`}
     <div class="foot"><b id="cvDemoTime">00:00:00</b><small> / ${mark(d.frames)}</small>
      <span class="end"></span>${p.previousDemo?B('cvContrast','对照上一版','layers','outline'):''}${approved?'':B('cvNoteAt','在此批注','edit','soft')+B('cvConfirm:demo','确认样片','check','primary')}</div>
     <div class="cv-paper stack tight"><small id="cvMediaInfo">${d.height}p · ${d.fps} fps　/　旁白　${html(d.voice)}　/　${html(d.music||'无配乐')}</small>
      ${shotReceipt(p,d)}<div class="row wrap cv-cuts" aria-label="跳到镜头">${links}</div></div></section>
     <section class="panel">${cap('本版批注','edit',T(notes.length,'end grey'))}
       <div class="cv-paper">${rows||text(approved?'本版没有批注。':'播放到想改的地方，点「在此批注」即可暂停，记录具体时间和修改意见。')}</div>
     </section>`
 }
 function compare(s){
   const p=s.project,old=p.previousDemo,d=p.documents.demo
   const render=(id,rev,url)=>'<div><b>v'+rev+'</b><video style="display:block;width:100%" controls playsinline preload="metadata" id="'+id+'" src="'+html(url)+'demo.mp4"></video></div>'
   const at=demoFrame()
   dialog('样片对照',tip('拖动任一侧进度条即可对齐两版。播放时只试听当前一版。')+
     '<div class="duo">'+render('cvEarlier',old.rev,old.url)+render('cvLater',p.refs.demo,p.demoUrl)+'</div>'+
     tip('本次复用 '+d.mix.reused+' / '+d.mix.segments+' 段画面。旧版批注仅供参考。')+
     old.notes.map(n=>tip(mark(n.start)+'　'+n.body)).join(''))
   const pair=[$('cvEarlier'),$('cvLater')]
   pair.forEach((v,i)=>{
     const other=pair[1-i]
     v.onloadedmetadata=()=>{v.currentTime=at/30}
     v.onplay=()=>other.pause()
     v.onseeked=v.onpause=()=>{
       if(v.paused&&other.paused&&other.readyState>=1&&Math.abs(other.currentTime-v.currentTime)>.025)
         other.currentTime=v.currentTime
     }
   })
   $('pop').addEventListener('close',()=>pair.forEach(v=>v.pause()),{once:true})
 }
 function demoFrame(){
   const player=q('#cvDemo')
   return Math.min(session.project.documents.demo.frames-1,Math.floor(player.currentTime*30+.0001))
 }
 function demoSeek(at){
   const player=q('#cvDemo')
   player.pause()
   player.currentTime=at/30
   player.scrollIntoView({block:'nearest'})
 }
 function demoNote(s){
   const p=s.project
   q('#cvDemo').pause()
   const at=demoFrame()
   dialog('批注样片 · v'+p.refs.demo,
     field('cvRanges','起止时间',rangeText([[at,at+1]]))+
     tip('默认标记当前一帧。可改为一段时间，格式为 分:秒:帧，每秒 30 帧，结束帧不计入。')+
     field('cvMemo','修改意见','',4,'比如旁白停顿长一点，换一张更能看清双手的画面。','text',1200),
     '保存批注',submit(s,'Note',()=>{
       const spans=parseRanges()
       if(spans.length!==1)throw Error('请填写一个时间段。')
       const [[start,end]]=spans
       if(start>=end||end>p.documents.demo.frames)throw Error('请检查起止时间和样片长度。')
       return {version:p.refs.demo,start,end,body:val('cvMemo')}
     }))
   $('cvMemo').focus()
 }
 const versionOf=p=>({projectId:p.projectId,rev:p.rev,epoch:p.epoch})
 const running=job=>['working','stopping'].includes(job?.state)
 function materialStudy(s){
   const p=s.project,refs=references(p),data=p.materials
   if(!refs.length||p.source)return ''
   const rows=data?.rows.map(x=>'<div class="cv-shot stack tight"><b>镜 '+pad(x.index)+'　'+html(x.kind)+'</b>'+
     (x.ref?cite(p,x.ref)+text(x.origin+' · '+x.excerpt):text('无匹配依据，请核对或明确标为示意。'))+'</div>').join('')
   return '<section class="panel">'+cap('逐镜素材研究','book')+'<div class="cv-paper stack">'+
     (data?text('重读正文 '+data.read.length+' 篇 · 补充笔记 '+data.notes.length+' 篇 · 未读到 '+data.failed.length+' 篇')+
       '<details><summary>逐镜候选依据 · '+data.rows.length+' 镜</summary><div class="cv-roll">'+rows+'</div></details>':
       text('按口播段落回查已选来源，在编排画面前核对事实与示意。'))+
     '</div>'+(p.approvals.script?'':'<div class="foot">'+B('cvMaterials','核对素材来源','book','soft')+'</div>')+'</section>'
 }
 function rehearsal(s){
   const {job,project:p}=s
   const last=job?.mode==='rehearse'&&job.rev===p.rev?job:null
   const ready=last?.state==='done'
   return '<section class="panel">'+cap('配音试读','play')+'<div class="cv-paper stack">'+
     text('先测量每段实际时长，按章留出停顿，尽量让两分钟样片停在句末。保存前不会修改分镜。')+
     (ready?text(last.options.voice+'　·　建议全片 '+mark(last.frames.reduce((x,y)=>x+y,0))):'')+
     '</div><div class="foot">'+B('cvRehearse','本机试读排时','play','soft')+
     (ready?B('cvUseTiming','核对建议镜长','edit','primary end'):'')+'</div></section>'
 }
 async function rehearse(s){
   const x=await call(s,'JobSetup',versionOf(s.project))
   if(!valid(s))return
   if(!x.qwen)throw Error('请先安装 Qwen3-TTS，或手动编辑镜长。')
   dialog('试读全部镜头',tip('本机合成整片干声并缓存。保存建议镜长后，首次制作样片会预选本次音色，可再更换。原话和锁定镜头不变。')+
     chooseKey('cvReader','普通话音色',speakers,x.options.voice),'开始本机试读',
     ()=>startJob(s,'rehearse',{voice:selectedKey('cvReader',speakers)}))
 }
 const jobNames={study:'立项追查',story:'创意编导',studyStory:'研究与编导',research:'逐镜素材研究',
   rehearse:'试读排时',director:'Agent 自主制作',pilot:'Agent 独立长片',proof:'包装复校',demo:'制作样片',film:'制作全片',sound:'声音制作',covers:'重做封面',audit:'自动审片'}
 const jobStates={working:'制作中',stopping:'正在停止',cancelled:'已停止',interrupted:'中断',failed:'失败',done:'已完成'}
 const stopped=j=>['cancelled','interrupted','failed'].includes(j?.state)
 const applicable=(j,p)=>(j?.progress?.rev??j?.rev)===p.rev&&(j.progress?.epoch??j.epoch??p.epoch)===p.epoch
 const stamp=t=>t?html(t.slice(11,19)):''
 function runLabel(j){
   const end=j.result||j.progress?.rev
   return html(jobNames[j.mode]||'制作')+' · '+(jobStates[j.state]||'状态未知')+
     (j.rev?'　v'+j.rev:'')+(end&&end!==j.rev?' → v'+end:'')
 }
 function trace(j){
   const data=j.progress
   if(!data)return '<small>这次任务没有分步记录。</small>'
   const rows=(running(j)?[...data.steps].reverse():data.steps).map(x=>{
     const count=x.done==null?'':x.done+(x.total?' / '+x.total:'')+' '+html(x.unit)
     const info=x.reused?' · 复用 '+x.reused:''
     return '<li><time>'+stamp(x.at)+'</time><span>'+html(x.label)+'</span><b>'+
       (x.revision?'v'+x.revision:count)+info+'</b></li>'
   })
   return '<small>'+clock(data.started)+' 开始'+(data.ended?' · '+stamp(data.ended)+' 结束':
     data.interruptedAt?' · '+clock(data.interruptedAt)+' 发现中断':data.updated?' · 最近更新 '+stamp(data.updated):'')+
     '</small>'+(rows.length?'<ol class="cv-trace">'+rows.join('')+'</ol>':'<p class="faint">暂无已记录的制作步骤</p>')
 }
 function live(j){
   const last=j.progress?.steps.at(-1)
   return '<b role="status" id="cvJobState">'+html(j.message)+'</b>'+
     (last?.total?'<label class="cv-meter"><span>'+html(last.label)+' · '+last.done+' / '+last.total+' '+html(last.unit)+
       '</span><progress max="'+last.total+'" value="'+last.done+'"></progress></label>':'')+trace(j)
 }
 function recent(j){
   return (j.recent||[]).map(x=>'<details><summary>'+runLabel(x)+'</summary>'+trace(x)+'</details>').join('')
 }
 function ledger(s){
   const j=s.job,p=s.project
   if(!j?.mode)return ''
   const retry=stopped(j)&&applicable(j,p)
   return '<section class="panel cv-ledger">'+
      '<details id="cvLog"><summary>制作记录　<b>'+runLabel(j)+'</b></summary><div class="stack">'+trace(j)+
      (j.message&&!stopped(j)?text(j.message):'')+recent(j)+'</div></details>'+
      (stopped(j)?'<div class="foot"><span class="fill">'+html(j.message)+(retry?'':' · 工程已更新，本次记录仅供查看')+
        '</span>'+(retry?B('cvRetry','核对并重试','sync','soft'):'')+'</div>':'')+'</section>'
 }
 async function retryJob(s){
   const j=s.job,p=s.project
   const current=await call(s,'JobGet',{projectId:p.projectId})
   if(!valid(s))return
   if(!stopped(j)||current.id!==j.id||!stopped(current)||!applicable(current,p))return load(++generation,p.projectId)
   if(j.mode==='film'||j.mode==='demo')return make(s,j.mode)
   if(j.mode==='story'&&j.study?.key)return writeStory(s)
   if(j.mode==='pilot'&&p.refs.film)return handle('cvAudit')
   const action={proof:'cvProof',pilot:'cvPilot',director:'cvCommission',study:'cvInvestigate',studyStory:'cvInvestigate',story:'cvInvestigate',
      research:'cvMaterials',rehearse:'cvRehearse',sound:'cvSound',covers:'cvRedesign',audit:'cvAudit'}[j.mode]
   if(action)return handle(action)
   throw Error('此任务需从对应阶段重新开始。')
 }
 function livePanel(s){
   const j=s.job
   return '<section class="panel">'+cap(jobNames[j.mode]||'制作','film',T('本机运行中','end'))+
     '<div class="cv-paper stack"><div class="stack" id="cvLive">'+live(j)+'</div>'+
     '<small>可离开此页，请保持应用运行。仅显示本次任务已记录的步骤和实际完成量。</small></div>'+
     '<div class="foot">'+B('cvStop','停止本次制作','close','outline',j.state==='stopping')+
     B('cvReload','重新读取','sync','end')+'</div></section>'+
     (j.recent?.length?'<section class="panel cv-ledger">'+recent(j)+'</section>':'')
 }

 function reelActions(p){
   return '<div class="row wrap">'+(p.refs.film?B('cvReels:film','成片对照','layers','soft'):'')+
     (p.refs.demo?B('cvReels:demo','样片对照','play','outline'):'')+'</div>'
 }
 function reelSelect(r,side){
   const c=r[side],selected=side===r.side
   const active=r.versions.find(v=>v.rev===c.rev)?.active
   const review=c.actor==='agent'?'委托审阅':c.actor==='user'?(r.part==='film'?'本人验收':'本人确认'):
     active?(r.part==='film'?'待本人验收':'待确认'):'无确认记录'
   return '<div class="cv-reel-choice'+(selected?' picked':'')+'"><div class="row">'+
     B('cvSwitch:'+side,(selected?'查看中':'切到')+' v'+c.rev,selected?'check':'play',selected?'primary':'outline',selected)+
     '<select aria-label="'+(side==='left'?'第一版':'第二版')+'" id="cvSelect-'+side+'">'+r.versions.map(v=>
       '<option value="'+v.rev+'" '+(c.rev===v.rev?'selected':'')+' '+(r[side==='left'?'right':'left']?.rev===v.rev?'disabled':'')+
       '>v'+v.rev+' · '+v.kind+(v.active?' · 当前':'')+' · '+clock(v.updated)+'</option>').join('')+'</select></div>'+
     '<small>'+review+' · 文案 v'+c.copy+' · 分镜 v'+c.script+' · '+c.height+'p · '+tc(c.frames/c.fps)+' · '+c.shots+' 镜</small>'+
     '<span>'+html([c.voice,c.music,...(c.events?.length?[c.events.length+' 处环境声']:[])].filter(Boolean).join(' · ')||'无配音或配乐记录')+'</span>'+
     (c.maxMs!=null?'<small>起读偏差　最大 '+c.maxMs+' ms · 平均 '+c.meanMs+' ms</small>':'')+'</div>'
 }
 function sceneList(c){
   const items=c.scenes.map((x,i)=>{
     const pics=x.pictures.map(pic=>(pic.role||'插画')+'选第 '+pic.selected+' 张'+
       (pic.matches.length?' · 匹配分 '+pic.matches.join(' / '):''))
     const meta=[x.kind,x.refs?.length?'依据资料 '+x.refs.join('、'):'',x.tone,x.take?'第 '+x.take+' 遍':''].filter(Boolean)
     return '<div class="cv-shot-link"><div class="row wrap">'+B('cvCue:'+x.at,frameTime(x.at),'play','soft')+
       '<b>'+pad(i+1)+'　'+html(x.title||x.chapter)+'</b></div>'+
       (meta.length?'<small>'+html(meta.join(' · '))+'</small>':'')+
       (pics.length?'<small>'+html(pics.join('　'))+'</small>':'')+
       '<details><summary>原分镜与口播</summary>'+text(x.visual)+text(x.line)+'</details></div>'
   })
   return '<details class="cv-scenes" open><summary>镜头与选材 · v'+c.rev+'　'+items.length+' 段</summary>'+
     items.join('')+'</details>'
 }
 function reelNotes(r){
   const c=r[r.side],other=r[r.side==='right'?'left':'right']
   const note=c.repairs?.length?c:other?.previous===c.rev&&other.repairs?.length?other:null
   return (note?'<div class="stack tight"><b>旁白校时 · v'+note.previous+' → v'+note.rev+'</b>'+
     '<small>点击回听起读偏差，提前一秒播放</small>'+note.repairs.map(x=>
       '<div class="row wrap">'+B('cvCue:'+Math.max(0,x.at-c.fps),frameTime(x.at)+' · 镜 '+x.shot,'play','soft')+
       '<span>字幕 '+x.cue+'　'+x.before+' → '+x.after+' 毫秒</span></div>').join('')+'</div>':'')+
     (c.notes.length?'<div class="stack tight"><b>本版批注 · '+c.notes.length+' 条</b>'+c.notes.map(x=>
       '<div>'+B('cvCue:'+x.start,frameTime(x.start)+' – '+frameTime(x.end),'play','soft')+text(x.body)+'</div>').join('')+'</div>':'')+
     (c.events?.length?'<small>环境声　'+html(c.events.join('、'))+'</small>':'')+
     (c.platforms?.length?'<details><summary>发布文案与封面 · v'+c.rev+'</summary>'+c.platforms.map(x=>
       '<div class="cv-shot-link"><b>'+html(x.name)+' · 封面 '+html('ABC'[x.cover-1])+'</b>'+text(x.title)+
       text(x.description)+text(x.comment)+'</div>').join('')+'</details>':'')+
     (c.read!=null?'<small>本期编导读取 '+c.read+' 篇原文'+(c.matched!=null?' · 匹配 '+c.matched+' 段':'')+'</small>':'')+
     sceneList(c)
 }
 function screening(r){
   const kind=r.part==='film'?'成片':'样片',c=r[r.side]
   const group=same=>r.diff.filter(x=>x[1]===same).map(x=>x[0]).join('、')
   return '<section class="panel cv-screen">'+cap(kind+'版本对照','layers',T('只读','grey')+B('cvReturn','回到工程','back','outline end'))+
     '<div class="cv-paper stack"><div class="cv-reel-pick">'+reelSelect(r,'left')+(r.right?reelSelect(r,'right'):'')+'</div>'+
     (r.more?B('cvReelMore','载入更早版本','clock','outline'):'')+
     (r.right?'<div class="stack tight cv-delta">'+(group(false)?'<b>有变化　'+html(group(false))+'</b>':'')+
       (group(true)?'<small>相同　'+html(group(true))+'</small>':'')+'</div>':'<small>仅有一个制作版本，后续新版本可在这里对照。</small>')+
     '<div class="cv-reel-grid"><div class="stack tight"><video id="cvReplay" playsinline controls preload="metadata" src="'+html(c.url)+'"></video>'+
     '<div class="row wrap"><b class="em" id="cvWatching">正在查看 '+kind+' v'+c.rev+'</b>'+
       (r.right?B('cvSwitch:'+(r.side==='left'?'right':'left'),'切到 v'+r[r.side==='left'?'right':'left'].rev,'sync','soft end'):'')+'</div>'+
     '<small id="cvReplayStatus" role="status">'+(r.right?'切换时保留播放时间。'+
       (r.left.frames!==r.right.frames||r.diff.some(x=>!x[1]&&['分镜','选段'].includes(x[0]))?'两版剪辑可能不同，请按镜头复核。':''):'')+
     '回放不改变工程和验收状态。</small></div><div class="cv-notes stack">'+reelNotes(r)+'</div></div></div></section>'
 }
 function playAt(el,at,playing){
   const seek=()=>{
     if(el!==q('#cvReplay'))return
     el.onloadedmetadata=null
     el.currentTime=Math.max(0,Math.min(at,el.duration-.04))
     if(playing)el.play().catch(e=>{if(e.name!=='AbortError'&&el===q('#cvReplay')&&!el.error)q('#cvReplayStatus').textContent='请点播放继续回听。'})
   }
   if(el.readyState)seek()
   else el.onloadedmetadata=seek
 }
 function switchReel(s,side){
   const video=q('#cvReplay'),r=s.reels
   if(!video||!r?.[side]||side===r.side)return
   const {currentTime,paused,muted,volume,playbackRate}=video
   video.pause()
   s.reelRequest=null
   r.side=side
   draw(s)
   const next=q('#cvReplay')
   next.muted=muted;next.volume=volume;next.playbackRate=playbackRate
   playAt(next,currentTime,!paused)
 }
 function bindReel(s){
   const el=q('#cvReplay')
   if(!el)return
   el.onerror=()=>{
     if(!valid(s)||el!==q('#cvReplay'))return
     const out=q('#cvReplayStatus')
     out.className='bad'
     out.textContent='无法读取此版本。请检查文件或重新打开工程刷新授权。'
   }
   for(const side of ['left','right']){
     const sel=q('#cvSelect-'+side)
     if(sel)sel.onchange=async()=>{
       const r=s.reels,rev=Number(sel.value)
       try{await openReels(s,r.part,side,rev)}
       catch(e){if(valid(s)&&s.reels===r){sel.value=r[side].rev;toast(e.message)}}
     }
   }
 }
 async function openReels(s,part,side='',rev=0){
   const start=s.reels
   const ticket=s.reelRequest=key(),args={...versionOf(s.project),part}
   const ok=()=>valid(s)&&s.reelRequest===ticket&&s.reels===start&&!s.browse&&!running(s.job)
   let list=start
   if(!side||side==='more'){
     const before=side?start.versions.at(-1).rev:s.project.rev+1
     const page=await call(s,'Reels',{...args,before})
     if(!ok())return
     list={...page,versions:[...(side?start.versions:[]),...page.versions]}
   }
   if(!list.versions.length)return toast('此工程还没有可回放的'+names[part]+'。')
   const a=side==='left'?rev:start?.left.rev||list.versions[1]?.rev||list.versions[0].rev
   const b=side==='right'?rev:start?.right?.rev||list.versions[0].rev
   const pair=await call(s,'Compare',{...args,left:a,right:b})
   if(!ok())return
   const current=side==='more'?start.side:side|| (pair.right?'right':'left')
   const time=q('#cvReplay')?.currentTime||0
   s.reels={part,...pair,side:current,versions:list.versions,more:list.more}
   draw(s)
   if(time)playAt(q('#cvReplay'),time,false)
   if(!side)q('.cv-screen').scrollIntoView({block:'start'})
 }

 function producing(s,mode){
   const p=s.project,film=mode==='film',job=s.job
   const retry=job?.mode===mode&&applicable(job,p)&&stopped(job)
   const label=film?'制作完整视频':p.documents.demo?'调整声音与画面':'制作 Demo'
   const entry=film?'已确认样片 v'+p.refs.demo+'。尚未启动全片制作。将按原分镜复用通过审阅的片段，并生成两套简介与六张封面。':
     p.documents.demo?'根据批注选择要返修的镜头。保留旧版供比对，确认新版后再制作全片。':
     '用已确认的文案、分镜和选段生成可播放的样片。可使用本机配音、授权配乐和动态图解，也可以导入录音、配乐或逐镜图片。'
   return '<section class="panel">'+cap(film?'完整制作':p.documents.demo?'返修样片':'样片待制作','clap')+
     '<div class="cv-paper stack">'+text(entry)+'</div><div class="foot">'+
     (film?B('cvStep:2','回看样片','play','outline')+(p.source?'':B('cvWriter:packaging','请 Agent 策划包装','spark','soft')):'')+
     '<span class="end"></span>'+B('cvMake:'+mode,retry?'核对并重试':label,'film','primary')+'</div></section>'
 }
 function follow(s){
   clearTimeout(s.jobTick)
   if(!valid(s)||!running(s.job))return
   const projectId=s.project.projectId,observed=s.job
   s.jobTick=setTimeout(async()=>{
     if(!valid(s))return
     try{
       const current=await call(s,'JobGet',{projectId})
       if(!valid(s)||s.job!==observed)return
       if(current.id!==observed.id)return load(++generation,projectId)
       s.job=current
       if(running(current)){
         if(q('#cvLive')&&(current.message!==observed.message||JSON.stringify(current.progress)!==JSON.stringify(observed.progress)||s.disconnected))
           q('#cvLive').innerHTML=live(current)
         s.disconnected=false
         const stop=q('[data-mk="cvStop"]')
         if(stop)stop.disabled=current.state==='stopping'
         return follow(s)
       }
       if(!s.browse&&['pilot','director','study','story','studyStory','audit'].includes(current.mode)&&!$('pop').open){
         await load(++generation,projectId)
         return toast(current.message)
       }
       if(!s.browse&&current.state==='done'&&!$('pop').open){
         await load(++generation,projectId)
         return toast('制作完成，请审阅新版本。')
       }
       if(!s.browse)draw(s)
       toast(current.state==='done'?'制作完成，请重新读取工程。':current.message)
     }catch(e){
       if(!valid(s)||s.job!==observed)return
       s.disconnected=true
       const el=q('#cvJobState')
       if(el)el.textContent='读取进度失败，正在重试。'+e.message
       follow(s)
     }
   },950)
 }
 async function startJob(s,mode,options){
   const job=await call(s,'JobStart',{...versionOf(s.project),mode,options,approved:true})
   if(!valid(s))return
   s.job=job
   draw(s)
   follow(s)
 }
 async function readFile(s,id,slot){
   const el=$(id),file=el.files[0]
   if(!file)throw Error('请先选择本机文件。')
   let ext=file.name.split('.').at(-1).toLowerCase()
   if(ext==='jpeg')ext='jpg'
   const limit=slot==='image'?32:256
   if(!file.size||file.size>limit*1024*1024)throw Error('请选择非空文件，最大 '+limit+' MB。')
   let upload='',offset=0
   while(offset<file.size){
     if(!valid(s)||!$('pop').open||el!==$(id))throw Error('已离开本次导入。')
     const bytes=new Uint8Array(await file.slice(offset,offset+270000).arrayBuffer())
     let raw=''
     for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192))
     const out=await call(s,'JobUpload',{...versionOf(s.project),rights:true,slot,ext,size:file.size,
       upload,offset,data:btoa(raw)})
     offset=out.offset;upload=out.upload
     if($('cvUpload'))$('cvUpload').textContent='本机导入 '+Math.round(100*offset/file.size)+'%'
   }
   return upload
 }
 const palettes={night:'夜蓝 · 暖橙',paper:'米白 · 朱红',forest:'松绿 · 青柠'}
 const localFile=(id,label,img=false)=>'<label>'+label+'<input id="'+id+'" type="file" accept="'+(img?'.png,.jpg,.jpeg':'.wav,.m4a,.flac,.mp3')+'"></label>'
 const chooseKey=(id,label,rows,value)=>select(id,label,Object.values(rows),rows[value])
 const selectedKey=(id,rows)=>Object.keys(rows)[$(id).selectedIndex]
 function demoOptions(s,setup,o){
   const p=s.project,shots=p.documents.script.shots
   const choices={...(setup.qwen?speakers:{}),...(setup.system?{Tingting:'Tingting · 系统普通话'}:{})}
   const track={'':'纯旁白'}
   for(const name of setup.tracks)track['track:'+name]='授权库 · '+name
   if(/^[a-f0-9]{16}$/.test(o.voice))choices[o.voice]='保留已导入录音'
   if(/^[a-f0-9]{16}$/.test(o.music))track[o.music]='保留已导入配乐'
   choices.file='导入整轨录音';track.file='导入配乐'
   const timing=setup.whisperx?{whisperx:'WhisperX · 按真实录音逐字对齐',estimate:'按时长估算'}:{estimate:'按时长估算'}
   const styles={'':'跟随全片',...palettes}
   const noteIds=new Set((p.notes||[]).flatMap(n=>n.shots))
   const rows=shots.map((shot,i)=>'<details '+(noteIds.has(shot.id)?'open':'')+'><summary>镜 '+pad(i+1)+'　'+
      html(shot.chapter)+(noteIds.has(shot.id)?' · 有批注':'')+(shot.locked?' · 已锁定':'')+'</summary>'+
      tip(shot.visual)+(p.notes||[]).filter(n=>n.shots.includes(shot.id)).map(n=>tip('批注　'+n.body)).join('')+
      chooseKey('cvColor'+i,'本镜配色',styles,o.styles[shot.id]||'')+
      localFile('cvStill'+i,'指定配图（可选）',true)+(o.images[shot.id]?check('cvClear'+i,'移除已导入配图'):'')+'</details>').join('')
   dialog('本机制作 · '+tc(p.demoPlan.frames/30)+' Demo',
     check('cvCinema','导演模式 · 全幅场景、动态推演和场景封面',o.cinema??true)+
     tip('按分镜标注组合场景和图解。指定图片优先，无图片或未选生成时使用本机示意。')+
     (setup.sdxl&&setup.planned.length?check('cvGenerate','允许本机 SDXL 生成未指定的场景 · 全片最多 '+setup.planned.length+' 镜',!!o.generate):
       tip(setup.planned.length?'缺少本机 SDXL，仍可导入已有图片。':'需要自动场景时，在分镜中填写「画型：场景；生成：英文画面描述」。'))+
     chooseKey('cvTiming','字幕时码',timing,o.timing||(setup.whisperx?'whisperx':'estimate'))+
     tip(setup.whisperx?'逐字模式使用本机中文模型，遇到校时失败会停下。长镜头请拆为 90 秒以内。':'本机未安装 WhisperX 中文模型，目前仅可按时长估算。')+
     duo(chooseKey('cvVoices','配音',choices,o.voice),chooseKey('cvMusic','背景音乐',track,o.music))+
     '<div id="cvVoiceFile">'+localFile('cvVoiceIn','完整旁白 · 请对齐全片 '+mark(p.demoPlan.filmFrames))+'</div>'+
     '<div id="cvScoreFile">'+localFile('cvMusicIn','音乐 · 短于全片时循环播放')+'</div>'+
     (setup.tracks.length?'':tip('本区暂无已授权配乐，默认纯旁白，也可导入音乐。'))+
     field('cvGain','配乐增益（−40 至 0 dB，旁白时自动避让）',o.gain,0,'','number')+
     duo(chooseKey('cvStyle','全片配色',palettes,o.style),select('cvResolution','画质',['1080p','720p'],o.height+'p'))+
     '<details '+(noteIds.size?'open':'')+'><summary>逐镜配图与返修 · '+shots.length+' 镜</summary>'+rows+'</details>'+
     tip('在本机处理，录音与图片仅限本工程。返修时会复用未变片段。配乐、配音和画质影响整片。')+
     check('cvAuthorized','我有权使用所选素材，同意按以上设置在本机制作')+'<small id="cvUpload" role="status"></small>',
     '开始制作样片',async()=>{
       if(!$('cvAuthorized').checked)throw Error('请先核对素材和本次制作。')
       const button=$('cvAuthorized')
       const voice=selectedKey('cvVoices',choices),music=selectedKey('cvMusic',track)
       const options={voice,music,cinema:$('cvCinema').checked,generate:!!$('cvGenerate')?.checked,timing:selectedKey('cvTiming',timing),style:selectedKey('cvStyle',palettes),gain:Number(val('cvGain')),
         height:parseInt(val('cvResolution'),10),styles:{},images:{...o.images}}
       const uploads=[]
       for(const [i,shot] of shots.entries()){
         const style=selectedKey('cvColor'+i,styles)
         if(style)options.styles[shot.id]=style
         if($('cvClear'+i)?.checked)delete options.images[shot.id]
         if($('cvStill'+i).files.length)uploads.push([i,shot.id])
       }
       if(voice==='file')options.voice=await readFile(s,'cvVoiceIn','voice')
       if(music==='file')options.music=await readFile(s,'cvMusicIn','music')
       for(const [i,id] of uploads)options.images[id]=await readFile(s,'cvStill'+i,'image')
       if(!valid(s)||!$('pop').open||button!==$('cvAuthorized'))return
       await startJob(s,'demo',options)
     })
   const toggle=()=>{
     if($('cvGenerate')){
       $('cvGenerate').disabled=!$('cvCinema').checked
       if(!$('cvCinema').checked)$('cvGenerate').checked=false
     }
     $('cvVoiceFile').hidden=selectedKey('cvVoices',choices)!=='file'
     $('cvScoreFile').hidden=selectedKey('cvMusic',track)!=='file'
     $('cvGain').disabled=!selectedKey('cvMusic',track)
   }
   $('cvCinema').onchange=$('cvVoices').onchange=$('cvMusic').onchange=toggle
   toggle()
 }
 function filmOptions(s,o,model){
   const p=s.project
   const inputs=platforms.map((name,i)=>{
     const x=o.introductions[name]
     return '<h3>'+html(name)+'</h3>'+duo(field('cvIndex'+i,'使用标题序号',x.index,0,'','number'),
      select('cvArt'+i,'选用封面',['A','B','C'],'ABC'[x.cover-1]))+
      field('cvDesc'+i,'简介 · {chapters} 自动填入实际时间轴',x.description,5,'','text',10000)+
      field('cvComment'+i,'置顶评论',x.comment,2,'','text',1200)
   }).join('')
   dialog('完整视频与发布方案',tip('沿用已确认的样片 v'+p.refs.demo+'，按脚本制作 '+mark(p.demoPlan.filmFrames)+' 全片。'+
      (model?'文案建议来自 '+model+'。':'下面是本机根据口播和章节整理的初稿。')+' 可以先修改再制作。')+
      field('cvTitles','候选标题 · 每行一条，保留 10 至 20 条',o.titles.join('\n'),10,'','text',3800)+
      o.artwork.map((title,i)=>field('cvCover'+i,'封面 '+'ABC'[i]+' · 4:3 与 16:9',title,0,'','text',24)).join('')+
      inputs+check('cvAuthorized','已核对内容与素材授权，同意本机制作，保留最终人工验收'),
      '开始制作全片',async()=>{
        if(!$('cvAuthorized').checked)throw Error('请先核对发布方案与使用范围。')
        const introductions={}
        platforms.forEach((name,i)=>introductions[name]={index:Number(val('cvIndex'+i)),cover:$('cvArt'+i).selectedIndex+1,
          description:val('cvDesc'+i),comment:val('cvComment'+i)})
        await startJob(s,'film',{titles:val('cvTitles').split('\n').map(x=>x.trim()).filter(Boolean),
          artwork:[0,1,2].map(i=>val('cvCover'+i)),introductions})
      })
 }
 async function make(s,mode,suggestion=null,model=''){
   const setup=await call(s,'JobSetup',versionOf(s.project))
   if(!valid(s))return
   if(!setup.graphics||!setup.encoder)throw Error('请检查本机的 '+[!setup.graphics?'Pillow 和中文字体':'',!setup.encoder?'FFmpeg 工具':''].filter(Boolean).join('、'))
   const job=s.job,prior=job?.mode===mode&&job.rev===s.project.rev?job.options:null
   if(mode==='film')return filmOptions(s,suggestion||prior||setup.packaging,model)
   demoOptions(s,setup,prior||setup.options)
 }
 function demoPrep(p){
   const plan=p.demoPlan,saved=p.refs.selection,short=plan.filmFrames<3600
   const rows=plan.segments.map((x,i)=>`<div class="cv-shot stack tight">
       <b>${pad(i+1)}　${html(x.chapter)}</b>
       <small>正片　${mark(x.start)} – ${mark(x.end)}</small>
       <small class="em">样片　${mark(x.output)} – ${mark(x.output+x.end-x.start)}</small></div>`).join('')
   return `<section class="panel">${cap('Demo 选段','film',T(saved?'已保存 · v'+saved:'默认范围','end '+(saved?'':'amber')))}
     <div class="cv-paper stack"><b>脚本 v${p.refs.script} · ${plan.clips} 段镜头 · ${plan.frames} 帧</b>
     ${short?summary('全片不足两分钟，将按实际长度取段。'):''}
     <div class="cv-roll" tabindex="0">${rows}</div>
     ${plan.segments.some(x=>x.partial)?summary('起点或终点落在镜头中间，请在配音对齐后核对语句边界。'):''}</div>
     <div class="foot">${B('cvStep:1','回看脚本','back','outline')}<span class="end"></span>${B('cvEdit:selection',saved?'调整选段':'核对并保存选段','edit','primary')}</div></section>
     ${p.documents.demo||saved?'':`<section class="panel">${cap('样片待制作','play')}<div class="cv-paper">
     ${text('保存选段后，由本机制作端完成配音、画面和混音。样片通过校验后会在此出现。')}</div></section>`}`
 }
 function publication(d,index){
   const x=d.platforms[index]
   return `<div class="cv-paper stack"><div class="row wrap">
     ${d.platforms.map((v,i)=>B('cvChannel:'+i,html(v.name),'',index===i?'soft':'outline',index===i)).join('')}
     <small class="end">已选封面 ${'ABC'[x.cover-1]}</small></div>
     <h2>${html(x.title)}</h2>${text(x.description)}<b>置顶评论建议</b>${text(x.comment)}
     <details><summary>查看 ${d.titles.length} 个候选标题</summary>${text(d.titles.map((t,i)=>pad(i+1)+'　'+t).join('\n'))}</details></div>`
 }
 function coverPlates(p){
   if(!p.practice||p.source||p.approvals.film)return []
   const {film,demo,script}=p.documents
   const ed=demo?.visualEdition||demo?.recipe?.edition
   return (script?.shots||[]).flatMap((v,i)=>{
     const digest=ed?.art?.[v.id]?.sha256
     if(!digest||film?.plates?.[v.id]?.sha256!==digest)return []
     const title=ed.plans?.find(x=>x.shot===v.id)?.title||v.chapter
     return [{id:v.id,name:'第 '+(i+1)+' 镜 · '+title}]
   })
 }
 function redesign(s){
   const p=s.project,d=p.documents.film,plates=coverPlates(p)
   if(plates.length<3)throw Error('当前版本缺少三张可复用的主景。')
   const form=d.covers.map((x,i)=>{
     const pick=plates.find(v=>v.id===d.coverShots?.[i])||plates[i]
     return '<h3>方案 '+'ABC'[i]+'</h3>'+
       select('cvPlate'+i,'使用主景',plates.map(v=>v.name),pick.name)+
       field('cvCaption'+i,'封面文字',x.caption,1,'用空格分行','text',18)
   }).join('')
   dialog('重做两种比例的封面',tip('从本版已用插画中选择三个不同的主景。每条最多 18 字，用空格分成两行或三行。保留原成片和字幕，另存一版待验收的封面。')+form,
     '生成六张封面',()=>startJob(s,'covers',{bundle:d.bundle,
       shots:d.covers.map((x,i)=>plates[$('cvPlate'+i).selectedIndex].id),
       captions:d.covers.map((x,i)=>val('cvCaption'+i).trim())}))
 }
 function editEdition(s){
   const d=s.project.documents.film
   const options=d.covers.map((x,i)=>'ABC'[i]+' · '+x.caption)
   const form=d.platforms.map((x,i)=>'<h3>'+html(x.name)+'</h3>'+
     select('cvArtwork'+i,'封面方案',options,options[x.cover-1])+
     select('cvHeading'+i,'套用候选标题',['自行填写',...d.titles],'自行填写')+
     field('cvHeadline'+i,'发布标题',x.title,2,'','text',180)+
     field('cvIntro'+i,'简介 · 请保留完整章节表',x.description,9,'','text',16000)+
     field('cvPinned'+i,'置顶评论',x.comment,3,'','text',1200)).join('')+
     '<details><summary>校订候选标题</summary>'+field('cvEditTitles','每行一条，保留 10 到 20 条',d.titles.join('\n'),10,'','text',3800)+'</details>'
   dialog('选择封面与编辑发布文案',tip('两个平台可分别选择。保存后生成待验收的新版本，沿用已有视频和字幕。')+form,
     '保存发布方案',submit(s,'Edition',()=>({part:'film',value:{titles:val('cvEditTitles').split(/\r?\n/).map(t=>t.trim()).filter(Boolean),platforms:d.platforms.map((x,i)=>({
       name:x.name,title:val('cvHeadline'+i),cover:$('cvArtwork'+i).selectedIndex+1,
       description:val('cvIntro'+i),comment:val('cvPinned'+i)
     }))}})))
   d.platforms.forEach((x,i)=>{$('cvHeading'+i).onchange=e=>{
     if(e.target.selectedIndex)$('cvHeadline'+i).value=d.titles[e.target.selectedIndex-1]
   }})
 }
 async function exportFilm(s){
   const {projectId,rev,epoch}=s.project
   const out=await call(s,'Export',{projectId,rev,epoch})
   if(valid(s))dialog('已核验交付包',tip('含成片、字幕、六张封面、平台文案、章节、验收记录和文件校验值。原始访谈和独立音轨留在本机。')+
    '<a download="'+html(out.name)+'" href="'+html(out.url)+'">下载 ZIP · '+(out.bytes/1048576).toFixed(1)+' MB</a>')
 }
 async function auditDialog(s){
   const p=s.project,{grant,repair,note}=await call(s,'JobAuditScope',versionOf(p))
   if(!valid(s))return
   const body=tip('核对当前成片 v'+grant.film+' 的每帧缩略图、字幕、逐句混音和整体响度。起读偏差来自本版干声逐字记录。')+
     (repair?check('cvCorrect','允许修正超过 3 帧的起读偏差并复验')+
       tip('只在未锁定镜头内调节停顿。核对原试读和授权素材，使用本机 WhisperX 复测，保留画面、字幕、配乐和环境声。')+
       tip('仅在复验改善时委托复核新样片并保存新成片，保留上一版。最终验收仍由你完成。'):
       tip(note||'本次仅检查，不修改成片。'))+
     tip('技术检查无法判断事实、读音、画面含义或授权。')
   dialog('本机自动审片',body,'开始审片',()=>startJob(s,'audit',
     {grant,repair:repair&&$('cvCorrect')?.checked?repair:null}))
 }
 function auditCard(p,job){
   const f=p.documents.film,repair=f.mix?.repair
   const available=p.practice&&!p.source&&!p.approvals.film
   if(!available&&!repair)return ''
   const current=job?.mode==='audit'&&job.rev===p.rev&&job.options?.grant?.epoch===p.epoch
   const latest=(current||(['pilot','proof'].includes(job?.mode)&&job.result===p.rev&&applicable(job,p)))&&
     job.review?.sha256===f.sha256?job.review:null
   const review=latest||repair?.after
   const stamp=n=>tc(n/30)+'.'+String(Math.round(n%30*1000/30)).padStart(3,'0')
   const row=(x,label)=>'<div class="row wrap">'+B('cvChapterAt:'+x.start,stamp(x.start)+
     (x.shot?'　镜 '+x.shot:''),'play','calm')+text((x.cue?'字幕 '+x.cue+'　':'')+label)+'</div>'
   let body=text('按时间定位画面、字幕与声音提示。可用原试读时，可在锁定画面下局部校时。')
   if(review){
     const timing=review.measured?'核对 '+review.measured+' 条起读记录，最大偏差 '+review.maxMs+' 毫秒。':'本版没有可用的干声起读记录。'
     body='<b id="cvAuditResult" role="status">v'+p.refs.film+' · '+review.issues.length+' 处待复核</b>'+
       text(review.frames+' 帧 · '+review.shots+' 镜 · '+review.cues+' 条字幕 · '+review.lufs+' LUFS · '+review.truePeak+' dBTP')+
       text(timing+'技术检查不代替本人审片。')+
       review.issues.map(x=>row(x,x.message+(x.locked?' · 已锁定':''))).join('')
     if(repair){
       const changes=repair.changes.flatMap(c=>{
         const list=repair.before.issues.filter(x=>x.code==='drift'&&x.shot===c.shot)
         return list.map((x,i)=>{
           const index=c.before.map((v,k)=>v>repair.before.thresholdMs?k:-1).filter(k=>k>=0)[i]
           return row(x,x.ms+' → '+c.after[index]+' 毫秒')
         })
       })
       body+='<b>已复验 · '+repair.changes.length+' 镜局部校时</b>'+changes.join('')+
         text('点时间定位，用下方「听上一版」「听新版」对照。')
     }
   }
   return '<section class="panel">'+cap('自动审片','shield',available?B('cvAudit','审片与复验','play','soft end'):'')+
     '<div class="cv-paper stack">'+body+'</div></section>'
 }
 async function soundDialog(s){
   const p=s.project,grant=await call(s,'JobSoundScope',versionOf(p))
   if(!valid(s))return
   const voices={'自动':'Agent 推荐 · '+grant.speaker,...speakers}
   const tracks=Object.keys(grant.tracks),effects=grant.ambience
   dialog('锁定画面，重做声音',tip('保持全部画面、原话、字幕和章节时间。每镜先试读两次，必要时重新断句补读，逐字核对。')+
     duo(chooseKey('cvSoundVoice','普通话音色',voices,'自动'),select('cvSoundTone','语气倾向',['自动','温和','克制'],'自动'))+
     select('cvSoundBalance','声音层次',tracks.length?['均衡','旁白优先','纯旁白']:['纯旁白'],tracks.length?'均衡':'纯旁白')+
     tip(tracks.length?'优先匹配整片配乐，或按章节选择　'+tracks.join('、'):'没有授权曲目，本次只制作旁白。')+
     (effects.length&&tracks.length?check('cvSoundField','按场景添加环境音',true)+
       tip(effects.map(x=>x.title+' · '+x.source+' / '+x.license).join('，')):tip('本次不添加环境音。'))+
     tip('仅在本机处理。委托 Agent 复核本期新样片并生成新成片，保留上一版供对照。最终验收仍由你完成。'),
     '委托本期声音制作',()=>startJob(s,'sound',{grant,voice:selectedKey('cvSoundVoice',voices),preset:val('cvSoundTone'),
       balance:val('cvSoundBalance'),environment:val('cvSoundBalance')!=='纯旁白'&&!!$('cvSoundField')?.checked}))
   if($('cvSoundField'))$('cvSoundBalance').onchange=()=>{
     $('cvSoundField').disabled=val('cvSoundBalance')==='纯旁白'
   }
 }
 function soundCard(p){
   const d=p.documents.film,r=d.mix?.sound
   const available=p.practice&&!p.source&&!p.approvals.film&&p.documents.selection.ranges.length===1&&p.documents.selection.ranges[0][0]===0
   if(!available&&!r)return ''
   let details=text('让 Agent 根据旁白语气重新试读、选曲并安排环境音，画面与字幕时间不变。')
   if(r){
     let at=0
     const rows=r.plans.map((x,i)=>{
       const frame=at
       at+=p.documents.script.shots[i].frames
       return '<div class="row wrap">'+B('cvChapterAt:'+frame,tc(frame/30)+'　镜 '+(i+1),'play','calm')+
         text(x.tone+(x.focus?' · 重音「'+x.focus+'」':'')+'　试读 '+x.take+' / '+x.costs.length)+'</div>'
     }).join('')
     const cues=r.events.map(x=>'<div class="row wrap">'+B('cvChapterAt:'+x.start,tc(x.start/30),'play','calm')+
       text(x.title+' · 「'+x.tag+'」　'+x.source+' / '+x.license)+'</div>').join('')
     details='<div class="row wrap"><b id="cvListening" role="status">正在听新版 · '+html(r.speaker)+'</b>'+
       B('cvListenOld','听上一版 v'+r.previous,'play','outline end')+B('cvListenNew','听新版','play','soft')+'</div>'+
       text(r.preset+'语气 · '+r.balance+' · '+r.method+' · '+r.events.length+' 处环境音')+
       text('已核对 '+r.checked+' 条字幕，起读平均偏差 '+r.meanMs+' 毫秒，最大 '+r.maxMs+' 毫秒。'+
         '成片 '+d.mix.proof.lufs+' LUFS，真峰值 '+d.mix.proof.truePeak+' dBTP。')+
       '<details><summary>逐镜语气、配乐与环境音</summary>'+rows+
       r.score.map(x=>text(x.chapter+' · '+x.name)).join('')+cues+'</details>'
   }
   return '<section class="panel">'+cap('声音制作','sound',available?B('cvSound','委托 Agent 重做声音','spark','soft end'):'')+
     '<div class="cv-paper stack">'+details+'</div></section>'
 }
 function listenVersion(s,old){
   const player=q('#cvFilm'),p=s.project,info=p.documents.film.mix.sound
   const wasPlaying=!player.paused,time=player.currentTime
   player.pause()
   const confirm=q('[data-mk="cvConfirm:film"]')
   if(confirm)confirm.disabled=true
   q('#cvListening').textContent='正在切换声音…'
   player.onloadedmetadata=()=>{
     if(!valid(s)||player!==q('#cvFilm'))return
     player.currentTime=time
     q('#cvListening').textContent=old?'正在听上一版 · v'+info.previous:'正在听新版 · '+info.speaker
     if(confirm)confirm.disabled=old
     if(wasPlaying)player.play().catch(()=>{})
   }
   player.src=p.filmUrl+(old?'previous.mp4':'film.mp4')
 }
 function filmReview(p,job){
   const d=p.documents.film,url=html(p.filmUrl),accepted=p.approvals.film
   const missing=p.unavailable?.film||[],offline=missing.includes('film.mp4'),poster=d.platforms[0].cover+'wide.jpg'
   const jump=d.chapters.map(c=>B('cvChapterAt:'+c.start,tc(c.start/30)+'　'+html(c.title),'','calm')).join('')
   const download=(name,label)=>missing.includes(name)?`<span aria-disabled="true">${label} · 不可用</span>`:
     `<a href="${url+html(name)}" download="${html(name)}">${label}</a>`
   const art=d.covers.map((c,i)=>`<div class="cv-shot stack"><b>${'ABC'[i]}　${html(c.caption)}</b><div class="cv-layouts">
     ${['standard','wide'].map(k=>{
       const a=c[k],ratio=k==='wide'?'16:9':'4:3'
       return download(a.name,missing.includes(a.name)?ratio:`<img alt="${html(c.caption)} ${ratio}" loading="lazy" width="${a.width}" height="${a.height}" src="${url+html(a.name)}">${ratio}　·　${a.width} × ${a.height}`)
     }).join('')}</div></div>`).join('')
   return `<section class="panel cv-delivery">${cap('完整视频','film',T((accepted?'已验收':'待验收')+' · v'+p.refs.film,'end '+(accepted?'':'amber')))}
    ${mediaNotice(missing)}
    ${offline?'':`<video id="cvFilm" controls playsinline preload="metadata" aria-label="完整视频" ${missing.includes(poster)?'':'poster="'+url+poster+'"'} src="${url}film.mp4"></video>`}
    <div class="foot"><b>${tc(d.frames/30)}</b><small>${d.height}p · ${d.fps} fps · ${d.shots} 镜 · ${d.cues} 条字幕</small>
      <span class="end"></span>${download('film.mp4','下载视频')}${download('captions.srt','字幕 SRT')}</div>
    <div class="cv-chapters">${offline?'':jump}</div></section>${missing.length?'':auditCard(p,job)+soundCard(p)}${reportCard(p)}
    <section class="panel">${cap('标题与简介','edit',accepted?'':B('cvEdition','选封面与改文案','edit','soft end'))}<div id="cvPublication">${publication(d,0)}</div></section>
    <section class="panel cv-delivery">${!accepted&&p.practice&&d.mix?.director?.packaging?B('cvProof','Agent 复校包装','spark','soft'):''}${cap('封面方案','layers',coverPlates(p).length>=3?B('cvRedesign','更换主景与封面字','edit','soft end'):'')}<div class="cv-paper">${art}</div></section>
    <section class="panel">${cap('交付检查','shield')}<div class="cv-paper stack">
     ${shotReceipt(p,d)}<b>制作时已核对视频、音轨、字幕和六张封面。</b>
     ${text(missing.length?'当前文件不完整，补齐并重新检查后才能验收或导出。':accepted?'已验收，未回传或发布。':'请检查画面、旁白、字幕、来源、简介与封面。验收仅记录本次交付，不会回传或发布。')}</div>
    <div class="foot">${B('cvStep:2','回看样片','back','outline')}<span class="end"></span>
      ${accepted?B('cvExport','导出交付包','inbox','primary',!!missing.length):B('cvConfirm:film','验收成片','check','primary',!!missing.length)}</div></section>`
 }
 function investigate(s){
   const p=s.project
   const before=s.job?.study?.extra||s.job?.options?.extra||[]
   dialog('补查立项证据',tip('从该批选题的相关线索出发，按未解决的问题逐篇核对。也可添加有权读取的原文。')+
     field('cvArticleList','可选 · 每行填写原文标题和无参数的 HTTPS 地址',before.map(x=>x.title+' '+x.url).join('\n'),4,'文章标题 https://example.org/article','text',10000)+
     check('cvRefreshFeeds','同时刷新本批订阅，发现同站新文章',true)+tip('下一步预览范围。此时不联网、不运行模型。'),
     '预览范围',async()=>{
       const extra=val('cvArticleList').split(/\r?\n/).filter(x=>x.trim()).map(line=>{
         const m=line.trim().match(/^(.+?)\s+(https:\/\/\S+)$/)
         if(!m)throw Error('请在标题和公开地址之间留一个空格。')
         return {title:m[1],url:m[2]}
       })
       const options=await call(s,'JobStudy',{...versionOf(p),extra,refresh:$('cvRefreshFeeds').checked})
       if(!valid(s))return
       dialog('核对本期追查范围',tip('最多读取 '+options.limit+' 篇正文。仅使用本机 Qwen3 拆题，不自动确认或制作。')+
         options.articles.map(x=>tip(x.title+'　'+x.url)).join('')+
         (options.feeds.length?tip('刷新以下订阅，限阅读各订阅同一主机的相关正文。')+options.feeds.map(tip).join(''):'')+
         tip('网站可见访问请求。不会向网站提交选题或文稿，也不会跟随正文及模型中的链接。')+
         check('cvContinueStory','材料足够时继续在本机比较创意、写口播和分镜，停在提案',true),
         '开始本期追查',()=>startJob(s,$('cvContinueStory').checked?'studyStory':'study',options))
     })
 }
 function dossierCard(d){
   const passage=i=>{const x=d.sentences[i-1];return text('['+x.ref+'] '+x.text)}
   const groups=new Set(Object.values(d.groups)).size
   return '<section class="panel">'+cap('立项追查','radar',T(groups+' 个来源组','end'))+
     '<div class="cv-paper stack">'+text('读到 '+Object.keys(d.groups).length+' / '+d.rounds.length+' 篇，去重与排除冲突后留有 '+d.usable.length+' 条线索。')+
     text('目标 '+tc(d.target)+'　·　按现有材料建议最多 '+tc(d.planned)+'。按每秒约 4 字粗估，最终以试读为准。')+
     summary(d.limit,true)+d.issues.map(q=>'<details class="engine-info"><summary>'+html(q.question)+'　'+
       (q.hits.length?q.hits.length+' 组相关线索':'待查')+'</summary>'+q.hits.map(passage).join('')+'</details>').join('')+
     '<details class="engine-info"><summary>交叉对照 · '+d.pairs.length+' 组，疑似冲突排除 '+d.blocked.length+' 句</summary>'+
       tip('同域及高度相似的转载归并。跨组近似只表示有相关说法，仍需核对是否独立。')+
       d.pairs.map(x=>tip(x.status)+passage(x.a)+passage(x.b)).join('')+'</details>'+
     '<details class="engine-info"><summary>逐轮查看出处和缺口</summary>'+
       d.rounds.map(x=>{const e=d.entries[x.ref-1];return text('['+x.ref+'] '+(x.read?'组 '+d.groups[x.ref]:'未获可用正文')+' · '+x.reason)+
         '<a href="'+html(e.url)+'" target="_blank" rel="noopener noreferrer">'+html(e.title)+' ↗</a>'}).join('')+
       d.feeds.map(x=>tip(x.url+' · '+(x.status==='ok'?x.count+' 条线索':'未读到可用条目'))).join('')+'</details></div></section>'
 }
 function storyCard(job){
   const d=job.study,x=job.story
   if(!x)return (job.mode!=='study'?summary(job.message,true):'')+
     (d.planned<90||d.usable.length<6?summary('可用材料太少，先补充原文。',true):B('cvStory','比较创意并写双稿','spark','primary'))
   const c=x.choice,r=x.review
   const options=c.ideas.map((v,i)=>'<div class="cv-evidence stack tight"><b>'+
      (i+1===c.pick?'采用 · ':'')+html(v.name)+'</b>'+text(v.spine)+
      tip(v.approach+' '+v.risk)+tip(v.groups+' 个来源组　·　与题意相合 '+Math.min(10,v.relevance)+' 分'+
      (c.vote===i+1?'　·　制片人推荐':'')+'　·　总分 '+v.score)+'</div>').join('')
   const paragraphs=x.copy.body.split('\n').map((line,i)=>{
     const b=x.copy.blocks[i],ids=r.anchors[i]
     return '<div class="cv-evidence stack tight"><small>'+pad(i+1)+'　'+html(b.chapter)+' · '+html(b.kind)+'</small>'+text(line)+
       (ids.length?'<details><summary>原句依据 · '+ids.length+' 条</summary>'+ids.map(k=>{
         const t=d.sentences[k-1],e=d.entries[t.ref-1]
         return text(t.text)+'<a href="'+html(e.url)+'" target="_blank" rel="noopener noreferrer">追查第 '+t.ref+' 篇 · '+html(e.title)+' ↗</a>'
       }).join('')+'</details>':tip('立项编审的限制说明'))+'</div>'
   }).join('')
   return '<section class="panel">'+cap('编导提案','spark',T('未确认','end'))+
     '<div class="cv-paper stack">'+text(x.brief.point)+tip(x.brief.style)+
     '<details class="engine-info"><summary>比较 '+c.ideas.length+' 种拍法</summary>'+options+
     tip('每个来源组 2 分，切口与选题及证据边界的相同字组最多 10 分，制片人推荐加 2 分。')+'</details>'+
     text(r.words+' 字符 · 约 '+tc(r.estimate)+' · '+x.script.shots.length+' 镜，未试读')+
     '<details class="engine-info"><summary>独立编审 · 保留 '+r.accepted+' 段转述，剔除 '+r.rejected.length+' 段</summary>'+
     r.rejected.map(v=>tip('初稿 '+v.index+' · '+v.why)).join('')+
     tip('同一本机模型分开撰稿和核查，另做数字、来源与重复检查。排除 '+r.discardedTurns.length+' 条转场建议。仍需复核。')+'</details>'+
     '<details class="engine-info"><summary>逐段审阅口播和依据</summary>'+paragraphs+'</details>'+
     '<details class="engine-info"><summary>查看分镜草稿</summary>'+
     tip('镜头中的资料编号按工程引用顺序排列，追查时未读到的新增链接不参与编号。')+
     d.entries.filter((e,i)=>i<d.original||d.groups[i+1]).map((e,i)=>tip('资料 '+(i+1)+' · '+e.title)).join('')+
     storyboard(x.script.shots)+'</details>'+
     (r.ready?tip('可在下方单期委托中沿用本版研究和编导提案。'):summary('核验后篇幅或章节衔接不足，暂不进入试映。请补查资料或继续手工共创。',true))+'</div></section>'
 }
 function writeStory(s){
   const d=s.job.study
   dialog('比较创意并写双稿',tip('本机 Qwen3 使用本次追查档案，比较不同切口，分章写口播、另行核验，再编排分镜。不联网，不更改已保存的文档和确认。')+
     tip('计划上限 '+tc(d.planned)+'，证据不足时缩短或停下。'),
     '开始本机编导',()=>startJob(s,'story',{key:d.key}))
 }
 async function pilot(s){
   const p=s.project,options=await call(s,'JobPilotScope',versionOf(p))
   if(!valid(s))return
   const {research,trial,visuals,extraPictures}=options
   const sources=research?[...research.articles.map(x=>x.url),...research.feeds]:trial.urls
   dialog('独立制作本期长片',tip(p.title+' · 目标 '+tc(p.documents.topic.seconds))+
     tip(research?'在选题资料与以下公开订阅内补查，最多读取 '+research.limit+' 篇正文。资料不足会停下。':'沿用本期补查、编审和已保存的委托记录。')+
     '<details><summary>核对公开来源 · '+sources.length+' 个地址</summary>'+sources.map(x=>tip(x)).join('')+'</details>'+
     tip('本机编导比较创意，分开转述与评论，逐段编审。授权 Agent 代审本期选题、文案、分镜和两分钟样片。最终验收由你决定。')+
     tip('只使用本区授权素材与生成插画。最多 '+trial.maxPictures+' 张候选，另可重绘 '+extraPictures+' 张。合片前核对标题、简介和封面，合片后检查画面、音轨和字幕。')+
     tip('本机模型　'+trial.model+'、SDXL、CLIP、Qwen3-TTS、WhisperX')+
     tip('配乐　'+Object.keys(trial.tracks).join('、'))+
     visuals.library.map(x=>tip('画面　'+x.title+' · '+x.author+' · '+x.license)).join('')+
     tip('运行中可停止。不会设置长期任务、回传或发布。机器审片仍可能漏掉事实、读音和画面细节。'),
     '委托本期独立制作',()=>startJob(s,'pilot',options))
 }
 async function commission(s){
   const p=s.project,key=s.job?.rev===p.rev?(s.job?.study?.key||s.job?.options?.study):null
   const options=key?await call(s,'JobStoryScope',{...versionOf(p),key}):await call(s,'JobCommission',versionOf(p))
   if(!valid(s))return
   dialog('委托本期自主制作',tip(p.title+' · 目标 '+tc(p.documents.topic.seconds))+
     tip((options.study?'使用已追查的下列正文和本机分章提案。':'仅重读下列公开原文。')+'本机 Qwen3 分章编导、审稿和包装，授权代审本期选题、文案、脚本及样片。最终验收保留给你。')+
     options.urls.map(url=>tip(url)).join('')+
     (options.visuals?tip('逐镜匹配原话和出处，选择数量对比、关键词、步骤和时间线。长镜头补细节，前后镜头联合选色与构图。只用本区清单，不下载图片。')+
       (options.visuals.library.map(x=>tip('可用示例　'+x.title+' · '+x.author+' · '+x.license+'　'+x.caption)).join('')||tip('本区暂无授权静图，本期使用生成插画与图解。')):'')+
     tip('每个场景生成两张，最多 '+options.maxPictures+' 张。CLIP 选图，Qwen3-TTS 配音，WhisperX 校时。按实际口播确定片长，可能短于目标。合片后检测混音和逐镜画面。')+
     tip('从授权库选曲并编排　'+Object.keys(options.tracks).join('、'))+
     tip('占用本机算力，制作中可停止。不定时、不回传、不发布。机器审片不能验证全部事实和读音。'),
     '委托本期并开始',()=>startJob(s,'director',options))
 }
 function reportCard(p){
   const d=p.documents.film,r=d?.mix?.director
   if(!r?.film)return ''
   const lines=r.score.map(x=>text(x.chapter+'　·　'+x.name+'　/　'+x.mood)).join('')
   let at=0
   const positions=new Map(p.documents.script.shots.map((s,i)=>{
     const frame=at+Math.floor(s.frames/2)
     at+=s.frames
     return [s.id,{frame,n:i+1,start:at-s.frames}]
   }))
   const edition=p.documents.demo?.recipe?.edition||p.documents.demo?.visualEdition
   const plan=(r.visuals||[]).map(x=>{
     const pos=positions.get(x.shot)
     if(!pos)return ''
     const photo=edition?.photos?.[x.photo?.id]
     return '<div class="cv-evidence stack tight"><div class="row wrap">'+
       B('cvChapterAt:'+pos.start,tc(pos.start/30)+'　第 '+pos.n+' 镜','play','calm')+
       text(x.kind+'　·　'+x.title+(x.inserts?'　·　另有细节镜头':''))+'</div>'+
       text(x.ref.length?'依据资料 '+x.ref.join('、'):'编导观察')+
       (photo?text('原话「'+x.photo.tag+'」与出处相符　·　'+photo.caption+'　·　'+photo.author+' / '+photo.license)+
         (photo.url?text(photo.url):''):'')+'</div>'
   }).join('')
   const retakes=r.pictures.filter(x=>x.correction)
   const packaging=r.packaging
   let mid=0
   const shots=r.pictures.map((x,i)=>{
     const pos=positions.get(x.parent||x.shot)
     if(!pos)return ''
     const check=x.role==='细节'?'':'　·　成片中帧 '+r.film.matches[mid++]
     const continuity=x.paletteShift==null?'':'　·　与前图色差 '+x.paletteShift+' / 相似度 '+x.similarity
     return '<div class="row wrap">'+B('cvChapterAt:'+pos.frame,tc(pos.frame/30)+'　第 '+pos.n+' 镜','play','calm')+
       text((x.role||'')+'选第 '+x.selected+' 张　·　候选 '+x.matches.join(' / ')+check+continuity)+
       (x.correction?text('重绘复选　初选 '+x.correction.first.join(' / ')+'　重绘 '+x.correction.second.join(' / ')+(x.correction.replaced?'　更新候选':'　保留原候选')):'')+
       B('cvCandidates:'+i,'对照两张图','layers','outline end')+'</div><div id="cvPair'+i+'"></div>'
   }).join('')
   return '<section class="panel">'+cap('Agent 制作记录','spark',T('本机完成','end'))+
     '<div class="cv-paper stack">'+text(r.model+'　·　重读 '+r.read+' 篇　·　匹配 '+r.matched+' 段　·　'+(packaging?'筛退候选 '+r.changes.length+' 条':'审稿修订 '+r.changes.length+' 段'))+
     (packaging?text('包装校订 · 保留 '+packaging.retained+' / '+packaging.candidates+' 个候选标题。'+(packaging.graphic?'主景与主体匹配不足，改用图形字版。':'封面取自第 '+packaging.shots.map(k=>positions.get(k)?.n).join('、')+' 镜。')+'重绘复选 '+retakes.length+' 组。'):'')+
     text('SDXL 生成 '+(r.pictures.length+retakes.length)*2+' 张　·　CLIP 选出 '+r.pictures.length+' 张　·　配音 '+r.voice)+
     text('样片检查 '+r.demo.checked+' 镜　·　成片检查 '+r.film.checked+' 镜　·　混音 '+r.film.rms+' dBFS RMS')+
     (plan?'<details><summary>逐镜选材与出处 · '+r.visuals.length+' 镜</summary>'+text('用时间按钮从本镜开头复看。生成画面仅作示意。')+plan+'</details>':'')+
     '<details><summary>逐章配乐与选图依据</summary>'+lines+
     (plan?text('前后图按主景、细节顺序比较。色差为冷暖、明暗分布差，越接近 0 色调越相似。选图兼顾匹配和构图变化。'):'')+
     text('点时间定位至镜头中帧。下列数值为 CLIP 图文相似度，选图还会考虑画面重复程度。')+shots+'</details>'+
     text('自动审片包括中帧图文匹配、空画面和声音电平。事实、读音及画面细节仍需本人把关。')+'</div></section>'
 }
 function center(s){
   const p=s.project
   if(!p)return `<section class="panel welcome">${I('radar')}<h2>这期视频想讲什么？</h2>
    <p class="faint">从一个具体问题开始，写下切入角度、目标时长和发布平台。</p>${B('cvNew','写下选题','edit','primary')}</section>`
   const d=p.documents,a=p.approvals
   if(s.reels)return '<article class="cv-room">'+screening(s.reels)+'</article>'
   const title=`<div class="cv-heading"><small>${d.topic.platforms.join(' / ')}　·　目标 ${tc(d.topic.seconds)}</small><h2>${html(p.title)}</h2></div>`
   const autonomous=s.job?.mode==='pilot'
   const delegated=s.job?.mode==='director'||autonomous
   const canPilot=d.topic.seconds>=480&&d.topic.seconds<=600&&(p.rev===1||autonomous)
   if(running(s.job))return '<article class="stack">'+title+livePanel(s)+'</article>'
   let body=''
   if(s.step===0){
     body=card(p,'topic',text(d.topic.angle||'还没有填写切入角度。')+
       (a.topic?B('cvStep:1','继续编写文案与脚本','arrow','soft'):'<small>确认选题后进入创作简报。</small>'))
     if(p.research)body+=`<section class="panel">${cap('立项来源 · '+p.research.method,'radar')}<div class="cv-paper stack">${studyOf(p.research)}${sourcesOf(p.research)}</div></section>`
     if(p.seed)body+=`<section class="panel">${cap('原始分镜 · 只读','inbox')}<div class="cv-paper stack">${storyboard(p.seed)}</div></section>`
   }else if(s.step===1){
     body=interview(p)+card(p,'brief',d.brief?text(describe('brief',d.brief)):text('这期视频讲给谁听？希望他们记住什么？'))
     if(d.brief)body+=card(p,'copy',d.copy?reading(p):text(p.seed?'已带入快速分镜的口播，打开文案即可改写。':'每段口播独占一行。确认文案后可以逐段编排镜头。'))
     if(a.copy)body+=materialStudy(s)+card(p,'script',d.script?storyboard(d.script.shots,p):text('按已确认的文案分镜，给每个镜头安排章节、画面与时长。'))
     if(d.script&&!a.script)body+=rehearsal(s)
     if(d.script?.plan)body+=`<section class="panel">${cap('制作计划','layers')}<div class="cv-paper">${text(planText(d.script.plan))}</div></section>`
     if(a.script)body+=B('cvStep:2','查看 Demo 准备情况','arrow','soft')
   }else{
     if(s.step===3&&d.film){
       body=filmReview(p,s.job)
     }
     else if(s.step===3)body=producing(s,'film')
     else body=(d.demo?demoReview(p):'')+(p.refs.selection&&!a.demo?producing(s,'demo'):'')+demoPrep(p)
   }
   if(s.zone&&p.research?.study&&!d.film&&(Object.keys(p.refs).length===1||delegated)&&!running(s.job)){
     body='<section class="panel">'+cap('Agent 自主制作','spark',T('单期委托','end'))+
       '<div class="cv-paper stack">'+text('从选题原文到完整试映。自动编导、生成候选、选图配乐、审片和包装，保留本人验收。')+
       ((!delegated||Object.keys(p.refs).length===1)?B('cvInvestigate','补查立项证据','radar','soft'):'')+
       (canPilot?B('cvPilot',autonomous?'继续本期独立制作':'独立制作 8 至 10 分钟长片','spark','primary'):'')+
       (autonomous?'':B('cvCommission',delegated?'核对并继续委托':'委托 Agent 制作','spark',canPilot?'outline':'primary',s.job?.rev===p.rev&&s.job.story?.review.ready===false))+'</div></section>'+body
   }
   if(['study','story','studyStory'].includes(s.job?.mode)&&s.job.rev===p.rev)body=(s.job.study?storyCard(s.job)+dossierCard(s.job.study):summary(s.job.message,true))+body
   return `<article class="stack">${title+(p.refs.film||p.refs.demo?reelActions(p):'')+ledger(s)+body}</article>`
 }
 function draw(s){
   if(!valid(s))return
   const current=!s.browse&&s.project?stages.indexOf(s.project.stage):0
   const steps=labels.slice(0,4).map((l,i)=>B('cvStep:'+i,pad(i+1)+'　'+l,current>i?'check':icons[i],s.step===i?'on':'',current<i)).join('')
   q('.base').innerHTML=`<div class="top">${modes()}<small class="em">${s.zone?'练习区':'本地保存'}</small>
    <span class="end"></span>${B('cvNew','新建选题','edit','primary')}</div>
    <nav class="nav cv-nav" aria-label="内容制作进度">${steps}</nav>
    <div class="cv-grid"><div class="stack cv-side">${interests(s)}${projects(s)}</div>${s.browse?results(s)+coverage(s.feed.run):center(s)+(s.reels?'':record(s.project,s.job))}</div>`
   bindReel(s)
   const failed=(node,part,name)=>{
     if(!valid(s)||!node.isConnected)return
     const status=s.project.unavailable??={}
     ;(status[part]??=[]).push(name)
     draw(s)
   }
   const gaps=s.project?.unavailable
   const disable=selector=>all(selector).forEach(b=>b.disabled=true)
   if(gaps?.film?.length)disable('[data-mk="cvProof"],[data-mk="cvRedesign"]')
   if(gaps?.film?.includes('film.mp4'))disable('[data-mk^="cvChapterAt:"]')
   if(gaps?.demo?.length)disable('[data-mk="cvConfirm:demo"]')
   if(gaps?.demo?.includes('demo.mp4'))disable('[data-mk="cvNoteAt"],[data-mk="cvContrast"],[data-mk^="cvSeek:"]')
   const feature=q('#cvFilm')
   if(feature)feature.onerror=()=>failed(feature,'film','film.mp4')
   all('.cv-delivery a[download] img').forEach(img=>img.onerror=()=>failed(img,'film',img.closest('a').download))
   const player=q('#cvDemo')
   if(player){
     player.ontimeupdate=()=>{if(valid(s)&&q('#cvDemo')===player)q('#cvDemoTime').textContent=mark(demoFrame())}
     player.onerror=()=>failed(player,'demo','demo.mp4')
   }
 }
 function notice(p,k){
   const parts=Object.keys(names)
   const lost=parts.slice(parts.indexOf(k)+1).filter(n=>p.refs[n]).map(n=>names[n])
   if(!lost.length&&!p.approvals[k])return ''
   return tip('改动后需重新核对'+names[k]+'。'+(lost.length?lost.join('、')+'将转入历史，相关确认失效。':'')+'可在版本记录中查看旧稿与批注。')
 }
 function submit(s,op,read){
   const base=['Create','Import','Pick'].includes(op)?{rev:0,epoch:0}:
     {projectId:s.project.projectId,rev:s.project.rev,epoch:s.project.epoch}
   let actionId,last
   return async()=>{
     const input=read(),encoded=JSON.stringify(input)
     if(last!==encoded){last=encoded;actionId=key()}
     const args={...base,...input,actionId}
     if(new TextEncoder().encode(encoded).length>511000)throw Error('本次内容超过本地请求上限，请精简镜头说明。草稿仍保留在这里。')
     let p
     try{p=await call(s,op,args)}
     catch(e){
       if(valid(s)&&e.message.includes('工程已更新')&&op==='Edit'){
         const remote=await call(s,'Open',{projectId:base.projectId})
         if(valid(s)&&$('cvCompare')){
           $('cvCompare').innerHTML=tip('本机已有 v'+remote.rev+'。请对照下方当前版本，复制需要保留的草稿后关闭并刷新。')+pre(describe(input.part,remote.documents[input.part]))
           $('pop').scrollTop=0
         }
       }
       throw e
     }
     if(!valid(s))return
     const next=session={...s,project:p,job:s.project?.projectId===p.projectId?s.job:null,browse:false,reels:null,step:Math.min(3,stages.indexOf(p.stage)),
       projects:[p,...s.projects.filter(x=>x.projectId!==p.projectId)]}
     draw(next)
     if(op==='Note'&&p.refs.demo===input.version&&q('#cvDemo'))demoSeek(input.start)
     watch(next)
     follow(next)
     arm(next)
     toast('已保存至'+(s.zone?'练习区':'本机')+' · v'+p.rev)
   }
 }
 function buildShots(p){
   const d=p.documents
   if(d.script)return d.script.shots
   const lines=[]
   for(const raw of d.copy.body.split(/[\r\n\u2028\u2029]/)){
     let line=raw.trim()
     while(line.length>4000){
       let n=4000
       while(n>0&&(/[\s\uDC00-\uDFFF]/.test(line[n])||/\s/.test(line[n-1])))n--
       if(!n)throw Error('请先清理文案中过长的连续空格。')
       const stop=Math.max(...['。','！','？'].map(mark=>line.lastIndexOf(mark,n-1)))+1
       if(stop>0&&!/\s/.test(line[stop]))n=stop
       lines.push(line.slice(0,n))
       line=line.slice(n)
     }
     if(line)lines.push(line)
   }
   if(lines.length>2000)throw Error('镜头超过 2,000 个，请先在文案里合并段落。')
   const seed=p.seed?.filter(x=>x.line)
   const match=lines.length===seed?.length&&lines.every((x,i)=>x===seed[i].line)
   const total=Math.max(lines.length,d.topic.seconds*30),weight=lines.reduce((a,x)=>a+x.length,0)
   let before=0,at=0
   return lines.map((line,i)=>{
     before+=line.length
     const end=i+1+Math.floor((total-lines.length)*before/weight)
     const frames=end-at
     at=end
     return {id:key().slice(0,16),line,chapter:d.copy.blocks?.[i].chapter||'第 1 章',frames,visual:'',...(match&&!d.copy.blocks?seed[i]:{})}
   })
 }
 function form(p,k,suggestion){
   const doc=suggestion||p?.documents[k]
   if(k==='interview'){
     const rows=doc.turns
     const inputs=rows.map((x,i)=>field('cvQuestion'+i,'问题 '+(i+1),x.question,2,'','text',600)+
       field('cvAnswer'+i,'我的回答',x.answer,3,'写下观点、例子或仍需核实的地方','text',2400)).join('')
     const notes=doc.notes||[]
     const sources=notes.map((x,i)=>field('cvRefTitle'+i,'补充资料 '+(i+1),x.title,0,'来源、日期和标题','text',240)+
       field('cvRefUrl'+i,'公开链接',x.url,0,'https://','text',1500)+
       field('cvRefNote'+i,'阅读笔记',x.note,3,'分清报道中的事实和待核实的判断','text',1200)).join('')
     return [inputs+(sources?tip('仅记录链接和笔记，不会自动读取网页。清空一篇的全部字段可移除。')+sources:''),
       ()=>({turns:rows.map((x,i)=>({question:val('cvQuestion'+i),answer:val('cvAnswer'+i)})),
         notes:notes.map((x,i)=>({title:val('cvRefTitle'+i),url:val('cvRefUrl'+i),note:val('cvRefNote'+i)}))
           .filter(x=>x.title||x.url||x.note)}),
       ()=>{if(suggestion){
         const index=rows.length-1
         $(notes.length&&!notes.at(-1).title?'cvRefTitle'+(notes.length-1):(rows[index].question?'cvAnswer':'cvQuestion')+index).focus()
       }}]
   }
   if(k==='selection')return selectionForm(p)
   if(k==='topic'){
     const initial=doc||{title:'',angle:'',seconds:600,platforms}
     const body=field('cvTitle','视频选题',initial.title,0,'这期视频要回答什么问题？','text',180)+
       field('cvAngle','切入角度',initial.angle,3,'从哪个故事或事实讲起？')+
       field('cvDuration','目标时长（秒）',initial.seconds,0,'600','number')+
       duo(...platforms.map((x,i)=>check('cvPlatform'+i,x,initial.platforms.includes(x))))
     return [body,()=>({title:val('cvTitle'),angle:val('cvAngle'),seconds:Number(val('cvDuration')),
       platforms:platforms.filter((_,i)=>$('cvPlatform'+i).checked)})]
   }
   if(k==='brief'){
     const entries=[['audience','希望谁来看？'],['point','希望观众记住什么？'],['style','用什么叙述风格和节奏？']]
     return [entries.map(([n,l])=>field('cv'+n,l,doc?.[n]||'',3,'','text',4000)).join(''),
       ()=>Object.fromEntries(entries.map(([n])=>[n,val('cv'+n)]))]
   }
   if(k==='copy'){
     if(doc?.blocks)return annotatedForm(p,doc)
     const seed=p.seed?.map(x=>x.line).join('\n')||''
     return [tip('每段对应一个镜头，空行自动略过。')+field('cvCopy','口播文案',doc?.body||seed,13,'写下第一段口播…','text',120000),
       ()=>({body:val('cvCopy')})]
   }
   const shots=doc?.shots||buildShots(p)
   const fields=shots.map((x,i)=>`<div class="stack"><b>镜头 ${pad(i+1)}</b>${tip(x.line)}
      ${duo(field('cvChapter'+i,'章节',x.chapter,0,'','text',120),field('cvFrames'+i,'时长（帧，30 帧为 1 秒）',x.frames,0,'','number'))}
      ${field('cvVisual'+i,'画面、屏幕字与声音',x.visual,4,'描述景别、主体与运动','text',2000)}
     ${check('cvShotLock'+i,'锁定镜头',x.locked)}</div>`).join('')
   const planning=Object.entries(planLabels).map(([k,l])=>field('cvPlan'+k,l,doc?.plan?.[k]||'',3,'','text',2400)).join('')
   return [tip('沿用已确认的口播。初始时长按段落字数分配，也可按镜头手动调整。')+fields+
     '<details'+(doc?.plan?' open':'')+'><summary>制作计划</summary>'+planning+'</details>',()=>{
     const values=shots.map((x,i)=>({...x,chapter:val('cvChapter'+i),visual:val('cvVisual'+i),frames:Number(val('cvFrames'+i)),
       ...($('cvShotLock'+i).checked?{locked:true}:x.locked?{locked:false}:{})}))
     for(const [i,x] of values.entries()){
       const missing=!x.chapter?'Chapter':!x.visual?'Visual':!Number.isInteger(x.frames)||x.frames<1?'Frames':''
       if(missing){$('cv'+missing+i).focus();throw Error('请补全第 '+(i+1)+' 镜的章节、画面和正整数帧数。')}
     }
     const plan=Object.fromEntries(Object.keys(planLabels).map(k=>[k,val('cvPlan'+k)]))
     return Object.values(plan).some(Boolean)?{shots:values,plan}:{shots:values}
   },()=>shots.forEach((x,i)=>{
     if(p.documents.copy.blocks||x.locked)$('cvChapter'+i).disabled=true
     if(x.locked)for(const k of ['Frames','Visual'])$('cv'+k+i).disabled=true
   })]
 }
 function edit(s,part,isNew=false,suggestion=null,model=''){
   const p=isNew?null:s.project
   const [fields,read,ready]=form(p,part,suggestion)
   const body='<div id="cvCompare"></div>'+(model?tip('来自 '+model+' 的建议，保存前可继续修改。'):'')+(p?notice(p,part):'')+fields
   dialog((p?'编辑':'新建')+names[part],body,'保存'+names[part],
     submit(s,p?'Edit':'Create',()=>p?{part,value:read()}:{value:read()}))
   ready?.()
 }
 function confirm(s,part){
   const p=s.project,version=p.refs[part]
   const message={topic:'确认后进入创作访谈。',copy:'确认后按此版文案编排镜头。',script:'确认后进入 Demo 准备，暂不生成视频。',
     demo:(p.notes?.length?'本版有 '+p.notes.length+' 条批注。如需返修，请先关闭此窗口。':'')+
       '确认将锁定本版样片，后续制作可沿用。不会自动制作全片或发布。',
     film:'请确认已审阅本版视频、字幕、两平台文案和三组封面。只记录验收，不会回传或发布。'}
   dialog('确认'+names[part]+' · v'+version,pre(describe(part,p.documents[part]))+
     (part!=='topic'&&p.research?.question?tip('立项时的待核事项　'+p.research.question):'')+tip(message[part]),
     '确认此版本',submit(s,'Confirm',()=>({part,approved:true,version})))
 }
 async function preview(s){
   const source={id:t.id,rev:t.rev,epoch:t.epoch||1,version:v.rev}
   const result=await call(s,'Preview',{source})
   if(!valid(s))return
   dialog('另存为内容工程',tip('只复制当前分镜为创作参考。原工程保持不变，新工程需重新确认。来源撤权后此工程也将冻结。')+
     pre(describe('topic',result.topic))+pre(describe('script',{shots:result.seed})),
     '另存为新选题',submit(s,'Import',()=>({source})))
 }
 async function history(s,before=s.project.rev+1){
   const p=s.project,projectId=p.projectId
   const {revisions}=await call(s,'History',{projectId,before})
   if(!valid(s))return
   const events={Edition:'更新发布方案',Pick:'立项',Import:'另存',Create:'新建',Edit:'保存',Confirm:'确认',Restore:'恢复',Render:'生成',Note:'批注'}
   const event=r=>r.actor==='agent'?'委托审阅':r.actor==='user'?(r.part==='film'?'本人验收':'本人确认'):events[r.event]
   const options=revisions.map(r=>'v'+r.rev+'　'+event(r)+names[r.part]+'　·　'+clock(r.updated))
   const more=revisions.at(-1).rev>1
   if(more)options.push('查看更早的版本')
   dialog('版本与恢复',select('cvVersion','选择要对照的版本',options,options[0])+tip('只恢复选中的文档，旧确认不会一并生效。'),'查看版本',async()=>{
     const entry=revisions[$('cvVersion').selectedIndex]
     if(!entry)return history(s,revisions.at(-1).rev)
     const part=entry.part,fromRev=entry.rev
     const past=await call(s,'Read',{projectId,revision:fromRev})
     if(!valid(s)||!$('pop').open||!$('cvVersion'))return
     const compatible=!(part==='copy'&&past.documents.copy?.blocks&&past.refs.interview!==p.refs.interview||
       part==='script'&&p.documents.copy?.blocks&&past.refs.copy!==p.refs.copy)
     const canRestore=compatible&&p.refs[part]!==past.refs[part]&&(part==='topic'||['brief','interview'].includes(part)&&p.approvals.topic||
       part==='copy'&&p.documents.brief||part==='script'&&p.approvals.copy||
       part==='selection'&&p.approvals.script&&past.documents.selection.scriptRev===p.refs.script)
     const detail=x=>pre(describe(part,x.documents[part]))+(part==='demo'?
       (x.notes||[]).map(n=>pre(rangeText([[n.start,n.end]])+'\n'+n.body)).join(''):'')
     const body='<b>历史内容</b>'+detail(past)+'<b>当前内容</b>'+detail(p)
     dialog(names[part]+' · v'+fromRev+' / v'+p.rev,body+(canRestore?notice(p,part):tip(compatible?'内容版本相同或前置文档未就绪，仅供查看。':'对应的访谈或文案已变，需重核资料，仅供查看。')),
       canRestore?'恢复为新草稿':'',canRestore?submit(s,'Restore',()=>({part,fromRev})):null)
   })
 }
 async function handle(a,k){
   if(!video())return
   if(a==='cvStart'){
     clearTimeout(timerId)
     return load(++generation)
   }
   if(a==='cvQuick'){reset();return open()}
   const s=session
   if(!active())return
   if(a==='cvRecheck')return load(++generation,s.project.projectId,s.step)
   if(a==='cvReload'||a==='cvProject')return load(++generation,k)
   if(a==='cvNew')return edit(s,'topic',true)
   if(a==='cvSources')return preferences(s)
   if(a==='cvSchedule')return scheduleForm(s)
   if(a==='cvStep'||a==='cvReturn'){
     if(s.reels)return load(++generation,s.project.projectId,a==='cvReturn'?s.step:Number(k))
     s.reelRequest=null
     if(a==='cvStep')s.step=Number(k)
     return draw(s)
   }
   if(a==='cvRetry')return retryJob(s)
   if(a==='cvReels')return openReels(s,k)
   if(a==='cvReelMore')return openReels(s,s.reels.part,'more')
   if(a==='cvSwitch')return switchReel(s,k)
   if(a==='cvCue'){
     const el=q('#cvReplay')
     playAt(el,Number(k)/s.reels[s.reels.side].fps,true)
     return el.scrollIntoView({block:'nearest'})
   }
   if(a==='cvEdit')return edit(s,k)
   if(a==='cvToShot'||a==='cvToPara'){
     const el=q((a==='cvToShot'?'#cvShot-':'#cvPara-')+Number(k))
     if(!el)return
     const chapter=el.closest('.cv-chapter')
     if(chapter)chapter.open=true
     el.focus({preventScroll:true})
     return el.scrollIntoView({block:'center'})
   }
   if(a==='cvAtShot'){
     const i=Number(k),shot=s.project.documents.script.shots[i]
     edit(s,'script')
     const anchor=$((shot.locked?'cvShotLock':'cvVisual')+i)
     anchor.focus({preventScroll:true})
     return anchor.scrollIntoView({block:'center'})
   }
   if(a==='cvAnnotate'){
     const rows=buildShots({...s.project,documents:{...s.project.documents,script:null}})
     return edit(s,'copy',false,{body:rows.map(x=>x.line).join('\n'),
       blocks:rows.map(x=>({chapter:x.chapter,kind:'观点',refs:[],locked:false}))})
   }
   if(a==='cvAppend'||a==='cvNote'){
     const d=s.project.documents.interview||{turns:[]}
     return edit(s,'interview',false,a==='cvAppend'?{...d,turns:[...d.turns,{question:'',answer:''}]}:
       {...d,notes:[...(d.notes||[]),{title:'',url:'',note:''}]})
   }
   if(a==='cvGuide')return guide(s)
   if(a==='cvOrganize')return organize(s,k)
   if(a==='cvWriter')return writer(s,k)
   if(a==='cvMake')return make(s,k)
   if(a==='cvStory')return writeStory(s)
   if(a==='cvInvestigate')return investigate(s)
   if(a==='cvPilot')return pilot(s)
   if(a==='cvCommission')return commission(s)
   if(a==='cvCandidates'){
     const p=s.project,entry=p.documents.film.mix.director.pictures[Number(k)]
     const pair=q('#cvPair'+k)
     if(pair.childElementCount){pair.hidden=!pair.hidden;return}
     const result=await call(s,'JobCandidates',{...versionOf(p),shot:entry.shot})
     if(valid(s)&&pair.isConnected)pair.innerHTML='<div class="cv-layouts cv-pair">'+result.images.map((img,i)=>
       '<div><img width="640" height="360" alt="候选 '+(i+1)+'" src="data:image/jpeg;base64,'+html(img)+'">'+
       (entry.selected===i+1?'<b>已采用</b>　':'')+'候选 '+(i+1)+' · '+html(String(entry.matches[i]))+'</div>').join('')+'</div>'
     return
   }
   if(a==='cvStop'){
     const id=s.job.id
     const job=await call(s,'JobCancel',{projectId:s.project.projectId,job:id})
     if(valid(s)&&s.job.id===id&&running(s.job)){s.job=job;draw(s);follow(s)}
     return
   }
   if(a==='cvAudit')return auditDialog(s)
   if(a==='cvSound')return soundDialog(s)
   if(a==='cvListenOld'||a==='cvListenNew')return listenVersion(s,a==='cvListenOld')
   if(a==='cvProof')return dialog('复校本期包装',tip('本机重新提取完整标题，对照封面的主体与背景。缺少可靠主景时切换到图形排版。复核后另存版本，视频、音轨和字幕保持原样。'),'复校并保存',()=>startJob(s,'proof',{bundle:s.project.documents.film.bundle}))
   if(a==='cvRedesign')return redesign(s)
   if(a==='cvEdition')return editEdition(s)
   if(a==='cvExport')return exportFilm(s)
   if(a==='cvChannel'){
     q('#cvPublication').innerHTML=publication(s.project.documents.film,Number(k))
     return
   }
   if(a==='cvChapterAt'){
     const feature=q('#cvFilm')
     feature.currentTime=Number(k)/30
     feature.scrollIntoView({block:'nearest'})
     return
   }
   if(a==='cvContrast')return compare(s)
   if(a==='cvSeek')return demoSeek(Number(k))
   if(a==='cvNoteAt')return demoNote(s)
   if(a==='cvMaterials'){
     const refs=references(s.project)
     return dialog('核对本次读取范围',tip('只重读下列立项来源的公开正文。补充资料只使用已有笔记。匹配句需核实，未获得原图版权。不会将口播发给站点。')+
       refs.map((x,i)=>tip((i+1)+' · '+(x.note?'仅读笔记　':'公开正文　')+x.url)).join(''),
       '开始逐镜研究',()=>startJob(s,'research',{scope:refs.map(x=>x.url)}))
   }
   if(a==='cvRehearse')return rehearse(s)
   if(a==='cvUseTiming'){
     const p=s.project,doc=p.documents.script,j=s.job
     if(j.mode!=='rehearse'||j.rev!==p.rev||j.state!=='done')throw Error('请重新试读。')
     return edit(s,'script',false,{...doc,shots:doc.shots.map((x,i)=>({...x,frames:j.frames[i]}))},j.options.voice+' 本机实测')
   }
   if(a==='cvConfirm')return confirm(s,k)
   if(a==='cvImport')return preview(s)
   if(a==='cvHistory')return history(s)
   return researchAction(s,a,k)
 }
 return {active,reset,load,modes,handle}
})()

async function handle(action){
 const [a,k]=action.split(':')
 if(a.startsWith('cv'))return Content.handle(a,k)
 if(a==='tab'){tab=k;if(['schedule','metrics'].includes(k))return open();paint();return}
 if(a==='part'){part=k;paint();return}
 if(a==='channel'){channel=k;paint();return}
 if(a==='board')return components()
 if(a==='quick')return quickFilm(k==='idea')
 if(a==='narrate')return narrate()
 if(a==='retry')return dialog('继续本机制作',tip('使用已保存的母稿与分镜，复用已完成且校验通过的素材。不会重新请求 DSH。'),'继续制作',async()=>{
   Object.assign(v,await mk('Retry',{approved:true}));tab='tools';await open()
 })
 if(a==='voiceOrder')return voiceOrder()
 if(a==='rush'){
   const shot=v.shots[+k],movie=v.rushes[k].video,src=v.assetUrl+'shot'+(+k)
   const preview=movie?'<video id="rushMovie" style="width:100%" src="'+src+'.mp4" controls muted autoplay playsinline loop></video>':
     '<img style="width:100%" alt="生成首帧" src="'+src+'.png">'
   dialog('第 '+pad(+k+1)+' 镜 · '+shot.title,preview+tip(movie?'无字幕原片 · '+shot.seconds+' 秒 · 静音循环预览':'生成首帧')+tip(shot.line))
   const el=$('rushMovie')
   if(el)$('pop').addEventListener('close',()=>el.pause(),{once:true})
   return
 }
 if(a==='cue'){seek(v.report.cueList[+k].start/30);return q('#movie')?.play()}
 if(a==='sample')return dialog(k==='local'?'本机配音示例 · 为什么读完一本书，转身就忘？':k==='film'?'光影示例 · 为什么读完一本书，转身就忘？':'载入示例 · 合上书以后',tip('将已保存的母稿、分镜、普通话旁白和两版成片复制为练习区新工程，供你改稿和审片。不会调用远程模型。'),'载入练习区',async()=>{
   const ids=await api('makerExample',{cinema:k==='film',local:k==='local'})
   selected['true/media']=ids.media
   selected['true/video']=ids.video
   await go(scene,ids[scene],video()?'cut':'write')
 })
 if(a==='refresh')return go(scene,t?.id,tab)
 if(a==='media')return go('media',t?.handoff?.origin==='media'?t.parent:'','write')
 if(a==='switch'){
    const roster=Object.entries(profile.profiles)
    return dialog('切换频道',select('chooseIdentity','本机创作身份',[...roster.map(row=>row[1].name),'＋ 新建频道'],profile.name)+tip('频道分别保留母稿、平台稿和风格。AI 会话仍按场景共享。'),'继续',async()=>{
      const row=roster[$('chooseIdentity').selectedIndex]
      if(!row)return handle('newProfile')
      await api('makerSelect',{version:profile.rev,key:row[0]})
      await go('media','','write')
    })
 }
 if(a==='profile'||a==='newProfile')return dialog('账号与风格',field('profileName','频道名',a==='profile'?profile.name:'',0,'','text',40)+field('profileStyle','DSH 起草时使用的风格要求',a==='profile'?profile.style:'',5,'','text',800),'保存本机设置',async()=>{
    await api('makerProfile',{create:a==='newProfile',name:val('profileName'),style:val('profileStyle'),version:profile.rev});await open()
 })
 if(a==='choose')return choose()
 if(a==='new'||a==='edit')return create(a==='edit')
 if(a==='calendar'){const x=calendar[+k];channel=x.channel;return go('media',x.id,tab)}
 if(a==='task')return go(scene,k,tab)
 if(a==='deliver')return deliver()
 if(a==='handoff'||a==='visit'){
    const h=k?links().find(x=>x.id===k):letter()
    return !h?deliver():h.effective==='待接收'?receive(h.id):go('video',h.id,h.effective==='已回执'?'review':'')
 }
 if(a==='platform'||a==='configure'||a==='graphic'){
    if(k)channel=k
    if(a==='graphic')channel=channels[0]
    return platformEdit()
 }
 if(a==='bind'){
    if(platform().video===k&&!platform().stale)return go('video',k,'review')
    return dialog('关联'+channel+'成片',tip('根据平台绑定'+(channel==='抖音'?'竖版':'横版')+'。绑定后需重新校对平台稿。'),'确认关联',async()=>{
      await mk('Bind',{video:k,channel});await open()
    })
 }
 if(a==='export'||a==='package'){
    const r=await mk('Package',{channel:k||channel})
    return dialog('发布包已导出',tip('仅已生成本机文件，请在访达中使用「前往文件夹」。')+field('exportPath','发布包目录',r.directory))
 }
 if(a==='rewrite')return ai('channel')
 if(['draft','idea','plan','change'].includes(a))return ai(a)
 if(a==='hint'){hint=k;q('#instruction').value=k;return}
 if(a==='jump'||a==='next'||a==='prev')return seek(start(Math.max(0,Math.min(v.shots.length-1,k?+k:idx+(a==='next'?1:-1)))))
 if(a==='fmt'){fmt=k;paint();return}
 if(a==='play'){
   const player=q('#movie')
   return player.paused?player.play():player.pause()
 }
 if(a==='full'){
   const p=q('#movie')||q('.stage')
   if(p.requestFullscreen)return p.requestFullscreen()
   if(p.webkitEnterFullscreen)return p.webkitEnterFullscreen()
   q('.stage').classList.toggle('maximized');return
 }
 if(a==='script')return dialog('核对字幕',v.report?.cueList?v.report.cueList.map(c=>tip(frameTime(c.start)+' – '+frameTime(c.end)+'　'+c.line)).join(''):v.shots.map((s,i)=>tip(span(i)+'　'+s.line)).join(''))
 if(a==='add'||a==='shot'||a==='changeShot')return shot(a==='add'?v.shots.length:k?+k:idx)
 if(a==='up')return dialog('前移第 '+(+k+1)+' 镜',tip(v.narration?'画面与字幕一起前移，原合成音轨会解除关联，请重新配音。':'画面、字幕和镜头参数一起前移。导入口播仍按原顺序播放，请重新核对音轨。'),'确认前移',async()=>{
    await mk('Move',{index:+k,target:+k-1});idx=0;pos=0;await open()
 })
 if(a==='remove')return dialog('删除末镜',tip('末镜和对应素材将从本次分镜中移除。'),'确认删除',()=>saveShots(v.shots.slice(0,-1)))
 if(a==='lock')return saveShots(v.shots.map((s,i)=>i===(k?+k:idx)?{...s,locked:!s.locked}:s))
 if(a==='resave')return dialog('复核计划',tip('确认这些分镜与最新脚本一致后重新出样。'),'确认',()=>saveShots(v.shots))
 if(a==='upload')return upload(k)
 if(a==='detach')return dialog('移除素材',tip('解除当前关联，原始文件不受影响。'),'移除关联',async()=>{await mk('Detach',{slot:k});await open()})
 if(a==='stills')return dialog('仅生成分镜首帧',tip('本机 ComfyUI 会按已保存的分镜提示绘制首帧。保留导入素材，并复用未改变的镜头。不会运行图生视频或精渲。'),'确认生成',async()=>{
   await mk('Stills',{approved:true});tab='tools';await open()
 })
 if(a==='proof'||a==='final')return render(a==='final')
 if(a==='cancel'){await mk('Cancel',{run:v.run});await open();return}
 if(a==='accept')return accept()
 if(a==='details')return dialog('已保存的工具参数',tip('模型 · '+(v.model||'手动编辑')+'　当前工程版本 v'+v.version)+
   '<pre class="requestText">'+html(JSON.stringify({shots:v.shots,inputs:v.files,receipt:v.steps,narration:v.narration,stills:v.stills,report:v.report},null,2))+'</pre>')
 if(a==='reveal')return mk('Reveal')
 if(a==='reply')return dialog('向来源任务回传成片',field('receipt','回执内容','v'+v.version+' · '+count()+' 秒 · 横竖版成片与 SRT 字幕，已验收，未发布。',4,'','text',800),'确认回传',async()=>{
    await mk('Reply',{receipt:val('receipt')})
    if(t.handoff.origin==='media')return go('media',t.parent,'write')
    await sync();await open()
 })
}
root.addEventListener('click',async e=>{
 const btn=e.target.closest('[data-mk]')
 if(!btn||acting||busy||pending)return
 acting=true;pending=true
 try{await handle(btn.dataset.mk)}catch(e){toast(e.message)}finally{acting=false;pending=false}
})
root.addEventListener('input',e=>{
 if(e.target.id==='seek')seek(+e.target.value)
 if(e.target.id==='instruction')hint=e.target.value
})
function locate(target){
 if(!shown||target.scene!==scene||!['manuscript','work','quick','voice','demo','film'].includes(target.action))return
 return open(target)
}
return {route,open,locate,active:()=>shown,create,components,back}
})()
