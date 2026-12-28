'use strict'
const assert=require('node:assert/strict')
const vm=require('node:vm')
const {readFileSync}=require('node:fs')
const calls=[], html=x=>String(x).replaceAll('<','&lt;')
let page,output,resolve,study
const env={Invest:{register:(name,p)=>{page=p}},InvestMarket:{},html,
  InvestAI:{symbol:k=>k,discover:(c,x)=>{study=x}},
  api:(op,d,zone)=>{calls.push({op,d,zone});return new Promise(r=>{resolve=r})},toast:()=>{}}
vm.runInNewContext(readFileSync(__dirname+'/invest_brief.js','utf8'),env)
const v={page:'简报',live:true,db:{daily:{}}}
const c={v,btn:(k,l)=>l,active:()=>true,render:()=>page.bind(c),zone:true,dialog:(t,body)=>{output=body}}
const action=(a,k)=>page.action(c,'brief'+a,k)
const a={id:'first',kind:'财务变化',code:'688991.SH',market:'A 股',name:'合成甲',title:'<标题>',rule:'<条件>',
  question:'<问题>',sources:[{title:'<来源>',text:'<内容>',version:'abc'}],refs:[{id:'E2'}]}
const hk={...a,id:'other',name:'合成乙',market:'港股'}
const data={asOf:'2026-05-19T18:00',items:[a,hk],count:2}
async function test(){
  page.view(c);page.bind(c);page.bind(c)
  assert.equal(calls.length,1)
  assert.equal(calls[0].zone,true)
  v.db={daily:{}}
  const obsolete=resolve
  page.bind(c)
  resolve(data);await new Promise(setImmediate)
  obsolete({...data,items:[]});await new Promise(setImmediate)
  assert.match(page.view(c),/合成甲[\s\S]*合成乙/)
  action('Filter','港股')
  assert.doesNotMatch(page.view(c),/合成甲|<问题>/)
  action('Basis','other')
  assert.match(output,/&lt;内容>/)
  assert.doesNotMatch(output,/<标题>|<条件>/)
  action('Study','other')
  assert.equal(study,hk)
  assert.deepEqual(calls.map(x=>x.op),['investDiscover','investDiscover'])
  action('Follow')
  assert.doesNotMatch(page.view(c),/合成乙/)
  action('Change','follow/other')
  resolve({id:hk.id,practice:true,code:hk.code,revision:1,status:'未读',followed:true})
  await new Promise(setImmediate)
  assert.match(page.view(c),/合成乙/)
  action('Change','done/other')
  resolve({id:hk.id,practice:true,code:hk.code,revision:2,status:'已处理',followed:true})
  await new Promise(setImmediate)
  assert.doesNotMatch(page.view(c),/合成乙/)
  action('Status','已处理')
  assert.match(page.view(c),/合成乙/)
  action('Filter','A 股')
  assert.doesNotMatch(page.view(c),/合成乙|合成甲/)
  action('Clear')
  assert.match(page.view(c),/合成甲[\s\S]*合成乙/)
  assert.equal(calls.filter(x=>x.op==='investDiscoveryFeedback').length,2)
  action('Archive');assert.equal(v.brief.archive,true)
  action('Discover');assert.equal(v.brief.archive,false)
  console.log('OK: current discovery only, safe text, market, follow, status and archive navigation')
}
test().catch(e=>{console.error(e);process.exitCode=1})
