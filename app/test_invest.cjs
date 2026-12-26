'use strict'
const assert=require('node:assert/strict')
const M=require('./invest_market.js')
{
  const day='2026-05-19',rows=[]
  for(const start of [570,780]){
    for(let n=1;n<=120;n++){
      const t=start+n
      const hhmm=String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')
      rows.push({at:day+'T'+hhmm+':00+08:00',open:n,close:n+1,low:n-.5,high:n+2,volume:100*n})
    }
  }
  const packet={code:'600519.SH',day,rows,kind:'bars'}
  for(const n of [1,5,15]){
    const data=M.intraday(packet,n)
    assert.equal(data.length,240/n)
    data.forEach((b,i)=>{
      const first=i*n%120+1,end=first+n-1
      assert.deepEqual([b.open,b.high,b.low,b.close,b.volume],[first,end+2,first-.5,end+1,(first+end)*50*n])
      assert.equal(b.breakBefore,i===120/n)
    })
    const broken=M.intraday({...packet,rows:rows.filter((b,i)=>i!==20)},n)
    assert.equal(broken.length,data.length-1)
    assert.equal(broken.filter(x=>x.breakBefore).length,2)
    assert.equal(M.intraday({...packet,rows:rows.slice(0,14)},n).length,Math.floor(14/n))
  }
  const hk={...packet,code:'00700.HK',half:true}
  assert.equal(M.intraday(hk,15).length,8)
  const pairs=[['09:30',10],['09:32',30],['12:00',200],['13:01',500]]
  const samples=pairs.map(([t,cumulative])=>({at:day+'T'+t+':00+08:00',price:10,cumulative}))
  const line=M.intraday({...hk,kind:'line',rows:samples},0)
  assert.deepEqual(line.map(b=>b.volume),[10,null,null])
  assert.throws(()=>M.intraday({...hk,kind:'line'},1))
  console.log('OK: end-labelled minute OHLCV, gaps, lunch, half days and incomplete replay intervals')
}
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
async function checkQuotes(){
  const hk=stale,cn={...hk,code:'600519.SH'},sz={...hk,code:'000001.SZ'}
  const pool=[hk,cn,sz,{...hk,code:'09988.HK'},{...hk,code:'920001.BJ'}]
  const watch=Object.fromEntries([hk,cn,sz,pool[3]].map(s=>[s.code,{groups:['跟踪']}]))
  const v={live:true,ready:true,db:{watch},pool,code:hk.code,group:'跟踪',market:'全部',
    page:'盯盘',hidden:['09988.HK'],offset:19}
  let active=true,draws=0,now=1000000,calls=[]
  const ctx={v,s:hk,zone:true,pop:{},active:()=>active,paintQuotes:()=>draws++,btn:(_,text)=>text}
  const tick=action=>calendar.refreshQuotes(ctx,action)
  const refresh=()=>tick('quoteRefresh')
  const item=(s,at='10:15:05')=>({code:s.code,price:13.125,change:1.12,at:'2026-05-18T'+at+'+08:00'})
  const batch=(...items)=>({items,session:{label:'交易时段'}})
  const before=JSON.stringify(pool)
  const clock=Date.now,timer=global.setTimeout,clear=global.clearTimeout
  global.document={hidden:false}
  Date.now=()=>now
  try{
    let sessions={CN:{active:true,label:'交易时段'},HK:{active:false,label:'休市'}}
    let respond=codes=>codes[0]===cn.code?batch(item(cn)):batch(item(hk))
    global.api=async(op,args,zone)=>{
      calls.push([op,args,zone])
      return op==='investSources'?{sessions}:respond(args.codes)
    }
    await tick()
    assert.equal(calls.length,0)
    await Promise.all([refresh(),refresh()])
    await refresh()
    assert.deepEqual(calls,[['investQuotes',{scene:'invest',codes:[cn.code,sz.code],monitor:true},true],
      ['investQuotes',{scene:'invest',codes:[hk.code],monitor:true},true]])
    const q=v.quotes
    assert.equal(q.prices.size,2)
    assert.deepEqual([...q.errors.keys()],[sz.code])
    assert.match(calendar.quoteBar(ctx),/重试/)
    now+=5100
    await tick('quoteRetry')
    assert.equal(calls.length,3)
    assert.deepEqual(calls[2][1].codes,[sz.code])
    assert.equal(q.due.CN,1000000+30000)
    now+=5100
    respond=()=>batch(item(cn,'09:45:00'),item(sz),item(hk))
    await refresh()
    assert.match(q.prices.get(cn.code).at,/10:15:05/)
    assert.deepEqual([...q.errors.keys()],[cn.code])
    assert.equal(JSON.stringify(pool),before)
    assert.equal(v.offset,19)
    console.log('OK: visible watch groups batch by market, suppress duplicates and reject older ticks without changing daily bars')

    calls=[]
    now+=61000
    await tick('quoteAuto')
    assert.deepEqual(calls.map(x=>x[0]),['investSources','investQuotes'])
    assert.deepEqual(calls[1][1].codes,[cn.code,sz.code])
    assert.equal(q.due.CN,now+30000) // Healthy symbols in a partial batch still refresh.
    assert.equal(q.due.HK,now+60000)
    v.code=cn.code
    calendar.bindQuotes({...ctx,s:cn})
    v.code=hk.code
    calendar.bindQuotes(ctx)
    now+=10000
    await tick()
    assert.equal(calls.length,2)
    respond=()=>batch()
    now+=20000
    await tick()
    assert.equal(calls.length,4)
    assert.equal(q.due.CN,now+60000)
    sessions.HK.active=true
    now+=30000
    await tick()
    assert.deepEqual(calls.at(-1)[1].codes,[hk.code])
    for(const change of [{cut:'2026-05-12'},{empty:true},{live:false},{full:true},{page:'研究'}]){
      const key=Object.keys(change)[0],old=v[key]
      Object.assign(v,change)
      await refresh()
      v[key]=old
    }
    document.hidden=true
    await tick()
    document.hidden=false
    assert.equal(calls.length,6)
    console.log('OK: quote clock honors opt-in, per-market sessions, backoff, replay and hidden views')

    v.market='港股'
    let release
    respond=()=>new Promise(resolve=>release=()=>resolve(batch(item(hk,'13:12:00'))))
    for(const change of ['cancel','stock','zone','db','timeout']){
      now+=15000
      let expire
      global.setTimeout=(f,ms)=>{assert.equal(ms,14000);expire=f}
      global.clearTimeout=()=>{}
      const pending=refresh()
      assert.ok(q.job)
      if(change==='cancel')await tick('quoteCancel')
      if(change==='stock'){
        v.code=cn.code
        calendar.bindQuotes({...ctx,s:cn})
        v.code=hk.code
        calendar.bindQuotes(ctx)
      }
      if(change==='zone'){active=false;release()}
      if(change==='db'){v.db={watch};calendar.bindQuotes(ctx)}
      if(change==='timeout')expire()
      await pending
      const count=draws
      active=true
      release()
      await new Promise(resolve=>setImmediate(resolve))
      assert.equal(draws,count)
      assert.equal(q.job,null)
      assert.doesNotMatch(q.prices.get(hk.code)?.at||'',/13:12/)
    }
    assert.match(q.errors.get(hk.code),/超时/)
    assert.equal(q.auto,false)
    assert.equal(q.prices.size,0)
    now+=5100
    respond=()=>batch(item(hk,'14:24:10'))
    await refresh()
    assert.equal(q.errors.size,0)
    assert.match(q.prices.get(hk.code).at,/14:24/)
    console.log('OK: quote cancellation, switch away and back, zone, DB replacement, deadline and retry')
  }finally{
    Date.now=clock;global.setTimeout=timer;global.clearTimeout=clear
    delete global.document
  }
}
async function checkWatchPage(){
  const vm=require('node:vm'),{readFileSync}=require('node:fs')
  const ui={},events={addEventListener(){}}
  const root={...events,querySelector:key=>({'.terminal':ui,dialog:{}})[key]}
  const host={attachShadow:()=>root,dataset:{}}
  const stock={...M.demo()[0],events:[],research:{label:'测试',question:'核验'}}
  const snapshot={...db,stocks:[stock],indices:[],watch:{}}
  let page
  const env=vm.createContext({
    document:{...events,getElementById:()=>host,body:{classList:{toggle(){}}},querySelector:()=>null},
    html:String,practice:true,scene:'invest',S:{tasks:[]},window:events,setInterval(){},setTimeout,clearTimeout,
    InvestMarket:M,InvestBrief:{check(){}},InvestChart:{mount(){}},
    api:async op=>op==='investStore'?snapshot:{items:[{code:stock.code,price:731.125,change:2,
      source:'测试报价源',currency:'HKD',at:'2026-05-18T10:12:15+08:00'}],session:{label:'交易时段'}}
  })
  for(const file of ['invest_data.js','invest.js']){
    vm.runInContext(readFileSync(require.resolve('./'+file),'utf8'),env)
  }
  const {Invest,InvestData}=vm.runInContext('({Invest,InvestData})',env)
  Invest.register('AI 投研',{view:c=>{page=c;return ''}})
  Invest.route('home')
  Invest.open()
  await new Promise(resolve=>setImmediate(resolve))
  page.go('盯盘')
  assert.match(ui.innerHTML,/刷新报价/)
  await InvestData.refreshQuotes(page,'quoteRefresh')
  page.render()
  assert.match(ui.innerHTML,/测试报价源.*10:12:15.*延迟未知/)
  assert.match(ui.innerHTML,/731\.125/)
  assert.doesNotMatch(ui.innerHTML.split('<aside class="watch">')[0],/731\.125/)
  page.v.cut=stock.bars.at(-1).date
  page.render()
  assert.doesNotMatch(ui.innerHTML,/测试报价源|731\.125|刷新报价/)
  console.log('OK: terminal renders a time-stamped quote only in the watchlist and hides it in replay')
}
async function checkMinutePage(){
  const nodes={},periods=[0,1,5,15].map(period=>({dataset:{period},classList:{toggle(){}}}))
  const labels=[],paint=new Proxy({fillText:s=>labels.push(s)},{get:(o,k)=>o[k]||(()=>{})})
  const scope={isConnected:true,querySelectorAll:k=>k==='[data-period]'?periods:[],
    querySelector:key=>nodes[key]??={}}
  const canvas={clientWidth:800,clientHeight:350,getContext:()=>paint,style:{}}
  nodes['.graph']={querySelector:()=>canvas}
  const code='600519.SH',day='2026-05-19',rows=Array.from({length:15},(_,i)=>({
    at:day+'T09:'+(31+i)+':00+08:00',open:10,high:15,low:9,close:11+i/10,volume:20}))
  let close,late
  const chart=require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('./invest_chart.js'),'utf8')+'\nInvestChart',{
    html:String,InvestMarket:M,window:{},setTimeout,clearTimeout,clearInterval,
    getComputedStyle:()=>({getPropertyValue:()=>''}),ResizeObserver:class{observe(){} disconnect(){}},
    api:async(op,args)=>args.kind==='line'?new Promise(resolve=>late=resolve):{rows,kind:'bars',day,code,source:'沪深样本'}
  })
  chart.minutes({s:{code,name:'样本'},v:{code,page:'盯盘'},active:()=>true,q:()=>scope,fmt:String,
    dialog(){},pop:{open:true,addEventListener:(_,fn)=>close=fn}})
  await periods[2].onclick()
  late({kind:'line',rows:[],code,day})
  await new Promise(resolve=>setImmediate(resolve))
  assert.match(nodes['.minuteMeta'].textContent,/沪深样本/)
  assert.match(labels.at(-1),/09:45.*12\.400/)
  nodes.input.value='1';nodes.input.oninput()
  assert.match(labels.at(-1),/09:35.*11\.400/)
  nodes['.next'].onclick()
  assert.match(labels.at(-1),/09:40.*11\.900/)
  close()
  console.log('OK: minute chart ignores late feed and paints only observed replay bars')
}
async function checkAlertDesk(){
  const code='600519.SH',stock={code},created='2026-05-19T16:00:00+08:00'
  const entry={},v={live:true,page:'盯盘',db:{},pool:[stock]},calls=[]
  const message={id:'entry',code,name:'样本',created,ack:'',score:20,question:'该检查什么？',title:'价格波动'}
  const inbox={settings:{[code]:{mute:''}},now:created,
    items:[{...message,id:'ack',ack:created},{...message,id:'other',score:10},message]}
  const event={id:'E1',code,source:'公开样本',title:'价格变化',threshold:5,value:7,kind:'price',
    formula:'价格除以前收',text:'触发时价格',inputs:[{original:'行情原始行'}],phase:'报价',date:'2026-05-19',at:created,version:'abc'}
  const block={text:'是否应排除除权因素？',refs:['E1']}
  const doc={version:'1234',packet:{...message,items:[event],rule:'样本'},
    review:{model:'fixture',created,items:[event],result:{focus:'E1',hypothesis:block,counter:block,test:block}}}
  let pending,active=true,send=async()=>inbox
  const alerts=require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('./invest_ai.js'),'utf8')+'\nInvestAlerts',{
    Invest:{register(){}},InvestMarket:M,document:{},html:String,toast(){},api:async(op,data,zone)=>{
      calls.push([op,data,zone]);return send(op)
    }
  })
  const c={v,s:stock,pop:{},zone:true,active:()=>active,btn:(act,label)=>act+label,fmt:String,
    q:key=>key==='.alertEntry'?entry:null}
  await alerts.poll(c,'server-receipt')
  assert.deepEqual(calls.map(x=>[x[0],x[1].batch,x[2]]),[['investAlerts','server-receipt',true]])
  assert.equal(alerts.pending(v)[0].id,'entry')
  assert.match(entry.innerHTML,/2/)
  const output=alerts.detail(c,doc)
  for(const text of ['公开样本','阈值 5','原始行','竞争解释','怎样证伪','alertRefE1','触发时价格'])assert.ok(output.includes(text))
  v.cut='2026-05-10'
  await alerts.poll(c)
  assert.equal(calls.length,1)
  v.cut=''
  send=()=>new Promise(resolve=>pending=resolve)
  const wait=alerts.poll(c)
  await new Promise(resolve=>setImmediate(resolve))
  active=false;pending({...inbox,items:[]});await wait
  assert.equal(alerts.pending(v).length,2)
  active=true
  const grant={code,since:'2026-05-19T15:00:00+08:00',remaining:3}
  send=async op=>op==='investAlertAuto'?{empty:true}:{...inbox,auto:grant}
  await alerts.poll(c)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls.filter(x=>x[0]==='investAlertAuto').length,1)
  assert.equal(calls.find(x=>x[0]==='investAlertAuto')[1].id,'entry')
  console.log('OK: scoped monitor, prioritized queue, evidence drilldown, stale-zone guard and authorized automatic review')
}
checkRefresh().then(checkQuotes).then(checkWatchPage).then(checkMinutePage).then(checkAlertDesk).catch(err=>{console.error(err);process.exitCode=1})
