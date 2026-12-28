"""Commission a documentary from a researched workbench topic, without an invented interview."""
import re

from desk import check
import studio_content as content
import studio_cut as cut
import studio_director_tools as tools
import studio_materials as materials
import studio_design as design
import studio_copyguard as guard


def columns(text, count):
    for line in text.strip().splitlines():
        fields=[s.strip(' *#\t') for s in line.strip().replace('｜','|').strip('|').split('|')]
        if len(fields)==count and all(fields) and not set(fields[0])<=set(' -:'):
            yield fields


def safe(text):
    return not re.search(r'https?://|[<>\[\]{}]|请输出|旁白[:：]|画面[:：]|作为AI',text,re.I)


def clean(text):
    return re.sub(r'^\s*(?:第?[0-9]+[、.．)）]|镜头\d+[:：])\s*','',text).strip(' *“”')


def read(p,report,poll):
    report('核对选题原文和证据边界')
    pages={}
    for i,e in enumerate(materials.catalogue(p),1):
        poll()
        if materials.inquiry.allowed(e):
            page=materials.inquiry.read_article(e)
            if page:
                page['text']=re.split(r'[（(]完[）)]',page['text'],maxsplit=1)[0].strip()
            pages[i]=page
    check(any(pages.values()),'本次没有读到立项原文，无法自主制作。')
    return pages


def brief(p,pages):
    r=p['research']
    data=dict(选题=p['documents']['topic']['title'],编审=r['study'],待核=r['question'])
    size=3200//sum(bool(x) for x in pages.values())
    data['原文摘录']={str(i):v['text'][:size] for i,v in pages.items() if v}
    return '以下为资料，媒体转载可能同源。只用原文作事实依据。编审中的界限不能突破。\n'+content.encode(data)


def plan(text, n, poll):
    import json
    articles=json.loads(text.split('\n',1)[1])['原文摘录']
    sentences=list(dict.fromkeys(x.strip() for v in articles.values()
                      for x in re.split('(?<=[。！？])',v) if len(x.strip())>12))
    check(sentences,'文章没有可核验的完整语句。')
    task=('\n资料句子编号\n'+'\n'.join('%d %s'%(i+1,s) for i,s in enumerate(sentences))+
          '\n你是纪录片制片人。设计%d章，依次回答不同问题，每章选一个互不重复的原文句子编号。'
          '先厘清背景，再到具体细节，选择不同视角，最后回应标题。'
          '严禁根据标题脑补情节，略过无关名单。只写%d行，无表头无编号。'
          '格式：四至七个汉字的章名|句子编号数字|情绪（舒缓或轻快或紧张）。所有章名都不能包含数字和人名。'%(n,n))
    for attempt in range(2):
        raw=tools.write(text+task+'请严格按行。'*attempt,600,poll,.35)
        rows=[]
        for a,b,c in columns(raw,3):
            k=re.search('[0-9]+',b)
            title=clean(a)
            if not k or not 0<int(k[0])<=len(sentences) or not 1<len(title)<=50 or not safe(a+c):
                continue
            if len(title)>16:
                parts=[s for s in re.split('[，、。！？：]',title) if 2<=len(s)<=16]
                title=min(parts,key=len) if parts else design.clip(title,15)
            if guard.unsupported(''.join(sentences),title) or novel_numbers(''.join(sentences),title):
                continue
            if title not in [r[0] for r in rows] and sentences[int(k[0])-1] not in [r[1] for r in rows]:
                rows.append((title,sentences[int(k[0])-1],c[:30]))
        if len(rows)>=n:
            return rows[:n]
    raise ValueError('章纲格式不完整，已停止。')


def split_voice(body):
    rows=[]
    line=''
    for sentence in re.findall(r'[^。！？]+[。！？]+[”」]?',body):
        if len(sentence)>94:
            return []
        if line and len(line)+len(sentence)>75 and len(line)>16:
            rows.append(line)
            line=''
        line+=sentence
        if len(line)>=45:
            rows.append(line)
            line=''
    if line and len(line)<18 and rows:
        rows[-1]+=line
    elif line:
        rows.append(line)
    return rows


