"""Rebuildable per-library passage index. The source files remain authoritative."""
from contextlib import closing, contextmanager
import hashlib
import json
import os
import re
import sqlite3
import threading
import zlib

import knowledge as lib
import knowledge_daily as daily
import knowledge_study as study
import knowledge_vectors as vectors
from desk import check

# Increment when segment boundaries or the lexical feature schema changes.
SCHEMA = 'passages-1'
BATCH = 128
_LOCK = threading.Lock()
_ACTIVE = {}


def segments(body):
    """Offsets are Unicode scalar indices into the unmodified current edition."""
    for line in re.finditer(r'[^\n\r]+',body):
        start,end=line.span()
        while start<end:
            stop=min(start+260,end)
            if stop<end:
                # Split at a late natural break if possible. Overlap also covers
                # technical names straddling a hard boundary in dense prose.
                cut=max(body.rfind(c,start+170,stop) for c in '。！？；. ')
                if cut>=0:stop=cut+1
            raw=body[start:stop]
            quote=raw.strip()
            if quote:
                yield start+len(raw)-len(raw.lstrip()),quote
            if stop==end:break
            start=stop-48


def path():
    db=lib.base()/'.passages.sqlite3'
    for suffix in ('','-journal','-wal','-shm'):
        p=db.with_name(db.name+suffix)
        check(not p.is_symlink() and (not p.exists() or p.is_file() and p.stat().st_nlink==1),
              '本区索引路径异常，请检查文件。')
    return db


def progress():
    with _LOCK:
        return dict(_ACTIVE.get(lib.base(),{}))


@contextmanager
def session():
    base=lib.base()
    with _LOCK:
        check(base not in _ACTIVE,'本区正在更新索引，请稍后再试。')
        state=_ACTIVE[base]=dict(total=0,done=0,segments=0,created=0,reused=0,encoded=0,persistent=True)
    try:
        yield state
    finally:
        with _LOCK:_ACTIVE.pop(base,None)


def clear(d):
    check(d.get('confirm') is True,'请确认清除本区索引。')
    with session():
        db=path()
        for suffix in ('-journal','-shm','-wal',''):
            db.with_name(db.name+suffix).unlink(missing_ok=True)
    return dict(ok=True)


def prepare(db):
    db.execute('PRAGMA secure_delete=ON')
    db.execute('PRAGMA trusted_schema=OFF')
    db.execute('CREATE TABLE IF NOT EXISTS meta (revision TEXT)')
    revision=SCHEMA+'|'+vectors.model_key()
    if db.execute('SELECT revision FROM meta').fetchone()!=(revision,):
        with db:
            db.execute('DELETE FROM meta')
            for table in ('files','spans','parts'):
                db.execute('DROP TABLE IF EXISTS '+table)
            db.execute('CREATE TABLE files (doc TEXT PRIMARY KEY, sig TEXT, rev INTEGER, version INTEGER, epoch INTEGER, derived INTEGER)')
            db.execute('CREATE TABLE spans (doc TEXT, pos INTEGER, size INTEGER, part BLOB, PRIMARY KEY(doc,pos)) WITHOUT ROWID')
            db.execute('CREATE TABLE parts (part BLOB PRIMARY KEY, features BLOB, vector BLOB) WITHOUT ROWID')
            db.execute('INSERT INTO meta VALUES (?)',(revision,))


def fingerprint(p):
    s=p.stat()
    return str((s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns))


def digest(text):
    return hashlib.sha256(text.encode()).digest()


def valid(doc):
    return not (doc.get('pending') or doc.get('trashed') or doc['state'] in ('已撤回','已忽略')
                or doc.get('repoVersion') or lib.version(doc).get('origin',{}).get('archive'))


def current(ref):
    doc=lib.require(ref)
    check(valid(doc),'原文已变化。')
    if lib.version(doc).get('sources'):study.source(study.pointer(doc),strict=True)
    return doc


