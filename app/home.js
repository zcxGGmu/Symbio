'use strict'
// The shell reads the shared state only. Scene data, drafts and editors stay in their owners.
const Home=(()=>{
const X={
 pause:'M8 5v14M16 5v14',play:'M7 4l12 8-12 8z',tasks:'M5 5h14v16H5zM9 3h6v4H9zM9 14l2 2 4-5',
 side:'M3 4h18v16H3zM9 4v16M5.6 8h.8m-.8 4h.8',
 close:'M6 6l12 12M6 18 18 6',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 sunrise:'M2 17h20M5 21h14M6.5 17a5.5 5.5 0 1 1 11 0M12 2v4M4.2 6l2.3 2.3M20 6l-2.4 2.3M1.5 12.2l2 .7M22.5 12.2l-2 .7',
 bulb:'M9 17c0-3-4-4.7-4-8.5a7 7 0 1 1 14 0c0 3.8-4 5.5-4 8.5H9zM9.5 20h5M11 22h2M10 10l2 2 2-2M12 12v5',
 readbook:'M12 6Q8 3 2 4.5v14Q8 17 12 20q4-3 10-1.5v-14Q16 3 12 6v14M5 9q2-.5 4 .5M15 9.5q2-1 4-.5',
 trend:'M3 3v18h18M6 15l5-6 4 3.5L21 5M16 5h5v5',
 video:'M4 5h11q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2zM17 10l5-3.5v11L17 14M8 9l4.5 3L8 15z',
 case:'M9 6V4q0-1 1-1h4q1 0 1 1v2M4 6h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V8q0-2 2-2zM2 11q10 4 20 0M12 12v3',
 film:'M3 3.5h18v17H3zM7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4M7 12h10',
 radar:'M21.5 12a9.5 9.5 0 1 1-7.3-9.3M17 12a5 5 0 1 1-5-5M12 12l9-9M12 11a1 1 0 1 1-1 1 1 1 0 0 1 1-1',
 broadcast:'M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1M3 8h18M10 11.2v5.6l5-2.8zM6 5.5h.3M9 5.5h.3',
 inbox:'M6 4h12l4 10v5H2v-5zM2 14h6l1.5 2h5l1.5-2h6',
 sprout:'M12 22v-5Q12 7 22 6q0 10-10 10M12 18Q2 18 2 9q7 0 10 6M12 11q0-5-3-8',
 sliders:'M3 6h10M17 6h4M3 18h4M11 18h10M3 12h4M11 12h10M17 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0M11 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0M11 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 gear:'M9.8 2h4.4l.6 2.6 2 .9 2.2-1.3 2.6 3.5-1.7 2v2.7l2.1 1.7-1.7 4-2.7-.3-1.9 1.3-.4 2.8h-6L9 19l-2.4-1.3-2.7.4-1.8-4 2.1-1.7V9.8L2.4 7.6 5 4l2.2 1.4 2-.9zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
 history:'M3 10a9 9 0 1 1 1.5 7M3 4v6h6M12 7v5l3 2',
 pin:'M9 3h10l-2 6 3 5H4l3-5-2-6h4M12 14v8',
 move:'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
 keyboard:'M2 5h20v14H2zM5 9h.5M9.5 9h.5M14 9h.5M18.5 9h.5M5 12h.5M9.5 12h.5M14 12h.5M18.5 12h.5M8 15h8',
 book:'M12 6C8 3 5 3.5 2 4.5v14c4-1 7-.5 10 1.5 3-2 6-2.5 10-1.5v-14c-3-1-6-1.5-10 1.5v14',
 plus:'M12 5v14M5 12h14',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2M12 21v2M1 12h2M21 12h2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
 moon:'M20.9 14A9 9 0 0 1 10 3a9.1 9.1 0 1 0 10.9 11z',
 right:'M9 5l7 7-7 7',
 down:'M5 9l7 7 7-7',
 up:'M5 16l7-7 7 7',
 ne:'M5 19 19 5M6 5h13v13',
 pen:'M13 6l5 5M4 20l5.4-1L21 7.4a1.5 1.5 0 0 0 0-2.2l-2.2-2.1a1.5 1.5 0 0 0-2.2 0L5 14.6zM14 20h7',
 search:'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0M16 16l5 5',
 note:'M5 3.8q0-1.2 1.2-1.2H14l5 5v12.6q0 1.2-1.2 1.2H6.2Q5 21.4 5 20.2zM14 3v5h4M8.5 12h7M8.5 16h4.7',
 layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 check:'M4.5 12.5l5 5 10-11',
 clock:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M12 6v6l4 2',
 calendar:'M3 5h18v16H3zM3 10h18M7 3v4M17 3v4M8 14h2M14 14h2M8 17h2'
}
const logo='<svg class="sylogo" aria-hidden="true" viewBox="0 0 32 34"><defs><linearGradient id="sy-lf1" x1="0" y1="1" x2=".85" y2="0"><stop stop-color="#22b5af"/><stop offset=".67" stop-color="#59e7a4"/><stop offset="1" stop-color="#b1ed62"/></linearGradient><linearGradient id="sy-lf2" x1=".8" y1="0" x2=".25" y2=".9"><stop stop-color="#6fe5ff"/><stop offset=".7" stop-color="#35c4b3"/><stop offset="1" stop-color="#008f89"/></linearGradient></defs><path d="M2 22C.3 12 4.2 4.4 14 3.6 18 3.2 23 4 27 1 25.6 9 21 14.1 14 15.4 9 16.4 5 17.3 2 22Z" fill="url(#sy-lf1)"/><path d="M29 11.5C31 21.6 26.7 29.1 17 30 13.1 30.5 8 29.4 4 32.5 5.4 24.7 10 19.5 17 18.1 22 17 26 16.3 29 11.5Z" fill="url(#sy-lf2)"/></svg>';
const portrait='<svg aria-hidden="true" viewBox="0 0 40 40"><defs><linearGradient id="hsunavatar" x2=".45" y2="1"><stop stop-color="#267e94"/><stop offset=".48" stop-color="#8ce6d4"/><stop offset="1" stop-color="#f6db95"/></linearGradient></defs><path fill="url(#hsunavatar)" d="M0 0h40v40H0z"/><circle fill="#fff6cb" cx="24" cy="15" r="5.5"/><path fill="#2e828b" d="M0 22l11-8 9 10 14-7 6 3v20H0Z"/><path fill="#135261" d="M0 17l17 11 23-5v17H0Z"/><path fill="#0d3445" d="M0 34q15-1 40-12v18H0Z"/></svg>';
const I=k=>'<svg aria-hidden="true" class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+X[k]+'"/></svg>'
const scenes={
 home:['grid','jade'],review:['sunrise','amber'],inspiration:['bulb','gold'],read:['readbook','jade'],
 invest:['trend','sky'],video:['video','lilac'],career:['case','sea'],film:['film','pink'],radar:['radar','jade'],media:['broadcast','sky']
}
const hue=name=>'var(--'+name+'H)'
function poster(id,idx=0){
 const c='hp'+id+idx,grad=(suffix,a,b,x='0')=>'<linearGradient id="'+c+suffix+'" x2="'+x+'" y2="1"><stop stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient>',url=k=>'url(#'+c+k+')';
 let bits='';
 if(id==='review'){
  bits='<defs>'+grad('a','#275563','#0b202e','.6')+grad('b','#96ffe6','#499fee','1')+'</defs><rect width="80" height="92" fill="'+url('a')+'"/>';
  for(let j=0;j<25;j++)bits+='<ellipse cx="40" cy="46" rx="30" ry="'+(13+5*Math.sin(j/4))+'" stroke="'+url('b')+'" stroke-width=".57" opacity=".61" fill="none" transform="rotate('+(j*6.8)+' 40 46)"/>';
  bits+='<ellipse cx="40" cy="46" rx="42" ry="12" fill="none" stroke="#aceacf" stroke-width=".6" opacity=".55" transform="rotate(-38 40 46)"/><circle cx="67" cy="16" r="2.4" fill="#baffee"/><circle cx="18" cy="73" r="1.7" fill="#68f9d4"/><circle cx="40" cy="46" r="4" fill="#97f9d8"/>';
 }else if(id==='read'){
  bits='<defs>'+grad('a','#ffe1a7','#c99051','.6')+'</defs><rect width="80" height="92" fill="#986940"/><rect x="5" width="74" height="92" fill="'+url('a')+'"/><path d="M9 0v92" stroke="#9e623b" opacity=".52"/><path d="M11 0v92" stroke="#fff4cb" opacity=".7"/><circle cx="43" cy="54" r="20" fill="#e37838"/><path d="M9 86Q31 36 84 55V92H9Z" fill="#36506a"/><path d="M10 82Q48 47 80 64V92H10Z" fill="#143853"/><path d="M10 84Q49 63 80 75V92H10Z" fill="#162943"/><g stroke="#243f51" stroke-width="2.3"><path d="M21 15h37M21 21h24"/></g><path d="M21 27h14" stroke="#50637a" stroke-width="1.2"/>';
 }else if(id==='video'){
  bits='<defs>'+grad('a','#544a9c','#feb79a','0')+grad('b','#906fa7','#191f48','0')+'</defs><rect width="80" height="92" fill="'+url('a')+'"/><circle cx="50" cy="32" r="13" fill="#ffe4bb"/><path d="M0 41l19-13 17 15 29-7 15-6v37H0Z" fill="#8766a0"/><path d="M0 32l19 10 18 6 24-5 19-10v26H0Z" fill="#4b417a"/><path d="M0 53h80v39H0z" fill="'+url('b')+'"/><path d="M0 45l24 16-24 7zM80 40L53 57l27 9zM0 73L13 66l4 6 8-5 37 8 18-7v24H0Z" fill="#24284c"/><path d="M40 54h19m-15 3h7m-12 4h16m-15 5h8" stroke="#ffcfb7" opacity=".65"/><circle cx="40" cy="46" r="13.5" fill="#1b193c99" stroke="#fff9"/><path d="M37 40v12l9-6Z" fill="white"/>';
 }else{
  bits='<rect width="80" height="92" fill="#132330"/><circle cx="58" cy="17" r="57" fill="currentColor" fill-opacity=".16"/><path d="M0 83Q30 25 80 70V92H0Z" fill="currentColor" fill-opacity=".17"/><g transform="translate(20,26) scale(1.7)" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+X[scenes[id][0]]+'"/></g>';
 }
 return '<span class="hposter" style="color:'+hue(scenes[id][1])+'"><svg viewBox="0 0 80 92" aria-hidden="true" preserveAspectRatio="xMidYMid slice">'+bits+'</svg></span>';
}
// Own a single animation loop only while the dashboard is in view. A paused
// frame can be redrawn at the same time and pointer position after resizing.
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const motionKey='symbio.halo.paused.v1'
let paused=false,visible=false,stalled=false,failed=false,frameId=0,last=0,slow=0
let time=2.4,x=0,y=0,aimX=0,aimY=0
try{paused=localStorage.getItem(motionKey)==='yes'}catch{}
function stop(){
 cancelAnimationFrame(frameId)
 frameId=last=0
}
const reducedMotion=()=>reduced.matches||document.documentElement.classList.contains('reduce-motion')
function labelMotion(){
 const button=$('hMotion')
 if(!button)return
 const reduced=reducedMotion()
 button.hidden=!ui()||failed
 button.disabled=reduced
 const still=paused||stalled||reduced
 button.title=reduced?'已启用减少动态效果':still?'恢复光环动效':'暂停光环动效'
 button.setAttribute('aria-label',button.title)
 button.innerHTML=I(still?'play':'pause')
}
function drawLanding(){
 const canvas=$('hlake')
 if(!canvas)return
 if(!ui()){
   canvas.hidden=false
   return paintLake()
 }
 if(failed){canvas.hidden=true;return}
 delete canvas.dataset.paint
 try{
   const before=performance.now()
   drawHalo(canvas,time,x,y)
   slow=performance.now()-before>55?slow+1:0
   if(slow>=4){stalled=true;labelMotion()}
 }catch{
   failed=true
   labelMotion()
   canvas.hidden=true
 }
}
function running(){
 return ui()&&visible&&!failed&&!stalled&&!paused&&!reducedMotion()&&!document.hidden&&!!$('hlake')
}
function animate(now){
 frameId=0
 if(!running())return
 if(!last||now-last>=49){
   time+=last?Math.min(.12,(now-last)/1000)*.46:0
   last=now
   x+=(aimX-x)*.1;y+=(aimY-y)*.1
   drawLanding()
 }
 if(running())frameId=requestAnimationFrame(animate)
}
function refreshMotion(){
 stop()
 if(!$('hlake'))return
 labelMotion()
 drawLanding()
 if(running())frameId=requestAnimationFrame(animate)
}
const inView=new IntersectionObserver(entries=>{
 for(const entry of entries)if(entry.target===$('hlake')){
   visible=entry.isIntersecting
   if(visible)refreshMotion()
   else stop()
 }
})
function watchLanding(){
 stop()
 inView.disconnect()
 visible=false
 aimX=aimY=x=y=0
 const canvas=$('hlake')
 if(!canvas)return
 const splash=canvas.parentElement
 splash.onpointermove=e=>{
   if(!running())return
   const r=splash.getBoundingClientRect()
   aimX=(e.clientX-r.x)/r.width*2-1
   aimY=(e.clientY-r.y)/r.height*2-1
 }
 splash.onpointerleave=()=>{aimX=aimY=0}
 $('hMotion').onclick=()=>{
   paused=!(paused||stalled)
   stalled=false;slow=0
   try{localStorage.setItem(motionKey,paused?'yes':'no')}catch{}
   refreshMotion()
 }
 inView.observe(canvas)
 refreshMotion()
}
function paintLake(){
 const canvas=$('hlake');if(!canvas||!canvas.clientWidth)return;
 const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2.5,Math.max(2,window.devicePixelRatio||1));
 const cache=[w,h,dpr,Appearance.current().dark].join()
 if(canvas.dataset.paint===cache)return
 canvas.dataset.paint=cache
 canvas.width=w*dpr;canvas.height=h*dpr;
 const ctx=canvas.getContext('2d');
 ctx.scale(dpr*h/200,dpr*h/200);
 const W=w*200/h,H=200,day=!Appearance.current().dark,sea=131,sx=W*(W<430?.834:W<570?.792:.735),sy=79,r=22;
 let seed=5373;const rnd=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
 const line=(x,y,xx,yy,col,width=1)=>{ctx.beginPath();ctx.strokeStyle=col;ctx.lineWidth=width;ctx.moveTo(x,y);ctx.lineTo(xx,yy);ctx.stroke()};
 const poly=(ps,col)=>{ctx.beginPath();ctx.moveTo(...ps[0]);for(let i=1;i<ps.length;i++)ctx.lineTo(...ps[i]);ctx.closePath();ctx.fillStyle=col;ctx.fill()};
 const disk=(x,y,size,col)=>{ctx.beginPath();ctx.arc(x,y,size,0,Math.PI*2);ctx.fillStyle=col;ctx.fill()};
 const grad=(x,y,u,v,arr)=>{const g=ctx.createLinearGradient(x,y,u,v);arr.forEach(([p,c])=>g.addColorStop(p,c));return g};
 const glow=(x,y,sz,col)=>{let g=ctx.createRadialGradient(x,y,0,x,y,sz);g.addColorStop(0,col);g.addColorStop(1,'transparent');disk(x,y,sz,g)};
 const fill=(x,y,a,b,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,a,b)};
 const sky=day?['#5dacc1','#9cdbd9','#ffeecc','#ffcf91']:['#0d2744','#235377','#6995ac','#ffc997'];
 fill(0,0,W,sea+1,grad(0,0,0,sea,[[0,sky[0]],[.41,sky[1]],[.72,sky[2]],[1,sky[3]]]));
 ctx.save();ctx.translate(sx,sy+24);ctx.scale(1.95,1);
 let bloom=ctx.createRadialGradient(0,0,6,0,0,146);
 [[0,'#ffde96'],[.27,'#ffbb8acc'],[.52,'#e7888070'],[1,'#ef8c7400']].forEach(v=>bloom.addColorStop(...v));fill(-150,-150,300,300,bloom);ctx.restore();
 if(!day){
  for(let j=0;j<205;j++){
   const x=rnd()*W,y=rnd()*91;ctx.globalAlpha=(1-y/100)*(.25+rnd()*.75);disk(x,y,rnd()**4*.78+.15,'#fffaf1');
   if(j%35===0){line(x-2.5,y,x+2.5,y,'#fff9e3',.5);line(x,y-2.5,x,y+2.5,'#fff9e3',.5)}
  }ctx.globalAlpha=1;
 }
 glow(sx,sy,71,'#fff1aa90');disk(sx,sy,r,'#ffeebc');disk(sx,sy-1,r-.8,'#fff5cf');
 for(let j=0;j<56;j++){
  const x=sx+(rnd()-.5)*W*.79,y=rnd()*70+36,l=9+rnd()*130;
  ctx.globalAlpha=.04+.16*rnd();
  poly([[x-l,y+2],[x-l*.5,y],[x-l*.2,y+.2],[x,y-1-rnd()*1.3],[x+.45*l,y+.25],[x+l,y+.6],[x+l*.22,y+1.3]],'#ffdbb0');
 }ctx.globalAlpha=1;
 function ridge(pts,rough,col,shade){
  const arr=[],dx=1.08;let j=1,noise=0;
  for(let x=0;x<=W+dx;x+=dx){
   const t=(x-sx)/W;
   while(j<pts.length-1&&t>pts[j][0])j++;
   const [u,v]=pts[j-1],[u1,v1]=pts[j],z=(t-u)/(u1-u);
   noise=noise*.78+(rnd()-.49)*rough;
   const y=v*(1-z)+v1*z+noise+rough*(.75*Math.sin(x*.093)+.44*Math.sin(x*.35));
   arr.push([x,y]);
  }
  poly([...arr,[W,sea+5],[0,sea+5]],grad(0,56,0,sea,[[0,col],[1,shade]]));return arr;
 }
 ridge([[-1,95],[-.38,78],[-.26,92],[-.19,73],[-.13,100],[-.073,86],[0,110],[.076,82],[.12,96],[.17,71],[.35,90]],2.6,day?'#82adbd':'#757ea2',day?'#e4d4b7':'#d3a6a0');
 function peak(x,y,height,wid,c1,c2,top){
  const px=x*W,length=wid*W;
  const p=[[px-length,y+height],[px-length*.57,y+height*.66],[px-length*.38,y+height*.58],[px-length*.27,y+height*.34],[px-length*.14,y+height*.29],[px,y],[px+length*.11,y+height*.27],[px+length*.19,y+height*.23],[px+length*.33,y+height*.52],[px+length*.47,y+height*.6],[px+length*.56,y+height*.73],[px+length,y+height]];
  poly(p,c1);poly([p[5],[px+length*.022,y+height*.23],[px-length*.07,y+height*.4],[px+length*.04,y+height*.56],[px-length*.07,y+height*.92],p[0],...p.slice(1,5)],c2);
  poly([p[5],p[6],p[7],p[8],[px+length*.2,y+height*.39],[px+length*.13,y+height*.37],[px+length*.07,y+height*.27],[px+length*.12,y+height*.58],[px+length*.03,y+height*.33]],top);
  poly([p[5],[px-length*.052,y+height*.25],[px-length*.14,y+height*.37],[px-length*.077,y+height*.23]],top);
  for(let j=0;j<16;j++){
   const xx=px+(rnd()-.5)*length*.75,yy=y+height*(.41+Math.abs(xx-px)/length*.8);
   ctx.globalAlpha=rnd()*.24;poly([[xx,yy],[xx+length*.15,yy+height*.3],[xx+length*.035,yy+height*.18]],top);
  }ctx.globalAlpha=1;
 }
 const delta=sx/W;
 peak(delta-.113,69,65,.117,day?'#89aebb':'#6f819d',day?'#6497ab':'#455b7c','#edc6b2');
 peak(delta-.222,38,94,.154,day?'#749eb0':'#526d8a',day?'#508ba2':'#314862',day?'#ffeccc':'#fdd3b2');
 peak(delta+.124,60,76,.145,day?'#87a7ac':'#6b7592',day?'#547f99':'#485e7c','#f9d8c1');
 const p2=ridge([[-1,83],[-.37,53],[-.28,72],[-.22,92],[-.18,79],[-.122,106],[-.091,98],[-.024,119],[.014,114],[.08,98],[.15,91],[.21,61],[.32,106]],1.55,day?'#356f88':'#223e5b',day?'#82b5b9':'#7291a4');
 const mist=grad(0,100,0,136,[[0,'#fff1cd00'],[.82,'#ffe9bb49'],[1,'#ffe7bd10']]);fill(0,100,W,35,mist);
 function tree(x,y,s,color){
  ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x,y-s);
  for(let k=1;k<=8;k++){const f=k/8;ctx.lineTo(x-s*(.045+.153*f)*(.8+.32*rnd()),y-s+f*s*.88);ctx.lineTo(x-s*(.08*f),y-s+f*s*.86)}
  ctx.lineTo(x-.035*s,y);ctx.lineTo(x+.035*s,y);
  for(let k=8;k>0;k--){const f=k/8;ctx.lineTo(x+s*(.04+.153*f)*(.8+.37*rnd()),y-s+f*s*.88);ctx.lineTo(x+s*.07*f,y-s+(f-.09)*s*.86)}
  ctx.fill();
 }
 const coast=ridge([[-1,57],[-.45,77],[-.34,55],[-.29,91],[-.21,107],[-.18,115],[-.09,125],[-.045,132],[.041,133],[.086,122],[.127,114],[.18,98],[.24,72],[.31,77]],1.1,day?'#215e72':'#112d47',day?'#4d9297':'#315b73');
 for(const [x,y] of coast){if(y<129&&rnd()>.22)tree(x,y+2,2+Math.pow(rnd(),2)*Math.max(4,(131-y)*.23),day?'#427d89':'#284e65')}
 fill(0,sea,W,70,grad(0,sea,0,202,[[0,day?'#84bdc0':'#79a1b5'],[.54,day?'#5493a9':'#305476'],[1,day?'#245f78':'#0e233d']]));
 ctx.save();ctx.translate(sx,sea);ctx.scale(2.2,1);
 let g=ctx.createRadialGradient(0,0,0,0,0,106);g.addColorStop(0,'#ffdf97');g.addColorStop(.24,'#fcbb83b8');g.addColorStop(1,'#f3828400');fill(-110,0,220,75,g);ctx.restore();
 for(let j=0;j<1900;j++){
  const x=rnd()*W,y=sea+rnd()*69,s=(y-sea)/68;
  ctx.globalAlpha=rnd()*(.13+.23*s);line(x,y,x+4+rnd()*(8+26*s),y,j%3?'#152e4b':'#bfd6d7',.2+s*.6);
 }
 for(let j=0;j<230;j++){
  const u=rnd(),x=sx+(rnd()-.5)*(.5+rnd())*(18+u*125),y=sea+u*69;
  ctx.globalAlpha=(.3+.7*rnd())*(1-u*.77);line(x,y,x+2+rnd()*(6+12*u),y,'#ffecab',.25+rnd()*.85)
 }
 ctx.globalAlpha=1;
 function bank(right,lo,hi,k,clr,trees){
  let ps=[];
  for(let x=lo*W;x<=hi*W;x+=.9){
   let f=(x-lo*W)/((hi-lo)*W);if(!right)f=1-f;
   const y=k-f*(trees*.93)+Math.sin(f*10)*f*5+Math.sin(x*.18)*.8;
   ps.push([x,y]);
   if(rnd()>.2){const scale=(.08+rnd()**2*.7)*f*trees;tree(x,y+2,3+scale,clr)}
  }
  poly([...ps,[hi*W+2,k+1],[lo*W-1,k+1]],clr);
  for(let j=0;j<175;j++){
   const p=rnd(),xx=(lo+(hi-lo)*p)*W;
   ctx.globalAlpha=.06+rnd()*.28;const y=k+1+rnd()*10;line(xx-3,y,xx+9+rnd()*7,y,clr,.7);
  }ctx.globalAlpha=1;
 }
 const ink=day?'#224f61':'#0d263d',dark=day?'#103e51':'#081c2e';
 bank(false,0,delta-.107,145,ink,48);
 bank(true,delta+.057,1.015,149,ink,40);
 bank(false,0,delta-.207,171,dark,63);
 bank(true,delta+.135,1.015,177,dark,55);
 for(let k=0;k<34;k++){
  const x=W*(.926+rnd()*.105),y=173+(x/W-.90)*270;
  tree(x,y,13+rnd()**2*73,day?'#123744':'#061625');
 }
 for(let j=0;j<21;j++){
  const x=W*(delta+.079+rnd()*.10),y=147-rnd()*4;glow(x,y,2+rnd()*4,'#ffb65da6');disk(x,y,.45+rnd()*.55,'#ffdd92');
  line(x,150,x+.4,151+rnd()*4,'#f6b97691',.7);
 }
 const bx=sx-W*.054,byy=161;
 ctx.save();ctx.translate(bx,byy);ctx.scale(W<490?.74:.94,W<490?.74:.94);
 poly([[-11,0],[12,-.5],[8,2.5],[-7,2.5]],dark);
 line(0,-.6,0,-26,dark,.83);poly([[-1,-24],[-1,-2],[-10,-3]],'#ffefce');poly([[1,-22],[1,-2],[9,-3]],'#eab18c');
 for(let i=0;i<9;i++)line(-rnd()*9,4+i*1.2,rnd()*8,4+i*1.2,i%2?'#f3c79891':'#172c4373',.65);
 ctx.restore();
 for(let [x,y,v] of [[-.11,37,5],[-.091,46,3],[-.067,30,4.5],[.046,53,2.8],[.062,47,2]]){
  const bx=sx+x*W;
  ctx.beginPath();ctx.moveTo(bx-v,y-1);ctx.quadraticCurveTo(bx-v*.3,y-1,bx,y+v*.4);ctx.quadraticCurveTo(bx+v*.4,y-1,bx+v*1.2,y-2);ctx.strokeStyle='#152f43';ctx.lineWidth=.9;ctx.stroke()
 }
 const cover=day?'#123d48':'#0c2232';
 fill(0,0,W,H,grad(0,0,W,0,[[0,cover+'ff'],[.19,cover+'ee'],[W<540?.48:.34,cover+'ce'],[W<540?.72:.52,cover+'2a'],[.65+(W<540?.16:0),cover+'00'],[1,'#04132b14']]));
 for(let k=0;k<W*11;k++){fill(rnd()*W,rnd()*H,rnd()+.28,.65,k%2?'#fdffff0b':'#060c130c')}
}

