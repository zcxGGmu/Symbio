# 投资、多 AI 后端、书籍阅读并行开发

批次 `parallel-43a1a3b` 由主控维护公共接口和最终集成。准备阶段只建立本地基线，保留原会话和现有代码。本批次的开发起点与交接办法如下。

## 联合试用验收 · 2026 年 12 月 27 日

本地分支 `integration/parallel-43a1a3b` 已在共同基线 `536f675` 上依次合入下列提交。首次试用快照为 `3cb7103`，原生验收修正后的运行代码为 `6d4abfd`。保留主线、各功能分支和原工作树，未推送、发布或替换现有应用。

| 模块 | 功能分支末次提交 | 本地合入提交 |
| --- | --- | --- |
| B · DSH 与 Codex 会话 | `b464af6` | `e5f0856` |
| A · [投资工作台 INV-29](../app/investment/status-2026-12-27.md) | `459203f` | `9716329` |
| C · [书籍阅读 R20](../app/books/R20.md) | `ac12b16` | `6b0e71f` |

### 公共改动与验证结果

- `037ed9d` 补齐 22 个投资文件、16 个书籍文件，含两本固定样书。仅按清单装配运行文件，在隔离 Python 和空白用户目录下检查首次写入、重启读取、静态资源、投资数据源、模拟账户、阅读和 Codex 面板。
- `f311923` 将书库逻辑快照接入全局备份，沿用书库 1–9 版校验与重建。恢复含书库的 ZIP 时按[使用指南](../USER_GUIDE.md)中「本地存储和备份」一节明确指定正式库或练习区。未加密的 ZIP 包含原书、私人批注和研读记录，未保存的输入留在当前页面。测试覆盖旧档、错区、损坏、超限、报告修订、失败清理和独立副本恢复。
- `e3adbf6` 恢复时核对所有历史投资原件与数据库引用。即使同时移除了 PDF 和清单项也会拒绝恢复。两区分别验证合成书库与加密账本，验证未完成模拟委托恢复后重复结算只记一次。
- `e449a43` 接入阅读的写入和草稿状态。验证切场景、切区、返回组件、备份、关闭请求及等待期间新写入。取消后保留输入、焦点和光标。
- `3cb7103` 修正原基线同样可复现的知识目录排序测试。分开两条样本的时间，保证测试执行实际移动。保留业务逻辑和所有断言，正序、逆序各通过 5 次。

### 已验收范围及试用条件

从 Git 导出的干净副本通过 **760 项 Python 测试和 20 个 Node 脚本**。临时 HOME 使用本机 PyYAML 和 PyMuPDF 1.26.5，PDF 测试无跳过。源码启动器及两个辅助程序通过 `codesign --verify --deep --strict`。无窗口 WebKit 使用非持久存储、随机回环端口和合成资料，走通七个投资页面、两区书库、EPUB、PDF、Codex 草稿往返及页面创建的备份恢复。没有向模型或行情源发起真实请求。

本机试用输出是集成目录内的 `联合试用-3cb7103/`，由启动器与清单文件组成，未纳入 Git。保留目录结构。先保存当前阅读内容并退出原客户端，再从试用目录启动，避免占用同一桌面端口。试用目录有独立的本地资料路径，仍可能共享 macOS 与 WebKit 的用户偏好。优先在练习区试用。

### 原生桌面验收

原阅读客户端退出后，分时使用上述试用目录。原生验收发现并修正两处提示。`454c127` 更新书库导入、导出和全局备份说明，提醒用户妥善保管未加密的备份。`6d4abfd` 提示未保存的阅读内容可能丢失，避免把在当前窗口内暂存的练习草稿误报为已放弃。试用目录沿用原名，164 个运行文件已逐一与修正后的代码核对。

- 在练习区保留一条未保存的判断，分别尝试切换场景、切换资料区、切换组件、备份、关窗和退出。每次只出现一次确认，取消后可在原输入框继续编辑。打开设置时场景快捷键未绕过保护。确认切到投资后，浏览模拟终端的研究、资讯、量化、组合和盯盘，再回到阅读。
- 保存练习摘记和 PDF 第 2 页书签，用 ⇧⌘B 备份，正常退出并重启。试用版正式库书架为空，切回练习区可续读原页，书签和摘记仍在。导入 EPUB 样书，打开脚注并切到第 2 章。复测修正后的离开提示和取消行为。
- 从阅读组件画布依次切换 Codex、DSH 和 Codex，核对原生输入栏、模型选项和返回阅读的入口。未发送消息。
- 再用 ⇧⌘B 备份，按练习区恢复至全新临时目录。核对两本样书的原件、两处进度、书签、摘记和原生会话文件，并确认投资库重建。按正式库恢复同一备份会被拒绝，未产生恢复目录。

