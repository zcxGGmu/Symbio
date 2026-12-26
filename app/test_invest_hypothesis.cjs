'use strict'
// Exercise the quant dialog with real local receipts and simulated model responses.
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const Q=require('./invest_quant.js')
const fixture=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_hypothesis import *
test=Hypotheses()
try:
    test.setUp()
    payload=setup(test)
    ids=payload['config']['samples']
    sample=call('investSampleRead',id=ids[-1])
    catalog=call('investStrategyCatalog',sample=ids[-1])
    with mock_text(json.dumps(ANSWER)):
        preview=ask('Preview',**payload)
        plan=ask('Generate',**payload,ticket=preview['ticket'],confirm=True)
    entry=execution(plan)
    with mock_text(json.dumps(response(entry))):
        rp=ask('ReviewPreview',id=entry['id'])
        explanation=ask('ReviewGenerate',id=entry['id'],ticket=rp['ticket'],confirm=True)
    with patch.object(store,'clock',return_value=END):
        replay=call('investStrategyReplay',id=entry['report']['digest'])
    fixture=dict(investSample=sample['sample'],investSampleFreeze=sample,investStrategyCatalog=catalog,
        investHypothesisPreview=preview,investHypothesisGenerate=plan,investHypothesisRun=entry,
        investHypothesisReviewPreview=rp,investHypothesisReviewGenerate=explanation,
        investHypothesisList=ask('List'),investHypothesisRead=ask('Read',id=entry['id']),
        investStrategyReplay=replay,payload=payload)
finally:
    test.doCleanups()
