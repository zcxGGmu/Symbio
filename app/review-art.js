'use strict'
// In-process artwork. All decorative geometry is independent of notebook content.
const ReviewArt=(()=>{
 const pictures={
 knowledge:['#236e64','#68bcaa','#d1eee4',`
 <path d="M46 8 86 28 46 48 6 28Z" transform="translate(0 28)" fill="var(--deep)"/>
 <path d="M46 8 86 28 46 48 6 28Z" transform="translate(0 15)" fill="var(--mid)"/>
 <path d="M46 8 86 28 46 48 6 28Z" fill="url(#paper)" stroke="var(--mid)" stroke-width="1.5"/>
 <g stroke="var(--deep)" stroke-width="2" fill="var(--deep)"><path d="m26 27 18-6 18 6-18 8Z" fill="none"/>
 <circle cx="26" cy="27" r="3"/><circle cx="44" cy="21" r="3"/><circle cx="62" cy="27" r="3"/><circle cx="44" cy="35" r="3"/></g>
 <path d="M77 1q0 10 10 11-10 1-10 12-2-10-11-12Q76 11 77 1" fill="#d09a48"/>`],
 news:['#187773','#79d4c0','#d7f3eb',`
 <g transform="rotate(-9 51 44)">
 <path fill="url(#shade)" d="M27 23h58v45q0 9-9 9H27z"/>
 <path fill="#fff" opacity=".6" d="M71 27h10v41q0 5-5 5h-5z"/>
 <path fill="url(#paper)" stroke="var(--deep)" stroke-opacity=".36" d="M14 17h58v51q0 9 6 9H23q-9 0-9-9Z"/>
 <path fill="var(--deep)" d="M21 24h44v4H21zM21 32h44v1H21z"/>
 <path fill="url(#shade)" d="M21 39h22v18H21z"/>
 <path fill="white" opacity=".9" d="M21 55l9-10 4 5 3-3 6 8z"/><circle cx="38" cy="43" r="2" fill="#fff"/>
 <path stroke="var(--deep)" stroke-width="2.4" d="M48 40h17m-17 7h17m-17 7h14M21 62h44M21 68h29"/>
 </g><path fill="#e5a453" d="M76 1q1 12 12 13-11 1-12 13-2-12-13-13Q74 13 76 1Z"/>`],
 invest:['#ab6523','#f6b74b','#fff0ca',`
 <path fill="url(#paper)" d="M14 25Q14 17 22 17H73Q80 17 80 24V67Q80 74 73 74H22Q14 74 14 67Z"/>
 <path d="M23 52h9v16h-9zM38 43h9v25h-9zM53 33h9v35h-9zM68 22h9v46h-9z" fill="url(#shade)"/>
 <path d="M16 43l17-13 9 2 19-18m-11 0h11v10" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.2" fill="none" stroke="var(--deep)"/>
 <circle cx="70" cy="63" r="17" fill="#c07927"/><circle cx="68" cy="61" r="17" fill="#ffcf69" stroke="#fff1c7" stroke-width="2"/>
 <circle cx="68" cy="61" r="13" fill="none" stroke="#c37d2a"/>
 <path d="M62 54l6 7 6-7m-6 7v8m-5-8h10m-10 4h10" fill="none" stroke="#92551e" stroke-width="2.3"/>`],
 clarity:['#23658e','#7ab4e8','#dbedff',`
 <circle cx="49" cy="13" r="8" fill="none" stroke="var(--deep)" stroke-width="4"/>
 <circle cx="49" cy="48" r="33" fill="url(#shade)"/><circle cx="47" cy="45" r="32" fill="url(#paper)" stroke="var(--deep)" stroke-width="1.2"/>
 <circle cx="47" cy="45" r="25" fill="#fff" stroke="var(--mid)" stroke-width="4" stroke-dasharray="1 4"/>
 <path d="M47 20v7m0 36v7M22 45h7m36 0h7" stroke="var(--deep)" stroke-width="2"/>
 <path fill="var(--mid)" d="M27 65l13-27 14 14Z"/><path fill="var(--deep)" d="M27 65l20-20 7 7Z"/>
 <path fill="#fb9364" d="M67 25L54 52 40 38Z"/><path fill="#ce633e" d="M67 25L54 52 47 45Z"/>
 <circle cx="47" cy="45" r="4" fill="#fff"/>`],
 society:['#5556a2','#a097dc','#ece9ff',`
 <circle cx="72" cy="26" r="11" fill="#f9ba71"/>
 <path d="M9 67V40l15-6v33m34 0V36l22 7v24" fill="var(--mid)"/>
 <path d="M24 69V21l21-11 13 9v50" fill="url(#paper)"/>
 <path d="M45 10l13 9v50H45z" fill="url(#shade)"/>
 <path d="M29 26l11-5m-11 13 11-5m-11 13 11-5m-11 13 11-5m-11 13 11-5" fill="none" stroke="var(--deep)" stroke-width="2.6"/>
 <path d="M52 70V44l15 4v22M10 70H84" fill="var(--deep)" stroke="var(--deep)" stroke-width="2"/>
 <path d="M16 70V55m61 15V59" stroke="#414e82" stroke-width="2.5"/>
 <ellipse cx="16" cy="55" rx="7" ry="10" fill="#78bdac"/><ellipse cx="77" cy="54" rx="9" ry="12" fill="#71a99f"/>`],
 dialogue:['#514488','#9b8bde','#eae6ff',`
 <path fill="url(#shade)" d="M12 39Q12 10 48 10t36 29Q84 68 51 68l-18 9 2-10Q12 62 12 39Z"/>
 <path d="M48 21A19 19 0 1 0 66 47A19 19 0 0 1 48 21" fill="#fff2c7"/>
 <path fill="#ffd387" d="M60 15q0 11 10 11-10 1-10 12-2-11-11-12 10-1 11-11Z"/>
 <path fill="#fff" d="M16 13l2 5 5 2-5 1-2 5-1-5-5-1 5-2ZM74 42l1 3 4 1-4 2-1 3-1-3-3-2 3-1Z"/>
 <circle fill="white" cx="25" cy="36" r="1.6"/><circle fill="white" cx="50" cy="61" r="1.2"/>`],
 reading:['#ad583e','#f09571','#ffe6d8',`
 <path d="M5 28l36 3 6 6 41-10v42q-24-3-38 6h-7Q27 66 5 69Z" fill="var(--deep)"/>
 <path d="M9 22q24-1 38 10 17-12 37-10v43q-20-1-37 8-16-9-38-8Z" fill="#ffcaab"/>
 <path d="M13 14q17 0 34 15v41Q29 58 13 58Z" fill="url(#paper)"/>
 <path d="M47 29q16-14 33-15v44q-16 0-33 12Z" fill="#fffaf1"/>
 <path d="M47 30v39M20 26q11 2 20 8M20 34q11 2 20 8M20 42q11 2 17 6M54 34q9-6 19-8M54 42q9-6 19-8M54 50q9-6 19-8" fill="none" stroke="#d69772" stroke-width="2"/>
 <path d="M63 18l9-3v26l-5-3-4 6Z" fill="var(--deep)"/>`],
 resume:['#3d8056','#8cc48f','#e2f5de',`
 <g transform="rotate(-8 47 41)"><rect x="19" y="14" width="54" height="62" rx="6" fill="url(#shade)"/>
 <rect x="14" y="9" width="54" height="63" rx="5" fill="url(#paper)" stroke="var(--deep)" stroke-opacity=".4"/>
 <circle cx="30" cy="28" r="6" fill="var(--deep)"/><path d="M20 43q1-15 20 0Z" fill="var(--deep)"/>
 <path stroke="var(--deep)" stroke-width="2.6" d="M44 27h17M44 34h12M21 51h38M21 58h25"/>
 </g>
 <g transform="rotate(34 70 50)"><path fill="#e8b677" d="M64 65h12l-6 13z"/><rect x="64" y="23" width="12" height="43" rx="2" fill="var(--deep)"/><path fill="var(--mid)" d="M65 25h4v39h-4z"/><path stroke="#ffdc8c" stroke-width="4" d="M64 34h12"/></g>`],
 agents:['#3661a7','#81aafa','#e0edff',`
 <g stroke="#f3f9ff" stroke-width="1.5" stroke-linejoin="round">
 <path fill="var(--pale)" d="M6 44l20-10 21 10-21 11zM47 44l20-10 21 10-21 11z"/>
 <path fill="var(--mid)" d="M6 44v22l20 11V55zM47 44v22l20 11V55z"/>
 <path fill="var(--deep)" d="M26 55v22l21-11V44zM67 55v22l21-11V44z"/>
 <path d="M27 19l20-11 21 11-21 11z" fill="var(--pale)"/>
 <path d="M27 19v22l20 11V30z" fill="var(--mid)"/>
 <path d="M47 30v22l21-11V19z" fill="url(#shade)"/>
 </g><path d="M74 8q1 8 9 9-8 0-9 9-1-9-9-9 8-1 9-9Z" fill="#edaf59"/>`]
 }
 function art(k){
   const [dark,mid,light,shape]=pictures[k]
   const svg=`<svg class="rv-art" viewBox="0 0 96 88" aria-hidden="true" style="--deep:`
   const paint=svg+dark+';--mid:'+mid+';--pale:'+light+`"><defs>
    <linearGradient id="paper" x2=".85" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="`+light+`"/></linearGradient>
    <linearGradient id="shade" x2=".75" y2="1"><stop stop-color="`+mid+`"/><stop offset="1" stop-color="`+dark+`"/></linearGradient>
   </defs><ellipse cx="48" cy="79" rx="36" ry="4" fill="`+dark+`" opacity=".1"/>`+shape+'</svg>'
   return paint.replace(/(id="|url\(#)(paper|shade)/g,'$1rv-'+k+'-$2')
 }
 // A lake at dawn, with layered ridges, a boat and ink-wash pine silhouettes.
 function landscape(){
   let seed=173
   const rnd=()=>((seed=seed*16807%2147483647)/2147483647)
   const ridges=[
     [120,111,112,91,92,78,71,57,63,42,51,72,80,86,87,90,86,73,61,49,39,13,28,9,12],
     [132,126,120,116,97,98,77,89,81,62,84,86,93,99,102,104,98,94,81,86,65,58,46,17,16],
     [145,134,132,120,117,101,93,99,93,87,83,100,108,112,115,119,109,111,106,88,78,73,60,56,32],
     [160,148,134,131,113,118,112,101,97,105,116,114,127,129,129,126,122,119,111,100,106,96,84,65,62]
   ]
   function edge(points,amp=4){
     const line=[]
     for(let x=0;x<=960;x+=2){
       const i=Math.floor(x/40),f=x/40-i
       line.push([x,Math.round(points[i]*(1-f)+(points[i+1]||0)*f+amp*(rnd()-.5+Math.sin(x/8)*.56+Math.cos(x/5)*.43))])
     }
     return line
   }
   const path=(arr,end,fill)=>'<path fill="'+fill+'" d="M'+arr.join(' L')+' '+end+'Z"/>'
   const pine=(x,y,h,color)=>`<use href="#rvpine" transform="translate(`+x+' '+y+') scale('+(h/40).toFixed(2)+')" fill="'+color+'"/>'
   let shore='',water='',tree=''
   for(let n=0;n<4;n++){
     const line=edge(ridges[n],5-n)
     const color=['#bccfc0','#92b7ac','#62968d','#437e76'][n]
     shore+=path(line,'V148H0',color)
     if(n>1)for(const [x,y] of line)if((x<462||x>724)&&rnd()>.38)shore+=pine(x,y+2,2+rnd()*6,color)
     shore+='<path fill="url(#rvMist)" d="M0 30H960V150H0Z"/>'
   }
   for(let i=0;i<120;i++){
     const gold=i<40, x=gold?602+(rnd()-.5)*72:rnd()*960
     water+='<path stroke="'+(gold?'#fff2c6':'#f4faf3')+'" stroke-opacity=".7" stroke-width="'+(0.5+rnd()).toFixed(1)+'" d="M'+Math.floor(x)+' '+Math.floor(132+rnd()*68)+'h'+Math.floor(2+rnd()*29)+'"/>'
   }
   const far=edge([170,155,147,144,139,137,122,123,122,107,120,132,137,145,151,155,150,144,148,141,124,117,103,96,83],2)
   for(const [x,y] of far)if((x<495||x>710)&&rnd()>.35)tree+=pine(x,y+4,4+rnd()**2*18,'#40786e')
   tree+=path(far.filter(([x])=>x>704),'V151H704','#40786e')+path(far.filter(([x])=>x<=490),'L510 141H0','#40786e')
   for(let i=0;i<84;i++){
     let x=729+Math.round(rnd()*237)
     tree+=pine(x,182-(x-729)*.23,8+rnd()**2*(x-704)*.33,'#1e514b')
   }
   return `<svg class="rv-land" preserveAspectRatio="none" viewBox="0 0 960 200" aria-hidden="true"><defs>
   <linearGradient id="rvSky" x2="0" y2="1"><stop stop-color="#e1eee8"/><stop offset=".56" stop-color="#ffefd6"/></linearGradient>
   <linearGradient id="rvMist" x2="0" y2="1"><stop stop-color="#fbf6e8" stop-opacity="0"/><stop offset="1" stop-color="#f3f6e8" stop-opacity=".82"/></linearGradient>
   <linearGradient id="rvLake" x2=".1" y2="1"><stop stop-color="#ebeeda"/><stop offset="1" stop-color="#82b4a7"/></linearGradient>
   <linearGradient id="rvFade"><stop stop-color="#edf4ea"/><stop offset=".20" stop-color="#edf4ea" stop-opacity=".96"/><stop offset=".52" stop-color="#edf4ea" stop-opacity="0"/></linearGradient>
   <linearGradient id="rvSun" x2="0" y2="1"><stop stop-color="#f8aa6a"/><stop offset="1" stop-color="#f8d79e"/></linearGradient>
   <path id="rvpine" d="M-1 1v-7l-9 1 5-5-6 1 6-6-4 1 6-7-4 2 5-8-3 1 4-7 1-7 2 9 3 6-3-1 5 8-4-2 6 7-4-1 5 6-6-2 6 6-9-2v8Z"/>
   </defs><path fill="url(#rvSky)" d="M0 0h960v200H0Z"/><circle cx="610" cy="68" r="41" fill="#fff0c6" opacity=".54"/><circle cx="610" cy="68" r="33" fill="url(#rvSun)"/>`+shore+`
   <path fill="url(#rvLake)" d="M0 130H960V200H0Z"/>`+water+tree+`
   <path fill="#1e514b" d="M630 182l93-5 81-31 156-31v84l-61-12-142 1z"/>
   <path fill="#113f3c" d="M752 200l102-22 106-18v40Z"/>
   <g fill="#29594c"><path d="M523 159q28 6 53-1l-8 6h-36Z"/><path d="M548 159l3-12 3-1 5 14Zm-2-13 7-5 6 4Z"/><path stroke="#355448" d="M550 151l26 15"/></g>
   <g stroke="#345c54" stroke-width="1.5" fill="none" stroke-linecap="round"><path d="M447 33q7-1 9 4 1-5 7-7m-39 11q5 0 6 4 2-4 6-5m30 7q4 0 6 3 1-4 5-5m24-22q6-1 8 4 2-5 8-6"/></g>
   <path fill="url(#rvFade)" d="M0 0h960v200H0Z"/></svg>`
 }
 return {banner:landscape(),art,color:k=>pictures[k][0],tint:k=>pictures[k][2]}
})()
