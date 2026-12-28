from array import array
import math
import tempfile
from pathlib import Path
import unittest
import wave
from unittest.mock import patch

import desk
import studio_screening as screen
import studio_inputs as inputs
import studio_demo_audio as sound


@unittest.skipUnless(screen.media.tools()['ffmpeg'],'需要 FFmpeg')
class Screening(unittest.TestCase):
    def test_real_chapter_mix_and_no_silent_fallback(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(desk,'DATA',Path(tmp)):
            home=inputs.root('c'*16)
            home.mkdir(parents=True)
            shots=[dict(chapter=k,frames=150) for k in '开合']
            outline=[('开','','轻快'),('合','','舒缓')]
            lib={}
            for n in [0,1,2]:
                path=home/(str(n)+'.wav')
                sound.wavefile(path,array('h',[int(5000*math.sin(n*j*.13)) for j in range(120000)]))
                lib[str(n)]=path
            args=home,shots,outline
            with self.assertRaises(ValueError):
                screen.score(*args,{'0':lib['0']},print,lambda:None)
            token,rows=screen.score(*args,lib,lambda s:None,lambda:None)
            self.assertEqual([r['name'] for r in rows],['2','1'])
            with wave.open(str(inputs.asset('c'*16,'music',token))) as f:
                self.assertEqual(f.getnframes(),480000)

    def test_reject_clipping(self):
        with patch.object(screen.media,'ff',return_value=array('h',[32767]*10).tobytes()):
            with self.assertRaisesRegex(ValueError,'削波'):
                screen.screen('file',[],10,None,lambda s:None,lambda:None)

    def test_decoded_frames_are_reviewed(self):
        with tempfile.TemporaryDirectory() as tmp:
            movie=Path(tmp)/'movie.mp4'
            screen.media.ff('-f','lavfi','-i','testsrc2=size=512x288:rate=30:duration=3',
                            '-f','lavfi','-i','sine=duration=3','-c:v','libx264','-c:a','aac',movie)
            shots=[dict(visual='画型：场景；生成：night sky',chapter='章',frames=40)]*3
            def check(mode,req,poll):
                self.assertTrue(all(Path(path).is_file() for path in req['images']))
                return dict(match=[[.26]*3]*3)
            with patch.object(screen.tools,'infer',side_effect=check):
                report=screen.screen(movie,shots,90,tmp,lambda x:None,lambda:None)
            self.assertEqual(report['checked'],3)
            with patch.object(screen.tools,'infer',return_value=dict(match=[[.02]*3]*3)):
                with self.assertRaisesRegex(ValueError,'匹配异常'):
                    screen.screen(movie,shots,90,tmp,lambda x:None,lambda:None)
