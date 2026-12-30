'use strict'
// Real local server, anonymous fixtures, no external navigation or audio device.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright')
async function run(){
 const origin='http://127.0.0.1:'+Number(process.argv[2]),mode=process.argv[3]
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
 const page=await browser.newPage({viewport:{width:1190,height:820}})
 const errors=[],requests=[]
 page.setDefaultTimeout(8000)
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 const hub=page.locator('#hub')
 const click=action=>hub.locator('[data-hub='+action+']').click()
 const wait=text=>hub.getByText(text,{exact:false}).first().waitFor()
 const launch=()=>page.locator('[data-home=hub]').click()
 const close=async()=>{
   const closed=page.waitForResponse(r=>r.url()===origin+'/api'&&r.request().postDataJSON().op==='hubClose')
   await page.keyboard.press('Escape')
   assert.ok((await closed).ok())
 }
 const capture=async name=>{
   if(process.env.SYMBIO_TEST_SHOTS)await page.screenshot({path:path.join(process.env.SYMBIO_TEST_SHOTS,mode+'-'+name+'.png')})
 }
 let partial=false,delay
 try{
   if(mode==='home')await page.clock.install()
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
   await page.route('**/api',async route=>{
     const body=route.request().postDataJSON()
     requests.push(body)
     if(body.op==='voiceModels')return route.fulfill({json:{groups:[]}})
     if(body.op==='hubSnapshot'&&partial){
       const response=await route.fetch()
       return route.fulfill({response,json:{...await response.json(),partial:true}})
     }
     if(body.op==='hubOpen'&&delay)await delay
     await route.fallback()
   })
   await page.addInitScript(()=>{
     window.out=[]
     window.webkit={messageHandlers:{voice:{postMessage(packet){
       out.push(packet)
       const {id,op,mic}=packet
       queueMicrotask(()=>{
         if(op==='authorize')VoiceA.signal(id,'authorized',true)
         if(op==='begin')VoiceA.signal(id,'ready',{mic,aec:mic})
       })
     }}}}
   })
   await page.goto(origin)
   await page.locator('[data-home=hub]').waitFor()
   await capture('home')
   if(mode==='voice'){
     await page.locator('[data-va=mic]').click()
     await page.waitForFunction(()=>out.some(p=>p.op==='begin'))
     await page.evaluate(()=>{
       const id=out.find(p=>p.op==='begin').id
       VoiceA.signal(id,'cut',true)
       VoiceA.signal(id,'heard','请打开项目进度。')
     })
   }else if(mode==='installed'){
     await page.fill('#vaText','九个场景的进度')
     await page.press('#vaText','Enter')
   }else await launch()
   await wait('本机正式库')
   if(mode!=='home'){
     assert.ok(await page.evaluate(()=>out.some(p=>p.op==='end')&&!out.some(p=>p.op==='ask')))
     assert.ok(!requests.some(d=>['voicePreview','voiceSend','voicePlan','voiceWorkspace'].includes(d.op)))
   }
   assert.equal(requests.filter(d=>d.op.startsWith('hub')).length,0)
   assert.equal(await hub.locator('[name=hubScene]').count(),9)
   assert.ok(await hub.locator('[data-hub=open]').isDisabled())
   await click('all')
   await click('open')
   await wait('暂无可显示')
   partial=true
   await click('refresh')
   await wait('进度不完整')
   assert.doesNotMatch(await hub.innerText(),/暂无可显示/)
   partial=false
   await close()
   await page.evaluate(()=>doAction('zone'))
   await launch()
   await wait('练习区')
   await click('all')
   await click('open')
   await wait('共 21 项')
   assert.equal(await hub.locator('.hubRow').count(),20)
   assert.doesNotMatch(await hub.innerText(),/已接收|隐去的书名|合成正文|区分客流/)
   await capture('tasks')
   await click('next')
   await wait('第 2 页')
   assert.equal(await hub.locator('.hubRow').count(),1)
   await click('prev')
   await wait('第 1 页')
   await hub.locator('[data-hub=go]').first().click()
   await page.locator('#main[data-view=edit]').waitFor()
   await page.evaluate(()=>doAction('home'))
   async function collaboration(status){
     await launch()
     await hub.locator('[value=media]').check()
     assert.ok(await hub.locator('[data-hub=pick]').isDisabled())
     await hub.locator('[value=read]').check()
     await click('pick')
     await hub.locator('[name=hubTransfer]').check()
     await capture('choose')
     await click('open')
     await wait(status)
     assert.match(await hub.innerText(),/书籍阅读 → 自媒体工作台/)
     assert.doesNotMatch(await hub.innerText(),/隐去的书名|合成正文|区分客流|回传一个实验/)
     await capture('transfer')
   }
   await collaboration('待接收')
   await hub.getByText('去协作箱').click()
   await page.locator('#main[data-view=mail] [data-letter]:focus').waitFor()
   await page.evaluate(()=>{
     const {id,rev}=S.letters[0]
     return api('transition',{actor:'media',move:'accept',id,rev})
   })
   await page.evaluate(()=>doAction('home'))
   await page.setViewportSize({width:375,height:690})
   await collaboration('已接收，等回执')
   assert.ok(await hub.evaluate(el=>el.scrollWidth<=el.clientWidth))
   await capture('narrow')
   await page.evaluate(()=>{
     const {id,rev}=S.letters[0]
     return api('bookLetterWithdraw',{scene:'read',id,rev,reason:'演示撤回'})
   })
   await hub.getByText('去协作箱').click()
   await wait('进度已变化')
   await click('refresh')
   await wait('已撤回')
   assert.doesNotMatch(await hub.innerText(),/已接收|等回执|去协作箱|书籍阅读 →/)
   await close()
   await launch()
   await click('all')
   let resume
   delay=new Promise(resolve=>{resume=resolve})
   const opening=page.waitForRequest(r=>r.url()===origin+'/api'&&r.postDataJSON().op==='hubOpen')
   await click('open')
   await opening
   const closed=close()
   await page.locator('#hmodal[open]').waitFor({state:'detached'})
   await launch()
   resume()
   await closed
   await wait('本次查看哪些场景')
   assert.equal(await hub.locator('.hubRow').count(),0)
   if(mode==='home'){
     await click('all')
     await click('open')
     await wait('共 21 项')
     await page.clock.fastForward(601000)
     await wait('本次查看已到期')
     assert.equal(await hub.locator('.hubRow').count(),0)
   }
   await page.keyboard.press('Escape')
   await page.locator('[data-home=history]').click()
   await page.locator('#hcaption').getByText('最近访问').waitFor()
   await page.keyboard.press('Escape')
   await page.setViewportSize({width:1050,height:820})
   const editor=page.locator('#commitments')
   const press=async title=>editor.getByRole('button',{name:title,exact:true}).first().click()
   const fill=(name,value)=>editor.locator('[name='+name+']').fill(value)
   const checkText=text=>editor.getByText(text,{exact:false}).first().waitFor()
   const save=async()=>{
     await press('预览保存')
     await press('确认保存')
     await editor.locator('#cmPreview').waitFor({state:'hidden'})
   }
   if(mode==='installed'){
     await page.fill('#vaText','打开目标与项目')
     await page.press('#vaText','Enter')
   }else await page.locator('[data-home=projects]').click()
   await press('目标')
   await press('新建目标')
   await fill('title','让阅读成果可复用')
   await fill('success','交付一期视频')
   await press('预览保存')
   await press('返回修改')
   assert.equal(await editor.locator('[name=title]').inputValue(),'让阅读成果可复用')
   await save()
   await checkText('交付一期视频')
   await press('可用时间')
   await press('登记时间')
   await fill('minutes','90')
   await fill('reservedMin','20')
   await save()
   await checkText('还可安排 70 分钟')
   await press('项目')
   await press('新建项目')
   await fill('brief','本周五前在视频制作交付开场，90 分钟')
   await press('提取日期、场景和分钟数')
   await checkText('候选日期 2026-01-02')
   await fill('title','视频开场样稿')
   await editor.locator('[name=goalId]').selectOption({index:1})
   await fill('criteria','开场能试听\n引用已复核')
   await fill('deadlineAt','2026-02-01T17:00')
   await capture('draft')
   await save()
   await press('查看项目')
   await press('启动')
   await press('确认保存')
   await press('暂停')
   await press('确认保存')
   await press('继续')
   await press('确认保存')
   await checkText('提交验收')
   await capture('project')
   await page.keyboard.press('Escape')
   await page.setViewportSize({width:375,height:690})
   await page.locator('[data-home=projects]').click()
   await checkText('视频开场样稿')
   await capture('narrow-project')
   assert.ok(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth))
   await page.keyboard.press('Escape')
   await page.evaluate(()=>doAction('zone'))
   await page.locator('[data-home=projects]').click()
   await checkText('新建项目')
   assert.doesNotMatch(await editor.innerText(),/视频开场样稿/)
   await page.keyboard.press('Escape')
   assert.deepEqual(errors,[])
   console.log(mode,'progress UI passed')
 }catch(error){
   await capture('error')
   console.error(mode,(await page.locator('body').innerText()).slice(-480))
   throw error
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
