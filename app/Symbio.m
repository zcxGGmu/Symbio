#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <stdio.h>

// The window and the navigation model belong to the Mac application.
// WebKit renders only the board, local documents and the installed DSH UI.
static NSString *const rootURL=@"http://127.0.0.1:18761";
static NSColor *rgb(int n) {
    return [NSColor colorWithSRGBRed:((n>>16)&255)/255. green:((n>>8)&255)/255. blue:(n&255)/255. alpha:1];
}
static NSImage *symbol(NSString *name,CGFloat size) {
    return [[NSImage imageWithSystemSymbolName:name accessibilityDescription:nil] imageWithSymbolConfiguration:
            [NSImageSymbolConfiguration configurationWithPointSize:size weight:NSFontWeightMedium]];
}
static NSArray *scenes(void) {
    return @[@[@"review",@"个人复盘",@"sun.horizon",@0xb27c39],
             @[@"inspiration",@"灵感收集",@"lightbulb",@0xc38322],
             @[@"read",@"书籍阅读",@"book",@0x258665],
             @[@"invest",@"投资体系",@"chart.line.uptrend.xyaxis",@0x467bb5],
             @[@"video",@"视频制作",@"video",@0x9166b8],
             @[@"career",@"工作相关",@"briefcase",@0x507f94],
             @[@"film",@"个人爱好",@"film",@0xb16277],
             @[@"radar",@"副业雷达",@"dot.radiowaves.left.and.right",@0x278789],
             @[@"media",@"自媒体工作台",@"rectangle.3.group",@0x007965]];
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
    return @[@[@"rules",@"长期记忆",@"square.stack.3d.up"],
             @[@"mail",@"协作箱",@"tray.2"],
             @[@"grow",@"成长记录",@"leaf"],
             @[@"help",@"指南与备份",@"archivebox"]];
}
static NSTextField *label(NSString *s,CGFloat size,NSFontWeight weight,int color) {
    NSTextField *v=[NSTextField labelWithString:s];
    v.font=[NSFont systemFontOfSize:size weight:weight];
    v.textColor=rgb(color);
    return v;
}

