'use strict'
// Exercise the registered terminal and its data lifecycle without a host, clock or service.
const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const vm = require('node:vm')
const market = require('./invest_market.js')
const regular = ['盯盘','研究','资讯','量化','组合']
const full = ['AI 投研','简报', ...regular]

function terminal(stocks, prefs = new Map()) {
  const ui = {replaceChildren(){this.innerHTML=''}}, listeners = {}, calls = [], errors = []
  const dialog = {showModal(){this.open = true}, close(){this.open = false}}
  const fields = {'.terminal':ui, dialog, 'input[type=date]':{}, '#csv':{value:market.sample}, 'input[type=file]':{}}
  const studio={hidden:true},actions=[]
  for(const key of ['#marketQuery','.directory .results','#directoryNote','.results','input[type=search]','#quoteInput','.results button']){
    fields[key]={value:'',focus(){this.focused=true},click(){this.pressed=true}}
  }
  const root = {
    addEventListener(type, fn){listeners[type] = fn},
    querySelector(key){return fields[key] || null}
  }
  const host = {attachShadow:()=>root, dataset:{}}
  const env = vm.createContext({
    scene:'invest', practice:true, S:{tasks:[],scenes:{invest:{name:'投资'}}}, InvestMarket:market,
    $:id=>id==='studio'?studio:host,
    Board:{investChat(show){studio.hidden=!show;actions.push(show)},insertInvest:s=>actions.push(s)},
    document:{getElementById:id=>id==='studio'?studio:host, body:{classList:{toggle(){}}}, addEventListener(){}, querySelector:()=>null},
    window:{addEventListener(k,fn){listeners[k]=fn},SymbioDesktop:{perform:k=>actions.push(k)}}, setInterval(){}, html:String, toast:msg=>errors.push(msg),
    localStorage:{getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v)},
    InvestBrief:{check(){}}, InvestChart:{mount(){}},
    api:async (op, body, zone)=>{
      calls.push([op,zone])
      return {stocks, inactive:[], indices:[], watch:{}, runs:[], now:'2026-05-19T19:00:00+08:00'}
    }
  })
  for (const file of ['invest_data.js','invest.js'])
    vm.runInContext(readFileSync(require.resolve('./'+file),'utf8'),env,{filename:file})
  const invest = vm.runInContext('Invest',env)
  env.home=()=>{invest.route('home');if(invest.active())invest.open()}
  let page
  for (const name of full.slice(0,2).concat(regular.slice(1))) {
    invest.register(name,{events:()=>[],view(c){page = c; return '<main>'+name+'</main>'},
      guide(c,n){if(n>=4&&n<=6)c.go('研究',{checkpoint:true})}})
  }
  return {
    get ctx(){return page},ui, root, listeners, dialog, host, calls, env, fields, studio, actions, invest,
    press(key,extra={}){
      let handled=false
      listeners.keydown({key,...extra,preventDefault(){handled=true}})
      return handled
    },
    async open(){
      invest.route('home')
      invest.open()
      await new Promise(resolve=>setImmediate(resolve))
    },
    click(i,v=''){
      listeners.click({target:{closest:()=>({dataset:{i,v}})}})
      assert.deepEqual(errors,[])
    },
    check(pages, selected){
      const nav = ui.innerHTML.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)[1]
      assert.deepEqual(Array.from(nav.matchAll(/data-i="page" data-v="([^"]+)"/g),m=>m[1]), pages)
      assert.equal(nav.match(/data-v="([^"]+)" class="on" aria-current="page"/)?.[1], selected)
      if(selected==='盯盘') assert.match(ui.innerHTML, /<canvas /)
      else assert.equal(page.v.page, selected)
    }
  }
}

