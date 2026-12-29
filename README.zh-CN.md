<p align="center">
  <a id="top"></a>
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <img src="docs/images/symbio-header.svg" width="100%" alt="共生 Symbio · AI 个人成长系统">
</p>

<h3 align="center">人与智能，共同进化。</h3>

<p align="center">
  <a href="https://github.com/zcxGGmu/Symbio/releases"><img src="docs/images/editions.svg" width="405" alt="源码版有九个场景，支持 DSH 和 Codex 会话。安装版为 4.0.1"></a>
</p>

<p align="center">
  <strong><a href="#九个场景">九个场景</a></strong> · <a href="#知识收集">知识收集演示</a> · <a href="#安装与配置">下载与安装</a> · <a href="USER_GUIDE.md">使用手册</a>
</p>

**Symbio（共生）是一个支持多种 Agent 后端的 AI 个人成长系统。** 你可以和 AI 一起设定目标、记录行动、复盘结果。再遇到相似的问题时，翻出上次的判断和依据，看看哪种做法值得再试。

[![Symbio 源码版首页，使用示例资料展示顶部九个工作场景、全局搜索、继续工作、今日任务与工作概览。](docs/images/client-home.png)](docs/images/client-home.png)

<p align="center"><sub>首次打开 Symbio · 源码版首页 · 目前仅适配 macOS</sub></p>

## 九个场景

一条读书笔记可以成为下期选题，一段反复重录的旁白也值得写进周复盘。每个场景分别保存任务、会话和布局。跨场景合作时，由你选择分享哪段摘要。

以下画面来自源码版。知识收集演示使用公开资料，其余场景使用示例资料。**五个场景有专属页面**，另外四个使用通用组件和各自的任务模板。

### <img src="docs/images/scenes/review.svg" width="28" align="center" alt=""> 个人复盘 · 什么值得再做一次？

原本留给读书的两个晚上，都花在了重录旁白上。下次先录十秒样音，会少返工几次？从「每日一问」写下观察，在专题笔记里保留当时的想法，再把想试的改变转成一项可以回看的任务。

[![个人复盘笔记库。山水画上的每日一问，下方是 AI 每日新闻、投资复盘、读书笔记和知识收集等九个专题。](docs/images/scenes/review.png)](docs/images/scenes/review.png)

[笔记库][journal]　·　[AI 每日新闻][news]

#### 知识收集

**在右侧问一句，左侧多了三份资料和一份图文报告。** 这次实录从空白知识库开始，只给 DeepSeek Harness（DSH）发了一条消息。

> 帮我研究 DeepSeek-R1，搜索首版论文（2501.12948v1）、中文发布公告和官方 GitHub 仓库，收进「DeepSeek-R1」目录，再写一份带出处的中文报告，用论文图 1 说明 R1 比 V3 强在哪。

[![Symbio 知识收集实录。右侧 DSH 检索并请求确认，左侧依次出现 DeepSeek-R1 论文、发布公告、GitHub 仓库和嵌入图 1 的报告。](docs/images/scenes/knowledge-r1.gif)][movie]

[**高清实录 · 52 秒 MP4**][movie]　·　[放大查看报告截图](docs/images/scenes/knowledge-r1.png)　·　[用同一句话试一次][demo]

