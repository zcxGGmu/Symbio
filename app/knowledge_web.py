"""Public research adapters. Search hits are leads only, never primary evidence."""
import base64
import hashlib
from html.parser import HTMLParser
import json
import re
import subprocess
from urllib.parse import quote, unquote, unquote_to_bytes, urlencode, urlsplit, urljoin
import xml.etree.ElementTree as ET

import knowledge as lib
import news_sources
from desk import check, clean

WEB_LIMIT=5_000_000
ENGINES={'web':'Exa · 全网','papers':'arXiv · 论文','code':'GitHub · 公开仓库'}
PROJECT=re.compile(r'https://github\.com/([a-zA-Z0-9-]{1,39})/([a-zA-Z0-9_.-]{1,100})(?=[/?#\s]|$)')


# Reject common credentials and local identifiers before an unattended lookup.
PRIVATE=re.compile(
    r'(?:^|[?&;\s])(?:[\w-]+[-_])?(?:token|key|api[-_]?key|access[-_]?key|secret|password|passwd|'
    r'authorization|auth|signature|sig|session(?:id)?|(?:access|auth|refresh|id)token|clientsecret|credential|jwt|ticket|passcode)\s*[:=]|'
    r'\bbearer\s+[\w.-]{10,}|\b(?:sk-|ghp_|github_pat_)[\w-]{16,}|'
    r'[\w.+-]+@[\w-]+\.[\w.-]+|file://|(?:^|[\s?=&])/(?:Users|Volumes|private/var|home)/',
    re.I)


def keywords(value):
    query=clean(value,180)
    check(query and not re.search(r'[\x00-\x1f\x7f]',query),'请指定公开关键词。')
    check(not PRIVATE.search(unquote(query)),'检索词疑似包含私人信息，请改用公开关键词。')
    return query


def public(url):
    url=lib.address(clean(url,1500))
    check(not PRIVATE.search(unquote(url)),'来源疑似含凭据或私人信息，请改用公开链接。')
    check(not re.search(r'/(?:\.{1,2}|%2e(?:%2e)?)(?:/|$)',urlsplit(url).path,re.I),'不支持相对路径。')
    check(url and url.isascii() and not re.search(r'["\x27{}#\x60]',url),
          '请使用公开 HTTPS 地址，非英文路径请使用 URL 编码。')
    return url


def request(url,limit=WEB_LIMIT,post=None):
    """Pin DNS at every hop. No cookies, credentials, proxy variables or config files."""
    for _ in range(4):
        url=public(url)
        host=urlsplit(url).hostname
        ips=news_sources.addresses(host)
        args=['/usr/bin/curl','-q','--globoff','--proto','=https','--noproxy','*',
              '--connect-to',host+':443:'+ips[0]+':443','-sS','--connect-timeout','10',
              '--max-time','55','--max-filesize',str(limit),'-A','SymbioResearch/1.0',
              '--write-out','\n%{http_code}\n%{redirect_url}\n%{content_type}']
        if post is not None:
            args+=['-H','Content-Type: application/json','-H','Accept: application/json, text/event-stream','--data-binary','@-']
        try:
            with news_sources.GATE:
                res=subprocess.run(args+['--url',url],input=post,capture_output=True,timeout=59)
        except subprocess.TimeoutExpired:
            raise ValueError('来源访问超时，请稍后重试。') from None
        check(res.returncode!=63,'原始材料超过下载上限，未收录。')
        check(not res.returncode,'无法取得原始材料，请检查网络和证书。')
        data,code,redirect,kind=res.stdout.rsplit(b'\n',3)
        check(len(data)<=limit,'来源文件过大。')
        if code in (b'301',b'302',b'303',b'307',b'308') and post is None:
            target=public(redirect.decode())
            check(urlsplit(target).hostname==host,'来源跳转到其他域名，请另行确认地址 '+target[:145])
            url=target
            continue
        if code in (b'403',b'429'):
            raise ValueError(host+' 拒绝访问或已限流。请稍后重试，或改用公开原始链接。')
        check(code==b'200',host+' 返回 HTTP '+code.decode()+'。未获取原文。')
        return data,kind.decode().lower(),url
    raise ValueError('地址多次跳转，未取得原文。')


