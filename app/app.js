'use strict'
const $=id=>document.getElementById(id)
const html=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
let listMode=Settings.get('layout')==='list'
document.querySelectorAll('nav button').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.act,17)))
$('engine').insertAdjacentHTML('afterbegin',icon('shield',15))
let practice=false, S,scene='',current=null,dirty=false,busy=false,timer,view='home',filter='',keyword=''
function toast(text,duration=4600){$('notice').textContent=text;clearTimeout(timer);timer=setTimeout(()=>$('notice').textContent='',duration)}
async function api(op,body={},zone=practice){
 const r=await fetch(op==='knowledgeReading'&&body.frames?'/knowledge-region':'/api',{method:'POST',headers:{'Content-Type':'application/json','X-Local':document.querySelector('meta[name=local-key]').content},body:JSON.stringify({...body,op,practice:zone})})
 const v=await r.json(); if(!r.ok)throw Error(v.error||'本机操作失败');return v
}
let sceneOrder
function applySceneOrder(){
 const keys=new Set([...sceneOrder,...Object.keys(S.scenes)])
 S.scenes=Object.fromEntries([...keys].filter(k=>Object.hasOwn(S.scenes,k)).map(k=>[k,S.scenes[k]]))
}
async function sync({zone=practice,navigate=false}={}){
 const from=practice
 if(navigate&&BookDesk.closeState()==='saving')return waitForReader()
 const state=await api('state',{},zone)
 if(practice!==from||state.practice!==zone)throw Error('资料区已切换，请重新操作。')
 // Workspaces remain editable during the request. Check once more before
 // committing the new zone and unmounting it, and ask about drafts only here.
 if(zone!==from&&backingUp)throw Error('备份完成后再切换资料区。')
 if(navigate&&!leaveWorkspace())return false
 practice=zone
 S=state
 sceneOrder??=Settings.initial(Object.keys(S.scenes))
 applySceneOrder()
 $('zone').innerHTML=icon('lab',16)+(practice?'回正式库':'练习区')
 $('zone').classList.toggle('active',practice)
 $('banner').hidden=!practice
 renderMode()
 $('version').textContent='v'+S.version
 return true
}
function renderMode(){
 $('mode').textContent=Chat.running()||S.busy?'DSH 处理中':S.available?'DSH 核心 · 远程':'DSH 未配置'
 $('mode').title=S.available?S.runtime.model+' · '+S.runtime.host+' · 查看组件与连接测试':S.runtime.error
 $('mode').className=S.available?'':'warn'
}
function modal(text,submit='',act=null){
 $('pop').scrollTop=0;$('content').innerHTML=text;$('ok').hidden=!submit;$('ok').textContent=submit;const handler=async()=>{
  try{$('ok').disabled=true;await act();if($('pop').open&&$('ok').onclick===handler)$('pop').close()}catch(e){alert(e.message)}finally{$('ok').disabled=false}
 };$('ok').onclick=handler;if(!$('pop').open)$('pop').showModal()
}
$('cancel').onclick=()=>$('pop').close()
function button(a,t,k='',cl=''){return '<button class="'+cl+'" data-act="'+a+'" data-key="'+html(k)+'">'+html(t)+'</button>'}
function options(arr,val){return arr.map(x=>'<option '+(x===val?'selected':'')+'>'+html(x)+'</option>').join('')}
function select(id,l,arr,v){return '<label>'+html(l)+'<select id="'+id+'">'+options(arr,v)+'</select></label>'}
function field(id,label,v='',rows=0,ph='',type='text',max=3200){return '<label>'+html(label)+(rows?'<textarea spellcheck="false" rows="'+rows+'"':'<input type="'+type+'" value="'+html(v)+'"')+' id="'+id+'" maxlength="'+max+'" placeholder="'+html(ph)+'">'+(rows?html(v)+'</textarea>':'')+'</label>'}
const tag=(t,style='')=>'<span class="tag '+style+'">'+html(t)+'</span>'
const progress=t=>!t.blocked&&!['已验收','搁置'].includes(t.state)
function item(t){
 const s=S.scenes[t.scene],late=progress(t)&&t.due&&t.due<=S.today
 return '<button class="item" data-act="open" data-key="'+t.id+'">'+tag(s.name,'quiet')+'<div><strong>'+html(t.title)+'</strong><small class="'+(late?'late':'')+'">'+html([t.step,t.due&&('复查 '+t.due),t.next].filter(Boolean).join(' · ')).slice(0,135)+'</small></div>'+tag(t.blocked||t.state,t.blocked||t.state==='待验收'?'warm':'')+'</button>'
}
function setMain(text,where){
 $('main').oninput=null;view=where;$('main').innerHTML=text
 $('main').dataset.view=where
 document.querySelectorAll('nav button').forEach(b=>{
  const on=b.dataset.act===(where==='edit'?'home':where)
  b.classList.toggle('on',on)
  if(on)b.setAttribute('aria-current','page')
  else b.removeAttribute('aria-current')
 })
 Board.follow(where)
 desktopState()
 window.scrollTo(0,0)
}
function leave(){return !dirty||confirm('还有没保存的内容，确认离开并放弃本次编辑？')}
function waitForReader(){
 toast('阅读记录正在保存，请稍后重试。')
 return false
}
function leaveWorkspace(){
 const state=BookDesk.closeState()
 if(state==='saving')return waitForReader()
 const investing=Invest.active()?Invest.closeState():'ready'
 if(investing==='busy'){toast('投资工作台正在处理请求，请稍后再切换。');return false}
 return (state!=='draft'&&investing!=='draft')||confirm('当前工作台还有未保存的内容，离开后可能丢失。确定继续吗？')
}
// Preserve the active shadow editor when a navigation is cancelled.
document.addEventListener('mousedown',e=>{
 if(e.button===0&&e.target.closest('[data-act]')&&($('books').contains(document.activeElement)||document.activeElement===$('investment')))e.preventDefault()
})
addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue=''}})
function home(){
 dirty=false;current=null;manual=null
 const rows=scoped(S.tasks),due=rows.filter(t=>t.due&&t.due<=S.today&&progress(t))
 const todo=rows.filter(progress).length, review=rows.filter(t=>t.state==='待验收').length
 const sec=scene&&S.scenes[scene], ms=scoped(S.memories)
 const tiles=Object.entries(S.scenes).map(([key,s])=>{
   const n=S.tasks.filter(t=>t.scene===key&&progress(t)).length
   const count=S.memories.filter(m=>m.scene===key&&m.active).length
   const [,,shade,tint,caption]=sceneArt[key]
   return `<button class="tile ${key===scene?'chosen':''}" data-act="scene" data-key="${key}" aria-pressed="${key===scene}" style="--tint:${tint};--shade:${shade}" title="${html(s.scope)}">
    ${illustration(key)}<span class="tilearrow">${icon(key===scene?'check':'arrow',16)}</span>
    <span class="tilewords"><b>${html(s.name)}</b><small>${n||count?`${n} 项在办 · ${count} 条记忆`:caption}</small></span>
    <span class="tilescope">${html(s.scope)}</span>
   </button>`
 }).join('')
 const date=new Date(S.today+'T12:00:00')
 const today=date.toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'})
 const weekday=date.toLocaleDateString('zh-CN',{weekday:'long'})
 const hour=new Date().getHours()
 const greet=hour<5?'夜深了':hour<11?'早上好':hour<14?'中午好':hour<18?'下午好':'晚上好'
 const title=sec?sec.name:practice?'欢迎来到练习区':greet+'，欢迎回来'
 const cards=`<section aria-label="工作场景" class="scenes">
  <div class="line sectionHead"><div class="row"><h2>工作场景</h2><small>选择场景，继续专属对话</small></div>
   <div class="row">${scene?button('home','全部场景','','link'):''}
    <div class="switch" role="group" aria-label="场景显示方式">
     <button data-act="layout" data-key="cards" aria-label="卡片视图" title="卡片视图" aria-pressed="${!listMode}">${icon('grid',17)}</button>
     <button data-act="layout" data-key="list" aria-label="列表视图" title="列表视图" aria-pressed="${listMode}">${icon('list',19)}</button>
    </div>
   </div>
  </div>
  <div id="sceneTiles" class="tiles${listMode?' listview':''}">${tiles}</div>
 </section>`

 const intro=`<section class="hero${scene?' scoped':''}"><div class="visual">${loopArt}</div>
  <div class="welcome">
   <div class="date">${icon('date',16)}<time datetime="${S.today}">${today}</time><i></i>${weekday}</div>
   <h1>${html(title)}</h1>
   ${sec?`<p>${html(sec.scope)}</p>`:''}
   <div class="row">
    <button data-act="new" data-key="${scene}" class="primary">${icon('plus',19)}新建任务</button>
    <button data-act="addmem" class="secondary">${icon('newmem',17)}记录记忆</button>
   </div>
  </div>
 </section>`
 setMain((scene?'':intro+cards)+`<div class="columns dashboard">
 <section class="panel tasks">
  <div class="line"><div class="row"><h2>${scene?'场景任务':'任务记录'}</h2><span class="total">${rows.length}</span>${scene?button('new','＋ 新建任务',scene,'link'):''}</div>
   <div class="tools">
    <label class="search">${icon('search',17)}<input id="query" type="search" aria-label="搜索任务" placeholder="搜索任务…" value="${html(keyword)}"></label>
    <label class="filter"><select id="filter" aria-label="筛选任务状态">${options(['全部状态',...S.states],filter)}</select>${icon('down',16)}</label>
   </div></div>
   ${rows.length?`<div class="taskCount">${todo} 项在办　·　${review} 项待验收</div>`:''}
  <div id="rows" aria-live="polite"></div>
 </section>
 <aside ${scene?'hidden':''}>${summaryBar(rows,due)}
 ${sec?`<section class="panel checklist"><h3>验收要点</h3>${sec.checks.map(c=>`<p>${icon('check',16)}${html(c)}</p>`).join('')}</section>`:''}
 </aside></div>`,'home')
 function paint(){
  keyword=$('query').value;filter=$('filter').value
  const shown=rows.filter(t=>(filter==='全部状态'||t.state===filter)&&[t.title,...t.fields,t.text,t.next,t.proof].join(' ').toLowerCase().includes(keyword.trim().toLowerCase()))
  const emptyTitle=rows.length?'没有匹配的任务':scene?'还没有'+sec.name+'任务':'还没有任务'
  const emptyText=rows.length?'试试其他关键词或任务状态。':scene?sec.fields[0]:'选一个场景，开始你的第一项任务。'
  $('rows').innerHTML=shown.length?shown.map(item).join(''):`<div class="nothing">${blankArt}<h3>${html(emptyTitle)}</h3><p>${html(emptyText)}</p>
  <div class="row">${rows.length?button('clear','清空筛选','','link'):button('new','＋ 新建任务',scene,'link')+(scene?button('example',practice?'填入练习':'去隔离区练习',scene,'link'):'')}</div></div>`
 }
 $('query').oninput=paint;$('filter').onchange=paint;paint()
}

