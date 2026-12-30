import AppKit
import Speech
import AVFoundation
import WebKit

final class Brain {
    let q=DispatchQueue(label:"cn.symbio.voice.reason",qos:.userInitiated)
    var available=false
    var serial=0
    var work=0
    func warm(_ done:@escaping (Bool)->Void){
        q.async { [self] in
            if let path=Bundle.main.path(forResource:"model",ofType:"gguf"){
                available=mind_init(path)==1
            }
            let v=available
            DispatchQueue.main.async{done(v)}
        }
    }
    func cancel(){serial+=1;mind_cancel()}
    func ask(_ p:String,done:@escaping (String)->Void){
        cancel()
        let rev=serial
        q.async { [self] in
           var s=""
           if available,let val=mind_ask(p){
              s=String(decoding:UnsafeBufferPointer(start:UnsafePointer<UInt8>(OpaquePointer(val)),count:strlen(val)),as:UTF8.self)
              free(val)
           }
           let result=s
           DispatchQueue.main.async{if self.serial==rev{self.serial+=1;done(result)}}
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+28){[weak self] in
            if self?.serial==rev{self?.cancel();done("")}
        }
    }
}

final class Live {
    var emit:(String,Any)->Void={_,_ in}
    var born=0.0
    var running=false, mic=false, aec=false, isStarting=false
    var requested=false
    var generation=0, listenRevision=0
    var engine:AVAudioEngine?
    var speaker=Speaker()
    var ear:ChineseSpeech?
    let brain=Brain()
    var tickTimer:Timer?
    var listening=false, thinking=false
    var bot="", draft="", lastPart=""
    var at=0.0, voiced=0.0, botEnded=0.0, beganWord=0.0
    var inputLevel:Double=0
    var usbObserver:NSObjectProtocol?
    var didFinal=false
    var routeChangeArmed=false
    var timeLimit=300.0
    var noise=0.002
    var flushing=false
    var lastMeter=0.0
    var energetic=0.0, registerTime=0.0
    var permitBarge=true
    var lastDraftSent=""
    var overrideTest=false
    var textOnlyInput=false
    func begin(_ useMic:Bool){
        stop()
        requested=useMic
        let id=generation
        guard NSApp.isActive else{emit("failed","请先回到共生窗口，再开启对话。");return}
        isStarting=true
        Task { @MainActor [weak self] in
            guard let self=self else{return}
            if useMic {
               guard SpeechTranscriber.isAvailable,await SpeechTranscriber.installedLocales.contains(where:{$0.identifier.replacingOccurrences(of:"_",with:"-").lowercased()=="zh-cn"}) else {
                    self.fail("未找到本机简体中文语音资源。可先用文字对话。",id);return
               }
               guard self.generation==id else{return}
               let ok=await AVCaptureDevice.requestAccess(for:.audio)
               guard self.generation==id else{return}
               if !ok{self.fail("麦克风未授权。请在系统设置的「隐私与安全性 → 麦克风」中允许共生，或选择文字体验。",id);return}
               for _ in 0..<20 where !NSApp.isActive {try? await Task.sleep(for:.milliseconds(100))}
               guard self.generation==id else{return}
               guard NSApp.isActive else{self.fail("已停止。请在当前窗口中重新开启。",id);return}
            }
            self.setup(useMic,id)
        }
    }
    func fail(_ why:String,_ id:Int){
        guard generation==id else{return}
        stop();emit("failed",why)
    }
    func configure(_ useMic:Bool,_ voiceProcessing:Bool,_ id:Int)throws{
        let e=AVAudioEngine()
        speaker=Speaker()
        if useMic{
            let input=e.inputNode
            guard input.inputFormat(forBus:0).sampleRate>0,input.inputFormat(forBus:0).channelCount>0 else{throw NSError(domain:"Input",code:1)}
            if voiceProcessing{try input.setVoiceProcessingEnabled(true)}
            let fmt=input.outputFormat(forBus:0)
            guard fmt.channelCount>0,fmt.sampleRate>0,let cv=AVAudioConverter(from:fmt,to:speechFormat) else{throw NSError(domain:"Device",code:2)}
            if fmt.channelCount>1{cv.channelMap=[0]}
            input.installTap(onBus:0,bufferSize:AVAudioFrameCount(max(256,fmt.sampleRate*0.025)),format:fmt){ [weak self] b,_ in
                guard let pcm=converted(b,cv) else{return}
                DispatchQueue.main.async{
                    guard let self=self,self.generation==id,self.running,self.mic else{return}
                    self.feed(pcm)
                }
            }
        }
        e.attach(speaker.player);e.connect(speaker.player,to:e.mainMixerNode,format:mono)
        guard e.outputNode.outputFormat(forBus:0).sampleRate>0 else{throw NSError(domain:"Output",code:3)}
        e.prepare()
        do{try e.start()}catch{
            if useMic{e.inputNode.removeTap(onBus:0)}
            e.stop()
            throw error
        }
        engine=e;mic=useMic;aec=voiceProcessing && permitBarge;running=true;born=clockNow()
        speaker.onStart={ [weak self] in self?.emit("playing",true) }
        speaker.onEnd={ [weak self] in
            guard let self=self,self.running else{return}
            self.botEnded=clockNow()
            self.emit("played",true)
        }
        speaker.onFailure={ [weak self] in self?.emit("playFailed",true) }
        usbObserver=NotificationCenter.default.addObserver(forName:.AVAudioEngineConfigurationChange,object:e,queue:.main){[weak self] _ in
            guard let self=self,self.generation==id,self.running else{return}
            if self.routeChangeArmed || !e.isRunning {self.fail("音频设备有变化，已安全结束。请重新开始。",id)}
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+1.4){ [weak self] in
            if self?.generation==id{self?.routeChangeArmed=true}
        }
    }
    func setup(_ useMic:Bool,_ id:Int){
        do{
           do{try configure(useMic,useMic,id)}catch{
              guard useMic else{throw error}
              try configure(true,false,id)
           }
        }catch{fail("无法启动音频设备。请检查系统声音的输入与输出设备，或断开蓝牙耳机后重试。",id);return}
        tickTimer=Timer.scheduledTimer(withTimeInterval:0.045,repeats:true){[weak self] _ in self?.tick()}
        if useMic{
            newEar()
            DispatchQueue.main.asyncAfter(deadline:.now()+12){[weak self] in
                guard let self=self,self.generation==id,self.isStarting else{return}
                self.fail("本机识别器启动超时。请重试或选择文字体验。",id)
            }
        }else{ready()}
    }
    func ready(){
        guard running,isStarting else{return}
        isStarting=false
        emit("ready",["mic":mic,"aec":aec])
    }
    func newEar(){
        listening=false
        ear?.stop();ear=nil
        listenRevision+=1;flushing=false
        let rev=listenRevision
        clearWords()
        guard mic,running else{return}
        let a=ChineseSpeech()
        ear=a
        a.onReady={ [weak self] in
           guard let self=self,self.listenRevision==rev else{return}
           self.ready()
        }
        a.onFailure={ [weak self] in
           guard let self=self,self.listenRevision==rev else{return}
           self.fail("语音识别中断，麦克风已关闭。请重试或用文字体验。",self.generation)
        }
        a.onWords={ [weak self] text,final in
           guard let self=self,self.listenRevision==rev,self.listening else{return}
           self.words(text,final)
        }
        a.start()
    }
    func clearWords(){draft="";lastPart="";at=0;beganWord=0;voiced=0;didFinal=false;lastDraftSent=""}
    func feed(_ pcm:AVAudioPCMBuffer){
        let n=Int(pcm.frameLength)
        guard n>0,let x=pcm.int16ChannelData?[0] else{return}
        var s=0.0
        for i in 0..<n{let y=Double(x[i])/32768;s+=y*y}
        let v=sqrt(s/Double(n))
        inputLevel=0.52*inputLevel+0.48*min(1,v*16)
        if draft.isEmpty && !speaker.playing{noise=max(0.0006,min(0.012,0.98*noise+0.02*v))}
        if v>max(0.009,noise*3.6){voiced=clockNow()}
        if speaker.playing && aec && listening && !textOnlyInput{
            if v>max(0.019,noise*4.6){
                energetic+=Double(n)/16000
                if energetic>0.125 && clockNow()-speaker.startTime>0.24{
                    speaker.volume=0.22;registerTime=clockNow()
                }
            }else{energetic=max(0,energetic-Double(n)/24500)}
            if clockNow()-registerTime>0.6 && speaker.volume<1{speaker.volume=1}
        }else{energetic=0}
        if listening && (!speaker.playing || aec) && !textOnlyInput{ear?.feed(pcm)}
    }
    func cut(){
        brain.cancel();thinking=false;speaker.stop();botEnded=clockNow()
        emit("cut",true)
    }
    func words(_ text:String,_ final:Bool){
        let now=clockNow()
        var trimmed=text
        var key=plain(text)
        guard !key.isEmpty, !textOnlyInput else{return}
        let inTalk=speaker.playing || speaker.preparing || thinking
        let recent=inTalk || now-botEnded<1.3
        if recent && draft.isEmpty && !bot.isEmpty {
            let ref=plain(bot)
            let command=["停","停下","停一下","停一停","打断","等下","等一下","等一等","结束","再见","说重点","暂停","喂","等等","闭嘴","别说了","好了","不用了","为什么","好","可以","嗯","继续","讲重点","算了"].contains(key)
            if (inTalk && ref.hasPrefix(key) && key != "停") || (!command && (ref.contains(key) || (key.count>=4 && Self.similar(key,ref)))) {return}
            if key.count>3 && !ref.isEmpty {
               let a=Array(key)
               for i in stride(from:min(a.count-1,ref.count),through:3,by:-1){
                 if ref.contains(String(a[0..<i])){
                    key=String(a[i...]);trimmed=key;break
                 }
               }
            }
            if inTalk && !command && key.count<2 && !final{return}
            if inTalk && key.count==1 && !["停","好","嗯","喂"].contains(key){return}
        }
        guard !key.isEmpty else{return}
        if inTalk{cut()}
        if draft.isEmpty{beganWord=now}
        if key != lastPart{at=now;lastPart=key}
        didFinal=final;draft=trimmed
        if draft != lastDraftSent{lastDraftSent=draft;emit("partial",draft)}
    }
    static func similar(_ a:String,_ b:String)->Bool{
       let x=Array(a)
       if x.count<4{return false}
       var hit=0
       for j in 1..<x.count where b.contains(String(x[(j-1)...j])){hit+=1}
       return Double(hit)/Double(x.count-1)>0.73
    }
    func submit(){
        guard running,!flushing,!draft.isEmpty,let ear=ear else{return}
        let id=listenRevision
        flushing=true
        ear.flush { [weak self] in
           guard let self=self,self.listenRevision==id,self.running else{return}
           self.commit()
        }
    }
    func commit(){
        let sentence=draft
        guard !sentence.isEmpty,running else{return}
        newEar();emit("heard",String(sentence.prefix(280)))
    }
    func tick(){
        guard running else{return}
        let now=clockNow()
        if now-born>timeLimit{fail("本轮体验已满五分钟，已自动关麦。",generation);return}
        if !NSApp.isActive && !overrideTest{finish();return}
        if !draft.isEmpty{
           let d=now-at
           let gap=now-voiced
           if (didFinal && d>0.28 && gap>0.24) || (gap>0.72 && d>0.61) || d>2.15 || now-beganWord>28{submit()}
        }
        if now-lastMeter>0.047{
           lastMeter=now
           emit("level",speaker.playing ? speaker.level() : inputLevel)
        }
    }
    func say(_ txt:String,clip:Int){
        guard running else{return}
        textOnlyInput=false;thinking=false;brain.cancel()
        if !draft.isEmpty{newEar()}
        bot=txt;listening=mic;speaker.volume=1;energetic=0;registerTime=0
        speaker.speak(txt,clip:clip)
    }
    func think(_ prompt:String){
        guard running else{return}
        speaker.stop()
        textOnlyInput=false;thinking=true;listening=mic
        brain.ask(String(prompt.prefix(6200))){[weak self] reply in
           guard let self=self,self.running,self.thinking else{return}
           self.thinking=false;self.emit("model",reply)
        }
    }
    func interrupt(_ type:String){
        guard running else{return}
        brain.cancel();thinking=false;speaker.stop();botEnded=clockNow()
        if !draft.isEmpty || type=="type"{newEar()}
        textOnlyInput=type=="type";listening=mic && !textOnlyInput
    }
    func stop(){
        generation+=1;listenRevision+=1
        running=false;isStarting=false;requested=false
        tickTimer?.invalidate();tickTimer=nil
        if let obs=usbObserver{NotificationCenter.default.removeObserver(obs);usbObserver=nil}
        routeChangeArmed=false;listening=false;thinking=false;textOnlyInput=false
        brain.cancel()
        speaker.stop()
        if let e=engine{
            if mic && !overrideTest{e.inputNode.removeTap(onBus:0)}
            e.stop()
            e.disconnectNodeOutput(speaker.player)
            e.detach(speaker.player)
        }
        engine=nil;ear?.stop();ear=nil
        mic=false;bot="";clearWords();inputLevel=0;noise=0.002;flushing=false
    }
    func finish(){stop();emit("closed",true)}
}
