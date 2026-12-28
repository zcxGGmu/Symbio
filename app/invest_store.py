"""Local end-of-day ledger. Fixed HTTPS providers, per-vault transactions and offline reads."""
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import threading
from urllib.parse import urlencode

import desk
import investment

CN = timezone(timedelta(hours=8))
DEFAULTS = ('00700.HK', '300750.SZ', '00981.HK', '002594.SZ', '01810.HK', '600519.SH',
            '09988.HK', '03690.HK', '600036.SH', '00941.HK')
INDEX = ('000001.SH', '000300.SH', 'HSI.HK', 'HSTECH.HK')
PATH = '投资/market.sqlite3'
ARCHIVE = '投资/数据.json'
LIMIT = 128_000_000
MAX_STOCKS = 40
SCHEMA = """
CREATE TABLE IF NOT EXISTS instruments(
 code TEXT PRIMARY KEY, name TEXT NOT NULL, currency TEXT NOT NULL,
 kind TEXT NOT NULL, provider TEXT NOT NULL, fetched TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS prices(
 code TEXT REFERENCES instruments(code), day TEXT, open REAL, high REAL, low REAL,
 close REAL, volume INTEGER, provider TEXT NOT NULL, fetched TEXT NOT NULL,
 PRIMARY KEY(code,day));
CREATE TABLE IF NOT EXISTS events(
 code TEXT REFERENCES instruments(code), ident TEXT, published TEXT,
 source TEXT, payload TEXT, PRIMARY KEY(code,ident));
CREATE TABLE IF NOT EXISTS updates(
 id INTEGER PRIMARY KEY, code TEXT, at TEXT, provider TEXT, count INTEGER, warning TEXT);
CREATE TABLE IF NOT EXISTS notes(
 id TEXT PRIMARY KEY, code TEXT REFERENCES instruments(code), asof TEXT,
 created TEXT, kind TEXT, payload TEXT);
"""
TABLES = ('instruments', 'prices', 'events', 'updates', 'notes')
VERSION = 1
FORMAT = 'symbio.invest'
COLUMNS = {
    'instruments':'code name currency kind provider fetched active',
    'prices':'code day open high low close volume provider fetched',
    'events':'code ident published source payload',
    'updates':'id code at provider count warning',
    'notes':'id code asof created kind payload',
}
PRIMARY_KEYS = {'instruments':['code'], 'prices':['code','day'], 'events':['code','ident'],
                'updates':['id'], 'notes':['id']}
gate = threading.BoundedSemaphore(2)
locks = [threading.Lock() for _ in range(32)]


def clock():
    return datetime.now(CN).replace(microsecond=0)


def symbol(code):
    desk.check(isinstance(code, str) and (code in INDEX or
               re.fullmatch(r'(?:[036]\d{5}\.S[HZ]|(?:[48]\d{5}|92\d{4})\.BJ|\d{5}\.HK)', code)),
               '请输入证券代码，例如 600519.SH、000001.SZ、920001.BJ 或 00700.HK。')
    num, market = code.split('.')
    if code not in INDEX:
        desk.check(market not in ('SH', 'SZ') or (num.startswith('6') == (market == 'SH')),
                   '股票代码与交易所不匹配。')
    return num, market


def pre_upgrade_copy(path):
    # Another connection holds BEGIN IMMEDIATE. Copy a consistent pre-migration database,
    # including committed WAL pages. Never overwrite an earlier recovery copy.
    with tempfile.TemporaryDirectory(dir=path.parent,prefix='.pre-upgrade-') as temp:
        saved = Path(temp) / 'original.sqlite3'
        source = sqlite3.connect(str(path))
        target = sqlite3.connect(str(saved))
        try:
            source.backup(target)
            desk.check(target.execute('PRAGMA quick_check').fetchone()[0]=='ok','旧库副本校验失败。')
        finally:
            target.close()
            source.close()
        dest = path.with_name('market.pre-v1-'+desk.uid()+'.sqlite3')
        saved.chmod(0o600)
        os.replace(saved,dest)


def migration_one(db):
    db.execute('CREATE INDEX IF NOT EXISTS invest_notes_lookup ON notes(code,kind,asof)')
    db.execute('CREATE INDEX IF NOT EXISTS invest_events_lookup ON events(code,published DESC)')
    db.execute('CREATE INDEX IF NOT EXISTS invest_updates_lookup ON updates(code,id DESC)')


