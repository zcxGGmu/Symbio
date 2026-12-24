# 参考项目、源码与论文对照

[整体方案](README.md)　·　[审计证据](audit.md)　·　[知识收集设计](knowledge.md)

阅读口径为 2026 年 12 月 24 日。本地证据用文件和函数定位，外部证据链接到作者仓库、源码、帮助文档或论文摘要。除共生外未安装执行这些项目。项目说明能核对设计意图，源码可核对局部行为，均不能代替在本人资料上的效果评测。外部资料里的安装、执行和推广文字不构成本次任务授权。

## 一、指定参考中最值得借用的部分

### 淋雨家工作台

[原仓](https://github.com/mashanglinyu/luanyujia-workbench) 公开的是方法、模板与历史示例。本地检出为 [628101f](https://github.com/mashanglinyu/luanyujia-workbench/tree/628101f9bcc4a6b098815a648c58b4ea13cbeede)。截图里出现的完整书架、数据量和后台自动化不能由该公开版本直接推定。将截图作为交互需求，将能查到的实现作为技术参考。

| 本地公开版证据 | 能核对的机制 | 给共生的决定 |
| --- | --- | --- |
| [记忆机制](https://github.com/mashanglinyu/luanyujia-workbench/blob/628101f9bcc4a6b098815a648c58b4ea13cbeede/00-核心机制/二-记忆机制.md)和[记忆分三层](https://github.com/mashanglinyu/luanyujia-workbench/blob/628101f9bcc4a6b098815a648c58b4ea13cbeede/02-会话定位与跟随/六-记忆分三层.md) | 短交接、共享索引、项目详文和历史归档有不同的更新节奏 | 按问题恢复必要进度。把个人判断、项目实测和原始文献分开。索引丢失可重建 |
| [布局实现](https://github.com/mashanglinyu/luanyujia-workbench/blob/628101f9bcc4a6b098815a648c58b4ea13cbeede/12-源码照搬/外壳/renderer/renderer.js)约 955–985 行 | 从列数和面板跨度计算真实布局。已经分离的窗口避免重复渲染 | 沿用共生宽窄布局。复盘阅读只保留一份原生会话实例，避免多个视图重复轮询 |
| [面板与会话](https://github.com/mashanglinyu/luanyujia-workbench/blob/628101f9bcc4a6b098815a648c58b4ea13cbeede/12-源码照搬/外壳/renderer/renderers.js)的 `panelPartition`、`flowSceneSession`、`flowSendToSession` | 具备绑定时按面板隔离，比较目标会话和当前显示会话，投递时带目标 ID | 在插入选段前展示实际目的地，切换后重新确认。保留用户手动发送，排队动作不能默认替用户执行 |
| [标准化规范](https://github.com/mashanglinyu/luanyujia-workbench/blob/628101f9bcc4a6b098815a648c58b4ea13cbeede/05-协作与规矩/二-标准化规范.md)和[协作约定](https://github.com/mashanglinyu/luanyujia-workbench/blob/628101f9bcc4a6b098815a648c58b4ea13cbeede/05-协作与规矩/三-跨场景协作.md) | 文件登记、留档、取用回执和维护检查分工 | 段落定位和版本关系自动维护。定期只报悬空引用与过期授权，避免资料维护变成用户第二份工作 |

[个人站](https://linyujia.me/) 展示工作台模板、改造资源和不同使用入口。[公司站](https://mashanglinyu.xyz/) 将角色、工具、边界、执行、验收与持续迭代放进具体场景。两站公开正文均已核对。个人复盘只需借用其中的材料归属、结果验收及持续维护，企业组织结构不必移植。

[指定 B 站空间](https://space.bilibili.com/96822050/upload/video) 本次返回验证码，未绕过。搜索能核对作者及[协作失控案例标题](https://www.bilibili.com/video/BV1VuJi6rE9B/)，视频细节采用本地已有录屏研究及图表和本次三张图。重点看 00:20:00 的资料字段、01:09:26 附近的归档判据和 01:57:04 附近的目录视图。图中右侧私人目录只说明存在文件浏览需求，不据此采集、复制或默认展示证件、财务或健康资料。

### LifeOS 和 Julian Goldie

[LifeOS 官网](https://ourlifeos.ai/)与[作者仓库](https://github.com/danielmiessler/LifeOS)把现状、目标与可核实的改进联系起来。本地体验版说明对应一份具体版本。本地调度适配 `news_service.py`的 `prepare_news`、`host` 限定工作流目录，检查锁和进程状态。这一段属于本地适配，不能笼统归为上游默认实现。建议只让每项验证拿到明确的目标和停止条件，避免把完整个人档案作为每轮输入。

[Julian Goldie 频道](https://www.youtube.com/@JulianGoldieSEO/videos)列表直读信息有限。另核对[构建 Agent OS](https://www.youtube.com/watch?v=JJz2JnnyhMU)与[个人 Agent OS 演示](https://www.youtube.com/watch?v=0Owp92kPAFE)公开页面的说明、章节及索引资料，并对照[本地旧研究](../system-blueprint.md)。值得借用的是共用工作入口、持久上下文、任务分配和可检查的反馈。共生只接 DSH 远程模型，按专题控制可见内容。实际采纳与结果进入建议，不默认共享所有私人记忆。没有审计其非公开服务或会员代码。

## 二、开源项目中可落地的取舍

| 项目与本次核对层次 | 可以直接学习 | 共生应如何裁剪 |
| --- | --- | --- |
| [Zotero 条目源码](https://github.com/zotero/zotero/blob/main/chrome/content/zotero/xpcom/data/item.js)、[分类](https://www.zotero.org/support/collections_and_tags)及[批注回链](https://www.zotero.org/support/pdf_reader) | 一个条目出现在多个分类，批注文字、评论和位置分离 | 稳定来源加定位。原话与个人解释分列，重分类不复制附件 |
| [Obsidian Web Clipper](https://github.com/obsidianmd/obsidian-clipper)及[高亮实现](https://github.com/obsidianmd/obsidian-clipper/blob/main/src/utils/highlighter.ts) | 高亮可以单独存取、定位和更新，模板按来源抽取资料 | 保存引文、位置与上下文，网页重排后不静默跳到相近段落。先支持手动收集，不要求装浏览器扩展 |
| [Memos](https://github.com/usememos/memos) 项目说明 | 低摩擦短记录、时间线与跨日标签 | 个人复盘允许先写一句，事后补结构。创建日期与事情发生日期分开 |
| [Daily You](https://github.com/demizo/daily_you) 项目说明 | 私人日记、历史检索和自我观察 | 内省专题可本机独用。情绪由本人决定是否记录，禁止用模型推断替用户贴标签 |
| [MindPlus](https://github.com/tiennguyen03/MindPlus) 项目说明 | 本地文稿与日、周、月回顾并存 | 复盘摘要是可重算的派生视图。长期判断需回链原始记录 |
| [Confidant](https://github.com/dawnofthedebayan/Confidant) 使用说明 | 按周、双周、月、年逐级整理，允许限定目录与标签 | 逐层摘要省输入，但会放大首次误读。跨周期结论附原段、冲突、未覆盖日期。远程总结须主动选择 |
| [Khoj](https://github.com/khoj-ai/khoj) 项目说明 | 文档、仓库、笔记等材料形成统一查询入口 | 一个检索入口和多种来源适配器足够启动。只索引获准材料，保留纯本机检索 |
| [Graphiti](https://github.com/getzep/graphiti) 及[关系源码](https://github.com/getzep/graphiti/blob/main/graphiti_core/edges.py) | 关系携带来源事件和多个时间字段，能区分何时失效与何时获知 | 先存 `validFrom / validTo / recordedAt` 和来源版本。复查日单列，避免到期就宣称事实为假。暂缓图数据库 |
| [LangGraph](https://github.com/langchain-ai/langgraph) 及[中断语义](https://github.com/langchain-ai/langgraph/blob/main/libs/langgraph/langgraph/types.py) | 流程可暂停供人检查，恢复时须注意重复执行 | 对深读、审批、写回分别存状态和请求标识。失败不盲目重发付费请求。无需更换现有执行框架 |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) 及[技能使用记录](https://github.com/NousResearch/hermes-agent/blob/main/tools/skill_usage.py) | 使用、查看、修改及来源信息独立保存 | 区分看到、采用、结果改善。只提议提示与流程变更，保留本人批准和按版本回退 |

**最有用的组合**是 Zotero 的出处定位、Memos 的快速记录、Graphiti 的时间区分、LangGraph 的人工确认和 Hermes 的独立使用反馈。它们可以分阶段落在已有 Python 和原生外壳里，首版无需安装其运行时。

## 三、阅读工具和 macOS 交互

- [Linear 的分拣](https://linear.app/docs/triage)启发候选收件箱。第一次处理只需要选入、稍后或忽略。先让用户读到材料和命中原因。
- [Readwise Reader 的过滤视图](https://docs.readwise.io/reader/guides/filtering/default-views)与[Notion 的视图](https://www.notion.com/help/views-filters-and-sorts)支持同一批材料的不同观察角度。研究问题、主题、状态和最近浏览分别保存，结果始终引用同一来源。
- [Obsidian 内部链接](https://obsidian.md/help/links)启发段落级引用和反查。修改标题后仍靠对象 ID 与版本定位。
- [Craft 专注模式说明](https://www.craft.do/s/fegziZPWTrBfn0)启发主文优先的阅读状态。进入前记录哪些栏可见，退出时恢复。
- [Raycast 操作面板](https://manual.raycast.com/action-panel)启发针对当前选段的动作列表。正文边只露高频操作，键盘与菜单都能完成同一工作。

## 四、截图中的研究题目如何成为可核验材料

| 论文或材料 | 可以据此提出的问题 | 不能直接推出的结论 |
| --- | --- | --- |
| [CoALA](https://arxiv.org/abs/2309.02427)、[MemGPT](https://arxiv.org/abs/2310.08560) | 眼前进度、长期知识、执行方法应如何按需进入上下文 | 它们没有替共生确定文件层数、长度预算或权限 |
| [Generative Agents](https://arxiv.org/abs/2304.03442)、[A-MEM](https://arxiv.org/abs/2502.12110) | 原始经历、归纳、相似记忆和关联建议如何分离 | agent 的自动反思不能证明本人认同，自动关联也不能代替事实核验 |
| [HippoRAG](https://arxiv.org/abs/2405.14831)、[GraphRAG](https://arxiv.org/abs/2404.16130) | 「多份材料共同支持哪项判断」和「一批资料的主要议题是什么」需要不同检索方式 | 论文结果不能替代中文短词、跨专题授权和外置盘上的本地测试 |
| [Lost in the Middle](https://arxiv.org/abs/2307.03172) | 同一句关键限制放在首、中、尾，回答能否始终引用到 | 不能由此断定当前 DSH 模型一定漏读，需对当前任务验证 |
| [Agent Workflow Memory](https://arxiv.org/abs/2409.07429)、[Voyager](https://arxiv.org/abs/2305.16291) | 怎样从已完成案例提取可复用步骤，何时需要新证据 | 其他环境中的成功轨迹不意味着可以在本机直接运行 |
| [SkillsBench](https://arxiv.org/abs/2602.12670) | 同样任务、相同模型和约束，有无某项技能会怎样改变结果 | 外部平均收益不保证本人的流程有效，也不能批准技能上线 |

论文层面以摘要和书目信息为限。这里列的是第一批研究线索与可检验的问题，未将截图中的示例新闻、论文结论或运行指标写入用户的知识或长期记忆。
