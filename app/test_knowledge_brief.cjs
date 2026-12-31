'use strict'
// Drive an old feed issue with live local follow-ups, including late responses and stale approvals.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const nodes={pop:{open:false,close(){this.open=false}},content:{}},$=id=>nodes[id]??={}
const html=s=>String(s).replaceAll('<','&lt;').replaceAll('"','&quot;')
let dialog,task,candidates=0
const context=vm.createContext({$,html,KnowledgeEditor:{hasDraft:()=>false},options:()=>'',Review:{stamp:()=> '2027-01-01'},
  modal(text){dialog=text;nodes.pop.open=true;nodes.content.firstElementChild={}},
  toast(){},sync:async()=>{},getTask:()=>task,ptr:t=>({id:t.id,rev:t.rev}),
  memoryForm(m,mode,opts){assert.equal(mode,'task');assert.equal(m.sources[0].id,'tested');assert.ok(opts.stay);candidates++}
})
const load=name=>fs.readFileSync(require.resolve('./knowledge_'+name+'.js'),'utf8')
const brief=vm.runInContext(load('followup')+'\n'+load('brief')+'\nKnowledgeBrief',context)
const x={rows:[],status:{config:{focus:{topics:{},limit:4}}},request:0}
const calls=[],reads=[]
let queue={today:'2027-01-01',items:[],hidden:[]},failure=false,reviews=0
const ui=brief.connect(x,{
  call:async(_,op,args)=>{
    calls.push(op)
    if(op==='FollowupList'){
      if(failure)throw Error('设置损坏')
      return queue
    }
    if(op==='FollowupSet'){
      assert.equal(args.confirm,true)
      assert.equal(args.key,'both')
      const restore=args.choice==='restore'
      if(!restore)assert.equal(args.choice,'week')
      queue=restore?{...queue,items:[both,...queue.items],hidden:[]}:
        {...queue,items:queue.items.slice(1),hidden:[{...both,choice:'week',until:'2027-01-08'}]}
      return queue
    }
    assert.equal(op,'Brief')
    return {day:'2026-12-28',days:[],items:[],results:[],leads:[]}
  },
  button:(a,label,_,key)=>'<button data-kn="'+a+'" data-value="'+key+'">'+html(label)+'</button>',
  read:(_,id)=>{reads.push(id);x.doc={id,version:1,pending:2}},
  compare:()=>reviews++,live:()=>true,reset(){x.doc=null},render(){},list:async()=>{}
})
const page=()=>$('knPage').innerHTML
const box=()=>$('kbReminders').innerHTML
const both={key:'both',id:'original',kind:'pending',title:'<文章">',pending:2,version:1,due:queue.today,
  label:'数字有变化',impact:{notes:1,tasks:2,memories:0,reports:0}}
const tested={kind:'task',key:'task',title:'验收',id:'tested',rev:3,question:'如何验证？',source:'doc',sourceTitle:'手册',version:1,impact:{}}
;(async()=>{
  await ui.home()
  assert.doesNotMatch(page(),/今天要复查/)
  queue={...queue,items:[both,tested,{kind:'due',title:'逾期',key:'due',due:'2026-12-31',folder:'工具',version:1},
    {kind:'topic',title:'研究专题',question:'复核',key:'topic',due:queue.today}]}
  await ui.home()
  assert.match(page(),/往期收集/)
  assert.match(page(),/今天要复查 · 4 项/)
  assert.match(page(),/数字有变化 · 关联 1 篇笔记、2 个任务 · 今天复查/)
  assert.doesNotMatch(page(),/<文章|研究专题/)
  assert.match(page(),/&lt;文章&quot;/)
  await ui.action('kbFollowMore')
  assert.match(box(),/研究专题/)
  await ui.action('kbFollowLater','both')
  assert.match(dialog,/明天提醒/)
  await ui.action('kbFollowweek','both')
  assert.doesNotMatch(box(),/数字有变化/)
  assert.match(box(),/回访记录 · 1/)
  await ui.action('kbFollowHistory')
  assert.match(dialog,/2027-01-08/)
  await ui.action('kbFollowrestore','both')
  await ui.action('kbFollowOpen','both')
  assert.deepEqual(reads,['original'])
  assert.equal(reviews,1)
  await ui.home()
  task={...tested,scene:'review',at:queue.today,state:'已验收',sourceQuestion:tested.question,
    basis:{id:'doc',quote:'<原句>',version:1},text:'<实测>',proof:'记录'}
  await ui.action('kbFollowOpen','task')
  assert.match(dialog,/当时的研究问题/)
  assert.match(dialog,/&lt;实测>/)
  assert.equal(candidates,0)
  await ui.action('kbFollowMemory','task')
  assert.equal(candidates,1)
  queue={...queue,items:[]}
  await assert.rejects(ui.action('kbFollowMemory','task'),/变化/)
  assert.equal(candidates,1)
  assert.doesNotMatch(box(),/今天要复查/)
  failure=true
  await ui.home()
  assert.match(page(),/设置损坏/)
  assert.match(page(),/往期收集/)
  assert.ok(calls.every(op=>['Brief','FollowupList','FollowupSet'].includes(op)))
  console.log('OK: local review queue, paging, defer, restore, navigation, task follow-up and stale evidence')
})().catch(e=>{console.error(e);process.exitCode=1})
