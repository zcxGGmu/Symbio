<p align="center">
  <a id="top"></a>
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

<h1 align="center"><img src="app/symbio.svg" width="40" alt=""> 共生 Symbio</h1>

<p align="center"><strong>一个能和你一起安排工作、追查依据、回顾结果的 Mac AI 工作台</strong></p>

<p align="center">
  <a href="#贾维斯怎样工作">贾维斯怎样工作</a> · <a href="#九个场景">九个场景</a> · <a href="#知识收集">知识收集</a> · <a href="#系统架构">系统架构</a> · <a href="#安装与配置">安装与配置</a> · <a href="USER_GUIDE.md">手册</a>
</p>

> **“看看投资、阅读和视频，今天先做哪三件事？”**

共生查了三个工作场景，把「录制海岸线开场旁白」排在第一，因为你给它定的复查日正是今天。点「跟进」，核对标题和去向，确认后就能在正式工作台里接着做。

[![共生从待机粒子环切换到对话，展示三个场景的今日优先级。点击看从查询到开始任务的完整录屏。](docs/images/voice/assistant.gif)][plan-demo]

<p align="center"><strong><a href="https://github.com/zcxGGmu/Symbio/releases/download/v5.0.0/Symbio-5.0.0-macOS-arm64.dmg">下载 Symbio 5.0.0 · 已含语音助手和九个场景</a></strong><br>Apple silicon · macOS 26+ · 1.79 GB</p>

| 工作台录屏 | 看哪里 |
| :--- | :--- |
| [**今天先做哪三件事 · 37 秒**][plan-demo] | 00:06 确认范围 → 00:11 看排序理由 → 00:15 起草跟进 → 00:32 确认开始任务 |
| [**自选股联合研究 · 32 秒**][study-demo] | 00:05 核对本地摘录 → 00:11 读取网页 → 00:17 展开依据 → 00:24 核对要保存的任务 |
| [**用一句话研究 DeepSeek-R1 · 52 秒**][movie] | 在知识收集里看 DSH 怎样找论文、收资料、写报告，再从图表回到论文原页 |

前两段是带中英字幕的无声界面录屏。使用键盘输入、模拟语音事件和临时示例库，任务确实写入了临时库。联合研究的网页和模型回复也使用模拟数据，方便复现。第三段是较早版本使用公开资料的实录，压缩了等待时间。

## 贾维斯怎样工作

共生有两个入口。坐下来写长文、看年报、剪片时，打开具体场景。想知道工作停在哪儿，或要把几件事放在一起比较时，回到语音版首页，点击粒子环说话，也可以直接打字。下面的中文问法可以原样试用。

| 工作方式 | 试一句或点一下 | 会发生什么 |
| :--- | :--- | :--- |
| 看进度 | `我读到哪儿了`、`视频制作进度` | 从当前资料区读书签、分镜或工程阶段。单个场景最多展示五项 |
| 找依据 | `知识库查潮汐`、`我的偏好` | 查当前版本的标题、类型，或已批准且生效的规则和例外 |
| 跨场景安排 | `今日优先级`、`汇总阅读和视频进度` | 核对计划后在本机排序，或从每个有进展的场景选一条做简报 |
| 联网核实 | `最近南京天气如何`、`联网搜索 开源语音识别` | 确认查询后显示来源。可以追问「那明天呢」或「读第二条」 |
| 联合研究 | `联合研究我的自选股`、`联合研究最近海上风电` | 先看会用到的资料，再让所选模型对照公开原文和本地摘录 |
| 推进任务 | `第一项起草跟进任务`、`我的任务` | 检查来源版本，展示草稿。写入或推进正式任务时逐次确认 |
| 主动提醒 | 「体验一次主动对话」 | 让共生从两条验收记录中找出重复问题，追问原因，决定要不要留下经验 |

### 早上打开工作台，先排今天的三件事

