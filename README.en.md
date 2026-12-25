<p align="center">
  <img src="docs/images/symbio.jpg" width="100%" alt="Symbio · A personal AI workspace for Mac. A hiker looks out over a winding river in a green valley.">
</p>

<h3 align="center">Pick up where the conversation left off.</h3>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong>
</p>
<p align="center">
  <strong><a href="https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg">Download for Mac</a></strong>　·　<a href="docs/site/">Website preview guide</a>　·　<a href="#first-steps">Walkthrough</a>　·　<a href="#installation">Install</a>　·　<a href="USER_GUIDE.md">Guide (中文)</a>　·　<a href="https://github.com/zcxGGmu/Symbio/releases">Releases</a>
</p>

---

Yesterday, halfway through a chat with AI, you found the perfect opening for your video. Today you need that line, the reason you picked it, and the one thing you wanted to listen for on the first take.

**Symbio is a personal AI workspace for Mac.** Take a passage from a DeepSeek Harness (DSH) conversation and save it to the task beside it. Come back to Video and your draft, revisions, and recording notes are still together. Once you’ve tried the opening out loud, you decide whether it’s worth remembering for your next script.

[![Video workspace with a DSH conversation on the left and three tasks and a recording note on the right](docs/images/studio.jpg)](docs/images/studio.jpg)

<p align="center"><sub>Symbio 4.0 · Chinese interface · Fictional sample data and an unsent prompt · Click any screenshot to enlarge</sub></p>

