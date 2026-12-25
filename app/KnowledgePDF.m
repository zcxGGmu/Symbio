// A one-shot, stdin-only reader. The app never loads a remote PDF into WebKit.
#import <Cocoa/Cocoa.h>
#import <PDFKit/PDFKit.h>
#import <Vision/Vision.h>

static NSBitmapImageRep *raster(PDFPage *page) {
    NSImage *img=[page thumbnailOfSize:NSMakeSize(2050,2050) forBox:kPDFDisplayBoxCropBox];
    return [NSBitmapImageRep imageRepWithData:img.TIFFRepresentation];
}

static NSString *recognize(PDFPage *page) {
    NSBitmapImageRep *bitmap=raster(page);
    CGImageRef image=bitmap.CGImage;
    if (!image) return @"";
    VNRecognizeTextRequest *request=[[VNRecognizeTextRequest alloc] init];
    request.recognitionLanguages=@[@"en-US",@"zh-Hans"];
    VNImageRequestHandler *handler=[[VNImageRequestHandler alloc] initWithCGImage:image options:@{}];
    if (![handler performRequests:@[request] error:nil]) return @"";
    NSMutableArray *lines=[NSMutableArray array];
    for (VNRecognizedTextObservation *obs in request.results) {
        VNRecognizedText *candidate=[obs topCandidates:1].firstObject;
        if (candidate.string.length) [lines addObject:candidate.string];
    }
    return [lines componentsJoinedByString:@"\n"];
}

// Reconstruct visual rows independently of the PDF content-stream reading order.
static NSArray *positions(PDFPage *page, CGRect box) {
    NSString *text=page.string?:@"";
    if (page.rotation || text.length>35000) return @[];
    NSMutableArray *words=[NSMutableArray array];
    NSRegularExpression *pattern=[NSRegularExpression regularExpressionWithPattern:@"\\S+" options:0 error:nil];
    for (NSTextCheckingResult *item in [pattern matchesInString:text options:0 range:NSMakeRange(0,text.length)]) {
        CGRect r=[[page selectionForRange:item.range] boundsForPage:page];
        CGFloat x=(CGRectGetMinX(r)-CGRectGetMinX(box))/box.size.width;
        CGFloat y=(CGRectGetMaxY(box)-CGRectGetMidY(r))/box.size.height;
        if (x>=0 && x<=1 && y>=0 && y<=1) {
            [words addObject:@[@(x),@(y),[text substringWithRange:item.range]]];
        }
    }
    return words;
}

int main(int argc,char **argv) {
    @autoreleasepool {
        NSData *data=[[NSFileHandle fileHandleWithStandardInput] readDataToEndOfFile];
        if (data.length>52428800) return 1;
        PDFDocument *doc=[[PDFDocument alloc] initWithData:data];
        if (!doc.pageCount || doc.pageCount>240 || doc.isLocked || !doc.allowsCopying) return 2;
        NSFileHandle *out=[NSFileHandle fileHandleWithStandardOutput];
        NSMutableArray *pages=[NSMutableArray array], *links=[NSMutableArray array];
        NSUInteger chars=0;
        NSInteger chosen=argc>1?atoi(argv[1]):0;
        BOOL layout=chosen<0;
        if (layout) chosen=-chosen;
        if (chosen>doc.pageCount) return 3;
        for (NSUInteger i=0;i<doc.pageCount;i++) @autoreleasepool {
            if (chosen && i+1!=chosen) continue;
            PDFPage *page=[doc pageAtIndex:i];
            CGRect box=[page boundsForBox:kPDFDisplayBoxCropBox];
            if (box.size.height<1 || box.size.width<1 || box.size.height>10000 || box.size.width>10000) return 4;
            if (layout) {
                NSData *json=[NSJSONSerialization dataWithJSONObject:positions(page,box) options:0 error:nil];
                if (!json) return 7;
                [out writeData:json];
                return 0;
            }
            if (chosen) {
                NSData *jpg=[raster(page) representationUsingType:NSBitmapImageFileTypeJPEG
                        properties:@{NSImageCompressionFactor:@0.91}];
                if (!jpg.length) return 5;
                [out writeData:jpg];
                return 0;
            }
            NSString *text=page.string?:@"";
            BOOL scanned=NO;
            if (text.length<50) {
                NSString *scan=recognize(page);
                if (scan.length>text.length) { text=scan; scanned=YES; }
            }
            chars+=text.length;
            if (chars>380000) return 6;
            NSMutableArray *lines=[NSMutableArray array];
            [text enumerateSubstringsInRange:NSMakeRange(0,text.length) options:NSStringEnumerationByLines
                usingBlock:^(NSString *line, NSRange range, NSRange full, BOOL *stop) {
                    if (!line.length) return;
                    if (scanned || page.rotation!=0) { [lines addObject:@[line]];return; }
                    CGRect rect=[[page selectionForRange:range] boundsForPage:page];
                    CGFloat y=(CGRectGetMaxY(box)-CGRectGetMaxY(rect))/box.size.height;
                    CGFloat bottom=y+rect.size.height/box.size.height;
                    if (!isfinite(y) || !isfinite(bottom)) { [lines addObject:@[line]];return; }
                    [lines addObject:@[line,@(y),@(bottom)]];
                }];
            for (PDFAnnotation *a in page.annotations) {
                NSString *url=a.URL.absoluteString;
                if (links.count<120 && url.length<1000 && [url hasPrefix:@"https://github.com/"]) [links addObject:url];
            }
            [pages addObject:@{@"lines":lines,@"ocr":@(scanned)}];
        }
        NSDictionary *result=@{@"pages":pages,@"links":links,
            @"title":doc.documentAttributes[PDFDocumentTitleAttribute]?:@"",
            @"author":doc.documentAttributes[PDFDocumentAuthorAttribute]?:@""};
        NSData *json=[NSJSONSerialization dataWithJSONObject:result options:0 error:nil];
        if (!json) return 7;
        [out writeData:json];
    }
    return 0;
}
