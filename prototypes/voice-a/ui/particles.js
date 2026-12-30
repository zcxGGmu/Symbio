function drawDial(canvas,s){
 let ctx=canvas.getContext('2d'),{t,energy,width:w,height:h,style}=s
 let {cos,sin,PI}=Math, tau=2*PI
 let rgb=tones[style][1].map(x=>Math.round(x*255)).join(',')
 ctx.save();ctx.clearRect(0,0,w,h);ctx.translate(w/2,h*.47);ctx.scale(h/620,h/620)
 const col=a=>`rgba(${rgb},${a})`
 const arc=(r,a,b,alpha,l=.7)=>{ctx.strokeStyle=col(alpha);ctx.lineWidth=l;ctx.beginPath();ctx.arc(0,0,r,a,b);ctx.stroke()}
 const line=(x,y,u,v,a,width=.7)=>{ctx.strokeStyle=col(a);ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke()}
 let halo=ctx.createRadialGradient(0,0,62,0,0,305)
 halo.addColorStop(0,col(.033));halo.addColorStop(.52,col(.083+energy*.045));halo.addColorStop(.84,col(.021));halo.addColorStop(1,col(0))
 ctx.fillStyle=halo;ctx.fillRect(-320,-320,640,640)
 arc(269,0,tau,.13);arc(229,0,tau,.11)
 for(let j=0;j<2;j++){
   ctx.rotate(PI)
   for(let k of [-1,1]){
     let angle=.145*k
     arc(248,k>0?angle:-1.11,k>0?1.11:angle,.30,.7)
     arc(253,k>0?.33:-.76,k>0?.76:-.33,.18,2)
     let y=k*125
     line(271,y,282,y,.44);line(276.5,y-5.5,276.5,y+5.5,.44)
     line(209,k*15,209,k*33,.5,1.4)
     line(206,k*33,212,k*33,.5,1.2)
   }
   for(let i=-62;i<=62;i++){
      let a=i*PI/150,R=268,r=i%10===0?R-11:i%5===0?R-7:R-3
      line(r*cos(a),r*sin(a),R*cos(a),R*sin(a),i%10===0?.52:.21)
   }
   let a=(t*.175+.73)%tau
   arc(270,a,a+.38,.55,1.35)
   arc(270,a+.4,a+.42,.84,1.55)
   for(let i=-17;i<=17;i++){
     let angu=i*.031+.65*sin(t*.28)
     arc(235,angu,angu+.012,.49*(1-Math.abs(i)/18),2.1)
   }
   line(227,0,295,0,.32)
   ctx.fillStyle=col(.81);ctx.beginPath();ctx.moveTo(229,0);ctx.lineTo(237,3);ctx.lineTo(237,-3);ctx.fill()
   for(let i=-19;i<=19;i++){
     let f=sin(t*6+i*.55)
     let l=1.9+(.25+f*f)*((.4+.6*sin(t*2+i*1.22))**2)*(3.9+energy*18)*(1-Math.abs(i)/20)
     line(301,i*4.1,301+l,i*4.1,.44+.21*energy,1.42)
   }
 }
 ctx.restore()
}


