'use strict'
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)]
const shell=$('#shell'),pop=$('#pop'),key='symbio.video.prototype.1'
const H=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const pad=x=>String(Math.floor(x)).padStart(2,'0'), tc=t=>pad(t/60)+':'+pad(t%60), clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const icons={
 spark:'M10 3Q10 11 2 12Q10 13 10 21Q11 13 19 12Q11 11 10 3ZM19 2v6m-3-3h6',
 arrow:'M4 12h16m-6-6 6 6-6 6',back:'M19 12H5m6-6-6 6 6 6',right:'m9 5 7 7-7 7',down:'m5 9 7 7 7-7',
 check:'m4 12 5 5L20 6',plus:'M5 12h14M12 5v14',close:'m6 6 12 12M6 18 18 6',
 pen:'m4 16 13-13 4 4-13 13-5 1zM14 6l4 4',more:'M5 12h.1m6.9 0h.1m6.9 0h.1',
 search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0m-2 5 5 6',
 home:'M3 9 12 2l9 7v12h-6v-8H9v8H3Z',folder:'M2 6V4h8l3 3h9v13H2zM2 10h20',
 layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 menu:'M3 5h18M3 12h18M3 19h18',plusbox:'M3 3h18v18H3zM8 12h8m-4-4v8',
 history:'M3 11a9 9 0 1 1 2 7M3 4v7h6m3-4v5l4 2',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
 star:'M12 2l3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1Z',fire:'M12 2c1 7-8 7-8 13a8 7 0 1 0 16 0q0-4-4-7 0 4-3 4 3-5-1-10Z',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
 link:'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-3 3M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l3-3',
 refresh:'M4 10a8 8 0 0 1 15-3l2 3m0-6v6h-6M20 14a8 8 0 0 1-15 3l-2-3m0 6v-6h6',
 settings:'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h4m4 0h10M8 4v4h4V4zM14 10v4h4v-4zM7 16v4h4v-4z',
 moon:'M20 15A9 9 0 0 1 9 3a9.5 9.5 0 1 0 11 12Z',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.3',
 play:'M6 3l14 9-14 9Z',pause:'M7 4v16M17 4v16',prev:'M5 5v14m14-14L8 12l11 7Z',next:'M19 5v14M5 5l11 7-11 7Z',
 full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',lock:'M5 10h14v11H5zm3 0V7a4 4 0 1 1 8 0v3',
 unlock:'M5 10h14v11H5zm3 0V7a4 4 0 0 1 8 0',download:'M12 2v14m-5-5 5 5 5-5M3 16v5h18v-5',
 film:'M2 5h20v14H2zM7 5v14M17 5v14M2 10h5m-5 4h5m10-4h5m-5 4h5',
 send:'m3 3 19 9-19 9 3-9Zm3 9h16',sound:'M3 9v6h5l5 4V5L8 9ZM16 9q3 3 0 6M19 6q5 6 0 12',
 trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',compare:'M2 5h8v14H2zM14 5h8v14h-8z',
 flag:'M5 22V3q4-2 8 0t8 0v11q-4 2-8 0t-8 0',eye:'M2 12Q12-4 22 12 12 28 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
}
function I(name){return name?`<svg class="icon ${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`:''}
function B(a,label='',ic='',cls='',tip='',disabled=false){
 return `<button type="button" data-a="${H(a)}" class="${cls} ${label?'':'square'}" title="${H(tip||label)}" aria-label="${H(tip||label)}" ${disabled?'disabled':''}>${I(ic)}${H(label)}</button>`
}
function art(n,cls='',content=''){
 const j=n%12,c=n<12?4:2,r=n<12?3:2
 return `<div class="art ${cls}" style="background-image:var(--sheet${+(n>=12)});background-size:${100*c}% ${100*r}%;background-position:${j%c*100/(c-1)}% ${Math.floor(j/c)*100/(r-1)}%">${content}</div>`
}
const tabs=(a,values,v)=>`<div class="tabs">${values.map((t,i)=>B(a+':'+i,t,'',v===t?'on':'')).join('')}</div>`
const field=(label,html)=>`<label class="field"><b>${label}</b>${html}</label>`
const box=(id,v='',hint='',type='text',other='')=>`<input id="${id}" type="${type}" value="${H(v)}" placeholder="${H(hint)}" ${other}>`
const area=(id,v='',hint='',rows=3)=>`<textarea id="${id}" rows="${rows}" placeholder="${H(hint)}">${H(v)}</textarea>`
const select=(id,values,v)=>`<select id="${id}">${values.map(x=>`<option ${x===v?'selected':''}>${H(x)}</option>`).join('')}</select>`
const tick=(id,label,v)=>`<label class="tick"><input type="checkbox" id="${id}" ${v?'checked':''}>${H(label)}</label>`
const val=id=>$('#'+id).value.trim()
const toggle=(arr,v)=>arr.includes(v)?arr.splice(arr.indexOf(v),1):arr.push(v)
const titlebar=(name,right='')=>`<div class="row between"><h2>${H(name)}</h2>${right}</div>`
const tip=text=>`<div class="tip">${I('spark')}<span>${H(text)}</span></div>`
const note=text=>`<p class="muted">${H(text)}</p>`
const main=(html,l='')=>`<section class="panel center ${l}">${html}</section>`
const side=(html,r=false)=>`<aside class="panel ${r?'rightside':'leftside'}">${html}</aside>`
const empty=text=>`<div class="empty">${I('layers')}<p>${H(text)}</p></div>`
let s=fresh(),stored=true,job,toastId,drawer='',onYes,restoreFocus,view=''
try{s=JSON.parse(localStorage.getItem(key))||s}catch{stored=false}
function save(){try{localStorage.setItem(key,JSON.stringify(s));stored=true}catch{stored=false}}
function toast(msg){let el=$('#toast');(pop.open?pop:document.body).append(el);el.textContent=msg;el.hidden=false;clearTimeout(toastId);toastId=setTimeout(()=>el.hidden=true,3000)}
function closePop(){if(pop.contains($('#toast')))document.body.append($('#toast'));pop.close();restoreFocus?.focus({preventScroll:true})}
function modal(title,content,yes,cb,wide=false){
 if(!pop.open){restoreFocus=document.activeElement;stop()}
 if(pop.contains($('#toast')))document.body.append($('#toast'));pop.className=wide?'wide':''
 pop.innerHTML=`<header><h2 id="dialogTitle">${H(title)}</h2>${B('close','','close','','关闭')}</header><div class="modalbody stack">${content}</div>${yes?`<footer>${B('close','取消','','outline')}${B('yes',yes,'','primary')}</footer>`:''}`
 onYes=cb
 if(!pop.open)pop.showModal()
 pop.scrollTop=0
}
const A={close:closePop,yes(){if(onYes?.()!==false){closePop();render()}},
 theme(){s.dark=!s.dark;render()},drawer(k){drawer=drawer===k?'':k;render()},
 go(i){let k=+i;if(k>s.open)return toast('请先确认上一个阶段的成果');go(k)},
 help(){modal('体验指南 · v0.1',`${tip('离线交互原型。内容来自示例，操作仅保留在当前浏览器，不联网、不计费、不发布。')}
 <h3>按右上角的绿色按钮走完四个阶段</h3>
 <p>选中一题，和 Agent 聊三轮，生成并审阅文案与脚本。确认后可导入音频或用默认值，预演两分钟样片。添加时间批注，对比版本，再进入全片包装和验收。</p>
 <p>空格 播放或暂停　← → 逐帧　M 批注　F 放大　Esc 返回</p>
 ${note('拖动两侧分隔线调整空间。数据只保留一个项目，刷新后请重新选择本地媒体。若浏览器限制存储，本次体验在关页后结束。')}
 ${B('reset','重置全部演示数据','refresh','outline')}`)},
 reset(){modal('重新体验？',note('清空本原型的进度、偏好和本地引用。不会删除你的文件。'),'重置',()=>{job=null;releaseFiles();s=fresh();retry=null;resetView()})},
 recent(){modal('视频制作 · 最近项目',`${art(s.project?.id??12,'hero')}<h2>${H(s.project?.name||'今日选题')}</h2>
 ${note(labels[s.stage]+' · '+(s.delivered?'已验收':stored?'保存在本机浏览器':'仅当前会话'))}
 ${B('close','继续制作','arrow','primary')}${B('media','自媒体选题箱 · ⌘8','layers','outline')}${B('reset','重新开始','refresh')}`)},
 media(){modal('自媒体 · 联动预览',`<h2>${H(s.project?.name||topics[0].name)}</h2>${note(s.ret?'已收到交付清单、标题、简介和封面选择。仅本机示例。':s.media?'视频工程 · '+labels[s.stage]:'模拟从自媒体选题箱立项，沿用当前项目，不访问正式资料。')}
 ${s.ret?B('package','打开交付资产','folder','primary'):''}`,s.media?'回到视频工作台':'关联到视频工作台',()=>{s.media=true})},
 quick(){modal('快速视频制作',`${tip('保留原有短片入口。这里展示操作路径，实际制作请在 Symbio 中打开「视频制作」。')}
 <div class="listrow">01　填写主题与风格，选画幅和时长</div><div class="listrow">02　生成分镜，编辑旁白和配音</div><div class="listrow">03　预览并导出短片</div>${B('close','返回内容类视频制作','back','outline')}`)},
 engine(){modal('制作引擎',`${field('全局默认',select('eng',['DSH','Codex'],s.engine))}${field('本工程',select('over',['跟随默认','DSH','Codex'],s.override||'跟随默认'))}
 ${tip('切换时仅交接已确认的选题、稿件和样片。对话历史、本地文件和连接凭据不外发。')}
 ${B('detect','检测连接','refresh','outline')}<div id="detect">离线演示 · 无外部会话</div>`,'应用到后续步骤',()=>{s.engine=val('eng');s.override=val('over')==='跟随默认'?'':val('over')})},
 detect(){$('#detect').textContent='未连接 · 原型禁用网络，不能采集、调用模型或渲染。可继续体验本地样例。'}
}
function resetView(){retry=null;sub=true;rate=zoom=1;drawer='';view='';pos=0;filterText='';sortMode='综合推荐';stop()}
function go(k){stop();drawer='';s.stage=k;view='';pos=0;render()}
function render(){
 const old=shell.querySelector('.scroll'),scroll=old?.scrollTop||0,prev=shell.dataset.page
 stop();save()
 document.documentElement.classList.toggle('dark',s.dark)
 const [center,left,right,cta,status]=[research,writing,screening,delivery][s.stage]()
 shell.className=drawer
 shell.dataset.page=s.stage+'-'+s.doc+'-'+s.tab
 shell.innerHTML=`<header class="top"><div class="row branding"><img src="assets/symbio.svg" width="30" alt="Symbio"><b>视频制作</b></div>
 <div class="modes">${B('quick','快速视频制作')}${B('recent','内容类视频制作','','on','内容类视频制作 · 最近项目')}</div>
 ${B('recent',s.project?.name||'最近项目','folder','project')}<span class="spacer"></span><small class="saved">${I('check')}${stored?'本地已保存':'仅本次会话'}</small>
 ${B('engine',(s.override||s.engine)+' · 模拟','spark','outline engine')}${B('theme','','moon','','切换明暗')}${B('help','','help','','体验指南与重置')}</header>
 <nav><div class="steps">${labels.map((t,i)=>`<button data-a="go:${i}" class="${s.stage===i?'current':''} ${s.open>i||s.delivered?'done':''}" aria-current="${s.stage===i?'step':'false'}" title="${i>s.open?'需先确认上阶段':t}"><i>${s.open>i||s.delivered?I('check'):i+1}</i><span>${t}</span></button>`).join('')}</div>
 <span class="spacer"></span>${job?B('queue','查看任务','clock','primary'):cta}</nav>
 <div class="mobilebar">${B('drawer:left',s.stage?'章节与资料':'方向与来源','menu')}${B('drawer:right',['选题详情','创作助理','审片意见','制作详情'][s.stage],'layers')}</div>
 <main><div class="veil" data-a="drawer:"></div>${left}<div class="split" data-resize="left"></div>${center}<div class="split" data-resize="right"></div>${right}</main>
 <footer class="status"><span class="online"></span>离线原型 <span class="dim">· 不外发数据</span><span class="spacer"></span><span class="statText">${H(status)}</span><span class="spacer"></span>${B('queue',job?'任务进行中':'任务与记录 '+s.runs.length,'layers')} </footer>`
 if(prev===shell.dataset.page&&$('.scroll'))$('.scroll').scrollTop=scroll
 if($('#screen'))paint()
 if($('#talk'))$('#talk').scrollTop=$('#talk').scrollHeight
 if(job)progress()
 if(s.stage===2&&s.version&&!s.notes.length&&$('.rightside'))$('.rightside').scrollTop=0
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-a]');if(!b||b.disabled)return
 if(retry&&!['queue','retry','close','theme','drawer','help'].includes(b.dataset.a.split(':')[0]))retry=null
 const [a,k]=b.dataset.a.split(':')
 if(job&&!['queue','pause','cancel','fail','close','priority','theme','drawer'].includes(a))return A.queue()
 A[a]?.(k,b,e)
})
document.addEventListener('keydown',e=>{
 if(pop.open||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||job)return
 if(e.key==='Escape'){if($('.expanded'))A.expand();else if(drawer)A.drawer('');return}
 if(!$('#screen')||e.metaKey||e.ctrlKey||e.altKey)return
 let fn={' ':A.play,ArrowLeft:A.prev,ArrowRight:A.next,m:A.mark,f:A.expand}[e.key]
 if(fn&&!(e.key===' '&&e.target.closest('button'))){e.preventDefault();fn()}
})
document.addEventListener('pointerdown',e=>{
 const k=e.target.dataset.resize;if(!k)return
 document.onpointermove=m=>document.documentElement.style.setProperty('--'+k,(k==='left'?clamp(m.clientX-22,200,360):clamp(innerWidth-m.clientX-22,300,460))+'px')
 document.onpointerup=()=>document.onpointermove=null
})


