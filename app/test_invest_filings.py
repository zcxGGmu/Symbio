import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import invest_disclosure as disclosure
import invest_filings as f
import invest_store as m
import restore_backup
from test_invest_store import NOW, tx

CODE = '600519.SH'
UID = 'cn-AN123'
LINK = 'https://data.eastmoney.com/notices/detail/600519/AN123.html'
PDF = b'%PDF-synthetic'
PAGES = json.dumps(dict(pages=[dict(ocr=False, lines=[['公司经营活动现金流量净额同比下降。']]),
                              dict(ocr=True, lines=[['公司营业收入较上年增长。']])]))


class Filings(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        for mock in [patch.object(desk, 'DATA', Path(temp.name)), patch.object(m, 'clock', return_value=NOW),
                     patch.object(f.pdf, 'process', return_value=PAGES), patch.object(f, 'download', return_value=PDF)]:
            self.download = mock.start()
            self.addCleanup(mock.stop)
        with patch.object(m, 'fetch', return_value=tx()):
            m.refresh(CODE)
        self.release = (UID, NOW.replace(tzinfo=None), '公司2026年第一季度报告', LINK, '东方财富')
        with patch.object(disclosure, 'notices', return_value=[self.release]), patch.object(disclosure, 'accounts', return_value={}):
            disclosure.sync(CODE)

    def test_index_only(self):
        link='https://www1.hkexnews.hk/listedco/listconews/sehk/2026/1218/123_c.pdf'
        self.assertEqual(f.pdf_url('00700.HK','hk-123',link),link)
        for bad in (link+'.html',link.replace('.hk/', '.hk.invalid/'),link.replace('2026', '..'),link+'?x'):
            with self.assertRaises(ValueError):
                f.pdf_url('00700.HK','hk-123',bad)
        for uid in ('manual-1', 'cn-AN125', 'hk-123', None):
            with self.assertRaises(ValueError):
                f.collect(CODE, uid)
        self.download.assert_not_called()

    def test_versions_and_backup(self):
        doc = desk.action(dict(op='investFilingCollect',code=CODE,uid=UID))
        self.assertTrue(doc['report'])
        self.assertEqual(doc, f.collect(CODE, UID))
        self.download.assert_called_once_with('https://pdf.dfcfw.com/pdf/H2_AN123_1.pdf')
        self.assertEqual(doc, f.collect(CODE, UID, True))
        self.download.return_value = PDF+b'2'
        revised = f.collect(CODE, UID, True)
        self.assertNotEqual(doc['digest'], revised['digest'])
        self.assertEqual(m.snapshot()['stocks'][0]['filings'],[revised,doc])
        args=dict(op='investFilingOpen',id=doc['id'])
        with self.assertRaises(ValueError):
            desk.action(dict(args,practice=True))
        with self.assertRaises(ValueError):
            desk.action(dict(args,op='investFilingImage',page=3))
        restored = restore_backup.restore(desk.backup()['path'], desk.DATA/'copy')
        with patch.object(desk, 'DATA', restored):
            self.assertEqual(desk.action(args)['doc']['ocr'], [2])
            self.assertEqual(f.original(restored,doc['digest']),PDF)
            f.path(restored,doc['digest']).write_bytes(PDF+b'3')
            with self.assertRaisesRegex(ValueError, '指纹'):
                desk.action(args)

    def test_failed_extract(self):
        with patch.object(f.pdf,'process',side_effect=ValueError):
            with self.assertRaises(ValueError):
                f.collect(CODE, UID)
        self.assertEqual(m.snapshot()['stocks'][0]['filings'],[])
