'use strict'
// An unregistered reader keeps the existing task board and native session.
const BookDesk=(()=>{
 const host=document.getElementById('books')
 let mount,controller,shown=false,custom=false
 function register(render){
   if(mount||typeof render!=='function')throw Error('阅读工作台注册无效或重复。')
   mount=render
 }
 function route(where){
   if(controller){
     controller.abort()
     controller=null
     host.replaceChildren()
   }
   const reading=scene==='read'&&where==='home'
   if(!reading)custom=false
   shown=reading&&!!mount&&!custom
   host.hidden=!shown
 }
 function open(){
   controller=new AbortController()
   const {signal}=controller
   mount({host,practice,signal,components:()=>{if(!signal.aborted)components()}})
 }
 function components(){if(shown&&!busy&&leave()){custom=true;home()}}
 function back(){if(scene==='read'&&!busy&&leave()){custom=false;home()}}
 return {register,route,open,components,back,active:()=>shown,available:()=>!!mount}
})()
