<p align="center">
  <a id="top"></a>
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="docs/images/symbio-header.svg" width="100%" alt="Symbio · An AI system for personal growth">
</p>

<h3 align="center">Grow alongside your AI.</h3>

<p align="center">
  <a href="https://github.com/zcxGGmu/Symbio/releases"><img src="docs/images/editions.svg" width="405" alt="Nine workspaces and DSH or Codex chat on main. Downloadable release v4.0.1"></a>
</p>

<p align="center">
  <strong><a href="#nine-workspaces">Workspaces</a></strong> · <a href="#research-library">Research demo</a> · <a href="#installation">Install</a> · <a href="docs/quickstart.en.md">Quick start</a>
</p>

**Symbio is an AI system for personal growth that supports multiple agent backends.** Set goals with AI, record what you try, and review the results. When a familiar problem comes up, revisit the evidence behind your last decision and see what’s worth trying again.

[![Symbio home with global search, nine workspaces across the top, recent work, today’s tasks and a review summary. Shown with sample data.](docs/images/client-home.png)](docs/images/client-home.png)

<p align="center"><sub>First launch · Source build · macOS only</sub></p>

<a id="九个场景"></a>

## Nine workspaces

A reading note can become your next story. A voiceover that took three attempts might be worth revisiting in your weekly review. Each workspace keeps its own tasks, chats, and layout. You decide which summary to share across workspaces.

These views show the source build. The research demo uses public sources. The other examples are fictional. Five workspaces have dedicated views. Four use shared components with their own task templates.

### <img src="docs/images/scenes/review.svg" width="28" align="center" alt=""> Personal review · What would you do again tomorrow?

You set aside two evenings for reading and spent both recording voiceovers. Would a ten-second sound check have saved a retake? Start with a daily question, collect observations in a notebook, and turn a note into an experiment you can revisit.

[![Personal review notebook with a daily question and nine topics, including AI news, investment reviews, reading notes, and research.](docs/images/scenes/review.png)](docs/images/scenes/review.png)

[Notebook][journal] · [Daily AI news][news]

<a id="知识收集"></a>

#### Research library

**One prompt on the right. Three sources and an illustrated report on the left.** We started with an empty library and sent DeepSeek Harness (DSH) a single message, translated here from Chinese.

> Find the original DeepSeek-R1 paper (2501.12948v1), the Chinese launch announcement, and the official GitHub repository. Save them in a “DeepSeek-R1” folder. Write a report in Chinese with citations and use Figure 1 to show where R1 outperforms V3.

[![Symbio recording. DSH searches on the right. As each item is approved, the paper, announcement, GitHub snapshot, and illustrated report appear in the folder on the left.](docs/images/scenes/knowledge-r1.gif)][movie]

[**Full recording · 52s MP4**][movie] · [Full-size screenshot](docs/images/scenes/knowledge-r1.png) · [Try the original prompt][demo]

