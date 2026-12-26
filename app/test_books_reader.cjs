'use strict'
// Use the real registration and event handlers without a model, server or live library.
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const listeners={},views=[]
function element(){
 const handlers={}
 return {
   dataset:{},style:{setProperty(){}},replaceChildren(){},querySelector(){return null},
   attachShadow(){const view=element();views.push(view);return view},
   addEventListener(name,callback,options){
     handlers[name]=callback
     options?.signal?.addEventListener('abort',()=>delete handlers[name])
   },
   fire(name,key,value=''){
     const target={dataset:{do:key},value,closest:()=>target}
     handlers[name]?.({target})
   }
 }
}
const host={...element(),clientWidth:1340,getBoundingClientRect:()=>({top:0})}
const document={documentElement:element(),createElement:element,getElementById:()=>host,
 addEventListener(key,handler){listeners[key]=handler}}
const env=vm.createContext({document,AbortController,MutationObserver:class {observe(){}disconnect(){}},ResizeObserver:class {observe(){}disconnect(){}},
 window:{scrollY:0},scene:'read',practice:true,busy:false,leave:()=>true,home:()=>open()})
vm.runInContext(fs.readFileSync(require.resolve('./books/entry.js'),'utf8'),env)
const desk=vm.runInContext('BookDesk',env)
function open(){
 desk.route('home')
 if(desk.active())desk.open()
 return views.at(-1)
}
assert(!desk.available())
listeners.DOMContentLoaded()
assert(desk.available())
const page=open()
const click=key=>page.fire('click',key)
const shown=pattern=>assert.match(page.innerHTML,pattern)
const missing=pattern=>assert.doesNotMatch(page.innerHTML,pattern)
shown(/离线示例/)
shown(/AI 阅读地图/)
const quotes=['发现这个月的生意比上个月好了许多。','老客来得更勤了，钱箱里却比上个月还空。','卖出去的米和油，有一半还记在纸上。']
for(let i=1;i<=3;i++){
 click('node-'+i)
 shown(new RegExp(quotes[i-1]))
 click('source-'+i)
 shown(new RegExp('<mark>'+quotes[i-1]+'</mark>'))
 click('map')
 shown(new RegExp('data-do="node-'+i+'"[^>]*aria-pressed="true"'))
}
click('answer-0')
shown(/单价/)
shown(/class="choice try"/)
click('answer-1')
shown(/class="choice yes"/)
click('list')
shown(/class="graph  linear"/)
click('diagram')
click('node-4')
shown(/缺少|还缺/)
click('source-3')
click('map')
shown(/data-do="node-4"[^>]*aria-pressed="true"/)
click('source-1')
shown(/谁觉得生意更好了/)
click('inspect-1')
shown(/data-do="node-1"[^>]*aria-pressed="true"/)
page.fire('input','draft','第一段想法')
click('node-2')
missing(/第一段想法/)
click('node-1')
shown(/第一段想法/)
click('node-2')
page.fire('change','range','2')
missing(/有一半还记在纸上|生意好转|可能有赊账/)
click('source-3')
missing(/有一半还记在纸上/)
click('source-2')
shown(/<mark>老客来/)
click('map')
page.fire('input','draft','<img onerror=bad> 我的判断')
click('save')
click('notes')
shown(/&lt;img onerror=bad&gt; 我的判断/)
missing(/<img/)
click('board')
assert(!desk.active())
desk.back()
assert(desk.active())
const saved=views.at(-1)
assert.match(saved.innerHTML,/&lt;img onerror=bad&gt; 我的判断/)
env.practice=false
const formal=open()
assert.doesNotMatch(formal.innerHTML,/小店日记|我的判断|记在纸上/)
assert.match(formal.innerHTML,/练习区/)
formal.fire('click','map')
assert.doesNotMatch(formal.innerHTML,/小店日记/)
saved.fire('click','node-1')
assert.match(saved.innerHTML,/&lt;img onerror=bad&gt; 我的判断/)
env.practice=true
host.clientWidth=618
const small=open()
small.fire('click','map')
small.fire('click','right')
assert.match(small.innerHTML,/离线示例/)
small.fire('click','close')
small.fire('click','left')
assert.match(small.innerHTML,/查阅范围/)
env.scene='review'
desk.route('home')
assert(host.hidden)
console.log('OK: practice reader, references, scope, reflection, draft isolation, responsive panels and board return')
