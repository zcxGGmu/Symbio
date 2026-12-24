<p align="center">
  <img src="app/symbio.svg" width="72" height="72" alt="共生的双叶标志">
</p>
<h1 align="center">共生 · Symbio</h1>
<p align="center"><strong>把一次对话变成能继续做的任务，把做过的事变成下次能用的经验。</strong></p>
<p align="center">macOS 个人工作台　·　八个独立场景　·　DeepSeek Harness 原生会话　·　本机存储</p>
<p align="center">
  <strong><a href="https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg">下载 macOS 安装包 · v4.0.1</a></strong>　·　Apple Silicon　·　12.7 MB<br>
  <a href="https://github.com/zcxGGmu/Symbio/releases/tag/v4.0.1">版本说明</a>　·　
  <a href="https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg.sha256">SHA-256 校验文件</a>
</p>
<p align="center">
  <a href="#场景与功能">场景与功能</a>　/　
  <a href="#安装与配置">安装与配置</a>　/　
  <a href="#第一次使用">第一次使用</a>　/　
  <a href="#系统架构">系统架构</a>　/　
  <a href="USER_GUIDE.md">完整指南</a>
</p>

[![共生工作台总览，七个场景并列，下方显示任务进度、待审记忆和协作提醒](docs/images/overview.jpg)](docs/images/overview.jpg)

共生把 DeepSeek Harness（DSH）嵌入 Mac 客户端。你可以在「书籍阅读」里核对一个观点，只把允许使用的摘要交给「视频制作」，再把样片试听时发现的问题留给下一次创作。切回阅读时，原来的会话、笔记和布局还在。

> **关于截图**　本文的五张截图均来自运行中的 Symbio 4.0 客户端。任务、便笺和记忆来自独立副本中的虚构示例，图中的提问尚未发送。新安装的资料库是空的。点击图片可查看原图。

## 场景与功能

按 `⌘0` 回到总览，按 `⌘1` 到 `⌘8` 切换场景。每个场景都有自己的会话、布局和记忆。你可以在这里整理资料、起草内容、跟踪进度。交易、投递简历、联系客户等外部操作需由你自己完成。

| 快捷键 | 场景 | 可以从这件事开始 | 下次接着用 |
| --- | --- | --- | --- |
| `⌘1` | 个人复盘 | 把本周计划落空的事实和推测分开 | 一个可验证的改变、复查日和实际结果 |
| `⌘2` | 书籍阅读 | 合上书复述一个观点，再对照原文 | 章节出处、适用条件和反例 |
| `⌘3` | 投资体系 | 对照同一期间的利润与现金流 | 数据口径、原始假设和失效条件 |
| `⌘4` | 视频制作 | 从开场问题写到两分钟样片 | 分镜、试听时间码和各平台发布清单 |
| `⌘5` | 传统岗位转行 | 比较设备维护和质检岗位的硬条件 | 证照要求、班次、可验证的经历和回访 |
| `⌘6` | 影视收藏 | 核对同名作品的年份和剪辑版 | 版本、缺集、音轨、字幕和观后笔记 |
| `⌘7` | 副业雷达 | 把围观、询价和实际付费分开统计 | 试做成本、交付工时和停止条件 |
| `⌘8` | 自媒体工作台 | 记选题、写母稿，交接视频制作 | 关联成片、校对平台稿、按期复盘 |

### 本地源码版的创作工作台

按 ⌘4 或 ⌘8 点「一键成片」，预览并确认选题后，DSH 一次生成口播母稿与分镜。Symbio 在本机调用 Qwen3-TTS 配音、ComfyUI 制作画面、WhisperX 对齐中文字幕，再精渲横竖两版视频。也可以分步制作，先看样片再精渲。参见[本机配音与一键成片](docs/creator-studio/voice.md)。审片回传后，可导出小红书图文、抖音竖版和 B 站横版发布包。详见[创作工作台指南](docs/creator-studio/README.md)与[光影示例和本机工具](docs/creator-studio/film.md)。本次更新适用于本目录的 Symbio.app，已发布的 DMG 保持原版本。

「内容类视频制作」仍在规划中。新会话请从[开发手册与交接说明](docs/content-video-studio/README.md)开始，本地可打开[开发看板](docs/content-video-studio/index.html)查看任务、设计和验收进度。

### AI 每日新闻（项目版）

从「个人复盘 → 笔记库 → AI 每日新闻」打开阅读页。先读核心观点，按主题查看事实、解读和后续观察。每条新闻都有原文链接。支持深色阅读、调整字号、按年月检索、存为笔记和选段询问 DSH。

点「新闻源」管理 46 个内置入口（默认启用 34 个），也可检测和添加公开 HTTPS RSS / Atom、停用或删除来源。查看[新闻源清单与实测说明](docs/news-sources.md)。

