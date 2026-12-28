'use strict'
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const R=require('./invest_research.js')
const packet=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_wire import Local,call,company,TITLE,json
t=Local()
t.setUp()
try:
 call('investWireSync')
 company('cn-AN11',text='<img>')
 company('manual-14','【转载】'+TITLE,'订阅')
 company('cn-AN12','更正：'+TITLE,day=19)
 print(json.dumps(call()))
finally:t.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
global.html=s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;')
global.toast=()=>{}
global.confirm=()=>true
const tick=()=>new Promise(resolve=>setImmediate(resolve))
const s={name:'示例',code:'600519.SH',events:[],bars:[]}
const v={work:{},page:'资讯',pool:[s],code:s.code,live:true}
const c={s,v,bars:[],zone:true,badge:()=>'',active:()=>true,pop:{open:false},
 btn:(a,label,k)=>`<button data-i="${a}" data-v="${k}">${label}</button>`,tabs:(a,t)=>t.join(' '),
 q:()=>null,render(){c.view=R.news(c);R.newsBind(c)},dialog(title,body){c.modal=title+body}}
const act=(a,k='')=>assert.equal(R.action(c,a,k),true)
async function test(){
 const actions=[]
 global.api=async(op,args,zone)=>{
   assert.equal(zone,true)
   assert.equal(args.scene,'invest')
   actions.push(op)
   if(op==='investWireSync'){
     assert.deepEqual(args,{scene:'invest'})
     return {changed:3,total:5,success:5}
   }
   if(op==='investWireLink')assert.ok(args.link&&args.uid.startsWith('wire-')&&args.version)
   return packet
 }
 c.render()
 await tick()
 assert.match(c.view,/来源 5 \/ 5/)
 act('wireFilter','更正')
 assert.match(c.view,/3 条记录/)
 assert.match(c.view,/&lt;img&gt;/)
 assert.doesNotMatch(c.view,/<img>/)
 assert.match(R.eventMemo(c).evidence,/示例实业/)
 act('wireFilter','监管')
 assert.match(c.view,/仅有标题/)
 act('wireLink')
 await tick()
 act('wireHealth')
 assert.match(c.modal,/香港金管局/)
 act('wireSync')
 await tick()
 assert.deepEqual(actions,['investWire','investWireLink','investWireSync','investWire'])
 const p=R.captureNews(c)
 assert.ok(p.expected)
 R.restoreNews(c,{...p,expected:'另一版'})
 c.render();await tick()
 assert.match(c.view,/原披露已换版/)
 assert.equal(R.eventMemo(c).evidence,undefined)
 R.restoreNews(c,p)
 c.render();await tick()
 assert.equal(R.captureNews(c).expected,p.expected)
 let done
 global.api=()=>new Promise(resolve=>{done=resolve})
 act('wireLoad')
 v.page='盯盘'
 done({groups:[],feeds:[]})
 await tick()
 v.page='资讯';c.render()
 assert.match(c.view,/按揭贷款调查/)
 v.cut='2026-05-18';c.render()
 assert.doesNotMatch(c.view,/按揭贷款调查|wireSync/)
 done({groups:[],feeds:[]})
 await tick()
 assert.match(c.view,/回放至/)
 const history=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_impact import CODE,event,history,fixture,timeline,json,NOW,patch,store
t=fixture.Local()
t.setUp()
try:
 with patch.object(store,'clock',return_value=NOW.replace(day=15,hour=12)):
  x=event(title='项目投产公告',day='2026-05-15')
 history()
 event(title='后续更正',day='2026-05-16')
 args=dict(uid=x['uid'],version=x['evidence']['version'])
 print(json.dumps(dict(packet=fixture.call(code=CODE),then=timeline(args,mode='then'),latest=timeline(args))))
finally:t.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
 v.cut='';s.code=v.code=history.latest.code
 c.fmt=c.signed=c.colored=String
 c.bars=history.latest.graph.points.map(x=>x.stock)
 global.api=async(op,args)=>{
   if(op==='investWire')return history.packet
   assert.equal(op,'investEventWindow')
   assert.equal(args.scene,'invest')
   assert.equal(args.code,s.code)
   return history[args.mode]
 }
 c.render();await tick()
 const ver=history.then.target.evidence.version
 act('wireThen',ver);await tick()
 assert.match(c.view,/收录时快照/)
 assert.doesNotMatch(c.view,/后续更正|逐日核对/)
 act('wireLatest',ver);await tick()
 assert.match(c.view,/逐日核对/)
 assert.match(c.view,/后续更正/)
 assert.match(c.view,/沪深 300/)
 assert.match(c.view,/仅报告共现/)
 v.count=38
 c.go=k=>{v.page=k}
 act('wireK')
 assert.equal(v.page,'盯盘')
 assert.equal(R.flags(c)[0].item.windowVersion,ver)
 R.select(c,R.flags(c)[0].item)
 c.render();await tick()
 assert.match(c.view,/收录时快照/)
 assert.doesNotMatch(c.view,/后续更正/)
 act('wireExit')
 assert.match(c.view,/后续更正/)
 console.log('OK: market feeds, source chain, local filters, disclosure links, replay and stale responses')
}
test().catch(err=>{console.error(err);process.exitCode=1})
