<p align="center">
  <img src="docs/images/symbio-header.svg" width="100%" alt="Symbio · An AI system for personal growth">
</p>

<h3 align="center">Grow alongside your AI.</h3>

<p align="center">
  <strong><a href="#installation">Install</a></strong> · <a href="#build-from-source">Build</a> · <a href="#first-steps">Tour</a> · <a href="USER_GUIDE.md">Guide (中文)</a> · <a href="README.md">简体中文</a>
</p>

**Symbio is a personal growth system with support for multiple AI backends.** Work with AI to set goals, record what you tried, and review the results. When the same problem comes up again, look back at what actually helped. Save the lessons you trust in long-term memory so you can use them on your next task.

- **AI backends** — Switch between [DeepSeek Harness and Codex][chat] in the source build. Planned integrations include Claude Code, OpenClaw, and Hermes.
- **Platform support** — Symbio targets macOS, Windows, and Linux. **Only macOS is supported today.**

[![Symbio on first launch. The sidebar lists workspaces and personal tools. The home screen shows nine workspaces, task history, and a summary of upcoming reviews, memories, handoffs, and growth records.](docs/images/client-home.png)](docs/images/client-home.png)

<p align="center"><sub>First launch from source · Press ⌘0 to return home</sub></p>

## First steps

### Start with a habit you want to change

Suppose you want your weekly review to distinguish what happened from your interpretation. Choose 切换到练习区 in the sidebar to try this example in the practice library.

1. **Record what happened.** From the home screen choose 新建任务 → 个人复盘. Try “I planned to read on two evenings this week and spent both fixing voiceovers.” Treat “I lack discipline” as one possible explanation. Could the recording schedule have been too tight?
2. **Make one change.** Next week, start recording half an hour earlier and keep everything else the same. On your review date, record how many evenings you read, complete the checks, and save the task as reviewed (已验收).
3. **Look for a pattern.** If two reviewed tasks in the same workspace flag “treating a guess as a fact” (把猜想写成事实), Growth Records (成长记录) brings both together. Choose 核对并提议 to compare what you tried and how it went.
4. **Use the lesson next time.** Propose a memory such as “Write down what happened, then give two possible explanations.” Approve it in Long-term Memory (长期记忆). On your next review, select it and check the model input (预览模型输入).

<details>
<summary><strong>Across workspaces · Turn a reading note into a video opening</strong></summary>

### Regulars visit more often. Why is there less cash in the till?

[![The reading map for The Shopkeeper’s Diary. Solid lines connect passages, dotted lines mark inferences, and the right panel links back to the text.](docs/images/reading.png)](docs/images/reading.png)

> Regulars came in more often, yet the till held even less cash than last month.<br>
> Half the rice and oil we sold was still on the books.
>
> — The Shopkeeper’s Diary, practice edition, chapter 3

**Does that mean half the money is still owed?** The passage tells us about quantities. It leaves out the prices of rice and oil. Switch to the practice library (练习区) in the sidebar and try the exercise for your build. Both work without a login or a model.

- **Installed app** — In Reading (书籍阅读), press `⌘N` and choose 填入虚构练习. Write down what you think happened and what evidence you’d still like to see. Save it to your Mac (保存到本机).
- **Source** — Open 书籍阅读 → AI 导读 → 用一笔买卖演示. Move the collection slider from 60% to 100%. Suppose the shop sold ¥100 worth of goods and collected every yuan. Can you work out the profit? Choose 写下我的判断, enter your conclusion (现在的判断), select the passages that support it (原文依据), and save (保存研读). Return to 摘记 → 研读记录 to revise it later.

#### The interactive example and sample books

[![The original passage beside a hypothetical ¥100 sale, with ¥60 collected and ¥40 outstanding.](docs/images/reading-lesson.png)](docs/images/reading-lesson.png)

The numbers are hypothetical. Two shops could each take in ¥100. With costs of ¥80 and ¥110, one makes ¥20 and the other loses ¥10.

