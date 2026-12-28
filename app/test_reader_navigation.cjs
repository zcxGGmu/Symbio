'use strict'
// The real desktop bridge and BookDesk route a synthetic reader. No HTTP or disk data.
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const vm=require('node:vm')
const listeners={},nodes={},calls=[],prompts=[],mounts=[]
const caret={value:'只写了一半',selectionStart:2}
let state='ready',allow=false,clicks=0,settings=0,delay,board='ready',flush
function node(id){
 return nodes[id]??={
   value:'',open:false,showModal(){this.open=true},close(){this.open=false},
   replaceChildren(){},contains:el=>id==='books'&&el===caret,
   addEventListener(){},insertAdjacentHTML(){},classList:{toggle(){}},querySelector:()=>null
 }
}
const document={
 activeElement:caret,documentElement:{classList:{contains:()=>false}},
 getElementById:node,querySelectorAll:()=>[],
 querySelector:()=>null,addEventListener:(name,handler)=>listeners[name]=handler
}
const snapshot=practice=>({practice,scenes:{read:{name:'阅读'},invest:{name:'投资'}},memories:[],
 runtime:{},tasks:[],kinds:['经验'],today:'2026-12-27'})
const confirm=message=>{prompts.push(message);return allow}
const idle={active:()=>false}
const env=vm.createContext({
 document,window:{confirm},confirm,AbortController,addEventListener(){},icon(){},setTimeout(){},clearTimeout(){},
 Settings:{get(){},initial:()=>[],isOpen:()=>false,open(){settings++}},
 Chat:{initial:()=>'read',running:()=>false,hasDraft:()=>false},
 KnowledgeEditor:{flush:()=>true,atRisk:()=>false},KnowledgeOrganize:{flush:()=>true},
 Review:{...idle,prepareExit:()=>true,scopeInput:()=>''},Maker:idle,Invest:{...idle,closeState:()=>'ready'},
 Board:{prepareExit:()=>flush?flush():board,shortcut(name){
   assert.equal(name,clicks?'layout':'catalog')
   clicks++
 }},fetch:()=>new Promise(()=>{}),
 snapshot,request:async(op,body,zone)=>{
   calls.push([op,zone])
   if(op==='state'){if(delay)await delay;return snapshot(zone)}
   if(op==='propose')return {}
   assert.equal(op,'backup')
   return {count:1,path:'合成备份'}
 }
})
const run=code=>vm.runInContext(code,env)
for(const file of ['./books/entry.js','./app.js'])run(readFileSync(require.resolve(file),'utf8'))
const desk=run('BookDesk'),desktop=env.window.SymbioDesktop
desk.register(ctx=>{mounts.push(ctx);return {closeState:()=>state}})
run(`api=request; S=snapshot(false); scene='read'
 home=()=>{dirty=false;view='home';BookDesk.route(view);if(BookDesk.active())BookDesk.open()}
 home()`)
