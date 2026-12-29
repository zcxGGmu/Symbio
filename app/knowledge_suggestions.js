'use strict'
// Daily suggestions are durable. Neither opening a draft nor previewing sends it.
const KnowledgeSuggestions=(()=>{
 function connect(x,{call,button,ready,issue,load,list}){
   const request=(op,d={})=>call(x,'Suggest'+op,d)
   const panel=(title,inner)=>'<div class="stack kb-dialog ki kv ksg"><h2>'+html(title)+'</h2>'+inner+'</div>'
   const btn=(op,label,k='',cl='')=>button('kbSuggest'+op,label,'',k,cl)
   const setting=s=>s.running?'DSH 正在比对…':s.error||(!s.enabled?'尚未开启':s.active?'自动比对 '+s.ids.length+' 篇长文 · 确认后写入':'自动比对已暂停')
   function banner(){
     const {day,suggestions:s}=issue()
     if(!s)return ''
     const count=s.pending.reduce((n,v)=>n+v.count,0)
     const focus=s.pending.find(v=>v.day===day)||s.pending[0]
     return `<div class="kb-row ksg-bar"><div><b>专题更新建议${count?' · '+count+' 条待确认':''}</b>
       <small>${html(setting(s))}</small></div><div class="kb-row">
       ${focus?btn('Queue','查看待确认 · '+focus.day,focus.day,'kn-primary'):''}
       ${!focus||focus.day!==day?btn('Queue','本期建议',day):''}${!x.zone?btn('Config','比对设置'):''}</div></div>`
   }
   async function refresh(){
     if(!ready())return
     await list(x)
     if(ready())await load(issue().day,true)
   }
   async function configure(){
     const {rows}=await call(x,'List')
     if(!ready())return
     const s=issue().suggestions
     const targets=rows.filter(r=>r.kind==='研究报告'&&r.sources?.length&&!r.pending&&!['已忽略','已撤回'].includes(r.state))
     modal(panel('每日中文简报 · 专题更新建议',
       '<p>每天自动中文解读成功后，最多再请求一次 DSH。仅生成待确认草稿，可能产生额外费用。没有合适材料时不调用。</p>'+
       '<p>将发送勾选长文的标题、正文和本期最多 16 份预设公开材料的标题、摘要或节选及相关中文导读。不发送视频原片、自定义订阅、个人批注和会话。请先核对长文中是否含敏感内容。</p>'+
       '<small>选择 1 至 4 篇。超长文章只比较前部段落。模型变更后需要重新确认。</small>'+
       (targets.map(r=>'<label class="kv-check"><input name="ksgTarget" type="checkbox" value="'+r.id+'" '+(s.ids.includes(r.id)?'checked':'')+'>'+html(r.title)+' · v'+r.version+'</label>').join('')||
         '<p>请先保存一篇带引用的专题长文。</p>')+
       (s.enabled?btn('Off','关闭自动建议，保留待确认内容'):'')+
       '<small>'+html(setting(s))+'</small>'),targets.length?'确认范围并开启自动建议':'',async()=>{
        const ids=[...document.querySelectorAll('input[name=ksgTarget]:checked')].map(e=>e.value)
        await request('Configure',{ids,enable:true})
        await refresh()
        toast('已开启。每天只生成建议，确认前不会改动长文。')
       })
   }
   async function queue(day){
     const q=await request('Queue',{day})
     if(!ready())return
     const s=await request('Status',{day})
     if(!ready())return
     const other=s.pending.filter(e=>e.day!==day)
     const waiting=q.groups.some(g=>g.state==='pending')
     modal(panel('专题更新建议 · '+day,
       (q.at?`<p>${q.at.slice(0,10)===day?'本期自动或手动比对':html(q.at.slice(0,10))+' 补评往期简报'} · ${html(q.model)}</p>
          <small>${q.available} 份可选材料中比对 ${q.screened} 份。${q.partial?'超长旧稿只发送了部分段落。':''}${q.missing? q.missing+' 篇长文因版本或依据变动未参与。':''} 仅依据摘要或节选，采纳前请核对。</small>`:
         '<p>'+(issue().day===day&&!issue().items.length?'本期暂无新增材料，未生成建议。':'本期尚无建议记录。')+'</p>')+
       q.groups.map(g=>`<section class="kb-digest"><b>${html(g.title)}</b>
         <small>原版 v${g.base} · ${g.state==='pending'?g.changes.length+' 条待确认':g.state==='approved'?'已写入 v'+g.version+' · '+g.accepted.length+' 条':'本组已放弃'}</small>
         <div class="kb-row">${g.state==='pending'?btn('Review', '逐条核对',day+'|'+g.id,'on'):''}
           ${button('kbRead','阅读当前长文','file',g.id)}</div></section>`).join('')+
       (q.at&&!q.groups.length?'<p>DSH 未发现值得补充的内容，保留原有长文。</p>':'')+
       (q.skipped?.length?'<details><summary>未采用的例子 · '+q.skipped.length+'</summary>'+q.skipped.map(c=>
        '<p><b>'+html(c.title)+'</b><br>'+html(c.reason)+'</p>').join('')+'</details>':'')+
       (other.length?'<div class="kb-row">其他待确认'+other.map(c=>btn('Queue',c.day+' · '+c.count+' 条',c.day)).join('')+'</div>':'')+
       '<small>'+html(setting(s))+'</small><div class="kb-row">'+
       (s.enabled&&!waiting&&!s.running?btn('Preview','预览本期比对',day):'')+
       (!x.zone?btn('Config','比对设置'):'')+'</div>'))
     $('pop').scrollTop=0
   }
   async function review(day,id){
     const q=await request('Queue',{day}),g=q.groups.find(g=>g.id===id)
     if(!ready())return
     if(g?.state!=='pending')return queue(day)
     const base={run:q.run,day,id}
     modal(panel('核对建议 · 原版 v'+g.base,
       '<b>'+html(g.title)+'</b><small>勾选你同意的段落，可直接编辑。保存时仅收录所选公开材料、追加引用并生成一个新版本。未选中的建议本轮不采用。关闭可留待以后处理。</small>'+
       g.changes.map((c,i)=>`<section class="ki-card"><label class="kv-check"><input type="checkbox" id="ksgPick${i}">采纳${html(c.kind)} · 在第 ${c.paragraph} 段后插入</label>
         <div class="ki-old">${KnowledgeDesk.markdown(c.old)}</div><b>为何值得更新</b><p>${html(c.reason)}</p>
         ${field('ksgText'+i,'拟写入的文字',c.text,5,'','text',1800)}
         <a href="${html(c.url)}" target="_blank" rel="noopener noreferrer">${html(c.title)} ↗</a>
         <small>${html(c.author)} · ${html(c.coverage)} · 原文逐字匹配</small><blockquote>${html(c.quote)}</blockquote></section>`).join('')+
       '<button type="button" id="ksgDismiss">放弃本组建议</button>'),'确认写入已选内容',async()=>{
         const accept=g.changes.flatMap((c,i)=>$('ksgPick'+i).checked?[{id:c.id,text:val('ksgText'+i)}]:[])
         if(!accept.length)throw Error('请先勾选要写入的段落。')
         const saved=await request('Decide',{...base,decision:'approve',confirmed:true,accept})
         await refresh()
         if(ready())await queue(day)
         toast('已写入 '+saved.count+' 处更新，保存为 v'+saved.version+'。')
       })
     $('ksgDismiss').onclick=async()=>{
       if(!confirm('放弃本组所有建议，保持原文不变？'))return
       try{
         await request('Decide',{...base,decision:'dismiss'})
         await refresh()
         if(ready())await queue(day)
       }catch(e){alert(e.message)}
     }
     $('pop').scrollTop=0
   }
   async function preview(day){
     const p=await request('Preview',{day})
     if(!ready())return
     if(p.reason)return modal(panel('本期无需比对','<p>'+html(p.reason)+'</p>'+btn('Queue','返回',day)))
     if(!p.ticket)throw Error(p.runtime.error||'请先检查 DSH 设置。')
     modal(panel('确认比对 · '+day,'<b>'+html(p.titles.join(' / '))+'</b>'+
       '<p id="ksgProgress">发送以上长文和 '+p.screened+' 份候选材料给 '+html(p.runtime.model)+'，可能产生费用。'+
       (p.partial?'超长文章只发送部分段落。':'')+'</p><details><summary>核对发送内容</summary><pre>'+html(p.instructions+'\n\n'+p.prompt)+'</pre></details>'),
       '发送给 DSH 生成建议',async()=>{
         const el=$('ksgProgress')
         el.textContent='正在对照长文。关闭对话框后任务仍继续，稍后可在专题更新建议中查看。'
         const result=await request('Run',{day,signature:p.signature,ticket:p.ticket})
         if(result.reason)throw Error(result.reason)
         await refresh()
         if(ready()&&$('pop').open&&el===$('ksgProgress'))await queue(day)
       })
   }
   async function action(a,k){
     if(a==='kbSuggestConfig')return configure()
     if(a==='kbSuggestQueue')return queue(k)
     if(a==='kbSuggestPreview')return preview(k)
     if(a==='kbSuggestReview')return review(...k.split('|'))
     if(a==='kbSuggestOff'){
       await request('Off')
       await refresh()
       $('pop').close()
       toast('已关闭专题自动建议。')
     }
   }
   return {action,banner}
 }
 return {connect}
})()
