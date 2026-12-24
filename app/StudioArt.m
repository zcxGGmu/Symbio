// Local, deterministic illustrator. Only the parent process selects paths.
#import <Cocoa/Cocoa.h>
static NSColor *c(int hex,double a) {
    return [NSColor colorWithSRGBRed:(hex>>16&255)/255. green:(hex>>8&255)/255. blue:(hex&255)/255. alpha:a];
}
static void rect(double x,double y,double w,double h,double r,NSColor *cc){
    [cc setFill];[[NSBezierPath bezierPathWithRoundedRect:NSMakeRect(x,y,w,h) xRadius:r yRadius:r] fill];
}
static void circle(double x,double y,double r,NSColor *cc){
    [cc setFill];[[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(x-r,y-r,r*2,r*2)] fill];
}
static void line(double x,double y,double x2,double y2,double w,NSColor *cc){
    [cc setStroke];NSBezierPath *p=[NSBezierPath new];[p moveToPoint:NSMakePoint(x,y)];
    [p lineToPoint:NSMakePoint(x2,y2)];p.lineWidth=w;p.lineCapStyle=NSLineCapStyleRound;[p stroke];
}
// Draw the title and caption at the delivery resolution, after the shot crop.
static void lettering(NSString *s,NSRect frame,CGFloat sz,NSColor *ink,BOOL title,BOOL center){
    NSMutableParagraphStyle *p=[NSMutableParagraphStyle new];
    p.alignment=center?NSTextAlignmentCenter:NSTextAlignmentLeft;
    NSShadow *shadow=[NSShadow new];
    shadow.shadowColor=c(0x030a10,.8);shadow.shadowBlurRadius=sz*.11;shadow.shadowOffset=NSMakeSize(0,-sz*.045);
    NSDictionary *style;
    do{
        NSFont *f=title?[NSFont fontWithName:@"STSongti-SC-Bold" size:sz]:nil;
        style=@{NSFontAttributeName:f?:[NSFont systemFontOfSize:sz weight:NSFontWeightMedium],
            NSForegroundColorAttributeName:ink,NSParagraphStyleAttributeName:p,
            NSShadowAttributeName:shadow,NSKernAttributeName:@(sz*.045)};
        if([s sizeWithAttributes:style].width<frame.size.width)break;
        sz-=.75;
    }while(sz>=9);
    [s drawInRect:frame withAttributes:style];
}
static void heading(NSString *s,NSString *series,CGFloat w,CGFloat h){
    BOOL tall=h>w;
    CGFloat unit=MIN(w,h)/1080.,x=w*(tall?.085:.074),y=h*(tall?.11:.166),width=w*(tall?.84:.6);
    NSGradient *veil=[[NSGradient alloc] initWithStartingColor:c(0x071517,.79) endingColor:c(0x08141b,0)];
    [veil drawFromPoint:NSMakePoint(0,0) toPoint:NSMakePoint(tall?0:w*.74,tall?h*.59:h*.15)
                options:NSGradientDrawsAfterEndingLocation];
    if(series.length){
        line(x,y+18*unit,x+60*unit,y+18*unit,3*unit,c(0xffc582,1));
        lettering(series,NSMakeRect(x+83*unit,y,width*.78,56*unit),27*unit,c(0xffdfad,1),NO,NO);
    }
    NSRange split=[s rangeOfCharacterFromSet:[NSCharacterSet characterSetWithCharactersInString:@"，：。\n"]];
    NSUInteger n=(split.location!=NSNotFound&&NSMaxRange(split)<s.length)?NSMaxRange(split):s.length;
    if(n==s.length&&n>11)n=[s rangeOfComposedCharacterSequenceAtIndex:n/2].location;
    lettering([s substringToIndex:n],NSMakeRect(x,y+66*unit,width,151*unit),92*unit,c(0xfff8e9,1),YES,NO);
    if(n<s.length)lettering([s substringFromIndex:n],NSMakeRect(x,y+188*unit,width,185*unit),124*unit,c(0xffd699,1),YES,NO);
}
static void subtitle(NSString *s,CGFloat w,CGFloat h){
    BOOL tall=h>w;
    CGFloat unit=MIN(w,h)/1080.,mid=h*(tall?.79:.862);
    NSGradient *veil=[[NSGradient alloc] initWithStartingColor:c(0x04090f,0) endingColor:c(0x050c12,.66)];
    [veil drawFromPoint:NSMakePoint(0,mid-180*unit) toPoint:NSMakePoint(0,mid+100*unit)
                options:NSGradientDrawsAfterEndingLocation];
    lettering(s,NSMakeRect(.065*w,mid-39*unit,w*.87,95*unit),56*unit,c(0xfff9e8,1),NO,YES);
}
static void text(NSString *s,double x,double y,double w,double h,double sz,double weight,NSColor *color){
    NSMutableParagraphStyle *p=[NSMutableParagraphStyle new];p.alignment=NSTextAlignmentCenter;p.lineBreakMode=NSLineBreakByCharWrapping;
    NSDictionary *style;NSSize size;
    do{
        style=@{NSFontAttributeName:[NSFont systemFontOfSize:sz weight:weight],NSForegroundColorAttributeName:color,NSParagraphStyleAttributeName:p};
        size=[s boundingRectWithSize:NSMakeSize(w,10000) options:NSStringDrawingUsesLineFragmentOrigin|NSStringDrawingUsesFontLeading attributes:style].size;
        sz-=2;
    }while(size.height>h-2 && sz>=14);
    [s drawInRect:NSMakeRect(x,y+(h-size.height)/2,w,h+2) withAttributes:style];
}
static void ridge(double W,double H,double y,int n,NSColor *ink){
    NSBezierPath *p=[NSBezierPath new];[p moveToPoint:NSMakePoint(0,H)];
    for(int i=0;i<=256;i++){
        double x=i/256.,z=sin(8*x+n*1.8)*.05+sin(17*x+n)*.023+cos(42*x+n*5)*.011+sin(144*x+n*10)*.003;
        [p lineToPoint:NSMakePoint(x*W,(y+z)*H)];
    }
    [p lineToPoint:NSMakePoint(W,H)];[p closePath];[ink setFill];[p fill];
}
static void art(NSDictionary *s,double W,double H){
    NSString *op=s[@"op"],*theme=s[@"palette"];
    int night=0x103a42,sky=0x519891,light=0xffdea0,accent=0xf99352;
    if([theme isEqual:@"amber"]){night=0x422837;sky=0xd3764d;light=0xffdd93;accent=0xf28c43;}
    if([theme isEqual:@"indigo"]){night=0x101b39;sky=0x48568d;light=0xc2b7dc;accent=0xf99476;}
    if([theme isEqual:@"rose"]){night=0x482640;sky=0xb97083;light=0xffceaf;accent=0xc04962;}
    BOOL tall=W<H;double scale=MIN(W,H)/1080.,X=W*.5,Y=H*(tall?.54:.59);
    NSGradient *g=[[NSGradient alloc] initWithColors:@[c(night,1),c(sky,1),c(light,1),c(accent,1)]];
    [g drawFromPoint:NSMakePoint(0,0) toPoint:NSMakePoint(0,H*.83) options:NSGradientDrawsAfterEndingLocation];
    for(int i=0;i<105;i++)circle(fmod(i*743,W),fmod(i*i*3.17,H*.39),scale*(.6+i%3*.6),c(0xfff8db,.4));
    double x=W*([op isEqual:@"sunset"]?.52:.72),y=H*([op isEqual:@"peaks"]?.46:.485);
    for(int i=5;i>=0;i--)circle(x,y,(110+i*24)*scale,c(0xffefba,i?.062:.96));
    ridge(W,H,.53,1,c(sky,.6));ridge(W,H,.605,2,c(night,.47));ridge(W,H,.68,3,c(night,.72));
    ridge(W,H,.756,4,c(night,1));
    NSAffineTransform *map=[NSAffineTransform transform];[map translateXBy:X yBy:Y];[map scaleBy:scale];
    [NSGraphicsContext saveGraphicsState];[map concat];
    if([op isEqual:@"book"]){
        for(int i=-1;i<=1;i+=2){
            [NSGraphicsContext saveGraphicsState];NSAffineTransform *t=[NSAffineTransform transform];[t scaleXBy:i yBy:1];[t concat];
            for(int j=3;j>=0;j--){
                double d=j*10;
                NSBezierPath *p=[NSBezierPath new];[p moveToPoint:NSMakePoint(0,-64+d)];
                [p curveToPoint:NSMakePoint(250+d,-105+d) controlPoint1:NSMakePoint(60,-126+d) controlPoint2:NSMakePoint(170,-119+d)];
                [p lineToPoint:NSMakePoint(318+d,94+d)];
                [p curveToPoint:NSMakePoint(0,145+d) controlPoint1:NSMakePoint(194,76+d) controlPoint2:NSMakePoint(84,86+d)];
                [p closePath];[c(j==3?night:j==2?0xc58048:j?0xf3c682:i==1?0xffe9b4:0xfff4d1,1) setFill];[p fill];
            }
            for(int j=0;j<6;j++){
                NSBezierPath *p=[NSBezierPath new];[p moveToPoint:NSMakePoint(37,-45+j*25)];
                [p curveToPoint:NSMakePoint(219+j*7,-76+j*25) controlPoint1:NSMakePoint(100,-75+j*25) controlPoint2:NSMakePoint(140,-86+j*25)];
                p.lineWidth=j==2?9:4;[c(j==2?accent:night,.47) setStroke];[p stroke];
            }
            [NSGraphicsContext restoreGraphicsState];
        }
        line(5,-52,5,166,15,c(accent,1));
    }else if([op isEqual:@"note"]){
        rect(-261,-134,548,306,18,c(night,.46));rect(-275,-150,550,308,16,c(0xfff2cf,1));
        rect(-82,-170,164,46,3,c(accent,.74));
        for(int i=0;i<3;i++){
            double y0=i*71-65;
            circle(-191,y0,15,c(i==2?accent:night,.77));
            line(-141,y0,i==1?124:191,y0,9,c(night,.36));
        }
    }else if([op isEqual:@"orbit"]){
        for(int i=0;i<4;i++){
            double r=65+50*i;[c(0xffefcc,.75) setStroke];
            NSBezierPath *p=[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(-r,-r,2*r,2*r)];p.lineWidth=3;[p stroke];
            circle(r*cos(i*2),r*sin(i*2),13+3*i,c(0xffefcc,1));
        }
        circle(0,0,35,c(accent,1));
    }else if([op isEqual:@"steps"]){
        for(int j=0;j<5;j++){
            rect(-300+120*j,104-63*j,120,310,4,c(night,.9));
            line(-300+120*j,104-63*j,-181+120*j,104-63*j,8,c(light,1));
        }
    }else{
        for(int i=0;i<5;i++){
            double a=-235+i*65,b=-92-sin(i*1.9)*54;
            line(a-23,b-10,a,b+3,5,c(night,.84));line(a,b+3,a+22,b-12,5,c(night,.84));
        }
    }
    [NSGraphicsContext restoreGraphicsState];
    NSString *count=s[@"count"];
    text(count,0,H*.077,W,62*scale,29*scale,.45,c(0xfff1cf,.95));
    line(X-38*scale,H*.16,X+38*scale,H*.16,4*scale,c(0xffe9ad,.8));
    text(s[@"title"],W*.09,H*.173,W*.82,H*.185,(tall?88:86)*scale,.52,c(0xfff9e9,1));
}
int main(int argc,char **argv){
 @autoreleasepool {
    if(argc!=2)return 1;
    NSDictionary *s=[NSJSONSerialization JSONObjectWithData:[[NSFileHandle fileHandleWithStandardInput] readDataToEndOfFile] options:0 error:nil];
    int w=[s[@"width"] intValue],h=[s[@"height"] intValue];
    if(w<=0||h<=0||w>4096||h>4096)return 2;
    NSBitmapImageRep *rep=[[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:w pixelsHigh:h bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
    NSGraphicsContext *ctx=[NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
    CGContextTranslateCTM(ctx.CGContext,0,h);CGContextScaleCTM(ctx.CGContext,1,-1);
    NSGraphicsContext.currentContext=[NSGraphicsContext graphicsContextWithCGContext:ctx.CGContext flipped:YES];
    CGContextClearRect(ctx.CGContext,CGRectMake(0,0,w,h));
    if(s[@"headline"])heading(s[@"headline"],s[@"series"]?:@"",w,h);
    else if(s[@"caption"]&&[s[@"cinema"] boolValue])subtitle(s[@"caption"],w,h);
    else if(s[@"caption"]){
        double scale=MIN(w,h)/1080.;
        double middle=h*(w>h?.866:.79);
        rect(w*.063,middle-72*scale,w*.874,144*scale,19*scale,c(0x081a21,.65));
        text(s[@"caption"],w*.083,middle-65*scale,w*.834,130*scale,(w>h?52:49)*scale,.29,c(0xfff9e9,1));
    }else art(s,w,h);
    NSGraphicsContext.currentContext=nil;
    NSData *png=[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
    return png.length && [png writeToFile:[NSString stringWithUTF8String:argv[1]] atomically:YES]?0:3;
 }
}
