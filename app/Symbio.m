#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <stdio.h>

// WebKit owns the shared top bar. AppKit keeps the window, menus and saved scene order.
#ifdef SYMBIO_VOICE
#import "Voice-Swift.h"
#endif
#ifdef VOICE_QA
static NSString *const rootURL=@"http://127.0.0.1:18765";
static const NSInteger deskPort=18765;
#elif defined(SYMBIO_VOICE) && !defined(SYMBIO_INSTALLED)
static NSString *const rootURL=@"http://127.0.0.1:18764";
static const NSInteger deskPort=18764;
#else
static NSString *const rootURL=@"http://127.0.0.1:18761";
static const NSInteger deskPort=18761;
#endif
static NSColor *rgb(int n) {
    return [NSColor colorWithSRGBRed:((n>>16)&255)/255. green:((n>>8)&255)/255. blue:(n&255)/255. alpha:1];
}
static NSArray *scenes(void) {
    return @[@[@"review",@"个人复盘"],
             @[@"inspiration",@"灵感收集"],
             @[@"read",@"书籍阅读"],
             @[@"invest",@"投资体系"],
             @[@"video",@"视频制作"],
             @[@"career",@"工作相关"],
             @[@"film",@"个人爱好"],
             @[@"radar",@"副业雷达"],
             @[@"media",@"自媒体工作台"]];
}
static NSString *const sceneOrderKey=@"sceneOrder";

// Saved preferences can outlive a scene or predate a newly added one.
static NSArray<NSString *> *sceneKeys(NSArray<NSString *> *saved) {
    NSMutableArray *keys=[NSMutableArray array];
    for(NSArray *scene in scenes())[keys addObject:scene[0]];
    NSMutableOrderedSet *order=[NSMutableOrderedSet orderedSet];
    for(NSString *key in saved)if([keys containsObject:key])[order addObject:key];
    [order addObjectsFromArray:keys];
    return order.array;
}
static NSArray *tools(void) {
    return @[@[@"rules",@"长期记忆"],
             @[@"mail",@"协作箱"],
             @[@"grow",@"成长记录"],
             @[@"help",@"指南与备份"]];
}
static NSTextField *label(NSString *s,CGFloat size,NSFontWeight weight,int color) {
    NSTextField *v=[NSTextField labelWithString:s];
    v.font=[NSFont systemFontOfSize:size weight:weight];
    v.textColor=rgb(color);
    return v;
}

static NSString *navigationTitle(NSString *key) {
    for(NSArray *item in [scenes() arrayByAddingObjectsFromArray:tools()])
        if([item[0] isEqual:key])return item[1];
    return @"工作台";
}

// Only a real click inside the video desk or its delivery dialog can request a save.
// Use a separate script world so that the page and embedded agents cannot post requests.
static void installVideoDownloads(WKUserContentController *controller,id<WKScriptMessageHandler> owner) {
    WKContentWorld *world=WKContentWorld.defaultClientWorld;
    [controller addScriptMessageHandler:owner contentWorld:world name:@"videoSave"];
    NSString *script=
        @"document.addEventListener('click',e=>{"
         "const a=e.composedPath().find(n=>n instanceof HTMLAnchorElement&&n.hasAttribute('download'));"
         "const desk=document.getElementById('production');"
         "if(!a||!desk||desk.hidden)return;"
         "const path=a.getAttribute('href')||'';"
         "if(path.endsWith('/delivery.zip')?!a.closest('#pop[open] #content'):a.getRootNode()!==desk.shadowRoot)return;"
         "e.preventDefault();"
         "if(e.isTrusted&&e.button===0)window.webkit.messageHandlers.videoSave.postMessage({path,name:a.download});"
         "},true)";
    [controller addUserScript:[[WKUserScript alloc] initWithSource:script
        injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES inContentWorld:world]];
}

static NSURL *videoDownloadURL(NSString *path) {
    if(![path isKindOfClass:NSString.class]||path.length<60||path.length>80)return nil;
    NSString *allowed=@"/production/[0-9a-f]{48}/(film\\.mp4|captions\\.srt|delivery\\.zip|[123](standard|wide)\\.jpg)";
    if([path rangeOfString:allowed options:NSRegularExpressionSearch].length!=path.length)return nil;
    return [NSURL URLWithString:[rootURL stringByAppendingString:path]];
}

// Write serially beside the destination. Only a complete response replaces a file
// approved in the save panel. Neither the one-hour URL nor the desktop key is saved.
@interface VideoTransfer : NSObject<NSURLSessionDataDelegate>
@property(strong) NSURL *source,*staged;
@property(strong) NSFileHandle *file;
@property(strong) NSURLSessionDataTask *task;
@property(copy) void (^finished)(BOOL);
@property unsigned long long received,expected;
@property BOOL cancelled;
@end
@implementation VideoTransfer
- (void)start:(NSURL *)source destination:(NSURL *)dest finished:(void (^)(BOOL))finished {
    NSFileManager *manager=NSFileManager.defaultManager;
    NSURL *dir=[manager URLForDirectory:NSItemReplacementDirectory inDomain:NSUserDomainMask
                       appropriateForURL:dest create:YES error:NULL];
    NSURL *staged=self.staged=[dir URLByAppendingPathComponent:@"video.part"];
    if(!dir||![manager createFileAtPath:staged.path contents:nil attributes:@{NSFilePosixPermissions:@0600}]||
       !(self.file=[NSFileHandle fileHandleForWritingToURL:staged error:NULL])){
        if(dir)[manager removeItemAtURL:dir error:NULL];
        finished(NO);return;
    }
    self.source=source;
    NSURLSessionConfiguration *cfg=NSURLSessionConfiguration.ephemeralSessionConfiguration;
    cfg.URLCache=nil;cfg.HTTPCookieStorage=nil;cfg.URLCredentialStorage=nil;cfg.connectionProxyDictionary=@{};
    cfg.timeoutIntervalForRequest=90;
    NSURLSession *session=[NSURLSession sessionWithConfiguration:cfg delegate:self delegateQueue:nil];
    self.task=[session dataTaskWithURL:source];
    self.finished=^(BOOL ok){
        if(ok)ok=rename(staged.fileSystemRepresentation,dest.fileSystemRepresentation)==0;
        [manager removeItemAtURL:dir error:NULL];
        finished(ok);
    };
    [self.task resume];
    [session finishTasksAndInvalidate];
}
- (void)URLSession:(NSURLSession *)s task:(NSURLSessionTask *)t willPerformHTTPRedirection:(NSHTTPURLResponse *)response
        newRequest:(NSURLRequest *)request completionHandler:(void (^)(NSURLRequest *))done {done(nil);}
