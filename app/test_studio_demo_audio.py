"""Synthetic content sound checks, without models, credentials or desktop access."""
from pathlib import Path
import tempfile
from unittest.mock import patch
import unittest
import wave

import studio_demo_audio as audio
from test_studio_content import BRIEF, SCRIPT


def project():
    return dict(refs=dict(script=6), approvals=dict(script={}), documents=dict(script=SCRIPT,
                brief=dict(BRIEF, style='下班聊天'), selection=dict(scriptRev=6, ranges=[[0, 3600]])))


class DemoAudio(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.file = self.folder/'take.wav'
        audio.wavefile(self.file, b'\x22\x15'*audio.RATE)
        self.p = project()

    def test_default_and_manual_cast_cache_only(self):
        self.assertEqual(audio.choose_voice(self.p), 'Serena')
        self.assertEqual(audio.choose_voice(self.p, 'Uncle_Fu'), 'Uncle_Fu')
        with self.assertRaises(ValueError):
            audio.choose_voice(self.p, 'unsupported')
        with patch.object(audio.voice, 'installed', return_value=True), \
             patch.object(audio.voice, 'cache_file', return_value=(None, True)), \
             patch.object(audio.voice, 'generate', side_effect=AssertionError('offline')):
            speaker, paths = audio.synthesize(self.p, self.folder)
            self.assertEqual((speaker, len(paths)), ('Serena', 1))
            self.assertEqual(paths[0].parent, self.folder)
            self.p['documents']['selection']['ranges'] = [[15, 3615]]
            with self.assertRaisesRegex(ValueError, '起点'):
                audio.synthesize(self.p, self.folder)

    def test_exact_samples_and_caption_content(self):
        cues = [[(0, '看见'), (.5, '星星。')]]
        result = audio.assemble(self.p, [(self.file, 12)], cues, self.folder)
        self.assertEqual(result['frames'], 3600)
        self.assertEqual(result['captions'][1], dict(start=27, end=42, text='星星。'))
        self.assertIn('00:00:00,900', (self.folder/'captions.srt').read_text())
        with wave.open(str(self.folder/'voice.wav')) as take:
            self.assertEqual(take.getnframes(), 120 * audio.RATE)
        for bad in [[], [[]], [[(0, '遗漏')]], [[(0, '看见'), (5, '星星。')]]]:
            with self.assertRaises(ValueError):
                audio.assemble(self.p, [(self.file, 0)], bad, self.folder)

    def test_no_cut_oversized_or_silent_take(self):
        with self.assertRaises(ValueError):
            audio.place(self.file, 20, 0)
        audio.wavefile(self.file, bytes(audio.RATE))
        with self.assertRaises(ValueError):
            audio.place(self.file, 30, 0)
        self.p['documents']['selection']['scriptRev'] = 3
        with self.assertRaises(ValueError):
            audio.selected(self.p)

    def test_no_music_and_ducking_are_explicit(self):
        with patch.object(audio.render, 'ff') as run:
            self.file.rename(self.folder/'voice.wav')
            self.assertFalse(audio.mix(self.folder, 30)['duck'])
            self.assertNotIn('sidechaincompress', str(run.call_args))
            self.assertTrue(audio.mix(self.folder, 30, self.folder/'voice.wav')['duck'])
            self.assertIn('sidechaincompress', str(run.call_args))
            with self.assertRaises(ValueError):
                audio.mix(self.folder, 3601)
