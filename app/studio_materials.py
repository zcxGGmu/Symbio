"""Read an explicit project's public evidence once, then match passages to shots locally."""
from concurrent.futures import ThreadPoolExecutor
import re

from desk import check
import studio_comfy as runtime
import studio_inputs as inputs
import studio_inquiry as inquiry
import studio_topics as topics


def catalogue(p):
    sources=[e for e in p.get('research',{}).get('evidence',[]) if e.get('readAt')]
    return sources+p['documents'].get('interview',{}).get('notes',[])


def key(p):
    return runtime.signature(['materials-1',p['projectId'],p['refs']['copy'],catalogue(p)])


def path(p):
    return inputs.root(p['projectId'])/('素材-'+key(p)+'.json')


def cached(p):
    location=path(p)
    if not location.is_file():
        return None
    data=inputs.read(location)
    check(data['key']==key(p),'素材研究版本已变。')
    return data


def match(p, pages):
    doc=p['documents']['copy']
    sources=catalogue(p)
    lines=[x.strip() for x in doc['body'].splitlines() if x.strip()]
    rows=[]
    for i,line in enumerate(lines):
        block=doc['blocks'][i] if 'blocks' in doc else {}
        words=topics.grams(line)
        candidates=[]
        for n in block.get('refs',range(1,len(sources)+1)):
            entry=sources[n-1]
            page=pages.get(n)
            note=entry.get('note') or entry.get('summary','')
            body=page['text'] if page else note
            for sentence in re.split(r'(?<=[。！？])|\n',body):
                score=len(words & topics.grams(sentence))
                if score and sentence.strip():
                    candidates.append((score,n,sentence.strip()[:138],bool(page)))
        best=max(candidates,default=None)
        row=dict(index=i+1,kind=block.get('kind','待核'),refs=block.get('refs',[]))
        if best:
            score,ref,sentence,read=best
            row.update(ref=ref,excerpt=sentence,origin='正文' if read else '笔记或摘要')
        rows.append(row)
    return dict(key=key(p),rows=rows,read=[i for i,v in pages.items() if v],
                count=len(sources),failed=[i for i,v in pages.items() if not v])


def research(p, report, poll):
    sources=catalogue(p)
    check(sources and len(sources)<=24,'请先添加或精简公开资料，最多 24 篇。')
    def read(e):
        # Never follow links in a page or model output. Only original, explicitly listed articles.
        if 'sourceUrl' not in e or not inquiry.allowed(e):
            return None
        return inquiry.read_article(e)
    pages={}
    with ThreadPoolExecutor(max_workers=3) as pool:
        for start in range(0,len(sources),3):
            poll()
            report('核对公开正文与补充笔记 · 第 %d / %d 篇'%(start+1,len(sources)))
            for n,page in enumerate(pool.map(read,sources[start:start+3]),start+1):
                pages[n]=page
    data=match(p,pages)
    data['notes']=[i for i,e in enumerate(sources,1) if 'note' in e]
    data['failed']=[i for i in data['failed'] if i not in data['notes']]
    poll()
    inputs.save(path(p),data)
    return data
