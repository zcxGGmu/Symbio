'use strict'
// Run the real rule editor against a simulated API and modal host.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const elements={pop:{open:true}},$=id=>elements[id]
const html=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let submit,tick,notice,content,approve=false,refresh=0
const env=vm.createContext({$,html,alert:assert.fail,practice:false,
  toast:t=>{notice=t},confirm:()=>approve,setTimeout:fn=>{tick=fn},
  field:(id,l,v)=>{elements[id]={value:v};return l},
  modal(text,title,act){
    content=text
    elements.krRules={}
    if(text.includes('id="krFolder"'))elements.krFolder={value:'课题'}
    if(text.includes('id="krMode"'))elements.krMode={value:text.includes('value="auto" selected')?'auto':'candidate'}
    submit=act
  }})
const rules=vm.runInContext(fs.readFileSync(require.resolve('./knowledge_rules.js'),'utf8')+'\nKnowledgeRules',env)
const out=[],s={seen:'v1',groups:[],folders:['课题'],sources:['示例'],enabled:false}
async function call(x,op,d){
  if(op==='Status')return {running:false}
  assert.equal(op,'Rules')
  out.push(d)
  if(d.action==='check')s.running=true
  if(d.action==='list')s.running=false
  if(d.action==='remove')s.groups=[]
  if(d.action==='save'){
    assert.equal(d.seen,'v1')
    s.groups=[{folder:d.folder,mode:d.mode,query:d.query,candidates:1}]
  }
  return JSON.parse(JSON.stringify(s))
}
async function fire(rule){
  const b={dataset:{rule}}
  await $('krRules').onclick({target:{closest:()=>b}})
}
;(async()=>{
  await rules.open({zone:false},call,'课题',async()=>{refresh++})
  assert.match(content,/自动检查已关闭/)
  await fire('new')
  assert.match(content,/value="课题" selected/)
  assert.equal($('krMode').value,'candidate')
  $('krQuery').value='<img src=X>'
  $('krMode').value='auto'
  await submit()
  assert.equal(out.length,1)
  approve=true
  await submit()
  assert.equal(out.at(-1).allowAuto,true)
  assert.doesNotMatch(content,/<img/)
  assert.match(content,/&lt;img/)
  await fire('pause:0')
  assert.equal(out.at(-1).mode,'paused')
  await fire('edit:0')
  assert.equal($('krMode').value,'candidate')
  await submit()
  assert.equal(out.at(-1).allowAuto,false)
  await fire('check')
  assert.match(content,/正在检查/)
  await tick()
  assert.match(notice,/检查完成/)
  await fire('remove:0')
  assert.equal(s.groups.length,0)
  assert.equal(refresh,5)
  console.log('OK: rule editor, explicit consent, pause and resume, manual check, cancellation, escaping')
})().catch(err=>{console.error(err);process.exitCode=1})
