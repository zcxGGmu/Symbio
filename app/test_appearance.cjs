// Run the same bootstrap as the board and the two independent report windows.
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {runInNewContext}=require('node:vm')
const source=name=>readFileSync(__dirname+'/'+name,'utf8')

function element(){
 const props=new Map(),attributes=new Set()
 return {dataset:{},hasAttribute:key=>attributes.has(key),
   toggleAttribute:(key,on)=>on?attributes.add(key):attributes.delete(key),
   style:{
     setProperty:(key,value,priority)=>props.set(key,{value,priority}),
     getPropertyValue:key=>props.get(key)?.value,
     getPropertyPriority:key=>props.get(key)?.priority
   }}
}
const events={},root=element(),body=element()
const system={matches:true,addEventListener:(name,fn)=>{events[name]=fn}}
const win={addEventListener:(name,fn)=>{events[name]=fn},dispatchEvent:e=>events[e.type]?.(e)}
const key='symbio.appearance.v1'
const storage={getItem:k=>k===key?'broken JSON':null}
const document={...win,documentElement:root,body,querySelector:()=>null,getElementById:()=>null}
const appearance=runInNewContext(source('appearance.js')+'\nAppearance',{
 window:win,document,matchMedia:()=>system,localStorage:storage,
 CustomEvent:class {constructor(type,{detail}){this.type=type;this.detail=detail}}
})
events.DOMContentLoaded()
assert.equal(root.dataset.ui,'lanhuan')
events.storage({key:'symbio.interface.v1',newValue:'classic'})
assert.equal(root.dataset.ui,'classic')
events.storage({key:'symbio.interface.v1',newValue:null})
assert.equal(root.dataset.ui,'lanhuan')
events.storage({key:'symbio.interface.v1',newValue:'classic'})
events.storage({key:null,newValue:null})
assert.equal(root.dataset.ui,'lanhuan')
events.storage({key:'symbio.interface.v1',newValue:'lanhuan'})
assert.equal(root.dataset.ui,'lanhuan')
events.storage({key:'symbio.interface.v1',newValue:'invalid'})
assert.equal(root.dataset.ui,'classic')
assert.equal(root.hasAttribute('data-custom-accent'),false)
assert.equal(root.dataset.theme,'dark')
assert.equal(appearance.current().mode,'system')
assert.equal(root.style.getPropertyValue('--font-delta'),'0px')
system.matches=false
events.change()
assert.equal(root.dataset.theme,'light')
events.storage({key:'symbio.interface.v1',newValue:'helix'})
assert.equal(root.dataset.skin,'orbit')
assert.ok(root.hasAttribute('data-helix'))
assert.equal(root.dataset.theme,'dark')
events.storage({key:key+'.orbit',newValue:'{"mode":"light"}'})
assert.equal(root.dataset.theme,'dark')
events.storage({key:key+'.helix',newValue:'{"mode":"light"}'})
assert.equal(root.dataset.theme,'light')
events.storage({key:'symbio.interface.v1',newValue:'classic'})
assert.ok(!root.hasAttribute('data-helix'))
const sync=value=>events.storage({key,newValue:JSON.stringify(value)})
sync({mode:'dark',accent:'#000000',size:16})
assert.equal(root.dataset.theme,'dark')
assert.notEqual(appearance.current().accent,'#000000')
assert.equal(root.style.getPropertyValue('--font-delta'),'2px')
system.matches=true
events.change()
system.matches=false
events.change()
assert.equal(root.dataset.theme,'dark')
sync({mode:'light',accent:'#234ABC',size:12})
assert.equal(root.style.getPropertyValue('--accent'),'#234abc')
assert.equal(root.style.getPropertyValue('--font-delta'),'-2px')
sync({mode:'bad',accent:'red',size:50})
assert.equal(appearance.current().mode,'system')
assert.equal(appearance.current().size,14)
assert.match(appearance.current().accent,/^#[0-9a-f]{6}$/)

// The embedded panel only accepts the owner window, origin and scene.
const parent={postMessage(){}},origin='http://127.0.0.1:18761',scene='review'
let reapply
runInNewContext(source('frame-bridge.js')+'\nsymbioFrame(config)',{
 window:{parent},parent,document,localStorage:storage,addEventListener:win.addEventListener,
 config:{origin,scene,existing:[]},
 MutationObserver:class {constructor(fn){reapply=fn} observe(){} disconnect(){}}
})
const data={type:'symbio-panel',scene,event:'appearance',dark:true,accent:'#abc123',size:16}
const send=changes=>events.message({source:parent,origin,data,...changes})
send({source:{}})
send({origin:'http://localhost'})
for(const change of [{scene:'read'},{dark:1},{size:17},{accent:'invalid'}])send({data:{...data,...change}})
assert.equal(reapply,undefined)
send()
assert(body.hasAttribute('data-ds-dark-theme'))
assert.equal(body.style.getPropertyValue('--dsh-content-font-size'),'16px')
assert.equal(body.style.getPropertyValue('--dsw-alias-brand-primary'),'#abc123')
body.toggleAttribute('data-ds-dark-theme',false)
reapply()
assert(body.hasAttribute('data-ds-dark-theme'))
send({data:{...data,dark:false,size:12}})
assert(!body.hasAttribute('data-ds-dark-theme'))
assert.equal(root.style.getPropertyValue('color-scheme'),'light')
assert.equal(body.style.getPropertyValue('--dsh-code-font-size'),'11px')
console.log('OK: system theme, persisted preferences, report synchronization and panel appearance')
