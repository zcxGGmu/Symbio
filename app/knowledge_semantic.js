'use strict'
const KnowledgeSemantic=(()=>{
 const btn=(op,label,style='')=>'<button type="button" class="'+style+'" data-ks="'+op+'">'+html(label)+'</button>'
 function open(x,call,source={},back,linked){
   const scoped=source.series||source.id
   const prompt=scoped?'':field('ksQuery','想找回什么？',source.query||'',0,'试试「旧资料更正后，怎样避免误用过时的记忆？」','search',300)
   modal('<div id="ks" class="stack krx"><div class="krx-actions">'+(back?btn('back','‹ 返回专题'):'')+
     '<h2>语义关联</h2></div>'+prompt+(scoped?'':btn('search','查找本区资料','primary'))+
     '<small>仅在本机对照当前正文。相关片段可能持相反观点，不计入原文证据。'+
     (source.series?'只查专题目录以外的材料。':'')+'保留线索不会移动原件或更改会话范围。</small>'+
     '<div id="ksHits" class="stack" aria-live="polite"></div></div>')
   const root=$('ks'),out=$('ksHits')
   const alive=()=>$('pop').open&&root===$('ks')&&x.zone===practice&&$('kn')
   let scope,rows=[],seq=0
   function card(r,i){
     const kept=r.choice==='keep',hidden=r.choice==='hide'
     return '<section class="krx-gap" data-hit="'+i+'"><small>'+html(r.folder)+' · '+html(r.kind)+' · v'+r.version+
       (kept?' · 已保留':'')+'</small><strong>'+html(r.title)+'</strong><blockquote>'+html(r.quote)+'</blockquote>'+
       '<small>'+html(r.reasons.join('　·　')||'来自你的选择')+'</small><div class="krx-actions">'+
       (hidden?btn('reset','恢复'):btn('read','打开原文','primary')+
       (kept?btn('reset','取消保留'):btn('keep','保留线索'))+btn('hide','不相关')+(r.link?btn('link','关联到专题目录'):''))+
       '</div></section>'
   }
   async function search(){
     const request=++seq
     scope=scoped?source:{query:val('ksQuery')}
     out.textContent='正在本机查找相关片段…'
     try{
       const result=await call(x,'Semantic',scope)
       if(!alive()||seq!==request)return
       rows=result.rows.concat(result.hidden)
       out.innerHTML=(scoped?'<strong>'+html(result.query)+'</strong>':'')+
         '<small>检查 '+result.scanned+' 份 · '+(result.compared?'本机句向量比较 '+result.compared+' 份，结合概念与原词':'按本机概念和原词匹配')+
         (result.long?' · '+result.long+' 份长文仅查首尾各 8,000 字':'')+(result.bad?' · '+result.bad+' 份无法核对':'')+
         ' · 最多展示 10 条</small>'+(result.rows.map(card).join('')||'<p>暂未发现相关线索。可以换一种说法，或先补全材料正文。</p>')+
         (result.hidden.length?'<details><summary>已标为不相关 · '+result.hidden.length+'</summary>'+
             result.hidden.map((r,i)=>card(r,i+result.rows.length)).join('')+'</details>':'')
     }catch(e){if(alive()&&seq===request)out.textContent=e.message}
   }
   if(!scoped){
     $('ksQuery').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();search()}}
     $('ksQuery').oninput=()=>{seq++;out.textContent=''}
     $('ksQuery').focus()
   }
   root.onclick=async e=>{
     const b=e.target.closest('[data-ks]')
     if(!b||b.disabled||!alive())return
     const op=b.dataset.ks,r=rows[b.closest('[data-hit]')?.dataset.hit]
     b.disabled=true
     try{
       if(op==='back')return await back()
       if(op==='search')return await search()
       if(!r)return
       if(op==='read'){
         if(x.doc&&KnowledgeEditor.hasDraft(x.zone,x.doc.id)||x.topics?.hasDraft())throw Error('请先保存当前草稿。')
         const current=await call(x,'Read',{id:r.id})
         if(!alive()||!b.isConnected)return
         if(current.rev!==r.rev||current.pending)throw Error('材料已变化，请重新查找。')
         $('pop').close()
         await Knowledge.start({id:r.id,folder:r.folder})
         return
       }
       if(op==='link'){
         if(!r.link||!confirm('将「'+r.title+'」关联到「'+scope.folder+'」？两处共享修改。跟随专题目录的会话也将包含这份材料。'))return
         await call(x,'ResearchLink',{...scope,id:r.id,rev:r.rev,confirm:true})
         if(alive())await linked()
         return
       }
       await call(x,'SemanticSet',{...scope,target:ptr(r),previous:r.choice,key:r.key,choice:op,confirm:true})
       if(alive()&&b.isConnected)await search()
     }catch(err){toast(err.message)}finally{b.disabled=false}
   }
   if(scoped||source.query)return search()
 }
 return {open}
})()
