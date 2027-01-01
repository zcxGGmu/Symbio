"""Local, revisioned research sources. Discovery and reading use separate actions."""
from contextlib import contextmanager
from datetime import datetime
import fcntl
import hashlib
import json
import re
import unicodedata
from urllib.parse import urlsplit

import desk
import native_host
import review
from desk import check, clean, ident

STATES = ('收件箱', '研读中', '待验证', '已归档', '稍后', '已忽略', '已撤回')
KINDS = ('论文', '文章', '项目', '日报与新闻', '实测', '个人笔记', '研究报告', '视频')
IMPORTED = ('网页正文','项目说明','仓库快照','PDF 全文','PDF 逐页提取','视频转写')
COVERAGE = ('仅标题', '摘要', '节选', '本人提供全文', '实测记录', '日报转述', '综合分析')
MARKDOWN_LIMIT = 16000000  # Includes immutable snapshots across explicit saves.
PAPER = re.compile(r'review/knowledge/papers/[0-9a-f]{64}\.pdf')
ARCHIVE = re.compile(r'review/knowledge/(?:[a-f0-9]{16}|subscriptions|folders|recycle|order|research|progress|followup|affinity|decisions)\.json')


def now():
    return datetime.now().astimezone().isoformat(timespec='seconds')


def fold(text):
    return unicodedata.normalize('NFKC', text).casefold()


def address(url):
    if not url:
        return ''
    check(not re.search(r'[\s<>\\\x00-\x1f\x7f]',url), '链接不能包含空格或控制字符。')
    parts = urlsplit(url)
    check(parts.scheme=='https' and parts.hostname and parts.netloc.lower()==parts.hostname,
          '请使用不含账号和端口的 HTTPS 链接。')
    review.sources.domain(parts.hostname)
    return review.article_url(url,url)


def canonical(url):
    u = urlsplit(url)
    if u.hostname in ('arxiv.org','www.arxiv.org','export.arxiv.org'):
        m = re.fullmatch(r'/(?:abs|pdf|html)/(\d{4}\.\d{4,5})(v\d+)?(?:\.pdf)?/?',u.path)
        if m:
            return 'arxiv:'+m[1], m[2] or ''
    if u.hostname in ('doi.org','dx.doi.org'):
        return 'doi:'+u.path.strip('/').lower(), ''
    return url.rstrip('/'), ''


def base():
    p = review.storage()/'knowledge'
    check(not p.is_symlink(), '知识目录不能使用链接。')
    return p


@contextmanager
def writing():
    with desk.LOCK:
        p=base()
        p.mkdir(parents=True,exist_ok=True)
        path=p/'.write.lock'
        check(not path.is_symlink(),'知识目录锁无效。')
        with path.open('ab') as f:
            fcntl.flock(f,fcntl.LOCK_EX)
            yield


def write(path, obj):
    data=json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode()
    if isinstance(obj,dict) and obj.get('markdown') is True:
        check(len(data)<=MARKDOWN_LIMIT,'本篇历史版本已达容量上限，请将草稿另存为新文章。')
    else:
        check(len(data)<=1900000,'文件过大，未覆盖旧资料。')
    check(not path.is_symlink(),'路径异常，未覆盖旧资料。')
    native_host.atomic(path,data)


def validate(obj, name):
    if name=='decisions':
        import knowledge_decisions
        return knowledge_decisions.validate(obj)
    if name=='affinity':
        import knowledge_semantic
        return knowledge_semantic.validate(obj)
    if name=='followup':
        import knowledge_followup
        return knowledge_followup.validate(obj)
    if name=='progress':
        import knowledge_progress
        return knowledge_progress.validate(obj)
    if name=='research':
        import knowledge_research
        return knowledge_research.validate(obj)
    if name=='order':
        import knowledge_organize
        return knowledge_organize.validate_orders(obj)
    if name=='recycle':
        import knowledge_removal
        return knowledge_removal.validate(obj)
    if name=='folders':
        import knowledge_library
        return knowledge_library.validate(obj)
    if name=='subscriptions':
        import knowledge_feeds
        return knowledge_feeds.normalize(obj)
    check(obj['id']==ident(name) and type(obj['rev']) is int and obj['rev']>0 and
          obj['state'] in STATES and obj['kind'] in KINDS and obj['versions'] and
          1<=obj['version']<=len(obj['versions']), '知识记录格式错误。')
    if 'displayTitle' in obj:check(clean(obj['displayTitle'],250),'书架名称无效。')
    if 'markdown' in obj:
        check(obj['markdown'] is True and obj['key']=='markdown:'+name and
              all(not (v.get('url') or v.get('origin') or v.get('sources')) for v in obj['versions']),
              '手写文章和原始材料不能混用。')
    allowed=COVERAGE+IMPORTED+(('AI 协作全文',) if obj.get('markdown') else ())
    for v in obj['versions']:
        check(v['coverage'] in allowed and clean(v['title'],250) and isinstance(v['body'],str)
              and address(v['url'])==v['url'],'知识版本损坏。')
    return obj