@interface Row : NSButton
@property BOOL dark;
@property BOOL chosen;
@property BOOL hover;
@property BOOL hideHints;
@property CGFloat textSize;
@property(strong) NSColor *accent;
@property(strong) NSColor *ink;
@property(strong) NSTrackingArea *tracking;
@end
@implementation Row
- (void)updateTrackingAreas {
    [super updateTrackingAreas];
    if(self.tracking)[self removeTrackingArea:self.tracking];
    self.tracking=[[NSTrackingArea alloc] initWithRect:NSZeroRect
        options:NSTrackingActiveInActiveApp|NSTrackingMouseEnteredAndExited|NSTrackingInVisibleRect
        owner:self userInfo:nil];
    [self addTrackingArea:self.tracking];
}
- (void)mouseEntered:(NSEvent *)event { self.hover=YES; self.needsDisplay=YES; }
- (void)mouseExited:(NSEvent *)event { self.hover=NO; self.needsDisplay=YES; }
- (void)drawRect:(NSRect)dirty {
    NSRect r=NSInsetRect(self.bounds,0,1);
    NSColor *accent=self.accent?:rgb(self.dark?0x83d9bd:0x007965);
    CGFloat size=self.textSize?:14;
    if(self.chosen||self.hover||self.isHighlighted) {
        [(self.chosen?[accent colorWithAlphaComponent:self.dark?.16:.12]:
          rgb(self.dark?0x263338:self.isHighlighted?0xdbe7e4:0xe4edeb)) setFill];
        [[NSBezierPath bezierPathWithRoundedRect:r xRadius:8 yRadius:8] fill];
    }
    if(self.image){
        NSImage *icon=[self.image copy];
        icon.template=NO;
        [icon lockFocus];
        [(self.chosen?accent:self.dark?rgb(0xa8c4c1):self.ink) setFill];
        NSRectFillUsingOperation(NSMakeRect(0,0,icon.size.width,icon.size.height),NSCompositingOperationSourceIn);
        [icon unlockFocus];
        CGFloat scale=MIN(18/icon.size.width,17/icon.size.height);
        NSSize sz=NSMakeSize(icon.size.width*scale,icon.size.height*scale);
        [icon drawInRect:NSMakeRect(22-sz.width/2,NSMidY(r)-sz.height/2,sz.width,sz.height)
                fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1 respectFlipped:YES hints:nil];
    }
    NSDictionary *style=@{NSFontAttributeName:[NSFont systemFontOfSize:size weight:self.chosen?NSFontWeightSemibold:NSFontWeightRegular],
        NSForegroundColorAttributeName:self.chosen?accent:rgb(self.dark?0xdfe9e8:0x263f3b)};
    [self.title drawAtPoint:NSMakePoint(42,round(NSMidY(r)-[self.title sizeWithAttributes:style].height/2)) withAttributes:style];
    BOOL settings=[self.identifier isEqual:@"settings"];
    if(self.tag>0||settings){
        if(self.hover&&!settings){
            [rgb(self.dark?0x9aadae:0x82968f) setFill];
            for(int i=-1;i<=1;i++)for(int j=0;j<2;j++)
                [[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(3+4*j,NSMidY(r)-1+4*i,2,2)] fill];
        }
        if(self.hideHints)return;
        NSString *key=settings?@"⌘,":[NSString stringWithFormat:@"⌘%ld",(long)self.tag];
        NSDictionary *attr=@{NSFontAttributeName:[NSFont systemFontOfSize:MAX(10,size-3)],
            NSForegroundColorAttributeName:self.chosen?accent:rgb(self.dark?0x9aadae:0x718880)};
        NSSize bounds=[key sizeWithAttributes:attr];
        [key drawAtPoint:NSMakePoint(NSMaxX(r)-11-bounds.width,round(NSMidY(r)-bounds.height/2)) withAttributes:attr];
    }
}
@end

@interface SceneRow : Row
@end

