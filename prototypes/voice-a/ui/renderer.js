function renderer(canvas,model) {
 let gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'})
 if(!gl)return cpu(canvas,model)
 const vertex=`#version 300 es
 precision highp float;
 layout(location=0) in vec3 local;
 layout(location=1) in vec3 normal;
 layout(location=2) in vec4 props;
 layout(location=3) in vec2 rand;
 uniform vec4 view, anim, stage, look;
 out vec3 wn;
 out vec4 shade;
 out vec4 meta;
 const float tau=6.2831853;
 mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
 void spin(inout vec3 pos,float y,float x,float r){
   pos.yz=rot(x)*pos.yz;
   pos.zx=rot(y)*pos.zx;
   pos.xy=rot(r)*pos.xy;
 }
 void main(){
   float t=anim.x, voice=anim.y, blink=anim.z, morph=anim.w;
   vec3 p=local, n=normal;
   float part=props.w,rad=props.z, intensity=props.x;
   bool pt=rad>0., iris=(part==2.||part==3.||part==7.)&&p.z>1.0&&abs(p.x)>.20;
   bool sparks=part==6.;
   if(iris) {
     p.y=.179+(p.y-.179)*(1.-blink*.955)+look.y;
     p.x+=look.x;
     intensity*=(1.-blink*.94)*(1.06+voice*.68);
   }
   if(part==1.) {
     float factor=1.-smoothstep(.05,.68,abs(p.x));
     p.y-=voice*factor*.086;
     p.z-=voice*.025;
   }
   if(part==4.) {
     float f=sin(abs(p.x)*72.+t*8.45);
     float y0=-1.028+.034*pow(abs(p.x)/.58,3.);
     float w=voice*(.4+.6*f*f)*(1.-abs(p.x)*1.7);
     p.y+=(p.y-y0)*w*6.23-.032*voice;
     intensity*=.7+w*5.;
   }
   if(sparks){p.y+=sin(rand.y*49.+t*.61)*.18;p.x+=sin(rand.x*29.+t*.39)*.24;intensity*=(.71+.43*sin(5.*rand.y+t*1.5))*(1.26+voice*.72);}
   float neck=(part==5.)?1.:0.;
   float yaw=view.z*(1.-neck*.62),pitch=view.w*(1.-neck*.92),roll=stage.z*(1.-.9*neck);
   p.y+=.02;
   spin(p,yaw,pitch,roll);spin(n,yaw,pitch,roll);
   p.y+=stage.y*(1.-neck*.92);
   if(pt&&morph>0.0){
     float u=smoothstep(rand.y*.31,.69+rand.x*.31,morph);
     float a=rand.x*tau+u*2.1+t*.19;
     float band=floor(rand.y*3.),f=fract(rand.y*3.)*2.-1.,o=band*2.0944;
     float phi=t*.48, k=o+phi*.36+f*.42;
     float r=1.66+.17*sin(3.*a+phi+o+f)+.145*cos(a*2.-phi*1.5+o+f*.9)+.062*cos(5.*a+o-phi)+.075*f;
     if(band>1.5)r-=.22;
     vec3 disk=vec3(cos(a)*r,sin(a)*r,.49*sin(2.*a+o+phi*.8+.47*f)+.59*f);
     disk.yz=rot(.48*f+.4*sin(k)+.46*pitch)*disk.yz;
     disk.zx=rot(.44*cos(1.31*k)+.16*f+.51*yaw)*disk.zx;
     disk.xy=rot(.06*sin(.4*t)+.22*yaw)*disk.xy;
     disk.y-=.213;
     if(fract(rand.x*930.)>.973)disk.xy*=1.+.84*fract(rand.y*130.);

float pulse=sin(u*3.141593);
     p=mix(p,disk,u)+pulse*vec3(1.32*cos(a*17.)*rand.y,1.15*sin(a*13.),1.14*cos(rand.y*112.));
     p.xy=rot(pulse*.59)*p.xy;
     intensity=mix(intensity*(1.-.42*smoothstep(0.,.39,morph)),.09+.42*rand.x,u)*(1.-.41*pulse);
     rad=mix(rad,.67+rand.y*.56,u);if(part==3.||part==7.)rad*=1.-smoothstep(.01,.42,morph);
     n.z=mix(n.z,1.,u);
   }
   float w=1.-p.z*.072;
   float scale=view.y*stage.x;
   gl_Position=vec4(p.x*scale/view.x,(p.y+.214)*scale,-p.z*.19,w);
   gl_PointSize=max(1.,rad*stage.w/w*(1.+look.z*.18));
   wn=n;
   float rim=1.-clamp(n.z,0.,1.);
   float scan=(local.y-2.9+mod(t*.80+1.3,8.5))/.115; float sweep=exp(-scan*scan);
   float fade=1.-smoothstep(2.35,3.18,-p.y);
   if(sparks)fade*=1.-smoothstep(2.45,3.71,length(p.xy));
   shade=vec4(intensity,props.y,part,fade);
   meta=vec4(rim,sweep,p.y,p.z);
 }`
 const helpers=`precision highp float;
 in vec3 wn;
 in vec4 shade;
 in vec4 meta;
 uniform vec4 anim,look;
 uniform vec3 deep,accent,frost;
 out vec4 color;
 vec3 gradient(float f){
   return mix(mix(deep,accent,smoothstep(.08,.78,f)),frost,smoothstep(.76,1.33,f));
 }
 `
 const solid=`#version 300 es
 ${helpers}
 void main(){
   vec3 n=normalize(wn);
   float rim=1.-abs(n.z);
   float key=clamp(dot(n,normalize(vec3(-.65,.72,.58))),0.,1.);
   float spec=pow(max(0.,dot(n,normalize(vec3(-.45,.62,.87)))),24.);
   float cool=pow(max(0.,dot(n,normalize(vec3(.89,.44,.16)))),6.);
   vec3 tinted=gradient(.15+.50*key+.12*shade.y);
   float m=shade.x;
   vec3 c=vec3(.003,.009,.022)+m*(tinted*(.063+.276*key+.07*meta.y)
     +deep*.163+accent*cool*.33+frost*spec*.39);
   c+=accent*(.06+.35*m)*pow(rim,3.0)*(.6+key);
   c*=smoothstep(-1.,.45,meta.w)*.65+.35;
   c*=1.-.94*look.z;
   float fade=1.-smoothstep(.022,.42,anim.w);
   if(anim.w>.022){
     float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583715))));
     if(grain>fade)discard;
   }
   color=vec4(c,1.0);
 }`
 const dots=`#version 300 es
 ${helpers}
 void main(){
   vec2 xy=gl_PointCoord*2.-1.;
   float part=shade.z;
   float glow=part==3.||part==7.?1.:0.;
   if(part==7.)xy.y*=13.;
   float r=length(xy);if(r>1.)discard;
   float mask=1.-smoothstep(.37,1.,r);
   if(glow>0.)mask=pow(1.-r,3.4)*.75;
   vec3 n=normalize(wn);
   float front=clamp(n.z,0.,1.);
   float key=max(dot(n,normalize(vec3(-.72,.58,.78))),0.);
   float rim=pow(meta.x,1.8);
   float lit=.47+.66*key+.62*rim+.33*meta.y+.56*look.z;
   float h=shade.y*.61+key*.61+.29*rim+.22*meta.y;
   if(part==2.||part==4.||part==7.||part==3.){lit=.87;h=shade.y+.075;}
   if(part==5.)lit=.56;
   vec3 c=gradient(h)*lit;
   float e=smoothstep(.38,.98,anim.w);
   float band=sin(5.65*meta.w+.16*anim.x+meta.z);
   vec3 center=mix(deep*.83,accent,.38+.35*band);
   vec3 tint=mix(accent,vec3(.12,1.,.72),.68+.27*band);
   c=mix(c,mix(center,tint,smoothstep(-.6,.8,meta.w))*(.94+.25*band),e);
   float intensity=shade.x;
   c+=frost*max(0.,intensity-.73)*.45;
   c*=intensity*mask*shade.w;
   if(part==3.||part==7.)c*=1.-smoothstep(.28,.85,anim.w);
   color=vec4(c,max(max(c.x,c.y),c.z));
 }`
 function program(fs){
   let p=gl.createProgram()
   for(const [src,kind] of [[vertex,gl.VERTEX_SHADER],[fs,gl.FRAGMENT_SHADER]]){
     let sh=gl.createShader(kind);gl.shaderSource(sh,src);gl.compileShader(sh)
     if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh))
     gl.attachShader(p,sh)
   }
   gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
   return {p,u:Object.fromEntries(['view','anim','look','stage','deep','accent','frost'].map(k=>[k,gl.getUniformLocation(p,k)]))}
 }
 function makeBuffer(buffer,indices){
   let vao=gl.createVertexArray();gl.bindVertexArray(vao)
   gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,buffer,gl.STATIC_DRAW)
   for(let [i,n,offset] of [[0,3,0],[1,3,3],[2,4,6],[3,2,10]]){
     gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,48,offset*4)
   }
   if(indices){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW)}
   return vao
 }
 const base=program(solid),lights=program(dots),tri=makeBuffer(model.mesh,model.indices),ps=makeBuffer(model.points)
 return function(state) {
   const {t,energy,blink,morph,width:w,height:h,yaw,pitch,roll,lift,gazeX,gazeY,style,pure,zoom}=state
   let pal=tones[style]
   function prepare({p,u},vao){
     gl.useProgram(p);gl.bindVertexArray(vao)
     gl.uniform4f(u.view,w/h,.334,yaw,pitch)
     gl.uniform4f(u.anim,t,energy,blink,morph)
     gl.uniform4f(u.look,gazeX,gazeY,pure,0)
     gl.uniform4f(u.stage,zoom,lift,roll,Math.max(.77,h/550)*zoom)
     gl.uniform3fv(u.deep,pal[0]);gl.uniform3fv(u.accent,pal[1]);gl.uniform3fv(u.frost,pal[2])
   }
   gl.viewport(0,0,w,h)
   gl.clearColor(0,0,0,0);gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
   gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.BLEND)
   if(morph<.42){
     prepare(base,tri);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.,2.);gl.drawElements(gl.TRIANGLES,model.indices.length,gl.UNSIGNED_INT,0)
     gl.disable(gl.POLYGON_OFFSET_FILL)
   }
   gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE)
   prepare(lights,ps);gl.drawArrays(gl.POINTS,0,h<150?4700:model.points.length/12)
 }
}
const tones={ice:[[.026,.22,.71],[.078,.86,1.0],[.89,1.,1.]],jade:[[.024,.29,.53],[.08,.98,.745],[.9,1.,.94]],ember:[[.60,.095,.08],[1.,.502,.118],[1.,.93,.77]]}



