'use strict'
// The project editor owns the session and all previews. Render only live projections.
function DecisionInbox({button,bar,actions,hint,select,numbered}){
 const choices={read:'已阅',dismiss:'已忽略',later:'已推迟',keep:'已确认沿用',pending:'待处理'}
 const stamp=t=>t?t.slice(0,16).replace('T',' '):'本次首次检查'
 const time=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
 function render(report,data){
   const projects=new Map(data.projects.map(p=>[p.id,p]))
   const cards=new Map(data.projects.flatMap(p=>p.items.map(c=>[c.id,c])))
   const name=k=>cards.has(k)?numbered(cards.get(k)):'请重新核对关联'
   const {coverage:c,events,suggestion:s}=report
   function event(e){
     const p=projects.get(e.project),item=cards.get(e.item)
     const title=e.project?p.title:'今日安排'
     const state=e.choice==='later'?'推迟至 '+stamp(e.until):choices[e.choice]
     const affected=e.affected.map(a=>hint([a.relation,projects.get(a.project)?.title,name(a.item),a.progress,
       a.planned?'今日已排':''].filter(Boolean).join(' · '))).join('')
     const keep=e.canKeep&&e.choice==='pending'?'<details><summary>核对历史转述</summary>'+
       hint('原选段仍可追溯。先回查原件，确认旧转述仍适合当前项目。')+
       select('why'+e.id,'沿用理由',[['','请选择'],['historical','用于历史对照'],['unchanged','核对后原结论仍适用']])+
       actions(button('decision-keep','继续使用旧转述',e.id))+'</details>':''
     const review=e.project?button('inspect','去复核',e.id,true):button('tab','查看可用时间','time')
     const more=e.choice==='pending'?'<details><summary>推迟或忽略</summary>'+
       select('wait'+e.id,'推迟多久',[['30','30 分钟'],['60','1 小时'],['1440','24 小时'],['10080','7 天']])+
       actions(button('decision-dismiss','忽略本次变化',e.id),button('decision-later','推迟提醒',e.id))+'</details>':''
     return '<article class="ciItem">'+bar(e.label+' · '+title,html(state))+
       (item?hint([name(e.item),e.progress,e.at&&stamp(e.at),e.planned&&'影响今日计划'].filter(Boolean).join(' · ')):'')+
       (affected?'<details><summary>涉及 '+e.affected.length+' 个后续关联</summary>'+affected+'</details>':'')+keep+more+
       (e.reason?hint(e.reason):'')+
       actions(e.choice==='pending'?button('decision-read','标为已阅',e.id):
         e.choice!=='keep'?button('decision-pending','恢复待处理',e.id):'',review)+'</article>'
   }
   const pending=events.filter(e=>e.choice==='pending'),later=events.filter(e=>e.choice!=='pending')
   let suggestion=''
   if(s){
     const ready=s.ready.map(r=>hint(time(r.start)+'–'+time(r.end)+'　'+name(r.item)+' · '+r.minutes+' 分钟')).join('')
     suggestion='<section class="ciSuggest">'+bar('建议重新规划',s.version?'对照第 '+s.version+' 版':'尚未确认今日计划')+
       hint(s.reasons.join('、')+'。涉及已排工作 '+s.affectedSlots+' 项。'+
         (s.minutes==null?'请先补充今天剩余的分钟数。':'按剩余 '+s.minutes+' 分钟试算，请核对实际可用时间。'))+
       (ready||hint('暂无可排入的工作，请先核对时间和前置条件。'))+
       hint('仅试算当前项目，临时锁定时段和独立任务需重新选择。保留原计划直至本人确认。')+
       actions(button('replan','对比重排方案','',true))+'</section>'
   }
   return bar('等我决定 · '+pending.length,html(report.previousAt?'上次检查　'+stamp(report.previousAt):'本次首次检查'))+
     hint('本次 '+stamp(report.checkedAt)+' · '+c.projects+' 个项目 · '+c.items+' 项关联 · '+
       (c.scenes.map(sc).join('、')||'暂无可用场景'))+
     (report.partial?hint('检查范围不完整，'+c.unavailable+' 项关联不可用，请核对授权与来源。'):'')+
     suggestion+(pending.map(event).join('')||hint('当前可检查范围内没有新的待处理事项。'))+
     (later.length?'<details class="ciPast"><summary>已处理与推迟 · '+later.length+'</summary>'+later.map(event).join('')+'</details>':'')
 }
 return {render}
}

// Bind only to this dashboard instance. Never open a dialog or arm audio in a refresh.
const HomeAttention=(()=>{
 let dispose
 const linked=()=>!practice&&!!window.VoiceA?.sourceId()
 const describe=r=>r.count?r.count+' 项待处理'+(r.impacts?'，涉及 '+r.impacts+' 个后续关联':''):
   r.partial?'部分关联不可用，暂无其他待办':'目前没有待处理事项'
 function mount(button,zone){
   dispose?.()
   if(!button)return
   const summary=button.querySelector('.haSummary'),next=button.querySelector('.haNext'),count=button.querySelector('.haCount')
   if(linked()){
     summary.textContent='已连接其他工作台 · 本机项目需单独打开'
     dispose=null
     return
   }
   const controller=new AbortController(),{signal}=controller
   let timer,seq=0
   const current=()=>!signal.aborted&&button.isConnected&&practice===zone&&!linked()&&view==='home'&&!scene
   const quiet=()=>!document.hidden&&!document.querySelector('dialog[open]')&&!busy&&!backingUp&&!dirty&&
      !document.activeElement?.matches('input,textarea,select,[contenteditable=true]')&&
      (!$('vaDesk')||$('vaDesk').dataset.phase==='idle'&&!$('vaText')?.value)
   const queue=(wait=100)=>{
     clearTimeout(timer)
     if(current())timer=setTimeout(refresh,wait)
   }
   function reset(text){
     count.hidden=true;count.textContent='';summary.textContent=text;next.textContent=''
   }
   async function refresh(){
     if(!current())return
     if(!quiet())return queue(15000)
     const id=++seq
     try{
       const report=await api('hubAttention',{},zone)
       if(!current()||id!==seq||!quiet())return
       count.hidden=!report.count
       count.textContent=report.count?String(report.count):''
       const helix=document.documentElement.hasAttribute('data-helix')
       summary.textContent=(helix?'项目 · ':'')+(report.count?report.reasons.join(' · '):describe(report))+
         (report.count&&report.partial?' · 部分关联不可用':'')
       next.textContent=report.replan?'建议重新规划':report.count?'查看影响':report.checkedAt.slice(11,16)+' 已检查'
     }catch{
       if(current()&&id===seq&&quiet())reset('本次检查未完成，请打开后重试')
     }finally{
       if(current()&&id===seq)queue(60000)
     }
   }
   function wake(){
     seq++
     if(!current())return
     if(document.hidden){clearTimeout(timer);reset('返回后重新核对');return}
     queue()
   }
   for(const event of ['focus','pageshow'])window.addEventListener(event,wake,{signal})
   document.addEventListener('visibilitychange',wake,{signal})
   document.addEventListener('close',wake,{signal,capture:true})
   document.addEventListener('focusout',wake,{signal})
   dispose=()=>{controller.abort();clearTimeout(timer)}
   queue()
 }
 return {mount,describe}
})()
