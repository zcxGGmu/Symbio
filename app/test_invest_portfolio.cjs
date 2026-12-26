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
  const {execFileSync}=require('node:child_process')
  const data=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_thesis_review import ReviewCase,mock_text,model
import json
case=ReviewCase()
case.setUp()
try:
    case.thesis(logic='私人判断 <img>')
    case.reports()
    with mock_text(model()):
        _,args=case.preview()
        plan=case.call('DailyGenerate',**args)
    saved=case.decide(plan)
    print(json.dumps(dict(account=case.position,focus=plan,ideas=case.call('Ideas'),idea=saved['id'])))
finally:
    case.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
  const realApi=global.api,query=ctx.q
  const fields={bkChoice:{value:'维持'},bkNext:{value:'2026-06-23'},bkNewLogic:{value:''},
    bkReword:{style:{}},bkWhy:{value:'本人核实'}}
  ctx.q=k=>fields[k.slice(1)]||query(k)
  global.api=async(op,args,zone)=>{
    assert.equal(zone,true)
    if(op==='investLedgerOpen')return {...response,accounts:[data.account]}
    if(op==='investLedgerFocus')return data.focus
    if(op==='investFilingImage'){
      assert.equal(args.page,2)
      assert.equal(args.expectedDigest,data.focus.checks[0].facts[0].refs[1].digest)
      return {image:'data:image/jpeg;base64,AA=='}
    }
    if(op==='investLedgerReviewDecision'){
      assert.equal(args.confirm,true)
      assert.equal(args.snapshot,data.focus.snapshot)
      assert.equal(args.check,data.focus.checks[0].id)
      assert.equal(args.reason,'本人核实')
      assert.equal(args.facts,undefined)
      return {...data.ideas,idea:data.idea,rev:'new'}
    }
    return realApi(op,args,zone)
  }
  await act('bkEnter');await act('bkStart');await act('bkOpen')
  await act('bkOpenChecks')
  assert.match(markup,/同比增幅 ≥ 10% 支持/)
  assert.match(markup,/反向证据/)
  assert.match(markup,/一次性交付/)
  assert.match(markup,/私人判断 &lt;img>/)
  assert.doesNotMatch(markup,/<img>/)
  await act('bkCheckFilter','削弱')
  assert.doesNotMatch(markup,/一次性交付/)
  await act('bkCheckFilter','支持')
  const check=data.focus.checks[0].id
  await act('bkVerifyPage','now/'+check+'/0/1')
  assert.match(modal.body,/原件页/)
  ctx.pop.close()
  await act('bkCheckDecide',check)
  assert.match(modal.body,/本人确认并保存新版本/)
  await act('bkCheckSave',check)
  assert.match(markup,/本人复核记录/)
  assert.match(markup,/本人仍需核对回款结构/)
  assert.match(markup,/一次性交付/)
  await act('bkVersion','1')
  assert.doesNotMatch(markup,/本人复核记录|一次性交付/)
  await act('bkOpenChecks');await act('bkCover')
  assert.doesNotMatch(markup,/私人判断|一次性交付|增速低于|600123/)
  assert.doesNotMatch(JSON.stringify(ctx.v),/私人判断|一次性交付|增速低于|600123/)
  await act('bkLock')
  assert.deepEqual(P.memo(ctx),{})
  const linked=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_impact import Personal,fixture,OTHER,CODE,answer,mock_text,json
t=Personal()
t.setUp()
try:
    x=t.seed()
    for code in (CODE,OTHER):
        fixture.call('investWireLink',code=code,link=True,**x)
    t.prefs(sources=['news'])
    with mock_text(answer()):
        _,args=t.preview()
        t.call('DailyGenerate',**args)
    print(json.dumps(dict(account=t.position,plan=t.prefs())))
