'use strict'
// A local, read-only snapshot. Source links are checked again before navigation.
const FireflyBrief=(()=>{
 const tabs={today:'今日概览',focus:'今日重点',changes:'近期变化',links:'关联发现',plan:'时间安排',evening:'晚间回顾',alerts:'建议与提醒'}
 const storeKey=(what,zone)=>'symbio.firefly.brief.v1.'+(zone?'practice.':'local.')+what
 function read(what,zone){
   try{return JSON.parse(localStorage.getItem(storeKey(what,zone)))||{}}catch{return {}}
 }
 function write(what,zone,data){
   localStorage.setItem(storeKey(what,zone),JSON.stringify(data))
 }
 const localSource=()=>!practice&&window.VoiceA?.sourceId()||''
 const dayOf=t=>t.at?.slice(0,10)||''
 const byDue=(a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||b.at.localeCompare(a.at)
 function shift(day,n){
   const d=new Date(day+'T12:00:00Z')
   d.setUTCDate(d.getUTCDate()+n)
   return d.toISOString().slice(0,10)
 }
 const types={risk:'风险提醒',route:'项目决策',opportunity:'机会发现',judgment:'判断复查',goal:'目标提醒',pattern:'工作改进'}
 async function decisions(zone,p){
   if(p.off.includes('route'))return []
   try{return (await api('teamRouteAlerts',{excluded:p.excluded},zone)).rows}
   catch{return []}
 }
 function preferences(zone){
   return {mode:'balanced',from:'22:00',to:'08:00',cap:2,hours:24,off:[],excluded:[],hold:{},...read('settings',zone)}
 }
 function scopedState(s,p){
   const ok=t=>!p.excluded.includes(t.scene)
   return {...s,tasks:s.tasks.filter(ok),memories:s.memories.filter(ok),patterns:s.patterns.filter(ok)}
 }
 function snapshot(state,routes=[]){
   const prefs=preferences(state.practice),s=scopedState(state,prefs)
   const today=s.today,yesterday=shift(today,-1),tasks=s.tasks.filter(t=>!t.blocked)
   const active=tasks.filter(progress).sort(byDue)
   const due=active.filter(t=>t.due&&t.due<=today)
   const recent=tasks.filter(t=>dayOf(t)>=yesterday&&dayOf(t)<=today).sort((a,b)=>b.at.localeCompare(a.at))
   const x={s,today,yesterday,tasks,active,due,recent,reviews:FireflyMemory.dueCount(s),prefs}
   x.ranks=rank(x)
   x.routes=routes
   x.alerts=suggestions(x,routes)
   return x
 }
 const token=t=>t.id+'.'+t.rev
 function relevant(t,m){
   if(!m.active||t.scene!==m.scene||(t.scope||'')!==(m.scope||''))return false
   if(t.recall?.some(r=>r.id===m.id&&r.rev===m.rev))return true
   const words=[m.topic,...(m.tags||'').split(/[\s,，、]+/)]
   return words.some(k=>k?.length>=2&&t.title.toLowerCase().includes(k.toLowerCase()))
 }
 function rank(x){
   const {s,active,today}=x,saved=read('focus',s.practice)
   const carry=read('next',s.practice)
   const edit=saved.day===today?saved:{day:today,pins:[],later:[],order:[],votes:{}}
   const rows=active.map(t=>{
     const key=token(t),why=[],refs=[]
     let score=0
     const add=(n,reason)=>{score+=n;why.push(reason)}
     if(t.due&&t.due<=today)add(t.due<today?75:64,dueText(t,today))
     else if(t.due&&t.due<=shift(today,2))add(33,'两天内到期')
     if(carry.day===today&&carry.items?.includes(key))add(35,'昨晚选入今日草稿')
     if(t.state==='待验收')add(24,'等待本人验收')
     else if(t.state==='进行中')add(15,'正在进行')
     if(t.next)add(8,'已有下一步')
     if(t.handoff?.status==='已接收')add(22,'协作方等待回执')
     if(dayOf(t)>=x.yesterday&&dayOf(t)<=today)add(5,'最近有更新')
     for(const kind of ['目标','偏好']){
       const m=s.memories.find(m=>m.kind===kind&&relevant(t,m))
       if(m){refs.push(m);add(kind==='目标'?28:9,'关联'+kind+'「'+m.topic+'」')}
     }
     const pin=edit.pins.includes(key),later=edit.later.includes(key)
     if(pin)why.unshift('本人固定')
     if(later)why.unshift('今天暂缓')
     const pos=edit.order.indexOf(key)
     if(pos>=0)why.unshift('手动排序')
     return {t,key,score,why,refs,pin,pos:pos<0?Infinity:pos,later,vote:edit.votes[key]}
   }).sort((a,b)=>Number(b.pin)-Number(a.pin)||a.pos-b.pos||b.score-a.score||byDue(a.t,b.t))
   const queue=rows.filter(r=>!r.later&&(r.pin||r.score>5))
   return {edit,queue,first:queue.slice(0,3),more:queue.slice(3),watch:rows.filter(r=>!queue.includes(r))}
 }
 function adjust(x,action,id){
   const {edit,queue}=x.ranks,t=x.active.find(t=>t.id===id)
   if(!t)return
   const key=token(t),remove=list=>list.filter(k=>k!==key)
   if(action==='pin'){
     if(edit.pins.includes(key))edit.pins=remove(edit.pins)
     else{
       edit.pins=edit.pins.filter(k=>queue.some(r=>r.key===k))
       if(edit.pins.length>=3)throw Error('最多固定三项，请先取消固定一项。')
       edit.pins.push(key);edit.later=remove(edit.later)
     }
   }else if(action==='later'){
     edit.later=edit.later.includes(key)?remove(edit.later):[...edit.later,key]
     edit.pins=remove(edit.pins)
   }else if(action==='up'||action==='down'){
     const i=queue.findIndex(r=>r.key===key),j=i+(action==='up'?-1:1)
     if(!queue[j]||queue[j].pin!==queue[i].pin)return
     edit.order=queue.map(r=>r.key)
     edit.order[i]=queue[j].key;edit.order[j]=key
   }else edit.votes[key]=edit.votes[key]===action?'':action
   write('focus',x.s.practice,edit)
   x.ranks=rank(x)
 }
 const button=(action,label,key='',attr='')=>`<button type="button" data-fb="${action}" data-key="${html(key)}" ${attr}>${label}</button>`
 const empty=label=>`<p class="fb-empty">${label}</p>`
 const heading=(label,hint='')=>`<h3>${label}<small>${hint}</small></h3>`
 const dueText=(t,day)=>!t.due?'未设日期':t.due===day?'今天到期':t.due<day?'已逾期 · '+t.due:t.due+' 到期'
 function row(t,detail,hint){
   return button('task',`<span><b>${html(t.title)}</b><small>${html(sc(t.scene))} · ${html(detail)}</small></span>
     <em>${html(hint)}</em>${icon('right',15)}`,t.id,'class="fb-row"')
 }
 function focus(x){
   const {first,more,watch,queue}=x.ranks
   const list=rows=>rows.map(r=>{
     const {t,pin,later,refs,vote,why}=r,i=queue.indexOf(r)
     const move=(label,k,j)=>button(k,label,t.id,queue[j]?.pin===pin?'':'disabled')
     const toggle=(k,label,on)=>button(k,label,t.id,'aria-pressed="'+on+'"')
     return `<article class="fb-rank">${row(t,t.next||t.step,i<0?t.state:'第 '+(i+1)+' 项')}
       <p>${html(why.join(' · ')||'尚未填写下一步，可先补充执行条件。')}</p>
       <div class="fb-tools">
       ${refs.map(m=>button('reference',m.kind+'依据 ↗',m.id)).join('')}
       ${i<0?'':move('上移','up',i-1)+move('下移','down',i+1)}
       ${toggle('pin',pin?'取消固定':'固定',pin)}${button('later',later?'恢复':'今天暂缓',t.id)}
       ${toggle('yes','有帮助',vote==='yes')}${toggle('no','不合适',vote==='no')}</div></article>`
   }).join('')
   return heading('优先处理','最多三项 · 固定项在前')+
     '<small>按到期日、目标、协作、准备情况、最近变化和偏好排序。顺序与反馈仅保留在本机，跨天或任务换版后重算。</small>'+
     (list(first)||empty('暂无优先项，可从下方固定今天要做的任务。'))+
     (more.length?heading('可以推进',more.length+' 项')+list(more):'')+
     (watch.length?heading('持续关注',watch.length+' 项')+list(watch):'')
 }
 function overview(x){
   const {today,recent,due,reviews}=x
   const late=due.filter(t=>t.due<today).length
   const metrics=[['逾期',late,'due'],['今天到期',due.length-late,'due'],['近期更新',recent.length,'changes'],['记忆待回看',reviews,'memory']]
   return `<div class="fb-metrics">${metrics.map(([label,n,k])=>button(k,`<strong>${n}</strong>${label}`,'',!n?'disabled':'')).join('')}</div>
     ${x.ranks.first.length?heading('今日重点',button('tab','排序依据与调整　↗','focus'))+
       x.ranks.first.map((r,i)=>row(r.t,r.why.join(' · '),'0'+(i+1))).join(''):''}
     ${heading('到期与逾期','在办任务 · 按日期排列')}
     <div id="fbDue">${due.map(t=>row(t,t.next||t.state,dueText(t,today))).join('')||empty('今天没有到期或逾期的在办任务。')}</div>
     ${reviews?button('memory','有 '+reviews+' 条记忆到了回看时间　↗'):''}
     ${heading('近期更新',button('changes','全部变化　↗'))}
     ${updates(recent.slice(0,3))}`
 }
 function updates(rows){
   return rows.map(t=>row(t,t.state,t.at.slice(5,16).replace('T',' '))).join('')||empty('这段时间没有任务更新。')
 }
 function changes({recent,today,yesterday}){
   return [today,yesterday].map(day=>heading(day===today?'今天':'昨天',day)+updates(recent.filter(t=>dayOf(t)===day))).join('')
 }
 function banner(x){
   const {today,due,recent,yesterday}=x
   const day=new Date(today+'T12:00:00').toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})
   return `<header class="fb-hero">
   <svg viewBox="0 0 340 116" aria-hidden="true"><circle cx="224" cy="58" r="38" fill="var(--lh-warm)" opacity=".77"/>
     ${Array.from({length:17},(_,i)=>`<path d="M0 ${87+i*2} Q54 ${111-i*3} 140 ${67+i*3} T340 ${18+i*6}" stroke="currentColor" stroke-opacity="${.24+i*.035}" fill="none"/>`).join('')}
   </svg>
   <small>${day}　 / 　${practice?'练习区':'本机工作台'}</small>
   <h2>${due.length?'有 '+due.length+' 项任务需要留意':'今天没有到期压力'}</h2>
   <span>从 ${yesterday.slice(5)} 至今，${recent.length} 项任务有更新。按最近修改时间统计。</span></header>`
 }
 function suggestions({s,tasks,due,today,prefs},routes){
   const out=[]
   function add(type,source,why,refs=[]){
     const topic=type+'.'+source.id,key=topic+'.'+source.rev
     if(prefs.off.includes(type)||prefs.hold[key]>=today)return
     out.push({type,key,topic,source,why,refs})
   }
   for(const t of due)add('risk',t,dueText(t,today)+' · '+t.state)
   for(const r of routes){
     const message={ready:'已到计划日期，可以开始推进。',model:'待你选择模型或本机规则。',review:'已生成交付件，等待你验收。',
       failed:'有步骤未完成，请核对原因。',paused:'保留了执行进度，等你决定是否继续。'}
     add('route',r,'第 '+(r.index+1)+' 轮'+message[r.state])
   }
   for(const t of tasks)if(t.state==='待验收'&&!t.proof&&!due.includes(t))add('risk',t,'待验收，尚未写下核验依据。')
   for(const m of s.memories.filter(m=>m.active)){
     const same=tasks.filter(t=>relevant(t,m))
     if(m.kind==='目标'&&dayOf(m)<=shift(today,-14)&&!same.some(t=>dayOf(t)>shift(today,-14))){
       add('goal',m,'近 14 天未找到同范围的引用或标题匹配更新。可以核对目标，或为它安排时间。',same.slice(0,1))
     }
     if(m.kind==='判断'){
       const votes=s.votes.filter(v=>v.memory===m.id&&v.version===m.rev&&v.result==='有误')
       const refs=tasks.filter(t=>t.scene===m.scene&&votes.some(v=>v.task===t.id&&v.taskRev===t.rev))
       if(refs.length)add('judgment',m,'关联任务有「有误」反馈，请对照原判断复查。',refs)
     }
     for(const tag of (m.tags||'').split(/[\s,，、]+/).filter(k=>k.length>=2)){
       const hits=tasks.filter(t=>t.title.toLowerCase().includes(tag.toLowerCase()))
       if(new Set(hits.map(t=>t.scene)).size>=2){
         add('opportunity',m,'不同场景的任务标题都含有标签「'+tag+'」，可以一起核对。',hits)
         break
       }
     }
   }
   for(const p of s.patterns){
     const rows=tasks.filter(t=>p.sources.some(r=>r.id===t.id&&r.rev===t.rev))
     if(rows.length>=2)add('pattern',rows[0],rows.length+' 项任务出现「'+p.topic+'」。可比较修订方式。',rows.slice(1))
   }
   return out
 }
 function alertPanel(x){
   const p=x.prefs
   const checks=(entries,list,key)=>Object.entries(entries).map(([k,v])=>`<label><input type="checkbox" data-${key}="${html(k)}" ${list.includes(k)?'':'checked'}>${html(v.name||v)}</label>`).join('')
   const control=(key,label,attrs)=>`<label>${label}<input id="fb-${key}" value="${html(p[key])}" ${attrs}></label>`
   const modes={quiet:'安静 · 仅主动查看',balanced:'平衡 · 首页提示数量',active:'主动 · 空闲时在首页提醒'}
   const entry=a=>`<article class="fb-rank"><small>${types[a.type]}</small>
     ${a.type==='route'?button('route','长期项目 · '+a.source.date+' ↗',a.source.id):
       a.source.topic?button('reference',html(a.source.topic)+' ↗',a.source.id):row(a.source,a.source.state,'打开任务')}
     <p>${html(a.why)}</p>${a.refs.map(t=>row(t,t.state,'核对记录')).join('')}
     <div class="fb-tools">${button('hold','明天再看',a.key)}${button('ignore','忽略此版本',a.key)}${button('off','关闭'+types[a.type],a.type)}</div></article>`
   return `<details id="fbSettings"><summary>提醒设置　·　${modes[p.mode]}　↘</summary>
     <div class="fb-tools fb-access"><select id="fbMode" aria-label="主动程度">${Object.entries(modes).map(([k,v])=>`<option value="${k}" ${k===p.mode?'selected':''}>${v}</option>`).join('')}</select>
       ${control('from','免打扰开始','type="time"')}${control('to','结束','type="time"')}</div>
     <div class="fb-tools">${control('cap','每天最多提醒几次','type="number" min="1" max="10"')}
       ${control('hours','同一话题间隔（小时）','type="number" min="1" max="168"')}</div>
     <small>开始和结束相同表示全天允许。主动模式只在首页空闲时显示文字，不调用模型或麦克风。</small>
     ${heading('允许参与简报的任务与记忆场景')}<div class="fb-tools fb-access">${checks(x.s.scenes,p.excluded,'scene-opt')}</div>
     ${heading('允许的建议类型')}<div class="fb-tools fb-access">${checks(types,p.off,'type-opt')}</div>
     <div class="fb-tools">${button('settings','确认保存设置')}${button('reset','恢复暂缓与忽略的建议')}</div></details>
     ${heading('值得关注',x.alerts.length+' 条')}
     ${x.alerts.map(entry).join('')||empty('当前范围内没有待提醒的建议。')}`
 }
 function saveSettings(root,x,action,key){
   const p=preferences(x.s.practice)
   if(action==='settings'){
     const excluded=selector=>[...root.querySelectorAll('[data-'+selector+']:not(:checked)')].map(c=>c.getAttribute('data-'+selector))
     for(const k of ['from','to','cap','hours']){
       const input=$('fb-'+k)
       if(!input.value||!input.checkValidity())throw Error('请核对免打扰时段、每日次数（1–10）和话题间隔（1–168 小时）。')
       p[k]=input.type==='number'?Number(input.value):input.value
     }
     p.mode=$('fbMode').value;p.excluded=excluded('scene-opt');p.off=excluded('type-opt')
   }else if(action==='reset')p.hold={}
   else if(action==='off')p.off=[...new Set([...p.off,key])]
   else p.hold[key]=action==='hold'?x.today:'9999-12-31'
   write('settings',x.s.practice,p)
   window.dispatchEvent(new Event('firefly-settings'))
 }
 function silent(p,now){
   const time=now.toTimeString().slice(0,5)
   return p.from<=p.to?time>=p.from&&time<p.to:time>=p.from||time<p.to
 }
 // This lives only as long as the current home view. No OS notifications or voice session.
 function watch(root,signal,quiet,current){
   const entry=root.querySelector('.fb-entry')
   if(!entry||!current())return
   let last=Date.now(),timer,shown=false
   const clear=()=>{$('fbNudge')?.remove();clearTimeout(timer)}
   let routes=[],request=0
   async function badge(){
     if(!current())return
     const p=preferences(practice)
     const id=++request,hidden=p.mode==='quiet'||silent(p,new Date())
     const rows=hidden?[]:await decisions(practice,p)
     if(!current()||id!==request)return
     routes=rows
     const n=hidden?0:snapshot(S,routes).alerts.length
     entry.dataset.count=n||''
     entry.title=n?'有 '+n+' 条建议待查看':'打开每日简报'
   }
   function prompt(){
     if(!current()||!quiet()||!document.hasFocus()||shown||Date.now()-last>120000)return
     const x=snapshot(S,routes),p=x.prefs,now=new Date()
     if(p.mode!=='active'||silent(p,now)||x.today!==dateOf(now.getTime()*1000))return
     const log=read('reminders',practice),count=log.day===x.today?log.count:0
     const a=x.alerts.find(a=>now-(log.sent?.[a.topic]||0)>=p.hours*3600000)
     if(!a||count>=p.cap)return
     try{write('reminders',practice,{day:x.today,count:count+1,sent:{...log.sent,[a.topic]:now.getTime()}})}catch{return}
     shown=true
     const tip=document.createElement('aside')
     tip.id='fbNudge';tip.setAttribute('role','status')
     tip.innerHTML=`<strong>${types[a.type]}</strong><span>${html(a.why)}</span>${button('view','查看依据')+button('hold','明天再看')+button('hide','关闭')}`
     tip.onclick=e=>{
       const action=e.target.closest('button')?.dataset.fb
       if(!action||!current())return
       clear()
       if(action==='view')Home.openBrief('alerts')
       if(action==='hold')saveSettings(root,x,action,a.key)
     }
     root.append(tip)
     timer=setTimeout(clear,18000)
   }
   function wake(e){
     if(e?.target instanceof Element&&e.target.closest('#fbNudge'))return
     clear();last=Date.now()
     if(e?.type!=='blur'&&current()&&preferences(practice).mode==='active')timer=setTimeout(prompt,8500)
   }
   for(const event of ['pointerdown','keydown','focusin','visibilitychange','close'])document.addEventListener(event,wake,{capture:true,signal})
   for(const event of ['focus','blur'])window.addEventListener(event,wake,{signal})
   for(const event of ['firefly-settings','storage'])window.addEventListener(event,e=>{badge();wake(e)},{signal})
   signal.addEventListener('abort',clear)
   badge();wake()
   return badge
 }
 const catalogs={book:'读书想法',vault:'知识资料',note:'复盘笔记'}
 const available=r=>!r.trashed&&!r.pending&&!['已忽略','已撤回'].includes(r.state)
 const usableNote=r=>!r.archived&&r.evidenceCurrent!==false
 function dateOf(us){
   const d=new Date(us/1000)
   return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
 }
 async function material(kind,zone,q){
   const query={scene:'review'}
   if(kind==='book'){
     const data=q?await api('bookThoughts',{scene:'read',q},zone):await api('bookThoughtsToday',{scene:'read'},zone)
     return data.items.map(m=>({kind,row:m,title:m.title,detail:m.snippet,date:dateOf(m.updated),q,more:data.more}))
   }
   if(kind==='vault'){
     const data=await api('knowledgeList',query,zone)
     if(data.bad)throw Error('部分知识资料无法读取')
     return data.rows.filter(available).map(r=>({kind,row:r,title:r.title,detail:[r.subject,r.question,r.tags].filter(Boolean).join(' · '),date:r.created?.slice(0,10)}))
   }
   const data=await api('reviewList',{...query,forReuse:true},zone)
   if(data.unreadable)throw Error('部分笔记无法读取')
   return data.notes.filter(usableNote).map(r=>({kind,row:r,title:r.title||'未命名笔记',detail:r.body,date:r.date}))
 }
 function links(x){
   const {s,link}=x
   const terms=[...new Set(s.memories.filter(m=>m.active).flatMap(m=>[...(m.tags||'').split(/[\s,，、]+/),m.topic])
     .filter(k=>k?.length>=2&&k.length<=48))].slice(0,6)
   const list=link?.hits||[],kinds=new Set(list.map(a=>a.scene||a.kind))
   const compare=list.some(a=>a.row.kind==='判断')&&list.some(a=>a.kind==='vault')
   const source=(a,i)=>button('hit',`<span><b>${html(a.title)}</b><small>${html(a.detail?.slice(0,180))}</small></span>
       <em>${html(catalogs[a.kind]||sc(a.scene)+' · '+(a.row.kind||'任务'))}</em> ↗`,i,'class="fb-row" data-kind="'+a.kind+'"')
   return heading('从一个问题出发','本机匹配 · 仅本次打开有效')+
     '<small>默认只核对任务与生效记忆。选择其他资料并点击查找，会读取所选库的本机记录。关键词相同只表示线索，原文需要你来核对。</small>'+
     `<div class="fb-tools fb-access">${Object.entries(catalogs).map(([k,v])=>`<label><input type="checkbox" data-grant="${k}" ${link?.grants.includes(k)?'checked':''}>${v}</label>`).join('')}</div>
     <div class="fb-tools"><input id="fbQuery" aria-label="关联关键词" maxlength="48" placeholder="输入共同关键词，至少两个字" value="${html(link?.query||'')}">${button('lookup','按所选范围查找')}</div>
     <div class="fb-tools fb-terms">${terms.map(t=>button('term',html(t),t)).join('')}</div>
     <section id="fbHits">${!link?'':heading('含「'+html(link.query)+'」的记录',list.length+' 条 · '+kinds.size+' 个场景或资料库')+
       (link.items.some(a=>a.more)?'<small>仅读取前 40 条匹配的读书想法。</small>':'')+
       (link.failed.length?empty(html(link.failed.join('、'))+' 读取失败，结果不完整。'):'')+
       (compare?'<p>判断与资料出现相同关键词。请比对前提、日期和证据，暂不判定结论是否改变。</p>':'')+
       (list.map(source).join('')||empty('当前授权范围内没有匹配项。'))+
       (list.length?'<div class="fb-tools">'+button('team','发起团队协作')+'<small>只带入关键词，资料范围需重新选择。</small></div>':'')+
       (kinds.size>=2?`<div class="fb-tools">${button('draft','起草研究任务','review')}${button('draft','起草视频选题','video')}${button('draft','起草灵感','inspiration')}</div>
       <small>各场景优先取一条，仅带入关键词及最多八条本机来源编号。核对后自行保存。</small>`:'')}</section>`
 }
 async function lookup(x,query,grants,zone){
   const data=await Promise.allSettled(grants.map(k=>material(k,zone,query)))
   const failed=grants.filter((k,i)=>data[i].status==='rejected').map(k=>catalogs[k])
   const items=data.flatMap(d=>d.value||[])
   const hits=[...x.tasks.map(t=>({kind:'task',row:t,scene:t.scene,title:t.title,detail:t.next||t.state})),
     ...x.s.memories.filter(m=>m.active).map(m=>({kind:'reference',row:m,scene:m.scene,title:m.topic,detail:m.rule})),...items]
     .filter(a=>a.kind==='book'||[a.title,a.detail,a.row.tags].some(v=>String(v||'').toLowerCase().includes(query.toLowerCase())))
   return {query,grants,hits,items,failed}
 }
 async function verify(a,s,zone,cache){
   const {kind,row:r}=a
   if(kind==='task')return s.tasks.some(t=>!t.blocked&&t.id===r.id&&t.rev===r.rev)
   if(kind==='reference')return s.memories.some(m=>m.active&&m.id===r.id&&m.rev===r.rev)
   if(kind==='vault'){
     const {id,rev,version,epoch=1}=r
     return (await api('knowledgeVerifySource',{scene:'review',id,rev,version,epoch},zone)).current
   }
   cache[kind]??=await material(kind,zone,a.q)
   return cache[kind].some(({row:m})=>m.id===r.id&&m.rev===r.rev&&
     (kind!=='book'||m.version===r.version&&m.editionRev===r.editionRev))
 }
 async function navigate(a){
   const {kind,row:{book,version,editionRev,chapter,id,rev}}=a
   if(kind==='reference')return FireflyMemory.open(id)
   if(kind==='book')return doAction('findBook',JSON.stringify({book,version,editionRev,chapter,id,rev}))
   return doAction({vault:'findKnowledge',note:'reviewNote',task:'open'}[kind],id)
 }
 function budgetRequest(text){
   const m=text.replace(/[，。！？,!?、\s]/g,'').match(/^(?:今天|下午|现在)?(?:临时有事)?(?:我)?(?:只剩|只有|还剩|有)([一二两三四五六七八九十]|\d{1,4})个?(小时|分钟)(?:可以工作)?(?:上午精力比较好)?(?:下午还有其他安排)?(?:请)?(?:帮我)?(?:重新)?(?:规划|安排)?(?:一下)?$/)
   if(!m)return
   const minutes=(Number(m[1])||'一二三四五六七八九十'.indexOf(m[1].replace('两','二'))+1)*(m[2]==='小时'?60:1)
   if(minutes>=1&&minutes<=1440)return {tab:'plan',minutes}
 }
 function planning(x){
   const {first,queue,watch}=x.ranks
   const eligible=[...queue,...watch].filter(r=>!r.t.handoff)
   const scenes=[...new Set(eligible.map(r=>r.t.scene))]
   const prefs=x.s.memories.filter(m=>m.active&&m.kind==='偏好'&&scenes.includes(m.scene))
   const options=scenes.map(k=>`<option value="${k}">${html(sc(k))}</option>`).join('')
   return heading('今天还有多少可用时间？','临时预算 · 不改任务日期')+
     `<div class="fb-tools fb-access">
     <label>净可用分钟<input type="number" id="fbMinutes" min="1" max="1440" value="${x.draft?.minutes||120}"></label>
     <label>优先场景<select id="fbPrefer"><option value="">按重点顺序</option>${options}</select></label>
     <label>开始<input type="time" id="fbOrigin" value="${new Date().toTimeString().slice(0,5)}"></label>
     <label>留空时段<input type="time" id="fbStart"></label><label>至<input type="time" id="fbEnd"></label></div>
     ${prefs.slice(0,2).map(m=>button('reference','偏好 · '+html(m.topic)+' ↗',m.id)).join(' ')}
     ${heading('选择独立任务','按今日重点预选 · 每项暂估 30 分钟')}
     <small>可勾选、移除或调整估时。已关联项目的任务和前置依赖需在项目规划中安排。</small>
     <div id="fbPicks">${eligible.map(({t,why},i)=>`<div class="fb-pick">
       <label><input type="checkbox" data-pick="${html(t.id)}" ${first.some(r=>r.t.id===t.id)?'checked':''}>
       <span>${html(t.title)}<small>${html(sc(t.scene))} · ${html(why.join(' · ')||t.state)}</small></span></label>
       <label><input type="number" aria-label="第 ${i+1} 项估时" min="1" max="1440" value="30">分钟</label></div>`).join('')||empty('暂无可选择的在办任务。')}</div>
     <div class="fb-tools fb-access"><b id="fbTotal" role="status"></b>
     ${x.s.hubAccess==='full'?button('trial','进入每日规划试算')+button('projects','按项目规划'):'当前资料区可预览，未开启项目计划写入。'}</div>
     <section id="fbTimeline"></section>
     <small>试算会按实际剩余时间、时区和项目限制重新核对。只有在每日规划中确认后才会保存。</small>`
 }
 function timeline(x,draft){
   const {origin,prefer,items,minutes,start,end}=draft
   const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
   const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
   const ordered=[...items].sort((a,b)=>Number(b.scene===prefer)-Number(a.scene===prefer))
   let remaining=minutes
   const spans=start?[[minute(origin),minute(start)],[Math.max(minute(end),minute(origin)),1440]]:[[minute(origin),1440]]
   const names=new Map(x.active.map(t=>[t.id,t.title]))
   const rows=ordered.map(item=>{
     const span=spans.find(([a,b])=>b-a>=item.minutes)
     const from=span?.[0],fits=span&&remaining>=item.minutes
     if(fits){remaining-=item.minutes;span[0]+=item.minutes}
     return {from:fits?from:Infinity,label:!fits?(item.minutes>remaining?'预算不足':'时段不足'):clock(from)+' – '+clock(span[0]),title:names.get(item.id)}
   }).sort((a,b)=>a.from-b.from)
   return heading('本机预览','按填写的起点和估时排布 · 未检查项目依赖')+
     rows.map(r=>`<div class="fb-slot"><b>${r.label}</b>${html(r.title)}</div>`).join('')
 }
 function budget(x){
   const minutes=Number($('fbMinutes').value),items=[]
   for(const el of document.querySelectorAll('#fbPicks [data-pick]:checked')){
     const {id,rev,scene}=x.active.find(t=>t.id===el.dataset.pick)
     const estimate=Number(el.closest('.fb-pick').querySelector('[type=number]').value)
     items.push({id,rev,scene,minutes:estimate})
   }
   const start=$('fbStart').value,end=$('fbEnd').value,origin=$('fbOrigin').value
   const sum=items.reduce((n,t)=>n+t.minutes,0)
   const valid=n=>Number.isInteger(n)&&n>=1&&n<=1440
   const issue=!items.length?'请至少选择一项任务。':
     !valid(minutes)||items.some(t=>!valid(t.minutes))?'分钟数应为 1 至 1440 的整数。':
     !origin?'请填写开始时间。':
     (start||end)&&(!start||!end||end<=start)?'请核对同一天的留空时段。':''
   $('fbTotal').textContent=issue||items.length+' 项 · 预计 '+sum+' 分钟 · '+(sum>minutes?'超出 '+(sum-minutes):'富余 '+(minutes-sum))+' 分钟'
   const draft={issue,minutes,items,day:x.today,start,end,origin,prefer:$('fbPrefer').value}
   $('fbTimeline').innerHTML=issue?'':timeline(x,draft)
   return draft
 }
 // Record only local standalone IDs after an acknowledged plan commit. Project slots
 // may have separate grants and must never be reconstructed from task titles.
 function confirmed(zone,proposal){
   const items=proposal.ready.filter(r=>!r.projects.length).map(r=>({id:r.item,rev:r.version.rev}))
   try{write('intent',zone,{day:proposal.asOf.slice(0,10),version:proposal.planVersion+1,items})}
   catch{toast('计划已保存，本机无法记录晚间对照清单。')}
 }
 function evening(x){
   const {s,today,accepted,active}=x
   const plan=read('intent',s.practice),carry=read('next',s.practice)
   const intent=s.hubAccess==='full'&&plan.day===today?plan.items||[]:[]
   const planned=intent.map(r=>({r,t:x.tasks.find(t=>t.id===r.id)})).filter(v=>v.t)
   const done=x.tasks.filter(t=>accepted?.some(r=>r.id===t.id))
   const changed=active.filter(t=>dayOf(t)===today&&!intent.some(r=>r.id===t.id))
   const goals=s.memories.filter(m=>m.active&&m.kind==='目标'&&done.some(t=>relevant(t,m)))
   const pending=x.alerts.filter(a=>a.type==='judgment')
   const compare=planned.map(({r,t})=>row(t,'计划 v'+r.rev+(r.rev===t.rev?' · 版本未变':' → 当前 v'+t.rev),t.state)).join('')
   const completed=done.map(t=>{
     const a=accepted.find(r=>r.id===t.id)
     return `<div class="fb-tools fb-done">${row(t,t.proof,'验收 v'+a.acceptedRev)}${button('candidate','提炼记忆候选',t.id)}</div>`
   }).join('')
   const library=(kind,title)=>{
     const rows=x[kind]
     const suffix=rows?.some(a=>a.more)?' · 前 40 条':''
     return heading(title,button('daily',rows?'刷新':'仅本次读取',kind))+
       (rows?'<small>'+rows.length+' 条'+suffix+'</small>'+rows.map((a,i)=>button('dailyHit',`<span><b>${html(a.title)}</b>
       <small>${html(a.detail)}</small></span>↗`,kind+'-'+i,'class="fb-row"')).join(''):'')
   }
   return heading('今天通过验收',accepted?done.length+' 项':'核对记录中')+
     (completed||empty(accepted?'还没有今天验收且当前仍有效的任务。':'正在比对任务版本…'))+
     (goals.length?heading('涉及的目标')+goals.map(m=>button('reference',html(m.topic)+' ↗',m.id)).join(' '):'')+
     heading('计划与实际',planned.length?'本机确认的第 '+plan.version+' 版 · 仅可见独立任务':'')+
     (compare||empty('没有可对照的本机确认记录。项目和受限来源不在本页推算。'))+
     (changed.length?heading('今天更新的其他在办任务',changed.length+' 项')+changed.map(t=>row(t,t.step,t.state)).join(''):'')+
     (pending.length?heading('需要核对的判断',button('tab','查看反馈','alerts'))+pending.map(a=>button('reference',html(a.source.topic),a.source.id)).join(' '):'')+
     library('vault','今天首次收录的知识资料')+library('book','今天保存或更新的读书想法')+
     heading('明日准备',shift(today,1))+
     '<small>勾选后留作明日排序参考。仅保留本机编号和版本，不改复查日，不会写入正式计划。</small>'+
     `<div id="fbNext">${active.map(t=>{
       const chosen=carry.day===shift(today,1)?carry.items.includes(token(t)):intent.some(r=>r.id===t.id)||x.ranks.first.some(r=>r.t.id===t.id)
       return `<label><input type="checkbox" data-next="${html(token(t))}" ${chosen?'checked':''}>${html(t.title)}</label>`
     }).join('')}</div>`+(active.length?button('next','保留明日草稿'):empty('当前没有需要顺延的任务。'))
 }
 function mount(root,initial){
   const zone=practice,source=localSource(),dialog=$('hmodal')
   const target=initial?.tab||initial
   let tab=Object.hasOwn(tabs,target)?target:'today',x,working=false
   const valid=()=>root.isConnected&&dialog.open&&view==='home'&&!scene&&practice===zone&&localSource()===source
   const close=()=>dialog.close()
   function render(message=''){
     const content={today:overview,changes,focus,links,alerts:alertPanel,plan:planning,evening}
     root.innerHTML=banner(x)+`<nav>${Object.entries(tabs).map(([k,v])=>button('tab',v,k,'aria-pressed="'+(tab===k)+'"')).join('')}
       ${button('refresh',icon('refresh',15)+' 刷新')}</nav><div id="fbStatus" role="status">${html(message)}</div>`+content[tab](x)
     if(tab==='plan')budget(x)
   }
   async function review(){
     const tasks=x.tasks.filter(t=>ready(t)&&dayOf(t)===x.today).map(ptr)
     const rows=tasks.length?await api('acceptedToday',{day:x.today,tasks},zone):[]
     if(valid())x.accepted=rows
   }
   async function load(message=''){
     const s=await api('state',{},zone)
     if(!valid()||s.practice!==zone)return
     const rows=await decisions(zone,preferences(zone))
     if(!valid())return
     x=snapshot(s,rows)
     x.draft=initial
     if(tab==='evening')await review()
     if(!valid())return
     render(message)
   }
   async function perform(action,key){
     if(action==='refresh'||action==='local')return load()
     if(!x)return
     if(action==='tab'||action==='changes'){
       tab=action==='changes'?'changes':key
       if(tab==='evening'){root.parentElement.scrollTop=0;return load()}
       render();root.parentElement.scrollTop=0
       return
     }
     if(action==='due')return $('fbDue').scrollIntoView({block:'nearest'})
     if(action==='route'){
       dialog.addEventListener('close',()=>{
         if(zone===practice&&source===localSource())Home.openTeam('','',key)
       },{once:true})
       close();return
     }
     if(['pin','later','up','down','yes','no'].includes(action)){
       adjust(x,action,key);render();return
     }
     if(['settings','reset','hold','ignore','off'].includes(action)){
       saveSettings(root,x,action,key)
       return load(action==='settings'?'设置已保存。':'已更新建议，可在提醒设置中恢复。')
     }
     if(action==='term'){$('fbQuery').value=key;$('fbQuery').focus();x.link=null;$('fbHits').replaceChildren();return}
     if(action==='lookup'){
       const query=$('fbQuery').value.trim()
       if(query.length<2)throw Error('请输入至少两个字。')
       const grants=[...root.querySelectorAll('[data-grant]:checked')].map(c=>c.dataset.grant)
       $('fbStatus').textContent='正在本机查找…'
       const same=()=>valid()&&query===$('fbQuery').value.trim()&&grants.join()===[...root.querySelectorAll('[data-grant]:checked')].map(c=>c.dataset.grant).join()
       const state=await api('state',{},zone)
       if(!same()||state.practice!==zone)return
       const next=snapshot(state,x.routes)
       next.link=await lookup(next,query,grants,zone)
       if(!same())return
       x=next;render();return
     }
     if(action==='team'&&x.link){
       const q=x.link.query
       dialog.addEventListener('close',()=>{
         if(zone===practice&&source===localSource())Home.openTeam('研究「'+q+'」，整理一份简报',q)
       },{once:true})
       close();return
     }
     if(action==='daily'){
       const rows=await material(key,zone)
       if(valid()){x[key]=rows.filter(a=>a.date===x.today);render()}
       return
     }
     const draft=action==='trial'?budget(x):null
     if(draft?.issue)throw Error(draft.issue)
     const fresh=await api('state',{},zone)
     if(!valid()||fresh.practice!==zone)return
     if(['candidate','dailyHit','next'].includes(action)){
       if(fresh.today!==x.today)throw Error('日期已变化，请刷新。')
       const allowed=scopedState(fresh,preferences(zone))
       if(action==='next'){
         const items=[...root.querySelectorAll('[data-next]:checked')].map(el=>el.dataset.next)
         if(items.some(k=>!allowed.tasks.some(t=>progress(t)&&token(t)===k)))throw Error('任务已变化，请刷新后重新选择。')
         write('next',zone,{day:shift(x.today,1),items})
         $('fbStatus').textContent='已保留 '+items.length+' 项，明天会作为排序依据。'
         return
       }
       if(action==='dailyHit'){
         const [kind,index]=key.split('-'),a=x[kind][Number(index)]
         if(!await verify(a,allowed,zone,{}))throw Error('来源已变化，请重新读取。')
         if(!valid())return
         close();return navigate(a)
       }
       const t=allowed.tasks.find(t=>t.id===key&&ready(t)&&x.accepted.some(a=>a.id===key&&a.rev===t.rev))
       if(!t)throw Error('验收记录已变化，请刷新后核对。')
       S=fresh;applySceneOrder();close()
       return memoryForm({scene:t.scene,sources:[ptr(t)],kind:'经验',pin:false,topic:t.title.slice(0,65),
         rule:(t.fix||t.next||'').slice(0,250),raw:t.proof,rawLabel:'核验依据',evidence:'已验收任务 · '+t.id+' v'+t.rev},'task',{stay:true})
     }
     if(draft||action==='projects'){
       if(fresh.hubAccess!=='full')throw Error('规划权限已变化，请刷新。')
       const allowed=scopedState(fresh,preferences(zone))
       if(draft&&(fresh.today!==draft.day||draft.items.some(r=>!allowed.tasks.some(t=>
          progress(t)&&!t.handoff&&t.id===r.id&&t.rev===r.rev))))throw Error('任务或日期已变化，请刷新简报。')
       if(draft&&JSON.stringify(draft)!==JSON.stringify(budget(x)))throw Error('条件已更改，请重新试算。')
       S=fresh;applySceneOrder()
       // Wait for the close event before registering the planner's scope cleanup on this dialog.
       dialog.addEventListener('close',()=>{
         if(zone===practice&&source===localSource())Home.openProjects('plan',draft)
       },{once:true})
       close();return
     }
     if(action==='hit'||action==='draft'){
       const link=x.link,cache={}
       if(!link)return
       const groups=new Map()
       for(const a of link.hits)if(!groups.has(a.scene||a.kind))groups.set(a.scene||a.kind,a)
       const rows=action==='hit'?[link.hits[Number(key)]]:[...new Set([...groups.values(),...link.hits])].slice(0,8)
       for(const a of rows){
         if(!await verify(a,scopedState(fresh,preferences(zone)),zone,cache))throw Error('关联来源已变化，请刷新后重新查找。')
         if(!valid()||link!==x.link)return
       }
       S=fresh;applySceneOrder();close()
       if(action==='hit')return navigate(rows[0])
       const label={review:'研究',video:'视频选题',inspiration:'灵感'}[key]
       edit({scene:key,scope:key==='review'?'knowledge':'',title:label+' · '+link.query,
         source:rows.map(a=>(catalogs[a.kind]||sc(a.scene))+' '+a.row.id+' v'+a.row.rev).join('、').slice(0,450)})
       dirty=true
       return
     }
     const original=x.tasks.find(t=>t.id===key)
     const task=fresh.tasks.find(t=>t.id===key&&!t.blocked)
     const ref=x.s.memories.find(m=>m.id===key)
     if(fresh.today!==x.today||action==='task'&&(!task||!original||task.rev!==original.rev)||
         action==='reference'&&!fresh.memories.some(m=>m.active&&m.id===key&&ref?.rev===m.rev)){
       x=snapshot(fresh,x.routes);render('来源已变化，已刷新简报。请重新核对。');return
     }
     S=fresh;applySceneOrder()
     if(action==='task'){close();await doAction('open',key)}
     if(action==='memory'){close();FireflyMemory.open('',true)}
     if(action==='reference'){close();FireflyMemory.open(key)}
   }
   async function run(action,key){
     if(working||!valid())return
     working=true
     try{await perform(action,key)}
     catch(error){
       if(valid()){
         if(!$('fbStatus'))root.innerHTML='<div id="fbStatus" role="alert"></div>'+button('refresh','重试')
         $('fbStatus').textContent=error.message
       }else if(!dialog.open)toast(error.message)
     }finally{working=false}
   }
   root.oninput=e=>{
     if(tab==='plan')budget(x)
     if(e.target.matches('[data-grant],#fbQuery')){
       x.link=null;$('fbHits').replaceChildren();$('fbStatus').textContent=''
     }
   }
   root.onkeydown=e=>{
     if(e.target.id==='fbQuery'&&e.key==='Enter'&&!e.isComposing)run('lookup')
   }
   root.onclick=e=>{
     const b=e.target.closest('[data-fb]')
     if(b)run(b.dataset.fb,b.dataset.key)
   }
   if(source)root.innerHTML=empty('当前连接了正式工作台。简报只读取语音版本机库。')+button('local','打开语音版本机库')
   else{root.textContent='正在核对本机记录…';run('refresh')}
 }
 const priorities=state=>snapshot(state).ranks.first.map(r=>r.t)
 function spoken(state){
   const {due,recent,reviews,ranks}=snapshot(state)
   const focus=ranks.first.map(({t},i)=>(i+1)+'，'+t.title.slice(0,24)).join('。')
   return `${state.practice?'练习区。':''}今天到期或逾期的任务有${due.length}项。昨天以来有${recent.length}项更新。${reviews?'有'+reviews+'条记忆待回看。':''}${focus?'今日重点。'+focus+'。':'还没有优先事项。'}`
 }
 return {mount,watch,budgetRequest,confirmed,priorities,spoken}
})()
