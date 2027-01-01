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
   await act('changes')
   await wait('#fbBrief [data-key=changes][aria-pressed=true]')
   await page.evaluate(t=>api('save',{...t,title:'核对观测日期',audited:true}),task)
   await act('task',task.id)
   await wait('#fbStatus:not(:empty)')
   assert.match(await page.innerText('#fbBrief'),/核对观测日期/)
   await act('task',task.id)
   await wait('#pop[open], #stask:not([hidden]), #title:visible')
   assert.deepEqual(errors,[])
   assert.ok(!calls.some(c=>/Send|decide|propose|planSave/i.test(c.op)))
   console.log('Firefly brief passed')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
