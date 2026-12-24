"""Review topics are a boundary even for pinned memories and explicit task picks."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import desk
import conversations


class ReviewScope(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        data = patch.object(desk, 'DATA', Path(tmp.name))
        data.start()
        self.addCleanup(data.stop)
        self.note = self.call('reviewSave', note=dict(title='样本', body='最初依据', rev=0,
                date='2026-01-01', star=False, archived=False, topic='invest'))
        self.ref = dict(id=self.note['id'], rev=1, kind='note', quote='依据')
        self.proposal = dict(rule='仅限投资', evidence='原文', pin=True, **{'except':'复核'})

    def call(self, op, **kw):
        return desk.action(dict(scene='review', op=op, **kw))

    def task(self, scope, **kw):
        return self.call('save', title='检验', fields=['样本','','',''], scope=scope,
                         state='进行中', step=desk.SCENES['review']['steps'][0], **kw)

    def test_provenance(self):
        with self.assertRaises(ValueError):
            self.call('propose', basis=dict(self.ref, quote='无依据'), **self.proposal)
        m = self.call('propose', basis=self.ref, scope='resume', **self.proposal)
        self.assertEqual(m['scope'], 'invest')
        a = self.task('invest')
        self.assertFalse(desk.context(a))
        m = self.call('decide', id=m['id'], rev=m['rev'], status='有效')
        self.assertEqual(desk.context(a)[0]['basis']['body'], '最初依据')
        ref=dict(id=m['id'],rev=m['rev'],kind='memory')
        self.assertIn('仅限投资',self.call('nativeQuote',scope='invest',ref=ref)['prompt'])
        with self.assertRaisesRegex(ValueError,'专题'):
            self.call('nativeQuote',scope='resume',ref=ref)
        for scope in ('', 'resume', 'dialogue', 'knowledge'):
            t = self.task(scope)
            self.assertFalse(desk.context(t))
            with self.assertRaises(ValueError):
                desk.pack(t, desk.journal(), picks=[m])
            with self.assertRaisesRegex(ValueError, '专题'):
                conversations.compose(dict(text='问题', attach=[dict(m, kind='memory'),dict(t, kind='task')]),
                                      dict(scene='review', links=[]), desk.journal())
        modified=self.call('reviewSave', note=dict(self.note, star=True, archived=True))
        self.assertTrue(desk.context(a))
        changed=self.call('reviewSave', note=dict(modified, body='更正'))
        self.assertFalse(desk.context(a))
        self.call('reviewSave', note=dict(changed,body=self.note['body']))
        self.assertFalse(desk.context(a))
        self.assertEqual(desk.journal().assess(m)[0], '来源待核')
        with self.assertRaises(ValueError):
            self.call('decide', id=m['id'], rev=m['rev'], status='候选', note='核对', rebase=True, **self.proposal)

    def test_task_ancestry(self):
        t=self.task('dialogue', basis=self.ref)
        self.assertEqual(t['scope'], 'invest')
        self.call('reviewSave', note=dict(self.note, topic='dialogue'))
        with self.assertRaisesRegex(ValueError, '原始依据'):
            desk.build(t)
