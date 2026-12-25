'use strict'
// Presentation of native tool proposals. A click authorizes only the opaque token on screen.
const KnowledgeDesk=(()=>{
 const normalize=name=>name.split('/').map(s=>s.trim()).filter(Boolean).join(' / ')
 const paths=r=>[...new Set([r.subject,...(r.also||[])].map(normalize))]
 const contains=(r,folder)=>!folder||paths(r).some(s=>s===folder||s.startsWith(folder+' / '))
 function expand(x,path){
   const names=path.split(' / ')
   for(let i=1;i<=names.length;i++)x.tree.add(names.slice(0,i).join(' / '))
 }
 function tree(x,rows,row){
   const root={children:new Map()}
   function file(name,r){
     let node=root
     for(const part of normalize(name).split(' / ')){
       if(!node.children.has(part))node.children.set(part,{children:new Map(),files:[],ids:new Set()})
       node=node.children.get(part)
       if(r)node.ids.add(r.id)
     }
     if(r)node.files.push(r)
   }
   for(const f of x.folders)file(f.path)
   for(const r of rows)for(const path of paths(r))file(path,r)
   function display(node,prefix){
     return [...node.children].map(([name,child])=>{
       const path=prefix?prefix+' / '+name:name,open=x.tree.has(path)
       const branch='<button class="kn-branch '+(path===x.folder?'chosen':'')+'" data-kn="branch" data-value="'+html(path)+'" aria-expanded="'+open+'"><i>'+ (open?'⌄':'›')+'</i>'+Review.ico('folder')+'<span>'+html(name)+'</span><small>'+child.ids.size+'</small></button>'
       if(!open)return branch
       return branch+'<div class="kn-group">'+display(child,path)+child.files.map(r=>row(x,r,path)).join('')+'</div>'
     }).join('')
   }
   return display(root,'')
 }
 function sources(refs,button){
   if(!refs?.length)return ''
   return '<div class="kd-basis"><b>引用依据</b>'+refs.map((r,i)=>
     button('source','['+(i+1)+']　'+r.title+'　·　v'+r.version+'　'+r.coverage+(r.current===false?'　·　依据已变化':''),'',r.id+':'+r.version)).join('')+'</div>'
 }
 function markdown(body,title=''){
   if(title){
     const top=body.match(/^\s*#\s+([^\n]+)\n+/)
     const clean=t=>t.trim().replaceAll('**','').replace(/[（(]约?\s*\d+\s*字[）)]$/,'').trim()
     if(top&&clean(top[1])===clean(title))body=body.slice(top[0].length)
   }
   // Keep tables legible without adding a remote renderer or allowing raw HTML.
   const lines=body.split('\n')
   let htmlText='',start=0,code=false
   for(let i=0;i<lines.length-1;i++){
     if(lines[i].startsWith('```'))code=!code
     if(code||!lines[i].includes('|')||!/^\s*\|?\s*:?-{3,}:?\s*\|[\s|:-]+$/.test(lines[i+1]))continue
     const cells=s=>s.trim().replace(/^\||\|$/g,'').split('|').map(x=>html(x.trim().replaceAll('**','')))
     htmlText+=Review.markdown(lines.slice(start,i).join('\n'))+'<div class="kd-table"><table><thead><tr><th>'+cells(lines[i]).join('</th><th>')+'</th></tr></thead><tbody>'
     i+=2
     while(i<lines.length&&lines[i].includes('|')){
       htmlText+='<tr><td>'+cells(lines[i]).join('</td><td>')+'</td></tr>'
       i++
     }
     htmlText+='</tbody></table></div>';start=i;i--
   }
   return htmlText+Review.markdown(lines.slice(start).join('\n'))
 }
 function citations(el,refs){
   if(!refs?.length)return
   const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT)
   const nodes=[]
   while(walker.nextNode()){
     const node=walker.currentNode
     if(!node.parentElement.closest('a,pre,code,button')&&node.data.includes('['))nodes.push(node)
   }
   for(const node of nodes){
     const fragment=document.createDocumentFragment()
     let offset=0
     for(const m of node.data.matchAll(/\[(\d+)\]/g)){
       const ref=refs[Number(m[1])-1]
       if(!ref)continue
       const b=document.createElement('button')
       b.type='button';b.className='kd-ref';b.dataset.kn='source';b.dataset.value=ref.id+':'+ref.version
       b.title=ref.title+' · v'+ref.version
       b.setAttribute('aria-label','来源 '+m[1]+' · '+b.title)
       b.textContent=m[0]
       fragment.append(node.data.slice(offset,m.index),b)
       offset=m.index+m[0].length
     }
     if(offset){fragment.append(node.data.slice(offset));node.replaceWith(fragment)}
   }
 }
 function preview(p,button){
   const refs=p.sources||[]
   const old=p.before?.split('\n')||[],now=p.body?.split('\n')||[]
   const changed=(lines,other,tag)=>lines.filter(l=>l&&!other.has(l)).map(l=>'<'+tag+'>'+html(l)+'</'+tag+'>').join('')
   const diff=old.length?'<details class="kd-diff"><summary>与当前版本对照 · 按段落查看增删</summary>'+changed(old,new Set(now),'del')+changed(now,new Set(old),'ins')+'</details>':''
   return '<div class="kn-paper"><div class="kn-caption">未保存草稿　/　'+html(p.folder)+'<span class="kn-spacer"></span>'+button('dismiss','返回阅读','back')+'</div><h1>'+html(p.title)+'</h1>'+diff+'<div class="kn-copy">'+markdown(p.body,p.title)+'</div>'+sources(refs,button)+'</div>'
 }
 const labels={search:'联网搜索',inspect:'访问原始来源',watch:'跟踪目录',unwatch:'停止跟踪',folder:'新建目录',list:'发送目录与标题',read:'发送所选正文',collect:'收录这一篇',report:'保存研究报告',revise:'保存为新版本',move:'移动这篇材料',link:'添加目录引用'}
 function approval(p,button){
   let detail=''
   if(p.action==='search'){
     detail='<strong>'+html(p.query)+'</strong><small>将以上关键词发送给 '+html(p.provider)+'。只返回检索线索，不写入书架。</small>'
   }else if(p.action==='inspect'){
     detail='<strong>'+html(p.url)+'</strong><small>'+ (p.project?'向 api.github.com 核对公开项目、许可和当前提交，读取该版本 README。':'只访问此站点，不带登录信息。')+' 提取后另行确认收录，暂不发送正文给模型。</small>'
   }else if(p.settings){
     const s=p.settings
     detail='<strong>'+html(p.query||'停止收集该目录的新候选')+'</strong>'+
       (s.previous?'<small>原跟踪词　'+html(s.previous)+'</small>':'')+
       '<small>'+html(s.enabled?'每 '+s.hours+' 小时检查':'目前暂停，可在订阅中开启')+' · 仅缓存候选，不调用模型。保留现有订阅和排除词。</small>'+
       '<details><summary>检查范围</summary>'+html(s.feeds.join('、')+'，自定义来源 '+s.customCount+' 个')+'</details>'
   }else if(p.action==='read'){
     detail='<small>所选内容将发送至已配置的远程模型，并保留在会话历史中。共匹配 '+p.total+' 份，本次可选 '+p.items.length+' 份。</small>'+
      p.items.map(({ref:r,text,start,total,stale})=>'<div class="kd-excerpt"><label><input type="checkbox" name="kdAllow" value="'+html(r.id)+'" '+(stale?'':'checked')+'>'+html(r.title)+'</label><details><summary>'+html(r.coverage)+' · v'+r.version+' · '+start+'–'+(start+Array.from(text).length)+' / '+total+' 字'+(stale?' · 依据已变化':'')+'</summary><small>'+html([r.locator,r.url].filter(Boolean).join(' · '))+'</small><pre>'+html(text)+'</pre></details></div>').join('')
   }else if(p.action==='list'){
     detail='<details><summary>将发给远程模型的目录与标题</summary><pre>'+html(p.folders.join('\n')+'\n'+p.items.map(r=>r.folders.join('、')+' · '+r.title+' · '+r.kind+' · v'+r.version+' · '+r.coverage+' · '+r.id).join('\n'))+'</pre></details>'
   }else if(p.data){
     const d=p.data
     detail=(d.origin?'<small>'+html(d.url)+' · '+d.body.length+' 字'+(d.origin.pages?' · 原件 '+(d.origin.bytes/1048576).toFixed(1)+' MB · '+d.origin.ocr.length+' 页 OCR · '+d.origin.empty.length+' 页无文字':'')+'</small>':'')+'<strong>'+html(d.title)+'</strong><small>'+html(d.author+' · '+d.locator+' · '+d.coverage)+'</small><details><summary>核对原文与出处</summary><pre>'+html(d.body)+'</pre><a href="'+html(d.url)+'" rel="noreferrer noopener">'+html(d.url)+' ↗</a></details>'+(p.rev?'<small>同源材料已在书架。沿用《'+html(p.original)+'》，有差异的内容作为待核版本。</small>':'')
   }else if(p.body){
     detail='<strong>'+html(p.title)+'</strong><small>'+p.body.length+' 字 · '+p.sources.length+' 份依据</small>'+button('preview','在左侧预览全文','file')
   }else if(p.previous)detail='<strong>'+html(p.previous)+'</strong><small>原目录　'+html(p.origin)+'</small>'
   const remote=['list','read','inspect','search'].includes(p.action)
   return '<div class="kd-head"><b>'+labels[p.action]+'</b><small>等待确认</small></div><div class="kd-scroll"><p>'+html(p.plan)+'</p>'+
     (p.folder?'<div class="kd-target">'+Review.ico('folder')+html(p.folder)+'</div>':'')+detail+'</div>'+
     '<div class="kd-controls">'+button('reject','拒绝并停止', '',p.token)+button('approve',(remote?'允许':'确认')+labels[p.action],'',p.token,'kn-primary')+'</div>'
 }
 function connect(x,{call,button,active,refresh,remember}){
   const grip=$('kdResize')
   const size=v=>{
     x.split=Math.min(58,Math.max(28,v))
     $('studio').style.setProperty('--kd-width',x.split+'%')
     grip.setAttribute('aria-valuenow',String(Math.round(x.split)))
   }
   size(x.split||36)
   grip.onkeydown=e=>{
     if(!['ArrowLeft','ArrowRight'].includes(e.key))return
     e.preventDefault();size(x.split+(e.key==='ArrowLeft'?2:-2));remember(x)
   }
   grip.onpointerdown=e=>{
     grip.setPointerCapture(e.pointerId)
     const box=$('studio').getBoundingClientRect()
     grip.onpointermove=ev=>size(100*(box.right-ev.clientX)/box.width)
     grip.onlostpointercapture=()=>{grip.onpointermove=null;remember(x)}
   }
   $('nativeBox').insertAdjacentHTML('afterend','<div id="kdDecision" aria-live="polite" hidden></div>')
   function hide(){
     x.proposal=null
     $('kdDecision').hidden=true;$('kdDecision').replaceChildren()
     $('kdPreview').hidden=true;$('kdPreview').replaceChildren()
     $('kdNotice').hidden=true
   }
   function show(p){
     x.proposal=p
     $('kdDecision').innerHTML=approval(p,button)
     $('kdDecision').hidden=false
     if(p.body&&(!x.doc||x.doc?.id===p.id))x.preview()
   }
   x.preview=()=>{
     if(!x.proposal?.body)return
     $('kdPreview').innerHTML=preview(x.proposal,button)
     citations($('kdPreview').querySelector('.kn-copy'),x.proposal.sources)
     $('kdPreview').hidden=false;$('kdPreview').scrollTop=0
   }
   x.decide=async(token,approve)=>{
     if(x.sending||x.proposal?.token!==token)return
     const chosen=[...document.querySelectorAll('#kdDecision input:checked')].map(e=>e.value)
     if(approve&&x.proposal.action==='read'&&!chosen.length)throw Error('请选择允许发送的材料，或拒绝本次读取。')
     x.sending=true
     try{
       const res=await call(x,'Decide',{token,session:Board.knowledgeSession(),approve,chosen})
       if(!active())return
       const previewed=!$('kdPreview').hidden
       hide()
       if(approve&&res.tracking){await refresh(res,true);toast(res.status)}
       else if(approve&&(res.id||res.status==='目录已创建')){
         x.received=token
         await refresh({...res,previewed})
       }else toast(res.status)
     }finally{x.sending=false}
   }
   async function poll(){
     if(!active())return
     try{
       const session=Board.knowledgeSession()
       const state=await call(x,'Poll',{session,folder:x.folder||''})
       if(!active()||x.sending||session!==Board.knowledgeSession())return
       const p=state.pending,receipt=state.receipt
       if(state.mismatch){
         hide();$('kdDecision').innerHTML='<p>当前不是绑定的知识会话。请保留草稿后，点右上角重新连接以返回。</p>'
         $('kdDecision').hidden=false;return
       }
       if(!p&&(!$('kdDecision').hidden||x.proposal))hide()
       if(p&&p.token!==x.proposal?.token){hide();show(p)}
       $('kdNotice').hidden=!p||x.actions.chat()
       if(receipt&&x.received!==receipt.token){
         x.received=receipt.token
         await refresh(receipt,true)
       }
       x.pollError=false
     }catch(err){if(!x.pollError&&active())toast(err.message);x.pollError=true}
     finally{if(active())x.poll=setTimeout(poll,900)}
   }
   poll()
 }
 return {connect,tree,expand,paths,contains,sources,markdown,citations}
})()
