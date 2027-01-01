'use strict'
// Use the same temporary data and restricted action list as the voice UI suite.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
 const page=await browser.newPage({viewport:{width:1360,height:920}})
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 page.setDefaultTimeout(5500)
 const origin='http://127.0.0.1:'+Number(process.argv[2])
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
 const shot=async name=>{
   if(process.env.SYMBIO_TEST_SHOTS){
     await page.waitForTimeout(240)
     await page.screenshot({path:path.join(process.env.SYMBIO_TEST_SHOTS,'desk-'+name+'.png')})
   }
 }
 const check=async (skin,theme)=>{
   await page.waitForSelector(`html[data-skin="${skin}"][data-theme="${theme}"]`)
   assert.equal(await page.locator('.orb-art:visible').count(),skin==='orbit'?3:0)
   assert.equal(await page.locator('.hposter:visible').count(),skin==='orbit'?0:3)
 }
 const click=sel=>page.locator(sel).first().click()
 try{
   await page.emulateMedia({colorScheme:'light'})
   await page.addInitScript(()=>localStorage.setItem('symbio.voice.speaker.v1','Uncle_Fu'))
   await page.goto(origin)
   await page.waitForSelector('#vaDesk')
   await check('orbit','dark')
   await page.waitForSelector('#hscenes .hbrand .sylogo')
   assert.equal(await page.locator('.orb-mark').count(),0)
   await shot('home')
   await click('#vaSpeaker')
   assert.equal(await page.locator('#vaVoices input:checked').inputValue(),'Tingting')
   await page.keyboard.press('Escape')
   await click('#hobserve')
   await page.waitForSelector('#hmodal[open]')
   await shot('observe')
   await page.keyboard.press('Escape')
   await click('.hfind')
   await page.waitForSelector('#hmodal[open]')
   await shot('search')
   await page.keyboard.press('Escape')
   await page.evaluate(()=>Settings.open('appearance'))
   await shot('settings')
   await click('[data-interface=helix]')
   await check('orbit','dark')
   await page.waitForSelector('html[data-helix] [data-interface=helix][aria-pressed=true]')
   await click('#closeSettings')
   await shot('helix')
   await click('#htheme')
   await page.reload()
   await page.waitForSelector('html[data-helix] #vaDesk')
   await check('orbit','light')
   // A missing enhancement must never erase the saved interface or change Orbit's own palette.
   await page.route('**/helix.css',r=>r.abort())
   await page.reload()
   await page.waitForSelector('html:not([data-helix]) #vaDesk')
   await check('orbit','dark')
   assert.equal(await page.evaluate(()=>localStorage.getItem('symbio.interface.v1')),'helix')
   await page.unroute('**/helix.css')
   await page.reload()
   await page.waitForSelector('html[data-helix] #vaDesk')
   await page.evaluate(()=>Settings.open('appearance'))
   for(const skin of ['classic','lanhuan','orbit']){
     await click(`[data-interface="${skin}"]`)
     assert.equal(await page.locator('html[data-helix]').count(),0)
     await check(skin,skin==='orbit'?'dark':'light')
   }
   await click('#appearance [data-mode=light]')
   await click('#closeSettings')
   await check('orbit','light')
   await shot('light')
   await page.reload()
   await page.waitForSelector('#vaDesk')
   await check('orbit','light')
   await click('#htheme')
   await check('orbit','dark')
   for(const width of [860,1060,1200,1440]){
     await page.setViewportSize({width,height:840})
     await page.waitForTimeout(125)
     const expectRail=width<900?'drawer':width<1190?'mini':'full'
     await page.waitForSelector('body[data-rail='+expectRail+']')
     await shot(width)
     const clear=await page.evaluate(()=>{
       const box=s=>document.querySelector(s).getBoundingClientRect()
       return box('#vaForm').right<=box('#vaSpeaker').left&&box('#vaText').width>110&&box('.va-right').bottom<box('#vaForm').top&&
         box('.va-left').right<=box('.va-right').left
     })
     assert.ok(clear,'overlapping home controls at '+width)
     if(expectRail==='drawer'){
       await click('#railSwitch')
       await page.waitForSelector('#railDrawer[open] .hbrand .sylogo')
       await page.keyboard.press('Escape')
     }
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
   }
   await page.evaluate(()=>switchZone(true))
   for(const name of ['career','review','inspiration','video','read','invest','radar','film','media']){
     await page.evaluate(id=>doAction('workspace',id),name)
     const ready={
       video:'#production[data-skin=orbit] .base .nav',
       media:'#production[data-skin=orbit] .base .nav',
       read:'#books>[data-skin=orbit] .desk',
       review:'.rv-cover .rv-stream',
       invest:'#investment[data-skin=orbit][data-theme=冰蓝] .onboard'
     }
     await page.waitForSelector(ready[name]||'#studio .widget .cx-box')
     assert.equal(await page.getByText('当前为临时练习',{exact:false}).count(),0)
     await shot(name)
   }
   await page.route('**/orbit.css',r=>r.abort())
   await page.reload()
   await page.waitForSelector('#vaDesk')
   await check('lanhuan','light')
   assert.equal(await page.evaluate(()=>localStorage.getItem('symbio.interface.v1')),'orbit')
   assert.deepEqual(errors,[])
   console.log('OK: Orbit, legacy themes, persisted mode, four widths, dialogs and workspace navigation')
 }catch(error){
   await shot('failure')
   throw error
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
