'use strict'
// python3 -B test_observation_ui.py --memory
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
   await page.screenshot({path:path.join(process.env.SYMBIO_TEST_SHOTS,'memory-'+name+'.png')})
 }
 try{
   await page.addInitScript(()=>localStorage.setItem('symbio.interface.v1','helix'))
   await page.goto(origin)
   await wait('#hcontent')
   await page.evaluate(()=>document.documentElement.classList.add('desktop'))
   await page.evaluate(()=>switchZone(true))
   const enter=()=>click('#personalLinks [data-key=rules]')
   await enter()
   await wait('#fmDesk .fm-empty')
   await shot('empty')
   const entries=await page.evaluate(async()=>{
     const rows=[]
     for(const [scene,kind,topic,rule,except,scope] of [
       ['video','判断','海岸短片的开场','先用一段潮水退去的长镜头，让观众看清候鸟出现的位置。','如果有强噪声，换成远景。'],
       ['invest','偏好','先找反证','讨论判断前先列出三条反例。','缺少资料时直接说出来。'],
       ['read','目标','一年读十二本自然笔记','每个月精读一本自然观察笔记，写下一个可复现的问题。','出差时可以顺延一周。'],
       ['review','目标','潮汐如何影响候鸟觅食？','对照潮位、光照和鸟群到访时间，追踪同一处潮间带的变化。','天气或观察点变化时，单独记录。','knowledge'],
       ['review','偏好','复盘时先听我说','先让我完整讲完，再帮我整理事实和感受。','我明确要求建议时，可以直接回答。']
     ]){
       const row=await api('propose',{scene,kind,topic,rule,except,scope,until:'',pin:false,evidence:'本人记录 · 海岸观察计划'})
       rows.push(scene==='video'?row:await api('decide',{...ptr(row),status:'有效'}))
     }
     await doAction('global','rules')
     return rows
   })
   const choose=i=>click('[data-mem="'+entries[i].id+'"]')
   const action=k=>click('#fmDetail [data-act='+k+']')
   const close=()=>click('#cancel')
   await choose(3)
   await shot('desk')
   await click('#htheme')
   await shot('light')
   await click('#htheme')
   for(const width of [920,1060,1280,1500]){
     await page.setViewportSize({width,height:900})
     assert.ok(await page.evaluate(()=>['#fmDesk','.fm-filter','#memlist','#fmDetail','.fm-groups'].every(s=>{
       const el=document.querySelector(s)
       return el.scrollWidth<=el.clientWidth+1
     })), 'desktop '+width)
   }
   await click('[data-group="2"]')
   assert.equal(await page.locator('[data-mem]').count(),1)
   await click('[data-fm-new]')
   assert.equal(await page.inputValue('#memScope'),'knowledge')
   assert.equal(await page.inputValue('#kind'),'目标')
   await close()
   await click('[data-group="0"]')
   await page.fill('#find','反例')
   assert.equal(await page.locator('[data-mem]').count(),1)
   await page.fill('#find','')
   await page.selectOption('#eff','候选')
   await choose(0)
   await action('approve')
   await close()
   assert.equal(await page.locator('[data-mem]').count(),1)
   await action('approve')
   await click('#ok')
   await wait('#fmDetail [data-act=retire]')
   await action('revise')
   await page.fill('#mrule','开头十秒展示潮水退去后的沙洲。')
   await page.fill('#mnote','修改拍摄时间')
   await click('#ok')
   await wait('#fmDetail [data-act=approve]')
   await action('history')
   await wait('#restoreTo')
   await page.selectOption('#restoreTo','2')
   await page.fill('#restoreWhy','保留完整观察过程')
   await click('#ok')
   await wait('#fmDetail .fm-rule:has-text("长镜头")')
   await action('approve')
   await click('#ok')
   await wait('#fmDetail [data-act=retire]')
   await action('retire')
   await click('#ok')
   await wait('#fmDetail .fm-status:has-text("停用")')
   await page.selectOption('#fmScene','')
   await wait('[data-group="3"]')
   await click('[data-group="3"]')
   assert.equal(await page.locator('[data-mem]').count(),2)
   console.log('OK: desktop memory filters, scoped research goals, approval, revision, restore and retirement')
   assert.deepEqual(errors,[])
 }catch(e){
   console.error(calls.slice(-12).map(c=>c.op),await page.innerText('body').then(t=>t.slice(-500)))
   await shot('failure')
   throw e
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
