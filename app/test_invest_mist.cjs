'use strict'
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const InvestMarket = require('./invest_market.js')

function setup(){
  let page, resize, disposed = false, focused, calls = []
  const env = {
    crypto:require('node:crypto').webcrypto,setTimeout,
    InvestMarket, Invest:{register:(name,p)=>{if(name==='AI 投研') page=p}},
    html:x=>String(x).replaceAll('<','&lt;'), S:{available:false},
    ResizeObserver:class{
      constructor(fn){resize=fn}
      observe(){}
      disconnect(){disposed=true}
    },
    api:async (...args)=>{calls.push(args);throw Error('Unexpected request')}
  }
  vm.runInNewContext(fs.readFileSync(require.resolve('./invest_ai.js'),'utf8'),env)
  const s = {...InvestMarket.demo()[0], name:'合成光电',events:[],
    research:{label:'年报',question:'如何核对？',history:[],items:[]}}
  const v = {live:true,work:{},page:'AI 投研',code:s.code,pool:[s],
    db:{indices:[],daily:{history:[],day:'2026-05-19'}}}
  const nodes = {}
  for(const key of ['.mist-shell','.mist-stage','#researchSide','.mist-fold','.mist-scrim','#aiQuestion',
    '.mist-page','.mist-scan','.mist-zoom','.mist-original','.mist-retry','.mist-issue','.mist-scan img',
    '#mistCompare','#mistFollow','#mistAt','.mist-results','.mist-end [role=status]',
    '.mist-panel','.mist-count','[data-v="applyDocs"]','#mistPlan','#mistPlanMode','#mistMode span','.mist-docs span','.mist-dock .mist-actions small',
    '.mist-thread','#mistVersion','.mist-wait','#mistQuestion','#mistMode','.mist-feedback','[data-i=aiSend]']){
    nodes[key]={isConnected:true,querySelectorAll:()=>[],style:{},classList:{toggle(){}},addEventListener(type,fn){this[type]=fn},matches:()=>false,
      setAttribute(k,v){this[k]=v},focus(){focused=key}}
  }
  nodes['#mistQuestion'].value=''
  const q = k=>nodes[k]
  const main=q('.mist-shell'), side=q('#researchSide'), fold=q('.mist-fold')
  main.clientWidth=1200
  side.querySelector=()=>side
  const c={v,s,zone:true,bars:s.bars,active:()=>true,render(){},q,
    tabs:()=>'',btn:(a,t)=>'<button data-i="'+a+'">'+t+'</button>',
    fmt:String,colored:String,badge:()=>'',spark:()=>''}
  return {c,page,main,side,fold,env,calls,resize:()=>resize(),disposed:()=>disposed,focused:()=>focused}
}

function checkSide(){
  const {c,page,main,side,fold,calls,resize,disposed,focused}=setup()
  c.v.aiQueue=true
  assert.doesNotMatch(page.view(c),/近期研究/)
  const peer={...c.s,name:'<虚构公司>',code:'600001.SH',research:{history:[{id:'old',created:'2026-05-19'}]}}
  c.v.pool.push(peer)
  assert.match(page.view(c),/近期研究[\s\S]*&lt;虚构公司>/)
  const dispose=page.bind(c)
  assert.equal(side.hidden,false)
  const text=c.q('#aiQuestion')
  text.value='保留当前研究'
  text.oninput({target:text})
  main.scrollTop=100
  fold.onclick()
  assert.equal(side.hidden,true)
  assert.equal(fold['aria-expanded'],'false')
  fold.onclick()
  assert.equal(main.scrollTop,100)
  assert.equal(c.v.work.reviews.get(c.v.code).question,text.value)
  main.clientWidth=640
  resize()
  assert.equal(side.hidden,true)
  fold.onclick()
  assert.equal(c.q('.mist-stage').inert,true)
  assert.equal(focused(),'#researchSide')
  main.onkeydown({key:'Escape',preventDefault(){},stopPropagation(){}})
  assert.equal(side.hidden,true)
  assert.equal(c.q('.mist-stage').inert,false)
  assert.equal(focused(),'.mist-fold')
  page.action(c,'aiRecent','unknown')
  assert.equal(c.v.code,c.s.code)
  page.action(c,'aiRecent',peer.code)
  assert.equal(c.v.code,peer.code)
  assert.equal(calls.length,0)
  dispose()
  assert.ok(disposed())
  console.log('OK: local history, sidebar collapse, keyboard dismissal, focus and cleanup')
}
checkSide()

async function checkReenteredResearch(){
  const {c,page,env}=setup(),{v,s}=c
  const messages=[]
  let release
  env.toast=x=>messages.push(x)
  env.api=()=>new Promise(resolve=>{release=resolve})
  const run={code:s.code,id:'prior',revision:2,practice:true}
  c.pop={open:true,close(){this.open=false}}
  const draft={text:'核对利润',task:'快速问答'}
  v.studyDrafts=new Map([[s.code,draft]])
  v.confirm={ticket:'once',scope:{valid:()=>true},run,home:true,edit:{text:draft.text},
    body:{question:draft.text,task:draft.task,code:s.code}}
  page.action(c,'aiSend')
  assert.equal(v.reviewBusy,s.code)
  // Returning to the same company and same question must not revive the earlier screen.
  const lookup=c.q,secondShell={},submit={disabled:true}
  c.q=key=>key==='.mist-shell'?secondShell:key==='.mist-submit'?submit:lookup(key)
  let paints=0
  c.render=()=>paints++
  const fresh={...draft,picks:['different-sources']}
  v.studyDrafts.set(s.code,fresh)
  release({id:'authorized-result',question:draft.text})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(s.research.history.length,1)
  assert.equal(v.reviewBusy,'')
  assert.equal(v.aiAnswer,undefined)
  assert.equal(v.studyDrafts.get(s.code),fresh)
  assert.equal(paints,0)
  assert.equal(submit.disabled,false)
  assert.equal(v.activeStep,undefined)
}
checkReenteredResearch().catch(error=>{console.error(error);process.exitCode=1})

