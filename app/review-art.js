'use strict'
// The review scene owns the particle buffers. No note contents are passed to the renderer.
const ReviewArt=(()=>{
const paths={
 play:'M7 4 20 12 7 20Z',pause:'M8 5v14M16 5v14',
 today:'M5 4h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM7 2v4m10-4v4M3 9h18m-13 6 2.5 2.5L16 12',
 notes:'M5 3h13a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5V3Zm3 0v18m3-13h6m-6 4h4M3 8h2m-2 8h2',
 due:'M3 11a9 9 0 1 1 2.2 7M3 4v7h6m3-4v5l3 2',
 news:'M5 4h13v14q0 3 2 3H5q-2 0-2-3V4h2Zm13 4h3v11q0 2-2 2M7 8h7m-7 4h7m-7 4h4',
 invest:'M3 3v17h18M7 14l5-6 3 3 6-7m-5 0h5v5',
 clarity:'M9 17v-1c0-2-4-4-4-7a7 7 0 0 1 14 0c0 3-4 5-4 7v1zm1 4h4M12 17v-6m-2-2 2 2 2-2',
 society:'M2 12a10 10 0 1 0 20 0 10 10 0 0 0-20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20Z',
 dialogue:'M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 2-2M7 9h10M7 13h6',
 reading:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v14',
 resume:'M8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0M5 21v-2q0-4 4-4h6q4 0 4 4v2',
 agents:'M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
 knowledge:'M2 7 12 2l10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
 spark:'M10 4q1 9 9 9-8 1-9 9-1-8-8-9 7-1 8-9Zm8-3q0 4 4 4-4 0-4 4 0-4-4-4 4 0 4-4Z',
}
const tones={news:'#62c9f9',invest:'#55dcbb',clarity:'#ffbf6e',society:'#74acff',
 dialogue:'#bda2ff',reading:'#bb9cff',resume:'#66d3d8',agents:'#89a5ff',knowledge:'#73cffa'}
const color=k=>tones[k]||'#86cfff'
const tint=k=>color(k)+'1a'
function art(k){
 return '<svg class="rv-art" aria-hidden="true" viewBox="0 0 84 84" fill="none" stroke="'+color(k)+'">'+
  '<circle cx="42" cy="42" r="33" fill="'+tint(k)+'" stroke-opacity=".36"/>'+
  '<circle cx="42" cy="42" r="38" stroke-dasharray="1 4.4" opacity=".74"/>'+
  '<path d="M5 42a37 37 0 0 1 24-34m50 34a37 37 0 0 1-24 34" opacity=".68"/>'+
  '<g fill="#d1f0ff" stroke-width=".6"><circle cx="5" cy="42" r="1.5"/><circle cx="79" cy="42" r="1.5"/></g>'+
  '<path transform="translate(22 22) scale(1.666)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="'+paths[k]+'"/></svg>'
}
const motionPref=matchMedia('(prefers-reduced-motion: reduce)')
let paused=false
try{paused=localStorage.getItem('symbio.review.paused')==='1'}catch{}
let orbFrame=0,probe,observer,dialogs,visible=true
let tx=0,ty=0,px=0,py=0,elapsed=0,tick=0,sceneFrame=null,band=null
const tau=Math.PI*2,cos=Math.cos,sin=Math.sin
function createGalaxy(el,front,w,h){
 const c=el.getContext('2d'),d=2,turn=tau
 const small=w<510,cx=w*(small ? .748 : w<580 ? .806 : .765),cy=h*(small ? .727:.485)
 const r=Math.min(w*(small ? .185:w<580 ? .141:.152),h*(small ? .254:.424))
 for(const canvas of [el,front]){canvas.width=w*d;canvas.height=h*d}
 c.setTransform(d,0,0,d,0,0)
 let seed=9431
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 function haze(a,b,size,color,aspect=1){
  c.save();c.translate(a,b);c.scale(1,aspect)
  let g=c.createRadialGradient(0,0,0,0,0,size);g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00')
  c.fillStyle=g;c.fillRect(-size,-size,size*2,size*2);c.restore()
 }
 function line(a,b,f,g,color,width=.55){c.beginPath();c.moveTo(a,b);c.lineTo(f,g);c.strokeStyle=color;c.lineWidth=width;c.stroke()}
 // Draw the background once per size. Only the transparent foreground animates.
 const bg=c.createLinearGradient(0,0,w,h)
 bg.addColorStop(0,'#10223d');bg.addColorStop(.42,'#101e3b');bg.addColorStop(.75,'#0b1030');bg.addColorStop(1,'#1d153c')
 c.fillStyle=bg;c.fillRect(0,0,w,h)
 haze(0,0,w*.51,'#264d852f')
 haze(cx-r*.89,cy-r*.22,r*2.04,'#074fba7f')
 haze(cx+r*.93,cy+r*.29,r*1.77,'#6d32d27a')
 haze(cx,cy+r*.24,r*2.7,'#3e39b532',.51)
 for(let u=12;u<w;u+=15)for(let v=10;v<h;v+=15){
  c.fillStyle=u<w*.41?'#90bbff11':'#90bbff24';c.fillRect(u,v,1,1)
 }
 for(let i=0;i<540;i++){
  let a=w*(.23+.77*rnd()),b=rnd()*h,s=.32+1.15*rnd()**4
  c.fillStyle='rgba(135,186,255,'+(.15+.65*rnd())*Math.min(1,(a/w-.23)*3)+')';c.fillRect(a,b,s,s)
 }
 for(let i=0;i<30;i++){
  c.beginPath();let k=i/30
  c.moveTo(w*.13,h+4+i)
  c.bezierCurveTo(.45*w,h*.77+k*21,.42*w,h*(1.28-k*.77),cx,cy+r*.37+k*13)
  c.bezierCurveTo(cx+r*.97,cy+r*(.08+k*.29),cx+r*1.67,h*.3+k*h*.47,w+4,h*(.18+k*.34))
  c.strokeStyle=i%6?'#628aff23':'#639bff55';c.lineWidth=.53;c.stroke()
 }
 c.save();c.translate(cx,cy)
 c.rotate(-.27)
 for(let i=0;i<3;i++){
  c.strokeStyle=['#5f91ff5f','#9a91fa50','#529af44b'][i];c.beginPath()
  c.ellipse(0,0,r*(1.48+i*.22),r*(.47+i*.19),-.02-i*.27,0,turn);c.stroke()
 }
 for(let i=0;i<128;i++){
  let a=i*turn/128,s=i%8?1.105:1.154
  line(cos(a)*r*1.076,sin(a)*r*1.076,cos(a)*s*r,sin(a)*s*r,i%8?'#90c9fe56':'#8adbffbf')
 }
 c.restore()
 c.globalCompositeOperation='lighter'
 haze(cx-.65*r,cy-.4*r,r*.97,'#007fde4c')
 haze(cx+.63*r,cy+.37*r,r*.88,'#6834c259')
 const ctx=front.getContext('2d')
 ctx.setTransform(d,0,0,d,0,0)
 ctx.globalCompositeOperation='lighter'
 // Accumulate subpixel energy in a reusable buffer instead of issuing one draw per particle.
 const dust=document.createElement('canvas')
 const size=2*Math.ceil(1.53*r*d),half=size/2
 dust.width=dust.height=size
 const ink=dust.getContext('2d'),img=ink.createImageData(size,size),buf=img.data
 const light=new Float32Array(size*size),cols=new Float32Array(size*3)
 const colors=[[56,127,255],[42,211,255],[73,142,255],[119,99,255],[197,101,255],[112,119,255]]
 for(let u=0;u<size;u++){
  const f=Math.min(4.999,Math.max(0,2.5+(u-half)/r/d*2.4)),k=f|0
  for(let k2=0;k2<3;k2++)cols[3*u+k2]=colors[k][k2]*(1+k-f)+colors[k+1][k2]*(f-k)
 }
 const count=small?184:262,rings=small?48:76,stray=small?1200:2760
 const phase=new Float32Array(count*rings),power=new Float32Array(count*rings)
 for(let j=0;j<rings;j++)for(let i=0;i<count;i++){
  phase[j*count+i]=tau*(j+rnd()*.22)/rings
  power[j*count+i]=(.19+1.18*rnd()**3)*(small ? .92:1)
 }
 const motes=Array.from({length:stray},()=>[tau*rnd(),tau*rnd(),(rnd()-.33)*(.13+.44*rnd()**2),.09+rnd()**2*.92,.13+.32*rnd()])
 const stars=Array.from({length:74},()=>[w*(.455+.56*rnd()),rnd()*h,rnd()*tau,rnd()+.25])
 const arc=ctx.createLinearGradient(-r,r*.5,r,-r*.25)
 ;['#378dff','#36e4ff','#548fff','#7863ff','#cf72ff','#7d72ff'].forEach((col,i)=>arc.addColorStop(i/5,col))
 function point(u,v,lum){
  const sx=half+u*d,sy=half+v*d,ix=sx|0,iy=sy|0
  if(ix<1||iy<1||iy>size-2||ix>size-2)return
  const j=iy*size+ix,fx=sx-ix,fy=sy-iy
  light[j]+=(1-fx)*(1-fy)*lum
  light[j+1]+=fx*(1-fy)*lum
  light[j+size]+=(1-fx)*fy*lum
  light[j+size+1]+=fx*fy*lum
 }
 function star(u,v,s,color){
  const glow=ctx.createRadialGradient(u,v,0,u,v,s*3.6)
  glow.addColorStop(0,color+'cb');glow.addColorStop(.35,color+'41');glow.addColorStop(1,color+'00')
  ctx.fillStyle=glow;ctx.fillRect(u-4*s,v-4*s,s*8,s*8)
  ctx.fillStyle='#d3f7ffb6';ctx.fillRect(u-s,v-.31,2*s,.62);ctx.fillRect(u-.31,v-s,.62,s*2)
  ctx.fillStyle='#fcffff';ctx.fillRect(u-.77,v-.77,1.54,1.54)
 }
 const sx=new Float32Array(15),sy=new Float32Array(15)
 return (time,x,y)=>{
  ctx.clearRect(0,0,w,h)
  ctx.fillStyle='#99cfff'
  for(const [a,b,f,s] of stars){
   ctx.globalAlpha=.36+.31*sin(f+time*s*2)
   ctx.fillRect(a+sin(f+.32*time)*3,b+4*cos(f+time*.31),s,s)
  }
  ctx.globalAlpha=1
  for(let orbit=0;orbit<3;orbit++){
   const angle=-.29-orbit*.27,a=.65+orbit*2.1+time*(.38+.078*orbit)*(orbit===1?-1:1)
   const dx=r*(1.48+orbit*.22),dy=r*(.47+orbit*.19),col=orbit===1?'#b689ff':'#60d4ff'
   ctx.globalAlpha=1;ctx.save();ctx.translate(cx,cy);ctx.rotate(angle)
   for(let j=9;j>=0;j--){
    const start=a-j*.045*(orbit===1?-1:1)
    ctx.beginPath();ctx.ellipse(0,0,dx,dy,0,start-(orbit===1?0:.046),start+(orbit===1 ? .046:0))
    ctx.strokeStyle=col;ctx.globalAlpha=.6*(1-j/10);ctx.lineWidth=.9;ctx.stroke()
   }
   ctx.globalAlpha=1
   star(dx*cos(a),dy*sin(a),2.15+.5*sin(time*1.1+orbit),col)
   ctx.restore()
  }
  const phi=.717+.19*y+.107*sin(.83*time),rot=-.49+.19*x+.165*sin(.56*time)
  const cp=cos(phi),sp=sin(phi),cr=cos(rot),sr=sin(rot)
  const radius=r*(1+.025*sin(1.36*time)),tw=.25+.295*x+.56*sin(time*.65)
  let ax,ay,az,ux,uy,uz,vx,vy,vz,minor,wave,flow,A,B,Z
  // Project a moving frame along the ring. Both angular phases close after one turn.
  function section(a){
   const ca=cos(a),sa=sin(a),twist=1.5*a+tw,ct=cos(twist),st=sin(twist)
   const dist=.721+.055*cos(3*a+1-.61*time)
   const z0=.172*sin(2*a+1+x*.58-.83*time)
   const hx=ca*cr-sa*cp*sr,hy=ca*sr+sa*cp*cr,hz=sa*sp
   const jx=sp*sr,jy=-sp*cr
   ax=dist*hx+z0*jx;ay=dist*hy+z0*jy;az=dist*hz+z0*cp
   ux=hx*ct+jx*st;uy=hy*ct+jy*st;uz=hz*ct+cp*st
   vx=(jx*ct-hx*st)*.66;vy=(jy*ct-hy*st)*.66;vz=(cp*ct-hz*st)*.66
   minor=.294+.06*sin(3*a+.7+y*.46-.76*time)+.033*cos(5*a-1+.73*time)
   wave=1.5*a+x+.53*time
   flow=.5*a+.32*sin(2*a+.62*time)+.69*time
  }
  function locate(b,q){
   const m=(minor+q)*(1+.143*cos(3*b+wave)),cc=m*cos(b),ss=m*sin(b)
   Z=az+uz*cc+vz*ss
   const k=radius*(1+Z*.089)
   A=k*(ax+ux*cc+vx*ss);B=k*(ay+uy*cc+vy*ss)
  }
  light.fill(0)
  const drive=time*.25
  ctx.strokeStyle=arc
  for(let i=0;i<count;i++){
   const a=i*tau/count+drive
   section(a)
   for(let j=0;j<rings;j++){
    const id=j*count+i,b=phase[id]+flow
    locate(b,0)
    const val=power[id]*(1.08+.63*Z+.44*sin(2*b+5*a-time*2.7))
    point(A,B,val)
    if(power[id]>.68){point(A+.49,B+.11,val*.52);point(A-.1,B-.51,val*.47)}
   }
  }
  for(const [a,b,q,lum,rate] of motes){
   section(a+time*rate)
   locate(b+flow+.4*cos(a+time*rate),q*(.88+.21*sin(b+.89*time)))
   point(A,B,lum*(1.55+.72*sin(time*1.7+a*3)))
  }
  for(let j=0,n=0;j<light.length;j++,n+=4){
   const v=light[j]
   if(v<.008){buf[n+3]=0;continue}
   const col=j%size*3,amp=Math.min(2.3,1.05+v*.66)
   buf[n]=cols[col]*amp;buf[n+1]=cols[col+1]*amp;buf[n+2]=cols[col+2]*amp;buf[n+3]=Math.min(255,v*(small?305:412))
  }
  ink.putImageData(img,0,0)
  ctx.drawImage(dust,cx-half/d,cy-half/d,size/d,size/d)
  ctx.globalAlpha=small ? .23:.62
  ctx.drawImage(dust,cx-half/d+.2,cy-half/d+.2,size/d,size/d)
  ctx.save();ctx.translate(cx,cy)
  for(let j=0;j<48;j++){
   const b=tau*j/48
   ctx.beginPath()
   for(let i=0;i<=124;i++){
    section(i*tau/124+drive);locate(b+flow,0)
    ctx.lineTo(A,B)
   }
   ctx.globalAlpha=j%7===0 ? .59:.188+.07*cos(b+time*.6)
   ctx.lineWidth=j%7===0 ? .87:.59;ctx.stroke()
  }
  ctx.globalAlpha=1
  for(let j=0;j<6;j++){
   const a=j*2.39+.35+time*(.49+j*.035)
   const b=j*1.15
   for(let i=0;i<15;i++){
    section(a-.012*i);locate(b+flow,.032)
    sx[i]=A;sy[i]=B
   }
   ctx.lineWidth=.9
   for(let i=1;i<15;i++){
    ctx.beginPath();ctx.moveTo(sx[i-1],sy[i-1]);ctx.lineTo(sx[i],sy[i])
    ctx.strokeStyle='#bcecff';ctx.globalAlpha=.7*(1-i/15);ctx.stroke()
   }
   ctx.globalAlpha=1
   star(sx[0],sy[0],2.6+sin(time*1.5+j),sx[0]>0?'#ba74ff':'#52cfff')
  }
  ctx.restore()
 }
}
function move(t){
 orbFrame=0
 if(!sceneFrame||!band?.isConnected)return
 const dt=tick?Math.min(.07,(t-tick)/1000):0
 if(dt>=1/32||!tick){
  tick=t;elapsed+=dt
  const f=1-Math.exp(-dt*7.6)
  px+=(tx-px)*f;py+=(ty-py)*f
  sceneFrame(elapsed,px,py)
 }
 orbFrame=requestAnimationFrame(move)
}
function syncMotion(){
 if(!band)return
 const reduced=motionPref.matches||document.documentElement.classList.contains('reduce-motion')
 const active=!!sceneFrame&&!paused&&!reduced&&visible&&!document.hidden&&!document.querySelector('dialog[open]')
 const heroVisible=!band.hidden&&band.offsetWidth
 band.closest('.rv-home').dataset.kinetic=String(active)
 if(active&&heroVisible&&!orbFrame){tick=0;orbFrame=requestAnimationFrame(move)}
 if((!active||!heroVisible)&&orbFrame){cancelAnimationFrame(orbFrame);orbFrame=0}
 const key=band.querySelector('[data-rv=motion]')
 key.disabled=reduced
 const label=reduced?'已启用减少动态效果':paused?'播放动态特效':'暂停动态特效'
 key.setAttribute('aria-label',label);key.title=label
 key.querySelector('path').setAttribute('d',paths[paused||reduced?'play':'pause'])
}
function toggle(){
 paused=!paused
 try{localStorage.setItem('symbio.review.paused',paused?'1':'0')}catch{}
 syncMotion()
}
function detach(){
 probe?.disconnect();observer?.disconnect();dialogs?.disconnect()
 if(orbFrame)cancelAnimationFrame(orbFrame)
 if(band)band.onpointerleave=band.onpointermove=null
 orbFrame=0;sceneFrame=band=probe=observer=dialogs=null
}
function mount(){
 detach()
 band=document.querySelector('#notebook .rv-cover')
 if(!band)return
 tx=ty=px=py=0;visible=true
 let boxKey=''
 const resize=()=>{
  if(!band?.isConnected)return
  const w=band.clientWidth,h=band.clientHeight,key=w+':'+h
  if(!w||!h||boxKey===key){syncMotion();return}
  boxKey=key
  sceneFrame=createGalaxy(band.querySelector('.rv-sky'),band.querySelector('.rv-stream'),w,h)
  sceneFrame(elapsed,px,py);syncMotion()
 }
 resize()
 probe=new ResizeObserver(resize);probe.observe(band)
 observer=new IntersectionObserver(items=>{
  for(const entry of items)if(entry.target===band){visible=entry.isIntersecting;syncMotion()}
 })
 observer.observe(band)
 dialogs=new MutationObserver(syncMotion)
 dialogs.observe(document.documentElement,{attributes:true,attributeFilter:['class']})
 for(const dialog of document.querySelectorAll('dialog'))dialogs.observe(dialog,{attributes:true,attributeFilter:['open']})
 band.onpointermove=ev=>{
  if(paused||ev.pointerType==='touch')return
  const box=band.getBoundingClientRect()
  tx=2*(ev.clientX-box.left)/box.width-1;ty=2*(ev.clientY-box.top)/box.height-1
 }
 band.onpointerleave=()=>{tx=ty=0}
}
document.addEventListener('visibilitychange',syncMotion)
motionPref.addEventListener('change',syncMotion)
function still(book,i){
 const t='rv'+(book?'vio':'cyn')+i,color=book?'#ae8bff':'#62daff',pale=book?'#dfc6ff':'#adf7ff',end=book?'#6043ff':'#2573ff'
 let out='<svg aria-hidden="true" class="rv-still" viewBox="0 0 160 142"><defs><linearGradient id="'+t+'a" x1="0" x2="1" y1="0" y2="1"><stop stop-color="'+pale+'"/><stop offset=".5" stop-color="'+color+'"/><stop offset="1" stop-color="'+end+'"/></linearGradient><linearGradient id="'+t+'b" x1="0" x2="0" y1="0" y2="1"><stop stop-color="'+pale+'"/><stop offset=".29" stop-color="'+color+'"/><stop offset=".78" stop-color="'+end+'"/><stop offset="1" stop-color="'+end+'" stop-opacity=".03"/></linearGradient><radialGradient id="'+t+'g"><stop stop-color="'+color+'" stop-opacity=".39"/><stop offset="1" stop-color="'+end+'" stop-opacity="0"/></radialGradient><filter id="'+t+'f" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="3.4"/></filter></defs><ellipse cx="82" cy="78" rx="79" ry="75" fill="url(#'+t+'g)"/>'
 for(let i=0;i<9;i++)out+='<path d="M'+(20+i*13)+' 136l-96-51m'+(96-i*26+122)+' 51l96-51" stroke="'+color+'" opacity=".21" stroke-width=".55"/>'
 if(book){
  for(let i=2;i>=0;i--){
   out+='<g transform="translate(79 '+(48+i*19)+')"><g class="rv-plane" style="--lag:'+(-i*.64)+'s"><path d="M-48 0L0-23 48 0 0 24Z" fill="url(#'+t+'a)" fill-opacity="'+(.18+i*.06)+'" stroke="'+color+'" stroke-opacity=".7" stroke-width="1.2"/><path d="M-48 0L0 24 48 0V6L0 30-48 6Z" fill="url(#'+t+'a)" opacity=".58"/><path d="M-48 0L0 24 48 0M-48 6L0 30 48 6" stroke="'+pale+'" fill="none" stroke-width="1.1"/><path d="M-48 0L0 24 48 0" stroke="'+color+'" stroke-width="5" fill="none" filter="url(#'+t+'f)"/></g></g>'
  }
  out+='<g class="rv-plane" style="--lag:0s"><path d="M43 48L79 31 115 48 79 66Z" fill="none" stroke="#f6dcff" stroke-opacity=".87" stroke-dasharray="1 2"/><path d="M56 48l21-10m-13 14 30-14m-22 18 21-10" stroke="#efdfff" stroke-width="1.7"/></g><path class="rv-scan" d="M31 48V9M127 48V24M79 112V132" stroke="'+color+'" stroke-width=".6" stroke-dasharray="2 4"/>'
 }else{
  let bars=''
  ;[4,12,7,23,35,17,44,65,36,21,57,84,63,32,13,25,40,22,11,16,6].forEach((v,i)=>{
   let x=18+i*6,y=76-v*.56+6*Math.sin(i*.35)
   bars+='<g class="rv-beat" style="--duration:'+(1.6+i%5*.13)+'s;--lag:'+(-i*.145)+'s"><rect x="'+x+'" y="'+y+'" width="3.4" height="'+v+'" rx="1.7" fill="url(#'+t+'b)"/><circle cx="'+(x+1.7)+'" cy="'+y+'" r="1.5" fill="#c3fdff"/></g>'
  })
  out+='<g filter="url(#'+t+'f)">'+bars+'</g>'+bars+'<path d="M10 83C37 86 50 51 72 64S100 91 126 80 149 76 160 79" stroke="#6ef2ff" stroke-width="1.1" fill="none" opacity=".8"/>'
 }
 for(let i=1;i<24;i++)out+='<circle class="rv-glint" style="--lag:'+(-i*.53)+'s" cx="'+(14+i*43%130)+'" cy="'+(19+i*i*17%100)+'" r="'+(i%4?.7:1.3)+'" fill="'+pale+'" opacity=".73"/>'
 return (out+'</svg>')
}
return {mount,detach,toggle,art,still,paths,color,tint}
})()
