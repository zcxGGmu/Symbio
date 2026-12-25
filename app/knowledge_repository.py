"""Pinned public GitHub source ZIPs. Read members in memory, never extract or run them."""
import base64
from contextlib import contextmanager
import hashlib
import html
from urllib.parse import unquote
import io
import re
import stat
import subprocess
import zipfile
import zlib

import knowledge as lib
import native_host
from desk import check, clean

LIMIT=128*1024*1024
ARCHIVE=re.compile(r'review/knowledge/repositories/[a-f0-9]{64}\.zip')
BLOCK=12000
ERRORS=(zipfile.BadZipFile,NotImplementedError,RuntimeError,EOFError,zlib.error,UnicodeDecodeError)


def path(digest):
    check(re.fullmatch('[0-9a-f]{64}',digest),'仓库指纹无效。')
    folder=lib.base()/'repositories'
    file=folder/(digest+'.zip')
    check(not folder.is_symlink() and not file.is_symlink(),'仓库目录异常。')
    return file


def verify(raw,digest):
    check(len(raw)<=LIMIT and raw.startswith(b'PK\x03\x04') and hashlib.sha256(raw).hexdigest()==digest,
          '仓库原件与快照不一致，请检查本地备份。')


def members(z,sha):
    check(re.fullmatch('[0-9a-f]{40}',sha) and z.comment==sha.encode(),'无法核对仓库提交，未采用此归档。')
    entries=z.infolist()
    check(entries and len(entries)<=50000 and sum(m.file_size for m in entries)<=1024**3,
          '仓库展开后超过 1 GiB 或条目超过 5 万，请另选版本。')
    prefix=entries[0].filename.split('/')[0]+'/'
    check(prefix.endswith('-'+sha+'/'),'仓库目录与提交不符。')
    files={}
    for item in entries:
        name=item.filename
        check(name==item.orig_filename and name.startswith(prefix) and '\\' not in name
              and not re.search(r'[\x00-\x1f\x7f]',name)
              and not any(p in ('','.','..') for p in name.rstrip('/').split('/'))
              and not item.flag_bits&1,'仓库含异常条目。')
        if item.is_dir():continue
        key=name[len(prefix):]
        check(key not in files and len(key)<=1500,'仓库文件名重复或过长。')
        files[key]=item
    check(files,'仓库未包含可保存的文件。')
    return sorted(files.items())


def is_link(item):
    return stat.S_ISLNK(item.external_attr>>16)


def describe(name,sha,meta,raw):
    digest=hashlib.sha256(raw).hexdigest()
    verify(raw,digest)
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            files=members(z,sha)
            check(z.testzip() is None,'仓库文件校验失败。')
            readme=''
            text=''
            truncated=False
            for key,item in files:
                if (re.fullmatch(r'(?:docs/|\.github/)?readme(?:\.[^/]+)?',key,re.I)
                        and item.file_size<=1500000 and not is_link(item)):
                    try:body=z.read(item).decode('utf-8-sig').strip()
                    except UnicodeDecodeError:continue
                    if body and '\0' not in body:
                        readme=key
                        truncated=len(body)>350000
                        text=body[:350000]
                        break
            if not text:text='仓库文件索引\n\n'+'\n\n'.join(k for k,_ in files[:150])
    except ERRORS as e:
        raise ValueError('无法校验 GitHub 仓库包，未保存。') from e
    license_id=(meta.get('license') or {}).get('spdx_id') or '未标明'
    if license_id=='NOASSERTION':license_id='需核对许可文件'
    origin=dict(sha=sha,license=license_id,language=meta.get('language') or '',path=readme,
                archive=digest,bytes=len(raw),files=len(files),
                truncated=truncated,submodules=any(k=='.gitmodules' for k,_ in files))
    return dict(url='https://github.com/'+name,title=meta['full_name'],kind='项目',author=meta['owner']['login'],
                locator=f"ZIP · {sha[:10]} · {len(files)} 个文件",body=text,coverage='仓库快照',
                origin=origin,raw=raw)


@contextmanager
def attach(data,raw):
    digest=data['origin']['archive']
    verify(raw,digest)
    dest=path(digest)
    new=not dest.exists()
    if new:native_host.atomic(dest,raw)
    else:verify(dest.read_bytes(),digest)
    try:yield
    except Exception:
        if new:dest.unlink(missing_ok=True)
        raise


