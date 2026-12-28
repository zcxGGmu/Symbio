"""Chapter, reference and shot integrity through the isolated video desk."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import studio_writer
from test_studio_content import call, write, confirm, edit, TOPIC, BRIEF, COPY, SCRIPT
from test_studio_writer import TURN


NOTE = dict(title='街道调查', url='https://example.org/light', note='路灯记录')
FIRST = dict(chapter='起', kind='事实', refs=[1], locked=False)
SECOND = dict(chapter='承', kind='提问', refs=[], locked=False)
DRAFT = dict(COPY, blocks=[FIRST, SECOND])
PLAN = dict(assets='插画', rights='自制', budget='两小时', checks='确认夜景')
FILM = dict(SCRIPT, plan=PLAN)


class Writing(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for ctx in (patch.object(desk, 'DATA', Path(tmp.name)),
                    patch.object(desk.engine, 'generate', side_effect=AssertionError('offline'))):
            ctx.start()
            self.addCleanup(ctx.stop)
        p = confirm(write('Create', value=TOPIC), 'topic')
        p = edit(p, 'interview', dict(turns=[TURN], notes=[NOTE]))
        self.p = edit(p, 'brief', BRIEF)

    def test_bad_anchors_and_missing_citations(self):
        for row in [dict(FIRST, refs=r) for r in ([], [True], [0], [2], [1, 1], ['1'])] + [
                dict(FIRST, locked=1), dict(FIRST, kind='未知'), dict(FIRST, url=NOTE['url'])]:
            with self.assertRaises(ValueError):
                edit(self.p, 'copy', dict(COPY, blocks=[row, SECOND]))
        for blocks in (None, [FIRST], [FIRST, FIRST, SECOND]):
            with self.assertRaises(ValueError):
                edit(self.p, 'copy', dict(COPY, blocks=blocks))
        self.assertEqual(call('Open', projectId=self.p['projectId'])['rev'], self.p['rev'])

    def test_annotations_never_spoken_and_approval_versions(self):
        p = edit(self.p, 'copy', DRAFT)
        with self.assertRaises(ValueError):
            edit(p, 'script', FILM)
        p = confirm(p, 'copy')
        a, b = SCRIPT['shots']
        for rows in ([dict(a, chapter='别章'), b], [dict(a, line='看见'), dict(b, line='星星。抬头。')]):
            with self.assertRaisesRegex(ValueError, '逐段'):
                edit(p, 'script', dict(shots=rows))
        with self.assertRaises(ValueError):
            edit(p, 'script', dict(FILM, plan=dict(PLAN, approved=True)))
        p = confirm(edit(p, 'script', FILM), 'script')
        self.assertEqual(p['stage'], 'demo')
        self.assertEqual(p['approvals']['script']['inputs']['copy'], p['refs']['copy'])
        self.assertEqual(p['documents']['script'], FILM)
        q = edit(p, 'copy', dict(DRAFT, blocks=[FIRST, dict(SECOND, kind='分析')]))
        self.assertNotIn('script', q['refs'])
        self.assertNotIn('copy', q['approvals'])
        with self.assertRaisesRegex(ValueError, '文案版本'):
            write('Restore', confirm(q, 'copy'), part='script', fromRev=p['rev'])

    def test_modified_interview_cannot_reassign_old_evidence(self):
        p = edit(self.p, 'copy', DRAFT)
        q = edit(p, 'interview', dict(turns=[TURN], notes=[dict(NOTE, url='https://example.org/sun')]))
        with self.assertRaisesRegex(ValueError, '访谈及资料版本'):
            write('Restore', edit(q, 'brief', BRIEF), part='copy', fromRev=p['rev'])

    def test_locks_protect_text_citations_and_shots(self):
        p = edit(self.p, 'copy', dict(DRAFT, blocks=[dict(FIRST, locked=True), SECOND]))
        for bad in (COPY, dict(DRAFT, body='改写。\n抬头。'), dict(DRAFT, blocks=[dict(FIRST, kind='观点'), SECOND])):
            with self.assertRaisesRegex(ValueError, '锁定段落'):
                edit(p, 'copy', bad)
        p = confirm(edit(p, 'copy', DRAFT), 'copy')
        a, b = SCRIPT['shots']
        p = edit(p, 'script', dict(shots=[dict(a, locked=True), b]))
        with self.assertRaisesRegex(ValueError, '锁定镜头'):
            edit(p, 'script', dict(shots=[dict(a, frames=1), b]))
        p = edit(p, 'script', dict(shots=[dict(a, locked=True), dict(b, visual='月光')]))
        self.assertEqual(p['documents']['script']['shots'][1]['visual'], '月光')
        self.assertFalse(edit(p, 'script', SCRIPT)['documents']['script']['shots'][0].get('locked'))

    def test_structured_suggestions_cannot_change_locks(self):
        docs = self.p['documents']
        def draft(value):
            return studio_writer.parse('copy', json.dumps(value), docs, sources=1)
        self.assertEqual(draft(DRAFT), DRAFT)
        locked = dict(DRAFT, blocks=[dict(FIRST, locked=True), SECOND])
        for value in (COPY, locked):
            with self.assertRaises(ValueError):
                draft(value)
        docs['copy'] = locked
        with self.assertRaises(ValueError):
            draft(DRAFT)
        self.assertEqual(draft(locked), locked)
        rows = [dict(index=i, chapter=x['chapter'], visual=x['visual'])
                for i, x in enumerate(SCRIPT['shots'], 1)]
        script = studio_writer.parse('script', json.dumps(dict(shots=rows, plan=PLAN)), docs)
        self.assertEqual(script['plan'], PLAN)
        self.assertEqual([x['line'] for x in script['shots']], COPY['body'].splitlines())
        self.assertEqual(sum(x['frames'] for x in script['shots']), TOPIC['seconds']*30)
