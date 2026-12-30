const $=s=>document.querySelector(s),sy=$('#sy'),main=$('#content'),modal=$('#modal'),boot=$('#bootHost')
const esc=s=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))
const I=(k,n=17,c='')=>`<svg aria-hidden="true" class="${c}" width="${n}" height="${n}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" fill="none">${icons[k]||icons.Orbit}</svg>`
const B=(a,v,c='',d='')=>`<button type="button" data-a="${a}" class="${c}" ${d}>${v}</button>`,S=(a,k,label,c='')=>B(a,I(k,17),'square '+c,`aria-label="${label}" title="${label}"`),P=(a,v,i='')=>B(a,(i?I(i,16):'')+v,'primary'),Q=(a,v,i='')=>B(a,(i?I(i,16):'')+v,'secondary'),tag=(x,c='')=>`<span class="tag ${c}">${x}</span>`,ico=(x,c='sky',w=17)=>`<span class="ico ${c}">${I(x,w)}</span>`,tip=(t,k='ShieldCheck')=>`<div class="hint">${I(k,16)}<span>${t}</span></div>`,foot=(...btn)=>`<div class="row foot">${btn.join('')}</div>`,box=(x,t='')=>`<div class="box">${t?`<span class="label">${t}</span>`:''}${x}</div>`,bar=(x,c)=>`<div class="track ${c}"><div style="width:${x}%"></div></div>`,wave=()=>`<span class="listen">${[5,11,17,9,14,7,4].map(h=>`<i style="height:${h}px"></i>`).join('')}</span>`
const scenes=[
 ['NotebookPen','个人复盘','从今天的简报里，挑一条值得留下的新证据。','brief','知识收集 · 专题更新'],
 ['Lightbulb','灵感收集','保留当时的原话，过几天再判断它的价值。','idea','记下一句灵感'],
 ['BookOpen','书籍阅读','把《小店日记》里的经营问题交给视频制作。','send','查看已保存的阅读任务'],
 ['ChartNoAxesCombined','投资体系','拿出原来的承诺，核对两期年报里的数字。','invest','打开年报对照'],
 ['Clapperboard','视频制作','从开场文案开始，逐句核验样片和旁白。','go:5','打开旁白复验'],
 ['BriefcaseBusiness','工作相关','拆解岗位要求，留下一个面试时要问的问题。','note:5','整理面试问题'],
 ['Film','个人爱好','在片单里记录一个值得回看的镜头。','note:6','写观影片段'],
 ['Radar','副业雷达','用最小的一次实验检验付费需求。','note:7','设计需求验证'],
 ['PanelsTopLeft','自媒体工作台','把一个具体问题扩写成标题与开篇。','note:8','编辑母稿开篇']
]
const defaults=()=>({brief:0,draft:'出片前先录十秒样音，检查数字、停顿和尾音，再决定是否录完整段。',text:'卖了 100 元，为什么钱箱里只有 60 元？',current:'',due:14,share:0,video:0,invest:false,pauses:[false,false],counts:[7,2],note:{},extras:[],update:'',mem:false,candidate:false,logs:[],filter:0,node:0,selected:false})
let d=defaults(),view=0,focus=false,light=false,still=matchMedia('(prefers-reduced-motion: reduce)').matches,quiet=false,core=null,mode=0,busy=false,dialog='',returnTo=null,tipTimer,voiceTimer,bootTimer,bt2,baseTime=Date.now(),qtext=''
const tabs=[['Orbit','共生中枢'],['ListChecks','任务调度'],['Waypoints','记忆图谱'],['LayoutGrid','九个场景']]
let dateLabel=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric'}),timeVal=()=>new Date().toTimeString().slice(0,8)
function clock(){let t=$('#clock');if(t)t.textContent=timeVal()}
setInterval(clock,1000)
function log(t,a,k='CircleCheck',color='mint'){d.logs.unshift([timeVal().slice(0,5),t,a,k,color])}
const seedlog=[['09:37','已定位两份年报的原页','invest','Search','sky'],['09:26','简报找到一条新依据','brief','Newspaper','warm'],['09:12','《小店日记》摘记已保存','send','BookOpen','lilac'],['08:50','晨间简报已整理','daily','CheckCheck','mint']]
const events=(all=false)=>`<div class="events">${[...d.logs,...seedlog].slice(0,all?80:4).map(([t,m,a,k,c])=>B(a,`${I(k,15,c)}<span class="grow"><b>${esc(m)}</b><time>${t}</time></span>`,'line')).join('')}</div>`
function taskList(){
 const j=(idx,title,scene,n,unit,icon,c,g,done=false)=>[icon,title,scene,done?'已完成':d.pauses[idx]?'已暂停':'进行中',done?n:d.counts[idx],n,unit,g,c,'job:'+idx]
 return [j(0,'样片旁白复验','视频制作',12,'段','Clapperboard','lilac','本机',d.counts[0]===12),j(1,'年报承诺对照','投资体系',3,'项','ChartNoAxesCombined','sky','DSH',d.invest),
 ['Newspaper','更新视频创作专题','个人复盘',d.brief?'已完成':'待确认',d.brief?1:0,1,'条','DSH','warm','brief'],
 ...(d.share?[['BookOpen','小店日记 · 视频开场','书籍阅读',d.share===1?'待确认':d.share===4?'已暂停':d.share===3?'已完成':'进行中',d.share===4?(d.frozenAt||1):d.share,3,'步','本机','mint','send']]:[]),
 ...d.extras.map((v,i)=>['CircleDot',v.title,scenes[v.scene][1],v.done?'已完成':'待开始',v.done?1:0,1,'项',v.provider,'mint','extra:'+i])]
}
const pending=()=>taskList().filter(t=>t[3]==='待确认').length, running=()=>taskList().filter(t=>t[3]==='进行中').length
function title(k,n,a='go:1',v='全部'){return `<div class="cap"><h3>${I(k,17,'sky')}${n}</h3>${a?B(a,v+I('ChevronRight',14)):v}</div>`}

