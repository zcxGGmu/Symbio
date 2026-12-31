'use strict'
// The review queue is driven by this zone's current shelf, not the feed date.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const nodes={},$=id=>nodes[id]??={}
const html=s=>String(s).replaceAll('<','&lt;').replaceAll('"','&quot;')
const context=vm.createContext({$,html,options:()=>'',Review:{stamp:()=> '2027-01-01'}})
const brief=vm.runInContext(fs.readFileSync(require.resolve('./knowledge_brief.js'),'utf8')+'\nKnowledgeBrief',context)
const topic={topics:{},limit:4}
const x={rows:[],status:{config:{focus:topic}},request:0}
const calls=[],reads=[]
const ui=brief.connect(x,{
  call:async(_,op)=>{
    calls.push(op)
    assert.equal(op,'Brief')
    return {day:'2026-12-28',days:[],items:[],results:[],leads:[]}
  },
  button:a=>a,read:(_,id)=>reads.push(id),live:()=>true,reset(){},render(){}
})
const page=()=>$('knPage').innerHTML
;(async()=>{
  await ui.home()
  assert.doesNotMatch(page(),/今天要复查/)
  x.rows=[
    {id:'today',title:'今天',reviewAt:'2027-01-01'},
    {id:'late',title:'逾期',state:'已归档',reviewAt:'2026-12-31'},
    {id:'future',title:'未到期',reviewAt:'2027-01-02'},
    {id:'new',title:'新版',pending:3,reviewAt:'2027-01-05'},
    {id:'both',title:'<文章">',also:['目录二'],pending:2,reviewAt:'2027-01-01'},
    {id:'trash',title:'已删除',pending:1,trashed:true},
    {id:'ignored',title:'已忽略',state:'已忽略',pending:1},
    {id:'gone',title:'已撤回',state:'已撤回',reviewAt:'2026-01-01'}
  ]
  ui.page()
  assert.match(page(),/往期收集/)
  assert.match(page(),/今天要复查 · 4 份/)
  assert.match(page(),/v2 待核 · 今天复查/)
  assert.doesNotMatch(page(),/<文章|未到期|已忽略|已撤回|已删除/)
  const ids=s=>Array.from(s.matchAll(/data-value="([^"]+)"/g),m=>m[1])
  assert.deepEqual(ids(page()),['both','new','late'])
  await ui.action('kbMoreReviews')
  assert.deepEqual(ids($('kbReminders').innerHTML),['both','new','late','today'])
  assert.deepEqual(calls,['Brief'])
  await ui.action('kbRead','both')
  assert.deepEqual(reads,['both'])
  x.rows=[]
  await ui.home()
  assert.doesNotMatch(page(),/今天要复查/)
  console.log('OK: live local shelf reminders, priorities, old issues, safe titles, paging and navigation')
})().catch(e=>{console.error(e);process.exitCode=1})
