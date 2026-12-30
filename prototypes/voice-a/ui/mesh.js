function synthModel(){
 const {cos,sin,PI,sqrt,max,min,abs,exp,floor,hypot,atan2,pow}=Math, τ=2*PI
 let seed=0x51a72e, R=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const clamp=(u,low=0,high=1)=>min(high,max(low,u)),smooth=x=>(x=clamp(x),x*x*(3-2*x)),mix=(a,b,f)=>a+(b-a)*f,E=x=>exp(-x*x),G=(x,y,w,h)=>E(x/w)*E(y/h)
 const V=[],F=[],P=[],stride=12
 // Attributes: body coordinates, surface normal, intensity, hue, size, mechanism, scatter noise and phase.
 function vtx(x,y,z,n,m,hue,part=0){V.push(x,y,z,...n,m,hue,0,part,R(),R())}
 function pt(x,y,z,n,m,hue,size=1,part=0){P.push(x,y,z,n[0],n[1],n[2],m,hue,size,part,R(),R())}
 const front=[0,0,1]
 function addQuad(a,b,c,d){F.push(a,b,c,c,b,d)}
 function normal(a,b,c,d){
   const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=d[0]-c[0],v=d[1]-c[1],w=d[2]-c[2]
   let nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u,s=1/(hypot(nx,ny,nz)||1)
   return [nx*s,ny*s,nz*s]
 }
 function knot(x,arr){
   if(x<=arr[0][0])return arr[0][1];for(let i=1;i<arr.length;i++)if(x<=arr[i][0])return mix(arr[i-1][1],arr[i][1],(x-arr[i-1][0])/(arr[i][0]-arr[i-1][0]));return arr.at(-1)[1]
 }
 function profile(y,k){
   let i=0;while(i<section.length-2 && section[i+1][0]<y)i++
   let a=section[i],b=section[i+1],p=section[Math.max(0,i-1)],q=section[Math.min(section.length-1,i+2)]
   let h=b[0]-a[0],s=clamp((y-a[0])/h),d1=(b[k]-p[k])/(b[0]-p[0]),d2=(q[k]-a[k])/(q[0]-a[0])
   return mix(a[k],b[k],s*s*(3-2*s))+h*s*(1-s)*(d1*(1-s)-d2*s)
 }
 // Horizontal stations: world Y, half breadth, leading edge, trailing edge.
 const section=[[-2.10,.035,.995,.915],[-2.05,.30,1.17,.53],[-1.91,.56,1.29,.06],[-1.65,.83,1.285,-.42],[-1.29,1.113,1.37,-.9],[-.88,1.30,1.405,-1.23],[-.50,1.406,1.418,-1.51],[-.05,1.49,1.465,-1.692],[.37,1.505,1.443,-1.796],[.84,1.55,1.554,-1.825],[1.25,1.505,1.514,-1.724],[1.65,1.39,1.382,-1.548],[1.98,1.155,1.135,-1.31],[2.23,.841,.808,-.99],[2.38,.485,.439,-.634],[2.444,.23,.151,-.375],[2.462,.012,-.093,-.133]]
 const brow=[[0,.49],[.18,.51],[.53,.62],[.87,.72],[1.085,.705],[1.42,.575],[1.56,.59]]
 const check=[[0,-.32],[.20,-.235],[.32,-.22],[.7,-.25],[.95,-.20],[1.25,-.04],[1.58,.20]]
 const bridge=[[-1.8,.32],[-1.36,.415],[-1.11,.48],[-.74,.442],[-.53,.327],[-.37,.245],[-.21,.192],[.18,.147],[.44,.203],[.63,.01]]
 const side=[[-1.97,.30],[-1.67,.54],[-1.27,.73],[-1.13,.79],[-.98,.94],[-.54,1.06],[-.17,1.28],[.34,1.305],[.92,1.32],[1.63,1.205],[2.13,.98],[2.45,.63]]
 const crown=[[.5,.22],[.7,.284],[.83,.41],[.99,.46],[1.14,.52],[1.65,.74],[2.14,.82],[2.48,.78]]
 const muzzle=[[-2.01,.2],[-1.65,.405],[-1.42,.41],[-1.01,.635],[-.78,.65],[-.715,.694],[-.65,.82],[-.38,.9],[-.13,1.13]]
 function skin(theta,y){
   let f=profile(y,2),b=profile(y,3),w=profile(y,1),cs=cos(theta),sn=sin(theta),x=sn*w,u=abs(x),q=abs(theta)
   let z=(f+b)*.5+(f-b)*.5*cs
   let m=1,h=.25,gl=0,offset=0,part=0
   function cut(gap,width,deep,edge=0,rim=1){
     let dist=abs(gap),open=1-smooth((dist-width*.51)/(width*.66)),bevel=E((dist-1.29*width)/.012)
     offset-=deep*open
     m*=1-.91*open
     m+=.19*bevel*rim
     if(edge>0)gl=max(gl,edge*E((gap-width*1.22)/.0105))
   }
   if(cs>.02){
     let top=knot(u,brow),bot=knot(u,check),mid=knot(y,bridge),edge=knot(y,side)
     // Sculpted brow, recessed optical sockets, nose bridge, cheek planes, chin.
     z+=(.17*G(u-.98,y-.02,.52,1.10)+.08*G(u-.71,y-.62,.62,.24)+.13*G(u-.87,y+.37,.37,.30)
       -.157*G(u-.684,y-.20,.58,.33)-.095*G(u-1.11,y+.91,.36,.48)
       +.21*G(x,y-.07,.18,.6)+.338*G(x,y+.34,.214,.32)+.096*G(x,y+.38,.33,.13)
       -.057*G(x,y+.638,.29,.079)+.078*G(x,y+1.01,.6,.24)+.132*G(x,y+1.73,.46,.24)
       -.051*G(x,y+1.414,.5,.12))*smooth(cs*4)
     let mask=min(top-y,y-bot,(u-mid)*1.17,(edge-u)*1.28)
     let temple=q>.98
     if(mask>-.016){
       let val=smooth(mask/.056)
       m=m*(1-.92*val)
       offset-=.075*val
       h=.06
     }
     if(y<.87&&y>-.42)cut(mask,.026,.069,mask<0&&y>.36&&u>.23&&u<1.165?1.03:0)
     if(y>top-.01){
       let ridge=u-knot(y,crown)
       let d=y-top
       if(u>1.02&&d>.14)m*=.79
       if(y>.55){
          cut(ridge,.017,.047, y>1.35&&y<1.88?.54:0)
          if(y>1.01&&y<1.94)cut(ridge-.078,.011,.02)
          if(ridge<0){h=.55;m*=1.06;offset+=.024}
          if(y>1.37)cut(q-(1.09+(y-1.37)*.67),.023,.054,.12)
          if(y>1.00&&y<1.48&&q>.68&&q<1.38)cut(y-1.02-(q-.68)*.58,.014,.034)
       }
       if(d>.08&&d<.245&&u>.38&&u<1.07)cut(d-.15,.011,.019,u>.58&&u<.96?.24:0)
       if(y>1.01&&u<.073){let small=abs(x)-.038;cut(small,.009,.009)}
       if(y>.81&&y<1.05&&u<.15&&Math.abs(y-.92)+u*.62<.105){m=.18;offset-=.045}
     }
     if(y<bot+.03&&q<1.27){
       let ds=u-knot(y,muzzle)
       let zh=bot-y
       let seam=u-mid
       if(y<-.22&&y>-.67)cut(seam,.014,.04,y>-.5?.53:0)
       if(y<-.11&&y>-1.96){
         cut(ds,.022,.067, y<-.42&&y>-1.16?1.17:0)
         if(ds>=0){
           h=.06;m*=.8
           if(y<-.58&&y>-1.31)cut(ds-.085,.012,.021,0)
         } else {h=.58}
       }
       if(zh>.03&&zh<.42&&u>.34&&u<1.28)cut(zh-.132-.068*(u-.7),.012,.027,u>.51&&u<.9?.6:0)
       if(y<-.32&&u<.38)cut(y+.596-abs(u-.109)*.18,.015,.031)
       if(y<-.61&&u<.58){
          let a=y+1.032-.034*pow(u/.58,3)
          let envelope=smooth((.575-u)/.14)
          cut(a,.025+.014*envelope,.067)
          if(abs(a)<.066*envelope)m=.025
          if(u<.45)z+=.046*(E((a-.061)/.049)+E((a+.086)/.055))*envelope
          if(y<-.94 && a<0)part=1
          if(u<.48&&y<-1.16)cut(y+1.417-.157*pow(u/.46,2),.014,.039)
          if(y<-1.54&&y>-1.90&&u<.3)cut(u-.205-.28*(y+1.73),.011,.024)
       }
       if(y<-.76&&q<1.22&&abs(x)>.36)cut(y+1.685-.60*q,.016,.04)
       if(u>.62&&u<1.28&&y<-.62&&y> -1.28){
          let vent=y+.99-.4*(u-.89)
          if(ds>.125&&u<edge-.06&&abs(vent)<.14){m*=.45;offset-=.039;gl+=.38*(.5+.5*cos(vent*85))}
       }
     }
     if(y>-.15&&y<.53&&u>.28&&u<1.2){
       let ey=y-(.176+.075*(u-.68)), xx=(u-.666)/.458
       let r2=hypot(xx,ey/(.184-.03*xx*xx))
       if(r2<1.34){m*=.34;offset-=.027}
     }
   }
   if(q>1.17){
     m*=.62;h=.03
     if(q<1.82&&y<.89&&y>-.91)m*=.47
     let d=y-1.115+.21*Math.cos(3*q)
     cut(d,.031,.07,.64)
     if(y>1.12)cut(q-1.989-.12*y,.037,.049)
     if(y<1.08&&y>-.84&&q>1.94){
       cut(y-.53+.63*(q-2),.031,.049,1)
       cut(y+.44,.029,.055)
       if(y<-.04 && y>-.5)cut(q-2.414,.023,.046)
     }
     if(y<0&&y>-1.55)cut(q-1.407-.27*y,.044,.046,.62)
     if(y>-.9&&y<1.3&&q>2.84)cut(q-2.972+.03*y,.018,.048,.45)
   }
   x+=sn*offset;z+=cs*offset
   return [x,y,z,m,h,gl,part]
 }
 const U=520,T=266,uv=(i,j)=>skin((2*i/U-1)*PI,mix(-2.10,2.462,j/T))
 const grid=[]
 for(let j=0;j<=T;j++){let row=[];for(let i=0;i<=U;i++)row.push(uv(i,j));grid.push(row)}
 for(let j=0;j<=T;j++)for(let i=0;i<=U;i++){
   let [x,y,z,m,h,gl,part]=grid[j][i],n=normal(grid[j][max(0,i-1)],grid[j][min(U,i+1)],grid[max(0,j-1)][i],grid[min(T,j+1)][i])
   vtx(x,y,z,n,m,h,part)
   let k=j*(U+1)+i
   if(j&&i)addQuad(k-U-2,k-U-1,k-1,k)
   if((i+j)%2===0||gl>.15){
     let base=.28+.53*R(),sz=.77+R()*.76
     let r=R(),dist=r<.048?.016+.15*R():.007+.005*R()
     let rj=()=>R()-.5
     pt(x+n[0]*dist+.005*rj(),y+n[1]*dist+.005*rj(),z+n[2]*dist+.005*rj(),n,(m*base+gl*1.43)*(r<.048?1.45:1),gl>.3?.69:h,sz,part)
   }
 }
 function path(n,fun,level=1,hue=.7,sz=1.5,part=0,nor=front){
   for(let i=0;i<=n;i++){
     let pos=fun(i/n,i);if(pos)pt(...pos,nor,level,hue,sz,part)
   }
 }
 function zig(coords,n,level,hue,sz,part=0,nor=front){
   for(let i=1;i<coords.length;i++){
     let a=coords[i-1],b=coords[i]
     path(Math.ceil(hypot(...b.map((v,k)=>v-a[k]))*n),s=>b.map((v,k)=>mix(a[k],v,s)),level,hue,sz,part,nor)
   }
 }
 function face(x,y,lift=0){let a=Math.asin(clamp(x/profile(y,1),-.999,.999)),p=skin(a,y);return [p[0],y,p[2]+lift]}
 function strip(a,b,line,sz=1.18,level=1.3,hue=.66,part=0,density=130){
  path(Math.ceil(abs(a-b)*density),t=>line(mix(a,b,t)),level,hue,sz,part)
 }
 // Separate optical stacks, rims, irises and optical slit tracks.
 for(let s of [-1,1]){
   let eye=(x,y,lift=0)=>[s*(.655+x),.179+y+.098*x,1.320-.367*x-.452*x*x-.57*y*y+lift]
   for(let i=0;i<4;i++){
     let rx=[.492,.458,.405,.379][i],ry=[.198,.169,.154,.137][i]
     path(302,(u,j)=>{let a=τ*u,X=cos(a),Y=sin(a);if(i===2&&j%8>3)return
       return eye(rx*X,ry*Y*(1-.21*X*X),-.026+i*.005)},[.19,.55,.41,.13][i],i%2?.79:.16,1.3,2)
   }
   for(let k=0;k<2;k++)strip(-.445,.444,x=>eye(x,(k?1:-1)*(.11*sqrt(1-(x/.45)**2)),0),1.15,.42,.46,2)
   for(let j=0;j<42;j++){
     let a=τ*j/42
     path(8,u=>eye(cos(a)*(.084+u*.051),sin(a)*(.084+u*.051),.026),.15+R()*.37,.64,1.11,2)
   }
   for(let i of [.147,.140,.086,.077]){
      path(112,t=>eye(i*cos(t*τ),i*sin(t*τ),.031),i<.09?.39:.72,.64,1.13,2)
   }
   for(let i=0;i<390;i++){let a=R()*τ,r=.086+.049*R();pt(...eye(r*cos(a),r*sin(a),.027),front,.093,.51,1.13,2)}
   for(let q=0;q<2;q++)path(64,t=>eye((.140+t*.274)*(q?1:-1),0,.010),.69,.69,1.2,2)
   pt(...eye(0,0,.035),front,.66,.38,91,3)
   pt(...eye(-.033,.043,.042),front,2.2,.93,6,3);pt(...eye(-.033,.043,.045),front,2.4,.93,3.1,2);pt(...eye(.028,-.027,.042),front,1.2,.83,1.7,2)
   pt(...eye(0,0,.035),front,.41,.48,148,7)
   for(let i=0;i<5;i++){
     const x=.963+i*.041
     path(10,t=>face(s*x,.398+.081*t-.024*i,.029),.74,.7,1.1)
   }
   strip(.23,1.18,x=>face(s*x,knot(x,brow)+.04,.054),1.48,.76,.55)
   strip(.31,1.23,x=>face(s*x,knot(x,check)-.031,.038),1.18,.72,.48)
   strip(-1.29,-.285,y=>face(s*(knot(y,muzzle)+.051),y,.049),1.65,.82,.42)
   for(let i=0;i<3;i++)strip(-.816,-.644,y=>face(s*(.88+(y+.8)*.28+.052*i),y,.038),1.26,.72,.28)
   strip(.727,1.95,y=>face(s*(knot(y,crown)-.027),y,.048),1.02,.44,.45)
   for(let i=0;i<4;i++)strip(.075,.19,x=>face(s*x,-1.592-i*.040,.021),1,.66,.66)
   // Actuated mouth edge, a dense voice grille and two corner joints.
   strip(0,.523,x=>face(s*x,-1.032+.034*pow(x/.58,3)-.024,.082),1.43,.66,.47,1,180)
   for(let i=0;i<=21;i++){let x=i*.021
     let y=-1.028+.034*pow(x/.58,3)
     let p=face(s*x,y,.094)
     path(11,t=>[p[0],p[1]+(t-.5)*(.018+.005*cos(6*x)),p[2]],.27,.65,1.1,4)
   }
   // Emissive markings suspended just above the face.
   for(let i=0;i<18;i++){
      let a=.54+i*.024,x=.416+i*.023
      path(5,t=>face(s*x,knot(x,brow)-.072-(i%6===0?.082:.033)*t,.06),.54,.53,1.13)
   }
   for(let y of [.829,.828,.826])strip(.908,1.241,x=>face(s*x,y-(x-.9)*.129,.02),1.17,.38,.42)
   for(let i of [0,1]){
     strip(-1.42,-1.16,y=>face(s*(.545+i*.048+(y+1.42)*.46),y,.052),1.18,.53,.46)
   }
   for(let i=0;i<30;i++){
     let a=i*τ/30
     pt(...face(s*(1.048+.041*cos(a)),-.407+.048*sin(a),.049),front,1.12,.69,1.09)
   }
   for(let i=0;i<15;i++){
     let a=i*.024,y=1.21+a
     strip(-.024,.024,x=>face(s*(.827+.26*a+x),y,.04),1.37,i%4===0?.35:.10,.46)
   }
   for(let j=0;j<38;j++){
     let a=1.038+j*.029
     path(12,t=>{let p=skin(s*a,1.11+.21*cos(3*a)+.067*t);return [p[0]*1.006,p[1]+.046,p[2]*1.01]},.36,.32,1)
   }
   // Concentric temple modules, mechanical housings and inset screws.
   const earN=[s,0,0]
   const ear=(a,r,d)=>[s*(1.42+d),.122+sin(a)*r, -.092+cos(a)*r]
   let start=V.length/stride
   let lathe=[[.004,.287],[.128,.287],[.134,.26],[.183,.26],[.2,.239],[.211,.288],[.243,.288],[.264,.243],[.287,.227],[.365,.243],[.385,.286],[.42,.266],[.441,.218],[.485,.213],[.529,.216],[.57,.164],[.582,.104],[.557,-.045]]
   for(let j=0;j<lathe.length;j++){
     let [r,d]=lathe[j]
     for(let i=0;i<=128;i++){let a=τ*i/128,k=V.length/stride
       vtx(...ear(a,r,d),earN,j%4===0?.12:.45,.25)
       if(i&&j)addQuad(k-130,k-129,k-1,k)
     }
     path(Math.max(72,Math.ceil(r*460)),(t,i)=>{if([3,6,8,14].includes(j)&&i%12>7)return;return ear(t*τ,r,d+.007)},[0,2,5,10,14].includes(j)?1.28:.39,.66,1.4,0,earN)
   }
   for(let a=0;a<120;a++){
     let angle=τ*a/120
     path(9,t=>ear(angle,.301+t*(a%5===0?.065:.036),.252),.64,.48,1.02,0,earN)
     if(a%10===0)path(27,t=>ear(angle+t*.21,.54,.197),1.51,.82,1.68,0,earN)
   }
   for(let i=0;i<2400;i++){let a=τ*R(),r=.515+.058*R(),d=.005+R()*.131
     pt(...ear(a,r,d),[0,sin(a),cos(a)],.48+R()*.40,.27,.8+R()*.52)
   }
   pt(...ear(0,0,.3),earN,1,.33,38,3)
   for(let i=0;i<5;i++){
     const x=s*(1.333+i*.037)
     path(130,u=>[x-.39*s*u,-.298-u*1.00,-.095+.32*u+.028*i],.49,.09,1.28,0,earN)
   }
 }
 // Inset light at the brow, with a split diamond frame.
 for(let s of [-1,1]){
   zig([[0,1.020,1.585],[.093*s,.932,1.593],[0,.810,1.608]],100,1.37,.93,1.45)
   zig([[0,.987,1.592],[.054*s,.925,1.61],[0,.85,1.618]],100,.92,.82,1.31)
 }
 pt(0,.923,1.64,front,.96,.59,31,3)
 // Clavicular yoke and rings. Lower points dissolve into a field of motes.
 for(let j=0;j<53;j++){
   let q=j/52,y=-1.12-q*1.925,rr=.785+.036*cos(q*69)+.275*q**4
   for(let i=0;i<234;i++){
     let a=τ*i/234,r=rr+.076*cos(6*a+q*.78)
     let x=r*sin(a),z=r*cos(a)-.21
     pt(x,y,z,[sin(a),0,cos(a)],(.26+R()*.55)*(1-q*.6),.04,.94+R()*.4,5)
   }
 }
 for(let j=0;j<7;j++){
    let q=j/6,r=.89+.135*q*q
    path(540,t=>[r*sin(t*τ),-1.705-q*1.09,r*cos(t*τ)-.23],.59,.43,1.34,5)
 }
 for(let k=0;k<48;k++){
    let a=τ*k/48,rad=.78+.116*sin(a*3)
    path(119,t=>[sin(a+.093*t)*rad*(1+t*.26),-1.29-t*1.68,cos(a+.093*t)*rad*(1+t*.26)-.20],k%5?.22:.68,.43,1.08,5)
 }
 for(let i=0;i<6600;i++){
   let a=τ*R(),t=R(),r=1.058+t*1.34
   pt(r*sin(a),-2.513-t*.61-.12*cos(a*2)-R()*.17,r*cos(a)-.145,front,.10+R()*.54,.17,.92+R()*.84,5)
 }
 for(let i=0;i<4800;i++){
   let a=τ*R(),t=R(),r=1.56+1.77*pow(t,2),z=R()*2-1
   pt(r*cos(a),r*1.32*sin(a)-.072,z*.62,front,.19+.98*R(),R()*.66,.59+R()**4*2.12,6)
 }
 return {mesh:new Float32Array(V),indices:new Uint32Array(F),points:new Float32Array(P),stride}
}
