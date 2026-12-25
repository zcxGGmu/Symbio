<p align="center">
  <img src="docs/images/symbio.jpg" width="100%" alt="共生 Symbio · Mac 上的个人 AI 工作台。一个人站在山坡上，望向河流穿过的山谷。">
</p>

<h3 align="center">让每次对话，都有下文。</h3>

<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a>
</p>
<p align="center">
  <strong><a href="https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg">下载 Mac 版</a></strong>　·　<a href="docs/site/">官网预览说明</a>　·　<a href="#第一次使用">上手体验</a>　·　<a href="#安装与配置">安装指南</a>　·　<a href="USER_GUIDE.md">使用手册</a>　·　<a href="https://github.com/zcxGGmu/Symbio/releases">发行记录</a>
</p>

---

昨天和 AI 聊了半小时，终于想好视频怎么开场。今天打开电脑，那句话在哪儿？为什么选它？试录时还要听什么？

**共生（Symbio）是 Mac 上的个人 AI 工作台。** 你可以从 DeepSeek Harness（DSH）对话里摘出一句话，放到旁边的任务卡上。下次打开「视频制作」，草稿、修改记录和试听便笺都在。等你验证过这个开场，再决定要不要把它记成以后的写作习惯。

[![视频制作场景，左边是 DSH 原生对话，右边是三张任务卡和一张试听便笺](docs/images/studio.jpg)](docs/images/studio.jpg)

<p align="center"><sub>Symbio 4.0 客户端实拍 · 示例资料为虚构，提问尚未发送 · 点击截图查看原图</sub></p>