function orbitUI(){
 let set=[['brief','Newspaper',d.brief?'专题已更新':'专题待确认',d.brief?'v7 · 查看对比':'1 条新建议','warm'],['invest','ChartNoAxesCombined','年报对照',d.invest?'已复核':'2 / 3 项','sky'],['send','Clapperboard','读书短片',['准备交接','待接收','待验收','文案已验收','已冻结'][d.share],'lilac'],['go:2','BrainCircuit','记忆图谱',d.mem?'偏好已批准':'1 条候选','mint']]
 return `<div class="orbitUI"><svg class="leaders" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">${[[13,21,29,38],[87,21,71,38],[13,78,29,62],[87,78,71,62]].map(([x,y,a,b])=>`<path d="M${x} ${y}H${x<50?23:77}L${a} ${b}" stroke="var(--sky)" opacity=".6" fill="none" stroke-width="1" vector-effect="non-scaling-stroke"/><circle cx="${a}" cy="${b}" r=".45" fill="var(--mint)"/>`).join('')}</svg>${set.map(([a,k,t,v,c])=>B(a,`${ico(k,c)}<span><b>${t}</b><small>${v}</small></span>`,'orbslot hover')).join('')}</div>`
}
function summon(){
 show('summon','SYMBIO  /  '+names[view],'查找任务或打开场景',`<form class="composer" id="invoke">${I('AudioLines',22,'mint')}<input maxlength="120" placeholder="输入指令，例如「核对年报」" autocomplete="off" aria-label="快捷指令" id="invokeinput"><button aria-label="提交快捷指令" type="submit" class="primary">${I('ArrowUp',20)}</button></form><div class="quick">${Q('daily','今日简报')}${Q('send','摘记转视频')}${Q('invest','核对年报')}</div>${tip('打开其他任务后，关闭面板即可回到当前视图。')}`)
 $('#invoke').onsubmit=e=>{e.preventDefault();command($('#invokeinput').value)};$('#invokeinput').focus()
}


function home(){
 let list=taskList(),wait=pending(),rn=running(),a=!d.brief?['brief','知识收集','更新「视频创作」专题','今日简报找到 1 条新依据，建议补充录音前的检查步骤。','审阅建议']:d.share===1?['send','视频制作','接收一则阅读摘要','阅读任务只共享了一段文字，等待你核对用途和期限。','核对摘要']:['send','跨场景协作',d.share?'查看《小店日记》':'把摘记变成视频开场',d.share?'查看已授权的摘要与交接进度。':'把一个问题交给视频制作，原书和私人批注留在阅读场景。',d.share?'查看交接':'准备摘要']
 let entries=[['08:50','晨间简报','个人复盘','daily','done'],['09:40','复核专题更新','知识收集','brief',d.brief?'done':'current'],['11:00','核对年报承诺','投资体系','invest',d.invest?'done':d.brief?'current':''],['15:30','制作读书短片','视频制作','send',d.share===3?'done':d.invest&&d.brief?'current':'']]
 return `<div class="desk"><aside class="wing leftWing"><section class="tile">${title('CalendarDays','今日安排','day','日程')}<div class="timeline">${entries.map(([t,v,s,k,c])=>B(k,`<time>${t}</time><i></i><span class="grow"><b>${v}</b><small>${s}</small></span>`,'line '+c)).join('')}</div></section><section class="tile">${title('Activity','后台任务')} ${list.slice(0,2).map(([k,v,s,h,x,y,u,g,c,a])=>B(a,`${ico(k,c)}<b>${v}</b><span class="m ${c}">${x}/${y}</span>${bar(100*x/y,c)}<small>${g} · ${h==='进行中'?(k==='Clapperboard'?'正在核对停顿':'正在核对口径'):h}</small>`,'job')).join('')}</section></aside>
 <section class="center"><div id="greet"></div><div class="visual"><div id="nest"></div>${focus?orbitUI():''}${S('focus',focus?'Minimize':'Maximize',focus?'退出专注':'专注模式','stageBtn')}</div>
 <div class="inputArea"><div id="speak"></div><div id="normal"><div id="begin"></div><form class="composer" id="cmd">${Vb('free',I('Mic',20),'square','开启本机自由语音对话')}<input aria-label="给共生一句指令" autocomplete="off" maxlength="120" id="query" value="${esc(qtext)}" placeholder="给共生一句指令…"><kbd>⌘ J</kbd><button class="primary" aria-label="提交指令" type="submit">${I('ArrowUp',21)}</button></form>
 <div class="quick">${[['daily','Newspaper','今日简报'],['send','Clapperboard','摘记转视频'],['invest','ChartNoAxesCombined','核对年报']].map(([a,k,t])=>B(a,I(k,14)+t)).join('')}</div></div></div></section>
 <aside class="wing rightWing"><section class="tile wline"><div class="cap"><h3>${I(wait?'ClipboardCheck':'CircleCheck',17,wait?'warm':'mint')}${wait?'待你确认':'已处理完毕'}</h3><span class="count ${wait?'warm':'mint'}">0${wait}</span></div><div class="decision">${tag(a[1],wait?'warm':'mint')}<h3>${a[2]}</h3><p>${a[3]}</p>${B(a[0],a[4]+I('ArrowRight',16),wait?'primary':'secondary')}</div></section>
 <section class="tile">${title('History','最近动态','history','全部')}${quiet?'<div class="hint">免打扰已开启。可在设置中恢复动态。</div>':events()}</section></aside></div>`}
