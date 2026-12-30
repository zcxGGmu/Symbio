<p align="center">
  <a id="top"></a>
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

<h1 align="center"><img src="app/symbio.svg" width="40" alt=""> Symbio 共生</h1>

<p align="center"><strong>An AI workbench for macOS that helps you plan, research and review your work</strong></p>

<p align="center">
  <a href="#the-jarvis-workflow">The Jarvis workflow</a> · <a href="#nine-workspaces">Nine workspaces</a> · <a href="#research-library">Research library</a> · <a href="#architecture">Architecture</a> · <a href="#installation">Install</a> · <a href="docs/quickstart.en.md">Quick start</a>
</p>

> **“Looking at my investment research, reading and video projects, what three things should I do first today?”**

Symbio checks three workspaces and puts the opening voiceover for your coastal film first. You scheduled it for review today. Choose **Follow up**, check the title and destination, then confirm to start tracking the new task in your regular workbench.

[![Symbio’s particle ring forms a face as it presents three priorities. Click to watch the complete workflow.](docs/images/voice/assistant.gif)][plan-demo]

<p align="center"><strong><a href="https://github.com/zcxGGmu/Symbio/releases/download/v5.0.0/Symbio-5.0.0-macOS-arm64.dmg">Download Symbio 5.0.0 · Voice assistant and nine workspaces</a></strong><br>Apple silicon · macOS 26+ · 1.79 GB</p>

| Watch a workflow | Moments to look for |
| :--- | :--- |
| [**Pick three priorities · 37s**][plan-demo] | 00:06 Check scope → 00:11 See why a task comes first → 00:15 Draft a follow-up → 00:32 Start the task |
| [**Research a watchlist entry · 32s**][study-demo] | 00:05 Review excerpts → 00:11 Read a page → 00:17 Inspect evidence → 00:24 Check the task before saving |
| [**Research DeepSeek-R1 with one prompt · 52s**][movie] | Watch DSH find a paper, collect sources and write a report. Follow a figure back to the original page. |

The first two silent screen recordings have English and Chinese captions. They use typed input, simulated speech events and temporary sample libraries. The app writes actual task revisions to those libraries. The second recording also simulates web and model responses for a repeatable comparison. The third shows an earlier build using public sources, with wait times shortened.

## The Jarvis workflow

Use a workspace for sustained work like writing, comparing annual reports or editing a film. Return to the voice home screen to see what needs attention across projects. Click the particle ring to talk, or type. **The interface and voice commands are in Simplified Chinese.** Try the phrases below as written.

| Mode | Try it | What happens |
| :--- | :--- | :--- |
| Check progress | `我读到哪儿了` or `视频制作进度` | Find a reading position, storyboard count or production stage. See up to five items per workspace. |
| Look up a source | `知识库查潮汐` or `我的偏好` | Find current titles and versions about tides, or review active preferences and exceptions. |
| Plan across projects | `今日优先级` or `汇总阅读和视频进度` | Confirm a plan. Rank records locally or get one update from each workspace with activity. |
| Check public information | `最近南京天气如何` or `联网搜索 开源语音识别` | Approve the weather query or search. Ask about tomorrow or open the second result. |
| Compare sources | `联合研究我的自选股` or `联合研究最近海上风电` | Review the material, then ask the chosen model to compare public pages with library excerpts. |
| Move work forward | `第一项起草跟进任务` or `我的任务` | Check the source version and draft. Confirm each change to a linked task. |
| Try a proactive prompt | Choose 体验一次主动对话 | Explore a recurring issue in two task reviews and decide whether to keep a lesson. |

### Morning planning across three workspaces

| ① Check what will be read | ② Inspect the ranking |
| :--- | :--- |
| [![The plan lists the library, three workspaces and an action to confirm execution.](docs/images/voice/plan-scope.webp)](docs/images/voice/plan-scope.webp) | [![The list puts the voiceover first and offers a five-step execution record.](docs/images/voice/plan.webp)](docs/images/voice/plan.webp) |

The opening example takes five steps. Check the local date, read investment research, reading and video separately, then rank the records. You can select up to nine workspaces. Overdue reviews and reviews scheduled for today come first, followed by work awaiting acceptance, work in progress, other pending tasks and material to pick up again. Ties on priority and date favor a mix of workspaces. A review date is a reminder to take another look.

