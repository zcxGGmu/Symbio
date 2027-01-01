'use strict'
// Uses the local project window. No access to voice transcripts or remote libraries.
function DailyPlan({root,ask,active,find,input,value,field,button,bar,actions,hint,select,sceneOptions,refresh}){
 const reasons={
   DEADLINE_RISK:'交付有风险',UNVERIFIED:'排期未核实',PREFERRED:'本次优先',UNBLOCKS_REQUIRED:'能解除后续阻塞',
   REVIEW_DUE:'已到复查日',SHARED:'跨项目只算一次',ESTIMATE_OVERRIDE:'临时估时',ALTERNATIVE:'较优先的工作放不下，改排此项',
   LATE_SLOT:'预计晚于截止时间',TASK_STATE:'按复查和任务状态',RECHECK:'来源有变，请重新核对',RECEIPT:'请先回执',
   INACTIVE:'已验收或搁置',REVIEW_TRANSFER:'请先决定是否接收',CONSTRAINT:'约束未满足',BLOCKED:'前置工作尚未排入',
   NO_ESTIMATE:'请补充估时',NO_BUDGET:'请填写今天剩余的可用分钟，或登记本地时区预算',SHORTFALL:'连续时间不足',
   NO_WORK:'请先关联任务',UNAVAILABLE:'关联不可用，请核对授权',EXPIRING:'查看授权今天到期',VERIFY_PROJECT:'等待本人验收',
   GOAL_REVIEW:'目标来源需要复核',CAREER_LIMIT:'工作相关上限已生效',WINDOW_LIMIT:'剩余时段不足',CAPACITY:'截止前容量不足',OVERDUE:'已过截止时间',NO_MARGIN:'没有机动时间'
 }
 const hhmm=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
 const when=r=>hhmm(r.start)+'–'+hhmm(r.end)
 const pick=(name,key,label,on=false)=>`<label class="dpPick"><input type="checkbox" name="${name}" value="${html(key)}" ${on?'checked':''}>${html(label)}</label>`
 const selected=name=>Array.from(root.querySelectorAll('[name="'+name+'"]:checked'),x=>x.value)
 const expand=(label,body,open=false)=>'<details'+(open?' open':'')+'><summary>'+html(label)+'</summary>'+body+'</details>'
 let page,names,preview,previous,current,labels={},scenes=[],basis,cursor=0,serial=0
 let discarding=Promise.resolve()
 const title=id=>names.get(id)||labels[id]||'关联工作'
 const why=r=>r.reasonCodes.map(k=>k==='GOAL_RANK'?(r.rank?'目标顺位 '+r.rank:'按目标顺序'):reasons[k]||k).join(' · ')
 const prerequisites=r=>r.requires?.length?'前置完成后再做 · '+r.requires.map(title).join('、'):''
 function row(r){
   return '<article>'+bar(title(r.item),'<b>'+html(r.start==null?'暂缓':when(r))+'</b>')+
     hint([sc(r.scene),r.minutes==null?'估时未知':r.minutes+' 分钟',why(r),r.shortfall&&'还差 '+r.shortfall+' 分钟'].filter(Boolean).join(' · '))+
     ([prerequisites(r),r.deadlineAt&&'截止 '+r.deadlineAt.replace('T',' '),r.reviewAt&&'复查 '+r.reviewAt].filter(Boolean).map(hint).join(''))+'</article>'
 }
 function saved(p,history=false){
   if(!p)return hint('今天还没有确认过计划。')
   return '<section class="dpSaved">'+bar((history?'历史':'已确认')+' · 第 '+p.version+' 版',html(p.asOf.slice(11,16)+' · 可用 '+p.minutes+' 分钟'))+
     (!history&&p.timeReview?hint('时间已变化，原安排可能已开始。请核对剩余时间后再试算。'):'')+
     (p.changed?hint('依据已变化，请重新试算。这份安排仅供对照。'):'')+
     (p.hidden?hint('部分步骤已隐藏。请核对项目授权、来源版本或重新选择独立任务场景。'):'')+
     p.slots.map(row).join('')+(p.alternatives.length?expand('当时暂缓的工作',p.alternatives.map(row).join('')):'')+'</section>'
 }
 let selection
 async function open(data,draft){
   const linked=draft?.projectId
   if(linked){draft=null;scenes=[]}
   selection=draft
   if(draft)scenes=[...new Set(draft.items.map(t=>t.scene))]
   serial++;page=data;preview=previous=null;names=new Map()
   for(const p of data.projects){
     names.set(p.id,p.title)
     for(const i of p.items)names.set(i.id,i.source?.title||(i.source?sc(i.source.scene)+'协作 · '+i.id.slice(-6):p.title+' · 关联不可用'))
   }
   const response=await ask('hubPlanCurrent',{snapshot:page.revision,scenes})
   if(!active())return
   current=response.current;labels=response.labels;basis=response.basis
   const budget=page.availability.find(a=>a.localDate===page.today)
   const pool=page.projects.filter(p=>p.status==='待验收'||p.status==='进行中'&&page.goals.some(g=>g.id===p.goalId&&g.status==='进行中'))
   find('#dayPlan').innerHTML=bar('今日计划',button('plan-history','计划历史'))+
     '<div id="dpHistory" hidden></div><div id="dpCurrent">'+saved(current)+'</div>'+bar('安排今天',html(page.today))+
     hint(budget?'登记 '+budget.minutes+' 分钟，预留 '+budget.reservedMin+' 分钟（UTC'+budget.tz+'）。'+
       (budget.careerLimitMin==null?'':'工作相关上限 '+budget.careerLimitMin+' 分钟。')+'留空沿用同一时区的净预算。':'还没有今天的预算，请填写剩余分钟。')+
     '<div class="cmForm"><div class="cmPair">'+field('planMinutes','本次剩余分钟','', 'number')+
     select('prefer','同等时限下优先',[['','按目标顺序'],...sceneOptions()])+'</div>'+
     expand('参与规划的项目（'+pool.length+'）与独立任务',
       (draft?hint('最早开始 '+draft.origin+'，已过去的时段不会重新排入。'):'')+
       (linked?hint(pool.some(p=>p.id===linked)?'已预选长期协作关联的项目，核对后再试算。':'关联项目当前不可排期，请核对项目状态。'):'')+
       (pool.map(p=>pick('planProject',p.id,p.title,linked?p.id===linked:!draft)).join('')||hint('暂无参与规划的项目。'))+
       (draft?hint('仅限简报勾选的独立任务。可在下方修改估时，项目需另行勾选。')+
         draft.items.map(t=>hint((labels[t.id]||'不在独立任务范围，请从项目规划')+' · '+t.minutes+' 分钟')).join(''):
         hint('仅本次纳入勾选场景的未关联任务，不含协作。')+
         '<div class="dpChoices">'+sceneOptions().map(([k,v])=>pick('fallback',k,v,scenes.includes(k))).join('')+'</div>'),!!draft||!!linked||!pool.length)+
     expand('锁定时段与临时估时','<div class="cmPair">'+field('lockStart','锁定开始','','time')+field('lockEnd','锁定结束','','time')+'</div>'+
       '<div class="dpEstimates">'+hint('先试算一次，即可逐项调整本次估时。')+'</div>')+
     '</div>'+actions(button('plan-short','只剩 30 分钟'),button('plan-read','今天优先阅读'),button('plan-preview','试算安排','',true))+
     '<div id="dpResult" aria-live="polite"></div>'
   if(draft){
     input('planMinutes').value=draft.minutes
     input('prefer').value=draft.prefer
     input('lockStart').value=draft.start
     input('lockEnd').value=draft.end
     find('.dpEstimates').innerHTML=draft.items.map(t=>field('est'+t.id,html(title(t.id))+' · 分钟',t.minutes,'number')).join('')
     if(draft.day!==page.today||draft.items.some(t=>!labels[t.id]))return invalidate('任务已关联项目、日期或范围已变化。请返回简报重选，或刷新后用项目规划。')
     return handle('plan-preview')
   }
 }
 function clearHistory(){
   cursor=0
   const panel=find('#dpHistory')
   if(panel){panel.hidden=true;panel.replaceChildren()}
 }
 function invalidate(message){
   serial++;preview=previous=null;labels={}
   if(find('#dayPlan .cmForm')){
     clearHistory()
     find('#dpCurrent').innerHTML=hint(message+' 已保留填写内容，旧方案不可确认。')+actions(button('refresh','刷新后核对','',true))
     find('#dpResult').replaceChildren()
     // A foreground recheck must not replace focused time or estimate controls.
     for(const label of root.querySelectorAll('.dpEstimates label')){
       if(label.firstChild?.nodeType===Node.TEXT_NODE)label.firstChild.textContent='原估时（需重新核对）'
     }
     return
   }
   find('#dayPlan').innerHTML=hint(message)+actions(button('refresh','刷新后核对','',true))
 }
 async function recheck(){
   if(!active()||document.hidden||root.inert||!find('#dpCurrent'))return
   const check=++serial
   const valid=()=>active()&&serial===check&&!root.inert&&find('#dpCurrent')
   try{
     const r=await ask('hubPlanCurrent',{snapshot:page.revision,scenes})
     if(!valid())return
     if(basis&&r.basis!==basis)return invalidate('任务或授权已变化。')
     current=r.current;labels=r.labels;basis=r.basis
     find('#dpCurrent').innerHTML=saved(current)
     if(preview&&r.asOf!==preview.asOf){
       preview=null
       find('#dpResult').innerHTML=hint('时间已变化，请重新试算。')
     }
   }catch(err){if(valid())invalidate(err.message)}
 }
 async function history(more){
   const panel=find('#dpHistory')
   if(!more&&!panel.hidden)return clearHistory()
   let r
   try{r=await ask('hubPlanHistory',{snapshot:page.revision,scenes,cursor:more?cursor:0})}
   catch(e){if(active())invalidate(e.message);return}
   if(!active())return
   labels=r.labels;cursor=r.next
   panel.hidden=false
   if(!more)panel.innerHTML=bar('只读历史',button('plan-history','收起历史'))
   panel.querySelector('.cmActions')?.remove()
   panel.insertAdjacentHTML('beforeend',r.history.map(p=>
     expand(p.asOf.replace('T',' ')+' · 第 '+p.version+' 版',saved(p,true))).join('')||hint('暂无已确认的计划。'))
   if(cursor!=null)panel.insertAdjacentHTML('beforeend',actions(button('plan-more','更早的记录')))
 }
 function changed(target){
   serial++
   if(preview?.confirmation)discarding=ask('hubPlanCancel').catch(()=>{})
   preview=null
   if(['planProject','fallback'].includes(target.name)){
     find('.dpEstimates').replaceChildren()
     previous=null
     if(target.name==='fallback'){
       scenes=selected('fallback')
       labels={};basis=null;clearHistory()
       find('#dpCurrent').replaceChildren()
     }
   }
   find('#dpResult').innerHTML=hint('条件已更改，请重新试算。')
 }
 function intent(){
   if(Array.from(root.querySelectorAll('#dayPlan input')).some(el=>!el.validity.valid))throw Error('请核对输入的时刻和整分钟数。')
   const constraints=[]
   if(selection)for(const t of selection.items)constraints.push({kind:'pick',item:t.id,rev:t.rev})
   if(selection?.origin&&selection.origin!=='00:00')constraints.push({kind:'lock',start:'00:00',end:selection.origin})
   if(value('prefer'))constraints.push({kind:'prefer',scene:value('prefer')})
   if(value('lockStart')||value('lockEnd'))constraints.push({kind:'lock',start:value('lockStart'),end:value('lockEnd')})
   for(const el of root.querySelectorAll('.dpEstimates input')){
     if(el.value)constraints.push({kind:'estimate',item:el.name.slice(3),minutes:Number(el.value)})
   }
   return {snapshot:page.revision,scenes:selection?scenes:selected('fallback'),projects:selected('planProject'),
     minutes:value('planMinutes')===''?null:Number(value('planMinutes')),constraints}
 }
 function compare(prior,slots,p){
   if(!prior)return ''
   const next=new Map(slots.map(r=>[r.item,r])),before=new Map(prior.slots.map(r=>[r.item,r]))
   const changes=[]
   for(const old of prior.slots){
     const r=next.get(old.item),later=p.deferred.find(x=>x.item===old.item)
     if(!r)changes.push('移出 '+title(old.item)+' · 腾出 '+old.minutes+' 分钟 · '+(later?why(later):'本次范围或进度已变化'))
     else if(when(old)!==when(r))changes.push('调整 '+title(r.item)+' · '+when(old)+' → '+when(r)+' · '+why(r))
   }
   for(const r of slots)if(!before.has(r.item))changes.push('加入 '+title(r.item)+' · 占用 '+r.minutes+' 分钟 · '+why(r))
   return '<div class="dpDiff">'+bar(prior.version?'对比第 '+prior.version+' 版':'对比上次试算')+
     (changes.length?changes.map(hint).join(''):hint('可见的工作与时段保持不变。'))+'</div>'
 }
 function result(p){
   const slots=p.ready.concat(p.conditional).sort((a,b)=>a.start-b.start)
   const changes=compare(p.current||previous,slots,p)
   previous={slots}
   const issues=p.conflicts.map(c=>hint([reasons[c.kind],c.deadlineAt?.replace('T',' '),
     c.items?.map(title).join('、'),c.demand!=null&&'需 '+c.demand+' 分钟，可用 '+c.available+' 分钟',
     c.shortfall&&'还差 '+c.shortfall+' 分钟'].filter(Boolean).join(' · ')))
   const decisions=p.decisions.map(d=>hint([d.item||d.project?title(d.item||d.project):'',reasons[d.kind]].filter(Boolean).join(' · ')))
   const more=p.ready.slice(3)
   return bar('试算 · 尚未保存',html(p.asOf.slice(11,16)+' 起'))+
     hint('可用 '+p.minutes+' 分钟 · 已排 '+(p.minutes-p.unallocatedMinutes)+' 分钟 · 剩余 '+p.unallocatedMinutes+' 分钟')+
     (p.partial?hint('范围不完整，未读取的工作没有计入。'):'')+changes+
     (issues.length?'<div class="dpRisk">'+bar('时间冲突与风险')+issues.join('')+'</div>':'')+
     bar('现在可做')+(p.ready.slice(0,3).map(row).join('')||hint('暂无可以排入的工作。'))+
     (more.length?expand('另有 '+more.length+' 项可做',more.map(row).join('')):'')+
     (p.conditional.length?bar('有前置条件 · 已预留时间')+p.conditional.map(row).join(''):'')+
     (decisions.length?bar('等我决定')+decisions.join(''):'')+
     (p.deferred.length?bar('暂不安排')+p.deferred.map(row).join(''):'')+
     hint('可在「锁定时段与临时估时」中调整。确认只保存计划，原任务、授权和每日预算不变。')+
     (p.confirmation?hint('仅本次试算有效。进入下一分钟或切换时区后请重新试算。'):'')+
     actions(button('plan-cancel',current?'保留原安排':'放弃试算'),p.confirmation?button('plan-confirm','确认保存计划','',true):'')
 }
 async function cancel(){
   serial++
   await discarding
   await ask('hubPlanCancel')
   preview=previous=null
 }
 async function handle(cmd){
   serial++
   await discarding
   if(cmd==='plan-history'||cmd==='plan-more')return history(cmd==='plan-more')
   if(cmd==='plan-cancel'){
     await cancel()
     if(active())return open(page)
     return
   }
   if(cmd==='plan-confirm'){
     if(!preview?.confirmation)throw Error('请先重新试算。')
     const {requestId,confirmation,planVersion}=preview
     const submitted=preview,zone=practice
     try{
       await ask('hubPlanCommit',{requestId,confirmation,expectedPlanVersion:planVersion})
     }catch(e){
       if(!active())return
       if(/时刻|确认已失效/.test(e.message)){
         preview=null
         find('#dpResult').innerHTML=hint(e.message)+actions(button('plan-preview','重新试算','',true))
       }else if(/变化|失效|版本/.test(e.message))invalidate(e.message)
       else find('#dpResult').innerHTML=hint('保存结果待核对。'+e.message+' 可重试同一请求，或刷新查看已确认版本。')+
         actions(button('refresh','刷新核对'),button('plan-confirm','重试同一请求','',true))
       return
     }
     if(document.documentElement.hasAttribute('data-helix'))FireflyBrief.confirmed(zone,submitted)
     preview=null
     if(active())return refresh()
     return
   }
   if(cmd==='plan-short')input('planMinutes').value=30
   if(cmd==='plan-read')input('prefer').value='read'
   const args=intent()
   preview=null
   find('#dpResult').replaceChildren()
   let p
   try{p=await ask('hubPlanPreview',args)}
   catch(e){
     if(active()&&/依据已变化|范围已失效/.test(e.message))return invalidate(e.message)
     throw e
   }
   if(!active())return
   clearHistory()
   preview=p;labels=p.labels;scenes=args.scenes;current=p.current;basis=p.basis
   find('#dpCurrent').innerHTML=saved(current)
   const rows=p.ready.concat(p.conditional,p.deferred)
   find('.dpEstimates').innerHTML=hint('留空沿用原估时，单位为分钟。')+'<div class="cmPair">'+
     rows.map(r=>field('est'+r.item,html(title(r.item))+' · '+(r.minutes??'未知'),
       args.constraints.find(c=>c.kind==='estimate'&&c.item===r.item)?.minutes??'','number')).join('')+'</div>'
   find('#dpResult').innerHTML=result(p)
   find('#dpResult').scrollIntoView({block:'start'})
 }
 return {open,handle,changed,cancel,recheck}
}
