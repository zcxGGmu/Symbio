"""PDFKit extraction and immutable, content-addressed PDF evidence."""
import base64
from contextlib import contextmanager
import hashlib
import json
import re
import subprocess
import threading
from urllib.parse import urlsplit

import engine
import knowledge as lib
import knowledge_web as web
import native_host
from desk import check

LIMIT=52428800
MAX_PAGES=240
GATE=threading.BoundedSemaphore(2)
LABEL=re.compile(r'^(Figure|Fig\.?|Table|图|表)\s*([A-Z]?\d+(?:\.\d+)?[a-z]?|[IVX]{1,6})(?=[.:：\s|]|$)',re.I)


def target(url):
    key,rev=lib.canonical(url)
    if key.startswith('arxiv:'):
        return 'https://arxiv.org/pdf/'+key[6:]+rev
    return url


def helper():
    app=engine.ROOT/'Symbio.app'/'Contents' if engine.ROOT==engine.STORAGE else engine.ROOT.parent.parent
    return app/'Helpers'/'KnowledgePDF'


def process(raw,page=0):
    check(raw.startswith(b'%PDF-') and len(raw)<=LIMIT,'请核对 PDF 文件格式和大小。')
    check(helper().is_file(),'请更新本机共生客户端以启用 PDF 解析。')
    try:
        with GATE:
            p=subprocess.run([str(helper()),str(page)],input=raw,capture_output=True,timeout=90)
    except subprocess.TimeoutExpired:
        raise ValueError('PDF 处理超时，未截断保存。') from None
    check(not p.returncode and 0<len(p.stdout)<15000000,
          '无法解析 PDF，请检查是否加密、禁止复制、超过 240 页或 35 万字。')
    return p.stdout


def figures(lines,page):
    # Capture a conservative vertical band. Always retain access to the uncropped page.
    for i,line in enumerate(lines):
        text=line[0].strip()
        m=LABEL.match(text)
        if not m or re.match(r'^\s*(?:\((?:left|right)\)\s*)?(?:examines?|shows?|illustrates?|compares?|presents?|reports?|depicts?|summarizes?|also|and|we|for|of)\b',text[m.end():],re.I):continue
        table=m[1].lower() in ('table','表')
        label=('表 ' if table else '图 ')+m[2]
        start,end=0,1
        if len(line)==3:
            y=line[1]
            before=[r[2] for r in lines[:i] if len(r)==3 and len(r[0])>68 and r[2]<y-.015]
            after=[r[1] for r in lines[i+1:] if len(r)==3 and len(r[0])>72 and r[1]>y+.07
                   and (r[2]-r[1]>.013 or LABEL.match(r[0]))]
            below=False
            if table:
                # PDFKit may fuse cells from two rows into a long string. It is not running prose.
                after=[r[1] for r in lines[i+1:] if len(r)==3 and len(r[0])>70 and r[1]>y+.08
                       and (r[2]-r[1]>.013 or LABEL.match(r[0])) and len(re.findall(r'\d+%?',r[0]))<5]
                if sum(len(re.findall(r'\d+%',r[0]))>=3 for r in lines[:i])>=2:
                    below=True
            start=max(.025,y-.009 if table and y<.80 else max(before,default=.045)+.002)
            end=min(.98,min(after,default=.96)-.003)
            if below or (y-start<.065 and not table) or end-start<.13 or not start<y<end:
                start,end=0,1
        yield dict(page=page,label=label,caption=text[:180],line=i+1,band=[round(start,4),round(end,4)])


