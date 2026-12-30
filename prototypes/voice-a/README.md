# 共生中枢 · 方案 A 独立语音原型

此目录是独立的 macOS 工程。它用示例事件验证粒子环汇聚、中文语音插话、多轮追问及自动收环。日程、任务、记忆只在当前页面里演示。不会启动 Symbio 服务、读取工作资料或安装后台程序。体验方法见[操作指南](体验指南.txt)。

## 从干净目录构建

在 Apple 芯片 Mac、macOS 26 或更新系统及对应 Command Line Tools 上执行。需要 Python 3.10+、Node.js 22+。先在系统中备妥简体中文 SpeechTranscriber 资源。模型推理完全在本机进行。

```sh
cd prototypes/voice-a
python3 deps.py --fetch
./build.sh release
open build/release/Symbio-Voice-A.app
```

只有显式执行 `--fetch` 才下载依赖。默认缓存位于 `~/Library/Caches/SymbioVoiceA`，可设置 `SYMBIO_VOICE_CACHE` 指向另一个目录。首次联网约需 1.9 GB。已有缓存可以跳过下载，执行 `python3 deps.py` 离线验证。任何校验失败均停止，先核对来源，勿跳过检查。

| 缓存文件 | 固定来源或用途 |
| --- | --- |
| llama.zip、source.tar.gz | ggml-org/llama.cpp b6500 的 macOS arm64 运行库、Metal 着色器和头文件 |
| model.gguf、Qwen-LICENSE | Qwen/Qwen3-1.7B-GGUF 的 Q8_0 权重和许可证 |

来源 URL 与校验值在 `deps.py` 维护。构建只解出所需文件，把许可和库一并复制入包，以临时签名校验。构建输出在 `build/`。切勿提交缓存、模型或应用包。此独立工程的系统要求不改变 Symbio 的最低系统版本。

## 自动验证

- `python3 bundle.py` 检查 17 条合成语音的编号、格式与长度，验证合并后的脚本语法，输出可离线使用的页面。
- 安装本地开发依赖 Playwright 后，执行 `node tests/ui.cjs`。可给环境变量 `CHROMIUM_PATH` 传入已安装的 Chromium 或 Edge 可执行文件，留空则用 Playwright 自带的浏览器。用过的版本为 1.62.1。测试不访问麦克风或模型。
- `./build.sh qa && python3 tests/native.py` 会临时显示测试窗口。使用系统 Tingting 合成五条固定语句，音频送入 Apple 的本地中文识别器，播放混音静音。检查打断、上下文、模型回答和最终收环。请在图形登录环境中运行并保持窗口可见。输入文件、截图均在临时目录中。普通构建不包含此测试入口。
- 声学回声、真实耳机、现场口音与麦克风权限必须另做真机测试。仅在你点击开启语音体验后申请麦克风。文字模式不申请。

## 文件分工

- `src/` 包含 AppKit 与 WKWebView 宿主、Apple Speech 音频控制和 C++ 本地推理接口。
- `ui/mesh.js` 生成三维点云。`renderer.js`、`particles.js` 负责着色与动画。`conversation.js` 管理轮次与取消。`mount.js`、`views.js`、`workbench.js` 管理示例页和控件。图标授权保留在 `icons.js`。
- `assets/phrases.json` 与 `assets/clips/00.wav` 至 `16.wav` 一一对应。声音为本机 Qwen3-TTS Uncle_Fu 合成的演示对白，自由回答通过系统声音朗读。没有个人录音。
- `bundle.py` 按依赖顺序将 CSS 与脚本嵌入 HTML。修改源文件后重新构建，勿编辑生成的页面。
