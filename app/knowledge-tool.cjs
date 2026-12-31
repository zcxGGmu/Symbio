// The headless panel binds a private per-turn channel. The Web client has a live session.
// The private channel transports proposals and receipts. It cannot grant approval.
'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const string=description=>({type:'string',description})
const titles={resumeResearch:'提供专题进度',recordResearch:'追加专题进展',planResearch:'保存研究计划',research:'创建研究专题',find:'检索本地资料',classify:'分类建议与查重',versions:'查看版本号',useVersion:'切换当前版本',batch:'批量收录',createNote:'新建 Markdown 文档',appendNote:'追加 Markdown 正文',editNote:'改写 Markdown 正文',
  files:'浏览仓库文件',fileText:'阅读仓库文件',delete:'从目录删除文章',trash:'查看回收站',restore:'恢复文章',search:'搜索公开来源',inspect:'提取公开原文',watch:'跟踪目录',unwatch:'停止跟踪',folder:'新建目录',list:'查看目录与标题',discover:'检索公开论文和资讯',collect:'收录候选',
  renameFolder:'重命名文件夹',moveFolder:'移动文件夹',
  audit:'独立复核报告',vision:'多模态图表研读',read:'读取目录材料',report:'保存研究报告',revise:'修订研究报告',link:'关联到目录',move:'移动材料'}
