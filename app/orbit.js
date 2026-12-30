'use strict'
// Static artwork. The voice renderer alone owns the animation clock and pointer input.
window.Orbit=(()=>{
 const mark=`<svg class="orb-mark" aria-hidden="true" viewBox="0 0 40 40" fill="none">
   <defs><linearGradient id="orb-spectrum" x1="0" y1="0" x2="1" y2="1">
    <stop stop-color="#a7fff4"/><stop offset=".5" stop-color="#45e6ff"/><stop offset="1" stop-color="#548aff"/>
   </linearGradient></defs>
   <g stroke="url(#orb-spectrum)" stroke-linecap="round" transform="rotate(-38 20 20)">
    <circle cx="20" cy="20" r="14.5" stroke-width="3" stroke-dasharray="36 9.55" stroke-dashoffset="-4"/>
    <ellipse cx="20" cy="20" rx="21" ry="6.5" stroke-width="1.7"/>
    <circle cx="20" cy="20" r="8.5" stroke-width="1" stroke-dasharray="1 2.35"/>
   </g><circle cx="20" cy="20" r="3.6" fill="currentColor"/>
 </svg>`
 const series=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
 function art(id,icon){
   let shape
   if(id==='read'){
     const half=series(6,i=>`<path transform="translate(0 ${5-i})" fill="#102448" d="M44 65Q33 53 12 54V24Q32 24 44 36Z"/>`)+
       `<path fill="currentColor" fill-opacity=".17" d="M44 65Q33 48 18 48V16Q36 19 44 36Z"/>
       <path opacity=".78" d="M24 27l13 7M24 33l13 7M24 39l8 5"/>`
     shape=half+`<g transform="translate(88) scale(-1 1)">${half}</g>`
   }else if(id==='video'||id==='film'||id==='media'){
     shape=series(3,i=>`<g transform="translate(${i*4-4} ${15-i*6}) skewY(-11)">
       <rect x="15" y="24" width="57" height="42" rx="4" fill="#171f47"/>
       <rect x="15" y="24" width="57" height="42" rx="4" fill="currentColor" fill-opacity=".12"/>
       <path d="M19 29h50M19 61h50" stroke-width="3" stroke-dasharray="4 3" opacity=".7"/>
       <path d="M38 36v18l14-9z" fill="currentColor"/></g>`)
   }else if(id==='review'||id==='radar'){
     shape=`<g transform="rotate(26,44,44)">
       ${series(10,i=>`<ellipse cx="44" cy="44" rx="25" ry="${i*2.5}" opacity=".57"/>`)}
       ${series(6,i=>`<ellipse cx="44" cy="44" ry="25" rx="${i*4.2}" opacity=".8"/>`)}
       </g><circle cx="44" cy="44" r="25"/><ellipse cx="44" cy="44" rx="39" ry="12" transform="rotate(-34 44 44)"/>
       <circle cx="16" cy="54" r="3" fill="currentColor"/><circle cx="73" cy="33" r="2" fill="currentColor"/>`
   }else{
     shape=`<g transform="translate(44,43)">${series(4,i=>`<path d="M0 -31L27 -16V16L0 31L-27 16V-16Z" fill="currentColor" fill-opacity=".05" opacity="${.27+i*.21}" transform="translate(0 ${7-i*4})"/>`)}</g>
       <path transform="translate(25 20) scale(1.6)" stroke-width="1.3" d="${icon}"/>`
   }
   return `<svg class="orb-art orb-${id}" aria-hidden="true" viewBox="0 0 88 88" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke="currentColor" stroke-width=".92">
     <path d="M5 25v-9h9M74 72h9v-9M7 42v21M81 43V22" stroke-opacity=".5" stroke-dasharray="2 3"/>
     ${shape}</svg>`
 }
 let sky
 function horizon(){
   if(sky)return sky
   // An oblique mesh with two ridgelines. Keep the middle clear of the live face.
   const point=(i,j)=>{
     const s=i/80,t=j/20
     const x=1200*s,y=340+70*t+Math.sin(15*s-4*t)*26
       -Math.exp(-(((s-.27)/.084)**2))*(120-94*t)
       -Math.exp(-(((s-.78)/.1)**2))*(126-106*t)
       -Math.cos(s*36+5*t)*11
     return `${x},${Math.round(y)}`
   }
   const mesh=series(21,j=>`<polyline opacity="${(.7-j*.024).toFixed(2)}" points="${series(81,i=>point(i,j)+' ')}"/>`)
   const ribs=series(81,i=>`<polyline points="${series(21,j=>point(i,j)+' ')}"/>`)
   const lights=series(19,i=>{
     const [x,y]=point((i*13+5)%81,i%7).split(',')
     return `<circle cx="${x}" cy="${y}" r="${i%3===0?2:1}"/>`
   })
   sky=`<div class="orb-sky" aria-hidden="true">
     <div id="vaPulse"></div>
     <svg viewBox="0 0 1200 500" preserveAspectRatio="none" fill="none">
      <defs><linearGradient id="orb-horizon">
       <stop stop-color="#447bff" stop-opacity=".68"/><stop offset=".28" stop-color="#37d8ff"/>
       <stop offset=".46" stop-color="#4dcdff" stop-opacity="0"/><stop offset=".54" stop-color="#50f3de" stop-opacity="0"/>
       <stop offset=".72" stop-color="#50ffe8"/><stop offset="1" stop-color="#338aff" stop-opacity=".7"/>
      </linearGradient></defs>
      <g stroke="url(#orb-horizon)" stroke-width=".85">${mesh}<g opacity=".23">${ribs}</g></g>
      <g fill="url(#orb-horizon)">${lights}</g>
      <path d="M12 46V20h6l8-8h69M1105 12h69l8 8h6v26M12 454v26h6l8 8h69M1105 488h69l8-8h6v-26" stroke="currentColor" opacity=".58"/>
      <path d="M380 1h80l9 9h262l9-9h80M12 137v67m1176-67v67" stroke="currentColor" opacity=".32"/>
      <path d="M523 9h154" stroke="currentColor" stroke-width="2" stroke-dasharray="2 5" opacity=".69"/>
     </svg>
   </div>`
   return sky
 }
 return {mark,art,horizon}
})()
