'use strict'
// Use the real registration and event handlers without a model, server or live library.
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const listeners={},views=[]
function element(){
 const handlers={}
 return {
   dataset:{},style:{setProperty(){}},replaceChildren(){},querySelector(){return null},
   attachShadow(){const view=element();views.push(view);return view},
   addEventListener(name,callback,options){
     handlers[name]=callback
     options?.signal?.addEventListener('abort',()=>delete handlers[name])
   },
   fire(name,key,value=''){
     const target={dataset:{do:key},value,closest:()=>target}
     handlers[name]?.({target})
   }
 }
}
const host={...element(),clientWidth:1340,getBoundingClientRect:()=>({top:0})}
const document={documentElement:element(),createElement:element,getElementById:()=>host,
 addEventListener(key,handler){listeners[key]=handler}}
const env=vm.createContext({document,AbortController,MutationObserver:class {observe(){}disconnect(){}},ResizeObserver:class {observe(){}disconnect(){}},
 window:{scrollY:0},scene:'read',practice:true,busy:false,leave:()=>true,home:()=>open()})
vm.runInContext(fs.readFileSync(require.resolve('./books/design/offline.js'),'utf8'),env)
const sample=vm.runInContext('BookSample.request',env)
const requests=[]
// Compare the file-only sample against the real handlers for each request in this flow.
function checkSample(){
 const {execFileSync}=require('node:child_process')
 const output=execFileSync('python3',['-B','-c',`
import json, sys, books
results = [books.ACTIONS[r['op']](dict(r['body'], practice=r['practice']))
           for r in json.load(sys.stdin)]
json.dump(results, sys.stdout)
`],{cwd:__dirname,input:JSON.stringify(requests)})
 const preview=requests.map(({op,body,practice})=>sample(op,body,practice))
 assert.deepEqual(JSON.parse(JSON.stringify(preview)),JSON.parse(output))
}
let delayed,failWrite=false
env.api=(op,body,practice)=>{
 assert.equal(body.scene,'read')
 assert.equal(practice,true)
 requests.push({op,body,practice})
 if(failWrite&&op==='bookStudySave')throw Error('模拟版本冲突')
 const result=sample(op,body,practice)
 if(op===delayed?.op)return new Promise(resolve=>{delayed.finish=()=>resolve(result)})
 return result
}
vm.runInContext(fs.readFileSync(require.resolve('./books/entry.js'),'utf8'),env)
const desk=vm.runInContext('BookDesk',env)
function open(){
 desk.route('home')
 if(desk.active())desk.open()
 return views.at(-1)
}
const tick=()=>new Promise(resolve=>setImmediate(resolve))
async function checkReader(){
  assert(!desk.available())
  listeners.DOMContentLoaded()
  assert(desk.available())
  const page=open()
  await tick()
  const click=key=>page.fire('click',key)
  const shown=pattern=>assert.match(page.innerHTML,pattern)
  const missing=pattern=>assert.doesNotMatch(page.innerHTML,pattern)
  shown(/离线示例/)
  shown(/AI 阅读地图/)
  const quotes=['发现这个月的生意比上个月好了许多。','老客来得更勤了，钱箱里却比上个月还空。','卖出去的米和油，有一半还记在纸上。']
  for(let i=1;i<=3;i++){
   click('node-'+i)
   shown(new RegExp(quotes[i-1]))
   click('source-'+i)
   await tick()
   shown(new RegExp('<mark>'+quotes[i-1]+'</mark>'))
   click('map')
   shown(new RegExp('data-do="node-'+i+'"[^>]*aria-pressed="true"'))
  }
  click('answer-0')
  shown(/单价/)
  shown(/class="choice try"/)
  click('answer-1')
  shown(/class="choice yes"/)
  click('list')
  shown(/class="graph  linear"/)
  click('diagram')
  click('node-4')
  shown(/缺少|还缺/)
  click('source-3')
  await tick()
  click('map')
  shown(/data-do="node-4"[^>]*aria-pressed="true"/)
  click('source-1')
  await tick()
  shown(/谁觉得生意更好了/)
  click('inspect-1')
  shown(/data-do="node-1"[^>]*aria-pressed="true"/)
  page.fire('input','draft','第一段想法')
  click('node-2')
  missing(/第一段想法/)
  click('node-1')
  shown(/第一段想法/)
  click('node-2')
  page.fire('change','range','2')
  missing(/有一半还记在纸上|生意好转|可能有赊账/)
  click('source-3')
  missing(/有一半还记在纸上/)
  click('source-2')
  await tick()
  shown(/<mark>老客来/)
  click('map')
  page.fire('input','draft','<img onerror=bad> 我的判断')
  click('save')
  click('notes')
  shown(/&lt;img onerror=bad&gt; 我的判断/)
  missing(/<img/)
  click('note-0')
  await tick()
  assert.equal(requests.at(-1).op,'bookLocate')
  assert.equal(requests.at(-1).body.anchor.block,'p2')
  shown(/返回摘记/)
  shown(/<mark>老客来/)
  click('notes')
  click('board')
  assert(!desk.active())
  desk.back()
  assert(desk.active())
  await tick()
  const saved=views.at(-1)
  assert.match(saved.innerHTML,/&lt;img onerror=bad&gt; 我的判断/)
  env.practice=false
  const formal=open()
  assert.doesNotMatch(formal.innerHTML,/小店日记|我的判断|记在纸上/)
  assert.match(formal.innerHTML,/练习区/)
  formal.fire('click','map')
  assert.doesNotMatch(formal.innerHTML,/小店日记/)
  saved.fire('click','node-1')
  assert.match(saved.innerHTML,/&lt;img onerror=bad&gt; 我的判断/)
  env.practice=true
  host.clientWidth=618
  const small=open()
  await tick()
  small.fire('click','map')
  small.fire('click','right')
  assert.match(small.innerHTML,/离线示例/)
  small.fire('click','close')
  small.fire('click','left')
  assert.match(small.innerHTML,/查阅范围/)
  small.fire('click','close')
  small.fire('change','range','0')
  small.fire('click','search')
  small.fire('click','right')
  assert.match(small.innerHTML,/aria-label="共读清单"/)
  small.fire('click','close')
  small.fire('input','query','生意变好，钱箱为什么还空？')
  small.fire('click','submit')
  await tick()
  assert.match(small.innerHTML,/命中 2 段/)
  assert.match(small.innerHTML,/<mark>钱箱<\/mark>/)
  small.fire('click','pick-1')
  small.fire('click','locate-2')
  await tick()
  assert.match(small.innerHTML,/返回选材/)
  assert.doesNotMatch(small.innerHTML,/提问选段/)
  assert.match(small.innerHTML,/老客来得更勤了，<mark>钱箱<\/mark>里/)
  small.fire('click','search')
  small.fire('click','manual')
  small.fire('click','pick-3')
  small.fire('click','confirm')
  await tick()
  assert.equal(requests.at(-1).op,'bookSelection')
  assert.equal(requests.at(-1).body.anchors.map(a=>a.block).join(','),'p2,p3')
  assert.match(small.innerHTML,/我的共读问题/)
  assert.doesNotMatch(small.innerHTML,/上个月好了许多/)
  small.fire('click','source-1')
  await tick()
  assert.equal(requests.at(-1).op,'bookSelection')
  small.fire('click','search')
  small.fire('input','query','欠款有多少？')
  small.fire('change','searchRange','2')
  await tick()
  assert.match(small.innerHTML,/当前范围没有匹配/)
  assert.doesNotMatch(small.innerHTML,/还记在纸上/)
  assert.equal(requests.at(-1).body.scope.join(','),'p2')
  small.fire('click','manual')
  small.fire('click','pick-2')
  small.fire('click','confirm')
  await tick()
  assert.match(small.innerHTML,/我的共读问题/)
  small.fire('click','search')
  small.fire('input','query','<script>alert(0)<\/script>')
  small.fire('click','submit')
  await tick()
  assert.match(small.innerHTML,/&lt;script&gt;/)
  assert.doesNotMatch(small.innerHTML,/<script>/)
  small.fire('input','query','欠款')
  delayed={op:'bookSearch'}
  small.fire('change','searchRange','0')
  const stale=delayed
  delayed=null
  small.fire('change','searchRange','2')
  await tick()
  stale.finish()
  await tick()
  assert.match(small.innerHTML,/当前范围没有匹配/)
  assert.doesNotMatch(small.innerHTML,/还记在纸上/)

  // Editing a question invalidates a pending selection, including manual picks.
  small.fire('click','manual')
  small.fire('click','pick-2')
  delayed={op:'bookSelection'}
  small.fire('click','confirm')
  const previous=delayed
  delayed=null
  small.fire('input','query','生意')
  small.fire('click','submit')
  await tick()
  previous.finish()
  await tick()
  assert.match(small.innerHTML,/当前范围没有匹配/)
  assert.doesNotMatch(small.innerHTML,/我的共读问题/)

  // Late replies must not mutate even the session restored after a zone change.
  delayed={op:'bookLocate'}
  small.fire('click','source-2')
  env.practice=false
  const other=open()
  delayed.finish()
  await tick()
  assert.doesNotMatch(other.innerHTML,/小店日记|钱箱/)
  env.practice=true
  delayed=null
  const resumed=open()
  await tick()
  assert.match(resumed.innerHTML,/当前范围没有匹配/)
  env.scene='review'
  desk.route('home')
  assert(host.hidden)
  checkSample()
  console.log('OK: practice reader, source anchors, scope, selections, stale responses, notes, responsive panels and board return')
}
async function checkMaps(){
  env.scene='read'
  host.clientWidth=1350
  const normal=env.api
  let mode='ok'
  env.api=(op,body,practice)=>{
    const result=normal(op,body,practice)
    if(op==='bookGuidePreview'){
      if(mode==='unconfigured')return {...result, runtime:{configured:false,error:'没有可用模型'},ticket:null}
      if(mode==='online')return {...result,runtime:{configured:true,model:'测试型号',provider:'测试服务'}}
    }
    if(op==='bookGuideGenerate'){
      if(mode==='timeout')throw Error('测试超时')
      if(mode==='wrong')result.guide.nodes[0].refs[0].quote='伪造引文'
      if(mode==='escape')result.guide.nodes[0].text='<img src=x>'
    }
    return result
  }
  const page=open()
  const click=key=>page.fire('click',key)
  const show=pattern=>assert.match(page.innerHTML,pattern)
  const absent=pattern=>assert.doesNotMatch(page.innerHTML,pattern)
  const count=()=>requests.filter(r=>r.op==='bookGuideGenerate').length
  await tick()
  click('map')
  page.fire('change','range','0')
  mode='unconfigured'
  click('preview')
  await tick()
  show(/没有可用模型/)
  absent(/data-do="generate"/)
  click('generate')
  assert.equal(count(),0)
  mode='online'
  click('preview')
  await tick()
  show(/测试型号/)
  show(/测试服务/)
  show(/查看完整请求正文与系统指令/)
  show(/确认发送并生成/)
  absent(/第一段想法|我的判断|example-\d+-once/)
  click('cancel')
  click('generate')
  assert.equal(count(),0)
  for(const [failure,pattern] of [['timeout',/测试超时/],['wrong',/位置或版本已变化/]]){
    mode=failure
    click('preview')
    await tick()
    click('generate')
    await tick()
    show(pattern)
    show(/重新预览/)
    absent(/data-do="generate"|伪造引文|data-do="point-0"/)
  }
  mode='ok'
  click('preview')
  await tick()
  show(/演示生成地图/)
  const before=count()
  delayed={op:'bookGuideGenerate'}
  click('generate')
  click('generate')
  assert.equal(count(),before+1)
  show(/停止等待/)
  assert.equal(Object.keys(requests.at(-1).body).sort().join(','),
    'book,chapter,revision,scene,scope,snapshot,ticket,version')
  delayed.finish()
  delayed=null
  await tick()
  show(/4 个节点 · 3 条关系/)
  show(/<mark>有一半还记在纸上<\/mark>/)
  show(/货款可能未收回/)
  click('point-1')
  show(/来店次数增加/)
  click('doubt')
  show(/依据存疑/)
  click('cite-0')
  await tick()
  show(/<mark>钱箱里却比上个月还空<\/mark>/)
  click('map')
  show(/data-do="point-1"[^>]*aria-pressed="true"/)
  show(/依据存疑/)
  click('doubt')
  absent(/依据存疑/)
  click('point-3')
  show(/暂无直接引文/)
  absent(/data-do="cite-0"/)
  click('demo')
  show(/AI 伴读 · 离线示例/)
  click('reflect')
  page.fire('input','conclusion','没有依据，先保持疑问')
  click('commitStudy')
  show(/请至少选择一段原文/)
  click('map')
  click('list')
  show(/class="atlasList"/)
  click('jump-0')
  show(/data-do="point-0"[^>]*aria-pressed="true"/)
  click('diagram')
  click('adjust')
  await tick()
  show(/已选 <b>3<\/b>/)
  page.fire('input','query','欠款具体有多少？')
  click('submit')
  await tick()
  click('confirm')
  await tick()
  click('preview')
  await tick()
  show(/欠款具体有多少/)
  absent(/钱箱里却|生意比上个月/)
  assert.equal(requests.at(-1).body.scope.join(','),'p3')
  click('generate')
  await tick()
  show(/能算出欠款吗/)
  show(/2 个节点 · 1 条关系/)
  click('preview')
  await tick()
  delayed={op:'bookGuideGenerate'}
  click('generate')
  click('cancel')
  delayed.finish()
  delayed=null
  await tick()
  show(/2 个节点 · 1 条关系/)
  mode='escape'
  click('preview')
  await tick()
  click('generate')
  await tick()
  show(/&lt;img src=x&gt;/)
  absent(/<img/)
  mode='ok'
  click('preview')
  await tick()
  delayed={op:'bookGuideGenerate'}
  click('generate')
  page.fire('change','range','2')
  delayed.finish()
  await tick()
  absent(/能算出欠款吗|记在纸上|data-do="point-/)
  click('preview')
  await tick()
  click('generate')
  env.practice=false
  const formal=open()
  delayed.finish()
  delayed=null
  await tick()
  assert.doesNotMatch(formal.innerHTML,/钱箱|小店日记/)
  env.practice=true
  const again=open()
  await tick()
  assert.doesNotMatch(again.innerHTML,/data-do="point-|data-do="generate"/)
  console.log('OK: map review, single send, checked citations, adaptive graph, retry, cancellation and zone changes')
}

async function checkLesson(){
  const page=views.at(-1)
  const click=key=>page.fire('click',key)
  const type=(key,value)=>page.fire('input',key,value)
  const show=pattern=>assert.match(page.innerHTML,pattern)
  const absent=pattern=>assert.doesNotMatch(page.innerHTML,pattern)
  const start=requests.length
  page.fire('change','range','0')
  click('node-3')
  click('demo')
  show(/另设的一笔交易/)
  show(/data-amount="paid">60</)
  show(/data-amount="due">40</)
  show(/不能从书里的“一半”换算/)
  for(let percent=0;percent<=100;percent++){
    type('rate',String(percent))
    show(new RegExp('data-amount="paid">'+percent+'<'))
    show(new RegExp('data-amount="due">'+(100-percent)+'<'))
  }
  type('rate','1000')
  show(/data-amount="paid">100</)
  click('rateTo-60')
  click('cost')
  show(/成本 80 元/)
  show(/成本 110 元/)
  click('reason-0')
  show(/试着分别/)
  click('reason-1')
  show(/乙亏 10 元。同样/)
  type('initial','最初认为全是利润')
  click('find')
  show(/本轮哪一段给出了成本/)
  absent(/成本 80 元/)
  click('reason-1')
  show(/这段没有给出成本金额/)
  click('reason-0')
  show(/找不到成本记录/)
  assert.equal(requests.length,start)
  click('leaf-2')
  await tick()
  show(/返回研读/)
  show(/<mark>老客来/)
  click('lesson')
  show(/最初认为全是利润/)
  show(/data-amount="paid">60</)
  show(/找不到成本记录/)
  click('reflect')
  click('commitStudy')
  show(/请先写下现在的判断/)
  type('conclusion','<script>私人判断</script>')
  type('missing','同期的成本')
  click('basis-3')
  click('commitStudy')
  show(/请至少选择一段原文/)
  click('basis-2')
  delayed={op:'bookStudySave'}
  const before=requests.length
  click('commitStudy')
  click('commitStudy')
  assert.equal(requests.length,before+1)
  assert.equal(requests.at(-1).body.anchors[0].block,'p2')
  delayed.finish()
  delayed=null
  await tick()
  show(/第 1 版/)
  show(/&lt;script&gt;私人判断/)
  absent(/<script>/)
  show(/同期的成本/)
  click('studies')
  await tick()
  click('recall-0')
  click('reflect')
  absent(/data-do="initial"/)
  type('conclusion','修正后仍缺成本')
  click('commitStudy')
  await tick()
  show(/第 2 版/)
  show(/最初认为全是利润/)
  show(/修正后仍缺成本/)
  click('map')
  page.fire('change','range','2')
  click('demo')
  absent(/记在纸上|一半|修正后仍缺成本|data-do="leaf-3"/)
  show(/没有给出金额和回款记录/)
  click('studies')
  await tick()
  show(/暂无可显示的记录/)
  assert(!requests.slice(start).some(r=>r.op.startsWith('bookGuide')))
  click('map')
  click('demo')
  click('reflect')
  type('conclusion','只读第二段')
  failWrite=true
  click('commitStudy')
  await tick()
  show(/模拟版本冲突/)
  show(/只读第二段/)
  failWrite=false
  delayed={op:'bookStudies'}
  click('studies')
  env.practice=false
  const formal=open()
  delayed.finish()
  delayed=null
  await tick()
  assert.doesNotMatch(formal.innerHTML,/只读第二段|研读记录|小店日记/)
  console.log('OK: interactive transaction, both branches, citation round trip, scoped edits and zone isolation')
}

checkReader().then(checkMaps).then(checkLesson).catch(error=>{console.error(error);process.exitCode=1})