The local list is ready to use. For a second opinion, choose DSH or Codex, check the selected records and date, then confirm sending. If the underlying records change, run the query again.

<details>
<summary><strong>See a write to the linked library</strong> · From a draft to a second revision in progress</summary>

| ③ Review the draft and destination | ④ Confirm creation |
| :--- | :--- |
| [![Follow-up draft with the option to save to the linked workbench.](docs/images/voice/follow-up.webp)](docs/images/voice/follow-up.webp) | [![A separate confirmation names the video task to create.](docs/images/voice/confirmation.webp)](docs/images/voice/confirmation.webp) |

Ask for `我的任务`, choose 开始任务 and confirm. Revision 2 now shows the task in progress. You can later submit it for review. Final acceptance takes place in the original workbench.

[![The progress card for revision 2 of the new voiceover task.](docs/images/voice/tasks.webp)](docs/images/voice/tasks.webp)

</details>

**Connect existing work.** The 5.0.0 installer shares one library across the assistant and all nine workspaces. No connection is needed for your own work. The recordings show an optional second library. To link one, on the voice home screen, return to the personal library and choose 连接正式工作台. Select the original `本地资料` directory or its parent in the system picker. The connection lasts until quit unless you ask Symbio to remember it. Look for 正式工作台 on linked results. The sidebar task list and regular editors still use the voice app’s own library. Practice stays separate.

Creating, starting and submitting a linked task each require a single-use confirmation. It expires after two minutes or when the target revision changes. Choose 断开正式工作台并忘记 to disconnect and forget the directory. Saved tasks remain in the original library.

### Planning an outdoor shoot in Nanjing

> 结合南京明天下午的天气安排视频拍摄

| Check the city, time and project before allowing network access | Compare the forecast with work in progress |
| :--- | :--- |
| [![The request asks for approval to combine Nanjing weather with workspace progress.](docs/images/voice/weather-scope.webp)](docs/images/voice/weather-scope.webp) | [![Forecast and sample work records together with a separate Codex analysis option.](docs/images/voice/weather.webp)](docs/images/voice/weather.webp) |

Open-Meteo receives the city center coordinates and forecast parameters. Symbio combines the response with your tasks on the Mac. To ask which shots could move indoors, review the forecast and work summary before sending them to the model. A failed forecast stops the plan. The images show a past query. Run it again for a current forecast.

### Does a trial run mean full production?

> 联合研究我的自选股

A sample project note says a factory is under construction. A web page mentions a trial run. Neither source establishes when full production began. Open the citations, see exactly what each source says and carry the unanswered questions into the next review.

[![The research result shows a finding, three questions and references to the library and web.](docs/images/voice/study.webp)][study-demo]

1. **Pick one entry.** Choose from the five most recently fetched watchlist entries. This searches the past seven days. A public topic such as `联合研究海上风电` has no date limit by default. Symbio matches up to two current library excerpts, excluding private annotations.
2. **Review before starting.** Choose 确认联合研究 to send public keywords and an optional date range to Exa. Over at most three model turns, DSH or Codex can select up to two public static pages from three candidates. Research stops if no page text is available.
3. **Keep the open questions.** Check the three questions against the excerpts and cited library versions. Index dates may differ from event dates. Choose 起草研究任务 to include the sources in a draft. Check its destination and confirm separately to save.

| Review the model and outgoing excerpt | Check the finding, questions and references |
| :--- | :--- |
| [![Research preview showing the selected company, library excerpt and model.](docs/images/voice/study-scope.webp)](docs/images/voice/study-scope.webp) | [![Task confirmation preserves the public URL and library revision.](docs/images/voice/study-save.webp)](docs/images/voice/study-save.webp) |

### When two reviews say the key line was hard to hear

Record the same problem while accepting two separate general video tasks. Back on the home screen, Symbio groups the reviews so you can compare your own words and the adjustments you tried. It relies on those review notes. Audio and render counts cannot tell it why a line was missed.

