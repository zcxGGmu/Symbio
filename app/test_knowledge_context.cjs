'use strict'
// Run the actual Cordis listeners with an in-memory channel and the native event shapes.
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const bridge=fs.readFileSync(require.resolve('./symbio-web.cjs'),'utf8')
const answers=new Map(),pins=[],requests=[]
const virtualFS={readFileSync:()=>'',promises:{
 async readFile(file){return answers.get(file)},
 async unlink(file){answers.delete(file)}
}}
function install(scene){
 const events={}
 const ctx={on(name,fn){events[name]=fn},webServer:{tapIndex(){return ()=>{}}}}
 const process={env:{SYMBIO_CHANNEL:'test-channel'},stdout:{write(line){
   const [event,agent,id,nonce]=line.trim().split(' ')
   if(event==='SYMBIO_PIN')pins.push(id)
   if(event==='SYMBIO_CONTEXT'){
     requests.push([agent,id])
     answers.set(path.join('test-channel','reading-'+nonce+'.json'),JSON.stringify(id==='empty'?null:id==='art'?{region:{caption:'图 2'},imageRequest:'private'}:{selection:id}))
   }
 }}}
 const vision={request:async(args,exec)=>{
   assert.equal(exec.agent.id,'primary')
   assert.equal(args.action,'_region')
   assert.equal(args.token,'private')
   return JSON.stringify({observation:{local:'encoder'}})
 }}
 const env={module:{},__dirname,require:n=>n==='node:fs'?virtualFS:n==='./knowledge-tool.cjs'?vision:require(n),process,setInterval,clearInterval}
 vm.runInNewContext(bridge,env)
 const dispose=env.module.exports.apply(ctx,{scene,focus:'primary'})
 return {events,dispose}
}
async function verify(){
 const other=install('review')
 assert.equal(other.events['agent/pre-step'],undefined)
 other.dispose()
 const {events,dispose}=install('knowledge')
 const user=id=>({source:{kind:'user'},id})
 const a=user('one'),b=user('two'),tool={source:{kind:'tool'}}
 const step=(messages,id='primary',aborted=false)=>events['agent/pre-step'](
   {agent:{id},signal:{aborted}},async()=>({messages}))
 for(const message of [a,tool,b])events['agent/inbox/inserted']({agent:{id:'primary'},message})
 assert.deepEqual(pins,['one','two'])
 assert.equal((await step([tool])).messages.length,1)
 await step([a],'other')
 await step([b],'primary',true)
 assert.equal(requests.length,0)
 const result=(await step([a,b])).messages
 assert.equal(result.length,4)
 assert.equal(result[0],a)
 assert.equal(result[2],b)
 assert.equal(result[1].role,'user')
 assert.equal(result[1].source.kind,'symbio-reading')
 assert.match(result[1].content[0].text,/"selection":"one"/)
 assert.match(result[3].content[0].text,/"selection":"two"/)
 assert.match((await step([user('empty')])).messages[1].content[0].text,/无关联/)
 assert.equal(answers.size,0)
 assert.deepEqual(requests,[['primary','one'],['primary','two'],['primary','empty']])
 const figure=(await step([user('art')])).messages[1].content[0].text
 assert.match(figure,/encoder/)
 assert.doesNotMatch(figure,/private|imageRequest|base64/)
 dispose()
 console.log('OK: DSH visual observation and user-only context, queued questions, isolated sessions, cleared selection and channel cleanup')
}
verify().catch(err=>{console.error(err);process.exitCode=1})
