#!/bin/zsh
set -eu
cd "${0:A:h}/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
name='Symbio.app'
output="${1:-$name}"
dest="$tmp/$name/Contents"
mkdir -p "$dest/MacOS" "$dest/Resources"
cat >"$dest/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>共生 · Symbio</string>
<key>CFBundleExecutable</key><string>Symbio</string>
<key>CFBundleIdentifier</key><string>local.symbio.workbench</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>4.0</string>
<key>CFBundleVersion</key><string>40</string>
<key>CFBundleIconFile</key><string>Symbio.icns</string>
<key>NSRemovableVolumesUsageDescription</key><string>共生需要在本机磁盘读取工作区和保存你的会话、任务与布局。</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
/usr/bin/clang -fobjc-arc -framework Cocoa -framework WebKit -fmodules-cache-path="$tmp/cache" app/Symbio.m -o "$dest/MacOS/Symbio"
mkdir -p "$dest/Helpers"
/usr/bin/clang -O2 -fobjc-arc -framework Cocoa -fmodules-cache-path="$tmp/cache" app/StudioArt.m -o "$dest/Helpers/StudioArt"
/usr/bin/codesign --force -s - "$dest/Helpers/StudioArt"
/usr/bin/clang -O2 -fobjc-arc -framework Cocoa -framework PDFKit -framework Vision -fmodules-cache-path="$tmp/cache" app/KnowledgePDF.m -o "$dest/Helpers/KnowledgePDF"
/usr/bin/codesign --force -s - "$dest/Helpers/KnowledgePDF"
/usr/bin/clang -Os -fobjc-arc -framework Foundation -framework NaturalLanguage -fmodules-cache-path="$tmp/cache" app/KnowledgeSimilarity.m -o "$dest/Helpers/KnowledgeSimilarity"
/usr/bin/codesign --force -s - "$dest/Helpers/KnowledgeSimilarity"
# Package the same vector mark used in the workbench as a native app icon.
cat >"$tmp/icon.m" <<'ICON'
#import <Cocoa/Cocoa.h>
int main(int argc,char **argv){
 @autoreleasepool {
  NSImage *img=[[NSImage alloc] initWithContentsOfFile:[NSString stringWithUTF8String:argv[2]]];
  if(!img)return 1;
  NSMutableData *icons=[NSMutableData dataWithBytes:"icns0000" length:8];
  const char *kinds[]={"icp4","ic11","icp5","ic12","ic07","ic13","ic08","ic14","ic09","ic10"};
  int i=0;
  for(int n=16;n<=512;n*=2)for(int scale=1;scale<=2;scale++){
   if(n==64)continue;
   int d=n*scale;
   NSBitmapImageRep *out=[[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:d pixelsHigh:d bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
   NSGraphicsContext.currentContext=[NSGraphicsContext graphicsContextWithBitmapImageRep:out];
   [img drawInRect:NSMakeRect(0,0,d,d)];
   NSGraphicsContext.currentContext=nil;
   NSData *png=[out representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
   if(png.length<100)return 2;
   [icons appendBytes:kinds[i++] length:4];
   uint32_t size=CFSwapInt32HostToBig((uint32_t)png.length+8);
   [icons appendBytes:&size length:4];[icons appendData:png];
  }
  uint32_t total=CFSwapInt32HostToBig((uint32_t)icons.length);
  [icons replaceBytesInRange:NSMakeRange(4,4) withBytes:&total];
  if(![icons writeToFile:[NSString stringWithUTF8String:argv[1]] atomically:YES])return 3;
 }
 return 0;
}
ICON
/usr/bin/clang -fobjc-arc -framework Cocoa "$tmp/icon.m" -o "$tmp/icon"
"$tmp/icon" "$dest/Resources/Symbio.icns" "app/symbio.svg"
/usr/bin/codesign --force -s - "$tmp/$name"
/usr/bin/ditto --norsrc --noextattr "$tmp/$name" "$output"
/usr/bin/codesign --verify --strict "$output"