@protocol SceneNavigation <NSObject>
- (void)sceneOrderChanged;
@end
@interface Sidebar : NSView
@property(strong) NSMutableDictionary<NSString *,Row *> *rows;
@property(copy) NSArray<NSString *> *sceneOrder;
@property(weak) id<SceneNavigation> navigation;
@property(strong) NSUserDefaults *preferences;
@property(strong) NSView *insertionLine;
@property(strong) SceneRow *pressedRow;
@property NSPoint pressPoint;
@property(strong) NSImageView *preview;
@property(strong) id escapeMonitor;
@property(strong) NSImageView *logo;
@property(strong) NSTextField *brand,*groupA,*groupB;
@property(strong) NSBox *line;
@end
@implementation Sidebar
- (BOOL)isFlipped { return YES; }
- (void)addRow:(NSArray *)item target:(id)target {
    Row *b=[self.sceneOrder containsObject:item[0]]?[SceneRow new]:[Row new];
    b.title=item[1]; b.identifier=item[0];
    b.bordered=NO; b.image=symbol(item[2],15); b.ink=rgb(item.count>3?[item[3] intValue]:0x54766d);
    b.target=target; b.action=@selector(choose:); b.focusRingType=NSFocusRingTypeExterior;
    b.accessibilityLabel=b.title;
    self.rows[item[0]]=b; [self addSubview:b];
}
- (instancetype)initFor:(id<SceneNavigation>)controller preferences:(NSUserDefaults *)preferences {
    if((self=[super initWithFrame:NSZeroRect])){
        self.navigation=controller;
        self.preferences=preferences;
        self.sceneOrder=sceneKeys([preferences stringArrayForKey:sceneOrderKey]);
        self.wantsLayer=YES; self.layer.backgroundColor=rgb(0xeff5f3).CGColor;
        self.rows=[NSMutableDictionary dictionary];
        self.logo=[NSImageView imageViewWithImage:NSApp.applicationIconImage];
        self.brand=label(@"共生 · Symbio",17,NSFontWeightSemibold,0x153c34);
        self.groupA=label(@"工作场景",12,NSFontWeightMedium,0x718b84);
        self.groupB=label(@"个人空间",12,NSFontWeightMedium,0x718b84);
        self.line=[NSBox new]; self.line.boxType=NSBoxSeparator;
        for(NSView *v in @[self.logo,self.brand,self.groupA,self.groupB,self.line])[self addSubview:v];
        [self addRow:@[@"home",@"工作台",@"square.grid.2x2"] target:controller];
        for(NSArray *s in scenes()){
            [self addRow:s target:controller];
            self.rows[s[0]].toolTip=@"拖动调整场景顺序";
        }
        for(NSArray *s in tools())[self addRow:s target:controller];
        [self addRow:@[@"zone",@"切换到练习区",@"flask"] target:controller];
        [self addRow:@[@"runtime",@"DSH 核心",@"bolt.horizontal.circle",@0x00836c] target:controller];
        [self addRow:@[@"settings",@"设置",@"gearshape"] target:controller];
        self.insertionLine=[NSView new];
        self.insertionLine.wantsLayer=YES;
        self.insertionLine.layer.cornerRadius=1.5;
        self.insertionLine.hidden=YES;
        [self addSubview:self.insertionLine];
        [self orderSceneViews];
    }
    return self;
}
// Keep the accessibility tree in the same order as the visible buttons.
- (void)orderSceneViews {
    NSMutableArray *views=[self.subviews mutableCopy];
    NSUInteger i=[views indexOfObject:self.rows[@"home"]]+1;
    for(NSString *key in self.sceneOrder)views[i++]=self.rows[key];
    self.subviews=views;
}
- (void)applySceneOrder:(NSArray<NSString *> *)order {
    if([order isEqual:self.sceneOrder])return;
    self.sceneOrder=order;
    [self orderSceneViews];
    if([order isEqual:sceneKeys(nil)])[self.preferences removeObjectForKey:sceneOrderKey];
    else [self.preferences setObject:order forKey:sceneOrderKey];
    self.needsLayout=YES;
    [self.navigation sceneOrderChanged];
}
- (void)resetSceneOrder:(id)sender { [self applySceneOrder:sceneKeys(nil)]; }

