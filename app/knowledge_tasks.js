'use strict'
// The queue belongs to the local library. Only its view is tied to this reading session.
const KnowledgeTasks=(()=>{
 const done=row=>!['queued','running'].includes(row.state)
 const retry=row=>['failed','stopped'].includes(row.state)
 function summary(job){
   const n=job.items.length,processed=job.items.filter(done).length
   if(job.running)return processed+' / '+n
   const saved=job.items.filter(i=>i.state==='saved').length
   const failed=job.items.filter(retry).length,skip=n-saved-failed
   return '已保存 '+saved+(skip?' · 跳过 '+skip:'')+(failed?' · 未完成 '+failed:'')
 }
 function cards(jobs){
   const button=(key,caption)=>'<button type="button" data-kq="'+html(key)+'">'+html(caption)+'</button>'
   if(!jobs.length)return '<small>还没有后台任务。</small>'
   return jobs.map((job,i)=>{
     const failed=job.items.filter(retry).length
     const actions=job.running?button('stop','停止任务'):failed?button('retry','重试未完成的 '+failed+' 项'):''
     const rows=job.items.map((r,n)=>'<div class="kq-row"><div><b>'+html(r.title||r.url)+'</b><small>'+
       (r.title?html(r.url)+' · ':'')+html(r.status)+'</small></div>'+
       (!job.running&&retry(r)?button('retry:'+n,'重试'):r.id&&['saved','skipped'].includes(r.state)?button('open:'+n,'打开'):'')+'</div>').join('')
     return '<section data-job="'+html(job.id)+'"><div class="kq-row"><div><strong>'+html(job.folder)+'</strong>'+
       '<small>'+html(new Date(job.created*1000).toLocaleString())+' · '+(job.assistant?'会话 · ':'')+summary(job)+'</small></div>'+
       actions+'</div>'+(job.running?'<progress max="'+job.items.length+'" value="'+job.items.filter(done).length+'"></progress>':'')+
       '<details'+(job.running||!i?' open':'')+'><summary>来源明细</summary>'+rows+'</details></section>'
   }).join('')+'<button type="button" data-kq="clear">清除已结束的记录</button>'
 }
 function connect(x,{call,active,refresh,locate}){
   let jobs=[],seq=0,timer,loaded=false
   const request=(op,data={})=>call(x,'Task'+op,data)
   function badge(){
     const el=$('kdTasks')
     if(!el)return
     const pending=jobs.filter(j=>j.running)
     const current=pending[pending.length-1]
     const failed=jobs[0]?.items.filter(retry).length
     const label=current?'收集 '+summary(current):failed?'任务 · 未完成 '+failed:'收集任务'
     if(el.textContent!==label)el.textContent=label
     el.title=el.getAttribute('aria-label')||'后台收集任务'
   }
   async function update(op='List',data={}){
     const n=++seq
     clearTimeout(timer)
     try{
       const result=await request(op,data)
       if(!active()||seq!==n)return
       const old=jobs
       jobs=result.jobs
       badge()
       const feed=$('kqFeed')
       if(feed&&$('pop').open&&JSON.stringify(old)!==JSON.stringify(jobs))feed.innerHTML=cards(jobs)
       const fresh=loaded?jobs.filter(j=>!j.assistant&&JSON.stringify(j)!==JSON.stringify(old.find(o=>o.id===j.id))):[]
       loaded=true
       for(const j of fresh){
         const prev=old.find(o=>o.id===j.id)
         if(!j.running&&prev?.running)toast('后台收集 · '+j.folder+' · '+summary(j))
         const changed=j.items.filter((r,k)=>r.state==='saved'&&prev?.items[k]?.state!=='saved')
         if(changed.length)await refresh({folder:j.folder,results:changed})
       }
     }finally{
       if(active()&&n===seq&&jobs.some(j=>j.running))timer=setTimeout(()=>update().catch(e=>toast(e.message)),1300)
     }
   }
   async function open(token=''){
     await update()
     if(!active())return
     const job=token&&jobs.find(j=>j.id===token)
     if(token&&!job)throw Error('本机重试记录已清除或过期，请重新粘贴公开链接。')
     return form(job?job.items.filter(retry).map(r=>r.url):[],job?.folder||'')
   }
   async function form(urls=[],folder=''){
     const all=await call(x,'List',{q:''})
     if(!active())return
     const paths=new Set()
     for(const path of [...all.folders.map(f=>f.path),...all.rows.flatMap(KnowledgeDesk.paths)])
       KnowledgeDesk.expand({tree:paths},path)
     const research=typeof AiPanel!=='undefined'&&AiPanel.research?.()
     const choice=folder||x.destination||(research?research.path:x.folder)||''
     const names=[...paths].sort((a,b)=>a.localeCompare(b,'zh'))
     modal('<div class="stack kq-box"><h2>后台收集任务</h2>'+
       '<small>仅访问公开原文，不调用 AI。离开页面可继续，退出应用会中断。最近 30 组记录在本机保留 7 天，不随备份迁移。</small>'+
       '<label>收录到<select id="kqPath"><option value="">'+(names.length?'请选择已有目录':'请先在书架新建目录')+'</option>'+
       names.map(p=>'<option value="'+html(p)+'"'+(choice===p?' selected':'')+'>'+html(p)+'</option>').join('')+
       '</select></label>'+field('kqURLs','公开 HTTPS 链接 · 每行一个，最多 8 个',urls.join('\n'),3,'请勿输入含凭据或私人信息的链接','text',12100)+
       '<button type="button" id="kqReview" class="primary">核对收录范围</button><div id="kqFeed">'+cards(jobs)+'</div></div>')
     const feed=$('kqFeed'),review=$('kqReview')
     const here=()=>active()&&$('pop').open&&$('kqFeed')===feed
     review.onclick=async()=>{
       review.disabled=true
       try{
         const urls=$('kqURLs').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
         const preview=await request('Preview',{folder:$('kqPath').value,urls})
         if(here())confirmTask(preview)
       }catch(e){if(here())alert(e.message)}finally{review.disabled=false}
     }
     feed.onclick=async e=>{
       const btn=e.target.closest('[data-kq]')
       if(!btn||btn.disabled||!here())return
       const [op,num]=btn.dataset.kq.split(':')
       const job=jobs.find(j=>j.id===btn.closest('[data-job]')?.dataset.job)
       btn.disabled=true
       try{
         if(op==='clear'){
           if(confirm('清除本机已结束的任务和会话重试记录？书架文件会保留。'))await update('Clear')
         }else if(op==='stop')await update('Stop',{id:job.id})
         else if(op==='retry'){
           const input=$('kqURLs'),path=$('kqPath')
           if(input.value.trim()&&!confirm('用未完成的链接替换当前输入？'))return
           input.value=job.items.filter((r,i)=>retry(r)&&(num===undefined||Number(num)===i)).map(r=>r.url).join('\n')
           path.value=job.folder
           input.focus()
         }else if(op==='open'){
           $('pop').close()
           await locate(job.items[Number(num)].id,job.folder)
         }
       }catch(err){toast(err.message)}finally{btn.disabled=false}
     }
   }
   function confirmTask(p){
     const count=p.items.filter(r=>r.state==='queued').length
     modal('<div class="stack kq-box"><h2>确认后台收录</h2><strong>目标目录 · '+html(p.folder)+'</strong>'+
       p.items.map(i=>'<div><b>'+html(i.title||i.url)+'</b><small>'+(i.title?html(i.url)+' · ':'')+html(i.status)+'</small></div>').join('')+
       '<small>确认后将自动下载并保存所列公开资料及配图。arXiv 取论文 PDF，GitHub 仓库取当前 ZIP。已有资料只增加关联，不覆盖正文。停止后保留已保存的项目。</small>'+
       '<button type="button" id="kqBack">返回编辑</button></div>',count?'确认收录 '+count+' 份':'',async()=>{
         if(!active())throw Error('资料区已切换，请重新确认。')
         await update('Start',{token:p.token,approve:true})
         if(active())toast('已提交后台收集，可在「收集任务」查看进度。')
       })
     $('kqBack').onclick=()=>form(p.items.map(i=>i.url),p.folder).catch(e=>toast(e.message))
   }
   update().catch(e=>{if(active())toast(e.message)})
   return {open,badge,close(){seq++;clearTimeout(timer)}}
 }
 return {connect,cards,summary}
})()
