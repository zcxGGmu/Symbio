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
     const all=x.rows.filter(available).filter(r=>KnowledgeDesk.contains(r,x.folder))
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
         ${b('semantic','语义关联','search')+b('research','研究专题','folder')+b('plans','研究计划','tune')+b('decisions','决策复盘','compare')}
       </div>
       ${x.folder?`<div class="fh-nav">${b('gather','查找资料','search')+(rows.length?b('report','总结目录','chat')+b('illustrate','图文笔记','write'):'')+(x.status?.config?.tracks?.[x.folder]?b('tracked','跟踪候选','rss'):b('watch','持续跟踪','rss'))}</div>`:''}
       <div class="fh-filters">${labels.map(k=>b('fhPick',k+(ranges.includes(k)?' '+count(k):''),'',k,x.filter===k?'on':'')).join('')}
         <select aria-label="中枢资料类型" id="fhKind">${$('knKind').innerHTML}</select></div>
       ${x.bad?`<p>有 ${x.bad} 条记录无法读取，原件已保留。</p>`:''}
       <div class="fh-rows">${subset.length?visible(x,subset).map(row).join('')+nextPage(x,subset):
         `<div class="fh-empty">${icon('knowledge',34)}<h2>${x.q||all.length||x.folder?'没有符合条件的资料':'从一份资料开始'}</h2>
          ${x.q||all.length?b('fhHome','清除筛选','back'):''}${b('add','收集资料','plus','','kn-primary')}</div>`}</div>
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
   async function run(a,k){
     if(!active())return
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
   return {collection,toolbar,run}
 }
 return {connect}
})()
