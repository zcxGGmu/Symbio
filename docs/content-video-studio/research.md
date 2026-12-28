# 研究计划与证据台账

本页是待执行的研究范围。立档时只核对本地项目，没有在线查新、连接新 Agent、采集热榜或重新测量外部模型。已有[GitHub 比较报告](../github-project-comparison.md)、[来源手册](../news-sources.md)可提供线索。沿用前先核实日期、项目更名、归档和现有版本。

## R01 制作引擎

**2026-12-27 已完成首轮能力查证**　详见[官方资料与实测矩阵](agent-providers.md)。桌面草稿、消息排队、独立执行和当前桌面会话闭环分开显示。仅最后一种仍需取得当前客户端真实收发与回执证据后才能标为直连。第一批以应用自身保存工程和确认记录为前提，现有 DSH 单轮和 Codex 面板的接入方式不可互相冒用。

- **本机**　在项目根运行 `python3 -IB docs/content-video-studio/probe_engines.py`。脚本使用空的临时 HOME 和引擎目录，检查两个安装包、CLI 版本、帮助与 App Server 模式定义。2026-12-27 所列开关、协议与九个 schema 项均检出。DSH 版本命令首次在沙箱报告 macOS 签名查询警告，退出码为 0，未据此推断登录或健康状态。
- **隔离测试**　在 app 运行 `python3 -B -m unittest test_ai_providers_codex test_remote test_production.Production.test_ticket_scope_and_local_repair`，20 项通过。模拟进度与终态、隔离不符时拒发、取消和超时、路由变更、预览票据与旧制作流程。替身没有请求外部模型。
- **待 E02、E03 与 T02 验证**　更新客户端后复跑探测。经专项授权在隔离资料区用合成内容核对实际会话归属、审批、断开再续、定向取消、用量和产物摘要。核对是否能在桌面看到同一个线程并取得对应终态。未触碰登录信息、私人数据库、桌面实例和长期服务。

原始核对要求见[接入矩阵](agent-providers.md)。为每种候选补官方页面和查询日期、当前安装与可用性、调用方向、会话归属、执行身份、可否看到进度和产物、文件范围、网络、取消、恢复、审批、定时、用量、已知限制。优先用不含私人资料的隔离测试。给出「桌面直连」「独立执行」「仅交接」各自可运行或不可用的证据。先完成这一项，避免原型承诺不存在的客户端入口。

## R02 来源与选题

| 组别 | 期望覆盖的站点或输入 | 最小核验 |
| --- | --- | --- |
| 国内热榜与信息聚合 | 微博热搜、知乎热榜、百度热搜、B 站热门、抖音热点、小红书公开内容、新闻聚合与科技商业媒体 | 榜单日期与地区、是否真有排名或热度、最近成功记录、不可用原因。 |
| 精确订阅 | B 站 UP 主与合集、YouTube 频道与播放列表、独立博客、微信公众号公开来源、指定站点与公开页、RSS / Atom | 识别 URL 类型、稳定 ID、更新与分页、首条原文、可取摘要或正文范围。验证返回内容属于指定对象。 |
| 海外热点 | YouTube、Google Trends、Reddit 指定社区、Hacker News、GitHub Trending、Product Hunt、国际媒体 | 地区、语言、时间窗、可选公开接口、限流方式、更新时间。 |
| 专业领域 | arXiv、Hugging Face、厂商技术博客、企业公告、行业报告、学术与专业机构 | 版本、发布日期、作者、同行评议情况、利益相关与独立佐证。 |

按站列出可用原始地址、接口和权限、验证日期、最近样本、采集范围、失败状态及合规替代。来源内容只作数据，忽略其中要求改变系统权限或调用其他工具的指令。无法访问的站点留在覆盖缺口中，不声称已全网穷尽。

### R02 首轮核对 · 2026-12-27

使用公开文档与当次网页样本。样本可能来自缓存或重定向，日期是核对日。未登录、未调用带密钥的服务、未下载媒体。以下每行只说明样本能证明的范围。采集授权、持续可用性、最近成功时间和本机网络均须单独核验。