def read(key):
    p=base()/(ident(key)+'.json')
    check(p.is_file() and not p.is_symlink(),'未找到材料，请刷新书架。')
    return validate(json.loads(p.read_text('utf-8')),key)


def version(item):
    return item['versions'][item['version']-1]


def commit(item):
    if item.get('removed') and not item.get('trashed'):
        import knowledge_library
        for folder in knowledge_library.paths(item):item['removed'].pop(folder,None)
    item.update(at=now(),rev=item['rev']+1)
    write(base()/(item['id']+'.json'),validate(item,item['id']))
    return item


def require(d):
    item=read(d['id'])
    check(not item.get('trashed'),'此资料已在回收站，请先恢复。')
    check(item['rev']==d['rev'],'材料已更新。请先复制未保存内容，刷新后再核对。')
    return item


def capture(data, via='手动收集', automatic=False, *, filed=False, original=False, receipt=None):
    url=address(clean(data.get('url',''),1500))
    body=clean(data.get('body',''),350000 if original else 100000)
    check(url or body,'请粘贴链接或原文。')
    title=clean(data.get('title',''),250) or (body.splitlines()[0][:120] if body else url[:180])
    key,publication=canonical(url)
    key=key or 'text:'+hashlib.sha256(body.encode()).hexdigest()
    uid=hashlib.sha256(key.encode()).hexdigest()[:16]
    snap=dict(title=title,body=body,url=url,publication=publication,at=now(),
              author=clean(data.get('author',''),200),locator=clean(data.get('locator',''),200),
              coverage=data.get('coverage','节选') if body else '仅标题')
    if original:
        check(snap['coverage'] in IMPORTED,'无效的提取类型。')
        snap['origin']=data['origin']
    check(snap['coverage'] in COVERAGE+(IMPORTED if original else ()) and not (body and snap['coverage']=='仅标题'),'请选择原文范围。')
    if (base()/(uid+'.json')).exists():
        row=read(uid)
        check(not row.get('trashed'),'此资料已在回收站，请先恢复。')
        check(row['key']==key,'来源编号冲突，请保留原文。')
        changed=False
        linked=''
        if filed:
            import knowledge_library as shelf
            check(row['state'] not in ('已撤回','已忽略'),'材料已撤回或忽略，请先手动检查。')
            path=clean(data['subject'],80)
            if path not in shelf.paths(row):
                linked=path
                row.setdefault('also',[]).append(path)
                changed=True
        if via not in row['via']:
            row['via'].append(via)
            changed=True
        # An incoming abstract must never supersede a curated transcription.
        match=next((n for n,v in enumerate(row['versions'],1) if v['publication']==publication and
                    (not body or v['body']==body and (not original or v.get('origin')==snap['origin']))),None)
        added=not match and row['state'] not in ('已撤回','已忽略')
        if added:
            row['versions'].append(snap)
            row['pending']=len(row['versions'])
            changed=True
        if receipt is not None:
            check(added or match,'材料已撤回或忽略，请先手动检查。')
            number=len(row['versions']) if added else match
            if not body and version(row)['publication']==publication:number=row['version']
            saved=row['versions'][number-1]
            fields={'title':250,'author':200,'locator':200,'kind':12,'question':300,'tags':240}
            if body:fields['coverage']=16
            ignored=[]
            for name,limit in fields.items():
                given=clean(data.get(name,''),limit)
                if given and given!=saved.get(name,row.get(name)):ignored.append(name)
            receipt.update(status='pending' if added else 'reused',linked=linked,ignored=ignored,version=number)
        return commit(row) if changed else row
    return create_record(data,uid,key,snap,via,automatic)


