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
function mount(root,dialog,initial='projects',preset){
 const zone=practice,linked=!zone&&window.VoiceA?.sourceId()
 const active=()=>root.isConnected&&dialog.open&&practice===zone&&view==='home'&&!scene
 const find=selector=>root.querySelector(selector)
 const input=name=>find('[name="'+name+'"]')
 const value=name=>input(name).value.trim()
 const ask=(op,body={})=>api(op,{scope,...body},zone)
 const goal=id=>data.goals.find(g=>g.id===id)
 const project=id=>data.projects.find(p=>p.id===id)
 let scope='',data,tab=initial,pending,editing='',dirty=false,waiting=false,timer,choices=[],focus='',inbox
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
 const daily=DailyPlan({root,ask,active,find,input,value,field,button,bar,actions,hint,select,sceneOptions,refresh})
 window.addEventListener('focus',daily.recheck,{signal:watch.signal})
 document.addEventListener('visibilitychange',daily.recheck,{signal:watch.signal})
 let wave=0
 root.oninput=e=>{wave++;if(tab==='plan')daily.changed(e.target);else dirty=true}
 function editingNow(){
   return dirty||pending||tab==='plan'&&find('#dpResult')?.childElementCount||
     root.contains(document.activeElement)&&document.activeElement.matches('input,textarea,select,[contenteditable=true]')
 }
 function expire(){
   if(!active())return
   if(editingNow()){
     error(Error('项目查看范围已到期。已保留当前输入，请复制后关闭并重新打开。'))
     return
   }
   dialog.close();toast('项目查看范围已到期，请重新打开。')
 }
 async function resume(){
   if(!active()||document.hidden||waiting||!scope||tab==='plan'||document.querySelector('dialog[open]:not(#hmodal)'))return
   const id=++wave
   const valid=()=>active()&&id===wave&&!waiting&&!document.hidden
   try{
     const scan=tab==='changes'&&!focus&&!editingNow()?await ask('hubChanges'):null
     if(!valid())return
     const same=scan&&inbox&&scan.revision===inbox.revision&&
       JSON.stringify([scan.events,scan.suggestion])===JSON.stringify([inbox.events,inbox.suggestion])
     if(same)return
     const latest=await ask('hubProjectList')
     if(!valid()||(!scan&&latest.revision===data.revision))return
     if(editingNow()||find('.cmForm')||root.contains(document.activeElement)){
       error(Error('项目或提醒已有变化。当前输入已保留，请核对后刷新。'))
       return
     }
     data=latest
     if(focus&&project(focus))detail(project(focus))
     else if(scan&&scan.revision===data.revision&&find('#cmInbox')){
       inbox=scan;find('#cmInbox').innerHTML=center.render(inbox,data)
     }else await overview()
   }catch(e){
     if(!valid())return
     if(editingNow())return error(e)
     if(/失效|重新打开/.test(e.message)){
       clearTimeout(timer);release(scope);scope='';focus='';inbox=null
       try{await open()}catch(err){error(err)}
     }else error(e)
   }
 }
 for(const type of ['focus','pageshow'])window.addEventListener(type,resume,{signal:watch.signal})
 document.addEventListener('visibilitychange',resume,{signal:watch.signal})
 const pulse=setInterval(()=>{if(tab==='changes'&&!focus&&!editingNow())resume()},60000)
 watch.signal.addEventListener('abort',()=>clearInterval(pulse))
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
   else return overview()
 }
 async function open(){
   const result=await api('hubProjectOpen',{},zone)
   if(!active()){release(result.scope);return}
   scope=result.scope;data=result
   timer=setTimeout(expire,result.ttl*1000)
   shell();return overview()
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
   const counts=p.criteria.filter(c=>c.confirmedAt).length+' / '+p.criteria.length+' 条已确认'+
     (p.items.length?' · '+p.items.length+' 项关联':'')+(p.needsReview?' · 交付需复核':p.blocked?' · 有待处理的依赖':'')
   return `<article>${bar(p.title,html(p.status))}
     ${hint([g?.title||'未归类',p.ownerScene&&sc(p.ownerScene),p.deadlineAt&&'截止 '+p.deadlineAt.replace('T',' ')].filter(Boolean).join(' · '))}
     <div class="cmBar"><span>${counts}</span>${button('detail','查看项目',p.id)}</div></article>`
 }
 function overview(){
   focus=''
   $('hcaption').textContent=tab==='changes'?'待处理中心':tab==='plan'?'每日规划':'目标与项目'
   const tabs=[['projects','项目'],['goals','目标'],['time','可用时间'],['plan','每日规划'],['changes','待处理中心']].map(([k,label])=>button('tab',label,k,k===tab))
   let body=`<div class="cmTabs">${tabs.join('')}</div>`
   if(tab==='changes'){
     show(body+hint('正在核对已授权项目…'))
     return loadInbox(body)
   }
   if(tab==='plan'){
     show(body+'<div id="dayPlan"></div>')
     const draft=preset
     preset=null
     return daily.open(data,draft)
   }
   if(tab==='goals'){
     body+=bar('目标优先顺序',button('goal','新建目标','',true))+
       (data.goals.map(listGoal).join('')||hint('写下想达成的结果和成功标准。目标可以跨越多个项目。'))
   }else if(tab==='time'){
     body+=bar('每天可用于项目的时间',button('time','登记时间','',true))+
       (data.availability.map(a=>'<article>'+bar(a.localDate+' · UTC'+a.tz,button('time','调整',a.id))+
       hint('总计 '+a.minutes+' 分钟，预留 '+a.reservedMin+' 分钟，'+
         (a.careerLimitMin==null?'':'工作相关上限 '+a.careerLimitMin+' 分钟，')+
         '还可安排 '+Math.min(a.minutes-a.reservedMin,a.careerLimitMin??1440)+' 分钟。')+'</article>').join('')||hint('只记录你确认的时间。未登记的日期保持未知。'))
   }else{
     const w=data.workload
     body+=bar('个人项目',button('project','新建项目','',true))+
       (w.uniqueWork?hint('已授权工作去重后共 '+w.uniqueWork+' 项，已知估时合计 '+w.knownMinutes+' 分钟，另有 '+w.unknown+' 项估时未知。'):'')+
       (data.projects.map(listProject).join('')||hint('从一句委托开始，先存为草稿。明确主目标、主责场景和验收条件后再启动。'))
   }
   show(body)
 }
 function detail(p){
   focus=p.id
   $('hcaption').textContent='目标与项目'
   const g=goal(p.goalId)
   const states={'草稿':['启动','归档'],'进行中':['暂停','提交验收','归档'],'暂停':['继续','归档'],
     '待验收':['重开','完成','归档'],'已完成':['重开','归档'],'已归档':['恢复草稿']}
   show(bar(p.title,button('back',tab==='changes'?'返回待处理中心':'项目列表'))+
     hint([p.status,g?g.title+'（'+g.status+'）':'未归类',p.ownerScene&&sc(p.ownerScene),
       p.deadlineAt?'截止 '+p.deadlineAt.replace('T',' '):'未设硬截止'].filter(Boolean).join(' · '))+
     '<p class="cmText">'+html(p.brief)+'</p>'+
     actions(['草稿','暂停','进行中'].includes(p.status)?button('project','编辑项目',p.id):'',
       ...states[p.status].map(label=>button('status',label,p.id,label==='启动'||label==='完成')))+
     bar('验收条件')+(p.criteria.map((c,i)=>bar((p.staleCriteria.includes(i)?'需重验 · ':c.confirmedAt?'✓ ':'○ ')+c.label,
       p.status==='待验收'?button('criterion',p.staleCriteria.includes(i)?'重新确认':c.confirmedAt?'撤销':'确认达成',i):'')).join('')||hint('还未登记验收条件。'))+
     (p.acceptances?.length?'<details><summary>验收记录 · '+p.acceptances.length+'</summary>'+
       p.acceptances.map(a=>hint(a.at.replace('T',' ')+' · 当时已检查 '+a.total+' 项关联')).join('')+'</details>':'')+
     (p.status==='已完成'&&!p.needsReview&&p.acceptances?.length?
       actions(button('growth','成长记录',p.id),button('reflection','个人复盘',p.id,true)):'')+
     (p.items.length?bar('项目接力',html(p.items.filter(i=>i.progress==='已满足').length+' / '+p.items.length+' 项已满足'))+
       hint('按原任务发起移交，再关联下一站。已发出时直接查找下一站。接收、退回、回执与撤回在协作箱办理。'):'')+
     (p.needsReview?hint('已完成的交付有变化，请复核。'):'')+related(p))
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
     field('careerLimitMin','工作相关 · 当天最多可用于项目的分钟数（可选）',a.careerLimitMin??'','number')+
     hint('只登记时间，不读取工作内容。上限适用于当天所有项目和临时试排。填 0 表示当天不排，调整时清空可解除限制。')+
     hint('同一天再次登记会替换该日的时间安排。'))
 }
 function sourceForm(g){
   choices=[]
   form('选择「'+g.title+'」的来源',select('scene','记忆所在场景',sceneOptions(),g.source?.scene)+button('load','查看已批准的目标记忆')+
     '<div id="cmSources"></div>'+field('until','本机跟踪授权截止日',data.today,'date')+
     (g.source?button('unlink','解除来源',g.id):''),'预览关联')
 }
 const options=names=>names.map(n=>[n,n])
 const required=['已验收','待验收','可用','已接收','已回执']
 const evidenceTypes={knowledge:'知识收集',research:'投资研究',manuscript:'自媒体母稿',quick:'快速视频成片',
   voice:'快速视频试听',demo:'内容视频样片',film:'内容视频成片'}
 const linkedScenes={manuscript:'media',quick:'video',voice:'video'}
 const describe=row=>row.kind==='handoff'?sc(row.origin)+' → '+sc(row.scene)+' · '+row.transferState:sc(row.scene)+' · '+row.title
 const itemLabel=item=>item.source?describe(item.source):'关联不可用'
 const numbered=item=>itemLabel(item)+' · '+item.id.slice(-6)
 const center=DecisionInbox({button,bar,actions,hint,select,numbered})
 async function loadInbox(body){
   const result=await ask('hubChanges')
   if(!active())return
   if(result.revision!==data.revision)data=await ask('hubProjectList')
   if(!active())return
   if(result.revision!==data.revision)throw Error('项目状态有变，请刷新后核对。')
   inbox=result
   const helix=document.documentElement.hasAttribute('data-helix')
   show(body+(helix?HelixDesk.queuePanel():'')+'<div id="cmInbox">'+center.render(result,data)+'</div>')
   if(helix)HelixDesk.mountQueue(dialog,leave)
 }
 function related(p){
   const editable=!['已完成','已归档'].includes(p.status)
   const cards=p.items.map(item=>{
     const row=item.source,key=item.id
     if(item.evidenceKind)return '<article>'+bar(row?row.title+' · '+key.slice(-6):'依据不可用',html(item.progress))+
       hint(row?[row.state,'v'+row.version.rev,row.cutoff&&'证据截至 '+row.cutoff,row.receipt,
         row.makerRev!=null&&'制作版本 '+row.makerRev,row.mediaRev&&'媒体版本 '+row.mediaRev,
         ...Object.entries(row.channels||{}).map(([k,v])=>k+' · '+v),'跟踪至 '+item.until].filter(Boolean).join(' · '):
         '请回原处核对版本、归档状态与查看权限。')+
       actions(row?button('locate','回到'+evidenceTypes[item.evidenceKind],key):'',
         editable?button('evidence','重新核对',key):'',row?button('revoke','撤销查看',key):'',button('detach','解除关联',key))+'</article>'
     const state=row?[row.state,'v'+row.version.rev,item.shared>1?'共享于 '+item.shared+' 个项目':'',
       '跟踪至 '+item.until,row.reading?[row.reading.label,row.reading.part,'版本 '+row.reading.rev,row.reading.state].join(' · '):''].filter(Boolean).join(' · '):'关联不可用，请重新核对。'
     const timing=[item.role,'需要'+item.requiredState,item.estimateMin?item.estimateMin+' 分钟':'估时未知',
       item.reviewAt&&'复查 '+item.reviewAt,item.deadlineAt&&'截止 '+item.deadlineAt.replace('T',' ')].filter(Boolean)
     const available=row&&!item.recheck&&row.transferState!=='待接收'
     const relay=available&&p.status==='进行中'
     return '<article>'+bar(numbered(item),html(item.progress))+hint(state)+hint(timing.join(' · '))+
       (available?actions(row.kind==='handoff'?button('task','办理接收方任务',key):'',
         ['media','video'].includes(row.scene)?button('maker','前往制作',key):'',
         relay&&item.progress!=='等待'?button('deliver','发起移交',key):'',
         relay?button('next','关联下一站',key):''):'')+
       (row?.retained?hint('本人已核对，沿用可追溯的旧转述。'):'')+
       actions(row?button('locate',row.kind==='task'?'回到任务':'去协作箱',key):'',
         row?.reading?.state==='来源在库'||(row?.reading?.traceable&&row.transferState!=='待接收')?button('reading','回查研读来源',key):'',
         button('link',row?'调整与复核':'重新授权',key),row?button('revoke','撤销查看',key):'',button('detach','解除关联',key))+'</article>'
   })
   const byId=new Map(p.items.map(item=>[item.id,item]))
   const edges=p.edges.map(e=>'<article>'+bar(e.kind+' · '+(e.satisfied?'已满足':'未满足'),
     editable?button('removeEdge','移除关系',e.id):'')+hint(numbered(byId.get(e.fromItem))+'（'+e.requiredState+'） → '+
     numbered(byId.get(e.toItem))+' · '+e.id.slice(-6))+'</article>')
   return '<section class="cmRelated">'+bar('任务与专业依据',editable?button('evidence','核对专业依据')+button('link','关联任务','',true):'')+
     (cards.join('')||hint('选择一个场景里的任务或一条协作。原记录继续由场景管理。'))+
     (cards.length?bar('依赖与参考',editable&&p.items.filter(i=>i.source).length>=2?button('edge','添加关系'):'')+edges.join(''):'')+
     (['film','career','inspiration','radar'].includes(p.ownerScene)?
       actions(button('note','前往主责场景便笺',p.ownerScene))+hint('便笺只提供跳转，不作为项目证据。'):'')+'</section>'
 }
 function linkForm(item={}){
   choices=[]
   const scenes=sceneOptions()
   form(item.id?'重新核对原任务与查看范围':'关联原任务',
     '<div class="cmPair">'+select('taskScene','任务所在场景',scenes,item.source?.scene||project(focus).ownerScene)+
       select('origin','记录类型',[['','独立任务'],...scenes.map(([k,n])=>[k,'协作 · 来自'+n])],item.source?.origin)+'</div>'+
     button('fetchItems','查看可选记录')+'<div id="cmItems"></div>'+
     '<div class="cmPair">'+select('role','项目角色',options(['工作','依据','约束']),item.role)+
     select('requiredState','所需状态',options(required),item.requiredState)+
     field('minutes','估时（分钟，可留空）',item.estimateMin??'','number')+
     field('reviewAt','单独约定的复查日',item.reviewAt,'date')+
     field('deadlineAt','硬截止（可选）',item.deadlineAt?.slice(0,16),'datetime-local')+
     field('tz','UTC 偏移',item.deadlineAt?.slice(-6)||offset())+
     field('until','本机跟踪授权截止日',item.until||data.today,'date')+'</div>'+
     hint('独立任务显示标题、版本和进度，协作仅跟踪状态。超过授权日期需重新选择。'),'预览关联')
 }
 function evidenceForm(item={}){
   choices=[]
   form('选择专业依据',select('evidenceKind','来源',Object.entries(evidenceTypes),item.evidenceKind)+
     '<div id="sourceFilter"></div>'+button('fetchEvidence','查看依据版本')+
     '<div id="evidenceRows"></div>'+field('until','本机跟踪授权截止日',item.until||data.today,'date')+
     hint('知识材料须核对当前正文。投研只显示研究状态和证据时间。母稿与快速视频须先关联任务。请在原处试听或审片后勾选。样片、成片、回执和发布分别跟踪。'),'预览依据')
   evidenceFilter()
 }
 function evidenceFilter(){
   const kind=value('evidenceKind'),scene=linkedScenes[kind]
   const pool=project(focus).items.filter(i=>!i.evidenceKind&&i.source?.scene===scene)
   find('#sourceFilter').innerHTML=kind==='research'?field('selector','证券代码，例如 600519.SH'):
     scene?select('anchor','已授权原任务',[['','请选择'],...pool.map(i=>[i.id,numbered(i)])]):''
 }
 function edgeForm(){
   const records=project(focus).items.filter(i=>i.source).sort((a,b)=>Number(!a.evidenceKind)-Number(!b.evidenceKind)).map(i=>[i.id,numbered(i)])
   form('添加关系',select('fromItem','前置任务',records)+select('toItem','后续任务',records,records[1][0])+
     '<div class="cmPair">'+select('kind','关系类型',options(['硬依赖','参考','约束']))+
     select('requiredState','前置所需状态',options(required),project(focus).items.some(i=>i.evidenceKind&&i.source)?'可用':'已验收')+'</div>'+
     hint('硬依赖会向后传递阻塞。约束限制当前步骤。参考只显示提示。'))
 }
 function linkChange(){
   const row=choices[input('choice')?.value]
   if(!row)throw Error('请手选一条记录。')
   return {action:editing?'renew':'link',projectId:focus,id:editing,scene:row.scene,origin:row.origin||'',taskId:row.id,rev:row.version.rev,
     role:value('role'),requiredState:value('requiredState'),estimateMin:value('minutes')?Number(value('minutes')):null,
     reviewAt:value('reviewAt'),deadlineAt:value('deadlineAt')?value('deadlineAt')+value('tz'):'',until:value('until')}
 }
 function change(){
   const id=editing
   if(input('nextScene')){
     const row=choices[input('child')?.value]
     if(!row)throw Error('请选择已发送的协作。')
     return {action:'relay',projectId:focus,fromItem:id,to:value('nextScene'),taskId:row.id,rev:row.version.rev,
       estimateMin:value('minutes')?Number(value('minutes')):null,until:value('until')}
   }
   if(input('evidenceKind')){
     const row=choices[input('proof')?.value]
     if(!row||!input('checked')?.checked)throw Error('请在原处核对并勾选这一版记录。')
     return {action:'evidence',projectId:focus,id,kind:row.kind,key:row.id,stamp:row.stamp,checked:true,until:value('until')}
   }
   if(input('taskScene'))return linkChange()
   if(input('fromItem'))return {action:'edge',projectId:focus,fromItem:value('fromItem'),toItem:value('toItem'),
     kind:value('kind'),requiredState:value('requiredState')}
   if(tab==='time'){
     if(!value('minutes')||!value('reservedMin'))throw Error('请填写可用和预留分钟数。')
     return {action:'time',localDate:value('localDate'),tz:value('tz'),minutes:Number(value('minutes')),reservedMin:Number(value('reservedMin')),
       careerLimitMin:value('careerLimitMin')===''?null:Number(value('careerLimitMin'))}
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
   const result=await ask(change.action==='decision'?'hubDecision':'hubEditPreview',{revision:data.revision,change})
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
   if(e.target.name==='nextScene'){choices=[];find('#nextItems').replaceChildren()}
   if(e.target.name==='evidenceKind')evidenceFilter()
   if(['evidenceKind','selector','anchor'].includes(e.target.name)){choices=[];find('#evidenceRows').replaceChildren()}
   if(e.target.name==='proof')input('checked').checked=false
   if(['taskScene','origin'].includes(e.target.name)){choices=[];find('#cmItems').replaceChildren()}
   if(e.target.name==='scene'){choices=[];find('#cmSources').replaceChildren()}
 }
 function nextForm(id,to=''){
   editing=id;choices=[]
   const item=project(focus).items.find(i=>i.id===id)
   form('关联已发送的下一站',hint(numbered(item))+
     select('nextScene','接收场景',sceneOptions().filter(([k])=>k!==item.source.scene),to)+
     button('fetchNext','查找已发协作')+'<div id="nextItems"></div>'+
     field('minutes','估时（分钟，可留空）','','number')+field('until','本机跟踪授权截止日',item.until,'date')+
     hint('只列出此任务发出的有效移交。确认后增加硬依赖，前置需验收，下一站需回执。不重复发出。'),'预览接力')
 }
 async function nextItems(){
   const r=await ask('hubRelayChoices',{revision:data.revision,id:editing,to:value('nextScene')})
   if(!active())return
   choices=r.choices
   find('#nextItems').innerHTML=choices.length?select('child','选择接力',[['','请选择'],...choices.map((r,i)=>
     [i,describe(r)+' · '+r.id.slice(-6)+' · v'+r.version.rev])]):hint('没有尚未关联的有效协作，请先查看协作箱。')
 }
 async function openReview(id){
   if(!active()||!leaveWorkspace()||busy||backingUp)return
   dirty=false;dialog.close()
   try{await Review.locate({kind:'note',id})}catch(e){toast(e.message)}
 }
 async function relayRoute(id,route){
   if(!leaveWorkspace()||busy||backingUp)return
   await sync()
   if(!active())return
   const grant={revision:data.revision,id}
   const target=await ask('hubRelayResolve',{...grant,route})
   if(!active())return
   const task=getTask(target.id)
   if(!task||task.rev!==target.rev||task.scene!==target.scene)throw Error('任务已变化，请刷新后核对。')
   if(route==='deliver'){
     return deliver(task,{active,grant:{scope,...grant},until:target.until,sent:async to=>{
       if(!active())return
       toast('协作已发出，请核对下一站。')
       try{
         await refresh()
         if(!active())return
         nextForm(id,to)
         await nextItems()
       }catch(e){error(Error('协作已发出，请刷新后用「关联下一站」核对。'))}
     }})
   }
   if(route==='task')return Hub.openRecord(dialog,target)
   dialog.close()
   await doAction('workspace',target.scene)
   if(practice===zone&&scene===target.scene)return Maker.locate({...target,action:target.scene==='media'?'manuscript':'work'})
 }
 async function handle(cmd,id,label){
   if(cmd.startsWith('decision-')){
     const choice=cmd.slice(9)
     return preview({action:'decision',event:id,choice,minutes:choice==='later'?Number(value('wait'+id)):0,
       reason:choice==='keep'?value('why'+id):''})
   }
   if(cmd.startsWith('plan-'))return daily.handle(cmd)
   if(tab==='plan'&&['tab','refresh'].includes(cmd))await daily.cancel()
   switch(cmd){
   case 'open':return open()
   case 'refresh':if(leave())await refresh();return
   case 'tab':tab=id;return overview()
   case 'back':return overview()
   case 'cancel':if(leave())focus?detail(project(focus)):overview();return
   case 'detail':{
     const latest=await ask('hubProjectList')
     if(!active())return
     data=latest
     return project(id)?detail(project(id)):overview()
   }
   case 'inspect':{
     const e=inbox.events.find(e=>e.id===id)
     const latest=await ask('hubProjectList')
     if(!active())return
     if(latest.revision!==inbox.revision){data=latest;await overview();throw Error('项目状态有变，请重新选择。')}
     data=latest;detail(project(e.project))
     const article=find('.cmRelated [data-id="'+e.item+'"]')?.closest('article')
     if(article){article.classList.add('ciFocus');article.scrollIntoView({block:'center'})}
     return
   }
   case 'replan':{
     const report=await ask('hubChanges')
     if(!active())return
     const s=report.suggestion
     if(!s||report.revision!==inbox.revision||s.asOf!==inbox.suggestion.asOf){
       await refresh();throw Error('时间或依据已变化，请核对最新建议。')
     }
     tab='plan';await overview()
     if(!active()||!find('#dpCurrent'))return
     root.querySelectorAll('[name=fallback]').forEach(el=>el.checked=false)
     input('planMinutes').value=s.minutes??''
     return daily.handle('plan-preview')
   }
   case 'growth':
     if(!busy&&!backingUp&&leaveWorkspace()){dialog.close();await doAction('global','grow')}
     return
   case 'note':
     dialog.close()
     await doAction('workspace',id)
     if(practice===zone&&scene===id&&view==='home')await Board.locateNote()
     return
   case 'next':return nextForm(id)
   case 'fetchNext':return nextItems()
   case 'deliver':case 'task':case 'maker':return relayRoute(id,cmd)
   case 'reflection':{
     show(bar('个人复盘')+hint('仅写入个人复盘的「Agent 项目汇总」。不复制专业材料、协作摘要或回执。每次验收对应一篇，已有笔记会直接打开。')+
       '<div class="cmForm">'+field('actual','实际用时（分钟）','','number')+field('reflection','结果、问题与下一步（可留空）','','area',2000)+
       project(id).items.map(i=>'<label class="cmCheck"><input name="fact" type="checkbox" value="'+html(i.id)+'">附上达标状态 · '+html(numbered(i))+'</label>').join('')+
       '<label class="cmCheck"><input name="include" type="checkbox">附上我填写的验收条件</label></div>'+
       actions(button('cancel','取消'),button('reflectPreview','预览或打开复盘',id,true)))
     return
   }
   case 'reflectPreview':{
     const r=await ask('hubReviewPreview',{revision:data.revision,id,minutes:value('actual')?Number(value('actual')):null,
       summary:value('reflection'),includeCriteria:input('include').checked,
       facts:[...root.querySelectorAll('[name=fact]:checked')].map(el=>el.value)})
     if(!active())return
     if(r.existing)return openReview(r.id)
     pending=r
     find('#cmWork').hidden=true
     const box=find('#cmPreview')
     box.hidden=false
     box.innerHTML=bar(r.title)+'<p class="cmText">'+html(r.body)+'</p>'+
       actions(button('return','返回修改'),button('reflectSave','确认写入个人复盘','',true))
     return
   }
   case 'reflectSave':{
     const r=await ask('reviewSave',{scene:'review',confirmation:pending.confirmation})
     return openReview(r.id)
   }
   case 'evidence':editing=id;return evidenceForm(project(focus).items.find(i=>i.id===id))
   case 'fetchEvidence':{
     const kind=value('evidenceKind')
     const r=await ask('hubEvidenceChoices',{kind,selector:linkedScenes[kind]?value('anchor'):kind==='research'?value('selector').toUpperCase():''})
     if(!active())return
     choices=r.choices
     find('#evidenceRows').innerHTML=choices.length?select('proof','选定版本',[['','请选择'],...choices.map((r,i)=>
       [i,[r.title,r.state,'v'+r.version.rev,r.cutoff,r.id.slice(-6)].filter(Boolean).join(' · ')])])+
       '<label class="cmCheck"><input name="checked" type="checkbox">我已在原处核对这一版记录，按当前状态关联</label>':hint('没有可核对的依据。')
     return
   }
   case 'reading':case 'locate':{
     await sync()
     if(!active())return
     const target=await ask(cmd==='reading'?'hubReadingResolve':'hubItemResolve',{revision:data.revision,id})
     if(!active())return
     if(target.action==='dispatch'||Object.hasOwn(evidenceTypes,target.action)){
       if(!leave()||!leaveWorkspace()||busy||backingUp)return
       dialog.close()
       if(target.action==='knowledge')return Review.locate({kind:'knowledge',id:target.id})
       await doAction('workspace',target.scene)
       if(practice!==zone||scene!==target.scene)return
       if(target.action==='dispatch')return BookDesk.locateDispatch(target.id,target.rev)
       if(target.action!=='research')return Maker.locate(target)
       toast('请在 AI 投研的研究记录中选择尾号 '+target.id.slice(-6)+'，未自动选择证券。')
       return
     }
     Hub.openRecord(dialog,target)
     return
   }
   case 'link':editing=id;return linkForm(project(focus).items.find(i=>i.id===id))
   case 'edge':return edgeForm()
   case 'removeEdge':case 'revoke':case 'detach':
     return preview({action:cmd==='detach'?'unlink':cmd,projectId:focus,id})
   case 'fetchItems':{
     if(value('taskScene')===value('origin'))throw Error('请选择不同的发送与接收场景。')
     const result=await ask('hubItemChoices',{scene:value('taskScene'),origin:value('origin')})
     if(!active())return
     choices=result.choices
     find('#cmItems').innerHTML=choices.length?select('choice','选择原记录',[['','请选择'],
       ...choices.map((row,i)=>[i,describe(row)+' · '+row.state+' · v'+row.version.rev+' · '+row.id.slice(-6)])]):hint('没有可关联的记录。')
     return
   }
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
   case 'criterion':return preview({action:'criterion',id:focus,index:Number(id),confirmed:label!=='撤销'})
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
   wave++;waiting=true;root.inert=true
   try{await handle(b.dataset.cmd,b.dataset.id,b.textContent)}
   catch(err){error(err)}
   finally{root.inert=false;waiting=false}
 }
 root.innerHTML=hint(linked?'此处只管理语音版本机库，不使用已连接工作台的资料。':'正在核对本机资料…')+
   button('open',linked?'打开语音版本机库':'重新打开')+'<div role="alert" class="cmAlert"></div>'
 if(!linked)find('button').click()
}
function inspect(root,dialog){
 const zone=practice
 const active=()=>root.isConnected&&dialog.open&&practice===zone&&S.hubAccess==='readonly'
 const prompt=()=>hint('本机库 · 只读。选择一个项目查看当前状态。不会连接其他工作台或更新提醒。')
 root.innerHTML=prompt()+button('list','选择本机项目')
 let revision=''
 root.onclick=async e=>{
   const b=e.target.closest('button')
   if(!active()||!b||root.inert)return
   root.inert=true
   try{
     if(b.dataset.cmd==='list'){
       const page=await api('hubProjectIndex',{},zone)
       if(!active())return
       revision=page.revision
       root.innerHTML=prompt()+(page.choices.map((p,i)=>actions(button('inspect',(i+1)+' · '+p.title,p.id))).join('')||hint('本区还没有项目。'))
     }else{
       const p=await api('hubProjectInspect',{revision,id:b.dataset.id},zone)
       if(!active())return
       root.innerHTML=prompt()+bar(p.title,button('list','返回选择'))+
         hint(p.status+(p.needsReview?' · 交付需复核':''))+
         (p.items.map((i,n)=>'<article>'+bar((n+1)+' · '+(i.scene?sc(i.scene)+' '+i.title:'关联不可用'))+
           hint(i.role+' · 需要'+i.required+' · '+i.progress)+'</article>').join('')||hint('暂无关联。'))
     }
   }catch(err){if(active())root.innerHTML=hint(err.message)+button('list','重新选择')}
   finally{root.inert=false}
 }
}
return {mount,inspect}
})()
