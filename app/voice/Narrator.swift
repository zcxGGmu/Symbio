import AVFoundation
import Foundation

// One lazy, offline process for previews and replies. Audio stays in memory and uses
// the same output node as system speech, including metering and echo cancellation.
final class Narrator {
    private let root = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".local/share/symbio-studio")
    private let worker = Bundle.main.resourceURL!.appendingPathComponent("payload/app/voice/neural.py")
    private var python:URL {root.appendingPathComponent("voice-env/bin/python")}
    private let neural = ["Serena", "Uncle_Fu", "Vivian", "Ryan"]
    private let reed = "com.apple.eloquence.zh-CN.Reed"
    lazy var voices:[String] = {
        let files = FileManager.default
        let required = ["config.json","vocab.json","merges.txt","tokenizer_config.json","model.safetensors",
                        "speech_tokenizer/config.json","speech_tokenizer/model.safetensors"]
        let installed = files.isExecutableFile(atPath:python.path) && files.isReadableFile(atPath:worker.path)
            && required.allSatisfy {files.isReadableFile(atPath:root.appendingPathComponent("qwen3-tts/"+$0).path)}
        var result = installed ? neural : []
        result.append("Tingting")
        if AVSpeechSynthesisVoice(identifier:reed) != nil {result.append("Reed")}
        return result
    }()
    private let writes = DispatchQueue(label:"local.symbio.narrator.requests")
    private var process:Process?
    private var input:FileHandle?
    private var serial = 0
    private var callback:((Data?)->Void)?
    private var watchdog:DispatchWorkItem?
    private var unload:DispatchWorkItem?

    func select(_ name:String, for speaker:Speaker, fallback:(()->Void)? = nil) {
        speaker.voiceIdentifier = name == "Reed" ? reed : "com.apple.voice.compact.zh-CN.Tingting"
        speaker.stream = nil
        guard neural.contains(name), voices.contains(name) else {return}
        speaker.stream = { [weak self,weak speaker] text, ticket in
            guard let self = self, let speaker = speaker else {return}
            speaker.cancelStream = { [weak self] in self?.cancel() }
            self.start(name,text) { [weak speaker] data in
                guard let speaker = speaker, speaker.ticket == ticket else {return}
                if let data = data, data.isEmpty && speaker.playing {
                    speaker.finishStream(ticket)
                } else if let data = data, let buffer = Self.pcm(data) {
                    speaker.doPlay(buffer,ticket,more:true)
                } else if let fallback = fallback, speaker.preparing {
                    fallback()
                    speaker.systemSpeech(text,ticket)
                } else {speaker.fail(ticket)}
            }
        }
    }

    private static func pcm(_ data:Data)->AVAudioPCMBuffer? {
        guard !data.isEmpty, data.count % 2 == 0,
              let b = AVAudioPCMBuffer(pcmFormat:mono,frameCapacity:AVAudioFrameCount(data.count/2)),
              let samples = b.floatChannelData?[0] else {return nil}
        b.frameLength = b.frameCapacity
        data.withUnsafeBytes { raw in
            for i in 0..<Int(b.frameLength) {
                samples[i] = Float(raw.loadUnaligned(fromByteOffset:2*i,as:Int16.self))/32768
            }
        }
        return b
    }

    private func launch() throws {
        let child = Process(), requests = Pipe(), replies = Pipe()
        child.executableURL = python
        child.arguments = ["-I","-B","-u",worker.path]
        child.environment = ["HOME":NSHomeDirectory(),"PATH":"/usr/bin:/bin","LANG":"en_US.UTF-8"]
        child.standardInput = requests
        child.standardOutput = replies
        child.standardError = FileHandle.nullDevice
        let handle = requests.fileHandleForWriting
        _ = fcntl(handle.fileDescriptor,F_SETNOSIGPIPE,1)
        try child.run()
        process = child
        input = handle
        let output = replies.fileHandleForReading
        DispatchQueue.global(qos:.userInitiated).async { [weak self] in
            var lines = Data()
            while true {
                let block = output.availableData
                if block.isEmpty {break}
                lines.append(block)
                if lines.count > 512*1024 {break}
                while let end = lines.firstIndex(of:10) {
                    let line = lines.prefix(upTo:end)
                    lines.removeSubrange(...end)
                    guard let packet = try? JSONSerialization.jsonObject(with:line) as? [Any],
                          packet.count == 2, let id = packet[0] as? Int else {continue}
                    let audio = (packet[1] as? String).flatMap {Data(base64Encoded:$0)}
                    DispatchQueue.main.async { [weak self] in
                        guard let self = self,self.process === child,self.serial == id else {return}
                        self.receive(audio)
                    }
                }
            }
            DispatchQueue.main.async { [weak self] in
                if self?.process === child {self?.shutdown()}
            }
        }
    }
    private func send(_ object:[String:Any]) {
        guard let child = process, let handle = input,
              var data = try? JSONSerialization.data(withJSONObject:object) else {shutdown();return}
        data.append(10)
        let packet = data
        writes.async { [weak self] in
            do {try handle.write(contentsOf:packet)}
            catch {DispatchQueue.main.async { [weak self] in
                if self?.process === child {self?.shutdown()}
            }}
        }
    }
    private func start(_ name:String,_ text:String,_ play:@escaping (Data?)->Void) {
        cancel()
        unload?.cancel()
        serial += 1
        callback = play
        do {
            if process == nil {try launch()}
            send(["id":serial,"text":text,"voice":name])
            if callback != nil {watch()}
        } catch {shutdown()}
    }
    private func watch() {
        watchdog?.cancel()
        let timeout = DispatchWorkItem { [weak self] in self?.shutdown() }
        watchdog = timeout
        DispatchQueue.main.asyncAfter(deadline:.now()+12,execute:timeout)
    }
    private func receive(_ data:Data?) {
        guard let play = callback else {return}
        if data?.isEmpty == false {watch()}
        else {finished()}
        play(data)
    }
    private func finished() {
        callback = nil
        watchdog?.cancel()
        let idle = DispatchWorkItem { [weak self] in self?.shutdown() }
        unload = idle
        DispatchQueue.main.asyncAfter(deadline:.now()+120,execute:idle)
    }
    private func cancel() {
        guard callback != nil else {return}
        serial += 1
        finished()
        send([:])
    }
    private func shutdown() {
        let child = process
        process = nil
        input = nil
        if child?.isRunning == true {child?.terminate()}
        receive(nil)
    }
}
