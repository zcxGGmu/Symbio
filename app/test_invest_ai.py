import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import desk
import engine
import invest_ai as ai
import invest_store as m
from test_invest_store import NOW, tx, BARS


def answer(ref='E1'):
    parts = {k:dict(text='测试判断',refs=[ref]) for k in ('finding','hypothesis','counter','test')}
    return json.dumps(dict(parts, ask='什么会推翻？'))


class ResearchSession(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        route={'info':{'model':'TEST'},'patch':[]}
        for p in (patch.object(desk,'DATA',Path(temp.name)), patch.object(m,'clock',return_value=NOW),
                  patch.object(engine,'scoped_profile',return_value=(route,'synthetic'))):
            p.start()
            self.addCleanup(p.stop)
        with patch.object(m,'fetch',return_value=tx()):
            m.refresh('600519.SH')
        self.args=dict(code='600519.SH',task='解释变化',question='请解释',items=self.research()['items'])

    def research(self):
        return m.snapshot()['stocks'][0]['research']

    def preview(self):
        return desk.action(dict(self.args,op='investReviewPreview'))

    def generate(self,p):
        return desk.action(dict(self.args,op='investReviewGenerate',ticket=p['ticket']))

    def test_ticket_evidence_and_history(self):
        with patch.object(engine,'run',return_value=answer()) as runner:
            preview=self.preview()
            runner.assert_not_called()
            first=self.generate(preview)
            with self.assertRaisesRegex(ValueError,'预览'):
                self.generate(preview)
            self.args.update(task='跟踪假设',previous=first['id'])
            preview=self.preview()
            self.assertIn('测试判断',preview['prompt'])
            self.assertEqual(self.generate(preview)['previous'],first['id'])
            self.assertEqual(len(self.research()['history']),2)
            self.assertEqual(runner.call_count,2)

    def test_reject_unknown_refs_and_stale_inputs(self):
        with patch.object(engine,'run',return_value=answer('E99')):
            with self.assertRaisesRegex(ValueError,'引用'):
                self.generate(self.preview())
        self.assertEqual(self.research()['history'],[])
        preview=self.preview()
        self.args['question']='其他内容'
        with self.assertRaisesRegex(ValueError,'预览'):
            self.generate(preview)
        self.args['items'][0]['text']='fake'
        with self.assertRaisesRegex(ValueError,'更新'):
            self.preview()

    def test_new_observations_trigger_review(self):
        with patch.object(engine,'run',return_value=answer()):
            self.generate(self.preview())
        with patch.object(m,'fetch',return_value=tx(bars=[BARS[0],[*BARS[1][:-1],'599']])):
            m.refresh('600519.SH',True)
        r=self.research()
        self.assertTrue(r['changed'])
        self.assertNotEqual(r['history'][0]['items'],r['items'])

    def test_exclude_manual_notes_and_nonmatching_reports(self):
        m.save_event('600519.SH',dict(event=dict(title='私人记录',source='本地',
                date='2026-05-19',time='16:00',kind='公司',text='私人内容')))
        self.assertNotIn('私人',self.preview()['prompt'])
        with self.assertRaises(ValueError):
            ai.parse('invalid',[])

    def test_pool_agenda(self):
        row=dict(code='600519.SH',reason='原因',question='追问',refs=['E1'])
        p=desk.action(dict(op='investAgendaPreview'))
        self.assertNotIn('私人',p['prompt'])
        with patch.object(engine,'run',return_value=json.dumps(dict(agenda=[row]))):
            saved=desk.action(dict(op='investAgendaGenerate',ticket=p['ticket']))
        self.assertEqual(saved,m.snapshot()['agenda'])
        inputs=ai.pool(m.snapshot()['stocks'])
        for proposals in ([dict(row,code='00001.HK')],[row,row],[dict(row,refs=['E85'])],[]):
            with self.assertRaises(ValueError):
                ai.agenda_parse(json.dumps(dict(agenda=proposals)),inputs)
        with patch.object(m,'fetch',return_value=tx(bars=[BARS[0],[*BARS[1][:-1],'301']])):
            m.refresh('600519.SH',True)
        self.assertIsNone(m.snapshot()['agenda'])
