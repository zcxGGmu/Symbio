from array import array
import hashlib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import wave

import studio_retouch as retouch

RATE = retouch.RATE
SOUND = array('h', [4000, -4000])*(RATE//8)
SILENCE = array('h', [0])*(RATE//2)
TRACK = (SILENCE+SOUND+SILENCE+SOUND).tobytes()


class LocalPause(unittest.TestCase):
    def test_signed_offsets_preserve_every_voiced_sample(self):
        for delta in [-.154, .117]:
            result, edits = retouch.adjust(TRACK, [(.5, .5-delta), (1.25, 1.25)])
            self.assertEqual(len(edits), 1)
            n = round((.02-delta)*RATE)
            samples = array('h', result)
            self.assertEqual(len(result), len(TRACK))
            self.assertEqual(samples[RATE//2+n:3*RATE//4+n], SOUND)
            self.assertEqual(result[2*RATE:], TRACK[2*RATE:])
            self.assertEqual(sum(x != 0 for x in samples), len(SOUND)*2)

    def test_no_safe_gap_no_edit(self):
        for track, delta in [(TRACK, .1), (TRACK, -.27), ((SOUND*6).tobytes(), .151),
                             ((SILENCE+SOUND*4).tobytes(), .151)]:
            self.assertEqual(retouch.adjust(track, [(.5, .5-delta)]), (track, []))

    def test_stale_cache_does_not_regenerate(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)
            recipe = dict(speaker='Serena', plans=[dict(take=1, tone='好奇')])
            with patch.object(retouch.voice, 'generate') as generate, self.assertRaisesRegex(ValueError, '缓存'):
                retouch.restore([dict(line='确认吗？')], {}, path, path, recipe, print, lambda: None)
            generate.assert_not_called()

    def attempt(self, after, locked=False, corrupt=False):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)
            clip = path/'speech'
            clip.write_bytes(TRACK)
            with wave.open(str(path/'voice.wav'), 'wb') as f:
                f.setparams((1, 2, RATE, 0, 'NONE', ''))
                f.writeframes(TRACK)
            digest = hashlib.sha256((path/'voice.wav').read_bytes()).hexdigest()
            shots = [dict(id='speech', locked=locked)]
            sheet = dict(speech=[dict(text='甲', start=12), dict(text='乙', start=36)])
            plans = [dict(driftMs=[120, 50])]
            mix = dict(tracks=dict(voice='stale' if corrupt else digest), sound=dict(plans=plans))
            def timing(home, shot, file):
                return [dict(start=.52 if file == clip else after), dict(start=1.25)]
            with patch.object(retouch, 'restore'), patch.object(retouch, 'alignment', side_effect=timing), \
                 patch.object(retouch.precision, 'align') as align:
                result = retouch.repair(shots, sheet, path, path, mix, lambda _: None, lambda: None)
            self.assertEqual(plans[0]['driftMs'], [120, 50])
            if locked:
                align.assert_not_called()
            if result is None:
                self.assertEqual(clip.read_bytes(), TRACK)
            return result

    def test_protected_or_not_better(self):
        self.assertIsNone(self.attempt(.41, locked=True))
        self.assertIsNone(self.attempt(.51))
        with self.assertRaisesRegex(ValueError, '原旁白'):
            self.attempt(.41, corrupt=True)

    def test_measured_improvement(self):
        plans, result = self.attempt(.42)
        self.assertEqual(result[0]['before'], [120, 50])
        self.assertEqual(plans[0]['driftMs'], [20, 50])
