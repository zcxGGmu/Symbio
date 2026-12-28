const docs=['访谈','大纲','文案','脚本','分镜']
const star=()=>s.project.id%10===0
const shot=(i,j)=>s.chapters[i].shots[j]
const stamp=(i,j=0)=>tc(60*i+10*j)
function proposals(){
 const t=s.project
 return [['给好奇的普通观众，讲清'+t.key,'给第一次接触这个话题的学生','给城市通勤族，多一点生活感'],
 [star()?'从窗边看不见星星的经历讲起':t.desc,'开头先问观众一个问题','从一次反常的实验开始'],
 ['电影感，克制，留出思考的停顿','轻快有趣，不堆术语','强调证据和反例，避免夸大']][s.answers.length]||[]
}
function dialogue(){
 const n=s.answers.length
 return `<div class="row between editorTop"><h2>创作访谈</h2><small>${Math.min(n+1,3)} / 3　·　模拟对话</small></div>
 <div class="scroll" id="talk"><div class="conversation">
 <div class="minihero row">${art(s.project.id%10||12,'mini')}<div><small>本期选题</small><h3>${H(s.project.name)}</h3></div></div>
 ${briefQuestions.slice(0,n+1).map((q,i)=>`<div class="message"><i>${I('spark')}</i><div><b>创作 Agent</b><p>${i?H(['','你说「'+s.answers[0]+'」。我们把这个目标落到第一个镜头里。','我会记下「'+s.answers[1]+'」。最后聊一下声音和画面。'][i]):'我们先聊聊你心里这支片子的样子。'}${q}</p></div></div>${i<n?`<div class="bubble">${H(s.answers[i])}</div>`:''}`).join('')}
 ${n===3?tip('访谈结束。我会用这三条创作要求整理五章大纲和完整旁白，你可以继续逐段调整。'):''}
 </div></div>
 <div class="answer">${n<3?`<div class="row wrap">${proposals().map((x,i)=>B('answer:'+i,x,'','pill')).join('')}</div><div class="compose">${area('answer',s.reply,'输入你的想法，按 Enter 发送…',2)}${B('answer','','send','primary','发送回答')}</div>`:B('again','重新访谈','refresh','outline')} </div>`
}
function draft(){
 const t=s.project
 s.chapters=starScript.map(([title,...lines],i)=>{
 const names=['一个问题','回到现场','做一次对照','另一种解释','再次出发']
 if(!star()){
 title=names[i]+' · '+t.key
 lines=[
 [t.desc,'想象一下，这一幕就发生在你面前。你会先留意哪里？','第一次注意到'+t.key+'，是因为它和想象中不一样。','今天想试个办法。'+t.reason,'先记下你的直觉。','带上这个解释，回到故事发生的地方。'],
 ['把刚才的画面停在这一秒。','最关键的变化发生在什么时候？','如果倒回去，哪些条件在一开始就不同？','这就是讨论'+t.key+'的起点。','我们把观察到的现象和对它的解释分开记录。','现在有了两张清单，接下来，让它们互相核对。'],
 ['第一次保留全部条件，第二次只改变其中一个。','如果刚才的猜测是对的，结果应该怎样变化？','左边是最初的记录，右边是改变条件后的版本。','先看相同的地方。','再看差异。把左右对调，第一印象还一样吗？','这一步还不能直接回答「'+t.name+'」，但能帮我们发现遗漏。'],
 ['现在站到和我们意见不同的人那一边。','同样的记录，能支持另一种解释吗？','讨论'+t.key+'时，值得多问一句。','换个人、换个时间，结果还会一样吗？','如果只保留符合预期的片段，故事就太简单了。','带着这个例外，再看开头。'],
 ['再看一次最初的画面。'+t.desc,'记得你写下的第一个解释吗？','把最有把握的部分圈出来，给还需要证据的地方标上问号。','这个题目从日常小事里打开了另一个角度。','下次遇到'+t.key+'，不妨试试今天的观察方法。','你会从哪里开始？留下自己的观察，我们下期见。']
 ][i]
 }
 if(i===0)lines[0]=s.answers[1].includes('问题')?'如果让你回答「'+t.name+'」，你会怎么说？':s.answers[1].includes('窗边')?lines[0]:s.answers[1]
 if(i===4&&s.answers[0].includes('学生'))lines[4]='现在轮到你了。试着把今天的发现讲给同桌听，看看他会提出什么新问题。'
 return {title,lines,lock:false,shots:lines.map((_,j)=>({art:star()?chapterArt[i][j]:t.id%10,dir:['远景缓推','环境特写','镜头跟随','对照叠化','拉远留白','淡出转场'][j],ref:0}))}
 })
 s.refs.unshift({title:t.src+' · 示例线索',text:t.desc,rights:'待核查'})
 s.styleNote=s.answers[2];s.look=s.answers[2].includes('轻快')?'明亮自然':'电影纪实'
 s.ch=0;s.doc='大纲';drawer=''
}
function invalidate(n){
 s.open=Math.min(s.open,n);s.delivered=false;s.ret=false;s.checks=[]
 if(n<3){s.full=false;s.approved=0;s.skip=[];s.holds=[];s.baked=[];s.tab='计划';s.extra=[];s.title='';s.covers=[];s.intros={}}
 if(n<2){s.versions=[];s.version=0;s.notes=[];s.confirmed=[]}
}
function chapterRail(edit=true){
 return s.chapters.map((c,i)=>`<div class="chapter ${s.ch===i?'on':''}" data-ch="${i}" draggable="${edit&&!c.lock}"><button data-a="${edit?'ch':'jump'}:${i}"><small>${pad(i+1)}　${stamp(i)}</small><span>${H(c.title)}</span></button>${edit?B('lock:'+i,'',c.lock?'lock':'unlock','','锁定或解锁章节'):''}</div>`).join('')
}
function paper(){
 const i=s.ch,c=s.chapters[i]
 if(s.doc==='大纲')return `<div class="paper"><small>内容提案　/　05:00</small><h1>${H(s.project.name)}</h1>${note(s.project.reason)}
 ${s.chapters.map((x,j)=>`<div class="outlineRow">${B('ch:'+j,pad(j+1)+'　'+x.title,x.lock?'lock':'')}<p>${H(x.lines[0])}</p>${B('move:'+j,'上移','','tiny','上移本章',j===0)}${B('rename:'+j,'改章名','pen','tiny')}</div>`).join('')}</div>`
 const kind=s.doc==='文案'
 return `<div class="paper"><small>第 ${pad(i+1)} 章　·　${stamp(i)} – ${stamp(i+1)}</small><h1>${H(c.title)}</h1>
 ${c.lines.map((line,j)=>`<div class="line ${s.line===j?'highlight':''}" data-line="${j}">
 <div class="row between"><small>${stamp(i,j)}　${kind?'旁白':'镜头 '+pad(j+1)+' · 10 秒'}</small><div>${B('ref:'+c.shots[j].ref,'资料 '+(c.shots[j].ref+1),'link','tiny')}${B('cross:'+j,kind?'脚本':'文案','','tiny')}${B((kind?'edit:':'shot:')+j,'','pen','','编辑')}</div></div>
 ${kind?`<p>${H(line)}</p>`:`<div class="row shot">${art(c.shots[j].art,s.doc==='分镜'?'story':'mini')}<div><b>${H(c.shots[j].dir)}</b><p>${H(line)}</p><small>${j===2?'待补实拍 · 预演用示意图':'示意图 · 本地'}　·　预计 1 单位</small></div></div>`}</div>`).join('')}
 ${i<4?B('ch:'+(i+1),'下一章','arrow','outline'):''}</div>`
}
function writing(){
 const n=s.answers.length,ready=s.chapters.length>0,pass=s.confirmed.length
 const action=!ready?n<3?B('answer',n?'回答追问':'回答访谈','send','primary'):B('draft','生成文案与脚本','spark','primary'):
 pass===2?B('go:2','进入 Demo','arrow','primary'):!pass?B('copyOK',s.doc==='文案'?'确认文案':'审阅文案','check','primary'):B('scriptOK',['脚本','分镜'].includes(s.doc)?'确认脚本，准备 Demo':'审阅脚本','check','primary')
 const left=side(`<div class="rail">${titlebar('章节',ready?B('doc:1','大纲','layers','tiny'):'')}
 ${ready?chapterRail():note('访谈结束后，这里会显示可拖动、可锁定的章节。')}<hr>${navItem('library','folder','研究资料',s.refs.length)}${navItem('drafts','history','修改历史',s.drafts.length)}</div>`)
 const right=side(`<div class="stack padded">${titlebar('创作简报',B('doc:0','访谈','spark','tiny'))}
 ${['目标观众','开场与观点','节奏与风格'].map((x,i)=>`<div class="brief"><small>${x}</small><p>${H(s.answers[i]||'等待回答')}</p></div>`).join('')}<hr>
 <h3>制作计划</h3>${note('横屏 16:9 · 5 分钟 · 5 章 · 30 个镜头。预演使用本地图集，正式制作还需补拍 5 个镜头。')}
 ${tip(!ready?'完成访谈后再起草。点击建议即可回答，也可以自由输入。':!pass?'先确认旁白，再逐镜确认脚本。点击段落旁的笔可改写。':pass===1?'文案已确认，请检查每章的镜头与资料引用。':'文案与脚本均已确认。')}
 ${B('library','核查引用与授权','link','outline')}</div>`,true)
 return [main(`${ready?tabs('doc',docs,s.doc):''}${s.doc==='访谈'?dialogue():`<div class="scroll">${paper()}</div>`}`),left,right,action,ready?s.chapters.flatMap(c=>c.lines).join('').length+' 字　·　'+pass+' / 2 已确认　·　修改将使下游预演失效':'访谈纪要　'+n+' / 3']
}
function writable(i){
 if(s.chapters[i].lock){toast('章节已锁定，请先解锁');return false}return true
}
function changeLine(i,j,text){
 const c=s.chapters[i]
 s.drafts.unshift({i,j,title:c.title,old:c.lines[j],text});c.lines[j]=text;s.line=j;invalidate(1)
}
function reorder(a,b){
 if(a===b||s.chapters.slice(Math.min(a,b),Math.max(a,b)+1).some(c=>c.lock))return toast('移动范围内有已锁定的章节')
 s.chapters.splice(b,0,s.chapters.splice(a,1)[0]);s.ch=b;invalidate(1);render()
}
Object.assign(A,{
 answer(k){if(!$('#answer'))return;const v=k===undefined?val('answer'):proposals()[+k]
 if(!v){$('#answer').focus();return toast('点击建议，或输入你的回答')}
 s.answers.push(v);s.reply='';render()},
 again(){modal('重新访谈',note('清空访谈纪要、章节和后续预演。'),'重新开始',()=>{s.answers=[];s.chapters=[];s.drafts=[];invalidate(1)})},
 draft(){run('起草文案与脚本',['整理三条访谈要求','拆分五个章节','编排 30 个镜头'],draft)},
 doc(k){s.doc=docs[k];drawer='';render();if($('.scroll'))$('.scroll').scrollTop=0},
 ch(k){s.ch=+k;s.line=-1;A.doc(['脚本','分镜'].includes(s.doc)?docs.indexOf(s.doc):2)},
 lock(k){s.chapters[k].lock=!s.chapters[k].lock;render()},move(k){reorder(+k,+k-1)},
 rename(k){if(writable(k))modal('编辑章节',box('rename',s.chapters[k].title)+note('修改后需重新确认稿件并制作样片。'),'保存',()=>{if(!val('rename'))return false;s.chapters[k].title=val('rename');invalidate(1)})},
 cross(k){s.line=+k;A.doc(s.doc==='文案'?3:2);$('.highlight')?.scrollIntoView({block:'center'})},
 edit(k){
 const i=s.ch,c=s.chapters[i];if(!writable(i))return
 modal('逐段对比 · '+stamp(i,+k),note('原句')+'<p>'+H(c.lines[k])+'</p>'+field('修改稿',area('newLine',c.lines[k]))+B('shorten','精简为首句','spark','outline')+note('采纳后同步脚本与字幕，需重新确认文稿和制作样片。'),'采纳改写',()=>{if(!val('newLine'))return false;if(val('newLine')!==c.lines[k])changeLine(i,+k,val('newLine'))})
 },
 shorten(){$('#newLine').value=val('newLine').split(/(?<=[。！？])/)[0]},
 drafts(){modal('修改历史',s.drafts.map((x,i)=>`<div class="stack">${note(x.title)}<del>${H(x.old)}</del><p>${H(x.text)}</p>${B('restoreLine:'+i,'恢复原句','history','outline')}</div>`).join('')||empty('暂无改写'))},
 restoreLine(k){const d=s.drafts[k],i=s.chapters.findIndex(c=>c.title===d.title);if(i<0)return toast('章节已改名，请手动核对原句');if(writable(i)){changeLine(i,d.j,d.old);closePop();A.ch(i)}},
 shot(k){
 if(!writable(s.ch))return;const x=shot(s.ch,+k)
 modal('镜头设计 · '+stamp(s.ch,+k),art(x.art,'hero')+field('镜头描述',box('dir',x.dir))+field('关联资料',select('ref',s.refs.map(r=>r.title),s.refs[x.ref].title))+note('改动将重新打开脚本确认，需重做样片。'),'更新镜头',()=>{
 if(x.dir!==val('dir')||x.ref!==$('#ref').selectedIndex){x.dir=val('dir');x.ref=$('#ref').selectedIndex;const copy=s.confirmed.length;invalidate(1);if(copy)s.confirmed=['文案']}
 })},
 library(){modal('研究资料库',s.refs.map((r,i)=>B('ref:'+i,(i+1)+' · '+r.title+' · '+r.rights,'link','outline')).join('')+
 field('添加公开链接或资料名',box('url'))+field('或选择本地文件 · 只记文件名',box('refFile','','','file'))+field('引用原文与定位',area('quote','','粘贴原句和页码'))+field('授权状态',select('rights',['待核查','已获授权','仅供参考'],'待核查')),'加入资料库',()=>{
 const title=val('url')||$('#refFile').files[0]?.name;if(!title){toast('请指定资料');return false}
 s.refs.push({title,text:val('quote'),rights:val('rights')})})},
 ref(k){const r=s.refs[k];modal(r.title,note(r.rights)+'<p>'+H(r.text)+'</p>'+note('引用位置 · '+(s.chapters.flatMap((c,i)=>c.shots.map((x,j)=>x.ref===+k?stamp(i,j):'')).filter(Boolean).join('、')||'未关联')))},
 copyOK(){if(s.doc!=='文案')return A.doc(2);modal('确认完整文案',note('确认五章的旁白稿。接下来请逐镜审阅脚本与分镜。'),'确认文案',()=>{s.confirmed=['文案'];s.doc='脚本';s.ch=0;s.line=-1})},
 scriptOK(){if(!['脚本','分镜'].includes(s.doc))return A.doc(3);modal('确认脚本与分镜',note('已确认文案 · 30 个镜头 · 5 个补拍位。演示使用示意图，待核查资料不可用于实际发布。'),'确认，准备 Demo',()=>{s.confirmed.push('脚本');s.open=s.stage=2;drawer='';pos=0})}
})
document.addEventListener('input',e=>{if(e.target.id==='answer'){s.reply=e.target.value;save()}})
document.addEventListener('keydown',e=>{if(e.target.id==='answer'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();A.answer()}})
document.addEventListener('dragstart',e=>{const c=e.target.closest('[data-ch]');if(c)e.dataTransfer.setData('text/plain',c.dataset.ch)})
document.addEventListener('dragover',e=>{if(e.target.closest('[data-ch]'))e.preventDefault()})
document.addEventListener('drop',e=>{const c=e.target.closest('[data-ch]'),a=e.dataTransfer.getData('text/plain');if(c&&s.stage===1&&/^[0-4]$/.test(a)){e.preventDefault();reorder(+a,+c.dataset.ch)}})
