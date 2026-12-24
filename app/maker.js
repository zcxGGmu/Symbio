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
   scope=next;t=null;v=null;linked=null;profile=null;calendar=[];custom=false;tab='';part='母稿';channel=channels[0];idx=0;pos=0;hint='';fmt='H';thumbs.clear()
 }
 shown=where==='home'&&!!tabs[scene]&&!custom
 $('production').hidden=!shown;$('studio').hidden=false
 if(!shown)q('.base').replaceChildren()
}
async function open(){
 const id=++generation
 clearTimeout(timerId)
 try{
   const p=await api('makerProfileGet')
   if(id!==generation||!shown)return
   profile=p
   const task=tasks().find(x=>x.id===selected[scope])||tasks()[0]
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
 const top=video()?`<h2>视频制作</h2>${t?B('choose',html(videoName(t)),'more','title'):''}${status}<span class="end"></span>${quick}${B('media','自媒体工作台','media','outline')}${next()}`:
 `<h2>自媒体工作台</h2><small class="em">●　${practice?'练习区':'本地保存'}</small><span class="end"></span>${quick}${B('board','DSH 会话','core','outline')}${B('new','＋ 记灵感','','primary')}`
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
 if(!shown)return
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

async function handle(action){
 const [a,k]=action.split(':')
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
    return dialog('切换频道',select('chooseIdentity','本机创作身份',[...roster.map(row=>row[1].name),'＋ 新建频道'],profile.name)+tip('频道分别保留母稿、平台稿和风格。DSH 会话仍按场景共享。'),'继续',async()=>{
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
return {route,open,active:()=>shown,create,components,back}
})()
