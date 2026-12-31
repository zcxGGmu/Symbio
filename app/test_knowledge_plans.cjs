'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const nodes={content:{},pop:{open:false,close(){this.open=false}},kdPlans:{},knPage:{scrollTop:143},
 kpLive:{hidden:true,replaceChildren(){}},kpSample:{isConnected:true},kdPreview:{hidden:true}},$=id=>nodes[id]
const html=s=>String(s??'').replaceAll('<','&lt;')
let submit,markup,tick,caption,preview,located
const api=vm.runInNewContext(fs.readFileSync(__dirname+'/knowledge_plans.js','utf8')+';KnowledgePlans',{
 $,html,alert:assert.fail,toast:()=>{},confirm:()=>true,val:id=>$(id).value,
 setTimeout:fn=>{tick=fn},clearTimeout(){},
 field(id,l,value){nodes[id]={value};return l},
 modal(t,s,act){
   nodes.pop.open=true;submit=act;markup=t;caption=s
   nodes.kpPanel=nodes.content.firstElementChild={querySelectorAll:()=>[]}
   nodes.kpReport={checked:true};nodes.kpProgress={}
 }
})
const source='https://example.org/a',goal='长期记忆'
const j={title:goal,body:'核对',folder:'研究',steps:[{source,sub:'检索',folder:'研究 / 检索'}],
 id:'123',rev:1,done:[],attempts:0,calls:0,phase:'ready',report:true}
const pending={...j,rev:2,phase:'running'}
let saved,grant
const rails=[],events=[],job=api.connect({reading:{sync(){}},actions:{researchView:path=>rails.push(path)}},{
 active:()=>true,locate:async(...a)=>located=a,refresh:async folder=>events.push(folder),
 call:async(x,k,d)=>{
   events.push(k)
   if(k==='PlanList')return {jobs:[]}
   if(k==='PlanSave'){saved=d;return j}
   if(k==='PlanPreview')return preview||{ops:[{...j.steps[0],kind:'collect'}],mode:d.mode,token:'token',create:['研究'],seconds:1800}
   if(k==='PlanRun'){grant=d;return pending}
   if(k==='PlanDraft')return {text:'报告 [1]',sources:[],signature:'s'}
   if(k==='PlanPublish')return {...pending,rev:4,phase:'complete',done:[],steps:[]}
   if(k==='PlanFocus')return {title:'<name>',body:'<script>'}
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
 const existing={...j.steps[0],kind:'link',id:'a',originFolder:'书签',version:1,title:'<网页>',coverage:'仅标题',hasBody:false}
 preview={ops:[existing,{...existing,id:'b',coverage:'摘要',hasBody:true}],mode:'all',blocked:true,create:[],seconds:1800}
 await hit('all')
 assert.equal(caption,'')
 assert.match(markup,/&lt;网页> · v1 · 仅标题/)
 assert.match(markup,/v1 · 摘要/)
 await hit('edit')
 assert.equal(nodes.kpSteps.value,'检索 | '+source)
 await submit();await hit('all');await hit('source:0')
 assert.deepEqual(located,['a','书签'])
 assert.equal(grant,undefined)
 preview=null
 await job.open();await hit('new');await submit()
 await hit('all')
 assert.ok(markup.includes('最多新增 1'))
 assert.equal(grant,undefined)
 await submit()
 assert.equal(JSON.stringify(grant),'{"token":"token","approve":true}')
 await tick()
 assert.ok(markup.includes('核订报告')&&markup.includes('&lt;tag>'))
 assert.equal(events.at(-1),'研究')
 await hit('draft');await submit()
 assert.equal(nodes.kdPlans.textContent,'研究任务')
 await job.open();await hit('new');await submit();await hit('all');await submit()
 assert.equal(nodes.kdPlans.textContent,'研究 0/2')
 await hit('follow')
 assert.ok(!nodes.pop.open&&job.following())
 nodes.knPage.scrollTop=0
 await tick()
 assert.ok(nodes.kpSample.innerHTML.includes('&lt;script>'))
 assert.equal(nodes.kdPlans.textContent,'研究 · 待核订')
 job.unfollow()
 assert.equal(nodes.knPage.scrollTop,143)
 assert.ok(nodes.kpLive.hidden)
 assert.deepEqual(rails,['研究','研究',''])
 job.close()
 console.log('Research plan approval and progress OK')
})()
