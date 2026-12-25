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