def novel_numbers(source, line):
    chinese='零一二三四五六七八九'
    def value(n):
        n=int(n)
        if not n:return '零'
        if n>99999:return ''.join(chinese[int(v)] for v in str(n))
        for v,u in [(10000,'万'),(1000,'千'),(100,'百'),(10,'十')]:
            if n>=v:
                head='' if v==10 and n<20 else value(n//v)
                return head+u+(('零' if n%v<v//10 else '')+value(n%v) if n%v else '')
        return chinese[n]
    known=set(re.findall(r'\d+',source))
    actual=set(re.findall(r'\d+',line))
    nums=set(re.findall('[二三四五六七八九十百千万][零一二三四五六七八九十百千万]*',line))
    allowed=source+' '+','.join(value(n) for n in known if len(n)<12)
    return (actual-known)|{s for s in nums if len(s)>1 and s not in allowed and s not in ('千万','千百','万千')}


def material(source):
    # Keep the closing quote with its attribution.
    phrases=re.split(r'(?<=[。！？])\s*(?![”」])',source)
    return [s.strip() for s in phrases if len(s.strip())>=16]

def prompt(items):
    return ('把下列各条新闻事实逐条改写成口语化的简短问答。根据每条的原文提出具体有趣的问题，并用自己的话回答。'
        '保留地点、受访者身份、信息、数量与限定词，转述时不要虚构原因或效果，不添加任何细节，不要拔高。'
        '每条一行，严格按原编号，不加表头。格式：编号数字|具体问句？|对应的口语回答。\n'+
        '\n'.join('%d %s'%(i+1,s) for i,s in enumerate(items)))


def exchange(text, outline, poll):
    """A radio Q&A keeps factual retelling separate from questions and editorial caveats."""
    import json
    record=json.loads(text.split('\n',1)[1])
    articles=record['原文摘录']
    source=' '.join(articles.values())
    editorial=record['编审']
    start=guard.mandarin(record['选题'].rstrip('？?')+'？'+editorial['finding'])
    end=guard.mandarin('再回到开头那个问题。'+editorial['finding'].split('。')[0]+'。'+editorial['limit']+'接下来还得查什么？'+record['待核'].rstrip('。')+'。')
    start,end=(re.sub(r' +','',s) for s in (start,end))
    items=material(source)
    check(len(items)>=len(outline),'本次没有足够的独立证据。')
    groups={}
    for attempt in range(2):
        raw=tools.write(prompt(items)+('逐条核对，不增加原文没有的事实。' if attempt else ''),4500,poll,.18)
        for n,q,a in columns(raw,3):
            if not n.isdecimal() or not 0<int(n)<=len(items) or int(n) in groups or not safe(q+a):
                continue
            if guard.unsupported(source,q+a) or novel_numbers(source,q+a) or len(q)>65:
                continue
            q=guard.mandarin(q.rstrip('？?')+'？')
            a=guard.mandarin(a.rstrip('。')+'。')
            if len(a)<12 or not split_voice(a) or q in [v[0] for v in groups.values()]:
                continue
            if not materials.topics.grams(items[int(n)-1]) & materials.topics.grams(a):
                continue
            groups[int(n)]=(q,a)
        size=len(start+end)+sum(len(q+a) for q,a in groups.values())
        if len(groups)>=len(outline) and size>=560:
            break
    check(len(groups)>=len(outline) and size>=495,'核实后的答疑不足以支撑一部片子。')
    grams=materials.topics.grams
    pairs=[groups[k] for k in sorted(groups)]
    clusters=[[] for _ in outline]
    # Retain article order for pronouns, adjacent interview answers and event chronology.
    for n,pair in enumerate(pairs):
        clusters[n*len(outline)//len(pairs)].append(pair)
    rows=[]
    for i,(title,_,_) in enumerate(outline):
        lines=split_voice(start) if i==0 else []
        for q,a in clusters[i]:
            lines.extend(split_voice(q+a))
        if i==len(outline)-1:
            lines.extend(split_voice(end))
        for line in lines:
            words=grams(line)
            idx=max(articles,key=lambda k:len(words & grams(articles[k])))
            overlap=len(words & grams(articles[idx]))
            ref=int(idx) if overlap>=3 and not line.endswith('？') else 0
            rows.append(dict(chapter=title,line=line,ref=ref,title=title,labels=[],prompt='',
                             anchored=line in start or line in end))
    return rows


def name_chapters(rows,outline,poll):
    texts=[''.join(r['line'] for r in rows if r['chapter']==chapter) for chapter,_,_ in outline]
    brief='按以下各段口播内容各取一个具体的中文章名并选择一项情绪。每行格式：序号数字|四至七字章名|舒缓或轻快或紧张。不要双关、数字和人名。\n'
    raw=tools.write(brief+'\n'.join('%d %s'%(i+1,t) for i,t in enumerate(texts)),500,poll,.21)
    result=[list(v) for v in outline]
    for n,title,mood in columns(raw,3):
        if n.isdecimal() and 0<int(n)<=len(texts) and safe(title) and 2<=len(title)<=12:
            i=int(n)-1
            if title not in [v[0] for v in result] and not guard.unsupported(texts[i],title) and not novel_numbers(texts[i],title):
                result[i][0]=title
                if mood in ('舒缓','轻快','紧张'):
                    result[i][2]=mood
    names={a[0]:b[0] for a,b in zip(outline,result)}
    for r in rows:
        r['chapter']=r['title']=names[r['chapter']]
    return result


def picture_plan(rows,poll):
    if len(rows)>12:
        for offset in range(0,len(rows),10):
            picture_plan(rows[offset:offset+10],poll)
        return
    numbered='\n'.join('%d %s'%(i+1,s['line']) for i,s in enumerate(rows))
    text=('为以下每行口播写一行画面设计。短标题必须具体自然，关键词直观，忠实原话，无新增数字。'
          '英文提示词写清环境、主体、景别、光线，使用通用环境描述，不写地名与人名，不要画文字表格和人脸。使用远景、背影和物件特写，视角交替。'
          '严格输出%d行，无表头，竖线分栏：行号|屏幕短标题|两个简短中文关键词以逗号分隔|十二词英文插画提示词。\n'%len(rows)+numbered)
    for attempt in range(2):
        raw=tools.write(text+'务必逐行。'*attempt,min(6000,75*len(rows)+200),poll,.46)
        for index,title,labels,prompt in columns(raw,4):
            n=re.search('[0-9]+',index)
            if not n or not 1<=int(n[0])<=len(rows) or not safe(title+labels+prompt):
                continue
            row=rows[int(n[0])-1]
            row.update(title=clean(title)[:13],labels=[clean(s)[:12] for s in re.split('[，、,/]',labels) if clean(s)][:3],
                       prompt=re.sub(r'[^a-zA-Z0-9 ,.-]+',' ',prompt).strip()[:235])
        if all(r['labels'] and len(r['prompt'])>8 for r in rows):
            return
    # Repair only missing artwork instructions in a separate short pass.
    for row in rows:
        if not row['labels']:
            row['labels']=[design.clip(t,9) for t in re.split('[。！？，]',row['line']) if t][:2]
        if len(row['prompt'])<=8:
            line=tools.write('描述这个镜头的可见画面，只写英文，限十五个单词：'+row['line'],95,poll,.35)
            row['prompt']=re.sub(r'[^a-zA-Z0-9 ,.-]+',' ',line).strip()[:220]
            check(len(row['prompt'])>8,'未获得可用的场景提示。')


def revise(text, rows, poll):
    # Ask a fresh pass to correct unsupported statements before freezing a single word.
    lines='\n'.join('%d　%s'%(i+1,r['line']) for i,r in enumerate(rows))
    prompt=(text+'\n口播初稿\n'+lines+'\n你是审稿编辑。对照上面的原始资料，纠正口播中无依据的亲历、'
            '具体数字、断言、虚构采访、把规模当成果、把个例当普遍现象、逻辑跳步和严重重复。'
            '优先保留能证实的细节，不确定的改成提问或明确假设，不增加事实。不要评价，只输出需替换的整行。'
            '若无必要不要重写。仔细核对地点、人物和引语，删除未经证实的倍数、因果和亲历。'
            '格式：原始行号数字|修正后的完整中文口播。每行35至65字，数字写汉字，不能输出标题和说明。无误只输出通过。')
    for attempt in range(2):
        raw=tools.write(prompt+'严格使用上述格式。'*attempt,2500,poll,.32)
        fixes={}
        for n,line in columns(raw,2):
            if n.isdecimal() and 0<int(n)<=len(rows) and safe(line) and 16<=len(line)<=115:
                fixes[int(n)]=line
        if fixes or raw.strip(' 。\n')=='通过':
            for n,line in list(fixes.items()):
                before=rows[n-1]['line']
                if (rows[n-1].get('anchored') or novel_numbers(text,line) or guard.unsupported(text,line)
                        or line.endswith('？')!=before.endswith('？') or ('？' in before and '？' not in line)
                        or re.search('部分|大多|普遍|全部|所有人',line) and not re.search('部分|大多|普遍|全部|所有人',before)):
                    del fixes[n]
                    continue
                rows[n-1]['line']=guard.mandarin(line)
            return sorted(fixes)
    raise ValueError('编审结果未通过校验。')


def visual_evidence(rows,outline,source):
    """Use actual spoken phrases for labels. Keep sounds and metaphors out of scene props."""
    running=re.search('马拉松|田径|跑步|跑者|跑友|半马|百米跑|接力跑|越野跑',source)
    for r in rows:
        line=r['line']
        if guard.unsupported(source,r['title']) or novel_numbers(source,r['title']) or r['title'].startswith('为'):
            r['title']=r['chapter']
        r['title']=re.sub(r'(?:现场图|镜头|画面|场景|瞬间)$','',r['title']) or r['chapter']
        # The visual model should not infer demographics, status or outcomes from a name or place.
        labels=[s for s in r['labels'] if s in line and 2<=len(s)<=12]
        phrases=re.split('[。！？，、；：“”]',line)
        facts=re.findall(r'(?:[\u4e00-\u9fff]{2,4}|近|约)[一二三四五六七八九十百千万亿]+(?:人|名[\u4e00-\u9fff]{2}|公里|元|吨|岁)',line)
        facts=[re.split('设|来了|共有|其中|共计|为|有',s)[-1] for s in facts if not re.search('什么|谁|多少|为何',s)]
        options=[s.removesuffix('说') for s in phrases if 2<=len(s)<=9 and not re.search('谁|怎样|什么|如何|为何|就是|还是|他们|有人|多少|[是和的一二三]$',s)]
        chosen=[]
        for s in facts+labels+options:
            if len(s)>2 and not any(s in t or t in s for t in chosen):
                chosen.append(s)
        r['labels']=(chosen or labels)[:2]
        prompt=r['prompt']
        if running and re.search('发令|起跑|赛道|跑者|开跑|马拉松|田径',line):
            prompt=re.sub(r'\b(?:(?:starter|starting) )?(?:gun|pistol|rifle|weapon|gunshot)(?: firing| blast)?\b',
                          'start line arch',prompt,flags=re.I)
            prompt=re.sub(r'\b(?:in waves|waves)\b','in groups',prompt,flags=re.I)
            prompt=re.sub(r'\bstations?\b','refreshment tables with cups',prompt,flags=re.I)
            prompt='outdoor road running race on a paved city street, '+prompt
        r['prompt']=prompt
    # Don't let invented chapter names become location or identity claims on the cover.
    used=set()
    result=[]
    for old,anchor,mood in outline:
        group=[r for r in rows if r['chapter']==old]
        spoken=''.join(r['line'] for r in group)
        choices=[r['title'] for r in group]+[s for r in group for s in r['labels']]
        supported=[s for s in choices if s not in used and 3<=len(s)<=12 and grounded(spoken,s)]
        name=old if grounded(spoken,old) or not supported else supported[0]
        if name in used or name!=old and any(a==name for a,_,_ in outline):
            name=old
        used.add(name)
        for r in group:
            r['chapter']=name
        result.append([name,anchor,mood])
    return result


def assemble(rows,pages,outline):
    refs=[k for k,v in pages.items() if v]
    shots,blocks=[],[]
    for i,r in enumerate(rows):
        idx=r['ref']
        factual=idx in refs
        kind='事实' if factual else ('提问' if r['line'].endswith('？') else '分析')
        if re.search('假如|想象|假设|不妨设想',r['line']):
            kind='假设'
        blocks.append(dict(kind=kind,refs=[idx] if factual else [],chapter=r['chapter'],locked=False))
        group=[x for x in rows if x['chapter']==r['chapter']]
        j=group.index(r)
        scene=j in (0,len(group)//2) and len(r['prompt'])>=8
        title=r['title'].replace('；','，').replace(';',',')
        labels='|'.join(r['labels']).replace('；','，').replace(';',',')
        note='画型：%s；屏幕字：%s；标注：%s；'%('场景' if scene else '对照',title,labels)
        note+='性质：'+('假设推演' if kind=='假设' else '情景示意' if scene else '原理示意')+'；'
        note+='依据：'+('资料 %d'%idx if factual else '编导观察')+'；'
        if r.get('marks'):
            note+='标注方式：逐项；'
        if scene:
            note+='生成：'+r['prompt']+', cinematic editorial gouache illustration, focused subject on right, deep teal shadows, apricot light, China, no lettering, no logos'
        shots.append(dict(id=cut.signature([i,r['line'],note])[:16],line=r['line'],chapter=r['chapter'],
                          frames=max(30,len(r['line'])*8),visual=note))
    body='\n'.join(r['line'] for r in rows)
    check(len(set(body.splitlines()))==len(rows) and any(b['refs'] for b in blocks),'口播缺少可追溯依据或含重复段落。')
    return dict(body=body,blocks=blocks),dict(shots=shots,plan=dict(
        assets='每章两组 SDXL 插画候选，CLIP 比对。其余镜头用动态对照和短标题。',
        rights='生成画面仅示意。配乐仅从本区授权曲库选择。',budget='本机离线模型，按实际语音排时。',
        checks='原文与统计范围、生成示意、语音、字幕、图文匹配及双平台包装。'))


PACKAGING_VERSION=4


def complete_questions(source):
    """Do not turn the last 32 characters of a longer sentence into a headline."""
    questions=[]
    for value in re.findall(r'(?<![^。！？\n])([^。！？\n]+)？',source):
        phrase=value.strip()
        if len(phrase)>32 and '：' in phrase:
            phrase=phrase.rsplit('：',1)[-1].strip()
        if 7<=len(phrase)<=32 and not re.match('[，、；：,]|所以|但是|于是',phrase):
            questions.append(phrase+'？')
    return list(dict.fromkeys(questions))


def grounded(source,phrase):
    """Questions can presume events. Require textual support for the event, even in teasers."""
    if not safe(phrase) or guard.unsupported(source,phrase) or novel_numbers(source,phrase):
        return False
    for word in ('退场','退赛','折返','离开','途中','中途','放弃','停步','止步','转身','退出',
                 '落败','失踪','消失','告别','被迫','意外','逆转','背叛','暴跌','危机','崩盘','唯一','全部'):
        if word in phrase and word not in source:
            return False
    words=materials.topics.grams(phrase)
    return bool(words) and len(words & materials.topics.grams(source))>=len(words)*.38


def headline(body, candidate):
    """Do not combine an identifier from one statement with a result from another."""
    if not grounded(body,candidate):
        return False
    codes = set(re.findall(r'[A-Z][0-9]*',candidate))
    claims = {s for s in ('提速','涨价','降价','售罄','超越','停运','取消','改用','延期','提前','提价','获奖')
              if s in candidate}
    if not codes and not claims:
        return True
    for sentence in re.split(r'[。！？\n]',body):
        if not sentence or not codes<=set(re.findall(r'[A-Z][0-9]*',sentence)):
            continue
        if claims and (not all(t in sentence for t in claims) or re.search('没有|并非|不会|难道|不能|未必',sentence)):
            continue
        if grounded(sentence,candidate):
            return True
    return False


def packaging(p, poll):
    docs=p['documents']
    proposal=design.proposal(p)
    study=p.get('research',{}).get('study',{})
    prompt=('你是严谨的新闻编辑。为下列报道取标题、封面字，写简介和互动问题。写明地名和事件，直接点明具体事实。'
            '不编造任何情节，即使问句也不能暗示没有发生的事。禁止使用悬念、反转、离场等词。'
            '编辑核实：'+study.get('finding','')+'。限制：'+study.get('limit','')+
            '只按顺序输出这些行，前十二行是十二个不同的标题，以“标题|”开头，优先展示最好的两个。'
            '接着三行封面短句，每句四至九个字，以“封面|”开头。再用“简介|描述|置顶提问”分别写两行，第一行给B站，第二行给YouTube。'
            '不写序号或其他内容。\n'+docs['copy']['body'])
    raw=tools.write(prompt,1300,poll,.55)
    source=docs['copy']['body']
    entries=list(columns(raw,2))
    titles=list(dict.fromkeys(clean(v) for k,v in entries if '标题' in k and headline(source,v) and 5<=len(v)<=55))
    art=list(dict.fromkeys(clean(v) for k,v in entries if '封面' in k and (headline(source,v) if study else safe(v)) and 3<=len(v)<=14))
    intro=[(body,question) for k,body,question in columns(raw,3) if '简介' in k and safe(body+question)
           and (not study or grounded(source,body+question))]
    if study:
        questions=complete_questions(source)
        titles = [docs['topic']['title']] + titles + [q for q in questions if len(q)>=10 and grounded(source,q)]
        art+=[s['chapter'] for s in docs['script']['shots'] if 3<=len(s['chapter'])<=10]
        for i,v in enumerate(proposal['introductions'].values()):
            opening=docs['topic']['title']+'\n' if i else ''
            v['description']=opening+study['finding']+'\n'+study['limit']+'\n\n{chapters}'
            if questions:
                v['comment']=questions[min(i+1,len(questions)-1)]
    proposal['titles']=list(dict.fromkeys(titles+proposal['titles']))[:12]
    proposal['artwork']=list(dict.fromkeys(art+proposal['artwork']))[:3]
    sources='\n'.join('%d. %s　%s'%(i,x['title'],x['url']) for i,x in enumerate(materials.catalogue(p),1))
    photos=docs.get('demo',{}).get('recipe',{}).get('edition',{}).get('photos',{})
    credits=''.join('\n示例图片　%s · %s · %s　%s'%(x['caption'],x['author'],x['license'],x['url']) for x in photos.values())
    for i,v in enumerate(proposal['introductions'].values()):
        if len(intro)>i:
            v.update(description=intro[i][0]+'\n\n{chapters}',comment=intro[i][1])
        v['description']+='\n\n画面包含生成插画与动态示意，旁白为合成语音，配乐来自授权曲库。'+credits+'\n资料索引\n'+sources
    return design.validate(proposal)


def develop(p,home,report,poll):
    """Keep intermediate suggestions private. Commit only validated versions in the workbench."""
    docs=p['documents']
    target=docs['topic']['seconds']
    count=max(3, min(8,round(target/84)))
    lines=max(4, min(9,round(target/(count*14))))
    pages=read(p,report,poll)
    context=brief(p,pages)
    cache=tools.inputs.directory(home,'编导')
    def cached(key,produce):
        path=cache/(cut.signature(['radio-v1' if key=='outline' else 'radio-v3',context,count,lines,key])+'.json')
        if path.is_file():
            return tools.inputs.read(path)
        value=produce()
        poll()
        tools.inputs.save(path,value)
        return value
    report('Qwen3 · 设计叙事线、章纲和配乐情绪')
    outline=cached('outline',lambda:plan(context,count,poll))
    report('Qwen3 · 编排问题与报道中的不同视角')
    rows=cached(['exchange',outline],lambda:exchange(context,outline,poll))
    report('Qwen3 · 复核证据边界、口播和叙事')
    changes=revise(context,rows,poll)
    outline=name_chapters(rows,outline,poll)
    report('Qwen3 · 设计逐镜画面、景别与标注')
    picture_plan(rows,poll)
    source=' '.join(v['text'] for v in pages.values() if v)
    outline=visual_evidence(rows,outline,source)
    copy,script=assemble(rows,pages,outline)
    brief_doc=dict(audience='关心这条报道的普通观众',point=p['research']['study']['why'],
                   style='现场感的第一人称聊天，逐章推进。\n'+'\n'.join(x[0]+' · '+x[1] for x in outline))
    return dict(brief=brief_doc,copy=copy,script=script,outline=outline,changes=changes,
                pages={str(k):v for k,v in pages.items()})
