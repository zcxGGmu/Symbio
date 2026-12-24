# 淋雨家与 Julian Goldie 的个人工作台对照研究

> 历史研究资料 · 当前共生 3.0 和淋雨家 Mac 版均使用 DSH 远程推理。下文的本地模型与离线起草记录仅描述旧版实验。实际配置以[用户指南](../USER_GUIDE.md)和[架构与验收](architecture-and-validation.md)为准。

2026-12-23 · 共生 · Symbio · Mac 与 DeepSeek Harness · 七个场景同等优先 · 本机存储及推理

## 01　两套系统怎样工作

**淋雨家先认领责任，Julian 先组织生产。** 打开一个半成品，淋雨家的工作台先让你找回这件事的负责人、原始证据和交接。Julian 的控制台先让你看到当前有哪些执行器、任务卡在哪、上次产出了什么。对七个领域同等重要、资料全部本地保存的你，两套思路可以同时用。

两人都把工作放到聊天窗口以外。工作台负责让状态可见，长期材料由你保留，反复做的事写成技能，上一轮的结果进入下一轮。真正的差异在于，一条信息如何跨过场景边界，以及谁有资格让它影响以后的工作。

| 比较点 | 淋雨家的个人工作台 | Julian Goldie 的 Agent OS | 对 共生 · Symbio 的取舍 |
|---|---|---|---|
| 开始工作 | 选择场景与项目，恢复身份、面板、交接 | 从目标、任务和运行中的 Agent 进入 | 首页同列七个领域，每个显示进度、下一动作与待决定项 |
| 划分职责 | 同一引擎可以服务不同场景，每项任务指定主责方 | 一个业务目标可串接多个执行器或一个执行器内的多个步骤 | 场景固定，执行器可替换，任务编号不变 |
| 共同知道什么 | 规则和项目索引共享，私有正文分开，按归属写入 | 共用 Obsidian 库，上层仍能保留每个机器人的独立历史 | 共享批准过的事实、公共资料及最少索引，不共享全部日记 |
| 交接方式 | 明确交付物、判据、收件人、路径和回执 | 同一源材料经技能加工，分发成多种产物，控制台记录状态 | 交接带编号和证据版本，接收者只能改自己的成果 |
| 怎样算完成 | 交付有证据，能回执，换会话仍能继续 | 查看产物、执行历史及反馈，再决定后续生产 | 分开记录已启动、有产物、已验收、观察到效果 |
| 怎样成长 | 纠错、场景经验、交接和归档分层 | 素材、笔记、技能和业务结果可重复利用 | 先提出候选经验，核对反例与结果，明确适用范围后再生效 |
| 出错的典型代价 | 分得过细会增加派单和维护，每个角色都要有人维护资料 | 共享过宽会让只在一处成立的判断进入别的任务，自动化扩大错误 | 控制共享内容，优先为重复且可验证的步骤自动化 |
| 能验证到哪 | 公开总纲、配置、历史示例可核对。现役个人资料与完整生产环境不公开 | 本人文章、演示和课程能核对设计及操作。会员版代码未审阅 | 下面的选型是设计判断，不能视为对两套私人系统的运行审计 |

### 为什么都讲“分层”，却不能逐层对应

