"""Local review notebook. Public headlines use enabled sources, never notebook text."""
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
import json
import re
import subprocess
import threading
from urllib.parse import urlsplit, urlunsplit, urljoin, parse_qsl, urlencode
import xml.etree.ElementTree as ET

import desk
import native_host
import news_topics
import news_sources as sources

TOPICS = ('news', 'invest', 'clarity', 'society', 'dialogue', 'reading', 'resume', 'agents')
SOURCES = {k:(r['url'],r['host']) for k,r in sources.CATALOG.items() if r['default']}
DOMESTIC = frozenset(k for k,r in sources.CATALOG.items() if r['region']=='cn')
AI = re.compile(r'人工智能|大模型|智能体|生成式|深度学习|人形机器人|机器学习|神经网络|具身智能|推理模型|算力|'
                r'(?<![a-z])ai(?![a-z])|openai|deepseek|深度求索|千问|豆包|智谱|大语言模型|'
                r'chatgpt|gpt-|gemini|claude|anthropic|codex|copilot|agent|llm|grok|kimi|minimax', re.I)
FEED_LOCKS = [threading.Lock() for _ in range(64)]


def storage():
    root = desk.root() / 'review'
    desk.check(not root.is_symlink(), '复盘目录不能使用符号链接。')
    return root


def note_fields(item):
    topic = item.get('topic')
    desk.check(topic in TOPICS, '请选择复盘专题。')
    title = desk.clean(item['title'], 160)
    body = item['body']
    desk.check(isinstance(body, str) and len(body) <= 64000, '笔记正文最多 64000 字。')
    desk.check(title or body.strip(), '请填写标题或正文。')
    date = item['date']
    desk.check(isinstance(date, str) and date and desk.valid_date(date), '请设置笔记日期。')
    desk.check(all(type(item[k]) is bool for k in ('star', 'archived')), '笔记标记无效。')
    fields = dict(topic=topic, title=title, body=body, date=date,
                  star=item['star'], archived=item['archived'])
    if 'reviewAt' in item:
        fields['reviewAt'] = desk.valid_date(desk.clean(item['reviewAt'], 10))
    return fields


def validate(item, name):
    desk.check(isinstance(item, dict) and desk.ident(item['id']) == name
               and type(item['rev']) is int and item['rev'] > 0, '笔记编号或版本无效。')
    datetime.fromisoformat(item['at'])
    result=dict(note_fields(item), id=name, rev=item['rev'], at=item['at'])
    if 'contentRev' in item:
        desk.check(type(item['contentRev']) is int and 1<=item['contentRev']<=item['rev'],'无效的正文版本。')
        result['contentRev']=item['contentRev']
    if 'evidence' in item:
        ref = item['evidence']
        desk.check(isinstance(ref, dict) and ref['kind'] == 'knowledge' and desk.ident(ref['id'])
                   and all(type(ref[k]) is int and ref[k] > 0 for k in ('version', 'epoch', 'line'))
                   and type(ref['offset']) is int and ref['offset'] >= 0 and desk.clean(ref['quote'], 8000)
                   and desk.clean(ref['title'], 250), '无效的笔记来源。')
        result['evidence'] = ref
    if 'research' in item:
        ref=item['research']
        desk.check(isinstance(ref,dict) and ref['kind']=='knowledge' and desk.ident(ref['id']),'无效的实测依据。')
        result['research']=ref
    return result


def load(path):
    desk.check(not path.is_symlink(), '不能打开外部笔记链接。')
    return validate(json.loads(path.read_text(encoding='utf-8')), path.stem)


def action(data, research=None, evidence=None, *, assigned_id=None):
    desk.check(data['scene'] == 'review', '请进入个人复盘。')
    base = storage()
    if data['op'] == 'reviewList':
        rows = []
        bad = 0
        for path in base.glob('*.json'):
            if not re.fullmatch('[0-9a-f]{16}', path.stem):
                continue
            try:
                note = load(path)
                if data.get('forReuse') is True and any(
                    field in note and not current(note[field], strict=True)
                    for field in ('evidence', 'research')
                ):
                    continue
                if 'evidence' in note:
                    note['evidenceCurrent'] = data.get('forReuse') is True or current(note['evidence'])
                rows.append(note)
            except (KeyError, ValueError, TypeError, OSError):
                bad += 1
        return dict(notes=sorted(rows, key=lambda n:n['at'], reverse=True), unreadable=bad)
    item = data['note']
    fields = note_fields(item)
    rev = item['rev']
    desk.check(type(rev) is int and rev >= 0, '版本错误。')
    key = desk.ident(item['id']) if rev else (desk.ident(assigned_id) if assigned_id else desk.uid())
    path = base / (key+'.json')
    desk.check(not path.is_symlink() and ((not rev and not path.exists()) or
               (rev and path.is_file() and load(path)['rev'] == rev)),
               '笔记已被其他窗口修改，请先复制当前内容，再重新打开。')
    saved = dict(fields, id=key, rev=rev+1, at=datetime.now().astimezone().isoformat())
    old=load(path) if rev else {}
    # Only the knowledge writer can attach a verified excerpt. Ordinary edits
    # must never redirect a reference or silently upgrade its source version.
    if evidence is not None:
        desk.check(not old.get('research') and not old.get('evidence') and not old.get('archived'),
                   '这篇笔记已有依据或已归档，请另存为新笔记。')
        saved['evidence'] = evidence
    elif old.get('evidence'):
        saved['evidence'] = old['evidence']
    # Keep a monotonic content revision across archive/star-only writes.
    changed=evidence is not None or any(fields[k]!=old.get(k) for k in ('title','topic','date','body'))
    saved['contentRev']=saved['rev'] if changed else old.get('contentRev',1)
    ref=old.get('research') if rev else research
    if ref:saved['research']=ref
    native_host.atomic(path, json.dumps(saved, ensure_ascii=False).encode())
    return saved


