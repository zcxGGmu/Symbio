'use strict'
// One reader, two sidebars and the existing native panel. Preferences never contain text.
const ReviewDesk=(()=>{
 const sizes={books:[16,27,19],files:[17,32,21],height:[39,72,60],font:[14,22,17]}
 const clamp=(key,n)=>{
   const [lo,hi,base]=sizes[key]
   return Number.isFinite(n)?Math.max(lo,Math.min(hi,Math.round(n))):base
 }
 const store=zone=>'symbio.review.desk.v2.'+zone
 const valid=id=>typeof id==='string'&&/^[a-f0-9]{16}$/.test(id)
 function settings(zone){
   let data
   try{data=JSON.parse(localStorage.getItem(store(zone)))}catch{}
   const p=data||{},recent=Array.isArray(p.recent)?p.recent.filter(valid).slice(0,40):[]
   const positions=Object.fromEntries(Object.entries(p.positions||{}).filter(([id,v])=>valid(id)&&Number.isFinite(v)&&v>=0).slice(-60))
   return {recent,positions,desk:p.desk===true,topic:p.topic,last:p.last,source:p.source===true,peer:p.peer,
     booksOpen:p.booksOpen!==false,filesOpen:p.filesOpen!==false,chat:p.chat!==false,
     compact:p.compact===true||p.compact===undefined&&document.documentElement?.dataset?.helix!==undefined,
     mode:['focus','pair'].includes(p.mode)?p.mode:'desk',tab:['recent','star'].includes(p.tab)?p.tab:'all',
     ...Object.fromEntries(Object.keys(sizes).map(k=>[k,clamp(k,p[k])]))}
 }
 function create(x,{topics,btn,tool,ico,label,swatch,toolbar,active}){
   const p=settings(x.zone)
   let files=[],error='',query='',filter='',drawer='',fileDoc=null,seq=0,request=0
   const open=new Set(),closed=new Set(),branches=new Set()
   let catalog=[],selected='',researchPath=''
   const here=()=>active()&&!!$('rvDesk')
   const current=()=>x.knowledge?fileDoc:x.doc
   const notes=()=>x.notes.filter(n=>!n.archived)
   const isArticle=f=>f.kind==='研究报告'||f.markdown
   const title=()=>x.knowledge?fileDoc?.displayTitle||fileDoc?.versions[fileDoc.version-1].title||selected||'知识收集':
     x.doc?label(x.doc):topics[x.topic]?.[0]||'专题总览'
   function save(){
     try{localStorage.setItem(store(x.zone),JSON.stringify(p))}catch{}
   }
   function remember(){
     if(!here())return
     const id=current()?.id
     if(id){
       p.last=id;p.recent=[id,...p.recent.filter(v=>v!==id)].slice(0,40)
     }else if(!x.knowledge)p.last=''
     p.desk=true;p.source=!!x.knowledge;p.topic=x.topic;save()
   }
   function landing(){p.desk=false;save()}
   function resume(){
     if(!p.desk)return
     if(p.source){x.knowledge=true;return}
     const doc=notes().find(n=>n.id===p.last)||(!p.topic&&notes()[0])
     x.doc=doc||null;x.topic=doc?.topic||(Object.hasOwn(topics,p.topic)?p.topic:'clarity')
     x.preview=true
   }
   function snapshot(){
     if(!here())return
     const field=$('rvBody')
     if(field&&field===x.editor){
       x.caret={doc:field.note,top:field.scrollTop,start:field.selectionStart,end:field.selectionEnd,direction:field.selectionDirection}
     }
     for(const el of document.querySelectorAll('#rvDesk [data-position]')){
       const id=el.dataset.position
       if(!valid(id)||!el.clientHeight)continue
       delete p.positions[id];p.positions[id]=el.scrollTop
     }
     p.positions=Object.fromEntries(Object.entries(p.positions).slice(-60))
     save()
   }
   function track(el,id){
     if(!el||!valid(id))return
     el.dataset.position=id
     el.scrollTop=p.positions[id]||0
     el.onscroll=()=>{if(el.isConnected&&el.clientHeight){p.positions[id]=el.scrollTop;save()}}
   }
   function detach(){
     snapshot();seq++;request++;drawer='';fileDoc=null;selected=''
     $('rvBottom')?.remove()
     document.body.classList.remove('rv-workspace')
   }
   function separator(k,name){
     return '<div class="rv-grip" tabindex="0" role="separator" aria-label="'+name+'" title="'+name+' · 方向键调整" aria-orientation="'+(k==='height'?'horizontal':'vertical')+'" data-size="'+k+'" aria-valuemin="'+sizes[k][0]+'" aria-valuemax="'+sizes[k][1]+'"></div>'
   }
   function resize(grip){
     const k=grip.dataset.size,h=k==='height',right=k==='files'
     const set=v=>{p[k]=clamp(k,v);dimensions()}
     grip.onkeydown=e=>{
       const delta=h?{ArrowUp:-2,ArrowDown:2}:{ArrowLeft:-1,ArrowRight:1}
       if(!delta[e.key])return
       e.preventDefault();set(p[k]+delta[e.key]*(right?-1:1));save()
     }
     grip.ondblclick=()=>{set(sizes[k][2]);save()}
     grip.onpointerdown=e=>{
       if(e.button!==0)return
       e.preventDefault()
       const box=$(h?'studio':'rvDesk').getBoundingClientRect()
       grip.setPointerCapture(e.pointerId)
       grip.onpointermove=ev=>set(100*(h?(ev.clientY-box.top)/box.height:(right?box.right-ev.clientX:ev.clientX-box.left)/box.width))
       grip.onlostpointercapture=()=>{grip.onpointermove=null;save()}
     }
   }
   function dimensions(){
     for(const k of Object.keys(sizes))$('studio').style.setProperty('--rv-'+k,p[k]+(k==='font'?'px':'%'))
     for(const el of document.querySelectorAll('.rv-grip'))el.setAttribute('aria-valuenow',p[el.dataset.size])
   }
   function preferences(){
     const labels={books:'书架宽度',files:'文件库宽度',height:'阅读区高度',font:'笔记字号'}
     modal('<div class="stack"><h2>阅读与布局</h2>'+Object.entries(labels).map(([k,name])=>
       '<label>'+name+'　<output id="rvVal-'+k+'"></output><input type="range" data-dimension="'+k+'" min="'+sizes[k][0]+'" max="'+sizes[k][1]+'"></label>').join('')+
       btn('reset','还原布局','refresh')+'</div>')
     for(const el of $('content').querySelectorAll('[data-dimension]')){
       const k=el.dataset.dimension
       el.value=p[k]
       el.oninput=()=>{p[k]=Number(el.value);$('rvVal-'+k).value=p[k]+(k==='font'?' px':'%');dimensions();save()}
       el.oninput()
     }
   }
   function reveal(path){
     const rail=$('rvRows')
     const el=path?[...rail.querySelectorAll('[data-rv=knowledgeFolder]')].find(b=>b.dataset.value===path):
       rail.querySelector('.rv-leaf.chosen')||rail.querySelector('.chosen')
     el?.scrollIntoView({block:researchPath?'center':'nearest'})
   }
   function context(){
     if(!here())return
     const toggle=$('kdCompact')
     $('rvBottom').classList.toggle('kd-compact',!!(x.knowledge&&toggle&&p.compact))
     if(x.knowledge&&toggle){
       toggle.textContent=p.compact?'展开 ↑':'收起 ↓'
       toggle.title=p.compact?'展开知识会话':'收起为输入栏'
       toggle.setAttribute('aria-label',toggle.title)
       toggle.setAttribute('aria-expanded',String(!p.compact))
     }
     const scope=$('rvFolderContext')
     if(scope){
       scope.hidden=!researchPath&&(!!fileDoc||!selected)
       scope.textContent=researchPath?'跟随执行':scope.hidden?'':'目录 · '+selected
       scope.title=researchPath||(!scope.hidden?selected+'（含子目录）':'')
     }
     for(const el of document.querySelectorAll('#rvContext,#rvClosed span.rv-context')){
       if(el.id==='rvContext'){
         el.hidden=!x.doc
         el.textContent='引用 · '+title()
         el.title='预览本篇或选段，确认后填入会话'
       }else{el.textContent=title();el.title=title()}
     }
   }
   function layout(){
     if(!here())return
     const el=$('rvDesk')
     el.dataset.mode=p.mode;el.dataset.drawer=drawer
     el.classList.toggle('no-books',!p.booksOpen)
     el.classList.toggle('no-files',!p.filesOpen)
     const visible=Review.chatOpen()
     $('rvClosed').hidden=visible
     $('rvBottom').querySelector('.rv-grip').hidden=!visible
     dimensions();context()
     compare();save()
   }
   const match=(q,...args)=>args.join(' ').toLowerCase().includes(q.trim().toLowerCase())
   const row=(a,id,name,symbol,extra='')=>btn(a,name,symbol,id,'rv-leaf '+(id===current()?.id?'chosen ':'')+extra)
   const folder=(a,id,name,count,expanded,symbol='folder')=>'<button data-rv="'+a+'" data-value="'+html(id)+'" aria-expanded="'+expanded+'" class="rv-folder">'+
     '<i>'+ico('next',13)+'</i>'+ico(symbol)+'<span>'+html(name)+'</span><small>'+count+'</small></button>'
   const branch=body=>'<div class="rv-twigs">'+body+'</div>'
   const none=msg=>'<div class="rv-noresult">'+msg+'</div>'
   const material=(f,chosen=f.id===fileDoc?.id)=>btn('material',f.title,f.repoVersion?'archive':isArticle(f)?'help':'file',
     f.id,'rv-leaf'+(chosen?' chosen':''))
   function knowledgeNode(path,name,count,expanded,expandable){
     const active=x.knowledge&&(researchPath||selected)===path
     const toggle=expandable?'<button data-rv="'+(path?'toggleFolder':'group')+'" data-value="'+html(path||'knowledge')+
       '" aria-expanded="'+expanded+'" aria-label="'+(expanded?'收起':'展开')+html(name)+'" class="rv-disclosure">'+ico('next',13)+'</button>':''
     return '<div class="rv-node">'+toggle+'<button data-rv="knowledgeFolder" data-value="'+html(path)+
       '" class="rv-folder'+(active?' chosen':'')+'" title="'+html(path||'进入知识收集')+'"'+(active?' aria-current="true"':'')+'>'+
       ico(path?'folder':'knowledge')+'<span>'+html(name)+'</span><small>'+count+'</small></button></div>'
   }
   function knowledgeRows(entries,prefix=''){
     let out=''
     for(const {name,path,count,children,file} of entries){
       if(file){
         // Keep each leaf under its actual path, including secondary links.
         // Search results are rendered once per document by shelf().
         if(!query)out+=material(file,file.id===fileDoc?.id&&prefix===selected)
         continue
       }
       if(query){
         if(match(query,path))out+=knowledgeNode(path,path,count,false,false)
         out+=knowledgeRows(children,path)
         continue
       }
       const expandable=children.length>0
       const expanded=branches.has(path)
       out+=knowledgeNode(path,name,count,expanded,expandable)
       if(expanded&&expandable)out+='<div class="rv-twigs" data-rv-folder="'+html(path)+'">'+knowledgeRows(children,path)+'</div>'
     }
     return out
   }
   function shelf(){
     if(!here())return
     $('rvFilters').innerHTML=[['all','专题'],['recent','最近'],['star','收藏']].map(([k,t])=>btn('shelfTab',t,'',k,k===p.tab?'selected':'')).join('')
     const leaf=n=>n.topic?row('open',n.id,label(n),n.star?'star':'file',n.star?'gold':''):material(n)
     let out=''
     if(query||p.tab!=='all'){
       const rows=[...notes(),...files]
       if(query)out=knowledgeRows(catalog)+rows.filter(n=>match(query,n.title,n.date,n.body,n.subject,n.also,n.tags,topics[n.topic]?.[0])).map(leaf).join('')||none('没有匹配的目录或笔记')
       else if(p.tab==='star')out=rows.filter(n=>n.star).map(leaf).join('')||none('还没有收藏')
       else out=p.recent.map(id=>rows.find(n=>n.id===id)).filter(Boolean).map(leaf).join('')||none('还没有阅读记录')
     }else{
       const expanded=open.has('knowledge')
       out='<div class="rv-knowledge" '+swatch('knowledge')+'>'+knowledgeNode('','知识收集',files.length,expanded,true)+
         (expanded?branch(knowledgeRows(catalog)||btn('knowledgeFolder','进入知识收集','plus')):'')+'</div>'
       for(const [k,t] of Object.entries(topics)){
         const list=notes().filter(n=>n.topic===k)
         const actions=k==='news'?btn('daily','分析日报','sun')+btn('feed','最新动态','rss'):''
         out+='<div '+swatch(k)+'>'+folder('group',k,t[0],list.length,open.has(k),k)+
           (open.has(k)?branch(actions+list.map(leaf).join('')+(!list.length?btn('begin','在此记录','plus',k):'')):'')+'</div>'
       }
     }
     $('rvRows').innerHTML=out
     context()
   }
   function showFolder(path){
     p.tab='all';query='';$('rvFind').value=''
     open.add('knowledge')
     if(path)KnowledgeDesk.expand({tree:branches},path)
   }
   // Following a plan changes the visible rails, never the reader or the AI grant.
   function researchView(path,paths=[]){
     if(!here()||!x.knowledge)return
     const change=researchPath!==path
     researchPath=path
     if(path){
       open.add('knowledge')
       for(const name of [path,...paths])KnowledgeDesk.expand({tree:branches},name)
     }
     if(change||paths.length){
       shelf();library();reveal(path||selected)
     }
   }
   function filed(path){
     if(!here()||!x.knowledge)return
     showFolder(path)
     if(selected===path){filter='';$('rvFileFind').value=''}
     shelf();library();reveal(path);save()
   }
   const reference=n=>n?.evidence||n?.research
   const due=n=>n.reviewAt&&n.reviewAt<=Review.stamp()
   function showNote(n){
     p.tab='all';query='';filter=''
     open.add(n.topic)
     if(reference(n))p.peer=reference(n).id
   }
   function library(){
     if(!here())return
     const target=researchPath||selected
     const list=files.filter(f=>KnowledgeDesk.contains(f,target)&&match(filter,f.title,f.author,f.tags,f.subject,f.also,f.question,f.kind))
     const item=f=>material(f)
     const scope=$('rvFileScope')
     scope.hidden=!target
     if(target){
       scope.innerHTML=btn('allFiles','全部文件','back')+'<span title="'+html(target)+'">'+html(target.split(' / ').pop())+'</span><small>'+list.length+'</small>'
     }
     if(error){$('rvFileRows').innerHTML=none(html(error)+btn('reloadFiles','重试','refresh'));return}
     if(target){
       const related=fileDoc&&!researchPath?notes().filter(n=>reference(n)?.id===fileDoc.id&&match(filter,label(n))):[]
       $('rvFileRows').innerHTML=(list.map(item).join('')||none(filter?'没有匹配的资料':'这个目录还没有资料。可以在下方会话中说明想收集什么。'))+
         (related.length?'<div class="rv-related">关联笔记</div>'+related.map(n=>row('open',n.id,label(n),'write')).join(''):'')
       return
     }
     const groups=new Map()
     for(const r of list){
       if(!groups.has(r.subject))groups.set(r.subject,[])
       groups.get(r.subject).push(r)
     }
     const linked=reference(x.doc)?.id
     const group=(k,name,rows,render=item)=>!rows.length?'':folder('fileGroup',k,name,rows.length,!closed.has(k))+
       (closed.has(k)?'':branch(rows.map(render).join('')))
     let out=group('linked','关联原文',list.filter(f=>f.id===linked))
     const related=notes().filter(n=>fileDoc&&reference(n)?.id===fileDoc.id&&match(filter,label(n)))
     const noteRow=n=>row('open',n.id,label(n),'write')
     out+=group('notes','关联笔记',related,noteRow)
     out+=group('due','到期回看',[...notes().filter(n=>due(n)&&match(filter,label(n))),...list.filter(due)],n=>n.topic?noteRow(n):item(n))
     for(const [name,rows] of groups)out+=group('dir:'+name,name,rows)
     $('rvFileRows').innerHTML=out||none(filter?'没有匹配的资料':'收录的原文和研究报告会保存在这里。')
   }
   function evidenceStatus(live){
     const ref=x.doc?.evidence
     if(ref&&$('rvEvidence')){
       $('rvEvidence').hidden=!!live&&live.version===ref.version&&(live.epoch||1)===ref.epoch&&x.doc.evidenceCurrent!==false
     }
   }
   function receive(rows,folders=[],order){
     seq++;files=rows.filter(available);error=''
     catalog=KnowledgeDesk.catalog(folders,files,order)
     if(x.doc?.evidence)evidenceStatus(files.find(f=>f.id===x.doc.evidence.id))
     shelf();library();compare();reveal(researchPath)
   }
   async function refresh(){
     const token=++seq
     try{
       const result=await api('knowledgeList',{scene:'review',q:''},x.zone)
       if(token!==seq||!here())return
       receive(result.rows,result.folders,new Map(Object.entries(result.order||{})))
       if(result.bad)toast(result.bad+' 份资料暂时无法读取。')
     }catch(e){if(here()&&seq===token){error=e.message;library()}}
   }
   function follow(doc,path){
     if(!here()||!x.knowledge)return
     const changed=path!==selected||doc?.id!==fileDoc?.id
     if(changed){
       drawer=''
       if(path!==selected){filter='';$('rvFileFind').value=''}
       if(path)showFolder(path)
     }
     selected=path;fileDoc=doc
     remember();shelf();library();layout()
     if(changed){
       reveal(selected)
       if(doc)$('rvFileRows').querySelector('.chosen')?.scrollIntoView({block:'nearest'})
       else $('rvFileRows').scrollTop=0
     }
   }
   function readPaper(el,n){
     el.innerHTML='<article class="rv-paper" '+swatch(n.topic)+'><header class="rv-hero"><small>'+html(topics[n.topic][0]+'　 / 　'+n.date+'　 · 　'+n.body.length+' 字')+'</small><h1>'+html(label(n))+'</h1>'+ReviewArt.art(n.topic)+'</header><div class="rv-prose"></div></article>'
     const ref=n.evidence
     if(ref){
       const primary=el.id==='rvMain'
       el.querySelector('.rv-hero').insertAdjacentHTML('afterend','<section class="rv-source">'+
         '<strong>'+html(ref.title)+'</strong><small>v'+ref.version+' · 第 '+ref.line+' 行 · '+html(ref.coverage)+'</small>'+
         (primary?'<span id="rvEvidence" class="rv-error" hidden>依据已变化或暂不可用，请重新核对。</span>':'')+
         '<blockquote>'+html(ref.quote)+'</blockquote>'+(primary?btn('basis','核对出处','back')+btn('verify','并排对照','compare'):'')+'</section>')
     }
     if(n.reviewAt)el.querySelector('.rv-hero small').append('　·　'+(due(n)?'已到回看日':'回看')+' '+n.reviewAt)
     if(due(n)&&el.id==='rvMain')el.querySelector('.rv-hero').insertAdjacentHTML('beforeend',btn('result','记录结果','write',n.id,'rv-on'))
     if(n.body.trim())KnowledgeEditor.preview(el.querySelector('.rv-prose'),n.body)
     track(el,n.id)
   }
   function readSource(el,doc,ref,cited=!!ref){
     const version=cited?ref.version:doc.version,v=doc.versions[version-1]
     const match=cited&&Knowledge.passage(doc,ref)
     if(cited&&!match){el.textContent='此版本未找到原选段，请回看笔记中的快照。';return}
     el.onscroll=null
     delete el.dataset.position
     const caption=[doc.kind,(cited?'引用版 v':'当前版 v')+version,v.coverage]
     if(cited)caption.push('第 '+ref.line+' 行')
     el.innerHTML='<article class="rv-paper"><small>'+html(caption.join(' · '))+'</small>'+
       '<h1>'+html(cited?v.title:doc.displayTitle||v.title)+'</h1><div class="rv-prose"></div></article>'
     const prose=el.querySelector('.rv-prose')
     if(ref&&ref.version!==doc.version){
       const toggle=document.createElement('button')
       toggle.textContent=cited?'查看当前版 v'+doc.version:'返回引用版 v'+ref.version
       toggle.onclick=()=>readSource(el,doc,ref,!cited)
       prose.before(toggle)
     }
     if(cited){
       const mark=document.createElement('mark')
       mark.textContent=ref.quote
       prose.style.whiteSpace='pre-wrap'
       prose.append(match.before,mark,match.after)
       el.scrollTop=0
       const offset=mark.getBoundingClientRect().top-el.getBoundingClientRect().top
       if(offset>el.clientHeight*.7)el.scrollTop=offset-el.clientHeight*.3
     }else{
       if(v.origin){prose.style.whiteSpace='pre-wrap';prose.textContent=v.body}
       else KnowledgeEditor.preview(prose,v.body)
       track(el,doc.id)
     }
   }
   // The second pane is read-only. Only the primary document can supply AI context.
   function compare(){
     const panel=$('rvPeer')
     panel.hidden=p.mode!=='pair'
     if(panel.hidden)return
     const candidates=[...notes(),...files].filter(n=>n.id!==current()?.id)
     const item=candidates.find(n=>n.id===p.peer)||candidates.find(n=>n.id===reference(x.doc)?.id)||candidates[0]
     if(!item){delete panel.dataset.key;panel.innerHTML=none('选择或收录另一份材料后即可对照。');return}
     const id=item.id
     const key=[current()?.id||'',id,item.rev,candidates.length].join(':')
     if(panel.dataset.key===key)return
     panel.dataset.key=key
     panel.innerHTML='<div class="rv-pagebar"><small>对照</small><select aria-label="对照文档" id="rvPeerSelect">'+
       candidates.map(n=>'<option value="'+n.id+'" '+(n.id===id?'selected':'')+'>'+html(n.topic?label(n):n.title)+'</option>').join('')+
       '</select>'+tool('solo','单独阅读','focus',id)+'</div><div class="rv-document" id="rvPeerText" tabindex="0"></div>'
     $('rvPeerSelect').onchange=e=>{snapshot();p.peer=e.target.value;compare();save()}
     const el=$('rvPeerText')
     if(item.topic)return readPaper(el,item)
     const ticket=++request,ref=x.doc?.evidence?.id===id?x.doc.evidence:null
     el.textContent='正在读取本地快照…'
     api('knowledgeRead',{scene:'review',id},x.zone).then(doc=>{
       if(!el.isConnected||ticket!==request)return
       if(!available(doc))throw Error('材料已撤回或删除。')
       if(ref)evidenceStatus(doc)
       readSource(el,doc,ref)
     }).catch(e=>{
       if(!el.isConnected||ticket!==request)return
       if(ref)evidenceStatus(null)
       el.textContent=e.message
     })
   }
   function mount(content){
     researchPath=''
     document.body.classList.add('rv-workspace')
     open.add(x.knowledge?'knowledge':x.topic)
     $('notebook').innerHTML='<div id="rvDesk">'+
       '<aside id="rvBooks" aria-label="笔记书架"><div class="rv-railhead">'+ico('help')+'笔记书架'+tool('books','收起书架','hide')+'</div>'+
       '<div class="rv-search">'+ico('search')+'<input type="search" id="rvFind" aria-label="搜索笔记" placeholder="搜索目录、笔记和资料" value="'+html(query)+'"></div>'+
       '<div id="rvFilters"></div><div class="rv-tree" id="rvRows"></div></aside>'+separator('books','调整书架宽度')+
       '<section id="rvCenter" aria-label="阅读与编辑">'+content+'</section><section class="rv-page" id="rvPeer" aria-label="对照阅读" hidden></section>'+
       separator('files','调整文件库宽度')+'<aside id="rvFiles" aria-label="文件库">'+
       '<div class="rv-railhead">'+ico('folder')+'文件库'+tool('collect','收集资料','plus')+tool('files','收起文件库','hide')+'</div>'+
       '<div class="rv-search">'+ico('search')+'<input type="search" id="rvFileFind" aria-label="搜索文件" placeholder="文件、作者、标签" value="'+html(filter)+'"></div>'+
       '<div id="rvFileScope" hidden></div><div class="rv-tree" id="rvFileRows"></div>'+btn('directory','知识目录与订阅','rss','','rv-plain')+'</aside></div>'
     $('notebook').insertAdjacentHTML('afterend','<div id="rvBottom">'+separator('height','调整阅读区高度')+
       '<button data-rv="chat" id="rvClosed">'+ico('chat')+(x.knowledge?'知识收集':'自我复盘')+'<span class="rv-context"></span><b>展开会话 ↑</b></button></div>')
     $('rvFind').oninput=e=>{query=e.target.value;shelf()}
     $('rvFileFind').oninput=e=>{filter=e.target.value;library()}
     document.querySelectorAll('.rv-grip').forEach(resize)
     x.editor=$('rvBody')
     if(x.editor)x.editor.note=x.doc
     if(x.doc&&x.preview)readPaper($('rvMain'),x.doc)
     else if($('rvBody')&&x.caret?.doc===x.doc){
       const c=x.caret
       $('rvBody').setSelectionRange(c.start,c.end,c.direction);$('rvBody').scrollTop=c.top
     }
     remember();shelf();library();layout()
     reveal()
     if(!x.knowledge)refresh()
   }
   function action(a,k){
     switch(a){
       case 'verify':
         if(!files.some(r=>r.id===x.doc.evidence.id))throw Error('原文暂不可用，可查看笔记中的摘录。')
         delete $('rvPeer').dataset.key
         p.peer=x.doc.evidence.id;action('mode','pair');break
       case 'group':if(open.has(k))open.delete(k);else open.add(k);shelf();break
       case 'toggleFolder':if(branches.has(k))branches.delete(k);else branches.add(k);shelf();break
       case 'fileGroup':if(closed.has(k))closed.delete(k);else closed.add(k);library();break
       case 'shelfTab':p.tab=k;query='';$('rvFind').value='';shelf();save();break
       case 'reloadFiles':refresh();break
       case 'books':case 'files':
         if(p.mode!=='desk'||$('rvDesk').clientWidth<(a==='files'?920:710))drawer=drawer===a?'':a
         else{drawer='';p[a+'Open']=!p[a+'Open']}
         layout();break
       case 'preferences':preferences();break
       case 'reset':
         for(const key of Object.keys(sizes))p[key]=sizes[key][2]
         p.booksOpen=p.filesOpen=true;p.compact=false;p.mode='desk';drawer=''
         $('pop').close();layout();toolbar();break
       case 'mode':p.mode=k;drawer='';layout();toolbar();break
       default:return false
     }
     return true
   }
   function escape(){
     if(drawer){drawer='';layout()}
     else if(p.mode!=='desk')action('mode','desk')
   }
   return {p,landing,showNote,researchView,filed,refresh,mount,resume,snapshot,detach,remember,action,escape,shelf,layout,follow,receive,context}
 }
 const available=r=>!r.trashed&&!['已忽略','已撤回'].includes(r.state)
 return {create,available}
})()
