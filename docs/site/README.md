# Symbio 共生 · 产品官网

在本地双击 [docs/index.html](../index.html) 即可浏览。用右上角的 **EN** 切换英文。页面直接读取同一目录下的 `site/` 和 `images/`，无需安装依赖或启动客户端。在 GitHub 上点击 HTML 文件会打开源代码。

**体验演示**里可以把同一条读书笔记写成两种不同的开场，再看新任务怎样引用这条经验。演示使用虚构数据，选择只保留在当前页面，不会连接 DSH。截图来自中文客户端。

## Preview locally

Open [docs/index.html](../index.html) in a browser from a local checkout. Select **EN** for English or use `?lang=en`. All illustrations, styles, scripts, and screenshots are local. The interactive example runs in memory. It needs no model, account, server, or build step.

## 导出静态站点 · Export the static site

在仓库根目录运行以下命令，导出最近一次提交中的官网文件。解压后以 `index.html` 所在目录为站点根目录。其他研究文档与本地资料不在导出范围内。

Run this from the repository root. The archive contains only the website files from the latest commit. Extract it and open `index.html`, keeping the two asset directories beside it.

```sh
git archive --format=zip --output=Symbio-website.zip HEAD:docs \
  index.html site/main.js site/style.css site/symbio.svg \
  site/valley.jpg site/valley-mobile.jpg site/night.jpg \
  images/overview.jpg images/studio.jpg images/handoff.jpg \
  images/memory.jpg images/components.jpg
```
