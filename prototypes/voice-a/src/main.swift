import AppKit
import Foundation
import AVFoundation
import WebKit

class Desk: NSObject,NSApplicationDelegate,WKScriptMessageHandler,WKNavigationDelegate,NSWindowDelegate{
    var window:NSWindow!
    var board:WKWebView!
    let live=Live()
    var warmed=false
    var boot=false
    var lastTick=0.0
    let resources=Bundle.main.resourceURL!
    var observers=[NSObjectProtocol]()
    func menu(){
        let bar=NSMenu()
        func group(_ name:String,_ items:[(String,Selector,String)]){
            let sub=NSMenu(title:name)
            let item=NSMenuItem()
            item.submenu=sub;bar.addItem(item)
            for (label,action,key) in items{sub.addItem(withTitle:label,action:action,keyEquivalent:key)}
        }
        group("共生", [("关于共生语音体验",#selector(NSApplication.orderFrontStandardAboutPanel(_:)),""),("隐藏共生",#selector(NSApplication.hide(_:)),"h"),("退出共生",#selector(NSApplication.terminate(_:)),"q")])
        group("编辑",[("撤销",Selector(("undo:")),"z"),("剪切",#selector(NSText.cut(_:)),"x"),("复制",#selector(NSText.copy(_:)),"c"),("粘贴",#selector(NSText.paste(_:)),"v"),("全选",#selector(NSText.selectAll(_:)),"a")])
        group("窗口",[("最小化",#selector(NSWindow.performMiniaturize(_:)),"m"),("关闭",#selector(NSWindow.performClose(_:)),"w")])
        NSApp.mainMenu=bar
    }
    func applicationDidFinishLaunching(_ n:Notification){
        menu()
        let screen=NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1280,height:840)
        let rect=NSRect(x:0,y:0,width:min(1570,screen.width*0.954),height:min(974,screen.height-68))
        let w=NSWindow(contentRect:rect,styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window=w;w.title="共生  ·  Symbio     /     方案 A　语音体验"
        w.minSize=NSSize(width:860,height:670);w.isReleasedWhenClosed=false
        w.backgroundColor=NSColor(calibratedRed:0.02,green:0.055,blue:0.095,alpha:1)
        w.appearance=NSAppearance(named:.darkAqua)
        w.delegate=self
        let cfg=WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.userContentController.add(self,name:"voice")
        let b=WKWebView(frame:rect,configuration:cfg)
        board=b;b.navigationDelegate=self
        b.setValue(false,forKey:"drawsBackground")
        w.contentView=b;w.center()
        #if QA
        // Keep the synthetic scene visible without taking keyboard focus.
        // A covered WKWebView suspends the particle renderer and closes the conversation.
        w.title="共生 · 合成语音验证（不使用麦克风）"
        w.setContentSize(NSSize(width:900,height:670))
        w.setFrameTopLeftPoint(NSPoint(x:screen.maxX-908,y:screen.maxY-8))
        w.level = .floating
        w.orderFrontRegardless()
        #else
        w.makeKeyAndOrderFront(nil)
        w.makeFirstResponder(b)
        NSApp.activate(ignoringOtherApps:true)
        #endif
        live.emit={ [weak self] k,v in self?.send(k,v) }
        openPage()
        let nc=NSWorkspace.shared.notificationCenter
        for key in [NSWorkspace.willSleepNotification,NSWorkspace.sessionDidResignActiveNotification,NSWorkspace.screensDidSleepNotification]{
           observers.append(nc.addObserver(forName:key,object:nil,queue:.main){[weak self] _ in self?.live.finish()})
        }
        NSEvent.addLocalMonitorForEvents(matching:.keyDown){[weak self] e in
            if e.keyCode==53 && (self?.live.running==true || self?.live.isStarting==true){self?.live.finish();return nil}
            return e
        }
        live.brain.warm{[weak self] value in self?.warmed=value;self?.send("warm",value)}
        #if QA
        live.overrideTest=true
        qaStart()
        #endif
    }
    func openPage(){
        let path=resources.appendingPathComponent("UI")
        board.loadFileURL(path.appendingPathComponent("index.html"),allowingReadAccessTo:path)
    }
    func webView(_ webView:WKWebView,decidePolicyFor nav:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        let good=nav.targetFrame?.isMainFrame==true && nav.request.url?.standardizedFileURL.path==resources.appendingPathComponent("UI/index.html").standardizedFileURL.path && nav.request.url?.isFileURL==true
        decisionHandler(good ? .allow:.cancel)
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!){boot=true;send("warm",warmed)}
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){
        live.stop();boot=false;openPage()
    }
    func send(_ key:String,_ v:Any){
        guard boot,let data=try? JSONSerialization.data(withJSONObject:[key,v]),let payload=String(data:data,encoding:.utf8) else{return}
        board.evaluateJavaScript("window.voiceSignal(...\(payload))"){ [weak self] _,err in
            if err != nil && self?.live.running==true && key != "level" {self?.live.stop()}
        }
    }
    func userContentController(_ c:WKUserContentController,didReceive m:WKScriptMessage){
        guard m.frameInfo.isMainFrame,m.webView===board,m.name=="voice",
            board.url?.standardizedFileURL.path==resources.appendingPathComponent("UI/index.html").standardizedFileURL.path,
            let d=m.body as? [String:Any],let op=d["op"] as? String else{return}
        let text=d["text"] as? String ?? ""
        if op=="end" {live.stop();return}
        if op=="begin"{
            guard !live.running,!live.isStarting,(live.overrideTest || window.isKeyWindow) else{send("failed","请回到窗口后再试。");return}
            #if QA
            qaBegin()
            #else
            live.permitBarge = d["barge"] as? Bool ?? true
            live.begin(d["mic"] as? Bool == true)
            #endif
            return
        }
        guard live.running else{return}
        switch op{
          case "speak": if !text.isEmpty && text.count<=240{live.say(text,clip:(d["clip"] as? Int) ?? -1)}
          case "ask": live.think(text)
          case "interrupt":live.interrupt(text)
          case "submit":live.submit()
          case "listen":live.interrupt("")
          default:break
        }
    }
    func applicationDidResignActive(_ n:Notification){if live.running && !live.overrideTest{live.finish()}}
    func windowDidMiniaturize(_ n:Notification){live.finish()}
    func applicationWillTerminate(_ n:Notification){live.stop()}
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool{true}
    func windowWillClose(_ n:Notification){live.stop()}
}
setenv("GGML_METAL_PATH_RESOURCES",Bundle.main.resourcePath!,1)
let app=NSApplication.shared
let desk=Desk()
app.setActivationPolicy(.regular)
app.delegate=desk
app.run()
