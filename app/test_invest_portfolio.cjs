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
  if(op==='investLedgerValue'&&data.view==='risk')return {nav:'47832.51',day:t.day,top:.1,stale:[],
    relations:{links:[{ends:[{name:'甲',code:'600123.SH'},{name:'乙',code:'乙'}],kind:'合作',weight:.72}]},
    rows:[{code:'600123.SH',market:'A 股',name:'合成',local:'47832.51',base:'47832.51',weight:.1,
      sources:[{account:'account',value:'47832.51'}],ideas:[]},{code:'乙',weight:.62,sources:[],ideas:[]}],risk:{reason:'资料不足'}}
  if(op==='investLedgerIdeas')return {history:data.history,chains:{x:(data.history?[1]:[1,2]).map(version=>({id:'x',version,logic:'原判断'+version,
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
  await act('bkRisk')
  assert.match(markup,/风险透视/)
  assert.doesNotMatch(markup,/47,?832|private alias/)
  await act('bkPrMask')
  assert.match(markup,/47,832/)
  await act('bkPrMask')
  assert.doesNotMatch(markup,/47,?832/)
  await act('bkPrTab','stress')
  for(const [shock,expected] of [['-10','-7.20%'],['-20','-14.40%'],['0','0.00%']]){
    await act('bkPrShock',shock)
    assert.ok(markup.includes(expected))
    assert.doesNotMatch(markup,/47,?832/)
  }
  await act('bkBack')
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
  const originalQ=ctx.q
  ctx.q=k=>k==='#bkHistorySubject'?{value:'私人检索关键字'}:k==='#bkHistoryUntil'?{value:'2026-05-19T18:30'}:originalQ(k)
  await act('bkHistoryFind')
  assert.match(markup,/历史检索 · 只读[\s\S]*私人检索关键字[\s\S]*原文片段1/)
  assert.doesNotMatch(markup,/原文片段2|记录新决定/)
  assert.doesNotMatch(JSON.stringify(ctx.v),/私人检索关键字/)
  await act('bkHistoryClear')
  assert.match(markup,/原文片段2/)
  assert.doesNotMatch(markup,/私人检索关键字/)
  ctx.q=originalQ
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
  late=null
  const first=calls.length
  password.value='temporary'
  let checkpoints=0
  ctx.checkpoint=()=>checkpoints++
  P.guide(ctx,10)
  assert.equal(checkpoints,1)
  assert.match(markup,/打开本机账本/)
  assert.equal(calls.length,first)
  await act('bkStart');await act('bkOpen')
  assert.equal(password.value,'')
  assert.match(markup,/风险透视/)
  assert.deepEqual(calls.slice(first),['investLedgerStatus','investLedgerOpen','investLedgerValue'])
  P.guide(ctx,11)
  await new Promise(resolve=>setImmediate(resolve))
  assert.match(markup,/原判断/)
  P.guide(ctx,10)
  await new Promise(resolve=>setImmediate(resolve))
  assert.doesNotMatch(markup,/原判断/)
  delete ctx.v.guide
  await act('bkLock')
  P.leave(ctx.v)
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
  assert.match(modal.body,/暂缓判断[\s\S]*本人确认并保存新版本/)
  await act('bkChoose','暂缓')
  assert.equal(fields.bkChoice.value,'暂缓')
  await act('bkChoose','维持')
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
  P.leave(ctx.v)
  ctx.s={code:data.focus.checks[0].code}
  ctx.v.page='研究'
  const count=calls.length
  await act('bkFromCounter')
  assert.equal(ctx.v.page,'组合')
  assert.equal(calls.length,count)
  assert.match(markup,/解锁并复核/)
  assert.doesNotMatch(markup,/私人判断|一次性交付/)
  await act('bkStart');await act('bkOpen')
  assert.match(markup,/投资逻辑复核/)
  assert.match(markup,/仅显示本股/)
  assert.doesNotMatch(markup,/个人简报共享额度|bkDailyPreview/)
  assert.match(markup,/私人判断/)
  assert.deepEqual(P.memo(ctx),{})
  await act('bkLock')
  P.leave(ctx.v)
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
    rule=t.customize('principle',note='私人原则 <img>')
    off=t.customize('personalize',enabled=False)
    print(json.dumps(dict(account=t.position,before=before,after=after,offer=offer,saved=saved,change=change,rule=rule,off=off,monthly=t.call('Retro',unit='month'))))
finally:t.doCleanups()
`],{cwd:__dirname,encoding:'utf8'}))
  const r=periodic.before.report,row=r.groups.find(g=>g.kind==='hold').rows[0]
  let feedback=false,sealed
  fields.bkRetroMemo={value:'下次线下核对'}
  global.api=async(op,args,zone)=>{
    assert.equal(zone,true)
    assert.equal(args.scene,'invest')
    if(op==='investLedgerOpen')return {...response,accounts:[periodic.account]}
    if(op==='investLedgerLock'&&args.opinionDraft)sealed=args.opinionDraft
    if(op==='investLedgerRetro')return args.unit==='month'?periodic.monthly:{...periodic.before,opinionDraft:sealed?.text}
    if(op==='investLedgerRetroPreview'){
      assert.equal(args.snapshot,r.snapshot)
      assert.deepEqual(args.selected,['late'])
      return periodic.offer
    }
    if(op==='investLedgerRetroGenerate'){
      assert.equal(args.ticket,periodic.offer.ticket)
      assert.equal(args.snapshot,r.snapshot)
      assert.deepEqual(args.selected,['late'])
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
      if(args.mode==='principle'){
        assert.equal(args.rev,periodic.change.rev)
        assert.equal(args.note,'私人原则 <img>')
        assert.equal(args.confirm,true)
        return periodic.rule
      }
      if(args.mode==='personalize'){
        assert.equal(args.rev,periodic.rule.rev)
        assert.equal(args.enabled,false)
        assert.equal(args.confirm,true)
        return periodic.off
      }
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
  assert.match(markup,/本周回顾/)
  assert.doesNotMatch(markup,/\+200\.00/)
  await act('bkRetroOpinion')
  assert.match(modal.body,/本人确认并保存/)
  fields.bkOpinion={value:'未提交 <img>'}
  P.leave(ctx.v)
  assert.deepEqual(sealed,{unit:'week',start:r.period.start,text:fields.bkOpinion.value})
  assert.equal(modal,null)
  assert.equal(JSON.stringify(ctx.v),publicBefore)
  delete fields.bkOpinion
  await act('bkEnter');await act('bkStart');await act('bkOpen');await act('bkRetro','week')
  assert.match(markup,/继续编辑未保存的草稿/)
  assert.doesNotMatch(markup,/未提交/)
  await act('bkRetroOpinion')
  assert.match(modal.body,/未提交 &lt;img>/)
  ctx.pop.close();ctx.pop.replaceChildren()
  await act('bkRetroTab','复盘线索')
  assert.match(markup,/个人复盘 &lt;img>/)
  assert.doesNotMatch(markup,/<img>/)
  assert.match(markup,/复查逾期/)
  await act('bkRetroTab','判断质量')
  assert.match(markup,/逾期与修订可重叠/)
  assert.match(markup,/营业收入 990 1000/)
  assert.doesNotMatch(markup,/\+200\.00/)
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
  await act('bkRetroScope')
  assert.match(modal.body,/bkPicklate/)
  fields.bkPicklate={checked:true}
  await act('bkRetroChosen')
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
  await act('bkRetroRule','')
  assert.match(modal.body,/不写入全局记忆/)
  fields.bkPrinciple={value:'私人原则 <img>'}
  await act('bkRetroKeep','')
  assert.match(markup,/私人原则 &lt;img>/)
  assert.doesNotMatch(markup,/<img>/)
  await act('bkRetroSwitch','off')
  assert.match(modal.body,/原始记录/)
  await act('bkRetroToggle','off')
  assert.match(markup,/个性化已关闭/)
  assert.doesNotMatch(markup,/私人原则|下次线下核对|新增原则/)
  await act('bkRetroTab','复盘线索')
  assert.doesNotMatch(markup,/优先复查|撤销反馈|误报|暂停提醒/)
  assert.equal(JSON.stringify(ctx.v),publicBefore)
  await act('bkRetro','month')
  assert.match(markup,/2026-05-01 — 2026-05-19/)
  assert.deepEqual(P.memo(ctx),{})
  await act('bkCover')
  assert.doesNotMatch(markup,/个人复盘|回款结构|600123|核对原始|下次线下核对/)
  assert.equal(JSON.stringify(ctx.v),publicBefore)
  await act('bkLock')
  // Report-bound drafts must not put form contents in navigation or trigger a model call.
  const oldApi=global.api,priorQ=ctx.q
  const src={id:'report',kind:'report',code:'600123.SH',rev:2,title:'原始问题',name:'样本',
    evidence:[{id:'S1',title:'补充说明',date:'2026-05-19',text:'仅部分客户'}]}
  const ref={id:src.id,kind:'report',code:src.code,number:2,refs:['S1']}
  const proposal={logic:'待验证的候选',refs:['S1']}
  const controls={Agree:{checked:false},Due:{value:'2026-06-30'},Theme:{value:'其他'},Decision:{value:'待核实'},
    Role0:{value:'支持'},logic:{value:'我的私人观点'},holds:{value:'成立条件'},reason:{value:'本人决定'}}
  let commits=0
  const alert={textContent:''}
  ctx.q=k=>k==='.bookForm [role=alert]'?alert:controls[k.slice(3)]||priorQ(k)
  const lib={topics:['其他'],decisions:['待核实'],chains:{},tasks:[]}
  global.api=async(op,args,z)=>{
    if(op==='investLedgerIdeas')return lib
    if(op==='investLedgerIdeaDraft'){
      assert.deepEqual(args.ref,ref)
      assert.ok(!args.logic)
      return {...lib,source:src,stamp:'pinned'}
    }
    if(op==='investLedgerIdeaSave'){
      assert.equal(args.confirm,true)
      assert.equal(args.stamp,'pinned')
      assert.equal(args.values.roles.S1,'支持')
      commits++
      return {idea:'mine',rev:'r2',chains:{mine:[{...args.values,id:'mine',version:1,source:src,at:'2026-05-19'}]}}
    }
    return oldApi(op,args,z)
  }
  P.leave(ctx.v)
  ctx.s={code:src.code}
  ctx.v.page='AI 投研'
  ctx.v.aiAnswer={volume:{data:{report:{id:'report'}}}}
  P.fromReport(ctx,ref,proposal)
  assert.match(markup,/解锁并核对报告 v2/)
  assert.doesNotMatch(markup,/待验证的候选/)
  await act('bkStart');await act('bkOpen')
  assert.match(modal.body,/待验证的候选[\s\S]*净现比低于 80%/)
  await act('bkCommitReport')
  assert.match(alert.textContent,/勾选确认/)
  assert.equal(commits,0)
  controls.Agree.checked=true
  await act('bkCommitReport')
  assert.equal(commits,1)
  assert.match(markup,/我的私人观点[\s\S]*报告 v2/)
  assert.doesNotMatch(JSON.stringify(ctx.v),/我的私人观点|待验证的候选/)
  await act('bkLock')
  assert.doesNotMatch(markup,/我的私人观点/)
  P.leave(ctx.v)
  ctx.v.page='AI 投研'
  const agenda={code:src.code,name:'样本',day:'2026-05-19',snapshot:'calendar',rev:'r1',
    items:[{id:'todo',kind:'跟进',due:'2026-06-30',original:'2026-06-30',title:'私人待办',origin:'研究报告 v2'}]}
  global.api=async(op,args,z)=>{
    if(op==='investLedgerCalendar')return agenda
    if(op==='investLedgerCalendarEdit'){
      assert.equal(args.snapshot,'calendar')
      assert.equal(args.mode,'finish')
      return {...agenda,selected:'todo',items:[{...agenda.items[0],done:true}]}
    }
    return oldApi(op,args,z)
  }
  await act('bkAgenda');await act('bkStart');await act('bkOpen')
  assert.match(markup,/私人待办/)
  await act('bkDayPick','2026-06-29')
  assert.doesNotMatch(markup,/私人待办/)
  await act('bkDayPick','2026-06-30')
  await act('bkPlanDone','todo')
  assert.match(markup,/恢复待办/)
  assert.doesNotMatch(JSON.stringify(ctx.v),/私人待办/)
  await act('bkLock')
  assert.doesNotMatch(markup,/私人待办/)
  P.leave(ctx.v)
  ctx.v.page='AI 投研'
  let seen=false
  const selection={root:'n',id:'topic',rev:8,ref:'ref',stamp:'signature'}
  global.api=async(op,args,z)=>{
    if(op!=='investLedgerIndustry')return oldApi(op,args,z)
    seen=true
    assert.equal(args.token,'opaque')
    assert.equal(args.rev,'r1')
    assert.deepEqual(args.selection,selection)
    return {at:'2026-05-18',topic:'行业',origin:'起点',title:'延期',
      rows:[{name:'合成私人匹配',code:src.code,pending:true,route:[{kind:'试制',name:'其他',state:'待核'}]}]}
  }
  await act('bkIndustryRisk',JSON.stringify(selection))
  assert.equal(seen,false)
  assert.match(markup,/解锁并核对行业事件关联/)
  await act('bkStart');await act('bkOpen')
  assert.ok(seen)
  assert.match(markup,/合成私人匹配[\s\S]*待核 · 单列/)
  assert.doesNotMatch(JSON.stringify(ctx.v),/合成私人匹配|opaque/)
  await act('bkLock')
  assert.doesNotMatch(markup,/合成私人匹配/)
  global.api=oldApi;ctx.q=priorQ
  console.log('OK: private ledger, decision evidence, periodic reports, AI previews, feedback, masking and lock')
})().catch(e=>{console.error(e);process.exit(1)})