- (void)URLSession:(NSURLSession *)s task:(NSURLSessionTask *)t didReceiveChallenge:(NSURLAuthenticationChallenge *)challenge
        completionHandler:(void (^)(NSURLSessionAuthChallengeDisposition,NSURLCredential *))done {
    done(NSURLSessionAuthChallengeCancelAuthenticationChallenge,nil);
}
- (void)URLSession:(NSURLSession *)s dataTask:(NSURLSessionDataTask *)task didReceiveResponse:(NSURLResponse *)response
        completionHandler:(void (^)(NSURLSessionResponseDisposition))done {
    NSDictionary *types=@{@"jpg":@[@"image/jpeg"],@"mp4":@[@"video/mp4"],@"zip":@[@"application/zip"],
                          @"srt":@[@"application/x-subrip",@"application/octet-stream",@"text/plain",@"text/srt"]};
    BOOL ok=[response isKindOfClass:NSHTTPURLResponse.class]&&[(NSHTTPURLResponse *)response statusCode]==200&&
        [response.URL isEqual:self.source]&&[types[self.source.pathExtension] containsObject:response.MIMEType.lowercaseString]&&
        response.expectedContentLength>0;
    if(ok)self.expected=response.expectedContentLength;
    done(ok?NSURLSessionResponseAllow:NSURLSessionResponseCancel);
}
- (void)URLSession:(NSURLSession *)s dataTask:(NSURLSessionDataTask *)task didReceiveData:(NSData *)data {
    if(data.length>self.expected-self.received||![self.file writeData:data error:NULL]){[task cancel];return;}
    self.received+=data.length;
}
- (void)URLSession:(NSURLSession *)s task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error {
    BOOL ok=!error&&self.expected>0&&self.received==self.expected&&[self.file synchronizeAndReturnError:NULL];
    ok=[self.file closeAndReturnError:NULL]&&ok;
    dispatch_async(dispatch_get_main_queue(),^{
        self.finished(ok&&!self.cancelled);
        self.finished=nil;self.task=nil;
    });
}
@end

