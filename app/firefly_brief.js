'use strict'
// A local, read-only snapshot. Source links are checked again before navigation.
const FireflyBrief=(()=>{
 const tabs={today:'今日概览',focus:'今日重点',changes:'近期变化',links:'关联发现'}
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
 function snapshot(s){
   const today=s.today,yesterday=shift(today,-1),tasks=s.tasks.filter(t=>!t.blocked)
   const active=tasks.filter(progress).sort(byDue)
   const due=active.filter(t=>t.due&&t.due<=today)
   const recent=tasks.filter(t=>dayOf(t)>=yesterday&&dayOf(t)<=today).sort((a,b)=>b.at.localeCompare(a.at))
   const x={s,today,yesterday,tasks,active,due,recent,reviews:FireflyMemory.dueCount(s)}
   x.ranks=rank(x)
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
   const edit=saved.day===today?saved:{day:today,pins:[],later:[],order:[],votes:{}}
   const rows=active.map(t=>{
     const key=token(t),why=[],refs=[]
     let score=0
     const add=(n,reason)=>{score+=n;why.push(reason)}
     if(t.due&&t.due<=today)add(t.due<today?75:64,dueText(t,today))
     else if(t.due&&t.due<=shift(today,2))add(33,'两天内到期')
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
 const catalogs={book:'读书想法',vault:'知识资料',note:'复盘笔记'}
 const available=r=>!r.trashed&&!r.pending&&!['已忽略','已撤回'].includes(r.state)
 const usableNote=r=>!r.archived&&r.evidenceCurrent!==false
 function dateOf(us){
   const d=new Date(us/1000)
   return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
 }
 async function material(kind,zone){
   const query={scene:'review'}
   if(kind==='book'){
     const [lib,marks]=await Promise.all(['bookLibrary','bookOutcomes'].map(op=>api(op,{scene:'read'},zone)))
     const books=new Map(lib.items.filter(b=>!b.archived).map(b=>[b.version,b]))
     return marks.links.filter(m=>books.has(m.version)&&['highlight','pageNote'].includes(m.kind)&&m.thought?.trim())
       .map(m=>{
         const b=books.get(m.version)
         return {kind,row:{...m,editionRev:b.rev,book:b.book},title:b.title,detail:m.thought,date:dateOf(m.updated)}
       })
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
       (link.failed.length?empty(html(link.failed.join('、'))+' 读取失败，结果不完整。'):'')+
       (compare?'<p>判断与资料出现相同关键词。请比对前提、日期和证据，暂不判定结论是否改变。</p>':'')+
       (list.map(source).join('')||empty('当前授权范围内没有匹配项。'))+
       (kinds.size>=2?`<div class="fb-tools">${button('draft','起草研究任务','review')}${button('draft','起草视频选题','video')}${button('draft','起草灵感','inspiration')}</div>
       <small>仅带入关键词及前八条本机来源编号。核对后自行保存。</small>`:'')}</section>`
 }
 async function lookup(x,query,grants,zone){
   const data=await Promise.allSettled(grants.map(k=>material(k,zone)))
   const failed=grants.filter((k,i)=>data[i].status==='rejected').map(k=>catalogs[k])
   const items=data.flatMap(d=>d.value||[])
   const hits=[...x.tasks.map(t=>({kind:'task',row:t,scene:t.scene,title:t.title,detail:t.next||t.state})),
     ...x.s.memories.filter(m=>m.active).map(m=>({kind:'reference',row:m,scene:m.scene,title:m.topic,detail:m.rule})),...items]
     .filter(a=>[a.title,a.detail,a.row.tags].some(v=>String(v||'').toLowerCase().includes(query.toLowerCase())))
   return {query,grants,hits,items,failed}
 }
 async function verify(a,s,zone,cache){
   const {kind,row:r}=a
   if(kind==='task')return s.tasks.some(t=>!t.blocked&&t.id===r.id&&t.rev===r.rev)
   if(kind==='reference')return s.memories.some(m=>m.active&&m.id===r.id&&m.rev===r.rev)
   if(kind==='vault'){
     const now=await api('knowledgeRead',{scene:'review',id:r.id},zone)
     return available(now)&&now.id===r.id&&now.rev===r.rev&&now.version===r.version&&(now.epoch||1)===(r.epoch||1)&&
       (now.versions[now.version-1].sources||[]).every(ref=>ref.current)
   }
   cache[kind]??=await material(kind,zone)
   return cache[kind].some(({row:m})=>m.id===r.id&&m.rev===r.rev&&
     (kind!=='book'||m.version===r.version&&m.editionRev===r.editionRev))
 }
 async function navigate(a){
   const {kind,row:{book,version,editionRev,chapter,id,rev}}=a
   if(kind==='reference')return FireflyMemory.open(id)
   if(kind==='book')return doAction('findBook',JSON.stringify({book,version,editionRev,chapter,id,rev}))
   return doAction({vault:'findKnowledge',note:'reviewNote',task:'open'}[kind],id)
 }
 function mount(root,initial){
   const zone=practice,source=localSource(),dialog=$('hmodal')
   let tab=Object.hasOwn(tabs,initial)?initial:'today',x,working=false
   const valid=()=>root.isConnected&&dialog.open&&view==='home'&&!scene&&practice===zone&&localSource()===source
   const close=()=>dialog.close()
   function render(message=''){
     const content={today:overview,changes,focus,links}
     root.innerHTML=banner(x)+`<nav>${Object.entries(tabs).map(([k,v])=>button('tab',v,k,'aria-pressed="'+(tab===k)+'"')).join('')}
       ${button('refresh',icon('refresh',15)+' 刷新')}</nav><div id="fbStatus" role="status">${html(message)}</div>`+content[tab](x)
   }
   async function load(message=''){
     const s=await api('state',{},zone)
     if(!valid()||s.practice!==zone)return
     x=snapshot(s)
     render(message)
   }
   async function perform(action,key){
     if(action==='refresh'||action==='local')return load()
     if(!x)return
     if(action==='tab'||action==='changes'){
       tab=action==='changes'?'changes':key
       render();root.parentElement.scrollTop=0
       return
     }
     if(action==='due')return $('fbDue').scrollIntoView({block:'nearest'})
     if(['pin','later','up','down','yes','no'].includes(action)){
       adjust(x,action,key);render();return
     }
     if(action==='term'){$('fbQuery').value=key;$('fbQuery').focus();x.link=null;$('fbHits').replaceChildren();return}
     if(action==='lookup'){
       const query=$('fbQuery').value.trim()
       if(query.length<2)throw Error('请输入至少两个字。')
       const grants=[...root.querySelectorAll('[data-grant]:checked')].map(c=>c.dataset.grant)
       $('fbStatus').textContent='正在本机查找…'
       const next=await lookup(x,query,grants,zone)
       if(!valid()||query!==$('fbQuery').value.trim()||grants.join()!==[...root.querySelectorAll('[data-grant]:checked')].map(c=>c.dataset.grant).join())return
       x.link=next;render();return
     }
     const fresh=await api('state',{},zone)
     if(!valid()||fresh.practice!==zone)return
     if(action==='hit'||action==='draft'){
       const link=x.link,cache={}
       if(!link)return
       const rows=action==='hit'?[link.hits[Number(key)]]:link.hits.slice(0,8)
       for(const a of rows){
         if(!await verify(a,fresh,zone,cache))throw Error('关联来源已变化，请刷新后重新查找。')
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
       x=snapshot(fresh);render('来源已变化，已刷新简报。请重新核对。');return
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
         if(!x)root.innerHTML='<div id="fbStatus" role="alert"></div>'+button('refresh','重试')
         $('fbStatus').textContent=error.message
       }else if(!dialog.open)toast(error.message)
     }finally{working=false}
   }
   root.oninput=e=>{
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
 return {mount}
})()
