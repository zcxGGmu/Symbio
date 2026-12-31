'use strict'
const KnowledgeRadar=(()=>{
 const btn=(op,label,key='',style='')=>'<button type="button" class="'+style+'" data-radar="'+op+'" data-key="'+html(key)+'">'+html(label)+'</button>'
 function connect(x,{call,live,refresh}){
   let serial=0
   async function badge(){
     const host=$('krSignal')
     if(!host)return
     const seq=++serial
     try{
       const s=await call(x,'Radar')
       if(!live()||seq!==serial||host!==$('krSignal'))return
       host.textContent=s.total?'研究雷达 · '+s.total+' 条':'研究雷达'
       const lead=s.items[0]
       if($('krLead'))$('krLead').textContent=lead?lead.topic+' · '+lead.reasons[0]:''
       host.title=s.items[0]?.title||'查看近七日研究线索'
     }catch{if(live()&&seq===serial)host.textContent='研究雷达 · 重试'}
   }
   async function show(series=''){
     modal('<div id="krScan" class="krx stack" aria-live="polite">正在核对专题和近七日线索…</div>')
     const host=$('krScan')
     const alive=()=>live()&&$('pop').open&&host===$('krScan')
     let s,limit=5
     async function scan(){
       s=await call(x,'Radar',{series})
       if(alive())list()
     }
     const key=r=>({key:r.key,token:r.token})
     function list(){
       const card=r=>'<section class="krx-gap"><small>'+html(r.topic)+' · '+html(r.day)+' · '+(r.kind==='feed'?'订阅候选':'已收录')+
         '</small><strong>'+html(r.title)+'</strong><small>'+html(r.reasons.join('　'))+'</small><div class="krx-actions">'+
         (r.hidden?btn('restore','恢复',r.key):btn('inspect','核对线索',r.key,'primary')+btn('hide','略过这条',r.key))+'</div></section>'
       host.innerHTML='<h2>研究雷达</h2><small>'+html(s.start)+' 至 '+html(s.today)+' · 本机缓存与专题新收 · 自动检查'+(s.enabled?'开启':'关闭')+
         (s.last?' · 上次检查 '+html(s.last.slice(0,16).replace('T',' ')):' · 尚无检查记录')+
         (s.errors?' · '+s.errors+' 个来源异常':'')+(s.bad?' · '+s.bad+' 份资料无法读取':'')+'</small>'+
         '<div class="krx-actions">'+btn('watch','持续关注')+btn('topics','研究专题')+btn('reload','刷新本地结果')+'</div>'+
         (s.topics.length?'<label>研究目标<select id="krFilter"><option value="">全部专题</option>'+
             s.topics.map(t=>'<option value="'+html(t.series)+'" '+(t.series===series?'selected':'')+'>'+html(t.title)+'</option>').join('')+
             '</select></label><small>按问题、方向、未解问题和缺口筛选。优先核对口径变化，同一资料可能涉及多个专题。每次最多列 30 条。</small>':
          '<p>先新建一个研究专题，写下问题和方向。需要更多公开材料时，在「持续关注」设置目录关键词。</p>')+
         (s.items.slice(0,limit).map(card).join('')||(s.topics.length?'<p>近七日没有待核对线索。可检查关注规则、暂停状态和公开来源。</p>':''))+
         (s.items.length>limit?btn('more','再看 '+Math.min(5,s.items.length-limit)+' 条'):'')+
         (s.hidden.length?'<details><summary>已略过 · '+s.hidden.length+'</summary>'+s.hidden.map(card).join('')+'</details>':'')
       if($('krFilter'))$('krFilter').onchange=()=>show(val('krFilter'))
     }
     async function inspect(r){
       const d=await call(x,'RadarDetail',key(r))
       if(!alive())return
       const block=(label,text)=>text?'<section><b>'+label+'</b><p>'+html(text)+'</p></section>':''
       const diff=d.diff
       host.innerHTML='<div class="krx-actions">'+btn('list','‹ 研究雷达')+'<small>'+html(d.topic)+' · '+html(d.day)+'</small></div>'+
         '<h2>'+html(d.title)+'</h2><strong>'+html(d.question)+'</strong><small>'+html(d.reasons.join('　'))+'</small>'+
         (diff?'<div class="krx-gap"><b>值得复核的差异</b>'+block(html(diff.origin),diff.before)+block('本次片段',diff.after)+
           '<small>仅提示表述差异。先核对样本、时间与单位，再决定是否调整判断。</small></div>':block('上次结论 · 待核对',d.conclusion))+
         block('已记录的证据缺口',d.gap)+block('下一步验证建议',d.test)+
         '<details '+(!diff?'open':'')+'><summary>'+html(d.author||'本机材料')+' · '+html(d.coverage)+' · 查看'+(d.kind==='feed'?'候选':'材料')+'片段</summary>'+
         '<p>'+html(d.body||'仅标题，请先核实原始出处。')+(d.cut?'…':'')+'</p>'+
         (d.url?'<a href="'+html(d.url)+'" rel="noopener noreferrer" target="_blank">打开原始出处 ↗</a>':'')+'</details>'+
         (d.kind==='feed'?'<small>收录至「'+html(d.folder)+'」。'+(d.update?'新内容需在书架核对版本。':'保存的是订阅提供的内容。')+'跟随目录的会话可读取此资料。</small>':'')+
         '<div class="krx-actions">'+(d.kind==='feed'?btn('save','确认收录到专题',r.key,'primary'):btn('read','回看原文',r.key,'primary'))+
         btn('continue','继续研究',r.key)+btn('hide','略过这条',r.key)+'</div>'
       $('pop').scrollTop=0
     }
     host.onclick=async e=>{
       const b=e.target.closest('[data-radar]')
       if(!b||b.disabled||!alive())return
       const op=b.dataset.radar
       b.disabled=true
       try{
         if(op==='reload'||op==='list')return await scan()
         if(op==='more'){limit+=5;return list()}
         if(op==='topics')return await x.research.show()
         if(op==='watch')return await x.rules(s.topics.find(t=>t.series===series)?.folder||'')
         const row=[...s.items,...s.hidden].find(r=>r.key===b.dataset.key)
         if(!row)return
         if(op==='inspect')return await inspect(row)
         if(op==='continue')return await x.research.show(row.topicId)
         if(['hide','restore','save','read'].includes(op)){
           if(['save','read'].includes(op)&&(x.doc&&KnowledgeEditor.hasDraft(x.zone,x.doc.id)||x.topics?.hasDraft()))throw Error('请先保存当前草稿。')
           const out=op==='read'?await call(x,'RadarDetail',key(row)):await call(x,'RadarSet',{...key(row),choice:op,confirm:true})
           if(!alive())return
           if(out.id){
             $('pop').close()
             if(op==='save'){await refresh();if(live())await x.brief?.checkFollowups(true)}
             if(live())await Knowledge.start({id:out.id,folder:out.folder})
           }else{badge();await scan()}
         }
       }catch(err){if(alive()){list();host.insertAdjacentHTML('afterbegin','<strong role="alert">'+html(err.message)+'</strong>')}}
       finally{b.disabled=false}
     }
     try{await scan()}catch(e){if(alive())host.textContent=e.message}
   }
   return {badge,show}
 }
 return {connect}
})()