function page(h,k,p,v,action=''){return `<div class="page"><div class="between wrap"><div><div class="eyebrow">${k}</div><h1>${h}</h1></div>${action}</div><p class="lead">${p}</p>${v}</div>`}
function tasks(){let filters=['全部','待确认','进行中','待开始','已暂停','已完成'],list=taskList()
 return page('任务调度','MISSION CONTROL','按场景查看执行进度。点开任一任务，核对当前步骤或补充要求。',`<div class="filter">${filters.map((n,i)=>B('filter:'+i,n+' '+list.filter(t=>!i||n===t[3]).length,i===d.filter?'sel':'')).join('')}</div><div class="sheet">${list.filter(t=>!d.filter||t[3]===filters[d.filter]).map(([k,v,s,h,x,y,u,g,c,a])=>B(a,`<span class="row">${ico(k,c)}<span><b>${esc(v)}</b><br><small>${s}</small></span></span><span class="stage"><small>${x} / ${y} ${u}</small>${bar(100*x/y,c)}</span><span class="backend mute">${g}</span>${tag(h,h==='待确认'?'warm':h==='进行中'?'mint':'')}${I('ChevronRight',16,'mute')}`,'taskrow hover')).join('')||'<div class="box">当前分类没有任务。</div>'}</div>`,P('new','新建任务','Plus'))}
function scenePage(){return page('九个场景','WORKSPACES','每个场景保留自己的资料与会话。打开一个场景，试试它的代表操作。',`<div class="grid">${scenes.map(([k,n,v,a,t],i)=>B(a,`<div class="between">${ico(k,['mint','warm','sky','sky','lilac','mint','warm','mint','sky'][i],21)}<span class="m mute">⌘ ${i+1}</span></div><div><h3>${n}</h3><p>${v}</p></div><span class="row mint" style="font-size:13px;margin-top:auto">${t}${I('ArrowUpRight',15)}</span>`,'item')).join('')}</div>`)}
function nodes(){return [
 [50,50,'BookOpen','小店日记','书籍阅读 · 已存任务','原文提到有些老客会赊账。下面的金额是为理解问题构造的例子，不能当作书里的原句。','send','查看阅读任务'],
 [20,22,'NotebookPen','读者假设','书籍阅读 · 练习','假设当天卖了 100 元，收现 60 元，差额可能来自赊账。没有成本与费用，无法判断利润。','send','预览交接'],
 [78,22,'Clapperboard','视频开场','视频制作 · '+(['未授权','待接收','已接收','已验收文案','已冻结'][d.share]),d.share===4?'授权已经收回，无法继续访问原摘要。':d.share>=2?'已接收的文字：'+d.text:'只有你确认过的摘要能进入视频场景。没有权限读取原书或批注。','send','查看协作状态'],
 [20,78,'StickyNote','录音复盘','个人复盘 · 示例','上周两次录音，先试读的一次返工较少。样本太少，尚不能确定因果。','candidate','查看记忆候选'],
 [78,78,'FileText','视频创作专题','知识收集 · v'+(6+d.brief),d.brief?d.draft:'当前版本仅记录了按镜头检查台词，还没有写入样音检查建议。','brief','查看专题'],
 [50,12,'Link2','交接摘要','书籍阅读 · 摘要草稿',d.text,'send','查看范围'],
 [50,88,'BrainCircuit',d.mem?'试录偏好':'候选偏好',d.mem?'已批准 · 个人复盘':'候选 · 尚未生效','旁白包含金额时，先试录十秒，检查数字和单位之间的停顿。','candidate','管理偏好']
 ].map(x=>x.map(v=>v==='StickyNote'?'NotebookPen':v))}

const states=[
 ['12.02','提出问题','明明留了时间，书怎么没读完？','这周为了改旁白，两个读书的晚上都被占用了。','只记了重录次数，没有记录稿件长度和具体出错句。','下次同时记录稿长、数字读法和重录次数。','12.02 · 周复盘','现场记录'],
 ['12.05','留下判断','先录十秒，返工会少一些吗？','周三重录了 3 次，问题集中在金额和停顿。','全稿录完才发现问题。还没有试读后的对照。','下一次先试读含数字的一句，再录完整旁白。','12.05 · 录音笔记','待检验的假设'],
 ['12.12','看到结果','这次一次通过，能归功于试读吗？','周五先试读了 10 秒，正式录制时没有返工。','这次的稿件更短，句子也更简单。一次结果不能证明因果。','把试读写成可选的检查步骤，继续观察。','12.12 · 样片复验','新增证据'],
 ['12.30','今天回看','把检查步骤写下来，保留疑问。','两次录音经历不同。今天的简报把摘记与专题第 3 节对应起来。','缺少多次同样长度、同等难度的对照，无法估计能节省多少时间。','先看简报建议，再决定是否把试读变成长期偏好。','12.30 · 每日简报','复查建议']
]
function rewind(){
 let i=d.era??1,[date,event,t,fact,missing,action,src,badge]=states[i]
 show('rewind','DECISION HISTORY  /  个人复盘','回到当时',`<div class="between"><span class="label" style="margin:0">旁白返工 · 独立合成案例</span>${tag(i===3?'已到今天':'隐藏了后续 '+(3-i)+' 个时间点',i===3?'mint':'warm')}</div>
 <div class="rewind"><div class="between"><span class="m mint">2026 / ${date}</span>${tag(badge,'sky')}</div><h2 style="margin:12px 0 18px;line-height:1.45;font-size:21px">${t}</h2>
 <div class="dual"><div class="box"><span class="label mint">当时已知</span>${fact}</div><div class="box"><span class="label warm">当时还不知道</span>${missing}</div></div>
 <div style="margin:18px 0 6px"><span class="label">当时的下一步</span><b>${action}</b></div><small>${src} · 示例记录</small></div>
 <div class="trail"><input id="scrub" aria-label="选择回看时间" aria-valuetext="${date} ${event}" type="range" value="${i}" min="0" max="3" step="1"><div class="between">${states.map((it,j)=>B('era:'+j,`<time>${it[0]}</time><span>${it[1]}</span>`,j===i?'chosen':'',`aria-pressed="${i===j}"`)).join('')}</div></div>
 ${foot(B('era:'+(i-1),I('ChevronLeft',15)+'上一步','secondary',!i?'disabled':''),i<3?P('era:'+(i+1),'往后看','ChevronRight'):P('brief','查看专题建议','FileText'))}`,true)
 let scrub=$('#scrub')
 scrub.oninput=e=>{
  let j=+e.target.value;d.era=j
  let [date,event,t,fact,missing,action,src,badge]=states[j],wrap=$('.rewind')
  wrap.querySelector('.m').textContent='2026 / '+date
  wrap.querySelector('.tag').textContent=badge
  wrap.querySelector('h2').textContent=t
  wrap.querySelectorAll('.box')[0].lastChild.textContent=fact
  wrap.querySelectorAll('.box')[1].lastChild.textContent=missing
  wrap.querySelector('b').textContent=action
  wrap.querySelector('small').textContent=src+' · 示例记录'
  wrap.previousElementSibling.lastChild.innerHTML=j===3?'已到今天':'隐藏了后续 '+(3-j)+' 个时间点'
  wrap.previousElementSibling.lastChild.className='tag '+(j===3?'mint':'warm')
  scrub.setAttribute('aria-valuetext',date+' '+event)
  document.querySelectorAll('.trail button').forEach((btn,k)=>{btn.classList.toggle('chosen',k===j);btn.setAttribute('aria-pressed',k===j)})
  $('.dialog .foot').innerHTML=B('era:'+(j-1),I('ChevronLeft',15)+'上一步','secondary',!j?'disabled':'')+(j<3?P('era:'+(j+1),'往后看','ChevronRight'):P('brief','查看专题建议','FileText'))
 }
}


