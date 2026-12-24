'use strict'
// [component, column, row, width, height]. No DOM access so pointer and keyboard
// operations have identical collision handling and can be regression tested.
const Grid=(()=>{
 const minW=k=>['native','work','classic'].includes(k)?4:3
 const minH=k=>['native','classic'].includes(k)?6:3
 const clamp=(n,l,r)=>Math.max(l,Math.min(r,Math.round(n)))
 const overlap=([,x,y,w,h],[,a,b,c,d])=>x<a+c&&a<x+w&&y<b+d&&b<y+h
 const copy=list=>list.map(r=>r.slice())
 const order=list=>list.map(([k,,,w,h],i)=>[k,0,i,12,h])
 const sequence=(a,b)=>a[2]-b[2]||a[1]-b[1]
 function place(list,row){
   const [k,,,w,h]=row
   for(let y=0;y<=400;y++)for(let x=0;x<=12-w;x++){
     const a=[k,x,y,w,h]
     if(!list.some(b=>overlap(a,b)))return a
   }
   throw Error('需要先整理一下布局。')
 }
 function move(list,k,x,y,w,h,small=false){
   const others=copy(list.filter(r=>r[0]!==k))
   h=clamp(h,minH(k),20)
   if(small){
     others.splice(clamp(y,0,others.length),0,[k,0,0,12,h])
     return order(others)
   }
   w=clamp(w,minW(k),12)
   x=clamp(x,0,12-w);y=clamp(y,0,120)
   const active=[k,x,y,w,h],before=list.find(r=>r[0]===k)
   const hit=others.filter(r=>overlap(active,r))
   const stable=others.filter(r=>!overlap(active,r))
   const result=[active,...stable]
   for(const row of hit.sort(sequence)){
     const swapped=[row[0],before[1],before[2],row[3],row[4]]
     if(swapped[1]+swapped[3]<=12&&!result.some(r=>overlap(swapped,r)))result.push(swapped)
     else result.push(place(result,row))
   }
   return result.sort(sequence)
 }
 function pack(rows){
   const out=[]
   for(const row of copy(rows).sort(sequence))out.push(place(out,row))
   return out
 }
 function add(board,key){
   const native=['native','classic'].includes(key)
   const row=place(board.wide,[key,0,0,native?7:5,native?10:key==='work'?6:5])
   board.wide.push(row)
   board.small=order([...board.small,row])
 }
 function remove(board,key){
   if(board.wide.length<2)throw Error('请保留至少一个组件。')
   board.wide=board.wide.filter(r=>r[0]!==key)
   board.small=order(board.small.filter(r=>r[0]!==key))
 }
 return {move,overlap,add,remove,pack,minW,minH,order,copy,clamp}
})()
if(typeof module!=='undefined')module.exports=Grid
