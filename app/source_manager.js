'use strict'
// Changes are committed one at a time in the current vault. Closing a draft never saves it.
async function editSources(zone,after){
 const call=(action,params={})=>api('dailySources',{scene:'review',action,...params},zone)
 let {rows}=await call('list')
 let filter='全部',pending='',busy=false,verified='',changed=false
 modal(`<section id="nsBox">
  <header><div><div class="ns-kicker">个人复盘　/　AI 每日新闻</div><h2>新闻源 <small id="nsCount"></small></h2></div>
  <button type="button" data-ns="new" class="primary">＋ 添加新闻源</button></header>
  <div id="nsHome">
   <div class="ns-tools"><input id="nsSearch" type="search" placeholder="搜索来源、域名或方向" aria-label="搜索新闻源">
    <select id="nsCategory" aria-label="按类型选择新闻源"><option value="">全部类型</option>`+
    [...new Set(rows.map(r=>r.category).concat('自定义'))].map(t=>'<option>'+html(t)+'</option>').join('')+`</select>
    <select id="nsArea" aria-label="来源地区"><option value="">全部地区</option><option value="cn">国内</option><option value="world">海外</option></select></div>
   <div id="nsTabs"></div>
   <div id="nsList"></div>
  </div>
  <form id="nsForm" hidden>
   <div class="ns-tools"><label>名称<input id="nsName" required maxlength="40" placeholder="例如　研究周刊"></label>
   <label>地区<select id="nsRegion"><option value="cn">国内</option><option value="world">海外</option></select></label></div>
   <label>公开 RSS / Atom 订阅地址<input id="nsUrl" type="url" required maxlength="1500" placeholder="https://example.org/feed.xml" autocomplete="off" spellcheck="false"></label>
   <label>原文域名（选填）<input id="nsHost" maxlength="253" placeholder="仅当原文与订阅域名不同时填写，如 example.org" autocomplete="off" spellcheck="false"></label>
   <p>只用公开 HTTPS 地址，请勿粘贴密钥或私人订阅。检测会访问该站点，读取标题、日期、摘要与原文链接。入选材料及来源名会交给 DSH 远程分析。</p>
   <div class="ns-tools"><button type="button" data-ns="back">返回</button><button type="button" data-ns="save">保存为停用</button>
   <button type="submit" class="primary" id="nsProbe">检测订阅</button></div>
  </form>
  <div id="nsStatus" role="status"></div>
 </section>`)
 const box=$('nsBox'),pop=$('pop'),form=$('nsForm'),list=$('nsList')
 const filters={'全部':r=>!r.removed,'已启用':r=>r.enabled,'已停用':r=>!r.enabled&&!r.removed,
                '自定义':r=>r.custom,'需检查':r=>!r.removed&&r.health.ok===false,'已移除':r=>r.removed}
 function tell(msg,bad=false){
   if(!box.isConnected)return
   $('nsStatus').textContent=msg
   $('nsStatus').classList.toggle('ns-warn',bad)
 }
 function health(h){
   if(!h.checked)return '尚未检测'
   if(!h.ok)return h.error||'无法连接'
   return '最近条目 '+h.latest.slice(0,10)+'　·　'+h.total+' 条'+(h.withText?'，'+h.withText+' 条含文字':'，仅标题')
 }
 function row(r){
   const label=html(r.name),h=r.health
   const button=(key,text,cls='')=>`<button type="button" class="${cls}" data-ns="${key}" aria-label="${text} ${label}">${text}</button>`
   const actions=r.removed?button('restore','恢复'):pending===r.name?
     button('keep','取消')+button('remove',r.custom?'确认删除':'确认移除','ns-warn'):
     button('check','检测')+button('ask',r.custom?'删除':'移除')+
     `<button type="button" data-ns="toggle" class="ns-switch" role="switch" aria-checked="${r.enabled}" aria-label="${label} ${r.enabled?'已启用，点击停用':'已停用，点击启用'}"></button>`
   return `<div class="ns-row" data-source="${label}">
    <div class="ns-info"><div><strong>${label}</strong><span>${html(r.category)}</span><small>${r.region==='cn'?'国内':'海外'}</small></div>
    <details><summary title="查看订阅地址">${html(r.about)}</summary><code>${html(r.url)}</code></details>
    <small class="${h.ok===false?'ns-warn':''}" title="${html(h.checked?'检测于 '+h.checked.slice(0,16).replace('T',' '):'')}">${html(health(h))}</small></div>
    <div class="ns-controls">${actions}</div></div>`
 }
 function draw(reset=false){
   const query=$('nsSearch').value.trim().toLowerCase(),cat=$('nsCategory').value,area=$('nsArea').value
   const found=rows.filter(r=>(!area||area===r.region)&&(!cat||cat===r.category)&&
     [r.name,r.about,r.url,r.category].join(' ').toLowerCase().includes(query))
   const pos=reset?0:list.scrollTop
   const shown=found.filter(filters[filter])
   $('nsCount').textContent='已启用 '+rows.filter(r=>r.enabled).length+' / '+rows.filter(r=>!r.removed).length
   $('nsTabs').innerHTML=Object.entries(filters).map(([name,fn])=>
     `<button data-ns="filter" data-choice="${name}" aria-pressed="${name===filter}">${name} <small>${found.filter(fn).length}</small></button>`).join('')
   list.innerHTML=shown.map(row).join('')||'<p class="ns-empty">这里暂无来源。可切换筛选条件或添加订阅。</p>'
   list.scrollTop=pos
 }
 function hint(){
   if(rows.some(r=>r.enabled))tell('设置自动保存在本机，原始动态与下次日报共用。已归档日报保持原样。')
   else tell('新闻源已全部停用。启用至少一个含文字的来源后才能生成日报。',true)
 }
 function screen(add){
   pending='';verified='';form.reset();form.hidden=!add;$('nsHome').hidden=add
   box.querySelector('[data-ns=new]').hidden=add
   $('nsProbe').textContent='检测订阅'
   if(add){tell('检测通过后可添加并启用，也可先保存为停用。');$('nsName').focus()}
   else{draw();hint()}
 }
 function source(){
   return {name:$('nsName').value.trim(),region:$('nsRegion').value,url:$('nsUrl').value.trim(),host:$('nsHost').value.trim()}
 }
 async function act(task,el){
   if(busy)return
   const name=el.closest('[data-source]')?.dataset.source
   const focusRow=key=>{
     const row=[...list.querySelectorAll('[data-source]')].find(r=>r.dataset.source===name)
     row?.querySelector('[data-ns="'+key+'"]')?.focus({preventScroll:true})
   }
   if(task==='filter'){filter=el.dataset.choice;pending='';draw(true);hint();return}
   if(task==='new'||task==='back'){screen(task==='new');return}
   if(task==='ask'||task==='keep'){
     pending=task==='ask'?name:''
     draw()
     focusRow(pending?'keep':'ask')
     if(!pending)hint()
     else tell(rows.find(r=>r.name===name).custom?'删除后如需使用，请重新添加。历史日报不受影响。':'移除后仍可从「已移除」恢复。历史日报不受影响。')
     return
   }
   busy=true
   const controls=[...box.querySelectorAll('button,input,select')]
   controls.forEach(b=>b.disabled=true)
   try{
     if(task==='probe'||task==='check'){
       tell('正在检测公开订阅，请稍候…')
       const h=await call(task,task==='probe'?{source:source()}:{name})
       if(!box.isConnected||!pop.open)return
       if(task==='check'){rows.find(r=>r.name===name).health=h;draw();focusRow('check')}
       if(task==='probe'&&h.ok){verified=h.verified;$('nsProbe').textContent='添加并启用'}
       tell((h.ok?'检测通过　':'检测失败　')+health(h),!h.ok)
       return
     }
     const add=task==='add'||task==='save'
     const result=await call(add?'add':task,add?{source:source(),enabled:task==='add',verified}:
       {name,enabled:!rows.find(r=>r.name===name).enabled})
     rows=result.rows;changed=true;pending=''
     if(!box.isConnected||!pop.open){await after();return}
     if(add){
       filter='自定义'
       for(const k of ['nsSearch','nsCategory','nsArea'])$(k).value=''
       screen(false);list.scrollTop=list.scrollHeight
     }else{draw();hint();if(task==='toggle')focusRow('toggle')}
     if(task==='restore')tell('已恢复为停用。可在「已停用」中启用。')
   }catch(e){tell(e.message,true)}
   finally{busy=false;controls.forEach(b=>b.disabled=false)}
 }
 form.oninput=()=>{verified='';$('nsProbe').textContent='检测订阅';tell('检测通过后可添加并启用，也可先保存为停用。')}
 form.onsubmit=e=>{e.preventDefault();act(verified?'add':'probe',form)}
 box.onclick=e=>{
   const el=e.target.closest('[data-ns]')
   if(el)act(el.dataset.ns,el)
 }
 for(const k of ['nsSearch','nsArea','nsCategory'])$(k).oninput=()=>{pending='';draw(true);hint()}
 pop.addEventListener('close',()=>{if(changed)after()},{once:true})
 draw();hint()
}
