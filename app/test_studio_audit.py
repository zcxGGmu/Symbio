from array import array
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import production
import studio_audit as audit
from test_studio_content import call, confirm
from test_studio_delivery import fixture


class TimeCodes(unittest.TestCase):
    def test_first_mix_anchors_are_bound_to_exact_wav_and_do_not_resynthesize(self):
        import hashlib
        import wave
        import studio_cut as cut
        import studio_precision as precision
        import studio_inputs as inputs
        with tempfile.TemporaryDirectory() as tmp:
            home=Path(tmp)
            cache=inputs.directory(home,'旁白')
            word=inputs.directory(home,'逐字')
            speaker='Serena'
            s=dict(id='a'*16,line='你好。',frames=30)
            tag=cut.voice.clip_key(s['line'],speaker)
            path=cache/(tag+'.wav')
            def save(dest,pcm):
                with wave.open(str(dest),'wb') as f:
                    f.setparams((1,2,cut.RATE,0,'NONE',''))
                    f.writeframesraw(pcm)
            save(path,array('h',[1100]*16000).tobytes())
            cut.voice.register(path,dict(speaker=speaker),cut.media)
            pcm,_=cut.timing(s,path,1,True)
            save(home/'original.wav',pcm)
            track=cut.media.digest(home/'original.wav')
            key=precision.runtime.signature(['content-zh-1',s['line'],hashlib.sha256(pcm).hexdigest()])
            captions={s['id']:[dict(text='你好。',start=3,end=19)]}
            mix=dict(director=dict(voice=speaker,film=dict(sha256='a')),timing='whisperx',tracks=dict(voice=track))
            def measure():
                return audit.original_offsets(home,[s],captions,dict(mix=mix,sha256='a'),lambda:None)
            with patch.object(cut.voice,'generate',side_effect=AssertionError('unexpected synthesis')):
                self.assertIsNone(measure())
                aligned=word/(key+'.json')
                inputs.save(aligned,dict(engine='WhisperX',chars=[
                    dict(char='你',start=.14,end=.29),dict(char='好',start=.3,end=.45)]))
                self.assertEqual(measure(),[dict(shot=s['id'],driftMs=[40])])
                mix['tracks']['voice']='changed'
                self.assertIsNone(measure())
                mix['tracks']['voice']=track
                inputs.save(aligned,dict(engine='WhisperX',chars=[]))
                with self.assertRaises(ValueError):
                    measure()
                path.unlink()
                self.assertIsNone(measure())

    def test_blank_and_hold_thresholds(self):
        black = bytes(audit.SIZE)
        white = bytes([255])*audit.SIZE
        frame = bytes([88])*audit.SIZE
        self.assertEqual(list(audit.runs(black*5+frame*119)), [])
        self.assertEqual(list(audit.runs(black*6+frame*120+white*7)),
                         [('black', 0, 6), ('hold', 6, 126), ('white', 126, 133)])

    def analyze(self, plans, size=60, poll=lambda: None):
        shots = [dict(id='one', frames=30), dict(id='two', frames=30, locked=True)]
        cues = {s['id']:[dict(start=3, end=27, text='一个测试')] for s in shots}
        pcm = array('h', [500]*8000+[0]*8000)
        return audit.examine(shots, cues, plans, bytes([88])*audit.SIZE*size, pcm,
                             dict(lufs=-17, truePeak=-2), poll)

    def test_offsets_are_absolute_and_lock_is_visible(self):
        data = self.analyze([dict(shot='one', driftMs=[100]), dict(shot='two', driftMs=[101])])
        self.assertEqual([i['code'] for i in data['issues']], ['drift', 'quiet'])
        self.assertTrue(data['issues'][0]['locked'])
        self.assertEqual([(i['shot'], i['start'], i['end'], i['cue']) for i in data['issues']],
                         [(2, 33, 57, 2)]*2)
        self.assertEqual(data['meanMs'], 100.5)

    def test_missing_measurements_are_explicit(self):
        data = self.analyze(None)
        self.assertIsNone(data['maxMs'])
        self.assertEqual(data['measured'], 0)
        self.assertEqual(len(data['issues']), 1)

    def test_reject_truncated_or_stale_input(self):
        for plans in ([], [dict(shot='two'), dict(shot='one')],
                      [dict(shot='one', driftMs=[]), dict(shot='two', driftMs=[11])]):
            with self.assertRaises(ValueError):
                self.analyze(plans)
        with self.assertRaises(ValueError):
            self.analyze(None, size=59)
        def stop():
            raise ValueError('stop')
        with self.assertRaisesRegex(ValueError, 'stop'):
            self.analyze(None, poll=stop)


@unittest.skipUnless(all(audit.media.tools()[k] for k in ('ffmpeg','ffprobe')) and Path('/usr/bin/sips').exists(),
                     '需本机编码工具')
class ReadOnlyReview(unittest.TestCase):
    def test_real_media_and_scope(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(production, 'ACCESS', {}), \
             patch.object(desk, 'DATA', Path(tmp)/'store'), patch.object(desk.ZONE, 'practice', True, create=True):
            p = fixture(Path(tmp))
            result = audit.review(p, lambda _: None, lambda: None)
            self.assertEqual((result['shots'], result['frames'], result['cues']), (2, 30, 2))
            self.assertEqual(result['sha256'], p['documents']['film']['sha256'])
            self.assertEqual(call('Open', projectId=p['projectId'])['rev'], p['rev'])
            for invalid in (dict(p, practice=False), dict(p, source='media'), confirm(p, 'film')):
                with self.assertRaises(ValueError):
                    audit.scope(invalid)


class VerifyResult(unittest.TestCase):
    def test_reject_new_warning_or_tampered_revision(self):
        old = dict(issues=[dict(code='drift', shot=3, start=120, end=160)],
                   frames=200, shots=3, measured=4, cues=4, sha256='old',
                   maxMs=160, meanMs=55, lufs=-17)
        new = dict(old, sha256='new', maxMs=45, meanMs=26, issues=[])
        edits = [dict(shot=3)]
        audit.verify_repair(old, new, edits)
        for change in [dict(issues=[dict(code='quiet', shot=3, start=120, end=160)]),
                       dict(sha256='old'), dict(frames=199), dict(measured=2), dict(lufs=-15.5),
                       dict(maxMs=180), dict(meanMs=90)]:
            with self.assertRaises(ValueError):
                audit.verify_repair(old, dict(new, **change), edits)
        with self.assertRaises(ValueError):
            audit.verify_repair(old, new, [dict(shot=1)])
