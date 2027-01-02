"""Local workers. Only explicitly selected libraries are searched, without model access."""
import re

import desk


def clip(text, length=180):
    return re.sub(r'\s+', ' ', text or '').strip()[:length]


def lookup(kind, spec):
    """Return small, versioned workbench observations, never chapters or private annotations."""
    q = spec['keyword']
    rows = []
    if kind=='extracts':
        import firefly_tools
        counts={'web':0,'file':0}
        for pointer in spec['extracts']:
            record=firefly_tools.source(pointer)
            typ=record['kind']
            counts[typ]+=1
            label,letter={'web':('公开网页快照','W'),'file':('本机文件快照','F')}[typ]
            ref=dict(pointer,checked=record['checked'],locator=record['locator'])
            rows.append(dict(kind=typ,marker=f'[{letter}{counts[typ]}]',label=label,ref=ref,
                             title=record['title'],detail=record['text']))
        return rows
    if kind == 'knowledge':
        import knowledge
        import knowledge_study
        items = knowledge.listing({'q':q}, research=True)
        desk.check(not items['bad'], '部分知识资料无法核对。请先检查资料库，或调整范围。')
        for r in items['rows']:
            if r.get('pending') or r['state'] in ('已撤回', '已忽略'):
                continue
            ref = dict(id=r['id'], rev=r['rev'], version=r['version'], epoch=r.get('epoch',1))
            doc = knowledge_study.source(ref, strict=True)
            desk.check(doc['rev']==ref['rev'], '知识资料已变化。')
            body = knowledge.version(doc)['body']
            offset = max(0, body.lower().find(q.split()[0].lower())-35)
            rows.append(dict(ref=ref, title=r['title'], detail=clip(body[offset:offset+230]), label='知识资料'))
            if len(rows) == 4:
                break
    elif kind == 'reading':
        from books import library
        result = library.find_thoughts(dict(op='bookThoughts', practice=desk.ZONE.practice, scene='read', q=q))
        for m in result['items'][:4]:
            ref = {k:m[k] for k in ('book','version','editionRev','chapter','id','rev')}
            rows.append(dict(ref=ref, title=m['title'], detail=m['snippet'], label='个人读书想法'))
    elif kind == 'tasks':
        j = desk.journal()
        for t in sorted(j.tasks.values(), key=lambda t:(t['at'],t['id']), reverse=True):
            if (t['scene'] not in spec['scenes'] or t.get('handoff') or t.get('basis') or t.get('grants')
                    or j.problem(t,strict=True)
                    or not all(p in t['title'].casefold() for p in q.casefold().split())):
                continue
            rows.append(dict(ref=dict(id=t['id'], rev=t['rev']), title=t['title'],
                             detail=t['state']+' · '+t['step'], label=desk.SCENES[t['scene']]['name']))
            if len(rows) == 4:
                break
    else:
        raise ValueError('未知资料范围。')
    for i, row in enumerate(rows, 1):
        row.update(kind=kind, marker='['+dict(knowledge='K', reading='R', tasks='T')[kind]+str(i)+']')
    return rows


def references(run):
    return [c for k in run['spec']['sources'] for c in run['steps'][k].get('cards', [])]


def validate(run):
    """Re-run only completed searches. Fail closed if a current result or its authority changes."""
    for key in run['spec']['sources']:
        step = run['steps'][key]
        if step['status']=='done':
            desk.check(lookup(key, run['spec'])==step['cards'], '关联资料已变化，请重新检索。')


def literal(text):
    """Reserve bracketed citation codes for this round's references."""
    return re.sub(r'\[([KRTWF]\d+)\]',r'［\1］',text)


def summary(c):
    text=literal(f"{clip(c['title'],90)} · {c['detail']}")
    if c['kind'] in ('web','file'):
        text+='　（读取于 '+c['ref']['checked']+'）'
    return c['marker']+' '+text


def compare(cards):
    from urllib.parse import urlsplit
    links=[c for c in cards if c['kind']=='web']
    out=[]
    if links:
        hosts={urlsplit(c['ref']['locator']).hostname for c in links}
        out.append(f'网页来自 {len(hosts)} 个站点。读取时间只表示快照时间，请回到原文核对发布日期。')
    local=[c for c in cards if c['kind'] in ('knowledge','reading','file')]
    def tokens(c):
        text=c['detail'].lower()
        return set(re.findall(r'(?=([\u4e00-\u9fff]{3}))',text)) | set(re.findall(r'[a-z0-9]{4,}',text))
    for page in links:
        if local:
            words=tokens(page)
            matches=[(words&tokens(c),c) for c in local]
            common,c=max(matches,key=lambda pair:len(pair[0]))
            if common:
                out.append(page['marker']+' 与 '+c['marker']+' 都提及「'+'、'.join(sorted(common)[:3])+
                           '」。请对照原文核实对象、时间与测量方法是否一致。')
            else:
                out.append(page['marker']+' 与本机摘录未找到明显共同词，暂不作为相互佐证。')
    return '\n'.join(out)


