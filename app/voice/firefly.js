// Offline point geometry for the selected three-quarter portrait. Only the voice
// controller decides when to request the mic, start a turn or play audio.
let fireflyArt
function fireflyAssets(){
 if(fireflyArt)return fireflyArt
 const sphere=new Image()
 sphere.src='/voice/helix.png'
 fireflyArt=Promise.all([sphere.decode(),fetch('/voice/firefly.bin').then(response=>{
   if(!response.ok)throw Error('Firefly points unavailable')
   return response.arrayBuffer()
 })]).then(([,bytes])=>({sphere,points:fireflyPoints(bytes)}))
 fireflyArt.catch(()=>{fireflyArt=null})
 return fireflyArt
}
function fireflyPoints(bytes){
 // Each vertex stores two little-endian coordinates (1/32 px, 1254 px plate)
 // and a luminance byte. Assign depth, articulation weights and a sphere origin once.
 if(bytes.byteLength!==14720*5)throw Error('Invalid Firefly point count')
 const data=new DataView(bytes)
 const {sin,cos,sqrt,abs,max,min,hypot,exp}=Math,tau=Math.PI*2
 const clamp=(v,m=0,n=1)=>max(m,min(n,v)),smooth=v=>(v=clamp(v),v*v*(3-2*v))
 const points=[],eyes=[[396,575,27],[617,521,35]],[mx,my,mw]=[508,762,70]
 let seed=15227;const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 function point(u,v,a,extra=0){
  let x=(u-627)/627,y=(v-627)/627;
  let ey=0,pupil=0,base=0;
  for(const [ex,eyy,r] of eyes){
    let dx=(u-ex)/r,dy=(v-eyy+.19*(u-ex))/r;
    if(dx*dx*.12+dy*dy*.45<1){
     ey=clamp(2.5-(dx*dx*.115+dy*dy*.37)*2);
     base=(v-eyy-12+.19*(u-ex))/627;
     pupil=+((dx*dx+dy*dy)<1.05);
    }
  }
  const tx=(x+.18),ty=y+.18,channel=hypot(tx/.77,ty/.94);
  let z=(sqrt(max(0,1-channel*channel))-.56)*.68;
  z+=.155*exp(-((x+.29)**2*72+((y-.105)*7)**2));
  if(y>.55)z*=1-smooth((y-.55)*5);
  z+=.012*(rnd()-.5)+extra*.02;
  const dxM=(u-mx)/mw,dyM=v-my;
  const lip=clamp(1-(dxM/1.12)**4)*clamp(1-(dyM/56)**4);
  const strand=clamp((Math.abs(x+.02)-.39)*3.2)*clamp((y+.62)*1.7)*clamp((.51-y)*6);
  const ear=+(((u-926)/115)**2+((v-585)/140)**2<1);
  let mouth=abs(u-mx)<mw&&abs(v-my)<49?(1-((u-mx)/mw)**2)*clamp((v-my+1)/19,-.25,1):0;
  const phase=tau*rnd(),latitude=rnd()*2-1,az=rnd()*tau,dis=sqrt(1-latitude**2)*(.81+.2*rnd());
  points.push({x,y,z,ey,base,pupil,bright:a,rand:rnd(),phase,az,latitude,dis,extra,mouth,strand:strand*(1-ear),ear,lip,dxM,dyM});
 }
 for(let i=0;i<bytes.byteLength;i+=5){
   point(data.getUint16(i,true)/32,data.getUint16(i+2,true)/32,data.getUint8(i+4)/255)
 }
 // The iris satellites are separate from the fixed eyelash field.
 for(const [x,y,r] of eyes){
  for(let i=0;i<15;i++)point(x+.55*r*cos(tau*i/15),y+.55*r*sin(tau*i/15),.81,1);
  point(x-r*.35,y-r*.36,1,2);
 }
 // Low-intensity off-surface dust, with its own parallax.
 for(let i=0;i<1120;i++){
   let a=tau*rnd(),k=.76+rnd()**3*.47;
   point(627+k*cos(a)*562,638+k*sin(a)*530,.18+rnd()*.56,-1);
   let p=points.at(-1);p.z=rnd()*1.3-.65;
 }
 return points
}