def web_search(query):
    body=dict(jsonrpc='2.0',id=1,method='tools/call',params=dict(name='web_search_exa',
              arguments=dict(query=query,numResults=8)))
    raw=request('https://mcp.exa.ai/mcp',post=json.dumps(body).encode())[0].decode()
    packet=next((s[5:] for s in raw.splitlines() if s.startswith('data:') and '"result"' in s),raw)
    result=json.loads(packet).get('result',{})
    check(not result.get('isError'),'全网搜索暂时不可用，可能已限流。可使用论文检索或指定原始链接。')
    for part in result.get('content',[]):
        for hit in re.split(r'\n---\s*\n',part.get('text','')):
            match=re.match(r'Title: (.*?)\nURL: (\S+)\s*\n(?:Published: ([^\n]*))?',hit.strip())
            if match:
                title,url,date=match.groups()
                yield title,url,(date or '')[:10],hit.partition('Highlights:\n')[2]


def search(query,engine):
    if engine=='web':
        results=web_search(query)
    elif engine=='papers':
        url='https://export.arxiv.org/api/query?'+urlencode(dict(search_query='all:'+query,
              max_results=10,sortBy='relevance'))
        data=request(url)[0]
        check(b'<!ENTITY' not in data,'论文索引含无效声明。')
        try:root=ET.fromstring(data)
        except ET.ParseError:raise ValueError('论文检索暂时不可用。') from None
        results=((r.findtext('{*}title'),r.findtext('{*}id').replace('http://arxiv.org/','https://arxiv.org/'),
                  r.findtext('{*}published','')[:10],r.findtext('{*}summary','')) for r in root.findall('{*}entry'))
    else:
        check(engine=='code','未知搜索范围。')
        url='https://api.github.com/search/repositories?'+urlencode(dict(q=query,per_page=8))
        results=((r['full_name'],r['html_url'],r['pushed_at'][:10],r['description'] or '')
                 for r in json.loads(request(url)[0])['items'] if r.get('private') is False)
    hits={}
    for title,url,date,text in results:
        try:url=public(url)
        except ValueError:continue
        hits[url]=dict(title=space(title)[:240],url=url,date=date,snippet=space(text)[:310])
    check(hits,'未找到公开候选。可换关键词、检索范围或指定原始链接。')
    return list(hits.values())[:10]


def space(s):
    return ' '.join(s.split())


def projects(links):
    found={}
    for s in links:
        m=PROJECT.match(s)
        if m:
            name=m[1]+'/'+m[2].rstrip('.').removesuffix('.git')
            if name.endswith('/') or m[1].lower() in ('topics','orgs','features','marketplace','settings'):continue
            found.setdefault(name.lower(),'https://github.com/'+name)
    return list(found.values())[:16]


def image_source(attrs):
    # Prefer the original over a placeholder. For responsive sets use the largest candidate.
    for name in ('data-original','data-lazy-src','data-src','data-original-src'):
        if attrs.get(name) and not attrs[name].startswith('data:'):return attrs[name]
    choices=[]
    for item in (attrs.get('data-srcset') or attrs.get('srcset') or '').split(','):
        parts=item.split()
        if len(parts)==2 and re.fullmatch(r'[0-9]+(?:\.[0-9]+)?[wx]',parts[1]):
            choices.append((float(parts[1][:-1]),parts[0]))
    if choices:return max(choices)[1]
    return attrs.get('src') or (attrs.get('srcset') or '').split(',')[0].strip()


def image_url(base,src):
    url=public(quote(urljoin(base,src.strip()),safe=":/?&=%+@!$()*,-._~;#"))
    check(urlsplit(url).hostname not in ('api.visitorbadge.io','visitor-badge.laobi.icu','hits.seeyoufarm.com',
                                        'komarev.com','visitor-badge.glitch.me'),'跳过访问计数器。')
    return url