function cpu(canvas,model){
 const ctx=canvas.getContext("2d"),data=model.points, {cos,sin,min,max,abs}=Math
 let pix=null,depth=null
 return function(s){
   let {width:w,height:h,pitch,yaw,roll,zoom,style,t,lift,blink,morph,energy,pure,gazeX,gazeY}=s
   if(!pix||w!==pix.width||h!==pix.height){pix=ctx.createImageData(w,h);depth=new Float32Array(w*h)}
   let out=pix.data;out.fill(0);depth.fill(-10)
   let cs=cos(yaw),sn=sin(yaw),ct=cos(pitch),st=sin(pitch),cr=cos(roll),sr=sin(roll),[base,mid,white]=tones[style]
   let sc=h*.167*zoom
   for(let i=0;i<data.length;i+=12){
     let k=data[i+9],x=data[i],y=data[i+1],z=data[i+2],nx=data[i+3],ny=data[i+4],nz=data[i+5],power=data[i+6],hue=data[i+7],rad=data[i+8],u=data[i+10],v=data[i+11]
     if(k===3||k===7)continue
     if(k===1)y-=energy*.082*max(0,1-abs(x)*1.48)
     if(k===4){y+=(y+1.022)*energy*(3.3+2.9*sin(x*72+t*9))-.03*energy;power*=1+energy*3}
     if(k===2&&z>1&&abs(x)>.20){y=.179+(y-.179)*(1-.955*blink)+gazeY;x+=gazeX;power*=1+energy*.4}
     if(k===6){x+=sin(t*.39+u*29)*.2;y+=sin(t*.61+v*49)*.18;power*=.75+.21*sin(t*1.5+v*5)}
     let X=x,Y=y,Z=z,front=nz,side=nx
     if(k!==5){
       let r=z*ct+y*st,nn=nz*ct+ny*st,xx=x*cs+r*sn,yy=y*ct-z*st
       Z=r*cs-x*sn;X=xx*cr-yy*sr;Y=xx*sr+yy*cr+lift
       front=nn*cs-nx*sn;side=nx*cs+nn*sn
     }else {power*=.42*max(0,min(1,(y+3.2)*1.5));if(y>-1.93&&z<.21)continue}
     if(morph){
       let q=max(0,min(1,(morph-v*.3)/(.68+.31*u-.30*v)))
       q=q*q*(3-2*q)
       let a=u*6.283+t*.52+q*2.1,r=1.93+.21*sin(3*a+v*3+t*.49)+.39*(v-.5),puls=sin(q*3.14159)
       X+=(cos(a)*r-X)*q+1.65*puls*cos(a*17)*v
       Y+=(sin(a)*r-Y)*q+1.56*puls*sin(a*13)
       Z+=(sin(2*a+t*.4+v*2)-Z)*q
       front+=(1-front)*q;power+=(.14+.48*u-power)*q
     }
     if(front<-.13||Z<-.3&&k<5&&morph<.15)continue
     let d=sc/(1-.072*Z),a=w*.5+X*d,b=h*.5-(Y+.234)*d,ix=a|0,iy=b|0
     if(ix<0||iy<0||ix>=w-1||iy>=h-1)continue
     let j=ix+iy*w
     if(depth[j]>Z+.15)continue
     depth[j]=Z
     let key=max(0,-.51*side+.56*ny+.63*front),rim=(1-abs(front))**2
     let f=k===2||k===4?hue+.23:.61*hue+.61*key+.35*rim,bright=max(0,min(1,(f-.69)*1.8)),teal=max(0,min(1,f*1.37)),amt=303*power*(.48+.61*key+.56*rim+.34*pure)*min(1.44,rad*h/640)
     let rr=(base[0]*(1-teal)+mid[0]*teal+bright*.76)*amt,gg=(base[1]*(1-teal)+mid[1]*teal+bright*.24)*amt,bb=(base[2]*(1-teal)+mid[2]*teal+bright*.15)*amt
     a-=ix;b-=iy
     for(let m=0;m<4;m++){
       let q=(j+(m&1)+(m>1?w:0))*4,weight=((m&1)?a:1-a)*(m>1?b:1-b)
       out[q]+=weight*rr;out[q+1]+=weight*gg;out[q+2]+=weight*bb;out[q+3]=max(out[q],out[q+1],out[q+2])>14?255:0
     }
   }
   ctx.putImageData(pix,0,0)
 }
}