const space='<span class="hsp"></span>'
const tint=id=>'style="--hue:'+hue(scenes[id][1])+'"'
const label=id=>'<span class="hlabel" '+tint(id)+'>'+I(scenes[id][0])+html(sc(id))+'</span>'
const cut=(text,cl)=>'<span class="htext '+cl+'">'+html(text)+'</span>'
const btn=(action,body,cl='',key='',tip='',attrs='')=>
 `<button type="button" class="${cl}" data-${action} data-key="${html(key)}" ${tip?'title="'+html(tip)+'" aria-label="'+html(tip)+'"':''} ${attrs}>${body}</button>`
const act=(name,...args)=>btn('act="'+name+'"',...args)
const local=(name,...args)=>btn('home="'+name+'"',...args)
const mini=(name,ic,tip,key='',disabled=false)=>local(name,I(ic),'hi',key,tip,disabled?'disabled':'')
const blank=(text,ic='check')=>'<div class="hempty">'+I(ic)+html(text)+'</div>'
const heading=(name,tools='')=>'<div class="hhead"><h2>'+name+'</h2>'+space+tools+'</div>'
const jump=(id,content,cl,tip,attrs)=>act(id==='home'?'home':'workspace',content,cl,id,tip,attrs)
const stamp=(ic,tone)=>'<span class="hstamp" style="--hue:'+hue(tone)+'">'+I(ic)+'</span>'
const row=(ic,tone,name,sub='',trail='')=>stamp(ic,tone)+'<span class="hsp">'+cut(name,'htit')+
 (sub?cut(sub,'hmuted'):'')+'</span>'+trail+I('right')