function memory(){const n=nodes(),sel=n[d.node],links=[[0,1],[0,5],[5,2],[3,6],[6,4],[4,2]]
 return page('记忆图谱','MEMORY ATLAS','实线连接已确认的记录，虚线表示候选关系或尚未完成的交接。选择节点查看出处。',`<div class="mapArea"><div class="graph"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${links.map(([a,b],i)=>`<line x1="${n[a][0]}" y1="${n[a][1]}" x2="${n[b][0]}" y2="${n[b][1]}" vector-effect="non-scaling-stroke" stroke="${[a,b].includes(d.node)?'var(--mint)':'var(--sky)'}" opacity="${[a,b].includes(d.node)?.85:.45}" stroke-width="1.2" ${[true,true,d.share===2||d.share===3,d.mem,false,false][i]?'':'stroke-dasharray="5 7" class="flowpath"'}/>`).join('')}</svg>${n.map(([x,y,k,t],i)=>B('node:'+i,`<span>${I(k,i?18:25)}</span><b>${t}</b>`,'node '+(i===d.node?'sel ':'')+(i?'':'focusnode'),`style="left:${x}%;top:${y}%" aria-pressed="${i===d.node}"`)).join('')}</div><div class="sheet stack" aria-live="polite"><span class="mint">${sel[4]}</span><h2>${sel[3]}</h2><p class="body">${esc(sel[5])}</p>${tip('仅展示演示资料。关系线不会自动授予读取权限。','LockKeyhole')}${P(sel[6],sel[7],'ArrowUpRight')}</div></div>`,`<div class="row wrap">${Q('candidate',d.mem?'管理记忆':'审阅候选','BrainCircuit')}${P('rewind','回到当时','History')}</div>`)}