| ① 先看计划 | ② 再看结果和理由 |
| :--- | :--- |
| [![计划卡列出资料区、投资、阅读和视频三个场景与确认执行按钮。](docs/images/voice/plan-scope.webp)](docs/images/voice/plan-scope.webp) | [![今日优先级列出三项记录，第一项旁白今天复查，下方可以查看五步执行记录。](docs/images/voice/plan.webp)](docs/images/voice/plan.webp) |

这个例子有五步。先核对本机日期，分别读投资、阅读、视频，最后合并排序。最多可选九个场景。**先看复查逾期和今天要复查的任务**，再看待验收、进行中、其他待办和可继续看的资料。同级同日优先兼顾不同场景。复查日是约好再看一次的日子。

排完就能直接跟进。想让模型帮忙权衡，另点「让 DSH 分析」或「让 Codex 分析」，先看本次选中的记录和日期，确认后才发送。记录已更新时需重新查询。

<details>
<summary><strong>展开看一次正式写入</strong>　从草稿到进行中的第二个版本</summary>

| ③ 看草稿和目标库 | ④ 确认本次创建 |
| :--- | :--- |
| [![跟进草稿显示任务名称和保存到正式工作台选项。](docs/images/voice/follow-up.webp)](docs/images/voice/follow-up.webp) | [![独立确认框列出即将写入的视频任务。](docs/images/voice/confirmation.webp)](docs/images/voice/confirmation.webp) |

问「我的任务」，选「开始任务」，再确认一次。右侧能看到这条任务已更新到第 2 版，状态为「进行中」。后续可以提交待验收，回原工作台验收。

[![进度卡显示录制旁白的跟进任务已进入第 2 版。](docs/images/voice/tasks.webp)](docs/images/voice/tasks.webp)

</details>

**怎么接上已有工作？** 5.0.0 安装版首页和九个场景默认共用安装版资料，无需连接。录屏展示的是读取另一份资料库的流程。需要跨库时，在语音版首页切到正式库，点「连接正式工作台」，用系统面板选择原来的 `本地资料` 或其上级目录。默认只连接到本次退出，可选择记住目录。查到的原库记录会标「正式工作台」。左侧任务和普通编辑器仍用语音版自己的库，练习区独立。

正式库里的新增、开始、提交待验收都要单独确认。每次确认只可用一次，两分钟后或目标版本改变时失效。选「断开正式工作台并忘记」可清除连接，已经保存的任务仍在原库。

### 下午要去南京拍外景，天气和拍摄计划一起查

> 结合南京明天下午的天气安排视频拍摄

| 看清城市、时段和场景，点「确认联网执行」 | 在同一张卡里对照预报和拍摄进度 |
| :--- | :--- |
| [![南京天气和工作计划执行前的联网确认。](docs/images/voice/weather-scope.webp)](docs/images/voice/weather-scope.webp) | [![南京时段预报和示例工作记录，右侧可继续让 Codex 分析。](docs/images/voice/weather.webp)](docs/images/voice/weather.webp) |

Open-Meteo 只收到城市中心坐标和预报参数。共生在本机把天气和任务合到一起。想问“如果下雨，哪些镜头适合改到室内”，再确认要给模型的预报与工作摘要。天气查询失败时，流程会停下来。图中是录制时的结果，实际安排请重新查询。

### 看到「投产」两个字，先查清是试产还是量产

> 联合研究我的自选股

在示例库里，项目笔记只写了「建设」。网页提到了「试产」。这两份材料还不足以证明已经量产。点开引用就能看见各自说了什么，再把需要核实的问题带进下一次复查。

[![联合研究结果，右侧列出研究结论、待核实问题和可展开的知识库与网页依据。](docs/images/voice/study.webp)][study-demo]

