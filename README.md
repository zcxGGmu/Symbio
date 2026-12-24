# 共生 · Symbio

一款围绕 DeepSeek Harness（DSH）搭建的 macOS 个人工作台。七个场景各有一组会话、一块能自由布置的画布，以及可以回看、修订的长期记忆。

共生使用 AppKit 管理窗口、侧栏与快捷键，通过应用内的 WebKit 显示工作区和 DSH 会话。资料在本机保存，模型推理走你在 DSH 桌面版中配置的远程服务。

## 快速开始

当前版本在 Apple Silicon Mac 上验证。准备好 Xcode 命令行工具、系统 Python 3 和 PyYAML。要使用 AI 会话，请安装 DeepSeek Harness 桌面版至「应用程序」，并在其中配置默认的远程服务和模型。当前适配 DSH 的 llm-pi-ai HTTPS 服务。

```sh
git clone https://github.com/zcxGGmu/Symbio.git
cd Symbio
/usr/bin/python3 -c 'import yaml'
/bin/zsh app/build-mac.sh
open "Symbio.app"
```

如果 Python 提示缺少 yaml，可先执行 `/usr/bin/python3 -m pip install --user PyYAML`。仓库也包含已构建的 Mac 应用包，构建脚本会从源码重新生成并在本机签名。请保留应用旁边的 `app`、`dsh-core`、`workspace` 和 `docs` 目录，移动时一起移动。文档中的 P5 是开发时使用的外置盘，运行不要求同名磁盘。

## 选择一个场景

| 快捷键 | 场景 | 可以从这里开始 |
| --- | --- | --- |
| ⌘1 | 个人复盘 | 分清观察和解释，记下下一次行动 |
| ⌘2 | 书籍阅读 | 记录章节、转述、证据和反例 |
| ⌘3 | 投资体系 | 保存研究假设、数据口径和复查条件 |
| ⌘4 | 视频制作 | 组织选题、脚本、样片与多平台发布清单 |
| ⌘5 | 传统岗位转行 | 核对岗位要求和可验证的经历 |
| ⌘6 | 影视收藏 | 整理版本、缺集、片单和观后线索 |
| ⌘7 | 副业雷达 | 区分询价和成交，记录验证过程 |

按 ⌘0 返回总览。用 ⇧⌘K 添加组件，拖标题栏移动，拖右下角调整大小。⇧⌘L 打开布局设置。工作台会按场景自动保存。第一次用可以切到练习区，拿虚构材料体验工作流。

在 DSH 面板点「引用」可预览任务或记忆并填入输入框，再由你发送。点「摘取」可转成任务草稿、便笺或记忆候选。记忆经本人批准后生效。跨场景协作通过授权摘要传递，涉及可撤销授权的引用使用「经典对话」。

## 本地数据与隐私

- 首次运行使用空白资料库。会话、便笺、任务、布局、授权及记忆写入项目下的「本地资料」。本地备份和升级备份也不进入 Git。
- 数据默认以明文或压缩格式保存在磁盘。请在「指南与备份」中另做备份，妥善保管。源码仓库不能代替个人资料备份。
- DSH 会把发送的消息、必要的历史和选取的资料交给远程服务。请核对接收方、费用和隐私要求。项目不分发 DSH、模型权重、API 密钥或个人记录。
- 退出前请等待回复及资料保存。共生和原生会话的内部服务只监听本机，主窗口需要本次启动的专用凭据。

## 架构与测试

| 目录 | 内容 |
| --- | --- |
| [app](app/) | Mac 客户端、画布、本机服务、原生会话、任务和记忆逻辑及测试 |
| [workspace](workspace/) | 共用行为指令与七组场景技能 |
| [dsh-core](dsh-core/) | 读取桌面版远程模型配置的适配器和兼容模板 |
| [docs](docs/) | 设计依据、项目对照、历次验收及离线阅读文档 |

在项目根目录运行以下命令。Python 测试使用临时资料和模拟模型，网格测试需要支持现代 JavaScript 的 Node.js。

```sh
cd app
/usr/bin/python3 -B -m unittest test_desk test_v2 test_symbio test_remote test_chat test_board test_client
node test_grid.cjs
```

完整用法见 [用户指南](USER_GUIDE.md)，技术细节见 [架构与验收](docs/architecture-and-validation.md)。场景组织及组件设计参考了[淋雨家工作台](https://github.com/mashanglinyu/luanyujia-workbench)。共生可从独立的项目目录运行。