function notify(s){let t=$('#toast');t.textContent=s;t.classList.remove('off');clearTimeout(tipTimer);tipTimer=setTimeout(()=>t.classList.add('off'),2900)}
function show(a,k,title,inner,wide=false){
 if(!dialog)returnTo=document.activeElement
 if(!dialog)onDialog();dialog=a;mode=['brief','send','candidate'].includes(a)?2:0;core?.draw()
 modal.innerHTML=`<div class="shade"><section class="dialog ${wide?'wide':''}" role="dialog" aria-modal="true" aria-labelledby="dt"><div class="between dh"><div><div class="eyebrow">${k}</div><h2 id="dt">${title}</h2></div>${S('close','X','关闭')}</div><div class="stack">${inner}</div></section></div>`
 document.body.style.overflow='hidden';$('.dh button').focus({preventScroll:true})
}
function close(repaint=false){dialog='';modal.innerHTML='';document.body.style.overflow='';mode=0;if(repaint)render();else core?.draw();if(returnTo?.isConnected)returnTo.focus({preventScroll:true});returnTo=null}
const setRow=(key,t,p,state)=>`<div class="setting"><div><b>${t}</b><p>${p}</p></div>${B(key,'','switch '+(state?'on':''),`role="switch" aria-checked="${state}" aria-label="${t}"`)}</div>`
function settings(){show('settings','PREFERENCES  /  仅本次演示','中枢设置',`<div>${voiceSettings()}${setRow('light','日间外观','瓷白底色，深青色澜环。',light)}${setRow('still','减少动态效果','冻结光环与流动连线，跳过启动动画。',still)}${setRow('quiet','专注免打扰','暂停自动提醒，保留手动唤起和待确认事项。',quiet)}</div>${tip('日程、复盘和任务均为练习样例。所有编辑只保留在当前页面，刷新即复原。')}<div class="between wrap">${Q('replay','重播启动','Power')}${Q('reset','重置演示','RotateCcw')}</div>`)}
function review(){
 if(d.conflict)return show('conflict','知识收集  /  版本冲突','专题已经在别处修改',`<div class="row">${tag('写入已阻止','warm')}${tag('模拟冲突')}</div><p>这条建议基于 v6。当前版本已改变，我保留了你的编辑，没有写入新内容。</p>${box('<p class="body">'+esc(d.draft)+'</p>','你的草稿')}${tip('真实操作应重新读取最新段落，并逐条核对依据。原型可结束冲突演练，回到原来的 v6 示例。')}${foot(Q('close','稍后核对'),P('resolve','结束演练，重新审阅'))}`)
 if(d.brief)return show('brief','KNOWLEDGE  /  版本对比','视频创作 · v6 → v7',`<div class="row">${tag('已确认 · 模拟写入','mint')}${tag('保留 v6')}</div><div class="dual">${box('按镜头检查台词，标出数字与专有名词。','v6 · 原段落')}${box('按镜头检查台词，标出数字与专有名词。<div class="gap"></div><div class="quote mint">＋ '+esc(d.draft)+'</div>','v7 · 新增 1 段')}</div>${tip('演示中可以撤销这次写入，回到待审状态。真实系统建议用新版本恢复旧内容。')}${foot(Q('undoBrief','撤销演示写入','Undo2'),P('close','完成'))}`,true)
 show('brief','个人复盘  /  知识收集  /  每日简报','更新「视频创作」专题',`<div class="row wrap">${tag('待确认','warm')}${tag('当前 v6')}${tag('1 条建议')}</div><div class="dual">${box('按镜头检查台词，标出数字与专有名词。','当前段落 · 第 3 节')}${box('先录一小段，数字停顿太短时，可以在录整稿前先改。<div class="gap"></div>'+B('source','查看依据 '+I('ArrowUpRight',14),'mint tiny'),'新依据 · 录音复盘摘记')}</div><label><span class="label">拟追加的文字 · 可编辑</span><textarea class="field" id="draft" rows="3" maxlength="400">${esc(d.draft)}</textarea></label><label class="choice"><input type="checkbox" id="agree" ${d.selected?'checked':''}><span>选中这条建议，写入新版本<br><small>保留原段落和旧版本。关闭窗口会保留待办。</small></span></label>${foot(B('stale','模拟版本冲突','ghost'),Q('close','稍后处理'),B('commitBrief','确认写入已选内容','primary',!d.selected||!d.draft.trim()?'disabled':''))}`,true)
}
function send(){
 const key='书籍阅读  /  《小店日记》  →  视频制作', step=Number(d.share),content=`<div class="quote">${esc(d.text)}</div>`
 if(!step)return show('send',key,'把这条摘记做成视频开场',`${tag('已保存的阅读任务 · 合成示例','sky')}<p>原文提到老客赊账。金额是读者构造的例子。可改写提问，后半句沿用赊账示例。</p><label><span class="label">仅分享以下摘要</span><textarea id="abstract" class="field" maxlength="160" rows="2">${esc(d.text)}</textarea></label>${box('<div class="stack"><div><small>用途</small><br>起草十秒开场，不生成成片</div><div><small>验收条件</small><br>用一个问题引入，不推断利润。</div><label class="between">授权期限<select id="expiry" class="field" style="width:110px">'+[1,7,14,30].map(x=>`<option value="${x}" ${x===d.due?'selected':''}>${x} 天</option>`).join('')+'</select></label></div>')}${tip('不会共享整本书、批注、原始会话或其他记忆。摘要送到视频制作协作箱，仍需接收。')}${foot(Q('close','取消'),P('dispatch','确认发送摘要','Send'))}`)
 if(step===4)return show('send',key,'授权已收回',`${tag('依赖任务已冻结','warm')}<p>视频制作无法再使用这份摘要。来源任务仍在书籍阅读中，已经导出的副本不会随授权一起删除。</p>${foot(Q('close','关闭'),P('renew','重新准备摘要'))}`)
 if(step===1)return show('send',key,'接收阅读摘要',`${tag('视频制作 · 协作箱','warm')}${content}<p>仅用于十秒开场，授权 ${d.due} 天。用一个问题引出赊账，不根据现金差额判断利润。</p>${tip('接收后才会创建开场草稿。原文和私人批注仍留在书籍阅读。')}${foot(Q('backShare','退回修改'),P('accept','接收并起草','Clapperboard'))}`)
 show('send',key,step===3?'开场文案已验收':'核对十秒开场',`<div class="row wrap">${tag(step===3?'已验收':'草稿 · 待验收',step===3?'mint':'warm')}${tag('未渲染 · 未发布')}</div>${box(content,'00:00–00:05  /  提问')}${box('先看有没有赊账。只看钱箱，还算不出利润。','00:05–00:10  /  给出线索')}<p class="sm">依据为你分享的阅读摘要 · 授权 ${d.due} 天。时间为分镜建议，尚未试听。</p>${foot(Q('revoke','收回授权'),step===3?P('candidate','复盘录音偏好'):P('finish','验收开场文案','Check'))}`)
}
function invest(){show('invest','投资体系  /  两期年报对照','去年的增长承诺兑现了吗？',`<div class="row wrap">${tag('合成资料','sky')}${tag('仅复核 · 无交易')}${tag(d.invest?'已核对':'待复核',d.invest?'mint':'warm')}</div><div class="dual">${box('<div class="version">≥ 20.00%</div><div class="gap"></div>'+bar(100,'sky')+'<div class="gap"></div>'+B('doc:0','上期年报 · 第 18 页 '+I('ArrowUpRight',14),'sky tiny'),'2025 年披露的次年目标')}${box('<div class="version">15.41%</div><div class="gap"></div>'+bar(77.05,'mint')+'<div class="gap"></div>'+B('doc:1','本期年报 · 第 7 页 '+I('ArrowUpRight',14),'sky tiny'),'2026 年营业收入同比增长')}</div><div class="quote">低于目标下限 <strong class="warm">4.59 个百分点</strong>。两份示例均使用人民币、合并口径、完整会计年度。</div><label><span class="label">失效条件与复查安排</span><textarea id="recheck" class="field" rows="2" maxlength="300" ${d.invest?'readonly':''}>${esc(d.recheck??'如发生合并范围调整，重新核对。下次披露年报时复查。')}</textarea></label>${foot(Q('close','关闭'),d.invest?Q('reopen','重新核对'):P('checked','确认复核记录','Check'))}`,true)}
function job(idx){
 const [k,t,s,h,x,y,u,g,c]=taskList()[idx],end=h==='已完成'
 show('job:'+idx,'任务调度  /  '+s,t,`<div class="between">${tag(h,c)}<span class="m">${x} / ${y} ${u}</span></div>${bar(x/y*100,c)}
 ${box(idx?'已定位目标与本期数值，'+(end?'已确认口径。':'待你最终复核统计口径。'):(end?'所有片段已核对，待本人验收成片。':`下一段为第 ${x+1} 段，检查数字、停顿与尾音。`),g+' · 演示进度')}${!end?`<label><span class="label">补充要求 · 留在此任务</span><input class="field" id="steer" value="${esc(d['steer'+idx]||'')}" maxlength="90" placeholder="例如：仅检查数字的读法"></label>${B('saveSteer:'+idx,'保存补充要求','mint')}`:tip('复核完成与发布分开记录。')}${foot(...(end?[]:[Q('pause:'+idx,d.pauses[idx]?'继续任务':'暂停任务',d.pauses[idx]?'Play':'Pause')]),idx?P('invest','查看对照'):(!end&&!d.pauses[idx]?Q('go:5','进入工作台')+P('step','模拟核对下一段'):P('close','返回')))}`)
}
function candidate(){show('candidate','个人复盘  /  长期记忆','要记住这条录音偏好吗？',`${tag(d.mem?'已批准 · 仅个人复盘':'候选 · 暂不生效',d.mem?'mint':'warm')}<div class="quote">旁白包含金额时，先试录十秒，检查数字和单位之间的停顿。</div>${box('两次示例复盘中，开场报价的数字挤在一起，结尾促销的金额与单位连得太紧。','依据 · 录音复盘摘记')}<p class="sm">只用于个人复盘，不能自动带入视频制作。你随时可以停用。</p>${foot(Q('close','关闭'),P('memoryToggle',d.mem?'停用记忆':'批准这条记忆',d.mem?'Pause':'Check'))}`)}
const noteHints={1:'雨天，便利店门口的伞排成一圈，像一场临时的聚会。',5:'仓库文员的夜班频率是多少？是否有固定白班？',6:'片尾站台的长镜头很安静，回看时留意环境声。',7:'先邀请三位目标用户试用一份样稿，记录实际付费意愿。',8:'合上书，能用自己的话说出刚才读到的一个问题吗？'}
function note(i){let s=scenes[i];show('note:'+i,'九个场景  /  '+s[1],s[4],`<p>${s[2]}</p><label><span class="label">场景草稿</span><textarea rows="4" maxlength="360" class="field" id="note">${esc(d.note[i]??noteHints[i])}</textarea></label>${tip('仅保留在本次演示，不会发布或发送。')}${foot(Q('close','取消'),P('saveNote:'+i,'保存草稿','Check'))}`)}
function newTask(name='',i=0){show('new','任务调度  /  指令预览','确认新任务',`<label><span class="label">这次要做什么</span><textarea class="field" id="what" rows="2" maxlength="120" placeholder="写下任务目标">${esc(name)}</textarea></label><div class="dual"><label><span class="label">所属场景</span><select id="where" class="field">${scenes.map((s,j)=>`<option value="${j}" ${i===j?'selected':''}>${s[1]}</option>`).join('')}</select></label><label><span class="label">拟用后端</span><select id="provider" class="field"><option>DSH</option><option>Codex</option></select></label></div>${tip('只会添加一张模拟任务卡。输入内容不会发给任何模型，未授权使用其他场景资料。')}${foot(Q('close','取消'),P('add','加入任务调度','Plus'))}`)}
function command(s){
 s=s.trim();if(!s){act('help');return}
 qtext='';if($('#query'))$('#query').value=''
 if(/交易|下单|买入|卖出|发布|发微信|删掉|删除|转账/.test(s))return show('blocked','权限边界','这项操作不会执行',`<p>当前原型不能交易、删除资料、发布内容或联系外部账号。你可以先核查数据或保留一份草稿。</p>${foot(Q('close','关闭'),P('new','创建草稿'))}`)
 if(/旁白复验|视频制作/.test(s))return act('go:5');if(/(专题|建议|审阅|待确认)/.test(s))return act(!d.brief||d.share!==1?'brief':'send')
 if(/简报|早报|今天|晨间|今日安排/.test(s))return act('daily')
 if(/视频|摘记|读书|小店/.test(s))return act('send')
 if(/年报|投资|承诺|财报|增长/.test(s))return act('invest')
 if(/回到当时|回放|回看当时/.test(s))return act('rewind')
 if(/记忆|图谱/.test(s))return act('go:2')
 if(/进度|任务调度|后台/.test(s))return act('go:1')
 if(/九个场景|所有场景/.test(s))return act('go:3')
 newTask(s,Math.max(0,scenes.findIndex(v=>s.includes(v[1]))))
}
function startup(){
 close();clearTimeout(bootTimer);clearTimeout(bt2)
 if(still){notify('减少动态效果已开启，可在设置中恢复。');return}
 boot.innerHTML=`<div class="boot"><div class="symbol"><i></i><i></i><i></i>${logo}</div><h2>SYMBIO</h2><div class="load">正在唤醒共生中枢</div>${B('skip','跳过 &nbsp; ESC')}</div>`
 bt2=setTimeout(()=>{if($('.load'))$('.load').textContent='演示空间就绪 · '+pending()+' 项待确认'},1300);bootTimer=setTimeout(()=>act('skip'),2770)
}


