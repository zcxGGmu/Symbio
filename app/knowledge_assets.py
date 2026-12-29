"""Offline illustrations. Immutable sources, version-specific bindings, shared local bytes."""
import base64
from contextlib import contextmanager
import hashlib
import html
from html.parser import HTMLParser
import json
import re
import threading
import time
from urllib.parse import unquote, urlsplit

import desk
from desk import check
import knowledge as lib
import knowledge_repository as repo
import knowledge_web as web
import native_host


LIMIT=repo.IMAGE_LIMIT
ARCHIVE=re.compile(r'review/knowledge/artwork/[0-9a-f]{64}\.(?:img|json)')
DOC=re.compile(r'(?:\.(?:md|markdown|mdown|mkd|mdx)|(?:^|/)readme)$',re.I)
ERRORS=(ValueError,OSError,KeyError,TypeError,IndexError,AttributeError)
LOCK=threading.Lock()
FLIGHTS={}
RETRY={}
JOBS={}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def active(row):
    return not row.get('trashed') and row['state'] not in ('已忽略','已撤回')


def identity(uid,n,v):
    source=[uid,n,v['url'],v['body'],v.get('origin')]
    return sha(json.dumps(source,sort_keys=True,ensure_ascii=False).encode())


def path(key,ext):
    folder=lib.base()/'artwork'
    check(re.fullmatch('[0-9a-f]{64}',key) and not folder.is_symlink(),'配图存储位置无效。')
    dest=folder/(key+ext)
    check(not dest.is_symlink(),'配图文件不能使用符号链接。')
    return dest


def validate(index,key):
    check(index['source']==key and isinstance(index['items'],dict),'配图索引与版本不符。')
    for url,entry in index['items'].items():
        check(web.public(url)==url and re.fullmatch('[0-9a-f]{64}',entry['digest'])
              and isinstance(entry['at'],str),'配图索引无效。')
    for pic in index.get('pictures',[]):
        valid=re.fullmatch('[0-9a-f]{64}',pic['inline']) if 'inline' in pic else web.public(pic['url'])==pic['url']
        check(valid and isinstance(pic['alt'],str)
              and type(pic['unit']) is int and pic['unit']>0,'配图定位无效。')
    return index


def verify(raw,digest):
    check(len(raw)<=LIMIT and sha(raw)==digest and repo.image_type(raw),'本地配图校验未通过。')


def store(digest,raw):
    dest=path(digest,'.img')
    if not dest.exists() or dest.stat().st_size!=len(raw) or sha(dest.read_bytes())!=digest:
        native_host.atomic(dest,raw)


@contextmanager
def attach(data,raw):
    needed={p['inline'] for p in data['origin']['illustrations'] if 'inline' in p}
    check(needed==set(raw or {}),'内嵌配图与正文不符。')
    for digest in needed:
        verify(raw[digest],digest)
        store(digest,raw[digest])
    yield


