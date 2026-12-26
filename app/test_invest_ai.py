import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import desk
import engine
import invest_ai as ai
import invest_reading as reading
from ai_mock import mock_text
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

    def test_each_section_and_follow_up_must_use_its_own_citations(self):
        items=[dict(id='E1',code='600519.SH',text='2025年营收100万元。'),
               dict(id='E2',code='600519.SH',text='2024年营收80万元。')]
        for key in ('finding','hypothesis','counter','test','ask'):
            reply=json.loads(answer())
            if key=='ask':
                reply[key]='2024年营收80万元'
            else:
                reply[key]['text']='2024年营收80万元'
            with self.assertRaisesRegex(ValueError,'引用'):
                ai.parse(json.dumps(reply),items,'600519.SH')
        reply=json.loads(answer())
        reply['finding']['text']='2025年营收100万元。'
        self.assertEqual(ai.parse(json.dumps(reply),items,'600519.SH'),reply)
        with self.assertRaises(ValueError):
            ai.parse(json.dumps(reply),items,'00700.HK')

    def test_review_empty_rejection_and_auditable_inputs(self):
        with mock_text('{"findings":[]}') as send:
            self.assertTrue(self.generate(self.preview())['empty'])
            self.assertEqual(self.research()['history'],[])
            invalid=json.loads(answer())
            invalid['finding']['text']='收盘 12 亿美元'
            send.return_value=json.dumps(invalid)
            with self.assertRaisesRegex(ValueError,'引用'):
                self.generate(self.preview())
            self.assertEqual(self.research()['history'],[])
            send.return_value=answer()
            out=self.generate(self.preview())
        self.assertTrue(reading.audited(out))
        self.assertEqual(len(out['items'][0]['calculation']['values']),2)
        out['result']['finding']['text']='被修改'
        self.assertFalse(reading.audited(out))

    def test_same_prompt_different_internal_version_invalidates_ticket(self):
        with mock_text(answer()) as send:
            preview=self.preview()
            with m.connect() as db:
                db.execute("UPDATE prices SET fetched='2026-05-19T17:59:59+08:00'")
            self.args['items']=self.research()['items']
            with self.assertRaisesRegex(ValueError,'预览'):
                self.generate(preview)
            send.assert_not_called()
            self.assertFalse(self.research()['history'])

    def test_tampered_history_cannot_become_prior_hypothesis(self):
        with mock_text(answer()):
            doc=self.generate(self.preview())
        with m.connect() as db:
            doc['items'][0]['text']='伪造收盘'
            db.execute('UPDATE notes SET payload=? WHERE id=?',(json.dumps(doc),doc['id']))
        self.assertEqual(self.research()['invalidHistory'],1)
        self.assertFalse(self.research()['history'])
        self.args.update(task='跟踪假设',previous=doc['id'])
        with self.assertRaisesRegex(ValueError,'历史版本'):
            self.preview()

    def test_publish_day_boundary_and_growth_inputs(self):
        code=self.args['code']
        with m.connect() as db:
            for year,value in [(2025,100),(2026,130)]:
                day=f'{year}-03-31'
                doc=dict(kind='财报',term=day,start=f'{year}-01-01',source='摘要',
                         title='一季度财报',date=f'{year}-05-19',time='23:59',unit='CNY',
                         data=[value,20,10],text=f'{year}年营收{value}亿元。')
                m.write_event(db,code,'period-'+day,doc,'date')
        self.assertFalse(any(x['title']=='同口径核验' for x in self.research()['items']))
        with patch.object(m,'clock',return_value=NOW.replace(day=20)):
            derived=next(x for x in self.research()['items'] if x['title']=='同口径核验')
        self.assertIn('+30.00%',derived['text'])
        values=derived['calculation']['values']
        self.assertIn('130亿元',values[0])
        self.assertIn('100亿元',values[1])

    def test_pool_agenda(self):
        row=dict(code='600519.SH',reason='原因',question='追问',refs=['E1'])
        p=desk.action(dict(op='investAgendaPreview'))
        self.assertNotIn('私人',p['prompt'])
        with patch.object(engine,'run',return_value=json.dumps(dict(agenda=[row]))):
            saved=desk.action(dict(op='investAgendaGenerate',ticket=p['ticket']))
        self.assertEqual(saved,m.snapshot()['agenda'])
        inputs=ai.pool(m.snapshot()['stocks'])
        self.assertEqual(ai.agenda_parse('{"agenda":[]}',inputs),[])
        for proposals in ([dict(row,code='00001.HK')],[row,row],[dict(row,refs=['E85'])],[dict(row,reason='营收 12 亿元')]):
            with self.assertRaises(ValueError):
                ai.agenda_parse(json.dumps(dict(agenda=proposals)),inputs)
        with patch.object(m,'fetch',return_value=tx(bars=[BARS[0],[*BARS[1][:-1],'301']])):
            m.refresh('600519.SH',True)
        self.assertIsNone(m.snapshot()['agenda'])
