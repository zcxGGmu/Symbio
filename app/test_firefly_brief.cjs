'use strict'
// python3 -B test_observation_ui.py --brief
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
 const page=await browser.newPage({viewport:{width:1500,height:940}})
 page.setDefaultTimeout(5500)
 const origin='http://127.0.0.1:'+Number(process.argv[2])
 const errors=[],calls=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 page.on('response',r=>{if(!r.ok()){
   const op=r.request().postDataJSON()?.op||r.url()
   errors.push(op);console.error(op,r.status())
 }})
 await page.route('**/*',r=>{
   const url=r.request().url()
   if(new URL(url).origin!==origin)return r.abort()
   if(url===origin+'/api')calls.push(r.request().postDataJSON())
   return r.continue()
 })
 const wait=s=>page.waitForSelector(s)
 const click=s=>page.locator(s).first().click()
 const shot=async name=>{
   if(!process.env.SYMBIO_TEST_SHOTS)return
   await page.waitForTimeout(200)
   await page.screenshot({path:path.join(process.env.SYMBIO_TEST_SHOTS,'brief-'+name+'.png')})
 }
 try{
   await page.addInitScript(()=>localStorage.setItem('symbio.interface.v1','helix'))
   await page.goto(origin)
   await wait('#hcontent')
   await page.evaluate(()=>document.documentElement.classList.add('desktop'))
   await page.evaluate(()=>switchZone(true))
   const open=async()=>{await click('#hcontent .fb-entry:visible');await wait('#fbBrief nav')}
   const close=async()=>{await page.keyboard.press('Escape');await page.waitForSelector('#hmodal',{state:'hidden'})}
   const act=(a,k='')=>click(`#fbBrief [data-fb="${a}"]${k?'[data-key="'+k+'"]':''}`)
   await open()
   await shot('empty')
   await close()
   const task=await page.evaluate(async()=>{
     const t=await api('save',{scene:'review',title:'检查观测记录 <待核对>',step:S.scenes.review.steps[0],state:'待验收',
       text:'练习',due:S.today,proof:'已核对',fields:['','','','']})
     await sync()
     return t
   })
   await shot('home')
   await open()
   await wait('#fbDue .fb-row')
   await shot('page')
   const ids=await page.evaluate(async()=>{
     const entries=[]
     for(const title of ['复核潮位','补充影像','核对取样','比较波形']){
       const v=await api('save',{scene:'review',title,step:S.scenes.review.steps[0],state:'进行中',fields:['','','','']})
       entries.push(v.id)
     }
     for(const topic of ['潮位','影像']){
       const m=await api('propose',{scene:'review',kind:'目标',topic,rule:topic+'每月复核一次原始观测资料',except:'缺少记录时顺延',scope:'',until:'',pin:false,tags:topic,evidence:'练习计划'})
       if(topic==='潮位')await api('decide',{...ptr(m),status:'有效'})
     }
     return entries
   })
   await act('refresh')
   await wait('#fbBrief [data-key=focus]:not(nav button)')
   await act('tab','focus')
   await wait('.fb-rank [data-fb=reference]')
   const order=()=>page.locator('.fb-rank [data-fb=task]').evaluateAll(rows=>rows.map(n=>n.dataset.key))
   assert.deepEqual((await order()).slice(0,2),[task.id,ids[0]])
   assert.equal(await page.locator('.fb-rank [data-fb=reference]').count(),1)
   await act('up',ids[0])
   assert.equal((await order())[0],ids[0])
   await act('pin',ids[3])
   await act('later',task.id)
   await act('yes',ids[0])
   await close();await open()
   assert.equal(await page.locator('#fbBrief [data-fb=task]').first().getAttribute('data-key'),ids[3])
   await act('tab','focus')
   assert.equal((await order()).at(-1),task.id)
   await wait('[data-fb=yes][aria-pressed=true]')
   await shot('priorities')
   await act('later',task.id)
   const mark=await page.evaluate(async()=>{
     const data={scene:'read',title:'海岸指南',author:'季青',edition:'初版',format:'md',synthetic:true,text:'# 记录\n对照水位。'}
     const {confirmation}=await api('bookImportPreview',data)
     const {item}=await api('bookImport',{...data,confirmation})
     const address={scene:'read',book:item.book,version:item.version,chapter:'c1'}
     const book=await api('bookOpen',address)
     const args={...address,editionRev:item.rev,rev:0,revision:book.revision,kind:'highlight',
       anchors:[book.paragraphs.at(-1).anchor],thought:'潮位变化能解释观测结果吗？'}
     const {mark}=await api('bookMarkSave',args)
     await api('reviewSave',{scene:'review',note:{topic:'reading',title:'潮位复盘',date:S.today,body:'需要进一步核实。',star:false,archived:false,rev:0}})
     await api('knowledgeAdd',{scene:'review',title:'潮位变化与温度',body:'练习区测试资料。'})
     return {...args,id:mark.id,rev:mark.rev}
   })
   const local=calls.length
   await act('tab','links')
   await page.fill('#fbQuery','潮位')
   await act('lookup')
   await wait('#fbHits [data-kind=reference]')
   assert.ok(!calls.slice(local).some(c=>['knowledgeList','bookOutcomes','reviewList'].includes(c.op)))
   for(const k of ['book','vault','note'])await page.check('[data-grant='+k+']')
   await act('lookup')
   for(const k of ['book','vault','note'])await wait('#fbHits [data-kind='+k+']')
   await shot('links')
   await page.evaluate(m=>api('bookMarkSave',{...m,thought:'已修订的练习想法'}),mark)
   await click('#fbHits [data-kind=book]')
   await wait('#fbStatus:has-text("变化")')
   await page.uncheck('[data-grant=book]')
   assert.equal(await page.locator('#fbHits button').count(),0)
   await act('lookup')
   await wait('#fbHits [data-kind=vault]')
   await act('draft','video')
   await wait('#title:visible')
   assert.match(await page.inputValue('#title'),/视频选题 · 潮位/)
   assert.doesNotMatch(await page.inputValue('#source'),/练习区测试资料/)
   await page.evaluate(async()=>{dirty=false;await doAction('home')})
   await open()
   const before=calls.length
   await act('tab','changes')
   await wait('#fbBrief [data-key=changes][aria-pressed=true]')
   await page.evaluate(t=>api('save',{...t,title:'核对观测日期',audited:true}),task)
   await act('task',task.id)
   await wait('#fbStatus:not(:empty)')
   assert.match(await page.innerText('#fbBrief'),/核对观测日期/)
   await act('task',task.id)
   await wait('#pop[open], #stask:not([hidden]), #title:visible')
   assert.deepEqual(errors,[])
   assert.ok(!calls.slice(before).some(c=>/Send|decide|propose|planSave/i.test(c.op)))
   console.log('Firefly brief passed')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