The trial library accepts **synthetic material only**. In 本地书库, choose 试读图文 EPUB or 试读 PDF to try bookmarks, annotations, citations, and report revisions. PDF reading requires PyMuPDF. [Reader capabilities (中文)][reader]

### Turn the question into a video opening

Open a saved Reading **task**. In the source build, choose 组件画布 to create or open one. Reading notes and task cards are saved separately.

- **Share one sentence.** Choose 发起协作, select Video (视频制作), and enter a summary such as “Suppose we sold ¥100 worth of goods today. Why is there only ¥60 in the till?” Set the purpose and expiry date, then choose 发到协作箱. Switch to Video, open the inbox (协作箱), and accept (接收并开始). The full note stays in Reading.
- **Keep what worked.** Put the line in 草稿与成果 and read it aloud. Record what you heard, complete the checks, and save the task as reviewed (已验收). Use 手动提炼记忆 to propose a rule like “Before explaining an abstract idea, give the audience a sum to work out.” Approve it in Long-term Memory (长期记忆) to make it available for future drafts.
- **Check the next prompt.** In a new video task, open 查原文与指定记忆, select the rule, and choose 应用到本轮 → 预览模型输入. Check the passages and versions that will go into the request.

</details>

<details>
<summary>Can I revoke a handoff or correct a memory?</summary>

| [Handoffs · Scope and expiry](docs/images/handoff.jpg) | [Memory · Evidence and exceptions](docs/images/memory.jpg) |
| :--- | :--- |
| ![A summary shared from Reading to Video](docs/images/handoff.jpg) | ![A proposal alongside an approved memory](docs/images/memory.jpg) |

Revoking a handoff, letting it expire, or changing the source substantially freezes dependent tasks and suspends related memories or flags them for review. Sent messages, copied text, exports, and backups remain. Use task drafting or Classic Chat for material tied to a grant.

If two different reviewed tasks flag the same version of a memory as incorrect, Symbio pauses it. Revisions need your approval. [Memory selection][memory] · [Handoffs and receipts][handoff]

</details>

## Workspaces

The source build includes nine workspaces, each with its own chats, tasks, and layout. Drag items in the sidebar to reorder them. Shortcuts `⌘1` through `⌘9` follow the new order. [See the practice library](docs/images/workspaces.png)

| [Investment research · Compare filings][research] | [Creator studio and Video · From script to final cut](docs/creator-studio/README.md) |
| :--- | :--- |
| [![Synthetic filings show a revenue growth target beside the actual result.](app/investment/comparison-example.png)](app/investment/comparison-example.png) | [![The video editor shows a storyboard, shot preview, narration, and subtitle tracks.](docs/creator-studio/video.png)](docs/creator-studio/video.png) |
| The company targeted at least 20% revenue growth and reported 15.41%. Reopen both filings and check how each figure was calculated before revising your view. | Turn a script into shots. Check framing, narration, and captions in landscape and portrait. Review the export, then upload it yourself. |

**Investment research** covers mainland Chinese A-shares and Hong Kong stocks, backtests, and simulated accounts. Choose 浏览模拟终端 in the practice library to explore synthetic data. The comparison above requires a local market database and filings. Coverage depends on the data source. Symbio has no brokerage connection or live order entry. [Research and simulation limits](app/investment/status-2026-12-27.md)

**Video production** requires separate local tools. Options include Qwen3-TTS for narration, ComfyUI for visuals, and WhisperX for subtitle timing. The sample project shown above isn’t bundled with the repository or the DMG. [Production workflow](docs/creator-studio/voice.md) · [Local dependencies](docs/creator-studio/film.md)

<details>
<summary><strong>All nine workspaces, default shortcuts, and layout controls</strong></summary>