def execute(key, run):
    spec, steps = run['spec'], run['steps']
    goal = spec['goal']
    topic = literal(spec['keyword'] or clip(goal, 46))
    if key == 'brief':
        lines = [f'{i}. {part}' for i,part in enumerate(run['parts'],1)]
        if spec['notes']:
            lines.append('补充条件\n'+spec['notes'])
        return dict(text=literal('\n'.join(lines)))
    if key in spec['sources']:
        cards = lookup(key, spec)
        return dict(cards=cards, text='\n'.join(map(summary,cards)) or '当前授权范围没有命中。可更换关键词。')
    cards = references(run)
    marks = ' '.join(c['marker'] for c in cards)
    missing = [r['label'] for r in run['roles'] if r['key'] in spec['sources'] and not steps[r['key']]['cards']]
    if key == 'analysis':
        lines = [f'围绕「{topic}」找到 {len(cards)} 条可回查记录。']
        if run.get('route',{}).get('past'):
            from firefly_route import changes
            lines.append('上一轮本人决策\n'+literal(run['route']['past'][-1]['note']))
            if spec['sources']:
                lines.append(changes(run))
        for kind, label in [('web','公开网页摘录'),('file','本机文件摘录'),('knowledge','文献线索'),
                            ('reading','个人观点，需与文献区分'), ('tasks','当前行动')]:
            group = [c for c in cards if c['kind']==kind]
            if group:
                lines.append(label+'\n'+'\n'.join(map(summary,group)))
        if missing:
            lines.append('没有匹配记录的分工：'+'、'.join(missing))
        contrast=compare(cards) if spec.get('extracts') else ''
        if contrast:
            lines.append('交叉核对\n'+contrast)
        if not any(c['kind'] in ('web','file','knowledge') for c in cards):
            lines.append('缺少可引用的知识资料，不能确认外部事实。')
        elif any(c['kind']=='reading' for c in cards) and any(c['kind']=='knowledge' for c in cards):
            lines.append('交叉核对：'+next(c['marker'] for c in cards if c['kind']=='reading')+
                         ' 的个人理解是否得到 '+next(c['marker'] for c in cards if c['kind']=='knowledge')+' 支持？')
        return dict(text='\n\n'.join(lines))
    if key == 'report':
        return dict(text='研究简报 · '+topic+'\n\n目标与约束\n'+steps['brief']['text']+
                    '\n\n材料与分析\n'+steps['analysis']['text']+
                    '\n\n继续核对\n逐项回查原始日期、适用范围及反例。尚未核对的内容仅作研究线索。')
    if key == 'video':
        # Take one from each selected source before filling the remaining slots.
        by_source = [steps[k]['cards'] for k in spec['sources']]
        picks = [group[i] for i in range(4) for group in by_source if len(group)>i]
        points = [f"{i:02}  {summary(c)}" for i,c in enumerate(picks[:4],1)]
        opening = literal(cards[0]['title']) if cards else topic
        return dict(text='选题 · 如何理解「'+topic+'」？\n\n开场\n从「'+clip(opening,70)+'」提出一个可验证的问题。'+
                    '\n\n分段与取材\n'+('\n'.join(points) or '待补充案例与出处。')+
                    '\n\n收尾\n回到「'+topic+'」，区分已有证据与仍待核实的问题。发布前需确认材料使用权限。')
    if key == 'actions':
        lines = [f"{i}. {part}\n   验收时提供结果和可复核依据。" for i,part in enumerate(run['parts'],1)]
        return dict(text='行动清单 · '+topic+'\n\n'+literal('\n'.join(lines))+
                    '\n\n先决条件\n'+('逐项核对 '+marks if cards else '补足原始材料或明确无需资料的范围。')+
                    ('\n'+literal(spec['notes']) if spec['notes'] else ''))
    if key == 'verify':
        allowed = {c['marker'] for c in cards}
        checks = [f'已核对 {len(cards)} 条来源的当前版本。']
        issues = []
        if not cards:
            issues.append('无外部佐证，成果仅供构思。')
        if missing:
            issues.append('未命中：'+'、'.join(missing))
        for k in ['analysis',*spec['outputs']]:
            used = set(re.findall(r'\[[KRTWF]\d+\]', steps[k]['text']))
            desk.check(not used-allowed, '出现无效引用，请重做对应步骤。')
            label = next(r['label'] for r in run['roles'] if r['key']==k)
            checks.append(f'{label}引用了 {len(used)} 条来源。')
            if not used and cards:
                issues.append(label+'缺少来源标记。')
        checks.extend(issues+['引用有效不代表结论正确，请本人核对事实与适用范围。'])
        return dict(text='\n'.join(checks), issues=issues)
    desk.check(key=='merge', '无法识别的协作环节。')
    sections = [steps[k]['text'] for k in spec['outputs']]
    analysis = steps['analysis']['text']
    if not any(analysis in text for text in sections):
        sections.append('分析依据\n'+analysis)
    return dict(text='\n\n'.join(sections+['核验记录\n'+steps['verify']['text']]))
