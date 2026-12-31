"""Two cited passages, one tentative transfer. Saving and sending are separate choices."""
import re

import desk
import knowledge as lib
import knowledge_index as index
import knowledge_study as study
from desk import check, clean
from knowledge_progress import digest

PROMPT = """把第二段的做法当作可供借鉴的假设，第一段是希望改进的场景。先逐段说明证据边界。
inference 写明两边对应的机制、具体设计改动和可观察的预测。counter 写出类比失效的条件和竞争解释。
test 给出只改变一个变量的对照实验、衡量指标和放弃该设计的标准。禁止把类比当作验证结果。
若证据不足，只说明缺失的环节、需要询问的问题和可验证步骤。
"""

# Both passages must supply a signal. These are experiment designs, not evidence.
PATTERNS = (
    ('旧信息何时失效', r'失效|改口|撤回|旧版|版本变|版本更新|过期|旧记忆|旧结论|旧判断|旧依据|历史偏好|缓存|stale|invalidat',
     '在再次使用信息前核对最后一次变更。发现变更就暂停沿用，重新核实后再恢复。预计旧信息被误用的次数会下降。',
     '如果用户只是临时改口，直接覆盖长期偏好也会出错。另查数据源是否已经同步。',
     '用同一组已变更和未变更样本，分别开启与关闭使用前复核。记录误用旧信息、误拦有效信息的次数和耗时。若误用未减少或误拦增加，先不推广。'),
    ('独立完成与外部帮助', r'独立|代操作|协助|帮助|新手|首次使用|引导|提示|onboarding',
     '把得到帮助的完成记录单独标出。预计排除代操作后，独立完成率会低于表面完成率。',
     '用户经验和题目难度也会影响完成率。看到提示无法证明有人代操作。',
     '同一批记录采用两套计数方式，只改变是否计入获得帮助的样本。固定分母，逐条核对求助记录。若独立完成率没有变化，放弃这项解释。'),
    ('恢复时点与遗漏', r'备份|副本|还原|快照|恢复|存档|回滚|backup|restore',
     '在关键改动后增加一次可恢复的保存点，预计恢复时遗漏的最后一批修改会减少。',
     '两处可能保存了不同范围的内容。没有纳入保存范围的记录即使多做一次备份也无法找回。',
     '在两个空白副本重复同一批修改，只让一组在最后保存一次。恢复到新目录并比对最后一条记录与总数。若遗漏未减少，先核对保存范围。'),
    ('检索前的范围选择', r'检索|搜索|召回|查找|索引|目录|找回|定位|retriev',
     '先用明确的范围缩小候选，再核对原句。预计在相同用时内能找到更多正确出处。',
     '额外的标题提示可能泄露答案。若目标不在限定范围，缩小范围会漏检。',
     '固定问题、材料和时间，只改变是否先限定范围。分别记录前三条中的正确出处和漏检数。若命中未增加或漏检上升，保留全范围检索。'),
    ('从计划到执行', r'交接|负责人|待办|行动清单|跟进|验收|落实|复查日|分工',
     '在交接时明确下一步由谁负责，预计到期仍未处理的事项会减少。',
     '任务难度和可用时间可能不同。有人认领也不等于实际完成。',
     '选相近难度、相同期限的两组任务，只有一组在交接时指定负责人。到期核对验收记录。若未完成比例没有下降，再检查资源约束。'),
)


def design(refs):
    a,b=(lib.fold(p['quote']) for p in refs)
    for label,pattern,hypothesis,limit,test in PATTERNS:
        hits=[re.search(pattern,text) for text in (a,b)]
        if all(hits):
            return dict(mechanism=f"{label} · 甲「{hits[0].group()}」与乙「{hits[1].group()}」",
                        inference=hypothesis,counter=limit,test=test)
    return dict(mechanism='暂时找不到可靠的共同机制，请补充可迁移的做法。',
                inference='',counter='两份材料中的对象、条件或样本可能不同。先确认哪些前提可以保持一致。',
                test='在甲的场景里保留一组原做法，另一组只引入乙的一项做法。请写明衡量指标和什么结果会让你放弃这项改动。')


def preview(d):
    check(d.get('mode','local')=='local','请选择本机推演。')
    parts=d.get('parts')
    question=clean(d.get('question'),300)
    check(question and isinstance(parts,list) and len(parts)==2 and all(isinstance(p,dict) for p in parts),
          '请填写研究问题并选择两份材料。')
    refs=[]
    for p in parts:
        check(isinstance(p.get('id'),str) and type(p.get('rev')) is int and type(p.get('offset')) is int,'请重新选择原句。')
        item=index.current(p)
        ref=study.excerpt(item,clean(p.get('quote'),260),p['offset'])
        refs.append(ref)
    a,b=refs
    check(a['id']!=b['id'] and lib.fold(a['quote'])!=lib.fold(b['quote']),'请选两份不同材料中的不同原句。')
    signature=digest(['bridge-1',desk.ZONE.practice,question,refs,[p['rev'] for p in parts]])
    return dict(question=question,refs=refs,signature=signature,**design(refs))


def checked(d):
    result=preview(d)
    check(d.get('signature')==result['signature'],'原句或问题已变化，请重新推演。')
    return result


def action(d):
    if d['op']=='knowledgeBridge':
        with desk.LOCK:return preview(d)
    check(d['op']=='knowledgeBridgeSave' and d.get('confirm') is True,'请确认保存这条推演。')
    with lib.writing():
        data=checked(d)
        item=lib.require(d['parts'][0])
        fields={k:clean(d.get(k),2400) for k in ('inference','counter','test')}
        check(all(fields.values()),'请补全假设、反例与可验证的实验。')
        claims=[dict(index=i,quote=r['quote'],claim=label,limit='仅作类比依据，尚未验证。')
                for i,(r,label) in enumerate(zip(data['refs'],('待改进的场景','可借鉴的做法')),1)]
        run=dict(id=desk.uid(),at=lib.now(),question=data['question'],model='本机推演 · 本人确认',
                 refs=data['refs'],claims=claims,bridge=True,local=True,mechanism=data['mechanism'],**fields)
        item.setdefault('runs',[]).append(run)
        lib.commit(item)
        return dict(run=run)
