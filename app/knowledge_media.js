'use strict'
// A source is filed locally before any text is approved for the DSH request.
const KnowledgeMedia=(()=>{
 const clock=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].map(n=>String(n).padStart(2,'0')).join(':')
 function connect(x,{call,button,live,list,read,reset}){
   const request=(op,data)=>call(x,'Media'+op,data)
   const wrap=(title,content)=>'<div class="stack kv"><h2>'+html(title)+'</h2>'+content+'</div>'
   const tab=(code,label,selected)=>button(code,label,'','',selected?'on':'')
   const updates=KnowledgeIncrement.connect(x,{button,call,request,live,show,status})
   let draft
   function form(blog=false){
     const video=field('kvPath','本地视频路径','',0,'选择文件或粘贴绝对路径','text',4096)+
       button('kvPick','从访达选择视频','folder')+
       field('kvTitle','材料标题（可选）','',0,'默认使用文件名','text',250)+
       '<label>配套字幕（可选）<input id="kvSub" type="file" accept=".srt,.vtt"></label>'+
       '<small>无字幕时使用本机中文语音识别。再次选择相同文件可恢复原片关联。原片保留在当前位置，播放时需连接原磁盘。建议使用本机可播放的 MP4 或 MOV。</small>'+
       '<label class="kv-check"><input type="checkbox" id="kvScreen"> 每分钟识别一次画面文字，适合演示、课程与录屏</label>'+
       '<div id="kvMore" hidden>'+field('kvExtra','额外取样时间（可选，用空格分隔）','',0,'00:12:06 01:06:31','text',600)+'</div>'
     modal(wrap('从素材到长文',
       '<div class="rv-actions">'+tab('kvVideo','本机视频',!blog)+tab('kvBlog','博客文章',blog)+'</div>'+
       (blog?field('kvUrl','公开博客网址','',0,'https://…','url',1500)+
        '<small>提取公开 HTML 正文并按段落定位。登录页、视频播放页和动态加载的内容可能无法提取。</small>':video)+
       field('kvFolder','保存到知识目录',x.folder||'个人 Agent / 工作台研究',0,'使用 / 分层','text',80)+
       '<small>先保存原文，核对后再决定哪些内容发送给 DSH。此步骤不调用模型服务。</small>'),
       blog?'提取并保存正文':'提取并保存时间轴',async()=>{
         const folder=val('kvFolder')
         const sub=$('kvSub')?.files[0]
         if(sub?.size>430000)throw Error('字幕超过 430 KB，请拆分后导入。')
         const data=blog?{url:val('kvUrl')}:{path:val('kvPath'),title:val('kvTitle'),subtitles:sub?await sub.text():'',
           screen:$('kvScreen').checked,extra:val('kvExtra')}
         if(!folder||!(blog?data.url:data.path))throw Error('请填写来源和保存目录。')
         await request('Import',{...data,folder})
         if(live())await status()
       })
     if(!blog)$('kvScreen').onchange=e=>{$('kvMore').hidden=!e.target.checked}
   }
   async function show(result){
     $('pop').close()
     reset(x);x.briefHome=false
     await list(x)
     if(!live())return
     await read(x,result.id,{folder:result.folder,repoVersion:result.pending})
     x.actions.filed?.(x.folder)
   }
   async function status(){
     const task=await request('Status')
     if(!live())return
     if(!task.id)return form()
     if(task.running){
       modal(wrap('正在处理','<p id="kvJob">'+html(task.status)+'</p><progress></progress>'+
         '<small>可关闭窗口继续阅读，再点「视频 / 博客写长文」查看进度。请保持应用运行。</small>'))
       const job=$('kvJob')
       setTimeout(()=>{
         if(live()&&$('pop').open&&$('kvJob')===job)status().catch(e=>toast(e.message))
       },1500)
       return
     }
     if(task.error){
       await request('Done',{job:task.id})
       return modal(wrap('本次未完成','<p>'+html(task.error)+'</p><small>已保存的来源可在书架重新打开。</small>'+button('kvVideo','重新选择视频')+button('kvBlog','输入博客链接')))
     }
     if(task.incremental)return updates.review(task)
     if(task.draft)return editor(task)
     await show(task.result)
     await request('Done',{job:task.id})
     toast(task.result.pending?'已提取新版本，请先核对版本。':'来源已入库。核对原文后点「用 DSH 写长文」。')
   }
   function study(){
     const row=x.doc,v=row.versions[x.v-1],count=v.body.split('\n\n').length
     modal(wrap('用 DSH 写长文','<b>'+html(v.title)+'</b>'+
        field('kvFocus','想解决什么问题？','拆解关键做法，结合我正在做的个人 Agent 系统，给出具体改进和验收方法。',3,'','text',800)+
        '<div class="duo">'+field('kvStart','起始段',1,0,'','number')+field('kvEnd','结束段',count,0,'','number')+'</div>'+
        field('kvInclude','只读这些段（可选）','',0,'例如 2,9-11,23-26，留空读取整个范围','text',1200)+
        '<small>共 '+count+' 段。可只研读感兴趣的部分，或跳过无关内容。一次最多 85000 字，下一步可以检查发送内容。</small>'),
        '预览发送内容',async()=>{
          const selection={id:row.id,rev:row.rev,focus:val('kvFocus'),include:val('kvInclude'),start:Number(val('kvStart')),end:Number(val('kvEnd'))}
          const plan=await request('Preview',selection)
          if(!live())return
          if(!plan.ticket)throw Error(plan.runtime.error||'请先配置 DSH。')
          modal(wrap('确认研读范围','<b>'+html(plan.runtime.model)+' · '+plan.prompt.length+' 字</b>'+
            '<p>以下文字将发送给当前 DSH 服务，可能产生费用。请检查人名、聊天内容和画面识字中的隐私信息。原始视频和截图留在本机。</p>'+
            '<pre>'+html(plan.instructions+'\n\n'+plan.prompt)+'</pre>'),'发送给 DSH',async()=>{
              await request('Generate',{...selection,ticket:plan.ticket})
              if(live())await status()
            })
        })
   }
   function editor(task){
     if(draft?.id!==task.id)draft={id:task.id,...task.result}
     const finish=()=>request('Done',{job:task.id})
     modal(wrap('核对长文草稿','<small>'+html(draft.model)+' · 仅本次运行保留草稿。保存后在原目录新建独立文章。</small>'+
       (draft.warning?'<p role="alert">'+html(draft.warning)+'</p>':'')+
       field('kvHeading','标题',draft.title,0,'','text',250)+
       field('kvText','正文',draft.body,16,'','text',100000)+
       '<small>保留 [1:s段号] 引用。保存时会核对原文编号，视频引用自动变为可播放的时间码。</small>'+
       button('kvDiscard','放弃草稿','',task.id)),'保存到知识库',async()=>{
         const res=await request('Save',{...task.selection,title:val('kvHeading'),body:val('kvText')})
         await finish()
         draft=null
         if(live())await show(res)
       })
     $('kvHeading').oninput=e=>{draft.title=e.target.value}
     $('kvText').oninput=e=>{draft.body=e.target.value}
   }
   async function play(key){
     const [id,v,n]=key.split(':')
     const data=await request('Play',{id,version:Number(v),unit:Number(n)})
     if(!live())return
     modal(wrap(data.title,'<video id="kvPlayer" controls playsinline preload="metadata"></video>'+
       '<small id="kvPoint"></small><div id="kvNear">'+data.nearby.map(c=>
         '<button type="button" data-unit="'+c.unit+'"><b>'+c.label+'</b><span>'+html(c.text)+'</span></button>').join('')+'</div>'))
     const player=$('kvPlayer')
     function seek(cue){
       player.currentTime=cue.seconds
       $('kvPoint').textContent='原片定位 · '+cue.label+'　选择下方相邻片段可切换位置'
       for(const b of $('kvNear').children)b.classList.toggle('on',Number(b.dataset.unit)===cue.unit)
       player.play().catch(()=>{})
     }
     for(const [i,b] of [...$('kvNear').children].entries())b.onclick=()=>seek(data.nearby[i])
     player.onloadedmetadata=()=>seek(data.nearby.find(c=>c.unit===Number(n)))
     player.onerror=()=>{if(player.isConnected)$('kvPoint').textContent='原片 '+clock(data.seconds)+' · 无法播放，请检查磁盘连接和播放器编码支持。'}
     player.src=data.url
     $('pop').addEventListener('close',()=>{player.pause();player.removeAttribute('src');player.load()},{once:true})
   }
   function segments(v){
     const key=x.doc.id+':'+x.v+':'
     return v.body.split('\n\n').map((part,i)=>'<section class="kd-segment" id="kdUnit'+(i+1)+'"><small>'+(i+1)+'　'+
       button('kvPlay','▶ '+clock(v.origin.cues[i][0]),'',key+(i+1),'kd-ref')+'</small><p>'+html(part)+'</p></section>').join('')
   }
   async function action(a,k){
     if(a==='kvOpen')return status()
     if(a==='kvExtend')return updates.choose(k)
     if(a==='kvCompare')return updates.compare()
     if(a==='kvVideo'||a==='kvBlog')return form(a==='kvBlog')
     if(a==='kvPick'){
       const res=await request('Choose')
       if(res.path&&$('kvPath'))$('kvPath').value=res.path
     }
     if(a==='kvStudy'){
       if((await request('Status')).id)return status()
       if(live())return study()
     }
     if(a==='kvPlay')return play(k)
     if(a==='kvDiscard'&&confirm('放弃未保存的长文？')){
       await request('Done',{job:k});draft=null;$('pop').close()
     }
   }
   function tools(v){
     if(['Video','HTML'].includes(v.origin?.reader))
       return button('kvStudy','用 DSH 写长文','write','','on')+button('kvExtend','增量更新已有长文','write')
     if(v.sources?.length&&x.doc.kind==='研究报告')
       return button('kvExtend','从视频 / 博客增量更新','write',x.doc.id,'on')
     return ''
   }
   return {action,segments,tools}
 }
 return {connect}
})()