async function checkLanding(){
  const {c,page,env,calls}=setup()
  const {s,v,q}=c, text=q('#mistQuestion')
  const enter=extra=>text.onkeydown({key:'Enter',preventDefault(){},...extra})
  const run={code:s.code,id:'example',revision:2,practice:true,budget:{remaining:3,limit:3}}
  let content, close, release
  c.pop = {open:false,addEventListener(type,f){close=f},close(){this.open=false;close?.();this.onclose?.()}}
  c.dialog=(title,body)=>{content=body;c.pop.open=true}
  const tick=()=>new Promise(resolve=>setImmediate(resolve))
  env.api=(op,payload,zone)=>{
    calls.push([op,payload,zone])
    return new Promise(resolve=>{release=resolve})
  }
  env.toast=()=>{}
  assert.match(page.view(c),/还没有可核对的材料/)
  s.research.items.push({id:'E1',text:'<合成>',source:'原文',title:'年报',date:'2025-10-24'})
  const markup=page.view(c)
  assert.match(markup,/今天想研究什么/)
  assert.match(markup,/<b>研究线索<\/b>/)
  v.db.daily.day='2025-10-24'
  assert.match(page.view(c),/<b>今日发现<\/b>/)
  assert.doesNotMatch(markup,/继续研究|跟踪假设|云川精密/)
  const dispose=page.bind(c)
  enter()
  assert.match(q('.mist-feedback').textContent,/请先写/)
  assert.equal(page.hasDraft(v),false)
  text.value='需要核对的<问题>'
  text.compositionstart()
  enter()
  text.compositionend()
  assert.equal(page.hasDraft(v),true)
  enter({isComposing:true})
  enter({keyCode:229})
  enter({shiftKey:true})
  enter({repeat:true})
  const command=k=>page.action(c,'aiPanel',k)
  page.action(c,'aiModes')
  command('反证研究')
  assert.match(page.view(c),/需要核对的&lt;问题>/)
  assert.match(page.view(c),/反证研究<\/span>/)
  page.action(c,'aiMaterials')
  assert.match(content,/&lt;合成>/)
  c.pop.close()
  assert.equal(calls.length,0)

  enter()
  assert.equal(calls.length,0)
  assert.equal(v.mistPanel.num,'03')
  q('#mistPlan').oninput({target:{value:'修改中的问题'}})
  c.pop.oncancel({preventDefault(){}})
  assert.match(content,/放弃修改[\s\S]*继续编辑/)
  command('resume')
  assert.match(content,/修改中的问题/)
  command('cancel');command('discard')
  assert.equal(c.pop.open,false)
  assert.equal(text.value,'需要核对的<问题>')
  enter()
  command('docs')
  assert.equal(v.mistPanel.num,'01')
  q('.mist-panel').onchange({target:{dataset:{pick:0},checked:false}})
  assert.equal(q('[data-v="applyDocs"]').disabled,true)
  command('cancel')
  command('authorize');command('authorize')
  assert.equal(calls.length,1)
  assert.equal(calls[0][0],'investStepPreview')
  assert.equal(calls[0][1].scene,'invest')
  assert.ok(calls[0][1].requestId)
  assert.equal(calls[0][1].task,'反证研究')
  assert.equal(calls[0][2],true)
  c.pop.close();text.value='新问题';text.oninput()
  release({run,ticket:'outdated',prompt:'过期内容'})
  await tick()
  assert.equal(c.pop.open,false)
  assert.equal(v.confirm,undefined)
  enter();command('authorize')
  release({run,runtime:{error:'模型未配置'},prompt:'预览'})
  await tick()
  assert.doesNotMatch(content,/data-i="aiSend"/)
  c.pop.close()
  enter();command('authorize')
  release({run,ticket:'discard',prompt:'预览'})
  await tick()
  c.pop.close()
  assert.equal(v.confirm,undefined)
  assert.equal(v.studyDrafts.get(s.code).text,'新问题')
  enter();command('authorize')
  release({run,ticket:'once',prompt:'正文',runtime:{model:'模拟路由'}})
  await tick()
  assert.match(content,/正文/)
  assert.equal(calls.filter(x=>x[0]==='investRunRevoke').length,2)
  assert.match(content,/剩余 3 \/ 3 次/)
  assert.ok(calls.every(x=>['investStepPreview','investRunRevoke'].includes(x[0])))
  page.action(c,'aiSend')
  page.action(c,'aiSend')
  assert.equal(calls.filter(x=>x[0]==='investStepGenerate').length,1)
  assert.equal(calls.at(-1)[1].ticket,'once')
  assert.deepEqual(Object.keys(calls.at(-1)[1]).sort(),['code','revision','run','scene','ticket'])
  release({id:'saved',created:'2026-05-19T10:00',question:'新问题'})
  await tick()
  assert.equal(v.studyDrafts.has(s.code),false)
  assert.equal(s.research.history[0].id,'saved')
  assert.equal(v.aiAnswer.id,'saved')
  dispose()
  page.action(c,'aiHome')
  assert.match(page.view(c),/继续研究/)
  const leave=page.bind(c)
  text.value='离开前输入';text.oninput()
  assert.equal(page.memo(c).question,'离开前输入')
  assert.equal(page.memo(c).thesis,'')
  enter();command('authorize');c.pop.close()
  leave()
  release({run,ticket:'late',prompt:'过期内容'})
  await tick()
  assert.equal(c.pop.open,false)
  assert.equal(v.confirm,undefined)
  console.log('OK: IME, draft continuity, local evidence, preview invalidation and single confirmation')
}
checkLanding().catch(error=>{console.error(error);process.exitCode=1})

