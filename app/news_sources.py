"""Per-vault source selection. Only public HTTPS feeds can be added."""
from datetime import datetime
import gzip
import io
import zlib
import hashlib
import ipaddress
import json
import os
import re
import socket
import subprocess
import threading
import time
from urllib.parse import urlsplit, urlunsplit, parse_qsl

import desk
from native_host import atomic

CATALOG={}
LIMIT=32
MAX_BYTES=5_000_000
LOCK=threading.Lock()
GATE=threading.BoundedSemaphore(8)


def preset(name,url,category,about,region='world',*,host='',mode='feed',on=True,cap=6,mixed=False):
    domain=host or urlsplit(url).hostname.removeprefix('www.')
    CATALOG[name]=dict(name=name,url=url,host=domain,category=category,about=about,region=region,
                       mode=mode,default=on,cap=cap,mixed=mixed,custom=False)


def hub(name,owner,region='cn'):
    preset(name,'https://huggingface.co/api/models?author='+owner+'&sort=createdAt&direction=-1&limit=10',
           '模型库','Hugging Face · '+owner+' 公开模型记录',region,mode='hub',cap=2)
    CATALOG[name]['owner']=owner


def release(name,repo,on=True):
    preset(name,'https://github.com/'+repo+'/releases.atom','开源发布',repo+' · 版本说明',mode='release',on=on,cap=2)


# Keep names of the original eleven sources stable for old archives.
preset('IT之家','https://www.ithome.com/rss/','媒体','国内产品与硬件快讯','cn',mixed=True)
preset('爱范儿','https://www.ifanr.com/feed','媒体','产品实测与应用体验','cn',mixed=True)
preset('36氪','https://www.36kr.com/feed','媒体','产业进展与公司动态','cn',mixed=True)
preset('OpenAI','https://openai.com/news/rss.xml','官方','模型发布、研究与评估')
preset('TechCrunch','https://techcrunch.com/category/artificial-intelligence/feed/','媒体','AI 公司与产品')
preset('The Decoder','https://the-decoder.com/feed/','媒体','模型进展与论文报道')
preset('The Verge','https://www.theverge.com/rss/ai-artificial-intelligence/index.xml','媒体','产品、政策与行业影响')
preset('MIT 科技评论','https://www.technologyreview.com/topic/artificial-intelligence/feed/','媒体','技术与社会影响')
preset('Google AI','https://blog.google/innovation-and-ai/technology/ai/rss/','官方','Gemini 与产品更新')
preset('DeepMind','https://deepmind.google/blog/rss.xml','官方','模型研究与技术发布')
preset('MIT News','https://news.mit.edu/rss/topic/artificial-intelligence2','研究','高校研究与方法')
hub('通义千问','Qwen')
hub('DeepSeek','deepseek-ai')
hub('智谱 GLM','zai-org')
hub('月之暗面 Kimi','moonshotai')
hub('Mistral AI','mistralai','world')
preset('雷峰网','https://www.leiphone.com/feed','媒体','产业调查与国内 AI 团队','cn',mixed=True)
preset('极客公园','https://www.geekpark.net/rss/','媒体','科技公司与产品访谈','cn',mixed=True)
preset('钛媒体','https://www.tmtpost.com/rss.xml','媒体','产业与资本动态','cn',mixed=True,on=False)
preset('虎嗅','https://rss.huxiu.com/','媒体','国内行业观察','cn',host='huxiu.com',mixed=True,on=False)
preset('科技新报 · 半导体','https://technews.tw/category/semiconductor/feed/','芯片','晶圆、封装与芯片供应链','cn')
preset('Hugging Face 博客','https://huggingface.co/blog/feed.xml','开源发布','仅标题线索 · 只在原始动态展示',mode='headlines')
release('vLLM','vllm-project/vllm')
release('Transformers','huggingface/transformers')
release('SGLang','sgl-project/sglang')
release('llama.cpp','ggml-org/llama.cpp',False)
release('TensorRT-LLM','NVIDIA/TensorRT-LLM',False)
release('Ollama','ollama/ollama',False)
preset('arXiv · 计算语言学','https://rss.arxiv.org/rss/cs.CL','研究','cs.CL 新论文 · 未经同行评议',host='arxiv.org',mode='paper',cap=4)
preset('arXiv · 计算机体系结构','https://rss.arxiv.org/rss/cs.AR','研究','cs.AR 加速器与存储 · 预印本',host='arxiv.org',mode='paper',cap=3)
preset('Interconnects','https://www.interconnects.ai/feed','研究','开放权重与训练方法评论',on=False)
preset('Ahead of AI','https://magazine.sebastianraschka.com/feed','研究','模型架构与训练技术解读',on=False)
preset('Microsoft Research','https://www.microsoft.com/en-us/research/feed/','官方','微软研究院论文与工程进展',on=False)
preset('AWS 机器学习','https://aws.amazon.com/blogs/machine-learning/feed/','官方','部署实践与推理基础设施',on=False)
preset('NVIDIA 技术博客','https://developer.nvidia.com/blog/feed/','官方','GPU、CUDA 与推理优化')
preset('NVIDIA 中文博客','https://blogs.nvidia.cn/feed/','官方','英伟达产品与产业合作','cn')
preset('AMD ROCm','https://rocm.blogs.amd.com/blog/atom.xml','官方','AMD GPU、算子与实测')
preset('Semiconductor Engineering','https://semiengineering.com/feed/','芯片','芯片设计、工艺与先进封装')
preset('IEEE Spectrum','https://spectrum.ieee.org/feeds/topic/semiconductors.rss','芯片','半导体技术与研究')
preset('EE Times','https://www.eetimes.com/feed/','芯片','产业链与硬件设计')
preset('SemiAnalysis','https://newsletter.semianalysis.com/feed','芯片','算力成本与集群 · 可能仅有付费文摘')
preset('ServeTheHome','https://www.servethehome.com/feed/','芯片','服务器、加速卡与系统实测')
preset('Data Center Dynamics','https://www.datacenterdynamics.com/en/rss/','芯片','机房、电力与算力基础设施')
preset('InfoQ AI','https://feed.infoq.com/ai-ml-data-eng/','媒体','机器学习工程与架构',host='infoq.com',on=False)
preset('Latent Space','https://latent.space/feed','媒体','开发者访谈与模型观察',on=False)
preset('Tom’s Hardware','https://www.tomshardware.com/feeds.xml','芯片','处理器、显卡与硬件快讯',on=False,mixed=True)


