#!/bin/bash
# The installed flavor is staged for packaging, never copied to /Applications.
set -euo pipefail
cd "$(dirname "$0")/../.."
mode="${1:-release}"
case "$mode" in
  release|qa) ;;
  installed) [[ $# == 2 && "$2" == /* && ! -e "$2" ]] || exit 2 ;;
  *) echo 'usage: bash app/voice/build.sh [release|qa|installed ABSOLUTE_DEST]' >&2;exit 2;;
esac
p="$PWD/prototypes/voice-a"
out="$p/build/workbench-$mode"
mkdir -p "$out"
stage=$(mktemp -d "$out/stage.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
app="$stage/Symbio-Voice-Desk.app"
base="$app/Contents"
res="$base/Resources"
zsh app/build-mac.sh "$app"
python3 -B "$p/deps.py" --unpack "$stage"
python3 -B app/voice/pack.py "$base" "$mode"
node --check "$res/payload/app/voice/workbench.js"
/usr/bin/python3 -IB - "$res/payload/app" <<'PY'
from pathlib import Path
import sys
app = Path(sys.argv[1])
sys.path.insert(0, str(app))
import engine, yaml
assert Path(yaml.__file__).parent == app/'yaml'
assert engine.dsh_route.read_config(app.parent/'dsh-core/remote.yml')
PY
mkdir -p "$base/Frameworks"
cp "$stage/lib"/libggml*.dylib "$stage/lib"/libllama.dylib "$base/Frameworks/"
cp "$stage/lib"/ggml*metal* "$stage/lib"/ggml-common.h "$res/"
cp "$stage/Qwen-LICENSE" "$res/Qwen3-License.txt"
cp "$stage/lib"/LICENSE "$res/llama-license.txt"
cp -cL "$stage/model.gguf" "$res/model.gguf" || cp -L "$stage/model.gguf" "$res/model.gguf"
for lib in "$base"/Frameworks/*.dylib;do codesign --force -s - "$lib" 2>/dev/null;done
clang++ -mmacosx-version-min=26.0 -O2 -std=c++17 -I"$stage/include" -c "$p/src/brain.cpp" -o "$stage/brain.o"
swiftflags=()
cflags=()
if [[ "$mode" == installed ]]; then cflags=(-DSYMBIO_INSTALLED); fi
if [[ "$mode" == qa ]]; then swiftflags=(-D QA app/voice/QA.swift);cflags=(-DVOICE_QA);fi
swiftc -swift-version 5 -target arm64-apple-macos26.0 -parse-as-library -module-name Voice -whole-module-optimization \
  -import-objc-header "$p/src/brain.h" "$p/src/Controller.swift" "$p/src/Hear.swift" app/voice/FireflySystem.swift app/voice/Bridge.swift app/voice/Narrator.swift \
  ${swiftflags[@]+"${swiftflags[@]}"} -emit-objc-header-path "$stage/Voice-Swift.h" -c -o "$stage/voice.o"
clang -mmacosx-version-min=26.0 -fobjc-arc -DSYMBIO_VOICE ${cflags[@]+"${cflags[@]}"} -I"$stage" -I"$p/src" \
  -fmodules-cache-path="$stage/cache" -c app/Symbio.m -o "$stage/main.o"
swiftc -target arm64-apple-macos26.0 "$stage/main.o" "$stage/voice.o" "$stage/brain.o" -L"$stage/lib" -lllama -lc++ \
  -framework Cocoa -framework WebKit -framework EventKit -Xlinker -rpath -Xlinker @executable_path/../Frameworks -o "$base/MacOS/Symbio"
if [[ "$mode" == installed ]]; then
  # build.py adds the runtime and signs the finished bundle.
  mv "$app" "$2"
  exit 0
fi
codesign --force -s - "$app"
codesign --verify --deep --strict "$app"
dest="$out/Symbio-Voice-Desk.app"
if [[ -e "$dest" ]];then mv "$dest" "$stage/previous.app";fi
mv "$app" "$dest"
echo "Built $dest"
