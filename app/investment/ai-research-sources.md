# Symbio · AI 深度投研工作台 V2.0｜三方项目与复用边界

[总计划](ai-research-plan.md) · [雾紫对话](ai-research-ui.md) · [开发任务](ai-research-tasks.md) · [技术契约](ai-research-contract.md) · **三方参考** · [验收标准](ai-research-qa.md) · [主控协作](ai-research-coordination.md) · [交接记录](ai-research-log.md)

> 本表保留 V2.0 采用的研究方法与产品方向。三方仓库是设计参考，当前未引入代码、依赖、数据、工具或服务。本表不保证上游每项功能都能直接运行，也不代表两市数据已获授权。

## 三个开源项目的深度融合定位

三个项目的研究方法将通过 Symbio 自有的工作台、数据层、AI 接口和交互体系统一呈现。

| 能力 | daily_stock_analysis | Vibe-Research | Vibe-Trading | Symbio 目标体验 |
|---|---|---|---|---|
| 每日主动发现 | 核心参考 | 市场复盘 | 研究监控 | 今日发现 |
| 自选与行情 | 多源行情、技术分析 | 自选与个股概览 | 市场数据分析 | 智能盯盘 |
| AI 对话 | 多轮问股 | 研究 Agent | 自然语言研究 | 雾紫对话 |
| 公司基本面 | 综合分析 | 分阶段深度研究 | 基本面研究方法 | 公司研究档案 |
| 公告与财报 | 新闻和公告关联 | 报告及资料研究 | 结构化研究 | 财报精读与证据核验 |
| 多角度研究 | 多种分析策略 | 多空辩论 | 多智能体研究 | 支持证据与反证核查 |
| 产业研究 | 行业及热点 | 产业链分步研究 | 跨资产研究方法 | 产业链研究 |
| 自然语言量化 | 策略问答 | 对话式回测 | 研究实验室 | 假设验证 |
| 因子研究 | 因子辅助分析 | 选股条件核查 | 因子研究与比较 | 因子库与实验配置 |
| 历史验证 | 历史表现分析 | 回测结果可视化 | 样本外、滚动验证、复现 | 量化研究实验室 |
| 组合风险 | 持仓分析 | 持仓及复盘 | 组合研究 | 私人组合研究 |
| 长期记录 | 历史分析报告 | 研究资料库 | 实验档案 | 个人研究记忆与判断复盘 |

