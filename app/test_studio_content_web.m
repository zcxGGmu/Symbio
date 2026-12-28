// Offscreen WebKit for test_studio_content_web.py. No persistent profile or desktop bootstrap.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface VideoCheck : NSObject <WKScriptMessageHandler>
@end
@implementation VideoCheck
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    NSString *result = message.body;
    printf("%s\n", result.UTF8String);
    exit([result isEqualToString:@"PASS"] ? 0 : 1);
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc != 4) return 2;
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
        WKWebViewConfiguration *config = [WKWebViewConfiguration new];
        config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
        if (@available(macOS 14.0, *)) config.preferences.inactiveSchedulingPolicy = WKInactiveSchedulingPolicyNone;
        [config.userContentController addScriptMessageHandler:[VideoCheck new] name:@"check"];
        NSRect bounds = NSMakeRect(0, 0, atoi(argv[2]), atoi(argv[3]));
        NSWindow *window = [[NSWindow alloc] initWithContentRect:bounds styleMask:NSWindowStyleMaskBorderless
            backing:NSBackingStoreBuffered defer:NO];
        [window setFrameOrigin:NSMakePoint(-8000, -8000)];
        WKWebView *web = [[WKWebView alloc] initWithFrame:bounds configuration:config];
        window.contentView = web;
        window.ignoresMouseEvents = YES;
        [window orderBack:nil];
        NSString *url = [NSString stringWithFormat:@"http://127.0.0.1:%d/", atoi(argv[1])];
        [web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:url]]];
        [NSApp run];
    }
    return 1;
}
