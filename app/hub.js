'use strict'
// The dialog owns one short-lived scope. Never persist its rows, choices or tokens.
const Hub=(()=>{
const button=(action,label,primary=false)=>'<button type="button" class="hbtn'+(primary?' hmain':'')+'" data-hub="'+action+'">'+label+'</button>'
const name=key=>html(sc(key))
const stamp=value=>html(value.slice(0,19).replace('T',' '))
function entry(row,index){
 const transfer=row.kind==='handoff'
 const title=transfer?(row.origin?name(row.origin)+' → '+name(row.scene):'协作授权不可用'):html(row.title)
 const state=transfer?(row.transferState==='已接收'?'已接收，等回执':row.transferState):row.state
 const details=[]
 if(!transfer)details.push(name(row.scene))
 if(row.reviewAt)details.push('复查 '+html(row.reviewAt))
 if(row.reasonCodes.includes('NEW_EDITION'))details.push('研读来源有新版，请复核')
 if(row.reasonCodes.includes('SOURCE_MISSING'))details.push('研读来源待核对')
 const link=row.openAction?button('go',transfer?'去协作箱':'回到任务'):''
 return '<div class="hubRow" data-row="'+index+'"><div><strong>'+title+'</strong>'+
   (details.length?'<div class="hmuted">'+details.join(' · ')+'</div>':'')+'</div>'+
   '<span class="hubState" data-status="'+html(row.availability)+'">'+html(state)+'</span>'+link+'</div>'
}
function openRecord(dialog,target){
 const {id}=target
 // Pending letters have no receiving task in the ordinary workspace yet.
 const letter=target.action==='mail'
 const record=letter?S.letters.find(h=>h.id===id):getTask(id)
 if(!record||record.rev!==target.rev||(letter?record.to:record.scene)!==target.scene)
   throw Error('进度已变化，请刷新后重试。')
 dialog.close()
 filter=keyword=''
 if(letter)mail(id)
 else edit(record)
}
function mount(root,dialog){
 const zone=practice,keys=Object.keys(S.scenes)
 const linked=!zone&&window.VoiceA?.sourceId()
 const label=zone?'练习区':linked?'语音版本机库':'本机正式库'
 const top='<div class="hubBar"><strong>'+label+'</strong><span class="hmuted">只读 · 关闭或 10 分钟后失效</span></div>'
 const active=()=>root.isConnected&&dialog.open&&zone===practice&&view==='home'&&!scene
 const find=sel=>root.querySelector(sel)
 const marked=sel=>Array.from(root.querySelectorAll(sel+':checked'),node=>node.value)
 let scope='',timeout,choices=[],selected=[],count=0,page,history=[],loading=false
 function release(token){
   if(token)api('hubClose',{scope:token},zone).catch(()=>{}) // Also expires on the server.
 }
 function clear(){
   clearTimeout(timeout)
   release(scope)
   scope='';page=null;history=[];choices=[]
 }
 dialog.addEventListener('close',clear,{once:true})
 function paint(body){
   root.innerHTML=top+body
   root.parentElement.scrollTop=0
 }
 function choose(message=''){
   clear()
   paint((linked?'<p class="hubWarn">已连接的正式工作台不在本次范围内。这里只查看语音版本机库。查询已连接的任务，请向助手说「跨场景简报」。</p>':'')+
     '<div class="hubBar"><h3>本次查看哪些场景？</h3>'+button('all','全选')+'</div>'+
     '<div class="hubGrid">'+keys.map(k=>'<label><input type="checkbox" name="hubScene" value="'+html(k)+'">'+name(k)+'</label>').join('')+'</div>'+
     '<p class="hpara">显示独立任务的标题、状态和复查日。选满两个场景即可另选协作。数据留在本机，不发送给模型。</p>'+
     '<div id="hubChoices"></div><div role="alert" class="hubWarn"></div>'+
     '<div class="hactions">'+button('pick','选择协作')+button('open','查看进度',true)+'</div>')
   update()
   find('[role=alert]').textContent=message
 }
 function update(){
   selected=marked('[name=hubScene]')
   count=marked('[name=hubTransfer]').length
   find('[data-hub=all]').textContent=selected.length===keys.length?'清空':'全选'
   find('[data-hub=pick]').disabled=selected.length<2
   find('[data-hub=open]').disabled=!selected.length||count>100
   find('[data-hub=open]').textContent='查看进度'+(selected.length?' · '+selected.length+' 个场景':'')
   find('[role=alert]').textContent=count>100?'本次最多选择 100 条协作。':''
 }
 function resetChoices(){
   choices=[]
   find('#hubChoices').replaceChildren()
   find('[data-hub=pick]').hidden=false
   update()
 }
 root.onchange=e=>{
   if(e.target.name==='hubScene')resetChoices()
   else update()
 }
 async function pick(){
   const data=await api('hubTransfers',{scenes:selected},zone)
   if(!active())return
   choices=data.choices
   find('#hubChoices').innerHTML=choices.length?
     '<div class="hmuted">仅显示方向、更新时间和编号末六位。按需勾选，仅查看状态。</div><div class="hubPicks">'+
     choices.map((c,i)=>'<label><input type="checkbox" name="hubTransfer" value="'+i+'"><span>'+name(c.origin)+' → '+name(c.scene)+
       '</span><span class="hmuted">'+stamp(c.at)+' · '+html(c.id.slice(-6))+'</span></label>').join('')+'</div>':
     '<p class="hpara">所选场景间没有可选协作。</p>'
   find('[data-hub=pick]').hidden=true
   update()
 }
 async function read(cursor='',back=[]){
   const token=scope
   const data=await api('hubSnapshot',{scope:token,cursor},zone)
   if(!active()||token!==scope)return
   history=back
   page={...data,start:cursor}
   const range=selected.length===keys.length?'全部 '+keys.length+' 个场景':selected.map(name).join('、')
   paint('<div class="hubBar"><span>更新于 '+stamp(page.observedAt)+'</span>'+button('reset','更改范围')+button('refresh','刷新',true)+'</div>'+
     '<p class="hpara">'+range+' · '+(count?'已选 '+count+' 条协作':'仅独立任务')+'</p>'+
     '<div class="hmuted">仅含所选任务和协作状态，未覆盖各工作台的全部专业资料。</div>'+
     (page.partial?'<p class="hubWarn" role="alert">部分记录无法核对，进度不完整。请刷新或回原工作台检查。</p>':'')+
     '<div class="hubBar" role="status"><h3>'+(page.partial?'已核对 ':'共 ')+page.total+' 项</h3>'+
     (history.length||page.cursor?'<span class="hmuted">第 '+(history.length+1)+' 页</span>':'')+'</div>'+
     page.rows.map(entry).join('')+
     (!page.total&&!page.partial?'<p class="hpara">本次范围内暂无可显示的进度。</p>':'')+
     '<div class="hactions">'+(history.length?button('prev','上一页'):'')+(page.cursor?button('next','下一页'):'')+'</div>')
 }
 async function open(){
   const transfers=marked('[name=hubTransfer]').map(i=>{
     const {id,rev}=choices[i]
     return {id,rev}
   })
   const started=Date.now()
   const data=await api('hubOpen',{scenes:selected,transfers},zone)
   if(!active()){release(data.scope);return}
   scope=data.scope
   choices=[]
   timeout=setTimeout(()=>{
     if(active())choose('本次查看已到期，请重新选择范围。')
   },Math.max(0,started+data.ttl*1000-Date.now()))
   await read()
 }
 async function go(index){
   const token=scope,{id}=page.rows[index],revision=page.revision
   // Load editor data only on explicit navigation. Recheck the projection last.
   await sync()
   if(!active()||scope!==token)return
   const target=await api('hubResolve',{scope:token,id,revision},zone)
   if(!active()||scope!==token)return
   openRecord(dialog,target)
 }
 root.onclick=async e=>{
   const control=e.target.closest('[data-hub]')
   if(!control||loading||!active())return
   loading=true
   root.inert=true
   try{
     switch(control.dataset.hub){
     case 'all':
       for(const box of root.querySelectorAll('[name=hubScene]'))box.checked=selected.length!==keys.length
       resetChoices();break
     case 'pick':await pick();break
     case 'open':await open();break
     case 'refresh':await read();break
     case 'next':await read(page.cursor,[...history,page.start]);break
     case 'prev':await read(history.at(-1),history.slice(0,-1));break
     case 'reset':choose();break
     case 'go':await go(control.closest('[data-row]').dataset.row);break
     }
   }catch(error){
     if(active()){
       if(page&&scope)paint('<p class="hubWarn" role="alert">'+html(error.message)+'</p><div class="hactions">'+button('reset','重新选择')+button('refresh','刷新',true)+'</div>')
       else choose(error.message)
     }
   }finally{
     loading=false
     root.inert=false
   }
 }
 choose()
}
return {mount,openRecord}
})()
