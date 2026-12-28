# Symbio · AI 深度投研工作台 V2.0｜研究数据与业务接口草案

[总计划](ai-research-plan.md) · [雾紫对话](ai-research-ui.md) · [开发任务](ai-research-tasks.md) · **技术契约** · [三方参考](ai-research-sources.md) · [验收标准](ai-research-qa.md) · [主控协作](ai-research-coordination.md) · [交接记录](ai-research-log.md)

> 本文区分基线能力与拟议契约。后续由 [INV-31](ai-research-tasks.md#inv-31)～[INV-34](ai-research-tasks.md#inv-34) 对齐并经主控确认。下方按任务登记已实现的投资内部接口。文末建议清单仍属规划，公共接口由主控确认。

[现有接入点](#baseline) · [数据模型](#data) · [授权与执行](#authorization) · [模块组织](#modules) · [操作清单](#actions)

### INV-79 · 桌面离开与返回

- `Invest.closeState()` 同步返回当前区的 `ready`、`draft`、`busy`。仅在应用退出或整体重新载入时使用 `Invest.closeState('window')` 聚合两区状态，进行中优先。不得在另一区显示来源、任务数或正文。建议主控在异步保存前后复查，合并公共退出和备份提示。
- 覆盖首页与追问、人工编辑的队列问题、未确认实验编辑、当前可编辑文本与数字字段的值变化，以及研判、简报、同步、研读和账本忙碌标记。它不能替代服务端互斥、I/O 检查或公共任务状态，未涵盖所有弹窗选项及后台操作。
- 本窗口切组件、场景和资料区时，公开研究保留同区页内滚动、已有草稿和正在编辑的主提问选区。账本、审批弹窗及凭据不保存为导航位置。退出后只能从持久化研究恢复。浏览器离开保护已接，仍需真实原生应用核对退出、隐藏和取消后的焦点。

### INV-79 · 公共恢复与投资导出的分工

公共恢复必须把调用方的 `practice` 传入 `invest_store.restore(folder, data, practice=practice)`。对已带区标记的研究，显式错区应在恢复事务内失败，由公共工具清理本轮新目录。投资侧在 `archive(base)` 对实际活动资料根额外核对当前资料区，错放的研究副本不能再按另一区备份。独立暂存目录不按名称猜测归属。无区标记旧档沿用兼容校验。见[双向恢复检查](../test_invest_handoff.py)。

<a id="p7-guard"></a>

### INV-78 · 兼容、资料区与回包约束

- [投资侧模型回复](__init__.py)在业务校验前拒绝同名字段、非有限数和不可编码文本。已离开的旧页面不得依迟到结果自动切换同一证券的新草稿。未提交草稿维持同区、同窗口、内存保留。
- [投资存储](../invest_store.py)维持 schema v1，检查列和主键。实时读取包含容量检查，核对运行、报告、发现、行业、实验的布尔资料区。导出与恢复调用 `check_studies`。无标区旧档与已标区记录分开处理，不以文件名推断归属。主控传递目标见 [CT-05、12](ai-research-coordination.md#p7-resilience)。
- [实验回看](experiment_archive.py)省略 asOf 才表示当前，显式空值不能自动取最新。诊断创建时间和归档日必须与指纹绑定的时间一致。实现指纹变化后保留已存版本，拒绝不匹配的复算。

<a id="p6-private"></a>

### INV-71～76 · 组合透视与私人复盘

仅在 invest 已解锁的相应资料区，沿用账本 token、rev 和既有路由。无新增公共入口。

- investLedgerValue 的 view=risk 在 [portfolio_risk.py](portfolio_risk.py) 聚合同证券及分币现金，人民币合计与账户对账，缺价格或港元有效汇率停止合并。relations=true 按需读取行业关系的来源与状态，单条原文支持的关系按两端合计，不能跨关系相加。冲击估算保持其他资产与汇率不变，不推断营业额或交易损失。
- 当前权重回放按最近 45 天窗口内的共同收盘时点、有效汇率和当前资料逐期复位。至少 6 个点，最多 80 只证券，跨已记拆并股或分红暂停。未复权，不保证覆盖未记录的公司行动，允许使用后来补录的历史资料。波动取期收益样本标准差，贡献占比为权重乘与组合的协方差再除组合方差。零方差时不算占比。history 指定日期时只还原当时可见账本。
- [retrospective.py](retrospective.py) 的 investLedgerRetro 按北京时间自然周、月、年和选定日定位，以当前时间或期末较早者为限。判断按版本统计，支持、削弱、分歧、未验证互斥，逾期和修订另计。账户盈亏按币种分开。报告和实验按保存时点核验，手动待办只显示截止时可确认未完成的最新编辑，无法推回被改写的旧编辑。历史准确回看使用已保存版。
- investLedgerRetroPreview 与 Generate 的 selected 可限制有效组。匿名材料只含受控类别、检验步骤、竞争解释与临时编号。受检验的模型输出选择至多三组，提出复核问题与反向检验。校验范围、引用归属、格式与凭据，模型语义仍须本人核对。消费个人简报共享额度。报告、实验、原件、反馈、原则和意见正文不发送。
- investLedgerRetroSave 本人确认意见，按 unit 与周期首日分别追加，内容相同不重复。investLedgerRetroHistory 校验摘要后只读。investLedgerRetroFeedback 支持案例反馈和提醒偏好，mode=personalize 切换本机应用状态，principle 与 revoke 由本人逐条确认。沿用旧账本已确认的反馈，停用时不参与计数、排序或匿名线索选择。撤销留存加密历史，按编号拒绝再次改写已撤销原则。以上均不写入全局记忆。

### INV-69、70 · 诊断与冻结实验档案

投资源码沿用 investExperiment 前缀与既有操作，不增加公共路由。均限定当前资料区和发起证券。

- [诊断](experiment_review.py)在 Preview、Generate 带 purpose=diagnosis 和实验 id。只预览并发送市场、实验类别、编号统计及受限复核选项。票据绑定实验与请求摘要。返回只接受覆盖全部依据一次的 order、route 和 question，数字与限制取自本机。落库前重核上下文，追加 experiment-diagnosis-v1，不改写实验。
- [档案](experiment_archive.py)沿用 experiment-frozen-v1，新增时独立记录 experiment-environment-v1，包含 Python 实现及版本、系统平台、SQLite 和时区。重复运行不续写环境。保留旧计算版本判定，旧档环境缺省即未知。List 以 query、offset 查找，每页 50 条。Read 返回冻结输入、结果、环境、算法兼容性及最近诊断。Read 另带 compare 时核对两版，只有同类型、市场、数据与算法才标为 aligned，叠图还需逐日同序。
- Read 与 Replay 支持带时区的 asOf 历史截止。Replay 只用快照，重算全文及其摘要并与原版核对，返回本次 verification，不保存新实验或重新运行诊断。实现不匹配时保留原版。临时库恢复后以 validate_archive 核对资料区、实验、环境和诊断引用，公共入口接入见[主控清单](ai-research-coordination.md#p5-close)。

### INV-66～68 · 历史回测与样本外验证

沿用 investExperimentCheck、Run、Read 和 Replay，不增公共路由。扩展同一快照，仍校验配置、数据和算法摘要。

- [事件](event_study.py)用 event.version 及 radius（1、3、5）核查公司材料。行业入口另验课题 id、rev、ref 与 target。首次严格晚于本机可见时点的交易收盘为 T，同一观察市场以 T−1 原收盘为基准。冻结来源、日历、状态、行动、股票和指数收盘，另列可比较的披露前及后续年度，不将资料缺失解释成零。
- [组合模拟](simulation.py)仅用于单市场因子。simulation 指定 capital、minimum、participation 和 benchmark（index 或 equal）。费用按成交计，含最低佣金、滑点及既有市场分期费用。沿用 [matching.py](matching.py) 与 [strategy.py](strategy.py) 的整笔成交规则，申报按前收限价，下一开盘集合竞价模拟成交。规则支持区间为 2023-04-10 至 2026-12-31，实际还需符合各证券类别和当日数据限制。无法还原排队，不用日线替代竞价。tape 保留申报和撮合证据，复算从冻结记录重建。
- [验证](stability.py)在留出前至少三个区间、留出至少一个区间时计算。年度按指定留出年切分，组合按日收益数乘以非留出比例向下取整且至少保留一个前段区间。前段取前 2/3 向下取整训练，其余验证。质量权重候选为原设及上下 20 个百分点，截在 0～100，未冻结另一因子时只查原设。净现比阈值上下 10 个百分点，截在 60～120。训练时剔除到验证起点仍不可见的结果。按训练费后收益或达标率差选择，平局取最接近原设再取较小值。锁定后比较验证、留出段。各段从空仓起算，边界收盘共用而收益不重叠。
- 滚动检验回看长度取训练长度的一半向下取整且至少两个区间，步长取留出前区间数的 1/6 向下取整且至少一个区间，向前验证至留出开始前。敏感度为全期探索，佣金单独按原设与 0、20、40、80 bp 重算。原设、训练选择和敏感度分开保存。exploratory 是读取时的保守提示，检查同资料区同名池同模式已有的更早留出结果，不推断用户实际阅读行为。

### INV-63～65 · 本机实验与因子

沿用投资 ACTIONS。下列操作统一带 `investExperiment` 前缀，要求 scene、practice、code 与当前投资区匹配。见 [experiments.py](experiments.py)、[validation.py](validation.py) 和 [factors.py](factors.py)。

- Preview、Generate 为公开问题与参数的单次 AI 预览和确认，沿用 investReading 和 lab-plan-v1。返回受限参数或不支持说明。Plan、Confirm 仅校验设计。实际运行须通过 Check、Run。
- Check 接收 question、settings、pool、window，返回 stamp、checks、issues、periods。cash 仅按整数阈值 60～120、步长 5 分组，增长严格超过 0、5、10 之一。各市场每年取同池最后一份截面，信号前一年报用于分组，信号所属年度年报只用于统计结果。基期经营现金流与净利润须为正，异常时停止，不能静默剔除。factor 单市场至少两期，每期至少两家公司，质量与价值非负整数合计 100。Catalog 返回四项固定公式及版本。
- 历史样本 CSV 的 `exits` 与 count 同属市场和池，日期为信号日，代码留空。非负整数表示该池历史成员累计退市数，零也要来源。允许事后补覆盖登记，不允许倒填信号。成分、行情、状态、日历、行动和财报须当时可见，来源合法性与完整性需独立核对。
- Run 必须携带 confirm 与 expected，重新读取并匹配 Check 的 stamp，同一事务冻结配置、时点、截面引用、计算用原值、算法摘要和结果，因子另含字典及对照顺序。按内容去重存入普通投资库 notes 的 `experiment-frozen-v1`，单份最多 8 MB。按证券和资料区用 List 查看最近 50 份，Read 重新核对内容摘要。Replay 只读冻结输入，核对实现及结果，变化时保留原件并拒绝无条件复算。计算不读取私人账本，不调用模型。费用和调仓不会改变信号分数。

### INV-31 · 研究运行与计划修订

[research_runs.py](research_runs.py) 通过现有 ACTIONS 注册 `investRunStart/List/Read/Pause/Resume/Cancel/Revoke`（每项均带 investRun 前缀）。请求含 scene、practice、code。创建含 requestId、question、task、selection、items，跟踪附 previous。replaces 与 revision 指明修订。按资料区及请求号去重，内容冲突拒绝。每个案例包含一个或多个不可改写的计划，每版一个运行。查询使用 run，变更另核对 revision。列表 limit 为 1～50，支持 offset。

沿用 notes 中 `research-run-v1`，不改表结构。步骤为选材、分析、核验。默认每个运行至多 3 次确认调用，可在创建时降低到 1～2 次。每次都需要新授权，预算不代表可自动发送。进行中的外发在进程中断后按结果未知计数。

### INV-32 · 统一证据与计算记录

`investRunRead` 返回 `references.records` 与 `references.calculations` 的本轮别名和内容指纹。调用 `investEvidenceRead / investCalculationRead` 传场景、资料区、证券、run、planVersion、id，选传带时区的 asOf。返回原记录，计算另带按公式顺序排列的输入。页码、金额、单位不可由调用方覆盖。资料出现更正不改写旧记录，原件损坏时拒绝定位。无准确披露时间的记录禁止用于严格回放。

### INV-33 · AI 调用与授权适配

`investStepPreview` 接收与创建运行相同的选材请求，或使用 scene、practice、code、run、revision 重新预览。返回 run、prompt、instructions、runtime 与单次 ticket。引擎上下文含步骤、计划版本、范围和本次确认标识。仅 `investStepGenerate` 接受运行键与 ticket，重建请求后交由公共引擎校验。只在返回时仍拥有步骤且材料与路由一致时接纳合规内容。成功返回兼容 review 的研判并带 run、planVersion；暂停、停止、缺证返回相应状态。未配置时不发票。无持久化票据、私账读取、队列、自动重发或另设的 AI 入口。

### INV-34 · 研究存储及恢复兼容

[research_archive.py](research_archive.py) 在原 notes 中保存 `research-report-v1`，一条已核验研判对应一份不可改写的公开报告快照。引用原运行和研判，前版按跟踪的研判标识关联。调用 `investReportSave` 使用 scene、practice、code、run、revision，重复保存返回同一版本。`investReportList` 按证券分页，`investReportRead` 传 id，返回 report、review 和对应引用索引。私人判断只沿用加密账本。普通问题及选材在进入授权预览时按区留档。

库结构与归档格式仍为版本 1，保留既有无版本旧档导入。沿用 128,000,000 字节的逻辑库上限和独立 PDF 附件，单次运行记录上限 1,000,000 字节。容量查询补充 runs、reports、researchBytes 与 remaining。新建、预览、发送、接收和报告保存核对序列化容量。恢复核对计划、版本、运行状态、披露和三表来源、计算输入、研判与报告关联，原件依照清单单独核验，缺件提示涉及的研究数和报告版本。恢复时废弃预览，在途请求按中断和结果未知处理。投资恢复函数可接收 practice，公共恢复入口透传与安装副本验证见[协作单](ai-research-coordination.md#p0-check)。

### INV-36～39 · 研究入口、进度、发现与反馈

- 沿用研究运行和单次授权。八种研究入口中，假设验证和组合复核分别转已有历史实验和独立账本解锁。研究记录详情按运行步骤、尝试和核验后的产物显示。只在引用检查通过后展示对应回答。缺失阶段、预算和费用均不得以演示值替代。
- [discovery.py](discovery.py) 经原有 ACTIONS 对外提供 `investDiscover`。请求带 scene=invest 和布尔 practice，响应含 asOf、count、feeds 和 items。每项区分公开材料、来源版本、披露与收录、规则、范围、排序理由、可选的同口径计算、已授权简报摘要、可带入计划的引用以及本机反馈。发现页不拉取外部行情、不自动发送问题。原文缺失或版本冲突时只开放本机核对或要求刷新。
- `investDiscoveryFeedback` 另带 id、revision、change。允许 follow、unfollow、read、later、done、ignore、falsePositive 或 reset。在同一写事务内重算本区可见发现并校验修订号，忽略客户端自报的标题和推断。更新只存证券、发现标识、分区、状态、关注、修订号和更新时间及校验信息。使用原表 notes 的 `discovery-state-v1`，不保存引用正文。校验归档容量、所属区、记录结构与校验值，错误整体回滚。市场与筛选属于页面状态。
- 发现标识由主体、类别与源记录版本组成，转载不增加独立依据。更正作为新版本提示。当前扫描近 30 个自然日的关联事件、更正以新收录计，累计财报和三表观察窗 120 日。日线沿用本机提醒阈值及 7 日窗口，超过 3 个自然日或最近失败提示补查。应收、存货、负债初始变动阈值为同口径同比绝对变化 20%。均为本版可调整的界面规则。合并净利润只在三表与摘要的期间、币种、归母和现金流对齐后补入，来自三表的原值仅用于本机计算。

<a id="baseline"></a>

## 现有接入点

| 范围 | 基线事实 | 设计要求 |
|---|---|---|
| 场景和生命周期 | [invest.js](../invest.js) 在 `#investment` 上挂载 Shadow DOM，按资料区组织会话并提供页面注册、`context().active()` 与清理逻辑 | 继续使用 `invest`，重绘前释放旧监听与临时视图。异步回写另核对页面、课题、证券和请求身份 |
| 操作分派 | [desk.action](../desk.py) 先处理已列明的操作，再将其余 `invest*` 请求交给 [investment.ACTIONS](__init__.py) | 保留旧操作。新增名称显式登记，校验 `scene=invest` 与布尔 `practice`，按服务端资料区读取并核权 |
| AI | [公共单轮接口](../../docs/ai-provider-interface.md) 与 [engine.py](../engine.py) 提供状态、预览、生成和路由约束 | 投资侧组织研究材料和核验结果。公共后端选择、模型设置、路由和凭据由主控负责 |
| 原件与历史 | [observation](__init__.py)、[投资原件](../invest_filings.py) 与 [行情库](../invest_store.py) 保存证券、来源、时点与版本 | 使用原有版本身份，保留旧引文和历史数据。区分正式年报、业绩公告、修订及转载 |
| 私人资料 | [账本](ledger.py) 与 [加密存储](vault.py) 已有独立边界 | 个人判断和组合研究依照原有权限读取，不把敏感内容写进普通报告、索引、日志或公共记忆 |

<a id="data"></a>

## 统一研究数据对象

| 数据对象 | 用途 |
|---|---|
| `ResearchCase` | 研究课题和对象 |
| `ResearchPlan` | 研究目标、范围、阶段及材料需求 |
| `ResearchRun` | 某次研究运行记录 |
| `ResearchStep` | 实际研究步骤及完成状态 |
| `Evidence` | 原始文件、来源、版本、页码和时间 |
| `Calculation` | 计算公式、输入、单位及结果 |
| `ResearchClaim` | 已确认事实、观点和反向证据 |
| `ResearchReport` | 报告章节、研究结论及版本 |
| `ResearchThesis` | 本人确认的个人判断 |
| `IndustryRelation` | 公司、产品及产业链关系 |
| `Experiment` | 研究假设、历史快照和实验参数 |
| `Review` | 后续复核、用户决定和反馈 |

这些对象属于逻辑层设计。实际数据结构优先复用现有记录与数据表。

<a id="handoffs"></a>

### 确认版交互中的状态交接

以下是原型（本地归档）在产品中需要满足的语义。字段名称、存储格式与公共通知仍待[主控对齐](ai-research-coordination.md#decisions)。原型中的数组下标、浏览器状态和模拟计时只用于演示，不能作为业务身份、权限或执行依据。

| 交接点 | 必须跟随的上下文 | 失效、重试及写入约束 |
|---|---|---|
| 发现、盯盘、资讯 → 课题 | 资料区、主体、上市证券、事件来源、原件版本、披露与收录时间、返回位置 | 转载共用原始来源。更正保留前序版本，切换证券重新核对材料 |
| 计划 → 授权 → 运行 | 课题与计划版本、必要步骤及依赖、实际正文、指令、后端身份、资料范围与票据 | 改正文、材料或路由后重新预览。计划确认只决定任务范围，不能替代每次外发授权 |
| 运行 → 步骤结果 | 运行、步骤、尝试次数、输入版本、状态和有效产物。按服务端事件推进 | 重试不重复生成已确认产物。任务取消、切区或版本改变后到达的结果不得写入当前课题。授权失效需重新预览 |
| 回答 → 原件／计算 → 追问 | 结论引用、原始文件与页码、期间、单位、公式版本和输入引用 | 验证通过后才标为已核实。移除材料同时移除依赖它的引文和计算，追问只发送重新核准的最少上下文 |
| 报告 → 新证据 → 比较 | 原报告、父版本、冻结的证据清单与章节、截止时间、补件来源 | 新材料生成差异草稿。显式保存生成新版本，重复确认同一草稿只写一次，历史阅读不能取当前最新原件替换 |
| 假设 → 实验 | 实验种类、样本来源与可见时点、分组规则、验证区间、因子版本、费用、基准与算法版本 | 载入历史配置不改旧快照。原样复算核对版本，变化后另起运行并列差异，缺少严格样本时阻止计算 |
| 报告 → 私人判断 → 复盘 | 显式选择的公开证据引用、私人账户范围、原判断、本人决定、复核时间和周期 | 公开报告不反向嵌入私人内容。锁定后清理详情、提示、检索与待写响应。复核提醒、本人决定和待办完成是三个独立事件 |

开关、侧栏折叠、引导步骤和阅读焦点属于界面状态。退出引导不取消运行，隐藏金额不代替锁定。外发授权、个人判断确认和实验运行确认分别记录，均不得继承演示页的勾选状态。

## 研究对象之间的关联

```text
每日发现 / 用户问题 / 公司公告
                │
                ▼
           ResearchCase
                │
                ▼
           ResearchPlan
                │
                ▼
           ResearchRun
                │
        ┌───────┴────────┐
        ▼                ▼
      Evidence       Calculation
        │                │
        └───────┬────────┘
                ▼
          ResearchClaim
                │
          ┌─────┴─────┐
          ▼           ▼
      研究报告      研究实验
          │           │
          └─────┬─────┘
                ▼
            本人判断
                │
                ▼
         后续证据与复核
```

这一设计让用户可以从任何一条研究结论回到原始资料，也可以从一份原始公告找到它影响过的研究、判断和实验。

### 记录关系与校验规则

| 对象组 | 建议保留的信息 | 写入或读取条件 |
|---|---|---|
| 课题与计划 | 资料区、课题标识、公司与上市证券、市场、报告期、研究问题、截止时点、材料版本集合、计划版本 | 一家公司可有多只证券。更改范围生成新计划，原计划的发送确认失效 |
| 运行与步骤 | 每次运行归属一个计划版本。步骤记录稳定标识、顺序、尝试次数、输入快照、开始和结束时间、状态、错误类型与产物引用 | 重复提交复用同一次有效运行。重试保留历史尝试，已成功步骤不重复写入。暂停后不派发下一步 |
| 证据 | 证券、来源、原件指纹、版本、页码或定位点、原文片段、披露时间及精度、收录时间、可见时间 | 绑定正确公司、期间、版本和页码。按原始披露合并转载，更正创建新版本。无法回溯时标缺口 |
| 计算 | 指标定义与版本、输入引用、期间、原值、倍率、单位、币种、汇率时点、公式及结果 | 服务端本机复算。累计转单期先核口径，零分母或缺失值返回原因。统一展示舍入，不用显示值回算 |
| 结论与报告 | 事实、解释、反向证据、冲突和未知项分别关联依据。报告绑定运行、章节、证据、计算和前版 | 只有通过校验的事实可标为已核实。旧报告固定原版本，新材料触发复查。已知缺口可作为显式受限草稿保存 |
| 行业关系 | 节点、方向、披露来源、有效期、关系类型和确认状态 | 推测与已证实关系分开。事件影响路径逐边查证 |
| 实验 | 样本快照、可见时点、因子及算法版本、规则、成本、基准、训练与样本外区间、运行环境 | 仅允许已支持的参数。严格模式缺关键数据时拒绝运行。重放读取冻结输入，不重新询问模型 |
| 判断与复核 | 账本归属、原判断、成立和失效条件、历史证据、当前证据、复核日期、本人决定及版本 | AI 只能生成候选，用户确认后才产生正式新版本。私人反馈可撤销 |

**时点规则**　遵循 [原有时间处理](__init__.py)。以 UTC+8 记录例子的时间。披露精确到分钟时，本机可见时间不得早于披露和实际收录两者中的较晚值。仅有披露日期按次日边界处理。披露时间未知时保留精度信息，收录时间不能冒充披露时间。严格实验缺少必要的历史可见性证明时阻断。

<a id="authorization"></a>

## AI 运行与授权机制

必须遵循 [Symbio 工作台 AI 接口约定](../../docs/ai-provider-interface.md)。

现有公共引擎已经提供 `engine.status()`、`engine.preview()`、`engine.generate()` 及离线替身。

新版投资工作台继续使用这套接口。

### 第一阶段运行机制

```text
用户提出问题
    ↓
本机解析问题并整理材料
    ↓
展示研究计划
    ↓
显示实际发送正文、指令及模型
    ↓
用户确认
    ↓
调用公共 AI 引擎
    ↓
验证返回结构、引用及数据版本
    ↓
保存有效结果
    ↓
展示下一阶段任务
```

### 预览、生成和结果入库

1. 页面调用已有本机 API。服务端根据必要标识重读材料，构造实际正文和本机上下文。预览和生成使用相同内部 `op`、`scene`、`practice`，并绑定步骤、范围、材料摘要和权限版本。上下文不得作为额外元数据外发。
2. [D-03](ai-research-ui.md#d-03) 只确认研究范围。[D-04](ai-research-ui.md#d-04) 展示模型、服务、指令和实际发送内容。无票据则禁用发送。仅在用户确认后提交必要标识、选项及票据，服务端重新构造请求，不接受客户端指定的任意提示、工具或路由。
3. 引擎繁忙且未取票时展示繁忙状态。取票后失败必须重新预览。若路由、正文、资料区、材料或授权发生变化，撤销继续执行资格。恢复任务时不得从数据库重放旧票据。
4. 推理期间释放存储锁。返回后校验任务是否取消、资料是否仍属同一版本、权限是否有效、返回结构和引用是否合规。通过后再在事务内复查并幂等写入。页面实例或请求已变时禁止向新页面渲染旧结果。
5. 首版串行执行。只报告真实事件和已知耗时，无法计量的费用标未知。取消后停止后续步骤并隔离迟到结果，不能声称已终止不支持物理取消的模型。步骤状态及界面见 [UI-03](ai-research-ui.md#ui-03)。

### 后续可扩展机制

在主控完成相应授权契约后，可以支持一次有明确边界的多阶段研究。

授权范围需要覆盖研究课题、资料区、公司、材料类型、模型路由、有效期限、最大调用次数、预算以及私人资料权限。

当前基线中的 AI 票据有效期最长为 600 秒，票据表上限为 128 张。不能将一次单轮票据直接复用于多个不同的研究请求。

### AI 必须严格遵守的边界

- 无有效授权不得发送。
- 模型切换后重新确认。
- 材料变化后重新确认。
- 资料区变化后原授权失效。
- 推理期间不持续占用数据库写锁。
- 模型返回后再次核对资料版本。
- 结果不合规时不写入有效成果。
- 失败后不静默切换其他后端。
- 不调用未经允许的外部工具。
- 不自动修改私人判断。
- 不接入真实交易功能。

定时简报独立遵循 [invest_schedule.py](../invest_schedule.py) 的授权与路由摘要。手工单次确认不产生定时许可，定时许可不自动授予私人材料访问权。原生 AI 会话沿用公共入口，离线状态仅使用本机规则、已有资料与可复算的结果。

#### INV-40～41 · 页面上下文与每日简报

- 研究路径保存在投资页面当前会话中，按资料区隔离，最多 12 个位置。只恢复已可读材料、位置和已有草稿，排除私人账本页面、授权动作和弹窗票据。返回财报、披露或引用不匹配时提示重新核对。路径不会写入公共历史或备份。
- 沿用现有分派。手动 `investBriefPrepare / Preview / Generate` 均使用同一 `scope`，字段 `codes` 为当前跟踪池中 1～40 个不重复的证券代码，`limit` 为 0～5 份公开原件。旧手动调用不带 scope 时沿用跟踪池和 5 份上限，新页面显式传入，初始排除隐藏项。0 表示仅日线。预览可返回 `existing` 供重开相同快照，否则需有效单次票据。范围、材料版本、模型变化均不可复用旧预览。
- `investClockPreview` 仅正式区，使用独立的 scope、time、days、budget。时间为 UTC+8 的 17:15 至 23:59，天数含当天且最多 31 天，调用上限为 1 至授权天数。预览只在进程内保留 600 秒，最多 32 份。`investClockSet` 开启须带回相同字段、route 和 ticket。撤销只传 `enabled=false`，同时使未使用的设置预览失效。旧版无期限配置不续用。
- 计量单位是自动调用尝试次数。进入公共生成前先占用当日次数，失败不自动重试。关闭后不再发起后续调用，已发出的请求可能完成。模型路由变更、授权到期、预算耗尽、选定证券移出时停止或要求复核。正式用户的本机配置独立于投资逻辑库，恢复副本不自动继承授权。
- 每期只保存实际引用、原件覆盖、缺失和范围。按证券采用当日最后覆盖该证券的简报，移除或换版的材料不再成为当前追问依据。手动与自动各自确认，均不读取私人账本。

<a id="modules"></a>

## 建议的技术模块组织

以下列出已有入口及候选拆分。新增文件仅为建议，优先扩展现有模块，避免为每个概念单独建文件。

```text
app/
│
├── invest.js
├── invest.css
├── invest_ai.js
├── invest_brief.js
├── invest_market.js
├── invest_chart.js
├── invest_data.js
├── invest_research.js
├── invest_filings.js
├── invest_quant.js
├── invest_portfolio.js
│
├── invest_ui.js                 雾紫公共组件
├── invest_workspace.js          研究任务及上下文
├── invest_evidence.js           证据与计算详情
├── invest_report.js             报告和版本比较
├── invest_industry.js           产业研究
├── invest_experiment.js         量化实验界面
│
├── invest_ai.py
├── invest_brief.py
├── invest_store.py
├── invest_reading.py
├── invest_filings.py
├── invest_disclosure.py
├── invest_schedule.py
│
└── investment/
    ├── __init__.py
    │
    ├── research_cases.py        研究课题
    ├── research_runs.py         任务执行和状态
    ├── research_plan.py         研究计划
    ├── research_ai.py           AI 调用和输出核验
    ├── research_evidence.py     原始证据与计算
    ├── research_reports.py      报告与版本
    ├── discovery.py             每日主动发现
    ├── company_research.py      公司研究流程
    ├── financial_quality.py     财务质量研究
    ├── comparisons.py           同行对比
    ├── industry.py              行业研究
    ├── relationships.py         产业链关系
    ├── experiments.py           实验组织
    ├── factors.py               因子与公式
    ├── validation.py            历史验证
    ├── portfolio_risk.py        组合风险
    ├── research_feedback.py     反馈管理
    │
    └── 现有业务模块继续复用
```

### 技术实施原则

1. 保留现有 Python、原生 JavaScript、CSS、SQLite 和 WebKit 技术体系。
2. 保留 `Invest.register()`、`view()`、`bind()`、`dispose` 等现有页面组织方式。
3. 雾紫设计的组件及主题保持投资场景内部隔离。
4. 公共数据处理优先复用已有模块。
5. 新增模块按实际复杂度拆分。
6. 不直接复制三个外部项目的整套前端及服务端。
7. 核心业务数据由 Symbio 统一管理。
8. 避免为研究页面额外引入独立服务、独立端口和重复模型设置。
9. 图表、图标、字体及依赖应支持应用本地运行和打包。
10. 无真实模型、无联网数据时仍保留已有离线研究能力。

<a id="actions"></a>

## 建议新增的投资业务接口

以下名称为规划草案，开工时根据现有接口进一步对齐。

| 操作组 | 建议接口 | 主要用途 |
|---|---|---|
| 今日发现 | `investDiscover`、`investDiscoveryFeedback` | 查询和反馈研究线索 |
| 研究课题 | `investCaseCreate`、`investCaseList`、`investCaseRead` | 创建及查询课题 |
| 研究计划 | `investPlanPreview`、`investPlanGenerate` | 形成研究计划 |
| 任务执行 | `investRunStart`、`investRunRead`、`investRunCancel`、`investRunResume` | 任务状态、继续和取消 |
| 阶段研究 | `investStepPreview`、`investStepGenerate` | 分阶段研究授权及生成 |
| 证据 | `investEvidenceRead`、`investCalculationRead` | 原文核验和财务计算 |
| 同行比较 | `investCompare` | 财务指标与口径对照 |
| 研究报告 | `investReportRead`、`investReportSave`、`investReportCompare` | 报告及版本管理 |
| 研究追问 | `investFollowupPreview`、`investFollowupGenerate` | 携带当前上下文继续研究 |
| 行业研究 | `investIndustryRead`、`investRelationRead` | 产业链及关联 |
| 实验研究 | `investExperimentPlan`、`investExperimentRun`、`investExperimentReplay` | 实验及复现 |
| 私人研究 | 复用并扩展 `investLedger*` 操作 | 本人判断和私人研究 |
| 反馈管理 | `investResearchFeedback` | 研究质量反馈及偏好 |

[desk.py](../desk.py) 已经具备投资场景业务分派机制，新增投资操作可以在 [investment/__init__.py](./__init__.py) 的 `ACTIONS` 中显式登记。

只要保持现有契约，大多数业务操作无需逐个修改公共路由。

### 操作约束和兼容性

- 列表和读取操作限制在当前资料区及授权范围，长列表支持分页。读取历史结果不隐式触发模型请求。私人查询须先核权再检索。
- 创建、保存、启动、取消、恢复与反馈修改携带目标身份和必要版本。重复请求不产生重复任务。返回可读状态、已完成结果、缺口和可重试阶段，避免回显内部诊断。
- 涉及 AI 的计划、追问、实验解释一律执行预览和生成配对。实验参数经白名单校验及本人确认后才交本机计算。数据刷新和模型发送各自受权限控制。
- 公共变更按[主控协作表](ai-research-coordination.md)提交最小需求。研究档案、引用、原件、快照和加密判断的迁移与容量分开核算。按 [CT-05](ai-research-coordination.md#ct-05) 做旧档升级、缺件拒绝、损坏回滚和恢复后重新定位验证。

## INV-42～46 · 公司研究及财报精读的离线核对范围

- 公司研究计划的 options 按固定顺序选择 peers 和 receipts，四项必选。重新计算依赖和预览。明确越界表述有规则拦截，不能取代人工语义复核。同行比较的可用范围见下节。
- investReportSearch 使用 code、practice、query、versions。逐份核对本机报告与原件摘要，返回 coverage、hits、snapshot。investJointPreview 和 investJointGenerate 重新检索、验证快照和有序 picks。生成还需单次 ticket，回包经原件和引用核对。只发送选择的公开摘录、标识、期间、币种、页码及指令，OCR 与跨页原行需核页。票据不落库。
- investStatements 中 metrics 与 quarter 分别是累计和单季，期末余额不作差，非完整季度或缺相邻累计期不计算流量。按原始输入计算，净现比的同比为百分点。旧快照不回填。A 股现金流表读取 SALES_SERVICES、TOTAL_OPERATE_INFLOW、TOTAL_OPERATE_OUTFLOW 三个可选列，未接通真实服务核验。港股不映射这些列。
- diagnostics 区分缺项、触发与未触发。收支两期各自核平后才拆解净额变化。应收余额与销售收现单列。资产负债率同比增加至少 5 个百分点为本版观察线，信用减值按有符号损益为负且低于同期筛查。其余沿用财务雷达的净现比低于 70% 或利润增长而经营现金流下降、应收或存货为正增长且快于营收至少 15 个百分点、非经常损益绝对额占正归母利润至少 20%。这些是可调整的本机筛查条件。AI 仅对完整定位的原句提出假设、反证与待查问题，用户确认后调用一次。

## INV-47～49 · 本机研究与单轮 AI 复核

- investStatements 返回 comparisons，按原文和主题提取目标、展望和后续线索。investCommitmentPreview / investCommitmentGenerate 的可选 focus 指定唯一目标，绑定快照和可定位的引文。未确认项目身份时保留延期措辞，不能据此认定同一项目延期。
- investPeerMatrix 使用主标的版本和至多三家同区在列股票，覆盖三年同期的净现比、合并净利润、经营现金流、应收账款。对照矩阵与反证共用比较条件。仅在本机按报告期末手录有来源的汇率试算，估值按全年营业收入 ×（1 + 增长率）× 假设归母净利率 × 倍数。初始 0%、10%、15 倍，用于演示参数敏感性。investPeerPreview / investPeerGenerate 只发送选中指标的本期可比原值和公开口径，不发送手填参数、分组或混币金额。
- investCounterStudy 接收 code、term、claim、until。回款、支付、趋势、目标、同行分别使用 collection、payment、trend、goal、shared。目标带 track，同行带 peers 和 metric。until 为 current 或不晚于当前的东八区时间。按三表 seen、原件 created、披露和收录时点筛选。仅有日期时延至次日，港股三表无披露时间时以本机版本首次收录为界。按公司和报告期归组，重引不增加组数。缺失定位仅显示原表字段。结果包括范围、版本快照、证据时点、依据、来源和缺口。
- investCounterPreview / investCounterGenerate 核对公开快照，按候选任务提出两项不同问题，共同覆盖所有方向性引用。无方向依据不允许调用。三组 AI 操作均沿用公共 investReading 和单次票据，生成后重新核验，问题含义仍需人工复核。原研判文本只在本机显示。通过现有账本入口单独解锁后查看当前证券的复核队列。此处不保存报告、不创建或改写个人判断。

## INV-50 · 交互报告

investReportDraft 从已完成的 run、revision 和可选 peers 生成 book、digest 及 revision，已存版本直接读取。investReportSave 核对相同范围和摘要，兼容原有 run、revision 调用。正文保存在既有公开报告记录内，包含章节、引用、图表输入与冻结的公开补充数据。investReportList 保持摘要清单，investReportRead 单独返回 book。禁用委托正文保存，不覆盖旧版。研究计划中排除的核查不会自动加入。本机整理过程不调用模型。

## INV-51 · 已存报告更新与追问

- investReportSources / Excerpts 限当前资料区、主证券和已保存的报告。对研究截止后可见的新收录原件，核对披露版本、归属与文件指纹。选择非 OCR 页内的一段，最多 420 个字符。每份原件只取一次，每轮最多追加 12 份。
- investReportUpdate 以 id、file、page、selection 重建文稿并返回差异和摘要。investReportAppend 额外核对 digest 后追加，重复请求返回原结果。investReportCompare 沿 previous 读取前版，核对新增及移除的材料、章节、原值、公式输入与原 AI 文字。补件保留原研判时点，不自动替换财报或重做研究。新研判及其本轮补件可能都有相同的版本序号，读取和比较始终按报告标识与直接前版定位。
- investReportAskPreview / AskGenerate 绑定草稿快照或存档标识、章节和段落、问题、1～12 条依据及可选的上一轮讨论。编辑后重新预览，逐次通过公共 investReading 单次票据确认。只把所选依据作为事实来源，段落须保留全部引用。前端在取消上轮任一依据时清除上轮讨论。原件和计算依赖在本机核对，未勾选的计算输入不会附加发送。回复只允许定性解释、待核点与所选引用编号。自动校验不能判断解释是否成立。仅在阅读状态中保留最近一次问答，不写进报告、个人账本或任务。

### INV-53 · 由公开报告起草个人判断

- `investReportIdeaPreview / Generate` 使用 `investReading`。客户端仅指定已保存报告、版本、证券与 1～8 个证据编号。服务端重读当版原件及快照，校验票据和输出引用。候选只在本轮界面暂存，不保存为报告或判断。
- `investLedgerIdeaDraft / Save` 新增 `report` 来源，沿用加密授权、账本版本和来源指纹。后端检查本人确认、成立和失效条件、每条引文方向与跟踪复查日。新版本沿用原依据。公开档案、提示词与页面恢复状态均不接收个人判断。返回原报告先锁定账本。

### INV-52、54 · 公司索引与报告比较

- `investCompanyArchive` 限当前资料区及证券全码。按 category、subject、offset 每次返回最多 24 条。仅收录已授权的公开研究摘要，不扫描私人账本。任务必须唯一匹配证券。报告反查既有摘要与原件指纹。
- `investReportUpdate / Compare` 共用 changes.analysis，包含 revised、multiples、views、gaps。按同证券、同标题、同期间唯一匹配修订，不能确定对应关系时分列。引文依据按内容和版本指纹比较。仅少量明确等价写法可归为措辞调整，疑义保留两段原文待核。
- 可选 extras.valuation 由服务端生成并在重开时核对。采用截止时点可见的本地价格、已披露股本、汇率与同版报表，限可复算的 PE 和 P/CF 滚动十二月值。股类混合、缺件或分母非正不输出对应倍数。无记录的旧档按原结构读取。补件沿用原值，新研究可更新观察时点。只在勾选对应依据并单次授权后向模型传递公开数值及公式。

### INV-55～57 · 投资侧已落地的操作

- 复用 `investLedgerFocus`、个人简报预览与生成、`investLedgerReviewDecision`。净现比以同一合并口径的经营活动现金流量净额和净利润按原值核对。低于 80% 是可选的个人复核条件。无可靠分母或原文时保留未知。AI 仅在授权后处理匿名变化标签，决定由本人确认。
- `investLedgerCalendar` 按 code 返回事项、原日期、当前日期、来源和快照。`investLedgerCalendarEdit` 校验账本授权、rev、snapshot 和 item。create、move、finish、reopen 写入账本密文内的 researchCalendar，不改公共任务、判断或历史报告。
- `investResearchLibrary` 是公开只读查询。除 op、scene、practice、code 外只接受 category、subject、offset、start、until、source、state。每页 24 条。起始日含当天，截止分钟按北京时间计入并以当前时刻为上限。披露按 observation 和 as_of，原件须同时有已见披露及本地入库记录。回链以截至该时点的报告版本为准。无可核实时间的记录不参加历史查询。
- `investLedgerIdeas` 可另带 history，内含 code、subject、until。校验账本会话与版本后只返回匹配的判断版本和本次筛选，无任务候选。私有检索词不进入公开索引、研究计划或场景恢复状态。清除筛选仍经授权。

## P4 投资侧已接入的操作

沿用 invest 场景、资料区和现有分发。以下操作名省略前缀 `invest`。公开课题使用 notes 的 `industry-v1`，不绑定单一证券。保存核对课题版本与内容摘要，选材需匹配当前披露版本和原件页段。仅取本机已收录披露，不抓取行情。

- `IndustryRead / IndustrySave` 读写课题及最多 24 个企业环节。`IndustryMaterials / IndustryPage / IndustryPin / IndustryUnpin` 维护五章选材。每章至多 12 条。被关系引用的最后一处材料须先解除关系。
- `RelationRead / RelationSave / RelationRemove` 维护试制、供货、技术合作或应用。一条关系最多六条材料。人工勾选加同句检查构成展示门槛，方向和语义仍需人工复核。原文变更、到期或无支持降级。`IndustryMatrix` 按主公司、年度、指标返回口径差异、可比样本及依据。
- `IndustryImpact` 核对事件来源与起点，双向沿已录关系逐跳回查，每个环节取待核跳数最少、其次总跳数最少的一条路径。关系起始或关联材料日期晚于事件日时单列。使用当前可见材料，按日比较，不能替代历史时点回放。返回路径摘要 stamp。线索不计算损失。
- `IndustryPreview / IndustryGenerate` 复用 investReading 单次票据。章节勾选或服务端按事件、目标及 stamp 重建最多八条公开依据。仅保存符合格式并引用授权材料的核查与反证问句，事件须引用 E1。发送前和回写时再核对版本。历史保留当时路径、材料与引用，引用校验不证明语义。
- `LedgerIndustry` 仅在解锁后校验账本 token 和 rev。独立 selection 含课题 id、rev、root、ref、stamp。重算路径后在本机比对当前各子账户正持仓，按证券代码去重。返回匹配公司与路径供私人视图显示，无账户名、数量、金额、权重或损失。无写回与外发。完整组合敞口另见 INV-72。
