#if QA
import Foundation
import AppKit
import AVFoundation
import WebKit
let artifacts=URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
func trace(_ args:Any...){print(clockNow(),args);fflush(stdout)}
extension Desk{
 func qaBegin(){
    trace("synthetic start")
    live.stop();live.overrideTest=true;live.isStarting=true
    do{
       try live.configure(false,false,live.generation)
       live.engine?.mainMixerNode.outputVolume=0
       live.mic=true;live.aec=true
       live.tickTimer=Timer.scheduledTimer(withTimeInterval:0.045,repeats:true){[weak self] _ in self?.live.tick()}
       live.newEar()
    }catch{trace("setup error",error)}
 }
 func qaStart(){
    live.emit={ [weak self] k,v in
      if k != "level"{trace(k,v)}
      self?.send(k,v)
    }
    Task { @MainActor in
      @MainActor func pause(_ seconds:Double) async { try? await Task.sleep(for:.seconds(seconds)) }
      @MainActor func snap(_ name:String) async {
         if let image=try? await board.takeSnapshot(configuration:nil),let bytes=image.tiffRepresentation,let png=NSBitmapImageRep(data:bytes)?.representation(using:.png,properties:[:]){try? png.write(to:artifacts.appendingPathComponent(name+".png"))}
      }
      @MainActor func js(_ s:String)async->String{
         do{return String(describing:try await board.evaluateJavaScript(s) ?? "nil")}catch{trace(error);return "error"}
      }
      @MainActor func wait(_ expr:String,_ timeout:Double=12)async{
        let start=clockNow()
        while clockNow()-start<timeout{
          if await js("Boolean(\(expr))")=="1"{return}
          await pause(0.12)
        }
        trace("timeout",expr,await js("JSON.stringify([chat.phase,document.hidden,session])"))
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
      await pause(1.3)
      await wait("!!document.querySelector('[data-v=start]')",4)
      await snap("macIdle")
      trace("home",await js("document.body.innerText.slice(-400)"))
      _=await js("document.querySelector('#begin [data-v=start]').click();true")
      await wait("chat.phase==='speaking'")
      await pause(0.65)
      await snap("macHead")
      await feed("为什么？")
      await wait("chat.phase==='speaking'&&chat.step===1",4)
      await feed("第二条呢？")
      await wait("chat.phase==='speaking'&&chat.step===13",4)
      await feed("等一下，直接说重点。")
      await wait("chat.phase==='speaking'&&chat.step===10",4)
      await wait("chat.phase==='reply'",6)
      await feed("那你能讲个小猫的故事吗？")
      await wait("chat.phase==='speaking'&&chat.step===-1",18)
      trace("dialogue",await js("JSON.stringify(conversation)"))
      await snap("macAnswer")
      await feed("结束对话。")
      await wait("chat.phase==='idle'",7)
      await pause(0.5)
      trace("end",live.running,live.mic,await js("document.querySelector('.soul').dataset.pose"))
      NSApp.terminate(nil)
    }
 }
}
#endif
