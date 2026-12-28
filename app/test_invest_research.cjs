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

async function joint(){
 const c=context(),rows=structuredClone(packet),x=rows.periods[0],node={isConnected:true}
 x.pdf={id:'2025',digest:'a'.repeat(64),title:'合成',pages:90}
 const hit={id:'one',term:x.term,title:'示例',digest:x.pdf.digest,parts:[{page:82,text:'应收账款<脚本>'}]}
 const act=(a,k='')=>R.action(c,a,k)
 c.q=s=>s==='#jointStatus'||s==='#jointQuery'?node:null
 let sent=0
 global.api=async(op,args)=>{
   if(op==='investStatements')return rows
   if(op==='investReportSearch')return {code:x.code,hits:[hit],snapshot:'a',coverage:[{...x,digest:x.pdf.digest}]}
   assert.deepEqual(args.picks,['one'])
   assert.equal(args.snapshot,'a')
   if(op==='investJointPreview')return {ticket:'once',runtime:{model:'demo'},prompt:'selected'}
   assert.equal(op,'investJointGenerate')
   assert.equal(args.ticket,'once')
   sent++
   return {findings:[{fact:'原句',refs:['J1']}]}
 }
 c.render();await tick()
 act('finJoint');await tick()
 assert.match(c.modal,/应收账款&lt;脚本&gt;/)
 act('finJointPick','one');act('finJointPreview');await tick()
 assert.match(c.modal,/确认生成一次/)
 assert.equal(sent,0)
 act('finJointSend');act('finJointSend');await tick()
 assert.equal(sent,1);assert.match(c.modal,/原句/)
 node.value='净利润';node.oninput()
 act('finJointPreview');await tick()
 assert.doesNotMatch(c.modal,/确认生成一次/)
 act('finJointExit')
 assert.equal(c.pop.open,false)
}