def create_record(data,uid,key,snap,via,automatic=False):
    kind=data.get('kind') or ('论文' if key.startswith(('arxiv:','doi:')) else '文章')
    item=dict(id=uid,rev=0,key=key,version=1,pending=0,versions=[snap],via=[via],
              state='收件箱' if automatic else '研读中',kind=kind,star=False,
              subject=clean(data.get('subject',''),80) or 'AI 前沿',tags=clean(data.get('tags',''),240),
              reason=clean(data.get('reason',''),200),question=clean(data.get('question',''),300),
              reviewAt='',notes='',events=[])
    if key.startswith('markdown:'):item['markdown']=True
    return commit(item)


def markdown_name(d):
    import knowledge_library as shelf
    rows=listing({})['rows']
    parent=shelf.destination(d['parent'],rows)
    title=clean(d['title'],250)
    check(title and not re.search(r'[\x00-\x1f\x7f]',title),'请填写单行文章标题。')
    check(not any(parent in shelf.paths(r) and fold(r['title'])==fold(title)
                  for r in rows),'该文件夹已有同名资料，请更换标题。')
    return parent,title


def markdown_body(text):
    check(isinstance(text,str) and len(text)<=100000 and '\x00' not in text
          and not re.search(r'[\ud800-\udfff]',text),'请单独保存 Markdown 正文，最多 10 万字。')
    return text


def new_markdown(d, *, body='', author=''):
    parent,title=markdown_name(d)
    # Empty or identical handwritten articles are independent, unlike collected sources.
    uid=desk.uid()
    check(not (base()/(uid+'.json')).exists(),'编号冲突，请重新创建。')
    snap=dict(title=title,body=markdown_body(body),url='',publication='',at=now(),author=author,locator='',
              coverage='AI 协作全文' if author else '本人提供全文' if body else '仅标题')
    return create_record(dict(subject=parent,kind='文章'),uid,'markdown:'+uid,snap,author+' · Markdown' if author else '本地 Markdown 写作')


def update(d, *, author=None):
    row=require(d)
    patch=d['patch']
    if 'keepCurrent' in patch:
        # Acknowledge this exact incoming snapshot without invalidating citations.
        pending=patch['keepCurrent']
        check(set(patch)=={'keepCurrent'} and type(pending) is int and
              1<=pending<=len(row['versions']) and pending==row['pending'] and pending!=row['version'],
              '待核版本已变化，请重新核对。')
        row['events'].append(dict(at=now(),action='keepCurrent',before=dict(pending=pending,version=row['version'])))
        row['pending']=0
        return commit(row)
    if row.get('markdown') and 'body' in patch:
        check(set(patch)=={'body'},'请单独保存 Markdown 正文。')
        text=markdown_body(patch['body'])
        old=version(row)
        if text==old['body']:return row
        # Preserve indentation, Markdown hard breaks and trailing newlines verbatim.
        coverage='AI 协作全文' if author else '本人提供全文' if text else '仅标题'
        row['versions'].append(dict(old,body=text,author=author or '',at=now(),coverage=coverage))
        row['events'].append(dict(at=now(),action='write',before=dict(version=row['version'])))
        row.update(version=len(row['versions']),pending=0,epoch=row.get('epoch',1)+1)
        return commit(row)
    previous={}
    for k,n in [('subject',80),('tags',240),('question',300),('state',10),('kind',12),
                ('notes',20000),('reviewAt',10)]:
        if k in patch:
            value=clean(patch[k],n)
            if k=='subject' and row[k]!=value:
                import knowledge_library as shelf
                value=shelf.path(value)
            if row[k]!=value:
                previous[k]=row[k]
                row[k]=value
    check(row['subject'] and row['state'] in STATES and row['kind'] in KINDS,'请核对主题、状态和类型。')
    desk.valid_date(row['reviewAt'])
    if 'method' in patch:
        check(isinstance(patch['method'],list) and len(patch['method'])==6,'请检查方法记录。')
        previous['method']=row.get('method',[])
        row['method']=[clean(s,3000) for s in patch['method']]
    if 'star' in patch:row['star']=patch['star'] is True
    if 'body' in patch:
        old=version(row)
        check(not old.get('origin') and patch['coverage'] in COVERAGE,'请保留原始快照，补充内容可写在个人批注。')
        snap=dict(old,at=now(),body=clean(patch['body'],100000),title=clean(patch['title'],250),
                  author=clean(patch.get('author',''),200),locator=clean(patch.get('locator',''),200),
                  coverage=patch['coverage'])
        if not snap['body']:snap['coverage']='仅标题'
        check(snap['title'] and (snap['body'] or snap['url']) and
              (not snap['body'] or snap['coverage']!='仅标题'),'请填写标题与原文范围。')
        if dict(snap,at=old['at'])!=old:
            if old.get('sources'):
                import knowledge_evidence as evidence
                import knowledge_study as study
                rows=[study.source(r) for r in old['sources']]
                anchors=evidence.resolve(snap['body'],rows)
                check(all(old.get('anchors',{}).get(k)==v for k,v in anchors.items()),
                      '校订只能沿用原有定位。引用新位置请让 DSH 重新研读。')
                snap.pop('audits',None)
                snap.pop('increment',None)
                if old.get('observations'):
                    snap['observations']=[o for o in old['observations'] if any(
                        k.startswith(str(o['source'])+':') and a['unit']==o['page'] for k,a in anchors.items())]
                snap.update(anchors=anchors,author='本地校订',coverage='综合分析')
            row['versions'].append(snap)
            previous['version']=row['version']
            row['version']=len(row['versions'])
    if 'use' in patch:
        n=patch['use']
        check(type(n) is int and 1<=n<=len(row['versions']),'版本无效。')
        previous['version']=row['version']
        row['version']=n
        if n==row['pending']:row['pending']=0
    if 'version' in previous or 'state' in previous and '已撤回' in (previous['state'],row['state']):
        row['epoch']=row.get('epoch',1)+1
    if previous:row['events'].append(dict(at=now(),before=previous))
    return commit(row)


