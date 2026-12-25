'use strict'
const InvestFilings=(()=>{
 const filters={all:'全部公告',reports:'财报与业绩',local:'已收录'}
 function list(c,filter='all'){
   const {s,btn,v}=c
   v.pdfFilter=filter||'all'
   const items=filter==='local'?s.filings:s.library.filter(x=>filter!=='reports'||x.report)
   const rows=items.map(x=>{
     const old=x.id?x:s.filings.find(y=>y.uid===x.uid&&y.url===x.url&&y.title===x.title)
     return btn(old?'pdfOpen':'pdfCollect',`<div><small>${html(x.date)}　·　${html(x.source)}${x.report?'　·　财报与业绩':''}</small>
       <b>${html(x.title)}</b></div><span>${old?old.pages+' 页　↗':'读取 PDF　↓'}</span>`,old?.id||x.uid,'filingRow')
   })
   c.dialog(html(s.name)+'　/　原文库',`<div class="filingList"><div class="tabs">${Object.entries(filters).map(([k,label])=>btn('pdfList',label,k,k===v.pdfFilter?'on':'')).join('')}<i></i><small>${items.length} 份</small></div>
     <div class="scroll">${rows.join('')||'<p>暂无匹配原件。可返回同步披露，或切换至全部公告。</p>'}</div>
     <p>从港交所或东方财富读取公开 PDF，保存在当前资料库。收录和浏览均在本机完成。每份最多 50 MB、240 页。</p></div>`)
 }
 function reader(c){
   const {v,btn}=c,f=v.filing,{doc:d,pages,page}=f,p=pages[page-1]
   c.dialog(`${btn('pdfList','‹ 原文库',v.pdfFilter||'all','accent')}　${html(d.code)}　/　${html(d.date)}`,
    `<div class="paper"><div class="sheet"><div class="paperbar">${btn('pdfStep','‹','-1')}<select id="paperPage" aria-label="PDF 页码">${pages.map(r=>`<option ${r.page===page?'selected':''} value="${r.page}">第 ${r.page} 页</option>`).join('')}</select><small> / ${d.pages}</small>${btn('pdfStep','›','1')}<i></i>${btn('pdfMode','提取文字','text',!f.image?'active':'')}${btn('pdfMode','原页图','image',f.image?'active':'')}</div>
     <div class="scroll" id="paperBody">${f.image?'正在载入原页…':`${p.ocr?'<p class="accent">OCR 识别，请核对原页。</p>':''}<pre>${html(p.text||'本页无可提取文字，请切换至原页图。')}</pre>`}</div></div>
     <aside class="scroll"><small class="accent">${html(d.source)}　/　${d.report?'财报与业绩':'公司公告'}</small><h3>${html(d.title)}</h3>
       <p>${d.pages} 页　·　OCR ${d.ocr.length} 页　·　无文字 ${d.empty.length} 页<br>页码按 PDF 顺序。表格跨列、金额和单位请核对原页图。</p>
       <a href="${html(d.url)}#page=${page}" target="_blank" rel="noopener noreferrer">来源 PDF ↗</a>
       <details><summary>原件版本　${html(d.digest.slice(0,10))}</summary><p>${html(d.created)} 收录<br>SHA-256　${html(d.digest)}</p>${btn('pdfRefresh','重新检查来源',d.uid,'accent')}</details>
     </aside></div>`)
   c.q('#paperPage').onchange=e=>{f.page=Number(e.target.value);reader(c)}
   const body=c.q('#paperBody')
   if(f.image)api('investFilingImage',{id:d.id,page},c.zone).then(r=>{
     const img=document.createElement('img')
     img.src=r.image;img.alt='原件第 '+page+' 页';body.replaceChildren(img)
   }).catch(e=>{body.textContent=e.message})
 }
 async function open(c,a,k,page=1){
   const {v,s}=c
   c.dialog('公告原文','<div class="paperLoad"><p role="status">正在核对原件，逐页读取文字…</p></div>')
   const loading=c.q('.paperLoad')
   try{
     let id=k
     if(a!=='pdfOpen'){
       const doc=await api('investFilingCollect',{code:s.code,uid:k,refresh:a==='pdfRefresh'},c.zone)
       if(!s.filings.some(x=>x.id===doc.id))s.filings.unshift(doc)
       id=doc.id
     }
     const data=await api('investFilingOpen',{id},c.zone)
     if(!c.active()||!c.pop.open||!loading.isConnected||s.code!==v.code)return
     v.filing={...data,page,image:false}
     reader(c)
   }catch(e){loading.innerHTML=`<p>${html(e.message)}</p>${c.btn('pdfList','返回原文库',v.pdfFilter,'accent')}`}
 }
 function action(c,a,k){
   const {v}=c,f=v.filing
   if(!v.live||v.cut)return false
   switch(a){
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