def check_schema(db):
    for name in TABLES:
        columns = db.execute('PRAGMA table_info('+name+')').fetchall()
        keys = [r[1] for r in sorted(columns,key=lambda r:r[5]) if r[5]]
        desk.check([r[1] for r in columns]==COLUMNS[name].split() and keys==PRIMARY_KEYS[name],
                   '投资库结构不兼容，已停止写入。')


def migrate(db,path):
    version = db.execute('PRAGMA user_version').fetchone()[0]
    desk.check(0<=version<=VERSION,'投资库版本过新，请升级应用后再打开。')
    if version==VERSION:
        return check_schema(db)
    with db:
        db.execute('BEGIN IMMEDIATE')
        version = db.execute('PRAGMA user_version').fetchone()[0]
        if version==VERSION:
            return check_schema(db)
        desk.check(version==0,'未知的投资库版本。')
        if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' LIMIT 1").fetchone():
            check_schema(db)
            pre_upgrade_copy(path)
        else:
            for statement in SCHEMA.split(';'):
                if statement.strip():
                    db.execute(statement)
        migration_one(db)
        check_schema(db)
        desk.check(not db.execute('PRAGMA foreign_key_check').fetchone(),'投资库存在失效的标的引用。')
        db.execute('PRAGMA user_version=1')


@contextmanager
def connect(root=None):
    path = (root or desk.root()) / PATH
    desk.check(not path.parent.is_symlink() and not path.is_symlink(), '投资资料路径无效。')
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    db = None
    try:
        db = sqlite3.connect(str(path), timeout=8)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('PRAGMA trusted_schema=OFF')
        migrate(db,path)
        if root is None:
            # A staged ZIP may be opened under a different root. Never expose the
            # archived review history through the live snapshot in the wrong zone.
            study_zone(db,getattr(desk.ZONE,'practice',False))
        with db:
            yield db
    except sqlite3.Error as exc:
        raise ValueError('投资库读写失败，请检查磁盘或从备份恢复。') from exc
    finally:
        if db is not None:
            db.close()


