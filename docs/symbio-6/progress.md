# 6.0 开发记录

[范围和验收](roadmap.md) · [接口设计](contracts.md)

## H01 · 5.0 行为基线

实现基线为 `1faf967`，本轮从仅增加设计文档的 `3b65cef` 开始。macOS、Python 3.9.6，在干净副本的 `app/` 执行 `python3 -B -m unittest test_hub_baseline test_books_dispatch voice.test_scenes`。15 项通过。仅用临时目录和合成资料。

- 固定业务日期 2026-01-02，分别保存九个场景的任务，视频今天复查。加入一条合成公开标的，不读取账本。南京明天下午的模拟降水概率由 10% 改为 90%，旧版计划的版本改变，首项仍是视频。模型替身调用次数为零，进度结果不含私有正文。
- 阅读移交给自媒体，再移交给视频。旧版语音查询不显示移交子任务。研读有新版时仍可追溯旧转述，撤回后下游冻结。取消计划、冻结后保存均应失败。上述行为作为兼容性对照，和中枢的新预期分开验证。

## H02 · 只读契约样例

在 `app/` 运行 `python3 -B -m unittest test_hub_baseline test_hub_contract`。测试适配器用两条合成接力路径覆盖九个场景，按场景、类型和业务编号辨别同名与不同修订。约束状态、原因码、导航意图与公开字段，协作只展示状态，不展示标题、摘要或回执正文。过期、撤回、冻结与新版分开表示。此处验证样例约束，实际查询另测。

## H03 · 最小只读进度

新增本机 `hubOpen / hubSnapshot / hubResolve / hubClose`。本次范围由布尔资料区与显式场景组成，保存在进程内，最多十分钟。分页和跳转重新核对范围与可见记录版本。先排序再分页，每页二十项。没有读取权限的材料不进入列表，读取失败提供覆盖不完整标记。普通任务仅返回标题、状态、复查日及核对引用。无编辑、模型和调度入口。

在干净副本运行 `python3 -B -m unittest test_hub_scope test_hub_contract test_hub_baseline test_desk test_books_dispatch voice.test_scenes test_workbench_packaging`，覆盖空库、切区、过期、目录替换、缺损、排序和分页。
