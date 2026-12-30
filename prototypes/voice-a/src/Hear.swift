import Speech
import AVFoundation
import Foundation

let mono=AVAudioFormat(standardFormatWithSampleRate:24000,channels:1)!
let speechFormat=AVAudioFormat(commonFormat:.pcmFormatInt16,sampleRate:16000,channels:1,interleaved:false)!
func clockNow()->Double{ProcessInfo.processInfo.systemUptime}
func plain(_ a:String)->String {
    a.lowercased().filter{$0.isLetter || $0.isNumber}
}
func converted(_ b:AVAudioPCMBuffer, _ c:AVAudioConverter)->AVAudioPCMBuffer? {
    let n=ceil(Double(b.frameLength)*c.outputFormat.sampleRate/c.inputFormat.sampleRate)+64
    guard let out=AVAudioPCMBuffer(pcmFormat:c.outputFormat,frameCapacity:AVAudioFrameCount(n)) else{return nil}
    var used=false
    var err:NSError?
    let status=c.convert(to:out,error:&err){_,s in
        if used{s.pointee = .noDataNow;return nil}
        used=true;s.pointee = .haveData;return b
    }
    return status == .error || out.frameLength == 0 ? nil:out
}
func readAudio(_ path:URL)->AVAudioPCMBuffer? {
    guard let f=try? AVAudioFile(forReading:path),let buf=AVAudioPCMBuffer(pcmFormat:f.processingFormat,frameCapacity:AVAudioFrameCount(f.length)),let cv=AVAudioConverter(from:f.processingFormat,to:mono) else{return nil}
    do{try f.read(into:buf);return converted(buf,cv)}catch{return nil}
}
final class ChineseSpeech {
    let tr=SpeechTranscriber(locale:Locale(identifier:"zh_CN"),transcriptionOptions:[],reportingOptions:[.volatileResults,.fastResults],attributeOptions:[])
    var analyzer:SpeechAnalyzer!
    let stream=AsyncStream.makeStream(of:AnalyzerInput.self,bufferingPolicy:.bufferingNewest(110))
    var run:Task<Void,Never>?
    var ready=false
    var onWords:((String,Bool)->Void)?
    var onFailure:(()->Void)?
    var onReady:(()->Void)?
    func start(){
        let a=SpeechAnalyzer(modules:[tr])
        self.analyzer=a
        run=Task { @MainActor [weak self,stream,tr] in
          do{
            try await a.prepareToAnalyze(in:speechFormat)
            guard !Task.isCancelled else{return}
            try await a.start(inputSequence:stream.stream)
            self?.ready=true
            self?.onReady?()
            var segments:[Int:String]=[:]
            for try await r in tr.results {
              guard !Task.isCancelled else{return}
              let key=Int((r.range.start.seconds*1000).rounded())
              let piece=String(r.text.characters)
              let older=segments.keys.sorted().filter{$0<key}.compactMap{segments[$0]}.joined()
              if r.isFinal{segments[key]=piece}
              let msg=(older+piece).trimmingCharacters(in:.whitespacesAndNewlines)
              if !plain(msg).isEmpty{self?.onWords?(msg,r.isFinal)}
            }
          }catch{if !Task.isCancelled{self?.onFailure?()}}
        }
    }
    func feed(_ b:AVAudioPCMBuffer){stream.continuation.yield(AnalyzerInput(buffer:b))}
    private var flushing=false
    func flush(_ done:@escaping ()->Void){
        guard !flushing,let a=analyzer else{return}
        flushing=true
        stream.continuation.finish()
        let task=run
        Task { @MainActor in
            do{try await a.finalizeAndFinishThroughEndOfInput();await task?.value}catch{}
            done()
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+1.8){done()}
    }
    func stop(){
        run?.cancel();run=nil
        stream.continuation.finish()
        if let a=analyzer{Task{await a.cancelAndFinishNow()}}
        analyzer=nil;ready=false
    }
}
final class Speaker {
    let player=AVAudioPlayerNode()
    var ticket=0
    var voiceIdentifier="com.apple.voice.compact.zh-CN.Tingting"
    var stream:((String,Int)->Void)?
    var cancelStream:(()->Void)?
    private var pending=0
    private var complete=false
    private var queuedUntil=0.0
    var synth:AVSpeechSynthesizer?
    var onStart:(()->Void)?
    var onEnd:(()->Void)?
    var onFailure:(()->Void)?
    var envelope=[Float]()
    var playing=false
    var preparing=false
    var startTime=0.0
    var volume:Float=1{didSet{player.volume=volume}}
    func stop(){
        ticket+=1
        playing=false;preparing=false
        cancelStream?();cancelStream=nil
        pending=0;complete=false;queuedUntil=0
        synth?.stopSpeaking(at:.immediate);synth=nil
        if player.engine != nil && player.isPlaying{player.stop()}
        envelope.removeAll()
    }
    func level()->Double{
        let ix=Int((clockNow()-startTime)*30)
        return playing && envelope.indices.contains(ix) ? Double(envelope[ix]):0
    }
    func doPlay(_ b:AVAudioPCMBuffer,_ seq:Int,more:Bool=false){
        guard seq==ticket else{return}
        guard let e=player.engine,e.isRunning,b.frameLength>0,let ch=b.floatChannelData?[0] else{fail(seq);return}
        var meter=[Float]()
        let size=Int(b.frameLength)
        for i in stride(from:0,to:size,by:800){
            var x:Float=0
            for j in i..<min(size,i+800){x+=ch[j]*ch[j]}
            meter.append(min(1,sqrt(x/800)*6.4))
        }
        envelope.append(contentsOf:meter)
        pending+=1
        queuedUntil=max(clockNow(),queuedUntil)+Double(size)/24000
        player.scheduleBuffer(b,at:nil,options:[],completionCallbackType:.dataPlayedBack){[weak self] _ in
            DispatchQueue.main.async{
               guard let self=self,self.ticket==seq else{return}
               self.pending-=1
               self.finishIfDrained()
            }
        }
        player.volume=volume
        if !player.isPlaying {player.play()}
        if preparing{
            preparing=false;playing=true;startTime=clockNow();onStart?()
        }
        if !more{finishStream(seq)}
    }
    private func finishIfDrained(){
        guard complete,pending==0,playing else{return}
        playing=false;onEnd?()
    }
    func finishStream(_ seq:Int){
        guard seq==ticket else{return}
        guard playing else{fail(seq);return}
        complete=true;cancelStream=nil
        finishIfDrained()
        DispatchQueue.main.asyncAfter(deadline:.now()+max(0,queuedUntil-clockNow())+2.0){[weak self] in
            guard let self=self,self.ticket==seq,self.playing else{return}
            self.stop();self.onEnd?()
        }
    }
    func fail(_ seq:Int){if ticket==seq{stop();onFailure?()}}
    func speak(_ txt:String,clip:Int){
        stop();let seq=ticket;preparing=true
        if (0...16).contains(clip),let path=Bundle.main.url(forResource:String(format:"%02d",clip),withExtension:"wav",subdirectory:"clips"),let buf=readAudio(path){
            doPlay(buf,seq);return
        }
        if let stream=stream{stream(txt,seq);return}
        systemSpeech(txt,seq)
    }
    func systemSpeech(_ txt:String,_ seq:Int){
        let u=AVSpeechUtterance(string:String(txt.prefix(220)))
        u.voice=AVSpeechSynthesisVoice(identifier:voiceIdentifier) ?? AVSpeechSynthesisVoice(language:"zh-CN")
        u.rate=0.49;u.pitchMultiplier=0.99
        let s=AVSpeechSynthesizer();synth=s
        let slices=SynthBuffer()
        s.write(u){ [weak self] audio in
            guard let b=audio as? AVAudioPCMBuffer else{return}
            if b.frameLength>1{
                if let cv=AVAudioConverter(from:b.format,to:mono),let res=converted(b,cv){slices.parts.append(res)}
                return
            }
            DispatchQueue.main.async{
                guard let self=self,self.ticket==seq,self.preparing else{return}
                guard let output=slices.combined() else{self.fail(seq);return}
                self.doPlay(output,seq)
            }
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+6.5){ [weak self] in
           if self?.preparing==true{self?.fail(seq)}
        }
    }
}
final class SynthBuffer:@unchecked Sendable {
    var parts=[AVAudioPCMBuffer]()
    func combined()->AVAudioPCMBuffer?{
        let size=parts.reduce(0){$0+Int($1.frameLength)}
        guard size>0,let b=AVAudioPCMBuffer(pcmFormat:mono,frameCapacity:AVAudioFrameCount(size)),let ptr=b.floatChannelData?[0] else{return nil}
        b.frameLength=b.frameCapacity;var index=0
        for part in parts{
            let count=Int(part.frameLength)
            ptr.advanced(by:index).update(from:part.floatChannelData![0],count:count)
            index+=count
        }
        return b
    }
}
