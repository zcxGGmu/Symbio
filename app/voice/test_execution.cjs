// Run with python3 -B voice/test_ui.py --execution. No mic, provider or public network access.
'use strict'
const {chromium}=require('playwright')
const path=require('node:path')
const assert=require('node:assert/strict')

async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
 const page=await browser.newPage({viewport:{width:1440,height:900}})
 page.setDefaultTimeout(5500)
 const origin='http://127.0.0.1:'+Number(process.argv[2])
 const errors=[],requests=[]
 let delay=false,release,fail=false,count=0
 const calls=op=>requests.filter(r=>r.op===op)
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 await page.route('**/*',async route=>{
   const request=route.request()
   if(new URL(request.url()).origin!==origin)return route.abort()
   if(request.url()!==origin+'/api')return route.continue()
   const data=request.postDataJSON(),op=data.op
   requests.push(data)
   const send=json=>route.fulfill({json})
   if(op==='voiceModels')return send({groups:[{id:'dsh',model:'test',models:[{id:'test',efforts:['default'],effort:'default'}]}]})
   if(op==='voicePreview')return send({ticket:'fixture',runtime:{provider:'测试'},prompt:data.question,instructions:'离线'})
   if(op==='voiceWeather')return send({forecastId:'offline'})
   if(op==='voicePlan'){
     if(fail)return route.fulfill({status:400,json:{error:'资料区暂不可用。'}})
     if(delay)await new Promise(resolve=>{release=resolve})
   }
   if(op==='voiceProgress'&&delay)return send({plan:{scenesRead:count,sceneCount:9}})
   return route.continue()
 })
 await page.addInitScript(()=>{
   localStorage.setItem('symbio.interface.v1','helix')
   localStorage.setItem('symbio.voice.still','1')
   window.out=[]
   window.webkit={messageHandlers:{voice:{postMessage(packet){
     out.push(packet)
     queueMicrotask(()=>{
       const {id,op,mic}=packet
       if(op==='begin')VoiceA.signal(id,'ready',{mic,aec:mic})
       if(op==='speak')VoiceA.signal(id,'playing',true)
     })
   }}}}
 })
 const shot=async name=>{
   if(!process.env.SYMBIO_TEST_SHOTS)return
   await page.waitForTimeout(170)
   await page.screenshot({path:path.join(process.env.SYMBIO_TEST_SHOTS,'execution-'+name+'.png')})
 }
 const click=name=>page.locator('[data-va="'+name+'"]').first().click()
 const wait=selector=>page.waitForSelector(selector)
 const state=name=>wait('#vaContext [data-state="'+name+'"]')
 const ask=async text=>{await page.fill('#vaText',text);await page.press('#vaText','Enter')}
 const seed=async(scene,title)=>page.evaluate(async({scene,title})=>{
   await api('save',{title,scene,state:'进行中',fields:['练习样例','','',''],step:S.scenes[scene].steps[0]})
 },{scene,title})
 const fits=()=>page.evaluate(()=>{
   const box=s=>document.querySelector(s).getBoundingClientRect()
   const panel=box('.ff-exec'),footer=box('.ff-exec-actions'),form=box('#vaForm')
   return panel.left>=form.right&&panel.width>250&&footer.bottom<=innerHeight+1&&
     box('.ff-exec-body').height>180&&box('#vaHost').height>120&&
     document.documentElement.scrollWidth<=innerWidth
 })
 try{
   await page.goto(origin)
   await wait('.firefly')
   await page.evaluate(()=>switchZone(true))
   for(const pair of [['read','摘录第三章的关键论点'],['video','试听开场的第一句话'],['media','给母稿补一条反例'],['review','整理上周的观察笔记']])await seed(...pair)
   await page.evaluate(async()=>{await sync();home()})
   await wait('.firefly')
   await click('agenda')
   await state('review')
   assert.equal(calls('voicePlan').length,0)
   assert.equal(await page.locator('.ff-scenes li').count(),9)
   for(const [width,height] of [[1440,900],[1280,800],[1580,990],[815,622]]){
     await page.setViewportSize({width,height})
     await shot('review-'+width)
     assert.ok(await fits())
   }
   await click('togglePlan')
   await wait('#htaskpanel')
   assert.equal(await page.locator('[data-va=runPlan]').count(),0)
   await click('togglePlan')
   await click('stopPlan')
   await state('cancelled')
   assert.equal(calls('voicePlan').length,0)
   await click('reviewPlan')
   await state('review')
   await click('runPlan')
   await state('done')
   assert.equal(calls('voicePlan').length,1)
   assert.equal(await page.locator('[data-va=planDraft]').count(),3)
   assert.match(await page.innerText('#vaContext summary'),/11 步/)
   await shot('done-815')
   assert.ok(await fits())
   await page.setViewportSize({width:1440,height:900})
   await shot('done')
   await page.click('#htheme')
   await shot('light')
   assert.ok(await fits())
   await page.click('#htheme')
   await page.click('#vaContext summary')
   await page.evaluate(()=>VoiceA.signal(out.findLast(p=>p.op==='begin').id,'played',true))
   await wait('#vaContext details[open]')
   await click('focus')
   await wait('#ffReading')
   await click('togglePlan')
   await state('done')
   await click('summarize')
   await wait('[data-va=approve]')
   assert.equal(calls('voiceSend').length,0)
   assert.deepEqual(calls('voicePreview').at(-1).history,[])
   await ask('汇总阅读和视频进度')
   await state('review')
   await click('runPlan')
   await state('done')
   assert.equal(await page.locator('[data-va=planDraft]').count(),2)
   await seed('read','补读第四章')
   await click('planDraft')
   await state('failed')
   assert.match(await page.innerText('#vaContext'),/已变化/)
   assert.equal(await page.locator('[data-va=editDraft]').count(),0)
   await click('reviewPlan')
   await state('review')
   await click('runPlan')
   await state('done')
   await click('planDraft')
   await wait('[data-va=editDraft]')
   assert.match(await page.innerText('#vaContext'),/未保存/)
   assert.equal(calls('save').length,5)
   await page.keyboard.press('Escape')
   await wait('#htaskpanel')
   assert.equal(await page.locator('.ff-exec').count(),0)

   // Hold the response to exercise intermediate counts and late completions.
   delay=true;count=3
   await click('agenda')
   await state('review')
   await click('runPlan')
   await wait('.ff-scenes li:nth-child(4).is-active')
   const request=calls('voicePlan').at(-1).request
   assert.equal(calls('voiceProgress').at(-1).request,request)
   assert.equal(await page.locator('.ff-scenes .is-done').count(),3)
   await shot('progress')
   count=6
   await wait('.ff-scenes li:nth-child(7).is-active')
   await click('stopPlan')
   await state('cancelled')
   assert.equal(calls('voiceCancel').at(-1).request,request)
   delay=false;release();release=null
   await page.waitForTimeout(400)
   await state('cancelled')
   await click('reviewPlan')
   await state('review')
   delay=true
   await click('runPlan')
   await wait('.ff-scenes li:nth-child(7).is-active')
   const stopped=calls('voicePlan').at(-1).request
   await click('cut')
   await state('cancelled')
   assert.equal(calls('voiceCancel').at(-1).request,stopped)
   delay=false;release();release=null
   await click('reviewPlan')
   await state('review')
   fail=true
   await click('runPlan')
   await state('failed')
   await shot('failed')
   fail=false
   const before=calls('voicePlan').length
   await click('reviewPlan')
   await state('review')
   assert.equal(calls('voicePlan').length,before)
   await ask('结合南京明天下午的天气安排视频拍摄')
   await wait('[data-va=runPlan]:has-text("确认联网执行")')
   await ask('确认执行')
   await state('review')
   assert.equal(calls('voiceWeather').length,0)
   await shot('weather')
   await click('runPlan')
   await state('failed')
   assert.equal(calls('voiceWeather').length,1)
   await click('reviewPlan')
   await wait('[data-va=runPlan]:has-text("确认联网执行")')
   assert.equal(calls('voiceWeather').length,1)
   await click('end')
   await wait('#htaskpanel')
   // The linked reader validates the full batch. Its follow-up remains a draft.
   await page.goto(origin+'/exercise-link')
   await page.goto(origin)
   await wait('[data-va=library]:has-text("断开正式工作台并忘记")')
   await wait('.firefly')
   await ask('汇总阅读和视频进度')
   await state('review')
   assert.match(await page.innerText('.ff-track'),/正式工作台 · 只读/)
   await click('runPlan')
   await state('done')
   assert.equal(calls('voicePlan').at(-1).practice,false)
   assert.ok(calls('voicePlan').at(-1).source)
   assert.doesNotMatch(await page.innerText('#vaContext'),/摘录第三章|试听开场/)
   await ask('取消执行')
   await wait('#vaCaption:has-text("核对已经结束")')
   assert.equal(await page.locator('.ff-exec').count(),0)
   await click('agenda')
   await click('runPlan')
   await state('done')
   await click('planDraft')
   await wait('[data-va=formalDraft]')
   assert.match(await page.innerText('#vaContext'),/未保存/)
   await click('end')
   assert.equal(calls('voiceTaskSave').length,0)
   assert.equal(calls('voiceSend').length,0)
   assert.equal(await page.evaluate(()=>out.some(p=>p.mic||p.op==='authorize')),false)
   assert.deepEqual(errors,[])
   console.log('OK: scope, consent, real receipts, follow-up checks, cancellation, late replies, retries and weather consent')
 }catch(error){
   console.error(await page.locator('#vaContext').innerText({timeout:600}).catch(()=>'no card'))
   await shot('failure')
   throw error
 }finally{if(release)release();await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
