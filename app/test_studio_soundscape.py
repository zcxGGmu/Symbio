from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import unittest
import wave

import desk
import studio_soundscape as sound
import studio_inputs as inputs
import studio_render as media


class Environment(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        patcher=patch.object(desk,'DATA',self.root)
        patcher.start()
        self.addCleanup(patcher.stop)
        zone=patch.object(desk.ZONE,'practice',True,create=True)
        zone.start()
        self.addCleanup(zone.stop)
        sound.directory().mkdir(parents=True)
        self.file=sound.directory()/'park.wav'
        with wave.open(str(self.file),'wb') as f:
            f.setparams((1,2,24000,0,'NONE',''))
            f.writeframes(bytes(120000))
        self.item=dict(id='park.wav',title='公园',license='自有',approved=True,tags=['树林'],source='练习',sha256=media.digest(self.file))
        self.manifest=sound.directory()/'清单.json'

    def test_manifest_is_explicit_and_scoped(self):
        self.assertEqual(sound.ambience(),[])
        for changes in [dict(license='未知'),dict(id='../park.wav'),dict(tags=['树']),dict(sha256=''),dict(approved=1)]:
            inputs.save(self.manifest,[dict(self.item,**changes)])
            with self.assertRaises(ValueError):
                sound.ambience()
        inputs.save(self.manifest,[dict(self.item,approved=False)])
        self.assertEqual(sound.ambience(),[])
        inputs.save(self.manifest,[self.item])
        self.file.rename(self.root/'moved')
        self.file.symlink_to(self.root/'moved')
        with self.assertRaises(ValueError):
            sound.ambience()

    def test_subtitle_anchors_do_not_spill_or_repeat(self):
        inputs.save(self.manifest,[self.item])
        library=sound.ambience()
        shots=[dict(id=str(i),frames=300,line='树林') for i in range(7)]
        sheet={s['id']:[dict(start=280,end=299,text='树林')] for s in shots}
        self.assertEqual(sound.events(shots,sheet,[]),[])
        rows=sound.events(shots,sheet,library)
        self.assertEqual([(x['start'],x['end']) for x in rows],[(225,300),(2025,2100)])
        self.assertFalse(sound.events([dict(shots[0],line='小河')],sheet,library))

    @unittest.skipUnless(all(media.tools()[k] for k in ('ffmpeg','ffprobe')),'需本机编码工具')
    def test_exact_score_and_decoded_pcm_with_or_without_bed(self):
        folder=self.root
        shots=[dict(frames=150,chapter='走近树林')]
        plans=[dict(tone='沉思')]
        for name,freq in [('voice.wav',410),('test.wav',210)]:
            media.ff('-f','lavfi','-i','sine=f=%d:d=5'%freq,'-ar',24000,'-ac',1,folder/name)
        audio,method,rows=sound.background(shots,plans,{'本期原创':folder/'test.wav'},folder,folder,print,lambda:None)
        self.assertEqual(method,'整片配乐')
        self.assertEqual(rows[0]['name'],'本期原创')
        media.ff('-f','lavfi','-i','sine=f=130:d=1','-ar',48000,'-ac',2,self.file)
        effect=dict(self.item,sha256=media.digest(self.file),start=90,end=120)
        fx=sound.effects(folder,[effect],150,lambda:None)
        with wave.open(str(fx),'rb') as f:
            self.assertFalse(any(f.readframes(144000)))
            self.assertTrue(any(f.readframes(48000)))
        for balance in ('均衡','纯旁白'):
            only=balance=='纯旁白'
            meta=sound.mix(folder,shots,plans,None if only else audio,None if only else fx,balance)
            self.assertEqual(meta['duck'],not only)
            self.assertEqual(len(meta['tracks']),1 if only else 3)
            self.assertLess(sound.measure(folder/'mix.wav')['truePeak'],-1)
