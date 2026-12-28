# Symbio 投资工作台 V2.0 · INV-79 主控集成与联合验收交接单

2026-12-28 · `workbenches-0497373` · 功能 B · 保留 `invest` 场景 · 雾紫对话

**主控回填 · 本地集成**　投资合并提交 `cdba7ba` 已修复公共错区恢复和 25 项装配缺失，接入草稿、忙碌与隐藏保护。纳入内容视频后的联合复测、实际覆盖和待验范围见[集成记录](../../docs/workbenches-integration.md)。下表和第 1～3 节保留交接时的失败与复现方式。以当前代码复跑时，错区应拒绝，清单应无缺项，公共恢复用例已进入常规发现测试。

| 顺序 | 主控负责的文件与任务 | 合入前可复现的现象 | 放行条件 |
|---|---|---|---|
| 1 · [恢复](#restore) | `app/restore_backup.py` 和公共恢复测试，CT-05、12 | 正式转练习、练习转正式都错误产出独立副本 | 两个错区都拒绝、无残留，同区可用，旧档兼容 |
| 2 · [安装清单](#package) | `app/packaging/build.py`、`smoke.py`，CT-03、04 | 67 项投资运行文件中缺 25 项。旧入口可开，容量查询导入失败 | 清单零缺漏，候选安装副本逐文件一致，断开源码仍能重启、读档 |
| 3 · [生命周期](#desktop) | `app/app.js`，必要时 `app/Symbio.m` 及公共测试，CT-06、12 | 投资已提供状态，公共备份、离开与退出尚未采纳 | 草稿、忙碌、切区、隐藏、关闭、取消与焦点通过原生实测 |
| 4 · [联验](#accept) | 隔离集成树、公共路由、安装、原生桥及全局回归，CT-13 | 已测投资模块，整机尚未签收 | QA-01～36 逐项回填，M1～M4 有证据和限制，主控决定是否放行 |

## 接手范围和版本

- 同仓库投资分支 `codex/workbenches-0497373/invest-ai`，位置 `~/.codex/worktrees/a647/Symbio`。主控使用自己的集成目录，勿切换或改写投资工作树。旧批次的 A/B/C 分工不适用。
- 共同基线 `0497373e8874459beea28e84307a92e7b6e98add`。INV-78 文档 `be9c99d`。本次运行代码截止 `6f4d01f`，含新增联验测试的核验快照 `da129c75dce00d58373600b563639c7021cdc650`。本文随其后的文档提交交付。接手时另记分支最新完整 SHA。
- 需接入基线以来的**全部投资运行增量**。到测试快照共有 55 个新增或修改的运行文件、36 个变动测试文件。只接 INV-79 几笔会漏掉业务模块。勿整目录复制。共享导航、路由、AI、备份、原生桥、打包和最终集成归主控。
- 分支未设上游，含限定本地的准备提交 `852ee45`、`bfc6bf0`、`532383e`。先按根 AGENTS 核对全部历史和差异，在集成树按已确认范围选取增量，排除限本地历史和未授权材料。不得把含上述祖先的历史直接推送，勿把投资分支直推 main。本文不授权发布、替换正式应用或使用正式资料。

从同仓库任意工作树只读定位。路径均相对仓库根，后面的测试按说明进入 `app/`。

```sh
git rev-parse --show-toplevel
git status -sb -uall
git worktree list --porcelain
base=refs/heads/baseline/workbenches-0497373
invest=refs/heads/codex/workbenches-0497373/invest-ai
git rev-parse "$base" "$invest"
git merge-base --is-ancestor "$base" "$invest"
git log --oneline "$base..$invest"
git diff --name-status "$base" "$invest"
git show "${invest}:app/investment/ai-research-inv79.md"
```

<a id="restore"></a>

## 1　先修公共备份恢复

**复现不依赖真实账户。** 在已包含投资改动的干净副本运行下列命令。不要在用户资料目录上试错。单独调用脚本会多跑两条公共入口测试，这两条不能被普通发现回归替代。

```sh
(
  set -e
  export HOME="$(mktemp -d)"
  export TMPDIR="$HOME"
  cd app
  python3 -B test_invest_handoff.py -v
)
```

现况为同区 2 项通过，`PublicRestore.test_formal_to_practice` 与 `test_practice_to_formal` 报 `ValueError not raised`，退出码 1。使用无书库的合成 ZIP，防止书库提前拒绝错区而掩盖投资路径。已有资料与先前成功的副本不应受到影响。本次仅在临时根复现，未发生原库覆盖。

**最小变更**　在 [restore_backup.py](../restore_backup.py) 的 `restore(file, output, *, practice=None)` 中找到投资分支。当前快照第 63 行遗漏已校验的目标。请在原有新建目录及异常清理范围内透传参数。

```diff
-                    invest_store.restore(folder,data)
+                    invest_store.restore(folder,data,practice=practice)
```

- `False` 为正式、`True` 为练习、`None` 为未指定。不能把 False 折成空值，也不能从 ZIP 名、文件夹名或当前窗口猜区。保留书库的显式选区规则。请主控明确无目标和无标记旧档的提示及允许范围，未核区的副本不能声称已通过指定区校验。
- 投资侧 [invest_store.py](../invest_store.py) 已在事务内核对带区研究记录、归档结构和关联对象。活动库读取及重新备份都会拒绝错放的带区研究。管控范围包括运行、报告、发现、行业和实验，不能据此宣称无标记的旧档也都可判区。
- 继续由公共入口核对 ZIP 条目、清单、摘要、附件和书库，失败只清理本轮新建目录。无需在公共层重新实现研究和实验校验。模拟补传目标后 4/4 通过。公共文件尚未修改，最终必须去掉模拟，原命令退出码 0。
- [单库测试](../test_invest_flow.py) 保持原库账本解锁，验证旧授权不能用于副本。备份 ZIP 本身未加密，已存公开研究、问题、原件和其他业务资料可能可读。交接仅给合成资料和脱敏结果，不传用户备份。

| 必做复测 | 操作和通过条件 |
|---|---|
| 两个正确目标 | 各自同区恢复，原研究、两版报告与两份 PDF 原件一致，重备份比对逻辑成员。正式和练习同名课题相互独立 |
| 两个错误目标 | 在已有成功副本的输出目录再做两次反向恢复。均在产出可用副本之前拒绝，目录集合及原备份内容不变 |
| 旧档和组合备份 | 无区标记旧库、带书库及加密账本、模拟账户和原生会话分别验证。重开需重新解锁。未完成模拟结算不得重复。恢复不自动续发 AI |
| 损坏和资源限制 | 移除旧 PDF 并重做清单、改摘要、混区、篡改引用或实验附件、超容量、写入中断。不得截断、覆盖或遗留半成品。磁盘不足请在受限测试卷单独验证 |
| 升级与回退 | 保留只读原备份及原程序。恢复到新目录，经完整检查后再切换隔离副本。若失败，停止使用候选版，保留原库和原程序，仅记录脱敏失败信息。不要把升级后的库直接交旧程序写入 |

<a id="package"></a>

## 2　补齐安装清单并查真实副本

本批次沿用现有前端登记。实际顺序为 `invest_market.js → invest_chart.js → invest.js → invest_research.js → invest_quant.js → invest_portfolio.js → invest_data.js → invest_ai.js → invest_filings.js → invest_brief.js`，均为 defer。Shadow DOM 使用 `invest.css`。当前 [index.html](../index.html) 和 [server.py](../server.py) 的这 11 项静态登记通过。不得增加通用文件服务、任意操作或第二个投研入口。

**清单缺口**　请在 [packaging/build.py](../packaging/build.py) 的 `APP_FILES` 现有投资条目后逐项加入以下 25 项，保留旧条目。不要按目录通配打包。

```text
investment/company_archive.py investment/comparisons.py investment/counter_review.py
investment/discovery.py investment/event_study.py investment/experiment_archive.py
investment/experiment_review.py investment/experiments.py investment/factors.py
investment/industry.py investment/industry_metrics.py investment/portfolio_risk.py
investment/relationships.py investment/report_ideas.py investment/research_ai.py
investment/research_archive.py investment/research_calendar.py investment/research_changes.py
investment/research_evidence.py investment/research_reports.py investment/research_runs.py
investment/research_versions.py investment/simulation.py investment/stability.py
investment/validation.py
```

在干净集成源码根运行。第一条严格命令目前报告 25 个缺件，退出码 1。修复后应为 0。第二条只读比对实际候选包，先把 `BUNDLE` 改成隔离安装的应用路径。禁止指向日常安装版。

```sh
(
  set -e
  export HOME="$(mktemp -d)"
  export TMPDIR="$HOME"
  cd app
  python3 -IB test_invest_payload.py
  BUNDLE="/隔离验收目录/Symbio.app"
  python3 -IB test_invest_payload.py --payload-app "$BUNDLE/Contents/Resources/payload/app"
  /usr/bin/codesign --verify --deep --strict "$BUNDLE"
)
```

- 预期投资运行文件为 8 个顶层 Python、48 个包内 Python、10 个 JS、1 个 CSS。排除 `test_invest*`、原型 HTML、走查脚本、文档、截图、模拟模型和测试材料。保留旧五页模拟终端和 CSV。真实产品里的体验地图可用，原型独有的模拟回包、跳步造数据及演示切换按钮不得混入。
- 当前清单独立装配后 `investSources`、`investPaperList`、`investStore` 可用，`investCapacity` 导入 `research_archive` 失败。请在 [smoke.py](../packaging/smoke.py) 覆盖新增懒加载路径，并在安装包自带解释器、断开源码、空白用户目录下执行首次与重启两轮。静态资源逐个核对响应类型和内容。
- [清单测试](../test_invest_payload.py) 的普通单测会仅在临时目录补齐指定 25 项，跑本机 `-ISB` 两个进程，每次在两区分别调用 Sources、PaperList、Store、Capacity、Discover、RunList、ReportList、IndustryRead、ExperimentList，共 36 次。该演练通过与正式清单仍失败可以同时成立。真实副本检查比对运行文件字节，不会启动候选应用。

<a id="desktop"></a>

## 3　接入公共离开保护并核对原生体验

### 主控最小接口

当前 [app.js](../app.js) 的 `sync`、`leaveReader`、`createBackup`、`SymbioDesktop.closeState` 尚未检查投资状态。原生 [Symbio.m](../Symbio.m) 的 `windowShouldClose` 进入终止流程，`applicationShouldTerminate` 读取公共返回值。先沿用现有通道，无需新增公共 AI 接口或复制页面。

| 同步调用 | 使用时机 | 处理 |
|---|---|---|
| `Invest.closeState()` | 当前区切场景、切组件、切区、创建备份前 | `ready` 按现有逻辑继续。遇到 `draft` 合并离开提示，提醒临时输入不在备份内。遇到 `busy` 备份应等待或明确拒绝，允许安全后台运行的场景切换不得自动重发 |
| `Invest.closeState('window')` | 关窗、退出、整体重载 | 聚合窗口两区，忙碌优先。只返回 `busy`、`draft` 或 `ready`。禁止显示另一区的内容、标的、数量或账户。公共侧合并阅读、会话及布局状态，不得覆盖其他模块的 busy 或 saving |

- 在 `await flushWorkspace()`、获取切区快照等异步边界前后复查，在提交离开动作前统一确认一次。点击取消时不重建页面、不改导航、不关闭抽屉，恢复原输入焦点和选区。备份确认说明 ZIP 未整体加密且只含已保存内容。切区前按旧区核对，不能等 `practice` 被新值替换再查。
- 投资侧已加浏览器离开保护和同窗口返回位置。状态覆盖主问题、追问、队列人工输入、未确认实验编辑、部分可编辑字段，以及研判、简报、研读、同步和账本忙碌标记。它不覆盖所有弹窗选项和后台任务。公共端仍需核对服务端实际请求、写入与取消状态。详见[接口说明](ai-research-contract.md)。
- 当前草稿主要保留在内存，重启后仅承诺已保存研究可重开。原生会话不可自动接收草稿或私人账本。若隐藏窗口时 WebKit 未触发可见性事件，由主控协调原生通知和投资锁定回调，并在恢复前确认敏感视图已清除。

### 隔离安装副本操作单

在主控约定的独占时段验证。先确认原客户端不会竞争端口，使用空白测试用户和独立存储，核实原生偏好、WebKit 数据、备份路径、凭据和后台任务隔离。仅改终端 HOME 不足以证明 Finder 启动的应用已经隔离。全程用合成案例和受控离线替身，禁止把测试后端注册到正式产品。

| 编号 | 要做的动作 | 应看到的结果和证据 |
|---|---|---|
| D1 | 由原生侧栏进投资，切任务组件再回终端，开设置、返回、隐藏、唤回 | `invest` 只有一个入口，侧栏与画布焦点复原，其他场景布局无污染。记录窗口尺寸和应用版本 |
| D2 | 空库进模拟、临时 CSV，再切非空合成本机库 | 五页为盯盘、研究、资讯、量化、组合。七页前置 AI 投研、简报。行情回放、搜索、布局、主题与旧记录仍可用 |
| D3 | ⌘K 搜索，中文输入法回车选字，Shift+Enter 换行，Esc 逐层退出，切原生会话再返回 | 输入法不发请求。会话和弹窗优先处理按键。光标、触发按钮及研究位置正确，未选择的引用不传入会话 |
| D4 | 写未发送问题，选中第 2～6 个位置，尝试切组件、切区、备份、关窗和 ⌘Q，各取消一次，再确认 | 一次确认，取消不丢内容。切区后无前区草稿或金额。同一窗口返回可继续编辑，清空后无误报。确认退出前明确未保存输入可能丢失 |
| D5 | 研究忙碌时切场景，改材料、取消、等待迟到回复，重新进入相同公司和问题 | 原研究有真实步骤与错误原因，迟到结果不接管新草稿。没有重复提交、凭据回显、自动重试或跨区串写 |
| D6 | 浅深主题连续缩放，检查抽屉、图表、产业图与滚动。第 7 步报告第 5 章转行业、实验再返回 | 章节、证据版本、阅读位置正确。无工具遮挡、意外溢出或焦点丢失。人工检查原生最小及常用尺寸，窄于最小窗的宽度用隔离 WebKit 补测 |
| D7 | 解锁合成账本，打开详情，再隐藏窗口、切场景、切区、等待过期、退出重启 | 私人弹窗及金额清空，重新授权前无法搜索私人内容或看到命中数。公开历史路径、日志及全局记忆不含私人材料 |
| D8 | 用应用备份快捷键生成两区 ZIP，重启并按指定区恢复到新目录 | 归档版本可重开，未保存输入不在 ZIP。按第一节重做反向恢复、损坏件、旧版兼容与重解锁 |

<a id="accept"></a>

## 4　联合验收方式与证据

### 投资侧已执行

环境为 macOS 27.0、Python 3.9.6、Node v24.24.0。临时 HOME、临时研究库、合成披露与行情、离线模型替身。测试中的证券代码仅作标识。未使用真实资料与服务。未运行完整桌面、安装包、定时任务或全项目回归。

| 证据 | 已核对 | 边界 |
|---|---|---|
| `04c7ef0` [双区测试](../test_invest_handoff.py) | 同区读回、原件、再备份一致。错放的活动库不能读出或再备份 | 公共错区仍失败，详见第 1 节 |
| `1270331` [装配测试](../test_invest_payload.py) | 25 项补件演练、脚本顺序、静态白名单、两次隔离进程 | 实际清单仍失败，详见第 2 节 |
| `6f4d01f` [导航](../test_invest_navigation.cjs) · [草稿](../test_invest_mist.cjs) | 组件往返、分区状态、忙碌优先、取消与选区。非持久 WebKit 另走 12 步、长文第 5 章滚动 169 像素和复盘离开锁定 | 12 步使用合成接口重放。未接原生退出 |
| `87319f3` [同库联动](../test_invest_flow.py) | 一个临时库含两版报告、行业关系、两市历史实验和诊断、加密判断、合成组合与复盘。复盘关联两版报告和一次实验，恢复后旧令牌无效，重解锁后内容一致，复算无模型请求 | Python 接口测试。行业课题与实验使用同一主证券和样本池名，不证明任意跳转都保持上下文 |
| `da129c7` [WebKit 往返](../test_invest_webkit.py) | 用恢复库实点今日发现、计划、授权、回答、研究记录、版本比较、原值抽屉。核对同一问题和证券。预览零发送，确认一次，旧版第 86 页与新版补件第 2 页均匹配 | 真实 WKWebView 及投资 JS/CSS，测试管道直连 `desk.action`。替代公共 HTTP 和原生外壳。PDF 使用合成文本定位，未测真实渲染与 OCR |
| 干净副本 | 514 项投资 Python 正序 28.395 秒、逆序 28.194 秒，各通过一次，13 个 Node 脚本通过。另跑 16 项恢复、装配和联动子集通过 | 公共严格检查和 macOS 往返分别单跑，不能据单元测试全部通过签收安装版 |

从干净集成源码根复跑。WebKit 单独执行，依赖本机 macOS、Clang、Cocoa 与 WebKit，编译和临时库均在临时目录。无这些条件时记录未执行。两条公共严格检查按第 1、2 节分别执行，不得跳过。

```sh
(
  set -e
  export HOME="$(mktemp -d)"
  export TMPDIR="$HOME"
  cd app
  python3 -B -m unittest discover -p 'test_invest*.py'
  for script in test_invest*.cjs; do node "$script"; done
  python3 -B test_invest_webkit.py
)
```

### 完整投研路线

依据[操作基准](ai-research-ui.md#reference)、[合成口径](ai-research-qa.md#example)与[原始判据](ai-research-qa.md#cases)。通过桌面实际点击，从同一证券、同一问题开始。每步记录研究编号、版本、所用时点和返回位置，避免把不相关的独立截图当成连续流程。引导序号不代表 AI 的真实进度。截图仅使用合成资料。

| 步骤 | 操作与预期 |
|---|---|
| 01～03 · 发现、任务、回答 | 从“利润增长，为什么经营现金流反而下降？”进入。去重后带入证据。编辑计划并排除同行，预览不含被排除材料。先拒绝再授权，分别看到本机核对、AI 分析与反证、引用核验和保存。逐项重开步骤产物 |
| 04～06 · 原文、同行、反证 | 2025 合成净现比为 32.21 ÷ 61.75，显示 52.16%。分别回查第 90、86 页。应收增加 88.20 − 61.40 = 26.80，核对第 82 页。检查港股列报币、财年、缺汇率和未证实解释。历史截止前看不到未来补件 |
| 07 · 报告 | 保存 12 章 v1，再用补件第 2 页的 18.40 亿元生成 v2。重开两版，v1 不出现新增数字，净现比不变。比较和追问均绑定正确版本，重复保存不增版 |
| 08～09 · 行业与实验 | 第 5 章进入产业链，逐边查双方依据。试制不推成量产，待核边不算已证实敞口。从行业假设转实验，确认参数、冻结历史、查看留出与敏感度、复算和 AI 诊断。缺历史成分拒绝严格验证。经研究路径返回原章 |
| 10～12 · 组合、判断、复盘 | 先锁定，再本人授权。缺汇率不合并总资产。净现比低于 80% 只触发一次复核，取消不修订，确认后原判断仍可查。周、月、年复盘独立显示经营结果、判断质量和账本盈亏。退出引导不触发写入或 AI |
| 自由路径及重启 | 补走自选盯盘、公告资讯、研究资料库。重启、同区恢复和错区反例后重新核对研究记录、待办、图表、原文与旧实验。旧实现指纹变动时保留只读结果，禁止强制重算覆盖 |

### 主控其他协作与签收表

| 归属 | 联验内容 | 重点案例 |
|---|---|---|
| CT-01、02 | 单轮预览、票据绑定、互斥、取消、预算、超时和失效。切后端不得继承旧授权。仅模拟定时授权，不启动实际任务 | QA-10～13、23、32、33 |
| CT-03、04、06 | 清单和真实桌面，16 个视图、12 类弹窗抽屉、主题、缩放、输入法及退出 | QA-22、25～31、34、36 |
| CT-05、07、12 | 恢复、版本链、附件、加密分区、原始 PDF 与跨页扫描。验证随包解析和页图能力，能力不足明确降级。确认知识和会话不能自动取得私人记录 | QA-09、14、15、20、21、31 |
| CT-08 | 供应商口径、A/H 覆盖、披露时间、退市与公司行动。真实资料、凭据和模型需另行授权，未授权时填写未验证 | QA-01～08、16～19 |
| CT-09、10 | 当前无新增跨工作台授权或图形依赖。后续主动共享或引入公共依赖再评审，避免额外打包或外发 | 按需 |
| CT-11 | 长任务取消与恢复、冻结版本和资源。做长时内存、慢盘及中断复测，确认线程和临时文件回收 | QA-17～19、35 |
| CT-13 | 隔离安装、升级、回退、九场景与全局回归。核实阅读、知识、视频、原生会话、公共布局、备份无倒退 | QA-01～36，尤其 24、36 |

主控按根 AGENTS 执行全应用 Python、全部适用 Node 脚本、打包 smoke、签名和原生分时验证。保持离线，单列跳过原因和真实服务限制。按 [QA 交付要求](ai-research-qa.md#release) 核对事实来源、计算与恢复引用的分子分母，分母为零记录未覆盖。未授权调用、跨区泄漏、误收错证券或无效页码、缺数填零、未来资料倒灌及重复保存均应为零。

| 节点 | 放行前最低证据 | 当前 |
|---|---|---|
| M1 | 线索、选材、授权、进度、证据及历史重开 | 离线 WebKit 通过。真实后端未验 |
| M2 | A 股和两类港股列报路径、三表与旧版原文、报告比较 | 合成报表、引用与版本比较通过。真实原件未验 |
| M3 | 长期判断、反证、日历和行业关系的授权与证据链 | 离线关系、判断与复盘测试通过。整条原生交互未验 |
| M4 | 两市实验复现、复盘、升级与恢复、安装版实测和全局回归 | 临时库、应用副本及全局回归见集成记录。真实升级和回退未验 |

请按 [QA 记录格式](ai-research-qa.md#record) 逐项回填。一次测试失败应保留对应失败证据，修复后记录新提交和复测结果。任一公共阻断未消除时，保留 INV-34、35 含 35.8、77、78、79 的待验状态，按实际完成范围逐项签收。

```text
集成分支及完整 SHA / 应用版本 / 系统与硬件 / 测试日期
CT、INV、QA 编号 / 执行人 / 测试资料区及合成样本
操作路径 / 预期 / 实际 / 通过、失败或未验证
脱敏日志或截图 / 失败复现 / 修复提交 / 复测结果
剩余限制 / 责任方 / 是否放行及理由
```

历史证据见 [INV-77 走查](ai-research-inv77.md)、[INV-78 八项验收](ai-research-inv78.md)、[主控协作分册](ai-research-coordination.md)和[投资交接日志](ai-research-log.md)。以上所有本轮提交仅保留在投资分支，未进行远程同步、合并或发布。