async function request(args,exec){
 const session=process.env.SYMBIO_KNOWLEDGE_SESSION||exec.agent?.session?.id
 if(!session||!process.env.SYMBIO_CHANNEL)throw Error('知识会话未绑定')
 const key=randomUUID().replaceAll('-','')+'.json'
 const file=prefix=>path.join(process.env.SYMBIO_CHANNEL,prefix+key)
 const signal=file('request-'),answer=file('answer-'),tmp=file('send-')
 try{
   await fs.writeFile(tmp,JSON.stringify({session,args}),{flag:'wx',mode:0o600})
   await fs.rename(tmp,signal)
   for(let i=0;i<11100;i++){
     if(exec.signal?.aborted)throw Error('知识操作已取消')
     try{
       const response=await fs.readFile(answer,'utf8')
       if(JSON.parse(response).stopTurn)exec.agent.cancel({kind:'user',keepInbox:true})
       return response
     }catch(e){if(e.code!=='ENOENT')throw e}
     await new Promise(resolve=>setTimeout(resolve,200))
   }
   throw Error('等待知识工作台超时')
 }finally{
   await fs.unlink(signal).catch(()=>{})
   await fs.unlink(answer).catch(()=>{})
   await fs.unlink(tmp).catch(()=>{})
 }
}
module.exports={
 request,
 name:'symbio-knowledge',inject:['tools'],
 apply(ctx){
   ctx.tools.register({
     name:'symbio_knowledge',host:'independent',timeoutMs:2250000,
     description:'知识收集工作台。执行前说明计划。每次仅一个操作。检索、访问、列目录、读正文、续读、读图和复核直接执行，无需询问。写入由工作台确认。folder 建目录，renameFolder 重命名整个文件夹，moveFolder 移动整个文件夹。后两者用 folder 指定完整原路径，delete 按 folder 与非空 ids 批量删除直属文章，trash 按 folder 查回收站，restore 按原 folder 和 ids 恢复。仅在用户明确要求时执行删除或恢复。find 检索本地当前版本，classify 给出分类与查重线索，默认按选中目录，传空 folder 查本区。均可传 folder、ids 过滤，skip 翻页。search 联网搜索公开候选，inspect 提交原文确认，GitHub 默认保存整仓 ZIP。单纯收集时不要读后总结或写报告。用户要求分析后可用 files 查仓库目录、fileText 读指定文件，都用单个 ids。discover 检索公开候选，collect 单篇收录，batch 同一目录批量收录，传 urls 或 candidates 其中一组，最多 8 份，list 查看目录和标题，read 读取文字，vision 独立看图并读取指定页文字（单篇 PDF 的 ids、pages 必填，1–3 页），report 保存报告，audit 用 target 对已保存的报告独立复核，revise 修订，link 关联，move 移动，watch 设置目录跟踪，unwatch 取消跟踪。createNote 提交普通 Markdown 文档，传 folder、title、body。编辑前用 read 核对文档，appendNote 仅传追加内容，editNote 须完整读取后提交全文。versions 查询 target 版本，useVersion 指定 target 和 version 切换。用户拒绝后停止。',
     parameters:{type:'object',additionalProperties:false,required:['action','plan'],properties:{
       action:{type:'string',enum:Object.keys(titles)},plan:string('向用户说明整体计划和本步目的'),
       folder:string('目录名，可用 / 分层。读取时默认当前目录，在全部资料中指定单篇 ids 可省略。新建时必填'),
       name:string('renameFolder 新末级名称'),destination:string('moveFolder 目标上级完整路径，移回顶层传空字符串'),
       engine:{type:'string',enum:['web','papers','code'],description:'search 可选，分别为全网、arXiv、GitHub。默认全网'},
       url:string('inspect 必填，一篇原文的公开 HTTPS 地址，项目请提供 GitHub 仓库首页'),
       urls:{type:'array',minItems:1,maxItems:8,items:string('batch 的公开 HTTPS 原始链接')},
       candidates:{type:'array',minItems:1,maxItems:8,items:string('batch 的本次 discover 候选 key')},
       ref:string('GitHub 分支、标签或提交，缺省使用默认分支 HEAD'),
       readmeOnly:{type:'boolean',description:'仅用户明确只需 README 时为 true，默认 false'},
       file:{type:'integer',description:'fileText 必填，使用当前阅读快照或 files 返回的文件编号'},
       part:{type:'integer',description:'fileText 默认从 1 开始，续读用 nextPart'},
       kind:string('find 资料类型，如论文、文章、项目、研究报告、视频或 Markdown'),
       source:string('find 本地作者或域名'),since:string('find 首次收录起日 YYYY-MM-DD'),until:string('find 首次收录止日 YYYY-MM-DD'),
       query:string('find 的本地关键词或短语用逗号分隔。search 必填公开关键词。discover 和 watch 必填，用逗号分隔中英文同义词，匹配任意一个。files 可按路径过滤，list 可按标题、正文、类型或目录检索，只返回目录与材料信息'),
       candidate:string('collect 必填，本次 discover 返回的一条 key'),
       version:{type:'integer',minimum:1,description:'useVersion 版本号'},
       target:string('versions、useVersion、audit、revise、link、move、appendNote、editNote 的本地目标文章 id'),
       ids:{type:'array',description:'delete 和 restore 必填已核对的文章 id 列表，最多 80 篇。read 可选文章 id 列表，默认当前目录前 20 份。report 和 revise 必填，按 [1] [2] 顺序列已读依据 id',items:{type:'string'}},
       pages:{type:'array',items:{type:'integer'},description:'read 指定一篇 PDF 的页码，例如 [2,14]。超长时请分批。'},
       skip:{type:'integer',description:'files 或 read 跳过的条数，默认 0，续读使用 nextSkip'},
       offset:{type:'integer',description:'read 正文起点，续读用该文 nextOffset 和单个 ids。已读定位符在同版本内累计'},
       steps:{type:'array',minItems:1,maxItems:50,items:{type:'object',additionalProperties:false,required:['source'],
         properties:{source:string('公开链接或 papers:、code:、web: 检索词'),sub:string('相对子目录')}}},
       report:{type:'boolean',description:'planResearch 是否在收录后核订报告'},
       title:string('报告、文档或专题名称'),body:string('research 的研究问题，或 Markdown 正文。报告按 ids 引用已读页 [1:p2]、网页/项目段落 [2:s5]，仓库文件引用 [1:r12.1]，图表单独一行 [1:f1] 或 [1:t2]，无定位符旧材料用 [3]')
     }},
     output:{schema:{type:'string'},render:(_,value)=>[{type:'text',text:value}]},
     execute:request,
     presentCall:args=>({card:'generic',title:titles[args.action]||'知识收集',kind:'other',rawInput:args.plan})
   })
 }
}
