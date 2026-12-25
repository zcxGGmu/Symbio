import json
import unittest
from unittest.mock import patch

import desk
import engine
import invest_brief as brief
import invest_reading as reader
import test_invest_filings as fixture
from test_invest_filings import CODE, m, tx
from test_invest_store import BARS


def reply(ref='D2'):
    return json.dumps(dict(findings=[dict(fact='现金流同比下降', why='原因还需核对',
                                         question='是否有其他变化？', refs=[ref])]))


class Brief(unittest.TestCase):
    setUp = fixture.Filings.setUp

    def preview(self):
        return desk.action(dict(op='investBriefPreview'))

    def send(self, ticket):
        return desk.action(dict(op='investBriefGenerate',ticket=ticket))

    def test_local_scan_and_frozen_history(self):
        m.save_event(CODE,dict(event=dict(title='私人笔记',source='私人',date='2026-05-19',
                                          time='16:00',kind='公司',text='不可外传')))
        with patch.object(engine,'scoped_profile',return_value=({'info':{'model':'test'}},'')), patch.object(
                engine,'run',return_value=reply()) as model:
            self.assertFalse(m.snapshot()['daily']['picks'][0]['file'])
            self.assertFalse(desk.action(dict(op='investBriefPrepare'))['failed'])
            p=self.preview()
            self.assertNotIn('私人',p['prompt'])
            self.assertIn('现金流',p['prompt'])
            model.assert_not_called()
            out=self.send(p['ticket'])
            self.assertEqual(out['items'][0]['page'],1)
            daily=m.snapshot()['daily']
            self.assertTrue(daily['picks'][0]['seen'])
            self.assertEqual(daily['history'][0]['id'],out['id'])
            with self.assertRaises(ValueError):
                self.send(p['ticket'])
            desk.action(dict(op='investArchive',code=CODE))
            self.assertEqual(out,desk.action(dict(op='investBriefOpen',id=out['id'])))
            with self.assertRaises(ValueError):
                desk.action(dict(op='investBriefOpen',id=out['id'],practice=True))

    def test_missing_pdf_and_stale_evidence(self):
        self.download.side_effect=ValueError()
        self.assertEqual(len(brief.prepare()['failed']),1)
        def update(route,prompt):
            with patch.object(m,'fetch',return_value=tx(bars=[BARS[0],[*BARS[1][:-1],'501']])):
                m.refresh(CODE, True)
            return reply('M1')
        with patch.object(engine,'scoped_profile',return_value=({'info':{'model':'test'}},'')), patch.object(
                engine,'run',side_effect=update):
            p=self.preview()
            self.assertEqual(len(p['missing']),1)
            self.assertNotIn('现金流',p['prompt'].split('\n')[-1])
            with self.assertRaisesRegex(ValueError,'过期'):
                self.send(p['ticket'])
            self.assertFalse(m.snapshot()['daily']['history'])

    def test_issuer_binding(self):
        items=[dict(id='M1',code='00700.HK',text='收盘'),dict(id='D2',code=CODE,text='现金流')]
        obj=json.loads(reply())
        obj['findings'][0]['refs'].append('M1')
        with self.assertRaisesRegex(ValueError,'跨标的'):
            reader.parse(json.dumps(obj),items,daily=True)