> [!NOTE]
> [**Symbio 4.0.1**](https://github.com/zcxGGmu/Symbio/releases/tag/v4.0.1) for Apple Silicon includes seven workspaces and supports signing in through DSH. **Building from source** adds Idea capture, Creator studio, a daily AI news digest, and local video production tools. Each build keeps its own library.

## First steps

### Turn a reading note into a ten-second opening

Switch to the practice library (练习区) in the sidebar. You can do the whole exercise by hand. Practice records stay separate from your main library.

**Start with a question.** Open Reading and press `⌘N` for a new task. Try “Why does the page look familiar when I reread it, yet I can’t explain it with the book closed?” Add a short passage, its page number, and your interpretation. Save it to your Mac (保存到本机).

**Pass along one sentence.** Start a handoff (发起协作) to Video. Specify the purpose and expiry date. In the inbox (协作箱), accept it with 接收并开始. The new task gets your summary. The full note stays in Reading.

> **Reading note**　Recognizing a passage and recalling it from memory are two different tests.
>
> **Opening line**　Close the book. How many points from that last page can you explain in your own words?

**Listen before you keep it.** Put the opening in 草稿与成果, read it aloud, and record what you heard. Complete the checks, save the task as reviewed (已验收), and send a receipt back to Reading. Use 手动提炼记忆 to propose a rule, describe when to ignore it, and approve it in Long-term Memory (长期记忆).

| Handoff · Check the scope and expiry | Memory · Review evidence and exceptions |
| :--- | :--- |
| [![A summary passed from Reading to Video](docs/images/handoff.jpg)](docs/images/handoff.jpg) | [![A proposed technique beside an approved memory](docs/images/memory.jpg)](docs/images/memory.jpg) |

**Try it on the next script.** Create another video task. Open 查原文与指定记忆, select the rule you approved, and apply it (应用到本轮). Preview the model input (预览模型输入) to see exactly what will travel with the new draft.

<details>
<summary><strong>Can I revoke a handoff or correct a memory?</strong></summary>

Revoking access, letting it expire, or making a material change to the source freezes dependent tasks and puts related memories up for review. Use task drafting or Classic Chat for material that requires an active grant. Revocation leaves sent messages, manually copied text, exports, and backups intact.

If two separate reviewed tasks flag the same version of a memory as incorrect, Symbio pauses it. You approve any revision. Feedback changes how memories are ranked. It never trains the model.

</details>

## Workspaces

Press `⌘0` for the [overview](docs/images/overview.jpg). Each workspace keeps its own conversations, layout, and memories.

In the source build, drag a workspace up or down in the sidebar. Symbio remembers the order on this Mac and updates the number shortcuts. Choose 场景 → 恢复默认场景顺序 to restore the order below.

| Default shortcut in source build | Workspace | Where you can pick up |
| :--- | :--- | :--- |
| `⌘1` | Personal review | Check whether last week’s small change actually helped |
| `⌘2` | Idea capture · Source only | Keep the original thought, what sparked it, and a keyword to find it again |
| `⌘3` | Reading | Find the original page and see what your paraphrase missed |
| `⌘4` | Investment research | Revisit the original data, assumptions, and evidence that would change your mind |
| `⌘5` | Video | Resume at a timecode and check the requirements for each platform |
| `⌘6` | Work | Compare shifts and qualifications, then prepare a question for the interview |
| `⌘7` | Hobbies | Tell different cuts apart and track missing episodes, audio, and subtitles |
| `⌘8` | Side projects | Compare inquiries, paid orders, and hours spent before you take on more work |
| `⌘9` | Creator studio · Source only | Develop an idea into a draft, send it to Video, and review each platform’s edit |

<details>
<summary><strong>Arrange your own workspace</strong> · 11 components</summary>

[![Component picker with chat, tasks, sticky notes, checklists, and more](docs/images/components.jpg)](docs/images/components.jpg)

Press `⇧⌘K` to add a component. Drag its header to move it or its lower right corner to resize it. Press `⇧⌘L` to undo, arrange, or lock the layout. Wide and narrow windows remember separate layouts. Each workspace holds up to four sticky notes. Removing a component keeps its records.

In native chat, preview a task or memory with 引用, then choose 填入 DSH. Edit before sending. Select part of a reply and use 摘取 to turn it into a draft, note, or proposed memory. Restoring an older draft creates a new version.

</details>

<details>
<summary><strong>What’s in the source build?</strong> · Notes, news, and production tools</summary>

- **Personal review → Notes → AI daily news.** Manage [RSS and Atom sources](docs/news-sources.md), filter by keyword, and schedule a digest. Follow citations or save a passage to your notes. DSH uses a remote model to write each edition, which may incur charges. [Scheduling and archives](USER_GUIDE.md)
- **Creator studio and Video.** Hand off a [script](docs/media-workbench/README.md) to the [video workspace](docs/video-workbench/README.md). With the local dependencies installed, you can use Qwen3-TTS for voice, ComfyUI for images, and WhisperX for subtitle timing. Review the result and export landscape and portrait packages. You handle publishing. [Studio guide](docs/creator-studio/README.md) · [Production workflow](docs/creator-studio/voice.md) · [Local tools](docs/creator-studio/film.md)
- **In planning.** The [content video studio](docs/content-video-studio/README.md) has a separate [local development tracker](docs/content-video-studio/index.html).

</details>

## Installation

**[Download Symbio 4.0.1](https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg)**　·　Apple Silicon　·　macOS 13+　·　12.7 MB　·　[SHA-256](https://github.com/zcxGGmu/Symbio/releases/download/v4.0.1/Symbio-4.0.1-macOS-arm64.dmg.sha256)

1. Verify the download source and checksum. Open the DMG, drag **Symbio.app** to Applications, and eject the disk image. Python and PyYAML are included. The deployment target is macOS 13. Individual OS versions have limited testing. Intel Macs are unsupported.
2. Launch Symbio from Applications. The library starts empty. You can create tasks, write notes, and make backups right away. Before upgrading, back up your library and quit the old version with `⌘Q`.
3. **For AI features**, install [DeepSeek Harness for desktop](https://www.deepseek.com/download/) separately. Sign in and select a default model in DSH. Restart Symbio and select DSH Core in the sidebar to check the provider and model. Direct sign-in needs no extra API key. DSH’s custom `llm-pi-ai` HTTPS provider also works.

> [!IMPORTANT]
> This build is ad hoc signed and has no Apple notarization. If macOS cannot verify the developer, follow [Apple’s instructions](https://support.apple.com/en-us/102445) only after checking the source and checksum and deciding you trust the build. Stop if macOS reports damage or malware.

<details>
<summary>How do I verify the download?</summary>

Keep the DMG and the SHA-256 file in Downloads with their original names. Run the following in Terminal and look for `OK`.

```sh
cd ~/Downloads
shasum -a 256 -c Symbio-4.0.1-macOS-arm64.dmg.sha256
```

</details>

## Data and backups

**Records stay on your Mac. AI inference runs remotely.** DSH sends workspace instructions, messages, relevant history, and referenced material to the selected provider. This includes practice sessions. Check for sensitive information, usage fees, and provider retention policies. Testing the connection sends a fixed test message.

- **Installed app** — Press `⇧⌘G` in Finder and enter `~/Library/Application Support/Symbio/`.
- **Source build** — Look in the project root. Both builds use 本地资料 for data and 本地备份 for backups. The two locations do not sync automatically.
- **Backups** — Press `⇧⌘B` to back up the active library. Back up practice and main libraries separately. Data and backups are unencrypted. Keep separate copies of external assets and standalone files from native sessions. [Recovery instructions (中文)](USER_GUIDE.md) · [Restore tool](app/restore_backup.py)

<details>
<summary>Moving from source or missing a task?</summary>

Check your workspace, filters, and active library. Symbio reopens in the main library. Both builds use `127.0.0.1:18761`, so open only one at a time.

Before moving, back up each library, quit both builds, and keep the original project. If the installed library is empty, rename its empty 本地资料 folder for safekeeping and copy the entire 本地资料 folder from the source project into its place. Reopen and check tasks, layouts, and conversations. If both libraries contain work, keep separate copies and avoid merging or overwriting them.

</details>

## Architecture

AppKit owns the window. WebKit renders the workspace and native DSH chat. A Python service listening on loopback manages task versions, permissions, and backups.

[![Data flow between the Mac window, local service, local files, and the remote model configured in DSH. Diagram in Chinese.](docs/images/architecture.svg)](docs/images/architecture.svg)

<details>
<summary><strong>Run, test, and build from source</strong></summary>

Install the Xcode Command Line Tools on an Apple Silicon Mac. Check that `/usr/bin/python3 -c 'import yaml'` succeeds and install PyYAML for that interpreter if needed. The checked-in launcher targets arm64 on macOS 27.0. These commands rebuild it on your machine.

```sh
git clone https://github.com/zcxGGmu/Symbio.git
cd Symbio
/bin/zsh app/build-mac.sh
/usr/bin/codesign --verify --strict ./Symbio.app
open ./Symbio.app
```

Run the tests from the repository root. The grid suite requires Node.js.

```sh
(cd app && python3 -B -m unittest discover)
node app/test_grid.cjs
```

Before moving a source build, quit the app and keep the whole project, including hidden Git metadata. Recheck absolute paths and scheduled news jobs. [Development notes](AGENTS.md) · [DMG packaging](app/packaging/README.md) · [Architecture and validation](docs/architecture-and-validation.md)

</details>

<details>
<summary>Code map</summary>

| Area | Entry points |
| :--- | :--- |
| Mac window and local service | [Symbio.m](app/Symbio.m) · [server.py](app/server.py) |
| Native sessions and references | [native_host.py](app/native_host.py) · [frame-bridge.js](app/frame-bridge.js) |
| Drafting and routing | [engine.py](app/engine.py) · [dialogue.py](app/dialogue.py) · [dsh_route.py](dsh-core/dsh_route.py) |
| Tasks, memory, and layout | [desk.py](app/desk.py) · [learning.py](app/learning.py) · [boards.py](app/boards.py) · [grid.js](app/grid.js) |
| Workspaces and assistant | [scenes.py](app/scenes.py) · [Shared instructions](workspace/AGENTS.md) · [Skills](workspace/.dsh/skills/) |
| News | [news_sources.py](app/news_sources.py) · [daily.py](app/daily.py) · [daily_editor.py](app/daily_editor.py) · [daily_schedule.py](app/daily_schedule.py) · [daily.js](app/daily.js) |

</details>

---

[Design research](docs/system-blueprint.md) · [Related projects](docs/github-project-comparison.md) · [Report an issue](https://github.com/zcxGGmu/Symbio/issues)

Thanks to [Luanyujia Workbench](https://github.com/mashanglinyu/luanyujia-workbench) for sharing the design decisions that informed Symbio’s workspaces and components.
