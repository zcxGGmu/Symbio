'use strict'
// References are local draft objects. Only the selected ids, revisions and paths go to the panel API.
const KnowledgeChat=(()=>{
 const active=r=>!['已撤回','已忽略'].includes(r.state)
 function choices({folders,rows}){
   const dirs=new Map(folders.map(f=>[f.path,f.id]))
   const available=rows.filter(active)
   const paths=new Set()
   for(const path of [...dirs.keys(),...available.flatMap(KnowledgeDesk.paths)])KnowledgeDesk.expand({tree:paths},path)
   const tree=[...paths].sort((a,b)=>a.localeCompare(b,'zh')).map(folder=>({
     key:'d:'+folder,label:folder,info:'目录 · 包含子目录',reference:{folder,directory:dirs.get(folder)||null}
   }))
   return tree.concat(available.map(r=>({key:'f:'+r.id,label:r.title,version:r.version,
     info:[r.markdown?'Markdown':r.kind,'v'+r.version,KnowledgeDesk.paths(r).join('、')].join(' · '),
     reference:{id:r.id,rev:r.rev}})))
 }
 function results(cards){
   const files=new Map(),folders=new Map()
   for(const c of Array.isArray(cards)?cards:[]){
     if(!Array.isArray(c?.items))continue
     for(const r of c.items)if(r?.id)files.set(r.id,r)
     if(['folder','renameFolder','moveFolder'].includes(c.action)&&c.directory)folders.set(c.directory,c.folder)
   }
   return {files,folders}
 }
 function available(cards){
   const {files,folders}=results(cards)
   return !!(files.size||folders.size)
 }
 function continuation(list,cards){
   const {files,folders}=results(cards)
   // Never widen a previous file selection into an entire directory.
   const matches=list.filter(v=>files.size?files.has(v.reference.id):folders.has(v.reference.directory))
   return {matches,missing:(files.size||folders.size)-matches.length,files}
 }
 async function pick(practice,refs,cards,live,apply){
   const list=choices(await api('knowledgeList',{scene:'review',q:''},practice))
   if(!live()||$('pop').open)return
   const selected=new Set(refs.map(r=>r.key))
   const {matches,missing,files}=continuation(list,cards)
   const showing=cards?matches:list
   if(cards)for(const row of showing)selected.add(row.key)
   const {reading,folder}=Knowledge.readingContext()
   const base=reading?'同时跟随当前阅读':folder?'同时保留当前目录范围':'未跟随当前阅读'
   modal('<div class="stack"><h2>'+(cards?'继续研究已保存的结果':'引用文件或目录')+'</h2>'+
     '<small>'+base+'。所选内容仅供本轮按需读取。引用目录包含其子目录，不更改保存位置。</small>'+
     (cards?'<small>按实际保存的文件编号定位，使用当前版本。'+(missing?'有 '+missing+' 项已移除或不可用。':'')+'已有的其他引用会保留。</small>':'')+
     '<input type="search" id="kcFind" placeholder="搜索资料标题或目录" aria-label="筛选知识引用">'+
     '<div id="kcChoices"></div><small id="kcCount" role="status"></small></div>','添加引用',()=>{
       if(!live())throw Error('会话已变化，请回到原会话重新添加。')
       if(selected.size>80)throw Error('每轮最多选择 80 个文件或目录。')
       const chosen=list.filter(v=>selected.has(v.key))
       if(cards&&!chosen.some(v=>showing.includes(v)))throw Error('请勾选要继续研究的资料。')
       apply(chosen.map(v=>({key:v.key,label:'@'+v.label,detail:v.info,reference:v.reference})))
     })
   const count=()=>$('kcCount').textContent='已选 '+selected.size+' 项 · 发送前可移除或预览本轮输入'
   const draw=()=>{
     const words=$('kcFind').value.trim().toLowerCase().split(/\s+/)
     const rows=showing.filter(v=>words.every(w=>(v.label+' '+v.info).toLowerCase().includes(w)))
     $('kcChoices').innerHTML=rows.map(v=>{
       const previous=files.get(v.reference.id)?.version
       const change=previous&&previous!==v.version?' · 当时为 v'+previous:''
       return '<label><input type="checkbox" value="'+html(v.key)+'" '+(selected.has(v.key)?'checked':'')+'>'+
         '<span>'+html(v.label)+'<small>'+html(v.info+change)+'</small></span></label>'
     }).join('')||'<small>没有可用的引用。</small>'
     count()
   }
   $('kcChoices').onchange=e=>{
     const box=e.target
     if(box.checked)selected.add(box.value)
     else selected.delete(box.value)
     count()
   }
   $('kcFind').oninput=draw
   draw();$('kcFind').focus()
 }
 async function bind(practice,v,live,save){
   const list=choices(await api('knowledgeList',{scene:'review',q:''},practice)).filter(r=>r.reference.folder)
   if(!live()||$('pop').open)return
   const current=list.find(r=>r.reference.directory===v.research)
   modal('<div class="stack"><h2>会话关联目录</h2>'+
     '<small>这个会话再次打开时，默认保存到关联目录。绑定不会增加 AI 的读取权限。打开目录或用 @ 引用后可以研读。临时固定位置优先。</small>'+
     (v.research&&!current?'<small>原目录已移除，可解除关联或重新选择。</small>':'')+
     '<label>研究目录<select id="kcBind"><option value="">'+(v.research?'解除关联':'请选择已有目录')+'</option>'+
     list.map((r,i)=>'<option value="'+i+'" '+(r===current?'selected':'')+'>'+html(r.label)+'</option>').join('')+'</select></label>'+
     '<small>如果目录只由资料主题形成，关联时会为它保留一个独立的文件夹。更改关联会清除临时固定位置。</small>'+
     (current?'<button type="button" id="kcLocate">打开关联的目录</button>':'')+'</div>','确认',async()=>{
       const index=$('kcBind').value
       if(!index&&!v.research)throw Error('请先选择研究目录。')
       const ref=index?list[index].reference:null
       await save({path:ref?.folder||'',directory:ref?.directory})
     })
   if(current)$('kcLocate').onclick=()=>{
     if(!live())return
     $('pop').close()
     Knowledge.start({folder:current.label}).catch(e=>toast(e.message))
   }
 }
 async function archive(practice,v,anchor,part,live,save){
   const all=await api('knowledgeList',{scene:'review',q:''},practice)
   if(!live()||$('pop').open)return
   const targets=choices(all).filter(r=>r.reference.folder)
   if(!targets.length)throw Error('请先在书架创建一个保存目录。')
   const {saveTo,folder}=Knowledge.readingContext()
   const dest=saveTo||(v.research?v.researchFolder:folder)
   const label=t=>t.text.replace(/\s+/g,' ').slice(0,48)
   const selected=new Set([anchor])
   let questions=false
   function choose(){
     modal('<div class="stack kc-archive"><h2>将会话存为文档</h2>'+
       '<small>默认只保存这条回复'+(part?'的选中片段':'')+'。可再选其他轮次，下一步编辑正文。</small>'+
       '<div id="kcChoices">'+v.turns.map((t,i)=>'<label><input type="checkbox" value="'+i+'" '+
         (selected.has(i)?'checked ':'')+(i===anchor?'disabled':'')+'><span>第 '+(i+1)+' 轮 · '+html(label(t))+
         '<small>'+html((i===anchor&&part?part:t.answer).slice(0,72))+'</small></span></label>').join('')+
       '</div>'+select('kcQuestions','保存内容',['仅回复','问题与回复'],questions?'问题与回复':'仅回复')+'</div>',
       '编辑文档',()=>{
         if(selected.size>20)throw Error('一次最多选择 20 轮。')
         questions=$('kcQuestions').selectedIndex===1
         edit([...selected].sort((a,b)=>a-b))
       })
     $('kcChoices').onchange=e=>{
       const i=Number(e.target.value)
       if(e.target.checked)selected.add(i)
       else selected.delete(i)
     }
     $('kcChoices').querySelector('[disabled]').scrollIntoView({block:'nearest'})
   }
   function edit(turns){
     const body=turns.map(i=>{
       const t=v.turns[i]
       const answer=i===anchor&&part?part:t.answer
       const question=questions?'> '+t.text.replaceAll('\n','\n> ')+'\n\n':''
       const heading=turns.length>1?'## 第 '+(i+1)+' 轮 · '+(t.backend==='dsh'?'DSH':'Codex')+'\n\n':''
       return heading+question+answer
     }).join('\n\n')
     modal('<div class="stack kc-archive"><h2>保存 Markdown 文档</h2>'+
       '<small>保存 '+turns.length+' 轮'+(questions?'问答':'回复')+'。可直接改写，不再调用 AI。请核实结论与引用，文档不会自动成为原文证据。</small>'+
       '<label>保存到<select id="kcDest"><option value="">请选择目录</option>'+
       targets.map((r,i)=>'<option value="'+i+'" '+(r.label===dest?'selected':'')+'>'+html(r.label)+'</option>').join('')+
       '</select></label>'+field('kcTitle','文档标题','对话笔记 · '+(questions?label(v.turns[anchor]):v.turns[anchor].at.slice(0,10)+' 第 '+(anchor+1)+' 轮'),0,'','text',250)+
       field('kcBody','正文 · 最多 10 万字',body,10,'','text',100000)+
       '<button id="kcBack" type="button">返回选择轮次</button></div>','确认存为文档',async()=>{
         const ref=targets[$('kcDest').value]?.reference
         if(!ref)throw Error('请先选择保存目录。')
         const member=!ref.directory?all.rows.find(r=>KnowledgeDesk.paths(r).some(p=>p===ref.folder||p.startsWith(ref.folder+' / ')))?.id:undefined
         await save({turns,anchor,member,parent:ref.folder,directory:ref.directory,title:$('kcTitle').value,body:$('kcBody').value})
       })
     $('kcBack').onclick=()=>{
       if((['kcTitle','kcBody'].some(id=>$(id).value!==$(id).defaultValue))&&!confirm('返回会放弃刚才编辑的标题和正文，继续吗？'))return
       choose()
     }
   }
   choose()
 }
 return {choices,pick,available,continuation,bind,archive}
})()