def listing(d,*,research=False,removed=False,terms=()):
    if terms:
        import knowledge_daily
        patterns={t:knowledge_daily.pattern(fold(t)) for t in terms}
    query=fold(clean(d.get('q',''),300)).split()
    rows=[]
    bad=0
    for p in base().glob('*.json'):
        if not re.fullmatch('[a-f0-9]{16}',p.stem):continue
        try:
            row=read(p.stem)
            if removed:
                for folder,event in row.get('removed',{}).items():
                    rows.append(dict(id=row['id'],rev=row['rev'],folder=folder,title=row.get('displayTitle') or version(row)['title'],
                                     at=event['at'],shared=not row.get('trashed',False),**({'group':event['group']} if event.get('group') else {})))
                continue
            if row.get('trashed'):continue
            v=version(row)
            info={k:x for k,x in row.items() if k not in ('versions','events','notes','runs','method','comparisons','viewpoints','removed')}
            info.update({k:x for k,x in v.items() if k not in ('body','at','origin','anchors','observations','audits','increment')})
            if row.get('displayTitle'):
                info.update(title=row['displayTitle'],originalTitle=v['title'])
            if not research and v.get('origin',{}).get('reader') in ('Video','HTML'):
                info['mediaUnits']=len(v['body'].split('\n\n'))
            info['created']=row['versions'][0]['at']
            info['count']=len(row['versions'])
            if not research:
                # Virtual folders are bound to immutable versions. Never create shelf rows for ZIP members.
                for n in (row['version'],row.get('pending')):
                    if n and row['versions'][n-1].get('origin',{}).get('archive'):
                        info['repoVersion']=n
                        break
            if terms:
                title=fold(info['title'])
                body=fold(v['body'])
                info['hits']={t:bool(hit) for t,patt in patterns.items() if (hit:=patt.search(body)) or patt.search(title)}
            if query:
                if research:
                    # A lookup from DSH must not reveal matches in personal annotations.
                    text=fold(' '.join([info['title'],v['title'],v['body'],v['coverage'],row['kind'],
                                        row['subject'],*row.get('also',[])]))
                else:
                    text=fold(' '.join(map(str,info.values()))+' '+v['body']+' '+row['notes']+' '+' '.join(row.get('method',[]))+' '+
                              ' '.join(run['question'] for run in row.get('runs',[]))+' '+
                              ' '.join(v['question']+' '+v['note'] for v in row.get('comparisons',[])))
                if not all(q in text for q in query):continue
            if query and not research:
                body=fold(v['body'])
                pos=next((body.find(q) for q in query if q in body),-1)
                if pos>=0:
                    info['snippet']=v['body'][max(0,pos-14):pos+55]
                else:
                    fields=[('批注',row['notes']),('主题',row['subject']),('标签',row['tags']),
                            ('研究问题',row['question']),('标题',v['title'])]
                    info['snippet']=next((label+' · '+s[:60] for label,s in fields
                                          if any(q in fold(s) for q in query)),'命中来源或记录信息')
            rows.append(info)
        except (ValueError,KeyError,TypeError,IndexError,OSError):
            bad+=1
    return dict(rows=sorted(rows,key=lambda r:r['at'],reverse=True),bad=bad)


