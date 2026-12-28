"""Versioned issuer PDFs. Network access is confined to indexed provider documents."""
import base64
from functools import lru_cache
import hashlib
import json
import re
import subprocess

import desk
import invest_store as store
import knowledge_pdf as pdf
import native_host

FILE = re.compile(r'投资/原件/[a-f0-9]{64}\.pdf')
REPORT = re.compile(r'季度[报報]告|[中半年]期[报報]告|年[度]?[报報]告|[业業][绩績](?:公[佈布告]|快[報报])')


def pdf_url(code, uid, link):
    num, market = store.symbol(code)
    if market == 'HK':
        desk.check(re.fullmatch('hk-[0-9]+', uid) and re.fullmatch(
            r'https://www1\.hkexnews\.hk/listedco/listconews/[a-zA-Z0-9_/-]+\.pdf', link, re.I),
            '此披露未提供可读取的港交所 PDF。')
        return link
    desk.check(re.fullmatch('cn-AN[0-9]+', uid) and
               link == f'https://data.eastmoney.com/notices/detail/{num}/{uid[3:]}.html',
               '此条目没有可核验的 A 股公告编号。')
    return 'https://pdf.dfcfw.com/pdf/H2_'+uid[3:]+'_1.pdf'


def listings(stock):
    for e in stock['events']:
        if not e['uid'].startswith(('cn-', 'hk-')):
            continue
        try:
            url = pdf_url(stock['code'], e['uid'], e.get('url', ''))
        except ValueError:
            continue
        # An issuer may change a listing in place, even at the same URL.
        version = e.get('evidence',{})
        binding = dict(listingVersion=version['version']) if version.get('revision',1)>1 else {}
        yield dict(code=stock['code'], uid=e['uid'], title=e['title'], date=e['date'],
                   time=e['time'], source=e['source'], link=e['url'], url=url,
                   report=bool(REPORT.search(e['title'])),**binding)


def download(url):
    args = ['/usr/bin/curl', '-q', '--proto', '=https', '-fsS', '--globoff',
            '--connect-timeout', '6', '--max-time', '36', '--max-filesize', str(pdf.LIMIT), '--url', url]
    try:
        with store.gate:
            p = subprocess.run(args, capture_output=True, timeout=40)
        desk.check(not p.returncode and p.stdout.startswith(b'%PDF-') and len(p.stdout) <= pdf.LIMIT,
                   '来源未返回有效 PDF 或文件超过 50 MB。可打开公告链接核对。')
        return p.stdout
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise ValueError('下载公告超时或来源不可用，请稍后重试。') from exc


def path(base, digest):
    rel = f'投资/原件/{digest}.pdf'
    dest = base / rel
    desk.check(FILE.fullmatch(rel) and dest.resolve() == base.resolve()/rel, '公告原件路径异常。')
    return dest


def original(base, digest):
    dest = path(base, digest)
    desk.check(dest.is_file() and dest.stat().st_size <= pdf.LIMIT, '缺少公告原件，请重新收录或恢复备份。')
    raw = dest.read_bytes()
    desk.check(raw.startswith(b'%PDF-') and hashlib.sha256(raw).hexdigest() == digest,
               '原件与入库指纹不一致，请恢复备份。')
    return raw


def attachments(base, data):
    notes = json.loads(data)['notes']
    digests = {json.loads(row[-1])['digest'] for row in notes if row[4]=='filing'}
    for digest in sorted(digests):
        try:
            blob = original(base,digest)
        except (ValueError,OSError) as exc:
            from investment.research_archive import affected
            raise ValueError('投资原件缺失或损坏 '+digest[:12]+affected(notes,digest)) from exc
        yield '投资/原件/'+digest+'.pdf', blob


def verify_attachments(base, entries):
    """Match validated ZIP originals to every filing revision, including shared PDFs."""
    present = {name for name in entries if FILE.fullmatch(name)}
    required = set()
    if store.ARCHIVE in entries:
        with store.connect(base) as db:
            for row in db.execute("SELECT payload FROM notes WHERE kind='filing'"):
                doc = json.loads(row[0])
                name = '投资/原件/'+doc['digest']+'.pdf'
                if name not in present or not (base/name).is_file():
                    from investment.research_archive import affected
                    refs=db.execute("SELECT * FROM notes WHERE kind LIKE 'research-%' ORDER BY rowid")
                    raise ValueError('备份缺少投资原件 '+doc['digest'][:12]+affected(refs,doc['digest']))
                if 'size' in doc:
                    desk.check(type(doc['size']) is int and doc['size']==(base/name).stat().st_size,
                               '投资原件大小与入库记录不一致。')
                required.add(name)
    desk.check(present==required, '备份包含无对应记录的投资原件。')


