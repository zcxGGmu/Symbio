let pos=0,playing=false,frame=0,sub=true,zoom=1,files={},rate=1,spoken=-1
const voices=['Serena','Vivian','Uncle_Fu']
const playerLen=()=>s.stage===2?120:300
const offset=()=>s.stage===2?s.offset:0
const revision=()=>s.versions[s.version-1]
const coord=time=>[Math.floor(time/60),Math.floor(time%60/10)]
function releaseFiles(){
 for(const item of Object.values(files))URL.revokeObjectURL(item.url)
 files={};for(const id of ['voice','music','audition']){$('#'+id).pause();$('#'+id).removeAttribute('src')}
}
const localVoice=()=>{
 const vs=window.speechSynthesis?.getVoices().filter(v=>v.localService&&/^zh[-_]?(CN|Hans)/i.test(v.lang))||[]
 return vs[Math.max(0,voices.indexOf(s.sample||s.voice))%vs.length]
}
function stop(){
 playing=false;clearInterval(frame)
 for(const id of ['voice','music','audition'])$('#'+id).pause()
 if(spoken>=0)window.speechSynthesis?.cancel()
 spoken=-1
 if($('#play'))$('#play').innerHTML=I('play')
}
function speak(text,segment){
 const v=localVoice();if(!v||files.voice||s.muted.includes('配音')||spoken===segment)return
 spoken=segment;window.speechSynthesis.cancel()
 const [from,to]=s.dict.split('=')
 const u=new SpeechSynthesisUtterance(from&&to?text.replaceAll(from,to):text)
 u.voice=v;u.lang=v.lang;u.volume=s.vVol/100;u.rate=rate
 window.speechSynthesis.speak(u)
}
function mix(){
 for(const id of ['music','voice']){
 let el=$('#'+id),isVoice=id==='voice'
 el.volume=s.muted.includes(isVoice?'配音':'BGM')?0:(isVoice?s.vVol:s.bVol*(s.duck?.5:1))/100
 el.playbackRate=rate
 }
}
function sync(){
 mix()
 for(const id of ['music','voice']){
 if(!files[id])continue
 const el=$('#'+id);if(el.src!==files[id].url)el.src=files[id].url
 const cue=()=>{if(!playing)return;el.currentTime=id==='music'?(pos+offset())%el.duration:Math.min(el.duration,pos+offset())}
 if(el.readyState)cue();else el.onloadedmetadata=cue
 el.play().catch(err=>{if(err.name!=='AbortError')toast('无法播放该音频，请换一个文件')})
 }
}
function play(){
 if(playing)return stop()
 playing=true;$('#play').innerHTML=I('pause')
 if(pos>=playerLen()-.01)pos=0
 sync();let last=performance.now()
 function draw(now){
 if(!playing)return
 pos=Math.min(pos+(now-last)/1000*rate,playerLen());last=now;paint()
 if(pos>=playerLen())stop()
 }
 frame=setInterval(()=>draw(performance.now()),1000/30)
}
function seek(p){pos=clamp(p,0,playerLen());if(playing)sync();paint()}
function atTime(t,v=revision()){
 const [i,j]=coord(Math.min(299.999,t)),c=s.chapters[i]
 const active=[...(v?.edits||[]),...(s.stage===3?s.extra||[]:[])].filter(e=>t>=e.start&&t<e.end)
 const has=mode=>active.some(e=>e.mode===mode)
 const newPic=[...active].reverse().find(e=>e.art!==undefined)
 return {pic:newPic?.art??c.shots[j].art,line:c.lines[j],name:c.title,caption:has('放大字幕'),punch:has('加强开场'),i,j}
}
function paint(){
 const screen=$('#screen');if(!screen)return
 const t=Math.min(pos,playerLen()-.001)+offset(),f=atTime(t),part=t%10
 const key=[f.i,f.j,f.pic,f.caption,f.punch,sub,s.version].join('-')
 if(screen.dataset.key!==key){
 screen.dataset.key=key
 screen.innerHTML=art(f.pic,'scene '+['filmLook','mono','clear'][['电影纪实','黑白影像','明亮自然'].indexOf(s.look)])+
 `<div class="sceneText"><small>${pad(f.i+1)}　/　${H(f.name)}</small><strong>${H(f.punch?s.project.name:f.i===0?s.project.short:f.name)}</strong></div>
 <span class="sub ${f.caption?'big':''}">${sub?H(f.line):''}</span><small class="water">${s.stage===2?'DEMO':'全片'}　·　动态分镜</small>`
 }
 $('.scene').style.transform='scale('+(1+part*(f.punch?.023:.009))+')'
 $('.sceneText').style.opacity=f.punch?1:f.j===0?clamp(5-part,0,1):0
 $('.sub').style.opacity=Math.min(1,(10-part)*3)
 $('#clock').textContent=tc(pos)+'.'+pad((pos%1)*30)+' / '+tc(playerLen())
 $('#scrub').value=pos;$('#scrub').style.setProperty('--pct',pos/playerLen()*100+'%')
 if($('#needle'))$('#needle').style.left=pos/playerLen()*100+'%'
 if(playing)speak(f.line,f.i*6+f.j)
}
function film(){
 return `<div class="monitor"><div class="screenbox"><div id="screen" data-a="play"></div></div>
 <div class="transport"><div class="row">${B('prev','','prev','','上一帧')}<button id="play" data-a="play" aria-label="播放或暂停">${I('play')}</button>${B('next','','next','','下一帧')}<span id="clock"></span><span class="spacer"></span>
 ${B('speed',rate+'×')}${B('sub','字幕','',sub?'on':'')}${B('expand','','full','','放大或还原')}</div>
 <input id="scrub" type="range" min="0" max="${playerLen()}" step="0.001" aria-label="播放位置"></div></div>`
}
function timeline(){
 const count=playerLen()/10
 return `<div class="timeline"><div class="row between"><h3>时间轴 <small>· 示意</small></h3><div class="row">${B('zoomout','−')}<small>${zoom}×</small>${B('zoomin','+')}${s.stage===2?B('mark','批注','flag','tiny'):B('assets','替换','folder','tiny')}${B('mix','混音','sound','tiny')}</div></div>
 <div class="tracks"><div class="trackNames">${s.tracks.map((x,i)=>B('track:'+i,x,s.locked.includes(x)?'lock':'settings','tiny')).join('')}</div>
 <div class="trackScroll"><div class="lanes" style="width:${zoom*100}%"><i id="needle"></i>${s.tracks.map(x=>`<div class="lane lane${trackNames.indexOf(x)}" data-a="locate">
 ${x==='BGM'&&!files.music?'<small class="silent">无配乐</small>':x==='音效'?'<small class="silent">未添加</small>':x==='标记'?s.notes.map(n=>`<i style="left:${(n.start-offset())/playerLen()*100}%"></i>`).join(''):Array.from({length:count},(_,i)=>{
 const frame=atTime(offset()+i*10)
 const label= x==='主画面'&&!(i%(count===12?3:6))?tc(i*10):''
 const blank=x==='标题'&&i%6!==0&&!frame.punch||x==='动画'&&i%3!==2||x==='补充画面'&&![1,3].includes(i%6)
 return `<span class="${blank?'blank':''}">${label?'<b>'+label+'</b>':''}${x==='主画面'?art(frame.pic,'clip'):x==='字幕'?H(frame.line):x==='标题'&&!blank?H(frame.name):''}</span>`
 }).join('')}</div>`).join('')}</div></div></div></div>`
}
function audioNote(){
 return [files.voice?.name||(s.voice==='文件'?'请重新导入配音':localVoice()?'本机中文朗读':'无本机音色 · 字幕预演'),files.music?.name||(s.bgm==='文件'?'请重新导入 BGM':'无配乐')].join('　·　')
}
function settings(){
 return `<div class="padded stack">${titlebar('声音与画面')}${B('audio:voice','配音 · '+(files.voice?.name||s.voice),'sound','outline')}${B('audio:music','BGM · '+(files.music?.name||s.bgm),'layers','outline')}${note(audioNote())}
 ${B('style',s.look,s.lookLock?'lock':'eye','outline')}${B('assets','素材库','folder','outline')}
 <hr><h3>样片范围</h3>${field('从以下章节开始 · 连续两分钟',select('offset',s.chapters.slice(0,4).map(c=>c.title),s.chapters[s.offset/60].title))}
 ${field('预演质量',select('quality',['流畅','高清'],s.quality))}
 ${note('使用动态分镜预演。画质、成本与生成时间均为演示值。')}</div>`
}
function review(){
 return `<div class="padded stack">${titlebar('导演意见',B('versions','v'+s.version,'history','outline'))}
 ${B('mark','添加时间批注','plus','outline')}
 ${s.notes.length?s.notes.map((x,i)=>`<div class="brief">${B('noteAt:'+i,tc(x.start-s.offset)+' – '+tc(x.end-s.offset),'flag','tiny')}<p>${H(x.text)}</p>${x.done?note('已用于 v'+x.done):B('impact:'+i,'查看修改方案','spark','outline')+B('discard:'+i,'撤销')}</div>`).join(''):tip('试试在 00:15 添加「这句字幕太小」，再对比修改前后的效果。')}
 ${B('versions','版本对比与恢复','compare','outline')}<hr>${note('样片方案 · '+s.sample+' / '+s.quality)}${B('mix','声音与混音','sound')}${B('assets','素材库与替换','folder')}${B('redo','重设音频与范围','refresh')}${note(audioNote())}</div>`
}
function screening(){
 const ready=!!s.version
 const left=side(`<div class="rail"><h3>样片分镜</h3>${Array.from({length:12},(_,j)=>{
 const x=atTime(s.offset+j*10)
 return `<button class="shotItem" data-a="jumpShot:${j}">${art(x.pic,'mini')}<span>${tc(j*10)}<small>${H(s.chapters[x.i].shots[x.j].dir)}</small></span></button>`}).join('')}</div>`)
 const intro=`<div class="padded stack">${titlebar('准备两分钟 Demo',B('drawer:right','调整参数','settings','outline onlyMobile'))}
 ${art(atTime(s.offset).pic,'poster',`<div><small>${H(s.look)}　/　02:00</small><strong>${H(s.project.short)}</strong></div>`)}
 <h2>${H(s.project.name)}</h2>${note('已确认文案与脚本　·　'+tc(s.offset)+' 至 '+tc(s.offset+120)+'　·　12 个镜头')}
 <div class="grid2">${B('audio:voice','选择配音','sound','outline')}${B('audio:music','选择 BGM','layers','outline')}</div>
 ${tip('可直接生成，或先指定文件。自动模式会抽选示例音色，无可用的授权音乐时保留无配乐版本。')}</div>`
 return [main(ready?film()+timeline():intro,ready?'editPanel':'overflow'),left,side(ready?review():settings(),true),
 ready?B('demoOK','确认 Demo v'+s.version+'，进入全片','check','primary'):B('makeDemo','生成 2 分钟 Demo','play','primary'),audioNote()]
}
function createVersion(edit,from=revision()){
 const edits=from?[...from.edits]:[];if(edit)edits.push(edit)
 s.versions.push({edits,reason:edit?.text||(from?'恢复 v'+(s.versions.indexOf(from)+1):'首版动态分镜')});s.version=s.versions.length;invalidate(2)
}
const effects=['放大字幕','加强开场','更换画面']
function impact(i){
 const x=s.notes[i],mode=/字|大/.test(x.text)?effects[0]:/换|画面/.test(x.text)?effects[2]:effects[1]
 modal('局部返修 · v'+s.version,note(tc(x.start-s.offset)+' – '+tc(x.end-s.offset)+'　'+x.text)+field('选择本次修改',select('effect',effects,mode))+tip('只修改指定区间，保留原始台词与配音。预计重做 '+Math.ceil((x.end-x.start)/10)+' 个镜头，模拟消耗 1 单位。')+
 note('已锁定 · '+(s.locked.join('、')||'无')),'生成新版本',()=>{
 const mode=val('effect'),track=mode===effects[0]?'字幕':mode===effects[1]?'标题':'主画面'
 if(s.locked.includes(track)){toast(track+'已锁定，请先从时间轴解锁');return false}
 run('局部返修',['检查锁定','更新'+track,'生成对比版本'],()=>{
 createVersion({...x,mode,...(mode===effects[2]?{art:(atTime(x.start).pic+1)%16}:{})});x.done=s.version;pos=x.start-s.offset;drawer=''
 },x.text);return false
 })
}
Object.assign(A,{
 play,prev(){stop();seek(pos-1/30)},next(){stop();seek(pos+1/30)},sub(){sub=!sub;$('#screen').dataset.key='';$('[data-a=sub]').classList.toggle('on',sub);paint()},
 speed(){rate=rate===2?1:rate+.5;mix();$('[data-a=speed]').textContent=rate+'×'},
 expand(){$('.monitor').classList.toggle('expanded')},
 zoomin(){zoom=clamp(zoom+1,1,6);render()},zoomout(){zoom=clamp(zoom-1,1,6);render()},
 locate(k,b,e){seek((e.clientX-b.getBoundingClientRect().left)/b.clientWidth*playerLen())},
 jumpShot(k){if(s.version){drawer='';render();seek(k*10)}else{const f=atTime(s.offset+k*10);modal('镜头 '+(+k+1),art(f.pic,'hero')+note(f.line))}},
 audio(id){
 const v=id==='voice',value=v?s.voice:s.bgm
 modal(v?'选择配音':'选择背景音乐',field('使用方式',select('audioMode',v?['自动','文件',...voices]:['自动','文件','无配乐'],value))+
 field('本机音频 · 仅当前页面有效',box('audioFile','','','file','accept="audio/*"'))+
 (v?B('listen','试听示例音色','play','outline')+field('本机朗读发音替换',box('dict',s.dict,'例如 行家=航家'))+note('样声用于选择音色。预演用已导入的配音，或设备提供的本机中文朗读。'):note('自动选择仅限获准素材。本地示例音乐库为空，自动模式会保留无配乐预演。'))+
 '<audio id="testAudio" controls hidden></audio>','应用',()=>{
 const file=$('#audioFile').files[0],mode=file?'文件':val('audioMode')
 if(mode==='文件'&&!file&&!files[id]){toast('请先选择一个音频文件');return false}
 if(file||mode!=='文件'){if(files[id])URL.revokeObjectURL(files[id].url);delete files[id];$('#'+id).removeAttribute('src')}
 if(file){
 files[id]={name:file.name,url:URL.createObjectURL(file)}
 const audio=$('#'+id);audio.preload='auto';audio.src=files[id].url;audio.load()
 }
 if(v){s.voice=mode;s.dict=val('dict')}else s.bgm=mode
 })},
 listen(){const name=voices.includes(val('audioMode'))?val('audioMode'):voices[0];const a=$('#testAudio');a.src='assets/voice-'+name+'.mp3';a.hidden=false;a.play().catch(()=>toast('样声不可用'))},
 style(){modal('视觉风格',art(atTime(s.offset).pic,'hero')+field('风格',select('look',['电影纪实','黑白影像','明亮自然'],s.look))+field('视觉规范',area('style',s.styleNote))+tick('frozen','冻结风格',s.lookLock),'应用',()=>{
 if(s.lookLock&&$('#frozen').checked&&(s.look!==val('look')||s.styleNote!==val('style')))return toast('请先取消冻结'),false
 s.look=val('look');s.styleNote=val('style');s.lookLock=$('#frozen').checked
 })},
 makeDemo(){run('样片生成',['选择音色与素材','合成 12 个分镜','对齐字幕与时间轴'],()=>{s.sample=s.voice==='自动'?voices[Math.floor(Math.random()*3)]:s.voice;createVersion();pos=0;drawer=''})},
 redo(){modal('重新设置样片',note('保留稿件并清除当前样片、批注及后续交付进度。'),'重设',()=>{invalidate(2);s.versions=[];s.version=0;s.notes=[];pos=0})},
 mark(){
 if(s.stage===3)return A.assets()
 const t=Math.min(119,Math.floor(pos))
 modal('添加审片意见 · '+tc(t),`<div class="grid2">${field('开始 · 秒',box('start',t,'','number'))}${field('结束 · 秒',box('end',Math.min(t+10,120),'','number'))}</div>`+field('你希望怎么改？',area('opinion','','例如 这句字幕太小'))+B('example','这句字幕放大些','','pill'),'查看影响',()=>{
 const start=+val('start'),end=+val('end')
 if(start<0||end<=start||end>120||!val('opinion')){toast('请填写意见和有效的 0–120 秒区间');return false}
 s.notes.unshift({start:start+s.offset,end:end+s.offset,text:val('opinion'),v:s.version});render();impact(0);return false
 })},
 example(){$('#opinion').value='这句字幕放大些'},impact,discard(k){s.notes.splice(+k,1);render()},noteAt(k){drawer='';render();seek(s.notes[k].start-s.offset)},
 versions(){
 const t=s.offset+Math.min(pos,119.99)
 modal('版本对比 · '+tc(pos),`<div class="grid2">${s.versions.map((v,i)=>{const f=atTime(t,v);return `<div class="stack">${art(f.pic,'hero',`<span class="sub ${f.caption?'big':''}">${H(f.punch?s.project.name:f.line)}</span>`)}<b>v${i+1} · ${H(v.reason)}</b>${B('restore:'+i,s.version===i+1?'当前版本':'恢复为新版本','','outline','',s.version===i+1)}</div>`}).join('')}</div>`,null,null,true)
 },restore(k){createVersion(null,s.versions[k]);closePop();render()},
 demoOK(){if(s.notes.some(x=>!x.done))return toast('右侧还有待处理批注，请先修改或撤销')
 modal('确认 Demo v'+s.version,note('沿用 '+tc(s.offset)+' – '+tc(s.offset+120)+' 的画面、声音与修改记录。剩余 3 分钟按照已确认脚本制作。')+tip(audioNote()),'确认并进入完整制作',()=>{
 s.approved=s.version;s.stage=s.open=3;pos=0;drawer='';if(!s.title)initPackage()
 })},
 mix(){modal('混音台',field('配音音量',box('vVol',s.vVol,'','range'))+field('音乐音量',box('bVol',s.bVol,'','range'))+tick('duck','旁白期间将音乐音量减半',s.duck)+note(audioNote()),'应用混音',()=>{s.vVol=+val('vVol');s.bVol=+val('bVol');s.duck=$('#duck').checked;mix();if(s.stage===3)invalidate(3)})},
 track(k){const x=s.tracks[k];modal(x+'轨',tick('locked','锁定此轨',s.locked.includes(x))+B('up:'+k,'上移一轨','layers','outline','',+k===0)+(['配音','BGM'].includes(x)?B('mix','混音','sound','outline'):B('assets','查看素材','folder','outline')),'应用',()=>{if($('#locked').checked!==s.locked.includes(x))toggle(s.locked,x)})},
 up(k){s.tracks.splice(k-1,0,s.tracks.splice(k,1)[0]);closePop();render()},
 assets(){
 const t=Math.min(pos+offset(),299.99),f=atTime(t)
 modal('素材库 · 当前镜头',note(s.version?'本地示例图集 · 点击替换当前 10 秒的画面。':'本地示例图集 · 生成样片后可替换镜头。')+`${select('assetFilter',['全部素材','可用示意图','待补实拍'],'全部素材')}<div class="assetGrid">${Array.from({length:16},(_,i)=>`<button data-a="replace:${i}" class="${i===f.pic?'on':''}">${art(i,'mini')}</button>`).join('')}</div>
 <details id="pending"><summary>待补 / 未授权 · 5 个实拍位</summary>${note(s.chapters.map((c,i)=>stamp(i,2)+' '+c.title).join(' · '))}</details>`)
 },
 replace(k){
 if(!revision())return toast('请先生成样片')
 if(s.locked.includes('主画面'))return toast('主画面已锁定')
 const start=Math.min(290,Math.floor((pos+offset())/10)*10),edit={start,end:start+10,art:+k,text:'替换镜头'}
 if(s.stage===3&&((start>=s.offset&&start<s.offset+120)||s.holds.includes(Math.floor(start/60))))return toast('样片或章节已锁定，请先返回对应阶段')
 if(s.stage===2)createVersion(edit);else{s.extra=s.extra||[];s.extra.push(edit);invalidate(3)}
 closePop();render()
 }
})
document.addEventListener('input',e=>{
 if(e.target.id==='scrub')seek(+e.target.value)
 if(e.target.id==='offset'){s.offset=e.target.selectedIndex*60;render()}
 if(e.target.id==='quality'){s.quality=e.target.value;save()}
})
let auditionURL
document.addEventListener('change',e=>{
 if(e.target.id==='assetFilter'){$('.assetGrid').hidden=e.target.selectedIndex===2;$('#pending').hidden=e.target.selectedIndex===1;$('#pending').open=e.target.selectedIndex===2}
 if(e.target.id==='look')$('.modalbody .hero').className='art hero '+['filmLook','mono','clear'][e.target.selectedIndex]
 if(e.target.id!=='audioFile'||!e.target.files.length)return
 const a=$('#testAudio');if(auditionURL)URL.revokeObjectURL(auditionURL)
 auditionURL=URL.createObjectURL(e.target.files[0]);a.src=auditionURL;a.hidden=false;$('#audioMode').value='文件'
})
pop.addEventListener('close',()=>{if(auditionURL)URL.revokeObjectURL(auditionURL);$('#testAudio')?.pause()})
