// clang -fobjc-arc -framework Cocoa -framework WebKit app/test_sidebar.m -o /tmp/test_sidebar
// Exercise the Mac menu and saved pre-migration order with a private preference suite.
// test_home.py also supplies a temporary loopback port to run the top bar in WebKit.
#define main symbioMain
#import "Symbio.m"
#undef main

@interface TopBarCheck : Symbio
@end
@implementation TopBarCheck
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)m {
    if(!m.frameInfo.isMainFrame)return;
    if([m.name isEqual:@"check"]){
        // Offscreen WebKit can throttle JS timers to one tick per second.
        if([m.body isEqual:@"tick"]){
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 35*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
                [self.board evaluateJavaScript:@"window.testTick()" completionHandler:nil];
            });
            return;
        }
        if([m.body isKindOfClass:NSDictionary.class]){
            if(m.body[@"zoom"]){
                double zoom=[m.body[@"zoom"] doubleValue];
                if(zoom!=.8 && zoom!=1 && zoom!=1.6)exit(4);
                self.board.pageZoom=zoom;
                return;
            }
            NSString *name=m.body[@"snapshot"];
            if(![@[@"home",@"inspiration",@"drawer",@"home-light",@"inspiration-light",@"today",@"due",@"editor",@"daily",@"review-board",@"review",@"review-alt",@"compare",@"material",@"reading",@"evidence",@"codex",@"shelf",@"folder",@"collected",@"illustrated",@"batch",@"receipt",@"compact",@"results",@"tasks",@"archive",@"passage",@"references",@"research",@"changes",@"gaps",@"sharing",@"shared",@"outcomes",@"watch",@"plan-scope",@"plan-live",@"plan-report",@"plan-progress",
                   @"chat-inspiration",@"chat-read",@"chat-invest",@"chat-video",@"chat-media",@"chat-career",@"chat-film",@"chat-radar",@"chat-review",@"chat-knowledge"] containsObject:name])exit(2);
            NSString *folder=NSProcessInfo.processInfo.environment[@"SYMBIO_TEST_SHOTS"];
            void (^done)(void)=^{
                [self.board evaluateJavaScript:@"window.snapshotDone()" completionHandler:nil];
            };
            if(!folder){done();return;}
            NSString *file=[NSString stringWithFormat:@"%@-%.0f.png",name,self.board.bounds.size.width];
            [self.board takeSnapshotWithConfiguration:nil completionHandler:^(NSImage *image,NSError *error){
                NSBitmapImageRep *bitmap=[NSBitmapImageRep imageRepWithData:image.TIFFRepresentation];
                NSData *png=[bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
                if(![png writeToFile:[folder stringByAppendingPathComponent:file] atomically:YES])exit(3);
                done();
            }];
            return;
        }
        printf("%s\n",[m.body UTF8String]);
        exit([m.body isEqual:@"PASS"] ? 0 : 1);
    }
    if([m.body[@"settingsAction"] isEqual:@"order"]){
        [self settingsAction:@"order" value:m.body[@"value"]];
        return;
    }
    self.loaded=YES;
    if(![self.sceneOrder isEqual:m.body[@"sceneOrder"]])[self sendSceneOrder];
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        setbuf(stdout, NULL);
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
        NSString *suite=[@"local.symbio.test." stringByAppendingString:NSUUID.UUID.UUIDString];
        NSUserDefaults *prefs=[[NSUserDefaults alloc] initWithSuiteName:suite];
        TopBarCheck *controller=[TopBarCheck new];
        controller.preferences=prefs;
        controller.sceneOrder=sceneKeys(nil);
        [controller menus];
        NSMenuItem *settings=[[NSApp.mainMenu itemAtIndex:0].submenu itemWithTitle:@"设置…"];
        NSMenuItem *runtime=[controller.sceneMenu itemWithTitle:@"DSH 核心"];
        NSCAssert([settings.keyEquivalent isEqual:@","] && [settings.identifier isEqual:@"settings"] &&
                  settings.keyEquivalentModifierMask==NSEventModifierFlagCommand,@"Settings shortcut");
        NSCAssert([runtime.keyEquivalent isEqual:@","] && runtime.keyEquivalentModifierMask==
                  (NSEventModifierFlagCommand|NSEventModifierFlagOption),@"Conflicting shortcut");
        [controller applyAppearance:@{@"dark":@YES,@"mode":@"dark",@"accent":@"#abc123",@"size":@16}];
        NSCAssert([NSApp.appearance.name isEqual:NSAppearanceNameDarkAqua],@"Dark appearance");
        NSCAssert([[prefs dictionaryForKey:@"launchAppearance"] isEqual:controller.appearance],@"Launch palette");
        [controller applyAppearance:@{@"dark":@NO,@"mode":@"light",@"accent":@"#234567",@"size":@12}];
        NSCAssert([NSApp.appearance.name isEqual:NSAppearanceNameAqua],@"Light appearance");
        [controller applyAppearance:@{@"dark":@NO,@"mode":@"system",@"accent":@"#007965",@"size":@14}];
        NSCAssert(NSApp.appearance==nil,@"System theme pinned");

        NSArray *original=controller.sceneOrder;
        NSCAssert(original.count==9 && [original[1] isEqual:@"inspiration"],@"Unexpected default");
        for(NSArray *bad in @[@[@"film"],@[@"review",@"review"],@[@"unknown"],@[@3]]){
            [controller settingsAction:@"order" value:bad];
            NSCAssert([controller.sceneOrder isEqual:original],@"Rejected invalid order");
        }
        for(int open=0;open<2;open++){
            controller.settingsOpen=open;
            for(NSUInteger from=0;from<9;from++)for(NSUInteger to=0;to<9;to++){
                NSMutableArray *order=original.mutableCopy;
                [order removeObjectAtIndex:from];
                [order insertObject:original[from] atIndex:to];
                [controller settingsAction:@"order" value:order];
                NSCAssert([controller.sceneOrder isEqual:order],@"Order mismatch");
                NSCAssert([sceneKeys([prefs stringArrayForKey:sceneOrderKey]) isEqual:order],@"Order not saved");
                for(NSUInteger n=0;n<=9;n++){
                    NSMenuItem *item=[controller.sceneMenu itemAtIndex:n];
                    NSString *key=n ? order[n-1] : @"home";
                    NSCAssert([item.identifier isEqual:key] && [item.title isEqual:navigationTitle(key)] &&
                        [item.keyEquivalent isEqual:@(n).stringValue],@"Menu and shortcut disagree");
                }
            }
        }
        controller.settingsOpen=NO;
        [controller resetSceneOrder:nil];
        NSCAssert([controller.sceneOrder isEqual:original] && ![prefs objectForKey:sceneOrderKey],@"Reset failed");
        [prefs removePersistentDomainForName:suite];
        puts("OK: appearance, settings, 162 scene positions, shortcuts, persistence and reset");
        if(argc==1)return 0;
        if(argc!=4)return 2;

        NSRect bounds=NSMakeRect(0,0,atoi(argv[2]),atoi(argv[3]));
        NSWindow *window=[[NSWindow alloc] initWithContentRect:bounds styleMask:NSWindowStyleMaskBorderless
            backing:NSBackingStoreBuffered defer:NO];
        controller.window=window;
        WKWebViewConfiguration *config=[WKWebViewConfiguration new];
        config.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;
        if (@available(macOS 14.0, *)) config.preferences.inactiveSchedulingPolicy=WKInactiveSchedulingPolicyNone;
        [config.userContentController addScriptMessageHandler:controller name:@"symbio"];
        [config.userContentController addScriptMessageHandler:controller name:@"check"];
        controller.board=[[WKWebView alloc] initWithFrame:NSZeroRect configuration:config];
        [window.contentView addSubview:controller.board];
        [controller fit];
        NSCAssert(NSEqualRects(controller.board.frame,bounds),@"Unexpected sidebar inset");
        [window setFrameOrigin:NSMakePoint(-8000,-8000)];
        window.ignoresMouseEvents=YES;
        [window orderBack:nil];
        NSString *url=[NSString stringWithFormat:@"http://127.0.0.1:%d/",atoi(argv[1])];
        [controller.board loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:url]]];
        [NSApp run];
    }
    return 1;
}