@interface Symbio : NSObject<NSApplicationDelegate,NSWindowDelegate,WKUIDelegate,WKNavigationDelegate,WKScriptMessageHandler>
@property(strong) NSWindow *window;
@property(strong) NSUserDefaults *preferences;
@property(copy) NSArray<NSString *> *sceneOrder;
@property(copy) NSString *activePage;
@property(strong) NSMenu *sceneMenu;
@property BOOL readingFocus,settingsOpen;
@property(copy) NSDictionary *appearance;
@property(strong) WKWebView *board;
#ifdef SYMBIO_VOICE
@property(strong) SymbioVoice *voice;
#endif
@property(strong) VideoTransfer *videoTransfer;
@property(strong) NSView *cover;
@property(strong) NSTextField *message;
@property(strong) NSProgressIndicator *spinner;
@property(strong) NSButton *retry;
@property(strong) NSTask *server;
@property(strong) NSFileHandle *control;
@property(copy) NSString *folder,*key;
@property BOOL quitting,loaded,standalone;
@end
@implementation Symbio
- (void)notify:(NSString *)text {
    NSAlert *a=[NSAlert new];a.messageText=@"共生 · Symbio";a.informativeText=text;
    [a addButtonWithTitle:@"知道了"];[a runModal];
}
- (NSMenu *)menu:(NSString *)title {
    NSMenuItem *item=[NSMenuItem new];
    item.submenu=[[NSMenu alloc] initWithTitle:title];
    [NSApp.mainMenu addItem:item];
    return item.submenu;
}
- (void)add:(NSMenu *)menu title:(NSString *)title code:(NSString *)code key:(NSString *)key {
    NSMenuItem *item=[menu addItemWithTitle:title action:@selector(choose:) keyEquivalent:key.lowercaseString];
    if(![key isEqual:key.lowercaseString])item.keyEquivalentModifierMask=NSEventModifierFlagCommand|NSEventModifierFlagShift;
    item.identifier=code;item.target=self;
}
- (void)sendSceneOrder {
    [self.board callAsyncJavaScript:@"window.SymbioDesktop.setSceneOrder(order)"
        arguments:@{@"order":self.sceneOrder} inFrame:nil
        inContentWorld:WKContentWorld.pageWorld completionHandler:nil];
}
- (void)settingsAction:(NSString *)action value:(id)value {
    // Reordering is available both from the top bar and in Settings.
    if([action isEqual:@"order"] && [value isKindOfClass:NSArray.class] && [value isEqual:sceneKeys(value)]){
        [self applySceneOrder:value];
        return;
    }
    if(!self.settingsOpen)return;
    if([action isEqual:@"folder"] && [value isKindOfClass:NSString.class]){
        NSDictionary *paths=@{@"data":@"本地资料",@"practice":@"本地资料/练习区",@"backups":@"本地备份"};
        NSString *relative=paths[value];
        if(!relative)return;
        NSString *path=[self.folder stringByAppendingPathComponent:relative];
        BOOL directory=NO;
        if(![NSFileManager.defaultManager fileExistsAtPath:path isDirectory:&directory] || !directory ||
           ![NSWorkspace.sharedWorkspace openURL:[NSURL fileURLWithPath:path isDirectory:YES]])
            [self notify:@"文件夹尚未创建或暂时无法打开。"];
        return;
    }
}
- (void)resetSceneOrder:(id)sender { [self applySceneOrder:sceneKeys(nil)]; }
- (void)applySceneOrder:(NSArray<NSString *> *)order {
    if([order isEqual:self.sceneOrder])return;
    self.sceneOrder=order;
    if([order isEqual:sceneKeys(nil)])[self.preferences removeObjectForKey:sceneOrderKey];
    else [self.preferences setObject:order forKey:sceneOrderKey];
    NSInteger index=0;
    for(NSString *key in self.sceneOrder){
        NSMenuItem *item=[self.sceneMenu itemAtIndex:++index]; // ⌘0 stays on the overview.
        item.title=navigationTitle(key);
        item.identifier=key;
    }
    if(self.loaded)[self sendSceneOrder];
}
- (void)menus {
    NSApp.mainMenu=[NSMenu new];
    NSMenu *app=[self menu:@"共生"];
    [app addItemWithTitle:@"关于共生 · Symbio" action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@""];
    [self add:app title:@"设置…" code:@"settings" key:@","];
    [app addItem:NSMenuItem.separatorItem];
    [app addItemWithTitle:@"隐藏共生" action:@selector(hide:) keyEquivalent:@"h"];
    [app addItemWithTitle:@"退出共生" action:@selector(terminate:) keyEquivalent:@"q"];
    NSMenu *file=[self menu:@"文件"];
    [self add:file title:@"新建任务" code:@"new" key:@"n"];
    [self add:file title:@"记录记忆" code:@"addmem" key:@"N"];
    [self add:file title:@"保存当前任务" code:@"save" key:@"s"];
    [file addItem:NSMenuItem.separatorItem];
    [self add:file title:@"创建本地备份" code:@"backup" key:@"B"];
    [self add:file title:@"在访达中显示本地资料" code:@"files" key:@""];
    [file addItemWithTitle:@"关闭窗口" action:@selector(performClose:) keyEquivalent:@"w"];
    NSMenu *edit=[self menu:@"编辑"];
    [edit addItemWithTitle:@"撤销" action:@selector(undo:) keyEquivalent:@"z"];
    [edit addItemWithTitle:@"重做" action:@selector(redo:) keyEquivalent:@"Z"];
    [edit addItem:NSMenuItem.separatorItem];
    [edit addItemWithTitle:@"剪切" action:@selector(cut:) keyEquivalent:@"x"];
    [edit addItemWithTitle:@"复制" action:@selector(copy:) keyEquivalent:@"c"];
    [edit addItemWithTitle:@"粘贴" action:@selector(paste:) keyEquivalent:@"v"];
    [edit addItemWithTitle:@"全选" action:@selector(selectAll:) keyEquivalent:@"a"];
    NSMenu *view=[self menu:@"显示"];
    [self add:view title:@"显示或隐藏工作台导航" code:@"toggle" key:@"\\"];
    [self add:view title:@"添加组件" code:@"catalog" key:@"K"];
    [self add:view title:@"场景布局" code:@"layout" key:@"L"];
    [view addItem:NSMenuItem.separatorItem];
    [self add:view title:@"放大" code:@"zoomin" key:@"="];
    [self add:view title:@"缩小" code:@"zoomout" key:@"-"];
    [self add:view title:@"实际大小" code:@"normal" key:@""];
    NSMenu *nav=self.sceneMenu=[self menu:@"场景"];
    [self add:nav title:@"工作台" code:@"home" key:@"0"];
    int n=0;
    for(NSString *key in self.sceneOrder)
        [self add:nav title:navigationTitle(key) code:key key:[NSString stringWithFormat:@"%d",++n]];
    [nav addItem:NSMenuItem.separatorItem];
    [nav addItemWithTitle:@"恢复默认场景顺序" action:@selector(resetSceneOrder:) keyEquivalent:@""].target=self;
    [nav addItem:NSMenuItem.separatorItem];
    for(NSArray *s in tools())[self add:nav title:s[1] code:s[0] key:@""];
    [self add:nav title:@"切换资料区" code:@"zone" key:@""];
    [self add:nav title:@"DSH 核心" code:@"runtime" key:@","];
    nav.itemArray.lastObject.keyEquivalentModifierMask=NSEventModifierFlagCommand|NSEventModifierFlagOption;
    NSMenu *window=[self menu:@"窗口"]; NSApp.windowsMenu=window;
    [window addItemWithTitle:@"最小化" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    [window addItemWithTitle:@"缩放" action:@selector(performZoom:) keyEquivalent:@""];
    [window addItemWithTitle:@"进入全屏" action:@selector(toggleFullScreen:) keyEquivalent:@"f"].keyEquivalentModifierMask=NSEventModifierFlagCommand|NSEventModifierFlagControl;
    [self add:[self menu:@"帮助"] title:@"指南与备份" code:@"help" key:@"?"];
}
- (void)choose:(NSMenuItem *)sender {
    NSString *cmd=sender.identifier;
    if(self.settingsOpen&&![@[@"zoomin",@"zoomout",@"normal"] containsObject:cmd])return;
    if([cmd isEqual:@"toggle"]){
        if(self.readingFocus){
            [self.board evaluateJavaScript:@"document.querySelector('#kn [data-kn=focus]')?.click()" completionHandler:nil];
            return;
        }
        [self.board evaluateJavaScript:@"window.SymbioDesktop?.toggleNavigation()" completionHandler:nil];
        return;
    }
    if([cmd isEqual:@"files"]){
        NSURL *p=[NSURL fileURLWithPath:[self.folder stringByAppendingPathComponent:@"本地资料"] isDirectory:YES];
        [NSWorkspace.sharedWorkspace openURL:p];return;
    }
    if([@[@"zoomin",@"zoomout",@"normal"] containsObject:cmd]){
        double z=[cmd isEqual:@"normal"]?1:self.board.pageZoom+([cmd isEqual:@"zoomin"]?.1:-.1);
        self.board.pageZoom=MIN(1.6,MAX(.8,z));return;
    }
    if(!self.loaded||self.quitting)return;
    [self.window makeKeyAndOrderFront:nil];
    [self.board callAsyncJavaScript:@"await window.SymbioDesktop.perform(name)" arguments:@{@"name":cmd}
                       inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:nil];
}
// Let AppKit inherit the system appearance in auto mode. Forcing Aqua or DarkAqua
// in that mode would also pin WebKit's prefers-color-scheme media query.
- (void)applyAppearance:(NSDictionary *)value {
    if(![value isKindOfClass:NSDictionary.class]||[value isEqual:self.appearance])return;
    NSString *mode=value[@"mode"],*hex=value[@"accent"];
    if(![@[@"system",@"light",@"dark"] containsObject:mode]||
       ![value[@"size"] isKindOfClass:NSNumber.class]||![value[@"dark"] isKindOfClass:NSNumber.class]||
       ![hex isKindOfClass:NSString.class]||hex.length!=7||![hex hasPrefix:@"#"])return;
    unsigned color;
    NSScanner *scanner=[NSScanner scannerWithString:[hex substringFromIndex:1]];
    if(![scanner scanHexInt:&color]||!scanner.isAtEnd)return;
    CGFloat size=MIN(16,MAX(12,[value[@"size"] integerValue]));
    BOOL dark=[value[@"dark"] boolValue];
    if(![self.appearance[@"mode"] isEqual:mode])
        NSApp.appearance=[mode isEqual:@"system"]?nil:
            [NSAppearance appearanceNamed:[mode isEqual:@"dark"]?NSAppearanceNameDarkAqua:NSAppearanceNameAqua];
    self.appearance=@{@"mode":mode,@"size":@(size),@"accent":hex,@"dark":@(dark)};
    // Mirror only the resolved palette for the launch screen, before the local page loads.
    [self.preferences setObject:self.appearance forKey:@"launchAppearance"];
    self.window.backgroundColor=rgb(dark?0x121a1e:0xf5f8f7);
    self.board.underPageBackgroundColor=self.window.backgroundColor;
    self.cover.layer.backgroundColor=self.window.backgroundColor.CGColor;
    self.message.textColor=rgb(dark?0xdfe9e8:0x26584c);
    self.message.font=[NSFont systemFontOfSize:size+1 weight:NSFontWeightMedium];
    [self fit];
}
- (void)saveVideo:(NSDictionary *)body {
    NSURL *source=videoDownloadURL(body[@"path"]);
    if(!source||!self.loaded||self.quitting||!self.server.isRunning||self.videoTransfer||
       self.window.attachedSheet||self.settingsOpen||![self.activePage isEqual:@"video"])return;
    NSSavePanel *panel=NSSavePanel.savePanel;
    NSString *name=body[@"name"];
    panel.nameFieldStringValue=[source.lastPathComponent isEqual:@"delivery.zip"]&&
        [name isKindOfClass:NSString.class]&&name.length<32&&name.length&&
        [name rangeOfString:@"交付-v[1-9][0-9]*\\.zip" options:NSRegularExpressionSearch].length==name.length?
        name:source.lastPathComponent;
    VideoTransfer *transfer=self.videoTransfer=[VideoTransfer new];
    NSTask *server=self.server;
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result){
        if(result!=NSModalResponseOK){self.videoTransfer=nil;return;}
        if(self.server!=server||!server.isRunning){
            self.videoTransfer=nil;[self notify:@"本机服务已断开，请重新打开工程后再试。"];return;
        }
        NSURL *target=panel.URL;
        if(!target.isFileURL||![target.pathExtension.lowercaseString isEqual:source.pathExtension]){
            self.videoTransfer=nil;[self notify:@"请保留原文件的扩展名。"];return;
        }
        NSAlert *progress=[NSAlert new];
        progress.messageText=@"正在保存视频交付文件…";
        progress.informativeText=target.lastPathComponent;
        [progress addButtonWithTitle:@"取消"];
        [progress beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse code){
            if(code==NSAlertFirstButtonReturn){transfer.cancelled=YES;[transfer.task cancel];}
        }];
        [transfer start:source destination:target finished:^(BOOL ok){
            self.videoTransfer=nil;
            if(progress.window.sheetParent)[self.window endSheet:progress.window returnCode:NSModalResponseStop];
            if(!ok&&!transfer.cancelled)[self notify:@"未能保存。请检查磁盘空间，重新打开工程或导出交付包后再试。"];
        }];
    }];
}
- (void)userContentController:(WKUserContentController *)c didReceiveScriptMessage:(WKScriptMessage *)m {
    if(m.webView!=self.board||!m.frameInfo.isMainFrame||![m.body isKindOfClass:NSDictionary.class])return;
    WKSecurityOrigin *origin=m.frameInfo.securityOrigin;
    if(![origin.host isEqual:@"127.0.0.1"]||origin.port!=deskPort||![origin.protocol isEqual:@"http"])return;
#ifdef SYMBIO_VOICE
    if([m.name isEqual:@"voice"]){
        if(!self.loaded||!self.server.isRunning||self.quitting||![self.board.URL.path isEqual:@"/"])return;
        if([m.body[@"op"] isEqual:@"library"]){
            if(!self.window.isKeyWindow||![self.activePage isEqual:@"home"])return;
            NSString *encoded=@"-";
            BOOL remember=NO;
            if([m.body[@"select"] isEqual:@YES]){
                NSOpenPanel *panel=[NSOpenPanel openPanel];
                panel.title=@"连接正式工作台";
                NSString *formal=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/Symbio"];
                if(!self.standalone&&[NSFileManager.defaultManager fileExistsAtPath:formal])
                    panel.directoryURL=[NSURL fileURLWithPath:formal isDirectory:YES];
                panel.message=self.standalone ? @"当前工作台已直接使用安装版资料。只在需要时选择另一份工作台的「本地资料」或其上级目录。写入需单独确认。" : @"选择正式工作台的「本地资料」或它的上级目录。可查九个场景的进度、知识库和有效偏好。写入任务需要逐次确认。资料不会自动发给模型。断开连接时会清除记忆。";
                NSButton *saveLink=[NSButton checkboxWithTitle:@"记住此资料库，下次启动自动连接" target:nil action:nil];
                [saveLink sizeToFit];
                panel.accessoryView=saveLink;
                panel.accessoryViewDisclosed=YES;
                panel.prompt=@"连接";
                panel.canChooseDirectories=YES;panel.canChooseFiles=NO;
                panel.canCreateDirectories=NO;panel.allowsMultipleSelection=NO;
                if([panel runModal]!=NSModalResponseOK||!panel.URL.isFileURL)return;
                remember=saveLink.state==NSControlStateValueOn;
                encoded=[[panel.URL.path dataUsingEncoding:NSUTF8StringEncoding] base64EncodedStringWithOptions:0];
            }
            NSString *command=[NSString stringWithFormat:@"%@ %@\n",remember?@"SOURCE_SAVE":@"SOURCE",encoded];
            if(![self.control writeData:[command dataUsingEncoding:NSUTF8StringEncoding] error:nil])
                [self notify:@"未能连接本机资料服务。"];
        }else [self.voice receive:m.body];
        return;
    }
#endif
    if([m.name isEqual:@"videoSave"]){
        if([m.world isEqual:WKContentWorld.defaultClientWorld])[self saveVideo:m.body];
        return;
    }
    if([m.body[@"settingsAction"] isKindOfClass:NSString.class]){
        [self settingsAction:m.body[@"settingsAction"] value:m.body[@"value"]];
        return;
    }
    NSString *scene=m.body[@"scene"],*view=m.body[@"view"];
    if(![scene isKindOfClass:NSString.class]||![view isKindOfClass:NSString.class])return;
    if(![self.sceneOrder isEqual:m.body[@"sceneOrder"]])[self sendSceneOrder];
    self.loaded=YES;self.cover.hidden=YES;[self.spinner stopAnimation:nil];
    BOOL practice=[m.body[@"practice"] boolValue];
    NSString *active=[view isEqual:@"help"]?view:(scene.length?scene:([@[@"rules",@"mail",@"grow"] containsObject:view]?view:@"home"));
    [self applyAppearance:m.body[@"appearance"]];
    self.activePage=active;
#ifdef SYMBIO_VOICE
    [self.voice setHome:[active isEqual:@"home"] && ![m.body[@"settings"] boolValue]];
#endif
    self.readingFocus=[m.body[@"readingFocus"] boolValue];
    BOOL settings=self.settingsOpen=[m.body[@"settings"] boolValue];
    self.window.title=settings?@"共生 · Symbio  /  设置":[NSString stringWithFormat:@"共生 · Symbio%@%@",practice?@"  /  练习区":@"",
        [active isEqual:@"home"]?@"":[@"  /  " stringByAppendingString:navigationTitle(active)]];
}
- (void)fit {
    NSRect bounds=self.window.contentView.bounds;
    self.board.frame=bounds;
    self.cover.frame=self.board.frame;
}
- (void)protectHiddenWorkspace {
    if(self.loaded)[self.board evaluateJavaScript:@"window.SymbioDesktop?.hide()" completionHandler:nil];
}
- (void)applicationDidHide:(NSNotification *)n {[self protectHiddenWorkspace];}
- (void)windowDidMiniaturize:(NSNotification *)n {if(n.object==self.window)[self protectHiddenWorkspace];}
- (void)windowDidResize:(NSNotification *)n {if(n.object==self.window)[self fit];}
- (void)buildWindow {
    NSRect screen=NSScreen.mainScreen.visibleFrame;
    NSRect area=NSMakeRect(0,0,MIN(1580,screen.size.width*.94),MIN(990,screen.size.height*.90));
    self.window=[[NSWindow alloc] initWithContentRect:area
        styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable|NSWindowStyleMaskResizable
        backing:NSBackingStoreBuffered defer:NO];
    NSWindow *w=self.window;
    w.title=@"共生 · Symbio";w.releasedWhenClosed=NO;w.delegate=self;
    w.contentMinSize=NSMakeSize(815,622);w.tabbingMode=NSWindowTabbingModeDisallowed;
    w.collectionBehavior=NSWindowCollectionBehaviorFullScreenPrimary;
    [w center];[w setFrameAutosaveName:@"SymbioMain"];
    WKWebViewConfiguration *cfg=[WKWebViewConfiguration new];
    [cfg.userContentController addScriptMessageHandler:self name:@"symbio"];
#ifdef SYMBIO_VOICE
    [cfg.userContentController addScriptMessageHandler:self name:@"voice"];
#ifdef VOICE_QA
    cfg.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;
#endif
#endif
    installVideoDownloads(cfg.userContentController,self);
    self.board=[[WKWebView alloc] initWithFrame:NSZeroRect configuration:cfg];
    self.board.navigationDelegate=self;self.board.UIDelegate=self;
#ifdef SYMBIO_VOICE
    self.voice=[[SymbioVoice alloc] initWithBoard:self.board];
#endif
    [w.contentView addSubview:self.board];
    self.cover=[[NSView alloc] initWithFrame:NSMakeRect(0,0,730,580)];
    self.cover.wantsLayer=YES;self.cover.layer.backgroundColor=rgb(0xf5f8f7).CGColor;
    [w.contentView addSubview:self.cover];
    self.spinner=[NSProgressIndicator new];self.spinner.style=NSProgressIndicatorStyleSpinning;
    self.spinner.frame=NSMakeRect(350,326,30,30);
    self.message=label(@"正在载入工作台…",15,NSFontWeightMedium,0x26584c);
    self.message.frame=NSMakeRect(35,247,660,66);self.message.alignment=NSTextAlignmentCenter;
    self.message.maximumNumberOfLines=3;self.message.lineBreakMode=NSLineBreakByWordWrapping;
    self.retry=[NSButton buttonWithTitle:@"重试" target:self action:@selector(start:)];
    self.retry.frame=NSMakeRect(305,208,120,33);
    for(NSView *v in @[self.spinner,self.message,self.retry]){
        v.autoresizingMask=NSViewMinXMargin|NSViewMaxXMargin|NSViewMinYMargin|NSViewMaxYMargin;
        [self.cover addSubview:v];
    }
    NSDictionary *launch=[self.preferences dictionaryForKey:@"launchAppearance"];
#ifdef SYMBIO_VOICE
    if(!launch)launch=@{@"mode":@"dark",@"dark":@YES,@"size":@14,@"accent":@"#62e6ff"};
#endif
    [self applyAppearance:launch];
    [self fit];
#ifdef VOICE_QA
    w.level=NSFloatingWindowLevel;
    [w setContentSize:NSMakeSize(1280,855)];
    [w setFrameTopLeftPoint:NSMakePoint(MAX(NSMinX(screen),NSMaxX(screen)-NSWidth(w.frame)-12),NSMaxY(screen)-8)];
    w.collectionBehavior=NSWindowCollectionBehaviorCanJoinAllSpaces|NSWindowCollectionBehaviorFullScreenAuxiliary;
    [w orderFrontRegardless];
#else
    [w makeKeyAndOrderFront:nil];[NSApp activateIgnoringOtherApps:YES];
#endif
}

