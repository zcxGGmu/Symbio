'use strict'
const InvestData=(()=>{
 const {last,pct,historyAt}=typeof module!=='undefined'?require('./invest_market.js'):InvestMarket
 const pref=(c,k)=>'invest.collect.'+(c.zone?'practice.':'main.')+k
 function get(c,key){
   try{return localStorage.getItem(pref(c,key))}catch{return null}
 }
 function set(c,key,value){
   try{localStorage.setItem(pref(c,key),value);return true}
   catch{toast('本机未允许保存同步偏好。');return false}
 }
 function tradingDay(timestamp){
   const cn=new Date(timestamp+8*3600000)
   if(cn.getUTCDay()%6===0||cn.getUTCHours()*60+cn.getUTCMinutes()<17*60+15)return ''
   return cn.toISOString().slice(0,10)
 }
 function tick(c){
   const {v}=c
   InvestBrief.check(c)
   if(v.live&&!v.empty&&!v.cut&&!document.hidden)c.alerts?.poll(c)
   if(!c.active()||!v.live||v.empty||v.cut||v.pending||v.reviewBusy||v.reading||v.progress||
      c.pop.open||document.querySelector('dialog[open]')||get(c,'auto')!=='yes')return
   const day=tradingDay(Date.now())
   if(!day||get(c,'last')===day||!set(c,'last',day))return
   sync(c,'dataSync','')
 }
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
   if(!stocks.length){v.empty=true;v.group='';return}
   if(v.group&&!groups(data).includes(v.group))v.group=''
   const code=stocks.find(s=>s.code===(focus||v.code))?.code||stocks[0].code
   const reset=!v.live||v.code!==code
   if(v.demo)v.demoHidden=v.hidden
   if(v.live)v.liveHidden=v.hidden
   const work={materials:new Map(stocks.map(s=>[s.code,s.events]))}
   if(v.live){
     work.reviews=v.work.reviews
     work.quant=v.work.quant
     if(work.quant)InvestQuant.recalculate(work.quant,stocks)
   }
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
       if(data.stocks.length){
         v.page='AI 投研'
         const first=data.stocks.find(x=>x.research.lead?.rank===1)
         if(first&&!data.agenda)v.code=first.code
       }
     }
     v.dbError='';v.ready=true
   }catch(e){v.dbError=e.message;v.empty=true}
   finally{v.pending=false;if(c.active()){c.render();tick(c)}}
 }
 function entry(c){
   const {v,btn}=c
   if(!v.empty)return loading
   return `<main class="empty onboard"><small>SYMBIO　 /　 MARKETS</small><h2>${c.zone?'练习区 · ':''}建立你的投资数据库</h2>
    <p>${html(v.dbError||'先将一只 A 股或港股同步到本机，即可进入 AI 投研。模拟行情和临时 CSV 仅供本地浏览与分析。')}</p>
    <div>${v.ready?btn('researchStart','如何开始 AI 投研','','primary')+btn('directory','搜索证券')+btn('database','打开行情库')+btn('sampleOpen','历史样本')+btn('bkEnter','个人账户'):btn('retryStore','重新读取','','primary')} ${btn('demo','浏览模拟终端')} ${btn('import','导入临时 CSV')} ${btn('desktop','返回主工作台','home')}</div></main>`
 }
 // The newest-first log covers all symbols. A missing row proves nothing.
 function freshness(db,s,cut=''){
   const bar=last(s.bars?historyAt(s,cut):[])
   const day=bar?.date||'',provider=bar?.provider||(!cut&&s.provider)||'来源未知'
   if(cut)return {day,provider,state:day?'历史回放':'暂无行情',alert:false}
   const log=db.runs?.find(x=>x.code===s.code)
   const stamp=t=>t?t.slice(0,16).replace('T',' '):'未知'
   const days=(Date.parse(db.now?.slice(0,10))-Date.parse(day))/86400000
   const old=days>4,failed=log?.count===0
   const state=!day?'暂无行情':failed?'更新失败，沿用缓存':log?.warning?'备用源成功':
     old?'相隔 '+days+' 天':log?'已入库':'尝试时间未知'
   return {day,provider,state,alert:!day||failed||!!log?.warning||old||!log,
     failed,success:stamp(s.fetched),attempt:stamp(log?.at),reason:log?.warning||''}
 }
 function stamp(c){
   const {v,s,btn}=c,x=freshness(v.db,s,v.cut)
   const label=v.cut?'回放 · 日线重建':v.syncCode===s.code?'同步中':x.alert?x.state:'日线'
   const title=v.cut?'查看回放时点':x.provider+' · 最近成功 '+x.success+' · 最近尝试 '+x.attempt+' (UTC+8) '+x.reason
   return btn('database',`<small>截至 ${html(x.day||'未知')}</small>${html(label)}`,'',
     'asof'+(x.alert?' accent':''),title)
 }
 function panel(c,message=''){
   const {v,btn,dialog}=c,d=v.db
   if(!d){toast(v.dbError||'正在读取行情库，请稍后重试。');init(c);return}
   const rows=d.stocks.concat(d.indices),first=rows.length===0
   if(v.cut){
     const x=freshness(d,c.s,v.cut)
     dialog('历史回放',`<p>${html(c.s.code+' · '+x.provider+' · 日线截至 '+(x.day||'未知'))}</p>
       <p>退出回放后可查看最近更新与同步行情。</p>${btn('close','返回回放','','primary')}`)
     return
   }
   const list=rows.map(s=>{
     const x=freshness(d,s)
     return `<tr class="${s.code===v.code?'current':''}"><td>${html(s.name)}<small>${html(s.code)}</small></td>
       <td>${html(x.day||'—')}<small>${html(x.provider)}</small></td>
       <td>成功 ${html(x.success)}<small>尝试 ${html(x.attempt)}</small></td>
       <td class="${x.alert?'accent':''}">${html(v.syncCode===s.code?'同步中':x.state)}
         ${x.reason?`<small class="reason">${html(x.reason)}</small>`:''}</td>
       <td>${btn(x.failed?'dataRetry':'dataFull',x.failed?'重试':'回补',s.code,'accent')}${s.kind==='stock'?btn('archive','归档',s.code):''}</td></tr>`
   }).join('')
   dialog('行情库　·　'+(c.zone?'练习区':'正式库'),`<div class="db">
    <div class="dbinfo"><strong>${d.stocks.length} 只股票　${d.indices.length} 个指数</strong><i></i>${btn('marketSources','来源与时段','','accent')}${v.live||!d.stocks.length?'':btn('useStore','使用本机行情','','accent')+btn('useStore','进入 AI 投研','research','primary')}</div>
    <div id="sourceInfo" role="status"></div>
    <p>入库日线采用不复权收盘数据，成交量按股。按 UTC+8 对当日数据做延时处理，沪深京 16 时后、港股 17 时后纳入。期间收益可能受分红、拆股影响。</p>
    <div class="dbadd"><input id="ticker" placeholder="00700.HK / 600519.SH" aria-label="添加证券代码">${btn('dataAdd','＋ 添加并同步')}${v.live||v.empty?btn('directory','搜索证券','','accent'):''}${btn('dataSync',first?'同步默认股票池':'更新全部','','primary')}</div>
    <div class="collect"><label><input id="includeDocs" type="checkbox" ${get(c,'docs')==='no'?'':'checked'}> 同步财报和公告</label>
    <label><input id="dailyCollect" type="checkbox" ${get(c,'auto')==='yes'?'checked':''}> 工作日 17:15 后自动更新一次（UTC+8）</label>
    ${v.progress?btn('stopSync','停止后续同步','','accent'):''}</div>
    <p id="dbstatus" role="status" class="accent">${html(v.progress||message||v.lastSync||(first?'默认跟踪 10 只股票和 4 个指数。':'自动更新仅在投资终端打开时运行，不调用模型。'))}</p>
    <div class="scroll"><table><thead><tr><th>证券</th><th>日线 / 来源</th><th>最近同步 · UTC+8</th><th>状态</th><th>操作</th></tr></thead><tbody>${list}</tbody></table></div>
    ${d.inactive.length?'<p>归档标的，点击重新跟踪　'+d.inactive.map(k=>btn('dataFull',html(k),k,'accent')).join('')+'</p>':''}
    <div class="dbinfo">${btn('capacity','检查备份容量与原件','','accent')}<small id="dbcapacity" role="status">仅检查本机记录，不创建备份</small></div>
    <p>此处自动更新只同步数据。要自动研读并调用模型，请到「简报」设置。</p>
    <p>日线优先腾讯证券，股票可回退到东方财富。首次和回补请求 510 条，后续滚动更新。归档保留数据库记录，会从当前股票池及回测中移出。</p>
    <p>盯盘 → 自选股可以单独刷新报价。报价只保留在当前窗口，鼠标停在股票行上可查看来源和时间。主图和研判仍用日线。</p>
    <div class="dbinfo">${btn('import','临时 CSV')}${btn('demo','模拟终端')}<i></i>${btn('close','完成','','accent')}</div></div>`)
   c.q('#ticker').onkeydown=e=>{if(e.key==='Enter')c.q('[data-i=dataAdd]').click()}
   c.q('#dailyCollect').onchange=e=>{if(!set(c,'auto',e.target.checked?'yes':'no'))e.target.checked=false}
   c.q('#includeDocs').onchange=e=>set(c,'docs',e.target.checked?'yes':'no')
 }
 function groups(db){
   return [...new Set(db.stocks.flatMap(s=>db.watch?.[s.code]?.groups||[]))]
 }
 function watchOrder(db,a,b){
   const x=db.watch?.[a]||{},y=db.watch?.[b]||{}
   return Number(!!y.pin)-Number(!!x.pin)||(x.rank??500)-(y.rank??500)
 }
 function localMatches(db,query){
   const key=query.trim().toUpperCase()
   return [...db.stocks,...(db.dormant||[])].filter(x=>{
     const w=db.watch?.[x.code]||{}
     return [x.code,x.name,w.alias,...(w.groups||[])].some(s=>s&&s.toUpperCase().includes(key))
   }).sort((x,y)=>watchOrder(db,x.code,y.code))
 }
 function directory(c){
   const {v,q,btn,dialog}=c,db=v.db
   if(!db||v.cut)return
   dialog('证券目录　/　管理自选',`<div class="directory">
     <div class="dbadd"><input type="search" maxlength="32" id="marketQuery" placeholder="代码、名称、本地别名或分组" aria-label="查找证券" autofocus>${btn('remoteSearch','查市场','','primary')}</div>
     <p id="directoryNote" role="status"></p><div class="results"></div>
     <small>本机输入即时筛选。点击“查市场”才向公开目录发送关键词，支持拼音缩写。添加仅同步所选标的。</small>
     <div class="dbinfo">${btn('database','管理行情库','','accent')}<i></i>${btn('import','导入 CSV')}${btn('close','完成')}</div></div>`)
   const input=q('#marketQuery')
   input.oninput=()=>lookup(c,false)
   input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.repeat)q('.results button')?.click()}
   input.focus()
   lookup(c,false)
 }
 async function lookup(c,remote){
   const {v,q,btn}=c,db=v.db,input=q('#marketQuery'),box=q('.directory .results'),note=q('#directoryNote')
   if(!input||!box)return
   const query=input.value.trim(),seq=v.directorySeq=(v.directorySeq||0)+1
   const valid=()=>c.active()&&box.isConnected&&db===v.db&&v.directorySeq===seq
   let rows=localMatches(db,query),warning=''
   if(remote){
     if(query.length<2){note.textContent='请输入至少两个字、字母或数字。';return}
     box.innerHTML='';note.textContent='正在查找沪、深、北及港股…'
     try{
       const result=await api('investDirectory',{scene:'invest',query},c.zone)
       if(!valid())return
       rows=result.items;warning=result.warnings.join(' · ')
     }catch(e){if(valid())note.textContent=e.message;return}
   }
   note.textContent=(remote?'市场目录':'本机')+'　'+rows.length+' 项　'+warning
   box.innerHTML=rows.map(x=>{
     const idle=db.inactive.includes(x.code),active=db.stocks.some(s=>s.code===x.code),w=db.watch?.[x.code]||{}
     const label=[x.code,w.alias||x.alias,...(w.groups||[]),idle?'休眠':x.source].filter(Boolean).map(html).join(' · ')
     const name=`<span>${w.pin?'◆ ':''}${html(x.name)}<small>${label}</small></span>`
     return `<div>${active?btn('select',name,x.code):name+'<i></i>'}
       ${active?btn('watchEdit','分组与排序',x.code,'accent')+btn('star',v.hidden.includes(x.code)?'显示':'隐藏',x.code):
         btn('directoryAdd',idle?'恢复跟踪':'＋ 自选',x.code,'active')}</div>`
   }).join('')||`<p>${remote?'未找到匹配的股票，可从行情库按完整代码添加。':'本机没有匹配项，试试“查市场”。'}</p>`
 }
 function editWatch(c,code){
   const {v,btn,q}=c,w=v.db.watch?.[code]||{},stock=v.db.stocks.find(x=>x.code===code)
   if(!stock||v.cut)return
   c.dialog(html(stock.name)+'　·　'+html(code),`<div class="watchEditor">
     <label>本地别名<input id="watchAlias" maxlength="32" value="${html(w.alias||'')}" placeholder="仅供本地查找"></label>
     <label>自选分组<input id="watchGroups" value="${html((w.groups||[]).join('，'))}" placeholder="多个分组用逗号分隔"></label>
     <div class="tags">${groups(v.db).map(g=>btn('groupTag',html(g),g,'active')).join('')}</div>
     <div class="dbinfo"><label>顺序　<input id="watchRank" type="number" min="0" max="9999" value="${Number(w.rank??500)}"></label>
     <small>越小越靠前</small><i></i><label><input id="watchPin" type="checkbox" ${w.pin?'checked':''}> 置顶</label></div>
     <p>隐藏只影响自选列表。休眠会停止跟踪并移出研判与回测，历史资料和分组保留。</p>
     <div role="alert" class="up"></div><div class="dbinfo">${btn('archive','休眠',code)}<i></i>${btn('directory','返回')}${btn('watchSave','保存自选',code,'primary')}</div></div>`)
   q('#watchAlias').focus()
 }
 const groupNames=s=>[...new Set(s.split(/[，,、]/).map(x=>x.trim()).filter(Boolean))]
 async function saveWatch(c,code){
   const {v,q}=c,db=v.db,box=q('.watchEditor'),err=q('.watchEditor [role=alert]')
   if(!box||box.dataset.busy||v.cut)return
   const rank=q('#watchRank')
   if(!rank.value||!rank.reportValidity()){err.textContent='请输入 0 至 9999 的整数';return}
   const body={scene:'invest',code,rev:db.watch?.[code]?.rev||0,groups:groupNames(q('#watchGroups').value),
     pin:q('#watchPin').checked,rank:Number(rank.value),alias:q('#watchAlias').value.trim()}
   box.dataset.busy='yes'
   try{
     const saved=await api('investWatch',body,c.zone)
     if(v.db!==db)return
     db.watch[code]=saved
     if(v.group&&!groups(db).includes(v.group))v.group=''
     if(c.active()){c.render();if(box.isConnected&&c.pop.open)directory(c)}
   }catch(e){err.textContent=e.message}
   finally{delete box.dataset.busy}
 }
 function watchStocks(v){
   return v.pool.filter(s=>!v.hidden.includes(s.code)&&
     (!v.live||!v.group||v.db.watch?.[s.code]?.groups.includes(v.group))&&
     (v.market==='全部'||(v.market==='港股')===s.code.endsWith('.HK')))
 }
 const marketOf=code=>code.endsWith('.HK')?'HK':'CN'
 const quoteInterval={CN:30000,HK:60000}
 function canQuote(c){
   const {v}=c
   return c.active()&&v.ready&&v.live&&!v.empty&&!v.full&&!v.cut&&v.page==='盯盘'&&!document.hidden
 }
 function pauseQuotes(v){
   const state=v?.quotes
   if(!state)return
   state.job?.cancel()
   state.job=null
   state.scope=''
 }
 // Bind the sequence to this view, including a round trip away and back to the same code.
 function bindQuotes(c){
   const {v}=c
   if(!canQuote(c)){pauseQuotes(v);return}
   const state=v.quotes??={prices:new Map(),errors:new Map(),sessions:{},until:{},due:{},failures:{}}
   const codes=watchStocks(v).map(s=>s.code)
   const scope=JSON.stringify([c.zone,v.code,v.group,v.market,codes])
   if(state.db!==v.db){
     // A new daily snapshot supersedes any provisional prices.
     state.prices.clear();state.errors.clear()
     state.db=v.db;state.scope=''
   }
   if(state.scope!==scope){
     pauseQuotes(v)
     state.scope=scope
     state.notice=''
   }
   return state
 }
 function quoteBar(c){
   const {v,btn}=c,state=v.quotes
   const codes=watchStocks(v).map(s=>s.code)
   if(!codes.length)return ''
   const markets=[...new Set(codes.map(marketOf))]
   const errors=codes.filter(x=>state.errors.has(x))
   const count=codes.filter(x=>state.prices.has(x)&&!state.errors.has(x)).length
   const sessions=markets.map(k=>(k==='CN'?'A ':'港 ')+(state.sessions[k]||'待查')).join(' · ')
   const status=state.notice||(errors.length?`${errors.length} 只未更新 · ${state.errors.get(errors[0])}`:
     markets.some(k=>state.sessions[k])?sessions:'仅发送当前自选列表代码')
   const retry=errors.length?btn('quoteRetry','重试','','accent','仅重试未更新的股票'):''
   const action=state.job?btn('quoteCancel','取消','','accent'):
     btn('quoteRefresh',retry?'刷新':'刷新报价','','accent','向腾讯证券和备用源新浪财经查询当前列表的股票代码')+retry
   return `<div>${action}${btn('quoteAuto',state.auto?'自动 · 开':'自动 · 关','',state.auto?'active':'',
     '本次窗口开启 · 仅在盯盘交易时段查询当前列表，A 股每 30 秒，港股每 60 秒，失败时延长间隔')}<i></i>
     <small>${state.job?'查询中':count+'/'+codes.length}</small></div>
     <div role="status"><small class="${errors.length?'accent':''}" title="${html(status)}">${html(status)}</small><i></i><small>延迟未知</small></div>`
 }
 function applyBatch(state,stocks,market,result,error,retry){
   let received=0
   for(const s of stocks){
     const code=s.code,item=result?.items.find(x=>x.code===code)
     const prior=state.prices.get(code)
     if(!item||item.at.slice(0,10)<last(s.bars).date||prior&&item.at<prior.at){
       state.errors.set(code,error||result?.reasons?.[code]||'缺失或时点过旧')
     }else{
       state.prices.set(code,item)
       state.errors.delete(code)
       received++
     }
   }
   // A manual retry or a suspended stock must not slow down healthy quotes.
   if(retry)return
   const failures=state.failures[market]=received?0:Math.min(4,(state.failures[market]||0)+1)
   state.due[market]=Date.now()+Math.min(300000,quoteInterval[market]*2**failures)
 }
 async function refreshQuotes(c,action='tick'){
   const {v}=c,state=bindQuotes(c)
   if(!state)return
   if(action==='quoteCancel'||action==='quoteAuto'&&state.auto){
     pauseQuotes(v);state.auto=false;state.notice='已停止'
     c.paintQuotes()
     return
   }
   if(action==='quoteAuto'){state.auto=true;c.paintQuotes()}
   const retry=action==='quoteRetry',manual=retry||action==='quoteRefresh',now=Date.now()
   if(state.job||!manual&&(!state.auto||c.pop.open||v.progress))return
   const list=watchStocks(v).filter(s=>!retry||state.errors.has(s.code))
   const markets=['CN','HK'].filter(k=>list.some(s=>marketOf(s.code)===k))
   const ready=markets.filter(k=>now>=(state.until[k]||0)&&(manual||now>=(state.due[k]||0)))
   if(!ready.length){
     if(manual&&markets.length)toast('报价间隔至少 5 秒，请稍后重试。')
     return
   }
   // The shared API has no abort signal. End the UI wait immediately and discard late replies.
   const job=state.job={},scope=state.scope
   const current=()=>state.job===job&&scope===state.scope&&state.db===v.db&&canQuote(c)&&v.code===c.s.code
   const stop=new Promise(resolve=>job.cancel=resolve)
   const request=async(op,body,ms)=>{
     let timer
     const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('报价查询超时')),ms)})
     try{return await Promise.race([api(op,{scene:'invest',...body},c.zone),timeout,stop])}
     finally{clearTimeout(timer)}
   }
   state.notice=''
   c.paintQuotes()
   try{
     if(!manual){
       const info=await request('investSources',{},3000)
       if(!current())return
       for(const k of ready){
         state.sessions[k]=info.sessions[k].label
         if(!info.sessions[k].active)state.due[k]=now+quoteInterval[k]
       }
     }
     await Promise.all(ready.map(async k=>{
       if(!manual&&state.due[k]>now)return
       const stocks=list.filter(s=>marketOf(s.code)===k)
       state.until[k]=Date.now()+5000
       if(!manual)state.due[k]=Date.now()+quoteInterval[k]
       let result,error
       try{result=await request('investQuotes',{codes:stocks.map(s=>s.code),monitor:true},14000)}
       catch(e){error=e.message}
       if(!current())return
       if(result)state.sessions[k]=result.session.label
       applyBatch(state,stocks,k,result,error,retry)
       c.paintQuotes(true)
       if(result?.batch)c.alerts?.poll(c,result.batch)
     }))
   }catch(e){
     if(current()){
       state.notice=e.message
       for(const k of ready)state.due[k]=now+quoteInterval[k]
     }
   }finally{
     if(state.job===job){
       const draw=current()
       state.job=null
       if(draw)c.paintQuotes()
     }
   }
 }
 async function sources(c){
   const field=c.q('#sourceInfo')
   if(!field)return
   if(field.textContent){field.textContent='';return}
   field.textContent='正在读取来源配置…'
   try{
     const x=await api('investSources',{scene:'invest'},c.zone)
     if(!c.active()||!field.isConnected)return
     field.innerHTML=`<p>${html(x.now.slice(0,16).replace('T',' '))} UTC+8　·　A 股 ${html(x.sessions.CN.label)}　·　港股 ${html(x.sessions.HK.label)}
       <br>报价　${html(x.quotes.join(' → '))} · ${html(x.delay)}　　目录　${html(x.directory.join(' → '))}
       <br>分时　${html(x.minutes.join('、'))} · 分钟 K 线按标的可用性提供，缺失时可粘贴 CSV。
       <br>交易日历 ${x.calendar.map(Number).join(' / ')}，按计划时段，不含临时调整或个股停牌。
       <br>未接入　${html(x.disabled.join('、'))}。报价来源按单只证券回退，具体时间以来源记录为准。</p>`
   }catch(e){if(field.isConnected)field.textContent=e.message}
 }
 async function capacity(c){
   const field=c.q('#dbcapacity')
   if(!field||field.dataset.busy)return
   field.dataset.busy='yes';field.textContent='正在核对归档大小与 PDF 指纹…'
   const mb=n=>(n/1e6).toFixed(2)
   try{
     const x=await api('investCapacity',{scene:'invest'},c.zone)
     if(c.active()&&field.isConnected)field.textContent=`V${x.version} · 数据 ${mb(x.size)} / ${mb(x.limit)} MB · ${x.files} 份原件 ${mb(x.attachments)} MB${x.size>x.limit?' · 超出备份容量':x.size>=x.limit*.9?' · 接近容量上限':' · 校验通过'}`
   }catch(e){if(c.active()&&field.isConnected)field.textContent=e.message}
   finally{delete field.dataset.busy}
 }
 async function sync(c,a,k){
   const {v,q}=c,d=v.db
   if(v.cut||v.progress||v.reviewBusy||v.reading){toast('请先退出回放或等待当前同步与分析完成。');return}
   const {code:focus,page,live}=v
   const request=v.syncSerial=(v.syncSerial||0)+1
   const current=()=>request===v.syncSerial&&c.active()&&v.db===d&&v.code===focus&&v.page===page&&v.live===live&&!v.cut
   const codes=a==='dataSync'?[...(d.stocks.length?d.stocks.map(s=>s.code):d.defaults),...d.benchmarks]:
     [a==='dataAdd'?q('#ticker').value.trim().toUpperCase():k]
   if(a==='archive'&&!confirm('归档 '+k+' 并重新计算当前股票池？历史记录保留。'))return
   const status=text=>{
     v.progress=text
     if(c.active()&&q('#dbstatus')){
       q('#dbstatus').textContent=text
       if(!q('[data-i="stopSync"]'))q('.collect').insertAdjacentHTML('beforeend',c.btn('stopSync','停止后续同步','','accent'))
     }
     if(c.active()&&q('footer [data-i="database"]'))q('footer [data-i="database"]').textContent='●　同步中'
   }
   const failures=[]
   const docs=get(c,'docs')!=='no'
   v.stopSync=false
   let data
   try{
     if(a==='archive'){
       status('正在归档…')
       data=await api('investArchive',{code:k},c.zone)
     }else{
       for(const [i,code] of codes.entries()){
         if(!current())return
         if(v.stopSync)break
         v.syncCode=code
         status('正在同步　'+code+'　'+(i+1)+' / '+codes.length)
         try{
           const r=await api('investSync',{code,full:a==='dataFull'||a==='dataRetry'},c.zone)
           if(!current())return
           if(!r.ok)failures.push(code+' '+r.warning)
           if(!v.stopSync&&docs&&!d.benchmarks.includes(code)&&(r.ok||r.day)){
             status('正在核对披露　'+code+'　'+(i+1)+' / '+codes.length)
             const detail=await api('investDisclose',{code,countsOnly:true},c.zone)
             if(detail.accounts===null||detail.notices===null)
               failures.push(code+' '+(detail.accounts===null?'财报':'')+(detail.notices===null?'公告':'')+'读取失败')
           }
         }catch(err){failures.push(code+' '+err.message)}
       }
       if(!current())return
       data=await api('investStore',{},c.zone)
     }
     if(!current())return
     const message=(v.stopSync?'本轮已停止。':'')+(failures.length?failures.join('；'):a==='archive'?'已归档':v.stopSync?'已保留完成的更新。':'已检查 '+codes.length+' 个标的'+(docs?'及公开披露。':'的日线。'))
     v.lastSync=message
     if(a==='dataSync'&&!v.stopSync&&tradingDay(Date.now()))set(c,'last',tradingDay(Date.now()))
     v.progress='';v.syncCode=''
     const first=v.empty
     const adding=a==='dataAdd'||a==='directoryAdd'
     if(v.live||v.empty)install(c,data,adding?codes[0]:null)
     else v.db=decorate(data)
     if(adding&&v.live&&data.stocks.some(x=>x.code===codes[0])){
       v.hidden=v.hidden.filter(x=>x!==codes[0]);v.group='';v.market='全部';c.persist?.()
     }
     if(first&&data.stocks.length)v.page='AI 投研'
     if(!c.active())return
     c.render()
     if(v.live&&!v.empty)c.alerts?.poll(c)
     if(a==='directoryAdd'&&q('#directoryNote')&&c.pop.open){
       if(data.stocks.some(x=>x.code===k))editWatch(c,k)
       else q('#directoryNote').textContent=message
     }else if(a==='archive'&&q('.watchEditor')&&c.pop.open)directory(c)
     else if(q('#dbstatus')&&c.pop.open)panel(c,message)
     else toast(message)
   }catch(err){
     if(current()){status(err.message);v.lastSync=err.message;toast(err.message)}
   }finally{
     if(v.syncSerial===request){
       v.progress='';v.syncCode=''
       if(c.active()){
         const button=q('footer [data-i="database"]')
         if(button)button.textContent='●　'+(c.zone?'练习区 · ':'')+'行情库'
         q('[data-i="stopSync"]')?.remove()
       }
     }
   }
 }
 function footer(c){
   const {v,btn,fmt,tone,signed,s}=c
   const current=freshness(v.db,s,v.cut)
   const info=v.cut?[]:v.db.indices.filter(i=>i.bars.length)
   const labels=info.map(x=>{
     const b=last(x.bars),n=pct(b.close,x.bars.at(-2)?.close)
     const item=freshness(v.db,x)
     return `<span title="${html(item.provider+' · '+item.day+' · '+item.state)}">${item.alert?'<b class="accent">! </b>':''}${html(x.name.replace('恒生科技指数','恒生科技'))}　<span class="${tone(n)}">${fmt(b.close)}　${signed(n)}</span></span>`
   })
   return `<footer>${btn('database','●　'+(c.zone?'练习区 · ':'')+(v.progress&&!v.cut?'同步中':'行情库'),'','accent','管理数据源和股票池')}<em></em>${labels.join('<em></em>')||'<i></i>'}<em></em><small>${v.cut?'回放 · ':current.alert?html(current.state)+' · ':''}${html(current.provider)}　${html(current.day||'—')}</small></footer>`
 }
 function observed(c,side){
   const {s,bars,fmt,colored,btn,compact}=c
   const a=bars.slice(-20),b=last(a),low=Math.min(...a.map(x=>x.low)),high=Math.max(...a.map(x=>x.high))
   const pos=(b.close-low)/(high-low||1)*100
   const items=[[5,'近 5 期'],[20,'近 20 期'],[60,'近 60 期']].map(([i,label])=>`<div><small>${label}</small><b>${colored(pct(b.close,bars.at(-i-1)?.close))}</b></div>`).join('')
   return `<section class="box observe ${side?'side':''}"><header>区间表现<i></i>${btn('database','行情库 ↗','','accent')}</header>
    <article><div class="obsrow">${items}</div><div class="range"><b style="left:${pos}%"></b></div>
    <div class="obsrow"><small>${fmt(low)}</small><small>近 ${a.length} 期价格区间</small><small>${fmt(high)}</small></div>
    ${side?`<h4>日线记录</h4>${a.slice(-9).reverse().map(x=>`<div class="obsrow"><small>${x.date.slice(5)}</small>${fmt(x.close)}<small>${compact(x.volume)}</small></div>`).join('')}<p>${html(freshness(c.v.db,s,c.v.cut).provider)} · ${s.currency}<br>不复权，成交量按股</p>`:''}</article></section>`
 }
 return {init,entry,panel,capacity,sources,sync,install,footer,observed,tick,tradingDay,freshness,stamp,
   groups,watchOrder,localMatches,directory,lookup,editWatch,groupNames,saveWatch,
   watchStocks,bindQuotes,pauseQuotes,refreshQuotes,quoteBar}
})()
if(typeof module!=='undefined')module.exports=InvestData
