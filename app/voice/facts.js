// One request belongs to one turn. A stop, a new question or leaving home revokes it.
function cancelRequest(s){
 s.sentences=null;s.stream=''
 if(!s.request)return
 api('voiceCancel',{request:s.request},s.zone).catch(()=>{})
 s.request=''
}
async function requestFor(s,op,data,ms){
 const request=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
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
 const found=cities.filter(city=>k.includes(city))
 const explicit=/天气|气温|温度|下不下雨|下不下雪|下雨|下雪|降雨|降水|雨量|风速|风力|刮风|带伞|冷不冷|热不热|晴天|阴天|多云|有雨|有雪|会冷|会热|几度|空气质量|台风|暴雨|有雾|雾霾|湿度|weather|forecast/i.test(k)
 const when=k.match(/大后天|今天|明天|后天|今日|明日|今晚|明早|明晚|周末|星期六|星期日|星期天|周[六日天]|最近|近期|这几天|未来几天|现在/)?.[0]
 const period=k.match(/上午|下午|晚上|今晚|明早|明晚/)?.[0]
 const follow=prev&&(found.some(c=>k===c||k===c+'市')||/^(那|那么|换成|换到|再查|还有|看看|我问的是|我是说|我说的是|查一下|帮我查|请查)?(今天|明天|后天|现在|上午|下午|晚上|明早|今晚|明晚|周末|周六|周日|星期六|星期天|星期日|最近|这几天|[\u4e00-\u9fa5]{2,5}市?呢|重试|再查一次)?(上午|下午|晚上)?(呢|吧|啊|怎么样|如何|适合.{0,8}吗)?$/.test(k)||
    found.length&&/^(那|换|我问的是|我是说|我说的是|再查|改|还有|看看)/.test(k)&&!/新闻|消息|最近发生|搜索/.test(k)||/适合.*(拍|出门|户外|跑步)|要.*伞/.test(k))
 if(!explicit&&!follow)return null
 if(/昨天|前天|上周|上个|去年|历史|大后天|下周|下个|下星期|周[一二三四五]|星期[一二三四五]|[一二三四五六七八九十\d]+[月号日]|台风|空气质量|湿度|雾霾|紫外线|预警|小时后/.test(k))
   return {error:'这个时段或指标暂时不能核实。我可以查今天、明后天和周末的天气。'}
 if(found.length>1&&!/不是/.test(k))return {error:'请一次指定一个城市，我会逐个查询。'}
 const change=/^(那|那么|换成|我问的是|我是说|我说的是|改成|还有)/.test(k)
 const place=k.replace(/请问|帮我|查一下|看看|查查|那|明天|今天|后天|最近|现在|周末|这几天|下午|上午|晚上|的/g,'').match(/^(.{2,8})天气/)?.[1]
 const unknown=!found.length&&(!prev?.city||place||change&&!when&&!period&&!/雨|雪|伞|风|出门|户外/.test(k)||
   /[\u4e00-\u9fa5]{2,}市|^.{2,5}呢$/.test(k)&&!when&&!period&&!explicit&&!/再查一次/.test(k))
 const city=unknown?'':found.find(c=>!k.includes('不是'+c))||prev?.city
 const day=({最近:'近期',近期:'近期',这几天:'近期',未来几天:'近期',现在:'今天',今日:'今天',今晚:'今天',明日:'明天',明早:'明天',明晚:'明天',星期六:'周六',星期日:'周日',星期天:'周日',周天:'周日'})[when]||when||
    (prev?.day&&(!explicit||!found.length)?prev.day:period?'今天':'近期')
 return {city,day,period:({明早:'上午',今晚:'晚上',明晚:'晚上'})[period]||period||(!when&&!explicit?prev?.period:'')||''}
}
async function facts(s,turn,text){
 const k=text.replace(/[^\p{L}\p{N}]/gu,'')
 if(s.report&&/来源|什么时候(更新|查)|几点(更新|查)|数据时间|哪来的|什么时候的|从哪/.test(k)){
   const r=s.report
   s.route='天气预报'
   s.card=r.card
   speak(r.city+'的天气来自 Open-Meteo。当前估算对应北京时间'+r.stamp+'，查询时间是'+r.checked+'。')
   return true
 }
 if(clockAnswer(s,k)){s.weather=s.report=null;return true}
 const confirmed=s.weather&&!s.weatherAllowed&&/^(确认查询|允许查询|允许查天气|同意查询|确认联网)$/.test(k)
 const q=confirmed?s.weather:weatherIntent(s,k)
 if(!q){s.weather=s.report=null;return false}
 s.report=null
 if(q.error||!q.city){
   s.weather=q.error?null:q
   s.route='需要确认地点或时间'
   speak(q.error||'请告诉我具体城市，例如南京、上海或杭州。我不会读取你的位置。')
   return true
 }
 s.weather=q
 if(confirmed)s.weatherAllowed=true
 if(!s.weatherAllowed){
   s.route='等待联网确认'
   factCard(s,'查询'+q.city+'天气','本次对话只向 Open-Meteo 发送所查城市的中心坐标和预报参数。','<button data-va="weather">允许查天气</button>')
   speak('要联网查'+q.city+'的天气吗？本次对话只发送城市坐标和预报参数。同意的话，请按右侧按钮，或说出按钮上的文字。')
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
   const rows=r.rows.map(d=>'<div class="va-day"><span>'+html(d.label+q.period+' '+d.sky)+'</span><b>'+html(d.low+'～'+d.high+'°')+'</b><span>'+html(d.rain)+'%</span></div>').join('')
   factCard(s,r.city+' · '+r.current,'当前估算 '+r.stamp+' 北京时间',
    '<div class="va-day"><span>时段</span><span>气温</span><span>降水</span></div>'+rows+
    '<a href="'+html(r.url)+'" rel="noreferrer">Open-Meteo ↗</a> · '+html(r.checked.slice(11))+' 查询')
   r.card=s.card
   speak(r.text)
 }catch{
   if(current(s,turn)){
     s.route='暂时无法核实'
     factCard(s,q.city+'天气','未取得有效数据。请检查网络，或稍后再查。','<button data-va="retryWeather">重新查询</button>')
     speak('这次没能核实'+q.city+'的天气，暂时无法确认。')
   }
 }
 return true
}