def bind_note(ref):
    key=desk.ident(ref['id'])
    n=load(storage()/(key+'.json'))
    desk.check(n['rev']==ref['rev'], '原笔记已更新，请重新选择。')
    if n.get('evidence'):
        desk.check(current(n['evidence'],strict=True), '笔记依据已改变，请重新核对原文。')
    if n.get('research'):
        desk.check(n['topic']=='agents' and current(n['research'],strict=True),'实测依据已改变，请用现版重新验证。')
    quote=desk.clean(ref['quote'],64000)
    text=n['body'] if n['body'].strip() else n['title']
    desk.check(quote and quote in text,'请在编辑模式重新选择连续原文。')
    # A local snapshot survives edits. Never send it as part of a model prompt.
    return dict(contentRev=n.get('contentRev',1),research=n.get('research'),kind='note',id=key,rev=n['rev'],scope=n['topic'],quote=quote,
                title=n['title'],date=n['date'],body=n['body'],offset=text.find(quote))


def current(ref, *, strict=False):
    try:
        if ref['kind']=='knowledge':
            import knowledge_study
            return knowledge_study.current(ref,strict=strict)
        n=load(storage()/(desk.ident(ref['id'])+'.json'))
        if n.get('evidence') and not current(n['evidence'],strict=strict):return False
        if n.get('research') and not (ref.get('research')==n['research'] and current(n['research'],strict=strict)):return False
        if n.get('contentRev',1)!=ref.get('contentRev',1):return False
        return ref['kind']=='note' and n['rev']>=ref['rev'] and ref['scope']==n['topic'] and all(
            ref[k]==n[k] for k in ('title','date','body'))
    except (KeyError,ValueError,TypeError,OSError):
        return False


def published(stamp):
    try:
        dt = parsedate_to_datetime(stamp)
    except (TypeError, ValueError, OverflowError):
        try:
            dt = datetime.fromisoformat(stamp.replace('Z','+00:00'))
        except ValueError:
            dt = datetime.strptime(stamp, '%Y-%m-%d %H:%M:%S %z')
    if dt.tzinfo is None:
        raise ValueError('缺少时区')
    return dt.astimezone()


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ('script','style','noscript','iframe','svg'):
            self.skip += 1

    def handle_endtag(self, tag):
        if self.skip and tag in ('script','style','noscript','iframe','svg'):
            self.skip -= 1

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def excerpt(item):
    # Only text distributed by the feed. No links, embeds or scripts are fetched.
    for field, label in (('encoded','正文节选'),('content','正文节选'),
                         ('description','摘要'),('summary','摘要')):
        raw = item.findtext('{*}'+field, '')
        if not raw.strip():
            continue
        parser = PlainText()
        try:
            parser.feed(raw[:80000])
            parser.close()
        except (ValueError, AssertionError):
            continue
        text = ' '.join(' '.join(parser.parts).split())
        if text:
            return text[:1800], label if len(text)>400 else '摘要'
    return '', '标题'


def trusted_link(source, link, host=None):
    if not isinstance(source,str) or not isinstance(link,str) or re.search(r'[\x00-\x20\x7f\\\s<>"`]',link):
        return False
    try:
        url=urlsplit(link)
        fixed=sources.CATALOG.get(source)
        domain=fixed['host'] if fixed else sources.domain(host)
    except (ValueError,TypeError):
        return False
    allowed=(domain,'www.'+domain)
    if source=='科技新报 · 半导体':
        allowed+=('finance.technews.tw',)
    if url.scheme!='https' or url.netloc not in allowed or not url.path.startswith('/') or len(link)>1000 or url.fragment:
        return False
    if fixed and fixed['mode']=='release':
        return url.path.startswith(urlsplit(fixed['url']).path.removesuffix('.atom')+'/tag/')
    if fixed and fixed['mode']=='hub':
        return url.path.startswith('/'+fixed['owner']+'/')
    return True


