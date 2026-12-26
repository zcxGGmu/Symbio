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
   throw Error('未知的练习操作。')
 }
 return {request}
})()
