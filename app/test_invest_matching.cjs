'use strict'
// The click path uses genuine INV-25 and INV-26 responses produced in one temporary database.
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const Q=require('./invest_quant.js')
const fixture=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_matching import *
test = Matching()
try:
    test.setUp()
    uid = prepare()
    opening()
    sample = call('investSampleRead',id=uid)
    orders = [order(),order(qty=150),order(limit='5.80'),order(qty=500)]
    report = run(uid,orders)
    receipt = run(uid,orders,op='investMatchSave',expected=report['digest'],confirm=True)
    fixture = dict(sample=sample,report=report,receipt=receipt,history=run(uid,op='investMatchList'))
finally:
    test.doCleanups()
print(json.dumps(fixture))
`],{cwd:__dirname,encoding:'utf8'}))
const {sample,report,receipt,history}=fixture
global.html=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;')
const fields={market:'CN',pool:'小样本',at:'',weight:'65',span:'2',capital:'10000',commission:'3',minimum:'5',
  slip:'0',participation:'10',orders:'600519.SH,买,100,6,0'}
const body={},notice={},calls=[]
const root={isConnected:true,querySelectorAll:()=>[],querySelector:s=>{
  if(s==='textarea')return body.innerHTML?.includes('<textarea')?{name:'orders'}:null
  if(s==='.sampleBody')return body
  if(s==='[role=status]')return notice
  return {value:fields[s.split('"')[1]]}
}}
const c={v:{live:true,work:{},page:'量化'},zone:true,pop:{open:true},dialog(){},active:()=>true,
  q:s=>s==='.sampleDesk'?root:null}
global.api=async(op,d,zone)=>{
  assert.equal(zone,true)
  assert.equal(d.scene,'invest')
  calls.push([op,d])
  return {investSample:sample.sample,investSampleFreeze:sample,investMatch:report,investMatchList:history,
    investMatchSave:receipt,investMatchRead:receipt}[op]
}
const click=key=>root.onclick({target:{closest:()=>({dataset:{sample:key}})}})
async function test(){
  await Q.action(c,'sampleOpen')
  assert.doesNotMatch(body.innerHTML,/data-sample="match"/)
  await click('freeze')
  assert.match(body.innerHTML,/模拟下一开盘/)
  await click('match')
  assert.match(body.innerHTML,/600519.SH,买,100,6,0/)
  assert.doesNotMatch(body.innerHTML,/5.90:5000/)
  await click('input')
  assert.match(body.innerHTML,/导入历史记录/)
  assert.match(body.innerHTML,/auction/)
  await click('match')
  fields.orders+='\n600519.SH,卖,100,6,100'
  await click('matchRun')
  assert.match(notice.textContent,/期初可卖/)
  assert.equal(calls.length,2)
  fields.orders='600519.SH,买,100,6,0\n600519.SH,买,150,6,0\n600519.SH,买,100,5.80,0\n600519.SH,买,500,6,0'
  await click('matchRun')
  assert.equal(calls.at(-1)[1].sample,sample.id)
  assert.deepEqual(calls.at(-1)[1].orders,report.input.orders)
  assert.equal(calls.at(-1)[1].capital,'10000')
  for(const text of ['已成交','未成交','5.90:5000','竞价参与上限','可卖','过户费','限价','整笔未成交','次交易日可卖'])
    assert.ok(body.innerHTML.includes(text),text)
  await click('matchSave')
  assert.equal(calls.at(-1)[1].expected,report.digest)
  assert.equal(calls.at(-1)[1].confirm,true)
  assert.match(body.innerHTML,/只读留档/)
  assert.doesNotMatch(body.innerHTML,/data-sample="matchSave"/)
  await click('matchList')
  assert.match(body.innerHTML,/matchRead:/)
  await click('matchRead:'+report.digest)
  assert.equal(calls.at(-1)[1].id,report.digest)
  assert.match(body.innerHTML,/只读留档/)
  await click('matchEdit')
  assert.match(body.innerHTML,/600519.SH,买,150,6,0/)
  const pending=click('matchRun')
  c.pop.open=false
  await pending
  assert.match(body.innerHTML,/模拟限价委托/)
  assert.equal(c.v.work.quant,undefined)
  console.log('OK: frozen order setup, fee and rejection trace, read-only receipts, edits and dismissed response')
}
test().catch(e=>{console.error(e);process.exitCode=1})