// The gap is indexed before removing the source row. Aim at a row's center
// to take its position, or at an edge to place the row on that side.
- (NSInteger)gapAtPoint:(NSPoint)p {
    NSRect first=self.rows[self.sceneOrder.firstObject].frame;
    NSRect last=self.rows[self.sceneOrder.lastObject].frame;
    if(!NSPointInRect(p,NSInsetRect(NSUnionRect(first,last),-10,-4)))return NSNotFound;
    NSInteger from=[self.sceneOrder indexOfObject:self.pressedRow.identifier],gap=0;
    for(NSString *key in self.sceneOrder){
        NSRect frame=self.rows[key].frame;
        if(p.y<NSMidY(frame)+(gap<from?1:-1)*NSHeight(frame)/6)break;
        gap++;
    }
    return gap==from||gap==from+1?NSNotFound:gap;
}
- (void)cancelPress {
    [self.pressedRow highlight:NO];
    self.pressedRow.alphaValue=1;
    self.pressedRow=nil;
    self.insertionLine.hidden=YES;
    [self.preview removeFromSuperview];
    self.preview=nil;
    if(self.escapeMonitor)[NSEvent removeMonitor:self.escapeMonitor];
    self.escapeMonitor=nil;
    [NSNotificationCenter.defaultCenter removeObserver:self name:NSWindowDidResignKeyNotification object:self.window];
}
- (void)pressRow:(SceneRow *)row at:(NSPoint)point {
    if(self.pressedRow)[self cancelPress];
    self.pressPoint=point;
    self.pressedRow=row;
    [row highlight:YES];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(cancelPressOnBlur:)
        name:NSWindowDidResignKeyNotification object:self.window];
}
- (void)cancelPressOnBlur:(NSNotification *)note { [self cancelPress]; }
- (void)beginPreview {
    Row *row=self.pressedRow;
    NSBitmapImageRep *snapshot=[row bitmapImageRepForCachingDisplayInRect:row.bounds];
    [row cacheDisplayInRect:row.bounds toBitmapImageRep:snapshot];
    NSImage *image=[[NSImage alloc] initWithSize:row.bounds.size];
    [image addRepresentation:snapshot];
    self.preview=[NSImageView imageViewWithImage:image];
    self.preview.accessibilityElement=NO;
    [self addSubview:self.preview positioned:NSWindowBelow relativeTo:self.insertionLine];
    [row highlight:NO];
    row.alphaValue=.32;
    __weak Sidebar *owner=self;
    self.escapeMonitor=[NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent *(NSEvent *event){
        if(event.keyCode!=53)return event;
        [owner cancelPress];
        return nil;
    }];
}
- (void)dragTo:(NSPoint)p {
    if(!self.pressedRow)return;
    CGFloat dy=p.y-self.pressPoint.y;
    if(!self.preview){
        if(hypot(p.x-self.pressPoint.x,dy)<5)return;
        [self beginPreview];
    }
    NSInteger gap=[self gapAtPoint:p];
    self.preview.frame=NSOffsetRect(self.pressedRow.frame,0,dy);
    self.preview.alphaValue=gap==NSNotFound?.45:.9;
    self.insertionLine.hidden=gap==NSNotFound;
    if(gap==NSNotFound)return;
    Row *first=self.rows[self.sceneOrder.firstObject];
    CGFloat y=NSMinY(first.frame)+gap*NSHeight(first.frame);
    self.insertionLine.frame=NSMakeRect(12,y-1.5,NSWidth(self.bounds)-24,3);
    self.insertionLine.layer.backgroundColor=(first.accent?:rgb(0x00836c)).CGColor;
}
- (void)releaseAt:(NSPoint)p {
    SceneRow *row=self.pressedRow;
    if(!row)return;
    BOOL dragging=self.preview!=nil;
    NSInteger gap=dragging?[self gapAtPoint:p]:NSNotFound;
    [self cancelPress];
    if(!dragging){
        if(NSPointInRect(p,row.frame))[row sendAction:row.action to:row.target];
        return;
    }
    if(gap==NSNotFound)return;
    NSMutableArray *order=[self.sceneOrder mutableCopy];
    NSInteger from=[order indexOfObject:row.identifier];
    [order removeObjectAtIndex:from];
    [order insertObject:row.identifier atIndex:gap-(from<gap)];
    [self applySceneOrder:order];
}
- (void)layout {
    [super layout];
    CGFloat h=self.bounds.size.height,w=self.bounds.size.width;
    CGFloat step=MIN(41,floor((h-266)/(1.0+self.sceneOrder.count+tools().count)));
    self.logo.frame=NSMakeRect(17,15,32,32);
    self.brand.frame=NSMakeRect(56,20,w-62,24);
    CGFloat y=60;
    self.rows[@"home"].frame=NSMakeRect(10,y,w-20,step);
    y+=step+15; self.groupA.frame=NSMakeRect(22,y,110,19); y+=23;
    NSInteger index=0;
    for(NSString *key in self.sceneOrder){
        Row *row=self.rows[key];
        row.tag=++index;
        row.frame=NSMakeRect(10,y,w-20,step);
        row.needsDisplay=YES;
        y+=step;
    }
    y+=15; self.groupB.frame=NSMakeRect(22,y,110,19); y+=23;
    for(NSArray *s in tools()){self.rows[s[0]].frame=NSMakeRect(10,y,w-20,step);y+=step;}
    self.line.frame=NSMakeRect(18,h-125,w-36,1);
    self.rows[@"zone"].frame=NSMakeRect(10,h-118,w-20,34);
    self.rows[@"runtime"].frame=NSMakeRect(10,h-82,w-20,34);
    self.rows[@"settings"].frame=NSMakeRect(10,h-46,w-20,34);
}
@end