参考项目为 [daily_stock_analysis](https://github.com/ZhuLinsen/daily_stock_analysis)、[Vibe-Research](https://github.com/simonlin1212/Vibe-Research) 和 [Vibe-Trading](https://github.com/HKUDS/Vibe-Trading/)。

具体实施时优先吸收成熟的研究流程、算法定义、数据组织方式和交互方法。涉及源码复用的部分单独核对许可证、版本、依赖和维护成本。

特别是 Vibe-Research 与 Vibe-Trading 存在部分回测代码渊源，后续应统一使用 Symbio 的历史验证体系，避免同一项实验出现多套计算口径。[回测来源说明](https://github.com/simonlin1212/Vibe-Research/blob/main/backtest/NOTICE.md)

## 选取与取舍

可从已确认原型（本地归档）首页「三方融合」直接走查。三个参考方向共用一个投资工作台。以下入口验证的是本地设计取舍，固定版本及源码核查见本文末，数据服务实际覆盖仍待验证。

| 参考方向 | 在确认版中怎么试 | 正式版保留的边界 |
|---|---|---|
| daily_stock_analysis | 今日发现 → 触发依据 → 公告与资讯 → 深入研究，另查盯盘与提醒规则 | 以已收录的资料解释触发原因，合并转载。模拟开关不能启动后台推送 |
| Vibe-Research | 计划删减步骤 → 三表原页 → 同行口径 → 反证 → 章节报告 → 新版差异，再看产业路径 | 将引用收在可展开的原件和计算内。无出处的判断和产业关系只作待核线索 |
| Vibe-Trading | 任务分步展开和重试 → 单次事件或实验 → 样本分组／因子成本 → 冻结、复算及比较 | 只运行受约束的本机计算。演示的合成收益、费用和固定参数不作为真实历史结果 |
| Symbio 既有基础 | 资料库回看 → 解锁模拟账本 → 复核本人判断 → 周月年复盘 | 继续复用原件、账本及市场身份能力。研究报告和个人决定分别保留版本 |

| 参考方向 | 用户在 Symbio 中看到的结果 | 投资侧承接 | 明确边界 |
|---|---|---|---|
| daily_stock_analysis | 一条发现说明为何出现、影响哪家公司、依据何时更新，可继续追问 | [UI-04](ai-research-ui.md#ui-04)、[UI-05](ai-research-ui.md#ui-05)、[UI-06](ai-research-ui.md#ui-06)，INV-37～41 | 沿用本机跟踪范围。默认不开启定时调用，不继承外部推送、行情凭据或交易信号 |
| Vibe-Research | 可编辑公司研究计划，逐步核对三表与引用、展开反证、生成带版本的报告，继续到产业研究 | [UI-02](ai-research-ui.md#ui-02)、[UI-07](ai-research-ui.md#ui-07)～[UI-12](ai-research-ui.md#ui-12)，INV-42～62 | 用现有票据分阶段确认。角色不代表多个独立信息源，转载不增加证据权重 |
| Vibe-Trading | 先区分证据验证与统计实验，再把自然语言转为可审阅参数，复算冻结样本并解释局限 | [UI-13](ai-research-ui.md#ui-13)、[UI-14](ai-research-ui.md#ui-14)，INV-63～73 | 限定因子和配置，复用本机计算。禁止执行模型生成的代码或连接实盘 |

## INV-30 固定参考快照

2026-12-27 按 GitHub 的 main 引用读取提交、目录、许可证及下列文件。三个提交的 UTC 提交日均为 2026-12-26。链接固定到完整提交。只查阅公开文本，未安装、运行或复制上游代码，未取行情、财报、账户或密钥。下面的“源码”表示能定位到实现，“文档”表示作者描述的工作方法。测试链接只说明有对应案例。

### 主动发现 · daily_stock_analysis · `80f0582`

- **源码**　[编排和新闻证据](https://github.com/ZhuLinsen/daily_stock_analysis/blob/80f05822397445f4fffb12cea18c8a6f7b871705/src/core/pipeline.py#L68-L76)、[行情管理器](https://github.com/ZhuLinsen/daily_stock_analysis/blob/80f05822397445f4fffb12cea18c8a6f7b871705/src/core/pipeline.py#L525)、[A 股日线](https://github.com/ZhuLinsen/daily_stock_analysis/blob/80f05822397445f4fffb12cea18c8a6f7b871705/data_provider/akshare_fetcher.py#L661)、[港股日线](https://github.com/ZhuLinsen/daily_stock_analysis/blob/80f05822397445f4fffb12cea18c8a6f7b871705/data_provider/akshare_fetcher.py#L1015)、[按股票池和日期抑制启动重复执行的测试](https://github.com/ZhuLinsen/daily_stock_analysis/blob/80f05822397445f4fffb12cea18c8a6f7b871705/tests/test_schedule_startup_dedup.py#L112-L166)。两市请求分流可定位。来源切换的实际延迟、字段完整度、不同渠道重发同一公告的归并效果未验证。
- **取舍**　INV-37～41 复用本机跟踪池，以原件与更正版本合并转载。对同一日、范围和授权去重，变更来源时保留失败与截止日。排除外部推送和交易信号。测试用重复线索、过期缓存和更正件。
- **门槛**　[MIT](https://github.com/ZhuLinsen/daily_stock_analysis/blob/80f05822397445f4fffb12cea18c8a6f7b871705/LICENSE)（ZhuLinsen）。[第三方说明](https://github.com/ZhuLinsen/daily_stock_analysis/blob/80f05822397445f4fffb12cea18c8a6f7b871705/THIRD_PARTY_NOTICES.md)单列 AlphaSift，[筛选目录](https://github.com/ZhuLinsen/daily_stock_analysis/blob/80f05822397445f4fffb12cea18c8a6f7b871705/src/services/screening/LICENSE)有 Apache-2.0 文件。[依赖](https://github.com/ZhuLinsen/daily_stock_analysis/blob/80f05822397445f4fffb12cea18c8a6f7b871705/requirements.txt)含 AKShare。[配置示例](https://github.com/ZhuLinsen/daily_stock_analysis/blob/80f05822397445f4fffb12cea18c8a6f7b871705/.env.example)列有 `TUSHARE_TOKEN`、`GEMINI_API_KEY`、`TAVILY_API_KEYS` 等，依所选服务而定。本轮均不配置。

### 分阶段核验 · Vibe-Research · `e7de9a2`

- **文档**　[公司研究](https://github.com/simonlin1212/Vibe-Research/blob/e7de9a2095c54ed78c24f12b24ac7cf901be07c4/.agents/skills/company-research/SKILL.md#L19-L83)按阶段检查材料、标识证据与计算，[产业链](https://github.com/simonlin1212/Vibe-Research/blob/e7de9a2095c54ed78c24f12b24ac7cf901be07c4/.agents/skills/industry-chain/SKILL.md)另有核查方法。流程定义不能证明模型能正确引用原页或独立验证产业关系。
- **源码**　[巨潮公告检索](https://github.com/simonlin1212/Vibe-Research/blob/e7de9a2095c54ed78c24f12b24ac7cf901be07c4/.agents/skills/data-access/scripts/sources/cninfo.py#L21-L40)及[披露易业绩公告](https://github.com/simonlin1212/Vibe-Research/blob/e7de9a2095c54ed78c24f12b24ac7cf901be07c4/.agents/skills/data-access/scripts/sources/hkex.py#L33-L69)可定位。港股样例 `00700`、`00005` 见[文件开头](https://github.com/simonlin1212/Vibe-Research/blob/e7de9a2095c54ed78c24f12b24ac7cf901be07c4/.agents/skills/data-access/scripts/sources/hkex.py#L1-L4)，为上游记录。不能据此把业绩公告视为完整年报。
- **取舍**　INV-42～62 采用阶段检查、反向线索和缺件标记。本机独立绑定证据、页码与计算，权限按实际发送逐次预览。用合成公告及原件测试，暂缓外部工具执行。
- **门槛**　[MIT](https://github.com/simonlin1212/Vibe-Research/blob/e7de9a2095c54ed78c24f12b24ac7cf901be07c4/LICENSE)（simonlin1212）。[回测移植说明](https://github.com/simonlin1212/Vibe-Research/blob/e7de9a2095c54ed78c24f12b24ac7cf901be07c4/backtest/NOTICE.md)列出 Vibe-Trading 的早期提交 `002373e`，保留[上游许可](https://github.com/simonlin1212/Vibe-Research/blob/e7de9a2095c54ed78c24f12b24ac7cf901be07c4/backtest/LICENSE.upstream)。不重复引入回测实现，也不把两者算成独立验证。[取数依赖](https://github.com/simonlin1212/Vibe-Research/blob/e7de9a2095c54ed78c24f12b24ac7cf901be07c4/.agents/skills/data-access/scripts/requirements.txt)含 requests、pandas、AKShare 等。上述披露易检索路径不要求账户，不能推及其他工具、模型或数据再分发权。

### 实验复现 · Vibe-Trading · `e3cc15a`

- **源码**　[冻结输入和时区](https://github.com/HKUDS/Vibe-Trading/blob/e3cc15a0ad9f6f67dceba9d36f0fafbbd9f293e8/agent/backtest/frozen.py#L23-L150)、[容量与成本](https://github.com/HKUDS/Vibe-Trading/blob/e3cc15a0ad9f6f67dceba9d36f0fafbbd9f293e8/agent/backtest/factor_costs.py#L160)、[A 股约束](https://github.com/HKUDS/Vibe-Trading/blob/e3cc15a0ad9f6f67dceba9d36f0fafbbd9f293e8/agent/backtest/engines/china_a.py#L23-L62)、[港股分钟量与覆盖检查](https://github.com/HKUDS/Vibe-Trading/blob/e3cc15a0ad9f6f67dceba9d36f0fafbbd9f293e8/agent/backtest/loaders/_hk_minutes.py#L12-L120)。[滚动验证回归案例](https://github.com/HKUDS/Vibe-Trading/blob/e3cc15a0ad9f6f67dceba9d36f0fafbbd9f293e8/agent/tests/test_walkforward_empty_training_regressions.py)和[因子研究契约](https://github.com/HKUDS/Vibe-Trading/blob/e3cc15a0ad9f6f67dceba9d36f0fafbbd9f293e8/agent/src/skills/factor-research/references/research_contract.md)分别作为测试和文档参考。港股分钟处理不能证明有完整港股历史成分或财务时点。
- **取舍**　INV-63～73 沿用 Symbio 受限参数、本机冻结和复算。用合成日历、缺失退市样本和成本扰动区分探索与留出结果。排除生成代码执行、实盘和上游运行时。
- **门槛**　[MIT](https://github.com/HKUDS/Vibe-Trading/blob/e3cc15a0ad9f6f67dceba9d36f0fafbbd9f293e8/LICENSE)（Vibe-Trading Contributors）。[NOTICE](https://github.com/HKUDS/Vibe-Trading/blob/e3cc15a0ad9f6f67dceba9d36f0fafbbd9f293e8/NOTICE)与 [Qlib158 说明](https://github.com/HKUDS/Vibe-Trading/blob/e3cc15a0ad9f6f67dceba9d36f0fafbbd9f293e8/agent/src/factors/zoo/qlib158/LICENSE.md)另列 Apache-2.0 和归属。其他因子目录及依赖需按实际文件复核。[运行配置](https://github.com/HKUDS/Vibe-Trading/blob/e3cc15a0ad9f6f67dceba9d36f0fafbbd9f293e8/pyproject.toml)要求 Python ≥3.11 且 <3.15，含 pandas 等，与本次测试的 Python 3.9.6 不同。冻结文件可离线研究，实源和模型的授权、密钥依服务另核。

### 两市独立核验边界

| 检查 | A 股 | 港股 |
|---|---|---|
| 标的与公告 | 保留 .SH、.SZ、.BJ 市场后缀。巨潮检索需再校验证券、期间和更正链 | 保留前导零与 .HK，分别核对披露时间、末期业绩公告和正式年报，非自然财年不可直接对齐 |
| 金额与可用时间 | 逐份确认单位、合并口径、披露与本机收录时间，重述保留旧版 | 区分报价币与列报币，同币比率先算，跨币项缺同日历史汇率则留空 |
| 实验样本 | 历史成分、退市、停牌、公司行动与交易日历需独立数据 | 另核半日市、停牌和每手变化，分钟记录不能代替历史样本 |

表中为 Symbio 必须验证的输入条件。两市均未核实真实服务覆盖、使用额度、缓存、模型外发和再分发权限。CT-08 确认前仅用合成材料。三个根许可不覆盖全部依赖和市场数据。若改变“仅借鉴流程”的决定，按具体文件重新核对许可、署名、NOTICE、依赖与维护成本，报 CT-04、08、10。
