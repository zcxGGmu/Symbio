import json
import time
from unittest.mock import patch

import engine
import knowledge as lib
import knowledge_audit as audit
from test_knowledge_session import SessionBase
from test_knowledge_lens import route


class Audits(SessionBase):
    def setUp(self):
        super().setUp()
        self.folder='世界模型'
        with lib.writing():
            doc=lib.capture(dict(title='原始实验',body='甲乙各 10 次，成功 7 次和 8 次。\n\n无关段落',
                    subject=self.folder,coverage='网页正文',origin=dict(reader='HTML')),original=True)
        self.uid=doc['id']
        self.decide(self.propose('read',folder=self.folder),chosen=[self.uid])
        self.data=dict(folder=self.folder,ids=[self.uid],title='研究标题',body='15/20=70%，显著提升。[1:s1]')
        self.issue=dict(kind='数字错误',line=1,mark='[1:s1]',reason='合计 15/20',fix='应为 75%')
        self.resultText=dict(summary='核实分母',issues=[self.issue])
        for mock in [patch.object(engine.model_selection,'resolve',side_effect=route),
                     patch.object(engine,'run',return_value=json.dumps(self.resultText))]:
            self.model=mock.start()
            self.addCleanup(mock.stop)

    def pending(self,op):
        for _ in range(140):
            p=self.call('Poll',session=self.sid)['pending']
            if p:
                self.assertEqual(p['action'],op)
                return p
            time.sleep(.01)
        self.fail('没有收到 '+op)

    def draft(self):
        t=self.propose('report',**self.data)
        self.assertEqual(self.c.pending['checks'][0]['kind'],'本机复算')
        self.call('Decide',token=t,session=self.sid,review=True)
        access=self.pending('reviewAccess')
        self.assertNotIn('raw',access)
        self.assertNotIn('无关段落',access['prompt'])
        self.assertNotIn('测试计划',access['prompt'])
        self.model.assert_not_called()
        self.decide(access['token'])
        p=self.pending('report')
        self.assertEqual(len(p['audit']['issues']),2)
        self.assertEqual(p['audit']['issues'][1]['quote'],self.data['body'])
        self.assertEqual(len(self.call('List')['rows']),1)
        return p

    def test_progress_visible_only_in_bound_session(self):
        with self.c.working('独立复核'):
            self.assertEqual(self.call('Poll',session=self.sid)['progress']['label'],'独立复核')
            self.assertIsNone(self.call('Poll',session='')['progress'])
        self.assertIsNone(self.call('Poll',session=self.sid)['progress'])

    def test_draft_review_and_history(self):
        p=self.draft()
        report=self.decide(p['token'])
        row=lib.read(report['id'])
        self.assertEqual(len(lib.version(row)['audits']),1)
        self.assertNotIn('audits',self.call('List')['rows'][0])
        updated=self.update(row,title='校正',body='15/20=75% [1:s1]',coverage='综合分析')
        self.assertNotIn('audits',lib.version(updated))
        self.assertIn('audits',updated['versions'][0])
        with self.assertRaises(ValueError):self.decide(p['token'])

    def test_send_back_without_saving(self):
        p=self.draft()
        result=self.call('Decide',token=p['token'],session=self.sid,returnDraft=True)
        self.assertIn('audit',result)
        self.assertEqual(len(self.call('List')['rows']),1)

    def test_saved_review_only_after_separate_confirmation(self):
        key=self.decide(self.propose('report',**self.data))['id']
        t=self.propose('audit',target=key,folder=self.folder)
        self.assertEqual(self.c.pending['action'],'reviewAccess')
        self.decide(t)
        p=self.pending('audit')
        self.assertNotIn('audits',lib.version(lib.read(key)))
        self.decide(p['token'])
        row=lib.read(key)
        self.assertEqual(row['version'],1)
        self.assertEqual(lib.version(row)['body'],self.data['body'])
        self.assertEqual(lib.version(row)['audits'][0]['digest'],audit.fingerprint(lib.version(row)))

    def test_reject_and_stale(self):
        key=self.decide(self.propose('report',**self.data))['id']
        t=self.propose('audit',target=key,folder=self.folder)
        self.decide(t)
        p=self.pending('audit')
        self.update(lib.read(self.uid),state='已撤回')
        with self.assertRaises(ValueError):self.decide(p['token'])
        self.assertNotIn('audits',lib.version(lib.read(key)))

    def test_bad_mark_and_line(self):
        p=self.c.prepare(self.sid,dict(self.data,action='report',plan='研究'))
        for change in [dict(mark='[1:s2]'),dict(line=-1),dict(line=True),dict(kind='通过')]:
            self.model.return_value=json.dumps(dict(self.resultText,issues=[dict(self.issue,**change)]))
            with self.assertRaisesRegex(ValueError,'引用或行号'):audit.assess(p,audit.prepare(p))

    def test_pooled_trials(self):
        for line in ['15%=(20%+10%)/2=2/10+1/10','2/10+1/10=3/20（15%）','75%=8/10+7/10','7/10 + 7/10 = 14/20']:
            self.assertIn('合并计数',audit.arithmetic(line)[0]['reason'])
        for line in ['(2+1)/(10+10)=3/20','2/10+1/10=3/10','(2/10+1/10)/2=15%','15%=(2/10+1/10)/2']:
            self.assertFalse(audit.arithmetic(line))
        self.assertFalse(audit.arithmetic('0'*80000))

    def test_unexecuted_statistics_are_labelled(self):
        for s in ('我对 7 格做 Bonferroni 校正后仍显著','检验得到 p < 0.05','Fisher 精确检验','95% 置信区间为（-1,2）'):
            self.assertIn('未运行统计检验',audit.statistical_note('成功率',[dict(self.issue,reason=s)]))
        self.assertFalse(audit.statistical_note('样本量未报告',[self.issue]))

    def test_recompute(self):
        self.assertFalse(audit.arithmetic('15/20=75% 1/3（33.3%） 70% → 75% 提升5个百分点。5 个百分点相当于每20次多1次。'))
        self.assertEqual(len(audit.arithmetic('15/20=70% 70%→75%提升10个百分点 5 个百分点相当于每10次多1次 1/0=80%')),4)
