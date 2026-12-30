'use strict'
// One local editor per modal. Hidden forms survive preview, network errors and cancellation.
const Commitments=(()=>{
const button=(action,label,id='',primary=false)=>`<button type="button" class="hbtn${primary?' hmain':''}" data-cmd="${action}" data-id="${html(id)}">${html(label)}</button>`
const field=(id,label,value='',type='text',max=100)=>`<label>${label}${type==='area'?
 `<textarea rows="3" name="${id}" maxlength="${max}">${html(value)}</textarea>`:
 `<input type="${type}" name="${id}" maxlength="${max}" value="${html(value)}">`}</label>`
const select=(id,label,options,value='')=>`<label>${label}<select name="${id}">${options.map(([k,v])=>`<option value="${html(k)}" ${k===value?'selected':''}>${html(v)}</option>`).join('')}</select></label>`
const hint=text=>'<p class="hmuted">'+html(text)+'</p>'
const bar=(title,commands='')=>'<div class="cmBar"><strong>'+html(title)+'</strong>'+commands+'</div>'
const actions=(...items)=>'<div class="cmActions">'+items.join('')+'</div>'
const sceneOptions=()=>Object.keys(S.scenes).map(k=>[k,sc(k)])
function offset(){
 const n=-new Date().getTimezoneOffset(),abs=Math.abs(n)
 return (n<0?'-':'+')+String(Math.floor(abs/60)).padStart(2,'0')+':'+String(abs%60).padStart(2,'0')
}
function mount(root,dialog){
 const zone=practice,linked=!zone&&window.VoiceA?.sourceId()
 const active=()=>root.isConnected&&dialog.open&&practice===zone&&view==='home'&&!scene
 const find=selector=>root.querySelector(selector)
 const input=name=>find('[name="'+name+'"]')
 const value=name=>input(name).value.trim()
 const ask=(op,body={})=>api(op,{scope,...body},zone)
 const goal=id=>data.goals.find(g=>g.id===id)
 const project=id=>data.projects.find(p=>p.id===id)
 let scope='',data,tab='projects',pending,editing='',dirty=false,waiting=false,timer,choices=[],focus=''
 const release=key=>{if(key)api('hubProjectClose',{scope:key},zone).catch(()=>{})}
 const leave=()=>!dirty||confirm('放弃这次未保存的填写内容？')
 const watch=new AbortController()
 const guard=e=>{
   if((e.key==='Escape'||e.type==='click'&&(e.target===dialog||e.target.closest('[data-home=close]')))&&!leave()){
     e.preventDefault();e.stopImmediatePropagation()
   }
 }
 for(const event of ['click','keydown'])dialog.addEventListener(event,guard,{capture:true,signal:watch.signal})
 dialog.addEventListener('close',()=>{watch.abort();clearTimeout(timer);release(scope)},{once:true})
 root.oninput=()=>{dirty=true}
 function shell(){
   root.innerHTML=`<div class="cmBar"><strong>${zone?'练习区':linked?'语音版本机库':'本机正式库'}</strong>
    <span class="hmuted">仅本机保存</span>${button('refresh','刷新')}</div>
    <div id="cmWork"></div><div id="cmPreview" hidden></div><div role="alert" class="cmAlert"></div>`
 }
 function show(content){
   const panel=find('#cmWork')
   panel.innerHTML=content
   panel.hidden=false;find('#cmPreview').hidden=true
   pending=null;dirty=false
   root.parentElement.scrollTop=0
 }
 function error(e){if(active())find('.cmAlert').textContent=e.message}
 async function refresh(){
   const result=await ask('hubProjectList')
   if(!active())return
   data=result
   if(focus&&project(focus))detail(project(focus))
   else overview()
 }
 async function open(){
   const result=await api('hubProjectOpen',{},zone)
   if(!active()){release(result.scope);return}
   scope=result.scope;data=result
   timer=setTimeout(()=>{if(active()){dirty=false;dialog.close();toast('项目查看范围已到期。')}},result.ttl*1000)
   shell();overview()
 }
 function listGoal(g,i){
   const key=g.id
   const source=g.source
   const origin=source?.label?sc(source.scene)+' · '+source.label+' · 授权至 '+source.until:source?.status
   return `<article>${bar((i+1)+'　'+g.title,html(g.status))}
    <p>${html(g.success)}</p>${hint([g.horizon,origin].filter(Boolean).join(' · '))}
    ${actions(i?button('up','上移',key):'',i+1<data.goals.length?button('down','下移',key):'',
      g.status!=='已归档'?button('goal','编辑',key):'',button('sources',source?'核对来源':'关联目标记忆',key),
      g.status==='进行中'?button('pauseGoal','暂停',key):button('resumeGoal','重开',key),
      g.status!=='已归档'?button('archiveGoal','归档',key):'')}</article>`
 }
 function listProject(p){
   const g=goal(p.goalId)
   const counts=p.criteria.filter(c=>c.confirmedAt).length+' / '+p.criteria.length+' 条已确认'
   return `<article>${bar(p.title,html(p.status))}
     ${hint([g?.title||'未归类',p.ownerScene&&sc(p.ownerScene),p.deadlineAt&&'截止 '+p.deadlineAt.replace('T',' ')].filter(Boolean).join(' · '))}
     <div class="cmBar"><span>${counts}</span>${button('detail','查看项目',p.id)}</div></article>`
 }
 function overview(){
   focus=''
   const tabs=[['projects','项目'],['goals','目标'],['time','可用时间']].map(([k,label])=>button('tab',label,k,k===tab))
   let body=`<div class="cmTabs">${tabs.join('')}</div>`
   if(tab==='goals'){
     body+=bar('目标优先顺序',button('goal','新建目标','',true))+
       (data.goals.map(listGoal).join('')||hint('写下想达成的结果和成功标准。目标可以跨越多个项目。'))
   }else if(tab==='time'){
     body+=bar('每天可用于项目的时间',button('time','登记时间','',true))+
       (data.availability.map(a=>'<article>'+bar(a.localDate+' · UTC'+a.tz,button('time','调整',a.id))+
       hint('总计 '+a.minutes+' 分钟，预留 '+a.reservedMin+' 分钟，还可安排 '+(a.minutes-a.reservedMin)+' 分钟。')+'</article>').join('')||hint('只记录你确认的时间。未登记的日期保持未知。'))
   }else{
     body+=bar('个人项目',button('project','新建项目','',true))+
       (data.projects.map(listProject).join('')||hint('从一句委托开始，先存为草稿。明确主目标、主责场景和验收条件后再启动。'))
   }
   show(body)
 }
 function detail(p){
   focus=p.id
   const g=goal(p.goalId)
   const states={'草稿':['启动','归档'],'进行中':['暂停','提交验收','归档'],'暂停':['继续','归档'],
     '待验收':['重开','完成','归档'],'已完成':['重开','归档'],'已归档':['恢复草稿']}
   show(bar(p.title,button('back','项目列表'))+
     hint([p.status,g?g.title+'（'+g.status+'）':'未归类',p.ownerScene&&sc(p.ownerScene),
       p.deadlineAt?'截止 '+p.deadlineAt.replace('T',' '):'未设硬截止'].filter(Boolean).join(' · '))+
     '<p class="cmText">'+html(p.brief)+'</p>'+
     actions(['草稿','暂停','进行中'].includes(p.status)?button('project','编辑项目',p.id):'',
       ...states[p.status].map(label=>button('status',label,p.id,label==='启动'||label==='完成')))+
     bar('验收条件')+(p.criteria.map((c,i)=>bar((c.confirmedAt?'✓ ':'○ ')+c.label,
       p.status==='待验收'?button('criterion',c.confirmedAt?'撤销':'确认达成',i):'')).join('')||hint('还未登记验收条件。')))
 }
 function form(title,contents,save='预览保存'){
   show(bar(title)+'<div class="cmForm">'+contents+'</div>'+actions(button('cancel','取消'),button('preview',save,'',true)))
 }
 function editGoal(g={}){
   form(g.id?'编辑目标':'新建目标',field('title','目标名称',g.title)+field('success','怎样算达成？',g.success,'area',600)+
     field('horizon','时间跨度（可选）',g.horizon,'text',80))
 }
 function editProject(p={}){
   form(p.id?'编辑项目':'新建项目',field('brief','委托原话（可选）',p.brief,'area',1200)+
     '<div class="cmBar">'+button('parse','提取日期、场景和分钟数')+'<span id="cmSuggestion"></span></div>'+
     field('title','项目名称',p.title)+
     '<div class="cmPair">'+select('goalId','主目标',[['','暂不归类'],...data.goals.map(g=>[g.id,g.title+' · '+g.status])],p.goalId)+
     select('ownerScene','主责场景',[['','稍后指定'],...sceneOptions()],p.ownerScene)+'</div>'+
     '<div class="cmPair">'+field('deadlineAt','硬截止（可选）',p.deadlineAt?.slice(0,16),'datetime-local')+
     field('tz','UTC 偏移',p.deadlineAt?.slice(-6)||offset())+'</div>'+
     field('criteria','验收条件（每行一条）',p.criteria?.map(c=>c.label).join('\n'),'area',8040)+
     hint('允许先存草稿。项目启动前请填写目标、主责场景和验收条件。'))
 }
 function timeForm(a={}){
   form('可用时间', '<div class="cmPair">'+field('localDate','本地日期',a.localDate||data.today,'date')+field('tz','UTC 偏移',a.tz||offset())+
     field('minutes','可用分钟（含预留）',a.minutes,'number')+field('reservedMin','预留分钟',a.reservedMin??0,'number')+'</div>'+
     hint('同一天再次登记会替换该日的时间安排。'))
 }
 function sourceForm(g){
   choices=[]
   form('选择「'+g.title+'」的来源',select('scene','记忆所在场景',sceneOptions(),g.source?.scene)+button('load','查看已批准的目标记忆')+
     '<div id="cmSources"></div>'+field('until','本机跟踪授权截止日',data.today,'date')+
     (g.source?button('unlink','解除来源',g.id):''),'预览关联')
 }
 function change(){
   const id=editing
   if(tab==='time'){
     if(!value('minutes')||!value('reservedMin'))throw Error('请填写可用和预留分钟数。')
     return {action:'time',localDate:value('localDate'),tz:value('tz'),minutes:Number(value('minutes')),reservedMin:Number(value('reservedMin'))}
   }
   if(tab==='projects'){
     return {action:'project',id,title:value('title'),brief:value('brief'),goalId:value('goalId'),ownerScene:value('ownerScene'),
       deadlineAt:value('deadlineAt')?value('deadlineAt')+value('tz'):'',
       criteria:value('criteria').split('\n').map(s=>s.trim()).filter(Boolean)}
   }
   if(input('scene')){
     const m=choices[input('source')?.value]
     if(!m||m.scene!==value('scene'))throw Error('请查看并手选一条已批准的记忆。')
     return {action:'source',id,ref:{id:m.id,rev:m.rev,scene:m.scene},until:value('until')}
   }
   return {action:'goal',id,title:value('title'),success:value('success'),horizon:value('horizon')}
 }
 async function preview(change){
   const result=await ask('hubEditPreview',{revision:data.revision,change})
   if(!active())return
   pending=result
   find('#cmWork').hidden=true
   const el=find('#cmPreview')
   el.hidden=false
   el.innerHTML=bar('确认 · '+pending.title)+pending.details.map(s=>'<p class="cmText">'+html(s)+'</p>').join('')+
     hint('仅修改当前资料区的中枢记录。两分钟内有效。')+actions(button('return','返回修改'),button('confirm','确认保存','',true))
   root.parentElement.scrollTop=0
 }
 root.onchange=e=>{
   if(e.target.name==='scene'){choices=[];find('#cmSources').replaceChildren()}
 }
 async function handle(cmd,id,label){
   switch(cmd){
   case 'open':return open()
   case 'refresh':if(leave())await refresh();return
   case 'tab':tab=id;return overview()
   case 'back':return overview()
   case 'cancel':if(leave())focus?detail(project(focus)):overview();return
   case 'detail':return detail(project(id))
   case 'goal':editing=id;return editGoal(goal(id))
   case 'time':editing=id;return timeForm(data.availability.find(a=>a.id===id))
   case 'project':editing=id;return editProject(project(id))
   case 'sources':editing=id;return sourceForm(goal(id))
   case 'load':{
     const result=await ask('hubGoalSources',{scene:value('scene')})
     if(!active())return
     choices=result.choices
     find('#cmSources').innerHTML=choices.length?select('source','已批准的记忆',[['','请选择'],...choices.map((m,i)=>[i,m.label+' · v'+m.rev])]):hint('此场景暂无可关联的目标记忆。')
     return
   }
   case 'parse':{
     const result=await ask('hubDraft',{brief:value('brief')})
     if(!active())return
     if(!value('title'))input('title').value=value('brief').slice(0,100)
     if(!value('ownerScene')&&result.scene)input('ownerScene').value=result.scene
     find('#cmSuggestion').textContent=[result.day&&'候选日期 '+result.day+'，请补全截止时刻',
       result.minutes&&result.minutes+' 分钟，请在可用时间中另行登记'].filter(Boolean).join(' · ')||'请核对名称和主责场景'
     dirty=true;return
   }
   case 'up':case 'down':return preview({action:'rank',id,rank:goal(id).rank+(cmd==='up'?-1:1)})
   case 'pauseGoal':case 'resumeGoal':case 'archiveGoal':
     return preview({action:'goalStatus',id,status:{pauseGoal:'暂停',resumeGoal:'进行中',archiveGoal:'已归档'}[cmd]})
   case 'unlink':return preview({action:'source',id,ref:null,until:''})
   case 'status':return preview({action:'projectStatus',id,status:{启动:'进行中',继续:'进行中',暂停:'暂停',提交验收:'待验收',完成:'已完成',重开:'进行中',归档:'已归档',恢复草稿:'草稿'}[label]})
   case 'criterion':return preview({action:'criterion',id:focus,index:Number(id),confirmed:!project(focus).criteria[id].confirmedAt})
   case 'preview':return preview(change())
   case 'return':pending=null;find('#cmPreview').hidden=true;find('#cmWork').hidden=false;return
   case 'confirm':{
     const {requestId,ticket}=pending
     await ask('hubEditCommit',{requestId,ticket})
     dirty=false
     if(active())await refresh()
     return
   }
   }
 }
 root.onclick=async e=>{
   const b=e.target.closest('[data-cmd]')
   if(!b||waiting||!active())return
   find('.cmAlert').textContent=''
   waiting=true;root.inert=true
   try{await handle(b.dataset.cmd,b.dataset.id,b.textContent)}
   catch(err){error(err)}
   finally{root.inert=false;waiting=false}
 }
 root.innerHTML=hint(linked?'此处只管理语音版本机库，不使用已连接工作台的资料。':'正在核对本机资料…')+
   button('open',linked?'打开语音版本机库':'重新打开')+'<div role="alert" class="cmAlert"></div>'
 if(!linked)find('button').click()
}
return {mount}
})()
