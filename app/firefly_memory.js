'use strict'
// The Firefly view uses the same journal, scopes and approval actions as the workbench.
const FireflyMemory=(()=>{
 const groups=[
   ['全部','rules'],['长期目标','grow'],['在研问题','lab'],['个人偏好','sliders'],['过往判断','check']
 ]
 const category=m=>m.kind==='目标'?(m.scene==='review'&&m.scope==='knowledge'?2:1):m.kind==='偏好'?3:m.kind==='判断'?4:0
 const scope=m=>sc(m.scene)+(m.scene==='review'?' · '+Review.scopeName(m.scope):'')
 const state=m=>`<span class="fm-status" data-on="${m.active}">${html(m.effective)}</span>`
 const reason={
   '候选':'等待你批准。候选不会用于起草。',
   '来源待核':'原始依据发生了变化。请先核对来源，当前版本已暂停引用。',
   '自动暂停':'本版已收到两次或更多有误反馈。请检查依据并修订。',
   '已到期':'已过复查日。核对内容后，可修订日期并重新送审。',
   '停用':'已停止引用。历史版本和依据仍可查看。',
   '驳回':'未通过审阅。可修改后重新提交。'
 }
 function ribbon(){
   const waves=Array.from({length:29},(_,i)=>{
     const a=i*2.8
     return `<path d="M0 ${75+a*.26} C82 ${76-a},110 ${12+a},180 ${48+a*.4} S298 ${-12+a},380 ${86-a*.5} S483 ${128-a*1.7},560 ${34+a*.5}" opacity="${.15+.35*Math.sin(i*.1)}"/>`
   }).join('')
   return `<svg class="fm-waves" viewBox="0 0 560 122" fill="none" aria-hidden="true" stroke="currentColor" stroke-width=".85">${waves}</svg>`
 }
 function open(selected=''){
   const ms=scoped(S.memories),zone=practice
   let group=0,key=selected
   setMain(`<section id="fmDesk">
     <header>${ribbon()}<div><small>${icon('shield',15)}${zone?'隔离练习区':'本机正式库'}　/　个人空间</small>
       <h1>长期记忆</h1><p>${ms.filter(m=>m.active).length} 条生效　·　${ms.filter(m=>m.effective==='候选').length} 条待批准</p></div>
       <div class="fm-actions"><button data-fm-new>${icon('plus',16)}记录记忆</button></div>
     </header>
     <div class="fm-groups">${groups.map(([label,symbol],i)=>`<button data-group="${i}" aria-pressed="${!i}">${icon(symbol)}${label}<b>${i?ms.filter(m=>category(m)===i).length:ms.length}</b></button>`).join('')}</div>
     <div class="fm-filter"><input id="find" type="search" placeholder="搜索主题、内容、匹配词或来源" aria-label="搜索记忆">
       <select id="fmScene" aria-label="场景">${['',...Object.keys(S.scenes)].map(s=>`<option value="${s}" ${s===scene?'selected':''}>${html(sc(s))}</option>`).join('')}</select>
       <select id="kindsel" aria-label="类别">${options(['全部类别',...S.kinds])}</select>
       <select id="eff" aria-label="状态">${options(['全部状态','候选','有效','自动暂停','已到期','来源待核','停用','驳回'])}</select>
     </div>
     <div class="fm-panes"><div id="memlist" aria-label="记忆列表"></div>
       <section id="fmDetail" aria-label="记忆详情"></section></div>
   </section>`,'rules')
   const root=$('fmDesk'),list=$('memlist'),detail=$('fmDetail')
   function render(){
     const query=val('find').toLowerCase(),kind=val('kindsel'),status=val('eff')
     const rows=ms.filter(m=>(!group||category(m)===group)&&(kind==='全部类别'||kind===m.kind)&&
       (status==='全部状态'||status===m.effective)&&
       [m.topic,m.rule,m.except,m.tags,m.evidence,m.basis?.title,m.origin].join(' ').toLowerCase().includes(query))
     list.innerHTML=rows.map(m=>`<button data-mem="${m.id}">
       <span>${html(scope(m))}${state(m)}</span><strong>${html(m.topic)}</strong>
       <small>${html(m.rule)}</small></button>`).join('')||
       `<div class="fm-empty">${icon('rules',30)}<p>${ms.length?'没有匹配的记忆':'还没有记忆'}</p>${ms.length?'<button data-clear>清除筛选</button>':''}</div>`
     focus(rows.find(m=>m.id===key)||rows[0])
     list.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'})
   }
   function focus(m){
     key=m?.id
     for(const b of list.querySelectorAll('[data-mem]'))b.setAttribute('aria-current',String(b.dataset.mem===key))
     detail.scrollTop=0
     if(!m){
       detail.innerHTML=`<div class="fm-empty">${icon('grow',38)}<h2>想让流萤记住什么？</h2>
         <p>从一个长期目标或一条个人偏好开始。<br>写下依据和例外，批准后才会用于对应场景。</p><button data-fm-new>记录一条记忆</button></div>`
       return
     }
     const track=m.counts
     detail.innerHTML=`<div class="fm-label">${icon(groups[category(m)][1])}${html(category(m)===2?'在研问题':m.kind)}
       <span>v${m.rev}　·　${html(m.at.slice(0,10))}</span>${state(m)}</div>
       <h2>${html(m.topic)}</h2><p class="fm-rule">${html(m.rule)}</p>
       <dl><dt>适用范围</dt><dd>${html(scope(m))}　·　${m.pin?'常驻优先':'按内容匹配'}</dd>
       <dt>例外与边界</dt><dd>${html(m.except)}</dd>
       <dt>依据</dt><dd><span>${html(m.evidence||m.origin||'任务提炼')}</span>
        ${m.basis?`<small>${html(m.basis.title)} · v${m.basis.rev}</small>`:''}
        ${m.sources.map(p=>`<small>${html(getTask(p.id)?.title||p.id)} · v${p.rev}</small>`).join('')}</dd>
       ${m.tags?`<dt>匹配词</dt><dd>${html(m.tags)}</dd>`:''}
       <dt>有效期</dt><dd>${m.until?'至 '+html(m.until):'长期'}</dd>
       <dt>本版反馈</dt><dd>有用 ${track.有用||0}　无关 ${track.无关||0}　有误 ${track.有误||0}</dd></dl>
       <p class="fm-hint">${m.active?'可在适用范围内匹配起草。修订会暂停旧版，新版需要重新批准。':reason[m.effective]||''}</p>
       <div class="fm-actions">
       ${m.effective==='候选'?button('approve','批准',m.id,'primary'):''}
       ${m.status==='候选'?button('reject','驳回',m.id):''}
       ${button('history','依据与版本',m.id)+button('revise','修订',m.id)}
       ${m.status==='有效'?button('retire','停用',m.id,'danger'):''}</div>`
   }
   root.onclick=e=>{
     const b=e.target.closest('button')
     if(!b||zone!==practice)return
     if(b.hasAttribute('data-fm-new')){
       const research=group===2
       memoryForm({kind:['经验','目标','目标','偏好','判断'][group],scene:research?'review':scene||'review',scope:research?'knowledge':''})
       if(research)$('mtopic').placeholder='在研问题将作为「个人复盘 · 知识收集」的目标保存'
     }
     if(b.dataset.mem)focus(ms.find(m=>m.id===b.dataset.mem))
     if(b.hasAttribute('data-clear')||b.hasAttribute('data-group')){
       group=Number(b.dataset.group||0)
       for(const tab of root.querySelectorAll('[data-group]'))tab.setAttribute('aria-pressed',String(Number(tab.dataset.group)===group))
       $('kindsel').selectedIndex=0
       if(!b.dataset.group){$('eff').selectedIndex=0;$('find').value=''}
       render()
     }
   }
   $('find').oninput=render
   $('eff').onchange=$('kindsel').onchange=render
   $('fmScene').onchange=()=>{scene=$('fmScene').value;open()}
   render()
 }
 globalThis.addEventListener?.('symbio-interface',()=>{
   if(typeof view!=='undefined'&&view==='rules'&&!!$('fmDesk')!==document.documentElement.hasAttribute('data-helix'))rules()
 })
 return {open}
})()
