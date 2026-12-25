'use strict'
// Exercise Board.follow with a pending boardOpen and an optional synthetic reader.
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const vm=require('node:vm')
const events={addEventListener(){}}
const nodes={}
const $=key=>nodes[key]??={...events,querySelectorAll:()=>[],replaceChildren(){this.textContent=''}}
const boards=[],mounts=[]
let investments=0
const env=vm.createContext({
 $,document:{...events,getElementById:$,body:{classList:{toggle(){}}}},window:events,...events,
 matchMedia:()=>events,setInterval(){},AbortController,practice:false,scene:'read',S:{scenes:{}},
 icon(){},sc:key=>key,html:text=>text,Chat:{follow(){}},Review:{route(){}},AiPanel:{hide(){}},
 Maker:{route(){$('studio').hidden=false},active:()=>false},
 Invest:{route(){},active:()=>env.scene==='invest',open(){investments++}},
 api(op,{scene}){assert.equal(op,'boardOpen');boards.push(scene);return new Promise(()=>{})},
 home:()=>follow('home'),busy:false,leave:()=>true
})
const load=name=>vm.runInContext(readFileSync(require.resolve(name),'utf8'),env)
load('./board.js')
load('./books/entry.js')
const {follow}=vm.runInContext('Board',env)
const reader=vm.runInContext('BookDesk',env)
follow('home')
assert.deepEqual(boards,['read'])
assert.equal($('books').hidden,true)
reader.register(ctx=>{mounts.push(ctx);ctx.host.textContent='synthetic'})
assert.throws(()=>reader.register(()=>{}))
follow('home')
assert.equal($('studio').hidden,true)
assert.equal(mounts[0].practice,false)
env.practice=true
follow('home')
assert(mounts[0].signal.aborted)
assert.equal(mounts[1].practice,true)
mounts[0].components()
assert(reader.active())
env.leave=()=>false
mounts[1].components()
assert(reader.active())
env.leave=()=>true
mounts[1].components()
assert.deepEqual(boards,['read','read'])
assert.equal($('studio').hidden,false)
assert.equal($('books').textContent,'')
reader.back()
assert(reader.active())
env.scene='invest'
follow('home')
assert.equal(investments,1)
assert(mounts[2].signal.aborted)
assert.equal($('books').hidden,true)
env.scene='read'
follow('edit')
env.leave=()=>false
reader.back()
assert(!reader.active())
env.leave=()=>true
env.busy=true
reader.back()
assert(!reader.active())
assert.equal($('studio').hidden,false)
console.log('OK: default board, optional reader, zone changes, cleanup, investment and draft guards')