真实行情覆盖、正式资料和真实模型质量留待单独验收。源码试用版依赖本机 Python 环境。独立安装版的 PyMuPDF 分发、许可和原生库签名尚未验证。业务 AI 统一调度另行规划，聊天后端选项仅用于已接入的会话。

以下保留准备阶段的起点、分工及复核流程。

## 先核对起点，再接续已有会话

| 项目 | 约定 |
| --- | --- |
| 准备前的主线 | `main` 与本地跟踪的 `origin/main` 均为 `43a1a3b12a5240a96c7298d2b19b7726a3577f6a`。这是审查起点，尚无本轮公共接口。 |
| 创建 Worktree 时选择 | 本地分支 `baseline/parallel-43a1a3b`。完整共同提交用 `git rev-parse refs/heads/baseline/parallel-43a1a3b` 获取。主控在准备提交完成后固定此引用，后续不在其上开发。 |
| A 投资 | `codex/parallel-43a1a3b/invest`。接续已有投资会话，现有投资工作台已在起点内。 |
| B 多 AI 后端 | `codex/parallel-43a1a3b/ai-backends`。新会话，从公共契约开始。 |
| C 书籍阅读 | `codex/parallel-43a1a3b/books`。接续已有阅读会话的设计和后续成果，沿用 `read`。 |
| 集成 | 预留 `integration/parallel-43a1a3b` 给主控。功能分支、集成分支和独立工作树由后续阶段建立。 |

准备时，A、C 的会话目录都指向同一处 Symbio 主目录，Git 只登记了一棵工作树。现有专用投资终端已提交，阅读场景仍显示通用画布。阅读会话里的设计上下文需保留。未跟踪的 `docs/linyujia-study/` 不属于本批次。

1. A、C 进入下一次写入前，先确认当前工作保存点。核对原会话的提交、暂存、未暂存和新文件。工作树只继承已提交快照，聊天记录和设计稿需在原会话保留或单独交接。原目录仍有在途变更时，先由原作者按范围保存，不能用整树复制、重置或自动暂存迁移。
2. 在 Codex 中以**本地基线分支**创建独立工作树。不要选择当前工作区副本或远端跟踪分支。在新目录先运行下列只读检查，并按根目录 [AGENTS.md](../AGENTS.md) 补齐起点检查。

   ```sh
   git rev-parse --show-toplevel
   git worktree list --porcelain
   git status -sb -uall
   git branch --show-current
   git rev-parse HEAD refs/heads/baseline/parallel-43a1a3b
   ```

3. 新工作树须与主目录及另外两个路径不同，初次检出应干净，最后两行 SHA 一致。在独立目录内如处于 detached HEAD，才用 `git switch -c` 加上表中的对应分支名。已在正确分支直接沿用，已有同名分支时先核实归属。不要在主目录切换或强制重建。恢复开发时用 `git merge-base --is-ancestor baseline/parallel-43a1a3b HEAD` 核对历史并检查增量，无须回到初始提交。
4. 若原会话在基线后又产出了提交，主控先核对其 SHA 和文件差异。已包含的成果跳过，仅将确认属于该任务且缺失的增量交接到对应分支。A、C 在各自路径核实通过后再并行写入。B 无须等待业务数据。

## 代码与数据归属

路径相对仓库根目录。每行是该会话的可写范围，未列出的共享入口由主控处理。

