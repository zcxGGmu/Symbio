#if QA
import Foundation
import AppKit
import AVFoundation
import WebKit
let artifacts=URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
func trace(_ args:Any...){print(clockNow(),args);fflush(stdout)}
extension SymbioVoice{
 func qaBegin(_ useMic: Bool){
    trace("synthetic start")
    live.stop();live.overrideTest=true;live.isStarting=true
    do{
       try live.configure(false,false,live.generation)
       live.engine?.mainMixerNode.outputVolume=0
       live.mic=useMic;live.aec=useMic
       live.tickTimer=Timer.scheduledTimer(withTimeInterval:0.045,repeats:true){[weak self] _ in self?.live.tick()}
       if useMic{live.newEar()}else{live.ready()}
    }catch{trace("setup error",error)}
 }
 func qaStart(){
    // A covered WKWebView suspends its display link. This synthetic fixture supplies
    // a foreground page and clock in the QA binary only. Release visibility is
    // independently exercised by the browser tests and the actual AppKit shell.
    let screen = WKUserScript(source: """
      const realHidden=Object.getOwnPropertyDescriptor(Document.prototype,"hidden")?.get
      if(realHidden) {
        Object.defineProperty(document,"hidden",{get(){return false}})
        const nativeFrame=window.requestAnimationFrame.bind(window)
        const nativeCancel=window.cancelAnimationFrame.bind(window)
        window.requestAnimationFrame=callback=>realHidden.call(document)
          ?-setTimeout(()=>callback(performance.now()),40):nativeFrame(callback)
        window.cancelAnimationFrame=id=>id<0?clearTimeout(-id):nativeCancel(id)
      }
      """,injectionTime:.atDocumentStart,forMainFrameOnly:true)
    board?.configuration.userContentController.addUserScript(screen)
    Task { @MainActor in
      @MainActor func pause(_ seconds:Double) async { try? await Task.sleep(for:.seconds(seconds)) }
      @MainActor func snap(_ name:String) async {
         if let image=try? await board!.takeSnapshot(configuration:nil),let bytes=image.tiffRepresentation,let png=NSBitmapImageRep(data:bytes)?.representation(using:.png,properties:[:]){try? png.write(to:artifacts.appendingPathComponent(name+".png"))}
      }
      @MainActor func js(_ s:String)async->String{
         do{return String(describing:try await board!.evaluateJavaScript(s) ?? "nil")}catch{trace(error);return "error"}
      }
      @MainActor func wait(_ expr:String,_ timeout:Double=12)async{
        let start=clockNow()
        while clockNow()-start<timeout{
          if await js("Boolean(\(expr))")=="1"{return}

          await pause(0.12)
        }
        trace("timeout",expr,await js("JSON.stringify([document.hidden,document.body?.innerText.slice(0,900)])"))
        NSApp.terminate(nil)
      }
      @MainActor func feed(_ name:String)async{
         trace("fixture",name)
         guard let f=try? AVAudioFile(forReading:artifacts.appendingPathComponent(name+".aiff")), let c=AVAudioConverter(from:f.processingFormat,to:speechFormat) else{return}
         for _ in 1...4{
           let b=AVAudioPCMBuffer(pcmFormat:speechFormat,frameCapacity:800)!;b.frameLength=800;memset(b.int16ChannelData![0],0,1600);live.feed(b)
         }
         while f.framePosition<f.length{
           let line=AVAudioPCMBuffer(pcmFormat:f.processingFormat,frameCapacity:1103)!
           try? f.read(into:line)
           if let b=converted(line,c){live.feed(b)}
           await pause(0.045)
         }
         for _ in 1...32{
           let b=AVAudioPCMBuffer(pcmFormat:speechFormat,frameCapacity:800)!;b.frameLength=800;memset(b.int16ChannelData![0],0,1600);live.feed(b);await pause(0.048)
         }
      }
      await wait("!!document.querySelector('[data-va=demo]')",18)
      let firefly = ProcessInfo.processInfo.environment["SYMBIO_TEST_HELIX"] == "1"
      if firefly {
        _=await js("Settings.open('appearance');true")
        await wait("!!document.querySelector('[data-interface=helix]')")
        _=await js("document.querySelector('[data-interface=helix]').click();document.getElementById('closeSettings').click();true")
        await wait("document.querySelector('.firefly #avatar')?.dataset.vertices==='15872'")
      }
      await pause(1.4)
      trace("display",await js("JSON.stringify([document.hidden,document.querySelector('.soul')?.dataset.pose])"))
      await snap("home")
      trace("catalog",narrator.voices.joined(separator:","))
      _=await js("document.getElementById('vaSpeaker').click();true")
      await wait("!!document.getElementById('vaVoices')")
      await pause(0.35)
      await snap("voices")
      for voice in narrator.voices {
        _=await js("document.querySelector('[data-sample=\(voice)]').click();true")
        await wait("document.getElementById('vaSampleState').innerText.includes('正在试听')",16)
        trace("audition",voice,live.mic)
        if voice == narrator.voices.first {
            await wait("document.querySelector('[data-sample=\(voice)]').dataset.active==='false'",15)
        }
      }
      let selected = narrator.voices.contains("Uncle_Fu") ? "Uncle_Fu" : "Tingting"
      _=await js("document.querySelector('#vaVoices input[value=\(selected)]').click();document.getElementById('vaSaveSpeaker').click();true")
      await wait("!document.querySelector('#hmodal').open")
      _=await js("document.querySelector('[data-va=demo]').click();document.querySelector('[data-allow=mic]').click();true")
      await wait("practice&&document.querySelector('#vaCaption').textContent.includes('两项练习')",12)
      // Use the same explicit offline choice as a user. No model account is needed for QA.
      _=await js("document.querySelector('#vaModel').click();true")
      await wait("!!document.querySelector('.mp-rail [title=本机]')")
      _=await js("document.querySelector('.mp-rail [title=本机]').click();document.querySelector('.mp-list [role=option]').click();ChatPicker.close();true")
      await wait("document.querySelector('#vaModel').textContent.includes('Qwen3')")
      await wait("document.querySelector('#vaDesk')?.dataset.phase==='speaking'",32)
      if firefly {
        await wait("document.querySelector('.firefly')?.dataset.pose==='head'")
        _=await js("document.querySelector('[data-va=focus]').click();true")
        await wait("document.querySelector('#ffTurns .ff-answer')?.offsetHeight>0")
        await wait("""
          (() => {
            const c=document.getElementById('avatar')
            const px=c.getContext('2d').getImageData(c.width/2-96,c.height/2-96,192,192).data
            let count=0
            for(let i=3;i<px.length;i+=4)if(px[i]>80)count++
            return count>100
          })()
          """)
        trace("firefly","focus")
      }
      await pause(0.26)
      await snap("speaking")
      await feed("为什么？")
      await wait("document.querySelector('#vaDesk')?.dataset.phase==='speaking'&&document.querySelector('#vaCaption').textContent.includes('验收')",6)
      await feed("第二条呢？")
      await wait("document.querySelector('#vaDesk')?.dataset.phase==='speaking'&&document.querySelector('#vaCaption').textContent.includes('第2项')",6)
      trace("evidence",await js("document.getElementById('vaCaption').innerText"))
      await feed("等一下，直接说重点。")
      await wait("document.querySelector('#vaDesk')?.dataset.phase==='speaking'&&document.querySelector('#vaCaption').textContent.includes('次验收')",6)
      await snap("answer")
      await feed("帮我想一句关于海边的开场白。")
      await wait("document.querySelector('#vaDesk')?.dataset.phase==='speaking'&&!document.querySelector('#vaCaption').textContent.includes('次验收')",32)
      if FileManager.default.fileExists(atPath:artifacts.appendingPathComponent("live-weather").path){
        await feed("最近南京天气如何？")
        await wait("!!document.querySelector('[data-va=weather]')",8)
        await feed("可以。")
        for (question,city) in [("","南京"),("明天呢？","南京"),("那上海呢？","上海")] {
          if !question.isEmpty {await feed(question)}
          let expected = question.isEmpty ? "南京目前" : city+"明天"
          await wait("document.querySelector('#vaDesk')?.dataset.phase==='speaking'&&document.querySelector('#vaCaption').textContent.includes('\(expected)')&&!!document.querySelector('#vaContext a')",18)
          trace("forecast",await js("document.querySelector('#vaCaption').innerText"))
          await snap("weather-"+expected)
        }
      }
      if FileManager.default.fileExists(atPath:artifacts.appendingPathComponent("live-search").path){
        await feed("今天有什么人工智能新闻？")
        await wait("!!document.querySelector('[data-va=search]')",10)
        _=await js("document.querySelector('[data-va=search]').click();true")
        await wait("!!document.querySelector('[data-va=readHit],[data-va=retryPublic]')",28)
        if await js("Boolean(document.querySelector('[data-va=retryPublic]'))")=="1" {
          trace("retry",await js("document.querySelector('#vaContext p').innerText"))
          _=await js("document.querySelector('[data-va=retryPublic]').click();true")
        }
        await wait("!!document.querySelector('[data-va=readHit]')",28)
        trace("search",await js("document.querySelectorAll('.va-hit').length"))
        await snap("search")
        _=await js("document.getElementById('vaText').value='总结 https://open-meteo.com/en/docs';document.getElementById('vaForm').requestSubmit();true")
        await wait("!!document.querySelector('[data-va=readPage]')")
        _=await js("document.querySelector('[data-va=readPage]').click();true")
        await wait("document.getElementById('vaLocal').textContent==='原文摘录'&&document.querySelector('#vaDesk').dataset.phase==='speaking'",28)
        trace("article",await js("document.querySelector('#vaContext a').hostname"))
      }
      // Use the QA profile and the real approval flow, without calling a model.
      _=await js("""
        if(practice){
          api('propose',{scene:'video',kind:'偏好',topic:'旁白用短句',rule:'旁白用短句',
            evidence:'合成练习',except:'完整引用'},true)
          .then(m=>api('decide',{id:m.id,rev:m.rev,status:'有效'},true))
          .then(()=>window.fixtureApproved=true)
        }
        true
        """)
      await wait("window.fixtureApproved")
      await feed("我的偏好。")
      await wait("document.querySelector('#vaDesk')?.dataset.phase==='speaking'&&document.querySelector('#vaCaption').innerText.split('旁白用短句').length===2",10)
      trace("preference",await js("document.querySelector('#vaCaption').innerText"))
      await snap("preference-native")
      if firefly {
        _=await js("""
          if (practice) {
            window.planSeeded=false
            void (async()=>{
              for(const [scene,title] of [['review','整理上周的观察笔记'],['read','摘录第三章的关键论点'],
                ['video','试听开场的第一句话'],['media','给母稿补一条反例']]){
                await api('save',{scene,title,state:'进行中',step:S.scenes[scene].steps[0],fields:['练习样例','','','']},true)
              }
              window.planSeeded=true
            })()
          }
          true
          """)
        await wait("window.planSeeded")
      }
      await feed("今日优先级。")
      await wait("!!document.querySelector('[data-va=runPlan]')",10)
      if firefly {
        await wait("document.querySelectorAll('.ff-exec[data-state=review] .ff-scenes li').length===9")
        await snap("plan-review-native")
      }
      await feed("确认执行。")
      await wait("document.querySelector('#vaContext summary')?.innerText.includes('11 步')&&document.querySelector('#vaDesk').dataset.phase==='speaking'",12)
      if firefly {
        await wait("document.querySelectorAll('.ff-exec[data-state=done] .ff-meter .is-done').length===11")
        await wait("document.querySelectorAll('.ff-result [data-va=planDraft]').length===3")
      }
      trace("plan",await js("document.querySelector('#vaContext summary').innerText"))
      await snap("plan-native")
      await feed("结束对话。")
      await wait("document.querySelector('#vaDesk')?.dataset.phase==='idle'&&document.querySelector('.soul')?.dataset.pose==='ring'",8)
      if firefly {
        await wait("document.getElementById('ffReading').hidden&&!document.getElementById('ffTurns').childElementCount")
      }
      await pause(0.6)
      await snap("done")
      if firefly {
        _=await js("""
          if (practice) {
            void (async()=>{
              await api('save',{scene:'review',title:'研究核实 · 潮线变化',state:'待验收',
                step:S.scenes.review.steps[0],fields:['练习样例','','',''],due:S.today},true)
              window.dispatchEvent(new Event('pageshow'))
            })()
          }
          true
          """)
        await wait("document.querySelector('.ff-due')?.innerText.includes('待验收 1')")
        await snap("dashboard-native")
        _=await js("document.querySelector('.hfind').click();true")
        await wait("!!document.getElementById('hquery')")
        _=await js("document.getElementById('hquery').value='研究核实';document.getElementById('hquery').dispatchEvent(new Event('input'));true")
        await wait("document.querySelector('#hresults [data-act=open]')?.innerText.includes('潮线变化')")
        await pause(0.45)
        await snap("search-native")
        _=await js("document.getElementById('hmodal').close();true")
        await pause(0.25)
        _=await js("document.querySelector('#hAttention,#ffAttention').click();true")
        await wait("!!document.querySelector('#ffDue [data-due-row]')")
        await snap("attention-native")
        _=await js("document.getElementById('hmodal').close();true")
        trace("firefly","dashboard")
        _=await js("""
          if (practice) {
            void (async()=>{
              const data={scene:'read',title:'潮汐与时间',author:'苏澄',edition:'初版',format:'md',synthetic:true,
                text:'# 海岸的清晨\\n第一缕光落在潮间带，暗色的岩石渐渐显出轮廓。\\n沿着栈桥向北走，可以看见浅滩上的白色浪线。每隔一会儿，它就要换一个位置。\\n# 观察潮线\\n水位上升的时候，岸边的标记先是模糊，然后消失在浪花下面。\\n每一次记录，都要注明时间和观测位置。只有这样，才知道两次测量能否直接比较。\\n风会改变水面，月亮也会。把每天的观测放在一起，细小的差别便有了节奏。'}
              const {confirmation}=await api('bookImportPreview',data,true)
              const {item}=await api('bookImport',{...data,confirmation},true)
              const ref={scene:'read',book:item.book,version:item.version,chapter:'c2'}
              const book=await api('bookOpen',ref,true)
              await api('bookProgressSave',{...ref,editionRev:item.rev,revision:book.revision,rev:0,anchor:book.paragraphs[1].anchor},true)
              window.qaBooks=()=>document.getElementById('books')?.firstElementChild?.shadowRoot
              await doAction('workspace','read')
            })()
          }
          true
          """)
        await wait("window.qaBooks?.()?.querySelector('.ff-hero h2')?.textContent==='潮汐与时间'")
        await snap("books-native")
        _=await js("window.qaBooks().querySelector('.ff-hero .ff-primary').click();true")
        await wait("window.qaBooks()?.querySelector('.folio')?.innerText.includes('水位上升')")
        _=await js("window.qaBooks().querySelector('[data-do=ffSection]').click();true")
        await wait("window.qaBooks()?.querySelectorAll('.ff-guide .ff-fragment').length===3")
        await snap("reader-native")
        _=await js("void doAction('home');true")
        await wait("document.querySelector('#vaDesk')?.dataset.phase==='idle'&&document.querySelector('.soul')?.dataset.pose==='ring'")
        trace("firefly","reading")
        _=await js("""
          if (practice) {
            void (async()=>{
              await api('knowledgeAdd',{scene:'review',title:'潮线观测',kind:'个人笔记',subject:'自然观察',
                body:'清晨潮水退去后，鸟群集中在潮间带觅食。',question:'潮线如何影响觅食？',coverage:'摘要'},true)
              await doAction('workspace','review')
            })()
          }
          true
          """)
        await wait("!!document.querySelector('[data-rv=topic][data-value=knowledge]')")
        _=await js("document.querySelector('[data-rv=topic][data-value=knowledge]').click();true")
        await wait("document.querySelector('.fh-row')?.innerText.includes('潮线观测')")
        await snap("vault-native")
        _=await js("document.querySelector('.fh-row').click();true")
        await wait("!!document.querySelector('.fh-study [data-kn=fhNext]')")
        _=await js("document.querySelector('.fh-study [data-kn=fhNext]').click();true")
        await wait("document.querySelectorAll('#fhNext [data-next]').length===4")
        await snap("vault-actions-native")
        _=await js("document.getElementById('cancel').click();void doAction('home');true")
        await wait("document.querySelector('#vaDesk')?.dataset.phase==='idle'&&document.querySelector('.soul')?.dataset.pose==='ring'")
        trace("firefly","knowledge")
        _=await js("""
          if (practice) {
            document.getElementById('vaText').value='记住我的在研问题是潮汐如何影响候鸟觅食？'
            document.getElementById('vaForm').requestSubmit()
          }
          true
          """)
        await wait("document.getElementById('memScope')?.value==='knowledge'&&document.getElementById('kind')?.value==='目标'")
        _=await js("document.getElementById('mex').value='观测位置变化后需要重新记录。';document.getElementById('ok').click();true")
        await wait("!!document.querySelector('#fmDetail [data-act=approve]')&&!document.getElementById('pop').open")
        _=await js("document.querySelector('#fmDetail [data-act=approve]').click();true")
        await wait("!!document.getElementById('until')")
        _=await js("document.getElementById('ok').click();true")
        await wait("!!document.querySelector('#fmDetail [data-review=set]')&&!document.getElementById('pop').open")
        _=await js("document.querySelector('[data-review=set]').click();true")
        await wait("!!document.getElementById('fmConsent')")
        _=await js("document.getElementById('ok').click();true")
        await wait("!!document.querySelector('#fmDesk [data-review=done]')&&!document.getElementById('pop').open")
        await wait("!scene&&!document.body.classList.contains('arranged')&&document.getElementById('fmDesk').clientWidth>innerWidth*0.65")
        await wait("!document.getElementById('notice').textContent")
        await snap("memory-native")
        _=await js("void doAction('home');true")
        await wait("document.querySelector('.ff-due')?.innerText.includes('记忆回看 1')")
        await snap("memory-home-native")
        _=await js("document.querySelector('#hAttention,#ffAttention').click();true")
        await wait("!!document.getElementById('ffRevisit')")
        _=await js("document.getElementById('ffRevisit').click();true")
        await wait("document.querySelector('#fmSchedule')?.getAttribute('aria-pressed')==='true'&&document.querySelector('#fmDetail h2')?.innerText.includes('候鸟觅食')")
        _=await js("document.querySelector('[data-review=done]').click();true")
        await wait("document.querySelector('#fmSchedule')?.innerText.includes('回看安排 · 0')")
        _=await js("void doAction('home');true")
        await wait("document.querySelector('#vaDesk')?.dataset.phase==='idle'&&document.querySelector('.soul')?.dataset.pose==='ring'&&!document.querySelector('.ff-due')?.innerText.includes('记忆回看')")
        trace("firefly","memory")
        _=await js("document.querySelector('#htaskpanel [data-home=filter][data-key=\"3\"]').click();true")
        await wait("document.querySelectorAll('#htaskpanel .htask').length===3&&!!document.querySelector('#htaskpanel [data-home=brief]')")
        await snap("daily-home-native")
        _=await js("document.querySelector('#vaWelcome .fb-entry').click();true")
        await wait("document.querySelector('#fbDue')?.innerText.includes('潮线变化')&&practice")
        await wait("document.getElementById('fbBrief').scrollWidth<=document.getElementById('fbBrief').clientWidth+1")
        await snap("brief-native")
        _=await js("document.querySelector('#fbBrief nav [data-key=focus]').click();true")
        await wait("!!document.querySelector('#fbBrief [data-fb=pin]')")
        await snap("priorities-native")
        _=await js("document.querySelector('#fbBrief nav [data-key=plan]').click();true")
        await wait("!!document.querySelector('#fbPicks input:checked')")
        await snap("budget-native")
        _=await js("document.getElementById('fbOrigin').value='09:00';document.getElementById('fbOrigin').dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('fbTimeline').scrollIntoView();true")
        await wait("document.getElementById('fbTimeline').innerText.includes('09:00')")
        await snap("timeline-native")
        _=await js("document.querySelector('#fbBrief nav [data-key=evening]').click();true")
        await wait("!!document.querySelector('#fbNext input')")
        await snap("evening-native")
        _=await js("document.getElementById('hmodal').close();true")
        await wait("!document.querySelector('dialog[open]')&&document.querySelector('#vaDesk')?.dataset.phase==='idle'&&document.querySelector('.soul')?.dataset.pose==='ring'")
        trace("firefly","brief")
        await snap("team-home-native")
        _=await js("document.getElementById('ftOpen').click();true")
        await wait("practice&&!!document.getElementById('ftGoal')&&document.querySelectorAll('#ftList button').length===0")
        _=await js("""
          if (practice) {
            document.getElementById('ftGoal').value='研究潮线变化对候鸟觅食的影响，整理简报，并准备一期视频选题'
            document.getElementById('ftKeyword').value='潮线'
            document.querySelector('[name=ftSource][value=knowledge]').click()
            document.querySelector('[name=ftSource][value=tasks]').click()
            document.querySelector('[name=ftScene][value=review]').click()
            document.querySelector('[data-ft=plan]').click()
          }
          true
          """)
        await wait("!!document.querySelector('[data-ft=create]')&&document.querySelectorAll('.ft-graph button').length===8")
        await snap("team-plan-native")
        _=await js("document.querySelector('[data-ft=create]').click();true")
        await wait("!!document.querySelector('[data-ft=start]')")
        _=await js("document.querySelector('[data-ft=start]').click();true")
        await wait("!!document.querySelector('[data-ft=accept]')&&document.querySelectorAll('.ft-graph [data-state=done]').length===8")
        await wait("document.querySelector('#ftWork article pre')?.innerText.includes('[K1] 潮线观测')&&document.querySelector('#ftWork article pre')?.innerText.includes('[T1] 研究核实 · 潮线变化')")
        await snap("team-results-native")
        _=await js("document.querySelector('[data-ft=accept]').click();true")
        await wait("document.querySelector('#ftApproval [data-ft=confirm]')?.innerText.includes('确认验收')")
        _=await js("document.querySelector('#ftApproval [data-ft=confirm]').click();true")
        await wait("!!document.querySelector('[data-ft=export]')&&document.querySelector('#ftWork .ft-line')?.innerText.includes('已验收')")
        _=await js("document.querySelector('#ftWork article').scrollIntoView();true")
        await pause(0.2)
        await snap("team-detail-native")
        _=await js("document.getElementById('hmodal').close();true")
        await wait("!document.querySelector('dialog[open]')&&document.querySelector('#vaDesk')?.dataset.phase==='idle'&&document.querySelector('.soul')?.dataset.pose==='ring'")
        trace("firefly","team")
        _=await js("document.getElementById('ftOpen').click();true")
        await wait("practice&&!!document.getElementById('ftGoal')")
        _=await js("document.querySelector('[data-ft=routeNew]').click();true")
        await wait("document.querySelectorAll('.fr-step').length===2")
        _=await js("""
          if(practice){
            document.getElementById('frGoal').value='追踪潮线变化，策划候鸟观察专题'
            document.getElementById('frKeyword').value='潮线'
            document.querySelector('[name=ftSource][value=knowledge]').click()
            document.querySelector('[name=ftSource][value=tasks]').click()
            document.querySelector('[name=ftScene][value=review]').click()
            const last=document.querySelector('.fr-step:last-child')
            last.querySelector('[data-fr=title]').value='整理候鸟觅食视频选题'
            last.querySelector('[data-fr=date]').value=S.today
            last.querySelector('[data-fr=output]').value='video'
            last.querySelector('[data-fr=criteria]').value='说明取材依据和仍需核实的问题'
          }
          true
          """)
        await snap("route-new-native")
        _=await js("document.querySelector('[data-ft=routePlan]').click();true")
        await wait("!!document.querySelector('[data-ft=routeCreate]')")
        await snap("route-plan-native")
        _=await js("document.querySelector('[data-ft=routeCreate]').click();true")
        for round in 1...2 {
          await wait("!!document.querySelector('[data-ft=drive]')")
          _=await js("document.querySelector('[data-ft=drive]').click();true")
          await wait("!!document.querySelector('[data-ft=routeConfirm][data-value=drive]')")
          _=await js("document.querySelector('[data-ft=routeConfirm]').click();true")
          await wait("!!document.querySelector('[data-ft=approve]')&&document.querySelector('#ftWork article pre')?.innerText.includes('[K1] 潮线观测')")
          if round==1 {
            _=await js("document.getElementById('hmodal').close();true")
            await wait("!document.querySelector('dialog[open]')")
            _=await js("document.querySelector('#hAttention,#ffAttention').click();true")
            await wait("!!document.getElementById('frInbox')")
            _=await js("document.getElementById('frInbox').click();true")
            await wait("!!document.querySelector('.fr-inbox-row')")
            await snap("route-inbox-native")
            _=await js("document.querySelector('.fr-inbox-row').click();true")
            await wait("!!document.querySelector('[data-ft=approve]')")
          } else {
            await wait("document.querySelector('#ftWork article pre')?.innerText.includes('优先对比觅食时间')")
            await snap("route-review-native")
          }
          _=await js("document.querySelector('[data-ft=approve]').click();true")
          await wait("!!document.getElementById('frNote')")
          let note = round==1 ? "优先对比觅食时间，保留证据缺口。" : "已核对观察记录和选题依据。"
          _=await js("document.getElementById('frNote').value='\(note)';document.querySelector('[data-ft=routeConfirm]').click();true")
          await wait("document.querySelectorAll('[data-round=done]').length===\(round)")
        }
        await wait("!!document.querySelector('[data-ft=export]')&&document.querySelector('.fr-path')?.innerText.includes('已完成')")
        await snap("route-complete-native")
        _=await js("document.getElementById('hmodal').close();true")
        await wait("!document.querySelector('dialog[open]')&&document.querySelector('#vaDesk')?.dataset.phase==='idle'&&document.querySelector('.soul')?.dataset.pose==='ring'")
        trace("firefly","route")
        _=await js("document.getElementById('fxOpen').click();true")
        await wait("practice&&!!document.getElementById('fxLocal')")
        await wait("Array.from(document.querySelectorAll('#ftList b')).every(el=>el.scrollWidth<=el.clientWidth+1)")
        await snap("tools-home-native")
        _=await js("document.getElementById('fxLocal').value='潮线';document.querySelector('[data-fx=library]').click();true")
        await wait("!!document.querySelector('[data-fx=run]')")
        _=await js("document.querySelector('[data-fx=run]').click();true")
        await wait("document.getElementById('fxResult')?.innerText.includes('潮线观测')")
        await snap("tools-native")
        _=await js("document.querySelector('[data-fx=tab][data-i=files]').click();true")
        await wait("!!document.getElementById('fxFiles')")
        _=await js("""
          if (practice) {
            const transfer=new DataTransfer()
            transfer.items.add(new File(['项目,记录\\n潮线,对照样本'],'临时演练.csv',{type:'text/csv'}))
            const panel=document.getElementById('fxFiles')
            panel.files=transfer.files
            panel.dispatchEvent(new Event('change',{bubbles:true}))
            document.querySelector('[data-fx=file]').click()
          }
          true
          """)
        await wait("document.getElementById('fxResult')?.innerText.includes('SHA-256')")
        _=await js("document.querySelector('[data-fx=run]').click();true")
        await wait("document.getElementById('fxResult')?.innerText.includes('对照样本')&&!!document.querySelector('[data-fx=pin]')")
        await snap("tools-file-native")
        _=await js("document.querySelector('[data-fx=tab][data-i=system]').click();true")
        await wait("practice&&!!document.getElementById('fxTitle')")
        _=await js("document.getElementById('fxTitle').value='核对潮线观测（演练）';document.querySelector('[data-fx=reminder]').click();true")
        await wait("document.getElementById('fxResult')?.innerText.includes('仅作演练')")
        await snap("tools-approval-native")
        _=await js("document.querySelector('[data-fx=run]').click();true")
        await wait("document.getElementById('fxResult')?.innerText.includes('原生验收已演练')")
        _=await js("document.querySelector('[data-fx=tab][data-i=records]').click();true")
        await wait("document.querySelector('#fxPanel .fx-item b')&&document.getElementById('fxPanel').innerText.includes('演练')")
        await snap("tools-records-native")
        _=await js("document.getElementById('hmodal').close();true")
        await wait("!document.querySelector('dialog[open]')&&document.querySelector('#vaDesk')?.dataset.phase==='idle'&&document.querySelector('.soul')?.dataset.pose==='ring'")
        trace("firefly","tools")
      }
      trace("end",live.running,live.mic,await js("document.querySelector('.soul').dataset.pose"))
      NSApp.terminate(nil)
    }
 }
}
#endif
