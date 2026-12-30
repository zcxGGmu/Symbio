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

    def test_current_library_cannot_be_linked_to_itself(self):
        source = Source(current=self.root)
        self.assertEqual(select(source, self.root.parent), 'current')
        self.assertFalse(source.key)
        self.assertEqual(select(source, self.root), 'current')
        elsewhere = self.root.parent/'other'/'本地资料'
        pair(elsewhere)
        self.assertEqual(len(select(source, elsewhere)), 64)

    def test_remember_only_by_explicit_choice(self):
        settings = self.root.parent/'selection.json'
        encoded = base64.b64encode(str(self.root).encode()).decode()
        source = Source(settings)
        self.assertEqual(source.select(encoded), self.key)
        self.assertFalse(settings.exists())
        source.select(encoded, remember=True)
        self.assertEqual(settings.stat().st_mode & 0o777, 0o600)
        restored = Source(settings)
        self.assertEqual(restored.connection(), dict(key=self.key, remembered=True))
        self.assertNotEqual(source.epoch, restored.epoch)
        self.assertEqual(restored.read(self.args)['accepted'], 2)
        restored.select('-')
        self.assertFalse(settings.exists())
        source.select(encoded, remember=True)
        self.root.rename(self.root.parent/'old')
        pair(self.root)
        self.assertFalse(Source(settings).key)
        restored.select('-')
        self.assertFalse(settings.exists())
        self.assertFalse(Source(settings).key)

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

    def test_linked_shelves_notebook_boards_and_research_are_read_only(self):
        import invest_store
        from test_board import read, write
        from test_studio_content import write as save, TOPIC
        with patch.object(desk, 'DATA', self.root):
            board = read('radar')
            board['checks'] = [['核对需求', False]]
            write(board)
            save('Create', practice=False, value=TOPIC)
            desk.action(dict(op='reviewSave', scene='review', note=dict(topic='clarity', title='复盘记录',
                             rev=0, body='不导入正文', star=False, archived=False, date='2026-01-02')))
            src = dict(title='纸上河流', author='甲', edition='初版', format='md', synthetic=True,
                       text='不导入正文。', scene='read', practice=False)
            preview = desk.action(dict(src, op='bookImportPreview'))
            desk.action(dict(src, op='bookImport', confirmation=preview['confirmation']))
            with invest_store.connect(root=self.root) as db:
                db.execute("INSERT INTO instruments VALUES ('X','合成观察','CNY','stock','test','2026-01-08',1)")
        files = lambda: {p:p.stat().st_mtime_ns for p in self.root.rglob('*')}
        before = files()
        expected = dict(read='纸上河流', invest='合成观察', video=TOPIC['title'], review='复盘记录', radar='核对需求')
        cards = self.source.cards([dict(scene=s) for s in expected], False, self.key)
        for card in cards:
            self.assertIn(expected[card['scene']], str(card))
            self.assertNotIn('不导入正文', str(card))
        self.assertEqual(before, files())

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

    def test_formal_task_review_and_progress(self):
        tools = Tools(self.source)
        def call(op, **options):
            return tools.handle(dict(self.args, op='voice'+op, request='a'*32, **options))

        with patch.object(desk, 'DATA', self.root):
            for scene in desk.SCENES:
                change = dict(kind='create', scene=scene, title='跟进'+scene, text='依据 [1]')
                before = len(desk.journal().tasks)
                preview = call('TaskPreview', change=change)
                self.assertEqual(len(desk.journal().tasks), before)
                saved = call('TaskSave', ticket=preview['ticket'], title='忽略客户端附加值')
                self.assertEqual(saved['title'], '跟进'+scene)
                self.assertEqual(saved['rev'], 1)
                with self.assertRaises(ValueError):
                    call('TaskSave', ticket=preview['ticket'])
                card = call('Workspace', scene=scene)
                advance = dict(kind='advance', scene=scene, index=0, revision=card['revision'])
                preview = call('TaskPreview', change=advance)
                self.assertEqual(preview['text'], '')
                self.assertEqual(call('TaskSave', ticket=preview['ticket'])['state'], '进行中')
                task, = [t for t in desk.journal().tasks.values() if t['scene']==scene and t['rev']==2 and t['state']=='进行中']
                self.assertEqual(task['text'], '依据 [1]')
                self.assertEqual(task['epoch'], 1)
                with self.assertRaises(ValueError):
                    call('TaskPreview', change=advance)

    def test_progress_change_revoke_replay_and_symlink(self):
        with patch.object(desk, 'DATA', self.root):
            old = desk.action(dict(self.tasks[0], op='save', state='进行中'))
            card, = self.source.cards([dict(scene='overview')], False, self.key)
            params = dict(self.args, op='voiceTaskPreview', change=dict(
                kind='advance', scene='overview', index=0, revision=card['revision']))
            preview = self.source.task(params)
            self.assertEqual(preview['state'], '待验收')
            save = dict(self.args, op='voiceTaskSave', ticket=preview['ticket'])
            with self.assertRaises(ValueError):
                self.source.task(dict(save, practice=True))
            desk.action(dict(old, op='save', title='原工作台已修改'))
            with self.assertRaises(ValueError):
                self.source.task(save)
            self.assertEqual(desk.read('任务', old['id'])['title'], '原工作台已修改')
            params['change'] = dict(kind='create', scene='read', title='阅读记录')
            save['ticket'] = self.source.task(params)['ticket']
            select(self.source, self.root)
            with self.assertRaises(ValueError):
                self.source.task(save)
            save['ticket'] = self.source.task(params)['ticket']
            target = (self.root/'任务').rename(self.root.parent/'移出')
            (self.root/'任务').symlink_to(target)
            with self.assertRaises(ValueError):
                self.source.task(save)
            self.assertEqual(len(list(target.iterdir())), 2)

    def test_symlink_and_partial_write(self):
        folder = self.root/'任务'/self.tasks[0]['id']
        (folder/'temp.tmp').write_text('{')
        self.assertEqual(len(self.source.read(self.args)['items']),1)
        (folder/'000003.json').symlink_to(folder/'000002.json')
        with self.assertRaises(ValueError):
            self.source.read(self.args)