def domain(value):
    desk.check(isinstance(value,str) and 3<=len(value)<=253 and re.fullmatch(
        r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}',value)
        and value.split('.')[-1] not in ('localhost','local','internal','home','arpa','lan','onion','test','invalid'),
        '只支持公开站点的完整域名。')
    return value


def custom(data):
    desk.check(isinstance(data,dict),'请填写新闻源。')
    name,url,region=(data.get(k) for k in ('name','url','region'))
    desk.check(isinstance(name,str) and re.fullmatch(r'[\w\u4e00-\u9fff][\w .·&+()（）–-]{0,39}',name)
               and name==name.strip(),'名称限 40 字，请使用文字、数字或常见标点。')
    desk.check(region in ('cn','world'),'请选择来源分组。')
    desk.check(isinstance(url,str) and 8<len(url)<=1500 and url.isascii()
               and not re.search(r'[\x00-\x20\x7f<>"`\\#{}\[\]]',url),'请填写公开 HTTPS 订阅地址。')
    u=urlsplit(url)
    desk.check(u.scheme=='https' and u.hostname and u.netloc.lower() in (u.hostname,u.hostname+':443'),
               '仅支持 HTTPS 订阅，不接受账号、密码或非标准端口。')
    host=domain(u.hostname)
    desk.check(not any(re.search(r'token|secret|auth|api.?key|signature|password|access.?key|^key$',k,re.I)
                       for k,_ in parse_qsl(u.query,keep_blank_values=True)),'请勿使用含凭据的订阅地址。')
    url=urlunsplit(('https',host,u.path or '/',u.query,''))
    article=data.get('host','')
    desk.check(isinstance(article,str),'原文域名格式错误。')
    article=domain((article.strip().lower() or host).removeprefix('www.'))
    return dict(name=name,url=url,host=article,region=region,mode='feed',custom=True,
                category='自定义',about=host,cap=6,mixed=False)