| Key | Workspace | Try this |
| :--- | :--- | :--- |
| `⌘1` | Personal review | Write a weekly note, [collect research][knowledge], or trace a [daily news][news] item to the original report |
| `⌘2` | Idea capture | Save a detail you noticed and a keyword that will bring it back |
| `⌘3` | Reading | Add a counterexample and revisit your interpretation |
| `⌘4` | Investment research | Check why profit and operating cash flow moved in opposite directions |
| `⌘5` | Video | Return to a timecode and record one line again |
| `⌘6` | Work | Compare shifts, commute, and qualifications before an interview |
| `⌘7` | Hobbies | Sort out films with the same title, alternate cuts, audio, and subtitles |
| `⌘8` | Side projects | Separate inquiries from paid orders and tally the hours per delivery |
| `⌘9` | Creator studio | Develop an idea into a draft and check each platform’s edit |

On the component canvas, press `⇧⌘K` to choose from 11 components and `⇧⌘L` to arrange or lock them. Wide and narrow windows keep separate layouts. [Components][components] · [Appearance][appearance]

</details>

## AI backends

In the source build, switch between **DeepSeek Harness (DSH)** and **Codex** in the lower right of the AI chat component (AI 会话). They keep separate histories. Unsent drafts stay with the original chat when you switch. Save anything important before quitting.

[![Reading canvas with an unsent Codex question, the backend selector, three tasks, and a note for a book club.](docs/images/ai-chat.png)](docs/images/ai-chat.png)

