'use strict'
const InvestPortfolio=(()=>{
 const M=typeof module!=='undefined'?require('./invest_market.js'):InvestMarket
 const Q=typeof module!=='undefined'?require('./invest_quant.js'):InvestQuant
 const {last,pct}=M
 const palette=['var(--a)','var(--ref)','#48b0bb','#ba8fdd','#dd8462','#789bd0','#7dba8e']
 function allocation(r){
   const nav=last(r.curve).nav*r.opt.capital
   const segments=r.holdings.slice(0,6).map((h,i)=>({name:h.s.name,weight:h.weight,color:palette[i],code:h.s.code}))
   if(r.holdings.length>6)segments.push({name:'其他持仓',color:palette[6],weight:r.holdings.slice(6).reduce((s,h)=>s+h.weight,0)})
   segments.push({name:'现金',weight:r.cash/nav*100,color:'#505868'})
   return segments
 }
 function risk(c,r){
   let acc=0
   const segments=allocation(r)
   const colors=segments.map(s=>{
     const from=acc;acc+=s.weight
     return s.color+' '+from+'% '+acc+'%'
   }).join(',')
   const max=r.holdings[0]?.weight||0
   return `<header><strong>仓位分布</strong><i></i><small>${r.opt.unit==='CNY'?'A 股':'港股'} · 单市场</small></header>
    <div class="donut" style="background:conic-gradient(${colors})"><div><strong>${c.fmt(100-last(segments).weight,1)}%</strong><small>权益仓位</small></div></div>
    <div class="weightsList">${segments.map(x=>{
      const row=`<b style="background:${x.color}"></b>${html(x.name)}<i></i>${c.fmt(x.weight)}%`
      return x.code?c.btn('select',row,x.code):`<div>${row}</div>`
    }).join('')}</div>
    <div class="limit"><small>最大单股　${c.fmt(max)}%　/　调仓目标上限　${r.opt.cap}%</small>
     <div><b style="width:${Math.min(100,max/r.opt.cap*100)}%"></b></div>
     ${max>r.opt.cap+.005?'<small class="accent">持仓随价格漂移，现已高于目标上限。</small>':''}</div>`
 }
 function review(c){
   const tasks=S.tasks.filter(t=>t.scene==='invest'&&progress(t)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
   return `<header><strong>待复查</strong><i></i>${c.btn('tasks','全部任务 ↗','','accent')}</header><div class="duelist">${tasks.map(t=>c.btn('note',`<small class="${t.due&&t.due<=S.today?'accent':''}">${html(t.due||'未定日期')}</small>${html(t.title)}`,t.id)).join('')||'<p class="dim">暂无待复查的投资任务</p>'}${c.btn('draft','＋　新建组合复盘','','accent')}</div>`
 }
 const masked=(c,n,places=2)=>c.v.work.mask?'••••••':c.fmt(n,places)
 function positions(c,r){
   return `<div class="scroll"><table><thead><tr>${['标的','模拟份额','收盘价','当日涨跌','市值','仓位',''].map(s=>'<th>'+s+'</th>').join('')}</tr></thead>
    <tbody>${r.holdings.map(({s,units,close,amount,weight})=>`<tr>
    <td>${c.btn('select',c.badge(s)+`<span>${html(s.name)}<small>${s.code}</small></span>`,s.code,'position')}</td>
    <td>${masked(c,units)}</td><td>${c.fmt(close)}</td><td>${c.colored(pct(close,s.bars.at(-2)?.close))}</td>
    <td>${masked(c,amount)}</td><td>${c.fmt(weight)}%</td><td>${c.btn('holding','研究 ↗',s.code,'accent')}</td></tr>`).join('')}</tbody></table></div>`
 }
 function simulation(c){
   const q=Q.state(c),r=q.result
   if(!r)return `<main class="empty">${c.btn('bkEnter','个人账户','','primary')}<h3>暂时没有可用的模拟组合</h3>${html(q.error)}${c.btn('page','前往量化调整参数','量化','primary')}</main>`
   const end=last(r.curve),nav=end.nav*r.opt.capital
   const stats=[['模拟总资产 · '+r.opt.unit,masked(c,nav)],['可用现金',masked(c,r.cash)],['当日收益',c.colored(pct(end.nav,r.curve.at(-2).nav))],['累计收益',c.colored(pct(end.nav,1))],['最大回撤',c.colored(r.drawdown)]]
   return `<main class="split portfolio"><section class="account"><header><strong>模拟组合</strong>${c.btn('bkEnter','个人账户','','primary')}<span class="tag">多因子轮动 · v${q.version}</span><i></i><small>${end.date} 收盘</small>${c.btn('mask',c.v.work.mask?'显示金额':'隐藏金额','','accent')}${c.btn('page','调整策略 ↗','量化')}</header>
    <div class="stats">${stats.map(([k,n])=>`<div><small>${k}</small><strong>${n}</strong></div>`).join('')}</div>
    ${Q.chart(c,r)}<header><strong>期末持仓</strong><span class="tag">${r.holdings.length} 只</span><i></i><small>基于回测 · 小数份额 · ${r.opt.unit}</small></header>
    ${positions(c,r)}</section>
    <aside class="risk scroll">${risk(c,r)}${review(c)}</aside></main>`
 }
 // All private state is scoped to the in-memory view. Never attach it to public work, prefs or tasks.
 const books=new WeakMap()
 const kinds={initial:'期初现金',opening:'期初持仓',deposit:'入金',withdraw:'出金',buy:'买入',sell:'卖出',fee:'费用',refund:'退费',dividend:'现金分红',split:'拆并股',void:'冲销'}
 const columns={at:'日期或时间 *',time:'独立时间列',kind:'类型 *',code:'证券代码',qty:'股数',price:'单价',fee:'费用',amount:'金额 / 税前分红',tax:'股息税',old:'原股数',new:'新股数',reference:'成交编号'}
 const selected=b=>b.accounts?.find(x=>x.id===b.account)
 const field=(id,label,value='',type='text',extra='')=>`<label>${label}<input autocomplete="off" spellcheck="false" id="bk${id}" type="${type}" value="${html(value)}" ${extra}></label>`
 const opts=(pairs,chosen)=>pairs.map(([k,v])=>`<option value="${html(k)}" ${String(chosen)===String(k)?'selected':''}>${html(v)}</option>`).join('')
 const value=(c,id)=>c.q('#bk'+id)?.value||''
 const current=(c,b)=>books.get(c.v)===b&&c.active()&&c.v.page==='组合'
 const request=(c,b,name,extra={})=>api('investLedger'+name,{scene:'invest',token:b.token,rev:b.rev,account:b.account,...extra},c.zone)
 function leave(v){
   const b=books.get(v)
   if(!b)return
   books.delete(v);clearTimeout(b.timer)
   b.dispose?.()
   if(b.token)request(b.ctx,b,'Lock').catch(()=>{})
 }
 function reset(c){
   leave(c.v)
   if(c.active()&&c.v.page==='组合'){books.set(c.v,{ctx:c});c.render()}
 }
 function clearForm(c,b){
   b.dispose?.()
   delete b.dispose;delete b.csv;delete b.edit;delete b.permit;delete b.mapping
 }
 function form(c,b,title,body){
   c.dialog(title,'<div class="bookForm">'+body+'<p class="up" role="alert"></p></div>')
   if(b.dispose)return
   function clear(){
     if(!c.pop.open&&c.q('.bookForm'))c.pop.replaceChildren()
     c.pop.removeEventListener('close',close)
   }
   function close(){if(!c.pop.open)clearForm(c,b)}
   c.pop.addEventListener('close',close)
   b.dispose=()=>{if(c.q('.bookForm')&&c.pop.open)c.pop.close();clear()}
 }
 function header(c,b){
   return `<header class="bookHead"><strong>个人账户</strong><span class="tag">${c.zone?'练习区':'本机'} · ${b.token?'已解锁':'加密'}</span><i></i>${b.token?c.btn('bkLock','锁定','','accent'):''}${c.v.empty?c.btn('page','返回行情库','盯盘'):c.btn('bkSim','模拟组合 →')}</header>`
 }
 function view(c){
   const b=books.get(c.v)
   if(!b)return simulation(c)
   const a=selected(b)
   let body
   if(!b.token)body=`<div class="bookStart"><small>PRIVATE　 /　 PORTFOLIO</small><h2>个人投资账本</h2><p>按人民币、港币分别记账。持仓不会自动加入自选或发送给模型。<br>离开组合、隐藏页面或解锁满五分钟后自动锁定。</p>${c.btn('bkStart','打开本机账本','','primary')}</div>`
   else if(!a)body=`<div class="bookStart"><small>01　 /　 ACCOUNT</small><h2>建立第一个子账户</h2><p>只需别名和结算币种。无需券商账号、交易密码或授权。</p>${c.btn('bkNew','新建账户','','primary')}</div>`
   else body=workspace(c,b,a)
   return `<main class="personal">${header(c,b)}${body}</main>`
 }
 function workspace(c,b,a){
   const balance=a.balance
   return `<div class="scroll bookBody"><div class="bookBar">
   <select id="bkAccount" aria-label="切换账户">${opts(b.accounts.map((x,i)=>[x.id,(b.hidden?'账户 '+(i+1):x.alias)+' · '+x.currency]),a.id)}</select>
   ${c.btn('bkNew','＋ 账户')}<i></i>${c.btn('bkHide',b.hidden?'显示明细':'隐藏金额','','accent')}
   ${b.hidden?'':c.btn('bkCsv','导入 CSV')+c.btn('bkManual','＋ 记一笔','','primary')}</div>
   ${b.hidden?'<div class="bookStart"><h2>••••••</h2><p>金额、持仓和流水已隐藏</p></div>':`<div class="stats">${[['现金',balance.cash],['期初资产',balance.initial],['净入金',balance.net],['已实现',balance.realized],['累计费用',balance.fees]].map(([s,n])=>`<div><small>${s}</small><strong>${n}</strong></div>`).join('')}</div>
   ${currencies(c,b,a)}${history(c,a)}`}</div>`
 }
 function currencies(c,b,a){
   if(!b.cash)return ''
   const {totals,converted,rate}=b.cash
   return `<div class="bookFX"><div><small>全账户现金</small> ${Object.entries(totals).map(([key,n])=>key+' '+n).join('　')}</div>
   <div><small>折合人民币</small> ${converted??'缺汇率，暂不合计'}</div>
   <div><small>每港元</small> ${rate?rate.value+' · '+rate.at:'暂无 7 日内汇率'}</div>${c.btn('bkFX','汇率记录','','accent')}
   <div><small>本账户税后分红 / 股息税</small> ${a.balance.dividends} / ${a.balance.tax}</div></div>`
 }
 function timeField(at){
   return field('at','北京时间',at?.replace(' ','T')||new Date(Date.now()+28800000).toISOString().slice(0,19),'datetime-local','step="1"')
 }
 const timeInput=c=>value(c,'at').replace('T',' ')+(value(c,'at').length===16?':00':'')
 function history(c,a){
   const past=new Set(a.entries.map(e=>e.replaces))
   return `<header><strong>流水与版本</strong><i></i><small>${a.currency} · 北京时间 · 按录入倒序</small></header>
   <div class="scroll"><table><thead><tr>${['交易时间','业务','标的','股数','单价 / 金额','费用','状态',''].map(s=>'<th>'+s+'</th>').join('')}</tr></thead><tbody>
   ${a.entries.slice().reverse().map(e=>`<tr class="${past.has(e.id)?'dim':''}"><td>${html(e.at)}</td><td>${kinds[e.kind]} <small>#${e.order} v${e.version}${e.line?' · CSV '+e.line+' 行':''}</small></td>
   <td>${html(e.code||'—')}</td><td>${html(e.old?e.old+' → '+e.new:e.qty||'—')}</td><td>${html(e.price||e.amount||'—')}</td><td>${html(e.tax?'税 '+e.tax:e.fee||'—')}</td>
   <td>${past.has(e.id)?'已替换':e.kind==='void'?'已冲销':'生效'}</td><td>${past.has(e.id)||e.kind==='void'?'':c.btn('bkManual','更正',e.id,'accent')+c.btn('bkVoid','冲销',e.id)}</td></tr>`).join('')}</tbody></table></div>
   ${a.entries.length?'':'<p class="empty">先录入期初现金或期初持仓，也可以从券商 CSV 开始。</p>'}`
 }
 function manual(c,b,k){
   const e=selected(b).entries.find(x=>x.id===k)||{}
   b.edit=k
   form(c,b,k?'更正 · 保留原版本':'新增流水 · '+selected(b).currency,`<div class="bookFields">
   <label>类型<select id="bkKind">${opts(Object.entries(kinds).filter(([k])=>k!=='void'),e.kind||'initial')}</select></label>
   ${timeField(e.at)}
   <div id="bkSecurity">${field('code','证券代码',e.code,'text','placeholder="600519.SH 或 00700.HK"')}</div>
   <div id="bkCash">${field('amount','金额 / 税前分红总额',e.amount)}</div>
   <div id="bkDividend">${field('tax','股息税',e.tax||'0')}</div>
   <div id="bkSplit">${field('old','拆并前总股数',e.old)}${field('new','拆并后总股数',e.new)}</div>
   <div id="bkStock">${field('qty','股数',e.qty)}${field('price','单价 / 期初单位成本',e.price)}${field('fee','费用',e.fee||'0')}</div></div>
   <p>金额均填正数，方向由业务决定。保存后重放该账户全部交易。</p>${c.btn('bkSave',k?'确认更正':'确认入账','','primary')}`)
   const toggle=()=>{
     const kind=value(c,'Kind'),stock=['opening','buy','sell'].includes(kind)
     c.q('#bkStock').hidden=!stock;c.q('#bkCash').hidden=stock||kind==='split'
     c.q('#bkSecurity').hidden=!stock&&kind!=='dividend'&&kind!=='split'
     c.q('#bkDividend').hidden=kind!=='dividend';c.q('#bkSplit').hidden=kind!=='split'
   }
   c.q('#bkKind').onchange=toggle;toggle()
 }
 function mapping(c,b){
   const {header,mapping}=b.mapping
   form(c,b,'匹配券商列',`<p>请核对方向、币种和总费用。成交编号仅用于本账户同日查重。无编号时按相同流水在本文件的出现次数匹配，跨文件不同成交可能被归为重复。</p>
   <div class="bookFields">${Object.entries(columns).map(([k,title])=>`<label>${title}<select id="bkMap${k}">${opts([[-1,'忽略'],...header.map((h,i)=>[i,(i+1)+' · '+h])],mapping[k])}</select></label>`).join('')}</div>
   <p>缺费用按 0，缺时刻按当日零时。卖出数量填正数。</p>${c.btn('bkPreview','预览差异','','primary')}`)
 }
 function reconcile(c,b,r){
   b.permit=r.permit
   form(c,b,'确认导入 · '+selected(b).currency,`<p>待新增 ${r.added}　重复 ${r.rows.filter(x=>x.status==='重复').length}　错误 ${r.rows.filter(x=>x.error).length}。${r.rows.some(x=>x.inferred)?'含无成交编号流水，请核对重复项。':''}</p>
   ${r.diff.length?'<table><thead><tr><th>对账项</th><th>当前</th><th>导入后</th></tr></thead><tbody>'+r.diff.map(line=>'<tr>'+line.map(x=>'<td>'+html(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>':''}
   <div class="bookLines scroll">${r.rows.map(x=>`<p class="${x.error?'up':''}">第 ${x.line} 行 · ${x.status}　${x.item?html([x.item.at,kinds[x.item.kind],x.item.code,x.item.qty,x.item.old&&x.item.old+' → '+x.item.new,x.item.tax&&'股息税 '+x.item.tax,x.item.price||x.item.amount,x.item.fee&&'费用 '+x.item.fee].filter(Boolean).join(' ')):''} ${html(x.error)}</p>`).join('')}</div>
   ${c.btn('bkMap','返回映射')} ${r.permit?c.btn('bkConfirm','确认入账','','primary'):'<small>未写入任何流水</small>'}`)
 }
 function bind(c){
   const b=books.get(c.v),el=c.q('#bkAccount')
   if(b&&el)el.onchange=()=>{b.account=el.value;c.render()}
 }
 async function handle(c,b,a,k){
   const ask=async(name,args)=>{
     const modal=c.q('.bookForm')
     const r=await request(c,b,name,args)
     if(!current(c,b)||modal&&(!c.pop.open||modal!==c.q('.bookForm'))){
       if(r.token)request(c,r,'Lock').catch(()=>{})
       throw Error('已关闭操作，请重新解锁后核对最新账目。')
     }
     return r
   }
   let r
   switch(a){
   case 'bkStart':{
     const {exists}=await ask('Status')
     b.create=!exists
     form(c,b,exists?'解锁本机账本':'首次创建加密账本',field('Password','独立长口令','','password','maxlength="128"')+
       (exists?'':field('Repeat','再次输入','','password','maxlength="128"'))+
       '<p>12 至 128 位。请勿使用交易密码。口令丢失后，备份也无法找回账目。</p>'+c.btn('bkOpen',exists?'解锁':'创建并解锁','','primary'))
     return
   }
   case 'bkOpen':{
     const password=value(c,'Password')
     if(b.create&&value(c,'Repeat')!==password)throw Error('两次口令不一致。')
     c.q('#bkPassword').value='';if(b.create)c.q('#bkRepeat').value=''
     r=await ask('Open',{password,create:b.create})
     b.timer=setTimeout(()=>{if(current(c,b))reset(c)},r.ttl*1000)
     b.hidden=true;b.token=r.token;b.account=r.accounts[0]?.id
     break
   }
   case 'bkNew':return form(c,b,'新建子账户',field('Alias','本机别名','','text','maxlength="24" placeholder="例如 长期投资"')+
     '<label>结算币种<select id="bkUnit"><option>CNY</option><option>HKD</option></select></label><p>同一券商的人民币和港币请分别建账。</p>'+c.btn('bkCreate','确认创建','','primary'))
   case 'bkCreate':
     r=await ask('Account',{alias:value(c,'Alias'),currency:value(c,'Unit')})
     b.account=r.accounts.at(-1).id;b.hidden=false;break
   case 'bkHide':b.hidden=!b.hidden;c.render();return
   case 'bkFX':
     return form(c,b,'汇率 · HKD → CNY',`<div class="bookFields">${field('Rate','1 港元折合人民币')}${timeField()}</div>
       <p>手工核对后录入。只使用折算时点之前 7 日内的最新记录。同一时点再次录入会替代旧值，保留历史。</p>
       ${c.btn('bkRate','保存汇率','','primary')}<div class="bookLines scroll">${b.rates.slice().reverse().map(r=>`<p>${r.at}　${r.value} <small>录入 ${r.recorded}</small></p>`).join('')}</div>`)
   case 'bkRate':r=await ask('Rate',{at:timeInput(c),value:value(c,'Rate')});break
   case 'bkManual':return manual(c,b,k)
   case 'bkVoid':return form(c,b,'确认冲销',`<p>原记录保留，重新计算之后所有余额和成本。</p>${c.btn('bkReverse','确认冲销',k,'primary')}`)
   case 'bkReverse':case 'bkSave':{
     const row=a==='bkReverse'?{kind:'void',replaces:k}:{kind:value(c,'Kind'),...Object.fromEntries(['at','code','qty','price','fee','amount','tax','old','new'].map(key=>[key,value(c,key).trim()]))}
     if(a==='bkSave'){
       row.at=timeInput(c)
       row.code=row.code.toUpperCase()
       if(b.edit)row.replaces=b.edit
     }
     r=await ask('Post',{entries:[row]});break
   }
   case 'bkCsv':
     return form(c,b,'仅在本机读取 · '+selected(b).currency,'<p>请先删除姓名、账号和无关列。最多 1000 行、200 KB。需要日期、类型以及相应的金额或成交信息。</p><input id="bkFile" type="file" accept=".csv,text/csv"><label>编码<select id="bkEncoding"><option>UTF-8</option><option>GB18030</option></select></label>'+c.btn('bkRead','读取表头','','primary'))
   case 'bkRead':{
     const file=c.q('#bkFile').files[0],modal=c.q('.bookForm')
     if(!file||file.size>204800)throw Error('请选择 200 KB 内的 CSV。')
     const decoder=new TextDecoder(value(c,'Encoding'))
     const raw=decoder.decode(await file.arrayBuffer())
     if(!current(c,b)||!c.pop.open||modal!==c.q('.bookForm'))return
     b.csv=raw;b.mapping=await ask('Columns',{csv:raw})
     return mapping(c,b)
   }
   case 'bkMap':return mapping(c,b)
   case 'bkPreview':
     b.mapping.mapping=Object.fromEntries(Object.keys(columns).map(key=>[key,Number(value(c,'Map'+key))]))
     return reconcile(c,b,await ask('Preview',{csv:b.csv,mapping:b.mapping.mapping}))
   case 'bkConfirm':
     r=await ask('Import',{csv:b.csv,mapping:b.mapping.mapping,permit:b.permit});break
   default:return
   }
   clearForm(c,b);b.accounts=r.accounts;b.rev=r.rev;b.cash=r.cash;b.rates=r.rates;c.render()
 }
 function personal(c,a,k){
   if(a==='bkEnter'){books.set(c.v,{ctx:c});c.go('组合');return}
   const b=books.get(c.v)
   if(!b)return
   if(a==='bkSim'){leave(c.v);c.render();return}
   if(a==='bkLock'){reset(c);return}
   if(b.busy)return
   b.busy=true
   handle(c,b,a,k).catch(e=>{
     if(!current(c,b))return
     const error=c.q('.bookForm [role=alert]')
     if(error&&c.pop.open)error.textContent=e.message
     else toast(e.message)
   }).finally(()=>{b.busy=false})
 }
 function action(c,a,k){
   if(a.startsWith('bk')){personal(c,a,k);return true}
   if(a==='mask'){c.v.work.mask=!c.v.work.mask;c.render();return true}
   if(a==='holding'){c.v.code=k;c.v.offset=0;c.go('研究');return true}
   return false
 }
 function memo(c){
   if(books.has(c.v))return {}
   const r=Q.state(c).result
   if(!r)return {}
   const end=last(r.curve)
   return {title:'组合复盘',portfolio:true,date:end.date,question:'组合的超额收益是否稳定？集中度和调仓成本如何影响结论？',
     source:c.source()+' · 模拟组合',
     evidence:`${c.source()} · ${r.opt.unit} 模拟组合 · ${r.curve[0].date} 至 ${end.date}。回看 ${r.opt.span} 日，每 ${r.opt.step} 日调仓，动量权重 ${r.opt.weight}%，持仓上限 ${r.opt.hold} 只，目标单股上限 ${r.opt.cap}%，单边成本 ${r.opt.cost} bp。累计收益 ${c.signed(pct(end.nav,1))}，等权基准 ${c.signed(pct(end.benchmark,1))}，最大回撤 ${c.signed(r.drawdown)}，样本外超额 ${c.signed(r.excess,' 个百分点')}。仅为历史模拟，未模拟实际交易限制。`}
 }
 return {allocation,view,action,memo,bind,leave,privateView:v=>books.has(v)}
})()
if(typeof module!=='undefined')module.exports=InvestPortfolio
else Invest.register('组合',InvestPortfolio)
