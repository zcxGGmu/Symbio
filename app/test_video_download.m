// Compile like test_sidebar.m. Run via test_video_download.py on macOS.
#define main symbioMain
#import "Symbio.m"
#undef main

static void checkPaths(void) {
    NSString *token=[@"a" stringByPaddingToLength:48 withString:@"a" startingAtIndex:0];
    NSString *dir=[NSString stringWithFormat:@"/production/%@/",token];
    for(NSString *name in @[@"film.mp4",@"captions.srt",@"delivery.zip",@"1standard.jpg",@"2wide.jpg",@"3standard.jpg"]){
        NSString *path=[dir stringByAppendingString:name];
        NSCAssert([videoDownloadURL(path).absoluteString isEqual:[rootURL stringByAppendingString:path]],@"wrong video URI");
    }
    for(NSString *name in @[@"film.mp4\n",@"film.mp4?x",@"film.mp4#x",@"3wide.png",@"4wide.jpg",@"previous.mp4",
                           @"0standard.jpg",@"%66ilm.mp4",@"../film.mp4",@"/film.mp4",@"report.json",@"voice.wav"])
        NSCAssert(!videoDownloadURL([dir stringByAppendingString:name]),@"bad video URI");
    NSString *good=[dir stringByAppendingString:@"film.mp4"];
    for(NSString *prefix in @[@"http://127.0.0.1:18761",@"//127.0.0.1",@"https://example.invalid",@" ",@"/"])
        NSCAssert(!videoDownloadURL([prefix stringByAppendingString:good]),@"bad absolute URI");
    for(NSString *key in @[[token substringFromIndex:1],token.uppercaseString,[token stringByAppendingString:@"a"]])
        NSCAssert(!videoDownloadURL([NSString stringWithFormat:@"/production/%@/film.mp4",key]),@"bad token");
}

int main(int argc,const char *argv[]) {
    @autoreleasepool {
        checkPaths();
        NSCAssert(argc==3,@"Expected local server port and temporary directory");
        NSURL *base=[NSURL URLWithString:[NSString stringWithFormat:@"http://127.0.0.1:%d/",atoi(argv[1])]];
        NSURL *root=[NSURL fileURLWithPath:@(argv[2]) isDirectory:YES];
        for(NSString *file in @[@"film.mp4",@"captions.srt",@"delivery.zip",@"1standard.jpg",
                                @"expired.zip",@"redirect.zip",@"truncated.zip",@"mismatch.zip",@"cancel.zip"]){
            @autoreleasepool {
                NSURL *dest=[root URLByAppendingPathComponent:file];
                NSData *existing=[@"previous export" dataUsingEncoding:NSUTF8StringEncoding];
                NSCAssert([existing writeToURL:dest atomically:YES],@"write test fixture");
                VideoTransfer *transfer=[VideoTransfer new];
                __block BOOL complete=NO,success=NO;
                NSURL *url=[base URLByAppendingPathComponent:file];
                [transfer start:url destination:dest finished:^(BOOL ok){complete=YES;success=ok;}];
                BOOL cancel=[file isEqual:@"cancel.zip"];
                if(cancel)dispatch_after(dispatch_time(DISPATCH_TIME_NOW,80*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
                    transfer.cancelled=YES;[transfer.task cancel];
                });
                NSDate *limit=[NSDate dateWithTimeIntervalSinceNow:6];
                while(!complete&&limit.timeIntervalSinceNow>0)
                    [NSRunLoop.currentRunLoop runMode:NSDefaultRunLoopMode beforeDate:[NSDate dateWithTimeIntervalSinceNow:0.05]];
                BOOL valid=[@[@"film.mp4",@"captions.srt",@"delivery.zip",@"1standard.jpg"] containsObject:file];
                NSCAssert(complete&&success==valid,@"unexpected result for %@",file);
                NSData *body=[NSData dataWithContentsOfURL:dest];
                if(valid) {
                    NSCAssert(body.length==1048576,@"invalid length");
                    const uint8_t *bytes=body.bytes;
                    for(NSUInteger i=0;i<body.length;i++)NSCAssert(bytes[i]==(i%256),@"invalid content");
                }else NSCAssert([body isEqual:existing],@"overwrote previously saved file");
                NSCAssert(![NSFileManager.defaultManager fileExistsAtPath:transfer.staged.path],@"partial file left");
                puts(file.UTF8String);
            }
        }
    }
    return 0;
}