function edit(t){
 const keepToggle=!!(t.id&&current?.id===t.id&&view==='edit'&&$('remember')&&!$('remember').checked)
 if(!t.id||manual?.id!==t.id)manual=null
 current=t;scene=t.scene;dirty=false
 if(t.blocked){frozen(t);return}
 const s=S.scenes[scene],v=t.rev?'v'+t.rev:'未保存'
 const check=s.checks.map((c,i)=>'<label><input type="checkbox" name="checks" value="'+i+'" '+(t.checks?.includes(i)?'checked':'')+'>'+c+'</label>').join('')
 const platform=scene==='video'?'<div class="field">分发平台 · 按本轮需要选择<div class="chips">'+Object.keys(S.platforms).map(p=>'<label title="'+S.platforms[p]+'"><input type="checkbox" name="platforms" value="'+p+'" '+(t.platforms?.includes(p)?'checked':'')+'>'+p+'</label>').join('')+'</div></div>':''
 const heading='<div class="heading"><div><div class="kicker">'+button('back','← '+s.name,'','link')+'　/　'+v+(t.parent?'　/　移交自 '+html(t.parent):'')+'</div><h1>'+(t.id?'继续任务':'新建任务')+'</h1></div><div class="row">'+(t.id?button('previous','历史版本')+button('export','导出 Markdown')+button('transfer','发起协作'):'')+button('save','保存到本机','','primary')+'</div></div>'
 setMain(heading+handoffBox(t)+'<div class="columns edit"><section class="panel stack"><div class="line"><h2>材料与目标</h2>'+(t.id?tag(t.event||'本人保存'):button('fill',practice?'填入虚构练习':'去隔离区练习','','link'))+'</div>'+
 (scene==='review'?Review.scopeInput('rvScope',t.scope,!!(t.id||t.basis)):'')+
 field('title','任务标题',t.title,0,'一句话说明要解决什么','text',110)+
 '<div class="duo">'+select('step','当前环节',s.steps,t.step)+field('due','复查日',t.due,0,'','date')+'</div>'+
 s.fields.map((l,i)=>field('f'+i,l,t.fields?.[i]||'',i<2?3:2,'可留空，优先粘贴相关原文')).join('')+platform+
 field('source','材料位置或出处',t.source,0,'只在本地保存，此栏不会发给远程模型','text',450)+
 field('next','下一步 / 本轮要求',t.next,3,'换会话后从这里继续','text',600)+
 '<div class="row">'+button('save','保存进度')+(t.id?'<button type="button" data-board="quoteCurrent">在对话中引用</button>':'')+button('preview','预览模型输入','','link')+'</div></section>'+
 '<div class="stack"><section class="panel stack"><div class="line"><h2>草稿与成果</h2>'+button('draft','用 DSH 起草','','primary')+'</div><div id="run" class="tip">每次起草前先存版。确认预览后，DSH 才会把本轮材料、选用的记忆与摘要交给远程模型。</div><div class="checks"><label><input type="checkbox" id="remember" checked>本轮使用同场景记忆</label></div><div class="line"><small id="matchMode"></small>'+button('lookup','查原文与指定记忆','','link')+'</div>'+
 (t.flags?.length?'<div class="tip audit"><b>保存版本的核对提示</b><ul>'+t.flags.map(f=>'<li>'+html(f)+'</li>').join('')+'</ul><div class="checks"><label><input id="audited" type="checkbox" '+(t.audited?'checked':'')+'>已对照原始材料核实以上各项</label></div></div>':'')+
 (t.lastRun?.model?'<small>上次起草 · '+html(t.lastRun.model)+' · '+html(t.lastRun.host)+'</small>':'')+
 field('text','可直接修改，或填写自己完成的成果',t.text,15,'成片路径、研究结论、复盘记录等都可以填在这里。','text',40000)+

 recallBox(t)+
 '</section><section class="panel stack"><div class="line"><h2>验收与交接</h2>'+tag(t.state||'待处理')+'</div><div class="checks">'+check+'</div>'+
 '<label>本次确实遇到的问题 · 选择或自定义<input id="signal" list="issues" maxlength="60" placeholder="留空不标记" value="'+html(t.signal||'')+'"></label><datalist id="issues">'+options([...new Set([S.lessons[scene],...scoped(S.tasks).map(a=>a.signal).filter(Boolean)])])+'</datalist>'+field('fix','我做了什么调整 · 可选',t.fix,2,'例如仅重录听不清的短句，新旧版本对照试听','text',240)+field('proof','核验依据 / 结果反馈',t.proof,3,'具体核对了什么？哪些证据能复查？','text',1200)+
 '<div class="duo">'+select('state','任务状态',S.states,t.state)+'<div class="actions">'+button('save','保存状态','','primary')+'</div></div>'+
 (t.state==='已验收'?'<div class="row">'+button('propose','手动提炼记忆')+button('reflect','DSH 复盘',t.id,'primary')+(t.handoff?.status==='已接收'?button('reply','发送回执',t.id):'')+'</div>':'<small>写下成果和核验依据、勾选检查项，再选择“已验收”并保存，即可提炼经验。</small>')+
 '</section></div></div>','edit')
 $('remember').checked=!keepToggle;$('remember').onchange=rememberState;rememberState()
 $('main').oninput=e=>{if(view==='edit'&&e.target.id!=='remember'){dirty=true
   if(['text','f0','f1','f2','f3','next','source'].includes(e.target.id)){
    if($('audited'))$('audited').checked=false
    if($('state').value==='已验收')$('state').value='待验收'
   }
 }}
}
function collect(){
 const val=id=>$(id).value,checked=n=>[...document.querySelectorAll('input[name="'+n+'"]:checked')].map(e=>e.value)
 return {scope:$('rvScope')?.value||current.scope,basis:current.id?undefined:current.basis,id:current.id,rev:current.rev||0,scene:current.scene,parent:current.parent||'',title:val('title'),
 signal:val('signal'),fix:val('fix'),fields:[0,1,2,3].map(i=>val('f'+i)),next:val('next'),due:val('due'),source:val('source'),proof:val('proof'),audited:$('audited')?.checked||false,text:val('text'),state:val('state'),step:val('step'),checks:checked('checks').map(Number),platforms:checked('platforms')}
}
async function save(){
 if(!dirty&&current.id)return current
 const input=collect()
 let t
 try{t=await api('save',input)}
 catch(e){
  if(!e.message.startsWith('有核对提示'))throw e
  t=await api('save',{...input,state:'待验收',audited:false})
  dirty=false;current=t;await sync();edit(t);throw Error('已另存为待验收，请先确认草稿上方的核对提示。')
 }
 dirty=false;current=t;await sync();return t
}

