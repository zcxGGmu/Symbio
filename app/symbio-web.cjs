// Local Cordis extension for the installed DSH Web host. Never receives model credentials.
'use strict'
const fs=require('node:fs')
const path=require('node:path')
module.exports={
 name:'symbio-board',inject:['webServer'],
 apply(ctx,config){
   const active=new Set()
   let primary=config.focus
   ctx.on('agent/status',({agent,status})=>{
     if(status==='running'){
       if(config.scene==='knowledge'&&(!primary||primary===agent.id)){
         primary=agent.id
         process.stdout.write('SYMBIO_SESSION '+primary+'\n')
       }
       active.add(agent.id)
     }
     else active.delete(agent.id)
     process.stdout.write('SYMBIO_BUSY '+active.size+'\n')
   })
   ctx.on('agent/disposed',({agent})=>{
     if(active.delete(agent.id))process.stdout.write('SYMBIO_BUSY '+active.size+'\n')
   })
   const client=fs.readFileSync(path.join(__dirname,'frame-bridge.js'),'utf8')
   const release=ctx.webServer.tapIndex(html=>{
     const view=config.scene==='knowledge'&&primary?{...config,focus:primary,existing:[primary]}:config
     const head='<script>('+client+')('+JSON.stringify(view).replace(/</g,'\\u003c')+')</script>'
     return html.replace(/<head(?:\s[^>]*)?>/i,m=>m+head)
   })
   const parent=process.ppid
   const check=setInterval(()=>{if(parent!==process.ppid)process.kill(process.pid,'SIGTERM')},5000)
   check.unref()
   return ()=>{clearInterval(check);release?.()}
 }
}