@contextmanager
def open_archive(origin):
    digest=origin.get('archive','')
    check(digest,'此版本仅有项目说明，请先收录完整仓库。')
    dest=path(digest)
    check(dest.is_file() and dest.stat().st_size==origin['bytes']<=LIMIT,'仓库包缺失或大小变化，请检查本地备份。')
    try:
        with dest.open('rb') as src:
            h=hashlib.sha256()
            for block in iter(lambda:src.read(1024*1024),b''):h.update(block)
            check(h.hexdigest()==digest,'仓库原件校验失败。')
            src.seek(0)
            with zipfile.ZipFile(src) as z:
                yield z,members(z,origin['sha'])
    except ERRORS as e:
        raise ValueError('仓库原件损坏，请核对备份。') from e


def inventory(files,query='',skip=0,limit=80):
    q=lib.fold(clean(query,300)).split()
    check(type(skip) is int and 0<=skip<=len(files),'文件起点无效。')
    rows=[dict(file=n,path=k,bytes=m.file_size,link=is_link(m))
          for n,(k,m) in enumerate(files,1) if all(s in lib.fold(k) for s in q)]
    return dict(total=len(rows),items=rows[skip:skip+limit],
                nextSkip=skip+limit if skip+limit<len(rows) else None)


def image_data(raw):
    # Supplied only as <img> data, never injected as markup (including SVG).
    for signature,mime in ((b'\x89PNG\r\n\x1a\n','png'),(b'\xff\xd8\xff','jpeg'),(b'GIF8','gif'),
                           (b'BM','bmp'),(b'\0\0\1\0','x-icon')):
        if raw.startswith(signature):break
    else:
        if raw[:4]==b'RIFF' and raw[8:12]==b'WEBP':mime='webp'
        elif raw[4:12] in (b'ftypavif',b'ftypavis'):mime='avif'
        elif re.search(rb'<svg(?:\s|>)',raw[:4096],re.I):mime='svg+xml'
        else:return ''
    return 'data:image/'+mime+';base64,'+base64.b64encode(raw).decode()


def member(files,file):
    check(type(file) is int and 1<=file<=len(files),'仓库文件编号无效。')
    key,item=files[file-1]
    check(not is_link(item),'这是符号链接，未访问链接目标。')
    check(item.file_size<=5*1024*1024,'单文件预览上限为 5 MiB，原件仍保留在仓库中。')
    return key,item