def article_url(href,feed):
    url=urlsplit(urljoin(feed,href.strip()))
    # Keep identifying queries such as ?id=123. Suppress tracking and fragments.
    pairs=[(k,v) for k,v in parse_qsl(url.query,keep_blank_values=True,max_num_fields=50)
           if not k.lower().startswith('utm_') and k.lower() not in ('fbclid','gclid','mc_cid','mc_eid','src')
           and not (k.lower() in ('ref','from','source') and v.lower() in ('feed','rss','atom'))]
    return urlunsplit((url.scheme,url.netloc.lower(),url.path,urlencode(pairs),''))


def model_entries(spec,raw,now):
    payload=json.loads(raw)
    desk.check(isinstance(payload,list),'模型仓库的响应格式已变化。')
    for item in payload[:30]:
        if not isinstance(item,dict) or item.get('private') is not False:
            continue
        ident=item.get('id','')
        if not isinstance(ident,str) or not re.fullmatch(re.escape(spec['owner'])+r'/[A-Za-z0-9_.-]{1,150}',ident):
            continue
        try:
            date=published(item['createdAt']).astimezone(now.tzinfo)
        except (KeyError,ValueError,TypeError,AttributeError,OverflowError):
            continue
        tags=[x for x in (item.get('tags') or []) if isinstance(x,str)]
        licenses=[x[8:] for x in tags if x.startswith('license:')]
        task=item.get('pipeline_tag','未标注')
        if task not in ('text-generation','image-text-to-text','any-to-any','text2text-generation','multimodal','text-to-image'):
            continue
        hint='开源模型线索，需查验模型卡。' if set(licenses)&{'apache-2.0','mit','bsd-3-clause'} else ''
        desc=(f"{spec['name']} 团队的公开模型仓库 {ident}，任务标签 {task}，"
              f"许可标签 {', '.join(licenses) or '未标明'}。{hint}时间仅为仓库创建时间，发布状态、权重与商用许可待核实。")
        yield dict(source=spec['name'],title=f"{spec['name']} · 模型仓库 {ident}",text=desc,kind='仓库元数据',
                   at=date.isoformat(),url='https://huggingface.co/'+ident)


def feed_entries(spec,raw,now):
    if re.search(br'<!DOCTYPE|<!ENTITY',raw,re.I):
        raise ValueError('请使用 RSS 或 Atom 文件，网页和 DTD 不受支持。')
    try:
        root=ET.fromstring(raw.decode('utf-8-sig'))
    except (ET.ParseError,UnicodeError,LookupError):
        raise ValueError('无法解析该订阅，请确认地址指向 UTF-8 RSS 或 Atom。') from None
    atom=root.tag=='{http://www.w3.org/2005/Atom}feed'
    if not atom and root.find('{*}channel') is None:
        raise ValueError('不是可识别的 RSS 或 Atom 订阅。')
    entries=(root.findall('{*}entry') if atom else
             root.findall('./{*}channel/{*}item') or root.findall('{*}item'))
    source=spec['name']
    for item in entries[:400]:
        title=' '.join(item.findtext('{*}title','').split())[:250]
        if not title:
            continue
        if spec['mode']=='paper' and item.findtext('{*}announce_type') not in ('new','cross'):
            continue
        if spec['mode']=='release':
            title=(source+' · '+title)[:250]
        try:
            if atom:
                href=next((el.get('href','') for el in item.findall('{*}link')
                           if el.get('rel','alternate')=='alternate'),'')
                stamp=item.findtext('{*}published') or item.findtext('{*}updated','')
            else:
                href=item.findtext('{*}link') or item.findtext('{*}guid','')
                stamp=item.findtext('{*}pubDate') or item.findtext('{*}date','')
            if not href or not stamp:
                continue
            date=published(stamp.strip()).astimezone(now.tzinfo)
            link=article_url(href,spec['url'])
            if source=='极客公园' and link.startswith('http://www.geekpark.net/news/'):
                link='https:'+link[5:]
        except (ValueError, OverflowError, TypeError,AttributeError):
            continue
        if not trusted_link(source,link,spec['host']):
            continue
        text,kind=excerpt(item)
        if text and spec['mode'] in ('paper','release'):
            kind='预印本摘要' if spec['mode']=='paper' else '版本说明'
        yield dict(source=source,title=title,text=text,kind=kind,at=date.isoformat(),url=link)