| 会话 | 可写模块与测试 | 数据约定和限制 |
| --- | --- | --- |
| A | 新模块放 `app/investment/`。继续维护现有 `app/invest.js`、`app/invest.css`、`app/invest.py`、`app/invest_*.js`、`app/invest_*.py`、`app/test_invest*`。不要创建与 `invest.py` 同名的包。 | 使用 `desk.root()/投资/market.sqlite3`。保留标的、价格、事件、更新和笔记表及原件引用。按证券代码、日期、来源及证据版本区分记录。新增表或字段要兼顾旧库与导出、恢复。不得改写阅读目录或后端配置。 |
| B | 新建 `app/ai_providers/` 存放适配器。可修改公共文件 `app/engine.py`、`app/model_selection.py` 中的路由和调度，以及 `app/test_ai_providers*.py`、`app/test_model_selection.py`、`app/test_remote.py`。保持公开签名和 DSH 行为。 | 路由描述区分后端、服务商、型号、能力和配置版本。优先复用模型选择机制。无业务表，不能读写行情库或书库，不将认证信息放入资料、备份、日志或前端。 |
| C | `app/books/`，包括 `entry.js`、`__init__.py` 和后续书籍模块。测试使用 `app/test_books*.py`、`app/test_books*.cjs`。 | 新书库预留 `desk.root()/书籍/`，建议先按书籍 ID 和版本保存元数据，以内容版本、章节及区间定位进度、批注和引文。原件与摘录分开。已有任务、布局和会话继续使用 `read`。不写入 `review/knowledge`、投资库或全局模型设置。 |

**主控持有的公共文件**包括 `app/Symbio.m`、`scenes.py`、`visuals.js`、`index.html`、`app.js`、`board.js`、`boards.py`、公共 CSS、`settings.*`、`server.py`、`desk.py`、`restore_backup.py`、`chat.*`、`conversations.py`、`dialogue.py`、`native_host.py`、原生桥、`app/packaging/`、`dsh-core/`、`workspace/`、共享测试、依赖与本批次文档。A、C 无需直接改公共文件。B 在表中两处公共文件内独占实现变更，接口变化须先与主控对齐。

工作台开发者提出公共变更时，提供所需的文件路径、加载先后、操作名、输入输出、迁移或备份格式和一条复现命令。主控统一更新静态资源白名单、脚本顺序、打包清单及测试。源码目录存在文件不会自动让 WebKit 或安装包加载它。禁止用目录遍历、任意模块导入或开放文件服务绕开白名单。

## 导航与请求如何接入

### 场景与页面

- [Symbio.m](../app/Symbio.m) 的 AppKit 侧栏、快捷键和 [scenes.py](../app/scenes.py) 已有 `invest`、`read`。WebKit 中的 [app.js](../app/app.js) 管理 `S`、`scene`、`view`、`practice`，`sync()` 取服务端快照并应用场景顺序。`home() → setMain() → Board.follow()` 决定页面。沿用这条链，保留九个场景及顺序偏好。
- A 继续在 `#investment` 的 Shadow DOM 内通过 `Invest.register(name, module)` 组织页面。保留 `Invest.components()`、返回终端和原生会话。`invest_reading.py` 处理上市公司披露，归 A。
- C 的 [entry.js](../app/books/entry.js) 已在应用启动前加载。未注册时显示原画布。C 可在该文件末尾的 `DOMContentLoaded` 回调里调用一次 `BookDesk.register(render)`。仅 `read` 的 `home` 挂载专用视图。`render({host, practice, signal, components})` 在 `#books` 内渲染。使用局部样式和捕获的资料区，监听 `abort` 清理资源，异步结果返回时核对 `signal.aborted`。`components()` 打开原有画布，工具栏可返回阅读页。两个方向均检查忙碌和未保存编辑。编辑任务、其他场景和切区时清理旧视图。
- `knowledge_reading.js`、`knowledge_region.js`、`knowledge_session.py`、`readingFocus` 属于复盘下的知识收集。需要复用 PDF 或检索能力时先约定只读调用。阅读新视图不能接管其会话、聚焦状态或区域上传。

### 服务端与 AI

- 本机 Python 服务通过 [server.py](../app/server.py) 校验来源与请求头。[desk.action](../app/desk.py) 在请求线程中选择资料区，并在返回或异常后恢复。新操作分别登记到 [investment.ACTIONS](../app/investment/__init__.py) 与 [books.ACTIONS](../app/books/__init__.py)，格式为显式的 `{操作名: handler}`，`handler(d)` 返回可序列化结果。两个表初始均为空。已有投资操作优先，不能用重复登记覆盖。
- A 新操作使用 `invest*` 前缀和 `scene='invest'`，C 用 `book*` 和 `scene='read'`。前端调用 `api(op, {...payload, scene}, zone)`，传入布尔资料区。新操作拒绝缺失、错配的场景或非布尔资料区。处理函数还需校验对象归属、权限、版本和内容。后台线程显式传入已核实的根路径或资料区。
- A、C 使用 [AI 接口与离线示例](ai-provider-interface.md) 的 `engine.preview`、`engine.generate` 和 `ai_mock.mock_text`。场景负责选材、复核和保存，B 负责适配器。投资定时授权与模型绑定，不能随切换后端继续生效。原生 DSH Web 与多轮对话保持原路径。

