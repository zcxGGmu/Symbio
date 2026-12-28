// Read-only viewer for exported storyboards. It only receives approved text and art.
function reviewPlayer(data){
 const get=id=>document.getElementById(id)
 const two=x=>('0'+Math.floor(x)).slice(-2)
 const chapters=get('chapters'),range=get('seek'),frame=get('frame')
 let time=0,timer,last,key=''
 const imgs=[get('a'),get('b')]
 const ctx=frame.getContext('2d')
 function draw(){
 const t=Math.min(time,299.99)
 const cue=data.frames.find(f=>t>=f.start&&t<f.end)
 const k=cue.pic%12,c=cue.pic>=12?2:4,r=cue.pic>=12?2:3,img=imgs[+(c===2)]
 const zoom=1+t%10*(cue.punch?.023:.009)
 const w=img.naturalWidth/c,h=img.naturalHeight/r
 const sw=Math.min(w,h*16/9)/zoom,sh=sw*9/16
 if(w)ctx.drawImage(img,k%c*w+(w-sw)/2,Math.floor(k/c)*h+(h-sh)/2,sw,sh,0,0,1280,720)
 const heading=get('heading')
 heading.hidden=!cue.punch&&!(cue.j===0&&t%10<5)
 heading.textContent=cue.punch?data.subject:cue.i===0?data.short:cue.name
 get('line').textContent=cue.line
 get('line').className=cue.caption?'big':''
 range.value=time
 get('clock').textContent=two(time/60)+':'+two(time%60)+' / 05:00'
 if(key!==cue.name){chapters.selectedIndex=cue.i;key=cue.name}
 }
 function pause(){clearInterval(timer);timer=0;get('toggle').textContent='播放'}
 get('toggle').onclick=()=>{
 if(timer)return pause()
 if(time>=300)time=0
 last=performance.now();get('toggle').textContent='暂停'
 timer=setInterval(()=>{const now=performance.now();time=Math.min(300,time+(now-last)/1000);last=now;draw();if(time>=300)pause()},40)
 }
 chapters.onchange=()=>{time=chapters.selectedIndex*60;draw()}
 range.oninput=()=>{time=+range.value;draw()}
 window.onkeydown=e=>{if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();get('toggle').click()}}
 for(const img of imgs)img.onload=draw
 draw()
}
function reviewHTML(){
 const cuts=[...new Set([...Array.from({length:31},(_,i)=>i*10),...[...revision().edits,...(s.extra||[])].flatMap(e=>[e.start,e.end])])].sort((a,b)=>a-b)
 const frames=cuts.slice(0,-1).map((start,i)=>({start,end:cuts[i+1],...atTime(start)}))
 const payload=JSON.stringify({frames,subject:s.project.name,short:s.project.short}).replaceAll('<','\\u003c')
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
 <title>${H(s.title)} · 分镜评审</title><style>
 *{box-sizing:border-box}body{margin:0 auto;padding:24px;max-width:1050px;font:14px/1.6 system-ui;background:#10171d;color:white}
 header,footer{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin:14px 0}small,p{color:#b3c3c8}h1{font-size:22px;margin:0 auto 0 0}
 main{position:relative;border-radius:12px;overflow:hidden;container-type:inline-size;background:#03070c}
 canvas{width:100%;display:block;filter:${s.look==='黑白影像'?'grayscale(1)':s.look==='明亮自然'?'brightness(1.18)':'none'}}
 #heading{position:absolute;inset:0;padding:18% 8%;background:linear-gradient(90deg,#041222cd,transparent);font-size:5cqw;font-weight:700}
 #line{position:absolute;bottom:7%;left:50%;transform:translateX(-50%);background:#0412229e;padding:4px 10px;width:max-content;max-width:88%;font-size:2.35cqw;text-align:center}#line.big{font-size:3.3cqw}
 button,select{background:#057a69;border:0;padding:9px 18px;border-radius:8px;color:white;cursor:pointer}select{background:#23333c}
 input{flex:1;min-width:100px;accent-color:#20bd9c}p{white-space:pre-line;overflow-wrap:anywhere}
 </style></head><body><small>SYMBIO　/　动态分镜评审　·　无声版　·　Demo v${s.approved}</small>
 <header><h1>${H(s.title)}</h1><select aria-label="跳转章节" id="chapters">${s.chapters.map((c,i)=>`<option>${stamp(i)}　${H(c.title)}</option>`).join('')}</select></header>
 <main><canvas width="1280" height="720" id="frame"></canvas><div id="heading"></div><div id="line"></div></main>
 <footer><button id="toggle">播放</button><input type="range" min="0" max="300" step="0.1" aria-label="时间轴" id="seek"><span id="clock"></span></footer>
 <p>${H(s.intros[s.platform])}</p><img hidden id="a" src="${artFiles[0]}"><img hidden id="b" src="${artFiles[1]}">
 <script>(${reviewPlayer.toString()})(${payload})<\/script></body></html>`
}
A.reviewExport=()=>download('symbio-storyboard.html',reviewHTML(),'text/html;charset=utf-8')
