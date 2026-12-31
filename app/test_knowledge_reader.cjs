'use strict'
// Exercise the real reader's event handlers without a network, model or WebKit.
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const events={},elements={},requests=[]
const document={querySelector:$,body:{classList:{add(){},remove(){},toggle(){}}},addEventListener(name,fn){if(name!=='click'||!events.click)events[name]=fn},removeEventListener(name){delete events[name]}}
function $(id){
 return elements[id]??={id,clientWidth:1120,style:{setProperty(){}},classList:{toggle(){}},scrollTop:0,
  remove(){},insertAdjacentHTML(){},replaceChildren(){},querySelector(key){return $(id+key)},setAttribute(){},closest(){},focus(){document.activeElement=this}}
}
const rows=Array.from({length:94},(_,i)=>({id:String(i),title:'材料 '+i,kind:'论文',subject:'记忆',state:'收件箱',at:'2026-01-01'}))
let debounce,poll,channel={}
const env=vm.createContext({document,$,URL,busy:false,matchMedia:()=>({matches:false}),desktopState(){},
 Board:{knowledgeSession:()=>'',knowledgeLive:()=>false,knowledgeCodex:()=>false},html:String,options:()=>'',Review:{stamp:()=>'',ico:()=>''},clearTimeout(){},
 setTimeout(fn,ms){if(ms===180)debounce=fn;if(ms===900)poll=fn},
 localStorage:{getItem:()=>null,setItem(){}},toast:assert.fail,
 async api(op,data){
  if(op==='knowledgePoll')return channel
  if(op==='knowledgeList'){requests.push(data.q);return {rows}}
  if(op==='knowledgeStatus'||op==='knowledgeEnter')return {results:[]}
  assert.fail(op)
 }})
