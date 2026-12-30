# 构建和验证 macOS 安装包

安装客户端请直接看[用户安装指南](../../README.md)。以下步骤用于在 Apple Silicon Mac 上制作独立的 DMG。需具备 Xcode 命令行工具、macOS 26 或更高版本、Python 3.10+、Node.js 22+、pip 和联网下载构建依赖的条件。建议在内置 APFS 磁盘上的干净项目副本中构建。

## 从仓库根目录构建

```sh
work="$(mktemp -d)"
python3 -m venv "$work/venv"
"$work/venv/bin/python" -m pip install -r app/packaging/requirements.txt
python3 prototypes/voice-a/deps.py --fetch
PATH="$work/venv/bin:$PATH" "$work/venv/bin/python" -B app/packaging/build.py "$work/out" "$work/cache"
echo "$work/out"
```

脚本拒绝覆盖同名构建结果。输出为 `Symbio-5.0.0-macOS-arm64.dmg` 与同名的 `.sha256` 校验文件。仅发布到 GitHub Releases。请勿把安装镜像、缓存、身份凭据或本地资料提交到主分支。

- `voice/build.sh installed` 在临时目录编译 AppKit、WebKit、Swift 语音桥和本机推理组件。随包附带 Qwen3-1.7B Q8_0、llama.cpp 和对应许可。语音依赖由 `prototypes/voice-a/deps.py` 校验 SHA-256，默认缓存在 `~/Library/Caches/SymbioVoiceA`。构建时复查包中模型。请勿在 Git 中提交权重。
- 安装版在 18761 端口启动一次正式服务，首页默认使用本机 Qwen3。九个场景、主动语音和已有调度共用安装版资料。独立语音源码构建使用 18764 和单独资料目录。
- `build.py` 按清单复制运行文件、九个场景、离线文档与 DSH 模板。它核对固定版本的 python-build-standalone、PyYAML 源包和 Pillow 13.0.0 的 Apple Silicon wheel的 SHA-256，只解出指定文件。许可证和下载来源在应用的 `Contents/Resources/licenses`。
- 应用只使用包内解释器，隔离用户 Python 路径，关闭字节码写入。安装版通过 `~/Library/Application Support/Symbio/` 持久化。DSH 另行安装，凭据仍由 DSH 管理。
- 构建时逐个签署 Pillow 动态库、原生模块、解释器和应用，运行离线测试，生成带「应用程序」快捷方式的只读压缩 HFS+ 映像。压缩前，脚本会清理制盘工具在 HFS+ 目录记录中附加的默认图标位置，避免挂载时多出 `com.apple.FinderInfo` 导致严格验签失败。只处理本次生成的临时镜像，遇到无法识别的目录结构会停止。当前仅使用临时签名，无法证明开发者身份，不提供 Apple 公证。不同构建时间或工具链会产生不同的文件校验值。

## 核验最终镜像

在同一终端中，从仓库根目录执行。验证时只读挂载，在临时目录模拟复制安装，不覆盖「应用程序」中的已有客户端。

```sh
(
  set -eu
  image="Symbio-5.0.0-macOS-arm64.dmg"
  (cd "$work/out" && shasum -a 256 -c "$image.sha256")
  hdiutil verify "$work/out/$image"
  mkdir "$work/mounted"
  hdiutil attach -readonly -nobrowse -mountpoint "$work/mounted" "$work/out/$image"
  trap 'hdiutil detach "$work/mounted"' EXIT
  test "$(readlink "$work/mounted/Applications")" = /Applications
  /usr/bin/python3 -B app/packaging/smoke.py "$work/mounted/Symbio.app"
)
```

`smoke.py` 检查签名、复制安装、空白用户、九个场景、跨场景计划的 11 个步骤、隔离练习资料、模拟模型配置、练习任务写入、备份、恢复、重启读取和静态资源。还会在两区检查投资研究入口、视频访谈、脚本确认、选段与重启，验证中文绘制、PNG、JPEG 和恢复副本。该测试不发送模型请求。发布前还需启动独立客户端检查窗口和快捷键，并按实际文件更新版本说明、下载链接和校验值。

源码构建同时打包签名后的 StudioArt。书库 PDF 阅读与恢复需使用另配 PyMuPDF 的源码版。内容视频沿用系统中文字体，使用随包 Pillow。独立练习宿主和外部会话用的日程脚本留在源码中。FFmpeg、ffprobe、本地模型及其推理环境与本机示例媒体不随安装包分发。请在目标机器的「视频制作 → 工具调用」确认工具路径。
