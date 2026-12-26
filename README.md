<p align="center">
  <img src="docs/images/symbio-header.svg" width="100%" alt="共生 Symbio · Mac 上的个人 AI 工作台">
</p>

<h3 align="center">共生 · 让每次对话，都有下文。</h3>

<p align="center">
  <a href="#安装与配置"><img src="docs/images/editions.svg" width="405" alt="Apple Silicon · 下载版 4.0.1 · 源码版会话支持 DSH 和 Codex"></a>
</p>
<p align="center">
  <strong><a href="#安装与配置">下载</a></strong> · <a href="#从源码运行">源码</a> · <a href="#第一次使用">上手体验</a> · <a href="USER_GUIDE.md">使用手册</a> · <a href="README.en.md">English</a>
</p>

**Symbio 是 Mac 上的个人 AI 工作台。** 每个场景的对话、任务和记忆都保存在本机。读书时，把判断留在原句旁。写脚本时，只把选好的摘要交给「视频制作」。试读和改稿之后，由你决定哪条经验值得让 AI 下次沿用。

- **[安装版 4.0.1](https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg)**　7 个场景，支持 DSH 账号直连、任务版本、跨场景协作和长期记忆。[安装版手册](https://github.com/zcxGGmu/Symbio/blob/v4.0.1/USER_GUIDE.md)
- **[源码版 main][build]**　[9 个场景][workspaces]，新增阅读工作台、投资终端、[Codex 会话][chat]、AI 每日新闻和本机视频制作工具。

[![《小店日记》阅读地图。左边是章节目录，中间用实线标出原文、虚线标出推测，右边可以核对引文和写摘记。](docs/images/reading.png)](docs/images/reading.png)

<p align="center"><sub>源码版 · 《小店日记》离线练习 · 实线连接原文，虚线标出推测 · 点击截图查看原图</sub></p>

## 第一次使用

### 老客来得更勤，钱箱怎么更空了？

> 老客来得更勤了，钱箱里却比上个月还空。<br>
> 卖出去的米和油，有一半还记在纸上。
>
> ——《小店日记》练习版，第三章

**能断定一半的货款还没收到吗？** “一半”说的是货物，原文没写米和油的单价。切到侧栏的**练习区**，按你使用的版本试一遍。两条路径都无需登录或调用模型。

- **安装版**　在「书籍阅读」按 `⌘N`，点「填入虚构练习」。写下你对这家小店的判断和还想查的证据，点「保存到本机」。
- **源码版**　打开「书籍阅读 → AI 导读 → 用一笔买卖演示」，把回款比例从 60% 拖到 100%。假设卖了 100 元，现在全部收回，你能算出利润吗？点「写下我的判断」，填写「现在的判断」，选好「原文依据」再「保存研读」。下次可从「摘记 → 研读记录」继续修订。

<details>
<summary><strong>查看回款演示与 EPUB、PDF 样书入口</strong></summary>

[![左侧并排显示练习原文，右侧用一笔假设的 100 元交易演示已收 60 元、未收 40 元。](docs/images/reading-lesson.png)](docs/images/reading-lesson.png)

演示金额另行设定。换个例子，卖价同为 100 元，成本分别是 80 元和 110 元，一笔赚 20 元，另一笔亏 10 元。

试用书库目前**仅限合成材料**。从「本地书库」选「试读图文 EPUB」或「试读 PDF」，可以练习续读、标注、定位引文和修订研读报告。PDF 阅读需要 PyMuPDF。[书库功能说明][reader]

</details>

### 把这句话交给视频制作

想把小店的故事拍成视频？打开已保存的**阅读任务卡**。源码版的研读记录与任务卡分别保存，先点「组件画布」新建或打开任务。

- **只交出一句话**　点「发起协作」，选择「视频制作」。摘要可以写“假设今天卖了 100 元，钱箱里为什么只有 60 元？”写明用途和期限，点「发到协作箱」。切到「视频制作」，在「协作箱」点「接收并开始」。完整笔记留在阅读场景。
- **试读后再留下经验**　把开场写进「草稿与成果」，试读并填写核验依据，勾选完成的检查项，保存为「已验收」。点「手动提炼记忆」，写下“讲抽象概念时，先请观众算一笔账”。你在「长期记忆」批准后，下次起草就能选用它。
- **检查 AI 会看到什么**　在新任务点「查原文与指定记忆」，选好条目后点「应用到本轮 → 预览模型输入」，核对引用的原文和版本。

<details>
<summary>如何撤回协作，或者纠正一条记忆？</summary>

| [协作箱 · 核对用途和期限](docs/images/handoff.jpg) | [长期记忆 · 审阅依据和例外](docs/images/memory.jpg) |
| :--- | :--- |
| ![从阅读任务交给视频制作的一条摘要](docs/images/handoff.jpg) | ![待批准的候选和已生效的经验](docs/images/memory.jpg) |

撤回、到期或来源发生实质变化后，依赖授权的任务会冻结，相关记忆停用或待复核。已发送的消息、复制的文字、导出文件和备份仍会保留。涉及授权的材料请用任务起草或经典对话。

两个不同的已验收任务都把同一版记忆评为「有误」时，该版会自动暂停。修订后需要重新批准。[记忆如何选用][memory] · [协作与回执][handoff]

</details>

## 场景与功能

在源码版按 `⌘0` 查看[九个场景](docs/images/workspaces.png)。每个场景有自己的会话、任务和布局。侧栏可以拖动排序，`⌘1` 到 `⌘9` 跟随位置变化。

| [投资体系 · 对照两期财报][research] | [自媒体工作台与视频制作 · 从母稿到成片](docs/creator-studio/README.md) |
| :--- | :--- |
| [![合成财报示例。左侧跟踪经营承诺，右侧对照原定目标和实际结果。](app/investment/comparison-example.png)](app/investment/comparison-example.png) | [![视频剪辑台。逐镜检查画面、口播、字幕与时间轴。](docs/creator-studio/video.png)](docs/creator-studio/video.png) |
| 去年说收入至少增长 20%，今年实际增长 15.41%。点回两份报告的原页，核对口径，再修订判断。 | 把母稿拆成分镜，检查横竖版裁切、口播与字幕。验收后导出发布包，由你上传到平台。 |

**投资研究**　支持 A 股、港股资料、策略回测和模拟账户。在练习区点「浏览模拟终端」可查看合成数据。图中的财报对照需要本机行情库和披露资料。行情覆盖取决于数据源，无券商连接或实盘下单功能。[研究与模拟范围](app/investment/status-2026-12-27.md)

**视频制作**　需要另配本机工具。可用 Qwen3-TTS 配音、ComfyUI 生成画面、WhisperX 对齐字幕。源码和 DMG 都不含图中的示例工程。[一键成片](docs/creator-studio/voice.md) · [本机依赖](docs/creator-studio/film.md)

<details>
<summary><strong>查看全部九个场景、默认快捷键和组件用法</strong></summary>

| 快捷键 | 场景 | 可以从这里开始 |
| :--- | :--- | :--- |
| `⌘1` | 个人复盘 | 在笔记库写周记，收集[研究资料][knowledge]，或从 [AI 每日新闻][news]追到原始报道 |
| `⌘2` | 灵感收集 | 记下便利店门口那一圈伞，留一个能找回它的关键词 |
| `⌘3` | 书籍阅读 | 给一个观点补上反例，看看原来的解释还站不站得住 |
| `⌘4` | 投资体系 | 对照两期财报，核实利润和经营现金流为什么走向不同 |
| `⌘5` | 视频制作 | 回到试听时标记的那一秒，重录一句旁白 |
| `⌘6` | 工作相关 | 核对班次、通勤和证照，留下需要当面问的问题 |
| `⌘7` | 个人爱好 | 区分同名影片、剪辑版本、音轨和字幕 |
| `⌘8` | 副业雷达 | 把询价和实付分开，算清一次交付花了几小时 |
| `⌘9` | 自媒体工作台 | 从选题写到母稿，再按渠道校对标题和正文 |

在组件画布按 `⇧⌘K` 添加组件，按 `⇧⌘L` 排列或锁定布局。可从 11 种组件中选择，宽窄窗口分别保存布局。[组件指南][components] · [外观设置][appearance]

</details>

## AI 会话

源码版在「AI 会话」输入框右下角切换 **DeepSeek Harness（DSH）** 和 **Codex**。两边各自保留历史。切换时未发送的草稿留在原会话，退出前请另存。

[![阅读场景的组件画布。左侧是尚未发送的 Codex 问题和会话切换菜单，右侧是三张阅读任务和一张便笺。](docs/images/ai-chat.png)](docs/images/ai-chat.png)

- **DSH**　另装 [DeepSeek Harness 桌面版](https://www.deepseek.com/download/)，登录并选好默认模型，重开共生。在「DSH 核心」核对服务与模型。两版均支持账号直连和 DSH 已配置的 `llm-pi-ai` 自定义 HTTPS 服务。
- **Codex**　安装并登录本机 Codex CLI 或桌面版。目前支持文字会话，按 `Enter` 核对本轮输入，再点「确认发送」。切换会话后端只影响这块面板，任务起草、AI 研读和日报仍调用 DSH。

> [!NOTE]
> **记录保存在 Mac 上，模型推理会联网。** 提交的消息、相关历史、场景指令和引用材料可能发给所选服务商。练习区同样适用。请先检查敏感内容、服务费用及留存政策。开启[定时日报][news]后，计划任务也会调用远程模型。

## 安装与配置

**[下载 Symbio 4.0.1](https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg)**　·　[SHA-256 校验文件](https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg.sha256)　·　[发行说明](docs/releases/v4.0.1.md)

适用于 **Apple Silicon Mac**，最低系统设为 macOS 13，尚未逐版测试。安装包自带 Python 和 PyYAML。升级前先按 `⇧⌘B` 备份，再按 `⌘Q` 退出旧版。

把 DMG 和校验文件放进「下载」目录，保留原文件名。在终端运行下列命令。

```sh
cd ~/Downloads
shasum -a 256 -c Symbio-4.0.1-macOS-arm64.dmg.sha256
```

确认结果为 `OK` 后打开 DMG，把 **Symbio.app** 拖入「应用程序」，推出磁盘映像。从「应用程序」启动，切到「练习区」体验。手写任务、便笺和备份都不需要 AI 账号。

> [!IMPORTANT]
> 4.0.1 使用临时签名，未经 Apple 公证。若系统无法验证开发者，仅在核对来源、校验值并信任该版本后，按 [Apple 说明](https://support.apple.com/zh-cn/102445) 操作。若提示文件损坏或含恶意软件，请停止安装。

## 从源码运行

在 Apple Silicon Mac 上安装 Xcode 命令行工具。源码版用 `/usr/bin/python3` 运行本机服务。DSH 配置需要 PyYAML，书库 PDF 阅读与恢复需要 PyMuPDF。只体验《小店日记》可以跳过这两项。

```sh
git clone https://github.com/zcxGGmu/Symbio.git
cd Symbio
/bin/zsh app/build-mac.sh
/usr/bin/codesign --verify --deep --strict ./Symbio.app
open ./Symbio.app
```

请把 **Symbio.app** 留在项目根目录。安装版与源码版共用 `127.0.0.1:18761`，一次只开一份。想先试试把读书笔记改成开场白，可以在浏览器打开本地的 `docs/index.html`。[演示说明](docs/site/README.md)

<details>
<summary><strong>检查依赖、运行测试与阅读源码</strong></summary>

在仓库根目录执行。缺少依赖时，请为启动器所用的 Python 安装对应包。布局测试需要 Node.js。

```sh
/usr/bin/python3 -c 'import yaml, pymupdf'
(cd app && python3 -B -m unittest discover)
node app/test_grid.cjs
```

| 模块 | 入口 |
| :--- | :--- |
| Mac 窗口与本机服务 | [AppKit / WebKit](app/Symbio.m) · [Python 服务](app/server.py) · [构建 DMG](app/packaging/README.md) |
| 会话与推理 | [原生会话](app/native_host.py) · [Codex](app/ai_providers/) · [起草引擎](app/engine.py) · [DSH 路由](dsh-core/dsh_route.py) |
| 任务与记忆 | [版本与授权](app/desk.py) · [记忆与反馈](app/learning.py) · [布局](app/boards.py) · [场景定义](app/scenes.py) · [场景技能](workspace/.dsh/skills/) |
| 专用工作台 | [书籍阅读](app/books/) · [投资体系](app/investment/) · [新闻来源](docs/news-sources.md) · [创作工具](docs/creator-studio/README.md) |

[开发约定](AGENTS.md) · [联合试用验收](docs/parallel-development.md) · [4.0 数据流图](docs/images/architecture.svg) · [架构与历次验证](docs/architecture-and-validation.md)

</details>

## 数据与备份

| 版本 | 「本地资料」和「本地备份」所在位置 |
| :--- | :--- |
| 安装版 | 在访达按 `⇧⌘G`，前往 `~/Library/Application Support/Symbio/` |
| 源码版 | 在项目根目录查看。两版资料独立保存，不会自动同步 |

- **分区备份**　先保存编辑，再按 `⇧⌘B` 备份当前资料区。正式库和练习区分别操作。重启后默认回到正式库。
- **妥善保管 ZIP**　备份包未加密。源码版会收录原书、批注、投资原件与模拟账户，个人投资账本保留加密。外部素材、原生工作区的独立文件、`视频工程` 和 `发布包` 目录请另存。
- **恢复到副本**　含书库的备份要使用配套的[恢复工具](app/restore_backup.py)，指定 `--formal`（正式库）或 `--practice`（练习区）。4.0.1 无法读取新版书库，请保留原库。[恢复步骤][restore]

---

[发行记录](https://github.com/zcxGGmu/Symbio/releases) · [反馈问题](https://github.com/zcxGGmu/Symbio/issues) · [系统蓝图](docs/system-blueprint.md) · [项目研究](docs/github-project-comparison.md)

场景与组件的组织方式借鉴了[淋雨家的工作台](https://github.com/mashanglinyu/luanyujia-workbench)。感谢作者公开分享设计过程。

[build]: #从源码运行
[workspaces]: #场景与功能
[chat]: #ai-会话
[reader]: app/books/R20.md#已有能力与实际边界
[memory]: USER_GUIDE.md#资料怎样长期积累
[handoff]: USER_GUIDE.md#场景之间怎样合作
[research]: app/investment/README.md#baseline
[knowledge]: USER_GUIDE.md#知识收集
[news]: USER_GUIDE.md#ai-每日新闻
[components]: USER_GUIDE.md#自由摆放组件和原生会话
[appearance]: USER_GUIDE.md#外观
[restore]: USER_GUIDE.md#本地存储和备份
