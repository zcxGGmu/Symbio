'use strict'
const assert=require('node:assert/strict')
const M=require('./invest_market.js')
const rows=M.parse(M.sample)
assert.equal(rows[0].bars.length,2)
assert.equal(M.currency('600519.SH'),'CNY')
assert.equal(M.currency(rows[0].code),'HKD')
for(const [a,b] of [['.HK','.US'],['10-24','10-23'],['10-24','02-31'],['521,531.5','521,510'],['13050000','-1'],['520','NaN'],['不复权','前复权']]){
  assert.throws(()=>M.parse(M.sample.replace(a,b)),/第 [23] 行/)
}
const week=M.aggregate(rows[0].bars,'周K')
assert.deepEqual(week,[{date:'2025-10-24',open:517,high:531.5,low:515,close:528,volume:26470000}])
assert.equal(M.aggregate(M.parse(M.sample.replace('10-24','10-27'))[0].bars,'周K').length,2)
const demo=M.demo(),bars=demo[0].bars
assert.equal(M.last(bars).close,528)
assert.equal(M.pct(2,0),null)
for(const {bars} of demo){
  bars.forEach((b,i)=>{
    assert.ok(b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close))
    if(i)assert.ok(b.date>bars[i-1].date)
  })
}
const a=M.indicators(bars)
assert.equal(a[18].ma[0],null)
assert.ok(Math.abs(a[59].ma[1]-bars.slice(0,60).reduce((s,b)=>s+b.close,0)/60)<1e-6)
assert.deepEqual(a.slice(0,60),M.indicators(bars.slice(0,60)))
console.log('OK: daily CSV, market identity, aggregation and indicator history')
const R=require('./invest_research.js')
const c={s:demo[0],bars,v:{demo:true,work:{},pool:demo,cut:'2025-08-15'}}
assert.equal(R.financials(c).e.term,'2025 Q1')
c.v.cut='2025-08-18'
const {e,prior}=R.financials(c)
assert.equal(e.term,'2025 Q2')
assert.equal(prior.term,'2024 Q2')
const graph=R.windowData(c,e)
assert.equal(graph.a[graph.index].date,'2025-08-18')
assert.equal(graph.values[graph.index-1],0)
assert.equal(R.windowData(c,{date:'2026-10-24',time:'17:00'}),null)
assert.deepEqual(R.events({...c,v:{work:{},demo:false}}),[])
console.log('OK: publication cutoff, quarterly comparison and first post-event close')
const firstReport={kind:'财报',date:'2026-04-20',time:'23:59',data:[100,20,10],term:'2026-03-31',
  evidence:{visible:'2026-04-21T14:00:00+08:00'}}
const revision={...firstReport,data:[130,20,10],earlier:[firstReport],evidence:{visible:'2026-05-08T15:01:00+08:00'}}
const archiveStock={code:'600519.SH',events:[revision,{...firstReport,evidence:{visible:null}}],bars:[
  {date:'2026-04-20',close:11,acquired:'2026-05-08T15:01:00+08:00',
    earlier:[{date:'2026-04-20',close:10,acquired:'2026-04-22T16:30:00+08:00'}]}]}