1. **选一项。** 从最近抓取的至多五个自选标的里选一个，默认查近七天。也可直接说「联合研究海上风电」，默认不限日期。共生先查至多两份当前版本的知识库摘录，排除私人批注。
2. **核对后再查。** 点「确认联合研究」，向 Exa 发公开关键词和日期范围。所选 DSH 或 Codex 在最多三轮里，从至多三个候选中选读最多两篇公开静态网页。没有可读正文时停止。
3. **保留疑问。** 对照结论旁的三条待核实问题，展开网页摘录和知识库版本，区分索引日期和事件日期。点「起草研究任务」带上出处，核对目标场景后另行保存。

| 发送前看摘录和模型 | 写入前看结论、问题和出处 |
| :--- | :--- |
| [![研究确认卡展示所选自选股、要发送的摘录与模型。](docs/images/voice/study-scope.webp)](docs/images/voice/study-scope.webp) | [![研究任务确认框保留网页地址和知识库版本。](docs/images/voice/study-save.webp)](docs/images/voice/study-save.webp) |

### 两次验收都提到「关键句听不清」

在两张独立的「视频制作」通用任务卡上，验收时分别记下同一个问题。回首页，共生观察会把两条记录放在一起，供你核对当时写下的原话和改法。它依据你填的验收记录，无法从录音或渲染次数判断原因。

| 静默观察 · 查看两次验收依据 | 主动对话 · 听完提醒，继续追问 |
| :--- | :--- |
| [![共生观察展开同一问题的两条验收记录和调整，使用澜环界面。](docs/images/voice/observation.webp)](docs/images/voice/observation.webp) | [![练习区主动对话，右侧显示两次关键句听不清的记录，中央显示追问后的回答。](docs/images/voice/practice.webp)](docs/images/voice/practice.webp) |

**第一次用，选「体验一次主动对话」→「开始语音练习」或「只听和打字」。** 练习区会准备两条示例记录。让首页停在前台 8 秒，试着问「第二条呢」「你建议怎么做」，或说「十分钟后再提醒我」。按 `Esc` 结束。

日常使用时，「开启主动语音」按资料区授权，本次运行有效。旧问题默认静默。新问题的常规主动提醒至少间隔 30 分钟，每天最多 3 次，同一话题间隔 24 小时。待机时不收音。说「起草候选」会先关麦，经验仍需你批准。[观察规则](docs/voice-a-observation.md) · [语音操作](app/voice/README.md)

<details>
<summary><strong>选声音，或只用键盘</strong>　温柔女声、温润男声与系统音色</summary>

| 待机首页 | 点击输入框右侧的音色试听 |
| :--- | :--- |
| [![深空首页待机时的粒子环、输入框和工作入口。](docs/images/voice/standby.webp)](docs/images/voice/standby.webp) | [![声音选择器展示 Serena、Uncle Fu、Vivian、Ryan 和本机系统音色。](docs/images/voice/voices.webp)](docs/images/voice/voices.webp) |

试听无需麦克风权限。点「使用这个声音」才会保留选择。可以用本机系统音色。另备 [Qwen3-TTS 环境][voice-picker]后，可选温柔女声 Serena、温润男声 Uncle Fu、明亮女声 Vivian、清朗男声 Ryan。音色和问答模型可以分别选择。

</details>

## 九个场景

[![普通工作台的澜环首页，顶部有九个场景，下面有最近工作、今日任务与进度概览。](docs/images/client-home.png)](docs/images/client-home.png)

**五个场景有专门的操作界面，另外四个由通用组件组合。** 知识收集在「个人复盘」里。每个场景分别保留布局、会话和任务。下方穿插了深空和澜环等界面的示例，点击图片可以放大。

### 个人复盘

**“为什么两个晚上都在重录旁白？”** 周二和周四原本都留了半小时读书，却都在录完整段后才发现配乐盖住了人声。写下“我总是拖到最后”很容易。这次把它留在「我原来的解释」里，给下周换一个具体做法。