## 并行测试与本机隔离

| 资源 | 约定 |
| --- | --- |
| 单元测试 | A、B、C 各自在自己的目录和进程中运行，不需要常驻端口。本机 HTTP 测试沿用 `ThreadingHTTPServer(('127.0.0.1', 0), server.Local)`，读取 `server_port` 后测试并关闭。 |
| 桌面端 | 主服务固定 `127.0.0.1:18761`，AppKit 会校验来源。DSH Web 使用 `28770–28789`，阅读正式和练习分别为 `28771/28778`，投资为 `28772/28779`。完整客户端分时运行，不同时启动多份或改端口、关闭别人的实例。 |
| 资料与数据库 | 源码版的 `engine.STORAGE` 是当前项目根，安装版使用用户应用支持目录。用 `TemporaryDirectory` 配合 `patch.object(desk, 'DATA', Path(tmp)/'data')` 隔离每次测试。正式区取 `desk.DATA`，练习区取其下的 `练习区`。不复制主目录的本地资料、备份、凭据、模型或定时任务。 |
| 状态和缓存 | 公共任务、经验和评价使用版本化 JSON 与 `rev`。页面数据按场景、资料区和对象 ID 隔离。偏好键沿用 `invest.*`，书籍用 `books.*`。独立 Git 目录无法隔离相同来源的 WebKit 存储、原生偏好或用户目录。测试替换这些依赖，使用合成缓存和独立临时目录。 |
| 备份 | 投资沿用 `invest_store.archive/restore` 与附件校验。新书库在公共备份、恢复白名单和往返测试完成前只使用合成资料，不能声称已可恢复。新增迁移或备份格式由主控核对版本和冲突。 |

在仓库根目录执行各组检查。后续新测试也要加入各自的验收记录。

```sh
# A
(cd app && python3 -B -m unittest discover -p 'test_invest*.py')
node app/test_invest.cjs
# B
(cd app && python3 -B -m unittest test_ai_contract test_remote test_model_selection test_chat test_invest_brief)
# C
(cd app && python3 -B -m unittest test_board test_workbench_routes test_ai_contract)
node app/test_workbench_routes.cjs
node app/test_scene_order.cjs
# 主控
(cd app && python3 -B -m unittest discover)
for testfile in app/test_*.cjs; do node "$testfile" || exit 1; done
out="$(mktemp -d)" && /bin/zsh app/build-mac.sh "$out/Symbio.app" && /usr/bin/codesign --verify --strict "$out/Symbio.app"
```

准备前在 `43a1a3b` 的干净副本中发现 `test_knowledge_organize.Organize.test_mixed_siblings_shared_item_and_backup` 对临时目录中的默认顺序敏感。在系统临时目录中，目录「乙」已按目标顺序排列，现有逻辑跳过写入，测试期待显式顺序。同一单测改用 P5 临时目录时通过。保留原断言，集成时对照失败位置和内容，新失败单独处理。构建输出放临时目录，避免覆盖仓库内的 `Symbio.app`。

## 交付与集成

本轮只做准备，不推送。后续按 [仓库约定](../AGENTS.md) 逐项验证、按路径提交。核对上游和包含的完整历史，避免把本地保留提交随其他任务推送。功能会话交付时记录实际路径、分支、基线与最终 SHA、涉及文件、测试和结果、模拟与真实验证范围、待接入资源及未同步项。

主控在各任务停止写入后，按固定提交核对 `git diff --name-status baseline/parallel-43a1a3b...<提交>`、未跟踪依赖和越界修改。在集成分支依次验收，已在基线中的投资功能不重复合并。

1. **B → 公共 AI 层**。先验证旧 DSH、无配置、确认票据、失败路径、模型切换和定时授权。真实调用须有明确授权和可用环境。
2. **A → 投资增量**。用现有场景检验兼容性，复测证据引用、数据版本、行情备份与资料区隔离。
3. **C → 阅读增量**。复测阅读和画布互返、任务编辑、旧请求清理、备份恢复以及知识收集互不干扰。
4. **联合回归**。检查侧栏排序、设置、两个资料区、两个工作台连续切换、离线错误和资源清单，运行全套测试、构建与签名校验。若 B 尚未就绪，A、C 可先用 Mock 验收，真实后端联调仍列为待办。主线前进时核对新增提交并重测。