const sc=k=>S.scenes[k]?.name||'全部场景'
const val=id=>$(id).value.trim()
const getTask=k=>S.tasks.find(t=>t.id===k)
const getMemory=k=>S.memories.find(m=>m.id===k)
const nameOf=k=>getMemory(k)?.topic||k
const plusDays=n=>new Date(Date.parse(S.today+'T12:00:00Z')+86400000*n).toISOString().slice(0,10)
const short=(s,l=94)=>html((s||'').slice(0,l))+((s||'').length>l?'…':'')
const ptr=t=>({id:t.id,rev:t.rev})
const scoped=arr=>arr.filter(t=>!scene||t.scene===scene)
const mailList=()=>S.letters.filter(h=>!scene||h.to===scene||h.origin===scene)
const empty=s=>`<div class="empty">${html(s)}</div>`
const heading=(title,subtitle,actions='')=>`<div class="heading"><div><div class="kicker">${html(subtitle)}</div><h1>${title}</h1></div><div class="row">${actions}</div></div>`
const scopeBar=()=>scene?'':`<div class="scope row">${['',...Object.keys(S.scenes)].map(k=>button('scope',sc(k),k,k===scene?'selected':'')).join('')}</div>`
const sceneInput=(id,chosen,except='')=>`<label>场景<select id="${id}">${Object.keys(S.scenes).filter(k=>k!==except).map(k=>`<option value="${k}" ${k===chosen?'selected':''}>${sc(k)}</option>`).join('')}</select></label>`
const waiting=m=>['自动暂停','来源待核','已到期','候选'].includes(m.effective)
const ready=t=>t.state==='已验收'&&!t.blocked
function summaryBar(rows,due){
 const ms=scoped(S.memories), active=ms.filter(m=>m.active)
 const inbox=mailList().filter(h=>['待接收','已接收'].includes(h.effective))
 const score=scoped(S.patterns).length+ms.filter(m=>m.effective==='自动暂停').length
 const unit=(a,title,note,needed)=>`<button class="dash ${a}" data-act="${a}">
  <span class="badge">${icon(a,19)}</span><b>${title}</b><small class="${needed?'attention':''}">${note}</small>${icon('right',16)}</button>`
 const waitingCount=ms.filter(waiting).length
 const pendingCount=inbox.filter(h=>h.effective==='待接收').length, receipt=inbox.length-pendingCount
 return `<section class="panel overview">
  <div class="line"><h2>${scene?'场景概览':'工作概览'}</h2>${scene?tag(sc(scene),'quiet'):''}</div>
  ${unit('due','到期复查',due.length+' 项待复查',due.length)}
  ${unit('rules','长期记忆',active.length+' 条生效'+(waitingCount?' · '+waitingCount+' 待审阅':''),waitingCount)}
  ${unit('mail','跨场景协作',pendingCount+' 项待接收'+(receipt?' · '+receipt+' 待回执':''),inbox.length)}
  ${unit('grow','成长记录',rows.filter(ready).length+' 项已验收'+(score?' · '+score+' 待复盘':''),score)}
 </section>`+(due.length?`<section class="panel upcoming"><div class="line"><h3>到期复查</h3>${button('due','查看全部','','link')}</div>${due.slice().sort((a,b)=>a.due.localeCompare(b.due)).slice(0,3).map(item).join('')}</section>`:'')
}
function showDue(){
 const tasks=scoped(S.tasks).filter(t=>t.due&&t.due<=S.today&&progress(t)).sort((a,b)=>a.due.localeCompare(b.due))
 modal(`<h2>到期复查</h2><p class="info">${sc(scene)}　·　${S.today}</p>${tasks.length?tasks.map(item).join(''):empty('没有到期任务。在任务卡设置复查日，到期后就会显示在这里。')}`)
}

