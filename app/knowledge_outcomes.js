'use strict'
// A reading selection is a starting point. Only the reviewed, local snapshot is saved.
const KnowledgeOutcomes=(()=>{
 const labels={task:'复盘任务',video:'视频选题',project:'项目草稿',memory:'记忆候选'}
 const destinations={task:'个人复盘 · 待处理 · 设计小实验',video:'视频制作 · 待处理 · 选题与证据',project:'个人中枢 · 未归类 · 个人复盘负责',memory:'个人复盘 · 知识收集 · 待本人批准'}
 const clip=(text,n)=>Array.from(text).slice(0,n).join('')
 function open(x,call,initial='task',selection=x.reading.snapshot()){
   const doc=x.doc
   const current=()=>x.zone===practice&&Knowledge.canOrganize(doc)
   if(!current())throw Error('请先保存草稿并打开当前有效版本。')
   const v=doc.versions[x.v-1],title=doc.displayTitle||v.title
   if(doc.pending)throw Error('这份资料有待核新版，请先核对后再转化。')
   if(v.origin?.archive||!v.body.trim())throw Error('请打开含正文的资料、研究报告或 Markdown。')
   const picked=selection?.quote
   const project=S.hubAccess==='full'
   const research=initial==='question'
   let kind=research?'memory':initial,quote='',offset,hint=''
   if(picked){
     if(v.body.includes(picked)){
       quote=clip(picked,3200).trim()
       offset=selection.offset
       if(selection.truncated||quote!==picked)hint='已取选段前 3200 字，可缩短或重选。'
     }else hint='所选内容与原文不连续，请展开完整原文重新选择。'
   }else{
     const text=v.body.trimStart()
     quote=clip(text,360).trimEnd()
     offset=Array.from(v.body.slice(0,v.body.length-text.length)).length
     hint='未选段，已取开头最多 360 字，可缩短或重选。'
   }
   const drafts={
     task:{title:clip('验证 · '+title,110),next:'用一个实际案例检验这段结论，记录结果和反例。',due:''},
     video:{title:clip('选题 · '+title,110),hook:'',next:'核实核心事实，列出可用画面和待确认授权的素材。'},
     project:{title:clip(title,100),brief:'核对材料中的关键判断，完成一次小范围验证。',criteria:'记录验证过程、结果和适用边界。'},
     memory:research?{topic:clip(doc.question||title,65),kind:'目标',rule:clip(doc.question||'',250),except:''}:
       {topic:clip(title,65),kind:'经验',rule:clip(quote,250),except:''}
   }
   const updateQuote=(text,start)=>{
     const memory=drafts.memory
     if(!research&&memory.rule===clip(quote,250)&&(kind!=='memory'||val('koRule')===memory.rule)){
       memory.rule=clip(text,250)
       if(kind==='memory')$('koRule').value=memory.rule
     }
     quote=text;offset=start
   }
   const capture=()=>{
     for(const key in drafts[kind])drafts[kind][key]=val(key==='kind'?'koKindName':'ko'+key[0].toUpperCase()+key.slice(1))
     if(quote!==val('koQuote'))updateQuote(val('koQuote'))
   }
   function fields(){
     const d=drafts[kind]
     if(kind==='video')return field('koTitle','选题标题',d.title,0,'','text',110)+
       field('koHook','开场问题或核心冲突',d.hook,3,'用自己的话写下想让观众弄明白的问题','text',600)+
       field('koNext','下一步',d.next,2,'','text',600)+
       '<small>视频任务保留原文位置，不复制选段或私人批注。素材授权需单独核实。</small>'
     if(kind==='project')return field('koTitle','项目标题',d.title,0,'','text',100)+
       field('koBrief','项目简报',d.brief,3,'','text',600)+field('koCriteria','验收条件，每行一条',d.criteria,3,'','text',4000)+
       '<small>简报附原文位置和最多 300 字摘录。只建草稿，不启动项目或授权持续读取。</small>'
     if(kind==='memory')return '<div class="duo">'+select('koKindName','记忆类别',S.kinds,d.kind)+
       field('koTopic','主题',d.topic,0,'','text',65)+'</div>'+
       field('koRule',research?'我想持续跟踪的问题':'我希望记住的内容',d.rule,3,research?'写下想验证的问题或下一步':'用自己的话描述适用范围','text',250)+
       field('koExcept','例外或失效条件',d.except,2,'什么情况下要重新核对？','text',170)+
       (research?'<small>保留「目标」类别，批准后可在「长期记忆 → 在研问题」安排回看。仅在知识收集专题中匹配。</small>':'')+
       '<small>只保存候选，经本人另行批准后才可用于后续任务。</small>'
     return field('koTitle','任务标题',d.title,0,'','text',110)+
       field('koNext','下一步',d.next,3,'','text',600)+field('koDue','复查日（可选）',d.due,0,'','date')
   }
   function edit(){
     const options=Object.entries(labels).filter(([id])=>id!=='video'||x.hub).map(([id,label])=>'<option value="'+id+'"'+(kind===id?' selected':'')+
       (id==='project'&&!project?' disabled':'')+'>'+label+'</option>').join('')
     modal('<div class="stack" id="koEdit"><h2>转化成果</h2><small>'+html(title)+' · v'+doc.version+
       ' · 仅保存在本机</small><label>转化为<select id="koKind">'+options+'</select></label>'+
       (project?'':'<small>当前资料区未开放个人中枢项目写入，可创建任务或记忆候选。</small>')+
       field('koQuote','引用原文',quote,4,'请保留一段连续原文','text',6400)+
       '<small id="koHint">'+html(hint)+'</small><details><summary>从完整原文重选</summary>'+
       '<textarea id="koOriginal" rows="7" readonly aria-label="完整原文"></textarea>'+
       '<button type="button" id="koPick">使用选段</button></details><div id="koFields" class="stack">'+fields()+'</div></div>',
       '核对保存内容',async()=>{
         if(!current())throw Error('资料已变化，请重新打开。')
         const form=$('koEdit')
         capture()
         if(research&&kind==='memory'&&!drafts.memory.topic)throw Error('请为问题填写主题。')
         if(!quote||Array.from(quote).length>3200)throw Error('请选择 1 至 3200 字连续原文。')
         const draft={id:doc.id,rev:doc.rev,version:doc.version,target:kind,quote,offset,values:{...drafts[kind]}}
         const preview=await call(x,'OutcomePreview',draft)
         if(!$('pop').open||form!==$('koEdit')||!current())return discard(preview)
         review(preview,draft.target)
       })
     $('koKind').onchange=()=>{
       capture();kind=val('koKind')
       $('koFields').innerHTML=fields()
     }
     const original=$('koOriginal')
     original.value=v.body
     $('koPick').onclick=()=>{
       const text=original.value.slice(original.selectionStart,original.selectionEnd)
       if(!text.trim()||Array.from(text.trim()).length>3200)return alert('请选择 1 至 3200 字连续原文。')
       const start=original.selectionStart+text.indexOf(text.trim())
       updateQuote(text.trim(),Array.from(original.value.slice(0,start)).length)
       $('koQuote').value=quote
       hint=$('koHint').textContent='已定位到第 '+original.value.slice(0,start).split('\n').length+' 行。'
       original.closest('details').open=false
     }
     $('koQuote').oninput=()=>{hint=$('koHint').textContent='保存前将逐字核对原文。'}
   }
   function discard(preview){
     return call(x,'OutcomeDiscard',{ticket:preview.ticket}).catch(()=>{}) // Preview also expires on its own.
   }
   function review(preview,target){
     const pop=$('pop')
     const cancel=()=>{
       pop.removeEventListener('close',cancel)
       discard(preview)
     }
     pop.addEventListener('close',cancel)
     const lines=target==='project'?preview.lines:target==='video'?[...preview.lines,preview.source]:[...preview.lines,preview.source,preview.quote]
     const fields={task:['任务标题','行动','时间'],project:['项目标题','简报与原文依据','完成标准'],memory:['类别与主题','记忆内容','适用边界','时间']}
     const captions=target==='video'?['选题标题','开场问题或核心冲突','下一步','素材状态','原文位置']:[...fields[target],'原文位置','引用原文']
     modal('<div class="stack krx" id="koReview"><h2>核对'+labels[target]+'</h2><b>'+destinations[target]+'</b>'+
       lines.map((s,i)=>'<div><small>'+captions[i]+'</small><pre>'+html(s)+'</pre></div>').join('')+
       '<small>只保存这一项，不发送给模型。预览两分钟内有效。</small>'+
       '<button type="button" id="koBack">返回修改</button></div>','确认保存'+labels[target],async()=>{
         if(!current())throw Error('资料已变化，请重新打开。')
         const node=$('koReview')
         pop.removeEventListener('close',cancel)
         $('koBack').disabled=true
         let saved
         try{saved=await call(x,'OutcomeSave',{ticket:preview.ticket,confirmed:true})}
         catch(e){if(node===$('koReview'))$('koBack').disabled=false;throw e}
         let link=''
         if(target!=='project'&&current()){
           try{
             await sync({zone:x.zone})
             link=target==='task'||target==='video'?button('open','打开任务',saved.id):button('history','查看候选与依据',saved.id)
           }catch{toast('已保存，请稍后刷新列表。')}
         }
         if(!$('pop').open||node!==$('koReview')||!current())return
         modal('<div class="stack" id="koSaved"><h2>已保存'+labels[target]+'</h2><b>'+html(preview.lines[0])+
           '</b><p>'+destinations[target]+'</p><small>'+html(preview.source)+'</small>'+link+'</div>','继续阅读',()=>{})
       })
     $('koBack').onclick=()=>{cancel();edit()}
   }
   edit()
 }
 return {open}
})()