finally:t.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
  const news=linked.plan.items.find(x=>x.wire&&x.held)
  global.api=async(op,args,zone)=>{
    if(op==='investLedgerOpen')return {...response,accounts:[linked.account]}
    if(op==='investLedgerFocus')return linked.plan
    if(op==='investFilingImage'){
      assert.equal(args.page,1)
      assert.equal(args.expectedDigest,news.path.proofs[0].refs[0].digest)
      return {image:'data:image/jpeg;base64,AA=='}
    }
    return realApi(op,args,zone)
  }
  await act('bkEnter');await act('bkStart');await act('bkOpen');await act('bkPriority',news.id)
  assert.match(markup,/试运行阶段的瓶颈/)
  assert.match(markup,/缺本股依据/)
  assert.match(markup,/削弱/)
  assert.match(markup,/私人判断新产线/)
  await act('bkImpactPage','-1/'+news.id+'/0/0')
  assert.match(modal.body,/原件页/)
  ctx.pop.close()
  await act('bkImpactPeer',news.path.others[0].card)
  assert.match(markup,/尚无匹配的本股原页证据/)
  assert.doesNotMatch(markup,/私人判断新产线|已有终止或延期原话/)
  ctx.v.live=true;ctx.v.pool=[{code:news.code}]
  ctx.focus=code=>({v:ctx.v,s:{code},go:page=>{ctx.v.page=page}})
  await act('bkEventTime',news.id)
  assert.equal(ctx.v.page,'资讯')
  assert.equal(P.privateView(ctx.v),false)
  assert.equal(calls.at(-1),'investLedgerLock')
  assert.deepEqual(ctx.v.work.event,{uid:news.evidence[0].uid,windowVersion:news.path.version})
  assert.doesNotMatch(JSON.stringify(ctx.v),/私人判断|试运行阶段|opaque|合成账本/)
  const periodic=JSON.parse(execFileSync('python3',['-B','-c',`
from test_invest_retrospective import CalendarReports,quote,reply,mock_text,json
t=CalendarReports()
t.setUp()
try:
    t.thesis(logic='个人复盘 <img>',due='2026-05-17')
    t.reports(sales=990)
    quote(10,'2026-05-15')
    quote(12)
    t.decide(t.call('Focus'))
    before=t.call('Retro')
    with mock_text(reply()):
        offer,args=t.offer()
        after=t.update('Generate',**args)
    saved=t.call('RetroHistory',id=after['saved'])
    change=t.update('Feedback',tag='优先复查',target='late',confirm=True,note='下次线下核对',snapshot=args['snapshot'])
    print(json.dumps(dict(account=t.position,before=before,after=after,offer=offer,saved=saved,change=change,monthly=t.call('Retro',unit='month'))))
finally:t.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
  const r=periodic.before.report,row=r.groups.find(g=>g.kind==='hold').rows[0]
  let feedback=false
  fields.bkRetroMemo={value:'下次线下核对'}
  global.api=async(op,args,zone)=>{
    assert.equal(zone,true)
    assert.equal(args.scene,'invest')
    if(op==='investLedgerOpen')return {...response,accounts:[periodic.account]}
    if(op==='investLedgerRetro')return args.unit==='month'?periodic.monthly:periodic.before
    if(op==='investLedgerRetroPreview'){
      assert.equal(args.snapshot,r.snapshot)
      return periodic.offer
    }
    if(op==='investLedgerRetroGenerate'){
      assert.equal(args.ticket,periodic.offer.ticket)
      assert.equal(args.snapshot,r.snapshot)
      return periodic.after
    }
    if(op==='investLedgerRetroHistory'){
      assert.equal(args.id,periodic.saved.id)
      return periodic.saved
    }
    if(op==='investFilingImage'){
      assert.equal(args.expectedDigest,r.facts[row.fact].refs[1].digest)
      assert.equal(args.page,2)
      return {image:'data:image/jpeg;base64,AA=='}
    }
    if(op==='investLedgerRetroFeedback'){
      assert.equal(args.rev,periodic.after.rev)
      assert.equal(args.tag,'优先复查')
      assert.equal(args.note,'下次线下核对')
      assert.equal(args.confirm,true)
      assert.equal(args.target,'late')
      feedback=true
      return periodic.change
    }
    return realApi(op,args,zone)
  }
  await act('bkEnter');await act('bkStart');await act('bkOpen')
  const publicBefore=JSON.stringify(ctx.v)
  await act('bkRetro','week')
  assert.match(markup,/个人复盘 &lt;img>/)
  assert.doesNotMatch(markup,/<img>/)
  assert.match(markup,/复查逾期/)
  await act('bkRetroCase',row.id)
  assert.match(markup,/营业收入 990 1000/)
  assert.match(markup,/本人仍需核对回款结构/)
  await act('bkRetroPage',row.fact+'/1')
  assert.match(modal.body,/原件页/)
  ctx.pop.close();ctx.pop.replaceChildren()
  await act('bkRetroTab','持仓与盈亏')
  assert.match(markup,/合成行情/)
  assert.match(markup,/\+200\.00/)
  await act('bkRetroTab','决策轨迹')
  assert.match(markup,/原始持仓流水/)
  await act('bkRetroPreview')
  assert.doesNotMatch(modal.body,/个人复盘|600123|合成账本|营业收入 990|回款结构/)
  assert.match(modal.body,/G1.E1/)
  await act('bkRetroSend')
  assert.match(markup,/复查日是否定得太早/)
  await act('bkRetroRead',periodic.saved.id)
  assert.match(markup,/只读留档/)
  assert.doesNotMatch(markup,/暂停提醒|预览匿名研读|改进清单|优先复查/)
  await act('bkRetroLive')
  await act('bkRetroNote','late/优先复查')
  assert.equal(feedback,false)
  await act('bkRetroConfirm','late/优先复查')
  assert.equal(feedback,true)
  await act('bkRetroTab','改进清单')
  assert.match(markup,/下次线下核对/)
  await act('bkRetro','month')
  assert.match(markup,/2026-05-01 — 2026-05-19/)
  assert.deepEqual(P.memo(ctx),{})
  await act('bkCover')
  assert.doesNotMatch(markup,/个人复盘|回款结构|600123|核对原始|下次线下核对/)
  assert.equal(JSON.stringify(ctx.v),publicBefore)
  await act('bkLock')
  console.log('OK: private ledger, decision evidence, periodic reports, AI previews, feedback, masking and lock')
})().catch(e=>{console.error(e);process.exit(1)})
