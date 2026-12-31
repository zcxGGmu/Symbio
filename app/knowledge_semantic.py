"""On-device discovery. Suggestions and preferences stay outside evidence and chat."""
from itertools import groupby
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
import knowledge_index as index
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
    return index.valid(r)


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


def lexical(text):
    concepts,terms=features(text)
    return index.pack(concepts,terms,mixed_terms(text))


def score(q,phrases,target,terms,sim,chinese):
    rank,reasons,exact=compare(q,target)
    if len(reasons)<2:
        rank=3*len(reasons)+.75*min(6,len(exact))
        if phrases and len(exact)>=2:
            shared=sorted(phrases&terms)
            if shared:
                reasons.append(shared[0])
                rank+=4
    strong=sim is not None and sim>=(.965 if chinese else .56)
    if not (reasons or len(exact)>=2 or any(len(term)>=4 for term in exact) or strong):return
    if not reasons:reasons.extend(exact[:3])
    if strong:reasons.append('本机句意相近')
    if sim is not None:
        rank+=max(0,min(3,(sim-.935)*60 if chinese else sim*3))
    return (rank,sim if sim is not None else -1),reasons


def search(d):
    query,ctx,t=context(d)
    q=features(query)
    phrases=mixed_terms(query)
    saved=prefs()
    chinese=bool(re.search('[一-鿿]',query))

    def ranked(db,bad,state):
        vector=knowledge_vectors.encode([daily.without_templates(query)])[0] if state['segments'] else None
        hits=[]
        scanned=compared=long=evaluated=0
        excluded=d['id'] if ctx[0]=='doc' else ''
        scores={}
        for part,target,terms,vec in index.unique_passages(db,excluded):
            evaluated+=1
            sim=knowledge_vectors.cosine(vector,vec)
            compared+=sim is not None
            scored=score(q,phrases,target,terms,sim,chinese)
            if scored:scores[part]=scored
        # Positions, versions, user preferences and source checks remain per document.
        for ident,items in groupby(index.locations(db,excluded),key=lambda p:p[0]):
            matches=[]
            for _,rev,pos,size,part in items:
                if part in scores:matches.append((*scores[part],pos,size,part))
            scanned+=1
            if not matches:continue
            try:
                doc=index.current(dict(id=ident,rev=rev))
                if t and (gaps.inside(doc,t) or t['folder'] in doc.get('removed',{})):continue
                v=lib.version(doc)
                body=v['body']
                long+=len(body)>16000
                selected=[]
                seen=set()
                for rank,reasons,pos,size,part in sorted(matches,key=lambda r:r[0],reverse=True):
                    if part in seen or any(pos<h['offset']+len(h['quote']) and h['offset']<pos+size for h in selected):
                        continue
                    quote=body[pos:pos+size]
                    check(len(quote)==size and index.digest(quote)==part,STALE)
                    seen.add(part)
                    selected.append(dict(quote=quote,offset=pos,line=body.count('\n',0,pos)+1,reasons=reasons))
                    if len(selected)==3:break
                token=key(ctx,doc)
                row=dict(doc,coverage=v['coverage'],sources=v.get('sources'))
                hits.append(dict(selected[0],passages=selected,id=ident,rev=rev,version=doc['version'],
                    title=doc.get('displayTitle') or v['title'],folder=doc['subject'],
                    kind=gaps.CATEGORIES[gaps.category(row,True)],rank=max(m[0] for m in matches),
                    key=token,choice=saved.get(token,''),link=bool(t and gaps.eligible(row))))
            except (ValueError,KeyError,IndexError,TypeError,OSError):bad+=1
        check(context(d)[1]==ctx,STALE)
        hits.sort(key=lambda s:(s['choice']=='keep',s['choice']!='hide',s['rank']),reverse=True)
        for hit in hits:hit.pop('rank')
        state.update(compared=compared,evaluated=evaluated)
        return dict(query=query,rows=[s for s in hits if s['choice']!='hide'][:10],
                    hidden=[s for s in hits if s['choice']=='hide'],scanned=scanned,long=long,
                    compared=compared,bad=bad,index=state)
    return index.run(lexical,ranked)


def verify(d):
    _,ctx,t=context(d)
    row=index.current(d['target'])
    check(row['id']!=d.get('id') and (not t or (not gaps.inside(row,t) and t['folder'] not in row.get('removed',{})))
          and d.get('key')==key(ctx,row),STALE)
    return row


def action(d):
    if d['op']=='knowledgeSemantic':return search(d)
    if d['op']=='knowledgeSemanticProgress':return index.progress()
    if d['op']=='knowledgeSemanticClear':return index.clear(d)
    if d['op']=='knowledgeSemanticVerify':
        row=verify(d)
        pos=d.get('offset')
        quote=clean(d.get('quote'),260)
        body=lib.version(row)['body']
        check(type(pos) is int and pos>=0 and quote and body[pos:pos+len(quote)]==quote,STALE)
        end=pos+len(quote)
        return dict(id=row['id'],rev=row['rev'],before=body[max(0,pos-220):pos],after=body[end:end+220])
    with lib.writing():
        verify(d)
        choice=d.get('choice')
        saved=prefs()
        check(d.get('confirm') is True and choice in ('keep','hide','reset')
              and saved.get(d['key'],'')==d.get('previous'),STALE)
        if choice=='reset':saved.pop(d['key'],None)
        else:saved[d['key']]=choice
        lib.write(lib.base()/'affinity.json',validate(saved))
        return dict(ok=True)
