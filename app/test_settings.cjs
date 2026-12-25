const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {runInNewContext}=require('node:vm')
const code=readFileSync(require.resolve('./settings.js'),'utf8')
const keys=['review','inspiration','read']
let raw='invalid'
function load(desktop=false){
 const localStorage={getItem:()=>raw,setItem:(k,v)=>{raw=v}}
 const classList={contains:()=>desktop,toggle(){}}
 const document={documentElement:{classList},addEventListener(){},querySelectorAll:()=>[]}
 const ctx={document,localStorage,Chat:{initial:()=>'inspiration'},listMode:false,$:()=>({classList})}
 return runInNewContext(code+'\nSettings',ctx)
}
const first=load()
assert.equal(first.startup(),'inspiration')
first.layout('list')
assert.equal(load().get('layout'),'list')
raw=JSON.stringify({start:'read',order:['read','invalid','read',7],motion:'wrong'})
const web=load()
assert.deepEqual([...web.initial(keys)],['read'])
assert.equal(web.startup(),'read')
assert.equal(web.get('motion'),false)
assert.deepEqual([...load(true).initial(keys)],[])
raw=JSON.stringify({start:'overview'})
assert.equal(load().startup(),'')
raw=JSON.stringify({start:'removed'})
assert.equal(load().startup(),'inspiration')
console.log('OK: startup, layout, desktop order ownership and damaged preferences')
