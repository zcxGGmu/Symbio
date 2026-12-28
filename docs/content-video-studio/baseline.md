# 已有基础与改造边界

2026-12-24 首次盘点时，工作台实现还在本机工作树中。2026-12-25 的提交 `79a6bc4` 已包含自媒体与视频制作工作台、运行资源、测试、原型和指南。同日，本机源码版迁入独立的 `Symbio/` 目录。直接打开该目录，按[开发约定](../../AGENTS.md)先核对 `git rev-parse --show-toplevel` 和 `git status -sb -uall`。原仓库元数据已迁入标准 `.git/`，仓库内的相对路径沿用原有层级。保留其他会话的工作，使用隔离的测试资料。

**本机与仓库的区别**　源码仓库提供工作台实现及三段预合成的音色试听。模型权重、推理环境、FFmpeg、用户工程、已制作的样例视频与账号配置需在本机另备。此前发布的 DMG 不随源码提交更新。

## L090 主控集成 · 2026-12-28

本地集成分支已接入工程备份、独立应用资源和原生下载。默认场景顺序下 ⌘4 为投资，⌘5 为视频，⌘9 为自媒体，调整顺序后跟随侧栏。下文记载早期盘点及需求，当前结果以[联合记录](../workbenches-integration.md)为准。未引入新公共 AI 入口或常驻唤醒。

## 正式开发第一批 · 2026-12-27

源码中的 ⌘4 默认进入快速视频制作，保留一键成片。内容类视频制作在同一视频工作台切换，使用自己的工程 ID、修订和资料区。只读看板、离线原型与应用代码分别维护。当前应用范围到 Demo 选段，尚未接通每日联网研究、音画制作和正式交付。

### 主控集成核对项

| 归属 | 最小变更与复现 | 通过条件 |
| --- | --- | --- |
| 打包清单 | 现有 maker.js、maker.css、production.py 随原有资源更新，另纳入 studio_content.py、studio_sources.py、studio_writer.py、studio_timeline.py、studio_discovery.py、studio_topics.py、studio_pitch.py、studio_schedule.py、studio_inquiry.py。studio_daily_agent.py 仅供由外部会话驱动的独立公开练习，不要求加入桌面包。核对 Python 运行时可用 sqlite3 和 zoneinfo 时区数据，保留既有 news_sources 和 engine。 | 在干净的应用包从快速切到内容，新建选题和访谈，确认脚本，保存取段并重开。不得依赖工作树导入或包含测试夹具。 |
| 备份和恢复 | 正式区和练习区各有独立的 `内容视频/工程.sqlite3`。通过 SQLite 在线备份获取一致快照，包含 revisions、actions、research、topic_runs、topic_marks 与 topic_schedule。恢复后先禁用定时或重新核对授权。恢复时暂存检查版本、完整性、来源授权和区归属，拒绝链接跳转及跨区复用。 | 先备份已保存访谈、历史修订和选段的练习工程，修改后恢复再核对。旧备份可无此文件。恢复失败时原库不变。不得导出模型票据或凭据。 |
| 公共 AI 与授权 | 写作与每日深研使用现有单轮接口。每日深研的 video.content.daily 在本地核对已批准的范围和模型摘要，复核每次预览票据。由主控补项目绑定的会话 ID、取消、实际回执及预算范围，定义长文授权章节列表、原件版本和撤权条件。 | 同一工程可恢复，模型或材料更改要求重新预览，撤权阻止旧票据和未批准章节。Codex 桌面、独立执行、DSH 三条路线分别验收。 |
| 来源与调度 | 采集复用 news_sources 限定的公开出口，不带凭据，仅指定时不扩搜。主控为系统唤醒提供独立入口，每次在隔离进程调用 studio_schedule.run_due(practice) 并等待结束，practice 必须明确布尔值。未启用、未到时或当天已完成返回 None，不沿用日报计划。 | T04、T05 使用最小授权范围分别验证身份、读取、空结果、时区、停用和补执行，现有日报不受影响。 |

### 复跑方式

- 在 app 下执行 `python3 -B -m unittest test_studio_content test_studio_discovery test_studio_topics test_studio_schedule test_studio_inquiry test_studio_sources test_studio_timeline test_studio_writer test_production test_studio_tools test_studio_voice test_ai_providers_codex test_remote`。仅对临时资料使用离线模型替身。旧短片实测项需要既有本地工具。
- 在根目录执行 `python3 -B app/test_studio_content_web.py`。需要 macOS、系统 WebKit 和 clang。使用随机本机端口、精简外壳、临时数据和替身路由，核对真实工作台交互。
- 在根目录执行 `python3 -B docs/content-video-studio/probe_timeline.py --decode`。使用既有视频工具编码、核验并清理合成诊断素材。实际解码数据见[研究记录](research.md)。

