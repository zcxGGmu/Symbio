'use strict'
// Run the real board against in-memory panes and provider stubs, without a server.
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const vm=require('node:vm')
const tick=()=>new Promise(setImmediate)
const handlers={},nodes={},opens=[],posts=[],slots=[],drafts=[],alerts=[]
const events={addEventListener:(name,fn)=>{handlers[name]=fn}}
const element=()=>({
 ...events,hidden:false,isConnected:true,firstElementChild:{},dataset:{},style:{},
 classList:{toggle(){},add(){},remove(){}},contentWindow:{postMessage:m=>posts.push(m)},
 setAttribute(){},querySelector(){},querySelectorAll:()=>[],scrollIntoView(){},insertAdjacentHTML(){},
 prepend(frame){this.frame=frame},append(slot){slots.push(slot)},remove(){this.isConnected=false}
})
const $=id=>nodes[id]??=element()
const head=()=>$('p-native').firstElementChild.innerHTML
const selected=new Set()
let panel,status={},confirm=true,topic='',draft=false,running=false,popup,prompt='核对内容'
const AiPanel={
 active:(scene,zone)=>selected.has(scene+'/'+zone),
 mount(ctx){assert.equal(ctx.box,$('nativeBox'));panel=ctx;return this.active(ctx.scene,ctx.practice)},
 select(scene,zone,backend){
   if(running)return false
   if(backend==='codex')selected.add(scene+'/'+zone)
   else selected.delete(scene+'/'+zone)
   return true
 },
 insert:(scene,zone,text)=>{drafts.push([scene,zone,text]);return true},
 hide(){panel=null},hasDraft:()=>draft,running:()=>running
}
const env=vm.createContext({
 ...events,$,AiPanel,window:events,document:{...events,body:element(),getElementById:$,
   createElement:element,querySelectorAll:()=>[]},
 setInterval(){},setTimeout(){},clearTimeout(){},matchMedia:()=>events,
 S:{scenes:{}},scene:'read',practice:false,view:'home',busy:false,
 icon(){},html:String,sc:String,toast:m=>alerts.push(m),confirm:()=>confirm,
 modal:(body,label,save)=>{popup={body,label,save}},field:()=>'',select:()=>'',ptr:t=>({id:t.id}),
 getTask:id=>({scene:env.scene,id}),Appearance:{current:()=>({})},Chat:{follow(){}},
 Review:{route(){},active:()=>env.scene==='review',scope:()=>topic,chatOpen:()=>true,toolbar(){},render(){}},
 Daily:{bookmark:()=>()=>{}},Knowledge:{syncReading(){}},
 Invest:{route(){},active:()=>env.scene==='invest',open(){}},
 BookDesk:{route(){},active:()=>false,available:()=>false},Maker:{route(){},active:()=>false},
 async api(op,{scene},practice){
   if(op==='boardOpen')return {wide:[['native',0,0,7,10]]}
   if(op==='nativeStatus')return status
   if(op==='nativeQuote')return {prompt}
   if(op!=='nativeOpen')throw Error(op)
   opens.push([scene,practice])
   return {scene,practice,origin:'local',path:'fake'}
 }
})
const board=vm.runInContext(readFileSync(require.resolve('./board.js'),'utf8')+'\nBoard',env)
async function click(board,k=''){
 handlers.click({target:{closest:()=>({dataset:{board,k}})}})
 await tick()
}
function emit(slot,scene,event,data={}){
 handlers.message({origin:'local',source:slot.frame.contentWindow,data:{type:'symbio-native',scene,event,...data}})
}
async function verify(){
 board.follow('home');await tick()
 assert.deepEqual(opens,[['read',false]])
 const first=slots[0]
 emit(first,'read','ready')
 assert.match(head(),/toCodex/)
 for(status of [{busy:true},{warning:true}]){
   await click('toCodex')
   assert.match(alerts.pop(),/同步/)
   assert.equal(first.hidden,false)
 }
 status={online:true}
 emit(first,'read','draft',{draft:true})
 confirm=false;await click('toCodex')
 assert.equal(first.hidden,false)
 confirm=true;await click('toCodex')
 assert.equal(first.hidden,true)
 assert.doesNotMatch(head(),/toCodex|extract|reload/)
 assert.match(head(),/expand/)
 assert.equal(await board.prepareExit(),'draft')
 emit(first,'read','draft',{draft:false})
 const current=panel
 current.onExtract('文字')
 assert.match(popup.body,/read · Codex/)
 await click('citeTask','item')
 assert.equal(popup.label,'填入 Codex')
 prompt='已变化'
 await assert.rejects(popup.save(),/重新选择/)
 assert.equal(drafts.length,0)
 await click('citeTask','item');await popup.save()
 assert.deepEqual(drafts,[['read',false,'已变化']])
 assert(!posts.some(m=>m.event==='insert'))
 assert.equal(await board.reconnect(),false)
 running=true
 assert.equal(current.onSwitch(),false)
 assert.equal(await board.prepareExit(),'saving')
 running=false;draft=true
 assert.equal(await board.prepareExit(),'draft')
 draft=false
 assert.equal(current.onSwitch(),true)
 assert.equal(first.hidden,false)
 assert.equal(slots.length,1)
 assert.equal(await board.prepareExit(),'ready')
 await assert.rejects(popup.save(),/重新选择/)
 assert.equal(current.onSwitch(),false)
 const before=popup
 current.onExtract('已关闭的会话')
 assert.equal(popup,before)
 await click('citeTask','item');await popup.save()
 assert.equal(posts.at(-1).event,'insert')
 assert.equal(posts.at(-1).text,'已变化')

 let finish
 status=new Promise(done=>{finish=done})
 await click('toCodex')
 env.practice=true;board.follow('home');await tick()
 finish({online:true});await tick()
 assert.equal(selected.size,0)
 assert.deepEqual(opens.at(-1),['read',true])
 AiPanel.select('invest',true,'codex')
 env.scene='invest';board.follow('home');board.investChat(true)
 assert.equal(opens.length,2)
 assert.match(head(),/investClose/)
 assert.equal(panel.onSwitch(),true)
 await tick()
 assert.deepEqual(opens.at(-1),['invest',true])
 assert.match(head(),/toCodex/)
 status={online:false}
 await click('toCodex')
 assert.equal(slots.at(-1).hidden,true)
 confirm=false
 assert.throws(()=>board.insertInvest('材料'),/取消/)
 confirm=true;board.insertInvest('材料')
 assert.deepEqual(drafts.at(-1),['invest',true,'材料'])
 const closed=panel
 board.investChat(false)
 assert.equal(panel,null)
 assert.equal(closed.onSwitch(),false)
 assert.throws(()=>board.insertInvest('材料'),/先打开/)

 AiPanel.select('review',true,'codex')
 env.scene='review';board.follow('home');await tick()
 const review=panel
 assert.equal(opens.length,3)
 board.insertReview('复盘')
 assert.deepEqual(drafts.at(-1),['review',true,'复盘'])
 topic='knowledge';board.showReviewChat();await tick()
 assert.equal(panel,null)
 assert.equal(review.onSwitch(),false)
 assert.doesNotMatch(head(),/toCodex/)
 assert.deepEqual(opens.at(-1),['knowledge',true])
 emit(slots.at(-1),'knowledge','ready')
 board.insertReview('知识')
 assert.equal(posts.at(-1).scene,'knowledge')
 assert.equal(posts.at(-1).text,'知识')
 assert.equal(drafts.length,3)
 console.log('OK: DSH reuse, switching, drafts, quotes, zones, investment, review and knowledge')
}
verify().catch(e=>{console.error(e);process.exitCode=1})
