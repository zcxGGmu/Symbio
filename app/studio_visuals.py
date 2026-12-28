"""Bounded visual research and art direction for a commissioned, reviewed script."""
import re

import desk
from desk import check
import studio_content as content
import studio_direction as direction
import studio_inputs as inputs
import studio_render as media
import studio_topics as topics

VERSION = 1
STYLE = 'cinematic editorial screenprint, painterly gouache, deep petrol blue shadows, vermilion orange and cream, textured paper, dramatic graphic shapes, no text'
KINDS = ('数量对比','原文辨析','步骤图解','时间线','视角切换','人物转述','场景插画','证据收束','概念图解')


def library():
    root = desk.root()
    folder = root/'内容视频'/'已授权画面'
    check(folder.resolve()==root.resolve()/'内容视频'/'已授权画面','画面库目录异常。')
    return folder


def scope():
    """A local opt-in catalogue. Only inert image formats, no crawled or arbitrary paths."""
    folder = library()
    path = folder/'清单.json'
    check(not path.is_symlink(),'画面清单不能是链接。')
    rows = []
    if path.exists():
        check(path.stat().st_size<=96000,'授权清单过大。')
        raw = inputs.read(path)
        check(isinstance(raw,list) and len(raw)<=32,'本期最多核对 32 份画面。')
        for item in raw:
            content.fields(item,'id title author license url tags caption approved sha256')
            if item['approved'] is False:
                continue
            check(item['approved'] is True and item['license'] in ('CC0','自有','许可使用'),
                  '请核对画面使用许可。')
            check(isinstance(item['id'],str) and re.fullmatch(r'[a-zA-Z0-9_-]{1,50}\.(png|jpg|jpeg)',item['id'])
                  and not any(x['id']==item['id'] or x['sha256']==item['sha256'] for x in rows),
                  '授权文件名、编号或摘要重复或不合规。')
            for key,limit in [('title',80),('author',50),('caption',32)]:
                check(content.text(item[key],limit)==item[key],'请核对画面说明长度。')
            check(isinstance(item['tags'],list) and 1<=len(item['tags'])<=12
                  and all(isinstance(t,str) and 2<=len(t.strip())<=32 for t in item['tags']),'请标明匹配原话的短语。')
            if item['url'] or item['license']!='自有':
                import studio_sources
                check(studio_sources.identify(item['url'])[2]==item['url'] and '?' not in item['url'],'请使用公开出处链接。')
            file = folder/item['id']
            check(not file.is_symlink() and file.is_file() and file.stat().st_size<=24000000
                  and media.digest(file)==item['sha256'],'授权画面缺失或已被替换。')
            from PIL import Image
            with Image.open(file,formats=['JPEG','PNG']) as im:
                check(480<=im.width and 320<=im.height and im.width*im.height<=24000000 and not getattr(im,'is_animated',False),
                      '请使用大小合适的单张照片。')
                im.verify()
            rows.append(item)
    return dict(version=VERSION,library=rows)


def categories(labels,line):
    """Only display two distinct counts in the same unit. No inferred totals or percentages."""
    from studio_copyguard import speak
    pairs=[]
    for label in labels:
        m=re.fullmatch(r'(.{1,8}?)([一二三四五六七八九十百千万零]+)(人|名|件|台|家|个|次)',label)
        if not m or label not in line or re.search('近|约|至少|超过|多于|不足',label):
            continue
        name,amount,unit=m.groups()
        value=pending=0
        for c in amount:
            if c in '十百千万':
                value+=(pending or 1)*10**('十百千万'.index(c)+1)
                pending=0
            else:
                pending='零一二三四五六七八九'.index(c)
        value+=pending
        if value and speak(value)==amount:
            pairs.append(dict(name=name,number=value,unit=unit))
    if len(pairs)==2 and pairs[0]['unit']==pairs[1]['unit'] and pairs[0]['name']!=pairs[1]['name']:
        return pairs
    return []


