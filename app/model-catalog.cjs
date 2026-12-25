// One disposable DSH host, no user turn. Only the installed adapter resolves credentials.
'use strict'
const fs=require('node:fs')
const {setTimeout:delay}=require('node:timers/promises')
module.exports={
 name:'symbio-model-catalog',inject:['llm'],
 apply(ctx,config){
   setImmediate(async()=>{
     const signal=AbortSignal.timeout(16000)
     let result={error:true}
     for(let attempt=0;attempt<8;attempt++){
       try{
         const models=await ctx.llm.discoverModels('llm-pi-ai',config,signal)
         result={ids:models.slice(0,1000).map(m=>m.id)}
         break
       }catch(e){
         // The credentials plugin may still be mounting. Never retry HTTP failures.
         if(e?.code!=='MISSING_CREDENTIAL')break
         await delay(250)
       }
     }
     fs.writeFileSync('catalog.json',JSON.stringify(result),{flag:'wx',mode:0o600})
     process.exit(0)
   })
 }
}
