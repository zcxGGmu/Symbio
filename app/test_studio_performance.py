from pathlib import Path
import tempfile
import unittest
import wave
from unittest.mock import patch

import studio_performance as perf
from studio_align import symbols


class VoiceDirection(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home=Path(tmp.name)
        self.line='我想，在“等待”两个字上停一下。'
        self.shot=dict(id='2'*16,line=self.line,frames=120)
        self.path=self.home/'captions.srt'
        self.srt='1\n00:00:00,100 --> 00:00:01,000\n我想，\n\n2\n00:00:01,000 --> 00:00:03,900\n在“等待”两个字上停一下。\n'

    def test_tone_and_emphasis_are_auditable_and_preserve_words(self):
        plan=perf.direction(self.shot,1,4)
        self.assertEqual((plan['tone'],plan['focus']),('沉思','等待'))
        self.assertEqual(perf.direction(self.shot,3,4)['tone'],'收束')
        for line in [self.line,'他说，后来跑起来了。','“二十件”，究竟意味着什么？','应当核实，不能当成事实。']:
            for tone in perf.TONES:
                for n in range(4):
                    self.assertEqual(symbols(perf.reading(line,tone,n)),symbols(line))
        with self.assertRaises(ValueError):
            perf.reading('[[rset]]这里','好奇',1)

    def test_sheet_is_frame_exact(self):
        self.path.write_text(self.srt)
        sheet=perf.cue_sheet([self.shot],self.path)
        self.assertEqual([x['start'] for x in sheet[self.shot['id']]],[3,30])
        for bad in [self.srt.replace('等待','更改'),self.srt.replace('100','101'),self.srt.replace('03,900','04,100'),
                    self.srt.replace('2\n','3\n'),self.srt.replace('01,000','02,000',1)]:
            self.path.write_text(bad)
            with self.assertRaises(ValueError):
                perf.cue_sheet([self.shot],self.path)

    def test_tempo_respects_limits_and_uses_character_positions(self):
        self.path.write_text(self.srt)
        cues=perf.cue_sheet([self.shot],self.path)[self.shot['id']]
        plan=perf.direction(self.shot,0,2)
        chars=[dict(start=.06+i*.34,end=.21+i*.34) for i in range(len(symbols(self.line)))]
        audio=self.home/'s.wav'
        for sec in (4,6):
            with wave.open(str(audio),'wb') as f:
                f.setparams((1,2,24000,0,'NONE',''))
                f.writeframes(b'\x01\x02'*24000*sec)
            take=perf.performance(audio,chars,cues,self.shot,plan)
            if sec==6:
                self.assertIsNone(take)
            else:
                self.assertEqual(take['accent'],(chars[3]['start'],chars[4]['end']))
                self.assertTrue(all(.86<=r<=1.175 for _,r in take['rates']))
                with patch.object(perf.media,'ff',return_value=b'\x01\x02'*92000):
                    self.assertEqual(len(perf.speak(take,self.shot,plan,'自动')),120*1600)
                with patch.object(perf.media,'ff',return_value=b'\x01\x02'*96001):
                    with self.assertRaisesRegex(ValueError,'尾音'):
                        perf.speak(take,self.shot,plan,'自动')

    def test_different_roles_and_global_control(self):
        for text,name in [('哪一份呢？','好奇'),('他表示，感谢大家。','亲切'),
                          ('读书，思考，练习，复盘。','明快'),('准备好了。','平实')]:
            shot=dict(self.shot,line=text)
            self.assertEqual(perf.direction(shot,1,5)['tone'],name)
            self.assertEqual(perf.direction(shot,1,5,'克制')['tone'],'平实')