点「关键词」选择关注领域或输入自定义词。支持中英文预设、任意命中、同时命中及排除词，可先预览候选再保存。原始动态与定时日报共用筛选条件，保存新词不会覆盖原有日报。

点右上角时钟启用 macOS 每日计划，默认北京时间 08:00。共生从中外公开订阅中取材，DSH 的远程模型负责筛选、合并和撰写，可能产生费用。每期以 Markdown 和 JSON 归档到本机。详见[使用及定时设置](USER_GUIDE.md)。当前已发布的 4.0.1 安装包不含此功能。

### 把会话放在工作旁边

[![视频制作场景。左侧是 DSH 原生会话与未发送的开场提问，右侧是三项任务与试听便笺](docs/images/studio.jpg)](docs/images/studio.jpg)

- **引用与摘取**　点「引用」预览本场景任务或有效记忆，再点「填入 DSH」。你可以改写后发送。选中答复里的段落，点「摘取」可转为任务草稿、便笺或记忆候选。
- **自由布局**　按 `⇧⌘K` 添加组件，拖标题栏移动，拖右下角缩放。按 `⇧⌘L` 可撤销上次调整、紧凑排列或锁定布局。宽窗口使用 12 列网格，窄窗口单独记住排列顺序。
- **版本与验收**　任务可以保留材料、草稿、核验依据和下一步。恢复历史版本会新增一版。视频场景提供哔哩哔哩、YouTube、抖音等 10 个平台的准备清单，剪辑与发布由你完成。

<details>
<summary>查看组件选择器 · 11 种组件，每个场景最多 4 张便笺</summary>

[![添加组件窗口，可选原生会话、工作区、便笺、场景清单、长期记忆、目标、协作箱、复查、概览、成长记录和经典对话](docs/images/components.jpg)](docs/images/components.jpg)

移除组件会保留记录。再次添加即可找回。例如，阅读时可以把原生会话和长期记忆并排，做视频时可以用两张便笺分别收集口播修改点和封面标题。

</details>

## 安装与配置

### 1. 下载安装包

