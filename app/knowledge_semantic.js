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
     '<details><summary>本区全文索引</summary><p>首次查找会在本机分段，以后只更新变动的资料。段落位置、词语和可用的句向量只在本区缓存，不随备份迁移。清除后下次查找会重新建立。</p>'+btn('clear','清除本区索引')+'</details>'+
     '<div id="ksPair"></div><div id="ksHits" class="stack" aria-live="polite"></div></div>')
   const root=$('ks'),out=$('ksHits')
   const alive=()=>$('pop').open&&root===$('ks')&&x.zone===practice&&$('kn')
   const pair=KnowledgeBridge.connect(x,call,source,alive)
   let scope,rows=[],seq=0
   function snippet(v,j){
     return '<div data-snippet="'+j+'"><blockquote>'+html(v.quote)+'</blockquote>'+
       '<small>第 '+v.line+' 行 · '+html(v.reasons.join('　·　')||'来自你的选择')+'</small> '+btn('locate','定位原句')+' '+btn('pair','加入推演')+'</div>'
   }
   function card(r,i){
     const kept=r.choice==='keep',hidden=r.choice==='hide'
     return '<section class="krx-gap" data-hit="'+i+'"><small>'+html(r.folder)+' · '+html(r.kind)+' · v'+r.version+
       (kept?' · 已保留':'')+'</small><strong>'+html(r.title)+'</strong>'+snippet(r.passages[0],0)+
       (r.passages.length>1?'<details><summary>另有 '+(r.passages.length-1)+' 段相关原文</summary>'+r.passages.slice(1).map((v,j)=>snippet(v,j+1)).join('')+'</details>':'')+
       '<div class="krx-actions">'+
       (hidden?btn('reset','恢复'):btn('read','打开原文','primary')+
       (kept?btn('reset','取消保留'):btn('keep','保留线索'))+btn('hide','不相关')+(r.link?btn('link','关联到专题目录'):''))+
       '</div></section>'
   }
   async function search(){
     const request=++seq
     scope=scoped?source:{query:val('ksQuery')}
     out.textContent='正在本机检查全文索引…'
     const progress=async()=>{
       if(!alive()||seq!==request)return
       try{
         const p=await call(x,'SemanticProgress')
         if(alive()&&seq===request&&p.total)out.textContent='核对资料 '+p.done+' / '+p.total+' · 新建 '+p.created+' 段。可以关闭窗口，索引会继续更新。'
       }catch{}
       if(alive()&&seq===request)timer=setTimeout(progress,850)
     }
     let timer=setTimeout(progress,650)
     try{
       const result=await call(x,'Semantic',scope)
       if(!alive()||seq!==request)return
       rows=result.rows.concat(result.hidden)
       out.innerHTML=(scoped?'<strong>'+html(result.query)+'</strong>':'')+
         '<small id="ksStats">本区索引 '+result.index.segments+' 段 · 新建 '+result.index.created+' · 复用 '+result.index.reused+
         ' · 比对 '+result.index.evaluated+' 段不同原文'+
         (result.compared?' · 其中 '+result.compared+' 段使用句向量':' · 本机概念与原词匹配')+
         (result.bad?' · '+result.bad+' 份无法核对':'')+' · 最多展示 10 份</small>'+
         (result.index.persistent?'':'<b>无法保存索引，本次临时查找。可清除本区索引后重试。</b>')+(result.rows.map(card).join('')||'<p>暂未发现相关线索。可以换一种说法，或先补全材料正文。</p>')+
         (result.hidden.length?'<details><summary>已标为不相关 · '+result.hidden.length+'</summary>'+
             result.hidden.map((r,i)=>card(r,i+result.rows.length)).join('')+'</details>':'')
     }catch(e){if(alive()&&seq===request)out.textContent=e.message}
     finally{clearTimeout(timer);if(seq===request)seq++}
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
       if(op==='clear'){
         if(!confirm('清除当前资料区的分段和向量缓存？原文和保留的线索不受影响。'))return
         await call(x,'SemanticClear',{confirm:true})
         if(alive()){seq++;out.textContent='已清除本区索引。'+(scoped?' 重新打开即可建立。':'')}
         return
       }
       if(!r)return
       const group=b.closest('[data-snippet]')
       const passage=r.passages[Number(group?.dataset.snippet||0)]
       if(op==='pair')return pair.add(r,passage,scope.query||'')
       if(op==='locate'||op==='read'){
         if(x.doc&&KnowledgeEditor.hasDraft(x.zone,x.doc.id)||x.topics?.hasDraft())throw Error('请先保存当前草稿。')
         const current=await call(x,'SemanticVerify',{...scope,target:ptr(r),key:r.key,offset:passage.offset,quote:passage.quote})
         if(!alive()||!b.isConnected)return
         if(op==='locate'){
           const prev=group.querySelector('pre')
           if(prev){prev.remove();b.textContent='定位原句';return}
           group.insertAdjacentHTML('beforeend','<pre>'+html(current.before)+'<mark>'+html(passage.quote)+'</mark>'+html(current.after)+'</pre>')
           b.textContent='收起上下文'
           group.querySelector('mark').scrollIntoView({block:'center'})
           return
         }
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