async function checkReader(){
  const {c,page,calls,env}=setup()
  const {s,v,q}=c,code=s.code
  const item={id:'E3',code,title:'同口径核验',source:'合成',date:'2026-05-19',
    version:'123456789abcdef',text:'原版<金额>',calculation:{formula:'同期比较',values:['原值']}}
  const point=(year,profit,cash)=>({start:year+'-01-01',term:year+'-12-31',profit,cash,
    version:'0123456789abcd',ratio:cash/profit*100})
  const figure={ref:'E3',kind:'consolidated',source:'本地三表',unit:'CNY',code,report:'年报',
    points:[point(2024,4626000000,5370000000),point(2025,6175000000,3221000000)],
    pins:{net:{id:'file',digest:'hash',page:2,line:2,quote:'净利润 61.75',scale:1e8}}}
  const result={figure,ask:'如何复核？'}
  for(const key of ['finding','hypothesis','counter','test'])result[key]={text:key,refs:['E3']}
  const h={id:'old',question:'<旧问题>',created:'2026-05-20T10:00',items:[item],
    model:'示例',task:'解释变化',result,audit:{snapshot:'stub'}}
  const latest={...h,id:'latest',question:'最新问题',created:'2026-05-21T12:00',items:[{...item,text:'本期'}],
    result:{...result,figure:undefined}}
  s.research.history=[latest,h]
  s.research.items=latest.items
  let output,closed,resolve,task
  c.pop={open:false,close(){this.open=false;closed?.();this.onclose?.()},addEventListener(k,f){closed=f}}
  c.dialog=(title,text)=>{output=title+text;c.pop.open=true}
  c.draft=x=>{task=x}
  env.toast=()=>{}
  env.api=(...args)=>{calls.push(args);return new Promise(done=>{resolve=done})}
  const tick=()=>new Promise(done=>setImmediate(done))
  const act=(a,k='')=>page.action(c,a,k)
  const text=q('#mistQuestion')
  act('aiRecent',code)
  assert.match(page.view(c),/最新问题/)
  let dispose=page.bind(c)
  c.render=()=>{dispose();dispose=page.bind(c)}
  const switchTo=value=>q('#mistVersion').onchange({target:{value}})
  switchTo('old')
  const initial=page.view(c)
  assert.match(initial,/&lt;旧问题>/)
  assert.match(initial,/52\.16%/)
  assert.match(initial,/同比 -63\.92 个百分点/)
  assert.match(initial,/材料已有变化/)
  assert.match(initial,/合并净利润 2 页/)
  assert.match(initial,/反向线索[\s\S]+还需核实/)
  assert.equal(page.memo(c).question,h.question)
  act('aiDraft')
  assert.match(task.evidence,/原版<金额>/)
  assert.doesNotMatch(task.evidence,/本期/)
  act('aiCite','E3')
  assert.match(output,/原版&lt;金额>/)
  assert.doesNotMatch(output,/本期/)
  act('aiCalc')
  assert.match(output,/经营现金流 ÷ 合并净利润/)
  assert.match(output,/2025 年[\s\S]*61.75[\s\S]*32.21/)
  act('aiCalc','0')
  assert.match(output,/净现比 · 2024 年[\s\S]*116.08%/)
  assert.doesNotMatch(output,/合并净利润 2 页/)
  c.pop.close()
  assert.equal(calls.length,0)
  q('.mist-wait').isConnected=true
  act('aiPin','net')
  assert.equal(calls[0][0],'investFilingOpen')
  assert.equal(calls[0][1].expectedDigest,'hash')
  assert.equal(calls[0][1].page,2)
  const pdf={doc:{code,id:'file',title:'合成',date:'2026-04-28',digest:'hash'},
    pages:[{}, {page:2,text:'报告\n净利润 61.75\n<下一行>'}]}
  resolve(pdf)
  await tick()
  assert.match(output,/<mark>净利润 61.75<\/mark>/)
  assert.match(output,/&lt;下一行>/)
  const pane=q('.mist-scan'),image=q('.mist-scan img'),toggle=q('.mist-original')
  pane.isConnected=true;pane.hidden=true;image.hidden=true
  q('.mist-page').querySelector=()=>null
  toggle.onclick()
  assert.equal(calls.length,2)
  assert.equal(calls[1][0],'investFilingImage')
  assert.equal(calls[1][1],calls[0][1])
  toggle.onclick();toggle.onclick()
  assert.equal(calls.length,2)
  resolve({image:'https://invalid.example/'})
  await tick()
  assert.equal(image.src,undefined)
  assert.equal(q('.mist-retry').hidden,false)
  q('.mist-retry').onclick()
  resolve({image:'data:image/jpeg;base64,fixture'})
  await tick()
  image.onload()
  assert.equal(image.hidden,false)
  toggle.onclick();toggle.onclick()
  assert.equal(calls.length,3)
  assert.equal(q('.mist-zoom').hidden,false)
  for(const changes of [{digest:'other'},{code:'wrong'}]){
    act('aiPin','net')
    resolve({...pdf,doc:{...pdf.doc,...changes}})
    await tick()
    assert.match(output,/不符/)
    assert.doesNotMatch(output,/<mark>/)
  }
  act('aiPin','net')
  c.pop.close()
  resolve(pdf)
  await tick()
  assert.equal(c.pop.open,false)
  act('aiChallenge')
  assert.match(output,/待验证的解释/)
  act('aiSuggest','challenge')
  assert.equal(c.pop.open,false)
  assert.match(text.value,/反证/)
  act('aiSuggest','ask')
  assert.match(text.value,/反证/)
  text.value='';text.oninput()
  act('aiSuggest','ask')
  assert.equal(text.value,result.ask)
  act('aiStudy');act('aiPanel','authorize')
  const [op,body,zone]=calls.at(-1)
  assert.equal(op,'investStepPreview')
  assert.equal(zone,true)
  assert.equal(body.previous,'old')
  assert.deepEqual(body.items,latest.items)
  assert.equal(body.task,'跟踪假设')
  assert.equal(body.question,result.ask)
  resolve({run:{id:'key',revision:2,code,practice:true,budget:{remaining:3,limit:3}},ticket:'ok',prompt:'带所选版本'})
  await tick()
  act('aiSend')
  assert.equal(calls.at(-1)[0],'investStepGenerate')
  switchTo('latest')
  resolve({...latest,id:'new'})
  await tick()
  assert.equal(v.aiAnswer.id,'latest')
  assert.doesNotMatch(page.view(c),/52\.16%|如何复核？<\/textarea>/)
  switchTo('old')
  assert.match(page.view(c),/如何复核？<\/textarea>/)
  const bookmark=page.capture(c)
  switchTo('latest')
  page.restore(c,bookmark)
  assert.equal(v.aiAnswer.id,'old')
  assert.match(page.view(c),/如何复核？<\/textarea>/)
  const originalGo=c.go
  let reopen
  c.go=(name,opts)=>{assert.equal(name,'研究');opts.prepare(c);reopen=opts.reopen}
  act('aiCalcPage','0')
  assert.equal(v.work.finTarget.version,figure.points[0].version)
  page.reopen(c,reopen)
  assert.match(output,/计算过程/)
  c.pop.close()
  c.go=originalGo
  h.audit=null
  assert.match(page.view(c),/引用待复核/)
  assert.match(page.view(c),/mist-excerpt[\s\S]+原版&lt;金额>/)
  assert.doesNotMatch(page.view(c),/52\.16%/)
  h.audit={snapshot:'stub'}
  item.code='other'
  assert.match(page.view(c),/引用失效/)
  assert.doesNotMatch(page.view(c),/52\.16%|已核引用/)
  act('aiCite','E3')
  assert.doesNotMatch(output,/原版/)
  item.code=code
  h.result.figure={...figure,kind:'summary',pins:{},growth:null,points:[{...figure.points[1],cash:-2,profit:0}]}
  assert.match(page.view(c),/归母净利润[\s\S]*经营现金流同比[\s\S]*不可比/)
  assert.doesNotMatch(page.view(c),/NaN|Infinity|52\.16%/)
  h.result.figure={...figure,kind:'price',unit:'HKD',growth:-25,pins:{},
    points:[{date:'2026-05-18',close:12},{date:'2026-05-19',close:9}]}
  assert.match(page.view(c),/收盘走势[\s\S]*HKD[\s\S]*-25.00%/)
  const peer={...s,code:'688991.SH',research:{...s.research,history:[]}}
  const other=page.view({...c,s:peer})
  assert.doesNotMatch(other,/旧问题|如何复核|52\.16%/)
  dispose()
  console.log('OK: version-pinned answer, calculation, original page, invalid references and scoped follow-up')
}
checkReader().catch(error=>{console.error(error);process.exitCode=1})

async function checkPanels(){
  const {c,page,calls,env}=setup()
  const {s,v,q}=c
  let output
  c.dialog=(title,text)=>{output=title+text;c.pop.open=true}
  c.pop={open:false,close(){this.open=false;this.onclose?.()}}
  const tick=()=>new Promise(done=>setImmediate(done))
  const act=(a,k='')=>page.action(c,a,k),hit=k=>act('aiPanel',k)
  const item={id:'E1',code:s.code,version:'A',date:'2026-03-20',source:'合成年报',title:'年报',text:'合成摘要'}
  const result=Object.fromEntries(['finding','counter','hypothesis','test'].map(k=>[k,{text:'旧判断',refs:['E1']}]))
  const old={id:'old',created:'2026-04-28T18:00:00+08:00',question:'比较',items:[item],result}
  const fresh={...old,id:'new',created:'2026-04-29T18:00:00+08:00',items:[{...item,version:'B'}],
    result:{...result,finding:{text:'新增判断',refs:['E1']}}}
  const row={uid:'period-2025-12-31',title:'早期披露',source:'合成',start:'2025-01-01',term:'2025-12-31',
    unit:'CNY',evidence:{visible:'2026-04-28T10:00:00Z',version:'first'}}
  s.currency='HKD'
  s.events=[{...row,title:'修订版本',earlier:[row],evidence:{visible:'2026-04-29T10:00:00Z',version:'second'}},
    {...row,title:'未知时点',evidence:{visible:'',version:'unknown'}}]
  s.research={history:[fresh,old],items:fresh.items}
  v.db.now='2026-04-30T10:00:00+08:00'
  act('aiBasis')
  assert.match(output,/HKD[\s\S]+CNY[\s\S]+second[\s\S]+阻止直接换算/)
  v.pool.push({...s,code:'600100.SH'})
  s.research.profile={code:s.code,term:row.term,start:row.start,unit:'CNY',previousUnit:'HKD',fiscal:'12-31',version:'v2'}
  act('aiBasis')
  assert.match(output,/存在同名证券[\s\S]*HKD → CNY[\s\S]*12-31/)
  act('aiRecent',s.code)
  act('aiBasis')
  assert.match(output,/缺少可核实的报告/)
  assert.doesNotMatch(output,/second/)
  act('aiCompare')
  assert.match(output,/新增材料 1[\s\S]+移出材料 1[\s\S]+旧判断[\s\S]+新增判断/)
  assert.match(output,/较早 · 2026-04-28 18:00[\s\S]+较新 · 2026-04-29 18:00/)
  hit('read')
  assert.equal(v.aiAnswer.id,'old')
  act('aiAskHere','cite/E1')
  q('#mistFollow').value='保留追问';q('#mistFollow').oninput()
  hit('back')
  act('aiAskHere','cite/E1')
  assert.match(output,/保留追问/)
  hit('plan')
  assert.equal(v.mistPanel.num,'11')
  assert.equal(calls.length,0)
  act('aiAsOf')
  const at=value=>{q('#mistAt').value=value;q('#mistAt').oninput();return q('.mist-results').innerHTML}
  assert.match(at('2026-04-28T18:00'),/早期披露/)
  assert.doesNotMatch(at('2026-04-28T18:00'),/修订版本|未知时点/)
  assert.match(at('2026-04-29T18:00'),/修订版本/)
  assert.doesNotMatch(at('2026-04-29T18:00'),/早期披露|未知时点/)
  assert.match(at('2026-04-28T17:59'),/还没有/)
  assert.match(at('2026-05-01T18:00'),/不晚于/)
  assert.equal(v.cut,undefined)
  assert.equal(old.result.finding.text,'旧判断')
  v.db.daily.clock={enabled:true,time:'18:00',model:'合成'}
  v.inbox={auto:{code:s.code,remaining:2}}
  v.confirm={ticket:'unused'}
  act('aiScope')
  assert.equal(v.confirm,undefined)
  hit('clock')
  assert.equal(calls.length,0)
  let ok=false
  env.api=async(...args)=>{calls.push(args);return {enabled:!ok}}
  hit('alerts');hit('alerts');await tick()
  assert.equal(calls.length,1)
  assert.ok(v.inbox.auto)
  assert.match(q('.mist-end [role=status]').textContent,/重试/)
  ok=true
  hit('alerts');await tick()
  assert.equal(v.inbox.auto,null)
  assert.equal(calls.at(-1)[0],'investAlertPermit')
  assert.equal(calls.at(-1)[2],true)
  c.zone=false
  act('aiScope')
  hit('clock');await tick()
  assert.equal(calls.at(-1)[0],'investClockSet')
  assert.equal(calls.at(-1)[2],false)
  assert.ok(calls.every(x=>x[1].enabled===false))
  assert.equal(v.db.daily.clock.enabled,false)
  console.log('OK: currency gaps, revision cutoffs, immutable comparisons, stale excerpts and scoped revocation')
}
checkPanels().catch(error=>{console.error(error);process.exitCode=1})

