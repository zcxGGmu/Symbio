'use strict'
const assert=require('node:assert/strict')
const vm=require('node:vm')
const {readFileSync}=require('node:fs')
const tick=()=>new Promise(resolve=>setImmediate(resolve))
function fixture(zone=true){
  const calls=[],nodes={},checks=[],warnings=[]
  let page,request,modal,transfer,active=true
  const pool=['688991.SH','09991.HK'].map((code,i)=>({code,name:'合成'+i,research:{items:[]},
    bars:[{date:'2026-05-19',close:10,provider:'离线'}]}))
  const daily={day:'2026-05-19',picks:[],history:[],clock:zone?null:{time:'18:15',enabled:false}}
  const v={live:true,page:'简报',db:{daily},pool,code:pool[0].code,hidden:[pool[1].code]}
  for(const s of pool)checks.push({value:s.code,checked:s===pool[0]})
  const pop={open:false,close(){this.open=false}}
  const env={Invest:{register:(name,p)=>{page=p}},InvestData:{install(c,db){c.v.db=db}},
    InvestMarket:{last:a=>a.at(-1),pct:()=>0},InvestAI:{symbol:k=>k,discover:(c,row)=>transfer=row},
    html:x=>String(x).replaceAll('<','&lt;'),toast:x=>warnings.push(x),api(op,body,zone){
      calls.push({op,body,zone})
      return new Promise((resolve,reject)=>{request={resolve,reject}})
    }}
  vm.runInNewContext(readFileSync(__dirname+'/invest_brief.js','utf8'),env)
  const ctx={v,zone,pop,active:()=>active,render(){},btn:(a,label)=>label,colored:String,
    dialog(title,body){
      pop.open=true;modal=title+body
      for(const node of Object.values(nodes))node.isConnected=false
      for(const id of ['briefNote','briefConsent','briefTime','briefCap','briefDays','briefBudget']){
        nodes['#'+id]={dataset:{},isConnected:true,value:({briefTime:'18:15',briefCap:'0',briefDays:'7',briefBudget:'2'})[id]}
      }
      nodes['.daily-pool']={querySelectorAll:()=>checks}
    },q:k=>nodes[k]}
  const act=(key,k='')=>assert.equal(page.action(ctx,'brief'+key,k),true)
  act('Archive')
  return {ctx,v,daily,calls,act,warnings,view:()=>page.view(ctx),modal:()=>modal,transfer:()=>transfer,
    leave(){active=false;page.bind(ctx)();pop.close()},back(){active=true},
    async resolve(v){request.resolve(v);await tick()},async fail(msg){request.reject(Error(msg));await tick()}}
}
async function manual(){
  const t=fixture(),{act,calls,v,ctx}=t
  assert.match(t.view(),/已选 1 只证券/)
  act('Settings')
  assert.equal(calls.length,0)
  act('Scope');act('Select','清空');act('Apply')
  assert.match(ctx.q('#briefNote').textContent,/至少/)
  act('Select','当前');act('Apply');act('Preview')
  const {scope}=calls[0].body
  assert.equal(scope.limit,0)
  assert.equal(calls[0].op,'investBriefPreview')
  assert.equal(calls[0].zone,true)
  const p={scope,ticket:'once',files:[],missing:[],runtime:{model:'离线'},prompt:'<材料>'}
  await t.resolve(p)
  assert.match(t.modal(),/&lt;材料>/)
  ctx.pop.close();act('Send')
  assert.equal(calls.length,1)
  act('Preview');await t.resolve({...p,existing:'id'})
  assert.match(t.modal(),/没有调用模型/)
  ctx.pop.close()
  act('Preview');await t.resolve(p)
  act('Send');act('Send')
  assert.equal(calls.filter(x=>x.op==='investBriefGenerate').length,1)
  assert.equal(calls.at(-1).body.scope,scope)
  await t.fail('模型已变更')
  assert.match(t.view(),/模型已变更/)
  assert.equal(v.reviewBusy,'')
  act('Preview')
  t.leave();t.back()
  await t.resolve(p)
  assert.equal(ctx.pop.open,false)
  assert.equal(calls.some(x=>x.op.startsWith('investClock')),false)
}
async function schedule(){
  const t=fixture(false),{act,calls,ctx,daily}=t
  act('Settings');act('Policy')
  assert.equal(calls[0].op,'investClockPreview')
  assert.equal(calls[0].zone,false)
  const proposal={...calls[0].body,model:'离线',ticket:'one',route:'test',start:'2026-05-19',until:'2026-05-25'}
  await t.resolve(proposal)
  assert.match(t.modal(),/最多 2 次/)
  act('Edit');act('Policy')
  ctx.pop.close()
  await t.resolve(proposal)
  assert.equal(ctx.pop.open,false)
  act('Settings');act('Policy')
  await t.resolve(proposal)
  act('Enable');act('Enable')
  assert.equal(calls.filter(x=>x.op==='investClockSet').length,1)
  assert.equal(calls.at(-1).body.ticket,'one')
  await t.resolve({...proposal,spent:0,enabled:true})
  assert.equal(daily.clock.enabled,true)
  act('Settings');act('Disable')
  assert.equal(calls.at(-1).body.enabled,false)
  assert.equal(calls.at(-1).body.ticket,undefined)
  await t.resolve({enabled:false,time:'18:15'})
  assert.equal(daily.clock.enabled,false)
  assert.equal(calls.some(x=>x.op.startsWith('investBrief')),false)
}
async function history(){
  const t=fixture(),{act,v,daily}=t
  const [s]=v.pool
  const item={id:'D2',code:s.code,name:s.name,title:'摘要',source:'合成',text:'原文',date:daily.day}
  const doc={id:'stored',created:daily.day+'T18:36:00',day:daily.day,pool:1,audit:{},items:[item],
    model:'离线',files:[],missing:[],findings:[{refs:['D2'],fact:'<事实>',why:'待核',question:'如何核对？'}]}
  s.research={items:[{...item,id:'E1',uid:doc.id}],lead:{id:doc.id,rank:1,refs:['E1'],question:'如何核对？'}}
  act('Open','stored/1')
  await t.resolve(doc)
  assert.match(t.view(),/&lt;事实>/)
  assert.match(t.view(),/带入 AI 研究/)
  act('Research','0')
  assert.equal(t.transfer().refs[0].locator.text,'原文')
  s.research.items[0].text='改版'
  assert.doesNotMatch(t.view(),/带入 AI 研究/)
  assert.match(t.view(),/原文/)
  assert.equal(t.calls.length,1)
  assert.equal(v.brief.doc,doc)
}
async function run(){
  await manual();await schedule();await history()
  console.log('OK: daily scope, preview, stale dialogs, separate automation grant and exact follow-up references')
}
run().catch(e=>{console.error(e);process.exitCode=1})