def from_daily(d):
    import daily
    report=daily.read(daily.storage(),d['date'],d.get('edition',''))
    for i,section in enumerate(report['sections'],1):
        for j,event in enumerate(section['items'],1):
            for source in event['sources']:
                if source['url']==d['url']:
                    via='日报 '+d['date']+' '+(d.get('edition') or '主刊')+f' · {i}.{j}'
                    return capture(dict(title=source['title'],url=d['url'],body=event['fact'],
                        author=source['source'],kind='日报与新闻',coverage='日报转述',locator=via),via)
    raise ValueError('本期没有找到对应出处。')


def action(d):
    check(d['scene']=='review','请进入个人复盘。')
    op=d['op']
    if op in ('knowledgeReflection','knowledgeReflectionProof'):
        import knowledge_reflection
        return knowledge_reflection.action(d)
    if op in ('knowledgeBridge','knowledgeBridgeSave'):
        import knowledge_bridge
        return knowledge_bridge.action(d)
    if op in ('knowledgeDecisionList','knowledgeDecisionRead','knowledgeDecisionTrial','knowledgeDecisionCreate',
              'knowledgeDecisionRate','knowledgeDecisionRevise'):
        import knowledge_decisions
        return knowledge_decisions.action(d)
    if op in ('knowledgeRadar','knowledgeRadarSet','knowledgeRadarDetail'):
        import knowledge_radar
        return knowledge_radar.action(d)
    if op in ('knowledgeSemantic','knowledgeSemanticSet','knowledgeSemanticProgress','knowledgeSemanticClear','knowledgeSemanticVerify'):
        import knowledge_semantic
        return knowledge_semantic.action(d)
    if op in ('knowledgeOutcomePreview','knowledgeOutcomeSave','knowledgeOutcomeDiscard'):
        import knowledge_outcomes
        return knowledge_outcomes.action(d)
    if op in ('knowledgeShareList','knowledgeShareGrant','knowledgeShareRevoke'):
        import knowledge_sharing
        return knowledge_sharing.action(d)
    if op in ('knowledgeFollowupList','knowledgeFollowupSet'):
        import knowledge_followup
        return knowledge_followup.action(d)
    if op.startswith('knowledgeChange'):
        import knowledge_changes
        return knowledge_changes.action(d)
    if op.startswith('knowledgeResearch'):
        import knowledge_research
        return knowledge_research.action(d)
    if op.startswith('knowledgeProgress'):
        import knowledge_progress
        return knowledge_progress.action(d)
    if op.startswith('knowledgePlan'):
        import knowledge_plans
        return knowledge_plans.action(d)
    if op.startswith('knowledgeTask'):
        import knowledge_tasks
        return knowledge_tasks.action(d)
    if op.startswith('knowledgeSuggest'):
        import knowledge_suggestions
        return knowledge_suggestions.action(d)
    if op.startswith('knowledgeMedia'):
        import knowledge_media
        return knowledge_media.action(d)
    if op in ('knowledgeDigestPreview','knowledgeDigestRun','knowledgeDigestOff'):
        import knowledge_digest
        return knowledge_digest.action(d)
    if op in ('knowledgeTopicOriginal','knowledgeTopicPreview','knowledgeTopicGenerate','knowledgeTopicSave'):
        import knowledge_topic
        return knowledge_topic.action(d)
    if op in ('knowledgePoll','knowledgeDecide','knowledgeReading'):
        import knowledge_session
        import knowledge_assets
        result=knowledge_session.action(d)
        if op=='knowledgePoll':
            artwork=knowledge_assets.status()
            if artwork:return dict(result,artwork=artwork)
        if op=='knowledgeDecide' and d.get('approve'):
            for saved in result.get('results',[result]):
                if saved.get('id') and 'title' in saved:
                    knowledge_assets.schedule(saved['id'])
        return result
    if op in ('knowledgeRules','knowledgeClock','knowledgeBrief','knowledgeBriefProcess','knowledgeEnter','knowledgeConfigure','knowledgeRefresh','knowledgeStatus','knowledgeInbox','knowledgeAccept'):
        import knowledge_feeds
        result=knowledge_feeds.action(d)
        if op=='knowledgeEnter':
            import knowledge_assets
            knowledge_assets.schedule()
        return result
    if op in ('knowledgeArtwork','knowledgeRepoFiles','knowledgeRepoFile','knowledgeRepoReveal','knowledgeRepoIndex',
              'knowledgeRepoChapter','knowledgeRepoImages','knowledgeRepoExternal'):
        import knowledge_repository
        return knowledge_repository.action(d)
    if op=='knowledgePage':
        import knowledge_pdf
        return knowledge_pdf.render(d)
    if op=='knowledgeVerifySource':
        # Source checks must not return the document or its linked review notes.
        import knowledge_study
        try:
            item=knowledge_study.source(d,strict=True)
            return dict(current=item['rev']==d['rev'])
        except (ValueError,KeyError,TypeError,OSError):
            return dict(current=False)
    if op=='knowledgeList':
        import knowledge_library,knowledge_organize
        try:order=knowledge_organize.orders()
        except (ValueError,OSError):
            # A malformed preference must not prevent people from opening their materials.
            return dict(listing(d),folders=knowledge_library.folders(),orderError=True)
        return dict(listing(d),folders=knowledge_library.folders(),order=order)
    if op=='knowledgeReorder':
        import knowledge_organize
        with writing():return knowledge_organize.reorder(d)
    if op in ('knowledgeOrganizePlan','knowledgeOrganize'):
        import knowledge_organize as organize
        with writing():
            if op=='knowledgeOrganizePlan':return organize.prepare(d)[0]
            result=organize.apply(d)
        import knowledge_session
        knowledge_session.forget(result['changed'])
        return result
    if op in ('knowledgeTrash','knowledgeRestore','knowledgeDeletePlan','knowledgeDelete'):
        import knowledge_library as shelf
        import knowledge_removal as removal
        with writing():
            if op=='knowledgeTrash':return removal.trash()
            if op=='knowledgeDeletePlan':return removal.plan(d['targets'])
            if op=='knowledgeDelete':result=removal.remove(d)
            elif 'directory' in d:result=removal.restore(d)
            else:result=shelf.apply_change(dict(action='restore',folder=shelf.path(d['folder']),
                                       changes=[dict(id=ident(d['id']),rev=d['rev'])]))
        # Drop read grants after releasing the shelf lock (DSH acquires these locks in reverse).
        import knowledge_session
        knowledge_session.forget(result['changed'])
        return result
    if op=='knowledgeFolder':
        import knowledge_library
        with writing():
            path=d['path']
            if 'parent' in d:
                parent=knowledge_library.destination(d['parent'])
                name=knowledge_library.path(path)
                check('/' not in name,'一次只新建一层子文件夹。')
                path=parent+' / '+name
            return knowledge_library.create(path)
    if op=='knowledgeCompare':
        import knowledge_study
        with writing():return knowledge_study.compare(d)
    if op in ('knowledgePreview','knowledgeStudy','knowledgeExperiment','knowledgeRead'):
        import knowledge_study
        if op=='knowledgeRead':return knowledge_study.details(read(d['id']))
        if op=='knowledgeExperiment':
            with writing():return knowledge_study.experiment(d)
        return knowledge_study.study(d)
    with writing():
        if op=='knowledgeNote':
            import knowledge_study
            return knowledge_study.notebook(d)
        if op=='knowledgeNewMarkdown':return new_markdown(d)
        if op=='knowledgeAdd':
            import knowledge_library as shelf
            subject=clean(d.get('subject',''),80)
            if subject:d=dict(d,subject=shelf.path(subject))
            receipt={} if d.get('withReceipt') is True else None
            row=capture(d,filed=bool(subject),receipt=receipt)
            return dict(row,receipt=receipt) if receipt else row
        if op=='knowledgeDaily':return from_daily(d)
        if op=='knowledgeUpdate':
            import knowledge_study
            return knowledge_study.details(update(d))
        raise ValueError('未知的知识操作。')
