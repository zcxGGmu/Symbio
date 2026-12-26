"""Small reflowable EPUBs. Read in memory, never extract or serve book markup."""
import base64
import binascii
import io
from pathlib import Path
import posixpath
import re
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree as ET
import zipfile
import zlib

LIMIT = 352 * 1024  # base64 plus metadata must fit the shared 512000-byte request
_MAX_TOTAL = 4 * 1024**2
_INVALID = 'EPUB 文件损坏或缺少有效的书目、目录或正文。'
_LAYOUT = '目前仅支持可重排的 EPUB 图文书，暂不支持固定版式、音视频或交互内容。'
_PATH = 'EPUB 含外部资源或无效路径，未读取。'
_MIME = b'application/epub+zip'


def _need(value, message=_INVALID):
    if not value:
        raise ValueError(message)


def decode(value):
    _need(isinstance(value, str) and len(value) <= (LIMIT+2)//3*4, '请选择 352 KiB 以内的 EPUB。')
    try:
        raw = base64.b64decode(value, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError(_INVALID) from None
    _need(0 < len(raw) <= LIMIT, '请选择 352 KiB 以内的 EPUB。')
    return raw


def _tag(node):
    return node.tag.rsplit('}', 1)[-1].lower()


def _type(node):
    return node.get('{http://www.idpf.org/2007/ops}type', '').split()


def _plain(value):
    return ' '.join(value.split())


def _text(node):
    return _plain(''.join(node.itertext()))


def _resolve(origin, href):
    _need(href and not re.search(r'[\x00-\x1f\\]', href), _PATH)
    try:
        url = urlsplit(href)
        part = unquote(url.path, errors='strict')
    except ValueError:
        raise ValueError(_PATH) from None
    _need(not (url.scheme or url.netloc or url.query or part.startswith('/') or
               re.search(r'[\x00-\x1f\\:]', part)), _PATH)
    path = posixpath.normpath(posixpath.join(posixpath.dirname(origin), part)) if part else origin
    _need(path not in ('.', '..') and not path.startswith('../'), _PATH)
    return path, unquote(url.fragment)


def _xml(raw):
    _need(len(raw) <= 768 * 1024 and b'\0' not in raw)
    text = raw.decode('utf-8-sig')
    # Refuse entity declarations, external DTDs and non-UTF encodings.
    text = re.sub(r'<!DOCTYPE\s+html\s*>', '', text, count=1, flags=re.I)
    _need(not re.search(r'<!DOCTYPE|<!ENTITY|<\?xml-stylesheet', text, re.I), _LAYOUT)
    root = ET.fromstring(text)
    todo = [(root, 0)]
    count = 0
    while todo:
        node, depth = todo.pop()
        count += 1
        _need(depth < 48 and count <= 16000, 'EPUB 结构过于复杂。')
        _need(_tag(node) not in ('script','object','iframe','embed','form','audio','video','canvas',
                                 'svg','math','frame','base','input'), _LAYOUT)
        for name, value in node.attrib.items():
            key = name.rsplit('}', 1)[-1].lower()
            _need(not key.startswith('on') and key not in ('srcset','srcdoc'), _LAYOUT)
            if key in ('src', 'href', 'poster', 'data') and _tag(node) not in ('package', 'metadata'):
                _need(not re.match(r'^(?:[a-z][a-z0-9+.-]*:|/)', value.strip(), re.I), _PATH)
        todo.extend((child, depth+1) for child in node)
    return root


def _images(files, media):
    cache = {}
    pixels = 0

    def image(path):
        nonlocal pixels
        if path in cache:
            return cache[path]
        kind = media.get(path)
        data = files.get(path, b'')
        error = '插图缺失、过大或格式不支持。请使用内嵌的 PNG 或 JPEG 插图。'
        if kind == 'image/png':
            _need(data.startswith(b'\x89PNG\r\n\x1a\n\0\0\0\rIHDR') and b'IEND' in data[-16:], error)
            size = data[16:24]
        else:
            _need(kind == 'image/jpeg' and data.startswith(b'\xff\xd8') and data.endswith(b'\xff\xd9'), error)
            i = 2
            while i+9 < len(data) and data[i] == 255 and data[i+1] not in (192,193,194):
                length = int.from_bytes(data[i+2:i+4], 'big')
                _need(length >= 2 and data[i+1] != 218, error)
                i += 2+length
            _need(i+9 < len(data) and data[i] == 255 and data[i+1] in (192,193,194), error)
            size = data[i+7:i+9].rjust(4,b'\0') + data[i+5:i+7].rjust(4,b'\0')
        w, h = int.from_bytes(size[:4], 'big'), int.from_bytes(size[4:], 'big')
        pixels += w*h
        _need(0 < w <= 4096 and 0 < h <= 4096 and w*h <= 8000000 and pixels <= 20000000, error)
        uri = 'data:'+kind+';base64,'+base64.b64encode(data).decode('ascii')
        cache[path] = dict(src=uri, width=w, height=h)
        return cache[path]
    return image


def _flow(body, origin, notes, image):
    """Flatten into escaped text and ordered layout hints. IDs never depend on CSS."""
    blocks, pending, refs = [], [], []
    sizes = {'image': 0, 'notes': 0}

    def flush(role):
        line = _plain(''.join(pending))
        pending.clear()
        if line:
            for start in range(0, len(line), 1600):
                blocks.append(dict(role=role, text=line[start:start+1600]))
            if refs:
                blocks[-1]['notes'] = refs[:]
        refs.clear()

    def visit(n, role):
        tag = _tag(n)
        if tag in ('style','link','nav','noscript','head') or (origin,n.get('id')) in notes:
            return
        if tag == 'img':
            flush(role)
            path, _ = _resolve(origin, n.get('src'))
            sizes['image'] += 1
            _need(sizes['image'] <= 24, '单章配图过多。')
            blocks.append(dict(role='image', alt=_plain(n.get('alt',''))[:200], **image(path)))
            return
        if tag == 'br':
            flush(role)
            return
        if tag == 'a' and n.get('href'):
            key = _resolve(origin, n.get('href'))
            if key in notes:
                sizes['notes'] += len(notes[key])
                _need(sizes['notes'] <= 32000, '单章注释过多。')
                refs.append(dict(label=_text(n)[:12] or '注', text=notes[key]))
                return
            _need('noteref' not in _type(n), 'EPUB 脚注没有对应的注释。')
        boundary = tag in ('section','article','div','p','li','blockquote','figure','figcaption',
                           'aside','pre','dt','dd','h1','h2','h3','h4','h5','h6','tr')
        if boundary:
            flush(role)
            if tag in ('h1','h2','h3','h4','h5','h6'):
                role = 'heading'
            else:
                role = {'li':'list','blockquote':'quote','figcaption':'caption','aside':'aside'}.get(tag,role)
        pending.append(n.text or '')
        for child in n:
            visit(child, role)
            pending.append(child.tail or '')
        if boundary:
            flush(role)
        elif tag in ('td','th'):
            pending.append('　')

    visit(body, 'body')
    flush('body')
    return blocks


def _package(files):
    container = _xml(files['META-INF/container.xml'])
    opf = next(n.get('full-path') for n in container.iter() if _tag(n) == 'rootfile')
    _need(opf in files)
    package = _xml(files[opf])
    _need(_tag(package) == 'package')
    metadata = next(n for n in package if _tag(n) == 'metadata')
    fields = {}
    for n in metadata:
        if _tag(n) == 'meta':
            _need(not (n.get('property') == 'rendition:layout' and _text(n) == 'pre-paginated')
                  and not (n.get('name') == 'fixed-layout' and n.get('content') == 'true'), _LAYOUT)
        if _tag(n) in ('title','creator') and _text(n):
            fields.setdefault(_tag(n), _text(n))
    items, media, nav = {}, {}, {}
    for n in next(n for n in package if _tag(n) == 'manifest'):
        if _tag(n) != 'item':
            continue
        path, _ = _resolve(opf, n.get('href'))
        name, kind = n.get('id'), n.get('media-type')
        _need(name and name not in items and path not in media and path in files)
        items[name], media[path] = path, kind
        if 'nav' in n.get('properties','').split() or kind == 'application/x-dtbncx+xml':
            index = _xml(files[path])
            for part in index.iter():
                if _tag(part) == 'a' and part.get('href'):
                    nav.setdefault(_resolve(path, part.get('href'))[0], _text(part)[:100])
                elif _tag(part) == 'navpoint':
                    label = next((_text(k) for k in part if _tag(k)=='navlabel'), '')
                    for link in part:
                        if _tag(link)=='content':
                            nav.setdefault(_resolve(path, link.get('src'))[0], label[:100])
    spine = next(n for n in package if _tag(n)=='spine')
    _need(0 < len(spine) <= 256)
    docs, notes, targets = {}, {}, set()
    order = []
    for ref in spine:
        _need('pre-paginated' not in ref.get('properties',''), _LAYOUT)
        path = items[ref.get('idref')]
        _need(path not in docs and media[path] == 'application/xhtml+xml', _LAYOUT)
        doc = _xml(files[path])
        docs[path] = next(n for n in doc if _tag(n)=='body')
        if ref.get('linear') != 'no':
            order.append(path)
        for n in docs[path].iter():
            if _tag(n) == 'a' and 'noteref' in _type(n):
                targets.add(_resolve(path, n.get('href')))
    for path, fragment in targets:
        _need(fragment and media.get(path) == 'application/xhtml+xml', '脚注必须指向书内文字。')
        if path not in docs:
            _need(len(docs) < 256)
            docs[path] = next(n for n in _xml(files[path]) if _tag(n)=='body')
    for path, body in docs.items():
        for n in body.iter():
            key = (path,n.get('id'))
            if key[1] and (key in targets or set(_type(n)) & {'footnote','endnote'}):
                content = _text(n)
                _need(content and len(content) <= 4000 and key not in notes, '请检查脚注标识和长度。')
                notes[key] = content
    sections, image = [], _images(files, media)
    pending_images = []
    count = chars = images = volume = 0
    for path in order:
        flow = _flow(docs[path], path, notes, image)
        if not flow:
            continue
        pictures = [b for b in flow if b['role'] == 'image']
        images += len(pictures)
        volume += sum(len(b['src']) for b in pictures)
        _need(images <= 128 and volume <= 6*1024**2, '电子书配图超出试用范围。')
        # Keep covers and plates in spine order without inventing citable prose.
        if len(pictures) == len(flow):
            pending_images.extend(pictures)
            continue
        heading = nav.get(path) or next((b['text'] for b in flow if b['role']=='heading'), '')[:100]
        heading = heading or '第 '+str(len(sections)+1)+' 节'
        layout, lines, part = pending_images, [], 1
        pending_images = []
        def finish():
            sections.append(dict(chapter='c'+str(len(sections)+1), heading=heading if part==1 else
                                 f'{heading} · {part}', lines=lines, layout=layout))
        for block in flow:
            if 'text' in block:
                if len(lines) >= 48:
                    finish()
                    layout, lines, part = [], [], part+1
                lines.append(block.pop('text'))
                count += 1
                chars += len(lines[-1])
                block['ordinal'] = len(lines)
            _need(count <= 15000 and len(sections) < 640, '电子书图文数量超出试用范围。')
            layout.append(block)
        finish()
    _need(sections and count, '未找到可核对的文字正文，暂不支持纯图片 EPUB。')
    sections[-1]['layout'].extend(pending_images)
    return dict(title=fields.get('title','')[:100], author=fields.get('creator','')[:60],
                images=images, notes=sum(len(b.get('notes',[])) for s in sections for b in s['layout']),
                characters=chars, sections=sections)


def parse(raw):
    _need(isinstance(raw, bytes) and 0 < len(raw) <= LIMIT)
    files = {}
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as book:
            entries = book.infolist()
            _need(0 < len(entries) <= 512 and sum(f.file_size for f in entries) <= _MAX_TOTAL,
                  'EPUB 解包后超过 4 MiB 或条目过多。')
            for f in entries:
                path = f.filename
                _need(f.orig_filename == path and not path.startswith('/') and len(path) <= 320
                      and not re.search(r'[\x00-\x1f\\:]', path)
                      and posixpath.normpath(path) == path.rstrip('/') and path not in ('.','..') and not path.startswith('../')
                      and path not in files and (f.external_attr >> 16) & 0o170000 in (0,0o040000,0o100000)
                      and f.compress_type in (zipfile.ZIP_DEFLATED,zipfile.ZIP_STORED), _PATH)
                _need(not f.flag_bits & 1 and path != 'META-INF/encryption.xml',
                      '此 EPUB 含加密资源，暂不支持阅读。')
                files[path] = book.read(f)
        _need(files.get('mimetype') == _MIME)
        return _package(files)
    except (zipfile.BadZipFile, zipfile.LargeZipFile, ET.ParseError, UnicodeError, zlib.error,
            KeyError, StopIteration, EOFError, OverflowError, NotImplementedError, RecursionError):
        raise ValueError(_INVALID) from None


def inspect(d):
    _need(set(d) == {'op','scene','practice','text'} and d['scene']=='read' and type(d['practice']) is bool)
    package = parse(decode(d['text']))
    sections = package.pop('sections')
    return dict(package, headings=[s['heading'] for s in sections])


def example(d):
    """One fixed synthetic book, never a caller-provided path."""
    _need(set(d) == {'op','scene','practice'} and d['scene']=='read' and type(d['practice']) is bool)
    path = Path(__file__).with_name('shore.epub')
    try:
        _need(not path.is_symlink() and path.is_file() and path.stat().st_size <= LIMIT, '此版本未包含图文样书。')
        text = base64.b64encode(path.read_bytes()).decode('ascii')
    except OSError:
        raise ValueError('无法打开图文样书。') from None
    return dict(inspect(dict(d, text=text)), text=text)