DSH located the [22-page paper](https://arxiv.org/pdf/2501.12948v1), [launch announcement](https://www.deepseek.com/news/deepseek-r1/), and [official GitHub repository](https://github.com/deepseek-ai/DeepSeek-R1/tree/0cf78561f1d51c84a21b2190626b21116d5c68bb). Each source joined the folder after approval. Expanding the repository reveals the README at the saved commit.

**Open the figure to check the numbers.** DSH embedded Figure 1 and checked it against the repository’s benchmark table. R1’s Pass@1 score beat V3’s by **40.6 percentage points** on AIME 2024 and **2.3 points** on MMLU. Selecting the chart in Symbio opens page 1 of the original paper.

[Sources and subscriptions (中文)][library] · [Figures and citations (中文)][knowledge]

### <img src="docs/images/scenes/read.svg" width="28" align="center" alt=""> Reading · What did the author say, and what did you infer?

In *The Shopkeeper’s Diary*, regulars visit more often but the till holds less cash. Did profit fall? The reading map uses solid lines for passages and dotted lines for inferences. Keep a passage with your interpretation, then add a counterexample when you reread the chapter.

[![The chapter list, a map of claims and inferences, and a panel for checking the original passage and recording an interpretation.](docs/images/reading.png)](docs/images/reading.png)

[Try the story][story] · [Books and study reports][reader] · The trial library accepts synthetic material only.

### <img src="docs/images/scenes/invest.svg" width="28" align="center" alt=""> Investment research · Did the company meet last year’s target?

The company targeted at least 20% revenue growth. It reported 15.41% the next year. Compare the two annual reports side by side and trace each figure to its page. Keep your initial assumptions and what would change your mind alongside the evidence you had at the time.

[![A synthetic filing comparison shows a 4.59 percentage point shortfall, with both annual reports underneath.](app/investment/comparison-example.png)](app/investment/comparison-example.png)

[Compare filings][invest] · [Backtests and paper trading][research] · Mainland Chinese A-shares and Hong Kong stocks. No live trading.

### <img src="docs/images/scenes/media.svg" width="28" align="center" alt=""> Creator studio · One idea, several ways to tell it

“Why do I forget a book as soon as I finish it?” An essay might open with a personal story. A short video might ask viewers to close the book. Keep each channel’s copy beside your master draft. After publication, log results manually at 24 hours, 72 hours, and one week.

[![The creator studio with a list of topics, a master draft, and a channel-specific cover and post.](docs/creator-studio/media.png)](docs/creator-studio/media.png)

[Topics and drafts][editor] · [Share a summary with another workspace][handoff]

### <img src="docs/images/scenes/video.svg" width="28" align="center" alt=""> Video production · From voiceover to two cuts

The same reading story now has a storyboard, footage, narration, and subtitles on a timeline. Replay a rushed line in context, check framing in portrait and landscape, and export a package for publication.

[![Video editor with four shots, a captioned preview, and tracks for images, subtitles, and audio.](docs/creator-studio/video.png)](docs/creator-studio/video.png)

[Narration and editing](docs/creator-studio/voice.md) · [Local tools](docs/creator-studio/film.md) · Sample projects require separate files. You publish the result yourself.

### Four workspaces built with shared components

Each has its own task fields, checklist, and review criteria. Dedicated views are still pending. The examples pair a note with a checklist. Chat, tasks, and long-term memory can sit alongside them.

| <img src="docs/images/scenes/inspiration.svg" width="25" align="center" alt=""> Idea capture | <img src="docs/images/scenes/film.svg" width="25" align="center" alt=""> Hobbies |
| :--- | :--- |
| [![A note on the circle of umbrellas outside a store and a checklist for revisiting the idea.](docs/images/scenes/inspiration.png)](docs/images/scenes/inspiration.png) | [![A viewing list separates a film from a series of the same name, with a note on two cuts of one episode.](docs/images/scenes/film.png)](docs/images/scenes/film.png) |
| Umbrellas outside a shop form a little gathering in the rain. Keep the first words that came to mind and the detail that caught your eye. | Two cuts of one episode, a missing third episode, and a movie with the same title. Keep versions and viewing notes together. |

| <img src="docs/images/scenes/career.svg" width="25" align="center" alt=""> Work | <img src="docs/images/scenes/radar.svg" width="25" align="center" alt=""> Side projects |
| :--- | :--- |
| [![An inventory role, relevant experience, and a question about day shifts.](docs/images/scenes/career.png)](docs/images/scenes/career.png) | [![A one-week caption review trial with initial inquiries, a time budget, and a checklist.](docs/images/scenes/radar.png)](docs/images/scenes/radar.png) |
| You have inventory experience but can only work days. Match the job requirements to real examples and list questions for the interview. | Two people say checking subtitles takes too long. One asked for a price. Would anyone pay? Set a three-hour trial budget and a stopping rule. |

[Task examples][cases] · [Arrange components][components] · [Appearance][appearance]

## What carries over

Suppose you flag “treating a guess as a fact” while reviewing two tasks under the same notebook topic. **Growth Records** brings the two experiences together. Compare what you tried and decide whether to keep a rule like “Write down what happened, then list two possible explanations.”

**Long-term memory** only uses lessons you approve. You can check the memory and source version before drafting, then revise or disable a lesson when it stops helping.

[Try a weekly review][week] · [Memory and feedback][memory] · [From a passage to a video opening][story]

## Agent backends

**DeepSeek Harness (DSH) and Codex share one conversation in the source build.** Start with DSH, the default, then choose a Codex model below the message box to ask a follow-up. Your draft and previous replies stay in place. Use the ring to choose which turns to include. Press `Enter` or click the up arrow to send immediately. To preview first, click the hand icon below the message box.

All nine workspaces use the same chat panel. Each workspace and library keeps its own conversations. Task drafting and news digests still use DSH. Planned integrations include **Claude Code, OpenClaw, and Hermes**.

[![The Inspiration workspace showing the shared model picker, with tasks and notes on the right.](docs/images/ai-chat.png)](docs/images/ai-chat.png)

**Your records stay on your computer. Inference runs remotely.** Messages, relevant history, workspace instructions, and references may reach the selected provider, including in practice sessions. Scheduled news digests also call a remote model when enabled. [Setup and data sharing][backend] · [Backups][restore]

<a id="安装与配置"></a>

## Installation

Symbio targets macOS, Windows, and Linux. **Only macOS is supported today.** The nine workspaces above are in the source build.

| Edition | Features | Get started |
| :--- | :--- | :--- |
| **Source · main** | Nine workspaces, DSH and Codex chat | [Build from source][build] |
| **Download · 4.0.1** | Seven workspaces, DSH chat | [DMG][dmg] · [Install guide][install] |

The 4.0.1 DMG is for Apple Silicon Macs. It is ad hoc signed and has no Apple notarization. Check the [SHA-256 file][sha] and [release notes](docs/releases/v4.0.1.md) before installing. The two builds use separate libraries. Back up your data before upgrading.

<details>
<summary><strong>Developer documentation and source code</strong></summary>

| Area | Entry points |
| :--- | :--- |
| Mac window and local service | [AppKit / WebKit](app/Symbio.m) · [Python service](app/server.py) · [DMG packaging](app/packaging/README.md) |
| Chat and inference | [Shared chat](app/ai_providers/) · [Legacy DSH chat](app/native_host.py) · [Drafting](app/engine.py) · [DSH routing](dsh-core/dsh_route.py) |
| Tasks and memory | [Versions and permissions](app/desk.py) · [Feedback](app/learning.py) · [Layout](app/boards.py) · [Workspaces](app/scenes.py) · [Skills](workspace/.dsh/skills/) |
| Specialist tools | [Reading](app/books/) · [Investment research](app/investment/) · [News sources](docs/news-sources.md) · [Creator studio](docs/creator-studio/README.md) |

[Development notes](AGENTS.md) · [Integration checks](docs/parallel-development.md) · [4.0 data flow](docs/images/architecture.svg) · [Architecture and past validations](docs/architecture-and-validation.md)

</details>

---

[Releases](https://github.com/zcxGGmu/Symbio/releases) · [Quick start](docs/quickstart.en.md) · [Report an issue](https://github.com/zcxGGmu/Symbio/issues) · [Design research](docs/system-blueprint.md) · [Related projects](docs/github-project-comparison.md) · [Back to top][top]

Thanks to [Luanyujia Workbench](https://github.com/mashanglinyu/luanyujia-workbench) for sharing the design decisions behind its workspaces and components.

[top]: #top
[journal]: USER_GUIDE.md#个人复盘--笔记库
[knowledge]: USER_GUIDE.md#从公开来源做图文研究
[library]: USER_GUIDE.md#知识收集
[demo]: docs/quickstart.en.md#research-deepseek-r1-with-one-prompt
[movie]: https://github.com/zcxGGmu/Symbio/raw/refs/heads/main/docs/images/scenes/knowledge-r1.mp4
[news]: USER_GUIDE.md#ai-每日新闻
[story]: docs/quickstart.en.md#read-a-passage-and-check-your-interpretation
[reader]: app/books/R20.md#已有能力与实际边界
[invest]: docs/quickstart.en.md#explore-the-other-workspaces
[research]: app/investment/README.md#baseline
[editor]: docs/creator-studio/README.md#在自媒体工作台立项
[handoff]: docs/quickstart.en.md#turn-the-question-into-a-video-opening
[cases]: USER_GUIDE.md#九个场景的任务示例
[components]: USER_GUIDE.md#自由摆放组件和统一会话
[appearance]: USER_GUIDE.md#外观
[week]: docs/quickstart.en.md#start-with-a-habit-you-want-to-change
[memory]: docs/quickstart.en.md#revoke-a-handoff-or-correct-a-memory
[backend]: docs/quickstart.en.md#agent-backends
[restore]: docs/quickstart.en.md#data-and-backups
[build]: docs/quickstart.en.md#build-from-source
[install]: docs/quickstart.en.md#install-the-macos-app
[dmg]: https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg
[sha]: https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg.sha256