class Images(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links=[]
        self.skip=[]

    def handle_starttag(self,tag,attrs):
        if tag in ('pre','code','script','style','template','noscript'):
            self.skip.append(tag)
        if self.skip or tag!='img':return
        a=dict(attrs)
        if any(re.fullmatch(r'0*[012](?:px)?',a.get(n) or '') for n in ('width','height')):return
        src=web.image_source(a)
        if src:self.links.append(src)

    def handle_endtag(self,tag):
        if self.skip and self.skip[-1]==tag:self.skip.pop()


def references(text):
    """Only image syntax. Do not follow hyperlinks, sample code or scripts."""
    lines=[]
    fence=''
    for line in text.splitlines():
        s=line.lstrip(' >\t')
        if fence:
            if s.startswith(fence) and not s.rstrip().strip(fence[0]):fence=''
            continue
        match=re.match(r'(`{3,}|~{3,})',s)
        if match:fence=match[1]
        elif not line.startswith(('    ','\t')):lines.append(line)
    text=re.sub(r'<!--.*?-->|<(script|pre|code|style|template|noscript)\b[^>]*>.*?</\1\s*>','', '\n'.join(lines),flags=re.S|re.I)
    text=re.sub(r'(?<!`)(`+)[^`\n]*?\1(?!`)','',text)
    parser=Images()
    parser.feed(text)
    yield from parser.links
    def label(s):
        return ' '.join(s.split()).casefold()
    refs={label(m[1]):m[2] or m[3] for m in re.finditer(
        r'(?m)^ {0,3}\[([^\]\n]+)\]:\s*(?:<([^>\n]+)>|(\S+))',text)}
    syntax=r'(?<!\\)!\[((?:\\.|[^\]\\\n])*)\](?:\(\s*(?:<([^>\n]+)>|((?:\\.|[^()\\\s]|\([^()\s]*\))+))|\[([^\]\n]*)\])?'
    for m in re.finditer(syntax,text):
        link=m[2] or m[3] or refs.get(label(m[4] or m[1]))
        if link:yield html.unescape(re.sub(r'\\([()[\]<>])',r'\1',link))


def target(v,src,files=None):
    """Pin GitHub paths to the saved commit. ZIP-local paths never need a request."""
    o=v.get('origin',{})
    base=v['url']
    name=web.project(base) if o.get('sha') else ''
    if name:
        raw='https://raw.githubusercontent.com/'+name+'/'+o['sha']+'/'
        if not urlsplit(src).scheme and not src.startswith('//'):
            if files is not None:return ''
            base=raw+(o.get('path','') if not src.startswith('/') else '')
            src=src.lstrip('/')
        else:
            url=web.image_url(base,src)
            match=re.fullmatch(r'https://(?:github\.com/([^/]+/[^/]+)/(?:blob|raw)|raw\.githubusercontent\.com/([^/]+/[^/]+))/([^/]+)/(.+)',url)
            if match:
                project=match[1] or match[2]
                ref,member=match[3],match[4].split('?')[0]
                if project.lower()==name.lower() and ref in ('main','master','HEAD',o['sha'],o.get('ref')):
                    if files is not None and unquote(member) in files:return ''
                    return web.public(raw+member)
                return web.public('https://raw.githubusercontent.com/'+project+'/'+ref+'/'+member)
    return web.image_url(base,src)


def links(v,text,files=None):
    for src in references(text):
        if src.startswith('data:'):continue
        try:url=target(v,src,files)
        except ValueError:continue
        if url:yield url


@contextmanager
def single(key):
    # The reader and the background job can request the same image at once.
    token=(lib.base(),key)
    with LOCK:
        pair=FLIGHTS.setdefault(token,[threading.Lock(),0])
        pair[1]+=1
    try:
        with pair[0]:yield token
    finally:
        with LOCK:
            pair[1]-=1
            if not pair[1]:FLIGHTS.pop(token)


def download(token,fn):
    # Coalesce failures as well as successes. Never persist temporary network errors.
    with LOCK:
        if RETRY.get(token,0)>time.monotonic():raise ValueError('来源暂不可用，稍后将重试。')
    try:return fn()
    except ERRORS:
        with LOCK:
            if len(RETRY)>=2048:RETRY.clear()
            RETRY[token]=time.monotonic()+60
        raise


def request_image(url):
    try:return web.request(url,limit=LIMIT)[:2]
    except ValueError:
        # The raw CDN can fail even when GitHub still serves the same ref.
        match=re.fullmatch(r'https://raw\.githubusercontent\.com/([\w.-]+/[\w.-]+)/([a-f0-9]{40}|main|master|HEAD)/([^?#]+)',url)
        if not match:raise
        project,ref,member=match.groups()
        api='https://api.github.com/repos/'+project
        result=json.loads(web.request(api+'/contents/'+member+'?ref='+ref,limit=2*1024*1024)[0])
        digest=result['sha']
        check(result['type']=='file' and result['path']==unquote(member) and result['size']<=LIMIT
              and re.fullmatch('[a-f0-9]{40}',digest),'GitHub 未返回对应版本的配图。')
        if result.get('encoding')=='none':
            result=json.loads(web.request(api+'/git/blobs/'+digest,limit=LIMIT*2)[0])
        check(result['encoding']=='base64','GitHub 配图格式无效。')
        raw=base64.b64decode(result['content'])
        check(len(raw)==result['size'] and hashlib.sha1(b'blob %d\0'%len(raw)+raw).hexdigest()==digest,
              'GitHub 配图校验失败。')
        return raw,'application/octet-stream'


class Snapshot:
    def __init__(self,row,n):
        check(active(row),'此材料已停用。')
        self.uid=row['id']
        self.n=n
        self.v=row['versions'][n-1]
        self.origin=self.v.get('origin',{})
        self.key=identity(self.uid,n,self.v)

    def index(self):
        p=path(self.key,'.json')
        if not p.exists():return dict(source=self.key,items={})
        check(p.stat().st_size<=1900000,'配图索引过大。')
        index=json.loads(p.read_bytes())
        check(index['source']==self.key and isinstance(index['items'],dict),'配图索引与版本不符。')
        return index

    def current(self):
        row=lib.read(self.uid)
        check(active(row) and identity(self.uid,self.n,row['versions'][self.n-1])==self.key,
              '原材料已停用或发生变化。')

    def pictures(self):
        previous=self.origin.get('illustrations')
        if previous is not None and (self.origin.get('artworkVersion') or len(previous) not in (0,32)):
            return previous
        with single(self.key) as token:
            old=self.index()
            if 'pictures' in old:return validate(old,self.key)['pictures']
            def recover():
                self.current()
                fresh=web.original(web.public(self.v['url']))
                check(fresh['origin']['digest']==self.origin['digest'] and fresh['body']==self.v['body'],
                      '原站内容已变化，无法与旧版配图对应。')
                return fresh
            try:fresh=download(token,recover)
            except ERRORS:
                if previous:return previous
                raise
            with lib.writing():
                self.current()
                with attach(fresh,fresh.get('raw')):
                    index=self.index()
                    # Earlier readers stopped after 32 images. Keep their stable positions.
                    known={p['url'] for p in previous or []}
                    extra=[p for p in fresh['origin']['illustrations'] if p.get('url') not in known]
                    index.setdefault('pictures',(previous or [])+extra)
                lib.write(path(self.key,'.json'),index)
                return index['pictures']

    def image(self,url):
        url=web.image_url('',url)
        with single((self.key,url)) as token:
            saved=self.index()['items'].get(url)
            if saved:
                p=path(saved['digest'],'.img')
                if p.is_file() and p.stat().st_size<=LIMIT:
                    raw=p.read_bytes()
                    if sha(raw)==saved['digest'] and repo.image_type(raw):return raw
            def fetch():
                self.current()
                raw,kind=request_image(url)
                check(kind.split(';')[0].strip() not in ('text/html','application/xhtml+xml')
                      and len(raw)<=LIMIT and repo.image_type(raw),'来源未返回支持的图片。')
                check(not saved or saved['digest']==sha(raw),'图片已变化，不能替换旧版原图。')
                return raw
            raw=download(token,fetch)
            digest=sha(raw)
            with lib.writing():
                self.current()
                index=self.index()
                entry=index['items'].get(url)
                check(not entry or entry['digest']==digest,'原图已有其他版本。')
                store(digest,raw)
                if not entry:
                    index['items'][url]=dict(digest=digest,at=lib.now())
                    lib.write(path(self.key,'.json'),index)
            return raw

    def local_image(self,i):
        # Never reconstruct the image list or refetch a URL when replaying a report.
        pics=self.origin.get('illustrations') or []
        check(self.origin.get('reader')=='HTML' and type(i) is int and 0<=i<len(pics),
              '此版本没有对应的网页配图，请回原文核对。')
        try:
            pic=pics[i]
            digest=pic['inline'] if 'inline' in pic else self.index()['items'][pic['url']]['digest']
            dest=path(digest,'.img')
            check(dest.is_file() and dest.stat().st_size<=LIMIT,'本地配图不可用。')
            raw=dest.read_bytes()
            verify(raw,digest)
            return raw
        except ERRORS:
            raise ValueError(f'原图 {i+1} 未存档或校验失败，请回原文核对。') from None

    def article(self,d):
        if d.get('localOnly'):
            return dict(image=repo.image_data(self.local_image(d.get('index'))))
        if self.origin.get('reader')=='HTML':
            pics=self.pictures()
            if 'index' not in d:return dict(pictures=pics)
            i=d['index']
            check(type(i) is int and 0<=i<len(pics),'请重新选择网页配图。')
            if 'inline' in pics[i]:
                digest=pics[i]['inline']
                dest=path(digest,'.img')
                check(dest.is_file() and dest.stat().st_size<=LIMIT,'内嵌配图缺失，请核对备份。')
                raw=dest.read_bytes()
                verify(raw,digest)
                return dict(image=repo.image_data(raw))
            url=pics[i]['url']
        else:
            check(not self.origin.get('archive') and not self.origin.get('pages'),'请从当前章节打开图片。')
            check(isinstance(d['src'],str) and 0<len(d['src'])<=1500,'配图地址无效。')
            url=target(self.v,d['src'])
            check(url and url in links(self.v,self.v['body']),'当前文章未引用这张配图。')
        return dict(image=repo.image_data(self.image(url)),url=url)

    def chapter(self,d,bundle):
        doc=repo.piece(bundle,d['file'],whole=True)
        files={k for k,_ in bundle[1]}
        url=target(self.v,d['url'],files)
        check(DOC.search(doc['path']) and url and url in links(self.v,doc['text'],files),'这篇文档没有引用该图片。')
        return dict(image=repo.image_data(self.image(url)),url=url)

    def sources(self):
        if self.origin.get('reader')=='HTML':
            for pic in self.pictures():
                if 'url' in pic:yield pic['url']
        elif self.origin.get('archive'):
            with repo.open_archive(self.origin) as (z,members):
                files={k for k,_ in members}
                for name,item in members:
                    if not DOC.search(name) or repo.is_link(item) or item.file_size>5*1024*1024:continue
                    try:text=z.read(item).decode('utf-8-sig')
                    except UnicodeDecodeError:continue
                    yield from links(self.v,text,files)
        elif self.origin.get('sha'):
            yield from links(self.v,self.v['body'])


def backfill(uid,progress):
    row=lib.read(uid)
    if not active(row):return
    for n,v in enumerate(row['versions'],1):
        origin=v.get('origin',{})
        if not (origin.get('sha') or origin.get('reader')=='HTML'):continue
        snapshot=Snapshot(row,n)
        try:urls=dict.fromkeys(snapshot.sources())
        except ERRORS:
            progress['skipped']+=1
            continue
        progress['total']+=len(urls)
        for url in urls:
            try:snapshot.image(url)
            except ERRORS:progress['missing']+=1
            else:progress['saved']+=1


def records():
    return [p.stem for p in lib.base().glob('*.json') if re.fullmatch('[0-9a-f]{16}',p.stem)]


def stats():
    return dict(total=0,saved=0,missing=0,skipped=0)


def worker(root,practice):
    desk.ZONE.practice=practice
    with LOCK:job=JOBS[root]
    while True:
        with LOCK:
            if not job['queue'] or root!=lib.base():
                job['running']=False
                return
            uid=job['queue'].pop()
        try:backfill(uid,job['stats'])
        except ERRORS:job['stats']['skipped']+=1


def schedule(uid=None):
    """Enter the workbench to repair old sources. Prioritize newly approved captures."""
    root=lib.base()
    with LOCK:
        if not uid:
            ids=records()
            job=JOBS.setdefault(root,dict(queue=[],running=False,stats=stats()))
            if not ids:return
        else:
            job=JOBS.get(root)
            if not job:return
            ids=[uid]
        if not job['running']:job['stats']=stats()
        pending=set(job['queue'])
        job['queue'].extend(i for i in ids if i not in pending)
        if job['running']:return
        job['running']=True
        threading.Thread(target=worker,args=(root,getattr(desk.ZONE,'practice',False)),
                         name='knowledge-artwork',daemon=True).start()


def status():
    with LOCK:
        job=JOBS.get(lib.base())
        return dict(job['stats'],running=job['running']) if job else {}
