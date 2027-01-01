'use strict'
// python3 -B test_books_firefly.py
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')

async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
 const page=await browser.newPage({viewport:{width:1460,height:930}})
 page.setDefaultTimeout(6500)
 const origin='http://127.0.0.1:'+Number(process.argv[2])
 const errors=[],calls=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 page.on('response',r=>{if(!r.ok())console.error(r.status(),r.request().postDataJSON()?.op||r.url())})
 await page.route('**/*',r=>{
   const url=r.request().url()
   if(new URL(url).origin!==origin)return r.abort()
   if(url===origin+'/api')calls.push(r.request().postDataJSON())
   return r.continue()
 })
 const wait=s=>page.waitForSelector('#books '+s)
 const press=key=>page.locator('#books [data-do="'+key+'"]').first().click()
 const shot=async name=>{
   if(!process.env.SYMBIO_TEST_SHOTS)return
   await page.waitForTimeout(180)
   await page.screenshot({path:path.join(process.env.SYMBIO_TEST_SHOTS,'books-'+name+'.png')})
 }
 const fits=()=>page.evaluate(()=>{
   const root=$('books').firstElementChild.shadowRoot
   return ['.desk','.libBody','.stacks','.ff-filter','.ff-nav'].every(s=>{
     const e=root.querySelector(s)
     return !e||e.scrollWidth<=e.clientWidth+1
   })&&document.documentElement.scrollWidth<=innerWidth+1
 })
 try{
   await page.addInitScript(()=>localStorage.setItem('symbio.interface.v1','helix'))
   await page.goto(origin)
   await page.waitForSelector('#hcontent')
   await page.evaluate(async()=>{
     await switchZone(true)
     await doAction('workspace','read')
   })
   await wait('.ff-study .ff-hero')
   await page.waitForSelector('#books .libProgress',{state:'detached'})
   await shot('empty')
   await page.evaluate(async()=>{
     const examples=[['在旷野中行走','白屿'],['灯塔与航路','方牧'],['植物的夜晚','陆遥'],['慢慢看见','南山'],['声音的形状','林舟'],['潮汐与时间','苏澄']]
     for(const [i,[title,author]] of examples.entries()){
       const data={scene:'read',title,author,edition:'初版',format:i===0?'txt':'md',synthetic:true,
         text:'# 海岸的清晨\n'+title+'。第一缕光落在潮间带，暗色的岩石渐渐显出轮廓。\n沿着栈桥向北走，可以看见浅滩上的白色浪线。每隔一会儿，它就要换一个位置。\n# 观察潮线\n水位上升的时候，岸边的标记先是模糊，然后消失在浪花下面。\n每一次记录，都要注明时间和观测位置。只有这样，才知道两次测量能否直接比较。\n风会改变水面，月亮也会。把每天的观测放在一起，细小的差别便有了节奏。\n# 灯塔以北\n雾气渐渐散去，远处的礁石连成一片。'}
       if(i===5)for(const chapter of ['岩岸与砂砾','海岸植被','一条河的来处','回流与季风','月光下的海面']){
         data.text+='\n# '+chapter+'\n沿岸的风在午夜渐渐停了。'
       }
       const {confirmation}=await api('bookImportPreview',data)
       const {item}=await api('bookImport',{...data,confirmation})
       if(i!==2&&i!==5)continue
       const address={scene:'read',book:item.book,version:item.version,chapter:'c2'}
       const b=await api('bookOpen',address)
       const ref={...address,editionRev:item.rev,rev:0,revision:b.revision}
       await api('bookProgressSave',{...ref,anchor:b.paragraphs[1].anchor})
       if(i===5)await api('bookMarkSave',{...ref,kind:'highlight',anchors:[b.paragraphs[2].anchor],thought:'我的记录还缺少具体的时刻。'})
     }
     home()
   })
   await wait('.ff-hero h2:has-text("潮汐与时间")')
   await wait('.ff-grid .ff-open')
   assert.equal(await page.locator('.ff-item').count(),6)
   await shot('shelf')
   for(const width of [1280,1060,900,1512]){
     await page.setViewportSize({width,height:860})
     await page.waitForTimeout(90)
     assert.ok(await fits(),'shelf width '+width)
   }
   await press('started')
   assert.equal(await page.locator('.ff-item').count(),2)
   await press('new')
   assert.equal(await page.locator('.ff-item').count(),4)
   await page.selectOption('#books [data-filter=format]','txt')
   assert.equal(await page.locator('.ff-item').count(),1)
   await page.selectOption('#books [data-filter=format]','')
   await press('active')
   await press('rows')
   await page.fill('#books [data-field=catalogQuery]','苏澄')
   assert.equal(await page.locator('.ff-rows .ff-item').count(),1)
   await page.fill('#books [data-field=catalogQuery]','')
   await page.click('#htheme')
   await shot('list')
   await page.click('#htheme')
   await press('jackets')
   await page.locator('.ff-hero .ff-primary').click()
   await wait('.lib main')
   assert.match(await page.locator('#books main').innerText(),/水位上升/)
   await shot('reader')
   await wait('.ff-toc .current em')
   await page.fill('#books [data-field=sectionQuery]','季风')
   assert.equal(await page.locator('#books .ff-toc .chapter:visible').count(),1)
   await page.fill('#books [data-field=sectionQuery]','')
   await press('font')
   await press('size-1')
   await press('paper-1')
   await press('leading-2')
   await shot('type')
   await press('font')
   await press('focusMode')
   await wait('.focused .folio')
   assert.equal(await page.locator('.localSpread aside:visible').count(),0)
   await shot('focus')
   await press('focusMode')
   await page.evaluate(()=>home())
   await wait('.ff-hero h2:has-text("潮汐与时间")')
   await page.locator('.ff-hero .ff-primary').click()
   await wait('.ff-reader[data-paper="1"] .folio')
   assert.equal(await page.locator('#books .textLine p').first().evaluate(el=>getComputedStyle(el).getPropertyValue('--fSize')),'21px')
   await press('font')
   await press('fontDefault')
   await press('font')
   await press('showMarks')
   await press('saved-0')
   await wait('.keptThought')
   await press('thought')
   await page.fill('#books [data-field=thought]','补记观测潮线时的风向。')
   await press('saveThought')
   await wait('.keptThought:has-text("补记观测")')
   assert.equal(await page.evaluate(()=>scrollY),0)
   await shot('thought')
   const guides=op=>calls.filter(r=>r.op==='bookGuide'+op)
   await press('ffThought')
   await wait('.review .ff-warning')
   await wait('[data-do=generate]')
   assert.match(guides('Preview').at(-1).question,/补记观测/)
   assert.equal(guides('Generate').length,0)
   await press('cancel')
   await wait('.keptThought')
   await press('closeClip')
   console.log('OK: chapter filtering, focus, typesetting across remounts, editing a saved thought')
   await press('ffSection')
   assert.equal(await page.locator('.ff-fragment').count(),3)
   await press('ffPreset-1')
   await shot('guide')
   await press('localPreview')
   await wait('[data-do=generate]')
   assert.doesNotMatch(await page.innerText('#books .review'),/补记观测/)
   assert.equal(guides('Generate').length,0)
   assert.equal(guides('Preview').at(-1).anchors.length,3)
   await shot('preview')
   await press('generate')
   await wait('.live')
   assert.equal(guides('Generate').length,1)
   await shot('map')
   await press('keepMap')
   await page.waitForSelector('#books [data-do=keepMap]',{state:'detached'})
   assert.equal(calls.filter(c=>c.op==='bookRecordSave').length,1)
   console.log('OK: private thought is opt-in, cancelled review never sends, scoped material produces a verified map')
   await press('backShelf')
   await wait('.ff-grid')
   await page.waitForSelector('#books .libProgress',{state:'detached'})
   await press('archive-0')
   await wait('[data-do=archived]:has-text("1")')
   await press('archived')
   await wait('[data-do=restore-0]')
   await press('restore-0')
   await wait('[data-do=archived]:has-text("0")')
   await press('active')
   await wait('.ff-grid')
   assert.deepEqual(errors,[])
   console.log('OK: empty and populated study, filters, sorting views, themes, four desktop widths and resume')
 }catch(e){
   console.error(calls.slice(-9).map(c=>c.op),await page.locator('#books .alert').allTextContents())
   await shot('failure')
   throw e
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
