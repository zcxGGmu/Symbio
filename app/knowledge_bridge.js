'use strict'
// A pair belongs to the current semantic dialog, even when the second
// passage is found with a different query. No selection is sent on search.
const KnowledgeBridge=(()=>{
 const button=(op,text,style='')=>'<button type="button" class="'+style+'" data-pair="'+op+'">'+html(text)+'</button>'
 function connect(x,call,source,alive){
   let parts=[],question=''
   const box=$('ksPair')
   function render(){
     box.innerHTML=parts.length?'<b>跨领域推演 · '+parts.length+' / 2</b>'+
       parts.map((p,i)=>'<div><small>'+['甲 · 待改进','乙 · 借鉴'][i]+'　'+html(p.title)+' · 第 '+p.line+' 行</small> '+button(String(i),'移除')+'</div>').join('')+
       (parts.length===2?button('swap','交换甲乙')+button('start','核对两段原文','primary'):
         '<small>再选另一份材料。'+(!source.id&&!source.series?'可以换个问题继续找。':'')+'</small>'):
       '<small>选两份不同材料的原句，可以把一个领域的做法带到另一个领域验证。</small>'
   }
   function add(row,p,q){
     if(!parts.length)question=q
     const slot=parts.findIndex(a=>a.id===row.id)
     if(parts.length===2&&slot<0)throw Error('已选两份，请先移除需要替换的原句。')
     parts[slot<0?parts.length:slot]={...ptr(row),title:row.title,quote:p.quote,offset:p.offset,line:p.line}
     render()
     if(parts.length===2)box.scrollIntoView({block:'center'})
   }
   if(source.id&&x.doc?.id===source.id){
     const r=x.doc,v=r.versions[r.version-1],pick=x.reading?.snapshot()
     const use=pick?.quote&&Number.isInteger(pick.offset)&&Array.from(pick.quote).length<=260&&
       Array.from(v.body).slice(pick.offset,pick.offset+Array.from(pick.quote).length).join('')===pick.quote
     const quote=use?pick.quote:Array.from(v.body.trimStart()).slice(0,260).join('').split('\n')[0].trim()
     if(quote){
       const offset=use?pick.offset:Array.from(v.body.slice(0,v.body.indexOf(quote))).length
       add({...r,title:v.title},{quote,offset,line:Array.from(v.body).slice(0,offset).join('').split('\n').length},r.question||v.title)
     }
   }
   render()
   const safe=()=>!(x.doc&&KnowledgeEditor.hasDraft(x.zone,x.doc.id)||x.topics?.hasDraft())
   box.onclick=async e=>{
     const b=e.target.closest('[data-pair]')
     if(!b||!alive())return
     e.stopPropagation()
     const op=b.dataset.pair
     if(op==='swap')parts.reverse()
     else if(op==='start'){
       if(!safe())return toast('请先保存当前草稿。')
       const inputs=parts.map(({id,rev,offset,quote})=>({id,rev,offset,quote}))
       const quotes=parts.map((p,i)=>'<section class="krx-gap"><small>'+['甲 · 待改进','乙 · 借鉴'][i]+' · 第 '+p.line+' 行</small><strong>'+
         html(p.title)+'</strong><blockquote>'+html(p.quote)+'</blockquote></section>').join('')
       modal('<div class="stack krx" id="kbPairReview"><h2>核对跨领域推演</h2>'+quotes+
         field('kbPairQuestion','希望甲借鉴乙的什么做法？',question,2,'只写希望验证的问题','text',300)+
         '<small>下一步仅在本机生成可编辑的实验草稿。尚未保存或调用模型。</small></div>','生成本机草稿',async()=>{
           const here=$('kbPairReview'),d={question:val('kbPairQuestion'),parts:inputs}
           const draft=await call(x,'Bridge',d)
           if(here.isConnected&&$('pop').open)edit(x,call,{...d,signature:draft.signature},draft,quotes,safe)
         })
       return
     }else parts.splice(Number(op),1)
     render()
   }
   return {add}
 }
 function edit(x,call,d,draft,quotes,safe){
   const primary=ptr(d.parts[0])
   async function show(){
     if(practice!==x.zone||!$('kn')||!safe())return
     await Knowledge.start({id:primary.id})
     $('ksRuns')?.scrollIntoView({block:'start'})
   }
   modal('<div id="kbPairEdit" class="stack krx"><h2>跨领域推演</h2><strong>'+html(d.question)+'</strong>'+
     '<details><summary>核对甲乙两段原文</summary>'+quotes+'</details>'+
     '<small>本机根据原句中的词语建议实验。请修改不适用的部分，类比还需要验证。</small><b>'+html(draft.mechanism)+'</b>'+
     field('kbTransfer','准备借鉴的做法与预测',draft.inference,3,'写下要改变的一个做法和预期结果','text',2400)+
     field('kbLimit','什么条件下不成立？',draft.counter,2,'','text',2400)+
     field('kbTrial','最小实验与放弃标准',draft.test,3,'','text',2400)+
     '<details><summary>可选 · 让模型独立推演</summary><p>只提交研究问题、材料标题、范围和两段原句。不会带上面的本机草稿。确认发送后，通过引文核对的回答会存为独立研读记录。</p>'+
     select('kbTransferProvider','研读后端',['DSH','Codex'],Board.knowledgeCodex()?'Codex':'DSH')+
     button('preview','预览发送内容')+'</details><small>本机保存到甲的研读记录，不会自动批准记忆或执行实验。</small></div>',
     '保存本机推演',async()=>{
       const here=$('kbPairEdit')
       await call(x,'BridgeSave',{...d,confirm:true,inference:val('kbTransfer'),counter:val('kbLimit'),test:val('kbTrial')})
       if(here.isConnected&&$('pop').open)await show()
     })
   const panel=$('kbPairEdit')
   panel.querySelector('[data-pair=preview]').onclick=async e=>{
     const b=e.target;b.disabled=true
     try{
       const request={...primary,...d,bridge:true}
       if(val('kbTransferProvider')==='Codex')Object.assign(request,AiPanel.knowledgeOptions(x.zone))
       const p=await call(x,'Preview',request)
       if(!panel.isConnected||!$('pop').open)return
       if(!p.ticket)throw Error(p.runtime.error||'请先配置研读后端。')
       const local={...draft,inference:val('kbTransfer'),counter:val('kbLimit'),test:val('kbTrial')}
       Research.confirmRead(x,primary,request,p,call,show,()=>edit(x,call,d,local,quotes,safe))
     }catch(err){toast(err.message)}finally{b.disabled=false}
   }
 }
 function task(x,r,run,call){
   modal('<div class="stack" id="kbValidate"><h2>验证这条假设</h2><p>'+html(run.inference)+'</p>'+
     field('kbTrialTitle','任务标题',Array.from('验证 · '+run.question).slice(0,110).join(''),0,'','text',110)+
     field('kbTrialStep','下一步',run.test,4,'请精简到 600 字内','text',600)+
     '<small>任务同时绑定两段原文。任一依据变化后要重新核对。</small></div>','预览任务',async()=>{
       const here=$('kbValidate')
       const p=await call(x,'OutcomePreview',{...ptr(r),version:r.version,run:run.id,target:'task',
         values:{title:val('kbTrialTitle'),next:val('kbTrialStep')}})
       if(!here.isConnected||!$('pop').open)return
       modal('<div class="stack"><h2>确认复盘任务</h2><pre>'+html(p.lines.join('\n'))+'</pre><b>任务依据</b><pre>'+html(p.quote)+'</pre></div>',
         '确认创建任务',async()=>{
           await call(x,'OutcomeSave',{ticket:p.ticket,confirmed:true})
           await sync({zone:x.zone})
           toast('已创建验证任务。验收后可加入决策复盘。')
         })
     })
 }
 return {connect,task}
})()