| 从本周笔记找到两次重录 | 先录十秒，戴耳机回放，再录完整段 |
| :--- | :--- |
| [![个人复盘的笔记库首页，显示新建入口、目录和最近的笔记。](docs/images/voice/review.webp)](docs/images/voice/review.webp) | [![周复盘笔记分别列出发生的事、原来的解释和下次只改一件事。](docs/images/voice/note.webp)](docs/images/voice/note.webp) |

下周五再看两个数，重录了几次，实际读了多久。可以从[笔记库][journal]开始，也可以照着[一周小实验][week]给自己留一个复查日。

### 知识收集

同样的方法也能用来读资料。看完两小时的教程，想把其中三段写进自己的工作手册，先选段，再追问，最后把能查回原文的内容存下来。

- **把来源留好。** 从「个人复盘 → 知识收集 → 视频 / 博客写长文」导入本机视频或公开博客。视频可用字幕、本机转写和画面识字。按段选出要给 DSH 的文字，核对预览后再发送。原片和截图留在本机。
- **让读者能查回去。** 保存后的长文保留段落引用。新视频补充了不同做法时，先对照现有段落，再决定哪条建议值得合入。
- **跟踪一个长期专题。** 从订阅和每日简报中找后续材料，逐条看理由、原文和拟写入的段落。确认的改动形成一个新版本，之后可以对比。

[![知识收集里的对照笔记，左侧按目录收纳，中央区分本地记录和公开原文，右侧可继续提问。](docs/images/voice/article.webp)](docs/images/voice/article.webp)

[视频或博客写长文][longform] · [增补已有文章][extend] · [简报更新专题][digest-tips] · [订阅][library] · [AI 每日新闻][news]

#### 从空目录到有出处的图文报告

> 帮我研究 DeepSeek-R1，搜索首版论文（2501.12948v1）、中文发布公告和官方 GitHub 仓库，收进「DeepSeek-R1」目录，再写一份带出处的中文报告，用论文图 1 说明 R1 比 V3 强在哪。

[![DSH 依次检索三份公开材料，确认后收录，再把论文图 1 嵌入报告。](docs/images/scenes/knowledge-r1.gif)][movie]