def encoded(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode()


def export_chunks(db):
    yield b'{"format":'+encoded(FORMAT)+b',"version":'+encoded(VERSION)
    for name in TABLES:
        yield b','+encoded(name)+b':['
        for i,row in enumerate(db.execute('SELECT * FROM '+name+' ORDER BY rowid')):
            yield (b',' if i else b'')+encoded(list(row))
        yield b']'
    yield b'}'


def capacity(_):
    import invest_filings
    base = desk.root()
    with connect() as db:
        db.execute('BEGIN')
        check_schema(db)
        size = sum(map(len,export_chunks(db)))
        from investment import research_archive, research_runs
        counts = {r[0]:r[1] for r in db.execute(
            'SELECT kind,count(*) FROM notes WHERE kind IN (?,?) GROUP BY kind',
            (research_runs.KIND,research_archive.KIND))}
        research_bytes=sum(len(encoded(list(r))) for r in db.execute(
            "SELECT * FROM notes WHERE kind IN (?,?) OR (kind='review' AND json_extract(payload,'$.run') IS NOT NULL)",
            (research_runs.KIND,research_archive.KIND)))
        digests = {json.loads(r[0])['digest'] for r in db.execute("SELECT payload FROM notes WHERE kind='filing'")}
    attachments = sum(len(invest_filings.original(base,digest)) for digest in digests)
    return dict(version=VERSION,size=size,limit=LIMIT,files=len(digests),attachments=attachments,
                researchBytes=research_bytes,runs=counts.get(research_runs.KIND,0),
                reports=counts.get(research_archive.KIND,0),remaining=max(0,LIMIT-size))


def study_zone(db, practice):
    """Check every scoped note before returning live totals or opening a staged copy."""
    for row in db.execute("""SELECT DISTINCT CASE kind
            WHEN 'research-run-v1' THEN json_type(payload,'$.record.practice')
            WHEN 'research-report-v1' THEN json_type(payload,'$.report.practice')
            WHEN 'discovery-state-v1' THEN json_type(payload,'$.item.practice')
            WHEN 'industry-v1' THEN json_type(payload,'$.topic.practice')
            WHEN 'experiment-frozen-v1' THEN json_type(payload,'$.snapshot.plan.practice')
            END FROM notes WHERE kind IN ('research-run-v1','research-report-v1',
                'discovery-state-v1','industry-v1','experiment-frozen-v1')"""):
        desk.check(row[0] in ('true','false') and (practice is None or practice is (row[0]=='true')),
                   '研究档案与资料区不符。')
        practice=row[0]=='true'
    return practice


def check_studies(db, practice=None, *, restoring=False):
    # The host may send an older unlabelled ZIP. All scoped records must still agree.
    from investment import discovery, experiment_archive, industry, research_archive
    try:
        practice=study_zone(db,practice)
        research_archive.validate_archive(db,restoring=restoring,practice=practice)
        discovery.validate_archive(db,practice)
        industry.validate_archive(db,practice)
        experiment_archive.validate_archive(db,practice)
    except (KeyError,IndexError,TypeError,AttributeError,ArithmeticError,RecursionError):
        raise ValueError('无法核对研究档案或关联资料。') from None


def archive(base):
    if not (base / PATH).is_file():
        return None
    # Export plain rows in a consistent read transaction, never SQL from the archive.
    with connect(base) as db:
        db.execute('BEGIN')
        check_schema(db)
        # The public backup writer supplies the live root explicitly. Bind that
        # export to the active zone, leaving independent staging copies unassigned.
        practice=getattr(desk.ZONE,'practice',False) if base==desk.root() else None
        check_studies(db,practice)
        raw = bytearray()
        for chunk in export_chunks(db):
            desk.check(len(raw)+len(chunk)<=LIMIT,'投资数据超出单次备份容量，未截断记录。')
            raw.extend(chunk)
    return bytes(raw)


def archive_json(raw):
    def unique(pairs):
        obj=dict(pairs)
        desk.check(len(obj)==len(pairs),'投资备份包含重复字段。')
        return obj

    def finite(number):
        value=float(number)
        desk.check(math.isfinite(value),'投资备份包含无效数值。')
        return value

    return json.loads(raw,object_pairs_hook=unique,parse_constant=finite,parse_float=finite)


def restore(base, raw, *, practice=None):
    desk.check(practice is None or type(practice) is bool,'请核对投资恢复资料区。')
    desk.check(isinstance(raw,(bytes,bytearray,str)),'投资备份类型不正确。')
    desk.check(len(raw.encode() if isinstance(raw,str) else raw)<=LIMIT,'投资备份超出容量。')
    try:
        _restore_rows(base,archive_json(raw),practice)
    except (KeyError,IndexError,TypeError,AttributeError,ArithmeticError,RecursionError):
        raise ValueError('投资备份记录损坏，未恢复。') from None


def _restore_rows(base, rows, practice):
    desk.check(isinstance(rows,dict),'投资备份无效。')
    if 'version' in rows or 'format' in rows:
        desk.check(rows.pop('format',None)==FORMAT and type(rows.get('version')) is int
                   and rows.pop('version')==VERSION,'不支持的投资备份版本。')
    desk.check(isinstance(rows, dict) and set(rows) == set(TABLES), '投资备份表结构不正确。')
    with connect(base) as db:
        db.execute('BEGIN IMMEDIATE')
        check_schema(db)
        desk.check(not any(db.execute('SELECT 1 FROM '+n+' LIMIT 1').fetchone() for n in TABLES),
                   '仅可恢复到空投资库。')
        for name in TABLES:
            count = len(db.execute('SELECT * FROM '+name+' LIMIT 0').description)
            desk.check(isinstance(rows[name], list) and all(isinstance(r, list) and len(r) == count
                       and all(type(v) in (str,int,float,type(None)) for v in r)
                       for r in rows[name]), '投资备份记录无效。')
            db.executemany('INSERT INTO '+name+' VALUES ('+','.join('?'*count)+')', rows[name])
        for row in db.execute('SELECT * FROM instruments'):
            symbol(row['code'])
            desk.check(row['kind'] == ('index' if row['code'] in INDEX else 'stock'), '投资标的无效。')
        for row in db.execute('SELECT * FROM prices'):
            validate(row['day'], row['open'], row['high'], row['low'], row['close'], row['volume'])
        for row in db.execute('SELECT payload FROM events UNION ALL SELECT payload FROM notes'):
            desk.check(isinstance(archive_json(row[0]), dict), '投资材料无效。')
        for row in db.execute('SELECT * FROM events'):
            event_versions(row['code'], row['ident'], json.loads(row['payload']))
        for row in db.execute("SELECT * FROM notes WHERE kind='price-revision'"):
            price_revision(row)
        for row in db.execute("SELECT DISTINCT code FROM notes WHERE kind='statement-v1'"):
            from investment import statements
            statements.history(db,row[0])
        for row in db.execute("SELECT DISTINCT code FROM notes WHERE kind='valuation-input-v1'"):
            from investment import valuation
            valuation.inputs(db,row[0])
        if db.execute("SELECT 1 FROM notes WHERE kind IN ('sample-input-v1','sample-frozen-v1') LIMIT 1").fetchone():
            from investment import samples
            samples.validate_archive(db)
        if db.execute("SELECT 1 FROM notes WHERE kind='auction-replay-v1' LIMIT 1").fetchone():
            from investment import matching
            matching.validate_archive(db)
        if db.execute("SELECT 1 FROM notes WHERE kind='strategy-run-v1' LIMIT 1").fetchone():
            from investment import strategy
            strategy.validate_archive(db)
        if db.execute("SELECT 1 FROM notes WHERE kind IN ('hypothesis-v1','hypothesis-review-v1') LIMIT 1").fetchone():
            from investment import hypothesis
            hypothesis.validate_archive(db)
        if db.execute("SELECT 1 FROM notes WHERE kind IN ('paper-account-v1','paper-event-v1') LIMIT 1").fetchone():
            from investment import paper
            paper.validate_archive(db)
        watch_settings(db)
        if db.execute("SELECT 1 FROM notes WHERE kind IN ('wire-v1','wire-link-v1')").fetchone():
            from investment import wire
            wire.validate(db)
        if db.execute("SELECT 1 FROM notes WHERE kind='ledger' OR id='private-portfolio-v1'").fetchone():
            from investment import vault
            vault.read(db)
        if db.execute("SELECT 1 FROM notes WHERE kind IN ('signal','tracker') LIMIT 1").fetchone():
            from investment import alerts
            alerts.validate_archive(db)
        for row in db.execute("SELECT code,payload FROM notes WHERE kind='filing'"):
            doc = json.loads(row['payload'])
            desk.check(doc.get('code')==row['code'] and re.fullmatch('[a-f0-9]{64}',doc.get('digest','')),
                       '投资原件引用无效。')
        check_studies(db,practice,restoring=True)
        desk.check(not db.execute('PRAGMA foreign_key_check').fetchone(),'投资备份存在失效引用。')


def fetch(url):
    # URLs are constructed exclusively by the providers below. No redirects or cookies.
    args = ['/usr/bin/curl', '-q', '--proto', '=https', '-fsS', '--globoff',
            '--max-time', '12', '--connect-timeout', '5', '--max-filesize', '4000000', '--url', url]
    with gate:
        p = subprocess.run(args, capture_output=True, timeout=15)
    desk.check(not p.returncode and 0 < len(p.stdout) <= 4000000, '行情源暂时无响应')
    return json.loads(p.stdout)


def validate(day, opening, high, low, close, volume):
    desk.check(date.fromisoformat(day).isoformat() == day and all(math.isfinite(x) for x in
               (opening, high, low, close)) and 0 < low <= min(opening, close)
               and max(opening, close) <= high <= 1e8 and isinstance(volume, int)
               and 0 <= volume <= 2**53-1, '日线数值无效')


def share_factor(code, provider):
    # Tencent STAR Market responses already use shares, even in their daily feed.
    return 1 if code.endswith('.HK') or (provider=='腾讯证券' and code.startswith('68') and code.endswith('.SH')) else 100


def parse(code, provider, data, now):
    num, market = symbol(code)
    if provider == '腾讯证券':
        key = market.lower()+num
        obj = data['data'][key]
        quote = obj['qt'][key]
        desk.check(data['code'] == 0 and quote[2] == num, '行情代码不符')
        name, raw = quote[1], obj['day']
    else:
        obj = data['data']
        desk.check(data['rc'] == 0 and obj['code'] == num and
                   str(obj['market']) == market_id(market), '行情代码不符')
        name, raw = obj['name'], [s.split(',') for s in obj['klines']]
    desk.check(isinstance(name, str) and 0 < len(name.strip()) < 60, '证券名称无效')
    bars, seen, actions = [], set(), []
    # Daily feeds may include a live, unfinished bar. Use a conservative local cutoff.
    cutoff = now.date() - timedelta(days=int(now.hour < (17 if market == 'HK' else 16)))
    for item in raw:
        day, opening, close, high, low, volume = item[:6]
        observed = date.fromisoformat(day)
        desk.check(observed <= now.date() and day not in seen, '行情日期重复或超前')
        seen.add(day)
        if observed > cutoff:
            continue
        amount = Decimal(str(volume)) * share_factor(code,provider)
        desk.check(amount.is_finite() and 0 <= amount <= 2**53-1 and amount == amount.to_integral_value(), '成交量口径异常')
        bar = (day, float(opening), float(high), float(low), float(close), int(amount))
        validate(*bar)
        bars.append(bar)
        for extra in item[6:]:
            if isinstance(extra, dict) and extra.get('FHcontent') and extra.get('cqr') == day:
                actions.append((day, str(extra['FHcontent'])[:180]))
    desk.check(bool(bars), '暂无已完成的日线')
    return name.strip(), sorted(bars), actions


def market_id(market):
    return {'HK': '116', 'SH': '1', 'SZ': '0', 'BJ': '0'}[market]


def urls(code, count):
    num, market = symbol(code)
    yield '腾讯证券', ('https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+
                      market.lower()+num+',day,,,'+str(count)+',')
    if code not in INDEX:
        yield '东方财富', 'https://push2his.eastmoney.com/api/qt/stock/kline/get?'+urlencode(dict(
            secid=market_id(market)+'.'+num, klt=101, fqt=0, end=20500101, lmt=count,
            fields1='f1,f2,f3,f4,f5,f6', fields2='f51,f52,f53,f54,f55,f56,f57'), safe=',')


def log(db, code, at, source, count, warning):
    db.execute('INSERT INTO updates(code,at,provider,count,warning) VALUES(?,?,?,?,?)',
               (code, at, source, count, warning))
    db.execute('DELETE FROM updates WHERE id <= (SELECT max(id) FROM updates)-1000')


def price_revision(row):
    value = json.loads(row['payload'])
    validate(row['asof'], *(value[k] for k in ('open','high','low','close','volume')))
    desk.check(value['date']==row['asof'] and isinstance(value['provider'], str) and
               datetime.fromisoformat(value['acquired']).tzinfo is not None and
               row['id']==investment.fingerprint([row['code'], value]), '历史行情版本不匹配。')
    return value


def write_prices(db, code, bars, source, at):
    # Keep the first observation time on identical refreshes. Only changes incur history rows.
    prior = {r['date']: dict(r) for r in db.execute("""SELECT day AS date,open,high,low,close,
             volume,provider,fetched AS acquired FROM prices WHERE code=? AND day BETWEEN ? AND ?""",
             (code,bars[0][0],bars[-1][0]))}
    changes = []
    for bar in bars:
        old = prior.get(bar[0])
        if old:
            if (*bar,source)==tuple(old[k] for k in ('date','open','high','low','close','volume','provider')):
                continue
            desk.check(old['acquired']<=at, '本机时间早于已有行情版本，请校对时钟。')
            db.execute('INSERT OR IGNORE INTO notes VALUES(?,?,?,?,?,?)',
                       (investment.fingerprint([code,old]),code,bar[0],at,'price-revision',
                        json.dumps(old, ensure_ascii=False)))
        changes.append((code,*bar,source,at))
    db.executemany('INSERT OR REPLACE INTO prices VALUES(?,?,?,?,?,?,?,?,?)', changes)


def refresh(code, full=False, tracked=False):
    num, market = symbol(code)
    now = clock()
    at = now.isoformat()
    with locks[hash((str(desk.root()), code)) % len(locks)]:
        with connect() as db:
            last = db.execute('SELECT max(day) FROM prices WHERE code=?', (code,)).fetchone()[0]
            old = db.execute('SELECT fetched,active FROM instruments WHERE code=?', (code,)).fetchone()
            if old and old[1] and not full and (now-datetime.fromisoformat(old[0])).total_seconds() < 90:
                return dict(code=code, ok=True, cached=True, day=last)
        count = 45 if not full and last and (now.date()-date.fromisoformat(last)).days < 30 else 510
        warnings = []
        for source, url in urls(code, count):
            try:
                name, bars, actions = parse(code, source, fetch(url), now)
                if last:
                    desk.check(bars[-1][0] >= last, '返回行情早于缓存')
                    desk.check(bars[0][0] <= last, '回补区间未覆盖缓存末日')
                if len(bars) < 2 and not last:
                    raise ValueError('可用历史不足两日')
                break
            except (ValueError, TypeError, IndexError, KeyError, ArithmeticError, OSError,
                    subprocess.TimeoutExpired, AttributeError) as exc:
                reason = str(exc) if type(exc) is ValueError and re.fullmatch('[一-龥]+', str(exc)) else '接口或数据异常'
                warnings.append(source+' · '+reason)
        else:
            with connect() as db:
                log(db, code, at, '', 0, '，'.join(warnings))
            return dict(code=code, ok=False, day=last, warning='，'.join(warnings))
        kind = 'index' if code in INDEX else 'stock'
        with connect() as db:
            db.execute('BEGIN IMMEDIATE')
            if tracked:
                desk.check(db.execute('SELECT 1 FROM instruments WHERE code=? AND active=1',(code,)).fetchone(),
                           '标的已归档，停止自动刷新。')
            if kind == 'stock' and not db.execute('SELECT 1 FROM instruments WHERE code=? AND active=1', (code,)).fetchone():
                desk.check(db.execute("SELECT count(*) FROM instruments WHERE kind='stock' AND active=1").fetchone()[0]
                           < MAX_STOCKS, '股票池最多 40 只，请先归档不跟踪的标的。')
            db.execute("""INSERT INTO instruments VALUES(?,?,?,?,?,?,1)
                       ON CONFLICT(code) DO UPDATE SET name=excluded.name, provider=excluded.provider,
                       fetched=excluded.fetched, active=1""",
                       (code, name, 'HKD' if market == 'HK' else 'CNY', kind, source, at))
            write_prices(db,code,bars,source,clock().isoformat())
            for day, action in actions:
                doc = dict(date=day, time='00:00', title='除权除息 · '+action, kind='公司',
                           label='息', source=source, text='日期为除权除息日。日线采用不复权价格，跨日变化可能包含分配影响。')
                write_event(db,code,'ex-'+day,doc,'date')
            log(db, code, at, source, len(bars), '，'.join(warnings))
        return dict(code=code, ok=True, provider=source, day=bars[-1][0], count=len(bars),
                    warning='，'.join(warnings))


def clean_watch(data):
    desk.check(isinstance(data,dict) and type(data.get('rev')) is int and data['rev']>=0
               and type(data.get('pin')) is bool and type(data.get('rank')) is int
               and 0<=data['rank']<=9999 and isinstance(data.get('groups'),list)
               and len(data['groups'])<=12,'自选参数无效。')
    groups=list(dict.fromkeys(desk.clean(x,16) for x in data['groups']))
    alias=desk.clean(data.get('alias',''),32)
    desk.check(all(x and not re.search(r'[,，、\x00-\x1f]',x) for x in groups)
               and not re.search(r'[\x00-\x1f]',alias),'请核对分组与别名。')
    return dict(rev=data['rev'],pin=data['pin'],rank=data['rank'],groups=groups,alias=alias)


def watch_settings(db):
    settings={}
    for row in db.execute("SELECT id,code,payload FROM notes WHERE kind='watch'"):
        code=row['code']
        symbol(code)
        desk.check(row['id']=='watch:'+code and code not in INDEX,'自选证券身份不匹配。')
        settings[code]=clean_watch(json.loads(row['payload']))
    return settings


def save_watch(d):
    code=d.get('code')
    symbol(code)
    item=clean_watch(d)
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        desk.check(db.execute("SELECT 1 FROM instruments WHERE code=? AND kind='stock' AND active=1",
                              (code,)).fetchone(),'该标的未跟踪或已休眠。')
        old=watch_settings(db).get(code)
        desk.check(item['rev']==(old['rev'] if old else 0),'自选设置已变化，请重新读取行情库。')
        item['rev']+=1
        now=clock().isoformat()
        db.execute("""INSERT INTO notes VALUES(?,?,?,?,?,?)
                      ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,created=excluded.created,
                      asof=excluded.asof WHERE notes.kind='watch' AND notes.code=excluded.code""",
                   ('watch:'+code,code,now[:10],now,'watch',json.dumps(item,ensure_ascii=False)))
        desk.check(db.execute('SELECT changes()').fetchone()[0]==1,'自选记录冲突。')
    return item


def research_pool(db):
    """Use the caller's transaction so a discovery and its evidence agree."""
    stocks, indices = [], []
    for row in db.execute('SELECT * FROM instruments WHERE active=1 ORDER BY rowid'):
        code = row['code']
        size = 65 if code in INDEX else 1500
        bars = [dict(x) for x in db.execute("""SELECT day AS date,open,high,low,close,volume,provider,fetched AS acquired
                FROM prices WHERE code=? ORDER BY day DESC LIMIT ?""", (code, size))][::-1]
        if not bars:
            continue
        by_day = {b['date']:b for b in bars}
        for past in db.execute("""SELECT * FROM notes WHERE kind='price-revision'
                               AND code=? AND asof>=? ORDER BY rowid""", (code,bars[0]['date'])):
            if past['asof'] in by_day:
                by_day[past['asof']].setdefault('earlier',[]).append(price_revision(past))
        item = dict(row, bars=bars, adjust='不复权')
        if code in INDEX:
            indices.append(item)
        else:
            import invest_filings
            item['events'] = materials(db, code)
            item['filings'] = invest_filings.catalogue(db, code)
            item['library'] = list(invest_filings.listings(item))
            stocks.append(item)
    import invest_ai
    invest_ai.scan(stocks, indices, db)
    return stocks, indices


def snapshot():
    with connect() as db:
        db.execute('BEGIN')
        stocks, indices = research_pool(db)
        import invest_ai
        agenda=invest_ai.agenda_snapshot(db,stocks)
        import invest_brief
        daily=invest_brief.overview(db,stocks)
        runs = [dict(x) for x in db.execute('SELECT * FROM updates ORDER BY id DESC LIMIT 50')]
        dormant = [dict(r) for r in db.execute("SELECT code,name FROM instruments WHERE active=0 AND kind='stock'")]
        inactive = [r['code'] for r in dormant]
        watch = watch_settings(db)
    return dict(stocks=stocks, indices=indices, agenda=agenda, daily=daily, runs=runs, inactive=inactive,
                defaults=DEFAULTS, benchmarks=INDEX, now=clock().isoformat(),watch=watch,dormant=dormant)


def event_versions(code, uid, payload):
    versions = []
    for raw in [*payload.get('earlier', []), payload]:
        doc = event_payload(raw)
        meta = raw.get('evidence')
        if not meta:
            entry = investment.observation(code,uid,doc,precision='unknown')
        else:
            at = datetime.fromisoformat(meta['acquired']) if meta['acquired'] else None
            desk.check(not at or at.tzinfo is not None, '材料时点缺少时区。')
            desk.check(meta.get('precision') in ('minute','date','unknown'), '材料时间精度无效。')
            entry = investment.observation(code,uid,doc,at,precision=meta['precision'],earlier=versions)
            desk.check(meta==entry['evidence'], '投资材料与版本指纹不符。')
        versions.append(entry)
    return versions


def write_event(db, code, uid, raw, precision='minute'):
    doc = event_payload(raw)
    previous = db.execute('SELECT payload FROM events WHERE code=? AND ident=?',(code,uid)).fetchone()
    versions = event_versions(code,uid,json.loads(previous[0])) if previous else []
    if versions:
        old = versions[-1]
        # HK cumulative feeds use collection time in place of a publication timestamp.
        same = all(old.get(k)==v for k,v in doc.items()
                   if not (precision=='unknown' and k in ('date','time')))
        if same and old['evidence']['acquired']:
            return dict(old, earlier=versions[:-1])
    now = clock()
    if versions and versions[-1]['evidence']['acquired']:
        desk.check(now.isoformat()>=versions[-1]['evidence']['acquired'], '本机时间早于已有材料版本。')
    current = investment.observation(code,uid,doc,now,precision=precision,earlier=versions)
    current['earlier'] = versions
    db.execute('INSERT OR REPLACE INTO events VALUES(?,?,?,?,?)',
               (code,uid,doc['date']+' '+doc['time'],doc['source'],json.dumps(current,ensure_ascii=False)))
    return current


def materials(db, code, cutoff=None):
    result = []
    for row in db.execute('SELECT ident,payload FROM events WHERE code=? ORDER BY published DESC',(code,)):
        versions = event_versions(code,row[0],json.loads(row[1]))
        if cutoff is None:
            result.append(dict(versions[-1],earlier=versions[:-1]))
            if len(result)==300:
                break
        else:
            selected = investment.as_of(versions,cutoff)
            if selected:
                result.append(selected)
    return sorted(result,key=lambda x:(x['date'],x['time']),reverse=True)


def action(d):
    op = d['op']
    if op == 'investStore':
        return snapshot()
    code = d.get('code')
    symbol(code)
    if op == 'investDisclose':
        import invest_disclosure
        counts=invest_disclosure.sync(code)
        if d.get('countsOnly') is True:
            return counts
        data=snapshot()
        stock=next((s for s in data['stocks'] if s['code']==code),None)
        desk.check(stock,'该标的已归档。')
        return dict(counts,events=stock['events'],research=stock['research'],library=stock['library'],daily=data['daily'])
    if op == 'investMaterial':
        return save_event(code,d)
    if op == 'investSync':
        return refresh(code, d.get('full') is True)
    if op == 'investArchive':
        desk.check(code not in INDEX, '无法归档指数。')
        with connect() as db:
            db.execute('UPDATE instruments SET active=0 WHERE code=?', (code,))
        return snapshot()
    raise ValueError('未知投资操作。')


def event_payload(event):
    day = event['date']
    stamp = day+' '+event['time']
    desk.check(datetime.strptime(stamp, '%Y-%m-%d %H:%M').strftime('%Y-%m-%d %H:%M') == stamp,
               '材料时间无效。')
    kind = event['kind']
    desk.check(kind in ('财报','订阅','公司'), '不支持的材料类型。')
    doc = dict(date=day, time=event['time'], kind=kind, label='财' if kind=='财报' else '讯',
               source=desk.clean(event['source'], 200), title=desk.clean(event['title'], 300),
               text=desk.clean(event['text'], 1600))
    desk.check(doc['title'] and doc['source'], '材料缺少标题或来源。')
    if event.get('url'):
        url = desk.clean(event['url'], 1500)
        desk.check(re.fullmatch(r'https://[a-zA-Z0-9.-]+/[^\s<>\\]*', url), '原文地址无效。')
        doc['url'] = url
    if kind == '财报':
        nums = event['data']
        if event.get('start'):
            from invest_disclosure import UNITS
            desk.check(date.fromisoformat(event['start'])<=date.fromisoformat(event['term'])<=date.fromisoformat(day)
                       and event['unit'] in UNITS and isinstance(nums,list) and len(nums)==3 and
                       all(type(n) in (int,float) and math.isfinite(n) for n in nums),'累计口径无效。')
            return dict(doc,term=event['term'],start=event['start'],unit=event['unit'],data=nums)
        desk.check(re.fullmatch(r'(19|20)\d\d Q[1-4]',event['term']) and
                   event['unit'] in ('CNY','HKD','USD') and isinstance(nums,list) and len(nums)==3
                   and all(type(n) in (int,float) and abs(n)<=1e8 for n in nums), '财报格式无效。')
        doc.update(term=event['term'],unit=event['unit'],data=nums)
    return doc


def save_event(code, data):
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        desk.check(db.execute("SELECT 1 FROM instruments WHERE code=? AND kind='stock'",(code,)).fetchone(),
                   '请先添加该标的。')
        if data.get('remove'):
            uid = data['remove']
            desk.check(re.fullmatch('manual-[a-f0-9]{16}',uid), '仅可移除自己添加的材料。')
            db.execute('DELETE FROM events WHERE code=? AND ident=?',(code,uid))
            return dict(removed=uid)
        desk.check(not data['event'].get('start'),'请录入单季数据。')
        doc = event_payload(data['event'])
        for other in materials(db, code):
            if doc.get('term') and other.get('term') == doc['term']:
                raise ValueError('该季度已录入。')
            if doc.get('url') and other.get('url') == doc['url']:
                return other
        uid = 'manual-'+desk.uid()
        return write_event(db,code,uid,doc)
