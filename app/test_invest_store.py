import tempfile
import sqlite3
import json
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

import desk
import invest_store as m
import invest_disclosure as disclosure
import investment
import restore_backup

NOW = datetime(2026, 5, 19, 18, tzinfo=m.CN)
BARS = [['2026-05-18','10','11','12','9','521'],['2026-05-19','11','12','13','10','355']]


def tx(key='sh600519', bars=BARS):
    return {'code': 0, 'data': {key: {'qt': {key: ['1','标的',key[2:]]}, 'day':bars}}}


def em():
    return {'rc':0, 'data':dict(code='600519', market=1, name='标的', klines=[','.join(b) for b in BARS])}


class InvestmentStore(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        for manager in [patch.object(desk, 'DATA', Path(temp.name)), patch.object(m, 'clock', return_value=NOW)]:
            manager.start()
            self.addCleanup(manager.stop)

    def test_provider_units_and_cutoff(self):
        for key, code, amount in [('sz000001','000001.SZ',35500), ('hk00700','00700.HK',355)]:
            _, rows, _ = m.parse(code,'腾讯证券',tx(key),NOW)
            self.assertEqual(rows[-1][1:], (11,13,10,12,amount))
            self.assertEqual(len(m.parse(code,'腾讯证券',tx(key),NOW.replace(hour=14))[1]), 1)
        self.assertEqual(m.parse('600519.SH','东方财富',em(), NOW)[1][-1][-1], 35500)
        for bad in ('600519.SZ', '000001.HK', 'sh600519', '600519.SH&url=', '700.HK', '../'):
            with self.assertRaises(ValueError):
                m.symbol(bad)

    def test_fallback_rollback_no_duplicates_and_backup(self):
        code = '600519.SH'
        with patch.object(m,'fetch',side_effect=[ValueError(),em()]):
            self.assertEqual(m.refresh(code)['provider'], '东方财富')
        with patch.object(m,'fetch',return_value=tx()) as call:
            self.assertTrue(m.refresh(code)['cached'])
            call.assert_not_called()
            self.assertTrue(m.refresh(code, True)['ok'])
        with patch.object(m,'fetch',side_effect=[tx(bars=BARS+[BARS[0]]), None]):
            self.assertFalse(m.refresh(code, True)['ok'])
        saved = desk.action(dict(op='investStore'))['stocks']
        self.assertEqual(len(saved[0]['bars']), 2)
        self.assertFalse(desk.action(dict(op='investStore', practice=True))['stocks'])
        dest = restore_backup.restore(desk.backup()['path'], desk.DATA/'restored')
        desk.action(dict(op='investArchive',code=code))
        self.assertFalse(m.snapshot()['stocks'])
        with patch.object(desk,'DATA',dest):
            self.assertEqual(m.snapshot()['stocks'],saved)

    def test_reject_bad_rows(self):
        for bad in [('2026-05-20',11,12,13,10,200),('2026-05-19',0,10,10,9,2),
                    ('2026-05-19',11,12,13,10,-4),('2026-05-19',11,'nan',13,10,2)]:
            with self.assertRaises(ValueError):
                m.parse('600519.SH','腾讯证券',tx(bars=[bad]),NOW)

    def test_archive_is_not_sql(self):
        with self.assertRaises(ValueError):
            m.restore(desk.DATA, b'{"other":[]}')

    def test_legacy_migration_is_atomic_and_repeatable(self):
        path=desk.DATA/m.PATH
        path.parent.mkdir()
        with sqlite3.connect(path) as db:
            db.executescript(m.SCHEMA)
            db.execute("INSERT INTO instruments VALUES('600519.SH','甲','CNY','stock','旧库','2026-05-18',1)")
        def interrupted(db):
            db.execute('CREATE INDEX partial ON prices(day)')
            raise ValueError('模拟中断')
        with patch.object(m,'migration_one',side_effect=interrupted), self.assertRaisesRegex(ValueError,'中断'):
            with m.connect():
                pass
        with sqlite3.connect(path) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0],0)
            self.assertIsNone(db.execute("SELECT 1 FROM sqlite_master WHERE name='partial'").fetchone())
        for _ in range(2):
            with m.connect() as db:
                self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0],m.VERSION)
                self.assertEqual(db.execute('SELECT count(*) FROM instruments').fetchone()[0],1)
        copies=list(path.parent.glob('market.pre-v1-*.sqlite3'))
        self.assertEqual(len(copies),2)
        with sqlite3.connect(copies[0]) as db:
            self.assertEqual(db.execute('SELECT name FROM instruments').fetchone()[0],'甲')
        with sqlite3.connect(path) as db:
            db.execute('PRAGMA user_version=999')
        with self.assertRaisesRegex(ValueError,'版本过新'):
            m.archive(desk.DATA)

    def test_wal_migration_keeps_committed_changes_and_only_one_copy(self):
        from concurrent.futures import ThreadPoolExecutor
        from contextlib import closing
        path=desk.DATA/m.PATH
        path.parent.mkdir()
        with closing(sqlite3.connect(path)) as writer:
            writer.execute('PRAGMA journal_mode=WAL')
            writer.executescript(m.SCHEMA)
            writer.execute("INSERT INTO instruments VALUES('00700.HK','合成','HKD','stock','旧库','2026-05-18',0)")
            writer.commit()
            def open_once(_):
                with m.connect(desk.DATA) as db:
                    return tuple(db.execute('SELECT code,active FROM instruments').fetchone())
            with ThreadPoolExecutor(max_workers=4) as workers:
                self.assertEqual(list(workers.map(open_once,range(4))),[('00700.HK',0)]*4)
        copy,=path.parent.glob('market.pre-v1-*.sqlite3')
        with closing(sqlite3.connect(copy)) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0],0)
            self.assertEqual(db.execute('SELECT code,active FROM instruments').fetchone(),('00700.HK',0))

    def test_check_schema_and_keys_even_when_version_matches(self):
        for version in (0,1):
            for altered in ('missing_column','missing_key'):
                base=desk.DATA/(altered+str(version))
                path=base/m.PATH
                path.parent.mkdir(parents=True)
                sql=m.SCHEMA.replace('active INTEGER','hidden INTEGER') if altered=='missing_column' else (
                    m.SCHEMA.replace('id TEXT PRIMARY KEY','id TEXT'))
                with sqlite3.connect(path) as db:
                    db.executescript(sql)
                    db.execute('PRAGMA user_version='+str(version))
                before=path.read_bytes()
                with self.subTest(version=version,altered=altered), self.assertRaisesRegex(ValueError,'结构不兼容'):
                    with m.connect(base):
                        self.fail('unexpected write access')
                self.assertEqual(path.read_bytes(),before)

    def test_archive_versions_capacity_and_rollback(self):
        with patch.object(m,'fetch',return_value=tx()):
            m.refresh('600519.SH')
        raw=m.archive(desk.DATA)
        info=desk.action(dict(op='investCapacity',scene='invest',practice=False))
        self.assertEqual(info['size'],len(raw))
        rows=json.loads(raw)
        self.assertEqual(rows['version'],m.VERSION)
        with patch.object(m,'LIMIT',len(raw)-1):
            with self.assertRaisesRegex(ValueError,'容量'):
                m.archive(desk.DATA)
            with self.assertRaisesRegex(ValueError,'容量'):
                m.restore(desk.DATA/'fail',raw)
        with self.assertRaisesRegex(ValueError,'空投资库'):
            m.restore(desk.DATA,raw)
        with self.assertRaisesRegex(ValueError,'版本'):
            m.restore(desk.DATA/'fail',json.dumps(dict(rows,version=999)))
        legacy={k:rows[k] for k in m.TABLES}
        dest=desk.DATA/'legacy'
        with self.assertRaises(ValueError):
            m.restore(dest,json.dumps(dict(legacy,notes=[['broken']])))
        m.restore(dest,json.dumps(legacy))
        self.assertEqual(m.archive(dest),raw)

    def test_reject_ambiguous_nonfinite_and_damaged_rows_then_restore_again(self):
        with patch.object(m,'fetch',return_value=tx()):
            m.refresh('600519.SH')
        original=m.archive(desk.DATA)
        rows=json.loads(original)
        dest=desk.DATA/'copy'
        invalid=[original[:-1],b'{"notes":[], '+original[1:],b'['*1200+b']'*1200]
        for number in ('NaN','1e999','123456789123456789123456789'):
            invalid.append(original.replace(b'52100',number.encode()))
        for payload in ('{"value":1,"value":2}', '{"value":NaN}', None):
            invalid.append(m.encoded(dict(rows,notes=[['row',None,None,None,'legacy',payload]])))
        for i,bad in enumerate(invalid):
            with self.subTest(i=i),self.assertRaises(ValueError):
                m.restore(dest,bad)
        self.assertEqual(m.archive(desk.DATA),original)
        m.restore(dest,original)
        self.assertEqual(m.archive(dest),original)

    def test_cumulative_revision_cutoffs_and_archived_lineage(self):
        code='600519.SH'
        with patch.object(m,'fetch',return_value=tx()):
            m.refresh(code)
        report=dict(kind='财报',source='摘要',title='一季度',date='2026-04-25',time='23:59',
                    term='2026-03-31',start='2026-01-01',unit='CNY',data=[100,20,10],text='营收 100')
        def ingest(at,doc):
            with patch.object(m,'clock',return_value=at), patch.object(disclosure,'notices',return_value=[]), \
                    patch.object(disclosure,'accounts',return_value={'period-2026-03-31':doc}):
                self.assertEqual(disclosure.sync(code)['accounts'],1)
        revised=NOW+timedelta(days=2)
        ingest(NOW,report)
        ingest(NOW+timedelta(days=1),report)
        ingest(revised,dict(report,data=[130,20,10],text='营收 130'))
        with m.connect() as db:
            self.assertFalse(m.materials(db,code,NOW-timedelta(seconds=1)))
            first=m.materials(db,code,revised-timedelta(seconds=1))[0]
            self.assertEqual(first['data'][0],100)
            self.assertEqual(first['evidence']['published'],'2026-04-25')
            self.assertEqual(first['evidence']['acquired'],NOW.isoformat())
            self.assertNotIn('earlier',first)
            latest=m.materials(db,code,revised)[0]
            self.assertEqual(latest['data'][0],130)
            self.assertEqual(latest['evidence']['revision'],2)
            self.assertNotEqual(first['evidence']['version'],latest['evidence']['version'])
        raw=m.archive(desk.DATA)
        restored=desk.DATA/'restored'
        m.restore(restored,raw)
        with m.connect(restored) as db:
            self.assertEqual(m.materials(db,code)[0]['earlier'],[first])
        corrupt=json.loads(raw)
        payload=json.loads(corrupt['events'][0][-1])
        payload['earlier'][0]['data'][0]=200
        corrupt['events'][0][-1]=json.dumps(payload)
        with self.assertRaisesRegex(ValueError,'版本指纹'):
            m.restore(desk.DATA/'corrupt',json.dumps(corrupt))

    def test_publication_precision_and_unverified_legacy(self):
        code='00700.HK'
        doc=dict(date='2026-05-19',time='23:59',kind='公司',title='公告',source='披露',text='原文')
        day=investment.observation(code,'a',doc,NOW,precision='date')
        self.assertIsNone(investment.as_of([day],NOW))
        self.assertEqual(investment.as_of([day],NOW+timedelta(hours=6)),day)
        seen=investment.observation(code,'a',doc,NOW,precision='unknown')
        self.assertIsNone(seen['evidence']['published'])
        self.assertEqual(investment.as_of([seen],NOW),seen)
        with patch.object(m,'fetch',return_value=tx('hk00700')):
            m.refresh(code)
        with m.connect() as db:
            db.execute('INSERT INTO events VALUES(?,?,?,?,?)',(code,'hk-1',doc['date'],'披露',json.dumps(doc)))
            self.assertFalse(m.materials(db,code,NOW+timedelta(days=2)))
            self.assertIsNone(m.materials(db,code)[0]['evidence']['acquired'])
            current=m.write_event(db,code,'hk-1',doc,'unknown')
            self.assertEqual(current['evidence']['revision'],2)
            same=m.write_event(db,code,'hk-1',dict(doc,time='12:00'),'unknown')
            self.assertEqual(same,current)

    def test_daily_correction_keeps_first_observation_and_backup(self):
        code='600519.SH'
        with patch.object(m,'fetch',return_value=tx()):
            m.refresh(code)
            with patch.object(m,'clock',return_value=NOW+timedelta(days=1)):
                m.refresh(code,True)
        changed=[BARS[0],[*BARS[1][:-1],'499']]
        with patch.object(m,'fetch',return_value=tx(bars=changed)), \
                patch.object(m,'clock',return_value=NOW+timedelta(days=2)):
            m.refresh(code,True)
        bars=m.snapshot()['stocks'][0]['bars']
        self.assertNotIn('earlier',bars[0])
        self.assertEqual(len(bars[1]['earlier']),1)
        self.assertEqual(bars[1]['earlier'][0]['volume'],35500)
        self.assertEqual(bars[1]['earlier'][0]['acquired'],NOW.isoformat())
        self.assertEqual(bars[1]['volume'],49900)
        restored=desk.DATA/'restored'
        m.restore(restored,m.archive(desk.DATA))
        with patch.object(desk,'DATA',restored):
            self.assertEqual(m.snapshot()['stocks'][0]['bars'],bars)

    def test_manual_disclosure(self):
        with patch.object(m, 'fetch', return_value=tx()):
            m.refresh('600519.SH')
        event=dict(title='业绩', source='手工', text='原文', kind='财报', data=[150, 20, 12],
                   term='2025 Q4', date='2026-03-22', time='16:00', unit='CNY')
        saved=m.save_event('600519.SH',dict(event=event))
        self.assertEqual(m.snapshot()['stocks'][0]['events'][0],saved)
        with self.assertRaises(ValueError):
            m.save_event('600519.SH',dict(event=event))
        with self.assertRaises(ValueError):
            m.save_event('600519.SH',dict(event=dict(event,url='file:///x')))
        m.save_event('600519.SH',dict(remove=saved['uid']))
        self.assertFalse(m.snapshot()['stocks'][0]['events'])

    def test_private_watch_preferences_and_dormancy(self):
        code='600519.SH'
        with patch.object(m,'fetch',return_value=tx()):
            m.refresh(code)
        original=m.snapshot()['stocks']
        args=dict(op='investWatch',scene='invest',practice=False,code=code,pin=True,rank=12,
                  rev=0,groups=['长线','观察','长线'],alias='私人标签')
        item=desk.action(args)
        self.assertEqual(item['groups'],['长线','观察'])
        self.assertEqual(item['rev'],1)
        self.assertEqual(m.snapshot()['stocks'],original)
        self.assertNotIn('私人标签',json.dumps(m.snapshot()['daily'],ensure_ascii=False))
        with self.assertRaisesRegex(ValueError,'已变化'):
            desk.action(args)
        for bad in [dict(rev=1,pin='true'),dict(rank=-1),dict(groups=['  ']),dict(groups=['太长'*20]),
                    dict(code='000300.SH'),dict(practice=True),dict(scene='read')]:
            with self.assertRaises(ValueError):
                desk.action(dict(args,**bad))
        archived=desk.action(dict(op='investArchive',code=code))
        self.assertEqual(archived['dormant'],[dict(code=code,name='标的')])
        self.assertEqual(archived['stocks'],[])
        with self.assertRaisesRegex(ValueError,'休眠'):
            desk.action(dict(args,rev=1))
        restored=desk.DATA/'copy'
        m.restore(restored,m.archive(desk.DATA))
        with patch.object(desk,'DATA',restored),patch.object(m,'fetch',return_value=tx()) as fetch:
            m.refresh(code,True)
            self.assertEqual(fetch.call_count,1)
            self.assertEqual(m.snapshot()['watch'][code],item)
            self.assertEqual(m.snapshot()['dormant'],[])
            self.assertEqual(desk.action(dict(args,rev=1,pin=False))['rev'],2)

    def test_hk_currency_and_publication(self):
        import invest_disclosure as d
        base = dict(START_DATE='2025-04-01 00:00:00', REPORT_DATE='2025-09-30 00:00:00')
        row = dict(base, CURRENCY='HKD', OPERATE_INCOME=20e8, HOLDER_PROFIT=3e8, NETCASH_OPERATE=1e8)
        with patch.object(d,'reports',side_effect=[[dict(base,CURRENCY_CODE='USD')],[row]]):
            self.assertEqual(d.accounts('00700.HK', NOW),{})
        with patch.object(d,'reports',side_effect=[[dict(base,CURRENCY_CODE='CNY')],[row]]):
            doc = d.accounts('00700.HK', NOW)['period-2025-09-30']
        self.assertEqual(doc['unit'],'CNY')
        self.assertEqual(doc['start'],'2025-04-01')
        self.assertEqual(doc['data'],[20,3,1])
        self.assertEqual(doc['date'],str(NOW.date()))
        with patch.object(d,'reports',side_effect=[[],[row]]):
            self.assertEqual(d.accounts('00700.HK',NOW),{})

    def test_release_links_and_atomic_ingest(self):
        import invest_disclosure as d
        hk = ('hk-351', NOW.replace(tzinfo=None), '发行人公告', 'https://www1.hkexnews.hk/doc.pdf', '披露易')
        with patch.object(m,'fetch',return_value=tx('hk00700')):
            m.refresh('00700.HK')
        with patch.object(d,'notices',return_value=[hk,hk]), patch.object(d,'accounts',side_effect=ValueError):
            self.assertEqual(d.sync('00700.HK'),dict(notices=1,accounts=None))
        with patch.object(d,'notices',side_effect=KeyError),patch.object(d,'accounts',return_value={}):
            self.assertIsNone(d.sync('00700.HK')['notices'])
        self.assertEqual(m.snapshot()['stocks'][0]['events'][0]['url'],hk[3])