async function navigation(){
  const stocks=market.demo().slice(0,2).map(s=>({...s,events:[],research:{label:'合成',question:'核对依据'}}))
  const prefs=new Map(),t=terminal(stocks,prefs)
  await t.open()
  const {fields,dialog,press,click,invest,actions,studio}=t
  for(const extra of [{repeat:true},{isComposing:true},{keyCode:229},{shiftKey:true},{altKey:true},{defaultPrevented:true}]){
    press('k',{metaKey:true,...extra})
    assert.ok(!dialog.open)
  }
  assert.ok(press('K',{metaKey:true}))
  assert.ok(dialog.open&&fields['#marketQuery'].focused)
  assert.match(fields['.directory .results'].innerHTML,/00700.HK/)
  fields['#marketQuery'].value='00700'
  fields['#marketQuery'].oninput()
  assert.ok(!fields['.directory .results'].innerHTML.includes(stocks[1].code))
  assert.equal(press('k',{ctrlKey:true}),false)
  click('select',stocks[0].code)
  click('layoutMenu')
  click('layout','无效')
  assert.equal(dialog.open,true)
  click('layout','三栏盘口')
  assert.equal(JSON.parse(prefs.get('invest.practice')).layout,'三栏盘口')
  click('page','盯盘')
  assert.match(t.ui.innerHTML,/class="desk triple/)
  click('full')
  assert.match(t.ui.innerHTML,/desk triple full/)
  assert.ok(press('Escape'))
  assert.doesNotMatch(t.ui.innerHTML,/desk triple full/)
  click('layoutMenu')
  assert.match(dialog.innerHTML,/三栏盘口" class="active" aria-pressed="true"/)
  click('layout','专注布局')
  assert.doesNotMatch(t.ui.innerHTML,/desk triple/)
  click('page','AI 投研')
  click('more');click('dsh')
  assert.equal(studio.hidden,false)
  assert.equal(press('k',{ctrlKey:true}),false)
  invest.preview()
  assert.match(dialog.innerHTML,/核对材料后填入 AI 会话/)
  assert.equal(press('Escape'),false)
  fields['#quoteInput'].value='合成引用'
  click('insert')
  assert.ok(press('Escape'))
  assert.ok(studio.hidden)
  click('more');click('tasks')
  assert.equal(invest.active(),false)
  assert.equal(press('k',{metaKey:true}),false)
  invest.back()
  assert.equal(invest.active(),true)
  t.check(full,'AI 投研')
  click('more');click('desktop','settings')
  click('menu')
  assert.match(dialog.innerHTML,/正式区/)
  click('desktop','zone')
  click('desktop','home')
  assert.deepEqual(actions,[true,'合成引用',false,'settings','zone','home'])
  assert.deepEqual(t.calls,[['investStore',true]])
  click('demo')
  assert.ok(press('k',{ctrlKey:true}))
  const input=fields['input[type=search]']
  assert.ok(input.focused)
  assert.match(fields['.results'].innerHTML,/00700.HK/)
  input.onkeydown({key:'Enter',isComposing:true})
  input.onkeydown({key:'Enter',keyCode:229})
  input.onkeydown({key:'Enter',repeat:true})
  assert.ok(!fields['.results button'].pressed)
  input.onkeydown({key:'Enter'})
  assert.equal(fields['.results button'].pressed,true)
  click('close')
  click('replay')
  fields['input[type=date]'].value=market.demo()[0].bars.at(-1).date
  click('cut')
  const before=t.ui.innerHTML
  assert.equal(press('ArrowLeft',{composedPath:()=>[{matches:()=>true}]}),false)
  assert.equal(t.ui.innerHTML,before)
  assert.ok(press('ArrowLeft'))
  assert.notEqual(t.ui.innerHTML,before)
  assert.ok(press('ArrowRight'))
  assert.equal(t.ui.innerHTML,before)
  click('more')
  invest.route('help')
  assert.ok(!dialog.open&&!invest.active())
  const empty=terminal([])
  await empty.open()
  assert.ok(empty.press('k',{metaKey:true})&&empty.dialog.open)
  console.log('OK: local search shortcuts, IME, two layouts, tasks, native conversation, settings, scene and home delegates')
}

async function checkJourney(){
  const stocks=market.demo().slice(0,2).map(s=>({...s,events:[],research:{label:'合成',question:'核对依据'}}))
  const t=terminal(stocks)
  await t.open()
  t.click('page','盯盘')
  const v=t.ctx.v,cut=stocks[0].bars.at(-4).date
  Object.assign(v,{period:'周K',count:12,offset:3,cut})
  t.fields['.stocks']={scrollTop:43,scrollLeft:0}
  t.fields['.vol-scroll']={scrollTop:187,scrollLeft:9}
  t.click('page','资讯')
  t.fields['.stocks'].scrollTop=0
  t.fields['.vol-scroll'].scrollTop=0
  t.click('select',stocks[1].code)
  t.click('page','量化')
  assert.equal(v.cut,'')
  t.click('pathList')
  assert.match(t.dialog.innerHTML,/周K · 回放至/)
  t.click('pathBack')
  assert.deepEqual([v.page,v.code,v.cut],['资讯',stocks[1].code,cut])
  t.click('pathBack')
  assert.deepEqual([v.page,v.code,v.period,v.count,v.offset,v.cut],['盯盘',stocks[0].code,'周K',12,3,cut])
  assert.equal(t.fields['.stocks'].scrollTop,43)
  assert.equal(t.fields['.vol-scroll'].scrollTop,187)
  v.privateSurface=true
  const n=v.path.length
  t.click('page','研究')
  assert.equal(v.path.length,n)
  for(let i=0;i<16;i++)t.click('page',i%2?'研究':'资讯')
  assert.equal(v.path.length,12)
  v.studyDrafts=new Map([[v.code,{text:'仅存练习区窗口草稿'}]])
  t.dialog.innerHTML='<div>前区弹窗材料</div>'
  t.dialog.showModal()
  t.env.practice=false
  await t.open()
  assert.equal(t.dialog.open,false)
  assert.equal(t.dialog.innerHTML,'')
  assert.notEqual(t.ctx.v,v)
  assert.equal(t.ctx.v.studyDrafts,undefined)
  assert.equal(t.ctx.v.path?.length||0,0)
  assert.equal(v.path.length,12)
  t.env.practice=true
  await t.open()
  assert.equal(t.ctx.v,v)
  assert.equal(t.ctx.v.studyDrafts.get(v.code).text,'仅存练习区窗口草稿')
}
async function lifecycle(){
  const t=terminal([{...market.demo()[0],events:[],research:{label:'测试'}}])
  const {invest,fields,root,listeners,env}=t
  await t.open()
  const v=t.ctx.v
  assert.equal(invest.closeState(),'ready')
  const box=fields['#mistQuestion']={selectionStart:2,selectionEnd:5,focus(){this.focused=true},
    setSelectionRange(a,b){this.range=[a,b]}}
  root.activeElement=box
  const el=fields['.vol-scroll']={scrollTop:255,scrollLeft:15}
  invest.components()
  el.scrollTop=0;el.scrollLeft=0
  assert.deepEqual(Object.keys(v.returnSpot).sort(),['code','focus','page','scroll'])
  invest.back()
  assert.deepEqual([el.scrollTop,el.scrollLeft],[255,15])
  assert.deepEqual(box.range,[2,5])
  assert.equal(v.returnSpot,undefined)
  box.value='跨工作台返回后的问题'
  box.selectionDirection='backward'
  function refresh(code=v.code,value=box.value){
    const next={value,focus(){this.focused=true},setSelectionRange(...args){this.range=args}}
    let input=box
    Object.defineProperty(fields,'#mistQuestion',{configurable:true,get:()=>input})
    Object.defineProperty(t.ui,'innerHTML',{configurable:true,set(){input=next}})
    t.ctx.render({refreshCode:code})
    delete t.ui.innerHTML
    delete fields['#mistQuestion']
    fields['#mistQuestion']=box
    return next
  }
  assert.deepEqual(refresh().range,[2,5,'backward'])
  assert.equal(refresh('other').focused,undefined)
  assert.equal(refresh(v.code,'不同问题').focused,undefined)
  root.activeElement=null
  assert.equal(refresh().focused,undefined)
  t.ui.querySelectorAll=()=>[{value:'编辑中',defaultValue:''}]
  assert.equal(invest.closeState(),'draft')
  env.leaveWorkspace=()=>false
  t.click('more')
  t.click('tasks')
  assert(t.dialog.open&&invest.active())
  t.click('close')
  let blocked=false
  listeners.beforeunload({preventDefault(){blocked=true}})
  assert.ok(blocked)
  t.ui.querySelectorAll=()=>[]
  v.reviewBusy=v.code
  env.practice=false
  await t.open()
  assert.equal(invest.closeState(),'ready')
  t.ui.querySelectorAll=()=>[{value:'继续编辑',defaultValue:''}]
  assert.equal(invest.closeState(),'draft')
  assert.equal(invest.closeState('window'),'busy')
  t.ui.querySelectorAll=()=>[]
  v.reviewBusy=''
  assert.equal(invest.closeState('window'),'ready')
  const other=t.ctx.v
  other.privateSurface=true
  env.practice=true
  await t.open()
  assert.equal(other.returnSpot,undefined)
  assert.equal(v.returnSpot,undefined)
  assert.equal(v.path,undefined)
}
async function guide(){
  const t=terminal([{...market.demo()[0],events:[],research:{label:'合成',question:'核对依据'}}])
  await t.open()
  const {v}=t.ctx
  assert.match(t.ui.innerHTML,/体验地图/)
  t.click('guideMap')
  assert.equal((t.dialog.innerHTML.match(/data-i="guideTo"/g)||[]).length,17)
  t.click('guideTo','13')
  assert.ok(t.dialog.open)
  v.brief={archive:true}
  t.click('guideTo','1')
  assert.equal(v.brief.archive,false)
  assert.equal(v.guide,1)
  assert.match(t.ui.innerHTML,/引导 1 \/ 12/)
  t.click('guideTo','watch')
  t.check(full,'盯盘')
  t.click('guideTo','news')
  t.check(full,'资讯')
  t.click('guideTo','watch')
  t.click('guideTo','4')
  t.click('guideTo','6')
  assert.equal(v.guide,6)
  t.click('pathBack')
  assert.equal(v.guide,4)
  t.click('pathBack')
  assert.equal(v.guide,1)
  t.check(full,'盯盘')
  let removed=false
  t.fields['.mist-guide']={remove(){removed=true}}
  const before=t.ui.innerHTML,stack=v.path.length
  t.click('guideOff')
  assert.ok(removed&&!v.guide)
  assert.ok(v.path.every(x=>!x.guide))
  assert.equal(t.ui.innerHTML,before)
  assert.equal(v.path.length,stack)
  assert.deepEqual(t.calls.map(x=>x[0]),['investStore'])
  t.click('demo')
  assert.doesNotMatch(t.ui.innerHTML,/体验地图|mist-guide/)
  console.log('OK: optional study route, free navigation, no extra requests and in-place exit')
}
async function main(){
  await guide()
  await checkJourney()
  await navigation()
  await lifecycle()
  const t = terminal([{...market.demo()[0], events:[], research:{label:'合成',question:'核对依据'}}])
  await t.open()
  t.check(full,'AI 投研')
  for(const name of full){
    t.click('page',name)
    t.check(full,name)
  }
  t.click('demo')
  t.check(regular,'盯盘')
  t.click('researchStart')
  assert.match(t.dialog.innerHTML,/正在浏览模拟终端/)
  assert.match(t.dialog.innerHTML,/data-i="useStore" data-v="research"/)
  t.click('useStore','research')
  t.check(full,'AI 投研')
  t.click('demo')
  t.click('page','AI 投研')
  t.check(regular,'盯盘')
  t.click('more')
  for(const action of ['tasks','dsh','layoutMenu','menu','desktop']){
    assert.ok(t.dialog.innerHTML.includes('data-i="'+action+'"'))
  }
  t.click('close')
  t.click('scheme')
  assert.equal(t.host.dataset.theme,'雾紫深色')
  t.click('import')
  t.click('load')
  t.check(regular,'盯盘')
  assert.match(t.ui.innerHTML,/本地 CSV/)
  for(const name of regular){
    t.click('page',name)
    t.check(regular,name)
  }
  t.click('useStore')
  t.check(full,'盯盘')
  assert.deepEqual(t.calls,[['investStore',true]])

  const prefs = new Map([['invest.main',JSON.stringify({theme:'冰蓝'})]])
  const next = terminal([],prefs)
  await next.open()
  assert.equal(next.host.dataset.theme,'雾紫浅色')
  next.click('demo')
  next.click('layoutMenu')
  for(const name of ['雾紫浅色','雾紫深色','黑金','冰蓝']){
    assert.ok(next.dialog.innerHTML.includes('data-i="theme" data-v="'+name+'"'))
    next.click('theme',name)
    assert.equal(next.host.dataset.theme,name)
    assert.equal(JSON.parse(prefs.get('invest.practice')).theme,name)
    next.click('layoutMenu')
  }
  next.click('theme','雾紫深色')
  next.env.practice = false
  await next.open()
  assert.equal(next.host.dataset.theme,'冰蓝')
  const reopened = terminal([],prefs)
  await reopened.open()
  assert.equal(reopened.host.dataset.theme,'雾紫深色')
  const system = terminal([])
  system.env.window.matchMedia = ()=>({matches:true})
  await system.open()
  assert.equal(system.host.dataset.theme,'雾紫深色')
  const orbit=terminal([])
  orbit.env.document.documentElement={dataset:{skin:'orbit',theme:'dark'}}
  await orbit.open()
  assert.equal(orbit.host.dataset.theme,'冰蓝')
  orbit.env.document.documentElement.dataset.theme='light'
  orbit.listeners['symbio-appearance']()
  assert.equal(orbit.host.dataset.theme,'雾紫浅色')
  orbit.click('demo')
  orbit.click('layoutMenu')
  orbit.click('theme','黑金')
  orbit.env.document.documentElement.dataset.theme='dark'
  orbit.listeners['symbio-appearance']()
  assert.equal(orbit.host.dataset.theme,'黑金')
  console.log('OK: four palettes, initial appearance, Orbit sync, per-zone preferences and reopen')

  const empty = terminal([])
  await empty.open()
  assert.match(empty.ui.innerHTML,/建立你的投资数据库/)
  assert.match(empty.ui.innerHTML,/如何开始 AI 投研/)
  empty.click('researchStart')
  assert.match(empty.dialog.innerHTML,/添加并同步/)
  assert.match(empty.dialog.innerHTML,/授权后再生成回答/)
  assert.match(empty.dialog.innerHTML,/data-i="database"/)
  empty.click('close')
  assert.doesNotMatch(empty.ui.innerHTML,/data-i="page"/)
  empty.click('demo')
  empty.check(regular,'盯盘')
  assert.match(empty.ui.innerHTML,/data-i="researchStart"/)
  empty.click('researchStart')
  assert.doesNotMatch(empty.dialog.innerHTML,/data-i="useStore"/)
  assert.deepEqual(empty.calls,[['investStore',true]])
  console.log('OK: empty store, live startup, seven and five pages, demo, temporary CSV and return')
}
main().catch(error=>{console.error(error);process.exitCode=1})
