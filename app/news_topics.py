"""Local, literal matching for both the news feed and the DSH daily edition."""
from functools import lru_cache
import hashlib
import json
import re
import unicodedata

import desk
from native_host import atomic


# A selected domain includes these bilingual terms. Other words stay literal.
PRESETS = {
    '大模型': ['大語言模型','大型語言模型','大型语言模型','基座模型','LLMs','DeepSeek','Qwen','GLM','Kimi','Gemini','Claude','ChatGPT','世界模型','world model','Mistral AI','Gemma','模型推論','模型訓練','大语言模型','基础模型','多模态模型','语言模型','large language model','LLM',
              'foundation model','foundation models','language models','frontier model','frontier models',
              'AI model','AI models','模型训练','模型推理','GPT-5','GPT-6','Llama','千问','DeepSeek-V'],
    '开源模型': ['開源模型','開源大模型','開放權重','开源推理','开放模型权重','Transformers ·','vLLM','SGLang','llama.cpp','开放权重模型','open-source LLM','open source AI','open model','open-weight LLMs','模型开源','开放模型','开放权重','开源大模型','开源权重','开源语言模型','开源多模态模型',
               'open weights','open weight','open source model','open source models','open models',
               'open source AI model','open source AI models','open source LLM','open source LLMs'],
    '算力芯片': ['AI 晶片','AI晶片','AI加速器','AI 加速器','人工智慧晶片','人工智慧加速器','推論晶片','GPU 叢集','高頻寬記憶體','HBM3','HBM4','NVIDIA Blackwell','NVIDIA Rubin','Instinct MI','AI ASIC','GPU clusters','GPU cluster','accelerator chip','CoWoS','昇腾','英伟达加速卡','摩尔线程','寒武纪','AI 芯片','AI芯片','人工智能芯片','加速芯片','推理芯片','训练芯片','算力卡','GPU','GPUs',
               'TPU','TPUs','NPU','AI accelerator','AI accelerators','AI chip','AI chips','AI silicon',
               'AI processor','AI processors','inference chip','inference chips','高带宽内存','HBM'],
    'AI Agent': ['智能体','智能代理','AI agents','agentic','agent','agents','多智能体'],
    '工作流自动化': ['自动化工作流','智能工作流','workflow automation','automated workflow','n8n','Dify'],
    'AI 编程': ['AI编程','编程助手','编程智能体','代码生成','AI coding','coding agent','coding agents','Claude Code','Codex','Cursor'],
    'AI 视频': ['AI视频','视频生成','文生视频','图生视频','AI 剪辑','video generation','AI video','text to video','image to video','Seedance','可灵'],
    '数字人': ['虚拟主播','数字分身','digital human','AI avatar','AI avatars'],
    '语音合成': ['声音克隆','语音克隆','文本转语音','speech synthesis','voice cloning','text to speech','TTS'],
    '具身智能': ['人形机器人','embodied AI','embodied intelligence','humanoid robot','humanoid robots','physical AI'],
    'AI 投融资': ['AI融资','AI 融资','人工智能融资','AI funding','AI investment','AI investments'],
    'AI 治理': ['AI治理','AI监管','AI 监管','人工智能监管','人工智能治理','AI regulation','AI governance','AI Act'],
}
LIMIT=12
WIDTH=40


def fold(value):
    return ' '.join(unicodedata.normalize('NFKC',value).casefold().split())


def terms(raw):
    desk.check(type(raw) is list and len(raw)<=LIMIT,'关注词和排除词各最多 12 个。')
    unique={}
    for value in raw:
        desk.check(isinstance(value,str) and len(value)<=WIDTH and value.isprintable(),
                   '每个关键词最多 40 个可见字符。')
        word=' '.join(value.split())
        desk.check(re.search(r'\w',word) and not re.search(r'[<>\[\]{}\\,，、;；]|://',word),
                   '请逐个输入关键词，不要填写链接、标签或分隔符。')
        unique.setdefault(fold(word),word)
    return list(unique.values())


def rule(data=None):
    if data is None:
        return dict(include=[],exclude=[],mode='any')
    desk.check(type(data) is dict and set(data)=={'include','exclude','mode'}
               and data['mode'] in ('any','all'),'关键词设置无效。')
    include,exclude=terms(data['include']),terms(data['exclude'])
    desk.check(not set(map(fold,include)).intersection(map(fold,exclude)),'同一个词不能同时关注和排除。')
    return dict(include=include,exclude=exclude,mode=data['mode'] if len(include)>1 else 'any')


def active(config):
    return bool(config['include'] or config['exclude'])


def signature(config):
    if not active(config):
        return ''
    payload=[config['mode']]+[sorted(map(fold,config[name])) for name in ('include','exclude')]
    return hashlib.sha256(json.dumps(payload,ensure_ascii=False).encode()).hexdigest()[:16]


def path(base):
    file=base/'keywords.json'
    desk.check(not file.is_symlink(),'关键词设置文件不能是链接。')
    return file


def load(base):
    file=path(base)
    if not file.exists():
        return rule()
    try:
        desk.check(file.stat().st_size<8192,'关键词文件过大。')
        value=json.loads(file.read_text(encoding='utf-8'))
        desk.check(isinstance(value,dict),'无法读取关键词。')
        return rule(value)
    except (ValueError,RecursionError):
        # Never silently fall back to collecting everything.
        raise ValueError('关键词设置损坏，请在日报中重新保存。') from None


def save(base,config):
    config=rule(config)
    atomic(path(base),json.dumps(config,ensure_ascii=False,indent=2).encode())
    return config


@lru_cache(maxsize=512)
def pattern(term):
    expanded=next((values for key,values in PRESETS.items() if fold(key)==term),[])
    parts=[]
    for text in (term,*expanded):
        text=fold(text)
        # Escape all user input. Preserve short English acronym boundaries.
        left=r'(?<![a-z0-9])' if re.match('[a-z0-9]',text) else ''
        right=r'(?![a-z])' if re.search('[a-z]$',text) else ''
        body=re.escape(text).replace(r'\ ',r'[\s‐‑–—-]+')
        parts.append(left+body+right)
    return re.compile('|'.join(parts))


def matched(config,title,excerpt):
    """None rejects. An empty list accepts an exclusion-only rule."""
    content=fold(title+'\n'+excerpt)
    if any(pattern(fold(t)).search(content) for t in config['exclude']):
        return None
    words=config['include']
    hits=[t for t in words if pattern(fold(t)).search(content)]
    if words and (not hits or (config['mode']=='all' and len(hits)!=len(words))):
        return None
    return hits


def filter_row(config,row):
    hits=matched(config,row['title'],row.get('text',''))
    return None if hits is None else dict(row,hits=hits)


def summary(config):
    if not config['include']:
        return '已按排除词过滤' if config['exclude'] else '全部领域'
    return ('同时包含 ' if config['mode']=='all' else '关注 ')+'、'.join(config['include'])
