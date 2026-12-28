from unittest import TestCase
from unittest.mock import patch
import studio_materials as m
import studio_jobs as jobs


class Materials(TestCase):
    def setUp(self):
        a=dict(title='江边的新鲜事',readAt='yesterday',url='https://example.com/a',sourceUrl='https://example.com/rss')
        b=dict(title='第二篇',note='月亮落下',url='https://example.org/b')
        self.p=dict(projectId='a'*16,approvals={'copy':1},refs=dict(copy=4),research=dict(evidence=[a]),
                    documents=dict(copy=dict(body='月亮落下。\n月亮落下。\n山间。',blocks=[dict(refs=[1]),dict(refs=[2]),dict(refs=[])]),
                                   interview=dict(notes=[b])))

    def test_scope_and_reference_boundaries(self):
        a=m.match(self.p,{1:dict(text='月亮落下，天亮了。'),2:None})
        self.assertEqual([x.get('ref') for x in a['rows']],[1,2,None])
        self.assertEqual(a['rows'][1]['origin'],'笔记或摘要')
        with self.assertRaises(ValueError):
            jobs.prepare(self.p,'research',dict(scope=['https://evil.test']))
        self.p['refs']['copy']=5
        self.assertNotEqual(a['key'],m.key(self.p))

    def test_no_model_urls_or_fetching_notes(self):
        with patch.object(m.inquiry,'read_article',return_value=None) as read, patch.object(m,'path'),patch.object(m.inputs,'save'):
            a=m.research(self.p,lambda x:None,lambda:None)
            self.assertEqual(read.call_count,1)
            self.assertEqual(a['failed'],[1])
            self.assertEqual(a['notes'],[2])