const tools={
 due:['到期复查','clock','amber'],rules:['长期记忆','layers','jade'],mail:['跨场景协作','inbox','sky'],
 grow:['成长记录','sprout','lilac'],help:['指南与备份','book','sea']
}
const sceneKeys=()=>Object.keys(S.scenes)
const inbox=()=>S.letters.filter(h=>['待接收','已接收'].includes(h.effective))
let resizeId,observer,taskFilter=0
function theme(){
 const dark=Appearance.current().dark
 $('htheme').title=dark?'切换浅色':'切换深色'
 $('htheme').setAttribute('aria-label',$('htheme').title)
 $('htheme').innerHTML=I(dark?'sun':'moon')
 repaint()
}
// The same buttons travel between the classic header, the rail and a modal drawer.
// No workspace host is moved. A forced reduction never changes the saved choice.
const ui=()=>document.documentElement.dataset.ui==='lanhuan'
const railKey='symbio.sidebar.v1'
let preference='auto',composing=false,held=false,railPending=false
try{
 const saved=localStorage.getItem(railKey)
 if(['full','mini'].includes(saved))preference=saved
}catch{}
function railSize(width,full){
 if(width<900)return 'drawer'
 // Preserve the classic host breakpoints, including the maker's 16px page insets.
 // Quotes and the user-sized knowledge split have independent, nested breakpoints.
 if(scene==='invest'||(scene==='review'&&document.body.classList.contains('kn-mode')))return 'drawer'
 const limits={
   read:[900,941,981,1071,1140],media:[975,1192,1248],video:[975,1192,1248],
   review:[981,1150,1230]
 }
 const floor=Math.max(900,...(limits[scene]||[]).filter(n=>n<=width))
 const room=width-floor
 if(width>=1190&&room>=full)return 'full'
 return room>=58?'mini':'drawer'
}
function dismissRail(){
 const dialog=$('railDrawer')
 if(!dialog.open)return
 dialog.close()
 dialog.before($('hscenes'))
 $('railSwitch').setAttribute('aria-expanded','false')
 $('railSwitch').focus({preventScroll:true})
}
function prepare(){
 if(!ui())return
 const body=document.body,button=$('railSwitch')
 const width=document.documentElement.clientWidth
 const full=Math.max(174+Math.max(0,Appearance.current().size-14)*9,Math.min(202,Math.round(width*.131)))
 const allowed=railSize(width,full)
 button.dataset.capacity=allowed
 const mode=allowed==='full'&&preference==='mini'?'mini':allowed
 if(mode!==body.dataset.rail){
   dismissRail()
   if(mode==='drawer'&&$('hscenes').contains(document.activeElement))button.focus({preventScroll:true})
   body.dataset.rail=mode
 }
 body.style.setProperty('--rail-full',full+'px')
 button.title=mode==='full'?'收起侧栏':'展开侧栏'
 button.setAttribute('aria-label',button.title)
 button.setAttribute('aria-expanded',String(mode==='full'||$('railDrawer').open))
}
function setRail(value){
 preference=value
 try{localStorage.setItem(railKey,value)}catch{$('apWarning').textContent='侧栏偏好仅在当前窗口生效。'}
 for(const b of $('railPreference').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.sidebar===value)
 prepare()
}
function switchRail(){
 const mode=document.body.dataset.rail,dialog=$('railDrawer')
 if(mode==='full')return setRail('mini')
 if(mode==='mini'&&$('railSwitch').dataset.capacity==='full')return setRail('full')
 dialog.append($('hscenes'))
 dialog.showModal()
 $('railSwitch').setAttribute('aria-expanded','true')
 ;($('hscenes').querySelector('[aria-current]')||$('sceneRail').firstElementChild).focus()
}
function shell(){
 dismissRail()
 const active=ui(),bar=$('hmainbar'),rail=$('hscenes'),gear=$('openSettings')
 const brand=$('topNavigation').querySelector('.hbrand')
 for(const id of ['railSwitch','stageTitle','sceneGroup','personalLinks','sideBottom','railPreference'])$(id).hidden=!active
 if(active){
   rail.prepend(brand)
   $('sceneGroup').append($('hmanage'))
   $('sideBottom').append(gear)
   for(const b of $('railPreference').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.sidebar===preference)
   prepare()
 }else{
   delete document.body.dataset.rail
   gear.title='设置 (⌘,)'
   bar.prepend(brand)
   $('sceneRail').after($('hmanage'))
   $('hinbox').after(gear)
 }
 navigation()
}
function mountRail(){
 const dialog=$('railDrawer')
 $('railSwitch').innerHTML=I('side')
 $('railSwitch').onclick=switchRail
 $('railPreference').onclick=e=>{
   const choice=e.target.closest('button')?.dataset.sidebar
   if(choice)setRail(choice)
 }
 $('personalLinks').innerHTML='<span>个人空间</span>'+['rules','mail','grow','help'].map(id=>{
   const name=id==='mail'?'协作箱':tools[id][0]
   return act(id==='help'?'help':'global',I(tools[id][1])+'<span>'+name+'</span>','sideItem',id,name)
 }).join('')
 dialog.oncancel=e=>{e.preventDefault();dismissRail()}
 dialog.onclick=e=>{if(e.target===dialog)dismissRail()}
 $('hscenes').addEventListener('click',e=>{if(e.target.closest('button'))dismissRail()},true)
 dialog.onkeydown=e=>{
   if(e.isComposing||e.keyCode===229)return
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismissRail()}
 }
 function resize(){
   if(composing||held){railPending=true;return}
   railPending=false
   prepare()
 }
 function resume(){if(railPending)resize()}
 window.addEventListener('pointerdown',()=>{held=true},true)
 for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,()=>{held=false;resume()})
 window.addEventListener('compositionstart',()=>{composing=true})
 window.addEventListener('compositionend',()=>{composing=false;resume()})
 window.addEventListener('resize',resize)
 // A wrapping toolbar can add or remove a scrollbar, resizing all three bars.
 // Read their final heights together and update the grid outside observer delivery.
 let measureFrame=0
 const bars=new ResizeObserver(()=>{
   if(measureFrame)return
   measureFrame=requestAnimationFrame(()=>{
     measureFrame=0
     const top=$('topNavigation').offsetHeight,banner=$('banner').offsetHeight,board=$('boardbar').offsetHeight
     const style=document.body.style
     if(top&&ui())style.setProperty('--rail-top',top+'px')
     style.setProperty('--height-banner',banner+'px')
     style.setProperty('--height-boardbar',board+'px')
   })
 })
 bars.observe($('topNavigation'))
 bars.observe($('banner'))
 bars.observe($('boardbar'))
 let knowledge=false
 new MutationObserver(()=>{
   const next=document.body.classList.contains('kn-mode')
   if(knowledge!==next){knowledge=next;resize()}
   if(document.body.classList.contains('kn-focus'))dismissRail()
 }).observe(document.body,{attributes:true,attributeFilter:['class']})
 window.addEventListener('symbio-interface',shell)
 window.addEventListener('symbio-appearance',resize)
 shell()
}
function navigation(){
 const active=view==='help'?'':scene||(view==='home'?'home':'')
 const hints=Settings.get('hints')
 const nav=['home',...sceneKeys()]
 $('sceneRail').innerHTML=nav.map((id,i)=>{
   const name=id==='home'?'工作台':sc(id)
   const text=id==='media'?'<span class="hshort">自媒体</span><span class="hlong">'+html(name)+'</span>':'<span>'+html(name)+'</span>'
   const attrs=tint(id)+' aria-keyshortcuts="Meta+'+i+'" aria-label="'+html(name)+'"'+
     (hints||ui()?' title="'+html(name)+(hints?'  ⌘'+i:'')+'"':'')+(active===id?' aria-current="page"':'')
   return jump(id,I(scenes[id][0])+text+(ui()&&hints?'<kbd aria-hidden="true">⌘'+i+'</kbd>':''),'htab','',attrs)
 }).join('')
 $('hinbox').classList.toggle('hbubble',inbox().length>0)
 $('hinbox').title='协作箱'+(inbox().length?' · '+inbox().length+' 项待处理':'')
 if(ui()){
   $('openSettings').querySelector('kbd').hidden=!hints
   $('openSettings').title=hints?'设置 (⌘,)':'设置'
   $('stageTitle').textContent=active?(active==='home'?'工作台':sc(active)):(view==='mail'?'协作箱':tools[view]?.[0]||'工作台')
   for(const b of $('personalLinks').querySelectorAll('button')){
     if(!active&&b.dataset.key===view)b.setAttribute('aria-current','page')
     else b.removeAttribute('aria-current')
     if(b.dataset.key==='mail')b.classList.toggle('hbubble',inbox().length>0)
   }
 }
 if($('horder'))orderRows()
}
function follow(where){
 const dashboard=!scene&&where==='home'
 document.body.classList.toggle('on-home',dashboard)
 if($('hmodal').open)$('hmodal').close()
 observer.disconnect()
 Observation.mount(dashboard?$('hobserve'):null,practice,show)
 HomeAttention.mount(dashboard?$('hAttention'):null,practice)
 if($('ftOpen'))$('ftOpen').hidden=!dashboard
 if($('fxOpen'))$('fxOpen').hidden=!dashboard
 HelixDesk.watchDashboard(dashboard?$('hcontent'):null,refreshSummary)
 watchLanding()
 if(dashboard&&$('hlake')){
   observer.observe($('hlake'))
 }
 if(scene&&(where==='home'||where==='edit'))remember(scene,where==='edit'?current?.id:'')
 navigation()
}
// Keep identifiers only, never article, ledger or project titles. Validate stale storage
// before using an entry and never resolve one library's history against the other.
const recentKey=()=>'symbio.recent.v1.'+(practice?'practice':'personal')
const sessionHistory=new Map()
function recent(){
 const key=recentKey()
 if(!sessionHistory.has(key)){
   let saved
   try{saved=JSON.parse(localStorage.getItem(key))}catch{}
   const entries=new Map()
   if(Array.isArray(saved))for(const item of saved){
     if(typeof item?.scene!=='string'||!Object.hasOwn(S.scenes,item.scene))continue
     entries.set(item.scene,typeof item.task==='string'?item.task:'')
   }
   sessionHistory.set(key,entries)
 }
 return [...sessionHistory.get(key).keys()].filter(id=>Object.hasOwn(S.scenes,id))
}
function remember(id,task=''){
 const ids=recent().filter(key=>key!==id)
 const previous=sessionHistory.get(recentKey())
 const entries=new Map([[id,task],...ids.map(key=>[key,previous.get(key)])])
 sessionHistory.set(recentKey(),entries)
 const saved=Array.from(entries,([scene,task])=>({scene,task}))
 try{localStorage.setItem(recentKey(),JSON.stringify(saved))}catch{}
}
function recentTask(id){
 const task=getTask(sessionHistory.get(recentKey())?.get(id))
 return task?.scene===id?task:null
}
const destinations={
 review:'复盘笔记与知识收集',read:'我的书架',video:'视频工程与交付',invest:'投资研究工作台',
 inspiration:'整理灵感与线索',career:'岗位研究与求职',film:'整理我的片单',radar:'发现副业机会',media:'选题与多平台创作'
}
function historyItem(id,i){
 const task=recentTask(id)
 const n=S.tasks.filter(t=>t.scene===id&&progress(t)).length
 const desc=task?task.step+' · '+(task.blocked||task.state):
   n?n+' 项在办 · '+S.memories.filter(m=>m.scene===id&&m.active).length+' 条生效记忆':sceneArt[id][4]
 const body=poster(id,i)+(window.Orbit?.art(id,X[scenes[id][0]])||'')+'<span class="hdesc">'+label(id)+'<strong class="htext">'+html(task?.title||destinations[id])+'</strong>'+
   cut(desc,'hmuted')+'</span><span class="hgo">'+I('ne')+'</span>'
 return task?act('open',body,'hentry',task.id,'继续任务 · '+task.title,tint(id)):
   jump(id,body,'hentry','进入'+sc(id),tint(id))
}
function resumeCards(){
 const cards=[...new Set([...recent(),'review','read','video',...sceneKeys()])].filter(id=>Object.hasOwn(S.scenes,id)).slice(0,3)
 return cards.map(historyItem).join('')
}
function refreshSummary(){
 const focused=document.activeElement,group=focused?.closest('#htaskpanel,#hresume,#hoverview')
 const replace=(node,body)=>{
   const top=node.scrollTop
   node.innerHTML=body;node.scrollTop=top
 }
 replace($('htaskpanel'),taskPanel())
 replace($('hresume'),resumeCards())
 replace($('hoverview').lastElementChild,overview())
 if(group){
   const same=[...group.querySelectorAll('button')].find(b=>b.dataset.act===focused.dataset.act&&
     b.dataset.home===focused.dataset.home&&b.dataset.key===focused.dataset.key&&b.className===focused.className)
   same?.focus({preventScroll:true})
 }
 const label=document.querySelector('#hcontent .ff-due')
 if(label)label.outerHTML=HelixDesk.attentionLabel()
 $('hinbox').classList.toggle('hbubble',inbox().length>0)
 $('hinbox').title='协作箱'+(inbox().length?' · '+inbox().length+' 项待处理':'')
 $('personalLinks')?.querySelector('[data-key=mail]')?.classList.toggle('hbubble',inbox().length>0)
 if($('vaCount'))$('vaCount').textContent=String(S.tasks.filter(t=>ready(t)&&t.scene==='video').length)
 const {day,week,greet}=calendar()
 const date=document.querySelector('#vaWelcome .va-date'),time=document.querySelector('#hcontent .hdate time')
 if(date){
   date.textContent=day+' · '+week
   document.querySelector('#vaWelcome h1').firstChild.textContent=greet
 }else if(time){
   time.dateTime=S.today;time.textContent=day;time.parentNode.lastChild.textContent=week
   document.querySelector('#hcontent .hsplash h1').textContent=greet+'，欢迎回来'
 }
}
function calendar(){
 const date=new Date(S.today+'T12:00:00'),hour=new Date().getHours()
 const day=date.toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'})
 const week=date.toLocaleDateString('zh-CN',{weekday:'long'})
 const greet=hour<5?'夜深了':hour<11?'早上好':hour<14?'中午好':hour<18?'下午好':'晚上好'
 return {day,week,greet}
}
function dashboard(){
 taskFilter=0
 const {day,week,greet}=calendar()
 const ids=recent()
 const full=S.hubAccess==='full',readable=full||S.hubAccess==='readonly'
 const more=(full?local('plan',I('calendar')+'每日规划','hlink'):'')+
   (readable?local('projects',I('tasks')+(full?'目标与项目':'项目只读查看'),'hlink')+local('hub',I('layers')+'项目进度','hlink'):'')+
   local('history',I('history')+'最近访问'+I('right'),'hlink')
 return `<div id="hcontent" class="happ">
 ${window.VoiceA?.markup({day,week,greet,icon:I})??`<section class="hsplash"><canvas aria-hidden="true" id="hlake"></canvas><button id="hMotion" hidden></button>
  <div><div class="hflex hdate">${I('calendar')}<time datetime="${S.today}">${day}</time><span>·</span>${week}</div>
   <h1>${greet}，欢迎回来</h1>
   <div class="hbuttons">${act('new',I('plus')+'新建任务','hbtn hmain')}${act('addmem',I('pen')+'记录记忆','hbtn')}
   ${local('brief',I('calendar')+'每日简报','hbtn fb-entry')}
   <button type="button" class="hbtn" id="hobserve" aria-haspopup="dialog"><span aria-hidden="true" class="horbit"></span>共生观察<span aria-live="polite"></span></button></div>
  </div>
 </section>`}
 ${full?`<button type="button" id="hAttention" data-home="changes" aria-haspopup="dialog">
   ${I('inbox')}<strong>待处理中心</strong>${HelixDesk.attentionLabel()}<span class="haCount" hidden></span>
   <span class="haSummary">核对本机项目变化</span><span class="haNext"></span>${I('right')}
 </button>`:local('changes',I('inbox')+'<strong>待处理中心</strong>'+
    (HelixDesk.attentionLabel()||'本机任务需单独打开')+space+I('right'),'ff-attention','','','id="ffAttention" aria-haspopup="dialog"')}
 <section class="hsection">${heading(I('clock')+(ids.length?'继续工作':'快速开始'),more)}
  <div id="hresume" class="hresume${Settings.get('layout')==='list'?' hlist':''}">${resumeCards()}</div>
 </section>
 <div class="hlower"><section id="htaskpanel" class="hbox">${taskPanel()}</section>
  <section id="hoverview" class="hbox">${heading(I('layers')+'工作概览',local('personal','个人空间'+I('right'),'hlink'))}<div>${overview()}</div></section>
 </div>
 <div class="hfoot">${act('zone','<span class="hdot"></span>'+(practice?'隔离练习区':'正式库 · 本地保存'))}
  <span class="hwides">·</span>${act('help',I('book')+'指南与备份','hguide')}${space}
  ${local('shortcuts',I('keyboard')+'⌘ 0–9 切换场景')}${local('order',I('sliders')+'管理场景')}
 </div></div>`
}
function toolLink(key,sub='',note='',highlight=false){
 const [name,ic,tone]=tools[key]
 const trail=note?'<span class="hmuted"'+(highlight?' style="color:'+hue(tone)+'"':'')+'>'+html(note)+'</span>':''
 const action=key==='help'?'help':key==='due'?'allDue':'global'
 return act(action,row(ic,tone,name,sub,trail),'hline',key)
}
function overview(){
 const due=S.tasks.filter(t=>progress(t)&&t.due&&t.due<=S.today).length
 const active=S.memories.filter(m=>m.active).length,review=S.memories.filter(waiting).length
 const pending=inbox().filter(h=>h.effective==='待接收').length,receipt=inbox().length-pending
 const score=S.patterns.length+S.memories.filter(m=>m.effective==='自动暂停').length
 return toolLink('due','',due+' 项待复查',due)+
   toolLink('rules','',active+' 条生效'+(review?' · '+review+' 待审阅':''),review)+
   toolLink('mail','',pending+' 项待接收'+(receipt?' · '+receipt+' 待回执':''),inbox().length)+
   toolLink('grow','',S.tasks.filter(ready).length+' 项已验收'+(score?' · '+score+' 待复盘':''),score)
}
function taskRow(t){
 const done=ready(t)
 const status=t.blocked||t.state
 const hint=progress(t)&&t.due?(t.due<S.today?'逾期 · ':t.due===S.today?'今日复查 · ':'')+t.due.slice(5):status
 // A task must pass the existing proof/checklist flow before it is accepted.
 const check=act('open','<span>'+(done?I('check'):'')+'</span>','hcheck',t.id,
   (done?'查看验收记录':progress(t)?'核对与验收':'查看任务')+' · '+t.title,'aria-pressed="'+done+'"')
 return '<div class="htask'+(done?' hdone':'')+'">'+check+
   act('open',cut(t.title,'htitle hsp')+cut(hint,'htime'),'hopen',t.id,t.title+' · '+status)+
   jump(t.scene,html(sc(t.scene)),'htag','进入'+sc(t.scene),tint(t.scene))+'</div>'
}
function taskPanel(){
 const brief=document.documentElement.hasAttribute('data-helix')&&(practice||!window.VoiceA?.sourceId())
 if(taskFilter===3&&!brief)taskFilter=0
 const ts=S.tasks.filter(t=>t.at?.slice(0,10)===S.today||(progress(t)&&t.due&&t.due<=S.today))
 const shown=taskFilter===3?FireflyBrief.priorities(S):ts.filter(t=>!taskFilter||(taskFilter===1?progress(t):ready(t)))
 if(taskFilter!==3)shown.sort((a,b)=>Number(progress(b))-Number(progress(a))||(a.due||'9999').localeCompare(b.due||'9999'))
 const tabs=['全部','待办','已完成',...(brief?['重点']:[])].map((v,i)=>local('filter',v,'',i,'','aria-pressed="'+(taskFilter===i)+'"')).join('')
 return `<div class="hhead"><h2 title="今日有更新的任务，以及到期或逾期的在办任务">${I('tasks')}今日任务</h2>
 <span class="hnum">${ts.filter(ready).length} / ${ts.length}</span>${space}
 <div class="hsegment">${tabs}</div>${mini('tasks','search','搜索全部任务')}${act('new',I('plus'),'hi','','新建任务')}</div>
 <div>${shown.length?shown.slice(0,4).map(taskRow).join(''):blank(['今天还没有任务','今天没有待办任务','今天还没有已验收的任务','暂无优先事项'][taskFilter],'calendar')}</div>
 ${taskFilter===3?local('brief','查看依据与调整'+I('right'),'hlink','focus'):
   S.tasks.length>shown.slice(0,4).length?local('tasks','查看全部 '+S.tasks.length+' 项任务'+I('right'),'hlink'):''}`
}

