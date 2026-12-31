"""On-device discovery. Suggestions and preferences stay outside evidence and chat."""
import hashlib
import json
import re

import desk
import knowledge as lib
import knowledge_daily as daily
import knowledge_gaps as gaps
import knowledge_research as research
import knowledge_study as study
import knowledge_vectors
from desk import check, clean

# Match alternative formulations across domains. A shared concept is a lead, never entailment.
FAMILIES = (
    '依据失效 过期 过时 失效 作废 撤稿 撤回 旧结论 历史偏好 旧判断 旧依据 旧偏好 改口 stale outdated retracted obsolete',
    '核对 复核 重验 重新验证 复查 核实 查证 校验 verify verification revalidate',
    '记忆 长期记忆 旧消息 记忆库 memory memories memgpt recall',
    '检索 召回 找回 调回 搜索 retrieval retrieve search',
    '长对话 上下文 长会话 长上下文 long-context context',
    '智能体 助手 agent agents assistant',
    '访谈 受访者 回访 interview interviews',
    '独立操作 独立完成 自己上手 自助 无协助 无帮助 自行完成 不求人 没请人帮忙 代操作 unassisted independently',
    '新手 新用户 首次使用 第一次使用 引导流程 onboarding',
    '设备同步 跨设备 同步 联动 云端 多端 sync synchronized',
    '删除 移除 删了 丢失 消失 没了 delete deleted removed',
    '影像 图片 照片 相片 相册 photo photos',
    '恢复 还原 备份 快照 backup restore recovery',
    '回放定位 时间戳 时间码 进度条 定位画面 跳到 快进 重看 回放 timestamp timestamps',
    '课程 讲师 字幕 教程 录屏 lesson subtitles',
    '主动回忆 复述 闭卷 凭记忆 合上书 自测 讲不出来 主动提取 retrieval-practice',
    '阅读 读完 笔记 看书 读书 阅后 原文 reading',
    '会议 例会 会上 散会 会后 开会 meeting',
    '行动跟进 落实 负责人 验收 下一步 没人动 分工 跟进 待办 行动清单 follow-up',
    '库存 盘点 存量 买重 重复购买 还剩 缺货 inventory',
    '采购 购物 买菜 购物清单 食材 下单 shopping',
    '比较 对照 对比 比对 基线 baseline comparison',
    '误差 偏差 精度 准确度 准确率 accuracy precision error',
    '向量 嵌入 embedding embeddings vector vectors',
    '检索增强 rag retrieval-augmented',
)
PATTERNS = [(f.split()[0], [daily.pattern(w) for w in f.split()]) for f in FAMILIES]
STOP = set('the for with how and from what into about this that will does have can 什么 如何 怎么 怎样 为何 为什么 问题 方法 研究 内容 是否 可以 一个 工作 总结 年度 资料 需要 进行 自己 记录'.split())
STALE = '资料或专题已变化，请重新查找关联。'


def features(text):
    s = daily.without_templates(lib.fold(text))
    concepts = {}
    for name, patterns in PATTERNS:
        for p in patterns:
            hit = p.search(s)
            if hit:
                concepts[name] = hit.group()
                break
    terms = set(re.findall('[a-z][a-z0-9-]{2,}', s))
    for word in re.findall('[一-鿿]+', s):
        terms.update(word[i:i+2] for i in range(len(word)-1))
    return concepts, terms-STOP


def compare(q, target):
    a, terms = q
    b, words = target
    shared = [k for k in a if k in b]
    exact = sorted(terms & words, key=lambda s: (-len(s), s))
    reasons = [a[k] if a[k] == b[k] else a[k]+' ↔ '+b[k] for k in shared]
    aliases = sum(a[k] != b[k] for k in shared)
    score = 3*len(shared) + 1.65*aliases + min(3, len(exact))*.5
    return score, reasons, exact


def passages(body):
    # Bound work on long books without dropping the closing discussion.
    parts = [(0,body)] if len(body)<=16000 else [(0,body[:8000]),(len(body)-8000,body[-8000:])]
    for offset, part in parts:
        for m in re.finditer(r'[^\n]{1,230}',part):
            line=m.group().strip()
            if len(line)>=2:
                yield line,offset+m.start()+m.group().index(line)


def validate(obj):
    check(isinstance(obj,dict) and len(obj)<=12000 and all(
        isinstance(k,str) and re.fullmatch('[0-9a-f]{64}',k) and v in ('keep','hide')
        for k,v in obj.items()),'关联偏好格式异常，请核对备份。')
    return obj


def prefs():
    path=lib.base()/'affinity.json'
    check(not path.is_symlink(),'关联设置路径异常。')
    return validate(json.loads(path.read_text('utf8'))) if path.exists() else {}


def stamp(r):
    return (r['id'],r['version'],r.get('epoch',1))


def key(context,row):
    return hashlib.sha256(json.dumps([getattr(desk.ZONE,'practice',False),context,stamp(row)]).encode()).hexdigest()


def usable(r):
    return not (r.get('pending') or r.get('trashed') or r['state'] in ('已撤回','已忽略')
                or r.get('repoVersion') or lib.version(r).get('origin',{}).get('archive'))


