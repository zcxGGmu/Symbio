'use strict'
const KnowledgeReflection=(()=>{
 const labels=['支持','反驳','不确定']
 function summary(r){
   const {span:s,counts:c,previous:p}=r
   const lines=[s.name+' · 个人认知复盘',s.start+' 至 '+s.end+(s.partial?'（本期尚未结束）':''),
     '上期为 '+s.previous+' 至 '+s.previousEnd,
     '本期涉及 '+c.judgments+' 个判断，新建 '+c.created+' 个，调整 '+c.changes+' 次，维持 '+c.maintained+' 次。',
     '首次验收 '+c.accepted+' 项，上期 '+p.accepted+' 项。本期重新验收 '+c.rechecks+' 次。',
     '按期末标记和目前可核对的依据统计，'+labels.map(k=>k+' '+c.labels[k]).join('，')+'。更正 '+c.corrected+' 次，待核 '+c.invalid+' 条。']
   for(const e of r.events)lines.push(e.at+' · '+e.title+' · '+e.choice+'\n'+e.before+' → '+e.after+'\n理由为「'+e.reason+'」。')
   for(const a of r.patterns)lines.push('「'+a.condition+'」本期反驳 '+a.count+' 次，上期 '+a.previous+' 次。本期同条件支持 '+a.support+' 次。共同条件仍需验证。')
   for(const g of r.gaps)lines.push(g.title+' 有 '+g.count+' 份材料，当前没有有效验收。')
   for(const m of r.revisit)lines.push('复查「'+m.title+'」 · '+m.state)
   return lines.concat(['','下一步',...r.suggestions]).join('\n')
 }
 function render(r,btn){
   const {span:s,counts:c,previous:p}=r
   const stat=(label,value,old)=>'<div><small>'+label+'</small><strong>'+value+'</strong><small>上期 '+old+'</small></div>'
   const decision=e=>btn('reflectionOpen',e.title+' ›',e.id)
   const pattern=a=>'<section class="krx-gap kj-warn"><b>'+html(a.condition)+'</b>'+
     '<p>'+(a.count>1?'本期 '+a.count+' 次反例':'跨期重复 · 本期 1 次反例')+'，上期 '+a.previous+' 次。本期同条件支持 '+a.support+' 次。</p>'+
     '<details><summary>核对反例与判断</summary>'+[...a.cases.map(v=>['本期',v]),...a.earlier.map(v=>['上期',v])].map(([when,v])=>
       '<div>'+html(when+' · '+v.task)+' '+decision(v)+'</div>').join('')+'</details></section>'
   return '<div id="kjReport" class="stack"><div class="krx-actions">'+btn('all','‹ 全部判断')+
     btn('copyReport','复制摘要')+'</div><h2>'+html(s.name)+' · 认知复盘</h2>'+
     '<div class="krx-actions">'+btn('reflectionPrevious','‹ 上期')+
     '<input type="month" aria-label="选择月份或季度内的月份" id="kjMonth" value="'+s.month+'" max="'+s.today.slice(0,7)+'">'+
     btn('reflectionMonth','月报','',s.unit==='month'?'primary':'')+btn('reflectionQuarter','季报','',s.unit==='quarter'?'primary':'')+
     (s.next?btn('reflectionNext','下期 ›')+btn('reflectionToday','回到本期'):'')+'</div>'+
     '<small>'+s.start+' 至 '+s.end+(s.partial?' · 本期尚未结束':'')+'<br>上期 '+s.previous+' 至 '+s.previousEnd+' · 按自然月或季度</small>'+
     '<div class="kj-metrics">'+stat('涉及判断',c.judgments,p.judgments)+stat('调整次数',c.changes,p.changes)+
     stat('首次验收',c.accepted,p.accepted)+stat('重新验收',c.rechecks,p.rechecks)+'</div>'+
     '<div class="krx-tags">'+labels.map(k=>'<span>'+k+' '+c.labels[k]+'</span>').join('')+'<span>待核 '+c.invalid+'</span></div>'+
     '<small>新建 '+c.created+' 个判断 · 维持 '+c.maintained+' 次 · 更正标记 '+c.corrected+' 次</small>'+
     (r.events.length?'<h3>哪些判断变了</h3>'+r.events.map(e=>'<section class="krx-gap"><small>'+html(e.at)+' · '+html(e.choice)+
       ' · 第 '+e.number+' 轮</small><div>'+decision(e)+'</div><p>'+html(e.before)+'</p><strong>→ '+html(e.after)+'</strong><p>'+html(e.reason)+'</p></section>').join(''):'')+
     (r.patterns.length?'<h3>哪些条件反复出现</h3>'+r.patterns.map(pattern).join('')+'<small>按相同表述合并，至少涉及两项不同任务。同一个条件出现多次不能证明因果。</small>':'')+
     '<h3>建议先做什么</h3>'+r.suggestions.map(text=>'<p>'+html(text)+'</p>').join('')+
     (r.marks.length?'<details><summary>逐项核对标记 · '+r.marks.length+'</summary>'+r.marks.map(m=>
       '<div class="kj-trial"><small>'+html(m.at+' · '+m.label+' · '+m.condition)+'</small><p>'+html(m.task)+'</p>'+decision(m)+'</div>').join('')+'</details>':'')+
     (r.trials.length?'<details id="kjActions"><summary>验收过的任务 · '+r.trials.length+'</summary>'+r.trials.map(t=>
       '<div class="kj-trial"><small>'+html(t.date+' · '+t.source)+'</small><div>'+(t.available?btn('reflectionTrial',t.title,t.id):html(t.title))+'</div></div>').join('')+'</details>':'')+
     (r.gaps.length?'<h3>目前还缺验证的专题</h3><small>按当前目录统计，最早一份已收录至少 30 天，尚未找到有效的知识验收任务。</small>'+
        r.gaps.map(g=>'<div class="kj-trial">'+btn('reflectionTopic',g.title+' ›',g.id)+'<small> '+g.count+' 份 · 最早于 '+g.since+' 收录</small></div>').join(''):'')+
     (r.revisit.length?'<h3>哪些旧经验需要复查</h3><small>按当前状态列出，不自动重新启用。先核对原文和例外，再到长期记忆处理。</small>'+
       r.revisit.map(m=>'<div class="kj-trial"><b>'+html(m.title)+'</b><p>'+html(m.state)+' · 有用 '+m.useful+' · 有误 '+m.errors+'</p>'+
         (m.decision?btn('reflectionOpen','回看判断',m.decision):'')+'</div>').join(''):'')+
     '<details><summary>怎样统计和复制</summary><p>验收按任务第一次进入已验收的日期计，重开再验收另列。标记按每轮每项任务在期末前的最后一次标记日期归期，只统计今天仍可核实的依据。失效项单列。两种日期可能不同。点判断可查看最新记录与历史轮次。</p>'+
     '<p>按本机记录的日期汇总，无需联网。复制摘要会把统计、判断与理由、共同条件和建议放入剪贴板，不含任务原文和核验依据。</p></details></div>'
 }
 return {summary,render}
})()