- (BOOL)internalURL:(NSURL *)url {
    return [url.scheme isEqual:@"http"]&&[url.host isEqual:@"127.0.0.1"]&&url.port.integerValue==deskPort;
}
- (void)load:(NSString *)path into:(WKWebView *)web {
    NSMutableURLRequest *request=[NSMutableURLRequest requestWithURL:[NSURL URLWithString:[rootURL stringByAppendingString:path]]];
    [request setValue:self.key forHTTPHeaderField:@"X-Symbio-Desktop"];
    request.cachePolicy=NSURLRequestReloadIgnoringLocalCacheData;
    [web loadRequest:request];
}
- (void)document:(NSString *)path {
    NSWindow *w=[[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,975,675)
        styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskResizable|NSWindowStyleMaskMiniaturizable
        backing:NSBackingStoreBuffered defer:NO];
    w.title=[path isEqual:@"/study"]?@"系统研究与搭建蓝图":@"GitHub 项目对照研究";
    WKWebView *reader=[[WKWebView alloc] initWithFrame:w.contentView.bounds];
    reader.navigationDelegate=self;reader.UIDelegate=self;
    w.contentView=reader;[w center];[w makeKeyAndOrderFront:nil];
    [self load:path into:reader];
}
- (void)webView:(WKWebView *)web decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))answer {
    NSURL *url=a.request.URL;
    BOOL local=[self internalURL:url];
    BOOL doc=local&&[@[@"/study",@"/projects"] containsObject:url.path];
    BOOL allow=NO;
    if(a.targetFrame&&a.targetFrame.isMainFrame) {
        allow=web==self.board?(local&&[url.path isEqual:@"/"]):doc;
    }else if(a.targetFrame&&web==self.board){
        NSInteger port=url.port.integerValue;
        allow=(local&&[url.path hasPrefix:@"/frame/"])||
            ([url.scheme isEqual:@"http"]&&[url.host isEqual:@"127.0.0.1"]&&port>=28770&&port<=28789)||
            [url.absoluteString isEqual:@"about:blank"];
    }
    answer(allow?WKNavigationActionPolicyAllow:WKNavigationActionPolicyCancel);
    if(allow||a.navigationType!=WKNavigationTypeLinkActivated)return;
    if(doc&&web==self.board)[self document:url.path];
    else if([url.scheme isEqual:@"https"]&&url.host.length)[NSWorkspace.sharedWorkspace openURL:url];
}
- (void)webView:(WKWebView *)web runJavaScriptAlertPanelWithMessage:(NSString *)msg initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))done {
    [self notify:msg];done();
}
- (void)webView:(WKWebView *)web runJavaScriptConfirmPanelWithMessage:(NSString *)msg initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))done {
    NSAlert *a=[NSAlert new];a.messageText=msg;
    [a addButtonWithTitle:@"继续"];[a addButtonWithTitle:@"取消"];done([a runModal]==NSAlertFirstButtonReturn);
}
- (void)webView:(WKWebView *)web runJavaScriptTextInputPanelWithPrompt:(NSString *)prompt defaultText:(NSString *)value initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSString *))done {
    NSAlert *a=[NSAlert new];a.messageText=prompt;
    NSTextField *field=[[NSTextField alloc] initWithFrame:NSMakeRect(0,0,330,26)];
    field.stringValue=value?:@"";a.accessoryView=field;
    [a addButtonWithTitle:@"确定"];[a addButtonWithTitle:@"取消"];a.window.initialFirstResponder=field;
    done([a runModal]==NSAlertFirstButtonReturn?field.stringValue:nil);
}
- (void)webView:(WKWebView *)web runOpenPanelWithParameters:(WKOpenPanelParameters *)parameters initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSArray<NSURL *> *))done {
    NSOpenPanel *p=[NSOpenPanel openPanel];p.allowsMultipleSelection=parameters.allowsMultipleSelection;
    p.canChooseDirectories=parameters.allowsDirectories;
    [p beginSheetModalForWindow:web.window completionHandler:^(NSModalResponse code){done(code==NSModalResponseOK?p.URLs:nil);}];
}
- (void)failed:(NSString *)message {
    self.cover.hidden=NO;self.loaded=NO;self.retry.hidden=NO;
    [self.spinner stopAnimation:nil];self.message.stringValue=message;
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)web {
#ifdef SYMBIO_VOICE
    if(web==self.board)[self.voice setHome:NO];
#endif
    if(web==self.board&&!self.quitting)[self failed:@"工作区意外中断。请重新载入已保存的内容。"];
}
- (void)webView:(WKWebView *)web didFailProvisionalNavigation:(WKNavigation *)nav withError:(NSError *)error {
    if(web==self.board&&error.code!=NSURLErrorCancelled)[self failed:@"工作区暂时无法连接，请重试。"];
}
- (void)receive:(NSString *)line task:(NSTask *)task {
    if(self.server!=task)return;
#ifdef SYMBIO_VOICE
    if([line hasPrefix:@"FIREFLY "]&&line.length<16384){
        [FireflySystem handle:[line substringFromIndex:8] available:(self.loaded&&!self.quitting) reply:^(NSString *result){
            if(self.server==task&&task.isRunning)
                [self.control writeData:[result dataUsingEncoding:NSUTF8StringEncoding] error:nil];
        }];
        return;
    }
    if([line hasPrefix:@"SOURCE "]&&self.loaded&&!self.quitting){
        [self.board callAsyncJavaScript:@"return await window.VoiceA.library(status)"
               arguments:@{@"status":[line substringFromIndex:7]} inFrame:nil inContentWorld:WKContentWorld.pageWorld
               completionHandler:nil];
        return;
    }
#endif
    if([line hasPrefix:@"READY "]&&line.length==70){
        self.key=[line substringFromIndex:6];
        if(!self.quitting)[self load:@"/" into:self.board];
    }else if([line isEqual:@"BUSY"]&&self.quitting){
        [self cancelQuit:@"DSH 正在处理消息或会话尚未写入本机。请等回复结束，并检查磁盘后再退出。"];
    }
}
- (void)start:(id)sender {
    self.retry.hidden=YES;[self.spinner startAnimation:nil];
    self.message.stringValue=@"正在打开共生…\n首次使用时，请留意 macOS 的磁盘访问提示。";
    if(self.server.isRunning){
        if(self.key)[self load:@"/" into:self.board];
        return;
    }
    self.key=nil;
    NSTask *task=[NSTask new];self.server=task;
#if defined(SYMBIO_VOICE) && !defined(SYMBIO_INSTALLED)
    task.executableURL=[NSURL fileURLWithPath:@"/usr/bin/python3"];
    task.currentDirectoryURL=[NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:@"payload" isDirectory:YES];
    task.arguments=@[@"-I",@"-B",@"-u",@"app/voice/desktop.py",@"--desktop"];
#else
    if(self.standalone){
        // Never fall back to an interpreter or script beside the installed bundle.
        NSURL *resources=NSBundle.mainBundle.resourceURL;
        task.executableURL=[resources URLByAppendingPathComponent:@"runtime/bin/python3.12"];
        task.currentDirectoryURL=[resources URLByAppendingPathComponent:@"payload" isDirectory:YES];
        task.arguments=@[@"-I",@"-S",@"-B",@"-u",@"app/server.py",@"--desktop"];
        NSString *data=[self.folder stringByAppendingPathComponent:@"本地资料"];
        if(![NSFileManager.defaultManager createDirectoryAtPath:data withIntermediateDirectories:YES
              attributes:@{NSFilePosixPermissions:@0700} error:nil]){
            [self failed:@"无法创建本地资料目录，请检查用户目录权限和磁盘空间。"];
            return;
        }
    }else{
        task.executableURL=[NSURL fileURLWithPath:@"/usr/bin/python3"];
        task.currentDirectoryURL=[NSURL fileURLWithPath:self.folder];
        task.arguments=@[@"-B",@"-u",@"app/server.py",@"--desktop"];
    }
#endif
    NSPipe *control=[NSPipe pipe],*events=[NSPipe pipe];
    self.control=control.fileHandleForWriting;
    task.standardInput=control;task.standardOutput=events;task.standardError=NSFileHandle.fileHandleWithNullDevice;
    __weak Symbio *owner=self;
    task.terminationHandler=^(NSTask *t){
        dispatch_async(dispatch_get_main_queue(),^{
            Symbio *self=owner;
            if(self.server!=t)return;
            self.key=nil;self.control=nil;
#ifdef SYMBIO_VOICE
            [self.voice setHome:NO];
#endif
            if(self.quitting){[NSApp replyToApplicationShouldTerminate:YES];return;}
            NSString *reason=self.standalone
                ? @"共生未能启动。请退出应用，检查磁盘空间或重新从安装包复制完整的应用。"
                : @"未能启动。请确认应用与「app」文件夹在同一目录，并允许访问该磁盘。";
            [self failed:t.terminationStatus==48?@"已有工作台占用本机服务。请先退出另一份共生，再重试。":reason];
        });
    };
    NSError *err=nil;
    if(![task launchAndReturnError:&err]){[self failed:err.localizedDescription];return;}
    NSFileHandle *input=events.fileHandleForReading;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),^{
        NSMutableString *buffer=[NSMutableString string];
        while(YES)@autoreleasepool{
            NSData *data=input.availableData;
            if(!data.length)break;
            [buffer appendString:[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding]?:@""];
            NSRange r;
            while((r=[buffer rangeOfString:@"\n"]).location!=NSNotFound){
                NSString *line=[buffer substringToIndex:r.location];
                [buffer deleteCharactersInRange:NSMakeRange(0,NSMaxRange(r))];
                dispatch_async(dispatch_get_main_queue(),^{[owner receive:line task:task];});
            }
        }
    });
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,20*NSEC_PER_SEC),dispatch_get_main_queue(),^{
        if(self.server==task&&task.isRunning&&!self.loaded&&self.retry.hidden){
            if(self.key)[self failed:@"工作区载入超时，请重试。"];
            else self.message.stringValue=@"正在等待本机服务。请检查本机磁盘是否可用，并留意系统的访问提示。";
        }
    });
}
- (void)cancelQuit:(NSString *)reason {
    self.quitting=NO;[NSApp replyToApplicationShouldTerminate:NO];
    if(reason)[self notify:reason];
}
- (void)requestStop {
    if(!self.server.isRunning){[NSApp replyToApplicationShouldTerminate:YES];return;}
    NSError *err=nil;
    if(![self.control writeData:[@"STOP\n" dataUsingEncoding:NSUTF8StringEncoding] error:&err]&&self.server.isRunning)
        [self cancelQuit:@"本机服务暂时没有响应，请重试。"];
}
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender {
#ifdef SYMBIO_VOICE
    [self.voice suspend];
#endif
#ifdef VOICE_QA
    return NSTerminateNow;
#endif
    if(self.videoTransfer)return NSTerminateCancel;
    if(!self.server.isRunning)return NSTerminateNow;
    if(self.quitting)return NSTerminateLater;
    self.quitting=YES;
    dispatch_async(dispatch_get_main_queue(),^{
        if(!self.loaded){[self requestStop];return;}
        [self.board callAsyncJavaScript:@"return await window.SymbioDesktop.closeState()" arguments:@{} inFrame:nil
            inContentWorld:WKContentWorld.pageWorld completionHandler:^(id value,NSError *error){
            if(!self.quitting)return;
            if([value isEqual:@"busy"]){[self cancelQuit:@"正在处理请求，请等完成后再退出。"];return;}
            if([value isEqual:@"saving"]){[self cancelQuit:@"阅读记录、便笺或布局还没有保存好。请等待保存完成，或检查保存提示后再退出。"];return;}
            if(error||![value isEqual:@"ready"]){
                NSAlert *a=[NSAlert new];
                a.messageText=@"要放弃尚未保存的内容并退出吗？";
                a.informativeText=@"未保存的阅读内容、投资研究草稿、未发送的消息或正在编辑的表单可能丢失。";
                [a addButtonWithTitle:@"继续编辑"];[a addButtonWithTitle:@"放弃并退出"];
                if([a runModal]!=NSAlertSecondButtonReturn){[self cancelQuit:nil];return;}
            }
            [self requestStop];
        }];
    });
    return NSTerminateLater;
}
- (BOOL)windowShouldClose:(NSWindow *)sender {
    if(!self.quitting)[NSApp terminate:nil];
    return NO;
}
- (BOOL)applicationShouldHandleReopen:(NSApplication *)app hasVisibleWindows:(BOOL)flag {
    [self.window makeKeyAndOrderFront:nil];return YES;
}
- (void)applicationDidFinishLaunching:(NSNotification *)note {
    self.standalone=[[NSBundle.mainBundle objectForInfoDictionaryKey:@"SymbioStandalone"] boolValue];
    self.folder=self.standalone ? [NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/Symbio"]
                                : NSBundle.mainBundle.bundlePath.stringByDeletingLastPathComponent;
#if defined(SYMBIO_VOICE) && !defined(SYMBIO_INSTALLED)
    self.folder=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/Symbio Voice A"];
#endif
    self.preferences=NSUserDefaults.standardUserDefaults;
    self.sceneOrder=sceneKeys([self.preferences stringArrayForKey:sceneOrderKey]);
    [self menus];[self buildWindow];[self start:nil];
}
@end
// Run the same bundled interpreter and working directory as the desktop. This
// entry point has no window, network listener, or user-supplied script path.
static int scheduledEdition(void) {
    NSBundle *bundle=NSBundle.mainBundle;
    BOOL packaged=[[bundle objectForInfoDictionaryKey:@"SymbioStandalone"] boolValue];
    NSTask *task=[NSTask new];
    if(packaged){
        task.executableURL=[bundle.resourceURL URLByAppendingPathComponent:@"runtime/bin/python3.12"];
        task.currentDirectoryURL=[bundle.resourceURL URLByAppendingPathComponent:@"payload" isDirectory:YES];
        task.arguments=@[@"-I",@"-S",@"-B",@"app/daily.py",@"--scheduled"];
    }else{
        task.executableURL=[NSURL fileURLWithPath:@"/usr/bin/python3"];
        task.currentDirectoryURL=bundle.bundleURL.URLByDeletingLastPathComponent;
        task.arguments=@[@"-B",@"app/daily.py",@"--scheduled"];
    }
    task.standardInput=NSFileHandle.fileHandleWithNullDevice;
    task.standardOutput=NSFileHandle.fileHandleWithNullDevice;
    task.standardError=NSFileHandle.fileHandleWithNullDevice;
    if(![task launchAndReturnError:NULL])return 72;
    [task waitUntilExit];
    return task.terminationStatus;
}

int main(int argc,const char *argv[]) {
    @autoreleasepool {
#if !defined(SYMBIO_VOICE) || defined(SYMBIO_INSTALLED)
        if(argc==2&&!strcmp(argv[1],"--scheduled"))return scheduledEdition();
#endif
        if(argc==2&&!strcmp(argv[1],"--quit")){
            for(NSRunningApplication *other in [NSRunningApplication runningApplicationsWithBundleIdentifier:NSBundle.mainBundle.bundleIdentifier]){
                if(other.processIdentifier!=NSProcessInfo.processInfo.processIdentifier&&[other.bundleURL isEqual:NSBundle.mainBundle.bundleURL])
                    return [other terminate]?0:1;
            }
            return 0;
        }
        NSApplication *app=NSApplication.sharedApplication;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        Symbio *delegate=[Symbio new];app.delegate=delegate;
        [app run];
    }
    return 0;
}