从右侧发出这句话，左侧陆续收进[首版论文](https://arxiv.org/pdf/2501.12948v1)、[中文公告](https://www.deepseek.com/news/deepseek-r1/)和[当时的仓库版本](https://github.com/deepseek-ai/DeepSeek-R1/tree/0cf78561f1d51c84a21b2190626b21116d5c68bb)。点报告里的图，回到论文第 1 页，自己比较 AIME 2024 和 MMLU 两组柱子，看看“强在哪”是否说得准确。

[完整实录 · 52 秒][movie] · [报告大图](docs/images/scenes/knowledge-r1.png) · [复现这次研究][demo] · [核对引用][knowledge]

### 书籍阅读

《小店日记》里，老客来得更勤，钱箱却更空了。能据此断定利润下降吗？阅读地图用实线标出有原文支持的关系，用虚线标出推断。把支持和反对的证据放在一起，带着引文保存自己的判断。

[![《小店日记》阅读地图展示原文线索、推测和右侧研读面板。](docs/images/voice/reading.webp)](docs/images/voice/reading.webp)

[试读《小店日记》][story] · [书库与研读报告][reader] · 试用书库目前限合成材料

### 投资体系

去年目标是营收至少增长 20%，今年交出的数字是 15.41%。把两年的报告并排打开，点回原页看指标口径是否一致。上文的联合研究可以帮你列出还缺的证据。

[![合成财报示例中，两期年报在下方并排显示，增长率比目标低 4.59 个百分点。](app/investment/comparison-example.png)](app/investment/comparison-example.png)

[财报对照][invest] · [策略回测与模拟账户][research] · 用于 A 股和港股研究，无实盘交易

### 自媒体工作台

把读书时的问题改成选题。长文从自己误读的经历讲起，短视频开头请观众先猜一猜。母稿和平台稿放在同一个项目里，发布后手动记下 24 小时、72 小时和一周的表现。

[![自媒体工作台左侧选题，中间母稿，右侧是封面和平台稿。](docs/creator-studio/media.png)](docs/creator-studio/media.png)

[选题与母稿][editor] · [把选中的摘要交给另一个场景][handoff]

### 视频制作

回到复盘里那段听不清的旁白。先试听一句，调整停顿和音量，再放回画面里听前后衔接。检查字幕落点、横竖屏构图和导出结果，最后由本人验收和发布。

[![剪辑台上的读书分享，分镜、画面、声音与字幕排列在同一条时间轴上。](docs/creator-studio/video.png)](docs/creator-studio/video.png)

| 逐句试听旁白 | 回到时间轴检查画面和声音 |
| :--- | :--- |
| [![旁白页展示分镜台词和分段试听。](docs/creator-studio/voice-narration.png)](docs/creator-studio/voice-narration.png) | [![剪辑台显示图像预览、声音波形和分镜位置。](docs/creator-studio/voice-editor.png)](docs/creator-studio/voice-editor.png) |

**内容类视频还有一条独立试映流程。** 在练习区的深研选题中，可委托一个 8 至 10 分钟的工程，核对订阅与原文、制作样片、合片并审片。需要另备本地模型、媒体工具和授权曲库。素材或口播不足时会停止。上述示例工程也需另备。

[配音制作](docs/creator-studio/voice.md) · [本机工具](docs/creator-studio/film.md) · [独立试映与实现进度](docs/content-video-studio/README.md)

### 使用通用组件的四个场景

这四个场景有自己的任务字段、清单和验收条件。图中把便笺和场景清单摆在一起，还可以加入会话、任务卡或长期记忆。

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

读书场景可以把一个问题交给视频制作。**你决定移交哪段摘要。** 来源被撤回、授权过期或内容实质变更时，依赖这份授权的任务会冻结。重新打开原文，核对后再发起移交。

视频发布后的做法怎样成为下次的提醒？在「成长记录」对照两次验收，起草一条具体的经验，比如“有背景音乐的旁白，先试录十秒”。批准后，下次起草时可以选用它，检查引用的原文和版本，效果不佳就修订或停用。[长期记忆与反馈][memory]

## Agent 后端

[![九个场景共用的 AI 会话面板，模型菜单能在 DSH 和 Codex 之间切换。](docs/images/ai-chat.png)](docs/images/ai-chat.png)

| 入口 | 怎样选择模型和发送内容 |
| :--- | :--- |
| 场景里的 AI 会话 | 默认 DeepSeek Harness（DSH），可切到 Codex。用圆环勾选要带上的历史。`Enter` 直接发送。先看内容可点手掌图标。普通会话只处理文字和所选引用，知识收集有专用工具 |
| 语音首页普通问答 | DSH 或 Codex。追问最多带本次对话前两轮已确认问答，「仅本题」可去掉历史。默认逐条预览。「本轮连续发送」只授权普通问答，随时可停。查询工作资料、天气分析、研究与写入各按自己的确认流程进行 |
| 语音首页本机问答 | 选「本机 → Qwen3」，本机识别、生成回答和播报。可离线问答。时钟、天气和公开检索由各自的工具处理 |
| 专用流程 | 工作台任务起草和日报仍使用 DSH。启用定时日报后会按计划调用远程模型。独立语音源码构建不启动定时简报或订阅轮询。5.0.0 安装版沿用安装版的调度设置 |

**资料保存在本机，发给远程模型的内容会离开电脑。** 远程推理可能包含问题、场景指令、选中的历史和资料，练习区也一样。语音客户端不保存麦克风音频或该语音对话的转写。普通场景会话另有本机记录。已发给外部服务的内容无法撤回，发送前请核对隐私与费用。[后端配置与发送范围][backend]

## 系统架构

在 `develop/6.0` 分支，首页新增「项目进度」「目标与项目」和「每日规划」，可按目标顺序、截止时间、依赖和剩余分钟试排今天的工作。确认只保存计划，可查看历史。项目支持从研读、知识和投研接力到母稿与视频交付，验收后可写入个人复盘。首页待处理中心按项目授权核对变化和下游影响，提供重排建议，语音版可询问「今天有什么变化」。参见 [Symbio 6.0 开发记录](docs/symbio-6/progress.md) 和[后续计划](docs/symbio-6/roadmap.md)。以下仍是 5.0.0 的实际架构。

图中是两种源码构建。**5.0.0 安装版在 18761 端口的工作台中直接加载右侧的语音与工具模块**，随包提供 Python 和 Qwen3。普通版和语音版复用同一套场景、任务与会话代码。两者各自启动本机 Python 服务，各有自己的资料目录。下图按一个请求从桌面到资料库或外部服务的路径展开。

[![两种 macOS 构建分别连接本机服务，分流到场景任务、语音工具及模型联网接口，再到各自存储、选定正式库和外部服务。](docs/images/voice/architecture-zh.svg)](docs/images/voice/architecture-zh.svg)

| 从哪里读代码 | 负责什么 |
| :--- | :--- |
| [AppKit 与 WebKit](app/Symbio.m) · [语音桥接](app/voice/Bridge.swift) · [播报](app/voice/Narrator.swift) · [粒子渲染](prototypes/voice-a/ui/renderer.js) | 桌面窗口和工作台界面。可选构建增加本机语音、打断和 WebGL 动画 |
| [本机服务](app/server.py) · [语音启动](app/voice/desktop.py) · [场景](app/scenes.py) · [布局](app/boards.py) | 启动各自的回环服务，处理桌面请求，按资料区加载组件和场景 |
| [工作记录](app/desk.py) · [反馈](app/learning.py) · [观察](app/observation.py) · [恢复](app/restore_backup.py) | 核对任务版本、验收依据、移交授权、经验和备份 |
| [工具调度](app/voice/tools.py) · [场景读取](app/voice/scenes.py) · [跨场景计划](app/voice/flows.py) · [联合研究](app/voice/study.py) | 明确指令可在本机解析。模型也能提议查询，工作台核对操作范围，执行步骤并检查来源 |
| [正式库连接](app/voice/source.py) · [独立读取](app/voice/linked.py) · [任务写入](app/voice/formal.py) | 独立进程读取指定目录的当前版本。写入时再次核对连接、确认单和任务版本 |
| [模型接口](app/ai_providers/) · [引擎](app/engine.py) · [DSH 路由](dsh-core/dsh_route.py) · [场景技能](workspace/.dsh/skills/) | 共用后端选择和推理接口。语音版另处理[发送预览](app/voice/models.py)、[天气](app/voice/weather.py)和[公开网页](app/voice/research.py) |
| [知识库](app/knowledge.py) · [增补](app/knowledge_increment.py) · [阅读](app/books/) · [投资](app/investment/) · [内容视频](app/studio_content.py) | 按业务保存文档、原文引用、项目和媒体。工作记录用版本化文件，投资和内容视频等模块也使用 SQLite |

[开发约定](AGENTS.md) · [接口说明](docs/ai-provider-interface.md) · [场景集成](docs/workbenches-integration.md) · [历次验证](docs/architecture-and-validation.md) · [语音实现与测试][voice-tests]

## 安装与配置

**推荐 [下载 5.0.0 安装包][dmg]**，适用于 Apple 芯片 Mac 和 macOS 26 及以上系统。先核对[校验文件][sha]和[安装说明][install]，再把 Symbio.app 拖入「应用程序」。安装包采用临时签名，未经 Apple 公证。

首次进入首页就能打字问本机 Qwen3，也可以点「体验一次主动对话 → 只听和打字」。练习区准备好两条示例后，让首页在前台停留 8 秒。点左侧场景名即可开始工作。语音输入需系统简体中文听写资源和麦克风授权。DSH 与 Codex 需另行登录。

| 版本 | 适合做什么 |
| :--- | :--- |
| **[5.0.0 DMG][dmg]** | 九个场景、语音助手、本机问答与多步骤工具。无需安装开发工具 |
| **普通工作台 · main** | 九个场景、DSH 与 Codex 会话、静默观察 |
| **语音工作台 · main 可选构建** | 上述工作台加粒子助手、本机问答、主动语音和多步骤工具 |

### 普通工作台

安装 Xcode 命令行工具。两种源码构建都从仓库根目录开始，已有代码可跳过克隆。

```sh
git clone https://github.com/zcxGGmu/Symbio.git
cd Symbio
```

```sh
/bin/zsh app/build-mac.sh
/usr/bin/codesign --verify --deep --strict ./Symbio.app
open ./Symbio.app
```

把 `Symbio.app` 留在项目根目录，工作记录保存在这里的 `本地资料` 下。服务使用 `/usr/bin/python3`。DSH 配置需要 PyYAML，书库 PDF 阅读与恢复需要 PyMuPDF。可以先离线试读《小店日记》。普通版与安装包都用 `127.0.0.1:18761`，一次打开一个。[源码运行说明][build]

### 语音工作台

需要 **macOS 26+**、简体中文听写资源、Xcode 命令行工具、Python 3.10+、Node.js 22+。在同一仓库根目录执行下列命令。首次准备依赖约需下载 1.9 GB，缓存齐全后可跳过第一行。构建脚本会单独校验并打包 PyYAML。Qwen3-TTS 音色环境需另备。

```sh
python3 prototypes/voice-a/deps.py --fetch
bash app/voice/build.sh release
open ./prototypes/voice-a/build/workbench-release/Symbio-Voice-Desk.app
```

独立语音源码版使用 `127.0.0.1:18764`，资料保存在 `~/Library/Application Support/Symbio Voice A/`。打开后可以先体验一次主动对话，再连接正式工作台。[完整构建与语音指南](app/voice/README.md) · [本机依赖](prototypes/voice-a/README.md)

### 连接模型与备份

- 登录 [DSH 桌面版](https://www.deepseek.com/download/)，选好模型后重开共生。使用 Codex 须在本机安装并登录 Codex CLI 或桌面版。[连接后端][backend]
- 5.0.0 沿用 4.0.1 安装版资料，保存在 `~/Library/Application Support/Symbio/`。安装包使用临时签名，未经 Apple 公证。安装前核对 [SHA-256][sha]、[发行说明](docs/releases/v5.0.0.md)和[安装指南][install]。
- 源码版与安装版资料不会自动同步，4.0.1 无法读取新版书库。升级前保存编辑，分别在正式库和练习区按 `⇧⌘B` 做[本地备份][restore]，视频原片请另存。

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
[dmg]: https://github.com/zcxGGmu/Symbio/releases/download/v5.0.0/Symbio-5.0.0-macOS-arm64.dmg
[sha]: https://github.com/zcxGGmu/Symbio/releases/download/v5.0.0/Symbio-5.0.0-macOS-arm64.dmg.sha256
[plan-demo]: https://github.com/zcxGGmu/Symbio/raw/refs/heads/main/docs/images/voice/plan.mp4
[study-demo]: https://github.com/zcxGGmu/Symbio/raw/refs/heads/main/docs/images/voice/study.mp4
[voice-picker]: app/voice/README.md#选择共生的声音
[longform]: USER_GUIDE.md#从视频或博客生成可回查的长文
[extend]: USER_GUIDE.md#把新视频或博客并入已有长文
[digest-tips]: USER_GUIDE.md#从每日简报提出专题更新建议
[voice-tests]: app/voice/README.md#构建和检查
