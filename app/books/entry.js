'use strict'
// An unregistered reader keeps the existing task board and native session.
const BookDesk=(()=>{
 const host=document.getElementById('books')
 let mount,controller,reader,shown=false,custom=false
 function register(render){
   if(mount||typeof render!=='function')throw Error('阅读工作台注册无效或重复。')
   mount=render
 }
 function route(where){
   if(controller){
     controller.abort()
     controller=null
     reader=null
     host.replaceChildren()
   }
   const reading=scene==='read'&&where==='home'
   if(!reading)custom=false
   shown=reading&&!!mount&&!custom
   host.hidden=!shown
 }
 function open(){
   controller=new AbortController()
   const {signal}=controller
   reader=mount({host,practice,signal,components:()=>{if(!signal.aborted)components()}})
 }
 function closeState(){return reader?.closeState?.()||'ready'}
 function components(){
   if(!shown||busy||!leave())return
   const state=closeState()
   if(state==='saving'||state==='draft'&&!window.confirm('阅读中还有未保存的内容，确定离开并打开组件画布？'))return
   custom=true;home()
 }
 function back(){if(scene==='read'&&!busy&&leave()){custom=false;home()}}
 return {register,route,open,components,back,closeState,locateDispatch:(id,rev)=>reader?.locateDispatch?.(id,rev),
   locateEdition:target=>reader?.locateEdition(target),active:()=>shown,available:()=>!!mount}
})()

// One offline chapter. Only the practice zone mounts its sample data.
// Keep this view self-contained in the existing desktop and packaged entry.
const BookReader=(()=>{
 const passages=[
  {label:'生意好转',kind:'原文',image:'shop',
   title:'谁觉得生意更好了？',text:'“好了许多”是叙述者的感受。先找出他的比较对象，再想一想，书里有没有给出量化的依据。',
   quiz:'这句原文直接比较了什么？',choices:['这个月和上个月','两个月的净利润'],
   replies:['对，时间很明确，衡量好坏的标准却没有写出来。','再读一遍这句话，里面没有收入或成本的数字。'],correct:0},
  {label:'钱箱更空',kind:'原文',image:'cash',
   title:'把“却”字两边分开看',text:'前半句说老客来的次数，后半句说钱箱里的现金。两件事同时发生，能说明其中一件导致另一件吗？',
   quiz:'哪一种说法更贴近原文？',choices:['老客的人数变多了','老客光顾得更频繁了'],
   replies:['同一个老客多来两趟，人数也可以不变。留意“更勤”这个词。','对。到店频率和顾客人数是两件事。'],correct:1},
  {label:'可能有赊账',kind:'推测',image:'ledger',
   title:'卖出去了，钱就到手了吗？',text:'留意“还记在纸上”。联系章名看，一部分货款可能还没收到。这给钱箱的变化提供了一种解释。',
   quiz:'能断定恰好一半的货款没收到吗？',choices:['能，原文写了“一半”','不能，还得知道货物的价格'],
   replies:['“一半”说的是米和油。两种货的单价可能不同，不能直接换算成欠款金额。','对，货物的比例与金额的比例可能不同。还需要各自的单价和收款记录。'],correct:1}
 ]
 const gap={label:'利润也少了吗？',kind:'待核',image:'question',title:'判断利润，还缺什么？',
  text:'即使知道钱箱里有多少现金，也要对照同一时期的收入与成本，才能判断利润怎样变化。',
  quiz:'先找哪份材料最有帮助？',choices:['上月和本月的收支账目','今天钱箱的照片'],
  replies:['对，有了同一口径的收入和成本，才有条件比较。','照片只能告诉你当时有多少现金。试着找两个月的账目。'],correct:0}
 const at=id=>id===4?gap:passages[id-1]
 const edition={book:'shop-diary',version:'v1',chapter:'credit'}
 const sameEdition=(x,base=edition)=>x?.book===base.book&&x.version===base.version&&x.chapter===base.chapter
 const check=valid=>{if(!valid)throw Error('位置或版本已变化，请重新打开本章。')}
 function matches(row,anchor,text,whole=false){
   const base=row?.anchor
   if(!base||!sameEdition(anchor,base)||anchor.page!==base.page||anchor.revision!==base.revision||anchor.block!==base.block)return false
   const {start,end}=anchor
   if(!Number.isInteger(start)||!Number.isInteger(end)||start<base.start||end<=start||end>base.end)return false
   if(whole&&(start!==base.start||end!==base.end))return false
   return Array.from(row.text).slice(start-base.start,end-base.start).join('')===text
 }
 function readChapter(book,base=edition){
   check(sameEdition(book,base)&&book.revision&&book.paragraphs?.length>0&&
     (base===edition?book.paragraphs.length===passages.length:book.item?.version===base.version&&book.paragraphs.length<=48))
   book.paragraphs.forEach((row,i)=>{
     check(sameEdition(row.anchor,base)&&row.ordinal===i+1&&row.anchor.block==='p'+row.ordinal&&row.anchor.revision===book.revision)
     check(typeof row.text==='string'&&Array.from(row.text).length===row.anchor.end)
     // A PDF page can hold a bookmark or a note without any selectable text.
     if(book.item?.format==='pdf'&&!row.text){
       check(row.anchor.page===row.ordinal&&row.anchor.start===0&&book.sheets?.[i]?.runs?.length===0)
     }else check(matches(row,row.anchor,row.text,true))
   })
   return book
 }
 function highlight(row,anchor){
   if(!anchor)return escape(row.text)
   const chars=Array.from(row.text)
   const part=(from,to)=>escape(chars.slice(from,to).join(''))
   return part(0,anchor.start)+'<mark>'+part(anchor.start,anchor.end)+'</mark>'+part(anchor.end)
 }
 const newSearch=(question='')=>({question,result:null,picked:[],manual:false})
 const makeSession=book=>({book,view:'map',id:3,last:3,range:0,source:3,list:false,answers:{},
   checked:new Set(),notes:[],drafts:{},exercises:new Map(),find:newSearch(),study:null,returnTo:'map',highlight:null})
 let session
 const rowAt=(s,id)=>s.book.paragraphs.find(p=>p.ordinal===id)
 const allowed=s=>s.book.paragraphs.filter(p=>!s.range||p.ordinal===s.range)
 const refs=s=>(s.study?.paragraphs||allowed(s)).map(p=>p.ordinal)
 const sourceText=(s,id)=>escape(rowAt(s,id).text)
 const rangeName=s=>s.range?'仅'+label(s.range):'本章 '+s.book.paragraphs.length+' 段'
 const selected=s=>s.id===4?s.last:s.id
 const label=id=>'第 '+id+' 段'
 const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const paths={
  mail:'M3 5h18v14H3zM3 6l9 7 9-7M3 19l6-7m6 0 6 7',
  video:'M3 6h12v12H3zM15 10l6-4v12l-6-4',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  left:'M3 5h18v14H3zM9 5v14',right:'M3 5h18v14H3zM15 5v14',
  board:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  back:'M20 12H4m7-7-7 7 7 7',forward:'M4 12h16m-7-7 7 7-7 7',
  arrow:'M6 18 18 6M7 6h11v11',chevron:'m10 6 6 6-6 6',close:'m6 6 12 12M6 18 18 6',
  sound:'M3 10v4m4-8v12m5-16v20m5-17v14m4-10v6',
  star:'M10 4Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4ZM19 1v7m-3.5-3.5h7',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  note:'M5 20h5L21 9l-5-5L5 15zM13 7l5 5M3 4h6M3 8h4',
  map:'M9 3h6v5H9zM2 16h6v5H2zM16 16h6v5h-6zM12 8v4M5 16v-4h14v4',
  list:'M3 6h1m4 0h13M3 12h1m4 0h13M3 18h1m4 0h13',
  check:'m4 12 5 5L20 6',down:'m6 9 6 6 6-6',up:'M12 20V4m-7 7 7-7 7 7',
  shield:'M12 2 3 6v5q1 7 9 11 8-4 9-11V6zM8 12l3 3 5-6',
  idea:'M9 18c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4M9 10l3 3 3-3M12 13v5',
  quote:'M10 5Q3 6 3 15v3h7v-7H6q0-3 4-3zM21 5q-7 1-7 10v3h7v-7h-4q0-3 4-3z'
 }
 const icon=(key,size=18)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`
 const btn=(action,body,cls='',title='',extra='')=>`<button type="button" data-do="${action}" class="${cls}" ${title?'aria-label="'+title+'" title="'+title+'"':''} ${extra}>${body}</button>`
 const pressed=v=>'aria-pressed="'+v+'"'
 const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
 const svg=(box,body)=>`<svg aria-hidden="true" viewBox="${box}" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`

 // Original pen-and-ink illustrations. Reuse the same storefront on the cover and map.
 function shop(){
   return svg('0 0 160 122',`<g stroke-width="1.8">
    <path d="M7 111h146M18 115h62m10 0h38M28 119h14m60 0h20"/>
    <path d="M21 107V23h118v84M17 23h126v-5H17zM22 17l8-8h100l8 8M41 13h75"/>
    <path d="M28 25h104v9H28zM34 29h22m48 0h21"/>
    <rect x="59" y="20" width="42" height="14" rx="1" fill="var(--paper)"/>
    <text x="80" y="31" text-anchor="middle" fill="currentColor" font-size="11" font-weight="700" stroke="none">米 油</text>
    <path d="M25 54v51h110V54M59 55v50M97 55v50M63 104V57h30v47M78 58v46M67 60h7v18h-7zM82 60h7v18h-7z"/>
    <path fill="currentColor" stroke="none" d="M28 60h27v29H28zM101 60h31v29h-31zM64 80h12v23H64zM80 80h12v23H80z"/>
    <g stroke="var(--paper)" stroke-width="1.2">
      ${[30,103].map(x=>`<g transform="translate(${x} 62)"><path d="M0 10h23M0 20h23M3 8V3h4v5m3 0V1h3v7m3 0V4h5v4M2 18v-5h11v5m3 0v-5h4v5M4 2h2m11 1h3"/></g>`).join('')}
      <path d="M74 83v5m8-5v5"/>
    </g>
    <path d="M17 104h126v6H17zM57 108h42M27 92h27v9H27zM102 92h29v9h-29zM30 96h18m58 0h14"/>
    ${repeat(11,i=>`<path fill="${i%2?'var(--paper)':'currentColor'}" d="M${20+i*10.9} 36h11L${9+(i+1)*13} 50v2q-6.5 9-13 0v-2z"/>`)}
    <path d="M9 49h143M6 109l-2-12h13l-2 12zM11 96Q0 82 3 81q6-1 8 15Q6 74 13 76q5 4-2 20 6-12 9-8 1 3-9 8M141 108l2-13h11l-1 13zM148 95q-11-11-8-14 4-1 8 14-4-21 2-20 4 1-2 20 6-13 9-10 2 4-9 10"/>
   </g>`)
 }
 const cash=()=>svg('0 0 112 90',`<g stroke-width="2.1">
   <path d="m20 46-8-26 61-12 10 26-63 12zM17 23l52-10 6 17-53 11zM20 46l62-12 18 15-1 22-60 12-20-16zM19 46l20 15v22M39 61l61-12M23 46l57-10 14 11-54 10z"/>
   <path d="M26 46q7-12 12-2l4 6m-7-9q9-14 15 4M52 46l19-4 10 6M49 52l23-5M44 65l9-2v12l-9 2zM86 56l9-2v12l-9 2zM61 65l16-3v6l-16 3zM23 56l12 9m-12-4 12 9"/>
   <g fill="var(--paper)">${[0,5,10].map(y=>`<ellipse cx="18" cy="${79-y}" rx="13" ry="4"/>`).join('')}<path d="M5 69v10m26-10v10M12 69h9"/></g>
   </g>`)
 const ledger=()=>svg('0 0 112 90',`<g stroke-width="2">
   <path d="M5 71 23 15q25-7 40 5 19-9 42 0L91 75q-22-8-45 0-15-11-41-4zM6 73l1 5q23-4 38 3 24-7 47 1l12-51M63 21 46 75m20-53L51 71"/>
   ${repeat(8,i=>`<path stroke-width="1.3" d="M${26-i*1.8} ${22+i*5.4}q15-4 28 3m16-1q11-4 25 1"/>`)}
   <path d="m39 15-15 50m59-48-12 50M97 35l-9 4-25 30-3 10 10-5 26-30zM64 69l6 5m18-34 7 5" fill="var(--paper)"/>
   </g>`)
 const symbol=()=>svg('0 0 56 44',`<g stroke-width="1.5">${repeat(6,i=>`<path d="M28 38Q${23-i*2} ${17+i} ${10-i*1.5} ${5+i*5}v3Q17 ${9+i*5} 28 38Q39 ${9+i*5} ${46+i*1.5} ${8+i*5}v-3Q${33+i*2} ${17+i} 28 38"/>`)}</g><path fill="currentColor" d="M28 1Q28 9 35 9Q28 9 28 17Q28 9 21 9Q28 9 28 1Z"/>`)
 function cover(){
   return `<div class="cover" aria-label="小店日记，练习版">
    <div class="edition">共 读 文 库</div><strong>小店日记</strong>
    <div class="coverArt">${svg('0 0 180 160',`<circle cx="134" cy="34" r="18" fill="#c86637" stroke="none"/>
     ${repeat(10,i=>`<path opacity=".55" stroke-width=".6" d="M0 ${51+i*3}q25 -30 52 -12t60 0t68 -8"/>`)}
     <g fill="currentColor">${repeat(11,i=>`<path transform="translate(${i<5?i*5:130+(i-4)*5} ${i%4*7+27}) scale(.65)" d="M0 0l-11 33h6l-9 18h8l-10 24h32L6 51h7L5 33h5Z"/>`)}</g>
     <rect x="19" y="54" width="141" height="85" fill="var(--paper)" stroke="none"/>
     <g transform="translate(10,34)">${shop().replace('<svg ','<svg width="160" height="122" ')}</g>`)}</div>
    <div class="stamp">习 作</div></div>`
 }

 function rangeSelect(s,key){
   return `<select data-do="${key}" aria-label="查阅范围">
      ${['本章 3 段','仅第 1 段','仅第 2 段','仅第 3 段'].map((name,i)=>`<option value="${i}" ${s.range===i?'selected':''}>${name}</option>`).join('')}
     </select>${icon('down',14)}`
 }
 function shelf(s){
   return `<div class="binding">${cover()}</div>
    <div class="contents">
     <div class="eyebrow">第三章</div>
     <h2>赊账的熟客</h2>
     <div class="chapters">${refs(s).map(i=>btn('source-'+i,
       `<small>0${i}</small>${['生意好转','老客与钱箱','纸上的账'][i-1]}${s.checked.has(i)?icon('check',15):icon('chevron',15)}`,
       (s.view==='search'?s.find.picked.includes(i):selected(s)===i)?'chapter current':'chapter','查看'+label(i)+'原文')).join('')}</div>
     <div class="progress">已核对原文<span>${s.checked.size} / 3 段</span></div>
     <div class="track">${[1,2,3].map(i=>`<i class="${s.checked.has(i)?'seen':''}"></i>`).join('')}</div>
    </div>
    <label class="scope">${icon('shield',16)} 查阅范围
     ${rangeSelect(s,'range')}</label>`
 }
 function node(s,id){
   const item=at(id), art={shop,cash,ledger,question:()=>'<b>?</b>'}
   const sub=id===4?'还缺收入与成本':label(id)+(s.list?' · '+item.kind:' '+icon('arrow',14))
   return btn('node-'+id,`<span class="cut">${art[item.image]()}</span>
    <span class="caption"><strong>${item.label}</strong><small>${sub}</small></span>`,
    'node n'+id,'',pressed(s.id===id))
 }
 function evidence(s){
   const id=selected(s)
   if(s.id===4)return `<div class="quote gap"><div><strong>还缺哪些证据？</strong><p>这${s.range?'一':'三'}段没有给出可比较的收入与成本。</p></div>${btn('source-'+id,'再查原文 '+icon('arrow',16),'link')}</div>`
   return `<div class="quote">
    <div class="source">${icon('quote',17)} ${label(id)} · 原文 ${btn('source-'+id,'定位原文 '+icon('arrow',15),'link')}</div>
    <p>“${sourceText(s,id)}”</p></div>`
 }
 function guide(s){
   const compact=s.range!==0
   const question=baseQuestion(s)
   const links=compact?'<path class="infer" d="M50 27V74"/>':
    `<path d="M50 16V26Q50 33 44 33H31Q24 33 24 40V50"/>
     <path class="infer" d="M50 26Q50 33 56 33H69Q76 33 76 40V50M24 50V60Q24 67 31 67H44Q50 67 50 74V85M76 50V60Q76 67 69 67H56Q50 67 50 74"/>`
   return `<div class="guide">
    <div class="mapTop"><span>${icon('map',19)} AI 阅读地图<small>离线示例</small></span><div class="mapTools">${btn('search',icon('search',15)+' 提问选段','link')}${previewButton()}<div class="switch">
      ${btn('diagram',icon('map',16),'','关系图',pressed(!s.list))}
      ${btn('list',icon('list',16),'','顺序列表',pressed(s.list))}
    </div></div></div>
    <div class="intro"><h1>${question}</h1>
     <div>第三章 · ${compact?label(s.range):'第 1–3 段'}<i></i>${btn('source-'+selected(s),'查看原文 '+icon('arrow',14),'link')}</div>
    </div>
    <div class="graph ${compact?'limited':''} ${s.list?'linear':''}" role="group" aria-label="原文与推测，选择节点查看依据">
     <div class="plot"><svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">${links}</svg>
      ${[...refs(s),4].map(i=>node(s,i)).join('')}
     </div>
    </div>
    <div class="legend"><i></i>原文线索<i></i>推测或待核 ${demoButton()}</div>
    <div aria-live="polite">${evidence(s)}</div></div>`
 }
 const searchButton=()=>btn('search',icon('search',15)+'提问选段','ask')
 const panelName=s=>s.view==='search'?'共读清单':'AI 伴读'
 const hitFor=(s,id)=>s.find.result?.hits.find(h=>h.ordinal===id)
 const matchName={phrase:'原句命中',keyword:'关键词',related:'关联线索'}
 function candidate(s,id){
   const row=rowAt(s,id),hit=hitFor(s,id),picked=s.find.picked.includes(id)
   return `<section class="candidate ${picked?'picked':''}">
     <div class="candidateTop">
      ${btn('pick-'+id,`<i>${picked?icon('check',13):''}</i> ${label(id)}`,'tick','选择'+label(id),pressed(picked))}
      <small>${hit?matchName[hit.kind]+' · '+escape(hit.word):'手选'}</small>
      ${btn('locate-'+id,'定位原文 '+icon('arrow',14),'link')}
     </div>
     <p>${highlight(row,hit?.anchor)}</p>
   </section>`
 }
 const sampleQueries=s=>s.range?[at(s.range).title,rowAt(s,s.range).text]:['老客来得更勤，钱箱怎么更空了？','生意好了，钱收到了吗？','赊账有多少？']
 function examples(s){
   return `<div class="lineTitle"><span>试着问</span><small>仅查阅所选范围</small></div>
     ${sampleQueries(s).map((q,i)=>btn('example-'+i,escape(q)+icon('arrow',16),'example')).join('')}`
 }
 function searchPage(s,pending){
   const {question,result,picked,manual}=s.find
   const current=result&&question.trim()===result.question
   const hits=current?result.hits:[]
   const ids=hits.map(h=>h.ordinal)
   const extra=allowed(s).filter(p=>!ids.includes(p.ordinal))
   const searchInfo=`<div class="lineTitle"><span>候选原文</span>
     <small>已查 ${result?.searched} 段 · 命中 ${ids.length} 段</small></div>`
   return `<div class="finder">
    <div class="mapTop">${btn('map',icon('back',16)+' 返回阅读地图','link')}
      <span class="local">${icon('shield',15)} 本机检索</span></div>
    <div class="questionBox">
     <div class="promptTitle">${symbol()}<h1>想从书里找到什么？</h1></div>
     <div class="query">
      <input data-do="query" type="search" maxlength="160" aria-label="阅读问题" value="${escape(question)}" placeholder="写下问题，或输入书中的一句话">
      ${btn('submit',icon('search',17)+' 查找','go','查找原文')}
     </div>
     <label class="filter">${icon('book',15)} 第三章<i></i>查阅范围 ${rangeSelect(s,'searchRange')}</label>
    </div>
    <div class="results" aria-live="polite">
     ${pending==='bookSearch'?'<p class="hint">正在查找原文…</p>':current?`
       ${searchInfo}
       ${ids.length?ids.map(id=>candidate(s,id)).join(''):`<div class="miss">
         ${icon('search',24)}<h2>当前范围没有匹配的原句</h2>
         <p>已查「${rangeName(s)}」。试试书中的用词，或在下方手选原文。</p></div>`}
       ${extra.length?btn('manual',icon(manual?'up':'down',15)+(manual?'收起其他段落':'手选范围内的其他段落')+' · '+extra.length,'link manual','',pressed(manual)):''}
       ${extra.filter(p=>manual||picked.includes(p.ordinal)).map(p=>candidate(s,p.ordinal)).join('')}
       <div class="confirm"><span>已选 <b>${picked.length}</b> 段 · ${picked.reduce((n,i)=>n+rowAt(s,i).anchor.end,0)} 字</span>
        ${btn('confirm',pending==='bookSelection'?'核对中…':'用所选原文共读 '+icon('forward',16),'go','',!picked.length||pending?'disabled':'')}</div>`:
       examples(s)}
    </div></div>`
 }
 function readingList(s){
   const {picked,result,question}=s.find
   const current=result&&result.question===question.trim()
   const ids=current?picked.slice().sort():[]
   return `<div class="mentor plan">
     <div class="brand">${symbol()} 共读清单</div>
     <div class="where">${icon('book',16)} 小店日记 · ${escape(s.book.edition)}</div>
     <h2>赊账的熟客</h2>
     <div class="tray">
       ${ids.length?ids.map(i=>btn('locate-'+i,`<small>${label(i)}${icon('arrow',15)}</small><p>${sourceText(s,i)}</p>`,'slip')).join(''):
        '<p>勾选与问题有关的段落，它们会按原书顺序排在这里。</p>'}
     </div>
     <div class="turn"><div class="where">${icon('idea',17)} 读前提示</div>
      <p>高亮处是命中的原文。“关联线索”只提示哪里值得读，仍需你核对它能否支持判断。</p>
      <small>问题和选段仅在本机处理，未发送给模型。</small>
     </div>
   </div>`
 }
 function studyPage(s){
   return `<div class="finder">
    <div class="mapTop">${btn('search',icon('back',16)+' 调整选材','link')}
       ${btn('reset','回到示例地图','link')}</div>
    <div class="studyTitle">
     <div class="where">${icon('star',17)} 我的共读问题</div><h1>${escape(s.study.question)}</h1>
     <small>${escape(s.book.edition)}　·　第三章　·　${s.study.paragraphs.length} 段原文</small>
    </div>
    <div class="generateRow">${previewButton()}${demoButton()}</div>
    <div class="pathway">
    ${s.study.paragraphs.map((row,i)=>`<section class="stop ${s.id===row.ordinal?'active':''}">
      ${btn('node-'+row.ordinal,`<small>0${i+1}</small><div><b>${label(row.ordinal)}</b>
       <p>${highlight(row,hitFor(s,row.ordinal)?.anchor)}</p></div>`,'step','',pressed(s.id===row.ordinal))}
      ${btn('source-'+row.ordinal,'核对原文 '+icon('arrow',15),'link')}
    </section>`).join('')}
    </div>
    <div class="hint">${icon('shield',15)} 已核对原文位置 · 伴读为段落练习，未调用模型</div>
   </div>`
 }
 function readerNav(s){
   const back=s.view==='source'?s.returnTo:'map'
   const title=back==='lesson'?'返回研读':back==='search'?'返回选材':back==='notes'?'返回摘记':s.study&&!s.atlas?'返回共读问题':'返回阅读地图'
   return `<div class="mapTop">${btn(back,icon('back',16)+title,'link')}
     ${back==='search'?'':searchButton()}</div>`
 }
 function original(s){
   return `<div class="reader">
     ${readerNav(s)}
     <article><div class="eyebrow">小店日记　 /　 第三章</div><h1>赊账的熟客</h1>
     ${refs(s).map(i=>`<p id="p${i}" tabindex="-1" class="${i===s.source?'target':''}">
       ${btn('source-'+i,'0'+i,'para','定位第 '+i+' 段')}
       ${i===s.source?highlight(rowAt(s,i),s.highlight):sourceText(s,i)}
       ${!s.atlas||forParagraph(s,i)>=0?btn('inspect-'+i,icon('star',16),'inspect','在阅读地图中查看第 '+i+' 段的解读'):''}</p>`).join('')}
     <div class="end">◆</div></article>
     <div class="hint">${icon('star',16)} 选择段落旁的星标，回到对应的导读节点。</div></div>`
 }
 function notebook(s){
   const notes=Array.from(s.notes.entries()).filter(([,n])=>
     refs(s).includes(n.ref)&&matches(rowAt(s,n.ref),n.anchor,rowAt(s,n.ref).text,true))
   return `<div class="reader">
     ${readerNav(s)}
     <article class="journal"><div class="mapTop"><div class="eyebrow">小店日记　 /　 第三章</div>${recordsButton()}</div><h1>我的摘记</h1>
     <div class="hint">${s.book.notes?'已保存的摘记和共读可在练习区重开。':'练习摘记仅在本次窗口中保留，刷新或关闭后清空。'}</div>
     ${mapHistory(s)}
     ${notes.length?notes.map(([key,note])=>`<section>
      ${btn('note-'+key,label(note.ref)+' · 原文 '+icon('arrow',15),'link')}
      <blockquote>${sourceText(s,note.ref)}</blockquote>
      <p>${escape(note.text)}</p>${note.id?removeRecord(s,note.id):''}</section>`).join(''):'<p class="empty">对照原句，写下你的第一条想法。</p>'}
     ${btn('write',icon('note',16)+' 写一条摘记','soft')}</article></div>`
 }
 function companion(s){
   const id=s.id, item=at(id), answer=s.answers[id], done=answer!==undefined, right=answer===item.correct
   const ref=selected(s)
   const order=s.study?refs(s):[...refs(s),4]
   return `<div class="mentor"><div class="assistant">
     <div class="brand">${symbol()} AI 伴读</div>
     <span class="offline" title="练习版使用预设讲解和追问，不调用模型">离线示例</span>
    </div>
    <div class="turn">
     <div class="where">${icon('star',16)} ${id===4?'待核问题':label(id)+' · '+item.kind}</div>
     <h2>${item.title}</h2>
     <p>${item.text}</p>
     ${btn('source-'+ref,'核对第 '+ref+' 段 '+icon('arrow',15),'link')}
    </div>
    <div class="quiz">
     <div class="where">${icon('idea',18)} 想一想</div><h3>${item.quiz}</h3>
     ${item.choices.map((choice,i)=>btn('answer-'+i,`<b>${answer===i&&right?icon('check',14):'AB'[i]}</b>${choice}`,
         'choice'+(answer===i?right?' yes':' try':''),'',pressed(answer===i))).join('')}
     <div aria-live="polite">${done?`<p class="feedback">${item.replies[answer]}</p>
      ${order.length>1?btn('next-'+order[(order.indexOf(id)+1)%order.length],'换个问题 '+icon('forward',15),'link'):''}`:''}</div>
    </div></div>
    ${memo(ref,s)}`
 }
 function memo(ref,s){
   return `<div class="memo"><textarea data-do="draft" aria-label="我的判断" placeholder="${s.book.notes?'写下自己的想法…':'写下你的判断，仅本窗口保留…'}" rows="2" maxlength="1200">${escape(s.drafts[ref]||'')}</textarea>
     <div>${icon('book',15)} ${label(ref)}
     ${btn('save','记入摘记 '+icon('up',14),'save',s.book.notes?'保存到本机练习摘记':'记入本次窗口的练习摘记')}</div>
    </div>`
 }
 function toolbar(s,hasBoard){
   return `<div class="bar">
    <div>${btn('left',icon('left',20),'pane','目录与查阅范围')}<strong>小店日记</strong><small>练习版</small></div>
    <div class="tabs">${[['map','AI 导读','star'],['source','原书','book'],['notes','摘记','note']].map(([id,text,key])=>
      btn(id,icon(key,16)+text,'','',pressed(s.view===id))).join('')}</div>
    <div>${btn('library',icon('book',16)+'<span>本地书库</span>','pane','本地书库')}${hasBoard?btn('board',icon('board',16)+'<span>组件画布</span>','pane','组件画布'):''}
     ${btn('right',icon('right',20),'pane',panelName(s))}</div></div>`
 }
 // Keep the shell's own zone action and its leave checks.
 function welcome(){
   const art=svg('0 0 480 320',`<g stroke-width="1.1">
    ${repeat(32,i=>`<path d="M240 265Q${188+i} ${102+i*4} ${83-i*2} ${43+i*6}Q135 ${79+i*6} 240 265Q345 ${79+i*6} ${397+i*2} ${43+i*6}Q${292-i} ${102+i*4} 240 265" opacity="${.35+i*.018}"/>`)}
    <path d="M240 40q0 50 45 50-45 0-45 50 0-50-45-50 45 0 45-50" fill="currentColor"/></g>`)
   return `<div class="welcome"><div class="hero"><div>
    <div class="brand">${symbol()} AI 共读</div>
    <h1>今天想读懂什么？</h1>
    <p>从一个问题出发，沿阅读地图回到原句，<br>再用自己的话检验理解。</p>
    <div class="welcomeActions">${btn('library',icon('book',17)+' 本地书库','soft')+trailButton()+journalButton()+dispatchButton()}<slot></slot></div></div>${art}</div>
    <div class="foot"><span>书库试用仅限合成材料。切换到练习区可体验离线共读。</span>
      ${btn('board',icon('board',17)+' 打开组件画布','soft')}</div></div>`
 }

 // R04. One controlled illustration, never a model-supplied formula.
 const demoButton=(cls='link')=>btn('demo',icon('idea',17)+' 用一笔买卖演示',cls)
 const recordsButton=()=>btn('studies',icon('note',16)+' 研读记录','link')
 const studyRows=(s,l)=>s.book.paragraphs.filter(p=>l.scope.includes(p.anchor.block))
 function scenario(rate){
   const sale=10000
   const received=Math.round(sale*rate/100)
   return {sale:sale/100,paid:received/100,due:(sale-received)/100}
 }
 function lessonDraft(s){
   const scope=refs(s).map(i=>rowAt(s,i).anchor.block)
   const question=s.study?.question||baseQuestion(s)
   const node=s.atlas?currentNode(s):null
   const key=JSON.stringify([scope,question,node?.id||s.id])
   const prompt=node?{topic:node.text,ask:node.ask,refs:node.refs,
     origin:offline(s.atlas.runtime)?'离线示例':'地图追问'}:null
   const stored=s.exercises.get(key)
   if(stored){
     stored.prompt=prompt
     return stored
   }
   const anchors=prompt?prompt.refs.map(r=>rowAt(s,r.ordinal).anchor):s.id===4?[]:[rowAt(s,selected(s)).anchor]
   const l={key,scope,question,anchors,prompt,initial:'',conclusion:'',missing:'',rate:60,rev:0}
   s.exercises.set(key,l)
   return l
 }
 function marketStreet(){
   // Parallel hatching, distant hills and the same storefront as the book cover.
   return svg('0 0 262 166',`<g stroke-width="1">
     <circle cx="187" cy="31" r="20" fill="currentColor" stroke="none" opacity=".22"/>
     ${repeat(9,i=>`<path d="M0 ${55+i*3}Q30 ${15+i*4} 54 ${28+i*3}T110 ${20+i*4}Q130 ${3+i*3} 157 ${37+i*2}T211 ${48+i*2}Q236 ${31+i*3} 262 ${49+i*2}" opacity=".35"/>`)}
     <g stroke-width="1.35" opacity=".82"><path d="M176 94l28-23 9 5 12-10 31 24h-80m9 2v35h63V90M206 126V99h20v27m8-25h8v12h-8z"/>
     ${repeat(6,i=>`<path d="M${193+i*4} 90l12-11m${i*2} 11 12-13"/>`)}</g>
     ${repeat(7,i=>`<path d="M${4+i*8} ${130+i*5}h${237-i*16}m-29 2h-23" opacity=".5"/>`)}
     <g fill="currentColor" stroke="none">
     ${[19,34,240,254].map((x,i)=>`<path transform="translate(${x} 119) scale(${i%2?.74:.9})" d="M-2 5v-18h-15l10-15h-8l10-16h-7l13-28 11 28H6l9 16H7l11 15H2V5Z"/>`).join('')}</g>
     <path fill="var(--paper)" stroke="none" d="M34 65h147v76H34z"/>
     <g transform="translate(23 20)">${shop().replace('<svg ','<svg width="174" height="133" ')}</g></g>`)
 }
 function lessonSource(s,l){
   const rows=studyRows(s,l)
   return `<section class="leaves" aria-label="本轮原文">
    <div class="where">${icon('book',17)} 原书对照 <small>练习版 v1 · ${rows.length} 段</small></div>
    <div class="chapterHead"><div><div class="eyebrow">第三章</div><h2>赊账的熟客</h2></div>${marketStreet()}</div>
    <div class="leavesText">${rows.map(p=>{
      const id=p.ordinal,ref=l.prompt?.refs.find(r=>r.ordinal===id)
      return btn('leaf-'+id,`<small>${id}</small><span><span class="leafLine">${highlight(p,ref?.anchor).replace('，','，<br class="clause">')}</span></span>${icon('arrow',15)}`,
        'leaf leaf'+id+(l.look===id?' looked':''),'定位'+label(id)+'原文')
    }).join('')}</div>
    <div class="focusNote"><div class="where">${symbol()} ${l.prompt?'AI 伴读 · '+l.prompt.origin:'共读问题'}</div>
      ${l.prompt?`<h3>${escape(l.prompt.topic)}</h3><p>${escape(l.prompt.ask)}</p>`:`<p>${escape(l.question)}</p>`}
    </div>
    <div class="leafFoot">${icon('shield',15)} 只展示本轮选材，演示金额另设。</div>
   </section>`
 }
 function illustration(l){
   const {sale,paid,due}=scenario(l.rate)
   const compare=id=>l.scope.includes('p'+id)?btn('leaf-'+id,id,'crossRef',
     '对照第 '+id+' 段的'+(id===2?'钱箱':'记账')+'描述，金额为假设'):''
   return `<section class="trade" aria-label="另设的一笔交易">
    <div class="tradeCaption">${icon('star',17)} 另设的一笔交易 <span>假设金额 · 非原文</span></div>
    <div class="streams">
      <div class="stall">${marketStreet()}<div>卖出 <b>${sale}</b> 元</div></div>
      <svg class="forks" aria-hidden="true" viewBox="0 0 112 182" preserveAspectRatio="none" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M2 91C57 91 50 37 105 37m-9-6 10 6-10 6" stroke="#87e9bf"/>
        <path d="M2 91C57 91 50 145 105 145m-9-6 10 6-10 6" stroke="#f0c87c"/>
      </svg>
      <div class="streamsOut" aria-live="polite" aria-atomic="true">
        <div class="collected">${compare(2)}<span>已收 <b data-amount="paid">${paid}</b> 元</span>${cash()}</div>
        <div class="owed">${compare(3)}<span>未收 <b data-amount="due">${due}</b> 元</span>${ledger()}</div>
      </div>
    </div>
    <div class="controlRow">
      <label for="payment">回款比例</label>
      <input id="payment" data-do="rate" style="--collected:${l.rate}%" type="range" min="0" max="100" step="1" value="${l.rate}" aria-valuetext="${l.rate}%">
      <output for="payment">${l.rate}%</output>
      <div class="presets">${[0,60,100].map(p=>btn('rateTo-'+p,p+'%','','回款比例 '+p+'%',pressed(p===l.rate))).join('')}</div>
    </div>
   </section>`
 }
 function followUp(s,l){
   const calc=l.branch==='cost'
   if(!calc&&l.branch!=='find')return ''
   const correct=calc?l.result===1:l.result===0
   const feedback=calc?
     (correct?'甲赚 20 元，乙亏 10 元。同样收了 100 元，成本不同，结果就不同。':'试着分别用 100 元减去两笔成本。乙的成本比卖价还高。'):
     (correct?'这次选材里找不到成本记录。可以把缺口写下来，暂时保留判断。':
       '这段没有给出成本金额。点原文再核对一次，或选择「都没给出」。')
   return `<div class="follow" aria-live="polite">
      <h3>${calc?'两笔都收齐了 100 元，结果一样吗？':'本轮哪一段给出了成本？'}</h3>
      ${calc?`<p>再做两个假设，只考虑这一笔的收入与成本。</p>
        <div class="contrastCases"><div>甲 · 成本 80 元<b>100 − 80 = ${correct?'20':'?'} 元</b></div>
        <div>乙 · 成本 110 元<b>100 − 110 = ${correct?'−10':'?'} 元</b></div></div>`:''}
      <div class="choices">${(calc?[[0,'都赚了 100 元'],[1,'甲赚 20 元，乙亏 10 元']]:
       [...studyRows(s,l).map(p=>[p.ordinal,label(p.ordinal)]),[0,'都没给出']]).map(([k,t])=>
        btn('reason-'+k,t,'option','',pressed(l.result===k))).join('')}</div>
      ${l.result===undefined?'':`<p class="response">${feedback}</p>`}
      ${calc?'':btn('adjust','调整选材，继续查找 '+icon('arrow',14),'link')}
    </div>`
 }
 function field(l,name,labelText,placeholder,limit,rows=2){
   return `<label class="thought"><b>${labelText}</b>
     <textarea data-do="${name}" rows="${rows}" placeholder="${placeholder}" maxlength="${limit}">${escape(l[name])}</textarea></label>`
 }
 function play(s,l){
   return `<div class="where lessonBadge">${icon('star',18)} 互动讲解 <span>回款与利润</span></div>
    <h1>卖出去了，钱就到手了吗？</h1>
    <p class="lead">拖动滑块，看同一笔生意有多少钱进了钱箱，多少还没收回。</p>
    ${illustration(l)}
    <p class="footnote">${icon('idea',16)} ${l.scope.includes('p3')?'回款比例是独立假设，不能从书里的“一半”换算。':
      '本轮原文没有给出金额和回款记录，无法算出欠款。图中数值只是假设。'}</p>
    <section class="challenge">
      <div class="where">${icon('star',16)} 伴读追问 <small>本机练习</small>
        ${btn('reflect','跳过，直接写判断','link')}</div>
      <h2>假如全部收回，能断定赚了 100 元吗？</h2>
      <div class="choices">
        ${btn('cost','能，100 元都收到了','option','',pressed(l.branch==='cost'))}
        ${btn('find','还不能，还缺成本','option','',pressed(l.branch==='find'))}
      </div>
      ${followUp(s,l)}
    </section>
    <div class="lessonEnd">${l.rev?'':field(l,'initial','我原来的想法（可选）','记下自己最初的判断…',600)}
      ${btn('reflect',icon('note',16)+' 写下我的判断','go')}</div>`
 }
 function editStudy(s,l,pending,offlineFile){
   return `<div class="mapTop">${btn('play',icon('back',16)+' 返回演示','link')}
    <span class="local">假设回款 ${l.rate}%</span></div>
    <h1>用自己的话，写下判断</h1><p class="lead">${escape(l.question)}</p>
    <fieldset class="writing" ${pending?'disabled':''}>
     ${l.rev?`<div class="first"><b>原想法</b><p>${escape(l.initial||'未填写')}</p></div>`:
       field(l,'initial','原想法（可选）','可以保留最初的想法，也可以留空',600)}
     ${field(l,'conclusion','现在的判断','什么能从原文确认？还有什么只是推测？',1200,3)}
     <div class="proofPicker"><b>原文依据</b><div class="choices">
     ${studyRows(s,l).map(p=>{const on=l.anchors.some(a=>a.block===p.anchor.block)
       return btn('basis-'+p.ordinal,(on?icon('check',14):'')+label(p.ordinal),'option','',pressed(on))}).join('')}</div></div>
     ${field(l,'missing','还缺哪些材料（可选）','写下仍想查证的材料',400)}
     <div class="lessonEnd"><small>${offlineFile?'离线预览仅本页保留，刷新后清空。':'保存后，可随练习区书库一起备份。'}</small>
       ${btn('commitStudy',pending?'保存中…':l.rev?'保存新版本':'保存研读','go')}</div>
    </fieldset>`
 }
 function summaryPage(s,l,offlineFile){
   return `<div class="where">${icon('check',17)} ${offlineFile?'本页已保存 · 刷新后清空':'已存到本机练习区'}　·　第 ${l.rev} 版</div>
    <h1>${escape(l.question)}</h1>
    <div class="comparison"><div><b>原想法</b><p>${escape(l.initial||'未填写')}</p></div>
     <div><b>现在的判断</b><p>${escape(l.conclusion)}</p></div></div>
    <div class="first"><b>还缺哪些材料</b><p>${escape(l.missing||'未填写')}</p></div>
    <div class="where">${icon('book',17)} 我的原文依据</div>
    ${l.anchors.map(a=>{const p=s.book.paragraphs.find(row=>row.anchor.block===a.block)
      return btn('leaf-'+p.ordinal,`<small>${label(p.ordinal)}</small><span>${escape(p.text)}</span>${icon('arrow',15)}`,'savedQuote')}).join('')}
    <div class="lessonEnd">${btn('play','重看演示 · 假设回款 '+l.rate+'%','link')}
      ${btn('reflect',icon('note',16)+' 编辑修正','go')}</div>`
 }
 function records(s,pending,offlineFile){
   return `<h1>我的研读记录</h1>
     <p class="lead">仅显示本轮允许范围内的记录。${offlineFile?'离线演示，刷新后清空。':'练习区的书库备份和工作台备份都包含已保存的研读。'}</p>
     ${pending?'正在读取…':s.records?.length?s.records.map((item,i)=>btn('recall-'+i,
       `<div><small>${escape(item.at.slice(0,10))}　·　第 ${item.rev} 版</small>
       <h3>${escape(item.question)}</h3><p>${escape(item.conclusion)}</p></div>${icon('arrow',18)}`,'record')).join(''):
       `<p class="empty">暂无可显示的记录。可以在互动讲解中写下并保存自己的判断。</p>`}
     ${btn('demo','回到互动讲解 '+icon('forward',16),'link')}`
 }
 function lesson(s,pending,failure,offlineFile){
   const l=s.lesson,stage=s.stage
   const page=stage==='records'?records(s,pending,offlineFile):stage==='saved'?summaryPage(s,l,offlineFile):
     stage==='edit'?editStudy(s,l,pending,offlineFile):play(s,l)
   return `<div class="desk lab">
     <div class="bar"><div>${btn('map',icon('back',17)+' 阅读地图','link')}</div>
       <strong>小店日记　/　第三章</strong><div>${recordsButton()}</div></div>
     <div class="spread">
       ${lessonSource(s,l)}
       <main class="experiment"><div class="experimentBody">
        ${failure?`<div class="problem" role="alert">${escape(failure)}</div>`:''}
        ${page}
       </div></main>
     </div>
    </div>`
 }

 // R03. Text and relationships come from the checked guide, never executable markup.
 const kinds={observation:'原文观察',inference:'推断',hypothesis:'假设反例',question:'待核问题'}
 const relations={supports:'支持',contrast:'对照',possible_explanation:'可能解释',raises:'引出'}
 const currentNode=s=>s.atlas.nodes[s.atlas.active]
 function forParagraph(s,id){
   const cites=n=>n.refs.some(r=>r.ordinal===id)
   return cites(currentNode(s))?s.atlas.active:s.atlas.nodes.findIndex(cites)
 }
 const two=i=>String(i+1).padStart(2,'0')
 const baseQuestion=s=>s.range?at(s.range).title:'老客来得更勤，钱箱怎么更空了？'
 const previewButton=()=>btn('preview',icon('star',17)+' 生成阅读地图','ask launch')
 function checkStudy(study,data){
   check(data.question===study.question&&data.paragraphs?.length===study.paragraphs.length&&
     data.paragraphs.every((p,i)=>p.ordinal===study.paragraphs[i].ordinal&&
       matches(study.paragraphs[i],p.anchor,p.text,true)))
 }
 function checkedGuide(study,data){
   checkStudy(study,data)
   const {nodes,edges,missing,schema,view}=data.guide
   check(schema===1&&view==='map'&&Array.isArray(nodes)&&nodes.length&&nodes.length<=5&&
     Array.isArray(edges)&&Array.isArray(missing)&&missing.every(t=>typeof t==='string'))
   const ids=nodes.map((n,i)=>{
     check(n.id==='n'+(i+1)&&Object.hasOwn(kinds,n.kind)&&
       [n.text,n.detail,n.ask].every(t=>typeof t==='string'&&t.trim())&&Array.isArray(n.refs))
     check(n.refs.length||['question','hypothesis'].includes(n.kind))
     for(const r of n.refs){
       const row=study.paragraphs.find((p,i)=>r.source==='s'+(i+1))
       check(row&&row.ordinal===r.ordinal&&matches(row,r.anchor,r.quote))
     }
     return n.id
   })
   check(edges.every(e=>ids.includes(e.from)&&ids.includes(e.to)&&e.from<e.to&&Object.hasOwn(relations,e.kind)))
   const active=Math.max(0,nodes.findIndex(n=>n.kind==='inference'))
   for(const n of nodes)n.doubt=data.doubts?.includes(n.id)||false
   return {nodes,edges,missing,active,runtime:data.runtime,question:data.question,
     paragraphs:study.paragraphs,pdf:!!study.paragraphs[0].anchor.page,cross:chapterCount(study.paragraphs)>1,saveKey:data.saveKey,recordId:data.id}
 }
 const offline=r=>r?.provider==='mock'||r?.provider==='sample'
 const modelName=r=>offline(r)?'离线示例':r?.model||'未配置'
 function reviewPage(r,pending,failure,item){
   const ready=r.ticket&&r.snapshot&&!failure&&!pending, demo=offline(r.runtime)
   const running=pending==='bookGuideGenerate'
   const blocked=r.runtime&&!ready&&!pending&&!failure
   return `<div class="finder review">
    <div class="mapTop">${btn('cancel',icon('back',16)+(running?' 停止等待':' 返回阅读'),'link')}
      <span class="local">${icon('shield',15)} ${running?'等待回复':demo?'本机演示':'发送前核对'}</span></div>
    <div class="questionBox">
      <div class="where">${icon('star',17)} ${running?'正在生成阅读地图':'AI 阅读地图'}</div>
      <h1>${escape(r.question)}</h1>
      ${r.includesThought?'<p class="ff-warning">本轮问题包含你主动选择的私人想法。请核对文字，再决定是否发送。</p>':''}
      <div class="meta">${icon('book',16)} ${item?escape(item.title+' · '+item.edition+' · '+formats[item.format]):'小店日记　·　第三章'}　·　${r.paragraphs.length} ${item?.format==='pdf'?'页选文':'段'}</div>
    </div>
    <div class="lineTitle"><span>本轮材料</span>${running?'':btn('adjust','调整选材 '+icon('arrow',15),'link')}</div>
    ${r.paragraphs.map((p,i)=>`<div class="proofRow"><small>${two(i)}</small><div><b>${item?.format==='epub'||item?.format==='pdf'?pageRef(p):label(p.ordinal)}</b>
        <p>${escape(p.text)}</p></div></div>`).join('')}
    <div class="targetModel" role="status">
      ${failure?`<p class="problem">${escape(failure)}</p>`:pending?
        (running?'等待模型回复。停止等待后将忽略回复，已发出的请求可能仍在处理。':'正在本机核对原文和模型配置…'):
        blocked?`<p class="problem">${escape(r.runtime.error||'当前模型不可用。')} 可返回原文继续阅读。</p>`:
        demo?'离线示例使用预设的练习材料和关系，不会发出模型请求。':
        `<b>${escape(r.runtime.model)}</b>　${[r.runtime.backend,r.runtime.provider,r.runtime.host].filter(Boolean).map(escape).join(' · ')}`}
    </div>
    ${r.prompt?`<details><summary>${demo?'查看演示材料与说明':'查看完整请求正文与系统指令'}</summary>
      <pre>${escape(r.prompt)}</pre><pre>${escape(r.instructions||'未取得模型指令')}</pre></details>`:''}
    <div class="confirm"><small>${demo?'仅在本机演示':'不附摘记或历史。服务可能保留发送内容。'}</small>
      ${ready?btn('generate',icon('star',17)+(demo?' 演示生成地图':' 确认发送并生成'),'go'):
      pending?'':btn('preview','重新预览 '+icon('forward',16),'go')}</div>
   </div>`
 }
 function reviewSide(){
   return `<div class="mentor reviewSide">
    <div class="brand">${symbol()} AI 导读</div>
    <div class="turn"><h2>从原文到判断</h2>
      <p>模型会围绕你的问题，整理所选段落之间的关系。只在你确认后生成一次。</p></div>
    ${[['observation','从书里找出直接依据'],['inference','把可能的解释和事实分开'],['question','标出还需要查证的地方']].map(([kind,t])=>
      `<div class="readingKey ${kind}"><i></i><div><b>${kinds[kind]}</b><p>${t}</p></div></div>`).join('')}
    <div class="hint">${icon('shield',16)} 本机会逐条核对引文和段落位置。</div></div>`
 }
 // Topological layers derived from the returned edges. Split broad layers
 // into pairs to keep long Chinese labels readable at desktop side-panel widths.
 function layers(atlas){
   const rank={},rows=[]
   for(const n of atlas.nodes){
     const parents=atlas.edges.filter(e=>e.to===n.id).map(e=>rank[e.from]+1)
     let depth=Math.max(0,...parents)
     while(rows[depth]?.length>=2)depth++
     rank[n.id]=depth
     ;(rows[depth]??=[]).push(n)
   }
   return rows
 }
 function vignette(n,local){
   if(n.kind==='question')return svg('0 0 92 76',`<g stroke-width="2.2">
     <circle cx="39" cy="33" r="25"/><circle cx="39" cy="33" r="21"/>
     <path d="M57 51l5 5m-3 2 5-5 15 13q3 3 0 6t-6 0zM31 28a8 8 0 1 1 12 7q-4 2-4 7m0 4v1"/>
     <path d="M70 10q0 8 8 8-8 0-8 8 0-8-8-8 8 0 8-8z" fill="currentColor"/></g>`)
   if(n.kind==='hypothesis')return svg('0 0 92 76',`<g stroke-width="2"><path d="M46 6v56M27 70q19-16 38 0zM9 24l74-10M8 50l13-27 13 27H8q13 20 26 0M58 43l13-27 13 27H58q13 20 26 0"/><circle cx="46" cy="19" r="4" fill="var(--paper)"/></g>`)
   if(local)return svg('0 0 92 76',n.kind==='observation'?
     '<g stroke-width="2"><path d="M46 19Q26 8 7 15v43q18-7 39 4 20-11 39-4V15Q66 8 46 19v43M15 24q11-4 23 2M15 33q11-4 23 2M15 42q11-4 23 2M54 45l7 5 15-19"/></g>':
     '<g stroke-width="2"><circle cx="46" cy="36" r="32"/><circle cx="46" cy="36" r="28"/><path d="M60 16L39 30l-7 26 21-14zM39 30l14 12" fill="currentColor" fill-opacity=".14"/></g>')
   const id=n.refs[0]?.ordinal
   return id===1?shop():id===2?cash():ledger()
 }
 function card(a,n){
   const i=a.nodes.indexOf(n)
   const ref=a.cross?[...new Set(n.refs.map(r=>chapterNo(r.anchor)))].sort((x,y)=>x-y).join('、'):
     n.refs.map(r=>r.ordinal).sort().join('、')
   const plate=(a.pdf||a.cross)&&n.kind==='observation'&&n.refs.length===1&&a.plates?.[n.refs[0].anchor.page||n.refs[0].anchor.chapter]
   const art=plate&&validPlate(plate)?`<img class="${a.pdf?'pagePrint':'chapterPrint'}" src="${plate}" alt="" title="${a.pdf?'原页缩略图':'章节插图'} · 仅供定位">`:vignette(n,a.local)
   return btn('point-'+i,`<span class="engraving">${art}</span>
     <span class="cardBody"><small>${two(i)}<i></i>${n.doubt?'依据存疑':kinds[n.kind]}</small>
     <strong>${escape(n.text)}</strong>${ref?`<span>第 ${ref} ${a.pdf?'页':a.cross?'节':'段'} ${icon('arrow',13)}</span>`:''}</span>`,
     'point '+n.kind+(Array.from(n.text).length>7?' verbose':''),'',pressed(a.active===i))
 }
 function connections(a,n){
   return a.edges.filter(e=>e.from===n.id||e.to===n.id).map(e=>{
     const next=e.from===n.id,i=a.nodes.findIndex(x=>x.id===(next?e.to:e.from))
     return btn('jump-'+i,`<small>${next?relations[e.kind]+' →':'← '+relations[e.kind]}</small>
       ${escape(a.nodes[i].text)} ${icon('arrow',13)}`,'related')
   }).join('')
 }
 function proofText(s,r){
   if(isEpub(s)){
     const p=s.atlas.paragraphs[Number(r.source.slice(1))-1]
     return highlight(p,{start:r.anchor.start-p.anchor.start,end:r.anchor.end-p.anchor.start})
   }
   const row=rowAt(s,r.ordinal),a=s.parts?.[r.ordinal]
   if(!a)return highlight(row,r.anchor)
   const {start,end}=r.anchor
   return highlight(sliceRow(row,a),{start:start-a.start,end:end-a.start})
 }
 function proof(s){
   const n=currentNode(s)
   if(!n.refs.length)return `<section class="trace uncertain">
     <div class="source">${icon('idea',17)} ${n.kind==='hypothesis'?'假设情境，非原文':'待查证，暂无直接引文'}</div>
     <p>${escape(n.ask)}</p></section>`
   return n.refs.map((r,i)=>`<section class="trace">
     <div class="source">${icon('quote',17)} ${isEpub(s)||isPdf(s)?pageRef(r):label(r.ordinal)} · ${s.book.item?.format==='excerpt'?'录入短摘':'原文'}
       ${btn('cite-'+i,(s.book.item?.format==='excerpt'?'定位短摘 ':'定位原文 ')+icon('arrow',15),'link')}</div>
     <p>${proofText(s,r)}</p></section>`).join('')
 }
 function chapterRibbon(w){
   const a=w.atlas,n=currentNode(w)
   const ids=[...new Set(a.paragraphs.map(p=>chapterNo(p.anchor)))]
   return `<div class="chapterRibbon" aria-label="${a.pdf?'按原页查证节点':'按章节查证节点'}">${ids.map(id=>{
     const chapter=w.book.contents[id-1]
     const active=n.refs.some(r=>chapterNo(r.anchor)===id)
     return btn('traceChapter-'+id,`<b>${two(id-1)}</b><span>${a.pdf?sheetLabel(sheetAt(w,id),id):escape(chapter.heading)}</span>`,'','',pressed(active))
   }).join('')}</div>`
 }
 function atlasPage(s){
   const a=s.atlas,n=currentNode(s),rows=layers(a)
   return `<div class="guide live ${a.cross?'across':''}">
    <div class="mapTop"><span>${icon('star',20)} ${a.pdf?(a.cross?'AI 跨页地图':'AI 原页地图'):a.cross?'AI 跨章地图':'AI 阅读地图'}</span>
     <div class="mapTools">${btn('adjust','调整选材','link')}${btn('preview','重新生成','soft again')}
       <div class="switch">
        ${btn('diagram',icon('map',16),'','关系图',pressed(!s.list))}
        ${btn('list',icon('list',16),'','顺序列表',pressed(s.list))}
       </div></div></div>
    <div class="intro"><h1>${escape(a.question)}</h1>
      <div>${escape(modelName(a.runtime))} · ${a.pdf?chapterCount(a.paragraphs)+' 页选文':a.cross?chapterCount(a.paragraphs)+' 节对读':s.book.item?escape((paper(s.book.item.format)?formats[s.book.item.format]+' · ':'')+s.book.heading):'第三章'}<i></i>${a.nodes.length} 个节点 · ${a.edges.length} 条关系</div>
    </div>
    ${a.cross?chapterRibbon(s):''}
    ${s.list?`<div class="atlasList">${a.nodes.map(item=>`<div>${card(a,item)}${connections(a,item)}</div>`).join('')}</div>`:
      `<div class="constellation" role="group" aria-label="阅读地图，选中节点查看解释和原文">
       <svg aria-hidden="true" class="wires"></svg>
       ${rows.map(row=>`<div class="tier">${row.map(item=>card(a,item)).join('')}</div>`).join('')}
      </div>`}
    <div class="underMap">
      ${a.recordId?'<small class="keptMap" role="status">✓ 已存入摘记</small>':a.saveKey?
        btn('keepMap',icon('note',15)+' 保存共读','soft','将问题、选段位置、地图和存疑标记存入本机摘记'):''}
      ${a.recordId&&s.journals?journalButton('jFromMap','写研读'):''}
      ${s.book.item?'':demoButton('soft fromMap')}<span>${icon('shield',15)} ${n.refs.length?(s.book.item?.format==='excerpt'?'仅核对录入文字':'引文已逐字核对'):'需要更多依据'}</span>
      ${n.refs.length&&!a.recordId?btn('doubt',n.doubt?'撤销存疑':'依据不支持？','link doubt','',pressed(!!n.doubt)):''}
      ${btn('explain','伴读解析 '+icon('right',16),'link')}
      ${btn('source',(s.book.item?'返回材料 ':'阅读原书 ')+icon('forward',15),'link')}</div>
    <div class="proof" aria-live="polite">${n.doubt?`<div class="caution">你已对这个节点的依据存疑。可回到原文查证，或${btn('adjust','调整选材','link')}。</div>`:''}${proof(s)}</div>
   </div>`
 }
 function atlasSide(s){
   const a=s.atlas,n=currentNode(s)
   if(s.view==='source'&&forParagraph(s,s.source)<0){
     return `<div class="mentor analysis"><div class="brand">${symbol()} AI 伴读</div>
       <div class="turn"><h2>${label(s.source)}</h2><p>这段原文没有被本轮地图直接引用。</p>
       ${btn('map','返回阅读地图 '+icon('arrow',15),'link')}</div></div>${memo(s.source,s)}`
   }
   return `<div class="mentor analysis"><div class="assistant">
      <div class="brand">${symbol()} AI 伴读</div><span class="offline">${a.recordId?'已保存':offline(a.runtime)?'离线示例':'导读草稿'}</span></div>
    <div class="turn ${n.kind}" aria-live="polite">
      <div class="where"><i></i> 节点 ${two(a.active)}　·　${kinds[n.kind]}</div>
      <h2>${escape(n.text)}</h2><p>${escape(n.detail)}</p>
      ${n.refs.map((r,i)=>isEpub(s)||isPdf(s)?btn('cite-'+i,`<small>${isPdf(s)?sheetLabel(sheetAt(s,r.ordinal),r.ordinal):pageRef(r)} ${icon('arrow',14)}</small><span>${escape(r.quote)}</span>`,'refCard'):
         btn('cite-'+i,'核对第 '+r.ordinal+' 段 '+icon('arrow',14),'link')).join('')}
    </div>
    <div class="inquiry"><div class="where">${icon('idea',18)} 想一想</div><h3>${escape(n.ask)}</h3>${s.book.item?btn('follow','用这个问题再读 '+icon('arrow',15),'link'):demoButton()}</div>
    ${a.edges.length?`<div class="chain"><div class="where">${icon('map',16)} 关联节点</div>${connections(a,n)}</div>`:''}
    ${a.missing.length?`<div class="missing"><b>还缺哪些材料</b><p>${a.missing.map(escape).join('、')}</p></div>`:''}
    </div>${s.book.item?'':n.refs.length||s.view!=='map'?memo(selected(s),s):
      `<div class="noRef">${icon('shield',17)} 这个节点没有直接引文。选择一段原文再记摘记。</div>`}`
 }
 // Draw against measured button boxes so type size and wrapping cannot desync links.
 function connect(box,a){
   if(!box)return
   const origin=box.getBoundingClientRect()
   const points=a.nodes.map((n,i)=>{
     const button=box.querySelector(`[data-do="point-${i}"]`)
     const rect=button.getBoundingClientRect()
     return {x:rect.left-origin.left+rect.width/2,top:rect.top-origin.top,
       bottom:rect.bottom-origin.top,row:button.parentElement}
   })
   const index=id=>a.nodes.findIndex(n=>n.id===id)
   const focused=a.nodes[a.active].id
   const labels=[]
   const wires=a.edges.map((e,i)=>{
     const p=points[index(e.from)],q=points[index(e.to)]
     const x=p.x,y=p.bottom,u=q.x,v=q.top,m=(v+y)/2
     const skip=p.row.nextElementSibling!==q.row
     const side=x+u<origin.width?9+i:origin.width-9-i
     const d=skip?`M${x} ${y} C${x} ${y+25} ${side} ${y+8} ${side} ${y+29} V${v-29} C${side} ${v-8} ${u} ${v-25} ${u} ${v}`:
       `M${x} ${y} C${x} ${m+11} ${u} ${m-11} ${u} ${v}`
     const hot=e.from===focused||e.to===focused
     // A narrow or crowded edge keeps its full label in the outline and inspector.
     const cx=(x+u)/2
     if(!skip&&v-y>=35&&!labels.some(t=>Math.abs(t.x-cx)<77&&Math.abs(t.y-m)<23)){
       labels.push({x:cx,y:m,text:relations[e.kind]})
     }
     return `<g class="${e.kind} ${hot?'lit':''}"><path d="${d}"/>
      <circle cx="${x}" cy="${y+1}" r="3"/><path class="tip" d="M${u-4} ${v-7}l4 5 4-5"/></g>`
   }).join('')
   box.querySelector('.wires').innerHTML=wires+labels.map(t=>
     `<text x="${t.x}" y="${t.y+4}" text-anchor="middle">${t.text}</text>`).join('')
 }

 // R06 · exact text ranges. DOM offsets are UTF-16. All stored offsets are
 // Unicode code points, including when the selection passes existing marks.
 const pigments={amber:'琥珀',jade:'松绿',rose:'蔷薇'}
 const lenses=[['解读这句','这段话在说什么？请解释关键词，并区分原意与推断。'],
   ['追问依据','这段话的判断，有哪些直接依据？哪些还需要查证？'],
   ['寻找反例','什么情况下这段话的判断可能不成立？把反例标为假设。']]
 const sameSpan=(a,b)=>a&&b&&sameEdition(a,b)&&a.revision===b.revision&&a.block===b.block&&a.start===b.start&&a.end===b.end
 const spanId=(w,a)=>w.book.paragraphs.find(p=>p.anchor.block===a.block)?.ordinal
 const sliceRow=(p,a)=>({...p,anchor:a,text:Array.from(p.text).slice(a.start,a.end).join('')})
 const chapterNo=a=>a.page||Number(a.chapter.slice(1))
 const chapterCount=rows=>new Set(rows.map(p=>p.anchor.page||p.anchor.chapter)).size
 const pageRef=p=>p.anchor.page?pageName(p.anchor.page):'第 '+chapterNo(p.anchor)+' 节 · '+label(p.ordinal)
 const rowLength=rows=>rows.reduce((sum,p)=>sum+p.anchor.end-p.anchor.start,0)
 const materialRows=w=>w.book.paragraphs.filter(p=>w.picked.includes(p.ordinal))
   .map(p=>w.parts[p.ordinal]?sliceRow(p,w.parts[p.ordinal]):p).concat(w.carry||[])
   .sort((a,b)=>chapterNo(a.anchor)-chapterNo(b.anchor)||a.ordinal-b.ordinal)
 function setMaterials(w,rows){
   check(rows.length<=6&&rowLength(rows)<=4000)
   const picked=[],carry=[],parts={}
   for(const p of rows){
     const a=p.anchor
     check(a.version===w.book.version&&a.book===w.book.book&&a.block==='p'+p.ordinal&&
       w.book.contents.some(c=>c.chapter===a.chapter)&&Array.from(p.text).length===a.end-a.start)
     if(a.chapter!==w.book.chapter){carry.push(p);continue}
     const row=rowAt(w,p.ordinal)
     check(matches(row,a,p.text))
     picked.push(p.ordinal)
     if(!sameSpan(a,row.anchor))parts[p.ordinal]=a
   }
   Object.assign(w,{picked,carry,parts})
 }
 function sourceRange(anchors){
   const a=anchors[0],mixed=anchors.some(x=>x.chapter!==a.chapter)
   return {book:a.book,version:a.version,chapter:a.chapter,revision:a.revision,
     scope:anchors.map(x=>mixed?x.chapter+'/'+x.block:x.block)}
 }
 const clipText=(w,anchors)=>anchors.map(a=>sliceRow(rowAt(w,spanId(w,a)),a).text).join('\n')
 const penMarks=w=>w.book.marks.filter(m=>m.kind==='highlight'&&m.chapter===w.book.chapter)
 function linesForSelection(w,first,start,last,end){
   if(first>last||first===last&&start>end)return linesForSelection(w,last,end,first,start)
   const spans=[]
   for(let i=first;i<=last;i++){
     const p=rowAt(w,i)
     if(!p)return []
     const a={...p.anchor,start:i===first?start:0,end:i===last?end:p.anchor.end}
     if(a.start<a.end&&sliceRow(p,a).text.trim())spans.push(a)
   }
   return spans
 }
 function captureLines(root,w,side){
   const selection=root.getSelection?.()||window.getSelection()
   if(!selection?.rangeCount)return []
   // WebKit can report a collapsed host range for a nonempty shadow selection.
   const composed=selection.getComposedRanges?.({shadowRoots:[root]})[0]
   if(composed?composed.collapsed:selection.isCollapsed)return []
   function point(node,offset){
     const p=(node.nodeType===3?node.parentElement:node)?.closest('[data-prose]')
     if(!p||!root.contains(p)||side!==undefined&&p.closest('[data-dside]')?.dataset.dside!==String(side))return
     const range=document.createRange()
     range.selectNodeContents(p)
     range.setEnd(node,offset)
     const prefix=range.toString(),id=Number(p.dataset.prose)
     if(p.textContent!==rowAt(w,id)?.text||/[\uD800-\uDBFF]$/.test(prefix))return
     return [id,Array.from(prefix).length]
   }
   const a=composed?point(composed.startContainer,composed.startOffset):point(selection.anchorNode,selection.anchorOffset)
   const b=composed?point(composed.endContainer,composed.endOffset):point(selection.focusNode,selection.focusOffset)
   return a&&b?linesForSelection(w,...a,...b):[]
 }
 function inkText(w,row,located,clips){
   const spans=(clips||[]).map(a=>({a,active:true}))
   for(const m of penMarks(w)){
     const a=m.anchors.find(a=>a.block===row.anchor.block)
     if(a)spans.push({a,mark:m})
   }
   const part=w.parts[row.ordinal]
   if(part)spans.push({a:part,active:true})
   const clip=w.clip?.kind!=='pageNote'&&w.clip?.anchors.find(a=>a.block===row.anchor.block)
   if(clip)spans.push({a:clip,active:true})
   if(located)spans.push({a:w.highlight,located:true})
   if(!spans.length)return escape(row.text)
   const chars=Array.from(row.text),cuts=[...new Set([0,chars.length,...spans.flatMap(({a})=>[a.start,a.end])])].sort((a,b)=>a-b)
   return cuts.slice(1).map((end,i)=>{
     const start=cuts[i],inside=spans.filter(({a})=>a.start<=start&&a.end>=end)
     const mark=inside.find(v=>v.mark)?.mark
     let text=escape(chars.slice(start,end).join(''))
     if(inside.some(v=>v.located))text=`<mark>${text}</mark>`
     if(mark||inside.some(v=>v.active))text=`<span class="stroke ${mark?.color||'newInk'} ${inside.some(v=>v.active)?'inUse':''}"
       ${mark&&!clips?'data-do="ink-'+mark.id+'" role="button" tabindex="0" aria-label="打开划线 '+escape(chars.slice(start,end).join(''))+'"':''}>${text}</span>`
     return text
   }).join('')
 }
 function penTools(w){
   const c=w.clip
   if(!c||!c.tools)return ''
   return `<div class="penTools" role="group" aria-label="选中文字的操作">
     ${btn('paint',icon('note',16)+(c.id?' 已划线':' 划线'),'','',c.id?'disabled':'')}
     ${btn('thought','写想法')}
     ${btn('focusClip',icon('star',16)+' 问 AI','lit')}
     ${btn('includeClip','加入共读')}
     ${btn('closeClip',icon('close',15),'','收起选区')}</div>`
 }
 function clipPanel(w,study){
   const c=w.clip
   if(c.kind==='pageNote')return notePanel(w)
   const question=w.book.item.format==='retelling'?'核对转述':'划线共读'
   return `<div class="inkPanel marginal">
     <div class="libRow"><div class="brand">${symbol()} ${question}</div>
       ${btn('closeClip',icon('close',17),'pane','返回整段共读')}</div>
     <div class="swatchQuote ${c.color}">
       <div class="libRow"><small>${isPdf(w)?pageRange(c.anchors):'第 '+c.anchors.map(a=>spanId(w,a)).join('、')+' 段'} · ${c.id?'已划线':'选中文字'}</small>
         <div class="swatches">${Object.entries(pigments).map(([key,title])=>btn('color-'+key,icon('check',12),key,title+'划线',''+pressed(c.color===key&&!!c.id))).join('')}</div></div>
       <p>${escape(clipText(w,c.anchors))}</p>
       ${isPdf(w)&&!c.id&&c.anchors.length>1?pdfBounds(w,c):''}
       <div class="libRow">${btn('thought',icon('note',15)+(c.thought?' 我的想法':' 写想法'),'link')}
         ${c.id?btn('eraseClip','删除划线','link danger'):btn('paint','保存划线','link')}</div>
     </div>
     ${c.deleting?`<div class="caution">删除这处划线及附带的想法？
       <div class="libRow">${btn('keepClip','保留','link')+btn('confirmErase','确认删除','link danger')}</div></div>`:''}
     ${c.edit?`<div class="thoughtEdit">
       <textarea data-field="thought" rows="4" maxlength="1200" aria-label="我的想法" placeholder="这里写下自己的理解…">${escape(c.draft)}</textarea>
       <div class="libRow">${btn('dropThought','取消','link')+btn('saveThought','保存想法','soft')}</div></div>`:
       c.thought?`<p class="keptThought">${escape(c.thought)}</p>`:''}
     ${study&&!c.edit&&c.thought&&w.book.item.format!=='retelling'?`<div class="ff-thought">
       ${btn('ffThought',icon('star',14)+' 预览核对我的想法')}
       ${btn('ffWrite',icon('note',14)+' 用想法写研读')}
       <p>核对时会预览想法的前 120 字与划线，确认后才发送。写研读只创建本机草稿。</p></div>`:''}
     <div class="lensBox"><b>${icon('star',17)} 带着这句读</b>
       ${w.book.item.format==='retelling'?'<p>转述只用于提出待核问题。</p>':
         `<div class="lenses">${lenses.map(([label,question],i)=>btn('lens-'+i,label,'','',pressed(w.question===question))).join('')}</div>`}
       <textarea aria-label="问 AI" rows="3" maxlength="160" data-field="question" id="readerQuestion" placeholder="围绕划线写下问题…">${escape(w.question)}</textarea>
       ${btn('askClip',icon('star',16)+' 预览划线共读','go')}
       <div class="jWrite">${btn('includeClip','加入本轮材料 '+icon('forward',15),'link')}${w.journals?journalButton('jFromClip','写研读'):''}</div>
       ${genreEntry(w)}
       ${w.journals&&w.book.item.format!=='retelling'&&!w.onTrail?btn('rClip',icon('book',16)+' 从这段开始多书共读','link'):''}
       <p class="libNotice">${icon('shield',15)} 普通划线共读只发送选文和问题</p>
     </div></div>`
 }
 function removeRecord(w,id){
   return w.removing===id?`<div class="removeRecord">移除这条记录？已有备份仍保留。
     ${btn('retainRecord','取消','link')}${btn('removeRecord-'+id,'确认移除','link danger')}</div>`:
     btn('forgetRecord-'+id,'移除','link forget')
 }
 function mapHistory(w){
   const rows=(w.book.maps||[]).filter(m=>w.book.item||m.anchors.every(a=>refs(w).includes(spanId(w,a))))
   if(!rows.length)return ''
   return `<div class="mapHistory"><div class="libRow"><b>${icon('map',16)} 共读记录</b><small>本机 · ${rows.length} 条</small></div>
     ${rows.map(m=>{
       const heading=w.book.contents?.find(c=>c.chapter===m.chapter)?.heading||w.book.heading
       const date=new Date(m.updated/1000).toLocaleDateString('zh-CN')
       return `<div class="keptRow">${btn('revisit-'+m.id,`<small>${m.demo?'离线示例':'AI 共读'} · ${isPdf(w)?'PDF · '+m.anchors.map(a=>a.page).join('、')+' 页':new Set(m.anchors.map(a=>a.chapter)).size>1?'跨章地图':escape(heading)} · ${date}</small>
          <span>${escape(m.question)}</span><em>回看地图 ${icon('arrow',14)}</em>`,'savedInk jade')}
          ${removeRecord(w,m.id)}</div>`
     }).join('')}</div>`
 }
 function marksPanel(w){
   const all=w.book.marks
   return `<div class="inkPanel marginList"><div class="libRow"><h2>我的摘记</h2>${btn('showMarks',icon('close'),'pane','关闭摘记')}</div>
     ${w.journals?journalButton():''}
     ${mapHistory(w)}
     <p class="libNotice">本版划线与书签 · ${all.length} 条</p>
     ${all.map((m,i)=>{
       const section=w.book.contents.find(c=>c.chapter===m.chapter)
       return btn('saved-'+i,`<small>${m.kind==='bookmark'?'书签':m.kind==='pageNote'?'手记':'划线'}　·　${isPdf(w)?pageRange(m.anchors):escape(section?.heading||'')+'　·　第 '+Number(m.anchors[0].block.slice(1))+' 段'}</small>
          <span>${escape(m.snippet)}</span>${m.thought?`<em>${escape(m.thought)}</em>`:''}`,'savedInk '+m.color)
     }).join('')||'<p>在正文中选择一句话，划线或写下想法。保存后可从这里回到原句。</p>'}</div>`
 }


 // R05. The file-only tour uses the same synthetic text as the desktop's
 // optional example. No book is inserted until the reader confirms a preview.
 const formats={pdf:'PDF',epub:'EPUB',md:'Markdown',txt:'纯文本',excerpt:'纸书短摘',retelling:'读者转述'}
 const isPdf=w=>w?.book.item?.format==='pdf'
 const isEpub=w=>w?.book.item?.format==='epub'
 const paper=fmt=>['excerpt','retelling'].includes(fmt)
 const tide=()=>({title:'潮汐手记',author:'林屿',translator:'',edition:'观测版',format:'md',heading:'',page:'',
   text:['# 清晨的潮线','天刚亮，灯塔的光还在水面上。我把一根细竹竿插在潮水刚刚抵达的地方。',
    '六点，水退到了竹竿下方，露出一条发亮的石阶。七点再来时，石阶已经没入水里。',
    '老船长说，今天的潮水来得比昨天晚。可是昨天的本子上，只有一行天气。',
    '我把听来的话写在左页，把亲眼看见的水位画在右页。空白的地方，留给明天。',
    '# 另一把尺','第二天，我回到同一段石阶，把手表和钟楼的时间对了一遍。','潮水漫过第三阶的时候，钟楼刚敲过七下。'].join('\n')})
 const material=item=>[item.author,item.translator&&item.translator+' 译',item.edition,formats[item.format]].filter(Boolean).map(escape).join('　·　')
 const sourceLabel=item=>paper(item.format)?'读者录入 · '+formats[item.format]+' · '+escape(item.page?'页码 '+item.page:'页码未知'):'本地文本 · '+formats[item.format]
 const stateRef=({book,version,rev})=>({book,version,rev})
 const blankImport=item=>({title:item?.title||'',author:item?.author||'',translator:item?.translator||'',edition:'',
   format:'md',heading:'',page:'',text:'',...(item?{book:item.book}:{})})

 // Engraved sea chart. Curves and constellations stay local to the reading surface.
 function seascape(){
   return svg('0 0 540 226',`<g stroke="#c7f0df">
     <circle cx="342" cy="91" r="52" fill="#f8daa0" stroke="#ffe3b5"/>
     ${repeat(6,i=>`<circle cx="342" cy="91" r="${62+i*11}" opacity="${.36-i*.052}" stroke-dasharray="${i%2?'2 4':'none'}"/>`)}
     <path d="M50 129L126 83 180 101 245 48 289 55" stroke-dasharray="3 4" opacity=".7"/>
     ${[[50,129],[126,83],[180,101],[245,48],[289,55],[460,47],[499,102],[167,32]].map(([x,y],i)=>`<g transform="translate(${x} ${y})" fill="#ffe5ae" stroke="#ffe5ae">
       ${i%3===0?'<path d="M0-9Q0 0 7 0Q0 0 0 9Q0 0-7 0Q0 0 0-9Z"/>':'<circle r="2"/>'}</g>`).join('')}
     <path d="M18 185Q166 96 277 150T534 117V226H0" fill="#195854" stroke="none"/>
     ${repeat(19,i=>`<path d="M${14+2*i} ${184+3*i}Q163 ${96+3*i} 280 ${150+2.6*i}T545 ${112+4*i}" opacity=".42"/>`)}
     <path d="M66 218Q178 203 284 157T559 180V232H68" fill="#0c4140" stroke="none"/>
     ${repeat(23,i=>`<path d="M${62+2*i} ${216+2*i}Q178 ${203+3*i} 284 ${157+3.6*i}T559 ${180+2*i}" opacity=".58"/>`)}
     <g fill="#ffe5ae" stroke="#0c4140" stroke-width="1.5"><path d="M395 159L401 94H415L422 161ZM396 94V88H420V94ZM398 77L408 67 418 77ZM400 88V77H416V88Z"/>
     <path d="M400 106L416 113V124L399 118ZM398 132L420 140V149L397 141Z" fill="#20554d"/></g>
     <path d="M308 173L356 155 384 156 397 144 433 148 487 179 551 186V226H300" fill="#103d3c" stroke="none"/>
     ${repeat(14,i=>`<path d="M0 ${224+i*4}Q173 ${147+i*4} 324 ${185+i*3}T551 ${194+i*4}" stroke="#a4d8c5" opacity=".67"/>`)}
     </g>`)
 }
 // Procedural jackets identify formats. They never fetch third-party cover art.
 function jacketPrint(format){
   if(format==='epub'||format==='md')return seascape()
   const sun=`<circle cx="352" cy="62" r="36" fill="#ffdf9d" stroke="none"/>
     ${repeat(5,i=>`<circle cx="352" cy="62" r="${45+7*i}" stroke-dasharray="2 3" opacity=".45"/>`)}`
   if(format==='pdf')return svg('0 0 540 226',`${sun}
      <path d="M0 166Q96 11 201 93T540 60V226H0" fill="#658b77"/>
      <path d="M0 102Q120 64 202 140T540 106V226H0" fill="#30605a"/>
      ${repeat(42,i=>`<path transform="translate(${i*14} ${85+Math.cos(i/6)*30+(i%4)*9})" d="M0 0l-11 46h6l-10 31h7l-12 35h17v80h6v-80h17L8 77h7L5 46h6Z" fill="#123937" stroke="none"/>`)}`)
   if(format==='excerpt')return svg('0 0 540 226',`${sun}
     ${[0,1,2].map(j=>`<g transform="translate(0 ${j*37})">
       <path d="M0 163L125 55 167 86 250 15 328 110 373 86 460 123 558 41V260H0Z" fill="${['#706587','#4e4665','#302841'][j]}" opacity=".97"/>
       ${repeat(16,i=>`<path d="M0 ${163+i*4}L125 ${55+i*5} 167 ${86+i*5} 250 ${15+i*6} 328 ${110+i*4} 373 ${86+i*5} 460 ${123+i*4} 558 ${41+i*5}" opacity=".68"/>`)}
       </g>`).join('')}`)
   if(format==='txt')return svg('0 0 540 226',`${sun}
     ${repeat(13,i=>{
       const h=45+(i*79)%100
       return `<g transform="translate(${i*43-10} ${229-h})"><path d="M0 0L22-22 45 0V160H0Z" fill="#253c46" stroke-width="2"/>
       ${repeat(5,j=>`<path d="M8 ${8+j*25}h9v13H8zM27 ${8+j*25}h9v13h-9z" fill="${(j+i)%3?'none':'#edd69d'}"/>`)}</g>`
     })}<path d="M220 203V21H259V203ZM213 21L240-30 266 21Z" fill="#1c2d36" stroke-width="3"/>
     <circle cx="240" cy="47" r="13"/><path d="M240 39v8l6 3" stroke-width="3"/>`)
   return svg('0 0 540 226',`<g stroke-width="2.4">${repeat(5,i=>`<g transform="translate(${95+i*83} 243) rotate(${i*19-38}) scale(${i%2?.8:1})">
     <path d="M0 0Q0-95 0-226"/>
     ${repeat(7,j=>`<path d="M0 ${j*25-77}q-60-23-58-64 47 13 58 64q63-25 60-69-49 21-60 69" fill="#8e4939"/>`)}</g>`)}</g>`)
 }


 function jacket(item){
   const shade=['pine','dusk','clay','indigo','coast','grove'][['md','txt','retelling','excerpt','epub','pdf'].indexOf(item.format)]
   return `<div class="binding"><div class="cover bound ${shade}"><div class="edition">${formats[item.format]}</div>
     <strong>${escape(item.title)}</strong><div class="coverArt">${jacketPrint(item.format)}</div></div></div>`
 }
 function shelfOrder(l){
   const f=l.filters
   const term=f.term.trim().toLowerCase()
   const items=l.items.map((item,i)=>({item,i,pos:l.positions[item.version]}))
     .filter(({item,pos})=>item.archived===l.archive&&(!f.state||(f.state==='started'?!!pos:!pos))&&
       (!inStudy(l)||!f.format||item.format===f.format)&&
       [item.title,item.author,item.translator,item.edition,formats[item.format]].some(v=>v?.toLowerCase().includes(term)))
   if(f.order==='recent')items.sort((a,b)=>(b.pos?.updated||0)-(a.pos?.updated||0))
   return items
 }
 function libraryCards(l){
   const items=shelfOrder(l)
   if(inStudy(l))return fly.cards(l,items)
   const grid=l.filters.grid
   if(!items.length)return `<div class="emptyShelf">${l.items.some(i=>i.archived===l.archive)?'没有匹配的书籍，请修改搜索词或阅读状态。':
     l.archive?'归档后可在这里恢复或核对删除范围。':l.offline?'选择「试读合成样本」，预览《潮汐手记》的章节与段落。':'还没有在读材料。先添加一份合成文本，或录入纸书短摘。'}</div>`
   return `<div class="${grid?'jackets':'catalogRows'}">${items.map(({item:t,i,pos})=>{
     const percent=pos?Math.round(pos.position/t.paragraphCount*100):0
     const open=t.archived?jacket(t):btn('open-'+i,jacket(t),'openCover','打开共读 '+escape(t.title))
     return `<div class="libItem">${open}<div class="itemText"><h2 title="${escape(t.title)}">${escape(t.title)}</h2><p>${material(t)}</p>
        <small>${t.format==='pdf'?t.paragraphCount+' 页':t.sectionCount+' 节　·　'+t.paragraphCount+' 段'}　·　${t.characters} 字符</small>
        <div class="editionTrack"><i><b style="width:${percent}%"></b></i>${pos?'位置 '+percent+'%':'未读'}</div></div>
        <div class="libTools">${t.archived?btn('restore-'+i,'恢复在读','soft')+btn('remove-'+i,'删除…','link danger'):
          btn('open-'+i,(pos?'继续阅读 ':'打开共读 ')+icon('forward',15),'soft')+
          (l.offline?'':btn('edition-'+i,'添加版本','link'))+btn('archive-'+i,'归档','link')}</div></div>`
   }).join('')}</div>`
 }
 function catalogue(l){
   const f=l.filters,count=l.items.filter(i=>i.archived).length
   const latest=l.items.filter(t=>!t.archived&&l.positions[t.version]).sort((a,b)=>l.positions[b.version].updated-l.positions[a.version].updated)[0]
   const pos=latest&&l.positions[latest.version]
   const tryBooks=l.offline?'':btn('pdfExample',icon('book',16)+' 试读 PDF','link')+btn('epubExample',icon('book',16)+' 试读图文 EPUB','link')
   const add=l.offline?btn('example',icon('book',18)+(l.items.length?' 重开合成样本':' 试读合成样本'),'soft'):btn('add',icon('book',18)+' 添加阅读材料','soft')
   return `<div class="stacks">
     ${latest&&!l.archive?`<section class="seaHero lately"><div><div class="where">${icon('star',18)} AI 共读　/　最近阅读</div>
       <h1>${escape(latest.title)}</h1><p>${escape(latest.edition)}　·　${latest.format==='pdf'?'第 '+pos.ordinal+' 页':'第 '+Number(pos.anchor.chapter.slice(1))+' 节　第 '+pos.ordinal+' 段'}</p>
       ${btn('open-'+l.items.indexOf(latest),'继续阅读 '+icon('forward',16),'soft')}
       ${l.offline?'':btn('add','＋ 添加阅读材料','link')}${tryBooks}</div>${seascape()}</section>`:
       `<section class="seaHero"><div><div class="where">${icon('star',18)} AI 共读</div>
       <h1>从一段文字，读到一个问题</h1><p>选出在意的段落，让 AI 梳理线索。每条引文都能回到书里。</p>
       ${add}${tryBooks}${!l.items.length&&!l.offline?btn('example','试读文本样本','link'):''}</div>${seascape()}</section>`}
     ${l.dueCount&&!l.archive?`<div class="jActions jReminder">${btn('jToday',icon('book',17)+' 今天有 '+l.dueCount+' 个问题可回想 '+icon('forward',15),'soft')}</div>`:''}
     <div class="libRow"><h2>本地书库</h2><div class="switch">
      ${btn('active','在读　'+(l.items.length-count),'','',pressed(!l.archive))}
      ${btn('archived','已归档　'+count,'','',pressed(l.archive))}</div></div>
     ${l.items.length?`<div class="refine">
       <label>${icon('search',17)}<input type="search" data-field="catalogQuery" maxlength="100" placeholder="书名、作者、译者或版本" aria-label="搜索书目" value="${escape(f.term)}"></label>
       <select data-filter="state" aria-label="阅读状态">${[['','全部状态'],['started','已开始'],['new','未读']].map(([key,name])=>`<option value="${key}" ${f.state===key?'selected':''}>${name}</option>`).join('')}</select>
       <select data-filter="order" aria-label="书库排序"><option value="recent">最近阅读</option><option value="new" ${f.order==='new'?'selected':''}>最近添加</option></select>
       <div class="switch">${btn('jackets',icon('board',16),'','封面视图',pressed(f.grid))+btn('rows',icon('list',16),'','列表视图',pressed(!f.grid))}</div>
     </div>`:''}
     <div class="shelfEntries">${libraryCards(l)}</div>
     <p class="libNotice">${icon('shield',16)} ${l.offline?'离线预览只演示合成样本，刷新后重置。':'试用书库仅限合成材料。工作台备份包含本区已保存的书库内容，也可在这里单独备份书库。'}</p>
   </div>`
 }

 // Book-only backups never use the workspace backup action or a user-provided path.
 const bytes=n=>n>=1048576?(n/1048576).toFixed(1)+' MiB':Math.max(1,Math.round(n/1024))+' KiB'
 const stamp=n=>new Date(n).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',
   hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
 function bookplate(){
   return svg('0 0 248 150',`<g stroke-width="1.1" opacity=".9">
     ${repeat(17,i=>`<path opacity=".32" d="M-10 ${125-i*3} Q70 ${65-i*5} 128 ${102-i*3} T268 ${69-i*2}"/>`)}
     <path fill="#174f43" d="M34 98 128 66l80 27-95 38z"/>
     <path fill="#c5d6b4" d="M34 98q-8 6 0 14l79 34 95-39V93l-95 38z"/>
     <path stroke="#3c685b" d="M112 136 35 104m78 36 93-39m-93 35 93-39"/>
     <path fill="#124339" d="M47 78 134 48l83 26-91 35z"/>
     <path fill="#ebdbab" d="M47 78q-8 8 0 15l79 31 91-35V74l-91 35z"/>
     <path stroke="#9d8550" d="M49 85l77 30 90-35m-90 39 90-35"/>
     <path fill="#174f43" d="M54 64 129 38l71 23-80 28z"/>
     <path fill="#fcf4d7" d="M54 64q-6 6 0 12l66 25 80-29V61l-80 28z"/>
     <path fill="#bb6849" d="m153 83 16-6v28l-8-4-8 9z"/>
     <path fill="#12483d" d="M124 7 94 18v21q1 22 30 34 29-12 30-34V18z"/>
     <path stroke="#f8dd98" d="M124 13 100 22v17q1 18 24 28 23-10 24-28V22z"/>
     <path stroke-width="2.5" d="m113 39 8 8 15-18"/></g>`)
 }
 function copyCounts(n){
   const rows=[['书籍版本',n.versions],['已归档',n.archived],['划线',n.highlights],
     ['读书笔记',n.thoughts+n.notes],['AI 共读',n.maps],['书签',n.bookmarks],['续读位置',n.progress],
     ['练习修订',n.revisions],...(n.reports?[['阅读报告',n.reports],['报告修订',n.reportRevisions]]:[]),...(n.roundtables?[['跨书圆桌',n.roundtables],['研读稿版本',n.tableRevisions]]:[]),...(n.comparisons?[['双书精读',n.comparisons],['观点版本',n.pairRevisions]]:[]),...(n.routes?[['多书路线',n.routes]]:[]),...(n.outcomes?[['研读成果',n.outcomes],['回答版本',n.entries],['主动回想',n.recalls],['回想计划',n.plans]]:[])]
   return `<div class="copyCounts">${rows.map(([label,value])=>
     `<div><b>${value}</b><small>${label}</small></div>`).join('')}</div>`
 }
 function backups(l){
   const b=l.backups,p=b.preview,r=b.restored
   const list=b.items||[],page=b.offset||0
   const result=r||p||b.created&&b
   const place=r?r.directory:b.directory
   const title=r?'已恢复并复核':p?'核对恢复范围':b.created?'备份已校验':'备份与恢复'
   const note=r?(r.target==='copy'?'副本已保存到下方目录，当前书库保持原样。':'已恢复至本区，返回书库即可查看。'):
     p?'已校验 ZIP、原件、笔记和引文位置。仅恢复你信任的备份。':
     b.created?'已重新读取并核对备份。请将 ZIP 另存到安全的独立存储。':
     '保存本区的原文、划线与笔记、共读记录、书签和进度。包括已归档版本。'
   return `<div class="vault">
    <section class="vaultHead">
     <div class="where">${icon('shield',16)} ${l.practice?'练习区':'正式区'}　/　书库专用</div>
     <h1>${title}</h1><p>${note}</p>
     ${p||r?btn('backups',icon('back',15)+' 备份列表','soft'):btn('backupNow',icon('book',17)+' 立即备份','soft')}
     ${bookplate()}
    </section>
    <section class="vaultBody">
      ${result?`<div role="status"><div class="libRow"><h2>${p?'备份内容':r?'恢复内容':'这次备份'}</h2>
        <small class="verified">${icon('check',14)} 校验通过</small></div>${copyCounts(result.counts)}</div>`:''}
      ${p?`<div class="restorePlan"><h3>恢复到哪里？</h3>
        <p>${p.confirmations.empty?'本区尚未创建书库。可以恢复到本区，也可以单独保存一份副本。':'本区已有书库。将在备份目录另建副本，不覆盖当前内容。'}</p>
        <div class="restoreActions">${btn('recover-copy','恢复为独立副本','go')}
        ${p.confirmations.empty?btn('recover-empty','恢复到本区空书库','soft'):''}
        ${btn('backups','取消','link')}</div></div>`:''}
      ${p||r?'':`<div class="libRow"><h2>本机备份</h2>${btn('backups','刷新列表','link')}</div>
       ${list.map((v,i)=>`<div class="copyRow"><div>${icon('book',18)}<div><b>${stamp(v.modified)}</b>
        <small>ZIP　·　${bytes(v.size)}　·　${escape(v.name.slice(-68,-60))}</small></div></div>
        ${btn('verify-'+i,'校验与恢复 '+icon('forward',14),'link')}</div>`).join('')||
        '<p class="emptyCopies">还没有本区备份。创建第一份后，可在这里校验和恢复。</p>'}
       ${b.count>list.length?`<div class="libRow pages">${btn('copies-'+Math.max(0,page-8),'上一页','link','',page?'':'disabled')}
        <small>${page+1}–${page+list.length} / ${b.count}</small>
        ${btn('copies-'+(page+8),'下一页','link','',page+list.length<b.count?'':'disabled')}</div>`:''}`}
      <div class="vaultInfo"><b>${r?'恢复目录':'备份目录'}</b><p>${escape(place)}</p>
        ${p||b.created?`<details><summary>备份文件与 SHA-256</summary><p>${escape(p?.name||b.created)}</p>
          <p>${escape(p?.digest||b.created.slice(-68,-4))}</p></details>`:''}
        <p>书库备份仅包含本区已保存的阅读资料。要同时保存其他场景和协作回执，请使用工作台备份。两种 ZIP 均未加密，含原书、已存报告和私人批注，请妥善保管。未保存的草稿不会写入备份。</p>
      </div>
    </section></div>`
 }
 function fileInput(l){
   const file=l.binary
   if(l.form.format==='pdf')return `<div class="epubInput">
     <label class="fileLabel">${icon('book',20)} ${file?'重新选择':'选择 PDF 文件'}
       <input data-file type="file" aria-label="选择 PDF 文件" accept=".pdf,application/pdf"></label>
     <p>${file?escape(file.name)+'　·　'+file.pages+' 页　·　'+file.characters+' 字符':'保留原页版式，在纸面上划线、提问和查证'}</p>
     </div><p class="libNotice">仅限合成样本，352 KiB、48 页、12 万字以内。无文字层的页面可写手记。原页图像留在本机。</p>`
   return `<div class="epubInput">
     <label class="fileLabel">${icon('book',20)} ${file?'重新选择':'选择 EPUB 电子书'}
        <input data-file type="file" aria-label="选择 EPUB 电子书" accept=".epub,application/epub+zip"></label>
     ${file?`<p>${escape(file.name)}　·　${file.headings.length} 节　·　${file.images} 幅图　·　${file.notes} 则注</p>`:
       '<p>本机识别书目、阅读顺序、图注和脚注</p>'}
    </div><p class="libNotice">请仅选择合成样本。支持 352 KiB 以内的可重排 EPUB 和书内 PNG、JPEG。图片留在本机。</p>`
 }
 function intake(l){
   const f=l.form,manual=paper(f.format),electronic=['epub','pdf'].includes(f.format)
   const field=(k,name,n,tip='选填')=>`<label>${name}<input data-field="${k}" maxlength="${n}" placeholder="${tip}" value="${escape(f[k])}" ${k==='title'&&f.book?'readonly':''}></label>`
   return `<div class="libSheet"><div class="libArt">
     <div class="where">${icon('star',18)} AI 共读</div><h1>${f.book?'添加新版本':'添加阅读材料'}</h1>
     <p>${f.book?'同一本书的不同译本或修订稿会并列保留。换版后可以重新定位段落。':'先在本机预览分段。入库后再挑选想读懂的句子，交给 AI 一起研读。'}</p>
     ${seascape()}</div>
     <div class="libForm"><div class="libRow"><h2>材料来源</h2>${f.book?'':f.format==='pdf'?btn('pdfExample','使用 PDF 样书','link'):electronic?btn('epubExample','使用图文样书','link'):btn('example','填入合成样本','link')}</div>
       <div class="libTypes">${Object.entries(formats).filter(([key])=>!l.offline||!['epub','pdf'].includes(key)).map(([key,name])=>btn('fmt-'+key,name,'','',pressed(key===f.format))).join('')}</div>
       <div class="libFields">${field('title','书名',100,'必填')+field('edition','版本',60,'如 初版、手录一')+field('author','作者',60)+field('translator','译者',60)}
       ${manual?field('heading','章节',80)+field('page','页码',24,'未填显示未知'):''}</div>
       ${electronic?fileInput(l):`<div class="libRow"><b>${manual?formats[f.format]:'正文'}</b>${manual?'<small>最多 4,000 字</small>':
         `<label class="link fileLabel">${icon('up',15)} 选择 UTF-8 文件<input data-file type="file" accept=".txt,.md,.markdown"></label>`}</div>
       <textarea data-field="text" rows="6" aria-label="录入正文" placeholder="${manual?'请使用合成文字演示…':'粘贴合成文本，或选择 TXT / Markdown 文件，最多 224 KiB…'}">${escape(f.text)}</textarea>
       <p class="libNotice">${f.format==='retelling'?'转述只用于提出待核问题，不会显示为引文。':manual?'仅核对手工录入的文字，无法验证纸书原页。':'按标题和换行分段，保留标记，不加载图片、网页或脚本。'}</p>`}
       <label class="assent"><input type="checkbox" data-field="synthetic" ${f.synthetic?'checked':''}>我确认仅使用合成材料试用</label>
       <div class="libTools">${btn('backShelf','取消','link')+btn('inspectImport',(f.format==='pdf'?'预览页面 ':'预览分段 ')+icon('forward',16),'go')}</div>
     </div></div>`
 }
 function inspectImport(l){
   const p=l.preview,t=p.item||p.duplicate
   return `<div class="libSheet"><div class="libArt">${jacket(t)}<h2>${escape(t.title)}</h2>
     <p>${material(t)}</p>${paper(t.format)?`<p>${sourceLabel(t)}</p>`:''}</div><div class="libForm">
     <div class="where">${icon('shield')} 本机预览　·　未调用 AI</div>
     <h1>${p.duplicate?'书库已有这份材料':t.format==='pdf'?'核对 PDF 书目与页数':'核对书目与分段'}</h1>
     <div class="libCounts">${(t.format==='pdf'?[[t.paragraphCount,'页'],[t.characters,'字符'],[l.binary.empty,'页仅供查看']]:[[t.sectionCount,'节'],[t.paragraphCount,'段'],[t.characters,'字符']]).map(([v,k])=>`<span><b>${v}</b> ${k}</span>`).join('')}</div>
     ${t.format==='epub'&&l.binary?`<div class="contentsPreview">
       <b>${l.binary.images} 幅插图　·　${l.binary.notes} 则注释</b>
       ${l.binary.headings.slice(0,5).map((title,i)=>`<div><small>${two(i)}</small>${escape(title)}</div>`).join('')}
       ${t.sectionCount>5?'…':''}</div>`:''}
     ${p.duplicate?`<p>相同材料已经${t.archived?'归档':'在读'}，本次不会新增副本。</p>`:
     `<small>开头节选　·　${formats[t.format]}</small><div class="specimen">${escape(p.sample)}</div>`}
     <p class="libNotice">${l.offline?'合成样本只在当前预览页面保留。':'入库后，原书会随本区的工作台备份和书库备份一起保存。备份 ZIP 未加密。'}</p>
     <div class="libTools">${btn(l.offline?'backShelf':'editImport',l.offline?'取消':'返回编辑','link')}
       ${p.duplicate?btn('reuse',t.archived?'恢复并打开':'打开已有版本','go'):btn('import','确认入库并打开 '+icon('forward',16),'go')}</div>
    </div></div>`
 }
 function deletion(l){
   const {item,remaining}=l.removal
   return `<div class="deleteSheet"><div class="where danger">不可撤销</div>
     <h1>删除这个本地版本？</h1><h2>${escape(item.title)}</h2><p>${material(item)}　·　${escape(item.version.slice(0,6))}</p>
     <p>将删除此版本的书目和${paper(item.format)?'手录材料':'本地正文副本'}，共 ${item.format==='pdf'?item.paragraphCount+' 页':item.sectionCount+' 节、'+item.paragraphCount+' 段'}。${remaining?'同书另外 '+remaining+' 个版本会保留。':'这是本书最后一个版本。'}</p>
     <p>将同时移除 ${l.removal.impact?.highlights||0} 处划线、${l.removal.impact?.thoughts||0} 条想法、${l.removal.impact?.bookmarks||0} 个书签、${l.removal.impact?.maps||0} 条共读记录${l.removal.impact?.progress?'和续读位置':''}。${l.removal.impact?.outcomes?`同时删除 ${l.removal.impact.outcomes} 条研读及全部历史，含 ${l.removal.impact.plans} 个回想计划。已导出的文件仍会保留。`:''}${l.removal.impact?.routes?`另有 ${l.removal.impact.routes} 条引用此书的多书路线及其中的判断会一并删除。`:''}${l.removal.impact?.reports?`同时删除 ${l.removal.impact.reports} 份阅读报告及 ${l.removal.impact.reportRevisions} 版修订与私人批注。`:''}${l.removal.impact?.roundtables?`同时删除 ${l.removal.impact.roundtables} 场关联圆桌、全部发言及 ${l.removal.impact.tableRevisions} 版研读稿。`:''}${l.removal.impact?.comparisons?`同时删除 ${l.removal.impact.comparisons} 份双书精读及其 ${l.removal.impact.pairRevisions} 版个人观点。`:''}</p>
     <p>此版本的段落链接将失效。不会删除电脑上的源文件、已有导出或备份。已发协作及授权仍保留，需要时请先到协作箱撤回授权。</p>
     <div class="libTools">${btn('backShelf','保留版本','soft')+btn('delete','确认删除本地版本','go erase')}</div></div>`
 }


 // R09. Anchors refer to the text of one physical PDF page. Drawing and hit
 // testing use the same crop-relative glyph intervals, before page rotation.
 const pageName=i=>'第 '+i+' 页'
 const sheetLabel=(s,i)=>pageName(i)+(s.label&&s.label!==String(i)?' · 页码 '+escape(s.label):'')
 const pageRange=anchors=>'第 '+anchors[0].page+(anchors.length>1?'–'+anchors.at(-1).page:'')+' 页'
 const sheetAt=(w,i)=>w.book.sheets[i-1]
 function pdfIndex(l){
   const w=l.read,b=w.book
   return `<aside class="left indexPane pdfIndex" aria-label="PDF 页面">
    <div class="where">${icon('book',15)} PDF　·　${b.sheets.length} 页</div>
    <h2>${escape(b.title)}</h2>
    ${versionPicker(l)}
    <div class="pdfRail">${b.sheets.map((s,i)=>{
      const num=i+1, marks=b.marks.filter(m=>m.anchors.some(a=>a.page===num))
      const status=w.picked.includes(num)?'共读中':marks.length?marks.length+' 条摘记':s.issue?'仅原页':s.columns?'分栏':''
      return btn('sheet-'+num,`<img alt="" src="${s.thumb}"><span><strong>${pageName(num)}</strong>
        ${s.label?`<small>页码 ${escape(s.label)}</small>`:''}
        ${status?`<em>${status}</em>`:''}</span>`,'miniSheet',pageName(num),pressed(num===w.source))
    }).join('')}</div></aside>`
 }
 function pdfBar(w){
   return `<div class="pdfBar">
     <div>${btn('prevPdf',icon('back',15),'','上一页',w.source===1?'disabled':'')}
       <span data-pdf-counter>${w.source} / ${w.book.sheets.length}</span>
       ${btn('nextPdf',icon('forward',15),'','下一页',w.source===w.book.sheets.length?'disabled':'')}</div>
     <div>${btn('zoomOut','−','','缩小原页',w.zoom===70?'disabled':'')}
       ${btn('zoomFit',w.zoom===100?'适宽':w.zoom+'%','','适应宽度')}
       ${btn('zoomIn','＋','','放大原页',w.zoom===200?'disabled':'')}</div>
     <div>${btn('facsimile','原页','','',pressed(!w.proof))+btn('transcript','文字层','','',pressed(w.proof))}</div>
   </div>`
 }
 function pdfBox(s,a,cls,id=''){
   if(!a||a.page===undefined||a.start===a.end)return ''
   let out=''
   for(const run of s.runs){
     const i=Math.max(0,a.start-run.start),j=Math.min(run.x.length-1,a.end-run.start)
     if(j<=i)continue
     const x=run.x[i],y=run.top,u=run.x[j],v=run.bottom
     const [l,t,r,b]=s.rotation===90?[10000-v,x,10000-y,u]:s.rotation===180?[10000-u,10000-v,10000-x,10000-y]:
       s.rotation===270?[y,10000-u,v,10000-x]:[x,y,u,v]
     out+=`<i class="pdfInk ${cls}" style="left:${l/100}%;top:${t/100}%;width:${(r-l)/100}%;height:${(b-t)/100}%" ${id?'data-pdf-ink="'+id+'"':''}></i>`
   }
   return out
 }
 function pdfHits(w,s,i){
   const on=a=>a.page===i
   return penMarks(w).map(m=>pdfBox(s,m.anchors.find(on),m.color,m.id)).join('')+
     pdfBox(s,w.parts[i],'chosenPdf')+pdfBox(s,w.clip?.kind!=='pageNote'&&w.clip?.anchors.find(on),'inUse')+
     (w.highlight?.page===i?pdfBox(s,w.highlight,'foundPdf'):'')
 }
 function versionHint(w){
   const hint=w.moved==='manual'?'需要重新定位。未找到唯一对应的原句，请在本版重新选段。':
     w.moved==='unique'?'在本版找到一处相同文字。请核对高亮处再选材。':''
   return hint?`<div class="caution">${hint}</div>`:''
 }
 function pdfFace(w){
   return `<div class="pdfStack ${w.proof?'readingText':''}" style="--zoom:${w.zoom}%">
   ${versionHint(w)}
   ${w.book.sheets.map((s,index)=>{
      const i=index+1, row=rowAt(w,i), turned=s.rotation%180
      const ratio=turned?s.height/s.width:s.width/s.height
      const note=w.book.marks.find(m=>m.kind==='pageNote'&&m.anchors[0].page===i)
      return `<section class="pdfLeaf" id="line${i}" data-sheet="${i}">
       <div class="pdfCaption"><span>${sheetLabel(s,i)}</span>
         <div>${s.runs.length&&sheetAt(w,i+1)?.runs.length?btn('bridge-'+i,'跨页划线','link','跨页划线，从第 '+i+' 页末行到下一页首行'):''}
         ${s.runs.length?btn('mark-'+i,w.picked.includes(i)?'已选':'＋ 选页','link','选取第 '+i+' 页共读',pressed(w.picked.includes(i))):''}
          ${btn('pageNote-'+i,icon('note',15)+(note?' 已写手记':' 手记'),'link','第 '+i+' 页手记')}
          ${btn('bookmark-'+i,bookmarkIcon(bookmarkAt(w,i)),'ribbon','第 '+i+' 页书签',pressed(!!bookmarkAt(w,i)))}</div></div>
       ${w.proof?`<div class="pdfText"><small>${s.columns?'分栏或表格，送出前请对照原页核对顺序。':'提取文字 · 换行沿用本机识别结果'}</small><p data-prose="${i}">${inkText(w,row,w.highlight?.page===i)}</p></div>`:
         `<div class="pdfFace" style="aspect-ratio:${ratio}" data-face="${i}">
           <img draggable="false" alt="PDF 原文第 ${i} 页" src="${w.images.get(i)||s.thumb}">
           ${pdfHits(w,s,i)}<div class="dragInk"></div>
           <span class="pageLoad" ${w.images.has(i)?'hidden':''}>载入原页…</span></div>`}
       ${s.issue?`<p class="pdfWarn">${escape(s.issue)}，此页可查看、加书签或写手记。</p>`:''}
      </section>`
   }).join('')}</div>`
 }
 function pdfBounds(w,c){
   const first=c.anchors[0],last=c.anchors.at(-1)
   const select=(a,key,caption)=>{
     const runs=sheetAt(w,a.page).runs
     return `<label>${caption}<select data-bound="${key}" aria-label="${caption}" ${c.edit?'disabled':''}>${runs.map((r,i)=>{
       const end=r.start+r.x.length-1
       const selected=a[key]>=r.start&&a[key]<=end
       return `<option value="${key==='start'?r.start:end}" ${selected?'selected':''}>${i+1} · ${escape(sliceRow(rowAt(w,a.page),{...a,start:r.start,end}).text.slice(0,24))}</option>`
     }).join('')}</select></label>`
   }
   return `<div class="pdfBounds">${select(first,'start','起始行')+select(last,'end','结束行')}</div>`
 }
 function notePanel(w){
   const c=w.clip
   return `<div class="inkPanel marginal">
     <div class="libRow"><h2>第 ${c.anchors[0].page} 页手记</h2>${!c.edit?btn('closeClip',icon('close',16),'pane','关闭手记'):''}</div>
     <p class="libNotice">手记跟随这一页保存在本机，不作为 AI 引文。</p>
     ${c.edit?`<div class="thoughtEdit"><textarea data-field="thought" rows="7" maxlength="1200" aria-label="我的想法" placeholder="记下关于这页图文的想法…">${escape(c.draft)}</textarea>
       <div class="libRow">${btn('dropThought','取消','link')+btn('saveThought','保存手记','soft')}</div></div>`:
       `<p class="keptThought">${escape(c.thought)}</p><div class="libRow">${btn('thought','编辑手记','link')+btn('eraseClip','删除手记','link danger')}</div>
       ${c.deleting?`<div class="caution">删除本页手记？${btn('keepClip','取消','link')+btn('confirmErase','确认删除','link danger')}</div>`:''}`}
    </div>`
 }
 function pdfPoint(s,x,y,strict){
   const [u,v]=s.rotation===90?[y,1-x]:s.rotation===180?[1-x,1-y]:s.rotation===270?[1-y,x]:[x,y]
   let best=null,dist=Infinity
   for(const r of s.runs){
     const dx=Math.max(0,r.x[0]-u*10000,u*10000-r.x.at(-1))
     const dy=Math.max(0,r.top-v*10000,v*10000-r.bottom)
     const d=dx+dy*3
     if(d<dist){dist=d;best=r}
   }
   if(!best||strict&&dist>100)return null
   const i=best.x.findIndex((p,i)=>i>0&&(p+best.x[i-1])/2>u*10000)
   return best.start+(i<0?best.x.length-1:i-1)
 }

 function versionPicker(l){
   const w=l.read,b=w.book
   const options=l.items.map((item,i)=>item.book===b.book&&!item.archived?
     `<option value="${i}" ${item.version===b.version?'selected':''}>${escape(item.edition)} · ${escape(item.version.slice(0,6))}</option>`:'').filter(Boolean)
   const where=isPdf(w)?'当前页原文':'第 '+w.source+' 段'
   return options.length>1?`<label>切换版本，查找${where}<select data-edition>${options.join('')}</select></label>`:''
 }
 function localIndex(l){
   if(isPdf(l.read))return pdfIndex(l)
   const w=l.read,b=w.book,t=b.item
   const selectedSections=isEpub(w)?new Set(materialRows(w).map(p=>p.anchor.chapter)):new Set()
   if(inStudy(l))return fly.contents(l,versionPicker(l),selectedSections)
   return `<aside class="left indexPane" aria-label="书籍目录">${jacket(t)}
      <h2>${escape(t.title)}</h2><p>${material(t)}</p>
      ${versionPicker(l)}
      <div class="chapters"><div class="libRow"><b>目录</b><small>${b.contents.length} 节</small></div>
       ${b.contents.map((c,i)=>btn('section-'+i,`<small>${two(i)}</small><span>${escape(c.heading)}</span>${selectedSections.has(c.chapter)?icon('star',14):''}`,
        'chapter'+(c.chapter===b.chapter?' current':''),'',pressed(c.chapter===b.chapter))).join('')}</div>
     </aside>`
 }
 const bookmarkIcon=(on)=>`<svg aria-hidden="true" width="17" height="19" viewBox="0 0 20 22" fill="${on?'currentColor':'none'}" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 2h12v18l-6-4-6 4z"/></svg>`
 const bookmarkAt=(w,id)=>w.book.marks.find(m=>m.kind==='bookmark'&&sameSpan(m.anchors[0],rowAt(w,id)?.anchor))
 const defaultType=()=>({face:0,size:20,leading:1,measure:1,paper:0})
 function typePanel(w,l){
   const opt=(name,values)=>`<div class="switch">${values.map((v,i)=>btn(name+'-'+i,v,'','',pressed(w.type[name]===i))).join('')}</div>`
   return `<div class="typePanel" role="dialog" aria-label="阅读排版">
     <div class="libRow"><b>阅读排版</b>${btn('fontDefault','恢复默认','link')+btn('font',icon('close',16),'pane','收起排版')}</div>
     <div class="libRow">字体 ${opt('face',['宋体','黑体','楷体'])}</div>
     <div class="libRow">字号<div class="switch">${btn('size-0','A−','','减小字号')}<b>${w.type.size}</b>${btn('size-1','A+','','增大字号')}</div></div>
     <div class="libRow">行距 ${opt('leading',['紧凑','舒适','宽松'])}</div>
     <div class="libRow">版心 ${opt('measure',['窄','中','宽'])}</div>
     ${inStudy(l)?'<div class="libRow">纸色 '+opt('paper',['跟随','柔纸','墨夜'])+'</div>':''}
   </div>`
 }
 function pageTools(w){
   const reading=!w.review&&w.view==='source'
   if(!reading)return ''
   return `<div class="pageTools">
    ${btn('fullText',icon('search',17),'pane','全书查找',pressed(!!w.showResults))}
    ${isPdf(w)?'':btn('font','Aa','pane','阅读排版',pressed(!!w.font))}
    ${btn('focusMode',icon(w.focus?'close':'book',16)+'<span>'+(w.focus?'退出专注':'专注')+'</span>','pane',w.focus?'退出专注':'专注阅读',pressed(!!w.focus))}
    ${btn('showMarks',icon('note',16)+'<span>摘记</span> '+(w.book.marks.length+(w.book.maps?.length||0)),'pane markCount','我的摘记',pressed(!!w.showMarks))}
   </div>`
 }
 function resumeStrip(w){
   const p=w.book.progress,at=p?Math.round(100*p.position/w.book.item.paragraphCount):0
   return `<div class="resumeStrip">
     ${w.peek?btn('resume',icon('back',14)+' 回到续读处','link')+btn('resumeHere','从这里续读','link'):
       `<span>${w.failed?'位置未保存':p?'续读　'+(isPdf(w)?pageName(p.ordinal):label(p.ordinal)):'本地阅读'}</span>`}
     <div><i style="width:${at}%"></i></div><small>${at}%</small>
     ${w.failed?btn('resumeHere','重试','link'):''}</div>`
 }


 const validPlate=src=>/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(src)
 function epubArt(block,index){
   check(validPlate(block.src)&&
     [block.width,block.height].every(n=>Number.isInteger(n)&&n>0&&n<=4096))
   return `<figure class="epubFigure">${btn('plate-'+index,`<img loading="lazy" src="${block.src}" alt="${escape(block.alt)}"
     width="${block.width}" height="${block.height}"><span>${icon('search',15)} 放大</span>`,'openPlate','放大书中插图')}</figure>`
 }
 function pageLine(w,{ordinal:id,text,anchor},role,notes=[]){
   const picked=w.picked.includes(id)&&!w.parts[id],marked=w.source===id&&w.highlight
   const style={heading:'epubHeading',quote:'epubQuote',caption:'epubCaption',list:'epubItem',aside:'epubAside'}[role]||''
   return `<div class="textLine ${picked?'chosen':''} ${marked?'located':''} ${style}" id="line${id}">
     ${btn('mark-'+id,picked?icon('check',15):two(id-1),'markPara','选取第 '+id+' 段',pressed(picked))}
     <p data-prose="${id}">${inkText(w,{ordinal:id,text,anchor},marked)}</p><div class="lineButtons">${btn('pencil-'+id,icon('note',15),'pencil','划线或提问，第 '+id+' 段')}
     ${btn('bookmark-'+id,bookmarkIcon(bookmarkAt(w,id)),'ribbon','第 '+id+' 段书签',pressed(!!bookmarkAt(w,id)))}</div></div>
     ${epubNotes(notes)}`
 }
 function epubNotes(notes=[]){
   return notes.map(n=>`<details class="epubNote"><summary>注 ${escape(n.label)}　<span>查看脚注</span></summary>
        <div>${escape(n.text)}</div></details>`).join('')
 }
 function epubFlow(w,title){
   return w.book.layout.map((block,i)=>{
     if(block.role==='image')return epubArt(block,i)
     if(title&&block.ordinal===1)return title+epubNotes(block.notes)
     return pageLine(w,rowAt(w,block.ordinal),block.role,block.notes)
   }).join('')
 }
 function folio(w){
   const b=w.book,t=b.item
   const i=b.contents.findIndex(c=>c.chapter===b.chapter)
   const heading=b.paragraphs[0].text.replace(/^ {0,3}#{1,6}\s+/,'').trim()===b.heading
   const inlineTitle=isEpub(w)&&heading&&b.layout.find(block=>block.ordinal===1)?.role==='heading'
   const titleLine=heading&&(!isEpub(w)||inlineTitle)&&!(w.source===1&&w.highlight)&&!w.parts[1]&&!penMarks(w).some(m=>m.anchors[0].block==='p1')
   const type=w.type
   const title=`<h1 class="folioTitle ${titleLine&&w.picked.includes(1)?'chosen':''}" ${titleLine?'id="line1"':''}>
       ${titleLine?btn('mark-1',w.picked.includes(1)?icon('check',15):'01','markPara','选取标题行',pressed(w.picked.includes(1))):''}
       <span>${escape(b.heading)}</span></h1>
     <div class="bookRule"><i></i></div>`
   return `<div class="folio face${type.face} ${isEpub(w)?'epubSheet':''}" style="--fSize:${type.size}px;--fLine:${[1.62,1.95,2.24][type.leading]};--measure:${[630,815,980][type.measure]}px">
     <div class="libRow"><span class="where">${isEpub(w)?`<i></i> EPUB　·　${escape(t.author||t.title)}`:icon('book',16)+' '+sourceLabel(t)}</span>
     <small>${two(i)} / ${String(b.contents.length).padStart(2,'0')}　${btn('bookmark-1',bookmarkIcon(bookmarkAt(w,1)),'ribbon','章节书签',pressed(!!bookmarkAt(w,1)))}</small></div>
     ${isEpub(w)?`<div class="epubNumber">第 ${i+1} 节</div>`:''}
     ${inlineTitle?'':title}
     ${versionHint(w)}
     <div class="lines">${isEpub(w)?epubFlow(w,titleLine&&title):
       b.paragraphs.map((p,j)=>!j&&titleLine?'':pageLine(w,p,heading&&!j?'heading':'body')).join('')}</div>
     <div class="libRow endPage">${i?btn('section-'+(i-1),icon('back',15)+' 上一节','link'):'<span></span>'}
       <small>本节共 ${b.paragraphs.length} 段</small>
       ${i+1<b.contents.length?btn('section-'+(i+1),'下一节 '+icon('forward',15),'link'):'<span></span>'}</div>
   </div>`
 }
 const searchPosition=a=>a.page?pageName(a.page):'第 '+chapterNo(a)+' 节 · '+label(Number(a.block.slice(1)))
 const withinSearch=(a,end)=>!end||chapterNo(a)<chapterNo(end)||chapterNo(a)===chapterNo(end)&&
   (Number(a.block.slice(1))<Number(end.block.slice(1))||a.block===end.block&&a.end<=end.end)
 function indexPanel(f){
   const s=f.index,busy=f.building,ready=s?.state==='ready',partial=s?.state==='partial'
   const caption=busy?(f.paused?'正在暂停':'正在建立'):ready?'已就绪':partial?'待续建':s?.state==='repair'?'待修复':s?'未建立':''
   return `<button class="idxHead" data-do="indexPanel" aria-expanded="${!!f.manage}">
     ${icon('list',16)} 本机索引 <span role="status">${caption} ${s&&s.state!=='empty'?s.done+' / '+s.total:''}</span>
     ${icon(f.manage?'up':'down',14)}</button>
     ${f.manage&&s?`<div class="idxBody">
       <progress value="${s.done}" max="${s.total}" aria-label="本版已建索引节数"></progress>
       <small>${ready?'已按本版原件校验。清除索引后仍能逐字查找。':s.state==='repair'?'部分索引未通过校验。当前直接查原书，修复时从最后完好的位置继续。':
         '在本区书库保存本版分节文字，归档时清除。可暂停续建，期间仍可查原书。'}</small>
       <div class="libRow">${busy?btn('pauseIndex','暂停续建','soft','',f.paused?'disabled':''):
         (ready?'':btn('buildIndex',partial?'继续建立':s.state==='repair'?'修复索引':'建立索引','soft'))+
         (s.state==='empty'?'':btn('clearIndex','清除索引','link'))}</div>
       ${f.error?`<p role="alert">${escape(f.error)}</p>`:''}
     </div>`:''}`
 }
 function searchSpread(w,r){
   const counts=r.counts
   if(!counts?.length||r.total<=20&&counts.filter(Boolean).length<3)return ''
   const unit=isPdf(w)?'页':'节'
   const n=Math.min(12,counts.length),groups=[],options=[]
   let rank=0
   for(let i=0;i<n;i++){
     const start=Math.floor(i*counts.length/n),end=Math.floor((i+1)*counts.length/n),first=rank
     for(let j=start;j<end;j++){
       if(!counts[j])continue
       options.push(`<option value="${rank}">第 ${j+1} ${unit} · ${counts[j]} 处</option>`)
       rank+=counts[j]
     }
     const name='第 '+(start+1)+(end>start+1?'–'+end:'')+' '+unit
     groups.push({first,count:rank-first,name,active:first<=r.offset&&r.offset<rank})
   }
   const peak=Math.max(...groups.map(g=>g.count))
   return `<div class="findSpread">
     <div class="libRow"><small>命中分布</small>${options.length>1?`<select data-field="searchJump" aria-label="按${unit}跳转到首处命中">
       <option value="">按${unit}跳转</option>${options.join('')}</select>`:''}</div>
     ${n>1?`<div class="findBars">${groups.map(g=>btn('findPage-'+g.first,
       `<i style="height:${g.count?Math.max(12,Math.round(100*g.count/peak)):4}%"></i>`,
       '',g.name+' · '+g.count+' 处',g.count?pressed(g.active):'disabled')).join('')}</div>`:''}
     <div class="libRow">${btn('findPage-'+Math.max(0,r.offset-20),icon('back',14),'pane','查看上一组命中',r.offset?'':'disabled')}
       <small>第 ${r.offset+1}–${r.offset+r.hits.length} 处</small>
       ${btn('findPage-'+(r.offset+20),icon('forward',14),'pane','查看下一组命中',r.offset+20<r.total?'':'disabled')}</div>
   </div>`
 }
 function bookFinder(w){
   const f=w.finder,r=f.results,until=f.until
   const kind={alias:'别名',form:'词形',exact:'原词'}
   const scope=until?searchPosition(until)+' · 第 '+until.end+' 字':'本版全文'
   const place=h=>isPdf(w)?sheetLabel(sheetAt(w,h.ordinal),h.ordinal):escape(h.heading)+' · '+label(h.ordinal)
   return `<div class="inkPanel bookFinder">
     <div class="libRow"><h2>全书查找</h2>${btn('fullText',icon('close'),'pane','关闭查找')}</div>
     <div class="lookup"><input type="search" maxlength="80" autocomplete="off" spellcheck="false" data-field="term" aria-label="本版全文查找"
       placeholder="查找词句…" value="${escape(f.term)}">${btn('runFind',icon('search',17),'go','查找')}</div>
     ${w.journals?`<div class="switch findModes" role="group" aria-label="匹配方式">
       ${btn('exactFind','逐字匹配','','',pressed(!f.expand))}${btn('expandFind','词形与别名','','',pressed(f.expand))}</div>
       ${f.expand?`<div class="findNames"><input data-field="aliases" autocomplete="off" spellcheck="false" maxlength="204" aria-label="本次查找的别名"
          placeholder="别名选填，用逗号分隔" value="${escape(f.aliases)}">
          <small>支持英文原形和最多 5 个别名，请核对所指。</small></div>`:''}
       <div class="findScope">${btn('limitFind',icon(until?'check':'shield',16)+' 读到此处','', '',pressed(!!until)+(!until&&!f.spot?' disabled':''))}
       <small>${escape(scope)}</small></div>
       ${until?`<div class="findHint">限制查找、摘句和阅读报告，原书仍可翻阅。${f.spot&&!sameSpan(until,f.spot)?btn('updateLimit','改到当前位置','link'):''}</div>`:''}
       <div class="findIndex">${indexPanel(f)}</div>`:''}
     <div class="searchResults" aria-live="polite">
     ${!r?`<div class="findIntro">${icon('quote',22)}<p>从一句原文开始</p><small>查找只在本机进行。选好材料，核对后再交给 AI 共读。</small></div>`:
       `<div class="findCount">${r.total?'找到 '+r.total+' 处'+(r.counts&&r.total>20?'':' <span>'+(r.offset+1)+'–'+(r.offset+r.hits.length)+'</span>'):
         (until?'在阅读上限内未找到。':'本版未找到。')+'试试更短的词句。'}</div>
       ${searchSpread(w,r)}
       ${r.hits.map((h,i)=>`<section class="foundPassage">
         ${btn('hit-'+i,`<small><b>${kind[h.kind]||'原词'}</b>${place(h)}${icon('arrow',14)}</small>
         <span>${escape(h.before)}<mark>${escape(h.word||r.term)}</mark>${escape(h.after)}</span>`,'readHit')}
         <div class="libRow">${btn('hit-'+i,'回原句','link')}
           ${!until?btn('useHit-'+i,isPdf(w)?'共读此行':'共读此段','link'):''}
           ${h.excerpt?btn('quoteHit-'+i,icon('star',14)+' 共读摘句','soft'):''}</div></section>`).join('')}
       <div class="libRow">${r.offset?btn('findPage-'+Math.max(0,r.offset-20),'上一页','link'):''}
        ${r.total>r.offset+20?btn('findPage-'+(r.offset+20),'下一页','link'):''}</div>`}
     </div></div>`
 }

 const pageQuestions=['哪些观测支持或动摇了作者最初的判断？','对照不同页的证据，哪里有转折或冲突？','哪些条件尚未控制，需要怎样验证？']
 const promptsFor=w=>isPdf(w)?pageQuestions:crossQuestions
 const crossQuestions=['对照这些章节，哪些证据改变了最初的判断？','前后的说法有哪些呼应或矛盾？','还有哪些解释值得回到原文核对？']
 function orbital(){
   return svg('0 0 312 92',`<g fill="none" stroke="#a9dbc4">
     ${repeat(11,i=>`<path opacity="${.1+i*.022}" d="M-6 ${76+i*3}C77 ${72-i*5} 177 ${3+i*4} 321 ${51+i*4}"/>`)}
     <path stroke="#ead897" d="M42 54Q96 -2 155 37T266 22" stroke-dasharray="3 3"/>
     ${[[42,54],[155,37],[266,22]].map(([x,y],i)=>`<g transform="translate(${x},${y})">
       <circle r="18" opacity=".4"/><circle r="13" stroke="#ede0ae" fill="#17574e"/>
       <text text-anchor="middle" y="4" font-size="11" stroke="none" fill="#fff3c7">${['I','II','III'][i]}</text></g>`).join('')}
     <path fill="#ffe4a7" stroke="none" d="M213 16q0 10 10 10-10 0-10 10 0-10-10-10 10 0 10-10Z"/>
   </g>`)
 }
 function connectedDesk(w){
   const rows=materialRows(w),count=chapterCount(rows)
   const pdf=isPdf(w)
   const theme=pdf?['梳理证据','对照异同','追问条件']:['追踪观点','对照异同','寻找反例']
   return `<div class="epubDesk inkPanel"><div class="atlasBanner">
     <div class="where">${icon('star',17)} AI 共读</div>
     <h2>${pdf?'跨页阅读地图':'跨章阅读地图'}</h2>
     <p>${pdf?'从原页选句，让 AI 串联证据':'把不同章节的证据放在一起读'}</p>${orbital()}</div>
     <div class="questions">
       ${genreEntry(w)}<div class="libRow"><label for="readerQuestion">想读懂什么？</label>${btn('fullText','全书查找 '+icon('search',14),'link')}</div>
       <textarea id="readerQuestion" rows="2" maxlength="160" data-field="question" placeholder="输入问题，或选择一个共读角度…">${escape(w.question)}</textarea>
       <div class="angles">${theme.map((label,i)=>btn('theme-'+i,label,'','',pressed(w.question===promptsFor(w)[i]))).join('')}</div>
       <div class="libRow selectedLines"><b>共读选段</b><small>${pdf?count+' / 6 页':count+' 节　·　'+rows.length+' / 6 段'}</small></div>
       ${rows.length?`<div class="chapterTrail">${rows.map((p,i)=>`<div>
         ${btn('evidence-'+i,`<small><b>${two(chapterNo(p.anchor)-1)}</b>${pdf?sheetLabel(sheetAt(w,p.ordinal),p.ordinal):escape(w.book.contents[chapterNo(p.anchor)-1].heading)+'　·　'+label(p.ordinal)}</small>
           <span>${escape(p.text)}</span>`,'passage')}
         ${btn('unpick-'+i,icon('close',14),'pane','移除'+pageRef(p))}</div>`).join('')}</div>
        <div class="libRow"><small>共 ${rowLength(rows)} 字</small>${btn('clearPicks','清空选段','link')}</div>
        ${w.suggested?`<small>${escape(w.suggested)}</small>`:''}
        ${btn('localPreview',icon('star',17)+(count>1?(pdf?' 预览跨页地图请求':' 预览跨章地图请求'):' 预览 AI 阅读地图'),'go')}
        ${w.journals?`<div class="jWrite">${journalButton('jFromRows','写研读')}</div>`:''}`:
        `<div class="clueBox"><p>${pdf?'拖过原页文字即可划线，拖到页底可跨页。选好后加入共读。':'点击段号，或划选原文加入共读。翻到下一节，选段会跟着你。'}</p>
         ${btn('suggest',icon('map',17)+(pdf?' 本机推荐跨页选段':' 本机推荐跨章选段'),'soft')}
         <small>${pdf?'每页一处，发送前可逐页核对':'按问题匹配，或选取最多三节的开篇'}</small></div>`}
       <p class="libNotice">${icon('shield',14)} 核对后才发送文字，插图与笔记留在本机</p>
     </div></div>`
 }
 function readingPrompt(w,study){
   if(study){
     const rows=materialRows(w)
     return fly.guide(w,rows,rowLength(rows),genreEntry(w),pageRef)
   }
   if(isEpub(w)||isPdf(w))return connectedDesk(w)
   const t=w.book.item,retelling=t.format==='retelling'
   const rows=materialRows(w)
   const chars=rows.reduce((n,p)=>n+p.anchor.end-p.anchor.start,0)
   return `<div class="inkPanel"><div class="aiPlate"><div class="where">${icon('star',18)} AI 共读</div>
    <h2>${retelling?'把转述变成问题':'绘制阅读地图'}</h2>
    <p>${retelling?'只提出待核问题，暂不下结论。':'从选中的文字里，辨认事实与推断。'}</p>${seascape()}</div>
    <div class="questions">${genreEntry(w)}<label for="readerQuestion">想读懂什么？</label>
     <textarea id="readerQuestion" rows="3" maxlength="160" data-field="question" placeholder="写下问题，或让 AI 帮你梳理线索…">${escape(w.question)}</textarea>
     <div class="libRow">${btn('ideas','换个问题','link')+btn('findText',icon('search',15)+' 本节找线索','link')}</div>
     <div class="libRow selectedLines"><b>本轮材料</b><small>${rows.length} / 6 段 · ${chars} 字</small></div>
     ${w.findMessage?`<div class="foundLines"><p class="libNotice">${escape(w.findMessage)}</p>
       ${w.hits.map(h=>btn('line-'+h.ordinal,label(h.ordinal)+' · '+escape(h.word),'link found')).join('')}</div>`:''}
     ${rows.length?rows.map(p=>`<div class="pickedLine">
        ${btn('line-'+p.ordinal,`<small>${two(p.ordinal-1)}</small><span>${escape(p.text)}</span>`,'peek')}
        ${btn('mark-'+p.ordinal,icon('close',15),'pane','移除第 '+p.ordinal+' 段')}</div>`).join(''):
      `<p class="libNotice">选中一句话即可划线、写想法或问 AI。点段号可加入整段。</p>`}
     ${btn('localPreview',icon('star',17)+' 预览 AI 阅读地图','go','',rows.length?'':'disabled')}
     ${rows.length&&w.journals?`<div class="jWrite">${journalButton('jFromRows','写研读')}</div>`:''}
     <p class="libNotice">${icon('shield',15)} 只发送确认过的问题与选段</p>
    </div></div>`
 }
 function localReader(l,pending,failure){
   const w=l.read,review=w.review,map=w.view==='map'&&!review
   const middle=review?reviewPage(review,pending,failure,w.book.item):map?atlasPage(w):isPdf(w)?pdfFace(w):folio(w)
   const right=review?`<div class="mentor"><div class="brand">${symbol()} 发送前核对</div>
     <div class="turn"><h2>${isPdf(w)?'核对 '+review.paragraphs.length+' 页选文':isEpub(w)?'核对 '+chapterCount(review.paragraphs)+' 节选段':escape(w.book.heading)}</h2><p>${review.includesThought?'本轮仅核对选中的划线和想法，不发送其他笔记。':isPdf(w)?'请核对分栏、表格和换行顺序。仅提交确认的文字与文件页序，原页图片和手记保留在本机。':isEpub(w)?'只提交下列原文，配图和笔记不发送。':sourceLabel(w.book.item)}</p>
     ${isPdf(w)?review.paragraphs.map(p=>`<div class="previewChapter">${sheetLabel(sheetAt(w,p.ordinal),p.ordinal)}　·　${rowLength([p])} 字</div>`).join(''):isEpub(w)?review.paragraphs.map(p=>`<div class="previewChapter">${pageRef(p)}<br>${escape(w.book.contents[chapterNo(p.anchor)-1].heading)}</div>`).join(''):''}
      <p>${w.book.item.format==='retelling'?'这些文字是读者转述。只生成待查问题，不会当成引文。':isPdf(w)?'地图会逐页标注依据。点击引文，回原页核对。':'仅使用勾选的材料生成一张地图。可回到对应段落核对引文。'}</p></div></div>`:
     map?atlasSide(w):w.showResults?bookFinder(w):w.showMarks?marksPanel(w):w.clip?clipPanel(w,inStudy(l)):readingPrompt(w,inStudy(l))
   return `<div class="localSpread ${w.focus&&!map&&!review?'focused':''} ${w.panel?'panelOpen':''} ${w.toc?'tocOpen':''} ${review?'reviewing':''}">
     ${localIndex(l)}<div class="readingColumn">${w.peek&&w.finder?.returnReport&&!review&&!map?
       btn('rpResume',icon('back',15)+' 回到报告 · 判断 '+two(w.finder.returnReport.index),'rqOrigin'):''}${isPdf(w)&&!review&&!map?pdfBar(w):''}<main tabindex="0" class="${isPdf(w)&&!review&&!map?'pdfMain':''}">${middle}</main>${!map&&!review?resumeStrip(w):''}</div><aside class="right">${right}</aside>
     </div>`
 }
 // R10 · One journal per question and edition. Recall replaces the entire desk.
 const journalButton=(key='journal',text='研读成果')=>btn(key,icon('note',16)+text,'soft')
 const dateText=t=>new Date(t/1000).toLocaleDateString('zh-CN',{year:'numeric',month:'short',day:'numeric'})
 const studyKind={start:'初次研读',edit:'修订',recall:'主动回想'}
 const localDay=(offset=0)=>{
   const now=new Date()
   now.setDate(now.getDate()+offset)
   return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')
 }
 const journalArt=()=>svg('0 0 340 154',`<g stroke-width=".8">
   <circle cx="209" cy="76" r="59" stroke="#ebd29b" opacity=".55"/>
   <circle cx="209" cy="76" r="44" stroke="#ebd29b" stroke-dasharray="1 5"/>
   <circle cx="209" cy="61" r="19" fill="#f4da9c" stroke="none"/>
   <path d="M142 143Q191 126 209 143Q226 126 285 143" stroke="#e6c489" stroke-width="2"/>
   ${repeat(23,i=>`<path d="M${60+i*3} ${95+i*2}Q${143+i*2} ${33+i*4} 209 139Q${250-i} ${37+i*3} ${331-i*2} ${68+i*3}" stroke="${i%3?'#9cd2b8':'#f0daab'}" opacity="${.33+i*.025}"/>`)}
   <g fill="#ffe9b5" stroke="none"><path d="M122 20q0 13 12 13-12 0-12 13 0-13-12-13 12 0 12-13M300 30q0 8 8 8-8 0-8 8 0-8-8-8 8 0 8-8"/>
   <circle cx="274" cy="17" r="1.6"/><circle cx="85" cy="64" r="1.8"/></g></g>`)
 function journalRows(o){
   const rows=o.rows.filter(r=>{
     const book=o.books.get(r.version)
     return (!o.edition||r.version===o.edition)&&
       (o.filter==='stream'?true:o.filter==='due'?r.due&&r.due<=o.today:o.filter==='pending'?r.pending:
        o.filter==='map'?r.kind==='map':o.filter==='ink'?['highlight','pageNote'].includes(r.kind):!r.kind)&&
       [book.title,book.author,book.edition,r.question,r.thought].join(' ').toLowerCase().includes(o.term.trim().toLowerCase())
   })
   if(o.order==='first')rows.reverse()
   return rows.map(r=>{
     const item=o.books.get(r.version),due=r.due&&r.due<=o.today
     const label=r.kind==='map'?(r.demo?'地图 · 离线示例':'AI 阅读地图'):r.kind==='highlight'?'划线':r.kind?'手记':
       (r.linked?'关联地图':'研读')+' · '+r.count+' 版'
     const title=r.question||r.thought||(r.anchors[0].page?pageRange(r.anchors):pageRef({anchor:r.anchors[0],ordinal:Number(r.anchors[0].block.slice(1))}))
     return `<section class="jRow" data-kind="${r.kind||'study'}">
       <div class="jSpine">${icon(r.kind==='map'?'map':r.kind?'note':'book',20)}</div>
       ${btn('jOpen-'+r.index,`<small>${escape(item.title)}　·　${escape(item.edition)}　/　${label}</small>
         <strong>${escape(title)}</strong><small>${dateText(r.updated)}${r.pending?'　·　<span>尚待核对</span>':''}${r.due?'　·　'+(due?'到期可回想':r.due+' 回想'):''}</small>`,'jRowText')}
       ${r.kind?btn('jOpen-'+r.index,(r.kind==='map'?'回看地图':'打开摘记')+icon('arrow',15),'link'):
         `<div class="jActions">${btn('jRecall-'+r.index,'合书回想',due?'go':'soft')+btn('jOpen-'+r.index,icon('chevron',18),'pane','查看研读详情')}</div>`}
       </section>`
   }).join('')||`<div class="jEmpty">${icon('book',26)}<h2>${o.term||o.edition?'没有符合条件的记录':o.filter==='due'?'今天的回想已完成':'这里还没有记录'}</h2>
     <p>打开一本书，划选一句原文或保存一张 AI 地图，再点「写研读」。</p>${btn('jExit',o.fromReader?'返回阅读':'去书库','soft')}</div>`
 }
 function journalHome(o){
   const due=o.rows.filter(r=>r.due&&r.due<=o.today).sort((a,b)=>a.due.localeCompare(b.due))
   const categories=o.firefly?[['stream','全部成果'],['ink','划线与手记'],['map','阅读地图'],['all','我的研读'],['pending','待核'],['due','到期回想']]:
     [['all','全部研读'],['due','到期回想'],['pending','待核'],['map','AI 地图'],['ink','划线与手记']]
   return `<div class="jWrap jHome${o.firefly?' ff-log':''}">
    ${o.firefly?fly.journalHeader(o,due):`
    <div class="jHero"><div class="where">${icon('star',16)} 阅读手记　/　${o.today.replaceAll('-',' · ')}</div>
      <h1>${due.length?'今天有 '+due.length+' 个问题值得回想':'研读成果'}</h1>
      ${due.length?btn('jRecall-'+due[0].index,'开始合书回想 '+icon('forward',15),'soft'):'<p>从原句出发，留下自己的判断。合上书，再回答一次。</p>'}${journalArt()}</div>`}
    <div class="jFilters">${categories.map(([k,name])=>btn('jFilter-'+k,name,'','',pressed(o.filter===k))).join('')}</div>
    <div class="jSearch"><label>${icon('search',16)}<input type="search" data-field="termJournal" placeholder="搜索书名、问题或想法" aria-label="检索研读成果" value="${escape(o.term)}"></label>
    <select data-jselect="edition" aria-label="按书筛选"><option value="">全部在读书籍</option>${[...o.books.values()].map(t=>`<option value="${t.version}" ${o.edition===t.version?'selected':''}>${escape(t.title+' · '+t.edition)}</option>`).join('')}</select>
    <select data-jselect="order" aria-label="研读排序"><option value="recent">最近修改</option><option value="first" ${o.order==='first'?'selected':''}>最早修改</option></select></div>
    <div class="jRows">${journalRows(o)}</div></div>`
 }
 function journalField(o,k,label,hint,rows=3){
   return `<label class="jField">${label}<textarea rows="${rows}" maxlength="${k==='question'?160:1200}" aria-label="${label}" data-field="j-${k}" placeholder="${hint}">${escape(o[k]||'')}</textarea></label>`
 }
 function duePicker(o){
   return `<div class="jPlan"><b>下次合书回想</b>
    <div class="jDates">${[['1','明天'],['3','三天后'],['7','一周后'],['none','不安排']].map(([k,v])=>
     btn('jDue-'+k,v,'','',pressed(o.due===(k==='none'?'':localDay(+k))))).join('')}
    <input type="date" aria-label="自定回想日期" min="${localDay()}" data-field="j-due" value="${escape(o.due)}"></div>
    <small>只在书库提醒，可随时改期或取消。</small></div>`
 }
 function journalSource(o,p,i,active){
   const retold=o.item.format==='retelling'
   const quote=o.quote?.index===i?o.quote:null
   const label=(retold?'转述 · 待核':o.item.format==='excerpt'?'手录短摘':'原文')+'　'+pageRef(p)
   return `<section class="jSource"><div class="libRow"><small>${icon('book',14)} ${label}</small>
     ${active?btn('jSource-'+i,'定位 '+icon('arrow',14),'link','回到第 '+(i+1)+' 处依据'):''}</div>
     <p>${quote?highlight(p,quote):escape(p.text)}</p>
     ${quote?btn('jBackQuote','返回伴读核对','link'):''}</section>`
 }
 function journalMap(o){
   const c=o.detail?.companion||o.companion
   if(!c)return o.detail?.mapId?'<p class="libNotice">关联地图已移除，原句仍可核对。</p>':''
   return `<div class="jMap"><div class="where">${icon('map',17)} 共读地图　·　${c.demo?'离线示例':'AI 分析'}</div>
     ${c.nodes.map((n,i)=>`<details><summary>${c.doubts.includes(n.id)?'存疑 · ':''}${escape(n.text)}</summary>
       <p>${escape(n.detail)}</p><small>${escape(n.ask)}</small>${o.mode==='new'?btn('jAsk-'+i,'以此追问研读','link'):''}</details>`).join('')}
     ${o.mode==='detail'?btn('jMap','打开关联地图 '+icon('arrow',15),'link'):''}</div>`
 }
 function journalReview(r,version='now'){
   if(!r)return ''
   return `<div class="jReview"><div class="where">${icon('star')} AI 伴读核对${r.demo?' · 离线示例':''}</div>
    <b>回答与原文</b><p>${escape(r.aligned)}</p>
    ${r.refs.map((a,i)=>btn('jQuote-'+version+'-'+i,`<span>依据 ${Number(a.source.slice(1))}　${escape(a.quote)}</span> ${icon('arrow',15)}`,'jQuote')).join('')}
    <b>还缺什么依据</b><p>${escape(r.limit)}</p><b>再想一步</b><p>${escape(r.ask)}</p>
    ${version==='now'?btn('jFollow','＋ 把追问加入待核项','link'):''}
    <small>引文已逐字核对，判断由你决定。</small></div>`
 }
 function journalVersion(h,i,current=false){
   return `<section class="jVersion ${current?'jCurrent':''}">
     <div class="libRow"><b>第 ${i+1} 版　·　${studyKind[h.kind]}</b><small>${dateText(h.at)}</small></div>
     ${h.answer?`<small>合书原答</small><p>${escape(h.answer)}</p>`:''}
     <small>我的判断</small><p>${escape(h.judgment)}</p>
     ${h.pending?`<small>仍待核对</small><p>${escape(h.pending)}</p>`:''}
     ${journalReview(h.review,i)}</section>`
 }
 const studyDestinations={inspiration:'灵感收集',invest:'投资研究',video:'视频制作'}
 function journalVersions(o){
   const h=o.detail.history
   const pick=(k,label)=>`<label>${label}<select aria-label="${label}" data-jselect="${k}">${h.map((v,i)=>`<option value="${i}" ${o[k]===i?'selected':''}>第 ${i+1} 版 · ${studyKind[v.kind]}</option>`).join('')}</select></label>`
   return `<div class="jActions jPrimary">
      ${btn('jStart',icon('book',16)+' 合书回想','go')+btn('jEdit','改写判断','soft')}
      ${h.length>1?btn('jCompare',o.compare?'单版查看':'历史对照','soft','',pressed(o.compare)):''}
      ${dispatchButton('xJournal','发起协作')}
      ${btn('jExport','导出 Markdown '+icon('arrow',15),'link')}</div>
     ${o.compare?`<p class="jDelta">${icon('note',14)}
       ${h[o.before].judgment===h[o.entry].judgment?'判断相同':'判断有变化'}　·　
       ${h[o.before].pending===h[o.entry].pending?'待核项相同':!h[o.entry].pending?'所看版本无待核项':'待核项有变化'}</p>`:''}
     <div class="jVersions ${o.compare?'jPair':''}">
     ${o.compare?`<div>${pick('before','对照版本')+journalVersion(h[o.before],o.before)}</div>`:''}
     <div>${h.length>1?pick('entry','查看版本'):''}${journalVersion(h[o.entry],o.entry,true)}</div></div>
     ${o.firefly?`<section class="ff-handoff">
       <b>继续使用这条判断</b><small>使用第 ${o.entry+1} 版。可先编辑，确认后才保存或发送。</small>
       <div>${o.canCollect?btn('ffCollect',icon('book',15)+' 收进知识库','soft'):''}
         ${Object.entries(studyDestinations).map(([id,label])=>btn('ffShare-'+id,label+' '+icon('arrow',14),'soft')).join('')}</div>
     </section>`:''}
     <div class="jActions jManage"><small>${o.detail.due?'下次回想　'+o.detail.due:'尚未安排回想'}</small>
     ${btn('jPlan','安排回想','link')+btn('jRemove','删除研读','link danger')}</div>`
 }
 function journalForm(o){
   const reveal=o.mode==='reveal',old=o.detail?.history.at(-1)
   return `${o.mode==='new'?journalField(o,'question','研读问题','合上书后，你想再回答什么？',2):''}
     ${reveal?`<div class="jPair"><section class="jVersion jCurrent"><b>这次的合书原答</b><p>${escape(o.answer)}</p></section>
       <section class="jVersion"><b>上次判断 · 第 ${o.detail.count} 版</b><p>${escape(old.judgment)}</p>
       ${old.pending?`<small>当时的疑问</small><p>${escape(old.pending)}</p>`:''}</section></div>`:''}
     ${reveal&&o.item.format!=='retelling'?`<div class="jActions">${btn('jPreview',icon('star',16)+(o.review?' 重新核对':' 请伴读核对'),'soft')}
       ${o.review?btn('jDropReview','移除本次 AI 核对','link'):'<small>先预览，确认后才发送</small>'}</div>
       ${journalReview(o.review)}`:''}
     ${reveal?`<div class="jActions">${btn('jKeep','保留上次判断','link')+btn('jUse','用本次回答改写','link')}</div>`:''}
     ${journalField(o,'judgment',reveal?'核对后的判断':'我的判断','用自己的话写下理解和理由…',4)}
     ${journalField(o,'pending','仍待核对（可选）','还差哪条证据？下一次准备验证什么？',2)}
     ${duePicker(o)}
     <div class="jActions">${btn('jSave',icon('check',17)+(reveal?' 保存本次回想':o.mode==='new'?' 保存研读':' 另存为新版本'),'go')}
       <small>${o.review?'附存上方 AI 核对，保留合书原答':'只在本机书库保存'}</small></div>`
 }
 function journalBlind(o){
   return `<div class="jBlind"><div class="jHero"><div class="where">${icon('book')} 主动回想　/　合书作答</div>
      <h1>${escape(o.blind.question)}</h1>${journalArt()}</div>
      <div class="jPaper">${journalField(o,'answer','我的回答','试着从记忆中说出判断，再写出支持它的细节…',4)}
      <div class="jActions">${btn('jReveal','写好了，对照原文 '+icon('forward',16),'go')}
      ${btn('jSkip','这次跳过','link')+btn('jTomorrow','明天再想','link')}</div>
      <small>答后才显示原句、旧答和伴读提示。跳过会保留原计划。</small></div></div>`
 }
 function journalPreview(o){
   const r=o.preview,demo=offline(r.runtime)
   return `<div class="jWrap jNarrow"><div class="jPaper">
    <div class="where">${icon('shield',16)} 发送前核对　·　${demo?'离线示例':escape(r.runtime.model||'未配置')}</div>
    <h2>${escape(o.detail.question)}</h2>
    <p>发送本次合书原答和 ${o.detail.paragraphs.length} 处选文。上次判断、待核项和笔记留在本机。</p>
    <p>${escape([r.runtime.provider,r.runtime.host].filter(Boolean).join(' · '))}</p>
    <details open><summary>实际请求正文与系统指令</summary><pre>${escape(r.prompt)}</pre><pre>${escape(r.instructions||'')}</pre></details>
    <div class="jActions">${r.ticket?btn('jGenerate',demo?'演示伴读核对':'确认发送并核对','go'):`<p>${escape(r.runtime.error||'当前模型不可用，可继续手动核对。')}</p>`}
      ${btn('jCancelAI','返回作答','link')}</div></div></div>`
 }
 function journalExport(o){
   const p=o.exported
   return `<div class="jWrap jNarrow"><div class="jPaper">
     <div class="where">${icon('note',16)} 本机导出　/　Markdown</div><h2>${escape(o.detail.question)}</h2>
     <div class="jActions">${btn('jOne','仅第 '+(o.entry+1)+' 版',o.all?'link':'soft','',pressed(!o.all))}
       ${btn('jAll','全部 '+o.detail.count+' 版',o.all?'soft':'link','',pressed(o.all))}
       <label><input type="checkbox" data-jselect="includeAI" ${o.includeAI?'checked':''}> 附上 AI 核对与关联地图</label></div>
     ${p?`<pre class="jMarkdown">${escape(p.markdown)}</pre>
       <small>明文副本保存在 ${escape(p.directory)}。不会随书库删除或恢复。</small>
       <div class="jActions">${btn('jCopy','复制 Markdown','soft')+btn('jWrite','写入 .md 文件','go')}</div>
       ${o.path?`<p class="jNotice" role="status">已写入　${escape(o.path)}</p>`:''}`:btn('jRefresh','重新预览','soft')}
     </div></div>`
 }
 function journalBody(o){
   if(o.mode==='home')return journalHome(o)
   if(o.mode==='blind')return journalBlind(o)
   if(o.mode==='ai')return journalPreview(o)
   if(o.mode==='export')return journalExport(o)
   const d=o.detail,detail=o.mode==='detail',rows=d?.paragraphs||o.paragraphs
   const title=o.mode==='new'?'写研读':o.mode==='reveal'?'回想对照':o.mode==='edit'?'改写判断':o.mode==='plan'?'回想计划':'研读成果'
   return `<div class="jWrap jSpread">
     <div class="jPaper">
       <div class="where">${icon('note',15)} ${title}　/　${escape(o.item.title)}</div>
       ${o.mode==='new'?'':`<h1>${escape(d.question)}</h1>`}
       ${o.mode==='plan'?duePicker(o)+`<div class="jActions">${btn('jSavePlan','保存计划','go')+btn('jClearPlan','取消回想计划','link')}</div>`:
         detail?journalVersions(o):journalForm(o)}
     </div>
     <aside class="jEvidence"><div class="where">${icon('quote',17)} 研读依据　·　${rows.length} 处</div>
       <small>${escape(o.item.edition)}　·　${formats[o.item.format]}${paper(o.item.format)?'　·　待核原书':''}</small>
       ${rows.map((p,i)=>journalSource(o,p,i,detail)).join('')}${journalMap(o)}</aside>
   </div>`
 }
 function journalView(o,pending,failure){
   const home=o.mode==='home',blind=o.mode==='blind'
   return `<div class="desk lib studyDesk">
     <header class="libBar">${btn(home?'jExit':'jBack',icon('back',16)+(home?(o.fromReader?' 返回阅读':' 书库'):' 返回'),'link')}
       <strong>${blind?'合书回想':'研读成果'}</strong>
       ${home||blind?`<small>${icon('shield',14)} 本机书库</small>`:btn('jHome',icon('list',16)+' 全部研读','link')}</header>
     ${failure?`<div role="alert" class="alert">${escape(failure)} ${btn('dismissError','知道了','link')}</div>`:''}
     ${pending?`<div role="status" class="libProgress">${pending==='bookRecallGenerate'?'正在逐句核对… '+btn('cancel','停止等待','link'):'正在本机核对…'}</div>`:''}
     ${o.notice?`<div class="jNotice" role="status">${escape(o.notice)}</div>`:''}
     <div class="libBody">${pending==='bookRecallOpen'?'':journalBody(o)}</div>
   </div>`
 }

 // R11. The route, the comparison and the source reader share the same checked anchors.
 const trailButton=()=>btn('routes',icon('star',17)+' 多书共读','soft')
 const trailItem=(o,s)=>o.books.find(t=>t.version===s.anchor.version)
 const stepFor=(o,key)=>o.plan.stops.find(s=>s.source===key)
 const trailRef=s=>pageRef(s)+' · '+(s.anchor.start+1)+'–'+s.anchor.end+' 字'
 const trailSame=(a,b)=>['chapter','block','start','end','version'].every(k=>a.anchor[k]===b.anchor[k])
 const trailAction=(cmd,label,cls='link',off=false)=>btn(cmd,label,cls,'',off?'disabled':'')
 function ridge(){
   // A folding landscape with an engraved contour on each leaf.
   return svg('0 0 460 200',`<g stroke="#ffe2a5">
    <circle cx="298" cy="65" r="40" fill="#f7dc9d"/>
    ${repeat(5,i=>`<circle cx="298" cy="65" r="${47+i*9}" opacity=".3" stroke-dasharray="2 4"/>`)}
    <g fill="#357364" stroke="none"><path d="M35 185 115 122 167 137 242 72 321 124 385 77 460 130V200H35Z"/></g>
    <g stroke="#99c6a6" stroke-width=".9">${repeat(23,i=>`<path opacity=".64" d="M35 ${185+4*i} 115 ${122+4*i} 167 ${137+4*i} 242 ${72+5*i} 321 ${124+3*i} 385 ${77+5*i} 461 ${130+3*i}"/>`)}</g>
    <path d="M0 200Q80 176 147 151T279 147T460 114V200" fill="#17443b" stroke="none"/>
    <g stroke="#a7d1b7" stroke-width=".8">${repeat(18,i=>`<path opacity=".5" d="M0 ${200+3*i}Q80 ${176+i*5} 147 ${151+i*4}T279 ${147+i*5}T460 ${114+i*7}"/>`)}</g>
    <path d="M47 153Q73 66 143 97T242 72Q273 154 385 77" stroke-dasharray="3 5" stroke-width="1.6"/>
    ${[[143,97],[242,72],[385,77]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="7" fill="#144d43"/><circle cx="${x}" cy="${y}" r="2" fill="#ffe2a5"/>`).join('')}
    <path d="M107 46q10 0 10-13 0 13 10 13-10 0-10 13 0-13-10-13M147 59h7m-3-4v8m69-28h7m-3-4v8" fill="#ffe2a5"/>
    </g>`)
 }
 function trailShelf(o){
   const term=o.term.trim().toLowerCase()
   return o.books.map((t,i)=>{
     if(![t.title,t.author,t.translator,t.edition].join(' ').toLowerCase().includes(term))return ''
     const selected=o.chosen.some(c=>c.item===t)
     const blocked=o.chosen.some(c=>c.item.book===t.book&&!selected)
     return btn('rPick-'+i,`<span aria-hidden="true" class="rMini">${jacket(t)}</span><span><b>${escape(t.title)}</b>
      <small>${material(t)}</small><small>${selected?'已选中':blocked?'已选此书其他版本':t.format==='excerpt'?'手录短摘 · 待核原书':t.format==='pdf'?t.paragraphCount+' 页':t.sectionCount+' 节'}</small></span>
      <i>${selected?icon('check',14):'＋'}</i>`,'rVolume libItem','',pressed(selected)+(blocked?' disabled':''))
   }).join('')||'<small>没有匹配的在读版本。转述需先核对原书。</small>'
 }
 function trailHistory(o){
   if(!o.saved.length)return ''
   return `<section class="rHistory"><div class="libRow"><h2>继续一条路线</h2><small>已保存 · ${o.saved.length}</small></div>
     ${o.saved.map((r,i)=>{
       const books=r.versions.map(v=>o.books.find(t=>t.version===v)),missing=books.some(t=>!t)
       return `<div class="jRow">${trailAction('rOpen-'+i,`<b>${escape(r.question)}</b>
         <small>${missing?'有版本已归档，恢复在读后继续':books.map(t=>escape(t.title)).join('　/　')}　·　${r.demo?'离线示例 · ':''}${dateText(r.updated)}</small>`,'jRowText',missing)}
         ${missing?'':btn('rOpen-'+i,`读完 ${r.done}/${books.length}　·　第 ${r.position} 站 ${icon('forward',15)}`,'link')}
         ${btn('rRemove-'+i,icon('close',16),'pane','移除这条路线')}</div>`
     }).join('')}</section>`
 }
 function trailHome(o){
   const n=o.chosen.length
   const enough=new Set(o.books.map(t=>t.book)).size>=2
   return `<div class="rAsk"><div class="rVista"><div class="where">${icon('star',16)} AI 多书共读</div>
       <h1>一个问题，几本书怎么说？</h1><p>选两到三本书，生成阅读路线，或邀请三个 AI 视角围绕原文展开圆桌。</p>${ridge()}</div>
       <div class="rQuestion">${icon('search',21)}<input type="text" data-field="rQuestion" maxlength="160" aria-label="多书共读问题" placeholder="例如，观测时间会怎样影响对潮水的判断？" value="${escape(o.question)}">
       ${trailAction('rFind','在书中找依据 '+icon('forward',16),'go',!enough)}</div></div>
     <div class="rChooser"><div class="libRow"><h2>选择书籍　<em>${n} / 3</em></h2>
     <label>${icon('search',15)}<input type="search" data-field="rTerm" aria-label="筛选在读书籍" value="${escape(o.term)}" placeholder="书名、作者或版本"></label></div>
     ${enough?'':`<div class="rLess">还需要 ${2-new Set(o.books.map(t=>t.book)).size} 本有原文的书。可在书库试读合成的 EPUB 和 PDF。 ${btn('rExit','前往书库 '+icon('forward',15),'link')}</div>`}
     <div class="rVolumes">${trailShelf(o)}</div>
     ${n>=2?`<div class="dInvite tInvite"><div><b>跨书研读</b><small>带着同一个问题，核对原句，追问分歧。</small></div>
      ${n===2?btn('rDuoFind',icon('book',16)+' 并排精读','soft'):''}${btn('rTableFind',icon('star',16)+' 跨书圆桌','go')}</div>`:''}</div>
     <small class="rPrivacy">${icon('shield',15)} 先在本机查找，确认选文后才发送。选择两本可直接并排精读。</small>
     ${tableHistory(o)}${duoHistory(o)}${trailHistory(o)}`
 }
 function trailHint(p){
   return [p.highlight?'我的划线':'',p.matches?.length?'匹配「'+p.matches.map(escape).join('、')+'」':'',p.manual?'手动选入':''].filter(Boolean).join(' · ')||'原文'
 }
 function trailText(p){
   if(!p.matches?.length)return escape(p.text)
   const word=p.matches[0],i=p.text.indexOf(word)
   return escape(p.text.slice(0,i))+'<mark>'+escape(word)+'</mark>'+escape(p.text.slice(i+word.length))
 }
 function trailMaterial(o){
   const count=o.chosen.reduce((n,c)=>n+c.rows.length,0),used=o.chosen.filter(c=>c.rows.length)
   return `<div class="rLead"><div class="where">${icon('book',16)} 本机选材　/　每本最多两段</div><h1>${escape(o.question)}</h1></div>
    <div class="rSources">${o.chosen.map((c,i)=>`<section class="rSheet">
      <div class="rEdition libItem">${jacket(c.item)}<div><h2>${escape(c.item.title)}</h2><small>${material(c.item)}</small>
        <div>${c.matched?'命中 '+c.matched+' 处':'未命中，按需手选'}　·　已选 ${c.rows.length}</div></div>
        ${btn('rDrop-'+i,icon('close',16),'pane','撤下这本书')}</div>
      ${c.rows.map((p,j)=>`<div class="rSnippet">
       <div class="libRow"><b>${trailHint(p)}</b>${btn('rUnpick-'+i+'-'+j,'移除','link')}</div>
       <p>${trailText(p)}</p><small>${trailRef(p)}</small>
       </div>`).join('')||'<p class="rLess">本书暂无选文，不会发送给 AI。</p>'}
      ${btn('rBrowse-'+i,icon('list',15)+' 查看与替换选文','link')}
      </section>`).join('')}</div>
    <div class="rFoot"><div><b>${used.length} 本 · ${count} 处原文</b><small>仅发送已选文字和问题。缺少依据的书会跳过。</small></div>
    ${btn('rTable',icon('star',16)+' 跨书圆桌','soft')}
    ${o.chosen.length===2?btn('rDuo',icon('book',16)+' 双书精读','soft'):''}
    ${trailAction('rPreview',icon('star',16)+' 预览 AI 阅读路线请求','go',!count)}</div>`
 }
 function trailBrowse(o){
   const c=o.chosen[o.index],d=c.page
   return `<div class="rBrowse"><div class="rFoot"><div><h2>${escape(c.item.title)}</h2>
     <small>已选 ${c.rows.length} / 2 段　·　先列出匹配原文和已有划线</small></div>${btn('rClose','选好了 '+icon('check',16),'go')}</div>
     ${d.rows.map((p,j)=>{
       const selected=c.rows.some(s=>trailSame(s,p))
       return btn('rToggle-'+j,`<div><small>${escape(p.heading)}　·　${trailRef(p)}</small>
         <p>${trailText(p)}</p><b>${trailHint(p)}</b></div><i>${selected?icon('check',15):'＋'}</i>`,'rOption','',pressed(selected))
     }).join('')||'<p class="rLess">没有可选文字。请换用有文字层的材料。</p>'}
     <div class="rFoot">${trailAction('rEarlier','上一页','link',!d.offset)}
       <small>共 ${d.total} 处　·　第 ${Math.floor(d.offset/8)+1} 页</small>
       ${trailAction('rLater','下一页','link',d.offset+d.rows.length>=d.total)}</div></div>`
 }
 function trailPreview(o){
   const p=o.preview,rt=p.runtime
   let seq=0
   return `<div class="jNarrow rBrowse jPaper"><div class="where">${icon('shield',17)} 发送前核对　/　${offline(rt)?'离线示例':escape(rt.model||'未配置')}</div>
     <h2>${escape(o.question)}</h2><p>${escape([rt.provider,rt.host].filter(Boolean).join(' · '))}</p>
     <p>AI 将为有依据的书安排阅读顺序，并比较每两站的观点。书名、手记和阅读记录留在本机。服务可能保留发送的文字。</p>
     ${o.chosen.filter(c=>c.rows.length).map(c=>`<section class="rConfirm"><div class="where">${escape(c.item.title)}　·　${escape(c.item.edition)}</div>
       ${c.rows.map(row=>`<small>s${++seq}　/　${trailRef(row)}</small><p>${escape(row.text)}</p>`).join('')}</section>`).join('')}
     <details><summary>查看实际请求正文与系统指令</summary><pre>${escape(p.prompt)}</pre><pre>${escape(p.instructions||'')}</pre></details>
     <div class="jActions">${p.ticket?btn('rGenerate',icon('star',17)+(offline(rt)?' 演示生成路线':' 确认发送并生成路线'),'go'):
       `<p>${escape(rt.error||'返回选材后可重新预览。')}</p>`}${btn('rBack','调整选材','link')}</div></div>`
 }
 function trailQuote(o,s){
   const t=trailItem(o,s)
   return `<div class="rProof">
     <small>${escape(t.edition)}　·　${t.format==='excerpt'?'手录短摘 · '+escape(t.page||'待核原书'):formats[t.format]}　·　${trailRef({...s,anchor:s.citation})}</small>
     ${btn('rRead-'+s.source,`<span>「${escape(s.quote)}」</span>${icon('arrow',17)}`,'rLine','定位原文 · '+escape(t.title))}
     <details><summary>展开选文</summary><p>${highlight({...s}, {...s.citation,start:s.citation.start-s.anchor.start,end:s.citation.end-s.anchor.start})}</p></details></div>`
 }
 function trailNote(key,label,value,hint){
   return `<label class="jField">${label}<textarea data-field="${key}" maxlength="1200" rows="3" placeholder="${hint}">${escape(value)}</textarea></label>`
 }
 function trailStop(o){
   const p=o.plan,k=p.cursor,s=stepFor(o,k),t=trailItem(o,s),at=p.order.indexOf(k),done=p.done.includes(k)
   return `<div class="rSpread"><div class="rSheet">
     <div class="rEdition libItem">${jacket(t)}<div><div class="where">第 0${at+1} 站　/　${escape(t.title)}</div>
     <h2>${escape(s.title)}</h2><small>${escape(s.heading)}</small></div>
     <div class="rShift">${trailAction('rUp',icon('up',15)+' 提前','pane',at===0)+trailAction('rDown','推后 '+icon('down',15),'pane',at===p.order.length-1)}</div></div>
     ${trailQuote(o,s)}
     <div class="rCopy"><b>${icon('star',15)} 为什么读这一站</b><p>${escape(s.why)}</p>
     <b>选段观点</b><p>${escape(s.view)}</p><b>成立条件与局限</b><p>${escape(s.condition)}</p></div>
     <div class="jActions">${btn('rRead-'+k,'去原书查证 '+icon('arrow',16),'link')+btn('rCut','撤下本书','pane')}</div>
     </div>
     <div class="rAnswer rSheet"><div class="where">${icon('idea',17)} AI 伴读追问</div>
     <h2>${escape(s.ask)}</h2>
     ${trailNote('rNote','我的回答',p.notes[k],'写下自己的理解，或标出还不能确定的地方…')}
     <div class="jActions">${btn('rDone',done?icon('check',15)+' 已读完':'标记读完','soft','',pressed(done))}
     ${at+1<p.order.length?btn('rStation-'+p.order[at+1],'下一站 '+icon('forward',16),'go'):p.pairs.length?btn('rCompare','对照观点 '+icon('forward',16),'go'):''}</div>
     <small>点「${p.id?'保存进度':'保存路线'}」保留顺序、回答和停留位置。回答仅存本机。</small></div></div>`
 }
 function trailCompare(o){
   const p=o.plan,link=p.pairs[o.pair],short=k=>'第 '+(p.order.indexOf(k)+1)+' 站'
   if(!link)return `<div class="rSheet"><h2>目前只有一处依据</h2><p>还需要另一本书的原文，才能判断两种观点的关系。</p>
     ${btn('rRemix','重新选材','soft')}</div>`
   return `${p.pairs.length>1?`<div class="rPairSwitch">${p.pairs.map((pair,i)=>btn('rPair-'+i,short(pair.left)+' × '+short(pair.right),'','',pressed(i===o.pair))).join('')}</div>`:''}
    <div class="rRelation"><div>${icon('star',18)} <strong>${escape(link.relation)}</strong></div>
       <p>${escape(link.reason)}</p>${btn('rDuo',icon('book',16)+' 并排精读','soft')}</div>
    <div class="rTwins">${[link.left,link.right].map(k=>{
      const s=stepFor(o,k),t=trailItem(o,s)
      return `<section class="rSheet">
        <div class="rEdition libItem">${jacket(t)}<div><div class="where">${short(k)}　·　${escape(s.title)}</div>
        <h2>${escape(t.title)}</h2></div>${btn('rStation-'+k,'读本站','link')}</div>
        <div class="rCopy"><b>选段观点</b><p>${escape(s.view)}</p></div>
        <div class="rCopy"><b>成立条件与局限</b><p>${escape(s.condition)}</p></div>
        ${trailQuote(o,s)}
        ${p.notes[k]?`<div class="rCopy"><b>我的回答</b><p>${escape(p.notes[k])}</p></div>`:''}
      </section>`
    }).join('')}</div>
    <div class="rSheet rSynthesis"><div class="rCopy"><b>${icon('star',15)} 怎样进一步验证</b><h2>${escape(link.ask)}</h2></div>
     ${trailNote('rSummary','整条路线的判断',p.summary,'试着区分共同点、分歧与仍缺少的证据…')}</div>`
 }
 function trailPlan(o){
   const p=o.plan,c=o.mode==='compare',count=p.order.length
   const skipped=o.chosen.filter(g=>!p.stops.some(s=>s.anchor.version===g.item.version))
   return `<div class="rVista rBanner"><div class="where">${icon('star',16)} ${p.demo?'AI 离线示例':'AI 阅读路线'}　/　已读 ${p.done.length} · 共 ${count} 站</div>
     <h1>${escape(p.question)}</h1>${ridge()}</div>
     <div class="rTracks">${p.order.map((key,i)=>{
       const s=stepFor(o,key),t=trailItem(o,s)
       return btn('rStation-'+key,`<i>${p.done.includes(key)?icon('check',18):'0'+(i+1)}</i><span><b>${escape(s.title)}</b><small>${escape(t.title)}</small></span>`,'rWaypoint','',pressed(!c&&p.cursor===key))
     }).join('')}</div>
     <div class="rTabs libRow"><div class="switch">${btn('rSteps',icon('list',16)+' 逐站阅读','','',pressed(!c))+btn('rCompare',icon('book',16)+' 跨书观点对照','','',pressed(c))}</div>
       ${btn('rRemix','调整选材 '+icon('forward',14),'link')}</div>
     ${c?trailCompare(o):trailStop(o)}
     ${skipped.length?`<p class="rLess">${skipped.map(g=>'《'+escape(g.item.title)+'》').join('、')} 未纳入路线，本轮选文不足以支持一站。</p>`:''}`
 }
 function trailView(o,pending,failure){
   const home=o.mode==='home',plan=['steps','compare'].includes(o.mode),waiting=pending==='bookRouteGenerate'
   const title=home?'多书共读':plan?'AI 阅读路线':o.mode==='preview'?'核对请求':'多书选材'
   return `<div class="desk lib studyDesk rDesk">
     <header class="libBar">${btn('rBack',icon('back',16)+(home?(o.fromBook?' 返回阅读':' 书库'):plan?' 多书共读':' 返回'),'link')}
       <strong>${title}</strong>
       ${plan?btn('rSave',icon('note',16)+(o.plan.id?' 保存进度':' 保存路线')+(o.dirty?' ·':''),'soft'):`<small>${icon('shield',14)} 本机书库</small>`}</header>
     ${failure?`<div role="alert" class="alert">${escape(failure)} ${btn('dismissError','知道了','link')}</div>`:''}
     ${pending?`<div role="status" class="libProgress">${waiting?'等待模型规划路线与对照… '+btn('cancel','停止等待','link'):pending==='bookRouteClues'?'正在本机核对原文…':'正在处理…'}</div>`:''}
     ${o.notice?`<div class="jNotice" role="status">${escape(o.notice)}</div>`:''}
     <div class="libBody"><div class="jWrap rWrap">
       ${home?trailHome(o):o.mode==='preview'?trailPreview(o):o.mode==='browse'?trailBrowse(o):o.mode==='material'?trailMaterial(o):trailPlan(o)}
     </div></div></div>`
 }

 // R12. Each paper has its own edition, chapter, viewport and exact evidence intervals.
 const duoCode=i=>'AB'[i]
 const duoRef=(i,j)=>duoCode(i)+(j+1)
 const duoStances=['综合两方','倾向左书','倾向右书','另有判断','未解问题']
 function duoHistory(o){
   if(!o.pairs?.length)return ''
   return `<section class="rHistory"><div class="libRow"><h2>继续双书精读</h2><small>个人手稿 · ${o.pairs.length}</small></div>
    ${o.pairs.map((r,i)=>{
      const books=r.versions.map(v=>o.books.find(t=>t.version===v)),missing=books.some(t=>!t)
      return `<div class="jRow">${trailAction('rResume-'+i,`<b>${escape(r.question)}</b>
       <small>${missing?'有版本已归档，恢复在读后继续':books.map(t=>escape(t.title)).join('　×　')}　·　${dateText(r.updated)}</small>`,'jRowText',missing)}
       ${missing?'':btn('rResume-'+i,escape(r.stance)+' · 第 '+r.rev+' 版 '+icon('forward',15),'link')}
       ${btn('rForget-'+i,icon('close',16),'pane','移除双书手稿')}</div>`
    }).join('')}</section>`
 }
 function duoLine(w,i,row,role,notes){
   const id=row.ordinal,hits=w.rows.map((p,j)=>({...p,code:duoRef(i,j)})).filter(p=>p.anchor.chapter===w.book.chapter&&p.ordinal===id)
   const clips=hits.map(p=>p.anchor)
   const active=w.selection?.find(a=>a.block===row.anchor.block)||(w.focus?.block===row.anchor.block?w.focus:null)
   const body=inkText({...w,parts:{},highlight:active},row,!!active,clips)
   const full=hits.find(p=>trailSame(p,row))
   const label=full?'撤下整段':'选取整段'
   return `<div class="dLine ${hits.length?'dChosen':''} ${role==='heading'?'dHeading':role==='quote'?'dIndent':''}" data-dline="${id}">
      ${btn('dPick-'+i+'-'+id,hits.map(p=>{
        const proof=w.evidence?.find(e=>e.source===p.code)
        return p.code+(proof?'<small>'+escape(proof.role)+'</small>':'')
      }).join(' ')||two(id-1),'dNumber',duoCode(i)+' · '+label+' '+id,pressed(!!full))}
      <p data-prose="${id}">${body}</p></div>${epubNotes(notes)}`
 }
 function duoBody(w,i){
   const b=w.book
   if(isPdf(w)){
     const sheet=b.sheets[w.page-1],row=rowAt(w,w.page)
     const layer=w.rows.map(p=>pdfBox(sheet,p.anchor.page===w.page?p.anchor:null,'chosenPdf')).join('')+pdfBox(sheet,w.focus,'foundPdf')
     const image=w.image||!row.text
     if(image){
       const src=w.src||sheet.thumb
       check(validPlate(src))
       return `<div class="dScan"><img src="${src}" alt="第 ${w.page} 页">${layer}</div>
        <small>${!row.text?'本页没有文字层，图片仅供本机查看。':'切换到文字层可划选证据。'}</small>`
     }
     return duoLine(w,i,row)
   }
   if(!b.layout)return b.paragraphs.map(p=>duoLine(w,i,p)).join('')
   return b.layout.map(block=>{
     if(block.role!=='image')return duoLine(w,i,rowAt(w,block.ordinal),block.role,block.notes)
     check(validPlate(block.src))
     return `<img src="${block.src}" alt="${escape(block.alt)}" width="${Number(block.width)}" height="${Number(block.height)}">`
   }).join('')
 }
 function duoPaper(d,w,i){
   const b=w.book,pdf=isPdf(w),code=duoCode(i),t=b.item
   const index=pdf?w.page-1:b.contents.findIndex(c=>c.chapter===b.chapter)
   const list=pdf?b.paragraphs.map(p=>pageName(p.ordinal)):b.contents.map(c=>c.heading)
   const back=w.back&&btn('dReturn-'+i,icon('back',14)+' 原位置','link')
   const claim=d.review?.data.sides[code].claim
   return `<section class="dPaper d${code}" data-dside="${i}" aria-label="${code} · ${escape(t.title)}">
    <div class="dTitle libItem">${jacket(t)}<div><small>${code}　/　${material(t)}</small><h2 title="${escape(t.title)}">${escape(t.title)}</h2></div>
      <span>${w.rows.length} / 3</span></div>
    <div class="dNav">
     ${btn('dPrev-'+i,icon('back',14),'',code+' 上一'+(pdf?'页':'节'),index?'':'disabled')}
     <select data-dselect="paper${i}" aria-label="${code} ${pdf?'页码':'章节'}">${list.map((name,j)=>`<option value="${j}" ${j===index?'selected':''}>${pdf?'':two(j)+'　'}${escape(name)}</option>`).join('')}</select>
     ${btn('dNext-'+i,icon('forward',14),'',code+' 下一'+(pdf?'页':'节'),index+1<list.length?'':'disabled')}
     ${pdf&&rowAt(w,w.page).text?btn('dImage-'+i,w.image?'文字层':'看原页','link'):''}${back||''}
    </div>
    ${claim?`<div class="dClaim"><b>${icon('star',13)} 选段主张</b> ${escape(claim)}</div>`:''}
    <div class="dScroll" tabindex="0" aria-label="${code} 书原文">${duoBody({...w,evidence:d.review?.data.evidence,selection:d.clip?.i===i?d.clip.anchors:null},i)}</div>
   </section>`
 }
 function duoRows(d,pre){
   return d.papers.map((w,i)=>`<div class="dGroup d${duoCode(i)}">
     <b>${duoCode(i)}　${escape(w.book.item.title)}</b>
     ${w.rows.map((p,j)=>{
       const code=duoRef(i,j)
       if(pre&&!pre.sources.includes(code))return `<small>${code} 重复选文，已跳过</small>`
       return `<div class="dPiece">${pre?`<small>${code} · ${trailRef(p)}</small><p>${escape(p.text)}</p>`:
         btn('dCite-'+i+'-'+j,`<small>${code} · ${trailRef(p)} ${icon('arrow',13)}</small><span>${escape(p.text)}</span>`,'dCite')+
         btn('dDrop-'+i+'-'+j,icon('close',14),'','撤下 '+code)}</div>`
     }).join('')||'<small>请点原文段号或划选文字</small>'}</div>`).join('')
 }
 function duoPreview(d){
   const p=d.preview,rt=p.runtime
   return `<div class="dBlock"><div class="where">${icon('shield',15)} 发送前核对</div>
    <h2>${offline(rt)?'离线示例':escape(rt.model||'未配置')}</h2>
    <p>${escape([rt.provider,rt.host].filter(Boolean).join(' · '))}</p>
    <p>将发送本页问题、下列选段${p.hypothesis?'和这一版判断':''}。服务可能保留发送的文字。</p>
    ${p.hypothesis?`<div class="dCall"><b>待检验的判断</b><p>${escape(p.hypothesis)}</p></div>`:''}
    ${duoRows(d,p)}
    <details><summary>实际请求和系统指令</summary><pre>${escape(p.prompt)}</pre><pre>${escape(p.instructions||'')}</pre></details>
    ${p.ticket?btn('dGenerate',icon('star',16)+(offline(rt)?' 演示辨析':' 确认发送并辨析'),'go'):'<p>'+escape(rt.error||'请返回重新预览。')+'</p>'}
    ${btn('dCancel','返回修改','link')}</div>`
 }
 function duoHead(name,caption){
   return `<div class="dHead"><small>${icon('star',15)}　${caption}</small><h2>${escape(name)}</h2>
     ${svg('0 0 148 104',`<circle cx="100" cy="34" r="14" fill="#ffe1a5" stroke="none"/>
       <g stroke="#fbd999" opacity=".5">${repeat(4,i=>`<circle cx="100" cy="34" r="${19+i*6}" stroke-dasharray="1 4"/>`)}</g>
       <g stroke="#92d1b7">${repeat(13,i=>`<path d="M0 ${94+i*3}Q32 ${40+i*2} 79 ${68+i*3}T160 ${30+i*5}"/>`)}</g>
       <g stroke="#ffe1a5">${repeat(13,i=>`<path d="M22 ${107+i*2}Q98 ${26+i*4} 154 ${68+i*4}"/>`)}</g>`)}
   </div>`
 }
 function duoAI(d){
   const r=d.review,both=d.papers.every(w=>w.rows.length)
   if(!r)return `${duoHead('两书有分歧吗？','AI 对照精读')}
    <div class="dBlock"><p>把两段原文放在同一命题下，看对象、条件和时间是否一致，找出支持与反驳的原句。</p>
    ${trailAction('dPreview',icon('star',16)+' 预览 AI 辨析','go dInRail',!both)}
    <small>${both?'仅发送问题与选文，重复选文只计一次。':'还缺一方证据，可以先记下未解问题。'}</small>
    ${duoRows(d)}
    ${btn('dTab-write',both?'先写下自己的判断':'记录未解问题','link')}</div>`
   const a=r.data
   return `${duoHead(a.relation,r.demo?'AI 辨析 · 离线示例':'AI 辨析 · 仅据选文')}
    <div class="dBlock"><small>共同命题</small><h3>${escape(a.thesis)}</h3><p>${escape(a.reason)}</p>
     ${r.hypothesis?`<div class="dCall"><b>本轮检验的判断</b><p>${escape(r.hypothesis)}</p></div>`:''}
     <div class="dAxes">${[['subject','对象'],['condition','条件'],['time','时间']].map(([key,name])=>
       `<div class="${a.axes[key]==='不同'?'diff':''}"><b>${name} · ${a.axes[key]}</b>
          ${['A','B'].map(k=>`<span><i class="d${k}">${k}</i> ${escape(a.sides[k][key])}</span>`).join('')}</div>`).join('')}</div>
     <h3>证据与命题 <small>点引文核对</small></h3>
     ${a.evidence.map(e=>{
       const i=e.source[0]==='A'?0:1,j=Number(e.source[1])-1
       return `<div class="dProof d${duoCode(i)}">
        ${btn('dQuote-'+i+'-'+j,`<small>${e.source}　${escape(e.role)} · ${pageRef(d.papers[i].rows[j])} ${icon('arrow',13)}</small>
         <span>「${escape(e.quote)}」</span>`,'dCite')}
        <p>${escape(e.why)}</p></div>`
     }).join('')}
     <div class="dCall"><b>换一种解释</b><p>${escape(a.challenge)}</p><p>${escape(a.next)}</p></div>
     ${btn('dTab-write',icon('note',16)+' 写下我的判断','go')}
     <small>已核对引句位置。观点与证据的关系请回书判断。</small>
     <details><summary>调整选文 · ${a.evidence.length} 处独立依据</summary>${duoRows(d)}</details>
     <div class="dButtons">${btn('dPreview','重新预览辨析','soft')}${btn('dDetach','移除本轮辨析','link')}</div></div>`
 }
 function duoWrite(d){
   const a=d.review?.data,last=d.history.at(-1)
   return `<div class="dBlock"><div class="where">${icon('note',16)} 个人手稿　/　第 ${d.rev+1} 版</div>
     ${d.rev?`<div class="xDirect">${dispatchButton('xDuo','发起协作')}</div>`:''}
     ${last?`<details><summary>与上一版对照 · ${escape(last.stance)}</summary><p>${escape(last.view||last.pending)}</p></details>`:''}
     ${a?`<div class="dCall"><b>AI 提出的反例或替代解释</b><p>${escape(a.challenge)}</p><p>${escape(a.next)}</p></div>`:''}
     <div class="dButtons">${duoStances.map((s,j)=>btn('dStance-'+j,s,'','',pressed(s===d.stance))).join('')}</div>
     ${trailNote('d-view','我的判断',d.view,'在什么前提下，我更认同哪一种解释？')}
     ${btn('dCheck',icon('star',15)+' 预览用 AI 检验这段判断','link')}
     ${trailNote('d-reason',d.rev?'为什么修订':'依据与理由',d.reason,'哪句原文改变了我的想法？')}
     ${trailNote('d-pending','还需查证',d.pending,'缺少什么证据？下次读什么？')}
     <small>${icon('shield',14)} 只保存在本机。仅在选择检验判断并确认后，才把判断和选文发给 AI。</small>
     ${btn('dSave',d.stance==='未解问题'?'保存未解问题':d.rev?'保存为新版本':'保存我的观点','go')}</div>`
 }
 function duoLog(d){
   return `<div class="dBlock"><div class="where">${icon('list',16)} 修订记录 · ${d.rev} 版</div>
     ${d.history.slice().reverse().map((v,j)=>{
       const n=d.rev-j,prior=d.history[n-2]
       return `<section class="dVersion"><small>第 ${n} 版　·　${dateText(v.at)}　·　${v.unique} 处依据</small>
       <h3>${prior&&prior.stance!==v.stance?escape(prior.stance)+' → ':''}${escape(v.stance)}</h3>
       ${v.view?`<p>${escape(v.view)}</p>`:''}
       ${v.reason?`<p><b>${prior?'修订':'理由'}</b>　${escape(v.reason)}</p>`:''}
       ${v.pending?`<p><b>待查</b>　${escape(v.pending)}</p>`:''}
       ${v.review?`<small>AI ${v.review.demo?'离线示例':'辨析'}　·　${escape(v.review.data.relation)}</small>`:''}
       ${btn('dVersion-'+n,'取回此版继续修订 '+icon('forward',14),'link')}</section>`
     }).join('')||'<p>保存第一版后，就能对照每一次判断、证据和修订理由。</p>'}
     <small>取回会同时恢复双栏与选文。保存时追加一版，旧版原样保留。</small></div>`
 }
 function duoView(d,pending,failure){
   const waiting=pending==='bookPairGenerate',tab=d.preview?'preview':d.tab
   const both=d.papers.every(w=>w.rows.length)
   const menu=[['ai','AI 辨析','star'],['write','我的观点','note'],['log','修订'+(d.rev?' · '+d.rev:''),'list']]
   return `<div class="desk lib studyDesk dDesk ${d.rail?'dShown':''} dSide${d.side}">
    <header class="dBar">${btn('dBack',icon('back',16)+' 双书精读','link')}
     <h1 title="${escape(d.question)}">${escape(d.question)}</h1>
     ${btn('dTable',icon('star',15)+' 跨书圆桌','link')}
     ${btn('dTab-write',icon('note',15)+(d.dirty?' 未保存':' 我的观点'),'soft')}</header>
    ${failure?`<div role="alert" class="alert">${escape(failure)} ${btn('dismissError','知道了','link')}</div>`:''}
    ${pending?`<div role="status" class="libProgress">${waiting?'正在逐条核对两书引文… '+btn('cancel','停止等待','link'):'正在处理…'}</div>`:''}
    ${d.notice?`<div class="jNotice" role="status">${escape(d.notice)}</div>`:''}
    <nav class="dCompact">${btn('dRead','双书原文','','',pressed(!d.rail))}
     ${d.papers.map((w,i)=>btn('dSide-'+i,duoCode(i)+' 书','dSwitch','',pressed(!d.rail&&d.side===i))).join('')}
     ${menu.map(([k,t])=>btn('dTab-'+k,t,'','',pressed(d.rail&&d.tab===k))).join('')}</nav>
    <div class="dGrid">
     <div class="dSpread">${d.papers.map((w,i)=>duoPaper(d,w,i)).join('')}</div>
     <aside class="dRail"><nav>${menu.map(([k,t,ic])=>btn('dTab-'+k,icon(ic,15)+t,'','',pressed(d.tab===k))).join('')}</nav>
      <div class="dContent" tabindex="0">${tab==='preview'?duoPreview(d):tab==='ai'?duoAI(d):tab==='write'?duoWrite(d):duoLog(d)}</div>
     </aside>
    </div>
    <div class="dFoot">${d.clip?`<small>${duoCode(d.clip.i)} 书　·　选中 ${d.clip.anchors.reduce((sum,a)=>sum+a.end-a.start,0)} 字</small>
      <div class="dTools">${btn('dInclude',icon('quote',15)+' 作为证据','go')}${btn('dInk',icon('note',15)+' 划线','soft','',d.clip.saved?'disabled':'')}${btn('dClear',icon('close',16),'pane','取消选区')}</div>`:
      `<small>${icon('quote',15)} 点段号选整段，划选文字可精确取证　·　每书最多三处</small>
       ${d.preview?btn('dCancel','返回修改','link'):tab==='write'?btn('dSave',d.stance==='未解问题'?'保存未解问题':'保存第 '+(d.rev+1)+' 版','go'):
       d.review?btn('dAlign',icon('book',16)+' 对齐两处引句','soft'):both?btn('dPreview',icon('star',16)+' 预览 AI 辨析','go'):btn('dTab-write','记录未解问题','soft')}`}</div>
    </div>`
 }

 // R13 · one confirmed discussion at a time, with an independent local manuscript.
 const tableFields={facts:'原文能确认',limits:'还不能判断',needs:'还缺什么证据'}
 const tableRoles=t=>t.panel==='经营'?['店主','会计','质疑者']:['实践者','分析者','质疑者']
 const tableEmpty=()=>({facts:'',limits:'',needs:''})
 const tableCode=(i,j)=>'ABC'[i]+(j+1)
 const tableRow=(t,code)=>t.groups['ABC'.indexOf(code[0])].rows[Number(code[1])-1]
 const tableChoices=(t,values)=>values.map((v,i)=>`<option value="${i}" ${t===i?'selected':''}>${escape(v)}</option>`).join('')
 const tableChallenge=v=>v.kind==='质疑'||v.kind==='追问'
 function tableHistory(o){
   if(!o.tables?.length)return ''
   return `<section class="rHistory"><div class="libRow"><h2>继续跨书圆桌</h2><small>本机研读稿 · ${o.tables.length}</small></div>
    ${o.tables.map((r,i)=>{
      const books=r.versions.map(v=>o.books.find(t=>t.version===v)),missing=books.some(t=>!t)
      return `<div class="jRow">${trailAction('rResumeTable-'+i,`<b>${escape(r.question)}</b>
       <small>${missing?'有版本已归档，恢复在读后继续':books.map(t=>escape(t.title)).join('　×　')}　·　${dateText(r.updated)}</small>`,'jRowText',missing)}
       ${missing?'':btn('rResumeTable-'+i,r.rounds+' 轮 · 第 '+r.rev+' 版 '+icon('forward',15),'link')}
       ${btn('rForgetTable-'+i,icon('close',16),'pane','移除圆桌与历次手稿')}</div>`
    }).join('')}</section>`
 }
 function tableEmblem(){
   return svg('0 0 186 90',`<g stroke="#91c7a5" opacity=".56">
     <ellipse cx="90" cy="42" rx="86" ry="26" transform="rotate(-12 90 42)"/>
     <path d="M26 28Q75 -11 138 20" stroke-dasharray="1 5"/></g>
     <circle cx="140" cy="17" r="4" fill="#ffdc88" stroke="none"/><circle cx="26" cy="45" r="2.5" fill="#fce6ad"/>
     <circle cx="89" cy="20" r="11" stroke="#e8dba2" stroke-dasharray="1 4"/>
     <path d="M89 11Q89 20 98 20Q89 20 89 29Q89 20 80 20Q89 20 89 11" fill="#fbe4a6" stroke="none"/>
     <g stroke-width=".9">${repeat(13,i=>`<path d="M89 76Q${74-i} ${44+i*1.1} ${38-i*1.8} ${31+i*3.4}Q53 ${42+i*1.5} 89 76Q125 ${42+i*1.5} ${140+i*1.8} ${31+i*3.4}Q${104+i} ${44+i*1.1} 89 76" stroke="${i%3?'#9ed3b5':'#f7dfa5'}" opacity="${1-i*.038}"/>`)}</g>`)
 }
 function tableFace(n){
   const [ink,bg,light]=[['#1b4a3c','#8dbb91','#f9ebc2'],['#654025','#e6b262','#ffedc1'],['#163d4e','#7ab4bf','#e4efdf']][n-1]
   const hair=[
     'M13 28Q10 11 24 11Q37 4 41 22Q30 24 22 20L19 30L15 29Z',
     'M13 28Q7 19 16 13Q23 6 30 10L39 9L42 15L37 20L30 16L20 22L18 30Z',
     'M18 14Q28 5 35 13Q43 17 39 27L33 18Q28 25 21 26L17 34L23 43L7 47Q2 33 12 29Q7 18 18 14Z'
   ][n-1]
   return `<span class="tFace">${svg('0 0 56 56',`<g stroke="none"><circle cx="28" cy="28" r="28" fill="${bg}"/>
     <circle cx="30" cy="25" r="22" fill="none" stroke="${light}" opacity=".55"/>
     <path fill="${ink}" d="M1 56Q7 44 22 40L33 39Q50 44 56 56Z"/>
     <path d="M22 36L21 42L32 54L34 39L33 36Z M16 24Q15 15 28 14Q40 14 38 25L42 30L38 31Q39 40 31 40Q22 40 18 32Q12 32 14 26Z" fill="${light}"/>
     <path d="${hair}" fill="${ink}"/><path d="M21 35Q26 42 34 40L32 45Z" fill="${ink}" opacity=".57"/>
     <path d="M20 41L30 53L19 47L15 42ZM34 40L32 52L39 45Z" fill="${light}"/>
     <g stroke="${ink}" stroke-width="1.3"><path d="M27 24L32 23M30 27h1M33 35l4-1"/>
       ${n===2?'<path d="M17 25L26 26M34 26h5"/><circle cx="30" cy="27" r="4.3"/>':''}
       ${n===1?'<path d="M28 33Q33 30 38 33M31 37l5 1"/>':''}</g>
     <g stroke="${light}" opacity=".44">${repeat(6,i=>`<path d="M${13+i*2} ${21-i}l6-6M${8+i*2} 54l4-5"/>`)}</g></g>`)}</span>`
 }
 function tableHeader(t,pending){
   const count=t.rounds.length,waiting=pending==='bookTableGenerate'
   return `<header class="tHead">
    ${btn('tBack',icon('back',16)+' 跨书圆桌','link')}
    <div class="tArt">${tableEmblem()}</div>
    <div class="tQuestion"><small>AI 模拟圆桌　/　${t.paused?'已暂停':waiting?'正在讨论':count?'第 '+(t.index+1)+' 轮 · 共 '+count+' 轮':'开场准备'}</small>
     <h1 title="${escape(t.question)}">${escape(t.question)}</h1></div>
    <div class="tGuests">${tableRoles(t).map((name,i)=>btn('tWho-'+(i+1),tableFace(i+1),'','点名'+name,pressed(t.target===i+1)+(t.paused||t.preview||t.roundKey?' disabled':''))).join('')}</div>
    ${waiting?btn('cancel','暂停等待','tPause'):btn('tPause',t.paused?'继续研读':'Ⅱ　暂停','tPause')}
    ${btn('tSave',icon('note',15)+(t.roundKey?' 保存本轮':' 保存研读稿')+(t.dirty?' ·':''),'tSave')}
   </header>`
 }
 function tableProof(t){
   const {book,anchor,code,ordinal}=t.proof,row=book.paragraphs[ordinal-1]
   return `<div class="tTop"><b>回看原文　${code}</b>${btn('tCloseProof','返回讨论','link')}</div>
    <div class="tScroll tSource"><h2>${escape(book.item.title)}</h2><small>${escape(book.heading)}　·　${trailRef({anchor,ordinal})}</small>
    ${book.sheets?`<div class="dScan"><img src="${validPlate(book.sheets[ordinal-1].thumb)?book.sheets[ordinal-1].thumb:''}" alt="原页缩略图">${pdfBox(book.sheets[ordinal-1],anchor,'foundPdf')}</div>`:''}
    ${book.paragraphs.filter(p=>!book.sheets||p===row).map(p=>`<p>${p===row?highlight(p,anchor):escape(p.text)}</p>`).join('')}</div>`
 }
 function tablePicker(t){
   const {i,page}=t.picker,g=t.groups[i]
   return `<div class="tTop"><b>补充依据</b>${btn('tClosePicker','选好了 '+icon('check',15),'link')}</div>
    <div class="tScroll"><h3>${escape(g.item.title)}</h3><small>已选 ${g.rows.length} / 3 处 · 点选或撤下</small>
     ${page.rows.map((p,j)=>btn('tToggle-'+j,`<small>${pageRef(p)} · ${trailHint(p)}</small><p>${trailText(p)}</p>`,'tOption','',pressed(g.rows.some(r=>trailSame(r,p))))).join('')||'<p>本书暂无可选文字。</p>'}
     <div class="tRow">${trailAction('tEarlier','上一页','link',!page.offset)}${trailAction('tLater','下一页','link',page.offset+page.rows.length>=page.total)}</div></div>`
 }
 function tableSources(t){
   if(t.proof)return tableProof(t)
   if(t.picker)return tablePicker(t)
   const lock=t.roundKey||t.preview||t.paused
   const n=t.groups.reduce((a,g)=>a+g.rows.length,0)
   return `<div class="tTop"><h2>${t.rounds.length&&!t.roundKey?'下轮选文':'本轮依据'}</h2><small>${n} 处选文</small></div>
    <div class="tScroll">
    ${t.groups.map((g,i)=>`<section class="tBook"><div class="libItem">${jacket(g.item)}<div><h3>${escape(g.item.title)}</h3><small>${material(g.item)}</small></div></div>
     ${g.rows.map((p,j)=>{
        const code=tableCode(i,j)
        return `<div class="tExcerpt">
         <div class="tRow">${btn('tSource-'+code,code+' · '+pageRef(p)+' '+icon('arrow',13),'link')}
         ${lock?'':btn('tDrop-'+i+'-'+j,icon('close',14),'','撤下 '+code)}</div>
         <p>${escape(p.text)}</p></div>`
     }).join('')}
     ${lock?'':btn('tAdd-'+i,'＋ 补充原文','link','从'+escape(g.item.title)+'补充原文')}</section>`).join('')}
     <small>${t.roundKey?'保存本轮后可调整材料。':t.rounds.length?'续轮需要新段落或新页。旧发言保留当时的引句。':'可从已选书籍补充段落，原书进度不变。'}</small></div>`
 }
 function tablePreview(t){
   const p=t.preview,rt=p.runtime
   return `<div class="tTop"><h2>${icon('shield',16)} 核对第 ${t.rounds.length+1} 轮</h2>${btn('tCancel','返回修改','link')}</div>
    <div class="tScroll tPreview"><h3>${offline(rt)?'离线示例':escape(rt.model||'未配置')}</h3>
    <small>${escape([rt.provider,rt.host].filter(Boolean).join(' · '))}</small>
    <p>本轮由同一个模型模拟${tableRoles(t).join('、')}。仅发送页首问题、本轮选文和下列议题。个人稿留在本机，服务可能保留发送内容。</p>
    ${t.focus?`<p><b>未解分歧</b>　${escape(t.rounds.at(-1).data.open[t.focus-1].question)}</p>`:''}
    <p><b>${tableRoles(t)[t.target-1]||'全桌'}</b>　${escape(t.ask.trim()||'围绕议题讨论')}</p>
    ${p.sources.map(code=>`<div class="tExcerpt"><small>${code} · ${trailRef(tableRow(t,code))}${p.fresh.includes(code)?' · 新依据':''}</small><p>${escape(tableRow(t,code).text)}</p></div>`).join('')}
    <details><summary>查看实际请求与系统指令</summary><pre>${escape(p.prompt)}</pre><pre>${escape(p.instructions||'')}</pre></details>
    ${p.ticket?'':`<p>${escape(rt.error||'请返回重新预览。')}</p>`}</div>
    ${p.ticket?`<div class="tComposer">${btn('tGenerate',icon('star',16)+(offline(rt)?' 演示本轮':' 确认发送本轮'),'go')}</div>`:''}`
 }
 function tableOpening(t){
   const hints=t.panel==='经营'?['从客流、交易和经营现场提出解释','拆分收入、回款与成本，核对账期','寻找反例，追问还缺什么凭据']:['从书中观察出发，提出可检验的主张','比较两书的对象、时间与成立前提','挑战推断，追问可能被忽略的解释']
   return `<div class="tOpening"><div class="where">${icon('star',16)} 三个视角，围绕同一批原文</div>
    <div class="tRow"><h2>谁来参与讨论？</h2>${t.rev?'':`<div class="switch">${['研读','经营'].map((s,i)=>btn('tPanel-'+i,s,'','',pressed(t.panel===s))).join('')}</div>`}</div>
    ${tableRoles(t).map((s,i)=>btn('tWho-'+(i+1),`${tableFace(i+1)}<span><b>${s}</b><small>${hints[i]}</small></span><em>${t.target===i+1?'先发言':'点名'}</em>`,'tSeat','',pressed(t.target===i+1)+(t.paused?' disabled':''))).join('')}
    <small>同一模型模拟三个视角。每轮只发一次请求，结束后由你决定是否继续。</small></div>`
 }
 function tableTurns(t,r){
   const data=r.data,roles=tableRoles(t)
   const visible=data.turns.map((v,i)=>({v,i})).filter(({v})=>(!t.only||tableChallenge(v))&&(!t.axis||v.axis===t.axis))
   return `<div class="tRow tLead"><small>${r.demo?'离线示例 · ':''}${data.turns.length} 条发言 · 引用 ${data.cited} 处依据</small>
    ${btn('tOnly','只看分歧','tFilter','',pressed(t.only))}
    <select data-tselect="axis" aria-label="分歧类型"><option value="">全部类型</option>
     ${[...new Set(data.turns.map(v=>v.axis))].map(k=>`<option ${k===t.axis?'selected':''}>${k}</option>`).join('')}</select></div>
    <div class="tScroll tTranscript">
     ${r.unresolved?`<div class="tPrompt"><small>上轮待查</small> ${escape(r.unresolved)}</div>`:''}
     ${r.topic.ask?`<div class="tPrompt"><small>我问${roles[r.topic.target-1]||'全桌'}</small> ${escape(r.topic.ask)}</div>`:''}
     ${visible.map(({v,i})=>{
       const prior=data.turns[v.reply-1]
       return `<section class="tTurn tRole${v.who}" data-turn="${i+1}">${tableFace(v.who)}
        <div><div class="tLine"><strong>${roles[v.who-1]}</strong>
          ${prior?btn('tReply-'+v.reply,v.kind+' '+roles[prior.who-1]+' ↗','tReply'):`<small>陈述</small>`}
          <em>${v.axis}　·　${two(i)}</em></div>
        ${prior&&(t.only||t.axis)?`<blockquote>${escape(prior.text)}</blockquote>`:''}
        <p>${escape(v.text)}</p>
        ${v.refs.map((ref,j)=>{
          const g=t.groups['ABC'.indexOf(ref.source[0])]
          return btn('tRef-'+i+'-'+j,`<span>${ref.source}　${escape(g.item.title)} · ${pageRef(ref)} ${icon('arrow',13)}</span><q>${escape(ref.quote)}</q>`,'tRef')
        }).join('')}
        ${t.paused||t.roundKey||r!==t.rounds.at(-1)||!r.data.open.length?'':btn('tAsk-'+i,'追问'+roles[v.who-1],'tFollow')}
        </div></section>`
     }).join('')||`<p class="tPrompt">当前筛选下没有发言。${btn('tAll','显示全部','link')}</p>`}
     ${data.open.length?`<div class="tIssues"><b>仍未解决</b>${data.open.map((q,i)=>btn('tIssue-'+i,escape(q.question)+' '+icon('arrow',13),'','',pressed(r===t.rounds.at(-1)&&t.focus===i+1))).join('')}</div>`:
       '<div class="tPrompt">本轮没有留下待查分歧，可整理研读稿。</div>'}
    </div>`
 }
 function tableTalk(t){
   if(t.preview)return tablePreview(t)
   const r=t.rounds[t.index],last=t.rounds.at(-1),old=r!==last
   const controls=t.paused?'<small>讨论已暂停。继续后仍需预览并确认。</small>':old?btn('tRound-'+(t.rounds.length-1),'回到最新一轮','soft'):
     t.roundKey?`<div class="tRow"><small>保存本轮后，可以补证、点名追问。</small>${btn('tDiscard','舍弃本轮','link')}</div>`:
     r&&!r.data.open.length?btn('tTab-draft','整理我的研读稿','soft'):
     `${r?`<select data-tselect="focus" aria-label="选择待查分歧">${tableChoices(t.focus,['选择待查分歧',...r.data.open.map(q=>q.question)])}</select>`:''}
     <div class="tQuery"><select data-tselect="target" aria-label="指定先发言的视角">${tableChoices(t.target,['全桌',...tableRoles(t)])}</select>
      <input type="text" data-field="t-ask" maxlength="160" aria-label="插话或追问" placeholder="${r?'补充新证据，再追问…':'插一句，或点名先发言…'}" value="${escape(t.ask)}">
      ${btn('tPreview',icon('star',15)+(r?' 预览追问':' 预览首轮'),'go')}</div>`
   return `<div class="tTop"><h2>圆桌实录</h2>
     ${r?`<select data-tselect="round" aria-label="查看讨论轮次">${tableChoices(t.index,t.rounds.map((v,i)=>'第 '+(i+1)+' 轮'))}</select>`:'<small>由你主持</small>'}</div>
     ${r?tableTurns(t,r):`<div class="tScroll">${tableOpening(t)}</div>`}
     <div class="tComposer">${controls}</div>`
 }
 function tableDiff(before,after){
   const a=Array.from(before),b=Array.from(after)
   let left=0,right=0
   while(left<a.length&&a[left]===b[left])left++
   while(right<Math.min(a.length,b.length)-left&&a[a.length-right-1]===b[b.length-right-1])right++
   const line=(v,tag)=>escape(v.slice(0,left).join(''))+'<'+tag+'>'+escape(v.slice(left,v.length-right).join(''))+
     '</'+tag+'>'+escape(v.slice(v.length-right).join(''))
   return `${before&&before!==after?`<div><small>当前</small> ${line(a,'del')}</div>`:''}<div><small>建议</small> ${line(b,'ins')}</div>`
 }
 function tableSuggestion(t,k){
   const s=t.rounds.at(-1)?.data.suggestions[k]
   if(!s||t.showHistory)return ''
   const state=t.decisions[k],disabled=t.paused?'disabled':''
   return `<div class="tSuggest"><div class="tRow">
     ${btn('tOrigin-'+s.turn,icon('star',13)+' 第 '+t.rounds.length+' 轮 · 发言 '+s.turn+' ↗','link')}<small>${state?'已'+state:'待取舍'}</small></div>
      <div data-diff="${k}">${tableDiff(t.draft[k],s.text)}</div>
      <div class="tActions">
      ${btn('tAccept-'+k,icon('check',13)+' 采纳','soft','',state==='采纳'?'disabled':disabled)}
      ${btn('tKeep-'+k,'保留原稿','link','',state==='保留'?'disabled':disabled)}
      ${t.undo[k]?btn('tUndo-'+k,'撤销','link','',disabled):''}</div></div>`
 }
 function tableDraft(t){
   return `<div class="tTop"><h2>${icon('note',17)} 我的研读稿</h2>
     ${t.rev?btn('tHistory',t.showHistory?'返回编辑':'修订 · '+t.rev,'link'):'<small>本机私有</small>'}</div>
     <div class="tScroll tManuscript">${t.rev&&!t.preview?`<div class="xDirect">${dispatchButton('xTable','发起协作')}</div>`:''}${t.showHistory?t.history.slice().reverse().map((h,j)=>`<section class="tRevision">
      <small>第 ${t.rev-j} 版　·　${dateText(h.at)}　·　${h.number} 轮</small>
      ${Object.entries(tableFields).map(([k,name])=>`<b>${name}　<small>${h.decisions[k]}</small></b><p>${escape(h.draft[k]||'尚未填写')}</p>`).join('')}
      ${btn('tRestore-'+(t.rev-j-1),'取回这版文字','link','',t.paused?'disabled':'')}</section>`).join(''):
      `<small>${t.rounds.length?'逐项比较最新一轮的建议。采纳只替换对应段落，可撤销。':'可以先写自己的判断。圆桌发言不会直接修改手稿。'}</small>
      ${Object.entries(tableFields).map(([k,name],i)=>`<section class="tField tField${i}">
       <label><b>${name}</b><textarea data-field="t-${k}" rows="3" maxlength="1200" ${t.paused?'readonly':''}
        placeholder="${['写下可以从原文核对的事实…','哪些解释超出了现有证据？','下一步到哪里查证？'][i]}">${escape(t.draft[k])}</textarea></label>
       <div data-suggest="${k}">${tableSuggestion(t,k)}</div></section>`).join('')}
       <small>${icon('shield',14)} 只在书库中保存。每次保存追加一版。</small>`}
     </div>`
 }
 function tableView(t,pending,failure){
   return `<div class="desk lib studyDesk tDesk tShow-${t.tab}">
    ${tableHeader(t,pending)}
    ${failure?`<div role="alert" class="alert">${escape(failure)} ${btn('dismissError','知道了','link')}</div>`:''}
    ${pending?`<div role="status" class="libProgress">${pending==='bookTableGenerate'?'正在核对本轮发言和引句…':'正在处理…'}</div>`:''}
    ${t.notice?`<div role="status" class="jNotice">${escape(t.notice)}</div>`:''}
    <nav class="tTabs">${[['source','依据'],['talk','讨论'],['draft','研读稿']].map(([k,v])=>btn('tTab-'+k,v,'','',pressed(t.tab===k))).join('')}</nav>
    <div class="tLayout"><section class="tSources">${tableSources(t)}</section>
    <section class="tTalk">${tableTalk(t)}</section>
    <section class="tDraft">${tableDraft(t)}</section></div></div>`
 }

 // R14 · Drafts stay in this mount. Only the reviewed copy enters the shared mailbox.
 const dispatchButton=(key='dispatch',name='协作箱')=>btn(key,icon('mail',16)+name,'soft')
 const dispatchArt=()=>svg('0 0 286 116',`<g stroke="#e9cf93" stroke-width=".9">
    <ellipse cx="143" cy="63" rx="130" ry="31" opacity=".36" transform="rotate(-14 143 63)"/>
    <path stroke-dasharray="2 4" d="M5 80Q84 101 173 45T277 15"/>
    <g transform="translate(22 23) rotate(-8 74 52)" fill="#184c41">
    ${repeat(13,i=>`<path opacity="${.42+i*.042}" d="M73 66Q48 ${54-i*3} 3 ${62-i*2}L21 ${39-i*2}Q54 ${32-i*2} 73 66Q101 ${34-i*3} 136 ${44-i*2}L149 ${62-i*2}Q102 ${51-i*2} 73 66Z"/>`)}
    <path d="M73 66L60 73l-8 18-6-6-9 5 13-25" fill="#c7964e"/></g>
    <g transform="translate(143 14) rotate(9 57 47)"><path d="M3 36L56 0l53 36v53H3Z" fill="#174035"/>
    <path fill="#f7eac8" d="M17 50V12H95V53L55 72Z"/><path d="M25 21h24m-24 8h54m-54 7h61m-61 7h47" stroke="#9e8048"/>
    <path fill="#28634e" d="M3 36l53 31 53-31v53H3Z"/><path d="M3 89l51-35h4l51 35" fill="#1c503f"/>
    <circle cx="56" cy="58" r="11" fill="#c69851"/><path fill="#fff8da" d="M56 50q0 8 7 8-7 0-7 8 0-8-7-8 7 0 7-8Z"/></g>
    <path d="M106 8q0 14 13 14-13 0-13 14 0-14-13-14 13 0 13-14Zm154 54q0 9 9 9-9 0-9 9 0-9-9-9 9 0 9-9Z" fill="#ffedbe"/>
   </g>`)
 const dispatchTarget=(x,id)=>x.targets.find(t=>t.id===id)
 const dispatchMark=h=>h.effective==='已回执'?'replied':['待接收','已接收'].includes(h.effective)?'active':'closed'
 const dispatchStatus=h=>`<small class="xState ${dispatchMark(h)}">${escape(h.effective)}</small>`
 const dispatchEmpty=text=>`<div class="xEmpty">${icon('mail',30)}<h2>${text}</h2></div>`
 function dispatchMatches(x,item){
   const mail=x.mode==='mail'
   if(x.filter&&x.filter!==(mail?dispatchMark(item):item.kind))return false
   const fields=mail?[dispatchTarget(x,item.to)?.name,item.purpose,item.originRef.label,item.id]:
     [item.label,item.question,...item.titles]
   return fields.join(' ').toLowerCase().includes(x.term.trim().toLowerCase())
 }
 function dispatchList(x){
   const mail=x.mode==='mail',rows=mail?x.letters:x.items
   const list=rows.map((item,i)=>{
     const title=mail?dispatchTarget(x,item.to)?.name:item.label
     const body=mail?item.purpose:item.question
     const sub=mail?item.originRef.label+' · 第 '+item.originRef.entry+' 版　'+item.at.slice(0,10):item.titles.join(' · ')
     if(!dispatchMatches(x,item))return ''
     return btn((mail?'xLetter-':'xOpen-')+i,`<span class="xLine"><b>${escape(title)}</b>
       ${mail?dispatchStatus(item):'<small>第 '+item.count+' 版　'+dateText(item.updated)+'</small>'}</span>
       <strong>${escape(body)}</strong><small>${escape(sub)}</small>${icon('chevron',16)}`,'xRow','',mail?pressed(x.active===i):'')
   }).join('')
   return list||dispatchEmpty(rows.length?'没有匹配的记录':mail?'还没有发出的协作函':'先保存一份研读成果')
 }
 function dispatchHub(x){
   const mail=x.mode==='mail',h=x.letters[x.active]
   const filters=mail?{active:'处理中',replied:'已回执',closed:'已结束'}:{outcome:'单书研读',pair:'双书观点',table:'圆桌研读稿'}
   return `<div class="xGrid ${mail?'xMail':''}">
    <section class="xIndex"><div class="xLine"><h2>${mail?'已发协作　'+x.letters.length:'选择研读成果'}</h2>${btn('xRefresh','刷新','link')}</div>
     <div class="xSearch"><label>${icon('search',16)}<input data-field="x-term" type="search" aria-label="搜索研读协作" placeholder="${mail?'搜索用途或工作台':'搜索问题或书名'}" value="${escape(x.term)}"></label>
     <select data-xselect="filter" aria-label="筛选记录"><option value="">全部</option>${Object.entries(filters).map(([v,name])=>`<option value="${v}" ${v===x.filter?'selected':''}>${name}</option>`).join('')}</select></div>
     <div class="xRows">${dispatchList(x)}</div>
    </section>
    ${mail?`<div class="xSelected">${h?dispatchReceipt(x,h):dispatchEmpty(x.letters.length?'请调整筛选条件':'接收方验收后可在此查看回执')}</div>`:`<div class="xIntro"><div class="xLine"><span class="where">${icon('star',16)} AI 协作编辑</span></div>
     <h2>这条判断，下一步去哪里验证？</h2>
     <p>选择一份已保存的研读，只取一个问题或一段修订。AI 可以按接收方的用途拟稿，你来决定发出哪些内容。</p>
     ${x.targets.slice(0,3).map((v,i)=>`<div class="xWay">${icon(['note','map','video'][i],21)}<div><b>${v.name}</b><small>${v.goal}</small></div></div>`).join('')}
     ${x.letters.length?btn('xMail',icon('mail',16)+' 查看来源回执　'+x.letters.filter(h=>h.effective==='已回执').length,'soft'):
        !x.items.length?btn('xBack','返回阅读 '+icon('forward',15),'soft'):''}</div>`}</div>`
 }
 function dispatchPassage(row,action,ref){
   const quote=ref?highlight(row,{start:ref.anchor.start-row.anchor.start,end:ref.anchor.end-row.anchor.start}):escape(row.text)
   return `<div class="xPassage"><b>《${escape(row.title)}》</b> <small>${escape(row.edition)}</small>
      <small>${escape(row.material)}　·　${escape(row.location)}</small>
      <blockquote>${quote}</blockquote>${btn(action,'回看上下文 '+icon('arrow',14),'link')}</div>`
 }
 function dispatchProof(x){
   const {book,anchor,ordinal}=x.proof
   return `<div class="xProof tSource"><div class="xLine"><h2>${escape(book.item.title)}</h2>${btn('xProofClose',icon('back',14)+' 返回协作','soft')}</div>
      <small>${escape(book.heading)}　·　${trailRef({anchor,ordinal})}</small>
      ${book.paragraphs.filter(p=>!book.sheets||p.ordinal===ordinal).map(p=>`<p>${p.ordinal===ordinal?highlight(p,anchor):escape(p.text)}</p>`).join('')}</div>`
 }
 function dispatchReceipt(x,h){
   const r=h.originRef,trace=x.trace,closed=dispatchMark(h)==='closed'
   const done=h.effective==='已回执'?4:h.accepted?3:h.taken?2:1
   return `<section class="xPaper xReceipt"><div class="xLine"><small>书籍阅读　/　更新于 ${h.at.slice(0,10)}</small>${dispatchStatus(h)}</div>
    <h2>${escape(dispatchTarget(x,h.to)?.name)}　<span>·　来源回执</span></h2>
    ${closed?'':`<div class="xTimeline">${['已发出','接收','验收','回执'].map((v,i)=>`<span class="${i<done?'done':''}">${i<done?icon('check',14):i+1} ${v}</span>`).join('')}</div>`}
    ${h.receipt?`<div class="xReply"><b>${icon('mail',16)} 收件方回执　·　验收版 v${h.receiptRev}</b>
       <p>${escape(h.receipt)}</p><small>仅供本人阅读，不自动写入研读稿或长期记忆。</small></div>`:
       `<p class="xHint">${closed?'授权已结束。历史副本仍可能保留。':h.taken?h.accepted?'已验收，等待接收方填写回执。':'对方已接收，验收后可回执。':'在目标工作台的协作箱接收，完成任务并验收后可填写回执。'}</p>`}
    ${h.reason?`<p>说明　${escape(h.reason)}</p>`:''}
    <div class="xCopy"><small>允许用途　·　授权至 ${h.until}</small><b>${escape(h.purpose)}</b><p>${escape(h.summary)}</p></div>
    <div class="xLine"><b>${r.label} · 第 ${r.entry} 版</b>${btn('xTrace',trace?'收起来源':'回查来源 '+icon('arrow',14),'soft')}</div>
    <small>协作编号　${h.id}　·　任务 v${h.rev}</small>
    ${h.sourceState!=='来源在库'?`<div class="xHint">${h.sourceState}，请重新核对。已发摘要不会随原稿更新或删除。</div>`:''}
    ${trace?`<div class="xTrace"><small>${dateText(trace.at)}　·　${trace.part.label}　·　发送时的研读</small><p>${escape(trace.part.text)}</p>
       ${trace.row?dispatchPassage(trace.row,'xLocate'):''}</div>`:''}
    ${['已撤回','已退回'].includes(h.status)?'':x.withdraw?`<div class="xTrace">
     <p>撤回将冻结后续使用，无法清除已有历史、已发送的请求或手工副本。</p>
     <textarea data-field="x-reason" maxlength="300" placeholder="撤回原因（可选）" aria-label="撤回原因">${escape(x.reason)}</textarea>
     <div class="xLine">${btn('xWithdraw','取消','link')+btn('xWithdrawNow','确认撤回授权','soft danger')}</div></div>`:
     btn('xWithdraw','撤回授权','link danger xWithdraw')}
   </section>`
 }
 function dispatchRail(x){
   const {item,source,part,index,entry}=x,row=source.rows[index],p=source.parts.find(p=>p.key===part)
   const locked=x.mode!=='write'
   return `<section class="xRail"><div class="xLine"><b>${icon('book',16)} ${item.label}</b>
     <select data-xselect="entry" aria-label="研读版本">${repeat(item.count,i=>`<option value="${i+1}" ${entry===i+1?'selected':''}>第 ${i+1} 版</option>`)}</select></div>
    <h2>${escape(item.question)}</h2>
    <div class="xParts">${source.parts.map(v=>btn('xPart-'+v.key,v.label,'','',pressed(part===v.key))).join('')}</div>
    <p class="xExtract">${escape(p.text)}</p>
    <small>${dateText(source.at)} · ${p.adopted?'已采纳 AI 建议':'已保存'}　${icon('shield',14)} 原稿留在书库</small>
    <div class="xRule"></div>
    ${row?`<div class="xLine"><b>关联出处</b>
      <select data-xselect="index" aria-label="选择出处">${source.rows.map((v,i)=>`<option value="${i}" ${i===index?'selected':''}>${i+1} · ${escape(v.title)}</option>`).join('')}</select></div>
     ${dispatchPassage(row,'xLocate',x.ai?.ref)}
     ${!locked&&row.canQuote?`<label class="xCheck"><input type="checkbox" data-xselect="include" ${x.include?'checked':''}>附这段材料给 AI 核对</label>`:
       !row.canQuote?'<small>转述或超长选段仅在本机展示。</small>':''}`:'<small>未选择原文，仅作待核问题。</small>'}
    </section>`
 }
 const dispatchFields={summary:['转述摘要',400,3],pending:['待核问题（可选）',140,2],purpose:['允许用途与回执要求',200,2]}
 function dispatchField(x,key){
   const [name,limit,rows]=dispatchFields[key],s=x.ai?.suggestion
   return `<div class="xField"><label>${name}<textarea data-field="x-${key}" maxlength="${limit}" rows="${rows}" placeholder="${key==='pending'?'还有什么需要对方查证？':'请用自己的话写下可分享的内容'}">${escape(x[key])}</textarea></label>
     ${s?`<div class="xSuggest"><span>${icon('star',14)} ${escape(s[key])}</span>
       ${Object.hasOwn(x.undo,key)?btn('xUndo-'+key,'撤销采纳','link'):btn('xUse-'+key,'采纳','soft')}</div>`:''}</div>`
 }
 function dispatchWrite(x){
   const row=x.source.rows[x.index],more=x.targets.slice(3),active=more.find(t=>t.id===x.to)
   return `<section class="xPaper"><div class="xLine xRoute"><b>致</b>
     ${x.targets.slice(0,3).map(v=>btn('xTo-'+v.id,v.name,'','',pressed(x.to===v.id))).join('')}
     <select class="${active?'chosen':''}" data-xselect="to" aria-label="更多接收工作台"><option value="" disabled ${active?'':'selected'}>更多</option>
      ${more.map(t=>`<option value="${t.id}" ${x.to===t.id?'selected':''}>${t.name}</option>`).join('')}</select></div>
     <div class="xEditor"><div><b>${icon('star',17)} AI 协作编辑</b><small>${x.ai?x.ai.demo?'离线示例 · 分项采纳':'分项采纳或保留原稿':x.include?'所选研读与一段材料':'仅使用所选的一项研读'}</small></div>
       ${btn('xAI',x.ai?'重新拟稿':'AI 拟协作函 '+icon('arrow',14),'soft')}
       ${x.ai?`<p>${escape(x.ai.suggestion.note)}</p>`:''}</div>
     ${Object.keys(dispatchFields).map(k=>dispatchField(x,k)).join('')}
     <div class="xLine xOptions">${row?`<label class="xCheck"><input type="checkbox" data-xselect="named" ${x.named?'checked':''}>附书名与版次</label>`:''}
      <label>授权至 <input type="date" min="${x.today}" data-field="x-until" value="${escape(x.until)}"></label></div>
     <div class="xLine xSend"><small>摘要一律标注为研读转述</small>${btn('xCheck','核对协作函 '+icon('forward',16),'go')}</div>
   </section>`
 }
 function dispatchReview(x){
   const ai=x.mode==='ai',v=x.preview,rt=v.runtime
   return `<section class="xPaper"><div class="xLine"><h2>${ai?'确认交给 AI 的材料':'确认发到协作箱'}</h2>${btn('xEdit','返回修改','link')}</div>
    ${ai?`<div class="xCopy"><b>${escape(offline(rt)?'离线示例':rt.model||'未配置模型')}</b>
     <small>${escape([rt.provider,rt.host].filter(Boolean).join(' · '))}</small>
     <p>使用所选研读${x.include?'和一段材料':''}，面向${dispatchTarget(x,x.to).name}拟稿。模型服务可能保留这些内容。本次不会发到协作箱。</p>
     <div class="xTrace"><small>${x.source.label}　·　第 ${x.entry} 版　·　${x.source.parts.find(p=>p.key===x.part).label}</small>
     <p>${escape(x.source.parts.find(p=>p.key===x.part).text)}</p>
     ${x.include?`<small>附选文　·　${escape(x.source.rows[x.index].material)}</small><p>${escape(x.source.rows[x.index].text)}</p>`:''}</div>
     <details><summary>查看完整请求及系统指令</summary><pre>${escape(v.prompt)}</pre><pre>${escape(v.instructions||'')}</pre></details></div>
     ${v.ticket?btn('xGenerate',offline(rt)?'演示拟稿':'确认交给 AI 拟稿','go'):'<p>'+escape(rt.error||'请核对模型配置。')+'</p>'}`:
     `<div class="xCopy"><small>书籍阅读　→　${dispatchTarget(x,v.to).name}　·　授权至 ${v.until}</small>
      <h3>${escape(v.purpose)}</h3><p>${escape(v.summary)}</p></div>
      <p class="xHint">请先去掉身份、持仓等敏感信息。确认后在书籍阅读保存来源任务，向接收方交付以上内容。不会附加原书、笔记或会话。长期记忆需另行审批。</p>
      <small>来源任务　${escape(v.title)}</small>
      <div class="xLine xSend">${btn('xEdit','取消发送','link')+btn('xSend',icon('mail',16)+' 确认发到协作箱','go')}</div>`}
   </section>`
 }
 function dispatchView(x,pending,failure){
   const hub=['home','mail'].includes(x.mode),busy=pending==='bookDispatchGenerate'
   return `<div class="desk lib studyDesk xDesk">
    <header class="xHead">${btn('xBack',icon('back',16)+' 返回阅读','link')}
     <div><small>书籍阅读　 /　 跨工作台</small><h1>研读协作箱</h1></div>${dispatchArt()}
     <nav>${btn('xHome',icon('note',15)+(hub?' 发起协作':' 更换成果'),'','',pressed(x.mode!=='mail'))}
       ${btn('xMail',icon('mail',16)+' 来源回执　'+x.letters.filter(h=>h.effective==='已回执').length,'','',pressed(x.mode==='mail'))}</nav></header>
    ${failure?`<div role="alert" class="alert">${escape(failure)} ${btn('dismissError','知道了','link')}</div>`:''}
    ${pending?`<div role="status" class="libProgress">${busy?'AI 正在整理转述和待核项… '+btn('cancel','停止等待','link'):'正在核对研读与授权…'}</div>`:''}
    ${x.notice?`<div class="jNotice" role="status">${escape(x.notice)}</div>`:''}
    <div class="libBody"><div class="xWrap">
      ${x.proof?dispatchProof(x):hub?dispatchHub(x):`<div class="xGrid xCompose">${dispatchRail(x)}${x.mode==='write'?dispatchWrite(x):dispatchReview(x)}</div>`}
    </div></div></div>`
 }

 // R15 · Render this desk exclusively from the bounded selection. No chapter
 // titles, map labels, previous questions or annotations from the full reader.
 const genres={
   people:{kind:'小说',title:'人物关系',lead:'谁和谁，在此处相遇？',action:'绘制人物关系',
     intro:'从人物的称呼与动作，读出彼此的联系。',hint:'选一处同时写到两个人和他们之间动作的句子。',tone:'#143f38',ink:'#8bd7b1'},
   history:{kind:'历史',title:'历史时间线',lead:'叙述顺序，等于发生顺序吗？',action:'梳理历史时间线',
     intro:'按年辨事，分清史料、叙述与作者的解释。',hint:'选取有时间线索的段落，或对同一事件的不同记载。',tone:'#263d5a',ink:'#a3c8ee'},
   steps:{kind:'技术',title:'技术步骤',lead:'改变一个条件，结果会怎样？',action:'拆解步骤',
     intro:'看前提，推演一次，再用书中的结果检验。',hint:'选中一组操作，连同它之前的条件、之后的验证方法一起读。',tone:'#154650',ink:'#98dce2'},
   prose:{kind:'散文',title:'散文对读',lead:'两个句子，如何彼此照亮？',action:'寻找跨段呼应',
     intro:'并排读两处原句，细看意象、节奏和视角。',hint:'选取两处不同段落，读到第二处或更远。',tone:'#583844',ink:'#f1b9ae'}
 }

 const genreEntry=w=>!w.journals||w.book.item.format==='retelling'?'':btn('gStart',
   icon('star',18)+`<span><b>AI 研读室</b><small>${!w.clip&&!materialRows(w).length?'先点段号选文，按书的类型共读':'人物 · 时间线 · 步骤 · 散文对读'}</small></span>`+icon('forward',16),'gEntry')+
     '<div class="readWays">'+btn('lsStart',icon('sound',17)+' 选段听读')+btn('rpStart',icon('note',17)+' AI 阅读报告')+btn('rpList','已存报告 '+icon('forward',15),'rhLink')+'</div>'
 // R18 · cues are anchored to exact selected spans, never to a search for the same words.
 const listenRates=[.8,1,1.25,1.5]
 const posText=a=>'第 '+(a.start+1)+'–'+a.end+' 字'
 function listeningCues(rows){
   const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'sentence'}):null
   const result=[]
   rows.forEach(({anchor,text,ordinal},row)=>{
     const sentences=segmenter?Array.from(segmenter.segment(text),s=>s.segment):
       text.match(/[^。！？!?\n]*[。！？!?\n]+[”’」』）]*|[^。！？!?\n]+$/gu)||[]
     let offset=anchor.start
     for(const sentence of sentences){
       // Keep long unpunctuated pages stoppable without changing the original coordinates.
       const chars=Array.from(sentence)
       for(let from=0;from<chars.length;){
         let end=Math.min(from+160,chars.length)
         if(end<chars.length){
           let i=end
           while(i>from+90&&!/[\s，,；;、]/u.test(chars[i-1]))i--
           if(i>from+90)end=i
           while(end<chars.length&&/[\p{Mark}\u200d\ufe0f]/u.test(chars[end]))end++
         }
         const part=chars.slice(from,end).join(''),quote=part.trim()
         const start=offset+from+Array.from(part.slice(0,part.length-part.trimStart().length)).length
         if(quote)result.push({row,ordinal,text:quote,anchor:{...anchor,start,end:start+Array.from(quote).length}})
         from=end
       }
       offset+=chars.length
     }
     check(offset===anchor.end)
   })
   return result
 }
 function listenPaper(l){
   let index=0
   return l.rows.map((p,row)=>{
     const chars=Array.from(p.text),base=p.anchor.start
     let body='',from=0
     for(;index<l.cues.length&&l.cues[index].row===row;index++){
       const c=l.cues[index]
       body+=escape(chars.slice(from,c.anchor.start-base).join(''))+
         btn('lsCue-'+index,escape(c.text),'lsCue','',pressed(index===l.index))
       from=c.anchor.end-base
     }
     return `<section><small>${genreTag(p,row)}　·　${posText(p.anchor)}</small><p>${body+escape(chars.slice(from).join(''))}</p></section>`
   }).join('')
 }
 function listenDesk(l,voices){
   const cue=l.cues[l.index],playing=l.state==='playing',checking=l.state==='checking',active=playing||checking
   const selected=voices.find(v=>v.voiceURI===l.voice)
   const status=l.notice||(checking?'正在核对本版原文…':playing?'正在朗读选段':selected?'点击朗读将使用本机声音。':'未找到可用的本机声音。可点原句静默跟读。')
   const wave=repeat(39,i=>`<i style="height:${10+Math.round(45*Math.sin(i*.4)**2+26*Math.cos(i*1.67)**2)}%"></i>`)
   return `<div class="desk lib studyDesk lsDesk">
     <header class="libBar">${btn('lsBack',icon('back',16)+' 返回原书','link')}<strong>选段听读</strong>
       <small>${icon('shield',15)} 本机朗读 · 不写进度</small></header>
     <div class="libBody"><div class="lsGrid">
       <div class="lsSheet">
         <h2>${escape(l.title)}</h2><small>${escape(l.edition)}　·　${l.rows.length} 处选文　·　${rowLength(l.rows)} 字</small>
         <div class="lsLines" tabindex="0" aria-label="选文原句">${listenPaper(l)}</div>
       </div>
       <section class="lsPlayer">
         <div class="lsCover"><div class="gLine"><b>选段听读</b><span>${l.index+1} / ${l.cues.length} 句</span></div>
           <div class="lsWave" aria-hidden="true">${wave}</div>
           <div class="lsTrack"><i style="width:${100*(l.index+1)/l.cues.length}%"></i></div>
           <div>${pageRef(cue)}　·　${posText(cue.anchor)}</div></div>
         <div class="lsKeys">${btn('lsPrev','上一句','link','',l.index?'':'disabled')}
          ${btn(active?'lsPause':'lsPlay',active?(checking?'取消':'暂停'):l.state==='paused'?'从此朗读':l.state==='done'?'从头朗读':'开始朗读','go','',active||selected?'':'disabled')}
          ${btn('lsNext','下一句','link','',l.index+1<l.cues.length?'':'disabled')}</div>
         <div class="lsStatus" role="status">${escape(status)}</div>
         <div class="lsOptions">
           <label>本机声音<select data-field="lsVoice" ${voices.length?'':'disabled'}>
             ${!selected?'<option value="">请选择本机声音</option>':''}
             ${voices.map((v,i)=>`<option value="${i}" ${v===selected?'selected':''}>${escape(v.name)} · ${escape(v.lang)}</option>`).join('')}</select></label>
           <div class="gPills">${listenRates.map((r,i)=>btn('lsRate-'+i,r+'×','','',pressed(l.rate===r))).join('')}</div>
         </div>
         <div class="gLine">${btn('lsLocate',icon('book',16)+' 回原句','link')+btn('lsStop','停止并复位','link')}</div>
         <small>点任一句定位。暂停后从本句重读，离开即停止。只读所选文字，不含笔记。</small>
       </section>
     </div></div></div>`
 }

 // R18 · report only the evidence actually selected, even after reopening.
 const reportDefault='选文中有哪些重要判断？哪些原句支持或限制它们？'
 const pointQuotes=point=>point.support.concat(point.limits)
 const rpRoles=['支持','限制','反例']
 const rpExtra=(h,i)=>(h?.evidence||[]).filter(v=>v.point===i)
 const rpProof=(r,i)=>pointQuotes(r.result.points[i]).concat(rpExtra(r.history?.at(-1),i))
 const rpExcerpt=h=>({anchor:{...h.anchor,start:h.excerpt.start,end:h.excerpt.end},text:h.excerpt.text})
 const rpAddable=(r,p)=>Array.from(p.text.trim()).length>=2&&Array.from(p.text).length<=272&&
   !rpProof(r,r.index).some(({anchor:a})=>sameEdition(a,p.anchor)&&a.block===p.anchor.block&&p.anchor.start<a.end&&a.start<p.anchor.end)
 function extraChoice(r,p,cmd){
   if(rpExtra(r.history.at(-1),r.index).length>=3)return '<small>本项已有三处补证。</small>'
   if(!rpAddable(r,p))return '<small>请另选 2–272 字且与本项引文不重叠的原句。</small>'
   return `<div class="gPills rqChoice"><small>补充为</small>${rpRoles.map((s,j)=>btn(cmd+'-'+j,s)).join('')}</div>`
 }
 function extraPaper(r){
   const refs=rpExtra(r.history?.at(-1),r.index)
   if(!refs.length||r.inHistory)return ''
   return `<div class="rqAdded"><h3>后续补证</h3><small>以下原句未计入首次报告的选文覆盖。</small>
     ${refs.map((v,i)=>`<section class="gText ${v===r.focus?'gLit':''}">
       <small>补 ${i+1} · ${v.role}　${searchPosition(v.anchor)} · ${posText(v.anchor)}</small>
       <p>${v===r.focus?`<mark>${escape(v.quote)}</mark>`:escape(v.quote)}</p>
       ${v===r.focus?`<div class="gLine">${btn('rpReturn','返回判断','link')+btn('rpLocate','回原书 '+icon('forward',14),'link')}</div>`:''}
     </section>`).join('')}</div>`
 }
 function extraHistory(h,i){
   return rpExtra(h,i).map(v=>`<p class="rqArchive"><small>补证 · ${v.role}　${searchPosition(v.anchor)} · ${posText(v.anchor)}</small><br>${escape(v.quote)}</p>`).join('')
 }
 const reviewed=(r,i)=>rpProof(r,i).every((_,j)=>r.seen.has(i+'-'+j))
 function reportPaper(r){
   const c=r.coverage,pdf=r.format==='pdf'
   const metrics=c?[[pdf?'涉及文件页':'涉及章节',pdf?r.rows.length:c.chapters,pdf?c.total:c.sections],
     [pdf?'整页文字':'完整段落',c.complete,c.total],['选取字符',c.selected,c.available]]:[]
   return `<section class="gPaper">
     <div class="gLine"><h2>核对原文</h2><small>${r.rows.length} 处 · ${rowLength(r.rows)} 字</small></div>
     <div class="rpMetrics">${metrics.map(([title,n,total])=>`<div><small>${title}</small>
       <strong>${n} <small>/ ${total}</small></strong><i><b style="width:${100*n/total}%"></b></i></div>`).join('')}</div>
     <small>${r.format==='excerpt'?'只核对手工录入的短摘，未验证原页。':pdf?'仅统计提取文字。'+(c?.empty||0)+' 页无文字层，未发送原图。':'按可定位正文统计，不包含插图和脚注。'}</small>
     ${r.rows.map((p,i)=>{
       const source='s'+(i+1),focused=r.focus?.source===source,a=focused&&r.focus.anchor
       const missing=r.result?.uncited.includes(source)
       return `<section class="gText ${focused?'gLit':''}">
         <small>${genreTag(p,i)}　·　${posText(p.anchor)}${r.result?missing?'　未引用':'　已引用':''}</small>
         <p>${a?highlight(p,{start:a.start-p.anchor.start,end:a.end-p.anchor.start}):escape(p.text)}</p>
         ${focused?`<div class="gLine">${btn('rpReturn',icon('back',14)+' 返回判断','link')+btn('rpLocate','回原书 '+icon('forward',14),'link')}</div>`:''}
       </section>`
     }).join('')}
     ${extraPaper(r)}
   </section>`
 }
 // R19 · personal revisions never become part of a model request.
 const rpWriting=op=>['bookReportEvidence','bookReportSave','bookReportRemove','bookReportRestore'].includes(op)
 const rpReviews=r=>r.result.points.map((_,i)=>({state:r.decisions[i]||'待核',note:r.notes[i]||''}))
 const rpSame=(a,b)=>a.length===b.length&&a.every((v,i)=>v.state===b[i].state&&v.note===b[i].note)
 const rpDirty=r=>!!(r?.result?(!r.id||!rpSame(rpReviews(r),r.history.at(-1).reviews)):r?.edited)
 const rpChecked=(r,i)=>reviewed(r,i)||r.history?.at(-1)?.reviews[i].state==='已核对'
 const rpJudged=r=>r.decisions.some(Boolean)||!!r.history?.at(-1)?.evidence?.length
 const rpCanSave=r=>r.saveKey&&rpDirty(r)&&rpJudged(r)
 function reportQueue(r){
   if(!r.items.length)return ''
   const points=r.items.flatMap((v,i)=>(v.pending||[]).map(p=>({...p,i})))
   const filters=['全部报告','存疑','待核'],mode=r.filter||0
   const items=points.filter(p=>p.state===filters[mode])
   return `<div class="rqHead">
     <nav class="gPills" aria-label="持续研读">${filters.map((label,i)=>
       btn('rpFilter-'+i,label+' '+(i?points.filter(p=>p.state===label).length:r.items.length),'','',pressed(mode===i))).join('')}</nav>
     <small>${mode?'按最近修订排序 · 点开继续查证':'按观点汇总存疑与待核，批注仅在报告内显示'}</small>
   </div>${mode&&!items.length?`<div class="gNotes gBlank"><h2>本范围暂无${filters[mode]}条目</h2></div>`:''}
   ${items.map(p=>btn('rpOpen-'+p.i+'-'+p.point,`<div>
     <small>${stamp(r.items[p.i].updated/1000)}　·　第 ${r.items[p.i].rev} 版　·　判断 ${two(p.point)}${r.items[p.i].demo?'　·　离线示例':''}</small>
     <h2>${escape(p.claim)}</h2><p>${escape(p.check)}</p>
     <small>${escape(r.items[p.i].question)}</small></div>${icon('forward',18)}`,'rhItem rqItem')).join('')}`
 }
 function reportList(r,pending,failure){
   return `<div class="desk lib studyDesk gDesk rpDesk" style="--gTone:#164e43">
     <header class="libBar">${btn('rpBack',icon('back',16)+' 返回原书','link')}<strong>已存报告</strong>
       <small>${icon('shield',16)} 本版 · 本机</small></header>
     <div class="libBody"><div class="gPage rhList">
       <section class="gHero">${bookplate()}<div><h1>已存报告</h1><p>${escape(r.title)}　·　${escape(r.edition)}</p></div>
         ${pending?btn('cancel','停止等待','soft'):btn('rpList','刷新','soft')}</section>
       ${failure?`<div class="alert" role="alert">${escape(failure)}</div>`:''}
       <div class="gLine"><small>${r.items.length} 份报告　·　按最近修订排序${r.limited?'　·　已按阅读上限筛选':''}</small>
         <small role="status">${pending?'正在核对本版原文…':r.notice||'重新打开不会调用模型'}</small></div>
       ${reportQueue(r)}
       ${r.filter?'':r.items.map((v,i)=>btn('rpOpen-'+i,`<div><small>${stamp(v.updated/1000)}　·　第 ${v.rev} 版${v.demo?'　·　离线示例':''}</small>
         <h2>${escape(v.question)}</h2><div class="rhBadges"><span>已核对 ${v.checked} / ${v.total}</span>
         ${v.added?`<span>补证 ${v.added}</span>`:''}
         ${v.doubts?`<span class="rhGold">存疑 ${v.doubts}</span>`:''}
         ${v.total>v.checked+v.doubts?`<small>待核 ${v.total-v.checked-v.doubts}</small>`:''}</div></div>
         ${icon('forward',19)}`,'rhItem')).join('')}
       ${!pending&&!r.items.length&&!failure?`<div class="gNotes gBlank"><h2>暂无可显示的报告</h2>
         <p>${r.limited?'仅展示截止位置以内的材料。可在全书查找调整上限。':'返回原书选择文字，生成报告后，核对或存疑至少一项即可保存。'}</p></div>`:''}
     </div></div></div>`
 }
 function reportAgain(r){
   const i=r.index,count=rpExtra(r.history?.at(-1),i).length
   if(!count)return ''
   const proof=rpProof(r,i),later=r.again,p=later?.preview,a=later?.result
   const intro=`<div class="gLine"><b>${icon('star',17)} 前后证据再分析</b>
     <small>原引文 ${proof.length-count}　·　补证 ${count}</small></div>`
   if(p){
     const m=p.runtime
     return `<section class="rqAgain gReview">${intro}
       <h3>发送前核对</h3>
       <p>仅发送原问题、这项判断与解释、核对问题及以下原句。批注、存疑状态、补证分类与查找词留在本机。服务可能保留发送内容。</p>
       <div class="gModel"><b>${escape(modelName(m))}</b>　${[m.backend,m.provider,m.host].filter(Boolean).map(escape).join(' · ')}</div>
       ${p.sources.map((s,j)=>`<section class="rqLine"><small>${escape(s.id)} · ${escape(s.kind)}　${searchPosition(proof[j].anchor)}</small>
         <p>${escape(s.quote)}</p></section>`).join('')}
       <details><summary>查看请求正文与系统指令</summary><pre>${escape(p.prompt)}</pre><pre>${escape(p.instructions||'未取得系统指令')}</pre></details>
       <div class="gLine">${p.ticket&&m.configured?btn('rpCompare',offline(m)?'演示再分析':'确认发送并再分析','go'):escape(m.error||'请先配置模型。')}
         ${btn('rpDiscard','取消预览','link')}</div>
     </section>`
   }
   if(!a)return `<section class="rqAgain">${intro}<p>对照新旧原句，看看哪些判断仍然成立，哪些需要修正。</p>
     ${btn('rpAgain','预览 AI 再分析 '+icon('forward',15),'link')}</section>`
   return `<section class="rqAgain">${intro}
     <small>${escape(modelName(later.runtime))}　·　${escape(a.impact)}　·　仅本页</small>
     <h3>${escape(a.claim)}</h3><p>${escape(a.reason)}</p>
     ${a.readings.map((v,j)=>btn('rpCite-'+i+'-'+j,`<small>${escape(v.id)} · ${searchPosition(proof[j].anchor)} · 回查原句</small>
       <span>${escape(v.quote)}</span><div>${escape(v.effect)}</div>`,'rqLine '+(proof[j].role?'rqNew':''))).join('')}
     <p>还要查证　${escape(a.check)}</p>
     <small>保存修订或离开本项后清空。可把结论、理由与追问加入批注草稿。</small>
     <div class="gLine">${btn('rpCopy','加入批注草稿','go')+btn('rpDiscard','收起结果','link')}</div>
   </section>`
 }
 function reportSearch(r){
   const f=r.find
   if(!f)return btn('rpFind',icon('search',16)+' 在原书中查证','soft rqLaunch')
   const result=f.result
   return `<section class="rqFind">
     <div class="gLine"><h3>在原书中查证</h3>${btn('rpFold','收起','link')}</div>
     <small>${f.until?'读到 '+searchPosition(f.until)+' · 第 '+f.until.end+' 字':'当前版全文'}　·　仅本机查找</small>
     <div class="gSearch"><input data-field="rpWord" aria-label="原书关键词" placeholder="查找人名、概念或原句" maxlength="80" value="${escape(f.term)}">
       ${btn('rpLookup','查找','go')}</div>
     <div class="gPills">${pointQuotes(r.result.points[r.index]).map((q,i)=>
       btn('rpSeed-'+i,escape(q.quote),'rqSeed')).join('')}</div>
     ${f.picked.map((p,i)=>`<section class="rqHit"><small>原书选文　${searchPosition(p.anchor)} · ${posText(p.anchor)}</small>
       <p>${escape(p.text)}</p>${extraChoice(r,p,'rpPicked-'+i)}</section>`).join('')}
     <div class="rqHits" aria-live="polite">${!result?'':`
       <small>${result.total?'找到 '+result.total+' 处　·　'+(result.offset+1)+'–'+(result.offset+result.hits.length):'范围内没有找到，请试试更短的词句。'}</small>
       ${result.hits.map((h,i)=>{
         const x=h.excerpt,a=h.anchor
         return `<section class="rqHit"><small>${searchPosition(a)}　·　${posText(a)}</small>
           <p>${highlight(x,{start:a.start-x.start,end:a.end-x.start})}</p>
           <div class="gLine">${extraChoice(r,rpExcerpt(h),'rpAdd-'+i)}${btn('rpHit-'+i,'回原书 '+icon('forward',14),'link')}</div>
         </section>`
       }).join('')}
       <div class="gLine">${result.offset?btn('rpPrev','上一页','link'):''}
         ${result.total>result.offset+20?btn('rpNext','下一页','link'):''}</div>`}</div>
   </section>`
 }
 function reviewEditor(r){
   const label=r.id?'保存修订':'保存报告'
   return `<div class="rhEdit">
     <label for="rhNote">我的判断与存疑</label>
     <textarea id="rhNote" data-field="rpNote" rows="3" maxlength="1200" placeholder="这条判断哪里站得住脚？还要查什么？">${escape(r.notes[r.index]||'')}</textarea>
     <small>批注仅保存在本机和书库备份中，不发给 AI。保存整份报告，未判断的保留待核。核对会话有效 1 小时。</small>
     <div class="gLine">${btn('rpSave',icon('check',16)+' '+label,'go','',rpCanSave(r)?'':'disabled')}
       <small class="rhStatus" role="status">${r.notice||(!rpJudged(r)?'先核对或存疑至少一项':rpDirty(r)?'有未保存的内容':'已保存 · 第 '+r.rev+' 版')}</small>
     </div>
     ${r.id?`<div class="gLine">${btn('rpHistory','修订历史 · '+r.rev,'link')+btn('rpList','已存报告','link')+btn('rpUndo','放弃修改','link','',rpDirty(r)?'':'disabled')}</div>`:''}
   </div>`
 }
 function reportHistory(r){
   const active=r.history[r.compare],latest=r.history.at(-1)
   const changed=!rpSame(active.reviews,latest.reviews)||JSON.stringify(active.evidence)!==JSON.stringify(latest.evidence)
   const note=v=>`<div><b>${v.state}</b><p>${escape(v.note||'没有个人批注')}</p></div>`
   return `<div class="rhHistory">
     <div class="gLine"><h2>修订历史</h2>${btn('rpCurrent','返回判断','link')}</div>
     <label>对照版本　<select data-field="rpRevision">${r.history.map((h,i)=>`<option value="${i}" ${r.compare===i?'selected':''}>第 ${i+1} 版　${stamp(h.at/1000)}${h.fromRev?'　恢复自第 '+h.fromRev+' 版':''}</option>`).reverse().join('')}</select></label>
     <p class="rhInfo">保留原始 AI 判断和证据。恢复会复制所选版本的全部核对状态、批注与补证，追加为第 ${r.rev+1} 版。</p>
     ${r.result.points.map((p,i)=>{
       const a=active.reviews[i],b=latest.reviews[i],diff=!rpSame([a],[b])||extraHistory(active,i)!==extraHistory(latest,i)
       return `<section class="rhDiff"><small>${two(i)}　${p.kind} · ${diff?'已修改':'未变更'}</small>
         <h3>${escape(p.claim)}</h3>
         <div class="rhCompare"><section><small>第 ${r.compare+1} 版</small>${note(a)}${extraHistory(active,i)}</section>
           ${diff?`<section><small>当前 · 第 ${r.rev} 版</small>${note(b)}${extraHistory(latest,i)}</section>`:''}</div>
         ${btn('rpPoint-'+i,'回查本项原句 '+icon('forward',14),'link')}
       </section>`
     }).join('')}
     <div class="gLine">${btn('rpRestore','恢复为新版','go','',changed?'':'disabled')}
       ${btn('rpRemove','删除整份报告','link danger')}</div>
     <small>${changed?'其他修订会保留。':'和当前版本一致，无需恢复。'} 删除报告将一并删除全部修订，旧备份仍保留。</small>
   </div>`
 }
 function reportPoint(r){
   const {points,uncited,gaps}=r.result,i=r.index,p=points[i]
   const status=r.decisions[i],ready=rpChecked(r,i)
   const count=word=>r.decisions.filter(v=>v===word).length
   const cite=(ref,j)=>{
     const key=i+'-'+j,limit=ref.role?ref.role!=='支持':j>=p.support.length
     const title=ref.role?'补证 · '+ref.role+'　'+searchPosition(ref.anchor):(limit?'限制条件':'支持原句')+'　·　'+ref.source.toUpperCase()
     return btn('rpCite-'+key,`<small>${title}　·　${posText(ref.anchor)}
       ${r.seen.has(key)?'　已回查':'　查看原文'}</small><span>${escape(ref.quote)}</span>`,
       'rpCite '+(limit?'rpLimit':''),'',pressed(r.focus===ref))
   }
   const delivered=r.id?'存档选文':offline(r.runtime)?'离线演示材料':'本轮已发送'
   return `<div class="rpPoints">
     <div class="gLine"><h2>逐项查证</h2><small>已核对 ${count('已核对')} / ${points.length}　·　存疑 ${count('存疑')}</small></div>
     <nav class="gPills" aria-label="报告判断">${points.map((v,j)=>btn('rpPoint-'+j,two(j)+' '+(r.decisions[j]||v.kind),'','',pressed(j===i))).join('')}</nav>
     <div class="rpClaim"><small>${p.kind}　/　${status||'待核'}</small><h2>${escape(p.claim)}</h2>
       <p>${escape(p.reason)}</p></div>
     ${rpProof(r,i).map(cite).join('')}
     ${p.limits.length?'':'<small>首次报告没有列出限制原句，仍需检查其他解释。</small>'}
     <p class="rpAsk">${icon('idea',17)} ${escape(p.check)}</p>
     <div class="gLine"><div class="gPills">
       ${btn('rpChecked','已核对','','',pressed(status==='已核对')+(ready?'':' disabled'))}
       ${btn('rpDoubt','存疑','','',pressed(status==='存疑'))}</div>
       ${points.length>1?btn('rpPoint-'+((i+1)%points.length),i+1<points.length?'下一项 '+icon('forward',14):'回到首项','link'):''}</div>
     <small>${ready?'已查看本项引句。是否支持判断，仍由你决定。':'逐条回查本项引句后可标为已核对，也可直接存疑。'}</small>
     ${reportAgain(r)}
     ${r.id?reportSearch(r):''}
     ${reviewEditor(r)}
     <div class="rpRest"><small>${delivered} ${r.rows.length} 处 · ${rowLength(r.rows)} 字</small><b>实际引用 ${r.rows.length-uncited.length} / ${r.rows.length} 处选文</b>
       ${uncited.length?`<div class="gPills"><small>未引用</small>${uncited.map(s=>btn('rpOther-'+s.slice(1),s.toUpperCase()+' 查看')).join('')}</div>`:''}
       ${gaps.length?`<p><b>还需补查</b>　${gaps.map(escape).join('、')}</p>`:''}
       <small>本次由 ${escape(r.id&&!r.demo?'AI':modelName(r.runtime))} 生成。未保存的修改仅在此页保留。</small>
     </div>
   </div>`
 }
 function reportDesk(r,pending,failure){
   if(r.items)return reportList(r,pending,failure)
   const state=r.id?'已存报告 · 第 '+r.rev+' 版':r.result?(offline(r.runtime)?'离线示例':'AI 生成')+' · 引句已定位':r.preview?'待确认':'仅本机选文'
   const status=rpWriting(pending)?'正在写入本机书库…':pending==='bookReportRevisitGenerate'?'正在比较新旧证据，停止等待无法撤回已发请求。':pending==='bookReportGenerate'?'正在生成报告，停止等待无法撤回已发请求。':'正在核对版本与原文…'
   return `<div class="desk lib studyDesk gDesk rpDesk" style="--gTone:#164e43">
     <header class="libBar">${btn('rpBack',icon('back',16)+' 返回原书','link')}<strong>AI 阅读报告</strong>
       <small>${icon('shield',16)} ${state}</small></header>
     <div class="libBody"><div class="gPage">
       <section class="gHero">${seascape()}<div><h1>选文报告</h1>
         <p>${escape(r.title)}　·　${escape(r.edition)}</p></div>
         ${pending?(rpWriting(pending)?'':btn('cancel','停止等待','soft')):`<div class="rhActions">
           ${r.id?btn('rpList','已存报告','soft')+(r.inHistory?btn('rpCurrent','返回判断','soft'):btn('rpHistory','修订历史','soft')):r.preview||r.result?btn('rpEdit','调整选文','soft'):''}</div>`}</section>
       ${r.id?`<div class="gLimit"><b>第 ${r.rev} 版</b><small>${stamp(r.history.at(-1).at/1000)}　·　选文与原始判断已固定${r.demo?'　·　离线示例':''}</small></div>`:
         `<div class="gLimit"><b>截止到</b><div class="gPills">${r.all.map((p,i)=>btn('rpRange-'+i,genreTag(p,i),'','',pressed(i===r.rows.length-1))).join('')}</div>
         <small>${r.rows.length} / ${r.all.length} 处 · 调整后清空报告</small></div>`}
       ${failure?`<div class="alert" role="alert">${escape(failure)}</div>`:''}
       ${r.renew&&!pending&&!r.inHistory?`<div class="gLine">
         ${btn('rpRenew','重新核对本版','soft')}<small>保留批注和存疑。新标为已核对的条目需重新回查引句。</small></div>`:''}
       ${pending?`<div class="libProgress" role="status">${status}</div>`:''}
       <div class="gSpread">${reportPaper(r)}
         <section class="gNotes">
           ${r.result||r.preview?`<div class="rpQuestion">${escape(r.question)}</div>`:''}
           ${r.inHistory?reportHistory(r):r.result?reportPoint(r):r.preview?genreReview(r,pending,true):`<div class="gReview">
             <h2>带着问题读</h2>
             <textarea rows="3" data-field="rpQuestion" maxlength="160" aria-label="报告问题" placeholder="你想从这些选文中核实什么？">${escape(r.question)}</textarea>
             <p>逐项区分观察与推断，对照支持原句、限制条件和证据缺口。报告只基于当前选文，无法替你验证观点。</p>
             ${btn(r.coverage?'rpPreview':'rpRetry',r.coverage?icon('star',17)+' 预览 AI 请求':'重新核对选文','go')}
             <p class="gFoot">仅发送已确认的问题和选文。书名、批注和阅读记录留在本机。</p>
           </div>`}
         </section>
       </div>
     </div></div></div>`
 }

 function genreArt(mode){
   const gold='#ffe3a8'
   if(mode==='history')return svg('0 0 360 140',`<g stroke="var(--gInk)">
      <circle cx="175" cy="128" r="108" stroke-dasharray="2 6"/><circle cx="175" cy="128" r="101" opacity=".4"/>
      ${repeat(36,i=>`<path d="M175 29v${i%4?6:12}" transform="rotate(${i*5-90} 175 128)" opacity=".72"/>`)}
      ${repeat(15,i=>`<path d="M0 ${110+i*3}l87 -34 43 12 96 -${45-i} 55 37 19 -7 68 29" opacity="${.7-.036*i}"/>`)}
      <path d="M18 92H342M175 40v87" stroke="${gold}" stroke-width=".8"/>
      ${repeat(5,i=>`<circle cx="${55+60*i}" cy="92" r="${i===2?6:3}" fill="${gold}" stroke="none"/>`)}
      <circle cx="175" cy="92" r="12" stroke="${gold}"/></g>`)
   if(mode==='steps')return svg('0 0 360 140',`<g stroke-width=".85" stroke="var(--gInk)">
      ${repeat(17,i=>`<path d="M${i*24-192} 140l304 -140M${i*24-24} 140l-304 -140" opacity=".22"/>`)}
      ${repeat(3,i=>`<g transform="translate(${69+i*86} ${112-i*28})" stroke="${i===2?gold:'var(--gInk)'}">
       <path d="M-46 0 0 -21 46 0 0 21Z" fill="var(--gTone)"/>
       ${repeat(7,j=>`<path d="M-46 ${j*4}l46 21 46 -21" opacity="${1-.115*j}"/>`)}
       <path d="M0 -34V0" stroke-dasharray="2 4"/><circle cy="-34" r="4" fill="${gold}" stroke="none"/></g>`)}
      <path d="M69 78l86 -28 86 -28" stroke="${gold}" stroke-dasharray="2 4"/></g>`)
   if(mode==='prose')return svg('0 0 360 140',`<circle cx="178" cy="51" r="32" fill="${gold}" stroke="none"/>
     <g stroke="var(--gInk)" stroke-width=".9">${repeat(20,i=>`<path d="M0 ${64+3*i}C84 ${8+i*7} 112 ${144-i*2} 182 ${81+i*2}S295 ${18+7*i} 372 ${78+i*2}" opacity="${.68-.023*i}"/>`)}
     <path d="M0 84H360m-240 8h90" stroke="${gold}" opacity=".6"/></g>
     <path d="M75 31q14 -2 21 9 4 -15 22 -16m-76 26q9 -2 14 6 4 -10 15 -11m176 -6q10 -4 19 5 5 -14 22 -14" stroke="${gold}" stroke-width="1.7"/>`)
   return svg('0 0 360 140',`<g stroke-width=".9"><circle cx="209" cy="66" r="51" stroke="#ffdf99" opacity=".4"/>
     <circle cx="209" cy="66" r="44" stroke="#ffdf99" stroke-dasharray="1 5" opacity=".7"/>
     <circle cx="209" cy="66" r="25" stroke="none" fill="#ffe3a8"/>
     ${repeat(22,i=>`<path d="M0 ${102+i*2} Q60 ${52+i*5} 137 ${87+i*3} T288 ${70+i*3} T388 ${65+i*5}" stroke="var(--gInk)" opacity="${.3+i*.02}"/>`)}
     <g stroke="#ffe3a8" opacity=".9">
     <path d="M49 51 92 24 122 53 170 34M265 29 303 53 331 23" stroke-dasharray="2 3"/>
     ${[[49,51],[92,24],[122,53],[170,34],[265,29],[303,53],[331,23]].map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i%2?3:1.5}" fill="#ffe3a8"/>`).join('')}</g></g>`)
 }
 const genreTag=(p,i)=>'S'+(i+1)+' · '+pageRef(p)
 const genreCite=(g,ref)=>btn('gCite-'+g.refs.indexOf(ref),
   icon('quote',14)+'<span>'+escape(ref.quote)+'</span><small>'+ref.source.toUpperCase()+'</small>','gCite','',pressed(g.focus===ref))
 const genreNames=g=>[...new Set(g.items.flatMap(p=>[p.left,p.right]))]
 function genrePeople(g){
   const names=genreNames(g),who=names[g.person||0]
   const mentions=g.rows.flatMap((p,i)=>p.text.includes(who)?[i]:[])
   const related=g.items.filter(p=>[p.left,p.right].includes(who))
   return `<div class="gLine"><h2>人物谱</h2><small>${names.length} 人 · ${g.items.length} 处联系</small></div>
     <div class="gPills">${names.map((name,i)=>btn('gWho-'+i,escape(name),'','',pressed(name===who))).join('')}</div>
     <div class="gTree">
      <div class="gRoot"><b>${escape(who)}</b>${btn('gMention-'+mentions.at(-1),'最近提及 · S'+(mentions.at(-1)+1)+icon('arrow',14),'link')}</div>
      <div class="gBranches">${related.map(p=>{
        const from=p.left===who,other=from?p.right:p.left
        return `<div class="gBranch"><div>${icon(from?'forward':'back',16)}<span>${escape(p.link)}</span>
          ${btn('gWho-'+names.indexOf(other),escape(other),'soft')}</div>${genreCite(g,p.ref)}</div>`
      }).join('')}</div>
     </div>
     <small>只连选文中同句出现的名字。动作取自原句，方向由 AI 辨认，别名分开显示。</small>`
 }
 function genreHistory(g){
   const events=g.items.slice()
   const conflicts=events.filter(p=>p.against)
   const list=g.disputed?conflicts:events
   list.sort((a,b)=>(g.byYear?(a.year??Infinity)-(b.year??Infinity):0)||
     g.refs.indexOf(a.ref)-g.refs.indexOf(b.ref))
   return `<div class="gLine"><h2>事件年表</h2><small>${events.length} 处记述 · ${conflicts.length} 处异说</small></div>
    <div class="gPills">${btn('gStory','原书顺序','','',pressed(!g.byYear))}${btn('gYears','按年份排','','',pressed(!!g.byYear))}
      ${conflicts.length?btn('gDispute','只看异说','','',pressed(!!g.disputed)):''}</div>
    <p class="gHelp">${g.byYear?'仅排明确年份。同年保留原序，约数、相对时间和日期不明的记述另列。':'先后不代表因果。史料类型和异说由 AI 标记，请核对原句。'}</p>
    ${list.map((p,i)=>`${g.byYear&&p.year==null&&(!i||list[i-1].year!=null)?'<h3 class="gLoose">未参与排序</h3>':''}
     <section class="gEvent"><div class="gLine"><strong>${escape(p.when||'未注明时间')}</strong><small>${escape(p.voice)} · S${p.ref.source.slice(1)}</small></div>
       <h3>${escape(p.event)}</h3>${genreCite(g,p.ref)}
       ${p.against?`<div class="gVariant"><b>另一处记作　${escape(g.items[p.against-1].when)}</b>${genreCite(g,g.items[p.against-1].ref)}
         <small>两处说的是同一件事吗？请先辨明记载对象和纪年。</small></div>`:''}
     </section>`).join('')}`
 }
 function genreSteps(g){
   const i=g.step||0,p=g.items[i],open=!!g.revealed[i]
   return `<div class="gLine"><h2>逐步推演</h2><small>已核对 ${g.done.filter(Boolean).length} / ${g.items.length} 步</small></div>
     <div class="gPills gStepper">${g.items.map((t,j)=>btn('gStep-'+j,(g.done[j]?icon('check',15):'')+'步骤 '+two(j),'','',pressed(j===i))).join('')}</div>
     <p class="gHelp">AI 只拆解选文。代码与公式按原样展示，不会执行。</p>
     ${open?`<div class="gTask"><b>前置条件</b>${p.before?genreCite(g,p.before):'<small>选文未提供，请先核实。</small>'}</div>
      <div class="gTask"><b>本步操作</b>${genreCite(g,p.ref)}</div>`:''}
     <div class="gTry"><label for="gPrediction">${p.variable?'如果改变「'+escape(p.variable)+'」，结果会怎样？':'做完这一步，怎样判断是否成功？'}</label>
      <textarea id="gPrediction" data-field="gPrediction" rows="2" maxlength="500" placeholder="写下预测，只在本轮保留…">${escape(g.answers[i]||'')}</textarea>
      ${open?'':btn('gReveal',icon('idea',16)+' 展开验证依据','soft')}</div>
     ${open?`<div class="gTask"><b>原书验证</b>${p.after?genreCite(g,p.after):'<small>选文缺少结果或验证方法，暂时留疑。</small>'}</div>
       <div class="gLine">${p.after?btn('gDone',icon('check',15)+(g.done[i]?' 已核对':' 我已核对'),'soft','',pressed(!!g.done[i])):'<small>还需补充依据</small>'}
       ${i+1<g.items.length?btn('gStep-'+(i+1),'推演下一步 '+icon('forward',16),'link'):''}</div>`:''}`
 }
 function genreProse(g){
   const pairs=g.items,index=g.pair||0,item=pairs[index]
   const invite={
     '意象':'把这两个词对换，原来的画面还成立吗？',
     '节奏':'把两句连起来默读一遍，在哪个字后停得更久？',
     '视角':'沿着两处词语移动视线。你在看谁，又从哪里看？'
   }
   const line=(ref,word,i)=>{
     const row=g.rows[Number(ref.source.slice(1))-1]
     const text=g.whole?row.text:ref.quote
     const start=(g.whole?ref.anchor.start-row.anchor.start:0)+Array.from(ref.quote.slice(0,ref.quote.indexOf(word))).length
     const body=g.bare?escape(text):highlight({text},{start,end:start+Array.from(word).length})
     return `<section><div class="gLine"><small>${i?'乙':'甲'}　·　${pageRef(row)}</small>
       ${btn('gCite-'+g.refs.indexOf(ref),ref.source.toUpperCase()+icon('arrow',14),'link','核对选文 '+ref.source.toUpperCase())}</div>
       <p>${body}</p></section>`
   }
   return `<div class="gLine"><h2>两处回声</h2><div class="gPills">
     ${btn('gWhole',g.whole?'只看两句':'展开选段','','',pressed(!!g.whole))}
     ${btn('gBare',g.bare?'点亮词句':'素读','','',pressed(!!g.bare))}</div></div>
     <div class="gPills">${pairs.map((p,i)=>btn('gPair-'+i,two(i)+' · '+(g.bare?'对读':escape(p.angle)),'','',pressed(index===i))).join('')}</div>
     <div class="gDiptych">${line(item.first,item.a,0)}${line(item.second,item.b,1)}</div>
     ${g.bare?'<small>暂时收起 AI 提示。试着找出两句之间的联系。</small>':
       `<div class="gEcho"><small>${icon('star',16)} AI 的一种读法</small><h3>${escape(item.turn)}</h3>
        <p>从「${escape(item.a)}」读到「${escape(item.b)}」。${invite[item.angle]}</p></div>`}`
 }
 function genreNotebook(g){
   const mode=genres[g.mode]
   if(g.items?.length&&g.mode==='history')return genreHistory(g)
   if(g.items?.length&&g.mode==='steps')return genreSteps(g)
   if(g.items?.length&&g.mode==='prose')return genreProse(g)
   if(g.items?.length)return genrePeople(g)
   return `<div class="gBlank"><div class="gGlyph">${icon(g.items?'idea':'map',32)}</div>
    <h2>${g.items?'选文还需要更多线索':mode.lead}</h2><p>${mode.hint}</p>
    <small>选好范围后预览 AI 请求，确认后才分析。<br>也可以只在选文中查找原文。</small></div>`
 }
 const hasPredictions=g=>!!g?.answers?.some(t=>t.trim())
 function genrePaper(g){
   if(!g.preview&&g.mode==='steps'&&g.items?.length&&!g.revealed[g.step]){
     const step=g.items[g.step]
     return `<section class="gPaper gVeil"><small>${icon('shield',15)} 推演中 · 已收起全文</small>
       <h2>步骤 ${two(g.step)}</h2>
       ${step.before?'':'<p class="gHelp">选文未列出前置条件，请先核实。</p>'}
       ${[step.before,step.ref].filter(Boolean).map(ref=>`<section class="gText ${ref===g.focus?'gLit':''}">
        <small>${ref===step.ref?'本步操作':'前置条件'}　·　${ref.source.toUpperCase()}　${pageRef(g.rows[Number(ref.source.slice(1))-1])}</small>
        <p>${ref===g.focus?'<mark>'+escape(ref.quote)+'</mark>':escape(ref.quote)}</p></section>`).join('')}
       <p class="gHelp">展开验证后可对照本轮全部原文。</p></section>`
   }
   const term=g.term||''
   return `<section class="gPaper"><div class="gLine"><h2>选文</h2><small>${g.rows.length} 处 · ${rowLength(g.rows)} 字</small></div>
    <div class="gSearch"><input data-field="gTerm" type="search" aria-label="在选文中查找" maxlength="60" placeholder="仅在选文中查找" value="${escape(g.query||'')}">
     ${btn('gFind',icon('search',16)+' 本机查找','soft')}${term?btn('gClear',icon('close',15),'link','清除查找'):''}</div>
    ${term?`<small>包含「${escape(term)}」的选文共 ${g.rows.filter(p=>p.text.includes(term)).length} 处</small>`:''}
    ${g.rows.map((p,i)=>{
      if(term&&!p.text.includes(term))return ''
      const a=g.focus?.source==='s'+(i+1)?g.focus.anchor:null
      const body=a?highlight(p,{start:a.start-p.anchor.start,end:a.end-p.anchor.start}):term?
        p.text.split(term).map(escape).join('<mark>'+escape(term)+'</mark>'):escape(p.text)
      return `<section class="gText ${a?'gLit':''}"><small>S${i+1}　${pageRef(p)} · 第 ${p.anchor.start+1}–${p.anchor.end} 字</small><p>${body}</p></section>`
    }).join('')}</section>`
 }
 function genreReview(g,pending,report=false){
   const p=g.preview,r=p.runtime
   return `<section class="gReview">
     <div class="gLine"><h2>发送前核对</h2>${pending?'':btn(report?'rpEdit':'gEdit','调整范围','link')}</div>
     <p>仅附本轮${report?'问题与':''}选文。书名、划线想法、查找词和历史留在本机。服务可能保留发送内容。</p>
     <div class="gModel"><b>${escape(modelName(r))}</b>　${[r.backend,r.provider,r.host].filter(Boolean).map(escape).join(' · ')}</div>
     <details><summary>查看请求正文与系统指令</summary><pre>${escape(p.prompt)}</pre><pre>${escape(p.instructions||'未取得系统指令')}</pre></details>
     ${pending?'':p.ticket&&r.configured?btn(report?'rpGenerate':'gGenerate',icon('star',17)+(offline(r)?' 演示生成':' 确认发送并生成'),'go'):
       `<p role="alert">${escape(r.error||'模型未配置，请返回检查选文。')}</p>`}
    </section>`
 }
 function genreDesk(g,pending,failure){
   const mode=genres[g.mode],end=g.rows.at(-1)
   const needPair=g.mode==='prose'&&new Set(g.rows.map(p=>p.text.trim())).size<2
   const choices=g.positions.map((label,i)=>btn('gLimit-'+i,label,'','',pressed(i===g.rows.length-1))).join('')
   return `<div class="desk lib studyDesk gDesk" style="--gTone:${mode.tone};--gInk:${mode.ink}">
    <header class="libBar">${btn('gBack',icon('back',16)+' 返回原书','link')}<strong>AI 研读室</strong>
      <small>${icon('shield',15)} ${g.items?g.demo?'离线示例':'AI 生成 · 待核':'仅本次研读'}</small></header>
    <div class="libBody"><div class="gPage">
      <nav class="gTabs" aria-label="选择读法">${Object.entries(genres).map(([id,t],i)=>btn('gMode-'+id,
       `<small>${two(i)}　${t.kind}</small><b>${t.title}</b>`,'','',pressed(g.mode===id))).join('')}</nav>
      <section class="gHero">${genreArt(g.mode)}<div><h1>${mode.title}</h1><p>${mode.intro}</p></div>
       ${pending?btn('cancel','停止等待','soft'):g.preview?btn('gEdit','返回选文','soft'):
         btn('gPreview',icon('star',18)+(needPair?' 需两处选文':' 预览 AI 请求'),'soft','',end&&!needPair?'':'disabled')}</section>
      <div class="gLimit"><b>${icon('shield',16)} 防剧透 · 读到</b><div class="gPills">${choices}</div>
       <small>${end?'已含 '+g.rows.length+' / '+g.positions.length+' 处，至第 '+end.anchor.end+' 字':'超出上次上限，请指定位置'} · 调整后清空分析</small></div>
      ${failure?`<div class="alert" role="alert">${escape(failure)}</div>`:''}
      ${pending?`<div class="libProgress" role="status">${pending==='bookGenreGenerate'?'AI 正在'+mode.action+'。停止等待无法撤回已发请求。':'核对选文与模型中…'}</div>`:''}
      <div class="gSpread ${g.mode==='prose'&&g.items?.length&&!g.preview?'gVerse':''}">${genrePaper(g)}<section class="gNotes">${g.preview?genreReview(g,pending):genreNotebook(g)}</section></div>
      <p class="gFoot">上限仅在研读室内生效。返回原书将恢复完整阅读界面。模型可能带有先验知识，谨慎防剧透时请用本机查找。</p>
    </div></div></div>`
 }

 const fly=typeof FireflyBooks==='function'?FireflyBooks({btn,icon,escape,repeat,pressed,formats,material}):null
 const inStudy=l=>fly&&!l.offline&&document.documentElement.dataset.helix!==undefined
 function localDesk(l,pending,failure){
   const w=l.read
   const sub=w||l.form||l.preview||l.removal||l.backups
   if(!sub&&inStudy(l))return fly.shelf(l,libraryCards(l),pending,failure)
   const body=w?localReader(l,pending,failure):l.backups?backups(l):l.removal?deletion(l):l.preview?inspectImport(l):l.form?intake(l):catalogue(l)
   return `<div class="desk lib${w?' ff-reader':''}" data-paper="${w?.type?.paper||0}">
    <header class="libBar">${btn(sub?'backShelf':'exitLibrary',icon('back',16)+(l.away?' 返回路线':sub?' 书库':' 返回共读'),'link')}
     ${w?`${btn('toc',icon('list',17)+' 目录','pane miniToc','',pressed(w.toc))}<strong>${escape(w.book.title)}</strong>
       ${pageTools(w)}
       ${!l.offline&&!w.review?btn(l.backToJournal?'jReturn':'journal',icon('note',16)+'<span>'+(l.backToJournal?'返回研读':'研读')+'</span>','pane jShort',l.backToJournal?'返回研读':'研读成果'):''}
       ${w.atlas&&!w.review?btn(w.view==='map'?'source':'map',w.view==='map'?'读材料':'返回地图','soft'):''}
       ${w.review?'':btn('panel',icon('star',16)+(w.panel?' 读材料':w.view==='map'?' 伴读解析':' AI 共读 · '+materialRows(w).length),'ask miniPanel')}`:
       `<strong>${l.practice?'练习区':'正式区'}　/　书籍阅读</strong>${!sub&&!l.offline?trailButton()+journalButton()+dispatchButton()+btn('backups',icon('shield',16)+' 备份与恢复','soft'):'<small>'+(l.offline?'离线示例':'本机试用')+'</small>'}`}
    </header>
    ${w?.font?typePanel(w,l):''}
    ${failure&&!w?.review?`<div class="alert" role="alert">${escape(failure)} ${btn('dismissError','知道了','link')}</div>`:''}
    ${pending&&!w?.review?'<div role="status" class="libProgress">正在本机核对…</div>':''}
    ${w?body:`<div class="libBody">${body}</div>`}${w&&!w.review&&w.view==='source'?penTools(w):''}</div>`
 }


 function mount({host,practice,signal,components,request,collectReading,offlineFile=false,startLibrary=false,startInk=false}){
   if(signal.aborted)return
   const shell=document.createElement('div')
   const root=shell.attachShadow({mode:'open'})
   host.replaceChildren(shell)
   // Only the last action on the live mount may change the reading session.
   let s,serial=0,pending='',failure='',review=null
   // Keep imported books outside the resumable shop exercise. A fresh mount
   // never inherits text, model tickets or selected paragraphs from another zone.
   let local=null
   const filters={term:'',state:'',format:'',order:'recent',grid:true,scroll:0}
   const unsavedMap=w=>!!w?.atlas?.saveKey
   const replaceMap=w=>!unsavedMap(w)||window.confirm('共读地图还没有保存。继续会丢失这张地图，确定继续？')
   const changedThought=c=>c?.edit&&c.draft!==c.thought
   const changedForm=()=>local?.form&&local.formEdited
   const changedPractice=()=>s&&(unsavedMap(s)||Object.values(s.drafts).some(t=>t.trim())||
     s.lesson?.edited||[...s.exercises.values()].some(l=>l.edited))
   function closeState(){
     if(signal.aborted)return 'ready'
     const w=local?.read
     commitScroll(w)
     if(positionRequests.size||rpWriting(pending)||['bookLetterSend','bookLetterWithdraw','bookRouteUpdate','bookOutcomeEdit','bookRecallPlan','bookOutcomeExport'].includes(pending)||/^(book(Backup|Restore|Import|Archive|Delete)|book\w+(Save|Remove))$/.test(pending))return 'saving'
     return rpDirty(local?.report)||hasPredictions(local?.genre)||local?.dispatch?.dirty||local?.trail?.table?.dirty||local?.trail?.table?.ask.trim()||local?.trail?.duo?.dirty||local?.trail?.dirty||local?.away?.dirty||local?.journal?.dirty||changedForm()||changedThought(w?.clip)||unsavedMap(w)||changedPractice()?'draft':'ready'
   }
   signal.addEventListener('abort',()=>local?.read?.resize?.disconnect(),{once:true})
   window.addEventListener?.('beforeunload',event=>{
     if(closeState()!=='ready'){event.preventDefault();event.returnValue=''}
   },{signal})
   function drawLocal(style,focus){
     if(local.report)return drawReport(style,focus)
     if(local.listen)return drawListen(style)
     if(local.genre)return drawGenre(style,focus)
     if(local.dispatch)return drawDispatch(style,focus)
     if(local.trail?.table)return drawTable(style,focus)
     if(local.trail?.duo)return drawDuo(style,focus)
     if(local.trail)return drawTrail(style,focus)
     if(local.journal)return drawJournal(style,focus)
     if(local.read?.clip?.edit&&host.clientWidth<=850)local.read.panel=true
     const main=root.querySelector('main'),side=root.querySelector('.right')
     const keep=!focus||focus==='term'||focus==='indexPanel'||focus==='font'||focus==='paint'||focus==='thoughtField'||focus==='question'||focus.startsWith('mark-')||focus==='panel'||focus==='doubt'||focus.startsWith('point-')
     const enteringMap=local.read?.view==='map'&&!local.read.review&&!main?.querySelector('.live')
     const scroll=keep&&!enteringMap?main?.scrollTop:0
     const scrollSide=keep&&!enteringMap&&!focus?.startsWith('point-')?side?.scrollTop:0
     const railScroll=root.querySelector('.pdfRail')?.scrollTop
     const horizontal=main?.scrollLeft
     const scrollForm=root.querySelector('.libBody')?.scrollTop
     const pageY=window.scrollY
     wiring.disconnect()
     root.innerHTML=style+localDesk(local,pending,failure)
     const w=local.read
     if(w)followScroll(w)
     if(isPdf(w)){
       w.resize?.disconnect()
       wirePdf(w,root.querySelector('main'))
       const rail=root.querySelector('.pdfRail')
       if(rail)rail.scrollTop=railScroll||0
     }
     if(w&&scroll)root.querySelector('main').scrollTop=scroll
     if(isPdf(w)&&keep&&horizontal&&!enteringMap)root.querySelector('main').scrollLeft=horizontal
     if(w&&scrollSide&&focus!=='term')root.querySelector('.right').scrollTop=scrollSide
     if(!focus&&scrollForm&&root.querySelector('.libBody'))root.querySelector('.libBody').scrollTop=scrollForm
     if(root.querySelector('.stacks'))root.querySelector('.libBody').scrollTop=filters.scroll
     if(pending)root.querySelectorAll?.('button:not([data-do=cancel]), input, textarea, select').forEach(el=>el.disabled=true)
     const box=root.querySelector('.constellation')
     if(box&&w?.atlas){connect(box,w.atlas);wiring.observe(box)}
     if(w?.clip?.tools&&root.querySelector('main')){
       floatingTools(w)
       root.querySelector('main').onscroll=()=>floatingTools(w)
     }
     if(focus==='term'){const term=root.querySelector('[data-field=term]');term?.focus();term?.select()}
     else if(focus==='thoughtField')root.querySelector('[data-field=thought]')?.focus()
     else if(focus==='position'){
       const clip=isPdf(w)&&w.clip?.kind!=='pageNote'&&w.clip?.anchors
       const target=isPdf(w)&&root.querySelector('.foundPdf,.pdfText mark')||clip&&root.querySelector('#line'+clip[0].page+' .inUse')
       if(target){
         target.scrollIntoView({block:'center',inline:'nearest'})
         // Keep both ends of a short selection in view across a page break.
         if(clip?.length>1){
           const nodes=root.querySelectorAll('#line'+clip.at(-1).page+' .inUse')
           const area=root.querySelector('main'),bounds=area.getBoundingClientRect()
           const top=target.getBoundingClientRect().top,bottom=nodes[nodes.length-1]?.getBoundingClientRect().bottom
           if(bottom-top<bounds.height-20)area.scrollTop+=(top+bottom-bounds.top-bounds.bottom)/2
         }
       }else root.querySelector('#line'+w.source)?.scrollIntoView({block:isPdf(w)?'start':'center',inline:'nearest'})
       if(isPdf(w))q('sheet-'+w.source)?.scrollIntoView({block:'nearest'})
     }
     else if(focus==='question')root.querySelector('#readerQuestion')?.focus()
     else if(focus)q(focus)?.focus({preventScroll:true})
     // Center citations inside the reader without moving its toolbar under the desktop header.
     if(w&&inStudy(local)&&window.scrollY!==pageY)window.scrollTo(0,pageY)
   }

   function pdfTurn(w,i){
     if(!rowAt(w,i)||w.review)return
     w.source=i;w.view='source';w.panel=false;w.toc=false;w.showMarks=false;w.clip=null
     w.showResults=false;w.highlight=null;w.peek=false
     remember(w,i);draw('position')
   }
   function pageNote(w,i){
     const note=w.book.marks.find(m=>m.kind==='pageNote'&&m.anchors[0].page===i)
     w.clip={kind:'pageNote',color:'amber',anchors:[rowAt(w,i).anchor],thought:'',...note,
       draft:note?.thought||'',edit:!note}
     w.source=i;w.highlight=null;w.showMarks=w.showResults=w.focus=w.toc=false
     w.panel=host.clientWidth<=850
   }
   function refreshPages(w,main){
     if(!main||w.proof||local?.dispatch||local?.journal||local?.trail||local?.read!==w||signal.aborted||!main.isConnected)return
     const viewport=main.getBoundingClientRect()
     if(!viewport.height)return
     const pages=[]
     for(const face of main.querySelectorAll('[data-face]')){
       const i=Number(face.dataset.face),r=face.getBoundingClientRect()
       const status=face.querySelector('.pageLoad')
       if(r.bottom<viewport.top-200||r.top>viewport.bottom+200){
         if(status.hidden&&!w.images.has(i)){
           face.querySelector('img').src=sheetAt(w,i).thumb
           status.hidden=false
         }
         continue
       }
       if(status.hidden)continue
       if(w.images.has(i)){
         face.querySelector('img').src=w.images.get(i)
         status.hidden=true
       }else if(w.failedPages.has(i)){
         status.innerHTML=btn('retryPdf-'+i,'重新载入原页','soft')
       }else pages.push(i)
     }
     if(w.painting||!pages.length)return
     const {book,version,rev:editionRev}=w.book.item
     const batch=pages.slice(0,2)
     w.painting=true
     request('bookPdfRender',{scene:'read',book,version,editionRev,pages:batch},practice).then(data=>{
       if(signal.aborted||local?.read!==w)return
       check(data.book===book&&data.version===version&&data.editionRev===editionRev)
       for(const n of batch){
         check(validPlate(data.images[n]))
         w.images.set(n,data.images[n])
         if(w.images.size>8)w.images.delete(w.images.keys().next().value)
       }
     }).catch(()=>batch.forEach(n=>w.failedPages.add(n))).finally(()=>{
       w.painting=false
       if(!signal.aborted&&local?.read===w)refreshPages(w,root.querySelector('main'))
     })
   }
   function pdfGesture(w,main,e){
     const face=e.target.closest('[data-face]')
     if(!face||pending||e.button!==0||w.clip?.edit||e.target.closest('button')||e.pointerType==='touch')return
     const start=Number(face.dataset.face)
     if(!w.images.has(start))return
     const hit=(el,x,y,strict)=>{
       const rect=el.getBoundingClientRect()
       return pdfPoint(sheetAt(w,Number(el.dataset.face)),(x-rect.left)/rect.width,(y-rect.top)/rect.height,strict)
     }
     const from=hit(face,e.clientX,e.clientY,true)
     if(from===null)return
     e.preventDefault()
     main.setPointerCapture(e.pointerId)
     let last=e,frame=0,drag=false,spans=[],gap=false
     const faces=Array.from(main.querySelectorAll('[data-face]'))
     const update=()=>{
       if(!main.isConnected||signal.aborted)return
       const rect=main.getBoundingClientRect(),y=last.clientY,x=last.clientX
       let point=face,distance=Infinity
       for(const el of faces){
         const r=el.getBoundingClientRect(),d=Math.max(0,y-r.bottom,r.top-y)
         if(d<distance){point=el;distance=d}
       }
       const end=Number(point.dataset.face),to=hit(point,x,y,false)
       gap=faces.slice(Math.min(start,end)-1,Math.max(start,end)).some(el=>{
         const i=Number(el.dataset.face)
         return !sheetAt(w,i).runs.length||!w.images.has(i)
       })
       spans=to===null||gap?[]:linesForSelection(w,start,from,end,to)
       for(const el of faces){
         const i=Number(el.dataset.face)
         el.querySelector('.dragInk').innerHTML=pdfBox(sheetAt(w,i),spans.find(a=>a.page===i),'inUse')
       }
       const delta=y>rect.bottom-32?12:y<rect.top+32?-12:0
       if(delta&&drag){
         const before=main.scrollTop
         main.scrollTop+=delta
         if(before!==main.scrollTop)frame=requestAnimationFrame(update)
       }
     }
     main.onpointermove=event=>{
       if(event.pointerId!==e.pointerId)return
       last=event
       if(Math.hypot(last.clientX-e.clientX,last.clientY-e.clientY)>3)drag=true
       if(drag){cancelAnimationFrame(frame);frame=requestAnimationFrame(update)}
     }
     main.onlostpointercapture=main.onpointercancel=main.onpointerup=event=>{
       if(event.pointerId!==e.pointerId)return
       main.onpointermove=main.onpointerup=main.onpointercancel=main.onlostpointercapture=null
       cancelAnimationFrame(frame)
       if(!main.isConnected||signal.aborted||local?.read!==w)return
       if(event.type!=='pointerup'){draw();return}
       if(!drag){
         const mark=e.target.closest('[data-pdf-ink]')
         if(mark)localAction('ink-'+mark.dataset.pdfInk)
         return
       }
       drag=false;last=event;update()
       commitScroll(w);invalidate()
       if(gap)failure='选区含未加载或没有文字的页面，请核对后分开选择。'
       else if(spans.length)showClip(w,spans,true)
       draw()
     }
   }
   function wirePdf(w,main){
     if(!main||w.view!=='source'||w.review)return
     const intent=()=>refreshPages(w,main)
     main.addEventListener('scroll',intent,{passive:true})
     main.addEventListener('pointerdown',e=>pdfGesture(w,main,e))
     if(typeof requestAnimationFrame==='function')requestAnimationFrame(intent)
     if(w.proof)return
     // Re-evaluate when a narrow window switches from the companion back to the document.
     const resize=new ResizeObserver(intent)
     resize.observe(main)
     w.resize=resize
   }

   function localShelf(refresh=false,journals=false){
     local?.read?.resize?.disconnect()
     const archive=local?.archive||false,items=local?.items||[]
     local={practice,offline:offlineFile,archive,items,filters,positions:local?.positions||{}}
     if(refresh)return send('bookLibrary',{},data=>{
       check(Array.isArray(data.items))
       local.items=data.items
       local.dueCount=data.dueCount||0
       const seen=local.positions
       local.positions=data.positions||{}
       for(const [key,p] of Object.entries(seen))if(local.items.some(i=>i.version===key)&&p.rev>(local.positions[key]?.rev||0))local.positions[key]=p
       if(journals==='dispatch'){dispatchStart('dispatch');return}
       if(journals==='routes'){trailStart();return}
       if(journals){journalList();return}
       return offlineFile?'example':'add'
     })
     draw(offlineFile?'example':'add')
   }
   function updateEdition(item){
     const i=local.items.findIndex(t=>t.version===item.version)
     if(i<0)local.items.unshift(item)
     else local.items[i]=item
   }
   const address=({book,version,chapter})=>({book,version,chapter})
   function readLocal(item,chapter,move){
     const prior=local.read
     const keep=isEpub(prior)&&prior.book.version===item.version&&!move?.record
     if((!keep||move?.include)&&!replaceMap(prior))return draw()
     const resume=!chapter&&local.positions[item.version]
     chapter=chapter||resume?.anchor.chapter||'c1'
     const wasFocused=!!local.read?.focus
     const key={book:item.book,version:item.version,chapter}
     return send('bookOpen',{...key,history:true},data=>{
       const book=readChapter(data,key)
       if(move?.target){
         const t=move.target
         if(book.item.rev!==t.editionRev||book.item.archived)throw Error('书籍版本已变化，请重新搜索。')
         if(t.id){
           move.mark=book.marks?.find(m=>m.id===t.id&&m.rev===t.rev&&m.chapter===chapter)
           if(!move.mark)throw Error('阅读想法已变化，请重新搜索。')
         }
       }
       const w=makeSession(book)
       w.journals=!offlineFile
       if(move?.results)check(book.item.rev===item.rev)
       w.finder=prior?.book.version===book.version&&prior.book.item.rev===book.item.rev?
         prior.finder:{term:'',aliases:'',expand:false,until:null,results:null}
       w.onTrail=!!(move?.trail||local.away)
       book.marks??=[]
       book.maps??=[]
       const id=move?.resume||(resume&&book.progress?.ordinal)||1
       Object.assign(w,{view:'source',source:id,readAt:id,question:'',picked:[],parts:{},type:typePrefs,focus:wasFocused,
         peek:!!(move?.mark||move?.anchor||move?.status),moved:move?.status})
       if(book.progress&&!(local.positions[book.version]?.rev>book.progress.rev))local.positions[book.version]=book.progress
       if(isPdf(w)){
         check(book.sheets?.length===book.paragraphs.length&&book.sheets.every((s,i)=>
           validPlate(s.thumb)&&s.width>0&&s.height>0&&[0,90,180,270].includes(s.rotation)&&book.paragraphs[i].anchor.page===i+1))
         Object.assign(w,{zoom:100,images:new Map(),failedPages:new Set(),
           plates:Object.fromEntries(book.sheets.map((s,i)=>[i+1,s.thumb]))})
       }
       if(keep){
         check(prior.book.item.rev===book.item.rev)
         setMaterials(w,materialRows(prior))
         Object.assign(w,{question:prior.question,atlas:prior.atlas,list:prior.list,suggested:prior.suggested})
       }
       if(isEpub(w)){
         w.plates={}
         if(keep)for(const p of materialRows(w)){
           const k=p.anchor.chapter
           if(prior.plates?.[k])w.plates[k]=prior.plates[k]
         }
         const plate=book.layout.find(block=>block.role==='image')
         if(plate)w.plates[book.chapter]=plate.src
       }
       if(move?.record){
         w.peek=true
         restoreMap(w,move.record)
       }
       if(move?.mark)openSaved(w,move.mark)
       if(offlineFile&&move?.demoInk){
         const row=rowAt(w,4),text='今天的潮水来得比昨天晚'
         const start=row.text.indexOf(text)
         if(start>=0)showClip(w,[{...row.anchor,start,end:start+text.length}],true)
       }
       if(move?.anchor){
         const row=rowAt(w,move.ordinal)
         check(matches(row,move.anchor,move.text))
         w.source=move.ordinal;w.highlight=move.anchor
       }
       if(move?.results)afterHit(w,move)
       updateEdition(data.item)
       prior?.resize?.disconnect()
       local={...local,form:null,binary:null,preview:null,read:w,archive:false}
       if(move?.trail){
         move.trail.origin=prior
         local.away=move.trail
         delete local.trail
       }
       if(!w.peek&&!move?.resume)remember(w,id)
       return move?.anchor||move?.mark||move?.demoInk||id!==1?'position':'toc'
     })
   }
   function switchVersion(target){
     const w=local.read,row=rowAt(w,w.source)
     const anchor=w.highlight?.block===row.anchor.block?w.highlight:row.anchor
     if(!row.text)return readLocal(target,'c1',{status:'manual'})
     const text=Array.from(row.text).slice(anchor.start,anchor.end).join('')
     return send('bookRelocate',{...address(w.book),anchor,target:target.version},data=>{
       check(data.status==='unique'||data.status==='manual')
       readLocal(target,data.anchor?.chapter,{...data,text})
     })
   }
   function archiveEdition(item,open=false){
     return send('bookArchive',{...stateRef(item),archived:!item.archived},data=>{
       updateEdition(data.item)
       if(open)readLocal(data.item)
       else localShelf(inStudy(local))
     })
   }
   function parseImport(commit=false){
     const data={...local.form}
     if(['epub','pdf'].includes(data.format)){
       if(!local.binary||local.binary.format!==data.format){failure='请先选择 '+formats[data.format]+' 文件或使用样书。';return draw()}
       data.text=local.binary.text
     }
     if(!paper(data.format)){delete data.heading;delete data.page}
     if(!data.synthetic){failure='请先确认本次只使用合成材料。';return draw()}
     if(commit)data.confirmation=local.preview.confirmation
     return send(commit?'bookImport':'bookImportPreview',data,result=>{
       if(commit&&result.item){
         updateEdition(result.item)
         local.form=null;local.preview=null
         readLocal(result.item)
       }else{
         check(result.duplicate||result.item&&result.confirmation)
         local.preview=result
         return result.duplicate?'reuse':'import'
       }
     })
   }
   function acceptFile(data,text,name,sample=false){
     const f=local.form,format=f.format
     check((format==='pdf'?data.pages:data.headings?.length)&&typeof text==='string')
     local.binary={...data,name,text,format}
     local.formEdited=!sample
     if(!f.book)f.title=data.title||Array.from(name.replace(/\.[^.]+$/,'')).slice(0,100).join('')
     f.author=data.author
     if(!f.edition)f.edition=sample?'插图试读版':'电子版'
     if(sample){
       f.synthetic=true
       parseImport()
       return
     }
     return 'inspectImport'
   }
   async function readFile(file){
     if(!file||!local.form||pending||offlineFile)return
     const format=local.form.format,binary=['epub','pdf'].includes(format)
     if(!binary&&changedForm()&&local.form.text&&!window.confirm('用文件内容替换已输入的正文？'))return
     const token=++serial
     try{
       if(binary){
         if(!file.name.toLowerCase().endsWith('.'+format)||file.size>352*1024)throw Error('请选择 352 KiB 以内的 '+formats[format]+' 文件。')
         const bytes=new Uint8Array(await file.arrayBuffer())
         if(token!==serial||signal.aborted)return
         let raw=''
         for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192))
         const text=btoa(raw)
         return send(format==='pdf'?'bookPdfInspect':'bookEpubInspect',{text},data=>acceptFile(data,text,file.name))
       }
       if(!/\.(txt|md|markdown)$/i.test(file.name)||file.size>224*1024)throw Error('请选择 224 KiB 以内的 TXT 或 Markdown 文件。')
       const bytes=await file.arrayBuffer()
       if(token!==serial||signal.aborted)return
       const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
       if(!text.trim()||text.includes('\0'))throw Error('没有可读文本，请检查文件。')
       const f=local.form
       local.formEdited=true
       f.text=text;f.format=/\.txt$/i.test(file.name)?'txt':'md'
       if(!f.title)f.title=Array.from(file.name.replace(/\.[^.]+$/,'')).slice(0,100).join('')
       failure=''
     }catch(e){
       if(token!==serial||signal.aborted)return
       failure=e instanceof TypeError?'无法读取 UTF-8 文本，请检查文件编码。':e.message
     }
     draw()
   }
   function bookPayload(w,rows=w.book.paragraphs){
     return {...address(w.book),revision:w.book.revision,scope:rows.map(p=>p.anchor.block)}
   }
   function checkLocal(w,result){
     check(sameEdition(result,w.book)&&result.revision===w.book.revision)
   }
   function goLine(w,id,anchor=rowAt(w,id).anchor){
     return send('bookLocate',{...bookPayload(w),anchor},result=>{
       check(result.ordinal===id&&matches(rowAt(w,id),result.anchor,result.text)&&
         result.anchor.start===anchor.start&&result.anchor.end===anchor.end)
       if(isPdf(w)&&w.view==='map')w.proof=false
       w.peek=true;w.source=id;w.highlight=result.anchor;w.view='source';w.panel=false;w.toc=false;w.moved=null
       return 'position'
     })
   }
   const searchKey=w=>({book:w.book.book,version:w.book.version,editionRev:w.book.item.rev})
   function indexState(w,s){
     const key=searchKey(w)
     check(s?.book===key.book&&s.version===key.version&&s.editionRev===key.editionRev&&
       s.total===w.book.item.sectionCount&&Number.isInteger(s.done)&&s.done>=0&&s.done<=s.total&&
       ['empty','partial','repair','ready'].includes(s.state))
     return s
   }
   function showIndex(w,key){
     const f=w.finder
     if(key==='indexPanel'&&(f.manage||f.building)){
       f.manage=!f.manage;return draw('indexPanel')
     }
     if(f.building)return
     if(key==='clearIndex'&&!window.confirm('清除本版的本机索引？原书和阅读记录都会保留。'))return
     return send(key==='clearIndex'?'bookIndexClear':'bookIndexStatus',searchKey(w),data=>{
       f.index=indexState(w,data)
       f.manage=true;f.error=''
       return 'indexPanel'
     })
   }
   async function buildIndex(w){
     const f=w.finder
     if(f.building||!f.index||f.index.state==='ready')return
     f.building=true;f.paused=false;f.error=''
     // Building must not invalidate a simultaneous lookup or capture its input focus.
     const active=()=>!signal.aborted&&local?.read===w&&w.showResults&&!local.genre&&!local.journal&&!local.trail
     const paint=()=>{
       const el=active()&&root.querySelector('.findIndex')
       if(el){
         const hadFocus=el.contains(root.activeElement)
         el.innerHTML=indexPanel(f)
         if(hadFocus)q(f.building&&f.manage&&!f.paused?'pauseIndex':'indexPanel')?.focus({preventScroll:true})
       }
     }
     try{
       while(active()&&!f.paused&&f.index.state!=='ready'){
         paint()
         const done=f.index.done
         const data=await request('bookIndexBuild',{scene:'read',...searchKey(w)},practice)
         if(signal.aborted)return
         check(indexState(w,data).done>done||data.state==='ready')
         f.index=data
       }
     }catch(error){
       f.error=error.message||'建立中断，可以重新核对进度。'
     }finally{
       f.building=false;paint()
     }
   }
   function toggleFinder(w){
     const f=w.finder
     w.showResults=!w.showResults
     if(w.showResults){
       const id=(w.peek||w.picked.includes(w.source))?w.source:w.readAt
       const spot=w.clip?.anchors?.at(-1)||w.highlight||w.parts[id]||rowAt(w,id)?.anchor
       f.spot=spot?.end?spot:null
     }else f.paused=true
     w.clip=null;w.showMarks=false;w.focus=false;w.toc=false
     w.panel=w.showResults&&host.clientWidth<=850
     return draw(w.showResults?'term':'fullText')
   }
   function refineSearch(w,key){
     const f=w.finder
     if(key==='limitFind'||key==='updateLimit'){
       const end=key==='limitFind'&&f.until?null:f.spot
       if(!end&&key==='updateLimit')return
       f.until=end
       if(inStudy(local))resetHits(w)
       if(end&&w.highlight&&!withinSearch(w.highlight,end))w.highlight=null
     }else f.expand=key==='expandFind'
     f.results=null
     return draw('term')
   }
   function searchBook(w,offset){
     const f=w.finder,term=f.term.trim(),until=f.until
     if(!term){failure='请输入要查找的词句。';return draw('term')}
     const mode=f.expand?'expand':'exact'
     const input=f.aliases
     const aliases=f.expand?input.split(/[,，、]/u).map(x=>x.trim()).filter(Boolean):[]
     const payload={...searchKey(w),term,offset,mode,aliases,...(until?{until}:{})}
     const index=f.index
     f.results=null
     return send('bookFullSearch',payload,data=>{
       check(data.book===payload.book&&data.version===payload.version&&data.term===term&&data.offset===offset&&
         Array.isArray(data.hits)&&data.hits.length<=20&&Number.isInteger(data.total)&&data.total>=data.hits.length&&
         (until?sameSpan(data.until,until):!data.until)&&(data.mode===mode||!data.mode&&mode==='exact'))
       if(data.counts){
         const size=until?chapterNo(until):isPdf(w)?w.book.paragraphs.length:w.book.contents.length
         check(Array.isArray(data.counts)&&data.counts.length===size&&
           data.counts.every(n=>Number.isInteger(n)&&n>=0)&&data.counts.reduce((a,b)=>a+b,0)===data.total)
       }
       if(data.index&&index===f.index&&!f.building)f.index=indexState(w,data.index)
       for(const h of data.hits){
         const a=h.anchor,word=h.word||term
         check(a.book===data.book&&a.version===data.version&&a.block==='p'+h.ordinal&&withinSearch(a,until)&&
           Array.from(word).length===a.end-a.start&&(f.expand||word===term))
         if(h.excerpt){
           const x=h.excerpt
           check(x.start>=0&&x.start<=a.start&&x.end>=a.end&&x.end-x.start===Array.from(x.text).length&&
             withinSearch({...a,end:x.end},until)&&Array.from(x.text).slice(a.start-x.start,a.end-x.start).join('')===word)
         }
       }
       if(f.term.trim()!==term||input!==f.aliases||f.until!==until||f.expand!==(mode==='expand'))return
       f.results=data
       return 'term'
     })
   }
   function openHit(w,index,cmd){
     const f=w.finder,result=f.results,h=result?.hits[index]
     if(!h||!withinSearch(h.anchor,f.until)||cmd==='useHit'&&f.until)return
     const include=cmd!=='hit',quote=cmd==='quoteHit'?h.excerpt:null
     if(cmd==='quoteHit'&&!quote)return
     if(include&&f.until&&materialRows(w).some(p=>!withinSearch(p.anchor,f.until))){
       failure='已有选文超出阅读上限，请先在共读面板移除，再加入摘句。'
       return draw()
     }
     const move={...h,text:h.word||result.term,results:result,include,quote,question:w.question}
     if(h.anchor.chapter!==w.book.chapter)return readLocal(w.book.item,h.anchor.chapter,move)
     if(include&&!replaceMap(w))return
     check(matches(rowAt(w,h.ordinal),h.anchor,move.text))
     w.peek=true;w.highlight=h.anchor;w.source=h.ordinal
     afterHit(w,move)
     draw('position')
   }
   function afterHit(w,move){
     w.showResults=false;w.panel=false;w.toc=false;w.focus=false
     if(!move.include)return
     const row=rowAt(w,move.ordinal),a=move.anchor
     let picked=row
     if(move.quote){
       const {start,end,text}=move.quote,span={...a,start,end}
       check(matches(row,span,text)&&withinSearch(span,w.finder.until))
       picked=sliceRow(row,span)
     }else if(isPdf(w)){
       const run=sheetAt(w,move.ordinal).runs.find(r=>r.start<=a.start&&r.start+r.x.length-1>=a.end)
       picked=sliceRow(row,run?{...a,start:run.start,end:run.start+run.x.length-1}:a)
     }
     const other=isEpub(w)||isPdf(w)||move.quote?materialRows(w).filter(p=>
       p.anchor.chapter!==w.book.chapter||p.ordinal!==move.ordinal):[]
     if(other.length>=6||rowLength([...other,picked])>4000||isPdf(w)&&picked.text.trim().length<2){
       failure='本轮最多 6 处、4,000 字，PDF 每页至少两字。请重新选取。';return
     }
     setMaterials(w,[...other,picked])
     w.question=move.question||'这处原文能说明什么？还需要哪些证据？'
     w.atlas=null;w.suggested='';w.panel=host.clientWidth<=850
   }

   function findText(w){
     const question=w.question.trim()
     if(!question){failure='先写下想在本节查找的问题。';return draw('question')}
     return send('bookSearch',{...bookPayload(w),question},result=>{
       checkLocal(w,result)
       check(result.question===question&&result.searched===w.book.paragraphs.length)
       for(const hit of result.hits)check(matches(rowAt(w,hit.ordinal),hit.anchor,hit.word))
       const end=inStudy(local)&&w.finder?.until
       w.hits=end?result.hits.filter(h=>withinSearch(h.anchor,end)):result.hits
       const first=w.hits[0]
       w.findMessage=end?(first?'已高亮阅读范围内的首处线索。':'阅读范围内没有可显示的线索。'):
         first?'本节找到 '+result.total+' 段。已高亮首处，点段号加入本轮。':'本节未找到匹配文字。可以换词或直接选段。'
       if(first){w.peek=true;w.source=first.ordinal;w.highlight=first.anchor;w.panel=false;return 'position'}
     })
   }
   function resetHits(w){
     if(!w.findMessage)return
     w.findMessage='';w.hits=[]
     root.querySelector('.foundLines')?.remove()
   }
   const typePrefs={...defaultType(),...(inStudy({offline:offlineFile})?fly.typography():{})},positionRequests=new Map()
   function bookmark(w,id){
     const prior=bookmarkAt(w,id)
     if(prior)return removeInk(w,prior)
     return send('bookMarkSave',{...editRef(w),kind:'bookmark',anchors:[rowAt(w,id).anchor]},data=>{
       checkLocal(w,data)
       w.book.marks.unshift(data.mark)
     })
   }
   function positionStrip(w){
     if(signal.aborted||w!==local?.read)return
     const strip=root.querySelector('.resumeStrip')
     if(strip)strip.outerHTML=resumeStrip(w)
   }
   // Position writes are independent of generation and edits. Serialize per
   // edition so a late response cannot move a newer reading position backwards.
   function remember(w,id){
     if(w.peek||!rowAt(w,id)||signal.aborted)return
     w.readAt=id
     const key=w.book.version,anchor=rowAt(w,id).anchor
     const previous=positionRequests.get(key)
     const task=(async()=>{
       if(previous)await previous
       if(signal.aborted)return
       const stored=local?.positions?.[key]
       const prior=(stored?.rev||0)>(w.book.progress?.rev||0)?stored:w.book.progress
       try{
         const result=await request('bookProgressSave',{...editRef(w),rev:prior?.rev||0,anchor,scene:'read'},practice)
         if(signal.aborted||!local)return
         checkLocal(w,result)
         check(sameSpan(anchor,result.progress?.anchor))
         local.positions[key]=result.progress
         w.book.progress=result.progress
         w.failed=false
       }catch{
         w.failed=true
       }
       positionStrip(w)
     })()
     positionRequests.set(key,task)
     task.then(()=>{if(positionRequests.get(key)===task)positionRequests.delete(key)})
   }
   function visibleLine(main){
     const top=main.getBoundingClientRect().top+(main.classList?.contains('pdfMain')?main.clientHeight*.38:24)
     const lines=Array.from(main.querySelectorAll('.textLine,.folioTitle[id],.pdfLeaf'))
     const visible=lines.find(el=>el.getBoundingClientRect().bottom>top)
     return visible&&Number(visible.id.slice(4))
   }
   function followScroll(w){
     const main=root.querySelector('main')
     if(!main||w.view!=='source'||w.review)return
     let userUntil=0,timer
     const intent=()=>{userUntil=Date.now()+1200}
     main.addEventListener('wheel',intent,{passive:true})
     main.addEventListener('touchmove',intent,{passive:true})
     main.addEventListener('keydown',e=>{if(['PageDown','PageUp','ArrowDown','ArrowUp','Home','End',' '].includes(e.key))intent()})
     main.addEventListener('pointerdown',e=>{if(e.target===main)intent()})
     main.addEventListener('scroll',()=>{
       if((w.peek&&!isPdf(w))||Date.now()>userUntil)return
       const id=visibleLine(main)
       if(!id)return
       if(isPdf(w)&&w.source!==id&&!w.clip){
         w.source=id
         root.querySelector('[data-pdf-counter]').textContent=id+' / '+w.book.sheets.length
         root.querySelectorAll('.miniSheet').forEach((el,i)=>el.setAttribute('aria-pressed',String(i===id-1)))
         q('prevPdf').disabled=id===1;q('nextPdf').disabled=id===w.book.sheets.length
         q('sheet-'+id)?.scrollIntoView({block:'nearest'})
       }
       if(w.peek)return
       w.scrolled=id
       clearTimeout(timer)
       timer=setTimeout(()=>{
         if(signal.aborted||local?.read!==w||!w.scrolled)return
         commitScroll(w)
       },320)
     },{passive:true})
   }
   function commitScroll(w){
     if(w?.scrolled&&w.scrolled!==w.readAt&&!w.peek)remember(w,w.scrolled)
     if(w)w.scrolled=null
   }
   function returnToBook(w){
     const p=local.positions[w.book.version]||w.book.progress
     if(p&&p.anchor.chapter!==w.book.chapter)return readLocal(w.book.item,p.anchor.chapter,{resume:p.ordinal})
     w.peek=false;w.source=w.readAt=p?.ordinal||w.readAt||1
     w.clip=null;w.highlight=null;w.panel=false;w.showMarks=false;w.moved=null;w.showResults=false
     draw('position')
   }
   function changePage(w,cmd,id){
     const main=root.querySelector('main')
     const near=w.clip||w.peek?w.source:main&&visibleLine(main)
     if(cmd==='font')w.font=!w.font
     if(cmd==='focusMode'){
       w.focus=!w.focus;w.font=false;w.panel=false;w.toc=false
     }
     if(cmd==='fontDefault')Object.assign(typePrefs,defaultType())
     if(cmd==='size')typePrefs.size=Math.max(15,Math.min(30,typePrefs.size+(id?1:-1)))
     if(['leading','face','measure','paper'].includes(cmd))typePrefs[cmd]=id
     if(inStudy(local)&&cmd!=='font'&&cmd!=='focusMode')fly.rememberType(typePrefs)
     if(w.clip)w.clip.tools=false
     draw(cmd==='font'?'font':'')
     if(near&&cmd!=='font')root.querySelector('#line'+near)?.scrollIntoView({block:'nearest'})
   }


   function editRef(w,mark){
     return {...address(w.book),revision:w.book.revision,editionRev:w.book.item.rev,
       rev:mark?.rev||0,...(mark?.id?{id:mark.id}:{})}
   }
   function showClip(w,anchors,tools=false,which){
     const mark=which||penMarks(w).find(m=>m.anchors.length===anchors.length&&m.anchors.every((a,i)=>sameSpan(a,anchors[i])))
     if(isPdf(w)&&anchors.some((a,i)=>i&&a.page!==anchors[i-1].page+1)){
       failure='选区跨过了无文字的页面，请分开选取。'
       return
     }
     if(anchors.length>6||anchors.reduce((n,a)=>n+a.end-a.start,0)>4000){
       failure='一次最多选择 6 '+(isPdf(w)?'页':'段')+'、4,000 字，请缩小选区。'
       return
     }
     w.focus=false;w.font=false;w.showResults=false
     w.clip={color:'amber',thought:'',...mark,anchors,tools,draft:mark?.thought||''}
     w.source=spanId(w,anchors[0]);w.highlight=null;w.showMarks=false;w.toc=false
     w.panel=!tools&&host.clientWidth<=850
   }
   function saveInk(w,color,thought){
     const c=w.clip
     if(c.kind==='pageNote'&&!thought.trim()){failure='请输入手记内容。';return draw('thoughtField')}
     return send('bookMarkSave',{...editRef(w,c),kind:c.kind||'highlight',anchors:c.anchors,color,thought},data=>{
       checkLocal(w,data)
       const m=data.mark
       check(m.id&&m.anchors.length===c.anchors.length&&m.anchors.every((a,i)=>sameSpan(a,c.anchors[i])))
       w.book.marks=[m,...w.book.marks.filter(v=>v.id!==m.id)]
       if(m.kind==='pageNote')pageNote(w,m.anchors[0].page)
       else showClip(w,m.anchors,false,m)
       w.panel=!!c.edit&&host.clientWidth<=850
     })
   }
   function removeInk(w,mark){
     return send('bookMarkRemove',editRef(w,mark),data=>{
       checkLocal(w,data);check(data.removed===mark.id)
       w.book.marks=w.book.marks.filter(m=>m.id!==mark.id)
       w.clip=null;w.panel=false
     })
   }
   function addClip(w,only){
     const c=w.clip
     const parts=only?{}:{...w.parts},picks=new Set(only?[]:w.picked)
     for(const a of c.anchors){
       const id=spanId(w,a)
       parts[id]=a;picks.add(id)
     }
     const chars=[...picks].reduce((n,id)=>{
       const a=parts[id]||rowAt(w,id).anchor
       return n+a.end-a.start
     },0)
     const carried=only?[]:w.carry||[]
     if(picks.size+carried.length>6||chars+rowLength(carried)>4000){failure='本轮最多 6 '+(isPdf(w)?'页':'段')+'、4,000 字。请先减少材料。';return draw()}
     if(!replaceMap(w))return
     w.picked=[...picks];w.parts=parts;w.carry=carried;w.suggested='';w.clip=null;w.atlas=null
     if(only)return localPreview(w)
     w.panel=host.clientWidth<=850
     draw('question')
   }
   function inkAction(w,key,cmd,arg){
     const c=w.clip
     if(key==='showMarks'){
       w.showMarks=!w.showMarks;w.panel=w.showMarks&&host.clientWidth<=850
       w.toc=false;w.clip=null
     }else if(cmd==='saved'){
       const mark=w.book.marks[Number(arg)]
       if(mark.chapter!==w.book.chapter)return readLocal(w.book.item,mark.chapter,{mark})
       openSaved(w,mark)
       return draw('position')
     }else if(cmd==='ink'){
       const m=penMarks(w).find(x=>x.id===arg)
       if(m)showClip(w,m.anchors,false,m)
     }else if(cmd==='pencil'){
       showClip(w,[rowAt(w,Number(arg)).anchor],true)
       return draw('paint')
     }else if(!c)return
     else if(key==='closeClip'){w.clip=null;w.panel=false}
     else if(key==='paint'||cmd==='color'){
       const color=key==='paint'?c.color:arg
       if(!Object.hasOwn(pigments,color))return
       return saveInk(w,color,c.thought)
     }else if(key==='thought'){
       c.edit=true;c.tools=false;w.panel=host.clientWidth<=850
       return draw('thoughtField')
     }else if(key==='dropThought'){
       if(changedThought(c)&&!window.confirm('确定放弃这次修改的想法？'))return
       c.draft=c.thought;c.edit=false
       if(c.kind==='pageNote'&&!c.id){w.clip=null;w.panel=false}
     }
     else if(key==='saveThought')return saveInk(w,c.color,c.draft)
     else if(key==='eraseClip')c.deleting=true
     else if(key==='keepClip')c.deleting=false
     else if(key==='confirmErase'&&c.deleting)return removeInk(w,c)
     else if(cmd==='lens'){c.tools=false;w.question=lenses[Number(arg)][1];return draw('question')}
     else if(key==='focusClip'){c.tools=false;w.panel=host.clientWidth<=850;return draw('question')}
     else if(key==='askClip'||key==='includeClip')return addClip(w,key==='askClip')
     draw()
   }
   function openSaved(w,m){
     const a=m.anchors[0]
     w.peek=true;w.highlight=isPdf(w)?null:a;w.source=spanId(w,a);w.toc=false;w.panel=false;w.showMarks=false
     if(m.kind==='pageNote')pageNote(w,a.page)
     if(m.kind==='highlight'){
       showClip(w,m.anchors,false,m)
       w.panel=false
     }
   }
   function floatingTools(w){
     const el=root.querySelector('.penTools')
     if(!el)return
     const surface=root.querySelector('.lib').getBoundingClientRect()
     const main=root.querySelector('main').getBoundingClientRect()
     const rects=[...root.querySelectorAll('.inUse')].flatMap(n=>[...n.getClientRects()])
     const spot=rects.find(r=>r.bottom>main.top&&r.top<main.bottom)
     if(!spot){el.hidden=true;return}
     el.hidden=false
     const x=Math.max(9,Math.min(surface.width-el.offsetWidth-9,spot.left+spot.width/2-el.offsetWidth/2-surface.left))
     el.style.left=x+'px'
     el.style.top=((spot.top-main.top>el.offsetHeight+14?spot.top-el.offsetHeight-11:spot.bottom+10)-surface.top)+'px'
   }
   function capture(){
     const w=local?.read
     if(!w||local.report||local.listen||local.genre||local.dispatch||local.journal||local.trail||pending||w.review||w.view!=='source'||w.clip?.edit)return
     const spans=captureLines(root,w)
     if(!spans.length)return
     commitScroll(w);invalidate()
     showClip(w,spans,true)
     draw()
   }
   root.addEventListener('pointerup',e=>{
     const side=e.target.closest('[data-dside]')?.dataset.dside
     if(local?.trail?.duo&&!local.trail.table&&side!==undefined)return duoCapture(local.trail.duo,Number(side))
     if(e.target.closest('[data-prose]')&&local?.read)capture()
   },{signal})
   root.addEventListener('keyup',e=>{
     if(e.key==='Shift'&&local?.trail?.duo){
       const side=e.target.closest('[data-dside]')?.dataset.dside
       if(side!==undefined)duoCapture(local.trail.duo,Number(side))
     }else if(e.key==='Shift'&&local?.read)capture()
   },{signal})


   const thoughtPrompt='请根据划线核对我的想法，区分依据和推测。我的想法是「'
   // Saved maps keep their original question. A private thought belongs to that request alone.
   const reusableQuestion=q=>q.startsWith(thoughtPrompt)?'':q
   function localPreview(w,thought=''){
     const paragraphs=thought?w.clip.anchors.map(a=>sliceRow(rowAt(w,spanId(w,a)),a)):materialRows(w)
     if(!paragraphs.length){failure=isPdf(w)?'请先选页或划选文字。':'请先点段号选取一至六段材料。';return draw()}
     if(inStudy(local)&&paragraphs.some(p=>!withinSearch(p.anchor,w.finder?.until))){
       failure='选文超过「读到此处」范围，请调整选文或阅读上限。';return draw()
     }
     const question=thought?thoughtPrompt+Array.from(thought.replace(/\s+/g,' ')).slice(0,120).join('')+'」':
       w.question.trim()||(isPdf(w)?pageQuestions[0]:chapterCount(paragraphs)>1?crossQuestions[0]:w.book.item.format==='retelling'?'要核对这段转述，还需要查哪些材料？':'哪些是直接观察，哪些是推断？还需要查证什么？')
     if(!thought)w.question=question
     w.panel=false;w.toc=false
     w.review={question,paragraphs,includesThought:!!thought}
     const anchors=paragraphs.map(p=>p.anchor)
     const payload={...sourceRange(anchors),question,anchors}
     return send('bookGuidePreview',payload,data=>{
       checkGuideRange(w,data,paragraphs);checkStudy(w.review,data)
       check(data.runtime&&typeof data.prompt==='string')
       w.review={...data,includesThought:!!thought}
       return 'cancel'
     })
   }
   function checkGuideRange(w,data,rows){
     const a=rows[0].anchor
     check(a.book===w.book.book&&a.version===w.book.version&&sameEdition(data,a)&&data.revision===a.revision)
   }
   function localGenerate(w){
     if(!w.review?.ticket||!w.review.snapshot||!w.review.runtime?.configured)return
     const {snapshot,ticket,paragraphs}=w.review
     delete w.review.ticket
     return send('bookGuideGenerate',{...sourceRange(paragraphs.map(p=>p.anchor)),snapshot,ticket},data=>{
       checkGuideRange(w,data,paragraphs)
       const atlas=checkedGuide(w.review,data)
       if(w.book.item.format==='retelling')check(atlas.nodes.every(n=>n.kind==='question'&&!n.refs.length))
       if(w.review.includesThought){
         setMaterials(w,paragraphs)
         w.clip=null
       }
       w.atlas={...atlas,local:true,plates:w.plates}
       w.list=false;w.view='map';w.review=null
       return 'point-'+atlas.active
     })
   }
   const recordOps=['keepMap','revisit','forgetRecord','retainRecord','removeRecord']
   function restoreMap(w,data){
     checkLocal(w,data)
     const {question,paragraphs}=data
     if(!w.book.item)check(paragraphs.every(p=>matches(rowAt(w,p.ordinal),p.anchor,p.text)))
     const atlas=checkedGuide({question,paragraphs},data)
     w.atlas=atlas;w.list=false;w.view='map';w.removing=null
     if(w.book.item){
       atlas.local=true
       if(isPdf(w))atlas.plates=w.plates
       if(isEpub(w))atlas.plates=w.plates={...w.plates,...data.plates}
       w.toc=w.panel=w.showMarks=w.focus=w.showResults=false
       w.clip=null;w.question=reusableQuestion(question);w.source=paragraphs[0].ordinal
       setMaterials(w,paragraphs)
     }else{
       w.study={question,paragraphs}
       w.last=paragraphs[0].ordinal
       drawer=''
       selectPoint(atlas.active)
     }
   }
   function recordAction(w,cmd,id){
     if(cmd==='keepMap'){
       const a=w.atlas
       if(!a?.saveKey||a.recordId)return
       const doubts=a.nodes.filter(n=>n.doubt).map(n=>n.id)
       return send('bookRecordSave',{...w.book.item?sourceRange(a.paragraphs.map(p=>p.anchor)):{},saveKey:a.saveKey,doubts},data=>{
         checkGuideRange(w,data,a.paragraphs)
         check(data.item.id&&data.item.question===a.question)
         w.book.maps.unshift(data.item)
         a.recordId=data.item.id;delete a.saveKey
         return 'point-'+a.active
       })
     }
     if(cmd==='retainRecord'){w.removing=null;return draw()}
     const item=w.book.maps?.find(m=>m.id===id)||w.notes.find(n=>n.id===id)
     if(!item)return
     if(cmd==='forgetRecord'){w.removing=id;return draw()}
     const anchors=item.anchors||[item.anchor]
     const payload=w.book.item?{...sourceRange(anchors),id}:{id}
     if(cmd==='removeRecord'&&w.removing===id)return send('bookRecordRemove',payload,data=>{
       check(data.removed===id)
       w.removing=null
       w.book.maps=w.book.maps.filter(x=>x.id!==id)
       w.notes=w.notes.filter(x=>x.id!==id)
       if(w.atlas?.recordId===id)w.atlas=null
     })
     if(cmd==='revisit')return send('bookRecordOpen',payload,data=>{
       check(data.id===id&&data.question===item.question&&data.paragraphs.length===anchors.length&&
         data.paragraphs.every((p,i)=>sameSpan(p.anchor,anchors[i])))
       if(w.book.chapter!==data.chapter&&w.book.item){
         readLocal(w.book.item,data.chapter,{record:data})
         return
       }
       if(!replaceMap(w))return
       restoreMap(w,data)
       return 'point-'+w.atlas.active
     })
   }
   function visitEvidence(w,ref){
     const {anchor,ordinal}=ref
     if(anchor.chapter===w.book.chapter)return goLine(w,ordinal,anchor)
     return readLocal(w.book.item,anchor.chapter,{anchor,ordinal,text:ref.quote||ref.text})
   }
   function suggest(w){
     const {book,version,rev:editionRev}=w.book.item
     const question=w.question.trim()
     return send(isPdf(w)?'bookPdfClues':'bookEpubClues',{book,version,editionRev,question},data=>{
       check(data.book===book&&data.version===version&&data.editionRev===editionRev)
       if(!data.paragraphs.length)throw Error(isPdf(w)?'没有可推荐的文字，请查看原页或写手记。':'没有找到正文，请点段号手动选取。')
       const end=inStudy(local)&&w.finder?.until
       const rows=end?data.paragraphs.filter(p=>withinSearch(p.anchor,end)):data.paragraphs
       if(!rows.length)throw Error('「读到此处」范围内没有可推荐的选文，请手动选择。')
       setMaterials(w,rows)
       Object.assign(w.plates,data.plates)
       w.suggested=end?'已按「读到此处」筛选，请核对选文。':
         isPdf(w)?'本机推荐，请对照原页核对选文。':data.matched?'本机按问题匹配，其他章节取开篇。':'本机选取各节开篇，可调整后再预览。'
       if(!question)w.question=promptsFor(w)[0]
       return 'localPreview'
     })
   }
   function chooseSection(w){
     const rows=w.book.paragraphs.filter(p=>p.text.trim()&&withinSearch(p.anchor,w.finder?.until)&&
       !(p.ordinal===1&&p.text.replace(/^ {0,3}#{1,6}\s+/,'').trim()===w.book.heading))
     if(!rows.length){failure='当前阅读范围内没有可选正文，请手动选取。';return draw()}
     const n=Math.min(6,rows.length),selected=[]
     for(let i=0;i<n;i++){
       const row=rows[Math.round(i*(rows.length-1)/Math.max(n-1,1))]
       if(rowLength([...selected,row])<=4000)selected.push(row)
     }
     if(!selected.length){failure='段落超过字数上限，请划选需要的句子。';return draw()}
     if(materialRows(w).length&&!window.confirm('用本节的选段替换本轮选文？'))return
     if(!replaceMap(w))return
     setMaterials(w,selected)
     w.atlas=null;w.suggested='从本节范围内的 '+rows.length+' 段正文中选取 '+selected.length+' 段，可逐项调整。'
     if(!w.question&&w.book.item.format!=='retelling')w.question=fly.questions[0][1]
     return draw('ffSection')
   }
   function readerAction(key,w){
     const [cmd,num]=key.split('-'),id=Number(num)
     if(inStudy(local)){
       if(cmd==='ffThought'&&w.clip?.thought)return localPreview(w,w.clip.thought)
       if(cmd==='ffSection'&&!isPdf(w))return chooseSection(w)
       if(cmd==='ffClear'&&replaceMap(w)){
         setMaterials(w,[]);w.suggested='';w.atlas=null
         return draw('question')
       }
       if(cmd==='ffPreset'&&fly.questions[id]){
         resetHits(w);w.question=fly.questions[id][1];return draw('question')
       }
     }
     if(isPdf(w)){
       if(cmd==='bridge'){
         const a=sheetAt(w,id).runs.at(-1),b=sheetAt(w,id+1).runs[0]
         showClip(w,linesForSelection(w,id,a.start,id+1,b.start+b.x.length-1))
         return draw('position')
       }
       if(cmd==='sheet')return pdfTurn(w,id)
       if(cmd==='pageNote'){pageNote(w,id);return draw(w.clip.edit?'thoughtField':'')}
       if(key==='prevPdf'||key==='nextPdf')return pdfTurn(w,w.source+(key==='prevPdf'?-1:1))
       if(cmd==='retryPdf'){w.failedPages.delete(id);return draw()}
       if(['zoomIn','zoomOut','zoomFit','facsimile','transcript'].includes(key)){
         if(key==='transcript'||key==='facsimile')w.proof=key==='transcript'
         else w.zoom=key==='zoomFit'?100:Math.max(70,Math.min(200,w.zoom+(key==='zoomIn'?15:-15)))
         return draw('position')
       }
     }
     if(cmd==='plate'&&isEpub(w)){
       const origin=q(key),viewer=document.createElement('dialog')
       const picture=origin.querySelector('img').cloneNode()
       picture.loading='eager'
       viewer.className='plateViewer'
       viewer.setAttribute('aria-label',picture.alt||'书中插图')
       viewer.innerHTML=btn('closePlate',icon('close')+' 收起','soft')
       viewer.append(picture)
       root.append(viewer)
       viewer.addEventListener('close',()=>{viewer.remove();origin.focus({preventScroll:true})},{once:true})
       viewer.addEventListener('click',()=>viewer.close())
       viewer.showModal()
       return
     }
     if(recordOps.includes(cmd))return recordAction(w,cmd,num)
     if(['font','fontDefault','face','leading','measure','size','focusMode','paper'].includes(cmd))return changePage(w,cmd,id)
     w.font=false
     if(key==='resume')return returnToBook(w)
     if(key==='resumeHere'){
       w.peek=false;remember(w,w.source);return draw()
     }
     if(cmd==='bookmark')return bookmark(w,id)
     if(key==='showMarks'){w.focus=false;w.showResults=false}
     if(key==='fullText')return toggleFinder(w)
     if(w.showResults){
       if(['limitFind','updateLimit','exactFind','expandFind'].includes(key))return refineSearch(w,key)
       if(key==='indexPanel'||key==='clearIndex')return showIndex(w,key)
       if(key==='buildIndex')return buildIndex(w)
       if(key==='pauseIndex'){w.finder.paused=true;return draw('indexPanel')}
       if(key==='runFind'||cmd==='findPage')return searchBook(w,id||0)
       if(['hit','useHit','quoteHit'].includes(cmd))return openHit(w,id,cmd)
     }
     if(['showMarks','saved','ink','pencil','closeClip','paint','color','thought','dropThought','saveThought','eraseClip',
       'keepClip','confirmErase','lens','focusClip','askClip','includeClip'].includes(cmd))return inkAction(w,key,cmd,num)
     if(w.clip?.tools)w.clip.tools=false
     if(key==='cancel'){
       w.review=null;w.toc=false
       if((isEpub(w)||isPdf(w))&&w.view==='source')w.panel=host.clientWidth<=850
       return draw('localPreview')
     }
     if(key==='toc'){w.toc=!w.toc;w.panel=false;return draw('toc')}
     if(key==='panel'||key==='explain'){w.panel=!w.panel;w.toc=false;return draw('panel')}
     if(cmd==='section')return readLocal(w.book.item,w.book.contents[id].chapter)
     if(isEpub(w)||isPdf(w)){
       const rows=materialRows(w)
       if(key==='suggest'&&!rows.length)return suggest(w)
       if(cmd==='evidence')return visitEvidence(w,rows[id])
       if(cmd==='unpick'||key==='clearPicks'){
         if(!replaceMap(w))return
         setMaterials(w,key==='clearPicks'?[]:rows.filter((_,i)=>i!==id))
         w.atlas=null;w.suggested=''
         return draw()
       }
       if(cmd==='theme'){w.question=promptsFor(w)[id];return draw('question')}
       if(cmd==='traceChapter'){
         w.atlas.active=w.atlas.nodes.findIndex(n=>n.refs.some(r=>chapterNo(r.anchor)===id))
         w.panel=false
         return draw('point-'+w.atlas.active)
       }
     }
     if(cmd==='line')return goLine(w,id,w.parts[id]||w.hits?.find(h=>h.ordinal===id)?.anchor)
     if(cmd==='mark'&&rowAt(w,id)){
       const picks=w.picked.includes(id)?w.picked.filter(i=>i!==id):[...w.picked,id]
       const carried=w.carry||[]
       if(picks.length+carried.length>6||picks.reduce((n,i)=>n+(w.parts[i]?w.parts[i].end-w.parts[i].start:rowAt(w,i).anchor.end),rowLength(carried))>4000){
         failure=isPdf(w)?'每轮最多 6 页、4,000 字。请减少选页，或划选其中几句。':'每轮最多 6 段、4,000 字。请先移除一段。'
       }else{
         if(!replaceMap(w))return
         delete w.parts[id];w.clip=null;w.showMarks=false;w.showResults=false
         w.picked=picks;w.suggested='';w.source=id;w.highlight=null;w.atlas=null;w.moved=null
       }
       return draw(key)
     }
     if(key==='ideas'){
       const ideas=isEpub(w)?crossQuestions:w.book.item.format==='retelling'?['要核对这段转述，还需要查哪些材料？','哪些说法需要回到书里确认？']:
        ['哪些是直接观察，哪些是推断？','哪两处细节值得放在一起读？','如果结论不成立，还可能有什么解释？']
       resetHits(w)
       w.question=ideas[(ideas.indexOf(w.question)+1)%ideas.length]
       return draw('question')
     }
     if(key==='findText')return findText(w)
     if(key==='localPreview'||key==='preview')return localPreview(w)
     if(key==='generate')return replaceMap(w)&&localGenerate(w)
     if(key==='adjust'||key==='follow'){
       if(!replaceMap(w))return
       if(key==='follow'){resetHits(w);w.question=currentNode(w).ask}
       w.review=null;w.view='source';w.panel=(isEpub(w)||isPdf(w)||key==='follow')&&host.clientWidth<=850;w.toc=false;w.atlas=null
       return draw('question')
     }
     if(!w.atlas)return
     if(key==='source'){w.view='source';w.panel=false;w.toc=false;return draw('position')}
     if(cmd==='cite'){
       const ref=currentNode(w).refs[id]
       return visitEvidence(w,ref)
     }
     if(cmd==='jump'||cmd==='point'){
       w.atlas.active=id
       if(cmd==='point')w.panel=false
     }else if(key==='doubt')currentNode(w).doubt=!currentNode(w).doubt
     else if(key==='list'||key==='diagram')w.list=key==='list'
     else if(key!=='map')return
     w.view='map';w.toc=false;w.clip=null;w.showMarks=false
     if(key==='map')w.panel=false
     draw(key)
   }
   const journalKey=item=>({book:item.book,version:item.version,editionRev:item.rev})
   const journalRef=(item,r)=>({...journalKey(item),id:r.id,rev:r.rev})
   const leaveJournal=o=>!o?.dirty||window.confirm('还有未保存的研读内容，确定放弃？')
   function journalList(filter=inStudy(local)?'stream':'all',edition=''){
     return send('bookOutcomes',{},data=>{
       const books=new Map(local.items.filter(t=>!t.archived).map(t=>[t.version,t]))
       const rows=[...data.items,...data.links].filter(r=>books.has(r.version)).sort((a,b)=>b.updated-a.updated)
       rows.forEach((r,i)=>{r.index=i})
       local.journal={mode:'home',fromReader:!!local.read,books,rows,filter,edition,term:'',order:'recent',today:data.today}
       delete local.backToJournal
       return 'jExit'
     })
   }
   function journalNew(w,key){
     const map=key==='jFromMap'?w.atlas:null
     const fromThought=key==='ffWrite'
     const paragraphs=map?map.paragraphs:fromThought||key==='jFromClip'?w.clip.anchors.map(a=>sliceRow(rowAt(w,spanId(w,a)),a)):materialRows(w)
     if(!paragraphs.length)return
     const companion=map?{question:map.question,demo:offline(map.runtime),nodes:map.nodes,doubts:map.nodes.filter(n=>n.doubt).map(n=>n.id)}:null
     local.journal={mode:'new',fromReader:true,item:w.book.item,paragraphs,companion,mapId:map?.recordId||'',
       question:map?reusableQuestion(map.question):w.question||'',judgment:fromThought?w.clip.thought:'',pending:'',due:'',dirty:fromThought}
     if(fromThought)local.journal.notice='已将划线想法带入「我的判断」。补上研读问题，核对后再保存。'
     draw('question')
   }
   function journalDetail(o,data,notice=''){
     check(data.version===o.item.version&&data.history?.length===data.count)
     Object.assign(o,{mode:'detail',detail:data,ref:journalRef(o.item,data),dirty:false,entry:data.count-1,quote:null,
       before:Math.max(0,data.count-2),compare:false,notice,preview:null,review:null,reviewKey:null,
       exported:null,answer:'',judgment:'',pending:'',due:data.due})
     return 'jStart'
   }
   function journalBlindOpen(o,r){
     const ref=journalRef(o.item,r)
     o.quote=null
     return send('bookRecallOpen',ref,data=>{
       check(data.id===ref.id&&data.rev===ref.rev)
       Object.assign(o,{mode:'blind',ref,blind:data,answer:'',dirty:false,notice:'',review:null,reviewKey:null})
       return 'answer'
     })
   }
   function journalStart(key){
     const w=local.read
     if(['jFromMap','jFromClip','jFromRows','ffWrite'].includes(key))return journalNew(w,key)
     if(key==='jReturn'&&local.backToJournal){
       local.journal=local.backToJournal
       local.journal.fromReader=true
       delete local.backToJournal
       return draw('jStart')
     }
     return journalList(key==='jToday'?'due':undefined,w?.book.version||'')
   }
   function journalExit(){
     delete local.journal
     if(local.read)return draw(local.read.view==='source'?'position':'map')
     return localShelf(true)
   }
   function journalRead(o,item,chapter,move){
     if(!replaceMap(local.read))return
     local.backToJournal=o
     delete local.journal
     if(unsavedMap(local.read))local.read.atlas=null
     return readLocal(item,chapter,move)
   }
   function journalMapOpen(o,item,id,anchors){
     return send('bookRecordOpen',{...sourceRange(anchors),id},data=>{
       check(data.id===id&&data.version===item.version)
       journalRead(o,item,data.chapter,{record:data})
     })
   }
   function journalMarkdown(o){
     o.exported=null;o.path=''
     const args={...o.ref,entry:o.entry+1,all:o.all,includeAI:o.includeAI}
     return send('bookOutcomeMarkdown',args,data=>{
       o.exported=data;o.mode='export'
       return 'jWrite'
     })
   }
   function journalChange(o,key,value){
     if(key==='includeAI'){o.includeAI=value;return journalMarkdown(o)}
     if(['entry','before'].includes(key)){
       const other=key==='entry'?'before':'entry'
       o.quote=null
       if(o[other]===+value)o[other]=o[key]
       o[key]=+value
     }else if(['edition','order'].includes(key))o[key]=value
     draw()
   }
   function journalAction(o,key){
     const [cmd,index]=key.split('-'),i=Number(index),d=o.detail
     o.notice=''
     if(key==='jExit'||key==='jHome'||key==='jBack'||key==='jSkip'){
       if(key==='jBack'&&o.mode==='ai'){o.mode='reveal';o.preview=null;return draw()}
       if(!leaveJournal(o))return draw()
       if(key==='jExit'||key==='jBack'&&o.mode==='new')return journalExit()
       if(key==='jBack'&&d&&['export','edit','plan'].includes(o.mode)){
         o.mode='detail';o.dirty=false;o.due=d.due;return draw('jStart')
       }
       return journalList()
     }
     if(cmd==='jFilter'){o.filter=index;return draw()}
     if(cmd==='ffShare'&&o.firefly&&o.mode==='detail'&&Object.hasOwn(studyDestinations,index))
       return dispatchStart('xJournal',index)
     if(key==='ffCollect'&&o.firefly&&o.canCollect&&o.mode==='detail'){
       const entry=o.entry
       return send('bookOutcomeOpen',o.ref,data=>{
         check(data.rev===d.rev&&data.id===d.id&&data.version===o.item.version&&data.history[entry])
         collectReading({title:data.item.title,edition:data.item.edition,question:data.question,
           entry:entry+1,judgment:data.history[entry].judgment},practice,signal)
       })
     }
     if(cmd==='jRecall'||cmd==='jOpen'){
       const r=o.rows[i]
       o.item=o.books.get(r.version)
       if(r.kind==='map')return journalMapOpen(o,o.item,r.id,r.anchors)
       if(r.kind)return journalRead(o,o.item,r.chapter,{mark:r})
       if(cmd==='jRecall')return journalBlindOpen(o,r)
       return send('bookOutcomeOpen',journalRef(o.item,r),data=>journalDetail(o,data))
     }
     if(key==='jStart')return journalBlindOpen(o,d)
     if(key==='jCompare'){o.compare=!o.compare;o.quote=null;return draw()}
     if(key==='jPlan'){o.mode='plan';return draw('jSavePlan')}
     if(key==='jEdit'){
       const h=d.history[o.entry]
       Object.assign(o,{mode:'edit',judgment:h.judgment,pending:h.pending})
       return draw('judgment')
     }
     if(cmd==='jAsk'){
       if(o.question.trim()&&o.question!==o.companion.question&&o.dirty&&!window.confirm('用这条追问替换刚才输入的研读问题？'))return
       o.question=o.companion.nodes[i].ask;o.dirty=true;return draw('question')
     }
     if(cmd==='jQuote'){
       const review=index==='now'?o.review:d.history[i].review
       const ref=review.refs[Number(key.split('-')[2])],n=Number(ref.source.slice(1))-1
       const text=d.paragraphs[n].text,offset=text.indexOf(ref.quote)
       if(offset<0||offset!==text.lastIndexOf(ref.quote)){failure='引文位置已变化，请重新打开研读。';return draw()}
       const start=Array.from(text.slice(0,offset)).length
       o.quote={key,index:n,start,end:start+Array.from(ref.quote).length}
       draw()
       root.querySelector('.jSource mark')?.scrollIntoView({block:'nearest'})
       return
     }
     if(key==='jBackQuote'){
       const button=o.quote.key
       o.quote=null;draw()
       q(button)?.scrollIntoView({block:'center'})
       q(button)?.focus({preventScroll:true})
       return
     }
     if(key==='jFollow'){
       if(!o.pending.includes(o.review.ask)){
         const value=[o.pending.trim(),o.review.ask].filter(Boolean).join('\n')
         if(value.length>1200){failure='待核项已满，请先缩短内容。';return draw()}
         o.pending=value
       }
       draw()
       root.querySelector('[data-field="j-pending"]')?.focus()
       return
     }
     if(cmd==='jSource'){
       const p=d.paragraphs[i]
       return journalRead(o,o.item,p.anchor.chapter,{anchor:p.anchor,ordinal:p.ordinal,text:p.text})
     }
     if(key==='jMap')return journalMapOpen(o,o.item,d.mapId,d.paragraphs.map(p=>p.anchor))
     if(cmd==='jDue'){o.due=index==='none'?'':localDay(i);o.dirty=true;return draw()}
     if(['jSavePlan','jClearPlan','jTomorrow'].includes(key)){
       if(key==='jTomorrow'&&!leaveJournal(o))return draw()
       const due=key==='jTomorrow'?localDay(1):key==='jClearPlan'?'':o.due
       return send('bookRecallPlan',{...o.ref,due},data=>{
         if(key==='jTomorrow'){o.dirty=false;journalList();return}
         return journalDetail(o,data,due?'下次回想已安排在 '+due:'回想计划已取消')
       })
     }
     if(key==='jReveal'){
       if(!o.answer.trim()){failure='先用自己的话回答，再对照原文。';return draw('answer')}
       return send('bookRecallReveal',{...o.ref,answer:o.answer},data=>{
         check(data.id===o.ref.id&&data.answer===o.answer.trim())
         Object.assign(o,{mode:'reveal',detail:data,answer:data.answer,judgment:data.answer,pending:data.history.at(-1).pending,
           due:data.due>localDay()?data.due:'',dirty:true})
         return 'jPreview'
       })
     }
     if(key==='jKeep'||key==='jUse'){
       if(o.judgment.trim()&&![o.answer,d.history.at(-1).judgment].includes(o.judgment)&&!window.confirm('替换刚才改写的判断？'))return
       o.judgment=key==='jKeep'?d.history.at(-1).judgment:o.answer
       return draw('judgment')
     }
     if(key==='jPreview')return send('bookRecallPreview',{...o.ref,answer:o.answer},data=>{
       check(data.runtime&&typeof data.prompt==='string')
       o.mode='ai';o.preview=data;return 'jCancelAI'
     })
     if(key==='cancel'||key==='jCancelAI'){o.mode='reveal';o.preview=null;return draw('jPreview')}
     if(key==='jGenerate'&&o.preview?.ticket){
       const ticket=o.preview.ticket
       delete o.preview.ticket
       o.mode='reveal';o.preview=null
       o.quote=null
       return send('bookRecallGenerate',{...o.ref,answer:o.answer,ticket},data=>{
         check(data.reviewKey&&data.review?.refs?.every(ref=>{
           const p=d.paragraphs[Number(ref.source.slice(1))-1]
           return p&&ref.quote&&p.text.includes(ref.quote)
         }))
         o.review=data.review;o.reviewKey=data.reviewKey
         return 'jFeedback'
       })
     }
     if(key==='jDropReview'){o.quote=null;o.review=null;o.reviewKey=null;return draw('jPreview')}
     if(key==='jSave'){
       const creating=o.mode==='new',recall=o.mode==='reveal'
       if(creating&&!o.question.trim()){failure='请为下一次回想留一个问题。';return draw('question')}
       if(!o.judgment.trim()){failure='请用自己的话写下判断。';return draw('judgment')}
       const body={judgment:o.judgment,pending:o.pending,due:o.due}
       if(creating)Object.assign(body,journalKey(o.item),{anchors:o.paragraphs.map(p=>p.anchor),mapId:o.mapId,question:o.question})
       else Object.assign(body,o.ref)
       if(recall){body.answer=o.answer;if(o.reviewKey)body.reviewKey=o.reviewKey}
       return send(creating?'bookOutcomeSave':recall?'bookRecallSave':'bookOutcomeEdit',body,data=>
         journalDetail(o,data,creating?'研读已保存':recall?'已保存合书原答与核对后的判断':'已另存新版，原判断仍可对照'))
     }
     if(key==='jRemove'&&window.confirm('删除这条研读的全部历史与回想计划？原书、划线、共读地图和已有导出仍会保留。已发协作不会自动撤回。')){
       return send('bookOutcomeRemove',o.ref,result=>{check(result.removed===o.ref.id);journalList()})
     }
     if(key==='jExport'){o.all=false;o.includeAI=false;return journalMarkdown(o)}
     if(['jOne','jAll','jRefresh'].includes(key)){if(key!=='jRefresh')o.all=key==='jAll';return journalMarkdown(o)}
     if(key==='jWrite'&&o.exported){
       return send('bookOutcomeExport',{...o.ref,entry:o.entry+1,all:o.all,includeAI:o.includeAI,confirmation:o.exported.confirmation},
         data=>{o.path=data.path;return 'jPath'})
     }
     if(key==='jCopy'){
       const token=serial
       return Promise.resolve().then(()=>navigator.clipboard.writeText(o.exported.markdown))
         .then(()=>o.notice='已复制 Markdown',()=>o.notice='无法访问剪贴板，请选中预览文字复制或直接写入文件。')
         .finally(()=>{if(!signal.aborted&&serial===token&&local?.journal===o)draw()})
     }
   }
   function drawJournal(style,focus){
     const o=local.journal
     o.firefly=!!inStudy(local)
     o.canCollect=typeof collectReading==='function'
     const scroll=root.querySelector('.studyDesk .libBody')?.scrollTop
     local.read?.resize?.disconnect()
     wiring.disconnect()
     root.innerHTML=style+journalView(o,pending,failure)
     if(pending)root.querySelectorAll?.('button:not([data-do=cancel]),input,textarea,select').forEach(el=>el.disabled=true)
     if(failure)return
     const body=root.querySelector('.studyDesk .libBody')
     if(body&&!focus&&scroll)body.scrollTop=scroll
     if(focus==='jFeedback'||focus==='jPath')root.querySelector(focus==='jFeedback'?'.jReview':'.jNotice')?.scrollIntoView({block:'center'})
     else if(['question','answer','judgment'].includes(focus))root.querySelector('[data-field="j-'+focus+'"]')?.focus({preventScroll:true})
     else if(focus)q(focus)?.focus({preventScroll:true})
   }

   function trailStart(clip=false){
     const w=local.read, seed=clip?w.clip:null
     const books=local.items.filter(t=>!t.archived&&t.format!=='retelling')
     const chosen=[]
     if(seed){
       const item=books.find(t=>t.version===w.book.version)
       const rows=seed.anchors.map(a=>sliceRow(rowAt(w,spanId(w,a)),a))
         .filter(p=>Array.from(p.text.trim()).length>=2&&p.anchor.end-p.anchor.start<=640)
       if(!item||rows.length!==seed.anchors.length||rows.length>2){
         failure='请从原文中划选一至两段，每段 2 至 640 字。'
         return draw()
       }
       chosen.push({item,rows:rows.map(p=>({...p,manual:true}))})
     }
     return send('bookRoutes',{},data=>{
       local.trail={mode:'home',books,saved:data.items,chosen,fromBook:!!w,term:'',question:seed?w.question:'',dirty:!!seed}
       send('bookPairs',{},pairs=>{
         local.trail.pairs=pairs.items
         send('bookTables',{},tables=>{local.trail.tables=tables.items;return 'rQuestion'})
       })
     })
   }
   function trailInput(o,key,value){
     if(key==='rTerm'){
       o.term=value
       const list=root.querySelector('.rVolumes')
       if(list)list.innerHTML=trailShelf(o)
       return
     }
     if(key==='rQuestion')o.question=value
     else if(key==='rNote')o.plan.notes[o.plan.cursor]=value
     else if(key==='rSummary')o.plan.summary=value
     else return
     o.dirty=true
     o.notice=''
     const msg=root.querySelector('.rDesk .jNotice')
     if(msg)msg.hidden=true
   }
   function trailSearch(o,i=0,offset=0,browse=false,next=''){
     const c=o.chosen[i]
     return send('bookRouteClues',{...journalKey(c.item),question:o.question,offset},data=>{
       c.page=data;c.matched=data.matched
       if(browse){
         o.mode='browse';o.index=i
         return 'rClose'
       }
       if(!c.manual){
         const locked=c.rows.filter(p=>p.manual)
         c.rows=locked.length?locked:data.rows.filter(p=>p.matches.length).slice(0,1)
       }
       // A manually retained passage may have matched the previous question only.
       for(const p of c.rows)if(p.manual)p.matches=data.rows.find(r=>trailSame(p,r))?.matches||[]
       if(i+1<o.chosen.length){trailSearch(o,i+1,0,false,next);return}
       o.mode='material'
       if(next){trailChange(o,next);return}
       return 'rPreview'
     })
   }
   function trailRequest(o){
     return {question:o.question,picks:o.chosen.filter(c=>c.rows.length).map(c=>({
       ...journalKey(c.item),anchors:c.rows.map(p=>p.anchor)
     }))}
   }
   function trailSave(o){
     const p=o.plan
     const body={order:p.order,cursor:p.cursor,done:p.done,notes:p.notes,summary:p.summary}
     if(p.id)Object.assign(body,{id:p.id,rev:p.rev})
     else Object.assign(body,{draftKey:p.draftKey,picks:trailRequest(o).picks})
     return send(p.id?'bookRouteUpdate':'bookRouteSave',body,data=>{
       o.plan=data;o.dirty=false;o.notice='已保存到多书共读 · 可从第 '+(data.order.indexOf(data.cursor)+1)+' 站继续'
     })
   }
   function trailExit(o){
     delete local.trail
     if(local.read)return draw('position')
     return localShelf(true)
   }
   function trailChange(o,key){
     const [cmd,a,b]=key.split('-'),i=Number(a),p=o.plan
     const home=o.mode==='home',c=o.chosen[i]
     const leave=()=>!o.dirty||window.confirm('多书共读还有未保存的内容。确定放弃这次修改？')
     const fail=message=>{failure=message;draw()}
     o.notice=''
     if(key==='rBack'||key==='rExit'||key==='cancel'){
       if(key==='rExit'||home)return leave()&&trailExit(o)
       if(p)return leave()&&trailStart()
       if(o.mode==='preview'||o.mode==='browse'){o.preview=null;o.mode='material';return draw('rPreview')}
       o.mode='home';return draw('rQuestion')
     }
     if(cmd==='rPick'){
       const item=o.books[i]
       if(o.chosen.some(g=>g.item===item))o.chosen=o.chosen.filter(g=>g.item!==item)
       else{
         if(o.chosen.length>=3)return fail('最多同时阅读三本，请先撤下一本。')
         if(o.chosen.some(g=>g.item.book===item.book))return fail('请先撤下同书的另一个版本。')
         o.chosen.push({item,rows:[]})
       }
       o.dirty=true;return draw()
     }
     if(cmd==='rResume'||cmd==='rForget'){
       const r=o.pairs[i],ref={id:r.id,rev:r.rev}
       if(cmd==='rForget'){
         if(window.confirm('移除这份双书手稿和所有修订版本？原书和划线会保留。已发协作不会自动撤回。'))
           return send('bookPairRemove',ref,()=>{o.pairs.splice(i,1);o.notice='已移除双书手稿'})
         return
       }
       o.scroll=root.querySelector('.rDesk .libBody')?.scrollTop
       return send('bookPairOpen',ref,data=>{
         duoStart(o,data.versions.map(v=>o.books.find(t=>t.version===v)),[],data)
       })
     }
     if(key==='rDuo'){
       o.scroll=root.querySelector('.rDesk .libBody')?.scrollTop
       const pair=p?.pairs[o.pair]
       if(pair){
         const stops=[pair.left,pair.right].map(k=>stepFor(o,k))
         return duoStart(o,stops.map(s=>trailItem(o,s)),stops.map(s=>[s]))
       }
       return duoStart(o,o.chosen.map(c=>c.item),o.chosen.map(c=>c.rows.slice()))
     }
     if(cmd==='rResumeTable'||cmd==='rForgetTable'){
       const item=o.tables[i],ref={id:item.id,rev:item.rev}
       if(cmd==='rForgetTable'){
         if(window.confirm('移除这场圆桌、全部发言和历次研读稿？原书和双书手稿会保留。已发协作不会自动撤回。'))
           return send('bookTableRemove',ref,()=>{o.tables.splice(i,1);o.notice='已移除圆桌'})
         return
       }
       return send('bookTableOpen',ref,data=>{tableStart(o,data)})
     }
     if(key==='rTable'){tableStart(o);return draw()}
     if(key==='rFind'||key==='rDuoFind'||key==='rTableFind'){
       if(!o.question.trim())return fail('写下一个想从几本书里读懂的问题。')
       if(o.chosen.length<2)return fail('请先选两到三本书。')
       return trailSearch(o,0,0,false,key==='rDuoFind'?'rDuo':key==='rTableFind'?'rTable':'')
     }
     if(cmd==='rDrop'){
       o.chosen.splice(i,1);o.dirty=true
       if(o.chosen.length<2){o.mode='home';return draw('rQuestion')}
       return draw()
     }
     if(cmd==='rBrowse'){o.index=i;o.mode='browse';return draw('rClose')}
     if(key==='rEarlier'||key==='rLater'){
       const group=o.chosen[o.index]
       return trailSearch(o,o.index,group.page.offset+(key==='rLater'?8:-8),true)
     }
     if(key==='rClose'){o.mode='material';return draw('rPreview')}
     if(cmd==='rUnpick'){c.rows.splice(Number(b),1);c.manual=true;o.dirty=true;return draw()}
     if(cmd==='rToggle'){
       const group=o.chosen[o.index],row=group.page.rows[i]
       const at=group.rows.findIndex(s=>trailSame(s,row))
       if(at>=0)group.rows.splice(at,1)
       else{
         if(group.rows.length>=2)return fail('每本最多选两处，请先取消其中一处。')
         group.rows.push({...row,manual:true})
       }
       group.manual=true;o.dirty=true;return draw()
     }
     if(key==='rPreview')return send('bookRoutePreview',trailRequest(o),data=>{
       o.mode='preview';o.preview=data;return 'rGenerate'
     })
     if(key==='rGenerate'&&o.preview?.ticket){
       const ticket=o.preview.ticket
       delete o.preview.ticket
       return send('bookRouteGenerate',{...trailRequest(o),ticket},data=>{
         const order=data.stops.map(s=>s.source)
         o.plan={...data,order,cursor:order[0],done:[],summary:'',notes:Object.fromEntries(order.map(k=>[k,'']))}
         o.mode='steps';o.pair=0;o.preview=null;o.dirty=true
         return 'rSteps'
       })
     }
     if(cmd==='rRemove'||cmd==='rOpen'){
       const r=o.saved[i],ref={id:r.id,rev:r.rev}
       if(cmd==='rRemove'){
         if(window.confirm('移除这条路线及其中的回答？原书、划线和其他研读不会改变。'))
           return send('bookRouteRemove',ref,()=>{o.saved.splice(i,1);o.notice='已移除路线'})
         return
       }
       if(!leave())return
       return send('bookRouteOpen',ref,data=>{
         Object.assign(o,{plan:data,mode:'steps',question:data.question,chosen:[],pair:0,dirty:false})
         return 'rSteps'
       })
     }
     if(!p)return
     if(key==='rSave')return trailSave(o)
     if(key==='rCut'||key==='rRemix'){
       if(p.id&&o.dirty&&!leave())return
       if(!p.id&&!window.confirm('调整选材需要重新预览。当前生成的路线和未保存的回答会被移除，继续吗？'))return
       if(p.id)o.chosen=p.order.map(k=>{
         const s=stepFor(o,k)
         return {item:trailItem(o,s),rows:[{anchor:s.anchor,text:s.text,heading:s.heading,ordinal:s.ordinal,manual:true}]}
       })
       if(key==='rCut')o.chosen=o.chosen.filter(g=>g.item!==trailItem(o,stepFor(o,p.cursor)))
       o.mode='home';o.plan=null;o.dirty=true;o.term=''
       return draw('rQuestion')
     }
     if(cmd==='rRead'){
       const s=stepFor(o,a)
       o.scroll=root.querySelector('.rDesk .libBody')?.scrollTop
       return readLocal(trailItem(o,s),s.anchor.chapter,{anchor:s.citation,ordinal:s.ordinal,text:s.quote,trail:o})
     }
     if(cmd==='rPair'){o.pair=i;return draw('rCompare')}
     if(key==='rCompare'||key==='rSteps'){
       o.mode=key==='rCompare'?'compare':'steps'
       return draw(key)
     }
     if(cmd==='rStation'){
       if(p.cursor!==a)o.dirty=true
       p.cursor=a;o.mode='steps';return draw(key)
     }
     if(key==='rDone'){
       p.done=p.done.includes(p.cursor)?p.done.filter(k=>k!==p.cursor):[...p.done,p.cursor]
     }else if(key==='rUp'||key==='rDown'){
       const at=p.order.indexOf(p.cursor),to=at+(key==='rUp'?-1:1)
       if(to<0||to>=p.order.length)return
       p.order.splice(at,1);p.order.splice(to,0,p.cursor)
     }else return
     o.dirty=true
     draw()
   }
   function drawTrail(style,focus){
     const o=local.trail
     const scroll=focus==='rRestore'?o.scroll:!focus&&root.querySelector('.rDesk .libBody')?.scrollTop
     local.read?.resize?.disconnect()
     wiring.disconnect()
     root.innerHTML=style+trailView(o,pending,failure)
     if(pending)root.querySelectorAll?.('button:not([data-do=cancel]),input,textarea').forEach(el=>el.disabled=true)
     if(scroll){const view=root.querySelector('.rDesk .libBody');if(view)view.scrollTop=scroll}
     if(!pending&&focus){
       const el=focus==='rQuestion'?root.querySelector('[data-field="rQuestion"]'):q(focus)
       el?.focus({preventScroll:true})
     }
   }

   // Pair navigation never posts bookProgressSave. Scroll and restore the two papers separately.
   const duoScroll=i=>root.querySelector(`[data-dside="${i}"] .dScroll`)
   // Use the start of the paragraph as the reference. A changed column width or
   // an expanded AI claim should not move the reader to a different paragraph.
   function duoOffsets(el,w){
     const top=el.getBoundingClientRect().top-el.scrollTop
     const lines=isPdf(w)?[0]:Array.from(el.querySelectorAll('[data-dline]'),
       (line,i)=>i?line.getBoundingClientRect().top-top:0)
     return [...lines,el.scrollHeight]
   }
   function duoPosition(w,i){
     const el=duoScroll(i)
     if(el?.clientHeight&&!w.restore){
       const offsets=duoOffsets(el,w),y=Math.max(0,el.scrollTop)
       let j=0
       while(j+2<offsets.length&&offsets[j+1]<=y)j++
       const fraction=Math.round(10000*Math.min(1,(y-offsets[j])/Math.max(1,offsets[j+1]-offsets[j])))
       w.position={chapter:w.book.chapter,ordinal:isPdf(w)?w.page:j+1,fraction,image:w.image}
     }
     return {...w.position}
   }
   function duoLoad(item,pos,done){
     const key={book:item.book,version:item.version,chapter:pos.chapter}
     return send('bookOpen',key,data=>{
       const book=readChapter(data,key)
       check(item.rev===book.item.rev&&rowAt({book},pos.ordinal))
       const w={book,position:pos,page:pos.ordinal,image:pos.image,restore:true}
       if(isPdf(w)&&(w.image||!rowAt(w,w.page).text)){
         send('bookPdfRender',{...journalKey(item),pages:[w.page]},r=>{
           check(validPlate(r.images[w.page]))
           w.src=r.images[w.page]
           done(w)
         })
       }else done(w)
     })
   }
   function duoStart(o,items,rows,detail,n=detail?.rev){
     const v=detail?.history[n-1]
     const d={id:detail?.id||'',rev:detail?.rev||0,history:detail?.history||[],question:detail?.question||o.question.trim(),
       tab:'ai',side:0,rail:false,papers:[],dirty:!!v&&n!==detail.rev,review:v?.review,reviewKey:v?.review?'version-'+n:'',
       stance:v?.stance||(rows.every(g=>g.length)?'综合两方':'未解问题'),view:v?.view||'',reason:v?.reason||'',pending:v?.pending||''}
     function open(i){
       const list=v?v.rows.filter(p=>p.source[0]===duoCode(i)):rows[i]
       const first=list[0],position=v?.positions[i]||{chapter:first?.anchor.chapter||'c1',ordinal:first?.ordinal||1,fraction:0,image:false}
       return duoLoad(items[i],position,w=>{
         d.papers.push({...w,rows:list,target:!v&&first?.ordinal})
         if(i===0){open(1);return}
         if(o.duo){
           d.notice='已取回第 '+n+' 版。修改后保存将追加第 '+(d.rev+1)+' 版。'
           d.tab='write';d.rail=true
         }
         o.duo=d
       })
     }
     return open(0)
   }
   function duoTurn(d,i,pos,focus=null){
     const w=d.papers[i]
     const back=focus?(w.back||duoPosition(w,i)):null
     d.clip=null
     function change(next){
       d.papers[i]={...next,position:pos,page:pos.ordinal,image:pos.image,restore:true,back,focus,
         rows:w.rows,target:focus?pos.ordinal:null}
       d.side=i;d.rail=false
     }
     if(pos.chapter!==w.book.chapter||isPdf(w))return duoLoad(w.book.item,pos,change)
     change(w);draw()
   }
   function duoAlign(d){
     // Prefer opposing passages if available. Install the new pair only once both are ready.
     const {evidence}=d.review.data,refs=d.review.refs
     const support=evidence.find(e=>e.role==='支持'&&evidence.some(x=>x.source[0]!==e.source[0]&&x.role==='反驳'))
     const pair=[],backs=d.papers.map((w,i)=>w.back||duoPosition(w,i))
     function open(i){
       const w=d.papers[i],side=evidence.filter(e=>e.source[0]===duoCode(i))
       const key=support&&(side.includes(support)?support:side.find(e=>e.role==='反驳'))
       const source=(key||side[0]).source
       const focus=refs[source],ordinal=w.rows[Number(source[1])-1].ordinal
       return duoLoad(w.book.item,{chapter:focus.chapter,ordinal,fraction:0,image:w.image},paper=>{
         pair.push({...paper,focus,rows:w.rows,target:ordinal,back:backs[i]})
         if(i===0){open(1);return}
         d.papers=pair;d.rail=false
       })
     }
     return open(0)
   }
   function duoChapter(d,i,index){
     const w=d.papers[i],pdf=isPdf(w)
     const chapter=pdf?w.book.chapter:w.book.contents[index]?.chapter
     if(!chapter||pdf&&!rowAt(w,index+1))return
     return duoTurn(d,i,{chapter,ordinal:pdf?index+1:1,fraction:0,image:w.image})
   }
   function duoScope(d){
     return {id:d.id,rev:d.rev,question:d.question,sides:d.papers.map(w=>({...journalKey(w.book.item),anchors:w.rows.map(p=>p.anchor)}))}
   }
   function duoFail(message){failure=message;draw()}
   function duoCapture(d,i){
     if(pending||d.preview)return
     const anchors=captureLines(root,d.papers[i],i)
     if(!anchors.length)return
     d.side=i;d.clip={i,anchors};d.notice='';failure=''
     draw()
   }
   function duoSelect(d,i,rows){
     const w=d.papers[i]
     if(rows.length>3)return duoFail('每本最多三处证据，请先撤下其他选文。')
     if(rows.some(p=>Array.from(p.text.trim()).length<2||p.anchor.end-p.anchor.start>640))
       return duoFail('每处选文需为 2 至 640 字，请划选其中一句。')
     if(rows.some(({anchor:a},j)=>rows.slice(0,j).some(({anchor:b})=>a.chapter===b.chapter&&a.block===b.block&&a.start<b.end&&a.end>b.start)))
       return duoFail('选文与已有证据重叠。请先撤下原选文。')
     if(d.review&&!window.confirm('变更选文会移除本轮 AI 辨析，保留个人观点和之前保存的版本。继续吗？'))return
     w.rows=rows;d.dirty=true;d.clip=null;d.tab='ai';d.preview=null
     d.review=null;d.reviewKey='';d.rail=false
     d.papers.forEach(p=>p.focus=null)
     if(!d.papers.every(p=>p.rows.length))d.stance='未解问题'
     draw('dTop')
   }
   function duoSave(o,d){
     const {stance,view,reason,pending:question,reviewKey}=d
     if(stance==='未解问题'&&!question.trim())return duoFail('请记下还需查证的问题。')
     if(stance!=='未解问题'&&!view.trim())return duoFail('请写下自己的判断。')
     return send('bookPairSave',{...duoScope(d),positions:d.papers.map(duoPosition),stance,view,reason,pending:question,reviewKey},detail=>{
       const {id,rev,history,versions,question}=detail,v=history.at(-1)
       Object.assign(d,{id,rev,history,question,dirty:false,reviewKey:v.review?'version-'+rev:'',
         notice:'第 '+rev+' 版已保存到本机 · 两侧阅读位置已保留',tab:'log'})
       o.pairs=[{id,rev,versions,question,updated:v.at,stance},...o.pairs.filter(r=>r.id!==id)]
       if(o.mode==='material')o.dirty=false
       return 'dTop'
     })
   }
   function duoAction(o,key){
     const d=o.duo,[cmd,a,b]=key.split('-'),i=Number(a),j=Number(b),w=d.papers[i]
     d.notice=''
     if(key==='dCancel'||key==='cancel'||key==='dBack'&&d.preview){
       d.preview=null;return draw('dTop')
     }
     const leave=()=>!d.dirty||window.confirm('本次修订还没有保存。确定放弃未保存的内容？')
     if(key==='dBack'){
       if(!leave())return
       delete o.duo
       return draw('rRestore')
     }
     if(cmd==='dTab'||key==='dRead'||cmd==='dSide'){
       d.preview=null;d.clip=null;d.rail=cmd==='dTab'
       if(cmd==='dSide')d.side=i
       if(d.rail)d.tab=a
       return draw('dTop')
     }
     if(cmd==='dVersion'){
       if(leave())return duoStart(o,d.papers.map(p=>p.book.item),[],d,i)
       return
     }
     if(cmd==='dPrev'||cmd==='dNext'){
       const at=isPdf(w)?w.page-1:w.book.contents.findIndex(c=>c.chapter===w.book.chapter)
       return duoChapter(d,i,at+(cmd==='dPrev'?-1:1))
     }
     if(key==='dAlign'&&d.review)return duoAlign(d)
     if(cmd==='dImage')return duoTurn(d,i,{...duoPosition(w,i),image:!w.image,fraction:0},w.focus)
     if(cmd==='dReturn')return duoTurn(d,i,w.back)
     if(cmd==='dQuote'||cmd==='dCite'){
       const p=w.rows[j],anchor=cmd==='dQuote'?d.review.refs[duoRef(i,j)]:p.anchor
       return duoTurn(d,i,{chapter:anchor.chapter,ordinal:p.ordinal,image:w.image,fraction:0},anchor)
     }
     if(cmd==='dDrop')return duoSelect(d,i,w.rows.filter((_,k)=>j!==k))
     if(cmd==='dPick'){
       const p=rowAt(w,j),index=w.rows.findIndex(r=>trailSame(p,r))
       return duoSelect(d,i,index<0?[...w.rows,p]:w.rows.filter((_,k)=>index!==k))
     }
     if(key==='dClear'){d.clip=null;return draw()}
     if(key==='dInclude'||key==='dInk'){
       const {i,anchors}=d.clip,p=d.papers[i]
       if(key==='dInclude')return duoSelect(d,i,[...p.rows,...anchors.map(a=>sliceRow(rowAt(p,spanId(p,a)),a))])
       if(anchors.length>6)return duoFail('一次划线最多跨六段，请缩小选区。')
       if(penMarks(p).some(m=>m.anchors.length===anchors.length&&m.anchors.every((a,j)=>sameSpan(a,anchors[j]))))
         return duoFail('这里已有划线。')
       return send('bookMarkSave',{...editRef(p),kind:'highlight',anchors,color:'jade',thought:''},data=>{
         checkLocal(p,data)
         p.book.marks.unshift(data.mark)
         const original=local.read?.book
         if(original?.version===p.book.version)original.marks.unshift(data.mark)
         d.clip.saved=true;d.notice='已在原书划线，仍可选作本次证据。'
       })
     }
     if(cmd==='dStance'){d.stance=duoStances[i];d.dirty=true;return draw()}
     if(key==='dSave'){d.rail=true;return duoSave(o,d)}
     if(key==='dDetach'){
       d.review=null;d.reviewKey='';d.dirty=true
       d.papers.forEach(p=>p.focus=null)
       return draw('dTop')
     }
     if(key==='dCheck'||key==='dPreview'){
       const hypothesis=key==='dCheck'?d.view.trim():''
       if(key==='dCheck'&&!hypothesis)return duoFail('先写下要检验的判断。')
       d.rail=true;d.clip=null
       return send('bookPairPreview',{...duoScope(d),hypothesis},data=>{
         d.preview={...data,hypothesis}
         return 'dTop'
       })
     }
     if(key==='dGenerate'&&d.preview?.ticket){
       const {hypothesis,ticket}=d.preview
       delete d.preview.ticket
       return send('bookPairGenerate',{...duoScope(d),hypothesis,ticket},data=>{
         Object.assign(d,{review:data.review,reviewKey:data.reviewKey,dirty:true,preview:null,tab:'ai'})
         for(const p of d.papers)p.focus=null
         return 'dTop'
       })
     }
   }
   function drawDuo(style,focus){
     const d=local.trail.duo
     d.papers.forEach((w,i)=>{if(!w.restore)duoPosition(w,i)})
     const top=focus!=='dTop'&&root.querySelector('.dContent')?.scrollTop
     const open=Array.from(root.querySelectorAll?.('.dContent details')||[],el=>el.open)
     wiring.disconnect()
     root.innerHTML=style+duoView(d,pending,failure)
     if(pending)root.querySelectorAll?.('button:not([data-do=cancel]),textarea,select').forEach(el=>el.disabled=true)
     if(focus!=='dTop')root.querySelectorAll?.('.dContent details').forEach((el,i)=>el.open=!!open[i])
     if(top)root.querySelector('.dContent').scrollTop=top
     d.papers.forEach((w,i)=>{
       const el=duoScroll(i)
       if(!el?.clientHeight)return
       const offsets=duoOffsets(el,w),j=isPdf(w)?0:w.position.ordinal-1
       el.scrollTop=offsets[j]+w.position.fraction*(offsets[j+1]-offsets[j])/10000
       const line=el.querySelector(`[data-dline="${w.target}"]`)
       const target=w.target&&(line?.querySelector('mark')||line||el.querySelector('.foundPdf'))
       if(target)el.scrollTop+=target.getBoundingClientRect().top-el.getBoundingClientRect().top-el.clientHeight*.25
       w.target=null;w.restore=false
     })
   }

   function tableStart(o,detail){
     const d=o.duo,history=detail?.history||[],last=history.at(-1)
     const groups=detail?detail.versions.map((v,i)=>({item:o.books.find(b=>b.version===v),
       rows:last.rows.filter(r=>r.source[0]==='ABC'[i])})):
       d?d.papers.map(w=>({item:w.book.item,rows:w.rows.slice()})):o.chosen.map(c=>({item:c.item,rows:c.rows.slice()}))
     const rounds=history.filter(h=>h.round).map(h=>({...h.round,rows:h.rows}))
     const question=detail?.question||d?.question||o.question.trim()
     o.table={id:detail?.id||'',rev:detail?.rev||0,panel:detail?.panel||(/账|利润|成本|生意|回款/.test(question)?'经营':'研读'),
       history,rounds,groups,question,roundKey:'',tab:'talk',index:Math.max(0,rounds.length-1),
       draft:{...last?.draft||tableEmpty()},decisions:{...last?.decisions||tableEmpty()},undo:{},
       ask:'',focus:rounds.at(-1)?.data.open.length?1:0,target:0,axis:'',dirty:false,only:false,paused:false}
     if(!d)o.scroll=root.querySelector('.rDesk .libBody')?.scrollTop
     else d.papers.forEach(duoPosition)
   }
   function tableScope(t){
     return {id:t.id,rev:t.rev,panel:t.panel,question:t.question,picks:t.groups.map(g=>({
       ...journalKey(g.item),anchors:g.rows.map(p=>p.anchor)
     }))}
   }
   function tableRequest(t){
     return {...tableScope(t),focus:t.focus,ask:t.ask.trim(),target:t.target}
   }
   function tableFail(msg){failure=msg;draw()}
   function tableBrowse(t,i,offset=0){
     t.proof=null;t.tab='source'
     return send('bookRouteClues',{...journalKey(t.groups[i].item),question:t.question,offset},page=>{
       t.picker={i,page}
       return 'tSource'
     })
   }
   function tableLocate(t,p,code){
     const {anchor:a,ordinal}=p,key={book:a.book,version:a.version,chapter:a.chapter}
     t.picker=null
     return send('bookOpen',key,data=>{
       const book=readChapter(data,key)
       check(matches(book.paragraphs[ordinal-1],a,p.quote||p.text))
       t.proof={book,code,anchor:a,ordinal};t.tab='source'
       return 'tProof'
     })
   }
   function tableSave(o,t){
     const body={...tableScope(t),draft:t.draft,decisions:t.decisions,roundKey:t.roundKey}
     return send('bookTableSave',body,data=>{
       const {id,rev,history,panel,versions,question}=data,h=history.at(-1)
       Object.assign(t,{id,rev,history,draft:{...h.draft},roundKey:'',dirty:false,undo:{},preview:null,
         notice:'已保存第 '+rev+' 版研读稿 · '+t.rounds.length+' 轮讨论'+(t.ask.trim()?' · 未发送的插话暂留页面':'')})
       if(h.round)t.rounds[t.rounds.length-1]={...h.round,rows:h.rows}
       if(!o.duo&&o.mode==='material')o.dirty=false
       o.tables=[{id,rev,versions,question,panel,rounds:t.rounds.length,updated:h.at},...o.tables.filter(r=>r.id!==id)]
     })
   }
   function tableInput(t,key,value){
     if(t.paused||t.preview)return
     const k=key.slice(2)
     if(k==='ask')t.ask=value
     else if(Object.hasOwn(tableFields,k)){
       t.draft[k]=value;t.dirty=true
       if(t.decisions[k])t.decisions[k]='改写'
       delete t.undo[k]
       const suggestion=root.querySelector(`[data-suggest="${k}"]`)
       if(suggestion)suggestion.innerHTML=tableSuggestion(t,k)
       const save=q('tSave')
       if(save&&!save.textContent.endsWith('·'))save.append(' ·')
     }
     t.notice=''
     const msg=root.querySelector('.tDesk .jNotice')
     if(msg)msg.hidden=true
   }
   function tableSelect(t,key,value){
     if(key==='axis'){t.axis=value;return draw('tTalk')}
     if(key==='round')return tableRound(t,Number(value))
     if(key==='focus')t.focus=Number(value)
     if(key==='target')t.target=Number(value)
     draw()
   }
   function tableRound(t,index,turn){
     Object.assign(t,{index,only:false,axis:'',tab:'talk',proof:null})
     return draw(turn?'tTurn-'+turn:'tTalk')
   }
   function tableAction(o,key){
     const t=o.table,[cmd,a,b]=key.split('-'),i=Number(a),r=t.rounds[t.index],latest=t.rounds.at(-1)
     t.notice=''
     if(key==='cancel'||key==='tPause'){
       t.paused=key==='cancel'||!t.paused;t.preview=null;t.picker=null
       if(key==='cancel')t.notice='已停止等待。本轮即使稍后返回也不会写入手稿。'
       return draw()
     }
     if(key==='tBack'){
       if(t.preview){t.preview=null;return draw('tTalk')}
       if(t.proof||t.picker){t.proof=null;t.picker=null;return draw('tSource')}
       if((t.dirty||t.ask.trim())&&!window.confirm('还有未保存的圆桌内容或未发送的插话，确定离开？'))return
       delete o.table
       if(o.duo)o.duo.papers.forEach(w=>w.restore=true)
       return draw('rRestore')
     }
     if(cmd==='tTab'){t.tab=a;return draw()}
     if(key==='tCancel'){t.preview=null;return draw('tTalk')}
     if(key==='tCloseProof'){t.proof=null;t.tab='talk';return draw('tSource')}
     if(key==='tClosePicker'){t.picker=null;t.tab='talk';return draw('tSource')}
     if(key==='tHistory'){t.showHistory=!t.showHistory;return draw('tDraft')}
     if(key==='tOnly'){t.only=!t.only;return draw('tTalk')}
     if(key==='tAll')return tableRound(t,t.index)
     if(cmd==='tRound')return tableRound(t,i)
     if(cmd==='tReply')return tableRound(t,t.index,i)
     if(cmd==='tOrigin')return tableRound(t,t.rounds.length-1,i)
     if(cmd==='tSource')return tableLocate(t,tableRow(t,a),a)
     if(cmd==='tRef'){
       const ref=r.data.turns[i].refs[Number(b)]
       return tableLocate(t,ref,ref.source)
     }
     if(key==='tSave'){
       if(t.preview)return tableFail('请先完成或关闭请求预览。')
       return tableSave(o,t)
     }
     if(t.paused)return tableFail('圆桌已暂停，请先继续研读。')
     if(key==='tGenerate'&&t.preview?.ticket){
       const ticket=t.preview.ticket
       delete t.preview.ticket
       return send('bookTableGenerate',{...tableRequest(t),ticket},data=>{
         t.rounds.push({...data.round,number:t.rounds.length+1})
         Object.assign(t,{index:t.rounds.length-1,roundKey:data.roundKey,preview:null,dirty:true,
           target:0,ask:'',only:false,axis:'',focus:data.round.data.open.length?1:0,tab:'talk',
           showHistory:false,undo:{},before:t.decisions,decisions:tableEmpty()})
         return 'tNew'
       })
     }
     if(t.preview)return tableFail('请先返回修改，再调整圆桌内容。')
     if(cmd==='tRestore'){
       if(!window.confirm('取回第 '+(i+1)+' 版的三段文字？将替换当前编辑区，保留全部已保存版本和发言。'))return
       Object.assign(t,{showHistory:false,draft:{...t.history[i].draft},dirty:true,decisions:tableEmpty(),undo:{}})
       return draw('tDraft')
     }
     if(['tAccept','tKeep','tUndo'].includes(cmd)){
       if(cmd==='tUndo'){
         if(!t.undo[a])return
         t.draft[a]=t.undo[a].text;t.decisions[a]=t.undo[a].state;delete t.undo[a]
       }else{
         const previous=t.undo[a]
         t.undo[a]={text:t.draft[a],state:t.decisions[a]}
         if(cmd==='tAccept')t.draft[a]=latest.data.suggestions[a].text
         else if(t.decisions[a]==='采纳'&&previous)t.draft[a]=previous.text
         t.decisions[a]=cmd==='tAccept'?'采纳':'保留'
       }
       t.dirty=true
       return draw()
     }
     if(key==='tDiscard'&&t.roundKey){
       if(!window.confirm('舍弃尚未保存的本轮发言和建议？编辑区的文字会保留。'))return
       t.rounds.pop()
       const decisions={...t.before}
       for(const k in decisions)if(decisions[k]==='采纳'&&t.rounds.at(-1)?.data.suggestions[k].text!==t.draft[k])decisions[k]='改写'
       Object.assign(t,{roundKey:'',undo:{},decisions,focus:latest.topic.focus,ask:latest.topic.ask,target:latest.topic.target})
       return tableRound(t,Math.max(0,t.rounds.length-1))
     }
     if(cmd==='tIssue'){
       const issue=r.data.open[i]
       if(r===latest)t.focus=i+1
       return tableRound(t,t.index,issue.turn)
     }
     if(t.roundKey)return tableFail('请先保存本轮，再补充材料或继续追问。')
     if(cmd==='tPanel'&&!t.rev){t.panel=i?'经营':'研读';t.dirty=true;return draw()}
     if(cmd==='tWho'||cmd==='tAsk'){
       if(latest&&!latest.data.open.length)return tableFail('本轮没有留下分歧，可整理研读稿。')
       if(cmd==='tAsk'){
         const v=r.data.turns[i],at=r.data.open.findIndex(q=>q.turn===i+1)
         t.target=v.who
         if(at>=0)t.focus=at+1
         if(!t.ask.trim()){
           const chars=Array.from(v.text)
           t.ask='你提到「'+chars.slice(0,74).join('').replace(/[。？！]$/,'')+(chars.length>74?'…':'')+'」，新增依据会怎样影响这个判断？'
         }
       }else t.target=t.target===i?0:i
       t.tab='talk';t.index=Math.max(0,t.rounds.length-1)
       return draw('tAsk')
     }
     if(cmd==='tAdd')return tableBrowse(t,i)
     if(key==='tEarlier'||key==='tLater'){
       const {i,page}=t.picker
       return tableBrowse(t,i,Math.max(0,page.offset+(key==='tEarlier'?-8:page.rows.length)))
     }
     if(cmd==='tToggle'||cmd==='tDrop'){
       const rows=t.groups[cmd==='tDrop'?i:t.picker.i].rows
       const p=cmd==='tDrop'?rows[Number(b)]:t.picker.page.rows[i]
       const at=rows.findIndex(row=>trailSame(row,p))
       if(at>=0)rows.splice(at,1)
       else{
         if(rows.length>=3)return tableFail('每本书最多选三处，请先撤下一处。')
         rows.push(p)
       }
       t.dirty=true
       return draw()
     }
     if(key==='tPreview'){
       if(t.groups.filter(g=>g.rows.length).length<2)return tableFail('请在至少两本书中补充原文。')
       if(!t.rev&&t.groups.some(g=>!g.rows.length))return tableFail('请为每本书补充原文，或回到选材页撤书。')
       t.picker=null;t.proof=null;t.tab='talk'
       return send('bookTablePreview',tableRequest(t),data=>{t.preview=data;return 'tTalk'})
     }
   }
   function drawTable(style,focus){
     const t=local.trail.table
     const panes=['tSources','tTalk','tDraft']
     const body=name=>root.querySelector('.'+name+' .tScroll')
     t.scroll??={}
     for(const name of panes){
       const prev=body(name)
       if(prev?.clientHeight)t.scroll[name]=prev.scrollTop
     }
     wiring.disconnect()
     root.innerHTML=style+tableView(t,pending,failure)
     if(pending)root.querySelectorAll?.('button:not([data-do=cancel]),textarea,input,select').forEach(el=>el.disabled=true)
     if(t.preview)root.querySelectorAll?.('.tDraft button,.tDraft textarea,.tGuests button,.tSave').forEach(el=>el.disabled=true)
     for(const name of panes){
       const el=body(name)
       if(focus==='tNew'||focus===name||name==='tSources'&&focus==='tSource')t.scroll[name]=0
       if(el)el.scrollTop=t.scroll[name]||0
     }
     const target=focus==='tProof'?root.querySelector('.tSource mark'):
       focus?.startsWith('tTurn-')?root.querySelector(`[data-turn="${Number(focus.slice(6))}"]`):null
     if(target){
       const el=target.closest('.tScroll')
       el.scrollTop+=target.getBoundingClientRect().top-el.getBoundingClientRect().top-el.clientHeight*.15
       target.classList.add('tLocated')
     }
     if(focus==='tAsk')root.querySelector('[data-field="t-ask"]')?.focus({preventScroll:true})
   }

   function dispatchStart(key,destination){
     const l=local,source=key==='xJournal'?l.journal.detail:key==='xDuo'?l.trail.duo:key==='xTable'?l.trail.table:null
     const kind={xJournal:'outcome',xDuo:'pair',xTable:'table'}[key]
     if(source&&source.dirty){failure='请先保存当前修订，再发起协作。';return draw()}
     const position=root.querySelector('.libBody')?.scrollTop
     if(l.trail?.duo&&!l.trail.table)l.trail.duo.papers.forEach(duoPosition)
     return send('bookDispatches',{},data=>{
       const x=l.dispatch={...data,mode:'home',filter:'',term:'',active:0,position}
       if(!source)return
       const item=x.items.find(v=>v.kind===kind&&v.id===source.id&&v.rev===source.rev)
       if(!item){failure='记录已变化，请重新选择研读。';return}
       dispatchOpen(x,item,kind==='outcome'?l.journal.entry+1:item.count,destination)
     })
   }
   function dispatchOpen(x,item,entry,destination){
     const ref={id:item.id,kind:item.kind,rev:item.rev,entry}
     return send('bookDispatchOpen',ref,source=>{
       Object.assign(x,{mode:'write',source,item,entry,ref,part:destination?'judgment':'question',index:source.rows.length?0:-1,
         to:destination||x.to||'review',named:false,include:false,preview:null,proof:null})
       dispatchReset(x)
       return 'xStart'
     })
   }
   function dispatchReset(x){
     const text=x.source.parts.find(v=>v.key===x.part).text
     const long=Array.from(text).length>400
     Object.assign(x,{dirty:false,undo:{},ai:null,summary:long?'':text,pending:'',purpose:dispatchTarget(x,x.to).goal,
       notice:long?'所选段落超过 400 字，请自行提炼或请 AI 拟稿。':''})
   }
   const dispatchLeave=x=>!x.dirty||window.confirm('未发送的协作内容只在本页保留，确定放弃修改？')
   function dispatchLoad(x,mode,selected,notice=''){
     return send('bookDispatches',{},data=>{
       const active=Math.max(0,data.letters.findIndex(h=>selected?h.id===selected:h.effective==='已回执'))
       local.dispatch={...data,mode,active,term:'',filter:'',notice,position:x.position}
       return 'xStart'
     })
   }
   function dispatchFilter(x){
     if(x.mode==='mail'){
       x.active=x.letters.findIndex(h=>dispatchMatches(x,h))
       x.trace=null
       const selected=root.querySelector('.xSelected'),h=x.letters[x.active]
       if(selected)selected.innerHTML=h?dispatchReceipt(x,h):dispatchEmpty('请调整筛选条件')
     }
     const list=root.querySelector('.xRows')
     if(list){list.innerHTML=dispatchList(x);list.scrollTop=0}
   }
   function dispatchInput(x,key,value){
     const k=key.slice(2)
     if(k==='term'){
       x.term=value
       dispatchFilter(x)
       return
     }
     if(k==='reason'&&x.withdraw){x.reason=value;x.dirty=!!value;return}
     if(x.mode!=='write'||!Object.hasOwn(dispatchFields,k)&&k!=='until')return
     x[k]=value;x.dirty=true
     if(Object.hasOwn(x.undo,k)){
       delete x.undo[k]
       const b=q('xUndo-'+k)
       if(b){b.dataset.do='xUse-'+k;b.textContent='采纳'}
     }
   }
   function dispatchChange(x,k,value){
     if(k==='filter'){x.filter=value;return dispatchFilter(x)}
     if(x.mode!=='write')return
     if(k==='named')x.named=value
     if(k==='entry'||k==='part'){
       if(!dispatchLeave(x))return draw()
       if(k==='entry')return dispatchOpen(x,x.item,Number(value))
       x.part=value;x.include=false;x.named=false
       dispatchReset(x)
     }
     if(k==='to'||k==='index'||k==='include'){
       if(k==='to'){
         if(x.to===value)return
         const initial=x.purpose===dispatchTarget(x,x.to).goal
         x.to=value
         if(initial)x.purpose=dispatchTarget(x,value).goal
       }
       if(k==='index'){x.index=Number(value);x.include=false;x.named=false}
       if(k==='include')x.include=value
       x.undo={};x.ai=null
       x.notice=x.dirty?'已保留你的文字，请按新范围核对用途、摘要和待核项。':''
     }
     draw()
   }
   function dispatchAction(x,key){
     const [cmd,a]=key.split('-'),h=x.letters[x.active]
     const ptr=h&&{id:h.id,rev:h.rev}
     const selection=()=>({...x.ref,part:x.part,index:x.index,to:x.to,stamp:x.source.stamp})
     const letter=()=>({...selection(),summary:x.summary,pending:x.pending,purpose:x.purpose,until:x.until,named:x.named})
     x.notice=''
     if(key==='cancel'||key==='xEdit'){
       x.preview=null;x.mode='write'
       if(key==='cancel')x.notice='已停止等待，迟到的建议不会改动协作函。'
       return draw('xEditor')
     }
     if(key==='xProofClose'){x.proof=null;return draw('xReturn')}
     if(key==='xBack'){
       if(x.proof)return dispatchAction(x,'xProofClose')
       if(x.preview)return dispatchAction(x,'xEdit')
       if(!dispatchLeave(x))return
       delete local.dispatch
       local.trail?.duo?.papers.forEach(w=>w.restore=true)
       draw()
       const body=root.querySelector('.libBody')
       if(body&&x.position)body.scrollTop=x.position
       return
     }
     if(['xMail','xHome','xRefresh'].includes(key)){
       if(!dispatchLeave(x))return
       return dispatchLoad(x,key==='xRefresh'?x.mode:key==='xMail'?'mail':'home',key==='xRefresh'?h?.id:undefined)
     }
     if(cmd==='xOpen')return dispatchOpen(x,x.items[Number(a)],x.items[Number(a)].count)
     if(cmd==='xLetter'){
       if(!dispatchLeave(x))return
       Object.assign(x,{active:Number(a),trace:null,withdraw:false,reason:'',dirty:false})
       return draw('xReceipt')
     }
     if(key==='xTrace'){
       if(x.trace){x.trace=null;return draw()}
       return send('bookLetterTrace',ptr,t=>{x.trace=t;return 'xTrace'})
     }
     if(key==='xLocate'){
       const p=x.mode==='mail'?x.trace.row:x.source.rows[x.index],{book,version,chapter}=p.anchor
       const k={book,version,chapter}
       x.previous=root.querySelector('.xDesk .libBody')?.scrollTop
       return send('bookOpen',k,data=>{
         const b=readChapter(data,k)
         check(matches(b.paragraphs[p.ordinal-1],p.anchor,p.text))
         x.proof={book:b,anchor:p.anchor,ordinal:p.ordinal}
         return 'xProof'
       })
     }
     if(key==='xWithdraw'){
       Object.assign(x,{withdraw:!x.withdraw,reason:'',dirty:false})
       return draw(x.withdraw?'xWithdrawNow':null)
     }
     if(key==='xWithdrawNow'&&x.withdraw)return send('bookLetterWithdraw',{...ptr,reason:x.reason},()=>{
       x.withdraw=false;x.dirty=false
       dispatchLoad(x,'mail',h.id,'已撤回授权，历史副本可能保留。')
     })
     if(cmd==='xPart'&&x.part!==a)return dispatchChange(x,'part',a)
     if(cmd==='xTo')return dispatchChange(x,'to',a)
     if(cmd==='xUse'||cmd==='xUndo'){
       if(cmd==='xUse'){x.undo[a]=x[a];x[a]=x.ai.suggestion[a]}
       else{x[a]=x.undo[a];delete x.undo[a]}
       x.dirty=true;return draw()
     }
     if(key==='xAI')return send('bookDispatchPreview',{...selection(),include:x.include},v=>{
       x.preview=v;x.mode='ai';return 'xEditor'
     })
     if(key==='xGenerate'&&x.mode==='ai'&&x.preview.ticket){
       const ticket=x.preview.ticket
       delete x.preview.ticket
       return send('bookDispatchGenerate',{...selection(),include:x.include,ticket},v=>{
         Object.assign(x,{ai:v,preview:null,mode:'write',undo:{}})
         return 'xEditor'
       })
     }
     if(key==='xCheck')return send('bookLetterPreview',letter(),v=>{
       x.preview=v;x.mode='check';return 'xEditor'
     })
     if(key==='xSend'&&x.mode==='check'&&x.preview.confirmation){
       const confirmation=x.preview.confirmation
       delete x.preview.confirmation
       return send('bookLetterSend',{...letter(),confirmation},result=>{
         x.dirty=false;x.preview=null;x.mode='mail';x.notice='协作已登记，编号 '+result.id
         dispatchLoad(x,'mail',result.id,'协作已登记 · '+result.status+'　'+result.id)
       })
     }
   }
   function drawDispatch(style,focus){
     const x=local.dispatch
     const scroll=root.querySelector('.xDesk .libBody')?.scrollTop
     const offset=root.querySelector('.xRows')?.scrollTop
     wiring.disconnect()
     root.innerHTML=style+dispatchView(x,pending,failure)
     if(pending)root.querySelectorAll?.('button:not([data-do=cancel]),input,textarea,select').forEach(el=>el.disabled=true)
     if(x.withdraw)root.querySelectorAll?.('.xSearch input,.xSearch select').forEach(el=>el.disabled=true)
     if(x.preview)root.querySelectorAll?.('.xRail button,.xRail select').forEach(el=>el.disabled=true)
     const body=root.querySelector('.xDesk .libBody'),list=root.querySelector('.xRows')
     if(list&&offset&&focus!=='xStart')list.scrollTop=offset
     if(!body)return
     body.scrollTop=focus==='xReturn'?x.previous||0:focus==='xStart'?0:scroll||0
     if(focus==='xProof')root.querySelector('.xProof mark')?.scrollIntoView({block:'center'})
     const dest={xTrace:'.xTrace',xWithdrawNow:'.xTrace:last-child',xEditor:'.xPaper',xReceipt:'.xReceipt'}[focus]
     if(dest)root.querySelector(dest)?.scrollIntoView({block:'start'})
   }

   function localVoices(){
     try{
       if(!window.SpeechSynthesisUtterance)return []
       return (window.speechSynthesis?.getVoices()||[]).filter(v=>v.localService===true&&v.voiceURI&&v.lang)
     }catch{return []}
   }
   function lsStart(w){
     const rows=genreRows(w)
     if(!rows.length||rows.length>6||rowLength(rows)>4000||rows.some(p=>!p.text.trim()||isPdf(w)&&Array.from(p.text.trim()).length<2)){
       failure='请先选取 1 至 6 处文字，合计不超过 4,000 字。PDF 每处至少两字。'
       return draw()
     }
     const cues=listeningCues(rows)
     const l=local.listen={rows,cues,index:0,token:0,state:'ready',rate:1,title:w.book.title,edition:w.book.edition,
       scroll:root.querySelector('main')?.scrollTop,side:root.querySelector('.right')?.scrollTop}
     w.resize?.disconnect()
     l.refresh=()=>{
       if(signal.aborted||local?.listen!==l)return
       const voices=localVoices()
       if(l.voice&&!voices.some(v=>v.voiceURI===l.voice)){
         silence(l,'本机声音已变化，请重新选择。')
         l.voice=null
       }
       if(l.voice===undefined)l.voice=(voices.find(v=>/^zh[-_]/i.test(v.lang))||voices[0])?.voiceURI
       draw('lsTrack')
     }
     window.speechSynthesis?.addEventListener?.('voiceschanged',l.refresh)
     l.refresh()
   }
   function silence(l,notice=''){
     l.token++
     l.state='paused';l.notice=notice
     const line=l.line
     l.line=null
     if(line){
       line.onend=line.onerror=null
       window.speechSynthesis.cancel()
     }
   }
   function lsLeave(l){
     silence(l)
     window.speechSynthesis?.removeEventListener?.('voiceschanged',l.refresh)
     delete local.listen
   }
   function lsInterrupt(){
     const l=local?.listen
     if(!l||!['checking','playing'].includes(l.state))return
     silence(l,'已暂停。返回后可从本句重读。')
     draw('lsTrack')
   }
   window.addEventListener?.('pagehide',lsInterrupt,{signal})
   window.addEventListener?.('blur',lsInterrupt,{signal})
   document.addEventListener('visibilitychange',()=>{if(document.hidden)lsInterrupt()},{signal})
   signal.addEventListener('abort',()=>{if(local?.listen)lsLeave(local.listen)},{once:true})
   async function lsPlay(l){
     const synth=window.speechSynthesis,token=++l.token,w=local.read
     const current=()=>!signal.aborted&&local?.listen===l&&l.token===token
     const cue=l.cues[l.index],row=l.rows[cue.row],anchors=[row.anchor]
     const fail=msg=>{
       if(current()){silence(l,msg);draw('lsTrack')}
     }
     l.state='checking';l.notice=''
     draw('lsTrack')
     // Re-resolve the selected span for each utterance, including one-character PDF cues.
     try{
       const data=await request('bookSelection',{scene:'read',...sourceRange(anchors),anchors,
         editionRev:w.book.item.rev,question:'听读选文'},practice)
       if(!current())return
       const p=data.paragraphs[0]
       check(data.paragraphs.length===1&&data.editionRev===w.book.item.rev&&data.format===w.book.item.format&&
         row.ordinal===p.ordinal&&matches(row,p.anchor,p.text,true)&&matches(p,cue.anchor,cue.text))
     }catch{
       if(!current())return
       lsLeave(l)
       failure='无法核对当前选文，已停止听读。请重新打开本书。'
       return draw()
     }
     if(document.hidden)return fail('页面不可见，已暂停。')
     const voice=localVoices().find(v=>v.voiceURI===l.voice)
     if(!voice)return fail('所选声音不可用，请选择本机声音。')
     if(synth.speaking||synth.pending)return fail('有其他声音正在播放，请稍后重试。')
     if(/\[\[|\]\]/.test(cue.text))return fail('本句含有可能影响语音服务的控制符，请跳到下一句。')
     try{
       const line=new window.SpeechSynthesisUtterance(cue.text)
       line.voice=voice;line.lang=voice.lang;line.rate=l.rate
       line.onerror=()=>fail('本机朗读中断，请重新选择声音或静默跟读。')
       line.onend=()=>{
         if(!current())return
         l.line=null
         if(l.index+1===l.cues.length){
           l.token++;l.state='done';l.notice='已读完选段。'
           return draw('lsTrack')
         }
         l.index++
         lsPlay(l)
       }
       l.line=line;l.state='playing'
       synth.speak(line)
       if(current())draw('lsTrack')
     }catch{fail('本机声音无法启动，请重新选择。')}
   }
   function lsAction(l,key){
     const [cmd,arg]=key.split('-'),n=Number(arg)
     if(cmd==='lsBack'||cmd==='lsLocate'){
       lsLeave(l)
       if(cmd==='lsLocate'){
         local.read.clip=null
         return visitEvidence(local.read,l.cues[l.index])
       }
       draw()
       const main=root.querySelector('main'),side=root.querySelector('.right')
       if(main)main.scrollTop=l.scroll||0
       if(side)side.scrollTop=l.side||0
       return
     }
     if(cmd==='lsPlay'){
       if(l.state==='done')l.index=0
       if(!['playing','checking'].includes(l.state)&&l.voice)return lsPlay(l)
       return
     }
     silence(l)
     if(cmd==='lsPause')l.notice='已暂停，继续时从本句重读。'
     if(cmd==='lsStop'){l.index=0;l.state='ready';l.notice='已停止并回到首句。'}
     if(cmd==='lsCue'&&l.cues[n])l.index=n
     if(cmd==='lsPrev'&&l.index>0)l.index--
     if(cmd==='lsNext'&&l.index+1<l.cues.length)l.index++
     if(cmd==='lsRate'&&listenRates[n])l.rate=listenRates[n]
     if(cmd==='lsVoice')l.voice=arg?l.voices[n]?.voiceURI:null
     draw('lsTrack')
   }
   function drawListen(style){
     const l=local.listen
     const body=root.querySelector('.lsDesk .libBody')?.scrollTop
     const scroll=root.querySelector('.lsLines')?.scrollTop
     const focused=root.activeElement?.dataset.do
     wiring.disconnect()
     l.voices=localVoices()
     root.innerHTML=style+listenDesk(l,l.voices)
     const lines=root.querySelector('.lsLines')
     if(!lines)return
     root.querySelector('.lsDesk .libBody').scrollTop=body||0
     lines.scrollTop=scroll||0
     const current=q('lsCue-'+l.index)
     const box=lines.getBoundingClientRect(),rect=current.getBoundingClientRect()
     if(rect.top<box.top||rect.bottom>box.bottom)lines.scrollTop+=rect.top-box.top-Math.max(0,(box.height-rect.height)/2)
     if(focused)(q(focused)||q('lsPause')||q('lsPlay'))?.focus({preventScroll:true})
   }

   const rpScope=w=>w.finder?.until?{until:w.finder.until}:{}
   function rpList(w,origin){
     if(rpDirty(origin)&&!window.confirm('尚有未保存内容，确定放弃并查看已存报告？'))return
     w.resize?.disconnect()
     const r=local.report={items:[],filter:origin?.filter||0,title:w.book.title,edition:w.book.edition,limited:!!w.finder?.until,
       scroll:origin?origin.scroll:root.querySelector('main')?.scrollTop,
       side:origin?origin.side:root.querySelector('.right')?.scrollTop}
     return send('bookReports',{...searchKey(w),...rpScope(w)},data=>{
       check(data.version===w.book.version&&data.editionRev===w.book.item.rev&&Array.isArray(data.items))
       r.items=data.items.filter(v=>v.version===data.version&&v.until&&withinSearch(v.until,w.finder?.until))
       return 'rpTop'
     })
   }
   const rpRef=r=>({...searchKey(local.read),...rpScope(local.read),id:r.id||'',rev:r.rev||0})
   function rpLoaded(r,data,rev,id,notice=''){
     const w=local.read,rows=data.paragraphs
     check(data.id&&(!id||id===data.id)&&data.rev===rev&&data.version===w.book.version&&
       data.editionRev===w.book.item.rev&&data.format===w.book.item.format&&Array.isArray(data.history)&&
       data.history.length===rev&&data.saveKey&&rows.length>0&&rows.length<=6&&rows.every(p=>
         p.anchor.book===w.book.book&&p.anchor.version===w.book.version&&withinSearch(p.anchor,w.finder?.until)&&
         matches(p,p.anchor,p.text,true)))
     check(data.history.every(h=>(h.evidence||[]).every(v=>v.anchor.book===w.book.book&&
       v.anchor.version===w.book.version&&withinSearch(v.anchor,w.finder?.until)&&rpRoles.includes(v.role)&&
       Array.from(v.quote).length===v.anchor.end-v.anchor.start&&v.anchor.block==='p'+v.ordinal)))
     const latest=data.history.at(-1).reviews
     const decisions=latest.map(v=>v.state==='待核'?'':v.state)
     const index=r.items?Math.max(0,decisions.findIndex(v=>v!=='已核对')):r.index
     const loaded={filter:r.filter,title:r.title,edition:r.edition,scroll:r.scroll,side:r.side,format:data.format,all:rows,rows,
       id:data.id,rev,demo:data.demo,saveKey:data.saveKey,history:data.history,question:data.question,coverage:data.coverage,
       result:data.report,runtime:{provider:data.demo?'mock':'saved'},index,decisions,
       notes:latest.map(v=>v.note),seen:new Set(),notice}
     rpValidate(loaded,loaded.result)
     check(latest.length===loaded.result.points.length)
     if(r.id&&r.rev===rev){
       // A replacement handle has no evidence visits. Carry drafts only across an unchanged report.
       check(data.question===r.question&&rpSame(latest,r.history.at(-1).reviews)&&
         JSON.stringify(data.report)===JSON.stringify(r.result)&&rows.length===r.rows.length&&
         rows.every((p,i)=>matches(r.rows[i],p.anchor,p.text,true)))
       loaded.notes=r.notes.slice()
       loaded.decisions=r.decisions.map((v,i)=>v==='已核对'?decisions[i]:v)
       loaded.notice=rpDirty(loaded)?'已重新核对 · 有未保存的内容':'已重新核对本版'
     }
     local.report=loaded
     return notice?'rpSaved':'rpNotes'
   }
   function rpStorage(r,cmd,i,n){
     if(cmd==='rpFilter'&&r.items&&[0,1,2].includes(i)){
       r.filter=i
       return draw('rpTop')
     }
     if(cmd==='rpList')return rpList(local.read,r)
     if(cmd==='rpOpen'||cmd==='rpRenew'){
       const entry=cmd==='rpRenew'&&r.renew?r:r.items?.[i]
       if(entry)return send('bookReportOpen',{...rpRef(entry),...rpScope(local.read)},data=>{
         const point=entry.pending?.find(p=>p.point===Number(n))
         if(n!==undefined)check(point&&data.report.points[point.point]?.claim===point.claim&&
           data.history.at(-1).reviews[point.point]?.state===point.state)
         const focus=rpLoaded(r,data,entry.rev,entry.id)
         if(point)local.report.index=point.point
         return focus
       })
       return
     }
     if(!r.result)return
     if(cmd==='rpSave'&&rpCanSave(r)&&!r.inHistory){
       const payload={...rpRef(r),saveKey:r.saveKey,reviews:rpReviews(r)}
       return send('bookReportSave',payload,data=>rpLoaded(r,data,payload.rev+1,r.id,'已保存 · 第 '+(payload.rev+1)+' 版'))
     }
     if(!r.id)return
     if(cmd==='rpUndo'&&rpDirty(r)&&window.confirm('放弃未保存的修改，恢复本次打开时的判断和批注？')){
       const last=r.history.at(-1).reviews
       r.notes=last.map(v=>v.note);r.decisions=last.map(v=>v.state==='待核'?'':v.state)
       r.notice='已放弃本次修改'
       return draw('rpSaved')
     }
     if(cmd==='rpHistory'){
       if(rpDirty(r)){failure='请先保存修订或放弃修改，再查看历史。';return draw()}
       delete r.find;delete r.again
       r.inHistory=true;r.compare=Math.max(0,r.rev-2);r.focus=null
       return draw('rpNotes')
     }
     if(cmd==='rpCurrent'){r.inHistory=false;return draw('rpNotes')}
     if(!r.inHistory||rpDirty(r))return
     if(cmd==='rpRestore'&&r.compare<r.rev-1&&window.confirm('将第 '+(r.compare+1)+' 版的全部判断、批注与补证恢复为第 '+(r.rev+1)+' 版？其他版本会保留。')){
       return send('bookReportRestore',{...rpRef(r),fromRev:r.compare+1},data=>
         rpLoaded(r,data,r.rev+1,r.id,'已恢复为第 '+(r.rev+1)+' 版'))
     }
     if(cmd==='rpRemove'&&window.confirm('删除这份报告及其全部 '+r.rev+' 版修订？原书、其他报告和已有备份仍会保留。')){
       return send('bookReportRemove',rpRef(r),data=>{
         check(data.removed===r.id)
         delete local.report
         return 'position'
       })
     }
   }
   function rpCite(r,i,j){
     const ref=rpProof(r,i)[j]
     if(!ref||!r.saveKey)return
     return send('bookReportCite',{...rpRef(r),saveKey:r.saveKey,point:i,ref:j},data=>{
       check(data.editionRev===local.read.book.item.rev&&data.ref?.source===ref.source&&
         data.ref.role===ref.role&&data.ref.ordinal===ref.ordinal&&data.ref.quote===ref.quote&&sameSpan(data.ref.anchor,ref.anchor)&&
         data.ref.anchor.page===ref.anchor.page)
       r.focus=ref;r.seen.add(i+'-'+j)
       return 'rpQuote'
     })
   }
   function rpStart(w){
     const all=genreRows(w)
     if(!all.length||all.length>6||rowLength(all)>4000||all.some(p=>Array.from(p.text.trim()).length<2)){
       failure='请先划选原句或点击段号。每处至少两字，最多 6 处、4,000 字。'
       return draw()
     }
     if(w.finder?.until&&all.some(p=>!withinSearch(p.anchor,w.finder.until))){
       failure='选文超过「读到此处」。请先移除超出范围的选文，或在全书查找中调整上限。'
       return draw()
     }
     w.resize?.disconnect()
     return rpReset({all,question:w.question.trim()||reportDefault,title:w.book.title,edition:w.book.edition,
       format:w.book.item.format,scroll:root.querySelector('main')?.scrollTop,side:root.querySelector('.right')?.scrollTop},all.length)
   }
   function rpReset(r,count){
     if(r.id||r.result&&!window.confirm('调整后将清空报告、核对标记和未存批注，确定继续？'))return
     const {all,question,title,edition,format,scroll,side,edited}=r
     local.report={all,question,title,edition,format,scroll,side,edited,retryCount:count,rows:all.slice(0,count)}
     return rpRequest(local.report,'Inspect')
   }
   function rpValidate(r,result){
     const refs=new Set(r.rows.map((_,i)=>'s'+(i+1)))
     check(Array.isArray(result?.points)&&result.points.length>0&&result.points.length<=5&&Array.isArray(result.gaps))
     for(const p of result.points){
       check(Array.isArray(p.support)&&p.support.length>0&&Array.isArray(p.limits))
       for(const ref of pointQuotes(p)){
         check(/^s[1-6]$/.test(ref.source))
         const row=r.rows[Number(ref.source.slice(1))-1]
         check(row&&row.ordinal===ref.ordinal&&matches(row,ref.anchor,ref.quote))
         refs.delete(ref.source)
       }
     }
     check(Array.isArray(result.uncited)&&[...refs].join('|')===result.uncited.join('|'))
   }
   function rpRequest(r,op,focus){
     const anchors=r.rows.map(p=>p.anchor)
     const payload={...sourceRange(anchors),anchors,until:anchors.at(-1),editionRev:local.read.book.item.rev}
     if(op!=='Inspect'){
       if(!r.question.trim()){failure='请先写下本轮问题。';return draw()}
       payload.question=r.question.trim()
     }
     if(op==='Generate'){
       if(!r.preview?.ticket)return
       payload.ticket=r.preview.ticket
       delete r.preview.ticket
     }
     return send('bookReport'+op,payload,data=>{
       check(local.report===r&&data.format===r.format&&data.editionRev===payload.editionRev&&
         data.paragraphs.length===r.rows.length&&r.rows.every((p,i)=>{
           const actual=data.paragraphs[i]
           return p.ordinal===actual.ordinal&&matches(p,actual.anchor,actual.text,true)
         }))
       const c=data.coverage
       check(['chapters','sections','complete','total','empty','selected','available'].every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)&&
         c.selected===rowLength(r.rows)&&c.available>=c.selected&&c.total>=r.rows.length&&c.sections>=c.chapters)
       r.coverage=c
       if(op==='Inspect'){
         if(!focus)return 'rpTop'
         r.focus=focus
         return 'rpQuote'
       }
       check(data.runtime&&data.question===payload.question)
       if(op==='Preview'){
         check(typeof data.prompt==='string')
         r.preview=data
       }else{
         rpValidate(r,data.report)
         check(typeof data.saveKey==='string'&&data.saveKey)
         Object.assign(r,{result:data.report,runtime:data.runtime,index:0,preview:null,seen:new Set(),
           decisions:[],notes:[],saveKey:data.saveKey})
       }
       return 'rpNotes'
     })
   }
   function rpAgain(r,cmd){
     const i=r.index,extra=rpExtra(r.history?.at(-1),i)
     if(!r.id||r.inHistory||!extra.length)return
     if(cmd==='rpDiscard'){delete r.again;return draw('rpAgain')}
     if(cmd==='rpCopy'){
       const a=r.again?.result
       if(!a)return
       const title=offline(r.again.runtime)?'离线示例':'AI 再分析'
       const note=[r.notes[i],'【'+title+' · 第 '+r.rev+' 版 · '+a.impact+'】'+a.claim,a.reason,a.check].filter(Boolean).join('\n')
       if(note.length>1200){failure='追加后超过 1,200 字，请先精简批注。';return draw()}
       r.notes[i]=note;r.notice='已加入批注草稿 · 尚未保存'
       delete r.again
       return draw('rpSaved')
     }
     const generate=cmd==='rpCompare',ticket=r.again?.preview?.ticket
     if(generate&&!ticket)return
     const payload={...rpRef(r),point:i,...(generate?{ticket}:{})}
     delete r.again
     return send('bookReportRevisit'+(generate?'Generate':'Preview'),payload,data=>{
       const refs=rpProof(r,i),n=refs.length-extra.length,rows=generate?data.analysis.readings:data.sources
       check(local.report===r&&i===r.index&&data.runtime&&['book','version','editionRev','id','rev','point'].every(k=>data[k]===payload[k])&&
         rows.length===refs.length&&refs.every((ref,j)=>ref.quote===rows[j].quote&&rows[j].id===(j<n?'旧'+(j+1):'新'+(j-n+1))))
       if(!generate)check(typeof data.prompt==='string'&&data.prompt.length>0)
       r.again=generate?{runtime:data.runtime,result:data.analysis}:{preview:data}
       return 'rpAgain'
     })
   }
   function rpAdd(r,cmd,i,j){
     if(!r.id||!r.find||r.inHistory||!rpRoles[j])return
     if(rpDirty(r)){failure='请先保存判断或放弃本次修改，再补充证据。';return draw()}
     const h=r.find.result?.hits[i]
     const p=cmd==='rpPicked'?r.find.picked[i]:h&&rpExcerpt(h)
     if(!p||!rpAddable(r,p)||!withinSearch(p.anchor,r.find.until)||rpExtra(r.history.at(-1),r.index).length>=3)return
     const role=rpRoles[j],point=r.index
     const text=`将以下原文作为「${role}」补充到判断 ${two(point)}，保存为第 ${r.rev+1} 版？\n\n${searchPosition(p.anchor)} · ${posText(p.anchor)}\n${p.text}\n\n原批注保留。已核对的判断将重新待核。此次不调用 AI。`
     if(!window.confirm(text))return
     return send('bookReportEvidence',{...rpRef(r),point,role,anchor:p.anchor,quote:p.text},data=>{
       const proof=data.history.at(-1).evidence.at(-1)
       check(proof.point===point&&proof.role===role&&proof.quote===p.text&&sameSpan(proof.anchor,p.anchor))
       rpLoaded(r,data,r.rev+1,r.id,'已补充'+role+'原句 · 第 '+data.rev+' 版')
       return 'rpExtra'
     })
   }
   function rpFind(r,cmd,i){
     if(cmd==='rpFold'){delete r.find;return draw('rpNotes')}
     if(cmd==='rpFind'){
       const w=local.read
       const picked=genreRows(w).filter(p=>withinSearch(p.anchor,w.finder?.until)&&rpAddable(r,p))
       r.find={term:'',picked,...rpScope(w)}
       return draw('rpWord')
     }
     const f=r.find
     if(!f)return
     if(cmd==='rpHit'){
       const h=f.result?.hits[i]
       if(!h||!withinSearch(h.anchor,f.until))return
       r.focus={anchor:h.anchor,ordinal:h.ordinal,quote:h.word}
       return rpAction(r,'rpLocate')
     }
     if(cmd==='rpSeed')f.term=pointQuotes(r.result.points[r.index])[i].quote
     const term=f.term.trim(),until=f.until
     if(!term)return draw('rpWord')
     const offset=cmd==='rpPrev'?f.result.offset-20:cmd==='rpNext'?f.result.offset+20:0
     const key=searchKey(local.read)
     f.result=null
     return send('bookFullSearch',{...key,term,offset,mode:'exact',...rpScope(local.read)},data=>{
       check(data.book===key.book&&data.version===key.version&&data.term===term&&data.mode==='exact'&&
         data.offset===offset&&Number.isInteger(data.total)&&data.total>=offset&&
         (until?sameSpan(until,data.until):!data.until)&&data.hits.length===Math.min(data.total-offset,20))
       for(const h of data.hits){
         const a=h.anchor,x=h.excerpt
         check(a.book===key.book&&a.version===key.version&&a.block==='p'+h.ordinal&&h.word===term&&
           x&&x.start>=0&&x.start<=a.start&&x.end>=a.end&&withinSearch({...a,end:x.end},until)&&
           Array.from(x.text).length===x.end-x.start&&Array.from(x.text).slice(a.start-x.start,a.end-x.start).join('')===term)
       }
       f.result=data
       return 'rpHits'
     })
   }
   function rpAction(r,key){
     const [cmd,arg,n]=key.split('-'),i=Number(arg)
     if(cmd==='cancel'){
       r.preview=null
       if(r.items)return draw()
       if(!r.coverage){delete local.report;return draw()}
       return draw('rpTop')
     }
     if(cmd==='rpBack'||cmd==='rpLocate'){
       if(rpDirty(r)&&!window.confirm('离开后未保存的问题、判断和批注将丢失，确定离开？'))return
       delete local.report
       if(cmd==='rpLocate'&&r.focus){
         local.read.clip=null
         if(r.id)local.read.finder.returnReport={id:r.id,rev:r.rev,index:r.index,filter:r.filter}
         return visitEvidence(local.read,r.focus)
       }
       draw()
       const main=root.querySelector('main'),side=root.querySelector('.right')
       if(main)main.scrollTop=r.scroll||0
       if(side)side.scrollTop=r.side||0
       return
     }
     if(['rpFilter','rpOpen','rpRenew','rpList','rpSave','rpUndo','rpHistory','rpCurrent','rpRestore','rpRemove'].includes(cmd))return rpStorage(r,cmd,i,n)
     if(r.items)return
     if(cmd==='rpRange'&&r.all[i]&&i+1!==r.rows.length)return rpReset(r,i+1)
     if(cmd==='rpEdit'||cmd==='rpRetry')return rpReset(r,r.rows.length||r.retryCount)
     if(cmd==='rpPreview'&&!r.result&&!r.preview&&r.coverage)return rpRequest(r,'Preview')
     if(cmd==='rpGenerate'&&r.preview)return rpRequest(r,'Generate')
     if(!r.result)return
     if(['rpAgain','rpCompare','rpDiscard','rpCopy'].includes(cmd))return rpAgain(r,cmd)
     if(cmd==='rpAdd'||cmd==='rpPicked')return rpAdd(r,cmd,i,Number(n))
     if(r.id&&!r.inHistory&&['rpFind','rpFold','rpLookup','rpSeed','rpHit','rpPrev','rpNext'].includes(cmd))return rpFind(r,cmd,i)
     if(cmd==='rpCite'&&r.index===i)return rpCite(r,i,Number(n))
     if(cmd==='rpOther'&&r.result.uncited.includes('s'+arg)){
       return rpRequest(r,'Inspect',{...r.rows[i-1],source:'s'+arg})
     }
     if(cmd==='rpReturn')return draw(r.again?'rpAgain':'rpNotes')
     if(cmd==='rpPoint'&&r.result.points[i]){
       r.index=i;r.focus=null;r.inHistory=false;delete r.find;delete r.again
       return draw('rpNotes')
     }
     if(!r.inHistory&&(cmd==='rpDoubt'||cmd==='rpChecked'&&rpChecked(r,r.index))){
       r.notice=''
       const value=cmd==='rpDoubt'?'存疑':'已核对'
       r.decisions[r.index]=r.decisions[r.index]===value?'':value
       draw()
     }
   }
   function drawReport(style,focus){
     const top=root.querySelector('.rpDesk .libBody')?.scrollTop
     const paper=root.querySelector('.rpDesk .gPaper')?.scrollTop
     wiring.disconnect()
     root.innerHTML=style+reportDesk(local.report,pending,failure)
     if(pending)root.querySelectorAll?.('button:not([data-do=cancel]),textarea,select,input').forEach(el=>el.disabled=true)
     const body=root.querySelector('.rpDesk .libBody')
     if(!body)return
     body.scrollTop=focus==='rpTop'||failure||pending?0:top||0
     if(local.report.items)return
     root.querySelector('.gPaper').scrollTop=paper||0
     if(focus==='rpAgain')root.querySelector('.rqAgain')?.scrollIntoView({block:'start'})
     if(focus==='rpExtra'){
       const r=local.report
       q('rpCite-'+r.index+'-'+(rpProof(r,r.index).length-1))?.scrollIntoView({block:'center'})
     }
     if(focus==='rpWord')root.querySelector('[data-field=rpWord]')?.focus()
     if(focus==='rpHits')root.querySelector('.rqFind')?.scrollIntoView({block:'start'})
     if(focus==='rpSaved')root.querySelector('.rhEdit')?.scrollIntoView({block:'nearest'})
     if(focus==='rpQuote')root.querySelector('.gLit mark')?.scrollIntoView({block:'center'})
     if(focus==='rpNotes'){
       const panel=root.querySelector('.gNotes')
       if(host.clientWidth<=880||panel.clientHeight>body.clientHeight)panel.scrollIntoView({block:'start'})
       else panel.scrollIntoView({block:'nearest'})
     }
   }

   const genreLimits=new Map()
   function genreRows(w){
     if(w.clip)return w.clip.anchors.map(a=>sliceRow(rowAt(w,spanId(w,a)),a))
     return materialRows(w)
   }
   function genreStart(w){
     const entries=genreRows(w)
     if(!entries.length||entries.length>6||rowLength(entries)>4000||entries.some(p=>Array.from(p.text.trim()).length<2)){
       failure='请先点段号或划选原文，选 1 至 6 处，每处至少两字，合计不超过 4,000 字。'
       return draw()
     }
     const last=genreLimits.get(w.book.version)
     const count=last?entries.filter(({anchor:a,ordinal})=>chapterNo(a)<last.chapter||
       chapterNo(a)===last.chapter&&(ordinal<last.ordinal||ordinal===last.ordinal&&a.end<=last.end)).length:1
     const scroll=root.querySelector('main')?.scrollTop,side=root.querySelector('.right')?.scrollTop
     w.resize?.disconnect()
     genreReset({positions:entries.map(genreTag),scroll,side,mode:'people'},count)
   }
   function genreReset(g,count,mode=g.mode){
     if(hasPredictions(g)&&!window.confirm('更换选文或读法会清空本轮预测，确定继续？'))return
     const w=local.read,rows=genreRows(w).slice(0,count),last=rows.at(-1)
     if(last)genreLimits.set(w.book.version,{chapter:chapterNo(last.anchor),ordinal:last.ordinal,end:last.anchor.end})
     // Drop every derived value, including search, evidence, domain state and ticket.
     local.genre={rows,mode,positions:g.positions,scroll:g.scroll,side:g.side}
     draw('gTop')
   }
   function genreRequest(g,generate){
     if(!g.rows.length||generate&&!g.preview?.ticket)return
     const anchors=g.rows.map(p=>p.anchor)
     const body={...sourceRange(anchors),anchors,until:anchors.at(-1),editionRev:local.read.book.item.rev,genre:g.mode}
     if(generate&&hasPredictions(g)&&!window.confirm('重新生成后将清空本轮预测，确定继续？'))return
     if(generate){body.ticket=g.preview.ticket;delete g.preview.ticket}
     g.term=g.query='';g.focus=null
     return send(generate?'bookGenreGenerate':'bookGenrePreview',body,data=>{
       check(data.genre===g.mode&&data.paragraphs.length===g.rows.length&&g.rows.every((p,i)=>{
         const row=data.paragraphs[i]
         return p.ordinal===row.ordinal&&matches(p,row.anchor,row.text,true)
       }))
       if(!generate){
         check(data.runtime&&typeof data.prompt==='string')
         g.preview=data
       }else{
         check(Array.isArray(data.items)&&data.items.length<=6)
         const refs=[]
         function evidence(ref){
           const row=g.rows.find((p,i)=>ref.source==='s'+(i+1))
           check(row&&row.ordinal===ref.ordinal&&matches(row,ref.anchor,ref.quote))
           refs.push(ref)
           return ref.quote
         }
         for(const [index,item] of data.items.entries()){
           if(g.mode==='prose'){
             check(evidence(item.first).includes(item.a)&&evidence(item.second).includes(item.b)&&item.first.source<item.second.source)
             continue
           }
           const quote=evidence(item.ref)
           if(g.mode==='steps'){
             check(quote.includes(item.variable))
             if(item.before)evidence(item.before)
             if(item.after)evidence(item.after)
           }else if(g.mode==='history'){
             check(quote.includes(item.event)&&quote.includes(item.when)&&Number.isInteger(item.against)&&item.against>=0&&item.against<=index)
           }else check([item.left,item.link,item.right].every(word=>typeof word==='string'&&word&&quote.includes(word)))
         }
         Object.assign(g,{items:data.items,demo:data.demo,refs,preview:null,person:0,focus:refs[0],
           byYear:false,disputed:false,pair:0,bare:false,whole:false,step:0,answers:[],revealed:[],done:[]})
       }
       return 'gNotes'
     })
   }
   function genreAction(g,key){
     const [cmd,arg]=key.split('-'),i=Number(arg)
     if(cmd==='cancel'||cmd==='gEdit'){g.preview=null;return draw()}
     if(cmd==='gBack'){
       if(hasPredictions(g)&&!window.confirm('返回原书会清空本轮预测，确定返回？'))return
       delete local.genre
       draw()
       const main=root.querySelector('main'),side=root.querySelector('.right')
       if(main)main.scrollTop=g.scroll||0
       if(side)side.scrollTop=g.side||0
       return
     }
     if(cmd==='gLimit'&&g.positions[i]&&i+1!==g.rows.length)return genreReset(g,i+1)
     if(cmd==='gMode'&&Object.hasOwn(genres,arg)&&arg!==g.mode)return genreReset(g,g.rows.length,arg)
     if(cmd==='gPreview'||cmd==='gGenerate')return genreRequest(g,cmd==='gGenerate')
     if(cmd==='gFind'||cmd==='gClear'){
       if(cmd==='gClear')g.query=''
       g.term=g.query?.trim();g.focus=null
       return draw()
     }
     if(['gStory','gYears','gDispute'].includes(cmd)){
       if(cmd==='gDispute')g.disputed=!g.disputed
       else g.byYear=cmd==='gYears'
       return draw()
     }
     if(cmd==='gStep'&&g.items[i]){
       g.step=i;g.focus=null;g.query=g.term=''
       return draw('gStep')
     }
     if(cmd==='gReveal'){
       g.revealed[g.step]=true
       g.focus=g.items[g.step].after||g.items[g.step].ref
       return draw('gReveal')
     }
     if(cmd==='gDone'&&g.revealed[g.step]&&g.items[g.step].after){
       g.done[g.step]=!g.done[g.step]
       return draw()
     }
     if(cmd==='gPair'&&g.items[i]){
       g.pair=i;g.focus=null;g.query=g.term=''
       return draw()
     }
     if(cmd==='gWhole'){g.whole=!g.whole;return draw()}
     if(cmd==='gBare'){g.bare=!g.bare;g.focus=null;g.query=g.term='';return draw()}
     if(cmd==='gWho'){
       g.person=i;g.term=g.query=''
       const who=genreNames(g)[i]
       g.focus=g.items.find(p=>p.left===who||p.right===who)?.ref
       return draw()
     }
     if(cmd==='gCite'||cmd==='gMention'){
       const p=g.rows[i]
       if(cmd==='gCite')g.focus=g.refs[i]
       else{
         const who=genreNames(g)[g.person],at=p.text.lastIndexOf(who)
         const start=p.anchor.start+Array.from(p.text.slice(0,at)).length
         g.focus={source:'s'+(i+1),anchor:{...p.anchor,start,end:start+Array.from(who).length}}
       }
       g.term=g.query=''
       g.bare=false
       return draw('gQuote')
     }
   }
   function drawGenre(style,focus){
     const scroll=root.querySelector('.gDesk .libBody')?.scrollTop
     wiring.disconnect()
     root.innerHTML=style+genreDesk(local.genre,pending,failure)
     if(pending)root.querySelectorAll?.('button:not([data-do=cancel]),input,textarea').forEach(el=>el.disabled=true)
     const body=root.querySelector('.gDesk .libBody')
     if(!body)return
     body.scrollTop=focus==='gTop'||failure?0:scroll||0
     if(focus==='gNotes'){
       if(host.clientWidth>880)body.scrollTop=0
       else root.querySelector('.gNotes')?.scrollIntoView({block:'start'})
     }
     if(focus==='gStep')root.querySelector('.gStepper')?.scrollIntoView({block:'nearest'})
     if(focus==='gReveal')root.querySelector('.gNotes .gLine:last-child')?.scrollIntoView({block:'nearest'})
     if(focus==='gQuote')root.querySelector('.gLit mark')?.scrollIntoView({block:host.clientWidth>880?'nearest':'center'})
   }

   function localAction(key){
     if(pending&&(key!=='cancel'||rpWriting(pending)))return
     invalidate()
     const l=local
     if(key==='dismissError')return draw()
     if(l.report)return rpAction(l.report,key)
     if(l.listen)return lsAction(l.listen,key)
     if(l.genre)return genreAction(l.genre,key)
     if(l.dispatch)return dispatchAction(l.dispatch,key)
     if(!offlineFile&&['dispatch','xJournal','xTable','xDuo'].includes(key))return dispatchStart(key)
     if(l.trail?.table)return tableAction(l.trail,key)
     if(l.trail?.duo&&key==='dTable'){tableStart(l.trail);return draw()}
     if(l.trail?.duo)return duoAction(l.trail,key)
     if(l.trail)return trailChange(l.trail,key)
     if(l.journal)return journalAction(l.journal,key)
     if(l.read?.clip?.edit&&!['saveThought','dropThought','dismissError'].includes(key)){
       failure='请先保存或取消正在编辑的想法。'
       return draw('thoughtField')
     }
     commitScroll(l.read)
     if(key==='rpResume'&&l.read?.finder?.returnReport){
       const w=l.read,entry=w.finder.returnReport
       return send('bookReportOpen',{...rpRef(entry),...rpScope(w)},data=>{
         check(data.report.points[entry.index])
         const focus=rpLoaded({index:entry.index,filter:entry.filter,title:w.book.title,edition:w.book.edition,
           scroll:root.querySelector('main')?.scrollTop,side:root.querySelector('.right')?.scrollTop},data,entry.rev,entry.id)
         w.resize?.disconnect()
         delete w.finder.returnReport
         return focus
       })
     }
     if(key==='rpList'&&l.read?.journals&&l.read.book.item.format!=='retelling')return rpList(l.read)
     if(key==='rpStart'&&l.read?.journals&&l.read.book.item.format!=='retelling')return rpStart(l.read)
     if(key==='lsStart'&&l.read?.journals&&l.read.book.item.format!=='retelling')return lsStart(l.read)
     if(key==='gStart'&&l.read?.journals&&l.read.book.item.format!=='retelling')return genreStart(l.read)
     if(l.away&&key==='backShelf'){
       if(!replaceMap(l.read))return
       l.read.resize?.disconnect()
       l.trail=l.away;l.read=l.away.origin
       delete l.away
       return draw('rRestore')
     }
     if(!offlineFile&&!l.away&&(key==='routes'||key==='rClip'))return trailStart(key==='rClip')
     if(!offlineFile&&['jFromMap','jFromRows','jFromClip','ffWrite','jReturn','journal','jToday'].includes(key))return journalStart(key)
     if(['backShelf','example','epubExample','pdfExample'].includes(key)&&changedForm()&&!window.confirm('材料还没有登记，确定放弃本次输入？'))return
     if(key==='backShelf')return replaceMap(l.read)&&localShelf(true)
     if(!offlineFile&&!l.read){
       const [action,arg]=key.split('-')
       if(key==='backups'||action==='copies')return send('bookBackups',{offset:Number(arg||0)},data=>{
         check(Array.isArray(data.items))
         l.backups=data
         return 'backupNow'
       })
       const b=l.backups
       if(b&&key==='backupNow')return send('bookBackup',{},data=>{
         check(data.created&&data.counts)
         l.backups=data
         return 'verify-0'
       })
       if(b&&action==='verify'){
         const name=b.items[Number(arg)].name
         return send('bookRestorePreview',{name},data=>{
           check(data.name===name&&data.confirmations?.copy&&data.counts)
           l.backups={directory:b.directory,preview:data}
           return 'recover-copy'
         })
       }
       if(b?.preview&&action==='recover'&&b.preview.confirmations[arg]){
         if(arg==='empty'&&changedPractice()&&!window.confirm('恢复后将重新载入练习书，未保存的内容会丢失。确定继续？'))return
         const {name,confirmations}=b.preview
         return send('bookRestore',{name,target:arg,confirmation:confirmations[arg]},data=>{
           check(data.target===arg&&data.directory&&data.counts)
           l.backups={restored:data}
           if(arg==='empty'){session=null;s=null;l.positions={};l.archive=false;filters.term='';filters.state=''}
           return 'backShelf'
         })
       }
     }
     if(key==='exitLibrary'){local=null;return practice&&!s?openChapter():draw('library')}
     if(l.read)return readerAction(key,l.read)
     const [cmd,num]=key.split('-'),i=Number(num),item=l.items[i]
     if(root.querySelector('.stacks'))filters.scroll=root.querySelector('.libBody').scrollTop
     if(key==='board')return components?.()
     if(key==='retryShelf')return localShelf(true)
     if(key==='resetShelf'){
       Object.assign(filters,{term:'',state:'',format:'',scroll:0})
       return draw(l.archive?'archived':'active')
     }
     if(['active','archived','started','new'].includes(key)){
       l.archive=key==='archived';filters.scroll=0
       if(inStudy(l))filters.state=['started','new'].includes(key)?key:''
       return draw(key)
     }
     if(key==='jackets'||key==='rows'){filters.grid=key==='jackets';return draw(key)}
     if(cmd==='open')return readLocal(item)
     if(['epubExample','pdfExample'].includes(key)&&!offlineFile){
       const pdf=key==='pdfExample'
       l.form=blankImport()
       l.form.format=pdf?'pdf':'epub'
       return send(pdf?'bookPdfExample':'bookEpubExample',{},data=>acceptFile(data,data.text,pdf?'雾林集水笔记.pdf':'海岸观测手札.epub',true))
     }
     if(key==='example'){
       l.binary=null
       const editing=!!l.form
       l.formEdited=false
       l.form={...tide(),synthetic:!editing}
       if(!editing)return parseImport()
       return draw('inspectImport')
     }
     if(key==='add'||cmd==='edition'){l.form=blankImport(item);return draw('fmt-md')}
     if(cmd==='fmt'&&Object.hasOwn(formats,num)){
       if(num!==l.form.format)l.binary=null
       l.form.format=num;return draw(key)
     }
     if(key==='inspectImport')return parseImport()
     if(key==='editImport'){l.preview=null;return draw('inspectImport')}
     if(key==='import')return parseImport(true)
     if(key==='reuse'){
       const t=l.preview.duplicate
       return t.archived?archiveEdition(t,true):readLocal(t)
     }
     if(cmd==='archive'||cmd==='restore')return archiveEdition(item)
     if(cmd==='remove')return send('bookDeletePreview',stateRef(item),data=>{
       check(data.item.version===item.version&&data.confirmation)
       l.removal=data;return 'backShelf'
     })
     if(key==='delete'){
       const {item,confirmation}=l.removal
       return send('bookDelete',{...stateRef(item),confirmation},data=>{
         check(data.deleted===item.version)
         l.items=l.items.filter(t=>t.version!==item.version)
         localShelf(inStudy(local))
       })
     }
   }


   function invalidate(){
     ++serial
     pending='';failure=''
   }
   async function send(op,data,accept){
     const token=++serial
     pending=op;failure=''
     if(op!=='bookLocate')draw()
     try{
       const body=local?{scene:'read',...data}:{...edition,scene:'read',...data}
       if(!local&&s){
         const scope=refs(s).map(id=>rowAt(s,id).anchor.block)
         if(data.scope)check(data.scope.every(k=>scope.includes(k)))
         Object.assign(body,{revision:s.book.revision,scope:data.scope||scope})
       }
       if(op==='bookBackup'&&positionRequests.size){
         await Promise.all([...positionRequests.values()])
         if(signal.aborted||token!==serial)return
       }
       const result=await request(op,body,practice)
       if(signal.aborted||token!==serial)return
       pending=''
       if(!local&&s&&op!=='bookLocate')check(sameEdition(result)&&result.revision===s.book.revision)
       const focus=accept(result)
       draw(focus)
     }catch(error){
       if(signal.aborted||token!==serial)return
       pending=''
       if(local?.report){
         const r=local.report
         r.preview=null
         if(r.id&&['bookReportInspect','bookReportCite','bookReportSave'].includes(op)){
           r.renew=true
           r.focus=null
         }
         if(op==='bookReportInspect'&&!r.id&&!r.notes?.some(Boolean)){
           r.result=r.coverage=r.focus=r.seen=r.decisions=null
           r.rows=[]
           failure='无法核对选文，已清空报告。请重新核对或返回原书。'
         }
       }
       if(local?.genre)local.genre.preview=null
       if(local?.dispatch?.preview){
         local.dispatch.preview=null;local.dispatch.mode='write'
       }
       if(local?.trail?.table)local.trail.table.preview=null
       if(local?.trail?.duo)local.trail.duo.preview=null
       if(local?.trail?.mode==='preview'){local.trail.mode='material';local.trail.preview=null}
       if(local?.read?.review)delete local.read.review.ticket
       if(review)delete review.ticket
       failure=error.message||'读取失败，请重新尝试。'
       draw()
     }
   }
   function openChapter(){
     s=null
     return send('bookOpen',{history:true},book=>{
       readChapter(book)
       if(session?.book.revision!==book.revision)session=makeSession(book)
       s=session
       s.book=book
       if(book.notes)s.notes=book.notes
     })
   }
   function locate(dest,anchor){
     if(!refs(s).includes(dest))return
     const row=rowAt(s,dest)
     const wanted=anchor||row.anchor
     return send('bookLocate',{anchor:wanted},found=>{
       check(found.ordinal===dest&&matches(row,found.anchor,found.text)&&
         found.anchor.start===wanted.start&&found.anchor.end===wanted.end)
       if(s.view!=='source')s.returnTo=s.view
       if(s.view==='lesson')s.lesson.returnPoint={active:s.atlas?.active,id:s.id,last:s.last}
       if(s.atlas&&forParagraph(s,dest)>=0)s.atlas.active=forParagraph(s,dest)
       if(dest!==selected(s))s.id=s.last=dest
       s.view='source';s.source=dest;s.highlight=found.anchor;s.checked.add(dest)
       return 'paragraph'
     })
   }
   function search(preselect){
     const question=s.find.question.trim()
     if(!question){failure='写下一个问题，或选择下面的例子。';return draw('query')}
     s.find=newSearch(question)
     return send('bookSearch',{question},result=>{
       check(result.question===question&&result.searched===allowed(s).length&&Array.isArray(result.hits))
       const picked=[]
       for(const hit of result.hits){
         check(refs(s).includes(hit.ordinal)&&!picked.includes(hit.ordinal)&&
           Object.hasOwn(matchName,hit.kind)&&matches(rowAt(s,hit.ordinal),hit.anchor,hit.word))
         picked.push(hit.ordinal)
       }
       s.find={question,result,picked:preselect||picked,manual:!!preselect}
       return picked.length?'pick-'+picked[0]:'manual'
     })
   }
   function confirmSelection(){
     const {picked,question,result}=s.find
     if(!picked.length||result?.question!==question.trim())return
     const rows=allowed(s).filter(row=>picked.includes(row.ordinal))
     return send('bookSelection',{question:result.question,anchors:rows.map(row=>row.anchor)},study=>{
       check(study.question===result.question&&study.paragraphs?.length===picked.length&&
         study.paragraphs.every((row,i)=>row.ordinal===rows[i].ordinal&&matches(rows[i],row.anchor,row.text,true)))
       s.study=study
       s.view='map';s.id=s.last=rows[0].ordinal
       return 'node-'+s.id
     })
   }
   function validRecord(item){
     check(item&&typeof item.id==='string'&&Number.isInteger(item.rev)&&item.rev>0&&
       typeof item.at==='string'&&Array.isArray(item.scope)&&item.scope.length&&
       item.scope.every(k=>refs(s).some(i=>rowAt(s,i).anchor.block===k))&&
       Number.isInteger(item.rate)&&item.rate>=0&&item.rate<=100&&
       ['initial','conclusion','missing','question'].every(k=>typeof item[k]==='string')&&
       item.anchors?.length&&item.anchors.every(a=>studyRows(s,item).some(row=>matches(row,a,row.text,true))))
   }
   function saveStudy(){
     const l=s.lesson
     if(s.stage!=='edit'||pending)return
     if(!l.conclusion.trim()||!l.anchors.length){
       failure=!l.conclusion.trim()?'请先写下现在的判断。':'请至少选择一段原文。'
       return draw(!l.conclusion.trim()?'conclusion':'basis-'+studyRows(s,l)[0].ordinal)
     }
     const {anchors,initial,question,conclusion,missing,rate,rev,scope}=l
     return send('bookStudySave',{anchors,initial,question,conclusion,missing,rate,rev,scope,
       ...(rev?{id:l.id}:{})},data=>{
       validRecord(data.item)
       check(data.item.question===question&&data.item.rev===rev+1&&(!rev||data.item.id===l.id))
       if(l.key)s.exercises.delete(l.key)
       Object.assign(l,data.item)
       l.original=data.item
       delete l.edited
       s.stage='saved'
       return 'map'
     })
   }
   function setRate(value){
     if(!Number.isInteger(value)||value<0||value>100)return
     if(s.lesson.rate!==value)s.lesson.edited=true
     s.lesson.rate=value
     const range=q('rate')
     if(!range)return draw()
     const amounts=scenario(value)
     range.value=String(value)
     range.setAttribute('aria-valuetext',value+'%')
     range.style.setProperty('--collected',value+'%')
     root.querySelector('.trade output').textContent=value+'%'
     for(const key of ['paid','due'])root.querySelector(`[data-amount="${key}"]`).textContent=amounts[key]
     for(const rate of [0,60,100])q('rateTo-'+rate).setAttribute('aria-pressed',String(value===rate))
   }
   function lessonAction(cmd,id){
     const l=s.lesson
     if(cmd==='leaf'){
       const row=studyRows(s,l).find(p=>p.ordinal===id)
       if(!row)return
       l.look=id
       return locate(id,l.prompt?.refs.find(r=>r.ordinal===id)?.anchor)
     }
     if(cmd==='rateTo')return setRate(id)
     if(cmd==='cost'||cmd==='find'){
       l.branch=cmd
       delete l.result
       return draw(cmd)
     }
     if(cmd==='reason'){
       l.result=id
       return draw('reason-'+id)
     }
     if(cmd==='basis'){
       const row=studyRows(s,l).find(p=>p.ordinal===id)
       if(!row)return
       l.edited=true
       const rest=l.anchors.filter(a=>a.block!==row.anchor.block)
       l.anchors=rest.length===l.anchors.length?[...rest,row.anchor]:rest
       return draw('basis-'+id)
     }
     if(cmd==='commitStudy')return saveStudy()
     if(cmd==='recall'&&s.records?.[id]){
       s.lesson={...s.records[id],original:s.records[id]}
       s.stage='saved'
       return draw('map')
     }
     if(cmd==='reflect'||cmd==='play'){
       s.stage=cmd==='reflect'?'edit':'play'
       return draw(cmd==='reflect'?'conclusion':'rate')
     }
   }

   function selectPoint(index){
     s.atlas.active=index
     const ref=currentNode(s).refs[0]
     s.id=s.last=ref?.ordinal||s.last
   }
   function preview(){
     drawer=''
     review=s.study||{question:baseQuestion(s),paragraphs:allowed(s)}
     // Keep volatile authorization outside the resumable reading session.
     review={question:review.question,paragraphs:review.paragraphs}
     const anchors=review.paragraphs.map(row=>row.anchor)
     return send('bookGuidePreview',{question:review.question,anchors},data=>{
       checkStudy(review,data)
       check(data.runtime&&typeof data.prompt==='string')
       review=data
       return 'cancel'
     })
   }
   function generate(){
     if(pending||!review?.ticket||!review.snapshot||!review.runtime?.configured)return
     const {ticket,snapshot,question,paragraphs}=review
     delete review.ticket
     return send('bookGuideGenerate',{ticket,snapshot},data=>{
       const atlas=checkedGuide(review,data)
       s.study={question,paragraphs}
       s.atlas=atlas;s.list=false;s.view='map'
       selectPoint(atlas.active)
       review=null;drawer=''
       return 'point-'+atlas.active
     })
   }

   let drawer='',leftOff=false,rightOff=false,smallLeft,smallRight
   const q=key=>root.querySelector(`[data-do="${key}"]`)
   function layout(){
     if(signal.aborted)return
     const left=host.clientWidth<1140,right=host.clientWidth<900
     const offset=host.getBoundingClientRect().top+window.scrollY
     shell.style.setProperty('--available','calc(100dvh - '+Math.max(0,offset)+'px)')
     if(smallLeft===left&&smallRight===right)return
     smallLeft=left;smallRight=right
     drawer=''
     draw()
   }
   function draw(focus){
     if(signal.aborted)return
     const style=`<style>${css}${fly&&!offlineFile?fly.css:''}</style>`
     if(local)return drawLocal(style,focus)
     if(!practice){
       root.innerHTML=style+welcome()
       return
     }
     if(!s){
       root.innerHTML=style+`<div class="loading" role="status">${failure?escape(failure):'正在打开练习书…'}
        ${failure?btn('retry','重新打开','soft')+
          (offlineFile?'':btn('rescue',icon('shield',16)+' 备份与恢复','soft'))+btn('board','组件画布','link'):''}</div>`
       return
     }
     if(s.view==='lesson'){
       wiring.disconnect()
       const keep=focus==='cost'||focus==='find'||focus?.startsWith('reason-')||focus?.startsWith('basis-')
       const prior=keep&&root.querySelector('.experiment')
       const scroll=prior?.scrollTop||0
       const sheet=keep&&root.querySelector('.spread')?.scrollTop||0
       root.innerHTML=style+lesson(s,pending,failure,offlineFile)
       if(scroll)root.querySelector('.experiment').scrollTop=scroll
       if(sheet)root.querySelector('.spread').scrollTop=sheet
       if(focus)q(focus)?.focus({preventScroll:true})
       if(keep&&!failure)root.querySelector('.follow')?.scrollIntoView({block:'nearest'})
       return
     }
     const previous=root.querySelector('main')
     const refocus=focus?.startsWith('point-')||focus==='doubt'
     const scroll=refocus&&previous?.querySelector('.live')?previous.scrollTop:0
     const opened=drawer==='left'||drawer==='right'
     const left=smallLeft?drawer==='left':!leftOff
     const right=smallRight?drawer==='right':!rightOff
     const panel=(key,content)=>`<aside class="${key} ${drawer===key?'drawer':''}" ${drawer===key?'role="dialog" aria-modal="true"':opened?'inert':''}
       aria-label="${key==='left'?'章节目录':panelName(s)}">
       ${drawer===key?btn('close',icon('close'),'close','关闭') : ''}${content}</aside>`
     const middle=review?reviewPage(review,pending,failure):s.view==='search'?searchPage(s,pending):s.view==='map'?
       (s.atlas?atlasPage(s):s.study?studyPage(s):guide(s)):s.view==='source'?original(s):notebook(s)
     const side=()=>review?reviewSide():s.view==='search'?readingList(s):s.atlas?atlasSide(s):companion(s)
     root.innerHTML=style+`<div class="desk">
      <div ${opened?'inert':''}>${toolbar(s,!!components)}</div>
      <div class="columns">
       ${opened?'<div class="veil" data-do="dismiss"></div>':''}
       ${left?panel('left',shelf(s)):''}
       <main ${opened?'inert':''}>${failure&&!review?`<div class="alert" role="alert">${escape(failure)} ${btn('retry','重新打开本章','link')}</div>`:''}${middle}</main>
       ${right?panel('right',side()):''}
      </div></div>`
     if(scroll)root.querySelector('main').scrollTop=scroll
     wiring.disconnect()
     if(s.atlas&&s.view==='map'&&!s.list&&!review){
       const box=root.querySelector('.constellation')
       if(box){connect(box,s.atlas);wiring.observe(box)}
     }
     q('left')?.setAttribute('aria-expanded',String(left))
     q('right')?.setAttribute('aria-expanded',String(right))
     if(right&&!smallRight)q('explain')?.remove()
     if(opened&&focus!=='draft')focus='close'
     if(focus)q(focus)?.focus({preventScroll:true})
     if(focus==='manual'&&s.find.manual)q('manual')?.nextElementSibling?.scrollIntoView({block:'nearest'})
     else if(focus==='manual'||focus?.startsWith('pick-'))q(focus)?.scrollIntoView({block:'nearest'})
     if(focus==='manual'&&!s.find.manual)root.querySelector('.miss')?.scrollIntoView({block:'nearest'})
     if(s.view==='source'&&!opened&&focus==='paragraph'){
       const el=root.querySelector('#p'+s.source)
       el?.focus({preventScroll:true})
       el?.scrollIntoView({block:'nearest'})
     }
     if(focus?.startsWith('answer-'))root.querySelector('.feedback')?.scrollIntoView({block:'nearest'})
     if((focus?.startsWith('node-')&&(s.list||s.study))||focus?.startsWith('point-'))q(focus)?.scrollIntoView({block:'nearest'})
   }
   function close(){
     const key=drawer
     drawer=''
     draw(key)
   }
   function act(key){
     if(signal.aborted)return
     if(local)return localAction(key)
     if(key==='dispatch'&&!pending&&!offlineFile){
       invalidate();review=null;drawer='';return localShelf(true,'dispatch')
     }
     if(key==='routes'&&!pending&&!offlineFile){
       invalidate();review=null;drawer='';return localShelf(true,'routes')
     }
     if(key==='journal'&&!pending&&!offlineFile){
       invalidate();review=null;drawer='';return localShelf(true,true)
     }
     if(key==='library'&&!pending){invalidate();review=null;drawer='';return localShelf(true)}
     if(key==='board')return components?.()
     if(!practice)return
     if(key==='retry')return openChapter()
     // History can fail to open with a damaged library. List ZIPs without reading it.
     if(key==='rescue'&&!s&&failure&&!offlineFile){
       localShelf()
       return localAction('backups')
     }
     if(!s)return
     if(key==='close'||key==='dismiss')return close()
     if(key==='left'||key==='right'){
       if(key==='left'?smallLeft:smallRight)drawer=key
       else if(key==='left')leftOff=!leftOff
       else rightOff=!rightOff
       return draw(drawer?'close':key)
     }
     if(['bookStudySave','bookNoteSave','bookRecordSave','bookRecordRemove'].includes(pending))return
     if(key==='generate')return replaceMap(s)&&generate()
     if(['adjust','reset','search'].includes(key)&&!replaceMap(s))return
     if(s.lesson?.rev&&s.lesson.edited&&['demo','studies','map','adjust','search'].includes(key)){
       if(!window.confirm('这次研读修正还没有保存。确定放弃修改？'))return
       s.lesson={...s.lesson,...s.lesson.original,edited:false}
       s.stage='saved'
     }
     if(key==='preview'&&(pending||s.view!=='map'))return
     invalidate()
     const [cmd,index]=key.split('-'),id=Number(index)
     let focus=key
     if(recordOps.includes(cmd))return recordAction(s,cmd,index)
     if(key==='demo'||key==='studies'||key==='lesson'){
       review=null;drawer=''
       if(key!=='lesson'&&(key!=='studies'||s.view!=='lesson'))s.lesson=lessonDraft(s)
       else if(s.lesson.returnPoint){
         const {active,id,last}=s.lesson.returnPoint
         if(s.atlas&&active!==undefined)s.atlas.active=active
         s.id=id;s.last=last
       }
       s.view='lesson'
       if(key==='studies'){
         s.stage='records';s.records=null
         return send('bookStudies',{},data=>{
           check(Array.isArray(data.items))
           data.items.forEach(validRecord)
           s.records=data.items
           return 'map'
         })
       }
       if(key==='demo')s.stage='play'
       return draw('map')
     }
     if(s.view==='lesson'&&key!=='map'&&key!=='adjust')return lessonAction(cmd,id)
     if(key==='preview')return preview()
     if(key==='adjust'){
       const input=review||(s.view==='lesson'?{question:s.lesson.question,paragraphs:studyRows(s,s.lesson)}:s.study)
       review=null;drawer='';s.atlas=null;s.study=null;s.view='search'
       if(input&&(s.find.result?.question!==input.question||
           input.paragraphs.map(p=>p.ordinal).join()!==s.find.picked.slice().sort().join())){
         s.find=newSearch(input.question)
         return search(input.paragraphs.map(p=>p.ordinal))
       }
       return draw('query')
     }
     review=null
     if(key==='cancel')return draw('preview')
     if(s.atlas){
       if(key==='doubt'&&s.view==='map'){
         const n=currentNode(s)
         if(n.refs.length)n.doubt=!n.doubt
         return draw('doubt')
       }
       if(cmd==='point'||cmd==='jump'){
         selectPoint(id)
         s.view='map'
         if(!smallRight||cmd==='point')drawer=''
         return draw('point-'+id)
       }
       if(cmd==='cite'){
         const ref=currentNode(s).refs[id]
         drawer=''
         if(ref)return locate(ref.ordinal,ref.anchor)
       }
       if(key==='explain'){
         rightOff=false
         if(smallRight)drawer='right'
         return draw('right')
       }
       if(cmd==='inspect'){
         const index=forParagraph(s,id)
         selectPoint(index<0?s.atlas.active:index)
         s.view='map'
         return draw('point-'+s.atlas.active)
       }
     }
     if(cmd==='answer'&&(id===0||id===1)){
       s.answers[s.id]=id
       return draw(key)
     }
     drawer=''
     if(key==='search'){
       s.atlas=null;s.study=null;s.view='search'
       return draw('query')
     }
     if(s.view==='search'){
       const f=s.find
       if(cmd==='example')f.question=sampleQueries(s)[id]
       if(cmd==='example'||key==='submit')return search()
       if(key==='manual'){f.manual=!f.manual;return draw(key)}
       if(cmd==='pick'&&refs(s).includes(id)&&f.result){
         f.picked=f.picked.includes(id)?f.picked.filter(i=>i!==id):[...f.picked,id]
         return draw(key)
       }
       if(cmd==='locate')return locate(id,hitFor(s,id)?.anchor)
       if(key==='confirm')return confirmSelection()
     }
     if(cmd==='note'&&s.view==='notes'&&s.notes[id]){
       const note=s.notes[id]
       return locate(note.ref,note.anchor)
     }
     if(cmd==='source')return locate(index?id:selected(s))
     if(['node','inspect','next'].includes(cmd)){
       if((id!==4||s.study)&&!refs(s).includes(id))return
       s.id=id
       if(id!==4)s.last=id
       s.view='map'
       focus='node-'+id
       if(cmd==='next'&&smallRight){drawer='right';focus='close'}
      }else if(key==='map'||key==='reset'){
       if(key==='reset'){s.study=null;s.atlas=null}
       if(s.atlas)selectPoint(s.atlas.active)
       s.view='map';focus=s.atlas?'point-'+s.atlas.active:'node-'+s.id
     }else if(key==='notes')s.view='notes'
     else if(key==='list'||key==='diagram')s.list=key==='list'
     else if(key==='write'){
       rightOff=false
       if(smallRight)drawer='right'
       focus='draft'
     }else if(key==='save'){
       const ref=selected(s),text=s.drafts[ref]?.trim()
       if(!text)return q('draft')?.focus()
       const anchor=rowAt(s,ref).anchor
       if(s.book.notes)return send('bookNoteSave',{text,anchor},data=>{
         check(data.item?.ref===ref&&data.item.text===text)
         s.notes.unshift(data.item)
         delete s.drafts[ref]
         s.view='notes';drawer=''
         return 'notes'
       })
       s.notes.unshift({ref,text,anchor})
       delete s.drafts[ref]
       s.view='notes';focus='notes'
     }else return
     draw(focus)
   }
   if(!practice){
     const zone=document.createElement('button')
     zone.type='button';zone.textContent='切换到练习区　→'
     zone.dataset.act='zone'
     shell.replaceChildren(zone)
   }
   root.addEventListener('click',e=>{
     const button=e.target.closest('[data-do]')
     if(button&&!['draft','range','searchRange','query','rate','initial','conclusion','missing'].includes(button.dataset.do))act(button.dataset.do)
   },{signal})
   root.addEventListener('keydown',e=>{
     if(local){
       if(local.report){
         if(e.key==='Enter'&&!e.isComposing&&e.target.dataset.field==='rpWord')act('rpLookup')
         if(e.key==='Escape'){e.preventDefault();act(pending?'cancel':local.report.again?'rpDiscard':local.report.find?'rpFold':local.report.inHistory?'rpCurrent':local.report.preview?'rpEdit':'rpBack')}
         return
       }
       if(local.listen){
         if(e.key==='Escape'){e.preventDefault();act('lsBack')}
         return
       }
       if(local.genre){
         if(e.key==='Escape'){e.preventDefault();act(pending?'cancel':local.genre.preview?'gEdit':'gBack')}
         if(e.key==='Enter'&&!e.isComposing&&e.target.dataset.field==='gTerm')act('gFind')
         return
       }
       if(local.dispatch){
         if(e.key==='Escape'&&!pending){e.preventDefault();act('xBack')}
         return
       }
       if(local.trail){
         if(e.key==='Escape'&&!pending){e.preventDefault();act(local.trail.table?'tBack':local.trail.duo?(local.trail.duo.clip?'dClear':'dBack'):'rBack')}
         else if(e.key==='Enter'&&!e.isComposing&&e.target.dataset.field==='rQuestion'){e.preventDefault();act('rFind')}
         return
       }
       if(local.journal){if(e.key==='Escape'&&local.journal.mode!=='home'){e.preventDefault();act('jBack')}return}
       if(e.key==='Enter'&&!e.isComposing&&['term','aliases'].includes(e.target.dataset.field)){e.preventDefault();act('runFind')}
       else if(e.key==='Escape'&&local.read?.showResults){e.preventDefault();act('fullText')}
       else if(e.key==='Escape'&&local.read?.font){e.preventDefault();act('font')}
       else if(e.key==='Escape'&&local.read?.focus){e.preventDefault();act('focusMode')}
       else if(e.key==='Escape'&&local.read?.review){e.preventDefault();act('cancel')}
       else if(e.key==='Escape'&&local.read?.clip){e.preventDefault();act(local.read.clip.edit?'dropThought':'closeClip')}
       else if(['Enter',' '].includes(e.key)&&e.target.classList?.contains('stroke')){e.preventDefault();act(e.target.dataset.do)}
       return
     }
     if(e.key==='Enter'&&!e.isComposing&&e.target.dataset.do==='query'){
       e.preventDefault();act('submit')
     }
     if(e.key==='Escape'&&drawer){e.preventDefault();close()}
     else if(e.key==='Escape'&&review){e.preventDefault();act('cancel')}
   },{signal})
   root.addEventListener('input',e=>{
     if(local){
       const key=e.target.dataset.field
       if(!key||pending)return
       ++serial
       if(local.report){
         const r=local.report
         if(key==='rpWord'&&r.find){
           r.find.term=e.target.value
           r.find.result=null
           root.querySelector('.rqHits')?.replaceChildren()
         }
         if(key==='rpNote'&&r.result&&!r.inHistory){
           r.notes[r.index]=e.target.value;r.notice=''
           const save=q('rpSave'),undo=q('rpUndo'),status=root.querySelector('.rhStatus')
           if(save)save.disabled=!rpCanSave(r)
           if(undo)undo.disabled=!rpDirty(r)
           if(status)status.textContent=!rpJudged(r)?'先核对或存疑至少一项':rpDirty(r)?'有未保存的内容':'已保存'
         }
         if(key==='rpQuestion'&&!r.result&&!r.preview){
           r.question=e.target.value.replace(/[\r\n]+/g,' ')
           r.edited=true
         }
         return
       }
       if(local.genre){
         const g=local.genre
         if(key==='gTerm')g.query=e.target.value
         if(key==='gPrediction')g.answers[g.step]=e.target.value
         return
       }
       if(local.dispatch)return dispatchInput(local.dispatch,key,e.target.value)
       if(local.trail?.table)return tableInput(local.trail.table,key,e.target.value)
       if(local.trail?.duo){
         const d=local.trail.duo
         if(['d-view','d-reason','d-pending'].includes(key)){
           d[key.slice(2)]=e.target.value;d.dirty=true;d.notice=''
           const badge=root.querySelector('.dBar .soft')
           if(badge)badge.innerHTML=icon('note',15)+' 未保存'
           const msg=root.querySelector('.dDesk .jNotice')
           if(msg)msg.hidden=true
         }
         return
       }
       if(local.trail)return trailInput(local.trail,key,e.target.value)
       if(local.journal){
         const o=local.journal
         if(key==='termJournal'){
           o.term=e.target.value
           const list=root.querySelector('.jRows')
           if(list)list.innerHTML=journalRows(o)
         }else if(key.startsWith('j-')){
           const k=key.slice(2)
           o[k]=k==='question'?e.target.value.replace(/[\r\n]+/g,' '):e.target.value
           o.dirty=true
           if(k==='due')root.querySelectorAll?.('.jDates button').forEach(el=>el.setAttribute('aria-pressed','false'))
         }
         return
       }
       if(key==='sectionQuery')return fly.filterContents(root,e.target.value)
       if(key==='catalogQuery'){
         filters.term=e.target.value
         const list=root.querySelector('.shelfEntries')
         if(list)list.innerHTML=libraryCards(local)
       }else if(local.read?.showResults&&['term','aliases'].includes(key)){
         local.read.finder[key]=e.target.value;local.read.finder.results=null
         root.querySelector('.searchResults')?.replaceChildren()
       }else if(local.read&&key==='question'){
         resetHits(local.read)
         local.read.question=e.target.value.replace(/[\r\n]+/g,' ')
         root.querySelectorAll?.('.ff-prompts button').forEach((el,i)=>el.setAttribute('aria-pressed',String(local.read.question===fly.questions[i][1])))
         root.querySelectorAll?.('.angles button').forEach((el,i)=>el.setAttribute('aria-pressed',String(local.read.question===promptsFor(local.read)[i])))
         root.querySelectorAll?.('.lenses button').forEach(el=>el.setAttribute('aria-pressed','false'))
       }else if(local.read?.clip&&key==='thought')local.read.clip.draft=e.target.value
       else if(local.form&&!local.preview){
         if(key!=='synthetic')local.formEdited=true
         local.form[key]=key==='synthetic'?e.target.checked:e.target.value
       }
       return
     }
     if(!s)return
     if(s.view==='lesson'){
       const field=e.target.dataset.do
       if(field==='rate')setRate(Number(e.target.value))
       else if(['initial','conclusion','missing'].includes(field)){
         s.lesson.edited=true
         s.lesson[field]=e.target.value
       }
       return
     }
     if(e.target.dataset.do==='draft')s.drafts[selected(s)]=e.target.value
     if(e.target.dataset.do==='query'){
       invalidate()
       s.find=newSearch(e.target.value)
       // Keep the live input (including its IME composition) intact during edits.
       const results=root.querySelector('.results')
       if(results&&!results.querySelector('.example'))results.innerHTML=examples(s)
       root.querySelectorAll?.('.chapter.current').forEach(el=>el.classList.remove('current'))
       const side=root.querySelector('.right')
       if(side)side.innerHTML=readingList(s)
       root.querySelector('.alert')?.remove()
     }
   },{signal})
   root.addEventListener('change',e=>{
     if(local){
       if(pending)return
       if(local.listen){
         if(e.target.dataset.field==='lsVoice')act('lsVoice-'+e.target.value)
         return
       }
       if(local.report){
         const r=local.report,i=Number(e.target.value)
         if(e.target.dataset.field==='rpRevision'&&r.inHistory&&r.history[i]){r.compare=i;draw('rpNotes')}
         return
       }
       if(local.genre)return
       if(local.dispatch){
         const k=e.target.dataset.xselect
         if(k)return dispatchChange(local.dispatch,k,e.target.type==='checkbox'?e.target.checked:e.target.value)
         return
       }
       if(local.trail?.table){
         if(e.target.dataset.tselect)return tableSelect(local.trail.table,e.target.dataset.tselect,e.target.value)
         return
       }
       if(local.trail?.duo){
         const k=e.target.dataset.dselect
         if(k==='paper0'||k==='paper1')duoChapter(local.trail.duo,Number(k.at(-1)),Number(e.target.value))
         return
       }
       if(local.journal){
         const field=e.target.dataset.jselect
         if(field)return journalChange(local.journal,field,field==='includeAI'?e.target.checked:e.target.value)
         return
       }
       if(e.target.dataset.field==='searchJump'&&local.read?.showResults){
         if(e.target.value!=='')act('findPage-'+e.target.value)
         return
       }
       if(['start','end'].includes(e.target.dataset.bound)){
         const w=local.read,c=w?.clip,key=e.target.dataset.bound
         if(!isPdf(w)||!c||c.edit||c.id)return
         const anchors=c.anchors.map(a=>({...a}))
         anchors[key==='start'?0:anchors.length-1][key]=Number(e.target.value)
         showClip(w,anchors)
         return draw('position')
       }
       if(['order','state','format'].includes(e.target.dataset.filter)){
         filters[e.target.dataset.filter]=e.target.value
         root.querySelector('.shelfEntries').innerHTML=libraryCards(local)
         return
       }
       if(e.target.hasAttribute('data-file'))return readFile(e.target.files[0])
       if(e.target.hasAttribute('data-edition')&&local.read?.clip?.edit){failure='请先保存或取消正在编辑的想法。';return draw('thoughtField')}
       if(e.target.hasAttribute('data-edition'))return switchVersion(local.items[Number(e.target.value)])
       return
     }
     const id=Number(e.target.value)
     if(!s||!['range','searchRange'].includes(e.target.dataset.do)||![0,1,2,3].includes(id))return
     if(!replaceMap(s)){e.target.value=String(s.range);return}
     invalidate()
     review=null;s.atlas=null
     const finding=s.view==='search'
     s.study=null;s.find=newSearch(s.find.question)
     s.range=id;s.id=s.last=s.source=id||s.last;s.view=finding?'search':'map'
     drawer=''
     if(finding&&s.find.question.trim())return search()
     draw(finding?'searchRange':smallLeft?'left':'range')
   },{signal})
   const syncTheme=()=>{
     const {theme,ui}=document.documentElement.dataset
     shell.dataset.theme=theme||'light'
     shell.dataset.ui=ui==='lanhuan'?'lanhuan':'classic'
     shell.dataset.skin=document.documentElement.dataset.skin||''
     const active=!!fly&&!offlineFile&&document.documentElement.dataset.helix!==undefined
     const changed=(shell.dataset.helix==='on')!==active
     shell.dataset.helix=active?'on':'off'
     if(changed&&local&&!pending&&root.querySelector('.stacks'))draw()
   }
   const themeObserver=new MutationObserver(syncTheme)
   syncTheme()
   themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-ui','data-skin','data-helix']})
   const wiring=new ResizeObserver(()=>{
     const atlas=local?local.read?.atlas:s?.atlas
     if(!signal.aborted&&!local?.report&&!local?.listen&&!local?.genre&&!local?.dispatch&&!local?.journal&&!local?.trail&&atlas)connect(root.querySelector('.constellation'),atlas)
   })
   // Crossing a column breakpoint can redraw the toolbar and resize this host.
   // Defer that write until WebKit has delivered the whole batch of sizes.
   let layoutFrame=0
   const observer=new ResizeObserver(()=>{
     if(layoutFrame||signal.aborted)return
     layoutFrame=requestAnimationFrame(()=>{
       layoutFrame=0
       layout()
     })
   })
   signal.addEventListener('abort',()=>{if(layoutFrame)cancelAnimationFrame(layoutFrame)},{once:true})
   signal.addEventListener('abort',()=>{observer.disconnect();themeObserver.disconnect();wiring.disconnect();review=null;local=null;if(s){s.atlas=null;if(s.lesson)s.lesson.prompt=null;for(const l of s.exercises.values())l.prompt=null}},{once:true})
   layout()
   observer.observe(host)
   // The shell can change height without resizing the reader (e.g. ⌘\).
   for(const id of ['topNavigation','banner']){
     const bar=document.getElementById?.(id)
     if(bar)observer.observe(bar)
   }
   if(offlineFile&&startInk&&practice){
     // This shortcut lives exclusively in the standalone in-memory demo.
     localShelf(false)
     const item=request('bookImport',{...tide(),scene:'read',synthetic:true,confirmation:'example'},true).item
     readLocal(item,'c1',{demoInk:true})
   }else if(offlineFile&&startLibrary)localShelf(true)
   else if(inStudy({offline:offlineFile}))localShelf(true)
   else if(practice)openChapter()
   function locateDispatch(id,rev){
     if(offlineFile||signal.aborted)return
     localShelf()
     return send('bookDispatches',{},data=>{
       const active=data.letters.findIndex(h=>h.id===id&&h.rev===rev)
       local.dispatch={...data,mode:'mail',active,term:'',filter:'',position:0,
         notice:active<0?'协作版本已变化，请从来源回执中重新选择。':''}
       return 'xStart'
     })
   }
   function locateEdition(target){
     if(offlineFile||signal.aborted)return
     localShelf()
     return send('bookLibrary',{},data=>{
       local.items=data.items;local.positions=data.positions||{};local.dueCount=data.dueCount||0
       const item=data.items.find(t=>!t.archived&&t.book===target.book&&t.version===target.version&&t.rev===target.editionRev)
       if(!item)throw Error('书籍版本已变化，请重新搜索。')
       readLocal(item,target.chapter,{target})
     })
   }
   return {closeState,locateDispatch,locateEdition}
 }

 const css=`
 :host{display:block;container:book-surface / inline-size;--serif:"Songti SC","STSong","Noto Serif CJK SC",serif;
   --paper:#fffefa;--ground:#fff;--text:#172b25;--shade:#425b53;--muted:#647970;
   --rule:#dfe7e1;--pine:#116449;--jade:#13805a;--mist:#e3f2e9;--side:#f2f7f3;
   --light:#f7faf7;--warm:#fbf2df;--ocher:#92560a;--goldline:#d5aa69;
   --dot:#dce8df;--bloom:#f0f9f3;--fd:var(--font-delta,0px);
   background:var(--ground);color:var(--text);font:calc(14px + var(--fd))/1.55 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;
   -webkit-font-smoothing:antialiased;letter-spacing:.015em}
 :host([data-theme=dark]){--ground:#172320;--paper:#1d2a26;--text:#eaf3ec;--shade:#cddbd4;--muted:#a2b8ac;--rule:#31483e;
   --pine:#86dcb4;--jade:#75cc9e;--mist:#254538;--side:#15211d;--light:#1e2e28;
   --warm:#382e20;--ocher:#f2c682;--goldline:#947345;--dot:#31483e;--bloom:#21342d}
 *{box-sizing:border-box}
 svg{vertical-align:middle;flex:none}
 button,textarea,select{color:inherit;font:inherit;border:0;letter-spacing:inherit}
 button,select,::slotted(button){cursor:pointer}
 button{display:inline-flex;justify-content:center;align-items:center;gap:6px;padding:0;background:none;border-radius:7px;font-weight:500;
   transition:transform .16s}
 button:active{transform:scale(.986)}
 button:focus-visible,select:focus-visible,[tabindex]:focus-visible,::slotted(button:focus-visible){outline:2px solid var(--jade);outline-offset:2px}
 p,h1,h2,h3,blockquote{margin:0}
 h1,h2,.caption strong,.bar strong,.quote p,article p{font-family:var(--serif);font-weight:700}
 h1{font-size:calc(29px + var(--fd));line-height:1.36;letter-spacing:.025em}
 h2{line-height:1.45;font-size:calc(21px + var(--fd))}
 .desk{position:relative;display:flex;flex-direction:column;height:var(--available);min-height:420px;overflow:hidden}
 .bar,.bar>div,.columns,.mapTop,.mapTop>span,.source,.legend,.intro>div,.scope,.progress,.hint,.memo>div,.brand,.assistant,.where,.foot,.switch{display:flex;align-items:center}
 .bar{display:grid;grid-template-columns:1fr auto 1fr;border-bottom:1px solid var(--rule);height:60px;padding:0 20px;gap:8px}
 .bar>div{gap:12px;white-space:nowrap}
 .bar strong{font-size:calc(20px + var(--fd));letter-spacing:.06em}
 .bar small,.offline{font-size:calc(12px + var(--fd));padding:2px 8px;background:var(--light);color:var(--muted);border-radius:6px;border:1px solid var(--rule)}
 .bar>div:last-child{justify-content:flex-end}
 .pane{padding:7px;color:var(--shade);font-size:calc(13px + var(--fd))}
 .pane:hover,.close:hover,.inspect:hover,.para:hover{background:var(--mist);color:var(--pine)}
 .bar .tabs,.switch{border-radius:10px;padding:3px;gap:2px;background:var(--side);border:1px solid var(--rule)}
 .tabs button{padding:5px 19px;color:var(--shade);font-size:calc(14px + var(--fd))}
 .tabs button:hover,.switch button:hover{color:var(--pine)}
 .tabs button[aria-pressed=true],.switch button[aria-pressed=true]{background:var(--ground);color:var(--pine);font-weight:650;box-shadow:0 1px 4px #163d2921}
 .tabs button[aria-pressed=true] svg{fill:var(--pine)}
 .columns{min-height:0;flex:1;align-items:stretch;position:relative}
 aside,main,.mentor{overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--rule) transparent}
 aside{display:flex;flex-direction:column}
 .left{width:clamp(220px,19%,270px);padding:0 22px;background:linear-gradient(165deg,var(--side),var(--bloom) 58%,var(--light));border-right:1px solid var(--rule)}
 .binding{padding:clamp(26px,4.8vh,55px) 0 clamp(24px,4vh,43px);display:flex;justify-content:center}
 .cover{--paper:#ede0bd;background:repeating-linear-gradient(88deg,#764e2110 0px,transparent 1px,transparent 3px),
    repeating-linear-gradient(5deg,#8553320a 0px,transparent 1px,transparent 2px),linear-gradient(35deg,#d7c598,#f4ebcf 70%,#e5d7b7);
    box-shadow:0 1px 1px #49361985,0 6px 9px #3526112e,1px 15px 22px -10px #3d332766;
    aspect-ratio: .715;width:clamp(136px,20vh,195px);max-width:96%;position:relative;text-align:center;
    border-radius:3px 5px 5px 3px;color:#234339;isolation:isolate;container-type:inline-size}
 .cover:before,.cover:after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none}
 .cover:before{background:linear-gradient(90deg,#33210970,#ffffff3b 2%,#38250910 5%,#3e2f1738 6%,#fff6 7%,transparent 8%,transparent 98%,#846f4140);z-index:1}
 .cover:after{inset:5% 5% 5% 10%;border:1px solid #73552059;border-radius:1px}
 .edition{margin:13% 0 0 5%;font-size:5.8cqw;letter-spacing:.13em}
 .cover strong{display:block;margin:4% 0 0 6%;font:900 17cqw/1.3 var(--serif);letter-spacing:.04em;color:#182f26}
 .coverArt{position:absolute;inset:auto 0 11%;overflow:hidden}
 .coverArt>svg{width:100%;display:block}
 .stamp{position:absolute;bottom:7.7%;left:45%;font:600 5cqw var(--serif);color:#a44930;border:1px solid;padding:0 2px;border-radius:2px}
 .eyebrow{color:var(--pine);font-size:calc(13px + var(--fd));font-weight:600;letter-spacing:.12em}
 .contents{padding:0 1px}
 .contents h2{margin:5px 0 18px;font-size:calc(23px + var(--fd))}
 .chapters{border-top:1px solid var(--rule);padding:13px 0}
 .chapter{display:flex;gap:12px;width:100%;padding:11px;color:var(--shade);justify-content:flex-start;font-size:calc(14px + var(--fd));margin:2px 0}
 .chapter small{font-size:12px;font-variant-numeric:tabular-nums;color:var(--muted)}
 .chapter svg{margin-left:auto;opacity:.75}
 .chapter:hover,.chapter.current{color:var(--pine);background:var(--mist)}
 .chapter.current{font-weight:650}
 .progress{justify-content:space-between;font-size:calc(12px + var(--fd));color:var(--muted);margin-top:14px}
 .progress span{color:var(--pine);font-weight:550}
 .track{display:flex;gap:5px;margin:9px 0 28px}
 .track i{height:4px;flex:1;border-radius:3px;background:var(--rule)}
 .track i.seen{background:var(--jade)}
 .scope{margin-top:auto;border-top:1px solid var(--rule);padding:17px 0 20px;gap:5px;color:var(--shade);font-size:calc(13px + var(--fd));position:relative;white-space:nowrap}
 .scope select{appearance:none;padding:6px 18px 6px 4px;background:transparent;border-radius:6px;color:var(--pine);margin-left:auto;font-weight:550}
 .scope svg:last-child{position:absolute;right:0;pointer-events:none;color:var(--pine)}
 main{flex:1;min-width:0;container-type:inline-size;background:var(--ground)}
 .guide{min-height:100%;display:flex;flex-direction:column;padding:20px clamp(18px,4cqw,40px) 24px;max-width:1040px;margin:auto}
 .mapTop,.source,.assistant,.foot{justify-content:space-between}
 .mapTop>span{color:var(--pine);gap:9px;font-size:calc(16px + var(--fd));font-weight:650}
 .mapTop small{display:none;font-size:12px;color:var(--muted);font-weight:400}
 .switch button{padding:5px 10px;color:var(--muted)}
 .intro{text-align:center;padding:clamp(12px,2.6vh,32px) 0 2px}
 .intro h1{font-size:calc(clamp(21px,4.35cqw,34px) + var(--fd));text-wrap:balance}
 .intro>div{margin-top:10px;color:var(--muted);font-size:calc(13px + var(--fd));gap:14px;justify-content:center}
 .intro i{height:13px;border-left:1px solid var(--rule)}
 .link{color:var(--pine);gap:3px;font-weight:600;font-size:calc(13px + var(--fd));padding:3px 0}
 .link:hover{text-decoration:underline;text-underline-offset:4px}
 .graph{position:relative;display:grid;flex:1;isolation:isolate;margin:6px 0}
 .graph:before{content:"";position:absolute;inset:0 -3%;background:radial-gradient(var(--dot) .85px,transparent 1px) 50%/16px 16px;
    mask-image:radial-gradient(ellipse 76% 69%,#000 48%,transparent 98%);z-index:-1}
 .plot{width:100%;max-width:820px;position:relative;min-height:345px;max-height:600px;margin:0 auto;align-self:stretch}
 .plot>svg{position:absolute;width:100%;height:100%;inset:0}
 .plot>svg path{fill:none;stroke:var(--jade);stroke-width:1.9;vector-effect:non-scaling-stroke}
 .plot>svg .infer{stroke-dasharray:3 5;stroke:var(--ocher);stroke-linecap:round}
 .node{position:absolute;width:43%;max-width:302px;padding:clamp(11px,2cqw,19px) 5px;box-shadow:0 5px 16px -11px #17342848;
   border-radius:15px;background:var(--bloom);border:1px solid var(--rule);gap:clamp(8px,2cqw,18px);color:var(--text)}
 .node:hover{transform:translateY(-2px);box-shadow:0 5px 21px -7px #07553547}
 .node[aria-pressed=true]{border-color:var(--jade);box-shadow:0 0 0 3px var(--mist),0 8px 20px -12px #194b38a1}
 .node[aria-pressed=true]:after{content:"";background:var(--jade);border-radius:50%;width:7px;height:7px;position:absolute;right:10px;top:10px}
 .node .cut{width:29%;display:flex;justify-content:center;color:var(--pine);align-items:center;max-width:84px}
 .cut svg{width:100%}
 .n1{--paper:#154f3d;background:linear-gradient(128deg,#176446,#0d4939);color:#fff;left:50%;top:16%;translate:-50% -50%;border-color:#225e43}
 .n1 .cut{color:#f3e7bd}
 .n2,.n3{top:50%;translate:-50% -50%}
 .n2{left:24%}
 .n3{left:76%;background:var(--warm);border-color:color-mix(in srgb,var(--goldline) 44%,transparent)}
 .n3 .cut,.n4 .cut{color:var(--ocher)}
 .n3[aria-pressed=true],.n4[aria-pressed=true]{border-color:var(--goldline);box-shadow:0 0 0 3px var(--warm),0 6px 24px -12px #80561994}
 .n3[aria-pressed=true]:after,.n4[aria-pressed=true]:after{background:var(--ocher)}
 .n4{top:84%;left:50%;translate:-50% -50%;background:var(--paper);border-color:var(--goldline);width:47%}
 .n4 .cut{border:1.7px solid;border-radius:100%;width:clamp(33px,7.4cqw,52px);aspect-ratio:1;font:italic 700 clamp(25px,5cqw,38px) Georgia,serif}
 .caption{text-align:left}
 .caption strong{font-size:calc(clamp(17px,3.15cqw,24px) + var(--fd));line-height:1.4;letter-spacing:.01em}
 .caption small{font-size:calc(13px + var(--fd));display:flex;align-items:center;color:var(--pine);gap:2px;margin-top:4px}
 .n1 small{color:#ccf1dc}.n3 small,.n4 small{color:var(--ocher)}
 .n1[aria-pressed=true]:after{background:#a5edc3}
 .limited .node{left:50%;top:26%}.limited .n4{top:74%}
 .linear .plot{display:flex;flex-direction:column;height:auto;gap:14px;justify-content:center;max-height:none}
 .linear .plot>svg{display:none}
 .linear .node{width:80%;max-width:450px;translate:none;position:relative;inset:auto;align-self:center;justify-content:flex-start;padding:10px 18px}
 .linear .node{flex:none}.linear .cut{max-width:64px}
 .linear .caption{display:flex;align-items:center;justify-content:space-between;flex:1}
 .linear .caption small{margin:0}
 .linear+.legend{display:none}.legend{font-size:calc(12px + var(--fd));color:var(--muted);gap:7px;margin:2px 0 14px}
 .legend .link{margin-left:auto}
 .inquiry .link{margin-top:10px}.underMap{flex-wrap:wrap}
 .fromMap{font-size:calc(13px + var(--fd));padding:7px 10px;font-weight:600}
 .legend i{width:24px;border-bottom:2px solid var(--jade)}
 .legend i+i{border-bottom:2px dotted var(--ocher);margin-left:14px}
 .quote{padding:13px 20px 17px;background:var(--light);border-radius:12px;border:1px solid var(--rule);box-shadow:inset 3px 0 var(--jade)}
 .source{font-size:calc(13px + var(--fd));gap:8px;font-weight:600;color:var(--pine)}
 .source>svg:first-child{fill:var(--pine);stroke-width:1}
 .source button{margin-left:auto}
 .quote p{font-size:calc(clamp(17px,2.8cqw,21px) + var(--fd));font-weight:600;line-height:1.6;margin-top:5px}
 .gap{box-shadow:inset 3px 0 var(--ocher);display:flex;align-items:center;justify-content:space-between}
 .gap strong{color:var(--ocher)}
 .gap .link{flex:none}
 .right{border-left:1px solid var(--rule);width:clamp(316px,27%,414px);background:linear-gradient(175deg,var(--bloom),var(--ground) 25%)}
 .mentor{padding:24px clamp(21px,2vw,32px) 14px;flex:1}
 .brand{color:var(--pine);font:700 calc(23px + var(--fd)) var(--serif);gap:11px}
 .brand svg{width:45px}
 .offline{background:var(--ground)}
 .turn{padding:clamp(25px,4vh,42px) 0 22px}
 .where{color:var(--pine);font-weight:600;gap:6px;font-size:calc(13px + var(--fd))}
 .turn h2{margin:10px 0}
 .turn p,.quiz p{font-size:calc(16px + var(--fd));line-height:1.85;color:var(--shade);margin:4px 0 12px}
 .quiz{padding:22px 0 4px;border-top:1px solid var(--rule)}
 .quiz h3{font-size:calc(16px + var(--fd));font-weight:600;margin:10px 0 15px;line-height:1.6}
 .choice{display:flex;justify-content:flex-start;text-align:left;gap:10px;border:1px solid var(--rule);width:100%;margin:9px 0;padding:12px;border-radius:11px;color:var(--shade);background:var(--ground);font-size:calc(14px + var(--fd))}
 .choice b{background:var(--side);border-radius:7px;width:24px;height:24px;display:grid;place-items:center;font-size:12px;color:var(--pine);flex-shrink:0}
 .choice:hover,.choice.yes{background:var(--mist);border-color:var(--jade);color:var(--pine)}
 .choice.try{background:var(--warm);color:var(--ocher);border-color:var(--goldline)}
 .quiz .feedback{font-size:calc(14px + var(--fd));margin:14px 0 4px}
 .memo{margin:14px 20px 22px;border-radius:15px;border:1px solid var(--rule);box-shadow:0 4px 18px #3264480d;padding:14px 14px 11px;background:var(--ground)}
 .memo:focus-within{border-color:var(--jade);box-shadow:0 0 0 2px var(--mist)}
 .memo:has(textarea:placeholder-shown) .save{background:var(--mist);color:var(--pine)}
 textarea{width:100%;padding:0;background:none;resize:none;outline:0;font-size:calc(15px + var(--fd));line-height:1.6}
 textarea::placeholder{color:var(--muted)}
 .memo>div{color:var(--muted);font-size:calc(13px + var(--fd));gap:5px;margin-top:9px}
 .save{background:var(--pine);color:var(--ground);padding:7px 11px;border-radius:9px;margin-left:auto}
 .save:hover{filter:brightness(1.12)}
 .reader{background:var(--paper);min-height:100%;padding:28px clamp(20px,6cqw,62px)}
 article{margin:clamp(28px,7vh,76px) auto;max-width:650px}
 article h1{margin:8px 0 40px;font-size:calc(clamp(29px,6cqw,42px) + var(--fd))}
 article p,.journal blockquote{font-size:calc(20px + var(--fd));line-height:2;letter-spacing:.035em;font-weight:500;margin:24px 0}
 article p{position:relative;padding:0 35px 0 38px;scroll-margin:30px}
 .para,.inspect{position:absolute;top:5px;font:500 13px -apple-system,sans-serif;color:var(--muted);width:30px;height:30px}
 .para{left:0}.inspect{right:0;color:var(--pine)}
 mark{background:var(--mist);color:var(--text);padding:4px 0;border-bottom:1px solid var(--jade)}
 .hint,.end{color:var(--muted);font-size:calc(13px + var(--fd));gap:6px;justify-content:center;text-align:center}
 .end{padding-top:20px;color:var(--ocher);font-size:11px}
 .journal h1{margin-bottom:12px}
 .journal .hint{text-align:left;justify-content:flex-start;margin-bottom:38px}
 .journal section{border-top:1px solid var(--rule);padding:18px 0}
 .journal p{padding:0;white-space:pre-wrap;overflow-wrap:anywhere;margin:10px 0}
 .journal blockquote{border-left:3px solid var(--jade);padding:3px 14px;margin:10px 0;background:var(--light);font-size:calc(16px + var(--fd));color:var(--shade)}
 .soft{padding:10px 15px;color:var(--pine);background:var(--mist)}
 .soft:hover{box-shadow:inset 0 0 0 1px var(--jade)}
 .veil,.drawer{position:absolute;inset:0;z-index:2}
 .veil{background:#0a211b49}
 .drawer{z-index:3;width:min(365px,95%);background-color:var(--ground);box-shadow:0 10px 30px #071a172b}
 .drawer.right{left:auto}.drawer.left{right:auto}
 .drawer .assistant{padding-right:30px}
 .close{position:absolute;right:10px;top:18px;width:30px;height:30px;background:var(--light);z-index:4}
 .drawer.right .close{top:26px}
 .welcome{min-height:var(--available);padding:clamp(24px,7vw,108px) 6%;background:var(--side);display:grid;align-content:center}
 .hero,.foot{width:100%;max-width:1130px;margin:auto}
 .hero{background:radial-gradient(ellipse at 80% 60%,#156456,#073932 54%,#0a3029);
    color:#fdfbf1;display:flex;align-items:center;position:relative;border-radius:22px;overflow:hidden;padding:clamp(30px,6vw,90px)}
 .hero>div{z-index:1}
 .hero>svg{position:absolute;width:47%;right:2%;color:#9de8c8}
 .hero .brand{color:#a6ebcc}
 .hero h1{font-size:clamp(30px,4.2vw,56px);margin:35px 0 15px}
 .hero p{font-size:calc(17px + var(--fd));color:#d4e9dd;line-height:1.8}
 /* Light-DOM button delegates to the existing shell action. Override the outer button theme. */
 ::slotted(button){padding:13px 22px!important;border:none!important;font-weight:600!important;font-size:calc(15px + var(--fd))!important;border-radius:10px;background:#e3f7eb!important;color:#134235!important;margin-top:30px}
 ::slotted(button:hover){background:#c9f0db!important}
 .foot{padding:18px 0;color:var(--shade);flex-wrap:wrap;gap:12px}
 @media(max-height:750px){
   .bar{height:51px}
   .guide{padding-block:12px 16px}
   .intro{padding-top:4px}.intro>div{margin-top:5px}
   .plot{min-height:300px;max-height:430px}
   .node{padding:8px 4px}.node .cut{max-width:63px}
   .quote{padding:9px 16px}.quote p{margin:2px 0 0}
   .legend{margin-bottom:9px}
   .binding{padding:20px 0}.cover{width:clamp(116px,19vh,141px)}
   .contents h2{margin-bottom:7px}.chapters{padding:7px 0}.chapter{padding:8px}
   .progress{margin:8px 0 0}.track{margin:7px 0 14px}.scope{padding:12px 0}
   .mentor{padding-top:14px}.turn{padding:18px 0 11px}.turn h2{margin:5px 0}
   .turn p{font-size:calc(15px + var(--fd));line-height:1.65;margin:4px 0}
   .quiz{padding:14px 0 0}.quiz h3{margin:6px 0 8px}.choice{padding:8px}
   .memo{margin:6px 16px 14px;padding:9px 12px}.memo>div{margin:0}
   textarea{height:32px}.drawer.right .close{top:16px}
 }
 @media(max-height:630px){
   .guide{padding-block:8px 10px}.mapTop{margin-bottom:0}
   .intro{padding:0}.intro>div{margin-top:1px}.intro h1{font-size:calc(23px + var(--fd))}
   .plot{min-height:240px}
   .graph:not(.linear) .node{padding:6px 4px}
   .graph:not(.linear) .caption strong{font-size:calc(17px + var(--fd))}
   .caption small{margin-top:0}.node .cut{max-width:54px}.n4 .cut{max-width:39px}
   .legend{margin:0 0 6px}.quote{padding:7px 14px}
   .quote p{font-size:calc(17px + var(--fd))}
   .turn{padding:10px 0}.quiz{padding-top:10px}.choice{margin:6px 0;padding:6px}
   .mentor{padding-top:11px}.drawer.right .close{top:13px}
 }
 @container book-surface (max-width:899px){.mapTop small{display:inline}}
 @container (max-width:760px){
   .bar{padding:0 10px}.bar .tabs button{padding:5px 11px}
   .pane span,.bar small{display:none}.bar>div{gap:3px}
   .hero>svg{opacity:.32;width:60%;right:-14%}.foot{font-size:14px}
 }
 @container (max-width:550px){
   .node{gap:6px;width:46%}.n4{width:54%}
   .caption strong{font-size:calc(15px + var(--fd))}.caption small{font-size:12px}
   .bar .tabs button{padding:5px 8px}
   .tabs svg,.bar strong{display:none}
   .linear .node{width:96%}.linear .caption{display:block}
 }
 .mapTools,.lineTitle,.candidateTop,.confirm,.promptTitle,.query,.filter,.slip small,.local,.tray,.loading{display:flex;align-items:center}
 .mapTools{gap:12px}
 .ask,.go{background:var(--pine);color:var(--ground);font-size:calc(14px + var(--fd));font-weight:600;white-space:nowrap}
 .ask{padding:7px 13px;border-radius:9px}
 .ask:hover,.go:not(:disabled):hover{filter:brightness(1.1);box-shadow:0 4px 10px #174e3320}
 .go{padding:10px 16px;border-radius:10px}
 .go:disabled{opacity:.56;cursor:default}
 .loading{height:var(--available);justify-content:center;flex-wrap:wrap;align-content:center;padding:24px;gap:14px;color:var(--shade)}
 .alert{color:var(--ocher);background:var(--warm);padding:12px 18px;font-size:calc(14px + var(--fd))}
 .finder{max-width:920px;margin:auto;padding:22px clamp(18px,4cqw,42px) 0}
 .mapTop .local{font-size:calc(13px + var(--fd));font-weight:500;color:var(--muted);gap:5px}
 .questionBox,.studyTitle{margin:20px 0 26px;padding:clamp(19px,4cqw,32px);border-radius:18px}
 .questionBox{position:relative;isolation:isolate;overflow:hidden;background:radial-gradient(ellipse at top right,#196d57,#0b4b3c 52%,#073c32);color:#f7fffa}
 .questionBox:before{content:"";position:absolute;inset:0;z-index:-1;opacity:.28;
   background:repeating-radial-gradient(ellipse 65% 133% at 105% -22%,transparent,transparent 7px,#a1edc6 8px,transparent 9px);
   mask-image:linear-gradient(65deg,transparent 55%,#000)}
 .promptTitle{gap:11px;margin:0 0 16px}.promptTitle svg{width:41px;color:#c6eed3}
 .promptTitle h1,.studyTitle h1{font-size:calc(clamp(21px,3.9cqw,30px) + var(--fd))}
 .query{padding:6px 7px 6px 16px;gap:5px;background:#fffefa;border-radius:13px}
 .query:focus-within{box-shadow:0 0 0 3px #88e7ba80}
 .query input{flex:1;width:0;min-width:0;background:none;border:0;appearance:none;color:#1c382e;outline:0;font:calc(17px + var(--fd))/1.6 var(--serif);color-scheme:light}
 .query input::placeholder{color:#708277}
 .query .go{background:#176649;color:#fff}
 .filter{position:relative;gap:6px;width:fit-content;color:#d2eadd;font-size:calc(13px + var(--fd));margin-top:13px}
 .filter i{width:1px;height:12px;background:#ffffff52;margin:0 5px}
 .filter select{appearance:none;border:0;background:none;cursor:pointer;color:white;font-weight:600;padding:3px 19px 3px 3px}
 .filter select:focus-visible{outline-color:white}
 .filter svg:last-child{position:absolute;right:0;pointer-events:none}
 .results{padding-bottom:16px}
 .lineTitle{justify-content:space-between;gap:12px;margin-bottom:14px;font-size:calc(16px + var(--fd));font-weight:600}
 .lineTitle small,.candidateTop small,.studyTitle small,.plan .turn small{color:var(--muted);font-size:calc(13px + var(--fd));font-weight:400}
 .example{width:100%;padding:18px 4px;border-radius:0;border-bottom:1px solid var(--rule);justify-content:space-between;text-align:left;font-size:calc(16px + var(--fd));color:var(--shade)}
 .example:hover,.example svg{color:var(--pine)}
 .candidate{padding:12px 18px 16px;border:1px solid var(--rule);border-radius:13px;background:var(--ground);margin-bottom:12px}
 .candidate.picked{border-color:color-mix(in srgb,var(--jade) 43%,var(--rule));background:var(--light)}
 .candidateTop{gap:12px;flex-wrap:wrap}.candidateTop .link{margin-left:auto}
 .tick{color:var(--pine);font-weight:600;gap:9px}
 .tick i{width:18px;height:18px;display:grid;place-items:center;border:1px solid var(--muted);border-radius:5px}
 .picked .tick i{background:var(--pine);color:var(--ground);border-color:var(--pine)}
 .candidate p,.step p,.slip p{font-family:var(--serif);font-size:calc(18px + var(--fd));line-height:1.85;margin-top:8px}
 .candidate mark,.step mark{color:var(--ocher);background:var(--warm);border-bottom:1px solid var(--goldline);padding:2px 0}
 .manual{margin:6px 0 12px}
 .candidate,.candidate button,.manual{scroll-margin-bottom:78px}
 .confirm{position:sticky;bottom:0;gap:10px;padding:14px 0;border-top:1px solid var(--rule);background:var(--ground);justify-content:space-between;flex-wrap:wrap;color:var(--shade)}
 .confirm b{color:var(--pine)}.miss{background:var(--light);text-align:center;padding:26px 12px;border-radius:12px;color:var(--shade)}
 .miss h2{margin:8px 0}
 .plan .where{margin:30px 0 9px}.plan .turn .where{margin:0}
 .plan .turn{padding-top:22px;border-top:1px solid var(--rule)}
 .tray{margin:16px 0 24px;align-items:stretch;flex-direction:column;gap:14px}
 .tray>p{color:var(--muted);line-height:1.9;margin-bottom:10px}
 .slip{display:block;padding:15px 17px;border:1px solid var(--rule);background:var(--ground);box-shadow:0 3px 10px #19322709;text-align:left;border-radius:11px}
 .slip:hover{border-color:var(--jade)}
 .slip p{font-size:calc(16px + var(--fd))}.slip small{font-weight:600;font-size:calc(13px + var(--fd));color:var(--pine);justify-content:space-between}
 .studyTitle{background:linear-gradient(120deg,var(--mist),var(--light));overflow-wrap:anywhere}
 .studyTitle h1{margin:8px 0 13px}
 .pathway{margin-bottom:26px}
 .stop{display:flex;gap:14px;position:relative;align-items:center;justify-content:space-between;min-height:90px;padding:12px 20px;margin-bottom:18px;border:1px solid var(--rule);border-radius:14px;background:var(--paper)}
 .stop.active{border-color:var(--jade);box-shadow:0 0 0 3px var(--mist)}
 .stop+.stop:before{content:"";position:absolute;height:18px;top:-19px;left:37px;border-left:1px dashed var(--jade)}
 .step{gap:15px;align-items:start;text-align:left;justify-content:start;flex:1}
 .step small{display:grid;place-items:center;width:33px;height:33px;border-radius:50%;background:var(--mist);color:var(--pine);font-weight:600;flex:none}
 .step b{color:var(--pine);font-size:calc(13px + var(--fd))}.step p{margin-top:3px}
 .stop .link{flex:none}.finder .hint{padding-bottom:18px}
 @container (max-width:600px){
   .questionBox,.studyTitle{padding:16px;margin:14px 0 16px}.finder{padding-top:12px}
   .candidate{padding:10px 12px}.candidateTop{gap:7px}
   .ask,.go{padding:7px 10px}.mapTools{gap:6px}
   .stop{display:block;padding:14px}.step{width:100%}.stop .link{margin-left:48px}
 }
 @media(max-height:630px){
   .finder{padding-top:10px}.questionBox{padding:14px 17px;margin:10px 0 14px}
   .promptTitle{margin-bottom:10px}.promptTitle svg{width:32px}
   .filter{margin-top:6px}.lineTitle{margin-bottom:8px}
   .promptTitle h1{font-size:calc(21px + var(--fd))}.query{padding-block:4px}
   .finder .mapTop{min-height:24px}.finder .mapTop .link{padding-block:0}
   .candidate{padding:8px 13px;margin-bottom:8px}.candidate p{margin-top:3px;line-height:1.65}
   .confirm{padding:9px 0}.manual{margin:0 0 8px}
 }
 @container (max-width:470px){
   .mapTools .ask svg,.mapTop>span small,.promptTitle svg{display:none}
   .mapTop>span,.ask{font-size:13px}.switch button{padding:4px 6px}
 }
 .generateRow,.underMap,.readingKey,.proofRow,.review .meta,.cardBody small,.cardBody>span,.tier,.underMap span{display:flex;align-items:center}
 .generateRow{margin:-6px 0 22px;gap:12px;flex-wrap:wrap}
 .generateRow small,.review .confirm small{font-size:calc(13px + var(--fd));color:var(--muted)}
 .generateRow button{padding:12px 18px}
 .review .questionBox{padding:23px 26px;margin-bottom:22px}
 .review .where,.review .meta{color:#cbead9;gap:6px;font-size:calc(13px + var(--fd))}
 .review h1{font-size:calc(clamp(21px,4.15cqw,29px) + var(--fd));margin:10px 0 12px;overflow-wrap:anywhere}
 .proofRow{gap:14px;padding:12px 0;border-bottom:1px solid var(--rule);align-items:flex-start}
 .proofRow small{background:var(--mist);border-radius:50%;width:29px;line-height:29px;flex:none;text-align:center;font-size:12px;color:var(--pine)}
 .proofRow b{color:var(--pine);font-size:calc(13px + var(--fd))}
 .proofRow p{font:calc(18px + var(--fd))/1.7 var(--serif);margin-top:2px}
 .review .lineTitle{margin-bottom:0}
 .targetModel,.review details{font-size:calc(14px + var(--fd));overflow-wrap:anywhere;color:var(--shade)}
 .targetModel{margin:19px 0 12px;line-height:1.7}
 .targetModel b,.review summary{color:var(--pine)}
 .problem{color:var(--ocher);background:var(--warm);border-radius:8px;padding:10px 14px}
 .review details{margin-bottom:20px}
 .review summary{cursor:pointer;font-weight:550}
 .review pre{background:var(--light);border-radius:8px;padding:12px;white-space:pre-wrap;font:inherit;line-height:1.75}
 .review .confirm{padding-bottom:19px}.review .confirm small{flex:1;min-width:170px}
 .reviewSide .turn{border-bottom:1px solid var(--rule);margin:0 0 26px}
 .readingKey{gap:10px;align-items:baseline;margin-bottom:22px}
 .readingKey b{color:var(--ink);font-size:calc(15px + var(--fd))}
 .readingKey p{margin-top:3px;color:var(--shade)}.reviewSide .hint{padding:22px 0;border-top:1px solid var(--rule)}
 .live{padding:20px clamp(17px,4cqw,40px) 22px;isolation:isolate}
 .live .intro{padding-top:clamp(15px,2.5vh,28px)}
 .live .intro h1{font-size:calc(clamp(22px,4.15cqw,32px) + var(--fd));overflow-wrap:anywhere}
 .again{font-size:calc(13px + var(--fd));padding:7px 11px}
 .constellation{position:relative;flex:1;display:flex;flex-direction:column;justify-content:space-evenly;
    gap:clamp(42px,6.7vh,68px);margin:10px -10px 6px;isolation:isolate;padding:18px 23px}
 .constellation:before{content:"";position:absolute;inset:0 -2%;z-index:-2;
    background:radial-gradient(var(--dot) .95px,transparent 1.1px) 50%/16px 16px,radial-gradient(ellipse,var(--side),transparent 76%);
    mask-image:radial-gradient(ellipse 72% 68%,#000 50%,transparent 98%)}
 .tier{align-items:stretch;justify-content:center;gap:clamp(15px,4cqw,38px)}
 .wires{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
 .wires g{fill:var(--ground);stroke:var(--jade);stroke-width:1.6;opacity:.5}
 .wires path{fill:none;stroke-linecap:round;stroke-linejoin:round}
 .wires .lit{opacity:.95;stroke-width:1.9}
 .wires .possible_explanation,.wires .raises{stroke:var(--ocher)}
 .wires .possible_explanation path:not(.tip),.wires .raises path:not(.tip){stroke-dasharray:4 5}
 .wires .contrast{stroke:var(--muted)}
 .wires text{fill:var(--shade);font-size:calc(12px + var(--fd));font-weight:550;paint-order:stroke;stroke:var(--light);stroke-width:8;stroke-linejoin:round}
 .noRef{display:flex;gap:8px;color:var(--muted);font-size:13px;line-height:1.7;padding:12px 24px 21px}
 .observation{--ink:var(--pine)}.inference,.hypothesis{--ink:var(--ocher)}.question{--ink:var(--shade)}
 .point{position:relative;justify-content:flex-start;gap:clamp(10px,2.1cqw,20px);
   width:45%;max-width:310px;text-align:left;min-height:clamp(90px,12vh,112px);padding:13px clamp(12px,2.8cqw,25px);
   border-radius:16px;border:1px solid color-mix(in srgb,var(--ink) 24%,var(--rule));
   box-shadow:0 2px 3px #10322105,0 6px 22px -12px #13352926;
   background:linear-gradient(120deg,var(--ground),var(--light));color:var(--text);transition:box-shadow .18s,border-color .18s}
 .point:active{transform:none}
 .point:hover{border-color:var(--ink);box-shadow:0 7px 21px -8px #07553544}
 .tier .point:only-child{width:53%;max-width:335px;justify-content:center}
 .point.inference,.point.hypothesis{background:linear-gradient(135deg,var(--paper),var(--warm));border-color:var(--goldline)}
 .point.question{background:var(--paper);border-style:dashed}
 .point[aria-pressed=true]{--paper:#164d3f;--ink:#f3d292;border-color:#1d6854;border-style:solid;
   background:radial-gradient(ellipse at top left,#21694f,#104b3d 70%,#0b4136);color:#fffef3;
   box-shadow:0 0 0 3px var(--mist),0 10px 22px -10px #05432e70}
 .point[aria-pressed=true]:after{content:"";position:absolute;width:7px;height:7px;top:12px;right:12px;transform:rotate(45deg);
   background:#f5d895;box-shadow:0 0 10px #f5d89566}
 .engraving{width:30%;max-width:76px;flex:none;display:grid;color:var(--ink)}
 .engraving svg{width:100%}
 .cardBody{display:block;min-width:0;overflow-wrap:anywhere}
 .cardBody small,.cardBody>span{color:var(--ink);gap:7px;font-size:calc(12px + var(--fd));font-weight:550}
 .cardBody small{font-variant-numeric:tabular-nums;letter-spacing:.06em}
 .cardBody i{width:1px;height:.85em;background:currentColor;opacity:.5}
 .cardBody strong{display:block;font:700 calc(clamp(17px,3.1cqw,23px) + var(--fd))/1.4 var(--serif);margin:3px 0;letter-spacing:.02em;text-wrap:balance}
 .cardBody>span{gap:2px}
 .point.verbose .engraving{max-width:53px}
 .point.verbose{gap:13px;padding-inline:16px}
 .point.verbose strong{font-size:calc(clamp(16px,2.75cqw,19px) + var(--fd))}
 .point[aria-pressed=true] .cardBody>span{color:#c5e4d6}
 .atlasList{margin:25px 0 12px}
 .atlasList>div{margin-bottom:16px}
 .atlasList .point{width:100%;max-width:none}.atlasList .engraving{width:57px}
 .atlasList .related{margin-left:10px;display:flex;padding:5px 0}
 .underMap{margin:6px 0 10px;color:var(--muted);gap:14px;font-size:calc(13px + var(--fd))}
 .underMap span{gap:6px;margin-right:auto}
 .underMap .doubt{font-weight:500;color:var(--shade)}.underMap .doubt[aria-pressed=true],.caution{color:var(--ocher)}
 .caution{font-size:calc(14px + var(--fd));margin-bottom:8px;background:var(--warm);padding:8px 16px;border-radius:12px}
 .trace{border:1px solid var(--rule);background:linear-gradient(115deg,var(--side),var(--light));padding:13px 19px 15px;border-radius:13px}
 .trace+.trace{margin-top:8px}
 .trace p{font:600 calc(clamp(17px,2.9cqw,21px) + var(--fd))/1.65 var(--serif);margin-top:4px}
 .trace mark{color:var(--pine);border-bottom:1px solid var(--jade);background:var(--mist);padding:2px 0}
 .uncertain .source{color:var(--ocher)}.uncertain{background:linear-gradient(110deg,var(--warm),var(--paper))}
 .analysis .turn{padding-bottom:18px}
 .analysis .turn h2{font-size:calc(23px + var(--fd));line-height:1.45}
 .analysis .turn .where{color:var(--ink);letter-spacing:.03em}
 .analysis .link{margin-right:14px}
 .readingKey i,.analysis .turn i{width:7px;height:7px;display:inline-block;background:var(--ink);transform:rotate(45deg);margin:0 3px}
 .inquiry{padding:15px 18px 17px;background:var(--mist);border-radius:12px}
 .inquiry h3{font:650 calc(17px + var(--fd))/1.65 var(--serif);margin-top:7px}
 .chain{margin:22px 0 14px}
 .related{display:flex;justify-content:flex-start;align-items:baseline;text-align:left;gap:9px;color:var(--shade);margin-top:7px;
   font-size:calc(14px + var(--fd));line-height:1.65;padding:3px 0}
 .related:hover{color:var(--pine);text-decoration:underline}.related svg{align-self:center}
 .related small{flex:none;font-size:calc(12px + var(--fd));color:var(--muted)}
 .missing{padding:16px 0 0;border-top:1px solid var(--rule);font-size:calc(14px + var(--fd));color:var(--shade)}
 .missing b{font-weight:600;color:var(--ocher);font-size:calc(13px + var(--fd))}
 .missing p{line-height:1.75;margin-top:6px}
 .analysis,.atlasList,.live,.review{overflow-wrap:anywhere}
 @container (max-width:615px){
   .mapTop>span small,.guide .mapTools .link svg{display:none}
   .guide .mapTop>span{font-size:14px;gap:4px}
   .guide .mapTools{gap:9px}.guide .switch button{padding:5px 7px}
   .point{padding:10px 12px;width:48%}.tier .point:only-child{width:60%}
   .constellation{padding-inline:18px}
 }
 @container (max-width:475px){
   .guide .mapTop{flex-wrap:wrap;gap:9px}.guide .mapTools{width:100%;justify-content:space-between}
    .tier .point{width:48%;padding:10px}.tier .point:only-child{width:82%}.tier .point:not(:only-child) .engraving{display:none}
   .underMap{gap:8px;flex-wrap:wrap}.underMap span{display:none}
   .point{min-height:80px}.engraving{max-width:51px}
 }
 @media(max-height:750px){
   .live{padding-block:12px 16px}.live .intro{padding-top:10px}.live .intro>div{margin-top:5px}
   .constellation{gap:36px;padding-block:12px;margin-block:6px}
   .point{min-height:78px;padding-block:9px}.engraving{max-width:55px}
   .cardBody strong{font-size:calc(18px + var(--fd));margin:0}.underMap{margin:2px 0 7px}
   .trace{padding:8px 14px 11px}.trace p{margin-top:1px}
   .analysis .turn{padding-bottom:12px}.inquiry{padding:10px 14px}.chain{margin:12px 0}
   .review .questionBox{padding:15px 19px;margin-block:12px}.review .proofRow{padding:7px 0}
 }
 @media(max-height:630px){
   .live .intro h1{font-size:calc(21px + var(--fd))}.live .intro{padding-top:4px}
   .constellation{gap:29px;margin:2px -6px;padding-block:8px}.point{min-height:66px;padding-block:8px}
   .cardBody>span{display:none}.trace p{font-size:calc(16px + var(--fd))}
 }
 @media(prefers-reduced-motion:no-preference){
   .point:focus-visible{outline-offset:4px}
   .wires .lit path:not(.tip){animation:ink .48s ease-out}
   @keyframes ink{from{stroke-dashoffset:12}to{stroke-dashoffset:0}}
 }

 /* A reading spread. Keep the reference text still while the lesson scrolls. */
 .lab .bar{padding-inline:clamp(18px,2.6vw,42px)}
 .lab .bar strong{font-size:calc(17px + var(--fd));text-align:center}
 .lab .bar .link{font-size:calc(14px + var(--fd))}
 .spread{display:grid;grid-template-columns:36% minmax(0,1fr);min-height:0;flex:1}
 .leaves{overflow:auto;border-right:1px solid var(--rule);padding:clamp(23px,3vw,47px);display:flex;flex-direction:column;
   background:linear-gradient(110deg,var(--paper),color-mix(in srgb,var(--warm) 26%,var(--paper)));
   box-shadow:inset -12px 0 24px -24px #51371135}
 .leaves .where,.lessonBadge{font-size:calc(15px + var(--fd))}
 .leaves .where small,.lessonBadge span,.challenge small{margin-left:auto;color:var(--muted);font-size:calc(13px + var(--fd));font-weight:400}
 .chapterHead,.lessonEnd,.leafFoot,.tradeCaption,.streams,.streamsOut>div,.controlRow,.choices,.savedQuote,.record{display:flex;align-items:center}
 .chapterHead{justify-content:space-between;margin:clamp(22px,4.5vh,54px) 0 12px;padding:0 0 22px;border-bottom:1px solid var(--rule)}
 .chapterHead h2{margin-top:9px;font-size:calc(clamp(22px,2.35vw,38px) + var(--fd));letter-spacing:.035em}
 .chapterHead svg{width:44%;max-width:219px;color:color-mix(in srgb,var(--ocher),var(--shade))}
 .leaf{position:relative;display:flex;width:100%;gap:12px;align-items:baseline;justify-content:flex-start;padding:14px 0;text-align:left;
   font:500 calc(clamp(18px,1.52vw,23px) + var(--fd))/1.94 var(--serif);letter-spacing:.04em}
 .leaf svg{color:var(--muted);margin-left:auto}
 .leaf small{font:600 12px/21px -apple-system,sans-serif;display:inline-block;text-align:center;flex:0 0 21px;border-radius:50%;background:var(--side);color:var(--shade)}
 .leaf2 small,.leaf3 small{background:var(--pine);color:var(--ground)}
 .leaf3 small{background:var(--ocher)}
 .leaf>span{min-width:0;text-wrap:balance}.leafLine{letter-spacing:.025em}
 .leaf2 .leafLine,.leaf3 .leafLine{border:0;background:var(--mist);padding:3px 0;box-decoration-break:clone;-webkit-box-decoration-break:clone}
 .leaf3 .leafLine{background:var(--warm)}
 .leaf mark{background:none;color:var(--pine);border-bottom:1px solid var(--jade);padding:0}
 .leaf3 mark{color:var(--ocher);border-color:var(--goldline)}
 .leaf:hover .leafLine,.leaf.looked .leafLine{color:var(--pine)}
 .focusNote{margin-top:clamp(20px,5vh,56px);padding:22px 0;border-top:1px solid var(--rule);overflow-wrap:anywhere}
 .focusNote .where svg{width:32px;margin-right:3px}
 .focusNote h3{font:700 calc(19px + var(--fd))/1.6 var(--serif);margin-top:10px}
 .focusNote p{margin-top:10px;line-height:1.8;color:var(--shade);font-size:calc(16px + var(--fd))}
 .leafFoot{margin-top:auto;gap:6px;color:var(--muted);font-size:calc(13px + var(--fd))}
 .experiment{container-type:inline-size;min-height:0;scrollbar-gutter:stable}
 .experimentBody{padding:clamp(21px,3.6vh,45px) clamp(24px,5cqw,60px) 32px;max-width:1020px;margin:auto;overflow-wrap:anywhere}
 .lessonBadge{gap:9px}.lessonBadge span{margin-left:6px;padding-left:13px;border-left:1px solid var(--rule)}
 .experiment h1{margin:13px 0 8px;font-size:calc(clamp(25px,4.1cqw,39px) + var(--fd));letter-spacing:.025em}
 .lead{font-size:calc(16px + var(--fd));line-height:1.7;color:var(--shade);margin-bottom:19px}
 .trade{--paper:#123f36;--mint:#96efc2;--wheat:#ffd798;position:relative;isolation:isolate;overflow:hidden;padding:19px clamp(20px,3.3cqw,36px) 21px;
   background:radial-gradient(ellipse at 14% 8%,#185443,transparent 65%),linear-gradient(124deg,#0a362e,#082e29 82%,#103e35);
   border-radius:19px;color:#fffaf0;box-shadow:0 8px 25px -16px #032c2473,inset 0 0 0 1px #ecffd626}
 .trade:before{content:"";position:absolute;inset:0;opacity:.17;z-index:-1;
   background:repeating-radial-gradient(ellipse 74% 120% at 108% -45%,transparent,transparent 9px,#83bd9e 10px,transparent 11px);
   mask-image:linear-gradient(68deg,transparent 48%,#000)}
 .tradeCaption{font-size:calc(14px + var(--fd));color:#d0f5dd;font-weight:550;letter-spacing:.08em;gap:8px}
 .tradeCaption span{color:#d0e3d8;font-size:calc(12px + var(--fd));font-weight:400;letter-spacing:.025em;padding-left:12px;margin-left:6px;border-left:1px solid #d9ead54d}
 .streams{padding-block:10px 14px;max-width:735px;margin:auto;justify-content:space-between}
 .streams b,.trade output{font:600 calc(clamp(26px,4.5cqw,42px) + var(--fd))/1.15 Georgia,serif;font-variant-numeric:tabular-nums}
 .stall,.streamsOut span{font:600 calc(clamp(18px,2.85cqw,26px) + var(--fd))/1.6 var(--serif);white-space:nowrap}
 .stall{width:38%;text-align:center}.stall svg{width:100%;display:block;margin-bottom:4px;color:#f6e5ba}
 .forks{width:15%;height:clamp(128px,22cqw,206px);flex-shrink:1;overflow:visible;margin:0 1.6% 3% -3%}
 .streamsOut{width:46%}.streamsOut>div{gap:clamp(5px,1.1cqw,10px)}
 .crossRef{flex:none;width:23px;height:23px;border-radius:50%;color:#123c30;background:var(--mint);font-size:13px;font-weight:650}
 .owed .crossRef{background:var(--wheat)}.crossRef:hover,.crossRef:focus-visible{outline:2px solid #fff;outline-offset:2px}
 .streamsOut>div>svg{margin-left:auto}
 .streamsOut>div+div{margin-top:clamp(12px,2cqw,23px)}
 .streamsOut svg{width:35%;max-width:130px;flex-shrink:1;min-width:0}
 .collected svg,.collected b{color:var(--mint)}.owed svg,.owed b{color:var(--wheat)}
 .controlRow{border-top:1px solid #e2fff039;gap:18px;padding:17px 0 0;flex-wrap:wrap}
 .controlRow label{font-size:calc(15px + var(--fd));letter-spacing:.05em}
 .controlRow input{flex:1;min-width:75px;margin:0;background:transparent;appearance:none;height:26px;cursor:pointer;accent-color:var(--mint)}
 .controlRow input::-webkit-slider-runnable-track{background:linear-gradient(to right,var(--mint) var(--collected),var(--wheat) var(--collected));height:7px;border-radius:8px}
 .controlRow input::-webkit-slider-thumb{appearance:none;width:20px;height:20px;margin-top:-6.5px;background:#79d4a9;border:3px solid #f9fff6;border-radius:50%;box-shadow:0 0 0 6px #a4fdda1c,0 0 13px #afffec66}
 .controlRow input:focus-visible,.presets button:focus-visible{outline:2px solid #ddfff0;outline-offset:3px}
 .trade output{font-size:calc(21px + var(--fd));min-width:54px;text-align:right}
 .presets{display:flex;gap:4px;align-items:center}
 .presets button{border-radius:7px;border:1px solid #d6ffe434;padding:5px 8px;color:#ddeee2;font-size:calc(12px + var(--fd))}
 .presets button:hover,.presets button[aria-pressed=true]{background:#d3f9e51e;border-color:#bcf8d7ac;color:#fff}
 .footnote{display:flex;gap:6px;align-items:center;color:var(--muted);font-size:calc(13px + var(--fd));margin:13px 0 22px}
 .challenge .where{font-size:calc(14px + var(--fd));gap:7px}
 .challenge small{margin:0;font-size:calc(12px + var(--fd))}
 .challenge .where .link{margin-left:auto;color:var(--muted);font-weight:500}
 .challenge h2{font-size:calc(clamp(20px,3cqw,26px) + var(--fd));margin:7px 0 14px}
 .choices{gap:10px;flex-wrap:wrap}
 .option{flex:1 1 auto;padding:12px 15px;border:1px solid var(--rule);border-radius:11px;font-size:calc(15px + var(--fd));color:var(--shade);background:var(--light)}
 .option:hover,.option[aria-pressed=true]{border-color:var(--jade);background:var(--mist);color:var(--pine)}
 .follow{margin-top:16px;padding:18px 20px;border:1px solid var(--rule);background:var(--light);border-radius:14px;scroll-margin:15px}
 .follow h3,.record h3{font:700 calc(19px + var(--fd))/1.6 var(--serif)}
 .follow p,.record p{color:var(--shade);margin-top:6px;font-size:calc(15px + var(--fd));line-height:1.65}
 .follow .choices,.follow .link{margin-top:12px}.follow .response{margin-top:13px;color:var(--pine)}
 .follow .option{font-size:calc(14px + var(--fd));padding:9px 12px;background:var(--ground)}
 .follow .option[aria-pressed=true]{background:var(--mist)}
 .contrastCases,.comparison{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}
 .contrastCases>div,.comparison>div,.first{border-radius:12px;padding:15px 18px;background:var(--side);font-size:calc(14px + var(--fd));color:var(--pine)}
 .contrastCases>div{padding:12px 14px;background:var(--mist)}.contrastCases>div+div{background:var(--warm);color:var(--ocher)}
 .contrastCases b{display:block;margin-top:4px;font:600 calc(19px + var(--fd))/1.5 Georgia,var(--serif)}
 .lessonEnd{justify-content:space-between;gap:16px;margin-top:20px;flex-wrap:wrap}
 .lessonEnd small{color:var(--muted);font-size:calc(13px + var(--fd))}
 .lessonEnd .go{margin-left:auto;min-height:44px}
 .lessonEnd .thought{flex:1;min-width:min(200px,100%)}
 .thought{display:block}.thought b,.proofPicker b{color:var(--shade);font-weight:550}
 .thought textarea{display:block;resize:vertical;min-height:55px;background:var(--light);color:var(--text);border:1px solid var(--rule);border-radius:11px;padding:10px 14px;margin-top:7px;height:auto}
 .lessonEnd .thought textarea{height:46px;min-height:46px}
 .thought textarea:focus{outline:2px solid var(--jade);outline-offset:1px}
 .writing{min-width:0;border:0;padding:0;margin:0;display:grid;gap:16px}
 .writing .choices{margin-top:9px}.writing .option{flex:0 1 auto;padding:8px 20px}
 .writing .lessonEnd{margin-top:3px}
 .first,.comparison{margin:20px 0}.writing .first{margin:0}
 .comparison>div+div{background:var(--mist)}
 .first p,.comparison p{margin-top:8px;text-wrap:balance;font:500 calc(18px + var(--fd))/1.8 var(--serif);color:var(--text);white-space:pre-wrap}
 .savedQuote,.record{width:100%;text-align:left;justify-content:flex-start;gap:14px;border-bottom:1px solid var(--rule);border-radius:0;padding:18px 0}
 .savedQuote svg,.record svg{margin-left:auto;color:var(--pine)}
 .savedQuote small,.record small{color:var(--pine);white-space:nowrap}
 .savedQuote span{font:calc(17px + var(--fd))/1.7 var(--serif)}
 .record>div{min-width:0}.record h3{margin-top:6px}.record p{white-space:pre-wrap}
 .savedQuote:hover,.record:hover{background:var(--side)}
 .record+.link{margin-top:18px}
 @container book-surface (max-width:940px){
   .spread{display:flex;flex-direction:column;overflow:auto}
   .leaves,.experiment{overflow:visible;flex:none;width:100%}
   .leaves{padding:16px 22px;background:var(--paper);border:0;border-bottom:1px solid var(--rule)}
   .leaves>.where,.leafFoot,.chapterHead,.clause{display:none}
   .leavesText{display:flex;gap:12px;align-items:stretch}
   .leaf{font-size:calc(15px + var(--fd));gap:6px;line-height:1.65;padding:0}
   .leaf svg{display:none}.leaf small{line-height:18px;font-size:11px;flex-basis:18px}
   .focusNote{padding:0;margin:11px 0 0;border:0;display:flex;align-items:baseline;gap:10px}
   .focusNote .where{font-size:12px;flex:none}.focusNote h3,.focusNote svg{display:none}
   .focusNote p{margin:0;font-size:calc(14px + var(--fd));line-height:1.6}
   .lab .bar strong{display:block;font-size:15px}
   .experimentBody{padding:19px 22px}
   .streams{max-width:600px}
 }
 @container (max-width:630px){
   .trade{padding:14px 18px}.controlRow{gap:10px;padding-top:11px}
   .presets button{padding:4px 6px;font-size:11px}
   .controlRow label{font-size:13px}.trade output{font-size:18px}
   .streams{padding:6px 0 10px}.streamsOut svg{width:35%}
   .lead{font-size:calc(14px + var(--fd));margin-bottom:14px}
 }
 @container (max-width:480px){
   .streamsOut svg{display:none}.streamsOut{width:40%}.stall{width:40%}
   .forks{height:104px}.streams b{font-size:22px}.streamsOut span,.stall{font-size:16px}
   .tradeCaption span{font-size:11px}.tradeCaption{letter-spacing:0;gap:5px;font-size:12px}
   .controlRow .presets{flex:1 0 100%;justify-content:center}
   .contrastCases,.comparison{grid-template-columns:1fr}
 }
 @container book-surface (max-width:490px){
   .leavesText{display:block}.leaf+.leaf{margin-top:7px}.focusNote{display:block}
   .lab .bar{display:flex;justify-content:space-between}.lab .bar strong{display:none}
   .legend{flex-wrap:wrap}
 }
 @media(max-height:900px){
   .experimentBody{padding-block:19px 20px}.experiment h1{margin-block:8px 5px}
   .lead{margin-bottom:13px}.streams{max-width:650px;padding-block:6px 9px}
   .trade{padding-block:15px}.forks{max-height:164px}.controlRow{padding-top:13px}
   .footnote{margin-block:10px 14px}.lessonEnd{margin-top:14px}
   .leaves{padding-block:26px}.chapterHead{margin-top:22px}
   .focusNote{margin-top:24px}.challenge h2{margin:6px 0 11px}
 }
 @media(max-height:750px){
   .experimentBody{padding-block:15px 20px}.experiment h1{margin:6px 0}
   .trade{padding-block:14px}.streams{max-width:600px;padding-block:7px}
   .forks{max-height:152px}.streamsOut svg{max-width:92px}.controlRow{padding-top:10px}
   .footnote{margin-block:8px 13px}.chapterHead{margin:14px 0 6px}.leaf{padding-block:8px}
   .focusNote{margin-top:15px}.challenge h2{margin:4px 0 11px}
 }

 @media(max-height:650px){
   @container book-surface (max-width:940px){
     .lab .leaves{padding:11px 20px}
     .lab .leaf{padding:0;min-width:0;align-items:center}
     .lab .leaf>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
     .lab .focusNote{display:none}
     .lab .experimentBody{padding:13px 20px}
     .lab .streams{max-width:490px}
     .lab .forks{height:123px}.lab .stall svg{max-height:99px}
     .lab .streamsOut svg{max-height:60px}.lab .streamsOut>div+div{margin-top:10px}
     .lab .lead{margin-bottom:10px}.lab .footnote{margin-bottom:8px}
   }
 }
 @container (max-width:540px){
    .crossRef{width:18px;height:18px;font-size:11px}
    .streamsOut>div{gap:5px}
 }
 @container (max-width:370px){
    .crossRef{display:none}
 }
 /* R07 · book-only backups */
 .vault{max-width:1010px;width:92%;margin:clamp(20px,5vh,60px) auto;display:grid;grid-template-columns:35% minmax(0,1fr);
   border-radius:20px;border:1px solid var(--rule);box-shadow:0 14px 44px -24px #173f3421;overflow:hidden;background:var(--ground)}
 .vaultHead{background:radial-gradient(ellipse at 30% 88%,#286f60,#154b41 52%,#0a322d);padding:clamp(26px,3.4cqw,46px) 10% 195px;
   color:#fff7e6;position:relative;isolation:isolate;overflow:hidden}
 .vaultHead>svg{position:absolute;width:100%;max-height:215px;left:0;bottom:20px;color:#e4d79e;z-index:-1}
 .vault .where{color:#b9e5d6;letter-spacing:.07em}
 .vault h1{font:600 calc(30px + var(--fd))/1.4 var(--serif);margin:18px 0 9px}
 .vaultHead p{line-height:1.9;color:#dbefe9;margin:0 0 24px}
 .vaultHead .soft{background:#f5f3db;color:#144337;padding:11px 21px}
 .vaultBody{padding:clamp(20px,3.3cqw,42px);min-width:0}
 .vaultBody h2{font:600 calc(21px + var(--fd))/1.5 var(--serif)}
 .vaultBody h3{font-size:16px}
 .vaultBody p{margin:6px 0 14px;font-size:calc(14px + var(--fd));color:var(--shade);line-height:1.75}
 .vaultBody p:last-child{margin-bottom:0}
 .vaultBody .emptyCopies{padding:32px 0;border-block:1px solid var(--rule);margin-top:16px}
 .copyRow,.copyRow>div,.restoreActions,.verified{display:flex;gap:12px;align-items:center}
 .copyRow{justify-content:space-between;flex-wrap:wrap;gap:5px;padding:15px 0;border-bottom:1px solid var(--rule)}
 .copyRow>div>svg{box-sizing:content-box;padding:10px;background:var(--mist);color:var(--pine);border-radius:12px}
 .copyRow b{display:block;font-weight:550;font-variant-numeric:tabular-nums}
 .copyRow small{display:block;font-size:12px;margin-top:3px}
 .vaultBody .verified{color:var(--pine);gap:5px}
 .copyCounts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-radius:12px;background:var(--side);padding:16px 10px;gap:16px 5px;margin:16px 0 24px}
 .copyCounts>div{text-align:center}.copyCounts b{display:block;font:600 23px/1.3 var(--serif);color:var(--pine)}
 .copyCounts small{font-size:12px}
 .restoreActions{flex-wrap:wrap}.vaultInfo,.vaultBody .pages{margin-top:20px}
 .vaultInfo,.vaultBody .vaultInfo p{font-size:calc(12px + var(--fd));color:var(--muted)}
 .vaultInfo b{color:var(--shade)}.vaultInfo details{margin:8px 0}.vaultInfo summary{cursor:pointer}
 .vaultInfo p{user-select:text;-webkit-user-select:text}
 @container book-surface (max-width:760px){
   .vault{grid-template-columns:1fr}.vaultHead{padding:23px 26px}
   .vault h1{margin:8px 0;font-size:24px}.vaultHead p{max-width:70%;font-size:13px;margin-bottom:14px}
   .vaultHead>svg{width:35%;bottom:6px;left:auto;right:-3%}
 }
 @container book-surface (max-width:450px){
   .vaultHead>svg{display:none}.vaultHead p{max-width:none}.vaultBody{padding:18px}
   .copyCounts small{font-size:11px}.copyRow{gap:8px}.copyRow>div>svg{display:none}
 }
 /* R05 · local editions */
 .welcomeActions,.libBar,.libRow,.libTools,.libNotice,.assent,.pickedLine,.libCounts{display:flex;align-items:center;gap:12px}
 .welcomeActions{margin-top:29px;flex-wrap:wrap}
 .welcomeActions ::slotted(button){margin:0!important;background:transparent!important;color:#cbeadd!important}
 .welcomeActions .soft{background:#e3f7eb;color:#134235;padding:13px 22px;font-size:15px}
 .lib{background:var(--light);overflow-wrap:anywhere}
 .libBar,.libRow{justify-content:space-between}
 .libBar{min-height:56px;padding:9px 24px;background:var(--ground);border-bottom:1px solid var(--rule)}
 .libBar strong{font:600 calc(17px + var(--fd)) var(--serif);text-align:center;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .libBar strong:has(+.miniPanel){flex:1}
 .libBar button{white-space:nowrap;flex:none}
 .libBar .soft{padding:6px 12px}
 .miniPanel,.miniToc{display:none}
 :where(.lib) small,.libNotice,.libProgress{font-size:calc(13px + var(--fd));color:var(--muted)}
 .libProgress{padding:5px 24px;background:var(--mist);color:var(--pine)}
 .libBody{flex:1;overflow:auto;overscroll-behavior:contain}
 .stacks,.libSheet,.deleteSheet{width:92%;max-width:1100px;margin:clamp(24px,5vh,58px) auto}
 .seaHero,.libArt,.aiPlate{background:radial-gradient(ellipse at 80% 80%,#217769,#104e45 54%,#092e2b);color:#fffae9;position:relative;overflow:hidden}
 .seaHero{padding:clamp(26px,4cqw,50px);border-radius:19px;margin-bottom:34px}
 .seaHero>div,.aiPlate>*:not(svg){position:relative;z-index:1}
 .seaHero>svg,.libArt>svg,.aiPlate>svg{position:absolute;right:0;bottom:0;width:54%;pointer-events:none}
 .seaHero .where,.libArt .where,.aiPlate .where{color:#b7e6d5;letter-spacing:.11em}
 .seaHero h1,.libArt h1{margin:16px 0 9px;font-size:calc(clamp(25px,3.2cqw,37px) + var(--fd))}
 .seaHero p,.libArt p{color:#d6ebe1;line-height:1.95;font-size:calc(15px + var(--fd))}
 .seaHero .soft{margin:26px 16px 0 0;background:#eff6df;color:#173d33}
 .seaHero .link{color:#e4f6e9}
 .lib .switch button{padding:6px 13px}
 .libItem{padding:20px 0;display:flex;align-items:center;gap:20px;border-bottom:1px solid var(--rule)}
 .libItem .binding{width:70px;flex:none;padding:0}
 .libItem h2{font-size:calc(20px + var(--fd))}
 .libItem p,.deleteSheet p{color:var(--shade);margin:5px 0}
 .libTools{margin-left:auto;justify-content:flex-end;gap:18px;flex:none;flex-wrap:wrap}
 .libTools .link{white-space:nowrap}
 .lib .danger{color:#b3482b}
 :host([data-theme=dark]) .lib .danger{color:#ffb59c}
 .lib .erase{background:#993f2b;color:white}
 .emptyShelf{text-align:center;color:var(--shade);padding:48px 0;border-bottom:1px solid var(--rule)}
 .libNotice{line-height:1.7;margin:16px 0;gap:7px}
 .libSheet,.deleteSheet{max-width:1000px;border-radius:18px;border:1px solid var(--rule);overflow:hidden;
   background:var(--ground);box-shadow:0 15px 40px -30px #1833293b}
 .libSheet{display:grid;grid-template-columns:37% minmax(0,1fr)}
 .libArt{padding:50px 11% 150px;isolation:isolate}
 .libArt>svg{width:112%;z-index:-1}
 .libArt h1{font-size:calc(28px + var(--fd))}
 .libArt:has(.binding){padding-block:40px;display:flex;flex-direction:column;justify-content:center}
 .libArt .binding{padding:0 0 28px}.libArt .binding .cover{width:68%}
  .libArt h2,.libArt .binding~p{text-align:center}
 .libArt h2{font-size:calc(25px + var(--fd));margin:0 0 16px}
 .libForm,.deleteSheet{padding:clamp(22px,3cqw,40px);align-self:center}
 .libForm h1,.deleteSheet h1{margin:10px 0 28px}
 .libTypes,.libFields{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin:16px 0 20px}
 .libTypes:has([data-do=fmt-epub]){grid-template-columns:repeat(6,minmax(0,1fr))}
 .libTypes button{padding:8px 3px;font-size:calc(13px + var(--fd));border:1px solid var(--rule);color:var(--shade)}
 .libTypes button[aria-pressed=true],.libTypes button:hover{border-color:var(--jade);background:var(--mist);color:var(--pine)}
 .libFields{grid-template-columns:1fr 1fr;gap:14px}
 .libForm label,.questions label,.indexPane label{font-size:calc(13px + var(--fd));color:var(--shade);font-weight:600}
 .libFields input,.lib textarea,.lib select{display:block;width:100%;background:var(--light);padding:9px 11px;
   margin-top:5px;color:var(--text);font:400 calc(14px + var(--fd))/1.55 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;
   border:1px solid var(--rule);border-radius:8px;resize:vertical}
 .lib textarea:focus,.lib input:focus,.fileLabel:focus-within{outline:2px solid var(--jade);outline-offset:1px}
 .lib .fileLabel{display:flex;align-items:center;cursor:pointer;position:relative;color:var(--pine)}
 .fileLabel input{width:100%;position:absolute;inset:0;opacity:0;cursor:pointer}
 .libForm .libNotice{margin:9px 0 12px}
 .assent{gap:7px}.assent input{accent-color:var(--pine);width:16px;height:16px;margin:0}
 .libForm .libTools,.deleteSheet .libTools{margin-top:22px}
 .libCounts{margin:10px 0 24px;gap:22px;color:var(--muted)}
 .libCounts b{font:600 calc(24px + var(--fd)) var(--serif);color:var(--pine)}
 .specimen{white-space:pre-wrap;padding:15px 20px;margin:6px 0 22px;border-left:2px solid var(--goldline);background:var(--paper);
   font:calc(17px + var(--fd))/1.9 var(--serif);max-height:320px;overflow:auto}
 .deleteSheet{max-width:630px}.deleteSheet p{margin:12px 0;line-height:1.9}
 .localSpread{min-height:0;flex:1;display:flex;position:relative;background:var(--paper)}
 .localSpread main{background:var(--paper);scrollbar-gutter:stable}
 .localSpread .left{width:clamp(215px,19.5%,265px)}
 .indexPane>*{flex:none}
 .indexPane .binding{padding:32px 0 22px}
 .bound{background:repeating-linear-gradient(88deg,#fffded0a 0px,transparent 1px,transparent 3px),
   repeating-linear-gradient(8deg,#d9e1c80a 0px,transparent 1px,transparent 2px),linear-gradient(155deg,#0a3634,#176354 63%,#092e2b);
   color:#f7d697;overflow:hidden;max-width:100%;width:clamp(110px,18vh,180px)}
 .bound:after{border-color:#f7d6978f}
 .bound .coverArt{bottom:0;width:148%;left:-36%}
 .bound strong{font:600 13cqw/1.4 var(--serif);color:#fff3cc;margin:10% 12% 0 16%;display:-webkit-box;
   -webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
 .indexPane h2{font-size:calc(19px + var(--fd))}
 .indexPane p{color:var(--muted);font-size:calc(13px + var(--fd));margin:5px 0 20px}
 .indexPane label{margin-bottom:14px}
 .indexPane .libRow{margin:4px 0 10px}
 .indexPane .chapter{text-align:left;margin:3px 0}
 .folio{max-width:815px;margin:0 auto;padding:clamp(23px,5cqw,52px) clamp(20px,6cqw,55px)}
 .folio h1{margin:clamp(26px,5vh,54px) 0 18px;font-size:calc(clamp(25px,5cqw,36px) + var(--fd));text-align:center}
 .folioTitle{display:flex;align-items:center;position:relative;border-radius:10px;padding:5px 46px;justify-content:center}
 .folioTitle .markPara{position:absolute;left:6px;top:50%;transform:translateY(-50%);margin:0}
 .bookRule{display:flex;align-items:center;gap:8px;max-width:98px;margin:0 auto 28px}
 .bookRule:before,.bookRule:after{content:"";height:1px;flex:1;background:var(--goldline)}
 .bookRule i{width:6px;height:6px;background:var(--goldline);transform:rotate(45deg)}
 .textLine{display:flex;align-items:baseline;gap:13px;border-radius:10px;padding:11px 15px 11px 9px;margin:6px -4px;border:1px solid transparent}
 .textLine:focus-within,.textLine:hover{border-color:var(--rule)}
 .textLine p{font:calc(clamp(17px,3.1cqw,21px) + var(--fd))/1.96 var(--serif);letter-spacing:.045em;white-space:pre-wrap}
 .headingLine p{font:calc(13px + var(--fd))/1.6 -apple-system,sans-serif;color:var(--muted)}
 .markPara{width:28px;height:28px;font-size:12px;color:var(--muted);border:1px solid var(--rule);border-radius:50%;flex:none;align-self:flex-start;margin-top:4px}
 .chosen,.textLine:focus-within{background:var(--bloom)}
 .chosen .markPara,.markPara:hover{background:var(--pine);border-color:var(--pine);color:var(--ground)}
 .located mark{background:var(--warm);color:inherit;border-bottom:1px solid var(--goldline)}
 .endPage{margin:30px 0 10px;padding-top:20px;border-top:1px solid var(--rule)}
 .localSpread .right{width:clamp(310px,28%,390px);background:var(--ground)}
 .inkPanel{padding:20px}
 .aiPlate{border-radius:14px;padding:22px 18px 70px}
 .aiPlate h2{margin:10px 0 5px;color:#fff8e1;font-size:calc(24px + var(--fd))}
 .aiPlate p{font-size:calc(13px + var(--fd));color:#cde6da}
 .aiPlate>svg{width:72%;bottom:-9%}
 .questions{padding:22px 2px}
 .questions label,.questions b{font-size:calc(15px + var(--fd));color:var(--text)}
 .questions textarea{margin:10px 0 6px;line-height:1.75;min-height:72px}
 .questions .selectedLines{margin:20px 0 10px;padding-top:21px;border-top:1px solid var(--rule)}
 .pickedLine{margin:8px 0;background:var(--side);padding:4px 2px 4px 11px;border-radius:8px;gap:3px}
 .peek{flex:1;justify-content:flex-start;min-width:0;text-align:left;gap:10px}
 .peek small{flex:none;white-space:nowrap;font:600 13px var(--serif);color:var(--jade)}
 .peek span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .questions .go{width:100%;padding:12px;margin-top:12px}
 .questions .go+.libNotice{justify-content:center;margin:10px auto 0}
 .questions .found{margin-right:10px;max-width:100%;overflow-wrap:anywhere}
 .lib .review .meta{overflow-wrap:anywhere}
 .lib .live [data-do=explain]{display:none}
 .lib .review .proofRow p,.lib .proof p{white-space:pre-wrap}
 @container book-surface (max-width:1070px){
   .miniToc{display:inline-flex}
   .localSpread .left{display:none}
   .localSpread.tocOpen .left{display:flex;width:100%}
   .localSpread.tocOpen .readingColumn,.localSpread.tocOpen .right{display:none}
   .tocOpen .binding{display:none}.tocOpen .indexPane{padding:22px}
   .seaHero>svg{width:46%}
 }
 @container book-surface (max-width:850px){
   .miniPanel,.lib .live [data-do=explain]{display:inline-flex}
   .localSpread .right{display:none}
   .localSpread.panelOpen .right{display:flex;width:100%}
   .localSpread.panelOpen .readingColumn{display:none}
   .libBar{padding:8px 14px;gap:8px}
   .seaHero>svg{opacity:.42}
   .libItem{gap:14px;flex-wrap:wrap}
   .libSheet{grid-template-columns:1fr}
   .libArt,.libArt:has(.binding){padding:21px 25px}
   .libArt .binding,.libArt>svg{display:none}
   .libArt .binding~p{text-align:left}
   .libArt h1,.libArt h2{margin:5px 0;text-align:left;font-size:23px}
   .libArt p{font-size:14px}
   .inkPanel{display:grid;grid-template-columns:38% 1fr;gap:22px}
   .aiPlate>svg{bottom:0;width:120%}
   .questions{min-width:0;padding:6px 0}
   .questions .selectedLines{margin:10px 0;padding-top:12px}
   .lib .bar strong{display:block}
 }
 @container book-surface (max-width:550px){
   .libBar strong{display:none}
   .lib .switch button{padding:5px 8px}
   .libItem .libTools{gap:14px}
   .libFields,.libTypes{grid-template-columns:1fr 1fr}
   .inkPanel{display:block}
   .aiPlate{padding:15px 17px;margin-bottom:16px}
   .aiPlate>svg{width:45%;opacity:.32}
   .aiPlate h2{margin:4px 0}
   .libArt:not(:has(.binding)) p{display:none}
   .libBar{padding-inline:8px}
   .libBar .pane{padding-inline:3px}
   .seaHero .link{display:block;margin-top:13px}
   .textLine{gap:10px;padding-inline:4px}
 }


 /* R06 · marginalia */
 .textLine{position:relative}
 [data-prose]{min-width:0;user-select:text;-webkit-user-select:text}
 [data-prose]::selection{background:#a7ddc299}
 .markPara,.pencil,.folioTitle{user-select:none;-webkit-user-select:none}
 .pencil{opacity:0;position:absolute;right:-13px;top:20px;width:26px;height:26px;background:var(--ground);color:var(--pine);border:1px solid var(--rule)}
 .textLine:hover .pencil,.pencil:focus-visible{opacity:1}
 .amber{--tint:#e4ac38;--wash:#efc76342}
 .jade{--tint:#239b7d;--wash:#58c5a441}
 .rose{--tint:#cc6d66;--wash:#e99b9038}
 .stroke{background:linear-gradient(transparent 19%,var(--wash) 19%);border-bottom:2px solid var(--tint);
    border-radius:2px;cursor:pointer;padding:2px 0;box-decoration-break:clone;-webkit-box-decoration-break:clone}
 .stroke.inUse{background:var(--wash,#55c99b38);border-color:var(--tint,var(--pine))}
 .penTools{position:absolute;display:flex;align-items:center;padding:5px;z-index:4;color:#fffcef;background:#123f37;
   border:1px solid #598074;border-radius:13px;box-shadow:0 6px 22px #10251f34;gap:1px;max-width:calc(100% - 18px)}
 .penTools[hidden]{display:none}
 .penTools button{white-space:nowrap;padding:7px 10px;font-size:13px}
 .penTools button:hover{background:#ffffff26}
 .penTools .lit{background:#e0f1d6;color:#114438;font-weight:600}
 .penTools .lit:hover{background:#f0f9e8}
 .markCount[aria-pressed=true]{background:var(--mist);color:var(--pine)}
 .marginal,.marginList{background:linear-gradient(var(--bloom),var(--ground) 48%);min-height:100%;padding:24px}
 .marginal .brand{font-size:calc(22px + var(--fd))}
 .marginal .brand svg{width:38px}
 .swatchQuote{margin:23px 0 15px;padding:15px 16px 10px;border-radius:3px 14px 14px 3px;
    background:linear-gradient(115deg,color-mix(in srgb,var(--wash) 48%,var(--paper)),var(--paper));border:1px solid var(--rule);border-left:3px solid var(--tint)}
 .swatchQuote p,.keptThought{white-space:pre-wrap;max-height:26vh;overflow:auto;line-height:1.9}
 .swatchQuote p{font:600 calc(19px + var(--fd))/1.76 var(--serif);margin:12px 0 13px}
 .swatchQuote .libRow{gap:5px;flex-wrap:wrap}
 .swatchQuote small{font-size:12px}
 .swatches{display:flex;gap:7px}
 .swatches button{width:17px;height:17px;border-radius:50%;background:var(--tint);color:white}
 .swatches button[aria-pressed=false] svg{visibility:hidden}
 .swatches button[aria-pressed=true]{outline:1px solid var(--tint);outline-offset:2px}
 .thoughtEdit .libRow{margin:8px 0}.thoughtEdit .soft{padding:6px 10px}
 .keptThought{font-size:calc(14px + var(--fd));color:var(--shade);padding:6px 0}
 .lensBox{border-top:1px solid var(--rule);padding:20px 0;margin-top:20px}
 .lensBox>b{display:flex;gap:8px;align-items:center;color:var(--pine);font-size:calc(16px + var(--fd))}
 .lenses{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0}
 .lenses button{border:1px solid var(--rule);background:var(--paper);color:var(--shade);font-size:calc(13px + var(--fd));padding:6px 9px}
 .lenses button:hover,.lenses button[aria-pressed=true]{background:var(--mist);color:var(--pine);border-color:var(--jade)}
 .lensBox textarea,.thoughtEdit textarea{line-height:1.8;padding:12px;min-height:86px}
 .lensBox>.go,.lensBox>.link{margin-top:12px;width:100%}
 .lensBox .libNotice{font-size:12px;justify-content:center}
 .savedInk{width:100%;background:var(--paper);border:1px solid var(--rule);border-left:3px solid var(--tint);
   display:block;text-align:left;padding:14px 15px;margin-bottom:10px}
 .savedInk:hover{background:var(--side)}
 .keptMap,.mapHistory .libRow b{color:var(--pine);font-weight:600}
 .mapHistory{margin:18px 0 22px;text-align:left}
 .keptRow{display:grid;grid-template-columns:1fr auto;align-items:center;gap:6px}
 .keptRow .savedInk{min-width:0;overflow-wrap:anywhere}
 .keptRow .savedInk em{font-size:12px;line-height:1.6;color:var(--pine)}
 .mapHistory small,.forget{font-size:12px;color:var(--muted)}
 .removeRecord{grid-column:1/-1;color:var(--ocher);font-size:13px}
 .removeRecord button{margin-left:6px}
 .savedInk span,.savedInk em{margin-top:7px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;white-space:pre-wrap}
 .savedInk span{font:600 calc(16px + var(--fd))/1.7 var(--serif)}
 .savedInk em{font-style:normal;color:var(--muted)}
 @container book-surface (max-width:850px){
   .inkPanel.marginal,.inkPanel.marginList{display:block}
   .marginal .swatchQuote{margin-top:10px}
   .markCount span{display:none}
 }
 @container book-surface (max-width:480px){
   .penTools button{padding:6px 5px}
 }


 .inkPanel.bookFinder{display:block;width:100%;max-width:660px;margin:0 auto;padding:23px clamp(17px,1.65cqw,26px) 38px}
 .bookFinder>.libRow h2{font-size:calc(23px + var(--fd));letter-spacing:.08em}
 .bookFinder .libRow{gap:5px;flex-wrap:wrap}
 .bookFinder .lookup,.findNames input{border:1px solid var(--rule);border-radius:11px;background:var(--paper)}
 .bookFinder .lookup{display:flex;gap:8px;margin:17px 0 10px;padding:4px 4px 4px 13px;align-items:center}
 .bookFinder .lookup:focus-within,.findNames input:focus{border-color:var(--jade);box-shadow:0 0 0 3px var(--mist)}
 .bookFinder input:focus{outline:none}
 .bookFinder input{min-width:0;font:inherit;color:var(--text);outline:none}
 .bookFinder .lookup input{border:0;background:none;flex:1;padding:6px 0}
 .bookFinder .lookup .go{padding:9px 12px;border-radius:8px}
 .findModes button{flex:1;padding:6px;font-size:calc(13px + var(--fd))}
 .findNames{margin:12px 0}
 .findNames input{width:100%;padding:9px 10px;margin-bottom:6px}
 .findNames small,.findHint,.idxBody small,.bookFinder .idxHead,.findScope small{font-size:calc(12px + var(--fd));line-height:1.7}
 .findHint{color:var(--muted);margin-bottom:8px}
 .findHint .link{font-size:inherit}
 .findScope,.bookFinder .idxHead{display:flex;align-items:center;gap:6px 9px;flex-wrap:wrap}
 .findScope{margin:14px 0 10px;justify-content:space-between}
 .findScope button{font-size:calc(13px + var(--fd));color:var(--shade);padding:5px 8px;border:1px solid var(--rule)}
 .findScope button[aria-pressed=true]{color:var(--pine);background:var(--mist);border-color:var(--jade)}
 .bookFinder .idxHead{width:100%;justify-content:flex-start;color:var(--shade);padding:7px 0}
 .idxHead span{margin-left:auto;font-variant-numeric:tabular-nums;color:var(--pine)}
 .findIndex{border-block:1px solid var(--rule)}
 .idxBody{display:grid;gap:9px;padding:8px 0 14px}
 .idxBody progress{width:100%;height:5px;accent-color:var(--pine)}
 .idxBody p{color:var(--ocher)}
 .findIntro{max-width:225px;margin:clamp(25px,6vh,80px) auto;text-align:center;color:var(--muted)}
 .findIntro svg{color:var(--goldline)}
 .findIntro p{font:600 calc(18px + var(--fd))/1.6 var(--serif);margin:9px 0 6px;color:var(--shade)}
 .findIntro small{line-height:1.9}
 .findCount{display:flex;justify-content:space-between;color:var(--pine);margin:19px 0 0;font-weight:600}
 .findCount span{color:var(--muted);font-size:13px;font-weight:400;font-variant-numeric:tabular-nums}
 .findSpread{margin:9px 0 4px;padding:10px 12px 4px;background:var(--light);border:1px solid var(--rule);border-radius:10px}
 .findSpread small,.findSpread select{font-size:calc(12px + var(--fd));font-variant-numeric:tabular-nums}
 .findSpread select{color:var(--pine);background:var(--ground);max-width:70%;padding:4px;border-radius:6px}
 .findSpread .pane:disabled{opacity:.35;cursor:default}
 .findBars{display:flex;gap:2px;margin:7px 0 3px;border-bottom:1px solid var(--rule)}
 .findBars button{flex:1;height:28px;align-items:end;min-width:0;border-radius:3px 3px 0 0}
 .findBars i{width:100%;border-radius:3px 3px 0 0;background:var(--jade);opacity:.42}
 .findBars button:disabled{cursor:default}
 .findBars button:disabled i{background:var(--muted)}
 .findBars [aria-pressed=true] i,.findBars button:enabled:hover i{opacity:1}
 .findBars button:enabled:hover{background:var(--mist)}
 .foundPassage{padding:18px 0;border-bottom:1px solid var(--rule)}
 .readHit{display:block;text-align:left;width:100%}
 .readHit small{display:flex;align-items:baseline;gap:8px;font-size:calc(12px + var(--fd));color:var(--muted)}
 .readHit small b{color:var(--pine);font-weight:550;flex:none;border-right:1px solid var(--rule);padding-right:8px}
 .readHit small svg{margin-left:auto;align-self:center}
 .readHit:hover small,.idxHead:hover,.findScope button:hover{color:var(--pine)}
 .readHit span{display:block;color:var(--text);font:calc(17px + var(--fd))/1.8 var(--serif);margin:8px 0 12px;white-space:pre-wrap}
 .readHit mark{background:var(--warm);color:var(--ocher);border-bottom:1px solid var(--goldline)}
 .foundPassage .link,.bookFinder .soft{font-size:calc(13px + var(--fd));padding:6px 2px}
 .bookFinder .soft{padding:6px 10px}
 @container book-surface (max-width:850px){
   .inkPanel.bookFinder{padding:20px clamp(16px,5cqw,38px) 36px}
   .bookFinder .findModes button{padding:8px}
   .bookFinder .foundPassage{padding:20px 0}
 }

 .readingColumn{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0}
 .readingColumn main{min-height:0}
 .localSpread.focused aside{display:none}
 .localSpread.focused.tocOpen .left{display:flex}
 .localSpread.focused.panelOpen .right{display:flex}
 .pageTools,.resumeStrip,.lineButtons{display:flex;align-items:center;gap:5px}
 .pageTools{flex:none}
 .pageTools .pane{font-size:14px}
 .pageTools .pane[aria-pressed=true]{background:var(--mist);color:var(--pine)}
 .libBar strong{flex:1}
 .typePanel{position:absolute;top:52px;right:16px;background:var(--ground);border:1px solid var(--rule);border-radius:14px;
   padding:14px 20px 20px;z-index:5;width:min(325px,94%);box-shadow:0 10px 35px #0f30252e}
 .typePanel .libRow+.libRow{margin-top:12px}
 .typePanel .link{margin-left:auto}
 .typePanel .switch b{padding:0 10px}
 .folio{max-width:var(--measure)}
 .textLine:not(.headingLine) p{font-size:calc(var(--fSize) + var(--fd));line-height:var(--fLine)}
 .face1 .textLine p{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif}
 .face2 .textLine p{font-family:"Kaiti SC","STKaiti",KaiTi,var(--serif)}
 .lineButtons{position:absolute;flex-direction:column;right:-15px;top:10px;gap:0}
 .lineButtons .pencil,.ribbon{position:static;padding:4px;border:0;background:transparent;color:var(--muted)}
 .lineButtons .ribbon{opacity:0}
 .ribbon:hover,.pencil:hover{background:var(--mist);color:var(--pine)}
 .ribbon[aria-pressed=true],.textLine:hover .ribbon,.ribbon:focus-visible{opacity:1}
 .ribbon[aria-pressed=true]{color:var(--ocher)}
 .resumeStrip{gap:16px;padding:8px 5%;min-height:37px;border-top:1px solid var(--rule);background:var(--paper);
   color:var(--muted);font-size:calc(12px + var(--fd))}
 .resumeStrip>div{height:3px;background:var(--rule);border-radius:2px;flex:1}
 .resumeStrip i{height:100%;background:var(--jade);border-radius:2px;display:block}
 @container book-surface (max-width:850px){
   .pageTools span{display:none}
   .pageTools,.libBar{gap:3px}
   .libBar button{padding-inline:6px}
   .lineButtons{right:-11px}
 }
 @container book-surface (max-width:470px){
   .libBar{flex-wrap:wrap;justify-content:flex-start;padding:5px 7px}
   .libBar .pane{font-size:13px}
   .lineButtons{right:-14px}
 }


 /* Library editions */
 .refine,.refine label,.editionTrack{display:flex;align-items:center}
 .refine{gap:12px;flex-wrap:wrap;margin:18px 0}
 .refine label{gap:7px;border-radius:10px;flex:1;min-width:185px;padding:8px 13px;color:var(--muted);border:1px solid var(--rule);background:var(--ground)}
 .refine input{flex:1;background:transparent;min-width:0;font:inherit;color:var(--text);border:0}
 .refine input:focus{outline:none}.refine label:focus-within{outline:2px solid var(--pine)}
 .refine select{width:auto;margin:0;padding:8px;background:var(--ground)}
 .refine .switch button{padding:8px}
 .libItem .itemText{min-width:0}
 .openCover{display:block;flex-shrink:0}
 /* R09 · continuous pages, page thumbnails and document coordinates */
 .seaHero .link+.link{margin-left:12px}
 .bound.grove{background:linear-gradient(125deg,#214d48,#092f35 85%);color:#ffedc2}
 .left.pdfIndex{padding:20px 0 0;overflow:hidden}
 .pdfIndex>.where,.pdfIndex>h2,.pdfIndex>label{margin:0 20px 10px}
 .pdfIndex>.where{color:var(--pine);letter-spacing:.07em}
 .pdfIndex>h2{overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
 .pdfIndex .pdfRail{flex:1;min-height:0;overflow:auto;padding:6px 14px 24px;overscroll-behavior:contain}
 .miniSheet{width:100%;display:flex;align-items:center;text-align:left;justify-content:flex-start;gap:16px;
    margin:0 auto 11px;padding:11px 13px;border:1px solid transparent;border-radius:12px;color:var(--shade)}
 .miniSheet img{width:47%;max-width:96px;aspect-ratio:auto;border-radius:2px;box-shadow:0 2px 7px #142b291d,0 0 0 1px #284c4417}
 .miniSheet strong,.miniSheet small,.miniSheet em{display:block;white-space:nowrap}
 .miniSheet strong{font:600 15px var(--serif)}
 .miniSheet small,.miniSheet em{margin-top:6px;font-size:12px;color:var(--muted)}
 .miniSheet em{font-style:normal;color:var(--pine)}
 .miniSheet:hover{background:var(--mist)}
 .miniSheet[aria-pressed=true]{color:var(--pine);background:var(--ground);border-color:var(--jade);box-shadow:0 3px 8px #193a3212}
 .pdfBar,.pdfBar>div,.pdfCaption,.pdfCaption>div{display:flex;align-items:center;gap:8px}
 .pdfBar,.pdfCaption{justify-content:space-between;user-select:none;-webkit-user-select:none}
 .pdfBar{flex:none;padding:8px 15px;font-size:13px;background:var(--ground);border-bottom:1px solid var(--rule)}
 .pdfBar>div{gap:3px;color:var(--shade);font-variant-numeric:tabular-nums}
 .pdfBar button{min-width:29px;min-height:27px;padding:4px 8px;font-weight:500}
 .pdfBar button:hover,.pdfBar [aria-pressed=true]{color:var(--pine);background:var(--mist)}
 .pdfBar>div:nth-child(2) button:first-child,.pdfBar>div:nth-child(2) button:last-child{font:16px/1 sans-serif}
 .pdfBar>div:last-child{padding:2px;border-radius:9px;background:var(--light)}
 .pdfBar>div:last-child [aria-pressed=true]{background:var(--ground);box-shadow:0 1px 4px #233a3325}
 .readingColumn main.pdfMain{overflow:auto;background:color-mix(in srgb,var(--paper),var(--shade) 9%);overflow-anchor:none}
 .pdfStack{width:var(--zoom);max-width:1720px;margin:0 auto;padding:0 4% 34px}
 .pdfLeaf{margin:0 auto 9px}
 .pdfCaption{font-size:12px;color:var(--shade);min-height:39px;font-variant-numeric:tabular-nums}
 .pdfCaption .link{padding:3px 5px;font-size:12px;color:var(--pine)}
 .pdfCaption .link[aria-pressed=true]{background:var(--mist)}
 .pdfFace,.pdfText{position:relative;background:#fff;box-shadow:0 1px 2px #22362318,0 6px 18px #2236231a;border-radius:2px}
 .pdfFace{width:100%;cursor:text;overflow:hidden;user-select:none;-webkit-user-select:none}
 .pdfFace img{width:100%;height:100%;position:absolute;inset:0;pointer-events:none}
 .pdfBounds{display:flex;gap:7px;margin:10px 0 14px}
 .pdfBounds label{flex:1;min-width:0;font-size:12px;color:var(--shade)}
 .pdfBounds select{display:block;width:100%;min-width:0;margin-top:4px;text-overflow:ellipsis;font-size:13px}
 .pdfInk{position:absolute;display:block;mix-blend-mode:multiply;pointer-events:none;border-radius:2px}
 .pdfInk[data-pdf-ink]{background:var(--wash);border-bottom:2px solid var(--tint);pointer-events:auto;cursor:pointer}
 .pdfInk.chosenPdf{background:#26ac892e}
 .pdfInk.inUse{background:#1a9e9042;outline:1px solid #178e7755}
 .pdfInk.foundPdf{background:#ffcf4380;outline:1px solid #c4882e;box-shadow:0 0 7px #e8a83955}
 .pageLoad{position:absolute;inset:0;place-items:center;background:#fffdf1c9;backdrop-filter:blur(2px);font-size:14px;color:#3a5349}
 .pageLoad:not([hidden]){display:grid}
 .pdfText{padding:25px 7%;background:var(--paper)}
 .pdfText p{font:calc(18px + var(--fd))/2 var(--serif);margin-top:16px;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text}
 .pdfWarn{padding:10px 0;color:var(--shade);font-size:13px}
 .pagePrint{width:100%;height:61px;object-fit:contain;filter:drop-shadow(0 2px 3px #17281f38)}
 .pdfMain .ribbon{display:inline-flex;align-items:center}
 .pdfMain .ribbon[aria-pressed=true]{color:var(--ocher)}
 .swatchQuote p,.proofRow p{white-space:pre-wrap}
 @container book-surface (max-width:620px){
   .pdfBar{padding:6px 4px;gap:3px;font-size:12px;flex-wrap:wrap}
   .pdfBar button{padding:4px;min-width:24px}
   .pdfCaption,.pdfCaption>div{gap:3px;flex-wrap:wrap}
   .pdfStack{padding-inline:2%}
   .seaHero .link+.link{margin-left:0}
 }
 /* R08 · chapter trail and evidence navigation */
 .epubDesk{width:100%;min-width:0;padding:18px}
 .atlasBanner{border-radius:15px;color:#fff7dc;position:relative;overflow:hidden;padding:20px 20px 71px;
     background:radial-gradient(ellipse at right bottom,#326f62 0%,transparent 70%),linear-gradient(139deg,#0b3736,#165345)}
 .atlasBanner .where{color:#b1deca;letter-spacing:.12em}
 .atlasBanner h2{font-size:calc(24px + var(--fd));margin:7px 0 3px;letter-spacing:.045em}
 .atlasBanner p{color:#cce6d7;font-size:13px}
 .atlasBanner>svg{position:absolute;left:0;bottom:-6px;width:100%;height:80px}
 .epubDesk .questions{padding:20px 0}
 .epubDesk .libRow{gap:6px;flex-wrap:wrap}
 .epubDesk .libRow .link{font-size:13px}
 .epubDesk textarea{margin:7px 0 10px;min-height:68px}
 .angles{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
 .angles button{color:var(--shade);font-size:calc(12px + var(--fd));border:1px solid var(--rule);padding:6px 0}
 .angles button:hover,.angles button[aria-pressed=true]{color:var(--pine);border-color:var(--jade);background:var(--mist)}
 .epubDesk .selectedLines{margin:16px 0 10px;padding-top:17px}
 .clueBox{padding:14px 14px 12px;border-radius:12px;background:var(--light);border:1px solid var(--rule)}
 .clueBox p{color:var(--shade);font-size:calc(14px + var(--fd));line-height:1.8;margin-bottom:14px}
 .clueBox .soft{width:100%;padding:10px 4px}
 .clueBox small,.epubDesk .questions>small{display:block;margin-top:10px;text-align:center;font-size:12px}
 .epubDesk .libNotice{font-size:12px;line-height:1.7;justify-content:center}
 .chapterTrail{position:relative}
 .chapterTrail>div{display:flex;align-items:flex-start;gap:5px}
 .chapterTrail>div:not(:last-child):before{content:"";position:absolute;left:11px;height:calc(100% - 62px);border-left:1px dashed var(--goldline);top:10px}
 .chapterTrail .passage{display:block;text-align:left;flex:1;min-width:0;padding:0 0 11px;position:relative}
 .passage small,.chapterRibbon button{display:flex;align-items:center;gap:7px;line-height:1.5}
 .passage small{color:var(--pine);font-weight:550;overflow-wrap:anywhere}
 .passage small b,.chapterRibbon b{display:grid;place-items:center;flex:none;width:24px;height:24px;font:600 12px var(--serif);
   border-radius:50%;background:var(--mist);color:var(--pine)}
 .passage span{margin:4px 0 0 31px;font:calc(14px + var(--fd))/1.65 var(--serif);color:var(--shade);
   display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
 .passage:hover span,.refCard:hover span{color:var(--pine);text-decoration:underline}
 .chapterTrail .pane{padding:5px;color:var(--muted)}
 .indexPane .chapter svg{color:var(--ocher)}
 .previewChapter{border-left:2px solid var(--goldline);padding:4px 14px;margin-top:14px;font-size:14px;color:var(--shade)}
 .chapterRibbon{display:flex;align-items:center;justify-content:center;gap:6px;margin:16px 0 3px;flex-wrap:wrap}
 .chapterRibbon button{font-size:12px;color:var(--shade);padding:4px 9px 4px 4px;border:1px solid var(--rule);border-radius:30px;background:var(--ground)}
 .chapterRibbon button[aria-pressed=true],.chapterRibbon button:hover{border-color:var(--jade);background:var(--mist);color:var(--pine)}
 .chapterRibbon button[aria-pressed=true] b{background:var(--pine);color:var(--paper)}
 .chapterRibbon span{max-width:11em;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
 .across .constellation{gap:40px}
 .across .intro h1{font-size:calc(clamp(21px,2.3cqw,28px) + var(--fd))}
 .across .intro{padding-top:13px}
 .refCard{display:block;width:100%;text-align:left;margin-top:10px;padding:11px 15px;border:1px solid var(--rule);background:var(--light);border-radius:10px}
 .refCard small{display:flex;color:var(--pine);justify-content:space-between}
 .refCard span{display:block;margin-top:4px;font:calc(16px + var(--fd))/1.6 var(--serif)}
 @container book-surface (max-width:850px){
   .epubDesk{display:block;max-width:650px;margin:0 auto}
   .atlasBanner{padding:13px 16px 17px}
   .atlasBanner>svg{width:43%;right:0;left:auto;opacity:.75}
 }
 @container book-surface (max-width:520px){
   .atlasBanner>svg{width:30%;opacity:.3}
   .chapterRibbon span{max-width:6em}.chapterRibbon button{gap:3px}
 }
 /* R08 · reflowable illustrated pages */
 .epubInput{background:var(--bloom);padding:20px;border:1px dashed var(--jade);border-radius:12px;text-align:center}
 .lib .epubInput label{justify-content:center;gap:9px;padding:6px;font-size:16px}
 .epubInput p,.contentsPreview small{color:var(--muted);font-size:13px;overflow-wrap:anywhere}
 .contentsPreview{padding:13px 18px;margin-bottom:22px;color:var(--shade);background:var(--light);border-radius:12px;line-height:2}
 .contentsPreview b{color:var(--pine);font-size:13px}
 .contentsPreview small{margin-right:12px}
 .libItem .bound.coast,.indexPane .bound.coast{background:linear-gradient(139deg,#1b554d,#113e3b 52%,#142f3a)}
 .epubSheet{padding:25px clamp(20px,4cqw,50px) 54px}
 .epubSheet .where{font-size:12px;letter-spacing:.12em}
 .epubSheet .where i{width:5px;height:5px;background:var(--ocher);transform:rotate(45deg)}
 .epubNumber{color:var(--ocher);letter-spacing:.3em;font-size:12px;text-align:center;margin:22px 0 6px}
 .epubSheet h1{margin:0 0 10px;letter-spacing:.09em;font-size:calc(clamp(25px,3cqw,36px) + var(--fd))}
 .epubSheet .bookRule{margin-bottom:23px}
 .epubFigure{margin:19px 0 4px;line-height:0}
 .openPlate{display:flex;width:100%;position:relative;cursor:zoom-in}
 .openPlate img,.plateViewer img{display:block;max-width:100%;width:auto;height:auto;max-height:60vh;object-fit:contain;border-radius:5px}
 .openPlate span{display:flex;gap:5px;align-items:center;position:absolute;bottom:10px;right:10px;opacity:0;
   font-size:12px;background:#0f3539cb;color:white;padding:8px 10px;border-radius:8px}
 .openPlate:hover span,.openPlate:focus-visible span{opacity:1}
 .plateViewer{width:fit-content;max-width:96vw;background:var(--ground);border:0;border-radius:15px;padding:12px;cursor:zoom-out}
 .plateViewer::backdrop{background:#071c1bc9;backdrop-filter:blur(10px)}
 .plateViewer img{max-height:82vh}
 .plateViewer button{position:absolute;right:23px;top:23px;padding:8px 12px}
 .epubSheet .textLine{padding-block:7px;gap:11px}
 .epubSheet .textLine p{flex:1;text-align:justify;overflow-wrap:anywhere}
 .epubSheet .epubCaption{margin:0 0 21px;padding-block:5px}
 .epubSheet .epubCaption p{font:calc(13px + var(--fd))/1.65 var(--serif);letter-spacing:.12em;color:var(--muted);text-align:center;padding-right:28px}
 .epubSheet .epubHeading p{font-size:calc(var(--fSize) + 4px);font-weight:650}
 .epubSheet .epubItem p:before{content:'•　';color:var(--ocher)}
 .epubSheet .epubQuote p,.epubSheet .epubAside p{border-left:2px solid var(--goldline);color:var(--pine);padding:9px 17px;background:var(--light)}
 .epubNote{margin:0 18px 10px 40px;line-height:1.9;font-size:calc(14px + var(--fd));color:var(--shade)}
 .epubNote summary{color:var(--ocher);font-size:13px;cursor:pointer;width:fit-content}
 .epubNote[open] summary span{display:none}
 .epubNote div{padding:12px 17px;margin-top:6px;border-radius:8px;background:var(--warm)}
 @container book-surface (max-width:550px){
   .libTypes:has([data-do=fmt-epub]){grid-template-columns:repeat(3,minmax(0,1fr))}
   .epubSheet{padding-inline:16px 24px}.epubSheet .textLine{gap:7px}
   .epubSheet .epubCaption p{padding:0}.epubSheet h1{padding-inline:33px}
 }
 .coast strong{text-wrap:balance;font-size:11cqw}
 .chapterPrint{width:100%;aspect-ratio:1;object-fit:cover;border-radius:50%;border:2px solid var(--paper);box-shadow:0 0 0 1px var(--goldline)}
 .across .point{min-height:78px;padding:10px 15px;gap:13px}
 .across .engraving{max-width:54px}
 .across .cardBody strong{font-size:calc(17px + var(--fd))}
 @media(max-height:820px){
   .epubSheet{padding-top:13px}
   .epubSheet h1{margin:4px auto 12px;font-size:calc(26px + var(--fd))}
   .epubNumber,.epubSheet .bookRule{display:none}
   .epubFigure{margin-top:10px}
   .epubSheet .epubCaption{margin-bottom:3px}
   .epubSheet .textLine{padding-block:4px}
   .epubDesk{padding:13px 16px}
   .atlasBanner{padding:13px 16px 16px}
   .atlasBanner h2{margin:4px 0 0;font-size:calc(21px + var(--fd))}
   .atlasBanner p{display:none}
   .atlasBanner>svg{width:42%;right:-8px;left:auto;top:6px}
   .epubDesk .questions{padding-top:12px}
   .epubDesk .selectedLines{padding-top:12px;margin-top:13px}
   .epubDesk .questions textarea{margin-top:5px;min-height:60px;padding-block:6px}
   .clueBox{padding:10px 12px}.clueBox p{margin-bottom:9px}
   .across.live{padding-top:13px}.across .intro{padding-top:6px}
   .across .intro h1{font-size:calc(22px + var(--fd))}
   .across .intro>div{margin-top:6px}.across .chapterRibbon{margin-top:10px}
   .across .constellation{margin:4px -10px;padding-block:10px;gap:35px}
   .across .point{min-height:70px;padding:7px 13px}
 }
 .libItem .bound.dusk,.indexPane .bound.dusk{background:linear-gradient(155deg,#2d3440,#526876 68%,#263949)}
 .libItem .bound.clay,.indexPane .bound.clay{background:linear-gradient(155deg,#592e2a,#9f5944 68%,#542f2a)}
 .libItem .bound.indigo,.indexPane .bound.indigo{background:linear-gradient(155deg,#302942,#595071 68%,#342f46)}
 .editionTrack{font-size:12px;color:var(--muted);gap:10px;margin-top:10px}
 .editionTrack i{flex:1;height:3px;background:var(--rule);border-radius:4px}
 .editionTrack b{display:block;height:100%;background:var(--jade);border-radius:4px}
 .jackets{display:grid;gap:18px;grid-template-columns:repeat(auto-fill,minmax(min(234px,100%),1fr))}
 .jackets .libItem{flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:16px;border-radius:15px;border:1px solid var(--rule);
    background:var(--ground);padding:18px;min-width:0}
 .jackets .binding{width:100%;background:linear-gradient(145deg,var(--light),var(--side));height:198px;align-items:center;border-radius:9px}
 .jackets .cover{width:120px}
 .jackets .libTools{margin:auto 0 0;justify-content:space-between;gap:8px}
 .jackets .libTools button{font-size:12px}
 .jackets .libTools .soft{padding:7px 9px}
 .jackets .libTools .soft svg{display:none}
 .jackets .itemText{width:100%}
 .jackets .itemText h2,.jackets .itemText p{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .jackets .itemText p,.jackets .itemText small{font-size:12px}
 .jackets .itemText h2{font-size:19px}
 .lately{padding:32px clamp(20px,4cqw,50px)}
 .lately h1,.lately p{max-width:55%;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}
 .lately>svg{max-width:510px}
 @container book-surface (max-width:650px){
   .refine{gap:7px}.refine label{flex-basis:100%}
   .lately h1,.lately p{max-width:95%}
   .refine select{padding:7px 4px;font-size:13px}
 }


 /* R10. In the journal the text column and its sources scroll as a single spread. */
 .studyDesk{background:linear-gradient(112deg,var(--side),var(--light) 55%,var(--side))}
 .studyDesk .libBar{gap:18px}
 .studyDesk .libBar small{color:var(--muted);font-size:12px}
 .studyDesk .libBody{scroll-padding-block:20px}
 .jWrap,.jBlind{max-width:1180px;width:100%;margin:auto;padding:clamp(14px,2.5cqw,34px);padding-bottom:48px}
 .jNarrow,.jBlind{max-width:830px}
 .jReminder{margin-block:16px}
 .jHome{max-width:1060px}
 .jHero{position:relative;overflow:hidden;border-radius:17px;background:radial-gradient(ellipse at 85% 90%,#3a7564,transparent 55%),linear-gradient(117deg,#0c3731,#165342);color:#fff9e9;padding:25px 33% 26px 30px;min-height:150px;box-shadow:0 9px 20px #0b342a0c}
 .jHero>svg{height:100%;max-width:38%;position:absolute;bottom:0;right:3%}
 .jHero .where{color:#d4eadc;letter-spacing:.12em;font-size:12px}
 .jHero h1{margin:12px 0 9px;font-size:clamp(23px,2.5cqw,30px)}
 .jHero p{color:#dfede3;font-size:14px}
 .jHero .soft{margin-top:6px;background:#fcf0cf;color:#204739;padding:9px 16px}
 .jFilters,.jSearch,.jActions,.jDates,.jSearch label,.jRow{display:flex;align-items:center;gap:12px}
 .jFilters{gap:22px;border-bottom:1px solid var(--rule);margin:12px 0 16px;overflow:auto}
 .jFilters button{padding:10px 2px;white-space:nowrap;border-radius:0;color:var(--muted);border-bottom:2px solid transparent}
 .jFilters button[aria-pressed=true]{border-color:var(--pine);color:var(--pine);font-weight:650}
 .studyDesk .jSearch select,.jSearch label,.jDates input{border:1px solid var(--rule);border-radius:9px;background:var(--ground);color:var(--shade);padding:9px 12px}
 .jSearch label{flex:1;min-width:120px}
 .jSearch input,.jDates input{min-width:0;color:var(--text);font:inherit}
 .jSearch input{flex:1;width:100%;background:transparent;border:none}
 .studyDesk .jSearch select{margin:0;max-width:29%;width:auto}
 .jRows{margin-top:16px;background:var(--ground);border-radius:14px;border:1px solid var(--rule);padding:0 22px}
 .jRow{gap:16px;padding:19px 0}
 .jRow+.jRow{border-top:1px solid var(--rule)}
 .jSpine{display:grid;place-items:center;flex:none;width:43px;height:56px;background:linear-gradient(100deg,#226752,#10392f);color:#eadbb3;border-radius:3px 8px 8px 3px;box-shadow:inset 4px 0 #0e302855,inset 5px 0 #f3e0a562,0 4px 7px #0b301519}
 .jRow:nth-child(3n+2) .jSpine{background:linear-gradient(100deg,#566a86,#26344e)}
 .jRow:nth-child(3n) .jSpine{background:linear-gradient(100deg,#a26748,#6a382b)}
 .jRowText{min-width:0;flex:1;flex-direction:column;align-items:start;text-align:left;gap:4px}
 .jRowText strong{font:600 18px/1.55 var(--serif);display:-webkit-box;overflow:hidden;-webkit-line-clamp:2;-webkit-box-orient:vertical}
 .jRowText:hover strong,.jRowText small:first-child{color:var(--pine)}
 .studyDesk small,.jEmpty p{font-size:13px;color:var(--muted)}
 .jRowText small span{color:var(--ocher)}
 .jEmpty{padding:38px 10px;text-align:center}
 .jEmpty h2,.jEmpty p{margin:10px 0 14px}
 .jSpread{display:grid;grid-template-columns:minmax(0,1fr) clamp(285px,30cqw,370px);align-items:start;gap:22px}
 .jPaper,.jEvidence{padding:clamp(18px,2.5cqw,32px);background:var(--paper);border:1px solid var(--rule);border-radius:17px;box-shadow:0 5px 20px #103d2d07;min-width:0}
 .jPaper h1,.jPaper h2{font-size:clamp(22px,2.1cqw,28px);margin:11px 0 18px}
 .jPaper p,.jEvidence p,.jReview p{line-height:1.85;white-space:pre-wrap}
 .jActions,.jDates{flex-wrap:wrap;gap:9px 14px}
 .jPaper .jActions,.jPlan{margin:18px 0}
 .jPaper .jActions:last-child{margin-bottom:0}
 .jManage{border-top:1px solid var(--rule);padding-top:16px}
 .jManage small{flex:1}
 .jEvidence{padding:22px;background:var(--ground)}
 .jEvidence>.where{margin-bottom:6px}
 .jSource{padding:14px 0;border-top:1px solid var(--rule);margin-top:14px}
 .jSource+.jSource{margin-top:0}
 .jSource p,.jVersion>p,.jBlind textarea{font:calc(17px + var(--fd))/1.85 var(--serif)}
 .jSource p{margin-top:8px;max-height:240px;overflow:auto;user-select:text;-webkit-user-select:text}
 .jMap,.jReview{background:linear-gradient(145deg,var(--mist),var(--side));border-radius:12px;padding:17px}
 .jMap .where{margin-bottom:10px}
 .jMap details{font-size:14px;padding:8px 0;border-top:1px solid color-mix(in srgb,var(--pine) 13%,transparent)}
 .studyDesk summary{cursor:pointer;color:var(--pine);font-weight:600}
 .jMap p,.jMap .link{margin:6px 0}
 .jMap small{display:block}
 .jPair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
 .jPair>div{min-width:0}
 .jVersions label,.jField,.jPlan>b{display:block;font-size:14px;font-weight:600;color:var(--shade)}
 .jVersions label{margin:0 0 10px}
 .jVersions select{font-size:13px}
 .jVersion{margin:0;padding:18px 20px;background:var(--light);border-radius:12px;border:1px solid var(--rule)}
 .jVersion .libRow{gap:6px;flex-wrap:wrap}
 .jVersion b{color:var(--pine)}
 .jVersion>small{display:block;margin:15px 0 2px}
 .jVersion>p{margin-top:5px}
 .jCurrent{background:linear-gradient(145deg,var(--bloom),var(--paper));border-color:color-mix(in srgb,var(--pine) 28%,var(--paper))}
 .jField{margin:16px 0 0}
 .studyDesk .jField textarea{height:auto;min-height:80px;margin-top:8px;font:calc(17px + var(--fd))/1.8 var(--serif);padding:12px 16px;background:var(--ground)}
 .jDates{gap:8px;margin:9px 0}
 .jDates button{padding:6px 12px;border:1px solid var(--rule);font-size:13px}
 .jDates button[aria-pressed=true]{color:var(--pine);background:var(--mist);border-color:var(--pine)}
 .jDates input{padding:6px 10px;color-scheme:light dark;font-size:13px}
 .jBlind .jHero{border-radius:18px 18px 0 0;min-height:135px}
 .jBlind .jPaper{border-radius:0 0 18px 18px}
 .jBlind .jField{margin-top:0}
 .studyDesk .jBlind textarea{height:clamp(135px,20vh,220px);line-height:2.05;background:repeating-linear-gradient(transparent,transparent calc(2.05em - 1px),var(--rule) calc(2.05em - 1px),var(--rule) 2.05em) content-box;border-color:transparent;padding:8px 0}
 .jReview{margin:18px 0 0}
 .jReview b{display:block;margin:14px 0 4px;color:var(--shade);font-size:13px}
 .jQuote{display:flex;width:100%;text-align:left;justify-content:space-between;border-radius:0 8px 8px 0;padding:5px 10px;margin-top:9px;border-left:2px solid var(--goldline);font:16px/1.7 var(--serif);white-space:pre-wrap}
 .jQuote:hover,.jQuote:focus-visible{background:var(--paper)}
 .jReview .link{margin-top:8px}
 .jDelta{font-size:13px;color:var(--pine);margin:0 0 12px}
 .jSource mark{background:var(--warm);color:var(--text);border-bottom:2px solid var(--goldline)}
 .jSource .link{margin-top:4px}
 @container book-surface (min-width:861px){
   .jEvidence{position:sticky;top:18px;max-height:max(240px,calc(var(--available) - 140px));overflow:auto}
 }
 .jReview small{display:block;margin-top:14px}
 .studyDesk pre{border:1px solid var(--rule);padding:16px;background:var(--light);white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text;font:14px/1.8 ui-monospace,monospace;border-radius:10px;max-height:39vh;overflow:auto}
 .jNarrow details{margin:18px 0}
 .jNotice{font-size:14px;padding:10px 20px;color:var(--pine);background:var(--mist);text-align:center;user-select:text;-webkit-user-select:text}
 .jActions.jManage{padding-bottom:2px}
 .lib .jWrite{display:flex;margin-top:10px;gap:9px;flex-wrap:wrap}
 .lib .jWrite button{flex:1}
 .welcomeActions{flex-wrap:wrap}
 @container book-surface (max-width:860px){
   .jSpread{grid-template-columns:1fr;gap:14px;max-width:730px}
   .jHero>svg{max-width:32%}
   .libBar .jShort span{display:none}
 }
 @container book-surface (max-width:580px){
   .jPair{grid-template-columns:1fr}
   .jRow{flex-wrap:wrap;gap:9px}
   .jRowText{min-width:65%}
   .jRow .jActions,.jRow>.link{margin-left:auto}
   .jSpine{width:32px;height:43px}
   .jRows{padding:0 14px}
   .jSearch{flex-wrap:wrap}
   .jSearch label{flex-basis:100%}
   .studyDesk .jSearch select{max-width:48%;flex:1}
   .jFilters{gap:15px}
   .jHero{padding:20px;min-height:0}
   .jHero>svg{display:none}
   .studyDesk .libBar{gap:6px}
   .jPaper,.jEvidence{padding:16px}
   .jPaper .go,.jPaper .soft{padding:8px 10px}
   .libBar .jShort{padding:3px}
   .libBar .jShort[aria-label="研读成果"]{display:none}
 }
 /* R11. Keep source passages and the reader's response distinct from AI interpretation. */
 .rDesk .libBody{background:linear-gradient(130deg,var(--side),transparent 47%),var(--light)}
 .rWrap{max-width:1160px;padding-top:clamp(14px,2.1cqw,26px)}
 .rDesk button:disabled{cursor:default;opacity:.52}
 .rDesk input{font:inherit;border:0;background:none;color:inherit;min-width:0;outline:0}
 .rDesk input::placeholder{color:var(--muted)}
 .rDesk input:focus,.rDesk input:focus-visible{box-shadow:none;outline:none}
 .rConfirm{padding-top:15px;margin-top:15px;border-top:1px solid var(--rule)}
 .rConfirm small{display:block;margin:9px 0 5px}
 .rConfirm p{font:calc(16px + var(--fd))/1.75 var(--serif);user-select:text;-webkit-user-select:text}
 .rDesk .rMini{flex:none}
 .rDesk .libRow,.rFoot,.rShift,.rTracks,.rPairSwitch,.rRelation,.rQuestion,.rChooser label{display:flex;gap:12px;align-items:center}
 .rDesk .libRow,.rFoot{justify-content:space-between;flex-wrap:wrap}
 .rVista{background:radial-gradient(ellipse at 88% 50%,#33756555,transparent 56%),linear-gradient(125deg,#0d332e,#1a5649);
   padding:30px 33% 53px 34px;color:#fff9e9;border-radius:18px;position:relative;overflow:hidden;isolation:isolate}
 .rVista>svg{position:absolute;right:0;bottom:0;height:100%;width:auto;max-width:47%;z-index:-1}
 .rVista .where{letter-spacing:.13em;color:#d1edda}
 .rVista h1{font-size:clamp(23px,2.65cqw,33px);margin:12px 0 8px}
 .rVista p{color:#dae9df;line-height:1.75}
 .rQuestion{position:relative;background:var(--ground);box-shadow:0 12px 36px #102d2611,0 2px 5px #173e2e09;border-radius:14px;border:1px solid var(--rule);
   color:var(--pine);margin:-32px 30px 0;padding:11px 12px 11px 21px}
 .rQuestion input{font-size:calc(17px + var(--fd));color:var(--text);flex:1;padding:8px 0}
 .rQuestion:focus-within,.rChooser label:focus-within{border-color:var(--jade);outline:2px solid var(--mist)}
 .rChooser{margin:30px 0 16px}
 .rChooser label{border:1px solid var(--rule);border-radius:8px;gap:7px;padding:7px 11px;color:var(--muted);font-size:13px;background:var(--ground)}
 .rChooser label input{color:var(--text)}
 .rChooser em{font:500 14px ui-serif,serif;color:var(--muted)}
 .rVolumes,.rSources,.rTwins,.rSpread,.rSynthesis{display:grid;gap:16px;align-items:start}
 .rVolumes,.rSources{grid-template-columns:repeat(3,minmax(0,1fr));margin-top:16px}
 .rVolumes{align-items:stretch;max-height:max(300px,43vh);overflow:auto;padding:2px}
 .rVolume.libItem,.rSheet,.rFoot,.rTracks,.rBrowse{border:1px solid var(--rule);border-radius:15px;background:var(--paper);box-shadow:0 5px 16px #12312706;min-width:0}
 .rVolume.libItem{padding:17px;text-align:left;gap:15px;justify-content:flex-start;transition:border-color .15s,background .15s}
 .rVolume .binding{width:72px}
 .rVolume>span{flex:1;min-width:0}
 .rVolume b,.rDesk .jRowText b{display:-webkit-box;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:2;font:600 calc(18px + var(--fd))/1.5 var(--serif)}
 .rVolume small,.rFoot small{display:block;margin-top:6px;font-size:12px}
 .rVolume i,.rOption i,.rWaypoint i{flex:none;width:23px;height:23px;border-radius:50%;display:grid;place-items:center;font:15px ui-serif,serif;border:1px solid var(--rule);color:var(--pine)}
 .rVolume i{align-self:flex-start}
 .rVolume[aria-pressed=true]{border-color:var(--jade);background:linear-gradient(136deg,var(--paper),var(--mist))}
 .rVolume[aria-pressed=true] i,.rWaypoint[aria-pressed=true] i,.rOption[aria-pressed=true] i{color:var(--ground);background:var(--pine);border-color:var(--pine)}
 .rVolume:enabled:hover,.rWaypoint:hover,.rOption:hover{border-color:var(--jade);background-color:var(--side)}
 .rPrivacy{display:flex;gap:6px;align-items:center}
 .rHistory{margin-top:28px;padding:22px 0;border-top:1px solid var(--rule)}
 .rHistory .jRow{padding:14px 0}
 .rLead{margin:5px 0 24px}
 .rLead h1{margin-top:8px}
 .rSheet{padding:clamp(16px,2.1cqw,25px)}
 .rSources:has(>:nth-child(2):last-child),.rTwins,.rSynthesis{grid-template-columns:repeat(2,minmax(0,1fr))}
 .rEdition.libItem{gap:14px;padding:0 0 18px;align-items:center}
 .rEdition .binding{width:50px}
 .rEdition>div:nth-child(2){flex:1;min-width:0}
 .rEdition h2{margin:4px 0}
 .rEdition small{font-size:12px}
 .rEdition .pane,.rEdition .link{flex:none}
 .rEdition>div>div:not(.where),.rSnippet b,.rOption b{color:var(--pine);font-size:13px;margin-top:5px}
 .rSnippet{border-bottom:1px solid var(--rule);padding:12px 0}
 .rSheet>.link{margin-top:15px}
 .rSnippet p,.rOption p,.rProof p{white-space:pre-wrap;font:calc(16px + var(--fd))/1.8 var(--serif);margin:9px 0;user-select:text;-webkit-user-select:text}
 .rDesk mark{background:var(--warm);color:var(--ocher);border-bottom:1px solid var(--goldline)}
 .rLess{padding:14px;background:var(--warm);color:var(--ocher);margin:12px 0;border-radius:10px}
 .rFoot{padding:16px 20px;margin-top:18px}
 .rSources+.rFoot{position:sticky;bottom:8px;box-shadow:0 5px 30px #091e1712}
 .rBrowse{max-width:820px;padding:8px 24px;margin:auto}
 .rBrowse.jPaper{padding:22px}
 .rBrowse .rFoot{border:0;margin:0;box-shadow:none;padding-inline:0}
 .rBrowse .rFoot:first-child{position:sticky;top:0;border-radius:0;z-index:1}
 .rOption{width:100%;text-align:left;justify-content:space-between;padding:14px;border-radius:10px;border:1px solid transparent;gap:16px;margin-bottom:8px}
 .rOption[aria-pressed=true]{background:var(--mist);border-color:var(--jade)}
 .rBanner{padding-block:20px 22px;border-radius:16px 16px 0 0}
 .rBanner h1{margin-bottom:0;font-size:clamp(21px,2.5cqw,29px)}
 .rTracks{border-top:none;border-radius:0 0 16px 16px;padding:14px 20px;gap:clamp(15px,4cqw,60px)}
 .rWaypoint{flex:1;min-width:0;text-align:left;position:relative;gap:12px;border:1px solid transparent;justify-content:flex-start;padding:10px 13px;border-radius:12px}
 .rWaypoint[aria-pressed=true]{background:var(--mist);border-color:color-mix(in srgb,var(--jade),transparent 70%)}
 .rWaypoint:not(:first-child):before{content:"";position:absolute;top:50%;right:100%;width:clamp(15px,4cqw,60px);border-top:1px dashed var(--goldline)}
 .rWaypoint i{width:35px;height:35px;color:var(--ocher);background:var(--warm);border-color:var(--goldline)}
 .rWaypoint span{min-width:0}
 .rWaypoint b,.rWaypoint small{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
 .rWaypoint b{font:600 calc(16px + var(--fd))/1.5 var(--serif);margin-bottom:2px}
 .rWaypoint small{font-size:12px}
 .rTabs{margin:21px 0 16px}
 .rTabs .switch{padding:3px;border:1px solid var(--rule);background:var(--ground)}
 .rTabs .switch button{display:inline-flex;gap:7px;padding:9px 14px;border-radius:7px}
 .rTabs .switch button[aria-pressed=true]{background:var(--pine);color:var(--ground)}
 .rSpread{grid-template-columns:minmax(0,1.45fr) minmax(275px,1fr)}
 .rShift{gap:2px}
 .rShift .pane{padding:5px;font-size:12px}
 .rProof{margin:18px 0 6px;background:linear-gradient(125deg,var(--light),var(--side));padding:14px 18px;border-left:2px solid var(--goldline);border-radius:0 10px 10px 0}
 .rProof summary{font-size:13px}
 .rLine{width:100%;text-align:left;justify-content:space-between;font:600 calc(19px + var(--fd))/1.75 var(--serif);padding:12px 0;gap:10px}
 .rLine svg,.rLine:hover{color:var(--jade)}
 .rCopy{margin:15px 0}
 .rCopy b{color:var(--pine);font-size:13px}
 .rCopy p,.rRelation p{color:var(--shade);font-size:calc(15px + var(--fd));line-height:1.85;white-space:pre-wrap;margin:4px 0 12px}
 .rAnswer{position:sticky;top:14px;background:linear-gradient(145deg,var(--mist),var(--paper) 60%)}
 .rAnswer h2,.rSynthesis h2{margin:14px 0 20px}
 .rAnswer .jActions{margin:18px 0}
 .rDesk .jField{display:block;margin:0;min-width:0}
 .rDesk .jField textarea{width:100%;min-height:114px;resize:vertical}
 .rPairSwitch{flex-wrap:wrap;gap:18px;margin-bottom:15px}
 .rPairSwitch button{font-size:13px;padding:5px 3px;border-radius:0;color:var(--muted);border-bottom:2px solid transparent}
 .rPairSwitch button[aria-pressed=true]{color:var(--pine);border-color:var(--jade)}
 .rRelation{border-radius:12px;margin-bottom:16px;padding:16px 24px;background:linear-gradient(115deg,var(--mist),var(--ground));border:1px solid var(--rule)}
 .rRelation>div{white-space:nowrap;border-right:1px solid var(--rule);color:var(--pine);padding-right:16px}
 .rRelation strong{font:600 21px var(--serif);margin-left:6px}
 .rRelation p{margin:0}
 .rTwins{align-items:stretch}
 .rTwins .rSheet{display:flex;flex-direction:column;border-top:3px solid var(--jade)}
 .rTwins .rSheet+section{border-top-color:var(--goldline)}
 .rTwins .rSheet+section :is(.where,.rCopy b){color:var(--ocher)}
 .rTwins .rProof{margin-top:4px}
 .rTwins .rCopy{margin:0}
 .rTwins .rEdition{margin-bottom:15px}
 @supports(grid-template-rows:subgrid){
   @container book-surface (min-width:631px){
     .rTwins{row-gap:0}
     .rTwins .rSheet{display:grid;grid-template-rows:subgrid;grid-row:span 5}
   }
 }
 .rDesk .rLine,.rDesk .rOption{overflow-wrap:anywhere;white-space:normal}
 @media(max-height:830px){
   .rWrap{padding-top:14px}
   .rBanner{padding:14px 25% 14px 24px}
   .rBanner h1{margin-top:4px;font-size:calc(22px + var(--fd))}
   .rTracks{padding:7px 16px}
   .rWaypoint{padding:6px 10px}
   .rTabs{margin:12px 0}
   .rTabs .switch button{padding-block:6px}
   .rSheet{padding:16px 20px}
   .rEdition.libItem{padding-bottom:10px}
   .rEdition .binding{width:43px}
   .rProof{margin-top:12px;padding:10px 14px}
   .rLine{font-size:calc(17px + var(--fd));padding:7px 0}
   .rRelation{padding:9px 16px;margin-bottom:12px}
   .rSources+.rFoot{padding-block:10px}
 }
 .rSynthesis{margin-top:16px;align-items:center}
 @container book-surface (max-width:980px){
   .rVolumes{grid-template-columns:repeat(2,minmax(0,1fr))}
   .rSources{grid-template-columns:1fr}
   .rShift{display:grid}
   .rVista>svg{right:-5%}
   .rWaypoint{gap:8px;padding:9px}
 }
 @container book-surface (max-width:760px){
   .rSpread,.rSynthesis,.rSources:has(>:nth-child(2):last-child){grid-template-columns:1fr}
   .rVolume.libItem{padding:12px;gap:10px}
   .rVolume .binding{width:52px}
   .rEdition .binding{width:39px}
   .rEdition.libItem{gap:9px}
   .rEdition h2{font-size:17px}
   .rVista{padding-inline:20px 26%}
   .rQuestion{margin-inline:14px;gap:8px;padding:8px 10px}
   .rQuestion input{font-size:15px}
   .rTracks{padding:10px;gap:14px}
   .rWaypoint i{width:28px;height:28px;font-size:13px}
   .rWaypoint:not(:first-child):before{width:14px}
   .rAnswer{position:static}
 }
 @container book-surface (max-width:630px){
   .rTwins,.rVolumes{grid-template-columns:1fr}
   .rVista>svg{opacity:.46;right:-10%;max-width:58%}
   .rVista{padding-right:18px}
   .rQuestion{flex-wrap:wrap}
   .rQuestion .go{width:100%}
   .rQuestion input{font-size:14px}
   .rTracks{align-items:stretch;gap:6px}
   .rWaypoint{flex-direction:column;padding:6px;align-items:center;text-align:center}
   .rWaypoint span{width:100%}
   .rWaypoint:not(:first-child):before{display:none}
   .rWaypoint b{font-size:14px}
   .rRelation{align-items:start;flex-direction:column}
   .rTabs .switch button{padding:7px;font-size:13px}
   .rTabs{gap:6px}
   .rDesk .jRow{flex-wrap:wrap}
   .rDesk .libBar strong{display:block}
   .rFoot{padding:12px}
   .rChooser label{max-width:100%}
   .libBar:has([data-do=routes]){flex-wrap:wrap;gap:5px}
   .libBar:has([data-do=routes]) .soft{padding:6px;font-size:12px}
   .welcomeActions .soft{padding:10px 12px;font-size:14px}
 }
 /* R12 · two independently scrollable leaves and a shared notebook */
 .dInvite,.dBar,.dFoot,.dNav,.dTools,.dButtons,.dDesk nav,.dPiece{display:flex;align-items:center;gap:10px}
 .dInvite{margin-top:16px;padding:15px 18px;background:var(--mist);border-radius:12px;justify-content:space-between}
 .dInvite small{display:block;color:var(--shade)}
 .rRelation button{flex:none;margin-left:auto}
 .dBar{background:var(--ground);padding:12px clamp(12px,2cqw,36px);gap:20px;border-bottom:1px solid var(--rule)}
 .dBar h1{flex:1;min-width:0;font-size:clamp(17px,1.7cqw,24px);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;text-align:center}
 .dBar .soft,.dFoot button{font-size:13px;padding:8px 14px}
 .dGrid{display:grid;grid-template-columns:minmax(0,1fr) clamp(306px,28%,440px);flex:1;min-height:0;padding:clamp(10px,1.45cqw,24px);padding-bottom:0;gap:clamp(12px,1.45cqw,24px)}
 .dSpread,.dRail{min-height:0;border:1px solid var(--rule);overflow:hidden;border-radius:14px;background:var(--ground);box-shadow:0 8px 30px #1936250b,0 2px 3px #19362506}
 .dSpread{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));background:var(--paper)}
 .dPaper,.dRail{display:flex;flex-direction:column;min-height:0;min-width:0}
 .dA{--dTone:var(--pine);--dWash:var(--mist);--dEdge:#559f83}
 .dB{--dTone:var(--ocher);--dWash:var(--warm);--dEdge:var(--goldline)}
 .dPaper{position:relative;border-top:3px solid var(--dEdge);background:linear-gradient(to right,transparent 94%,#593d1107 99%,#5238130f)}
 .dPaper.dB{border-left:1px solid var(--rule);background:linear-gradient(to left,transparent 94%,#593d1107 99%,#5238130f)}
 .dTitle.libItem{gap:12px;padding:clamp(10px,1.3cqw,22px) clamp(12px,1.6cqw,25px) 0;flex-wrap:nowrap;border:none}
 .dTitle .binding{width:41px}
 .dTitle>div+div{min-width:0;flex:1}
 .dTitle h2,.dTitle small,.dGroup>b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
 .dTitle h2{font-size:clamp(18px,1.5cqw,24px);margin-top:3px}
 .dTitle small,.dTitle>span{color:var(--dTone);font-size:12px;font-weight:500}
 .dTitle>span{white-space:nowrap;align-self:start;background:var(--dWash);border-radius:6px;padding:4px 7px}
 .dNav{padding:8px clamp(8px,1.3cqw,21px);border-bottom:1px solid var(--rule);font-size:13px;gap:4px}
 .dNav select{min-width:0;flex:1;padding:5px;background:transparent;color:var(--shade);text-overflow:ellipsis}
 .dNav button{height:28px;min-width:26px;color:var(--dTone)}
 .dNav button:enabled:hover,.dNumber:enabled:hover,.dChosen .dNumber{background:var(--dWash);color:var(--dTone)}
 .dClaim{color:var(--shade);background:linear-gradient(105deg,var(--dWash),transparent);padding:12px clamp(14px,1.6cqw,28px);line-height:1.7;max-height:20%;overflow:auto}
 .dClaim b{color:var(--dTone);font-size:12px;margin-right:4px}
 .dScroll,.dContent{min-height:0;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--rule) transparent;user-select:text;-webkit-user-select:text}
 .dScroll{padding:clamp(14px,1.6cqw,30px) clamp(14px,2.1cqw,42px) 40px clamp(6px,1cqw,18px)}
 .dLine{display:grid;grid-template-columns:clamp(28px,2.7cqw,44px) 1fr;gap:7px;align-items:start;margin:0 0 1.1em}
 .dLine p{white-space:pre-wrap;font:calc(clamp(16px,1.32cqw,22px) + var(--fd))/2 var(--serif);letter-spacing:.03em}
 .dHeading p{font-weight:700;font-size:calc(21px + var(--fd))}
 .dIndent p{padding-left:12px;border-left:2px solid var(--dEdge);color:var(--shade)}
 .dLine .stroke{cursor:text}.dLine .stroke.inUse{background:var(--dWash);border-bottom:1px solid var(--dEdge)}
 .dLine mark{background:#ffdc80;color:#432d0d;border-radius:3px}
 .dNumber{color:var(--muted);font:600 12px/1.5 var(--serif);margin-top:4px;padding:4px 0;user-select:none;-webkit-user-select:none}
 .dScan{position:relative}
 .dScroll img{display:block;max-width:100%;height:auto;margin:0 auto 18px}
 .dScan img{width:100%}
 .dTools{justify-content:center}
 .dTools button{white-space:nowrap}
 .dNumber{display:block}
 .dNumber small{font:500 11px/1.6 sans-serif;color:inherit;display:block}
 .dDesk{min-height:clamp(520px,77dvh,740px)}
 .dDesk .dInRail{display:none}
 .dDesk nav{gap:0;justify-content:space-evenly;border-bottom:1px solid var(--rule);background:var(--ground)}
 .dDesk nav button,.dButtons button:not(.link){font-size:13px;padding:14px 3px;gap:4px;color:var(--shade);white-space:nowrap}
 .dDesk nav button{border-radius:0;border-bottom:2px solid transparent}
 .dDesk nav button[aria-pressed=true],.dDesk nav button:hover{color:var(--pine);border-color:var(--pine);font-weight:600}
 .dDesk .dCompact,.dSwitch{display:none}
 .dHead{position:relative;isolation:isolate;overflow:hidden;padding:20px 18px 18px;background:linear-gradient(115deg,#123e35,#206454);color:#fff9e6}
 .dHead small{color:#c6e6d8;font-size:12px;letter-spacing:.06em}
 .dHead h2{font-size:24px;margin-top:6px}
 .dHead svg[viewBox="0 0 148 104"]{position:absolute;right:0;bottom:0;width:min(43%,160px);z-index:-1}
 .dBlock{padding:clamp(14px,1.45cqw,26px);font-size:calc(14px + var(--fd));line-height:1.7}
 .dBlock>.go,.dBlock>.link{width:100%;margin-top:14px}
 .dBlock>.go+small,.dBlock>small,.dVersion small,.dGroup small{display:block;font-size:12px}
 .dBlock>.go+small{margin-top:8px}
 .dBlock h3{font:700 calc(18px + var(--fd))/1.55 var(--serif);margin:4px 0 8px}
 .dBlock h3 small{font:12px sans-serif;margin-left:6px}
 .dBlock p,.dPiece span{white-space:pre-wrap;color:var(--shade)}
 .dBlock p+p{margin-top:7px}
 .dGroup,.dVersion,.dBlock details{border-top:1px solid var(--rule);padding:16px 0 0;margin:16px 0}
 .dGroup>b,.dGroup small,.dProof small,.dAxes i{color:var(--dTone)}
 .dPiece{gap:0;align-items:flex-start;margin-top:10px}
 .dPiece:has(>p){display:block}
 .dCite{display:block;flex:1;text-align:left;width:100%;padding:9px 12px;background:var(--dWash);border-left:2px solid var(--dEdge);border-radius:2px 8px 8px 2px}
 .dCite:hover{box-shadow:0 0 0 1px var(--dEdge)}
 .dCite span{display:block;font:calc(16px + var(--fd))/1.75 var(--serif);margin-top:4px}
 .dPiece .dCite span{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
 .dPiece button+button{flex:none;color:var(--muted);padding:8px 0 8px 8px}
 .dAxes{border-block:1px solid var(--rule);margin:16px 0 22px}
 .dAxes>div{display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;padding:9px 0;font-size:13px}
 .dAxes>div+div{border-top:1px dashed var(--rule)}
 .dAxes b{grid-column:1/-1;font-weight:500;color:var(--muted);font-size:12px}
 .dAxes .diff b{color:var(--ocher);font-weight:600}
 .dAxes i{font:700 13px var(--serif)}
 .dProof{margin:14px 0}
 .dProof p{margin-top:7px;font-size:13px}
 .dCall{background:var(--side);border-radius:9px;padding:13px;margin:14px 0;color:var(--pine)}
 .dBlock summary{color:var(--pine);cursor:pointer}
 .dBlock pre{font-size:12px;white-space:pre-wrap}
 .dBlock .jField textarea{width:100%;border:1px solid var(--rule);border-radius:9px;resize:vertical;padding:10px 12px;display:block}
 .dBlock .jField textarea:focus{outline:2px solid var(--jade)}
 .dBlock .jField+small,.dVersion .link,.dButtons{margin-top:12px}
 .dButtons{flex-wrap:wrap;gap:6px}
 .dButtons button:not(.link){border:1px solid var(--rule);padding:6px 10px}
 .dButtons button[aria-pressed=true]{background:var(--mist);color:var(--pine);border-color:var(--jade)}
 .dFoot{padding:9px clamp(12px,1.6cqw,28px);justify-content:space-between}
 @container (max-width:960px){
   .dGrid{grid-template-columns:1fr;padding:10px 12px 0}
   .dDesk .dCompact,.dDesk .dInRail{display:flex}
   .dDesk nav button{padding:8px 3px}
   .dDesk .dRail nav,.dDesk:not(.dShown) .dRail,.dShown .dSpread{display:none}
   .dContent{padding:0 max(0px,calc(50% - 340px))}
   .dHead{border-radius:0 0 10px 10px}
   .dFoot small{font-size:12px}
   .dFoot button{flex:none}
 }
 @container (max-width:610px){
   .dBar{padding:9px;gap:10px}.dBar h1{font-size:16px}
   .dBar .soft,.dFoot small,.dCompact button:first-child,.dSide0 .dPaper.dB,.dSide1 .dPaper.dA{display:none}
   .dSwitch{display:inline-flex}
   .dSpread{grid-template-columns:1fr}
   .dGrid{padding:6px 6px 0}
   .dTitle .binding{width:32px}
   .dFoot{justify-content:center;padding:6px}
   .dFoot button{width:100%}
   .dInvite{padding:10px;gap:6px}.dInvite small{font-size:12px}
 }
 @media (max-height:800px){
   .dBar{padding-block:6px}.dTitle.libItem{padding-top:7px}.dTitle .binding{width:32px}
   .dClaim,.dNav,.dFoot{padding-block:5px}.dGrid{padding-top:8px}
   .dHead{padding-block:12px}.dDesk nav button{padding-block:9px}
   .dHead svg[viewBox="0 0 148 104"]{width:112px}
   .dDesk .jNotice{padding-block:5px}
 }
 /* R13 · a shared table, with an independent reading and writing surface */
 .tInvite{flex-wrap:wrap}.tInvite>div{margin-right:auto}.tInvite .soft{background:var(--ground)}
 .tDesk{min-height:clamp(548px,77dvh,760px);--sea:#1b6376;--foam:#e0f0f3}
 :host([data-theme=dark]) .tDesk{--sea:#9bd7ea;--foam:#1a3d48}
 .tHead,.tRow,.tLine,.tTop,.tActions,.tQuery,.tGuests,.tTabs,.tSeat{display:flex;align-items:center;gap:10px}
 .tRow,.tTop{justify-content:space-between}
 .tHead{padding:14px clamp(14px,2cqw,34px);gap:clamp(10px,1.5cqw,23px);isolation:isolate;
   background:radial-gradient(ellipse at 65% 130%,#2c6656 0%,transparent 61%),linear-gradient(105deg,#0d322b,#154739 58%,#0e302b);color:#fff9e6}
 .tHead .link,.tHead small{color:#c2dfcf;white-space:nowrap}
 .tHead .link{font-size:13px}
 .tQuestion{flex:1;min-width:0}
 .tQuestion small{font-size:12px;letter-spacing:.1em;color:#ebd7a8}
 .tQuestion h1{font-size:clamp(21px,2.1cqw,30px);letter-spacing:.04em;margin:4px 0 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;user-select:text;-webkit-user-select:text}
 .tArt{width:clamp(95px,11cqw,176px);pointer-events:none}
 .tGuests{gap:0;margin-left:10px}
 .tFace{flex:none;display:block;width:42px;border-radius:50%;overflow:hidden;border:1px solid var(--paper);box-shadow:0 2px 5px #092b241a}
 .tGuests .tFace{width:clamp(42px,4cqw,62px);border:1px solid #efe3b8}
 .tGuests button{margin-left:-9px;border-radius:50%}
 .tGuests button[aria-pressed=true],.tGuests button:enabled:hover{transform:translateY(-5px);box-shadow:0 0 0 2px #edcc81;z-index:1}
 .tHead .tGuests button:disabled{opacity:1}
 .tPause,.tHead .tSave{padding:9px 13px;border:1px solid #e5f8ed54;border-radius:9px;font-size:13px;white-space:nowrap}
 .tHead .tSave{background:#f6e8c4;color:#153c2f;font-weight:600}
 .tHead .tSave:hover{background:#fff2d4}
 .tDesk .jNotice{padding:6px 14px}
 .tLayout{flex:1;display:grid;grid-template-columns:minmax(230px,24fr) minmax(389px,43fr) minmax(300px,33fr);min-height:0}
 .tLayout>section{min-width:0;min-height:0;display:flex;flex-direction:column}
 .tTalk{border-inline:1px solid var(--rule);background:var(--ground)}
 .tSources{background:linear-gradient(125deg,var(--paper),var(--light))}
 .tDraft{background:linear-gradient(130deg,var(--side),var(--bloom) 50%,var(--paper))}
 .tTop{min-height:56px;margin-inline:clamp(16px,1.55cqw,30px);border-bottom:1px solid var(--rule)}
 .tTop h2{font-size:calc(18px + var(--fd));line-height:1.5}
 .tDraft .tTop h2,.tTop svg{color:var(--pine)}
 .tTalk .tTop h2{border-bottom:2px solid var(--pine);align-self:stretch;display:flex;align-items:center}
 .tScroll{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:16px clamp(16px,1.55cqw,30px) 24px;scrollbar-width:thin;
   scrollbar-color:var(--rule) transparent;user-select:text;-webkit-user-select:text}
 .tDesk small{font-size:12px;line-height:1.6}
 .tDesk h3{font:700 calc(17px + var(--fd))/1.5 var(--serif)}
 .tDesk select{width:auto;min-width:0;margin:0;color:var(--pine);background:var(--light);border:1px solid var(--rule);padding:6px;font-size:13px;border-radius:7px;text-overflow:ellipsis}
 .tDesk .link{font-size:13px}
 .tBook{padding-bottom:16px;border-bottom:1px solid var(--rule);margin:0 0 18px}
 .tBook .libItem{border:none;padding:0;gap:12px;flex-wrap:nowrap}
 .tBook .binding{width:46px}
 .tBook small,.tSeat small{display:block;margin-top:4px}
 .tExcerpt{margin:12px 0}
 .tExcerpt .tRow button:last-child:not(:first-child){color:var(--muted);padding:6px}
 .tExcerpt .tRow button:last-child:hover{background:var(--mist)}
 .tExcerpt p,.tOption p,.tSource p,.tRevision p{font:calc(16px + var(--fd))/1.86 var(--serif);white-space:pre-wrap;margin:5px 0}
 .tExcerpt p{padding-left:12px;border-left:2px solid var(--goldline)}
 .tBook>.link{margin-top:6px}
 .tSource p{margin-top:16px}.tSource mark,.tOption mark{color:var(--ocher);background:var(--warm)}
 .tSource img{width:100%;display:block}
 .tOption{display:block;width:100%;text-align:left;padding:10px;border:1px solid var(--rule);background:var(--paper);margin:12px 0}
 .tOption[aria-pressed=true],.tOption:hover{border-color:var(--jade);background:var(--mist)}
 .tOpening{padding:clamp(6px,1.3cqw,26px) 0}
 .tOpening h2{font-size:clamp(18px,1.6cqw,24px)}.tOpening>.tRow{margin:9px 0 18px;flex-wrap:wrap}
 .tSeat{width:100%;padding:16px 10px;text-align:left;gap:14px;border-radius:12px;justify-content:start;border:1px solid transparent;margin:4px 0}
 .tSeat span:nth-child(2){flex:1}
 .tSeat b{font-size:16px}.tSeat em,.tLine em{font-style:normal;font-size:12px;color:var(--muted)}
 .tSeat:hover,.tSeat[aria-pressed=true]{background:var(--light);border-color:var(--rule)}
 .tSeat[aria-pressed=true] em{color:var(--pine)}
 .tSeat .tFace{width:clamp(46px,4.2cqw,68px)}
 .tOpening>small{display:block;margin-top:20px}
 .tLead{padding:10px clamp(14px,1.55cqw,30px) 0;gap:8px}
 .tLead small{margin-right:auto;line-height:1.5}
 .tFilter{flex:none;color:var(--shade);font-size:13px;border:1px solid var(--rule);padding:6px 9px}
 .tFilter[aria-pressed=true]{background:var(--warm);color:var(--ocher);border-color:var(--goldline)}
 .tTranscript{padding-top:10px}
 .tTurn{display:flex;align-items:flex-start;gap:13px;position:relative;border-radius:10px;padding:12px 0}
 .tFace svg{display:block;width:100%;height:auto}
 .tTurn>div{flex:1;min-width:0}
 .tTurn:has(+.tTurn):after{content:'';position:absolute;left:21px;top:64px;bottom:-6px;border-left:1px dashed var(--rule)}
 .tRole1{--role:var(--pine);--rolebg:var(--mist)}.tRole2{--role:var(--ocher);--rolebg:var(--warm)}
 .tRole3{--role:var(--sea);--rolebg:var(--foam)}
 .tLine{flex-wrap:wrap;gap:7px}
 .tLine strong{background:var(--rolebg);padding:2px 8px;border-radius:5px;color:var(--role);font-size:13px}
 .tLine em{margin-left:auto}
 .tReply,.tFollow{font-size:12px;color:var(--muted)}
 .tReply:hover,.tFollow:hover{color:var(--pine);text-decoration:underline}
 .tTurn p{font:calc(17px + var(--fd))/1.82 var(--serif);letter-spacing:.024em;margin:7px 0 10px}
 .tTurn blockquote{margin:8px 0;padding-left:10px;border-left:2px solid var(--rule);font-size:13px;color:var(--muted)}
 .tRef{display:block;width:100%;text-align:left;padding:9px 12px;background:var(--light);border-left:2px solid var(--role);border-radius:2px 8px 8px 2px;margin-top:6px}
 .tRef span{font-size:12px;color:var(--role);display:block;margin-bottom:3px}
 .tRef q{color:var(--shade);font-weight:400;line-height:1.7;white-space:pre-wrap}
 .tRef:hover,.tTurn.tLocated{background:var(--rolebg)}
 .tTurn.tLocated{box-shadow:0 0 0 7px var(--rolebg)}
 .tFollow{margin-top:9px}
 .tPrompt,.tIssues{line-height:1.8;background:var(--side);padding:12px 16px;color:var(--shade);border-radius:10px;margin-top:6px}
 .tPrompt small{color:var(--pine);padding-right:10px}
 .tIssues button{display:flex;justify-content:space-between;width:100%;text-align:left;padding:8px 0}
 .tIssues button[aria-pressed=true]{color:var(--pine);font-weight:600}
 .tComposer{padding:12px clamp(12px,1.4cqw,22px);background:var(--ground);border-top:1px solid var(--rule)}
 .tComposer>.go,.tComposer>select{width:100%}.tComposer>select{margin-bottom:10px}
 .tQuery{padding:7px;border:1px solid var(--rule);border-radius:13px;box-shadow:0 3px 10px #123e3510;gap:6px}
 .tQuery:focus-within{border-color:var(--jade)}
 .tQuery select{border:0;flex:0 0 auto;max-width:30%}
 .tQuery input{width:0;border:0;outline:none;flex:1;min-width:0;padding:4px;background:transparent;color:var(--text);font:inherit}
 .tQuery .go{padding:9px 12px;font-size:13px}
 .tPreview p{margin:10px 0;color:var(--shade);line-height:1.8}.tPreview summary{cursor:pointer;color:var(--pine)}
 .tPreview pre{white-space:pre-wrap;font-size:12px}
 .tField,.tRevision{margin:16px 0 20px;padding-bottom:18px;border-bottom:1px solid var(--rule)}
 .tField label>b{font-size:14px;border-radius:5px;background:var(--mist);color:var(--pine);padding:3px 8px}
 .tField1 label>b{color:var(--ocher);background:var(--warm)}
 .tField2 label>b{color:var(--sea);background:var(--foam)}
 .tField textarea{display:block;width:100%;min-height:92px;padding:5px 4px;border:0;border-radius:0;resize:vertical;font:calc(16px + var(--fd))/30px var(--serif);
   margin-top:9px;background:repeating-linear-gradient(transparent 0 29px,var(--rule) 29px 30px) 0 5px}
 .tField textarea:focus{outline:1px solid var(--jade);outline-offset:3px;border-radius:4px}
 .tSuggest{margin-top:12px;background:var(--ground);border:1px solid var(--rule);border-radius:10px;box-shadow:0 5px 12px #123e3506;padding:12px 14px;line-height:1.75}
 .tSuggest [data-diff]{margin:6px 0;white-space:pre-wrap;color:var(--shade)}
 .tSuggest ins{background:var(--mist);color:var(--pine);text-decoration:none}
 .tSuggest del{color:var(--ocher);background:var(--warm)}
 .tSuggest .soft{font-size:13px;padding:5px 11px}
 .tActions{margin-top:10px;flex-wrap:wrap}
 .tRevision b{display:block;color:var(--pine);margin-top:12px}
 .tRevision p{font-size:15px}
 .tTabs{display:none}
 @media(max-height:790px){
   .tHead{padding-block:8px}.tArt{max-width:120px}.tTop{min-height:46px}
   .tSeat{padding-block:8px}.tOpening{padding-top:0}.tComposer{padding-block:8px}
 }
 @container(max-width:1100px){
   .tArt{display:none}.tHead{gap:12px}.tLayout{grid-template-columns:23fr 44fr 33fr}
   .tTurn{gap:9px}.tBook .binding{width:37px}.tLead{flex-wrap:wrap}
 }
 @container(max-width:930px){
   .tLayout{grid-template-columns:1fr}
   .tDesk:not(.tShow-source) .tSources,.tDesk:not(.tShow-talk) .tTalk,.tDesk:not(.tShow-draft) .tDraft{display:none}
   .tLayout>section{padding-inline:max(0px,calc(50% - 340px))}
   .tTabs{display:flex;justify-content:space-evenly;background:var(--ground);border-bottom:1px solid var(--rule)}
   .tTabs button{padding:9px 22px;border-bottom:2px solid transparent;border-radius:0;color:var(--muted)}
   .tTabs button[aria-pressed=true]{color:var(--pine);border-color:var(--pine);font-weight:600}
   .tQuestion h1{font-size:19px}.tGuests .tFace{width:36px}
 }
 @container(max-width:680px){
   .tHead{flex-wrap:wrap;gap:8px;padding:9px 14px}.tQuestion{order:4;flex-basis:100%}
   .tQuestion small{font-size:11px}.tQuestion h1{font-size:17px}
   .tHead .link{margin-right:auto}.tGuests{display:none}
   .tHead .tSave,.tPause{padding:6px 10px}.tQuery{flex-wrap:wrap}
   .tQuery input{min-width:96px}.tTop{min-height:45px}
   .tDesk{min-height:550px}.tOpening .tRow{margin-bottom:6px}
   .dBar .link{font-size:12px;gap:3px;white-space:nowrap}
 }
 /* R14 · Correspondence desk */
 .xHead,.xLine,.xHead nav,.xEditor,.xRoute,.xWay,.xSearch,.xCheck,.xSuggest,.xParts,.xTimeline,.xTimeline span,.xSearch label{display:flex;align-items:center;gap:10px}
 .xHead{position:relative;isolation:isolate;flex:none;min-height:87px;padding:13px clamp(14px,3cqw,44px);gap:3cqw;color:#fff6da;
   background:radial-gradient(ellipse at 52% 130%,#31705e,transparent 60%),linear-gradient(104deg,#102e2a,#11473c 66%,#11352d)}
 .xHead .link{color:#c8dfd6}.xHead small{letter-spacing:.17em;font-size:11px;color:#d3e8d9}
 .xHead h1{font-size:25px;letter-spacing:.08em;margin-top:1px}
 .xHead>svg{position:absolute;left:40%;height:91%;max-width:23%;z-index:-1}
 .xHead nav{margin-left:auto;border:1px solid #d6e8ce40;background:#102b2666;border-radius:12px;padding:4px;gap:2px}
 .xHead nav button{color:#cee7d8;font-size:13px;padding:9px 15px;border-radius:8px;white-space:nowrap}
 .xHead nav button[aria-pressed=true]{color:#193f32;background:#f9ebc7;box-shadow:0 2px 7px #0a2c2b36}
 .xDesk{background:linear-gradient(116deg,var(--side),var(--light) 48%,var(--side))}
 .xDesk .libBody{scroll-padding:18px;scrollbar-width:thin}
 .xWrap{max-width:1210px;padding:clamp(16px,2.3cqw,33px) clamp(16px,3cqw,44px) 44px;margin:auto}
 .xGrid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);align-items:start;gap:clamp(22px,3.6cqw,50px)}
 .xMail{grid-template-columns:minmax(0,.7fr) minmax(0,1fr)}
 .xCompose{grid-template-columns:minmax(0,.69fr) minmax(0,1fr)}
 .xLine{justify-content:space-between;flex-wrap:wrap}
 .xDesk b{font-weight:600}
 .xDesk h2{font-size:clamp(20px,2cqw,26px);font-weight:600}
 .xDesk button.link{font-size:13px}
 .xDesk button.soft{padding:7px 13px;font-size:13px}
 .xDesk select,.xDesk input,.xDesk textarea{font:inherit;color:var(--text);border-radius:9px;min-width:0;border:1px solid var(--rule);background:var(--ground);padding:8px 11px}
 .xDesk select{width:auto;font-size:13px;max-width:58%;text-overflow:ellipsis;color:var(--pine)}
 .xDesk textarea{display:block;width:100%;height:auto;min-height:62px;line-height:1.55;resize:vertical;font-size:calc(15px + var(--fd));margin-top:6px;background:var(--light)}
 .xDesk :is(input,textarea,select):focus-visible{outline:2px solid var(--jade);outline-offset:1px}
 .xDesk p,.xPassage blockquote{white-space:pre-wrap;line-height:1.83}
 .xSearch{margin:15px 0 8px}.xSearch label{flex:1;min-width:0;gap:7px;background:var(--ground);color:var(--muted);border:1px solid var(--rule);border-radius:10px;padding-left:12px}
 .xSearch input{flex:1;background:none;border:none;padding-left:2px;font-size:14px}
 .xIndex{min-width:0}
 .xRows{overflow:auto;max-height:max(320px,calc(var(--available) - 245px));scrollbar-width:thin}
 .xRow{display:block;text-align:left;position:relative;width:100%;padding:17px 32px 17px 13px;border-radius:0;border-bottom:1px solid var(--rule)}
 .xSearch select{width:clamp(96px,11cqw,148px)}.xRow>svg{position:absolute;right:9px;top:45%;color:var(--muted)}
 .xRow:hover,.xRow[aria-pressed=true]{border-radius:10px;background:var(--ground);box-shadow:inset 3px 0 var(--jade)}
 .xRow b{color:var(--pine);font-size:13px}
 .xRow strong,.xRow>small{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
 .xRow strong{margin:6px 0;font:600 calc(18px + var(--fd))/1.6 var(--serif)}
 .xRow>small{-webkit-line-clamp:1}
 .xEmpty{text-align:center;color:var(--muted);padding:60px 0}.xEmpty h2{font-size:18px;margin-top:14px}
 .xIntro,.xPaper,.xProof{padding:clamp(18px,2.3cqw,32px);background:var(--paper);border:1px solid var(--rule);border-radius:17px;box-shadow:0 3px 4px #18392404,0 12px 30px #123a2610}
 .xIntro{border-top:3px solid var(--goldline);margin-top:1px}
 .xIntro h2{margin:10px 0}.xIntro p{color:var(--shade);margin-bottom:16px}.xIntro>.soft{margin-top:15px}
 .xWay{gap:16px;border-top:1px solid var(--rule);padding:16px 0;color:var(--pine)}
 .xWay small,.xEditor small,.xPassage small,.xCopy b{display:block;margin-top:4px}
 .xWay small{color:var(--shade);line-height:1.7}
 .xRail{padding:6px 0}.xRail h2{margin:14px 0 19px}
 .xRail b,.xRail .xCheck{color:var(--pine)}
 .xParts{flex-wrap:wrap;gap:4px}
 .xParts button,.xRoute button{color:var(--shade);font-size:13px;white-space:nowrap;padding:6px 10px}
 .xParts button[aria-pressed=true],.xRoute button[aria-pressed=true],.xRoute select.chosen{color:var(--ground);background:var(--pine)}
 .xParts button:hover,.xRoute button:hover{box-shadow:inset 0 0 0 1px var(--pine)}
 .xExtract,.xPassage blockquote{margin:11px 0 10px;padding:2px 0 2px 15px;border-left:2px solid var(--jade);max-height:23vh;overflow:auto;scrollbar-width:thin}
 .xExtract{font:500 calc(17px + var(--fd))/1.9 var(--serif)}
 .xRule{border-top:1px solid var(--rule);margin:20px 0}
 .xPassage{margin-top:15px}.xPassage blockquote{border-color:var(--goldline);font:calc(16px + var(--fd))/1.85 var(--serif)}
 .xPassage mark{color:var(--ocher);background:var(--warm)}
 .xCheck{font-size:13px;gap:6px;cursor:pointer}.xCheck input{width:16px;height:16px;margin:0;accent-color:var(--pine)}
 .xRail .xCheck{margin-top:14px}
 .xPaper{border-top:3px solid var(--goldline);min-width:0;padding-block:19px}
 .xRoute{justify-content:flex-start;gap:6px}.xRoute b{font:600 21px var(--serif);margin-right:6px}
 .xRoute select{padding:6px;max-width:118px;background:var(--paper)}
 .xEditor{flex-wrap:wrap;justify-content:space-between;background:linear-gradient(105deg,var(--mist),var(--side));border-radius:12px;margin:16px 0;padding:12px 15px;color:var(--pine)}
 .xEditor small{color:var(--shade);font-size:12px}.xEditor .soft{background:var(--ground);color:var(--pine)}
 .xEditor p{flex-basis:100%;font-size:13px}.xField{margin:12px 0}.xField label{font-weight:550;font-size:13px;color:var(--shade)}.xField textarea{font-weight:400}
 @media(max-height:790px){
   .xCompose .xPaper{padding-block:14px}.xField{margin:8px 0}.xField textarea{height:62px;margin-top:3px;padding:6px 10px}
   .xEditor{margin:11px 0;padding:9px 13px}.xSend{margin-top:11px;padding-top:11px}.xOptions{margin:11px 0}
 }
 .xSuggest{align-items:start;font-size:13px;color:var(--pine);margin:7px 0;line-height:1.7;justify-content:space-between}
 .xSuggest .soft,.xSuggest button{padding:4px 10px;flex:none}
 .xOptions{font-size:13px;color:var(--shade);margin:15px 0}.xOptions input[type=date]{padding:5px 8px}
 .xSend{border-top:1px dashed var(--rule);margin-top:14px;padding-top:15px}
 .xDesk .go{font-size:14px;padding:10px 17px}
 .xCopy,.xTrace{padding:18px 0;border-block:1px solid var(--rule);margin:18px 0}
 .xCopy h3{font-size:17px;font-weight:600;margin:9px 0}
 .xCopy p,.xTrace p{margin-top:11px;font:calc(16px + var(--fd))/1.9 var(--serif)}
 .xCopy pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--side);font-size:13px;line-height:1.85;padding:13px;border-radius:10px}
 .xCopy summary{cursor:pointer;color:var(--pine)}
 .xHint{font-size:13px;background:var(--warm);color:var(--ocher);border-radius:9px;padding:10px 14px;margin:12px 0}
 .xState{padding:3px 10px;border-radius:7px;background:var(--side)}
 .xState.active{background:var(--warm);color:var(--ocher)}.xState.replied{background:var(--mist);color:var(--pine)}
 .xReceipt h2{margin-top:12px}.xReceipt h2 span{font-size:16px;color:var(--muted)}
 .xReceipt>.xLine+small{display:block;font-size:12px;margin:8px 0}
 .xTimeline{margin:16px 0 19px;justify-content:space-between;background:linear-gradient(var(--rule),var(--rule)) center/100% 1px no-repeat}
 .xTimeline span{background:var(--paper);gap:3px;font-size:12px;color:var(--muted);padding:0 5px}
 .xTimeline .done{font-weight:600;color:var(--pine)}
 .xReply{color:var(--pine);background:linear-gradient(115deg,var(--mist),var(--side));padding:16px 21px;border-radius:10px;border-left:3px solid var(--pine)}
 .xReply p{font:500 calc(18px + var(--fd))/1.8 var(--serif);margin:10px 0}
 .xReply small{color:var(--shade)}.xWithdraw{margin-top:10px}.xTrace textarea{margin:14px 0}
 .xProof{max-width:850px;margin:auto;line-height:1.9}.xProof p{font:calc(18px + var(--fd))/2 var(--serif)}
 .xDesk .danger{color:#ab553b}:host([data-theme=dark]) .xDesk .danger{color:#f7ae97}
 .xDirect{display:flex;justify-content:flex-end;padding:7px 0}
 @container book-surface (max-width:965px){
   .xGrid{gap:20px}.xHead>svg{display:none}.xHead nav button{padding:8px 10px}
   .xWrap{padding:15px}.xRoute button{padding:6px}.xRoute select{max-width:100px}.xRail select{max-width:52%}
 }
 @container book-surface (max-width:770px){
   .xGrid{grid-template-columns:minmax(0,1fr)}.xHead{min-height:65px;gap:9px;flex-wrap:wrap;padding:9px 14px}
   .xHead small{display:none}.xHead h1{font-size:19px}.xHead .link{font-size:12px}.xHead nav button{padding:6px 9px}
   .xRows{max-height:43vh;min-height:120px}.xMail .xRows{max-height:30vh}
   .xRow{padding-block:12px}.xRow strong{font-size:16px}.xParts button{padding:6px 9px}
   .xPassage blockquote,.xExtract{max-height:120px}.xIntro,.xPaper{padding:16px}.xDesk .xOptions label{max-width:100%}
   .xDesk .xTimeline{gap:2px}.xHead nav{gap:1px}.xDesk .xTimeline span{padding:0 2px}
 }
 @container book-surface (max-width:500px){
   .xHead nav{margin:0;width:100%}.xHead nav button{flex:1}.xHead h1{margin-left:11px}
   .xHead>svg{display:block;left:auto;right:10px;height:46px;top:-6px}.xWrap{padding:12px}
 }

 /* R15 · A small, closed reading room. */
 .readWays{display:flex;gap:7px;flex-wrap:wrap;margin:-6px 0 14px}
 .readWays button{flex:1;white-space:nowrap;background:var(--light);color:var(--pine);padding:8px;border:1px solid var(--rule);border-radius:10px}
 .readWays button:hover{background:var(--mist);border-color:var(--jade)}
 .lsGrid{width:min(94%,1120px);margin:clamp(12px,4vh,46px) auto;display:grid;grid-template-columns:minmax(0,1fr) minmax(310px,34%);gap:20px;align-items:start}
 .lsSheet,.lsPlayer{min-width:0;border:1px solid var(--rule);background:var(--paper);border-radius:18px;box-shadow:0 12px 28px #163d3010;overflow-wrap:anywhere}
 .lsSheet{padding:clamp(16px,3vw,40px)}
 .lsSheet>small{display:block;margin:7px 0 20px}
 .lsKeys button:disabled{opacity:.45;cursor:default}
 .lsLines{scrollbar-width:thin;scrollbar-color:var(--rule) transparent;max-height:calc(var(--available) - 266px);min-height:140px;overflow:auto;overscroll-behavior:contain;padding-right:7px}
 .lsLines section{border-top:1px solid var(--rule);padding:17px 0}
 .lsLines small{color:var(--pine);font-variant-numeric:tabular-nums}
 .lsLines p{font:500 calc(21px + var(--fd))/2 var(--serif);margin-top:9px;white-space:pre-wrap}
 .lsCue{display:inline;white-space:inherit;text-align:left;border-radius:4px;overflow-wrap:anywhere;max-width:100%;font:inherit}
 .lsCue:hover{background:var(--mist)}
 .lsCue[aria-pressed=true]{background:var(--warm);box-shadow:inset 0 -2px var(--goldline);color:var(--text)}
 .lsPlayer{display:grid;gap:14px;padding:20px;grid-template-columns:minmax(0,1fr)}
 .lsPlayer .gLine{justify-content:space-between}
 .lsCover{color:#fff7e5;background:radial-gradient(ellipse at 65% 110%,#31745e,transparent 70%),#123f39;border-radius:16px 16px 0 0;margin:-20px -20px 0;padding:20px 24px;font-size:13px}
 .lsCover b{font:700 19px var(--serif)}
 .lsWave{height:66px;display:flex;gap:1.25%;justify-content:center;align-items:center;margin:10px 0;color:#ffdc9b}
 .lsWave i{width:1.1%;background:linear-gradient(#96dbc1,#f9d796);border-radius:9px}
 .lsTrack{height:3px;border-radius:4px;background:#ffffff33;margin-bottom:10px}
 .lsTrack i{display:block;height:100%;background:#ffda97}
 .lsKeys{display:flex;gap:6px;justify-content:space-between;align-items:center}
 .lsPlayer .link{padding:5px 2px;font-size:calc(13px + var(--fd))}
 .lsOptions{display:grid;gap:12px;min-width:0}
 .lsOptions label{display:flex;align-items:center;gap:10px;font-size:13px;white-space:nowrap}
 .lsOptions select{min-width:0;flex:1;padding:7px;border-radius:8px;background:var(--light);border:1px solid var(--rule)}
 .lsOptions .gPills button{flex:1;padding:6px;--gTone:#1b5e49}
 .lsStatus{background:var(--side);color:var(--pine);padding:10px 12px;border-radius:10px;font-size:13px}
 @container book-surface (max-width:800px){
   .lsGrid{grid-template-columns:minmax(0,1fr);gap:10px;margin:10px auto}
   .lsLines{max-height:32vh;min-height:86px}
   .lsLines section{padding:8px 0}
   .lsSheet{padding:12px 16px}.lsSheet>small{margin:3px 0 9px}
   .lsLines p{font-size:calc(18px + var(--fd));line-height:1.85}
   .lsPlayer{gap:8px;padding:12px 16px}
   .lsCover{padding:10px 16px;margin:-12px -16px 0}
   .lsWave{display:none}.lsTrack{margin:6px 0}
   .lsCover b{font-size:16px}.lsDesk .libBar{justify-content:space-between;gap:6px}
 }

 .gEntry{width:100%;justify-content:flex-start;text-align:left;gap:12px;margin:0 0 16px;padding:11px 13px;
   background:linear-gradient(115deg,var(--mist),var(--light));color:var(--pine);border:1px solid var(--rule);border-radius:12px}
 .gEntry span{display:grid;flex:1}.gEntry small{font-size:calc(12px + var(--fd));color:var(--shade)}
 .gEntry:hover{border-color:var(--jade)}
 .gPage{width:min(94%,1250px);margin:18px auto 30px}
 .gTabs,.gPills,.gLimit,.gLine,.gSearch,.gHero{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
 .gTabs{display:grid;grid-template-columns:repeat(auto-fit,minmax(164px,1fr));margin-bottom:14px}
 .gTabs button{gap:14px;min-height:46px;border-radius:10px;border:1px solid var(--rule);background:var(--ground);color:var(--shade)}
 .gTabs button:hover{color:var(--pine);border-color:var(--jade)}
 .gTabs button[aria-pressed=true]{color:#fff9e8;background:var(--gTone);border-color:var(--gTone)}
 .gTabs button[aria-pressed=true] small{color:var(--gInk)}
 .gTabs b{font:700 calc(17px + var(--fd)) var(--serif)}
 .gTabs small{color:inherit}
 .gHero{isolation:isolate;position:relative;overflow:hidden;justify-content:space-between;
   border-radius:16px;padding:23px 3%;color:#fffcf2;background:var(--gTone)}
 .gHero>svg{height:100%;position:absolute;right:20%;top:0;z-index:-1;-webkit-mask-image:linear-gradient(90deg,transparent,#000 17% 86%,transparent);mask-image:linear-gradient(90deg,transparent,#000 17% 86%,transparent)}
 .gHero p{color:#e2f5ed;margin-top:6px}
 .gHero .soft{background:#fff8e7;border:0;color:var(--gTone);padding:12px 20px}
 .gLimit{margin:15px 0;color:var(--pine);font-size:calc(13px + var(--fd))}
 .gLimit small{margin-left:auto}.gPills{gap:6px}
 .gPills button{font-size:calc(13px + var(--fd));padding:5px 11px;border:1px solid var(--rule);background:var(--ground);color:var(--shade);border-radius:20px}
 .gPills button:hover{border-color:var(--pine)}
 .gPills button[aria-pressed=true]{background:var(--gTone);color:#fff8ec;border-color:var(--gTone)}
 .gSpread{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,5fr);gap:16px;align-items:start}
 .gPaper,.gNotes{min-width:0;background:var(--paper);border-radius:16px;border:1px solid var(--rule);padding:clamp(16px,2.2cqw,32px);
   box-shadow:0 5px 16px #0e291407,0 2px 3px #0e291404}
 .gNotes{background:var(--ground)}
 .gLine{justify-content:space-between;margin-bottom:16px}
 .gSearch{flex-wrap:nowrap}
 .gSearch input{border:1px solid var(--rule);border-radius:9px;padding:9px 12px;min-width:0;flex:1;background:var(--light);color:var(--text);font:inherit}
 .gSearch .soft{padding:8px 10px}
 .gText{margin-top:18px;border-top:1px solid var(--rule);padding-top:16px}
 .gText p,.gCite span{font:calc(17px + var(--fd))/1.95 var(--serif);white-space:pre-wrap}
 .gText p{margin-top:6px}.gLit small{color:var(--ocher)}
 .gDesk mark{background:var(--warm);color:var(--text);border-bottom:2px solid var(--goldline)}
 .gReview p,.gBlank p{color:var(--shade);line-height:1.9}
 .gModel{margin:15px 0;padding:14px;background:var(--mist);border-radius:10px;color:var(--pine)}
 .gReview summary{cursor:pointer;color:var(--pine)}.gReview pre{max-height:260px;overflow:auto;white-space:pre-wrap}
 .gReview .go{margin-top:20px}
 .gBlank{display:grid;gap:12px;text-align:center;justify-items:center;padding:30px 5%}
 .gBlank small{line-height:1.9;margin-top:12px}
 .gGlyph{display:grid;place-items:center;width:64px;height:64px;border-radius:50%;background:var(--mist);color:var(--pine);
   outline:1px dashed var(--goldline);outline-offset:6px;margin-bottom:12px}
 .gTree{display:grid;grid-template-columns:minmax(90px,1fr) minmax(0,2.6fr);align-items:center;margin:20px 0;gap:9px}
 .gRoot{display:grid;justify-items:center;gap:10px;text-align:center}
 .gRoot b{font:700 calc(21px + var(--fd)) var(--serif);color:var(--pine);background:var(--mist);border:1px solid var(--rule);
   border-radius:50%;width:94px;min-height:94px;display:grid;align-items:center;padding:12px;outline:1px dashed var(--goldline);outline-offset:5px}
 .gRoot .link{font-size:calc(12px + var(--fd))}
 .gBranches{position:relative}.gBranches:before{content:'';position:absolute;right:100%;top:50%;width:14px;border-top:1px solid var(--goldline)}
 .gBranch{position:relative;padding:12px 0 12px 22px}
 .gBranch:before,.gBranch:after{position:absolute;left:0;content:'';border-left:1px solid var(--goldline);top:0;bottom:0}
 .gBranch:first-child:before{top:50%}.gBranch:last-child:before{bottom:50%}
 .gBranch:after{top:50%;width:16px;height:0;border-top:1px solid var(--goldline)}
 .gBranch>div{display:flex;gap:8px;align-items:center;color:var(--ocher)}
 .gBranch button.soft{padding:5px 12px}
 .gCite{width:100%;text-align:left;justify-content:flex-start;align-items:baseline;gap:8px;padding:10px 13px;margin-top:10px;
   background:var(--light);border:1px solid var(--rule);border-radius:10px;color:var(--shade)}
 .gCite span{font-size:calc(15px + var(--fd));line-height:1.8;flex:1}
 .gCite small,.gCite svg{color:var(--ocher);flex:none}
 .gCite:hover,.gCite[aria-pressed=true]{background:var(--warm);border-color:var(--goldline)}
 .gFoot{text-align:center;margin-top:20px;font-size:calc(12px + var(--fd));color:var(--muted)}
 @container book-surface (max-width:880px){
   .gHero>svg{opacity:.25;right:0}.gSpread{grid-template-columns:minmax(0,1fr)}.gTabs{grid-template-columns:repeat(2,minmax(0,1fr))}
   .gPaper{max-height:42vh;overflow:auto}.gLimit small{margin-left:0}.gPage{margin-top:12px}
 }
 @container book-surface (max-width:540px){
   .gHero{padding:16px}.gTabs button{flex-direction:column;gap:4px;padding:8px}.gTree{grid-template-columns:1fr}
   .gBranches:before{display:none}.gBranch{padding-left:16px}.gBranch:after{width:10px}.gDesk .libBar{justify-content:space-between}
 }
 .gHelp{margin:14px 0 18px;font-size:calc(13px + var(--fd));color:var(--muted);line-height:1.8}
 .gEvent{margin-left:6px;position:relative;padding:0 0 22px 22px;border-left:1px solid var(--goldline)}
 .gEvent:last-child{padding-bottom:0}.gEvent .gLine{margin-bottom:5px}
 .gEvent:before{position:absolute;content:'';top:8px;left:-5px;background:var(--ocher);outline:1px solid var(--goldline);
   outline-offset:3px;width:9px;height:9px;border-radius:50%}
 .gEvent strong{color:var(--ocher);font:700 calc(18px + var(--fd)) var(--serif);letter-spacing:.03em}
 .gVariant{padding:12px 16px;margin-top:10px;background:var(--warm);border-radius:10px;color:var(--ocher)}
 .gVariant .gCite{margin-bottom:8px;background:var(--paper)}.gVariant small{color:var(--shade)}
 .gLoose{border-top:1px dashed var(--rule);font-weight:500;font-size:calc(14px + var(--fd));padding:14px 0;color:var(--muted)}
 .gTask{display:grid;gap:4px;margin:18px 0;color:var(--shade)}
 .gTask .gCite{margin-top:2px}.gTask .gCite span,.gVeil .gText p{font-family:ui-monospace,monospace;font-size:calc(15px + var(--fd))}
 .gTry{padding:16px;border-radius:12px;background:var(--mist);color:var(--pine)}
 .gTry label{font-weight:600}
 .gTry textarea{height:auto;min-height:74px;padding:10px 14px;line-height:1.7;margin:10px 0;color:var(--text)}
 .gStepper button{border-radius:7px;padding-inline:14px}
 .gNotes .gLine .soft[aria-pressed=true]{background:var(--mist);border-color:var(--jade)}
 .gVeil{background:linear-gradient(90deg,var(--rule) 1px,transparent 1px) 0 0/28px 28px,
  linear-gradient(0deg,var(--rule) 1px,transparent 1px) 0 0/28px 28px,var(--paper)}
 .gVeil h2{margin-top:12px}.gVeil .gText{background:var(--ground);border:1px solid var(--rule);padding:16px;border-radius:12px}
 .gDiptych{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px;margin:20px 0;background:var(--rule);border-radius:12px;overflow:hidden;border:1px solid var(--rule)}
 .gDiptych>section{padding:18px;background:linear-gradient(100deg,var(--paper) 85%,var(--light))}
 .gDiptych>section+section{background:linear-gradient(80deg,var(--light),var(--paper) 15%)}
 .gDiptych p{font:calc(19px + var(--fd))/2 var(--serif);white-space:pre-wrap;letter-spacing:.04em}
 .gDiptych .gLine{border-bottom:1px solid var(--goldline);padding-bottom:10px}
 .gDiptych .link{font-size:13px}
 .gEcho{padding:18px 22px;border-radius:0 10px 10px 0;border-left:3px solid var(--goldline);background:var(--warm)}
 .gEcho small{color:var(--ocher)}.gEcho h3{font:700 calc(20px + var(--fd)) var(--serif);margin:6px 0}
 .gEcho p{line-height:1.9;color:var(--shade)}
 @container book-surface (min-width:881px){.gVerse{grid-template-columns:minmax(0,1fr) minmax(0,1.9fr)}}
 @container book-surface (max-width:500px){.gDiptych{grid-template-columns:1fr}}
 .rpDesk .gHero>svg{right:18%;width:auto}
 .rpDesk .gHero>div{max-width:58%;overflow-wrap:anywhere}
 .rpDesk .gPaper{position:sticky;top:12px;max-height:calc(var(--available) - 96px);overflow:auto;scrollbar-width:thin;scrollbar-color:var(--rule) transparent}
 .rpDesk .gNotes,.rpDesk .gPaper{overflow-wrap:anywhere}
 .rpDesk .gLine{gap:8px;margin-bottom:10px}
 .rpDesk .gText .gLine{margin:10px 0 0}
 .rpDesk .gLit{border-color:var(--goldline)}
 .rpDesk textarea{background:var(--light);padding:14px;margin:16px 0;width:100%;resize:vertical;line-height:1.7;border:1px solid var(--rule);border-radius:10px}
 .rpDesk textarea:focus{outline:2px solid var(--jade)}
 .rpMetrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:14px 0}
 .rpMetrics strong{font:600 22px Georgia;display:block;margin:5px 0}
 .rpMetrics i{display:block;border-radius:3px;height:4px;background:var(--rule);overflow:hidden}
 .rpMetrics b{display:block;height:100%;background:var(--jade)}
 .rpQuestion{font:600 calc(17px + var(--fd))/1.7 var(--serif);color:var(--pine);padding-bottom:14px;margin-bottom:18px;border-bottom:1px solid var(--rule)}
 .rpClaim{margin:20px 0 14px}.rpClaim h2{margin:6px 0;font-size:calc(19px + var(--fd))}
 .rpClaim p,.rpRest p,.rpAsk{line-height:1.83;color:var(--shade)}
 .rpCite{display:grid;width:100%;justify-content:stretch;gap:4px;text-align:left;padding:11px 16px;margin:9px 0;background:var(--side);border:1px solid transparent;border-left:3px solid var(--jade)}
 .rpCite small{color:var(--pine);font-size:12px}
 .rpCite span{font:500 calc(17px + var(--fd))/1.75 var(--serif);white-space:pre-wrap}
 .rpLimit{background:var(--warm);border-left-color:var(--goldline)}
 .rpLimit small{color:var(--ocher)}
 .rpCite:hover,.rpCite[aria-pressed=true]{border-color:var(--jade)}
 .rpAsk{margin:14px 0}.rpAsk svg{color:var(--pine)}
 .rpRest{display:grid;gap:10px;margin-top:20px;padding-top:18px;border-top:1px solid var(--rule)}
 .rpDesk .gPills button:disabled{opacity:.5;cursor:default}
 @container book-surface (max-width:880px){
   .rpDesk .gPaper{position:static;max-height:40vh}
   .rpDesk .gHero>div{max-width:100%}
   .rpDesk .gHero>svg{right:0}
   .rpDesk .libBar{gap:6px}
 }

 .readWays .rhLink{flex-basis:100%;padding:5px 10px;justify-content:space-between;border:0;background:none;font-size:13px}
 .rhList{max-width:920px}
 .rqAgain{padding:clamp(14px,2cqw,24px);border-radius:15px;background:linear-gradient(135deg,var(--mist),var(--light) 68%);border:1px solid var(--rule);margin:18px 0;scroll-margin:16px}
 .rqAgain b,.rqAgain h3{color:var(--pine)}
 .rqAgain h3{font:600 calc(19px + var(--fd))/1.6 var(--serif);margin:8px 0}
 .rqAgain .gLine{margin-bottom:0}
 .rqAgain .gLine:last-child{margin-top:14px}
 .rqAgain p,.rqLine div{line-height:1.8;color:var(--shade);margin:10px 0;font-size:calc(14px + var(--fd))}
 .rqAgain details{margin-top:16px}
 .rqLine{display:block;text-align:left;width:100%;background:var(--paper);color:var(--text);border:1px solid var(--rule);border-radius:10px;padding:13px 16px;margin:10px 0;overflow-wrap:anywhere}
 .rqLine span,.rqLine p{display:block;margin:5px 0;white-space:pre-wrap;color:var(--text);font:calc(16px + var(--fd))/1.8 var(--serif)}
 .rqLine div{margin-bottom:0}
 .rqLine small{color:var(--pine)}
 button.rqLine:hover{border-color:var(--jade)}
 .rqLine.rqNew{border-left:3px solid var(--goldline)}
 .rqAdded{border-top:1px solid var(--rule);padding-top:16px;margin-top:14px}
 .rqAdded h3{color:var(--pine);font:600 calc(17px + var(--fd)) var(--serif);margin-bottom:4px}
 .rqChoice button:hover{background:var(--mist);color:var(--pine)}
 .rqArchive{margin-top:10px;padding-top:9px;border-top:1px solid var(--rule)}
 .rqOrigin{display:flex;align-items:center;justify-content:center;gap:8px;padding:10px;background:var(--mist);color:var(--pine);font-weight:600}
 .rqLaunch{display:flex;align-items:center;justify-content:center;gap:6px;margin:16px 0;width:100%}
 .rqFind{margin:20px 0;padding:16px;background:var(--light);border:1px solid var(--rule);border-radius:14px;scroll-margin:16px}
 .rqFind h3{font:600 calc(17px + var(--fd)) var(--serif);color:var(--pine)}
 .rqFind .gLine{margin:0 0 6px}
 .rqFind .gSearch{margin:14px 0 10px}
 .rqFind .rqSeed{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
 .rqHits:not(:empty){margin-top:14px}
 .rqHit{padding:14px 0 8px;border-top:1px solid var(--rule);margin-top:10px}
 .rqHit p{font:calc(17px + var(--fd))/1.9 var(--serif);margin:7px 0 12px;white-space:pre-wrap}
 .rqHit mark{color:var(--ocher);background:var(--warm);border-bottom:2px solid var(--goldline)}
 .rqHead{display:flex;align-items:center;gap:12px;justify-content:space-between;flex-wrap:wrap;margin:20px 0}
 .rhList .rqHead button{padding:8px 16px}
 .rqItem p{color:var(--shade);margin-bottom:12px;line-height:1.8}
 .rhItem>div,.rqItem p{min-width:0;overflow-wrap:anywhere}
 .rqItem>div{border-left:3px solid var(--goldline);padding-left:16px}
 .rhList>.gLine{margin:20px 4px}
 .rpDesk .rhList .gHero>svg{right:16%;opacity:.72}
 .rhItem{display:flex;justify-content:space-between;text-align:left;width:100%;gap:16px;padding:22px clamp(16px,3vw,32px);
   background:linear-gradient(115deg,var(--paper),var(--ground));border:1px solid var(--rule);border-radius:16px;
   box-shadow:0 6px 20px #0e291409;margin-bottom:14px;color:var(--pine)}
 .rhItem:hover{border-color:var(--jade)}
 .rhItem h2{color:var(--text);margin:8px 0 14px;overflow-wrap:anywhere;font-size:calc(19px + var(--fd))}
 .rhBadges{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
 .rhBadges span{padding:4px 11px;color:var(--pine);background:var(--mist);border-radius:18px;font-size:13px}
 .rhBadges .rhGold{color:var(--ocher);background:var(--warm)}
 .rhEdit{border-top:1px solid var(--rule);margin:16px 0;padding-top:16px}
 .rhEdit label{color:var(--pine);font-weight:600}
 .rpDesk .rhEdit textarea{display:block;margin:10px 0 6px;background:var(--paper);padding:12px}
 .rhEdit .gLine{margin:12px 0 0}
 .rhEdit button:disabled,.rhHistory button:disabled{cursor:default;opacity:.48}
 .rhHistory select{padding:8px 12px;max-width:100%;border-radius:8px;border:1px solid var(--rule);background:var(--light)}
 .rhInfo{font-size:13px;line-height:1.8;color:var(--shade);margin:14px 0}
 .rhDiff{border-top:1px solid var(--rule);padding:15px 0}
 .rhDiff h3{font:600 calc(17px + var(--fd))/1.6 var(--serif);margin:6px 0 10px}
 .rhCompare{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:10px}
 .rhCompare section{padding:12px 14px;border-radius:10px;background:var(--warm)}
 .rhCompare section:last-child{background:var(--mist)}
 .rhCompare b{display:block;margin:5px 0;color:var(--pine)}
 .rhCompare p{white-space:pre-wrap;line-height:1.8;overflow-wrap:anywhere}
 .rhDiff .link{margin-top:8px;font-size:13px}
 .rpDesk .gHero .rhActions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
 .rpDesk .gHero .rhActions .soft{padding:8px 13px}
 .rpDesk .gHero>svg{pointer-events:none}
 @container book-surface (max-width:660px){
   .rpDesk .rhList .gHero>svg{opacity:.24;right:8%}
   .rhList .rhItem{gap:8px}
 }
 @media(prefers-reduced-motion:reduce){button{transition:none}}

 /* Inherit the shell vocabulary without touching book typography, annotation
    rectangles, PDF page scaling or the existing container breakpoints. */
 :host([data-ui=lanhuan]){
   --ground:var(--lh-bg);--paper:var(--lh-panel);--side:var(--lh-rail);
   --text:var(--lh-text);--shade:var(--lh-body);--muted:var(--lh-dim);--rule:var(--lh-rule);
   --pine:var(--lh-active);--jade:var(--lh-primary);--mist:var(--lh-selected);
   --light:var(--lh-field);--warm:var(--cream);--ocher:var(--lh-warm);--bloom:var(--lh-layer);--dot:var(--lh-line)
 }
 :host([data-ui=lanhuan]) :is(.welcome,.libBar,.libRow,.pageTools,.refine,.bar,.pdfBar,.welcomeActions,.libTools){
   font:var(--lh-control);letter-spacing:0
 }
 :host([data-ui=lanhuan]) .welcome{
   padding:var(--lh-gutter);background:radial-gradient(ellipse at 68% 55%,#64beff1f,transparent 69%),var(--lh-bg)
 }
 :host([data-ui=lanhuan]) :is(.hero,.seaHero,.libArt,.aiPlate,.atlasBanner){
   border-radius:var(--lh-radius);color:#eff6fc;
   background:radial-gradient(ellipse at 80% 62%,#215274,transparent 54%),linear-gradient(115deg,#111f32,#0d2035)
 }
 :host([data-ui=lanhuan]) .hero{padding:clamp(26px,5.2cqw,66px);min-height:clamp(310px,54dvh,480px)}
 :host([data-ui=lanhuan]) .hero>svg{color:#9dd8fa;filter:drop-shadow(0 0 14px #478bec55)}
 :host([data-ui=lanhuan]) :is(.hero,.seaHero,.libArt) h1{
   font:530 calc(clamp(24px,2.65cqw,34px) + var(--fd))/1.4 var(--lh-font);letter-spacing:.015em;margin:15px 0 12px
 }
 :host([data-ui=lanhuan]) :is(.hero,.seaHero,.libArt,.aiPlate) :is(.where,.brand){font:var(--lh-heading);color:#9ee4d9}
 :host([data-ui=lanhuan]) :is(.hero,.seaHero,.libArt) p{font:var(--lh-copy);color:#c3d7e9}
 :host([data-ui=lanhuan]) :is(.hero,.seaHero) button.soft{
   background:#d0e7ff10;color:#ebf6ff;border:1px solid #b1cde437;
   font:var(--lh-control);border-radius:20px;padding:6px 14px;min-height:36px
 }
 :host([data-ui=lanhuan]) :is(.welcomeActions,.seaHero>div) button.soft:first-of-type{background:#aee4ff;color:#0a2432}
 :host([data-ui=lanhuan]) .welcomeActions{gap:8px}
 :host([data-ui=lanhuan]) .welcomeActions ::slotted(button){
   font:var(--lh-control)!important;padding:6px 12px!important;min-height:34px!important;border-radius:20px!important
 }
 :host([data-skin=orbit]) :is(.hero,.seaHero,.libArt,.aiPlate,.atlasBanner){
   border:1px solid #63dfff54;
   background:radial-gradient(ellipse at 78% 54%,#0a526a,transparent 55%),linear-gradient(120deg,#0b203b,#030e22)
 }
 :host([data-skin=orbit]) .desk>.bar,:host([data-skin=orbit]) .libBar{background:var(--orb-console)}
 :host([data-skin=orbit]) .desk>.bar button,:host([data-skin=orbit]) .libBar button{border-radius:7px}
 :host([data-ui=lanhuan]) .welcome .foot{font:var(--lh-minor);color:var(--lh-dim)}
 :host([data-ui=lanhuan]) :is(.libBar,.desk>.bar){background:var(--lh-bg);border-color:var(--lh-rule);gap:8px}
 :host([data-ui=lanhuan]) .libBar{min-height:var(--lh-toolbar);padding:8px var(--lh-gutter);flex-wrap:wrap}
 :host([data-ui=lanhuan]) :is(.libBar strong,.bar strong,.libRow h2,.libItem .itemText h2,.atlasBanner h2){font:var(--lh-heading)}
 :host([data-ui=lanhuan]) :is(.libBar,.bar,.pdfBar,.libTools,.epubDesk,.mentor,.switch) button{
   border-radius:18px;font-family:var(--lh-font);transition:background-color var(--lh-speed),border-color var(--lh-speed)
 }
 :host([data-ui=lanhuan]) :is(.bar .tabs,.switch){border-radius:19px;background:var(--lh-field)}
 :host([data-ui=lanhuan]) :is(.libBar,.bar,.pdfBar,.switch) button[aria-pressed=true],
 :host([data-ui=lanhuan]) .lib .libTools button.soft{background:var(--lh-selected);color:var(--lh-primary)}
 :host([data-ui=lanhuan]) :is(.libBar,.bar,.pdfBar,.libTools) button.link:hover{background:var(--lh-hover);color:var(--lh-primary)}
 :host([data-ui=lanhuan]) .lib .stacks{width:100%;max-width:1480px;padding:var(--lh-gutter);margin:auto}
 :host([data-ui=lanhuan]) .lib .seaHero{padding:clamp(20px,3cqw,44px);margin-bottom:var(--lh-gutter)}
 :host([data-ui=lanhuan]) .lib .refine{gap:9px;margin-block:12px}
 :host([data-ui=lanhuan]) .lib .refine label{background:var(--lh-field);border:1px solid var(--lh-line);border-radius:10px}
 :host([data-ui=lanhuan]) .lib .refine label input{background:transparent;box-shadow:none;border:0}
 :host([data-ui=lanhuan]) .lib .refine label:focus-within{border-color:var(--lh-primary)}
 :host([data-ui=lanhuan]) .lib .jackets{gap:var(--lh-gap)}
 :host([data-ui=lanhuan]) .lib .jackets .libItem{
   border:1px solid var(--lh-line);border-radius:var(--lh-radius);background:var(--lh-surface);
   box-shadow:var(--lh-shadow);padding:var(--lh-inset)
 }
 :host([data-ui=lanhuan]) .lib .jackets .libItem:hover{border-color:var(--lh-primary)}
 :host([data-ui=lanhuan]) .lib .libTools{gap:8px;flex-wrap:wrap}
 :host([data-ui=lanhuan]) :is(.libTools button,.libItem .itemText small,.pdfCaption){font:var(--lh-minor)}
 :host([data-ui=lanhuan]) .libTools button.soft{min-height:30px;padding:5px 10px}
 :host([data-ui=lanhuan]) .desk :is(.left,.right){background:var(--lh-surface)}
 :host([data-ui=lanhuan]) :is(.epubDesk,.mentor,.inkPanel) textarea{
   background:var(--lh-field);border-color:var(--lh-line);border-radius:var(--lh-radius);color:var(--lh-body)
 }
 :host([data-ui=lanhuan]) .pdfBar{background:var(--lh-rail);border-color:var(--lh-rule)}
 :host([data-ui=lanhuan]) .pdfBar button{color:var(--lh-body)}
 :host([data-ui=lanhuan]) :is(button,input,textarea,select):focus-visible{outline:2px solid var(--lh-primary);outline-offset:-2px}
 @container book-surface (max-width:850px){
   :host([data-ui=lanhuan]) .libBar{gap:4px;padding:7px 10px}
   :host([data-ui=lanhuan]) .libBar button.soft{padding:4px 8px;font-size:var(--fs-12)}
   :host([data-ui=lanhuan]) .hero>svg{opacity:.32}
 }
 `
 return {mount}
})()
document.addEventListener('DOMContentLoaded',()=>{
 if(!BookDesk.available())BookDesk.register(ctx=>BookReader.mount({...ctx,request:api,
   collectReading:typeof Knowledge!=='undefined'?Knowledge.collectReading:null}))
},{once:true})
