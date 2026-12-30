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
