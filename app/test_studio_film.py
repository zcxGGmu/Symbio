"""Disposable exact-frame master assembly and subtitle boundaries."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
import wave

import desk
import production
import studio_demo
import studio_film as film
from test_studio_content import confirm
from test_studio_demo import fixture


class Plan(unittest.TestCase):
    def test_long_chapter_and_script_drift(self):
        refs = dict(script=7, demo=11)
        shot = dict(id='f'*16, chapter='夜班', frames=18030, line='还好。', visual='日历')
        p = dict(projectId='d'*16, refs=refs, approvals=dict(demo=dict(inputs=refs)),
                 documents=dict(script=dict(shots=[shot])))
        cue = dict(text=shot['line'], start=18000, end=18030)
        t = dict(project=p['projectId'], refs=refs, frames=18030, fps=30, captions=[cue],
                 shots=[dict(shot, start=0, end=18030)])
        self.assertEqual(film.plan(p, t), [dict(title='夜班', start=0)])
        self.assertIn('00:10:01,000', film.srt(t))
        for change in [dict(frames=18000), dict(refs={}), dict(captions=[]),
                       dict(captions=[dict(cue, end=18031)]), dict(captions=[dict(cue, text='改稿')])]:
            with self.assertRaises(ValueError):
                film.plan(p, dict(t, **change))
        with self.assertRaises(ValueError):
            film.plan(dict(p, approvals={}), t)


@unittest.skipUnless(film.media.tools()['ffmpeg'] and film.media.tools()['ffprobe'], '需要本机视频工具')
class Film(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        for guard in (patch.object(desk, 'DATA', self.folder/'store'), patch.object(production, 'ACCESS', {}),
                      patch.object(desk.ZONE, 'practice', True, create=True)):
            guard.start()
            self.addCleanup(guard.stop)
        p, movie, t = fixture(self.folder)
        self.p = confirm(studio_demo.attach(p, movie, t), 'demo')
        self.timeline = dict(t, refs=self.p['refs'])
        self.mix = self.folder/'mix.wav'
        self.parts = [(movie, self.p['documents']['demo'])]

    def make(self):
        return film.assemble(self.folder, self.p, self.timeline, self.parts, self.mix)

    def test_valid_master_and_no_overwrite(self):
        result = self.make()
        self.assertEqual(result['frames'], 30)
        self.assertEqual([c['start'] for c in result['chapters']], [0, 15])
        with self.assertRaises(ValueError):
            self.make()

    def test_reject_damaged_or_stale_inputs(self):
        with self.assertRaises(ValueError):
            film.plan(dict(self.p, refs=dict(self.p['refs'], demo=19)), self.timeline)
        movie, report = self.parts[0]
        self.parts = [(movie, dict(report, sha256='0'*64))]
        with self.assertRaises(ValueError):
            self.make()
        self.parts = [(movie, report)]
        with wave.open(str(self.mix), 'wb') as f:
            f.setparams((2, 2, 48000, 0, 'NONE', 'not compressed'))
            f.writeframes(bytes(100))
        with self.assertRaises(ValueError):
            self.make()
        self.assertFalse((self.folder/'film.mp4').exists())

    def test_many_fractional_shots_keep_exact_master_clock(self):
        # 5/30 s cannot be represented exactly in the concat demuxer's microseconds.
        clip=self.folder/'fractional.mp4'
        film.media.ff('-f','lavfi','-i','color=size=1280x720:rate=30',
                      '-frames:v',5,'-c:v','libx264','-bf',0,'-video_track_timescale',90000,clip)
        report=dict(width=1280,height=720,frames=5,sha256=film.media.digest(clip))
        total=5*39
        with wave.open(str(self.mix),'wb') as f:
            f.setparams((2,2,48000,0,'NONE',''))
            f.writeframes(b'\x00\x06\x00\x06'*(1600*total))
        timeline=dict(frames=total,shots=[{}]*39,captions=[])
        result=film.join(self.folder,timeline,[(clip,report)]*39,self.mix,[])
        self.assertEqual((result['frames'],result['fps']),(total,30))
