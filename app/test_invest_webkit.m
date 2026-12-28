// Test-only, windowless WebKit. Exchange synthetic JSON with the parent over pipes.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface OfflineStudy : NSObject <WKScriptMessageHandlerWithReply>
@end
@implementation OfflineStudy
- (void)userContentController:(WKUserContentController *)controller
      didReceiveScriptMessage:(WKScriptMessage *)message
                 replyHandler:(void (^)(id, NSString *))reply {
    NSData *data = [NSJSONSerialization dataWithJSONObject:message.body options:0 error:nil];
    if (!data || !message.frameInfo.isMainFrame) exit(2);
    fwrite(data.bytes, 1, data.length, stdout);
    fputc('\n', stdout);
    fflush(stdout);
    char *line = NULL;
    size_t size = 0;
    ssize_t length = getline(&line, &size, stdin);
    if (length <= 0) exit(3);
    NSDictionary *result = [NSJSONSerialization JSONObjectWithData:
        [NSData dataWithBytesNoCopy:line length:length freeWhenDone:YES] options:0 error:nil];
    if (!result) exit(4);
    if (result[@"done"]) exit(0);
    reply(result[@"data"], nil);
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc != 2) return 1;
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
        WKWebViewConfiguration *config = [WKWebViewConfiguration new];
        config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
        [config.userContentController addScriptMessageHandlerWithReply:[OfflineStudy new]
            contentWorld:WKContentWorld.pageWorld name:@"study"];
        WKWebView *view = [[WKWebView alloc] initWithFrame:NSMakeRect(0,0,1280,860) configuration:config];
        NSString *html = [NSString stringWithContentsOfFile:@(argv[1]) encoding:NSUTF8StringEncoding error:nil];
        if (!html) return 5;
        [view loadHTMLString:html baseURL:nil];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 20*NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            exit(6);
        });
        [NSApp run];
        [view stopLoading];
    }
    return 0;
}