淋雨家的六层区分**归属与生命周期**。L0 放全局规则，L1 放共享索引，L2 放角色及项目私有内容，L3 放高敏个人信息，L4 放可替换的运行环境，L5 存历史。它能回答“如果投资判断被推翻，谁可以更新，旧版在哪里”。[作者总纲](https://github.com/mashanglinyu/luanyujia-workbench/blob/main/总纲.md)也明确允许场景之间直接派单和回执，改动仍回到所属场景。

Julian 在[七层说明](https://juliangoldie.com/ai-agent-operating-system/)里按**工作如何变成产物**来拆。基础设施承载服务，记忆供给材料，模型推理，执行器操作工具，控制台显示进度，生产环节输出，反馈回到下一轮。另一个[记忆专题](https://juliangoldie.com/hermes-memory-os/)缩为模型、控制台、记忆三块，专门讨论跨工具复用与机器人独立历史。[v2 产品介绍](https://juliangoldie.com/agentic-os-v2/)则描述本地网页如何桥接已经安装的 CLI。三种叙述粒度不同，不能拿其中一张架构图当作全部功能验收单。

可用一个问题区分这两种设计。**如果今天把模型全部换掉，什么必须原样留下？** 共生 · Symbio 应保留目标、原始材料、任务版本、判断当时的依据、验收与失败记录。面板布局、临时对话和检索索引可以重建。能带着数据换引擎，是两套方法共同的长期价值。

### 同一条素材如何走完两条路线

假设你读到一个有关更换供应商成本的观点，想验证它、做一期视频，再判断这个主题有没有副业需求。以下是为你设计的例子，编号和结果均为示意。

1. **阅读 B17** 记录版本、页码、原文和自己的解释。给下游的摘要只写“换供应商时可能还有迁移和培训成本”，保留出处及待核实标记。
2. **投资 I08** 核对真实公司的公开资料，写下什么现象会推翻判断。只移交已公开、可引用的事实和截至日期。个人仓位、成本、私下判断继续留在投资区。
3. **视频 V12** 用 B17 和公开材料制作一份母稿。样片中“要是明年换了一家代理”若听不清，先记录这一句的修订和试听结果。这个局部问题不足以推导出所有视频都要放慢。
4. **平台版本** 由同一母稿派生 B 站的章节论证、抖音的单一冲突和小红书的检查清单。每个版本记录母稿版本、成片路径、字幕版本与审核结果。公开发布仍由你决定。
5. **副业 S03** 若有观众询价，只记录脱敏需求与真实报价反馈。播放量和付费意愿是两个独立观察。若 B17 的页码后来更正，标出受影响的 V12 和衍生稿，禁止静默改写过去结论。

这里第一、二步体现淋雨家的归属与交接，第三、四步借用 Julian [从一份转录稿衍生多站内容](https://juliangoldie.com/claude-seo-tool/)的方法。第五步加入你需要的商业验证。其他领域不必参与这个例子，也无需为自媒体提供素材。

## 02　GitHub 上谁最像谁

**同样的界面可以对应完全不同的记忆设计。** 下表按设计问题给出首选。每个选择都有替代方案，优先级指研究顺序，七个生活领域保持同级。

| 你想解决的问题 | 先看 | 再对照 | 能改变的决定 |
|---|---|---|---|
| 在 DSH 里做出接近淋雨家的工作台 | [我的工作台](https://github.com/lwyKunKun/Deepseek-Harness-My-Workbench) | [胡闹](https://github.com/jyhn-hunao/hunao-workbench) 与 [场景工作台](https://github.com/wisdomWindy/deepseek-harness-workbench) | 同一作品多个面板可以共享会话，跨领域切换要恢复各自的上下文 |
| 在 DSH 上接近 Julian 的控制台 | [LoopWithAI](https://github.com/loopwithai/LoopWithAI) | [Agentic OS](https://github.com/modimihir07/agentic-os) | 前者重点是更换执行器，后者重点是组织多种业务能力。都没有替你定义个人规则 |
| 想看完整桌面产品 | [Herald OS](https://github.com/iamlukethedev/Herald-OS) | [事务官座机](https://github.com/Qzzz00/manboo-workbench) | 看“今天接着做什么”和任务修订如何呈现，不必为首页更换底层引擎 |
| 定制真正属于自己的目标 | [LifeOS](https://github.com/danielmiessler/LifeOS) | [Atelier](https://github.com/mhxie/Atelier) | 目标决定什么值得做，证据决定什么值得记，个人口吻由你逐条确认 |
| 可撤回、能解释的个人判断 | [Personal Workstation](https://github.com/simmon-clap/personal-workstation) | [DMN](https://github.com/cloud0fly/dmn) | 一条判断允许失效。高敏内容按归属读取，跨场景靠明确交付 |
| 能长期改进的个人系统 | [Hermes Agent](https://github.com/NousResearch/hermes-agent) | [DSH Hermes Memory](https://github.com/isheng-eqi/dsh-hermes-memory) 与 [记忆评测](https://github.com/itseffi/agentic-os) | 将用户事实、项目进度和做事方法分开，分开检验它们是否改善下一次结果 |

### 两个经常让人误判的名称

- **淋雨家有两个不同的入口。** [工作台原仓](https://github.com/mashanglinyu/luanyujia-workbench)说明方法、纯外壳和历史示例，[成品仓](https://github.com/mashanglinyu/luanyujia-DSH)按条提供布局及资源。另有多份保留原文的派生仓库，不能把相似 README 当成多个独立产品的验证。
- **Julian 本人在[发布说明](https://juliangoldie.com/julian-goldie-agent-os-github/)里明确没有官方公开 GitHub 仓库。** [Herald OS](https://juliangoldie.com/herald-os/)是他评测的独立项目。[Agent OS Plus](https://github.com/scottnailon/agent-os-plus)是辅助安装说明。[TITO OS](https://github.com/abbassilotfi-ops/agent-os-command-center)自述基于会员资料，附有使用限制。名称相似、自称基于或被作者介绍，都不证明是其官方源码。

### 阅读源码后会改变的五个决定

1. **先分清场景和工作区。** 同一 DSH 工作区里有七个按钮，按工作区自动注入的插件仍可能给七个按钮同样的记忆。保留显式的场景过滤，并在检索前完成筛选。
2. **把“允许”绑定到一次具体操作。** 场景工作台的测试用错误场景和退役会话发起审批，还并发消费同一次许可。只有指定任务可以使用，过期后重新询问。共生 · Symbio 可以直接照这些情形设计测试。
3. **看到触发记录后继续核对产物。** 一个调度器可以写下任务已启动，却没有在该函数中完成任务。要取得真实文件、验证内容并产生回执后，首页才显示完成。
4. **中文要重新设计评测。** 一个开关记忆的 A/B 脚本从文件读取两份固定回答，用英文与数字提取词集合。纯中文期望可能变成空集合。应重新运行本地模型，检查引用、禁用信息和真实结果。
5. **演示数据绝不参与学习。** 自媒体插件的建议函数在缺少真实数据时可使用样例。共生 · Symbio 的练习数据应独立标记，统计、偏好和审批链都过滤。无真实观测时显示“暂无依据”。

## 03　把 共生 · Symbio 的个人定制落到数据上

**已经有的能力**包括任务版本、证据与验收、按场景取已批准且未过期的经验、手写摘要移交和首页复查日。当前用本机 DeepSeek Harness 单次起草，模型在本机运行。这个调用方式没有自动加载下面这些 DSH Web 插件。本次仅做研究。

**建议增加的最小结构**如下。让模型随时能回答“为什么上一次这样决定”，先不引入第二个运行时。

| 对象 | 最少保存哪些信息 | 谁能修改 |
|---|---|---|
| 领域目标 | 期望变化、可见证据、不做什么、复查日 | 你确认后生效。享受、记录和减少遗忘都可以是目标 |
| 判断 | 所属场景、结论、来源及版本、成立条件、反证、可信程度、失效原因 | 所属场景提议改变，保留被替代版及修正人 |
| 交接单 | 发送与接收场景、摘要、可见来源、允许用途、来源版本、是否需要回执 | 发件人决定交付范围，收件人只回执。跨域不据此取得原件访问权 |
| 产物 | 任务编号、版本、来源清单、本地相对路径、人工验收、各平台变体 | 生成新版本，保留旧版。来源更正时标记待复核 |
| 经验候选 | 来源任务、改前改后、确认结果、适用领域、例外、生效与撤回时间 | 助手只能提议，用户批准、纠正或撤回 |

### 七个同级场景各自积累什么

| 领域 | 反复使用的最小记录 | 建议对照的项目 | 怎样判断用得更好 |
|---|---|---|---|
| 个人复盘 | 事实、解释、下周小实验、实际结果 | 成长工作台、Atelier | 下周能找回上周承诺和反例。同一次坏心情不会被固化为性格 |
| 书籍阅读 | 版本与定位、原文、转述、反例、回忆问题 | 文献工作台、Linkc OS | 切换版本不会套用旧页码。隔周能用自己的话解释并回到原文 |
| 投资体系 | 截至日期、依据、假设、失效条件、后验记录 | Personal Workstation、DSH Finance | 当时判断可重建，后来的数据单列。没有价格来源时不补数字，不代下单 |
| 视频制作 | 选题、证据、母稿、试听、画面、定稿、封面字幕、各端稿、反馈 | 自媒体工作台、事务官座机 | 直接定位最后一次验收的完整成片，样片不会充当终稿。不同平台统计窗口可核对 |
| 传统岗位转行 | 真实岗位编号、通勤班次、薪酬口径、证书、经历证据、面试反馈 | Career OS、成长工作台 | 一家公司有两个岗位时不会串要求，区分不可接受的硬条件与可补能力 |
| 影视收藏 | 作品与季集 ID、版本、字幕、想看与已看、观感 | Film Hunter、DSH Worktable | 同名重拍片不误合并，同一集不同剪辑版能并存。兴趣无需转成产出指标 |
| 副业雷达 | 独立需求方、现用替代、询价与付费证据、试验成本及停止条件 | Demand Validator、Demand Radar | 十条转载归为一个来源，询价与成交分开。能说清为什么停止追这个机会 |

### 三步改造及验收标准

1. **先补判断和纠错。** 七个领域各放一条有效证据和一条反例。推翻结论后，新任务不继续引用旧判断，旧任务仍可看到当时的证据。审批失效与撤回都要留下日期。
2. **再补跨场景交付。** 给七个领域各放一段独有的虚构标记。逐一切换，检查本轮真正发给模型的文本、检索结果和导出。七个场景指向另外六个场景共有 42 个有方向的组合，未授权内容应零命中。批准一张摘要后，仅目标场景出现该摘要。移交被撤销后停止后续引用，并标出已接收的副本供人工处理。
3. **最后验证经验真的有用。** 每个领域准备成功、误用、过期三个案例，共 21 例。用同一模型与材料，开关记忆各生成一次，共 42 份新结果。隐去组别后比对引用准确性、重复错误、无关信息和人工返工。先处理泄漏、编造来源或未经许可的动作，再考虑是否要接多引擎。这里是验收方案，尚未执行这一组对照试验。

**本地的边界。** 在本地保存文件、在本地完成推理、只访问本机资源是三个可分开验证的条件。延续你的现有选择，个人原文与推理留在本机。行情、影片元数据、平台反馈和需求样本先由本地文件导入。若未来引入外部来源，应先核对查询里带了什么、模型端点、同步与日志路径。工作区过滤也不能单独充当操作系统级文件隔离。

## 04　34 个项目与源码索引

按用途分组。项目名进入 GitHub，文件名对应所查提交。每张卡分别说明已见机制、对 共生 · Symbio 的建议与使用限制。

### 场景工作台

#### 01　淋雨家原仓 · 方法与历史外壳

[mashanglinyu/luanyujia-workbench](https://github.com/mashanglinyu/luanyujia-workbench)　·　许可提示 MIT　·　628101f9b

把规则、台账、各场景私有内容、高敏资料、运行环境及归档划开。复盘示例把文件预览、材料目录和固定对话放在同一屏。

- **借鉴**　任务卡加上负责人、判据、交付位置、回执。只让负责场景更新自己的交接。
- **限制**　公开代码是 2026 年 10 月快照，四个示例。配置中有 Windows 路径和在线网页，不能用来证明当前私人版离线。
- **核对位置**　[总纲.md · L16](https://github.com/mashanglinyu/luanyujia-workbench/blob/628101f9bcc4a6b098815a648c58b4ea13cbeede/%E6%80%BB%E7%BA%B2.md#L16) · [06-场景实例/self-review.json](https://github.com/mashanglinyu/luanyujia-workbench/blob/628101f9bcc4a6b098815a648c58b4ea13cbeede/06-%E5%9C%BA%E6%99%AF%E5%AE%9E%E4%BE%8B/self-review.json) · [10-源码/会话与切换/sessions.mjs](https://github.com/mashanglinyu/luanyujia-workbench/blob/628101f9bcc4a6b098815a648c58b4ea13cbeede/10-%E6%BA%90%E7%A0%81/%E4%BC%9A%E8%AF%9D%E4%B8%8E%E5%88%87%E6%8D%A2/sessions.mjs)

#### 02　我的工作台 · DSH Web 插件

[lwyKunKun/Deepseek-Harness-My-Workbench](https://github.com/lwyKunKun/Deepseek-Harness-My-Workbench)　·　许可提示 许可未确认　·　9540b3e05

作者明示参考淋雨家。侧栏进角色树，注册时准备记忆和常驻会话。派单与公告分开，设有投递、回执、超时和结束状态。

- **借鉴**　最接近淋雨家的产品结构。为 共生 · Symbio 设计交接字段与状态转换，跨场景只交摘要。
- **限制**　启动入口要找到完整后端目录。写权规则含提示与日志审计，不能据此认定有系统级隔离。未见明确许可，且缺乏本机兼容实测。
- **核对位置**　[backend/lib/dispatch.mjs](https://github.com/lwyKunKun/Deepseek-Harness-My-Workbench/blob/9540b3e05576edcdf6b3da1be37f7f06b90b8ae4/backend/lib/dispatch.mjs) · [backend/lib/authority.mjs](https://github.com/lwyKunKun/Deepseek-Harness-My-Workbench/blob/9540b3e05576edcdf6b3da1be37f7f06b90b8ae4/backend/lib/authority.mjs) · [backend/lib/memory.mjs · L41](https://github.com/lwyKunKun/Deepseek-Harness-My-Workbench/blob/9540b3e05576edcdf6b3da1be37f7f06b90b8ae4/backend/lib/memory.mjs#L41) · [backend/index.js · L39](https://github.com/lwyKunKun/Deepseek-Harness-My-Workbench/blob/9540b3e05576edcdf6b3da1be37f7f06b90b8ae4/backend/index.js#L39)

#### 03　Personal Workstation · DSH 桌面插件

[simmon-clap/personal-workstation](https://github.com/simmon-clap/personal-workstation)　·　许可提示 MIT　·　f4a3f5a4f

项目、任务、材料、判断与事件能放在同一上下文。测试要求判断有出处、适用条件及状态，推翻时保留原因与时间。

- **借鉴**　最值得优先迁移的数据结构。给投资假说、选题结论、转行判断和副业机会使用同一套证据字段。
- **限制**　统一存储与可撤销设计不能自动保证七个场景隔离。应在检索时加上场景和授权范围，保留原判断。
- **核对位置**　[test/judgment-validation.test.mjs · L1](https://github.com/simmon-clap/personal-workstation/blob/f4a3f5a4f0159f734a2ff3de63bdedde29845c6a/test/judgment-validation.test.mjs#L1) · [src/context-assembler.mjs · L60](https://github.com/simmon-clap/personal-workstation/blob/f4a3f5a4f0159f734a2ff3de63bdedde29845c6a/src/context-assembler.mjs#L60) · [test/undo-restore.test.mjs](https://github.com/simmon-clap/personal-workstation/blob/f4a3f5a4f0159f734a2ff3de63bdedde29845c6a/test/undo-restore.test.mjs)

#### 04　场景工作台 · Windows 桌面

[wisdomWindy/deepseek-harness-workbench](https://github.com/wisdomWindy/deepseek-harness-workbench)　·　许可提示 MIT　·　b555e2dd1

每个场景单独保存身份、会话、草稿和目录授权。审批测试覆盖错误场景、旧会话、并发确认及过期。

- **借鉴**　最适合用作权限测试样本。给一次授权绑定场景、会话、任务与期限，切换后重新核验。
- **限制**　Windows x64、Tauri、Rust、SQLite，开发依赖 Windows 工具链。Mac 上适合参考测试设计。
- **核对位置**　[src-tauri/src/confirmations.rs · L3](https://github.com/wisdomWindy/deepseek-harness-workbench/blob/b555e2dd1e04dd2a22338de45ffb595d24a39277e4112cbcffc4116461a3bc01/src-tauri/src/confirmations.rs#L3) · [src-tauri/src/workspace.rs · L234](https://github.com/wisdomWindy/deepseek-harness-workbench/blob/b555e2dd1e04dd2a22338de45ffb595d24a39277e4112cbcffc4116461a3bc01/src-tauri/src/workspace.rs#L234) · [runtime/bridge.test.mjs](https://github.com/wisdomWindy/deepseek-harness-workbench/blob/b555e2dd1e04dd2a22338de45ffb595d24a39277e4112cbcffc4116461a3bc01/runtime/bridge.test.mjs)

#### 05　胡闹的工作台 · Electron 与 DSH

[jyhn-hunao/hunao-workbench](https://github.com/jyhn-hunao/hunao-workbench)　·　许可提示 MIT　·　ca412ade4

README 描述九个工作面，一个持续身份。多个聊天面板绑定同一主会话，脚本负责整体换绑和出错回退。另有按场景落盘的文件记忆。

- **借鉴**　适合让视频脚本、封面、配音三个面板跟随同一作品。七个生活领域继续分开。
- **限制**　一个主会话会带入刚刚讨论的上下文。文件分目录并不能阻断这一点。发行说明偏 Windows，维护者还维护自己的引擎分支。
- **核对位置**　[12-源码照搬/外壳/scripts/main-session-bind.mjs](https://github.com/jyhn-hunao/hunao-workbench/blob/ca412ade4866b64bcdc4eff0702b856e7f632d85/12-%E6%BA%90%E7%A0%81%E7%85%A7%E6%90%AC/%E5%A4%96%E5%A3%B3/scripts/main-session-bind.mjs) · [12-源码照搬/外壳/main-session.js](https://github.com/jyhn-hunao/hunao-workbench/blob/ca412ade4866b64bcdc4eff0702b856e7f632d85/12-%E6%BA%90%E7%A0%81%E7%85%A7%E6%90%AC/%E5%A4%96%E5%A3%B3/main-session.js) · [12-源码照搬/外壳/memory-metabolism.js](https://github.com/jyhn-hunao/hunao-workbench/blob/ca412ade4866b64bcdc4eff0702b856e7f632d85/12-%E6%BA%90%E7%A0%81%E7%85%A7%E6%90%AC/%E5%A4%96%E5%A3%B3/memory-metabolism.js)

#### 06　事务官座机 · Mac 与 DSH

[Qzzz00/manboo-workbench](https://github.com/Qzzz00/manboo-workbench)　·　许可提示 Apache-2.0（说明）　·　7d62160f7

把选题、会议、任务修订及执行通道做成持续的工作。调度前区分可用的命令行、应用窗口和协议适配器，任务有日志。

- **借鉴**　真实个人深度定制案例。学它如何保留每次选题改动的原因、进度和下一步。
- **限制**　Apple Silicon 定向内测，开发依赖锁在 DSH 0.1.7-rc.2，涉及语音和设备连接。当前 0.3 系列不宜照装。
- **核对位置**　[workbench-plugin/src/server/topicRun.ts](https://github.com/Qzzz00/manboo-workbench/blob/7d62160f7e4cade9969d6480eab45410e63fa08c/workbench-plugin/src/server/topicRun.ts) · [workbench-plugin/src/server/engine/registry.ts](https://github.com/Qzzz00/manboo-workbench/blob/7d62160f7e4cade9969d6480eab45410e63fa08c/workbench-plugin/src/server/engine/registry.ts) · [workbench-plugin/src/server/jobLog.ts](https://github.com/Qzzz00/manboo-workbench/blob/7d62160f7e4cade9969d6480eab45410e63fa08c/workbench-plugin/src/server/jobLog.ts)

#### 07　DSH Worktable · DSH 面板插件

[Aisland-SJL/dsh-worktable](https://github.com/Aisland-SJL/dsh-worktable)　·　许可提示 MIT　·　20f98f439

把项目文件夹、会话和可停靠窗口绑定，可在控制台观察多个项目。按布局保留分屏尺寸，处理会话切换。

- **借鉴**　适合读书时并排看书摘和笔记，视频时并排看字幕、试听记录与成片。
- **限制**　0.6.5 说明覆盖 DSH 0.3 系列，验证范围主要是 Windows。更新检查会请求 GitHub。布局隔离不承担记忆隔离。
- **核对位置**　[01_content/src/client/split.tsx · L27](https://github.com/Aisland-SJL/dsh-worktable/blob/20f98f43935019fee2ac59564b31169f070da2cf/01_content/src/client/split.tsx#L27) · [01_content/src/client/sessionCompat.ts · L115](https://github.com/Aisland-SJL/dsh-worktable/blob/20f98f43935019fee2ac59564b31169f070da2cf/01_content/src/client/sessionCompat.ts#L115) · [01_content/src/client/updateCheck.ts · L95](https://github.com/Aisland-SJL/dsh-worktable/blob/20f98f43935019fee2ac59564b31169f070da2cf/01_content/src/client/updateCheck.ts#L95)

#### 08　DSH 个人工作台 · DSH Web 插件

[Dely0/dsh-personal-workbench](https://github.com/Dely0/dsh-personal-workbench)　·　许可提示 MIT　·　884e6b231

日历、层级任务、AI 澄清和复盘相连。复盘确认后可按经验逐条写入，带任务来源，重复操作按复盘编号与序号去重。

- **借鉴**　为 共生 · Symbio 加一个待复查视图。确认同一条读书心得或复盘，不能多出两条记忆。
- **限制**　可选团队记忆有队列和上传机制。private 是可见范围，离线还须另查同步设置。只借本机复盘部分。
- **核对位置**　[src/review-memory.ts · L10](https://github.com/Dely0/dsh-personal-workbench/blob/884e6b231e8c2c38cb67a5393a44282269006a4b/src/review-memory.ts#L10) · [src/client/aiSessionReuse.ts](https://github.com/Dely0/dsh-personal-workbench/blob/884e6b231e8c2c38cb67a5393a44282269006a4b/src/client/aiSessionReuse.ts) · [src/reminder/scheduler.ts](https://github.com/Dely0/dsh-personal-workbench/blob/884e6b231e8c2c38cb67a5393a44282269006a4b/src/reminder/scheduler.ts)

#### 09　淋雨家的 DSH 成品仓 · 布局与资源集合

[mashanglinyu/luanyujia-DSH](https://github.com/mashanglinyu/luanyujia-DSH)　·　许可提示 MIT　·　3df1562e7

同一作者另有可分别取用的场景、主题、技能与插件。目录索引与预览加 AI 面板布局能单独检查。

- **借鉴**　挑读书与视频最常用的布局，再替换成本地预览。
- **限制**　一些布局依赖外壳预先注册面板类型。单独的布局 JSON 不包含记忆和执行器。
- **核对位置**　[index.json · L31](https://github.com/mashanglinyu/luanyujia-DSH/blob/3df1562e7614c8c47d8d9473cd67213f7d7b6e05/index.json#L31) · [场景/layout-preview-ai/src/layout-preview-ai.json](https://github.com/mashanglinyu/luanyujia-DSH/blob/3df1562e7614c8c47d8d9473cd67213f7d7b6e05/%E5%9C%BA%E6%99%AF/layout-preview-ai/src/layout-preview-ai.json)

#### 10　DSHOME · DSH 预览插件

[furinko/DSHOME-Plugin](https://github.com/furinko/DSHOME-Plugin)　·　许可提示 MIT（说明）　·　83024296e

版本记录提到参考淋雨家的文件和预览分工。按会话保留工作面，处理文件、预览、模块的拖放位置。

- **借鉴**　区分把文件放入自己看的预览区和明确交给 AI 的附件区。
- **限制**　仅按 README 评估。部分条目为预览候选，宿主版本有要求，不据此判断实际装载成功。
- **核对位置**　[README.md · L32](https://github.com/furinko/DSHOME-Plugin/blob/83024296e8b20eb07679c8d2ec942125c5fe0712/README.md#L32)

### 多引擎调度

#### 11　Agentic OS · 独立控制台

[modimihir07/agentic-os](https://github.com/modimihir07/agentic-os)　·　许可提示 MIT　·　e8be8d2e3

作者主动与 Julian 的方案比较。聚合多种 CLI、技能、日程与成本，文件经 SQLite FTS5 建索引，任务有定时定义。

- **借鉴**　最接近 Julian 的独立结构样本。学统一任务清单、运行状态、费用与产物回链。
- **限制**　抽查 scheduler.py 的 run_skill 只见写审计、发启动事件并返回 triggered。要沿下游查到真实产物，不能以触发当成功。默认示例也涉及外部服务。
- **核对位置**　[scheduler/scheduler.py · L78](https://github.com/modimihir07/agentic-os/blob/e8be8d2e3866ab50bbe2f50a333cef15dbe84ccd/scheduler/scheduler.py#L78) · [brain/memory_search.py · L28](https://github.com/modimihir07/agentic-os/blob/e8be8d2e3866ab50bbe2f50a333cef15dbe84ccd/brain/memory_search.py#L28) · [scheduler/jobs/memory-consolidation-job.json](https://github.com/modimihir07/agentic-os/blob/e8be8d2e3866ab50bbe2f50a333cef15dbe84ccd/scheduler/jobs/memory-consolidation-job.json)

#### 12　LoopWithAI · DSH 多运行时

[loopwithai/LoopWithAI](https://github.com/loopwithai/LoopWithAI)　·　许可提示 作者说明尚未选定许可　·　8754489a3

DSH 上把 Pi、Codex、Claude Code 与原生 DeepSeek 循环放入同一 Web 界面，以运行时选择器切换，保留各自的工具和认证。

- **借鉴**　最接近 Julian 且延续 DSH 的技术路线。先定统一任务与结果格式，将来再接第二个运行时。
- **限制**　定位偏编程。Node 24 起，默认 Pi。界面在本机不等于推理离线，不同引擎的权限和会话也不会自动相同。
- **核对位置**　[packages/agent-loop-selector/src/index.ts](https://github.com/loopwithai/LoopWithAI/blob/8754489a31d3d4cc3e0e56f499e7bd2f5a03ae83/packages/agent-loop-selector/src/index.ts) · [package.json](https://github.com/loopwithai/LoopWithAI/blob/8754489a31d3d4cc3e0e56f499e7bd2f5a03ae83/package.json) · [README.md](https://github.com/loopwithai/LoopWithAI/blob/8754489a31d3d4cc3e0e56f499e7bd2f5a03ae83/README.md)

#### 13　Herald OS · Hermes 桌面

[iamlukethedev/Herald-OS](https://github.com/iamlukethedev/Herald-OS)　·　许可提示 MIT　·　d116ceaef

Julian 亲测并列为可替代产品。续做建议的快照模块组合近期文件、活跃项目和运行应用的元数据，支持排除目录。

- **借鉴**　最值得参考的开机首页。共生 · Symbio 可仅从任务更新时间、卡点与复查日生成续做建议。
- **限制**　独立项目，主要围绕 Hermes。Mac 应用与整套系统镜像要分清。即使只读文件名也可能暴露隐私，不建议扫整台电脑。
- **核对位置**　[apps/desktop/electron/context/snapshot.ts · L12](https://github.com/iamlukethedev/Herald-OS/blob/d116ceaefdb6985a10a5d31d50e385fa8972b038/apps/desktop/electron/context/snapshot.ts#L12) · [apps/desktop/electron/backend/session-env.ts](https://github.com/iamlukethedev/Herald-OS/blob/d116ceaefdb6985a10a5d31d50e385fa8972b038/apps/desktop/electron/backend/session-env.ts)

#### 14　Hermes Agent · 运行时与技能

[NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent)　·　许可提示 MIT，另见附注　·　c080d3496

持久记忆与可复用技能分开。技能使用记录独立于正文，另有写入、删除和来源保护。

- **借鉴**　区分我是谁、某个项目发生过什么、下次怎么做。做过很多次的步骤才值得提议为技能。
- **限制**　更换执行器成本较高。只研究技能生命周期，生成新技能须先看改动和失败样本。
- **核对位置**　[tools/skill_usage.py](https://github.com/NousResearch/hermes-agent/blob/c080d3496615cbee89c848b52b0157eb52354ed4/tools/skill_usage.py) · [tools/skill_manager_guards.py](https://github.com/NousResearch/hermes-agent/blob/c080d3496615cbee89c848b52b0157eb52354ed4/tools/skill_manager_guards.py) · [tools/memory_tool_store.py](https://github.com/NousResearch/hermes-agent/blob/c080d3496615cbee89c848b52b0157eb52354ed4/tools/memory_tool_store.py)

#### 15　joelclaw · 个人工程实践

[joelhooks/joelclaw](https://github.com/joelhooks/joelclaw)　·　许可提示 许可未确认　·　873f3cd18

个人系统的工程演化有真实决策文档。召回适配器合并不同来源，退役测试单列审查与观测。

- **借鉴**　每次更换记忆策略都保留旧版测试问题，记录哪条经验真正被召回。
- **限制**　属于复杂个人基础设施，阅读成本高，缺少直接替换 DSH 的必要。
- **核对位置**　[packages/cli/src/capabilities/adapters/flowing-memory-recall.ts](https://github.com/joelhooks/joelclaw/blob/873f3cd185fa0473c5dedf670e6b1a45747de13a/packages/cli/src/capabilities/adapters/flowing-memory-recall.ts) · [packages/cli/src/commands/memory-retirement.test.ts](https://github.com/joelhooks/joelclaw/blob/873f3cd185fa0473c5dedf670e6b1a45747de13a/packages/cli/src/commands/memory-retirement.test.ts)

### 个人目标与知识

#### 16　LifeOS · 原 PAI · 个人目标系统

[danielmiessler/LifeOS](https://github.com/danielmiessler/LifeOS)　·　许可提示 MIT　·　b0f3e2457

旧 Personal_AI_Infrastructure 地址已跳转。TELOS 将问题、目标、策略、阻碍和项目连接，允许追问一个项目究竟服务什么。

- **借鉴**　最适合七个领域平权。每个领域写一个希望的变化、一项可见证据、一条暂不投入的边界。影视享受本身可以是目的。
- **限制**　作者说明 Claude Code 与 macOS 路径最完整。只取目标模型，避免将整套服务与配置放进当前 DSH。
- **核对位置**　[LifeOS/install/LIFEOS/DOCUMENTATION/Telos/TelosLinks.md · L9](https://github.com/danielmiessler/LifeOS/blob/b0f3e2457e94c15e747c1f5bc0167ee46e916c66/LifeOS/install/LIFEOS/DOCUMENTATION/Telos/TelosLinks.md#L9) · [LifeOS/install/LIFEOS/PULSE/Observability/src/app/telos/_v7/summary.ts](https://github.com/danielmiessler/LifeOS/blob/b0f3e2457e94c15e747c1f5bc0167ee46e916c66/LifeOS/install/LIFEOS/PULSE/Observability/src/app/telos/_v7/summary.ts) · [LifeOS/install/USER/TELOS/BOOKS.md](https://github.com/danielmiessler/LifeOS/blob/b0f3e2457e94c15e747c1f5bc0167ee46e916c66/LifeOS/install/USER/TELOS/BOOKS.md)

#### 17　Atelier · 个人思考与创作

[mhxie/Atelier](https://github.com/mhxie/Atelier)　·　许可提示 MIT　·　eefa428a7

将 Markdown 资料库与程序分开，保留观点依据及私人决策，自动维护有按范围隔离失败的脚本。

- **借鉴**　把作者原话、自己的理解、助手建议分栏。维护程序如果反复出错，只暂停相关部分。
- **限制**　文档允许普通笔记和部分原文进入云模型，专门限制 secure。你的版本所有私人文本都要留在本机。
- **核对位置**　[scripts/autoevo_quarantine.py · L15](https://github.com/mhxie/Atelier/blob/eefa428a7ba5b83e217d3a6ed407e808f5bb1414/scripts/autoevo_quarantine.py#L15) · [scripts/privacy_check.py](https://github.com/mhxie/Atelier/blob/eefa428a7ba5b83e217d3a6ed407e808f5bb1414/scripts/privacy_check.py) · [.agents/skills/autoevo-review/SKILL.md](https://github.com/mhxie/Atelier/blob/eefa428a7ba5b83e217d3a6ed407e808f5bb1414/.agents/skills/autoevo-review/SKILL.md)

#### 18　Linkc OS · 中文 Wiki 模板

[noonsleeping/linkc-os](https://github.com/noonsleeping/linkc-os)　·　许可提示 MIT　·　bae27a2d7

输入保留原件，AI 整理到可重写的主题页。复盘读取近期活动，演化流程提出结构调整。

- **借鉴**　适合把十本书里互相冲突的观点汇到一张专题页，保留原书位置与不同时间的版本。
- **限制**　交付重点是目录和技能指令。规则是否真的阻止改原文，取决于执行器、权限及版本管理。
- **核对位置**　[.claude/skills/linkc-compile/SKILL.md · L22](https://github.com/noonsleeping/linkc-os/blob/bae27a2d7b4feaf04129b6faf25062c9d25ff355/.claude/skills/linkc-compile/SKILL.md#L22) · [.claude/skills/reflect/SKILL.md](https://github.com/noonsleeping/linkc-os/blob/bae27a2d7b4feaf04129b6faf25062c9d25ff355/.claude/skills/reflect/SKILL.md) · [.claude/skills/evolve/SKILL.md](https://github.com/noonsleeping/linkc-os/blob/bae27a2d7b4feaf04129b6faf25062c9d25ff355/.claude/skills/evolve/SKILL.md)

#### 19　个人工作台 · Qiang-Z · 独立本地应用

[Qiang-Z/personal-workbench](https://github.com/Qiang-Z/personal-workbench)　·　许可提示 许可未确认　·　32bd3607f

把长期方向、项目、行动及本机 Obsidian 串联。Companion 负责捕获分类和库内检索。

- **借鉴**　首页可以提示七个领域各自有哪条未收尾的承诺。灵感先保留原文，确认后再转成任务。
- **限制**　AI 为可选功能，默认配置说明用 DeepSeek 接口分析。若采用其交互，需要改推理通道。
- **核对位置**　[companion/src/capture-classifier.mjs](https://github.com/Qiang-Z/personal-workbench/blob/32bd3607f9361caf6a11fe81f8ce22f56dd42d07/companion/src/capture-classifier.mjs) · [companion/src/obsidian-vault.mjs](https://github.com/Qiang-Z/personal-workbench/blob/32bd3607f9361caf6a11fe81f8ce22f56dd42d07/companion/src/obsidian-vault.mjs)

#### 20　Keystone · Mac 私人助手

[phillthereal/keystone](https://github.com/phillthereal/keystone)　·　许可提示 许可待核　·　08ffb55b8

公开路由设计会依次利用已存数据、本地模型和外部模型。文档描述审批队列及利用错误样本改进路由。

- **借鉴**　先查已确认事实，再用本地模型。低置信度时展示为什么无法回答，请人补证据。
- **限制**　此项仅查设计与说明。其云端升级路线与全本地目标冲突。保留人工复核，删除云端回退。
- **核对位置**　[docs/ROUTING-DESIGN.md](https://github.com/phillthereal/keystone/blob/08ffb55b8091501c0a836953c343e031a6dd515e/docs/ROUTING-DESIGN.md) · [README.md · L57](https://github.com/phillthereal/keystone/blob/08ffb55b8091501c0a836953c343e031a6dd515e/README.md#L57)

### 记忆与协作

#### 21　DMN · DSH 消息网络

[cloud0fly/dmn](https://github.com/cloud0fly/dmn)　·　许可提示 MIT　·　efe598ef3

宿主绑定节点，消息经过持久队列。记忆有所属节点、来源、版本、冲突与去重字段，消息和记忆分别处理。

- **借鉴**　最重要的跨场景设计。读书可以给视频交一张摘记，视频只能回执或要求补充，无法借消息取得整库写权。
- **限制**　它以模型节点为边界。共生 · Symbio 一个模型处理七个场景，需要显式绑定场景编号再检验。
- **核对位置**　[src/gateway.ts · L16](https://github.com/cloud0fly/dmn/blob/efe598ef3a2f21860f7cee342899195362082375/src/gateway.ts#L16) · [sql/004_memory.sql · L1](https://github.com/cloud0fly/dmn/blob/efe598ef3a2f21860f7cee342899195362082375/sql/004_memory.sql#L1) · [src/memory.ts](https://github.com/cloud0fly/dmn/blob/efe598ef3a2f21860f7cee342899195362082375/src/memory.ts)

#### 22　DSH Hermes Memory · DSH 记忆插件

[isheng-eqi/dsh-hermes-memory](https://github.com/isheng-eqi/dsh-hermes-memory)　·　许可提示 MIT　·　f7e95a764

将用户事实和助手笔记分为两库。会话开始时冻结注入内容，实际由 DSH 的 JSON 存储持久化。

- **借鉴**　同一次投资研究从开始到结束沿用同一版口径，新规则下次生效。
- **限制**　双库不自带七个场景的业务分区。静态包默认启用后台复盘，首次确认后会额外请求模型。需单查模型端点。
- **核对位置**　[lib/index.js · L3](https://github.com/isheng-eqi/dsh-hermes-memory/blob/f7e95a764f00ba3bac361953f345e7ba09fff2fd/lib/index.js#L3) · [lib/review.js · L166](https://github.com/isheng-eqi/dsh-hermes-memory/blob/f7e95a764f00ba3bac361953f345e7ba09fff2fd/lib/review.js#L166) · [lib/core.js](https://github.com/isheng-eqi/dsh-hermes-memory/blob/f7e95a764f00ba3bac361953f345e7ba09fff2fd/lib/core.js)

#### 23　Workspace Memories · DSH 记忆插件

[lengfengng-tech/dsh-workspace-memories](https://github.com/lengfengng-tech/dsh-workspace-memories)　·　许可提示 MIT（说明）　·　3c4635ccc

按工作区区分记忆，先注入全局偏好再加工作区内容，提供保存工具和管理面板。

- **借鉴**　借用全局偏好与本地工作区两层。全局只放确实通用的习惯，如中文与日期格式。
- **限制**　当前 共生 · Symbio 共用一个工作区。直接安装不会得到七份记忆，必须再以场景分区。工具写全局也要人工批准。
- **核对位置**　[index.js · L18](https://github.com/lengfengng-tech/dsh-workspace-memories/blob/3c4635cccb22cd33f998d4815cba59a0c67de9a3/index.js#L18)

#### 24　Memory Evolve · DSH 记忆与技能

[csyangwen/dsh-memory-evolve](https://github.com/csyangwen/dsh-memory-evolve)　·　许可提示 MIT　·　44b6b3eb6

多轨记忆可附分支范围，回合内有审查提示，另有合并和整理技能。

- **借鉴**　优先学如何发现近似重复、失效及冲突。把每次清理变成可比较的改动清单。
- **限制**　包含会话协作与通信等扩展，权限面较宽。Git 分支的语义不适合直接表示个人生活领域。
- **核对位置**　[lib/review.js · L11](https://github.com/csyangwen/dsh-memory-evolve/blob/44b6b3eb65a1d50ceba0afb2c13acdd4a8b81423/lib/review.js#L11) · [lib/store.js · L85](https://github.com/csyangwen/dsh-memory-evolve/blob/44b6b3eb65a1d50ceba0afb2c13acdd4a8b81423/lib/store.js#L85) · [skills/memory-consolidate/SKILL.md](https://github.com/csyangwen/dsh-memory-evolve/blob/44b6b3eb65a1d50ceba0afb2c13acdd4a8b81423/skills/memory-consolidate/SKILL.md)

#### 25　DSH Identity · DSH 身份插件

[Anarrogantcat/dsh-identity](https://github.com/Anarrogantcat/dsh-identity)　·　许可提示 MIT（包声明）　·　b14300f88

区分暂定特质和已稳定特质，保留证据、确认与晋升记录，注入时控制长度。

- **借鉴**　一次修改只适用当前任务，多次独立纠正后再提议成为偏好。你可以否定这一推断。
- **限制**　项目有陪伴和社交身份目标，并以 DSH 0.2.x 为环境。只借证据机制，避免推断用户性格及跨域传播。
- **核对位置**　[lib/traits.js · L117](https://github.com/Anarrogantcat/dsh-identity/blob/b14300f88e9100fa9baca1cf2a873c846c59da92/lib/traits.js#L117) · [index.js · L237](https://github.com/Anarrogantcat/dsh-identity/blob/b14300f88e9100fa9baca1cf2a873c846c59da92/index.js#L237)

#### 26　Agentic OS · itseffi · 流程与评测模板

[itseffi/agentic-os](https://github.com/itseffi/agentic-os)　·　许可提示 MIT　·　e54d0acfa

提供决策日志、任务路由及记忆开关对比。评测脚本从案例读取两份预存答案，按词集合判定覆盖。

- **借鉴**　拿一批相同输入，在本地分别开关记忆生成真实回答，盲看是否少犯旧错。
- **限制**　与 Julian 及另一同名仓库独立。原脚本只提取英文与数字，纯中文目标可能被误判为通过。不可原样用作中文效果证明。
- **核对位置**　[scripts/run_memory_impact_evals.py · L18](https://github.com/itseffi/agentic-os/blob/e54d0acfa6e8e61ac9085e7f69fbc10018050c93/scripts/run_memory_impact_evals.py#L18) · [scripts/run_memory_impact_evals.py · L44](https://github.com/itseffi/agentic-os/blob/e54d0acfa6e8e61ac9085e7f69fbc10018050c93/scripts/run_memory_impact_evals.py#L44) · [.agents/skills/decision-journal/SKILL.md](https://github.com/itseffi/agentic-os/blob/e54d0acfa6e8e61ac9085e7f69fbc10018050c93/.agents/skills/decision-journal/SKILL.md)

### 七场景专项

#### 27　成长工作台 · 复盘与转行 · DSH

[mingdui/dsh-growth-workbench](https://github.com/mingdui/dsh-growth-workbench)　·　许可提示 MIT　·　65cf37dbe

画像、能力模型、90 天计划、当日任务和考核相连。验证代码把完成率、证据质量、作品达标与知识考核拆开。

- **借鉴**　把准备转行改为本周完成一份可核验作品。复盘既看做了什么，也看是否已满足标准。
- **限制**　自带能力锚点由作者标为草稿。用真实岗位说明和面试反馈另建传统岗位标准。
- **核对位置**　[validate.mjs · L407](https://github.com/mingdui/dsh-growth-workbench/blob/65cf37dbe7f37588632ece08989395a6e72eaa6a/validate.mjs#L407) · [store.mjs · L8](https://github.com/mingdui/dsh-growth-workbench/blob/65cf37dbe7f37588632ece08989395a6e72eaa6a/store.mjs#L8)

#### 28　文献工作台 · 书籍阅读 · DSH

[Memerybeauty/dsh-litkb](https://github.com/Memerybeauty/dsh-litkb)　·　许可提示 许可未确认　·　9cb85ad90

按论文与证据编号限制可用引用，越界引用可回退到确定性文本。支持导出 Obsidian 库。

- **借鉴**　改成书籍版本、章节、页码或电子定位、原文与个人解释。找不到原文就明确留空。
- **限制**　论文工具更擅长结构化引用。编号合规仍需人工核对原文是否真的支持结论。未确认许可。
- **核对位置**　[lib/review.js · L8](https://github.com/Memerybeauty/dsh-litkb/blob/9cb85ad900956f9f0d2bbf7413e8b50b9ed51b28/lib/review.js#L8) · [prompts/theme-review.v1.md · L11](https://github.com/Memerybeauty/dsh-litkb/blob/9cb85ad900956f9f0d2bbf7413e8b50b9ed51b28/prompts/theme-review.v1.md#L11) · [lib/vault-export.js](https://github.com/Memerybeauty/dsh-litkb/blob/9cb85ad900956f9f0d2bbf7413e8b50b9ed51b28/lib/vault-export.js)

#### 29　DSH Finance · 投资研究 · DSH

[looput/dsh-finance-lab](https://github.com/looput/dsh-finance-lab)　·　许可提示 MIT（包声明）　·　8ea6debe5

行情、基金、组合和宏观分析以数据提供方及工具组织，另有组合分析技能。

- **借鉴**　仅取来源、时间点、单位、数据缺失与假设的分离方式。自己导入有日期的本地快照。
- **限制**　涉及在线 HTTP 或 MCP 服务，开发说明使用旧版 DSH。无需交出持仓、账户、密钥和执行权。
- **核对位置**　[src/config.ts](https://github.com/looput/dsh-finance-lab/blob/8ea6debe5eff1db34f4c6406b80dc27e84ffe478/src/config.ts) · [src/mcp/manager.ts](https://github.com/looput/dsh-finance-lab/blob/8ea6debe5eff1db34f4c6406b80dc27e84ffe478/src/mcp/manager.ts) · [skills/portfolio-doctor/SKILL.md](https://github.com/looput/dsh-finance-lab/blob/8ea6debe5eff1db34f4c6406b80dc27e84ffe478/skills/portfolio-doctor/SKILL.md)

#### 30　自媒体工作台 · 全平台视频 · DSH

[woniuniuniu/dsh-media-desk](https://github.com/woniuniuniu/dsh-media-desk)　·　许可提示 MIT　·　4484cf1b5

从灵感、脚本、分镜到复盘。代码列出十个平台，按账号、内容、平台区分累计观测，另有建议生成逻辑。

- **借鉴**　一个选题 ID 连接样片、定稿、字幕、封面和各平台稿。固定记录反馈窗口，把返工原因与平台表现分开。
- **限制**　有平台名不能推断已接入十个平台发布接口。realMetrics 在无实测时可回退到样例，迁移需把演示与正式数据分开存放。
- **核对位置**　[src/platforms.js · L2](https://github.com/woniuniuniu/dsh-media-desk/blob/4484cf1b5f0fd3c5e143ef45f61055396015712b/src/platforms.js#L2) · [src/metrics.js · L34](https://github.com/woniuniuniu/dsh-media-desk/blob/4484cf1b5f0fd3c5e143ef45f61055396015712b/src/metrics.js#L34) · [src/learn.js · L18](https://github.com/woniuniuniu/dsh-media-desk/blob/4484cf1b5f0fd3c5e143ef45f61055396015712b/src/learn.js#L18) · [src/workflow.js](https://github.com/woniuniuniu/dsh-media-desk/blob/4484cf1b5f0fd3c5e143ef45f61055396015712b/src/workflow.js)

#### 31　Career OS · 传统岗位转行

[Friend-Xu/career-os](https://github.com/Friend-Xu/career-os)　·　许可提示 GPL-3.0　·　da9262099

把方向、岗位、经历和决策文件关联，缺失字段的档案须修正。前端先按岗位 ID，再尝试企业名称关联。

- **借鉴**　对比相同企业不同岗位时强制按具体岗位编号核验。分清硬门槛、可证明经历及待问事项。
- **限制**　原生对话依赖 Claude 生态。企业同名不等于职位相同。不能直接把匹配推断写入简历。
- **核对位置**　[UI/utils/decision-job-link.ts · L8](https://github.com/Friend-Xu/career-os/blob/da9262099237828c978644fe9455b0f9ad8a610a/UI/utils/decision-job-link.ts#L8) · [engine/agent/context/prompt.ts](https://github.com/Friend-Xu/career-os/blob/da9262099237828c978644fe9455b0f9ad8a610a/engine/agent/context/prompt.ts)

#### 32　Film Hunter · 影视清单工具

[dSofikitis/film-hunter](https://github.com/dSofikitis/film-hunter)　·　许可提示 MIT　·　7f5e5cc07

从 IMDb CSV 导入评分及想看列表，以 IMDb ID 关联本地记录，TMDB 用于丰富元数据。

- **借鉴**　把作品、季集、自己拥有的文件版本和观感分开。先按稳定编号去重，再让模型写总结。
- **限制**　是业务工具。完整分集核验与不同剪辑版本仍需自己建表。TMDB 查询涉及外网，不能算全程离线。
- **核对位置**　[server/importer.js · L44](https://github.com/dSofikitis/film-hunter/blob/7f5e5cc07a4136512a33aaa5740068feae09cddd/server/importer.js#L44) · [server/library.js · L9](https://github.com/dSofikitis/film-hunter/blob/7f5e5cc07a4136512a33aaa5740068feae09cddd/server/library.js#L9)

#### 33　Reddit Demand Validator · 副业证据模板

[SevenAILab/reddit-demand-validator](https://github.com/SevenAILab/reddit-demand-validator)　·　许可提示 MIT　·　b8ef33547

要求去重、划分强弱证据、列替代方案。弱证据不能单独支持付费或切换意愿。

- **借鉴**　把真实询价、现有花费、愿意试用、围观分别计数。给每个假设设一次小实验和停止条件。
- **限制**　交付的是技能与模板。原工作流会联网找样本。你可只用本地导入的访谈和脱敏截图，另记样本偏差。
- **核对位置**　[.agents/skills/reddit-demand-validator/scoring-rubric.md · L3](https://github.com/SevenAILab/reddit-demand-validator/blob/b8ef335470e6d5506232d2a9ca00216858cc3a14/.agents/skills/reddit-demand-validator/scoring-rubric.md#L3) · [.agents/skills/reddit-demand-validator/report-template.md · L146](https://github.com/SevenAILab/reddit-demand-validator/blob/b8ef335470e6d5506232d2a9ca00216858cc3a14/.agents/skills/reddit-demand-validator/report-template.md#L146)

#### 34　Reddit Demand Radar · 副业线索工具

[FeiYun-Novel/reddit-demand-radar](https://github.com/FeiYun-Novel/reddit-demand-radar)　·　许可提示 限非商业用途　·　2f140bd2a

先筛选痛点，再深入分析入围帖子。运行批次记录已筛、已分析及失败数量。

- **借鉴**　把便宜的初筛与深入核验分开。先收一批本地样本，去重后再看谁真愿意付费。
- **限制**　示例依赖 Reddit 和在线 DeepSeek。LICENSE 标示非商业用途，仅列作研究对照，副业产品应独立设计。
- **核对位置**　[pipeline/service.py · L76](https://github.com/FeiYun-Novel/reddit-demand-radar/blob/2f140bd2a104c430f1c11525153291fc2d49d1bd/pipeline/service.py#L76) · [ai/prompts/filter.txt](https://github.com/FeiYun-Novel/reddit-demand-radar/blob/2f140bd2a104c430f1c11525153291fc2d49d1bd/ai/prompts/filter.txt) · [LICENSE](https://github.com/FeiYun-Novel/reddit-demand-radar/blob/2f140bd2a104c430f1c11525153291fc2d49d1bd/LICENSE)

## 05　资料、筛选和边界

**检索口径。** 使用淋雨家、DeepSeek Harness、DSH 工作台、场景记忆、个人操作系统、Agent OS、Julian Goldie、Hermes、Mission Control、personal AI OS 及七个专用场景的中英文词检索。95 个候选仓库地址中取得 91 份 README，含同源改写与相似模板。读取不到不能推出仓库不存在。34 个项目列为重点，其中既有产品，也有插件、技能和业务工具，类型写在各条目上。索引共指向 89 个不同文件，包括源码、测试、配置、许可、说明和技能定义。其余仅附候选地址，便于复查。

**比较标准。** 优先看能否保留个体目标、区分工作场景、追溯判断、管理审批与交接、把结果用于下一次任务。整机替代还要考虑 Mac 可用性、已有 DSH 版本及全本地要求。专项工具只对照它实际擅长的环节。星数不参与排序。未把重复说明、付费安装辅助或单纯的界面相似视为完整复刻。

**证据强度。** 作者文字与视频可用于观察工作方式。仓库中的源码、配置、测试与模板可核实具体机制，测试文件存在不代表测试已通过。源码索引链接指向本次取样的提交，仓库主页会随维护者更新。许可提示依据仓库文件、包声明或 GitHub 元数据，仅用于发现需要再核对的地方。未试装这些项目，未调用它们的模型或运行它们的代码，未接入个人资料。本报告不验证作者宣称的流量、收益或长期效果。

### 一手材料与视频定位

- [淋雨家个人站](https://linyujia.me/) · [马上邻宇](https://mashanglinyu.xyz/) · [公司公开教程](https://mashanglinyu.xyz/resources.html) · [工作台公开总纲](https://github.com/mashanglinyu/luanyujia-workbench/blob/main/总纲.md)。个人工作台、公司交付案例与脱敏模板分别看待。
- [Julian Goldie 频道](https://www.youtube.com/@JulianGoldieSEO/videos) · [七层架构约 18 分 03 秒](https://www.youtube.com/watch?v=bsYbA9ZyYtI&t=1083s) · [结果回流约 24 分 37 秒](https://www.youtube.com/watch?v=bsYbA9ZyYtI&t=1477s) · [架构说明](https://juliangoldie.com/ai-agent-operating-system/)。
- [DSH 课程约 39 分 10 秒](https://www.youtube.com/watch?v=7a04lA_-7TA&t=2350s) · [共享笔记与分工约 3 分 40 秒](https://www.youtube.com/watch?v=YQ_bn4jXi3E&t=220s) · [视频内容衍生约 3 分 35 秒](https://www.youtube.com/watch?v=y5VE4kIFqWw&t=215s)。视频定位沿用本项目上一轮字幕抽样笔记。
- [控制台的运行可见性](https://juliangoldie.com/agentic-os-mission-control/) · [共享记忆](https://juliangoldie.com/hermes-memory-os/) · [官方分发说明](https://juliangoldie.com/julian-goldie-agent-os-github/) · [Herald OS 体验](https://juliangoldie.com/herald-os/) · [DeepSeek Harness 上游](https://github.com/deepseek-ai/deepseek-harness)。

### 成功读取 README 的 91 个候选地址

- [1028k/workbench](https://github.com/1028k/workbench)
- [abbassilotfi-ops/agent-os-command-center](https://github.com/abbassilotfi-ops/agent-os-command-center)
- [AHui-Lab/CareerOS](https://github.com/AHui-Lab/CareerOS)
- ★ [Aisland-SJL/dsh-worktable](https://github.com/Aisland-SJL/dsh-worktable)
- [albert-ying/agentic-cortex](https://github.com/albert-ying/agentic-cortex)
- [albidev/hermes-mission-control](https://github.com/albidev/hermes-mission-control)
- ★ [Anarrogantcat/dsh-identity](https://github.com/Anarrogantcat/dsh-identity)
- [arwinkt/hermes-dashboard](https://github.com/arwinkt/hermes-dashboard)
- [battlesbudz/vessel](https://github.com/battlesbudz/vessel)
- [bingoogolapple/bga-dsh-workbench](https://github.com/bingoogolapple/bga-dsh-workbench)
- [BrianArfi/ai-second-brain](https://github.com/BrianArfi/ai-second-brain)
- [builderz-labs/mission-control](https://github.com/builderz-labs/mission-control)
- [canoe-zhou/personal-ai-workbench](https://github.com/canoe-zhou/personal-ai-workbench)
- [ChianW/C31](https://github.com/ChianW/C31)
- ★ [cloud0fly/dmn](https://github.com/cloud0fly/dmn)
- [Codie-Shannon/LifeOS](https://github.com/Codie-Shannon/LifeOS)
- [CoeusInstitute/herald-os](https://github.com/CoeusInstitute/herald-os)
- [CreigT/personaljarvis](https://github.com/CreigT/personaljarvis)
- ★ [csyangwen/dsh-memory-evolve](https://github.com/csyangwen/dsh-memory-evolve)
- ★ [danielmiessler/LifeOS](https://github.com/danielmiessler/LifeOS)
- [danielmiessler/PAIPlugin](https://github.com/danielmiessler/PAIPlugin)
- [danrcosta/agentic-os](https://github.com/danrcosta/agentic-os)
- [dataelement/dsh-desktop](https://github.com/dataelement/dsh-desktop)
- ★ [Dely0/dsh-personal-workbench](https://github.com/Dely0/dsh-personal-workbench)
- [Dengk3Li/personal-ai-os-core](https://github.com/Dengk3Li/personal-ai-os-core)
- [dshap474/jarvis](https://github.com/dshap474/jarvis)
- ★ [dSofikitis/film-hunter](https://github.com/dSofikitis/film-hunter)
- ★ [FeiYun-Novel/reddit-demand-radar](https://github.com/FeiYun-Novel/reddit-demand-radar)
- ★ [Friend-Xu/career-os](https://github.com/Friend-Xu/career-os)
- ★ [furinko/DSHOME-Plugin](https://github.com/furinko/DSHOME-Plugin)
- [gdotbat/Hermes-agentic-os](https://github.com/gdotbat/Hermes-agentic-os)
- [Guojing6/dsh-workbench](https://github.com/Guojing6/dsh-workbench)
- [hAcKlyc/MyAgents](https://github.com/hAcKlyc/MyAgents)
- [HKUDS/nanobot](https://github.com/HKUDS/nanobot)
- [hoyyang/dsh-project-manager](https://github.com/hoyyang/dsh-project-manager)
- ★ [iamlukethedev/Herald-OS](https://github.com/iamlukethedev/Herald-OS)
- ★ [isheng-eqi/dsh-hermes-memory](https://github.com/isheng-eqi/dsh-hermes-memory)
- ★ [itseffi/agentic-os](https://github.com/itseffi/agentic-os)
- [jeewonyang/second-brain-template](https://github.com/jeewonyang/second-brain-template)
- ★ [joelhooks/joelclaw](https://github.com/joelhooks/joelclaw)
- [JPeetz/Hermes-Studio](https://github.com/JPeetz/Hermes-Studio)
- ★ [jyhn-hunao/hunao-workbench](https://github.com/jyhn-hunao/hunao-workbench)
- [kevin-luo/dsh-org-panel](https://github.com/kevin-luo/dsh-org-panel)
- [khoj-ai/khoj](https://github.com/khoj-ai/khoj)
- [Kirtorcode/workbench-cube](https://github.com/Kirtorcode/workbench-cube)
- [knowflow-ai/KnowWork](https://github.com/knowflow-ai/KnowWork)
- [KuantumKnight/lily](https://github.com/KuantumKnight/lily)
- ★ [lengfengng-tech/dsh-workspace-memories](https://github.com/lengfengng-tech/dsh-workspace-memories)
- ★ [looput/dsh-finance-lab](https://github.com/looput/dsh-finance-lab)
- ★ [loopwithai/LoopWithAI](https://github.com/loopwithai/LoopWithAI)
- ★ [lwyKunKun/Deepseek-Harness-My-Workbench](https://github.com/lwyKunKun/Deepseek-Harness-My-Workbench)
- [MacroJourney/PersonalOS](https://github.com/MacroJourney/PersonalOS)
- ★ [mashanglinyu/luanyujia-DSH](https://github.com/mashanglinyu/luanyujia-DSH)
- ★ [mashanglinyu/luanyujia-workbench](https://github.com/mashanglinyu/luanyujia-workbench)
- [media-centaur/media-centaur](https://github.com/media-centaur/media-centaur)
- ★ [Memerybeauty/dsh-litkb](https://github.com/Memerybeauty/dsh-litkb)
- ★ [mhxie/Atelier](https://github.com/mhxie/Atelier)
- [mimurchison/claude-chief-of-staff](https://github.com/mimurchison/claude-chief-of-staff)
- ★ [mingdui/dsh-growth-workbench](https://github.com/mingdui/dsh-growth-workbench)
- [mobius-os/mobius](https://github.com/mobius-os/mobius)
- ★ [modimihir07/agentic-os](https://github.com/modimihir07/agentic-os)
- [neaingl/dsh-multiagent](https://github.com/neaingl/dsh-multiagent)
- [niorw/one-desktop](https://github.com/niorw/one-desktop)
- ★ [noonsleeping/linkc-os](https://github.com/noonsleeping/linkc-os)
- ★ [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent)
- [novaeth/dsh-workbench](https://github.com/novaeth/dsh-workbench)
- [openclaw/openclaw](https://github.com/openclaw/openclaw)
- [paperclipai/paperclip](https://github.com/paperclipai/paperclip)
- [PersonalClaw/PersonalClaw](https://github.com/PersonalClaw/PersonalClaw)
- ★ [phillthereal/keystone](https://github.com/phillthereal/keystone)
- [piaobo123/dsh-memory-evolve](https://github.com/piaobo123/dsh-memory-evolve)
- [poco-ai/Agentero](https://github.com/poco-ai/Agentero)
- ★ [Qiang-Z/personal-workbench](https://github.com/Qiang-Z/personal-workbench)
- ★ [Qzzz00/manboo-workbench](https://github.com/Qzzz00/manboo-workbench)
- [Raja526/Agentic-OS](https://github.com/Raja526/Agentic-OS)
- [ruloCode/hermes-os](https://github.com/ruloCode/hermes-os)
- [sageWan/sage-workbench](https://github.com/sageWan/sage-workbench)
- [sanyin/local-companion](https://github.com/sanyin/local-companion)
- [scottnailon/agent-os-plus](https://github.com/scottnailon/agent-os-plus)
- ★ [SevenAILab/reddit-demand-validator](https://github.com/SevenAILab/reddit-demand-validator)
- ★ [simmon-clap/personal-workstation](https://github.com/simmon-clap/personal-workstation)
- [thePlannerIvan/planners-board](https://github.com/thePlannerIvan/planners-board)
- [tinyhumansai/openhuman](https://github.com/tinyhumansai/openhuman)
- [TWLiLon/dsh-persona](https://github.com/TWLiLon/dsh-persona)
- ★ [wisdomWindy/deepseek-harness-workbench](https://github.com/wisdomWindy/deepseek-harness-workbench)
- ★ [woniuniuniu/dsh-media-desk](https://github.com/woniuniuniu/dsh-media-desk)
- [x53310220040527081-blip/dsh-memory-neuron](https://github.com/x53310220040527081-blip/dsh-memory-neuron)
- [xinhuangcs/CareerDesk](https://github.com/xinhuangcs/CareerDesk)
- [xuanqing-lab/dsh-personal-workbench-xuanqing](https://github.com/xuanqing-lab/dsh-personal-workbench-xuanqing)
- [YasinLin/Personal-Desktop](https://github.com/YasinLin/Personal-Desktop)
- [YYfather/DSH-memory](https://github.com/YYfather/DSH-memory)