- **DSH** — Install [DeepSeek Harness for desktop](https://www.deepseek.com/download/), sign in, and choose a default model. Restart Symbio and check the provider and model under DSH 核心. Both builds support account sign-in and custom `llm-pi-ai` HTTPS services configured in DSH.
- **Codex** — Install and sign in to the Codex CLI or desktop app. Chat currently supports text. Press `Enter` to review the request, then choose 确认发送 to send it. Switching providers here affects this panel only. Task drafts, AI reading, and news digests still use DSH.

> [!NOTE]
> **Records are stored locally. AI inference runs remotely.** Messages, relevant history, workspace instructions, and references may reach the selected provider, including in practice sessions. Check for sensitive content, fees, and retention policies. [Scheduled news digests][news] also call a remote model when enabled.

## Installation

<p align="center">
  <a href="https://github.com/zcxGGmu/Symbio/releases"><img src="docs/images/editions.svg" width="405" alt="Apple Silicon · Download v4.0.1 · DSH and Codex chat in the source build"></a>
</p>

- **[Download 4.0.1](https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg)** for seven workspaces and chat through DeepSeek Harness (DSH). [Release guide (中文)](https://github.com/zcxGGmu/Symbio/blob/v4.0.1/USER_GUIDE.md)
- **[Build from main][build]** for [nine workspaces][workspaces], a dedicated reader, an investment terminal, [Codex chat][chat], daily AI news, and local video tools.

### Install the macOS app

[SHA-256 file](https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg.sha256) · [Release notes (中文)](docs/releases/v4.0.1.md)

The DMG is for **Apple Silicon Macs**. It targets macOS 13 or later, with limited testing across OS versions. Python and PyYAML are included. Before upgrading, back up with `⇧⌘B` and quit the old version with `⌘Q`.

Keep the original filenames and save both files to Downloads. Run the following commands in Terminal.

```sh
cd ~/Downloads
shasum -a 256 -c Symbio-4.0.1-macOS-arm64.dmg.sha256
```

Once you see `OK`, open the DMG, drag **Symbio.app** to Applications, and eject the disk image. Launch Symbio from Applications and switch to 练习区. Tasks, notes, and backups work without an AI account.

> [!IMPORTANT]
> Version 4.0.1 is ad hoc signed and has no Apple notarization. If macOS cannot verify the developer, follow [Apple’s instructions](https://support.apple.com/en-us/102445) only after verifying the source and checksum and deciding you trust the build. Stop if macOS reports damage or malware.

## Build from source

Install the Xcode Command Line Tools on an Apple Silicon Mac. The source launcher uses `/usr/bin/python3` for the local service. Reading DSH settings requires PyYAML. Opening and restoring books in PDF format requires PyMuPDF. The Shopkeeper’s Diary exercise works without either package.

```sh
git clone https://github.com/zcxGGmu/Symbio.git
cd Symbio
/bin/zsh app/build-mac.sh
/usr/bin/codesign --verify --deep --strict ./Symbio.app
open ./Symbio.app
```

Keep **Symbio.app** in the project root. Both builds use `127.0.0.1:18761`, so run one at a time. To try turning a reading note into an opening line in your browser, open the local `docs/index.html` file. [Demo instructions](docs/site/README.md)

<details>
<summary><strong>Check dependencies, run tests, and explore the code</strong></summary>

Run these commands from the repository root. Install missing packages for the Python interpreter used by the launcher. The grid test needs Node.js.

```sh
/usr/bin/python3 -c 'import yaml, pymupdf'
(cd app && python3 -B -m unittest discover)
node app/test_grid.cjs
```

| Area | Entry points |
| :--- | :--- |
| Mac window and local service | [AppKit / WebKit](app/Symbio.m) · [Python service](app/server.py) · [DMG packaging](app/packaging/README.md) |
| Chat and inference | [Native chat](app/native_host.py) · [Codex](app/ai_providers/) · [Drafting](app/engine.py) · [DSH routing](dsh-core/dsh_route.py) |
| Tasks and memory | [Versions and permissions](app/desk.py) · [Feedback](app/learning.py) · [Layout](app/boards.py) · [Workspaces](app/scenes.py) · [Skills](workspace/.dsh/skills/) |
| Specialist tools | [Reading](app/books/) · [Investment research](app/investment/) · [News sources](docs/news-sources.md) · [Creator studio](docs/creator-studio/README.md) |

[Development notes](AGENTS.md) · [Integration checks](docs/parallel-development.md) · [4.0 data flow](docs/images/architecture.svg) · [Architecture and past validations](docs/architecture-and-validation.md)

</details>

## Data and backups

| Build | Where to find 本地资料 (data) and 本地备份 (backups) |
| :--- | :--- |
| Installed app | Press `⇧⌘G` in Finder and enter `~/Library/Application Support/Symbio/` |
| Source | Look in the project root. The two builds keep separate libraries with no automatic sync. |

- **Back up each library.** Save your edits, then press `⇧⌘B` for the active library. Repeat for the other library. Symbio reopens in the main library.
- **Protect the ZIP.** The archive is unencrypted. Source builds include original books, annotations, filings, and simulated accounts. The personal investment ledger retains its encryption. Save external assets, standalone files from native sessions, and the 视频工程 and 发布包 folders separately.
- **Restore to a copy.** For archives containing books, use the matching [restore tool](app/restore_backup.py) with `--formal` (main) or `--practice` (practice). Keep the original library. Version 4.0.1 cannot read the newer book library. [Recovery instructions (中文)][restore]

---

[Releases](https://github.com/zcxGGmu/Symbio/releases) · [Report an issue](https://github.com/zcxGGmu/Symbio/issues) · [Design research](docs/system-blueprint.md) · [Related projects](docs/github-project-comparison.md)

Thanks to [Luanyujia Workbench](https://github.com/mashanglinyu/luanyujia-workbench) for sharing the design decisions behind its workspaces and components.

[build]: #build-from-source
[workspaces]: #workspaces
[chat]: #ai-backends
[reader]: app/books/R20.md#已有能力与实际边界
[memory]: USER_GUIDE.md#资料怎样长期积累
[handoff]: USER_GUIDE.md#场景之间怎样合作
[research]: app/investment/README.md#baseline
[knowledge]: USER_GUIDE.md#知识收集
[news]: USER_GUIDE.md#ai-每日新闻
[components]: USER_GUIDE.md#自由摆放组件和原生会话
[appearance]: USER_GUIDE.md#外观
[restore]: USER_GUIDE.md#本地存储和备份
