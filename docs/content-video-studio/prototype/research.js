let filterText='',sortMode='综合推荐'
function topic(id){
 const base=topics[id%10],cat=s.custom?.[id]
 return {...base,id,name:(cat?cat+' · ':'')+angles[Math.floor(id/10)]+base.name,cat:cat||base.cat,src:s.feed?.[id]||base.src}
}
const lists=['今日推荐','热门趋势','我的收藏','稍后再看','已忽略']
function visible(){
 const data=[s.order,s.order,s.stars,s.later,s.reject][lists.indexOf(s.list)]||s.order
 const items=data.map(topic).filter(t=>(s.list==='已忽略'||!s.reject.includes(t.id))&&(lists.includes(s.list)||s.list===t.cat)&&(t.name+t.cat+t.src+t.desc).toLowerCase().includes(filterText.toLowerCase()))
 if(s.list==='热门趋势'||sortMode==='热度优先')items.sort((a,b)=>b.hot-a.hot)
 if(sortMode==='最新收录')items.reverse()
 return items
}
function navItem(a,ic,t,count,active,col){
 return `<button class="navItem ${active?'on':''}" data-a="${a}">${col?`<i class="dot" style="background:${col}"></i>`:I(ic)}<span>${H(t)}</span>${count===undefined?'':`<small>${count}</small>`}</button>`
}
function topicList(items){
 return items.map(t=>`<article class="topic ${s.focus===t.id?'selected':''}" data-a="focus:${t.id}">
 ${art(t.id%10,'thumb','<small>05:00</small>')}<div class="info"><button class="headline" data-a="focus:${t.id}">${H(t.name)}</button><p>${H(t.desc)}</p>
 <div class="meta"><span class="chip c${s.interests.indexOf(t.cat)%4}">${H(t.cat)}</span><span>${H(t.src)}</span><span>·</span><span>${10+t.id*3} 分钟前</span><span class="heat">${I('fire')} ${t.hot}</span></div></div>
 <div class="row actions">${B('star:'+t.id,'','star',s.stars.includes(t.id)?'gold':'','收藏')}${B('more:'+t.id,'','more','','更多操作')}</div></article>`).join('')||empty('暂无匹配的选题。试试其他关键词，或重新研究。')
}
function detail(t){
 const names=[t.src,...['知乎热榜','B 站热门','YouTube','微博热搜'].filter(x=>x!==t.src).slice(0,2)]
 return `<div class="padded stack">${titlebar('选题详情',B('more:'+t.id,'','more','','管理选题'))}
 ${art(t.id%10||12,'hero',`<span class="badge">${I('spark')} 推荐指数 ${t.score}</span>`)}
 <h1>${H(t.name)}</h1><div class="row">${B('angle','调整角度','pen','outline')}${B('compare',s.compare===null?'对比选题':'与标记题对比','compare','outline')}</div>
 <hr><h3 class="accent">${I('spark')} 为什么值得做</h3><p>${H(t.reason)}</p>
 <details><summary>评分依据与争议</summary>${note('匹配度 40% · 时效性 30% · 可拍性 30%。分数为示例。热门讨论可能有选择偏差，需补充反例和原始数据。')}</details>
 ${titlebar('参考线索 · 3',`<small>示例来源</small>`)}
 ${names.map((n,i)=>`<details class="source"><summary><i>${i+1}</i>${H(n)}</summary>${note(['今天 08:00 · '+t.desc,'昨天 17:10 · '+t.key+'的观察记录','本周 · 争议观点与补充材料'][i]+' 仅演示，未联网核查。')}</details>`).join('')}
 </div>`
}
function research(){
 let items=visible()
 if(!items.some(t=>t.id===s.focus))s.focus=items[0]?.id??0
 const t=topic(s.focus),left=side(`<div class="rail"><h3 class="cap">选题库</h3>
 ${lists.map((l,i)=>navItem('list:'+i,['layers','fire','star','clock','trash'][i],l,[s.order.filter(x=>!s.reject.includes(x)).length,undefined,s.stars.length,s.later.length][i],s.list===l)).join('')}
 ${navItem('history','history','研究历史')}<hr>
 <div class="row between cap">关注方向${B('interests','','plus','','管理关注方向')}</div>
 ${s.interests.map((l,i)=>navItem('interest:'+i,'',l,undefined,s.list===l,palette[i%5])).join('')}<hr>
 <div class="row between cap">信息来源${B('sources','','plus','','添加精确来源')}</div>
 ${navItem('sources','globe',s.scope===1?'只看指定来源':s.scope===2?'热门与指定来源':'全网热门站点')}
 ${navItem('sources','link','精确来源',s.sources.filter(x=>x.on).length)}
 <div class="spacer"></div><button class="schedule" data-a="schedule"><span>${I('clock')} 定时研究 ${I('settings')}</span><small>${s.daily?(s.days.length===7?'每天':s.days.length+' 天 / 周')+' '+s.time:'已暂停'}　·　${s.count} 个选题</small></button></div>`)
 const center=main(`<div class="listHead">${titlebar(s.list,B('research','重新研究','refresh','outline'))}
 <div class="row"><label class="find">${I('search')}${box('find',filterText,'搜索选题、关键词或来源','search')}</label>${select('sort',['综合推荐','热度优先','最新收录'],sortMode)}</div></div>
 <div class="scroll topics">${topicList(items)}</div>`,'topicPanel')
 return [center,left,side(items.length?detail(t):empty('选中一个选题，查看推荐理由和线索。'),true),B(s.project?.id===s.focus?'resume':'choose',s.project?.id===s.focus?'继续写作':'确认选题，开始共创','arrow','primary reverse','',!items.length),'示例研究  ·  '+items.length+' 个选题　·　'+(s.stats||'8 个来源  ·  36 条线索') ]
}
function choose(name){
 const t=topic(s.focus)
 modal('确认选题',field('本期题目',area('chosen',name||t.name,'',2))+note(t.desc)+tip(s.project?'更换选题会重置当前稿件、样片及交付进度。':'接下来 Agent 会和你讨论受众、观点与叙事节奏，再整理文案和脚本。'),'确认并进入访谈',()=>{
 if(!val('chosen'))return false
 const clean=fresh()
 for(const k of Object.keys(clean).slice(Object.keys(clean).indexOf('project')))s[k]=clean[k]
 s.project={...t,id:t.id,name:val('chosen')};s.open=s.stage=1;s.ret=false
 releaseFiles();resetView()
 })
}
Object.assign(A,{
 choose:()=>choose(),resume:()=>go(1),focus(k){s.focus=+k;if(innerWidth<=980)drawer='right';render()},
 list(k){s.list=lists[k];filterText='';go(0)},interest(k){s.list=s.interests[k];filterText='';go(0)},
 star(k){toggle(s.stars,+k);render()},
 more(k){let id=+k;modal(topic(id).name,[['stars','收藏','star'],['later','稍后再看','clock'],['reject','忽略此题','trash']].map(([key,n,ic])=>B('mark'+key+':'+id,(s[key].includes(id)?'取消':'')+n,ic,'outline')).join('')+B('pin:'+id,'标记为对比题','compare','outline'))},
 pin(k){s.compare=+k;closePop();render();toast('已标记。选择另一题，点击「与标记题对比」。')},
 angle(){choose()},compare(){
 const t=topic(s.focus),u=topic(s.compare!==null&&s.compare!==s.focus?s.compare:s.order.find(i=>i!==t.id)??(t.id+1)%10)
 modal('并列比较',`<div class="grid2">${[t,u].map(a=>`<div class="stack">${art(a.id%10,'hero')}<h3>${H(a.name)}</h3>${note(a.reason)}${B('pick:'+a.id,'选择这题','','outline')}</div>`).join('')}</div>`,'合并角度',()=>{choose(t.key+'与'+u.key+'，有什么意想不到的联系？');return false},true)
 },pick(k){s.focus=+k;choose()},
 history(){modal('研究历史',s.history.map((x,i)=>B('past:'+i,x.time+' · '+x.order.length+' 题','history','outline')).join('')||empty('重新研究后，这里会保留上一批选题。'))},
 past(k){Object.assign(s,s.history[k].batch);closePop();A.list(0)},
 interests(){
 modal('管理关注方向',field('方向 · 每行一个，可直接增删改',area('ints',s.interests.join('\n'),'',6))+field('排除词 · 空格分隔',box('ex',s.exclude,'例如 营销 影视剧'))+B('combine','组合前两个方向','plus','outline')+note('设置后点击「重新研究」更新选题，示例会按方向调整排序与标签。'),'保存方向',()=>{
 const arr=[...new Set(val('ints').split('\n').map(x=>x.trim()).filter(Boolean))]
 if(!arr.length){toast('请至少保留一个方向');return false}
 s.interests=arr;s.exclude=val('ex');s.list=lists[0]
 })},
 combine(){const a=val('ints').split('\n');if(a.length>1)$('#ints').value+='\n'+a[0]+' × '+a[1]},
 sources(){
 modal('信息来源',field('研究范围',select('scope',['全网热门站点','只看指定来源','热门与指定来源'],['全网热门站点','只看指定来源','热门与指定来源'][s.scope]))+
 note('默认覆盖各大站点的热门内容。可粘贴 B 站 UP 主、YouTube 频道、聚合站、微博、知乎或网站链接。')+
 s.sources.map((x,i)=>tick('src'+i,x.url,x.on)).join('')+field('添加来源',box('source','','https://www.youtube.com/@channel'))+B('testSource','识别并预览','link','outline')+'<div id="sourceMsg"></div>','保存来源',()=>{
 const link=val('source'),host=A.testSource()
 if(link&&!host)return false
 s.sources.forEach((x,i)=>x.on=$('#src'+i).checked)
 if(host&&!s.sources.some(x=>x.url===link))s.sources.push({url:link,host,on:true})
 s.scope=link&&!$('#scope').selectedIndex?2:$('#scope').selectedIndex
 })},
 testSource(){let host=''
 try{let u=new URL(val('source'));if(/^https?:$/.test(u.protocol)&&!u.username&&!u.password)host=u.hostname}catch{}
 $('#sourceMsg').textContent=host?host+' · '+(/youtube|bilibili/.test(host)?'视频频道':'网页')+' · 示例预览「'+topics[0].name+'」· 未发起请求':'识别失败，请粘贴完整的公开网页地址。'
 return host},
 schedule(){
 modal('定时研究',tick('daily','启用每日研究演示',s.daily)+`<div class="grid2">${field('生成数量 · 1–30',box('count',s.count,'','number','min=1 max=30'))}${field('本地时间',box('time',s.time,'','time'))}</div>
 <div class="row wrap">${[1,2,3,4,5,6,0].map(x=>tick('day'+x,'日一二三四五六'[x],s.days.includes(x))).join('')}</div>${field('每轮探索上限 · 分钟',box('budget',s.budget,'','number','min=1 max=120'))}<div id="nextRun"></div>${note('在「信息来源」中调整范围。此处只预览下次执行时间，不创建系统任务。')}`,'保存设置',()=>{
 const days=readDays()
 if(!days.length||!val('time')||!+val('count')||!+val('budget')){toast('请补全日期、时间、数量和预算');return false}
 Object.assign(s,{days,daily:$('#daily').checked,time:val('time'),budget:clamp(+val('budget'),1,120),count:clamp(Math.floor(+val('count')),1,30)})
 });nextRun()
 },
 research(){
 const src=s.sources.filter(x=>x.on).map(x=>x.host)
 if(s.scope===1&&!src.length){A.sources();return toast('请启用至少一个指定来源')}
 const order=[],custom={},feed={}
 for(let i=0;i<30;i++){
 const t=topics[i%10]
 if(s.exclude&&s.exclude.split(/\s+/).some(w=>(t.name+t.key+t.desc).includes(w)))continue
 const extra=s.interests.filter(x=>!topics.some(t=>t.cat===x))
 if(extra.length&&i%2===0)custom[i]=extra[(i/2)%extra.length]
 else if(!s.interests.includes(t.cat))custom[i]=s.interests[i%s.interests.length]
 if(s.scope&&src.length&&(s.scope===1||i%2===0))feed[i]=src[i%src.length]
 order.push(i)
 }
 order.splice(s.count)
 const stats=(s.scope===1?src.length:8+(s.scope?src.length:0))+' 个来源 · '+(order.length*4)+' 条线索 · 失败 0'
 run('选题研究',['探索方向 · '+s.interests.length+' 项',stats,'聚类、去重与争议核对','生成 '+order.length+' 个示例选题'],()=>{
 const {order:prior,custom:c,feed:f,stats:st}=s
 s.history.unshift({time:new Date().toLocaleString(),order:prior,batch:{order:prior,custom:c||{},feed:f||{},stats:st||''}});s.history.splice(8)
 Object.assign(s,{order,custom,feed,stats,list:lists[0],focus:order[0]||0});filterText='';drawer=''
 },s.interests.join(' / ')+' · '+s.budget+' 分钟上限')
 }
})
function readDays(){return [0,1,2,3,4,5,6].filter(x=>$('#day'+x).checked)}
function nextRun(){
 let d=new Date(),[h,m]=val('time').split(':');d.setHours(+h,+m,0,0)
 const days=readDays()
 if(days.length&&val('time'))while(d<=new Date()||!days.includes(d.getDay()))d.setDate(d.getDate()+1)
 $('#nextRun').textContent=!$('#daily').checked?'已暂停':days.length&&val('time')?'预计下次 · '+d.toLocaleString():'请选择日期和时间'
}
for(const k of ['stars','later','reject'])A['mark'+k]=id=>{toggle(s[k],+id);closePop();render()}
document.addEventListener('input',e=>{
 if($('#nextRun')&&pop.open)nextRun()
 if(e.target.id==='find'){filterText=e.target.value;render();$('#find').focus()}
})
document.addEventListener('change',e=>{if(e.target.id==='sort'){sortMode=e.target.value;render()}})
document.addEventListener('contextmenu',e=>{const t=e.target.closest('.topic');if(t){e.preventDefault();A.more(t.dataset.a.split(':')[1])}})
