'use strict'
const KnowledgeChanges=(()=>{
 async function open(x,call,refresh){
   const r=x.doc,versions=r.versions,id=r.id
   const active=()=>Knowledge.reading()===r&&$('pop').open&&$('kchPanel')===panel
   const request=(op,data)=>call(x,'Change'+op,{id,rev:r.rev,...data})
   if(versions.length<2)throw Error('还没有第二份快照。')
   if($('knBody')?.dataset.draft==='yes')throw Error('请先保存或放弃文档草稿。')
   const menu=(name,label,n)=>'<label>'+label+'<select id="'+name+'">'+versions.map((v,i)=>
     '<option value="'+(i+1)+'" '+(i+1===n?'selected':'')+'>v'+(i+1)+' · '+html(v.at.slice(0,10))+
     (i+1===r.version?' · 当前':i+1===r.pending?' · 待核':'')+'</option>').join('')+'</select></label>'
   const latest=versions.length
   const base=r.pending&&r.version<latest?r.version:latest-1
   modal('<div id="kchPanel" class="stack krx"><h2>新旧版本与观点变化</h2><strong>'+html(r.displayTitle||versions[r.version-1].title)+'</strong>'+
     '<div class="kch-pair">'+menu('kchA','较早的快照',base)+menu('kchB','较新的快照',latest)+'</div>'+
     '<div id="kchDiff"></div><div id="kchModel" class="stack"></div>'+
     select('kchDecision','我的判断',['待核实','维持原判断','补充条件','修正观点','推翻原判断'],'待核实')+
     field('kchReason','判断依据与下一步','',3,'哪些证据会改变我的判断？','text',2400)+
     '<small>仅记录个人判断，不切换版本，也不修改原文。更换快照会清除未保存的输入。</small><div id="kchHistory"></div></div>',
     '确认记录判断',async()=>{
       if(!active()||!pair)throw Error('请先核对两个版本。')
       await request('Save',{...pair,decision:val('kchDecision'),reason:val('kchReason'),confirm:true})
       if(!active())return
       $('pop').close()
       toast('已记录判断，可在新旧对比中回看。')
       await refresh()
     })
   const panel=$('kchPanel')
   let pair,seq=0
   const lines=v=>'<pre>'+html(v||'—')+'</pre>'
   async function load(){
     if(pair&&val('kchReason')&&!confirm('更换版本会清除未保存的输入，继续吗？')){
       $('kchA').value=pair.before;$('kchB').value=pair.after;return
     }
     const n=++seq,before=Number(val('kchA')),after=Number(val('kchB'))
     pair=null
     $('kchModel').replaceChildren();$('kchHistory').replaceChildren()
     $('kchReason').value='';$('kchDecision').selectedIndex=0
     const diff=$('kchDiff')
     diff.textContent='正在核对快照…'
     if(before>=after){diff.textContent='请选择先后两个不同版本。';return}
     try{
       const result=await request('Compare',{before,after})
       if(!active()||seq!==n)return
       pair={before,after}
       const {rows,total,history,added,removed,valid}=result
       const v=i=>versions[i-1]
       const heading=i=>'<div><strong>'+html(v(i).title)+'</strong><small>v'+i+' · '+html(v(i).coverage)+' · '+v(i).body.length+' 字</small></div>'
       diff.innerHTML='<div class="kch-pair">'+heading(before)+heading(after)+'</div>'+
         (added.length?'<small>新增依据　'+html(added.join('、'))+'</small>':'')+
         (removed.length?'<small>不再引用　'+html(removed.join('、'))+'</small>':'')+
         '<p>'+(total?'正文差异 '+total+' 处'+(total>rows.length?' · 仅展示前 '+rows.length+' 处':''):'正文没有变化')+'</p>'+
         rows.map((c,i)=>'<details '+(!i?'open':'')+'><summary>'+c.index+' · '+c.kind+(c.cut?' · 内容截短':'')+'</summary>'+
           '<div class="kch-pair">'+lines(c.before)+lines(c.after)+'</div></details>').join('')
       $('kchHistory').innerHTML=history.length?'<details><summary>历次判断 · '+history.length+'</summary>'+history.map(h=>
         '<p>v'+h.before+' → v'+h.after+' · '+html(h.decision)+' · '+html(h.at.slice(0,10))+'</p>'+lines(h.reason)).join('')+'</details>':''
       const model=$('kchModel')
       if(!valid){model.textContent='有引用依据已变化，仅供本地核对。';return}
       if(!total)return
       const codex=Board.knowledgeCodex()
       const data={...pair,backend:codex?'codex':'dsh',...(codex?AiPanel.knowledgeOptions(x.zone):{})}
       model.innerHTML='<button type="button" id="kchPreview">预览 AI 分析范围 · '+(codex?'Codex':'DSH')+'</button>'
       $('kchPreview').onclick=async e=>{
         e.target.disabled=true
         try{
           const p=await request('Preview',data)
           if(!active()||seq!==n)return
           model.innerHTML='<details open><summary>即将发送的内容 · 最多前 12 处差异</summary>'+lines((p.instructions||'')+'\n'+p.prompt)+'</details>'+
             (p.ticket?'<small>'+html(p.runtime.model)+' · 仅发送上述内容，可能产生用量。</small><button type="button" id="kchRun">确认发送并分析</button>':html(p.runtime.error))
           if(!p.ticket)return
           $('kchRun').onclick=async e=>{
             e.target.disabled=true;e.target.textContent='正在分析…'
             try{
               const reply=await request('Generate',{...data,ticket:p.ticket})
               if(active()&&n===seq)model.innerHTML='<strong>AI 分析 · '+html(reply.model)+'</strong>'+lines(reply.analysis)+'<small>请核对原文，另行记录自己的判断。</small>'
             }catch(err){if(active()&&n===seq)model.textContent=err.message+' 请重新预览。'}
           }
         }catch(err){if(active()&&n===seq){e.target.disabled=false;alert(err.message)}}
       }
     }catch(err){if(active()&&n===seq)diff.textContent=err.message}
   }
   $('kchA').onchange=$('kchB').onchange=load
   await load()
 }
 return {open}
})()