class Article(HTMLParser):
    blocks=set('p h1 h2 h3 h4 blockquote pre figcaption li tr'.split())
    omit=set('script style noscript nav aside footer form svg button iframe template dialog'.split())
    void=set('area base br col embed hr img input link meta param source track wbr'.split())

    def __init__(self):
        super().__init__()
        self.stack=[]
        self.rows=[]
        self.meta={}
        self.title=''
        self.buf=[]
        self.links=[]
        self.pictures=[]
        self.source=''
        self.embedded={}
        self.svg=None

    def parse(self,markup):
        self.markup=markup
        self.starts=[0]+[m.end() for m in re.finditer(r'\n',markup)]
        self.feed(markup)
        self.close()

    def markup_offset(self):
        line,col=self.getpos()
        return self.starts[line-1]+col

    def picture(self,src,alt):
        level=2 if any(t=='article' for t,_ in self.stack) else int(any(t=='main' for t,_ in self.stack))
        if isinstance(src,bytes):
            import knowledge_repository as repo
            if not repo.image_type(src):return
            digest=hashlib.sha256(src).hexdigest()
            self.embedded[digest]=src
            src='inline:'+digest
        self.pictures.append((level,len(self.rows),src,space(alt or '')[:140]))

    def flush(self):
        if not self.buf:return
        tags={t for t,_ in self.stack}
        text=space(''.join(self.buf))
        self.buf=[]
        if 'title' in tags:self.title=text
        elif text and tags & self.blocks:
            level=2 if 'article' in tags else int('main' in tags)
            self.rows.append((level,text))

    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        hidden=bool(self.stack and self.stack[-1][1]) or 'hidden' in a or a.get('aria-hidden')=='true'
        if tag=='svg' and not hidden and hasattr(self,'markup') and self.svg is None:
            # Preserve the original XML (including viewBox case). Never put it into the live DOM.
            if not any(re.fullmatch(r'(?:[0-9]|[12][0-9]|3[0-2])(?:px)?',a.get(k) or '') for k in ('width','height')):
                self.svg=(len(self.stack),self.markup_offset(),a.get('aria-label') or '内嵌图示')
        hidden=hidden or tag in self.omit
        if not hidden:
            if tag=='meta':self.meta[a.get('property') or a.get('name')]=a.get('content') or ''
            if tag=='a':self.links.append(a.get('href') or '')
            if tag=='picture':self.source=''
            if tag=='source' and any(t=='picture' for t,_ in self.stack) and not self.source:
                self.source=image_source(a)
            if tag=='img':
                src=image_source(a)
                if (not src or src.startswith('data:')) and any(t=='picture' for t,_ in self.stack):
                    src=self.source
                tiny=any(re.fullmatch(r'0*[012](?:px)?',a.get(n) or '') for n in ('width','height'))
                if src and not tiny:
                    if src.startswith('data:'):
                        meta,_,payload=src.partition(',')
                        if meta.startswith('data:image/'):
                            try:raw=base64.b64decode(payload) if meta.endswith(';base64') else unquote_to_bytes(payload)
                            except ValueError:raw=b''
                            self.picture(raw,a.get('alt'))
                    else:self.picture(src,a.get('alt'))
            if tag in ('br','td','th'):self.buf.append(' ')
        if tag in self.void:return
        if tag in self.blocks or tag=='title':self.flush()
        check(len(self.stack)<300,'网页嵌套过深。')
        self.stack.append((tag,hidden))

    def handle_endtag(self,tag):
        if tag in self.void:return
        for n in range(len(self.stack)-1,-1,-1):
            if self.stack[n][0]==tag:
                if tag=='svg' and self.svg and self.svg[0]==n:
                    _,start,label=self.svg
                    self.svg=None
                    svg=self.markup[start:self.markup_offset()]
                    if svg.endswith('/>'):svg=svg[:-2]+'>'
                    if 'xmlns=' not in svg.partition('>')[0]:
                        svg=svg.replace('<svg','<svg xmlns="http://www.w3.org/2000/svg"',1)
                    self.picture((svg+'</svg>').encode(),label)
                if tag in self.blocks or tag=='title':self.flush()
                del self.stack[n:]
                break

    def handle_data(self,data):
        if self.stack and not self.stack[-1][1]:self.buf.append(data)

    def extract(self):
        for level in (2,1,0):
            lines=[s for i,s in self.rows if i>=level]
            if not level:
                titles={self.meta.get('og:title'),self.title}
                first=next((i for i,s in enumerate(lines) if s in titles),None)
                if first is not None:lines=lines[first+1:]
            for i,s in enumerate(lines):
                if i>1 and re.match(r'^(?:subscribe to our newsletter|our latest updates delivered|订阅我们的|相关阅读$)',s,re.I):
                    lines=lines[:i]
                    break
            text='\n\n'.join(s for i,s in enumerate(lines) if not i or s!=lines[i-1])
            if len(text)>=250 and len(lines)>=2:break
        check(len(text)>=250 and len(lines)>=2 and not re.search(
            r'captcha|verify you are human|access denied|just a moment|安全验证|登录后阅读',self.title+' '+text[:250],re.I),
            '未找到可信的静态文章正文，可能需要登录、脚本或人工验证。请更换公开原始来源。')
        self.level=level
        return text

    def illustrations(self,url,body):
        # Preserve citation numbering: images are metadata, not synthetic paragraphs.
        units={s:i for i,s in enumerate(body.split('\n\n'),1)}
        pictures=[]
        seen=set()
        for level,index,src,alt in self.pictures:
            if level<self.level:continue
            if src.startswith('inline:') and src[7:] in self.embedded:target=src
            else:
                try:target=image_url(url,src)
                except ValueError:continue
            unit=next((units[s] for _,s in self.rows[index:index+8] if s in units),None)
            after=not unit
            if after:unit=next((units[s] for _,s in reversed(self.rows[max(0,index-8):index]) if s in units),None)
            if unit and (unit,target,after) not in seen:
                ref=dict(inline=target[7:]) if target.startswith('inline:') else dict(url=target)
                if after:ref['after']=True
                pictures.append(dict(ref,alt=alt,unit=unit))
                seen.add((unit,target,after))
        return pictures


