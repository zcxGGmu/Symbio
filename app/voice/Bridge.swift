import AppKit
import AVFoundation
import Speech
import WebKit

// Bound only to Symbio's authenticated main frame by Symbio.m.
@objc(SymbioVoice) final class SymbioVoice: NSObject {
    weak var board: WKWebView?
    let live = Live()
    private var home = false
    private var warming = false
    private var ticket = ""
    private var request = ""
    private var revision = 0
    private var tokens = [(NotificationCenter, NSObjectProtocol)]()

    @objc(initWithBoard:) init(board: WKWebView) {
        self.board = board
        super.init()
        setenv("GGML_METAL_PATH_RESOURCES", Bundle.main.resourcePath!, 1)
        live.emit = { [weak self] name, value in
            guard let self = self else {return}
            self.emit(name, value, self.ticket)
        }
        let workspace = NSWorkspace.shared.notificationCenter
        for name in [NSWorkspace.willSleepNotification, NSWorkspace.sessionDidResignActiveNotification,
                     NSWorkspace.screensDidSleepNotification] {
            watch(workspace,name)
        }
        #if QA
        live.overrideTest = true
        qaStart()
        #else
        for name in [NSApplication.didResignActiveNotification, NSWindow.didMiniaturizeNotification,
                     NSWindow.didResignKeyNotification] {watch(.default, name)}
        #endif
    }
    private func watch(_ center: NotificationCenter,_ name: Notification.Name) {
        let token = center.addObserver(forName:name,object:nil,queue:.main) { [weak self] _ in
            self?.suspend()
        }
        tokens.append((center,token))
    }
    deinit {for (center,token) in tokens {center.removeObserver(token)}}

    @objc func setHome(_ enabled: Bool) {
        home = enabled
        if !enabled {request = "";suspend()}
    }
    @objc func suspend() {
        guard !ticket.isEmpty else {return}
        live.finish()
        ticket = ""
    }
    private func warm() {
        if warming {return}
        warming = true
        live.brain.warm { [weak self] ok in self?.emit("warm",ok,"") }
    }
    private func emit(_ name: String,_ value: Any,_ id: String) {
        guard let board = board, let data = try? JSONSerialization.data(withJSONObject:[id,name,value]),
              let json = String(data:data,encoding:.utf8) else {return}
        #if QA
        if name != "level" {trace(name,value)}
        #endif
        board.evaluateJavaScript("window.VoiceA.signal(...\(json))") { [weak self] _,error in
            if error != nil, let self = self, !id.isEmpty, self.ticket == id {
                self.live.stop()
                self.ticket = ""
            }
        }
    }
    private var focused: Bool {
        live.overrideTest || (NSApp.isActive && board?.window?.isKeyWindow == true)
    }
    // Ask for permission on a deliberate click. Waiting for an event never opens an input node.
    private func authorize(_ id:String) {
        request = id
        #if QA
        request = "";emit("authorized",true,id)
        #else
        Task { @MainActor [weak self] in
            guard let self = self else {return}
            let installed = await SpeechTranscriber.installedLocales.contains {
                $0.identifier.replacingOccurrences(of:"_",with:"-").lowercased() == "zh-cn"
            }
            guard self.home,self.request == id else {return}
            guard SpeechTranscriber.isAvailable,installed else {
                self.emit("denied","本机缺少简体中文听写资源，请先在系统设置中启用普通话听写。也可以用文字回答。",id)
                self.request = "";return
            }
            let granted = await AVCaptureDevice.requestAccess(for:.audio)
            guard self.home,self.request == id else {return}
            self.request = ""
            if granted {self.emit("authorized",true,id)}
            else {self.emit("denied","麦克风未授权。请在系统设置的「隐私与安全性 → 麦克风」中允许共生，或改用文字回答。",id)}
        }
        #endif
    }
    @objc func receive(_ data: NSDictionary) {
        guard let op = data["op"] as? String, let id = data["id"] as? String,
              !id.isEmpty, id.utf8.count <= 72 else {return}
        if op == "end" {
            if request == id {request = ""}
            if ticket == id {ticket = "";live.stop()}
            return
        }
        guard home, focused else {emit("failed","请先回到工作台首页。",id);return}
        if op == "authorize" {warm();authorize(id);return}
        if op == "begin" {
            guard !live.running,!live.isStarting else {emit("failed","已有一轮对话。",id);return}
            let mic = data["mic"] as? Bool == true
            ticket = id
            warm()
            #if QA
            qaBegin(mic)
            #else
            if mic && AVCaptureDevice.authorizationStatus(for:.audio) != .authorized {
                emit("failed","请先允许使用麦克风。",id);ticket = "";return
            }
            live.begin(mic)
            #endif
            return
        }
        guard id == ticket,live.running else {return}
        let text = data["text"] as? String ?? ""
        switch op {
        case "speak": if !text.isEmpty && text.count <= 220 {live.say(text,clip:-1)}
        case "ask": if !text.isEmpty && text.count <= 6000 {live.think(text)}
        case "interrupt": live.interrupt(text)
        case "submit": live.submit()
        default:break
        }
    }
}
