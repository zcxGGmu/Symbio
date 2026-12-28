"""Exercise studio receipts through a disposable project, including actual playback bytes."""
from array import array
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4
import wave

import desk
import production
import studio_demo as demo
from test_studio_content import SCRIPT, call, confirm, edit, scripted, write


def fixture(folder):
    """Two shots and one second of synthetic AV, never the user's movie."""
    p = scripted()
    p = edit(p, 'script', dict(shots=[dict(s, frames=15) for s in SCRIPT['shots']]))
    p = edit(confirm(p, 'script'), 'selection', dict(scriptRev=p['refs']['script'], ranges=[[0, 30]]))
    parts = demo.sound.selected(p)
    timeline = dict(project=p['projectId'], refs=p['refs'], fps=30, frames=30, voice='测试旁白', music='', mix={},
                    shots=[dict(id=c.shot, original=c.original, offset=c.offset, start=c.start, end=c.end,
                                line=s['line'], visual=s['visual']) for c, s in parts],
                    captions=[dict(start=c.start, end=c.end, text=s['line']) for c, s in parts])
    with wave.open(str(folder/'mix.wav'), 'wb') as f:
        f.setparams((2, 2, 48000, 0, 'NONE', 'not compressed'))
        f.writeframes(array('h', [500]*120+[-500]*120)*400)
    frame = bytes([40, 70, 120])*(1280*720)
    demo.encoder.encode(folder, 30, [frame]*15+[frame[::-1]]*15, (1280, 720))
    return p, folder/'demo.mp4', timeline


@unittest.skipUnless(demo.media.tools()['ffmpeg'] and demo.media.tools()['ffprobe'], '需要本机视频工具')
class Demo(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name)
        for guard in (patch.object(desk, 'DATA', folder/'store'), patch.object(production, 'ACCESS', {}),
                      patch.object(desk.ZONE, 'practice', True, create=True)):
            guard.start()
            self.addCleanup(guard.stop)
        self.project, self.movie, self.timeline = fixture(folder)

    def attach(self):
        return demo.attach(self.project, self.movie, self.timeline)

    def test_worker_only_checks_inputs_and_stale_results(self):
        p = self.project
        with self.assertRaises(ValueError):
            edit(p, 'demo', dict(path=str(self.movie)))
        with self.assertRaises(ValueError):
            write('Confirm', p, part='demo', version=p['rev'], approved=True)
        with self.assertRaises(ValueError), patch.object(desk.ZONE, 'practice', False):
            self.attach()
        cues = self.timeline['captions']
        for invalid in [dict(frames=31), dict(refs={}), dict(captions=[]),
                        dict(captions=[dict(cues[0], end=16), dict(cues[1], start=16)]),
                        dict(shots=[dict(s, line='改稿') for s in self.timeline['shots']])]:
            with self.assertRaises(ValueError):
                demo.attach(p, self.movie, dict(self.timeline, **invalid))
        edit(p, 'copy', dict(body='已重写'))
        with self.assertRaises(ValueError):
            self.attach()
        self.assertNotIn('demo', call('Open', projectId=p['projectId'])['refs'])

    def test_stream_scope_integrity_and_revoke(self):
        p = self.attach()
        token = p['demoUrl'].split('/')[2]
        with patch.object(desk.ZONE, 'practice', False):
            self.assertTrue(production.stream(token, 'poster.jpg').is_file())
            path = production.stream(token, 'demo.mp4')
            self.assertEqual(path.read_bytes(), self.movie.read_bytes())
            self.assertFalse(desk.ZONE.practice)
        with self.assertRaises(ValueError):
            production.stream(token, '../demo.mp4')
        with self.assertRaises(ValueError):
            production.stream('wrong', 'demo.mp4')
        path.write_bytes(b'changed')
        with self.assertRaises(ValueError):
            production.stream(token, 'demo.mp4')
        with self.assertRaises(ValueError):
            confirm(p, 'demo')
        path.write_bytes(self.movie.read_bytes())
        changed = edit(p, 'copy', dict(body='新稿'))
        self.assertNotIn('demoUrl', changed)
        with self.assertRaises(ValueError):
            production.stream(token, 'demo.mp4')

    def test_notes_bind_frames_revision_and_c3(self):
        p = self.attach()
        v = p['refs']['demo']
        self.assertEqual(p['stage'], 'demo')
        self.assertNotIn('demo', p['approvals'])
        args = dict(version=v, start=14, end=16, body=' 停一停 ', actionId=uuid4().hex)
        for change in [dict(version=v-1), dict(start=-1), dict(end=31), dict(start=16), dict(body=' ')]:
            with self.assertRaises(ValueError):
                write('Note', p, **dict(args, **change))
        updated = write('Note', p, **args)
        self.assertEqual(updated['refs'], p['refs'])
        self.assertEqual(updated['notes'][0]['shots'], [s['id'] for s in SCRIPT['shots']])
        self.assertTrue(write('Note', p, **args)['replayed'])
        with self.assertRaises(ValueError):
            confirm(p, 'demo')
        accepted = confirm(updated, 'demo')
        self.assertEqual(accepted['approvals']['demo']['inputs'], p['refs'])
        self.assertEqual(accepted['stage'], 'production')
        with self.assertRaises(ValueError):
            write('Note', accepted, version=v, start=0, end=15, body='意见')
        changed = edit(accepted, 'selection', dict(scriptRev=p['refs']['script'], ranges=[[15, 30], [0, 15]]))
        self.assertTrue('notes' not in changed and 'demo' not in changed['approvals'])
        history = call('Read', projectId=p['projectId'], revision=updated['rev'])
        self.assertEqual(history['notes'][0]['body'], '停一停')
