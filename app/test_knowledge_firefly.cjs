'use strict'
// python3 -B test_knowledge_firefly.py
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
 const press=a=>click('#kn [data-kn="'+a+'"]:visible')
 const shot=async name=>{
   if(!process.env.SYMBIO_TEST_SHOTS)return
   await page.waitForTimeout(200)
   await page.screenshot({path:path.join(process.env.SYMBIO_TEST_SHOTS,'vault-'+name+'.png')})
 }
 try{
   await page.addInitScript(()=>localStorage.setItem('symbio.interface.v1','helix'))
   await page.goto(origin)
   await wait('#hcontent')
   await page.evaluate(()=>document.documentElement.classList.add('desktop'))
   await page.evaluate(async()=>{
     await switchZone(true)
     await doAction('workspace','review')
   })
   const enter=()=>click('[data-rv=topic][data-value=knowledge], [data-rv=knowledgeFolder][data-value=""]')
   await enter()
   await wait('.fh-empty')
   await shot('empty')
   const records=await page.evaluate(async()=>{
     const records=[]
     for(const [title,subject,kind,question,body] of [
       ['低潮之后的沙洲','读书研习','个人笔记','潮线如何影响候鸟觅食？','沿着岸边步行，潮水刚退的沙洲上出现了第一群白鹭。\n\n相同位置的记录要同时标明时间、潮位与天气。'],
       ['港口的吞吐量与季节性','投资研究','文章','潮线如何影响港口？','在港口观察水位涨落和船舶靠泊时间。不能只根据吞吐量推断需求。'],
       ['镜头里的潮汐','影像创作','视频','怎样用画面表达时间？','从清晨到傍晚，固定机位记录岸线的移动。'],
       ['海岸步行记录','自然观察 / 海洋','实测','潮线如何影响候鸟觅食？','涨潮时鸟群逐渐往石滩移动。\n\n记录点的潮线每天都在变化，需要重复观测。'],
       ['迁徙路径的空间记忆','自然观察 / 生态','论文','鸟类如何分辨方向？','观察样本来自三片不同栖息地，尚不能排除天气影响。'],
       ['潮线与候鸟的觅食窗口','自然观察 / 海洋','研究报告','潮线如何影响候鸟觅食？','## 观测结果\n\n清晨潮水退去后，鸟群集中在潮间带觅食。随着潮线推进，鸟群逐渐向高处转移。\n\n## 仍需验证\n\n一周内的记录不足以区分潮位和日照的影响。']
     ]){
       const row=await api('knowledgeAdd',{scene:'review',title,subject,kind,question,body,coverage:'摘要',tags:'观察'})
       records.push({id:row.id,title,rev:row.rev})
     }
     await doAction('home')
     await doAction('workspace','review')
     return records
   })
   if(!await page.locator('#kn').count())await enter()
   await wait('#kn .fh-row:nth-child(6)')
   await wait('#kdCompact[aria-expanded=false]')
   await click('#kdCompact')
   await wait('#kdCompact[aria-expanded=true]')
   await click('#kdCompact')
   await shot('initial')
   await click('#htheme')
   await shot('light')
   await click('#htheme')
   for(const width of [920,1060,1280,1500]){
     await page.setViewportSize({width,height:900})
     await page.waitForTimeout(120)
     assert.ok(await page.evaluate(()=>['#knPage','.fh-hub','.fh-nav','.fh-filters','.fh-row'].every(s=>{
       const el=document.querySelector(s)
       return el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollHeight<=innerHeight+1
     })),'Layout at '+width)
   }
   await page.selectOption('#fhKind','论文')
   assert.equal(await page.locator('.fh-row').count(),1)
   await page.selectOption('#fhKind','全部类型')
   await click('.fh-filters [data-value=已收藏]')
   await wait('.fh-empty')
   await press('fhHome')
   await wait('.fh-row')
   await page.fill('#fhFind input','重复观测')
   await page.press('#fhFind input','Enter')
   await wait('.fh-row:has-text("重复观测")')
   assert.equal(await page.locator('.fh-row').count(),1)
   await press('fhHome')
   await wait('.fh-row:nth-child(6)')
   const open=i=>click('.fh-row[data-value="'+records[i].id+'"]')
   await open(5)
   await wait('#knBody:has-text("潮间带觅食")')
   await shot('reader')
   await press('focus')
   await wait('.kn-focus #knBody')
   await press('focus')
   await press('index')
   await wait('.fh-hub h1:has-text("自然观察")')
   await press('kbHome')
   await wait('#knPage :text("今日收集")')
   await press('fhHome')
   await wait('.fh-row:nth-child(6)')
   console.log('OK: empty state, filters, local full-text search, folder, focus, daily collection and desktop layouts')
   await page.evaluate(async()=>{
     const data={scene:'read',title:'海岸观测手记',author:'苏澄',edition:'初版',format:'md',synthetic:true,
       text:'# 海岸\n清晨的水位较低。\n候鸟飞向远处的沙洲。'}
     const {confirmation}=await api('bookImportPreview',data)
     const {item}=await api('bookImport',{...data,confirmation})
     const ref={scene:'read',book:item.book,version:item.version,chapter:'c1'}
     const book=await api('bookOpen',ref)
     await api('bookMarkSave',{...ref,editionRev:item.rev,rev:0,revision:book.revision,
       kind:'highlight',anchors:[book.paragraphs.at(-1).anchor],thought:'潮线旁的鸟群需要定点观察。'})
     await api('reviewSave',{scene:'review',note:{topic:'reading',title:'潮线考察复盘',date:S.today,
       body:'下次也记录天气。',star:false,archived:false,rev:0}})
     for(const [scene,title] of [['invest','潮线变化与港口运营'],['video','潮线上的一天']])
       await api('save',{scene,title,step:S.scenes[scene].steps[0],state:'进行中',fields:['','','','']})
   })
   await open(5)
   const count=()=>calls.filter(c=>c.op==='bookThoughts').length
   const before=count()
   await press('fhLinks')
   assert.equal(await page.inputValue('#fhTerm'),'潮线如何影响候鸟觅食？')
   assert.equal(count(),before)
   await click('#fhLookup')
   await wait('#fhHits [data-type=knowledge]:has-text("同一问题")')
   await page.fill('#fhTerm','潮线')
   await page.press('#fhTerm','Enter')
   for(const title of ['海岸观测手记','潮线考察复盘','潮线上的一天','潮线变化与港口运营'])
     await wait('#fhHits button:has-text("'+title+'")')
   await shot('links')
   await page.evaluate(r=>api('knowledgeUpdate',{scene:'review',id:r.id,rev:r.rev,patch:{star:true}}),records[3])
   await click('#fhHits button:has-text("海岸步行记录")')
   await wait('#fhState:has-text("资料已变更")')
   await click('#fhLookup')
   await click('#fhHits button:has-text("海岸步行记录")')
   await wait('#knBody:has-text("重复观测")')
   await press('fhHome')
   await wait('.fh-row:nth-child(6)')
   console.log('OK: explicit same-question lookups link notes, local book thoughts, investment and creative tasks')
   await press('fhLinks')
   await page.fill('#fhTerm','潮线')
   await click('#fhLookup')
   await click('#fhHits [data-type=book]')
   await wait('#books .keptThought:has-text("鸟群需要定点")')
   assert.equal(calls.filter(r=>r.op.endsWith('Generate')||r.op==='aiPanelSend').length,0)
   assert.deepEqual(errors,[])
 }catch(e){
   console.error(calls.slice(-15).map(r=>r.op),await page.innerText('body').then(t=>t.slice(-460)))
   await shot('failure')
   throw e
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
