// Run with python3 -B voice/test_ui.py --center in an isolated practice store.
'use strict'
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
 const page=await browser.newPage({viewport:{width:1440,height:900}})
 page.setDefaultTimeout(11000)
 page.on('requestfailed',r=>console.error(r.postDataJSON()?.op,r.failure()?.errorText))
 const origin='http://127.0.0.1:'+Number(process.argv[2])
 const errors=[],calls=[],notices=[]
 let holdState=false,releaseState
 page.on('response',r=>{if(r.url().endsWith('.js')&&!r.ok())errors.push(r.url()+' '+r.status())})
 page.on('response',r=>{
   if(r.url()!==origin+'/api'||r.ok())return
   const body=r.request().postDataJSON()
   if(body.op!=='voiceIdeas'||!body.revision)errors.push('Rejected operation '+body.op)
 })
 page.on('console',m=>{if(m.text().startsWith('notice:'))notices.push(m.text())})
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 await page.route('**/*',async r=>{
   if(new URL(r.request().url()).origin!==origin)return r.abort()
   if(r.request().url()===origin+'/api'){
     const body=r.request().postDataJSON()
     calls.push(body.op)
     if(holdState&&body.op==='state'&&body.practice){
       holdState=false
       const response=await r.fetch()
       await new Promise(resolve=>{releaseState=resolve})
       return r.fulfill({response})
     }
     if(body.op==='voiceModels')return r.fulfill({json:{groups:[]}})
     if(body.op==='knowledgeList'&&body.q==='缓慢')await new Promise(resolve=>setTimeout(resolve,800))
   }
   return r.continue()
 })
 await page.addInitScript(()=>{
   addEventListener('DOMContentLoaded',()=>new MutationObserver(()=>{
     console.log('notice:',document.getElementById('notice').textContent)
   }).observe(document.getElementById('notice'),{childList:true}))
   localStorage.setItem('symbio.interface.v1','helix')
   localStorage.setItem('symbio.voice.still','1')
   window.bridgeCalls=[]
   window.webkit={messageHandlers:{voice:{postMessage({id,op,text}){
     window.bridgeCalls.push({op,text})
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
   await page.evaluate(()=>{pending=true})
   await key('Enter')
   await wait('#ffFind [role=status]:has-text("稍后重试")')
   assert.equal(await page.inputValue('#hquery'),'海岸')
   await page.evaluate(()=>{pending=false})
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
   await page.evaluate(async()=>{
     for(const [title,scene,state,due] of [['核对书稿中的日期','read','待验收','2025-01-01'],
       ['补一份观察记录','review','进行中',S.today],['确认剪辑版本','video','待验收','']]){
       await api('save',{title,scene,state,due,fields:['练习资料','','',''],text:'待核对的样例',step:S.scenes[scene].steps[0]})
     }
     await sync();home()
   })
   await wait('#hAttention .ff-due:has-text("任务 4 项")')
   await click('#hAttention')
   await wait('#ffDue [data-due-row]')
   assert.equal(await page.locator('[data-due-row]').count(),4)
   await wait('#cmInbox')
   await shot('inbox')
   await click('[data-due-filter="1"]')
   assert.equal(await page.locator('[data-due-row]').count(),2)
   await click('[data-due-filter="3"]')
   assert.equal(await page.locator('[data-due-row]').count(),2)
   await click('[data-due-filter="2"]')
   assert.equal(await page.locator('[data-due-row]').count(),1)
   await page.evaluate(async()=>{
     const item=S.tasks.find(t=>t.title==='补一份观察记录')
     await api('save',{...item,title:'补充观察记录的来源'})
   })
   await click('[data-due-row]')
   await wait('#ffDue [role=status]:has-text("已有变化")')
   await click('[data-due-row]')
   await wait('#title')
   assert.equal(await page.inputValue('#title'),'补充观察记录的来源')
   await back()
   await page.evaluate(()=>{S.hubAccess='off';home()})
   const projectCalls=calls.filter(op=>op.startsWith('hubProjectOpen')).length
   await click('#ffAttention')
   await wait('#ffDue [data-due-row]')
   assert.equal(await page.locator('#cmInbox').count(),0)
   assert.equal(calls.filter(op=>op.startsWith('hubProjectOpen')).length,projectCalls)
   await key('Escape')
   await find('待处理中心')
   await click('[data-act=attention]')
   await wait('#ffDue [data-due-row]')
   await key('Escape')
   console.log('OK: task grouping, safe version checks, project inbox and local-only access')
   await wait('#hAttention .ff-due:has-text("任务 4 项")')
   holdState=true
   await page.evaluate(async()=>{
     window.voiceBefore=$('vaDesk')
     await api('save',{scene:'invest',title:'研究核实 · 海风',state:'进行中',
       step:S.scenes.invest.steps[0],fields:['','','',''],due:S.today})
     window.dispatchEvent(new Event('pageshow'))
   })
   for(let i=0;!releaseState&&i<100;i++)await page.waitForTimeout(30)
   assert.ok(releaseState,'Expected a practice dashboard request')
   await page.fill('#vaText','还在写的内容')
   releaseState();releaseState=null
   await page.waitForTimeout(400)
   assert.equal(await page.locator('#htaskpanel:has-text("研究核实")').count(),0)
   assert.equal(await page.inputValue('#vaText'),'还在写的内容')
   await wait('#hAttention .ff-due:has-text("任务 4 项")')
   await page.fill('#vaText','')
   await click('[data-home=filter][data-key="1"]')
   await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
   await wait('#htaskpanel:has-text("研究核实")')
   await wait('#hAttention .ff-due:has-text("任务 5 项")')
   assert.equal(await page.evaluate(()=>voiceBefore===$('vaDesk')),true)
   await wait('[data-home=filter][data-key="1"][aria-pressed=true]')
   await shot('dashboard')
   await page.evaluate(async()=>{
     const item=S.tasks.find(t=>t.title==='研究核实 · 海风')
     await api('save',{...item,title:'补充海风观测依据'})
     // A modal can synchronize the global state without touching its backdrop.
     await sync()
     window.dispatchEvent(new Event('pageshow'))
   })
   await wait('#htaskpanel:has-text("补充海风观测依据")')
   assert.equal(await page.evaluate(()=>voiceBefore===$('vaDesk')),true)
   console.log('OK: dashboard refresh defers during typing and keeps the live stage and task filter')
   const ask=async text=>{await page.fill('#vaText',text);await page.press('#vaText','Enter')}
   const start=calls.length
   await page.evaluate(()=>{window.bridgeCalls=[]})
   await ask('流萤，请发起团队协作，研究潮汐，准备一期视频选题')
   await wait('#ftGoal')
   await wait('#vaDesk[data-phase=idle]')
   assert.equal(await page.inputValue('#ftGoal'),'研究潮汐，准备一期视频选题')
   assert.deepEqual(calls.slice(start).filter(op=>op.startsWith('team')),['teamList'])
   await page.keyboard.press('Escape')
   const request='帮我研究个人 AI Agent 的技术发展，结合知识库和读书想法，整理研究报告，并准备一期视频选题。'
   await ask('流萤，'+request)
   await wait('#ftGoal')
   assert.equal(await page.inputValue('#ftGoal'),request)
   assert.equal(await page.locator('[name=ftSource]:checked').count(),0)
   assert.deepEqual(calls.slice(start).filter(op=>op.startsWith('team')),['teamList','teamList'])
   await page.keyboard.press('Escape')
   await ask('打开每日简报')
   await wait('#fbBrief nav')
   await wait('#vaDesk[data-phase=idle]')
   await page.keyboard.press('Escape')
   await ask('今天最重要的三件事')
   await wait('#fbBrief [data-key=focus][aria-pressed=true]')
   await page.keyboard.press('Escape')
   await ask('今天我只有五个小时可以工作，上午精力比较好，下午还有其他安排。帮我重新规划一下。')
   await wait('#fbMinutes')
   assert.equal(await page.inputValue('#fbMinutes'),'300')
   await page.keyboard.press('Escape')
   await ask('打开晚间回顾')
   await wait('#fbNext')
   await page.keyboard.press('Escape')
   await ask('请帮我记住我的偏好：读书时先让我说完自己的想法。')
   await wait('#mrule')
   assert.equal(await page.inputValue('#kind'),'偏好')
   assert.equal(await page.inputValue('#mrule'),'读书时先让我说完自己的想法。')
   await wait('#vaDesk[data-phase=idle]')
   await click('#cancel')
   for(const [phrase,kind,note] of [
     ['请，帮我记住我的判断是水位影响觅食。','判断','水位影响觅食。'],
     ['记住我的长期目标。下周完成观察笔记。','目标','下周完成观察笔记。'],
     ['给我记住我的目标就是整理资料','目标','整理资料'],
     ['记下，夏日黄昏的光线。','经验','夏日黄昏的光线。']
   ]){
     await ask(phrase)
     await wait('#mrule')
     assert.equal(await page.inputValue('#kind'),kind)
     assert.equal(await page.inputValue('#mrule'),note)
     await click('#cancel')
   }
   assert.equal(calls.slice(start).includes('propose'),false)
   await ask('记住我的在研问题是潮汐如何改变湿地生态？')
   await wait('#mtopic')
   assert.equal(await page.inputValue('#memScope'),'knowledge')
   assert.equal(await page.isChecked('#mpin'),false)
   await page.fill('#mex','不同时段不能直接比较。')
   await shot('memory-draft')
   await page.selectOption('#memScope','')
   await click('#ok')
   await wait('#fmDetail:has-text("潮汐如何改变湿地生态") [data-act=approve]')
   assert.equal(await page.evaluate(()=>S.memories.find(m=>m.topic.includes('潮汐如何改变湿地生态')).scope||''),'')
   await back()
   await ask('打开个人记忆')
   await wait('#fmSchedule[aria-pressed=false]')
   await back()
   await ask('查看记忆提醒')
   await wait('#fmSchedule[aria-pressed=true]')
   assert.equal(calls.slice(start).filter(o=>o==='propose').length,1)
   assert.ok(!calls.slice(start).some(o=>['decide','voicePreview','voiceSend','voiceIdeas','aiPanelSend'].includes(o)))
   const bridge=await page.evaluate(()=>window.bridgeCalls)
   assert.ok(bridge.filter(b=>b.op==='end').length>=4)
   assert.ok(!bridge.some(b=>['ask','speak'].includes(b.op)))
   await back()
   console.log('OK: explicit memory commands close voice, no speech or model calls, optional draft saves only a candidate')
   const spoken=calls.length
   await ask('播报每日简报')
   await page.waitForFunction(()=>window.bridgeCalls.some(b=>b.op==='speak'&&b.text.includes('今日重点')))
   assert.ok(!calls.slice(spoken).some(op=>['voicePreview','voiceSend','aiPanelSend'].includes(op)))
   await click('[data-va=end]')
   await wait('#vaDesk[data-phase=idle]')
   const ideas=()=>calls.filter(o=>o==='voiceIdeas').length
   await page.evaluate(async()=>{
     const {items:[item]}=await api('bookLibrary',{scene:'read'})
     const address={scene:'read',book:item.book,version:item.version,chapter:'c1'}
     const book=await api('bookOpen',address)
     for(const [i,thought] of ['为什么清晨的光线不同？','做一次风向变化的现场演示。'].entries()){
       const args={...address,editionRev:item.rev,rev:0,revision:book.revision,
         kind:'highlight',anchors:[book.paragraphs[i+1].anchor],thought}
       const {mark}=await api('bookMarkSave',args)
       if(i===1)window.lastMark={...args,id:mark.id,rev:mark.rev}
     }
     await api('save',{scene:'inspiration',title:'风向变化的记录方法',state:'进行中',fields:['','','',''],step:S.scenes.inspiration.steps[0]})
   })
   await click('[data-va=ideas]')
   await wait('[data-va=runIdeas]')
   await shot('ideas-review')
   assert.equal(ideas(),0)
   await click('[data-va=stopPlan]')
   await wait('[data-state=cancelled]')
   assert.equal(ideas(),0)
   await ask('把我最近阅读中产生的三个灵感整理出来，看看哪些适合做成下一期视频。')
   await click('[data-va=runIdeas]')
   await wait('.ff-ideas')
   assert.equal(await page.locator('.ff-ideas li').count(),3)
   assert.match(await page.innerText('.ff-ideas'),/相似标题 · 灵感收集/)
   assert.doesNotMatch(await page.innerText('#vaCaption'),/光线不同|风向变化|固定镜头/)
   await shot('ideas')
   await click('[data-va=togglePlan]')
   await wait('[data-va=returnResult]:has-text("3 条想法")')
   await click('[data-va=returnResult]')
   await wait('.ff-ideas')
   await page.evaluate(()=>api('bookMarkSave',{...window.lastMark,thought:'改用特写展示海上的风向变化。'}))
   await click('[data-va=ideaDraft][data-target=video]')
   await wait('[data-state=failed]:has-text("已变化")')
   assert.equal(await page.locator('[data-va=editDraft]').count(),0)
   await click('[data-va=resetIdeas]')
   await click('[data-va=runIdeas]')
   await click('[data-va=ideaDraft][data-target=inspiration]')
   await wait('#vaContext:has-text("灵感收集") [data-va=editDraft]')
   await ask('把最近的阅读想法整理成视频选题')
   await ask('确认整理')
   await wait('.ff-ideas')
   await ask('第一项起草视频任务')
   await wait('#vaContext:has-text("视频制作") [data-va=editDraft]')
   const saved=calls.filter(o=>o==='save').length
   await click('[data-va=editDraft]')
   await wait('#title')
   assert.match(await page.inputValue('#title'),/视频选题.*特写/)
   assert.equal(await page.evaluate(()=>dirty&&scene==='video'&&!current.id),true)
   assert.equal(calls.filter(o=>o==='save').length,saved)
   assert.equal(calls.includes('voiceTaskSave'),false)
   console.log('OK: local idea consent, distinct source records, revision guard and unsaved inspiration/video drafts')
   assert.equal(calls.includes('voiceSend'),false)
   assert.deepEqual(errors,[])
   console.log('OK: isolated local search, filters, keyboard selection, stale replies, books, annotations, notes, knowledge and shortcuts')
 }catch(e){
   console.error(errors,notices,calls.slice(-24),await page.locator('#notice,#knPage').allTextContents())
   await shot('failure')
   throw e
 }finally{releaseState?.();await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