def project(url):
    if re.fullmatch(r'https://github\.com/[^/]+/[^/]+/?',url):
        links=projects([url])
        if links:return links[0][19:]
    return ''


def repository(name,readme_only=False,ref='HEAD'):
    import knowledge_repository as repo
    check(re.fullmatch(r'[a-zA-Z0-9-]{1,39}/[a-zA-Z0-9_.-]{1,100}',name) and
          re.fullmatch(r'[a-zA-Z0-9_][a-zA-Z0-9_./-]{0,149}',ref) and '..' not in ref,
          '请核对 GitHub 仓库或提交标识。')
    api='https://api.github.com/repos/'+name
    meta=json.loads(request(api)[0])
    check(meta.get('private') is False and meta['full_name'].lower()==name.lower(),'无法确认公开项目身份。')
    sha=json.loads(request(api+'/commits/'+quote(ref,safe=''))[0])['sha']
    check(re.fullmatch('[0-9a-f]{40}',sha),'无法核对提交版本。')
    if not readme_only:
        raw=request('https://codeload.github.com/'+name+'/zip/'+sha,limit=repo.LIMIT)[0]
        return repo.describe(name,sha,meta,raw)
    readme=json.loads(request(api+'/readme?ref='+sha)[0])
    check(readme['encoding']=='base64','无法取得此版本 README。')
    text=base64.b64decode(readme['content']).decode('utf8').strip()
    check(text,'项目说明为空。')
    license_id=(meta.get('license') or {}).get('spdx_id') or '未标明'
    if license_id=='NOASSERTION':license_id='需核对许可文件'
    return dict(url='https://github.com/'+name,title=meta['full_name'],kind='项目',author=meta['owner']['login'],
                locator='README · '+sha[:10]+' · '+license_id,body=text,coverage='项目说明',
                origin=dict(sha=sha,license=license_id,language=meta.get('language') or '',
                            path=readme['path'],digest=hashlib.sha256(text.encode()).hexdigest()))


def original(url,*,readme_only=False,ref='HEAD'):
    import knowledge_pdf as pdf
    name=project(url)
    if name:
        if readme_only or ref!='HEAD':return repository(name,readme_only,ref)
        return repository(name)
    check(urlsplit(url).hostname not in ('github.com','www.github.com'),
          '保存 GitHub 仓库请用 https://github.com/作者/仓库 根地址，指定版本用 ref。')
    is_pdf=urlsplit(url).path.lower().endswith('.pdf') or lib.canonical(url)[0].startswith('arxiv:')
    data,mime,final=request(url,limit=pdf.LIMIT if is_pdf else WEB_LIMIT)
    if data.startswith(b'%PDF-'):
        return dict(pdf.extract(data,final),raw=data)
    check(not is_pdf,'原始地址未返回 PDF，不能以摘要或登录页替代。')
    check(mime.split(';')[0] in ('text/html','application/xhtml+xml'),'此链接未返回 HTML 正文。')
    coding=re.search(r'charset=["\']?([\w-]+)',mime+' '+data[:1500].decode('ascii','ignore').lower())
    charset=coding[1] if coding else 'utf-8'
    check(charset in ('utf-8','utf8','gb2312','gbk','gb18030','big5','iso-8859-1','windows-1252'),'网页编码暂不支持。')
    article=Article()
    article.parse(data.decode(charset))
    body=article.extract()
    meta=article.meta
    host=urlsplit(final).hostname
    pictures=article.illustrations(final,body)
    embedded={pic['inline']:article.embedded[pic['inline']] for pic in pictures if 'inline' in pic}
    return dict(url=final,**({'raw':embedded} if embedded else {}),title=space(meta.get('og:title') or article.title or body.splitlines()[0])[:250],
                author=host,kind='文章',coverage='网页正文',body=body,
                locator=(meta.get('article:published_time','')[:10]+' · '+str(len(body.split('\n\n')))+' 段').strip(' ·'),
                origin=dict(digest=hashlib.sha256(data).hexdigest(),projects=projects(article.links),
                            reader='HTML',artworkVersion=2,byline=meta.get('author','')[:120],
                            illustrations=pictures))
