'use strict'
// Only a reviewed text range can leave the source. A grant never sends a message.
const KnowledgeSharing=(()=>{
 const stamp=seconds=>new Date(seconds*1000).toLocaleString('zh-CN',{hour12:false})
 const range=r=>(r.full?'全文':'第 '+(r.start+1)+'–'+(r.start+r.size)+' 字')+' · '+r.size+' 字'
 const length=text=>Array.from(text).length
 async function open(x,call){
   const page=$('kn'),doc=x.doc,v=doc?.versions[x.v-1],reading=doc&&x.reading?.snapshot()
   const active=()=>page&&$('kn')===page&&practice===x.zone&&x.doc===doc&&(!doc||doc.versions[x.v-1]===v)
   const check=()=>{if(!active())throw Error('资料区或当前资料已变化，请重新打开。')}
   const zone=x.zone?'练习区':'正式库'
   const live=v?.body&&doc.version===x.v&&!doc.pending&&!doc.trashed&&!['已忽略','已撤回'].includes(doc.state)&&
     !v.sources?.some(r=>r.current===false)&&!(doc.markdown&&KnowledgeEditor.hasDraft(x.zone,doc.id))
   const selected=live&&!reading?.file&&reading?.quote&&v.body.includes(reading.quote)?reading.quote:''
   let target='',hours=1,quote=selected
   modal('<div id="kgLoading">正在核对本机授权…</div>')
   const loading=$('kgLoading')
   const data=await call(x,'ShareList').catch(e=>{
     if(active()&&$('pop').open&&loading===$('kgLoading'))modal('<p>'+html(e.message)+'</p>')
   })
   if(!data||!active()||!$('pop').open||loading!==$('kgLoading'))return
   const {targets,items}=data
   const warning='授权不调用模型。目标场景可在有效期内多次选用，逐次预览确认后才发送。撤销不会收回已发送的内容，问答仍在本机历史中。'
   const history=()=>items.map(r=>'<div class="krx-gap"><strong>'+html(r.title)+' · v'+r.version+'</strong>'+
     '<p>'+html(targets[r.target])+' · '+range(r)+' · '+html(r.status)+'</p>'+
     '<small>'+stamp(r.at)+' 授权 · '+stamp(r.revoked||r.expires)+(r.revoked?' 撤销':' 到期')+'</small>'+
     (!r.revoked&&r.status!=='已过期'?'<button type="button" data-revoke="'+html(r.key)+'">撤销授权</button>':'')+'</div>').join('')
   function choose(){
     const form=live?'<strong>'+html(v.title)+' · v'+x.v+'</strong>'+
       '<label>授权给一个场景<select id="kgTarget"><option value="">请选择目标场景</option>'+
       Object.entries(targets).map(([id,name])=>'<option value="'+html(id)+'">'+html(name)+'</option>').join('')+'</select></label>'+
       '<label>授权有效期<select id="kgHours"><option value="1">1 小时</option><option value="24">24 小时</option><option value="168">7 天</option></select></label>'+
       field('kgText','授权正文 · 仅限连续原文，最多 6000 字',quote,5,'在原文选中一段后打开，或在此粘贴连续原文','text',12000)+
       (reading?.truncated&&selected?'<small>原选段超过上限，仅带入前 6000 字。请核对所选文字。</small>':'')+
       (length(v.body)<=6000?'<button type="button" id="kgFull">填入当前版本全文</button>':'')+
       '<small>只会共享标题、版本和选定文字。资料修订后须重新授权。</small>':
       '<small>'+(doc?'请先检查当前版本、待核状态和未保存草稿，选择有正文且有效的资料。':'打开一份资料后可新建授权。')+'</small>'
     modal('<div class="stack krx"><h2>跨场景授权 · '+zone+'</h2><small>'+warning+'</small>'+form+
       '<h3>本区授权记录 · '+items.length+'</h3><div class="stack" id="kgHistory">'+(history()||'<small>还没有授权。</small>')+'</div></div>',
       live?'核对授权范围':'',()=>{
         check()
         target=$('kgTarget').value
         hours=Number($('kgHours').value)
         quote=$('kgText').value
         if(!target)throw Error('请选择目标场景。')
         if(!quote.trim()||length(quote)>6000)throw Error('请选择 1 至 6000 字的连续正文。')
         const start=v.body.indexOf(quote)
         if(start<0||start!==v.body.lastIndexOf(quote))throw Error('请提供当前正文中能唯一定位的连续选段。')
         confirmRange({start:length(v.body.slice(0,start)),size:length(quote),full:quote===v.body})
       })
     if(live){
       $('kgTarget').value=target
       $('kgHours').value=String(hours)
       if($('kgFull'))$('kgFull').onclick=()=>{$('kgText').value=v.body}
     }
     $('kgHistory').onclick=async e=>{
       const button=e.target.closest('[data-revoke]')
       const row=items.find(r=>r.key===button?.dataset.revoke)
       if(!row||button.disabled||!confirm('撤销「'+targets[row.target]+'」对《'+row.title+'》'+range(row)+' 的授权？已发送的问答仍会保留。'))return
       button.disabled=true
       try{
         check()
         const result=await call(x,'ShareRevoke',{key:row.key,confirm:true})
         if(!active()||!button.isConnected)return
         row.status='已撤销'
         row.revoked=result.revoked
         $('kgHistory').innerHTML=history()
       }catch(err){if(active())alert(err.message)}finally{button.disabled=false}
     }
   }
   function confirmRange(scope){
     modal('<div class="stack"><h2>确认跨场景授权</h2><strong>'+zone+' → '+html(targets[target])+' · '+(hours===168?'7 天':hours+' 小时')+'</strong>'+
       '<p>'+html(v.title)+' · v'+x.v+' · '+range(scope)+'</p><pre>'+html(quote)+'</pre><small>'+warning+'</small>'+
       '<button type="button" id="kgBack">返回修改</button></div>','确认授权',async()=>{
         check()
         const saved=await call(x,'ShareGrant',{id:doc.id,rev:doc.rev,version:x.v,target,hours,quote,full:scope.full,confirm:true})
         if(active())toast('授权至 '+stamp(saved.expires)+'，到「'+targets[target]+'」AI 会话点 ＋ 选用。')
       })
     $('kgBack').onclick=choose
   }
   choose()
 }
 return {open}
})()
