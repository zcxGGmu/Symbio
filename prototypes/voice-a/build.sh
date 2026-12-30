#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mode="${1:-release}"
case "$mode" in release|qa) ;; *) echo "usage: ./build.sh [release|qa]" >&2; exit 2 ;; esac
mkdir -p build
stage=$(mktemp -d "$PWD/build/stage.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
python3 deps.py --unpack "$stage"
python3 bundle.py

app="$stage/Symbio-Voice-A.app"
mkdir -p "$app/Contents/"{MacOS,Frameworks,Resources/UI,Resources/clips} "$stage/logo.iconset"
base="$app/Contents"
resources="$base/Resources"
(
 for i in 16 32 128 256 512;do
   sips -z "$i" "$i" assets/logo.png --out "$stage/logo.iconset/icon_${i}x${i}.png" >/dev/null
   sips -z "$((i*2))" "$((i*2))" assets/logo.png --out "$stage/logo.iconset/icon_${i}x${i}@2x.png" >/dev/null
 done
 iconutil -c icns "$stage/logo.iconset" --output "$resources/AppIcon.icns"
)
cp "$stage/lib"/libggml*.dylib "$stage/lib"/libllama.dylib "$base/Frameworks/"
cp "$stage/lib"/ggml*metal* "$stage/lib"/ggml-common.h "$resources/"
cp assets/clips/*.wav "$resources/clips"
cp "$stage/Qwen-LICENSE" "$resources/Qwen3-License.txt"
cp "$stage/lib"/LICENSE "$resources/llama-license.txt"
cp -cL "$stage/model.gguf" "$resources/model.gguf" || cp -L "$stage/model.gguf" "$resources/model.gguf"
cp build/ui/index.html "$resources/UI/"
cat > "$base/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>共生语音体验</string>
<key>CFBundleDisplayName</key><string>共生语音体验 A</string>
<key>CFBundleExecutable</key><string>SymbioVoice</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundleIdentifier</key><string>local.symbiolab.voicea.$mode</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSMinimumSystemVersion</key><string>26.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSMicrophoneUsageDescription</key><string>共生只在你开启语音会话后使用麦克风，用于本机中文转写、追问和语音打断。结束或离开窗口即关闭，不保存录音。</string>
<key>NSSpeechRecognitionUsageDescription</key><string>将你说的普通话在本机转成文字，用来回答和打断。</string>
<key>NSHumanReadableCopyright</key><string>方案 A · 独立语音原型。示例数据。Qwen3-1.7B · llama.cpp · Apple Speech</string>
</dict></plist>
EOF
for dylib in "$base"/Frameworks/*.dylib;do codesign --force --sign - "$dylib" 2>/dev/null;done
clang++ -mmacosx-version-min=26.0 -O2 -std=c++17 -I"$stage/include" -c src/brain.cpp -o "$stage/brain.o"
flags=()
if [ "$mode" = "qa" ];then flags=(-D QA tests/QA.swift);fi
swiftc -swift-version 5 -target arm64-apple-macos26.0 -import-objc-header src/brain.h src/*.swift "$stage/brain.o" -L"$stage/lib" -lllama -lc++ -Xlinker -rpath -Xlinker @executable_path/../Frameworks -o "$base/MacOS/SymbioVoice" ${flags[@]+"${flags[@]}"}
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"


mkdir -p "build/$mode"
dest="build/$mode/Symbio-Voice-A.app"
if [[ -e "$dest" ]]; then mv "$dest" "$stage/previous.app"; fi
mv "$app" "$dest"
printf 'Built %s/%s\n' "$PWD" "$dest"
