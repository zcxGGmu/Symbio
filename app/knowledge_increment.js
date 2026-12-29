'use strict'
// One source per review. Bind every preview, edit and save to the same base revision.
const KnowledgeIncrement=(()=>{
 const ptr=r=>({id:r.id,rev:r.rev})
 const box=(title,body)=>'<div class="kv ki stack"><h2>'+html(title)+'</h2>'+body+'</div>'
 const excluded=obj=>Object.entries(obj).map(([k,n])=>html(k)+' '+n+' 段').join(' · ')
 const summary=p=>'<small>选中 '+p.selected+' / '+p.total+' 段　'+excluded(p.excluded)+'　可研读 '+p.remaining+' 段</small>'
 const skips=items=>items.length?'<details class="ki-skip"><summary>本轮未写入的例子 · '+items.length+' 条</summary>'+
   items.map(v=>'<p><b>'+html(v.marker)+' · 对照原段 '+v.paragraph+'</b>　'+html(v.reason)+'</p>').join('')+'</details>':''
 const picker=(id,title,items,selected)=>'<label>'+title+'<select id="'+id+'">'+items.map(r=>
   '<option value="'+html(r.id)+'" '+(r.id===selected?'selected':'')+'>'+html(r.title)+'　· v'+r.version+'</option>').join('')+'</select></label>'
 function connect(x,{button,call,request,live,show,status}){
   let session
   async function choose(target){
     if((await request('Status')).id)return status()
     const {rows}=await call(x,'List')
     if(!live())return
     const active=rows.filter(r=>!r.pending&&!['已撤回','已忽略'].includes(r.state))
     const reports=active.filter(r=>r.kind==='研究报告'&&r.sources?.length)
     const materials=active.filter(r=>r.mediaUnits>0)
     if(!reports.length)return modal(box('先保存第一版','<p>请打开视频或博客，点「用 DSH 写长文」。保存后即可选择另一份材料增量更新。</p>'))
     if(!materials.length)return modal(box('先收集一份材料','<p>请导入视频或公开博客，核对当前版本。</p>'+button('kvOpen','视频 / 博客写长文')))
     const report=reports.find(r=>r.id===target)||reports.find(r=>r.subject===x.doc?.subject)||reports[0]
     const source=materials.find(r=>!target&&r.id===x.doc?.id)||materials.find(r=>!report.sources.some(s=>s.id===r.id))||materials[0]
     modal(box('从视频或博客增量更新',
       picker('kiTarget','更新哪篇长文',reports,report.id)+picker('kiSource','本次对照材料',materials,source.id)+
       '<small id="kiRelation"></small>'+
       field('kiUnits','只读这些段（可选）','',0,'例如 2,9-11,23-26，留空比对全部段落','text',1200)+
       field('kiFocus','重点核对什么','找出新机制、证据和反例。已有的观点不重复写，解释新证据对我的个人 Agent 有什么影响。',3,'','text',800)+
       '<label class="kv-check"><input type="checkbox" id="kiRevisit"> 重新评估已比对但未引用的段落</label>'+
       '<small>先在本机排除已引用、已比对及相同文字。确认发送后，DSH 再对照旧稿判断内容是否有新意。每条改动都可单独取舍。</small>'),
       '预览去重结果',async()=>{
         const d={target:ptr(selectedReport()),source:ptr(selectedSource()),include:val('kiUnits'),focus:val('kiFocus'),revisit:$('kiRevisit').checked}
         const p=await request('IncrementPreview',d)
         if(!live())return
         if(!p.remaining)return modal(box('所选内容已覆盖',summary(p)+'<p>没有发送给 DSH。长文仍为 v'+p.base+'。</p>'+button('kvExtend','换一份材料','',d.target.id)))
         if(!p.ticket)throw Error(p.runtime.error||'请先配置 DSH。')
         modal(box('对照 v'+p.base+' · 确认发送范围',
           '<b>'+html(p.title)+'</b><div>本轮来源 #'+p.index+'　'+html(p.subtitle)+'</div>'+summary(p)+
           '<p>发送旧稿、来源标题和下列选段给 '+html(p.runtime.model)+'。原片留在本机，模型调用可能产生费用。</p>'+
           '<details open><summary>查看所有将发送的文字 · '+p.prompt.length+' 字</summary><pre>'+html(p.instructions+'\n\n'+p.prompt)+'</pre></details>'),'交给 DSH 比对',async()=>{
             await request('IncrementGenerate',{...d,ticket:p.ticket,signature:p.signature})
             if(live())await status()
           })
       })
     const selectedReport=()=>reports.find(r=>r.id===val('kiTarget'))
     const selectedSource=()=>materials.find(r=>r.id===val('kiSource'))
     function describe(){
       const r=selectedReport(),s=selectedSource()
       $('kiRelation').textContent=r.subject+' · 旧稿有 '+r.sources.length+' 份来源　'+s.coverage+' · 共 '+s.mediaUnits+' 段　'+
         (r.sources.some(ref=>ref.id===s.id)?'已引用过这份材料，可补读其他段落':'尚未引用这份材料')
     }
     $('kiTarget').onchange=describe
     $('kiSource').onchange=()=>{$('kiUnits').value='';describe()}
     describe()
   }
   function review(task){
     if(session?.id!==task.id)session={id:task.id,...task.result}
     const {plan:p,changes,skipped}=session
     const done=()=>request('Done',{job:task.id})
     if(!changes.length)return modal(box('没有值得写入的新证据',summary(p)+skips(skipped)+
       '<p>本次不生成新版本，原文和引用保持不变。</p>'),'完成',done)
     modal(box('审核增量 · v'+p.base+' → v'+p.edition,
       field('kiName','长文标题',session.title??p.title,0,'','text',250)+
       '<b>来源 #'+p.index+'　'+html(p.subtitle)+'</b>'+summary(p)+
       '<small>取消勾选可跳过这项。保留新材料的 [来源号:s段号] 标记。保存后本轮选段将标记为已比对，未引用部分可重新评估。</small>'+
       changes.map((c,i)=>'<section class="ki-card"><label class="kv-check"><input type="checkbox" id="kiTake'+i+'" '+(c.off?'':'checked')+'>'+
         html(c.kind)+' · 原文第 '+c.paragraph+' 段'+(c.kind==='修正'?'整段修订':'后插入')+'</label>'+
         '<p class="ki-old">'+html(p.paragraphs[c.paragraph-1])+'</p><small>'+html(c.reason)+'</small>'+
         field('kiText'+i,'拟写入',c.text,5,'','text',4500)+'</section>').join('')+
       skips(skipped)+button('kvDiscard','放弃本次改动','',task.id)),
       '保存为 v'+p.edition,async()=>{
         const kept=changes.filter(c=>!c.off)
         if(!kept.length)throw Error('没有选中增量。可点「放弃本次改动」保留原版。')
         const result=await request('IncrementSave',{...task.selection,title:val('kiName'),changes:kept,skipped})
         await done()
         session=null
         if(live())await show(result)
         toast('已保留旧版，点「对比」查看 '+kept.length+' 处更新。')
       })
     $('pop').scrollTop=0
     $('kiName').oninput=e=>{session.title=e.target.value}
     changes.forEach((c,i)=>{
       $('kiTake'+i).onchange=e=>{c.off=!e.target.checked}
       $('kiText'+i).oninput=e=>{c.text=e.target.value}
     })
   }
   function compare(){
     const current=x.doc.versions[x.v-1],meta=current.increment
     const prev=x.doc.versions[meta.base-1],parts=prev.body.split('\n\n')
     modal(box('版本对照 · v'+meta.base+' → v'+x.v,
       '<small>'+html(prev.title)+'</small><b>'+html(current.title)+'</b>'+
       (meta.briefDay?'<div>简报 · '+html(meta.briefDay)+'　共 '+meta.changes.length+' 处补充</div>'+
         meta.quotes.map(q=>'<details><summary>来源 #'+q.index+' · '+html(current.sources[q.index-1].title)+'</summary><p>'+html(q.coverage)+' · '+html(q.quote)+'</p></details>').join(''):
         '<div>对照来源 #'+meta.source+'　'+html(current.sources[meta.source-1].title)+'</div>'+
         '<small>选中 '+meta.selected+' 段　'+excluded(meta.excluded)+'　保留 '+meta.changes.length+' 处改动</small>')+
       meta.changes.map(c=>'<section class="ki-card"><b>'+html(c.kind)+' · 原文第 '+c.paragraph+' 段'+(c.kind==='修正'?'':'之后')+'</b>'+
         '<div class="ki-old">'+KnowledgeDesk.markdown(parts[c.paragraph-1])+'</div><div class="ki-new">'+KnowledgeDesk.markdown(c.text)+'</div><small>'+html(c.reason)+'</small></section>').join('')+
       skips(meta.skipped)+'<button type="button" id="kiBefore">阅读全文 v'+meta.base+'</button>'))
     for(const el of $('content').querySelectorAll('.ki-old,.ki-new')){
       KnowledgeDesk.citations(el,current.sources,current.anchors)
       for(const b of el.querySelectorAll('[data-kn=source]'))b.onclick=()=>$('pop').close()
     }
     $('pop').scrollTop=0
     $('kiBefore').onclick=()=>{$('pop').close();readBase()}
     function readBase(){
       const b=[...$('knSources').querySelectorAll('[data-kn=version]')].find(b=>Number(b.dataset.value)===meta.base)
       b?.click()
     }
   }
   return {choose,review,compare}
 }
 return {connect}
})()