def parse(source,raw,detailed=False,now=None,focus=None,meta=None):
    spec=source if isinstance(source,dict) else sources.CATALOG[source]
    desk.check(len(raw)<=sources.MAX_BYTES,'订阅文件过大。')
    now=now or datetime.now().astimezone()
    entries=model_entries if spec['mode']=='hub' else feed_entries
    rows=[]
    times=[]
    with_text=0
    for row in entries(spec,raw,now):
        date=datetime.fromisoformat(row['at'])
        if date>now:
            continue
        times.append(date)
        with_text+=bool(row['text'])
        if date<now-timedelta(days=7):
            continue
        if spec['mixed'] and not AI.search(row['title']) and not (focus and focus['include']):
            continue
        if spec['name']=='36氪' and re.search(r'不涉及|涨停|跌停|股价|证券部|公告称|龙虎榜|主力资金|净流入|净流出',row['title']):
            continue
        if focus:
            # A passing mention in a roundup or a general outlet's footer is weak evidence.
            if spec['mixed'] and focus['include']:
                terms=focus['include']
                if set(terms)<={'大模型','开源模型','算力芯片'}:
                    title=row['title']
                    if re.search(r'早知道|早报|晚报|一周速览|快讯合集|征集启动|每日速递',title):
                        continue
                    title_hit=news_topics.matched(dict(focus,mode='any'),title,'')
                    if not title_hit:
                        if not AI.search(title) and not re.search(
                                r'模型|芯片|显卡|架构|存储|晶圆|封装|开源|推理|加速卡|训练|GPU|NVIDIA|英伟达|数据中心|半导体|集群|EDA|华为昇腾|CUDA|面壁|月之暗面',title,re.I):
                            continue
                        if not news_topics.matched(dict(focus,mode='any'),title,row['text'][:420]):
                            continue
            row=news_topics.filter_row(focus,row)
            if not row:
                continue
        if not detailed:
            del row['text'],row['kind']
        rows.append(row)
    if meta is not None:
        if not times:
            raise ValueError('未读到有效条目。请核对原文域名、发布时间和 HTTPS 链接。')
        meta.update(total=len(times),withText=with_text,latest=max(times).isoformat(),ok=True)
    return rows


class FeedRows(list):
    """Inspection statistics travel with the results, not with the user's archive."""


def fetch(source,detailed=False,now=None,focus=None):
    spec=source if isinstance(source,dict) else sources.CATALOG[source]
    meta={}
    rows=FeedRows(parse(spec,sources.download(spec),detailed,now,focus,meta))
    rows.meta=meta
    return rows


def problem(exc):
    return str(exc)[:100] if isinstance(exc,ValueError) else '请求未完成，请检查网络或订阅地址。'


def probe(base,spec):
    try:
        rows=fetch(spec,True)
        return sources.note(base,spec,**rows.meta,verified=desk.uid())
    except (ValueError,OSError,subprocess.SubprocessError,ET.ParseError) as exc:
        return sources.note(base,spec,ok=False,error=problem(exc))


def news(data):
    import daily
    desk.check(data.get('scene')=='review','请进入个人复盘。')
    source=data.get('source')
    base=daily.storage()
    active=sources.active(base)
    desk.check(isinstance(source,str) and source in active,'该订阅源已停用或移除。')
    spec=active[source]
    token=sources.key(spec)
    with FEED_LOCKS[int(token[:4],16)%len(FEED_LOCKS)]:
        config=news_topics.load(base)
        scope=news_topics.signature(config)
        cache=storage()/('feed-'+token+'.json')
        desk.check(not cache.is_symlink(),'新闻缓存路径无效。')
        now=datetime.now().astimezone()
        old={}
        if cache.exists():
            try:
                previous=json.loads(cache.read_text(encoding='utf-8'))
                if (isinstance(previous,dict) and previous.get('scope','')==scope and isinstance(previous.get('rows'),list)
                    and all(isinstance(r,dict) and r.get('source')==source and
                            all(isinstance(r.get(k),str) for k in ('at','title','url'))
                            and trusted_link(source,r['url'],spec['host']) for r in previous['rows'])):
                    age=(now-datetime.fromisoformat(previous['at'])).total_seconds()
                    if 0<=age<86400*7:
                        old=previous
                        if age<8 or (not data.get('refresh') and age<3600 and previous['at'][:10]==now.date().isoformat()):
                            return old
            except (KeyError,TypeError,ValueError):
                pass
        if data.get('cached'):
            return old
        try:
            target=spec if spec['custom'] else source
            rows=fetch(target,focus=config) if scope else fetch(target)
            if hasattr(rows,'meta'):
                sources.note(base,spec,**rows.meta)
        except (OSError,ValueError,subprocess.SubprocessError,ET.ParseError) as exc:
            sources.note(base,spec,ok=False,error=problem(exc))
            return dict(at=old.get('at',''),rows=old.get('rows',[]),offline=True,scope=scope)
        result=dict(at=now.isoformat(),rows=rows,offline=False,scope=scope)
        native_host.atomic(cache,json.dumps(result,ensure_ascii=False).encode())
        return result
