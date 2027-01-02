'use strict'
// File objects and unpinned results belong to one open tool center.
const FireflyTools=(()=>{
 const tabs={research:'资料研究',files:'本机文件',system:'系统应用',records:'摘录与记录'}
 const system=['finder','browser','calendar','reminder']
 const types='.txt,.md,.docx,.pdf,.csv,.tsv,.xlsx'
 const btn=(action,label,i='',cls='')=>`<button type="button" data-fx="${action}" data-i="${i}" class="${cls}">${html(label)}</button>`
 const primary=(action,label,i)=>btn(action,label,i,'ft-primary')
 const hint=t=>'<small>'+html(t)+'</small>'
 const line=(...items)=>'<div class="ft-tools">'+items.join('')+'</div>'
 const ptr=({id,rev})=>({id,rev})
 const kind=x=>x.kind==='file'?'文件':'网页'
 function extract(x){
   return `<b>${html(x.title)}</b>${hint(kind(x)+'　·　'+x.checked)}<pre>${html(x.text)}</pre>${hint(x.locator)}`
 }
 function checks(spec){
   if(!spec.extracts?.length)return ''
   return '<h3>本次允许引用的工具摘录</h3>'+line(...spec.extracts.map(x=>`<label class="ft-choice">
     <input type="checkbox" name="fxRef" checked value="${html(x.id)}" data-rev="${html(x.rev)}">${html(x.title||'摘录 '+x.id)}</label>`))
 }
 function read(){
   return [...$('ftDesk').querySelectorAll('input[name=fxRef]:checked')].map(x=>({id:x.value,rev:Number(x.dataset.rev)}))
 }
 async function upload(file,ticket,zone){
   const response=await fetch('/tool-file',{method:'POST',headers:{
     'X-Local':document.querySelector('meta[name=local-key]').content,'X-Tool-Practice':String(zone),
     'X-Tool-Ticket':ticket,'X-Tool-Confirm':'yes'},body:file})
   const data=await response.json()
   if(!response.ok)throw Error(data.error||'本机读取未完成。')
   return data
 }
 async function identify(file,query){
   if(!file.size||file.size>8388608)throw Error('请选择非空且不超过 8 MiB 的文件。')
   const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
   const digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
   return {name:file.name,size:file.size,digest,query}
 }
 function mount(root,{zone,active,call,attach,mark,start}){
   let catalog,tab=start==='finder'?'system':'research',preview,running=false,busy=false,closed=false
   let files=[],results=[],handle='',chosen=new Set()
   const get=id=>root.querySelector('#fx'+id)
   const alive=()=>!closed&&root.isConnected&&active()
   const cancel=ticket=>api('toolCancel',{ticket},zone)
   function release(){
     closed=true
     if(preview&&(!running||!system.includes(preview.tool)))cancel(preview.ticket).catch(()=>{})
     files=[];results=[];preview=null
   }
   function show(content){
     if(!alive())return
     const el=get('Result')
     el.hidden=!content;el.innerHTML=content
     if(content)el.scrollIntoView({block:'nearest'})
   }
   function error(e){show('<div class="ft-error">'+html(e.message||'操作没有完成，请查看执行记录。')+'</div>')}
   function research(){
     return `<section class="fx-block">
       <h3>查找公开资料</h3>
       <div class="fx-row"><input id="fxQuery" maxlength="80" aria-label="公开检索词" placeholder="输入可公开的关键词">
       <select id="fxRange" aria-label="检索时段"><option value="all">不限时间</option><option value="week">近七天</option><option value="today">今天</option></select>
       ${primary('search','预览搜索')}</div>
       ${hint('确认后向 Exa 发送检索词。可从结果中逐篇选择原文。')}
       <div id="fxHits"></div>
       <div class="fx-row"><input id="fxLink" type="url" aria-label="公开网页地址" placeholder="也可粘贴公开网页的 HTTPS 地址">
       ${btn('page','摘录网页')}</div></section>
       <section class="fx-block"><h3>对照本机资料</h3>
       <div class="fx-row"><input id="fxLocal" maxlength="80" aria-label="本机检索词" placeholder="输入至少两个字的本机关键词">
       ${btn('library','预览本机检索')}</div>
       ${line(...['知识资料','读书想法'].map((s,i)=>`<label class="ft-choice"><input type="checkbox" name="fxKind" value="${i?'reading':'knowledge'}" checked>${s}</label>`))}
       ${hint('本机检索词只在当前资料区使用。要将结果写入报告，请在协作计划中勾选对应范围。')}</section>`
   }
   function filePanel(){
     return `<section class="fx-block"><h3>选择本次可用的文件</h3>
     ${hint('支持 TXT、Markdown、PDF、DOCX、CSV、TSV 和 XLSX，单个文件不超过 8 MiB。')}
     <input id="fxFiles" type="file" multiple accept="${types}" hidden>
     <input id="fxFolder" type="file" multiple webkitdirectory hidden>
     ${line(primary('files','选择文件'),btn('folder','选择文件夹'),btn('clear','清除选择'))}
     ${hint('选择后按相对路径整理。点击某一项时在本机计算文件指纹，确认后读取该文件。离开工具中心会清除选择。')}
     </section><section class="fx-block"><h3>筛选与定位</h3>
     <div class="fx-row"><input id="fxFilter" aria-label="筛选文件" placeholder="按文件名或目录筛选">
     <input id="fxLocate" maxlength="80" aria-label="内容定位" placeholder="文内定位词（可选）"></div>
     <div id="fxMatches"></div></section>`
   }
   const path=f=>f.webkitRelativePath||f.name
   function matches(){
     const q=get('Filter').value.trim().toLowerCase()
     const rows=files.map((f,i)=>({f,i})).filter(({f})=>path(f).toLowerCase().includes(q))
     get('Matches').innerHTML=hint('支持的文件共 '+files.length+' 项，符合筛选 '+rows.length+' 项。'+(rows.length>80?'仅显示前 80 项，请细化筛选。':''))+
       rows.slice(0,80).map(({f,i})=>`<div class="fx-item"><span>${html(path(f))}${hint(Math.ceil(f.size/1024)+' KiB')}</span>${btn('file','预览读取',i)}</div>`).join('')
   }
   function systems(){
     const tomorrow=new Date()
     tomorrow.setDate(tomorrow.getDate()+1)
     const pad=n=>String(n).padStart(2,'0')
     const date=[tomorrow.getFullYear(),pad(tomorrow.getMonth()+1),pad(tomorrow.getDate())].join('-')
     return `<section class="fx-block"><h3>安排下一步</h3>
       ${hint(catalog.simulated?'这里只演练系统操作，不会写入日历或提醒事项。':'只新建一项，需在 macOS 中再次确认。修改或删除请前往对应应用。')}
       <div class="fx-row"><input id="fxTitle" maxlength="120" aria-label="事项标题" placeholder="日程或提醒标题"></div>
       <div class="fx-row"><label>本机时间<input id="fxWhen" type="datetime-local" value="${date}T09:00"></label>
       <label>日程时长（分钟）<input id="fxMinutes" type="number" min="1" max="1440" value="30"></label></div>
       ${line(primary('calendar','预览日程'),btn('reminder','预览提醒事项'))}</section>
       <section class="fx-block"><h3>打开位置</h3>
       <div class="fx-row"><input id="fxUrl" aria-label="浏览器地址" placeholder="公开 HTTPS 地址">${btn('browser','用默认浏览器打开')}</div>
       ${line(btn('finder','在访达中查看导出目录'),hint('适用于已验收并导出的协作成果。'))}</section>`
   }
   function records(){
     return `<section class="fx-block"><h3>可引用摘录　·　${catalog.sources.length}</h3>
       ${hint('选择 1 至 6 份快照加入协作。撤回后停用后续引用，历史版本和已导出的文件仍保留。')}
       ${catalog.sources.map((x,i)=>`<div class="fx-item"><label><input type="checkbox" name="fxPick" value="${i}" ${chosen.has(x.id)?'checked':''}>
         <span>${html(x.title)}${hint(kind(x)+' · '+x.checked+' · '+x.id.slice(0,6))}</span></label>
         ${btn('inspect','查看',i)}${btn('withdraw','撤回',i,'ft-danger')}</div>`).join('')}
       ${catalog.sources.length?line(primary('team','加入新协作'),btn('route','规划长期项目')):hint('在网页或文件中读取原文后，选择保存摘录。')}
       </section><section class="fx-block"><h3>执行记录</h3>
       ${hint('显示最近 80 次执行。普通回执只记工具、时间与状态。'+(catalog.unreadable?catalog.unreadable+' 条记录无法读取。':''))}
       ${catalog.receipts.map(r=>`<div class="fx-item"><span>${html(r.label)}${hint(r.kind+' · '+r.at.replace('T',' '))}</span><b>${html(r.status)}</b></div>`).join('')||hint('还没有执行记录。')}</section>`
   }
   function draw(){
     root.innerHTML=`<header>${mark}<small>流萤　/　${zone?'练习区':'本机工作台'}</small>
       <h2>工具中心</h2><p>先核对范围，每次确认只执行一项。</p></header>
       <nav aria-label="工具类别">${Object.entries(tabs).map(([k,label])=>`<button type="button" data-fx="tab" data-i="${k}" aria-pressed="${tab===k}">${label}${k==='records'?'　'+catalog.sources.length:''}</button>`).join('')}</nav>
       <div id="fxPanel">${({research,files:filePanel,system:systems,records})[tab]()}</div>
       <section id="fxResult" class="ft-note" aria-live="polite" hidden></section>`
     if(tab==='files')matches()
     root.closest('.ft-body').scrollTop=0
   }
   async function reload(){
     catalog=await call('toolCatalog')
     if(!alive())return
     chosen=new Set(catalog.sources.filter(x=>chosen.has(x.id)).map(x=>x.id))
     draw()
   }
   function freeze(on){
     get('Panel').inert=on
     root.querySelector('nav').inert=on
   }
   async function prepare(tool,args,file){
     const p=await call('toolPreview',{tool,args})
     if(!alive())return cancel(p.ticket)
     preview={...p,tool,file}
     freeze(true)
     show(`<div class="ft-line"><b>${html(p.label)}</b><strong>${html(p.kind)}</strong></div>
       ${hint(p.detail)}<pre>${html(p.summary)}</pre>
       ${line(btn('cancel','取消'),primary('run',system.includes(tool)&&catalog.simulated?'确认演练':'确认本次操作'),hint('预览有效期 '+p.ttl+' 秒'))}`)
     get('Result').querySelector('button').focus({preventScroll:true})
   }
   async function execute(){
     const p=preview
     running=true
     const canStop=['page','file','library','search'].includes(p.tool)
     show(canStop?line(hint('正在读取…'),btn('stop','取消读取')):hint('正在等待执行回执。关闭窗口不会撤销已确认的操作。'))
     let result
     try{
       result=p.file?await upload(p.file,p.ticket,zone):await call('toolRun',{ticket:p.ticket,confirmed:true})
     }finally{
       running=false;preview=null
       if(alive())freeze(false)
     }
     if(!alive())return
     if(result.extract){
       handle=result.handle
       show(extract(result.extract)+line(primary('pin','保存摘录'),hint('临时摘录保留 15 分钟，保存后可用于协作。')))
     }else if(p.tool==='search'){
       results=result.rows
       get('Hits').innerHTML=hint(result.source+'　·　'+result.checked)+results.map((r,i)=>`<div class="fx-item">
         <span>${html(r.title)}${hint(r.url)}${hint(r.date||'原文日期待核对')}</span>
         ${btn('read','摘录',i)}${btn('open','浏览器',i)}</div>`).join('')
       show('')
       get('Hits').scrollIntoView({block:'nearest'})
     }else if(p.tool==='library'){
       show(result.rows.map(r=>`<b>${html(r.marker+' '+r.title)}</b>${hint(r.label+' · v'+r.ref.rev)}<pre>${html(r.detail)}</pre>`).join('')||hint('当前范围未找到匹配记录。'))
     }else if(p.tool==='pin'){
       handle=''
       chosen.add(result.source.id)
       catalog.sources.push(result.source)
       root.querySelector('nav [data-i=records]').textContent=tabs.records+'　'+catalog.sources.length
       show('摘录已保存在当前资料区。'+line(primary('tab','查看摘录与记录','records')))
     }else if(p.tool==='withdraw'){
       await reload()
       show('已撤回本份摘录的后续引用。')
     }else show(html(result.message))
   }
   async function action(key,i){
     if(key==='cancel'){
       const p=preview
       preview=null;freeze(false);show('')
       await cancel(p.ticket)
       return
     }
     if(key==='run')return execute()
     if(preview)return
     if(key==='tab'){tab=i;return reload()}
     if(key==='search')return prepare('search',{query:get('Query').value,range:get('Range').value})
     if(key==='library')return prepare(key,{query:get('Local').value,
       kinds:[...root.querySelectorAll('[name=fxKind]:checked')].map(c=>c.value)})
     if(key==='page'||key==='browser')return prepare(key,{url:get(key==='page'?'Link':'Url').value.trim()})
     if(key==='read'||key==='open')return prepare(key==='read'?'page':'browser',{url:results[i].url})
     if(key==='pin')return prepare('pin',{handle})
     if(key==='files'||key==='folder')return get(key==='files'?'Files':'Folder').click()
     if(key==='clear'){files=[];matches();show('');return}
     if(key==='file'){
       const f=files[i],args=await identify(f,get('Locate').value)
       if(alive())return prepare('file',args,f)
       return
     }
     if(key==='finder')return prepare(key,{})
     if(key==='calendar'||key==='reminder'){
       const args={title:get('Title').value,when:get('When').value}
       if(key==='calendar')args.minutes=Number(get('Minutes').value)
       return prepare(key,args)
     }
     if(key==='inspect')return show(extract(await call('toolSource',{ref:ptr(catalog.sources[i])})))
     if(key==='withdraw')return prepare(key,ptr(catalog.sources[i]))
     if(key==='team'||key==='route'){
       const extracts=catalog.sources.filter(x=>chosen.has(x.id))
       if(!extracts.length||extracts.length>6)throw Error('请勾选 1 至 6 份摘录。')
       attach(extracts,key==='route')
     }
   }
   root.oninput=e=>{if(e.target===get('Filter'))matches()}
   root.onchange=e=>{
     const el=e.target
     if(el.name==='fxPick'){
       const id=catalog.sources[el.value].id
       if(el.checked)chosen.add(id)
       else chosen.delete(id)
     }else if(el.type==='file'&&el.files.length){
       files=Array.from(el.files).filter(f=>types.split(',').some(ext=>f.name.toLowerCase().endsWith(ext)))
       files.sort((a,b)=>path(a).localeCompare(path(b),'zh-CN',{numeric:true}))
       el.value='';get('Filter').value='';matches();show('')
     }
   }
   root.onclick=async e=>{
     const b=e.target.closest('[data-fx]')
     if(!b||!alive())return
     const {fx,i}=b.dataset
     if(fx==='stop'&&running){
       b.disabled=true
       try{await cancel(preview.ticket)}catch(err){error(err)}
       return
     }
     if(busy)return
     busy=true
     try{await action(fx,i)}catch(err){error(err)}
     finally{busy=false}
   }
   busy=true
   reload().then(()=>{if(start==='finder'&&alive())return prepare('finder',{})}).catch(e=>{
     if(alive()&&!get('Result'))root.textContent=e.message
     else error(e)
   }).finally(()=>{busy=false})
   return release
 }
 return {mount,extract,checks,read}
})()
