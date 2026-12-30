# Getting started with Symbio

[Overview](../README.md) · [Full guide in Chinese](../USER_GUIDE.md) · [Install][install] · [Build][build] · [Set up AI][ai] · [Practice][practice] · [Back up][backup]

The installer includes all nine workspaces and a voice assistant with local Qwen3 answers. The Chinese labels below match the controls in the app.

## Install the macOS app

[Download the 5.0.0 DMG](https://github.com/zcxGGmu/Symbio/releases/download/v5.0.0/Symbio-5.0.0-macOS-arm64.dmg) · [Release guide (中文)](https://github.com/zcxGGmu/Symbio/blob/v5.0.0/USER_GUIDE.md)

[SHA-256 file](https://github.com/zcxGGmu/Symbio/releases/download/v5.0.0/Symbio-5.0.0-macOS-arm64.dmg.sha256) · [Release notes (中文)](releases/v5.0.0.md)

The DMG is for **Apple Silicon Macs**. It requires macOS 26 or later. Python, PyYAML, Pillow and Qwen3 are included. Before upgrading, back up with `⇧⌘B` and quit the old version with `⌘Q`.

Keep the original filenames and save both files to Downloads. Run the following commands in Terminal.

```sh
cd ~/Downloads
shasum -a 256 -c Symbio-5.0.0-macOS-arm64.dmg.sha256
```

Once you see `OK`, open the DMG, drag **Symbio.app** to Applications, and eject the disk image. Launch Symbio from Applications and type a question on the home screen. No model sign-in is needed for local answers.

Try 体验一次主动对话 → 只听和打字 and wait eight seconds in practice. For spoken input, enable Simplified Chinese dictation and grant microphone permission. The assistant shares the installed library with all nine workspaces. Use 连接正式工作台 only for a different library. [Voice controls](../app/voice/README.md)

Use the story or sample EPUB in Reading. The DMG omits PyMuPDF. Reading or restoring book PDFs requires a source build with that dependency.

> [!IMPORTANT]
> Version 5.0.0 is ad hoc signed and has no Apple notarization. If macOS cannot verify the developer, follow [Apple’s instructions](https://support.apple.com/en-us/102445) only after verifying the source and checksum and deciding you trust the build. Stop if macOS reports damage or malware.

## Build from source

Install the Xcode Command Line Tools on an Apple Silicon Mac. The source launcher uses `/usr/bin/python3` for the local service. Reading DSH settings requires PyYAML. Opening and restoring books in PDF format requires PyMuPDF. The Shopkeeper’s Diary exercise works without either package.

```sh
git clone https://github.com/zcxGGmu/Symbio.git
cd Symbio
/bin/zsh app/build-mac.sh
/usr/bin/codesign --verify --deep --strict ./Symbio.app
open ./Symbio.app
```

Keep **Symbio.app** in the project root. Both builds use `127.0.0.1:18761`, so run one at a time. To try turning a reading note into an opening line in your browser, open the local `docs/index.html` file. [Demo instructions](site/README.md)

### Check your environment

Run these commands from the repository root. Install missing packages for the Python interpreter used by the launcher. The grid test needs Node.js.

```sh
/usr/bin/python3 -c 'import yaml, pymupdf'
(cd app && python3 -B -m unittest discover)
node app/test_grid.cjs
```

## Agent backends

In the source build, all nine workspaces use the same AI chat panel (AI 会话). **DeepSeek Harness (DSH)** is the default. You can switch to **Codex** mid-conversation and keep your draft and earlier replies. Each workspace and library has its own history.

- **DSH** — Install [DeepSeek Harness for desktop](https://www.deepseek.com/download/), sign in, and choose a default model. Restart Symbio and check the provider and model under DSH 核心. Both builds support account sign-in and custom `llm-pi-ai` HTTPS services configured in DSH.
- **Codex** — Install and sign in to the Codex CLI or desktop app.

1. **Choose who replies next.** Click the model below the message box. Browse agents on the left or search by name. Select a model and adjust reasoning effort where available.
2. **Send a message.** Click the ring to select previous turns. The current provider receives your selection and references, including any selected replies from another provider. Press `Enter` or click the up arrow to send immediately. Use `Shift + Enter` for a new line. To preview first, click the hand icon (预览本轮输入) below the message box, then choose 确认发送. Save important drafts before quitting.
3. **Revisit an older chat.** Existing Symbio Codex chats appear in 历史 automatically. For a native DSH session, choose 历史 → 旧版 DSH. Choose 返回统一会话 to go back. Native DSH history and drafts stay separate.

Ordinary chat uses text and the references you choose. Native tools are unavailable there. Knowledge Collection (知识收集) adds research tools, including image selection with DSH. Codex reads text. Task drafting and news digests still use DSH.

[![The Inspiration workspace showing the shared model picker, with tasks and notes on the right.](images/ai-chat.png)](images/ai-chat.png)

> [!NOTE]
> **Records are stored locally. AI inference runs remotely.** Messages, relevant history, workspace instructions, and references may reach the selected provider, including in practice sessions. Check for sensitive content, fees, and retention policies. [Scheduled news digests][news] also call a remote model when enabled.

## First steps

Use the practice library (练习区) for fictional material. Tasks, memory, and backups in this library stay separate from your main library (正式库). Symbio opens the main library on launch.

### Start with a habit you want to change

Suppose you want your weekly review to distinguish what happened from your interpretation. Choose 切换到练习区 in the sidebar to try this example in the practice library.

1. **Record what happened.** From the home screen choose 新建任务 → 个人复盘. Try “I planned to read on two evenings this week and spent both fixing voiceovers.” Treat “I lack discipline” as one possible explanation. Could the recording schedule have been too tight?
2. **Make one change.** Next week, start recording half an hour earlier and keep everything else the same. On your review date, record how many evenings you read, complete the checks, and save the task as reviewed (已验收).
3. **Look for a pattern.** If two reviewed tasks under the same review topic flag “treating a guess as a fact” (把猜想写成事实), Growth Records (成长记录) brings both together. Choose 核对并提议 to compare what you tried and how it went.
4. **Use the lesson next time.** Propose a memory such as “Write down what happened, then give two possible explanations.” Approve it in Long-term Memory (长期记忆). On your next review, select it and check the model input (预览模型输入).

### Research DeepSeek-R1 with one prompt

[Watch the 52-second recording](https://github.com/zcxGGmu/Symbio/raw/refs/heads/main/docs/images/scenes/knowledge-r1.mp4) · [Open the full-size screenshot](images/scenes/knowledge-r1.png)

Open 练习区 → 个人复盘 → 知识收集 in the source build. Choose DSH for the visual analysis in this exercise. Queries go to search providers. The remote model receives the material it reads, including full page images for visual analysis. Usage may incur charges in practice mode too. For a local exercise, [compare two test logs][logs].

The recording shows an earlier layout with an empty library. In the current version, send the original prompt from the chat panel at the bottom.

> 帮我研究 DeepSeek-R1，搜索首版论文（2501.12948v1）、中文发布公告和官方 GitHub 仓库，收进「DeepSeek-R1」目录，再写一份带出处的中文报告，用论文图 1 说明 R1 比 V3 强在哪。

1. **Create the folder.** Check the plan and choose 确认新建目录. DeepSeek-R1 appears on the left.
2. **Check each source.** Choose 确认收录这一篇 for the [first paper](https://arxiv.org/pdf/2501.12948v1) and the [launch announcement](https://www.deepseek.com/news/deepseek-r1/). For the [GitHub repository](https://github.com/deepseek-ai/DeepSeek-R1/tree/0cf78561f1d51c84a21b2190626b21116d5c68bb), verify the commit before selecting 确认保存仓库. The recording uses `0cf78561f1d5`.
3. **Review the draft.** Select 预览全文. Compare the figure with the repository’s evaluation table. On AIME 2024 the difference is 79.8 − 39.2 = 40.6 percentage points. On MMLU it is 90.8 − 88.5 = 2.3.
4. **Save and trace a citation.** Select 确认保存研究报告. Open Figure 1 in the saved report to inspect page 1 of the paper, then choose 返回报告.

[![The saved report with Figure 1, the three sources in the folder on the left, and the DSH summary on the right.](images/scenes/knowledge-r1.png)](images/scenes/knowledge-r1.png)

The video condenses waiting time and adds bilingual captions and click markers. In this run, a GitHub keyword search missed the project, so DSH opened the official repository directly. It also corrected two drafts that failed citation checks. The saved report has 24 source locations and one embedded figure. Search results and generated text can vary.

### Compare two test logs

Switch to 练习区 and open 个人复盘 → 知识收集. This separate exercise uses fictional logs. You can save, compare, and annotate them without a model.

Choose 收集资料 → 手动收录 for each log. Set 主题 to 原文检索, 类型 to 实测, and 原文范围 to 实测记录. Copy each heading into 标题 and the text below it into 原文, then choose 保存到书架.

**A 组 · 不提供目录**

```text
The agent searched 10 articles for specific passages. It had no file index and the questions gave no article titles.

It found the correct passage for 6 of 10 questions.
```

**B 组 · 提供目录**

```text
The agent searched the same 10 articles. It had a file index and each question also included the article title.

It found the correct passage for 9 of 10 questions.
```

[![The capture form for log B with log A already in the library.](images/scenes/knowledge-capture.png)](images/scenes/knowledge-capture.png)

1. **Compare the inputs.** Open B and choose 对照. In 研究问题, ask “What explains the three extra matches?” Under 加入对照材料 select A, then choose ＋ 添加选段 → 仅在本机对照.
2. **Save a judgment.** Choose 待验证 and write “Only B saw the titles. Repeat with identical questions and vary only the index.” Choose 保存本机对照. In the [saved comparison](images/scenes/knowledge-compare.png), 定位原版 takes you to the version and starting line of each passage.
3. **Optional report.** Select the 原文检索 folder and choose DSH or Codex in the chat panel. The remote model receives the titles and text it reads, including in practice mode. If you are comfortable sharing this material, ask “Read only A and B in 原文检索. Compare the conditions and results in a table, cite each number, and save a report in that folder.” Preview the draft with 预览全文 and confirm to save. Follow the citation for B, then choose 返回报告. The [sample report](images/scenes/knowledge-report.png) uses `[2]` for B. Wording and numbering can vary.
4. **Plan the retest.** From B or the report, choose 实测. Enter the question and plan, then choose 保存到 Agent 项目汇总. Run the test yourself and add the environment, results, and failed examples to the same note. In the [fictional retest](images/scenes/knowledge-retest.png) the scores match, yet questions 4 and 8 have different outcomes. Choose 研究原文 to revisit the source and expand 实测与反例 to see the note there.

### Read a passage and check your interpretation

#### Regulars visit more often. Why is there less cash in the till?

[![The reading map for The Shopkeeper’s Diary. Solid lines connect passages, dotted lines mark inferences, and the right panel links back to the text.](images/reading.png)](images/reading.png)

> Regulars came in more often, yet the till held even less cash than last month.<br>
> Half the rice and oil we sold was still on the books.
>
> — The Shopkeeper’s Diary, practice edition, chapter 3

**Does that mean half the money is still owed?** The passage tells us about quantities. It leaves out the prices of rice and oil. Switch to the practice library (练习区) in the sidebar and try the exercise for your build. Both work without a login or a model.

- **Installed app** — In Reading (书籍阅读), press `⌘N` and choose 填入虚构练习. Write down what you think happened and what evidence you’d still like to see. Save it to your Mac (保存到本机).
- **Source** — Open 书籍阅读 → AI 导读 → 用一笔买卖演示. Move the collection slider from 60% to 100%. Suppose the shop sold ¥100 worth of goods and collected every yuan. Can you work out the profit? Choose 写下我的判断, enter your conclusion (现在的判断), select the passages that support it (原文依据), and save (保存研读). Return to 摘记 → 研读记录 to revise it later.

#### The interactive example and sample books

[![The original passage beside a hypothetical ¥100 sale, with ¥60 collected and ¥40 outstanding.](images/reading-lesson.png)](images/reading-lesson.png)

The numbers are hypothetical. Two shops could each take in ¥100. With costs of ¥80 and ¥110, one makes ¥20 and the other loses ¥10.

The trial library accepts **synthetic material only**. In 本地书库, choose 试读图文 EPUB or 试读 PDF to try bookmarks, annotations, citations, and report revisions. PDF reading requires PyMuPDF. [Reader capabilities (中文)][reader]

### Turn the question into a video opening

Open a saved Reading **task**. In the source build, choose 组件画布 to create or open one. Reading notes and task cards are saved separately.

- **Share one sentence.** Choose 发起协作, select Video (视频制作), and enter a summary such as “Suppose we sold ¥100 worth of goods today. Why is there only ¥60 in the till?” Set the purpose and expiry date, then choose 发到协作箱. Switch to Video, open the inbox (协作箱), and accept (接收并开始). The full note stays in Reading.
- **Keep what worked.** Put the line in 草稿与成果 and read it aloud. Record what you heard, complete the checks, and save the task as reviewed (已验收). Use 手动提炼记忆 to propose a rule like “Before explaining an abstract idea, give the audience a sum to work out.” Approve it in Long-term Memory (长期记忆) to make it available for future drafts.
- **Check the next prompt.** In a new video task, open 查原文与指定记忆, select the rule, and choose 应用到本轮 → 预览模型输入. Check the passages and versions that will go into the request.

### Revoke a handoff or correct a memory

| [Handoffs · Scope and expiry](images/handoff.jpg) | [Memory · Evidence and exceptions](images/memory.jpg) |
| :--- | :--- |
| ![A summary shared from Reading to Video](images/handoff.jpg) | ![A proposal alongside an approved memory](images/memory.jpg) |

Revoking a handoff, letting it expire, or changing the source substantially freezes dependent tasks and suspends related memories or flags them for review. Sent messages, copied text, exports, and backups remain. Use task drafting or Classic Chat for material tied to a grant.

If two different reviewed tasks flag the same version of a memory as incorrect, Symbio pauses it. Revisions need your approval. [Memory selection][memory] · [Handoffs and receipts][handoff]

## Explore the other workspaces

- **Research** — Choose 浏览模拟终端 in the practice library to explore synthetic data. [Comparing two filings](../app/investment/comparison-example.png) requires a local market database and filings. Coverage depends on the data source. Symbio has no brokerage connection or live order entry. [Research and simulation limits](../app/investment/status-2026-12-27.md)
- **Creator studio** — Keep a master draft and prepare separate posts for each channel. Enter the results yourself after publication. Share a summary with Video when you want to make a cut. [Creator guide (中文)](creator-studio/README.md)
- **Video production** requires separate local tools. Options include Qwen3-TTS for narration, ComfyUI for visuals, and WhisperX for subtitle timing. The example projects in the screenshots require separate local files. [Production workflow](creator-studio/voice.md) · [Local dependencies](creator-studio/film.md)
- **Idea capture, Work, Hobbies, and Side projects** — On each workspace’s canvas, use `⇧⌘K` to add the checklist (场景清单) and `⇧⌘L` to arrange it below the note (便笺). The four screenshots in the [gallery](../README.md) show sample notes in narrow windows.

Drag workspace names to reorder the sidebar. Shortcuts `⌘1` through `⌘9` follow the new order. Use `⌘0` to return home. Wide and narrow windows keep separate layouts. [Components (中文)][components] · [Appearance (中文)][appearance]

## Data and backups

| Build | Where to find 本地资料 (data) and 本地备份 (backups) |
| :--- | :--- |
| Installed app | Press `⇧⌘G` in Finder and enter `~/Library/Application Support/Symbio/` |
| Source | Look in the project root. The two builds keep separate libraries with no automatic sync. |

- **Back up each library.** Save your edits, then press `⇧⌘B` for the active library. Repeat for the other library. Symbio reopens in the main library.
- **Protect the ZIP.** The archive is unencrypted. Source builds include original books, annotations, filings, and simulated accounts. The personal investment ledger retains its encryption. Save external assets, standalone files from native sessions, and the 视频工程 and 发布包 folders separately.
- **Restore to a copy.** For archives containing books, use the matching [restore tool](../app/restore_backup.py) with `--formal` (main) or `--practice` (practice). Keep the original library. Version 4.0.1 cannot read the newer book library. [Recovery instructions (中文)][restore]

[install]: #install-the-macos-app
[build]: #build-from-source
[logs]: #compare-two-test-logs
[ai]: #agent-backends
[practice]: #first-steps
[backup]: #data-and-backups
[reader]: ../app/books/R20.md#已有能力与实际边界
[memory]: ../USER_GUIDE.md#资料怎样长期积累
[handoff]: ../USER_GUIDE.md#场景之间怎样合作
[news]: ../USER_GUIDE.md#ai-每日新闻
[components]: ../USER_GUIDE.md#自由摆放组件和统一会话
[appearance]: ../USER_GUIDE.md#外观
[restore]: ../USER_GUIDE.md#本地存储和备份
