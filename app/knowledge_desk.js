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
 // Rebuild only table structure and escaped text. Never parse a remote DOM or load remote assets.
 function projectMarkup(part){
   const strip=s=>s.replace(/<img\b[^>]*>/gi,'〔仓库配图，见原始链接〕').replace(/<\/?(?:p|div|center|br|sup|sub|strong|b|a|span)\b[^>]*>/gi,'').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&')
   const plain=s=>markdown(strip(s))
   let result='',at=0
   for(const table of part.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
     let rows=''
     for(const row of table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
       let cells=''
       for(const cell of row[1].matchAll(/<t([hd])\b([^>]*)>([\s\S]*?)<\/t\1>/gi)){
         const tag=cell[1].toLowerCase()==='h'?'th':'td'
         const span=Math.max(1,Math.min(20,Number(cell[2].match(/\bcolspan\s*=\s*['"]?(\d{1,2})\b/i)?.[1]||1)))
         cells+='<'+tag+' colspan="'+span+'">'+html(strip(cell[3]).trim())+'</'+tag+'>'
       }
       if(cells)rows+='<tr>'+cells+'</tr>'
     }
     if(!rows)continue
     result+=plain(part.slice(at,table.index))+'<div class="kd-table"><table><tbody>'+rows+'</tbody></table></div>'
     at=table.index+table[0].length
   }
   return result+plain(part.slice(at))
 }
 function positionLabel(item){
   if(!item.locators)return item.start+'–'+(item.start+Array.from(item.text).length)+' / '+item.total+' 字'
   const loc=item.locators.filter(s=>/^[sp]/.test(s))
   const numbers=loc.map(s=>Number(s.slice(1)))
   const runs=[]
   for(const n of numbers){
     const last=runs.at(-1)
     if(last&&last[1]+1===n)last[1]=n
     else runs.push([n,n])
   }
   const range=runs.map(([a,b])=>a===b?String(a):a+'–'+b).join('、')
   return '第 '+range+(loc[0]?.startsWith('p')?' 页':' 段')+' · '+Array.from(item.text).length+' 字（含定位）'
 }
 function illustration(x,ref,mark,number){
   const f=mark.figure
   const figure=document.createElement('figure')
   figure.className='kd-figure'
   const open=document.createElement('button')
   open.type='button'
   open.dataset.kn='sheet'
   open.dataset.value=ref.id+':'+ref.version+':'+f.page
   open.title='核对整页原图'
   const canvas=document.createElement('canvas')
   const [a,b]=f.band
   canvas.width=1100;canvas.height=Math.round(1424*(b-a))
   const caption=document.createElement('figcaption')
   caption.textContent='['+number+'] '+f.label+'　·　第 '+f.page+' 页　·　查看完整原页 ↗'
   const hint=document.createElement('span')
   hint.textContent='正在读取本地原图…'
   open.append(canvas,hint)
   figure.append(open,caption)
   const render=async()=>{
     try{
       const result=await api('knowledgePage',{scene:'review',id:ref.id,version:ref.version,page:f.page},x.zone)
       if(!figure.isConnected)return
       const img=new Image()
       img.src=result.image
       await img.decode()
       const w=img.naturalWidth,h=img.naturalHeight
       canvas.width=w;canvas.height=Math.round(h*(b-a))
       canvas.getContext('2d').drawImage(img,0,h*a,w,h*(b-a),0,0,w,canvas.height)
       hint.remove()
     }catch(e){hint.textContent='原图无法显示 · '+e.message}
   }
   const observer=new IntersectionObserver(entries=>{
     if(entries.some(e=>e.isIntersecting)){observer.disconnect();render()}
   },{rootMargin:'700px'})
   observer.observe(figure)
   return figure
 }
 function citations(el,refs,anchors={},x){
   if(!refs?.length)return
   const displayed=new Set()
   const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT)
   const nodes=[]
   while(walker.nextNode()){
     const node=walker.currentNode
     if(!node.parentElement.closest('a,pre,code,button')&&node.data.includes('['))nodes.push(node)
   }
   for(const node of nodes){
     const fragment=document.createDocumentFragment()
     let offset=0
     for(const m of node.data.matchAll(/\[(\d+)(?::([psft][A-Za-z0-9.]{1,12}))?\]/g)){
       const ref=refs[Number(m[1])-1]
       if(!ref)continue
       const b=document.createElement('button')
       b.type='button';b.className='kd-ref';b.dataset.kn='source';b.dataset.value=ref.id+':'+ref.version
       const key=m[0].slice(1,-1),mark=anchors[key]
       if(mark)b.dataset.value+=':'+mark.unit
       b.title=ref.title+' · v'+ref.version+(mark?' · '+mark.label+'\n'+(mark.excerpt||mark.figure?.caption||''):'')
       if(mark?.figure&&x&&!displayed.has(key)){
         displayed.add(key)
         const block=node.parentElement.closest('p,blockquote,.kd-table,h2,h3,h4')||node.parentElement
         block.after(illustration(x,ref,mark,m[1]))
       }
       b.setAttribute('aria-label','来源 '+m[1]+' · '+b.title)
       b.textContent=mark?'['+m[1]+' · '+mark.label+']':m[0]
       fragment.append(node.data.slice(offset,m.index),b)
       offset=m.index+m[0].length
     }
     if(offset){fragment.append(node.data.slice(offset));node.replaceWith(fragment)}
   }
 }
 function pages(ref,nums,button){
   return '<div class="kd-pages">'+nums.map(n=>button('sheet','第 '+n+' 页 ↗','',ref.id+':'+ref.version+':'+n)).join('')+'</div>'
 }
 function observations(v,button){
   if(!v.observations?.length)return ''
   return '<details class="kd-observe"><summary>图像研读记录　·　'+v.observations.length+' 页</summary>'+
     v.observations.map(o=>{
       const ref=v.sources[o.source-1]
       return '<section><small>['+o.source+'] '+html(ref.title)+'　·　v'+ref.version+'</small>'+
         pages(ref,[o.page],button)+[['原图观察',o.visible],['估读与推导',o.estimate],['证据边界',o.limits]].map(([label,s])=>
         '<p><b>'+label+'</b>'+html(s)+'</p>').join('')+'<small>'+html(o.model+' · '+o.at.slice(0,16).replace('T',' '))+'</small></section>'
     }).join('')+'</details>'
 }
 function auditPages(v,run,button){
   return run.sheets.map(s=>{
     const ref=v.sources[s.source-1]
     return button('sheet','['+s.source+'] 第 '+s.page+' 页 ↗','',ref.id+':'+ref.version+':'+s.page)
   }).join('')
 }
 function reviews(v,button){
   const evidence=issue=>{
     if(!issue.mark)return ''
     const key=issue.mark.slice(1,-1)
     const ref=v.sources[Number(key.split(':')[0])-1],a=v.anchors?.[key]
     if(!ref)return ''
     return button('source','核对 '+issue.mark+(a?' · '+a.label:''),'',ref.id+':'+ref.version+(a?':'+a.unit:''))
   }
   const issueList=(issues,scope='原稿')=>issues.map(i=>
     '<article><header><b>'+html(i.kind)+'</b><small>'+ (i.line?scope+'第 '+i.line+' 行':'标题')+'</small>'+evidence(i)+'</header>'+
     '<blockquote>'+html(i.quote)+'</blockquote><p>'+html(i.reason)+'</p><p><strong>建议　</strong>'+html(i.fix)+'</p></article>').join('')
   const local=v.checks?.filter(i=>!(v.audit||v.audits?.at(-1))?.issues.some(a=>a.kind===i.kind&&a.line===i.line&&a.quote===i.quote))
   const checks=local?.length?'<div class="kd-audit"><b>请核对等式</b>'+issueList(local)+'</div>':''
   const records=v.audit?[v.audit]:[...(v.audits||[])].reverse()
   return checks+records.map((r,i)=>'<details class="kd-audit" '+(v.audit?'open':'')+'><summary>独立复核　·　'+
     (r.issues.length?r.issues.length+' 项待核':'未列出疑点')+'　'+html(r.at.slice(0,16).replace('T',' '))+'</summary>'+
     '<small>'+html(r.model)+'　·　'+r.parts+' 处原文　·　'+r.sheets.length+' / '+r.totalPages+' 页附原图</small>'+
     '<div class="kd-pages">'+auditPages(v,r,button)+'</div>'+
     (r.statisticalNote?'<p class="kn-callout">'+html(r.statisticalNote)+'</p>':'')+'<p>'+html(r.summary)+'</p>'+
     (r.cautions?.length?'<strong>复核摘要中的等式也需核对</strong>'+issueList(r.cautions,'复核摘要'):'')+issueList(r.issues)+
     '<small>同一模型独立审读，仅供核查。请以原始材料为准。</small></details>').join('')
 }
 function preview(p,button){
   const refs=p.sources||[]
   const old=p.before?.split('\n')||[],now=p.body?.split('\n')||[]
   const changed=(lines,other,tag)=>lines.filter(l=>l&&!other.has(l)).map(l=>'<'+tag+'>'+html(l)+'</'+tag+'>').join('')
   const diff=old.length?'<details class="kd-diff"><summary>与当前版本对照 · 按段落查看增删</summary>'+changed(old,new Set(now),'del')+changed(now,new Set(old),'ins')+'</details>':''
   return '<div class="kn-paper"><div class="kn-caption">'+(p.action==='audit'?'复核预览 · v'+p.version:'未保存草稿')+'　/　'+html(p.folder)+'<span class="kn-spacer"></span>'+button('dismiss','返回阅读','back')+'</div><h1>'+html(p.title)+'</h1>'+reviews(p,button)+diff+observations(p,button)+'<div class="kn-copy">'+markdown(p.body,p.title)+'</div>'+sources(refs,button)+'</div>'
 }
 const labels={audit:'保存复核记录',reviewAccess:'发送独立复核',vision:'发送原页研读',search:'联网搜索',inspect:'访问原始来源',watch:'跟踪目录',unwatch:'停止跟踪',folder:'新建目录',list:'发送目录与标题',read:'发送所选正文',collect:'收录这一篇',report:'保存研究报告',revise:'保存为新版本',move:'移动这篇材料',link:'添加目录引用'}
 function approval(p,button){
   let detail=''
   if(p.action==='reviewAccess'){
     detail='<strong>'+html(p.title)+(p.version?' · v'+p.version:' · 草稿')+'</strong>'+
       '<small>新上下文 · 不带聊天记录。将发送报告与 '+p.parts+' 处原文，另附 '+p.sheets.length+' / '+p.totalPages+' 页图像。会产生额外模型用量。</small>'+
       '<div class="kd-pages">'+auditPages(p,p,button)+'</div><small>'+html(p.runtime.model+' · '+p.runtime.host)+'</small>'+
       '<details><summary>查看完整指令和发送范围</summary><pre>'+html(p.prompt)+'</pre></details>'
   }else if(p.action==='search'){
     detail='<strong>'+html(p.query)+'</strong><small>将以上关键词发送给 '+html(p.provider)+'。只返回检索线索，不写入书架。</small>'
   }else if(p.action==='inspect'){
     detail='<strong>'+html(p.url)+'</strong><small>'+ (p.project?'向 api.github.com 核对公开项目、许可和当前提交，读取该版本 README。':'只访问此站点，不带登录信息。')+' 提取后另行确认收录，暂不发送正文给模型。</small>'
   }else if(p.settings){
     const s=p.settings
     detail='<strong>'+html(p.query||'停止收集该目录的新候选')+'</strong>'+
       (s.previous?'<small>原跟踪词　'+html(s.previous)+'</small>':'')+
       '<small>'+html(s.enabled?'每 '+s.hours+' 小时检查':'目前暂停，可在订阅中开启')+' · 仅缓存候选，不调用模型。保留现有订阅和排除词。</small>'+
       '<details><summary>检查范围</summary>'+html(s.feeds.join('、')+'，自定义来源 '+s.customCount+' 个')+'</details>'
   }else if(p.action==='vision'){
     const {ref,pages:nums,text}=p.items[0]
     detail='<strong>'+html(ref.title)+' · v'+ref.version+'</strong>'+pages(ref,nums,button)+
       '<small>仅将以上整页图像交给独立 DSH 调用，产生额外模型用量。正文、重排表格和读图结果将进入主会话。不会写入书架。</small>'+
       '<small>'+html(p.runtime.model+' · '+p.runtime.host)+'</small><details><summary>核对指令与正文</summary><pre>'+html(p.prompt+'\n'+text)+'</pre></details>'
   }else if(p.action==='read'){
     detail='<small>所选内容将发送至已配置的远程模型，并保留在会话历史中。共匹配 '+p.total+' 份，本次可选 '+p.items.length+' 份。</small>'+
      p.items.map(item=>{const {ref:r,text,stale}=item;return '<div class="kd-excerpt"><label><input type="checkbox" name="kdAllow" value="'+html(r.id)+'" '+(stale?'':'checked')+'>'+html(r.title)+'</label><details><summary>'+html(r.coverage)+' · v'+r.version+' · '+positionLabel(item)+(stale?' · 依据已变化':'')+'</summary><small>'+html([r.locator,r.url].filter(Boolean).join(' · '))+'</small><pre>'+html(text)+'</pre></details></div>'}).join('')
   }else if(p.action==='list'){
     detail='<details><summary>将发给远程模型的目录与标题</summary><pre>'+html(p.folders.join('\n')+'\n'+p.items.map(r=>r.folders.join('、')+' · '+r.title+' · '+r.kind+' · v'+r.version+' · '+r.coverage+' · '+r.id).join('\n'))+'</pre></details>'
   }else if(p.data){
     const d=p.data
     detail=(d.origin?'<small>'+html(d.url)+' · '+d.body.length+' 字'+(d.origin.pages?' · 原件 '+(d.origin.bytes/1048576).toFixed(1)+' MB · '+d.origin.ocr.length+' 页 OCR · '+d.origin.empty.length+' 页无文字':'')+'</small>':'')+'<strong>'+html(d.title)+'</strong><small>'+html(d.author+' · '+d.locator+' · '+d.coverage)+'</small><details><summary>核对原文与出处</summary><pre>'+html(d.body)+'</pre><a href="'+html(d.url)+'" rel="noreferrer noopener">'+html(d.url)+' ↗</a></details>'+(p.rev?'<small>同源材料已在书架。沿用《'+html(p.original)+'》，有差异的内容作为待核版本。</small>':'')
   }else if(p.body){
     detail='<strong>'+html(p.title)+'</strong><small>'+p.body.length+' 字 · '+p.sources.length+' 份依据 · '+Object.keys(p.anchors||{}).length+' 处定位 · '+Object.values(p.anchors||{}).filter(a=>a.figure).length+' 张图表</small>'+button('preview','在左侧预览全文','file')
     if(p.audit)detail+='<strong>独立复核 · '+(p.audit.issues.length?p.audit.issues.length+' 项待核':'未列出疑点')+'</strong><small>'+
       (p.action==='audit'?'只附加本版复核记录，正文不变。':'保存时将附上复核意见。退回修订会将意见交还 DSH，当前草稿不落盘。')+'复核意见会回到主会话。</small>'
     else if(p.warning)detail+='<strong>尚未复核 · '+html(p.warning)+'</strong>'
     else if(p.checks?.length)detail+='<strong>本机复算发现 '+p.checks.length+' 处可疑等式</strong>'
   }else if(p.previous)detail='<strong>'+html(p.previous)+'</strong><small>原目录　'+html(p.origin)+'</small>'
   const remote=['reviewAccess','vision','list','read','inspect','search'].includes(p.action)
   return '<div class="kd-head"><b>'+labels[p.action]+'</b><small>等待确认</small></div><div class="kd-scroll"><p>'+html(p.plan)+'</p>'+
     (p.folder?'<div class="kd-target">'+Review.ico('folder')+html(p.folder)+'</div>':'')+detail+'</div>'+
     '<div class="kd-controls">'+button('reject','拒绝并停止', '',p.token)+
     (['report','revise'].includes(p.action)&&!p.warning?(p.audit?button('returnDraft','退回修订','',p.token):button('reviewDraft','先独立复核','',p.token)):'')+button('approve',(remote?'允许':'确认')+labels[p.action],'',p.token,'kn-primary')+'</div>'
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
     if(p.body&&(p.audit||p.checks?.length||!x.doc||x.doc?.id===p.id))x.preview()
   }
   x.preview=()=>{
     if(!x.proposal?.body)return
     $('kdPreview').innerHTML=preview(x.proposal,button)
     citations($('kdPreview').querySelector('.kn-copy'),x.proposal.sources,x.proposal.anchors,x)
     $('kdPreview').hidden=false;$('kdPreview').scrollTop=0
   }
   x.decide=async(token,approve,extra={})=>{
     if(x.sending||x.proposal?.token!==token)return
     const chosen=[...document.querySelectorAll('#kdDecision input:checked')].map(e=>e.value)
     if(approve&&x.proposal.action==='vision')chosen.push(x.proposal.items[0].ref.id)
     if(approve&&x.proposal.action==='read'&&!chosen.length)throw Error('请选择允许发送的材料，或拒绝本次读取。')
     x.sending=true
     try{
       const res=await call(x,'Decide',{token,session:Board.knowledgeSession(),approve,chosen,...extra})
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
       if(!p&&state.progress){
         const pane=$('kdDecision')
         if(x.proposal)hide()
         if(!pane.querySelector('.kd-elapsed')){
           pane.innerHTML='<div class="kd-head"><span></span><small class="kd-elapsed" aria-hidden="true"></small></div>'
           pane.hidden=false
         }
         const t=state.progress.seconds
         const title=pane.querySelector('span')
         if(title.textContent!==state.progress.label)title.textContent=state.progress.label
         pane.querySelector('.kd-elapsed').textContent=Math.floor(t/60)+':'+String(t%60).padStart(2,'0')
         return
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
 return {reviews,observations,connect,tree,expand,paths,contains,sources,markdown,citations,positionLabel,projectMarkup}
})()