def process(line):
    verbs=('报名','预约','排队','领物','检录','存衣','入场','登记','提交','审批','审核','签约','培训','上岗',
           '进站','安检','检票','上车','下车','出站','取样','采样','记录','检测','分析','验证','回收','包装','运输','交付')
    return [v for _,v in sorted((line.index(v),v) for v in verbs if v in line)][:5]


def treatment(shots, blocks, sources, grant):
    """Keep the written script immutable. All derivatives use original shot ids and narration."""
    check(grant['version']==VERSION and len(shots)==len(blocks),'请重新核对视觉方案。')
    chapters=list(dict.fromkeys(s['chapter'] for s in shots))
    plans,used=[],set()
    for i,(s,b) in enumerate(zip(shots,blocks)):
        note=direction.instructions(s)
        line=s['line']
        refs=b.get('refs',[])
        read=[n for n in refs if sources.get(n)]
        quotes=re.findall('“([^”]{1,14})”',line)
        numbers=categories(note['labels'],line)
        steps=process(line)
        clock=re.search('([零一二两三四五六七八九十]{1,3}点(?:[零一二三四五六七八九十]{1,3}分|半|整)?)',line)
        if i==len(shots)-1 and not refs and b.get('kind')=='分析':
            kind='证据收束'
        elif numbers and not note['prompt']:
            kind='数量对比'
        elif b.get('kind')=='分析' and quotes:
            kind='原文辨析'
        elif len(steps)>=3 and re.search('从|依次|随后|然后|再到|先后',line):
            kind='步骤图解'
        elif clock and re.search('开始|结束|起|安排',line):
            kind='时间线'
        elif not note['prompt'] and b.get('kind')=='提问':
            kind='视角切换'
        elif note['prompt'] and re.search('说|提到|表示|谈到|认为',line):
            kind='人物转述'
        elif note['prompt']:
            kind='场景插画'
        else:
            kind='概念图解'
        found=[]
        for entry in grant['library']:
            if entry['id'] in used or not read or s['frames']<180:
                continue
            for tag in entry['tags']:
                if tag in line and any(tag in sources[k]['text'] for k in read):
                    found.append((len(tag),tag,entry['id']))
        photo=None
        if found and kind in ('人物转述','场景插画'):
            _,tag,name=max(found)
            photo=dict(tag=tag,id=name)
            used.add(name)
        phrases=[x for x in (quotes+note['labels']) if x in line]
        closing=re.search(r'这是(.{1,12}?)，不能当成(.{1,14}?)。(.{1,16}?)也无法证明(.{1,16}?)。',line)
        speaker=re.match(r'^([^，。！？]{2,21}?)(说|表示|提到|认为)',line)
        notes=dict(speaker=speaker[1] if speaker else '',limits=list(closing.groups()) if closing else [],shot=s['id'],kind=kind,title=note['title'],chapter=chapters.index(s['chapter'])+1,
                   chapters=len(chapters),ref=read,quotes=quotes,counts=numbers,steps=steps,clock=clock[1] if clock else '',
                   phrases=list(dict.fromkeys(phrases))[:3],photo=photo,art=[],offset=sum(x['frames'] for x in shots[:i]),
                   previous=shots[i-1]['id'] if i else '',next=shots[i+1]['id'] if i+1<len(shots) else '')
        if '标注方式：逐项；' in s['visual'] and len(notes['phrases'])>=2:
            notes['highlights']=True
            if not note['prompt'] and kind=='视角切换':
                notes['kind']='概念图解'
            if not re.search(r'说[：“]|表示[：“]|认为[：“]',line):
                notes['speaker']=''
        plans.append(notes)
    return plans


