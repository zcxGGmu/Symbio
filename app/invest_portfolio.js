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
   const paper=c.v.live?c.btn('paperOpen','模拟账户','','accent'):''
   const q=Q.state(c),r=q.result
   if(!r)return `<main class="empty">${c.btn('bkEnter','个人账户','','primary')}${paper}<h3>暂时没有可用的模拟组合</h3>${html(q.error)}${c.btn('page','前往量化调整参数','量化','primary')}</main>`
   const end=last(r.curve),nav=end.nav*r.opt.capital
   const stats=[['模拟总资产 · '+r.opt.unit,masked(c,nav)],['可用现金',masked(c,r.cash)],['当日收益',c.colored(pct(end.nav,r.curve.at(-2).nav))],['累计收益',c.colored(pct(end.nav,1))],['最大回撤',c.colored(r.drawdown)]]
   return `<main class="split portfolio"><section class="account"><header><strong>模拟组合</strong>${paper}${c.btn('bkEnter','个人账户','','primary')}<span class="tag">多因子轮动 · v${q.version}</span><i></i><small>${end.date} 收盘</small>${c.btn('mask',c.v.work.mask?'显示金额':'隐藏金额','','accent')}${c.btn('page','调整策略 ↗','量化')}</header>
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
   delete b.dispose;delete b.edition;delete b.draft;delete b.ref;delete b.editIdea;delete b.paper;delete b.ticket;delete b.csv;delete b.edit;delete b.permit;delete b.mapping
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
 const focusNames={news:'本机资讯',event:'公开披露',report:'财报摘要',signal:'异动提醒',gap:'资料缺口',task:'任务复查',idea:'判断复查'}
 function sources(items){
   return items.map(x=>`<section><b>${html([x.id,x.title,x.source,x.date,x.evidence?.precision==='date'?'':x.time].filter(Boolean).join('　'))}</b>
     <p>${html(x.text||x.due)} ${html(x.formula)}</p>
     ${x.page?`<small>PDF 第 ${Number(x.page)} 页 · 字符 ${Number(x.offset)} · ${x.ocr?'OCR · ':''}${html(x.digest)}</small>`:''}
     ${x.evidence?`<small>披露 v${Number(x.evidence.revision)} · 可见于 ${html(x.evidence.visible)}<br>${html(x.evidence.version)}</small>`:''}
     ${x.inputs||x.bars?`<details><summary>计算原始输入</summary><pre>${html(JSON.stringify(x.inputs||x.bars,null,2))}</pre></details>`:''}</section>`).join('')
 }

 function impactPath(c,x,history=-1){
   const p=x.path
   if(!p)return ''
   const e=x.evidence[0],a=x.answer
   const plan=p.scenarios[p.topic],date=e.evidence.published?.replace('T',' ')||'发布日期未知'
   const url=e.url&&/^https:\/\/[a-zA-Z0-9.-]+\//.test(e.url)?`<a href="${html(e.url)}" target="_blank" rel="noreferrer noopener">来源原文 ↗</a>`:''
   const issue=i=>`<div><small>初始买入逻辑　·　${html(i.at.slice(0,10))}　/　当前 v${i.version}</small><b>${html(i.initial)}</b></div>`
   const proof=(f,i)=>`<div class="bkEventProof">
     <small>${html(f.at.slice(0,10))}　/　${html(f.topic)}　·　${html(x.code)}　·　核对本人条件</small>
     <p><b class="vrBadge ${checkTone(f.state)}">${html(f.state)}</b>　${html(f.reason)}</p>
     ${f.counter?`<p class="vrCounter">反向证据　${html(f.counter)}</p>`:''}
     ${f.refs.map((r,j)=>`<div>${c.btn('bkImpactPage','第 '+Number(r.page)+' 页 ↗',history+'/'+x.id+'/'+i+'/'+j,'accent')} ${html(r.title)}　<small>${html(r.source)} · ${html(r.digest.slice(0,12))}</small></div>`).join('')}
     ${history<0?c.btn('bkImpactCheck','核对原话与逻辑版本 ↗',f.check,'accent'):''}
     <details><summary>原话、行号与版本</summary>${f.refs.map(r=>`<p>${html(r.text)}<br><small>${html(r.code)}　第 ${Number(r.page)} 页　行 ${Number(r.line)}<br>${html(r.digest)}<br>${html(r.version)}</small></p>`).join('')}</details>
   </div>`
   return `<div class="bkImpact">
    <div class="bkImpactTop"><b>事件影响　/　${html(p.topic)}</b><i></i><small>${html(x.association||'本股材料')} · 待核实</small></div>
    <div class="bkImpactIntro"><small>${html(date)}　/　${html(e.source)}　·　v${e.evidence.revision}</small>
      <b>${html(e.title)}</b>${x.wire?`<p>${html(e.text||'仅有标题，不判断正文。')}</p>`:''}
      <div>${url} ${history<0&&e.evidence.visible?c.btn('bkEventTime','锁定并看公开时间线 ↗',x.id,'accent'):''}</div>
      <details><summary>本机收录与版本</summary><small>${html(e.evidence.visible)}<br>${html(p.version)}</small></details>
    </div>
    ${p.ideas.map(issue).join('')}
    <div class="bkImpactGrid"><div><small>待验证路径</small><b>${html(plan[0])}</b></div><div><small>下一步查什么</small><b>${html(plan[1])}</b></div><div><small>竞争解释</small><b>${html(plan[2])}</b></div></div>
    ${a?.path?`<div class="vrAI"><b>✦　AI 核查顺序 ${Number(a.rank)}　·　${html(a.path)}　/　${html(p.scenarios[a.topic]?.[0])}</b>
     <p>${html(a.question)}<br>反证　${html(a.counter)}</p><small>仅依据匿名事件分类。引用 ${html(a.ref)} → ${html(p.version.slice(0,12))}</small>
     ${history<0?c.btn('bkEdition','当时依据 ↗',x.edition,'accent'):''}</div>`:''}
    ${p.proofs.length?`<small>本股同主题原页 · 与市场线索分开核验，不能据此认定因果</small>${p.proofs.map(proof).join('')}`:
        '<p>尚无匹配的本股原页证据，影响方向未知。</p>'}
    ${p.others?.length?`<div class="bkImpactPeers"><small>同一资讯 · 各股独立核对</small>${p.others.map(o=>{
      const text=html(o.code)+'　'+(o.proofs?o.proofs+' 组原页':'缺本股依据')
      return history<0?c.btn('bkImpactPeer',text+' ↗',o.card,'active'):text
    }).join('　')}</div>`:''}</div>`
 }
 function focusProof(c,b,row){
   const a=row.analysis
   const held=row.holdings.map(r=>{
     const account=b.accounts.find(x=>x.id===r.account)
     const ids=new Set(r.refs)
     return `<p>${html(account.alias)}　${account.entries.filter(x=>ids.has(x.id)).map(x=>html('#'+x.order+' v'+x.version+' '+x.at+' '+kinds[x.kind])).join('<br>')}</p>`
   }).join('')
   return `<div class="bkSources">${row.path?`<details><summary>为什么排在这里</summary>${html(row.reasons.join(' · '))}</details>`:`<p>${html(row.reasons.join(' · '))}</p>`}
     ${impactPath(c,row)}
     ${row.copies?.length?`<details><summary>同题合并 · ${row.copies.length} 条</summary>${sources(row.copies)}</details>`:''}
     ${(row.theses||[]).map(x=>`<div class="bkThesis"><small>本人判断 v${x.version} · 复查 ${html(x.due)}</small><b>　${html(x.logic)}</b>
       <p class="accent">${html(x.comparison||[x.status,x.trigger].filter(Boolean).join(' · '))}</p>
       <p>观察　${html(x.measure)}<br>失效　${html(x.failure)}<br>竞争解释　${html(x.alternative||'见原始判断')}</p>
       ${c.btn('bkReadIdea','查看原始判断',x.id+'/'+x.version,'accent')}</div>`).join('')}
     ${dailyDetail(c,row)}
     ${held?`<details><summary>持仓依据 · 当前有效流水</summary>${held}</details>`:''}
     ${row.tasks.map(x=>`<p>${html(x.title)} · 任务 v${Number(x.rev)} · ${html(x.due||'未定日期')}</p>`).join('')}
     ${sources(row.evidence)}
     ${row.url?`<p><a rel="noopener noreferrer" target="_blank" href="${html(row.url)}">公开 PDF ↗</a> · 打开将访问披露网站</p>`:''}
     ${row.file?`<small>本机原件 · ${html(row.file.digest)}</small>${c.btn('bkPaper','查看原件',row.id,'accent')}`:row.url?'<p>只有披露索引，未核对正文。</p>':''}
     ${a?`<h3>已有 AI 核验 · 待核实</h3>${['hypothesis','counter','test'].map(key=>`<p>${html(a.result[key].text)}　${html(a.result[key].refs.join('、'))}</p>`).join('')}${sources(a.items)}`:''}
   </div>`
 }
 function highlights(f){
   const first=f.checks?.[0]
   const daily=f.items.filter(x=>(!f.highlights||f.highlights.includes(x.id))&&x.code!==first?.code)
   const alerts=first?[{id:first.id,code:first.code,check:true,title:first.idea.topic+' · '+first.state+'待复核'}]:[]
   if(f.retro?.attention)alerts.push({retro:true,id:'month',code:'跨日再现',title:f.retro.attention})
   return alerts.concat(daily).slice(0,3)
 }
 function dailyTools(c,f){
   if(!f.counts)return ''
   const n=f.counts
   return `<div class="bkDaily"><div><b>今日优先核查</b>　持仓 ${n.holdings}　自选 ${n.watch}　到期 ${n.due}　缺口 ${n.gaps}
     <small>${f.status} · 今日已占 ${f.used} / ${f.prefs.limit} 条 · 来源过滤 ${f.filtered} 条${f.blocked?' · '+f.blocked+' 次待核对或失败，请查看记录':''}</small></div>
     <i></i>${f.retro?c.btn('bkRetro','月报 · '+f.retro.repeated+' 组跨日再现','month','accent',f.retro.focus):''}${c.btn('bkOpenChecks','逻辑复核　'+(f.checks?.length||0),'','active')}${c.btn('bkBudget','阅读设置')}${c.btn('bkArchive','研读记录')}
     ${f.batch.length?c.btn('bkDailyPreview','✦ 预览 '+f.batch.length+' 条','','primary'):''}</div>`
 }
 function dailyDetail(c,row){
   const a=row.answer,p=row.public
   return `${row.status?`<p><span class="tag">${html(row.status)}</span>　${html(row.topics?.join(' · '))}</p>`:''}
     ${a&&!a.path?`<div class="bkThesis"><small>AI 排序 ${a.rank} · ${a.ref} · ${html(a.topic)} · 核验问题</small>
       <p>${html(a.question)}<br>反证　${html(a.counter)}</p>${c.btn('bkEdition','当时依据 ↗',row.edition,'accent')}</div>`:''}
     ${p?`<div class="bkThesis"><small>复用公开简报 · ${html(p.brief)} · ${html(p.finding.refs.join('、'))}</small>
       <p>${html(p.finding.fact)}<br>待核推断　${html(p.finding.why)}<br>${html(p.finding.question)}</p></div>`:''}
     ${row.metrics?`<section><b>同币种、同期累计对照</b>
       ${Object.entries(row.metrics).map(([name,m])=>`<p>${html(name)}　${m.previous==null?'缺可比同期':html(m.priorTerm+'　'+m.previous)} → ${html(m.term+'　'+m.current+' 亿 '+m.unit)}
       <br><small>${html(m.hits.join(' · ')||'未观察到所列变化')} · 本期与上年同期原值直接比较</small></p>`).join('')}
       <small>第三方摘要，需核对原表和财务附注。未自动改变本人判断。</small></section>`:''}
     ${row.spans?.length?`<details><summary>原文节选 · ${row.spans.length} 段</summary>${sources(row.spans)}
       ${row.spans.map(s=>c.btn('bkSpan','核对第 '+Number(s.page)+' 页',row.id+'/'+s.page,'accent')).join('')}</details>`:''}`
 }
 function dailyOptions(c,b){
   const f=b.focus,p=f.prefs
   const checks=(label,keys,values,prefix)=>`<p>${label}</p><div class="bkChecks">${keys.map((k,i)=>`<label><input type="checkbox" id="bk${prefix}${i}" ${values.includes(k)?'checked':''}>${focusNames[k]||html(k)}</label>`).join('')}</div>`
   form(c,b,'每日个人简报 · 阅读设置',field('Limit','每日新增匿名研读条数 · 0 至 8',p.limit,'number','min="0" max="8"')+
     checks('纳入简报的材料来源',['event','report','signal','news'],p.sources,'Scope')+
     checks('优先主题 · 仅在本机排序',f.topics,p.topics,'Priority')+
     '<p>按北京时间计数。到期复查和资料缺口始终保留。失败或中断也占用本次额度，避免重复发送。不会开启后台模型调用。</p>'+c.btn('bkSetBudget','保存并重算','','primary'))
 }
 function dailyPreview(c,b,r){
   b.ticket=r.ticket
   const rt=r.runtime
   form(c,b,'个人简报 · 本轮授权',`<p>本轮发送匿名材料类别、公开主题、变化类别及固定的备选影响路径。模型可能推知研究方向。证券身份、持仓、交易、买入理由、阈值及笔记不会进入正文。</p>
     <p>${html([rt.provider,rt.model,rt.host].filter(Boolean).join(' · ')||rt.error)}</p>
     <details><summary>本机对应材料 · 不发送</summary>${b.focus.batch.map((id,i)=>`<p>E${i+1}　${html(b.focus.items.find(x=>x.id===id).title)}</p>`).join('')}</details>
     <small>服务指令</small><pre>${html(r.instructions)}</pre><small>实际发送正文</small><pre>${html(r.prompt)}</pre>
     ${r.ticket?c.btn('bkDailySend','确认仅本次发送','','primary'):'<p>未获得模型票据，本地扫描仍可使用。</p>'}`)
 }
 function dailyRecord(c,b,r){
   b.edition=r
   form(c,b,'个人研读记录 · '+html(r.at.slice(0,10)),`<p>${html(r.state)}　${html(r.model)}</p>
     ${r.sources.map((x,i)=>{
       const a=r.answers?.[x.key]
       return `<details open><summary>E${i+1} · ${html(x.code)} · ${html(x.title)}</summary>
         ${a?`<p>核实　${html(a.question)}<br>反证　${html(a.counter)}</p>`:''}
         <pre>${html(JSON.stringify(r.packet['E'+(i+1)]))}</pre><p>${html(x.reasons.join(' · '))}</p>
         ${x.theses.map(t=>`<p>本人判断 v${t.version} · ${html(t.logic)}<br>失效条件　${html(t.failure)}</p>`).join('')}
         ${impactPath(c,{...x,answer:a},i)}
         ${sources([...x.evidence,...x.spans||[]])}
         ${Object.entries(x.verified||{}).map(([topic,v])=>`<b>${html(topic)}　${html(v.changes.join(' · '))}</b>${sources(v.refs)}
          ${v.refs.map((r,j)=>c.btn('bkVerifyPage','第 '+r.page+' 页 ↗','read/'+i+'/'+topic+'/'+j,'accent')).join('')}`).join('')}
         ${x.file?c.btn('bkOldPDF','核对原件',i,'accent'):''}</details>`
     }).join('')}`)
 }
 const checkTone=x=>({'支持':'affirm','削弱':'weaken','分歧':'mixed'}[x]||'unsure')
 function condition(x){
   const support=x.support||'仅人工判断'
   if(support==='增速双阈值')return `同比增幅 ≥ ${x.strongAt}% 支持　·　低于 ${x.weakBelow}% 削弱`
   if(support==='公告落实与终止')return (x.subject?x.subject+'　·　':'')+'落实原话支持　·　终止或延期原话削弱'
   return '支持条件　'+support+'　/　削弱条件　'+x.trigger
 }
 function factView(c,review,history=false){
   return review.facts.map((fact,i)=>`<section class="vrFact">
    <header><b class="vrBadge ${checkTone(fact.state)}">${fact.state}</b><strong>${html(review.idea.topic)}</strong>
    <small>${html(fact.at.slice(0,10))}　·　${fact.refs[0].changed?'换版':'新披露'}</small><i></i><small>${fact.refs.length} 处依据</small></header>
    <p>${html(fact.reason)}</p>
    ${fact.counter?`<p class="vrCounter">${html(fact.counter)}</p>`:''}
    <div class="vrRefs">${fact.refs.map((r,j)=>`<div>
      <small>${html(r.label)}　/　${html(r.date)}　${r.page?'原文':'仅索引'}</small>
      <b>${html(r.title)}</b>${r.text?`<blockquote>${html(r.text)}</blockquote>`:''}
      ${r.file?c.btn('bkVerifyPage',r.page?'第 '+r.page+' 页 · 行 '+r.line+' ↗':'人工核页 ↗',(history?'past':'now')+'/'+review.id+'/'+i+'/'+j,'accent'):''}
      <details><summary>来源与版本</summary><small>${html(r.code)}　${html(r.source)}　${html(r.uid)}<br>
      可见　${html(r.visible)}<br>披露版本　${html(r.version)}
      ${r.digest?`<br>原件　${html(r.digest)}`:''}
      ${r.statement?`<br>${html(r.start)} 至 ${html(r.term)} · ${html(r.unit)}　${html(r.standard)}<br>
        ${html(r.headers.join('　'))}　${r.scale?'× '+r.scale:''}<br>三表　${html(r.statement)}`:''}</small></details>
     </div>`).join('')}</div>
     ${fact.ai?`<div class="vrAI"><b>✦　AI 优先核查　·　${html(fact.ai.topic)}</b>
       ${fact.selection.map((s,i)=>`<small>${i?'反例候选':'优先证据'}　${html(s.label)}　/　${html(s.id)} → ${html(s.sources.join('、'))}</small>`).join('')}
       <p>${html(fact.ai.question)}<br>反证　${html(fact.ai.counter)}</p>${c.btn('bkEdition','当时研读记录 ↗',fact.edition,'accent')}</div>`:''}
   </section>`).join('')
 }
 function checkView(c,b){
   const f=b.focus,checks=f.checks||[],mode=b.checkFilter||''
   const items=checks.filter(x=>!mode||x.state===mode)
   const row=items.find(x=>x.id===b.checkId)||items[0],idea=row?.idea
   const filters=[['','待复核'],['削弱','削弱'],['分歧','分歧'],['支持','支持'],['未知','未知']]
   const summary=filters.map(([key,name])=>c.btn('bkCheckFilter',`<small>${name}</small><strong>${key?checks.filter(x=>x.state===key).length:checks.length}</strong>`,key,checkTone(key)+(key===mode?' on':''))).join('')
   const queue=items.map(x=>c.btn('bkSelectCheck',`<div><b>${html(x.name||x.code)}</b><i></i>
     <span class="vrBadge ${checkTone(x.state)}">${x.state}</span></div><small>${html(x.code)}　·　${x.held?'持有':'仅跟踪'}　·　${html(x.idea.topic)}</small>
     <p>${html(x.idea.logic)}</p><small>${x.due?'已到复查日':html(x.at.slice(0,10))}　/　${x.facts.length} 项新材料</small>`,x.id,'bkStory '+(row===x?'active':''))).join('')
   const trades=row?.holdings.map(h=>{
     const a=b.accounts.find(a=>a.id===h.account)
     return a?`<p>${html(a.alias)}　${a.entries.filter(e=>h.refs.includes(e.id)).map(e=>html('#'+e.order+' '+e.at+' '+kinds[e.kind])).join('　')}</p>`:''
   }).join('')
   return `<div class="bkFocus vrDesk">
    <header>${c.btn('bkToDaily','‹ 与我有关')}<strong>投资逻辑复核</strong><small>${f.day}　/　本机加密　·　跟踪 ${f.tracking||0} 条</small><i></i>
     ${c.btn('bkOpenChecks','重新扫描','','accent')}${c.btn('bkCover','隐藏明细')}</header>
    <div class="vrSummary">${summary}<i></i><div><small>个人简报共享额度　${f.used} / ${f.prefs.limit}</small><br>${html(f.status)}</div>
     ${f.batch.length?c.btn('bkDailyPreview','✦　预览简报 '+f.batch.length+' 条','','primary'):c.btn('bkArchive','研读记录','','accent')}</div>
    <div class="bkColumns"><section class="scroll">${queue||'<p>暂无符合条件的判断。</p>'}</section>
    <aside class="scroll">${row?`<header><strong>${html(row.name||row.code)}</strong><small>${html(row.code)}　/　${row.held?'持有 · '+row.holdings.length+' 户':'当前未持有'}
     ${row.weight==null?'':'　仓位 '+html(row.weight)+'%'}</small><i></i>
     ${c.btn('bkReadIdea','原始判断 ↗',idea.id+'/'+idea.version,'accent')}${c.btn('bkCheckDecide','记录本人决定',row.id,'primary')}</header>
     <div class="vrOrigin"><small>本人判断　v${idea.version}　/　${html(idea.at.slice(0,10))}　·　复查 ${html(idea.due)}</small>
       <h2>${html(idea.logic)}</h2>
       ${idea.version>1?`<p>初始记录　${html(row.initial)}</p>`:''}
       <b class="accent">${html(idea.topic)}　·　${html(condition(idea))}</b>
       <div>${[['观测指标',idea.measure],['失效条件',idea.failure],['竞争解释',idea.alternative]].map(([k,v])=>`<div><small>${k}</small>${html(v)}</div>`).join('')}</div>
       ${trades?`<details><summary>持仓依据 · 有效流水</summary>${trades}</details>`:''}</div>
     <div class="vrLabel">最新证据　/　${row.facts.length} 项<i></i><small>仅核验所选条件，整条逻辑由本人判断</small></div>
     ${row.gap?`<p>${html(row.gap)}</p>`:''}${factView(c,row)}
     <small>同比按本期原值与同期原值核对。单期变化不能证明长期趋势，未触发失效条件也不代表逻辑成立。</small>`:
     `<div class="empty"><strong>${mode?'此分类暂无项目':'暂无新证据或到期事项'}</strong>
      选择本人观测条件后，系统在解锁期间复核已收录的披露。${c.btn('bkIdeas','查看买入逻辑','','accent')}</div>`}
     </aside></div></div>`
 }
 function checkDecision(c,b,key){
   const row=b.focus.checks.find(x=>x.id===key)
   form(c,b,'记录本人决定 · '+html(row.code),`<div class="bkDecision">
    <p>${html(row.idea.logic)}</p><small>本机候选　${row.state} · ${row.facts.length} 项材料。确认后会把证据和决定写入新版本，保留原判断。</small>
    <div class="bookFields"><label>本人决定<select id="bkChoice">${opts(['','维持','修订','结束跟踪','驳回'].map(k=>[k,k||'请选择']),'')}</select></label>
    ${field('Next','下次复查',row.idea.due>b.focus.day?row.idea.due:'','date')}</div>
    <label id="bkReword">修订后的判断<textarea id="bkNewLogic" rows="3" maxlength="800" autocomplete="off" spellcheck="false">${html(row.idea.logic)}</textarea></label>
    <label>决定理由<textarea id="bkWhy" rows="3" maxlength="800" autocomplete="off" spellcheck="false"></textarea></label>
    <small>维持或修订需指定未来复查日。沿用当前条件，调整条件可在买入逻辑中另存新版本。驳回和结束跟踪将停止提醒。</small>
    ${c.btn('bkCheckSave','本人确认并保存新版本',key,'primary')}</div>`)
   const select=c.q('#bkChoice')
   select.onchange=()=>{
     c.q('#bkReword').style.display=select.value==='修订'?'':'none'
     c.q('#bkNext').disabled=['结束跟踪','驳回'].includes(select.value)
   }
   select.onchange()
 }
 function focusView(c,b){
   const f=b.focus
   if(b.checkMode)return checkView(c,b)
   const items=f.items.filter(x=>{
     const group=['idea','task'].includes(x.kind)?'due':x.kind==='gap'?'gap':x.held?'held':'watch'
     return !b.filter||b.filter===group
   })
   const row=items.find(x=>x.id===b.card)||items[0]
   return `<div class="bkFocus bkPersonalDaily"><header>${c.btn('bkBack','← 组合')}<strong>与我有关</strong><small>${f.day} · 本机扫描</small><i></i>
     ${c.btn('bkFocus','重新扫描','','accent')}${c.btn('bkCover','隐藏明细')}</header>
     ${dailyTools(c,f)}<div class="bkColumns"><section class="scroll"><div class="bkFilter">
     ${[['','全部'],['held','持仓事件'],['watch','自选线索'],['due','待复查'],['gap','缺口']].map(([k,v])=>c.btn('bkFilter',v,k,(b.filter||'')===k?'active':'')).join('')}</div>
     ${items.map((x,i)=>c.btn('bkCard',`<small>${String(i+1).padStart(2,'0')}　${html(x.code)}　·　${focusNames[x.kind]}　${html(x.at.slice(5,10))}</small><b>${html(x.headline||x.title)}</b>
     <small>${html(x.reasons.join(' · '))}</small>`,x.id,'bkStory '+(x===row?'active':''))).join('')||'<p>所选范围暂无可核验项目。</p>'}
     </section><aside class="scroll"><small>持仓 ${f.held} 只 · 跟踪 ${f.watched} 只 · 近 30 日披露及 7 日提醒</small>
     ${f.errors?`<p class="up">${f.errors} 只标的材料校验失败，已跳过。</p>`:''}
     ${row?`<div class="bkImpactTitle"><h2>${html(row.name||row.code)} · ${html(row.headline||row.title)}</h2>${['event','signal','report','news','task'].includes(row.kind)?c.btn('bkLogFocus','记录判断',row.id,'primary'):''}</div>${focusProof(c,b,row)}`:'<p>不自动查询未跟踪的持仓。请先核对本机行情库和披露同步范围。</p>'}
     </aside></div></div>`
 }
 async function paper(c,b,file,page){
   const modal=c.q('.bookForm')
   const r=await api('investFilingImage',{scene:'invest',id:file.id,expectedDigest:file.digest,page},c.zone)
   if(!current(c,b)||modal!==c.q('.bookForm')||modal&&!c.pop.open)return
   form(c,b,'本机原件 · '+page+' / '+file.pages,`<img alt="原件页" src="${html(r.image)}">
    ${page>1?c.btn('bkSheet','上一页',page-1):''}${page<file.pages?c.btn('bkSheet','下一页',page+1):''}`)
   b.paper=file
 }
 const decisionFields={logic:'当初为什么买入或关注',alternative:'还有什么竞争解释',measure:'要观察的指标',failure:'什么情况会让判断失效',reason:'本次决定的理由'}
 function origin(c,src,view=true){
   const f=src.finding
   return `<div class="bkSources"><h3>${html(src.title)}</h3>
     <small>${html(src.at)} · ${html(src.kind)} ${src.rev?'v'+Number(src.rev):''} · ${html(src.id)}</small>
     ${src.fields?src.fields.map(t=>`<p>${html(t)}</p>`).join('')+html(src.source):''}
     ${src.trade?`<p>${html(src.trade.code)} · ${html(src.trade.qty)} 股 × ${html(src.trade.price)} · 费用 ${html(src.trade.fee)}</p>`:''}
     ${f?`<p>简报当时的推断 · 待核实</p><p>${html(f.fact)}　${html(f.why)}　${html(f.refs.join('、'))}</p>`:''}
     ${src.review?`<p>AI 待核　${html(src.review.question)}<br>反证　${html(src.review.counter)}</p>`:''}
     ${sources(src.evidence)}${view&&src.file?c.btn('bkOriginPDF','原件 ↗','file','accent'):''}
     ${src.evidence.map((e,i)=>view&&e.file&&e.digest?c.btn('bkOriginPDF','查看第 '+Number(e.page)+' 页',i,'accent'):'').join('')}
     </div>`
 }
 function ideaView(c,b){
   const lib=b.ideas,chains=Object.values(lib.chains).sort((x,y)=>y.at(-1).at.localeCompare(x.at(-1).at))
   const chain=lib.chains[b.idea]||chains[0],x=chain?.find(v=>v.version===b.version)||chain?.at(-1)
   return `<div class="bkFocus"><header>${c.btn('bkBack','← 组合')}<strong>买入逻辑</strong><small>本机加密 · 本人决定</small><i></i>
     ${c.btn('bkPickTask','从投资任务建立','','primary')}${c.btn('bkCover','隐藏明细')}</header>
     <div class="bkColumns"><section class="scroll">
     ${chains.map(list=>{const v=list.at(-1);return c.btn('bkIdea',`<small>${html(v.code)}　·　v${v.version}　·　${html(v.decision)}</small>
       <b>${html(v.logic)}</b><small>${html(v.topic)} · ${html(v.due||'已停止')}</small>`,v.id,'bkStory '+(v.id===x?.id?'active':''))}).join('')||'<p>可从投资任务、简报发现、与我有关或买入流水建立档案。</p>'}
     </section><aside class="scroll">${x?`<div class="bkFilter">${chain.map(v=>c.btn('bkVersion','v'+v.version,v.version,v===x?'active':'')).join('')}<i></i>
       ${x===chain.at(-1)?c.btn('bkAmend','记录新决定',x.id,'primary'):'<small>历史版本 · 只读</small>'}</div>
       <h2>${html(x.code)} · ${html(x.decision)}</h2><small>记录于 ${html(x.at)} · 复查 ${html(x.due||'已停止')}</small>
       ${Object.entries(decisionFields).map(([key,label])=>`<p><small>${label}</small><br>${html(x[key])}</p>`).join('')}
       <p class="accent">${html(x.topic)}　/　${html(condition(x))}</p>
       ${x.review?`<hr><h3>本人复核记录　·　${html(x.review.day)}</h3><p>原判断 v${x.review.idea.version}　${html(x.review.idea.logic)}</p>
       <p>当时的条件　${html(condition(x.review.idea))}　·　候选 ${x.review.state}　${html(x.review.gap)}</p>
       <small>快照　${html(x.review.stamp)}</small>${factView(c,x.review,true)}`:''}
       <hr>${origin(c,x.source)}`:'<p>请用自己的话记录观点和反证。没有本人确认，不会自动接受 AI 的解释。</p>'}</aside></div></div>`
 }
 function taskPicker(c,b){
   const list=b.ideas.tasks
   form(c,b,'选择本机投资任务',list.length?`<label>投资任务<select id="bkTask">${opts(list.map(t=>[t.id,t.title+' · v'+t.rev]))}</select></label>
     ${field('TaskRev','指定已有版本，留空用当前版','','number','min="1"')}
     <p>只读取所选任务。私人判断不会回填到任务或经验库。</p>${c.btn('bkUseTask','读取原版','','primary')}`:'<p>暂无投资任务，可从简报或个人账户买入流水建立。</p>')
 }
 function ideaForm(c,b,id=''){
   const {source:s,chains,topics,triggers,decisions}=b.draft
   const old=chains[id]?.at(-1)
   const choices=Object.values(chains).map(x=>x.at(-1)).filter(x=>s.code===x.code)
   const pick=(key,label,values,chosen)=>`<label>${label}<select id="bk${key}">${opts(values.map(x=>[x,x]),chosen)}</select></label>`
   const fixed=b.ref.kind==='previous'
   b.editIdea=old
   form(c,b,old?'追加版本 · v'+(old.version+1):'建立个人判断',`<div class="bkDecision">
    <details><summary>核对原始依据 · ${html(s.title)}</summary>${origin(c,s,false)}</details>
    ${!fixed&&choices.length?`<label>关联判断<select id="bkChain">${opts([['','建立独立判断'],...choices.map(x=>[x.id,x.logic.slice(0,48)+' · v'+x.version])],id)}</select></label>`:''}
    <div class="bookFields">${field('Ticker','证券全码',s.code||old?.code,'text',s.code?'readonly':'placeholder="00700.HK"')}
    ${field('Due','下次复查',old?.due||s.due,'date')}
    ${pick('Theme','观测主题',topics,old?.topic||'其他')}${pick('Trigger','削弱条件',triggers,old?.trigger)}</div>
    ${pick('Support','支持条件或成对核验规则',b.draft.support,old?.support)}
    <div id="bkTopicFilter">${field('Subject','事项原文关键词 · 项目投产必填，限本机匹配',old?.subject,'text','maxlength="60"')}</div>
    <div id="bkBounds" class="bookFields">${field('Weak','同比低于此值削弱 %',old?.weakBelow,'number','step="0.001"')}
    ${field('Strong','同比达到此值支持 %',old?.strongAt,'number','step="0.001"')}</div>
    <small>营收、归母利润与经营现金流支持数值条件。双阈值之间保留未知。分红、回购和项目投产可按落实与终止原话核验。自由文字由本人复查。</small>
    ${Object.entries(decisionFields).map(([key,label])=>`${key==='reason'?pick('Decision','本人决定',decisions,'待核实'):''}<label>${label}<textarea id="bk${key}" rows="2" maxlength="800" autocomplete="off" spellcheck="false">${html(key==='reason'?'':old?.[key])}</textarea></label>`).join('')}
    <p>只存入本机加密账本。驳回或结束跟踪会停止该判断的复查提示。</p>
    ${c.btn('bkSaveIdea','确认并保存版本','','primary')}</div>`)
   if(c.q('#bkChain'))c.q('#bkChain').onchange=()=>ideaForm(c,b,value(c,'Chain'))
   const support=c.q('#bkSupport'),trigger=c.q('#bkTrigger')
   support.onchange=()=>{
     const pair=support.value==='增速双阈值'
     c.q('#bkBounds').style.display=pair?'':'none'
     c.q('#bkTopicFilter').style.display=support.value==='公告落实与终止'?'':'none'
     trigger.disabled=pair||support.value==='公告落实与终止'
     if(trigger.disabled)trigger.value='仅人工判断'
   }
   support.onchange()
 }
 async function startIdea(c,b,ask,ref){
   b.draft=await ask('IdeaDraft',{ref})
   b.ref=ref
   ideaForm(c,b,ref.kind==='previous'?ref.id:'')
 }
 // A live period and an immutable edition share the same evidence renderer.
 const retroData=b=>b.frozen||b.retro
 const retroDate=t=>html(t.replace('T',' ').slice(0,16))
 const retroLabel=p=>(p.unit==='week'?'周报':'月报')+'　'+p.start+' — '+p.end+(p.partial?' · 截至当日':'')
 function retroGain(n){
   return n==null?'<span class="dim">缺报价</span>':`<span class="${+n>0?'up':+n<0?'down':''}">${+n>0?'+':''}${cashText(n)}</span>`
 }
 function retroEntries(items){
   return items.map(x=>`<p>${html([x.at,kinds[x.kind],x.code,x.qty&&x.qty+' 股',x.price&&'× '+x.price,x.amount,x.fee&&'费用 '+x.fee,x.tax&&'税 '+x.tax,x.old&&x.old+' → '+x.new].filter(Boolean).join('　'))}
     <br><small>录入 ${html(x.recorded)}　·　流水 #${x.order} v${x.version}　${html(x.id)}</small></p>`).join('')
 }
 function retroPortfolio(c,r){
   const price=x=>!x||!+x.qty?'空仓':x.mark?html([x.mark.day,x.mark.provider,x.mark.price,'收录于 '+x.mark.acquired].join(' · ')):'缺可用报价'
   return `<div class="rrReport scroll"><h3>组合变化　<small>期末净值 − 期初净值 − 本期投入净额，分币种核算</small></h3>
    ${r.accounts.map(x=>`<details><summary>${html(x.alias)}　${x.currency}　${cashText(x.before)} → ${cashText(x.after)}　投入净额 ${cashText(x.flows)}　盈亏 ${retroGain(x.gain)}　·　${x.trades.length} 笔</summary>
     <p>税后分红 ${cashText(x.dividends)}　费用合计 ${cashText(x.fees)}　其中独立费用净额 ${cashText(x.expenses)}</p>${retroEntries(x.trades)}</details>`).join('')||'<p>本期截止时没有已录入的账户流水。</p>'}
    <h3>个股贡献　<small>含已清仓标的，独立费用只计入账户。经营证据按本期可核验的原页归类。</small></h3>
    ${Object.entries(r.positions).map(([code,pos])=>`<details open><summary>${html(code)}　${+pos.qty?cashText(pos.qty,0)+' 股':'已清仓'}　${pos.currency} ${retroGain(pos.gain)}　<span class="vrBadge ${checkTone(pos.state)}">${pos.state}</span> ${pos.late?' · 复查逾期':''}</summary>
      ${r.groups.filter(g=>g.rows.some(x=>x.code===code&&x.current)).map(g=>c.btn('bkRetroCase',g.title,g.rows.find(x=>x.code===code&&x.current).id,'accent')).join('')}
      ${pos.parts.map(x=>`<details><summary>${html(x.alias)}　${cashText(x.before?.qty||0,0)} → ${cashText(x.after.qty,0)} 股　贡献 ${retroGain(x.gain)}</summary>
       <p>期初　${price(x.before)}<br>期末　${price(x.after)}<br>累计已实现与浮动盈亏合计　${cashText(x.before?x.before.contribution:0)} → ${cashText(x.after.contribution)}</p>
       ${retroEntries(x.entries)}</details>`).join('')}</details>`).join('')}
   </div>`
 }
 function retroProof(c,r,key){
   const f=r.facts[key]
   if(!f)return ''
   return `<section class="rrProof"><small>披露或换版 ${retroDate(f.published)}　·　本机可核 ${retroDate(f.at)}</small>
    <p><span class="vrBadge ${checkTone(f.state)}">${f.state}</span>　${html(f.reason)}</p>
    ${f.counter?`<p class="accent">${html(f.counter)}</p>`:''}
    ${f.refs.map((x,i)=>`<div class="rrQuote"><details><summary>${html(x.title)}　·　P${x.page}${x.line?' / L'+x.line:''}</summary>
      <small>${html([x.source,x.date,x.term,x.unit,x.standard,...(x.headers||[])].filter(Boolean).join(' · '))}<br>PDF　${html(x.digest)}<br>披露　${html(x.version)}${x.statement?'<br>三表　'+html(x.statement):''}</small></details>
      ${c.btn('bkRetroPage','原页 ↗',key+'/'+i,'accent')}<p>${html(x.text)}</p></div>`).join('')}</section>`
 }
 function retroChain(c,chain){
   return chain.map(v=>`<details><summary>${retroDate(v.at)}　v${v.version} · ${html(v.decision)}　${html(v.topic)}　复查日 ${html(v.due)}</summary>
     <p>判断　${html(v.logic)}<br>检验　${html(v.measure)} · ${html(condition(v))}<br>反例　${html(v.failure)}<br>其他解释　${html(v.alternative)}<br>决定理由　${html(v.reason)}</p>
     <small>${html(v.digest)}</small>${origin(c,v.source,false)}
     ${v.source.file?c.btn('bkRetroOrigin','原件 ↗',v.id+'/'+v.version+'/file','accent'):''}
     ${v.source.evidence.map((e,i)=>e.file&&e.digest?c.btn('bkRetroOrigin','核对第 '+Number(e.page)+' 页',v.id+'/'+v.version+'/'+i,'accent'):'').join('')}</details>`).join('')
 }
 function retroTimeline(c,r){
   return `<div class="rrReport scroll"><h3>本人决策轨迹　<small>仅列截至本期已记录的版本</small></h3>
     ${Object.entries(r.chains).map(([id,chain])=>`<section><b>${html(chain[0].code)}　${html(chain[0].logic)}</b>
     <div>${r.groups.flatMap(g=>g.rows.filter(x=>x.idea===id).map(x=>c.btn('bkRetroCase',x.day+' · '+g.title,x.id,'accent'))).join('')}</div>${retroChain(c,chain)}</section>`).join('')||'<p>还没有保存过买入逻辑。</p>'}
     <h3>资料缺口 · ${r.gaps.length}</h3>${r.gaps.map(x=>`<section>${html(x.code)}　${html(r.chains[x.idea][x.version-1].topic)} v${x.version}　${html(x.title||'')}　${html(x.reason)}${retroProof(c,r,x.fact)}</section>`).join('')}
     <small>本期指纹　${html(r.snapshot)}</small></div>`
 }
 function retroPlans(c,v){
   return `<div class="rrReport scroll"><h3>我的改进清单　<small>只调整复盘排序与提醒，不改变买入逻辑或风险规则</small></h3>
   ${v.plans.map(x=>`<section><b>${html(x.title)}　·　${html(x.preference)}</b><p>${html(x.note)}</p>
   ${c.btn('bkRetroNote',x.preference==='暂停提醒'?'恢复提醒':'撤销偏好',x.kind+'/'+(x.preference==='暂停提醒'?'恢复提醒':'撤销偏好'),'accent')}</section>`).join('')||'<p>在复盘线索中选择「优先复查」，写下下一次要执行的检验。</p>'}
   <h3>本人反馈　<small>近 50 条，保留撤销前的记录</small></h3>
   ${v.feedback.map(x=>`<p>${retroDate(x.at)}　${html(x.label)}　${html(x.tag)}　${html(x.note)}<br><small>${html(retroLabel(x.period))}　·　${html(x.target)}</small></p>`).join('')}
   <h3>匿名研读　<small>近 10 次，今日与个人简报合用 ${v.usage.used} / ${v.usage.limit} 条</small></h3>
   ${v.runs.map(x=>`<p>${retroDate(x.at)}　${html(x.state)}</p>`).join('')}</div>`
 }
 function retroDetail(c,b,g,x){
   const v=retroData(b),r=v.report,pos=r.positions[x.code],chain=r.chains[x.idea],idea=chain?.[x.version-1],next=chain?.[x.action-1]
   const ai=v.answers.find(a=>a.kind===g.kind),index=v.answers.indexOf(ai)
   const option=(key,tag)=>c.btn('bkRetroNote',tag,key+'/'+tag,'')
   const tests=ai?[ai.testText]:g.tests
   const plan=v.plans?.find(a=>a.kind===g.kind)?.note
   const related=idea?r.groups.filter(other=>other!==g).map(other=>{
     const link=other.rows.find(row=>row.idea===x.idea&&row.version===x.version)
     return link?c.btn('bkRetroCase',other.title,link.id,'accent'):''
   }).join(''):''
   return `<div class="rrDetail scroll"><div class="rrTop"><strong>${g.title}</strong><i></i>
     ${b.frozen?'':option(g.kind,g.preference==='优先复查'?'撤销偏好':'优先复查')+option(g.kind,g.preference==='暂停提醒'?'恢复提醒':'暂停提醒')}</div>
    <section class="rrGuide"><b>${ai?'✦　AI 核验 '+(index+1)+'　'+html(ai.question):'另一种解释　·　'+g.counter}</b>
      ${ai?`<p>反向检验　${html(ai.counter)}</p>`:''}
      <p>下次检查　${html(tests.join('　/　'))}</p>
      ${plan?`<p class="accent">我的计划　${html(plan)}</p>`:''}
      ${ai?`<small>${html(v.model)} · 待本人核对</small> ${ai.refs.map(k=>c.btn('bkRetroCase',html(k),ai.ids[k],ai.ids[k]===x.id?'active':'accent')).join('')}`:''}</section>
    <div class="rrCases">${g.rows.map(o=>c.btn('bkRetroCase',html(o.day+'　'+o.code+(o.current?'':' · 回看')+(o.feedback?' · '+o.feedback:!o.counted?' · 未计入':'')),o.id,o.id===x.id?'active':'')).join('')}</div>
    <div class="rrTop"><strong>${html(x.code)}</strong> ${pos?`<small>本期期末 ${cashText(pos.qty,0)} 股</small><b>贡献　${pos.currency} ${retroGain(pos.gain)}</b> <span class="vrBadge ${checkTone(pos.state)}">${pos.state}</span>${pos.late?'<span class="accent">复查逾期</span>':''}${c.btn('bkRetroTab','核对流水 ↗','持仓与盈亏','dim')}`:'<small>本期无持仓或交易记录</small>'}</div>
    ${idea?`<section class="rrIdea"><small>最初判断　·　${retroDate(chain[0].at)}　/　${html(idea.topic)}</small><p>${html(chain[0].logic)}</p>
      ${x.version>1?`<p>当时 v${x.version}　${html(idea.logic)}</p>`:''}
      <small>${html(condition(idea))}　·　复查日 ${html(idea.due)}</small>
      ${['late','delay'].includes(x.kind)?`<p class="accent">${x.pending?'截至本期仍未见下一版判断':'下一版记录于 '+retroDate(next.at)}，请核对是否已在线下复查。</p>`:''}
      ${related?`<div class="rrRelated"><small>同一版判断</small>　${related}</div>`:''}
      </section>`:`<section>${html(x.account)}　${x.backfill?'跨日补录，未计入重复问题':'成交前未见该标的有效判断，需本人核实。'}${retroEntries([x.trade])}</section>`}
    ${retroProof(c,r,x.fact)}
    ${next?`<section><small>本人后续决定　·　${retroDate(next.at)}　v${next.version}</small><p>${html(next.decision)}　${html(next.reason)}</p></section>`:''}
    ${chain?`<details><summary>查看当时的原始依据与全部 ${chain.length} 版决定</summary>${retroChain(c,chain)}</details>`:''}
    ${b.frozen?'<small>留档时反馈　'+html(x.feedback||'无')+'</small>':`<div class="rrTop"><small>这个案例</small>${(x.feedback?[x.feedback,'撤销反馈']:['有用','重复','误报','证据不足']).map(t=>t===x.feedback?'<b>'+html(t)+'</b>':option(x.id,t)).join('')}</div>`}
   </div>`
 }
 function retroIssues(c,b){
   const v=retroData(b),r=v.report,rank=g=>v.answers.findIndex(a=>a.kind===g.kind)
   const groups=[...r.groups].sort((a,z)=>(rank(a)<0?9:rank(a))-(rank(z)<0?9:rank(z)))
   const group=groups.find(g=>g.rows.some(x=>x.id===b.rrCase))||groups[0]
   const pick=g=>g.rows.find(x=>x.current&&x.counted)||g.rows[0]
   return `<div class="rrSplit"><div class="rrRail scroll"><small>复盘线索　 /　${groups.length} 组</small>
    ${groups.map(g=>c.btn('bkRetroCase',`<small>${rank(g)>=0?'✦ AI 0'+(rank(g)+1)+'　':''}${g.preference||(g.repeated?'跨日再现':g.active?'本期观察':'仅供核对')}${g.held?'　·　持仓':''}</small>
     <b>${g.title}</b><small>${g.days} 个独立日期　 /　${g.rows.length} 条记录</small>`,pick(g).id,g===group?'active':'')).join('')}
    <p>自 ${r.period.since} 回看。含本期新证据、本人复核与仍逾期案例。每组同日合并，同一原件只计一次。跨日出现仅供核查。</p></div>
    ${group?retroDetail(c,b,group,group.rows.find(x=>x.id===b.rrCase)||pick(group)):`<div class="bookStart"><h2>本期暂无可核验的线索</h2><p>先记录买入逻辑并收录原文，或查看决策轨迹中的缺口。</p>${c.btn('bkRetroTab','查看决策轨迹','决策轨迹','accent')}</div>`}</div>`
 }
 function retroView(c,b){
   const v=retroData(b),r=v.report,p=r.period,u=b.retro.usage,tab=b.rrTab||'复盘线索'
   const metrics=Object.entries(r.totals).map(([unit,n])=>['期间盈亏 · '+unit,retroGain(n)])
   metrics.push(['涉及标的',Object.keys(r.positions).length],['跨日再现',r.groups.filter(x=>x.repeated).length+' 组'],['原页证据',Object.keys(r.facts).length+' 项'],['资料缺口',r.gaps.length+' 项'])
   const available=!b.frozen&&!v.answers.length&&r.groups.some(g=>g.active)&&u.used<u.limit
   const tabs=['复盘线索','持仓与盈亏','决策轨迹',...(b.frozen?[]:['改进清单'])]
   return `<div class="retroDesk"><header>${c.btn('bkBack','← 组合')}<strong>投资复盘</strong><em></em>
      ${b.frozen?`<b class="accent">只读留档　${html(retroLabel(p))}</b><small>保存于 ${retroDate(v.at)}</small>${c.btn('bkRetroLive','回到当前版本','','active')}`:
        `${c.btn('bkRetro','周报','week',p.unit==='week'?'active':'')}${c.btn('bkRetro','月报','month',p.unit==='month'?'active':'')}
         ${p.previous>='1900-01-01'?c.btn('bkRetroDay','‹ 上期',p.previous):''}<input aria-label="选择复盘日期" type="date" id="bkPeriod" value="${p.end}" min="1900-01-01" max="${u.day}">
         ${p.following?c.btn('bkRetroDay','下期 ›',p.following):''}${c.btn('bkRetroNow','本期',p.unit)}<i></i>
         ${v.saved?c.btn('bkRetroRead','已留档 ↗',v.saved,'accent'):r.accounts.length||Object.keys(r.chains).length?c.btn('bkRetroSave','保存此版'):''}`}
      ${c.btn('bkRetroHistory','历史报告　'+b.retro.history.length)}${c.btn('bkCover','隐藏明细')}</header>
    <div class="rrNumbers"><div><small>${p.partial?'本期进行中':'完整自然周期'} · 北京时间</small><b>${p.start} — ${p.end}</b></div>${metrics.map(([label,x])=>`<div><small>${label}</small><strong>${x}</strong></div>`).join('')}</div>
    <header>${tabs.map(t=>c.btn('bkRetroTab',t,t,t===tab?'active':'')).join('')}<i></i>
      <small>${v.answers.length?'AI 已选 '+v.answers.length+' 组 · 引用已校验':b.frozen?'本机扫描':'本机扫描　·　今日研读 '+u.used+' / '+u.limit}</small>
      ${available?c.btn('bkRetroPreview','✦　预览匿名研读','','primary'):''}</header>
    ${tab==='持仓与盈亏'?retroPortfolio(c,r):tab==='决策轨迹'?retroTimeline(c,r):tab==='改进清单'?retroPlans(c,v):retroIssues(c,b)}</div>`
 }
 async function retroAction(c,b,a,k,ask){
   const v=retroData(b),r=v?.report,p=r?.period
   const scope=p&&{day:p.start,unit:p.unit,snapshot:r.snapshot}
   const show=(data,reset=false)=>{
     clearForm(c,b);delete b.ideas;delete b.focus;delete b.frozen;delete b.review;delete b.lastFocus;delete b.highlights
     b.checkMode=false;b.retro=data;b.rev=data.rev
     if(reset){delete b.rrCase;delete b.rrTab}
     c.render()
   }
   if(a==='bkRetro'||a==='bkRetroNow'||a==='bkRetroDay'){
     const args=a==='bkRetroDay'?{unit:p.unit,day:k}:a==='bkRetro'&&p?{unit:k,day:p.end}:{unit:k}
     return show(await ask('Retro',args),true)
   }
   if(a==='bkRetroTab'){b.rrTab=k;c.render();return}
   if(a==='bkRetroCase'){
     b.rrCase=k;b.rrTab='复盘线索';c.render()
     c.q('.rrRail .active')?.scrollIntoView({block:'nearest'})
     c.q('.rrCases .active')?.scrollIntoView({block:'nearest'})
     return
   }
   if(a==='bkRetroPage'){
     const [id,i]=k.split('/'),ref=r.facts[id].refs[+i]
     return paper(c,b,{id:ref.file,digest:ref.digest,pages:ref.pages},ref.page)
   }
   if(a==='bkRetroOrigin'){
     const [id,n,i]=k.split('/'),src=r.chains[id][n-1].source,e=src.evidence[i]
     return paper(c,b,i==='file'?src.file:{id:e.file,digest:e.digest,pages:e.page},e?.page||1)
   }
   if(a==='bkRetroHistory')return form(c,b,'周月复盘 · 只读留档',b.retro.history.map(x=>c.btn('bkRetroRead',html(retroLabel(x.period))+'　·　'+retroDate(x.at)+(x.ai?'　✦ AI':''),x.id,'bkStory')).join('')||'<p>没有已保存的版本。</p>')
   if(a==='bkRetroRead'){
     b.frozen=await ask('RetroHistory',{id:k});clearForm(c,b);delete b.rrCase;delete b.rrTab;c.render();return
   }
   if(a==='bkRetroLive'){delete b.frozen;delete b.rrCase;delete b.rrTab;c.render();return}
   if(b.frozen)return
   if(a==='bkPulse'){
     const data=await ask('Retro',{unit:p.unit,day:p.start})
     if(!c.pop.open&&(r.snapshot!==data.report.snapshot||data.usage.used!==v.usage.used||data.usage.day!==v.usage.day))show(data)
     return
   }
   if(a==='bkRetroSave')return show(await ask('RetroSave',{...scope,confirm:true}))
   if(a==='bkRetroNote'){
     const [target,tag]=k.split('/')
     const g=r.groups.find(g=>g.kind===target||g.rows.some(x=>x.id===target))||v.plans.find(x=>x.kind===target)
     const suggestion=tag==='优先复查'?v.answers.find(a=>a.kind===target)?.testText||g.tests[0]:''
     return form(c,b,'复盘反馈 · '+tag,`<p>${html(g.title)}</p>
       <p>仅保存在本机加密账本。「重复」「误报」「证据不足」会从当前统计和后续研读中排除此案例。暂停仅影响此类复盘提示，随时可恢复。已留档版本不变。</p>
       <label>改进计划或原因 · 可编辑、可留空<textarea id="bkRetroMemo" spellcheck="false" autocomplete="off" maxlength="400">${html(suggestion)}</textarea></label>
       ${c.btn('bkRetroConfirm','确认'+html(tag),k,'primary')}`)
   }
   if(a==='bkRetroConfirm'){
     const [target,tag]=k.split('/')
     return show(await ask('RetroFeedback',{...scope,confirm:true,tag,target,note:value(c,'RetroMemo')}))
   }
   if(a==='bkRetroPreview'){
     const x=await ask('RetroPreview',scope),rt=x.runtime
     b.ticket=x.ticket
     return form(c,b,'复盘研读 · 仅授权这一次',`<p>发送固定类别、竞争解释、可选步骤和临时编号。模型可推知行为模式和样本数量。持仓、证券、日期、金额、原文和个人记录留在本机。</p>
       <p>每个临时编号代表一个独立日期的样本，可能附有经营变化类别。本次占用个人简报 1 条额度，失败也计入。引用通过后自动加密留档。模型问题需本人核对。</p>
       <p>${html([rt.provider,rt.model,rt.host].filter(Boolean).join(' · ')||rt.error)}</p>
       <small>服务指令</small><pre>${html(x.instructions)}</pre><small>实际发送正文</small><pre>${html(x.prompt)}</pre>
       ${x.ticket?c.btn('bkRetroSend','确认仅本次发送','','primary'):'<p>未获得模型票据，可继续使用本机复盘。</p>'}`)
   }
   if(a==='bkRetroSend'){
     const button=c.q('[data-i="bkRetroSend"]')
     button.disabled=true;button.textContent='正在核验…'
     try{
       const data=await ask('RetroGenerate',{...scope,ticket:b.ticket})
       show(data,true)
       if(!data.answers.length)toast(data.outcome)
     }finally{button.textContent='请重新预览'}
   }
 }
 function header(c,b){
   return `<header class="bookHead"><strong>个人账户</strong><span class="tag">${c.zone?'练习区':'本机'} · ${b.token?'已解锁':'加密'}</span><i></i>${b.token&&!b.retro?c.btn('bkRetro','周月复盘','week','active'):''}${b.token&&!b.retro&&!b.checkMode?c.btn('bkOpenChecks','逻辑复核','','active'):''}${b.token&&!b.retro&&!b.ideas?c.btn('bkIdeas','买入逻辑','','accent'):''}${b.token&&!b.retro&&!b.focus?c.btn('bkFocus','与我有关','','primary'):''}${b.token?c.btn('bkLock','锁定','','accent'):''}${c.v.empty?c.btn('page','返回行情库','盯盘'):c.btn('bkSim','模拟组合 →')}</header>`
 }
 function view(c){
   const b=books.get(c.v)
   if(!b)return simulation(c)
   const a=selected(b)
   let body
   if(!b.token)body=`<div class="bookStart"><small>PRIVATE　 /　 PORTFOLIO</small><h2>${b.fromBrief?'解锁并保存简报依据':b.mine?'解锁并查看与我有关的事项':'个人投资账本'}</h2><p>按人民币、港币分别记账。持仓不会自动加入自选或发送给模型。<br>离开组合、隐藏页面或解锁满五分钟后自动锁定。</p>${c.btn('bkStart','打开本机账本','','primary')}</div>`
   else if(b.retro)body=retroView(c,b)
   else if(b.ideas)body=ideaView(c,b)
   else if(b.focus)body=focusView(c,b)
   else if(!a)body=`<div class="bookStart"><small>01　 /　 ACCOUNT</small><h2>建立第一个子账户</h2><p>只需别名和结算币种。无需券商账号、交易密码或授权。</p>${c.btn('bkNew','新建账户','','primary')}</div>`
   else body=workspace(c,b,a)
   return `<main class="personal">${header(c,b)}${body}</main>`
 }
 function cashText(n,places=2){
   if(n==null)return '—'
   const [whole,frac='']=String(n).split('.'),decimal=frac.replace(/0+$/,'').padEnd(places,'0')
   return whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(decimal?'.'+decimal:'')
 }
 const percent=n=>n==null?'—':cashText(n)+'%'
 const signedMoney=n=>n==null?'—':`<span class="${Number(n)>0?'up':Number(n)<0?'down':''}">${Number(n)>0?'+':''}${cashText(n)}</span>`
 const valuation=b=>b.report?.accounts.find(a=>a.id===b.account)
 const prompts={missing:'先核对价格日期、拆并股和未复权价。',stale:'核对停牌、休市或数据延迟。',fx:'原币仍可核对，合计等待有效汇率。',basis:'核对每笔出入金当时适用的汇率。',cap:'按全部账户合并同一证券后计算。',floor:'检查近期提款和独立费用。',loss:'复核单位成本、公司行为和最新价格。',largest:'按当前账户市值排序，未判定违规。'}
 function dashboard(c,b,a){
   const t=valuation(b),report=b.report
   if(!t)return ''
   const open=t.positions.filter(p=>Number(p.qty)>0).sort((a,b)=>Number(b.value)-Number(a.value))
   const closed=t.positions.filter(p=>!Number(p.qty))
   const stats=[['现金',cashText(t.cash)],['持仓成本',cashText(t.cost)],['净入金',cashText(t.net)],['已实现',signedMoney(t.realized)],['未实现',signedMoney(t.unrealized)]]
   const bar=open.filter(p=>p.weight).map((p,i)=>`<b style="width:${Number(p.weight)}%;background:${palette[i%palette.length]}"></b>`).join('')
   const lines=[...open,...closed].map((p,i)=>`<tr>
     <td>${c.btn('bkEvidence',`<b style="background:${i<open.length?palette[i%palette.length]:'var(--dim)'}"></b>${html(p.code)}`,p.code,'bkSymbol')}</td>
     <td>${cashText(p.qty,0)}<small>${cashText(p.cost)}</small></td>
     <td>${p.mark?cashText(p.mark.price):Number(p.qty)?'缺价':'清仓'}<small>${p.mark?html(p.mark.day):'—'}</small></td>
     <td>${cashText(p.value)}<small>${percent(p.weight)}</small></td>
     <td>${signedMoney(p.unrealized)}<small>${signedMoney(p.realized)}</small></td>
     <td>${signedMoney(p.contribution)}<small>${percent(report.weights[p.code])}</small></td>
     <td>${c.btn('bkResearch','研究 ↗',p.code,'accent')}${Number(p.qty)?c.btn('bkPrice','核价',p.code):''}</td></tr>`).join('')
   const issues=t.unpriced?`<div class="bkGap">${t.unpriced} 只未估值 · 账面成本 ${cashText(t.exposure)} ${t.currency}。已覆盖股票市值 ${cashText(t.covered)}，合计与权重暂缺。</div>`:''
   return `<div class="bkTools"><strong>持仓透视</strong><i></i><small>估值日 · 未复权</small><input aria-label="估值日" id="bkDay" type="date" value="${t.day}">${c.btn('bkRefresh','重算','','accent')}${c.btn('bkToday','今天')}</div>
    <div class="bkGrid"><section><div class="bkTotal">
      <div><small>账户资产 · ${t.currency}</small><strong>${cashText(t.nav)}</strong></div>
      <div><small>累计盈亏</small><strong>${signedMoney(t.gain)}</strong></div>
      <div><small>全账户资产 · CNY</small><strong>${cashText(report.nav)}</strong></div>
      ${report.accounts.length>1?`<div><small>全账户盈亏 · CNY</small><strong>${signedMoney(report.profit)}</strong></div>`:''}</div>
    <div class="stats">${stats.map(([k,v])=>`<div><small>${k}</small><strong>${v}</strong></div>`).join('')}</div>${issues}
    <div class="bkMix"><div>${bar}</div><small>现金 ${percent(t.cashPct)}</small></div>
    <div class="scroll"><table class="bkHold"><thead><tr>${['标的 / 证据','股数 · 成本','价格 · 日期','市值 · 仓位','浮盈亏 · 已实现','累计贡献 · 总仓位',''].map(x=>'<th>'+x+'</th>').join('')}</tr></thead>
    <tbody>${lines}</tbody></table></div>
    ${lines?'':'<p class="empty">此日没有持仓记录，可先记一笔期初或导入成交。</p>'}
    <div class="bkAttribution">${[['期初资产',cashText(t.initial)],['费用前价差',signedMoney(t.grossPrice)],['税后分红',cashText(t.dividends)],['累计费用',cashText(t.fees)],['本币盈亏折 CNY',signedMoney(t.local)],['汇率影响 CNY',signedMoney(t.fx)]].map(([key,val])=>`<div><small>${key}</small>${val}</div>`).join('')}</div>
    <div class="bkFoot">${c.btn('bkProof','口径与汇率依据 ↗','','accent')}<small>总仓位按全部账户合并。持仓贡献含分红，不含独立扣费。</small></div>
    </section>${riskQueue(c,b,t)}</div>`
 }
 function riskQueue(c,b,t){
   const answers=b.review?.items||[]
   const other=b.report.accounts.filter(a=>a.id!==t.id&&a.cases.some(x=>x.key!=='largest'))
   const ranked=answers.map(x=>x.ref)
   const cards=[...t.cases].sort((x,y)=>(ranked.indexOf(x.id)+1||99)-(ranked.indexOf(y.id)+1||99))
   return `<aside class="bkQueue"><header><strong>风险复核</strong><i></i>${c.btn('bkLimits','规则','','accent')}</header>
     <div class="bkScan"><small>${b.review?'AI 核验顺序 · '+html(b.review.runtime.model):'本机扫描 · '+cards.length+' 项'} </small>
     ${cards.length?c.btn('bkReview','✦ AI 预览','','primary'):''}</div>
     ${!Object.keys(b.report.rules).length?'<p>尚未设定个人阈值。仅检查资料缺口与最大持仓。</p>':''}
     ${b.report.nav==null?'<p>缺价或缺汇率，全账户集中度暂停计算。</p>':''}
     ${other.length?`<div class="bkOther"><small>其他待核账户</small>${other.map(a=>c.btn('bkSwitch',html(b.accounts.find(x=>x.id===a.id).alias)+' · '+a.cases.length,a.id,'accent')).join('')}</div>`:''}
     ${b.review&&!answers.length?'<p>模型没有补充核验问题。</p>':''}
     ${cards.map(item=>{
       const ai=answers.find(x=>x.ref===item.id)
       return `<section><small>${item.id}　${html(item.code)||'账户'}${ai?'　·　AI 待核实':''}</small>
       <h3>${item.label} ${item.observed!=null?percent(item.observed):''}</h3>
       ${item.limit?`<small>规则线 ${percent(item.limit)}</small>`:''}<p>${prompts[item.key]}</p>
       ${ai?`<p class="bkQuestion">${html(ai.question)}</p><p>反证　${html(ai.counter)}</p>`:''}
       ${c.btn('bkCase','核对依据 ↗',item.id,'accent')}</section>`
     }).join('')||'<p>当前没有可列出的复核事项。</p>'}
   </aside>`
 }
 function proof(c,b,a,code,issue){
   const t=valuation(b),p=t.positions.find(p=>p.code===code)
   const refs=new Set(p?.refs),past=new Set(a.entries.map(e=>e.replaces))
   const tx=a.entries.filter(x=>p?refs.has(x.id):x.at.slice(0,10)<=t.day&&x.kind!=='void'&&!past.has(x.id))
   const list=tx.map(e=>{
     const fx=t.flows.find(x=>x.id===e.id)
     return `<p>#${e.order} v${e.version}　${html(e.at)}　${kinds[e.kind]} ${html([e.code,e.qty,e.price,e.amount,e.old&&e.old+' → '+e.new,e.fee&&'费用 '+e.fee,e.tax&&'股息税 '+e.tax].filter(Boolean).join(' '))}${e.line?' · CSV 第 '+e.line+' 行':''}
       ${fx?(fx.rate?' · 汇率 '+fx.rate.value+' / '+fx.rate.at:' · 缺当时汇率'):''}</p>`
   }).join('')
   const quote=p?.mark
   form(c,b,html(code||'账户')+' · '+t.day,`${issue?`<p>${issue.id}　${issue.label} · ${prompts[issue.key]}</p>`:''}
     <p>账本版本 ${b.rev} · 期初与净入金均排除在盈亏外。已实现含税后分红、扣独立费用。未实现为市值减移动平均剩余成本。</p>
     ${p?`<p>${p.qty} 股 · 剩余成本 ${p.cost} · 市值 ${cashText(p.value)} · 累计贡献 ${cashText(p.contribution)}</p>`:''}
     ${quote?`<p>${html(quote.provider)} · ${quote.day} 未复权价 ${quote.price}，取得于 ${html(quote.acquired)}</p>`:''}
     <p>折算采用 ${b.report.rate?b.report.rate.at+' 每港元 '+b.report.rate.value+' 元':'原币，暂无可用汇率'}。汇率影响为期末折算资产减历史折算本金与期末汇率折算的本币盈亏。</p>
     <p>全账户盈亏 ${signedMoney(b.report.profit)} CNY，其中汇率影响 ${signedMoney(b.report.fx)} CNY。缺本金日汇率时暂不计算。</p>
     <div class="bookLines scroll">${b.report.accounts.map(x=>{
       const held=x.positions.find(y=>y.code===code)
       return `<p>${html(b.accounts.find(y=>y.id===x.id).alias)} · ${x.currency}　资产 ${cashText(x.nav)}　折 CNY ${cashText(x.base)} ${held?' · 此股市值 '+cashText(held.value):''}</p>`
     }).join('')}</div>
     <p>本账户有效流水 · 截至估值日</p><div class="bookLines scroll">${list||'无'}</div>`)
 }
 function reviewPreview(c,b,r){
   const rt=r.runtime
   b.ticket=r.ticket
   form(c,b,'仅本轮 · 匿名风险复核',`<p>最多发送前八个风险类别与临时编号。服务方可获知这些类别和数量。代码、账户、金额、日期与个人阈值留在本机。结果只在本次解锁期间显示。</p>
   <p>${html([rt.provider,rt.model,rt.host].filter(Boolean).join(' · ')||rt.error)}</p>
   ${r.ticket?`<small>服务指令</small><pre>${html(r.instructions)}</pre>`:''}
   <small>实际发送正文</small><pre>${html(r.prompt)}</pre>
   ${r.ticket?c.btn('bkSend','确认本次发送','','primary'):'<p>模型不可用，本机复核照常工作。</p>'}`)
 }
 function workspace(c,b,a){
   return `<div class="scroll bookBody"><div class="bookBar">
   <select id="bkAccount" aria-label="切换账户">${opts(b.accounts.map((x,i)=>[x.id,(b.hidden?'账户 '+(i+1):x.alias)+' · '+x.currency]),a.id)}</select>
   ${c.btn('bkNew','＋ 账户')}<i></i>${c.btn('bkHide',b.hidden?'显示明细':'隐藏金额','','accent')}
   ${b.hidden?'':c.btn('bkCsv','导入 CSV')+c.btn('bkManual','＋ 记一笔','','primary')}</div>
   ${b.hidden?'<div class="bookStart"><h2>••••••</h2><p>金额、持仓和流水已隐藏</p></div>':`${b.highlights?.length?`<div class="bkHighlights"><b>今日先看</b>${b.highlights.map((x,i)=>c.btn(x.retro?'bkRetro':x.check?'bkOpenChecks':'bkPriority',html((i+1)+'　'+x.code+' · '+(x.headline||x.title)),x.id)).join('')}</div>`:''}${dashboard(c,b,a)}
   <header><strong>当下对账</strong><i></i><small>最新余额 · 不随估值日切换</small></header>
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
   <td>${past.has(e.id)?'已替换':e.kind==='void'?'已冲销':'生效'}</td><td>${!past.has(e.id)&&['opening','buy'].includes(e.kind)?c.btn('bkLogTrade','买入逻辑',e.id,'accent'):''}${past.has(e.id)||e.kind==='void'?'':c.btn('bkManual','更正',e.id,'accent')+c.btn('bkVoid','冲销',e.id)}</td></tr>`).join('')}</tbody></table></div>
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
   if(b&&el)el.onchange=()=>{if(b.busy){el.value=b.account;return}b.account=el.value;delete b.review;c.render()}
   const day=c.q('#bkDay')
   if(b&&day)day.onchange=()=>{
     if(!b.busy&&day.value)personal(c,'bkRefresh')
     day.value=b.report.day
   }
   const period=c.q('#bkPeriod')
   if(b?.retro&&period)period.onchange=()=>{
     if(!b.busy&&period.value)personal(c,'bkRetroDay',period.value)
     period.value=b.retro.report.period.end
   }
   if(b?.token&&!b.ideas&&!b.frozen&&(b.retro||b.focus||!b.hidden)){
     const timer=setInterval(()=>{
       if(current(c,b)&&!b.busy&&!document.hidden&&!c.pop.open)personal(c,'bkPulse')
     },60000)
     return ()=>clearInterval(timer)
   }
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
   if(a.startsWith('bkRetro')||a==='bkPulse'&&b.retro)return retroAction(c,b,a,k,ask)
   const account=selected(b),day=b.report?.day
   switch(a){
   case 'bkBudget':return dailyOptions(c,b)
   case 'bkSetBudget':{
     const checked=(keys,prefix)=>keys.filter((x,i)=>c.q('#bk'+prefix+i).checked)
     const prefs={limit:Number(value(c,'Limit')),sources:checked(['event','report','signal','news'],'Scope'),topics:checked(b.focus.topics,'Priority')}
     const f=await ask('DailyPrefs',{prefs})
     clearForm(c,b);b.focus=f;b.rev=f.rev;delete b.review;b.card='';b.filter='';c.render();return
   }
   case 'bkDailyPreview':return dailyPreview(c,b,await ask('DailyPreview',{snapshot:b.focus.snapshot}))
   case 'bkDailySend':{
     const button=c.q('[data-i="bkDailySend"]')
     button.disabled=true;button.textContent='正在核验…'
     try{
       b.focus=await ask('DailyGenerate',{snapshot:b.focus.snapshot,ticket:b.ticket})
       clearForm(c,b);b.card='';b.filter='';c.render()
     }finally{button.textContent='请重新扫描后预览'}
     return
   }
   case 'bkArchive':
     return form(c,b,'个人研读记录',b.focus.history.map(r=>c.btn('bkEdition',html(r.at.slice(0,16).replace('T',' ')+' · '+r.count+' 条 · '+r.state),r.id,'bkStory')).join('')||'<p>尚未授权个人简报研读。</p>')
   case 'bkEdition':return dailyRecord(c,b,await ask('DailyHistory',{id:k}))
   case 'bkOldPDF':return paper(c,b,b.edition.sources[Number(k)].file,1)
   case 'bkSpan':{
     const [id,p]=k.split('/')
     return paper(c,b,b.focus.items.find(x=>x.id===id).file,Number(p))
   }
   case 'bkReadIdea':case 'bkIdeas':
     b.ideas=await ask('Ideas');delete b.focus;b.checkMode=false;b.idea=k.split('/')[0];b.version=Number(k.split('/')[1])||0;c.render();return
   case 'bkIdea':b.idea=k;b.version=0;c.render();return
   case 'bkVersion':b.version=Number(k);c.render();return
   case 'bkPickTask':return taskPicker(c,b)
   case 'bkUseTask':{
     const id=value(c,'Task'),rev=Number(value(c,'TaskRev')||b.ideas.tasks.find(t=>t.id===id).rev)
     return startIdea(c,b,ask,{kind:'task',id,rev})
   }
   case 'bkLogTrade':return startIdea(c,b,ask,{kind:'trade',account:b.account,id:k})
   case 'bkLogFocus':{
     const x=b.focus.items.find(x=>x.id===k)
     return startIdea(c,b,ask,x.kind==='task'?{kind:'task',id:x.evidence[0].id,rev:x.evidence[0].rev}:{kind:'focus',id:k})
   }
   case 'bkAmend':
     return startIdea(c,b,ask,{kind:'previous',id:k,version:b.ideas.chains[k].at(-1).version})
   case 'bkSaveIdea':{
     const values={code:value(c,'Ticker').trim().toUpperCase(),decision:value(c,'Decision'),due:value(c,'Due'),
       support:value(c,'Support'),weakBelow:value(c,'Weak'),strongAt:value(c,'Strong'),subject:value(c,'Subject'),
       topic:value(c,'Theme'),trigger:value(c,'Trigger'),...Object.fromEntries(Object.keys(decisionFields).map(key=>[key,value(c,key)]))}
     const result=await ask('IdeaSave',{values,idea:b.editIdea?.id,base:b.editIdea?.version,ref:b.ref,stamp:b.draft.stamp})
     clearForm(c,b);delete b.focus;delete b.review;delete b.highlights;delete b.lastFocus
     b.rev=result.rev;b.ideas=result;b.idea=result.idea;b.version=0;c.render();return
   }
   case 'bkOriginPDF':{
     const chain=b.ideas?.chains[b.idea]||Object.values(b.ideas?.chains||{}).sort((x,y)=>y.at(-1).at.localeCompare(x.at(-1).at))[0]
     const src=b.draft?.source||(chain.find(x=>x.version===b.version)||chain.at(-1)).source
     const e=src.evidence[Number(k)]
     return paper(c,b,k==='file'?src.file:{id:e.file,digest:e.digest,pages:e.page},e?.page||1)
   }
   case 'bkOpenChecks':{
     const fresh=await ask('Focus')
     b.focus=fresh;b.lastFocus=fresh.snapshot;delete b.ideas
     b.checkMode=true;b.checkFilter='';b.checkId=k||'';c.render();return
   }
   case 'bkToDaily':b.checkMode=false;c.render();return
   case 'bkSelectCheck':b.checkId=k;c.render();return
   case 'bkCheckFilter':b.checkFilter=k;b.checkId='';c.render();return
   case 'bkCheckDecide':return checkDecision(c,b,k)
   case 'bkCheckSave':{
     const result=await ask('ReviewDecision',{check:k,snapshot:b.focus.snapshot,confirm:true,
       decision:value(c,'Choice'),due:value(c,'Next'),logic:value(c,'NewLogic'),reason:value(c,'Why')})
     clearForm(c,b);delete b.focus;delete b.review;delete b.highlights;delete b.lastFocus
     b.checkMode=false;b.rev=result.rev;b.ideas=result;b.idea=result.idea;b.version=0;c.render();return
   }
   case 'bkVerifyPage':{
     const [scope,id,i,j]=k.split('/')
     let ref
     if(scope==='read')ref=b.edition.sources[+id].verified[i].refs[+j]
     else{
       const row=scope==='now'?b.focus.checks.find(r=>r.id===id):
         Object.values(b.ideas.chains).flat().find(x=>x.review?.id===id)?.review
       ref=row.facts[+i].refs[+j]
     }
     return paper(c,b,{id:ref.file,digest:ref.digest,pages:ref.pages},ref.page||1)
   }
   case 'bkPulse':{
     const fresh=await ask('Focus')
     if(c.pop.open||fresh.snapshot===b.lastFocus)return
     b.highlights=highlights(fresh);b.lastFocus=fresh.snapshot
     if(b.focus)b.focus=fresh
     c.render();return
   }
   case 'bkPriority':case 'bkFocus':
     b.checkMode=false
     b.focus=await ask('Focus');delete b.ideas;b.filter='';b.card=k||'';c.render();return
   case 'bkFilter':b.filter=k;b.card='';c.render();return
   case 'bkCard':{
     const pos=c.q('.bkColumns section').scrollTop
     b.card=k;c.render();c.q('.bkColumns section').scrollTop=pos;return
   }
   case 'bkImpactPage':{
     const [history,id,i,j]=k.split('/')
     const row=+history<0?b.focus.items.find(x=>x.id===id):b.edition.sources[+history]
     const r=row.path.proofs[+i].refs[+j]
     if(r.code!==row.code||!r.file||!r.page)throw Error('该原件与当前标的不符。')
     return paper(c,b,{id:r.file,digest:r.digest,pages:r.pages},r.page)
   }
   case 'bkImpactPeer':b.card=k;b.filter='';c.render();c.q('.bkStory.active')?.scrollIntoView({block:'nearest'});return
   case 'bkImpactCheck':b.checkId=k;b.checkMode=true;b.checkFilter='';c.render();return
   case 'bkEventTime':{
     const row=b.focus.items.find(x=>x.id===k)
     if(!row?.path||!c.v.live||!c.v.pool.some(x=>x.code===row.code)){toast('请在行情库打开该标的。');return}
     const event={uid:row.evidence[0].uid,windowVersion:row.path.version}
     leave(c.v)
     c.v.cut=''
     const next=c.focus(row.code)
     if(next.s.code===row.code){next.v.work.event=event;next.go('资讯')}
     return
   }
   case 'bkPaper':return paper(c,b,b.focus.items.find(x=>x.id===k).file,1)
   case 'bkSheet':return paper(c,b,b.paper,Number(k))
   case 'bkBack':case 'bkCover':
     b.checkMode=false
     if(b.focus)b.highlights=highlights(b.focus)
     delete b.retro;delete b.frozen;delete b.rrCase;delete b.rrTab
     delete b.focus;delete b.ideas;if(a==='bkCover'){b.hidden=true;delete b.highlights}c.render();return
   case 'bkSwitch':b.account=k;delete b.review;c.render();return
   case 'bkToday':case 'bkRefresh':
     r=await ask('Value',{day:a==='bkToday'?undefined:value(c,'Day')});break
   case 'bkLimits':{
     const fields=[['cap','全账户单股上限 %'],['loss','单股浮亏警戒线 %'],['floor','单账户现金下限 %']]
     return form(c,b,'个人风险规则',fields.map(([k,label])=>field(k,label,b.report.rules[k])).join('')+
       '<p>采用当前规则复核所有账户。填正数，留空关闭。单股浮亏按未实现亏损占剩余成本计算。</p>'+c.btn('bkRules','保存并重算','','primary'))
   }
   case 'bkRules':
     r=await ask('Rules',{day,rules:Object.fromEntries(['cap','floor','loss'].map(k=>[k,value(c,k)]))});break
   case 'bkPrice':
     return form(c,b,'本机核价 · '+html(k),field('Quote',day+' 未复权价')+'<p>取自你核对过的交割单或行情，仅用于当天，优先于本机日线。留空取消该日手工价。不会同步到行情库。</p>'+c.btn('bkMark','确认价格',k,'primary'))
   case 'bkMark':
     r=await ask('Mark',{day,code:k,price:value(c,'Quote')});break
   case 'bkProof':case 'bkEvidence':return proof(c,b,account,k)
   case 'bkCase':{
     const issue=valuation(b).cases.find(x=>x.id===k)
     return proof(c,b,account,issue.code,issue)
   }
   case 'bkResearch':
     if(c.v.live&&c.v.pool.some(s=>s.code===k))return form(c,b,'转到公开行情研究',`<p>将锁定个人账本，在研究页选择 ${html(k)}。研究页使用独立的公开行情和更新设置，不传递持仓、成本或账户。</p>${c.btn('bkGo','锁定并打开研究',k,'primary')}`)
     return form(c,b,'本机持仓研究',`<p>${html(k)} 尚未在当前行情库启用。为避免泄露持仓，未联网查询。可自行在行情页添加后进入个股研究。</p>${c.btn('bkEvidence','查看本机持仓依据',k,'accent')}`)
   case 'bkGo':
     if(c.v.live&&c.v.pool.some(s=>s.code===k)){leave(c.v);c.v.code=k;c.v.offset=0;c.v.cut='';c.go('研究')}
     return
   case 'bkReview':
     return reviewPreview(c,b,await ask('AIPreview',{day,snapshot:b.snapshot}))
   case 'bkSend':{
     const btn=c.q('[data-i="bkSend"]')
     btn.disabled=true;btn.textContent='正在核验…'
     try{
       b.review=await ask('AIGenerate',{day,snapshot:b.snapshot,ticket:b.ticket})
       clearForm(c,b);c.render()
     }finally{btn.textContent='请关闭后重新预览'}
     return
   }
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
     b.account=r.accounts.at(-1).id;if(r.accounts.length===1)b.hidden=false;break
   case 'bkHide':
     b.hidden=!b.hidden;delete b.highlights;c.render()
     if(!b.hidden){
       const f=await ask('Focus')
       b.highlights=highlights(f);b.lastFocus=f.snapshot;c.render()
     }
     return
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
   clearForm(c,b);delete b.review
   if(r.accounts){b.accounts=r.accounts;b.rev=r.rev;b.cash=r.cash;b.rates=r.rates}
   delete b.highlights;delete b.lastFocus
   b.report=r.report;b.snapshot=r.snapshot;c.render()
   if(b.fromBrief){const ref=b.fromBrief;delete b.fromBrief;return startIdea(c,b,ask,ref)}
   if(b.mine){delete b.mine;b.focus=await ask('Focus');c.render()}
 }
 function personal(c,a,k){
   if(a==='bkFromBrief'){
     books.set(c.v,{ctx:c,fromBrief:{kind:'brief',id:c.v.brief.doc.id,index:Number(k)}})
     c.go('组合');return
   }
   if(a==='bkEnter'||a==='bkMine'){books.set(c.v,{ctx:c,mine:a==='bkMine'});c.go('组合');return}
   const b=books.get(c.v)
   if(!b)return
   if(a==='bkSim'){leave(c.v);c.render();return}
   if(a==='bkLock'||(b.busy&&['bkHide','bkCover'].includes(a))){reset(c);return}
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
   if(a==='paperOpen'&&!books.has(c.v))return Q.action(c,a,k)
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