DSH 找到 [22 页的首版论文](https://arxiv.org/pdf/2501.12948v1)、[中文发布公告](https://www.deepseek.com/news/deepseek-r1/)和[官方 GitHub 仓库](https://github.com/deepseek-ai/DeepSeek-R1/tree/0cf78561f1d51c84a21b2190626b21116d5c68bb)。每份材料经你确认后才进入左侧目录。展开仓库，就能读到收录时那个版本的 README。

**报告里的图可以点开。** DSH 把论文图 1 嵌入报告，并用仓库里的评测表核对数字。R1 相比 V3，AIME 2024 的 Pass@1 高出 **40.6 个百分点**，MMLU 则高出 **2.3 个百分点**。点击图表就能回到首版论文第 1 页，核对两组柱子。

[知识收集与订阅][library]　·　[研读图表与核对引用][knowledge]

### <img src="docs/images/scenes/read.svg" width="28" align="center" alt=""> 书籍阅读 · 区分原文和推断

《小店日记》里，老客来得更勤，钱箱却更空了。能据此断定利润下降吗？阅读地图用实线连接原文，用虚线标出推测。每条判断都可以带着引文保存，重读时再补上反例，看看自己为什么改变了看法。

[![《小店日记》的阅读地图。左侧为章节，中央区分原文与推测，右侧可核对引文并写下判断。](docs/images/reading.png)](docs/images/reading.png)

[试读《小店日记》][story]　·　[书库与研读报告][reader]　·　试用书库目前仅限合成材料

### <img src="docs/images/scenes/invest.svg" width="28" align="center" alt=""> 投资体系 · 去年的目标兑现了吗？

年报里写着营收至少增长 20%，下一年实际增长 15.41%。两份报告并排展开，目标和结果都能追溯到原页。保留最初的假设和失效条件，复盘时就能看清当时掌握了哪些信息。

[![投资体系的合成财报示例。营业收入增速比目标低 4.59 个百分点，下方并排展示两期年报依据。](app/investment/comparison-example.png)](app/investment/comparison-example.png)

[财报对照][invest]　·　[策略回测与模拟账户][research]　·　支持 A 股与港股研究，无实盘交易

### <img src="docs/images/scenes/media.svg" width="28" align="center" alt=""> 自媒体工作台 · 一个选题，几种讲法

“为什么读完一本书，转身就忘？”同一个选题，长文可以从亲身经历写起，短视频可以请观众先合上书。母稿和各平台的文案放在一起。发布后，手动记下第 24 小时、第 72 小时和一周后的表现。

[![自媒体工作台。左侧为选题列表，中间编辑母稿，右侧核对小红书封面和平台稿。](docs/creator-studio/media.png)](docs/creator-studio/media.png)

[选题与母稿][editor]　·　[把一段摘要交给另一个场景][handoff]

### <img src="docs/images/scenes/video.svg" width="28" align="center" alt=""> 视频制作 · 从旁白到成片

同一期读书分享到了剪辑台，分镜、画面、旁白和字幕排在一条时间轴上。回到读得太快的那一句，听听前后两句的衔接，再检查横屏和竖屏的构图，验收后导出发布包。

[![视频制作剪辑台。左侧为四个分镜，中央预览画面与字幕，底部时间轴显示画面、字幕和声音。](docs/creator-studio/video.png)](docs/creator-studio/video.png)

[配音与成片](docs/creator-studio/voice.md)　·　[本机工具要求](docs/creator-studio/film.md)　·　示例工程需另备，发布由本人完成

### 使用通用组件的四个场景

这四个场景已有各自的任务字段、清单和验收条件，专属页面尚未开发。图中把「便笺」和「场景清单」排在一起，旁边还可以加上 AI 会话、任务卡或长期记忆。

| <img src="docs/images/scenes/inspiration.svg" width="25" align="center" alt=""> 灵感收集 | <img src="docs/images/scenes/film.svg" width="25" align="center" alt=""> 个人爱好 |
| :--- | :--- |
| [![灵感收集。便笺记下便利店门口的雨伞，清单保留补充线索和回看想法的步骤。](docs/images/scenes/inspiration.png)](docs/images/scenes/inspiration.png) | [![个人爱好。按季集号核对《夜航》，区分同名电影和不同剪辑版。](docs/images/scenes/film.png)](docs/images/scenes/film.png) |
| 雨天，门口的伞围成一圈，像一场临时的聚会。保留最初的那句话和触发它的细节。 | 第二集有两个剪辑版，第三集还缺着。把同名电影另列，重看时接着写观后感。 |

| <img src="docs/images/scenes/career.svg" width="25" align="center" alt=""> 工作相关 | <img src="docs/images/scenes/radar.svg" width="25" align="center" alt=""> 副业雷达 |
| :--- | :--- |
| [![工作相关。对照仓库文员岗位与盘点经历，记录面试时要确认的班次。](docs/images/scenes/career.png)](docs/images/scenes/career.png) | [![副业雷达。记录字幕校对的询价和实付情况，列出验证、试做和停止条件。](docs/images/scenes/radar.png)](docs/images/scenes/radar.png) |
| 有门店盘点经验，只能上白班。对照招聘要求，分清哪些经历能证明能力，哪些条件还得问。 | 两个人说字幕校对太耗时，一个人问了价。有人愿意付费吗？给试做留出三小时，也定好何时停止。 |

[九个场景的任务示例][cases]　·　[自由摆放组件][components]　·　[主题与外观][appearance]

## 经验怎样留到下一次

假设你在同一专题下验收了两次周复盘，都标记了“把猜想写成事实”。**成长记录**会把这两次经历放在一起。你可以回看当时做了哪些调整，决定要不要把“先写事实，再列出两种解释”加入**长期记忆**。

只有经你批准的经验才会生效。下次起草前，你能看到引用了哪条记忆、哪一版原文。如果方法不再适用，也能修订或停用。

[试一次周复盘][week]　·　[记忆与反馈][memory]　·　[从读书笔记到视频开场][story]

## Agent 后端

**源码版的 DeepSeek Harness（DSH）和 Codex 共用一个对话窗口。** 默认由 DSH 回复。想让 Codex 接着回答，在输入框下方选择 Codex 的模型即可。草稿和之前的回复都留在原处。点圆环勾选本轮要带上的历史。按 `Enter` 或点向上箭头直接发送。想先预览，可点输入框下方的手掌图标。

九个场景都用这套会话面板，记录按场景和资料区分开。任务起草和日报仍由 DSH 提供。后续计划接入 **Claude Code、OpenClaw、Hermes** 等。

[![灵感收集工作台，AI 会话下方的模型菜单可切换 Codex 和 DSH，右侧保留工作区与便笺。](docs/images/ai-chat.png)](docs/images/ai-chat.png)

**记录保存在本机，模型推理会联网。** 发送的内容可能包括消息、相关历史、场景指令和引用材料，练习区也一样。启用定时日报后，计划任务也会调用远程模型。[连接与发送范围][backend] · [本地存储和备份][restore]

## 安装与配置

Symbio 面向 macOS、Windows 和 Linux，**目前仅适配 macOS**。上面的九个场景来自源码版。

| 版本 | 包含的功能 | 获取方式 |
| :--- | :--- | :--- |
| **源码版 · main** | 九个场景，支持 DSH 与 Codex 会话 | [从源码运行][build] |
| **安装版 · 4.0.1** | 七个场景，支持 DSH 会话 | [下载 DMG][dmg] · [安装指南][install] |

4.0.1 适用于 Apple Silicon Mac，使用临时签名，未经 Apple 公证。安装前请先核对[校验文件][sha]和[发行说明](docs/releases/v4.0.1.md)。两版资料分开保存，升级前请先备份。

<details>
<summary><strong>开发文档与源码入口</strong></summary>

| 模块 | 入口 |
| :--- | :--- |
| 客户端与本机服务 | [AppKit / WebKit](app/Symbio.m) · [Python 服务](app/server.py) · [构建 DMG](app/packaging/README.md) |
| 会话与推理 | [统一会话](app/ai_providers/) · [旧版 DSH](app/native_host.py) · [起草引擎](app/engine.py) · [DSH 路由](dsh-core/dsh_route.py) |
| 任务与记忆 | [版本与授权](app/desk.py) · [记忆与反馈](app/learning.py) · [布局](app/boards.py) · [场景定义](app/scenes.py) · [场景技能](workspace/.dsh/skills/) |
| 专用工作台 | [书籍阅读](app/books/) · [投资体系](app/investment/) · [新闻来源](docs/news-sources.md) · [创作工具](docs/creator-studio/README.md) |

[开发约定](AGENTS.md) · [联合试用验收](docs/parallel-development.md) · [4.0 数据流图](docs/images/architecture.svg) · [架构与历次验证](docs/architecture-and-validation.md)

</details>

---

[发行记录](https://github.com/zcxGGmu/Symbio/releases) · [使用手册](USER_GUIDE.md) · [反馈问题](https://github.com/zcxGGmu/Symbio/issues) · [系统蓝图](docs/system-blueprint.md) · [项目研究](docs/github-project-comparison.md) · [回到顶部][top]

场景与组件的组织方式借鉴了[淋雨家的工作台](https://github.com/mashanglinyu/luanyujia-workbench)。感谢作者公开分享设计过程。

[top]: #top
[journal]: USER_GUIDE.md#个人复盘--笔记库
[knowledge]: USER_GUIDE.md#从公开来源做图文研究
[library]: USER_GUIDE.md#知识收集
[demo]: USER_GUIDE.md#用一句话研究-deepseek-r1
[movie]: https://github.com/zcxGGmu/Symbio/raw/refs/heads/main/docs/images/scenes/knowledge-r1.mp4
[news]: USER_GUIDE.md#ai-每日新闻
[story]: USER_GUIDE.md#练习二--从读书笔记到视频开场
[reader]: app/books/R20.md#已有能力与实际边界
[invest]: USER_GUIDE.md#投资体系
[research]: app/investment/README.md#baseline
[editor]: docs/creator-studio/README.md#在自媒体工作台立项
[handoff]: USER_GUIDE.md#场景之间怎样合作
[cases]: USER_GUIDE.md#九个场景的任务示例
[components]: USER_GUIDE.md#自由摆放组件和统一会话
[appearance]: USER_GUIDE.md#外观
[week]: USER_GUIDE.md#练习一--把周复盘变成一次小实验
[memory]: USER_GUIDE.md#资料怎样长期积累
[backend]: USER_GUIDE.md#连接-agent-后端
[restore]: USER_GUIDE.md#本地存储和备份
[build]: USER_GUIDE.md#从源码运行
[install]: USER_GUIDE.md#安装客户端
[dmg]: https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg
[sha]: https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg.sha256
