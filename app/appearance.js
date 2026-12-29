'use strict'
// Load before the first stylesheet. All local windows and both libraries use the same preference.
const Appearance=(()=>{
 const key='symbio.appearance.v1'
 const uiKey='symbio.interface.v1'
 const colors=new Map([['#007965','共生绿'],['#138fa6','湖水青'],['#3276e6','晴空蓝'],
   ['#8260d7','鸢尾紫'],['#d75086','蔷薇粉'],['#d8772e','琥珀橙'],['#62717e','石墨灰']])
 const min=12,max=16
 const root=document.documentElement,system=matchMedia('(prefers-color-scheme: dark)')
 let panel,settings,active
 // Only the workbench opts in. Reports and embedded sessions keep their own layout.
 function setInterface(value,save=false){
   // Only an absent preference follows the default. Preserve explicit choices
   // and keep the classic fallback for unreadable or invalid preferences.
   if(value===null)value='lanhuan'
   // WebKit may fire DOMContentLoaded before the last stylesheet arrives.
   // Keep the requested interface until load, then check the current selection.
   const enabled=value==='lanhuan'&&(!panel||document.readyState!=='complete'||styleReady())
   const next=enabled?'lanhuan':'classic'
   root.dataset.ui=next
   if(!panel)return
   // Shadow trees inherit tokens, but need an explicit selector on the live host.
   for(const host of document.querySelectorAll('#production,#investment'))host.dataset.ui=next
   for(const b of panel.querySelectorAll('[data-interface]'))b.setAttribute('aria-pressed',b.dataset.interface===next)
   if(save){
     try{
       localStorage.setItem(uiKey,next)
       $('apWarning').textContent=''
     }catch{$('apWarning').textContent='无法保存界面偏好，本次切换仅在当前窗口生效。'}
   }
   if(next!==value&&value==='lanhuan')$('apWarning').textContent='澜环样式未加载，已使用经典界面。'
   window.dispatchEvent(new CustomEvent('symbio-interface',{detail:next}))
 }
 function styleReady(){
   return getComputedStyle(root).getPropertyValue('--lh-ready').trim()==='1'
 }
 function customAccent(raw){
   try{return /^#[0-9a-f]{6}$/i.test(JSON.parse(raw)?.accent)}catch{return false}
 }
 function parse(raw){
   let pref
   try{pref=JSON.parse(raw)}catch{}
   return {
     mode:['system','dark','light'].includes(pref?.mode)?pref.mode:'system',
     accent:typeof pref?.accent==='string' && /^#[0-9a-f]{6}$/i.test(pref.accent)?pref.accent.toLowerCase():'#007965',
     size:Number.isInteger(pref?.size)&&pref.size>=min&&pref.size<=max?pref.size:14
   }
 }
 function luminance(rgb){
   const [r,g,b]=rgb.map(n=>n/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
   return .2126*r+.7152*g+.0722*b
 }
 const channels=hex=>hex.slice(1).match(/../g).map(c=>parseInt(c,16))
 // Keep the picked color intact. Derive a readable shade for text and solid controls.
 function readable(hex,dark){
   const rgb=channels(hex)
   for(let i=0;i<=40;i++){
     const tint=rgb.map(c=>Math.round(c+((dark?255:0)-c)*i/40))
     if(dark?luminance(tint)>=.46:luminance(tint)<=.14)
       return '#'+tint.map(c=>c.toString(16).padStart(2,'0')).join('')
   }
 }
 function apply(pref){
   settings=pref
   const {mode,size,accent}=settings
   const dark=mode==='system'?system.matches:mode==='dark'
   active={mode,dark,size,accent:readable(accent,dark)}
   root.dataset.theme=dark?'dark':'light'
   root.style.colorScheme=root.dataset.theme
   root.style.setProperty('--accent',active.accent)
   root.style.setProperty('--font-delta',(size-14)+'px')
   document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#121a1e':'#f5f8f7')
   if(panel)render()
   window.dispatchEvent(new CustomEvent('symbio-appearance',{detail:active}))
 }
 function update(changes,save=true){
   if(changes.accent)root.toggleAttribute('data-custom-accent',true)
   apply({...settings,...changes})
   if(!save)return
   try{
     localStorage.setItem(key,JSON.stringify({...settings,accent:root.hasAttribute('data-custom-accent')?settings.accent:undefined}))
     if(panel)$('apWarning').textContent=''
   }catch{
     if(panel)$('apWarning').textContent='无法保存到本机，本次调整仅在当前窗口生效。'
   }
 }
 function render(){
   const {mode,size,accent}=settings
   for(const b of panel.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',b.dataset.mode===mode)
   for(const b of panel.querySelectorAll('[data-color]'))b.setAttribute('aria-pressed',b.dataset.color===accent)
   $('accentName').textContent=colors.get(accent)||accent.toUpperCase()
   const custom=$('customAccent')
   if(custom.value!==accent)custom.value=accent
   custom.parentElement.classList.toggle('custom',!colors.has(accent))
   custom.parentElement.style.setProperty('--choice',accent)
   custom.parentElement.style.color=luminance(channels(accent))>.18?'#101d19':'#fff'
   $('uiSize').textContent=size+' px'
   for(const b of panel.querySelectorAll('[data-step]'))b.disabled=size===(b.dataset.step==='1'?max:min)
 }
 function mount(){
   panel=document.getElementById('appearance')
   if(!panel)return
   setInterface(root.dataset.ui)
   window.addEventListener('load',()=>{
     if(root.dataset.ui==='lanhuan'&&!styleReady())setInterface('lanhuan')
   },{once:true})
   panel.querySelector('.ap-preview').insertAdjacentHTML('afterbegin',appearanceArt)
   for(const item of panel.querySelectorAll('[data-ap-icon]'))item.innerHTML=icon(item.dataset.apIcon,16)
   for(const [value,name] of colors){
     const b=document.createElement('button')
     b.dataset.color=value
     b.setAttribute('aria-label',name)
     b.title=name
     b.style.setProperty('--choice',value)
     b.style.color=luminance(channels(value))>.18?'#101d19':'#fff'
     b.innerHTML=icon('check',16)
     $('customAccent').parentElement.before(b)
   }
   $('customAccent').oninput=e=>update({accent:e.target.value},false)
   $('customAccent').onchange=e=>update({accent:e.target.value})
   panel.addEventListener('click',e=>{
     const button=e.target.closest('button')
     if(!button)return
     const {mode,color,step}=button.dataset
     if(button.dataset.interface)setInterface(button.dataset.interface,true)
     if(mode)update({mode})
     if(color)update({accent:color})
     if(step)update({size:Math.min(max,Math.max(min,settings.size+Number(step)))})
   })
   render()
 }
 let saved,ui
 try{saved=localStorage.getItem(key);ui=localStorage.getItem(uiKey)}catch{}
 setInterface(ui)
 root.toggleAttribute('data-custom-accent',customAccent(saved))
 apply(parse(saved))
 window.addEventListener('storage',e=>{
   if(e.key===uiKey||e.key===null)setInterface(e.newValue)
   if(e.key===key||e.key===null){
     root.toggleAttribute('data-custom-accent',customAccent(e.newValue))
     apply(parse(e.newValue))
   }
 })
 system.addEventListener('change',()=>{if(settings.mode==='system')apply(settings)})
 document.addEventListener('DOMContentLoaded',mount)
 return {toggle:()=>update({mode:active.dark?'light':'dark'}),open:()=>Settings.open('appearance'),current:()=>active}
})()
