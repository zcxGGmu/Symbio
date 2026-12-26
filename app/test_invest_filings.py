import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import invest_disclosure as disclosure
import invest_filings as f
import invest_store as m
import invest_reading as reading
from ai_mock import mock_text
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

    def test_revised_listing_cannot_reuse_a_superseded_pdf(self):
        first=f.collect(CODE,UID)
        for title in ['修订标题',self.release[2]]:
            notice=(*self.release[:2],title,*self.release[3:])
            with patch.object(disclosure,'notices',return_value=[notice]), patch.object(disclosure,'accounts',return_value={}):
                disclosure.sync(CODE)
        self.assertFalse(m.snapshot()['daily']['picks'][0]['file'])
        with patch.object(f,'download',return_value=PDF+b'-v2'):
            second=f.collect(CODE,UID)
        self.assertNotEqual(second['digest'],first['digest'])
        self.assertEqual(f.read(first['id']),first)

    def test_versions_and_backup(self):
        doc = desk.action(dict(op='investFilingCollect',code=CODE,uid=UID))
        self.assertTrue(doc['report'])
        with self.assertRaisesRegex(ValueError,'换版'):
            desk.action(dict(op='investFilingImage',id=doc['id'],expectedDigest='0'*64))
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

    def test_citations_need_exact_span_and_ticket(self):
        import engine
        doc = f.collect(CODE, UID)
        args = dict(id=doc['id'],op='investReadingPreview')
        route = {'info':{'model':'test'}}
        finding = dict(fact='有变化',why='影响不明',question='收入可持续吗',refs=['P2'])
        with patch.object(engine, 'scoped_profile', return_value=(route, 'test')), patch.object(
                engine, 'run', return_value=json.dumps(dict(findings=[finding]))) as run:
            p = desk.action(args)
            self.assertFalse(p['coverage']['partial'])
            run.assert_not_called()
            send = dict(args,op='investReadingGenerate',ticket=p['ticket'])
            with self.assertRaisesRegex(ValueError, '预览'):
                desk.action(dict(send,page=1))
            send['ticket'] = desk.action(args)['ticket']
            out = desk.action(send)
            self.assertEqual(out['items'][0]['page'],2)
            self.assertTrue(out['items'][0]['ocr'])
            self.assertIn('公司营业收入',out['items'][0]['text'])
            bad = dict(finding, fact='增长9%')
            for invalid in (dict(finding,refs=[]),dict(finding,refs=['P3']),bad):
                run.return_value = json.dumps(dict(findings=[invalid]))
                with self.assertRaises(ValueError):
                    desk.action(dict(send,ticket=desk.action(args)['ticket']))
            run.return_value = json.dumps(dict(findings=[bad,finding]))
            out = desk.action(dict(send,ticket=desk.action(args)['ticket']))
            self.assertEqual(out['rejected'],1)
            self.assertEqual(len(out['findings']),1)
            self.assertEqual(len(desk.action(dict(args,op='investFilingOpen'))['history']),2)

    def test_partial_pages_and_offsets(self):
        import invest_reading as reader
        doc = f.collect(CODE, UID)
        text = ('变动原因。现金流下降。\n'*700).strip()
        with patch.object(f,'extract',return_value=[dict(page=1,text=text,ocr=False)]):
            chunks, scope = reader.excerpts(doc, 800)
            self.assertTrue(scope['partial'])
            self.assertLessEqual(scope['chars'],800)
            self.assertTrue(chunks)
            for x in chunks:
                self.assertTrue(text.startswith(x['text'],x['offset']))
        self.assertEqual(reader.numbers('同比-10.5％，1,000'),{'-10.5%','1000'})

    def test_numeric_claims_cannot_mix_periods_units_or_columns(self):
        sources=[dict(id='P1',code=CODE,text='2025年营收100万元。归母净利润为−10.5％。表格 10 20'),
                 dict(id='P2',code=CODE,text='2024年营收80亿元。2025年营收100万港元。')]
        def check(fact,refs=('P1','P2')):
            item=dict(fact=fact,refs=refs,why='需要复核',question='是否有季节性影响？')
            return reading.parse(json.dumps(dict(findings=[item])),sources)
        self.assertEqual(check('2025 年营收 100 万元。')[1],0)
        self.assertEqual(check('归母净利润为-10.5%')[1],0)
        for bad in ['2024年营收100万元','2025年营收100亿元','2025年营收100万美元',
                    '归母净利润为10.5%','归母净利润为-10.5','表格1020','营收增长25%',
                    '00700.HK 营收100万元','经营现金流有所下降','2025年营收100万元，净利润100万元']:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                check(bad)
        with self.assertRaises(ValueError):
            check('2025年营收100万港元',['P1'])
        self.assertEqual(reading.parse('{"findings":[]}',sources),([],0))
        with self.assertRaises(ValueError):
            reading.parse(json.dumps(dict(findings=[dict(fact='现金流增长',why='待查',question='原因',refs=['P1'])])),
                          [dict(id='P1',code=CODE,text='经营现金流同比下降。')])

    def test_pdf_replacement_during_generation_and_historical_reopen(self):
        old=f.collect(CODE,UID)
        args=dict(op='investReadingPreview',id=old['id'])
        reply=json.dumps(dict(findings=[dict(fact='现金流同比下降',why='原因待核',question='为何下降',refs=['P1'])]))
        def replace(*args,**kwargs):
            with patch.object(f,'download',return_value=PDF+b'v2'):
                f.collect(CODE,UID,True)
            return reply
        with mock_text(reply) as send:
            preview=desk.action(args)
            send.side_effect=replace
            with self.assertRaisesRegex(ValueError,'原件或公告已变更'):
                desk.action(dict(args,op='investReadingGenerate',ticket=preview['ticket']))
            self.assertFalse(reading.history(old))
            send.side_effect=None
            ticket=desk.action(args)['ticket']
            saved=desk.action(dict(args,op='investReadingGenerate',ticket=ticket))
        self.assertTrue(reading.audited(saved))
        self.assertEqual(saved['items'][0]['digest'],old['digest'])
        self.assertEqual(saved['items'][0]['file'],old['id'])
