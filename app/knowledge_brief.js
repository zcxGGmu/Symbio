'use strict'
// The daily selection shares the vault, reader, and navigation of the knowledge desk.
const KnowledgeBrief=(()=>{
 const themes=['sky','sea','iris','sand']
 const text=(s,n)=>s.length>n?s.slice(0,n)+'…':s
 const chip=(str,style='')=>'<span class="kb-chip '+style+'">'+html(str)+'</span>'
 // Review the live shelf even when the most recent feed issue is from yesterday.
 function reminders(rows,today){
   const items=[]
   for(const r of rows){
     if(r.trashed||['已撤回','已忽略'].includes(r.state))continue
     const due=r.reviewAt&&r.reviewAt<=today?r.reviewAt:''
     if(!r.pending&&!due)continue
     const reason=[r.pending&&'v'+r.pending+' 待核',due&&(due===today?'今天复查':due+' 到期')].filter(Boolean).join(' · ')
     items.push({id:r.id,title:r.title,reason,pending:!!r.pending,due})
   }
   return items.sort((a,b)=>Number(b.pending)-Number(a.pending)||
     Number(!a.due)-Number(!b.due)||a.due.localeCompare(b.due))
 }
 function connect(x,{call,button,live,reset,render,list,read,status}){
   const review=typeof KnowledgeSuggestions==='undefined'?null:KnowledgeSuggestions.connect(x,{call,button,ready:()=>ready(),issue:()=>data,load,list})
   let data,seq=0,topic='',state='待挑选',limit=0,query='',reviewLimit=3
   const ready=()=>live()&&x.briefHome&&!x.doc&&!x.folder&&!x.q
   const topics=()=>Object.keys(x.status.config.focus.topics)
   const tone=t=>themes[topics().indexOf(t)]||themes[0]
   const tag=t=>chip(t,tone(t))
   const current=id=>x.rows.find(e=>e.id===id&&!['已忽略','已撤回'].includes(e.state))
   const item=k=>data?.items.find(e=>e.key===k)
   const classify=e=>e.filed?(current(e.filed)?.state==='稍后'?'稍后':'已收录'):e.skip?'已略过':'待挑选'
   const getRows=()=>data.items.filter(e=>(!topic||e.topics[topic])&&
     (state==='全部'||classify(e)===state)&&(!query||[e.title,e.body,e.author,...Object.keys(e.topics)].join(' ').toLowerCase().includes(query.toLowerCase())))
   function meta(e){
     return [e.author,e.locator,e.coverage,e.kindOfMatch].map(html).join(' · ')
   }
   function close(){if($('pop').open)$('pop').close()}
   function record(e){
     if(!e?.related)return ''
     const r=current(e.related)
     if(!r)return ''
     const why=e.kindOfMatch==='新版'?'同一来源有更新，收录后请手动核对版本。':e.kindOfMatch==='同名待核'?'标题相同但来源不同，请核对是否为同一材料。':
       '标题共有词　'+(e.common||[]).join('、')+'。仅提示相关性。'
     return `<div class="kb-match"><small>书架对照 · ${html(why)}</small><br>${button('kbRead',text(r.title,95),'file',r.id)}</div>`
   }
   function actions(e){
     if(e.filed)return button('kbRead',classify(e)==='稍后'?'继续精读':'打开已收录资料','',e.filed,'kn-primary')
     if(e.skip)return button('kbRestore','恢复候选','',e.key,'on')
     return button('kbView','看摘要与对照','',e.key,'on')+button('kbDeep','深读','write',e.key)+button('kbSave','收录','plus',e.key)+
       button('kbLater','稍后读','',e.key)+button('kbSkip','略过','',e.key)
   }
   function card(e,i){
     const lead=i===0&&state==='待挑选'
     return `<article class="kb-card${lead?' kb-lead':''}">
       <div class="kb-row">${lead?'<strong>本期首读</strong>':''}${Object.keys(e.topics).map(tag).join('')}<small>${meta(e)}</small></div>
       <button data-kn="kbView" data-value="${e.key}" class="kb-title">${html(e.title)}</button>
       <p>${html(text(e.point||e.body||'本次订阅只有标题，需查看原文后研读。',lead?360:215))}</p>
       ${lead?record(e):''}<div class="kb-row">${actions(e)}</div></article>`
   }
   function results(){
     const all=getRows(),n=limit||x.status.config.focus.limit
     const leadKeys=data.leads.map(e=>e.key)
     const priority=e=>leadKeys.includes(e.key)?leadKeys.indexOf(e.key):99
     all.sort((a,b)=>priority(a)-priority(b))
     return all.slice(0,n).map(card).join('')+(n<all.length?button('kbMore','再看 '+Math.min(12,all.length-n)+' 份 · 剩余 '+(all.length-n),'','', 'kb-more'):'')+
     (all.length?'':`<p class="kb-empty">${x.status.running?'正在检查公开来源，完成后会更新本页。':data.items.length?'此筛选下没有材料，试试其他专题或状态。':!x.status.enabled?'自动收集已暂停。可立即检查一次，或在订阅中启用。':'本期暂无新增匹配。可查看收集明细和订阅设置。'}</p>`)
   }
   function reminderList(){
     const items=reminders(x.rows,Review.stamp())
     if(!items.length)return ''
     const more=items.length-reviewLimit
     return '<section class="kb-reminders" aria-label="今天要复查"><div class="kb-row"><strong>今天要复查 · '+items.length+
       ' 份</strong><small>打开原文核对新版，或在「整理」中调整复查日</small></div>'+
       items.slice(0,reviewLimit).map(i=>'<button type="button" data-kn="kbRead" data-value="'+html(i.id)+'" title="'+html(i.title)+'">'+
         '<span>'+html(i.title)+'</span><small>'+html(i.reason)+'　›</small></button>').join('')+
       (more>0?button('kbMoreReviews','再看 '+Math.min(more,20)+' 份 · 还剩 '+more):'')+'</section>'
   }
   function page(){
     if(!ready())return
     const host=$('knPage')
     if(!data){host.innerHTML='<div class="kn-empty">正在读取本机简报…</div>';return}
     const s=x.status,c=s.config.focus
     const err=data.results.filter(r=>r.error).length
     const total=data.items.length,done=data.items.filter(e=>classify(e)!=='待挑选').length
     const waiting=x.rows.filter(e=>e.state==='稍后')
     const dates=[...new Set([data.day,...data.days])]
     host.innerHTML=`<section class="kb-board">
       <div class="kb-row kb-head"><div><h1>${data.day===Review.stamp()?'今日收集':'往期收集'}</h1><small>${html(data.day)} · ${total} 份材料 · 已处理 ${done} 份</small></div>
       <div class="kb-row">${button('kbSummary','每日简报','rss','','kn-primary')}${button('refresh',s.running?'检查中…':'立即检查','refresh')}${button('kbConfig','研究方向','tune')}</div></div>
       <div class="kb-row">
       <select id="kbDate" aria-label="简报日期">${options(dates,data.day)}</select>
       <small>${s.running?'检查中':!s.enabled?'自动收集已暂停':s.config.hours===24?'每天 08:00':'每 '+s.config.hours+' 小时'}　${data.at?'本期更新于 '+html(data.at.slice(11,16)):''}</small>
       ${button('kbDetails',err?err+' 个来源异常 · 明细':'收集明细','','',err?'on':'')}
       ${button('feeds','公开订阅','rss')}</div>
       <div id="kbReminders">${reminderList()}</div>
       ${review?.banner()||''}
       <div class="kb-picks">${topics().map(t=>`<button data-kn="kbTopic" data-value="${html(t)}" class="${tone(t)} ${topic===t?'chosen':''}">
       <b>${html(t)}</b><span>${data.items.filter(e=>e.topics[t]).length} 份${c.topics[t].enabled?'':' · 暂停'}</span></button>`).join('')}</div>
       <div class="kb-row kb-navigation">${button('kbTopic','全部方向','','',!topic?'on':'')}
       ${button('kbWaiting','稍后精读 · '+waiting.length)}${button('kbShelf','知识书架')}${button('kbReports','专题长文','write')}${button('kvOpen','视频 / 博客写长文','write')}</div>
       <div class="kb-row kb-filter"><input type="search" id="kbQuery" placeholder="筛选本期标题、摘要或出处" aria-label="筛选本期" value="${html(query)}">
       <select id="kbState" aria-label="材料状态">${options(['待挑选','稍后','已收录','已略过','全部'],state)}</select></div>
       <div id="kbResults">${results()}</div></section>`
     $('kbDate').onchange=()=>load(val('kbDate')).catch(e=>toast(e.message))
     $('kbState').onchange=()=>{state=val('kbState');limit=0;page()}
     $('kbQuery').oninput=ev=>{query=ev.target.value.trim();limit=0;$('kbResults').innerHTML=results()}
   }
   async function load(day='',keep=false){
     const n=++seq
     const res=await call(x,'Brief',{day})
     if(!ready()||seq!==n)return
     data=res
     if(!keep){query='';topic='';state='待挑选';limit=0}
     page()
     if(!keep)$('knPage').scrollTop=0
   }
   async function home(){
     close()
     reviewLimit=3
     const filtered=!!x.q
     reset(x);x.request++;x.drawer=false;x.focus=false;x.briefHome=true;x.returnTo=null;$('kdPreview').hidden=true
     data=null
     if(filtered)await list(x)
     if(!ready())return
     render(x)
     await load()
   }
   const note=e=>e&&data.digest?.notes?.[e.key]
   const columns=[['plain','用通俗的话讲，它发现了什么？'],['value','它对我的项目有什么价值？'],['experiment','我可以做什么实验？']]
   function interpretation(v,model){
     const ideas=columns.filter(([k])=>v[k]).map(([k,title])=>
       `<div class="kb-idea kb-${k}"><b>${title}</b><p>${html(v[k])}</p></div>`).join('')
     const research=`<p><b>研究发现　</b>${html(v.finding)}</p><p><b>证据边界　</b>${html(v.limit)}</p>
       <p><b>继续追问　</b>${html(v.next)}</p>`
     return ideas+(ideas?`<details><summary>研究发现、证据边界与追问</summary>${research}</details>`:research)+
       `<details><summary>核对引文 · ${html(model)}</summary>${html(v.quote)}</details>`
   }
   function digest(e){
     const v=note(e)
     if(!v)return '<p>'+html(e.point||'订阅只提供标题。')+'</p>'
     const prior=data.previousDigest,old=prior?.notes?.[e.key]
     return interpretation(v,data.digest.model)+(old?`<details class="kb-prior">
       <summary>对照上次解读 · ${html(prior.at.slice(11,16))}</summary>${interpretation(old,prior.model)}</details>`:'')
   }
   async function interpret(){
     const day=data.day
     const p=await call(x,'DigestPreview',{day})
     if(!ready()||data?.day!==day||!$('pop').open)return
     if(!p.ticket)throw Error(p.runtime.error||'请先配置 DSH 模型。')
     modal(`<div class="stack kb-dialog kt-plan"><h2>中文简报 · ${html(day)}</h2>
       <small>DSH · ${html(p.runtime.model)} · ${html(p.runtime.host)}　发送一次，可能产生费用。</small>
       <p id="kbSend">发送 ${p.count} 份预设订阅的公开标题、范围、摘要或节选，以及共生功能的固定说明。不会发送笔记、会话、自定义订阅、个人研究问题或上次解读。</p>
       <details><summary>查看本次发送内容</summary><pre>${html(p.instructions+'\n\n'+p.prompt)}</pre></details>
       ${x.zone?'':`<label><input id="kbAuto" type="checkbox">同时开启每日自动中文解读，可能持续产生费用</label>
       <small>每个有新推荐的采集日最多自动请求一次，最多 4 份公开材料。模型配置变化后需重新确认。可在每日简报中关闭。${data.interpretation.enabled?'已有自动解读授权，不勾选会沿用原设置。':''}</small>`}</div>`,
       '确认发送并解读',async()=>{
         if(!ready()||data.day!==day)throw Error('请返回原简报。')
         const el=$('kbSend')
         el.textContent='正在解读… 关闭窗口不会取消本次请求。'
         await call(x,'DigestRun',{day,ticket:p.ticket,enable:!!$('kbAuto')?.checked})
         if(!ready()||data.day!==day)return
         await load(day,true)
         if(el===$('kbSend')&&$('pop').open)summary()
       })
   }
   function summary(){
     modal(`<div class="stack kb-dialog kb-daily"><h2>知识简报 · ${html(data.day)}</h2>
     <small>每个方向优先一份材料。${data.digest?'DSH 于 '+html(data.digest.at.slice(11,16))+' 生成解读。研究判断需核实，项目建议和实验供你参考。':'简报摘录订阅内容，尚未经模型解读。'}</small>
     <div class="kb-row">${button('kbInterpret','预览中文解读','', '', 'on')}${button('kbCopy','复制简报 Markdown')}
       ${data.interpretation.enabled?button('kbAutoOff','关闭自动中文解读'):''}</div>
     <small>${data.interpretation.enabled?'每日自动解读已开 · '+html(data.interpretation.model):'默认本机生成，不自动调用模型。'} ${html(data.interpretation.error)}</small>
     ${review?.banner()||''}
     ${data.leads.map(l=>{
       const e=item(l.key)
       return `<section class="kb-digest">${tag(l.topic)}<h3>${html(l.question)}</h3>
       ${e?`<b>${html(e.title)}</b><small>${meta(e)}</small>${digest(e)}
       <div class="kb-row">${button('kbView','核对材料','',e.key)}${e.filed?button('kbRead','打开书架','',e.filed):button('kbSave','收录','',e.key)}</div>`:
       '<small>本期没有其他独立推荐。</small>'}</section>`
     }).join('')||'<p>暂未启用方向。</p>'}</div>`)
   }
   function markdown(){
     return ['# 知识简报 · '+data.day,'以下为来源摘句或标注了模型的中文解读，判断需结合原文核实。项目建议与实验设想由模型提出。',...data.leads.map(l=>{
       const e=item(l.key)
       const v=note(e)
       const ideas=columns.filter(([k])=>v?.[k]).map(([k,title])=>'### '+title+'\n\n'+v[k])
       const body=v?[...ideas,'研究发现　'+v.finding,'证据边界　'+v.limit,'继续追问　'+v.next,
         '> '+v.quote,'解读模型 · '+data.digest.model].join('\n\n'):e?.point||'仅标题'
       return '## '+l.topic+'\n\n'+l.question+'\n\n'+(e?'['+e.title+']('+e.url+') · '+e.author+' · '+e.locator+' · '+e.coverage+'\n\n'+body:'本期没有独立推荐。')
     })].join('\n\n')
   }
   function config(){
     const s=x.status,c=s.config,focus=c.focus
     modal(`<div class="stack kb-dialog"><h2>研究方向</h2>
     <small>四个方向共用公开订阅，任一关键词命中即可入选。专题排除词仅影响本方向。研究问题用于简报和研读。</small>
     ${select('kbPriority','优先方向',topics(),focus.priority)}${select('kbLimit','首先展示多少份',['2','4','6','8','12'],String(focus.limit))}
     ${topics().map((t,i)=>{
       const v=focus.topics[t]
       return `<details ${(!topic&&i===0)||topic===t?'open':''}><summary>${html(t)} · ${v.enabled?'跟踪中':'已暂停'}</summary>
        <div class="stack"><label><input type="checkbox" id="kbOn${i}" ${v.enabled?'checked':''}> 跟踪此方向</label>
        ${field('kbQ'+i,'持续研究的问题',v.question,2,'','text',300)}
        ${field('kbInc'+i,'匹配词（逗号分隔）',v.include,3,'','text',300)}
        ${field('kbExc'+i,'排除词',v.exclude,0,'','text',240)}</div></details>`
     }).join('')}<label><input type="checkbox" id="kbDefaults"> 补齐四方向推荐来源，保留原订阅</label>
     <small>${html(data.presets.join('、'))}。保存后按当前自动收集开关决定是否立即重新检查。</small></div>`,'保存研究方向',async()=>{
       if(!live())throw Error('请返回当前资料区。')
       const next={priority:val('kbPriority'),limit:Number(val('kbLimit')),topics:{}}
       Object.keys(focus.topics).forEach((t,i)=>{
         next.topics[t]={include:val('kbInc'+i),exclude:val('kbExc'+i),question:val('kbQ'+i),enabled:$('kbOn'+i).checked}
       })
       const feeds=$('kbDefaults').checked?[...new Set([...c.feeds,...data.presets])]:c.feeds
       await call(x,'Configure',{config:{...c,focus:next,feeds},seenConfig:c,enabled:s.enabled})
       await status(x)
       if(ready())await load()
     })
   }
   function detail(e){
     modal(`<div class="stack kb-dialog"><h2>${html(e.title)}</h2>
     <small>${meta(e)}</small><a href="${html(e.url)}" rel="noopener noreferrer">打开原始出处 ↗</a>
     ${Object.entries(e.topics).map(([t,words])=>`<div>${tag(t)}　${html(words.join('、'))}</div>`).join('')}
     ${record(e)}<p>${html(e.body||'仅标题，尚无摘要。')}</p>
     <div class="kb-row">${e.filed?button('kbRead','打开已收录资料','',e.filed):e.skip?button('kbRestore','恢复','',e.key):
       button('kbDeep','深读','write',e.key)+button('kbSave','收录','plus',e.key)+button('kbLater','稍后精读','',e.key)+button('kbSkip','略过','',e.key)}</div></div>`)
   }
   function collect(e,later,deep=false){
     const c=Object.keys(e.topics)
     modal(`<div class="stack kb-dialog"><h2>${later?'加入稍后精读':'确认收录'}</h2><b>${html(e.title)}</b><small>${meta(e)}</small>
      ${record(e)}<p>${html(e.body||'仅标题，尚无摘要。')}</p>
      <h3>收录位置</h3>${topics().map(t=>`<label><input name="kbFolder" type="checkbox" value="${html(t)}" ${c.includes(t)?'checked':''}> ${html(t)}</label>`).join('')}
      <small>共享同一份资料，只保存订阅提供的内容。不会自动调用模型。</small></div>`,later?'加入稍后精读':deep?'收录并选择研读范围':'收录并打开',async()=>{
        const subjects=Array.from($('content').querySelectorAll('[name=kbFolder]:checked'),el=>el.value)
        const lead=topic||data.leads.find(l=>l.key===e.key)?.topic
        if(subjects.includes(lead))subjects.unshift(...subjects.splice(subjects.indexOf(lead),1))
        const res=await process(e,later?'later':'save',subjects)
        if(deep&&res?.id&&live()&&x.doc?.id===res.id)await x.topics.choose(res.id,subjects[0])
      })
   }
   async function process(e,mode,subjects=[]){
     if(!live())throw Error('资料区已切换。')
     const day=data.day
     const res=await call(x,'BriefProcess',{day,key:e.key,mode,subjects})
     if(!live())return
     close()
     if(res.id){await list(x);await status(x)}
     if(ready())await load(day,true)
     if(res.id&&mode==='save'&&ready())await read(x,res.id)
     else if(mode==='later')toast('已保存至书架的稍后精读。')
     return res
   }
   function details(){
     modal(`<div class="stack"><h2>收集明细 · ${html(data.day)}</h2>
     <p>本次合并 ${data.duplicates} 份重复，排除 ${data.known} 份库内材料、${data.repeated} 份近期已推送、${data.older} 份过期内容。</p>
     <small>每源最多 30 份，来源计数含常规订阅和目录跟踪。简报按方向筛选最近七天内材料，同日重跑合并结果。保留最近 31 期。</small>
     ${data.results.map(r=>'<div>'+html(r.name)+'　'+html(r.error||r.count+' 份命中')+'</div>').join('')||'<p>尚未检查。</p>'}</div>`)
   }
   async function action(a,k){
     if(a==='kbHome')return home()
     if(a==='kbMoreReviews'&&ready()){
       reviewLimit+=20
       $('kbReminders').innerHTML=reminderList()
       return
     }
     if(a==='kbRead'){close();return read(x,k)}
     if(a==='kbReports')return x.topics.overview()
     if(a==='kbShelf'||a==='kbWaiting'){
       reset(x);x.briefHome=false
       if(a==='kbWaiting')x.filter='稍后'
       render(x);return
     }
     if(!data)return
     if(a.startsWith('kbSuggest'))return review.action(a,k)
     if(a==='kbDate')return load(k)
     if(a==='kbConfig')return config()
     if(a==='kbDetails')return details()
     if(a==='kbSummary')return summary()
     if(a==='kbInterpret')return interpret()
     if(a==='kbAutoOff'){
       data.interpretation=await call(x,'DigestOff')
       if(ready())summary()
       return
     }
     if(a==='kbCopy'){await navigator.clipboard.writeText(markdown());close();toast('已复制本期简报。');return}
     if(a==='kbMore'){limit=(limit||data.config.limit)+12;$('kbResults').innerHTML=results();return}
     if(a==='kbTopic'){topic=k;limit=0;state='待挑选';query='';page();$('knPage').scrollTop=0;return}
     const e=item(k)
     if(!e)throw Error('本期材料有变化，请刷新。')
     if(a==='kbView')return detail(e)
     if(a==='kbDeep')return collect(e,false,true)
     if(a==='kbSave'||a==='kbLater')return collect(e,a==='kbLater')
     if(a==='kbSkip'||a==='kbRestore')return process(e,a==='kbSkip'?'skip':'restore')
   }
   return {page,action,home,ready,refresh:()=>load('',true)}
 }
 return {connect}
})()
