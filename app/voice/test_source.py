"""Only synthetic libraries, never a user's real record directory."""
import base64
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
from voice.source import Source
from voice.tools import Tools
from voice import scenes


def select(source, path):
    return source.select(base64.b64encode(str(path).encode()).decode())


def pair(root):
    with patch.object(desk,'DATA',root):
        saved = []
        for title in ['山脊的远景','远行的结尾']:
            row = desk.action(dict(op='save',scene='video',title=title,state='待验收',
                step=desk.SCENES['video']['steps'][0], fields=['私有背景材料','','',''],
                text='人声与风声已复核',signal='配乐盖过了人声',fix='重新调整混音'))
            saved.append(desk.action(dict(row, op='save',state='已验收',checks=[0,1,2],
                                          audited=True,proof='私有证明材料')))
        return saved


class SourceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)/'本地资料'
        self.tasks = pair(self.root)
        self.source = Source()
        self.key = select(self.source,self.root)
        self.assertEqual(len(self.key),64)
        self.args = dict(practice=False,source=self.key,details=True)

    def test_minimum_read_only_snapshot(self):
        def snapshot():
            return {p:(p.read_bytes(),p.stat().st_mtime_ns) for p in self.root.rglob('*') if p.is_file()}
        before = snapshot()
        full = self.source.read(self.args)
        self.assertEqual(full['accepted'],2)
        group, = full['items']
        self.assertTrue(group['readOnly'])
        self.assertEqual(group['pattern']['topic'],'配乐盖过了人声')
        self.assertNotIn('sources',group['pattern'])
        self.assertNotIn('私有',json.dumps(full,ensure_ascii=False))
        summary = self.source.read(dict(self.args,details=False))
        self.assertNotIn('records',summary['items'][0])
        self.assertNotIn('配乐',json.dumps(summary,ensure_ascii=False))
        self.assertEqual(before,snapshot())

    def test_live_changes_and_disconnect(self):
        with patch.object(desk,'DATA',self.root):
            desk.action(dict(self.tasks[0],op='save',state='进行中'))
        self.assertFalse(self.source.read(self.args)['items'])
        self.assertEqual(self.source.select('-'),'off')
        with self.assertRaises(ValueError):
            self.source.read(self.args)

    def test_no_path_or_practice_selection_by_page(self):
        for extra in (dict(practice=True),dict(practice=0),dict(source=str(self.root)),dict(source='')):
            with self.assertRaises(ValueError):
                self.source.read(dict(self.args,**extra))
        self.assertEqual(select(self.source,self.root.parent),self.key)
        self.assertEqual(select(self.source,self.root/'练习区'),'error')
        with self.assertRaises(ValueError):
            self.source.read(self.args)

    def test_workbench_matches_all_scene_keys_and_never_changes_local_writes(self):
        local = self.root.parent/'voice'
        with patch.object(desk, 'DATA', self.root):
            for scene, config in desk.SCENES.items():
                desk.action(dict(op='save', scene=scene, title='正式'+scene, state='进行中',
                                 step=config['steps'][0], fields=['内部材料', '', '', '']))
            desk.action(dict(op='save', scene='video', title='练习视频', practice=True, state='进行中',
                             step=desk.SCENES['video']['steps'][0], fields=['练习', '', '', '']))
        def contents():
            return {p: p.stat().st_mtime_ns for p in self.root.rglob('*')}
        before = contents()
        with patch.object(desk, 'DATA', local):
            tools = Tools(self.source)
            for name in desk.SCENES:
                params = dict(self.args, op='voiceWorkspace', request='a'*32, scene=name)
                card = tools.handle(params)
                self.assertTrue(card['linked'])
                self.assertEqual([r['title'] for r in card['rows']], ['正式'+name])
                self.assertNotIn('内部材料', str(card))
                self.assertNotIn(str(self.root), str(card))
                self.assertEqual(desk.root(), local)
            self.assertFalse(local.exists())
            self.assertEqual(before, contents())
            for patch_data in [dict(source=str(self.root)), dict(practice=True), dict(source='')]:
                with self.assertRaises(ValueError):
                    tools.handle(dict(params, **patch_data))
            del params['source']
            with self.assertRaises(ValueError):
                tools.handle(params)
            self.assertFalse(tools.handle(dict(params, practice=True))['rows'])

    def test_reconnect_invalidation_and_no_cross_library_fallback(self):
        with patch.object(desk, 'DATA', self.root):
            desk.action(dict(self.tasks[0], op='save', state='进行中'))
        query = dict(scene='video')
        card = scenes.cards([query], self.args, self.source)[0]
        data = dict(self.args, material=dict(query, query='', revision=card['revision']))
        self.assertEqual(card, scenes.checked(data, self.source))
        self.source.select('-')
        with self.assertRaises(ValueError):
            scenes.checked(data, self.source)
        select(self.source, self.root)
        with self.assertRaisesRegex(ValueError, '记录已变化'):
            scenes.checked(data, self.source)
        old = self.root.rename(self.root.parent/'旧目录')
        self.root.mkdir()
        (self.root/'任务').mkdir()
        with self.assertRaises(ValueError):
            scenes.cards([query], self.args, self.source)
        (self.root/'任务').rmdir()
        (self.root/'任务').symlink_to(old/'任务')
        self.assertEqual(select(self.source, self.root), 'error')

    def test_library_without_tasks_and_no_practice_or_external_links(self):
        other = self.root.parent/'独立'/'本地资料'
        with patch.object(desk, 'DATA', other):
            desk.action(dict(op='knowledgeAdd', scene='review', title='正式知识', body='仅正文可搜'))
        self.assertFalse((other/'任务').exists())
        key = select(self.source, other)
        self.assertEqual(len(key), 64)
        card, = self.source.cards([dict(scene='knowledge', query='正文')], False, key)
        self.assertEqual(card['rows'][0]['title'], '正式知识')
        self.assertNotIn('仅正文', str(card))
        self.assertFalse(self.source.read(dict(self.args, source=key))['items'])
        (other/'投资').symlink_to(self.root)
        with self.assertRaises(ValueError):
            self.source.cards([dict(scene='invest')], False, key)

    def test_symlink_and_partial_write(self):
        folder = self.root/'任务'/self.tasks[0]['id']
        (folder/'temp.tmp').write_text('{')
        self.assertEqual(len(self.source.read(self.args)['items']),1)
        (folder/'000003.json').symlink_to(folder/'000002.json')
        with self.assertRaises(ValueError):
            self.source.read(self.args)