function choose(){
 modal(`<h2>选择任务场景</h2><div class="stack">${sceneInput('choice',scene)}</div>`,'打开任务卡',async()=>edit({scene:val('choice')}))
}
function frozen(t){
 setMain(heading('此任务已冻结',sc(t.scene)+'　/　'+t.blocked,button('mail','查看协作箱')+button('back','返回'))+
 `<section class="panel"><h2>${html(t.title)}</h2><p>来源已失效，暂停起草、交接、导出和记忆提炼。已有文本、版本与本地导出仍保留，请自行核查已经派生的材料。</p>
 <details><summary>仅本人查看已存成果</summary><pre>${html(t.text||'无成果')}</pre></details></section>`,'edit')
}
function handoffBox(t){
 const h=t.handoff
 const outbound=S.letters.filter(x=>x.sender===t.id)
 return (h?`<div class="tip delivery"><b>${sc(h.origin)} → ${sc(t.scene)}　·　授权至 ${html(h.until)}</b>
 <p>${html(h.summary)}</p><p>仅用于　${html(h.purpose)}</p></div>`:'')+
 (outbound.length?`<div class="tip delivery"><b>发出的协作</b>　修改本卡材料或成果会冻结下游任务。
 ${outbound.map(x=>`<p>${sc(x.to)} · ${html(x.effective)}　${x.effective==='已回执'?html(x.receipt):''}</p>`).join('')}${button('mail','查看协作箱','','link')}</div>`:'')
}
function recallBox(t){
 if(!t.recall?.length)return t.used?.length?'<small>旧版参考编号　'+t.used.map(html).join('、')+'</small>':''
 return `<details class="trace" open><summary>上次起草引用的记忆 · ${t.recall.length} 条</summary>${t.recall.map(r=>{
  const m=getMemory(r.id),v=S.votes.find(v=>v.task===t.id&&v.memory===r.id&&v.version===r.rev)
  const live=m?.active&&m.rev===r.rev
  return `<div class="traceitem"><b>${html(nameOf(r.id))} · v${r.rev}</b><small>　${html(r.why)}</small>
  <div class="row">${!live?tag('旧版或已失效','warm'):v?tag('已评 · '+v.result):ready(t)?button('vote','评价效果',r.id,'link'):'<small>验收后可反馈</small>'}</div></div>`
 }).join('')}</details>`
}
function deliver(t){
 modal(`<div class="stack"><h2>发起跨场景协作</h2><div class="tip">仅发送下面的摘要和用途，附来源编号与版本。请先去掉身份、持仓和其他敏感信息。接收后才能起草。</div>
 ${sceneInput('dest','',t.scene)}
 ${field('summary','可传递的摘要','',4,'只填写必要事实与可公开的依据','text',1000)}
 ${field('purpose','允许用途与验收条件','',2,'对方需要交回什么？','text',300)}
 ${field('expires','授权截止日',plusDays(14),0,'','date')}</div>`,'发到协作箱',async()=>{
  await api('deliver',{...ptr(t),to:val('dest'),summary:val('summary'),purpose:val('purpose'),until:val('expires')})
  await sync();mail();toast('已发出，等待目标场景接收')
 })
}
function mail(){
 const list=mailList()
 const body=list.map(h=>{
  const active=['待接收','已接收','已回执'].includes(h.effective)
  const receive=!scene||scene===h.to, send=!scene||scene===h.origin
  const t=getTask(h.id)
  const controls=(send?button('open','来源任务',h.sender,'link'):'')+
   (receive&&h.effective==='待接收'?button('accept','接收并开始',h.id,'primary'):'')+
   (receive&&active&&t?button('open','接收方任务',h.id):'')+
   (receive&&h.effective==='已接收'&&h.accepted?button('reply','发送回执',h.id,'primary'):'')+
   (receive&&['已接收','待接收'].includes(h.effective)?button('return','退回',h.id):'')+
   (send&&!['已撤回','已退回'].includes(h.status)?button('withdraw','撤回授权',h.id,'danger'):'')
  return `<article class="paper"><div class="line"><b>${sc(h.origin)}　→　${sc(h.to)}</b>${tag(h.effective,h.effective==='已回执'?'':'warm')}</div>
  <small>来源 v${h.source.rev}　·　授权至 ${h.until}</small>
  ${active?`<h3>${html(h.purpose)}</h3><p class="copy">${html(h.summary)}</p>`:'<p>原授权不可用，不能继续引用。已有副本和历史保留供核对。</p>'}
  ${h.effective==='已回执'?`<div class="tip">回执 · v${h.receiptRev}<p>${html(h.receipt)}</p></div>`:''}
  ${h.reason?`<p>说明　${html(h.reason)}</p>`:''}<div class="row">${controls}</div></article>`
 }).join('')
 setMain(heading('协作箱','按用途分享 · 每份移交只返回一条回执',button('back','返回工作台'))+scopeBar()+
 '<p class="info">从任务右上角发起协作。按场景筛选后，发件方可撤回授权，收件方可接收、退回或在验收后回执。回执只供你阅读。</p>'+
 (body?'<div class="grid">'+body+'</div>':empty('还没有相关协作。先打开一张任务卡，填写要交给另一场景的摘要与用途。')),'mail')
}
function handleMail(a,k){
 const h=S.letters.find(x=>x.id===k)
 const note={accept:'接收后创建目标场景任务，按授权用途使用摘要。',return:'退回后接收方无法继续引用。',withdraw:'将冻结相关任务，并停止引用依赖这些授权的记忆。已生成的本地历史和导出不会被抹除。',reply:'只填写允许发送给来源场景的结论和证据位置。不会自动附加原始材料。'}
 const title={accept:'接收并开始',return:'退回',withdraw:'撤回授权',reply:'发送回执'}[a]
 modal(`<div class="stack"><h2>${title}</h2><p>${sc(h.origin)} → ${sc(h.to)}　${html(h.purpose)}</p><div class="tip">${note[a]}</div>${a==='accept'?'':field('msg',a==='reply'?'脱敏回执':'原因'+(a==='withdraw'?'（可选）':''),'',4,'','text',a==='reply'?800:300)}</div>`,title,async()=>{
   const msg=a==='accept'?'':val('msg')
   await api('transition',{...ptr(h),move:a,actor:a==='withdraw'?h.origin:h.to,reason:msg,receipt:msg})
   await sync();if(a==='accept')edit(getTask(h.id));else mail()
 })
}
function memoryForm(m={},mode='new'){
 const revision=mode==='revise'
 const preset=m.scene||scene
 const src=m.sources||[]
 modal(`<div class="stack"><h2>${revision?'修订并重新送审':'记录一条长期记忆'}</h2>
 ${m.raw?`<details><summary>${mode==='chat'?'对话原文':mode==='note'?'笔记原文':'DSH 复盘初稿'} · 核对后再提交</summary><pre>${html(m.raw)}</pre></details>`:''}
 ${src.length?`<div class="tip">依据　${src.map(p=>html(getTask(p.id)?.title||p.id)+' v'+p.rev).join('、')}</div>`:''}
 <div class="duo">${revision||src.length||mode==='chat'||mode==='note'||m.basis?`<label>场景<p>${sc(preset)}</p></label>`:sceneInput('mscene',preset)}${select('kind','类别',S.kinds,m.kind||'经验')}</div>
 <div id="scopeSlot" ${preset==='review'?'':'hidden'}>${Review.scopeInput('memScope',m.scope||getTask(src[0]?.id)?.scope,!!(revision||m.basis||src.length))}</div>
 ${field('mtopic','主题',m.topic,0,'同场景、同类别下唯一','text',65)}
 ${field('mrule','要记住的事实、判断或做法',m.rule,3,'请用可以被核对的表述','text',250)}
 ${field('mex','例外、适用条件或反证',m.except,2,'什么情况应当忽略或推翻？','text',170)}
 ${field('mev','来源或个人依据'+(src.length?'（可选）':''),m.evidence,2,'凭什么采纳这条信息？','text',320)}
 <div class="duo">${field('mtags','匹配词',m.tags,0,'用空格或逗号分隔','text',100)}${field('mdate','复查日 · 留空长期有效',m.until===undefined?plusDays(90):m.until,0,'','date')}</div>
 <div class="checks"><label><input id="mpin" type="checkbox" ${m.pin||(!revision&&m.kind==='目标')?'checked':''}>常驻，优先参与适用范围内的匹配</label></div>
 ${revision?field('mnote','本次修订的原因','',2,'记录错误、例外或续期依据','text',260):''}
 ${revision&&m.basis&&m.effective==='来源待核'?'<p>依据已变化，请从现版原文另行提炼。</p>':revision&&m.effective==='来源待核'?'<div class="checks"><label><input type="checkbox" id="rebase">已核对当前来源任务，同意重新绑定它们的已验收版本</label></div>':''}
 <small>提交后等待你批准。修订将立即暂停旧版，历史可追溯。</small></div>`,'提交候选',async()=>{
   if(!val('mtopic'))throw Error('请填写主题。')
   const data={basis:m.basis,scope:$('memScope')?.value||m.scope,scene:$('mscene')?val('mscene'):preset,topic:val('mtopic'),rule:val('mrule'),except:val('mex'),tags:val('mtags'),evidence:val('mev'),pin:$('mpin').checked,until:val('mdate'),kind:val('kind')}
   if(revision)await api('decide',{...data,...ptr(m),status:'候选',note:val('mnote'),rebase:$('rebase')?.checked})
   else await api('propose',{...data,...(mode==='task'?{task:src[0].id,rev:src[0].rev}:{sources:src,pattern:m.pattern})})
   await sync()
   if(!BookDesk.active()){dirty=false;scene=data.scene;rules()}
   toast('已保存候选，批准后才会用于起草')
 })
 if($('mscene'))$('mscene').onchange=()=>$('scopeSlot').hidden=val('mscene')!=='review'
}
function rules(){
 const ms=scoped(S.memories)
 setMain(heading('长期记忆','有来源，可修订，可撤回',button('addmem','＋ 记录记忆','','primary'))+scopeBar()+
 `<section class="panel"><div class="line"><h2>${sc(scene)}　${tag(ms.filter(m=>m.active).length+' 条生效')}</h2><small>先按场景隔离，再综合关键词、常驻设置和已验收反馈，最多引用 5 条</small></div>
 <div class="tools trio"><input id="find" type="search" placeholder="搜主题、内容、标签、例外或来源"><select id="kindsel">${options(['全部类别',...S.kinds])}</select><select id="eff">${options(['全部状态','候选','有效','自动暂停','已到期','来源待核','停用','驳回'])}</select></div><div id="memlist"></div></section>`,'rules')
 function render(){
   const list=ms.filter(m=>(val('kindsel')==='全部类别'||val('kindsel')===m.kind)&&(val('eff')==='全部状态'||val('eff')===m.effective)&&[m.topic,m.rule,m.except,m.tags,m.evidence].join(' ').toLowerCase().includes(val('find').toLowerCase()))
   $('memlist').innerHTML=list.map(m=>`<article class="rule"><div class="line"><div class="row">${tag(sc(m.scene),'quiet')}${m.scene==='review'?tag(Review.scopeName(m.scope),'quiet'):''}${tag(m.kind)}${tag(m.effective,m.active?'':'warm')}${m.pin?tag('常驻','quiet'):''}</div><small>v${m.rev}　·　${m.until?'有效至 '+m.until:'长期'}　·　${html(m.origin||'任务提炼')}</small></div>
   <h3>${html(m.topic)}</h3><p class="copy">${html(m.rule)}</p><p class="muted">边界　${html(m.except)}</p>
   <small>${m.tags?'匹配词　'+html(m.tags)+'　':''}有用 ${m.counts.有用||0}　无关 ${m.counts.无关||0}　有误 ${m.counts.有误||0}</small>
   <div class="row">${m.effective==='候选'?button('approve','批准',m.id,'primary'):''}${m.status==='候选'?button('reject','驳回',m.id):''}${button('history','依据与版本',m.id,'link')+button('revise','修订',m.id)}${m.status==='有效'?button('retire','停用',m.id,'danger'):''}</div></article>`).join('')||empty('还没有匹配的记忆。可以先为任一场景记录一个目标，或从已验收任务中提炼。')
 }
 $('find').oninput=render;$('eff').onchange=render;$('kindsel').onchange=render;render()
}


