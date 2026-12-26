'use strict'
// Daily series are immutable inputs. Never fill a missing observation from the demo.
const InvestMarket=(()=>{
 const round=n=>Math.round(n*100)/100
 const pct=(a,b)=>b?100*(a/b-1):null
 const last=a=>a[a.length-1]
 const currency=code=>code.endsWith('.HK')?'HKD':'CNY'
 function random(seed){
   return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 }
 function demo(){
   const rows=[
     ['00700.HK','腾讯控股','T','#165ad7',528,520],
     ['300750.SZ','宁德时代','CATL','#0c5cba',256.8,251.34],
     ['00981.HK','中芯国际','SMIC','#1554b5',57.2,58.1],
     ['002594.SZ','比亚迪','BYD','#ca3434',312.6,309.72],
     ['01810.HK','小米集团','mi','#fb6510',54.9,54],
     ['600519.SH','贵州茅台','酒','#a12f3a',1778,1789.3],
     ['09988.HK','阿里巴巴','阿','#ef6105',170.4,168.18],
     ['03690.HK','美团-W','美','#cc9418',122.3,123.5],
     ['600036.SH','招商银行','M','#cf313b',37.8,37.53],
     ['00941.HK','中国移动','CM','#087ec0',76.05,76.35],
     ['601318.SH','中国平安','平','#e35f22',48.36,48.97],
     ['000858.SZ','五粮液','五','#a92f3f',137.4,135.2]
   ]
   const dates=[]
   // Synthetic weekday calendar for fixtures only, no exchange calendar implied.
   for(let d=Date.UTC(2025,9,24);dates.length<500;d-=86400000){
     const t=new Date(d)
     if(t.getUTCDay()%6)dates.unshift(t.toISOString().slice(0,10))
   }
   return rows.map(([code,name,mark,color,price,prev],k)=>{
     const rng=random(7888+k*1126),bars=[]
     const anchors=[408,427,455,434,449,497,486,465,473,451,448,439,455,471,492,496,536,520]
     for(let i=dates.length-1;i>=0;i--){
       const n=dates.length-i-1
       if(n===1)price=prev
       if(!k&&n>=2&&n<=137){
         const j=(137-n)/8,p=Math.floor(j)
         price=round(anchors[p]+(anchors[p+1]-anchors[p])*(j-p)+(rng()-.5)*10)
       }
       const open=round(price*(1+(rng()-.5)*.035))
       const high=round(Math.max(price,open)*(1+rng()*.014))
       const low=round(Math.min(price,open)*(1-rng()*.014))
       const volume=Math.floor(5000000+rng()**2*23000000)
       bars.unshift({date:dates[i],open,high,low,close:price,volume})
       price=round(open*(1+(rng()-.54)*.022))
     }
     if(!k)Object.assign(last(bars),{open:521,high:531.5,low:518,volume:13050000})
     return {code,name,mark,color,bars,adjust:'模拟日线'}
   })
 }
 const header='code,name,date,open,high,low,close,volume,adjust'
 const sample=header+'\n00700.HK,腾讯控股,2025-10-23,517,523,515,520,13420000,不复权\n00700.HK,腾讯控股,2025-10-24,521,531.5,518,528,13050000,不复权'
 const dateOK=s=>/^(19|20)\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s)
 function parse(text){
   if(text.length>5000000)throw Error('文件超过 5 MB')
   const lines=text.trim().split(/\r?\n/),stocks=new Map()
   if(lines.shift()?.trim()!==header||!lines.length||lines.length>50000)throw Error('请按模板填写表头和 1 至 50000 行数据')
   for(const [i,line] of lines.entries()){
     const a=line.split(',').map(s=>s.trim())
     const [code,name,date,,,,,,adjust]=a
     const fail=reason=>{throw Error('第 '+(i+2)+' 行 · '+reason)}
     if(a.length!==9||!/^(\d{5}\.HK|\d{6}\.(SH|SZ|BJ))$/.test(code)||!name||name.length>24)fail('请检查列数、代码和名称')
     if(!dateOK(date)||!['前复权','后复权','不复权'].includes(adjust))fail('请检查日期或复权方式')
     const values=a.slice(3,8)
     const [open,high,low,close,volume]=values.map(Number)
     if(values.some(x=>!/^\d+(\.\d+)?$/.test(x))||low<=0||low>Math.min(open,close)||high<Math.max(open,close)||high>1e8||!Number.isSafeInteger(volume))fail('请检查开高低收及成交股数')
     if(!stocks.has(code))stocks.set(code,{code,name,adjust,mark:Array.from(name)[0],color:'#385477',bars:[],dates:new Set()})
     const s=stocks.get(code)
     if(stocks.size>100||s.name!==name||s.adjust!==adjust||s.dates.has(date))fail('最多 100 只，同一股票须名称和口径一致且日期唯一')
     s.dates.add(date)
     s.bars.push({date,open,high,low,close,volume})
   }
   return [...stocks.values()].map(({dates,...s})=>({...s,bars:s.bars.sort((a,b)=>a.date.localeCompare(b.date))}))
 }
 function aggregate(bars,period){
   if(period==='日K')return bars
   const result=[]
   let key
   for(const b of bars){
     const group=period==='周K'?Math.floor((Date.parse(b.date)/86400000+3)/7):b.date.slice(0,7)
     if(group!==key){result.push({...b});key=group;continue}
     const a=last(result)
     a.date=b.date;a.close=b.close;a.volume+=b.volume
     a.high=Math.max(a.high,b.high);a.low=Math.min(a.low,b.low)
   }
   return result
 }
 // End-labelled minutes. Build only complete buckets, restarting at each session.
 function intraday(packet,period){
   const line=packet.kind==='line',hk=packet.code.endsWith('.HK')
   if(!(line?period===0:[1,5,15].includes(period)))throw Error('分钟数据类型不匹配')
   const out=[],buckets=new Map()
   let prev
   for(const row of packet.rows){
     const date=row.at.slice(11,16),minute=Number(date.slice(0,2))*60+Number(date.slice(3))
     const start=minute>780?780:570
     const end=start===570?(hk?720:690):(hk&&!packet.half?960:900)
     if(row.at.slice(0,10)!==packet.day||minute<start||minute>end||start===780&&packet.half)continue
     if(line){
       const contiguous=prev&&(minute===prev.minute+1||minute===781&&prev.minute===(hk?720:690))
       const volume=contiguous?row.cumulative-prev.cumulative:minute===570?row.cumulative:null
       out.push({date,minute,open:row.price,close:row.price,high:row.price,low:row.price,volume,
         cumulative:row.cumulative,average:row.average,breakBefore:!!prev&&minute!==prev.minute+1})
       prev=out.at(-1)
     }else if(minute>start){
       const key=start+period*Math.ceil((minute-start)/period)
       if(!buckets.has(key))buckets.set(key,[])
       buckets.get(key).push({...row,date,minute})
     }
   }
   for(const [minute,a] of buckets){
     if(a.length!==period||a.some((b,i)=>b.minute!==minute-period+i+1))continue
     const volume=a.reduce((v,b)=>v+b.volume,0)
     if(!Number.isSafeInteger(volume))throw Error('分钟成交量超出范围')
     out.push({date:last(a).date,minute,open:a[0].open,close:last(a).close,
       high:Math.max(...a.map(b=>b.high)),low:Math.min(...a.map(b=>b.low)),volume,
       breakBefore:!!out.length&&minute!==last(out).minute+period})
   }
   return out
 }
 function indicators(bars){
   let fast=bars[0]?.close,slow=fast,signal=0
   const sums=[0,0]
   return bars.map((b,i)=>{
     const ma=[20,60].map((n,j)=>{
       sums[j]+=b.close-(bars[i-n]?.close||0)
       return i>=n-1?sums[j]/n:null
     })
     fast+=(b.close-fast)*2/13;slow+=(b.close-slow)*2/27
     const dif=fast-slow
     signal+=(dif-signal)*2/10
     return {...b,ma,dif,signal,macd:2*(dif-signal)}
   })
 }
 const closeAt=(s,cut)=>cut+(currency(s.code)==='HKD'?'T16:00:00':'T15:00:00')+'+08:00'
 function historyAt(s,cut){
   if(!cut)return s.bars
   const limit=closeAt(s,cut)
   return s.bars.filter(b=>b.date<=cut).map(b=>{
     if(!b.earlier?.length)return b
     // Daily charts reconstruct pre-collection dates from the earliest available observation.
     // Never replace it with a later correction during replay.
     return b.acquired<=limit?b:b.earlier.findLast(x=>x.acquired<=limit)||b.earlier[0]
   })
 }
 return {demo,parse,sample,aggregate,intraday,indicators,round,pct,last,currency,dateOK,random,closeAt,historyAt}
})()
if(typeof module!=='undefined')module.exports=InvestMarket
