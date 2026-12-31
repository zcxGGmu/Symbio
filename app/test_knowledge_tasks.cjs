'use strict'
// Exercise the queue's actual modal transitions and delegated handlers without a network.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const elements={pop:{open:false,close(){this.open=false}},kdTasks:{getAttribute(){return ''}}}
const $=id=>elements[id]
const html=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let job,submit,tick,live=true,opened,preview
const calls=[],notices=[],updates=[]
const links=['https://example.org/a','https://example.org/b']
const env=vm.createContext({$,html,alert:assert.fail,toast:t=>notices.push(t),confirm:()=>true,
  setTimeout:fn=>{tick=fn},clearTimeout:()=>{},field:(_,l,value)=>{elements.kqURLs={value,focus(){}};return l},
  KnowledgeDesk:{expand:(x,p)=>x.tree.add(p),paths:()=>[]},
  modal(text,title,act){
    elements.pop.open=true
    delete elements.kqFeed
    for(const key of ['kqFeed','kqReview','kqBack','kqPath'])if(text.includes('id="'+key+'"'))elements[key]={}
    submit=act
  }})
const moduleCode=fs.readFileSync(require.resolve('./knowledge_tasks.js'),'utf8')
const tasks=vm.runInContext(moduleCode+'\nKnowledgeTasks',env)
async function call(_,op,d){
  calls.push(op)
  if(op==='List')return {folders:[{path:'档案'}],rows:[]}
  if(op==='TaskPreview'){
    preview=d
    return {token:'one',folder:d.folder,items:d.urls.map(url=>({url,state:'queued'}))}
  }
  if(op==='TaskStart'){
    assert.equal(d.token,'one')
    assert.equal(d.approve,true)
    assert.equal(d.urls,undefined)
    job={folder:'档案',id:'group',created:1,running:true,items:links.map(url=>({url,state:'queued'}))}
  }
  if(op==='TaskClear')job=null
  if(op==='TaskStop'){
    assert.equal(d.id,'group')
    job.running=false
    job.items[0].state='stopped'
  }
  return {jobs:job?[JSON.parse(JSON.stringify(job))]:[]}
}
async function fire(cmd){
  const btn={dataset:{kq:cmd},closest:()=>({dataset:{job:'group'}})}
  await $('kqFeed').onclick({target:{closest:()=>btn}})
}
;(async()=>{
  const panel=tasks.connect({folder:'档案'},{call,active:()=>live,
    refresh:res=>updates.push(res),locate:(id,path)=>{opened={id,path}}})
  await panel.open()
  $('kqPath').value='档案'
  $('kqURLs').value=links.join('\n')
  await $('kqReview').onclick()
  assert.deepEqual([...preview.urls],links)
  assert(!calls.includes('TaskStart'))
  await submit()
  assert.equal($('kdTasks').textContent,'收集 0 / 2')
  job.items[0]={id:'file',title:'<img onerror=X>',state:'saved',status:'已保存',url:links[0]}
  await tick()
  assert.equal(updates[0].results[0].id,'file')
  assert.equal($('kdTasks').textContent,'收集 1 / 2')
  job.items[1].state='failed'
  job.running=false
  await tick()
  assert.match(notices.at(-1),/已保存 1 · 未完成 1/)
  const cards=tasks.cards([job])
  assert.match(cards,/&lt;img onerror=X&gt;/)
  assert.doesNotMatch(cards,/<img/)
  await panel.open('group')
  assert.equal($('kqURLs').value,links[1])
  await fire('retry:1')
  assert.equal($('kqURLs').value,links[1])
  await fire('retry')
  assert.equal($('kqURLs').value,links[1])
  await fire('open:0')
  assert.deepEqual(opened,{id:'file',path:'档案'})
  await panel.open()
  await fire('clear')
  assert.equal(job,null)
  await assert.rejects(panel.open('group'),/过期/)
  live=false
  panel.close()
  console.log('OK: task confirmation, progress, completion, receipt retry, escaped titles, open, history clearing')
})().catch(err=>{console.error(err);process.exitCode=1})
