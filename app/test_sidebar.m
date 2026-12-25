// Build with clang -fobjc-arc -framework Cocoa -framework WebKit app/test_sidebar.m -o /tmp/test_sidebar
// Uses an offscreen sidebar, a private preference suite and no web service.
#define main symbioMain
#import "Symbio.m"
#undef main

@interface TestPointer : NSObject
@property NSPoint locationInWindow;
@end
@implementation TestPointer
@end

@interface TestController : Symbio
@property NSUInteger clicks;
@end
@implementation TestController
- (void)choose:(id)sender { self.clicks++; }
@end

static NSPoint center(Row *row) {
    return [row convertPoint:NSMakePoint(NSMidX(row.bounds),NSMidY(row.bounds)) toView:nil];
}

int main(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        NSString *suite=[@"local.symbio.test." stringByAppendingString:NSUUID.UUID.UUIDString];
        NSUserDefaults *prefs=[[NSUserDefaults alloc] initWithSuiteName:suite];
        TestController *controller=[TestController new];
        Sidebar *bar=[[Sidebar alloc] initFor:controller preferences:prefs];
        controller.sidebar=bar;
        [controller menus];
        NSWindow *window=[[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,196,920)
            styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
        controller.window=window;
        [window.contentView addSubview:bar];
        NSMenuItem *settings=[[NSApp.mainMenu itemAtIndex:0].submenu itemWithTitle:@"设置…"];
        NSMenuItem *runtime=[controller.sceneMenu itemWithTitle:@"DSH 核心"];
        NSCAssert([settings.keyEquivalent isEqual:@","] && [settings.identifier isEqual:@"settings"] &&
                  settings.keyEquivalentModifierMask==NSEventModifierFlagCommand,@"Settings shortcut");
        NSCAssert([runtime.keyEquivalent isEqual:@","] && runtime.keyEquivalentModifierMask==
                  (NSEventModifierFlagCommand|NSEventModifierFlagOption),@"Conflicting shortcut");
        Row *gear=bar.rows[@"settings"];
        NSCAssert(gear && ![gear isKindOfClass:SceneRow.class] && gear.target==controller,@"Settings button");
        [controller applyAppearance:@{@"dark":@YES,@"mode":@"dark",@"accent":@"#abc123",@"size":@16}];
        NSCAssert([NSApp.appearance.name isEqual:NSAppearanceNameDarkAqua] && gear.dark &&
            [gear.accent isEqual:rgb(0xabc123)] && gear.textSize==16 && NSWidth(bar.frame)==212,@"Dark sidebar");
        NSCAssert([[prefs dictionaryForKey:@"launchAppearance"] isEqual:controller.appearance],@"Launch palette");
        [controller applyAppearance:@{@"dark":@NO,@"mode":@"light",@"accent":@"#234567",@"size":@12}];
        NSCAssert([NSApp.appearance.name isEqual:NSAppearanceNameAqua] &&
            !gear.dark && gear.textSize==12 && NSWidth(bar.frame)==180,@"Light sidebar");
        [controller applyAppearance:@{@"dark":@NO,@"mode":@"system",@"accent":@"#007965",@"size":@14}];
        NSCAssert(NSApp.appearance==nil && NSWidth(bar.frame)==196,@"System theme pinned");
        NSArray *original=bar.sceneOrder;
        NSCAssert(original.count==9 && [original[1] isEqual:@"inspiration"],@"Unexpected default");
        NSArray *reversed=original.reverseObjectEnumerator.allObjects;
        [controller settingsAction:@"order" value:reversed];
        NSCAssert([bar.sceneOrder isEqual:original],@"Ignored when closed");
        controller.settingsOpen=YES;
        [controller settingsAction:@"order" value:@[@"read",@"read"]];
        NSCAssert([bar.sceneOrder isEqual:original],@"Partial order should be ignored");
        [controller settingsAction:@"order" value:reversed];
        NSCAssert([bar.sceneOrder isEqual:reversed] &&
            [[controller.sceneMenu itemAtIndex:1].identifier isEqual:reversed[0]],@"Settings did not reorder shortcuts");
        [controller settingsAction:@"order" value:original];
        [controller settingsAction:@"sidebar" value:@NO];
        NSCAssert([prefs boolForKey:@"hideSidebar"],@"Sidebar preference");
        [controller settingsAction:@"sidebar" value:@YES];
        controller.settingsOpen=NO;
        NSArray *repaired=sceneKeys(@[@"film",@"retired",@"film",@"review"]);
        NSCAssert(repaired.count==9 && [repaired[0] isEqual:@"film"] && [repaired[1] isEqual:@"review"],@"Stale preferences");
        TestPointer *drag=[TestPointer new];
        for(NSNumber *height in @[@622,@920]){
            bar.frame=NSMakeRect(0,0,196,height.doubleValue);
            [bar layoutSubtreeIfNeeded];
            NSCAssert(NSMaxY(bar.rows[@"help"].frame)<NSMinY(bar.line.frame) &&
                      NSMaxY(bar.line.frame)<NSMinY(bar.rows[@"zone"].frame) &&
                      NSMaxY(bar.rows[@"zone"].frame)<NSMinY(bar.rows[@"runtime"].frame) &&
                      NSMaxY(bar.rows[@"runtime"].frame)<NSMinY(gear.frame) &&
                      NSMaxY(gear.frame)<NSHeight(bar.frame),@"Overlapping sidebar controls");
            for(NSUInteger i=0;i<original.count;i++)for(NSUInteger j=0;j<original.count;j++){
                [bar resetSceneOrder:nil];
                [bar layoutSubtreeIfNeeded];
                Row *source=bar.rows[original[i]];
                drag.locationInWindow=center(source);
                [source mouseDown:(id)drag];
                NSPoint target=center(bar.rows[original[j]]);
                drag.locationInWindow=NSMakePoint(target.x+9,target.y);
                [source mouseDragged:(id)drag];
                NSCAssert(bar.preview && bar.insertionLine.hidden==(i==j),@"Incorrect indicator");
                [source mouseUp:(id)drag];
                NSCAssert(!bar.preview && bar.insertionLine.hidden && !controller.clicks,@"Drag activated button");
                [bar layoutSubtreeIfNeeded];
                NSMutableArray *expected=[original mutableCopy];
                [expected removeObjectAtIndex:i];
                [expected insertObject:original[i] atIndex:j];
                NSCAssert([bar.sceneOrder isEqual:expected],@"Order mismatch");
                NSCAssert([sceneKeys([prefs stringArrayForKey:sceneOrderKey]) isEqual:expected],@"Order not saved");
                CGFloat y=NSMaxY(bar.groupA.frame);
                for(NSUInteger k=0;k<expected.count;k++){
                    Row *row=bar.rows[expected[k]];
                    NSMenuItem *item=[controller.sceneMenu itemAtIndex:k+1];
                    NSCAssert(NSMinY(row.frame)>=y && row.tag==k+1,@"Bad row position");
                    NSCAssert([item.identifier isEqual:row.identifier] && [item.title isEqual:row.title]
                        && item.keyEquivalent.integerValue==row.tag,@"Shortcut mismatch");
                    y=NSMaxY(row.frame);
                }
                NSCAssert(y<NSMinY(bar.groupB.frame),@"Overlapping tools");
            }
        }
        Row *row=bar.rows[@"inspiration"];
        drag.locationInWindow=center(row);
        [row mouseDown:(id)drag];
        drag.locationInWindow=center(bar.rows[@"media"]);
        [row mouseDragged:(id)drag];
        [bar cancelPress];
        [row mouseUp:(id)drag];
        NSCAssert(!bar.preview && bar.insertionLine.hidden && [bar.sceneOrder isEqual:original],@"Cancelled drag");
        NSCAssert(![bar.rows[@"home"] isKindOfClass:SceneRow.class] &&
                  ![bar.rows[@"rules"] isKindOfClass:SceneRow.class],@"Fixed buttons");
        [bar pressRow:(SceneRow *)row at:row.frame.origin];
        [bar dragTo:bar.rows[@"rules"].frame.origin];
        [bar releaseAt:bar.rows[@"rules"].frame.origin];
        NSCAssert([bar.sceneOrder isEqual:original] && !controller.clicks,@"Drop outside scenes");
        NSPoint gap=bar.rows[@"invest"].frame.origin;
        [bar pressRow:(SceneRow *)row at:row.frame.origin];
        [bar dragTo:gap];
        [bar releaseAt:gap];
        NSCAssert([bar.sceneOrder[2] isEqual:@"inspiration"],@"Insertion between neighbors");
        Sidebar *reopened=[[Sidebar alloc] initFor:controller preferences:prefs];
        NSCAssert([reopened.sceneOrder isEqual:bar.sceneOrder],@"Reopen lost order");
        [bar resetSceneOrder:nil];
        NSCAssert([bar.sceneOrder isEqual:original] && ![prefs objectForKey:sceneOrderKey],@"Reset failed");
        NSPoint p=center(row);
        drag.locationInWindow=p;
        [row mouseDown:(id)drag];
        drag.locationInWindow=NSMakePoint(p.x,p.y+2);
        [row mouseDragged:(id)drag];
        [row mouseUp:(id)drag];
        NSCAssert(!bar.preview && controller.clicks==1,@"Small movements should click");
        [prefs removePersistentDomainForName:suite];
        puts("OK: settings, appearance, 162 sidebar positions, menu shortcuts, cancellation, click threshold, persistence and reset");
    }
    return 0;
}