> [!NOTE]
> [**下载版 4.0.1**](https://github.com/zcxGGmu/Symbio/releases/tag/v4.0.1) 适用于 Apple Silicon，含七个场景，支持 DSH 账号直连。**当前源码版**另有「灵感收集」「自媒体工作台」、AI 每日新闻和本机视频制作工具。两版资料分开保存。

## 第一次使用

### 从一条读书笔记，写出十秒钟的开场

在侧栏切换到 **练习区**。下面这件事可以全程手写，练习记录与正式资料分开。

**先记下疑问。** 进入「书籍阅读」，按 `⌘N` 新建任务。写下「为什么重读觉得很熟，合上书却讲不出来？」附一段原文、页码和自己的解释，点「保存到本机」。

**只交出一句摘要。** 点「发起协作」，选择视频制作，写明用途和截止日。打开「协作箱」，点「接收并开始」。视频任务收到的是你选定的摘要，完整笔记留在阅读场景。

> **读书笔记**　重读时能认出来，和合上书能讲出来，是两件事。
>
> **开场草稿**　现在合上书。刚才那一页，你能用自己的话讲出几个要点？

**听一遍，再决定留下什么。** 把开场写进「草稿与成果」，试读并记录核验结果。逐项检查后保存为「已验收」，把回执发回阅读场景。点「手动提炼记忆」，写下适用范围和例外，在「长期记忆」里批准。

| 协作箱 · 核对用途和期限 | 长期记忆 · 审阅依据和例外 |
| :--- | :--- |
| [![阅读场景移交给视频制作的一条摘要](docs/images/handoff.jpg)](docs/images/handoff.jpg) | [![待批准的开场流程与生效中的经验](docs/images/memory.jpg)](docs/images/memory.jpg) |

**下次写稿时试一试。** 在新的视频任务里点「查原文与指定记忆」，选中刚批准的做法，点「应用到本轮」和「预览模型输入」。你可以看到这一轮究竟用了哪条经验。

<details>
<summary><strong>如果改了主意，授权和记忆还能撤回吗？</strong></summary>

撤回、过期或来源发生实质变化后，依赖该授权的任务会冻结，相关记忆需复核。带授权的资料请用任务起草或经典对话。已经发送的消息、手动复制的文字、导出文件与备份仍会保留。

两个不同的已验收任务将同一版记忆评为「有误」时，该版自动暂停。修订后仍需你批准。反馈会影响记忆的选用顺序，模型权重保持不变。

</details>

## 场景与功能

按 `⌘0` 看[工作台总览](docs/images/overview.jpg)。切换场景时，会话、布局和记忆各自保留。

源码版可拖动左侧场景行排序。顺序会自动保存在本机，数字快捷键随位置更新。点「场景 → 恢复默认场景顺序」可还原下表顺序。

| 源码版默认快捷键 | 场景 | 下次打开时，能接着做什么？ |
| :--- | :--- | :--- |
| `⌘1` | 个人复盘 | 对照上周的计划，看看那一个小改变有没有用 |
| `⌘2` | 灵感收集 · 源码版 | 记下一句话和触发它的细节，留个关键词方便以后找回 |
| `⌘3` | 书籍阅读 | 回到具体页码，检查自己的复述漏了什么 |
| `⌘4` | 投资体系 | 查当时的假设、数据口径和推翻判断的条件 |
| `⌘5` | 视频制作 | 从试听时间码接着改稿，逐项核对各平台发布清单 |
| `⌘6` | 工作相关 | 比较班次和证照要求，补上面试时要问的问题 |
| `⌘7` | 个人爱好 | 区分同名作品、剪辑版、缺集、音轨和字幕 |
| `⌘8` | 副业雷达 | 对照询价、实付和交付工时，决定是否继续试做 |
| `⌘9` | 自媒体工作台 · 源码版 | 从选题写到母稿，交接视频制作，核对各平台版本 |

<details>
<summary><strong>按自己的习惯摆放工作台</strong> · 11 种组件</summary>

[![可添加原生会话、工作区、便笺、场景清单等组件](docs/images/components.jpg)](docs/images/components.jpg)

按 `⇧⌘K` 添加组件，拖标题栏移动，拖右下角缩放。按 `⇧⌘L` 可撤销调整、排列或锁定。宽窄窗口分别保存布局，每个场景最多四张便笺，移除组件仍保留记录。

在原生会话点「引用」预览任务或记忆，点「填入 DSH」后还可以编辑。选中答复点「摘取」，可转成任务草稿、便笺或记忆候选。恢复任务历史会增加一个版本。

</details>

<details>
<summary><strong>当前源码版新增了什么？</strong> · 笔记库、每日新闻与创作工具</summary>

- **个人复盘 → 笔记库 → AI 每日新闻**　管理 [RSS 和 Atom 来源](docs/news-sources.md)，按关键词筛选、定时生成日报，回到出处查证或把选段存成笔记。正文由 DSH 远程模型撰写，可能计费。[定时与归档说明](USER_GUIDE.md)
- **自媒体工作台与视频制作**　从[母稿和平台稿](docs/media-workbench/README.md)交接到[视频工作台](docs/video-workbench/README.md)。配置好本机依赖后，可用 Qwen3-TTS 配音、ComfyUI 生成画面、WhisperX 对齐字幕，审片后导出横竖版发布包。发布由你完成。[创作指南](docs/creator-studio/README.md) · [一键成片](docs/creator-studio/voice.md) · [本机工具](docs/creator-studio/film.md)
- **开发计划**　[内容类视频制作](docs/content-video-studio/README.md)仍在规划中。[开发看板](docs/content-video-studio/index.html)可在本地打开。

</details>

## 安装与配置

**[下载 Symbio 4.0.1](https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg)**　·　Apple Silicon　·　macOS 13 起　·　12.7 MB　·　[SHA-256](https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg.sha256)

1. 核对下载来源和校验值。双击 DMG，把 **Symbio.app** 拖到「应用程序」，推出磁盘映像。安装包自带 Python 和 PyYAML。最低系统设为 macOS 13，未逐版验证，不支持 Intel Mac。
2. 从「应用程序」打开共生。首次启动资料库为空，可以直接记便笺、建任务、做备份。升级前请先备份，按 `⌘Q` 退出旧版。
3. **需要 AI 时**，另装 [DeepSeek Harness 桌面版](https://www.deepseek.com/download/)，在 DSH 登录并选择默认模型。重开共生，点侧栏的「DSH 核心」核对服务商与模型。源码版可点 DSH 输入框右下角的型号，再选「模型」[切换当前对话的模型](USER_GUIDE.md)。账号直连无需另填密钥，也支持 DSH 已配置的 `llm-pi-ai` 自定义 HTTPS 服务。

> [!IMPORTANT]
> 4.0.1 使用临时签名，未经 Apple 公证。若无法验证开发者，仅在核对来源和校验值并信任该版本后，按 [Apple 说明](https://support.apple.com/zh-cn/102445) 操作。若提示文件损坏或含恶意软件，请停止安装。

<details>
<summary>如何校验下载的文件？</summary>

将 DMG 和上方的 SHA-256 文件放入「下载」目录，保留原文件名。在终端运行，结果应显示 `OK`。

```sh
cd ~/Downloads
shasum -a 256 -c Symbio-4.0.1-macOS-arm64.dmg.sha256
```

</details>

## 数据与备份

**工作记录存在本机，AI 推理使用远程模型。** DSH 会将场景指令、消息、必要历史及引用内容发给所选服务商。练习区也一样。请先检查敏感信息、费用与服务商的留存政策。「测试远程连接」会发送一条固定测试句。

- **安装版**　在访达按 `⇧⌘G`，前往 `~/Library/Application Support/Symbio/`。
- **源码版**　在项目根目录查看「本地资料」和「本地备份」。两版使用同名子目录，互不自动同步。
- **备份**　按 `⇧⌘B` 备份当前资料区。正式库和练习区分开备份。资料和备份均未加密，外部素材与原生工作区里的独立文件请另存。[恢复说明](USER_GUIDE.md) · [恢复工具](app/restore_backup.py)

<details>
<summary>从源码版迁移，或找不到刚才的任务？</summary>

先确认场景、筛选条件和资料区。重新打开默认进入正式库。两版共用 `127.0.0.1:18761`，请一次只开一份。

迁移前分别备份并退出两版，保留原项目。若安装版为空，先把空白「本地资料」改名留存，再复制源码版完整的「本地资料」目录。重开安装版核对任务、布局和会话。如果两边都有记录，请分别保留，避免合并或覆盖。

</details>

## 系统架构

AppKit 承载窗口，WebKit 显示工作台与 DSH 原生会话。Python 服务只监听本机，负责记录、版本、授权与备份。

[![从 Mac 窗口、本机服务和本机资料，到 DSH 所选远程模型的数据流](docs/images/architecture.svg)](docs/images/architecture.svg)

<details>
<summary><strong>从源码运行、测试与构建</strong></summary>

在 Apple Silicon Mac 上准备 Xcode 命令行工具，确保 `/usr/bin/python3 -c 'import yaml'` 成功。缺少 PyYAML 时请为同一解释器安装。仓库内的启动器面向 arm64、macOS 27.0，以下命令会在本机重新编译。

```sh
git clone https://github.com/zcxGGmu/Symbio.git
cd Symbio
/bin/zsh app/build-mac.sh
/usr/bin/codesign --verify --strict ./Symbio.app
open ./Symbio.app
```

在仓库根目录运行测试，布局测试需要 Node.js。

```sh
(cd app && python3 -B -m unittest discover)
node app/test_grid.cjs
```

移动源码版请先退出，保留整个项目和隐藏的 Git 元数据，核对绝对路径与每日新闻计划。[开发约定](AGENTS.md) · [构建 DMG](app/packaging/README.md) · [架构与验收](docs/architecture-and-validation.md)

</details>

<details>
<summary>从这里读源码</summary>

| 模块 | 入口 |
| :--- | :--- |
| Mac 窗口与本机服务 | [Symbio.m](app/Symbio.m) · [server.py](app/server.py) |
| 原生会话与引用 | [native_host.py](app/native_host.py) · [frame-bridge.js](app/frame-bridge.js) |
| 起草与推理路由 | [engine.py](app/engine.py) · [dialogue.py](app/dialogue.py) · [dsh_route.py](dsh-core/dsh_route.py) |
| 任务、记忆与布局 | [desk.py](app/desk.py) · [learning.py](app/learning.py) · [boards.py](app/boards.py) · [grid.js](app/grid.js) |
| 场景与助手 | [scenes.py](app/scenes.py) · [共用指令](workspace/AGENTS.md) · [场景技能](workspace/.dsh/skills/) |
| 每日新闻 | [news_sources.py](app/news_sources.py) · [daily.py](app/daily.py) · [daily_editor.py](app/daily_editor.py) · [daily_schedule.py](app/daily_schedule.py) · [daily.js](app/daily.js) |

</details>

---

[系统研究蓝图](docs/system-blueprint.md) · [GitHub 项目对照](docs/github-project-comparison.md) · [反馈问题](https://github.com/zcxGGmu/Symbio/issues)

场景与组件的组织方式借鉴了[淋雨家的工作台](https://github.com/mashanglinyu/luanyujia-workbench)。感谢作者公开分享设计过程。