const asOf=cut=>R.events({s:archiveStock,v:{work:{},live:true,cut}})
assert.deepEqual(asOf('2026-04-20'),[])
assert.deepEqual(asOf('2026-05-08'),[firstReport])
assert.deepEqual(asOf('2026-05-11'),[revision])
assert.equal(M.historyAt(archiveStock,'2026-04-20')[0].close,10)
assert.equal(M.historyAt(archiveStock,'2026-05-08')[0].close,10)
assert.equal(M.historyAt(archiveStock,'2026-05-11')[0].close,11)
console.log('OK: research and chart replay select the versions known at the historical close')
const Q=require('./invest_quant.js')
const opt=Q.defaults('HKD'),r=Q.run(demo,opt)
const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b)
eq(r.cash+r.holdings.reduce((n,h)=>n+h.amount,0),M.last(r.curve).nav*opt.capital)
eq(r.fees,r.ledger.reduce((s,t)=>s+t.fee,0))
eq([...r.months.values()].reduce((n,m)=>n*(1+m.ret/100),1),M.last(r.curve).nav)
assert.ok(r.ledger.every(t=>t.signal<t.date&&t.fee>0&&t.code.endsWith('.HK')))
assert.deepEqual(Q.run(demo.map(s=>({...s,bars:s.bars.slice(0,100)})),opt).curve,r.curve.slice(0,59))
const flat={...demo[0],bars:bars.slice(0,20).map(b=>({...b,open:10,close:10}))}
const conf={...opt,span:3,step:20,cap:100,cost:100}
const baseline=Q.run([flat],conf)
eq(M.last(baseline.curve).nav,1/1.01)
eq(baseline.drawdown,(1/1.01-1)*100)
eq(baseline.cash,0)
eq(Q.run([flat],{...conf,cap:50,cost:0}).cash,500000)
assert.equal(baseline.ledger.length,1)
assert.throws(()=>Q.run([flat,demo[0]],conf),/日期未对齐/)
assert.throws(()=>Q.run([flat,{...flat,adjust:'不复权'}],conf),/复权/)
assert.throws(()=>Q.run(rows,opt),/至少需要/)
console.log('OK: signal timing, fees, position caps, cash conservation and monthly returns')
const P=require('./invest_portfolio.js')
eq(P.allocation(r).reduce((sum,x)=>sum+x.weight,0),100)
const half=Q.run([flat],{...conf,cap:50,cost:0})
eq(M.last(P.allocation(half)).weight,50)
assert.equal(P.allocation(half)[0].code,flat.code)
console.log('OK: portfolio capital and exposure reconciliation')
const mark=R.flags(c).find(flag=>flag.item===e)
assert.equal(mark.date,'2025-08-18')
assert.equal(mark.item.date,'2025-08-15')
assert.ok(!R.flags({...c,v:{...c.v,cut:'2025-08-15'}}).some(flag=>flag.item===e))
console.log('OK: chart markers align with post-release observations')
const calendar=require('./invest_data.js')
{
  const db={stocks:[{code:'600519.SH',name:'同名'},{code:'00700.HK',name:'同名'},{code:'000001.SZ',name:'其他'}],
    dormant:[{code:'920001.BJ',name:'休眠证券'}],
    watch:{'00700.HK':{pin:true,rank:300,groups:['长期','科技'],alias:'txkg'},
      '600519.SH':{pin:false,rank:2,groups:['长期']},'000001.SZ':{pin:false,rank:1,groups:[]}}}
  assert.deepEqual(calendar.localMatches(db,'同名').map(x=>x.code),['00700.HK','600519.SH'])
  assert.equal(calendar.localMatches(db,'TXKG')[0].code,'00700.HK')
  assert.equal(calendar.localMatches(db,'休眠')[0].code,'920001.BJ')
  assert.equal(calendar.localMatches(db,'')[1].code,'000001.SZ')
  assert.deepEqual(calendar.groups(db),['长期','科技'])
  assert.deepEqual(calendar.groupNames('长期, 科技、长期，'),['长期','科技'])
  console.log('OK: exchange-aware local search, alias, group, pin, rank and dormant entries')
}
assert.equal(calendar.tradingDay(Date.parse('2026-05-18T09:14:59Z')),'')
assert.equal(calendar.tradingDay(Date.parse('2026-05-18T09:15:00Z')),'2026-05-18')
assert.equal(calendar.tradingDay(Date.parse('2026-05-16T10:30:00Z')),'')
console.log('OK: opt-in market refresh follows the UTC+8 weekday cutoff')

const stale={code:'00700.HK',provider:'腾讯证券',fetched:'2026-05-15T18:00:00+08:00',
  bars:[{date:'2026-05-12',provider:'旧来源'},{date:'2026-05-15',provider:'腾讯证券'}]}
const failure={code:stale.code,at:'2026-05-18T18:20:00+08:00',count:0,warning:'接口异常'}
const fallback={...failure,at:'2026-05-18T18:21:00+08:00',count:45,warning:'主来源异常'}
const other={...failure,code:'600519.SH',count:45,warning:''}
const db={runs:[other,failure],now:failure.at}
const failed=calendar.freshness(db,stale)
assert.equal(failed.day,'2026-05-15')
assert.equal(failed.state,'更新失败，沿用缓存')
assert.equal(failed.reason,'接口异常')
assert.equal(failed.success,'2026-05-15 18:00')
assert.equal(failed.attempt,'2026-05-18 18:20')
assert.equal(calendar.freshness(db,{...stale,code:other.code}).state,'已入库')
const restored=calendar.freshness({...db,runs:[fallback,failure]},
  {...stale,fetched:fallback.at,bars:[{date:'2026-05-18',provider:'备用来源'}]})
assert.equal(restored.provider,'备用来源')
assert.equal(restored.state,'备用源成功')
assert.equal(restored.reason,'主来源异常')
const unknown=calendar.freshness({...db,runs:[other],now:'2026-05-21T11:00:00+08:00'},stale)
assert.equal(unknown.attempt,'未知')
assert.equal(unknown.success,failed.success)
assert.match(unknown.state,/相隔 6 天/)
assert.equal(calendar.freshness(db,{...stale,bars:[]}).state,'暂无行情')
const past=calendar.freshness(db,stale,'2026-05-12')
assert.equal(past.provider,'旧来源')
assert.equal(past.day,'2026-05-12')
assert.ok(!JSON.stringify(past).includes('18:'))
assert.equal(calendar.freshness(db,stale,'2026-05-01').day,'')
console.log('OK: per-symbol freshness, missing logs, fallback, empty and replay states')

