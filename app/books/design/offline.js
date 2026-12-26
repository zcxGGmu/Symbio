// File preview only. The desktop always uses the Python book* operations.
// Keep this small synthetic transport in sync with test_books_reader.cjs.
const BookSample=(()=>{
 const identity={book:'shop-diary',version:'v1',chapter:'credit',
   revision:'be4f3f46b66eda9fb94a68cb0c262a24ac2c469974cc9ef72c487324fbaf5b9b'}
 const paragraphs=[
   '发现这个月的生意比上个月好了许多。',
   '老客来得更勤了，钱箱里却比上个月还空。',
   '卖出去的米和油，有一半还记在纸上。'
 ].map((text,i)=>({ordinal:i+1,text,anchor:{...identity,block:'p'+(i+1),start:0,end:Array.from(text).length}}))
 const hints=[[/欠款|赊账|回款|货款|欠账/,'记在纸上'],[/现金|钱少|收款/,'钱箱'],[/顾客|客流|熟客/,'老客'],[/经营|营业/,'生意']]
 function match(text,q){
   const phrase=q.replace(/^[“”「」‘’"？?。！! ]+|[“”「」‘’"？?。！! ]+$/gu,'')
   if(phrase&&text.includes(phrase))return {kind:'phrase',word:phrase}
   const chars=Array.from(q)
   for(let n=Math.min(12,chars.length);n>=2;n--){
     for(let i=0;i+n<=chars.length;i++){
       const word=chars.slice(i,i+n).join('')
       if(/^[\p{L}\p{N}]+$/u.test(word)&&text.includes(word)&&!['这个','那个','有多','一个','怎么'].includes(word))return {kind:'keyword',word}
     }
   }
   for(const [pattern,word] of hints)if(pattern.test(q)&&text.includes(word))return {kind:'related',word}
 }
 // Demonstration only. Build a small graph from the chosen paragraphs without
 // a network call. There is no sample provider in the desktop application.
 const runtime={configured:true,provider:'sample',model:'小店日记 · 离线示例'}
 let pending,serial=0
 const studies=[] // Explicit saves live only while this preview page is open.
 function sampleMap(rows,question){
   const nodes=[],edges=[]
   function add(kind,text,detail,ask,quotes=[]){
     const refs=quotes.map(([ordinal,quote])=>{
       const pos=rows.findIndex(p=>p.ordinal===ordinal),p=rows[pos]
       const start=Array.from(p.text.slice(0,p.text.indexOf(quote))).length
       return {ordinal,quote,source:'s'+(pos+1),anchor:{...p.anchor,start,end:start+Array.from(quote).length}}
     })
     const id='n'+(nodes.length+1)
     nodes.push({id,kind,text,detail,ask,refs})
     return id
   }
   const has=i=>rows.some(p=>p.ordinal===i)
   const link=(from,to,kind)=>edges.push({from,to,kind})
   const leads=[]
   if(has(1))leads.push(add('observation','生意好转','叙述者觉得生意比上月好，但没有说明衡量的标准。','你会用什么来衡量生意的好坏？',[[1,'生意比上个月好了许多']]))
   if(has(2))leads.push(add('observation','钱箱更空','老客光顾得更频繁，钱箱里的现金却比上月少。这两个变化都出现在同一句话里。','来店次数增加，等于付钱的次数也增加了吗？',[[2,'钱箱里却比上个月还空']]))
   if(has(3)){
     const i=add('inference','货款可能未收回','卖出去的米和油还有一半记在纸上，可能存在赊账。货物已经卖出，收款时间却可能更晚。','如果明天收齐这笔钱，今天的利润会改变吗？',[[3,'有一半还记在纸上']])
     for(const from of leads)link(from,i,leads.length===2&&from===leads[0]?'contrast':'possible_explanation')
     leads.splice(0,leads.length,i)
   }
   const amount=/欠款|金额|赊账|货款/.test(question)
   const last=amount?
     add('question','能算出欠款吗？','这些材料没有列出单价与已收款明细，无法计算未收款金额。','需要哪两份记录才能核对欠款？'):
     add('question','利润能判断吗？','所选文字缺少同一时期的收入和成本，无法判断利润变化。','哪两项记录能帮助你比较两个月的利润？')
   for(const from of leads)link(from,last,'raises')
   return {schema:1,view:'map',nodes,edges,missing:amount?['商品单价','收款记录']:['同期收入','成本明细']}
 }

 function request(op,body,practice){
   if(!practice||body.scene!=='read')throw Error('仅供练习。')
   if(op==='bookOpen')return {...identity,title:'小店日记',edition:'练习版 v1',heading:'赊账的熟客',paragraphs}
   const rows=paragraphs.filter(p=>body.scope.includes(p.anchor.block))
   const question=body.question?.trim()
   if(op==='bookLocate'){
     const anchor=body.anchor,row=rows.find(p=>p.anchor.block===anchor.block)
     return {anchor,ordinal:row.ordinal,text:Array.from(row.text).slice(anchor.start,anchor.end).join('')}
   }
   if(op==='bookSearch'){
     const hits=[]
     for(const row of rows){
       const result=match(row.text,question)
       if(!result)continue
       const start=Array.from(row.text.slice(0,row.text.indexOf(result.word))).length
       hits.push({...result,ordinal:row.ordinal,anchor:{...row.anchor,start,end:start+Array.from(result.word).length}})
     }
     const rank={phrase:0,keyword:1,related:2}
     hits.sort((a,b)=>rank[a.kind]-rank[b.kind]||b.word.length-a.word.length)
     return {...identity,question,hits,searched:rows.length,total:hits.length}
   }
   if(op==='bookSelection'){
     const picked=rows.filter(p=>body.anchors.some(a=>a.block===p.anchor.block))
     return {...identity,question,paragraphs:picked,characters:picked.reduce((n,p)=>n+Array.from(p.text).length,0)}
   }
   if(op==='bookStudies')return {...identity,items:studies.filter(s=>s.scope.every(k=>body.scope.includes(k)))}
   if(op==='bookStudySave'){
     const {question,scope,anchors,initial,conclusion,missing,rate,rev}=body
     const id=body.id||'practice-'+(++serial)
     const index=studies.findIndex(item=>item.id===id)
     if(rev!==(studies[index]?.rev||0))throw Error('研读记录已变化，请重新打开。')
     const item={id,question,scope,anchors,initial:initial.trim(),conclusion:conclusion.trim(),missing:missing.trim(),
       rate,rev:rev+1,at:new Date().toISOString()}
     if(index>=0)studies.splice(index,1)
     studies.unshift(item)
     return {...identity,item}
   }
   if(op==='bookGuidePreview'){
     const selection=request('bookSelection',body,practice)
     const snapshot='example-'+(++serial),ticket=snapshot+'-once'
     pending={snapshot,ticket,selection}
     return {...selection,snapshot,ticket,runtime,instructions:'按练习书所选段落组合预设示例，仅用于体验地图交互。',
       prompt:[question,...selection.paragraphs.map(p=>p.text)].join('\n')}
   }
   if(op==='bookGuideGenerate'){
     if(!pending||body.ticket!==pending.ticket||body.snapshot!==pending.snapshot)throw Error('请重新预览。')
     const {selection}=pending
     pending=null
     return {...selection,runtime,guide:sampleMap(selection.paragraphs,selection.question)}
   }
   throw Error('未知的练习操作。')
 }
 return {request}
})()