async function historyOf(m){
 const data=await api('history',{id:m.id})
 const evidence=await Promise.all(m.sources.map(p=>api('version',p)))
 const votes=S.votes.filter(v=>v.memory===m.id)
 modal(`<div class="stack"><h2>记忆依据与版本</h2><p>${html(m.evidence||m.origin||'任务提炼')}</p>
 ${m.basis?'<details open><summary>'+html(Review.scopeName(m.scope)+' · '+m.basis.title)+' · v'+m.basis.rev+' · 原文快照</summary><pre>'+html(m.basis.quote)+'</pre>'+button('sourceView','查看当前原文',m.id)+'</details>':''}
 ${evidence.map(t=>`<details><summary>${html(t.title)} · v${t.rev}</summary><p>核验依据　${html(t.proof)}</p><pre>${html(t.text)}</pre></details>`).join('')}
 ${votes.map(v=>`<p>v${v.version} · ${v.result}　${html(v.note)}<br><small>${html(getTask(v.task)?.title||v.task)} · v${v.taskRev}</small></p>`).join('')}
 ${data.map(v=>`<div class="traceitem"><strong>v${v.rev} · ${html(v.event||v.status)}</strong>　<small>${v.at.slice(0,16).replace('T',' ')}</small>
 <p>${html(v.rule)}</p><p>例外　${html(v.except)}</p><p>${html(v.note)}</p>
 <small>${html(v.evidence)}　${(v.sources||[]).map(p=>html(p.id)+' v'+p.rev).join('、')}</small></div>`).join('')}
 ${data.length>1?select('restoreTo','要恢复的历史版本',data.slice(1).map(v=>String(v.rev)))+field('restoreWhy','恢复原因','',2,'恢复后重新等待批准','text',260):''}</div>`,data.length>1?'恢复为候选':'',async()=>{
  await api('decide',{...ptr(m),status:'候选',restore:Number(val('restoreTo')),note:val('restoreWhy')})
  await sync();rules()
 })
}
function decide(m,a){
 const state={approve:'有效',reject:'驳回',retire:'停用'}[a]
 modal(`<div class="stack"><h2>${({approve:'批准记忆',reject:'驳回候选',retire:'停止引用'})[a]}</h2>
 <p>${sc(m.scene)} · ${m.scene==='review'?Review.scopeName(m.scope)+' · ':''}${html(m.topic)}</p><p>${html(m.rule)}</p><p>例外　${html(m.except)}</p>
 <small>${html(m.evidence)} ${m.sources.map(p=>html(getTask(p.id)?.title||p.id)+' v'+p.rev).join('、')}</small>
 ${a==='approve'?field('until','复查日 · 留空长期有效',m.until,0,'','date'):field('why','说明（可选）','',2,'保留纠错原因','text',260)}</div>`,'确认',async()=>{
   await api('decide',{...ptr(m),status:state,until:$('until')?.value,note:$('why')?.value||''});await sync();rules()
 })
}
function grow(){
 const rows=scoped(S.tasks).filter(ready),ms=scoped(S.memories),vs=scoped(S.votes)
 const issues=ms.filter(m=>['自动暂停','来源待核','已到期'].includes(m.effective))
 const pats=scoped(S.patterns)
 const trend=Object.entries(S.scenes).filter(([k])=>!scene||scene===k).map(([k,s])=>{
   const ts=rows.filter(t=>t.scene===k),mem=ms.filter(m=>m.scene===k),used=ts.filter(t=>t.recall?.length).length
   const votes=vs.filter(v=>v.scene===k)
   return `<tr><th>${s.name}</th><td>${ts.length}</td><td>${mem.filter(m=>m.active).length}</td><td>${used}</td>${['有用','无关','有误'].map(v=>'<td>'+votes.filter(e=>e.result===v).length+'</td>').join('')}</tr>`
 }).join('')
 setMain(heading('成长记录','从完成的任务中发现可复用的方法',button('batch','选择任务复盘','','primary'))+scopeBar()+
 `<div class="columns"><section class="panel"><h2>各场景积累</h2><div class="tableWrap"><table><thead><tr><th>场景</th><th>已验收</th><th>生效记忆</th><th>曾引用</th><th>有用</th><th>无关</th><th>有误</th></tr></thead><tbody>${trend}</tbody></table></div>
 <small>曾引用统计当前已验收且最近一次起草带记忆的任务。右三列统计历史评价。练习区独立计算。</small>
 <hr><h2>反复出现的问题</h2>
 ${pats.map(p=>`<article class="rule">${tag(sc(p.scene))}　<b>${html(p.topic)}</b><p>${p.count} 项独立任务遇到这个问题。</p><p>${html(p.rule||'比对本人的改动与验收结果，提炼下次的做法。')}</p><small>${p.fixes.filter(Boolean).map(x=>html(x)).join(' · ')}</small><br>
 <small>${p.sources.map(t=>html(getTask(t.id).title)+' v'+t.rev).join('、')}</small><div class="row">${button('pattern','核对并提议',String(S.patterns.indexOf(p)))+button('reflectGroup','DSH 复盘',String(S.patterns.indexOf(p)),'link')}</div></article>`).join('')||empty('验收时标记本次遇到的问题。同一场景两项不同任务出现相同问题后，会在这里给出改进建议。')}
 <h2>最近反馈</h2>${vs.slice(0,15).map(v=>`<article class="rule">${tag(v.result,v.result==='有误'?'warm':'')}　${html(nameOf(v.memory))} · v${v.version}<p>${html(v.note)}</p><small>${sc(v.scene)} · ${html(getTask(v.task)?.title)} · ${v.at.slice(0,10)}</small></article>`).join('')||'<p class="info">用记忆起草并验收之后，回到任务卡评价引用是否有用。</p>'}</section>
 <aside><section class="panel"><h2>需要复核</h2><p class="info">同一版记忆被两个不同的已验收任务标为有误，将暂停自动引用。修订后重新审批。</p>
 ${issues.map(m=>`<div class="traceitem">${tag(m.effective,'warm')}　${html(m.topic)}<div class="row">${button('history','依据',m.id,'link')+button('revise','修订',m.id)}</div></div>`).join('')||'<div class="tip">没有需要处理的记忆。</div>'}</section>
 <section class="panel"><h2>最近验收</h2>${rows.slice(0,6).map(item).join('')||'<p class="info">等待第一次验收。</p>'}</section></aside></div>`,'grow')
}
function pickTasks(){
 modal(`<div class="stack"><h2>选择同一场景的验收记录</h2>${sceneInput('area',scene)}
 <p>最多 5 项。确认后，远程模型读取标题、成果与反馈节选，并对比最近的初稿。请核对模型提出的建议。</p>
 <div class="checks" id="picks"></div></div>`,'预览复盘输入',async()=>{
  const ids=[...document.querySelectorAll('input[name="picked"]:checked')].map(e=>e.value)
  if(!ids.length||ids.length>5)throw Error('请选择一至五条任务。')
  await reviewTasks(ids.map(getTask))
 })
 function paint(){
  const ts=S.tasks.filter(t=>t.scene===val('area')&&ready(t))
  $('picks').innerHTML=ts.map(t=>`<label><input name="picked" type="checkbox" value="${t.id}">${html(t.title)} · v${t.rev}</label>`).join('')||'此场景暂无可用的已验收记录。'
 }
 $('area').onchange=paint;paint()
}
function routeCard(r){
 if(!r?.configured)return '<div class="tip audit">'+html(r?.error||'请检查 DSH 桌面版。')+'</div>'
 return `<section class="routeCard"><div class="line"><b>DeepSeek Harness</b><span>${r.provider==='deepseek-account'?'DSH 账号直连':'远程推理'}</span></div>
 <strong>${html(r.model)}</strong><small>${html(r.host)} · ${html(r.provider)}${r.reasoningEffort?' · 推理强度 '+html(r.reasoningEffort):''}</small></section>`
}
function modelPanel(root,c,message='',tested=new Map()){
 if(c.managed){
   root.textContent='使用 DeepSeek 账号直连。会话模型请在 DSH 输入框下方选择，默认模型跟随桌面版。'
   return
 }
 const stale=Board.modelsChanged(c.revision)
 const field=name=>root.querySelector('[data-model="'+name+'"]')
 root.innerHTML='<div class="line"><label for="'+root.id+'Choice">共生默认模型 · '+c.models.length+' 个型号</label>'+
   '<button class="link" data-model="Refresh">获取模型列表</button></div>'+
   '<div class="modelRow"><select id="'+root.id+'Choice" data-model="Choice"></select>'+
   '<button data-model="Probe">测试远程连接</button><button class="primary" data-model="Save">应用默认</button></div>'+
   '<small data-model="Hint"></small><small>仅切换当前对话，请点 DSH 输入框下方的模型名。获取列表只查询型号，实际使用权限以服务回复为准。</small>'+
   '<small role="status"></small>'+(stale?'<div class="line"><small>面板需重新连接，已有会话保留原选择。</small><button data-model="Reconnect">重新连接当前面板</button></div>':'')
 const selector=field('Choice'),note=root.querySelector('[role=status]')
 function options(value){
   selector.innerHTML='<option value="">跟随 DSH 桌面版 · '+html(c.desktop)+'</option>'+
     c.models.map(m=>'<option value="'+html(m.id)+'">'+html(m.id)+(m.image?'　· 可读图':'')+
       (tested.has(m.id)?tested.get(m.id).ok?'　· 测试通过':'　· 测试失败':'')+'</option>').join('')
   selector.value=value
 }
 function reflect(){
   const m=c.models.find(m=>m.id===(selector.value||c.desktop))
   const result=tested.get(m.id)
   field('Save').disabled=selector.value===c.choice
   field('Hint').textContent=(m.image?'支持论文原页研读。':'未声明图片输入，无法研读论文原页。')+
     '默认值用于新会话、日报和独立研读等任务，正式库与练习区共用。'
   note.classList.toggle('danger',result?.ok===false)
   note.textContent=result?.text||(c.missing&&selector.value===c.choice?'当前默认型号已不在列表中，请重新选择。':
     selector.value!==c.choice?'可先测试所选型号。点「应用默认」后生效。':message)
 }
 async function request(op){
   const model=selector.value,id=model||c.desktop
   const probe=op==='probe',refresh=op==='modelRefresh'
   note.classList.remove('danger')
   note.textContent=probe?'正在测试 '+id+'…':refresh?'正通过 DSH 获取模型列表…':'正在保存默认模型…'
   root.querySelectorAll('button,select').forEach(el=>el.disabled=true)
   try{
     const result=await api(op,{revision:c.revision,model})
     if(probe){
       tested.set(id,{ok:true,text:result.model+' 连接测试通过。'})
       return
     }
     await sync()
     if(!root.isConnected)return
     root.previousElementSibling.innerHTML=routeCard(result.runtime)
     modelPanel(root,result,refresh?'已更新模型列表。':'默认模型已保存。',refresh?new Map():tested)
   }catch(e){
     if(probe)tested.set(id,{ok:false,text:id+' 测试失败。'+e.message})
     else if(root.isConnected)modelPanel(root,c,e.message)
   }finally{
     if(probe&&selector.isConnected){
       root.querySelectorAll('button,select').forEach(el=>el.disabled=false)
       options(model);reflect()
     }
   }
 }
 selector.onchange=reflect
 options(c.choice);reflect()
 if(message&&!c.missing)note.textContent=message
 field('Refresh').onclick=()=>request('modelRefresh')
 field('Probe').onclick=()=>request('probe')
 field('Save').onclick=()=>request('modelSelect')
 if(stale)field('Reconnect').onclick=async()=>{
   try{if(await Board.reconnect())root.closest('dialog')?.close()}
   catch(e){note.textContent=e.message}
 }
}
async function runtimePanel(){
 const catalog=S.available?await api('modelCatalog'):null
 modal(`<div class="stack"><h2>DSH 核心</h2><div id="runtimeRoute">${routeCard(catalog?.runtime||S.runtime)}</div>
 <section id="modelPanel" class="modelPanel" ${catalog?'':'hidden'}></section>
 <div class="line"><h3>工作场景</h3><small>各自绑定原生会话、布局与记忆</small></div>
 <div class="routeList">${Object.entries(S.scenes).map(([k,s])=>button('toScene',s.name,k)).join('')}</div>
 <h3>本地组件</h3><div class="coreParts">
 ${[['任务记录',S.tasks.length+' 项','版本与验收'],['长期记忆',S.memories.filter(m=>m.active).length+' 条有效','按场景匹配'],['协作箱',S.letters.length+' 次移交','摘要与授权'],['成长记录',S.patterns.length+' 组重复问题','反馈与修订']].map(([name,n,hint])=>`<div><b>${name}</b><span>${n}</span><small>${hint}</small></div>`).join('')}
 </div>
 <p class="muted">连接测试只发送固定的测试句，可能消耗少量服务额度。个人资料不参与测试。</p></div>`,catalog?.managed?'测试远程连接':'',async()=>{
  const r=await sending('正在测试 DSH 远程连接',()=>api('probe'))
  modal('<div class="stack"><h2>远程连接成功</h2>'+routeCard(r)+'<p>DSH 收到了预期回复。测试没有创建任务或记忆。</p></div>')
 })
 if(catalog)modelPanel($('modelPanel'),catalog)
}
async function sending(title,task){
 busy=true
 $('cancel').disabled=true
 $('ok').hidden=true
 $('content').innerHTML='<div class="stack"><h2>'+html(title)+'</h2><p>请保持页面打开，等待 DSH 返回结果。</p><div class="progress"></div></div>'
 try{return await task()}catch(e){$('pop').close();throw e}
 finally{busy=false;$('cancel').disabled=false}
}
function showRequest(v,op='',params={},done=null){
 const reflect=op==='reflect'
 const text=reflect?'复盘':'起草'
 const recall=reflect?'本次使用 '+params.sources.length+' 项验收记录的节选。':
  '本轮采用 '+v.rules.length+' 条记忆。'+(v.skipDraft?'已排除旧草稿。':'')+v.recall.map(r=>html(nameOf(r.id))+' v'+r.rev+'（'+html(r.why)+'）').join('、')
 const label=op&&v.runtime.configured?'确认发送并'+text:''
 modal(`<div class="stack"><h2>${op?'核对'+text+'内容':'预览模型输入'}</h2>${routeCard(v.runtime)}
 <p>${recall}</p><p class="tip">${label?'确认后，DSH 将把下方内容和运行指令发送给远程服务，可能产生费用。关闭窗口可取消发送。':'当前仅在本机预览，尚未发送。'}请先移除敏感内容。</p>
 <details><summary>工作区指令和数据范围</summary><p>${html(v.instructions||'使用共生工作区指令。')}</p><small>另含 DSH 的系统指令。材料位置栏、原始文件和未选用的任务不随本次请求发送。远程服务的留存规则取决于提供商。</small></details>
 <div><h3>本轮输入 · ${v.prompt.length} 字符</h3><pre class="requestText">${html(v.prompt)}</pre></div></div>`,label,async()=>{
    const out=await sending('DSH 正在'+text,()=>api(op,{...params,ticket:v.ticket}))
    await done(out)
 })
}
async function reviewTasks(tasks,pattern=null){
 if(tasks.some(t=>!ready(t)))throw Error('只可复盘未冻结的已验收任务。')
 const sources=tasks.map(ptr)
 const v=await api('previewReflect',{sources})
 showRequest(v,'reflect',{sources},async output=>{
  memoryForm({...output,kind:'经验',scene:tasks[0].scene,sources,pattern},'ai')
 })
}
$('pop').addEventListener('cancel',e=>{if(busy)e.preventDefault()})
function feedback(m,t){
 modal(`<div class="stack"><h2>评价本次实际引用</h2><p>${html(m.rule)}</p>
 ${select('result','对这次任务的影响',['有用','无关','有误'])}
 ${field('note','原因或纠正建议','',3,'标为无关或有误时必填','text',300)}
 <small>每个任务对同一版记忆只评价一次。评价会影响之后的匹配顺序。</small></div>`,'记录反馈',async()=>{
  await api('vote',{...ptr(t),memory:m.id,result:val('result'),note:val('note')})
  await sync();edit(getTask(t.id));toast('反馈已计入本场景')
 })
}
function help(){
 setMain(heading('指南与备份','共生 · Symbio '+S.version+'　/　'+(practice?'隔离练习区':'正式资料库'),button('backup','创建本地备份','','primary'))+
 `<div class="columns"><section class="panel help"><h2>人与智能，共同进化</h2><p class="info">你决定什么值得记住，共生帮你在下次任务中找回它。各个场景可以分别积累经验，也能通过协作箱传递你选出的摘要。</p>
 <h3>自媒体与视频制作</h3><p>在「自媒体工作台」建立选题与母稿，再到「视频制作」接收。预览 DSH 请求后拆分镜头。选择 ComfyUI 时，可先「仅生成首帧」。在「素材」导入已获授权的图片、视频或录音，也可导出配音单，在对话中用 Sound 配音后接收 WAV。在制作计划选择 WhisperX 对齐中文口播。审看横竖两版样片，再精渲、验收、回传并关联平台稿。导出发布包后仍需手动发布。本机已有示例时，在练习区点「光影示例」或「载入示例」。</p>
 <h3>原生 DSH 与工作区</h3><p>点「组件」或「DSH 会话」进入组件工作台，使用 DeepSeek Harness 自带的输入框、会话侧栏和模型选择。点「引用」核对任务或记忆，只会放进输入框。点「摘取」可取选中文字或最后可见的答复，转为任务、记忆候选或追加到第一张便笺。原生会话中已经发送的内容无法跟随授权撤回。带授权摘要的资料仍使用「经典对话」。</p>
 <h3>按场景摆放组件</h3><p>通过「添加组件」选择需要的面板。拖住标题栏移动，拖右下角缩放。点面板的「⋯」可以填入精确位置和大小，或移除组件。移除只隐藏组件。点「布局」可锁定、撤销、重新排列或恢复默认。窄屏单列有独立的顺序和高度。布局与便笺自动保存在本机。退出前请等保存结束。</p>
 <h3>01　先试再用</h3><p>在侧栏切换到练习区，在任一场景新建任务并填入练习。正式库与练习区的数据和统计分开。退出客户端重新打开，默认回到正式库。</p>
 <h3>02　留下一条长期记忆</h3><p>可以先写一个领域目标，也可以在验收后由模型提炼。填写内容、例外和依据，在长期记忆页批准。清空复查日可长期使用。常驻优先参与匹配，其他条目按主题和内容匹配。预览输入可以核对实际采用的版本。在任务中点「查原文与指定记忆」可直接核实原文，手动指定本轮仅可用的条目。</p>
 <h3>03　核对、验收、改进</h3><p>写好材料后先保存。勾选真正核对过的检查项并写明依据。若有提示，先存成待验收，核实再确认。已验收记录可评价起草所用记忆。两次独立任务标记同一个问题后，在成长记录查看建议，也可主动选择同一场景的一至五张卡复盘。问题名称可自定义，填入同一名称能看见重复出现的改动。</p>
 <h3>04　把工作交给另一场景</h3><p>从任务发起协作，只传手写摘要与用途。目标场景在协作箱接收，验收后返回脱敏回执。修改来源或撤回会冻结关联使用。已保存文件、历史和手工复制仍会留存。</p>
 <h3>05　保护资料</h3><p>本地备份 ZIP 未加密，包含当前资料区已保存的原书、私人批注、研读记录、投资资料、布局、便笺、清单、会话、任务、记忆、评价、导出文稿、创作记录和内容视频工程的历史版本。恢复后选题日程保持关闭。原始素材、口播、成片和发布包需另行备份。请定期复制到其他可信本地磁盘。原生 DSH 会把你发送的消息、相关历史和主动附上的材料交给远程模型。请先核对内容。模型输出可能有误，需要人工核验。</p></section>
 <aside><section class="panel"><h2>当前资料区</h2><p class="info">${S.tasks.length} 项任务 · ${S.memories.length} 条记忆 · ${S.letters.length} 次协作</p><div class="tip">对话、起草与复盘通过 DSH 远程处理。侧栏可查看模型和服务商。断网时仍可手工整理、查阅和备份。</div><hr><div class="research"><a href="/study" target="_blank" rel="noreferrer">系统研究与搭建蓝图 ↗</a><a href="/projects" target="_blank" rel="noreferrer">GitHub 项目对照研究 ↗</a></div></section></aside></div>`,'help')
}
let backingUp=false
async function flushWorkspace(){
 if(!await KnowledgeEditor.flush()||!await KnowledgeOrganize.flush()||!await Review.prepareExit())return 'saving'
 return Board.prepareExit()
}
async function createBackup(){
 if(backingUp)throw Error('正在备份，请稍候。')
 const zone=practice
 backingUp=true
 try{
   if(Invest.closeState()==='busy')throw Error('投资工作台正在处理请求，请稍后再备份。')
   if(BookDesk.closeState()==='saving'||await flushWorkspace()==='saving')throw Error('请等阅读记录、笔记和布局保存成功后再备份。')
   const reading=BookDesk.closeState()
   if(reading==='saving')throw Error('请等阅读记录保存成功后再备份。')
   const investing=Invest.closeState()
   if(zone!==practice||investing==='busy')throw Error('资料区已变更或投资请求尚未完成，请稍后再备份。')
   if((reading==='draft'||investing==='draft')&&!confirm('备份 ZIP 未加密，包含本区已保存的原书、私人批注和投资研究。未保存的草稿不会写入备份。继续吗？'))return null
   return await api('backup',{},zone)
 }finally{backingUp=false}
}
async function switchZone(next){
 if(backingUp)throw Error('备份完成后再切换资料区。')
 if(!await sync({zone:next,navigate:true}))return false
 scene=Chat.initial();keyword='';filter='';home()
 return true
}
async function doAction(a,k){
 if(busy)return
 const m=getMemory(k)
 if(['home','back','scene','rules','mail','grow'].includes(a)){
   if(!leave()||!await sync({navigate:true}))return
   dirty=false
 }else if(['help','open','new'].includes(a)){
   if(!leave()||!leaveWorkspace())return
   dirty=false
 }
 switch(a){
 case 'runtime':await sync();await runtimePanel();break
 case 'toScene':if(leave()&&leaveWorkspace()){$('pop').close();scene=k;filter='';keyword='';home()}break
 case 'help':help();break
 case 'zone':if(leave())await switchZone(!practice);break
 case 'home':scene=''
 case 'back':filter='';keyword='';home();break
 case 'scene':
   scene=k;keyword='';filter=''
   if(['rules','mail','grow'].includes(view))({rules,mail,grow})[view]()
   else home()
   break
 case 'layout':
   Settings.layout(k)
   break
 case 'clear':$('query').value='';$('filter').value='全部状态';$('query').oninput();break
 case 'due':showDue();break
 case 'open':if($('pop').open)$('pop').close();edit(getTask(k));break
 case 'new':if(k)edit({scene:k});else choose();break
 case 'fill':case 'example':{
   const code=k||scene,s=S.scenes[code]
   if(!leave())return
   if(practice){if(!leaveWorkspace())return}
   else if(!await switchZone(true))return
   edit({scene:code,title:'虚构练习 · '+s.name,fields:[s.example,'','','']});dirty=true;break
 }
 case 'scope':scene=k;({rules,mail,grow})[view]();break
 case 'rules':rules();break
 case 'mail':mail();break
 case 'grow':grow();break
 case 'accept':case 'reply':case 'withdraw':case 'return':
   if(view==='edit'){const t=await save();edit(t);if(!ready(t))throw Error('请重新验收后再回执。')}
   handleMail(a,k);break
 case 'addmem':memoryForm({kind:k||'经验'});break
 case 'revise':memoryForm(m,'revise');break
 case 'sourceView':if(leave()&&leaveWorkspace())await Review.locate(m.basis);break
 case 'history':await historyOf(m);break
 case 'approve':case 'reject':case 'retire':decide(m,a);break
 case 'pattern':{
   const p=S.patterns[Number(k)]
   memoryForm({...p,pattern:p.topic,kind:'流程',pin:true},'pattern');break
 }
 case 'reflectGroup':await reviewTasks(S.patterns[Number(k)].sources.map(p=>getTask(p.id)),S.patterns[Number(k)].topic);break
 case 'batch':pickTasks();break
 case 'reflect':case 'propose':case 'vote':{
   const t=await save();edit(t)
   if(!ready(t))throw Error('请先验收并保存。')
   if(a==='reflect')await reviewTasks([t])
   else if(a==='vote')feedback(m,t)
   else memoryForm({scene:t.scene,sources:[ptr(t)],kind:'经验'},'task')
   break
 }
 case 'backup':{
  const r=await createBackup()
  if(!r)break
  modal('<h2>本地备份与校验完成</h2><p>共 '+r.count+' 份文件。此 ZIP 仍在同一磁盘，未加密。若有原书和私人批注，也会一并保存，请妥善保管。</p><p>视频仅备份工程记录和版本。请另存「内容视频」下的「样片」「成片」子目录（含字幕和封面），以及原始素材、口播和发布包。</p><pre>'+html(r.path)+'</pre>');break
 }

 case 'save':{const t=await save();edit(t)
  if(t.event==='内容更改，重新验收')toast('内容已更改，请重新验收。')
  else Settings.notify('taskSaved','已保存在本机 · v'+t.rev)
  break}
 case 'lookup':await openLibrary();break
 case 'preview':{
   const remember=$('remember').checked,t=await save();const v=await api('preview',{id:t.id,rev:t.rev,remember,picks:manual?.picks});edit(t);$('remember').checked=remember;rememberState()
   showRequest(v);break
 }
 case 'transfer':{const t=await save();edit(t);deliver(t);break}
 case 'export':{const t=await save();const v=await api('export',t);edit(t);modal('<h2>已导出到本机</h2><pre>'+html(v.path)+'</pre>');break}
 case 'draft':{
   if($('state').value==='已验收')throw Error('此卡已验收。需要重做时请先将状态改为进行中。')
   if(!$('next').value.trim()&&!current.handoff&&![...document.querySelectorAll('textarea[id^="f"]')].some(e=>/^f\d+$/.test(e.id)&&e.value.trim()))throw Error('请先补充本轮材料或要求。')
   const remember=$('remember').checked,t=await save()
   const params={id:t.id,rev:t.rev,remember,picks:manual?.picks}
   edit(t);$('remember').checked=remember;rememberState()
   const v=await api('preview',params)
   showRequest(v,'draft',params,async r=>{
    manual=null;await sync();edit(r);toast('新草稿已存入本机，先前版本仍可查阅。')
   })
   break
 }
 case 'previous':{
   const t=await save();edit(t)
   const rows=Array.from({length:t.rev},(_,i)=>t.rev-i)
   modal('<h2>版本记录</h2><p>恢复时会增加新版本，并重置验收状态。</p><select id="ver">'+rows.map(n=>'<option value="'+n+'">v'+n+'</option>').join('')+'</select><pre id="old"></pre>','恢复所选版本',async()=>{
     const copy=await api('restore',{...ptr(t),version:Number($('ver').value)});manual=null;await sync();edit(copy);toast('已恢复为新版本')
   })
   async function show(){const v=await api('version',{id:t.id,rev:Number($('ver').value)});$('old').textContent=[v.at,v.event,v.lastRun?.model||'',v.title,v.step,v.state,...v.fields,v.text,v.next,v.proof,v.signal||'',v.fix||'',...(v.recall||[]).map(r=>r.id+' v'+r.rev)].join('\n\n')}
   $('ver').onchange=show;await show();break
 }
  }
}

