'use strict'
const InvestFilings=(()=>{
 const filters={all:'全部公告',reports:'财报与业绩',local:'已收录'}
 function list(c,filter='all'){
   const {s,btn,v}=c
   v.pdfFilter=filter||'all'
   const items=filter==='local'?s.filings:s.library.filter(x=>filter!=='reports'||x.report)
   const rows=items.map(x=>{
     const old=x.id?x:s.filings.find(y=>y.uid===x.uid&&y.url===x.url&&y.title===x.title&&y.listingVersion===x.listingVersion)
     return btn(old?'pdfOpen':'pdfCollect',`<div><small>${html(x.date)}　·　${html(x.source)}${x.report?'　·　财报与业绩':''}</small>
       <b>${html(x.title)}</b></div><span>${old?old.pages+' 页　↗':'读取 PDF　↓'}</span>`,old?.id||x.uid,'filingRow')
   })
   c.dialog(html(s.name)+'　/　原文库',`<div class="filingList"><div class="tabs">${Object.entries(filters).map(([k,label])=>btn('pdfList',label,k,k===v.pdfFilter?'on':'')).join('')}<i></i><small>${items.length} 份</small></div>
     <div class="scroll">${rows.join('')||'<p>暂无匹配原件。可返回同步披露，或切换至全部公告。</p>'}</div>
     <p>从港交所或东方财富读取公开 PDF，保存在当前资料库。收录和浏览均在本机完成。每份最多 50 MB、240 页。</p></div>`)
 }
 function coverage(x){
   return (x.mode==='单页'?'第 '+x.pages[0]+' 页':x.pages.length+' / '+x.total+' 页')+'　·　'+x.chars.toLocaleString()+' 字　·　'+(x.partial?'节选':'可提取文字')
 }
 function panel(c,f){
   const {btn,v}=c,h=f.history[f.version||0]
   const version=f.history.map((x,i)=>`<option ${x===h?'selected':''} value="${i}">${html(x.created.slice(5,16).replace('T',' '))}　${html(x.coverage.mode)}</option>`).join('')
   return `<div class="readPanel"><div class="dbinfo"><b class="accent">✦　AI 原文研读</b><i></i>${h?`<select id="readingVersion" aria-label="研读历史">${version}</select>`:'<small>DSH</small>'}</div>
    <p>${v.reviewBusy==='reading'?'正在核对原文和引用…':html(f.error||'自动选取经营变化、现金流、风险等相关段落，最多 1.6 万字。确认后才发送。')}</p>
    <div>${btn('pdfPreview','预览自动研读','','primary')} ${btn('pdfPreview','只读本页','current','active')}</div>
    ${h?`<p>${html(h.model)}　·　${coverage(h.coverage)}<br>${h.audit?'已核引用与数字原句。':'旧版研读。'}AI 推断待核验，点击页码定位引文。${h.rejected?'已拦截 '+Number(h.rejected)+' 项与原文不符的内容。':''}</p>
    ${h.findings.map((x,i)=>`<div class="paperPoint"><b>${html(x.fact)}</b><p>${html(x.why)}</p><div class="accent">${html(x.question)}</div>
    <div>${x.refs.map(k=>{const item=h.items.find(x=>x.id===k);return btn('pdfRef','第 '+Number(item.page)+' 页 · '+html(k),k,f.focus===item?'active':'ref')}).join(' ')} ${btn('pdfTask','建复查任务 ↗',i,'accent')}</div></div>`).join('')||'<p>本轮没有可核对的发现。</p>'}`:''}
    </div>`
 }
 function marked(p,item){
   if(!p.text)return '本页无可提取文字，请切换至原页图。'
   if(item?.page!==p.page||!item?.text)return html(p.text)
   const a=item.offset,b=a+item.text.length
   if(p.text.slice(a,b)!==item.text)return '提取文字已变化，请核对原页。原引用如下\n'+html(item.text)
   return html(p.text.slice(0,a))+'<mark>'+html(item.text)+'</mark>'+html(p.text.slice(b))
 }
 async function analyze(c,submit,current){
   const {v,btn}=c,f=v.filing
   if(v.reviewBusy||v.progress||v.reading){toast('请等待当前研究或同步完成。');return}
   const args={id:f.doc.id,page:current?f.page:null}
   try{
     f.error=''
     if(!submit){
       const p=await api('investReadingPreview',args,c.zone)
       if(!c.active()||!c.pop.open||v.filing!==f||!c.q('.paper'))return
       f.pending={...args,ticket:p.ticket}
       c.dialog('AI 研读　/　核对发送内容',`<div class="aiPrompt"><small>${html(p.runtime?.model||'DSH')}　·　${coverage(p.coverage)}</small>
       <p>仅发送下列公开资料与选段。系统会核对标的和数字原句。表格、OCR 和推断仍需你判断。</p>
       <pre>${html(p.prompt)}</pre>${p.ticket?btn('pdfSend','确认并研读','','primary'):html(p.runtime?.error||'请配置 DSH')} ${btn('pdfBack','返回原件')}</div>`)
       return
     }
     const pending=f.pending
     delete f.pending
     v.reviewBusy='reading';f.error='';reader(c)
     const result=await api('investReadingGenerate',pending,c.zone)
     f.history.unshift(result);f.version=0;f.focus=null
     if(c.active()&&(!c.pop.open||v.filing!==f))toast('原文研读完成，可在已收录原件中查看。')
   }catch(e){f.error=e.message;if(c.active())toast(e.message)}
   finally{
     if(submit)v.reviewBusy=''
     if((submit||f.error)&&c.active()&&v.filing===f&&c.pop.open&&c.q('.paper'))reader(c)
   }
 }
 function task(c,f,row){
   const h=f.history[f.version||0],x=h.findings[row],d=f.doc
   const evidence=x.refs.map(k=>{
     const item=h.items.find(y=>y.id===k)
     return k+' · 第 '+item.page+' 页　'+item.text+'\n'+d.url+'#page='+item.page
   }).join('\n')
   if(d.code!==c.s.code){toast('请先恢复跟踪该标的。');return}
   c.pop.close()
   c.draft({snapshot:true,title:'原文复查',date:d.date,question:x.question,evidence:d.title+'\n'+evidence,
     thesis:'AI 待核验　'+x.fact+'\n'+x.why,source:d.source+' · SHA-256 '+d.digest})
 }
 function reader(c){
   const {v,btn}=c,f=v.filing,{doc:d,pages,page}=f,p=pages[page-1]
   c.dialog(`${btn('pdfList','‹ 原文库',v.pdfFilter||'all','accent')}　${html(d.code)}　/　${html(d.date)}`,
    `<div class="paper"><div class="sheet"><div class="paperbar">${btn('pdfStep','‹','-1')}<select id="paperPage" aria-label="PDF 页码">${pages.map(r=>`<option ${r.page===page?'selected':''} value="${r.page}">第 ${r.page} 页</option>`).join('')}</select><small> / ${d.pages}</small>${btn('pdfStep','›','1')}<i></i>${btn('pdfMode','提取文字','text',!f.image?'active':'')}${btn('pdfMode','原页图','image',f.image?'active':'')}</div>
     <div class="scroll" id="paperBody">${f.image?'正在载入原页…':`${p.ocr?'<p class="accent">OCR 识别，请核对原页。</p>':''}<pre>${marked(p,f.focus)}</pre>`}</div></div>
     <aside class="scroll"><small class="accent">${html(d.source)}　/　${d.report?'财报与业绩':'公司公告'}</small><h3>${html(d.title)}</h3>
       <p>${d.pages} 页　·　OCR ${d.ocr.length} 页　·　无文字 ${d.empty.length} 页<br>页码按 PDF 顺序。表格跨列、金额和单位请核对原页图。</p>
       <a href="${html(d.url)}#page=${page}" target="_blank" rel="noopener noreferrer">来源 PDF ↗</a>
       <details><summary>原件版本　${html(d.digest.slice(0,10))}</summary><p>${html(d.created)} 收录<br>SHA-256　${html(d.digest)}</p>${btn('pdfRefresh','重新检查来源',d.uid,'accent')}</details>
       ${panel(c,f)}
     </aside></div>`)
   c.q('#paperPage').onchange=e=>{f.page=Number(e.target.value);reader(c)}
   const version=c.q('#readingVersion')
   if(version)version.onchange=e=>{f.version=Number(e.target.value);f.focus=null;reader(c)}
   const body=c.q('#paperBody')
   body.querySelector('mark')?.scrollIntoView({block:'center'})
   if(f.history.length)c.q('.paper aside').scrollTop=c.q('.readPanel').offsetTop-c.q('.paper aside').offsetTop-15
   if(f.image)api('investFilingImage',{id:d.id,page},c.zone).then(r=>{
     const img=document.createElement('img')
     img.src=r.image;img.alt='原件第 '+page+' 页';body.replaceChildren(img)
   }).catch(e=>{body.textContent=e.message})
 }
 async function open(c,a,k,page=1,focus=null){
   const {v,s}=c
   c.dialog('公告原文','<div class="paperLoad"><p role="status">正在核对原件，逐页读取文字…</p></div>')
   const loading=c.q('.paperLoad')
   try{
     let id=k
     if(a!=='pdfOpen'){
       const doc=await api('investFilingCollect',{code:s.code,uid:k,refresh:a==='pdfRefresh'},c.zone)
       if(!c.active()||!v.pool.includes(s)||s.code!==v.code||!loading.isConnected)return
       if(a==='pdfRefresh'){
         const snapshot=await api('investStore',{},c.zone)
         if(!c.active()||!v.pool.includes(s)||s.code!==v.code||!loading.isConnected)return
         const latest=snapshot.stocks.find(x=>x.code===s.code)
         if(latest){InvestData.install(c,snapshot);c.render()}
       }
       if(!s.filings.some(x=>x.id===doc.id))s.filings.unshift(doc)
       const pick=v.db.daily.picks.find(x=>x.code===s.code&&x.uid===doc.uid)
       if(pick){pick.file=doc.id;if(c.active()&&v.page==='简报')c.render()}
       id=doc.id
     }
     const data=await api('investFilingOpen',{id},c.zone)
     if(!c.active()||!c.pop.open||!loading.isConnected||s.code!==v.code)return
     if(focus&&(data.doc.code!==focus.code||data.doc.id!==focus.file||data.doc.digest!==focus.digest||
       page!==focus.page||!data.pages.some(p=>p.page===page)))throw Error('原简报引用的文件或页码已变化，请重新核对。')
     v.filing={...data,page,image:false,focus}
     reader(c)
   }catch(e){loading.innerHTML=`<p>${html(e.message)}</p>${c.btn('pdfList','返回原文库',v.pdfFilter,'accent')}`}
 }
 function action(c,a,k){
   const {v}=c,f=v.filing
   if(!v.live||v.cut)return false
   switch(a){
   case 'pdfBack':reader(c);break
   case 'pdfPreview':case 'pdfSend':analyze(c,a==='pdfSend',k==='current');break
   case 'pdfTask':task(c,f,Number(k));break
   case 'pdfRef':
     f.focus=f.history[f.version||0].items.find(x=>x.id===k)
     f.page=f.focus.page;f.image=false;reader(c);break
   case 'pdfList':list(c,k);break
   case 'pdfCollect':case 'pdfOpen':case 'pdfRefresh':open(c,a,k);break
   case 'pdfStep':f.page=Math.min(f.pages.length,Math.max(1,f.page+Number(k)));reader(c);break
   case 'pdfMode':f.image=k==='image';reader(c);break
   default:return false
   }
   return true
 }
 return {action,open}
})()