let retry=null
function run(name,steps,complete,summary=s.project?.name||'今日推荐'){
 closePop();stop()
 job={name,steps,complete,summary,p:0,paused:false,at:performance.now(),duration:0}
 render();A.queue()
}
function progress(){
 const j=job,txt=j.name+' · '+Math.floor(j.p)+'%'+(j.paused?' · 暂停':'')
 const b=$('nav [data-a=queue]');if(b)b.textContent=txt
 if(!pop.open||!$('#prog'))return
 $('#prog').value=j.p
 $('#pct').textContent=txt
 $('#line').textContent=j.steps[Math.min(j.steps.length-1,Math.floor(j.p*j.steps.length/100))]+'　·　剩余约 '+Math.ceil((100-j.p)/(j.fast?45:26))+' 秒'
}
Object.assign(A,{
 queue(){
 const hist=s.runs.map((r,i)=>`<details><summary>${H(r.name)} · ${r.status}　${r.time}</summary>${note(r.summary+' · '+r.duration+' 秒 · '+r.engine+' 模拟')}${note(r.output)}</details>`).join('')
 modal('任务与调用记录',`${job?`<h2 id="pct"></h2><progress id="prog" max="100"></progress><div id="line"></div>
 <div class="row wrap">${B('pause',job.paused?'继续':'暂停','','outline')}${B('priority',job.fast?'恢复普通':'优先执行','','outline')}${B('fail','模拟失败')}${B('cancel','取消任务')}</div>`:retry?B('retry','重试上次任务','refresh','primary'):note('当前没有运行中的任务')}
 ${note('离线模拟 · 不消耗额度。关闭此窗口可在顶部查看进度，刷新页面会终止运行中的任务。')}${hist}`)
 if(job)progress()
 },
 pause(){job.paused=!job.paused;A.queue()},priority(){job.fast=!job.fast;A.queue()},
 cancel(){finish('已取消')},fail(){finish('连接中断')},
 retry(){const j=retry;run(j.name,j.steps,j.complete,j.summary)}
})
function finish(status){
 const j=job;job=null;retry=status==='完成'?null:j
 s.runs.unshift({name:j.name,summary:j.summary,output:status==='完成'?j.steps.join(' → '):'已停止 · 保留上一个版本，可重试',status,duration:j.duration.toFixed(1),time:new Date().toTimeString().slice(0,5),engine:s.override||s.engine})
 s.runs.length=Math.min(s.runs.length,24);closePop()
 if(retry){render();A.queue();return}
 j.complete();render();toast(j.name+'完成 · 示例结果')
}
setInterval(()=>{if(job){const now=performance.now(),dt=(now-job.at)/1000;job.at=now;if(job.paused)return;job.duration+=dt;job.p+=dt*(job.fast?45:26);progress();if(job.p>=100)finish('完成')}},100)
artFiles.forEach((url,i)=>document.documentElement.style.setProperty('--sheet'+i,"url('"+url+"')"))
window.addEventListener('DOMContentLoaded',render)
window.addEventListener('pagehide',()=>{stop();save()})
pop.addEventListener('cancel',()=>{if(pop.contains($('#toast')))document.body.append($('#toast'))})
