'use strict'
// Exercise the source dialogs and the ordinary AI composer with in-memory APIs.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const html=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const title='<img>潮汐',quote='明天观测</pre>。',body='留本机。'+quote+'未共享。'
const doc={id:'doc',rev:7,version:1,versions:[{title,body}]}
const record={key:'grant',target:'read',title,version:1,start:4,size:quote.length,expires:2000000000,at:1999996400,status:'有效'}
const load=(file,name,env)=>vm.runInNewContext(fs.readFileSync(require.resolve(file),'utf8')+'\n'+name,env)
async function source(){
 const nodes={kn:{},pop:{open:true}},calls=[]
 let submit,markup,selection=''
 const env={html,practice:true,$:id=>nodes[id],toast(){},alert:assert.fail,confirm:()=>true,
   field(id,label,value){nodes[id]={value};return label},
   modal(text,label,act){
     markup=text;submit=label?act:undefined
     for(const [,id] of text.matchAll(/id="(kg\w+)"/g))nodes[id]={}
   }}
 const sharing=load('./knowledge_sharing.js','KnowledgeSharing',env)
 const x={zone:true,doc,v:1,reading:{snapshot:()=>({quote:selection})}}
 const call=async(_,op,d)=>{
   calls.push({op,d})
   if(op==='ShareRevoke')return {revoked:record.at+1}
   return op==='ShareList'?{targets:{read:'书籍阅读'},items:selection?[]:[record]}:record
 }
 await sharing.open(x,call)
 assert.equal(nodes.kgText.value,'')
 assert.doesNotMatch(markup,/留本机|未共享|<img>/)
 nodes.kgFull.onclick()
 assert.equal(nodes.kgText.value,body)
 selection=quote
 await sharing.open(x,call)
 assert.equal(nodes.kgText.value,quote)
 nodes.kgTarget.value='read'
 submit()
 assert.match(markup,/明天观测&lt;\/pre&gt;/)
 assert.doesNotMatch(markup,/留本机|未共享|<img>/)
 assert.equal(calls.length,2)
 await submit()
 assert.equal(calls[2].op,'ShareGrant')
 assert.equal(calls[2].d.quote,quote)
 assert.equal(calls[2].d.full,false)
 selection=''
 await sharing.open({...x,doc:null},call)
 assert.match(markup,/撤销授权/)
 assert.equal(submit,undefined)
 await nodes.kgHistory.onclick({target:{closest:()=>({dataset:{revoke:'grant'},isConnected:true})}})
 assert.equal(calls.at(-1).op,'ShareRevoke')
 assert.match(nodes.kgHistory.innerHTML,/已撤销/)
}
async function consumer(){
 let sheet='',calls=[]
 const nodes={},node=k=>nodes[k]??={style:{},focus(){},setAttribute(){}}
 const root={
   closest:()=>({querySelector:()=>({})}),children:[],
   querySelector(k){
     if(k==='.cx-sheet')return sheet?{remove:()=>{sheet=''}}:null
     if(k==='.cx-sheet strong')return {textContent:title}
     return node(k)
   },
   insertAdjacentHTML(_,text){sheet=text}
 }
 const previous={text:'以前',answer:'已用',backend:'dsh',at:'2031-01-01',share:record}
 const panel=load('./ai_providers/panel.js','AiPanel',{html,icon:()=>'',sc:()=> '书籍阅读',toast:assert.fail,
   ResizeObserver:class{observe(){} disconnect(){}},document:{createElement:()=>root},
   async api(op,d,zone){
     calls.push({op,d})
     assert.equal(zone,true)
     assert.equal(d.scene,'read')
     if(op==='aiPanelOpen')return {scene:'read',practice:true,backend:'codex',id:'thread',rev:1,
       turns:[previous],groups:[{id:'dsh',models:[{id:'mock',efforts:['default'],effort:'default'}]}]}
     if(op==='aiPanelShares')return d.share?{...record,quote}:[record]
     if(op==='aiPanelPreview')return {runtime:{},ticket:'test',prompt:quote,prior:0}
     throw Error('unexpected send')
   }})
 const click=async cx=>{
   root.onclick({target:{closest:()=>({dataset:{cx}})}})
   await new Promise(resolve=>setImmediate(resolve))
 }
 panel.mount({scene:'read',practice:true,box:{append(){}}})
 await panel.ready()
 await click('scope')
 assert.match(sheet,/ disabled/)
 await click('close')
 await click('attach')
 assert.match(sheet,/localQuote/)
 assert.match(sheet,/share:grant/)
 assert.doesNotMatch(sheet,/<img>|明天观测/)
 await click('share:grant')
 assert.match(sheet,/明天观测&lt;\/pre&gt;/)
 await click('useShare:grant')
 assert.match(node('.cx-chips').innerHTML,/&lt;img&gt;/)
 node('textarea').value='问题'
 node('textarea').oninput()
 await click('send')
 assert.equal(calls.at(-1).op,'aiPanelPreview')
 assert.equal(calls.at(-1).d.share,'grant')
 assert.equal(calls.at(-1).d.text,'问题')
 assert.deepEqual([...calls.at(-1).d.omit],[0])
 assert.match(sheet,/确认发送/)
 await click('close')
 await click('remove:0')
 assert.equal(node('.cx-chips').hidden,true)
}
source().then(consumer).then(()=>console.log('OK: explicit knowledge grants, forced preview and protected history'))
  .catch(e=>{console.error(e);process.exitCode=1})