{
  // Exercise the same registered historical citation action as the Shadow DOM button.
  const pages=new Map(),vm=require('node:vm'),fs=require('node:fs')
  vm.runInNewContext(fs.readFileSync(require.resolve('./invest_ai.js'),'utf8'),
    {InvestMarket:M,Invest:{register:(name,mod)=>pages.set(name,mod)},html:String})
  const item={id:'E1',title:'累计同比',text:'变动 +30.00%',date:'2026-05-19',source:'原始数据',
    version:'0123456789abcdef',calculation:{formula:'本期与同期',values:['130 亿元','100 亿元']}}
  const s={code:'600519.SH',research:{items:[{...item,text:'最新值'}],history:[{id:'old',items:[item]}]}}
  let content
  const ctx={s,v:{live:true,work:{}},dialog:(_,body)=>content=body,btn:()=>''}
  pages.get('AI 投研').action(ctx,'aiRef','E1')
  assert.match(content,/0123456789ab/)
  assert.match(content,/本期与同期.*130 亿元.*100 亿元/)
  assert.doesNotMatch(content,/最新值/)
  console.log('OK: the historical research citation opens its frozen formula and both inputs')
}

async function checkRefresh(){
  global.html=String
  global.InvestMarket=M
  global.toast=()=>{}
  const stock={...stale,name:'测试',events:[],kind:'stock'}
  const snapshot={...db,stocks:[stock],indices:[],benchmarks:[stock.code],inactive:[]}
  const v={db:snapshot,page:'盯盘',code:stock.code,live:true,work:{},offset:17}
  let body,rendered=0,active=true
  const ctx={s:stock,v,zone:true,active:()=>active,dialog:(_,text)=>body=text,render:()=>rendered++,
    btn:(op,text)=>op+text,q:key=>key.startsWith('#')&&key!=='#dbstatus'?{}:null}
  calendar.panel(ctx)
  assert.match(body,/dataRetry重试/)
  assert.match(body,/接口异常/)
  assert.match(calendar.stamp(ctx),/更新失败/)
  assert.match(calendar.footer(ctx),/更新失败/)
  v.cut='2026-05-12'
  calendar.panel(ctx)
  assert.doesNotMatch(body+calendar.stamp(ctx)+calendar.footer(ctx),/05-15|接口异常|18:20|腾讯证券/)
  v.cut=''
  let calls=[]
  global.api=async(op,args,zone)=>{
    calls.push([op,args,zone])
    return op==='investSync'?{ok:true}:{...snapshot,runs:[fallback]}
  }
  await calendar.sync(ctx,'dataRetry',stock.code)
  assert.deepEqual(calls[0],['investSync',{code:stock.code,full:true},true])
  assert.equal(calls.length,2)
  assert.equal(v.offset,17)
  assert.match(calendar.stamp(ctx),/备用源成功/)
  const installed=v.db
  for(const change of [()=>v.code=other.code,()=>v.cut='2026-05-12',()=>active=false]){
    v.code=stock.code;v.cut=''
    const running=calendar.sync(ctx,'dataRetry',stock.code)
    change()
    await running
    assert.equal(v.db,installed)
    assert.equal(v.progress,'')
    assert.equal(rendered,1)
  }
  console.log('OK: panel, quote, footer, retry and stale responses across replay, stock and zone switches')
  const search={value:'旧查询'},box={isConnected:true},note={}
  active=true;v.cut=''
  ctx.q=k=>({'#marketQuery':search,'.directory .results':box,'#directoryNote':note})[k]
  let resolve
  global.api=()=>new Promise(r=>resolve=r)
  const first=calendar.lookup(ctx,true)
  search.value='私人别名'
  await calendar.lookup(ctx,false)
  resolve({items:[{name:'过期结果',code:stock.code}],warnings:[]})
  await first
  assert.doesNotMatch(box.innerHTML,/过期结果/)
  const old=v.db
  calls=[]
  global.api=async(op,args)=>{
    calls.push([op,args.code])
    return op==='investSync'?{ok:true}:snapshot
  }
  ctx.q=()=>null
  v.db={...old,stocks:[],defaults:[other.code],benchmarks:[stock.code]}
  v.live=false;v.empty=true;v.hidden=[]
  await calendar.sync(ctx,'directoryAdd',stock.code)
  assert.deepEqual(calls,[['investSync',stock.code],['investStore',undefined]])
  assert.equal(v.code,stock.code)
  console.log('OK: stale remote search is discarded and only the selected symbol synchronizes')
}
checkRefresh().catch(err=>{console.error(err);process.exitCode=1})