async function test(){
 const original=mounts[0]
 function unchanged(){
   assert(desk.active()&&!original.signal.aborted)
   assert.equal(mounts.length,1)
   assert(run("scene==='read'&&!practice&&!S.practice&&!pending&&!backingUp"))
   assert.equal(document.activeElement,caret)
   assert.equal(caret.value,'只写了一半')
   assert.equal(caret.selectionStart,2)
 }
 state='draft'
 // A pointer on the scene rail must not steal focus before the confirm dialog.
 const down={button:0,target:{closest:()=>true},preventDefault(){this.kept=true}}
 listeners.mousedown(down)
 if(!down.kept)document.activeElement=null
 unchanged()
 for(const action of ['home','back','scene','rules','mail','grow','help','new','open','zone','example','fill','toScene']){
   prompts.length=0
   await run("doAction('"+action+"','invest')")
   unchanged()
   assert.equal(prompts.length,1,action)
   // The practice book can keep drafts in memory between visits. Other forms cannot.
   assert.match(prompts[0],/未保存.*可能丢失/)
 }
 for(const name of ['invest','read','home','new','catalog','layout','zone','backup']){
   prompts.length=0
   await desktop.perform(name)
   unchanged()
   assert.equal(prompts.length,1,name)
 }
 assert.equal(clicks,0)
 assert(!calls.some(([op])=>op==='backup'))
 assert.equal(await desktop.closeState(),'draft')
 await desktop.perform('settings')
 assert.equal(settings,1)
 unchanged()
 await desktop.perform('addmem')
 node('mtopic').value='主题';node('mscene').value='invest'
 await node('ok').onclick()
 assert(calls.some(([op])=>op==='propose'))
 unchanged()
 state='saving'
 prompts.length=0
 calls.length=0
 for(const name of ['home','invest','new','zone','backup','layout'])await desktop.perform(name)
 assert.equal(await desktop.closeState(),'saving')
 assert.equal(calls.length,0)
 assert.equal(prompts.length,0)
 assert.match(node('notice').textContent,/保存/)
 unchanged()
 // An edit or a progress write can start while the state request is in flight.
 for(const next of ['draft','saving']){
   let release
   delay=new Promise(resolve=>release=resolve)
   state='ready'
   const switchZone=desktop.perform('zone')
   assert.equal(await desktop.closeState(),'busy')
   assert(run('!practice&&!S.practice'))
   state=next
   release()
   await switchZone
   unchanged()
 }
 // A failed state fetch must not change the zone or discard the mounted reader.
 delay=Promise.reject(Error('模拟切区失败'))
 state='ready'
 await desktop.perform('zone')
 assert.match(node('notice').textContent,/模拟切区失败/)
 unchanged()
 delay=null
 // A settings backup can begin after the navigation request was issued.
 let release
 delay=new Promise(resolve=>release=resolve)
 const changing=desktop.perform('zone')
 run('backingUp=true')
 release()
 await changing
 assert.match(node('notice').textContent,/备份/)
 run('backingUp=false')
 delay=null
 unchanged()
 flush=()=>{state='saving';return 'ready'}
 state='ready'
 assert.equal(await desktop.closeState(),'saving')
 state='ready'
 await assert.rejects(run('createBackup()'),/保存/)
 assert(!calls.some(([op])=>op==='backup'))
 unchanged()
 flush=null
 state='draft';allow=true
 assert.equal((await run('createBackup()')).count,1)
 assert.deepEqual(calls.at(-1),['backup',false])
 unchanged()
 prompts.length=0
 await desktop.perform('zone')
 assert(original.signal.aborted&&mounts[1].practice)
 assert(run('practice&&S.practice'))
 assert.equal(prompts.length,1)
 prompts.length=0
 await desktop.perform('catalog')
 assert.equal(prompts.length,1)
 assert.equal(clicks,1)
 assert(!desk.active())
 assert.equal(await desktop.closeState(),'ready')
 board='draft'
 assert.equal(await desktop.closeState(),'draft')
 board='saving'
 assert.equal(await desktop.closeState(),'saving')
 board='ready'
 run("dirty=true;view='edit'")
 allow=false
 await desktop.perform('invest')
 assert(run("scene==='read'&&dirty"))
 run('dirty=false')
 await desktop.perform('invest')
 assert(run("scene==='invest'"))
 let here='draft',other='ready',on=true
 env.Invest.active=()=>on
 env.Invest.closeState=scope=>scope==='window'&&other!=='ready'?other:here
 env.Invest.components=()=>{if(run('leaveWorkspace()'))on=false}
 state='ready'
 for(const action of ['home','zone','catalog','layout','read','backup']){
   prompts.length=0
   await desktop.perform(action)
   assert.equal(prompts.length,1,action)
   assert(run("practice&&scene==='invest'")&&on)
   assert.equal(clicks,1)
 }
 assert.equal(await desktop.closeState(),'draft')
 here='ready';other='busy'
 assert.equal(await desktop.closeState(),'busy')
 other='draft'
 assert.equal(await desktop.closeState(),'draft')
 other='ready'
 flush=()=>{here='busy';return 'ready'}
 await assert.rejects(run('createBackup()'),/投资/)
 here='ready'
 assert.equal(await desktop.closeState(),'busy')
 here='ready';flush=null
 delay=new Promise(resolve=>release=resolve)
 const late=desktop.perform('zone')
 here='draft';release();await late
 assert(run("practice&&scene==='invest'"))
 allow=true;delay=null
 await desktop.perform('layout')
 assert(!on);assert.equal(clicks,2)
 console.log('OK: investment, reading drafts, writes, navigation, zone changes, settings, backups, component canvas and desktop close')
}
test().catch(error=>{console.error(error);process.exitCode=1})