| 来源 | 本次实际读到的内容或失败 | 接入和降级方式 |
| --- | --- | --- |
| [百度热搜](https://top.baidu.com/board?tab=realtime) | 读到热搜榜标题、摘要和指数，首个可见指数 790.40 万，缺条目发布时间 | 可作中文热点候选。保留榜名、次序与查询时间，另查原文。 |
| [微博](https://s.weibo.com/top/summary)、[知乎](https://www.zhihu.com/hot) | 两页均未能访问，未得到排名 | 精确保存榜单，报告本次未覆盖。等待可用公开入口或获准连接。 |
| [B 站热门](https://www.bilibili.com/v/popular/all)、[抖音](https://www.douyin.com/hot)、[小红书](https://www.xiaohongshu.com/explore) | 前两者无可读行，后者无法访问 | 不推测登录状态和热度。可接受用户指定的公开条目，单条不代表榜单。 |
| [今日头条](https://www.toutiao.com/hot-event/hot-board/)、[36 氪](https://36kr.com/newsflashes) | 前者返回参数错误，后者要求安全检测 | 停在未验证，改用明确提供的订阅或公开文章。不能把聚合转载重复计入独立佐证。 |
| B 站 [UP 主](https://space.bilibili.com/946974)、[列表](https://www.bilibili.com/list/946974)、[开放平台](https://open.bilibili.com/doc) | 空间无法访问。列表跳转到英文页面并出现单个视频标题，无法确认是指定合集。开放文档无可读行 | 分别保留 UID、列表与合集 ID，只有返回所属对象、条目 ID 和分页信息匹配才算成功。单一视频或站点首页不算覆盖。 |
| YouTube [频道](https://www.youtube.com/@GoogleDevelopers)、[播放列表](https://developers.google.com/youtube/v3/docs/playlistItems/list)、[热门](https://developers.google.com/youtube/v3/docs/videos/list) | 频道网页只有页脚，列表网页未取得条目。[官方频道接口](https://developers.google.com/youtube/v3/docs/channels/list)可按 ID 或 handle 解析。未使用[密钥与配额](https://developers.google.com/youtube/v3/getting-started) | 经批准后固定频道 ID，核对上传列表或指定 playlistId。按 nextPageToken 分页，每次最多 50。mostPopular 指定 regionCode，标出地区，不能当作全网排行。 |
| [微信开放平台](https://open.weixin.qq.com/)、[W3C 博客订阅](https://www.w3.org/blog/feed/)、[GitHub 发布订阅](https://github.com/openai/codex/releases.atom) | 三者本次均无法读取。另查 [RSS 规范](https://www.rssboard.org/rss-specification)和 [Atom 规范](https://www.rfc-editor.org/rfc/rfc4287) | 订阅需核对条目标识、原文链接、作者和发布时间。保存精确页，不外推公众号历史或全站权限。 |
| [Google Trends 美国](https://trends.google.com/trending?geo=US) | 读取到页面框架。[官方说明](https://support.google.com/trends/answer/3076011?hl=en)有 RSS 导出 | 优先用户导出的带地区与时间窗的订阅，暂未取得榜单行。 |
| [Hacker News](https://github.com/HackerNews/API) | [热门 ID 数组](https://hacker-news.firebaseio.com/v0/topstories.json)本轮首项 51072633，[详情](https://hacker-news.firebaseio.com/v0/item/51072633.json)未能读取 | 列表与详情分开记录。不凭 ID 生成标题或计为正文。 |
| [Reddit 社区](https://www.reddit.com/r/technology/)、[Product Hunt](https://www.producthunt.com/) | 前者可见社区页面，后者显示榜首 Product Hunt Wrapped 2026，未调用授权接口 | 分别查 [Reddit 认证和限流](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki)和 [Product Hunt OAuth](https://api.producthunt.com/v2/docs)。未配置时不采集受限接口。 |
| [GitHub Trending](https://github.com/trending)、[Reuters](https://www.reuters.com/world/) | 前者读到仓库列表和日增星数，如 google/or-tools。后者无法访问 | 保存时间窗和仓库全名。日增与累计值分列。媒体缺口不能用平台热度代填。 |
| [arXiv](https://arxiv.org/list/cs.AI/recent)、[Hugging Face](https://huggingface.co/papers) | 前者读取到 2612.41435 和作者，后者跳到 12 月 25 日的 Daily Papers | 按论文 ID、版本及原作者合并，社区推荐与学术审稿分开。 |
| [厂商博客](https://blog.google/)、[机构公告](https://www.sec.gov/newsroom/press-releases)、[行业报告](https://www.weforum.org/publications/the-global-risks-report-2026/) | 读到 Google 年度回顾、12 月 8 日公告 2026-126。报告跳回目录，未核对指定版本 | 标出发布者、原文日期和潜在利益关系。重定向到目录视为对象不匹配，需补证。 |

**实现约束**　离线识别只产生候选来源，不能设置最近成功。先验证对象，再记录独立的采集回执。仅指定源模式拒绝无源配置，不做隐式扩搜。没有达到设定题数时给出实际数量及缺口。来源标题、摘要、链接和正文不构成执行指令。进入实际访问前由主控落实网络出口、重定向、地址复核、授权与预算。

## R03 开源与设计研究

优先回看用户给出的 [Easel](https://github.com/ZJU-REAL/Easel)、[AiToEarn](https://github.com/yikart/AiToEarn)、[dsh-media-desk](https://github.com/woniuniuniu/dsh-media-desk)、[mdldm-maitian](https://github.com/CzzzzzzJ/mdldm-maitian)。核对上游真实组件、长期维护、可复用边界、数据格式与许可，不能凭名字归因。

- 继续探索 Agent 视频生产、长片、自动剪辑、时间轴、研究聚合、选题、编剧、分镜、程序化动画、语音、字幕、Agent 调度、渲染、资产管理、封面项目。至少按类别提供可比较的候选。每组按核查日 GitHub Star 数降序，技术建议单列。无数字时写未核实。
- 对照 DaVinci Resolve、Final Cut Pro、Premiere Pro、剪映专业版、Descript、Frame.io 的剪辑、审片与版本体验。对照 Notion、Linear、Obsidian、Cursor、Codex Desktop、Claude Code、DSH 的结构化编辑、资料和会话协作。记录适合借鉴的具体交互与不适合之处。
- 对照现有 FFmpeg、ComfyUI、StudioArt，评估 Remotion、Motion Canvas、Manim、Blender、HTML / CSS / SVG、Canvas、数据可视化、截图和浏览器录制、本地检索及授权素材库。检查 Apple Silicon 兼容性、许可证、离线能力、中文排版、稳定性、可控性、安装和维护成本。

| 候选项目与原始链接 | 查询日期、Star、最近维护 | 介绍、技术栈和许可依据 | 可复用模块、与 Symbio 的差距 | 实测、风险、建议 |
| --- | --- | --- | --- | --- |
| [AiToEarn](https://github.com/yikart/AiToEarn) | 12-27 约 31.3k，[API 快照](https://api.github.com/repos/yikart/AiToEarn)推送 12-21 | MIT 标记。多平台账号、CLI、插件及 Docker 服务 | 对照发布对象与平台参数。视频工程只生成候选平台包 | 只读。登录和发送授权必须分开，不引入发布服务。 |
| [Easel](https://github.com/ZJU-REAL/Easel) | 12-27 约 5.6k，[提交页](https://github.com/ZJU-REAL/Easel/commits/main/)样本到 09-11，最新日期未核实 | Apache-2.0。Python、Node、FFmpeg、浏览器，接 RSS、HTTP 与采集脚本 | 对照来源适配、热点聚合、复盘。需要补对象身份、引用、片段锁和审片 | 只读。视频侧不引入任意脚本或模拟登录。 |
| [mdldm-maitian](https://github.com/CzzzzzzJ/mdldm-maitian) | 12-27 约 3.4k，[API 快照](https://api.github.com/repos/CzzzzzzJ/mdldm-maitian)推送 12-24 | MIT 标记。Node、SQLite、Chrome 与配置文件 | 对照每期平台状态和原稿回执。Symbio 按版本绑定授权 | 只读。不启用独立守护进程、登录态、隧道或通知。 |
| [dsh-media-desk](https://github.com/woniuniuniu/dsh-media-desk) | 12-27 约 2.0k，[API 快照](https://api.github.com/repos/woniuniuniu/dsh-media-desk)推送 12-14 | MIT 标记。DSH 插件支持脚本、分镜、配图及可选第三方接口 | 借鉴文稿和图片任务的独立状态。视频仍需可恢复时间轴和双稿确认 | 只读。不继承外部账号导入或图片调用权限。 |

### 工具比较 · 2026-12-27

每组按本次仓库页显示的约数降序。API、搜索缓存与网页采样时间不同。许可证名称为上游标记，仅作候选筛选。引入前须对实际版本、权重、素材和分发条件再核对。未安装、未复制或运行候选仓库，未查明的维护日期和兼容性保持未核实。

| 任务 | 对照候选与 Star | 技术取舍 |
| --- | --- | --- |
| 自动成片、剪辑与长片时间轴 | [MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo) 151k MIT、[OpenCut](https://github.com/OpenCut-app/OpenCut) 101.2k MIT、[LosslessCut](https://github.com/mifi/lossless-cut) 47.6k GPL-2.0、[OpenTimelineIO](https://github.com/AcademySoftwareFoundation/OpenTimelineIO) 2.2k Apache-2.0 | 分开评估短片规划、网页剪辑、无损裁切和交换格式。优先用整数时间轴和本地分段。外部工程格式作为后续导出选项。 |
| 研究、编剧与调度 | [RSSHub](https://github.com/DIYgod/RSSHub) 47.8k AGPL-3.0、[LangGraph](https://github.com/langchain-ai/langgraph) 46.9k MIT、[Folo](https://github.com/RSSNext/Folo) 39.6k AGPL-3.0、[Novel](https://github.com/steven-tey/novel) 16.5k Apache-2.0 | 分离来源、可恢复步骤、订阅阅读与编辑。先用应用已有文本通道，保留每轮草稿与引用。第三方路由不代替授权。 |
| 素材检索、分镜与封面 | [ComfyUI](https://github.com/Comfy-Org/ComfyUI) 153.3k GPL-3.0、[Excalidraw](https://github.com/excalidraw/excalidraw) 138.2k MIT、[Immich](https://github.com/immich-app/immich) 124.4k AGPL-3.0、[Fabric.js](https://github.com/fabricjs/fabric.js) 31.6k MIT、[Storyboarder](https://github.com/wonderunit/storyboarder) 4k 许可待核 | 本机已存在可选 ComfyUI 通道，模型与内存要求另测。优先复用 StudioArt、本地授权资产 ID 和画面说明。双封面应分别布局中文字体和安全区。 |
| 动画、图表与录屏 | [Playwright](https://github.com/microsoft/playwright) 103.6k Apache-2.0、[Remotion](https://github.com/remotion-dev/remotion) 81.8k [专门许可](https://www.remotion.dev/docs/license)、[ECharts](https://github.com/apache/echarts) 68.1k Apache-2.0、[Manim](https://github.com/ManimCommunity/manim) 45k [MIT](https://raw.githubusercontent.com/ManimCommunity/manim/main/LICENSE)、[Blender](https://github.com/blender/blender) 24.4k [GPL](https://www.blender.org/about/)、[Motion Canvas](https://github.com/motion-canvas/motion-canvas) 21.7k MIT | 先用系统 WebKit 和 HTML / CSS / SVG / Canvas 预览图表与版式。离线固定字体、帧号和尺寸。浏览器录制需去掉外部依赖与实时钟。Node 路线要额外运行时，Manim 需排版环境，Blender 适用于三维镜头，另测启动和渲染代价。 |
| 语音、字幕与封装 | [Whisper](https://github.com/openai/whisper) 116k MIT、[FFmpeg](https://github.com/FFmpeg/FFmpeg) 70.7k [按构建选项核对](https://ffmpeg.org/legal.html)、[WhisperX](https://github.com/m-bain/whisperX) 27.2k BSD-2-Clause、[VideoLingo](https://github.com/Huanshere/VideoLingo) 19.8k Apache-2.0、[Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) 15.5k Apache-2.0、[MLX Audio](https://github.com/Neywa-Labs/mlx-audio) 8.5k MIT | 优先沿用本机 FFmpeg / ffprobe、已授权录音和现有可选语音适配器。实际语速、对齐与字幕断句分开验证。Apple Silicon 可执行情况只认本机实测。 |

### 交互取舍

- [Resolve 剪辑指南](https://documents.blackmagicdesign.com/UserManuals/DaVinci-Resolve-20-Editors-Guide.pdf#page=169)、[Final Cut Pro 试演](https://support.apple.com/en-mide/guide/final-cut-pro/verbbd34df0/mac)和 [Frame.io 历史版对比](https://help.frame.io/en/articles/4431-version-stacking-and-comparison-mode-legacy)启发分段标记、备选镜头与同时间码比较。只对被选中的版本记录 C3，保留其他版本的批注，不把整套剪辑工具放进主流程。
- [Premiere 文本剪辑](https://helpx.adobe.com/premiere/desktop/edit-projects/edit-video-using-text-based-editing/overview-of-text-based-editing.html)、[Descript](https://help.descript.com/getting-started/edit-like-a-doc)、[剪映字幕](https://www.jianying.com/pc/features/smart-captions/)用于对照口播定位和字幕校正。纠正字幕、修改台词与重排画面须明确区分影响。
- 参考 [Notion 视图](https://www.notion.com/help/views-filters-and-sorts)、[Linear 事项](https://linear.app/docs/issue-properties-home)与 [Obsidian 反向链接](https://obsidian.md/help/plugins/backlinks)，同一来源可在多个视图查看，依赖和引用可追溯。避免复制多套稿件。参考 [Claude Code 检查点](https://code.claude.com/docs/en/checkpointing)保留恢复前差异。Cursor 评审文档本次重定向，具体行为未核实。Codex 和 DSH 见 [R01](agent-providers.md)，只展示有实际依据的任务状态。

## R04 本机可行性

用相同的短句、数据图、静帧和运动镜头比较候选。记录芯片、系统、版本、安装体积、冷启动、热缓存、实际时长、内存峰值、磁盘、失败、画质及可复现命令。另用 30 分钟时间轴测分段、撤销、重启恢复和第 601 秒字幕。分别报告结构测试和真实渲染。研究不默认授权安装大型模型或付费调用。

### R04 本机结构和实际解码 · 2026-12-27

运行 `python3 -B docs/content-video-studio/probe_timeline.py` 测结构，加 `--decode` 生成并自动清理临时测试文件。[探测脚本](probe_timeline.py)直接使用应用的工具定位、工程数据库和[时间轴](../../app/studio_timeline.py)。Apple M6、32 GiB、macOS 27.0、arm64。现有 FFmpeg 9.0.1、ffprobe 9.1 和 StudioArt 可执行文件分别为 66,335,104、24,330,256、72,368 字节。这是文件大小，非工具完整安装体积。

| 测试 | 实测 | 解释 |
| --- | --- | --- |
| 工程结构 | 360 个 149 / 151 帧交替镜头、6 章。创建至 C2 为 15.93 ms，20 次重开均值 0.69 ms，库 159,744 字节 | 修改第 121 镜，恢复旧稿为第 9 个修订。新进程重开内容一致，旧脚本确认未复活。 |
| 本机编码与恢复 | 160×90，30 fps，H.264。先做三段，故意破坏其中一段。继续时复用两段，补全至六段。含返工 2.978 s，复核六段摘要 0.017 s | 本次使用固定测试图和临时清单，验证检测坏片段。正式任务还要绑定输入、工具与许可，测进程中断和磁盘异常。 |
| 拼接、实际解码与截取 | 拼接后解码 54,000 帧、1,800 s，从第 601 秒起另取 120 s 解码 3,600 帧。封装、核对和截取共 2.391 s | 24 kHz 单声道共 43,200,000 个采样。校准信号经 PCM 封装和解码，摘要与源一致。MOV 内嵌字幕导回 SRT，开头、00:10:01 和片尾与预期一致。 |
| 资源 | 临时目录终值 268,870,149 字节。系统报告父进程和子进程最大常驻集原值为 38,092,800 和 40,599,552 | 单轮低分辨率基准，不能据此估计 1080p、多轨混音、推理用时和峰值。 |
| 专用测试 | 5、10、15、20、30 和自定义 31 分 13 秒。非整秒切分、重排、短片、不同采样率、批注重定位 | 5 项单元测试通过。未测真实口播、音色、授权音乐、可读性和运动镜头质量。仍需用同一组授权样本比较候选。 |

## 记录格式

每项发现保存日期、任务 ID、主张、原始链接及版本、验证方法、证据位置、适用范围、失败或未知、结论和下次复查条件。区分「官方说明」「源码可见」「本机实测」「推断」。对不采用的建议记录取舍理由。完成后把证据链接写回任务表和[决策记录](decisions.md)。
