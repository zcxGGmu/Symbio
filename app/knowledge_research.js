'use strict'
// Local topic navigation never sends a question or grants library-wide access.
const KnowledgeResearch=(()=>{
 const button=(op,label,key='',style='')=>'<button type="button" class="'+style+'" data-krx="'+op+'" data-key="'+html(key)+'">'+html(label)+'</button>'
 const inFolder=(r,folder)=>folder&&KnowledgeDesk.paths(r).some(p=>p===folder||p.startsWith(folder+' / '))
 const active=r=>!['已忽略','已撤回'].includes(r.state)
 function connect(x,{call,live,refresh}){
   const guard=()=>{if(!live())throw Error('资料区已切换，请重新打开。')}
   async function show(current='',coverage=false){
     const [{topics,today},shelf]=await Promise.all([call(x,'ResearchList'),call(x,'List',{q:''})])
     guard()
     const items=shelf.rows.filter(active)
     const entries=topics.map(t=>{
       const report=items.find(r=>r.topicSeries===t.series)
       const sources=items.filter(r=>inFolder(r,t.folder)&&!r.sources&&!r.repoVersion&&r.kind!=='研究报告')
       const pending=sources.filter(r=>!report?.sources?.some(s=>s.id===r.id&&s.version===r.version&&(r.epoch||1)===s.epoch))
       return {...t,report,sources,pending}
     })
     const entry=entries.find(t=>t.id===current)
     if(current&&!entry)throw Error('没有找到这个专题，请重新选择。')
     const due=t=>t.due?'<small class="'+(!t.archived&&t.due<=today?'krx-due':'')+'">'+html(t.due)+(t.due<=today?' · 到期复查':' · 复查')+'</small>':''
     const card=t=>'<button class="krx-card" data-krx="open" data-key="'+t.id+'" type="button">'+
       '<strong>'+html(t.title)+'</strong><span>'+html(t.question)+'</span><small>'+html(t.folder||'目录已移除 · 请重新关联')+
       '　·　'+t.sources.length+' 份材料　·　'+(t.report?'长文 v'+t.report.version:'尚未成文')+'</small>'+due(t)+'</button>'
     const archived=entries.filter(t=>t.archived)
     const open=entries.filter(t=>!t.archived).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
     const summary='<h2>研究专题</h2><small>让一个问题跟随一个目录。持续补充材料、记录判断，下一次复查时继续写同一篇长文。</small>'+
       '<div class="krx-actions">'+button('new','＋ 新建专题','','primary')+button('rules','持续关注')+button('preset','预设专题长文')+button('sharing','跨场景授权')+'</div>'+
       (open.map(card).join('')||'<p>还没有进行中的专题。也可以在底部会话中说「请在当前目录创建长期研究专题」，并写下你的问题。</p>')+
       (archived.length?'<details><summary>已归档 · '+archived.length+'</summary>'+archived.map(card).join('')+'</details>':'')
     const material=r=>'<button type="button" class="krx-row" data-krx="read" data-key="'+r.id+'"><span>'+html(r.title)+'</span><small>v'+r.version+(r.pending?' · 新版待核':'')+'</small></button>'
     function detail(t){
       const enabled=t.folder&&!t.archived
       return '<div class="krx-actions">'+button('back','‹ 研究专题')+button('edit','编辑专题')+button('toggle',t.archived?'恢复专题':'归档专题')+'</div>'+
         '<h2>'+html(t.title)+'</h2><strong>'+html(t.question)+'</strong><small>'+html(t.folder||'原目录已移除，请编辑专题重新关联')+
         (t.archived?'　·　已归档':'')+'</small>'+due(t)+
         (t.facets.length?'<div class="krx-tags">'+t.facets.map(f=>'<span>'+html(f)+'</span>').join('')+'</div>':'')+
         '<div class="krx-actions">'+(enabled?button('chat','在会话中研究','','primary')+button('progress','研究进度与续研')+button('write',t.report?'更新专题长文':'撰写第一版')+button('coverage','关联与盲区')+button('semantic','语义关联')+button('radar','研究雷达')+button('folder','打开目录')+button('rules','持续关注'):'')+'</div>'+
         (enabled?'<small>在会话中研究会打开该目录（含子目录）并填入问题，核对范围后再发送。撰写时可自行选材。</small>':'')+
         (t.report?'<b>专题长文</b>'+material(t.report):'')+
         '<b>目录材料 · '+t.sources.length+' 份</b><small>其中 '+t.pending.length+' 份尚未在长文中引用当前版本。包含讨论、摘要和笔记。原文命中数请看「关联与盲区」。</small>'+
         '<div class="krx-files">'+t.pending.concat(t.sources.filter(r=>!t.pending.includes(r))).map(material).join('')+'</div>'
     }
     const scope=entry&&{series:entry.series,topicRev:entry.rev,folder:entry.folder}
     const result=coverage?await call(x,'ResearchInsights',scope):null
     guard()
     function insights(t){
       const files=new Map(items.map(r=>[r.id,r]))
       const facet=(f,i)=>'<section class="krx-gap"><b>'+html(f.term)+'</b> · '+html(f.status)+
         '<small>原文 '+f.count+' 份'+(result.report?' · 其中长文已引用 '+f.cited+' 份':'')+(f.pending?' · 全部匹配中有新版待核 '+f.pending+' 份':'')+'</small>'+
         f.buckets.map(b=>'<details><summary>'+(b.kind==='original'?'查看匹配原文':html(b.label)+' · '+b.count+' 份')+(b.count>5?'（前 5 份）':'')+'</summary>'+
           b.examples.map(k=>files.has(k)?material(files.get(k)):'').join('')+'</details>').join('')+
         button('follow','带到会话补查',i)+'</section>'
       const related=s=>{
         const r=files.get(s.id)
         if(!r||r.rev!==s.rev)return ''
         return '<section class="krx-gap">'+material(r)+'<small>'+html(KnowledgeDesk.paths(r)[0])+' · '+html(s.reasons.join('　'))+'</small>'+
           (s.link?button('link','保留原处并关联',r.id):'')+'</section>'
       }
       return '<div class="krx-actions">'+button('open','‹ 返回专题',t.id)+button('edit','调整方向')+button('semantic','语义关联')+'</div>'+
         '<h2>关联与盲区 · '+html(t.title)+'</h2><small>在本机按方向匹配目录及子目录的当前标题和正文。仅原文正文命中计入原文数。同一份资料只算一次，来源是否独立仍需核实。未命中可能是用词不同。</small>'+
         (result.bad?'<b>有 '+result.bad+' 份资料无法读取，统计可能不全。</b>':'')+
         (result.stale?'<b>长文有 '+result.stale+' 条引用已变化或不可用，请核对原文。</b>':'')+
         (result.facets.map(facet).join('')||'<p>请先在「调整方向」里添加关键词，每行一个。</p>')+
         '<b>本区的相关资料与报告 · '+result.total+'</b><small>按引用、方向和共同标签推荐，最多显示 15 份。关联不会移动原件，之后两处共享修改。</small>'+
         (result.related.map(related).join('')||'<small>暂未找到其他关联。</small>')
     }
     modal('<div class="stack krx" id="krxMain">'+(coverage?insights(entry):entry?detail(entry):summary)+'</div>')
     const main=$('krxMain')
     main.onclick=async e=>{
       const b=e.target.closest('[data-krx]')
       if(!b||b.disabled)return
       const op=b.dataset.krx,key=b.dataset.key
       b.disabled=true
       try{
         guard()
         if(op==='radar')await x.radar.show(entry.series)
         if(op==='semantic')await KnowledgeSemantic.open(x,call,scope,()=>show(entry.id,coverage),async()=>{await refresh();guard();await show(entry.id)})
         if(op==='progress')await progress(entry,scope)
         if(op==='coverage')await show(entry.id,true)
         if(op==='link'){
           const match=result.related.find(r=>r.id===key&&r.link)
           const file=items.find(r=>r.id===key)
           if(match&&confirm('将「'+file.title+'」同时关联到「'+entry.folder+'」？原位置保留，之后两处共享修改。')){
             await call(x,'ResearchLink',{...scope,id:key,rev:match.rev,confirm:true})
             guard()
             await refresh()
             await show(entry.id,true)
           }
         }
         if(op==='open')await show(key)
         if(op==='new'||op==='edit')edit(shelf,entry)
         if(op==='sharing')await x.sharing()
         if(op==='rules')await x.rules(entry?.folder||x.folder)
         if(op==='preset')await x.topics.overview()
         if(op==='back')await show()
         if(op==='write')await x.topics.choose('',entry.series)
         if(op==='toggle'&&confirm(entry.archived?'恢复此专题？':'归档后仍保留目录、长文和历史，不会停止独立设置的跟踪。')){
           await call(x,'ResearchSave',{id:entry.id,rev:entry.rev,toggle:true,confirm:true})
           guard()
           await x.brief?.checkFollowups(true);x.radar?.badge()
           await show()
         }
         if(['chat','folder','read','follow'].includes(op)){
           $('pop').close()
           const id=op==='read'?key:''
           const target=id&&items.find(r=>r.id===key)
           await Knowledge.start({folder:target&&!inFolder(target,entry.folder)?KnowledgeDesk.paths(target)[0]:entry.folder,id})
           guard()
           if(op==='follow'){
             Review.expandKnowledgeChat?.()
             await Board.insertReview('研究问题：'+entry.question+'\n请在「'+entry.folder+'」及子目录中补查「'+entry.facets[Number(key)]+'」，用近义词交叉检索，区分原文、实测和讨论，列出依据、版本和证据缺口，再建议下一步应收集什么。暂不联网或写入。')
           }
           if(op==='chat'){
             Review.expandKnowledgeChat?.()
             await Board.insertReview('围绕研究专题「'+entry.title+'」，只在「'+entry.folder+'」及其子目录中检索已有资料。研究问题：'+entry.question+
               (entry.facets.length?'\n重点核对：'+entry.facets.join('、'):'')+'\n请标出来源、版本、分歧和尚缺的证据，先不要改动资料。')
           }
         }
       }catch(err){toast(err.message)}finally{b.disabled=false}
     }
   }
   async function progress(t,scope){
     const s=await call(x,'ProgressRead',scope)
     guard()
     const args={...scope,signature:s.signature}
     const e=s.entry
     const text='请继续上次研究。以下是我核对过的工作记录，仍需以原文为准。\n'+s.text+
       '\n请先整理进展、冲突和下一步，暂不联网或写入。'
     const labels={work:'已完成工作',conclusions:'阶段结论与依据',questions:'未解决的问题',gaps:'证据缺口',nextStep:'下次先做什么',judgment:'我的个人判断 · 仅本地和备份，不带入会话'}
     const body=Object.keys(labels).map(k=>field('kpg-'+k,labels[k],e[k],2,'','text',1400)).join('')
     modal('<div class="stack krx" id="kpg"><h2>研究进度 · '+html(t.title)+'</h2>'+
       (s.local?'':'<strong>已重新关联目录。下方原记录仅供本地核对，保存后归入新目录。</strong>')+
       '<details open><summary>续研输入预览 · 不会自动发送</summary><pre>'+html(text)+'</pre></details>'+
       '<div class="krx-actions">'+button('resume','填入底部会话','','primary')+button('back','返回专题')+'</div>'+
       (s.tasks.length?'<details><summary>同目录任务</summary>'+s.tasks.map(j=>button('plan',j.title+' · '+j.status,j.id)).join('')+'</details>':'')+
       '<small>修改后先保存，再带到会话。进度独立于全局个人记忆。'+(e.at?'上次记录于 '+html(e.at.slice(0,16).replace('T',' ')):'')+'</small>'+
       select('kpgStage','当前阶段',s.stages,e.stage)+body+'</div>','保存研究进度',async()=>{
         const values=Object.fromEntries(Object.keys(labels).map(k=>[k,val('kpg-'+k)]))
         await call(x,'ProgressSave',{...args,...values,stage:val('kpgStage'),confirm:true})
         if(live()&&$('pop').open&&$('kpg')===root){x.radar?.badge();await progress(t,scope)}
       })
     const root=$('kpg')
     let dirty=false
     root.oninput=()=>{dirty=true}
     root.onclick=async ev=>{
       const b=ev.target.closest('[data-krx]')
       if(!b||b.disabled)return
       if(dirty)return alert('请先保存进度，以免丢失修改。')
       b.disabled=true
       try{
         if(b.dataset.krx==='back')return await show(t.id)
         if(b.dataset.krx==='plan')return await x.plans.open(b.dataset.key)
         const current=await call(x,'ProgressResume',args)
         guard()
         if(current.text!==s.text||dirty||!$('pop').open||$('kpg')!==root)return
         if(x.doc&&KnowledgeEditor.hasDraft(x.zone,x.doc.id))throw Error('请先保存当前文档草稿。')
         $('pop').close()
         await Knowledge.start({folder:t.folder})
         guard()
         if(x.folder!==t.folder||x.doc)throw Error('目录已切换，请重新核对。')
         Review.expandKnowledgeChat?.()
         await Board.insertReview(text)
       }catch(err){alert(err.message)}finally{b.disabled=false}
     }
   }
   function edit(shelf,t){
     const dirs=new Map(shelf.folders.map(f=>[f.path,f.id]))
     const paths=new Set()
     for(const p of [...dirs.keys(),...shelf.rows.flatMap(KnowledgeDesk.paths)])KnowledgeDesk.expand({tree:paths},p)
     const dest=t?t.folder:x.folder
     modal('<div class="stack krx"><h2>'+(t?'编辑':'新建')+'研究专题</h2>'+
       field('krxTitle','专题名称',t?.title||'',0,'如 城市水位变化','text',80)+
       field('krxQuestion','长期研究问题',t?.question||'',2,'什么因素会影响不同测站的读数？','text',300)+
       '<label>研究目录<select id="krxFolder"><option value="">选择已有目录</option>'+
       [...paths].sort().map(p=>'<option '+(dest===p?'selected':'')+'>'+html(p)+'</option>').join('')+
       '<option value="+" '+(!paths.size?'selected':'')+'>＋ 创建新目录</option></select></label>'+
       field('krxNew','新目录路径','',0,'可用 / 分层','text',80)+
       field('krxFacets','研究方向或关键词 · 选填，每行一个，最多 12 个',(t?.facets||[]).join('\n'),3,'风速\n测量误差','text',1211)+
       field('krxDue','下次复查 · 选填',t?.due||'',0,'','date')+
       '<small>专题按目录及子目录汇集资料。修改关联不会移动已有长文或开启自动收集。到期后，专题列表和今日收集的个人知识助手都会提示。'+(t?.archived?'保存编辑会恢复本专题。':'')+'</small></div>',
       '确认保存专题',async()=>{
         guard()
         const createFolder=$('krxFolder').selectedIndex===$('krxFolder').options.length-1
         const folder=createFolder?val('krxNew'):val('krxFolder')
         if(!folder)throw Error('请选择或填写目录。')
         const member=[...shelf.rows,...shelf.folders].filter(r=>r.path?r.path.startsWith(folder+' / '):inFolder(r,folder)).map(r=>r.id).sort()[0]
         const data={id:t?.id,rev:t?.rev,title:val('krxTitle'),question:val('krxQuestion'),due:val('krxDue'),folder,
           directory:dirs.get(folder)||null,member,createFolder,confirm:true,facets:val('krxFacets').split(/\n/).map(v=>v.trim()).filter(Boolean)}
         const result=await call(x,'ResearchSave',data)
         guard()
         await Promise.all([refresh(),x.brief?.checkFollowups(true),x.radar?.badge()])
         await show(result.id)
       })
     const f=$('krxFolder')
     f.onchange=()=>$('krxNew').parentElement.hidden=f.selectedIndex!==f.options.length-1
     f.onchange()
   }
   return {show}
 }
 return {connect}
})()
