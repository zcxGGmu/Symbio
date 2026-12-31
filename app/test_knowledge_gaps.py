import desk
import knowledge as lib
import knowledge_library as shelf
import knowledge_research as research
from ai_providers import panel
from test_knowledge import Store


class Gaps(Store):
    def setUp(self):
        super().setUp()
        self.call('ResearchSave',title='河口测站',folder='河口',question='潮位与风力有关吗？',
                  facets=['风力','潮位','温度','ＰＨ'],createFolder=True,confirm=True)
        t=research.topics()[0]
        self.scope=dict(series=t['series'],topicRev=t['rev'],folder=t['folder'])

    def gaps(self,**params):
        return self.call('ResearchInsights',**self.scope,**params)

    def test_scope_coverage_and_no_private_annotation_or_pending_text(self):
        a=self.call('Add',subject='河口/下游',title='潮位',body='风力四级',url='https://example.org/1')
        a=self.update(a,notes='温度未记录')
        with lib.writing():shelf.relocate(a,'河口',True)
        self.call('Add',url='https://example.org/1',title='第二版',body='温度偏低')
        self.call('Add',subject='河口',title='酸碱度',body='pH 变化',coverage='摘要')
        hidden=self.call('Add',subject='河口',body='温度升高')
        self.update(hidden,state='已忽略')
        g=self.gaps()
        self.assertEqual([f['status'] for f in g['facets']],['正文仅命中一份','仅标题命中','未找到材料','仅有摘要或转述'])
        self.assertEqual(g['facets'][0]['pending'],1)
        self.assertNotIn('未记录',str(g))
        self.assertNotIn(hidden['id'],str(g))
        with self.assertRaises(ValueError):self.gaps(practice=True)

    def test_archived_conversation_remains_discussion_after_editing(self):
        thread=panel.blank('knowledge')
        body='风力可能影响读数，尚未测量。'
        thread['turns'].append(dict(text='推测原因',answer=body,model='offline',effort='medium',at=panel.now()))
        panel.save(panel.folder('knowledge'),thread,[])
        saved=desk.action(dict(op='aiPanelArchive',scene='knowledge',practice=False,
                               id=thread['id'],rev=thread['rev'],turns=[0],anchor=0,confirm=True,
                               parent='河口',directory=research.topics()[0]['directory'],title='讨论',body=body))
        row=lib.read(saved['turns'][0]['operations'][0]['items'][0]['id'])
        for edited in (False,True):
            with self.subTest(edited=edited):
                if edited:
                    row=self.update(row,body=body+' 下周复查。')
                    row=self.update(row,notes='温度是私人批注')
                wind,_,temperature,_=self.gaps()['facets']
                self.assertEqual(wind['count'],0)
                self.assertEqual(wind['buckets'],[dict(kind='discussion',label='讨论与笔记',count=1,examples=[row['id']])])
                self.assertEqual(temperature['buckets'],[])
                text=self.call('ProgressRead',**self.scope)['text']
                self.assertIn('原文 0 份',text)
                self.assertNotIn('正文仅命中一份',text)
                self.assertNotIn('私人批注',text)

    def test_mixed_evidence_counts_one_original_despite_links_and_report_citations(self):
        source=self.call('Add',subject='河口/下游',title='观测公报',body='风力四级。',coverage='节选')
        with lib.writing():source=shelf.relocate(source,'河口',True)
        experiment=self.call('Add',subject='河口',title='复测',body='实测风力三级。',kind='实测',coverage='实测记录')
        abstract=self.call('Add',subject='河口',title='摘要',body='风力增大。',coverage='摘要')
        digest=self.call('Add',subject='河口',title='日报',body='据报道风力有所变化。',coverage='日报转述')
        title=self.call('Add',subject='河口',title='风力预报',url='https://example.org/forecast')
        args=dict(topic=self.scope['series'],backend='local',question='趋势？',
                  materials=[dict(id=source['id'],rev=source['rev'])])
        preview=self.call('TopicPreview',**args)
        report=self.call('TopicSave',**args,signature=preview['signature'],body='风力仍须核实 [1]')
        wind=self.gaps()['facets'][0]
        self.assertEqual((wind['status'],wind['count'],wind['cited']),('正文仅命中一份',1,1))
        expected=dict(original=[source],experiment=[experiment],summary=[abstract,digest],title=[title],report=[report])
        self.assertCountEqual([b['kind'] for b in wind['buckets']],list(expected))
        for bucket in wind['buckets']:
            rows=expected[bucket['kind']]
            self.assertEqual(bucket['count'],len(rows))
            self.assertCountEqual(bucket['examples'],[r['id'] for r in rows])
        self.assertIn('原文 1 份',self.call('ProgressRead',**self.scope)['text'])

    def test_related_by_tag_confirm_and_share_one_record(self):
        self.call('Add',subject='河口',body='原始观测',tags='水力、测站')
        a=self.call('Add',subject='独立',body='实地记录',tags='测站')
        self.assertEqual(self.gaps()['related'][0]['reasons'],['相同标签 · 测站'])
        args=dict(self.scope,id=a['id'],rev=a['rev'])
        with self.assertRaises(ValueError):self.call('ResearchLink',**args)
        with self.assertRaises(ValueError):self.call('ResearchLink',**dict(args,topicRev=3),confirm=True)
        with self.assertRaises(ValueError):self.call('ResearchLink',**dict(args,folder='新目录'),confirm=True)
        self.call('ResearchLink',**args,confirm=True)
        self.assertEqual(shelf.paths(lib.read(a['id'])),['独立','河口'])
        self.assertFalse(self.gaps()['related'])
        with self.assertRaises(ValueError):self.call('ResearchLink',**args,confirm=True)

    def test_citations_track_exact_versions_and_reports_are_not_evidence(self):
        a=self.call('Add',subject='河口',title='测站一',body='风力四级')
        args=dict(topic=self.scope['series'],backend='local',question='趋势？',materials=[dict(id=a['id'],rev=a['rev'])])
        p=self.call('TopicPreview',**args)
        self.call('TopicSave',**args,signature=p['signature'],body='风力偏强 [1]')
        g=self.gaps()
        self.assertEqual((g['stale'],g['facets'][0]['cited'],g['facets'][0]['count']),(0,1,1))
        self.update(a,title='测站一',body='修正风力记录',coverage='实测记录')
        g=self.gaps()
        self.assertEqual((g['stale'],g['facets'][0]['cited']),(1,0))
