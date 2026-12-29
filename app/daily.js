'use strict'
// The archive is read-only. Editing always creates a separate review note.
const Daily=(()=>{
 const paths={
  filter:'M3 4h18l-7 8v6l-4 2v-8Z',
  back:'M20 12H4m6-6-6 6 6 6',rail:'M3 4h18v16H3zM10 4v16M6.5 8v.1m0 3v.1',
  top:'M12 20V5m-6 6 6-6 6 6',down:'M12 4v15m-6-6 6 6 6-6',size:'M2 18 7 6l5 12M4 14h6m4-3c6-3 7 .5 7 2v5m0-5c-10-2-8 8-1 4',
  moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',sun:'M12 2v2m0 16v2m10-10h-2M4 12H2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v5l4 2',
  copy:'M9 9h12v12H9zM15 6V3H3v12h3',panel:'M3 5h18v13H9l-6 3ZM7 10h9M7 14h6',
  news:'M3 4h14v14a2 2 0 0 0 4 0V9h-4m2 11H5a2 2 0 0 1-2-2ZM7 9h6m-6 4h6',
  globe:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3q8 9 0 18-8-9 0-18Z',
  focus:'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6',exit:'M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6',
  link:'M9 15l6-6M7 10l-3 3a5 5 0 0 0 7 7l3-3m-4-10 3-3a5 5 0 0 1 7 7l-3 3',
  target:'M20 12a8 8 0 1 1-8-8M16 12a4 4 0 1 1-4-4m0 4 8-8m-3 0h3v3',
  go:'M4 12h16m-6-6 6 6-6 6',refresh:'M20 5v6h-6M4 19v-6h6M5 8a8 8 0 0 1 15 3M4 13a8 8 0 0 0 15 3'
 }
 const glyph=(k,n=16)=>paths[k]?'<svg class="ic" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>':icon(k,n)
 const button=(act,title,sym,key='',style='',only=false)=>'<button data-daily="'+act+'" data-key="'+html(key)+'" class="'+style+'" title="'+html(title)+'" aria-label="'+html(title)+'">'+(sym?glyph(sym):'')+(only?'':'<span>'+html(title)+'</span>')+'</button>'
 const tool=(act,title,sym,key='')=>button(act,title,sym,key,'dn-tool',true)
 const two=n=>String(n).padStart(2,'0')
 const dateName=d=>new Date(d+'T12:00:00').toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long'})
 const root=()=>document.getElementById('notebook')
 const orb=(()=>{
   let grid='',dots=''
   // Project points on the front half of the globe. Keep it still while reading.
   const points=['','','']
   for(let i=0;i<1450;i++){
     const angle=i*2.39996323,r=119*Math.sqrt(1-(i/1450)**2)
     const x=(185+r*Math.cos(angle)).toFixed(1),y=(145+r*Math.sin(angle)).toFixed(1)
     points[i%3]+='M'+x+' '+y+'h.1'
   }
   const stars=points.map((path,i)=>'<path d="'+path+'" stroke-width="'+[1,1.6,2][i]+'" stroke-linecap="round" opacity="'+[.55,.8,.9][i]+'"/>').join('')
   for(let x=1;x<10;x++)grid+='<ellipse cx="185" cy="145" rx="'+(120*Math.sin(x*Math.PI/20)).toFixed(1)+'" ry="120"/>'
   for(let y=-108;y<=108;y+=18){
     const w=Math.sqrt(14400-y*y)
     grid+='<path d="M'+(185-w)+' '+(145+y)+'q'+w+' '+(y*.31)+' '+2*w+' 0"/>'
   }
   for(const [x,y,r] of [[93,70,4],[219,63,2],[68,173,4],[279,122,3.7],[300,181,2],[54,53,1.3],[106,39,1.4],[250,16,1.3],[314,47,1.5],[31,112,1.4],[156,98,2],[274,65,1.8]]){
     dots+='<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="#e3f7ff"/>'
     if(r>3)dots+='<circle cx="'+x+'" cy="'+y+'" r="9" stroke="#9ed8ff" opacity=".47" fill="none"/>'
   }
   return '<svg class="dn-orb" viewBox="0 0 348 240" aria-hidden="true"><defs><linearGradient id="dnLight"><stop stop-color="#68e2ff"/><stop offset=".42" stop-color="#519aff"/><stop offset="1" stop-color="#d2a0ff"/></linearGradient></defs><g fill="none" stroke="url(#dnLight)" stroke-width=".85">'+stars+'<g transform="rotate(18 185 145)" opacity=".37"><circle cx="185" cy="145" r="120"/>'+grid+'</g><g transform="rotate(-22 185 145)"><ellipse cx="185" cy="145" rx="183" ry="43"/><ellipse cx="185" cy="145" rx="194" ry="52" stroke-dasharray="2 5"/></g><path stroke="#87e3ff" d="M5 177Q144 7 279 122T365 99"/></g>'+dots+'</svg>'
 })()
 let current=null
 const prefs={scale:1}
 try{
   const level=localStorage.getItem('symbio.daily.font')
   if(['0','1','2'].includes(level))prefs.scale=Number(level)
 }catch{}
 const describe=rule=>{
   const words=rule.include.join('、')
   const title=words?(rule.mode==='all'?'同时包含 ':'')+words:'全部领域'
   return title+(rule.exclude.length?' · 排除 '+rule.exclude.length+' 词':'')
 }
 const filterName=pref=>pref.invalid?'请重设关键词':pref.scope?'关键词 · '+(pref.keywords.include.length||'已过滤'):'关键词'
 function filterButton(pref){
   return button('sources','新闻源 · '+pref.sources.length,'globe','','dn-filter dn-source')+'<button data-daily="keywords" class="dn-filter '+(pref.scope?'is-filtered':'')+'" aria-label="关键词设置" title="'+html(describe(pref.keywords))+'">'+glyph('filter',15)+'<span>'+filterName(pref)+'</span></button>'
 }
 function editKeywords(zone,pref,after){
   const original=pref.keywords
   const words=[...original.include]
   let mode=original.mode,version=0
   const presets=pref.presets
   const choices=Object.entries(presets).map(([key,aliases])=>'<button type="button" data-preset="'+html(key)+'" title="包含 '+html(aliases.join('、'))+'">'+glyph('check',13)+html(key)+'</button>').join('')
   modal('<div class="dn-keywords"><div class="dk-caption">'+glyph('filter',16)+' AI 每日新闻'+(zone?' · 练习区':'')+'</div>'+
     '<h2>关注关键词</h2><p>先在本地筛选标题和摘要，再由 DSH 判断报道是否切题。</p>'+
     '<div class="dk-group"><div class="dk-row"><strong>关注领域</strong><button type="button" id="dkClear">恢复全部领域</button></div>'+
     '<div class="dk-presets">'+choices+'</div><small>预设含中英文相关词。悬停可查看，例如「算力芯片」也匹配 GPU、TPU。</small></div>'+
     '<div class="dk-group"><div class="dk-row"><strong>已选关键词 <small id="dkCount"></small></strong>'+
     '<div class="dk-modes"><button type="button" data-mode="any">任意命中</button><button type="button" data-mode="all">同时命中</button></div></div>'+
     '<div id="dkChips"></div><div class="dk-input"><input id="dkAdd" aria-label="自定义关键词" maxlength="490" placeholder="自定义关键词，如 DeepSeek、Qwen、端侧推理"><button type="button" id="dkPlus">添加</button></div>'+
     '<label for="dkExclude">排除词 <small>选填，命中任一即排除</small></label>'+
     '<input id="dkExclude" maxlength="490" value="'+html(original.exclude.join('、'))+'" placeholder="如 招聘、促销、课程，多个词用逗号分隔"></div>'+
     '<div class="dk-preview"><div class="dk-row"><span id="dkInfo" role="status">近 36 小时 · 预览不调用模型</span><button id="dkPeek" type="button">'+glyph('search',14)+' 预览命中</button></div><div id="dkList"></div></div>'+
     '<p class="dk-note">保存后立即筛选原始动态，下次生成日报时生效。原刊保留。生成时将命中词和公开资料发给 DSH。</p></div>',
     '保存关键词',async()=>{
       const result=await api('dailyKeywords',{scene:'review',keywords:read()},zone)
       await after(result)
       toast(result.scope?'关键词已保存，下次生成按新范围筛选。':'已恢复全部领域。')
     })
   const box=$('content').querySelector('.dn-keywords')
   const input=$('dkAdd'),exclude=$('dkExclude'),peek=$('dkPeek'),info=$('dkInfo'),list=$('dkList')
   const normalize=s=>s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ')
   const find=term=>words.findIndex(w=>normalize(w)===normalize(term))
   const split=text=>text.split(/[,，、;；\n]+/).map(w=>w.trim()).filter(Boolean)
   function clearPreview(){
     version++
     info.textContent='近 36 小时 · 预览不调用模型'
     peek.disabled=false;list.replaceChildren()
   }
   function draw(){
     clearPreview()
     box.querySelectorAll('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',String(find(b.dataset.preset)>=0)))
     if(words.length<2)mode='any'
     box.querySelectorAll('[data-mode]').forEach(b=>{
       b.setAttribute('aria-pressed',String(b.dataset.mode===mode))
       b.disabled=words.length<2&&b.dataset.mode==='all'
     })
     $('dkCount').textContent=words.length+' / 12'
     $('dkChips').innerHTML=words.map((word,i)=>'<button type="button" aria-label="移除 '+html(word)+'" data-remove="'+i+'">'+html(word)+'<span aria-hidden="true">×</span></button>').join('')||
       '<small>全部领域 · 点选上方领域，或输入你想跟踪的词</small>'
   }
   function add(){
     const additions=[]
     for(const word of split(input.value)){
       if(find(word)<0&&!additions.some(w=>normalize(word)===normalize(w)))additions.push(word)
     }
     if(words.length+additions.length>12)throw Error('最多关注 12 个词。')
     if(additions.some(w=>Array.from(w).length>40))throw Error('每个词最多 40 个字符。')
     if(input.value.trim()&&!split(input.value).length)throw Error('请输入有效关键词。')
     if(input.value){words.push(...additions);input.value='';draw()}
   }
   function read(){
     add()
     return {include:[...words],mode,exclude:split(exclude.value)}
   }
   function warn(e){info.textContent=e.message}
   input.oninput=exclude.oninput=clearPreview
   input.onkeydown=e=>{
     if(e.key==='Enter'&&!e.isComposing){e.preventDefault();try{add()}catch(err){warn(err)}}
   }
   box.onclick=e=>{
     const b=e.target.closest('button')
     if(!b||b===peek)return
     try{
       if(b.id==='dkClear'){words.length=0;input.value=exclude.value=''}
       else if(b.id==='dkPlus'){add();input.focus();return}
       else if(b.dataset.preset){
         const idx=find(b.dataset.preset)
         if(idx>=0)words.splice(idx,1)
         else if(words.length>=12)throw Error('最多关注 12 个词。')
         else words.push(b.dataset.preset)
       }else if(b.dataset.mode)mode=b.dataset.mode
       else if(b.dataset.remove!==undefined)words.splice(Number(b.dataset.remove),1)
       draw()
     }catch(error){warn(error)}
   }
   peek.onclick=async()=>{
     let keywords
     try{keywords=read()}catch(error){warn(error);return}
     const token=++version
     peek.disabled=true;info.textContent='正在检查中外公开订阅…';list.replaceChildren()
     try{
       const data=await api('dailyPreview',{scene:'review',keywords},zone)
       if(token!==version||!box.isConnected)return
       info.textContent=data.count?'近 36 小时 · '+data.count+' 条候选 · '+data.sources+' 个来源':
         data.failed.length===data.totalSources?'未能连接订阅源，请检查网络。':'暂无新匹配，试试减少限制或更换关键词。'
       list.innerHTML=data.rows.map(r=>'<a rel="noreferrer noopener" href="'+html(r.url)+'"><small>'+html(r.source)+'　'+html(r.hits.join(' · '))+'</small>'+html(r.title)+'</a>').join('')+
         (data.failed.length?'<small>暂时未连接　'+html(data.failed.join('、'))+'</small>':'')
       peek.scrollIntoView({block:'nearest'})
     }catch(error){if(token===version)warn(error)}
     finally{if(token===version)peek.disabled=false}
   }
   draw()
 }
 const issueKey=row=>row.date+(row.edition?'/'+row.edition:'')
 const preferred=s=>s.entries.find(r=>r.date===s.today&&r.scope===s.pref.scope)
 function rangeInfo(x){
   const s=x.state,p=s.pref
   if(!s.sources.length)return button('sources','尚未启用新闻源，点击管理','globe')
   if(p.invalid)return button('keywords','关键词设置异常，请重新保存','filter')
   const current=x.doc?.report
   const selected=preferred(s)
   const lines=[]
   if(p.scope)lines.push('<span class="dn-klabel">'+glyph('filter',14)+' '+html(describe(p.keywords))+'</span>')
   if(current&&scopeOf(x)!==p.scope){
     lines.push('<span>正在阅读'+(current.keywords?'专题 · '+html(describe(current.keywords)):'综合版')+'</span>')
   }
   if(s.active)lines.push('<span>'+html(s.status.message||'正在准备日报…')+'</span>')
   else if(current&&!selected&&s.entries.some(r=>r.date===s.today)){
     if(s.status.date===s.today&&s.status.stage==='error')lines.push('<span>'+html(s.status.message)+'</span>')
     lines.push(button('generate',p.scope?'生成今日专题':'生成今日综合版','news','','dn-primary'))
   }else if(selected&&current?.date===s.today&&issueKey(selected)!==x.day){
     lines.push(button('read',p.scope?'查看今日专题':'查看今日综合版','go',issueKey(selected)))
   }
   return lines.join('')
 }
 const scopeOf=x=>x.state.entries.find(r=>issueKey(r)===x.day)?.scope
 function syncFilters(x){
   $('dnFilter').innerHTML=filterButton(x.state.pref)
   $('dnRange').innerHTML=rangeInfo(x)
 }
 function close(){
   if(current)clearTimeout(current.timer)
   current=null
 }
 function open(zone,actions){
   close()
   const x=current={zone,actions,day:'',search:'',state:null,serial:0}
   root().innerHTML='<div class="dn-wait">正在打开本机日报…</div>'
   root().scrollTop=0
   update(x)
 }
 const call=(x,op,extra={})=>api(op,{scene:'review',...extra},x.zone)
 function poll(x){
   clearTimeout(x.timer)
   if(x===current)x.timer=setTimeout(()=>update(x),x.state?.active?2500:60000)
 }
 async function update(x,requested=''){
   if(x!==current)return
   const seq=++x.serial
   clearTimeout(x.timer)
   try{
     const state=await call(x,'dailyState')
     if(current!==x||seq!==x.serial)return
     const choice=preferred(state)
     const latest=choice||state.entries[0]
     const switchToChoice=choice&&(!x.state||x.state.pref.scope!==state.pref.scope||!preferred(x.state))
     const selected=state.entries.find(row=>issueKey(row)===requested)||
       (!switchToChoice&&state.entries.find(row=>issueKey(row)===x.day))||latest
     const day=selected?issueKey(selected):''
     const changed=day!==x.day||!x.state
     const newIndex=state.today!==x.state?.today||state.invalid!==x.state?.invalid||
       JSON.stringify(state.entries)!==JSON.stringify(x.state?.entries)
     let doc=day?x.doc:null
     if(day&&(changed||!doc))doc=await call(x,'dailyRead',{date:selected.date,edition:selected.edition})
     if(current!==x||seq!==x.serial)return
     x.day=day;x.doc=doc;x.state=state
     if(changed||!$('dnRail'))paint(x)
     else{
       $('dnControls').innerHTML=controls(x)
       syncFilters(x)
       if(!$('dnScroll').querySelector('article'))$('dnScroll').innerHTML=placeholder(x)
       if(newIndex){
         $('dnCount').textContent=state.entries.length+' 期'
         $('dnInvalid').textContent=state.invalid?'有 '+state.invalid+' 期归档暂时无法读取':''
         $('dnInvalid').hidden=!state.invalid
         $('dnDates').innerHTML=dates(x)
       }
     }
   }catch(e){
     if(current!==x||seq!==x.serial)return
     if(x.state)toast(e.message)
     else root().innerHTML='<div class="dn-wait">'+html(e.message)+button('retry','重试','refresh')+button('back','全部专题','back')+'</div>'
   }finally{if(seq===x.serial)poll(x)}
 }
 function controls(x){
   const s=x.state,c=s.schedule,ok=!!preferred(s)
   const problem=s.status.date===s.today&&s.status.stage==='error'
   const label=!c?'练习区 · 手动生成':!c.enabled?'设置每日生成':(c.failed?'后台异常 · ':c.registered?'每天 ':'仅客户端内 · ')+c.time+' 北京时间'
   return (x.zone?'<small>'+label+'</small>':button('schedule',label,'clock','','dn-time'+(c.enabled&&c.registered&&!c.failed?' dn-enabled':'')))+
     (c?.failed?'<p class="dn-alert">上次后台运行失败，请检查资料盘、登录项及 DSH。客户端打开时也会补试。</p>':'')+
     (s.pref.invalid||(!ok&&s.entries.some(r=>r.date===s.today))?'':ok?'<div class="dn-saved">'+glyph('check',15)+' 今日已归档</div>':s.active?'<div class="dn-working">'+html(s.status.message||'正在生成…')+'</div>':
     (problem?'<p class="dn-alert">'+html(s.status.message)+'</p>':'')+button('generate',problem?'重试今日日报':'生成今日日报','news','','dn-primary'))
 }
 function dates(x){
   const months={}
   for(const row of x.state.entries){
     if(x.search&&!(row.date+' '+row.title+' '+row.label).toLowerCase().includes(x.search.trim().toLowerCase()))continue
     const key=row.date.slice(0,7)
     ;(months[key]??=[]).push(row)
   }
   return Object.entries(months).map(([m,issues],i)=>{
     const expanded=x.search||x.day.startsWith(m)||!i
     return '<details '+(expanded?'open':'')+'><summary>'+glyph('right',14)+m.slice(0,4)+' 年 '+Number(m.slice(5))+' 月 <small>'+issues.length+'</small></summary>'+
       issues.map(n=>'<button data-daily="read" data-key="'+issueKey(n)+'" aria-current="'+(x.day===issueKey(n))+'"><time>'+n.date.slice(8)+' 日'+(n.date===x.state.today?'　今天':'')+'<em title="'+html(n.label)+'">'+(n.scope?'专题':'综合')+'</em></time><b>'+headline(n.title)+'</b></button>').join('')+'</details>'
   }).join('')||'<p class="dn-none">'+(x.search?'未找到相关日报':'生成后按年月归档')+'</p>'
 }
 function placeholder(x){
   const state=x.state,problem=state.status.date===state.today&&state.status.stage==='error'
   return '<div class="dn-empty"><div class="dn-cover">'+orb+'<small>共生　 /　每日观察</small><h2>AI 每日新闻</h2><p>'+dateName(state.today)+'</p></div>'+
    '<h3>'+(state.active?'正在制作今日日报':problem?'本次没有生成日报':'开始第一期日报')+'</h3>'+
    '<p>'+(state.active?html(state.status.message||'正在启动 DSH…'):problem?html(state.status.message):'从国内外公开报道中筛选重要事件，结合多方信息，读懂今天发生的变化。')+'</p>'+
    (state.active?'<div class="dn-loader"></div>':button('generate','生成今日日报','news','','dn-primary'))+
    (!x.zone?button('schedule','定时设置','clock'):'')+'</div>'
 }
 // Keep short Chinese words intact when a headline wraps in the split view.
 const segmenter=Intl.Segmenter?new Intl.Segmenter('zh-CN',{granularity:'word'}):null
 function headline(title){
   if(!segmenter)return html(title)
   const words=segmenter.segment(title)
   return Array.from(words,({segment,isWordLike})=>isWordLike&&segment.length<=7?
     '<span class="dn-word">'+html(segment)+'</span>':html(segment)).join('')
 }
 function story(x){
   const r=x.doc.report
   const total=r.sections.reduce((sum,s)=>sum+s.items.length,0)
   const length=r.sections.reduce((sum,s)=>sum+s.analysis.length+s.watch.length+s.items.reduce((n,e)=>n+e.fact.length,0),r.thesis.length)
   const refs=[]
   const contents=r.sections.map((s,i)=>'<button data-daily="jump" data-key="part'+i+'" class="dn-color'+i+'"><span><i>'+two(i+1)+'</i>'+html(s.category)+glyph('down',13)+'</span><b>'+headline(s.heading)+'</b></button>').join('')
   const sections=r.sections.map((s,i)=>{
     const items=s.items.map(item=>{
       const chips=item.sources.map(source=>{
         refs.push(source)
         return '<a href="'+html(source.url)+'" title="'+html(source.title)+'" rel="noreferrer noopener">'+
            '<span>'+two(refs.length)+'</span> '+html(source.source)+glyph('arrow',12)+'</a>'+button('collect','收集','plus',source.url,'dn-collect')
       }).join('')
       const hits=[...new Set(item.sources.flatMap(src=>src.hits||[]))]
     return '<div class="dn-item"><h4>'+html(item.title)+'</h4><p>'+html(item.fact)+'</p><div class="dn-links">'+chips+(hits.length?'<small>命中　'+html(hits.join(' · '))+'</small>':'')+'</div></div>'
     }).join('')
     return '<section class="dn-part dn-color'+i+'" id="part'+i+'"><div class="dn-events"><div class="dn-cat"><em>'+two(i+1)+'</em>'+html(s.category)+'</div><h3>'+headline(s.heading)+'</h3>'+items+'</div>'+
       '<div class="dn-analysis"><b>'+glyph('target',17)+' 深度解读</b><p>'+html(s.analysis)+'</p><p class="dn-watch"><strong>后续观察</strong>'+html(s.watch)+'</p></div></section>'
   }).join('')
   const sources=refs.map((ref,i)=>'<a href="'+html(ref.url)+'" rel="noreferrer noopener"><em>'+two(i+1)+'</em><span><b>'+html(ref.title)+'</b><small>'+html(ref.source)+'　·　'+html(ref.at.slice(0,16).replace('T',' '))+'　·　'+html(ref.kind)+'</small></span>'+glyph('arrow')+'</a>').join('')
   return '<article><div class="dn-cover">'+orb+
    '<small>'+glyph('globe',17)+' AI 每日新闻 <i></i>'+dateName(r.date)+'<span class="dn-cutoff">·　截至 '+html(r.cutoff.slice(11,16))+'</span></small><h2>'+headline(r.title)+'</h2>'+
    '<p>'+total+' 个事件<span></span>'+refs.length+' 篇原文<span></span>约 '+Math.max(1,Math.ceil(length/400))+' 分钟读完</p></div>'+
    '<div class="dn-inner"><div class="dn-overview"><div class="dn-thesis"><h3>核心观点</h3><p>'+html(r.thesis)+'</p></div>'+
    '<div class="dn-quick" aria-label="本期目录">'+contents+'</div></div>'+sections+
    '<section id="dnRefs"><h3>原文出处 <small>'+refs.length+'</small></h3>'+sources+'</section>'+
    '<div class="dn-colophon"><b>本期采集说明</b><p>本期范围　'+html(r.keywords?describe(r.keywords):'全部领域')+'</p><p>'+html(r.start.slice(0,16).replace('T',' '))+' 至 '+html(r.cutoff.slice(0,16).replace('T',' '))+'（北京时间），共筛选 '+r.candidates+' 条候选报道。</p>'+
    '<p>由 DSH 使用 '+html(r.model)+' 根据公开订阅材料归纳，解读和观察点属于推断，请以原文为准。</p>'+
    (r.failed.length?'<p>本次未连接　'+html(r.failed.join('、'))+'</p>':'')+'</div>'+
    '<div class="dn-end">'+button('top','回到顶部','top')+'</div></div></article>'
 }
 function paint(x){
   const r=x.doc?.report
   root().innerHTML='<div id="dn" class="'+(x.focus?'dn-focus ':'')+(x.drawer?'dn-drawer':'')+'" data-font="'+prefs.scale+'">'+
    '<div id="dnRail"><div class="dn-side-top">'+button('back','全部专题','back')+tool('rail','收起归档','rail')+'</div>'+
    '<div class="dn-side-label"><b>日报归档</b><span id="dnCount">'+x.state.entries.length+' 期</span></div>'+
    '<div class="rv-search">'+glyph('search')+'<input id="dnSearch" type="search" value="'+html(x.search)+'" placeholder="搜索日期、标题或关键词" aria-label="搜索归档"></div>'+
    '<div id="dnDates">'+dates(x)+'</div><small id="dnInvalid" class="dn-alert" '+(x.state.invalid?'':'hidden')+'>有 '+x.state.invalid+' 期归档暂时无法读取</small>'+
    '<div id="dnControls">'+controls(x)+'</div></div>'+
    '<div class="dn-work"><div class="dn-bar">'+tool('rail','切换日报归档','rail')+'<b>分析日报</b>'+button('feed','原始动态','')+button('notes','新闻笔记','')+
    '<div class="dn-spacer"></div><div id="dnFilter">'+filterButton(x.state.pref)+'</div>'+(!x.zone?tool('schedule','定时设置','clock'):'')+
    tool('size','切换字号','size')+tool('theme','全局外观设置','sun')+tool('focus',x.focus?'退出专注':'专注阅读',x.focus?'exit':'focus')+'</div>'+
    '<div id="dnRange">'+rangeInfo(x)+'</div><div class="dn-progress"><i id="dnBar"></i></div><div id="dnScroll">'+(r?story(x):placeholder(x))+'</div>'+
    (r?'<div class="dn-footer">'+button('jump','原文出处','link','dnRefs')+'<div class="dn-spacer"></div>'+button('copy','复制全文','copy')+
      button('note','存为笔记','newmem')+button('ask','问 AI','panel','','dn-primary')+'</div>':'')+'</div></div>'
   $('dnSearch').oninput=e=>{x.search=e.target.value;$('dnDates').innerHTML=dates(x)}
   $('dnScroll').onscroll=()=>{
     const box=$('dnScroll')
     if(box)$('dnBar').style.width=(100*box.scrollTop/Math.max(1,box.scrollHeight-box.clientHeight))+'%'
   }
 }
 function schedule(x){
   const config=x.state.schedule
   modal('<div class="stack"><h2>每日生成设置</h2><div class="checks"><label><input id="dnEnable" type="checkbox" '+(config.enabled?'checked':'')+'>每天自动生成中文日报</label></div>'+
    field('dnTime','生成时间（北京时间）',config.time,0,'','time')+
    '<p>启用后，共生会添加当前用户的 macOS 后台任务。客户端退出后仍可运行。需登录 Mac 并接入资料磁盘，电脑休眠或断网时会延后尝试。每天最多自动尝试 3 次。</p>'+
    '<p>将命中的公开新闻材料与命中词交给 DSH 当前远程模型，每期通常两轮，校验失败可能重试并产生费用。已有日报不会覆盖，关闭计划会移除对应后台任务。</p>'+
    '<small>已启用 '+x.state.sources.length+' 个来源，可在日报工具栏的「新闻源」中管理。</small></div>','保存设置',async()=>{
      const result=await call(x,'dailySchedule',{enabled:$('dnEnable').checked,time:val('dnTime')})
      await update(x)
      toast(result.enabled?(result.registered?'已启用每日生成':'计划未运行，请核对登录项'):'已关闭自动生成')
    })
 }
 // Restore the visible paragraph after toggling the conversation pane or font.
 function bookmark(){
   const box=$('dnScroll')
   if(!current||!box||!box.scrollTop)return ()=>{}
   const selector='.dn-cover,.dn-thesis,.dn-quick,.dn-cat,.dn-part h3,.dn-item,.dn-analysis,#dnRefs h3,#dnRefs a,.dn-colophon'
   const top=box.getBoundingClientRect().top
   const anchors=Array.from(box.querySelectorAll(selector))
   const i=anchors.findIndex(n=>n.getBoundingClientRect().bottom>top)
   if(i<0)return ()=>{}
   const offset=anchors[i].getBoundingClientRect().top-top
   const saved=current
   return ()=>{
     if(current!==saved||!$('dnScroll'))return
     const next=$('dnScroll')
     const anchor=next.querySelectorAll(selector)[i]
     if(anchor)next.scrollTop+=anchor.getBoundingClientRect().top-next.getBoundingClientRect().top-offset
   }
 }
 function position(x){
   const restore=bookmark()
   paint(x)
   restore()
 }
 async function action(x,act,key){
   if(['back','feed','notes'].includes(act)){x.actions[act]();return}
   if(act==='collect'){
     const [date,edition='']=x.day.split('/')
     const result=await call(x,'knowledgeDaily',{date,edition,url:key})
     toast(result.pending?'已关联到已有材料，新版本可在书架核对。':'已收进「知识收集」，保留本期出处。')
     return
   }
   if(act==='retry')return update(x)
   if(act==='sources')return editSources(x.zone,()=>update(x))
   if(act==='keywords'){editKeywords(x.zone,x.state.pref,()=>update(x));return}
   if(act==='schedule'){schedule(x);return}
   if(act==='read'){
     x.drawer=false;$('dn').classList.remove('dn-drawer')
     if(key===x.day){$('dnScroll').scrollTop=0;return}
     return update(x,key)
   }
   if(act==='generate'){
     if(x.state.active)return
     if(!x.state.sources.length)return editSources(x.zone,()=>update(x))
     const pref=x.state.pref
     if(pref.invalid){editKeywords(x.zone,pref,()=>update(x));return}
     modal('<div class="stack"><h2>生成今日日报</h2><p>本次范围　'+html(describe(pref.keywords))+'</p><p>DSH 会根据通过筛选的公开材料和命中词撰写中文分析，远程模型可能计费。若今天已有其他范围的日报，将另存一版。</p></div>','开始生成',async()=>{
       await call(x,'dailyGenerate',{scope:pref.scope})
       await update(x)
     })
     return
   }
   if(act==='rail'){
     if(root().clientWidth<=805)x.drawer=!x.drawer
     else x.focus=!x.focus
     position(x);return
   }
   if(act==='focus'){x.focus=!x.focus;x.drawer=false;position(x);return}
   if(act==='theme')return Appearance.open()
   if(act==='size'){
     prefs.scale=(prefs.scale+1)%3
     try{localStorage.setItem('symbio.daily.font',String(prefs.scale))}catch{}
     position(x);return
   }
   if(act==='top'){$('dnScroll').scrollTop=0;return}
   if(act==='jump'){
     const el=$(key),scroll=$('dnScroll')
     if(el&&scroll.contains(el))scroll.scrollTop+=el.getBoundingClientRect().top-scroll.getBoundingClientRect().top-20
     return
   }
   const {report:r,markdown}=x.doc
   if(act==='copy'){await navigator.clipboard.writeText(markdown);toast('已复制日报及出处。');return}
   if(act==='note')x.actions.copy(r.title,markdown.split('\n').slice(2).join('\n').replace(/\(<(https:[^>]+)>\)/g,'($1)'),r.date)
   if(act==='ask'){
     const selection=getSelection()
     const part=$('dnScroll').contains(selection.anchorNode)?selection.toString().trim():''
     x.actions.discuss(r.title,part||markdown)
   }
 }
 document.addEventListener('click',e=>{
   const target=e.target.closest('[data-daily]')
   if(!target||!current)return
   action(current,target.dataset.daily,target.dataset.key).catch(e=>toast(e.message))
 })
 return {open,close,bookmark,editKeywords,describe}
})()