@lru_cache(maxsize=10)
def extract(digest, base):
    raw = original(base, digest)
    pages = json.loads(pdf.process(raw))['pages']
    result = [dict(page=i, ocr=p['ocr'], text='\n'.join(row[0].strip() for row in p['lines']).strip())
              for i, p in enumerate(pages, 1)]
    desk.check(any(p['text'] for p in result), 'PDF 无法提取正文，请核对扫描件。')
    return result


def catalogue(db, code):
    return [dict(json.loads(r['payload']), id=r['id'], created=r['created'])
            for r in db.execute("SELECT * FROM notes WHERE kind='filing' AND code=? ORDER BY rowid DESC", (code,))]


def lookup(db, code, uid):
    row = db.execute("""SELECT payload FROM events JOIN instruments USING(code)
                        WHERE code=? AND ident=? AND active=1""", (code, uid)).fetchone()
    doc = row and next(listings(dict(code=code, events=[dict(json.loads(row[0]), uid=uid)])), None)
    desk.check(doc, '请在当前股票池的公开公告中选择 PDF。')
    return doc


def collect(code, uid, refresh=False):
    store.symbol(code)
    desk.check(isinstance(uid, str) and re.fullmatch(r'(cn-AN|hk-)[0-9]+', uid), '请选择公司公告。')
    base = desk.root()
    with store.locks[hash((str(base), code)) % len(store.locks)]:
        with store.connect() as db:
            doc = lookup(db, code, uid)
            versions = [x for x in catalogue(db, code) if all(x.get(k)==v for k,v in doc.items())]
        if versions and not refresh:
            original(base, versions[0]['digest'])
            return versions[0]
        raw = download(doc['url'])
        digest = hashlib.sha256(raw).hexdigest()
        dest = path(base, digest)
        new = not dest.exists()
        if new:
            native_host.atomic(dest, raw)
        try:
            original(base, digest)
            pages = extract(digest, base)
        except Exception:
            if new:
                dest.unlink(missing_ok=True)
            raise
        for old in versions:
            if old['digest'] == digest:
                return old
        meta = dict(doc, digest=digest, pages=len(pages), size=len(raw),
                    ocr=[p['page'] for p in pages if p['ocr']], empty=[p['page'] for p in pages if not p['text']])
        ident, created = desk.uid(), store.clock().isoformat()
        with store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            desk.check(doc == lookup(db, code, uid), '公告信息已变化，请重新收录。')
            db.execute('INSERT INTO notes VALUES(?,?,?,?,?,?)',
                       (ident, code, doc['date'], created, 'filing', json.dumps(meta, ensure_ascii=False)))
        return dict(meta, id=ident, created=created)


def read(ident):
    with store.connect() as db:
        row = db.execute("SELECT * FROM notes WHERE kind='filing' AND id=?", (desk.ident(ident),)).fetchone()
    desk.check(row, '所选公告原件未入库。')
    doc = dict(json.loads(row['payload']), id=ident, created=row['created'])
    desk.check(doc['code']==row['code'] and pdf_url(doc['code'], doc['uid'], doc['link'])==doc['url'],
               '公告来源不匹配。')
    return doc


def verified_pages(doc):
    """Revalidate the local bytes even when PDFKit output has been cached."""
    desk.check(read(doc['id'])==doc,'财报归属或版本已变化。')
    original(desk.root(),doc['digest'])
    return extract(doc['digest'],desk.root())


def action(d):
    if d['op']=='investFilingCollect':
        return collect(d.get('code'), d.get('uid'), d.get('refresh') is True)
    doc = read(d.get('id'))
    if 'expectedDigest' in d:
        desk.check(d['expectedDigest']==doc['digest'],'原件已换版，请重新核对引用。')
    raw = original(desk.root(), doc['digest'])
    page = d.get('page', 1)
    desk.check(type(page) is int and 1<=page<=doc['pages'], '请选择有效的 PDF 页码。')
    if d['op']=='investFilingImage':
        return dict(image='data:image/jpeg;base64,'+base64.b64encode(pdf.process(raw, page)).decode('ascii'))
    import invest_reading
    return dict(doc=doc, pages=extract(doc['digest'], desk.root()), history=invest_reading.history(doc))