function show(title,ic,body){
 const dialog=$('hmodal')
 dialog.innerHTML=`<section class="hdialog"><div class="hdtop hflex">${I(ic)}<h2 id="hcaption">${title}</h2>${space}
  ${mini('close','close','关闭')}</div><div class="hbody">${body}</div></section>`
 if(!dialog.open)dialog.showModal()
}
function openTeam(goal='',keyword='',entry=''){
 if(!S||view!=='home'||scene||!document.documentElement.hasAttribute('data-helix')||document.querySelector('dialog[open]'))return
 if($('vaDesk')&&$('vaDesk').dataset.phase!=='idle'){toast('请先结束对话，再打开协作台。');return}
 show('流萤协作台','layers','<div id="ftDesk"></div>')
 FireflyTeam.mount($('ftDesk'),goal,keyword,entry)
}
function openBrief(tab){
 if(!S||view!=='home'||scene||!document.documentElement.hasAttribute('data-helix')||document.querySelector('dialog[open]'))return
 show('每日简报','calendar','<div id="fbBrief"></div>')
 FireflyBrief.mount($('fbBrief'),tab)
}
function openProjects(tab='projects',preset){
 if(!S||view!=='home'||scene||document.querySelector('dialog[open]'))return
 if(tab==='changes'&&S.hubAccess!=='full'&&document.documentElement.hasAttribute('data-helix')){
   const linked=!practice&&window.VoiceA?.sourceId()
   show('待处理中心','inbox',linked?'<button class="hbtn" id="ffLocal">打开语音版本机库</button>':HelixDesk.queuePanel())
   if(linked)$('ffLocal').onclick=()=>{
     $('ffLocal').outerHTML=HelixDesk.queuePanel();HelixDesk.mountQueue($('hmodal'))
   }
   else HelixDesk.mountQueue($('hmodal'))
   return
 }
 if(S.hubAccess==='readonly'&&tab==='projects'){
   show('项目只读查看','tasks','<div id="commitments"></div>')
   Commitments.inspect($('commitments'),$('hmodal'))
   return
 }
 if(S.hubAccess!=='full')return
 show(tab==='changes'?'待处理中心':tab==='plan'?'每日规划':'目标与项目',
   tab==='changes'?'inbox':tab==='plan'?'calendar':'tasks','<div id="commitments"></div>')
 Commitments.mount($('commitments'),$('hmodal'),tab,preset)
}
function openHub(){
 if(!S||view!=='home'||scene||document.querySelector('dialog[open]'))return
 if(!['full','readonly'].includes(S.hubAccess))return
 show('项目进度','layers','<div id="hub"></div>')
 Hub.mount($('hub'),$('hmodal'))
}
function visit(id,resume){
 const [ic,tone]=scenes[id]
 const task=resume&&recentTask(id)
 if(task)return act('open',row(ic,tone,sc(id),task.title),'hline',task.id)
 return jump(id,row(ic,tone,id==='home'?'工作台':sc(id),id==='home'?'首页':destinations[id]),'hline')
}
function personal(){
 show('个人空间','layers',
   toolLink('rules','审阅经验与长期偏好')+toolLink('mail','处理跨场景的移交与回执')+
   toolLink('grow','查看验收与复盘记录')+toolLink('due','检查今天及之前到期的任务')+
   toolLink('help','使用指南与本地备份')+
   act('runtime',row('sliders','sea',$('mode').textContent,'查看模型、服务商与连接状态'),'hline')+
   act('zone',row('layers','amber',$('zone').title,practice?'当前在练习区':'当前在正式库'),'hline'))
}
function search(onlyTasks){
 if(!onlyTasks&&document.documentElement.hasAttribute('data-helix')){
   return HelixDesk.search({show,I,recent,recentTask,scenes,destinations,tools})
 }
 show(onlyTasks?'任务记录':'全局搜索','search',
   `<div class="hfilters"><input type="search" class="hinput" id="hquery" autofocus aria-label="输入关键词" placeholder="${onlyTasks?'搜索任务名称、材料或反馈':'搜索场景、任务、复盘笔记和长期记忆'}">
   ${onlyTasks?'<select class="hinput" id="hstate" aria-label="筛选任务状态">'+options(['全部状态',...S.states])+'</select>':''}</div>
   <div id="hresults" aria-live="polite"></div>`)
 const query=$('hquery'),zone=practice
 let notebook
 function results(){
   if(!query.isConnected||!$('hmodal').open||zone!==practice)return
   const q=query.value.trim().toLowerCase(),status=$('hstate')?.value
   const hit=(...fields)=>!q||fields.some(s=>String(s||'').toLowerCase().includes(q))
   const part=(name,content)=>content?(name?'<h3>'+name+'</h3>':'')+'<div>'+content+'</div>':''
   let output=''
   if(!onlyTasks){
     const ids=q?['home',...sceneKeys()].filter(id=>hit(id,id==='home'?'工作台':sc(id),destinations[id])):recent().slice(0,3)
     output+=part(q?'工作场景':'最近访问',ids.map(id=>visit(id,!q)).join(''))
     output+=part('个人空间',Object.keys(tools).filter(id=>hit(tools[id][0])).map(id=>toolLink(id)).join(''))
   }
   const tasks=S.tasks.filter(t=>(!status||status==='全部状态'||t.state===status)&&hit(sc(t.scene),t.title,...t.fields,t.text,t.next,t.proof,t.step,t.source))
   output+=part(onlyTasks?'':'任务记录',tasks.map(taskRow).join(''))
   if(!onlyTasks&&q){
     // Load the local notebook only while searching. Discard results from closed dialogs.
     if(!notebook){
       notebook={notes:[]}
       api('reviewList',{scene:'review'},zone).then(data=>{notebook=data},()=>{
         notebook.unreadable=true
       }).then(results)
     }
     const notes=notebook.notes.filter(n=>hit(n.title,n.body,Review.scopeName(n.topic)))
     output+=part('复盘笔记',notes.map(n=>act('reviewNote',row('note','amber',n.title||'未命名笔记',
       Review.scopeName(n.topic)+' · '+n.date),'hline',n.id)).join(''))
     if(notebook.unreadable)output+='<p class="hmuted">部分复盘笔记暂时无法读取。</p>'
     const matches=S.memories.filter(m=>hit(m.topic,m.rule,m.tags,m.evidence,m.except))
     output+=part('长期记忆',matches.map(m=>act('history',row('layers','jade',m.topic,sc(m.scene)+' · '+m.effective),'hline',m.id)).join(''))
   }
   $('hresults').innerHTML=output||blank('没有找到匹配内容','search')
 }
 $('hquery').oninput=results
 if(onlyTasks)$('hstate').onchange=results
 results()
 $('hquery').focus()
}
function orderRows(){
 const ids=sceneKeys()
 $('horder').innerHTML=ids.map((id,i)=>`<div class="hrow" draggable="true" data-move="${id}">
  <span class="hmuted">${I('move')}</span>${label(id)}${space}<span class="hk">⌘ ${i+1}</span>
  ${mini('first','pin','将'+sc(id)+'移至首位',id,!i)}${mini('up','up','上移'+sc(id),id,!i)}
  ${mini('down','down','下移'+sc(id),id,i===ids.length-1)}</div>`).join('')
}
function move(id,to){
 const keys=sceneKeys(),from=keys.indexOf(id)
 if(from<0||from===to||!keys[to])return
 keys.splice(to,0,...keys.splice(from,1))
 Settings.reorder(keys)
}
function manage(){
 show('管理工作场景','sliders','<p class="hpara">工作台固定在首位。拖动场景调整顺序，数字快捷键会随位置更新。</p><div id="horder"></div>'+
   '<div class="hactions">'+local('reset','恢复默认','hbtn')+local('close','完成','hbtn hmain')+'</div>')
 orderRows()
 const list=$('horder')
 let drag,over
 function clear(){
   if(over)delete over.dataset.over
   over=null
 }
 list.ondragstart=e=>{
   drag=e.target.closest('[data-move]')?.dataset.move
   if(!drag)return
   e.dataTransfer.effectAllowed='move'
   e.dataTransfer.setData('text/plain',drag)
 }
 list.ondragover=e=>{
   if(!drag)return
   e.preventDefault()
   clear()
   over=e.target.closest('[data-move]')
   if(over&&over.dataset.move!==drag)over.dataset.over='true'
 }
 list.ondrop=e=>{
   e.preventDefault()
   const to=e.target.closest('[data-move]')?.dataset.move
   if(drag&&to)move(drag,sceneKeys().indexOf(to))
   clear();drag=null
 }
 list.ondragend=()=>{clear();drag=null}
}
function handle(button){
 const {home:action,key}=button.dataset
 switch(action){
 case 'close':$('hmodal').close();break
 case 'theme':Appearance.toggle();break
 case 'personal':personal();break
 case 'team':openTeam();break
 case 'tools':openTeam('','','tools');break
 case 'brief':openBrief(key);break
 case 'hub':openHub();break
 case 'changes':openProjects('changes');break
 case 'plan':openProjects('plan');break
 case 'projects':openProjects();break
 case 'history':show('最近访问','history',recent().map(id=>visit(id,true)).join('')||blank('打开场景后，可以在这里继续工作','history'));break
 case 'shortcuts':Settings.open('shortcuts');break
 case 'order':manage();break
 case 'tasks':case 'search':search(action==='tasks');break
 case 'filter':
   taskFilter=Number(key)
   $('htaskpanel').innerHTML=taskPanel()
   $('htaskpanel').querySelector('[aria-pressed=true][data-home=filter]').focus({preventScroll:true})
   break
 case 'reset':Settings.resetOrder();break
 case 'first':case 'up':case 'down':{
   const i=sceneKeys().indexOf(key)
   move(key,action==='first'?0:i+(action==='up'?-1:1))
   const group=$('horder').querySelector('[data-move="'+key+'"]')
   const next=group.querySelector('[data-home="'+action+'"]:enabled')||group.querySelector('button:enabled')
   next?.focus({preventScroll:true})
   break
 }
 }
}
function keys(e){
 if(!S||e.defaultPrevented||e.isComposing||e.keyCode===229||e.altKey||e.shiftKey)return
 if($('railDrawer').open&&(e.metaKey||e.ctrlKey)&&/^[0-9k]$/i.test(e.key))dismissRail()
 if(document.querySelector('dialog[open]'))return
 if(e.metaKey||e.ctrlKey){
   // Knowledge and investment use this chord for their own search fields.
   if(e.key.toLowerCase()==='k'&&!Invest.active()&&!document.body.classList.contains('kn-mode')){
     e.preventDefault()
     if(!busy&&!pending)search(false)
   }else if(/^[0-9]$/.test(e.key)){
     e.preventDefault()
     if(!e.repeat)window.SymbioDesktop.perform(['home',...sceneKeys()][Number(e.key)])
   }
 }
}
function repaint(){
 cancelAnimationFrame(resizeId)
 resizeId=requestAnimationFrame(drawLanding)
}
function mount(){
 const top=$('hmainbar')
 top.querySelector('.hbrand').innerHTML=logo+'<span class="hname">Symbio</span><span class="hmid">·</span><span class="hzh">共生</span>'
 top.querySelector('.hfind').innerHTML=I('search')+cut('搜索场景、任务和笔记','')+space+'<span class="hk">⌘ K</span>'
 top.querySelector('.havatar').innerHTML=portrait
 $('hinbox').innerHTML=I('inbox')
 $('openSettings').innerHTML=I('gear')+'<span>设置</span><kbd aria-hidden="true">⌘,</kbd>'
 $('hmanage').innerHTML=I('sliders')
 const modal=$('hmodal')
 modal.addEventListener('close',()=>{
   if(modal.open)return
   if($('fbBrief')&&taskFilter===3&&$('htaskpanel')&&view==='home'&&!scene)$('htaskpanel').innerHTML=taskPanel()
   modal.replaceChildren()
 })
 modal.addEventListener('click',e=>{
   if(e.target===modal||e.target.closest('[data-act]'))modal.close()
 })
 modal.addEventListener('keydown',e=>{
   e.stopPropagation()
   if(e.isComposing||e.keyCode===229)return
   if(e.key==='Escape'){
     e.preventDefault()
     modal.close()
     return
   }
   if(e.target.id==='hquery'&&e.key==='Enter'){
     e.preventDefault()
     $('hresults').querySelector('button')?.click()
   }
 })
 document.addEventListener('click',e=>{
   const button=e.target.closest('[data-home]')
   if(button&&!busy&&!pending)handle(button)
 })
 $('sceneRail').addEventListener('keydown',e=>{
   if(e.isComposing||e.keyCode===229||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return
   if(!['ArrowLeft','ArrowRight'].includes(e.key)&&!(ui()&&['ArrowUp','ArrowDown'].includes(e.key)))return
   const items=[...$('sceneRail').children]
   e.preventDefault()
   e.stopPropagation()
   items[(items.indexOf(e.target)+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)+items.length)%items.length].focus()
 })
 window.addEventListener('keydown',keys)
 window.addEventListener('symbio-appearance',theme)
 observer=new ResizeObserver(repaint)
 mountRail()
 reduced.addEventListener('change',refreshMotion)
 document.addEventListener('visibilitychange',()=>document.hidden?stop():refreshMotion())
 window.addEventListener('symbio-interface',refreshMotion)
 new MutationObserver(refreshMotion).observe(document.documentElement,{attributes:true,attributeFilter:['class']})
 theme()
}
return {mount,dashboard,follow,navigation,prepare,dismissRail,openHub,openProjects,openBrief,openTeam}
})()