function act(a){
 let [v,j]=a.split(':'),i=Number(j)
 if(actions(a,v,i))return
 switch(v){
 case 'go':case 'home':close();view=i||0;focus=false;d.filter=0;render();window.scrollTo(0,0);break
 case 'summon':summon();break
 case 'help':show('help','SYMBIO  /  离线演示','体验共生中枢',`<p>所有数据都在当前页面。点「开启语音体验」，允许本次麦克风采集。共生会先说话，你可以插话说“等一下，讲重点”，或在它说完后追问“举个例子”。说“结束对话”收环。空格打断，Esc 立即关麦。推荐戴耳机。选择「文字接话」全程不开麦。示例常用回答提供男声，自由回答由本机模型生成并用系统声朗读，回答可能有误。失焦、退出或五分钟后关麦。</p>${[['brief','01','审阅一条专题更新','核对出处、修改、勾选，再比较 v6 和 v7。'],['send','02','从阅读到视频','仅分享摘要，在协作箱接收并验收文案。'],['invest','03','复查去年承诺','点开两份模拟年报，核对同一口径。'],['go:2','04','审查一条记忆','选中节点，查看出处、批准或停用偏好。'],['rewind','05','回到当时','拖动时间轴，还原当时能看到的证据。']].map(([a,n,t,y])=>B(a,`<span class="m mint">${n}</span><span class="grow"><b>${t}</b><small>${y}</small></span>${I('ChevronRight')}`,'line hover')).join('')}${tip('⌘J 唤起指令框，Esc 退出。可输入「今天的简报」「核对年报」「摘记转视频」，其他文字可转为任务草稿。浏览器可能占用快捷键。','Command')}${foot(Q('replay','重播启动'),P('close','开始体验'))}`);break
 case 'close':close();break
 case 'focus':focus=!focus;render();window.scrollTo(0,0);break
 case 'replay':startup();break
 case 'skip':clearTimeout(bootTimer);clearTimeout(bt2);boot.innerHTML='';break
 case 'settings':settings();break
 case 'light':case 'quiet':case 'still':{if(v==='light')light=!light;if(v==='quiet'){quiet=!quiet;if(quiet)hush()}if(v==='still')still=!still;render();if(dialog==='settings')settings();break}
 case 'reset':show('reset','RESET','重置当前演示？',`<p>将清除本页新建的任务和编辑内容，恢复原始演示数据。不会影响 Symbio。</p>${foot(Q('settings','返回'),P('clear','重置演示'))}`);break
 case 'clear':resetChat();d=defaults();quiet=false;focus=false;qtext='';baseTime=Date.now();act('home');notify('已恢复初始演示数据');break
 case 'voice':vAction('start');break
 case 'filter':d.filter=i;render();break
 case 'node':d.node=i;render();$('[data-a="node:'+i+'"]')?.focus({preventScroll:true});break
 case 'rewind':rewind();break
 case 'era':d.era=Math.max(0,Math.min(3,i));rewind();break
 case 'candidate':candidate();break
 case 'memoryToggle':d.mem=!d.mem;log(d.mem?'批准了一条复盘偏好':'已停用录音偏好','candidate','BrainCircuit');close(true);notify(d.mem?'已批准，仅限个人复盘':'已停用，仍保留依据');break
 case 'history':show(a,'ACTIVITY  /  本次演示','最近动态',events(true));break
 case 'daily':case 'day':show(a,'MORNING BRIEF  /  12.30',v==='day'?'今天的安排':'早上好，这是今天的简报',`<p>${pending()?`有 ${pending()} 项决定需要你确认。`:'你已处理完所有待确认事项。'}${d.brief?'专题已保存为 v7。':'建议先看录音复盘的新证据。'}</p>${[['brief','09:40','视频创作专题',d.brief?'查看新旧版本':'审阅 1 条补充建议'],['invest','11:00','核对年报承诺',d.invest?'已保存复核结果':'两份示例年报已定位'],['send','15:30','制作读书短片',['准备摘要','等待接收','验收开场','文案已验收','授权已收回'][d.share]]].map(([k,t,n,z])=>B(k,`<time>${t}</time><span class="grow"><b>${n}</b><small>${z}</small></span>${I('ChevronRight',15)}`,'line hover')).join('')}${tip('演示简报仅汇总本页示例任务，不会自动修改专题、批准记忆或导出视频。')}${foot(Q('go:1','查看任务'),P(d.brief?'send':'brief',d.brief?'查看阅读交接':'审阅建议'))}`);break
 case 'brief':review();break
 case 'source':show(a,'个人复盘  /  录音复盘摘记','建议的依据',`<div class="quote">先录一小段，数字停顿太短时，可以在录整稿前先改。</div><p>这是示例资料。一次重录次数变少，不能据此断定试录一定能减少返工。因此建议只追加一个检查步骤。</p>${foot(P('brief','返回审阅','ChevronLeft'))}`);break
 case 'stale':d.conflict=true;d.selected=false;review();break
 case 'resolve':d.conflict=false;review();break
 case 'commitBrief':if(d.conflict||d.brief||!d.selected||!d.draft.trim())break;d.brief=1;log('视频创作专题已保存为 v7','brief');render();review();break
 case 'undoBrief':d.brief=0;d.selected=false;log('已撤销专题写入，恢复 v6','brief','Undo2','warm');render();review();break
 case 'send':send();break
 case 'dispatch':if(!d.text.trim())return notify('摘要不能为空');d.share=1;log('已发送阅读摘要，等待接收','send','Send','warm');render();send();break
 case 'backShare':case 'renew':d.share=0;log('阅读摘要回到草稿','send');render();send();break
 case 'accept':d.share=2;log('视频制作已接收摘要','send','Clapperboard','lilac');render();send();break
 case 'finish':d.share=3;log('十秒开场文案已验收','send');render();send();break
 case 'revoke':show('revoke','书籍阅读  /  授权管理','确认收回这次授权？',`<p>视频制作将停止使用该摘要。依赖它的任务会冻结，已导出的副本无法自动删除。</p>${foot(Q('send','取消'),P('freeze','确认收回'))}`);break
 case 'freeze':d.frozenAt=d.share;d.share=4;log('已收回摘要，依赖任务冻结','send','LockKeyhole','warm');render();send();break
 case 'invest':invest();break
 case 'checked':if(!(d.recheck??'ok').trim())return notify('请补充复查条件');d.invest=true;d.counts[1]=3;log('年报对照已复核','invest');close(true);notify('复核结果已保留在本次演示');break
 case 'reopen':d.invest=false;d.pauses[1]=false;d.counts[1]=2;log('重新核对年报口径','invest');render();invest();break
 case 'doc':show(a,'投研练习  /  合成模拟页',i?'本期年报 · 第 7 页':'上期年报 · 第 18 页',`${box('<h3>示例企业 · '+(i?'2026':'2025')+' 年年度报告</h3><div class="gap"></div><p>'+(i?'本年度合并营业收入 11,541 万元，上年同期 10,000 万元，<b class="mint">同比增长 15.41%</b>。':'下一完整会计年度计划实现合并营业收入<b class="mint">同比增长至少 20%</b>。')+'</p><div class="gap"></div><small>口径 · 合并 / 全年 / 人民币</small>')}${tip(i?'计算为 (11,541 − 10,000) ÷ 10,000 = 15.41%。':'这是管理层目标，并非实际业绩。')}${foot(P('invest','返回年报对照','ChevronLeft'))}`);break
 case 'video':if(d.share)send();else job(0);break
 case 'job':job(i);break
 case 'saveSteer':if(!$('#steer').value.trim())return notify('请先填写要求');d['steer'+i]=$('#steer').value;log('已保存任务补充要求','job:'+i,'MessageCircle','sky');render();notify('要求已加入模拟任务，未调用模型');break
 case 'pause':d.pauses[i]=!d.pauses[i];log((d.pauses[i]?'已暂停':'已恢复')+taskList()[i][1],'job:'+i,'Activity','sky');render();job(i);break
 case 'step':if(d.counts[0]<12){d.counts[0]++;if(d.counts[0]===12)queueEvent(0)}log('样片复验进度 '+d.counts[0]+'/12','job:0');render();job(0);break
 case 'idea':note(1);break
 case 'note':note(i);break
 case 'saveNote':if(!$('#note').value.trim())return notify('请先填写草稿');d.note[i]=$('#note').value;log(scenes[i][1]+'已保存草稿','note:'+i,'PencilLine','sky');close(true);notify('已保存在本次演示');break
 case 'new':newTask();break
 case 'add':{let val=$('#what').value.trim();if(!val)return notify('请先填写任务目标');d.extras.push({title:val,scene:Number($('#where').value),provider:$('#provider').value,done:false});log('已添加一项任务','extra:'+(d.extras.length-1));act('go:1');notify('已添加任务卡，未启动真实执行');break}
 case 'extra':{let x=d.extras[i];show(a,esc(scenes[x.scene][1])+'  /  '+esc(x.provider),'任务详情',`${box('<p class="body">'+esc(x.title)+'</p>',x.done?'已完成':'待开始')}${tip('演示任务仅用于查看如何分配场景和记录完成状态。')}${foot(Q('close','关闭'),P('toggleExtra:'+i,x.done?'重新打开':'模拟完成'))}`);break}
 case 'toggleExtra':d.extras[i].done=!d.extras[i].done;log(d.extras[i].done?'自建任务已模拟完成':'自建任务已重新打开','extra:'+i);close(true);break
 }
}
document.addEventListener('click',e=>{let b=e.target.closest('button[data-a]');if(b&&!b.disabled)act(b.dataset.a);else if(e.target.classList.contains('shade'))close()})
document.addEventListener('input',e=>{let t=e.target;if(t.id==='draft'||t.id==='agree'){d.draft=$('#draft').value;d.selected=$('#agree').checked;$('[data-a="commitBrief"]').disabled=!d.selected||!d.draft.trim()}if(t.id==='abstract')d.text=t.value;if(t.id==='expiry')d.due=Number(t.value);if(t.id==='recheck')d.recheck=t.value})
document.addEventListener('keydown',e=>{
 if(e.isComposing)return
 if(boot.innerHTML){if(e.key==='Escape')act('skip');if(e.key==='Tab')e.preventDefault();return}
 if(e.key==='Escape'&&!dialog&&cancelKey()){e.preventDefault();return}
 if(e.key==='Escape'){if(dialog)close();else if(busy)act('voice');else if(focus)act('focus');else if(view)act('home');else document.activeElement?.blur();return}
 if(dialog){if(e.key==='Tab'){let els=[...modal.querySelectorAll('button:not(:disabled),input,textarea,select')],f=els[0],l=els.at(-1);if(e.shiftKey&&document.activeElement===f){e.preventDefault();l.focus()}else if(!e.shiftKey&&document.activeElement===l){e.preventDefault();f.focus()}}return}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='j'){e.preventDefault();if(isOpen())$('#reply')?.focus();else if(view)summon();else $('#query').focus()}
 if((e.metaKey||e.ctrlKey)&&/^[0-9]$/.test(e.key)){e.preventDefault();act(e.key==='0'?'home':scenes[Number(e.key)-1][3])}
})