// Only scene rows use local tracking. The other buttons keep NSButton behavior.
@implementation SceneRow
- (void)mouseDown:(NSEvent *)event {
    Sidebar *bar=(Sidebar *)self.superview;
    [bar pressRow:self at:[bar convertPoint:event.locationInWindow fromView:nil]];
}
- (void)mouseDragged:(NSEvent *)event {
    Sidebar *bar=(Sidebar *)self.superview;
    [bar dragTo:[bar convertPoint:event.locationInWindow fromView:nil]];
}
- (void)mouseUp:(NSEvent *)event {
    Sidebar *bar=(Sidebar *)self.superview;
    [bar releaseAt:[bar convertPoint:event.locationInWindow fromView:nil]];
}
@end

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

@interface Symbio : NSObject<NSApplicationDelegate,NSWindowDelegate,NSToolbarDelegate,WKUIDelegate,WKNavigationDelegate,WKScriptMessageHandler,SceneNavigation>
@property(strong) NSWindow *window;
@property(strong) Sidebar *sidebar;
@property(strong) NSMenu *sceneMenu;
@property BOOL readingFocus,investmentFocus,settingsOpen;
@property(copy) NSDictionary *appearance;
@property(strong) WKWebView *board;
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
        arguments:@{@"order":self.sidebar.sceneOrder} inFrame:nil
        inContentWorld:WKContentWorld.pageWorld completionHandler:nil];
}
- (void)settingsAction:(NSString *)action value:(id)value {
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
    if([action isEqual:@"order"] && [value isKindOfClass:NSArray.class] &&
       [value isEqual:sceneKeys(value)]) [self.sidebar applySceneOrder:value];
    if([action isEqual:@"sidebar"] && [value isKindOfClass:NSNumber.class])
        [self.sidebar.preferences setBool:![value boolValue] forKey:@"hideSidebar"];
}
- (void)sceneOrderChanged {
    NSInteger index=0;
    for(NSString *key in self.sidebar.sceneOrder){
        NSMenuItem *item=[self.sceneMenu itemAtIndex:++index]; // ⌘0 stays on the overview.
        item.title=self.sidebar.rows[key].title;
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
    [self add:view title:@"显示或隐藏侧栏" code:@"toggle" key:@"\\"];
    [self add:view title:@"添加组件" code:@"catalog" key:@"K"];
    [self add:view title:@"场景布局" code:@"layout" key:@"L"];
    [view addItem:NSMenuItem.separatorItem];
    [self add:view title:@"放大" code:@"zoomin" key:@"="];
    [self add:view title:@"缩小" code:@"zoomout" key:@"-"];
    [self add:view title:@"实际大小" code:@"normal" key:@""];
    NSMenu *nav=self.sceneMenu=[self menu:@"场景"];
    [self add:nav title:@"工作台" code:@"home" key:@"0"];
    int n=0;
    for(NSString *key in self.sidebar.sceneOrder)
        [self add:nav title:self.sidebar.rows[key].title code:key key:[NSString stringWithFormat:@"%d",++n]];
    [nav addItem:NSMenuItem.separatorItem];
    [nav addItemWithTitle:@"恢复默认场景顺序" action:@selector(resetSceneOrder:) keyEquivalent:@""].target=self.sidebar;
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
- (NSArray *)toolbarDefaultItemIdentifiers:(NSToolbar *)t {
    return @[@"toggle",NSToolbarFlexibleSpaceItemIdentifier,@"new",@"addmem",@"files"];
}
- (NSArray *)toolbarAllowedItemIdentifiers:(NSToolbar *)t {return [self toolbarDefaultItemIdentifiers:t];}
- (NSToolbarItem *)toolbar:(NSToolbar *)toolbar itemForItemIdentifier:(NSString *)name willBeInsertedIntoToolbar:(BOOL)flag {
    NSDictionary *data=@{@"toggle":@[@"显示或隐藏侧栏",@"sidebar.left"],@"new":@[@"新建任务",@"square.and.pencil"],
        @"addmem":@[@"记录记忆",@"bookmark"],@"files":@[@"本地资料",@"folder"]};
    NSArray *item=data[name]; if(!item)return nil;
    NSToolbarItem *b=[[NSToolbarItem alloc] initWithItemIdentifier:name];
    b.label=item[0]; b.toolTip=item[0]; b.image=symbol(item[1],15);
    b.action=@selector(choose:);b.target=self; return b;
}
- (void)choose:(id)sender {
    NSString *cmd=[sender isKindOfClass:NSToolbarItem.class]?[sender itemIdentifier]:[sender identifier];
    if(self.settingsOpen&&![@[@"zoomin",@"zoomout",@"normal"] containsObject:cmd])return;
    if([cmd isEqual:@"toggle"]){
        if(self.readingFocus){
            [self.board evaluateJavaScript:@"document.querySelector('#kn [data-kn=focus]')?.click()" completionHandler:nil];
            return;
        }
        self.sidebar.hidden=!self.sidebar.hidden;
        if(!self.investmentFocus)[self.sidebar.preferences setBool:self.sidebar.hidden forKey:@"hideSidebar"];
        [self fit];return;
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
    [self.sidebar.preferences setObject:self.appearance forKey:@"launchAppearance"];
    self.sidebar.layer.backgroundColor=rgb(dark?0x141e21:0xeff5f3).CGColor;
    self.sidebar.brand.textColor=rgb(dark?0xdfe9e8:0x153c34);
    self.sidebar.brand.font=[NSFont systemFontOfSize:size+3 weight:NSFontWeightSemibold];
    self.sidebar.groupA.textColor=self.sidebar.groupB.textColor=rgb(dark?0x9aadae:0x627b73);
    self.sidebar.groupA.font=self.sidebar.groupB.font=[NSFont systemFontOfSize:size-2 weight:NSFontWeightMedium];
    self.sidebar.insertionLine.layer.backgroundColor=rgb(color).CGColor;
    self.sidebar.rows[@"runtime"].ink=rgb(color);
    for(Row *row in self.sidebar.rows.allValues){
        row.dark=dark;row.accent=rgb(color);row.textSize=size;row.needsDisplay=YES;
    }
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
       self.window.attachedSheet||self.settingsOpen||!self.sidebar.rows[@"video"].chosen)return;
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
    if(![origin.host isEqual:@"127.0.0.1"]||origin.port!=18761||![origin.protocol isEqual:@"http"])return;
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
    if(![self.sidebar.sceneOrder isEqual:m.body[@"sceneOrder"]])[self sendSceneOrder];
    self.loaded=YES;self.cover.hidden=YES;[self.spinner stopAnimation:nil];
    BOOL practice=[m.body[@"practice"] boolValue];
    NSString *active=[view isEqual:@"help"]?view:(scene.length?scene:([@[@"rules",@"mail",@"grow"] containsObject:view]?view:@"home"));
    [self applyAppearance:m.body[@"appearance"]];
    BOOL focus=[m.body[@"readingFocus"] boolValue],settings=[m.body[@"settings"] boolValue];
    BOOL invest=[m.body[@"investmentFocus"] boolValue];
    if(invest!=self.investmentFocus||focus!=self.readingFocus||settings!=self.settingsOpen){
        self.investmentFocus=invest;
        self.readingFocus=focus;self.settingsOpen=settings;
        self.sidebar.hidden=settings||focus||invest||[self.sidebar.preferences boolForKey:@"hideSidebar"];
        if(settings)[self.board callAsyncJavaScript:@"window.SymbioDesktop.setSidebar(visible)"
            arguments:@{@"visible":@(![self.sidebar.preferences boolForKey:@"hideSidebar"])}
            inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:nil];
        self.window.toolbar.visible=!settings;
        [self fit];
    }
    Row *zone=self.sidebar.rows[@"zone"],*runtime=self.sidebar.rows[@"runtime"];
    zone.title=practice?@"返回正式库":@"切换到练习区";
    runtime.title=[m.body[@"configured"] boolValue]?([m.body[@"running"] boolValue]?@"DSH 处理中":@"DSH 核心 · 远程"):@"DSH 未配置";
    for(Row *r in self.sidebar.rows.allValues){
        r.hideHints=[m.body[@"hideHints"] boolValue];
        r.chosen=[r.identifier isEqual:active]||([r.identifier isEqual:view]&&![view isEqual:@"home"]);
        r.accessibilityLabel=r.title;r.needsDisplay=YES;
    }
    self.window.title=settings?@"共生 · Symbio  /  设置":[NSString stringWithFormat:@"共生 · Symbio%@%@",practice?@"  /  练习区":@"",
        [active isEqual:@"home"]?@"":[@"  /  " stringByAppendingString:self.sidebar.rows[active].title?:@"工作台"]];
}
- (void)fit {
    NSRect bounds=self.window.contentView.bounds;
    CGFloat width=196+8*((self.sidebar.rows[@"home"].textSize?:14)-14);
    CGFloat side=self.sidebar.hidden?0:width;
    self.sidebar.frame=NSMakeRect(0,0,width,bounds.size.height);
    self.board.frame=NSMakeRect(side,0,bounds.size.width-side,bounds.size.height);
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
    NSToolbar *bar=[[NSToolbar alloc] initWithIdentifier:@"SymbioToolbar"];
    bar.delegate=self;bar.displayMode=NSToolbarDisplayModeIconOnly;
    w.toolbar=bar;w.toolbarStyle=NSWindowToolbarStyleUnifiedCompact;
    [w center];[w setFrameAutosaveName:@"SymbioMain"];
    self.sidebar.hidden=[NSUserDefaults.standardUserDefaults boolForKey:@"hideSidebar"];
    [w.contentView addSubview:self.sidebar];
    WKWebViewConfiguration *cfg=[WKWebViewConfiguration new];
    [cfg.userContentController addScriptMessageHandler:self name:@"symbio"];
    installVideoDownloads(cfg.userContentController,self);
    self.board=[[WKWebView alloc] initWithFrame:NSZeroRect configuration:cfg];
    self.board.navigationDelegate=self;self.board.UIDelegate=self;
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
    [self applyAppearance:[self.sidebar.preferences dictionaryForKey:@"launchAppearance"]];
    [self fit];[w makeKeyAndOrderFront:nil];[NSApp activateIgnoringOtherApps:YES];
}

- (BOOL)internalURL:(NSURL *)url {
    return [url.scheme isEqual:@"http"]&&[url.host isEqual:@"127.0.0.1"]&&url.port.integerValue==18761;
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
    if(web==self.board&&!self.quitting)[self failed:@"工作区意外中断。请重新载入已保存的内容。"];
}
- (void)webView:(WKWebView *)web didFailProvisionalNavigation:(WKNavigation *)nav withError:(NSError *)error {
    if(web==self.board&&error.code!=NSURLErrorCancelled)[self failed:@"工作区暂时无法连接，请重试。"];
}
- (void)receive:(NSString *)line task:(NSTask *)task {
    if(self.server!=task)return;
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
    NSPipe *control=[NSPipe pipe],*events=[NSPipe pipe];
    self.control=control.fileHandleForWriting;
    task.standardInput=control;task.standardOutput=events;task.standardError=NSFileHandle.fileHandleWithNullDevice;
    __weak Symbio *owner=self;
    task.terminationHandler=^(NSTask *t){
        dispatch_async(dispatch_get_main_queue(),^{
            Symbio *self=owner;
            if(self.server!=t)return;
            self.key=nil;self.control=nil;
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
    self.sidebar=[[Sidebar alloc] initFor:self preferences:NSUserDefaults.standardUserDefaults];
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
        if(argc==2&&!strcmp(argv[1],"--scheduled"))return scheduledEdition();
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
