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
 // Both the management drawer and the reading desk use the same ordered paths.
 // A source linked into multiple branches counts once for each common ancestor.
 function catalog(folders,rows,order){
   const root={children:new Map(),files:[],ids:new Set()}
   function file(name,r){
     let node=root
     for(const part of normalize(name).split(' / ')){
       if(!node.children.has(part))node.children.set(part,{children:new Map(),files:[],ids:new Set()})
       node=node.children.get(part)
       if(r)node.ids.add(r.id)
     }
     if(r)node.files.push(r)
   }
   for(const f of folders)file(f.path)
   for(const r of rows)for(const path of paths(r))file(path,r)
   function sort(node,prefix){
     const entries=[...[...node.children].map(([name,child])=>{
       const path=prefix?prefix+' / '+name:name
       return {key:'d:'+name,name,path,count:child.ids.size,children:sort(child,path)}
     }),...node.files.map(file=>({key:'i:'+file.id,file}))]
     const rank=new Map((order?.get(prefix)||[]).map((key,i)=>[key,i]))
     if(rank.size)entries.sort((a,b)=>(rank.get(a.key)??rank.size)-(rank.get(b.key)??rank.size))
     return entries
   }
   return sort(root,'')
 }
 function tree(x,rows,row){
   function display(entries,prefix){
     return entries.map(({key,name,path,count,children,file})=>{
       const unit=body=>'<div class="ko-unit" data-ko-key="'+html(key)+'" data-ko-parent="'+html(prefix)+'">'+body+'</div>'
       if(file)return unit(row(x,file,prefix))
       const open=x.tree.has(path)
       const branch='<button class="kn-branch '+(path===x.folder?'chosen':'')+'" data-kn="branch" data-value="'+html(path)+'" aria-expanded="'+open+'"><i>'+ (open?'⌄':'›')+'</i>'+Review.ico('folder')+'<span>'+html(name)+'</span><small>'+count+'</small></button>'
       const item=x.removal?x.removal.wrap(branch,path):branch
       return unit(open?item+'<div class="kn-group">'+display(children,path)+'</div>':item)
     }).join('')
   }
   return display(catalog(x.folders,rows,x.order),'')
 }
 function sources(refs,button){
   if(!refs?.length)return ''
   return '<div class="kd-basis"><b>引用依据</b>'+refs.map((r,i)=>
     button('source','['+(i+1)+']　'+r.title+'　·　v'+r.version+'　'+r.coverage+(r.current===false?'　·　依据已变化':''),'',r.id+':'+r.version)).join('')+'</div>'
 }
 // Diagrams are ordinary Markdown tables in storage. Only a report with an
 // explicit figure heading opts in. No executable drawing language or image URL.
 const mapHeading=/^#{1,4}\s+(流程图|结构图|时间线|对照图)\s*[｜|：:]\s*(.+)$/
 function diagram(kind,title,header,rows){
   const names=['流程图','结构图','时间线','对照图']
   const icons=['M3 6h5v5H3zM16 13h5v5h-5zM8 8.5h5v7h3','M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
     'M6 3v18M3 6h6M3 17h6M12 6h9M12 17h6','M3 4h18v16H3zM3 9h18M10 4v16M3 14h18']
   const icon='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">'+
     '<path d="'+icons[names.indexOf(kind)]+'"/></svg>'
   const cards=rows.map(([name,...values])=>{
     const facts=values.map((v,j)=>'<div class="kd-fact"><small>'+header[j+1]+'</small><span>'+v+'</span></div>').join('')
     return '<li><div class="kd-point"><b>'+name+'</b>'+facts+'</div></li>'
   }).join('')
   const style={'流程图':'flow','时间线':'time','结构图':'group','对照图':'matrix'}[kind]
   return '<figure class="kd-map kd-'+style+(rows.length<=3?' kd-short':'')+'" data-kind="'+kind+'">'+
     '<figcaption><span>'+icon+kind+'</span><strong>'+html(title.replaceAll('**',''))+'</strong></figcaption>'+
     '<ol aria-label="'+header[0]+'">'+cards+'</ol></figure>'
 }
 function markdown(body,title='',inlineCell){
   if(title){
     const top=body.match(/^\s*#\s+([^\n]+)\n+/)
     const clean=t=>t.trim().replaceAll('**','').replace(/[（(]约?\s*\d+\s*字[）)]$/,'').trim()
     if(top&&clean(top[1])===clean(title))body=body.slice(top[0].length)
   }
   const lines=body.split(/\r?\n/)
   // Rich cells are for chat tables only. Figure labels also enter attributes.
   const cell=!title&&inlineCell||((s)=>html(s.replaceAll('**','')))
   const cells=s=>s.trim().replace(/^\||\|$/g,'').split(/(?<!\\)\|/).map(x=>cell(x.trim().replaceAll('\\|','|')))
   const prose=end=>Review.markdown(lines.slice(start,end).join('\n'))
   let htmlText='',start=0,code=false
   for(let i=0;i<lines.length-1;i++){
     if(lines[i].startsWith('```')){code=!code;continue}
     if(code||!lines[i].includes('|')||!/^\s*\|?\s*:?-{3,}:?\s*\|[\s|:-]+$/.test(lines[i+1]))continue
     let h=i-1
     while(h>=start&&!lines[h].trim())h--
     const label=title&&h>=start&&lines[h].match(mapHeading)
     const header=cells(lines[i]),rows=[]
     let end=i+2
     while(end<lines.length&&lines[end].includes('|')&&!/^(?:```|#)/.test(lines[end]))rows.push(cells(lines[end++]))
     if(label&&header.length>=2&&header.length<=5&&rows.length>=2&&rows.length<=8&&
        rows.every(r=>r.length===header.length&&r[0])){
       htmlText+=prose(h)+diagram(label[1],label[2],header,rows)
     }else{
       htmlText+=prose(i)+'<div class="kd-table"><table><thead><tr><th>'+header.join('</th><th>')+'</th></tr></thead><tbody>'+
         rows.map(row=>'<tr><td>'+row.join('</td><td>')+'</td></tr>').join('')+'</tbody></table></div>'
     }
     start=end;i=end-1
   }
   return htmlText+prose(lines.length)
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
   if(!item.locators)return item.start+'–'+(item.start+item.length)+' / '+item.total+' 字'
   const loc=item.locators.filter(s=>/^[sp]/.test(s))
   const numbers=loc.map(s=>Number(s.slice(1)))
   const runs=[]
   for(const n of numbers){
     const last=runs.at(-1)
     if(last&&last[1]+1===n)last[1]=n
     else runs.push([n,n])
   }
   const range=runs.map(([a,b])=>a===b?String(a):a+'–'+b).join('、')
   return '第 '+range+(loc[0]?.startsWith('p')?' 页':' 段')+' · '+item.length+' 字（含定位）'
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
       KnowledgeRegion.bind(canvas,{img,band:[a,b],page:f.page,label:f.label,source:ref.id,version:ref.version})
       hint.remove()
     }catch(e){hint.textContent='原图无法显示 · '+e.message}
   }
   const observer=new IntersectionObserver(entries=>{
     if(entries.some(e=>e.isIntersecting)){observer.disconnect();render()}
   },{rootMargin:'700px'})
   observer.observe(figure)
   return figure
 }
 function webPicture(x,ref,mark,number){
   const figure=document.createElement('figure'),open=document.createElement('button')
   figure.className='kd-figure kd-web-picture'
   open.type='button'
   open.dataset.kn='source'
   open.dataset.value=ref.id+':'+ref.version+':'+mark.unit
   open.title='回到原文第 '+mark.unit+' 段'
   const caption=document.createElement('figcaption')
   caption.textContent='['+number+'] '+ref.title+' · '+mark.label+' · v'+ref.version+'　↗'
   open.textContent='正在读取本地配图…'
   figure.append(open,caption)
   const observer=new IntersectionObserver(async entries=>{
     if(!entries.some(e=>e.isIntersecting))return
     observer.disconnect()
     try{
       const data=await api('knowledgeArtwork',{scene:'review',id:ref.id,version:ref.version,
         index:mark.image.index,localOnly:true},x.zone)
       if(!figure.isConnected)return
       const img=new Image()
       img.alt=mark.image.alt||mark.label
       img.src=data.image
       await img.decode()
       open.replaceChildren(img)
     }catch{open.textContent='本地配图不可用，点此核对原文'}
   },{rootMargin:'700px'})
   observer.observe(figure)
   return figure
 }
 function outline(el){
   el.classList.add('kd-report')
   const parts=[...el.querySelectorAll(':scope > h2,:scope > h3,:scope > .kd-map')]
   if(parts.length<3)return
   const menu=document.createElement('details'),summary=document.createElement('summary')
   menu.className='kd-outline'
   summary.textContent='文章导航　'+parts.length+' 节'
   menu.append(summary)
   for(const part of parts){
     const jump=document.createElement('button')
     jump.type='button'
     jump.textContent=(part.querySelector('figcaption strong')||part).textContent
     jump.onclick=()=>{menu.open=false;part.scrollIntoView({block:'start'})}
     menu.append(jump)
   }
   el.before(menu)
 }
 function citations(el,refs,anchors={},x){
   if(!refs?.length)return
   outline(el)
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
     for(const m of node.data.matchAll(/\[(\d+)(?::([psftri][A-Za-z0-9.]{1,12}))?\]/g)){
       const ref=refs[Number(m[1])-1]
       if(!ref)continue
       const b=document.createElement('button')
       b.type='button';b.className='kd-ref';b.dataset.kn='source';b.dataset.value=ref.id+':'+ref.version
       const key=m[0].slice(1,-1),mark=anchors[key]
       if(mark)b.dataset.value+=':'+mark.unit
       if(Number.isFinite(mark?.seconds))b.dataset.kn='kvPlay'
       b.title=ref.title+' · v'+ref.version+(mark?' · '+mark.label+'\n'+(mark.excerpt||mark.figure?.caption||''):'')
       if((mark?.figure||mark?.image)&&x&&!displayed.has(key)){
         displayed.add(key)
         const block=node.parentElement.closest('.kd-map,p,blockquote,.kd-table,h2,h3,h4')||node.parentElement
         block.after(mark.image?webPicture(x,ref,mark,m[1]):illustration(x,ref,mark,m[1]))
       }
       b.setAttribute('aria-label','来源 '+m[1]+' · '+b.title)
       if(b.dataset.kn==='kvPlay'){
         const date=ref.title.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
         const prefix=refs.length>1?'#'+m[1]+(date?' '+date[1]+'/'+date[2]:'')+' · ':''
         b.textContent='▶ '+prefix+mark.label
         b.dataset.clip=m[1]
       }else b.textContent=mark?'['+m[1]+' · '+mark.label+']':m[0]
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
     '<small>独立上下文审读，仅供核查。请以原始材料为准。</small></details>').join('')
 }
 // Compare a single changed block, preserving repeated lines, indentation and blank lines.
 // Keep source text inert so even an AI-proposed Markdown image cannot load before consent.
 function notePreview(p,button){
   const lines=text=>text.split('\n')
   const before=lines(p.before||''),after=lines(p.body)
   let first=0,last=0
   while(first<before.length&&before[first]===after[first])first++
   while(last<Math.min(before.length,after.length)-first&&before.at(-1-last)===after.at(-1-last))last++
   const block=(rows,tag)=>rows.length>first+last?'<'+tag+'>'+html(rows.slice(first,rows.length-last).join('\n'))+'</'+tag+'>':''
   const diff=p.id?'<div class="kd-diff"><b>变更范围 · 从第 '+(first+1)+' 行起</b>'+
     block(before,'del')+block(after,'ins')+'</div>'+
     '<details><summary>修改前 · v'+p.version+'</summary><pre>'+html(p.before)+'</pre></details>':''
   return '<div class="kn-paper kd-note"><div class="kn-caption">待确认 · '+html(p.folder)+
     '<span class="kn-spacer"></span>'+button('dismiss','返回阅读','back')+'</div><h1>'+html(p.title)+'</h1>'+
     diff+'<b>保存后的 Markdown 全文</b><pre>'+html(p.body)+'</pre></div>'
 }
 function preview(p,button){
   const refs=p.sources||[]
   const old=p.before?.split('\n')||[],now=p.body?.split('\n')||[]
   const changed=(lines,other,tag)=>lines.filter(l=>l&&!other.has(l)).map(l=>'<'+tag+'>'+html(l)+'</'+tag+'>').join('')
   const diff=old.length?'<details class="kd-diff"><summary>与当前版本对照 · 按段落查看增删</summary>'+changed(old,new Set(now),'del')+changed(now,new Set(old),'ins')+'</details>':''
   return '<div class="kn-paper"><div class="kn-caption">'+(p.action==='audit'?'复核预览 · v'+p.version:'未保存草稿')+'　/　'+html(p.folder)+'<span class="kn-spacer"></span>'+button('dismiss','返回阅读','back')+'</div><h1>'+html(p.title)+'</h1>'+reviews(p,button)+diff+observations(p,button)+'<div class="kn-copy">'+markdown(p.body,p.title)+'</div>'+sources(refs,button)+'</div>'
 }
 const labels={trash:'发送回收站标题',useVersion:'切换当前版本',batch:'批量收录',createNote:'新建 Markdown 文档',appendNote:'追加正文',editNote:'改写正文',
   renameFolder:'重命名文件夹',moveFolder:'移动文件夹',delete:'从目录删除',restore:'恢复到原目录',audit:'保存复核记录',resumeResearch:'提供专题进度',recordResearch:'追加专题进展',planResearch:'保存研究计划',research:'创建研究专题',watch:'跟踪目录',unwatch:'停止跟踪',folder:'新建目录',collect:'收录这一篇',report:'保存研究报告',revise:'保存为新版本',move:'移动这篇材料',link:'添加目录引用'}
 function batchItems(items){
   return items.map(item=>{
     const prefix='<div class="kd-batch-row"><label><input type="checkbox" data-kd-pick="'+item.index+'" '+
       (item.error?'disabled':item.existing?'':'checked')+'><b>'+item.index+'. '+html(item.title)+'</b></label>'
     if(item.error)return prefix+'<small>无法选中 · '+html(item.error)+'</small></div>'
     const o=item.origin
     const info=[item.author,item.coverage,item.locator,item.length+' 字',o.pages?o.pages+' 页':'',
       o.sha?'提交 '+o.sha.slice(0,12)+' · '+o.files+' 个文件 · '+(o.bytes/1048576).toFixed(2)+' MiB · '+(o.license||'许可待核对'):'']
     const note=item.existing?'同源已在库《'+html(item.original)+'》'+
       (item.sameFolder?'。':'。勾选后会关联到本目录。')+'差异版本留待核对。':''
     return prefix+'<small>'+html(info.filter(Boolean).join(' · '))+'</small>'+
       (note?'<small class="kd-batch-note">'+note+'</small>':'')+
       '<details><summary>核对来源和'+(item.preview.length<item.length?'前 '+item.preview.length+' 字':'内容')+'</summary>'+
       '<a rel="noreferrer noopener" href="'+html(item.url)+'">'+html(item.url)+'</a>'+
       (o.sha?'<small>保存仓库 ZIP，不执行代码。子模块与 LFS 文件可能仅含引用。</small>':'')+
       '<pre>'+html(item.preview)+'</pre></details></div>'
   }).join('')
 }
 function picks(){
   return [...$('kdDecision').querySelectorAll('[data-kd-pick]:checked:not(:disabled)')].map(el=>Number(el.dataset.kdPick))
 }
 function updatePicks(){
   const n=picks().length,ok=$('kdDecision').querySelector('[data-kn=approve]'),text='确认收录 '+n+' 份'
   ok.disabled=!n
   ok.textContent=ok.title=text
   ok.setAttribute('aria-label',text)
 }
 function approval(p,button,codex){
   let detail=''
   if(p.action==='trash'){
     detail='<strong>仅把以下 '+p.titles.length+' 个标题和编号发给 Codex</strong><small>不含正文。恢复资料还需要再次确认。</small>'+
       p.titles.map(title=>'<div class="kd-change">'+html(title)+'</div>').join('')
   }else if(p.action==='useVersion'){
     detail='<strong>'+html(p.title)+' · v'+p.prior+' → v'+p.version+'</strong><small>'+html(p.date+' · '+p.coverage)+
       '</small><small>切换后，相关记忆和引用需要重新核对。影响所有位置　'+html(p.locations.join('、'))+'</small>'
   }else if(p.action==='renameFolder'||p.action==='moveFolder'){
     detail='<small>原位置　'+html(p.origin)+'</small><strong>包含 '+p.subfolders+' 个子目录、'+p.changes.length+
       ' 份资料、'+p.tracks+' 条跟踪规则</strong><small>包括空目录和当前筛选隐藏的资料。回收站中 '+p.removed+
       ' 条恢复路径也将更新。其他目录引用和原文版本保留。</small>'
   }else if(p.action==='batch'){
     detail='<small>共 '+p.items.length+' 份 · 默认选中新资料，未勾选的资料不会保存。</small>'+batchItems(p.items)
   }else if(p.changes){
     const remove=p.action==='delete'
     detail='<strong>共 '+p.changes.length+' 篇</strong>'+p.changes.map(c=>
       '<div class="kd-change"><b>'+html(c.title)+'</b><small>'+html(c.kind+' · v'+c.version+' · '+
       (!remove?'恢复到此目录':c.remaining.length?'仍保留在 '+c.remaining.join('、'):'移入回收站'))+'</small></div>').join('')+
       (remove?'<small>不影响子目录。进入回收站的资料会暂停相关记忆，恢复后需重新核对引用。</small>':'')
   }else if(p.action==='resumeResearch'||p.action==='recordResearch'){
     detail='<strong>'+html(p.title)+'</strong><small>'+(p.context?'只将以下进度提供给本轮会话，不含个人判断。':'追加到已完成工作，保留原有记录，不修改个人判断。')+'</small><pre>'+html(p.context||p.addition)+'</pre>'
   }else if(p.action==='planResearch'){
     const j=p.recipe
     detail='<strong>'+html(j.title)+'</strong><p>'+html(j.body)+'</p>'+
       j.steps.map((s,i)=>'<small>'+(i+1)+' · '+html(s.source)+' → '+html(s.folder)+'</small>').join('')+
       '<small>'+(j.report?'最后核订研究报告。':'')+'本次仅保存计划，调整并授权后才会执行。</small>'
   }else if(p.action==='research'){
     detail='<strong>'+html(p.title)+'</strong><p>'+html(p.question)+'</p><small>关联现有目录及其子目录。仅保存研究问题，不开启订阅或授权。</small>'
   }else if(p.settings){
     const s=p.settings
     detail='<strong>'+html(p.query||'停止收集该目录的新候选')+'</strong>'+
       (s.previous?'<small>原跟踪词　'+html(s.previous)+'</small>':'')+
       '<small>'+html(s.enabled?'每 '+s.hours+' 小时检查':'自动检查已暂停，可手动检查')+' · 保留现有订阅、排除词和已收录资料。</small>'+
       (p.action==='watch'?'<div class="kd-batch-row"><label><input type="checkbox" id="kdAutoFile"><b>允许将命中的公开订阅摘要或节选自动归档到此目录</b></label>'+
         '<small>不勾选则仅收候选'+(s.mode==='auto'?'，原自动归档会取消':'')+'。勾选后每次检查按任一关键词匹配，新增放入收件箱，同源内容变化留待核对。不会自动抓取全文或调用 AI。</small></div>'+
         '<details><summary>检查范围 · '+p.sources.length+' 个来源</summary>'+html(p.sources.join('、'))+'<small>排除词　'+html(p.exclude||'无')+'</small></details>':
         '<small>停止此规则，保留已有候选。</small>')
   }else if(p.data){
     const d=p.data
     if(d.origin?.archive){
       const o=d.origin
       detail='<strong>'+html(d.title)+'</strong><small>仓库 ZIP　·　'+o.files+' 个文件　·　'+(o.bytes/1048576).toFixed(2)+' MiB</small>'+
         '<small>提交 '+html(o.sha.slice(0,12))+'　·　'+html(o.license)+'</small>'+
         '<small>包括这次提交导出的代码、文档与资源。保留原始 ZIP，不执行代码。子模块与 LFS 文件可能仅含引用。</small>'+
         (p.rev?'<small>保留已有版本，内容有变化时作为待核版本保存。</small>':'')+
         '<details><summary>核对来源和首页</summary><a href="'+html(d.url+'/tree/'+o.sha)+'" rel="noreferrer noopener">'+html(d.url)+' ↗</a><pre>'+html(d.body)+'</pre></details>'
     }else detail=(d.origin?'<small>'+html(d.url)+' · '+d.body.length+' 字'+(d.origin.pages?' · 原件 '+(d.origin.bytes/1048576).toFixed(1)+' MB · '+d.origin.ocr.length+' 页 OCR · '+d.origin.empty.length+' 页无文字':'')+'</small>':'')+'<strong>'+html(d.title)+'</strong><small>'+html(d.author+' · '+d.locator+' · '+d.coverage)+'</small><details><summary>核对原文与出处</summary><pre>'+html(d.body)+'</pre><a href="'+html(d.url)+'" rel="noreferrer noopener">'+html(d.url)+' ↗</a></details>'+(p.rev?'<small>同源材料已在书架。沿用《'+html(p.original)+'》，有差异的内容作为待核版本。</small>':'')
   }else if(p.note){
     const count=text=>Array.from(text).length
     const summary=p.id?'v'+p.version+' · '+count(p.before)+' → '+count(p.body)+' 字 · 保留历史版本':
       '新建可编辑文档 · '+count(p.body)+' 字'
     const shared=p.locations?.length>1?'<small>同一篇文档将同步更新到 '+html(p.locations.join('、'))+'</small>':''
     detail='<strong>'+html(p.title)+'</strong><small>'+summary+'</small>'+shared+
       button('preview',p.id?'核对改动与全文':'核对全文','file')
   }else if(p.body){
     const originals=Object.values(p.anchors||{}).filter(a=>a.figure||a.image).length
     const maps=markdown(p.body,p.title).split('<figure class="kd-map ').length-1
     detail='<strong>'+html(p.title)+'</strong><small>'+p.body.length+' 字 · '+p.sources.length+' 份依据 · '+Object.keys(p.anchors||{}).length+' 处定位 · '+maps+' 张图解 · '+originals+' 张原图</small>'+button('preview','预览全文','file')
     if(p.audit)detail+='<strong>独立复核 · '+(p.audit.issues.length?p.audit.issues.length+' 项待核':'未列出疑点')+'</strong><small>'+
       (p.action==='audit'?'只附加本版复核记录，正文不变。':'保存时将附上复核意见。退回修订会将意见交还 DSH，当前草稿不落盘。')+'复核意见会回到主会话。</small>'
     else if(p.warning)detail+='<strong>尚未复核 · '+html(p.warning)+'</strong>'
     else if(p.checks?.length)detail+='<strong>本机复算发现 '+p.checks.length+' 处可疑等式</strong>'
   }else if(p.previous)detail='<strong>'+html(p.previous)+'</strong><small>原目录　'+html(p.origin)+'</small>'
   const path=html(p.folder)
   return '<div class="kd-head"><b>'+labels[p.action]+'</b>'+
     (path?'<span class="kd-target" title="'+path+'">'+Review.ico('folder')+'<span>'+path+'</span></span>':'')+
     '<small>等待确认</small></div><div class="kd-scroll"><p>'+html(p.plan)+'</p>'+
     (p.folder?.length>22?'<p>完整路径　'+path+'</p>':'')+detail+'</div>'+
     '<div class="kd-controls">'+button('reject','拒绝并停止', '',p.token)+
     (!codex&&['report','revise'].includes(p.action)&&!p.warning?(p.audit?button('returnDraft','退回修订','',p.token):button('reviewDraft','先独立复核','',p.token)):'')+button('approve',p.data?.origin?.archive?'确认保存仓库':'确认'+labels[p.action],'',p.token,p.action==='delete'?'kd-remove':'kn-primary')+'</div>'
 }
 function connect(x,{call,button,active,refresh}){
   $('nativeBox').insertAdjacentHTML('afterend','<div id="kdDecision" aria-live="polite" hidden></div>')
   function hide(){
     x.proposal=null
     $('kdDecision').onchange=null
     $('kdDecision').hidden=true;$('kdDecision').replaceChildren()
     $('kdPreview').hidden=true;$('kdPreview').replaceChildren();x.reading.sync()
     $('kdNotice').hidden=true
   }
   function channel(){
     const session=Board.knowledgeSession()
     return Board.knowledgeCodex()?{session,backend:'codex'}:{session}
   }
   const hasDraft=p=>(p.note||p.action==='useVersion')&&p.id&&KnowledgeEditor.hasDraft(x.zone,p.id)
   function show(p,session){
     x.proposal=p;x.proposalSession=session
     $('kdDecision').innerHTML=approval(p,button,Board.knowledgeCodex())
     $('kdDecision').hidden=false
     if(p.action==='batch'){
       $('kdDecision').onchange=updatePicks
       updatePicks()
     }
     if(p.action==='watch'){
       const ok=$('kdDecision').querySelector('[data-kn=approve]')
       const update=()=>{
         ok.textContent=ok.title=$('kdAutoFile').checked?'确认自动归档':'确认仅收候选'
         ok.setAttribute('aria-label',ok.title)
       }
       $('kdDecision').onchange=update
       update()
     }
     if(hasDraft(p))toast('《'+p.title+'》有本地草稿，请先处理草稿再修改。')
     else if(p.body&&(p.audit||p.checks?.length||!x.doc||x.doc?.id===p.id))x.preview()
   }
   x.preview=()=>{
     if(!x.proposal?.body)return
     const p=x.proposal
     $('kdPreview').innerHTML=p.note?notePreview(p,button):preview(p,button)
     if(!p.note)citations($('kdPreview').querySelector('.kn-copy'),p.sources,p.anchors,x)
     $('kdPreview').hidden=false;$('kdPreview').scrollTop=0;x.reading.sync()
   }
   x.decide=async(token,approve,extra={})=>{
     if(x.sending||x.proposal?.token!==token||x.proposalSession!==Board.knowledgeSession())return
     if(approve&&hasDraft(x.proposal)){
       $('kdPreview').hidden=true
       x.reading.sync()
       return toast('《'+x.proposal.title+'》有未保存的修改。请先处理本地草稿，保存后重新发起修改。')
     }
     if(approve&&x.proposal.action==='watch')extra={allowAuto:$('kdAutoFile')?.checked===true}
     if(approve&&x.proposal.action==='batch'){
       extra={selected:picks()}
       if(!extra.selected.length)return
     }
     x.sending=true
     try{
       const res=await call(x,'Decide',{token,...channel(),approve,...extra})
       if(!active())return
       hide()
       if(approve&&res.planId){
         x.received=token
         if(!$('pop').open)await x.plans.open(res.planId)
         else toast(res.status)
       }else if(approve&&res.tracking&&!res.organized){await refresh(res,true);toast(res.status)}
       else if(approve&&(res.id||res.changed||res.results?.some(r=>r.id)||res.status==='目录已创建')){
         x.received=token
         await refresh(res)
       }else toast(res.status)
     }finally{x.sending=false}
   }
   async function poll(){
     if(!active())return
     try{
       x.reading.sync()
       const target=channel(),session=target.session
       const state=await call(x,'Poll',{...target,folder:x.folder||''})
       if(!active()||x.sending||session!==Board.knowledgeSession())return
       const art=state.artwork,meter=$('knArtwork')
       if(meter&&art){
         const issue=art.missing+art.skipped
         const label=art.running?'正在保存配图 · '+art.saved+' / '+art.total:
           issue?'配图待补齐 · '+issue+' 项':'配图已保存 · '+art.saved+' 张'
         meter.hidden=!issue&&!art.total
         if(meter.textContent!==label)meter.textContent=label
         meter.title='本次检查的外部配图，仓库内已有文件不重复保存。'+(issue?'有 '+art.missing+' 张图片暂不可用，'+art.skipped+' 份资料未能核对。下次进入时自动重试。':'')
       }
       const p=state.pending,receipt=state.receipt
       const lookup=$('kdLookup')
       if(lookup){
         let label='',detail=''
         if(!p&&!state.mismatch){
           const {progress,recent}=state
           if(progress){
             const t=progress.seconds
             label=progress.label+(!progress.public&&t?' · '+Math.floor(t/60)+':'+String(t%60).padStart(2,'0'):'')
           }else if(recent?.length){
             label='已读 · '+(recent.length===1?positionLabel(recent[0]).split(' · ')[0]:recent.length+' 份')
             detail=recent.map(item=>item.title+' · v'+item.version+' · '+positionLabel(item)).join('\n')
           }
         }
         if(lookup.textContent!==label)lookup.textContent=label
         if(lookup.title!==(detail||label))lookup.title=detail||label
       }
       if(state.mismatch){
         hide();$('kdDecision').innerHTML='<p>当前不是绑定的知识会话。请保留草稿后，点右上角重新连接以返回。</p>'
         $('kdDecision').hidden=false;return
       }
       if(!p&&(!$('kdDecision').hidden||x.proposal))hide()
       if(p&&(p.token!==x.proposal?.token||session!==x.proposalSession)){hide();show(p,session)}
       $('kdNotice').hidden=!p||x.actions.chat()
       if(receipt&&x.received!==receipt.token){
         x.received=receipt.token
         if(!receipt.planId&&!receipt.context&&!receipt.research)await refresh(receipt,true)
       }
       x.pollError=false
     }catch(err){if(!x.pollError&&active())toast(err.message);x.pollError=true}
     finally{if(active())x.poll=setTimeout(poll,900)}
   }
   poll()
 }
 return {reviews,observations,connect,catalog,tree,expand,paths,contains,sources,markdown,citations,positionLabel,projectMarkup}
})()
