'use strict'
// Exercise the reader's actual modal actions using synthetic text and a local transport.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const nodes={pop:{open:true,addEventListener(){},removeEventListener(){}}},$=key=>nodes[key],calls=[]
let submit,dialog,current=true
const html=s=>String(s).replaceAll('<','&lt;')
function field(id,label,value){
  nodes[id]={value}
  return html(label)
}
const context=vm.createContext({$,html,field,select:(id,label,options,value)=>field(id,label,value),
  S:{kinds:['判断','经验'],hubAccess:'full'},practice:false,Knowledge:{canOrganize:()=>current},
  val:id=>$(id).value.trim(),toast:assert.fail,button:(_,t)=>t,sync:async()=>{},alert:assert.fail,
  modal(text,title,act){
    dialog=text
    submit=act
    for(const id of ['koEdit','koReview','koSaved','koBack','koHint','koPick','koOriginal','koKind','koFields']){
      delete nodes[id]
      if(text.includes('id="'+id+'"'))nodes[id]={closest:()=>({})}
    }
  }})
const source=fs.readFileSync(require.resolve('./knowledge_outcomes.js'),'utf8')
const outcomes=vm.runInContext(source+'\nKnowledgeOutcomes',context)
const body='🌊 首次记录。\n水位低了两厘米。'
const doc={id:'file',rev:7,version:2,versions:[{},{title:'<水位>',body}]}
const x={doc,zone:false,v:2,reading:{snapshot:()=>({quote:'低了两厘米'})}}
const call=async(_,op,data)=>{
  if(op==='OutcomeDiscard'){assert.equal(data.ticket,'token');return {discarded:true}}
  calls.push([op,JSON.parse(JSON.stringify(data))])
  if(op==='OutcomePreview')return {ticket:'token',lines:['<测试>'],source:'<摘录>',quote:data.quote}
  return {id:'saved'}
}
function change(target){
  $('koKind').value=target
  $('koKind').onchange()
}
;(async()=>{
  outcomes.open(x,call)
  assert.equal($('koQuote').value,'低了两厘米')
  assert.ok(!dialog.includes('<水位>'))
  $('koTitle').value='保留草稿'
  $('koNext').value='下周核实'
  change('project')
  $('koBrief').value='连续观测'
  change('task')
  assert.equal($('koTitle').value,'保留草稿')
  await submit()
  assert.equal(calls.length,1)
  assert.equal(calls[0][0],'OutcomePreview')
  assert.equal(calls[0][1].values.next,'下周核实')
  assert.ok($('koReview')&&!dialog.includes('<测试>'))
  $('koBack').onclick()
  assert.equal($('koTitle').value,'保留草稿')
  const original=$('koOriginal')
  original.selectionStart=body.indexOf('水位')
  original.selectionEnd=body.length
  $('koPick').onclick()
  change('project')
  assert.equal($('koBrief').value,'连续观测')
  await submit()
  assert.equal(calls[1][1].offset,Array.from(body.slice(0,body.indexOf('水位'))).length)
  assert.equal(calls[1][1].target,'project')
  $('koBack').onclick()
  change('memory')
  $('koKindName').value='判断'
  $('koRule').value='核对潮汐'
  $('koExcept').value='非沿海地区'
  await submit()
  assert.equal(calls[2][1].values.kind,'判断')
  assert.equal(calls[2][1].values.except,'非沿海地区')
  assert.equal(calls[2][1].quote,'水位低了两厘米。')
  assert.ok(calls.every(([op])=>op==='OutcomePreview'))
  current=false
  await assert.rejects(submit(),/资料已变化/)
  current=true
  await submit()
  assert.deepEqual(calls[3],['OutcomeSave',{ticket:'token',confirmed:true}])
  assert.ok($('koSaved')&&dialog.includes('查看候选与依据'))
  context.S.hubAccess='readonly'
  x.reading.snapshot=()=>({quote:'不在正文中的文字'})
  outcomes.open(x,call)
  assert.equal($('koQuote').value,'')
  assert.match(dialog,/value="project" disabled/)
  await assert.rejects(submit(),/连续原文/)
  assert.equal(calls.length,4)
  console.log('OK: editable outcomes, versioned selection, review before save, safe text and local candidates')
})().catch(e=>{console.error(e);process.exitCode=1})
