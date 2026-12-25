# 工作台 AI 接口约定

投资和书籍阅读共用 [engine.py](../app/engine.py) 的单轮文本接口。当前运行时仍是 DSH。本基线提供离线测试替身，尚未接入其他后端。工作台不需要等待 B 完成，也不用判断安装了哪个客户端。

## 现有调用链

1. 前端通过 `api(op, body, zone)` 走本机 `POST /api`。每个场景定义成对的预览和生成操作，如现有 `investReviewPreview` 和 `investReviewGenerate`。通用任务沿用 `preview` 和 `draft`。不开放接受任意提示词、命令、模型路径或运行参数的公共 HTTP 接口。
2. [desk.action](../app/desk.py) 选定资料区。场景代码在服务端验证归属、授权和版本，构造 `prompt` 与 `context`。预览时把实际发送的正文、范围和 `engine.preview` 的结果一起返回。显示目标模型、服务、指令和材料，取得确认后再生成。
3. 生成时根据标识重新读取材料并重建同一请求。仅提交票据、选项和必要标识，不能信任前端回传的路由或授权。推理期间释放存储锁。返回后先检查结构、证据和版本，再在锁或事务内写入。材料已变或输出无效时丢弃结果。

| Python 调用 | 返回与约束 |
| --- | --- |
| `engine.status()` | 已配置时返回 `configured=True`、`provider`、`model`、`host`，可含 `reasoningEffort`。不可用时返回 `configured=False` 和安全的 `error`。查询状态不发测试请求。 |
| `engine.preview(prompt, context)` | 成功返回 `{ticket, runtime, instructions}`。配置失败返回 `{runtime}`，没有票据时禁止生成。工作台自行补入 `prompt`。 |
| `engine.generate(prompt, ticket=..., context=..., trace=...)` | 单轮文本返回 `str`。传入新的空字典 `trace`，由引擎填入公开路由信息。失败抛出带安全提示的 `ValueError`，不落成功记录。 |
| `engine.probe(candidate=None)` | 仅供用户主动测试连接，使用固定合成内容。未配置时不自动联网探测。 |

`prompt` 是实际发送的字符串。新场景的 `context` 为可序列化的本机字典，至少含稳定的 `op`、`scene`（`invest` 或 `read`）和布尔 `practice`。同一对操作使用相同的内部 `op`。按需加入版本、摘要、引用范围和授权标识。原文、路径、凭据及整个上下文均不得被当作额外元数据发送。只在本人核对过的正文中包含所需摘录。

当前票据由进程内保存，最长有效期 600 秒，最多 128 张。它绑定正文、上下文和完整路由。忙碌会在取票前被拒绝，取票后即使生成失败也须重新预览。切换模型、服务、后端、资料区或材料后重新预览。接收异步结果前还要检查页面、资料区和请求是否仍然有效。

## B 的适配边界

以下是后续实现约定。A、C 仅依赖上表。B 在 `app/ai_providers/` 内封装各实现，在 `engine.py` 内完成选择和调度。单轮文本先按以下形状对齐，保留现有 DSH 默认路径。

```python
from typing import Protocol

class TextBackend(Protocol):
    def resolve(self) -> dict: ...
    def complete(self, route: dict, prompt: str, *, timeout: float) -> str: ...
```

- `resolve` 只读本机配置，返回确定、可序列化的内部路由。引擎负责按场景装入实际指令。路由包含公开 `info`、实现标识 `backend`、影响推理的配置版本和能力声明。票据须覆盖最终路由。不得将令牌、原始配置或不可序列化的客户端对象放进返回给页面的内容。
- `backend` 表示调用的实现，`provider` 保留模型服务商语义，`model` 表示具体型号。旧记录缺省实现为 DSH。现有 DSH 配置解析见 [model_selection.py](../app/model_selection.py) 和 [dsh_route.py](../dsh-core/dsh_route.py)。DSH、Codex、Claude Code、Open Claude、Hermes 的可执行程序、认证方式及能力逐项验证后再启用，不能靠显示名推断兼容性。
- `complete` 使用已核验的同一份路由和指令。只返回非空文本，JSON 与证据引用由各工作台校验。超时、取消、未安装、授权失败、限流及能力不足均明确失败，清理子进程，禁止静默切换模型或后端。保留现有互斥和只读约束，默认禁用工具、工作区扫描和额外上下文。只传白名单参数，不拼接 shell 命令。日志与错误不回显正文、环境变量或原始诊断。
- 不把经典多轮对话（`dialogue.run` 返回文本和会话）、DSH Web（`native_host.py`、iframe）、图片输入、模型目录和投资定时授权当作单轮文本能力。保持旧路径，未支持的操作不得把输入转交另一实现。尤其保留 [投资定时任务](../app/invest_schedule.py) 的路由摘要校验，授权不能跨后端继承。
- B 如需新增配置，仅保存非敏感偏好和凭据引用。模型选择目前使用 `desk.DATA/model-settings.json`，两资料区共享。独立测试时替换数据根与配置来源。跨工作台选择器、原生桥和配置迁移由主控集成。

## 离线验证

在 `app/` 中可直接运行下例。将 `scene` 换成 `invest` 可验证同一接口。业务测试把回答换成该场景需要的合成 JSON。

```python
import engine
from ai_mock import mock_text

prompt = "仅依据合成片段回答"
context = dict(op="draft", scene="read", practice=True)
with mock_text("合成回答") as send:
    preview = engine.preview(prompt, context)
    send.assert_not_called()
    trace = {}
    result = engine.generate(prompt, ticket=preview["ticket"], context=context, trace=trace)
    assert result == "合成回答" and trace["provider"] == "mock"
    send.assert_called_once()
```

[mock_text](../app/ai_mock.py) 在测试进程中替换模型解析、发送和票据表，保留真实的场景指令、票据校验及互斥。用 `send.side_effect = ValueError("模拟超时")` 验证失败路径。它不模拟行情、文件下载、原生 Web 或本机数据库。涉及存储时还要使用临时 `desk.DATA`，见 [契约测试](../app/test_ai_contract.py)。只在独立测试进程的上下文管理器内使用，禁止作为线上后端或在运行中服务内启用。

在项目根目录执行 `(cd app && python3 -B -m unittest test_ai_contract test_remote test_model_selection test_chat test_invest_ai test_invest_brief)`。B 改动内部调用时要保持这些公开行为和离线替身可用。交付记录分开列明模拟验证、实际安装状态和经授权的真实探测结果。
