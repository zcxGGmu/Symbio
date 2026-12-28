'use strict'
const InvestChart=(()=>{
 function mount(el,{bars,count,offset,ma,volume,macd,line,zoom,move,events=[],select,intraday=false}){
   const canvas=el.querySelector('canvas'),ctx=canvas.getContext('2d')
   const data=InvestMarket.indicators(bars)
   const style=getComputedStyle(el)
   const ink=(key,fallback)=>style.getPropertyValue(key).trim()||fallback
   const accent=ink('--a','#ebc67e'),fg=ink('--fg','#ecf1ff'),dim=ink('--dim','#9ba3b1')
   const up=ink('--up','#ff6876'),down=ink('--down','#20c6a2'),ref=ink('--ref','#94a6ff')
   const grid=ink('--line','#22262d'),axis=ink('--edge','#32373e'),onPrice=ink('--on-accent','#101115')
   const color=n=>n>=0?up:down
   let cursor,drag,step,flags=[],hover
   const num=v=>v==null?'—':v.toFixed(intraday?3:2)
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
     const vals=series.flatMap(b=>[b.high,b.low,...(ma?b.ma.filter(n=>n!=null):[]),...(b.average?[b.average]:[])])
     const min=Math.min(...vals),max=Math.max(...vals),span=max-min||max*.04
     const lo=min-span*.09,hi=max+span*.05
     const y=n=>top+(hi-n)/(hi-lo)*(base-top)
     const raw=(hi-lo)/Math.max(2,Math.round((base-top)/33))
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
       const b=series[i],xx=x(i),c=color(b.close-(intraday&&line&&i?series[i-1].close:b.open))
       if(i&&b.breakBefore){
         const gap=xx-step/2
         path([[gap,top],[gap,bottom]],accent,1,true)
         text(series[i-1].minute<780&&b.minute>780?'午休':'缺口',gap,top+6,accent,'center',10)
       }
       if((N-1-i)%labelStep===0&&xx>=22){
         path([[xx,top-33],[xx,bottom]],grid)
         text(intraday?b.date:b.date.slice(2),xx,bottom+14,dim,'center',11)
       }
       if(!line){
         path([[xx,y(b.high)],[xx,y(b.low)]],c)
         rect(xx-bw/2,Math.min(y(b.open),y(b.close)),bw,Math.max(1,Math.abs(y(b.open)-y(b.close))),c)
       }
       if(volume&&b.volume!=null)rect(xx-bw/2,bottom-macH,bw,-volH*.83*b.volume/volMax,c+'a9')
       if(macd)rect(xx-bw*.35,ym(0),bw*.7,ym(b.macd)-ym(0),color(b.macd)+'c5')
     }
     function curve(fn,c,Y=y,width=1.4){
       const points=[]
       series.forEach((b,i)=>{
         const v=fn(b)
         if(intraday&&(b.breakBefore||v==null)){path(points,c,width);points.length=0}
         if(v!=null)points.push([x(i),Y(v)])
       })
       path(points,c,width)
     }
     if(line)curve(b=>b.close,fg,y,1.8)
     if(line&&intraday)curve(b=>b.average,accent)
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
     path([[right,0],[right,bottom],[0,bottom]],axis)
     const c=color(tail.close-tail.open),current=y(tail.close)
     path([[0,current],[right,current]],c+'b0',1,true)
     rect(right,current-10,w-right-2,20,c)
     text(num(tail.close),(w+right)/2,current,onPrice,'center')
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
       if(!intraday)text('开 '+num(b.open)+'   高 '+num(b.high)+'   低 '+num(b.low)+'   收 '+num(b.close)+'   量 '+b.volume.toLocaleString(),10,15,fg)
     }else if(ma){
       text('MA',12,16,fg);text('20   '+num(b.ma[0]),48,16,accent);text('60   '+num(b.ma[1]),159,16,ref)
     }
     if(intraday){
       const values=line?'价格 '+num(b.close)+'   均价 '+num(b.average)+'   累计 '+b.cumulative.toLocaleString():
         '开 '+num(b.open)+'   高 '+num(b.high)+'   低 '+num(b.low)+'   收 '+num(b.close)
       text(b.date+'   '+values+'   量 '+(b.volume?.toLocaleString()??'—'),10,15,fg)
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
 function minutes(c){
   const {s,v,q,pop,fmt}=c
   const labels=['分时','1 分','5 分','15 分']
   c.dialog(html(s.name)+'　'+s.code+'　<span class="dim">日内行情</span>',`<div class="minuteDesk">
     <div class="controls">${labels.map((x,i)=>`<button data-period="${[0,1,5,15][i]}">${x}</button>`).join('')}
     <em></em><small class="minuteMeta"></small><i></i><button class="local">粘贴 CSV</button><button class="reload accent">刷新</button></div>
     <div class="minuteInput" hidden><p>本机临时查看 · 一只股票、一个交易日，UTC+8 分钟结束时间，股数。首行和示例</p>
     <textarea rows="4" placeholder="code,time,open,high,low,close,volume&#10;${s.code},2026-05-19 09:31,10,11,9,10,200"></textarea>
     <button class="apply primary">载入分钟数据</button></div>
     <div class="graph"><canvas aria-label="日内行情，移动查看量价，滚轮缩放"></canvas></div>
     <div class="minuteStatus" role="status"></div>
     <div class="scrub"><button class="play accent">回放</button><button class="prev" aria-label="前一根">‹</button>
     <input type="range" min="1" max="1" value="1" aria-label="日内回放进度"><button class="next" aria-label="后一根">›</button>
     <b></b><button class="end">到末尾</button></div></div>`)
   const scope=q('.minuteDesk'),node=x=>scope.querySelector(x),slider=node('input'),cache={}
   let period=0,series=[],packet,dispose,play,seq=0,count=380,offset=0,deadline
   const current=()=>scope.isConnected&&pop.open&&c.active()&&v.code===s.code&&v.page==='盯盘'&&!v.cut
   const status=x=>node('.minuteStatus').textContent=x
   const stop=()=>{clearInterval(play);play=null;node('.play').textContent='回放'}
   function draw(){
     dispose?.()
     const bars=series.slice(0,Number(slider.value))
     if(!bars.length)return
     const move=n=>offset=Math.max(0,Math.min(n,bars.length-count))
     const zoom=step=>{count=Math.max(12,Math.min(bars.length,count)+step);move(offset);draw()}
     node('.scrub b').textContent=bars.at(-1).date+'　'+fmt(bars.at(-1).close,3)
     dispose=mount(node('.graph'),{bars,count,offset,move,zoom,line:!period,volume:true,intraday:true})
   }
   function step(n){
     if(!series.length)return
     slider.value=String(Math.max(1,Math.min(n,series.length)))
     offset=0;draw()
     if(n>=series.length)stop()
   }
   function show(message=''){
     node('.scrub').hidden=false
     series=packet?InvestMarket.intraday(packet,period):[]
     const meta=node('.minuteMeta')
     meta.textContent=packet?packet.source+' · '+packet.day+(packet.half?' 半日市':'')+' · '+(packet.approx?'约数':'股'):''
     slider.max=String(series.length||1)
     for(const el of scope.querySelectorAll('.scrub button,.scrub input'))el.disabled=!series.length
     node('.graph').hidden=!series.length
     if(!series.length){status(message||'缺少完整周期，未合成 K 线。');node('.scrub b').textContent='';return}
     const info=period?'分钟末标记 · 不含独立开盘竞价 · 缺分钟不合成':'白线为价格 · 金线为累计成交额与股数计算的均价（如有）'
     status(message||info+'　/　UTC+8 · '+(packet.source==='CSV'?'本地临时数据':'按需刷新 · 延迟未知'))
     step(series.length)
   }
   async function load(n,fresh=false,csv){
     stop();dispose?.();clearTimeout(deadline)
     period=n;count=380
     const id=++seq,kind=n?'bars':'line'
     for(const el of scope.querySelectorAll('[data-period]'))el.classList.toggle('active',Number(el.dataset.period)===n)
     packet=cache[kind]
     if(!fresh&&packet){show();return}
     node('.scrub').hidden=true
     node('.graph').hidden=true
     node('.minuteMeta').textContent=''
     status('正在读取 '+(n?'分钟 K 线':'分时量价')+'…')
     try{
       const timeout=new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('分钟查询超时。')),14000)})
       const result=await Promise.race([api('investMinutes',{scene:'invest',code:s.code,kind,csv},c.zone),timeout])
       if(!current()||id!==seq||result.code!==s.code||result.kind!==kind)return
       if(packet&&csv===undefined&&packet.source!=='CSV'&&result.rows.at(-1).at<packet.rows.at(-1).at)throw Error('来源时间倒退。')
       cache[kind]=packet=result
       node('.minuteInput').hidden=true
       show()
     }catch(e){if(current()&&id===seq)show(e.message+(packet?'　沿用窗口缓存。':''))}
     finally{if(id===seq){clearTimeout(deadline);node('.scrub').hidden=false}}
   }
   for(const el of scope.querySelectorAll('[data-period]'))el.onclick=()=>load(Number(el.dataset.period))
   node('.reload').onclick=()=>load(period,true)
   node('.local').onclick=()=>{stop();node('.minuteInput').hidden=!node('.minuteInput').hidden}
   node('.apply').onclick=()=>load(period||1,true,node('textarea').value)
   slider.oninput=()=>{stop();step(+slider.value)}
   node('.prev').onclick=()=>{stop();step(+slider.value-1)}
   node('.next').onclick=()=>{stop();step(+slider.value+1)}
   node('.end').onclick=()=>step(series.length)
   node('.play').onclick=()=>{
     if(play)return stop()
     if(+slider.value===series.length)step(1)
     node('.play').textContent='暂停'
     play=setInterval(()=>current()?step(+slider.value+1):stop(),650)
   }
   pop.addEventListener('close',()=>{seq++;clearTimeout(deadline);stop();dispose?.()},{once:true})
   load(0)
 }
 return {mount,minutes}
})()