vm.runInContext(fs.readFileSync(require.resolve('./knowledge_desk.js'),'utf8'),env)
vm.runInContext(fs.readFileSync(require.resolve('./knowledge_repository.js'),'utf8'),env)
vm.runInContext(fs.readFileSync(require.resolve('./knowledge_region.js'),'utf8'),env)
vm.runInContext(fs.readFileSync(require.resolve('./knowledge_reading.js'),'utf8'),env)
vm.runInContext(fs.readFileSync(require.resolve('./knowledge_editor.js'),'utf8'),env)
vm.runInContext(fs.readFileSync(require.resolve('./knowledge_organize.js'),'utf8'),env)
vm.runInContext(fs.readFileSync(require.resolve('./knowledge_removal.js'),'utf8'),env)
const reader=vm.runInContext(fs.readFileSync(require.resolve('./knowledge.js'),'utf8')+'\nKnowledge',env)
function click(kn,value='',folder=''){events.click({target:{closest:()=>({dataset:{kn,value,folder},closest:()=>$('knItems')})}})}
function count(key){return ($(key).innerHTML.match(/data-kn="read"/g)||[]).length}
async function dragShelf(org){
 const x={tab:'主题',tree:new Set(),order:new Map(),orderEpoch:0}
 const cl={add(){},remove(){}},log=[]
 const src={dataset:{kn:'read'},classList:cl,closest(){return this}}
 const head={getBoundingClientRect:()=>({top:20,height:36}),querySelector:()=>({textContent:'课程'})}
 const unit={dataset:{koParent:'课程库',koKey:'d:课程'},firstElementChild:head,classList:cl,
   getBoundingClientRect:()=>({bottom:56})}
 const hit={closest:q=>q==='.ko-unit'?unit:q.includes('branch')?{dataset:{value:'课程库 / 课程'},classList:cl}:null}
 const pane=$('knItems')
 const before={...env}
 pane.getBoundingClientRect=()=>({left:0,right:210,top:1,bottom:500})
 $('knShelf').classList=cl
 let undo
 $('notice').append=b=>{undo=b}
 document.elementFromPoint=()=>hit
 document.createElement=()=>({style:{},remove(){}})
 document.body.append=()=>{}
 Object.assign(env,{window:{addEventListener(){},removeEventListener(){}},innerWidth:1024,innerHeight:800,
    requestAnimationFrame(){},cancelAnimationFrame(){},toast(){}})
 const handler=org.connect(x,{active:()=>true,shelf(){},from:()=>({folder:'课程库',id:'b'}),
   selection:t=>[t],closeMenu(){},call:async(x,op,req)=>{
     log.push([op,req])
     return {order:req.restore||['i:b','d:课程'],undo:[]}
   }})
 const e={pointerId:2,isPrimary:true,button:0,clientX:50,clientY:120,target:src,preventDefault(){}}
 const drag=y=>{
   pane.onpointerdown(e)
   events.pointermove({...e,clientY:y})
 }
 drag(22)
 handler.cancel()
 assert.equal(events.pointerup,undefined)
 assert.equal(log.length,0)
 drag(22)
 events.pointerup({...e,clientY:22})
 assert.equal(await org.flush(),true)
 const [op,req]=log[0]
 assert.equal(op,'Reorder')
 assert.equal(req.folder,'课程库')
 assert.deepEqual([...req.keys],['i:b'])
 assert.equal(req.anchor,'d:课程')
 assert.equal(req.side,'before')
 assert.deepEqual(x.order.get('课程库'),['i:b','d:课程'])
 undo.onclick()
 await org.flush()
 assert.deepEqual(x.order.get('课程库'),[])
 handler.stop()
 Object.assign(env,before)
}
async function repository(){
 const repo=vm.runInContext('KnowledgeRepo',env)
 const fakeImg=()=>({classList:{add(){},remove(){}},isConnected:true})
 const a=fakeImg(),b=fakeImg(),c=fakeImg(),ops=[]
 const url='https://example.org/image.png'
 await repo.loadArt({isConnected:true},[{el:a,target:{external:url}},{el:b,target:{external:url}},{el:c,target:{node:{id:2}}}],async(op,params)=>{
   ops.push(op)
   if(op==='RepoImages')return {images:{2:'data:local'}}
   assert.equal(params.url,url)
   return {image:'data:remote',url}
 })
 assert.deepEqual(ops.sort(),['RepoExternal','RepoImages'])
 assert.equal(a.src,b.src)
 assert.equal(a.src,'data:remote')
 assert.equal(c.src,'data:local')
 const paths=['README.md','课程/2 观测.md','课程/10 动作.md','a.png','课程/图/图表.svg','课程/<button>.md']
 const idx=repo.index({paths,dirs:['课程','课程/图','空目录']})
 const folder=idx.byPath.get('课程'),chapter=idx.nodes.get(2)
 assert.equal(idx.root.cover.id,1)
 assert.equal(idx.byPath.get('课程/图/图表.svg').parent.parent,folder)
 assert.equal(idx.byPath.get('空目录').children.length,0)
 const st={idx,open:new Set(),limit:100,query:''}
 const tree=()=>repo.entries(st,2,'id:1','测试')
 assert.doesNotMatch(tree(),/观测/)
 st.open.add(folder.id)
 assert.match(tree(),/chosen.*2 观测.md.*10 动作.md/)
 assert.doesNotMatch(tree(),/<button>\.md/)
 st.query='图 svg'
 assert.match(tree(),/图表\.svg/)
 assert.doesNotMatch(tree(),/README/)
 const link=target=>repo.resolve(idx,chapter,target,{url:'https://github.com/a/b',origin:{sha:'f'.repeat(40)}})
 for(const s of ['../a.png','/a.png?raw=1','https://github.com/a/b/blob/main/a.png','https://raw.githubusercontent.com/a/b/master/a.png']){
   assert.equal(link(s).node.id,4)
 }
 for(const s of ['../../a.png','..%2f..%2fa.png','file:///a.png','javascript:evil()','//example.org','%00','%xx','https://u:p@example.org/file']){
   assert.equal(link(s),null)
 }
 assert.equal(link('https://example.org/a.png').external,'https://example.org/a.png')
 assert.equal(link('#段落').node,chapter)
 assert.equal(link('10%20动作.md#%E8%AF%BE').anchor,'课')
 assert.equal(link('10%20动作.md#段落').node.id,3)
 const x={folder:'测试'},r={id:'abc',title:'test/guide',version:1,repoVersion:1}
 let opened
 const reader=repo.create(x,{active:()=>true,call:async()=>({paths}),shelf(){},read:(x,id,opts)=>opened=opts})
 assert.match(reader.row(r,x.folder),/repoToggle/)
 await reader.action('repoToggle','abc:1',x.folder)
 assert.match(reader.row(r,x.folder),/README.md/)
 await reader.action('repoGo','abc:1:3',x.folder)
 assert.equal(opened.repoNode,3)
 assert.equal(opened.repoVersion,1)
 await reader.action('repoToggle','abc:1',x.folder)
 assert.doesNotMatch(reader.row(r,x.folder),/README.md/)
 const md=require('./vendor/marked.min.js')
 const code=require('./vendor/highlight.min.js')
 const result=md.parse('![配图](../a.png)\n\n|输入|输出|\n|---|---:|\n|**图像**|1|\n\n~~~python\ndef run(x):\n\n    return x\n~~~')
 assert.match(result,/<img src="\.\.\/a.png"/)
 assert.match(result,/<table>[\s\S]*<strong>图像<\/strong>/)
 assert.match(result,/language-python[^>]*>def run\(x\):\n\n    return x/)
 assert.match(code.highlight('def run(x): pass',{language:'python'}).value,/hljs-keyword/)
}
function regions(){
 const region=vm.runInContext('KnowledgeRegion',env)
 const rect={left:20,top:30,width:400,height:200,right:420,bottom:230}
 const bounds=(a,b,band)=>Array.from(region.box(rect,a,b,band))
 assert.deepEqual(bounds({x:320,y:130},{x:120,y:80}),[.25,.25,.75,.5])
 assert.deepEqual(bounds({x:-50,y:-10},{x:650,y:500},[.25,.75]),[0,.25,1,.75])
 const draw=[],control={},src={naturalWidth:1600,naturalHeight:1200,alt:'图'}
 const canvas={isConnected:true,dataset:{},getBoundingClientRect:()=>rect,matches:()=>true,closest:()=>null,setPointerCapture(){}}
 region.bind(canvas,{img:src,source:'ref',version:1,page:4,band:[.25,.75]})
 env.crypto={randomUUID:()=> 'a'.repeat(36)}
 env.window={addEventListener(){},removeEventListener(){}}
 env.ResizeObserver=class{observe(){}disconnect(){}}
 document.createElement=name=>name==='canvas'?{getContext:()=>({fillRect(){},strokeRect(){},drawImage(...args){draw.push(args)}}),
   toDataURL:()=> 'data:image/jpeg;base64,AA=='}:{style:{},remove(){}}
 document.getSelection=()=>null
 $('knPage').getBoundingClientRect=()=>rect
 $('kn').append=()=>{}
 const area=region.create({choose:p=>control.result=p,available:()=>true})
 const at=(x,y)=>({target:canvas,pointerId:2,button:0,clientX:x,clientY:y,preventDefault(){}})
 area.begin(at(320,130));area.finish(at(120,80))
 assert.equal(draw.length,2)
 assert.deepEqual(draw[0].slice(0,5),[src,0,0,1600,1200])
 assert.deepEqual(draw[1].slice(0,5),[src,400,450,800,150])
 assert.equal(control.result.region.page,4)
 assert.equal(control.result.region.source,'ref')
 assert.equal(control.result.frames.length,2)
 let prevented=false
 area.click({target:canvas,preventDefault(){prevented=true},stopImmediatePropagation(){}})
 assert.ok(prevented)
 area.clear()
 area.begin(at(100,100));area.finish(at(101,102))
 assert.equal(draw.length,2)
}
async function follow(){
 const reading=vm.runInContext('KnowledgeReading',env)
 const sent=[],file={path:'mnist/main.py',file:6,text:'🐍\ncall(x)\ncall(x)'}
 const doc={id:'k',rev:1,version:1,state:'研读中',versions:[{title:'仓库',origin:{archive:'zip'}}]}
 const x={zone:true,folder:'测试',doc,v:1,repo:{current:()=>file}}
 let sid='first'
 env.Board={knowledgeSession:()=>sid,knowledgeLive:()=>true,knowledgeCodex:()=>sid==='codex-knowledge'}
 const body=$('knBody')
 body.contains=node=>node===start
 const code={textContent:file.text,contains:()=>true}
 const start={nodeType:1,closest:q=>q==='pre code'?code:null}
 const range={startContainer:start,endContainer:start,cloneContents:()=>({querySelectorAll:()=>[]}),toString:()=>'call(x)'}
 const sel={rangeCount:1,isCollapsed:false,getRangeAt:()=>range,toString:()=>'call(x)'}
 document.getSelection=()=>sel
 document.createRange=()=>({selectNodeContents(){},setEnd(){},toString:()=>'🐍\ncall(x)\n'})
 $('kdPreview').hidden=true
 const link=reading.connect(x,{active:()=>true,call:async(_,op,d)=>{
   assert.equal(op,'Reading')
   sent.push(d)
   return {linked:true}
 }})
 const latest=()=>sent.at(-1).reading
 link.sync()
 assert.equal(latest().file,6)
 assert.equal(latest().quote,undefined)
 events.pointerdown({target:start})
 events.selectionchange()
 assert.equal(sent.length,1)
 events.pointerup()
 assert.equal(latest().offset,10)
 assert.equal($('kdScope').textContent,'已选 · 第 3 行')
 assert.equal($('kdSelected').hidden,false)
 assert.equal($('kdSelected').querySelector('[data-kn=studySelected]').hidden,true)
 assert.equal($('kdSelected').querySelector('[data-kn=noteSelected]').hidden,true)
 sel.isCollapsed=true
 events.selectionchange()
 link.sync()
 assert.equal(latest().quote,'call(x)')
 $('kdClear').onclick()
 assert.equal($('kdSelected').hidden,true)
 assert.equal(latest().quote,undefined)
 sel.isCollapsed=false
 events.selectionchange()
 file.file=7
 link.sync()
 assert.equal(latest().file,7)
 assert.equal(latest().quote,undefined)
 events.selectionchange()
 sid='second';link.sync()
 assert.equal(latest().quote,undefined)
 $('kdFollow').onclick()
 assert.equal(latest(),null)
 events.selectionchange()
 assert.equal(latest(),null)
 $('kdFollow').onclick()
 assert.equal(latest().quote,undefined)
 $('kdPreview').hidden=false;link.sync()
 assert.equal(latest(),null)
 $('kdPreview').hidden=true
 x.doc.version=2;link.sync()
 assert.equal(latest(),null)
 x.doc.version=1;link.sync()
 assert.equal(latest().id,'k')
 range.endContainer={}
 assert.equal(reading.selected(body,file,sel),null)
 range.endContainer=start
 range.toString=()=>'🐍'.repeat(7000)
 assert.equal(Array.from(reading.selected(body,file,sel).quote).length,6000)
 sid='codex-knowledge'
 link.sync()
 assert.equal(latest(),null)
 assert.equal(sent.at(-1).session,'second')
 const calls=sent.length
 events.selectionchange()
 assert.equal(Array.from(link.snapshot().quote).length,6000)
 assert.equal(sent.length,calls)
 $('kdFollow').onclick()
 assert.equal(link.snapshot(),null)
 assert.equal($('kdSelected').hidden,true)
 $('kdFollow').onclick()
 assert.equal(link.snapshot().quote,undefined)
 sid='third'
 link.sync()
 assert.equal(latest().quote,undefined)
 const field=$('kwText')
 x.doc={id:'handwritten',version:1,rev:4,versions:[{title:'文章'}]}
 body.dataset={view:'edit',draft:'no'}
 field.focus()
 Object.assign(field,{value:'🙂 \n中文  ',selectionStart:2,selectionEnd:7})
 link.sync();events.selectionchange()
 assert.equal(latest().quote,'中文')
 assert.equal(latest().offset,3)
 body.dataset.draft='yes'
 field.value='不应发送的本地草稿'
 link.sync();events.selectionchange()
 assert.equal(latest(),null)
 assert.equal($('kdScope').textContent,'草稿未关联')
 assert.equal($('kdSelected').hidden,true)
 assert.doesNotMatch(JSON.stringify(sent),/不应发送/)
 body.dataset.draft='no';link.sync()
 assert.equal(latest().id,'handwritten')
 assert.equal(latest().quote,undefined)
 x.doc=null
 link.sync()
 assert.equal(latest(),null)
 assert.equal(sent.at(-1).folder,'测试')
 x.folder='另一目录'
 link.sync()
 assert.equal(sent.at(-1).folder,'另一目录')
 link.close()
 assert.equal(latest(),null)
 assert.equal(sent.at(-1).folder,'')
 assert.equal(events.selectionchange,undefined)
 assert.ok(sent.every((s,i)=>!i||sent[i-1].stamp<s.stamp))
}
async function writeArticle(){
 const editor=vm.runInContext('KnowledgeEditor',env)
 assert.equal(editor.link('javascript:alert(1)'),null)
 assert.equal(editor.link('https://user@example.org/page'),null)
 assert.equal(editor.link('https://example.org/page').external,'https://example.org/page')
 const cache=new Map(),calls=[],notices=[]
 env.localStorage={getItem:k=>cache.get(k)||null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)}
 env.toast=s=>notices.push(s)
 const x={zone:'practice',v:1,doc:{id:'doc',version:1,rev:4,versions:[{body:''}]},reading:{sync(){}}}
 let fail=true,saved
 const mount=()=>editor.mount(x,{active:()=>true,call:async(_,op,data)=>{
   calls.push({op,data})
   if(fail)throw Error('保存失败')
   return {version:2}
 },committed:res=>{saved=res}})
 const body=$('knBody'),field=$('kwText')
 field.isConnected=true
 const change=text=>{field.value=text;field.oninput()}
 const text='    第一行  \n\n# 下一段\n'
 mount()
 assert.equal($('kwSave').disabled,true)
 change(text)
 assert.equal(body.dataset.draft,'yes')
 assert.equal(calls.length,0)
 x.zone='formal';mount()
 assert.equal(field.value,'')
 x.zone='practice'
 const first=mount()
 assert.equal(field.value,text)
 assert.equal(await first.save(),false)
 assert.equal(notices.pop(),'保存失败')
 assert.equal(field.readOnly,false)
 assert.equal(cache.size,1)
 const again=mount()
 assert.equal(field.value,text)
 fail=false
 field.onkeydown({key:'s',metaKey:true,preventDefault(){}})
 await Promise.all([again.save(),editor.flush()])
 assert.equal(calls.length,2)
 assert.equal(saved.version,2)
 assert.equal(cache.size,0)
 assert.equal(calls[1].op,'Update')
 assert.deepEqual(JSON.parse(JSON.stringify(calls[1].data)),{id:'doc',rev:4,patch:{body:text}})
 x.doc={...x.doc,version:2,rev:5,versions:[{body:''},{body:text}]};x.v=2
 mount();change('a'.repeat(100001))
 assert.equal($('kwSave').disabled,true)
 env.confirm=()=>false
 $('kwDiscard').onclick()
 assert.equal(cache.size,1)
 env.confirm=()=>true
 $('kwDiscard').onclick()
 assert.equal(field.value,text)
 assert.equal(cache.size,0)
 env.localStorage.setItem=()=>{throw Error('缓存已满')}
 change('暂存在内存')
 assert.ok(editor.atRisk())
 assert.ok(editor.hasDraft('practice','doc'))
 assert.ok(!editor.hasDraft('formal','doc'))
 mount()
 assert.equal(field.value,'暂存在内存')
 $('kwDiscard').onclick()
 assert.equal(editor.atRisk(),false)
}
async function verify(){
 const desk=vm.runInContext('KnowledgeDesk',env)
 env.Review.markdown=s=>s
 assert.equal(desk.positionLabel({length:2,locators:['s1','s2','s3','s5','s7','s8']}),'第 1–3、5、7–8 段 · 2 字（含定位）')
 assert.equal(desk.positionLabel({length:2,locators:['p2','f1','p14','t2']}),'第 2、14 页 · 2 字（含定位）')
 assert.equal(desk.markdown('# 世界模型\n\n## 证据','世界模型（约400字）'),'## 证据')
 env.html=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const graph='## 流程图｜两次测量\n\n| 阶段 | 记录 | 依据 |\n|---|---|---|\n| 初测 | <img src=x> | [1:s2] |\n| 复核 | **复测** | [1:s4] |'
 for(const name of ['流程图','时间线','结构图','对照图']){
   const rendered=desk.markdown(graph.replace('流程图',name),'观察笔记')
   assert.ok(rendered.includes('data-kind="'+name+'"'))
   assert.equal(rendered.match(/<li>/g).length,2)
   assert.match(rendered,/两次测量.*&lt;img src=x&gt;.*\[1:s2\].*复测.*\[1:s4\]/)
   assert.doesNotMatch(rendered,/<img|<script|<table/)
 }
 // Preserve raw notes, ordinary tables and incomplete diagrams without inferring missing data.
 assert.match(desk.markdown(graph),/kd-table/)
 const cells='| 选择 | 依据 |\n|---|---|\n| A \\| B | <input> |'
 const chatTable=desk.markdown(cells,'',s=>'<b>'+env.html(s)+'</b>')
 assert.match(chatTable,/<td><b>A \| B<\/b><\/td><td><b>&lt;input&gt;<\/b><\/td>/)
 assert.doesNotMatch(desk.markdown(graph,'笔记',()=>'<input>'),/<input>/)
 assert.match(desk.markdown(graph.replace('流程图｜',''),'观察笔记'),/kd-table/)
 assert.match(desk.markdown(graph.replace('| 复核 |','|'),'观察笔记'),/kd-table.*复测/)
 assert.doesNotMatch(desk.markdown('```md\n'+graph+'\n```','观察笔记'),/kd-map|kd-table/)
 assert.equal(desk.markdown(graph+'\n\n'+graph,'观察笔记').match(/<figure /g).length,2)
 await repository()
 const result=desk.projectMarkup('<img src="https://example.org"><table><tr><th colspan="2">Grasp</th></tr><tr><td onclick="run()">60%</td><td><script>unsafe</script></td></tr></table>')
 assert.match(result,/<th colspan="2">Grasp<\/th>/)
 assert.doesNotMatch(result,/<script|<img|onclick|example.org/)
 assert.match(result,/60%/)
 const review=desk.reviews({sources:[{id:'source',version:1}],anchors:{'1:t2':{unit:14,label:'表 2'}},
   audit:{summary:'核实',statisticalNote:'本轮未运行统计检验',model:'DSH',at:'2026-12-25T10:00',sheets:[{source:1,page:14}],parts:1,totalPages:1,
   issues:[{kind:'数字错误',line:4,mark:'[1:t2]',quote:'<script>bad</script>',fix:'15/20',reason:'样本量'}]}},
   (action,label,icon,key)=>action+key)
 assert.match(review,/sheetsource:1:14/)
 assert.match(review,/本轮未运行统计检验/)
 assert.match(review,/sourcesource:1:14/)
 assert.doesNotMatch(review,/<script>/)
 env.html=String
 assert.equal(desk.markdown('# 分析\n原文','世界模型'),'# 分析\n原文')
 assert.equal(desk.contains({subject:'A',also:['B / C']},'B'),true)
 assert.equal(desk.contains({subject:'AB'},'A'),false)
 assert.match(desk.tree({folders:[{path:'世界模型'}],tree:new Set()},[],()=>''),/世界模型.*<small>0/)

 reader.open('practice',{chat:()=>false})
 await new Promise(resolve=>setImmediate(resolve))
 assert.match($('knItems').innerHTML,/记忆/)
 for(const label of ['搜索 · GitHub','读取 · www.cs.cornell.edu']){
   channel={progress:{label,public:true,seconds:2}}
   await poll()
   assert.equal($('kdLookup').textContent,label)
   assert.equal($('kdDecision').hidden,true)
   assert.equal($('kdNotice').hidden,true)
 }
 for(const label of ['读图 · 第 2 页','独立复核']){
   channel={progress:{label,public:false,seconds:64}}
   await poll()
   assert.equal($('kdLookup').textContent,label+' · 1:04')
   assert.equal($('kdDecision').hidden,true)
   assert.equal($('kdNotice').hidden,true)
 }
 channel={recent:[{title:'OpenVLA',version:1,length:35877,locators:Array.from({length:141},(_,i)=>'s'+(i+4))}]}
 await poll()
 assert.equal($('kdLookup').textContent,'已读 · 第 4–144 段')
 assert.match($('kdLookup').title,/OpenVLA · v1 · 第 4–144 段 · 35877 字/)
 assert.equal($('kdDecision').hidden,true)
 assert.equal($('kdNotice').hidden,true)
 channel={pending:{action:'collect',token:'repo',plan:'只保存',folder:'具身智能',data:{
   url:'https://github.com/a/b',title:'a/b',author:'a',locator:'ZIP',coverage:'仓库快照',body:'<script>unsafe</script>',
   origin:{archive:'d'.repeat(64),sha:'f'.repeat(40),bytes:2100000,files:74,license:'MIT'}}}}
 env.html=s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;')
 await poll()
 assert.match($('kdDecision').innerHTML,/74 个文件.*确认保存仓库/)
 assert.doesNotMatch($('kdDecision').innerHTML,/<script>|生成报告/)
 for(const action of ['renameFolder','moveFolder']){
   channel={pending:{action,token:action,plan:'整理文件夹',folder:'新目录',origin:'<旧目录>',changes:[{id:'123',rev:2}],
     tracks:1,removed:2,subfolders:3}}
   await poll()
   assert.match($('kdDecision').innerHTML,/新目录.*&lt;旧目录&gt;.*3 个子目录、1 份资料、1 条跟踪规则.*2 条恢复路径/)
   assert.match($('kdDecision').innerHTML,action==='renameFolder'?/确认重命名文件夹/:/确认移动文件夹/)
 }
 channel={pending:{action:'editNote',token:'note',note:true,id:'n',title:'修改内容',folder:'目录',version:2,
   plan:'修改文档',locations:['目录','共享'],before:'前言\n要改的行\n结尾',body:'前言\n<script>改后</script>\n结尾'}}
 await poll()
 assert.match($('kdDecision').innerHTML,/修改内容.*保留历史版本.*同步更新到 目录、共享.*核对改动与全文.*确认改写正文/)
 assert.match($('kdPreview').innerHTML,/第 2 行起.*<del>要改的行<.del>.*&lt;script&gt;改后/)
 assert.doesNotMatch($('kdPreview').innerHTML,/<script>/)
 const oldGet=env.localStorage.getItem,warnings=[]
 env.localStorage.getItem=k=>k==='symbio.markdown.v1.practice.n'?JSON.stringify({text:'尚未保存',base:2}):null
 env.toast=s=>warnings.push(s)
 click('approve','note')
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal($('kdPreview').hidden,true)
 assert.match(warnings.pop(),/未保存的修改/)
 assert.doesNotMatch($('kdDecision').innerHTML,/尚未保存/)
 env.toast=assert.fail
 env.localStorage.getItem=oldGet
 channel={pending:{action:'createNote',token:'newDoc',note:true,title:'新文档',folder:'目录',plan:'建文档',body:'正文'}}
 await poll()
 assert.match($('kdDecision').innerHTML,/新建可编辑文档.*确认新建 Markdown 文档/)
 assert.match($('kdPreview').innerHTML,/新文档.*保存后的 Markdown 全文.*正文/)
 env.html=String
 channel={pending:{action:'delete',token:'batch',plan:'按目录删除',folder:'课程',changes:[
   {title:'私有',kind:'文章',version:1,remaining:[]},{title:'共用',kind:'文章',version:2,remaining:['其他']}]}}
 await poll()
 assert.match($('kdDecision').innerHTML,/共 2 篇.*私有.*移入回收站.*共用.*仍保留在 其他.*确认从目录删除/)
 assert.match($('kdDecision').innerHTML,/拒绝并停止/)
 channel={pending:{action:'collect',token:'check',plan:'公开课程',folder:'课程',data:{
   title:'Robot Learning',url:'https://example.org/course',body:'课程正文',author:'大学',locator:'首页',coverage:'网页正文'}}}
 await poll()
 assert.equal($('kdLookup').textContent,'')
 assert.equal($('kdDecision').hidden,false)
 assert.match($('kdDecision').innerHTML,/确认收录这一篇/)
 assert.doesNotMatch($('kdDecision').innerHTML,/允许访问|允许联网搜索/)
 channel={}
 await poll()
 assert.equal($('kdDecision').hidden,true)
 click('branch','记忆')
 assert.equal(count('knItems'),94)
 $('kn').getBoundingClientRect=()=>({left:0,top:0,width:1100,height:800})
 const context=dataset=>{
   $('knItems').oncontextmenu({target:{closest:()=>({dataset})},clientX:5,clientY:5,preventDefault(){}})
   return $('knShelfMenu').innerHTML
 }
 assert.match(context({kn:'branch',value:'记忆'}),/newMarkdown.*newChild/)
 assert.match(context({kn:'branch',value:'一 / 二 / 三 / 四 / 五 / 六'}),/newChild" disabled/)
 assert.doesNotMatch(context({kn:'read',value:'3',folder:'记忆'}),/newMarkdown|newChild/)
 events.keydown({target:$('knShelfMenu'),key:'Escape',preventDefault(){}})
 click('batchStart')
 assert.equal($('knGroupHead').hidden,true)
 assert.match($('knBatch').innerHTML,/已选 0 项/)
 assert.equal(($('knItems').innerHTML.match(/role="checkbox"/g)||[]).length,95)
 click('read','3')
 assert.match($('knBatch').innerHTML,/已选 1 项/)
 click('read','5')
 assert.match($('knBatch').innerHTML,/已选 2 项/)
 assert.match($('knBatch').innerHTML,/data-kn="batchMove"/)
 click('pick','','记忆')
 assert.match($('knBatch').innerHTML,/已选 1 项/)
 assert.equal(($('knItems').innerHTML.match(/aria-checked="true"/g)||[]).length,95)
 click('batchClear')
 assert.match($('knBatch').innerHTML,/已选 0 项/)
 click('batchCancel')
 assert.equal($('knGroupHead').hidden,false)
 assert.doesNotMatch($('knItems').innerHTML,/role="checkbox"/)
 const org=vm.runInContext('KnowledgeOrganize',env)
 const deskTree=vm.runInContext('KnowledgeDesk.tree',env)
 const items=[{id:'shared',subject:'A',also:['B']},{id:'repo',repoVersion:1,subject:'A'},
              {id:'new',subject:'A'},{id:'other',subject:'B'}]
 const model={folders:[{path:'A / 子'},{path:'B'}],tree:new Set(['A','B']),
   order:new Map([['',['d:B','d:A']],['A',['i:shared','d:子','i:repo']],['B',['i:other','i:shared']]])}
 const renderTree=rows=>[...deskTree(model,rows,r=>r.id).matchAll(/data-ko-key="([^"]+)"/g)].map(m=>m[1])
 assert.deepEqual(renderTree(items),['d:B','i:other','i:shared','d:A','i:shared','d:子','i:repo','i:new'])
 assert.deepEqual(renderTree(items.slice(1)),['d:B','i:other','d:A','d:子','i:repo','i:new'])
 const catalog=vm.runInContext('KnowledgeDesk.catalog',env)
 const shared={id:'shared',subject:'A / 子',also:['A','B','B']}
 const [b,a]=catalog([...model.folders,{path:'A / 空'}],[shared],model.order)
 assert.deepEqual([b.path,b.count,a.path,a.count],['B',1,'A',1])
 assert.equal(a.children[0].file,shared)
 assert.equal(a.children[1].path,'A / 子')
 assert.equal(a.children[2].count,0)
 assert.equal(org.edge(false,8,40,32),'before')
 assert.equal(org.edge(false,29,40,11),'after')
 assert.equal(org.edge(true,5,36,131),'before')
 assert.equal(org.edge(true,18,36,118),null)
 assert.equal(org.edge(true,32,36,104),'after')
 assert.equal(org.edge(true,80,36,56),null)
 assert.equal(org.edge(true,133,36,3),'after')
 const group=org.sortable([{folder:'A / 子'},{folder:'A',id:'repo'}])
 assert.equal(group.folder,'A')
 assert.deepEqual([...group.keys],['d:子','i:repo'])
 assert.equal(org.sortable([{folder:'A'},{folder:'B'}]).folder,'')
 const selected=[{folder:'课程'},{folder:'笔记',id:'a'}]
 assert.equal(org.sortable(selected),undefined)
 assert.match(org.blocked(selected,''),/仅文件夹/)
 assert.match(org.blocked(selected,'课程 / 子目录'),/不能移入/)
 assert.equal(org.blocked(selected,'课程二'),'')
 assert.equal(org.blocked([{folder:'课程 / 子目录'}],''),'')
 assert.match(org.blocked([{folder:'课程 / 子目录'}],'课程'),/当前位置/)
 const validMove=org.choices({entries:[{folder:'课程 / AI',title:'AI',extraDepth:1,extraLength:5}],
   destinations:['课程','课程 / AI','归档','归档 / ai','空目录']})
 assert.match(validMove('归档'),/同名/)
 assert.match(validMove('一 / 二 / 三 / 四 / 五'),/六层/)
 assert.match(validMove('长'.repeat(75)),/过长/)
 assert.equal(validMove('空目录'),'')
 const moved={moves:[['课程','归档 / 课程']],items:selected.slice(1),destination:'归档'}
 assert.equal(org.location('课程 / 子目录',moved),'归档 / 课程 / 子目录')
 assert.equal(org.location('课程二',moved),'课程二')
 assert.equal(org.location('笔记',moved,'a'),'归档')
 assert.equal(org.location('笔记',moved,'b'),'笔记')
 const removal=vm.runInContext('KnowledgeRemoval',env)
 assert.ok(removal.within('A / B','A'))
 assert.ok(!removal.within('AB','A'))
 env.html=s=>String(s).replaceAll('<','&lt;')
 const confirm=removal.summary({groups:[{folder:'组',paths:['组','组 / 课'],tracks:{}}],
   changes:[{title:'<script>',version:1,remove:['组'],remaining:['其他目录'],repo:true}]})
 assert.match(confirm,/仅移除目录引用/)
 assert.match(confirm,/仍保留在　其他目录/)
 assert.match(confirm,/1 个子目录/)
 assert.doesNotMatch(confirm,/<script>/)
 env.html=String
 click('tab','全部')
 assert.equal(count('knItems'),40)
 $('knPage').scrollTop=237
 click('more')
 assert.equal(count('knPage'),80)
 assert.equal($('knPage').scrollTop,237)
 click('more')
 assert.equal(count('knItems'),94)
 assert.doesNotMatch($('knPage').innerHTML,/data-kn="more"/)
 click('tab','最近')
 assert.equal(count('knItems'),30)
 assert.equal(count('knPage'),30)
 const input=$('knQuery')
 input.value='jiyi'
 input.oninput({isComposing:true})
 assert.equal(debounce,undefined)
 input.value='记忆'
 input.oncompositionend({})
 await debounce()
 assert.deepEqual(requests,['','记忆'])
 assert.equal(count('knPage'),40)
 const first=$('first')
 $('knItems').querySelectorAll=()=>[first]
 input.focus()
 events.keydown({target:input,key:'ArrowDown',isComposing:true})
 assert.equal(document.activeElement,input)
 events.keydown({target:input,key:'ArrowDown',preventDefault(){}})
 assert.equal(document.activeElement,first)
 reader.close()
 await dragShelf(org)
 regions()
 await follow()
 await writeArticle()
 console.log('OK: folder creation menu, Markdown drafts, save retries, draft privacy, mixed shelf order, drop zones, selection, session binding, clear/pause, repository folders, chapter links, Markdown, nonblocking research and reading, save consent, paging, scroll position, recent items, IME search and keyboard navigation')
}
verify().catch(err=>{console.error(err);process.exitCode=1})
