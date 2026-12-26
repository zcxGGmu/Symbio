'use strict'
// Drive the two investment entry points against receipts from the isolated matching engine.
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const Q=require('./invest_quant.js')
const P=require('./invest_portfolio.js')
const fixture=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_paper import *
test=Paper()
try:
    test.setUp()
    a=begin(cap=50,hold=1)
    receipt=call('investStrategyRead',id=a['spec']['run'])
    sample=call('investSampleRead',id=a['state']['sample'])
    history=paper_call('List')
    p=command(a,'Plan')
    q=command(a,'Submit',plan=p['digest'])
    c=command(q,'Cancel',orderId=q['state']['pending'][0]['id'])
    b=send(c,A,1600)
    rejected=send(b,A,2000)
    m=command(rejected,'Match')
    final=advance(m)
    fixture=dict(investPaperList=history,investPaperCreate=a,investPaperRead=a,investPaperPlan=p,
                 batch=q,investPaperCancel=c,investPaperSubmit=b,rejected=rejected,investPaperMatch=m,
                 investPaperAdvance=final,investStrategyRead=receipt,investStrategyList=call('investStrategyList'),
                 investSample=sample['sample'],investSampleFreeze=sample)
finally:
    test.doCleanups()
print(json.dumps(fixture))
`],{cwd:__dirname,encoding:'utf8',maxBuffer:4e6}))
global.html=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;')
const {investPaperCreate:a,investPaperMatch:m,investPaperPlan:plan,batch}=fixture
const fields={market:'CN',pool:'研究池',paperSlot:'1',paperSide:'trial',paperDirection:'buy',
  paperCode:'600519.SH',paperLimit:'10',paperQty:'1600',paperNext:m.next[0].id}
const calls=[],body={},notice={}
const root={isConnected:true,querySelectorAll:()=>[],querySelector:s=>{
  if(s==='.sampleBody')return body
  if(s==='[role=status]')return notice
  const name=s.split('"')[1]
  return {get value(){return fields[name]},set value(x){fields[name]=x}}
}}
let dialog
const c={v:{live:true,work:{},page:'组合'},zone:true,pop:{open:true},dialog:(_,view)=>{dialog=view},active:()=>true,
  q:s=>s==='.sampleDesk'?root:null}
global.api=async(op,data,zone)=>{
  assert.equal(zone,true)
  assert.equal(data.scene,'invest')
  assert.doesNotMatch(op,/Ledger|Reading|Generate|Quote|Sync/)
  calls.push([op,data])
  const key=data.plan?'batch':op==='investPaperSubmit'&&data.order.qty===2000?'rejected':op
  assert.ok(fixture[key],key)
  return structuredClone(fixture[key])
}
const click=key=>root.onclick({target:{closest:()=>({dataset:{sample:key}})}})
const verify=(op,params)=>assert.deepEqual(calls.at(-1),['investPaper'+op,{scene:'invest',...params}])
const scope=x=>({account:x.account,expected:x.head,sample:x.state.sample})
async function test(){
  await P.action(c,'paperOpen')
  assert.match(dialog,/模拟账户/)
  verify('List',{})
  assert.match(body.innerHTML,/从策略留档开户/)
  assert.equal(calls.length,1)
  await click('paperRead:'+a.account)
  assert.match(body.innerHTML,/仅模拟/)
  assert.match(body.innerHTML,/无真实委托/)
  await click('strategyList')
  await click('strategyRead:'+a.spec.run)
  assert.match(body.innerHTML,/模拟开户/)
  await click('paperNew')
  assert.match(body.innerHTML,/空仓开始/)
  assert.match(body.innerHTML,/明文备份/)
  await click('paperCreate')
  verify('Create',{run:a.spec.run,side:'trial',slot:1,confirm:true})
  await click('paperPlan')
  verify('Plan',scope(a))
  assert.match(body.innerHTML,/确认提交虚拟委托/)
  assert.match(body.innerHTML,/2400/)
  await click('paperBatch')
  verify('Submit',{...scope(a),plan:plan.digest,confirm:true})
  const id=batch.state.pending[0].id
  assert.ok(body.innerHTML.includes('paperCancel:'+id))
  await click('paperCancel:'+id)
  verify('Cancel',{...scope(batch),orderId:id,confirm:true})
  assert.match(body.innerHTML,/已释放预留/)
  root.oninput({target:{name:'paperCode',closest:()=>true}})
  assert.match(body.innerHTML,/提交虚拟委托/)
  root.onchange({target:{name:'paperCode',value:'000001.SZ'}})
  assert.equal(Number(fields.paperLimit),9.5)
  fields.paperLimit='10'
  await click('paperSubmit')
  verify('Submit',{...scope(fixture.investPaperCancel),confirm:true,
    order:{code:fields.paperCode,side:'buy',qty:1600,limit:'10'}})
  assert.match(body.innerHTML,/16005.16/)
  fields.paperQty='2000'
  await click('paperSubmit')
  assert.match(body.innerHTML,/拒单 · .*单股上限/)
  await click('paperMatch')
  verify('Match',{...scope(fixture.rejected),confirm:true})
  for(const marker of ['执行日志','部分成交 1','成交 1000 股','到期未成交 600 股','开盘已结算','39994.90','竞价容量','2026-05-20　开盘结算'])
    assert.ok(body.innerHTML.includes(marker),marker)
  assert.doesNotMatch(body.innerHTML,/paperMatch|paperSubmit|paperCancel:/)
  await click('paperAdvance')
  verify('Advance',{...scope(m),confirm:true,next:fields.paperNext})
  assert.match(body.innerHTML,/下一开盘可卖/)
  const pending=click('paperList')
  c.pop.open=false
  await pending
  assert.match(body.innerHTML,/下一开盘可卖/)
  assert.equal(c.v.work.quant,undefined)
  assert.equal(Q.action({...c,v:{live:false}},'paperOpen'),false)
  console.log('OK: isolated paper account, strategy preview, manual entry, rejection, cancellation, partial fill and day change')
}
test().catch(e=>{console.error(e);process.exitCode=1})
