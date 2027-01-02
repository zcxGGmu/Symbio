'use strict'
// Long-running projects use the same review surface and permissions as one-off teams.
function FireflyRoute({btn,main,tools,hint,lines,checks,selected,sources,outputs,scope,mark}){
 const states={draft:'未到期',ready:'可以推进',scheduled:'已安排',working:'自主推进中',model:'待选模型',
   paused:'待继续',review:'待你决策',accepted:'已完成',cancelled:'已取消',failed:'需处理',running:'执行中'}
 const pad=i=>String(i).padStart(2,'0')
 function after(date,days){
   const day=new Date(date+'T00:00:00Z')
   day.setUTCDate(day.getUTCDate()+days)
   return day.toISOString().slice(0,10)
 }
 function stage(s,i){
   return `<section class="fr-step"><div class="ft-line"><b>里程碑 ${pad(i+1)}</b>
     ${btn('removeStage','移除',String(i))}</div>
     <label>本轮工作<input data-fr="title" maxlength="140" value="${html(s.title)}" placeholder="这一轮要解决什么问题"></label>
     <label>最早推进日<input data-fr="date" type="date" value="${html(s.date)}"></label>
     <label>交付件<select data-fr="output">${Object.entries(outputs).map(([k,v])=>
       `<option value="${k}" ${s.output===k?'selected':''}>${v}</option>`).join('')}</select></label>
     <label>验收条件<input data-fr="criteria" value="${html(s.criteria)}" maxlength="240" placeholder="做到什么程度可以进入下一轮"></label>
     <label class="ft-choice"><input data-fr="model" type="checkbox" ${s.model?'checked':''}>交付前等我选择模型</label>
     </section>`
 }
 function builder(s={}){
   const stages=s.stages||[
     {title:'整理已有材料与待验证的问题',criteria:'注明资料来源和证据缺口',date:S.today,output:'report'},
     {title:'根据研究结论制定行动方案',criteria:'说明下一步和验收方式',date:after(S.today,7),output:'actions'}]
   const scenes=Object.fromEntries(Object.keys(S.scenes).map(k=>[k,sc(k)]))
   return `<header>${mark}<small>流萤　/　长期推进</small><h2>这个项目要走到哪一步？</h2>
     <p>每轮交付后，由你决定下一步。</p></header>
     <label class="ft-field">长期目标<input id="frGoal" maxlength="240" value="${html(s.goal)}" placeholder="写下最终希望得到的成果"></label>
     <div class="ft-line"><h3>里程碑　·　可修改以下建议</h3>${btn('addStage','＋ 添加一轮')}</div>
     <div id="frStages">${stages.map(stage).join('')}</div>
     <h3>各轮共用的本机资料范围</h3>
     <div class="ft-tools">${checks(sources,'ftSource',s.sources)}</div>
     <div class="ft-tools" id="ftScopes" ${s.sources?.includes('tasks')?'':'hidden'}>${checks(scenes,'ftScene',s.scenes)}</div>
     ${hint('不勾选时只用本次输入。每类最多四条，分别取知识短摘录、个人想法、独立任务标题与状态。')}
     ${FireflyTools.checks(s)}
     <label class="ft-field">检索关键词<input id="frKeyword" maxlength="80" value="${html(s.keyword)}" placeholder="检索资料时至少两个字"></label>
     <label class="ft-field">项目要求<textarea rows="2" id="frNotes" maxlength="800">${html(s.notes)}</textarea></label>
     ${tools(main('routePlan','预览推进计划　→'),hint('不会读取所选资料或开始执行。'))}`
 }
 function readStages(){
   return [...$('frStages').children].map(el=>Object.fromEntries([...el.querySelectorAll('[data-fr]')].map(input=>
     [input.dataset.fr,input.type==='checkbox'?input.checked:input.value])))
 }
 function modify(action,key){
   const rows=readStages()
   if(action==='removeStage'){
     if(rows.length===2)throw Error('长期协作至少需要两个里程碑。')
     rows.splice(Number(key),1)
   }else{
     if(rows.length>=12)throw Error('每个项目最多十二轮。')
     rows.push({date:after(rows.at(-1).date||S.today,7),output:'actions'})
   }
   $('frStages').innerHTML=rows.map(stage).join('')
   if(action==='addStage')$('frStages').lastElementChild.querySelector('input').focus()
 }
 function read(){
   return {goal:$('frGoal').value,keyword:$('frKeyword').value,notes:$('frNotes').value,
     sources:selected('ftSource'),scenes:selected('ftScene'),stages:readStages(),extracts:FireflyTools.read()}
 }
 function preview(s){
   return `<small>长期推进　/　${s.stages.length} 个里程碑</small><h2>${html(s.goal)}</h2>${hint(scope(s))}
     <div class="fr-preview">${s.stages.map((row,i)=>`<section><small>${pad(i+1)}　${row.date}</small>
       <b>${html(row.title)}</b><p>${html(row.criteria)}</p>${hint(outputs[row.output]+' · '+(row.model?'等待模型授权':'本机整理'))}</section>`).join('')}</div>
     ${s.notes?lines(s.notes):''}
     <div class="ft-note">创建后再决定何时开始。每轮将按所选范围重新检索，并带入上一轮由你填写的结论。进入下一轮前需要本人验收。</div>
     ${tools(btn('routeEdit','返回修改'),main('routeCreate','确认创建长期协作'))}`
 }
 function summary(t){
   return '长期　'+(t.index+1)+' / '+t.total+'　'+states[t.state]
 }
 function inbox(list){
   const all=list.filter(r=>r.route)
   const pending=r=>['review','model','failed','paused','ready'].includes(r.route.state)&&r.route.date<=r.route.today
   const closed=r=>['accepted','cancelled'].includes(r.phase)
   const group=(label,rows)=>!rows.length?'':`<h3>${label}　·　${rows.length}</h3>
     ${rows.map(({id,route:t})=>btn('open',`<span><b>${html(t.goal)}</b>${hint(t.date+'　/　第 '+(t.index+1)+' 轮，共 '+t.total+' 轮')}</span>
       <span>${states[t.state]}　↗</span>`,id,'fr-inbox-row')).join('')}`
   return `<header>${mark}<small>流萤　/　项目进度</small><h2>长期项目</h2>
     <p>有 ${all.filter(pending).length} 个项目等你处理。</p></header>
     ${group('待你决定',all.filter(pending))}
     ${group('其他进行中的项目',all.filter(r=>!pending(r)&&!closed(r)))}
     ${group('已结束',all.filter(closed))}
     ${tools(main('routeNew','＋ 新建长期项目'),btn('inbox','刷新进度'))}`
 }
 function banner(r){
   const {index,spec,past}=r.route,t=r.timeline,row=spec.stages[index]
   return `<section class="fr-path"><div class="ft-line"><small>长期协作　/　第 ${index+1} 轮，共 ${t.total} 轮</small>
     <strong>${states[t.state]}</strong></div><h2>${html(spec.goal)}</h2>
     <div class="fr-road">${spec.stages.map((s,i)=>{
       const done=past[i],status=done?'done':i===index?'now':'later'
       return `<section data-round="${status}"><small>${done?'✓':pad(i+1)}　${s.date}</small>
         <b>${html(s.title)}</b>${done?btn('history','回看交付 ↗',String(i)):hint(outputs[s.output]+(s.model?' · 模型待授权':''))}</section>`
     }).join('')}</div>
     <p><b>验收条件</b>　${html(row.criteria)}</p>
     ${index?hint('上轮结论　'+past[index-1].note):''}
     ${r.route.revision?hint('本轮调整　'+r.route.revision):''}
     ${hint(scope(spec))}
     ${t.active?hint('可以关闭协作台。本机服务退出后需手动继续。'):''}
     ${r.phase==='running'?'':projectButtons(r)}
     </section>`
 }
 function projectButtons(r){
   const canRead=['full','readonly'].includes(S.hubAccess)
   const canEdit=!['cancelled','accepted'].includes(r.phase)
   if(r.route.project)return tools(canRead?btn('routeInspect','核对项目进度 ↗'):'',
     canEdit?btn('routeUnlink','解除关联'):'')
   return canRead&&canEdit?tools(btn('routeLink','关联中枢项目'),hint('可选，仅在你查看时读取进度。')):''
 }
 function projects(data){
   return `<div class="ft-note">只会保存项目编号。进度摘要不进入模型、交付件或导出文件。
     ${data.choices.length?`<select aria-label="关联中枢项目" id="frProject">${data.choices.map(p=>
       `<option value="${html(p.id)}">${html(p.title)}</option>`).join('')}</select>`:hint('当前没有可关联的中枢项目。')}
     ${tools(btn('dismiss','返回'),data.choices.length?main('routeBind','确认关联'):'')}</div>`
 }
 function inspect(p){
   const rows=p.items.map(i=>[i.progress,i.title||'当前不可查看',i.required].join('　·　'))
   return `<article><b>${html(p.title)}</b>${hint(p.status+(p.needsReview?' · 需复核':''))}
     ${lines(rows.join('\n')||'还没有关联工作项。')}
     ${tools(btn('dismiss','返回'),S.hubAccess==='full'&&['进行中','待验收'].includes(p.status)?
       main('routeSchedule','带到每日规划'):'')}</article>`
 }
 function actions(r,owner){
   const t=r.timeline,buttons=[]
   if(t.active||r.phase==='running')buttons.push(btn('pause','暂停推进'))
   if(r.stale&&!t.active)buttons.push(main('restart','重新核对来源'))
   else if(!r.stale&&r.phase==='review')buttons.push(main('approve','记录结论并验收'))
   else if(!t.active&&!r.stale){
     if(['paused','draft','ready'].includes(t.state))buttons.push(main('drive',t.date>t.today?'授权到期推进':'自主推进本轮'))
     if(!owner&&t.date<=t.today&&['draft','paused','running'].includes(r.phase))
       buttons.push(btn('start',t.state==='model'?'处理模型选择':'在当前窗口执行'))
   }
   if(!['running'].includes(r.phase)){
     buttons.push(btn('revise','调整并重做'))
     if(!r.stale&&['draft','paused'].includes(r.phase))buttons.push(btn('defer','改期'))
   }
   buttons.push(btn('cancel','终止项目','','ft-danger'))
   if(!owner)buttons.push(btn('refresh','刷新'))
   return tools(...buttons)
 }
 function decision(run,action){
   const t=run.timeline,stage=run.route.spec.stages[t.index]
   const content={
     drive:'仅授权推进第 '+(t.index+1)+' 轮。最早在 '+t.date+' 开始。关闭协作台后，本机服务仍可检索以上资料并整理成果。模型发送和最终验收会停下等你确认。退出应用后需手动继续。',
     approve:'请核对「'+stage.criteria+'」。通过后本轮锁定。'+(t.index+1<t.total?'结论会带入下一轮，下一轮需要另行启动。':'这是最后一轮，通过后项目完成。'),
     defer:'调整最早推进日。早于新日期的后续里程碑会一并顺延到当天。已完成步骤会保留。',
     revise:'填写新的方向或补充要求。将重新准备当前轮次，保留之前通过的里程碑。'
   }
   const issues=action==='approve'?run.steps.verify.issues||[]:[]
   return `<div class="ft-note">${html(content[action])}
     ${issues.length?'<p class="ft-error">'+html(issues.join('　'))+'</p>':''}
     ${action==='drive'?hint(scope(run.route.spec)):action==='defer'?
       `<input type="date" id="frDate" aria-label="最早推进日期" min="${t.today}" value="${t.date>t.today?t.date:t.today}">`:
       `<label class="ft-field">${action==='approve'?'本轮结论':'本轮调整'}<textarea id="frNote" rows="3" maxlength="360"></textarea></label>`}
     ${action==='revise'&&run.route.spec.extracts?'<label class="ft-choice"><input id="frDrop" type="checkbox">本轮及后续移除所有工具摘录</label>':''}
     ${tools(btn('dismiss','返回'),main('routeConfirm',({drive:'授权本轮',approve:'确认验收',defer:'确认改期',revise:'确认调整'})[action],action))}</div>`
 }
 function history(r,old,index){
   const info=r.route.past[index]
   return `<article><div class="ft-line"><b>第 ${index+1} 轮　/　已验收</b>${btn('dismiss','返回当前进度')}</div>
     ${hint(info.at.slice(0,10)+'　·　v'+info.rev)}
     <h3>本人结论</h3>${lines(info.note)}
     <h3>当时的交付件</h3>${old.stale?hint('资料已变化，隐藏旧成果。'):lines(old.steps.merge.text)}</article>`
 }
 return {builder,modify,read,preview,summary,banner,actions,decision,history,projects,inspect,inbox}
}
