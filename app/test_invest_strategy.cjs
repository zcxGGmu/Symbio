'use strict'
// Exercise the actual strategy report, evidence and save/verify payloads in the quant dialog.
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const Q=require('./invest_quant.js')
const fixture=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_strategy import *
test=Strategies()
try:
    test.setUp()
    ids=series(5)
    financials(test)
    sample=call('investSampleRead',id=ids[-1])
    catalog=call('investStrategyCatalog',sample=ids[-1])
    cfg=config(ids,momentum=25,volatility=25,quality=25,value=25)
    cfg['trial']['step']=2
    report=query(cfg)
    receipt=save(cfg)
    history=call('investStrategyList')
    replay=query(None,'Replay',id=report['digest'])
    windows=[call('investSampleRead',id=uid)['sample']['rows'] for uid in ids]
    fixture=dict(sample=sample,catalog=catalog,report=report,receipt=receipt,history=history,replay=replay,windows=windows)
finally:
    test.doCleanups()
print(json.dumps(fixture))
`],{cwd:__dirname,encoding:'utf8',maxBuffer:4e6}))
global.html=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;')
const {sample,report,receipt,history,catalog,replay}=fixture
const fields={market:'CN',pool:'小样本',at:'',weight:'65',span:'2',st_capital:'10000',st_commission:'3',
  st_minimum:'5',st_slip:'0',st_participation:'10',st_seed:'0',st_test:'30',st_benchmark:'equal',
  st_basehold:'1',st_basestep:'1',st_basecap:'50',st_trialhold:'1',st_trialstep:'2',st_trialcap:'50'}
const dates=catalog.items.map(x=>({value:x.id,checked:x.id===sample.id}))
const calls=[],body={},notice={}
const root={isConnected:true,querySelectorAll:s=>s==='.stratDates input'?dates:
  s==='.stratDates input:checked'?dates.filter(x=>x.checked):[],querySelector:s=>{
    if(s==='.sampleBody')return body
    if(s==='[role=status]')return notice
    const name=s.split('"')[1]
    return {get value(){return fields[name]},set value(x){fields[name]=String(x)}}
  }}
let dialog
const c={v:{live:true,work:{},page:'量化'},zone:true,pop:{open:true},dialog:(_,view)=>{dialog=view},active:()=>true,
  q:s=>s==='.sampleDesk'?root:null}
global.api=async(op,d,zone)=>{
  assert.equal(zone,true)
  assert.equal(d.scene,'invest')
  calls.push([op,d])
  return {investSample:sample.sample,investSampleFreeze:sample,investSampleRead:sample,
    investStrategyCatalog:catalog,investStrategyList:history,investStrategyRead:receipt,
    investStrategySave:receipt,investStrategyRun:report,investStrategyReplay:replay}[op]
}
const click=key=>root.onclick({target:{closest:()=>({dataset:{sample:key}})}})
async function test(){
  for(const [i,rows] of fixture.windows.entries()){
    const pool=rows.map(r=>({code:r.code,bars:r.bars.map(b=>({close:b.adjusted}))}))
    const old=Q.rank(pool,3,{span:2,weight:65,hold:2}).map(j=>pool[j].code)
    assert.deepEqual(report.steps[i].ranks.base,old)
  }
  await Q.action(c,'sampleOpen')
  assert.match(dialog,/策略留档/)
  assert.doesNotMatch(body.innerHTML,/策略实验/)
  await click('freeze')
  assert.match(body.innerHTML,/策略实验/)
  await click('strategy')
  assert.equal(calls.at(-1)[1].sample,sample.id)
  for(const key of ['因子字典','完整年报','四因子等权','前日可排名池等权','只填虚拟本金'])assert.ok(body.innerHTML.includes(key),key)
  assert.doesNotMatch(body.innerHTML,/竞价成交|10194.96/)
  await click('strategyAll')
  assert.equal(dates.filter(x=>x.checked).length,5)
  await click('strategyOne')
  assert.equal(dates.filter(x=>x.checked).length,1)
  await click('strategyOriginal')
  assert.equal(fields.st_momentum,'65')
  fields.st_quality='10'
  await click('strategyRun')
  assert.match(notice.textContent,/合计 100%/)
  assert.equal(calls.length,3)
  await click('strategyAll')
  await click('strategyMix')
  await click('strategyRun')
  const request=calls.at(-1)[1].config
  assert.deepEqual(request,{...report.input,capital:'10000',fees:{...report.input.fees,minimum:'5'}})
  for(const key of ['共同有效区间','样本外','超基准','代码','营业收入','PARENT_NETPROFIT','开盘撮合','记账顺序','保存版本'])
    assert.ok(body.innerHTML.includes(key),key)
  await click('read:'+sample.id)
  assert.match(body.innerHTML,/返回策略对比/)
  await click('strategyBack')
  assert.match(body.innerHTML,/保存版本/)
  await click('strategySave')
  assert.equal(calls.at(-1)[1].expected,report.digest)
  assert.equal(calls.at(-1)[1].confirm,true)
  assert.match(body.innerHTML,/只读留档/)
  assert.doesNotMatch(body.innerHTML,/保存版本/)
  await click('strategyList')
  assert.ok(body.innerHTML.includes('strategyRead:'+report.digest))
  await click('strategyRead:'+report.digest)
  await click('strategyReplay')
  assert.match(notice.textContent,/复算一致/)
  assert.equal(calls.at(-1)[1].id,report.digest)
  await click('strategyEdit')
  assert.match(body.innerHTML,/name="st_trialstep"[^>]+value="2"/)
  const pending=click('strategyRun')
  c.pop.open=false
  await pending
  assert.match(body.innerHTML,/运行对比/)
  assert.equal(c.v.work.quant,undefined)
  console.log('OK: frozen strategy selection, weights, common window, trace, archive, replay, edits and dismissed response')
}
test().catch(e=>{console.error(e);process.exitCode=1})
