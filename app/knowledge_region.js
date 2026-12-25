'use strict'
// Rectangles stay in image space. A cropped report illustration also knows its
// original PDF page, so the model can see the legend and labels outside its band.
const KnowledgeRegion=(()=>{
 const sources=new WeakMap()
 const clamp=n=>Math.max(0,Math.min(1,n))
 function box(rect,a,b,band=[0,1]){
   const y=value=>band[0]+clamp((value-rect.top)/rect.height)*(band[1]-band[0])
   const x=value=>clamp((value-rect.left)/rect.width)
   return [x(Math.min(a.x,b.x)),y(Math.min(a.y,b.y)),x(Math.max(a.x,b.x)),y(Math.max(a.y,b.y))]
 }
 function paint(source,bounds,overview){
   const [l,t,r,b]=overview?[0,0,1,1]:bounds
   const w=source.naturalWidth,h=source.naturalHeight
   const width=(r-l)*w,height=(b-t)*h
   if(width<2||height<2)throw Error('选区太小，请重新框选。')
   const canvas=document.createElement('canvas')
   let edge=Math.min(overview?2200:1600,Math.max(width,height)*(overview?1:3))
   for(let attempt=0;attempt<5;attempt++){
     const ratio=edge/Math.max(width,height)
     canvas.width=Math.max(1,Math.round(width*ratio))
     canvas.height=Math.max(1,Math.round(height*ratio))
     const c=canvas.getContext('2d'),W=canvas.width,H=canvas.height
     c.fillStyle='#fff';c.fillRect(0,0,W,H)
     c.imageSmoothingQuality='high'
     c.drawImage(source,l*w,t*h,width,height,0,0,W,H)
     if(overview){
       const [x,y,right,bottom]=bounds
       for(const [color,size] of [['white',6],['#d91a72',3]]){
         c.lineWidth=size;c.strokeStyle=color
         c.strokeRect(x*W-3,y*H-3,(right-x)*W+6,(bottom-y)*H+6)
       }
     }
     const jpeg=canvas.toDataURL('image/jpeg',.93)
     if(jpeg.startsWith('data:image/jpeg;base64,')&&jpeg.length<2500000)return jpeg
     edge*=.76
   }
   throw Error('原图过大，请换一张图重试。')
 }
 function illustrations(body,v,load){
   const hint='拖动框选局部，直接向 DSH 提问'
   function attach(img,params){
     const open=document.createElement('button')
     open.className='kd-art-load'
     open.textContent='加载配图 · '+(img.alt||'原文图片')
     img.replaceWith(open)
     open.onclick=async e=>{
       e.preventDefault();e.stopPropagation()
       open.disabled=true;open.textContent='正在读取配图…'
       try{
         img.src=(await load(params)).image
         await img.decode()
         img.className='kd-inline-art';img.title=hint
         if(open.isConnected)open.replaceWith(img)
       }catch(err){open.textContent='重试加载 · '+(img.alt||'配图');open.disabled=false;toast(err.message)}
     }
   }
   if(v.origin?.reader==='HTML'){
     function place(pictures){
       pictures.forEach(({unit,alt,url},index)=>{
         const el=body.querySelector('#kdUnit'+unit)
         if(!el)return
         const img=new Image()
         img.alt=alt||new URL(url).hostname
         el.append(img);attach(img,{index})
       })
     }
     if(v.origin.illustrations)place(v.origin.illustrations)
     else{
       const b=document.createElement('button')
       b.className='kd-art-load';b.textContent='核对原站配图'
       b.onclick=async()=>{
         b.disabled=true
         try{
           const {pictures}=await load({})
           if(!body.isConnected)return
           place(pictures);b.remove()
           toast(pictures.length?'已定位 '+pictures.length+' 张配图。':'未找到可用配图。')
         }catch(err){b.disabled=false;toast(err.message)}
       }
       body.prepend(b)
     }
   }else if(v.body&&/!\[.*?\](?:\(|\[)|<img\s/i.test(v.body)){
     const lookup=src=>{
       if(!src||/^(?:data|javascript|file|blob):/i.test(src))return null
       try{
         const url=new URL(src,v.url||undefined)
         if(url.protocol==='https:'&&!url.username&&!url.password)return {external:url.href,src}
       }catch{}
       return null
     }
     const container=document.createElement('div')
     container.className='kr-reading'
     const {images}=KnowledgeRepo.markdown(container,v.body,lookup,()=>{})
     if(!images.length)return
     body.replaceChildren(container)
     for(const {el,target} of images){
       if(!target){el.replaceWith(document.createTextNode(el.alt+'（无可用图片地址）'));continue}
       attach(el,{src:target.src})
     }
   }
 }
 function create({choose,available}){
   let drag,mark,outline,observer,blocked
   function draw(){
     const m=drag||mark
     if(!m||!outline)return
     const r=m.el.getBoundingClientRect()
     const [l,t,right,b]=box(r,m.a,m.b)
     const left=r.left+l*r.width,top=r.top+t*r.height
     const width=(right-l)*r.width,height=(b-t)*r.height
     const page=$('knPage').getBoundingClientRect()
     const clip=m.el.closest('#kdRaster')?.getBoundingClientRect()||page
     const inset=[Math.max(0,Math.max(page.top,clip.top)-top),Math.max(0,left+width-Math.min(page.right,clip.right)),
       Math.max(0,top+height-Math.min(page.bottom,clip.bottom)),Math.max(0,Math.max(page.left,clip.left)-left)]
     Object.assign(outline.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px',
       clipPath:'inset('+inset.map(n=>n+'px').join(' ')+')'})
   }
   function reposition(){
     if(!mark)return
     const rect=mark.el.getBoundingClientRect(),[l,t,r,b]=mark.relative
     mark.a={x:rect.left+l*rect.width,y:rect.top+t*rect.height}
     mark.b={x:rect.left+r*rect.width,y:rect.top+b*rect.height}
     draw()
   }
   function clear(){
     drag=mark=null
     if(!outline)return
     observer.disconnect()
     document.removeEventListener('scroll',reposition,true)
     window.removeEventListener('resize',reposition)
     outline.remove();outline=null
   }
   function begin(e){
     blocked=null
     if(e.button!==0||!available()||!e.target.matches?.('#knBody img,#knBody canvas'))return false
     const el=e.target,meta=sources.get(el)||{},img=meta.img||el
     if(!img.naturalWidth||!img.naturalHeight)return false
     e.preventDefault()
     document.getSelection()?.removeAllRanges()
     clear()
     const a={x:e.clientX,y:e.clientY}
     drag={el,img,meta,a,b:a,id:e.pointerId}
     el.setPointerCapture(e.pointerId)
     outline=document.createElement('div')
     outline.className='kd-region'
     $('kn').append(outline)
     observer=new ResizeObserver(reposition)
     observer.observe(el);observer.observe($('knBody'));observer.observe($('knPage'))
     document.addEventListener('scroll',reposition,true)
     window.addEventListener('resize',reposition)
     return true
   }
   function move(e){
     if(!drag||e.pointerId!==drag.id)return
     drag.b={x:e.clientX,y:e.clientY};draw()
   }
   function finish(e){
     if(!drag||drag.id!==e.pointerId)return false
     move(e)
     const {el,img,a,b,meta}=drag,rect=el.getBoundingClientRect()
     const relative=box(rect,a,b)
     if(e.type==='pointercancel'||!el.isConnected||!available()||
         (relative[2]-relative[0])*rect.width<6||(relative[3]-relative[1])*rect.height<6){
       clear();return true
     }
     blocked=el
     const bounds=box(rect,a,b,meta.band)
     try{
       const frames=[paint(img,bounds,true),paint(img,bounds,false)]
       const words=el.closest('section[id^="kdUnit"]')
       const page=meta.page||Number(el.dataset.page)||undefined
       const unit=words?Number(words.id.slice(6)):undefined
       const caption=(meta.label||img.alt||'插图').slice(0,180)
       const region={key:crypto.randomUUID(),box:bounds,page,unit,caption,part:Number(el.dataset.part)||undefined,asset:Number(el.dataset.file)||undefined,
         source:meta.source,version:meta.version}
       mark={...drag,relative};drag=null
       choose({region,frames,label:page?'第 '+page+' 页':'图像局部'})
       reposition()
     }catch(err){
       clear()
       toast(err.name==='SecurityError'?'当前图片无法安全取样，请使用已加载的配图。':err.message)
     }
     return true
   }
   function click(e){
     if(!blocked)return
     if(e.target===blocked){e.preventDefault();e.stopImmediatePropagation()}
     blocked=null
   }
   function locate(){
     if(!mark?.el.isConnected)return
     const pane=mark.el.closest('#kdRaster')
     if(!pane){
       mark.el.scrollIntoView({block:'center',inline:'center'})
       reposition()
       const p=$('knPage').getBoundingClientRect()
       $('knPage').scrollBy(0,(mark.a.y+mark.b.y-p.top-p.bottom)/2)
     }
     else pane.closest('#knBody').scrollIntoView({block:'start'})
     if(pane){
       reposition()
       const p=pane.getBoundingClientRect()
       pane.scrollBy((mark.a.x+mark.b.x-p.left-p.right)/2,(mark.a.y+mark.b.y-p.top-p.bottom)/2)
     }
   }
   return {begin,move,finish,click,clear,locate}
 }
 return {create,box,illustrations,bind:(el,meta)=>sources.set(el,meta)}
})()
