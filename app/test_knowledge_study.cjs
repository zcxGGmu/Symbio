'use strict'
// Drive the two local forms, including their saved pointers. The Python store
// counts Unicode code points, while the editor's DOM offsets are UTF-16.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
let memory,submit,dialog,pick,saved,clean=true
const context=vm.createContext({
  document:{addEventListener(){}},html:t=>t.replaceAll('<','&lt;'),field:()=>'',val:id=>id,
  modal(text,title,act){dialog=text;submit=act},memoryForm(m){memory=m},
  Knowledge:{canOrganize:()=>clean},ptr:r=>({id:r.id,rev:r.rev})
})
const research=vm.runInContext(fs.readFileSync(require.resolve('./knowledge_study.js'),'utf8')+'\nResearch',context)
const version={title:'检索测试',body:'\n  🌊 记录\n街名\n街名\n店名 <Café>'}
const doc={id:'abc',rev:5,version:1,versions:[version],runs:[{id:'original',current:true,
  refs:[{quote:'研读选段'}],question:'测试',test:'复查',counter:'例外',inference:'判断'}]}
const x={doc,v:1,reading:{snapshot:()=>pick},actions:{note(){}}}
const act=(a,k='')=>research.action(x,a,k,(_,op,d)=>{assert.equal(op,'Experiment');saved=d.basis})
;(async()=>{
  pick={quote:'店名 <Café>'}
  act('remember')
  assert.equal(memory.raw,pick.quote)
  assert.equal(memory.rule,pick.quote)
  assert.equal(memory.basis.offset,Array.from(version.body.split('店名')[0]).length)
  assert.match(memory.rawLabel,/第 5 行/)
  act('lab')
  assert.match(dialog,/店名 &lt;Café>/)
  pick=null
  await submit()
  assert.deepEqual(saved,memory.basis)
  act('remember')
  assert.equal(memory.basis.offset,3)
  assert.equal(memory.raw,version.body.trim())
  for(const bad of [{quote:'街名'},{quote:'🌊',offset:0},{quote:'跨格式'},{quote:'记录',file:'code'},
                    {region:true},{quote:'记录',truncated:true}]){
    pick=bad
    for(const action of ['lab','remember'])assert.throws(()=>act(action),/选|定位/)
  }
  pick={quote:'街名',offset:Array.from(version.body.slice(0,version.body.lastIndexOf('街名'))).length}
  act('remember')
  assert.match(memory.rawLabel,/第 4 行/)
  act('lab','original')
  await submit()
  assert.equal(saved.run,'original')
  assert.equal(saved.quote,undefined)
  act('remember','original')
  assert.equal(memory.raw,'研读选段')
  assert.throws(()=>act('remember','absent'),/变化/)
  pick=null
  version.body='🌊'.repeat(1700)
  act('remember')
  assert.equal(memory.basis.quote,'🌊'.repeat(1600))
  clean=false
  assert.throws(()=>act('lab'),/保存草稿/)
  console.log('Knowledge study selections OK')
})().catch(e=>{console.error(e);process.exitCode=1})