let manual=null
function rememberState(){
 const n=manual?.picks.length||0
 $('matchMode').textContent=$('remember').checked?(n?'手动选用 '+n+' 条 · 本轮不带旧草稿':'自动匹配 · 最多 5 条，并带草稿前 900 字'):'本轮不带记忆或旧草稿'
}
async function openLibrary(){
 const t=await save()
 edit(t)
 const entries=await api('library',ptr(t))
 modal(`<div class="stack"><h2>${sc(t.scene)} · 记忆原文</h2><p class="muted">这里直接读取有效记录，不调用模型。勾选后只向本轮发送选中的版本，不带旧草稿。全部取消勾选可恢复自动匹配。</p>
 <input id="findOriginal" type="search" placeholder="搜索主题、匹配词和原文">
 <div id="origins" class="checks">${entries.map(m=>`<div class="original"><label><input type="checkbox" name="pick" value="${m.id}" ${manual?.picks.some(x=>x.id===m.id&&x.rev===m.rev)?'checked':''}><b>${html(m.topic)}</b>　${tag(m.kind)}　v${m.rev}</label>
 <p class="copy">${html(m.rule)}</p><small>适用边界　${html(m.except)}　${html(m.tags)}　${m.until?'至 '+m.until:'长期'}</small></div>`).join('')||'当前场景没有可用记忆。可到「长期记忆」记录并批准一条。'}</div><small id="pickCount"></small></div>`,'应用到本轮',async()=>{
   const picks=selected().map(m=>ptr(m))
   if(picks.length>5)throw Error('最多选用五条。')
   manual=picks.length?{id:t.id,picks}:null
   $('remember').checked=true
   rememberState()
 })
 const selected=()=>entries.filter((_,i)=>document.querySelectorAll('input[name="pick"]')[i].checked)
 function count(){ $('pickCount').textContent='已选 '+selected().length+' / 5　·　搜索不改变勾选' }
 $('findOriginal').oninput=()=>{
    document.querySelectorAll('.original').forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(val('findOriginal').toLowerCase()))
 }
 $('origins').onchange=count;count()
}

