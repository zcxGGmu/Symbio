'use strict'
// A desktop view over the existing knowledge session, filters and versioned reader.
const KnowledgeFirefly=(()=>{
 const symbols={'论文':'file','个人笔记':'write','研究报告':'knowledge','实测':'tune','视频':'board','项目':'folder','日报与新闻':'rss'}
 const icon=(name,size)=>Review.ico(name,size)
 const available=r=>!r.trashed&&!['已忽略','已撤回'].includes(r.state)
 const due=r=>r.reviewAt&&r.reviewAt<=Review.stamp()&&available(r)
 const ranges=['全部','已收藏','待验证','待复查']
 function constellation(){
   const orbit=(i)=>{
     const angle=(i*2.4),radius=21+Math.sqrt(i)*9
     return [Math.round(165+radius*Math.cos(angle)),Math.round(78+radius*.6*Math.sin(angle))]
   }
   const nodes=Array.from({length:135},(_,i)=>orbit(i))
   return `<svg aria-hidden="true" class="fh-art" viewBox="0 0 320 156" fill="none">
     <defs><radialGradient id="fhLight"><stop stop-color="#90fff1" stop-opacity=".9"/><stop offset=".28" stop-color="#18c8dd" stop-opacity=".32"/><stop offset="1" stop-color="#277de3" stop-opacity="0"/></radialGradient></defs>
     <ellipse cx="165" cy="78" rx="133" ry="83" fill="url(#fhLight)"/>
     <g stroke="currentColor" opacity=".62" stroke-width=".65">${[0,1,2,3].map(i=>`<ellipse cx="165" cy="78" rx="${145-i*21}" ry="${39+i*4}" transform="rotate(${i*20-18} 165 78)" stroke-dasharray="${i%2?'2 5':'none'}"/>`).join('')}</g>
     ${nodes.map(([a,b],i)=>`<path d="M${a} ${b}L${nodes[i%3?Math.max(0,i-8):i>>1].join(' ')}" stroke="currentColor" stroke-width=".7" opacity="${i%4===0?.47:.22}"/><circle cx="${a}" cy="${b}" r="${i%13===0?2.5:1.1}" fill="currentColor" opacity="${i%4===0?1:.7}"/>`).join('')}
     <path d="M165 47Q167 76 189 78Q167 80 165 109Q163 80 141 78Q163 76 165 47" fill="#e6ffff"/>
   </svg>`
 }
 function connect(x,{button,call,live,read,render,list,clear,visible,nextPage,update,action}){
   const active=()=>live()&&practice===x.zone
   const b=(a,t,s='',v='',c='')=>button(a,t,s,v,c)
   const guard=()=>{
     if(x.doc&&KnowledgeEditor.hasDraft(x.zone,x.doc.id))throw Error('请先保存或放弃当前文章的草稿。')
   }
   function toolbar(){
     const bar=$('kn').querySelector('.kn-bar')
     bar.dataset.section=x.doc?'reader':x.brief?.ready()?'daily':'hub'
     for(const a of ['fhHome','kbHome']){
       const on=bar.dataset.section===(a==='fhHome'?'hub':'daily')
       const el=bar.querySelector('[data-kn='+a+']')
       el.classList.toggle('on',on);el.setAttribute('aria-pressed',String(on))
     }
   }
   function row(r){
     const kind=html(r.kind),meta=r.snippet||r.question||r.reason||r.coverage
     const label=r.pending?'新版待核':due(r)?'待复查':r.state
     return `<button type="button" class="fh-row" data-kn="read" data-value="${html(r.id)}">
       <i data-type="${kind}">${icon(symbols[r.kind]||'file',20)}</i>
       <span><strong>${r.star?icon('star',14):''}${html(r.title)}</strong>
       <small>${html([r.kind,r.subject,meta].filter(Boolean).join('　·　'))}</small></span>
       <em class="${r.pending||due(r)?'pending':''}">${html(label)}</em><time>${html(r.at.slice(5,10))}</time>${icon('next',14)}
     </button>`
   }
   function collection(rows){
     const all=x.rows.filter(available).filter(r=>(x.kind==='全部类型'||r.kind===x.kind)&&KnowledgeDesk.contains(r,x.folder))
     const filtered=x.q||x.kind!=='全部类型'||x.filter!=='全部'||all.length
     const count=k=>all.filter(r=>k==='全部'||(k==='已收藏'?r.star:k==='待复查'?due(r):r.state===k)).length
     const title=x.q?'检索结果':x.folder||'个人知识中枢'
     const subset=ranges.includes(x.filter)?rows.filter(available):rows
     const labels=ranges.includes(x.filter)?ranges:[...ranges,x.filter]
     const page=$('knPage')
     page.innerHTML=`<div class="fh-hub">
       <header>${constellation()}<div>${x.folder||x.q?b('fhHome','全部资料','back'):`<small>${icon('knowledge',16)} 本机知识库　/　${all.length} 份资料</small>`}
       <h1>${html(title)}</h1>
       <form id="fhFind">${icon('search',17)}<input type="search" aria-label="检索知识库" maxlength="160" placeholder="搜索标题、正文、标签或批注" value="${html(x.q)}">
        <button type="submit">搜索</button></form></div>
       </header>
       <div class="fh-nav">
         ${b('fhLinks','同题线索','compare')+b('fhSearch','语义关联','search')+b('research','研究专题','folder')+b('plans','研究计划','tune')+b('decisions','决策复盘','refresh')}
       </div>
       ${x.folder?`<div class="fh-nav">${b('gather','查找资料','search')+(rows.length?b('report','总结目录','chat')+b('illustrate','图文笔记','write'):'')+(x.status?.config?.tracks?.[x.folder]?b('tracked','跟踪候选','rss'):b('watch','持续跟踪','rss'))}</div>`:''}
       <div class="fh-filters">${labels.map(k=>b('fhPick',k+(ranges.includes(k)?' '+count(k):''),'',k,x.filter===k?'on':'')).join('')}
         <select aria-label="中枢资料类型" id="fhKind">${$('knKind').innerHTML}</select></div>
       ${x.bad?`<p>有 ${x.bad} 条记录无法读取，原件已保留。</p>`:''}
       <div class="fh-rows">${subset.length?visible(x,subset).map(row).join('')+nextPage(x,subset):
         `<div class="fh-empty">${icon('knowledge',34)}<h2>${filtered||x.folder?'没有符合条件的资料':'从一份资料开始'}</h2>
          ${filtered?b('fhHome','清除筛选','back'):''}${b('add','收集资料','plus','','kn-primary')}</div>`}</div>
     </div>`
     $('fhKind').value=x.kind
     $('fhKind').onchange=e=>{$('knKind').value=e.target.value;$('knKind').onchange()}
     $('fhFind').onsubmit=e=>{
       e.preventDefault()
       if(!active()||busy)return
       const q=e.currentTarget.querySelector('input').value.trim()
       $('knQuery').value=q;$('knQuery').dispatchEvent(new Event('input'))
     }
   }
   // Results are local pointers. Never send the matches to the assistant or grant new access.
   function links(){
     guard()
     const doc=x.doc,zone=x.zone
     const initial=doc?.question||$('fhFind')?.querySelector('input').value||x.q
     modal(`<div class="stack fh-links" id="fhLinks">
       <h2>同题线索</h2><small>在${zone?'练习区':'正式库'}查找知识、读书想法、复盘和任务。仅在本机展示，不会加入 AI 对话。</small>
       <div><input id="fhTerm" type="search" maxlength="160" aria-label="问题或关键词" placeholder="输入关键词，用空格分开" value="${html(initial.length<=160?initial:'')}">
       <button type="button" id="fhLookup">查找</button></div>
       <small id="fhState" role="status">可用较短的关键词寻找不同场景下的相关记录。</small>
       <div id="fhHits"></div></div>`)
     const root=$('fhLinks'),term=$('fhTerm'),status=$('fhState'),hits=$('fhHits')
     let seq=0
     const ready=n=>active()&&x.doc===doc&&root.isConnected&&$('pop').open&&n===seq
     const matches=ref=>doc&&ref?.id===doc.id&&ref.version===doc.version&&(ref.epoch||1)===(doc.epoch||1)
     async function search(){
       const query=term.value.trim(),n=++seq
       hits.replaceChildren()
       if(!query){status.textContent='请先输入问题或关键词。';return}
       status.textContent='正在核对本机资料…'
       const words=query.toLowerCase().split(/\s+/)
       const hit=(...parts)=>words.every(w=>parts.some(s=>String(s||'').toLowerCase().includes(w)))
       const results=await Promise.allSettled([call(x,'List',{q:query}),api('bookThoughts',{scene:'read',q:query},zone),
         api('reviewList',{scene:'review',forReuse:true},zone),api('state',{},zone)])
       if(!ready(n))return
       const [vault,books,notes,state]=results.map(r=>r.value)
       const found=[]
       const add=(kind,row,label,title,detail,linked=false)=>found.push({kind,row,label,title,detail,linked})
       for(const r of vault?.rows||[])if(available(r)&&r.id!==doc?.id)
         add('knowledge',r,r.question===query?'同一问题':'知识库',r.title,r.subject+' · v'+r.version)
       for(const m of books?.items||[])add('book',m,'读书想法',m.title,m.snippet)
       for(const r of notes?.notes||[]){
         const linked=matches(r.evidence)||matches(r.research)
         if(!r.archived&&r.evidenceCurrent!==false&&(linked||hit(r.title,r.body)))
           add('note',r,'个人复盘',r.title||'未命名笔记',Review.scopeName(r.topic)+' · '+r.date,linked)
       }
       const scenes={invest:'投资任务',video:'视频选题',inspiration:'灵感收集',media:'创作任务',review:'复盘任务'}
       if(state?.practice===zone)for(const t of state.tasks){
         const linked=t.basis?.kind==='knowledge'&&matches(t.basis)
         if(scenes[t.scene]&&!t.blocked&&(linked||hit(t.title,t.next,t.step,...t.fields)))
           add('task',t,scenes[t.scene],t.title,t.state+' · '+t.step,linked)
       }
       found.sort((a,b)=>Number(b.linked)-Number(a.linked))
       const partial=results.some(r=>r.status==='rejected')||vault?.bad||notes?.unreadable
       status.textContent=(found.length?found.length+' 条线索，按来源或关键词匹配':'没有匹配的线索')+
         (books?.more?' · 读书想法仅显示前 40 条':'')+(partial?' · 部分资料无法读取':'')
       hits.innerHTML=found.map((r,i)=>`<button type="button" data-hit="${i}" data-type="${r.kind}">
         <small>${r.label}</small><span><b>${html(r.title)}</b><small>${r.linked?'引用当前版本 · ':''}${html(r.detail)}</small></span>${icon('next',15)}</button>`).join('')
       hits.onclick=async e=>{
         const target=e.target.closest('[data-hit]')
         if(!target||!ready(n)||busy)return
         const {row:r,kind}=found[Number(target.dataset.hit)]
         try{
           guard()
           if(kind==='knowledge'){
             return await read(x,r.id,{verify:current=>{
               if(!ready(n))return false
               if(!available(current)||current.rev!==r.rev)throw Error('资料已变更，请重新查找。')
               $('pop').close()
               return true
             }})
           }
           if(await flushWorkspace()==='saving')throw Error('请等待当前内容保存完成。')
           if(!ready(n))return
           if(kind==='task'){
             await sync({zone})
             if(!S.tasks.some(t=>t.id===r.id&&t.rev===r.rev&&t.scene===r.scene&&!t.blocked))throw Error('任务已变更，请重新查找。')
           }
           if(kind==='note'){
             const fresh=await api('reviewList',{scene:'review',forReuse:true},zone)
             if(!fresh.notes.some(t=>t.id===r.id&&t.rev===r.rev&&!t.archived&&t.evidenceCurrent!==false))throw Error('复盘已变更，请重新查找。')
           }
           if(!ready(n))return
           $('pop').close()
           const {book,version,editionRev,chapter,id,rev}=r
           if(kind==='book')return await doAction('findBook',JSON.stringify({book,version,editionRev,chapter,id,rev}))
           await doAction(kind==='task'?'open':'reviewNote',id)
         }catch(err){if(ready(n))status.textContent=err.message;else if(active())toast(err.message)}
       }
     }
     term.oninput=()=>{seq++;hits.replaceChildren();status.textContent='回车查找当前关键词。'}
     term.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();search()}}
     $('fhLookup').onclick=search
     term.focus();term.select()
   }
   function nextSteps(){
     const doc=x.doc,selection=x.reading.snapshot()
     const current=()=>active()&&Knowledge.canOrganize(doc)&&!doc.pending
     if(!current())throw Error('请保存草稿并打开已核对的当前版本。')
     const verify=async()=>{
       const fresh=await call(x,'Read',{id:doc.id})
       if(!current()||fresh.rev!==doc.rev||fresh.version!==doc.version||fresh.pending||!available(fresh))
         throw Error('资料已变化，请重新打开当前版本。')
     }
     const item=(id,symbol,name,detail)=>`<button type="button" data-next="${id}">
       ${icon(symbol,20)}<span><b>${name}</b><small>${detail}</small></span>${icon('next',16)}</button>`
     modal(`<div class="stack" id="fhNext"><h2>转为行动</h2>
       <small>${html(doc.displayTitle||doc.versions[doc.version-1].title)} · v${doc.version}</small>
       ${item('task','write','复盘任务','引用原文，写下下一步和复查日期。')}
       ${x.plans?item('plan','tune','研究计划','带入研究问题，编排公开来源与检索步骤。'):''}
       ${item('video','board','视频选题','起草开场问题和下一步，原文保留在知识库。')}
       ${item('review','refresh','个人复查',doc.reviewAt?'已安排在 '+html(doc.reviewAt):'设定复查日期，到期后在知识中枢查看。')}
       <small role="status"></small></div>`)
     const root=$('fhNext')
     root.onclick=async e=>{
       const el=e.target.closest('[data-next]')
       if(!el||!current())return
       el.disabled=true
       try{
         await verify()
         if(!root.isConnected||!$('pop').open)return
         const kind=el.dataset.next
         if(kind==='plan')return x.plans.fromMaterial(doc,verify)
         if(kind==='review'){
           modal(`<div class="stack"><h2>个人复查</h2>
             <b>${html(doc.displayTitle||doc.versions[doc.version-1].title)}</b>
             ${field('fhDate','复查日期',doc.reviewAt||Review.stamp(),0,'','date')}
             <small>留空可取消复查。只更新本机知识库的待复查列表。</small></div>`,'保存复查日期',async()=>{
             if(!current())throw Error('请重新打开资料。')
             const reviewAt=val('fhDate')
             if(reviewAt&&reviewAt<Review.stamp())throw Error('请选今天或之后的日期。')
             await update(x,{reviewAt})
             if(active())toast(reviewAt?'已安排复查 · '+reviewAt:'已取消复查。')
           })
           return
         }
         KnowledgeOutcomes.open(x,call,kind,selection)
       }catch(err){if(root.isConnected)root.querySelector('[role=status]').textContent=err.message}
       finally{el.disabled=false}
     }
   }
   function studyBar(){
     return `<div class="fh-study"><b>${icon('knowledge',16)} 流萤研读</b>
       ${b('semantic','相关原文','search')+b('study','归纳证据','','synthesis')+b('compare','多篇对照','','contrast')+b('study','寻找反例','','limits')}
       ${b('fhQuestion','记为在研问题')}
       ${x.doc.runs?.length?b('fhRuns','研读记录 · '+x.doc.runs.length):''}
       ${b('fhNext','转为行动','next')}</div>`
   }
   async function run(a,k){
     if(!active())return
     if(a==='fhLinks')return links()
     if(a==='fhQuestion'){
       guard()
       return KnowledgeOutcomes.open(x,call,'question')
     }
     if(a==='fhNext')return nextSteps()
     if(a==='fhSearch')return x.semantic({query:$('fhFind').querySelector('input').value.trim()})
     if(a==='fhRuns')return $('ksRuns')?.scrollIntoView({block:'start'})
     if(a==='fhHome'){
       guard()
       const request=++x.request
       clear(x);x.briefHome=false;x.drawer=false;x.returnTo=null;$('kdPreview').hidden=true
       x.reading.sync()
       await list(x)
       if(active()&&request===x.request)render(x)
     }
     if(a==='fhPick'){
       x.filter=k;x.limit=40
       render(x)
     }
   }
   return {collection,toolbar,run,studyBar}
 }
 return {connect}
})()
