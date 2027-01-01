// Run with python3 -B voice/test_ui.py --center in an isolated practice store.
'use strict'
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
 const page=await browser.newPage({viewport:{width:1440,height:900}})
 page.setDefaultTimeout(5500)
 const origin='http://127.0.0.1:'+Number(process.argv[2])
 const errors=[],calls=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 await page.route('**/*',async r=>{
   if(new URL(r.request().url()).origin!==origin)return r.abort()
   if(r.request().url()===origin+'/api'){
     const body=r.request().postDataJSON()
     calls.push(body.op)
     if(body.op==='voiceModels')return r.fulfill({json:{groups:[]}})
     if(body.op==='knowledgeList'&&body.q==='缓慢')await new Promise(resolve=>setTimeout(resolve,800))
   }
   return r.continue()
 })
 await page.addInitScript(()=>{
   localStorage.setItem('symbio.interface.v1','helix')
   localStorage.setItem('symbio.voice.still','1')
   window.webkit={messageHandlers:{voice:{postMessage({id,op}){
     queueMicrotask(()=>{
       if(op==='begin')VoiceA.signal(id,'ready',{mic:false,aec:false})
       if(op==='speak')VoiceA.signal(id,'playing',true)
     })
   }}}}
 })
 const shot=async name=>{
   if(!process.env.SYMBIO_TEST_SHOTS)return
   await page.waitForTimeout(160)
   await page.screenshot({path:path.join(process.env.SYMBIO_TEST_SHOTS,'center-'+name+'.png')})
 }
 const click=s=>page.locator(s).first().click(),wait=s=>page.waitForSelector(s)
 const key=k=>page.keyboard.press(k)
 const find=async q=>{await key('Meta+k');await page.fill('#hquery',q)}
 const back=async()=>{await page.evaluate(()=>SymbioDesktop.perform('home'));await wait('#vaDesk')}
 try{
   await page.goto(origin)
   await wait('.firefly')
   await page.evaluate(async()=>{
     await switchZone(true)
     const data={scene:'read',title:'海岸观察手册',author:'季青',edition:'初版',format:'md',synthetic:true,
       text:'# 清晨\n观察海面上的第一缕光。\n记录风向。\n# 暮色\n潮线再次升高。'}
     const {confirmation}=await api('bookImportPreview',data)
     const {item}=await api('bookImport',{...data,confirmation})
     const address={scene:'read',book:item.book,version:item.version,chapter:'c2'}
     const book=await api('bookOpen',address)
     await api('bookMarkSave',{...address,editionRev:item.rev,rev:0,revision:book.revision,
       kind:'highlight',anchors:[book.paragraphs.at(-1).anchor],thought:'海岸的昼夜变化，能否用两个固定镜头对照？'})
     await api('reviewSave',{scene:'review',note:{topic:'reading',title:'海岸走访复盘',date:S.today,
       body:'下次沿潮线做一次定点记录。',star:false,archived:false,rev:0}})
     await api('knowledgeAdd',{scene:'review',title:'海岸潮位资料',body:'观测记录显示，水位比前日升高三厘米。'})
     await api('knowledgeAdd',{scene:'review',title:'缓慢变化的指标',body:'供延迟测试使用。'})
     await api('save',{scene:'video',title:'海岸短片 · 选定拍摄位置',step:S.scenes.video.steps[0],
       state:'进行中',due:'2026-05-01',fields:['','','','']})
     await sync();home()
   })
   await find('缓慢')
   await page.waitForTimeout(250)
   await page.fill('#hquery','海岸')
   await wait('#hresults [data-act=findKnowledge]')
   await page.waitForTimeout(700)
   assert.equal(await page.locator('#hresults button').count(),5)
   assert.doesNotMatch(await page.innerText('#hresults'),/缓慢/)
   await shot('search')
   await key('ArrowDown')
   assert.equal(await page.getAttribute('#hquery','aria-activedescendant'),'ffOpt1')
   await key('Enter')
   await wait('#books .lib main')
   assert.match(await page.locator('#books .lib').innerText(),/海岸观察手册/)
   await back()
   await find('固定镜头')
   await wait('[data-act=findBook]')
   await key('Enter')
   await wait('#books .inUse')
   assert.match(await page.locator('#books .lib main').innerText(),/潮线再次升高/)
   await back()
   await find('走访')
   await click('#hresults [data-act=reviewNote]')
   await wait('body.rv-mode')
   await back()
   await find('三厘米')
   await click('#hresults [data-act=findKnowledge]')
   await wait('body.kn-mode')
   await wait('#main:has-text("水位比前日升高") , #studio:has-text("水位比前日升高")')
   await back()
   await click('#htheme')
   await click('.hfind')
   await click('#ffFind [data-filter="7"]')
   await shot('commands')
   await key('Escape')
   await click('#htheme')
   await find('新建任务')
   await key('Enter')
   await wait('#pop[open]')
   await key('Escape')
   assert.equal(calls.includes('voiceSend'),false)
   assert.deepEqual(errors,[])
   console.log('OK: isolated local search, filters, keyboard selection, stale replies, books, annotations, notes, knowledge and shortcuts')
 }catch(e){
   console.error(calls.slice(-16))
   await shot('failure')
   throw e
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
