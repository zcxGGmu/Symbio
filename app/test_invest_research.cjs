'use strict'
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const R=require('./invest_research.js')
const packet=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_statements import Local,call
import json
test=Local()
test.setUp()
try:
    test.ingest()
    print(json.dumps(call()))
finally:
    test.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
global.html=x=>String(x??'').replaceAll('<','&lt;').replaceAll('>','&gt;')
global.toast=()=>{}
const tick=()=>new Promise(resolve=>setImmediate(resolve))
const btn=(a,label,k)=>`<button data-i="${a}" data-v="${k}">${label}</button>`
const context=()=>{
 const s={code:packet.code,name:'合成标的',events:[],bars:[],filings:[],library:[]}
 const v={s,live:true,code:s.code,pool:[s],work:{},page:'研究'}
 const c={s,v,zone:true,active:()=>true,btn,tabs:(a,labels)=>labels.map(k=>btn(a,k,k)).join(''),
   quote:()=>'<header>quote</header>',q:()=>null,pop:{open:false,close:()=>{c.pop.open=false}},
   dialog(title,body){c.pop.open=true;c.modal=title+body},
   render(){c.view=R.reportView(c);R.bind(c)}}
 return c
}

async function test(){
 const c=context(),ops=[]
 const act=(a,k='')=>assert.equal(R.action(c,a,k),true)
 global.api=async(op,payload,zone)=>{
   assert.equal(zone,true);assert.equal(payload.scene,'invest');assert.equal(payload.code,c.s.code)
   ops.push(op)
   return packet
 }
 c.render()
 await tick()
 assert.deepEqual(ops,['investStatements'])
 assert.match(c.view,/利润增长，经营现金流回落/)
 assert.match(c.view,/finPlot/)
 assert.doesNotMatch(c.view,/finPreview/)
 assert.match(R.memo(c).evidence,/2024-12-31/)
 for(const label of ['利润表','资产负债表','现金流量表','附注','核心指标']){
   act('finGroup',label)
   assert.ok(c.view.includes(label))
 }
 act('finMetric','turnover')
 assert.match(c.modal,/应收账款均值/)
 assert.match(c.modal,/ACCOUNTS_RECE/)
 assert.match(c.modal,/2024-12-31/)
 assert.match(c.modal,/原页待核/)
 act('finIssue','1')
 act('finProof')
 assert.match(c.modal,/应收同比/)
 act('finTerm','2023-12-31')
 assert.match(c.view,/缺少上年同期/)
 act('finMode','披露摘要')
 assert.match(c.view,/返回财务透视/)
 act('finMode','财务透视')
 act('finSync')
 await tick()
 assert.equal(ops.at(-1),'investStatementSync')
 c.v.cut='2025-12-31'
 assert.doesNotMatch(R.reportView(c),/finDesk|finSync/)
 c.v.cut=''
 assert.equal(R.action(c,'unrelated',''),false)
 act('finMode','财报对照')
 assert.match(c.view,/承诺追踪/)
 act('finCompareKey','net')
 assert.match(c.view,/合并净利润/)
 act('finBefore','2023-12-31')
 assert.match(c.view,/不属于上年同期/)
 act('finMode','财务透视')
 const p=structuredClone(packet)
 const x=p.periods[0]
 x.alerts[0].ready=true
 x.topics=[{...x.alerts[0],key:'additional',title:'低于阈值的组合'}]
 x.pins.net={id:'local',digest:'abc',page:5,quote:'<img>',line:6,scale:1}
 x.pdf={id:'local',digest:'abc',title:'<unsafe>',pages:9}
 global.api=async(op,args)=>{
   if(op==='investFinancialPreview'){
     assert.equal(args.snapshot,p.snapshot)
     return {runtime:{configured:true,provider:'mock',model:'fixture'},prompt:'<secret>',ticket:'once'}
   }
   if(op==='investFinancialGenerate'){
     assert.equal(args.ticket,'once')
     return {focus:'additional',hypothesis:'来自模型的核验问题？',test:'复查什么？',counter:'反证呢？'}
   }
   return p
 }
 act('finLocate',x.term);await tick()
 assert.equal(c.s.filings[0].id,'local')
 act('finPreview');await tick()
 assert.match(c.modal,/&lt;secret&gt;/)
 act('finSend');await tick()
 assert.match(c.view,/低于阈值的组合/)
 act('finAIProof')
 assert.match(c.modal,/第 5 页/)
 assert.match(c.modal,/逐页研读/)
 assert.doesNotMatch(c.modal,/<unsafe>|<img>/)
 p.comparisons=[{id:'goal',label:'经营现金流',kind:'经营目标',status:'低于下限',key:'cfo',
   plan:{term:'2024-12-31',quote:'<目标>',page:3,line:1},target:{display:'12%',unit:'%'},
   end:x.term,due:2025,actual:10,delta:-2,deltaUnit:'个百分点'}]
 act('finMode','财报对照')
 assert.match(c.view,/&lt;目标&gt;/)
 assert.match(c.view,/-2.00 个百分点/)
 global.api=async(op,args)=>op==='investCommitmentPreview'?{runtime:{configured:true},ticket:'pair'}:
   args.ticket==='pair'?{focus:'goal',question:'两期原因有变化吗？',counter:'是否可比？'}:{empty:true}
 act('finCoPreview');await tick();act('finSend');await tick()
 assert.match(c.view,/两期原因有变化吗/)
 const series=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_valuation import Local,seed
import json
test=Local()
test.setUp()
try:
    print(json.dumps(seed(test)))
finally:
    test.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
 global.api=async(op,args)=>{
   ops.push(op)
   return {...series,mode:args.mode}
 }
 const inputs={valGrowth:{value:'0',checkValidity:()=>true},valTarget:{value:'',checkValidity:()=>true},
   valScenario:{},valTrack:{value:'4'},valCursor:{style:{}},valMode:{},valDate:{}}
 c.q=target=>inputs[target.slice(1)]||null
 act('finMode','估值分析')
 await tick()
 assert.equal(ops.at(-1),'investValuation')
 assert.match(c.view,/10\.00×/)
 assert.match(c.view,/区间缺口/)
 assert.match(c.view,/样本不足 20 日/)
 assert.match(inputs.valScenario.innerHTML,/15\.00 CNY/)
 inputs.valGrowth.value='10'
 inputs.valTarget.value='12'
 inputs.valGrowth.oninput()
 assert.match(inputs.valScenario.innerHTML,/19\.80 CNY/)
 inputs.valTrack.onkeydown({key:'Enter'})
 assert.match(c.modal,/2026-05-19/)
 assert.match(c.modal,/东方财富 · 股本变动/)
 assert.match(c.modal,/150 CNY/)
 act('finValPoint','p1|ps')
 assert.match(c.modal,/00700.HK/)
 assert.match(c.modal,/缺少该时点已知的财报/)
 series.peers[0].spot.ratios.pe.value=20
 inputs.valTrack.value='3'
 act('finValRange','3个月')
 assert.match(c.view,/较 1 家中位数 -50.0%/)
 act('finValMetric','pb')
 assert.match(c.view,/PB · MRQ　历史区间/)
 act('finValPoint','spot')
 assert.match(c.modal,/550 CNY/)
 inputs.valMode.onchange({target:{value:'observed'}})
 await tick()
 assert.match(c.view,/本机在估值日末前/)
 act('finValSync')
 await tick()
 assert.equal(ops.at(-1),'investValuationSync')
 const points=[null,...Array.from({length:20},(_,i)=>i+1)].map(value=>({ratios:{pe:{value}}}))
 const stats=R.distribution(points,'pe',7)
 assert.deepEqual([stats.n,stats.rank,stats.at(.5)],[20,35,10.5])
 assert.equal(R.distribution(points.slice(1,20),'pe',7).rank,null)
 assert.deepEqual(R.memo(c),{})
 const d=context()
 let finish
 global.api=()=>new Promise(resolve=>{finish=resolve})
 d.render()
 d.v.code='00700.HK'
 finish(packet)
 await tick()
 assert.doesNotMatch(d.view,/finPlot/)
 const e=context()
 global.api=async()=>{throw Error('来源无响应')}
 e.render();await tick()
 assert.match(e.view,/来源无响应/)
 console.log('OK: financial evidence, AI preview, guidance, valuation, scenarios, scoped refresh and replay')
}
test().catch(e=>{console.error(e);process.exitCode=1})
