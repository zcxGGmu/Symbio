'use strict'
const Knowledge=(()=>{
 const kinds=['论文','文章','项目','日报与新闻','实测','个人笔记','研究报告','视频']
 const states=['收件箱','研读中','待验证','稍后','已归档','已忽略','已撤回']
 const ranges=['仅标题','摘要','节选','本人提供全文','实测记录','日报转述','综合分析']
 const subjects=['AI 前沿','模型','产品','本地部署','商业与政策','硬件与算力',
 ...['总纲','记忆架构','记忆检索','更新与遗忘','记忆安全','治理与共享','记忆评测','生物与神经','记忆产品与工程'].map(s=>'记忆 / '+s),
 ...['总纲','基础与边界','检索方法','RAG 与上下文','检索工具与工程','检索评测','应用与前沿'].map(s=>'检索 / '+s),
 'Agent','评测','工程与工具','个人成长']
 const button=(act,text,symbol='',value='',cl='')=>`<button type="button" data-kn="${act}" data-value="${html(value)}" class="${cl}" title="${html(text)}" aria-label="${html(text)}">${symbol?Review.ico(symbol,16):''}${cl.includes('only')?'':'<span>'+html(text)+'</span>'}</button>`
 const call=(x,op,data={})=>api('knowledge'+op,{scene:'review',...data},x.zone)
 const today=()=>Review.stamp()
 const snap=x=>x.doc.versions[x.v-1]
 const key=x=>'symbio.research.v1.'+x.zone
 let current
 // A lost local script during startup should not force a reload of unsaved work.
 // Only retry the packaged files requested by the current action. Never replay an API call.
 const components=new Map([
   ['/knowledge_semantic.js',()=>typeof KnowledgeSemantic!=='undefined'],
   ['/knowledge_bridge.js',()=>typeof KnowledgeBridge!=='undefined'],
   ['/knowledge_decisions.js',()=>typeof KnowledgeDecisions!=='undefined'],
   ['/knowledge_reflection.js',()=>typeof KnowledgeReflection!=='undefined']
 ])
 const loading=new Map()
 function ensure(src){
   const ready=components.get(src)
   if(ready())return
   if(!loading.has(src))loading.set(src,new Promise((resolve,reject)=>{
     const script=document.createElement('script')
     script.src=src
     script.onload=script.onerror=()=>{
       script.remove()
       if(ready())resolve()
       else reject(Error('本机知识组件加载中断，请再点一次。'))
     }
     document.head.append(script)
   }).finally(()=>loading.delete(src)))
   return loading.get(src)
 }
 async function recover(x,...files){
   const panel=$('pop').open&&$('content').firstElementChild,request=x.request
   await Promise.all(files.map(ensure))
   return current===x&&request===x.request&&panel===($('pop').open&&$('content').firstElementChild)
 }
 function remember(x){
   if(current!==x)return
   const page=$('knPage')
   if(!page)return
   if(x.doc)x.pos=page.scrollTop
   try{localStorage.setItem(key(x),JSON.stringify({size:x.size,width:x.width,
     last:x.doc?.id||'',pos:x.pos,repoNode:x.doc&&snap(x)?.origin?.archive?x.repo.node():0,version:x.v,folder:x.folder,tree:[...x.tree]}))}catch{}
 }
 function close(){
   if(!current)return
   remember(current)
   current.plans?.close()
   current.tasks?.close()
   current.reading.close()
   current.removal.close()
   clearTimeout(current.poll);$('kdDecision')?.remove()
   clearTimeout(current.timer);clearTimeout(current.debounce)
   current=null
   document.body.classList.remove('kn-focus','kn-mode')
   desktopState()
 }
 function fireflyEnabled(){
   return typeof KnowledgeFirefly!=='undefined'&&document.documentElement.hasAttribute('data-helix')
 }
 function connectHub(x){
   return KnowledgeFirefly.connect(x,{button,call,live:()=>current===x,read,render,list,clear,visible,nextPage,update,action})
 }
 globalThis.addEventListener?.('symbio-interface',()=>{
   const x=current,bar=x&&$('kn')?.querySelector('.kn-bar')
   if(!bar||!!x.hub===fireflyEnabled())return
   if(!x.hub){
     x.hub=connectHub(x)
     bar.insertAdjacentHTML('afterbegin',button('fhHome','知识中枢','knowledge'))
     x.hub.toolbar()
   }else{
     x.hub=null
     bar.querySelector('[data-kn=fhHome]').remove()
     delete bar.dataset.section
     const daily=bar.querySelector('[data-kn=kbHome]')
     daily.classList.add('on')
     daily.removeAttribute('aria-pressed')
   }
   if(!x.doc){
     if(!x.brief?.ready())page(x)
     return
   }
   // Keep the active editor, selection and unsaved text intact.
   const tools=$('knPage').querySelectorAll('.kn-facts,.kn-tools,.fh-study')
   if(!tools.length)return
   tools[0].insertAdjacentHTML('beforebegin',readingTools(x,x.doc,snap(x),x.v===x.doc.version))
   for(const el of tools)el.remove()
 })
 function open(zone,actions){
   if(current?.zone===zone&&$('kn'))return
   close()
   const x=current={actions,zone,order:new Map(),orderEpoch:0,folders:[],folder:'',destination:'',rows:[],q:'',filter:'全部',kind:'全部类型',tree:new Set(),tab:'主题',
     size:17,width:217,pos:0,focus:false,side:true,drawer:false,seq:0,request:0}
   let saved={}
   try{saved=JSON.parse(localStorage.getItem(key(x)))||{}}catch{}
   x.size=saved.size||17;x.width=saved.width||217
   x.tree=new Set(Array.isArray(saved.tree)?saved.tree:[])
   x.hidden=!!actions.host
   document.body.classList.add('kn-mode')
   const host=actions.host||$('notebook')
   if(fireflyEnabled())x.hub=connectHub(x)
   host.innerHTML=`<div id="kn"><div class="kn-bar">
   ${x.hub?button('fhHome','知识中枢','knowledge'):''}${button('kbHome','今日收集','rss','',x.hub?'':'on')}${button('shelf','知识目录','hide')}<b id="kdCurrent">知识书架</b><div class="kn-spacer"></div>
   ${button('theme','全局外观设置','sun','','only')}${button('font','字号','','','kn-font')}
   ${button('focus','专注')}${button('side','资料属性','board')}${button('feeds','订阅','rss')}
   ${button('kvOpen','视频 / 博客')}${button('add','收集','plus','','kn-primary')}</div>
   <div class="kn-grid"><aside id="knShelf"><div class="kn-search">${Review.ico('search',16)}<input id="knQuery" type="search" placeholder="搜索标题、原文、标签" aria-label="搜索资料"></div>
   <div id="knTabs"></div><div class="kd-folders" id="knGroupHead"><b>知识目录</b>${button('batchStart','批量')}${button('trash','回收站')}${button('folder','新建目录','plus','','only')}</div><div id="knBatch" hidden></div><div id="knItems"></div><div id="knArtwork" hidden></div><div id="knStatus"></div>
   <div class="kn-grip" title="拖动调整书架宽度"></div></aside>
   <div id="knPage" tabindex="0"></div><div id="kpLive" hidden></div><div id="kdPreview" hidden></div><aside id="knSources"></aside></div>
   <div id="knShelfMenu" role="menu" aria-label="目录操作" hidden></div>
   <button id="kdNotice" data-kn="resume" hidden>知识会话正在等待确认 · 打开会话</button>
   </div>`
   x.media=typeof KnowledgeMedia==='undefined'?null:KnowledgeMedia.connect(x,{call,button,live:()=>current===x,list,read,reset:clear})
   x.topics=typeof KnowledgeTopics==='undefined'?null:KnowledgeTopics.connect(x,{call,button,live:()=>current===x,list,read,reset:clear})
   x.brief=typeof KnowledgeBrief==='undefined'?null:KnowledgeBrief.connect(x,{call,button,live:()=>current===x,reset:clear,render,list,read,status,compare:()=>action(x,'changes')})
   $('knPage').onscroll=()=>remember(x)
   $('knQuery').oninput=e=>{
     x.plans?.unfollow()
     if(e.isComposing)return
     x.removal.end();x.removal.header()
     clearTimeout(x.debounce);x.seq++
     $('kdPreview').hidden=true;x.request++;x.briefHome=false;x.q=$('knQuery').value;x.folder='';x.doc=null;x.filter='全部';x.tab='全部';x.limit=40
     x.reading.sync()
     x.debounce=setTimeout(()=>list(x).catch(e=>toast(e.message)),180)
   }
   $('knQuery').oncompositionend=$('knQuery').oninput
   const grip=document.querySelector('.kn-grip')
   grip.onpointerdown=e=>{
     grip.setPointerCapture(e.pointerId)
     grip.onpointermove=ev=>{x.width=Math.min(360,Math.max(210,ev.clientX-$('kn').getBoundingClientRect().left));layout(x)}
     grip.onlostpointercapture=()=>{grip.onpointermove=null;remember(x)}
   }
   x.side=false
   x.removal=KnowledgeRemoval.connect(x,{active:()=>x===current,call,shelf,refresh:res=>refresh(x,res),create:(parent,article)=>createIn(x,parent,article)})
   x.repo=KnowledgeRepo.create(x,{active:()=>x===current,call,read,shelf,render,layout,remember,button})
   $('knItems').oninput=e=>{
     if(e.target.hasAttribute('data-kr-filter'))x.repo.filter(e.target)
   }
   x.sharing=()=>KnowledgeSharing.open(x,call)
   x.rules=folder=>KnowledgeRules.open(x,call,folder,()=>refreshRules(x))
   x.semantic=async(...args)=>{
     if(await recover(x,'/knowledge_semantic.js','/knowledge_bridge.js'))return KnowledgeSemantic.open(x,call,...args)
   }
   const decisions=()=>KnowledgeDecisions.connect(x,{call,live:()=>current===x,
     reflection:()=>ensure('/knowledge_reflection.js')})
   x.decisions=typeof KnowledgeDecisions!=='undefined'?decisions():{
     badge(){if($('kjBadge'))$('kjBadge').textContent='决策复盘 · 重试'},
     async open(focus){
       if(!await recover(x,'/knowledge_decisions.js'))return
       x.decisions=decisions()
       return x.decisions.open(focus)
     }
   }
   if(typeof KnowledgeRadar!=='undefined')x.radar=KnowledgeRadar.connect(x,{call,live:()=>current===x,refresh:()=>refreshFeed(x)})
   if(typeof KnowledgeResearch!=='undefined')x.research=KnowledgeResearch.connect(x,{call,live:()=>current===x,refresh:()=>refreshFeed(x)})
   x.tasks=typeof KnowledgeTasks==='undefined'?null:KnowledgeTasks.connect(x,{call,active:()=>current===x,
     refresh:res=>refresh(x,res,true),locate:(id,path)=>locateResult(x,true,id,path)})
   if(typeof KnowledgePlans!=='undefined')x.plans=KnowledgePlans.connect(x,{call,active:()=>current===x,
     refresh:(folder,paths=[])=>{
       for(const path of paths)KnowledgeDesk.expand(x,path)
       return refresh(x,{folder},true)
     },locate:(id,path)=>locateResult(x,true,id,path)})
   x.targetInfo=(reading,codex)=>{
     x.tasks?.badge()
     x.plans?.badge()
     const button=$('kdTarget'),access=$('kdAccess')
     if(!button||!access)return
     const folder=x.plans?.following()||x.doc&&!reading?'':x.folder
     const label=codex?(reading?'当前材料':folder?'当前目录':'本轮新增'):'本区知识库'
     access.textContent='可读 · '+label
     access.title=(codex?'Codex 仅按需读取本轮授权的资料和本轮新收录的资料':'DSH 可按需读取当前资料区的知识库')+'。点手掌预览本轮输入。'
     const research=typeof AiPanel!=='undefined'&&AiPanel.research?.()
     const dest=x.destination||(research?research.path||'关联目录已移除':folder)
     button.textContent=(x.destination?'已固定 · ':research?'关联保存 · ':'保存到 · ')+(dest||'由助手提议')+' ▾'
     button.title='更改默认保存位置 · '+(dest||'由助手提议')+'。不改变当前阅读范围。'
   }
   x.reading=KnowledgeReading.connect(x,{call,active:()=>x===current,layout})
   KnowledgeDesk.connect(x,{call,button,active:()=>x===current,remember,
     refresh:(res,background)=>refresh(x,res,background)})
   layout(x)
   load(x,saved)
 }
 function load(x,saved){
   x.ready=init(x,saved).catch(e=>{
     if(current===x)$('knPage').innerHTML='<div class="kn-empty">'+html(e.message)+button('reload','重新读取')+'</div>'
   })
   return x.ready
 }
 const hasFolder=(x,path)=>x.folders.some(f=>KnowledgeDesk.contains({subject:f.path},path))||
   x.rows.some(r=>KnowledgeDesk.contains(r,path))
 async function init(x,saved){
   const entered=await call(x,'Enter')
   if(x!==current)return
   x.plans?.restore()
   x.status=entered
   await list(x)
   if(current!==x)return
   if(x.actions.start){
     const start=x.actions.start
     x.actions.start=''
     await navigate(x,start)
     if(current===x)await status(x)
     return
   }
   if(saved.folder&&!x.folder&&hasFolder(x,saved.folder))x.folder=saved.folder
   if(x.actions.source){
     const {source,anchor}=x.actions
     x.actions.source='';x.filter='全部'
     if(!x.rows.some(r=>r.id===source))throw Error('材料已删除，请回到笔记查看保留的摘录。')
     await read(x,source,{repoVersion:anchor?.version})
     if(current===x&&anchor&&x.doc?.id===source)locateExcerpt(x,anchor)
     if(current===x)await status(x)
     return
   }
   const recent=x.rows.find(r=>r.id===saved.last&&!['已忽略','已撤回'].includes(r.state))
   if(!x.hub&&x.brief&&x.status.config?.focus&&!saved.last&&!x.folder){
     await x.brief.home()
   }else if(recent){
     x.filter='全部'
     await read(x,recent.id,saved)
   }else render(x)
   await status(x)
 }
 // External navigation can arrive while the previous reading is being restored.
 async function start(kind){
   const x=current
   if(!x)return
   await x.ready
   if(current===x)return navigate(x,kind)
 }
 async function navigate(x,target){
   x.plans?.unfollow()
   if(target==='directory')return action(x,'shelf')
   if(target==='collect')return startCollection(x)
   const {id,folder}=target
   if(!x.hub&&x.brief&&!id&&!folder&&!target.shelf)return x.brief.home()
   x.briefHome=false
   const request=++x.request,filtered=!!x.q
   resetFilters(x)
   x.focus=false;x.drawer=false
   x.actions.chat(true)
   // A topic or impact dialog can see newer materials than the reader's cached shelf.
   if(filtered||(id?!x.rows.some(row=>row.id===id):folder&&!hasFolder(x,folder)))await list(x)
   if(current!==x||request!==x.request)return
   if(id){
     // Leave the existing document and its narrow scope in place until the
     // new read succeeds. Never briefly grant the whole parent directory.
     if(!x.rows.some(r=>r.id===id&&!['已撤回','已忽略'].includes(r.state)))
       throw Error('材料已删除或不可用，请刷新文件库。')
     await read(x,id,{folder})
     return
   }
   if(folder&&!hasFolder(x,folder))throw Error('目录已变化，请重新选择。')
   x.folder=folder;x.doc=null;x.returnTo=null;$('kdPreview').hidden=true
   if(folder)KnowledgeDesk.expand(x,folder)
   render(x)
   x.actions.filed?.(folder)
 }
 async function chooseTarget(x){
   const all=await call(x,'List',{q:''})
   if(current!==x)return
   const paths=new Set()
   for(const path of [...all.folders.map(f=>f.path),...all.rows.flatMap(KnowledgeDesk.paths)])
     KnowledgeDesk.expand({tree:paths},path)
   const choices=[...paths].sort((a,b)=>a.localeCompare(b,'zh'))
   modal('<div class="stack"><h2>保存位置</h2>'+
     '<label>后续收集和新建文档的默认位置<select id="kdSaveTo"><option value="">使用会话关联目录 · 未关联时跟随阅读</option>'+
     choices.map(path=>'<option value="'+html(path)+'"'+(x.destination===path?' selected':'')+'>'+html(path)+'</option>').join('')+
     '</select></label><small>选择目录后，切换阅读材料仍会保留此位置。离开知识收集或切换话题后解除临时固定。已发出的任务不受影响。</small>'+
     '<small>指定保存位置不会授予读取权限。消息中明确指定的目录优先，写入前请核对完整路径。</small></div>',
     '确定',()=>{
       if(current!==x)throw Error('请回到原知识会话。')
       x.destination=val('kdSaveTo')
       x.reading.sync()
     })
 }
 function startCollection(x){
   const backend=Board.knowledgeCodex()?'Codex':'DSH'
   modal('<div class="stack"><h2>收集资料</h2>'+
     '<div class="rv-actions">'+button('kvOpen','视频 / 博客写长文','write')+button('add','手动收录','write')+button('candidates','订阅候选','rss')+button('feeds','订阅设置','tune')+button('folder','新建目录','folder')+'</div>'+
     select('rvProvider','研究后端',['DSH','Codex'],backend)+
     field('rvResearch','或请助手查找公开资料','',4,'描述想解决的问题、资料范围和希望收录的数量。','text',3000)+
     '<label>知识目录<select id="rvFolder"><option value="">由助手提议目录</option>'+
     [...new Set([x.folder,...x.folders.map(f=>f.path),...x.rows.flatMap(KnowledgeDesk.paths)])].filter(Boolean).map(folder=>
       '<option value="'+html(folder)+'">'+html(folder)+(folder===x.folder?'　· 当前目录':'')+'</option>').join('')+
     '</select></label><small>回到目录，停止跟随当前文件。问题会追加到所选会话的草稿，发送后才开始研究。同一目录的多份资料可勾选后一次确认。新目录和报告单独确认。</small></div>',
     '填入 '+backend,async()=>{
       if(current!==x)throw Error('资料区已变化，请重新打开。')
       const text=val('rvResearch').trim(),folder=val('rvFolder')
       if(!text)throw Error('请描述要查找的资料，或选择上方的收录方式。')
       x.focus=false;x.actions.chat(true);layout(x)
       const provider=$('rvProvider')
       if(!await Board.chooseKnowledge(provider.value))throw Error('尚未切换会话，研究问题已保留。')
       if(!provider.isConnected||!$('pop').open||current!==x)return
       await Board.insertReview([text,folder?'收录至「'+folder+'」。':'优先按上面的要求确定目录，未指定时请先提议一个合适的知识目录。',
         '请先说明范围和计划，逐篇核对公开原始来源，同目录多份资料请批量提交，等待我勾选确认后再收录。'].join('\n'))
       // Detach the previous reading only after a successful handoff to the draft.
       const filtered=!!x.q
       clearTimeout(x.debounce)
       clear(x);x.request++;x.returnTo=null;x.drawer=false;$('kdPreview').hidden=true
       x.destination=''
       x.folder=folder
       if(folder)KnowledgeDesk.expand(x,folder)
       render(x)
       if(filtered)list(x).catch(e=>{if(current===x)toast(e.message)})
     })
   $('rvProvider').onchange=()=>$('ok').textContent='填入 '+val('rvProvider')
   $('rvResearch').focus()
 }
 // Offsets are Python code points, including any emoji before the cited passage.
 function passage(doc,ref,radius=Infinity){
   const v=doc.versions[ref.version-1]
   if(doc.id!==ref.id||!v)return
   const chars=Array.from(v.body),end=ref.offset+Array.from(ref.quote).length
   if(chars.slice(ref.offset,end).join('')!==ref.quote)return
   return {before:chars.slice(Math.max(0,ref.offset-radius),ref.offset).join(''),after:chars.slice(end,end+radius).join('')}
 }
 function locateExcerpt(x,ref){
   const v=snap(x),match=x.v===ref.version&&passage(x.doc,ref,300)
   if(!match){toast('此版本未找到原选段，请回看笔记中的快照。');return}
   const {before,after}=match
   modal('<div class="stack"><h2>'+html(v.title)+'</h2><small>引用版本 v'+x.v+'　·　第 '+ref.line+' 行　·　'+html(v.coverage)+
     (x.v!==x.doc.version?'　·　当前已是 v'+x.doc.version:'')+'</small><pre id="rvLocate">'+html(before)+'<mark>'+html(ref.quote)+'</mark>'+html(after)+
     '</pre></div>','返回笔记',async()=>{
       $('pop').close()
       if(x===current)x.actions.returnNote(ref.note)
     })
   $('rvLocate').querySelector('mark').scrollIntoView({block:'center'})
 }
 function canOrganize(doc){
   return !!(doc&&current?.doc===doc&&current.v===doc.version&&$('kdPreview').hidden&&
     $('knBody')?.dataset.draft!=='yes'&&!doc.trashed&&!['已撤回','已忽略'].includes(doc.state)&&snap(current).body)
 }
 function organize(ai='',reading=null){
   const x=current,doc=x?.doc,body=$('knBody')
   if(!canOrganize(doc))throw Error('请先保存草稿，选择含正文的当前有效版本。')
   const pick=body.dataset.view==='edit'?KnowledgeReading.inputSelection($('kwText')):KnowledgeReading.selected(body,null,getSelection())
   const excerpt=reading?.excerpt
   const text=excerpt?Array.from(snap(x).body).slice(excerpt.start,excerpt.start+excerpt.length).join(''):
     pick?.quote||x.reading.snapshot()?.quote||''
   x.actions.organize(doc,snap(x).body.includes(text)?text:'',ai)
 }
 function layout(x){
   if(current!==x)return
   document.body.classList.toggle('kn-focus',x.focus)
   if(x.actions.host&&!x.drawer)x.hidden=true
   $('kn').className=[x.hidden?'no-shelf':'',x.drawer?'drawer':'',x.side&&x.doc?'show-side':''].join(' ')
   $('kn').style.setProperty('--shelf',x.width+'px')
   $('kn').style.setProperty('--read','calc('+x.size+'px + var(--font-delta))')
   const focus=$('kn').querySelector('[data-kn="focus"]')
   focus.title=focus.querySelector('span').textContent=x.focus?'退出专注':'专注'
   focus.setAttribute('aria-label',focus.title)
   desktopState()
 }
 async function list(x){
   const seq=++x.seq,epoch=x.orderEpoch
   const result=await call(x,'List',{q:x.q})
   if(x!==current||x.seq!==seq)return
   if(result.orderError)toast('书架排序文件无法读取，暂按默认顺序展示。')
   if(epoch===x.orderEpoch)x.order=new Map(Object.entries(result.order||{}))
   x.rows=result.rows;x.bad=result.bad;x.folders=result.folders||[]
   shelf(x)
   if(!x.doc)page(x)
   else{
     const repos=$('knPage').querySelector('.kd-repos')
     if(repos){
       const open=repos.open
       repos.outerHTML=projectLinks(x,snap(x))
       const updated=$('knPage').querySelector('.kd-repos')
       if(updated)updated.open=open
     }
   }
 }
 function chosen(x){
   let rows=x.rows.filter(r=>x.kind==='全部类型'||x.kind===r.kind)
   if(x.filter==='待复查')return rows.filter(r=>r.reviewAt&&r.reviewAt<=today()&&!['已忽略','已撤回'].includes(r.state))
   if(x.filter==='已收藏')return rows.filter(r=>r.star)
   if(states.includes(x.filter))return rows.filter(r=>r.state===x.filter)
   return x.q?rows:rows.filter(r=>!['已忽略','已撤回'].includes(r.state))
 }
 function visible(x,rows){
   if(x.tab==='最近')return rows.slice(0,30)
   return rows.slice(0,x.limit||40)
 }
 function nextPage(x,rows){
   const left=rows.length-(x.limit||40)
   return x.tab!=='最近'&&left>0?button('more','显示更多 · 还有 '+left+' 份','','','kn-more'):''
 }
 function row(x,r,folder=''){
   if(r.repoVersion||x.doc?.id===r.id&&snap(x).origin?.archive){
     const tree=x.repo.row(r,folder)
     if(tree)return x.removal.wrap(tree,folder||KnowledgeDesk.paths(r)[0],r)
   }
   return x.removal.wrap(`<button data-kn="read" data-folder="${html(folder)}" class="kn-entry ${x.doc?.id===r.id&&(!folder||folder===x.folder)?'chosen':''}" data-value="${r.id}" title="${html(r.title)}"><span>${r.star?'★ ':''}${html(r.title)}</span><small>${html(r.snippet||[r.markdown?'Markdown':r.author||r.kind,r.at.slice(5,10),r.pending?'新版待核':''].filter(Boolean).join(' · '))}</small></button>`,folder||KnowledgeDesk.paths(r)[0],r)
 }
 function shelf(x){
   if(!x.q&&(x.sentRows!==x.rows||x.sentOrder!==x.orderEpoch)){
     x.sentRows=x.rows;x.sentOrder=x.orderEpoch
     x.actions.receive?.(x.rows,x.folders,x.order)
   }
   x.removal.header()
   const rows=chosen(x)
   $('kdCurrent').textContent=x.folder||'知识书架'
   $('knTabs').innerHTML=`<div class="kn-tabs">${['主题','全部','最近'].map(t=>button('tab',t,'',t,t===x.tab?'on':'')).join('')}</div>
     <div class="kn-pair"><select id="knFilter" aria-label="资料状态">${options(['全部',...states,'已收藏','待复查'],x.filter)}</select>
     <select id="knKind" aria-label="资料类型">${options(['全部类型',...kinds],x.kind)}</select></div>`
   $('knFilter').onchange=()=>{x.removal.end();x.briefHome=false;$('kdPreview').hidden=true;x.filter=val('knFilter');x.limit=40;x.doc=null;render(x)}
   $('knKind').onchange=()=>{x.removal.end();x.briefHome=false;$('kdPreview').hidden=true;x.kind=val('knKind');x.limit=40;x.doc=null;render(x)}
   $('knItems').innerHTML=(x.tab==='主题'?KnowledgeDesk.tree(x,rows,row):visible(x,rows).map(r=>row(x,r)).join('')+nextPage(x,rows))||
     (!x.rows.length&&!x.q?'<div class="kn-muted">点击 ＋ 或请助手新建目录</div>':'<div class="kn-muted">当前筛选没有资料<br>'+button('clear','清除筛选')+'</div>')
 }
 function segments(v){
   return v.body.split('\n\n').map((part,i)=>'<section class="kd-segment" id="kdUnit'+(i+1)+'"><small>§ '+(i+1)+'</small>'+
     (v.origin.sha?KnowledgeDesk.projectMarkup(part):'<p>'+html(part)+'</p>')+'</section>').join('')
 }
 function paper(x,v){
   const o=v.origin
   const key=x.doc.id+':'+x.v+':'
   const note=[o.ocr.length?'OCR 页　'+o.ocr.join('、'):'',o.empty.length?'无文本页　'+o.empty.join('、'):''].filter(Boolean)
   const figs=o.figures.map(f=>'<button data-kn="sheet" data-value="'+html(key+f.page)+'"><b>'+html(f.label)+'</b><span>'+html(f.caption)+'</span><small>p. '+html(String(f.page))+'</small></button>').join('')
   return '<div class="kd-pdf"><div class="kd-ask">'+button('sheet','查看原件','file',key+1)+
     '<label>跳至第 <select id="kdJump">'+Array.from({length:o.pages},(_,i)=>'<option>'+(i+1)+'</option>').join('')+'</select> 页</label></div>'+
     (note.length?'<p class="kn-callout">'+html(note.join('　'))+'，请核对原件。</p>':'')+
     (figs?'<details><summary>图表索引　'+o.figures.length+'</summary>'+figs+'</details>':'')+
     v.body.split('\f').map((text,i)=>'<section id="kdUnit'+(i+1)+'">'+button('sheet','第 '+(i+1)+' 页　↗','',key+(i+1))+'<div class="kd-transcript">'+html(text)+'</div></section>').join('')+'</div>'
 }
 async function sheet(x,key){
   const [id,version,page]=key.split(':')
   const v=Number(version),n=Number(page)
   if(x.doc?.id!==id||x.v!==v||!$('kdPreview').hidden){
     await action(x,'source',id+':'+v)
     if(x!==current||x.doc?.id!==id||x.v!==v)return
   }
   const doc=x.doc,source=doc.versions[v-1],total=source.origin.pages
   const to=i=>id+':'+v+':'+i
   const body=$('knBody')
   if(!body.dataset.page)x.textTop=$('knPage').scrollTop
   body.dataset.page=n
   body.innerHTML='<div class="kd-sheet"><header>'+button('transcript','返回正文','back')+(n>1?button('sheet','上一页','',to(n-1)):'')+
     '<span>'+n+' / '+total+'　·　本地 v'+v+'</span>'+(n<total?button('sheet','下一页','',to(n+1)):'')+
     (v===doc.version&&!['已撤回','已忽略'].includes(doc.state)?button('vision','让 DSH 读图','',to(n),'kn-primary'):'')+button('magnify','切换原尺寸')+'</header><div class="kd-drag-note">在原页上拖动框选，直接向下方 DSH 提问</div><div id="kdRaster">正在渲染原件…</div></div>'
   x.reading.sync()
   body.scrollIntoView({block:'start'})
   const el=$('kdRaster')
   try{
     const result=await call(x,'Page',{id,version:v,page:n})
     const img=new Image()
     img.alt=source.title+' · 第 '+n+' 页'
     img.dataset.page=n
     img.src=result.image
     await img.decode()
     if(!el.isConnected)return
     el.replaceChildren(img)
     body.scrollIntoView({block:'start'})
   }catch(e){el.textContent=e.message}
 }
 function jump(n){
   const unit=$('kdUnit'+n)
   if(!unit)return
   unit.scrollIntoView({block:'start'})
   unit.animate([{background:'var(--tint)'},{background:'transparent'}],{duration:2300})
 }
 function projectLinks(x,v){
   const o=v.origin
   if(!o)return ''
   if(o.sha)return '<div class="kn-callout">仓库快照　'+html(o.language+' · '+o.license)+'　<a href="'+html(v.url+'/tree/'+o.sha)+'" rel="noreferrer">'+html(o.sha.slice(0,10))+' ↗</a></div>'
   if(!o.projects?.length)return ''
   return '<details class="kd-repos"><summary>原文提到的 GitHub 项目 · '+o.projects.length+'</summary>'+o.projects.map(url=>{
     const row=x.rows.find(r=>r.url===url&&r.state!=='已撤回'&&r.state!=='已忽略')
     return '<div><a href="'+html(url)+'" rel="noreferrer">'+html(url.slice(19))+' ↗</a>'+ (row?button('read','在书架打开','',row.id):button('project','请助手核对','',url))+'</div>'
   }).join('')+'</details>'
 }
 function createIn(x,parent,article){
   KnowledgeEditor.create(parent,article,async name=>{
     if(x!==current)return
     const result=article?await call(x,'NewMarkdown',{parent,title:name}):await call(x,'Folder',{parent,path:name})
     if(x!==current)return
     clear(x);x.request++;x.returnTo=null;x.drawer=false;$('kdPreview').hidden=true
     x.folder=article?parent:result.path
     KnowledgeDesk.expand(x,x.folder)
     await list(x)
     if(x!==current)return
     if(article){
       await read(x,result.id)
       $('pop').addEventListener('close',()=>{
         if(x===current&&x.doc?.id===result.id)$('kwText')?.focus()
       },{once:true})
     }else{
       render(x)
       $('knItems').querySelector('.kn-branch.chosen')?.scrollIntoView({block:'nearest'})
     }
   })
 }
 function readingTools(x,r,v,live){
   const active=live&&!r.trashed&&r.state!=='已撤回'
   const research=active?Research.tools(r,button):{}
   const article=active&&v.body&&r.state!=='已忽略'
   const links=v.url?'<a href="'+html(v.url)+'" rel="noopener noreferrer">原始链接 ↗</a>':''
   const summary=[v.author,r.kind,v.coverage,'本地 v'+x.v].filter(Boolean)
   let main='',more=''
   if(r.trashed)main=button('trash','已删除 · 查看回收站')
   else if(!live)main=button('use','将此版设为当前','','','kn-primary')+
     (r.pending===x.v?button('keepCurrent','保留当前版 v'+r.version):'')
   else{
     main=(research.main||'')+(article?button('notebook','整理成笔记','write'):'')+
       (x.hub&&article&&!r.pending?button('fhLinks','同题线索','compare'):'')+
       button('star',r.star?'取消收藏':'收藏','star','',r.star?'only on':'only')
     more=button('edit','整理','write')+button('state',r.state)+button('rules','持续关注','rss')+
       (article&&!v.origin?.archive?button('outcomes','转化成果'):'')+
       (article&&!r.pending&&!v.origin?.archive?button('semantic','语义关联','search'):'')+
       button('sharing','跨场景授权')+
       (r.state==='收件箱'?button('keep','开始研读')+button('later','稍后')+button('ignore','忽略'):'')+
       (active&&r.versions.length>1?button('changes','新旧对比'):'')+
       (article&&!v.sources?button('illustrate','写图文笔记','write'):'')+
       (active&&v.sources&&!v.sources.some(s=>s.current===false)?button('audit','独立复核','search'):'')+
       (research.more||'')+(active&&x.media?x.media.tools(v):'')+(active&&x.topics?x.topics.tools(r,v):'')
   }
   if(v.increment)main+=button('kvCompare','对比 v'+v.increment.base+' → v'+x.v+' · '+v.increment.changes.length+' 处改动','','','on')
   const extra=more?'<button type="button" data-kn="moreTools" aria-controls="knMoreTools" aria-expanded="false">'+
     Review.ico('dots',16)+'更多操作</button><div id="knMoreTools" hidden>'+more+'</div>':''
   return '<div class="kn-summary kn-facts">'+summary.map(s=>'<span title="'+html(s)+'">'+html(s)+'</span>').join('')+
     button('side','资料属性')+links+'</div><div class="kn-tools">'+main+extra+'</div>'+
     (article&&x.hub&&!v.origin?.archive&&!r.pending?x.hub.studyBar():'')
 }
 function page(x,mode){
   x.editor=null
   x.actions.follow?.(x.doc,x.folder)
   const rows=chosen(x).filter(r=>KnowledgeDesk.contains(r,x.folder)),r=x.doc
   x.hub?.toolbar()
   if(!r){
     x.reading.sync()
     if(x.brief?.ready())return x.brief.page()
     if(x.hub)return x.hub.collection(rows)
     $('knPage').innerHTML=`<div class="kn-paper"><div class="kn-caption">${x.folder?button('root','全部目录','back'):'知识收集　 /　'+today()}</div><h1>${html(x.folder||(x.q?'搜索结果':x.tab==='最近'?'最近更新':x.filter==='全部'?'全部资料':x.filter))}</h1>
       ${x.folder?'<div class="kd-ask">'+button('gather','找前沿资料','search')+(rows.length?button('report','总结这个目录','chat')+button('illustrate','写图文笔记','write','','on'):'')+(x.status?.config?.tracks?.[x.folder]?button('tracked','跟踪候选 · '+(x.status.counts?.[x.folder]||0),'rss'):button('watch','持续跟踪','rss'))+'</div>':''}
       ${x.bad?'<p>有 '+x.bad+' 条记录无法读取，原件已保留。</p>':''}
       ${rows.length?`<div class="kn-summary">${x.tab==='最近'?Math.min(30,rows.length):rows.length} 份材料　·　${rows.filter(v=>v.state==='待验证').length} 项待验证</div>${visible(x,rows).map(v=>`<button class="kn-line" data-kn="read" data-value="${v.id}"><small>${html(v.kind)}　·　${html(v.author||v.subject)}　 ${v.at.slice(0,10)}</small><strong>${html(v.title)}</strong><span>${html(v.snippet||v.question||v.reason||v.coverage)}</span></button>`).join('')}${nextPage(x,rows)}`:
       `<div class="kn-start">${ReviewArt.art('knowledge')}<h2>${x.folder?'目录已就绪':x.rows.length||x.q?'这里暂时没有材料':'想研究什么？'}</h2>
       <p>${x.folder?'在下方告诉助手你想找什么。可一次勾选多份资料，确认后会出现在这里。':x.rows.length||x.q?'调整目录筛选，或添加一份新材料。':'在下方说「帮我建一个世界模型目录，收集最近值得关注的论文和行业资讯」。助手会先列计划，自动查找公开来源。可批量勾选确认收录。'}</p><div>${x.folder?'':x.rows.length||x.q?button('clear','查看全部'):button('example','填入示例','chat')}${button('add','手动收集','plus','','kn-primary')}</div></div>`}</div>`
     return
   }
   const v=snap(x),live=x.v===r.version,archive=v.origin?.archive
   const writing=r.markdown&&live&&!r.trashed
   $('knPage').innerHTML=`<div class="kn-paper ${writing?'kw-paper':''}">
     <div class="kn-caption">${x.returnTo?button('returnReport','返回报告','back'):button('index',x.folder||r.subject,'back')}</div>
     ${archive?x.repo.tools()+'<details class="kr-meta"><summary>仓库信息与管理　·　v'+x.v+'　·　'+v.origin.files+' 个文件'+(live&&r.pending?'　·　新版待核':!live?'　·　非当前版本':'')+'</summary>':''}
     <h1>${html(r.displayTitle||v.title)}</h1>
     ${writing?'<details class="kw-meta"><summary>Markdown　·　v'+x.v+'　·　整理与研读</summary>':''}
     ${r.displayTitle&&r.displayTitle!==v.title?'<div class="kn-summary">原题　'+html(v.title)+'</div>':''}
     ${readingTools(x,r,v,live)}
     ${!live?'<p class="kn-callout">正在查看历史或待核版本。笔记和研读操作仅对当前版本开放。</p>':''}
     ${live&&r.pending?'<div class="kn-callout">发现其他版本 '+(!r.trashed&&!['已撤回','已忽略'].includes(r.state)?button('changes','查看变化与影响'):'')+button('version','核对 v'+r.pending,'',r.pending)+'</div>':''}
     ${live&&r.question?'<div class="kn-callout"><small>我在研究</small><h3>'+html(r.question)+'</h3></div>':''}
     ${live&&r.notes?'<h2>我的判断与反例</h2><div class="kn-copy">'+Review.markdown(r.notes)+'</div>':''}
     ${v.sources?.some(r=>r.current===false)?'<p class="kn-callout">原始依据已变化或撤回，旧结论需复核，相关记忆已暂停。</p>':''}
     ${KnowledgeDesk.reviews(v,button)}${archive?x.repo.header(v):projectLinks(x,v)}${KnowledgeDesk.observations(v,button)}
     ${writing?'</details>'+KnowledgeEditor.tools():archive?'</details>':v.sources||r.markdown?'':'<h2>'+html(v.coverage)+'</h2>'}
     <div class="kn-copy ${archive?'kr-reading':''}" id="knBody">${r.markdown?'':archive?'正在打开本地文件…':v.origin?.pages?paper(x,v):v.origin?.reader==='Video'&&x.media?x.media.segments(v):v.origin?segments(v):v.body?KnowledgeDesk.markdown(v.body,v.sources?v.title:''):'<p>当前只保存了链接。请打开原始链接，使用「整理」补充想要研读的原文。</p>'}</div>
     ${KnowledgeDesk.sources(v.sources,button)}<div id="knResearch">${live?Research.views(r,button):''}</div></div>`
   if(writing){
     x.editor=KnowledgeEditor.mount(x,{call,active:()=>x===current,mode,committed:(saved,pos)=>{
       x.doc=saved;x.v=saved.version
       page(x,pos);$('knPage').scrollTop=pos.page
       remember(x)
       list(x).catch(e=>toast('正文已保存，书架刷新失败。'+e.message))
     }})
   }else if(r.markdown){
     $('knBody').classList.add('kr-reading')
     KnowledgeEditor.preview($('knBody'),v.body)
     x.reading.sync()
   }else if(archive)x.repo.show()
   else x.reading.sync()
   if(v.origin?.pages)$('kdJump').onchange=e=>jump(e.target.value)
   if(!r.markdown&&!archive&&!v.origin?.pages&&!v.sources){
     const version=x.v
     KnowledgeRegion.illustrations($('knBody'),v,params=>call(x,'Artwork',{id:r.id,version,...params}))
   }
   KnowledgeDesk.citations($('knBody'),v.sources,v.anchors,x)
   $('knSources').innerHTML=`<div class="kn-linehead"><b>属性与依据</b>${button('side','收起资料属性','close','','only')}</div>
     <h3>${html(r.displayTitle||v.title)}</h3>
     <small>资料属性</small><p>${html(r.kind)}　·　${html(r.state)}　·　${html(v.coverage)}　·　${v.body.length} 字</p>
     <p>${html(v.at.slice(0,10))}　·　本地 v${x.v}${live?'　当前':'　非当前版本'}</p>
     <small>所在目录</small>${KnowledgeDesk.paths(r).map(path=>'<p>'+html(path)+'</p>').join('')}
     ${v.author?'<small>作者或机构</small><p>'+html(v.author)+'</p>':''}
     ${v.locator||v.publication?'<small>出处</small><p>'+html([v.publication&&'arXiv '+v.publication,v.locator].filter(Boolean).join(' · '))+'</p>':''}
     ${v.url?'<a href="'+html(v.url)+'" rel="noopener noreferrer">原始链接 ↗</a>':''}
     <small>收集入口</small>${r.via.map(i=>'<p>'+html(i)+'</p>').join('')}
     ${r.reason?'<small>命中</small><p>'+html(r.reason)+'</p>':''}
     <small>标签</small><p>${html(r.tags||'尚未添加')}</p>
     <small>复查日期</small><p>${html(r.reviewAt||'未安排')}</p>
     ${r.versions.length>1&&!r.trashed&&!['已忽略','已撤回'].includes(r.state)?button('changes','新旧对比与观点变化'):''}
     <small>本地快照</small>${r.versions.map((s,i)=>button('version','本地 v'+(i+1)+(s.publication?' · arXiv '+s.publication:'')+' · '+s.at.slice(0,10)+(i+1===r.version?'　当前':''),'',i+1,i+1===x.v?'on':'')).reverse().join('')}
     ${!live?'<details><summary>当前版本对照</summary><p>'+html(r.versions[r.version-1].body)+'</p></details>':''}
     ${button('export',archive?'复制当前文件原文':'复制 Markdown','file')}</div>`
 }
 function render(x,top=0){
   if(x!==current)return
   layout(x);shelf(x);page(x)
   $('knPage').scrollTop=top
   remember(x)
 }
 async function read(x,id,resume={}){
   x.plans?.unfollow()
   const request=++x.request
   const doc=await call(x,'Read',{id})
   if(x!==current||request!==x.request)return
   if(resume.verify&&!resume.verify(doc))return
   if(resume.passive&&(x.doc!==resume.passive||$('knBody')?.dataset.draft==='yes'||!$('kdPreview').hidden))return
   x.briefHome=false
   x.returnTo=resume.back||null
   x.doc=doc;x.v=doc.versions[resume.repoVersion-1]?resume.repoVersion:doc.version;x.drawer=false
   const repoNode=resume.unit?.startsWith('r')?Number(resume.unit.slice(1).split('.')[0]):
     resume.version&&resume.version!==x.v?0:resume.repoNode
   x.repo.select({...resume,repoNode,pos:resume.version===x.v?resume.pos:0})
   const folders=KnowledgeDesk.paths(doc)
   if(resume.folder!==undefined)x.folder=resume.folder
   if(!x.folder||!KnowledgeDesk.contains(doc,x.folder))x.folder=folders[0]
   if(snap(x).origin?.archive&&!folders.includes(x.folder))x.folder=folders.find(s=>s.startsWith(x.folder+' / '))||folders[0]
   KnowledgeDesk.expand(x,x.folder)
   $('kdPreview').hidden=true
   const index=chosen(x).findIndex(r=>r.id===id)
   if(index>=(x.limit||40))x.limit=40*Math.ceil((index+1)/40)
   render(x,resume.version===x.v?resume.pos:0)
   const pane=$('knItems')
   const selected=pane.querySelector('.kn-entry.chosen')||pane.querySelector('.chosen')
   selected?.scrollIntoView({block:'nearest'})
 }
 async function update(x,patch){
   const r=x.doc,top=$('knPage').scrollTop
   const saved=await call(x,'Update',{...ptr(r),patch})
   if(x!==current||x.doc!==r)return
   x.doc=saved;x.v=saved.version
   if(!KnowledgeDesk.contains(saved,x.folder))x.folder=KnowledgeDesk.paths(saved)[0]
   KnowledgeDesk.expand(x,x.folder)
   if(patch.state&&states.includes(x.filter)&&x.filter!==saved.state)x.filter='全部'
   await list(x);render(x,top)
   if(x===current)x.brief?.checkFollowups(true)
 }
 function receipt(x,doc,data){
   const {status,version,ignored,linked}=doc.receipt
   const names={title:'标题',author:'作者或机构',locator:'位置或日期',coverage:'原文范围',kind:'类型',question:'研究问题',tags:'标签'}
   const saved=doc.versions[version-1],pending=status==='pending'
   const title=pending?'同源材料已保存为待核新版':'已复用书架上的材料'
   modal('<div class="stack krx" id="knReceipt"><h2>'+title+'</h2><strong>'+html(saved.title)+' · v'+version+'</strong>'+
     '<small>当前使用 v'+doc.version+(doc.pending?'，v'+doc.pending+' 待核':'')+'。'+
     (linked?'已新增目录关联「'+html(linked)+'」，各处共享同一份材料。':'没有新增目录关联。')+'</small>'+
     (ignored.length?'<section class="krx-gap"><b>以下输入未覆盖原有信息</b>'+ignored.map(k=>
       '<p>'+names[k]+'　'+html(data[k])+'</p><small>原有　'+html(saved[k]||doc[k]||'未填')+'</small>').join('')+
       '</section><small>可复制需要保留的内容。整理会打开当前版，原始快照的只读字段可记在批注中。</small>':'')+'</div>',
     x?'整理当前版':'',()=>{
       if(x!==current||x.doc?.id!==doc.id||x.doc.rev!==doc.rev||x.v!==doc.version)throw Error('材料已变化，请重新打开。')
       form(x,true)
     })
 }
 // Open a local note draft without leaving the reader or opening a chat.
 function collectReading({title,edition,question,entry,judgment},zone,signal){
   if(signal.aborted||zone!==practice)return
   const locator=`《${title}》 · ${edition} · 研读第 ${entry} 版`
   modal(`<div class="stack"><h2>收进知识库</h2>
     <small>保存为本机个人笔记，独立于原研读。没有附加选文、待核项或 AI 记录。</small>
     ${field('knTitle','标题',question,0,'','text',250)}
     ${field('knText','我的判断',judgment,5,'','text',100000)}
     <div class="duo">${field('knSubject','主题','读书研习',0,'','text',80)}
       ${field('knLocator','研读来源',locator,0,'','text',200)}</div>
     ${field('knQuestion','研究问题',question,0,'','text',300)}</div>`,
     '保存到知识库',async()=>{
       if(signal.aborted||practice!==zone)throw Error('已离开原阅读区，请重新打开研读。')
       const data={title:val('knTitle'),body:val('knText'),coverage:'摘要',locator:val('knLocator'),
         kind:'个人笔记',subject:val('knSubject'),question:val('knQuestion'),tags:'',url:'',author:''}
       const doc=await call({zone},'Add',{...data,withReceipt:true})
       if(signal.aborted||practice!==zone)return
       if(doc.receipt)return receipt(null,doc,data)
       toast('个人研读已存到本机知识库。')
     })
 }
 function form(x,editing){
   const r=editing?x.doc:{},v=editing?snap(x):{}
   const values=[...new Set([...subjects,...x.folders.map(f=>f.path),...x.rows.map(t=>t.subject)])]
   if(v.sources)return modal(`<div class="stack kd-correct"><h2>校订研究报告</h2>
     <small>沿用本版已核对的引用，保存为新版本。保留原报告，不调用模型。</small>
     ${field('knTitle','标题',v.title,0,'','text',250)}
     ${field('knText','正文与引文',v.body,15,'','',100000)}
     ${field('knSubject','主题',r.subject,0,'','text',80)}
     ${field('knTags','标签',r.tags,0,'','text',240)}
     ${field('knQuestion','我在研究',r.question,0,'','text',300)}
     ${field('knNotes','我的判断与反例',r.notes,4,'','text',20000)}
     ${field('knDue','下次复查',r.reviewAt,0,'','date')}</div>`,'确认保存校订',async()=>{
     if(x.doc!==r)throw Error('当前报告已改变。')
     const revision=val('knText')===v.body&&val('knTitle')===v.title?{}:
       {body:val('knText'),title:val('knTitle'),author:v.author,coverage:v.coverage,locator:v.locator}
     await update(x,{...revision,subject:val('knSubject'),tags:val('knTags'),question:val('knQuestion'),notes:val('knNotes'),reviewAt:val('knDue')})
   })
   if(v.origin||r.markdown)return modal(`<div class="stack"><h2>${r.markdown?'整理文章':'整理原始材料'}</h2><small>${r.markdown?'在工作台中编辑正文，在这里整理标签与批注。':'保留原文和来源，判断单独记录。'}</small>${field('knSubject','主题',r.subject,0,'','text',80)}${field('knTags','标签',r.tags,0,'','text',240)}${field('knQuestion','我在研究',r.question,0,'','text',300)}${field('knNotes','我的判断与反例',r.notes,5,'不会默认发送给模型','text',20000)}${field('knDue','下次复查',r.reviewAt,0,'','date')}`+'</div>','保存修改',async()=>{
     if(x.doc!==r)throw Error('当前材料已改变。')
     await update(x,{subject:val('knSubject'),tags:val('knTags'),question:val('knQuestion'),notes:val('knNotes'),reviewAt:val('knDue')})
   })
   modal(`<div class="stack"><h2>${editing?'整理材料':'收集知识'}</h2>
   ${editing?'':field('knURL','原始链接（可选）','',0,'https://…','text',1500)}
   ${field('knTitle','标题',v.title,0,'留空可取首行或链接','text',250)}
   <div class="duo">${select('knType','类型',kinds,r.kind||'文章')}<label>主题<input id="knSubject" list="knSubjects" maxlength="80" value="${html(r.subject||x.folder||'AI 前沿')}"><datalist id="knSubjects">${options(values)}</datalist></label></div>
   <small>主题可直接输入，用 / 分层，最多六层。例如　记忆 / 记忆检索</small>
   ${field('knQuestion','研究问题',r.question,0,'什么证据会改变我的判断？','text',300)}
   <div class="duo">${field('knAuthor','作者或机构',v.author,0,'','text',200)}${field('knTags','标签',r.tags,0,'空格或逗号分隔','text',240)}</div>
   <div class="duo">${select('knCoverage','原文范围',ranges,v.coverage==='仅标题'?'节选':v.coverage||'节选')}${field('knLocator','位置或日期',v.locator,0,'例如第 3 页，第 2 段','text',200)}</div>
   ${field('knText','原文 · 仅存本机',v.body,6,'粘贴摘要、选段或 Markdown。仅保存链接时不抓取正文。','text',100000)}
   ${editing?field('knNotes','我的判断、反例与下一步',r.notes,5,'不会默认发送给模型','text',20000)+field('knDue','下次复查',r.reviewAt,0,'','date'):''}</div>`,
   editing?'保存修改':'保存到书架',async()=>{
     const data={title:val('knTitle'),body:val('knText'),coverage:val('knCoverage'),author:val('knAuthor'),locator:val('knLocator'),kind:val('knType'),subject:val('knSubject'),question:val('knQuestion'),tags:val('knTags')}
     if(editing){
       if(x.doc!==r)throw Error('当前材料已改变。')
       await update(x,{...data,notes:val('knNotes'),reviewAt:val('knDue')})
     }else{
       const doc=await call(x,'Add',{...data,url:val('knURL'),withReceipt:true})
       clear(x);await list(x);await read(x,doc.id)
       if(x!==current||x.doc?.id!==doc.id)return
       x.brief?.checkFollowups(true)
       if(doc.receipt)return receipt(x,doc,data)
       toast('已存到本机书架。')
     }
   })
   if(!editing)$('knURL').oninput=()=>{if(/arxiv\.org|doi\.org/i.test(val('knURL')))$('knType').value='论文'}
 }
 function resetFilters(x){
   clearTimeout(x.debounce)
   x.removal.end()
   x.limit=40;x.q='';$('knQuery').value='';x.kind='全部类型';x.filter='全部';x.tab='主题'
 }
 function clear(x){
   resetFilters(x)
   x.folder='';x.doc=null
 }
 async function refreshRules(x){
   if(x!==current)return
   await status(x)
   if(x===current)await refreshFeed(x)
 }
 async function refreshFeed(x){
   const doc=x.doc,request=x.request
   await list(x)
   if(x!==current)return
   const updated=doc&&x.rows.find(r=>r.id===doc.id)
   if(updated&&updated.rev!==doc.rev&&doc===x.doc&&request===x.request&&
      $('knBody')?.dataset.draft!=='yes'&&$('kdPreview').hidden){
     await read(x,doc.id,{passive:doc,version:x.v,repoVersion:x.v,pos:$('knPage').scrollTop,back:x.returnTo,repoNode:x.repo.node()})
   }
   if(x===current)await x.actions.refreshFiles?.()
 }
 async function status(x){
   const s=await call(x,'Status')
   if(x!==current)return
   x.brief?.checkFollowups()
   const was=x.status?.running
   x.status=s
   const errors=s.results.filter(i=>i.error).length
   $('knStatus').innerHTML=button('candidates','候选'+(s.count?' · '+s.count:''),'','','on')+button('feeds',s.running?'正在检查订阅…':errors?errors+' 个来源异常':s.enabled?'每 '+s.config.hours+' 小时收集':'自动收集已关闭','rss')+
     button('refresh','立即检查订阅','refresh','','only')
   if((was||s.last&&x.last!==s.last&&x.last!==undefined)&&!s.running){
     await refreshFeed(x)
     if(x!==current)return
     if(x.brief?.ready())await x.brief.refresh()
     toast('检查完成，详情见订阅。')
   }else if(x.brief?.ready()&&s.running!==was)page(x)
   x.last=s.last
   clearTimeout(x.timer)
   x.timer=setTimeout(()=>status(x).catch(e=>toast(e.message)),s.running?1800:60000)
 }
 async function candidates(x,key,watched=false){
   const rows=(await call(x,'Inbox')).filter(r=>!watched||r.watched?.includes(x.folder))
   if(x!==current)return
   const r=rows.find(i=>i.key===key)
   if(!r){
     modal('<div class="stack"><h2>订阅候选 · '+rows.length+'</h2><p>本机临时缓存，最多保留 400 条。逐篇核对后才会存入目录。</p>'+
       (rows.map(i=>button('candidate',(i.watched?.length?'〔'+i.watched.join('、')+'〕':'')+i.title+'　·　'+i.author+'　'+i.locator,'',i.key,'kn-candidate')).join('')||'<p>暂无候选。可在订阅中查看检查结果和关键词。</p>')+'</div>')
     return
   }
   modal('<div class="stack"><h2>'+html(r.title)+'</h2><small>'+html([r.author,r.locator,r.coverage].join('　·　'))+'</small><a href="'+html(r.url)+'" rel="noreferrer">查看原始链接 ↗</a><pre>'+html(r.body)+'</pre>'+field('knTarget','保存到目录',r.watched?.includes(x.folder)?x.folder:r.watched?.[0]||x.folder||r.subject,0,'','text',80)+'<small>相同来源会沿用已有材料，新版本需另行核对。</small></div>','确认收录这一篇',async()=>{
     const doc=await call(x,'Accept',{key,previewId:r.previewId,subject:val('knTarget')})
     if(current!==x)return
     clear(x);await list(x);await read(x,doc.id);await status(x)
   })
 }
 async function feeds(x){
   await status(x)
   if(x!==current)return
   const s=x.status,c=s.config
   const clock=await call(x,'Clock')
   if(x!==current)return
   modal(`<div class="stack"><h2>公开订阅</h2><p>选择 24 小时时每天本地时间 08:00 检查，离线后下次启动补查。最多 16 个来源，每源每轮最多 30 条。独立于日报，不调用模型。</p>
   <div class="checks"><label><input id="knEnabled" type="checkbox" ${s.enabled?'checked':''}>自动收集候选</label></div>
   ${clock.available?`<p>退出客户端后检查　${clock.registered?(clock.failed?'上次启动异常，请检查外接盘与后台权限':'已启用'):'未启用'}　${button('clock',clock.installed?'移除后台计划':'启用后台计划','rss',clock.installed?'off':'on')}</p><small>此按钮单独生效。电脑登录后、外接盘可用时运行。取消自动收集也会停止抓取。</small>`:''}
   ${Object.keys(c.tracks||{}).length?'<b>目录跟踪</b><small>取消勾选并保存即可停止该目录的跟踪。到「持续关注」编辑规则。修改来源或排除词会将自动归档改为仅收候选。</small>'+Object.entries(c.tracks).map(([name,q])=>'<label><input name="knTrack" type="checkbox" checked value="'+html(name)+'">'+html(name+' · '+q)+'</label>').join(''):''}
   ${select('knHours','检查间隔（小时）',['6','12','24','48','168'],String(c.hours))}
   ${field('knInclude','命中任意词 · 逗号分隔',c.include,2,'留空收集全部','text',500)}
   ${field('knExclude','排除词',c.exclude,0,'','text',500)}
   <div class="checks kn-feeds">${s.catalog.map(k=>`<label><input name="knFeed" type="checkbox" value="${html(k)}" ${c.feeds.includes(k)?'checked':''}>${html(k)}</label>`).join('')}</div>
   ${field('knCustom','自定义公开 RSS / Atom（每行一个 HTTPS 地址）',c.custom.join('\n'),2,'仅收录同域文章，不要填写私人链接。','text',18000)}
   <small>${s.last?'上次检查　'+html(s.last.slice(0,16).replace('T',' ')):'尚无检查结果'}</small>
   ${s.results.map(r=>'<p>'+html(r.name)+'　'+html(r.error||r.count+' 条命中（含已有材料）')+'</p>').join('')}</div>`,'保存订阅',async()=>{
     const config={feeds:[...document.querySelectorAll('[name=knFeed]:checked')].map(n=>n.value),
       custom:val('knCustom').split('\n').map(t=>t.trim()).filter(Boolean),include:val('knInclude'),exclude:val('knExclude'),hours:Number(val('knHours'))}
     await call(x,'Configure',{config,seenConfig:c,enabled:$('knEnabled').checked,seenTracks:c.tracks||{},
       keepTracks:[...document.querySelectorAll('[name=knTrack]:checked')].map(el=>el.value)})
     await status(x);if(current===x&&!x.doc)page(x);toast('订阅设置已保存。')
   })
 }
 async function refresh(x,res,background=false){
   if(x!==current)return
   // A filtered drawer only holds search hits. Keep the two outer rails complete.
   const rails=x.q&&x.actions.refreshFiles?.()
   if(res.reloadOrder)return list(x)
   if(res.organized){
     const rebase=(folder,id)=>KnowledgeOrganize.location(folder,res,id)
     const doc=x.doc,version=x.v,pos=$('knPage').scrollTop,repoNode=x.repo.node()
     x.request++
     x.tree=new Set([...x.tree].map(folder=>rebase(folder)))
     x.folder=rebase(x.folder,doc?.id)
     if(x.destination)x.destination=rebase(x.destination)
     if(x.returnTo?.folder)x.returnTo.folder=rebase(x.returnTo.folder,x.returnTo.id)
     for(const [,to] of res.moves)KnowledgeDesk.expand(x,to)
     if(res.destination)KnowledgeDesk.expand(x,res.destination)
     const reopen=doc&&res.changed.includes(doc.id)
     if(reopen){x.doc=null;x.reading.sync()}
     await list(x)
     if(x!==current)return
     if(reopen&&!x.doc)await read(x,doc.id,{repoVersion:version,version,pos,repoNode,back:x.returnTo})
     else if(!x.doc)render(x)
     else remember(x)
     if(res.tracking)await status(x)
     if(x===current)toast(res.status)
     return
   }
   if(res.changed){
     const manual=Array.isArray(res.folders)
     const gone=path=>manual&&res.folders.some(root=>KnowledgeRemoval.within(path,root))
     x.removal.end()
     if(manual){
       x.request++
       for(const name of x.tree)if(gone(name))x.tree.delete(name)
       if(gone(x.folder))x.folder=''
       if(gone(x.destination)){x.destination='';toast('固定的保存目录已移除。')}
       if(gone(x.returnTo?.folder||'')||res.changed.includes(x.returnTo?.id))x.returnTo=null
     }
     if(res.changed.includes(x.doc?.id)){
       x.request++;x.doc=null;x.returnTo=null;x.repo.select()
       $('kdPreview').hidden=true
       x.reading.sync()
     }
     if(!background&&!manual&&!x.doc){
       clear(x);x.folder=res.folder;KnowledgeDesk.expand(x,res.folder)
       x.reading.sync()
     }
     if(res.tracking)await status(x)
     await list(x)
     if(current!==x)return
     if(x.doc&&snap(x).sources)await read(x,x.doc.id,{version:x.v,pos:$('knPage').scrollTop})
     else if(!x.doc)render(x)
     else remember(x)
     if(!background)toast(res.status)
     return
   }
   // A search can stop automatic navigation, but cannot keep a stale reading
   // revision after a confirmed write. Never replace a different open document.
   const touched=x.doc&&(res.id===x.doc.id?res:res.results?.find(r=>r.id===x.doc.id))
   const follow=!background&&!x.q&&!x.doc
   const request=x.request
   KnowledgeDesk.expand(x,res.folder)
   if(follow){clear(x);x.tab='主题';x.folder=res.folder}
   if(res.tracking)await status(x)
   await list(x)
   if(x!==current)return
   if(touched&&request===x.request&&x.doc?.id===touched.id){
     await read(x,touched.id,{version:x.v,pos:$('knPage').scrollTop,back:x.returnTo,
       repoVersion:touched.archiveVersion,repoNode:x.repo.node()})
   }else if(follow&&request===x.request){
     if(res.id)await read(x,res.id,{repoVersion:res.archiveVersion})
     else render(x)
   }
   if(rails)await rails
   if(x===current&&!background){
     if(request===x.request||res.id&&x.doc?.id===res.id)x.actions.filed?.(res.folder)
     toast(res.status+' · '+res.folder)
   }
 }
 function repoRef(x){
   return {id:x.doc.id,version:x.v}
 }
 async function locateResult(x,isFile,key,folder){
   await x.ready
   if(current!==x)return
   const request=++x.request
   resetFilters(x)
   await list(x)
   if(current!==x||request!==x.request)return
   if(isFile){
     const row=x.rows.find(r=>r.id===key)
     if(!row)throw Error('资料已移除，请检查回收站。')
     const paths=KnowledgeDesk.paths(row)
     return navigate(x,{id:key,folder:paths.includes(folder)?folder:paths[0]})
   }
   const path=key?x.folders.find(f=>f.id===key)?.path:folder
   if(!path||!hasFolder(x,path))throw Error('原目录已移除或变化，请重新选择。')
   return navigate(x,{folder:path})
 }
 async function action(x,a,k,folder){
   if(!['plans','tasks','research','approve','reject'].includes(a))x.plans?.unfollow()
   if(x.hub&&a.startsWith('fh'))return x.hub.run(a,k)
   if(a==='resultFile'||a==='resultFolder')return locateResult(x,a==='resultFile',k,folder)
   if(a==='rules')return x.rules(k||x.folder)
   if(a==='decisions')return x.decisions.open()
   if(a==='radar')return x.radar.show()
   if(a==='semantic')return x.semantic(x.doc?ptr(x.doc):{})
   if(a==='research')return x.research.show(k)
   if(a==='plans')return x.plans.open(k)
   if(a==='tasks')return x.tasks.open(k)
   if(a==='target')return chooseTarget(x)
   if(a.startsWith('kv'))return x.media.action(a,k)
   if(a.startsWith('kt'))return x.topics.action(a,k)
   if(a.startsWith('kb'))return x.brief.action(a,k)
   if(['tab','clear','root','branch','index'].includes(a))x.briefHome=false
   if(x.removal.handles(a))return x.removal.action(a,k,folder)
   if(['tab','clear','reload'].includes(a))x.removal.end()
   if(['repoToggle','repoGo','repoMore','repoDir'].includes(a))return x.repo.action(a,k,folder)
   if(a==='repoBack')return x.repo.back()
   if(a==='repoDiscuss')return x.repo.discuss()
   if(a==='repoShow'){
     const result=await call(x,'RepoReveal',repoRef(x))
     toast(result.status);return
   }
   if(a==='repoAsk'){
     x.focus=false;x.actions.chat(true);layout(x)
     await Board.insertReview('请总结「'+(x.folder||x.doc.subject)+'」中的本地仓库 '+snap(x).title+'（材料 '+x.doc.id+'）。先读 README，再用 files 和 fileText 核对关键章节、代码与资源，注明已读范围和文件依据，不执行代码。')
     return
   }
   if(a==='trash'){
     const rows=await call(x,'Trash')
     if(x!==current)return
     x.bin=rows
     modal('<div class="stack km-dialog"><h2>回收站</h2><small>保留原文和版本，恢复后请重新核对失效的引用。</small>'+
       (rows.map((r,i)=>button('restore',(r.directory?'文件夹　'+r.folder+'　·　'+r.count+' 份资料':r.title+'　·　'+r.folder)+'　·　'+r.at.slice(0,10)+(r.shared?'　·　仅移除引用':''),'',i,'kn-candidate')).join('')||'<p>暂无删除记录。</p>')+'</div>')
     return
   }
   if(a==='restore'){
     const item=x.bin?.[k]
     if(!item)return
     if(item.directory)return modal('<div class="stack km-dialog"><h2>恢复文件夹</h2><b>'+html(item.folder)+'</b><p>含 '+item.subfolders+' 个子目录和 '+item.count+' 份资料。已有同名目录将合并，保留现有内容。</p>'+
       (item.tracks?'<small>恢复 '+item.tracks+' 条跟踪规则。同名目录已有规则时沿用现有设置。</small>':'')+'</div>','确认恢复',async()=>{
         if(current===x)await refresh(x,await call(x,'Restore',{directory:item.directory,token:item.token}))
       })
     return modal('<div class="stack km-dialog"><h2>恢复到原目录</h2><b>'+html(item.title)+'</b><p>'+html(item.folder)+'</p></div>','确认恢复',async()=>{
       if(current!==x)return
       await refresh(x,await call(x,'Restore',{...ptr(item),folder:item.folder}))
     })
   }
   if(a==='transcript'){render(x,x.textTop||0);return}
   if(a==='sheet')return sheet(x,k)
   if(a==='magnify'){
     $('kdRaster')?.classList.toggle('zoom')
     x.reading.locate()
     return
   }
   if(['vision','audit','reviewDraft'].includes(a)&&Board.knowledgeCodex())
     throw Error('读图与独立复核请先在会话右下角切换到 DSH。')
   if(a==='vision'){
     const [id,v,n]=k.split(':')
     const doc=x.doc?.id===id?x.doc:await call(x,'Read',{id})
     if(current!==x||doc.version!==Number(v))return
     x.focus=false;x.actions.chat(true);layout(x)
     await Board.insertReview('请用 vision 研读「'+KnowledgeDesk.paths(doc)[0]+'」中《'+doc.versions[v-1].title+'》第 '+n+' 页原图（材料 '+id+'，版本 v'+v+'）。对照原文核实图例、结构、数字与局限，先不写报告。')
     return
   }
   if(a==='project'){
     if(!snap(x).origin?.projects?.includes(k))return
     x.actions.chat(true)
     await Board.insertReview('请完整保存原文提到的公开仓库 '+k+'，将指定提交的源码 ZIP 和许可信息收录至「'+(x.folder||x.doc.subject)+'」。只保存，不总结，不执行代码。')
     return
   }
   if(a==='outcomes')return KnowledgeOutcomes.open(x,call)
   if(a==='sharing')return x.sharing()
   if(a==='changes'){
     const doc=x.doc
     return KnowledgeChanges.open(x,call,async patch=>{
       if(patch&&current===x&&x.doc===doc)return update(x,patch)
       if(current===x&&x.doc===doc)await refresh(x,{id:doc.id,folder:x.folder,archiveVersion:x.v},true)
     })
   }
   if(a==='moreTools'){
     const tools=$('knMoreTools')
     tools.hidden=!tools.hidden
     $('knPage').querySelector('[data-kn=moreTools]').setAttribute('aria-expanded',String(!tools.hidden))
     return
   }
   let quote
   if(['askSelected','studySelected','noteSelected'].includes(a)){
     const reading=x.reading.snapshot()
     quote=reading?.quote
     if(!quote)throw Error('选段已变化，请重新选择。')
     if(a==='askSelected'){
       Review.expandKnowledgeChat?.()
       await Board.insertReview('请解释当前选段，区分原文中的事实和推断，并说明还需要哪些证据。')
       toast('发送时会使用当前选段，请在切换资料前核对。')
       return
     }
     if(reading.file||!canOrganize(x.doc)||!snap(x).body.includes(quote))throw Error('选段与原文不连续，请在同一段内重新选择。')
     if(a==='noteSelected')return x.actions.organize(x.doc,quote)
     a='study'
   }
   if(a==='notebook')return organize()
   if(a==='back')return x.actions.back()
   if(a==='reviewDraft'||a==='returnDraft')return x.decide(k,false,{review:a==='reviewDraft',returnDraft:a==='returnDraft'})
   if(a==='audit'){
     if(!x.doc||x.v!==x.doc.version)return
     x.focus=false;x.actions.chat(true);layout(x)
     await Board.insertReview('请调用 audit 独立复核「'+x.folder+'」的《'+snap(x).title+'》v'+x.v+'（target '+x.doc.id+'）。核对数字、原始依据和推断边界，只提交复核记录，不改正文。')
     return
   }
   if(a==='approve'||a==='reject')return x.decide(k,a==='approve')
   if(a==='preview')return x.preview()
   if(a==='dismiss'){$('kdPreview').hidden=true;return}
   if(a==='resume'){x.focus=false;x.actions.chat(true);layout(x);return}
   if(a==='returnReport'&&x.returnTo){
     const back=x.returnTo
     if(back.preview&&back.preview===x.proposal?.token){
       x.returnTo=null;x.preview();$('kdPreview').scrollTop=back.pos
     }else if(back.id){
       x.folder=back.folder
       await read(x,back.id)
       if(x===current&&x.doc?.id===back.id){x.v=back.v;render(x,back.pos)}
     }else{x.returnTo=null;page(x)}
     return
   }
   if(a==='source'){
     const draft=!$('kdPreview').hidden
     const back={id:x.doc?.id,v:x.v,folder:x.folder,preview:draft?x.proposal?.token:'',
       pos:$(draft?'kdPreview':'knPage').scrollTop}
     const [id,v,unit]=k.split(':')
     await read(x,id,{back,repoVersion:Number(v),unit})
     if(x===current&&x.doc?.id===id&&unit&&!snap(x).origin?.archive)jump(unit)
     return
   }
   if(a==='folder')return modal('<div class="stack"><h2>新建目录</h2>'+field('kdPath','名称',x.folder?x.folder+' / ':'',0,'例如　世界模型','text',80)+'<small>用 / 添加子目录。空目录也会保留。</small></div>','确认新建',async()=>{
     const item=await call(x,'Folder',{path:val('kdPath')})
     if(current!==x)return
     clear(x);x.tab='主题';x.folder=item.path;KnowledgeDesk.expand(x,item.path);await list(x);render(x)
   })
   if(a==='tracked')return candidates(x,'',true)
   if(['gather','report','illustrate','example','discuss','watch'].includes(a)){
     x.actions.chat(true)
     const topic='「'+x.folder+'」'
     if(a==='illustrate'){
       const {reading,folder}=readingContext()
       if(x.doc&&!reading)throw Error('请先保存草稿，恢复跟随阅读并确认会话已连接。')
       if(!folder)throw Error('请先选择要研读的知识目录。')
       const material=reading?'当前打开的《'+(x.doc.displayTitle||snap(x).title)+'》':topic+'目录中的原始资料'
       await Board.insertReview('请只依据'+material+'，先读原文，在'+topic+'提交一篇中文深度图文笔记作为研究报告。先用一句话说明核心判断，再画逻辑图，结合实例、证据和反例展开。挑选相关的已存档原图穿插在正文中，关键判断标明出处，最后说明哪些问题仍需验证。无需另行搜索。')
       return
     }
     if(a==='watch'){
       await Board.insertReview('请为'+topic+'设置持续跟踪，用中英文关键词收集公开候选。我选中新材料后，再帮我核对它是否会改变之前的判断。')
       return
     }
     if(a==='discuss'){
       if(!x.doc||x.v!==x.doc.version)return
       await Board.insertReview('请深读'+topic+'目录里的《'+(x.doc.displayTitle||snap(x).title)+'》，说明核心主张、证据局限、反例和可验证的问题。\n材料编号　'+x.doc.id)
       return
     }
     const text=a==='example'?'帮我新建「世界模型」目录，收集最近值得关注的论文和行业资讯。':a==='gather'?'请为'+topic+'目录做全网搜索，收集论文原文、官方发布并保存相关开源项目的完整仓库 ZIP。只保存原件，不生成总结。':Board.knowledgeCodex()?'请读取'+topic+'目录的资料，核对依据后在原目录提交一篇中文研究报告。标出读过的范围、段落和页码，区分证据、推断、反例与局限。':'请读取'+topic+'目录里的资料，在原目录总结成一篇图文并茂的中文研究报告。精确标注页码和段落，嵌入原论文关键图表，分析机制、证据、边界、反例和复现实验。'
     await Board.insertReview(text);return
   }
   if(a==='reload')return load(x,{})
   if(a==='add')return form(x,false)
   if(a==='candidates'||a==='candidate')return candidates(x,k)
   if(a==='clock'){
     const enable=k==='on'
     if(!confirm(enable?'为当前正式库注册 macOS 后台登录项？只检查已启用的公开订阅，不调用模型。':'移除本库的知识收集后台登录项？客户端运行时仍按订阅设置检查。'))return
     const state=await call(x,'Clock',{enabled:enable})
     if(current===x)bumpClock(state)
     function bumpClock(state){
       const btn=$('content').querySelector('[data-kn=clock]')
       if(btn)btn.parentNode.innerHTML='退出客户端后检查　'+(state.registered?'已启用':'未启用')+'　'+button('clock',state.installed?'移除后台计划':'启用后台计划','rss',state.installed?'off':'on')
     }
     return
   }
   if(a==='feeds')return feeds(x)
   if(a==='refresh'){await call(x,'Refresh');await status(x);return}
   if(a==='clear'){clear(x);return list(x).then(()=>render(x))}
   if(a==='shelf'){
     if(x.actions.host||$('kn').clientWidth<630){x.drawer=!x.drawer;x.hidden=!x.drawer}else x.hidden=!x.hidden
   }
   if(a==='more'){
     const top=$('knItems').scrollTop,scroll=$('knPage').scrollTop
     x.limit=(x.limit||40)+40;shelf(x);$('knItems').scrollTop=top
     if(!x.doc){page(x);$('knPage').scrollTop=scroll}
     return
   }
   if(a==='tab'){$('kdPreview').hidden=true;x.request++;x.folder='';x.tab=k;x.limit=40;x.filter='全部';x.kind='全部类型';x.doc=null;render(x);return}
   if(a==='root'){x.request++;x.folder='';x.doc=null;render(x);return}
   if(a==='branch'){
     if(x.removal.batch){
       if(x.tree.has(k))x.tree.delete(k);else KnowledgeDesk.expand(x,k)
       shelf(x);return
     }
     x.request++;x.doc=null;x.drawer=false;$('kdPreview').hidden=true
     if(x.folder===k&&x.tree.has(k))x.tree.delete(k);else KnowledgeDesk.expand(x,k)
     x.folder=k;x.limit=40;render(x);return
   }
   if(a==='index'){x.doc=null;render(x);return}
   if(a==='read'){
     await read(x,k,{folder:folder||undefined})
     if(x===current&&x.doc?.id===k&&x.editor)$('kwText')?.focus({preventScroll:true})
     return
   }
   if(a==='theme')return Appearance.open()
   if(a==='font')x.size=x.size===19?16:x.size+1
   if(a==='focus'){
     x.focus=!x.focus
     if(x.focus){x.restoreChat=x.actions.chat();x.actions.chat(false)}
     else if(x.restoreChat)x.actions.chat(true)
   }
   if(a==='side'){
     if(!x.doc){toast('先选择一份材料查看依据。');return}
     if(x.focus){x.focus=false;x.side=true;if(x.restoreChat)x.actions.chat(true)}
     else x.side=!x.side
     if(x.side)$('knSources').scrollTop=0
   }
   layout(x);remember(x)
   const r=x.doc
   if(!r)return
   if(['bridgeTask','study','compare','lab','experiment','remember','cite','method'].includes(a)){
     if(a==='bridgeTask'&&(!await recover(x,'/knowledge_bridge.js')||x.doc!==r))return
     return Research.action(x,a,k,call,async(x,r)=>{
       if(x===current&&x.doc?.id===r.id){
         await read(x,r.id);await list(x)
         $('ksRuns')?.scrollIntoView({block:'start'})
       }
     },update,quote)
   }
   if(a==='original'){
     const [id,v,line]=k.split(':')
     await read(x,id)
     if(current!==x||x.doc?.id!==id)return
     x.v=Number(v);render(x)
     const text=snap(x).body.split('\n')
     modal('<div class="stack"><h2>'+html(snap(x).title)+'</h2><small>原文 v'+x.v+' · 第 '+Number(line)+' 行</small><pre>'+html(text.slice(0,Number(line)-1).join('\n'))+'\n<mark id="knAnchor">'+html(text[Number(line)-1])+'</mark>\n'+html(text.slice(Number(line)).join('\n'))+'</pre></div>')
     $('knAnchor').scrollIntoView({block:'center'})
     return
   }
   if(a==='version'){x.v=Number(k);x.repo.select();render(x);return}
   if(a==='keepCurrent'&&r.pending&&x.v===r.pending&&x.v!==r.version){
     const n=x.v,old=r.versions[r.version-1]
     return modal(`<div class="stack"><h2>保留当前版并结束待核？</h2>
       <p>${html(r.displayTitle||old.title)}</p>
       <strong>继续使用 v${r.version} · ${html(old.coverage)}</strong>
       <p>v${n} · ${html(snap(x).coverage)} 仍保存在「资料属性 → 本地快照」，以后可以切换。已绑定当前原文的笔记和记忆不会因本次操作失效。</p></div>`,
       '确认保留 v'+r.version,async()=>{
         if(x!==current||x.doc!==r||x.v!==n)throw Error('资料已变化，请重新核对。')
         await update(x,{keepCurrent:n})
         toast('已保留 v'+r.version+'，结束本次待核。')
       })
   }
   if(a==='use'&&confirm('切换当前版本后，旧依据需要重新核对。继续吗？'))return update(x,{use:x.v})
   if(a==='star')return update(x,{star:!r.star})
   if(a==='edit')return form(x,true)
   if(a==='state')return modal('<div class="stack"><h2>材料状态</h2>'+select('knState','状态',states,r.state)+'<small>撤回会使旧引用失效。改回其他状态后仍需重新提炼。</small></div>','保存',()=>update(x,{state:val('knState')}))
   if(['keep','later','ignore'].includes(a))return update(x,{state:{keep:'研读中',later:'稍后',ignore:'已忽略'}[a]})
   if(a==='export'){
     if(r.markdown&&$('kwText')){
       await navigator.clipboard.writeText($('kwText').value)
       return toast('已复制 Markdown 正文。')
     }
     const v=snap(x)
     if(v.origin?.archive&&!x.repo.text())return toast('请先选择可复制的文字文件。')
     await navigator.clipboard.writeText(v.origin?.archive?x.repo.text():['# '+v.title,v.url,v.author+' · '+v.coverage+' · '+v.locator,v.body,x.v===r.version?r.notes:''].filter(Boolean).join('\n\n'))
     toast('已复制 Markdown 到剪贴板。')
   }
 }
 document.addEventListener('click',e=>{
   const b=e.target.closest('[data-kn]')
   if(!b||!current||busy)return
   if(current.removal.batch&&b.dataset.kn==='read'&&!b.closest('#knItems'))current.removal.end()
   action(current,b.dataset.kn,b.dataset.value,b.dataset.folder).catch(err=>toast(err.message))
 })
 document.addEventListener('keydown',e=>{
   const x=current
   if(!x||e.isComposing||$('pop').open)return
   if(e.target.hasAttribute?.('data-kr-filter'))return
   if(x.removal.keyboard(e)){e.preventDefault();return}
   if(['ArrowDown','ArrowUp'].includes(e.key)&&(e.target.id==='knQuery'||e.target.closest('#knItems'))){
     const choices=[...$('knItems').querySelectorAll('button')]
     if(!choices.length)return
     const pos=choices.indexOf(document.activeElement)
     e.preventDefault()
     if(e.key==='ArrowUp'&&pos<=0)$('knQuery').focus()
     else choices[Math.min(choices.length-1,pos+(e.key==='ArrowDown'?1:-1))].focus()
     return
   }
   if(e.metaKey&&e.key.toLowerCase()==='k'){
     e.preventDefault();if(x.focus)action(x,'focus','');x.drawer=true;x.hidden=false;layout(x);$('knQuery').focus()
   }else if(e.key==='Escape'){
     if(x.drawer){x.drawer=false;layout(x)}
     else if(x.focus)action(x,'focus','')
     else if(x.side){x.side=false;layout(x)}
   }
 })
 function readingContext(){
   const reading=current?.reading.snapshot()||null
   return {folder:current?.plans?.following()||current?.doc&&!reading?'':current?.folder||'',reading,saveTo:current?.destination||'',
     ...(reading?.region?{frames:current.reading.frames()}:{})}
 }
 function resetDestination(){if(current){current.destination='';current.reading.sync()}}
 async function archived(card){
   if(current)await refresh(current,{id:card.items[0].id,folder:card.folder},true)
 }
 return {archived,resetDestination,open,close,organize,canOrganize,collectReading,readingContext,confirming:()=>!!(current?.sending||current?.proposal),passage,reading:()=>current?.doc,start,
   select:(id,folder)=>start({id,folder}),saveArticle:()=>current?.editor?.save(),syncReading:()=>current?.reading.sync(),layout:()=>current&&layout(current),focus:()=>!!current?.focus}
})()