print(json.dumps(fixture))
`],{cwd:__dirname,encoding:'utf8',maxBuffer:4e6}))
global.html=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;')
const {payload,investHypothesisGenerate:plan,investHypothesisRun:entry}=fixture
const fields={market:'CN',pool:'小样本',at:'',weight:'65',span:'2',st_capital:'10000',st_commission:'3',
  st_minimum:'5',st_slip:'0',st_participation:'10',st_seed:'0',st_test:'30',st_benchmark:'equal',
  st_basehold:'1',st_basestep:'1',st_basecap:'50',st_trialhold:'1',st_trialstep:'1',st_trialcap:'50',
  st_momentum:'65',st_volatility:'35',st_quality:'0',st_value:'0',hypText:payload.hypothesis}
const dates=fixture.investStrategyCatalog.items.map(x=>({value:x.id,checked:false}))
const calls=[],body={},notice={},focused=[],jumps=[]
const node=name=>({classList:{add:x=>focused.push([name,x])},scrollIntoView:()=>jumps.push(name)})
const root={isConnected:true,querySelectorAll:s=>s==='.stratDates input'?dates:
  s==='.stratDates input:checked'?dates.filter(x=>x.checked):[],querySelector:s=>{
    if(s==='.sampleBody')return body
    if(s==='[role=status]')return notice
    if(s==='[data-period="outside"]')return {...node('outside'),nextElementSibling:{querySelectorAll:q=>[node(q)]}}
    if(s==='[data-hyp-ref="R1"]')return node('R1')
    const name=s.split('"')[1]
    return {value:fields[name],checked:false}
  }}
let dialog
const c={v:{live:true,work:{},page:'量化'},zone:true,pop:{open:true},dialog:(_,view)=>{dialog=view},active:()=>true,
  q:s=>s==='.sampleDesk'?root:null}
global.api=async(op,d,zone)=>{
  assert.equal(zone,true)
  assert.equal(d.scene,'invest')
  calls.push([op,structuredClone(d)])
  return structuredClone(fixture[op])
}
const click=key=>root.onclick({target:{closest:()=>({dataset:{sample:key}})}})
async function test(){
  await Q.action(c,'sampleOpen')
  assert.match(dialog,/假设留档/)
  await click('freeze')
  await click('strategy')
  assert.match(body.innerHTML,/AI 投资假设/)
  await click('strategyAll')
  await click('hypStart')
  assert.match(body.innerHTML,/请只写公开假设/)
  await click('hypPreview')
  assert.deepEqual(calls.at(-1),['investHypothesisPreview',{scene:'invest',...payload}])
  assert.match(body.innerHTML,/尚未发送/)
  assert.ok(body.innerHTML.includes(payload.hypothesis))
  assert.equal(calls.length,4)
  await click('hypEdit')
  assert.ok(body.innerHTML.includes(payload.hypothesis))
  await click('hypPreview')
  await click('hypSend')
  assert.deepEqual(calls.at(-1),['investHypothesisGenerate',{scene:'invest',...payload,confirm:true,
    ticket:fixture.investHypothesisPreview.ticket}])
  for(const key of ['确认参数，运行并留档','原设置','0 / 0 / 50 / 50','沿用','调整','主检验','已披露股本','默认只保留原文指纹'])
    assert.ok(body.innerHTML.includes(key),key)
  assert.doesNotMatch(body.innerHTML,/保存版本|未满足|hypRemember" checked/)
  assert.ok(!calls.some(([op])=>op.endsWith('Run')))
  await click('hypRun')
  assert.deepEqual(calls.at(-1),['investHypothesisRun',{scene:'invest',confirm:true,remember:false,
    token:plan.token,expected:plan.expected}])
  for(const key of ['假设原文未保存','样本外','未满足','持平','hypRef:R1','预览 AI 复核','逐期信号'])
    assert.ok(body.innerHTML.includes(key),key)
  assert.ok(!body.innerHTML.includes(payload.hypothesis))
  await click('hypRef:R1')
  assert.deepEqual(focused[0],['td:nth-child(5)','hypFocus'])
  assert.deepEqual(jumps,['outside'])
  await click('hypReview')
  assert.deepEqual(calls.at(-1),['investHypothesisReviewPreview',{scene:'invest',id:entry.id}])
  assert.match(body.innerHTML,/确认发送并保存复核问题/)
  assert.doesNotMatch(body.innerHTML,/小样本|600519|10000/)
  await click('hypReviewSend')
  assert.deepEqual(calls.at(-1),['investHypothesisReviewGenerate',{scene:'invest',id:entry.id,
    ticket:fixture.investHypothesisReviewPreview.ticket,confirm:true}])
  assert.match(body.innerHTML,/hypEvidence:R1/)
  assert.match(body.innerHTML,/最大回撤比动量低波深 0\.17 个百分点/)
  assert.match(body.innerHTML,/查看完整配置与冻结编号/)
  assert.doesNotMatch(body.innerHTML,/预览 AI 复核/)
  await click('hypEvidence:R1')
  assert.deepEqual(jumps,['outside','R1'])
  await click('hypList')
  assert.ok(body.innerHTML.includes('hypRead:'+entry.id))
  await click('hypRead:'+entry.id)
  assert.match(body.innerHTML,/AI 复核顺序/)
  await click('strategyReplay')
  assert.equal(calls.at(-1)[1].id,entry.report.digest)
  assert.match(notice.textContent,/复算一致/)
  await click('strategyEdit')
  await click('hypStart')
  fixture.investHypothesisGenerate={...plan,token:null,plan:{...plan.plan,coverage:{...plan.plan.coverage,
    blockCount:1,blocked:['<缺少财报>']}}}
  await click('hypPreview')
  await click('hypSend')
  assert.match(body.innerHTML,/暂不能运行/)
  assert.match(body.innerHTML,/&lt;缺少财报/)
  assert.doesNotMatch(body.innerHTML,/确认参数，运行并留档/)
  await click('hypEdit')
  await click('hypSettings')
  assert.match(body.innerHTML,/因子字典/)
  await click('hypStart')
  await click('hypPreview')
  const pending=click('hypSend')
  c.pop.open=false
  await pending
  assert.match(body.innerHTML,/发送预览/)
  assert.equal(calls.filter(([op])=>op.endsWith('Run')).length,1)
  assert.equal(c.v.work.quant,undefined)
  console.log('OK: hypothesis preview, separate confirmation, evidence links, optional review, replay, gaps and stale response')
}
test().catch(e=>{console.error(e);process.exitCode=1})
