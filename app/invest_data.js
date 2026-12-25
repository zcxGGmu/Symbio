'use strict'
const InvestData=(()=>{
 const {last,pct}=InvestMarket
 const loading='<main class="empty"><h2>正在读取本机行情库…</h2></main>'
 function decorate(data){
   const demo=InvestMarket.demo()
   for(const s of data.stocks){
     const style=demo.find(x=>x.code===s.code)
     s.mark=style?.mark||Array.from(s.name)[0]
     s.color=style?.color||'#42679d'
   }
   return data
 }
 function install(c,data,focus){
   const {v}=c
   v.db=decorate(data)
   const stocks=data.stocks
   if(!stocks.length){v.empty=true;return}
   const code=stocks.find(s=>s.code===(focus||v.code))?.code||stocks[0].code
   const reset=!v.live||v.code!==code
   if(v.demo)v.demoHidden=v.hidden
   if(v.live)v.liveHidden=v.hidden
   const work={materials:new Map(stocks.map(s=>[s.code,s.events]))}
   Object.assign(v,{pool:stocks,code,live:true,empty:false,hidden:v.liveHidden||[],work,demo:false})
   if(reset)Object.assign(v,{page:'盯盘',full:false,offset:0,market:'全部',cut:'',dock:'研判'})
   else if(v.cut&&!stocks.find(s=>s.code===code).bars.some(b=>b.date<=v.cut))v.cut=''
 }
 async function init(c){
   const {v}=c
   if(v.db||v.pending)return
   v.pending=true
   try{
     const data=await api('investStore',{},c.zone)
     if(v.ready&&!v.empty&&!v.live)v.db=decorate(data)
     else{
       install(c,data)
       if(data.stocks.length)v.page='AI 投研'
     }
     v.dbError='';v.ready=true
   }catch(e){v.dbError=e.message;v.empty=true}
   finally{v.pending=false;if(c.active())c.render()}
 }
 function entry(c){
   const {v,btn}=c
   if(!v.empty)return loading
   return `<main class="empty onboard"><small>SYMBIO　 /　 MARKETS</small><h2>${c.zone?'练习区 · ':''}建立你的投资数据库</h2>
    <p>${html(v.dbError||'将 A 股、港股日线和市场指数保存到本机。可从默认股票池开始，也可以按代码添加。')}</p>
    <div>${v.ready?btn('database','打开行情库','','primary'):btn('retryStore','重新读取','','primary')} ${btn('demo','浏览模拟终端')} ${btn('import','导入临时 CSV')} ${btn('desktop','返回主工作台','home')}</div></main>`
 }
 function panel(c,message=''){
   const {v,btn,dialog}=c,d=v.db
   if(!d){toast(v.dbError||'正在读取行情库，请稍后重试。');init(c);return}
   const rows=d.stocks.concat(d.indices),first=rows.length===0
   const errors=new Map()
   for(const log of d.runs)if(!errors.has(log.code))errors.set(log.code,log)
   const list=rows.map(s=>{
     const log=errors.get(s.code),date=last(s.bars).date
     const stale=Date.parse(d.now)-Date.parse(date+'T16:00:00+08:00')>4*86400000
     return `<tr><td>${html(s.name)}<small>${html(s.code)}</small></td><td class="${stale||log?.count===0?'accent':''}">${date}${stale?' · 较早':''}</td><td>${html(s.provider)}<small>${html(s.fetched.slice(5,16).replace('T',' '))}</small></td>
       <td>${log?.count===0?'保留缓存':log?.warning?'备用源':'已入库'}</td><td>${btn('dataFull','回补',s.code,'accent')}${s.kind==='stock'?btn('archive','归档',s.code):''}</td></tr>`
   }).join('')
   dialog('行情库　·　'+(c.zone?'练习区':'正式库'),`<div class="db">
    <div class="dbinfo"><strong>${d.stocks.length} 只股票　${d.indices.length} 个指数</strong><i></i>${v.live?'':btn('useStore','使用本机行情','','accent')}</div>
    <p>仅取已收盘的不复权日线，成交量按股。按 UTC+8 对当日数据做延时处理，沪深京 16 时后、港股 17 时后纳入。期间收益可能受分红、拆股影响。</p>
    <div class="dbadd"><input id="ticker" placeholder="00700.HK / 600519.SH" aria-label="添加证券代码">${btn('dataAdd','＋ 添加并同步')}${btn('dataSync',first?'同步默认股票池':'更新全部','','primary')}</div>
    <p id="dbstatus" role="status" class="accent">${html(v.progress||message||(first?'默认跟踪 10 只股票和 4 个指数。':'只向数据源请求证券代码及日线区间，不发送持仓和笔记。'))}</p>
    <div class="scroll"><table><thead><tr><th>证券</th><th>最新交易日</th><th>来源 / 同步时间</th><th>状态</th><th>操作</th></tr></thead><tbody>${list}</tbody></table></div>
    ${d.inactive.length?'<p>归档标的，点击重新跟踪　'+d.inactive.map(k=>btn('dataFull',html(k),k,'accent')).join('')+'</p>':''}
    <p>腾讯证券优先，股票可回退到东方财富。首次和回补请求 510 条，后续滚动更新。归档保留数据库记录，会从当前股票池及回测中移出。</p>
    <div class="dbinfo">${btn('import','临时 CSV')}${btn('demo','模拟终端')}<i></i>${btn('close','完成','','accent')}</div></div>`)
   c.q('#ticker').onkeydown=e=>{if(e.key==='Enter')c.q('[data-i=dataAdd]').click()}
 }
 async function sync(c,a,k){
   const {v,q}=c,d=v.db
   if(v.progress||v.reviewBusy){if(v.reviewBusy)toast('请等待当前分析完成。');return}
   const codes=a==='dataSync'?[...(d.stocks.length?d.stocks.map(s=>s.code):d.defaults),...d.benchmarks]:
     [a==='dataAdd'?q('#ticker').value.trim().toUpperCase():k]
   if(a==='archive'&&!confirm('归档 '+k+' 并重新计算当前股票池？历史记录保留。'))return
   const status=text=>{
     v.progress=text
     if(c.active()&&q('#dbstatus'))q('#dbstatus').textContent=text
   }
   const failures=[]
   let data
   try{
     if(a==='archive'){
       status('正在归档…')
       data=await api('investArchive',{code:k},c.zone)
     }else{
       for(const [i,code] of codes.entries()){
         status('正在同步　'+code+'　'+(i+1)+' / '+codes.length)
         try{
           const r=await api('investSync',{code,full:a==='dataFull'},c.zone)
           if(!r.ok)failures.push(code+' '+r.warning)
         }catch(err){failures.push(code+' '+err.message)}
       }
       data=await api('investStore',{},c.zone)
     }
     const message=failures.length?failures.join('；'):a==='archive'?'已归档':'已检查 '+codes.length+' 个标的，最近 90 秒的成功同步可复用缓存。'
     v.progress=''
     if(v.live||v.empty)install(c,data,a==='dataAdd'?codes[0]:null)
     else v.db=decorate(data)
     if(!c.active())return
     c.render()
     if(q('#dbstatus')&&c.pop.open)panel(c,message)
     else toast(message)
   }catch(err){status(err.message);if(c.active())toast(err.message)}
   finally{v.progress=''}
 }
 function footer(c){
   const {v,btn,fmt,tone,signed,s,bars}=c
   const info=v.cut?[]:v.db.indices
   const labels=info.map(x=>{
     const b=last(x.bars),n=pct(b.close,x.bars.at(-2)?.close)
     return `<span title="${html(x.provider)}　${b.date}">${html(x.name.replace('恒生科技指数','恒生科技'))}　<span class="${tone(n)}">${fmt(b.close)}　${signed(n)}</span></span>`
   })
   return `<footer>${btn('database','●　'+(c.zone?'练习区 · ':'')+(v.progress?'同步中':'行情库'),'','accent','管理数据源和股票池')}<em></em>${labels.join('<em></em>')||'<i></i>'}<em></em><small>${v.cut?'回放':html(s.provider)}　${last(bars).date}</small></footer>`
 }
 function observed(c,side){
   const {s,bars,fmt,colored,btn,compact}=c
   const a=bars.slice(-20),b=last(a),low=Math.min(...a.map(x=>x.low)),high=Math.max(...a.map(x=>x.high))
   const pos=(b.close-low)/(high-low||1)*100
   const items=[[5,'近 5 期'],[20,'近 20 期'],[60,'近 60 期']].map(([i,label])=>`<div><small>${label}</small><b>${colored(pct(b.close,bars.at(-i-1)?.close))}</b></div>`).join('')
   return `<section class="box observe ${side?'side':''}"><header>区间表现<i></i>${btn('database','行情库 ↗','','accent')}</header>
    <article><div class="obsrow">${items}</div><div class="range"><b style="left:${pos}%"></b></div>
    <div class="obsrow"><small>${fmt(low)}</small><small>近 ${a.length} 期价格区间</small><small>${fmt(high)}</small></div>
    ${side?`<h4>日线记录</h4>${a.slice(-9).reverse().map(x=>`<div class="obsrow"><small>${x.date.slice(5)}</small>${fmt(x.close)}<small>${compact(x.volume)}</small></div>`).join('')}<p>${html(s.provider)} · ${s.currency}<br>不复权，成交量按股</p>`:''}</article></section>`
 }
 return {init,entry,panel,sync,install,footer,observed}
})()
