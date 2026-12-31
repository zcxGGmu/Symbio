'use strict'
// Assessments, criteria and reasons are private until the user explicitly submits a candidate.
const KnowledgeDecisions=(()=>{
 const btn=(op,text,key='',style='')=>'<button type="button" data-kj="'+op+'" data-key="'+html(key)+'" class="'+style+'">'+html(text)+'</button>'
 const counts=r=>['支持','反驳','不确定'].map(label=>'<span>'+label+' '+r.counts[label]+'</span>').join('')+
   (r.invalid?'<span>待核 '+r.invalid+'</span>':'')
 const block=(label,s)=>s?'<section><b>'+html(label)+'</b><p>'+html(s)+'</p></section>':''
 const valid=r=>r.trials.filter(a=>a.valid&&!a.previous)
 const patterns=r=>r.patterns.map(p=>'<section class="krx-gap kj-warn"><b>'+p.count+' 次反例有共同条件</b><p>'+html(p.condition)+'</p><small>'+
   (p.support?'同一条件也有 '+p.support+' 次支持。请检查其他变量。':'可考虑补充适用条件，再做一轮对照。')+'共同出现不能证明因果。</small></section>').join('')
 function connect(x,{call,live,reflection}){
   const request=(name,d)=>call(x,'Decision'+name,d)
   let ticket=0
   async function badge(){
     const el=$('kjBadge')
     if(!el)return
     const seq=++ticket
     try{
       const res=await request('List')
       if(seq===ticket&&live()&&el===$('kjBadge'))el.textContent='决策复盘'+(res.attention?' · '+res.attention+' 待核':'')
     }catch{if(live()&&el===$('kjBadge'))el.textContent='决策复盘 · 重试'}
   }
   async function open(focus){
     let data,latest,scope,active,report,fromReport=false,requestId=0
     const here=()=>live()&&$('pop').open&&active===$('kjMain')
     function screen(body,submit,save){
       if(!live())return
       modal('<div class="krx stack" id="kjMain">'+body+'</div>',submit,save)
       active=$('kjMain')
       active.onclick=async e=>{
         const b=e.target.closest('[data-kj]')
         if(!b||b.disabled||!here())return
         b.disabled=true
         try{await action(b.dataset.kj,b.dataset.key)}catch(err){if(here())notice(err)}
         finally{b.disabled=false}
       }
     }
     function notice(err){
       $('kjError')?.remove()
       active.insertAdjacentHTML('afterbegin','<strong role="alert" id="kjError">'+html(err.message)+'</strong>')
       $('pop').scrollTop=0
     }
     async function list(){
       const n=++requestId
       const result=await request('List')
       if(!here()||requestId!==n)return
       screen('<h2>决策复盘</h2><small>先写下判断和能推翻它的标准，再核对已经验收的知识任务。标记只在本区保存，不写进研究会话。</small>'+
         (focus?'<b>从验收回访带入 · '+html(focus.title)+'</b>':'')+
         '<div class="krx-actions">'+btn('create','＋ 记录一个判断','','primary')+btn('reflection','认知月报与季报')+'</div>'+
         (result.rows.map(r=>'<button class="krx-card" type="button" data-kj="open" data-key="'+r.id+'"><small>第 '+r.number+' 轮 · '+html(r.at.slice(0,10))+
           (r.patterns.length?' · 反例有共同条件':'')+'</small><strong>'+html(r.title)+'</strong><span>'+html(r.claim)+'</span><div class="krx-tags">'+counts(r)+'</div></button>').join('')||
         '<p>例如，检索前检查资料版本，能否避免回答引用过期记忆？先定下验收标准，再分联网和离线验证。</p>'))
     }
     async function load(id){
       const n=++requestId
       const result=await request('Read',{id})
       if(!here()||requestId!==n)return
       data=result;latest=data.rounds.at(-1)
       scope={...ptr(data),signature:data.signature}
       detail()
     }
     function mark(v,editable){
       return '<div class="kj-trial"><small>'+html(v.at.slice(0,10))+' · '+html(v.label)+' · '+html(v.condition)+
         (v.previous?' · 已更正':!v.valid?' · 依据待核，未计入':'')+'</small>'+
         (v.valid?btn(editable?'rate':'history',v.current.title+(editable?' · 核对标记':' · 查看依据'),v.task.id):
           '<small>原验收记录 v'+v.task.rev+' 已重开或依据变化。</small>')+'</div>'
     }
     function detail(){
       const saved=valid(latest),past=data.rounds.slice(0,-1)
       const old=latest.trials.filter(v=>v.previous)
       const selected=focus&&data.available.find(t=>t.id===focus.id&&t.rev===focus.rev)
       screen('<div class="krx-actions">'+btn('all','‹ 全部判断')+(fromReport?btn('reflectionBack','返回认知复盘'):'')+'<small>第 '+data.rounds.length+' 轮 · '+html(latest.choice)+' · '+html(latest.at.slice(0,10))+'</small></div>'+
         '<h2>'+html(data.title)+'</h2>'+block('当前判断',latest.claim)+block('验证标准',latest.criterion)+block('上次调整的理由',latest.reason)+
         '<div class="krx-tags">'+counts(latest)+'</div>'+patterns(latest)+
         '<div class="krx-actions">'+btn('choose','＋ 加入验收结果','','primary')+
         (saved.length?btn('revise','调整判断，开始下一轮')+btn('memory','提炼记忆候选'):'')+'</div>'+
         (selected?btn('rate','核对带入的结果 · '+selected.title,selected.id):'')+
         '<small>每项验收按最后一次标记计数。修改标记、增加结果或换轮后，依赖此记录的记忆暂停复用，需重新提炼。</small>'+
         latest.trials.filter(v=>!v.previous).reverse().map(v=>mark(v,true)).join('')+
         (old.length?'<details><summary>本轮标记更正 · '+old.length+'</summary>'+old.map(v=>mark(v,false)).join('')+'</details>':'')+
         past.map((r,i)=>'<details><summary>第 '+(i+1)+' 轮 · '+html(r.claim)+'</summary><div class="krx-tags">'+counts(r)+'</div>'+
           block('当时的标准',r.criterion)+block('调整理由',r.reason)+patterns(r)+r.trials.map(v=>mark(v,false)).join('')+'</details>').reverse().join(''))
     }
     function edit(revise){
       screen(btn(revise?'detail':'all','‹ 返回')+'<h2>'+(revise?'下一轮判断':'记录一个判断')+'</h2>'+
         (revise?patterns(latest)+select('kjChoice','本次决定',['补充条件','维持原判断','修正判断','推翻原判断'],'补充条件')+
           field('kjReason','哪些结果改变了判断？','',2,'写出反例或仍待验证的条件','text',600):
           field('kjTitle','判断主题','',0,'例如，检索前的版本检查','text',65))+
         field('kjClaim',revise?'下一轮要验证的判断':'我现在的判断',revise?latest.claim:'',2,'写下具体且可以验证的预测','text',250)+
         field('kjCriterion','怎样算支持，怎样算反驳？',revise?latest.criterion:'',2,'例如，重放同一批问题，只要有一次引用旧版就记为反驳。','text',360)+
         (revise?'<small>本轮保留在历史中。下一轮从零开始，同一次验收无法重复使用。现有复盘记忆将暂停复用。</small>':''),
         revise?'确认开启下一轮':'保存判断',async()=>{
           const input=revise?{...scope,choice:val('kjChoice'),reason:val('kjReason')}:{title:val('kjTitle')}
           const v=await request(revise?'Revise':'Create',{...input,claim:val('kjClaim'),criterion:val('kjCriterion'),confirm:true})
           if(here()){badge();await load(v.id)}
         })
     }
     function choose(){
       const used=new Set(valid(latest).map(v=>v.task.id))
       const options=data.available.filter(t=>!used.has(t.id))
       screen(btn('detail','‹ 返回判断')+'<h2>选择本轮验证</h2><small>只列原始依据仍有效、未用于当前判断的知识验收任务。回到原记录可以更正标记。</small>'+
         (data.dependent?'<small>另有 '+data.dependent+' 项起草时用到了本判断的记忆。请用独立验证来复核，避免循环引用。</small>':'')+
         (options.map(t=>'<button type="button" class="krx-card" data-kj="rate" data-key="'+t.id+'"><strong>'+html(t.title)+'</strong><small>'+
           html(t.source)+' · v'+t.version+' · 最近更新 '+html(t.at.slice(0,10))+'</small></button>').join('')||
         '<p>暂时没有符合条件的任务。选中知识原句，转成复盘任务，验证并完成验收后再回来。</p>'))
     }
     async function rate(id,history){
       const task=(history?data.rounds.flatMap(r=>valid(r).map(v=>v.current)):data.available).find(t=>t.id===id)
       if(!task)throw Error('该次验收已变化，请重新打开。')
       const n=++requestId,ref={...scope,task:ptr(task)}
       const t=await request('Trial',{...ref,history})
       if(!here()||n!==requestId)return
       const old=valid(latest).find(v=>v.current.id===id)
       screen(btn('detail','‹ 返回判断')+'<h2>'+html(t.title)+'</h2>'+
         (history?'':block('本轮判断',latest.claim)+block('验证标准',latest.criterion))+
         block('当时的问题',t.question)+block(t.source+' · v'+t.version,t.quote)+block('验收结果',t.result)+
         block('核验依据',t.proof)+block('遇到的问题',t.signal)+block('调整方法',t.fix)+
         (history?'':select('kjLabel','这次结果对判断意味着什么？',['不确定','支持','反驳'],old?.label||'不确定')+
          field('kjCondition','关键条件 · 相同场景请使用同一表述',old?.condition||t.signal,0,'例如，断网且命中离线缓存','text',100)+
          '<small>只记录你的判定，不会修改任务。保存后暂停使用基于上次统计提炼的记忆。</small>'),
          history?'':'确认本次标记',async()=>{
            await request('Rate',{...ref,label:val('kjLabel'),condition:val('kjCondition'),confirm:true})
            if(here()){focus=null;badge();await load(data.id)}
          })
     }
     function memory(){
       const trials=valid(latest)
       screen(btn('detail','‹ 返回判断')+'<h2>选择记忆依据</h2><small>选 1 至 5 项。有反例时至少保留一条。下一步可编辑，提交后另行批准。</small>'+
         trials.map((v,i)=>'<label class="kj-option"><input type="checkbox" name="kjProof" value="'+i+'" '+(trials.length<=5?'checked':'')+'>'+
           html(v.current.title+' · '+v.label+' · '+v.condition)+'</label>').join('')+btn('draft','核对候选内容','','primary'))
     }
     function draft(){
       const chosen=[...active.querySelectorAll('[name=kjProof]:checked')].map(el=>valid(latest)[el.value])
       if(!chosen.length||chosen.length>5)throw Error('请选择 1 至 5 条依据。')
       if(latest.counts['反驳']&&!chosen.some(v=>v.label==='反驳'))throw Error('请至少保留一条反例。')
       const exceptions=[...new Set(chosen.filter(v=>v.label==='反驳').map(v=>v.condition))]
       const warning=exceptions.length?'反例条件有 '+exceptions.join('、'):''
       memoryForm({scene:'review',scope:'knowledge',kind:'判断',topic:data.title,decisionReview:scope,
         sources:chosen.map(v=>ptr(v.current)),sourceTitles:chosen.map(v=>v.current.title),
         raw:latest.claim+'\n'+latest.criterion+'\n'+chosen.map(v=>v.label+' · '+v.condition).join('\n'),
         rawLabel:'待核对的判断与所选验证',rule:chosen.every(v=>v.label==='支持')?latest.claim:'',
         except:warning.length<=170?warning:''},'decision',{stay:true})
     }
     async function reflect(unit='month',month){
       const n=++requestId
       await reflection()
       if(!here()||n!==requestId)return
       const result=await call(x,'Reflection',{unit,month})
       if(!here()||n!==requestId)return
       report=result
       fromReport=false
       screen(KnowledgeReflection.render(result,btn))
       $('kjMonth').onchange=()=>{if(val('kjMonth'))reflect(unit,val('kjMonth')).catch(e=>{if(here())notice(e)})}
     }
     async function evidence(k){
       const n=++requestId
       const trial=report.trials.find(v=>v.id===k)
       const {unit,month}=report.span
       const t=await call(x,'ReflectionProof',{...ptr(trial),epoch:trial.epoch,date:trial.date,unit,month})
       if(!here()||n!==requestId)return
       screen(btn('reflectionBack','‹ 返回认知复盘')+'<h2>'+html(t.title)+'</h2>'+
         block('原来的问题',t.question)+block(t.source,t.quote)+block('验收结果',t.result)+block('核验依据',t.proof)+btn('useTrial','加入决策复盘',k))
     }
     async function action(op,k){
       if(op==='all'){fromReport=false;return list()}
       if(op==='reflection')return reflect()
       if(op==='reflectionMonth'||op==='reflectionQuarter')return reflect(op==='reflectionMonth'?'month':'quarter',val('kjMonth'))
       if(op==='reflectionToday')return reflect(report.span.unit)
       if(op==='reflectionNext')return reflect(report.span.unit,report.span.next)
       if(op==='reflectionPrevious')return reflect(report.span.unit,report.span.previous.slice(0,7))
       if(op==='reflectionBack')return reflect(report.span.unit,report.span.month)
       if(op==='reflectionOpen'){fromReport=true;return load(k)}
       if(op==='reflectionTopic')return x.research.show(k)
       if(op==='reflectionTrial')return evidence(k)
       if(op==='useTrial'){focus=report.trials.find(t=>t.id===k);return list()}
       if(op==='copyReport'){
         await navigator.clipboard.writeText(KnowledgeReflection.summary(report))
         return toast('认知复盘摘要已复制。')
       }
       if(op==='create'||op==='revise')return edit(op==='revise')
       if(op==='open')return load(k)
       if(op==='detail'){requestId++;return detail()}
       if(op==='choose')return choose()
       if(op==='rate'||op==='history')return rate(k,op==='history')
       if(op==='memory')return memory()
       if(op==='draft')return draft()
     }
     screen('正在核对已验收的知识任务…')
     try{await list()}catch(err){if(here())notice(err)}
   }
   return {open,badge}
 }
 return {connect}
})()
