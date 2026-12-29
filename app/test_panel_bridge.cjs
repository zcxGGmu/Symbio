'use strict'
// Run the real board against in-memory panes and provider stubs, without a server.
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const vm=require('node:vm')
const tick=()=>new Promise(setImmediate)
const handlers={},nodes={},opens=[],posts=[],slots=[],drafts=[],alerts=[]
const events={addEventListener:(name,fn)=>{handlers[name]=fn}}
const element=()=>({
 ...events,hidden:false,isConnected:true,firstElementChild:{},dataset:{},style:{},clientWidth:640,clientHeight:400,
 classList:{toggle(){},add(){},remove(){}},contentWindow:{postMessage:m=>posts.push(m)},
 setAttribute(){},querySelector(q){if(q==='.cx-fallback button')return this.fallback??={}},
 querySelectorAll:()=>[],scrollIntoView(){},insertAdjacentHTML(){},
 prepend(frame){this.frame=frame},append(slot){slots.push(slot)},remove(){this.isConnected=false}
})
const $=id=>nodes[id]??=element()
// Supply the real drawer code with a scrollport, a toolbar and a ticker.
const offsets=new Map(),bar={bottom:114},ticker={top:675}
const strip=rect=>({getBoundingClientRect:()=>rect})
const terminal={querySelectorAll:()=>[strip(bar)],querySelector:()=>strip(ticker)}
$('investment').shadowRoot={querySelector:()=>terminal}
const viewport=$('investmentViewport')
viewport.getBoundingClientRect=()=>({top:54})
viewport.removeEventListener=(type,fn)=>{assert.equal(handlers[type],fn);delete handlers[type]}
$('studio').style={setProperty:(k,v)=>offsets.set(k,v),removeProperty:k=>offsets.delete(k)}
class Observer{observe(){} disconnect(){}}
const head=()=>$('p-native').firstElementChild.innerHTML
const selected=new Set()
let panel,status={},confirm=true,topic='',draft=false,running=false,popup,prompt='核对内容',menu
const AiPanel={
 ready:async()=>{},
 switcher:id=>{assert.equal(id,'dsh');return '<button>DSH</button>'},
 backendMenu:(host,anchor,id,change,close)=>{assert.equal(id,'dsh');menu={host,anchor,change,close}},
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
 ...events,$,AiPanel,innerHeight:720,ResizeObserver:Observer,MutationObserver:Observer,window:events,document:{...events,body:element(),getElementById:$,
   createElement:element,querySelectorAll:()=>[]},
 setInterval(){},setTimeout(){},clearTimeout(){},matchMedia:()=>events,
 S:{scenes:{}},scene:'read',practice:false,view:'home',busy:false,
 icon(){},html:String,sc:String,toast:m=>alerts.push(m),confirm:()=>confirm,
 modal:(body,label,save)=>{popup={body,label,save}},field:()=>'',select:()=>'',ptr:t=>({id:t.id}),
 getTask:id=>({scene:env.scene,id}),Appearance:{current:()=>({})},Chat:{follow(){}},
 Review:{route(){},active:()=>env.scene==='review',scope:()=>topic,chatOpen:()=>true,toolbar(){},render(){}},
 Daily:{bookmark:()=>()=>{}},Knowledge:{syncReading(){},confirming:()=>false},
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
const anchor={left:300,top:330,bottom:360}
// Exercise the injected script separately. DSH can replace its entire toolbar
// while hydrating or opening a conversation, even if the iframe stays mounted.
function verifyComposer(scene){
 const sent=[],listeners={},parent={postMessage:(m,to)=>{assert.equal(to,'local');sent.push(m)}}
 let row=null,trigger,count=0,insertions=0,poll
 const input={textContent:'',closest:sel=>{
   assert.equal(sel,'[data-composer-card]')
   return {querySelector:()=>row}
 }}
 const document={querySelector:()=>input,createElement(tag){
   assert.equal(tag,'button');count++
   return {style:{},setAttribute(k,v){this[k]=v},getBoundingClientRect:()=>anchor,
     addEventListener(k,fn){this[k]=fn},remove(){this.parentNode=null;this.isConnected=false}}
 }}
 const env={config:{origin:'local',scene,existing:[]},document,window:{parent},parent,
   localStorage:{getItem:()=>null},addEventListener:(k,fn)=>{listeners[k]=fn},setInterval:fn=>{poll=fn}}
 vm.runInNewContext(readFileSync(require.resolve('./frame-bridge.js'),'utf8')+'\nsymbioFrame(config)',env)
 listeners.DOMContentLoaded()
 const toolbar=()=>({prepend(b){insertions++;trigger=b;b.parentNode=this;b.isConnected=true}})
 row=toolbar();poll();poll()
 assert.equal(insertions,1)
 assert.equal(trigger['aria-label'],'切换后端，当前 DSH')
 row=toolbar();poll()
 assert.equal(count,1)
 assert.equal(insertions,2)
 input.textContent='未发送的私有草稿'
 trigger.click({preventDefault(){},stopPropagation(){}})
 assert.equal(sent.at(-2).draft,true)
 assert.equal(sent.at(-1).event,'backendMenu')
 assert.equal(sent.at(-1).anchor.top,330)
 assert(!JSON.stringify(sent).includes(input.textContent))
 const message={source:parent,origin:'local',data:{type:'symbio-panel',event:'backendClosed',scene}}
 listeners.message({...message,origin:'wrong'})
 assert.equal(trigger['aria-expanded'],'true')
 listeners.message(message)
 assert.equal(trigger['aria-expanded'],'false')
 row=null;poll()
 assert.deepEqual(sent.filter(x=>x.event==='backendAttached').map(x=>x.attached),[false,true,false])
}
async function chooseCodex(slot,scene='read'){
 menu=null
 emit(slot,scene,'backendMenu',{anchor})
 assert.equal(menu.host,slot)
 assert.equal(menu.anchor.left,anchor.left)
 menu.close(true)
 menu.change()
 menu=null
 await tick()
}
async function verify(){
 verifyComposer('read');verifyComposer('knowledge')
 board.follow('home');await tick()
 assert.deepEqual(opens,[['read',false]])
 const first=slots[0]
 emit(first,'read','ready')
 assert.doesNotMatch(head(),/toCodex|切到 Codex/)
 emit(first,'read','backendAttached',{attached:true})
 for(const a of [null,{...anchor,left:-1},{...anchor,top:Infinity},{...anchor,bottom:700}]){
   emit(first,'read','backendMenu',{anchor:a})
   assert.equal(menu,undefined)
 }
 const data={type:'symbio-native',scene:'read',event:'backendMenu',anchor}
 handlers.message({origin:'wrong',source:first.frame.contentWindow,data})
 handlers.message({origin:'local',source:{},data})
 emit(first,'invest','backendMenu',{anchor})
 assert.equal(menu,undefined)
 for(status of [{busy:true},{warning:true}]){
   await chooseCodex(first)
   assert.match(alerts.pop(),/同步/)
   assert.equal(first.hidden,false)
 }
 status={online:true}
 emit(first,'read','draft',{draft:true})
 confirm=false;await chooseCodex(first)
 assert.equal(first.hidden,false)
 confirm=true;await chooseCodex(first)
 assert.equal(first.hidden,true)
 emit(first,'read','backendMenu',{anchor})
 assert.equal(menu,null)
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
 await chooseCodex(first)
 env.practice=true;board.follow('home');await tick()
 finish({online:true});await tick()
 assert.equal(selected.size,0)
 assert.deepEqual(opens.at(-1),['read',true])
 AiPanel.select('invest',true,'codex')
 env.scene='invest';board.follow('home');board.investChat(true)
 assert.equal(opens.length,2)
 assert.match(head(),/investClose/)
 assert.equal(offsets.get('--invest-start'),'114px')
 assert.equal(offsets.get('--invest-end'),'45px')
 bar.bottom=34
 handlers.scroll()
 assert.equal(offsets.get('--invest-start'),'54px')
 assert.equal(panel.onSwitch(),true)
 await tick()
 assert.deepEqual(opens.at(-1),['invest',true])
 assert.doesNotMatch(head(),/toCodex|切到 Codex/)
 status={online:false}
 slots.at(-1).fallback.onclick()
 assert.equal(menu.host,slots.at(-1))
 menu.change();menu=null;await tick()
 assert.equal(slots.at(-1).hidden,true)
 confirm=false
 assert.throws(()=>board.insertInvest('材料'),/取消/)
 confirm=true;board.insertInvest('材料')
 assert.deepEqual(drafts.at(-1),['invest',true,'材料'])
 const closed=panel
 board.investChat(false)
 assert.equal(offsets.size,0)
 assert.equal(handlers.scroll,undefined)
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
 emit(slots.at(-1),'knowledge','backendAttached',{attached:true})
 assert.ok(slots.at(-1).fallback)
 board.insertReview('知识')
 assert.equal(posts.at(-1).scene,'knowledge')
 assert.equal(posts.at(-1).text,'知识')
 let activeDocument={id:'first'},organized=''
 Object.assign(env.Knowledge,{reading:()=>activeDocument,canOrganize:doc=>doc===activeDocument,organize:text=>organized=text})
 await click('extract')
 activeDocument={id:'next'}
 emit(slots.at(-1),'knowledge','extract',{text:'迟到的回复'})
 assert.equal(organized,'')
 await click('extract')
 emit(slots.at(-1),'knowledge','extract',{text:'研读记录'})
 assert.equal(organized,'研读记录')
 assert.equal(drafts.length,3)
 const knowledge=slots.at(-1)
 status={online:true,busy:true}
 await chooseCodex(knowledge,'knowledge')
 assert.equal(panel,null)
 status={online:true}
 env.Knowledge.confirming=()=>true
 await chooseCodex(knowledge,'knowledge')
 assert.equal(panel,null)
 env.Knowledge.confirming=()=>false
 await chooseCodex(knowledge,'knowledge')
 assert.equal(panel.scene,'knowledge')
 assert.equal(board.knowledgeSession(),'codex-knowledge')
 assert.ok(board.knowledgeLive())
 assert.equal(knowledge.hidden,true)
 assert.match(head(),/知识收集 · Codex/)
 activeDocument.version=2
 panel.onExtract('无效版本',{id:activeDocument.id,version:1,epoch:1})
 assert.equal(organized,'研读记录')
 panel.onExtract('无效文章',{id:'first',version:2,epoch:1})
 assert.equal(organized,'研读记录')
 confirm=false
 panel.onExtract('未关联')
 assert.equal(organized,'研读记录')
 confirm=true
 panel.onExtract('Codex 研读记录',{id:activeDocument.id,version:2,epoch:1})
 assert.equal(organized,'Codex 研读记录')
 await board.insertReview('论文问题')
 assert.deepEqual(drafts.at(-1),['knowledge',true,'论文问题'])
 const switched=panel
 assert.equal(switched.onSwitch(),true)
 assert.equal(knowledge.hidden,false)
 assert.equal(AiPanel.active('review',true),true)
 assert.equal(board.knowledgeSession(),'')
 assert.equal(switched.onSwitch(),false)
 switched.onExtract('过期')
 assert.equal(organized,'Codex 研读记录')

 // A desktop shortcut can arrive in the same turn that starts the first boardOpen.
 let finishOpen,fail
 env.api=op=>{
   assert.equal(op,'boardOpen')
   return new Promise((resolve,reject)=>{finishOpen=resolve;fail=reject})
 }
 popup=null
 env.scene='video';board.follow('home')
 const firstOpen=board.shortcut('catalog')
 assert.equal(popup,null)
 finishOpen({wide:[]});await firstOpen
 assert.match(popup.body,/添加组件 · video/)
 popup=null
 board.follow('home')
 await board.shortcut('layout')
 assert.match(popup.body,/场景布局 · video/)
 popup=null
 env.practice=false;board.follow('home')
 const stale=board.shortcut('layout')
 env.practice=true;board.follow('home')
 finishOpen({wide:[]});await stale
 assert.equal(popup,null)
 env.practice=false;board.follow('home')
 const rejected=board.shortcut('catalog')
 fail(Error('合成读取失败'));await rejected
 assert.equal(popup,null)
 assert.equal($('boardbar').textContent,'合成读取失败')
 console.log('OK: DSH reuse, switching, drafts, quotes, zones, investment, review and knowledge')
}
verify().catch(e=>{console.error(e);process.exitCode=1})
