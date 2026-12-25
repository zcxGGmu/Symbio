// Mounted only in a disposable headless DSH profile. No model-supplied paths.
'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
module.exports={
 name:'symbio-pages',inject:['tools','attachments','llm'],
 apply(ctx,{count}){
   const file=name=>path.join(process.env.DSH_HOME,'..',name)
   let ids=[]
   ctx.tools.register({
     name:'symbio_pages',host:'independent',
     description:'一次加载用户已授权的全部论文原页图像，按附件顺序阅读。不接收参数。只调用一次。',
     parameters:{type:'object',properties:{},additionalProperties:false},
     output:{schema:{type:'string'},render:(_,value)=>JSON.parse(value).flatMap((attachment,i)=>[
       {type:'text',text:'附件 '+(i+1)},{type:'image',attachment}
     ])},
     async execute(){
       const refs=[]
       for(let i=1;i<=count;i++){
         const name='page-'+i+'.jpg'
         refs.push(await ctx.get('attachments').saveImage({data:await fs.readFile(file(name)),mediaType:'image/jpeg',name}))
       }
       ids=refs.map(r=>r.attachmentId)
       return JSON.stringify(refs)
     }
   })
   // An invocation alone does not prove the next model request included images.
   ctx.on('llm/stream',async function*(options,next){
     const seen=options.messages.flatMap(m=>m.role==='tool'&&Array.isArray(m.content)?
       m.content.filter(b=>b.type==='image').map(b=>b.attachment.attachmentId):[])
     if(ids.length===count&&ids.every((id,i)=>id===seen[i])){
       await fs.writeFile(file('attached.json'),JSON.stringify({count,model:options.model,provider:options.provider}))
     }
     yield* next()
   })
 }
}