| Silent observation with both reviews | A spoken prompt you can follow up on |
| :--- | :--- |
| [![The observation panel opens both review records and their adjustments.](docs/images/voice/observation.webp)](docs/images/voice/observation.webp) | [![A practice conversation with two reviews about an unclear line and the reply to a follow-up.](docs/images/voice/practice.webp)](docs/images/voice/practice.webp) |

**For a first run**, select 体验一次主动对话 and choose 开始语音练习 or 只听和打字 for listening and typing. Practice supplies two sample records. Leave the home screen in the foreground for eight seconds. Try `第二条呢` to hear the second item or `十分钟后再提醒我` to defer. Press `Esc` to end.

Proactive voice is opt-in per library for the current app session. Existing issues stay quiet. Regular new prompts are at least 30 minutes apart, with a daily limit of three and a 24-hour interval for the same topic. The microphone is off in standby. Asking for a draft lesson closes the mic. Approval is a separate step. [Observation rules](docs/voice-a-observation.md) · [Voice controls](app/voice/README.md)

<details>
<summary><strong>Choose a voice or use the keyboard</strong> · Preview local voices</summary>

| Standby | Select the voice next to the input field |
| :--- | :--- |
| [![Dark home screen with the idle ring, text field and recent work.](docs/images/voice/standby.webp)](docs/images/voice/standby.webp) | [![Voice picker with Serena, Uncle Fu, Vivian, Ryan and available system voices.](docs/images/voice/voices.webp)](docs/images/voice/voices.webp) |

Previewing a voice requires no microphone permission. Choose 使用这个声音 to keep the selection. Use installed system voices, or set up [Qwen3-TTS][voice-picker] separately for Serena, Uncle Fu, Vivian and Ryan. Speech and the model that answers questions are independent choices.

</details>

<a id="九个场景"></a>

## Nine workspaces

[![Standard home screen with nine workspaces, recent work, today’s tasks and a progress overview.](docs/images/client-home.png)](docs/images/client-home.png)

**Five workspaces have dedicated views. Four use shared components.** The research library lives inside Personal Review. Each workspace keeps its own layout, conversations and tasks. The examples use several themes and sample projects. Select a screenshot to enlarge it.

### Personal review

**“Why did I spend two evenings recording that voiceover again?”** You had set aside half an hour for reading on Tuesday and Thursday. Both nights, you recorded the entire passage before realizing the music drowned out your voice. “I always leave things too late” is one interpretation. Keep it alongside the facts and test one change.

| Find the two evenings in recent notes | Record ten seconds and listen on headphones first |
| :--- | :--- |
| [![Review notebook with a directory, new note actions and recent notes.](docs/images/voice/review.webp)](docs/images/voice/review.webp) | [![Weekly review separating events, an initial explanation and a change to test.](docs/images/voice/note.webp)](docs/images/voice/note.webp) |

Next Friday, count the retakes and check how much time you spent reading. Start in the [notebook][journal] or follow the [one-week experiment][week] to schedule a review.

<a id="知识收集"></a>

### Research library

You watched a two-hour tutorial and want three parts of it in your own handbook. Select the relevant passages, ask questions and keep a path back to the source.

- **Collect the source.** In 个人复盘 → 知识收集 → 视频 / 博客写长文, add a local video or a public blog post. Use subtitles, local transcription or text recognition. Select passages and review what DSH will receive. Video and screenshots stay on the Mac.
- **Keep citations usable.** Save the draft with passage references. When another tutorial offers a different approach, compare it with the original paragraph before adding it.
- **Follow a topic.** Review new material from subscriptions and daily digests. Read the rationale, quotation and proposed paragraph side by side. Approved changes form a new version you can compare with the last.

[![A research note separating local records from web evidence, with a folder tree and a panel for follow-up questions.](docs/images/voice/article.webp)](docs/images/voice/article.webp)

[Write from a video or blog][longform] · [Extend an article][extend] · [Review digest suggestions][digest-tips] · [Subscriptions][library] · [Daily AI news][news]

#### From an empty folder to an illustrated report

> 帮我研究 DeepSeek-R1，搜索首版论文（2501.12948v1）、中文发布公告和官方 GitHub 仓库，收进「DeepSeek-R1」目录，再写一份带出处的中文报告，用论文图 1 说明 R1 比 V3 强在哪。

