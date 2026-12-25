'use strict'
// Run the desktop bridge with a pending initial fetch, then simulate saved orders and refreshes.
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const keys=['review','inspiration','read','film']
const fresh=()=>({practice:false,runtime:{},scenes:Object.fromEntries(keys.map(k=>[k,{name:k}]))})
const group={
 children:['',...keys].map(key=>({dataset:{key}})),
 append(button){
   this.children.splice(this.children.indexOf(button),1)
   this.children.push(button)
 }
}
const inert={insertAdjacentHTML(){},addEventListener(){},classList:{toggle(){}}}
const document={
 getElementById:()=>inert,querySelector:()=>inert,addEventListener(){},
 querySelectorAll:q=>q.includes('#sceneTiles')?[group]:[]
}
const env=vm.createContext({document,Settings:{get(){},initial:()=>[],orderChanged(){}},window:{},addEventListener(){},icon(){},Chat:{running:()=>false},
 fetch:()=>new Promise(()=>{}),fresh})
vm.runInContext(fs.readFileSync(require.resolve('./app.js'),'utf8'),env)
const run=code=>vm.runInContext(code,env)
const setOrder=env.window.SymbioDesktop.setSceneOrder
const verify=order=>{
 assert.deepEqual(Object.keys(run('S.scenes')),order)
 assert.deepEqual(group.children.map(b=>b.dataset.key),['',...order])
 assert.equal(run('current.title'),'未保存')
 assert.equal(run('dirty && scene==="inspiration" && view==="edit"'),true)
}
async function test(){
 run('S=fresh(); scene="inspiration"; current={title:"未保存"}; dirty=true; view="edit"')
 const order=['film','review','read','inspiration']
 setOrder(order)
 verify(order)
 env.fetch=async()=>({ok:true,json:fresh})
 await run('sync()')
 verify(order)
 setOrder(['read','retired','read'])
 assert.deepEqual(Object.keys(run('S.scenes')).sort(),[...keys].sort())
 setOrder(keys)
 verify(keys)
 console.log('OK: navigation order, state refresh, draft preservation and reset')
}
test().catch(e=>{console.error(e);process.exitCode=1})
