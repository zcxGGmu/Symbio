# 共生 · AI 每日新闻来源手册

在「个人复盘 → 笔记库 → AI 每日新闻」点「新闻源」。数字是当前启用数。推荐从自己的三个关注方向开始，打开「关键词 → 预览命中」，看看今天有哪些材料。预览只采集公开内容，不调用模型。

## 先分清三个问题

| 关注方向 | 先看哪里 | 接着核对什么 |
| --- | --- | --- |
| 大模型 | [OpenAI](https://openai.com/news/)、[DeepMind](https://deepmind.google/blog/)、[通义千问](https://huggingface.co/Qwen)、[DeepSeek](https://huggingface.co/deepseek-ai) | 区分厂商发布、仓库创建和实际上线。拿技术文档与独立报道核对使用门槛、测试条件和局限。 |
| 开源模型 | [智谱](https://huggingface.co/zai-org)、[Kimi](https://huggingface.co/moonshotai)、[Mistral](https://huggingface.co/mistralai) 等公开库，配合 [Transformers](https://github.com/huggingface/transformers/releases)、[vLLM](https://github.com/vllm-project/vllm/releases) 和 [SGLang](https://github.com/sgl-project/sglang/releases) | 许可标签只提供线索。检查权重是否真的提供下载、模型卡与许可条款。框架支持某架构与模型正式发布是两件事。 |
| 算力芯片 | [NVIDIA 技术博客](https://developer.nvidia.com/blog/)、[AMD ROCm](https://rocm.blogs.amd.com/)、[半导体工程](https://semiengineering.com/)、[科技新报](https://technews.tw/category/semiconductor/) | 区分芯片规格和实测吞吐。对照精度、批量、上下文、功耗和软件版本，跟踪 HBM、封装、互联与供电。 |

国内产业新闻可结合[雷峰网](https://www.leiphone.com/us/rss)、极客公园、IT之家和 36氪。媒体对同一篇公告的转述仍只有一个事实来源。论文与厂商自测有不同的证据边界，重要结论请点回原文。

## 选源过程与局限

2026 年 12 月 24 日在本机调查了超过 120 个候选订阅地址，另查 Hugging Face 组织接口。同一家媒体可能有多个地址。逐项检查可访问性、条目时间、有效原文域名、是否带文字、更新频率和相关度。从中保留 46 个入口，默认开启 34 个。检测通过只表示当时能解析到带有效日期和原文的条目，不能保证每个来源每天都有新内容。

- 量子位、开源中国的候选地址本轮返回 403，智东西返回 500，机器之心的旧订阅跳转到数据服务页，Anthropic 的几个待选地址返回 404。未将这些地址放入默认清单。可在找到稳定公开订阅后自行添加。
- SemiAnalysis 站点旧订阅最后一条停留在 2025 年，改用更新中的 newsletter 订阅。付费内容只处理公开部分。Hugging Face 博客本轮只有标题，保留在「原始动态」中。
- GitHub 取版本说明，arXiv 只取新论文和交叉投稿，预印本不视为同行评议结论。Hugging Face 只读取五个指定团队的公开模型记录，以仓库创建时间定位，无法捕获所有后续权重补发与许可变更。
- 每次生成回看 36 小时。原始动态回看七天，受各站实际返回窗口限制。高频媒体可能只返回最新数十条。没有自动抓取原文网页全文，没有登录站点或绕过订阅限制。

## 筛选与归档

1. 只请求已启用的地址。手动检测某一条时会单独访问它。先核对时间、原文域名，再以标题和订阅里的摘要或正文节选匹配。关键词不会作为检索参数发给站点。
2. 若关注词只含大模型、开源模型、算力芯片中的一项或多项，综合媒体还会按标题及开头文字检查相关性，跳过部分拼盘早报。自定义词仍可照常搜索。涉及同义词和多义词时可能误选或漏选。
3. 对链接去除常见跟踪参数，保留区分文章的参数，按标题和链接去重，跳过前两天已引用的链接。优先标题直接命中与有材料的一手来源。每轮各源先取一条，再取下一条。一般来源最多 6 条，模型库和软件发布各 2 条，两类论文各 4 条和 3 条。共选至多 80 条候选。
4. DSH 收到入选的公开材料、来源名、命中词与近期同范围的公开标题，负责合并同一事件、判断相关性和写作。引用按编号回填。只靠标题的材料不进日报。没有合格候选时不请求模型。已生成的当日同范围日报不会被更改来源的操作覆盖。
5. 每个资料区在 `review/daily/sources.json` 记录自定义来源和相对内置清单的修改，首次修改时才创建。备份包含来源设置和归档，不含检测状态及动态缓存。自定义来源被删除后，归档仍保留当时的出处和域名，供离线校验。外部链接是否可访问由原站决定。

## 添加自己的来源

- 填写名称、地区和最终的公开 HTTPS 订阅地址，支持 UTF-8 RSS、Atom，至多 32 个自定义来源。请使用无凭据的订阅，避免在名称中写私人信息。只填站点首页通常无法解析。
- 如果订阅在 `feeds.example.org`，文章落在 `example.org`，把「原文域名」填成 `example.org`。系统只接受指定域名和对应的 www 变体。点击「检测订阅」，成功后点「添加并启用」。也可「保存为停用」，稍后检测。
- 订阅需要能通过本机 DNS 解析到公网地址，使用 443 端口、有效 HTTPS 证书，不跟随重定向。订阅和解压后的内容上限均为 5 MB。检测提示跳转时请直接填写最终订阅地址。
- 点击开关可停用或重新启用。自定义源可以删除，内置源移除后可从「已移除」恢复，恢复时默认停用。全部停用时自动采集暂停。检测失败请从「需检查」查看原因，确认原始链接、时区和网络后重试。

## 内置清单

下表的链接为实际请求入口。模型库为 JSON，其余为 RSS 或 Atom。


### 默认启用

| 来源 | 类型 | 主要用途 |
| --- | --- | --- |
| [IT之家](https://www.ithome.com/rss/) | 媒体 | 国内产品与硬件快讯 |
| [爱范儿](https://www.ifanr.com/feed) | 媒体 | 产品实测与应用体验 |
| [36氪](https://www.36kr.com/feed) | 媒体 | 产业进展与公司动态 |
| [OpenAI](https://openai.com/news/rss.xml) | 官方 | 模型发布、研究与评估 |
| [TechCrunch](https://techcrunch.com/category/artificial-intelligence/feed/) | 媒体 | AI 公司与产品 |
| [The Decoder](https://the-decoder.com/feed/) | 媒体 | 模型进展与论文报道 |
| [The Verge](https://www.theverge.com/rss/ai-artificial-intelligence/index.xml) | 媒体 | 产品、政策与行业影响 |
| [MIT 科技评论](https://www.technologyreview.com/topic/artificial-intelligence/feed/) | 媒体 | 技术与社会影响 |
| [Google AI](https://blog.google/innovation-and-ai/technology/ai/rss/) | 官方 | Gemini 与产品更新 |
| [DeepMind](https://deepmind.google/blog/rss.xml) | 官方 | 模型研究与技术发布 |
| [MIT News](https://news.mit.edu/rss/topic/artificial-intelligence2) | 研究 | 高校研究与方法 |
| [通义千问](https://huggingface.co/api/models?author=Qwen&sort=createdAt&direction=-1&limit=10) | 模型库 | Hugging Face · Qwen 公开模型记录 |
| [DeepSeek](https://huggingface.co/api/models?author=deepseek-ai&sort=createdAt&direction=-1&limit=10) | 模型库 | Hugging Face · deepseek-ai 公开模型记录 |
| [智谱 GLM](https://huggingface.co/api/models?author=zai-org&sort=createdAt&direction=-1&limit=10) | 模型库 | Hugging Face · zai-org 公开模型记录 |
| [月之暗面 Kimi](https://huggingface.co/api/models?author=moonshotai&sort=createdAt&direction=-1&limit=10) | 模型库 | Hugging Face · moonshotai 公开模型记录 |
| [Mistral AI](https://huggingface.co/api/models?author=mistralai&sort=createdAt&direction=-1&limit=10) | 模型库 | Hugging Face · mistralai 公开模型记录 |
| [雷峰网](https://www.leiphone.com/feed) | 媒体 | 产业调查与国内 AI 团队 |
| [极客公园](https://www.geekpark.net/rss/) | 媒体 | 科技公司与产品访谈 |
| [科技新报 · 半导体](https://technews.tw/category/semiconductor/feed/) | 芯片 | 晶圆、封装与芯片供应链 |
| [Hugging Face 博客](https://huggingface.co/blog/feed.xml) | 开源发布 | 仅标题线索 · 只在原始动态展示 |
| [vLLM](https://github.com/vllm-project/vllm/releases.atom) | 开源发布 | vllm-project/vllm · 版本说明 |
| [Transformers](https://github.com/huggingface/transformers/releases.atom) | 开源发布 | huggingface/transformers · 版本说明 |
| [SGLang](https://github.com/sgl-project/sglang/releases.atom) | 开源发布 | sgl-project/sglang · 版本说明 |
| [arXiv · 计算语言学](https://rss.arxiv.org/rss/cs.CL) | 研究 | cs.CL 新论文 · 未经同行评议 |
| [arXiv · 计算机体系结构](https://rss.arxiv.org/rss/cs.AR) | 研究 | cs.AR 加速器与存储 · 预印本 |
| [NVIDIA 技术博客](https://developer.nvidia.com/blog/feed/) | 官方 | GPU、CUDA 与推理优化 |
| [NVIDIA 中文博客](https://blogs.nvidia.cn/feed/) | 官方 | 英伟达产品与产业合作 |
| [AMD ROCm](https://rocm.blogs.amd.com/blog/atom.xml) | 官方 | AMD GPU、算子与实测 |
| [Semiconductor Engineering](https://semiengineering.com/feed/) | 芯片 | 芯片设计、工艺与先进封装 |
| [IEEE Spectrum](https://spectrum.ieee.org/feeds/topic/semiconductors.rss) | 芯片 | 半导体技术与研究 |
| [EE Times](https://www.eetimes.com/feed/) | 芯片 | 产业链与硬件设计 |
| [SemiAnalysis](https://newsletter.semianalysis.com/feed) | 芯片 | 算力成本与集群 · 可能仅有付费文摘 |
| [ServeTheHome](https://www.servethehome.com/feed/) | 芯片 | 服务器、加速卡与系统实测 |
| [Data Center Dynamics](https://www.datacenterdynamics.com/en/rss/) | 芯片 | 机房、电力与算力基础设施 |

### 可选来源

| 来源 | 类型 | 主要用途 |
| --- | --- | --- |
| [钛媒体](https://www.tmtpost.com/rss.xml) | 媒体 | 产业与资本动态 |
| [虎嗅](https://rss.huxiu.com/) | 媒体 | 国内行业观察 |
| [llama.cpp](https://github.com/ggml-org/llama.cpp/releases.atom) | 开源发布 | ggml-org/llama.cpp · 版本说明 |
| [TensorRT-LLM](https://github.com/NVIDIA/TensorRT-LLM/releases.atom) | 开源发布 | NVIDIA/TensorRT-LLM · 版本说明 |
| [Ollama](https://github.com/ollama/ollama/releases.atom) | 开源发布 | ollama/ollama · 版本说明 |
| [Interconnects](https://www.interconnects.ai/feed) | 研究 | 开放权重与训练方法评论 |
| [Ahead of AI](https://magazine.sebastianraschka.com/feed) | 研究 | 模型架构与训练技术解读 |
| [Microsoft Research](https://www.microsoft.com/en-us/research/feed/) | 官方 | 微软研究院论文与工程进展 |
| [AWS 机器学习](https://aws.amazon.com/blogs/machine-learning/feed/) | 官方 | 部署实践与推理基础设施 |
| [InfoQ AI](https://feed.infoq.com/ai-ml-data-eng/) | 媒体 | 机器学习工程与架构 |
| [Latent Space](https://latent.space/feed) | 媒体 | 开发者访谈与模型观察 |
| [Tom’s Hardware](https://www.tomshardware.com/feeds.xml) | 芯片 | 处理器、显卡与硬件快讯 |
