'use strict'
// Exercise approval markup, checkboxes and submitted indices without a browser or a model.
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const nodes={},checked=[],calls=[],saved=[]
const $=id=>nodes[id]??={insertAdjacentHTML(){},replaceChildren(){},setAttribute(k,v){this[k]=v},
 querySelectorAll(){return checked},querySelector:s=>$(s)}
const ok=$('[data-kn=approve]')
const panel=$('kdDecision')
const item={index:1,title:'观测',url:'https://example.org/a',author:'公开站点',coverage:'节选',preview:'<script>',length:2000,
 origin:{sha:'a'.repeat(40),license:'MIT',files:9,bytes:10120}}
let pending={action:'batch',plan:'核对观测',folder:'课程',token:'one',items:[
 item,{...item,index:2,title:'已有记录',existing:true,original:'本机资料'},{index:3,title:'未提取',error:'失败'}]}
let poll
const env=vm.createContext({$,Review:{ico:()=>''},html:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;'),
 Board:{knowledgeSession:()=>'codex-knowledge',knowledgeCodex:()=>true},toast:assert.fail,setTimeout(fn){poll=fn}})
const desk=vm.runInContext(fs.readFileSync(require.resolve('./knowledge_desk.js'),'utf8')+'\nKnowledgeDesk',env)
async function verify(){
 const x={reading:{sync(){}},actions:{chat:()=>true}}
 const call=async(x,op,body)=>{
   if(op==='Poll')return {pending}
   calls.push(body)
   return {status:'已保存',folder:pending.folder,results:[{index:2,id:'source'}]}
 }
 checked.push({dataset:{kdPick:'1'}})
 desk.connect(x,{call,button:()=>'',active:()=>true,refresh:r=>saved.push(r)})
 await new Promise(resolve=>setImmediate(resolve))
 assert.match(panel.innerHTML,/data-kd-pick="1" checked/)
 assert.match(panel.innerHTML,/data-kd-pick="2" >/)
 assert.match(panel.innerHTML,/data-kd-pick="3" disabled/)
 assert.match(panel.innerHTML,/同源已在库/)
 assert.match(panel.innerHTML,/9 个文件/)
 assert.doesNotMatch(panel.innerHTML,/<script>/)
 assert.equal(ok.textContent,'确认收录 1 份')
 assert.equal(ok.disabled,false)
 checked.pop()
 panel.onchange()
 assert.equal(ok.disabled,true)
 await x.decide('one',true)
 assert.equal(calls.length,0)
 checked.push({dataset:{kdPick:'2'}})
 panel.onchange()
 await poll()
 assert.equal(ok.disabled,false)
 await x.decide('one',true)
 assert.deepEqual([...calls[0].selected],[2])
 assert.equal(calls[0].token,'one')
 assert.equal(calls[0].backend,'codex')
 assert.equal(saved[0].results[0].id,'source')
 assert.equal(panel.hidden,true)
 assert.equal(panel.onchange,null)
 let schema
 require('./knowledge-tool.cjs').apply({tools:{register:t=>schema=t.parameters.properties}})
 assert.ok(schema.action.enum.includes('batch'))
 assert.equal(schema.urls.maxItems,8)
 assert.equal(schema.candidates.maxItems,8)
 console.log('OK: DSH batch schema, mixed approval, no empty selections, Codex subset and refresh')
}
verify().catch(e=>{console.error(e);process.exitCode=1})
