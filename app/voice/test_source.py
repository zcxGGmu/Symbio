"""Only synthetic libraries, never a user's real record directory."""
import base64
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
from voice.source import Source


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

    def test_symlink_and_partial_write(self):
        folder = self.root/'任务'/self.tasks[0]['id']
        (folder/'temp.tmp').write_text('{')
        self.assertEqual(len(self.source.read(self.args)['items']),1)
        (folder/'000003.json').symlink_to(folder/'000002.json')
        with self.assertRaises(ValueError):
            self.source.read(self.args)
