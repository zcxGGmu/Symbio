"""Short synthetic AV roundtrip. Existing FFmpeg tools only."""
from array import array
from pathlib import Path
import tempfile
import unittest
import wave

import studio_demo_render as demo
import studio_render as media


@unittest.skipUnless(media.tools()['ffmpeg'] and media.tools()['ffprobe'], '需要本机视频工具')
class RenderDemo(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.size = (1280, 720)
        self.frame = bytes([40, 70, 120])*(1280*720)
        with wave.open(str(self.folder/'mix.wav'), 'wb') as f:
            f.setparams((2, 2, 48000, 0, 'NONE', 'not compressed'))
            f.writeframes(array('h', [1000]*120+[-1000]*120)*400)

    def test_roundtrip_unmodified_output_and_bad_timing(self):
        result = demo.encode(self.folder, 30, [self.frame]*30, self.size)
        movie = self.folder/'demo.mp4'
        self.assertEqual(result['sha256'], media.digest(movie))
        self.assertEqual(result['frames'], 30)
        with self.assertRaises(ValueError):
            demo.verify(movie, 31)
        with self.assertRaises(ValueError):
            demo.encode(self.folder, 30, [], self.size)
        self.assertEqual(result['sha256'], media.digest(movie))

    def test_missing_malformed_and_extended_pictures_never_promoted(self):
        for frames, pictures in [(29, []), (30, [self.frame]), (30, [bytes(14)]), (30, [self.frame]*31)]:
            with self.assertRaises(ValueError):
                demo.encode(self.folder, frames, pictures, self.size)
            self.assertFalse((self.folder/'demo.mp4').exists())