function particleStage(){
 const el=document.createElement('div');el.className='soul';el.innerHTML='<canvas id="atmos" aria-hidden="true"></canvas><canvas id="avatar" role="button" aria-label="粒子环，点击唤起共生，可拖动旋转" tabindex="0"></canvas>'
 const cv=el.lastChild,dial=el.firstChild,model=synthModel()
 let paint=renderer(cv,model),compat=!!cv.getContext('2d'),lost=false,dirty=true,last=0,t=.33,a=0,lastA=0,energy=0,grab=null,mouse=[0,0],dragged=false,yaw=0,tilt=0,manual=null,prev='',from=0,to=0,since=0,speed=0,ui=0
 const {sin,cos,min,max,PI,abs,exp}=Math,cl=(n,x=0,y=1)=>min(y,max(x,n)),smooth=x=>(x=cl(x),x*x*(3-2*x))
 cv.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true})
 cv.addEventListener('webglcontextrestored',()=>{paint=renderer(cv,model);lost=false;dirty=true})
 function aura(s){
   const {width:w,height:h,style,t,morph}=s,ctx=dial.getContext('2d'),col=(rgb,x)=>`rgba(${rgb},${x})`
   if(morph<1)drawDial(dial,s)
   else ctx.clearRect(0,0,w,h)
   if(!morph)return
   ctx.save();ctx.globalAlpha=morph
   ctx.translate(w/2,h*.50);let unit=min(w/684,h/625);ctx.scale(unit,unit)
   const blue='50,173,247',mint='86,255,218',white='198,249,255',tau=PI*2
   function glow(x,y,r,c,intensity){
     let g=ctx.createRadialGradient(x,y,0,x,y,r)
     for(let [j,p] of [[0,1],[.12,.64],[.43,.185],[1,0]])g.addColorStop(j,col(c,p*intensity))
     ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)
   }
   function arc(r,c,x,l=.9,start=0,end=tau){ctx.beginPath();ctx.arc(0,0,r,start,end);ctx.lineWidth=l;ctx.strokeStyle=col(c,x);ctx.stroke()}
   if(h<150){arc(185,mint,.97,18);arc(215,blue,.86,8);arc(123,white,.65,10,t,t+2.53)}glow(0,0,309,blue,.247);glow(0,0,176,mint,.146)
   if(h>140){
     arc(252,blue,.29);arc(264,blue,.22);arc(221,blue,.24)
     ctx.setLineDash([1.65,6.9]);arc(229,white,.5,2);ctx.setLineDash([])
     for(let k=0;k<240;k++){
       const x=k*tau/240+t*.022,R=k%10===0?260:k%5===0?254:250
       ctx.beginPath();ctx.moveTo(cos(x)*246,sin(x)*246);ctx.lineTo(cos(x)*R,sin(x)*R);ctx.lineWidth=k%5?1:1.65;ctx.strokeStyle=col(k%10?blue:mint,k%5?.42:.76);ctx.stroke()
     }
     for(let i=0;i<4;i++){let q=i*PI*.5+.26-.05*t;arc(264,mint,.73,1.68,q,q+.47);arc(265,mint,.6,3,q+.48,q+.53);arc(236,mint,.41,3,i*PI*.5+.09*t,i*PI*.5+.09*t+.22)}
     for(let j=0;j<2;j++){
       ctx.save();ctx.rotate((j?-.345:.4)+tilt*.08)
       let r=min((j?361:345),w/unit*.495),ry=j?110:122,p=(j?3.63:.45)+(j?-.17:.16)*t+yaw
       ctx.beginPath();ctx.ellipse(0,0,r,ry,0,0,tau);ctx.strokeStyle=col(blue,.29);ctx.lineWidth=.94;ctx.stroke()
       let x=r*cos(p),y=ry*sin(p);glow(x,y,26,mint,.74);glow(x,y,9,white,.96);ctx.fillStyle='white';ctx.beginPath();ctx.arc(x,y,2.75,0,tau);ctx.fill();ctx.restore()
     }
     arc(86,blue,.33);ctx.setLineDash([1.4,5]);arc(78,mint,.51,1.8);ctx.setLineDash([])
     for(let i=0;i<3;i++)arc(64,mint,.43,1.1,t*.36+i*tau/3,t*.36+i*tau/3+1)
     arc(28,mint,.5,1.05);arc(24,blue,.42,1)
   }
   let f=.93+.084*sin(t*1.4)
   glow(0,0,108*f,blue,.56);glow(0,0,49*f,mint,.62);glow(0,0,21*f,white,.96);glow(0,0,10,white,1)
   ctx.scale(1,.027);glow(0,0,152,mint,.96);ctx.restore()
 }
 function pose(s){
   let w=el.clientWidth,h=el.clientHeight
   if(!(w*h)||lost)return
   let scale=h<75?3:compat?min(1.72,690/h):min(max(2,devicePixelRatio),1380/h,2220/w)
   let width=Math.round(w*scale),height=Math.round(h*scale)
   if(cv.width!==width||cv.height!==height){cv.width=dial.width=width;cv.height=dial.height=height}
   s.width=width;s.height=height
   s.zoom*=min(1,w/h*(1.35-.32*s.morph))
   aura(s);paint(s)
 }
 function live(now){
   if(lost||document.hidden||!el.isConnected||el.closest(".dock"))return
   const active=isOpen()&&chat.phase!=='falling',tiny=el.parentNode?.classList.contains('dock')
   if(!dirty&&active===!!to&&(still||!!dialog||now-last<(tiny?79:compat?43:a===0&&!active?33:19)))return
   let dt=min(.12,(now-last)*.001);last=now;dirty=false
   if(!still&&!dialog)t+=dt
   if(active!==!!to){
     to=active?1:0;from=a;since=now;speed=still?0:Math.abs(to-a)*(to?1380:1280)
     manual=null;mouse=[0,0]
   }
   a=speed?from+(to-from)*smooth((now-since)/speed):to
   if(still)a=to
   if(a!==lastA||prev!==chat.phase){el.dataset.pose=a===1?'head':a===0?'ring':'morph';prev=chat.phase;lastA=a}
   let speaking=chat.phase==='speaking',reply=chat.phase==='reply'
   energy+=((still?0:chat.amplitude)-energy)*(1-exp(-dt*16))
   let target=a*(.51*(1-smooth((now-since-400)/1550))+(speaking?.098*sin(t*.96):.08))+.16*mouse[0]
   let Y=a*(reply?-.047:.023*sin(t*1.62)+.03*energy)+.102*mouse[1]
   yaw+=((manual?manual[0]:still?0:target)-yaw)*(still||manual?1:1-exp(-dt*5))
   tilt+=((manual?manual[1]:still?0:Y)-tilt)*(still||manual?1:1-exp(-dt*5))
   let blink=still?0:exp(-(((t%4.73-3.75)/.089)**2))
   pose({t,yaw,pitch:tilt,roll:still?0:a*(reply?-.066:.022*sin(t*1.67)),blink,lift:still?0:.02*sin(t*1.74),energy,gazeX:mouse[0]*.023,gazeY:-mouse[1]*.012,morph:1-a,pure:chat.pure?1:.21,style:chat.tone,zoom:tiny?1.26:1})
 }
 function loop(n){live(n);requestAnimationFrame(loop)}
 requestAnimationFrame(loop)
 new ResizeObserver(()=>{dirty=true}).observe(el)
 const reset=()=>{manual=null;dirty=true}
 cv.onpointerdown=e=>{if(e.button||el.closest('.dock'))return;grab=[e.clientX,e.clientY,yaw,tilt];dragged=false;cv.setPointerCapture(e.pointerId)}
 cv.onpointermove=e=>{
   let r=cv.getBoundingClientRect()
   if(grab){
     let x=e.clientX-grab[0],y=e.clientY-grab[1]
     if(abs(x)+abs(y)>4){dragged=true;manual=[cl(grab[2]+x*5.2/r.width,-3.14,3.14),cl(grab[3]+y*2.62/r.height,-.64,.64)];dirty=true}
   }else if(e.pointerType!=='touch')mouse=[(e.clientX-r.left)/r.width*2-1,(e.clientY-r.top)/r.height*2-1]
 }
 cv.onpointercancel=cv.onlostpointercapture=cv.onpointerup=()=>{grab=null}
 cv.onpointerleave=()=>mouse=[0,0]
 cv.onclick=e=>{if(el.closest('.dock'))return;if(!dragged){if(!isOpen())vAction('start');else reset()}dragged=false}
 cv.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!isOpen())vAction('start');else reset()}}
 return {el,draw(){dirty=true},mount(host){
   if(!host)return
   if(host!==el.parentNode){
     let mini=host.classList.contains('dock')
     let old=el.isConnected?el.getBoundingClientRect():null
     host.append(el);cv.tabIndex=mini?-1:0
     if(old&&!still&&old.height>0){
       let next=el.getBoundingClientRect(),x=old.x+old.width/2-next.x-next.width/2,y=old.y+old.height/2-next.y-next.height/2
       if(next.height&&abs(x)+abs(y)>15)el.animate([{transform:`translate(${x}px,${y}px) scale(${old.height/next.height})`},{transform:'none'}],{duration:436,easing:'cubic-bezier(.2,.78,.24,1)'})
     }
   }
   cv.setAttribute('aria-label',isOpen()?'共生机器人，可拖动旋转，单击复位':'粒子环，点击唤起共生，可拖动旋转')
   dirty=true
 }}
}
