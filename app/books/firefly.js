'use strict'
// Local presentation for the existing reader. Persist only numeric typesetting preferences.
function FireflyBooks({btn,icon,escape,repeat,pressed,formats,material}){
 const meter=(n)=>`<span class="ff-meter"><i style="width:${n}%"></i></span>`
 const percent=(t,p)=>p?Math.min(100,Math.round(100*p.position/t.paragraphCount)):0
 const place=(t,p)=>t.format==='pdf'?'第 '+p.ordinal+' 页':'第 '+Number(p.anchor.chapter.slice(1))+' 节 · 第 '+p.ordinal+' 段'
 // Two fans of pages sketched in the same orbit as the desktop avatar.
 function sky(){
   const wing=`<g fill="none" stroke="url(#ffInk)">
     ${repeat(29,i=>`<path d="M0 0 C38 ${i*1.1-70} 111 ${i*1.35-82} ${172+i*.82} ${i*1.8-88}
       L${211+i*.93} ${i*1.6-36} Q94 ${i*1.4-49} 0 37Z" opacity="${i===0?.93:.18+i*.012}" stroke-width="${i%7===0?1.4:.64}"/>`)}
     <path d="M0 40 Q96 4 237 12 L255 20 Q135 12 0 49" stroke-width="2"/>
   </g>`
   return `<svg class="ff-sky" aria-hidden="true" viewBox="0 0 660 240" fill="none">
    <defs><linearGradient id="ffInk" x1="0%" x2="95%" y1="80%" y2="0%"><stop stop-color="#eaffff"/><stop offset=".5" stop-color="#54f3e7"/><stop offset="1" stop-color="#518fff"/></linearGradient>
    <radialGradient id="ffHaze"><stop stop-color="#90fffb" stop-opacity=".82"/><stop offset=".32" stop-color="#17ceea" stop-opacity=".21"/><stop offset="1" stop-color="#0672dc" stop-opacity="0"/></radialGradient></defs>
    <g transform="translate(336 150)">
     <ellipse rx="312" ry="123" fill="url(#ffHaze)"/>
     <g stroke="#77e2ff" stroke-width=".65"><ellipse rx="310" ry="59" transform="rotate(-9)" opacity=".39"/>
       <ellipse rx="265" ry="87" transform="rotate(12)" stroke-dasharray="1 6" opacity=".63"/>
       <ellipse cy="49" rx="147" ry="18" opacity=".3"/><ellipse cy="49" rx="119" ry="12" opacity=".32"/></g>
     ${wing}<g transform="scale(-1 1)">${wing}</g>
     <path d="M0 0V37" stroke="#d2fffa" stroke-width="3"/>
     <g fill="#d6ffff">${repeat(165,i=>`<circle cx="${Math.round(Math.sin(i*21)*((i*43)%295))}" cy="${(i*79%215)-143}" r="${i%11===0?1.3:.65}" opacity="${.18+i%8*.1}"/>`)}</g>
     ${[[0,-73,1],[-88,-113,.39],[93,-69,.38],[226,-88,.6],[-250,-8,.38],[174,34,.33]].map(([x,y,z])=>`<g transform="translate(${x} ${y}) scale(${z})"><circle r="74" fill="url(#ffHaze)"/><path d="M0-28Q2-2 20 0Q2 2 0 28Q-2 2-20 0Q-2-2 0-28" fill="#dffffc"/></g>`).join('')}
    </g></svg>`
 }
 const palette=[['#123342','#206671','#b4ffec'],['#24213f','#494580','#f0d5ff'],['#1d2834','#90583f','#ffdfa4'],
   ['#161f41','#285d8c','#b1e5ff'],['#0e3436','#427458','#ecf5b0'],['#391f35','#994b61','#ffd0be']]
 const coverSeed=text=>Array.from(text).reduce((a,c)=>(a*31+c.codePointAt(0))>>>0,7)
 function binding(t){
   const seed=coverSeed(t.title)
   const design=(seed>>>8)%palette.length
   // Keep the same jacket in the shelf, search results and chapter rail, regardless of sort order.
   const alternate=coverSeed([t.title,t.author,t.edition].join('/'))>>>31
   const [dark,light,ink]=palette[[1,2,4,3,5,0][(design+alternate)%palette.length]]
   const x=28+seed%53
   const print=()=>{
     if(design===2)return repeat(15,i=>`<path transform="rotate(${i*24} 64 51)" d="M64 51 Q31 37 64 6 Q97 37 64 51" stroke="currentColor" stroke-width=".47" opacity=".82"/>`)
     if(design===1)return repeat(34,i=>`<path d="M-2 ${54+i}C34 ${81-i} 32 ${i*2-36} 66 ${34+i*1.75} S96 ${20+i} 124 ${24+i*1.5}" stroke="currentColor" stroke-width=".6" opacity=".85"/>`)
     if(design===0)return `<circle cx="61" cy="47" r="16" fill="currentColor"/>`+
       repeat(18,i=>`<ellipse transform="rotate(${i*7-91} 61 47)" cx="61" cy="47" rx="52" ry="20" stroke="currentColor" stroke-width=".45"/><circle cx="${(i*13)%115}" cy="${i*31%92}" r=".8" fill="currentColor"/>`)
     if(design===4&&alternate)return `<circle cx="${x}" cy="27" r="12" fill="currentColor"/>
       <path d="M0 27H120 M0 33H120" stroke="currentColor" stroke-width=".45"/>
       ${repeat(20,i=>`<path d="M0 ${37+i*3} Q28 ${48+i} 61 ${40+i*2.3} T120 ${43+i*3}" stroke="currentColor" stroke-width=".6" opacity=".78"/>`)}
       <path d="M23 94 39 40H42L35 94M86 94 81 40H84L99 94" fill="currentColor" opacity=".72"/>`
     if(design===4)return `<circle cx="${x}" cy="25" r="13" fill="currentColor"/>`+
       repeat(27,i=>`<path d="M0 ${57+i*2}l30 -24 10 8 36 -26 24 36 20 -16" stroke="currentColor" opacity=".82" stroke-width=".56"/>`)
     return `
       <circle cx="${x}" cy="34" r="14" fill="currentColor" opacity=".93"/>
       <circle cx="${x}" cy="34" r="21" stroke="currentColor" opacity=".64" stroke-width=".45"/>
       ${repeat(26,i=>`<path d="M-5 ${43+i*2} Q25 ${seed%40+i*3} 57 ${52+i*1.8} T126 ${22+i*2.9}" stroke="currentColor" stroke-width=".58" opacity="${.46+i*.018}"/>`)}`
   }
   return `<div class="ff-book" style="--f1:${dark};--f2:${light};--ink:${ink}">
     <small>${escape(formats[t.format])}</small>
     <strong>${escape(t.title)}</strong>
     <svg aria-hidden="true" viewBox="0 0 120 94" fill="none">
       <g transform="${alternate?'translate(120 0) scale(-1 1)':'scale(1)'}">${print()}</g>
     </svg>
   </div>`
 }
 function cards(l,items){
   if(!l.items.length)return ''
   if(!items.length)return `<div class="ff-none">${icon('book',24)}${l.archive&&!l.items.some(i=>i.archived)?'尚无归档书籍':'当前筛选下没有书籍'}
     ${btn('resetShelf','清除筛选','link')}</div>`
   return `<div class="${l.filters.grid?'ff-grid':'ff-rows'}">${items.map(({item:t,i,pos})=>{
     const n=percent(t,pos),info=material(t),art=binding(t)
     const meta=`<div class="ff-meta"><h2 title="${escape(t.title)}">${escape(t.title)}</h2><p title="${info}">${info}</p>
       <div>${meter(n)}<span>${pos?n+'%':'未读'}</span></div></div>`
     return `<div class="ff-item">${t.archived?'<div class="ff-open">'+art+meta+'</div>':btn('open-'+i,art+meta,'ff-open',(pos?'继续阅读 ':'打开 ')+escape(t.title))}
       <div class="ff-tools">${t.archived?btn('restore-'+i,'恢复在读')+btn('remove-'+i,'删除…','danger'):
         btn('edition-'+i,'添加版本')+btn('archive-'+i,'归档')}</div></div>`
   }).join('')}</div>`
 }
 function shelf(l,books,pending,failure){
   const f=l.filters,live=l.items.filter(t=>!t.archived),reading=live.filter(t=>l.positions[t.version])
   const last=reading.sort((a,b)=>l.positions[b.version].updated-l.positions[a.version].updated)[0]
   const pos=last&&l.positions[last.version],n=last&&percent(last,pos)
   const tab=(key,text,count)=>btn(key,text+'<span>'+count+'</span>','','',pressed(l.archive?key==='archived':(f.state||'active')===key))
   const sample=btn('example','文本样本')+btn('epubExample','图文 EPUB')+btn('pdfExample','PDF 样本')
   return `<div class="desk lib ff-study">
    <header class="ff-nav"><h1>${icon('book',22)} 我的书房</h1>
     ${btn('journal',icon('note',16)+'研读成果')+btn('routes',icon('map',16)+'多书共读')+btn('dispatch',icon('mail',16)+'协作箱')+
       btn('backups',icon('shield',16)+'备份与恢复')+btn('add','＋ 添加材料','ff-primary')}
    </header>
    ${failure?'<div class="alert" role="alert">'+escape(failure)+btn('retryShelf','重新加载','link')+'</div>':''}
    ${pending?'<div class="libProgress" role="status">正在核对本机书库…</div>':''}
    <div class="libBody"><div class="stacks">
     ${l.archive?'':`<section class="ff-hero">${sky()}<div>
       <small>${icon('star',16)}${last?'上次读到':'流萤伴读'}</small>
       <h2>${last?escape(last.title):live.length?'从书架选一本书':'从一页书开始'}</h2>
       ${last?`<p>${place(last,pos)}　·　${escape(last.edition)}</p><div class="ff-position">${meter(n)}${n}%</div>`:
         `<p>${live.length?'选段提问，随时回到引用的原文。':'书库试用限合成材料。可以先试读一份样本。'}</p>`}
       ${last?btn('open-'+l.items.indexOf(last),'继续阅读 '+icon('forward',16),'ff-primary'):live.length?
         btn('open-'+l.items.indexOf(live[0]),'打开最新一本 '+icon('forward',16),'ff-primary'):btn('add','＋ 添加阅读材料','ff-primary')}
       ${l.dueCount?btn('jToday','今日回想 · '+l.dueCount+' '+icon('arrow',15)):''}
     </div></section>`}
     ${l.items.length?`<div class="ff-filter"><div class="ff-tabs">
       ${tab('active','全部',live.length)+tab('started','阅读中',reading.length)+tab('new','未读',live.length-reading.length)+tab('archived','归档',l.items.length-live.length)}
       </div><label>${icon('search',16)}<input data-field="catalogQuery" type="search" maxlength="100" placeholder="书名、作者或版本" aria-label="搜索书目" value="${escape(f.term)}"></label>
       <select data-filter="format" aria-label="材料类型"><option value="">全部类型</option>${Object.entries(formats).map(([k,v])=>`<option value="${k}" ${k===f.format?'selected':''}>${v}</option>`).join('')}</select>
       <select data-filter="order" aria-label="书库排序"><option value="recent">最近阅读</option><option value="new" ${f.order==='new'?'selected':''}>最近添加</option></select>
       <div class="ff-view">${btn('jackets',icon('board',17),'','封面视图',pressed(f.grid))+btn('rows',icon('list',17),'','列表视图',pressed(!f.grid))}</div>
     </div>`:''}
     <div class="shelfEntries">${books}</div>
     <footer>${icon('shield',16)}<span>${l.practice?'练习区':'正式区'} · 本机书库仅限合成材料</span>${sample}
       ${btn('exitLibrary',l.practice?'共读练习':'共读导览')+btn('board','组件画布')}</footer>
    </div></div></div>`
 }
 const typeKey='symbio.helix.typesetting.v1'
 function typography(){
   try{
     const {size,face,measure,leading,paper}=JSON.parse(localStorage.getItem(typeKey))
     if(Number.isInteger(size)&&size>=15&&size<=30&&[face,measure,leading,paper].every(n=>[0,1,2].includes(n)))
       return {size,face,measure,leading,paper}
   }catch{}
   return {}
 }
 function rememberType({size,face,measure,leading,paper=0}){
   try{localStorage.setItem(typeKey,JSON.stringify({size,face,measure,leading,paper}))}catch{}
 }
 function contents(l,picker,selected){
   const b=l.read.book,t=b.item
   const counts=new Map()
   for(const m of b.marks)counts.set(m.chapter,(counts.get(m.chapter)||0)+1)
   return `<aside class="left indexPane ff-toc" aria-label="书籍目录">
     <div class="ff-volume">${binding(t)}<div><h2>${escape(t.title)}</h2><p>${escape(t.author||formats[t.format])}</p><small>${escape(t.edition)}</small></div></div>
     ${picker}
     <div class="chapters"><div class="libRow"><b>目录</b><small>${b.contents.length} 节</small></div>
     ${b.contents.length>6?`<label class="ff-find">${icon('search',15)}<input data-field="sectionQuery" type="search" aria-label="筛选章节" placeholder="查找章节"></label><small hidden class="ff-miss">没有匹配的章节</small>`:''}
     ${b.contents.map((c,i)=>{
       const current=b.chapter===c.chapter,n=counts.get(c.chapter)
       return btn('section-'+i,`<small>${String(i+1).padStart(2,'0')}</small><span>${escape(c.heading)}</span>
         ${selected.has(c.chapter)?icon('star',14):n?`<em title="${n} 条摘记">${icon('note',12)}${n}</em>`:''}`,
         'chapter'+(current?' current':''),'',pressed(current))
     }).join('')}</div></aside>`
 }
 function filterContents(root,value){
   const term=value.trim().toLocaleLowerCase()
   let hits=0
   for(const b of root.querySelectorAll('.ff-toc .chapter')){
     b.hidden=!b.querySelector('span').textContent.toLocaleLowerCase().includes(term)
     if(!b.hidden)hits++
   }
   root.querySelector('.ff-miss').hidden=hits>0
 }
 const questions=[
   ['梳理脉络','请按选文的顺序梳理主要观点与联系，标注每一处依据，不推测未选中的内容。'],
   ['解读选段','用通俗的话解释选段中的关键概念，区分作者原意与可能的推断。'],
   ['寻找反例','哪些条件一旦变化，选段中的判断就不再成立？请把假设与原文依据分开。']
 ]
 function guide(w,rows,chars,more,ref){
   const pdf=w.book.item.format==='pdf',across=pdf||w.book.item.format==='epub'
   const indirect=w.book.item.format==='retelling'
   return `<section class="inkPanel ff-guide" aria-label="流萤伴读">
     <header><span>${icon('star',20)} 流萤伴读</span>${btn('fullText',icon('search',16)+' 全书查找','link')}</header>
     <div class="ff-corpus">
       <div class="libRow"><b>本轮选文</b><small>${rows.length} / 6 ${pdf?'页':'段'} · ${chars} 字</small></div>
       ${rows.map((p,i)=>`<div class="ff-fragment">
         ${btn(across?'evidence-'+i:'line-'+p.ordinal,'<small>'+ref(p)+'</small><span>'+escape(p.text)+'</span>','')}
         ${btn(across?'unpick-'+i:'mark-'+p.ordinal,icon('close',13),'pane','移除'+ref(p))}</div>`).join('')}
       ${rows.length?'':`<p>${pdf?'拖选原页文字加入共读，每页可选一处。':'点段号加入原文，或划选一句话提问。'}</p>`}
       ${w.suggested&&rows.length?'<p>'+escape(w.suggested)+'</p>':''}
       <div class="ff-picks">
        ${pdf?'':btn('ffSection',icon('book',15)+' 本节选材','link')}
        ${!rows.length&&across?btn('suggest',icon('map',15)+(pdf?' 推荐跨页选文':' 推荐跨章选文'),'link'):''}
        ${rows.length?btn('ffClear','清空选文','link'):''}
       </div>
     </div>
     <div class="questions">
       <label for="readerQuestion">${indirect?'这段转述还需要核对什么？':'想读懂什么？'}</label>
       ${indirect?'':`<div class="ff-prompts">${questions.map(([label,text],i)=>btn('ffPreset-'+i,label,'','',pressed(w.question===text))).join('')}</div>`}
       <textarea id="readerQuestion" rows="3" maxlength="160" data-field="question" placeholder="围绕选文提问…">${escape(w.question)}</textarea>
       ${across?'':`<div class="libRow">${btn('ideas','换个问题','link')+btn('findText',icon('search',14)+' 本节找线索','link')}</div>`}
       ${w.findMessage?'<div class="foundLines"><p>'+escape(w.findMessage)+'</p>'+w.hits.map(h=>btn('line-'+h.ordinal,'第 '+h.ordinal+' 段 · '+escape(h.word),'link found')).join('')+'</div>':''}
       ${btn('localPreview',icon('star',17)+(indirect?' 预览待核问题请求':' 预览阅读地图请求'),'go','',rows.length?'':'disabled')}
       <p>${icon('shield',14)} 核对后才发送选文与问题，私人批注留在本机。</p>
       ${rows.length?btn('jFromRows',icon('note',15)+' 用选文写研读','soft'):''}
     </div>
     <div class="ff-other">${more}</div>
    </section>`
 }
 function journalHeader(o,due){
   const n=o.rows.filter(r=>!r.kind).length,maps=o.rows.filter(r=>r.kind==='map').length
   const numbers=[[new Set(o.rows.map(r=>r.version)).size,'本书'],[o.rows.length-n-maps,'条摘记'],[maps,'张地图'],[n,'篇研读']]
   return `<section class="ff-summary"><div><h1>阅读足迹</h1>
     <p>有记录的在读书籍　·　${escape(o.today)}</p></div>
     <div class="ff-num">${numbers.map(([number,label])=>`<span><b>${number}</b>${label}</span>`).join('')}</div>
     ${due.length?btn('jRecall-'+due[0].index,'今日回想 · '+due.length+icon('forward',15),'soft'):''}
     </section>`
 }
 const css=`

 :host([data-helix=on]){--ff-accent:var(--lh-primary);--ff-ink:var(--lh-body);--ff-mute:var(--lh-dim);--ff-border:var(--lh-line);--ff-field:var(--lh-field)}
 :host([data-helix=on][data-theme=dark]){--ff-accent:#69e7e2;--ff-ink:#e4f2fc;--ff-mute:#99b5c8;--ff-border:#203b4b;--ff-field:#0a1c29}
 .ff-study{background:var(--lh-bg);color:var(--ff-ink);font-size:calc(13px + var(--fd))}
 :host([data-theme=dark]) .ff-study{background:radial-gradient(ellipse at 55% -5%,#0d2437,transparent 72%),#040e18}
 .ff-study :is(.ff-nav,.ff-filter,.ff-tabs,.ff-view,.ff-tools,.ff-position,footer,h1,.ff-meta>div,.ff-filter label){display:flex;align-items:center;gap:10px}
 .ff-study button{color:var(--ff-mute);padding:6px 9px;border-radius:6px}
 .ff-study button:hover{color:var(--ff-accent);background:var(--lh-hover)}
 .ff-study button:focus-visible{outline:2px solid var(--ff-accent);outline-offset:2px}
 .ff-study .ff-primary,.ff-study .ff-primary:hover{background:linear-gradient(105deg,#91ffec,#61ddfa);color:#002231;padding:9px 17px;font-weight:650}
 .ff-study .ff-primary:hover{box-shadow:0 0 22px #48dcff40}
 .ff-nav{border-bottom:1px solid var(--ff-border);padding:13px 3.5%;flex-wrap:wrap}
 .ff-study h1{font:600 calc(19px + var(--fd)) var(--lh-font);margin-right:auto}
 .ff-nav h1 svg{color:var(--ff-accent)}
 :host([data-ui=lanhuan]) .lib.ff-study .stacks{padding:clamp(16px,2cqw,32px) 3.5% 20px}
 .ff-hero{isolation:isolate;position:relative;overflow:hidden;color:#fff;border:1px solid #2b5066;border-radius:14px;
  background:radial-gradient(ellipse at 72% 52%,#10455b,transparent 48%),linear-gradient(112deg,#112e40,#06101e 60%,#10203a)}
 .ff-sky{position:absolute;z-index:-1;width:59%;height:100%;right:0;top:0;pointer-events:none}
 .ff-hero>div{width:52%;padding:clamp(23px,2.5cqw,38px) 0 clamp(23px,2.5cqw,38px) 4%}
 .ff-hero small{display:flex;align-items:center;gap:6px;color:#83f3ec;letter-spacing:.1em}
 .ff-hero h2{font:600 calc(clamp(23px,2.6cqw,36px) + var(--fd))/1.45 var(--serif);margin:9px 0 4px;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
 .ff-hero p{color:#c0d8e8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .ff-hero button{margin-top:20px;color:#acf6ff}
 .ff-meter{display:block;flex:1;height:3px;background:var(--ff-border);border-radius:4px}
 .ff-meter i{display:block;height:100%;border-radius:4px;background:var(--ff-accent)}
 .ff-position{max-width:310px;margin-top:11px;color:#cef7ff;font:12px ui-monospace,monospace}
 .ff-position .ff-meter{background:#305365}.ff-position i{background:#75eae6;box-shadow:0 0 7px #7bfffa75}
 .ff-study .ff-filter{flex-wrap:wrap;margin:22px 0 24px}
 .ff-study .ff-filter .ff-tabs{margin-right:auto;gap:clamp(8px,1.7cqw,22px)}
 .ff-tabs button{position:relative;padding:9px 0;font-size:calc(14px + var(--fd))}
 .ff-tabs span{font-size:12px;font-variant-numeric:tabular-nums;opacity:.8}
 .ff-tabs [aria-pressed=true]{color:var(--ff-accent);font-weight:650}
 .ff-tabs [aria-pressed=true]:after{content:"";position:absolute;bottom:0;left:0;right:0;background:currentColor;height:2px}
 .ff-study .ff-filter :is(label,select,.ff-view){border:1px solid var(--ff-border);background:var(--ff-field);border-radius:7px;padding:0 9px;height:35px;color:var(--ff-mute);width:auto;margin:0;font:inherit}
 .ff-study .ff-filter label:focus-within{border-color:var(--ff-accent)}
 .ff-study .ff-filter label input{width:clamp(130px,14cqw,200px);padding:0;font:inherit;background:transparent;color:var(--ff-ink);border:0;box-shadow:none;outline:none;margin:0}
 .ff-study .ff-filter .ff-view{gap:2px;padding:2px}
 .ff-study .ff-view [aria-pressed=true]{background:var(--lh-selected);color:var(--ff-accent)}
 .ff-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(166px,1fr));gap:26px clamp(16px,2.3cqw,38px)}
 .ff-item,.ff-meta{min-width:0}
 .ff-study .ff-open{display:block;text-align:left;padding:0;width:100%;background:none;color:var(--ff-ink)}
 .ff-study .ff-open:hover{background:none}
 .ff-book{width:100%;aspect-ratio: .74;color:var(--ink);position:relative;isolation:isolate;overflow:hidden;border-radius:3px 8px 8px 3px;
   background:linear-gradient(90deg,#fff2,transparent 2%,#0003 4%,#fff1 5%,transparent 6%),radial-gradient(ellipse at 94% 86%,var(--f2),transparent 89%),var(--f1);
   box-shadow:inset 0 0 0 1px #ffffff26,inset 0 -3px 0 #0003,1px 8px 17px #0002;transition:transform .22s}
 .ff-book svg{position:absolute;width:100%;bottom:0;left:0;z-index:-1}
 .ff-book small{display:block;color:inherit;letter-spacing:.14em;margin:11% 0 6% 13%;font:11px ui-monospace,monospace;text-transform:uppercase}
 .ff-book strong{margin:0 9% 0 13%;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;color:#fcf8eb;font:600 calc(21px + var(--fd))/1.44 var(--serif);overflow-wrap:anywhere}
 .ff-study button.ff-open:hover .ff-book{transform:translateY(-4px)}
 .ff-meta{margin-top:15px}
 .ff-meta :is(h2,p){overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
 .ff-meta h2{font:600 calc(15px + var(--fd))/1.5 var(--lh-font)}
 .ff-meta p,.ff-meta>div{font-size:calc(12px + var(--fd));color:var(--ff-mute);margin:5px 0}
 .ff-meta>div>span:last-child{min-width:30px;text-align:right}
 .ff-study .ff-tools{justify-content:space-between}
 .ff-tools button{font-size:calc(12px + var(--fd));padding:3px 0}
 .ff-study .ff-rows .ff-item,.ff-study .ff-rows .ff-open{display:flex;align-items:center;gap:22px}
 .ff-rows .ff-item{border-bottom:1px solid var(--ff-border);padding:12px}
 .ff-rows .ff-open{flex:1;min-width:0}
 .ff-rows .ff-book{width:56px;flex:none}
 .ff-rows .ff-book :is(small,strong){display:none}
 .ff-rows .ff-meta{margin:0;flex:1}
 .ff-rows .ff-meta>div{max-width:300px}
 .ff-study .ff-none{padding:50px 0;text-align:center;color:var(--ff-mute)}
 .ff-study .ff-none svg{margin-right:12px}
 .ff-study footer{border-top:1px solid var(--ff-border);margin-top:26px;padding:14px 0;color:var(--ff-mute);font-size:calc(12px + var(--fd));flex-wrap:wrap}
 .ff-study footer span{margin-right:auto}
 @container book-surface (max-width:990px){
  .ff-study .ff-nav{gap:4px}.ff-study .ff-tabs{width:100%}.ff-study .ff-filter label{flex:1}
  .ff-study .ff-filter label input{min-width:0;flex:1}.ff-study .ff-hero>div{width:60%}.ff-sky{width:46%}
 }

 :host([data-helix=on]) .ff-reader{--ff-surface:var(--lh-surface);--ff-reading:var(--paper);--ff-line:var(--ff-border)}
 :host([data-helix=on][data-theme=dark]) .ff-reader{--ff-surface:#081622;--ff-reading:#0d1d29}
 :host([data-helix=on]) .ff-reader .libBar{background:var(--ff-surface);min-height:53px;padding:7px 18px;gap:9px}
 :host([data-helix=on]) .ff-reader .libBar button{padding:7px 9px;border-radius:7px}
 :host([data-helix=on]) .ff-reader .libBar strong{font-size:calc(15px + var(--fd));font-weight:550;letter-spacing:.035em}
 :host([data-helix=on]) .ff-reader .libBar button:hover{background:var(--mist)}
 :host([data-helix=on]) .ff-reader .typePanel{background:var(--ff-surface);border-color:var(--ff-border);box-shadow:0 16px 38px #00101d33}
 :host([data-helix=on]) .ff-reader :is(.indexPane,.right){background:var(--ff-surface)}
 .ff-reader .ff-toc{padding:20px 15px}
 .ff-volume{display:flex;align-items:center;gap:14px;margin:7px 4px 20px}
 .ff-volume .ff-book{width:64px;flex:none}
 .ff-volume .ff-book small,.ff-volume .ff-book strong{display:none}
 .ff-volume .ff-book svg{bottom:12%}
 .ff-volume>div:last-child{min-width:0}
 .ff-volume :is(p,small,h2){display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin:0}
 .ff-volume h2{font:600 calc(16px + var(--fd))/1.5 var(--lh-font)}
 .ff-reader .ff-toc .ff-volume p{margin:5px 0 0}
 .ff-toc .chapters{border-top:1px solid var(--ff-border);padding-top:12px}
 .ff-toc .chapters .libRow{padding:0 8px}
 .ff-toc .chapters .chapter{gap:10px;padding:10px 8px;min-height:40px;width:100%;display:flex;align-items:center;border-radius:6px}
 .ff-toc .chapter span{flex:1}
 .ff-toc .chapter em{display:flex;align-items:center;gap:3px;font:11px ui-monospace,monospace;opacity:.91}
 .ff-toc .chapter small{font:11px ui-monospace,monospace}
 .ff-toc .chapter.current{background:var(--mist);color:var(--ff-accent);box-shadow:inset 2px 0 var(--ff-accent)}
 .ff-toc .chapters [hidden]{display:none}
 .ff-toc .ff-find{display:flex;align-items:center;gap:7px;border-radius:6px;padding:8px;border:1px solid var(--ff-border)}
 .ff-toc .chapters .ff-find input{min-width:0;width:100%;background:none;border:0;box-shadow:none;padding:0;margin:0;font:inherit;color:inherit}
 :host([data-helix=on]) .ff-reader .readingColumn:has(.folio){--paper:var(--ff-reading);background:var(--paper)}
 :host([data-helix=on]) .ff-reader[data-paper="1"] .readingColumn:has(.folio){
   --paper:#f8f3e6;--text:#362f23;--shade:#554732;--pine:#215c58;--jade:#18736b;--mist:#d8e9df;--muted:#78654f;
   --ground:#fff;--bloom:#e0eee5;--rule:#ddd2bb;--warm:#f1deb7;--ocher:#7a4805;color:var(--text);color-scheme:light}
 :host([data-helix=on]) .ff-reader[data-paper="2"] .readingColumn:has(.folio){
   --paper:#10151f;--text:#dce2ec;--shade:#b6c2d5;--pine:#8ee1dc;--jade:#7bdcd5;--mist:#213b48;--muted:#9cabc3;
   --ground:#0c1720;--bloom:#16303e;--rule:#2b3546;--warm:#4b3820;--ocher:#ffcf8b;color:var(--text);color-scheme:dark}
 :host([data-helix=on]) .ff-reader .readingColumn .folio{padding:31px clamp(25px,3.4cqw,52px) 50px;color:var(--text)}
 :host([data-helix=on]) .ff-reader .folioTitle{margin:clamp(28px,4vh,44px) 0 15px;font-size:calc(30px + var(--fd));letter-spacing:.08em}
 :host([data-helix=on]) .ff-reader .bookRule{margin:0 auto 22px;--goldline:var(--pine);width:68px;opacity:.75}
 :host([data-helix=on]) .ff-reader .folio .textLine{padding:10px 13px 10px 5px;margin-block:4px;color:var(--text)}
 :host([data-helix=on]) .ff-reader .folio .textLine p{color:inherit}
 :host([data-helix=on]) .ff-reader .markPara:not([aria-pressed=true]):not(:hover){font:11px ui-monospace,monospace;border-color:transparent;color:var(--muted);background:none}
 :host([data-helix=on]) .ff-reader .textLine:hover .markPara{border-color:var(--rule)}
 :host([data-helix=on]) .ff-reader .focused .folio{padding-top:5vh}
 :host([data-helix=on]) .ff-reader .focused :is(.markPara,.lineButtons){opacity:0}
 :host([data-helix=on]) .ff-reader .focused :is(.textLine,.folioTitle):is(:hover,:focus-within) :is(.markPara,.lineButtons),
 :host([data-helix=on]) .ff-reader .focused .chosen .markPara{opacity:1}
 @container book-surface (max-width:850px){
  :host([data-helix=on]) .ff-reader .libBar{gap:3px;padding-inline:8px}
  :host([data-helix=on]) .ff-reader .libBar button{padding-inline:5px}
 }

 .ff-guide{width:100%;padding:22px 19px}
 .ff-guide header,.ff-guide header>span,.ff-fragment,.ff-picks,.ff-prompts{display:flex;align-items:center;gap:7px}
 .ff-guide header{justify-content:space-between;gap:2px}
 .ff-guide header>span{font-size:calc(17px + var(--fd));font-weight:650;color:var(--ff-accent)}
 .ff-guide header .link{font-size:calc(12px + var(--fd))}
 .ff-corpus{margin:22px 0;border:1px solid var(--ff-border);background:var(--ff-field);padding:14px;border-radius:10px}
 .ff-corpus .libRow{font-size:calc(13px + var(--fd))}
 .ff-guide :is(.questions,.ff-corpus) p,.ff-thought p{font:calc(12px + var(--fd))/1.7 var(--lh-font);color:var(--ff-mute);margin:10px 0}
 .ff-fragment{margin:8px 0;gap:4px;border-left:2px solid var(--ff-border);padding-left:10px}
 .ff-fragment button:first-child{flex:1;min-width:0;display:block;text-align:left}
 .ff-fragment button:first-child:hover span{color:var(--ff-accent)}
 .ff-fragment span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text);font-size:calc(13px + var(--fd))}
 .ff-fragment small{color:var(--ff-mute);font:calc(11px + var(--fd))/1.7 var(--lh-font)}
 .ff-picks{justify-content:space-between;flex-wrap:wrap;margin-top:8px}
 .ff-guide .ff-picks button{font-size:calc(12px + var(--fd))}
 .ff-prompts{margin:12px 0;flex-wrap:wrap}
 .ff-prompts button{background:var(--ff-field);border:1px solid var(--ff-border);padding:6px 9px;font-size:calc(12px + var(--fd))}
 .ff-prompts button:hover,.ff-prompts [aria-pressed=true]{color:var(--ff-accent);border-color:currentColor}
 .ff-guide .questions .go{margin-top:14px}
 .ff-guide .questions .go:disabled{opacity:.5;cursor:default}
 .ff-guide .ff-other{border-top:1px solid var(--ff-border);margin-top:18px;padding-top:16px}
 .ff-guide .ff-other:empty{display:none}
 .ff-thought{padding:0 10px 10px;margin:10px 0 0;border-left:2px solid var(--ff-accent)}
 .ff-thought button{font:600 calc(13px + var(--fd)) var(--lh-font);color:var(--ff-accent)}
 .ff-reader .review .ff-warning{margin:12px 0;padding:10px;border:1px solid currentColor;color:#ffe4ac;border-radius:6px}
 :host([data-helix=on]) .ff-reader .review .questionBox{background:radial-gradient(ellipse at 80% 52%,#16455e,transparent 75%),#0b2537}
 :host([data-helix=on]) .ff-reader .review .questionBox .where{color:#82f3dc}
 .ff-log .ff-summary,.ff-log .ff-num{display:flex;gap:20px;align-items:center;flex-wrap:wrap}
 .ff-log .ff-summary{padding:22px 30px;color:#edfcff;border:1px solid #215368;border-radius:15px;
   background:radial-gradient(ellipse at 90% 80%,#1c5367,transparent 55%),linear-gradient(106deg,#103348,#071a2b)}
 .ff-log .ff-summary h1{font-size:calc(24px + var(--fd));letter-spacing:.04em}
 .ff-log .ff-summary p{color:#bed4e4;font-size:calc(12px + var(--fd));margin-top:7px}
 .ff-log .ff-summary .ff-num{margin-left:auto;gap:clamp(15px,4cqw,70px)}
 .ff-num span{font:calc(13px + var(--fd)) var(--lh-font);color:#b6cfdd}
 .ff-num b{display:block;font:500 calc(30px + var(--fd)) var(--lh-font);color:#9dfbf0;margin-bottom:4px}
 .ff-log .jFilters{padding-top:7px;gap:clamp(10px,2cqw,28px)}
 .ff-log .jRows{background:var(--lh-surface);padding:0 24px}
 .ff-log .jRow .jSpine{width:42px;height:42px;color:var(--ff-accent);border:1px solid var(--ff-border);background:var(--ff-field);box-shadow:none;border-radius:10px}
 .ff-log .jRow[data-kind=map] .jSpine{color:#7799ef}
 .ff-log .jRow[data-kind=highlight] .jSpine{color:var(--ocher)}
 .ff-log .jRow .jRowText strong{font:550 calc(16px + var(--fd))/1.6 var(--lh-font)}
 .ff-log .jRow .jRowText small{font-size:calc(12px + var(--fd))}
 .ff-thought button{margin-top:8px;margin-right:14px}
 :host([data-helix=on]) .studyDesk .jPaper{border-radius:12px}
 :host([data-helix=on]) .studyDesk .jEvidence{background:var(--lh-surface);border-radius:12px}
 :host([data-helix=on]) .studyDesk .jVersion.jCurrent{background:var(--lh-field);border-color:var(--ff-border)}
 .ff-handoff{margin:19px 0 12px;border-top:1px solid var(--ff-border);padding-top:18px}
 .ff-handoff b{color:var(--ink);font-weight:600}
 .ff-handoff small{display:block;margin:6px 0 12px;color:var(--shade)}
 .ff-handoff>div{display:flex;flex-wrap:wrap;gap:9px}
 .ff-handoff button{display:inline-flex;align-items:center;gap:6px}
 `
 return {shelf,cards,css,typography,rememberType,contents,filterContents,questions,guide,journalHeader}
}
