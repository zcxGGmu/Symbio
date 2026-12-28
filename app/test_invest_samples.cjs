'use strict'
// Render the real sample packet and exercise the dialog without a running desktop or user database.
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const Q=require('./invest_quant.js')
const fixture=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_samples import *
test = Samples()
try:
    test.setUp()
    seed(extra=[fact('action','split:0.5',A,DAYS[-1],source='<synthetic>'),
                fact('member','out',C),fact('status','delisted',C)])
    before = request()
    saved = request('investSampleFreeze',expected=before['digest'],confirm=True)
    change = request('investSamplePreview',csv=HEADER+fact('status','halted',B)+chr(10)+fact('exits','1'))
    print(json.dumps(dict(before=before,saved=saved,change=change,history=call('investSampleList'))))
finally:
    test.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))

global.html=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;')
const values={market:'CN',pool:'小样本',at:'2026-05-19T18:00',weight:'65',span:'2',year:'2026'}
const calls=[],body={},notice={},changes={},textarea={value:''}
let dialog,active=true,wait
const root={isConnected:true,querySelectorAll:()=>[],querySelector:s=>{
  if(s==='.sampleBody')return body
  if(s==='[role=status]')return notice
  if(s==='.sampleChanges')return changes
  if(s==='textarea')return body.innerHTML?.includes('<textarea')?textarea:null
  return {value:values[s.split('"')[1]]}
}}
const c={v:{live:true,code:'600519.SH',work:{},page:'量化'},pop:{open:true},zone:true,
  active:()=>active,q:s=>s==='.sampleDesk'?root:null,dialog:(title,markup)=>{dialog=title+markup}}
global.api=async(op,d,zone)=>{
  assert.equal(zone,true)
  assert.equal(d.scene,'invest')
  calls.push([op,d])
  if(wait)return wait
  return {investSample:fixture.before,investSampleFreeze:fixture.saved,investSampleList:fixture.history,
    investSampleRead:fixture.saved,investSamplePreview:fixture.change,investSampleImport:fixture.change,
    investSamplePlan:{csv:'calendar,2026-05-19,,open,-,示例'}}[op]
}
const click=key=>root.onclick({target:{closest:()=>({dataset:{sample:key}})}})
async function test(){
  await Q.action(c,'sampleOpen')
  assert.match(dialog,/练习区/)
  assert.equal(calls[0][1].until,fixture.before.until)
  assert.match(body.innerHTML,/600519.SH/)
  assert.match(body.innerHTML,/已调出/)
  assert.match(body.innerHTML,/20.00%/)
  await click('calendar')
  assert.match(body.innerHTML,/09:30–11:30/)
  assert.match(body.innerHTML,/休市/)
  await click('stock:600519.SH')
  assert.match(body.innerHTML,/0.5/)
  assert.match(body.innerHTML,/&lt;synthetic>/)
  assert.doesNotMatch(body.innerHTML,/<synthetic>/)
  await click('freeze')
  assert.equal(calls.at(-1)[1].expected,fixture.before.digest)
  assert.equal(calls.at(-1)[1].confirm,true)
  assert.match(body.innerHTML,/只读留档/)
  assert.doesNotMatch(body.innerHTML,/data-sample="freeze"/)
  await click('list')
  assert.match(body.innerHTML,/小样本/)
  await click('read:'+fixture.saved.id)
  assert.equal(calls.at(-1)[1].id,fixture.saved.id)
  assert.match(body.innerHTML,/只读留档/)
  await click('input')
  await click('plan')
  assert.match(textarea.value,/calendar/)
  await click('preview')
  assert.match(changes.innerHTML,/累计退市核对数/)
  assert.match(changes.innerHTML,/确认追加版本/)
  root.oninput({target:{closest:()=>false}})
  assert.equal(changes.innerHTML,'')
  await click('preview')
  await click('import')
  assert.equal(calls.at(-1)[1].expected,fixture.change.digest)
  assert.match(body.innerHTML,/追加 2 条/)
  root.oninput({target:{closest:()=>true}})
  assert.equal(body.innerHTML,'')
  await Q.sampleOpen(c,'read:'+fixture.saved.id,{pool:'光学制造',market:'HK'})
  assert.match(dialog,/value="光学制造"/)
  assert.match(dialog,/value="HK" selected/)
  assert.match(body.innerHTML,/只读留档/)
  root.oninput({target:{closest:()=>true}})
  assert.equal(body.innerHTML,'')
  let finish
  wait=new Promise(ok=>{finish=ok})
  const pending=click('build')
  active=false
  finish(fixture.before)
  await pending
  assert.equal(body.innerHTML,'')
  active=true
  const refresh=click('build')
  c.pop.open=false
  await refresh
  assert.equal(body.innerHTML,'')
  console.log('OK: dated sample, sources, calendar, ranking, import, freeze, history and stale view guards')
}
test().catch(e=>{console.error(e);process.exitCode=1})