let pending=false
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-act]');if(!b||busy||pending)return
 pending=true
 try{await doAction(b.dataset.act,b.dataset.key||'')}catch(err){toast(err.message)}finally{pending=false}
})

function desktopState(){
 if(!S||!document.documentElement.classList.contains('desktop'))return
 window.webkit?.messageHandlers?.symbio?.postMessage({
   scene,view,practice,sceneOrder:Object.keys(S.scenes),readingFocus:Knowledge.focus(),investmentFocus:Invest.active(),
   settings:Settings.isOpen(),hideHints:!Settings.get('hints'),appearance:Appearance.current(),configured:S.available===true,running:!!(Chat.running()||S.busy)
 })
}
addEventListener('symbio-appearance',desktopState)
window.SymbioDesktop={
 setSidebar:Settings.setSidebar,
 setSceneOrder(order){
   if(!S)return
   const before=Object.keys(S.scenes).join()
   sceneOrder=order
   applySceneOrder()
   if(Object.keys(S.scenes).join()!==before)Settings.orderChanged()
   // Move only navigation buttons. Rebuilding the page would discard draft fields.
   for(const group of document.querySelectorAll('#sceneTiles, #sceneRail, .routeList, .scope')){
     const buttons=new Map([...group.children].map(b=>[b.dataset.key,b]))
     for(const key of Object.keys(S.scenes))if(buttons.has(key))group.append(buttons.get(key))
   }
 },
 hide(){Invest.hide()},
 async closeState(){
   if(busy||pending||backingUp||Chat.running()||Invest.closeState('window')==='busy')return 'busy'
   if(BookDesk.closeState()==='saving')return 'saving'
   const board=await flushWorkspace()
   const investing=Invest.closeState('window')
   if(busy||pending||backingUp||Chat.running()||investing==='busy')return 'busy'
   const reading=BookDesk.closeState()
   if(board==='saving'||reading==='saving')return 'saving'
   if(reading==='draft'||investing==='draft'||KnowledgeEditor.atRisk()||dirty||Chat.hasDraft()||board==='draft'||($('pop').open&&$('content').querySelector('input,textarea,select')))return 'draft'
   return 'ready'
 },
 async perform(name){
   if(name==='settings'){Settings.open();return}
   if(Settings.isOpen())return
   if(!S||busy||pending)return
   if($('pop').open){toast('请先关闭当前对话框。');return}
   pending=true
   try{
     if(Object.hasOwn(S.scenes,name)){
       if(!leave()||!await sync({navigate:true}))return
       scene=name;keyword='';filter='';home()
     }else if(name==='new'&&Maker.active())Maker.create()
     else if(name==='new')await doAction('new',scene)
     else if(name==='save'&&Review.active())await (Knowledge.saveArticle()||Review.saveNow())
     else if(name==='save'&&view==='edit')await doAction('save','')
     else if(name==='catalog'||name==='layout'){
       if(Review.active())Review.board()
       if(Maker.active())Maker.components()
       if(Invest.active()){Invest.components();if(Invest.active())return}
       if(BookDesk.active()){
         if(BookDesk.closeState()==='saving')return waitForReader()
         BookDesk.components()
         if(BookDesk.active())return
       }
       if(!scene||view==='help')toast('请先进入一个场景。')
       else await Board.shortcut(name)
     }else if(['home','mail','grow','rules','zone','runtime','help','addmem','backup'].includes(name))await doAction(name,'')
   }catch(err){toast(err.message)}
   finally{pending=false;desktopState()}
 }
}
sync().then(()=>{
 scene=Settings.startup()
 home()
 const due=S.tasks.filter(t=>t.due&&t.due<=S.today&&progress(t)).length
 Settings.remind(due)
}).catch(e=>{$('main').textContent='读取失败，请检查本机控制台。'+e.message})
