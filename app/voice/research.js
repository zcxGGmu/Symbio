// Never pass the conversation, active task or model prompt to the search adapter.
function sourceLink(row){
 return '<a href="'+html(row.url)+'" rel="noreferrer">'+html(row.host)+' ↗</a>'
}
function headlines(s,result){
 const list=result.rows.map((r,i)=>'<div class="va-hit"><b>'+(i+1)+' · '+html(r.title)+'</b>'+
   '<span>'+sourceLink(r)+' · '+html(r.date)+'</span><button data-va="readHit" data-hit="'+i+'">读取原文</button></div>').join('')
 factCard(s,'搜索结果 · '+result.source,result.checked+' 查询，标题尚未核实。',list)
}
async function publicLookup(s,turn,params){
 const reading=!!params.url
 s.route=reading?'正在读取原文':'正在搜索'
 factCard(s,s.route,params.url||params.query)
 paint()
 try{
   const result=await requestFor(s,reading?'voiceRead':'voiceSearch',params,23000)
   if(!current(s,turn))return
   if(reading){
     s.route='原文摘录'
     s.article=result
     factCard(s,result.title,result.checked+' 读取',sourceLink(result)+'<div class="va-review">'+html(result.summary)+'</div>')
     result.card=s.card
     speak('我从网页正文中摘出了这些内容。'+result.summary)
   }else{
     s.route='检索标题'
     s.results=result
     headlines(s,result)
     speak('找到'+result.rows.length+'条线索，尚未核实原文。'+result.rows.slice(0,2).map((r,i)=>
       '第'+(i+1)+'条，'+clip(r.title,46)+'。').join('')+'可以说，读第一条。')
   }
 }catch(e){
   if(!current(s,turn))return
   s.route='暂时无法核实'
   s.retry=params
   factCard(s,reading?'未读到正文':'未取得有效来源',clip(e.message,110),
     '<div class="va-review">'+html(params.url||params.query)+'</div><button data-va="retryPublic">'+
     (reading?'重新读取':'重新搜索')+'</button>')
   speak(reading?'这次没能读取网页正文，不能据此总结。':'没有取得符合条件的公开来源，暂时无法核实。')
 }
}
function offerSearch(s,query,range){
 s.lookup={query,range}
 const scope={today:'今天',week:'近七天',all:'不限日期'}[range]
 factCard(s,'公开搜索 · '+scope,'向 Exa 发送以下关键词和日期范围，请确认没有私人信息。',
   '<div class="va-review">'+html(query)+'</div><button data-va="search">确认搜索</button>')
 s.route='等待联网确认'
 speak('请先核对右侧的搜索词。同意后点击按钮，或说出按钮上的文字。')
}
function publicIntent(s,turn,text){
 const k=text.replace(/[^\p{L}\p{N}]/gu,'')
 const pending=s.lookup,retry=s.retry
 s.lookup=s.retry=null
 if(retry&&(k==='重试'||k==='再试一次'||k===(retry.url?'重新读取':'重新搜索'))){
   publicLookup(s,turn,retry)
   return true
 }
 if(pending&&k===(pending.url?'确认读取':'确认搜索')){
   publicLookup(s,turn,pending)
   return true
 }
 if((s.results||s.article)&&/来源|出自哪里|从哪|什么时候发布|消息可靠吗|原文在哪|有哪些依据/.test(k)){
   if(s.article){
     const r=s.article
     s.card=r.card;s.route='原文摘录'
     speak('刚才摘录的是'+r.host+'的网页。读取时间为'+r.checked.slice(0,16)+'。')
   }else{
     const r=s.results
     headlines(s,r);s.route='检索标题'
     speak('搜索结果来自'+r.rows.map(h=>h.host).join('、')+'。右侧有原文链接和检索到的日期。')
   }
   return true
 }
 const read=k.match(/^(?:请|帮我|那|再|给我|读|读一下|阅读|看看|总结|打开|说说)*(?:第)?([一二两三123])(?:条|篇|个)(?:消息|新闻|的)?(?:原文|内容|正文|呢|吧)?$/)
 if(s.results&&(read||/^(读|阅读|总结)(一下)?(这条|这篇)?(原文|正文)$/.test(k))){
   const i=read?'一二三'.indexOf(read[1].replace('两','二')):-1
   const row=s.results.rows[i>=0?i:Number(read?.[1]||1)-1]
   if(!row){speak('这组搜索结果里没有这一条。');return true}
   s.article=null
   publicLookup(s,turn,{url:row.url})
   return true
 }
 const url=text.match(/https?:\/\/[^\s，。！？、）】]+/i)?.[0]
 if(!url&&/股价|大盘|行情|涨停|跌停|汇率|航班|火车票|列车时刻|实时价格|金价|油价|现在.*(多少钱|报价)|路况|比分/.test(k)){
   s.results=s.article=null
   s.route='暂时无法核实'
   speak('我还没有接入这类实时数据，无法核实。请直接查看对应的官方数据源。')
   return true
 }
 const news=/新闻|快讯|资讯|头条|新消息|新动态|最新|最近.{0,20}(大事|发生|动态|消息|值得关注)|今天.{0,20}(大事|发生|动态|消息|发布)/.test(k)
 const search=/联网|上网查|网上查|搜一下|搜索|搜一搜|查一下|检索|帮我搜|查一查|查查/.test(k)
 if(!url&&!news&&!search)return false
 if(!url&&/昨日|昨天|去年|上个月|上周|明天|后天|前天/.test(k)&&news){
   speak('时效新闻目前只核对今天或最近七天的检索日期。请换一个时间范围。')
   return true
 }
 s.weather=s.report=s.article=s.results=null
 if(url){
   if(!/^https:\/\//.test(url)){speak('请提供公开的 HTTPS 网址。');return true}
   s.lookup={url}
   factCard(s,'读取公开网页','仅访问下方公开地址，在本机提取正文。','<div class="va-review">'+html(url)+'</div><button data-va="readPage">确认读取</button>')
 }else{
   const query=text.replace(/^(请|帮我|给我|在网上|网上|上网|联网|查一下|搜索一下|搜一下|搜一搜|搜索|查一查|查查|检索|查|搜)+/,'').replace(/[?？。！!]+$/,'').trim()
   if(!query||query.length>100){speak('请提供一百字以内的公开搜索关键词。');return true}
   const range=/今天|今日/.test(k)?'today':news||/最近|近期|本周/.test(k)?'week':'all'
   offerSearch(s,query,range)
   return true
 }
 s.route='等待联网确认'
 speak('请先核对右侧的公开网址。同意后点击按钮，或说出按钮上的文字。')
 return true
}