def detail_subject(subject):
    """Never send a lens direction as the sole subject of an insert."""
    parts=[s.strip() for s in subject.split(',') if s.strip()]
    priority=r'\b(cups|tables|trees|volunteers|hands|spectators|crowd|water|bridge|tools|signs|camera)\b'
    action=next((s for s in parts if re.search(priority,s,re.I)),None)
    if action:
        return action,True
    lens=r'(?:(?:extreme|wide|low|medium|distant|close|establishing|aerial|overhead|high|macro|panoramic|front|back|side)[ -])*(?:shot|view|angle|close[ -]?up|wide|medium|bokeh|perspective|focus|light|lighting|portrait|panorama)'
    return next((s for s in parts if not re.fullmatch(lens,s,re.I)),''),False


def subject_prompt(subject,context):
    """Keep a small object attached to a setting already present in the shot list."""
    if (re.search(r'\b(?:train|railway)\b',context,re.I) and re.search(r'\bticket\b',subject,re.I)
            and not re.search(r'\btrain\b',subject,re.I)):
        return 'railway station platform, passenger train, '+re.sub(
            r'focus on number and destination|cursor highlighting station names','unreadable small print',subject,flags=re.I)
    return subject


def requests(shots,plans,budget):
    """Subject and action come from approved notes. Alternate lenses while preserving the art palette."""
    main,details=[],[]
    context=' '.join(direction.instructions(s)['prompt'] for s in shots)
    for s,row in zip(shots,plans):
        src=direction.instructions(s)['prompt']
        if not src:
            continue
        subject=src.split('cinematic editorial')[0].strip(', ')
        if re.search(r'athlete|runn(?:er|ers|ing)',subject,re.I):
            subject=re.sub(r'\b[A-Za-z]+(?: [A-Za-z]+)? attire\b','athletic clothes',subject)
        subject=re.sub(r'\b(?:national flags?|lettering|logos?)\b','',subject,flags=re.I)
        subject=re.sub(r'[^a-zA-Z0-9 ,.-]+',' ',subject)[:200]
        if row.get('highlights') and re.search(r'车站|列车|站台|车次|车票|铁路|高铁|站$',s.get('line','')+s['chapter']):
            subject=subject_prompt(subject,context)
        for label,angle in [('主景',('panoramic wide view','editorial medium shot','wide establishing shot')[len(main)%3]),
                            ('细节','close detail study, cropped foreground objects, shallow focus, still life')]:
            if label=='细节' and (s['frames']<420 or row['kind'] not in ('场景插画','人物转述')):
                continue
            key=s['id'] if label=='主景' else topics.fingerprint([s['id'],'insert'])[:16]
            subject2=subject
            if label=='细节':
                subject2,action=detail_subject(subject)
                if not subject2:
                    continue
                for pattern,words in [(r'cups|refreshment','补给|饮水|水杯|喝水'),(r'trees','风景|绿道|树|沿江'),
                                      (r'crowd|spectators','观众|人群|跑友|市民|大家')]:
                    hit=re.search(words,s.get('line',''))
                    if hit and re.search(pattern,subject2,re.I):
                        row['anchor']=hit[0]
                        break
                if re.search(r'cups|refreshment',subject2,re.I) and re.search(r'race|running|hydration',subject,re.I):
                    subject2='rows of white disposable paper cups of water on a table outdoors, hydration station, sunlit, closeup'
                elif re.search(r'trees',subject2,re.I) and re.search(r'green|park|leafy',subject,re.I):
                    subject2='sun rays streaming through green leafy tree canopy, bright park path, long shadows'
                elif re.search(r'\brunn(?:er|ers|ing)\b',subject) and not action:
                    subject2='running shoes and legs in motion, low angle view, painted lines on asphalt'
            prompt=angle+', '+subject2+', '+STYLE
            target=main if label=='主景' else details
            target.append(dict(id=key,parent=s['id'],role=label,angle=angle,visual='画型：场景；生成：'+prompt,chapter=s['chapter']))
    check(len(main)*2<=budget,'主景超过本期预算。')
    result=main+details[:budget//2-len(main)]
    order={s['id']:i for i,s in enumerate(shots)}
    result.sort(key=lambda s:order[s['parent']])
    check(len(set(s['id'] for s in result))==len(result),'镜头编号冲突。')
    for row in plans:
        row['art']=[s['id'] for s in result if s['parent']==row['shot']]
    return result


def palette(path):
    """Share of warm, cool, neutral and dark pixels, independent of resolution."""
    from PIL import Image
    bins=[0]*4
    with Image.open(path) as im:
        for r,g,b in im.convert('RGB').resize((32,18)).getdata():
            bins[3 if max(r,g,b)<75 else 0 if r-b>30 else 1 if b-r>20 else 2]+=1
    return [v/576 for v in bins]


def shift(a,b):
    return sum(abs(x-y) for x,y in zip(a,b))*.5


def sequence(matches, similarity, colors):
    """Optimize the cut in playback order, both sides of each two-way choice."""
    paths={None:(0,[])}
    for i in range(len(matches)//2):
        layer={}
        for j in (2*i,2*i+1):
            if matches[j][i]<=.135:
                continue
            candidates=[]
            for prev,(score,order) in paths.items():
                cost=0
                if prev is not None:
                    sim=similarity[prev][j]
                    cost=.045*shift(colors[prev],colors[j])+.18*max(0,sim-.78)+.035*max(0,.52-sim)
                candidates.append((score+matches[j][i]-cost,order+[j]))
            layer[j]=max(candidates,key=lambda pair:pair[0])
        check(layer,'第 %d 组候选图的主题匹配太低，请核对画面描述。'%(i+1))
        paths=layer
    return max(paths.values(),key=lambda pair:pair[0])[1]


def edition(home,grant,plans,images,pictures):
    """Freeze all selected assets including secondary shots. No path in the render recipe."""
    import studio_director_tools as tools
    check(scope()==grant,'画面库已变化，请重新委托。')
    art={x['shot']:dict(token=images[x['shot']],sha256=x['sha256']) for x in pictures}
    photos,log={},[]
    for row in plans:
        photo=row['photo']
        if photo:
            item=next(x for x in grant['library'] if x['id']==photo['id'])
            path=library()/item['id']
            token=tools.keep(home,path,'image')
            check(media.digest(inputs.asset(home.name,'image',token))==item['sha256'],'示例图已变化。')
            photos[item['id']]=dict(item,token=token)
        log.append(dict(shot=row['shot'],kind=row['kind'],ref=row['ref'],title=row['title'],
                        inserts=len(row['art'][1:]),photo=photo))
    return dict(version=VERSION,plans=plans,art=art,photos=photos),log


def resolve(key,edition,shots):
    """Resolve only project-local files. Include linked shots in the clip cache key."""
    rows=edition['plans']
    check(edition['version']==VERSION and [s['id'] for s in shots]==[p['shot'] for p in rows],
          '视觉版本与分镜不一致。')
    assets={}
    for name,item in {**edition['art'],**edition['photos']}.items():
        path=inputs.asset(key,'image',item['token'])
        check(media.digest(path)==item['sha256'],'画面与选材记录不符。')
        assets[name]=path
    bindings={}
    for i,row in enumerate(rows):
        left=next((r['art'][0] for r in reversed(rows[:i]) if r['art']),None)
        right=next((r['art'][0] for r in rows[i+1:] if r['art']),None)
        ref=row['photo']
        photo=edition['photos'][ref['id']] if ref else None
        ids=dict(left=left,right=right,main=next(iter(row['art']),None),
                 insert=next(iter(row['art'][1:]),None),photo=ref and ref['id'])
        ids={k:v for k,v in ids.items() if v}
        fingerprints={k:(edition['photos'] if k=='photo' else edition['art'])[v]['sha256'] for k,v in ids.items()}
        bindings[row['shot']]=dict(spec=dict(plan=row,photo=photo,digests=fingerprints,frames=sum(s['frames'] for s in shots)),
                                  files={k:assets[v] for k,v in ids.items()})
    return bindings