## 本次核实到的入口

| 领域 | 目录、模块或函数 | 可以沿用和需要补齐的部分 |
| --- | --- | --- |
| 桌面和界面 | [主入口](../../app/app.js)、[场景](../../app/scenes.py)、[原生窗口](../../app/Symbio.m)、[创作视图](../../app/maker.js)、[样式](../../app/maker.css) | ⌘4 为 video、⌘8 为 media。Maker 使用 Shadow DOM。保持快捷键、练习区隔离、主题和既有「一键成片」。新模块独立加载。 |
| 任务与资料 | [desk.py](../../app/desk.py) 的 save、deliver、transition、run_context，[learning.py](../../app/learning.py)、[verify.py](../../app/verify.py) | 任务修订、授权摘要、跨场景回执、记忆批准和审计已有基础。复用 rev、epoch、有效期、来源撤回检查，增加分章节授权引用。 |
| Agent | [engine.py](../../app/engine.py)、[路由](../../dsh-core/dsh_route.py)、[会话](../../app/conversations.py)、[对话](../../app/dialogue.py)、[原生宿主](../../app/native_host.py) | DSH 预览凭证与请求上下文绑定。无头调用限制工具权限，用临时工作目录。模型请求有互斥锁。不要假定这一路径能自行联网研究、访问用户工程或接管 Codex。 |
| 每日信息源 | [news_sources.py](../../app/news_sources.py)、[news_topics.py](../../app/news_topics.py)、[daily.py](../../app/daily.py)、[daily_editor.py](../../app/daily_editor.py)、[来源界面](../../app/source_manager.js) | 来源注册、公开订阅检测、关键词、去重、快照、健康状态和编辑流程可借鉴。[既有手册](../news-sources.md)列有 46 个入口、默认 34 个启用。数量是记录时的目录值，当前可访问性需复测。B 站频道、YouTube 播放列表、热榜需单独验证。 |
| 定时运行 | [daily_schedule.py](../../app/daily_schedule.py) 的 descriptor、due、configure，[daily.py](../../app/daily.py) 的 claim、tick、watch | 日报有用户级 LaunchAgent、前台检查及防重。选题调度应单独保存启用状态、预算与执行记录，禁止自动沿用日报授权或覆盖原配置。 |
| 快速制作 | [production.py](../../app/production.py) 的 auto_film、launch、worker、verify、package，[studio_auto.py](../../app/studio_auto.py)、[studio_ai.py](../../app/studio_ai.py) | 已有选题、一次生成短稿和分镜、交接、制作、重试、验收和回传。内容长片必须独立经过访谈、确认稿、确认 Demo 等阶段。 |
| 语音和字幕 | [studio_voice.py](../../app/studio_voice.py)、[studio_tts.py](../../app/studio_tts.py)、[studio_align.py](../../app/studio_align.py)、[studio_captions.py](../../app/studio_captions.py) | 有逐镜合成、缓存、导入口播及强制对齐。补部分录音、长音频分块、发音修订、跨段检查。对齐结果不能证明配音必然无误。 |
| 画面和交付 | [studio_comfy.py](../../app/studio_comfy.py)、[StudioArt.m](../../app/StudioArt.m)、[studio_render.py](../../app/studio_render.py) | 有固定 ComfyUI 图、首帧与片段缓存、双画幅、封面、FFmpeg 和检测。需扩展多轨、动态图表、分章拼接、横版封面组合和授权素材管理。 |
| 服务与分发 | [server.py](../../app/server.py)、[恢复逻辑](../../app/restore_backup.py)、[打包清单](../../app/packaging/build.py)、[打包测试](../../app/packaging/smoke.py) | 保留回环接口、令牌、Range 播放、白名单与隔离。新模块、资产、备份和恢复都需要显式登记。源码版、已安装应用和已发布 DMG 分开验证。 |

## 长片必须逐项验证的边界

