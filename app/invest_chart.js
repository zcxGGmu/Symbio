'use strict'
const InvestChart=(()=>{
 const up='#ff6876',down='#20c6a2',ref='#94a6ff',dim='#9ba3b1'
 const color=n=>n>=0?up:down
 function mount(el,{bars,count,offset,ma,volume,macd,line,zoom,move,events=[],select}){
   const canvas=el.querySelector('canvas'),ctx=canvas.getContext('2d')
   const data=InvestMarket.indicators(bars)
   const accent=getComputedStyle(el).getPropertyValue('--a').trim()||'#ebc67e'
   let cursor,drag,step,flags=[],hover
   const num=v=>v==null?'—':v.toFixed(2)
   const text=(s,x,y,c=dim,align='left',size=12)=>{
     ctx.fillStyle=c;ctx.textAlign=align;ctx.textBaseline='middle'
     ctx.font=size+'px -apple-system, "PingFang SC", sans-serif';ctx.fillText(s,x,y)
   }
   function path(points,c,width=1,dashed=false){
     ctx.beginPath()
     for(const [x,y] of points)ctx.lineTo(x,y)
     ctx.strokeStyle=c;ctx.lineWidth=width
     if(dashed)ctx.setLineDash([4,3])
     ctx.stroke();ctx.setLineDash([])
   }
   function rect(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
   function draw(){
     const w=canvas.clientWidth,h=canvas.clientHeight,dpr=window.devicePixelRatio||1
     if(w<90||h<90)return
     if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
       canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
     }
     ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h)
     const end=data.length-offset,series=data.slice(Math.max(0,end-count),end)
     const N=series.length
     if(!N)return
     const tail=series[N-1],right=w-Math.max(68,num(tail.close).length*8+10),bottom=h-27
     const top=33,volH=volume?bottom*.14:0,macH=macd?bottom*.19:0,base=bottom-macH-volH
     step=(right-18)/Math.max(N,5)
     const x=i=>right-18-(N-i-.5)*step
     const vals=series.flatMap(b=>[b.high,b.low,...(ma?b.ma.filter(n=>n!=null):[])])
     const min=Math.min(...vals),max=Math.max(...vals),span=max-min||max*.04
     const lo=min-span*.09,hi=max+span*.05
     const y=n=>top+(hi-n)/(hi-lo)*(base-top)
     const grid='#22262d',raw=(hi-lo)/Math.max(2,Math.round((base-top)/33))
     const unit=10**Math.floor(Math.log10(raw))
     const tick=unit*[1,1.5,2,2.5,3,4,5,7.5,10].find(t=>unit*t>=raw)
     for(let value=Math.ceil(lo/tick)*tick;value<=hi;value+=tick){
       const yy=Math.round(y(value))+.5
       path([[0,yy],[right,yy]],grid)
       if(Math.abs(yy-y(tail.close))>18)text(num(value),w-8,yy,dim,'right')
     }
     const volMax=Math.max(1,...series.map(b=>b.volume))
     const macMax=Math.max(1e-8,...series.flatMap(b=>[Math.abs(b.dif),Math.abs(b.signal),Math.abs(b.macd)]))
     const ym=n=>bottom-macH/2-n/macMax*macH*.4
     const labelStep=Math.max(1,Math.ceil(N*94/right))
     const bw=Math.min(34,Math.max(1,step*.68))
     for(let i=0;i<N;i++){
       const b=series[i],xx=x(i),c=color(b.close-b.open)
       if((N-1-i)%labelStep===0&&xx>=22){
         path([[xx,top-33],[xx,bottom]],grid)
         text(b.date.slice(2),xx,bottom+14,dim,'center',11)
       }
       if(!line){
         path([[xx,y(b.high)],[xx,y(b.low)]],c)
         rect(xx-bw/2,Math.min(y(b.open),y(b.close)),bw,Math.max(1,Math.abs(y(b.open)-y(b.close))),c)
       }
       if(volume)rect(xx-bw/2,bottom-macH,bw,-volH*.83*b.volume/volMax,c+'a9')
       if(macd)rect(xx-bw*.35,ym(0),bw*.7,ym(b.macd)-ym(0),color(b.macd)+'c5')
     }
     function curve(fn,c,Y=y,width=1.4){
       const points=[]
       series.forEach((b,i)=>{const v=fn(b);if(v!=null)points.push([x(i),Y(v)])})
       path(points,c,width)
     }
     if(line)curve(b=>b.close,'#ecf1ff',y,1.8)
     if(ma){curve(b=>b.ma[0],accent);curve(b=>b.ma[1],ref)}
     if(macd){
       path([[0,bottom-macH],[right,bottom-macH]],grid)
       curve(b=>b.dif,accent,ym);curve(b=>b.signal,ref,ym)
       text('MACD  12  26  9',10,bottom-macH+11)
     }
     if(volume){
       path([[0,base],[right,base]],grid)
       text('VOL',right+10,base+12)
     }
     path([[right,0],[right,bottom],[0,bottom]],'#32373e')
     const c=color(tail.close-tail.open),current=y(tail.close)
     path([[0,current],[right,current]],c+'b0',1,true)
     rect(right,current-10,w-right-2,20,c)
     text(num(tail.close),(w+right)/2,current,'#101115','center')
     flags=[]
     for(const event of events){
       const i=series.findIndex(b=>b.date>=event.date)
       if(i<0||event.date<series[0].date)continue
       const xx=x(i)
       rect(xx-9,base-22,18,18,accent+'24');ctx.strokeStyle=accent;ctx.strokeRect(xx-9,base-22,18,18)
       text(event.label,xx,base-13,accent,'center');flags.push({x:xx,y:base-13,event})
     }
     const i=cursor?Math.min(N-1,Math.max(0,Math.round((cursor.x-x(0))/step))):N-1
     const b=series[i]
     if(cursor){
       const xx=x(i),yy=Math.max(top,Math.min(cursor.y,base))
       path([[xx,0],[xx,bottom]],'#878e9b',1,true);path([[0,yy],[right,yy]],'#878e9b',1,true)
       rect(right,yy-10,w-right,20,'#474f60');text(num(hi-(yy-top)/(base-top)*(hi-lo)),(w+right)/2,yy,'white','center')
       const at=Math.min(right-42,Math.max(xx,43))
       rect(at-42,bottom,84,25,'#404858');text(b.date,at,bottom+13,'white','center')
       text('开 '+num(b.open)+'   高 '+num(b.high)+'   低 '+num(b.low)+'   收 '+num(b.close)+'   量 '+b.volume.toLocaleString(),10,15,'#e9edf7')
     }else if(ma){
       text('MA',12,16,'#ddd');text('20   '+num(b.ma[0]),48,16,accent);text('60   '+num(b.ma[1]),159,16,ref)
     }
   }
   const observer=new ResizeObserver(draw)
   observer.observe(canvas);draw()
   canvas.onpointermove=e=>{
     if(drag!=null){
       const n=Math.trunc((e.clientX-drag)/step)
       if(n){drag+=n*step;offset=move(offset+n);cursor=null;draw()}
       return
     }
     cursor={x:e.offsetX,y:e.offsetY}
     hover=flags.find(f=>Math.abs(f.x-e.offsetX)<11&&Math.abs(f.y-e.offsetY)<11)
     canvas.style.cursor=hover?'pointer':'crosshair';draw()
   }
   canvas.onpointerleave=()=>{cursor=null;hover=null;draw()}
   canvas.onpointerdown=e=>{
     if(hover){select(hover.event);return}
     drag=e.clientX;canvas.setPointerCapture(e.pointerId)
   }
   canvas.onlostpointercapture=()=>{drag=null}
   canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?-10:10)}
   return ()=>observer.disconnect()
 }
 return {mount}
})()
