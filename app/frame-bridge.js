function symbioFrame(config){
 'use strict'
 const {origin,scene,focus,existing}=config
 if(window.parent===window)return
 const selection='dsh.sessions.current'
 function current(){
   try{return JSON.parse(localStorage.getItem(selection)||'{}')?.sessionId||''}catch{return ''}
 }
 // Only restore an ID verified against this profile's local session files.
 try{
   const previous=current()
   if(scene==='knowledge'||!existing.includes(previous)){
     if(focus&&existing.includes(focus))localStorage.setItem(selection,JSON.stringify({sessionId:focus}))
     else if(previous)localStorage.removeItem(selection)
   }
 }catch{}
 const send=(event,data={})=>parent.postMessage({type:'symbio-native',scene,event,...data},origin)
 // This profile belongs to the embedded panel. Do not modify the standalone DSH settings.
 let themeObserver
 function appearance({dark,size,accent}){
   if(typeof dark!=='boolean'||!Number.isInteger(size)||size<12||size>16||
      typeof accent!=='string'||!/^#[a-f0-9]{6}$/i.test(accent))return
   const body=document.body
   const apply=()=>{
     if(body.hasAttribute('data-ds-dark-theme')!==dark)body.toggleAttribute('data-ds-dark-theme',dark)
     const set=(el,k,v)=>{
       if(el.style.getPropertyValue(k)!==v||el.style.getPropertyPriority(k)!=='important')
         el.style.setProperty(k,v,'important')
     }
     set(document.documentElement,'color-scheme',dark?'dark':'light')
     set(body,'color-scheme',dark?'dark':'light')
     set(body,'--dsh-content-font-size',size+'px')
     set(body,'--dsh-code-font-size',(size-1)+'px')
     set(body,'--dsh-terminal-font-size',(size-1)+'px')
     for(const name of ['brand-primary','brand-text','link','border-selected','appearance-selected-border'])
       set(body,'--dsw-alias-'+name,accent)
   }
   themeObserver?.disconnect()
   apply()
   // The host applies its own preference during hydration and on system changes.
   themeObserver=new MutationObserver(apply)
   themeObserver.observe(body,{attributes:true,attributeFilter:['data-ds-dark-theme','style']})
   themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['style']})
 }
 // Only the embedded DSH composer owns this button. The parent renders the
 // same drop-down for both clients, outside the native toolbar's clipping box.
 let trigger,attached=null
 function attachPicker(input){
   if(scene==='knowledge')return
   const card=input?.closest('[data-composer-card]')
   // DSH scopes CSS module names with a build hash. Match only the local part.
   const row=card?.querySelector('[class*="_standardControls"]')
   if(row&&!trigger){
     trigger=document.createElement('button')
     trigger.type='button'
     trigger.setAttribute('aria-label','切换后端，当前 DSH')
     trigger.setAttribute('aria-expanded','false')
     trigger.style.cssText='display:inline-flex;align-items:center;justify-content:center;flex:none;gap:2px;min-height:30px;margin:0;padding:5px 9px;border:0;border-radius:18px;cursor:pointer;font:550 13px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;color:var(--dsw-alias-brand-text,#126455);background:color-mix(in srgb,currentColor 10%,transparent)'
     trigger.innerHTML='DSH<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'
     trigger.addEventListener('click',e=>{
       e.preventDefault();e.stopPropagation()
       status() // Flush the draft before opening the menu, even just after typing.
       if(!trigger.isConnected)return
       const {left,top,bottom}=trigger.getBoundingClientRect()
       if(bottom<=top)return
       trigger.setAttribute('aria-expanded','true')
       send('backendMenu',{anchor:{left,top,bottom}})
     })
   }
   if(row&&trigger.parentNode!==row)row.prepend(trigger)
   if(!row)trigger?.remove()
   if(attached!==!!row){
     attached=!!row
     send('backendAttached',{attached})
   }
 }
 let last=null,draft=null
 function status(){
   const id=current()
   const input=document.querySelector('[data-composer-input][contenteditable="true"]')
   const filled=!input||!!input.textContent.trim()
   if(filled!==draft){draft=filled;send('draft',{draft})}
   if(last!==id){last=id;send('ready',{id})}
   attachPicker(input)
 }
 addEventListener('DOMContentLoaded',()=>{status();setInterval(status,800)})
 addEventListener('message',e=>{
   const d=e.data
   if(e.source!==parent||e.origin!==origin||d?.type!=='symbio-panel'||d.scene!==scene)return
   if(d.event==='appearance')return appearance(d)
   if(d.event==='backendClosed'&&trigger){
     trigger.setAttribute('aria-expanded','false')
     if(d.restore===true)trigger.focus({preventScroll:true})
     return
   }
   if(d.event==='ping'){send('ready',{id:current()});return}
   if(d.event==='insert'&&typeof d.text==='string'&&d.text.length<=19000){
     const field=[...document.querySelectorAll('[data-composer-input][contenteditable="true"]')].find(n=>n.getClientRects().length)
     if(!field||[...document.querySelectorAll('[role=dialog][aria-modal=true]')].some(n=>n.getClientRects().length&&n.offsetWidth>0))return send('error',{message:'请先打开 DSH 对话并关闭弹窗，再添加引用。'})
     field.focus()
     const range=document.createRange()
     range.selectNodeContents(field);range.collapse(false)
     const sel=getSelection();sel.removeAllRanges();sel.addRange(range)
     const clipboardData=new DataTransfer()
     clipboardData.setData('text/plain',(field.innerText.trim()?'\n':'')+d.text+'\n')
     const used=!field.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}))
     if(!used)document.execCommand('insertText',false,clipboardData.getData('text/plain'))
     setTimeout(()=>send(field.innerText.includes(d.text.slice(0,10))?'inserted':'error',
       {message:'DSH 未接收引用，请在预览窗口复制后手动粘贴。'}),180)
   }
   if(d.event==='extract'){
     const selection=getSelection().toString().trim()
     // A DSH tail contains action buttons and a timestamp. Extract only the
     // visible final response, never a tool card or an in-progress reasoning block.
     const blocks=[...document.querySelectorAll('[data-chat-group-part="response"][data-chat-flow-kind="assistant-step"]')]
        .filter(n=>n.getClientRects().length)
     const latest=blocks.at(-1)?.dataset.chatTurn
     const text=selection||blocks.filter(n=>n.dataset.chatTurn===latest)
       .flatMap(n=>[...n.querySelectorAll('[data-text-interaction-source]')])
       .map(n=>n.innerText.trim()).filter(Boolean).join('\n\n')
     send('extract',{id:current(),text:text.slice(0,40000),selected:!!selection})
   }
 })
}