async function peers(){
 const p=JSON.parse(execFileSync('python3',['-B','-c',`
import json
from test_invest_lens import Group
t=Group()
t.setUp()
try: print(json.dumps(t.matrix()))
finally: t.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
 const c=context(),act=(a,k='')=>R.action(c,a,k)
 p.rows[0].cells[2].version=packet.periods[0].version
 global.api=async op=>op==='investStatements'?packet:p
 c.render();await tick()
 act('finMode','同行比较');await tick()
 for(const [key,value] of [['conversion','102.60%'],['net','61.75'],['cfo','32.21'],['receivable','88.20']]){
   act('finPeerMetric',key)
   assert.ok(c.view.includes(value))
   assert.equal(R.captureFinance(c).peerMetric,key)
 }
 act('finPeerCell','0|2')
 assert.match(c.modal,/第 82 页/)
 const box={},field=valueAsNumber=>({valueAsNumber,checkValidity:()=>true})
 const fields={'#labGrowth':field(0),'#labMargin':field(10),'#labPE':field(15),'#labScenario':box,
   '#peerRate':field(.91),'#peerSource':{value:'合成汇率'}}
 c.q=s=>fields[s]||null
 act('finPeerTab','估值情景');act('finPeerScenario',p.rows[1].code)
 assert.match(box.textContent,/跨币种估值暂停/)
 act('finPeerSaveRate','2025-12-31HKD')
 assert.match(box.innerHTML,/395.60 亿 HKD/)
 fields['#labGrowth'].valueAsNumber=10;fields['#labGrowth'].oninput()
 assert.match(box.innerHTML,/435.16 亿 HKD/)
 act('finPeerTab','财务比较');act('finPeerMetric','conversion')
 assert.match(c.view,/102.60%/)
}
async function linkedReview(){
 const lab=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_lens import Timeline,json
t=Timeline()
t.setUp()
try:
    packet,_,answer=t.track()
    live,permit,reviews=t.evaluate()
    print(json.dumps(dict(packet=packet,matrix=t.matrix(),current=live,permit=permit,reviews=reviews,
        shared=t.board(claim='shared',peers=t.scope['peers']),goal=t.board(claim='goal',track=answer['focus']),
        early=t.board(until='2026-04-27T23:59:59+08:00'))))
finally:t.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
 const c=context(),act=(a,k='')=>assert.equal(R.action(c,a,k),true)
 let sends=0
 const picks=lab.matrix.rows.slice(1).map(r=>({value:r.code}))
 c.q=s=>s.includes('finLabSend')?{isConnected:true}:s==='.valPeers'?{querySelectorAll:()=>picks}:null
 global.api=async(op,body)=>{
   if(op==='investStatements')return lab.packet
   if(op==='investPeerMatrix')return lab.matrix
   if(op==='investCounterStudy'){
     if(body.claim==='shared'){
       assert.deepEqual(body.peers,picks.map(r=>r.value))
       return lab.shared
     }
     if(body.claim==='goal'){
       assert.equal(body.track,lab.goal.scope.track)
       return lab.goal
     }
     return body.until==='current'?lab.current:lab.early
   }
   if(op==='investCounterPreview')return lab.permit
   assert.equal(op,'investCounterGenerate')
   assert.equal(body.ticket,'offline')
   sends++;return lab.reviews
 }
 c.render();await tick()
 act('finMode','管理层')
 assert.match(c.view,/未达标/)
 act('finCounterStart','goal');await tick()
 assert.match(c.view,/483.93/)
 act('finMode','同行比较');await tick()
 act('finPeerPick');act('finPeerApply');await tick()
 act('finCounterStart','shared');await tick()
 assert.match(c.view,/澄海光电/)
 assert.match(c.view,/和序科技/)
 act('finCounterSelect','collection');await tick()
 act('finCounterReview');await tick()
 assert.equal(sends,0)
 act('finLabSend');await tick()
 assert.equal(sends,1)
 assert.match(c.view,/信用期是否同步变化/)
 act('finCounterProof','R2');assert.match(c.modal,/第 82 页/)
 c.pop.close()
 act('finCounterTime','before');await tick()
 assert.match(c.view,/116.08%/)
 assert.doesNotMatch(c.view,/26.80|信用期是否同步变化|finCounterPrivate|finCounterReview|finJoint/)
 const saved=R.captureFinance(c)
 act('finCounterTime','current');await tick()
 assert.match(c.view,/新增或换版/)
 assert.match(c.view,/支持 0 · 反向 0　→　支持 1 · 反向 1/)
 assert.match(c.view,/待核假设/)
 assert.doesNotMatch(c.view,/信用期是否同步变化/)
 R.restoreFinance(c,saved);c.render();await tick()
 assert.match(c.view,/历史回看/)
 assert.doesNotMatch(c.view,/信用期是否同步变化/)
}
async function test(){
 await linkedReview()
 await peers()
 await joint()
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
 act('finMode','多期分析')
 assert.match(c.view,/三表联读/)
 act('finTrend','receivable')
 assert.match(c.view,/<h3>应收账款/)
 assert.match(R.memo(c).title,/期末 应收账款/)
 act('finCell','2024-12-31|net')
 assert.match(c.modal,/2024-12-31/)
 assert.doesNotMatch(c.modal,/2025-12-31/)
 act('finBasis','单季拆分')
 act('finTrend','conversion')
 assert.match(c.view,/缺少相邻累计期/)
 const position=R.captureFinance(c)
 act('finMode','财报对照')
 R.restoreFinance(c,position);c.render()
 assert.match(c.view,/趋势　\/　单季度/)
 act('finMode','财务透视')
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
 act('finMode','管理层')
 assert.match(c.view,/等待可核对的经营目标/)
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
 act('finMode','财务核查')
 assert.match(c.view,/来自模型的核验问题/)
 assert.match(c.view,/缺经营流入/)
 assert.doesNotMatch(c.view,/两期收支已核平/)
 act('finRule','stock')
 assert.match(c.view,/存货增长/)
 assert.match(R.memo(c).title,/存货/)
 act('finRuleProof','stock')
 assert.match(c.modal,/存货同比 − 营收同比，差值单位为百分点/)
 act('finRuleProof','conversion')
 assert.match(c.modal,/分别计算两项指标的同比/)
 assert.doesNotMatch(c.modal,/差值单位为百分点/)
 act('finRule','impairment')
 assert.match(c.view,/缺少本期或同期损益/)
 act('finCell',x.term+'|cfo')
 assert.match(c.modal,/期间累计/)
 assert.doesNotMatch(c.modal,/单季值/)
 assert.equal(R.captureFinance(c).qualityKey,'impairment')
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
 const hkSeries=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_valuation import Local,hk_valuation
import json
result=[]
for currency in ['HKD','USD']:
    t=Local()
    t.setUp()
    try:
        result.extend(hk_valuation(t,currency))
    finally:
        t.doCleanups()
print(json.dumps(result))
`],{cwd:__dirname,encoding:'utf8'}))
 const original=series.peers[0]
 const showPS=packet=>{series.peers[0]=packet;act('finValPoint','p1|ps');return c.modal}
 assert.match(showPS(hkSeries[0]),/同币种 × 1[\s\S]*15,000 HKD[\s\S]*345 HKD/)
 assert.match(showPS(hkSeries[2]),/缺少七天内的可用汇率[\s\S]*345 USD/)
 assert.doesNotMatch(c.modal,/≈|0\.0000 亿/)
 assert.match(showPS(hkSeries[3]),/15 × 1,000 × 0\.128 ÷ 345 ≈ 5\.57×/)
 assert.match(c.modal,/1 HKD = 0\.128 USD[\s\S]*2026-05-18[\s\S]*1,920 USD[\s\S]*345 USD/)
 series.peers[0]=original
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