function fireflyStage(host,{sphere,points},signal,refresh){
 const pi=Math.PI,tau=2*pi,{sin,cos,abs,max,min,hypot,exp}=Math
 const clamp=(v,m=0,n=1)=>max(m,min(n,v)),smooth=v=>(v=clamp(v),v*v*(3-2*v))
 const tone=[78,211,255],main='rgb('+tone+')'
 const el=document.createElement('div')
 el.className='soul firefly'
 el.innerHTML=`<canvas id="avatar" role="button" tabindex="0"></canvas>
   <div class="ff-tools">
     <button type="button" aria-pressed="false">预览流萤</button>
     <button type="button" data-va="focus" aria-controls="ffReading" aria-pressed="false">专注对话</button>
     <button type="button" aria-pressed="false">眼部特写</button>
   </div>`
 const canvas=el.firstChild,ctx=canvas.getContext('2d')
 if(!ctx)throw Error('No 2D canvas')
 const [preview,,eyes]=el.querySelectorAll('button')
 canvas.dataset.vertices=String(points.length)
 host.replaceChildren(el)
 let W,H,D,R,t=0,anim=0,closeUp=0,detail=false,last=0,progress=0
 let poseAt=0,poseFrom=0
 let yaw=0,pitch=0,tx=0,ty=0,drag,hover=false,moved=false,power=0
 let age=0,mood='idle',aimX=0,aimY=0,lookX=0,lookY=0,headY=0,headP=0,headR=0
 let wind=.003,speed=0,energy=0,previewing=false,active=false,visible=true
 const intent={idle:[0,0,0],wake:[-.027,-.025,0],listen:[.048,-.035,-.052],think:[.111,.11,.027],speak:[.02,.006,-.016],rest:[-.03,-.035,-.018],sleep:[0,-.07,0]}
 const dust=[],glows=[]
 for(let i=0;i<450;i++)dust.push([Math.random(),Math.random(),Math.random(),Math.random()]);
 for(const rgb of [tone,[116,246,255]]){
  let p=document.createElement('canvas');p.width=p.height=62;
  let g=p.getContext('2d'),color=rgb.join(','),fill=g.createRadialGradient(31,31,0,31,31,31);
  fill.addColorStop(0,'#ffffff');fill.addColorStop(.095,'rgba('+color+',.93)');fill.addColorStop(.25,'rgba('+color+',.32)');fill.addColorStop(1,'rgba('+color+',0)');g.fillStyle=fill;g.fillRect(0,0,62,62);glows.push(p);
 }
 function size(){
   const box=canvas.getBoundingClientRect()
   W=box.width;H=box.height
   if(W<1||H<1)return
   D=min(2,max(1.45,devicePixelRatio))
   R=min(H*.379,W*(W<470?.323:.276))
   const width=Math.round(W*D),height=Math.round(H*D)
   // Resizing clears the backing store. Paint in this layout pass so a
   // throttled display link never leaves an empty stage after changing views.
   if(canvas.width!==width||canvas.height!==height){
     canvas.width=width;canvas.height=height
     paint()
   }
   schedule()
 }
 const ro=new ResizeObserver(size);ro.observe(canvas);size();
 function glow(x,y,d,i=1){ctx.drawImage(glows[i],x-d/2,y-d/2,d,d)}
 function ring(r,col,width=1,alpha=1,start=0,end=tau,ry=r,rot=0){if(r<=0||ry<=0)return;ctx.beginPath();ctx.ellipse(0,0,r,ry,rot,start,end);ctx.lineWidth=width;ctx.strokeStyle=col;ctx.globalAlpha=alpha;ctx.stroke()}
 function lines(points,col,weight=1,alpha=1){ctx.beginPath();for(const [x,y] of points)ctx.lineTo(x,y);ctx.lineWidth=weight;ctx.strokeStyle=col;ctx.globalAlpha=alpha;ctx.stroke()}
 function paint(){
   if(!W||!H)return;
   const c=ctx, r=R*(1+.014*power),a=smooth(progress);
   const strength=mood==='speak'?energy:0;
   const listen=mood==='listen',think=mood==='think';
   const k=1-closeUp,level=clamp(a*1.44)*k,tiltK=(1-closeUp*.78),smile=mood==='rest'?.24:0;
   const aurora=think?.65+.28*cos(3.3*t):listen?.32:.18+strength*.39;
   c.setTransform(D,0,0,D,W*.5*D,(H*.504+sin(t*.93)*r*.011)*D);c.clearRect(-W,-H,W*2,H*2);
   c.globalCompositeOperation='source-over';
   c.globalAlpha=1;
   let haze=c.createRadialGradient(0,0,.07*r,0,0,r*1.4);
   haze.addColorStop(0,'rgba('+tone+','+(.04+.035*strength)+')');haze.addColorStop(.68,'rgba('+tone+',.023)');haze.addColorStop(1,'rgba('+tone+',0)');
   c.fillStyle=haze;c.fillRect(-W*.5,-H*.6,W,H*1.2);
   c.fillStyle='#7cd5fa';
   for(const [x,y,z,p]of dust){
    let xx=(x-.5)*W, yy=((y+t*.004*(1+p))%1-.5)*H;
    if(xx*xx+yy*yy<r*r*.9)continue;
    c.globalAlpha=(.18+z*.45+.13*sin(t*1.5+p*tau));
    c.fillRect(xx,yy,p+.3,p+.3)
   }
   c.globalCompositeOperation='lighter';
   if(a>.05&&level>.02){
      // The projection foot is an ellipse in the horizontal plane.
      c.save();c.translate(0,r*1.004);
      const foot=c.createRadialGradient(0,0,0,0,0,r*.83);
      foot.addColorStop(0,'rgba('+tone+',.44)');foot.addColorStop(.32,'rgba('+tone+',.16)');foot.addColorStop(1,'rgba('+tone+',0)');
      c.save();c.scale(1,.135);c.globalAlpha=level*(.53+aurora*.33);c.fillStyle=foot;c.fillRect(-r,-r,2*r,2*r);c.restore();
      for(let j=0;j<4;j++){
         let base=r*(.29+j*.083+.008*cos(t+j));ring(base,main,.74,level*(.54-.09*j),0,tau,base*.115);
         let q=t*(.94-j*.5)+j;ring(base,main,1.23,level*.63,q,q+1.23,base*.115);
         c.globalAlpha=level*.72;glow(cos(q)*base,sin(q)*base*.115,11,0);
      }
      c.fillStyle=main;
      for(let i=0;i<132;i++){let [x,y,z,b]=dust[i],u=(y+t*(.16+.29*z))%1;let X=(x-.5)*r*(.93-u*.53)+r*.018*cos(u*5+i);let Y=-u*r*(.19+b*.25);c.globalAlpha=level*(1-u)*(.19+.53*z);c.fillRect(X,Y,.7+z,.7+z)}
      c.restore()
   }
   if(level>0&&(think||listen)){
     let p=(age/(think?1.1:2.35))%1;
     ring((1.04+p*.26)*r,main,1.4,level*(1-p)*.23);
   }
   const tilt=-.29+.043*sin(t*.31)+pitch*.36,rx=min(W*.49,r*1.88),ry=r*(.51+.031*sin(.4*t));
   for(let k=0;k<2;k++){
     ring(rx-6*k,main,.7,.2/(k+1),0,tau,ry-5*k,tilt-.018*k);
     const q=t*(k?.32:-.2)+.48+k*2.5;
     const X=cos(q)*(rx-6*k),Y=sin(q)*(ry-5*k);
     c.globalAlpha=.88;glow(X*cos(tilt)-Y*sin(tilt),X*sin(tilt)+Y*cos(tilt),15,0)
   }
   const rr=r*(1.11+.057*a+.014*strength);
   if(level>.02)for(let i=0;i<2;i++){
     let q=t*.21+(think?age*1.94:0)+i*pi+.55;
     for(let z=0;z<37;z++){
      const ang=q-.012*z,rx=rr+4;
      c.globalAlpha=level*(1-z/37)*(.42+.32*aurora);c.fillStyle=main;c.fillRect(cos(ang)*rx,sin(ang)*rx,1.45,1.45)
     }
     c.globalAlpha=level*(.5+.44*aurora);glow(cos(q)*(rr+5),sin(q)*(rr+5),18+aurora*10,0)
   }
   for(let k=0;k<3;k++){
    ring(rr+k*5,main,.62,.11+.14*+(k===0));
    for(let i=0;i<4;i++){let q=i*pi*.5+t*(k%2?-.09:.07)+1.1*k;ring(rr+5*k,main,k===1?1.1:.85,.39-.095*k,q,q+.46)}
   }
   for(let i=0;i<180;i++){const q=i*tau/180+.024*t,major=i%15===0,base=rr+9;
    if(abs(cos(q))<.16)continue;
    let l=(major?8:i%3===0?4:1.6)+strength*(5+3*sin(q*35+t*3)+2*cos(14*q-12*t));
    if(listen||think)l+=(think?6:3.3)*(.5+.5*cos(q*12-age*5))*(.5+.5*sin(q*17+age*6.2));
    lines([[base*cos(q),base*sin(q)],[(base+l)*cos(q),(base+l)*sin(q)]],main,major?1.13:.8,major?.76:.22);
   }
   for(let i=0;i<4;i++){const sign=i%2?1:-1,top=i>1, x=sign*rr*(top?.784:.933),y=rr*(top?-.621:.36),xe=sign*min(W*.472,r*1.82),ye=rr*(top?-.871:.652);
    if(abs(xe)-abs(x)>abs(ye-y)+5){
     lines([[x,y],[x+sign*abs(ye-y),ye],[xe,ye]],'#5aa3c5',.76,.47);
     lines([[xe-sign*14,ye],[xe,ye]],main,1.44,.79)
    }
    c.globalAlpha=.89;glow(x,y,20,0);
   }
   for(let i=0;i<5;i++){
    const q=t*(i%2?.26:-.178)+i*1.28;
    c.globalAlpha=.72;glow(rr*cos(q),rr*sin(q),17+5*cos(q*2),0);
   }
   if(a<1){
    c.save();c.globalAlpha=1-smooth(a*1.9);c.rotate(.037*sin(.65*t)+yaw*.69);c.translate(yaw*r*.078,pitch*r*.055);
    c.beginPath();c.arc(0,0,1.117*r,0,tau);c.clip();if(sphere.naturalWidth)c.drawImage(sphere,-1.353*r,-1.353*r,2.706*r,2.706*r);
    else ring(r,main,1,.3);
    c.restore();
   }
   const transition=4*a*(1-a),depth=sin(t*.62)*.034+yaw+headY*tiltK,up=cos(t*.77)*.017+pitch+headP*tiltK;
   const roll=headR*tiltK,rc=cos(roll),rs=sin(roll);
   const ca=cos(depth),sa=sin(depth),cx=cos(up),sx=sin(up);
   const blinking=(t+1.525)%6.54,blink=still?0:max(1-smooth(abs(blinking-.12)/.116),1-smooth(abs(blinking-3.94)/.133));
   const haloLift=think?(.08+.22*sin(9*age)):.05;
   const scan=think?(age*.9)%1*2.9-1.5:-5;

   const yo=sin(1.8*t)*.0042, baseRadius=r*1.035,val=baseRadius+(min(W*.83,H*1.52)-baseRadius)*closeUp;
   // Reduce bloom where adjacent dots converge in the desktop assistant pane.
   const minimumDot=min(.68,.29+.00315*val);
   const led=1-a, size=min(max(minimumDot,val/215),2.35);
   const dotColors=['rgb('+tone+')','rgb('+tone.map(x=>Math.round(x*.50+127))+')','#eeffff'];

   for(let i=0;i<points.length;i+=a===0?6:1){
    const p=points[i],noise=p.phase;let z=p.z;
    let x=p.x,y=p.y;
    if(p.extra===-1){
      x+=.058*sin(t*.87+noise);y+=.07*cos(t*.53+noise);
    }else{
      if(p.strand>0){
        let bend=p.strand*tiltK,dx=((wind+.012*cos(5.4*y+t*1.71+x))+.007*sin(11*x+t*2.2))*bend;
        x+=dx;y+=.012*bend*cos(6.6*x+t*1.78);z+=bend*.02*sin(x*5+y*2+t*.95)
      }
      if(p.ey){
        y-=p.ey*blink*p.base;
        if(p.pupil){x+=.003*sin(t*.84)+tx*.02+lookX*.010;y+=(.0027*cos(t*.91)+lookY*.008)*(1-blink)}
      }
      if(p.lip>0){
        y+=p.mouth*(.026*strength+.0015*sin(t))-.023*p.lip*smile*p.dxM*p.dxM;
        x+=p.dxM*p.lip*(.005*smile-.006*strength)
      }
    }
    let xx=x*ca+z*sa,zz=z*ca-x*sa;
    let yy=y*cx-zz*sx+yo;zz=zz*cx+y*sx;
    let hinge=clamp((.86-p.y)*4);
    const hx=xx*rc-(yy-.28)*rs;yy+=hinge*(xx*rs+(yy-.28)*(rc-1));xx+=(hx-xx)*hinge;
    if(a<1){
      let q=p.az+.167*t+1.66*led+depth;
      let mix=1-smooth((progress-p.rand*.167-(p.pupil?.195:0)-.065*(.45-p.y))/.67);
      let v=transition*(.09+.34*p.rand),u=noise+2.55*led;
      xx=xx*(1-mix)+mix*p.dis*sin(q)*.88+v*cos(u);
      yy=yy*(1-mix)+mix*p.latitude*.88+v*sin(u);
      zz=zz*(1-mix)+mix*p.dis*cos(q)+v*sin(1.4*u)
    }
    const scale=val*(1+.046*zz);
    const X=(xx+(.191)*closeUp)*scale,Y=(yy+.127*closeUp)*scale - a*r*.055*k;
    if(abs(X)>W/2+14||abs(Y)>H/2+14)continue;
    let b=(.84+.16*sin(t*(1.45+p.rand)+noise)+.078*cos(y*7.1-t*2))*p.bright;
    if(p.extra===-1)b*=.78;
    const gleam=max(0,1-abs((t*.59)%3.65-1.55-y+x*.22)*4.3);
    const streak=max(0,1-abs(scan-y-.23*x)*6);
    b*=1.135+.21*gleam+.43*streak+(p.ear?.21*aurora:0);
    if(p.pupil)b*=1.08+haloLift+.2*cos(t*4+noise);
    b*=a===0?(.05+.56*p.rand**3):(.06+.94*smooth(a*1.88));
    if(p.ey&&p.pupil&&blink>.33)b*=1-blink;
    c.globalAlpha=clamp(b);
    const sz=size*(.535+.84*p.bright+.13*+!!p.pupil+.095*strength+.17*gleam)*(p.extra===2?1.53:1);
    c.fillStyle=dotColors[p.extra===2?2:p.bright>.89&&p.rand>.58?1:0];
    if(sz>1.75){c.beginPath();c.arc(X,Y,sz*.55,0,tau);c.fill()}else c.fillRect(X-sz/2,Y-sz/2,sz,sz);
    if(p.extra===2||gleam>.4&&p.rand>.95||p.rand>.946&&p.bright>.73||streak>.6&&p.rand>.67||p.pupil&&p.rand>.84){
      c.globalAlpha=clamp(b*(p.extra===2?.69:p.pupil?.16:.37+.14*streak));glow(X,Y,sz*(p.extra===2?5:6.3),0);
    }
   }
   c.globalAlpha=1;c.globalCompositeOperation='source-over';
 }
 function schedule(){
   if(!signal.aborted&&visible&&!document.hidden&&!anim)anim=requestAnimationFrame(frame)
 }
 function frame(ms){
   anim=0
   if(!visible||document.hidden||signal.aborted||!W||!H)return
   if(!still){
     schedule()
     if(ms-last<(active||progress>0||drag?32:64))return
   }
   const dt=last?clamp((ms-last)/1000,0,.067):.017
   last=ms
   const ease=still?1:1-exp(-dt*5.7),fast=still?1:min(1,dt*10)
   const old=headY,[turn,nod,roll]=intent[mood]
   const searching=mood==='think'
   lookX+=((searching?.56:aimX)-lookX)*fast
   lookY+=((searching?-.77:aimY)-lookY)*fast
   headY+=(turn-headY)*ease;headP+=(nod-headP)*ease;headR+=(roll-headR)*ease
   energy+=((still?0:chat.amplitude)-energy)*min(1,dt*16)
   if(!still){
     t+=dt;age+=dt
     const airflow=.018*sin(t*1.27)+.01*sin(2.51*t)+energy*.013*cos(t*1.74)
     speed+=(airflow-wind)*dt*30-dt*speed*5.1-(headY-old)*.87;wind+=speed*dt
   }
   closeUp+=(+detail-closeUp)*fast
   // A covered or overloaded WebKit window may drop frames during a model warm-up.
   // Keep the transition in sync with speech while limiting the physics step above.
   progress=still?+active:clamp(poseFrom+(active?.84:-.91)*max(0,ms-poseAt)/1000)
   yaw+=(tx-yaw)*fast;pitch+=(ty-pitch)*fast;power+=(+hover-power)*ease
   const pose=progress===0?'ring':progress===1?'head':'morph'
   if(el.dataset.pose!==pose)el.dataset.pose=pose
   paint()
 }
 function draw(){
   if(session)previewing=false
   const opening=previewing||isOpen()
   if(active!==opening){
     active=opening;poseAt=performance.now();poseFrom=progress
     cancelAnimationFrame(anim);anim=0
   }
   if(!active){detail=false;tx=ty=0}
   const state={rising:'wake',speaking:'speak',buffering:'think',thinking:'think',reply:'listen',falling:'sleep'}
   const next=previewing?'rest':state[chat.phase]||'idle'
   if(mood!==next){age=0;mood=next}
   preview.disabled=!!session
   preview.textContent=previewing?'收起预览':session?'对话中':'预览流萤'
   preview.setAttribute('aria-pressed',previewing)
   eyes.disabled=!!session&&!active
   eyes.setAttribute('aria-pressed',detail)
   eyes.textContent=detail?'返回全貌':'眼部特写'
   canvas.setAttribute('aria-label',active?'重置流萤视角':'唤醒流萤并请求开启麦克风')
   schedule()
 }
 preview.onclick=()=>{previewing=!previewing;draw();refresh()}
 eyes.onclick=()=>{if(!session)previewing=true;detail=!detail;tx=ty=0;draw();refresh()}
 window.addEventListener('keydown',e=>{
   if(e.key!=='Escape'||session||e.defaultPrevented||document.querySelector('dialog[open]'))return
   if(previewing)preview.click()
   else if(el.closest('[data-focus]'))el.querySelector('[data-va=focus]').click()
 },{signal})
 canvas.onpointerdown=e=>{
   if(e.button!==0)return
   canvas.setPointerCapture(e.pointerId)
   drag=[e.clientX,e.clientY,tx,ty];moved=false
 }
 canvas.onpointermove=e=>{
   if(!drag){
     const box=canvas.getBoundingClientRect()
     aimX=clamp((e.clientX-box.left)/W*2-1,-1,1)
     aimY=clamp((e.clientY-box.top)/H*2-1,-1,1)
     return
   }
   const x=e.clientX-drag[0],y=e.clientY-drag[1]
   if(abs(x)+abs(y)>4)moved=true
   if(moved){tx=clamp(drag[2]+x*.0046,-.59,.59);ty=clamp(drag[3]-y*.0038,-.31,.31);schedule()}
 }
 canvas.onpointerup=canvas.onlostpointercapture=()=>{drag=null}
 canvas.onpointercancel=()=>{drag=null;moved=true}
 canvas.onpointerenter=()=>{hover=true}
 canvas.onpointerleave=()=>{hover=false;aimX=aimY=0}
 canvas.onclick=e=>{
   if(!moved||!e.detail){
     tx=ty=0;schedule()
     if(!active&&!session)vAction()
   }
   moved=false
 }
 canvas.onkeydown=e=>{
   if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)canvas.click()}
 }
 function visibility(){
   if(visible&&!document.hidden)schedule()
   else{cancelAnimationFrame(anim);anim=last=0}
 }
 const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;visibility()})
 observer.observe(canvas)
 document.addEventListener('visibilitychange',visibility,{signal})
 signal.addEventListener('abort',()=>{
   ro.disconnect();observer.disconnect();cancelAnimationFrame(anim)
 },{once:true})
 draw()
 return {draw,get previewing(){return previewing}}
}