async function checkRuns(){
  const {page,c,env,calls}=setup()
  const {s,q}=c,text=q('#mistQuestion')
  const tick=()=>new Promise(resolve=>setImmediate(resolve))
  const act=(a,k)=>page.action(c,a,k),cmd=k=>act('aiPanel',k)
  s.research.items=[{id:'E1',code:s.code,text:'合成',source:'原文',title:'年报',date:'2025-10-24'}]
  let output, r={id:'run1',code:s.code,revision:2,practice:true,budget:{remaining:3,limit:3,calls:0,uncertain:0},
    question:'核对当前材料',task:'解释变化',status:'awaiting',done:1,created:'2026-12-27T11:30',number:1,
    steps:[{status:'done'},{status:'awaiting'},{status:'pending'}]}
  c.pop={open:false,close(){this.open=false;this.onclose?.()}}
  c.dialog=(title,body)=>{output=title+body;c.pop.open=true}
  env.toast=()=>{}
  env.api=async (op,payload,zone)=>{
    calls.push([op,payload,zone])
    assert.equal(zone,true)
    assert.equal(payload.scene,'invest')
    if(op==='investRunList')return {items:[r]}
    if(op==='investRunRead')return r
    if(op==='investRunResume')return r={...r,status:'awaiting',revision:4}
    if(op==='investRunPause')return r={...r,status:'paused',revision:6}
    if(op==='investRunCancel')return r={...r,status:'cancelled',revision:7}
    if(op==='investStepPreview')return {run:r,ticket:'test',prompt:'合成',runtime:{model:'test'}}
    if(op==='investStepGenerate'){
      r={...r,status:'failed',revision:3,budget:{...r.budget,remaining:2,calls:1}}
      throw Error('本次请求超时')
    }
    if(op==='investRunRevoke')return r={...r,revision:5}
    throw Error('unexpected request')
  }
  const dispose=page.bind(c)
  text.value=r.question;text.oninput()
  act('aiStudy');cmd('authorize');await tick()
  act('aiSend');await tick()
  assert.match(output,/本次请求超时/)
  cmd('retry');await tick()
  assert.deepEqual(calls.slice(-3).map(x=>x[0]),['investRunRead','investRunResume','investStepPreview'])
  assert.equal(calls.at(-1)[1].run,r.id)
  assert.match(output,/剩余 2 \/ 3 次/)
  cmd('edit');await tick()
  assert.equal(calls.at(-1)[0],'investRunRevoke')
  q('#mistPlan').oninput({target:{value:'修改研究范围'}})
  cmd('authorize');await tick()
  assert.equal(calls.at(-1)[1].replaces,r.id)
  assert.equal(calls.at(-1)[1].revision,5)
  c.pop.close()
  act('aiRuns');await tick()
  assert.match(output,/已完成 1\/3 步/)
  cmd(r.id);await tick()
  assert.match(output,/暂停/)
  cmd('Pause');await tick()
  assert.match(output,/已暂停/)
  cmd('Cancel');await tick()
  assert.match(output,/已取消/)
  assert.doesNotMatch(output,/核对授权/)
  assert.equal(calls.filter(x=>x[0]==='investStepGenerate').length,1)
  dispose()
  console.log('OK: step preview, retry budget, edit revocation and run controls')
}
checkRuns().catch(error=>{console.error(error);process.exitCode=1})

async function checkSavedReports(){
  const {c,page,env,calls}=setup()
  const {s,v}=c,code=s.code
  const item={id:'E1',code,title:'本期披露',text:'合成',version:'old1'}
  const part={text:'旧版合成回答',refs:['E1']}
  const result={finding:part,hypothesis:part,counter:part,test:part,ask:'是否复核？'}
  result.figure={kind:'price',ref:'E1',unit:'HKD',code,source:'合成收盘',growth:20,
    points:[{date:'2026-12-23',close:10,source:'合成'},{date:'2026-12-24',close:12,source:'合成'}]}
  const review={id:'r1',run:'run1',planVersion:'plan1',question:'归档问题',task:'解释变化',
    created:'2026-12-27T12:00',model:'fixture',items:[item],result,audit:{snapshot:'approved'}}
  const report={id:'saved',review:'r1',code,practice:true,number:2,question:review.question,
    created:review.created,planVersion:'plan1'}
  let output
  c.pop={open:false,close(){this.open=false;this.onclose?.()}}
  c.dialog=(title,body)=>{output=title+body;c.pop.open=true}
  env.toast=()=>{}
  env.api=async (op,args,practice)=>{
    assert.equal(practice,true)
    calls.push(op)
    if(op==='investRunRead')return {code,id:'run1',revision:6,review:review.id,planVersion:'plan1'}
    if(op==='investReportSave'){
      assert.equal(args.run,'run1')
      assert.equal(args.revision,6)
      return {report,review}
    }
    if(op==='investRunList')return {items:[]}
    if(op==='investReportList')return {items:[report]}
    if(op==='investReportRead')return {report,review,references:{calculations:{'E1:growth':'verified'}}}
    if(op==='investCalculationRead'){
      assert.equal(args.planVersion,'plan1')
      assert.equal(args.id,'verified')
      const record={code,id:'verified',formula:'首尾收盘',formulaVersion:1,value:'20',inputs:['end','start']}
      const inputs=[12,10].map((value,i)=>({code,id:record.inputs[i],value,unit:'HKD',version:'first',term:'2026-12'}))
      return {record,inputs}
    }
    throw Error(op)
  }
  s.research.history=[review]
  v.aiAnswer={id:'r1',code}
  const click=async (a,k)=>{
    page.action(c,a,k)
    await new Promise(resolve=>setImmediate(resolve))
  }
  await click('aiSummary')
  assert.match(output,/保存本版/)
  await click('aiSaveReport')
  assert.match(output,/已保存 v2/)
  c.pop.close()
  s.research.history=[]
  await click('aiHome')
  await click('aiRuns')
  await click('aiPanel','reports')
  assert.match(output,/归档问题/)
  await click('aiPanel','saved')
  assert.match(page.view(c),/已存报告 v2[\s\S]*旧版合成回答/)
  await click('aiCalc','')
  assert.match(output,/核对原值记录/)
  await click('aiVerifyCalc','1')
  assert.match(output,/已核对计算记录[\s\S]*12 HKD[\s\S]*10 HKD/)
  assert.deepEqual(calls,['investRunRead','investReportSave','investRunList','investReportList','investReportRead','investCalculationRead'])
  console.log('OK: explicit report save and reopening outside recent review history')
}
checkSavedReports().catch(error=>{console.error(error);process.exitCode=1})