def extract(raw,url):
    parsed=json.loads(process(raw))
    texts=[]
    art=[]
    ocr=[]
    empty=[]
    seen=set()
    for page,p in enumerate(parsed['pages'],1):
        lines=p['lines']
        text='\n'.join(r[0].replace('\f',' ').strip() for r in lines).strip()
        if p['ocr']:ocr.append(page)
        if not text:empty.append(page)
        texts.append(text or '〔本页无可提取文字〕')
        for f in figures(lines,page):
            if f['label'] not in seen and len(art)<200:
                art.append(f)
                seen.add(f['label'])
    body='\f'.join(texts)
    check(0<len(texts)<=MAX_PAGES and len(empty)<len(texts) and len(body)<=350000,
          'PDF 无可读文本或超过 35 万字，未截断收录。')
    sites=web.projects(parsed['links']+re.findall(r'https://github\.com/[^\s<>)\]]+',body))
    origin=dict(reader='PDFKit',digest=hashlib.sha256(raw).hexdigest(),bytes=len(raw),
                pages=len(texts),figures=art,projects=sites,ocr=ocr,empty=empty)
    return dict(url=url,author=web.space(parsed['author'])[:150] or urlsplit(url).hostname,
                kind='论文',title=web.space(parsed['title'])[:250] or texts[0].splitlines()[0][:200],
                body=body,origin=origin,coverage='PDF 逐页提取' if empty or ocr else 'PDF 全文',
                locator=f'{len(texts)} 页 · {len(art)} 个图表索引')


def path(digest):
    check(re.fullmatch('[0-9a-f]{64}',digest),'PDF 指纹无效。')
    folder=lib.base()/'papers'
    dest=folder/(digest+'.pdf')
    check(not folder.is_symlink() and not dest.is_symlink(),'PDF 存储路径异常。')
    return dest


def verify(data,digest):
    check(data.startswith(b'%PDF-') and len(data)<=LIMIT and hashlib.sha256(data).hexdigest()==digest,
          '论文原件与快照不一致，请检查本地备份。')


@contextmanager
def attach(data,raw):
    if raw is None:
        yield
        return
    digest=data['origin']['digest']
    verify(raw,digest)
    dest=path(digest)
    new=not dest.exists()
    if new:native_host.atomic(dest,raw)
    else:verify(dest.read_bytes(),digest)
    try:yield
    except Exception:
        if new:dest.unlink(missing_ok=True)
        raise


def original(origin):
    digest=origin['digest']
    file=path(digest)
    check(file.is_file() and file.stat().st_size<=LIMIT,'原件缺失，请核对本地备份。')
    raw=file.read_bytes()
    verify(raw,digest)
    return raw


def layout(words,band):
    """Recover rows using token coordinates. Keep spanning labels in their visual position."""
    groups=[]
    for x,y,text in sorted(words,key=lambda w:w[1]):
        if not band[0]<=y<=band[1]:continue
        if not groups or y-groups[-1][0]>.004:
            groups.append((y,[]))
        groups[-1][1].append((x,text))
    lines=[]
    for y,cells in groups:
        if sum(len(t) for _,t in cells)>64 and sum(bool(re.match(r'^[\d.]+%?$',t)) for _,t in cells)<4:continue
        line=''
        for x,t in sorted(cells):
            line=line.ljust(max(len(line)+1,round((x-.09)*164)))+t
        lines.append(line)
    if sum(len(re.findall(r'\d+(?:\.\d+)?%?',s))>=2 for s in lines)<2:return ''
    return '\n'.join(lines)


def tables(origin,pages):
    pending=[f for f in origin['figures'] if f['page'] in pages and f['label'].startswith('表')]
    if not pending:return {}
    raw=original(origin)
    result={}
    for n in sorted({f['page'] for f in pending})[:5]:
        words=json.loads(process(raw,-n))
        for f in pending:
            if f['page']!=n:continue
            lo,hi=f['band']
            rows=layout(words,(lo,min(1,hi+.045)))
            if rows and len(rows)<4600:
                result.setdefault(n,[]).append(f['label']+' · 按原件坐标重排，跨列与合并行须核对原图\n'+rows)
    return result


def render(d):
    row=lib.read(d['id'])
    version,page=d['version'],d['page']
    check(type(version) is int and 1<=version<=len(row['versions']),'版本无效。')
    origin=row['versions'][version-1].get('origin',{})
    check(type(page) is int and 1<=page<=origin.get('pages',0),'无此原页。')
    raw=original(origin)
    return dict(image='data:image/jpeg;base64,'+base64.b64encode(process(raw,page)).decode('ascii'))
