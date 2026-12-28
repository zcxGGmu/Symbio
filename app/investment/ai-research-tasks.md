# Symbio · AI 深度投研工作台 V2.0｜开发任务清单

[总计划](ai-research-plan.md) · [雾紫对话](ai-research-ui.md) · **开发任务** · [技术契约](ai-research-contract.md) · [三方参考](ai-research-sources.md) · [验收标准](ai-research-qa.md) · [主控协作](ai-research-coordination.md) · [交接记录](ai-research-log.md)

> 共 50 项正式任务，逐行记录状态。INV-35.1～35.8 是界面任务的内部拆分。阶段、任务编号与 V2.0 一一对应，历史 INV-01～29 见[旧任务表](README.md#plan)。

[P0 基础](#p0) · [P1 雾紫与发现](#p1) · [P2 深度研究](#p2) · [P3 判断](#p3) · [P4 行业](#p4) · [P5 实验](#p5) · [P6 复盘](#p6) · [P7 集成](#p7)

## 执行与验收

每行「走查」是本任务必须复现的具体操作或反例。以用户确认的原型（本地归档）定位入口，结合[逐面板规范](ai-research-ui.md#reference)和[复算基准](ai-research-qa.md#replay)执行。模拟数值仅用于合成用例。正式实现从实际资料和权限推导结果，不照搬原型的定时进度、硬编码回答和本地存储。该列不新增任务，不改变编号。

- [首批实施顺序](ai-research-plan.md#start)优先确认视觉。INV-30 完成后可先以合成材料做 INV-35 的展示与局部交互，P0 通过后接通实际流程。
- 每行的重点案例用于定位回归路径。还要满足该行功能标准、关联视图下的逐项检查和[质量要求](ai-research-qa.md#release)。INV-30 先记录旧功能表现和 QA-25 的目标画面，界面实现后由 INV-35 执行 QA-25。跨阶段案例先验证已实现部分，完整路径通过前保留未覆盖项。INV-77 覆盖 QA-01～36 全集。
- 用 ☐ 未开始、◐ 进行中、△ 待主控或待验证、☑ 已验收记录状态。受阻时写明 CT 编号、复现条件和可继续的部分。完成后在[交接记录](ai-research-log.md)登记验证依据和未同步项。
- 每阶段的协作列表列出主要依赖。新增运行文件都要经过 CT-03 或 CT-04 的相关检查，涉及私人资料时始终适用 CT-12，每个里程碑都需 CT-13 联合复核。

<a id="p0"></a>

## P0　基础架构、任务与可信数据

**任务范围　INV-30～34，共 5 项**

| 编号 | 开发任务 | 主要实现内容 | 完成验收标准 | 视图与重点案例 |
|---|---|---|---|---|
| <a id="inv-30"></a>INV-30 | ☑ [基线与设计规范固化](ai-research-baseline.md) | 核对原有功能、三方参考版本、许可证、雾紫 UI 设计、七页兼容关系 | 建立完整的能力及差异基线，记录现有测试结果。<br>**走查**　记录确认版指纹、五页／七页差异、三方版本和本机约束。归档演示不勾选本任务 | [视觉基线](ai-research-ui.md#visual) · [QA-22](ai-research-qa.md#qa-22) [QA-25](ai-research-qa.md#qa-25) |
| <a id="inv-31"></a>INV-31 | ☑ 统一研究任务 | 课题、运行、步骤、状态、取消、暂停、恢复、幂等 | 创建、查询、失败恢复和重复请求通过测试。<br>**走查**　把引导进度与实际执行进度分开。暂停不派发下一步，重启按原运行标识恢复 | [UI-02](ai-research-ui.md#ui-02) [UI-03](ai-research-ui.md#ui-03) · [QA-12](ai-research-qa.md#qa-12) [QA-13](ai-research-qa.md#qa-13) [QA-32](ai-research-qa.md#qa-32) |
| <a id="inv-32"></a>INV-32 | ☑ 统一证据与计算记录 | 证券、资料、版本、时点、页码、单位及计算关系 | 错引、错证券、错版本和不合规历史引用被拒绝。<br>**走查**　点报表第 82、86、90 页及净现比，分别得到原件定位与可复算的输入链 | [UI-02](ai-research-ui.md#ui-02) [UI-06](ai-research-ui.md#ui-06) [UI-07](ai-research-ui.md#ui-07) [UI-12](ai-research-ui.md#ui-12) · [QA-06](ai-research-qa.md#qa-06) [QA-10](ai-research-qa.md#qa-10) [QA-11](ai-research-qa.md#qa-11) [QA-31](ai-research-qa.md#qa-31) |
| <a id="inv-33"></a>INV-33 | ☑ AI 调用与授权适配 | 预览、票据、调用、预算记录、结果校验、路由变化 | 未授权调用为零，票据失效正确处理。<br>**走查**　编辑计划后重新生成授权预览。拒绝、撤权、超时和更换后端都不得发送旧请求 | [UI-01](ai-research-ui.md#ui-01) [UI-02](ai-research-ui.md#ui-02) [UI-03](ai-research-ui.md#ui-03) · [QA-12](ai-research-qa.md#qa-12) [QA-13](ai-research-qa.md#qa-13) [QA-23](ai-research-qa.md#qa-23) |
| <a id="inv-34"></a>INV-34 | △ 研究存储及恢复兼容，投资侧完成，待 [CT-05、12 联验](ai-research-coordination.md#p0-check) | 普通研究档案、私人资料、迁移、容量、备份校验 | 旧资料可用，合成研究记录往返恢复完整。<br>**走查**　用两版报告、同一原件及私人判断验证恢复。缺少被引用的原件须报出影响范围 | [UI-12](ai-research-ui.md#ui-12) · [QA-14](ai-research-qa.md#qa-14) [QA-15](ai-research-qa.md#qa-15) [QA-21](ai-research-qa.md#qa-21) |

### P0 完成条件

- 研究任务能够独立创建和恢复。
- 证据和计算关系具有稳定身份。
- 离线模型替身能够完整覆盖成功及失败流程。
- 主控已确认必要的存储、权限和接口边界。

**主控协作**　[本轮 P0 对接与复验清单](ai-research-coordination.md#p0-check) · [CT-01](ai-research-coordination.md#ct-01) · [CT-02](ai-research-coordination.md#ct-02) · [CT-05](ai-research-coordination.md#ct-05) · [CT-12](ai-research-coordination.md#ct-12)

<a id="p1"></a>

## P1　雾紫工作台与 AI 主动发现

**任务范围　INV-35～41，共 7 项**

| 编号 | 开发任务 | 主要实现内容 | 完成验收标准 | 视图与重点案例 |
|---|---|---|---|---|
| <a id="inv-35"></a>INV-35 | ◐ 雾紫工作台整体 UI | 顶部导航、侧栏、光环、配色、字体、组件、页面状态、浅深色模式 | 新建研究和对话首屏达到确认设计，原有入口可用。<br>**走查**　按确认版对照光环、四个快捷入口、发现卡、折叠侧栏及宽窄布局，保留桌面原有入口 | [UI-01](ai-research-ui.md#ui-01) [UI-02](ai-research-ui.md#ui-02) · [QA-25](ai-research-qa.md#qa-25) [QA-26](ai-research-qa.md#qa-26) [QA-27](ai-research-qa.md#qa-27) [QA-28](ai-research-qa.md#qa-28) [QA-29](ai-research-qa.md#qa-29) [QA-36](ai-research-qa.md#qa-36) |
| <a id="inv-36"></a>INV-36 | ☑ 自然语言研究入口 | 问题输入、证券识别、模式选择、材料选择、研究预览 | 八类研究模式正确分流，歧义问题可澄清。<br>**走查**　输入框选八种模式，快捷入口直达面板。模糊证券先澄清，组合未解锁时不取私人材料 | [UI-01](ai-research-ui.md#ui-01) [UI-02](ai-research-ui.md#ui-02) · [QA-25](ai-research-qa.md#qa-25) [QA-33](ai-research-qa.md#qa-33) [QA-34](ai-research-qa.md#qa-34) |
| <a id="inv-37"></a>INV-37 | ☑ 今日发现机制 | 行情、公告、财报、事件和已有复核事项统一归集 | 合成事件准确发现，转载和更正正确区分。<br>**走查**　同一公司年报与两条转载只保留一条发现。更正独立提示并回链旧版 | [UI-04](ai-research-ui.md#ui-04) [UI-05](ai-research-ui.md#ui-05) [UI-06](ai-research-ui.md#ui-06) · [QA-05](ai-research-qa.md#qa-05) [QA-06](ai-research-qa.md#qa-06) |
| <a id="inv-38"></a>INV-38 | ☑ 发现依据和优先级 | 触发原因、证据时效、影响范围、状态及反馈 | 每条发现能够回答为什么出现及依据是什么。<br>**走查**　关注、已处理和市场筛选独立变化，来源停更仍保留上次时间。显示触发规则、口径及涉及对象 | [UI-04](ai-research-ui.md#ui-04) [UI-05](ai-research-ui.md#ui-05) [UI-06](ai-research-ui.md#ui-06) · [QA-06](ai-research-qa.md#qa-06) [QA-07](ai-research-qa.md#qa-07) |
| <a id="inv-39"></a>INV-39 | ☑ 真实研究进度中心 | 任务列表、步骤详情、状态、重试、取消和恢复面板 | 进度真实，失败可恢复，无重复结果。<br>**走查**　在第二步模拟超时，只重试失败步骤。已完成步骤不重复，缺失材料显示已查但待补 | [UI-03](ai-research-ui.md#ui-03) [UI-05](ai-research-ui.md#ui-05) · [QA-12](ai-research-qa.md#qa-12) [QA-13](ai-research-qa.md#qa-13) [QA-32](ai-research-qa.md#qa-32) |
| <a id="inv-40"></a>INV-40 | ☑ 跨页面研究联动 | 行情、资讯、财报、报告、组合、实验之间传递上下文 | 返回位置正确，切换对象和资料区不串用。<br>**走查**　盯盘进入公告再返回，恢复证券和观察区间。跨财报、公式、追问保留资料版本与焦点 | [UI-01](ai-research-ui.md#ui-01) [UI-02](ai-research-ui.md#ui-02) [UI-05](ai-research-ui.md#ui-05) [UI-06](ai-research-ui.md#ui-06) · [QA-14](ai-research-qa.md#qa-14) [QA-26](ai-research-qa.md#qa-26) [QA-33](ai-research-qa.md#qa-33) [QA-34](ai-research-qa.md#qa-34) |
| <a id="inv-41"></a>INV-41 | ☑ 每日简报及授权控制 | 简报历史、范围设置、定时授权、预算、去重和失败提示 | 未开启时不运行，授权变化后正确停止或要求重核。<br>**走查**　手动简报与自动授权分开。关闭、撤销、切换模型后验证无新增未授权调用 | [UI-04](ai-research-ui.md#ui-04) · [QA-06](ai-research-qa.md#qa-06) [QA-23](ai-research-qa.md#qa-23) |

### P1 内部实施拆分

其中 `INV-35` 是本轮 UI 的核心任务，实际执行时拆为以下可独立验证的增量。

| 子任务 | 交付内容 | 独立验收 |
|---|---|---|
| <a id="inv-35-1"></a>INV-35.1 | ☑ 雾紫颜色、字体、间距、圆角和主题参数 | 浅深色覆盖正文、按钮、图表和状态，旧主题仍可选 |
| <a id="inv-35-2"></a>INV-35.2 | ☑ 新版顶部导航和场景兼容 | 本机行情库七页、演示和 CSV 五页均可达 |
| <a id="inv-35-3"></a>INV-35.3 | ☑ 研究侧栏及收起展开方式 | 收起、展开后保留课题、焦点和滚动位置 |
| <a id="inv-35-4"></a>INV-35.4 | ☑ AI 光环、输入框和新建研究页 | 合成首屏对照通过，输入法编辑和模板切换不丢字 |
| <a id="inv-35-5"></a>INV-35.5 | ☑ AI 回答容器及引用、图表、操作组件 | 回答中引用可达，图表、数据和来源一致 |
| <a id="inv-35-6"></a>INV-35.6 | ☑ 通用弹窗、抽屉、加载和异常状态 | 12 类面板逐一验证关闭、返回、重试和焦点恢复 |
| <a id="inv-35-7"></a>INV-35.7 | ☑ 不同窗口宽度及浅色、深色验收 | 按八个目标宽度检查浅深色，记录截图差异 |
| <a id="inv-35-8"></a>INV-35.8 | △ 原有导航、快捷键和投资布局兼容，投资侧完成，待 [CT-03、06、13](ai-research-coordination.md#desktop-check) | 搜索、布局、投资任务、原生会话和返回桌面均可用 |

上述子任务属于 `INV-35` 内部实施划分，不改变 50 个正式任务的总数。

### P1 完成条件

用户能够通过新版雾紫工作台完成第一次研究体验。

```text
打开投资工作台
→ 查看今日发现
→ 选择一个问题
→ 查看研究计划
→ 确认研究范围
→ 查看 AI 结果
→ 打开研究进度
→ 返回历史研究
```

**主控协作**　[CT-01](ai-research-coordination.md#ct-01) · [CT-02](ai-research-coordination.md#ct-02) · [CT-03](ai-research-coordination.md#ct-03) · [CT-04](ai-research-coordination.md#ct-04) · [CT-05](ai-research-coordination.md#ct-05) · [CT-06](ai-research-coordination.md#ct-06) · [CT-13](ai-research-coordination.md#ct-13)

<a id="p2"></a>

## P2　公司深度研究与财报核查

**任务范围　INV-42～51，共 10 项**

| 编号 | 开发任务 | 主要实现内容 | 完成验收标准 | 视图与重点案例 |
|---|---|---|---|---|
| <a id="inv-42"></a>INV-42 | ☑ 公司研究计划 | 动态选择研究步骤、编辑研究范围、显示材料需求 | 用户可以在研究开始前修改计划。<br>**走查**　云川六步计划保留必要步骤，取消同行后重算依赖和预览。已排除的步骤不得产生已完成结论 | [UI-01](ai-research-ui.md#ui-01) [UI-02](ai-research-ui.md#ui-02) [UI-03](ai-research-ui.md#ui-03) [UI-10](ai-research-ui.md#ui-10) · [QA-12](ai-research-qa.md#qa-12) [QA-32](ai-research-qa.md#qa-32) [QA-33](ai-research-qa.md#qa-33) |
| <a id="inv-43"></a>INV-43 | ☑ A/H 身份与资料核对 | 公司身份、上市证券、财年、币种、公告和原件来源 | 沪深港身份及多地上市证券准确区分。<br>**走查**　核实澄海港元报价、人民币列报。同名主体和多地上市不得仅凭名称绑定 | [UI-02](ai-research-ui.md#ui-02) [UI-05](ai-research-ui.md#ui-05) [UI-06](ai-research-ui.md#ui-06) [UI-07](ai-research-ui.md#ui-07) [UI-08](ai-research-ui.md#ui-08) [UI-10](ai-research-ui.md#ui-10) · [QA-02](ai-research-qa.md#qa-02) [QA-03](ai-research-qa.md#qa-03) [QA-04](ai-research-qa.md#qa-04) [QA-05](ai-research-qa.md#qa-05) [QA-10](ai-research-qa.md#qa-10) |
| <a id="inv-44"></a>INV-44 | ☑ 多财报联合研读 | 跨报告检索、选段、页码、原文及证据抽屉 | 重要引用可以回到正确原始资料。<br>**走查**　同科目跨年切换可查当年原页。对跨页原文标明覆盖范围，返回到原来的科目行 | [UI-02](ai-research-ui.md#ui-02) [UI-06](ai-research-ui.md#ui-06) [UI-07](ai-research-ui.md#ui-07) [UI-10](ai-research-ui.md#ui-10) [UI-12](ai-research-ui.md#ui-12) · [QA-05](ai-research-qa.md#qa-05) [QA-09](ai-research-qa.md#qa-09) [QA-11](ai-research-qa.md#qa-11) [QA-31](ai-research-qa.md#qa-31) |
| <a id="inv-45"></a>INV-45 | ☑ 多期财务分析 | 三表联动、多期趋势、累计值、单期值和图表 | 财务计算与既定合成案例完全一致。<br>**走查**　按原值算同比和百分点，图中 2023 年缺失项保留空缺，数字与表格同源 | [UI-02](ai-research-ui.md#ui-02) [UI-07](ai-research-ui.md#ui-07) [UI-08](ai-research-ui.md#ui-08) [UI-10](ai-research-ui.md#ui-10) · [QA-01](ai-research-qa.md#qa-01) [QA-04](ai-research-qa.md#qa-04) [QA-07](ai-research-qa.md#qa-07) [QA-08](ai-research-qa.md#qa-08) [QA-30](ai-research-qa.md#qa-30) |
| <a id="inv-46"></a>INV-46 | ☑ 财务异常核查 | 应收、存货、现金流、负债、减值及一次性损益 | 规则异常正确识别，缺失信息准确提示。<br>**走查**　拆解流入和流出，分别列出应收上升和销售收现增加。不得把应收变化直接当成主因 | [UI-02](ai-research-ui.md#ui-02) [UI-07](ai-research-ui.md#ui-07) [UI-09](ai-research-ui.md#ui-09) [UI-10](ai-research-ui.md#ui-10) · [QA-07](ai-research-qa.md#qa-07) [QA-08](ai-research-qa.md#qa-08) |
| <a id="inv-47"></a>INV-47 | ☑ 管理层经营承诺 | 历史目标、兑现、延期、最新表述及资料链接 | 能区分承诺、展望和无法验证的情况。<br>**走查**　区分有期限目标和一般经营展望，未披露量化标准时保留未验证 | [UI-02](ai-research-ui.md#ui-02) [UI-07](ai-research-ui.md#ui-07) [UI-10](ai-research-ui.md#ui-10) · [QA-05](ai-research-qa.md#qa-05) [QA-13](ai-research-qa.md#qa-13) [QA-20](ai-research-qa.md#qa-20) |
| <a id="inv-48"></a>INV-48 | ☑ 同行比较与估值情景 | 多公司矩阵、趋势、口径核对、估值参数及敏感性 | 图表、数字、币种和估值计算保持一致。<br>**走查**　四个同行指标联动图表，点任一单元格回原件。补汇率不改变同币种净现比 | [UI-02](ai-research-ui.md#ui-02) [UI-08](ai-research-ui.md#ui-08) [UI-10](ai-research-ui.md#ui-10) · [QA-02](ai-research-qa.md#qa-02) [QA-03](ai-research-qa.md#qa-03) [QA-04](ai-research-qa.md#qa-04) [QA-30](ai-research-qa.md#qa-30) |
| <a id="inv-49"></a>INV-49 | ☑ 多角度研究与反证 | 支持线索、反向依据、竞争解释、证据时点验证 | 反证有真实依据，重复来源不重复计入。<br>**走查**　切换披露前后，检查可见证据变化。转载和多角色重复使用同一来源不增加证明力 | [UI-02](ai-research-ui.md#ui-02) [UI-03](ai-research-ui.md#ui-03) [UI-09](ai-research-ui.md#ui-09) [UI-10](ai-research-ui.md#ui-10) · [QA-06](ai-research-qa.md#qa-06) [QA-07](ai-research-qa.md#qa-07) [QA-20](ai-research-qa.md#qa-20) |
| <a id="inv-50"></a>INV-50 | ☑ 交互式研究报告 | 结构化章节、证据、图表、未知项、保存及重开 | 可完成一次可追溯的研究报告。<br>**走查**　按 12 章查看草稿，未覆盖章节标原因。重复点击保存不产生两个新版本 | [UI-02](ai-research-ui.md#ui-02) [UI-10](ai-research-ui.md#ui-10) [UI-12](ai-research-ui.md#ui-12) · [QA-11](ai-research-qa.md#qa-11) [QA-21](ai-research-qa.md#qa-21) [QA-31](ai-research-qa.md#qa-31) |
| <a id="inv-51"></a>INV-51 | ☑ 报告追问与历史比较 | 新旧版本、材料增量、差异解释和连续追问 | 旧报告完整保留，变化有明确依据。<br>**走查**　补收 18.40 亿元样本后对比 v1 和 v2。旧版页码、旧结论不被新资料替换 | [UI-02](ai-research-ui.md#ui-02) [UI-10](ai-research-ui.md#ui-10) [UI-12](ai-research-ui.md#ui-12) · [QA-06](ai-research-qa.md#qa-06) [QA-13](ai-research-qa.md#qa-13) [QA-33](ai-research-qa.md#qa-33) |

### P2 完成条件

至少完整通过以下三类案例。

- A 股普通企业连续三年研究。
- 港股人民币或外币列报企业研究。
- A 股与港股同行财务对照研究。

第一条重点验收路径继续使用已确认原型中的盈利质量案例。

```text
发现利润与现金流分化
→ 修改研究计划与资料清单
→ 查看实际发送范围并确认
→ 检查阶段成果与资料缺口
→ 查看 AI 初步研究
→ 核对三张报表
→ 打开原始页码
→ 查看实际计算
→ 比较同行
→ 核查反证
→ 查看披露前后证据
→ 生成研究报告
→ 保存 v1 并从报告列表重开
→ 收到补充披露后保存 v2、比较差异并回查 v1
```

本阶段交付课题内的版本、引文和追问。跨公司统一档案、研究日历与本人复核在 P3 验收。

**主控协作**　[CT-01](ai-research-coordination.md#ct-01) · [CT-02](ai-research-coordination.md#ct-02) · [CT-03](ai-research-coordination.md#ct-03) · [CT-04](ai-research-coordination.md#ct-04) · [CT-05](ai-research-coordination.md#ct-05) · [CT-06](ai-research-coordination.md#ct-06) · [CT-07](ai-research-coordination.md#ct-07) · [CT-08](ai-research-coordination.md#ct-08) · [CT-13](ai-research-coordination.md#ct-13)

<a id="p3"></a>

## P3　长期研究档案与个人判断

**任务范围　INV-52～57，共 6 项**

| 编号 | 开发任务 | 主要实现内容 | 完成验收标准 | 视图与重点案例 |
|---|---|---|---|---|
| <a id="inv-52"></a>INV-52 | ☑ 公司长期研究档案 | 按公司、证券、主题归集报告、资料、任务和实验 | 能从公司档案访问全部已授权研究记录。<br>**走查**　由公司档案回到原报告、公告与实验。按上市证券区分同一公司不同市场资料 | [UI-10](ai-research-ui.md#ui-10) [UI-12](ai-research-ui.md#ui-12) [UI-15](ai-research-ui.md#ui-15) · [QA-14](ai-research-qa.md#qa-14) [QA-15](ai-research-qa.md#qa-15) [QA-21](ai-research-qa.md#qa-21) |
| <a id="inv-53"></a>INV-53 | ☑ 结构化个人判断 | 判断草稿、成立条件、失效条件、证据和复查时间 | 本人确认后才能写入正式判断。<br>**走查**　保存报告不自动写入我的判断。本人确认后才产生带条件与依据的版本 | [UI-09](ai-research-ui.md#ui-09) [UI-10](ai-research-ui.md#ui-10) [UI-15](ai-research-ui.md#ui-15) · [QA-15](ai-research-qa.md#qa-15) [QA-20](ai-research-qa.md#qa-20) |
| <a id="inv-54"></a>INV-54 | ☑ 新旧研究变化检测 | 财务变化、估值变化、资料修订及观点差异 | 能区别实质变化与措辞变化。<br>**走查**　对照原件、计算、解释、资料缺口的变动，明确列出没有变化的财务值 | [UI-06](ai-research-ui.md#ui-06) [UI-10](ai-research-ui.md#ui-10) [UI-15](ai-research-ui.md#ui-15) · [QA-06](ai-research-qa.md#qa-06) [QA-13](ai-research-qa.md#qa-13) [QA-20](ai-research-qa.md#qa-20) |
| <a id="inv-55"></a>INV-55 | ☑ 持续反证和复核 | 新资料匹配原判断、复核建议及用户决定 | 支持、削弱、冲突、未知状态清晰。<br>**走查**　净现比低于 80% 只触发一次复核，保留、修订、暂缓及取消各走一次 | [UI-04](ai-research-ui.md#ui-04) [UI-09](ai-research-ui.md#ui-09) [UI-15](ai-research-ui.md#ui-15) · [QA-07](ai-research-qa.md#qa-07) [QA-20](ai-research-qa.md#qa-20) |
| <a id="inv-56"></a>INV-56 | ☑ 研究日历与待办 | 公告时间、复核日、承诺截止、待补材料 | 已处理事项去重，未知日期明确显示。<br>**走查**　六月底回款待办关联来源。勾选待办不等于确认判断，重新安排不重复新增 | [UI-04](ai-research-ui.md#ui-04) [UI-15](ai-research-ui.md#ui-15) · [QA-06](ai-research-qa.md#qa-06) [QA-20](ai-research-qa.md#qa-20) [QA-23](ai-research-qa.md#qa-23) |
| <a id="inv-57"></a>INV-57 | ☑ 资料库检索及历史回看 | 关键词、时间、公司、来源、状态及历史截止查询 | 历史查询不含未来证据，隐私权限有效。<br>**走查**　按截止日、公司和资料类型联合查询。锁定内容不计入命中数，清筛选仍不泄露 | [UI-12](ai-research-ui.md#ui-12) [UI-15](ai-research-ui.md#ui-15) · [QA-13](ai-research-qa.md#qa-13) [QA-15](ai-research-qa.md#qa-15) [QA-35](ai-research-qa.md#qa-35) |

### P3 完成条件

从历史档案重开当时的研究，出现新反证后由本人选择保留、修订或暂缓。切区或锁定后不再显示私人内容。

**主控协作**　[CT-05](ai-research-coordination.md#ct-05) · [CT-06](ai-research-coordination.md#ct-06) · [CT-09](ai-research-coordination.md#ct-09) · [CT-12](ai-research-coordination.md#ct-12) · [CT-13](ai-research-coordination.md#ct-13)

<a id="p4"></a>

## P4　行业研究与产业链

**任务范围　INV-58～62，共 5 项**

| 编号 | 开发任务 | 主要实现内容 | 完成验收标准 | 视图与重点案例 |
|---|---|---|---|---|
| <a id="inv-58"></a>INV-58 | ☑ 行业研究课题 | 技术、产品、政策、行业和主题档案 | 能关联多家公司并独立保存。<br>**走查**　切换光学制造、工业机器人、先进封装，保留各自问题和关系选中状态 | [UI-11](ai-research-ui.md#ui-11) · [QA-16](ai-research-qa.md#qa-16) [QA-26](ai-research-qa.md#qa-26) |
| <a id="inv-59"></a>INV-59 | ☑ 行业材料和模板 | 需求、供给、技术、竞争和政策研究框架 | 各章节来源可查，缺口真实保留。<br>**走查**　供需、技术和竞争问题都能选择材料。没有依据的模板提示不能当事实 | [UI-11](ai-research-ui.md#ui-11) · [QA-05](ai-research-qa.md#qa-05) [QA-16](ai-research-qa.md#qa-16) |
| <a id="inv-60"></a>INV-60 | ☑ 产业链可视化 | 上下游关系、企业节点、关系证据和列表 | 每条已确认关系都能查看依据。<br>**走查**　图与列表选中同一关系，试制实线与待核虚线配合文字说明，窄屏可查原件 | [UI-11](ai-research-ui.md#ui-11) · [QA-16](ai-research-qa.md#qa-16) [QA-28](ai-research-qa.md#qa-28) |
| <a id="inv-61"></a>INV-61 | ☑ 跨公司与行业对照 | 财务、经营和行业指标对齐 | 不可比的指标准确隔离。<br>**走查**　同一行业内切换经营指标，先核对期间、单位和业务可比性，再展示公司差异 | [UI-08](ai-research-ui.md#ui-08) [UI-11](ai-research-ui.md#ui-11) · [QA-02](ai-research-qa.md#qa-02) [QA-04](ai-research-qa.md#qa-04) [QA-16](ai-research-qa.md#qa-16) [QA-30](ai-research-qa.md#qa-30) |
| <a id="inv-62"></a>INV-62 | ☑ 行业事件影响研究 | 事件、关系路径、公司和组合之间的关联 | 影响路径可追溯，推测与事实明确区分。<br>**走查**　模拟新品验收延期，逐跳展示证据和待核路径。未证实的客户关系不计确定损失 | [UI-06](ai-research-ui.md#ui-06) [UI-11](ai-research-ui.md#ui-11) · [QA-16](ai-research-qa.md#qa-16) [QA-20](ai-research-qa.md#qa-20) |

### P4 完成条件

从行业事件沿带有原始证据的关系找到关联企业，能在图和列表间切换，明确哪些关系尚待核实。

**主控协作**　[CT-03](ai-research-coordination.md#ct-03) · [CT-04](ai-research-coordination.md#ct-04) · [CT-08](ai-research-coordination.md#ct-08) · [CT-09](ai-research-coordination.md#ct-09) · [CT-10](ai-research-coordination.md#ct-10) · [CT-13](ai-research-coordination.md#ct-13)

<a id="p5"></a>

## P5　自然语言量化研究实验室

**任务范围　INV-63～70，共 8 项**

| 编号 | 开发任务 | 主要实现内容 | 完成验收标准 | 视图与重点案例 |
|---|---|---|---|---|
| <a id="inv-63"></a>INV-63 | ☑ 自然语言实验计划 | 问题拆解、参数编辑、对照组、评价方法及运行确认 | 可识别支持范围，不允许任意程序执行。<br>**走查**　分流单次事件、历史样本、因子与成本。AI 拟定的参数可改，确认后才冻结运行 | [UI-13](ai-research-ui.md#ui-13) · [QA-17](ai-research-qa.md#qa-17) [QA-33](ai-research-qa.md#qa-33) |
| <a id="inv-64"></a>INV-64 | ☑ 历史样本质量检查 | 成分、公告时点、停退市、日历、公司行动和原始来源 | 缺少关键数据时阻断严格实验。<br>**走查**　移除 2021 年退市历史后，严格模式阻止运行，补齐后重新检查快照 | [UI-13](ai-research-ui.md#ui-13) · [QA-05](ai-research-qa.md#qa-05) [QA-17](ai-research-qa.md#qa-17) [QA-19](ai-research-qa.md#qa-19) |
| <a id="inv-65"></a>INV-65 | ☑ 因子及公式管理 | 扩展因子定义、输入、计算、版本和适用条件 | 每项因子可解释、可人工复算。<br>**走查**　质量权重变化时价值权重联动，显示因子定义、版本和输入范围。非法权重拒绝运行 | [UI-13](ai-research-ui.md#ui-13) · [QA-08](ai-research-qa.md#qa-08) [QA-18](ai-research-qa.md#qa-18) |
| <a id="inv-66"></a>INV-66 | ☑ 财务条件及事件研究 | 披露前后、事件窗口及后续经营表现研究 | 事件时点正确，样本范围明确。<br>**走查**　净现比按低于和大于等于阈值分组，区分事件时点与次年结果，空组不显示为 0% | [UI-05](ai-research-ui.md#ui-05) [UI-13](ai-research-ui.md#ui-13) · [QA-05](ai-research-qa.md#qa-05) [QA-17](ai-research-qa.md#qa-17) [QA-19](ai-research-qa.md#qa-19) |
| <a id="inv-67"></a>INV-67 | ☑ 历史计算与市场规则 | 回测、撮合、基准、费用、币种和市场规则统一 | 同一冻结输入结果一致，A/H 规则正确隔离。<br>**走查**　将交易成本只用于相应组合测算。财务达标比例不扣费，模拟净值与基准列明口径 | [UI-13](ai-research-ui.md#ui-13) · [QA-17](ai-research-qa.md#qa-17) [QA-18](ai-research-qa.md#qa-18) |
| <a id="inv-68"></a>INV-68 | ☑ 稳定性及样本外验证 | 滚动窗口、留出区间、成本和参数敏感度 | 样本外数据不参与选参。<br>**走查**　分别报告滚动检查、独立留出和敏感度。查看留出期后再改参须注明探索性质 | [UI-13](ai-research-ui.md#ui-13) · [QA-18](ai-research-qa.md#qa-18) [QA-19](ai-research-qa.md#qa-19) |
| <a id="inv-69"></a>INV-69 | ☑ AI 实验诊断 | 结果解释、异常、局限、统计覆盖和验证建议 | AI 保留本机数据原值，不生成未来承诺。<br>**走查**　AI 根据冻结结果解释差异、覆盖和局限。无统计依据时不能断言因果或泛化 | [UI-13](ai-research-ui.md#ui-13) · [QA-11](ai-research-qa.md#qa-11) [QA-18](ai-research-qa.md#qa-18) [QA-19](ai-research-qa.md#qa-19) |
| <a id="inv-70"></a>INV-70 | ☑ 实验档案及复现 | 输入快照、运行环境、版本比较、留档和复算 | 可以识别数据与算法变化，历史记录完整。<br>**走查**　区分载入旧配置、复算原快照和新建实验。数据或算法变化可追踪，旧结果保留 | [UI-12](ai-research-ui.md#ui-12) [UI-13](ai-research-ui.md#ui-13) · [QA-18](ai-research-qa.md#qa-18) [QA-21](ai-research-qa.md#qa-21) |

### P5 完成条件

从自然语言形成可审查参数，在冻结样本上复算。缺失历史数据时严格验证被阻断，留出区间不参与参数选择。

**主控协作**　[CT-01](ai-research-coordination.md#ct-01) · [CT-02](ai-research-coordination.md#ct-02) · [CT-04](ai-research-coordination.md#ct-04) · [CT-05](ai-research-coordination.md#ct-05) · [CT-08](ai-research-coordination.md#ct-08) · [CT-11](ai-research-coordination.md#ct-11) · [CT-13](ai-research-coordination.md#ct-13)

<a id="p6"></a>

## P6　组合研究与个人投资复盘

**任务范围　INV-71～76，共 6 项**

| 编号 | 开发任务 | 主要实现内容 | 完成验收标准 | 视图与重点案例 |
|---|---|---|---|---|
| <a id="inv-71"></a>INV-71 | ☑ 组合风险透视 | 资产构成、集中度、波动、回撤和风险贡献 | 合成组合对账正确，缺失指标明确。<br>**走查**　显隐金额时同步清理提示和辅助文本。缺汇率不伪造总资产或集中度 | [UI-14](ai-research-ui.md#ui-14) · [QA-02](ai-research-qa.md#qa-02) [QA-15](ai-research-qa.md#qa-15) [QA-24](ai-research-qa.md#qa-24) |
| <a id="inv-72"></a>INV-72 | ☑ 组合行业关系 | 关联产业、公司业务和共同风险因素 | 每项关联都有依据，未知关系保留。<br>**走查**　从共同敞口返回行业关系依据，未证实的交易路径不得并入已核实暴露 | [UI-14](ai-research-ui.md#ui-14) · [QA-15](ai-research-qa.md#qa-15) [QA-16](ai-research-qa.md#qa-16) |
| <a id="inv-73"></a>INV-73 | ☑ 历史情景与压力研究 | 历史价格、汇率、权重和情景回放 | 真实历史与假设回放明确分开。<br>**走查**　对 72% 共同权重切换两种压力与无冲击，标示假设及计算过程 | [UI-14](ai-research-ui.md#ui-14) · [QA-03](ai-research-qa.md#qa-03) [QA-18](ai-research-qa.md#qa-18) [QA-24](ai-research-qa.md#qa-24) |
| <a id="inv-74"></a>INV-74 | ☑ 判断质量分析 | 统计支持、削弱、未验证、逾期和修订 | 研究判断与实际盈亏分别呈现。<br>**走查**　判断质量分开统计支持、削弱、未验证、逾期及修订，避免将盈利直接视为判断正确 | [UI-16](ai-research-ui.md#ui-16) · [QA-20](ai-research-qa.md#qa-20) [QA-24](ai-research-qa.md#qa-24) |
| <a id="inv-75"></a>INV-75 | ☑ AI 周报、月报和年度回顾 | 组合、研究、实验、财务、判断及用户意见 | 复盘内容可追溯、可修改、可重开。<br>**走查**　周、月、年分别保存意见和版本，期间不足提示覆盖范围，切换不串用 | [UI-16](ai-research-ui.md#ui-16) · [QA-15](ai-research-qa.md#qa-15) [QA-20](ai-research-qa.md#qa-20) [QA-24](ai-research-qa.md#qa-24) |
| <a id="inv-76"></a>INV-76 | ☑ 个人研究偏好与反馈 | 误报、重复、有效发现、研究偏好和本人确认的原则 | 反馈可撤销，不自动修改长期原则。<br>**走查**　一条误报反馈可撤销。关闭个性化后不再读取该偏好，私人信息不写全局记忆 | [UI-16](ai-research-ui.md#ui-16) · [QA-15](ai-research-qa.md#qa-15) [QA-20](ai-research-qa.md#qa-20) [QA-34](ai-research-qa.md#qa-34) |

### P6 完成条件

合成组合完成对账，复盘能分别展示经营结果、判断和盈亏。撤销个人偏好及锁定账本后不再读取相应内容。

**主控协作**　[CT-01](ai-research-coordination.md#ct-01) · [CT-05](ai-research-coordination.md#ct-05) · [CT-06](ai-research-coordination.md#ct-06) · [CT-09](ai-research-coordination.md#ct-09) · [CT-12](ai-research-coordination.md#ct-12) · [CT-13](ai-research-coordination.md#ct-13)

<a id="p7"></a>

## P7　联合测试、视觉精修与集成

**任务范围　INV-77～79，共 3 项**

| 编号 | 开发任务 | 主要实现内容 | 完成验收标准 | 视图与重点案例 |
|---|---|---|---|---|
| <a id="inv-77"></a>INV-77 | △ [全流程与 UI 验收](ai-research-inv77.md) · 投资侧离线通过，[待主控联验](ai-research-coordination.md#p7-check) | 16 个视图、12 类弹窗、研究、产业、实验和组合案例 | 业务路径、视觉状态和案例库全部完成验证。<br>**走查**　按 12 步主线和三条自由路径检查 16 个视图、12 类面板及引导退出后的状态 | [全部视图](ai-research-ui.md#views) · [QA-24](ai-research-qa.md#qa-24) [QA-26](ai-research-qa.md#qa-26) [QA-27](ai-research-qa.md#qa-27) [QA-28](ai-research-qa.md#qa-28) [QA-29](ai-research-qa.md#qa-29) |
| <a id="inv-78"></a>INV-78 | △ [性能、异常、迁移与恢复](ai-research-inv78.md) · 八个专项投资侧通过，[待主控联验](ai-research-coordination.md#p7-resilience) | 大库、长年报、断网、超时、并发、切区、损坏资料及恢复 | 无静默数据丢失、重复记录和跨区泄漏。<br>**走查**　测试大库和长报告、并发取消、切区、损坏副本恢复。对照两版证据与复核记录 | [全部视图](ai-research-ui.md#views) · [QA-12](ai-research-qa.md#qa-12) [QA-14](ai-research-qa.md#qa-14) [QA-21](ai-research-qa.md#qa-21) [QA-35](ai-research-qa.md#qa-35) |
| <a id="inv-79"></a>INV-79 | △ [联合桌面集成及交接](ai-research-inv79.md) · [本地联验](../../docs/workbenches-integration.md)已修复错区恢复、清单和退出保护，保留真实桌面验收 | 安装包、真实 WebKit、原生会话、快捷键、应用生命周期和完整回归 | 主控完成集成验收，已知限制和后续待办明确。<br>**走查**　主控在隔离安装副本复查原生入口、旧五页／七页和完整链路，确认原型与演示按钮未随包上线 | [全部视图](ai-research-ui.md#views) · [QA-21](ai-research-qa.md#qa-21) [QA-22](ai-research-qa.md#qa-22) [QA-24](ai-research-qa.md#qa-24) [QA-36](ai-research-qa.md#qa-36) |

**INV-78 内部分项**　78.1 大库与资源、78.2 异常与重试、78.3 草稿和恢复、78.4 旧库兼容、78.5 备份与损坏、78.6 隐私隔离、78.7 历史准确性、78.8 全量回归均已执行。见[分项结论与提交](ai-research-inv78.md)。公共目标资料区传递、真实桌面与长期运行仍待验证。上述分项不增加 50 项正式任务数。

视觉精修应贯穿各个阶段，每个功能面板完成时就验收对应 UI。P7 主要负责全局一致性、真实桌面体验和最终质量把关。

### P7 完成条件

全部 36 项案例、各视图检查和质量要求有结果与证据。主控核验安装版、迁移、恢复和全局回归，单列真实环境限制。任何未验证项须记录环境、原因和复核责任，不能据原型结果标为通过。

**主控协作**　[CT-01](ai-research-coordination.md#ct-01) · [CT-02](ai-research-coordination.md#ct-02) · [CT-03](ai-research-coordination.md#ct-03) · [CT-04](ai-research-coordination.md#ct-04) · [CT-05](ai-research-coordination.md#ct-05) · [CT-06](ai-research-coordination.md#ct-06) · [CT-07](ai-research-coordination.md#ct-07) · [CT-08](ai-research-coordination.md#ct-08) · [CT-09](ai-research-coordination.md#ct-09) · [CT-10](ai-research-coordination.md#ct-10) · [CT-11](ai-research-coordination.md#ct-11) · [CT-12](ai-research-coordination.md#ct-12) · [CT-13](ai-research-coordination.md#ct-13)
