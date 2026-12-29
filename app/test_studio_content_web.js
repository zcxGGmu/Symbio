// Run by test_studio_content_web.py with app.js's API, input and dialog helpers.
let pending=false
const alerts=[]
window.alert=msg=>alerts.push(msg)
const root=$('production').shadowRoot
document.documentElement.dataset.ui=$('production').dataset.ui=testUI
const buttonFor=k=>root.querySelector('[data-mk="'+k+'"]')
const finish=msg=>window.webkit.messageHandlers.check.postMessage(msg)
const assert=(x,msg)=>{if(!x)throw Error(msg)}
// Offscreen WebKit may throttle timers to one second. Yield to the page's event loop.
const events=new MessageChannel()
const pause=()=>new Promise(resolve=>{events.port1.onmessage=resolve;events.port2.postMessage(null)})
async function until(predicate,label){
 const deadline=performance.now()+8000
 while(performance.now()<deadline){
   if(predicate())return
   await pause()
 }
 throw Error('Timeout '+label+' '+$('notice').textContent+' '+alerts.join(','))
}
async function click(action){
 const button=buttonFor(action)
 assert(button&&!button.disabled,'Disabled or missing '+action)
 button.click()
 await until(()=>!pending,action)
}
async function save(){
 assert($('pop').open&&!$('ok').hidden,'Missing dialog')
 $('ok').click()
 await until(()=>!$('ok').disabled,'save')
 assert(!alerts.length,alerts.join('\n'))
}
function layout(){
 const base=root.querySelector('.base')
 assert(getComputedStyle(root.querySelector('#sy-video-desk')).getPropertyValue('--radius').trim()===(testUI==='lanhuan'?'15px':'12px'),'Wrong studio appearance')
 assert(base.clientWidth>0&&base.scrollWidth<=base.clientWidth+1,'Overflow '+base.scrollWidth+' / '+base.clientWidth)
}
async function run(){
 practice=true;scene='video'
 S={tasks:[],letters:[],scenes:{video:{fields:[]}}}
 Maker.route('home')
 await Maker.open()
 await until(()=>root.querySelector('link').sheet,'stylesheet')
 assert(buttonFor('quick')&&buttonFor('new'),'Quick missing')
 await click('cvStart')
 assert(!buttonFor('quick')&&buttonFor('cvStep:1').disabled,'Wrong initial mode')
 layout()
 await click('cvSources')
 assert(val('cvCount')==='10'&&$('cvScope').selectedIndex===0,'Wrong research defaults')
 $('cvScope').selectedIndex=2
 $('cvDirections').value='城市与自然\n照明'
 $('cvExcluded').value='广告'
 $('cvUrls').value='https://space.bilibili.com/710\nhttps://www.youtube.com/@science/videos'
 $('cvCount').value='7'
 await save()
 assert($('cvCoverage').textContent.includes('2 个')&&$('content').textContent.includes('B 站 UP 主'),'Preview scope')
 $('cvEnabled1').click()
 assert($('cvCoverage').textContent.includes('1 个'),'Source not disabled')
 $('cvPrevious').click()
 await save()
 assert(!$('cvEnabled1').checked,'Lost selection after preview')
 await save()
 await click('cvReload')
 assert(root.textContent.includes('仅指定源 · 7 题')&&root.textContent.includes('已选 1 个来源'),'Preferences not saved')
 Maker.create()
 $('cvTitle').value='怎样在城市看见星空？<img src=x>'
 $('cvAngle').value='一盏路灯的变化'
 $('cvDuration').value='300'
 await save()
 assert(!root.querySelector('img')&&root.querySelector('.cv-heading').textContent.includes('<img'),'Unescaped title')
 await click('cvConfirm:topic')
 await save()
 await click('cvEdit:brief')
 $('cvaudience').value='通勤者'
 $('cvpoint').value='灯光的方向'
 $('cvstyle').value='观察记录'
 await save()
 const copy='今晚，从一盏路灯出发。\n我们抬头看星空。'
 await click('cvEdit:copy')
 $('cvCopy').value=copy
 await save()
 assert(!buttonFor('cvEdit:script'),'Script before copy approval')
 await click('cvConfirm:copy')
 await save()
 await click('cvEdit:script')
 assert(Number(val('cvFrames0'))+Number(val('cvFrames1'))===9000,'Timing drift')
 $('cvVisual0').value='路灯特写'
 $('cvVisual1').value='镜头缓慢上移'
 await save()
 layout()
 await click('cvConfirm:script')
 await save()
 assert(!buttonFor('cvStep:2').disabled&&buttonFor('cvStep:3').disabled,'Wrong media gates')
 assert(root.textContent.includes('待制作')&&root.textContent.includes('v7'),'Missing Demo status')
 await click('cvEdit:selection')
 $('cvRanges').value='03:30 – 04:30\n00:00 – 01:00'
 await save()
 assert(root.textContent.includes('已保存 · v8')&&root.textContent.includes('03:30:00'),'Combination not mapped')
 await click('cvQuick')
 assert(buttonFor('quick')&&!buttonFor('cvNew'),'Quick return')
 await click('cvStart')
 assert(root.textContent.includes('03:30:00'),'Saved selection lost after reopen')
 await click('cvStep:1')
 assert(root.textContent.includes('镜头缓慢上移'),'Not persisted')
 await click('cvEdit:copy')
 $('cvCopy').value='改稿。'
 await save()
 assert(buttonFor('cvStep:2').disabled&&!root.textContent.includes('镜头缓慢上移'),'Stale approvals')
 await click('cvHistory')
 const options=Array.from($('cvVersion').options)
 $('cvVersion').selectedIndex=options.findIndex(x=>x.textContent.startsWith('v4　'))
 await save()
 assert($('content').textContent.includes('改稿。')&&$('content').textContent.includes(copy),'Comparison missing')
 await save()
 assert(root.textContent.includes(copy)&&buttonFor('cvConfirm:copy'),'Restore must require reapproval')
 layout()
 await click('cvEdit:copy')
 $('cvCopy').value='本机草稿'
 const {projects:[p]}=await api('makerContentList',{scene})
 await api('makerContentEdit',{scene,part:'copy',projectId:p.projectId,epoch:7,rev:10,value:{body:'并行保存'},actionId:'1'.repeat(32)})
 $('ok').click()
 await until(()=>!$('ok').disabled,'conflict')
 assert(alerts.pop()?.includes('已更新')&&val('cvCopy')==='本机草稿'&&$('cvCompare').textContent.includes('并行保存'),'Lost conflict draft')
 $('cancel').click()
 await click('cvReload')
 assert(root.textContent.includes('并行保存'),'Refresh failed')
 await click('cvNew')
 $('cvTitle').value='新访谈'
 $('cvDuration').value='80'
 await save()
 await click('cvConfirm:topic')
 await save()
 await click('cvWriter:interview')
 assert($('content').textContent.includes('离线替身'),'No preview')
 $('cancel').click()
 for(const [i,answer] of ['街灯','学生'].entries()){
   await click('cvWriter:interview')
   if(i===1)assert($('content').textContent.includes('街灯'),'Missing prior answer')
   await save()
   $('cvAnswer'+i).value=answer
   await save()
 }
 await click('cvAppend')
 $('cvQuestion2').value='需要避免什么？'
 $('cvAnswer2').value='不要编造现场'
 await save()
 await click('cvNote')
 $('cvRefTitle0').value='补充 <i>资料</i>'
 $('cvRefUrl0').value='https://example.org/review'
 $('cvRefNote0').value='记者观察'
 await save()
 assert(root.querySelectorAll('.cv-turn').length===3&&root.querySelector('.cv-library a').textContent.includes('<i>资料</i>'),'Missing transcript')
 layout()
 for(const part of ['brief','copy','script']){
   await click('cvWriter:'+part)
   assert($('content').textContent.includes('记者观察')&&!$('content').textContent.includes('example.org/review'),'Incorrect writing scope')
   await save()
   assert($('content').textContent.includes('离线替身'),'No returned suggestion')
   if(part==='copy'){
     assert(val('cvRefs0')==='1'&&val('cvLine0')==='故事从街灯开始。','Incorrect copy metadata')
     $('cvLock0').checked=true
   }
   if(part==='script'){
     assert(val('cvVisual0')==='路口的灯'&&$('cvChapter0').disabled&&val('cvPlanrights')==='自摄','Invalid storyboard')
     $('cvShotLock0').checked=true
   }
   await save()
   if(part!=='brief'){
     await click('cvEdit:'+part)
     assert($(part==='copy'?'cvLine0':'cvVisual0').disabled,'Locked text still editable')
     $('cancel').click()
     assert(root.querySelector('.cv-chapter .cv-citations a').href==='https://example.org/review','Incorrect citation')
     if(part==='script'){
       assert(root.querySelector('.cv-pair')&&root.textContent.includes('使用权限'),'Missing plan')
       await click('cvToPara:0')
       assert(root.querySelector('.cv-chapter').open&&root.activeElement.id==='cvPara-0','Paragraph not found')
       await click('cvToShot:0')
       assert(root.activeElement.id==='cvShot-0','Shot not found')
       await click('cvAtShot:0')
       assert(document.activeElement===$('cvShotLock0')&&$('cvVisual0').disabled,'Shot lock ignored')
       $('cancel').click()
     }
     layout()
     await click('cvConfirm:'+part)
     await save()
   }
 }
 assert(root.textContent.includes('2400 帧')&&root.textContent.includes('实际长度'),'Short clip must remain short')
 await click('cvSchedule')
 assert(!$('cvAuto').checked&&val('cvTime')==='08:00'&&$('cvEditor').selectedIndex===0,'Schedule should be off')
 $('cvAuto').click()
 $('cvTime').value='00:00'
 await save()
 assert($('content').textContent.includes('离线替身')&&$('content').textContent.includes('最多 2 次'),'Missing daily model scope')
 assert($('content').textContent.includes('已到时')&&$('content').textContent.includes('space.bilibili.com'),'Missing schedule scope')
 await save()
 await until(()=>buttonFor('cvResults')&&!buttonFor('cvStartRun').disabled,'daily topics')
 assert(!buttonFor('cvPick')&&root.textContent.includes('2400 帧'),'Auto run displaced current project')
 await click('cvResults')
 await until(()=>buttonFor('cvPick'),'daily pick')
 assert(root.textContent.includes('每日自动')&&root.textContent.includes('深研编审')&&root.textContent.includes('证据边界'),'Missing automatic review')
 assert(root.textContent.includes('模型请求 2 次')&&buttonFor('cvVersion')&&!buttonFor('cvPitch'),'Review not finished')
 assert(root.querySelector('.cv-evidence small').textContent.includes('正文依据')&&root.querySelectorAll('.cv-row').length===7,'Evidence or count missing')
 layout()
 await click('cvSchedule')
 $('cvAuto').click()
 await save()
 await save()
 assert(root.textContent.includes('自动选题已关闭'),'Schedule not disabled')
 await click('cvStartRun')
 assert($('content').textContent.includes('space.bilibili.com')&&!$('content').textContent.includes('youtube.com'),'Wrong consent scope')
 await save()
 await until(()=>buttonFor('cvPick'),'topic cards')
 assert(root.querySelectorAll('.cv-row').length===7&&!root.querySelector('img'),'Incorrect or unescaped rows')
 assert(root.querySelector('.cv-evidence a').href.startsWith('https://space.bilibili.com/'),'Source link missing')
 layout()
 await click('cvMark:1')
 await click('cvFilter:1')
 assert(root.querySelectorAll('.cv-row').length===1,'Mark failed')
 await click('cvRounds')
 await save()
 await click('cvExchange')
 const {run}=await api('makerContentResearchGet',{scene,run:''})
 $('cvReply').value=JSON.stringify(run.topics.map((x,i)=>({id:x.id,title:'策划第'+i+'题',angle:x.angle,
   hook:'开头',visual:'远景',question:'谁是第一手来源？',seconds:480})))
 await save()
 await save()
 assert(root.textContent.includes('策划第0题'),'Missing reviewed topic')
 await click('cvVersion')
 assert(!buttonFor('cvPick')&&!root.textContent.includes('策划第0题'),'Initial edition should be read-only')
 await click('cvVersion')
 await click('cvPick')
 assert(val('cvTitle')==='策划第0题','Choice mismatch')
 await save()
 assert(buttonFor('cvConfirm:topic')&&root.querySelector('.cv-evidence a'),'Approval skipped or evidence missing')
 await click('cvResults')
 assert(root.textContent.includes('策划第0题'),'Missing history')
 layout()
 practice=false;Maker.route('home');await Maker.open()
 await click('cvStart')
 assert(!root.querySelector('.cv-heading')&&!root.textContent.includes('星空'),'Wrong zone')
 assert(root.textContent.includes('全网热门站点 · 10 题')&&!root.textContent.includes('城市与自然')&&!buttonFor('cvResults'),'Wrong preferences zone')
 scene='media';Maker.route('home');await Maker.open()
 assert(buttonFor('quick')&&!buttonFor('cvStart'),'Unexpected switch in media')
 assert(!alerts.length,'Unexpected alerts')
}
async function reviewDemo(){
 practice=true;scene='video'
 S={tasks:[],letters:[],scenes:{video:{fields:[]}}}
 Maker.route('home')
 await Maker.open()
 await click('cvStart')
 const video=root.querySelector('#cvDemo')
 assert(video&&buttonFor('cvStep:3').disabled,'Missing pending demo')
 await until(()=>video.videoWidth===1280&&video.duration===1,'Video metadata')
 layout()
 await click('cvSeek:15')
 await until(()=>Math.abs(video.currentTime-.5)<.02,'Second shot')
 await click('cvNoteAt')
 assert(val('cvRanges')==='00:00:15 – 00:00:16','Wrong frame')
 $('cvMemo').value='建议 <img src=x> 放慢一点'
 await save()
 await click('cvReload')
 assert(root.textContent.includes('放慢一点')&&!root.querySelector('img'),'Saved note not escaped')
 await click('cvConfirm:demo')
 assert($('content').textContent.includes('1 条批注'),'Missing annotation reminder')
 await save()
 assert(root.textContent.includes('尚未启动全片制作'),'Wrong approval behavior')
 await click('cvStep:2')
 assert(!buttonFor('cvNoteAt')&&!buttonFor('cvConfirm:demo'),'Approved demo still writable')
 layout()
}
async function reviewFilm(){
 practice=true;scene='video'
 S={tasks:[],letters:[],scenes:{video:{fields:[]}}}
 Maker.route('home')
 await Maker.open()
 await click('cvStart')
 let video=root.querySelector('#cvFilm')
 assert(video&&buttonFor('cvConfirm:film'),'No delivery')
 await until(()=>video.videoWidth===1280&&video.duration===1,'Film metadata')
 assert(root.querySelectorAll('.cv-layouts img').length===6,'Missing artwork')
 const plan=Array.from(root.querySelectorAll('details')).find(el=>el.textContent.includes('逐镜选材与出处'))
 assert(plan&&plan.textContent.includes('步骤图解')&&plan.textContent.includes('依据资料 1'),'Missing visual treatment')
 plan.open=true
 layout()
 plan.open=false
 const details=buttonFor('cvCandidates:0').closest('details')
 assert(details.textContent.includes('细节选第 1 张')&&details.textContent.includes('与前图色差 0.25')&&!details.textContent.includes('undefined'),'Missing continuity')
 details.open=true
 await click('cvCandidates:0')
 const pair=root.querySelector('#cvPair0')
 await until(()=>pair.querySelectorAll('img').length===2&&[...pair.querySelectorAll('img')].every(i=>i.naturalWidth),'Scene comparison')
 assert(pair.textContent.includes('已采用')&&!pair.hidden,'Missing selected picture')
 layout()
 await click('cvCandidates:0')
 assert(pair.hidden,'Cannot hide comparison')
 details.open=false
 layout()
 await click('cvChapterAt:15')
 await until(()=>Math.abs(video.currentTime-.5)<.02,'Film jump')
 await click('cvChannel:1')
 assert(root.querySelector('#cvPublication h2').textContent.includes('星空 1'),'Channel title')
 assert(root.querySelector('#cvLog').textContent.includes('发现中断'),'Missing interruption')
 await click('cvRetry')
 await save()
 await until(()=>root.querySelector('#cvLive progress')?.value===1,'Live counts')
 await click('cvReload')
 await until(()=>root.querySelector('#cvLive progress')?.max===2,'Reopen in progress')
 await click('cvStop')
 await until(()=>buttonFor('cvRetry')&&root.querySelector('#cvLog').textContent.includes('已停止'),'Cancel and recheck scope')
 await click('cvRetry')
 assert(!$('cvCorrect')&&$('content').textContent.includes('仅检查'),'Unexpected repair scope')
 await save()
 await until(()=>root.querySelector('#cvAuditResult'),'Time-coded review')
 assert(root.textContent.includes('没有可用的干声起读记录'),'Missing alignment disclaimer')
 assert(buttonFor('cvConfirm:film')&&!buttonFor('cvListenOld'),'Read-only review changed the movie')
 layout()
 await click('cvSound')
 assert(val('cvSoundTone')==='自动'&&val('cvSoundBalance')==='纯旁白','Sound defaults')
 assert($('content').textContent.includes('最终验收仍由你完成'),'Sound mandate')
 await save()
 await until(()=>buttonFor('cvListenOld'),'New soundtrack revision')
 video=root.querySelector('#cvFilm')
 await until(()=>video.videoWidth===1280,'Sound film')
 await click('cvChapterAt:15')
 await click('cvListenOld')
 await until(()=>root.querySelector('#cvListening').textContent.includes('正在听上一版')&&Math.abs(video.currentTime-.5)<.02,'Previous sound')
 assert(buttonFor('cvConfirm:film').disabled,'Cannot approve while playing old sound')
 await click('cvListenNew')
 await until(()=>root.querySelector('#cvListening').textContent.includes('正在听新版')&&!buttonFor('cvConfirm:film').disabled,'Return to new sound')
 layout()
 await click('cvAudit')
 assert($('cvCorrect')&&!$('cvCorrect').checked,'No opt-in for local repair')
 $('cvCorrect').click()
 await save()
 await until(()=>root.textContent.includes('125 → 24 毫秒'),'Local repair and recheck')
 assert(root.textContent.includes('已复验 · 1 镜局部校时')&&buttonFor('cvListenOld'),'No repair details')
 assert(buttonFor('cvConfirm:film'),'Unexpected automatic acceptance')
 layout()
 const log=root.querySelector('#cvLog')
 assert(log&&log.textContent.includes('局部校时复验')&&log.querySelectorAll('details').length>=2,'No producer records')
 log.open=true
 layout()
 await click('cvReels:film')
 const reel=()=>root.querySelector('#cvReplay')
 const choose=side=>root.querySelector('#cvSelect-'+side)
 await until(()=>reel()?.videoWidth===1280,'Playback of current version')
 assert(choose('left').options.length===3&&!buttonFor('cvConfirm:film')&&!buttonFor('cvExport'),'Unexpected history action')
 assert(root.querySelector('.cv-notes').textContent.includes('125 → 24 毫秒'),'Missing retiming cue')
 assert(root.querySelector('.cv-scenes').textContent.includes('细节选第 1 张'),'Missing picture choices')
 assert(root.querySelector('.cv-delta').textContent.includes('旁白轨'),'Missing track changes')
 layout()
 reel().currentTime=.5
 await until(()=>Math.abs(reel().currentTime-.5)<.02,'Reference time')
 await click('cvSwitch:left')
 await until(()=>reel().videoWidth===1280&&Math.abs(reel().currentTime-.5)<.02,'Retain time')
 const older=choose('left')
 older.selectedIndex=2
 await older.onchange()
 await until(()=>reel().videoWidth===1280&&choose('left').selectedIndex===2,'Non adjacent playback')
 assert(root.querySelector('#cvWatching').textContent.includes('v'+older.value),'Wrong revision')
 await until(()=>reel().readyState>=1&&Math.abs(reel().currentTime-.5)<.02&&!reel().seeking,'Previous seek settled')
 let jumped=false
 reel().addEventListener('seeked',()=>{jumped=reel().currentTime<.4},{once:true})
 await click('cvCue:0')
 await until(()=>jumped,'Jump to scene')
 reel().pause()
 layout()
 await click('cvReturn')
 await click('cvReels:demo')
 await until(()=>reel()?.videoWidth>0,'Demo comparison')
 assert(!buttonFor('cvConfirm:demo')&&choose('right').options.length===3,'Demo history')
 assert(root.querySelector('.cv-screen').textContent.includes('委托审阅'),'No delegated approval')
 choose('left').selectedIndex=2
 await choose('left').onchange()
 assert(root.querySelector('.cv-notes').textContent.includes('放慢一点')&&!root.querySelector('.cv-screen img'),'Feedback must follow the right demo and be escaped')
 assert(root.querySelector('.cv-screen').textContent.includes('本人确认'),'No actual approval')
 layout()
 await click('cvStep:3')
 assert(buttonFor('cvConfirm:film')&&!reel(),'lost current version')
 await click('cvEdition')
 $('cvArtwork0').selectedIndex=1
 $('cvHeadline1').value='另一片星空'
 await save()
 assert(root.textContent.includes('已选封面 B'),'Cover not applied')
 await click('cvConfirm:film')
 assert($('content').textContent.includes('不会回传或发布'),'Missing C4 notice')
 await save()
 await click('cvReload')
 assert(!buttonFor('cvAudit')&&!buttonFor('cvConfirm:film')&&root.textContent.includes('已验收'),'C4 not saved')
 await click('cvExport')
 assert($('content').querySelector('a[download]').href.endsWith('delivery.zip'),'Export')
 layout()
}
async function pipeline(){
 practice=true;scene='video'
 S={tasks:[],letters:[],scenes:{video:{fields:[]}}}
 Maker.route('home')
 await Maker.open()
 await click('cvStart')
 await click('cvSources')
 $('cvScope').selectedIndex=2
 $('cvUrls').value='https://space.bilibili.com/710'
 await save();await save()
 await click('cvDeep')
 assert($('content').textContent.includes('不启用每日计划'),'Missing one-off scope')
 await save()
 await until(()=>buttonFor('cvPick'),'one-off research')
 assert(root.textContent.includes('深研编审')&&root.querySelectorAll('.cv-row').length===10,'Manual deep research')
 await click('cvPick')
 $('cvTitle').value='翻到下一页'
 $('cvDuration').value='540'
 await save()
 await click('cvPilot')
 assert($('content').textContent.includes('最终验收由你决定')&&$('content').textContent.includes('重绘 8 张'),'Missing autonomous scope')
 $('cancel').click()
 assert(buttonFor('cvConfirm:topic'),'Opening pilot must not approve a topic')
 await click('cvInvestigate')
 $('cvRefreshFeeds').checked=false
 await save()
 assert($('content').textContent.includes('最多读取')&&$('content').textContent.includes('space.bilibili.com'),'Missing grant preview')
 assert($('cvContinueStory').checked,'No integrated development option')
 const together=innerWidth<1000
 $('cvContinueStory').checked=together
 await save()
 await until(()=>root.textContent.includes('逐轮查看出处和缺口'),'post-pitch research')
 assert(buttonFor('cvConfirm:topic')&&root.textContent.includes('交叉对照'),'Research skipped approval')
 if(!together){
   await click('cvStory')
   assert($('content').textContent.includes('不联网'),'Missing local-only story preview')
   await save()
 }
 await until(()=>root.textContent.includes('逐段审阅口播和依据'),'story treatment')
 assert(buttonFor('cvConfirm:topic')&&root.textContent.includes('独立编审'),'Story preview skipped approval')
 for(const d of root.querySelectorAll('.cv-paper details'))d.open=true
 layout()
 await click('cvEdit:topic')
 $('cvDuration').value='2'
 await save()
 assert(!root.textContent.includes('逐段审阅口播和依据'),'Stale proposal')
 await click('cvConfirm:topic');await save()
 for(const answer of ['学生','读书','聊天']){
   await click('cvGuide')
   $('cvRespond').value=answer
   await save()
 }
 await click('cvOrganize:brief')
 assert(val('cvaudience')==='学生'&&val('cvpoint')==='读书','Missing brief')
 await save()
 await click('cvOrganize:copy')
 assert(val('cvCopy').includes('读书'),'Missing voice')
 $('cvCopy').value='回头。\n抬头。'
 await save()
 await click('cvConfirm:copy');await save()
 await click('cvOrganize:script')
 assert(val('cvVisual0').includes('动态图解'),'No local shots')
 $('cvVisual0').value='画型：路径；标注：从前|今天|阅读';$('cvVisual1').value='夜空'
 await save()
 await click('cvConfirm:script');await save()
 await click('cvEdit:selection');await save()
 await click('cvMake:demo')
 assert($('cvAuthorized')&&!$('cvAuthorized').checked,'Unexpected authorization')
 assert($('cvCinema').checked&&$('cvTiming'),'Missing director controls')
 // This fixture contains a synthetic tone, not a Mandarin recording.
 $('cvTiming').selectedIndex=$('cvTiming').options.length-1
 $('cvResolution').selectedIndex=1
 const wav=new ArrayBuffer(44+48000*2),v=new DataView(wav)
 function str(at,x){for(let i=0;i<x.length;i++)v.setUint8(at+i,x.charCodeAt(i))}
 str(0,'RIFF');str(8,'WAVEfmt ');str(36,'data')
 for(const [key,value] of [[4,wav.byteLength-8],[16,16],[24,24000],[28,48000],[40,wav.byteLength-44]])v.setUint32(key,value,true)
 for(const [key,value] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(key,value,true)
 for(let i=44;i<wav.byteLength;i+=2)v.setInt16(i,Math.sin(i*.03)*2300,true)
 const transfer=new DataTransfer()
 transfer.items.add(new File([wav],'take.wav',{type:'audio/wav'}))
 $('cvVoices').selectedIndex=$('cvVoices').options.length-1
 $('cvVoices').onchange()
 $('cvVoiceIn').files=transfer.files
 $('cvAuthorized').checked=true
 await save()
 assert(root.querySelector('#cvJobState')&&root.querySelector('#cvLive')&&buttonFor('cvStop'),'Missing job')
 await click('cvReload')
 await until(()=>buttonFor('cvConfirm:demo'),'demo worker')
 await click('cvMake:demo')
 $('cvColor0').selectedIndex=2
 $('cvAuthorized').checked=true
 await save()
 await until(()=>buttonFor('cvContrast'),'second demo')
 await click('cvContrast')
 assert($('cvEarlier')&&$('cvLater')&&$('content').textContent.includes('1 / 2'),'No comparison')
 $('cancel').click()
 layout()
 await click('cvConfirm:demo');await save()
 await click('cvMake:film')
 assert(val('cvTitles').includes('翻到下一页')&&val('cvDesc0').includes('{chapters}'),'No package')
 $('cvArt0').selectedIndex=2
 $('cvAuthorized').checked=true
 await save()
 await until(()=>buttonFor('cvConfirm:film'),'film worker')
 assert(root.textContent.includes('已选封面 C')&&root.querySelectorAll('.cv-layouts img').length===6,'Wrong covers')
 await click('cvConfirm:film');await save()
 assert(!buttonFor('cvAudit'),'Review action on accepted film')
 await click('cvExport')
 assert($('content').querySelector('a[download]'),'No archive')
 layout()
}
run().then(()=>finish('PASS')).catch(e=>finish(e.message+'\n'+e.stack+' '+root.textContent.slice(0,300)))
