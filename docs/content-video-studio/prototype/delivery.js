const pages=['计划','全片','标题简介','封面','交付']
const checks=['已审阅全片动态分镜与声音状态','已核对标题、简介、章节和双比例封面','了解素材与引用仅供演示，未获发布授权']
function titles(){
 const t=s.project
 return star()?[t.name,'谁偷走了城市的星空？','我追着一束路灯，找到了消失的银河','如果城市熄灯一分钟','我们还记得银河的样子吗？','夜晚没有变短，黑夜却变少了','把夜空还给夜晚','我们点亮了城市，也点亮了天空','一盏路灯，如何藏起亿万颗星星？','去山顶，找回小时候的夜空']:
 [t.name,t.short,'重新认识'+t.key,'关于'+t.key+'，你忽略了什么？',t.key+'背后的日常','如果再看一眼'+t.key,'从一次实验说起 · '+t.key,'五分钟，读懂'+t.key,'看见'+t.key+'的另一面','先别急着回答 · '+t.key]
}
function initPackage(){
 s.title=titles()[0];s.extra=[];s.ch=0;s.chosen=0
 s.covers=['留白叙事','城市近景','现场观察'].map((name,i)=>({name,pair:[0,1].map(r=>({
 pic:star()?[12,13,15][i]:s.project.id%10,text:star()?['消失的星空','谁点亮了夜空','把夜晚还给星星'][i]:titles()[i+1],x:r?52:38,y:50,size:100,lock:false
 }))}))
 for(const p of ['哔哩哔哩','YouTube'])s.intros[p]=(p==='哔哩哔哩'?s.project.desc+' 你会怎么回答？欢迎在评论区分享。':s.project.reason+'\n\n章节索引')+'\n'+s.chapters.map((c,i)=>stamp(i)+'  '+c.title).join('\n')+'\n\n参考线索（待核查） · '+s.refs.map(r=>r.title).join(' / ')+'\n#'+s.project.key+' #'+s.project.cat
}
function cover(pic,r){
 return `<div class="cover ratio${r}" style="--sz:${pic.size/100};--x:${pic.x}%;--y:${pic.y}%">
 ${art(pic.pic,'coverArt')}<div class="coverText"><small>SYMBIO　 /　 ${r?'16:9':'4:3'}</small><strong>${H(pic.text)}</strong></div>${pic.lock?I('lock'):''}</div>`
}
function pair(){
 return `<div class="pair">${s.covers[s.chosen].pair.map((x,i)=>`<div>${cover(x,i)}${B('crop:'+i,i?'编辑 16:9':'编辑 4:3','pen','tiny')}</div>`).join('')}</div>`
}
function plan(){
 return `<div class="padded stack">${titlebar('全片制作计划',B('tab:1','预览时间轴','play','outline'))}
 ${tip('已确认 Demo v'+s.approved+' · 继承 '+tc(s.offset)+' – '+tc(s.offset+120)+'，沿用 '+s.look+'。其余 18 个镜头预计消耗 18 单位，演示不计费。')}
 ${s.chapters.map((c,i)=>{
 const frozen=i>=s.offset/60&&i<s.offset/60+2
 return `<div class="planRow row">${art(atTime(i*60).pic,'mini')}<div class="spacer"><small>${stamp(i)}　/　01:00</small><h3>${H(c.title)}</h3></div>
 <small>${frozen?'沿用样片':s.skip.includes(i)?'待补':s.full?'已完成':'待制作'}</small>
 ${B('jump:'+i,'','play','','预览本章')}${B('hold:'+i,'',frozen||s.holds.includes(i)?'lock':'unlock','','锁定或解锁章节',frozen)}
 ${!frozen?B('skip:'+i,s.skip.includes(i)?'恢复':'跳过','','tiny','',s.holds.includes(i)):''}</div>`
 }).join('')}</div>`
}
function packageText(){
 return `<div class="padded stack">${titlebar('标题与简介',select('platform',['哔哩哔哩','YouTube'],s.platform))}
 ${field('发布标题 · 可直接编辑',box('titleText',s.title))}
 <div class="row between"><h3>创意备选 · 10</h3>${B('compose','组合两条','compare','tiny')}</div>
 <div class="titleList">${titles().map((x,i)=>B('title:'+i,x,'',x===s.title?'on':'')).join('')}</div>
 ${field(s.platform+' 简介 · 分平台保存',area('intro',s.intros[s.platform],'',10))}</div>`
}
function coverPage(){
 return `<div class="padded stack">${titlebar('封面设计',B('pair','预览缩略图','eye','outline'))}
 <div class="grid3">${s.covers.map((c,i)=>`<button data-a="concept:${i}" class="concept ${s.chosen===i?'on':''}">${cover(c.pair[1],1)}${c.name}</button>`).join('')}</div>
 <h3>${s.covers[s.chosen].name} · 两种构图</h3>${pair()}${note('两个画幅可分别调整标题、构图与字号。冻结后需先解锁才可修改。')}</div>`
}
function faults(){
 let errors=[]
 if(!s.full||s.skip.length)errors.push(['尚有章节未制作',0])
 if(!s.title.trim()||!s.intros[s.platform].trim())errors.push(['请补齐标题与简介',2])
 if(!s.chapters.every((c,i)=>s.intros[s.platform].includes(stamp(i))))errors.push(['简介缺少章节时间码',2])
 if(s.covers[s.chosen].pair.some(x=>!x.text.trim()))errors.push(['封面标题为空',3])
 return errors
}
function deliveryPage(){
 return `<div class="padded stack">${titlebar(s.delivered?'已验收 · 演示交付':'交付中心',B('jump:0','播放全片','play','outline'))}
 <h1>${H(s.title)}</h1>${pair()}<div class="brief"><h3>${H(s.platform)} · 简介</h3><p class="pre">${H(s.intros[s.platform])}</p></div>
 <h3>本地检查</h3>${faults().map(([x,i])=>B('tab:'+i,x,'flag','outline')).join('')||tip('五章齐全，标题、章节时间码和两种画幅已填写。')}
 ${note('未检测真实响度、画质或版权。'+audioNote())}<h3>人工验收</h3>
 ${checks.map((x,i)=>tick('qc'+i,x,s.checks.includes(i))).join('')}
 ${s.delivered?B('package','查看交付清单与导出','download','primary'):B('accept','验收演示版本','check','outline')}</div>`
}
function delivery(){
 const left=side(`<div class="rail"><h3>全片章节</h3>${chapterRail(false)}<hr>${navItem('tab:2','pen','标题与简介')}${navItem('tab:3','layers','封面设计')}${navItem('tab:4','folder','交付中心')}</div>`)
 const i=pages.indexOf(s.tab),right=side(`<div class="padded stack">${titlebar('制作进度',B('queue','','layers','','任务记录'))}
 ${art(s.project.id%10||12,'hero')}<h2>${H(s.project.name)}</h2>
 <progress max="5" value="${s.full?5:2}"></progress>
 ${note((s.full?'5 / 5':'2 / 5')+' 章　·　05:00　·　16:9')}
 ${['文案与脚本','Demo v'+s.approved,'完整视频','标题简介','双比例封面','人工验收'].map((n,j)=>`<div class="row between">${n}<small class="accent">${j<2?'已确认':j===2?s.full?'已预演':'待制作':j===5?s.delivered?'已验收':s.checks.length+' / 3':'可编辑'}</small></div>`).join('')}
 <hr>${tip(['确认样片的两个章节已锁定。可逐章预览，再制作剩余内容。','拖动时间轴复查各章。预演使用示意图片与脚本字幕。','点击一个标题直接采用。平台切换会保留各自的简介。','选择一个创意，再分别微调横版和 4:3 构图。','仅交付本地评审材料，未编码 MP4，也不会在平台发布。'][i])}
 ${s.delivered?B('sendMedia','回传自媒体 · 模拟','send','outline'):''}</div>`,true)
 const cta=i===4?s.delivered?B('package','查看交付包','download','primary'):B('accept','验收演示版本','check','primary'):
 !s.full?B('makeFull','制作完整视频','play','primary'):B('tab:'+Math.max(2,i+1),['设计标题与简介','设计标题与简介','设计双比例封面','进入交付中心'][i],'arrow','primary reverse')
 return [main(tabs('tab',pages,s.tab)+(i===1?film()+timeline():`<div class="scroll">${[plan,null,packageText,coverPage,deliveryPage][i]()}</div>`),i===1?'editPanel':''),left,right,cta,'全片预演　·　05:00　·　'+s.platform+'　·　'+audioNote()]
}
function download(name,text,type){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
function subtitles(){
 const time=t=>'00:'+tc(t)+',000'
 return s.chapters.flatMap((c,i)=>c.lines.map((x,j)=>{const n=i*6+j;return (n+1)+'\n'+time(n*10)+' --> '+time(n*10+10)+'\n'+x+'\n'})).join('\n')
}
function drawCover(r){
 const x=s.covers[s.chosen].pair[r],img=new Image(),canvas=document.createElement('canvas')
 canvas.height=1080;canvas.width=r?1920:1440
 img.onload=()=>{
 const ctx=canvas.getContext('2d'),j=x.pic%12,w=img.width/(x.pic<12?4:2),h=img.height/(x.pic<12?3:2)
 const srcW=Math.min(w,canvas.width/1080*h)/1.22,srcH=srcW/canvas.width*1080
 ctx.drawImage(img,(j%(x.pic<12?4:2))*w+(w-srcW)*x.x/100,Math.floor(j/(x.pic<12?4:2))*h+(h-srcH)*x.y/100,srcW,srcH,0,0,canvas.width,1080)
 const g=ctx.createLinearGradient(0,0,canvas.width,0);g.addColorStop(0,'#071622cf');g.addColorStop(1,'#07162210');ctx.fillStyle=g;ctx.fillRect(0,0,canvas.width,1080)
 ctx.fillStyle='#fff';ctx.font='bold 40px sans-serif';ctx.fillText('SYMBIO     /     '+(r?'16:9':'4:3'),95,400)
 ctx.font='bold '+(x.size*1.55)+'px sans-serif';ctx.fillText(x.text,90,610,canvas.width-180)
 try{const a=document.createElement('a');a.href=canvas.toDataURL();a.download='cover-'+(r?'16-9':'4-3')+'.png';a.click()}catch{toast('浏览器限制本地图像导出，请使用单文件预览版')}
 };img.src=artFiles[+(x.pic>=12)]
}
Object.assign(A,{
 tab(k){s.tab=pages[k];drawer='';render();if($('.scroll'))$('.scroll').scrollTop=0},
 jump(k){s.ch=+k;pos=60*k;A.tab(1);play()},
 hold(k){toggle(s.holds,+k);render()},skip(k){toggle(s.skip,+k);s.full=false;invalidate(3);render()},
 makeFull(){if(s.skip.length){A.tab(0);return toast('请先恢复跳过的章节')}
 run('全片预演',['复用已确认样片','补齐其余三章','合成时间轴','准备标题与双比例封面'],()=>{s.full=true;s.tab='全片';pos=0;drawer=''})},
 title(k){s.title=titles()[k];invalidate(3);render()},
 compose(){modal('组合标题',field('前半句',select('first',titles(),titles()[0]))+field('副标题',select('second',titles(),titles()[1])),'组合并使用',()=>{s.title=val('first')+'｜'+val('second');invalidate(3)})},
 concept(k){s.chosen=+k;invalidate(3);render()},
 pair(){modal('缩略图预览',pair())},
 crop(k){
 const x=s.covers[s.chosen].pair[k]
 modal('调整 '+(+k?'16:9':'4:3')+' 封面',`<div id="coverPreview">${cover(x,+k)}</div>${field('封面标题',box('coverTitle',x.text))}<div class="grid3">${field('水平取景',box('cx',x.x,'','range'))}${field('垂直取景',box('cy',x.y,'','range'))}${field('字号',box('csize',x.size,'','range','min=55 max=140'))}</div>${tick('freeze','锁定此构图',x.lock)}`,'应用构图',()=>{
 if(x.lock&&$('#freeze').checked){toast('请先解锁此构图');return false}
 Object.assign(x,readCrop(),{lock:$('#freeze').checked});invalidate(3)
 })
 $('#coverPreview').dataset.r=k
 },
 accept(){
 if(faults().length){A.tab(4);return toast('请先处理本地检查项')}
 if(s.checks.length!==3){A.tab(4);$('.scroll').scrollTop=$('.scroll').scrollHeight;return toast('请完成下方三项人工验收')}
 modal('确认交付演示版',note(s.title+' · Demo v'+s.approved+' · 05:00')+tip('验收只记录此原型中的选择。导出含分镜、字幕与封面，不会触发真实发布或正式开发。'),'确认验收',()=>{s.delivered=true;s.accepted=new Date().toLocaleString();render();A.package();return false})
 },
 package(){modal('交付包 · 已验收',`<h2>${H(s.title)}</h2>${note(s.accepted+' · 5 章 / 30 镜 · '+s.platform)}
 ${tip('这是本机评审包。动态分镜可在工作台回看，未输出 MP4。文件由浏览器保存到下载位置。')}
 ${B('jumpClose','回看全片','play','outline')}${artFiles[0].startsWith('data:')?B('reviewExport','可播放的动态分镜 · 无声 HTML','film','outline'):''}${B('manifest','交付清单与脚本文案 · JSON','download','outline')}${B('srt','时间轴字幕 · SRT','download','outline')}
 <div class="grid2">${B('saveCover:0','4:3 封面','download','outline')}${B('saveCover:1','16:9 封面','download','outline')}</div>${B('sendMedia',s.ret?'查看自媒体收件箱':'回传自媒体 · 模拟','send','primary')}`)},
 jumpClose(){closePop();A.jump(0)},sendMedia(){s.ret=true;s.media=true;render();A.media()},
 manifest(){download('symbio-review.json',JSON.stringify({notice:'离线原型 · 仅供评审',title:s.title,intros:s.intros,chapters:s.chapters,cover:s.covers[s.chosen],demo:s.approved,version:revision(),fullEdits:s.extra,time:s.accepted,checks},null,2),'application/json')},
 srt(){download('symbio.srt',subtitles(),'text/plain;charset=utf-8')},saveCover(k){drawCover(+k)}
})
function readCrop(){return {text:val('coverTitle'),x:+val('cx'),y:+val('cy'),size:+val('csize')}}
document.addEventListener('input',e=>{
 const id=e.target.id
 if(['coverTitle','cx','cy','csize'].includes(id)){const p=$('#coverPreview'),r=+p.dataset.r;p.innerHTML=cover({...s.covers[s.chosen].pair[r],...readCrop()},r)}
 if(['titleText','intro'].includes(id)){
 if(id==='titleText')s.title=e.target.value;else s.intros[s.platform]=e.target.value
 invalidate(3);save()
 }
})
document.addEventListener('change',e=>{
 if(e.target.id==='platform'){s.platform=e.target.value;invalidate(3);render()}
 if(e.target.id.startsWith('qc')){toggle(s.checks,+e.target.id.slice(2));s.delivered=false;s.ret=false;render()}
})
