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

[![Symbio 客户端首次启动。左侧是场景导航和个人空间，右侧是新建任务、记录记忆、九个工作场景、任务记录和工作概览。](docs/images/client-home.png)](docs/images/client-home.png)

<p align="center"><sub>首次打开 Symbio · 源码版首页 · 目前仅适配 macOS</sub></p>

## 九个场景

一条读书笔记可以成为下期选题，一段反复重录的旁白也值得写进周复盘。每个场景分别保存任务、会话和布局。跨场景合作时，由你选择分享哪段摘要。

以下截图来自源码版，均使用示例资料。**五个场景有专属页面**，另外四个使用通用组件和各自的任务模板。

### <img src="docs/images/scenes/review.svg" width="28" align="center" alt=""> 个人复盘 · 什么值得再做一次？

原本留给读书的两个晚上，都花在了重录旁白上。下次先录十秒样音，会少返工几次？从「每日一问」写下观察，在专题笔记里保留当时的想法，再把想试的改变转成一项可以回看的任务。

[![个人复盘笔记库。山水画上的每日一问，下方是 AI 每日新闻、投资复盘、读书笔记和知识收集等九个专题。](docs/images/scenes/review.png)](docs/images/scenes/review.png)

[笔记库][journal]　·　[AI 每日新闻][news]

#### 知识收集

围绕一个问题，把论文、网页、GitHub 仓库快照和自己的实测记录放进同一个主题。你可以手动收录，也可以请 **DeepSeek Harness（DSH）** 查找公开资料，逐篇核对后再保存。想长期跟进，订阅会把新文章放进候选列表。

读论文时，可以选中一段原文或框出一张图表，请 DSH 解释。读完几篇后，可以让它写一份带引用的报告，逐条回到原文核对。下面用两份虚构的检索记录和一份手工编写的报告演示。

> 给 Agent 一份文件目录，找原文会更准吗？对照两份记录，标出每个数字的出处，看看还缺什么证据。

**先看报告。** 各做 10 道题，A 组没有目录，找对 6 道。B 组有目录，找对 9 道。多找对的 3 道题，能归功于目录吗？

[![知识收集中的研究报告。表格并列两组结果，引用编号 1 和 2 分别指向两份实测记录的第一版。](docs/images/scenes/knowledge-report.png)](docs/images/scenes/knowledge-report.png)

**回到原文。** 在客户端点报告里的 `[2]`，就能读到写报告时引用的版本。并排一看，B 组的每道题里还写了**文章标题**。这轮很难分清是哪种提示起了作用。把判断记为「待验证」，连同两段原文的版本和行号一起保存。

[![从第 2 条引用打开 B 组原文。我的研究对照并排显示两组的题目提示、原文版本、行号和待验证的判断。](docs/images/scenes/knowledge-compare.png)](docs/images/scenes/knowledge-compare.png)

<details>
<summary><strong>去掉篇名提示，结果怎样？</strong> 展开复测笔记</summary>

这次模拟复测中，两组用同样的题目，只给 B 组目录。两组各找对 6 道，但第 4 题只有 B 组答对，第 8 题只有 A 组答对。下次复盘，就从这两段找错的原文开始。

「实测」把计划、结果和反例保存在「Agent 项目汇总」。从笔记能回到研究原文，从原文也能看到后续结果。

[![Agent 项目汇总中的模拟复测笔记，记录了复现步骤、环境、两道结果不同的题和下一次要核查的问题。](docs/images/scenes/knowledge-retest.png)](docs/images/scenes/knowledge-retest.png)

</details>

**本机对照无需模型。** 知识收集的专属会话目前使用 DSH，研读时会将所读资料发送给远程模型。

[用这两份记录亲手试一次][demo]　·　[收录与订阅][library]　·　[研读图表与核对引用][knowledge]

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

源码版的 AI 会话支持 **DeepSeek Harness（DSH）** 和 **Codex**，两者各自保留历史。Codex 目前支持文字会话，任务起草、AI 研读和日报仍由 DSH 提供。后续计划接入 **Claude Code、OpenClaw、Hermes** 等。

[![会话输入框右下角的后端菜单。左侧是尚未发送的 Codex 问题，右侧是任务和便笺。](docs/images/ai-chat.png)](docs/images/ai-chat.png)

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
| 会话与推理 | [原生会话](app/native_host.py) · [Codex](app/ai_providers/) · [起草引擎](app/engine.py) · [DSH 路由](dsh-core/dsh_route.py) |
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
[demo]: USER_GUIDE.md#用两份记录练习对照
[news]: USER_GUIDE.md#ai-每日新闻
[story]: USER_GUIDE.md#练习二--从读书笔记到视频开场
[reader]: app/books/R20.md#已有能力与实际边界
[invest]: USER_GUIDE.md#投资体系
[research]: app/investment/README.md#baseline
[editor]: docs/creator-studio/README.md#在自媒体工作台立项
[handoff]: USER_GUIDE.md#场景之间怎样合作
[cases]: USER_GUIDE.md#九个场景的任务示例
[components]: USER_GUIDE.md#自由摆放组件和原生会话
[appearance]: USER_GUIDE.md#外观
[week]: USER_GUIDE.md#练习一--把周复盘变成一次小实验
[memory]: USER_GUIDE.md#资料怎样长期积累
[backend]: USER_GUIDE.md#连接-agent-后端
[restore]: USER_GUIDE.md#本地存储和备份
[build]: USER_GUIDE.md#从源码运行
[install]: USER_GUIDE.md#安装客户端
[dmg]: https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg
[sha]: https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg.sha256
