'use strict'
// The model gets only numbered excerpts shown in the one-turn preview.
const Research=(()=>{
 const pointer=r=>({kind:'knowledge',id:r.id,version:r.version,epoch:r.epoch||1})
 const version=r=>r.versions[r.version-1]
 const clip=(text,n)=>Array.from(text.slice(0,n*2)).slice(0,n).join('')
 function evidence(x,run){
   const r=x.doc,body=version(r).body
   if(run)return {basis:{...pointer(r),run:run.id},label:'研读记录 · '+run.refs.length+' 段'}
   if(!Knowledge.canOrganize(r))throw Error('请先保存草稿并打开当前有效版本。')
   const pick=x.reading.snapshot()
   if(pick?.region||pick?.file&&pick.quote)throw Error('请改选正文中的连续文字，或清除选区后使用材料开头。')
   if(pick?.truncated)throw Error('请将选段缩短至 6,000 字以内，避免截断依据。')
   const text=body.trimStart()
   const quote=pick?.quote||clip(text,1600).trimEnd()
   let start=body.length-text.length
   if(pick?.quote){
     if(pick.offset!==undefined)start=Array.from(body).slice(0,pick.offset).join('').length
     else{
       start=body.indexOf(quote)
       if(start!==body.lastIndexOf(quote))throw Error('有多处相同文字，请多选一行以确定位置。')
     }
   }
   if(!quote||start<0||!body.startsWith(quote,start))throw Error('无法定位选段，请重新选择连续原文。')
   const head=body.slice(0,start),offset=Array.from(head).length
   const label=(pick?.quote?'所选原文':'未选段，取开头最多 1,600 字')+' · v'+r.version+' · 第 '+head.split('\n').length+' 行'
   return {basis:{...pointer(r),quote,offset},label}
 }
 const steps=['轨迹与案例','提取与归纳','封装为方法','结构与依赖','评测与失败样本','运行与治理']
 const currentRun=(r,id)=>(r.runs||[]).find(run=>run.id===id&&run.current)
 const safe=r=>!['已撤回','已忽略'].includes(r.state)&&!!version(r).body
 function tools(r,b){
   if(!safe(r))return {}
   return {
     main:b('discuss','向助手提问','chat','','kn-primary')+b('study','选段研读'),
     more:b('compare','对照')+b('lab','实测')+b('remember','提炼记忆')
   }
 }
 function runView(r,run,b){
   const valid=run.current
   return `<div class="ks-run"><div class="kn-caption">${valid?(run.bridge?'跨领域推演 · 假设待验证':'研读记录 · 引文已逐字匹配，结论待核'):'历史记录 · 依据已变更，暂停复用'}</div>
   <h2>${html(run.question)}</h2>
   <small>${html(run.model)}　·　${html(run.at.slice(0,16).replace('T',' '))}　·　${run.refs.length} 段材料</small>
   ${run.claims.map(c=>{
     const p=run.refs[c.index-1]
     return `<section class="ks-claim"><strong>${c.index}　${html(p.title)}</strong>
       <div class="ks-pair"><div><small>作者主张或观察</small><p>${html(c.claim)}</p></div><div><small>证据边界</small><p>${html(c.limit)}</p></div></div>
       <blockquote>${html(c.quote)}</blockquote>${b('cite','原文 v'+p.version+' · 第 '+p.line+' 行 · '+p.coverage,'file',run.id+':'+c.index)}</section>`
   }).join('')}
   <div class="ks-findings">${[['inference',run.bridge?'迁移假设':'模型推断'],['counter','反例与变量'],['test','最小实验']].map(([k,title])=>'<div><small>'+title+'</small><p>'+html(run[k])+'</p></div>').join('')}</div>
   ${valid&&run.bridge?b('bridgeTask','转为验证任务','next',run.id,'kn-primary'):''}
   ${valid?b('lab','交给 Agent 实测','next',run.id)+b('remember','提炼记忆候选','rules',run.id):''}</div>`
 }
 function comparisons(r,b){
   if(!r.comparisons?.length)return ''
   return `<div class="ks-run"><div class="kn-linehead"><b>我的研究对照</b><select id="ksDecisionFilter" aria-label="筛选判断">${options(['全部判断','待验证','已有','存在差距','暂不采用'])}</select></div>
   ${r.comparisons.slice().reverse().map(c=>`<section class="ks-compare" data-decision="${html(c.decision)}">
     <h3>${html(c.question)}</h3><small>${html(c.at.slice(0,10))}　·　${c.current?'本人记录':'来源发生变化，请重新核对'}</small>
     <div class="ks-pair">${c.refs.map((p,i)=>`<div><small>${i===0?'当前材料':'对照材料'} · v${p.version} · 第 ${p.line} 行</small>
       <h4>${html(p.title)}</h4><p>${html(p.quote)}</p>${b('original','定位原版','file',p.id+':'+p.version+':'+p.line)}</div>`).join('')}</div>
     <div class="kn-callout"><small>${html(c.decision)}</small><p>${html(c.note)}</p></div></section>`).join('')}</div>`
 }
 document.addEventListener('change',e=>{
   if(e.target.id!=='ksDecisionFilter')return
   for(const el of document.querySelectorAll('.ks-compare'))el.hidden=e.target.value!=='全部判断'&&e.target.value!==el.dataset.decision
 })
 function views(r,b){
   const runs=(r.runs||[]).slice().reverse(),labs=r.experiments||[]
   return comparisons(r,b)+(runs.length?'<div id="ksRuns">'+runs.map(v=>runView(r,v,b)).join('')+'</div>':'')+
   (labs.length?`<div class="ks-run"><div class="kn-caption">Agent 项目汇总　 /　${labs.length} 条记录</div><h2>实测与反例</h2>
     ${labs.map(n=>`<details><summary>${html(n.title)}　·　v${n.rev}　${n.valid?'':'来源待核'}</summary><div class="kn-copy">${Review.markdown(n.body)}</div>
       ${b('experiment','在 Agent 项目汇总中打开','next',n.id)}</details>`).join('')}</div>`:'')+
   (labs.length||r.method?`<div class="ks-run"><div class="kn-caption">经验整理　 /　仅保存文字，不运行脚本</div><h2>从实测到可复用方法</h2>
   <div class="ks-method">${steps.map((s,i)=>`<details><summary>0${i+1}　${s}　<small>${r.method?.[i]?'已记录':'待补充'}</small></summary><p>${html(r.method?.[i]||'暂无记录')}</p></details>`).join('')}</div>
   ${b('method','整理方法','write')}</div>`:'')
 }
 function cite(x,key,call){
   const r=x.doc
   const [id,i]=key.split(':'),run=r.runs.find(v=>v.id===id),part=run.refs[Number(i)-1],claim=run.claims.find(v=>v.index===Number(i))
   const n=part.quote.indexOf(claim.quote)
   modal(`<div class="stack" id="ksSnapshot"><h2>${html(part.title)}</h2><small>原始快照 v${part.version}　·　第 ${part.line} 行　·　${html(part.locator)}　·　${html(part.coverage)}</small>
     <pre>${html(part.quote.slice(0,n))}<mark>${html(claim.quote)}</mark>${html(part.quote.slice(n+claim.quote.length))}</pre>
     <p>${run.current?'引文在本次选段内。请核对上下文与模型判断。':'材料发生变化，仅保留当时的选段。'}</p></div>`,
     x.hub&&run.current?'核对原文上下文':'',async()=>{
       const target=$('ksSnapshot')
       const source=await call(x,'Read',{id:part.id})
       if(!target.isConnected||!$('pop').open||x.doc!==r||practice!==x.zone)return
       const match=Knowledge.passage(source,part,320)
       if(!match||source.version!==part.version||(source.epoch||1)!==part.epoch||source.trashed||
          source.pending||!safe(source)||version(source).sources?.some(s=>s.current===false))
         throw Error('原文版本或可用状态已变化，请保留快照并重新核对。')
       modal(`<div class="stack" id="ksSource"><h2>${html(part.title)}</h2>
         <small>原文 v${part.version} · 选段从第 ${part.line} 行开始 · 前后各显示最多 320 字</small>
         <pre>${html(match.before+part.quote.slice(0,n))}<mark>${html(claim.quote)}</mark>${html(part.quote.slice(n+claim.quote.length)+match.after)}</pre>
         </div>`,'返回引文',()=>cite(x,key,call))
       $('ksSource').querySelector('mark').scrollIntoView({block:'center'})
     })
 }
 function exercise(x,run,call){
   const r=x.doc,{basis,label}=evidence(x,run)
   modal(`<div class="stack"><h2>记录 Agent 实测</h2>
     <p>将保存到「Agent 项目汇总」，在此处显示同一份结果。可以先写计划，实测后再补结果。</p>
     <details><summary>核对依据 · ${html(label)}</summary><pre>${html(run?run.refs.map(p=>p.quote).join('\n\n'):basis.quote)}</pre></details>
     ${field('ksQuestion','待验证的问题',run?.question||r.question||version(r).title,0,'','text',300)}
     ${field('ksPlan','步骤与预期',run?.test||'',3,'怎样的结果会改变判断？','text',3000)}
     ${field('ksEnv','仓库、版本与环境','',2,'','text',4000)}
     ${field('ksOutcome','实际结果与失败样本','',3,'未运行时留空','text',4000)}
     ${field('ksVerdict','结论与反例','',2,'','text',4000)}</div>`,'保存到 Agent 项目汇总',async()=>{
       const note=await call(x,'Experiment',{...ptr(r),basis,question:val('ksQuestion'),
         plan:val('ksPlan'),environment:val('ksEnv'),outcome:val('ksOutcome'),verdict:val('ksVerdict')})
       x.actions.note(note)
     })
 }
 function memory(x,run){
   const r=x.doc,v=version(r),{basis,label}=evidence(x,run)
   const text=run?run.inference:basis.quote
   memoryForm({scene:'review',scope:'knowledge',kind:'判断',basis,topic:(run?.question||r.question||v.title).slice(0,65),
     raw:run?run.refs.map(p=>p.quote).join('\n\n'):text,rawLabel:label,rule:clip(text,250),except:run?.counter.slice(0,170)||'',
     evidence:('知识收集 · '+v.title+' · v'+r.version+' · '+v.coverage+(run?' · 研读 '+run.at:'')).slice(0,320)},'note')
 }
 async function picker(x,call,compare,done,quote,mode){
   const r=x.doc
   const prompts={synthesis:'归纳主要结论，分别列出原文证据、推断和仍缺少的材料。',
     contrast:'比较各份材料的共识、冲突和适用条件，逐项引用依据。',
     limits:'找出最可能推翻结论的反例，说明证据边界与验证方法。'}
   const prompt=x.hub&&Object.hasOwn(prompts,mode)?prompts[mode]:''
   const all=await call(x,'List')
   if(!$('kn')||x.doc!==r||x.v!==r.version||x.zone!==practice||!Knowledge.canOrganize(r))return
   const others=all.rows.filter(p=>p.id!==r.id&&!p.pending&&!p.repoVersion&&p.coverage!=='仅标题'&&!['已忽略','已撤回'].includes(p.state))
   if(prompt&&r.question)others.sort((a,b)=>Number(b.question===r.question)-Number(a.question===r.question))
   const parts=[]
   const requirePair=()=>{
     if(prompt&&compare&&new Set(parts.map(p=>p.item.id)).size<2)
       throw Error('多篇对照需要至少两份不同材料，请添加一份对照选段。')
   }
   const resetPreview=()=>{
     $('ksLocalNote').hidden=true
     $('ksCompare').textContent=''
   }
   let seq=0
   const selection=getSelection()
   const selected=quote||($('knBody').contains(selection.anchorNode)?selection.toString().trim():'')||x.reading.snapshot()?.quote||''
   const add=(item,initial='')=>{
     const id=++seq,v=version(item)
     const one={id,item}
     parts.push(one)
     const box=document.createElement('section')
     box.className='ks-excerpt'
     box.innerHTML=`<small>${html(v.title)}　·　v${item.version}　·　${html(v.coverage)}　·　${v.body.length} 字</small>
       ${field('ksText'+id,'连续原文',initial||v.body.slice(0,3200),5,'','text',8000)}
       <div class="row"><button type="button" class="ksChoose">定位原文</button>${id>1?'<button type="button" class="ksRemove">移除</button>':''}</div>
       <div class="ksFull" hidden><small>选中下方任意连续文字，再点击「使用选段」。</small><pre tabindex="0">${html(v.body)}</pre><button type="button">使用选段</button></div>`
     $('ksParts').append(box)
     resetPreview()
     const full=box.querySelector('.ksFull')
     box.querySelector('.ksChoose').onclick=()=>{full.hidden=!full.hidden}
     full.querySelector('button').onclick=()=>{
       const s=getSelection()
       if(!full.querySelector('pre').contains(s.anchorNode)||!s.toString().trim())return alert('请先选择连续原文。')
       const quote=s.toString().trim()
       if(quote.length>8000)return alert('选段超过 8000 字。')
       $('ksText'+id).value=quote;full.hidden=true;resetPreview()
     }
     if(id>1)box.querySelector('.ksRemove').onclick=()=>{parts.splice(parts.indexOf(one),1);box.remove();resetPreview()}
   }
   modal(`<div class="stack"><h2>${compare?'对照阅读':'选择研读材料'}</h2>
     ${select('ksProvider','本次研读后端',['DSH','Codex'],Board.knowledgeCodex()?'Codex':'DSH')}
     <small>默认跟随知识会话。此处切换只影响本次研读。</small>
     <p>首段默认取所选文字或前 3,200 字。可缩短选段，或定位到其他段落。个人批注、历史会话和本地路径不会自动附加。</p>
     ${field('ksQuery','研究问题',prompt?(r.question&&r.question.length+prompt.length<300?r.question+'\n':'')+prompt:r.question||'这份材料的核心主张是什么？哪些证据仍不充分？',2,'','text',300)}
     <div id="ksParts"></div>
     <label>加入对照材料<select id="ksMore">${[r,...others].map(p=>'<option value="'+p.id+'">'+html(p.id===r.id?'当前材料的另一段':p.title)+'</option>').join('')}</select></label>
     <div class="row"><button type="button" id="ksAppend">＋ 添加选段</button><button type="button" id="ksLocal">仅在本机对照</button></div>
     <div id="ksCompare"></div>
     <div id="ksLocalNote" hidden>
       ${select('ksDecision','我的判断',['待验证','已有','存在差距','暂不采用'])}
       ${field('ksReason','现状、差异与复查条件','',3,'保留当时的判断，核对另一篇材料或实验后可再做一版对照。','text',2400)}
       <button type="button" id="ksSaveLocal">保存本机对照</button>
     </div></div>`,'预览发送内容',async()=>{
       requirePair()
       const d={...ptr(r),question:val('ksQuery'),parts:parts.map(p=>({...pointer(p.item),quote:val('ksText'+p.id)}))}
       if(val('ksProvider')==='Codex')Object.assign(d,AiPanel.knowledgeOptions(x.zone))
       const preview=await call(x,'Preview',d)
       if($('pop').open&&x.doc===r&&practice===x.zone&&$('ksParts')===container)confirmRead(x,r,d,preview,call,done)
     })
   const container=$('ksParts')
   container.oninput=resetPreview
   $('ksQuery').oninput=resetPreview
   add(r,version(r).body.includes(selected)?selected:'')
   $('ksAppend').onclick=async()=>{
     if(parts.length>=4)return alert('最多选择 4 段。')
     const id=val('ksMore'),box=$('ksParts')
     try{
       const item=id===r.id?r:await call(x,'Read',{id})
       if(!safe(item)||item.pending||item.trashed)throw Error('材料状态已变化，请重新核对。')
       if(box.isConnected&&parts.length<4)add(item)
     }catch(err){alert(err.message)}
   }
   $('ksLocal').onclick=()=>{
     try{requirePair()}catch(err){$('ksCompare').textContent=err.message;return}
     $('ksCompare').innerHTML='<h3>本机对照 · 未发送</h3><div class="ks-pair">'+parts.map(p=>
       '<div><b>'+html(version(p.item).title)+'</b><p>'+html(val('ksText'+p.id))+'</p></div>').join('')+'</div>'
     $('ksLocalNote').hidden=false
     $('ksCompare').scrollIntoView({block:'start'})
   }
   $('ksSaveLocal').onclick=async e=>{
     e.target.disabled=true
     try{
       requirePair()
       if($('ksLocalNote').hidden)throw Error('选段已变化，请重新对照。')
       await call(x,'Compare',{...ptr(r),question:val('ksQuery'),decision:val('ksDecision'),note:val('ksReason'),
         parts:parts.map(p=>({...pointer(p.item),quote:val('ksText'+p.id)}))})
       if(e.target.isConnected)$('pop').close()
       await done(x,r)
       $('ksDecisionFilter')?.closest('.ks-run').scrollIntoView({block:'start'})
       toast('对照已保存到本机，未调用模型。')
     }catch(err){alert(err.message)}finally{e.target.disabled=false}
   }
   if(compare&&others.length)$('ksMore').selectedIndex=1
 }
 function confirmRead(x,r,d,p,call,done,back){
   modal(`<div class="stack"><h2>核对本轮深读</h2>
     ${back?'<button type="button" id="ksBackDraft">返回本机草稿</button>':''}
     <p>${d.backend==='codex'?'Codex':'DSH'} · ${p.ticket?html(p.runtime.model)+' · '+html(p.runtime.host)+' · 单轮请求 1 次，可能产生费用。':html(p.runtime.error)}</p>
     <p>只发送下方指令与所选材料。模型回答保留为研读记录，不会自动写入记忆。</p>
     <details><summary>系统指令</summary><pre>${html(p.instructions)}</pre></details>
     <pre>${html(p.prompt)}</pre><small id="ksProgress">来源变化后需要重新预览。</small></div>`,
     p.ticket?'确认并深读一次':'',async()=>{
       const progress=$('ksProgress')
       const previous=$('ksBackDraft')
       if(previous)previous.disabled=true
       progress.textContent=(d.backend==='codex'?'Codex':'DSH')+' 正在研读，关闭窗口不会取消本次请求。'
       try{
         const result=await call(x,'Study',{...d,ticket:p.ticket})
         if(result.invalid){
           if(progress.isConnected&&$('pop').open)modal('<div class="stack"><h2>引文或格式未通过核对</h2><p>未写入书架，未自动重试。可手动复制原始回答。</p><pre>'+html(result.raw)+'</pre></div>')
           else toast('引用核对未通过，未写入研读记录。')
           return
         }
         await done(x,r)
         toast('研读结果已存本机，请核对引文和结论。')
       }catch(e){if(progress.isConnected)progress.textContent=e.message;throw e}
       finally{if(previous)previous.disabled=false}
     })
   if(back)$('ksBackDraft').onclick=back
 }
 function action(x,a,k,call,done,update,quote){
   const r=x.doc,run=k?currentRun(r,k):null
   if(a==='experiment')return x.actions.note(r.experiments.find(n=>n.id===k))
   if(a==='cite')return cite(x,k,call)
   if(x.v!==r.version||!safe(r))return
   if(k&&!run&&['remember','lab'].includes(a))throw Error('研读记录已变化，请重新核对。')
   if(a==='remember')return memory(x,run)
   if(a==='bridgeTask'){
     if(!run?.bridge)throw Error('请重新核对推演来源。')
     return KnowledgeBridge.task(x,r,run,call)
   }
   if(a==='lab')return exercise(x,run,call)
   if(a==='study'||a==='compare')return picker(x,call,a==='compare',done,quote,k)
   if(a==='method')return modal('<div class="stack"><h2>整理可复用方法</h2><small>仅保存为个人研究笔记，不会自动执行或加入记忆。</small>'+
     steps.map((s,i)=>field('ksStep'+i,s,r.method?.[i]||'',3,'','text',3000)).join('')+'</div>','保存方法',
     ()=>update(x,{method:steps.map((_,i)=>val('ksStep'+i))}))
 }
 return {tools,views,action,confirmRead}
})()