def piece(bundle,file,part=1,images=False,*,whole=False):
    z,files=bundle
    check(type(part) is int and part>=1,'仓库文件分段无效。')
    key,item=member(files,file)
    raw=z.read(item)
    if images:
        image=image_data(raw) if re.search(r'\.(?:png|jpe?g|gif|bmp|ico|webp|avif|svg)$',key,re.I) else ''
        if image:return dict(path=key,image=image)
    try:text=raw.decode('utf-8-sig')
    except UnicodeDecodeError:raise ValueError('二进制或非 UTF-8 文件请在原始 ZIP 中查看。') from None
    check('\0' not in text,'请在原始 ZIP 中查看二进制文件。')
    if whole:return dict(path=key,text=text)
    count=max(1,(len(text)+BLOCK-1)//BLOCK)
    check(part<=count,'已到文件末尾。')
    offset=(part-1)*BLOCK
    return dict(path=key,text=text[offset:offset+BLOCK],locator=f'r{file}.{part}',file=file,part=part,
                parts=count,nextPart=part+1 if part<count else None)


def reading(bundle,origin,item):
    """Resolve a rendered excerpt against the verified snapshot, never an arbitrary local path."""
    files=bundle[1]
    file=item['file']
    key,_=member(files,file)
    directory=key.rpartition('/')[0]
    peers=[]
    for i,(k,_) in enumerate(files,1):
        if i!=file and k.rpartition('/')[0]==directory:
            peers.append((i,k.rpartition('/')[2][:100]))
            if len(peers)==12:break
    data=dict(file=file,path=key,sha=origin['sha'],files=len(files),readme=origin['path'],siblings=peers)
    quote=item.get('quote','')
    if not quote:return data
    text=piece(bundle,file,whole=True)['text']
    at=item.get('offset',-1)
    if at<0 or not text.startswith(quote,at):
        at=text.find(quote)
        if at<0 and '\r\n' in text:
            quote=quote.replace('\r\n','\n').replace('\n','\r\n')
            at=text.find(quote)
        if at<0 or text.find(quote,at+1)>=0:
            return dict(data,location='渲染选区，未能唯一匹配原文，请核对文件')
    end=at+len(quote)
    first=text.count('\n',0,at)+1
    return dict(data,lines=[first,first+quote.count('\n')],part=at//BLOCK+1,
                before=text[max(0,at-600):at],after='' if item.get('truncated') else text[end:end+600])


def cited(bundle,loc):
    m=re.fullmatch(r'r([1-9]\d{0,4})\.([1-9]\d{0,3})',loc)
    check(m,'请核对仓库文件定位。')
    return piece(bundle,int(m[1]),int(m[2]))


def artwork(d,v,origin):
    import knowledge_web as web
    from urllib.parse import urljoin
    if origin.get('reader')=='HTML':
        pictures=origin.get('illustrations')
        if pictures is None:
            # A legacy snapshot stored only text. Do not silently pair it with a revised article.
            fresh=web.original(v['url'])
            check(fresh['origin']['digest']==origin['digest'] and fresh['body']==v['body'],
                  '原站内容已变化，无法与旧版配图对应，请重新收录。')
            pictures=fresh['origin'].get('illustrations',[])
        if 'index' not in d:return dict(pictures=pictures)
        i=d['index']
        check(type(i) is int and 0<=i<len(pictures),'请重新选择网页配图。')
        url=pictures[i]['url']
    else:
        check(not origin.get('archive') and not origin.get('pages'),'请从当前章节打开图片。')
        src=d['src']
        check(isinstance(src,str) and 0<len(src)<=1500 and src in html.unescape(v['body']),
              '当前文章未引用这张配图。')
        base=v['url']
        if origin.get('sha') and base.startswith('https://github.com/'):
            base='https://raw.githubusercontent.com/'+base[19:]+'/'+origin['sha']+'/'+origin['path']
        url=urljoin(base,src)
    raw,_,_=web.request(web.public(url),limit=5*1024*1024)
    image=image_data(raw)
    check(image,'来源未返回支持的图片。')
    return dict(image=image)


def action(d):
    row=lib.read(d['id'])
    n=d['version']
    check(type(n) is int and 1<=n<=len(row['versions']),'请选择仓库版本。')
    origin=row['versions'][n-1].get('origin',{})
    if d['op']=='knowledgeArtwork':
        check(not row.get('trashed') and row['state'] not in ('已忽略','已撤回'),'此材料已停用。')
        return artwork(d,row['versions'][n-1],origin)
    with open_archive(origin) as bundle:
        if d['op']=='knowledgeRepoIndex':
            # Keep file numbers identical to the DSH inventory and report locators.
            z,files=bundle
            return dict(paths=[k for k,_ in files],dirs=[m.filename.split('/',1)[1].rstrip('/')
                        for m in z.infolist() if m.is_dir() and m.filename.count('/')>1])
        if d['op']=='knowledgeRepoChapter':
            return piece(bundle,d['file'],images=True,whole=True)
        if d['op']=='knowledgeRepoImages':
            ids=d['files']
            check(isinstance(ids,list) and 1<=len(ids)<=8,'一次最多读取 8 张图。')
            z,files=bundle
            images={}
            for file in ids:
                check(type(file) is int and 1<=file<=len(files),'仓库配图编号无效。')
                _,item=files[file-1]
                if is_link(item) or item.file_size>5*1024*1024:continue
                data=image_data(z.read(item))
                if data:images[str(file)]=data
            return dict(images=images)
        if d['op']=='knowledgeRepoExternal':
            # Only a reader click can request external artwork. Reuse the public, no-cookie adapter.
            import knowledge_web as web
            url=web.public(d['url'])
            source=piece(bundle,d['file'],whole=True)
            check(unquote(url) in unquote(html.unescape(source['text'])),'这篇文档没有引用该图片。')
            raw,kind,_=web.request(url,limit=5*1024*1024)
            image=image_data(raw)
            check(image and kind.lower().startswith('image/'),'外链未返回支持的图片。')
            return dict(image=image)
        if d['op']=='knowledgeRepoFiles':
            return inventory(bundle[1],d.get('query',''),d.get('skip',0))
        if d['op']=='knowledgeRepoFile':
            return piece(bundle,d['file'],d.get('part',1),images=True)
        check(d['op']=='knowledgeRepoReveal','未知的仓库操作。')
        try:result=subprocess.run(['/usr/bin/open','-R',str(path(origin['archive']))],timeout=10)
        except subprocess.TimeoutExpired:raise ValueError('访达响应超时。') from None
        check(result.returncode==0,'未能在访达中定位仓库包。')
        return dict(status='已在访达中显示原始 ZIP')
