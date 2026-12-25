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