def context(d):
    if d.get('series'):
        t=research.resolve(d['series'])
        check((t['rev'],t['folder'])==(d.get('topicRev'),d.get('folder')),STALE)
        return t['question'],('topic',t['series'],t['rev']),t
    if d.get('id'):
        r=lib.require(d)
        check(usable(r),STALE)
        study.source(study.pointer(r),strict=True)
        return r.get('question') or lib.version(r)['body'][:210] or lib.version(r)['title'],('doc',*stamp(r),lib.fold(r.get('question',''))),None
    q=clean(d.get('query',''),300)
    check(len(q)>=2,'请写下想找回的问题。')
    return q,('query',lib.fold(q)),None


def mixed_terms(text):
    # Keep the boundary in technical names like "Git 历史" and "论文 PDF".
    s=daily.without_templates(lib.fold(text))
    after=re.findall(r'(?<![a-z0-9_-])([a-z][a-z0-9-]{2,})\s*([一-鿿]{2})',s)
    before=re.findall(r'([一-鿿]{2})\s*([a-z][a-z0-9-]{2,})(?![a-z0-9_-])',s)
    return {a+' '+b for a,b in after+before if a not in STOP and b not in STOP}


def candidate(r, body, q, phrases=()):
    # Keep the exact body substring. The title must not stand in for a matched passage.
    best=None
    for quote,offset in passages(body):
        rank,reasons,exact=compare(q,features(quote))
        # One broad concept (e.g. backup/restore) alone is a weak signal.
        # In that case reward coverage of the question's other words, not
        # the mere fact that a synonym was used. Keep the multi-concept
        # score for cross-domain analogies that share almost no wording.
        if len(reasons)<2:
            rank=3*len(reasons)+.75*min(6,len(exact))
            if phrases and len(exact)>=2:
                shared=sorted(phrases & mixed_terms(quote))
                if shared:
                    reasons.append(shared[0])
                    rank+=4
        if not best or rank>best['rank']:
            best=dict(rank=rank,reasons=reasons,exact=exact,quote=quote,offset=offset)
    if not best:return
    return dict(best,id=r['id'],rev=r['rev'],title=r['title'],folder=r['subject'],
                version=r['version'],kind=gaps.CATEGORIES[gaps.category(r,True)])


def search(d):
    query,ctx,t=context(d)
    q=features(query)
    phrases=mixed_terms(query)
    saved=prefs()
    index=lib.listing({})
    rows=[]
    long=bad=0
    for r in index['rows']:
        if (r['id']==d.get('id') or r.get('pending') or r.get('repoVersion')
                or r['state'] in ('已忽略','已撤回') or (t and gaps.inside(r,t))):
            continue
        try:
            doc=lib.require(r)
            if r.get('sources'):study.source(study.pointer(doc),strict=True)
            if t and t['folder'] in doc.get('removed',{}):continue
            body=lib.version(doc)['body']
            long+=len(body)>16000
            item=candidate(r,body,q,phrases)
            if item:
                token=key(ctx,r)
                rows.append(dict(item,key=token,choice=saved.get(token,''),link=bool(t and gaps.eligible(r))))
        except (OSError,KeyError,ValueError,TypeError):
            bad+=1
    rows.sort(key=lambda s:-s['rank'])
    sample=rows[:128]
    snippets=[daily.without_templates(s['quote']).strip() for s in sample]
    values=knowledge_vectors.similarities(daily.without_templates(query),snippets) if sample else []
    hits=[]
    chinese=bool(re.search('[一-鿿]',query))
    for i,item in enumerate(rows):
        sim=values[i] if i<len(values) else None
        strong=sim is not None and sim>=(.965 if chinese else .56)
        reasons=item['reasons']
        exact=item.pop('exact')
        distinctive=any(len(term)>=4 for term in exact)
        if not (item['choice'] or reasons or len(exact)>=2 or distinctive or strong):continue
        if not reasons and exact:reasons.extend(exact[:3])
        if strong:reasons.append('本机句意相近')
        if sim is not None:
            item['rank']+=max(0,min(3,(sim-.935)*60 if chinese else sim*3))
        try:
            doc=lib.require(item)
            if not usable(doc):continue
            if lib.version(doc).get('sources'):study.source(study.pointer(doc),strict=True)
        except (ValueError,KeyError,OSError):
            bad+=1
            continue
        item['rank']=(item['rank'],sim if sim is not None else -1)
        hits.append(item)
    check(context(d)[1]==ctx,STALE)
    hits.sort(key=lambda s:(s['choice']=='keep',s['choice']!='hide',s['rank']),reverse=True)
    for s in hits:s.pop('rank')
    return dict(query=query,rows=[s for s in hits if s['choice']!='hide'][:10],
                hidden=[s for s in hits if s['choice']=='hide'],scanned=len(rows),long=long,
                compared=sum(v is not None for v in values),bad=index['bad']+bad)


def action(d):
    if d['op']=='knowledgeSemantic':return search(d)
    with lib.writing():
        _,ctx,t=context(d)
        row=lib.require(d['target'])
        check(usable(row) and row['id']!=d.get('id') and (not t or (not gaps.inside(row,t) and t['folder'] not in row.get('removed',{})))
              and d.get('key')==key(ctx,row),STALE)
        study.source(study.pointer(row),strict=True)
        choice=d.get('choice')
        saved=prefs()
        check(d.get('confirm') is True and choice in ('keep','hide','reset')
              and saved.get(d['key'],'')==d.get('previous'),STALE)
        if choice=='reset':saved.pop(d['key'],None)
        else:saved[d['key']]=choice
        lib.write(lib.base()/'affinity.json',validate(saved))
        return dict(ok=True)
