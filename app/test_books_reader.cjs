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
   fire(name,key,value='',data={}){
     const target={dataset:{do:key,field:key,...data},value,checked:value===true,closest:()=>target}
     handlers[name]?.({target})
   }
 }
}
const host={...element(),clientWidth:1340,getBoundingClientRect:()=>({top:0})}
const document={documentElement:element(),createElement:element,getElementById:()=>host,
 addEventListener(key,handler){listeners[key]=handler}}
const env=vm.createContext({document,AbortController,MutationObserver:class {observe(){}disconnect(){}},ResizeObserver:class {observe(){}disconnect(){}},
 window:{scrollY:0,confirm:()=>true},scene:'read',practice:true,busy:false,leave:()=>true,home:()=>open()})
vm.runInContext(fs.readFileSync(require.resolve('./books/design/offline.js'),'utf8'),env)
const sample=vm.runInContext('BookSample.request',env)
const requests=[]
// Compare the file-only sample against the real handlers for each request in this flow.
function checkSample(){
 const {execFileSync}=require('node:child_process')
 const output=execFileSync('python3',['-B','-c',`
import json, sys, desk, tempfile
from pathlib import Path
with tempfile.TemporaryDirectory() as tmp:
    desk.DATA = Path(tmp)/'data'
    results = [desk.action(dict(r['body'], op=r['op'], practice=r['practice']))
               for r in json.load(sys.stdin)]
    for result in results:
        # The file-only practice fixture has no on-disk history.
        for name in ('maps', 'notes'):
            if name in result:
                assert result.pop(name) == []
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
function decline(action,pattern){
  const prompts=[]
  env.window.confirm=msg=>{prompts.push(msg);return false}
  try{action()}finally{env.window.confirm=()=>true}
  assert.equal(prompts.length,1)
  assert.match(prompts[0],pattern)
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
  assert.equal(desk.closeState(),'draft')
  decline(()=>click('board'),/未保存/)
  assert(desk.active())
  click('board')
  assert.equal(desk.closeState(),'ready')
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
  assert.equal(desk.closeState(),'saving')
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
  decline(()=>click('map'),/研读修正/)
  assert.equal(desk.closeState(),'draft')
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

// Run the desktop renderer against real in-memory model tickets and a disposable library.
async function checkEpub(){
  const {spawn}=require('node:child_process')
  const server=spawn('python3',['-Bu','-c',`
import json, sys, tempfile, desk
from pathlib import Path
from ai_mock import mock_text

def reply(route, prompt):
    body=json.loads(prompt.splitlines()[-1])
    passages=body['passages']
    if 'answer' in body:
        assert '旧判断' not in prompt and '我的笔记' not in prompt
        return json.dumps(dict(aligned='潮水出现过变化',limit='仍需核对时间',ask='如何验证？',
                               refs=[dict(source='s2',quote=passages[1]['text'][:8])]))
    nodes=[dict(id='n'+str(i),kind='observation',text='核对选段',detail='观察条件有变化。',ask='还有哪些线索？',
                refs=[dict(source=p['source'],quote=p['text'][:8])]) for i,p in enumerate(passages,1)]
    edges=[{'from':'n1','to':n['id'],'kind':'contrast'} for n in nodes[1:]]
    return json.dumps(dict(schema=1,view='map',nodes=nodes,edges=edges,missing=[]))

with tempfile.TemporaryDirectory() as tmp, mock_text('') as send:
    desk.DATA=Path(tmp)/'data'
    send.side_effect=reply
    # Second specimen has a separate cover and a note in the chapter heading.
    opened=opened_pdf=False
    for line in sys.stdin:
        req=json.loads(line)
        if req['op']=='bookEpubExample' and opened:
            from test_books_epub import b64, package, page
            text=b64(package({
                'O/b.xhtml':page('<img alt="封面描述" src="../I/beach%20view.png"/>'),
                'O/a.xhtml':page('<h1>潮线<a epub:type="noteref" href="#n">1</a></h1><p>潮水退去。</p>'
                                 '<aside id="n" epub:type="footnote">标题脚注。</aside>')}))
            data=dict(desk.action(dict(req,op='bookEpubInspect',text=text)),text=text)
        elif req['op']=='bookPdfExample' and opened_pdf:
            from test_books_pdf import encoded, sample
            text=encoded(sample())
            data=dict(desk.action(dict(req,op='bookPdfInspect',text=text)),text=text)
        else:
            data=desk.action(req)
        opened_pdf=opened_pdf or req['op']=='bookPdfExample'
        opened=opened or req['op']=='bookEpubExample'
        print(json.dumps(data,ensure_ascii=False))
`],{cwd:__dirname,stdio:['pipe','pipe','inherit']})
  const complete=new Promise(resolve=>server.once('exit',resolve))
  const lines=require('node:readline').createInterface({input:server.stdout})[Symbol.asyncIterator]()
  const controller=new AbortController(),calls=[]
  let last=Promise.resolve(),openedPdf
  const reader=vm.runInContext('BookReader',env).mount({host,practice:false,signal:controller.signal,request:(op,body,practice)=>{
    const req={op,...body,practice}
    calls.push(req)
    server.stdin.write(JSON.stringify(req)+'\n')
    return last=last.then(async()=>{
      const {value,done}=await lines.next()
      assert(!done)
      const result=JSON.parse(value)
      if(op==='bookOpen'&&result.sheets)openedPdf=result
      return result
    })
  }})
  const page=views.at(-1)
  async function click(key){
    page.fire('click',key)
    for(;;){
      const pending=last
      await pending
      await tick()
      if(pending===last)break
    }
  }
  const shown=s=>assert(page.innerHTML.includes(s),'Missing '+s)
  try{
    await click('library')
    shown('试读图文 EPUB')
    await click('add')
    await click('fmt-epub')
    shown('选择 EPUB 电子书')
    await click('backShelf')
    await click('epubExample')
    shown('海岸观测手札')
    shown('3 幅插图')
    shown('两座钟的距离')
    assert.equal(calls.at(-1).op,'bookImportPreview')
    await click('import')
    shown('data:image/png;base64,')
    shown('查看脚注')
    shown('epubQuote')
    assert(page.innerHTML.indexOf('<img ')<page.innerHTML.indexOf('沿着旧石阶'))
    await click('font')
    await click('size-1')
    shown('--fSize:21px')
    await click('font')
    await click('section-1')
    shown('慢了二十分钟')
    await click('backShelf')
    await click('open-0')
    shown('慢了二十分钟')
    assert.equal(reader.closeState(),'ready')
    shown('跨章阅读地图')
    await click('theme-1')
    await click('mark-3')
    await click('section-0')
    await click('mark-3')
    shown('2 节　·　2 / 6 段')
    await click('localPreview')
    const preview=calls.at(-1)
    assert.deepEqual([...preview.scope],['c1/p3','c2/p3'])
    assert.equal(preview.question,'前后的说法有哪些呼应或矛盾？')
    assert(!JSON.stringify(preview).includes('data:image'))
    shown('第 2 节 · 第 3 段')
    await click('generate')
    shown('AI 跨章地图')
    await click('traceChapter-2')
    shown('第二天我借来一本')
    await click('cite-0')
    shown('<mark>第二天我借来一本</mark>')
    shown('返回地图')
    assert.equal(reader.closeState(),'draft')
    await click('map')
    await click('doubt')
    await click('keepMap')
    shown('已存入摘记')
    assert.equal(reader.closeState(),'ready')
    const count=calls.filter(x=>x.op==='bookGuideGenerate').length
    shown('写研读')
    await click('jFromMap')
    shown('存疑 · 核对选段')
    await click('jAsk-0')
    shown('还有哪些线索？')
    const enter=(k,v)=>page.fire('input','j-'+k,v)
    enter('question','两天里的观测能说明什么？')
    enter('judgment','旧判断')
    enter('pending','我的笔记')
    assert.equal(reader.closeState(),'draft')
    await click('jDue-3')
    await click('jSave')
    shown('研读已保存')
    assert.equal(reader.closeState(),'ready')
    const saved=calls.at(-1)
    assert.equal(saved.op,'bookOutcomeSave')
    assert(saved.mapId)
    assert.deepEqual(Array.from(saved.anchors,a=>a.chapter),['c1','c2'])
    await click('jHome')
    shown('划线与手记')
    await click('jFilter-pending')
    shown('两天里的观测能说明什么？')
    await click('jRecall-0')
    shown('合书作答')
    const hidden=()=>assert.doesNotMatch(page.innerHTML,/旧判断|我的笔记|海岸观测手札|第二天我借来一本|核对选段/)
    hidden()
    await click('jReveal')
    hidden()
    enter('answer','<script>潮水变化</script>')
    await click('jReveal')
    shown('第二天我借来一本')
    shown('旧判断')
    shown('&lt;script&gt;潮水变化&lt;/script&gt;')
    await click('jPreview')
    assert.equal(calls.at(-1).op,'bookRecallPreview')
    assert.doesNotMatch(page.innerHTML,/旧判断|我的笔记/)
    await click('jCancelAI')
    assert(!calls.some(r=>r.op==='bookRecallGenerate'))
    await click('jPreview')
    await click('jGenerate')
    shown('仍需核对时间')
    await click('jQuote-now-0')
    shown('<mark>第二天我借来一本</mark>')
    await click('jBackQuote')
    await click('jFollow')
    shown('我的笔记\n如何验证？')
    await click('jKeep')
    await click('jSave')
    shown('已保存合书原答')
    assert.equal(reader.closeState(),'ready')
    await click('jEdit')
    enter('judgment','改写后的判断')
    await click('jSave')
    await click('jCompare')
    shown('判断有变化')
    shown('改写后的判断')
    shown('仍需核对时间')
    page.fire('change','', '0',{jselect:'before'})
    shown('初次研读')
    await click('jExport')
    shown('第 3 版')
    assert(!page.innerHTML.includes('旧判断'))
    await click('jAll')
    shown('旧判断')
    assert(!page.innerHTML.includes('仍需核对时间'))
    page.fire('change','',true,{jselect:'includeAI'})
    await last
    await tick()
    shown('仍需核对时间')
    await click('jWrite')
    shown('已写入')
    shown('.md')
    await click('jBack')
    await click('jSource-1')
    shown('第二天我借来一本')
    await click('jReturn')
    shown('改写后的判断')
    await click('jPlan')
    await click('jClearPlan')
    shown('已取消')
    await click('jStart')
    hidden()
    await click('jTomorrow')
    shown('到期回想')
    await click('jOpen-0')
    shown('改写后的判断')
    await click('jMap')
    shown('AI 跨章地图')
    console.log('OK: study from saved map, blind recall, confirmed AI review, comparison, Markdown file and evidence return')
    await click('backShelf')
    await click('open-0')
    await click('showMarks')
    const id=page.innerHTML.match(/data-do="revisit-([0-9a-f]+)"/)[1]
    await click('revisit-'+id)
    shown('AI 跨章地图')
    shown('依据存疑')
    assert.equal(calls.filter(x=>x.op==='bookGuideGenerate').length,count)
    await click('adjust')
    await click('unpick-0')
    shown('1 节　·　1 / 6 段')
    await click('clearPicks')
    await click('suggest')
    shown('3 节　·　3 / 6 段')
    await click('evidence-2')
    shown('并没有连续上涨')
    await click('localPreview')
    assert.deepEqual([...calls.at(-1).scope],['c1/p3','c2/p3','c3/p3'])
    await click('generate')
    shown('3 个节点')
    assert.equal((page.innerHTML.match(/class="chapterPrint"/g)||[]).length,3)
    assert(!JSON.stringify(calls.filter(x=>x.op.startsWith('bookGuide'))).includes('data:image'))
    await click('traceChapter-1')
    await click('cite-0')
    shown('海水留下的刻度')
    await click('backShelf')
    await click('epubExample')
    await click('import')
    shown('标题脚注。')
    shown('本节共 2 段')
    const html=page.innerHTML
    const cover=html.indexOf('alt="封面描述"'),title=html.indexOf('class="folioTitle')
    assert(cover>=0&&cover<title&&title<html.indexOf('潮水退去。'))
    assert.equal((html.match(/id="line1"/g)||[]).length,1)
    console.log('OK: EPUB illustrations, notes, reading position, chapter selections, map, citations, persistence and local clues')
    if(require('node:child_process').spawnSync('python3',['-B','-c','import pymupdf']).status){
      console.log('SKIP: optional PDF reader unavailable')
      return
    }
    await click('backShelf')
    shown('试读 PDF')
    await click('add')
    await click('fmt-pdf')
    shown('选择 PDF 文件')
    await click('backShelf')
    await click('pdfExample')
    shown('核对 PDF 书目与页数')
    shown('雾林集水笔记')
    // Drive the mounted pointer handlers in a synthetic two-page viewport.
    const mainHandlers={}
    const faces=[1,2].map(i=>({
      dataset:{face:String(i)},querySelector:()=>({}),
      getBoundingClientRect:()=>({left:0,width:440,height:562,top:(i-1)*600,bottom:(i-1)*600+562})
    }))
    const main={isConnected:true,scrollTop:0,setPointerCapture(){},
      getBoundingClientRect:()=>({top:0,bottom:1100,height:1100}),
      querySelector(){return null},querySelectorAll:()=>faces,
      addEventListener(name,fn){mainHandlers[name]=fn}}
    const frames=[]
    env.requestAnimationFrame=fn=>frames.push(fn)
    env.cancelAnimationFrame=id=>{frames[id-1]=null}
    page.querySelector=k=>k==='main'&&page.innerHTML.includes('class="pdfMain"')?main:null
    await click('import')
    shown('跨页阅读地图')
    shown('页码 17')
    const runFrames=async()=>{
      while(frames.length)frames.shift()?.()
      await last
      await tick()
    }
    await runFrames()
    assert(calls.some(x=>x.op==='bookPdfRender'))
    const pointer=(i,x,y,type)=>({target:{closest:k=>k==='[data-face]'?faces[i-1]:null},type,button:0,pointerId:1,
      clientX:x,clientY:y,preventDefault(){}})
    mainHandlers.pointerdown(pointer(1,153,485,'pointerdown'))
    main.onpointermove(pointer(2,315,670,'pointermove'))
    main.onpointerup(pointer(2,315,670,'pointerup'))
    shown('第 1–2 页')
    shown('连续观测的第一夜，')
    shown('树下收到了十八毫升水')
    await click('paint')
    shown('已划线')
    const mark=calls.filter(x=>x.op==='bookMarkSave').at(-1)
    assert.deepEqual(Array.from(mark.anchors,a=>a.page),[1,2])
    assert.equal(mark.anchors[0].end,openedPdf.paragraphs[0].anchor.end)
    assert.equal(mark.anchors[1].start,0)
    await click('closeClip')
    await click('zoomIn')
    shown('115%')
    assert.equal((page.innerHTML.match(/class="pdfInk amber"/g)||[]).length,2)
    await click('transcript')
    shown('提取文字')
    shown('class="stroke amber')
    await click('facsimile')
    await click('bridge-1')
    shown('第 1–2 页')
    await click('jFromClip')
    enter('question','看看两页之间的关系？')
    enter('judgment','沉淀跨页的观察')
    await click('jSave')
    shown('研读已保存')
    await click('jBack')
    await click('jExit')
    shown('data-bound="end"')
    const secondLine=openedPdf.sheets[1].runs[1]
    const expandedEnd=secondLine.start+secondLine.x.length-1
    page.fire('change','',String(expandedEnd),{bound:'end'})
    await click('includeClip')
    await click('transcript')
    await click('localPreview')
    assert.deepEqual([...calls.at(-1).scope],['p1','p2'])
    assert.equal(calls.at(-1).anchors[1].end,expandedEnd)
    assert(!JSON.stringify(calls.at(-1)).includes('data:image'))
    await click('generate')
    shown('AI 跨页地图')
    shown('class="pagePrint"')
    await click('traceChapter-2')
    await click('cite-0')
    shown('class="pdfInk foundPdf"')
    shown('回到续读处')
    await click('map')
    await click('keepMap')
    shown('已存入摘记')
    await click('source')
    await click('pageNote-2')
    page.fire('input','thought','看图比较')
    assert.equal(reader.closeState(),'draft')
    await click('saveThought')
    shown('看图比较')
    await click('showMarks')
    shown('手记　·　第 2 页')
    shown('划线　·　第 1–2 页')
    const rid=page.innerHTML.match(/data-do="revisit-([0-9a-f]+)"/)[1]
    await click('revisit-'+rid)
    shown('AI 跨页地图')
    await click('adjust')
    await click('clearPicks')
    await click('suggest')
    shown('3 / 6 页')
    assert(!JSON.stringify(calls.filter(x=>x.op.startsWith('bookGuide'))).includes('看图比较'))
    console.log('OK: PDF original layout, pointer drag across two sheets, zoom, page notes, map citations and history')
    await click('backShelf')
    await click('pdfExample')
    shown('雾谷')
    await click('import')
    shown('无可核对的文字层')
    assert(!page.innerHTML.includes('data-do="mark-3"'))
    await click('pageNote-3')
    page.fire('input','thought','插图里的方框')
    await click('saveThought')
    await click('backShelf')
    await click('journal')
    await click('jFilter-ink')
    shown('插图里的方框')
    await click('jOpen-0')
    shown('第 3 页手记')
    shown('插图里的方框')
    shown('返回研读')
    await click('jReturn')
    shown('打开摘记')
    console.log('OK: study index reopens an image-only PDF page without offering empty text to AI')
  }finally{
    controller.abort()
    server.stdin.end()
    assert.equal(await complete,0)
  }
}

async function checkRescue(){
  const reader=vm.runInContext('BookReader',env)
  const calls=[],controller=new AbortController()
  reader.mount({host,practice:true,signal:controller.signal,request:(op,body,practice)=>{
    assert.equal(practice,true)
    calls.push(op)
    if(op==='bookOpen')throw Error('无法读取原库')
    if(op==='bookBackups')return {items:[],count:0,directory:'练习备份目录'}
    throw Error('意外的原库访问')
  }})
  await tick()
  const page=views.at(-1)
  assert.match(page.innerHTML,/无法读取原库/)
  assert.match(page.innerHTML,/data-do="rescue"/)
  page.fire('click','rescue')
  await tick()
  assert.deepEqual(calls,['bookOpen','bookBackups'])
  assert.match(page.innerHTML,/练习备份目录/)
  controller.abort()
}

async function checkLibrary(){
  host.clientWidth=1300
  const bookReader=vm.runInContext('BookReader',env)
  const calls=[]
  let release,delay=false,kept
  const controller=new AbortController()
  // The actual desktop uses desk.action. Feed the preview's synthetic replies
  // here and verify the real renderer sends the captured zone and scoped IDs.
  const reader=bookReader.mount({host,practice:false,signal:controller.signal,request:(op,body,zone)=>{
    assert.equal(zone,false)
    assert.equal(body.scene,'read')
    assert.notEqual(body.book,'shop-diary')
    calls.push({op,body})
    const counts={versions:2,archived:1,highlights:2,thoughts:1,notes:0,maps:3,bookmarks:0,progress:1,revisions:0}
    const name='书库-1-'+('0'.repeat(64))+'.zip'
    if(op==='bookBackups')return {items:[],count:0,directory:'临时书库'}
    if(op==='bookBackup')return {items:[{name,modified:500,size:640}],directory:'临时书库',counts,created:name}
    if(op==='bookRestorePreview')return {name,digest:'0'.repeat(64),counts,confirmations:{copy:'ok'}}
    if(op==='bookRestore'){
      assert.equal(body.confirmation,'ok')
      assert.equal(body.target,'copy')
      return {directory:'临时副本',target:'copy',counts}
    }
    if(op==='bookRecordSave'){
      assert.equal(body.saveKey,'test')
      assert(!body.guide&&!body.question&&!body.thought)
      return {...kept,item:{id:'test1',question:kept.question,anchors:kept.paragraphs.map(p=>p.anchor),updated:1000}}
    }
    if(op==='bookRecordOpen')return {...kept,id:'test1',saveKey:null}
    if(op==='bookRecordRemove')return {removed:body.id}
    const data=sample(op,body,true)
    if(op==='bookGuideGenerate'){
      data.saveKey='test'
      kept=data
    }
    if(delay&&op==='bookGuideGenerate')return new Promise(resolve=>{release=()=>resolve(data)})
    return data
  }})
  const page=views.at(-1)
  const click=async key=>{page.fire('click',key);await tick()}
  const shown=re=>assert.match(page.innerHTML,re)
  const missing=re=>assert.doesNotMatch(page.innerHTML,re)
  const input=(key,value)=>page.fire('input',key,value)
  shown(/本地书库/)
  await click('library')
  assert.equal(calls.at(-1).op,'bookLibrary')
  missing(/小店日记|研读记录|潮汐手记/)
  shown(/备份与恢复/)
  await click('backups')
  shown(/还没有本区备份/)
  page.fire('click','backupNow')
  assert.equal(reader.closeState(),'saving')
  await tick()
  assert.equal(reader.closeState(),'ready')
  shown(/备份已校验/)
  await click('verify-0')
  shown(/恢复为独立副本/)
  missing(/恢复到本区空书库/)
  assert.equal(calls.at(-1).op,'bookRestorePreview')
  await click('recover-copy')
  shown(/已恢复并复核/)
  shown(/临时副本/)
  await click('backShelf')
  const beforeIntake=calls.length
  await click('add')
  input('title','<script>标题</script>')
  input('text','</textarea><img src=x>')
  await click('fmt-retelling')
  shown(/&lt;script&gt;标题/)
  shown(/&lt;\/textarea&gt;&lt;img src=x&gt;/)
  missing(/<script>|<img/)
  await click('inspectImport')
  shown(/请先确认/)
  assert.equal(calls.length,beforeIntake)
  assert.equal(reader.closeState(),'draft')
  decline(()=>page.fire('click','backShelf'),/材料/)
  decline(()=>page.fire('click','example'),/材料/)
  await click('backShelf')
  await click('example')
  shown(/核对书目与分段/)
  assert.equal(calls.at(-1).op,'bookImportPreview')
  assert(!calls.some(x=>x.op==='bookImport'))
  await click('import')
  shown(/清晨的潮线/)
  missing(/小店日记|用一笔买卖演示|记在纸上|赊账的熟客|第二天，我回到/)
  assert.equal(calls.find(x=>x.op==='bookImport').body.confirmation,'example')
  assert.equal(calls.at(-1).op,'bookProgressSave')
  await click('font')
  await click('size-1')
  await click('face-1')
  shown(/face1.+--fSize:21px/)
  await click('font')
  await click('focusMode')
  shown(/localSpread focused/)
  await click('focusMode')
  await click('bookmark-2')
  shown(/第 2 段书签.+aria-pressed="true"/)
  await click('bookmark-2')
  assert.equal(calls.filter(x=>x.op==='bookProgressSave').length,1)
  input('question','石阶')
  await click('findText')
  shown(/<mark>石阶<\/mark>/)
  shown(/回到续读处/)
  assert.equal(calls.filter(x=>x.op==='bookProgressSave').length,1)
  await click('resume')
  await click('fullText')
  input('term','钟楼')
  await click('runFind')
  shown(/找到 2 处/)
  await click('useHit-0')
  shown(/第二天，我回到/)
  shown(/<mark>钟楼<\/mark>/)
  shown(/1 \/ 6 段/)
  assert.equal(calls.filter(x=>x.op==='bookProgressSave').length,1)
  await click('resume')
  shown(/清晨的潮线/)
  // A WebKit shadow host can look collapsed while the composed range is not.
  const para={textContent:'老船长说，今天的潮水来得比昨天晚。可是昨天的本子上，只有一行天气。',dataset:{prose:'4'}}
  const node={nodeType:3,parentElement:{closest:()=>para}}
  page.contains=x=>x===para
  page.getSelection=()=>({rangeCount:1,isCollapsed:true,getComposedRanges:()=>[
    {startContainer:node,endContainer:node,startOffset:5,endOffset:16,collapsed:false}]})
  document.createRange=()=>({selectNodeContents(){},setEnd(n,offset){this.offset=offset},
    toString(){return para.textContent.slice(0,this.offset)}})
  page.fire('pointerup','prose')
  shown(/class="penTools"/)
  shown(/今天的潮水来得比昨天晚<\/p>/)
  await click('paint')
  shown(/已划线/)
  await click('thought')
  input('thought','私密的判断')
  assert.equal(reader.closeState(),'draft')
  decline(()=>page.fire('click','dropThought'),/想法/)
  assert.equal(reader.closeState(),'draft')
  await click('backShelf')
  shown(/请先保存/)
  await click('saveThought')
  assert.equal(reader.closeState(),'ready')
  await click('lens-1')
  await click('askClip')
  assert.deepEqual(Array.from(calls.at(-1).body.anchors,a=>[a.start,a.end]),[[5,16]])
  assert(!JSON.stringify(calls.at(-1).body).includes('私密'))
  missing(/私密的判断|可是昨天的本子/)
  await click('generate')
  shown(/回到划线处/)
  shown(/保存共读/)
  assert.equal(reader.closeState(),'draft')
  for(const key of ['backShelf','follow','adjust','section-1'])decline(()=>page.fire('click',key),/共读地图/)
  await click('keepMap')
  assert.equal(reader.closeState(),'ready')
  shown(/已存入摘记/)
  await click('source')
  await click('showMarks')
  shown(/回看地图/)
  await click('revisit-test1')
  assert.equal(calls.at(-1).op,'bookRecordOpen')
  shown(/已存入摘记/)
  await click('cite-0')
  shown(/<mark>今天的潮水来得比昨天晚<\/mark>/)
  await click('showMarks')
  await click('forgetRecord-test1')
  shown(/确认移除/)
  await click('removeRecord-test1')
  missing(/回看地图/)
  await click('saved-0')
  shown(/私密的判断/)
  await click('eraseClip')
  await click('confirmErase')
  await click('mark-4')
  await click('mark-3')
  await click('mark-4')
  input('question','今天的潮水真的来得更晚吗？')
  await click('localPreview')
  assert.equal(calls.at(-1).op,'bookGuidePreview')
  assert.equal(calls.at(-1).body.scope.join(','),'p3,p4')
  shown(/今天的潮水真的来得更晚吗？/)
  missing(/小店日记|天刚亮|左页|利润/)
  assert.equal(calls.filter(x=>x.op==='bookGuideGenerate').length,1)
  await click('generate')
  shown(/比较缺少依据/)
  missing(/小店日记|用一笔买卖演示|钱箱|天刚亮/)
  assert.equal(calls.at(-1).body.scope.join(','),'p3,p4')
  assert.equal(calls.at(-1).body.question,undefined)
  await click('cite-0')
  shown(/<mark>只有一行天气<\/mark>/)
  await click('map')
  await click('follow')
  shown(/明天在同一段石阶/)
  await click('section-1')
  shown(/第二天，我回到/)
  missing(/只有一行天气|比较缺少依据/)
  await click('backShelf')
  shown(/class="jackets"/)
  shown(/最近阅读/)
  input('catalogQuery','潮汐')
  await click('rows')
  shown(/class="catalogRows"/)
  shown(/潮汐手记/)
  input('catalogQuery','')
  await click('archive-0')
  await click('archived')
  await click('remove-0')
  shown(/最后一个版本/)
  assert.equal(calls.at(-1).op,'bookDeletePreview')
  await click('backShelf')
  assert(!calls.some(x=>x.op==='bookDelete'))
  await click('restore-0')
  await click('active')
  await click('add')
  await click('example')
  input('synthetic',true)
  await click('inspectImport')
  shown(/书库已有这份材料/)
  await click('reuse')
  await click('mark-2')
  await click('localPreview')
  delay=true
  await click('generate')
  await click('cancel')
  release()
  await tick()
  shown(/清晨的潮线/)
  missing(/还缺哪些记录/)
  await click('localPreview')
  await click('generate')
  const before=page.innerHTML
  controller.abort()
  release()
  await tick()
  assert.equal(page.innerHTML,before)
  assert.equal(reader.closeState(),'ready')
  console.log('OK: library import, maps, sources, archive, backup, restore, draft guards and stale responses')
}


checkReader().then(checkMaps).then(checkLesson).then(checkRescue).then(checkLibrary).then(checkEpub).catch(error=>{console.error(error);process.exitCode=1})
