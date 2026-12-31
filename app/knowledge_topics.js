'use strict'
// Report editing is explicit. No model is called while browsing or collecting.
const KnowledgeTopics=(()=>{
 function connect(x,{call,button,live,list,read,reset}){
   const topics=()=>Object.keys(x.status.config.focus.topics)
   const settings=t=>x.status.config.focus.topics[t]
   const available=r=>r&&!r.trashed&&!['已忽略','已撤回'].includes(r.state)
   const source=r=>available(r)&&!r.sources&&!r.repoVersion&&r.kind!=='研究报告'
   const related=(r,t)=>KnowledgeDesk.paths(r).some(s=>s.split(' / ')[0].toLowerCase()===t.toLowerCase())
   const describe=r=>[r.coverage,r.locator,'v'+r.version,r.pending?'新版待核':''].filter(Boolean).join(' · ')
   const ptr=r=>({id:r.id,rev:r.rev})
   const edition=(rows,t)=>rows.find(r=>r.topicSeries===t)
   const included=(v,r)=>v?.sources?.some(s=>s.id===r.id&&s.version===r.version&&s.epoch===(r.epoch||1))
   let draft,busy=false
   const guard=()=>{if(!live())throw Error('资料区已变化，请重新打开。')}
   const resume=()=>draft?button('ktResume','继续核订 · '+(draft.p.name||draft.d.topic),'write','','on'):''
   const canFetch=(r,v)=>v.url&&!v.origin&&!r.pending&&!v.url.startsWith('https://github.com/')
   function tools(r,v){
     if(!available(r))return ''
     if(r.topicSeries)return button('ktChoose','更新专题长文','write',r.topicSeries,'on')+resume()
     if(v.sources||v.origin?.archive)return ''
     return (v.body?button('ktStudy','深读并更新长文','write',r.id,'on'):'')+
       (canFetch(r,v)?button('ktOriginal','补全原文','',r.id):'')+resume()
   }
   async function overview(){
     const {rows}=await call(x,'List')
     guard()
     const other=rows.filter(r=>available(r)&&r.kind==='研究报告'&&r.sources?.length&&!r.topicSeries)
     modal(`<div class="stack kb-dialog kt-overview"><h2>专题长文</h2>
       <div class="kb-row">${button('research','自定义研究专题','write')}</div>
       <small>每个方向保留一篇持续修订的长文。选感兴趣的材料，核对研读结果后保存下一版。同一材料可以用于多个专题。</small>
       ${resume()}
       ${other.length?'<details><summary>独立长文 · '+other.length+' 篇，可继续补充视频与博客</summary>'+other.map(r=>
         '<section class="kb-digest"><b>'+html(r.title)+'</b><div class="kb-row">'+button('kbRead','阅读 v'+r.version,'file',r.id)+
         button('kvExtend','增量更新','write',r.id)+'</div></section>').join('')+'</details>':''}
       ${topics().map(t=>{
         const report=edition(rows,t),candidates=rows.filter(r=>source(r)&&related(r,t))
         const n=candidates.filter(r=>!included(report,r)).length
         return `<section class="kb-digest"><div class="kb-row"><b>${html(t)}</b>
         <small>${report?'v'+report.version+' · '+(report.sources||[]).length+' 份依据':'尚未成文'}　·　${n} 份待整合</small></div>
         <p>${html(settings(t).question)}</p><div class="kb-row">
         ${report?button('kbRead','阅读当前版','file',report.id)+button('kvExtend','视频 / 博客增量更新','write',report.id):''}
         ${button('ktChoose',report?'选择材料更新':'开始第一版','write',t,'on')}</div></section>`
       }).join('')}</div>`)
   }
   function original(r){
     if(!r||r.id!==x.doc?.id)return
     const v=r.versions[r.version-1]
     modal(`<div class="stack kb-dialog"><h2>取回公开原文</h2><b>${html(v.title)}</b><small>${html(v.url)}</small>
       <p id="ktProgress">将联网读取此公开来源，arXiv 使用对应版本的 PDF。成功后保存本地待核版本，核对并设为当前版后再研读。不会调用模型。</p></div>`,'获取并保留原文',async()=>{
       guard()
       const progress=$('ktProgress')
       progress.textContent='正在读取公开原文…'
       const res=await call(x,'TopicOriginal',ptr(r))
       if(!live())return
       await list(x)
       if(!live()||x.doc?.id!==r.id)return
       await read(x,r.id,{repoVersion:res.pending})
       toast(res.pending?'已打开待核版，请核对后设为当前版本。':'此原文已在历史版本中。')
     })
   }
   async function choose(id='',preferred=''){
     if(busy)throw Error('本轮研读还在进行，请稍候。')
     const {rows}=await call(x,'List')
     guard()
     const {topics:custom}=await call(x,'ResearchList')
     guard()
     const studies=custom.filter(t=>t.folder&&!t.archived)
     const study=key=>studies.find(t=>t.series===key)
     const matchesTopic=(r,t)=>study(t)?KnowledgeDesk.paths(r).some(p=>p===study(t).folder||p.startsWith(study(t).folder+' / ')):related(r,t)
     if(preferred&&preferred.startsWith('custom-')&&!study(preferred))throw Error('请在研究专题中检查关联目录和归档状态。')
     const optionsById=rows.filter(source)
     const selected=optionsById.find(r=>r.id===id)
     if(id&&!selected)throw Error('请先核对当前资料。')
     const keys=[...studies.map(t=>t.series),...topics()]
     const start=preferred||keys.find(t=>selected&&matchesTopic(selected,t))||topics()[0]
     const checked=new Set(id?[id]:[])
     modal(`<div class="stack kb-dialog kt-plan"><h2>深读并更新长文</h2>
       ${'<label>专题<select id="ktTopic">'+keys.map(k=>'<option value="'+html(k)+'" '+(k===start?'selected':'')+'>'+html(study(k)?'我的专题 · '+study(k).title:k)+'</option>').join('')+'</select></label>'}
       ${field('ktQuestion','这次重点研究什么',(study(start)||settings(start)).question,2,'','text',300)}
       <div id="ktPrior"></div>
       <div class="kb-row"><b id="ktCount"></b><input id="ktSearch" type="search" placeholder="查找书架材料" aria-label="搜索书架材料"></div>
       <div id="ktMaterials"></div>
       <div class="kb-row"><small>根据当前版本研读。摘要只支持初步判断，需要全文时先打开相应资料，点「补全原文」。</small>
       ${id&&x.doc?.id===id&&canFetch(x.doc,x.doc.versions[x.doc.version-1])?button('ktOriginal','先补全这份原文','',id,'on'):''}</div>
       ${select('ktBackend','研读方式',['DSH','Codex','自己写'],Board.knowledgeCodex()?'Codex':'DSH')}
       <small>预览时只在本机整理依据。旧稿正文、引用标题和勾选材料的选段会在发送前列出。勾选手写文章会包含其正文。</small>
       </div>`,'预览研读材料',async()=>{
         guard()
         if(draft&&!confirm('继续将替换本次打开知识收集后尚未保存的专题草稿，继续吗？'))return
         const topic=val('ktTopic'),question=val('ktQuestion').trim()
         const d={topic,question,materials:[...checked].map(k=>ptr(optionsById.find(r=>r.id===k))),
           backend:({'DSH':'dsh','Codex':'codex','自己写':'local'})[val('ktBackend')],restart:!!$('ktRestart')?.checked}
         if(!checked.size||checked.size>4)throw Error('请勾选 1 至 4 份资料。')
         const marker=$('ktTopic')
         const p=await call(x,'TopicPreview',d)
         if(live()&&marker===$('ktTopic')&&$('pop').open)preview({...d,signature:p.signature},p)
       })
     function count(){$('ktCount').textContent='已选 '+checked.size+' / 4 份'}
     function filter(){
       const t=val('ktTopic'),old=edition(rows,t),q=val('ktSearch').trim().toLowerCase()
       const weight=r=>checked.has(r.id)?0:matchesTopic(r,t)?included(old,r)?2:1:3
       const matches=optionsById.filter(r=>!q||[r.title,r.subject,r.author].join(' ').toLowerCase().includes(q))
       matches.sort((a,b)=>weight(a)-weight(b))
       $('ktMaterials').innerHTML=matches.map(r=>`<label><input type="checkbox" value="${html(r.id)}" ${checked.has(r.id)?'checked':''}>
         <span>${html(r.title)}<small>${html(r.subject+' · '+describe(r))}${included(old,r)?' · 已引用':''}</small></span></label>`).join('')||
         '<p>没有匹配的原始材料。请先在今日收集中收录。</p>'
       count()
     }
     function change(){
       const t=val('ktTopic'),old=edition(rows,t)
       $('ktQuestion').value=(study(t)||settings(t)).question
       $('ktPrior').innerHTML=old?`<small>在 v${old.version} 上修订，已有 ${old.sources.length} 份依据。旧稿和引用默认保留。</small>
       <label><input id="ktRestart" type="checkbox">仅用本次材料重写，新版本不沿用旧稿与旧依据</label>`:'<small>首次保存时创建这个专题的长文。</small>'
       filter()
     }
     $('ktSearch').oninput=filter
     $('ktMaterials').onchange=e=>{
       const el=e.target
       if(el.checked&&checked.size===4){el.checked=false;toast('一次最多选择 4 份。');return}
       if(el.checked)checked.add(el.value)
       else checked.delete(el.value)
       count()
     }
     $('ktTopic').onchange=change
     change()
   }
   function refs(p){
     return p.sources.map(s=>`<div class="kt-ref"><b>${html(s.marker)}</b>
       <span>${html(s.title)}<small>${s.selected?'本次选读':'上版沿用'} · ${html(s.coverage)}${s.partial?' · 仅部分段落':''} · v${s.version}</small></span></div>`).join('')
   }
   function scope(d,p){
     return `<small>${html(p.name||d.topic)+(p.folder?" · "+html(p.folder):"")} · ${p.baseVersion?'v'+p.baseVersion+' → ':''}v${p.edition}${d.restart?' · 重新编写':''} · ${html(d.question)}</small>`
   }
   function preview(d,p){
     const manual=d.backend==='local',enabled=!!p.ticket,backend=d.backend==='codex'?'Codex':'DSH'
     modal(`<div class="stack kb-dialog kt-plan"><h2>核对研读范围</h2>${scope(d,p)}<div>${refs(p)}</div>
       <details><summary>${manual?'查看本轮材料':'查看发送内容'} · ${p.prompt.length} 字</summary><pre>${html([p.instructions,p.prompt].filter(Boolean).join('\n\n'))}</pre></details>
       <p id="ktTask">${manual?'在本机校订，不发送给模型。':enabled?html([backend,p.runtime.model,p.runtime.host].filter(Boolean).join(' · '))+'　发送一次，可能产生费用。生成后先预览，不会直接写入。':html(p.runtime?.error||'模型不可用，可先自己写。')}</p>
       </div>`,manual||!enabled?'自己写':'发送并研读',async()=>{
       guard()
       if(busy)throw Error('正在研读，请稍候。')
       const el=$('ktTask')
       let result={body:p.previous,warning:''}
       if(!manual&&enabled){
         busy=true
         el.textContent='正在研读… 关闭弹窗后可在「专题长文」继续核订，离开知识收集会丢失未保存的草稿。'
         try{result=await call(x,'TopicGenerate',{...d,ticket:p.ticket})}
         finally{busy=false}
       }
       if(!live())return
       draft={d,p,...result}
       if(el===$('ktTask')&&$('pop').open)edit()
       else toast('专题初稿已就绪，可在「专题长文」继续核订。')
     })
   }
   function edit(){
     if(!draft)throw Error('本次打开知识收集后尚无未保存草稿。')
     const current=draft,{d,p,model,warning}=draft
     modal(`<div class="stack kb-dialog kt-plan"><h2>${html(p.title)} · 核订</h2>${scope(d,p)}
       ${model?'<small>'+html(model)+' 生成的草稿，请核实结论与引用。</small>':''}
       ${warning?'<p class="kt-warn">'+html(warning)+'</p>':''}
       ${p.previous?'<details><summary>对照上一版 · v'+p.baseVersion+'</summary><pre>'+html(p.previous)+'</pre></details>':''}
       <details><summary>研读原文与可用引用</summary><pre>${html(p.prompt)}</pre></details>
       ${field('ktBody','本版完整正文 · Markdown',draft.body,15,'在判断后引用下方标记。','text',36000)}
       <small>每份依据至少引用一次。保存时核对版本和引用位置，事实仍需人工核实。旧版保留，可在资料属性回看。草稿仅在本次打开的知识收集中暂存。</small>
       <div>${refs(p)}</div></div>`,'确认保存 v'+p.edition,async()=>{
       guard()
       const body=val('ktBody').trim()
       if(body.length>36000)throw Error('正文最多 36000 字。')
       const res=await call(x,'TopicSave',{...d,body})
       if(!live())return
       if(draft===current)draft=null
       $('pop').close()
       reset(x);x.briefHome=false
       await list(x)
       if(!live())return
       await read(x,res.id)
       x.actions.filed?.(x.folder)
       toast('长文已更新至 v'+res.version+'，可在资料属性核对。')
     })
     $('ktBody').oninput=e=>{current.body=e.target.value}
   }
   function action(a,k){
     if(a==='ktResume')return edit()
     if(a==='ktChoose')return choose('',k)
     if(a==='ktStudy')return choose(k)
     if(a==='ktOriginal'&&k===x.doc?.id)return original(x.doc)
   }
   return {action,choose,overview,tools,hasDraft:()=>!!draft||busy}
 }
 return {connect}
})()