def sync(db,state,lexical):
    """Reuse unchanged editions, and unchanged passages across edits and files."""
    old={k:(sig,rev,version,epoch,derived) for k,sig,rev,version,epoch,derived in db.execute('SELECT * FROM files')}
    paths=[p for p in lib.base().glob('*.json') if re.fullmatch('[a-f0-9]{16}',p.stem)]
    state['total']=len(paths)
    pending={}
    changed=[]
    live=set()
    paused=set()
    bad=0
    modified=False

    def flush():
        if pending:
            encoded=vectors.encode([daily.without_templates(t).strip() for t in pending.values()])
            payload=[(key,lexical(text),vec) for (key,text),vec in zip(pending.items(),encoded)]
            state['created']+=len(payload)
            state['encoded']+=sum(vec is not None for _,_,vec in payload)
            with db:db.executemany('INSERT OR REPLACE INTO parts VALUES (?,?,?)',payload)
            pending.clear()
        with db:
            for record,spans in changed:
                db.execute('DELETE FROM spans WHERE doc=?',(record[0],))
                db.executemany('INSERT INTO spans VALUES (?,?,?,?)',spans)
                db.execute('INSERT OR REPLACE INTO files VALUES (?,?,?,?,?,?)',record)
        changed.clear()

    for p in paths:
        key=p.stem
        try:
            if p.is_symlink():raise ValueError()
            sig=fingerprint(p)
            previous=old.get(key)
            if previous and previous[0]==sig:
                if previous[-1]:current(dict(id=key,rev=previous[1]))
                live.add(key)
                continue
            doc=lib.read(key)
            if not valid(doc):
                # Keep old spans dormant while the user compares editions. Neither
                # edition is searchable. Withdrawal/ignore/trash still evicts both.
                if (previous and doc.get('pending') and not doc.get('trashed')
                        and doc['state'] not in ('已撤回','已忽略')):
                    paused.add(key)
                continue
            v=lib.version(doc)
            derived=bool(v.get('sources'))
            if derived:study.source(study.pointer(doc),strict=True)
            if fingerprint(p)!=sig:raise ValueError()
            spans=[]
            for pos,quote in segments(v['body']):
                part=digest(quote)
                spans.append((key,pos,len(quote),part))
                if part in pending or db.execute('SELECT 1 FROM parts WHERE part=?',(part,)).fetchone():continue
                pending[part]=quote
                if len(pending)>=BATCH:flush()
            if spans:
                modified=True
                changed.append(((key,sig,doc['rev'],doc['version'],doc.get('epoch',1),derived),spans))
                live.add(key)
        except (ValueError,OSError,KeyError,IndexError,TypeError):
            bad+=1
        finally:
            state['done']+=1
    flush()
    with db:
        db.execute('CREATE TEMP TABLE active (doc TEXT PRIMARY KEY)')
        db.executemany('INSERT INTO active VALUES (?)',[(key,) for key in live])
        gone=[(key,) for key in old.keys()-live-paused]
        db.executemany('DELETE FROM spans WHERE doc=?',gone)
        db.executemany('DELETE FROM files WHERE doc=?',gone)
        if gone or modified:
            db.execute('DELETE FROM parts WHERE part NOT IN (SELECT part FROM spans)')
    state['segments']=db.execute('SELECT COUNT(*) FROM spans JOIN active USING(doc)').fetchone()[0]
    state['reused']=max(0,state['segments']-state['created'])
    return bad


def pack(concepts,words,phrases):
    return zlib.compress(json.dumps([concepts,sorted(words),sorted(phrases)],ensure_ascii=False).encode(),1)


def unique_passages(db,excluded):
    # Only score parts reachable from a live document in this search. IN keeps
    # each vector and its compressed features out of the per-location join.
    for key,data,vector in db.execute(
        'SELECT part,features,vector FROM parts WHERE part IN ('
        'SELECT s.part FROM spans s JOIN active USING(doc) WHERE s.doc<>?)',(excluded,)):
        concepts,words,phrases=json.loads(zlib.decompress(data))
        yield key,(concepts,set(words)),set(phrases),vector


def locations(db,excluded):
    return db.execute(
        'SELECT s.doc,f.rev,s.pos,s.size,s.part FROM spans s JOIN active USING(doc) '
        'JOIN files f USING(doc) WHERE s.doc<>? ORDER BY s.doc,s.pos',(excluded,))


def run(lexical,search):
    with session() as state:
        dbfile=path()
        def execute(location):
            with closing(sqlite3.connect(location,timeout=2)) as db:
                prepare(db)
                bad=sync(db,state,lexical)
                return search(db,bad,dict(state))
        try:
            dbfile.parent.mkdir(parents=True,exist_ok=True)
            if not dbfile.exists():
                os.close(os.open(dbfile,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600))
            return execute(dbfile)
        except (sqlite3.Error,OSError,zlib.error,json.JSONDecodeError):
            # A damaged or read-only cache cannot grant access to a stale quote.
            state.update(persistent=False,done=0,created=0,encoded=0)
            return execute(':memory:')
