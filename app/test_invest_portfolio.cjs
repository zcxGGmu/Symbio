'use strict'
const assert=require('node:assert/strict')
const P=require('./invest_portfolio.js')
global.html=x=>String(x??'').replaceAll('<','&lt;')
global.toast=msg=>{throw Error(msg)}
const calls=[],password={value:'synthetic passphrase'}
let markup='',modal,late
const account={id:'account',alias:'private alias',currency:'CNY',entries:[],balance:{cash:'47832.51'}}
const response={rev:'r1',accounts:[account],ttl:300,token:'opaque'}
global.api=async(op,data,zone)=>{
  calls.push(op)
  assert.equal(zone,true)
  assert.equal(data.scene,'invest')
  if(op==='investLedgerStatus')return {exists:true}
  if(op==='investLedgerOpen')return late||response
  if(op==='investLedgerLock')return {}
  throw Error(op)
}
const ctx={v:{work:{}},zone:true,active:()=>true,go(page){ctx.v.page=page;ctx.render()},
  btn:(a,t)=>'<button>'+t+'</button>',render(){markup=P.view(ctx)},
  pop:{open:false,close(){this.open=false},replaceChildren(){modal=null},addEventListener(){},removeEventListener(){}},
  dialog(){modal={};ctx.pop.open=true},q:s=>s==='.bookForm'?modal:s==='#bkPassword'?password:null}
const act=async a=>{assert.ok(P.action(ctx,a,''));await new Promise(resolve=>setImmediate(resolve))}
;(async()=>{
  await act('bkEnter');await act('bkStart');await act('bkOpen')
  assert.equal(password.value,'')
  assert.ok(!modal)
  assert.doesNotMatch(markup,/47832|private alias/)
  await act('bkHide')
  assert.match(markup,/47832/)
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
