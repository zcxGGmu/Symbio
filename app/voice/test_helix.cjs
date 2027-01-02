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
 const sent=[],previews=[]
 const answer=[
   '先听一遍海风，再决定第一句话从哪里开始。风声可以留得比画面稍长，让观众在看到海岸之前，先知道自己站在哪里。',
   '第一段只写近处。比如从一块被浪花打湿的石头开始，视线跟着退去的水线往外走。先别解释潮汐，等到画面里出现第二条水线，再提出问题。',
   '第二段交给远处的灯塔。回看第一段，找出一处声音和画面同时给出了相同信息的地方，试着把那句旁白拿掉。把两个版本各放一遍，听听节奏有什么变化。',
   '片尾可以回到最初的石头。这一次，水已经退下去，只留下石缝里的一小片天空。'
 ].join('\n\n')
 await page.route('**/api',r=>{
   const body=r.request().postDataJSON()
   if(body.op==='voiceModels')return r.fulfill({json:{groups:[{id:'dsh',model:'test-dsh',models:[{id:'test-dsh',efforts:['default'],effort:'default'}]}]}})
   if(body.op==='voicePreview'){
     previews.push(body)
     return r.fulfill({json:{ticket:'test',prompt:body.question,instructions:'离线测试',runtime:{provider:'离线测试'}}})
   }
   if(body.op==='voiceSend'){
     sent.push(body)
     return r.fulfill({json:{text:'<think>不可显示</think>'+answer}})
   }
   return r.fallback()
 })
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
         box('#ftOpen').width>50,box('#ftOpen').right<=box('.hfind').left+1,
         box('#fxOpen').width>50,box('#fxOpen').right<=box('.hfind').left+1,
         box('#vaWelcome .fb-entry').width>60,box('#vaWelcome .fb-entry').left>=box('#vaWelcome h1').right-1,
         box('.va-right').top>=links.bottom-1,box('#vaTasks').top>=tasks.bottom-1,
         box('#vaText').width>100,document.documentElement.scrollWidth<=innerWidth]
     })
     assert.ok(boxes.every(Boolean),width+' desktop layout '+boxes)
     await click('#fxOpen')
     await page.waitForSelector('#fxQuery')
     if(width===815)await shot('tools-compact')
     for(const tab of ['research','files','system','records']){
       await click('[data-fx=tab][data-i='+tab+']')
       await page.waitForSelector('[data-fx=tab][data-i='+tab+'][aria-pressed=true]')
       assert.ok(await page.evaluate(()=>['.ft-body','#fxTools','#fxPanel'].every(s=>{
         const el=document.querySelector(s)
         return el.scrollWidth<=el.clientWidth+1
       })),width+' tool center '+tab)
     }
     await page.keyboard.press('Escape')
     await click('#ftOpen')
     await page.waitForSelector('#ftGoal')
     assert.ok(await page.evaluate(()=>{
       const form=document.getElementById('ftWork'),bounds=document.getElementById('hmodal').getBoundingClientRect()
       return bounds.left>=0&&bounds.right<=innerWidth+1&&bounds.bottom<=innerHeight+1&&form.scrollWidth<=form.clientWidth+1
     }),width+' team window')
     if(width===815)await shot('team-compact')
     await click('#ftDesk [data-ft=routeNew]')
     await page.waitForSelector('#frGoal')
     await page.fill('#frGoal','追踪潮线变化，策划观察专题')
     assert.ok(await page.evaluate(()=>{
       const form=document.getElementById('ftWork'),body=form.closest('.ft-body')
       const right=body.getBoundingClientRect().right
       return form.scrollWidth<=form.clientWidth+1&&body.scrollWidth<=body.clientWidth+1&&
         [...form.querySelectorAll('.fr-step input,.fr-step select')].every(e=>e.getBoundingClientRect().right<=right+1)
     }),width+' milestone form')
     if(width===815)await shot('route-compact')
     await page.keyboard.press('Escape')
     await click('#vaWelcome .fb-entry')
     await page.waitForSelector('#fbBrief nav')
     for(const tab of ['today','focus','links','plan','alerts']){
       await click('#fbBrief nav [data-key='+tab+']')
       if(tab==='alerts')await click('#fbSettings summary')
       assert.ok(await page.evaluate(()=>{
         const root=document.getElementById('fbBrief'),dialog=document.getElementById('hmodal')
         const b=dialog.getBoundingClientRect()
         return b.left>=0&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1&&root.scrollWidth<=root.clientWidth+1
       }),width+' daily brief '+tab)
     }
     await page.keyboard.press('Escape')
   }
   await click('[data-home=filter][data-key="2"]')
   assert.equal(await page.locator('.htask').count(),0)
   await click('[data-home=filter][data-key="1"]')
   assert.equal(await page.locator('.htask').count(),4)
   await click('#htheme')
   await shot('light')
   await click('#ftOpen')
   await page.waitForSelector('#ftGoal')
   await shot('team-light')
   await click('#ftDesk [data-ft=routeNew]')
   await page.waitForSelector('#frGoal')
   await shot('route-light')
   await page.keyboard.press('Escape')
   await click('#vaWelcome .fb-entry')
   await page.waitForSelector('#fbBrief nav')
   await shot('brief-light')
   await page.keyboard.press('Escape')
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
   const focus='[data-va=focus]'
   const ask=async text=>{await page.fill('#vaText',text);await page.press('#vaText','Enter')}
   await click(focus)
   await page.waitForSelector('#ffReading')
   await page.keyboard.press('Escape')
   assert.equal(await page.locator('#ffReading').isVisible(),false)
   await ask('怎样写一段从海风开始的旁白？')
   await page.waitForSelector('[data-va=approve]')
   await click(focus)
   assert.equal(sent.length,0)
   assert.equal(await page.locator('#htaskpanel').isVisible(),false)
   await shot('consent')
   await click('[data-va=approve]')
   await page.waitForSelector('#ffTurns:has-text("石缝")')
   assert.equal(sent.length,1)
   assert.equal(await page.locator('#ffTurns article:last-child div').textContent(),answer)
   assert.equal(await page.evaluate(()=>out.some(p=>p.text?.includes('石缝'))),false)
   assert.equal(await page.evaluate(()=>out.findLast(p=>p.op==='begin').mic),false)
   await click(focus)
   await click('#ffReadMore')
   for(const [width,height] of [[1440,900],[815,622]]){
     await page.setViewportSize({width,height})
     await click(focus)
     await click('#ffReadMore')
     await shot('reading-'+width)
     assert.ok(await page.evaluate(()=>{
       const box=s=>document.querySelector(s).getBoundingClientRect()
       return box('#ffTurns article:last-child').top<box('#ffTurns').bottom-90&&
         box('#ffTurns').height>100&&box('#ffTurns').left>=box('#vaForm').right&&
         box('#vaHost').height>120&&box('#vaContext').bottom<=innerHeight
     }))
   }
   await ask('给我另一个开头')
   await page.waitForSelector('[data-va=approve]')
   assert.ok(previews.at(-1).history[0].reply.length<=196)
   assert.ok(!JSON.stringify(previews).includes('石缝'))
   await page.keyboard.press('Escape')
   await page.waitForSelector('#htaskpanel')
   assert.equal(await page.locator('#ffTurns').textContent(),'')
   assert.equal(sent.length,1)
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
   await page.unroute('**/voice/firefly.bin')
   await page.goto(origin+'/exercise-link')
   const checks=[]
   page.on('request',r=>{
     if(r.url()===origin+'/api'&&r.method()==='POST'){
       const op=r.postDataJSON()?.op
       if(['hubAttention','teamList','teamRouteAlerts','toolCatalog'].includes(op))checks.push(op)
     }
   })
   await page.goto(origin)
   await page.waitForSelector('#hAttention:has-text("本机项目需单独打开")')
   await click('#ftOpen')
   await page.waitForSelector('#ftDesk [data-ft=unlock]')
   assert.equal(await page.locator('#ftGoal').count(),0)
   await page.keyboard.press('Escape')
   await click('#fxOpen')
   await page.waitForSelector('#ftDesk [data-ft=unlock]')
   assert.equal(await page.locator('#fxTools').count(),0)
   await page.keyboard.press('Escape')
   await click('#vaWelcome .fb-entry')
   await page.waitForSelector('#fbBrief [data-fb=local]')
   assert.equal(await page.locator('#fbBrief nav').count(),0)
   assert.deepEqual(checks,[])
   await click('#fbBrief [data-fb=local]')
   await page.waitForSelector('#fbBrief nav')
   assert.equal(await page.locator('#fbBrief .fb-row').count(),0)
   await page.keyboard.press('Escape')
   await click(focus)
   await page.waitForSelector('#ffReading')
   await click(focus)
   await click('#hAttention')
   await page.waitForSelector('#commitments:has-text("打开语音版本机库")')
   await page.keyboard.press('Escape')
   assert.deepEqual(checks,['teamRouteAlerts']) // explicit local brief only
   assert.deepEqual(errors,[])
   console.log('OK: Firefly dashboard, portrait, focus, approvals, long replies, session cleanup, fallback and linked isolation')
 }catch(e){await shot('failure');throw e}
 finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