[![DSH collects three public sources after confirmation and embeds the first figure from the paper in a report.](docs/images/scenes/knowledge-r1.gif)][movie]

The prompt asks DSH to collect the [first paper](https://arxiv.org/pdf/2501.12948v1), [Chinese launch announcement](https://www.deepseek.com/news/deepseek-r1/) and [repository at the time](https://github.com/deepseek-ai/DeepSeek-R1/tree/0cf78561f1d51c84a21b2190626b21116d5c68bb), then explain where R1 outperformed V3. Click the chart in the report to return to page one. Compare the AIME 2024 and MMLU bars to judge how well the explanation holds up.

[Full recording · 52s][movie] · [Report screenshot](docs/images/scenes/knowledge-r1.png) · [Repeat the exercise][demo] · [Check citations][knowledge]

### Reading

In *The Shopkeeper’s Diary*, regular customers are coming in more often, yet the cash drawer is emptier. Does that mean profit fell? Solid lines mark connections supported by the text. Dashed lines mark inferences. Save a judgment with its supporting passages and look for counterexamples.

[![Reading map for The Shopkeeper’s Diary with textual clues, inferences and a reading panel.](docs/images/voice/reading.webp)](docs/images/voice/reading.webp)

[Try the story][story] · [Library and reading reports][reader] · The trial library currently accepts synthetic material only.

### Investment research

The company targeted at least 20% revenue growth and reported 15.41% the next year. Compare both reports and open the original pages to see whether the figures use the same definition. The watchlist workflow above can help identify missing evidence.

[![Synthetic financial reports show growth 4.59 percentage points below target, with both sources side by side.](app/investment/comparison-example.png)](app/investment/comparison-example.png)

[Compare reports][invest] · [Backtests and simulated accounts][research] · Mainland China and Hong Kong equity research only. No live trading.

### Creator studio

Turn the reading question into a pitch. Open the article with your own misreading and ask viewers of the short video to guess first. Keep the master draft and platform versions together. After publishing, record results manually at 24 hours, 72 hours and one week.

[![Topics on the left, master draft in the center and a platform cover and copy on the right.](docs/creator-studio/media.png)](docs/creator-studio/media.png)

[Topics and master drafts][editor] · [Hand a selected summary to another workspace][handoff]

### Video production

Return to the line that was hard to hear. Preview it, adjust the pacing and volume, then listen to the transition in context. Check subtitle timing, landscape and portrait framing and the exported files before you approve and publish.

[![A reading video in the editor with shots, pictures, audio and subtitles on a timeline.](docs/creator-studio/video.png)](docs/creator-studio/video.png)

| Listen to the narration one line at a time | Check the picture and waveform together |
| :--- | :--- |
| [![Narration view with lines and playback controls for individual shots.](docs/creator-studio/voice-narration.png)](docs/creator-studio/voice-narration.png) | [![Video editor with a preview, waveforms and shot positions.](docs/creator-studio/voice-editor.png)](docs/creator-studio/voice-editor.png) |

**A separate trial workflow produces a screening cut.** In the practice area, commission a single 8–10 minute project from a research topic. It checks subscriptions and sources, prepares a sample, assembles a cut and runs screening checks. It requires local models, media tools and a licensed music library. It stops if there is too little source material or usable narration. The example projects shown above are separate from the repository and installer.

[Narration](docs/creator-studio/voice.md) · [Local tools](docs/creator-studio/film.md) · [Screening workflow and implementation status](docs/content-video-studio/README.md)

### Four workspaces built with shared components

Each has its own task fields, checklist and review criteria. The examples pair a note with a checklist. Chat, task cards and long-term memory can sit alongside them.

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

Reading can hand a question to Video Production. **You choose the summary to share.** If the source is withdrawn, the grant expires or the material changes substantially, dependent tasks freeze. Revisit the source before starting a fresh handoff.

To reuse a lesson after publishing, compare two reviews in Growth Records. Draft a rule such as “When there’s background music, record a ten-second test first.” Once approved, it can be selected for the next draft. Check the source and version, then revise or disable the rule if it stops helping. [Memory and feedback][memory]

## Agent backends

[![The shared workspace chat panel and model picker for DSH and Codex.](docs/images/ai-chat.png)](docs/images/ai-chat.png)

| Entry point | Model choice and data sharing |
| :--- | :--- |
| Workspace chat | DeepSeek Harness (DSH) by default. Switch to Codex and use the ring to choose earlier turns. `Enter` sends immediately. Use the hand icon to preview first. Ordinary chat handles text and references. The research library has dedicated tools. |
| Voice home screen | DSH or Codex. Follow-ups can include up to two confirmed exchanges in this conversation. Select 仅本题 to remove them. Preview each question by default. Continuous sending is optional for ordinary questions and can be stopped. Workspace queries, weather analysis, research and writes have their own controls. |
| Local voice answers | Select 本机 → Qwen3 for on-device speech recognition, answers and playback. Conversation works offline. Dedicated tools handle the clock, weather and public search. |
| Specialist workflows | Workbench task drafting and daily digests still use DSH. Scheduled digests call a remote model when enabled. The separate voice source build skips scheduled digests and subscription polling. The 5.0.0 app keeps the installed workbench’s schedule settings. |

**Records live on the Mac. Remote inference sends selected content outside it.** Requests may include questions, workspace instructions, selected history and references, even in practice. The voice client keeps no microphone recordings or transcripts of the voice conversation. Regular workspace chat has its own local history. Data already sent cannot be recalled. Check sensitive material and costs before sending. [Provider setup and data sharing][backend]

## Architecture

The diagram shows the two source builds. **The 5.0.0 installer integrates voice and tools into the workbench on port 18761**, with Python and Qwen3 included. Both desktop builds reuse workspace, task and conversation code. Each starts its own local Python server with a separate data directory. Follow a request from the desktop to local records, an explicitly linked library or external services.

[![Two desktop builds run separate local servers with workspace services, voice tools and model access. Data paths lead to app storage, a linked library and external services.](docs/images/voice/architecture.svg)](docs/images/voice/architecture.svg)

| Where to start in the code | Responsibility |
| :--- | :--- |
| [AppKit and WebKit](app/Symbio.m) · [Swift bridge](app/voice/Bridge.swift) · [Narrator](app/voice/Narrator.swift) · [Renderer](prototypes/voice-a/ui/renderer.js) | Desktop window and workspace UI. The optional build adds local speech, interruption handling and WebGL animation. |
| [Local API](app/server.py) · [Voice launcher](app/voice/desktop.py) · [Workspaces](app/scenes.py) · [Layouts](app/boards.py) | Start loopback servers, process desktop requests and load components for the selected library. |
| [Task records](app/desk.py) · [Feedback](app/learning.py) · [Observation](app/observation.py) · [Restore](app/restore_backup.py) | Check task revisions, review evidence, handoff grants, lessons and backups. |
| [Tools](app/voice/tools.py) · [Readers](app/voice/scenes.py) · [Plans](app/voice/flows.py) · [Research](app/voice/study.py) | Parse explicit requests locally or accept a model’s proposed query. The workbench validates the scope, runs the steps and checks sources. |
| [Connection](app/voice/source.py) · [Isolated reads](app/voice/linked.py) · [Task writes](app/voice/formal.py) | Read current versions in a separate process. Recheck the connection, confirmation and revision on every write. |
| [Providers](app/ai_providers/) · [Engine](app/engine.py) · [DSH routing](dsh-core/dsh_route.py) · [Skills](workspace/.dsh/skills/) | Share provider selection and inference. Voice adds [previews](app/voice/models.py), [weather](app/voice/weather.py) and [public pages](app/voice/research.py). |
| [Knowledge](app/knowledge.py) · [Updates](app/knowledge_increment.py) · [Books](app/books/) · [Investing](app/investment/) · [Content video](app/studio_content.py) | Store documents, citations, projects and media. Tasks use versioned files. Investment and video projects also use SQLite. |

[Development notes](AGENTS.md) · [Provider interface](docs/ai-provider-interface.md) · [Integration](docs/workbenches-integration.md) · [Past validations](docs/architecture-and-validation.md) · [Voice build and tests][voice-tests]

<a id="安装与配置"></a>

## Installation

**[Download Symbio 5.0.0][dmg]** for Apple silicon and macOS 26 or later. Review the [checksum][sha] and [installation steps][install] before dragging Symbio.app to Applications. This ad hoc signed build is not notarized by Apple.

Type a question for the bundled Qwen3 model or try 体验一次主动对话 → 只听和打字. Leave the practice home screen in front for eight seconds to hear a prompt based on two sample reviews. Open any workspace in the sidebar. Speech input requires Simplified Chinese dictation resources and microphone access. DSH and Codex require separate setup.

| Edition | What you get |
| :--- | :--- |
| **[5.0.0 DMG][dmg]** | Nine workspaces, voice assistant, local answers and multi-step tools. No developer tools required. |
| **Standard workbench · main** | Nine workspaces, DSH and Codex chat, silent observation |
| **Voice workbench · optional build on main** | The workbench with a particle assistant, local answers, proactive voice and multi-step tools |

### Standard workbench

Install Xcode Command Line Tools. Both source builds start in the repository root. Skip the clone if you already have a checkout.

```sh
git clone https://github.com/zcxGGmu/Symbio.git
cd Symbio
```

```sh
/bin/zsh app/build-mac.sh
/usr/bin/codesign --verify --deep --strict ./Symbio.app
open ./Symbio.app
```

Keep `Symbio.app` in the repository root. Local data lives in `本地资料` there. The service uses `/usr/bin/python3`. DSH configuration requires PyYAML. Reading and restoring book PDFs requires PyMuPDF. You can start offline with *The Shopkeeper’s Diary*. The standard build and installer share `127.0.0.1:18761`, so run one at a time. [Source build guide][build]

### Voice workbench

Use **macOS 26+**, Simplified Chinese dictation resources, Xcode Command Line Tools, Python 3.10+ and Node.js 22+. Run these commands from the same repository root. The initial dependency download is about 1.9 GB. Skip the first line if the cache is ready. The build verifies and includes PyYAML. The Qwen3-TTS voice environment is separate.

```sh
python3 prototypes/voice-a/deps.py --fetch
bash app/voice/build.sh release
open ./prototypes/voice-a/build/workbench-release/Symbio-Voice-Desk.app
```

The separate voice source build uses `127.0.0.1:18764` and stores data in `~/Library/Application Support/Symbio Voice A/`. Try a practice conversation before linking an existing library. [Voice guide](app/voice/README.md) · [Local dependencies](prototypes/voice-a/README.md)

### Providers and backups

- Sign in to [DSH Desktop](https://www.deepseek.com/download/), choose a default model and reopen Symbio. For Codex, install and sign in to the local CLI or desktop app. [Connect a provider][backend]
- Version 5.0.0 reuses the installed 4.0.1 library in `~/Library/Application Support/Symbio/`. It is ad hoc signed and has no Apple notarization. Check the [SHA-256 file][sha], [release notes](docs/releases/v5.0.0.md) and [installation guide][install].
- Source and installed builds keep separate data. Version 4.0.1 cannot read the newer book library. Save your edits and press `⇧⌘B` in each personal and practice area to [back up locally][restore] before upgrading. Keep separate copies of original videos.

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
[dmg]: https://github.com/zcxGGmu/Symbio/releases/download/v5.0.0/Symbio-5.0.0-macOS-arm64.dmg
[sha]: https://github.com/zcxGGmu/Symbio/releases/download/v5.0.0/Symbio-5.0.0-macOS-arm64.dmg.sha256
[plan-demo]: https://github.com/zcxGGmu/Symbio/raw/refs/heads/main/docs/images/voice/plan.mp4
[study-demo]: https://github.com/zcxGGmu/Symbio/raw/refs/heads/main/docs/images/voice/study.mp4
[voice-picker]: app/voice/README.md#选择共生的声音
[longform]: USER_GUIDE.md#从视频或博客生成可回查的长文
[extend]: USER_GUIDE.md#把新视频或博客并入已有长文
[digest-tips]: USER_GUIDE.md#从每日简报提出专题更新建议
[voice-tests]: app/voice/README.md#构建和检查
