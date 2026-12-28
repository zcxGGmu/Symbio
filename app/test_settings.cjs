const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {runInNewContext}=require('node:vm')
const code=readFileSync(require.resolve('./settings.js'),'utf8')
const keys=['review','inspiration','read']
let raw='invalid',notice
function load(desktop=false){
 const localStorage={getItem:()=>raw,setItem:(k,v)=>{raw=v}}
 const classList={contains:()=>desktop,toggle(){}}
 const document={documentElement:{classList},addEventListener(){},querySelectorAll:()=>[]}
 const ctx={document,localStorage,Chat:{initial:()=>'inspiration'},$:()=>({classList}),
   toast:(text,duration)=>{notice={text,duration}}}
 return runInNewContext(code+'\nSettings',ctx)
}
const first=load()
assert.equal(first.startup(),'')
raw=JSON.stringify({start:'last'})
assert.equal(load().startup(),'inspiration')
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
const enter={key:'Enter',metaKey:false,ctrlKey:false}
assert(first.sendKey(enter))
for(const event of [{shiftKey:true},{isComposing:true},{keyCode:229},{altKey:true}]){
 assert(!first.sendKey({...enter,...event}))
}
raw=JSON.stringify({sendKey:'command',preview:true,duration:'8',replies:false})
const chat=load()
assert(!chat.sendKey(enter))
assert(chat.sendKey({...enter,metaKey:true}))
assert(chat.get('preview'))
chat.notify('replies','reply')
assert.equal(notice,undefined)
chat.notify('taskSaved','saved')
assert.deepEqual(notice,{text:'saved',duration:8000})
raw=JSON.stringify({duration:'-1',sendKey:'bad'})
assert.equal(load().get('duration'),'5')
assert(load().sendKey(enter))
console.log('OK: startup, layout, desktop order, damaged preferences, notifications, IME and send keys')
