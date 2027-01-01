// One request belongs to one turn. A stop, a new question or leaving home revokes it.
function cancelRequest(s){
 s.sentences=null;s.stream=''
 if(!s.request)return
 if(executionBusy(s.execution))stopExecution(s)
 api('voiceCancel',{request:s.request},s.zone).catch(()=>{})
 s.request=''
}
const requestID=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
async function requestFor(s,op,data,ms){
 const request=requestID()
 s.request=request
 let timer
 try{
   return await Promise.race([api(op,{...data,request},s.zone),new Promise((_,reject)=>{
     timer=setTimeout(()=>{
       if(s.request===request)cancelRequest(s)
       reject(Error('查询超时，请稍后再试。'))
     },ms)
   })])
 }finally{
   clearTimeout(timer)
   if(s.request===request)s.request=''
 }
}
function factCard(s,title,detail,extra=''){
 s.card='<h3>'+html(title)+'</h3><p>'+html(detail)+'</p>'+extra
}
function clockAnswer(s,k){
 if(!/^(请问|请|告诉我|帮我查一下|现在|今天|明天|后天|当下|当前|的|是|北京时间|本地时间|已经)*(几点(钟|几分)?|几号|几月几[日号]|星期几|周几|礼拜几|时间|日期|什么时间|什么日期)(了|呢|吗)?$/.test(k))return false
 const now=new Date(), day=k.includes('后天')?2:k.includes('明天')?1:0
 const cn=k.includes('北京时间')
 const zone=cn?'Asia/Shanghai':Intl.DateTimeFormat().resolvedOptions().timeZone
 if(day)now.setDate(now.getDate()+day)
 const date=now.toLocaleDateString('zh-CN',{timeZone:zone,year:'numeric',month:'long',day:'numeric',weekday:'long'})
 const time=now.toLocaleTimeString('zh-CN',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
 s.route='本机时钟'
 factCard(s,s.route,zone)
 speak((day?['','明天是','后天是'][day]:cn?'北京时间，':'本机时间，')+date+(day?'。':'，'+time+'。'))
 return true
}
function weatherIntent(s,k){
 const prev=s.weather
 if(/(?:[一二三四五六七八九十\d]+天|一周)(?:之前|以后|前|后)|[一二三四五六七八九十\d]{2,}天/.test(k)&&/天气|气温|降水|下雨|下雪/.test(k))
   return {error:'暂时只能核实未来一周内的天气。'}
 k=k.replace(/(?:未来|接下来|最近|近|这)?(?:三|3)天/g,'近期')
    .replace(/(?:未来|接下来|最近|近|这)?(?:七天|7天|一星期|一周)/g,'一周')
 const found=cities.filter(city=>k.includes(city))
 const explicit=/天气|气温|温度|下不下雨|下不下雪|下雨|下雪|降雨|降水|雨量|风速|风力|刮风|带伞|冷不冷|热不热|晴天|阴天|多云|有雨|有雪|会冷|会热|几度|空气质量|台风|暴雨|有雾|雾霾|湿度|weather|forecast/i.test(k)
 const when=k.match(/大后天|今天|明天|后天|今日|明日|今晚|明早|明晚|周末|星期六|星期日|星期天|周[六日天]|一周|最近|近期|这几天|未来几天|现在/)?.[0]
 const period=k.match(/上午|下午|晚上|今晚|明早|明晚/)?.[0]
 const unsupported=/昨天|前天|上周|上个|去年|历史|大后天|下周|下个|下星期|未来[一二三四五六七八九十\d]+[天周]|周[一二三四五]|星期[一二三四五]|[一二三四五六七八九十\d]+[月号日点]|台风|空气质量|湿度|雾霾|紫外线|预警|小时后/.test(k)
 // Reuse a city only when the entire follow-up consists of recognised weather terms.
 // Unrecognised place names must never inherit the previous city's coordinates.
 const rest=k.replace(/那么|那|请问|请|帮我|我问的是|我是说|我说的是|换成|换到|还有|看看|改成|重新查询|再查一次|再查|重试|查询一下|查询|查一下|查查|查/g,'')
   .replace(/今天|明天|后天|今日|明日|上午|下午|晚上|明早|今晚|明晚|周末|周六|周日|周天|星期六|星期天|星期日|一周|最近|近期|这几天|未来几天|现在/g,'')
   .replace(/天气|预报|气温|温度|下不下雨|下不下雪|下雨|下雪|降雨|降水|雨量|风速|风力|刮风|带伞|冷不冷|热不热|晴天|阴天|多云|有雨|有雪|会冷|会热|几度|暴雨|有雾|概率|大不大|多少|怎么样|如何|会不会|需不需要|要不要|适不适合|适合|可以|能不能|是否|户外|出去|出门|跑步|拍摄|拍视频|拍照|需要|会|要|的|呢|吧|吗|啊|有|去|还/g,'')
 const follow=prev&&(!rest||found.length&&/^(那|换|我问的是|我是说|我说的是|再查|改|还有|看看)/.test(k)||
   /^(那|那么|换成|我问的是|改成|还有)?[\u4e00-\u9fa5]{2,6}呢$/.test(k)&&!/^第/.test(k)||
   found.some(c=>rest===c||rest===c+'市')||unsupported&&k.length<=10)
 if(!explicit&&(!follow||/新闻|消息|搜索|联网|股价|汇率|航班|任务|记录|来源/.test(k)))return null
 if(unsupported)return {error:'这个时段或指标暂时不能核实。我可以查今天、明后天、周末或未来一周的天气。'}
 const positive=found.filter(c=>!k.includes('不是'+c)&&!k.includes('不要'+c))
 if(positive.length>1)return {error:'请一次指定一个城市，我会逐个查询。'}
 const city=positive[0]||(!rest&&prev?.city)||''
 const day=({最近:'近期',近期:'近期',这几天:'近期',未来几天:'近期',现在:'今天',今日:'今天',今晚:'今天',明日:'明天',明早:'明天',明晚:'明天',星期六:'周六',星期日:'周日',星期天:'周日',周天:'周日'})[when]||when||
    (prev?.day&&(!explicit||!found.length)?prev.day:period?'今天':'近期')
 return {city,day,period:({明早:'上午',今晚:'晚上',明晚:'晚上'})[period]||period||(!when&&!explicit?prev?.period:'')||''}
}
function showForecast(s,r){
   const rows=r.rows.map(d=>'<div class="va-day"><span>'+html(d.label+r.period+' '+d.sky)+'</span><b>'+html(d.low+'～'+d.high+'°')+'</b><span>'+html(d.rain)+'%</span></div>').join('')
   factCard(s,r.city+' · '+r.current,'当前估算 '+r.stamp+' 北京时间',
    '<div class="va-day"><span>时段</span><span>气温</span><span>降水</span></div>'+rows+
    '<a href="'+html(r.url)+'" rel="noreferrer">Open-Meteo ↗</a> · '+html(r.checked.slice(11))+' 查询'+
    (s.choice&&r.forecastId?'<div class="va-actions"><button data-va="explainWeather">让 '+providerName(s.choice)+' 解读</button></div>':''))
}
function offerWeather(s,q,byModel=false){
 s.weather=q;s.waitWeather=true
 s.route='等待联网确认'
 const range=q.city+q.day+q.period
 factCard(s,'查询'+q.city+'天气',range+' · '+(byModel?providerName(s.choice)+' 建议查询。':'')+
   '本次对话只向 Open-Meteo 发送城市中心坐标和预报参数。','<button data-va="weather">允许查天气</button>')
 speak('要联网查'+range+'的天气吗？请直接回答，或点右侧按钮。')
}
async function facts(s,turn,text){
 const k=text.replace(/[^\p{L}\p{N}]/gu,'')
 if(s.report&&!/新闻|消息|搜索/.test(k)&&/来源|什么时候(更新|查)|几点(更新|查)|数据时间|哪来的|什么时候的|从哪/.test(k)){
   const r=s.report
   s.route='天气预报'
   showForecast(s,r)
   speak(r.city+'的天气来自 Open-Meteo。当前估算对应北京时间'+r.stamp+'，查询时间是'+r.checked+'。')
   return true
 }
 if(s.report?.forecastId&&s.choice&&/^(?:那|请|帮我|给我|建议|你觉得)*(?:解读(?:一下)?(?:这份)?预报|解读一下|分析一下|怎么穿|穿什么|需要带伞吗|要带伞吗|有什么出行建议|给些出行和穿衣建议)(?:呢|吧|比较好)?$/.test(k)){
   await previewModel(s,turn,text,[],s.report)
   return true
 }
 if(clockAnswer(s,k)){s.weather=s.report=null;return true}
 const pending=s.waitWeather
 s.waitWeather=false
 const confirmed=pending&&s.weather?.city&&/^(?:好|好的|好啊|好呀|行|可以|允许|同意|确认|确认查询|允许查询|允许查天气|同意查询|确认联网|(?:请|帮我)?(?:查|查查|查询|查一下|查询一下|查天气|联网查)(?:吧|啊)?)$/.test(k)
 if(pending&&/^(不|不要|不行|不允许|不同意|不用|别查了|算了)$/.test(k)){
   s.weather=null;s.route='未联网';speak('好的，不查了。');return true
 }
 const q=confirmed?s.weather:weatherIntent(s,k)
 if(!q){s.weather=s.report=null;return false}
 s.report=null
 if(q.error||!q.city){
   s.weather=q.error?null:q
   s.route='需要确认地点或时间'
   factCard(s,'请确认查询范围','支持 '+cities.length+' 座城市。','<details><summary>查看城市</summary>'+html(cities.join('、'))+'</details>')
   speak(q.error||'我没能确认具体城市，请说右侧列表中的城市名，例如南京。')
   return true
 }
 s.weather=q
 if(confirmed)s.weatherAllowed=true
 if(!s.weatherAllowed){
   offerWeather(s,q)
   return true
 }
 s.route='正在查询天气'
 factCard(s,q.city+' · '+q.day+q.period,'正在核对地点和预报时间…')
 paint()
 try{
   const r=await requestFor(s,'voiceWeather',q,12500)
   if(!current(s,turn))return true
   s.report=r
   s.route='天气预报'
   showForecast(s,r)
   speak(r.text)
 }catch(error){
   if(current(s,turn)){
     s.route='暂时无法核实'
     const reason=clip(error.message,100)||'天气服务暂不可用，请稍后再查。'
     factCard(s,q.city+'天气',reason,'<button data-va="retryWeather">重新查询</button>')
     speak(q.city+'的天气暂时无法确认。'+reason)
   }
 }
 return true
}