function checkIntents(){
  const {c,page,calls}=setup(),{s,v,q}=c
  let content
  c.pop={open:false,close(){this.open=false;this.onclose?.()}}
  c.dialog=(t,b)=>{content=t+b;c.pop.open=true}
  s.name='合成设备'
  s.code=v.code='600111.SH'
  const other={...s,code:'00111.HK',currency:'HKD',research:{items:[],history:[]}}
  s.research.items=[{code:s.code,id:'E1',title:'报表',text:'摘要'}]
  v.pool.push(other)
  v.db.watch={'00111.HK':{alias:'香江设备'}}
  const act=(a,k)=>page.action(c,a,k)
  const type=value=>{q('#mistQuestion').value=value;q('#mistQuestion').oninput()}
  const dispose=page.bind(c)
  const pairs=[['如何解释？','快速问答'],['深入研究公司','公司深度研究'],['看看年报','财报精读'],
    ['与同行比较','同行对比'],['上游有什么变化','产业研究'],['如何推翻假设','反证研究'],['回测这个信号','假设验证'],['我的持仓','组合复核']]
  for(const [text,mode] of pairs){
    type(text)
    assert.equal(q('#mistMode span').textContent,mode)
    act('aiModes')
    for(const [,x] of pairs)assert.ok(content.includes(x))
    act('aiPanel',mode)
    assert.equal(q('#mistQuestion').value,text)
    act('aiStudy')
    if(mode==='组合复核')assert.match(content,/独立授权[\s\S]*bkMine/)
    else if(mode==='假设验证')assert.match(content,/sampleOpen/)
    else assert.ok(content.includes('研究计划预览')&&content.includes(mode))
    c.pop.close();act('aiModes');act('aiPanel','auto')
  }
  type('合成设备盈利质量如何？');act('aiStudy')
  assert.match(content,/请选择本轮主标的/)
  assert.match(content,/00111.HK/)
  act('aiPanel',s.code)
  assert.equal(v.mistPanel.num,'03')
  assert.match(content,/6 项研究内容/)
  act('aiPanel','option-peers')
  assert.match(content,/5 项研究内容/)
  assert.match(content,/依据本公司三表/)
  act('aiPanel','option-peers')
  assert.match(content,/6 项研究内容/)
  q('#mistPlan').oninput({target:{value:'00003.HK 的年报'}})
  act('aiPanel','authorize')
  assert.match(content,/当前行情库没有/)
  c.pop.close();type('香江设备 年度财报');act('aiStudy')
  assert.match(content,/问题指向另一只证券/)
  c.pop.close();type('600111.SH 合成设备财报');act('aiStudy')
  assert.equal(v.mistPanel.num,'03')
  assert.equal(calls.length,0)
  dispose()
  console.log('OK: eight local intents, ambiguous A/H names, alias, scope edits and private review isolation')
}
checkIntents()

async function checkLiveSteps(){
  const {c,page,env,calls}=setup(),{v,s,q}=c
  let output,finish
  const timers=[]
  env.setTimeout=f=>timers.push(f)
  const tick=()=>new Promise(resolve=>setImmediate(resolve))
  const item={code:s.code,id:'E1',title:'财报摘要',text:'本机材料',source:'披露'}
  s.research.items=[item]
  const r={id:'flow',revision:2,code:s.code,practice:true,question:'解释这次变化',task:'快速问答',
    plan:{items:[item]},steps:[{status:'done'},{status:'running'},{status:'pending'}],done:1,
    status:'running',inFlight:true,budget:{remaining:2,calls:0,uncertain:1},
    attempts:[{status:'running',route:{model:'离线替身'}}]}
  let target,focused,scrolled
  const source={querySelector:()=>({focus(){focused=true}}),scrollIntoView(){scrolled=true}}
  const section={querySelector:k=>{target=k;return source}}
  const query=c.q
  c.q=k=>k==='.mist-product'?section:query(k)
  c.pop={open:false,close(){this.open=false;this.onclose?.()}}
  c.dialog=(title,body)=>{output=title+body;c.pop.open=true}
  env.toast=()=>{}
  env.api=async op=>{
    calls.push(op)
    if(op==='investStepPreview')return {run:r,ticket:'test',prompt:'材料'}
    if(op==='investStepGenerate')return new Promise(resolve=>{finish=resolve})
    if(op==='investRunRead')return r
    throw Error(op)
  }
  const dispose=page.bind(c)
  const act=(a,k)=>page.action(c,a,k)
  q('#mistQuestion').value=r.question;q('#mistQuestion').oninput()
  act('aiStudy');act('aiPanel','authorize');await tick()
  act('aiSend');await timers.shift()()
  assert.match(output,/研究进度[\s\S]*AI 分析中[\s\S]*离线替身/)
  act('aiPanel','step-0')
  assert.match(section.innerHTML,/本机材料/)
  const part={text:'已核对',refs:['E1']}
  r.answer={id:'result',items:[item],result:{finding:part,hypothesis:part,test:part,counter:part}}
  Object.assign(r,{inFlight:false,revision:3,review:'result',done:3,status:'completed'})
  r.steps.forEach(x=>{x.status='done'})
  finish(r.answer);await tick()
  assert.equal(v.mistPanel.chosen,0)
  assert.match(output,/已完成 3\/3 步[\s\S]*材料与本机计算/)
  assert.equal(calls.filter(x=>x==='investStepGenerate').length,1)
  act('aiPanel','step-1')
  assert.match(output,/mist-step-list/)
  assert.match(section.innerHTML,/E1 · 财报摘要/)
  act('aiPanel','source-99')
  assert.equal(v.mistPanel.chosen,1)
  act('aiPanel','source-0')
  assert.equal(target,'[data-run-ref="0"]')
  assert.ok(source.open&&focused&&scrolled)
  assert.match(section.innerHTML,/本机材料/)
  act('aiPanel','step-2')
  assert.match(section.innerHTML,/已保存/)
  act('aiPanel','answer')
  assert.equal(v.aiAnswer.id,'result')
  assert.equal(s.research.history.length,1)
  dispose()
  console.log('OK: live AI progress, verified outputs and preserved manual step selection')
}
checkLiveSteps().catch(e=>{console.error(e);process.exitCode=1})

function checkDiscovery(){
  const {c,page,calls,env}=setup()
  let content='',warning=''
  c.pop={open:false,close(){this.open=false;this.onclose?.()}}
  c.dialog=(t,b)=>{content=t+b;c.pop.open=true}
  c.focus=()=>c
  c.go=name=>{c.v.page=name}
  env.toast=t=>{warning=t}
  const source={id:'E3',code:c.s.code,uid:'report',file:'doc',digest:'v1',page:3,title:'原件',text:'摘要'}
  c.s.research.items=[source]
  assert.ok(page.view(c).includes('data-i="guideTo">跟着 AI 研究'))
  const dispose=page.bind(c)
  c.q('#mistQuestion').value='原有问题'
  c.q('#mistQuestion').oninput()
  const x={code:c.s.code,question:'哪里可以核对？',title:'现金流',refs:[{id:source.id,locator:{digest:'v1',page:3,text:'摘要'}}]}
  c.v.lab={zone:true,code:c.s.code}
  c.v.dossier={opened:true,zone:true,code:c.s.code}
  page.discover(c,x)
  assert.ok(!c.v.lab&&!c.v.dossier)
  assert.doesNotMatch(JSON.stringify(page.capture(c)),/原有问题/)
  assert.match(content,/研究计划预览[\s\S]*1 份资料/)
  page.action(c,'aiPanel','authorize')
  assert.match(content,/保留已有草稿/)
  assert.equal(c.q('#mistQuestion').value,'原有问题')
  source.digest='v2'
  page.discover(c,x)
  assert.match(warning,/对应材料已变化/)
  assert.equal(calls.length,0)
  dispose()
  console.log('OK: discovery pins source version and protects unsent draft')
}
checkDiscovery()

