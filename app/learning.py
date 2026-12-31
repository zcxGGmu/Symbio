"""共生 · Symbio · 只读视图。每次请求重建，均以本地 JSON 版本为准。"""
import re, unicodedata, math
from collections import defaultdict, Counter
from datetime import date
from scenes import SCENES

KINDS = ['目标','偏好','事实','判断','经验','流程']
# 用户记录实际遇到的问题。两张不同的已验收任务才会形成一条自动建议。
LESSONS = {
 'media':('把不同观察时长混为增长','比较同平台、账号、类型和时长的已核实数据。','只有一个样本时先记录观察。'),
 'review':('把猜想写成事实','先分清发生了什么与我的解释，保留一个竞争解释，下一周只改一个变量。','已有对照证据时可以直接说明证据支持的部分。'),
 'inspiration':('整理时丢了原意','先保留最初那句话和触发细节，再单独记下后来的联想。','记不清原话时标为转述。'),
 'read':('出处难追溯','先核对版本和原文位置，分别写下原文、转述、自己的判断及反例。','缺少可核实原文时标注转述，不能补造页码。'),
 'invest':('数据口径混淆','先列截至日、币种、单位和可比范围，再逐项检查假设与失效条件。','缺少同口径数据时停止计算，只列缺口。'),
 'video':('关键句听不清','先试听关键句和前后各一句，局部重录后对照字幕复核，再进入成片。','纯画面或无旁白片段跳过试听。'),
 'career':('硬性条件漏核','先把班次、通勤、证照和薪酬拆成通过、冲突、待问三栏，再匹配经历。','岗位未写明的条件一律待问，不推断符合。'),
 'film':('同名或多版本混淆','先按作品编号、年份与季集核对，再将剪辑版、音轨、字幕分别登记。','缺少可靠年份或编号时保留两条待核，不能直接合并。'),
 'radar':('热度被当作需求','先按独立来源去重，把围观、询价、承诺和实付分列，再设验证期限。','没有实际付费证据时保留假设，不推算成交。')
}
def norm(s):
    return ''.join(re.findall(r'[\w]+',unicodedata.normalize('NFKC',s).casefold()))
def terms(s):
    units=re.findall(r'[\u3400-\u9fff]+|[a-z0-9]+',unicodedata.normalize('NFKC',s).casefold())
    return {v for u in units for v in ([u] if u.isascii() or len(u)<2 else [u[i:i+2] for i in range(len(u)-1)])}
def refs(m):
    if 'sources' in m:return m['sources']
    return [{'id':m['task'],'rev':m['version'],'epoch':1}] if m.get('task') else []
def pointer(t):
    return dict(id=t['id'],rev=t['rev'],epoch=t.get('epoch',1))
def same(p,t):
    return t and t['id']==p['id'] and t.get('epoch',1)==p['epoch']
def label(m):
    return m.get('topic') or m['rule'][:38]