[**下载 Symbio 4.0.1 · macOS DMG**](https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg)　｜　[所有版本](https://github.com/zcxGGmu/Symbio/releases)

适用于 **Apple Silicon（M 系列）**。请在苹果菜单的「关于本机」中查看芯片。这一版的最低系统设置为 macOS 13，尚未逐版验证，不支持 Intel Mac。约 12.7 MB，已包含 Python 和 PyYAML。无需克隆仓库、安装开发工具或部署本地模型。

### 2. 拖入「应用程序」

1. 在访达中双击 `Symbio-4.0.1-macOS-arm64.dmg`。从 Releases 页面下载时，选择 **Assets** 下的 `.dmg` 文件，跳过 `Source code`。
2. 把 **Symbio.app** 拖到同一窗口中的 **Applications（应用程序）**。复制完成后推出「Symbio」磁盘映像。
3. 从「应用程序」打开 **Symbio**。可以直接创建本地任务、记录便笺和备份。想先体验工作流，可在侧栏切换到练习区。

> **首次打开**　此版本使用临时签名（ad hoc），没有 Developer ID 签名，未经 Apple 公证。若 macOS 提示无法验证开发者，先核对下载来源和校验值。只有在信任该版本时，才按 [Apple 的说明](https://support.apple.com/zh-cn/102445) 在「系统设置 → 隐私与安全性」中为该应用选择「仍要打开」。若提示文件损坏或含恶意软件，请停止安装。

<details>
<summary>可选 · 核对下载的 SHA-256</summary>

将 [校验文件](https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg.sha256) 和 DMG 放在「下载」目录，保留原文件名，在终端运行以下命令。结果应显示 `OK`。

```sh
cd ~/Downloads
shasum -a 256 -c Symbio-4.0.1-macOS-arm64.dmg.sha256
```

</details>

**升级安装版**　先备份，按 `⌘Q` 退出共生，再用新应用替换旧应用。安装版的资料独立保存在 Mac 用户目录中。**从源码版迁移**请先阅读下方的<a href="#数据与备份">数据与备份</a>，避免把新建的空白资料库误认为旧数据丢失。

### 3. 按需接入 DSH 远程模型

AI 会话、起草和复盘推理需要另装 DeepSeek Harness（DSH）。安装包不含 DSH、模型、账号或密钥。

1. 从 [DeepSeek 官方下载页](https://www.deepseek.com/download/) 选择 **DeepSeek Harness 桌面端** 的 macOS 版，安装到 `/Applications/DeepSeek Harness.app`。
2. 打开 DSH，登录 DeepSeek 账号并选择默认模型，即可使用 **DSH 账号直连**（`deepseek-account`）。如果你已在 DSH 里选择了 `llm-pi-ai` 自定义 HTTPS 服务，也可以继续用它。共生跟随 DSH 的选择，不自动切换服务商。
3. 退出并重新打开共生，按 `⌘,` 打开「DSH 核心」，核对服务商和模型。点「测试远程连接」确认是否连通。测试会发送一条固定测试句，可能消耗少量额度。

> 如果看到「共生暂不支持 DSH 账号直连」，请退出旧版，安装 **4.0.1 或更高版本**，再从「应用程序」打开更新后的共生。无需把账号改成自定义服务，也无需另填 API 密钥。

> **本机保存，远程推理。** DSH 会把场景指令、消息、必要的历史和本轮引用的内容发送给所选服务商。练习区也遵循这条规则。发送前请检查敏感信息和服务商的数据留存政策。

<details>
<summary>开发者入口 · 从源码启动或构建自己的 DMG</summary>

在编辑器或 Codex 中直接打开包含 `Symbio.app`、`app/` 和 `docs/` 的独立仓库根目录。若当前位于多个项目的共同上级目录，请先进入 `Symbio/`。用 `git rev-parse --show-toplevel` 核对位置，阅读[项目开发约定](AGENTS.md)。每完成一项独立工作，就验证、提交并同步到远程，保留其他会话的改动。

源码版使用相邻的项目文件和系统 Python。仓库中的启动器针对 arm64、macOS 27.0 构建。需要重新编译时，请先安装 Xcode 命令行工具（`xcode-select --install`）。检查 `/usr/bin/python3 -c 'import yaml'`，如缺少依赖，使用同一解释器安装 PyYAML。

```sh
git clone https://github.com/zcxGGmu/Symbio.git
cd Symbio
/bin/zsh app/build-mac.sh
/usr/bin/codesign --verify --strict ./Symbio.app
open ./Symbio.app
```

移动源码版时请先保存编辑并退出，保留整个项目目录及隐藏的 Git 元数据。核对本机 Git 配置、原生会话工作区和备份恢复记录中的绝对路径。已启用的每日新闻任务按资料目录注册，迁移时需核对新位置的启动路径、时间和运行状态，避免新旧任务重复执行。制作独立分发包见[构建与验证](app/packaging/README.md)。

</details>

## 第一次使用

### 从一条读书笔记做出一个视频开场

下面的练习可以全部手写。若想试用模型，可点「用 DSH 起草」，核对预览后再确认。练习和正式资料分开保存。

1. **记下问题。** 在侧栏点「切换到练习区」，进入「书籍阅读」，按 `⌘N`。将任务命名为「熟悉就等于学会了吗？」，写下一段原文和你的复述，点「保存到本机」。手边没有书时，也可以先点「填入虚构练习」熟悉表单。
2. **只交给视频场景一条摘要。** 打开这张任务卡，点「发起协作」，目标选「视频制作」。摘要可写「重读时觉得熟悉，与合上书独立复述，是两种不同的检验」。用途填「写一个观众能当场试的开场」，核对截止日后发到协作箱。
3. **接收并写稿。** 打开「协作箱」，筛选「视频制作」，点「接收并开始」。在「草稿与成果」写下开场问题，例如「合上书，你还能说出刚才读到的三个要点吗？」标明当前只有文稿，注明素材来源、授权与待核项目，先存为「待验收」。
4. **验收并回执。** 对照原文和核对提示，填写「核验依据 / 结果反馈」。逐项检查，通过后勾选检查项，选「已验收」并保存。点「发送回执」把结果带回阅读场景。
5. **留下可复用的经验。** 回到视频任务，点「手动提炼记忆」，写明做法、依据和例外。例如「先让观众合上书，再请他复述一个要点。查资料类视频例外」。去「长期记忆」审阅并批准。
6. **验证下次能不能用。** 新建一张视频任务卡，写好标题，点「查原文与指定记忆」。勾选刚批准的条目，点「应用到本轮」，再看「预览模型输入」。如果经验依赖跨场景授权，使用前还要检查授权和来源是否有效。

| 协作箱 · 明确用途与期限 | 长期记忆 · 核对依据与例外 |
| --- | --- |
| [![阅读场景发给视频制作的待接收摘要](docs/images/handoff.jpg)](docs/images/handoff.jpg) | [![长期记忆中分别显示待批准的开场流程和已生效的经验](docs/images/memory.jpg)](docs/images/memory.jpg) |

**哪些内容可以撤回？** 撤回授权、授权到期或来源发生实质变化后，相关协作任务会冻结，依赖它的记忆需重新核对。带授权的材料请用「经典对话」或任务起草。已发送的原生消息、手动复制的文字、导出文件和备份仍会保留。

**经验怎么纠错？** 两个不同的已验收任务把同一版记忆评为「有误」后，该版本会自动暂停。在同一场景的两张独立任务卡中用「本次确实遇到的问题」标记同一个问题并完成验收后，可在「成长记录」查看建议。修订后的记忆仍需本人批准。反馈会改变记忆的选用顺序，模型权重保持不变。

## 系统架构

[![共生系统架构图。AppKit 与 WebKit 承载界面，Python 服务读写本机资料，DSH 通过 HTTPS 请求所选远程模型](docs/images/architecture.svg)](docs/images/architecture.svg)

| 想了解的部分 | 从这里读源码 |
| --- | --- |
| Mac 窗口、快捷键与本机服务生命周期 | [Symbio.m](app/Symbio.m) · [server.py](app/server.py) |
| DSH Web 原生会话如何按场景启动、引用和摘取 | [native_host.py](app/native_host.py) · [frame-bridge.js](app/frame-bridge.js) |
| AI 日报采集、筛选、定时和阅读 | [news_sources.py](app/news_sources.py) · [daily.py](app/daily.py) · [daily_editor.py](app/daily_editor.py) · [daily_schedule.py](app/daily_schedule.py) · [daily.js](app/daily.js) |
| DSH Headless 如何处理起草、复盘和经典对话 | [engine.py](app/engine.py) · [dialogue.py](app/dialogue.py) · [dsh_route.py](dsh-core/dsh_route.py) |
| 任务版本、授权校验、记忆评估与组件布局 | [desk.py](app/desk.py) · [learning.py](app/learning.py) · [boards.py](app/boards.py) · [grid.js](app/grid.js) |
| 自定义场景字段、验收项和助手工作方法 | [scenes.py](app/scenes.py) · [共用指令](workspace/AGENTS.md) · [各场景技能](workspace/.dsh/skills/) |

## 数据与备份

| 使用方式 | 资料与备份的位置 |
| --- | --- |
| DMG 安装版 | 访达按 `⇧⌘G`，输入 `~/Library/Application Support/Symbio/` |
| 源码版 | 包含 `Symbio.app` 和 `app` 的项目根目录 |

两个位置分别使用「本地资料」和「本地备份」子目录。练习内容在「本地资料/练习区」，与正式区分别备份。资料和备份未加密，请妥善保管设备。

**从源码版迁移**　两版不会自动同步。先分别备份并退出两版，保留原项目。若安装版尚无记录，在上述安装版目录中将已有的空白「本地资料」改名留存，再把源码版的整个「本地资料」文件夹复制进去。重新打开安装版，核对任务、布局和会话。两边都有记录时请保留两份，避免直接合并或覆盖。旧备份可另存。

- **备份**　在「指南与备份」点「创建本地备份」或按 `⇧⌘B`，把生成的 ZIP 另存到可信磁盘。原生工作区里的独立文件和外部素材请另外保存。
- **恢复**　[恢复工具](app/restore_backup.py) 会核验备份并另建副本，保留现有资料。操作步骤见[用户指南](USER_GUIDE.md)。
- **退出**　先保存未发送的文字，等便笺和布局显示已保存，再按 `⌘Q`。使用外置盘时，等客户端完全退出后再弹出磁盘。

<details>
<summary>常见问题</summary>

| 现象 | 先检查什么 |
| --- | --- |
| 双击后工作台未载入 | 安装版请从「应用程序」启动，源码版需保留项目目录。确认磁盘可读写，且没有另一份共生占用 `127.0.0.1:18761`。 |
| DSH 显示未配置 | 检查 DSH 的安装位置与默认模型。账号直连请在 DSH 确认登录，自定义 HTTPS 服务请核对凭据。修改后重开共生。 |
| 模型已配置但原生会话没有载入 | 先测试远程连接，再点会话栏的「重新连接 DSH」。重连前先复制未发送的文字。 |
| 看不到刚才的任务 | 核对当前场景、任务筛选和资料区。重新打开默认进入正式库。 |
| 为什么新会话没有自动读到全部笔记 | 原生会话只在你选择后填入任务或记忆。要延续前一次的进度，先把结论保存到任务里。 |

</details>

<details>
<summary>开发者测试 · 临时资料、模拟模型与布局检查</summary>

在仓库根目录运行。网格测试需要 Node.js。以下测试无需远程模型密钥。

```sh
cd app
/usr/bin/python3 -B -m unittest test_desk test_v2 test_symbio test_remote test_chat test_board test_client
node test_grid.cjs
```

</details>

## 延伸阅读

[完整用户指南](USER_GUIDE.md) · [架构与验收记录](docs/architecture-and-validation.md) · [GitHub 项目对照](docs/github-project-comparison.md) · [系统研究蓝图](docs/system-blueprint.md)

场景与组件的组织方式参考了[淋雨家的工作台](https://github.com/mashanglinyu/luanyujia-workbench)。感谢作者公开搭建过程与设计取舍。本文的截图和架构图均来自共生项目。
