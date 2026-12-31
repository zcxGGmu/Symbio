'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const nodes={content:{},pop:{open:false}},$=id=>nodes[id]
const html=s=>String(s??'').replaceAll('<','&lt;')
let submit,markup,tick
const api=vm.runInNewContext(fs.readFileSync(__dirname+'/knowledge_plans.js','utf8')+';KnowledgePlans',{
 $,html,alert:assert.fail,toast:assert.fail,confirm:()=>true,val:id=>$(id).value,
 setTimeout:fn=>{tick=fn},clearTimeout(){},
 field(id,l,value){nodes[id]={value};return l},
 modal(t,s,act){
   nodes.pop.open=true;submit=act;markup=t
   nodes.kpPanel=nodes.content.firstElementChild={querySelectorAll:()=>[]}
   nodes.kpReport={checked:true};nodes.kpProgress={}
 }
})
const source='https://example.org/a',goal='长期记忆'
const j={title:goal,body:'核对',folder:'研究',steps:[{source,sub:'检索',folder:'研究 / 检索'}],
 id:'123',rev:1,done:[],attempts:0,calls:0,phase:'ready',report:true}
const pending={...j,rev:2,phase:'running'}
let saved,grant
const events=[],job=api.connect({},{
 active:()=>true,refresh:async folder=>events.push(folder),
 call:async(x,k,d)=>{
   events.push(k)
   if(k==='PlanList')return {jobs:[]}
   if(k==='PlanSave'){saved=d;return j}
   if(k==='PlanPreview')return {ops:[{...j.steps[0],kind:'collect'}],mode:d.mode,token:'token',create:['研究'],seconds:1800}
   if(k==='PlanRun'){grant=d;return pending}
   if(k==='PlanRead')return {...pending,rev:3,steps:[],done:[{kind:'collect',title:'<tag>',id:'234'}],phase:'review'}
   assert.fail(k)
 }
})
const hit=k=>nodes.kpPanel.onclick({target:{closest:()=>({dataset:{kp:k}})}})
;(async()=>{
 await job.open();await hit('new')
 nodes.kpTitle.value=goal;nodes.kpSteps.value='检索 | '+source
 await submit()
 assert.equal(saved.steps[0].sub,'检索')
 await hit('all')
 assert.ok(markup.includes('最多新增 1'))
 assert.equal(grant,undefined)
 await submit()
 assert.equal(JSON.stringify(grant),'{"token":"token","approve":true}')
 await tick()
 assert.ok(markup.includes('核订报告')&&markup.includes('&lt;tag>'))
 assert.equal(events.at(-1),'研究')
 job.close()
 console.log('Research plan approval and progress OK')
})()
