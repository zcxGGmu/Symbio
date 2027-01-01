// Run against VoiceTest with a temporary practice library and a local speech bridge.
'use strict'
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')

async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
 const page=await browser.newPage({viewport:{width:1440,height:900}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(6000)
 const origin='http://127.0.0.1:'+Number(process.argv[2])
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
 const shot=async name=>{
   if(!process.env.SYMBIO_TEST_SHOTS)return
   await page.waitForTimeout(250)
   await page.screenshot({path:path.join(process.env.SYMBIO_TEST_SHOTS,'helix-'+name+'.png')})
 }
 const click=s=>page.locator(s).first().click()
 try{
   await page.addInitScript(()=>{
     localStorage.setItem('symbio.interface.v1','helix')
     window.out=[]
     window.webkit={messageHandlers:{voice:{postMessage(packet){
       out.push(packet)
       const {id,op,mic}=packet
       queueMicrotask(()=>{
         if(op==='authorize')VoiceA.signal(id,'authorized',true)
         if(op==='begin')VoiceA.signal(id,'ready',{mic,aec:mic})
         if(op==='speak')VoiceA.signal(id,'playing',true)
       })
     }}}}
   })
   await page.goto(origin)
   await page.waitForSelector('html[data-helix] #vaDesk')
   await page.evaluate(async()=>{
     await switchZone(true)
     for(const [scene,title] of [['read','核对第三章的回款假设'],['media','给母稿补一条反例'],['video','试听开场的第一句话'],['review','整理上周的观察笔记']]){
       await api('save',{title,scene,state:'进行中',fields:['练习样例','','',''],step:S.scenes[scene].steps[0]})
     }
     await sync()
     home()
   })
   await page.waitForSelector('#htaskpanel .htask')
   const portrait='#avatar[data-vertices="15872"]'
   await page.waitForSelector(portrait)
   for(const [width,height] of [[1440,900],[815,622],[1280,800],[1580,990]]){
     await page.setViewportSize({width,height})
     await page.waitForTimeout(140)
     await shot(width)
     const boxes=await page.evaluate(()=>{
       const box=s=>document.querySelector(s).getBoundingClientRect()
       const tasks=box('#htaskpanel'),input=box('#vaForm'),links=box('.hsection')
       return [tasks.right<=input.left,links.left>=input.right,
         box('.va-right').top>=links.bottom-1,box('#vaTasks').top>=tasks.bottom-1,
         box('#vaText').width>100,document.documentElement.scrollWidth<=innerWidth]
     })
     assert.ok(boxes.every(Boolean),width+' desktop layout '+boxes)
   }
   await click('[data-home=filter][data-key="2"]')
   assert.equal(await page.locator('.htask').count(),0)
   await click('[data-home=filter][data-key="1"]')
   assert.equal(await page.locator('.htask').count(),4)
   await click('#htheme')
   await shot('light')
   await click('#htheme')
   const preview='.ff-tools button:first-child',detail='.ff-tools button:last-child'
   await click(preview)
   await page.waitForSelector('.firefly[data-pose=head]')
   await shot('portrait')
   await click(detail)
   await page.waitForTimeout(450)
   await shot('eyes')
   const {x,y,width,height}=await page.locator(portrait).boundingBox()
   await page.mouse.move(x+width/2,y+height/2)
   await page.mouse.down()
   await page.mouse.move(x+width/2+55,y+height/2-15,{steps:4})
   await page.mouse.up()
   await page.keyboard.press('Escape')
   await page.waitForSelector('.firefly[data-pose=ring]')
   assert.equal(await page.evaluate(()=>out.some(p=>['begin','authorize'].includes(p.op))),false)
   await click('[data-va=motion]')
   await click(portrait)
   await page.waitForSelector('[data-phase=speaking] .firefly[data-pose=head]')
   assert.equal(await page.locator('.hsection').isVisible(),false)
   assert.equal(await page.evaluate(()=>out.filter(p=>p.op==='begin'&&p.mic).length),1)
   await shot('talk')
   await click('[data-va=end]')
   await page.waitForSelector('[data-phase=idle] .firefly[data-pose=ring]')
   assert.equal(await page.evaluate(()=>out.at(-1).op),'end')
   const switchSkin=skin=>page.evaluate(newValue=>window.dispatchEvent(
     new StorageEvent('storage',{key:'symbio.interface.v1',newValue})),skin)
   await switchSkin('orbit')
   await page.waitForSelector('#avatar:not([data-vertices])')
   await switchSkin('helix')
   await page.waitForSelector(portrait)
   assert.equal(await page.locator('#vaHost canvas').count(),1)
   await page.route('**/voice/firefly.bin',route=>route.abort())
   await page.reload()
   await page.waitForSelector('html[data-helix] #avatar:not([data-vertices])')
   assert.equal(await page.locator('#vaText').isEnabled(),true)
   assert.deepEqual(errors,[])
   console.log('OK: Firefly desktop layout, practice tasks and appearance')
 }catch(e){await shot('failure');throw e}
 finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
