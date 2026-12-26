"""Bounded, local text-PDF reader. The native parser runs outside the shared server."""
import base64
import binascii
import json
import math
from pathlib import Path
import re
import subprocess
import sys
import threading

LIMIT = 352 * 1024
MAX_PAGES = 48
_GATE = threading.BoundedSemaphore(2)
_INVALID = '无法读取此 PDF，请检查文件是否完整，或换用未加密的文字型 PDF。'
_MISSING = '此版本缺少 PDF 阅读组件 PyMuPDF，请使用已配备组件的客户端。'
_COMPLEX = 'PDF 页面或文字过多。请使用 48 页、12 万字以内的短篇。'


def _need(condition, message=_INVALID):
    if not condition:
        raise ValueError(message)


def decode(value):
    _need(isinstance(value, str) and len(value) <= (LIMIT+2)//3*4, '请选择 352 KiB 以内的 PDF。')
    try:
        raw = base64.b64decode(value, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError(_INVALID) from None
    _need(0 < len(raw) <= LIMIT, '请选择 352 KiB 以内的 PDF。')
    return raw


def _run(raw, mode, pages=()):
    _need(isinstance(raw, bytes) and 0 < len(raw) <= LIMIT and raw.startswith(b'%PDF-'))
    flags = ['-I', '-S'] if sys.flags.isolated else ['-E']
    try:
        with _GATE:
            proc = subprocess.run([sys.executable, *flags, '-B', str(Path(__file__).resolve()), mode,
                                   *map(str, pages)], input=raw, capture_output=True, timeout=18)
        _need(proc.returncode == 0 and 0 < len(proc.stdout) <= 12 * 1024**2)
        data = json.loads(proc.stdout)
    except (OSError, subprocess.SubprocessError, json.JSONDecodeError, UnicodeError):
        raise ValueError(_INVALID) from None
    _need('error' not in data, data.get('error'))
    return data


def parse(raw, *, layout=False):
    return _run(raw, 'open' if layout else 'text')


def inspect(d):
    _need(set(d) == {'op','scene','practice','text'} and d['scene']=='read' and type(d['practice']) is bool)
    result = parse(decode(d['text']))
    result.pop('sections')
    return result


def example(d):
    _need(set(d)=={'op','scene','practice'} and d['scene']=='read' and type(d['practice']) is bool)
    path = Path(__file__).with_name('mist.pdf')
    try:
        _need(not path.is_symlink() and path.is_file() and path.stat().st_size <= LIMIT, '此版本未包含 PDF 样书。')
        text = base64.b64encode(path.read_bytes()).decode('ascii')
    except OSError:
        raise ValueError('无法打开 PDF 样书。') from None
    return dict(inspect(dict(d,text=text)), text=text)


def render(d):
    from . import library as lib
    _need(set(d) == lib._BASE | {'book','version','editionRev','pages'})
    pages = d['pages']
    _need(isinstance(pages, list) and 1 <= len(pages) <= 2 and
          all(type(n) is int and 1 <= n <= MAX_PAGES for n in pages) and len(pages)==len(set(pages)))
    with lib._database(d) as db:
        item, raw = lib.original(db, d['book'], d['version'])
    _need(item['format']=='pdf' and type(d['editionRev']) is int and d['editionRev']==item['rev'])
    return dict(book=item['book'], version=item['version'], editionRev=item['rev'],
                **_run(raw, 'paint', pages))


def clues(d):
    """Offer a short, editable extract from each of up to three distinct pages."""
    from . import library as lib
    _need(set(d) == lib._BASE | {'book','version','editionRev','question'})
    question = lib._text(d, 'question', 160).lower()
    with lib._database(d) as db:
        item, sections = lib._read(db, d['book'], d['version'])
    _need(item['format']=='pdf' and type(d['editionRev']) is int and d['editionRev']==item['rev'])
    source = lib._chapter(item, sections[0])
    terms = {question[i:i+2] for i in range(len(question)-1) if question[i:i+2].isalnum()}
    terms -= {'一个','如何','是否','哪些','什么','怎么','原文','对照','这些'}
    candidates = []
    for row in source.rows([key for key,_ in source.blocks]):
        start, best = 0, None
        for line in row['text'].splitlines():
            if 2 <= len(line) <= 480:
                low = line.lower()
                score = (sum(term in low for term in terms), int(line.endswith(('。','？','！','.','?','!'))),
                         int(len(line)>=12 and '/' not in line), -start)
                if best is None or best[0] < score:
                    best = (score, start, line)
            start += len(line)+1
        if best:
            score, start, line = best
            anchor = dict(row['anchor'],start=start,end=start+len(line))
            candidates.append((-score[0],row['ordinal'],dict(row, text=line, anchor=anchor)))
    chosen = sorted(candidates)[:3]
    return dict(book=item['book'], version=item['version'], editionRev=item['rev'],
                paragraphs=[r for _,_,r in sorted(chosen,key=lambda c:c[1])],
                matched=sum(score<0 for score,_,_ in chosen))


def _clean(value, length):
    return ' '.join(''.join(c for c in value or '' if c.isprintable()).split())[:length]


def _picture(page, side):
    import pymupdf as pdf
    scale = side / max(page.rect.width, page.rect.height)
    pix = page.get_pixmap(matrix=pdf.Matrix(scale, scale), alpha=False, annots=False)
    raw = pix.tobytes('jpeg', jpg_quality=90 if side>500 else 74)
    return 'data:image/jpeg;base64,' + base64.b64encode(raw).decode('ascii')


def _lines(page, width, height):
    """Logical, unrotated crop coordinates in ten-thousandths. Retain glyph boundaries."""
    import pymupdf as pdf
    def norm(value, size):
        return round(10000 * max(0, min(1, value/size)))
    result = []
    flags = pdf.TEXTFLAGS_RAWDICT & ~pdf.TEXT_PRESERVE_IMAGES
    for block in page.get_text('rawdict', flags=flags)['blocks']:
        for line in block.get('lines', ()):
            if line['dir'][0] < .995:
                continue
            chars = []
            for span in line['spans']:
                if not span.get('alpha',255) or not span.get('char_flags',16) & 48:
                    continue
                chars.extend(span['chars'])
            while chars and chars[-1]['c'].isspace():
                chars.pop()
            if not chars:
                continue
            first = next((i for i,c in enumerate(chars) if not c['c'].isspace()), len(chars))
            chars = chars[first:]
            if not chars:
                continue
            text = ''.join(c['c'] for c in chars)
            if len(text)!=len(chars) or re.search(r'[\x00-\x1f\x7f\ufffd\ue000-\uf8ff\ud800-\udfff]', text):
                return [], '文字编码不可靠'
            boxes = [c['bbox'] for c in chars]
            x = [norm(b[0],width) for b in boxes] + [norm(boxes[-1][2],width)]
            top = norm(min(b[1] for b in boxes),height)
            bottom = norm(max(b[3] for b in boxes),height)
            if top>=bottom or x[0]>=x[-1] or any(i>j for i,j in zip(x,x[1:])):
                return [], '文字坐标重叠'
            if (bottom<1000 or top>9000) and re.fullmatch(r'[-—\s]*([0-9]{1,5}|[ivxlcdm]{1,7})[-—\s]*',text,re.I):
                continue
            result.append(dict(text=text,x=x,top=top,bottom=bottom))
    return result, '' if result else '无可核对的文字层'


def _order(lines):
    """Only split obvious parallel columns. Keep full-width headings outside columns."""
    middle = sorted(lines, key=lambda l:(l['top'],l['x'][0]))
    result, band, columns = [], [], False
    for r in middle:
        if r['x'][0]<5000<r['x'][-1]:
            part, split = _band(band)
            result.extend(part)
            result.append(r)
            columns |= split
            band = []
        else:
            band.append(r)
    part, split = _band(band)
    return result + part, columns or split


def _band(middle):
    left = [r for r in middle if r['x'][-1] <= 5000]
    right = [r for r in middle if r['x'][0] >= 5000]
    if len(left)<2 or len(right)<2:
        return middle, False
    if max(left[0]['top'],right[0]['top']) >= min(left[-1]['bottom'],right[-1]['bottom']):
        return middle, False
    return left+right, True


def _document(raw, mode, numbers):
    import pymupdf as pdf
    pdf.TOOLS.mupdf_display_errors(False)
    pdf.TOOLS.mupdf_display_warnings(False)
    with pdf.open(stream=raw, filetype='pdf') as doc:
        _need(doc.is_pdf and not doc.is_repaired and not doc.needs_pass and not doc.is_encrypted)
        _need(doc.permissions & pdf.PDF_PERM_COPY and not doc.metadata.get('encryption'),
              '暂不支持加密或禁止复制文字的 PDF。')
        _need(0 < len(doc) <= MAX_PAGES, _COMPLEX)
        for page in doc:
            _need(all(math.isfinite(n) and 24<=n<=4500 for n in (page.rect.width,page.rect.height)))
        if mode == 'paint':
            _need(all(1<=n<=len(doc) for n in numbers))
            return dict(images={n:_picture(doc[n-1],1800) for n in numbers})
        sheets, repeated = [], {}
        count = 0
        for page in doc:
            width, height = page.rect.width, page.rect.height
            if page.rotation in (90,270):
                width,height = height,width
            lines, issue = _lines(page, width, height)
            count += sum(len(l['text'])+1 for l in lines)
            _need(count<=120000 and len(lines)<=500, _COMPLEX)
            for s in {r['text'] for r in lines if r['bottom']<850 or r['top']>9150}:
                repeated[s] = repeated.get(s,0)+1
            sheet = dict(width=width,height=height,rotation=page.rotation,label=_clean(page.get_label(),24),
                         runs=lines,issue=issue)
            if mode == 'open':
                sheet['thumb'] = _picture(page,188)
            sheets.append(sheet)
        texts = []
        for sheet in sheets:
            lines = [r for r in sheet['runs'] if not
                     ((r['bottom']<850 or r['top']>9150) and repeated.get(r['text'],0)>=2)]
            sheet['runs'], sheet['columns'] = _order(lines)
            text = ''
            for r in sheet['runs']:
                if text:
                    text += '\n'
                r['start'] = len(text)
                text += r.pop('text')
            if not text and not sheet['issue']:
                sheet['issue'] = '无可核对的正文'
            texts.append(text)
        section = dict(chapter='c1',heading='PDF 原页',lines=texts)
        if mode == 'open':
            section['sheets'] = sheets
        return dict(title=_clean(doc.metadata.get('title'),100), author=_clean(doc.metadata.get('author'),60),
                    pages=len(doc), characters=sum(map(len,texts)), empty=texts.count(''), sections=[section])


if __name__ == '__main__':
    try:
        import resource
        resource.setrlimit(resource.RLIMIT_CPU,(12,15))
        result = _document(sys.stdin.buffer.read(LIMIT+1), sys.argv[1], list(map(int,sys.argv[2:])))
    except ImportError:
        result = dict(error=_MISSING)
    except Exception as error:
        result = dict(error=str(error) if str(error) in (_COMPLEX,'暂不支持加密或禁止复制文字的 PDF。') else _INVALID)
    print(json.dumps(result, ensure_ascii=True, separators=(',',':')))
