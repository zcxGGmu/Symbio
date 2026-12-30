"""Live hub dispatcher on isolated desktop records."""
from unittest.mock import patch

import desk
from hub import api
from test_hub_baseline import Sandbox, TODAY, SECRET
from test_hub_contract import validate


def begin(*names, practice=False, **kw):
    return desk.action(dict(op='hubOpen', practice=practice, scenes=list(names), **kw))['scope']


def read(scope, cursor='', practice=False, **kw):
    return desk.action(dict(op='hubSnapshot', scope=scope, cursor=cursor, practice=practice, **kw))


def resolve(scope, page, key):
    return desk.action(dict(op='hubResolve', scope=scope, practice=False,
                            revision=page['revision'], id=key))


class Scope(Sandbox):
    def setUp(self):
        super().setUp()
        guard = patch.object(api, 'SCOPES', {})
        guard.start()
        self.addCleanup(guard.stop)

    def test_empty_read_never_creates_files_or_calls_a_model(self):
        with patch('engine.generate', side_effect=AssertionError), patch('engine.preview', side_effect=AssertionError):
            for zone in (False, True):
                self.assertFalse(read(begin(*desk.SCENES, practice=zone), practice=zone)['partial'])
                self.assertEqual(read(begin(practice=zone), practice=zone)['total'], 0)
        self.assertFalse(desk.DATA.exists())

    def test_real_status_and_minimal_response(self):
        self.nine()
        self.task('read', practice=True, title='练习任务')
        self.task('career', state='待验收', title='核对')
        page = read(begin(*desk.SCENES))
        self.assertEqual(page['total'], 10)
        self.assertEqual(page['rows'][0]['reviewAt'], TODAY)
        self.assertEqual(page['rows'][1]['state'], '待验收')
        self.assertNotIn(SECRET, str(page))
        self.assertNotIn('练习任务', str(page))
        self.assertEqual({validate(r)['scene'] for r in page['rows']}, set(desk.SCENES))
        self.assertEqual(read(begin('read', practice=True), practice=True)['total'], 1)
        self.assertEqual(read(begin('invest','film'))['total'], 2)
        self.assertEqual(desk.root(), desk.DATA)

    def test_no_scope_inference_or_extra_fields(self):
        for d in [{}, dict(practice=0), dict(practice=True, source='other'),
                  dict(practice=False, scenes=['read','read']), dict(practice=False, scenes=['books']),
                  dict(practice=False, scenes=[{}]), dict(practice=True, op='hubSave')]:
            with self.assertRaises(ValueError):
                desk.action(dict({'op':'hubOpen', 'scenes':['read']}, **d))
        key = begin('video')
        for args in [dict(practice=True), dict(scenes=['review']), dict(source='external'),
                     dict(cursor='made-up'), dict(cursor=0)]:
            with self.assertRaises(ValueError):
                read(key, **args)
        desk.action(dict(op='hubClose', scope=key, practice=False))
        with self.assertRaises(ValueError):
            read(key)

    def test_ttl_and_directory_identity(self):
        self.task('video')
        key = begin('video')
        with patch.object(api.time, 'monotonic', return_value=10**12), self.assertRaises(ValueError):
            read(key)
        key = begin('video')
        desk.DATA.rename(desk.DATA.with_name('previous'))
        desk.DATA.mkdir()
        with self.assertRaises(ValueError):
            read(key)

    def test_page_is_bound_to_visible_data_and_version(self):
        for _ in range(api.PAGE+1):
            self.task('video')
        first = self.task('video', due=TODAY, title='排在前面')
        key = begin('video')
        result = read(key)
        self.assertEqual(result['rows'][0]['id'], first['id'])
        self.assertEqual(len(result['rows']), api.PAGE)
        other = self.task('read')
        self.assertEqual(read(key)['revision'], result['revision'])
        self.assertEqual(len(read(key, result['cursor'])['rows']), 2)
        self.assertEqual(resolve(key, result, first['id'])['action'], 'task')
        with self.assertRaises(ValueError):
            resolve(key, result, other['id'])
        desk.action(dict(first, op='save', state='待验收'))
        with self.assertRaisesRegex(ValueError, '变化'):
            read(key, result['cursor'])
        with self.assertRaisesRegex(ValueError, '变化'):
            resolve(key, result, first['id'])

    def test_unavailable_not_empty_success(self):
        t = self.task('video')
        key = begin('video')
        file = desk.versions('任务', t['id'])[0]
        file.write_text('{')
        self.assertTrue(read(key)['partial'])
        self.assertEqual(file.read_text(), '{')
        file.unlink()
        file.symlink_to(desk.DATA/'missing')
        self.assertTrue(read(key)['partial'])