class Journal:
    def __init__(self,db):
        self.tasks={t['id']:t for t in db('任务')}
        self.mem={m['id']:m for m in db('经验')}
        self.votes=db('评价')
        self.today=date.today().isoformat()
        self._problems={}
        self.counts=defaultdict(Counter)
        for v in self.votes:
            t=self.tasks.get(v['task'])
            if t:  # Signed feedback survives subsequent edits of the task.
                self.counts[(v['memory'],v['version'])][v['result']]+=1

    def problem(self,t,seen=None, *, strict=False):
        # Every derived draft retains its upstream grants. Shares reference the
        # immutable revision of the parent, never its payload.
        if not t:return '来源不存在'
        k=t['id']
        # Pending editions suspend memory reuse without freezing readable task history.
        cache=(k,strict)
        if cache in self._problems:return self._problems[cache]
        seen=seen or set()
        if k in seen or len(seen)>40:return '依赖过深，请核对'
        seen=seen|{k}
        h=t.get('handoff')
        reason=''
        if t.get('basis'):
            import review
            if not review.current(t['basis'],strict=strict):
                return '原始依据已变化，请从现版重新提炼'
        if t['scene']=='review' and t.get('scope') and not reason:
            for r in t.get('recall',[]):
                memory=self.mem.get(r['id'])
                if not memory or memory['rev']!=r['rev'] or memory.get('scope')!=t['scope'] or memory['status']!='有效':
                    reason='引用的记忆已更正或停用'
                    break
                if memory.get('decisionReview'):
                    import knowledge_decisions
                    if not knowledge_decisions.decision_current(memory['decisionReview']):
                        reason='引用的判断已调整'
                        break
                if memory.get('basis'):
                    import review
                    if not review.current(memory['basis'],strict=strict):
                        reason='记忆依据已变化'
                        break
                if any(not same(p,self.tasks.get(p['id'])) or self.problem(self.tasks.get(p['id']),seen,strict=strict)
                       for p in refs(memory)):
                    reason='记忆的上游任务已变化'
                    break
        if h:
            if h['status'] not in ('已接收','已回执'):
                reason=h['status']
            elif h.get('until') and h['until']<self.today:
                reason='授权已到期'
            else:
                src=self.tasks.get(t['parent'])
                if not same(h['source'],src) or self.problem(src,seen,strict=strict):
                    reason='上游已变更或撤回'
        if not reason:
            for grant in t.get('grants',[]):
                parent=self.tasks.get(grant)
                if not parent or self.problem(parent,seen,strict=strict):
                    reason='上游授权已失效'
                    break
        self._problems[cache]=reason
        return reason

    def source_ok(self,m):
        if 'decisionReview' in m:
            import knowledge_decisions
            if not knowledge_decisions.decision_current(m['decisionReview']):return False
        if m.get('basis'):
            import review
            if not review.current(m['basis'],strict=True):return False
        for p in refs(m):
            t=self.tasks.get(p['id'])
            if not t or (not same(p,t) and p['rev']!=t['rev']) or t['scene']!=m['scene'] or t['state']!='已验收' or self.problem(t,strict=True):
                return False
        return True

    def assess(self,m):
        score=self.counts[m['id'],m['rev']]
        if m['status'] not in ('候选','有效'): return m['status'],score
        if not self.source_ok(m):return '来源待核',score
        if m['status']=='候选':return '候选',score
        if m['until'] and m['until']<self.today:return '已到期',score
        if score['有误']>=2:return '自动暂停',score
        return '有效',score

    def eligible(self,t,m):
        """A→B→A is allowed, but the new result must not feed its own origin."""
        if m['scene']!=t['scene'] or self.assess(m)[0]!='有效':return False
        if t['scene']=='review' and t.get('scope','')!=m.get('scope',''):return False
        pending=[r['id'] for r in refs(m)]
        seen=set()
        while pending:
            key=pending.pop()
            if key==t['id']:return False
            if key in seen:continue
            seen.add(key)
            source=self.tasks.get(key)
            if not source:return False
            if source.get('handoff'):pending.append(source['parent'])
            pending.extend(source.get('grants',[]))
        return True

    def select(self,t):
        """Filter before indexing. Rank only within an authorised scene."""
        pool=[]
        for m in self.mem.values():
            if not self.eligible(t,m):continue
            pool.append(m)
        query=' '.join([t['title'],*t['fields'],t['next'],t.get('handoff',{}).get('summary','')])
        q=terms(query)
        docs=[terms(' '.join([m.get('topic',''),m.get('tags',''),m['rule']])) for m in pool]
        freq=Counter(v for doc in docs for v in doc)
        ranked=[]
        for m,words in zip(pool,docs):
            common=q&words
            tags=[v for v in re.split(r'[\s，,、]+',m.get('tags','')) if v]
            direct=[v for v in tags if v.casefold() in query.casefold()]
            pin=m.get('pin',True)
            if not (pin or direct or common):continue
            c=self.counts[m['id'],m['rev']]
            quality=(c['有用']-0.5*c['无关']-c['有误'])/(2+sum(c.values()))
            relevance=sum(1+math.log((len(pool)+1)/(freq[w]+1)) for w in common)
            weight=(10 if pin else 0)+min(3,len(direct))*2+min(5,relevance/math.sqrt(len(words) or 1))+quality
            why=(['常驻'] if pin else [])+direct[:2]+sorted(common)[:3]
            ranked.append((weight,m['at'],m['id'],dict(m,why=' · '.join(dict.fromkeys(why)),score=round(weight,2))))
        return [x[-1] for x in sorted(ranked,reverse=True)[:5]]

    def grants(self,t,items):
        out=set(t.get('grants',[]))
        for m in items:
            for p in refs(m):
                a=self.tasks[p['id']]
                if a.get('handoff'):out.add(a['id'])
                out.update(a.get('grants',[]))
        return sorted(out)

    def suggestions(self):
        return [pattern for pattern,_ in self.suggestion_groups()]

    def suggestion_groups(self):
        # Recompute from distinct live tasks only, so reopened approvals and
        # practice data cannot count. Never write or approve a rule here.
        groups=defaultdict(list)
        for t in self.tasks.values():
            if t.get('signal') and t['state']=='已验收' and not self.problem(t):
                groups[(t['scene'],t.get('scope',''),norm(t['signal']))].append(t)
        for (key,scope,category),rows in groups.items():
            prior=[m for m in self.mem.values() if m['scene']==key and m.get('scope','')==scope and norm(m.get('pattern',''))==category]
            used={p['id'] for m in prior for p in refs(m)}
            tasks=[t for t in rows if t['id'] not in used]
            if len(tasks)<2 or any(self.assess(m)[0] in ('候选','有效','自动暂停') for m in prior):continue
            tasks.sort(key=lambda t:(t['at'],t['id']),reverse=True)
            signal=tasks[0]['signal']
            default,rule,exc=LESSONS[key]
            custom=category!=norm(default)
            if custom:
                fixes=Counter(t['fix'] for t in tasks[:5] if t.get('fix'))
                rule=fixes.most_common(1)[0][0] if fixes else ''
                exc=''
            pattern=dict(scene=key,topic=signal,rule=rule,custom=custom,**{'except':exc},
                         fixes=[t.get('fix','') for t in tasks[:5]],
                         sources=[pointer(t) for t in tasks[:5]],count=len(tasks))
            yield pattern,tasks

    def letter(self,t):
        """Derive one effective handoff without materialising the entire workspace."""
        h=t['handoff']
        issue=self.problem(t)
        issued=self.tasks.get(t['parent'])
        blocked=not same(h['source'],issued) or self.problem(issued)
        status=h['status']
        if status not in ('已撤回','已退回'):
            if blocked:status='上游已变更或撤回'
            elif h.get('until') and h['until']<self.today:status='授权已到期'
            elif status!='待接收' and issue:status=issue
        return dict(h,id=t['id'],rev=t['rev'],to=t['scene'],sender=t['parent'],
                    effective=status,at=t['at'],accepted=t['state']=='已验收')

    def snapshot(self):
        tasks=[]; mem=[]; letters=[]
        for t in self.tasks.values():
            h=t.get('handoff')
            issue=self.problem(t)
            if h:
                letters.append(self.letter(t))
                if h['status'] not in ('已接收','已回执') and not h.get('taken'):continue
            tasks.append(dict(t,blocked=issue))
        for m in self.mem.values():
            effective,counts=self.assess(m)
            mem.append(dict(m,kind=m.get('kind','经验'),topic=label(m),pin=m.get('pin',True),
                            sources=refs(m),effective=effective,active=effective=='有效',counts=dict(counts)))
        newest=lambda rows:sorted(rows,key=lambda x:x['at'],reverse=True)
        return dict(tasks=newest(tasks),memories=newest(mem),letters=newest(letters),
                    lessons={k:v[0] for k,v in LESSONS.items()},patterns=self.suggestions(),
                    kinds=KINDS,votes=newest(self.votes),today=self.today)
