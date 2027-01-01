"""Exercise actual workspace readers using isolated synthetic records."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import invest_store
from voice.scenes import snapshot


class SceneTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        data = patch.object(desk, 'DATA', Path(tmp.name)/'records')
        data.start()
        self.addCleanup(data.stop)

    def card(self, scene, **fields):
        return snapshot(dict(scene=scene, **fields), True)

    def test_missing_data_is_not_created(self):
        for scene in [*desk.SCENES, 'knowledge', 'preferences', 'overview']:
            self.assertFalse(self.card(scene)['rows'])
        self.assertFalse(desk.DATA.exists())
        for zone, name in [(1, 'read'), ('yes', 'invest'), (False, '../'), (True, [])]:
            with self.assertRaises(ValueError):
                snapshot(dict(scene=name), zone)

    def test_reading_position_without_body_and_separate_zones(self):
        def book(op, **kw):
            return desk.action(dict(op='book'+op, practice=True, scene='read', **kw))
        src = dict(title='潮汐观测簿', author='记录员', edition='初稿', format='md', synthetic=True,
                   text='私人正文。\n潮线升高。')
        ticket = book('ImportPreview', **src)['confirmation']
        item = book('Import', **src, confirmation=ticket)['item']
        key = dict(book=item['book'], version=item['version'], chapter='c1')
        opened = book('Open', **key)
        book('ProgressSave', **key, editionRev=1, rev=0, revision=opened['revision'],
             anchor=opened['paragraphs'][0]['anchor'])
        card = self.card('read')
        self.assertIn('读到第 1 段', card['rows'][0]['detail'])
        self.assertNotIn('私人正文', str(card))
        self.assertFalse(snapshot(dict(scene='read'), False)['rows'])
        self.assertEqual(desk.root(), desk.DATA)

    def test_idea_comparison_is_explicit_scoped_and_revalidated(self):
        from voice.tools import Tools
        from voice.test_source import Source, select
        tool = Tools()
        def request(**args):
            return tool.handle(dict(dict(request='c'*32, practice=True, op='voiceIdeas', confirmed=True), **args))
        with self.assertRaisesRegex(ValueError, '先核对'):
            request(confirmed=False)
        self.assertFalse(request()['rows'])
        self.assertFalse(desk.DATA.exists())
        def seed(zone):
            def book(op, **kw):
                return desk.action(dict(op='book'+op, practice=zone, scene='read', **kw))
            src = dict(title='潮线', edition='初稿', format='md', synthetic=True,
                       text='私人原文甲。\n私人原文乙。\n私人原文丙。\n私人原文丁。')
            item = book('Import', **src, confirmation=book('ImportPreview', **src)['confirmation'])['item']
            key = dict(book=item['book'], version=item['version'], chapter='c1')
            opened = book('Open', **key)
            for i, thought in enumerate(['旧想法', '留作以后', '为什么潮水会上升？', '定点镜头对照潮位变化']):
                book('MarkSave', **key, editionRev=1, rev=0, revision=opened['revision'],
                     anchors=[opened['paragraphs'][i]['anchor']], kind='highlight', thought=thought)
        seed(True)
        first = request()
        self.assertEqual([r['angle'] for r in first['rows']], ['对照短片','问题解说','保留灵感'])
        self.assertEqual(first['rows'][0]['priority'], '可试拍')
        self.assertNotIn('私人原文', str(first))
        self.assertNotIn('旧想法', str(first))
        self.assertNotIn('定点镜头', str(request(op='voiceWorkspace', scene='read', ideas=True)))
        self.assertFalse(request(practice=False)['rows'])
        for scene in ('inspiration','video'):
            desk.action(dict(op='save', scene=scene, practice=True, title='定点镜头练习', step=desk.SCENES[scene]['steps'][0],
                             state='进行中', fields=['私人任务材料','','','']))
        with self.assertRaisesRegex(ValueError, '已变化'):
            request(revision=first['revision'])
        result = request()
        self.assertEqual(result['rows'][0]['priority'], '先核对已有视频')
        self.assertEqual(len(result['rows'][0]['matches']), 2)
        self.assertNotIn('私人任务材料', str(result))
        self.assertEqual(request(revision=result['revision']), result)
        root = desk.DATA.parent/'本地资料'
        with patch.object(desk, 'DATA', root):
            seed(False)
        source = Source()
        tool = Tools(source)
        key = select(source, root)
        formal = request(practice=False, source=key)
        self.assertTrue(formal['linked'])
        self.assertEqual(formal['rows'], first['rows'])
        select(source, root)
        with self.assertRaisesRegex(ValueError, '已变化'):
            request(practice=False, source=key, revision=formal['revision'])

    def test_boards_notebook_and_studio_are_progress_not_private_bodies(self):
        from test_studio_content import write, TOPIC, confirm
        from test_board import read, write as save_board
        for name in desk.SCENES:
            board = read(name, True)
            board['notes']['note'] = '私人便笺'
            board['checks'] = [['已做', True], ['还有一项', False]]
            save_board(board)
            result = self.card(name)
            self.assertEqual([r['title'] for r in result['rows']], ['还有一项'])
            self.assertNotIn('私人便笺', str(result))
        for archived in (True, False):
            desk.action(dict(op='reviewSave', practice=True, scene='review',
                             note=dict(topic='clarity', title='旧事' if archived else '晨间复盘', rev=0,
                                       body='私密笔记正文', star=False, archived=archived, date='2026-01-04')))
        result = self.card('review')
        self.assertIn('晨间复盘', str(result))
        self.assertNotIn('旧事', str(result))
        self.assertNotIn('私密笔记正文', str(result))
        project = write('Create', value=TOPIC)
        before = self.card('video')
        self.assertIn('内容视频 · 调研', str(before))
        self.assertNotIn(TOPIC['angle'], str(before))
        confirm(project, 'topic')
        after = self.card('video')
        self.assertIn('内容视频 · 撰稿', str(after))
        self.assertNotEqual(before['revision'], after['revision'])

    def test_due_dates_and_changed_media_progress(self):
        import production
        from test_production import SHOT
        for scene in ('video', 'media'):
            config = desk.SCENES[scene]
            for title, due in [('复查', '2026-01-03'), ('普通', ''), ('最后', '2027-01-01')]:
                task = desk.action(dict(op='save', practice=True, scene=scene, title=title, due=due,
                                        fields=['私有','','',''], state='进行中', step=config['steps'][0]))
            before = self.card(scene)
            self.assertEqual(before['rows'][0]['due'], '2026-01-03')
            with patch.object(desk.ZONE, 'practice', True, create=True):
                item = production.load(task['id'])
                item.update(shots=[SHOT], channels={'B 站':dict(title='平台私稿')})
                production.save(item)
            after = self.card(scene)
            self.assertNotEqual(before['revision'], after['revision'])
            self.assertIn('1 个分镜' if scene == 'video' else '1 份平台稿', str(after))
            self.assertNotIn('平台私稿', str(after))

    def test_active_instruments_and_report_zone(self):
        zone = desk.DATA/'练习区'
        with invest_store.connect(root=zone) as db:
            db.execute("INSERT INTO instruments VALUES ('DEMO','合成标的','CNY','stock','test','2026-01-08',1)")
            db.execute("INSERT INTO instruments VALUES ('OLD','隐藏','CNY','stock','test','2026-01-08',0)")
        self.assertEqual([r['title'] for r in self.card('invest')['rows']], ['合成标的'])
        with invest_store.connect(root=zone) as db:
            db.execute("INSERT INTO notes VALUES ('id','DEMO','2026-01-08','','research-report-v1',?)",
                       ('{"report":{"practice":false}}',))
        with self.assertRaisesRegex(ValueError, '资料区'):
            self.card('invest')
        self.assertEqual(desk.root(), desk.DATA)

    def test_knowledge_body_match_without_leaking_body_or_annotations(self):
        doc = desk.action(dict(op='knowledgeAdd', scene='review', practice=True, title='摘要', body='隐去正文'))
        desk.action(dict(op='knowledgeUpdate', scene='review', practice=True, id=doc['id'], rev=doc['rev'],
                         patch=dict(notes='私人批注')))
        self.assertFalse(self.card('knowledge', query='批注')['rows'])
        card = self.card('knowledge', query='正文')
        self.assertIn('摘要', str(card))
        self.assertNotIn('隐去', str(card))

    def test_preferences_require_approval(self):
        m = desk.action(dict(op='propose', scene='video', practice=True, kind='偏好', topic='风格',
                             rule='请说短句', evidence='本人提出', **{'except':'讲解时除外'}))
        self.assertFalse(self.card('preferences')['rows'])
        desk.action(dict(op='decide', practice=True, id=m['id'], rev=m['rev'], status='有效'))
        row = self.card('preferences')['rows'][0]
        self.assertEqual(row['title'], '视频制作 · 风格')
        self.assertEqual(row['detail'], '请说短句 · 例外 讲解时除外')
        desk.action(dict(op='decide', practice=True, id=m['id'], rev=2, status='停用'))
        self.assertFalse(self.card('preferences')['rows'])