| 现有边界 | 后果 | 改造方向与验收 |
| --- | --- | --- |
| studio_auto 的快速模式选择 3、5、7、10 镜。studio_ai.plan 接受 1 至 24 镜，总长至多 600 秒，单镜 2 至 60 整秒，SVD 单镜至多 12 秒 | 大型工程传入旧校验器会失败 | 保留短片约束，长片按章节、场景及镜头分批。跨批次使用稳定 ID 和帧时间。见 T09。 |
| studio_render.waveform 与 studio_captions.compute 解码时含 600 秒限制，后者还有独立的进程超时 | 单纯放开分镜会丢失后半段波形或字幕 | 拆音频并用全局采样与帧偏移合并。检查第 601 秒和片尾。见 T09。 |
| desk.deliver 摘要最多 1,000 字，studio_ai 部分草稿输入截取 8,000 字，提示长度上限 17,000 字，任务正文上限 40,000 字 | 长稿或证据可能不完整 | 交接快照加显式授权的章节索引，分段取稿。界面展示实际送出范围。见 T03、T12。 |
| production.save 单份记录小于 2,000,000 字节，upload 单文件上限 512 MiB，旧素材按镜号关联 | 注释、引用、重排和大文件会影响整份记录 | 资产清单分离，分段导入及磁盘预算，重排按稳定 ID 关联。见 T06、T09。 |
| production.ACTIVE 在进程内排他，运行中断会提示从缓存重试 | 欠缺跨进程持久排队、暂停、进程失联恢复 | 持久任务、租约、检查点和取消范围。见 T10。 |
| 既有 CHANNELS 为小红书、抖音、B 站。已有横竖成片和小红书 3:4 封面 | 3:4 与本需求 4:3 方向不同，YouTube 发布包待扩展 | 分别制作 1600×1200、1920×1080 封面，验证 B 站和 YouTube 文案与时间码。见 T11。 |

## 本机环境与已有样例

用户设备为 Apple M6、32 GB 统一内存的 Mac。已定位 `~/.local/share/symbio-studio/` 下的 comfy-env、ComfyUI、voice-env、qwen3-tts、align-env、mandarin 目录。上一阶段记录的工具为 SDXL Lightning、SVD XT、Qwen3-TTS 0.6B CustomVoice MLX 8-bit、WhisperX 中文、FFmpeg、ffprobe、StudioArt。每次接入前重新探测可执行文件、权重、版本、可用空间和短样本。目录存在只表示可定位。

- [已交付创作工作台说明](../creator-studio/README.md)、[本机配音](../creator-studio/voice.md)、[光影示例](../creator-studio/film.md)是当前短片的使用基准。
- 练习区保留《为什么读完一本书，转身就忘？》的 26 秒本机配音版、42 秒光影版及 45 秒插画练习。素材位于本地 `样例交付/`，不随 Git 分发。上一轮 26 秒样例约用 6 分 35 秒，单个 SVD 开场约 266 秒。仅作工作量估计的历史参考。
- [旧视频工作台原型](../video-workbench/index.html)、[旧调度规划](../video-workbench/execution.md)、[自媒体交接设计](../media-workbench/integration.md)和个人复盘研究 `docs/review-study/README.md`供对照。设计文档和真实运行状态分别记录。
- 测试入口含[短片流程](../../app/test_production.py)、[本机工具](../../app/test_studio_tools.py)、[本机配音](../../app/test_studio_voice.py)、[来源](../../app/test_sources.py)、[日报](../../app/test_daily.py)、[远程请求](../../app/test_remote.py)。历史测试通过数不作为本轮验证结果。

## L040 通用工作流的集成核对

本分支沿用 makerContent 分派、现有令牌和视频流，无需公共写接口。桌面包除既有内容模块，还需包含 studio_demo、studio_demo_audio、studio_demo_render、studio_film、studio_packaging、studio_delivery、studio_design、studio_inputs、studio_cut、studio_jobs。studio_workbench 仅用于本地独立练习。请主控核对隔离运行时的 Pillow、中文字体、系统配音写文件、FFmpeg 和 ffprobe，原生下载需验证 .zip 和 .srt。新增内容视频下的制作目录含授权原件、配音缓存、切片及任务状态，本区已授权配乐另存。恢复时不复用锁或在途状态，保留文件摘要和原始授权边界。单个发布 ZIP 不作为备份。

从隔离库核验「每日计划关闭 → 单轮研究或新建 → 立项 → 访谈 → 独立确认两稿 → 组合选段 → 制作 → 单镜返修 → 比较 → 确认 → 生成全片 → 选封面 → 验收并导出」。切到快速制作再回到内容工程。关窗、退出、授权撤销、备份和桌面打包仍需原生验收。试用入口详见 [开发手册](README.md)。
