'use strict'
// A version is the unit of storage and consent. ZIP members are virtual, read-only children.
const KnowledgeRepo=(()=>{
 const isDoc=name=>/\.(?:md|markdown|mdown|mkd|mdx)$/i.test(name)
 const isCover=name=>/^readme(?:\.[^/]+)?$/i.test(name)
 const isArt=name=>/\.(?:png|jpe?g|gif|svg|webp|avif|bmp|ico)$/i.test(name)
 const order=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'})
 const basename=path=>path.slice(path.lastIndexOf('/')+1)
 const dirname=path=>path.slice(0,Math.max(0,path.lastIndexOf('/')))
 function index({paths,dirs=[]}){
   // Positive file ids match DSH, zero is the root and negative ids are local directories.
   const nodes=new Map(),byPath=new Map()
   let number=0
   function add(path,id,parent){
     const name=basename(path),node={id,path,name,parent}
     if(id<=0)node.children=[]
     if(parent)parent.children.push(node)
     byPath.set(path,node);nodes.set(id,node)
     return node
   }
   const root=add('',0,null)
   function directory(path){
     if(byPath.has(path))return byPath.get(path)
     return add(path,--number,directory(dirname(path)))
   }
   for(const path of dirs)directory(path)
   paths.forEach((path,i)=>add(path,i+1,directory(dirname(path))))
   const rank=n=>n.children?1:isCover(n.name)?0:isDoc(n.name)?2:3
   for(const n of nodes.values()){
     if(!n.children)continue
     n.children.sort((a,b)=>rank(a)-rank(b)||order.compare(a.name,b.name))
     n.cover=n.children.find(c=>!c.children&&/^readme\.md$/i.test(c.name))||
       n.children.find(c=>!c.children&&isCover(c.name))
   }
   return {nodes,byPath,root}
 }
 function resolve(idx,source,target,v){
   if(!target||/[\u0000-\u001f\\]/.test(target)||target.startsWith('//'))return null
   try{
     const cut=target.indexOf('#'),anchor=cut<0?'':decodeURIComponent(target.slice(cut+1))
     let s=target.split(/[?#]/)[0],external=''
     if(!s)return {node:source,anchor}
     if(/^[a-z][a-z0-9.+-]*:/i.test(s)){
       const u=new URL(target)
       if(u.protocol!=='https:'||u.username||u.password||u.port)return null
       external=u.href
       const base=new URL(v.url).pathname.replace(/\/$/,'')
       const p=u.pathname
       if(!p.toLowerCase().startsWith(base.toLowerCase()+'/'))return {external}
       let rest=p.slice(base.length+1)
       if(u.hostname==='github.com'&&/^(blob|raw|tree)\//.test(rest))rest=rest.slice(rest.indexOf('/')+1)
       else if(u.hostname!=='raw.githubusercontent.com')return {external}
       const [ref,...parts]=rest.split('/')
       if(!['HEAD','main','master',v.origin.sha,v.origin.ref].includes(ref))return {external}
       s='/'+parts.join('/')
     }
     const decoded=decodeURIComponent(s)
     if(/[\u0000-\u001f\\]/.test(decoded))return null
     const parts=decoded.startsWith('/')?[]:source.parent?.path.split('/').filter(Boolean)||[]
     for(const item of decoded.split('/')){
       if(!item||item==='.')continue
       if(item==='..'){if(!parts.length)return null;parts.pop()}
       else parts.push(item)
     }
     const path=parts.join('/')
     const node=idx.byPath.get(path)||idx.byPath.get(path+'.md')
     return node?{node,anchor}:external?{external}:null
   }catch{return null}
 }
 function branch(n){
   const chain=[]
   while(n){chain.unshift(n);n=n.parent}
   return chain
 }
 const label=n=>n.children?'folder':isArt(n.name)?'image':'file'
 const icon=n=>label(n)==='image'?'<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="16" height="16" rx="3"/><circle cx="7" cy="7" r="1.5"/><path d="m2 15 4-4 3 3 5-6 4 4"/></svg>':Review.ico(label(n),15)
 function entries(state,selected,key,folder){
   const {idx,open,limit,query}=state
   const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean)
   function line(n,depth){
     const expanded=open.has(n.id),picked=n.id===selected
     const suffix=words.length&&n.parent?.path?'<small>'+html(n.parent.path)+'</small>':''
     return '<button type="button" class="kr-item '+(picked?'chosen ':'')+(n.children?'kr-dir':isDoc(n.name)?'kr-doc':'')+
       '" data-kn="'+(n.children?'repoDir':'repoGo')+'" data-value="'+key+':'+n.id+'" data-folder="'+html(folder)+'" title="'+html(n.path)+
       '" style="--indent:'+Math.min(60,depth*12)+'px" '+(n.children?'aria-expanded="'+expanded+'"':'')+(picked?' aria-current="page"':'')+'>'+
       '<i>'+(n.children?expanded?'⌄':'›':'')+'</i>'+icon(n)+'<span>'+html(n.name)+suffix+'</span></button>'
   }
   let rows=[]
   if(words.length){
     for(const n of idx.nodes.values()){
       if(n.id>0&&words.every(q=>n.path.toLowerCase().includes(q)))rows.push(n)
     }
     rows=rows.map(n=>[n,0])
   }else{
     function walk(n,d){
       for(const c of n.children){
         rows.push([c,d])
         if(c.children&&open.has(c.id))walk(c,d+1)
       }
     }
     walk(idx.root,0)
   }
   const i=rows.findIndex(([n])=>n.id===selected)
   if(i>=limit)state.limit=100*Math.ceil((i+1)/100)
   return rows.slice(0,state.limit).map(([n,d])=>line(n,d)).join('')+
     (rows.length>state.limit?'<button data-kn="repoMore" data-value="'+key+'" data-folder="'+html(folder)+'">显示更多 · 余 '+(rows.length-state.limit)+' 项</button>':'')||
     '<small>没有匹配的文件</small>'
 }
 const slug=s=>s.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{S}_ -]/gu,'').replace(/ /g,'-')
 const allowed=new Set('p div span center br hr h1 h2 h3 h4 h5 h6 b i strong em s del ins u kbd mark sub sup small code pre ul ol li dl dt dd table caption thead tbody tfoot tr th td blockquote details summary a img picture figure figcaption input samp var abbr'.split(' '))
 function codeBlock(pre,language,text){
   const code=document.createElement('code')
   if(language&&text.length<150000&&!Object.hasOwn(Object.prototype,language)&&hljs.getLanguage(language)){
     code.innerHTML=hljs.highlight(text,{language,ignoreIllegals:true}).value
   }else code.textContent=text
   pre.replaceChildren(code)
   const box=document.createElement('div'),bar=document.createElement('div'),copy=document.createElement('button')
   box.className='kr-code';bar.textContent=language||'纯文本';copy.textContent='复制'
   copy.onclick=async()=>{
     try{await navigator.clipboard.writeText(text);copy.textContent='已复制';setTimeout(()=>copy.textContent='复制',1800)}
     catch{toast('复制失败，请选中文字后复制。')}
   }
   if(text.split('\n').some(line=>line.length>48)){
     const wrap=document.createElement('button')
     wrap.textContent='自动换行'
     wrap.setAttribute('aria-pressed','false')
     wrap.onclick=()=>{
       const on=pre.classList.toggle('kr-wrap')
       wrap.setAttribute('aria-pressed',String(on));wrap.textContent=on?'保留原行':'自动换行'
     }
     bar.append(wrap)
   }
   bar.append(copy);box.append(bar,pre)
   return box
 }
 // Parse into an inert template. Build fresh HTML nodes only, without copying arbitrary attributes,
 // event handlers, styles, form controls, application command attributes or network URLs.
 function markdown(body,raw,lookup,go){
   const inert=document.createElement('template'),images=[],anchors=new Map()
   inert.innerHTML=marked.parse(raw,{gfm:true,async:false})
   function visit(src,parent,depth){
     if(src.nodeType===3){parent.append(document.createTextNode(src.data));return}
     if(src.nodeType!==1||depth>90)return
     const tag=src.localName
     if(tag==='svg'&&src.namespaceURI==='http://www.w3.org/2000/svg'){
       const el=document.createElement('img')
       el.alt=src.getAttribute('aria-label')||'内嵌图示'
       const inline='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(src))
       images.push({el,target:{inline}})
       parent.append(el)
       return
     }
     if(src.namespaceURI!=='http://www.w3.org/1999/xhtml'||!allowed.has(tag))return
     const el=document.createElement(tag)
     if(tag==='input'){
       if(src.type!=='checkbox')return
       el.type='checkbox';el.disabled=true;el.checked=src.checked
     }
     if(tag==='img'||tag==='a'){
       let ref=src.getAttribute(tag==='img'?'src':'href')
       if(tag==='img'){
         const original=['data-original','data-lazy-src','data-src','data-original-src'].map(k=>src.getAttribute(k)).find(s=>s&&!s.startsWith('data:'))
         const set=src.getAttribute('data-srcset')||src.getAttribute('srcset')||''
         const candidates=set.split(',').map(s=>s.trim().split(/\s+/)).filter(p=>p.length===2&&/^[\d.]+[wx]$/.test(p[1]))
         ref=original||candidates.sort((a,b)=>parseFloat(b[1])-parseFloat(a[1]))[0]?.[0]||ref||set.split(',')[0].trim()
         if(ref?.startsWith('//'))ref='https:'+ref
       }
       const target=tag==='img'&&/^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml);base64,[a-z0-9+/=\s]+$/i.test(ref)?{inline:ref}:lookup(ref)
       if(tag==='img'){
         el.alt=src.getAttribute('alt')||'配图'
         if(target?.node?.id>0)el.dataset.file=target.node.id
         const reference=src.getAttribute('src')
         const at=reference?raw.indexOf(reference):-1
         if(at>=0&&raw.indexOf(reference,at+1)<0)el.dataset.part=Math.floor(Array.from(raw.slice(0,at)).length/12000)+1
         el.title='拖动框选局部，直接向 DSH 提问'
         el.decoding='async'
         const w=src.getAttribute('width')?.replace(/px$/i,''),h=src.getAttribute('height')?.replace(/px$/i,'')
         if(/^\d{1,4}%?$/.test(w||''))el.style.width=w.endsWith('%')?w:w+'px'
         if(/^\d{1,4}$/.test(h||''))el.style.maxHeight=h+'px'
         images.push({el,target})
       }else if(target?.node){
         el.href='#';el.title=target.node.path
         el.onclick=e=>{e.preventDefault();go(target.node,target.anchor)}
       }else if(target?.external){
         el.href=target.external;el.rel='noreferrer noopener';el.title=target.external
       }
     }
     if(tag==='pre'){
       const lang=src.querySelector('code')?.className.match(/\blanguage-([\w+#.-]{1,32})/)?.[1]||''
       parent.append(codeBlock(el,lang,src.textContent));return
     }
     if(tag==='td'||tag==='th'){
       el.colSpan=Math.min(100,src.colSpan||1);el.rowSpan=Math.min(200,src.rowSpan||1)
     }
     if(tag==='ol')el.start=src.start
     if(['left','right','center'].includes(src.getAttribute('align')))el.style.textAlign=src.getAttribute('align')
     if(tag==='details')el.open=src.open
     for(const node of src.childNodes)visit(node,el,depth+1)
     if(/^h[1-6]$/.test(tag)){
       const base=slug(el.textContent)
       let key=base,count=0
       while(anchors.has(key))key=base+'-'+(++count)
       anchors.set(key,el)
     }
     const name=src.id||(tag==='a'&&src.getAttribute('name'))
     if(name)anchors.set(name,el)
     if(tag==='table'){
       const wrapper=document.createElement('div')
       wrapper.className='kr-table';wrapper.append(el);parent.append(wrapper)
     }else parent.append(el)
   }
   for(const node of inert.content.childNodes)visit(node,body,0)
   return {images,anchors}
 }
 function loadArt(body,images,fetch){
   const local=new Map(),remote=new Map()
   function fail(img,reason){
     const label=document.createElement('span')
     label.className='kr-missing'
     label.textContent=(img.alt||'原图')+'（配图暂不可用）'
     label.title=reason||'没有可用的图片地址'
     img.replaceWith(label)
   }
   for(const {el,target} of images){
     const file=target?.node?.id,url=target?.external
     el.title='拖动框选局部，直接向 DSH 提问'
     el.onerror=()=>fail(el,'图片格式无法显示')
     if(target?.inline){el.src=target.inline;continue}
     if(!(file>0)&&!url){fail(el);continue}
     const group=url?remote:local,id=url||file
     if(!group.has(id))group.set(id,{params:target.params||{url},list:[]})
     group.get(id).list.push(el)
     el.classList.add('kr-loading')
     el.onload=()=>el.classList.remove('kr-loading')
   }
   async function embedded(){
     const ids=[...local.keys()]
     while(ids.length&&body.isConnected){
       const files=ids.splice(0,4)
       let result
       try{result=(await fetch('RepoImages',{files})).images}catch{}
       if(!body.isConnected)return
       for(const file of files)for(const img of local.get(file).list){
         if(result?.[file])img.src=result[file]
         else fail(img,'请检查原仓库中的文件大小和格式')
       }
     }
   }
   const tasks=[...remote.values()]
   async function next(){
     while(tasks.length&&body.isConnected){
       const {params,list}=tasks.shift()
       if(!list.some(img=>img.isConnected))continue
       try{
         const result=await fetch('RepoExternal',params)
         for(const img of list)if(img.isConnected){
           if(result.url)img.title+='\n已保存在本机 · '+new URL(result.url).hostname
           img.src=result.image
         }
       }catch(err){for(const img of list)fail(img,err.message)}
     }
   }
   return Promise.all([embedded(),next(),next(),next()])
 }
 function language(name){
   const ext=name.toLowerCase().split('.').pop()
   if(!/^[a-z0-9+#-]{1,24}$/.test(ext)||Object.hasOwn(Object.prototype,ext))return ''
   return ({py:'python',js:'javascript',ts:'typescript',sh:'bash',yml:'yaml',rs:'rust',m:'objectivec',h:'c',md:'markdown'})[ext]||ext
 }
 function create(x,{active,call,read,shelf,render,button,layout,remember}){
   const states=new Map(),cache=new Map()
   let selection={},currentFile=null
   const version=()=>x.doc?.versions[x.v-1]
   const selected=(id,n)=>x.doc?.id===id&&x.v===n
   const where=(id,n,folder)=>JSON.stringify([id,n,folder])
   function state(id,n,folder){
     const key=where(id,n,folder)
     if(!states.has(key))states.set(key,{expanded:false,open:new Set(),query:'',limit:100})
     return states.get(key)
   }
   function row(r,folder){
     const here=x.doc?.id===r.id&&(!folder||folder===x.folder)
     const n=here&&version()?.origin?.archive?x.v:r.repoVersion
     if(!n)return ''
     const key=r.id+':'+n,folderName=folder||KnowledgeDesk.paths(r)[0]
     const st=state(r.id,n,folderName),open=st.expanded&&!x.removal?.batch,chosen=here&&x.v===n
     const attrs=' data-value="'+key+'" data-folder="'+html(folderName)+'"'
     const pick=chosen?st.pick??selection.id:null
     const title=r.displayTitle||(chosen?version().title:r.title)
     const host=r.displayTitle||title.split('/').at(-1)||title
     let result='<div class="kr-root '+(chosen?'kr-current':'')+'"><button data-kn="repoToggle"'+attrs+
       ' aria-label="'+(open?'收起':'展开')+html(title)+'" aria-expanded="'+open+'">'+(open?'⌄':'›')+'</button>'+
       '<button data-kn="repoGo"'+attrs+' title="'+html(title)+' · v'+n+'" class="'+(chosen&&(!open||pick===0)?'chosen':'')+'">'+Review.ico('folder',16)+
       '<span>'+html(host)+'</span><small>'+(n!==r.version?'v'+n:'Git')+'</small></button></div>'
     if(!open)return result
     if(!st.idx)return result+'<small class="kr-note">'+(st.error?'目录读取失败，点击仓库重试':'读取目录…')+'</small>'
     const search=st.idx.nodes.size>8||st.query?'<label class="kr-search">'+Review.ico('search',13)+'<input data-kr-filter type="search" aria-label="查找仓库文件" placeholder="查找仓库文件" maxlength="160" value="'+html(st.query)+'"'+attrs+'></label>':''
     return result+'<div class="kr-tree">'+search+'<div class="kr-entries">'+entries(st,pick,key,folderName)+'</div></div>'
   }
   function filter(input){
     const {value:key,folder}=input.dataset,[id,n]=key.split(':')
     const st=state(id,+n,folder)
     if(!st.idx)return
     st.limit=100;st.query=input.value
     const pick=selected(id,+n)?st.pick??selection.id:null
     input.closest('.kr-tree').querySelector('.kr-entries').innerHTML=entries(st,pick,key,folder)
   }
   function listing(id,n){
     const key=id+':'+n
     if(!cache.has(key))cache.set(key,call(x,'RepoIndex',{id,version:n}).then(index).catch(err=>{
       cache.delete(key);throw err
     }))
     return cache.get(key)
   }
   function expose(st,node){
     st.expanded=true
     for(const n of branch(node))if(n.children)st.open.add(n.id)
   }
   async function action(a,k,folder){
     const [id,ver,num]=k.split(':'),n=Number(ver),node=Number(num||0)
     const st=state(id,n,folder)
     if(a==='repoToggle'){
       if(st.expanded){st.expanded=false;shelf(x);return}
       st.expanded=true;st.error=false;shelf(x)
       try{st.idx=await listing(id,n)}
       catch(e){st.error=true;toast(e.message)}
       if(active())shelf(x)
       return
     }
     if(a==='repoMore'){st.limit+=100;shelf(x);return}
     if(a==='repoDir'&&st.open.has(node)){st.open.delete(node);shelf(x);return}
     if(a==='repoDir'){
       st.open.add(node);shelf(x);return
     }
     if(selected(id,n)&&x.folder===folder){
       move(node);return
     }
     x.folder=folder
     return read(x,id,{repoVersion:n,repoNode:node})
   }
   function select(opts={}){
     selection={id:opts.repoNode||0,anchor:'',pos:opts.pos||0,unit:opts.unit,history:[]}
     currentFile=null
   }
   function move(id,anchor='',back=false){
     if(!active()||!version()?.origin?.archive)return
     const prev=selection,history=prev.history
     let top=0
     if(back){
       const last=history.pop()
       if(!last)return
       id=last.id;top=last.pos
     }else if(prev.id!==id||anchor){
       history.push({id:prev.id,pos:$('knPage').scrollTop})
       if(history.length>40)history.shift()
     }
     x.request++;x.drawer=false;$('kdPreview').hidden=true
     const st=state(x.doc.id,x.v,x.folder)
     if(st.idx)expose(st,st.idx.nodes.get(id)||st.idx.root)
     selection={id,anchor,pos:top,history}
     render(x,top)
   }
   function header(v){
     const o=v.origin
     return '<div class="kr-provenance">'+o.files+' 个文件　·　'+(o.bytes/1048576).toFixed(2)+' MiB　·　'+html(o.license)+'　'+
       '<a href="'+html(v.url+'/tree/'+o.sha)+'" rel="noreferrer">'+html(o.sha.slice(0,10))+' ↗</a>'+button('repoShow','在访达中显示 ZIP')+
       (x.v===x.doc.version&&!x.doc.trashed?button('repoAsk','请助手总结仓库','chat'):'')+
       (o.submodules?'<small>此仓库含子模块，快照未展开其内容。</small>':'')+'</div>'
   }
   function tools(){
     return '<div class="kr-tools">'+(selection.history.length?button('repoBack','上一处','back'):'')+
       '<span id="krPath"></span>'+(x.v===x.doc.version&&!x.doc.trashed?button('repoDiscuss','向助手提问','chat','','on'):'')+'</div>'
   }
   function directoryView(body,node,go){
     const title=document.createElement('h2')
     title.textContent=node.name||'仓库目录';body.append(title)
     if(!node.children.length)body.append('此目录在仓库快照中为空。')
     for(const c of node.children.slice(0,100)){
       const btn=document.createElement('button')
       btn.className='kr-row';btn.innerHTML=icon(c)+'<span>'+html(c.name)+'</span>'
       btn.onclick=()=>go(c);body.append(btn)
     }
     if(node.children.length>100)body.append('这里只列出前 100 项。左侧目录可查看或搜索全部文件。')
   }
   async function show(){
     const body=$('knBody'),crumb=$('krPath'),v=version(),o=v.origin
     const id=x.doc.id,n=x.v,folder=x.folder,st=state(id,n,folder),sel=selection
     const valid=()=>active()&&body===$('knBody')&&selection===sel&&selected(id,n)
     const ask=(op,params)=>call(x,op,{id,version:n,...params})
     const discuss=$('knPage').querySelector('[data-kn="repoDiscuss"]')
     if(discuss)discuss.hidden=true
     currentFile=null;x.reading.sync();st.expanded=true;st.error=false
     try{
       const idx=st.idx=await listing(id,n)
       if(!valid())return
       const node=idx.nodes.get(sel.id)||idx.root
       const doc=node.id===0&&o.path?idx.byPath.get(o.path)||node:node.cover||node
       expose(st,doc)
       st.pick=doc.id
       if(st.query&&!st.query.toLowerCase().trim().split(/\s+/).every(q=>doc.path.toLowerCase().includes(q)))st.query=''
       shelf(x)
       $('knItems').querySelector('.kr-current + .kr-tree .chosen,.kr-current .chosen')?.scrollIntoView({block:'nearest'})
       const go=(target,anchor='')=>{if(valid())move(target.id,anchor)}
       for(const b of branch(doc)){
         const link=document.createElement('button')
         link.textContent=b.name||x.doc.displayTitle||v.title.split('/').at(-1);link.title=b.path||v.title
         link.onclick=()=>go(b);crumb.append(link)
       }
       if(doc.children){
         body.replaceChildren();directoryView(body,doc,go)
       }else{
         const data=await ask('RepoChapter',{file:doc.id})
         if(!valid())return
         currentFile={...data,file:doc.id}
         x.reading.sync()
         if(discuss&&data.text)discuss.hidden=false
         body.replaceChildren()
         if(data.image){
           const img=document.createElement('img')
           img.alt=doc.name;img.dataset.file=doc.id;img.title='拖动框选局部，直接向 DSH 提问';img.src=data.image;body.append(img)
         }else if(!data.text){body.textContent='空文件'}
         else if(sel.unit){
           const unit=sel.unit,source=unit.startsWith('r')?data.text:v.body
           const parts=source.split('\n\n')
           let start,end
           if(unit.startsWith('r')){
             const offset=(Number(unit.split('.')[1])-1)*12000,chars=Array.from(source)
             start=chars.slice(0,offset).join('').length;end=start+chars.slice(offset,offset+12000).join('').length
           }else{
             const at=Number(unit)-1
             start=parts.slice(0,at).join('\n\n').length+(at?2:0);end=start+(parts[at]||'').length
           }
           const show=document.createElement('button'),pre=document.createElement('pre'),mark=document.createElement('mark')
           show.textContent='打开完整章节';show.onclick=()=>go(doc)
           mark.textContent=source.slice(start,end);pre.append(source.slice(0,start),mark,source.slice(end))
           body.append(show,pre)
           mark.scrollIntoView({block:'start'});return
         }else if(isDoc(doc.name)||/^readme$/i.test(doc.name)){
           const {images,anchors}=markdown(body,data.text,s=>resolve(idx,doc,s,v),go)
           const loaded=loadArt(body,images,(op,params)=>ask(op,{file:doc.id,...params}))
           if(images.length&&(sel.pos||sel.anchor)){
             const top=$('knPage').scrollTop
             await loaded
             if(!valid())return
             await Promise.allSettled(images.filter(i=>i.el.src).map(i=>i.el.decode()))
             if(!valid()||$('knPage').scrollTop!==top)return
           }
           if(sel.anchor){
             const target=anchors.get(sel.anchor)||anchors.get(slug(sel.anchor))
             if(target){target.scrollIntoView({block:'start'});return}
             toast('此版本没有找到对应的小节。')
           }
         }else body.append(codeBlock(document.createElement('pre'),language(doc.name),data.text))
       }
       $('knPage').scrollTop=sel.pos||0
       remember(x)
     }catch(err){
       if(!valid())return
       st.error=true;shelf(x)
       body.textContent=err.message
       if(currentFile?.text){
         const pre=document.createElement('pre')
         pre.textContent=currentFile.text;body.append(pre)
       }
     }
   }
   function discuss(){
     if(!currentFile?.text){toast('请先选择一篇文字章节或代码文件。');return}
     x.focus=false;x.actions.chat(true);layout(x)
     return Board.insertReview('请研读「'+x.folder+'」中的本地仓库 '+version().title+'（材料 '+x.doc.id+'，版本 v'+x.v+
       '）。请核对当前版本，若版本已变化先停下。用 fileText 阅读文件 '+currentFile.file+'，路径 '+JSON.stringify(currentFile.path)+'，按需续读，解释这一章并标注文件片段。只答疑，不执行代码或保存报告。')
   }
   return {row,filter,action,select,header,tools,show,discuss,back:()=>move(0,'',true),
     node:()=>selection.id,current:()=>currentFile,text:()=>currentFile?.text}
 }
 return {create,resolve,index,entries,markdown,loadArt}
})()