def key(spec):
    return hashlib.sha256((spec['name']+'\n'+spec['url']+'\n'+spec['host']).encode()).hexdigest()[:24]


def normalized(value):
    desk.check(type(value) is dict and set(value)=={'switches','removed','custom'},'新闻源配置格式无效。')
    switches,removed,items=(value[k] for k in ('switches','removed','custom'))
    desk.check(type(items) is list and len(items)<=LIMIT,'最多支持 32 个自定义来源。')
    desk.check(type(removed) is list and all(isinstance(k,str) and k in CATALOG for k in removed),
               '找不到对应的内置来源。')
    names={k.casefold() for k in CATALOG}
    urls={r['url'] for r in CATALOG.values()}
    saved=[]
    for item in items:
        spec=custom(item)
        name=spec['name'].casefold()
        desk.check(name not in names and spec['url'] not in urls,'名称或订阅地址已存在，请在列表中启用或恢复。')
        names.add(name)
        urls.add(spec['url'])
        saved.append({k:spec[k] for k in ('name','host','url','region')})
    valid=set(CATALOG).union(r['name'] for r in saved)
    desk.check(type(switches) is dict and all(k in valid and type(v) is bool for k,v in switches.items()),
               '新闻源开关状态无效。')
    return dict(switches=switches,removed=removed,custom=saved)


def load(base):
    file=base/'sources.json'
    desk.check(not file.is_symlink(),'请检查新闻源设置路径。')
    if not file.exists():
        return dict(switches={},removed=[],custom=[])
    desk.check(file.stat().st_size<=150000,'新闻源设置文件异常。')
    return normalized(json.loads(file.read_text(encoding='utf-8')))


def options(settings):
    for r in list(CATALOG.values())+[custom(item) for item in settings['custom']]:
        name=r['name']
        removed=name in settings['removed']
        yield dict(r,removed=removed,enabled=not removed and settings['switches'].get(name,r.get('default',True)))


def active(base):
    return {r['name']:r for r in options(load(base)) if r['enabled']}


def fingerprint(records):
    return hashlib.sha256('\n'.join(sorted(key(spec) for spec in records.values())).encode()).hexdigest()[:16]


def health_file(base,spec):
    folder=base/'checks'
    file=folder/(key(spec)+'.json')
    desk.check(not folder.is_symlink() and not file.is_symlink(),'请检查订阅状态目录。')
    return file


def status(base,spec):
    path=health_file(base,spec)
    try:
        record=json.loads(path.read_text(encoding='utf-8'))
        if isinstance(record,dict):
            return record
    except (OSError,ValueError):
        pass
    return {}


def note(base,spec,**fields):
    result=dict(checked=datetime.now().astimezone().isoformat(timespec='seconds'),**fields)
    try:
        atomic(health_file(base,spec),json.dumps(result,ensure_ascii=False).encode())
    except (OSError,ValueError):
        pass
    return result