async function reportReader(){
  const lab=JSON.parse(require('node:child_process').execFileSync('python3',['-B','-c',`
from test_invest_reports import ReportFixture,json
t=ReportFixture()
t.setUp()
try:
    t.prepare_report()
    draft=t.draft()
    print(json.dumps(dict(draft=draft,doc=t.review,run=t.run,saved=t.save(draft))))
finally:t.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
  const {c,page,env}=setup(),{v,s}=c
  c.zone=false
  s.code=v.code=lab.run.code
  s.research.history=[lab.doc]
  v.aiAnswer={id:lab.doc.id,code:s.code}
  const act=(a,k='')=>page.action(c,a,k),tick=()=>new Promise(resolve=>setImmediate(resolve))
  let saves=0,modal='',body=''
  c.pop={open:false,close(){this.open=false;this.onclose?.()}}
  c.dialog=(title,html)=>{modal=title+html;c.pop.open=true}
  c.render=()=>{body=page.view(c)}
  env.toast=e=>{throw Error(e)}
  env.api=async(op,args)=>{
    if(op==='investRunRead')return lab.run
    if(op==='investReportDraft')return lab.draft
    if(op==='investReportList')return {items:[lab.saved.report]}
    if(op==='investReportRead')return lab.saved
    assert.equal(op,'investReportSave')
    assert.equal(args.digest,lab.draft.digest)
    saves++;return lab.saved
  }
  page.guide(c,3)
  page.guide(c,7);await tick()
  assert.equal(saves,0)
  assert.match(body,/章节目录[\s\S]*52.16%/)
  for(const [i,x] of lab.draft.book.sections.entries()){
    act('aiBookChapter',String(i))
    assert.equal(v.aiAnswer.volume.chapter,i)
    assert.match(body,new RegExp(x.title))
  }
  const bookMark=page.capture(c)
  assert.match(bookMark.short,/第 12 章/)
  act('aiBookChapter','1')
  page.restore(c,bookMark);c.render()
  assert.equal(v.aiAnswer.volume.chapter,11)
  let restored
  c.readPosition=()=>[['.vol-scroll',167,0]]
  c.applyPosition=x=>{restored=x}
  page.guide(c,9)
  assert.match(body,/报告第 12 章/)
  assert.equal(v.lab.question,lab.doc.question)
  act('aiLabMode','factor')
  act('aiLabExit')
  assert.equal(v.aiAnswer.volume.chapter,11)
  assert.equal(restored[0][1],167)
  assert.match(body,/章节目录/)
  const difference=Object.entries(lab.draft.book.sources).find(([,s])=>s.formula==='本期原值 − 上年同期原值')
  const frozen=JSON.stringify(difference)
  act('aiBookRef',difference[0])
  assert.match(modal,/本期原值 − 上年同期原值[\s\S]*88.20[\s\S]*61.40/)
  assert.equal(JSON.stringify(difference),frozen)
  c.pop.close()
  act('aiBookRef','C3')
  assert.match(modal,/经营现金流 ÷ 合并净利润/)
  act('aiPanel','ref:'+lab.draft.book.sources.C3.inputs[0]);await tick()
  assert.match(modal,/原件第 90 页/)
  c.pop.close()
  act('aiBookSave');act('aiBookSave');await tick()
  assert.equal(saves,1)
  assert.match(body,/已存报告 v1/)
  s.research.history=[]
  act('aiBookList');await tick()
  act('aiPanel',lab.saved.report.id);await tick()
  assert.match(body,/研究摘要[\s\S]*52.16%/)
  assert.doesNotMatch(body,/保存本版/)
  act('aiBookExit')
  assert.match(body,/研判回答/)
  console.log('OK: 12 report chapters, source navigation, double click, saved edition and return')
}
reportReader().catch(error=>{console.error(error);process.exitCode=1})

async function reportVersions(){
  const f=JSON.parse(require('node:child_process').execFileSync('python3',['-B','-c',`
from test_invest_reports import ReportFixture,json
t=ReportFixture()
t.setUp()
try:
    from test_invest_company import read
    from test_invest_library import search,EARLY
    print(json.dumps(dict(t.flow(),shelf=read(category='原始资料'),now=search(),
                          old=search(until=EARLY,category='原始资料'),gap=search(category='待补资料'))))
finally:t.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
  const {c,page,env}=setup(),{v,s}=c
  c.zone=false
  s.code=v.code=f.run.code
  s.research.history=[]
  v.aiAnswer={id:f.doc.id,code:s.code,archive:f.v1}
  const act=(a,k='')=>page.action(c,a,k),tick=()=>new Promise(resolve=>setImmediate(resolve))
  const cmd=k=>act('aiPanel',k)
  let modal='',body='',refs=['S1','C3','E3'],sent=0,appended=0,request
  const q=c.q,nodes={'#volQuestion':{value:f.ask.question,focus(){}},'#volFile':{value:'0'},
    '#volPage':{value:'2'},'#volPrior':{checked:true},'#volCount':{},
    '.vol-select':{querySelectorAll:()=>refs.map(value=>({value}))}}
  c.q=k=>nodes[k]||q(k)
  c.pop={open:false,close(){this.open=false;this.onclose?.()}}
  c.dialog=(title,html)=>{modal=title+html;c.pop.open=true}
  c.render=()=>{body=page.view(c)}
  env.toast=e=>{throw Error(e)}
  env.api=async(op,args)=>{
    assert.equal(args.code,c.s.code)
    if(op==='investCompanyArchive')return f.shelf
    if(op==='investResearchLibrary'){
      assert.equal(args.token,undefined)
      assert.equal(args.offset,0)
      if(args.category==='待补资料')return f.gap
      if(args.category==='原始资料'){
        assert.equal(args.until,'2026-05-19T18:30')
        return f.old
      }
      assert.equal(args.until,'')
      return f.now
    }
    if(op==='investReportSources')return f.sources
    if(op==='investReportExcerpts'){assert.equal(args.page,2);return f.parts}
    if(op==='investReportUpdate'){assert.equal(args.selection,f.params.selection);return f.staged}
    if(op==='investReportAppend'){assert.equal(args.digest,f.params.digest);appended++;return f.v2.report}
    if(op==='investReportRead')return args.id===f.v1.report.id?f.v1:f.v2
    if(op==='investReportCompare')return f.changes
    if(op==='investReportAskPreview'){request=JSON.parse(JSON.stringify(args));return f.auth}
    assert.equal(op,'investReportAskGenerate')
    assert.equal(args.ticket,f.auth.ticket)
    sent++;return f.reply
  }
  act('aiBook');act('aiBookChapter','9')
  assert.doesNotMatch(body,/18.40/)
  act('aiBookUpdate');await tick()
  cmd('parts');await tick()
  assert.match(modal,/18.40/)
  const staged=f.staged.changes.analysis
  delete f.staged.changes.analysis
  cmd('part:0');await tick()
  assert.match(modal,/比较资料不完整/)
  assert.equal(v.aiAnswer.volume.diff,undefined)
  assert.equal(v.aiAnswer.volume.chapter,9)
  assert.equal(appended,0)
  c.pop.close()
  f.staged.changes.analysis=staged
  act('aiBookUpdate');await tick();cmd('parts');await tick()
  cmd('part:0');await tick()
  assert.match(body,/新草稿[\s\S]*18.40/)
  assert.equal(appended,0)
  act('aiBookCommit');act('aiBookCommit');await tick()
  assert.equal(appended,1)
  assert.match(body,/阅读 v1 原版[\s\S]*AI 研判未变/)
  assert.equal((body.match(/52.16%/g)||[]).length,2)
  act('aiBookLens','views')
  assert.match(body,/原研判中的反向线索[\s\S]*原研判建议的验证条件/)
  act('aiBookLens','gaps')
  assert.match(body,/新版未列出的事项仍需查证[\s\S]*全量账龄/)
  act('aiBookLens','metrics')
  assert.match(body,/未记录可核算的估值输入[\s\S]*财务原值与计算/)
  act('aiBookLens','all')
  assert.match(body,/我的判断/)
  assert.equal(sent,0)
  act('aiBookDiffRef','old:T7')
  assert.match(modal,/原件第 86 页/)
  c.pop.close()
  act('aiBookDeltaAsk');cmd('preview');await tick()
  assert.deepEqual(request,{scene:'invest',code:s.code,...f.ask})
  assert.equal(sent,0)
  assert.match(modal,/尚未发送[\s\S]*offline.invalid/)
  cmd('confirm');cmd('confirm');await tick()
  assert.equal(sent,1)
  assert.match(modal,/本轮研究过程/)
  cmd('cite:S1')
  assert.match(modal,/原件第 2 页/)
  cmd('back');cmd('again')
  assert.match(modal,/带上上轮讨论/)
  refs=['C3'];nodes['.vol-select'].onchange()
  assert.equal(nodes['#volPrior'].checked,false)
  cmd('preview');await tick()
  assert.equal(request.previous,null)
  assert.deepEqual(request.refs,['C3'])
  c.pop.close()
  act('aiBookBack')
  assert.equal(v.aiAnswer.volume.chapter,9)
  act('aiBookAsk','0')
  assert.match(modal,/结合报告追问[\s\S]*18.40/)
  c.pop.close()
  const changes=f.changes.changes
  f.changes.changes={...changes,analysis:{...changes.analysis,views:null}}
  act('aiBookCompare');await tick()
  assert.match(modal,/比较资料不完整/)
  assert.equal(v.aiAnswer.volume.chapter,9)
  assert.equal(v.aiAnswer.volume.diff,undefined)
  c.pop.close();f.changes.changes=changes
  act('aiBookCompare');await tick()
  act('aiBookOlder');await tick()
  assert.match(body,/已存报告 v1/)
  assert.doesNotMatch(body,/18.40|上轮讨论/)
  assert.equal(sent,1)
  act('aiShelf');await tick()
  assert.match(body,/公司档案[\s\S]*引用这份材料的报告/)
  act('aiShelfRelated','0');await tick()
  assert.match(modal,/原件第 2 页/)
  c.pop.close()
  act('aiShelfBack')
  assert.match(body,/公司档案/)
  assert.equal(sent,1)
  act('aiShelfLibrary');await tick()
  assert.match(body,/研究资料库[\s\S]*补充披露/)
  for(const key of ['Code','Query','State','Source','Start','Until'])nodes['#shelf'+key]={value:''}
  nodes['#shelfCode'].value=s.code
  nodes['#shelfUntil'].value='2026-05-19T18:30'
  act('aiShelfFilter','原始资料');await tick()
  assert.match(body,/历史回看[\s\S]*第 86 页/)
  assert.doesNotMatch(body,/18\.40|补充披露|报告 v2|加入新研究/)
  const originalItems=s.research.items
  s.research.items=[{code:s.code,title:'公告标题',id:'E4',version:f.old.items[0].proof}]
  nodes['#mistPlan']={};nodes['#mistPlanMode']={}
  c.render()
  assert.match(body,/加入新研究/)
  act('aiShelfPlan');await tick()
  assert.match(modal,/研究计划预览[\s\S]*1 份资料[\s\S]*仅带入公告标题/)
  c.pop.close()
  s.research.items=originalItems
  act('aiShelfReset');await tick()
  assert.match(body,/补充披露/)
  nodes['#shelfUntil'].value=''
  act('aiShelfFilter','待补资料');await tick()
  assert.match(body,/查看缺口所在章节/)
  act('aiShelfOpen');await tick()
  assert.equal(v.aiAnswer.volume.chapter,f.gap.items[0].chapter)
  assert.equal(sent,1)
  console.log('OK: immutable report comparison, page citations, follow-up scope and one-use confirmation')
}
reportVersions().catch(error=>{console.error(error);process.exitCode=1})

async function checkSector(){
  const {c,env,page}=setup(),topics=['光学制造','工业机器人','先进封装'].map((title,i)=>({
    title,question:'问题 '+i,id:'t'+i,kind:'行业',rev:1,nodes:['上游','中游'].map((stage,index)=>({
      code:c.s.code,stage,id:'k'+index,name:'测试',role:'项目'+index}))}))
  let body='',modal=''
  c.dialog=(title,b)=>{modal=title+b;c.pop.open=true}
  c.pop={open:false,close(){this.open=false}}
  c.render=()=>{body=page.view(c)}
  env.api=async op=>{assert.equal(op,'investIndustryRead');return {topics,practice:true}}
  env.toast=e=>{throw Error(e)}
  const choice={},q=c.q
  c.q=k=>k==='#scTopic'?choice:q(k)
  const act=(a,k='')=>page.action(c,a,k)
  act('aiSector');await new Promise(resolve=>setImmediate(resolve))
  assert.match(body,/光学制造[\s\S]*问题 0/)
  const dispose=page.bind(c)
  act('aiSectorPick','k1')
  for(const i of [1,2,0]){
    choice.value='t'+i;choice.onchange()
    assert.ok(body.includes('问题 '+i))
    assert.equal(c.v.chain.views['t'+i].pick,i?'k0':'k1')
  }
  act('aiSectorTab','材料与框架');act('aiSectorChapter','政策')
  assert.match(body,/适用范围[\s\S]*还没有选入/)
  assert.doesNotMatch(body,/aiSectorAsk/)
  const active=c.v.chain.topics[0]
  active.edges=[{a:'k0',b:'k1',id:'trial',kind:'试制',scope:'限样机',since:'2026-05-01',refs:[]},
    {a:'k1',b:'k0',id:'unknown',kind:'应用',scope:'应用尚待核实',since:'2026-05-01',refs:[]}]
  env.api=async op=>{assert.equal(op,'investRelationRead');return {rev:1,states:{trial:'原文支持',unknown:'待核'}}}
  act('aiSectorTab','产业链');await new Promise(resolve=>setImmediate(resolve))
  assert.match(body,/sc-canvas[\s\S]*原文支持/)
  act('aiSectorMode','关系列表');act('aiSectorEdge','unknown')
  assert.match(body,/sc-list[\s\S]*应用尚待核实/)
  act('aiSectorMode','图谱')
  assert.match(body,/sc-canvas[\s\S]*应用尚待核实/)
  act('aiSectorProof','unknown')
  assert.match(modal,/不能作为确定交易/)
  c.pop.close()
  const bookmark=page.capture(c)
  act('aiSectorExit')
  page.restore(c,bookmark);c.render()
  assert.match(body,/问题 0/)
  const opt={'#scYear':{value:'2025'},'#scAnchor':{value:c.s.code}}
  c.q=k=>opt[k]||q(k)
  env.api=async(op,args)=>{
    assert.equal(op,'investIndustryMatrix')
    return {...args,count:1,median:null,rows:[{name:'样本',roles:['材料'],value:17,code:c.s.code,term:'2025-12-31',start:'2025-01-01',unit:args.metric==='ship'?'万片':'%'}]}
  }
  c.v.chain.day='2026-05-19'
  act('aiSectorTab','行业对照');await new Promise(resolve=>setImmediate(resolve))
  assert.match(body,/17 万片/)
  act('aiSectorMetric','use');await new Promise(resolve=>setImmediate(resolve))
  assert.doesNotMatch(body,/17 万片/)
  assert.match(body,/17 %/)
  act('aiSectorTab','事件推演')
  assert.match(body,/请选择|请先在研究章节/)
  active.sources={s:{id:'s',code:c.s.code,title:'延期',text:'验收日期待定',visible:'2026-05-18T13:00',date:'2026-05-18'}}
  env.api=async(op,args)=>{
    assert.equal(op,'investIndustryImpact')
    assert.equal(args.ref,'s')
    return {stamp:'new',states:{unknown:'待核'},paths:[{node:'k0',hops:[]},
      {node:'k1',pending:true,hops:[{edge:'unknown',state:'待核',kind:'应用'}]}]}
  }
  act('aiSectorTab','事件推演');await new Promise(resolve=>setImmediate(resolve))
  assert.match(body,/验收日期待定[\s\S]*路径待核[\s\S]*不推定客户/)
  act('aiSectorTarget','k0')
  assert.doesNotMatch(body,/不推定客户/)
  act('aiSectorTarget','k1')
  const eventPage=page.capture(c)
  env.api=async()=>({rev:1,states:{unknown:'待核'}})
  act('aiSectorTrace','unknown');await new Promise(resolve=>setImmediate(resolve))
  assert.match(body,/sc-canvas[\s\S]*应用尚待核实/)
  assert.equal(eventPage.industry.views.t0.tab,'事件推演')
  assert.equal(eventPage.industry.views.t0.target,'k1')
  env.api=async()=>({stamp:'new',states:{},paths:[{node:'k0',hops:[]},{node:'k1',hops:[]}]})
  page.restore(c,eventPage)
  act('aiLab')
  assert.match(body,/单次事件核查[\s\S]*验收日期待定/)
  act('aiLabMode','cash');act('aiLabExample')
  assert.match(body,/净现比 .*80%/)
  const saved=page.capture(c)
  act('aiLabMode','factor')
  assert.match(body,/质量权重/)
  act('aiLabSim','on')
  assert.match(body,/虚拟本金[\s\S]*竞价|虚拟本金[\s\S]*参与上限/)
  assert.match(body,/费后净值、回撤/)
  act('aiLabSim','off')
  assert.doesNotMatch(body,/虚拟本金/)
  const ui={'#xl-quality':{value:'37',style:{setProperty(){}}},'#xl-design':{},'#xl-value':{},'#xl-output':{}}
  c.q=k=>ui[k]||q(k)
  env.api=async op=>{
    assert.equal(op,'investExperimentCatalog')
    return {items:[{name:'示例质量',formula:'归母净利润 ÷ 正营业收入',version:'1.0',direction:1}],version:'1.0'}
  }
  act('aiLabCatalog');await new Promise(resolve=>setImmediate(resolve))
  assert.match(modal,/因子定义与适用范围[\s\S]*归母净利润/)
  c.pop.close()
  const unbind=page.bind(c)
  c.v.lab.approved={id:'snapshot',snapshot:{plan:{pool:'旧池',settings:{...c.v.lab.factor}}}}
  ui['#xl-quality'].oninput()
  assert.match(ui['#xl-design'].innerHTML,/质量 37%　价值 63%/)
  assert.match(ui['#xl-output'].innerHTML,/旧池[\s\S]*质量 60% · 价值 40%[\s\S]*重开旧版/)
  assert.equal(c.v.lab.approved,undefined)
  assert.equal(c.v.lab.previous.snapshot.plan.settings.value,40)
  const frozen=c.v.lab.approved=c.v.lab.previous
  const score={metric:-.05,drawdown:-.06,fees:'23.80',start:'2026-04-03',end:'2026-04-07',count:1,filled:1}
  const chosen={param:60,score}
  frozen.snapshot.tape={unit:'CNY'}
  frozen.exploratory=true
  frozen.result={mode:'factor',stability:{fit:{chosen,candidates:[chosen]},validation:score,
    holdout:score,rolling:[{train:chosen,validation:score}],parameters:[chosen],costs:[{param:3,score}]}}
  const block=ui['#xl-views']={querySelector(){return null}}
  ui['.xl-result']={scrollIntoView(){},focus(){}}
  act('aiLabTab','test')
  assert.match(block.innerHTML,/探索性验证[\s\S]*训练选参[\s\S]*独立留出[\s\S]*滚动验证/)
  act('aiLabTab','stress')
  assert.match(block.innerHTML,/60% \/ 40%[\s\S]*-5.00%[\s\S]*总费用 · CNY[\s\S]*23.80/)
  assert.equal(c.v.lab.approved,frozen)
  frozen.diagnosis={findings:[{ref:'E2',tab:'test'}],question:'请复核',answer:{route:'counter'}}
  frozen.snapshot.plan.question='净现比条件'
  frozen.snapshot.plan.code=c.s.code
  let jump
  const go=c.go,render=c.render
  c.go=(page,opts)=>{jump={page,v:{work:{}}};opts.prepare(jump)}
  act('aiLabReviewTo','counter')
  assert.match(modal,/围绕原问题寻找反证/)
  act('aiLabReviewTo','board')
  assert.equal(jump.page,'研究')
  assert.match(jump.v.work.finTarget.fromAnswer.text,/请复核/)
  assert.equal(jump.v.work.finTarget.fromAnswer.experiment,frozen.id)
  c.render=()=>{}
  act('aiLabReviewRef','E2')
  assert.equal(c.v.lab.resultTab,'test')
  c.go=go;c.render=render
  ui['#xl-quality'].oninput()
  assert.match(ui['#xl-output'].innerHTML,/看过留出后调参属探索/)
  unbind()
  page.restore(c,saved)
  assert.equal(c.v.lab.mode,'cash')
  act('aiLabExit')
  assert.equal(c.v.chain.views.t0.target,'k1')
  dispose()
  console.log('OK: independent industry questions, selected members and return state')
}
checkSector().catch(e=>{console.error(e);process.exitCode=1})

async function checkLabArchive(){
  const {c,page,env}=setup()
  let body=''
  const baseQ=c.q,scroll={scrollTop:12}
  c.q=k=>k==='.sc-scroll'?scroll:baseQ(k)
  c.dialog=()=>{c.pop.open=true}
  c.pop={open:false,close(){this.open=false}}
  c.render=()=>{body=page.view(c)}
  env.toast=t=>{throw Error(t)}
  const act=(a,k='')=>page.action(c,a,k),tick=()=>new Promise(resolve=>setImmediate(resolve))
  act('aiLab')
  const x=c.v.lab
  x.question='保留草稿'
  const year=x.periods.cash.start
  const item={id:'old',created:'2026-05-20T08:00:00+08:00',title:'年度分组',kind:'cash',mode:'cash',
    settings:{...x.cash},window:{...x.periods.cash,start:2008},question:'旧版假设',pool:'光学'}
  const doc={id:item.id,at:item.created,snapshot:{plan:item,algorithm:'old',batches:[]},
    result:{mode:'cash',groups:Array(2).fill([{rate:50,hits:1,count:2},{rate:null,hits:0,count:0}])},
    archive:{compatible:false,current:'new',input:'i',output:'o'}}
  env.api=async op=>op==='investExperimentList'?{items:[item],total:1}:doc
  act('aiLabLibrary');await tick()
  assert.match(body,/选为 A/)
  act('aiLabAnchor','old')
  assert.match(body,/取消选择/)
  act('aiLabRead','old');await tick()
  assert.match(body,/冻结原版[\s\S]*计算版本已变化/)
  assert.doesNotMatch(body,/复算此快照|id="xl-question"/)
  act('aiLabReturnList')
  assert.match(body,/取消选择/)
  act('aiLabShelfBack')
  assert.equal(c.v.lab.question,'保留草稿')
  assert.equal(c.v.lab.periods.cash.start,year)
  act('aiLabCopy','old');await tick()
  assert.equal(c.v.lab.approved,undefined)
  assert.match(body,/旧版假设/)
  assert.equal(c.v.lab.periods.cash.start,2008)
  console.log('OK: experiment archive, blocked replay, original draft and editable copy')
}
checkLabArchive().catch(e=>{console.error(e);process.exitCode=1})
