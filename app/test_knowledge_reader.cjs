'use strict'
// Exercise the real reader's event handlers without a network, model or WebKit.
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const events={},elements={},requests=[]
const document={querySelector:$,body:{classList:{add(){},remove(){},toggle(){}}},addEventListener(name,fn){events[name]=fn}}
function $(id){
 return elements[id]??={id,clientWidth:1120,style:{setProperty(){}},classList:{},scrollTop:0,
  remove(){},insertAdjacentHTML(){},replaceChildren(){},querySelector(key){return $(id+key)},setAttribute(){},closest(){},focus(){document.activeElement=this}}
}
const rows=Array.from({length:94},(_,i)=>({id:String(i),title:'材料 '+i,kind:'论文',subject:'记忆',state:'收件箱',at:'2026-01-01'}))
let debounce,poll,channel={}
const env=vm.createContext({document,$,busy:false,matchMedia:()=>({matches:false}),desktopState(){},
 Board:{knowledgeSession:()=>''},html:String,options:()=>'',Review:{stamp:()=>'',ico:()=>''},clearTimeout(){},
 setTimeout(fn,ms){if(ms===180)debounce=fn;if(ms===900)poll=fn},
 localStorage:{getItem:()=>null,setItem(){}},toast:assert.fail,
 async api(op,data){
  if(op==='knowledgePoll')return channel
  if(op==='knowledgeList'){requests.push(data.q);return {rows}}
  if(op==='knowledgeStatus'||op==='knowledgeEnter')return {results:[]}
  assert.fail(op)
 }})
vm.runInContext(fs.readFileSync(require.resolve('./knowledge_desk.js'),'utf8'),env)
const reader=vm.runInContext(fs.readFileSync(require.resolve('./knowledge.js'),'utf8')+'\nKnowledge',env)
function click(kn,value=''){events.click({target:{closest:()=>({dataset:{kn,value}})}})}
function count(key){return ($(key).innerHTML.match(/data-kn="read"/g)||[]).length}
async function verify(){
 const desk=vm.runInContext('KnowledgeDesk',env)
 env.Review.markdown=s=>s
 assert.equal(desk.positionLabel({length:2,locators:['s1','s2','s3','s5','s7','s8']}),'第 1–3、5、7–8 段 · 2 字（含定位）')
 assert.equal(desk.positionLabel({length:2,locators:['p2','f1','p14','t2']}),'第 2、14 页 · 2 字（含定位）')
 assert.equal(desk.markdown('# 世界模型\n\n## 证据','世界模型（约400字）'),'## 证据')
 env.html=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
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
 console.log('OK: nonblocking research and reading, save consent, paging, scroll position, recent items, IME search and keyboard navigation')
}
verify().catch(err=>{console.error(err);process.exitCode=1})