def addresses(host):
    # Pin a verified public address for this request, with the original TLS hostname.
    ips=[]
    try:
        resolved=socket.getaddrinfo(host,443,type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise ValueError('本机无法解析公开域名，请检查 DNS 和订阅地址。') from None
    for _,_,_,_,addr in resolved:
        ip=ipaddress.ip_address(addr[0])
        desk.check(ip.is_global and not (ip.is_multicast or ip.is_reserved or ip.is_loopback or
                   ip.is_link_local or ip.is_unspecified or getattr(ip,'ipv4_mapped',None) or
                   getattr(ip,'teredo',None) or getattr(ip,'sixtofour',None)),
                   '不允许访问内网、本机或保留地址。')
        ips.append(str(ip) if ip.version==4 else '['+str(ip)+']')
    desk.check(ips,'无法解析订阅域名。')
    return sorted(set(ips))[:4]


def download(spec):
    args=['/usr/bin/curl','-q','--globoff','--proto','=https','-sS','--connect-timeout','10',
          '--max-time','21','--max-filesize',str(MAX_BYTES),'--write-out','\n%{http_code}']
    if spec['custom']:
        host=urlsplit(spec['url']).hostname
        ips=addresses(host)
        # The TLS host stays unchanged. A configured proxy also receives a pinned target.
        args+=['--connect-to',host+':443:'+ips[0]+':443']
    for attempt in range(2):
        with GATE:
            p=subprocess.run(args+['--url',spec['url']],capture_output=True,timeout=24)
        body,_,code=p.stdout.rpartition(b'\n')
        if attempt or not (p.returncode in (5,6,7,18,28,52,55,56,92) or code in (b'502',b'503',b'504')):
            break
        time.sleep(0.5)
    if p.returncode or len(body)>MAX_BYTES:
        raise ValueError('订阅文件超过 5 MB。' if p.returncode==63 or len(body)>MAX_BYTES else '无法连接，请检查网络与证书。')
    if code[:1]==b'3':
        raise ValueError('订阅地址发生跳转，请直接使用最终 HTTPS 地址。')
    if code!=b'200':
        raise ValueError('订阅站点返回 HTTP '+code.decode('ascii',errors='ignore')[:3]+'。')
    # Some edge caches send a gzip member even with no content negotiation.
    if body.startswith(b'\x1f\x8b'):
        try:
            with gzip.GzipFile(fileobj=io.BytesIO(body)) as stream:
                body=stream.read(MAX_BYTES+1)
        except (OSError,EOFError,zlib.error):
            raise ValueError('订阅压缩文件无法解码。') from None
        desk.check(len(body)<=MAX_BYTES,'解压后的订阅文件超过 5 MB。')
    return body


def manage(base,data):
    import daily
    import review
    op=data.get('action','list')
    name=data.get('name')
    if op in ('probe','check'):
        if op=='probe':
            spec=custom(data.get('source'))
            settings=load(base)
            normalized(dict(settings,custom=settings['custom']+[spec]))
        else:
            records={r['name']:r for r in options(load(base)) if not r['removed']}
            desk.check(isinstance(name,str) and name in records,'新闻源已变更，请刷新。')
            spec=records[name]
        return review.probe(base,spec)
    with LOCK:
        settings=load(base)
        if op!='list':
            base.mkdir(parents=True,exist_ok=True)
            fd=daily.claim(base)
            desk.check(fd is not None,'日报正在生成，请稍后再修改来源。')
            try:
                if op=='add':
                    item=custom(data.get('source'))
                    settings['custom'].append(item)
                    enabled=data.get('enabled',True)
                    if enabled:
                        verify=status(base,item)
                        desk.check(verify.get('ok') and verify.get('verified')==data.get('verified')
                                   and bool(data.get('verified')),'请先检测这个地址，或选择停用后保存。')
                    settings['switches'][item['name']]=enabled
                else:
                    records={r['name']:r for r in options(settings)}
                    desk.check(isinstance(name,str) and name in records,'找不到新闻源。')
                    row=records[name]
                    if op=='toggle':
                        desk.check(not row['removed'],'请先恢复来源。')
                        settings['switches'][name]=data.get('enabled')
                    elif op=='remove':
                        settings['switches'].pop(name,None)
                        if row['custom']:
                            settings['custom']=[r for r in settings['custom'] if r['name']!=name]
                        elif not row['removed']:
                            settings['removed'].append(name)
                    elif op=='restore' and row['removed']:
                        settings['removed'].remove(name)
                        settings['switches'][name]=False
                    else:
                        raise ValueError('新闻源操作无效。')
                settings=normalized(settings)
                atomic(base/'sources.json',json.dumps(settings,ensure_ascii=False,indent=2).encode())
            finally:
                os.close(fd)
        rows=[dict(r,health=status(base,r)) for r in options(settings)]
        return dict(rows=rows,version=fingerprint({r['name']:r for r in rows if r['enabled']}))
