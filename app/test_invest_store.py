import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import desk
import invest_store as m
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

    def test_hk_currency_and_publication(self):
        import invest_disclosure as d
        base = dict(START_DATE='2025-04-01 00:00:00', REPORT_DATE='2025-09-30 00:00:00')
        row = dict(base, CURRENCY='HKD', OPERATE_INCOME=20e8, HOLDER_PROFIT=3e8, NETCASH_OPERATE=1e8)
        with patch.object(d,'reports',side_effect=[[dict(base,CURRENCY_CODE='USD')],[row]]):
            doc = d.accounts('00700.HK', NOW)['period-2025-09-30']
        self.assertEqual(doc['unit'],'USD')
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
