'use strict'
const assert=require('node:assert/strict')
const P=require('./invest_portfolio.js')
global.html=x=>String(x??'').replaceAll('<','&lt;')
global.toast=msg=>{throw Error(msg)}
const calls=[],password={value:'synthetic passphrase'}
let markup='',modal,late
const account={id:'account',alias:'private alias',currency:'CNY',entries:[],balance:{cash:'47832.51'}}
const t={...account,currency:'CNY',cash:'47832.51',day:'2026-05-19',positions:[
  {code:'600123.SH',qty:'37',cost:'5167.49',weight:'10.00',value:'5021.92',mark:{day:'2026-05-19',price:'135.728'}}],
  cases:[{key:'cap',id:'R1',label:'单股权重超限',code:'600123.SH',observed:'10.00',limit:'8'}]}
const response={rev:'r1',accounts:[account],ttl:300,token:'opaque',snapshot:'hash',
  report:{accounts:[t],day:t.day,weights:{},rules:{cap:'8'}}}
global.api=async(op,data,zone)=>{
  calls.push(op)
  assert.equal(zone,true)
  assert.equal(data.scene,'invest')
  if(op==='investLedgerStatus')return {exists:true}
  if(op==='investLedgerOpen')return late||response
  if(op==='investLedgerLock')return {}
  if(op==='investLedgerIdeas')return {chains:{x:[1,2].map(version=>({id:'x',version,logic:'原判断'+version,
    source:{title:'旧版任务',evidence:[{text:'原文片段'+version}]},decision:'维持',code:'600123.SH',at:t.day}))}}
  if(op==='investLedgerDailyPreview'){
    assert.equal(data.snapshot,'daily')
    assert.equal(data.logic,undefined)
    return {ticket:'day',runtime:{model:'mock'},instructions:'仅核验',prompt:'匿名摘要类别'}
  }
  if(op==='investLedgerDailyGenerate'){
    assert.equal(data.ticket,'day')
    return {day:t.day,items:[{answer:{ref:'E1',topic:'经营现金流',question:'核验问题？',counter:'反证问题？'},
      id:'doc',held:true,kind:'report',title:'合成财报',at:t.day,reasons:[],holdings:[],tasks:[],evidence:[]}]}
  }
  if(op==='investLedgerFocus')return {day:t.day,held:1,watched:1,errors:0,snapshot:'daily',batch:['doc'],items:[
    {id:'doc',held:true,kind:'event',code:'600123.SH',title:'合成公告',at:t.day,
      reasons:['全账户仓位 10%'],holdings:[],tasks:[],evidence:[{title:'原始披露',text:'测试原文'}]}]}
  if(op==='investLedgerAIPreview'){
    assert.equal(data.snapshot,'hash')
    return {ticket:'once',runtime:{model:'mock'},instructions:'服务指令测试',prompt:'匿名复核内容'}
  }
  if(op==='investLedgerAIGenerate'){
    assert.equal(data.ticket,'once')
    return {items:[{ref:'R1',question:'是否跨户集中？',counter:'是否权重失真？'}],runtime:{model:'mock'}}
  }
  throw Error(op)
}
const ctx={v:{work:{}},zone:true,active:()=>true,go(page){ctx.v.page=page;ctx.render()},
  btn:(a,t)=>'<button>'+t+'</button>',render(){markup=P.view(ctx)},
  pop:{open:false,close(){this.open=false},replaceChildren(){modal=null},addEventListener(){},removeEventListener(){}},
  dialog(title,body){modal={body};ctx.pop.open=true},q:s=>s==='.bookForm'?modal:s==='#bkPassword'?password:s.includes('Send')?{}:null}
const act=async (a,k='')=>{assert.ok(P.action(ctx,a,k));await new Promise(resolve=>setImmediate(resolve))}
;(async()=>{
  await act('bkEnter');await act('bkStart');await act('bkOpen')
  assert.equal(password.value,'')
  assert.ok(!modal)
  assert.doesNotMatch(markup,/47,?832|private alias|600123|5167|权重超限/)
  await act('bkHide')
  assert.match(markup,/47,832/)
  assert.match(markup,/权重超限/)
  assert.match(markup,/600123.SH/)
  await act('bkReview')
  assert.match(modal.body,/匿名复核内容/)
  assert.match(modal.body,/服务指令测试/)
  assert.doesNotMatch(modal.body,/600123|private alias/)
  assert.equal(calls.at(-1),'investLedgerAIPreview')
  await act('bkSend')
  assert.match(markup,/是否跨户集中/)
  assert.match(markup,/是否权重失真/)
  await act('bkFocus')
  assert.match(markup,/测试原文/)
  assert.match(markup,/全账户仓位/)
  await act('bkDailyPreview')
  assert.match(modal.body,/匿名摘要类别/)
  assert.equal(calls.at(-1),'investLedgerDailyPreview')
  await act('bkDailySend')
  assert.match(markup,/反证问题/)
  await act('bkIdeas')
  assert.match(markup,/原文片段2/)
  await act('bkVersion','1')
  assert.match(markup,/历史版本/)
  assert.match(markup,/原文片段1/)
  assert.doesNotMatch(markup,/原文片段2/)
  await act('bkCover')
  assert.doesNotMatch(markup,/合成公告|全账户仓位|600123|private alias|原文片段|原判断|反证问题/)
  await act('bkHide')
  await act('bkHide')
  assert.doesNotMatch(markup,/47,?832|private alias|600123|5,?167|权重超限|是否跨户集中|是否权重失真/)
  assert.deepEqual(P.memo(ctx),{})
  assert.doesNotMatch(JSON.stringify(ctx.v),/47832|private alias|opaque/)
  await act('bkLock')
  assert.doesNotMatch(markup,/47832|private alias/)
  let finish
  late=new Promise(resolve=>{finish=resolve})
  await act('bkStart');await act('bkOpen')
  P.leave(ctx.v);finish(response)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(P.privateView(ctx.v),false)
  assert.equal(calls.filter(x=>x==='investLedgerLock').length,2)
  assert.doesNotMatch(markup,/47832|private alias/)
  console.log('OK: personal ledger masking, uncached credentials, memo isolation, lock and late unlock')
})().catch(e=>{console.error(e);process.exit(1)})
