'use strict'
// Per-event review controls. The assistant never sends a prompt or changes a source on its own.
const KnowledgeFollowup=(()=>{
 const labels={pending:'新版待核',task:'验收回访',due:'材料复查',topic:'专题复查'}
 const next={pending:'对照变化',task:'核对结果',due:'回看原文',topic:'继续研究'}
 const choices={tomorrow:'明天提醒',week:'7 天后提醒',ignore:'忽略这次',done:'已处理',restore:'恢复提醒'}
 const impactNames={notes:'篇笔记',reports:'篇报告',tasks:'个任务',memories:'条记忆'}
 const counts=(row,keys)=>keys.filter(k=>row.impact[k]).map(k=>row.impact[k]+' '+impactNames[k]).join('、')
 function reason(row,today){
   const due=row.due===today?'今天复查':row.due?row.due+' 到期':''
   if(row.kind==='pending'){
     const linked=counts(row,Object.keys(impactNames))
     return ['v'+row.version+' → v'+row.pending,row.label,linked&&'关联 '+linked,due].filter(Boolean).join(' · ')
   }
   if(row.kind==='task')return '《'+row.sourceTitle+'》v'+row.version+' · '+(row.question||'已验收，回到原文核实结论')
   if(row.kind==='topic')return due+' · '+row.question
   return due+' · '+row.folder+' · v'+row.version
 }
 function connect(x,{call,button,live,ready,read,compare}){
   let queue,error='',limit=3,request=0,last=0,writing=false
   const btn=(op,label,key='',style='')=>button('kbFollow'+op,label,'',key,style)
   const find=key=>queue?.items.find(r=>r.key===key)
   function section(){
     if(error)return '<div class="kb-row"><small>'+html(error)+'</small>'+btn('Refresh','重新读取回访')+'</div>'
     if(!queue)return ''
     const {items,hidden,today}=queue
     if(!items.length&&!hidden.length)return ''
     const card=r=>'<article class="kf-item"><div class="kf-info"><div class="kf-label">'+html(labels[r.kind])+
       '</div><b>'+html(r.title)+'</b><small>'+html(reason(r,today))+'</small></div><div class="kb-row">'+
       btn('Open',next[r.kind],r.key,'on')+btn('Later','安排',r.key)+'</div></article>'
     return '<section class="kb-reminders" aria-label="个人知识助手"><div class="kb-row kf-head"><strong>个人知识助手</strong>'+
       '<small>'+(items.length?'今天要复查 · '+items.length+' 项':'目前没有待复查事项')+'</small>'+
       (hidden.length?btn('History','回访记录 · '+hidden.length):'')+'</div>'+items.slice(0,limit).map(card).join('')+
       (items.length>limit?btn('More','再看 '+Math.min(items.length-limit,10)+' 项'):'')+'</section>'
   }
   function paint(){
     if(!live())return
     const home=$('kn')?.querySelector?.('[data-kn=kbHome]')
     if(home){
       const count=queue?.items.length||0
       const label='今日收集'+(count?' · '+count:'')
       home.querySelector('span').textContent=label
       home.title=count?'个人知识助手有 '+count+' 项待复查':'今日收集'
       home.setAttribute('aria-label',home.title+'，打开今日收集')
     }
     if(ready()&&$('kbReminders'))$('kbReminders').innerHTML=section()
   }
   async function refresh(force=false){
     if(writing||!force&&Date.now()-last<45000)return
     const n=++request
     try{
       const result=await call(x,'FollowupList')
       if(!live()||n!==request)return
       last=Date.now()
       if(!error&&JSON.stringify(queue)===JSON.stringify(result))return
       queue=result;error=''
     }catch(err){
       if(!live()||n!==request)return
       queue=null;error='回访暂不可用。'+err.message
     }
     paint()
   }
   function history(){
     modal('<div id="kfHistory" class="stack krx"><h2>回访记录</h2><small>这里只列出仍可恢复的提醒。恢复不会更改资料、验收结果或复查日。</small>'+
       queue.hidden.map(r=>'<section class="krx-gap"><b>'+html(r.title)+'</b><small>'+labels[r.kind]+' · '+
         html(r.until?'延后到 '+r.until:choices[r.choice])+'</small>'+btn('restore','恢复提醒',r.key)+'</section>').join('')+'</div>')
   }
   function arrange(r){
     modal('<div class="stack krx" id="kfPlan"><h2>安排这次回访</h2><strong>'+html(r.title)+'</strong><small>'+
       html(reason(r,queue.today))+'</small><p>只调整这条提醒，保留原复查日和待核状态。可从「回访记录」恢复。</p>'+
       '<div class="krx-actions">'+['tomorrow','week','ignore','done'].map(k=>btn(k,choices[k],r.key)).join('')+'</div></div>')
   }
   async function choose(key,choice){
     if(writing)return
     const panel=$('content').firstElementChild
     writing=true;request++
     try{
       const result=await call(x,'FollowupSet',{key,choice,confirm:true})
       if(!live())return
       queue=result;error='';last=Date.now();paint()
       if(panel===$('content').firstElementChild&&$('pop').open){
         if(choice==='restore'&&queue.hidden.length)history()
         else $('pop').close()
       }
       toast(choice==='restore'?'已恢复回访。':choice==='done'?'本次回访已完成。':'已设置为「'+choices[choice]+'」。')
     }catch(err){
       if(live()&&panel===$('content').firstElementChild)$('pop').close()
       last=0
       throw err
     }finally{writing=false;if(!last&&live())refresh(true)}
   }
   function result(r,t){
     const b=t.basis
     const linked=counts(r,['notes','reports','memories'])
     const section=(name,value)=>value?'<b>'+name+'</b><pre>'+html(value)+'</pre>':''
     modal('<div class="stack krx" id="kfResult"><h2>验收回访 · '+html(t.title)+'</h2>'+
       '<small>已验收 · 最近更新 '+html(t.at.slice(0,10))+' · '+html(r.folder)+' / '+html(r.sourceTitle)+' · v'+b.version+'</small>'+
       section(t.sourceQuestion?'当时的研究问题':'当前材料的问题',r.question)+
       section('当时的原文'+(b.line?' · 第 '+b.line+' 行':''),b.quote)+section('验收结果',t.text)+section('核验依据',t.proof)+
       section('实际遇到的问题',t.signal)+section('调整方法',t.fix)+
       '<div class="krx-gap"><b>这次结果改变了原判断吗？</b><small>'+
       html(linked?'同一来源还关联 '+linked+'，请核对是否需要修订。':'若结论仍成立，可以记下适用条件与反例。')+
       ' 提炼只会打开候选表单，提交后仍需本人批准。</small></div><div class="krx-actions">'+
       btn('Source','回到原文',r.key)+btn('Task','打开任务',r.key)+btn('Decision','加入决策复盘',r.key)+btn('Memory','提炼记忆候选',r.key)+
       btn('done','完成回访',r.key,'kn-primary')+'</div></div>')
   }
   async function open(r,op){
     if(r.kind==='topic')return x.research.show(r.id)
     if(r.kind==='task'){
       const panel=$('content').firstElementChild
       await Promise.all([sync({zone:x.zone}),refresh(true)])
       if(!ready()||panel!==$('content').firstElementChild||op!=='Open'&&!$('pop').open)return
       const t=getTask(r.id)
       if(find(r.key)?.rev!==r.rev||t?.rev!==r.rev||t.scene!=='review'||t.state!=='已验收'||t.blocked||t.basis?.id!==r.source){
         if(op!=='Open')$('pop').close()
         throw Error('验收记录或原文已变化，请重新打开回访。')
       }
       r=find(r.key)
       if(op==='Open')return result(r,t)
       if(op==='Decision')return x.decisions.open(t)
       if(op==='Memory')return memoryForm({scene:'review',kind:'经验',sources:[ptr(t)],raw:t.text,rawLabel:'验收结果'},'task',{stay:true})
       if(op==='Task'){
         if(x.topics?.hasDraft())throw Error('请先处理尚未保存的专题长文。')
         $('pop').close()
         return edit(t)
       }
       $('pop').close()
     }
     const id=r.source||r.id
     await read(x,id,{folder:r.folder})
     if(!live()||x.doc?.id!==id)return
     if(r.kind==='pending'){
       if(x.doc.pending!==r.pending||x.doc.version!==r.version)throw Error('版本已变化，请重新核对。')
       return compare()
     }
   }
   async function action(a,key){
     const op=a.slice('kbFollow'.length)
     if(!ready())return
     if(op==='Refresh')return refresh(true)
     if(op==='More'){limit+=10;paint();return}
     if(op==='History')return history()
     if(Object.hasOwn(choices,op))return choose(key,op)
     const row=find(key)
     if(!row)throw Error('回访已变化，请刷新。')
     if(op==='Later')return arrange(row)
     if(['Open','Task','Source','Decision','Memory'].includes(op))return open(row,op)
   }
   return {section,action,refresh,reset:()=>{limit=3}}
 }
 return {connect}
})()
