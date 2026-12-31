'use strict'
// Public-feed rules are local to the selected shelf. No AI or scheduler setup here.
const KnowledgeRules=(()=>{
 const label={candidate:'仅收候选',auto:'自动归档',paused:'已暂停'}
 const btn=(action,text)=>'<button type="button" data-rule="'+action+'">'+html(text)+'</button>'
 const sources=s=>'<details><summary>检查范围 · '+s.sources.length+' 个来源</summary><p>'+html(s.sources.join('、'))+
   '</p><small>排除词　'+html(s.exclude||'无')+'。可在「订阅」调整，修改来源或排除词后需重新授权自动归档。</small></details>'
 function summary(g){
   const t=g.last
   if(!t)return g.mode==='auto'?'等候下次检查':''
   return '上次命中 '+t.matched+' · 新增 '+t.created+' · 关联 '+t.linked+' · 新版本待核 '+t.pending+
     (t.failed?' · 失败 '+t.failed+'，请检查候选或来源':'')
 }
 async function open(x,call,folder='',refresh=()=>{}){
   const active=()=>typeof practice==='undefined'||x.zone===practice&&$('kn')===host
   const host=$('kn')
   const request=(action,data={})=>call(x,'Rules',{action,...data})
   const here=el=>active()&&$('pop').open&&$('krRules')===el
   const changed=async(el,result,msg)=>{
     if(active())await refresh()
     if(here(el))list(result)
     if(active())toast(msg)
   }
   function list(s){
     const ordered=s.groups.slice().sort((a,b)=>Number(b.folder===folder)-Number(a.folder===folder))
     const available=s.folders.filter(f=>!s.groups.some(g=>g.folder===f))
     const canAdd=available.length&&s.groups.length<32
     const check=s.running?'<b>正在检查公开订阅…</b>':btn('check','立即检查公开订阅')
     modal('<div id="krRules" class="stack"><h2>持续关注</h2>'+
       '<small>'+html(s.enabled?'已开启自动检查 · 每 '+s.hours+' 小时':'自动检查已关闭。可随时手动检查，定时开关保持关闭。')+
       (s.last?'　上次检查 '+html(s.last.slice(0,16).replace('T',' ')):'')+(s.errors?' · '+s.errors+' 个来源异常，请查看订阅设置':'')+'</small>'+
       '<div class="kb-row">'+(canAdd?btn('new','新建规则'):'')+check+'</div>'+
       '<small>检查全部公开订阅和已启用的规则。标题、摘要或节选命中任一关键词即可。每个目录一组规则，最多 32 组。</small>'+
       sources(s)+(ordered.map((g,i)=>'<section class="kb-digest stack"><div class="kb-row"><strong>'+html(g.folder)+
         '</strong><span class="tag">'+label[g.mode]+'</span></div><div>'+html(g.query)+'</div>'+
         '<small>现有候选 '+g.candidates+(summary(g)?'　'+html(summary(g)):'')+'</small><div class="kb-row">'+
         btn('edit:'+i,g.mode==='paused'?'编辑并恢复':'编辑')+
         (g.mode!=='paused'?btn('pause:'+i,'暂停'):'')+btn('remove:'+i,'取消关注')+'</div></section>').join('')||
         '<p>'+(canAdd?'还没有关注规则。新建规则后可先只收候选。':'请先在知识目录新建文件夹。')+'</p>')+
       '<small>暂停或取消会保留已有资料和候选。备份只保留关注词，恢复后默认仅收候选。</small></div>')
     const el=$('krRules')
     el.onclick=async event=>{
       const b=event.target.closest('[data-rule]')
       if(!b||b.disabled||!here(el))return
       b.disabled=true
       try{
         const [action,index]=b.dataset.rule.split(':'),g=ordered[Number(index)]
         if(action==='new'||action==='edit')return edit(s,g,available)
         if(action==='check'){
           const result=await request('check')
           if(!here(el))return
           if(result.running)list(result)
           else await changed(el,result,'公开订阅检查完成。')
           return
         }
         if(action==='remove'&&!confirm('取消对「'+g.folder+'」的关注？已有资料和候选会保留。'))return
         const data={folder:g.folder,seen:s.seen}
         const result=action==='pause'?await request('save',{...data,query:g.query,mode:'paused'}):await request('remove',data)
         await changed(el,result,action==='pause'?'已暂停，恢复时可重新选择处理方式。':'已取消关注。')
       }catch(e){if(here(el))alert(e.message)}finally{b.disabled=false}
     }
     if(s.running){
       const poll=async()=>{
         if(!here(el))return
         try{
           const status=await call(x,'Status')
           if(!here(el))return
           if(status.running)setTimeout(poll,1500)
           else await changed(el,await request('list'),'公开订阅检查完成。')
         }catch(e){if(here(el))toast(e.message)}
       }
       setTimeout(poll,1500)
     }
   }
   function edit(s,g,available,draft=g){
     const target=g?'<strong>目录　'+html(g.folder)+'</strong>':'<label>收录目录<select id="krFolder"><option value="">请选择已有目录</option>'+
       available.map(f=>'<option value="'+html(f)+'"'+(f===(draft?.folder||folder)?' selected':'')+'>'+html(f)+'</option>').join('')+'</select></label>'
     modal('<div id="krRules" class="stack"><h2>'+(g?'编辑规则':'新建规则')+'</h2>'+target+
       field('krQuery','关键词 · 用逗号或换行分隔',draft?.query||'',3,'例如　世界模型，world model','text',300)+
       '<label>命中后的处理<select id="krMode"><option value="candidate">仅收候选，逐篇确认</option>'+
       '<option value="auto"'+(draft?.mode==='auto'?' selected':'')+'>自动归档到目录</option></select></label>'+
       '<small>自动归档仅保存本轮订阅中的公开摘要或节选，新增资料标为「收件箱」。同源只增加关联，内容变化时保留原文并新增待核版本。不会下载全文或调用 AI。</small>'+
       sources(s)+'<small>'+(s.enabled?'规则从下次检查生效。':'当前未开启自动检查。保存后可点「立即检查公开订阅」。')+'</small>'+
       btn('back','返回规则列表')+'</div>','保存规则',async()=>{
         if(!here(el))throw Error('资料区已切换，请重新打开。')
         const target=g?.folder||$('krFolder').value,query=$('krQuery').value.trim(),mode=$('krMode').value
         if(!target||!query.split(/[，,、\n]/).some(q=>q.trim()))throw Error('请选择已有目录并填写关键词。')
         if(mode==='auto'&&!confirm('允许在每次手动或定时检查时，将命中以下任一词的公开订阅摘要或节选自动保存到「'+target+'」？\n'+query+
           '\n将使用当前 '+s.sources.length+' 个订阅来源。已有同源资料可能增加关联或待核版本，不覆盖原文。'))return edit(s,g,available,{folder:target,query,mode})
         const result=await request('save',{folder:target,query,mode,seen:s.seen,allowAuto:mode==='auto'})
         await changed(el,result,'已保存规则 · '+label[mode])
       })
     const el=$('krRules')
     el.onclick=async e=>{
       if(!e.target.closest('[data-rule="back"]')||!here(el))return
       try{const result=await request('list');if(here(el))list(result)}catch(err){if(here(el))alert(err.message)}
     }
   }
   const s=await request('list')
   if(active())list(s)
 }
 return {open}
})()
