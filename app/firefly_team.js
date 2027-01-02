'use strict'
// Requests are driven by this open desktop. A network interruption never authorizes another model turn.
const FireflyTeam=(()=>{
 const phases={draft:'待执行',running:'进行中',paused:'已暂停',review:'待验收',accepted:'已验收',failed:'需要处理',cancelled:'已取消'}
 const sources={knowledge:'知识资料',reading:'读书想法',tasks:'场景任务'}
 const outputs={report:'研究简报',video:'视频选题',actions:'行动清单'}
 const labels={waiting:'等待前置',running:'执行中',done:'已完成',failed:'未完成'}
 const btn=(action,label,key='',cls='')=>`<button type="button" data-ft="${action}" data-value="${html(key)}" class="${cls}">${label}</button>`
 const main=(action,label,key='')=>btn(action,label,key,'ft-primary')
 const tools=(...controls)=>'<div class="ft-tools">'+controls.join('')+'</div>'
 const hint=text=>'<small>'+html(text)+'</small>'
 const lines=text=>'<pre>'+html(text)+'</pre>'
 const mark=`<svg viewBox="0 0 300 120" aria-hidden="true" fill="none" stroke="currentColor">
   <g opacity=".65"><path d="M20 60H70C90 60 100 22 130 22H224L270 60 224 98H130C100 98 90 60 70 60H270"/>
   <path stroke-dasharray="3 4" d="M130 22L183 60 130 98M224 22L183 60 224 98"/></g>
   ${[[20,60],[70,60],[130,22],[130,98],[183,60],[224,22],[224,98],[270,60]].map(([x,y],i)=>
     `<g transform="translate(${x} ${y})" color="${i===4?'var(--lh-warm)':'inherit'}">
      <circle r="${i===4?23:10}" fill="var(--lh-field)"/><circle r="${i===4?11:4}" fill="currentColor"/>
      <circle opacity=".25" r="${i===4?30:15}"/></g>`).join('')}</svg>`
 const checks=(dict,name,on=[])=>Object.entries(dict).map(([k,v])=>`<label class="ft-choice">
   <input type="checkbox" name="${name}" value="${html(k)}" ${on.includes(k)?'checked':''}>${html(v)}</label>`).join('')
 const selected=name=>[...$('ftDesk').querySelectorAll('input[name="'+name+'"]:checked')].map(el=>el.value)
 const title=(run,key)=>run.roles.find(r=>r.key===key)?.label||''
 function builder(spec={}){
   const scenes=Object.fromEntries(Object.keys(S.scenes).map(k=>[k,sc(k)]))
   return `<header>${mark}<small>流萤　/　多 Agent 协作</small><h2>这次想一起完成什么？</h2>
     <p>写下目标，先看分工，再决定由谁执行。</p></header>
     <label class="ft-field">协作目标<textarea id="ftGoal" maxlength="600" rows="3" placeholder="例如，研究海岸生态变化，整理一份简报，并准备视频选题">${html(spec.goal)}</textarea></label>
     <div class="ft-split"><div><h3>交付成果</h3><div class="ft-tools">${checks(outputs,'ftOutput',spec.outputs)}</div>
     ${hint('不勾选时，根据目标推荐。')}</div>
     <label class="ft-field">检索关键词<input id="ftKeyword" maxlength="80" value="${html(spec.keyword)}" placeholder="仅检索本机资料时必填"></label></div>
     <h3>允许本次使用的本机资料</h3>
     <div class="ft-tools">${checks(sources,'ftSource',spec.sources)}</div>
     <div class="ft-tools" id="ftScopes" ${spec.sources?.includes('tasks')?'':'hidden'}>${checks(scenes,'ftScene',spec.scenes)}</div>
     ${hint('每类最多取四条匹配记录。知识资料使用短摘录，书籍只取个人想法，独立任务只看标题、状态和步骤。')}
     ${FireflyTools.checks(spec)}
     <label class="ft-field">补充要求<textarea id="ftNotes" maxlength="2000" rows="2" placeholder="可填写受众、限制、希望核实的问题或已有材料">${html(spec.notes)}</textarea></label>
     ${tools(main('plan','预览分工　→'),hint('预览不会读取所选资料或调用模型。'))}`
 }
 function graph(run,focus){
   const groups=[['并行准备',['brief',...run.spec.sources]],['分析',['analysis']],['交付',run.spec.outputs],
     ['核验',['verify']],['汇总',['merge']]]
   return `<div class="ft-graph">${groups.map(([label,keys],i)=>`<section><small>0${i+1}　${label}</small>${keys.map(k=>{
     const s=run.steps?.[k],ai=run.spec.models?.includes(k)
     const status=s?(s.ready&&run.phase==='running'?(ai?'待授权':'就绪'):labels[s.status]):(ai?'模型协助':'本机')
     return `<button type="button" data-ft="node" data-value="${k}" data-state="${s?.status||''}" aria-pressed="${focus===k}">
       <b>${title(run,k)}</b><small>${status}</small></button>`
   }).join('')}</section>`).join('')}</div>`
 }
 function scope(spec){
   return [spec.keyword&&'检索「'+spec.keyword+'」',spec.sources.map(k=>k==='extracts'?'工具摘录 × '+spec.extracts.length:sources[k]).join(' · ')||'仅本次输入',
     spec.scenes.map(sc).join('、')].filter(Boolean).join('　/　')
 }
 function proposal(plan,focus){
   const spec=plan.spec
   const modelRoles=Object.fromEntries(['analysis',...spec.outputs].map(k=>[k,title(plan,k)]))
   return `<small>分工预览　/　${plan.roles.length} 个步骤</small><h2>${html(spec.goal)}</h2>${hint(scope(spec))}
     ${graph(plan,focus)}
     <div class="ft-note"><b>${title(plan,focus)}</b>　${plan.roles.find(r=>r.key===focus).duty}</div>
     <h3>交付要求</h3>${lines(plan.parts.map((p,i)=>(i+1)+'. '+p).join('\n')+(spec.notes?'\n'+spec.notes:''))}
     <h3>可选的模型协助</h3><div class="ft-tools">${checks(modelRoles,'ftModel',spec.models)}</div>
     ${hint('默认按本机规则整理。勾选的步骤会停下等待你选择模型、核对正文并逐次确认。')}
     ${tools(btn('edit','返回修改'),main('create','确认分工与范围'))}`
 }
 function actions(r,owner){
   const phase=r.phase,buttons=[]
   if(r.route&&!['accepted','cancelled'].includes(phase))return route.actions(r,owner)
   if(phase==='accepted'&&!r.stale){
     buttons.push(main('export','导出 Markdown'))
     if(r.spec.outputs.includes('video'))buttons.push(btn('draft','起草视频任务','video'))
     if(r.spec.outputs.some(k=>k!=='video'))buttons.push(btn('draft',
       r.spec.outputs.includes('report')?'起草研究任务':'起草复盘任务','review'))
   }
   if(['accepted','cancelled'].includes(phase))buttons.push(btn('copy','用此目标新建协作'))
   if(phase==='accepted')buttons.push(btn('routeFrom','以此规划长期项目'))
   if(!['accepted','cancelled'].includes(phase)){
     if(phase==='running')buttons.push(btn('pause','暂停'))
     if(r.stale)buttons.push(main('restart','重新核对来源'))
     else if(['paused','draft'].includes(phase)||phase==='running'&&!owner)
       buttons.push(main('start',phase==='draft'?'开始协作':'继续执行'))
     if(phase!=='running')buttons.push(btn('edit','修改方向与补充'))
     if(!r.stale&&phase==='review')buttons.unshift(main('accept','核对并验收'))
     buttons.push(btn('cancel','取消协作','','ft-danger'))
   }
   return tools(...buttons,owner&&Object.values(r.steps).some(s=>s.status==='running')?'':btn('refresh','刷新'))+
     (phase==='accepted'&&!r.stale?hint('任务草稿只带入本次目标和协作编号，检查后可自行保存。'):'')
 }
 function stepDetail(r,focus){
   const s=r.steps[focus],role=r.roles.find(v=>v.key===focus)
   const refs=FireflySources(r)
   const cards=r.spec.sources.includes(focus)?s.cards||[]:refs
   const canRedo=!r.stale&&(!r.route||r.timeline.date<=r.timeline.today)&&
     (r.phase==='failed'?s.status==='failed':['review','paused'].includes(r.phase)&&s.status==='done')
   return `<article><div class="ft-line"><b>${role.label}</b>${hint([s.model||'本机',s.attempts?'第 '+s.attempts+' 次执行':''].filter(Boolean).join(' · '))}</div>
     ${hint(role.duty+(role.needs.length?'　/　前置步骤　'+role.needs.map(k=>title(r,k)).join('、'):'　/　可独立执行'))}
     ${s.error?'<p class="ft-error">'+html(s.error)+'</p>':''}
     ${s.text&&!r.stale?lines(s.text):''}
     ${!r.stale&&cards.length?`<div class="ft-tools">${cards.map(c=>btn('source',html(c.marker+' '+c.title.slice(0,26))+' ↗',c.marker)).join('')}</div>`:''}
     ${canRedo?tools(btn('retry',s.status==='failed'?'重试此步骤':'重做此步骤及后续',focus)):''}</article>`
 }
 function FireflySources(r){return r.spec.sources.flatMap(k=>r.steps[k].cards||[])}
 function progressPanel(r,focus,owner){
   const done=Object.values(r.steps).filter(s=>s.status==='done').length
   const waiting=Object.values(r.steps).some(s=>s.status==='running')?[]:
     Object.keys(r.steps).filter(k=>r.steps[k].ready&&r.spec.models?.includes(k))
   return `<div class="ft-line"><small>${phases[r.phase]}　/　${done} / ${r.roles.length} 项完成　·　${r.practice?'练习区':'本机工作台'}</small>
     <progress max="${r.roles.length}" value="${done}"></progress></div>
     ${r.route?route.banner(r):'<h2>'+html(r.spec.goal)+'</h2>'+hint(scope(r.spec))}
     ${actions(r,owner)}
     ${r.stale?'<p class="ft-error">来源已变化或不可用，已隐藏旧成果。请重新核对。</p>':''}
     ${graph(r,focus)}
     ${owner&&waiting.length&&!r.stale?`<div class="ft-note">${title(r,waiting[0])} 等待你决定
       ${tools(main('models','选择模型并预览',waiting[0]),btn('localStep','本次用本机规则',waiting[0]))}</div>`:''}
     <section id="ftApproval"></section>
     ${stepDetail(r,focus)}
     <details><summary>执行记录　·　${r.log.length}</summary>
       ${r.log.slice().reverse().map(e=>`<div class="ft-log">${hint(e.at.slice(5,19).replace('T',' '))}${html(title(r,e.key))}　${html(e.event)}</div>`).join('')}
     </details>`
 }
 const route=FireflyRoute({btn,main,tools,hint,lines,checks,selected,sources,outputs,scope,mark})
 function mount(root,goal='',keyword='',entry=''){
   const zone=practice,dialog=$('hmodal'),source=()=>!practice&&window.VoiceA?.sourceId()||'',linked=source()
   const active=()=>root.isConnected&&dialog.open&&view==='home'&&!scene&&zone===practice&&linked===source()
   let list=[],run=null,plan=null,focus='brief',owner=false,generation=0,gate=false,approval=null,mode='new'
   let timer,releaseTools
   function observe(){
     clearTimeout(timer)
     const current=run
     if(!current?.timeline?.active||mode!=='run'||!active())return
     timer=setTimeout(async()=>{
       if(!active()||mode!=='run'||current!==run)return
       if(gate||approval||document.hidden){observe();return}
       try{
         const next=await fresh(current)
         if(current!==run||!active()||mode!=='run')return
         if(gate||approval||next.rev===current.rev&&next.timeline.active){observe();return}
         select(next)
       }catch(e){error(e)}
     },current.timeline.state==='scheduled'?15000:750)
   }
   function pause(r){
     if(r?.phase==='running')return api('teamPause',{id:r.id,wave:r.wave},zone)
   }
   function detach(){
     releaseTools?.()
     clearTimeout(timer)
     generation++
     if(owner)pause(run)?.catch(()=>{})
     owner=false;approval=null
   }
   dialog.addEventListener('close',detach,{once:true})
   const error=e=>{
     if(active()&&$('ftError'))$('ftError').textContent=e.message||'操作未完成，请刷新后重试。'
   }
   async function call(op,args={}){
     const response=await api(op,args,zone)
     if(!active())throw Error('协作页面或资料区已切换。')
     return response
   }
   function shell(){
     root.innerHTML=`<aside>${main('new','＋ 新建协作')}${btn('routeNew','＋ 长期项目')}${btn('inbox','项目进度与决策')}${btn('tools','工具中心')}<h3>最近协作</h3><div id="ftList"></div></aside>
       <div class="ft-body"><div role="status" id="ftError"></div><section id="ftWork"></section></div>`
   }
   function sidebar(){
     $('ftList').innerHTML=list.map(item=>btn('open',`<b>${html(item.route?.goal||item.title)}</b>${hint(item.route?route.summary(item.route):phases[item.phase]+'　'+item.done+' / '+item.count)}`,
       item.id,run?.id===item.id?'ft-active':'')).join('')||hint('确认分工后，协作会保存在这里。')
     for(const b of $('ftList').querySelectorAll('button'))b.title=b.querySelector('b').textContent
   }
   function select(r,prefer){
     if(run?.id!==r.id||!r.steps[focus])focus='brief'
     run=r;plan=null;mode='run';approval=null
     const item={id:r.id,title:r.spec.goal,phase:r.phase,count:r.roles.length,done:Object.values(r.steps).filter(s=>s.status==='done').length}
     item.route=r.timeline
     list=[item,...list.filter(i=>i.id!==r.id)]
     focus=prefer||Object.keys(r.steps).find(k=>r.steps[k].status==='failed')||
       (r.steps.merge.status==='done'?'merge':Object.keys(r.steps).find(k=>r.steps[k].ready))||focus
     render();observe()
   }
   function render(){
     sidebar()
     $('ftWork').innerHTML=mode==='plan'?proposal(plan,focus):progressPanel(run,focus,owner)
   }
   function editPlan(spec){
     mode='edit';approval=null;plan=null
     sidebar();$('ftWork').innerHTML=builder(spec)
     $('ftGoal').focus()
   }
   function editRoute(spec){
     mode='route';run=null;approval=null;plan=null
     sidebar();$('ftWork').innerHTML=route.builder(spec)
     $('frGoal').focus()
   }
   function inbox(){
     mode='inbox';run=null;approval=null;plan=null
     sidebar();$('ftWork').innerHTML=route.inbox(list)
     root.querySelector('.ft-body').scrollTop=0
   }
   function openTools(start){
     const goal=$('ftGoal')?.value||$('frGoal')?.value||''
     const keyword=$('ftKeyword')?.value||$('frKeyword')?.value||''
     mode='tools';run=null;approval=null;plan=null
     sidebar();$('ftWork').innerHTML='<div id="fxTools"></div>'
     releaseTools=FireflyTools.mount($('fxTools'),{zone,active,call,mark,start,attach(extracts,long){
       releaseTools();releaseTools=null
       if(long)editRoute({goal:goal.slice(0,240),keyword,extracts})
       else editPlan({goal,keyword,extracts})
     }})
   }
   async function init(){
     shell()
     const data=await call('teamList')
     list=data.runs
     if(entry==='inbox')inbox()
     else if(entry==='tools')openTools()
     else if(entry==='route')editRoute({goal,keyword})
     else if(entry)select(await call('teamOpen',{id:entry}))
     else editPlan({goal,keyword})
     if(data.unreadable)error(Error('部分历史计划无法读取，未覆盖原记录。'))
   }
   async function fresh(r){return call('teamOpen',{id:r.id})}
   async function advance(first,override){
     const id=++generation
     owner=true
     const live=()=>active()&&owner&&id===generation
     let r=first
     try{
       while(live()){
         if(r.phase!=='running'||r.stale){owner=false;select(r);return}
         const queue=Object.keys(r.steps).filter(k=>r.steps[k].ready&&!r.spec.models?.includes(k))
         if(override)queue.splice(0,queue.length,override.key)
         if(!queue.length){select(r);return}
         const working=JSON.parse(JSON.stringify(r))
         for(const key of queue)Object.assign(working.steps[key],{status:'running',ready:false})
         select(working,queue[0])
         const results=await Promise.allSettled(queue.map(key=>call('teamStep',{id:r.id,wave:r.wave,key,...override})))
         if(!live())return
         const fail=results.find(v=>v.status==='rejected')
         const next=await fresh(r)
         if(!live())return
         if(next.wave!==r.wave||next.phase!=='running'||fail){
           owner=false;select(next)
           if(fail&&next.phase==='running')error(fail.reason)
           return
         }
         override=null;r=next
       }
     }catch(e){if(live()){owner=false;render();error(e)}}
   }
   async function control(command,data={}){
     const r=run
     generation++;owner=false;approval=null
     let next
     if(command==='pause'){
       await pause(r);next=await fresh(r)
       select(next)
       if(next.phase==='running')throw Error('另一窗口已更新协作，本次暂停未生效。')
       return
     }else{
       const latest=command==='cancel'?await fresh(r):r
       if(latest.wave!==r.wave)throw Error('协作已经更新，请刷新。')
       next=await call('teamControl',{id:r.id,rev:latest.rev,command,...data})
     }
     if(next.phase==='running')advance(next)
     else select(next)
   }
   function review(action,key){
     const notes={cancel:'取消后保留已完成步骤和执行记录，不能继续本次协作。',
       export:'文件会保留交付件中的摘录、来源编号与执行记录。导出到当前资料区后，原资料变化不会自动撤回文件。',
       restart:'重新读取当前授权范围并重做所有步骤，之前的模型授权不会复用。',
       retry:'将重新执行「'+title(run,key)+'」和依赖它的步骤，其他已完成结果会保留。',
       accept:'请核对全部交付件和来源。验收后本次协作将锁定，原任务、记忆和项目状态不会改变。'}
     if(action==='accept'){focus='merge';render()}
     $('ftApproval').innerHTML=`<div class="ft-note">${html(notes[action])}
       ${tools(btn('dismiss','返回'),main('confirm','确认'+({export:'导出',accept:'验收',cancel:'取消协作',retry:'重做',restart:'重新执行'})[action],action))}</div>`
     approval={action,key};$('ftApproval').scrollIntoView({block:'nearest'})
   }
   async function models(key){
     const r=run
     const {groups}=await call('teamModels')
     if(run!==r||!owner)return
     const options=groups.flatMap(g=>g.models.map(m=>({model:m.id,effort:m.effort,backend:g.id,revision:g.revision})))
     approval={key,options}
     $('ftApproval').innerHTML=`<div class="ft-note">${title(run,key)} · 本轮使用的模型
       <select id="ftModel" aria-label="本轮模型">${options.map((o,i)=>`<option value="${i}">${html(o.backend+' · '+o.model+' · '+o.effort)}</option>`).join('')}</select>
       ${tools(btn('dismiss','返回'),options.length?main('preview','预览实际发送内容'):hint('没有可用的模型，可用本机规则继续。'))}</div>`
   }
   async function preview(){
     const {options,key}=approval,settings=options[Number($('ftModel').value)]
     const p=await call('teamPreview',{id:run.id,rev:run.rev,key,...settings})
     approval={key,...settings,ticket:p.ticket}
     const info=p.runtime
     $('ftApproval').innerHTML=`<div class="ft-note"><b>${title(run,key)} · 发送前核对</b>
       ${hint([settings.backend,info.model||settings.model,info.host,info.provider].filter(Boolean).join(' · '))}
       ${p.ticket?lines(p.instructions+'\n\n'+p.prompt):hint(info.error||'模型不可用')}
       ${tools(btn('dismiss','不发送'),p.ticket?main('send','确认仅发送这一步'):'')}</div>`
   }
   async function sourceLink(marker){
     const r=await fresh(run)
     const card=FireflySources(r).find(c=>c.marker===marker)
     if(r.stale||r.rev!==run.rev||!card)throw Error('来源或进度有变化，请刷新。')
     if(r.phase==='running')await control('pause')
     if(!active())return
     const ref=card.ref
     if(['web','file'].includes(card.kind)){
       const x=await call('toolSource',{ref:{id:ref.id,rev:ref.rev}})
       $('ftApproval').innerHTML='<div class="ft-note">'+FireflyTools.extract(x)+tools(btn('dismiss','返回成果'))+'</div>'
       $('ftApproval').scrollIntoView({block:'nearest'})
       return
     }
     if(card.kind==='tasks'){
       const s=await call('state')
       if(!s.tasks.some(t=>t.id===ref.id&&t.rev===ref.rev&&!t.blocked))throw Error('任务已更新，请刷新。')
       S=s;applySceneOrder()
     }
     dialog.close()
     if(card.kind==='reading')return doAction('findBook',JSON.stringify(ref))
     await doAction(card.kind==='knowledge'?'findKnowledge':'open',ref.id)
   }
   async function act(action,key){
     if(action==='unlock')return init()
     $('ftError').textContent=''
     if(['open','new','routeNew','routeFrom','inbox','tools'].includes(action)){
       if(owner)await control('pause')
       releaseTools?.();releaseTools=null
       generation++;approval=null
       if(action==='tools')return openTools(key)
       if(action==='inbox'){list=(await call('teamList')).runs;return inbox()}
       if(action==='routeFrom')return editRoute({goal:(run.route?.spec.goal||run.spec.goal).slice(0,240),keyword:run.spec.keyword})
       if(action==='routeNew')return editRoute({goal:$('ftGoal')?.value.slice(0,240)||'',keyword:$('ftKeyword')?.value||''})
       if(action==='new'){run=null;return editPlan({})}
       const r=await call('teamOpen',{id:key})
       select(r);return
     }
     if(['addStage','removeStage'].includes(action))return route.modify(action,key)
     if(action==='routePlan'){
       plan=await call('teamRoutePlan',{spec:route.read()})
       $('ftWork').innerHTML=route.preview(plan.spec)
       root.querySelector('.ft-body').scrollTop=0
       return
     }
     if(action==='routeEdit')return editRoute(plan.spec)
     if(action==='routeCreate'){
       select(await call('teamRouteCreate',{...plan,confirmed:true}))
       root.querySelector('.ft-body').scrollTop=0
       return
     }
     if(['routeLink','routeUnlink','routeInspect'].includes(action)){
       const args={id:run.id,rev:run.rev}
       const host=$('ftApproval')
       if(action==='routeLink'){
         const data=await call('hubProjectIndex')
         approval={action,revision:data.revision}
         host.innerHTML=route.projects(data)
       }else if(action==='routeUnlink'){
         approval={action}
         host.innerHTML=tools(btn('dismiss','返回'),main('routeBind','确认解除关联'))
       }else{
         host.innerHTML=route.inspect(await call('teamRouteInspect',args))
         approval={action}
       }
       host.scrollIntoView({block:'nearest'})
       return
     }
     if(action==='routeBind'&&['routeLink','routeUnlink'].includes(approval?.action)){
       const project=approval.action==='routeUnlink'?'':$('frProject').value
       select(await call('teamRouteLink',{id:run.id,rev:run.rev,revision:approval.revision,project,confirmed:true}))
       return
     }
     if(action==='routeSchedule'&&approval?.action==='routeInspect'){
       await call('teamRouteInspect',{id:run.id,rev:run.rev})
       const projectId=run.route.project
       dialog.addEventListener('close',()=>{
         if(zone===practice&&source()===linked&&view==='home'&&!scene)Home.openProjects('plan',{projectId})
       },{once:true})
       dialog.close();return
     }
     if(['drive','approve','revise','defer','history'].includes(action)){
       approval={action}
       const host=$('ftApproval')
       host.innerHTML=action==='history'?route.history(run,await call('teamRouteHistory',
         {id:run.id,rev:run.rev,index:Number(key)}),Number(key)):route.decision(run,action)
       host.scrollIntoView({block:'nearest'})
       $('frNote')?.focus()
       return
     }
     if(action==='routeConfirm'&&approval?.action===key){
       const args={id:run.id,rev:run.rev,confirmed:true}
       const next=key==='drive'?await call('teamRouteRun',args):await call('teamRouteDecision',
         {...args,choice:key,note:$('frNote')?.value||'',date:$('frDate')?.value,dropExtracts:$('frDrop')?.checked===true})
       select(next)
       root.querySelector('.ft-body').scrollTop=0
       return
     }
     if(action==='edit')return editPlan(plan?.spec||run.spec)
     if(action==='copy'){
       const {goal,notes,keyword,outputs}=run.spec
       run=null
       return editPlan({goal,notes,keyword,outputs})
     }
     if(action==='draft'){
       const r=await fresh(run)
       if(r.stale||r.rev!==run.rev||r.phase!=='accepted')throw Error('来源或进度有变化，请刷新。')
       const study=key==='review'&&r.spec.outputs.includes('report')
       const label=key==='video'?'视频选题':study?'研究':'行动复盘'
       dialog.close()
       edit({scene:key,scope:study?'knowledge':'',title:(label+' · '+r.spec.goal).slice(0,110),
         next:r.spec.goal,source:'流萤协作 '+r.id+' v'+r.rev})
       dirty=true
       return
     }
     if(action==='plan'){
       const spec={goal:$('ftGoal').value,keyword:$('ftKeyword').value,notes:$('ftNotes').value,
         sources:selected('ftSource'),scenes:selected('ftScene'),extracts:FireflyTools.read()}
       const picks=selected('ftOutput')
       if(picks.length)spec.outputs=picks
       plan=await call('teamPlan',{spec})
       mode='plan';focus='brief';render();return
     }
     if(action==='node'){
       if(mode==='plan')plan.spec.models=selected('ftModel')
       approval=null;focus=key;render();return
     }
     if(action==='create'){
       const p=await call('teamPlan',{spec:{...plan.spec,models:selected('ftModel')}})
       const args=run?{id:run.id,rev:run.rev}:{}
       select(await call(run?'teamRevise':'teamCreate',{...args,spec:p.spec,signature:p.signature,confirmed:true}))
       return
     }
     if(action==='refresh'){
       const next=await fresh(run)
       if(next.wave!==run.wave||next.phase!=='running'){generation++;owner=false}
       select(next);return
     }
     if(action==='start'||action==='pause')return control(action)
     if(['accept','retry','cancel','restart','export'].includes(action))return review(action,key)
     if(action==='dismiss'){approval=null;render();return}
     if(action==='confirm'&&approval?.action==='export'&&key==='export'){
       const {path}=await call('teamExport',{id:run.id,rev:run.rev,confirmed:true})
       approval=null
       $('ftApproval').innerHTML='<div class="ft-note">已导出到本机'+lines(path)+tools(btn('tools','在访达中查看','finder'))+'</div>'
       return
     }
     if(action==='confirm'&&approval?.action===key)return control(key,{confirmed:true,key:approval.key})
     if(action==='models')return models(key)
     if(action==='preview')return preview()
     if(action==='send'&&approval?.ticket){advance(run,{...approval,confirmed:true});return}
     if(action==='localStep'){advance(run,{key,local:true});return}
     if(action==='source')return sourceLink(key)
   }
   root.onchange=e=>{
     if(e.target.name==='ftSource')$('ftScopes').hidden=!selected('ftSource').includes('tasks')
   }
   root.onclick=async e=>{
     const b=e.target.closest('[data-ft]')
     if(!b||gate||!active())return
     gate=true
     try{await act(b.dataset.ft,b.dataset.value)}
     catch(err){error(err)}
     finally{gate=false}
   }
   if(linked)root.innerHTML=`<div class="ft-body">当前连接其他工作台。只允许在语音版本机库建立协作。${main('unlock','打开语音版本机库')}</div>`
   else init().catch(error)
 }
 return {mount}
})()
