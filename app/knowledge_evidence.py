"""Bind report markers to exact pages and paragraphs read in the live channel."""
import re

import knowledge as lib
import knowledge_pdf as pdf
from desk import check

MARKER=re.compile(r'\[([1-9]\d?)(?::([psftr][A-Za-z0-9.]{1,12}|i[1-9]\d{0,11}))?\]')


def artwork(f):
    return ('t' if f['label'].startswith('表') else 'f')+f['label'].split()[-1]


def units(v):
    pdf=v.get('origin',{}).get('pages')
    offset=0
    separator='\f' if pdf else '\n\n'
    for n,part in enumerate(v['body'].split(separator),1):
        yield n,('p' if pdf else 's')+str(n),offset,part
        offset+=len(part)+len(separator)


def illustrations(origin):
    """Use only the immutable snapshot order, independent of later downloads."""
    by_unit={}
    if origin.get('reader')!='HTML':return by_unit
    for index,pic in enumerate(origin.get('illustrations') or []):
        if type(pic.get('unit')) is not int or not (pic.get('url') or pic.get('inline')):continue
        alt=' '.join((pic.get('alt') or '').split())
        if re.search(r'://|www\.|data:|//\S',alt,re.I):alt=''
        alt=re.sub(r'[\[\]【】]','',alt)[:80]
        by_unit.setdefault(pic['unit'],[]).append(('i'+str(index+1),dict(index=index,alt=alt)))
    return by_unit


def read(v,start,size,pages):
    body=v['body']
    origin=v.get('origin',{})
    total=len(body)
    if pages:
        check(start==0 and all(1<=p<=origin.get('pages',0) for p in pages),'请核对指定 PDF 页码，不与 offset 混用。')
    if not origin:
        return dict(text=body[start:start+size],start=start,total=total,
                    nextOffset=start+size if start+size<total else None)
    entries=[]
    sent=[]
    grids=pdf.tables(origin,pages) if pages else {}
    pictures=illustrations(origin)
    remaining=min(1800,size//4)
    count=0
    used=0
    more=None
    for n,loc,at,text in units(v):
        if pages and n not in pages or not pages and at+len(text)<=start:continue
        if not text.strip():continue
        label=loc
        figures=[]
        if origin.get('pages'):
            figures=[artwork(f) for f in origin['figures'] if f['page']==n]
            if figures:label+=' · '+', '.join(figures)
            if n in origin['ocr']:label+=' · OCR'
            if n in origin['empty']:label+=' · 无文本'
        line='【'+label+'】\n'+text
        if n in grids:line+='\n\n'+'\n\n'.join(grids[n])
        if used+len(line)>size:
            check(not pages,'指定页合计超过 36000 字，请分批 read。')
            if sent:
                more=at
                break
            check(len(line)<=size,'此段超过当前分配的字数，请单篇研读，单次限 36000 字。')
        for marker,image in pictures.get(n,[]):
            if count>=32 or remaining<=0:break
            hint='\n【'+marker+' · 网页配图】'+image['alt']
            if len(hint)>remaining or used+len(line)+len(hint)>size:continue
            line+=hint
            figures.append(marker)
            count+=1
            remaining-=len(hint)
        sent.append(loc)
        sent.extend(figures)
        entries.append(line)
        used+=len(line)+2
    return dict(text='\n\n'.join(entries),start=start,total=total,locators=sent,
                nextOffset=more,pages=pages,limit=size)


def validate_text(v,item):
    current=read(v,item['start'],item.get('limit',len(item['text'])),item.get('pages',[]))
    return all(item[k]==value for k,value in current.items())


def markers(body,count):
    parts=MARKER.findall(body)
    check(len(parts)<=400 and {int(i) for i,_ in parts}==set(range(1,count+1)),
          '请按 ids 顺序逐一引用每份来源，如 [1:p2] [2:s5]，普通笔记用 [3]。')
    check(not re.search(r'\[\d+\s*[:：]',MARKER.sub('',body)),'请检查引用格式，使用英文冒号及单个定位符。')
    return parts


def resolve(body,rows,allowed=None):
    """Build anchors from source snapshots, never from model-supplied image URLs or captions."""
    index={}
    for i,loc in markers(body,len(rows)):
        index.setdefault(int(i),set()).add(loc)
    check(sum(loc.startswith(('f','t','i')) for locs in index.values() for loc in locs)<=16,
          '请精选 16 张以内的核心图表。')
    anchors={}
    for i,locs in index.items():
        row=rows[i-1]
        v=lib.version(row)
        origin=v.get('origin')
        if not origin:
            check(locs=={''},f'第 {i} 份是旧材料，请用 [{i}] 引用。')
            continue
        wanted=set(locs)
        if allowed is not None:
            approved=allowed.get(row['id'],set())
            check('' not in wanted and wanted<=approved,
                  f'来源 {i} 仅可使用已读位置的定位符，如 [{i}:'+next(iter(sorted(approved)),'?')+']。可选 '+', '.join(sorted(approved))[:125])
        repo_locs={loc for loc in wanted if loc.startswith('r')}
        if repo_locs:
            import knowledge_repository as repo
            check(len(repo_locs)<=64,'单份仓库请精选 64 个以内的文件片段。')
            with repo.open_archive(origin) as bundle:
                for loc in repo_locs:
                    piece=repo.cited(bundle,loc)
                    anchors[f'{i}:{loc}']=dict(unit=loc,label=piece['path']+' · '+str(piece['part']),
                                                excerpt=piece['text'][:130])
                    wanted.remove(loc)
        pictures=illustrations(origin) if any(loc.startswith('i') for loc in wanted) else {}
        snapshot=None
        for n,loc,_,text in units(v):
            if not text.strip():continue
            if loc in wanted:
                anchors[f'{i}:{loc}']=dict(unit=n,label=f'第 {n} '+('页' if loc.startswith('p') else '段'),excerpt=text[:130])
                if origin.get('reader')=='Video':
                    from knowledge_media import timestamp
                    seconds=origin['cues'][n-1][0]
                    anchors[f'{i}:{loc}'].update(seconds=seconds,label=timestamp(seconds))
                wanted.remove(loc)
            for marker,image in pictures.get(n,[]):
                if marker not in wanted:continue
                # Validate the archive at proposal time. Later audits and corrections
                # must still reproduce the same anchors if local bytes go missing.
                if allowed is not None:
                    import knowledge_assets as assets
                    check(loc in approved,'请先读取网页配图所在的段落。')
                    if snapshot is None:snapshot=assets.Snapshot(row,row['version'])
                    snapshot.local_image(image['index'])
                anchors[f'{i}:{marker}']=dict(unit=n,label=f"原图 {image['index']+1}",image=image)
                wanted.remove(marker)
        for f in origin.get('figures',[]):
            loc=artwork(f)
            if loc in wanted:
                anchors[f'{i}:{loc}']=dict(unit=f['page'],label=f['label'],figure=f)
                wanted.remove(loc)
        check(not wanted,'有引用未能定位，请核对页码、段号或图表索引。')
    return anchors
