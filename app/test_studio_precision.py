from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import studio_precision as p


class Precision(unittest.TestCase):
    def test_exact_text_and_silences(self):
        line='“先等等。” 停一会儿，第二次才听到信号。'
        raw=[dict(char=c,start=i*.2,end=i*.2+.1) for i,c in enumerate(p.symbols(line))]
        first=len(p.symbols(p.groups(line)[0]))
        for c in raw[first:]:
            c['start']+=2
            c['end']+=2
        cues=p.boundaries(line,180,raw)
        self.assertEqual(''.join(x['text'] for x in cues),line)
        self.assertGreater(cues[1]['start']-cues[0]['end'],45)
        with self.assertRaises(ValueError):
            p.boundaries(line,180,raw[:-1])
        with self.assertRaises(ValueError):
            p.boundaries(line,20,raw)

    @patch.object(p.runtime,'installed',return_value={'whisperx':True})
    def test_multi_batch_cache_silent_and_changed_audio(self,installed):
        shots=[dict(id=str(i),frames=2700,line='好。') for i in range(7)]
        shots.append(dict(id='7',frames=12,line=''))
        def fake(batch,poll):
            return dict(engine='WhisperX',version='test',chars=[
                dict(char='好',start=.25+i*90,end=.6+i*90) for i in range(len(batch))])
        with tempfile.TemporaryDirectory() as tmp, patch.object(p,'infer',side_effect=fake) as run:
            paths={s['id']:Path(tmp)/s['id'] for s in shots}
            for k,path in paths.items():
                path.write_bytes(k.encode())
            def align():
                return p.align(shots,paths,Path(tmp),lambda x:None,lambda:None)
            cues=align()
            self.assertEqual(cues['7'],[])
            self.assertEqual(cues['0'],cues['6'])
            self.assertEqual(run.call_count,4)
            self.assertEqual(align(),cues)
            self.assertEqual(run.call_count,4)
            paths['4'].write_bytes(b'updated')
            self.assertEqual(align(),cues)
            self.assertEqual(run.call_count,5)

    def test_short_intro_does_not_break_next_clause(self):
        line='接下来，咱们专门追那道从体外发出去的信号。'
        self.assertEqual(p.groups(line),['接下来，','咱们专门追那道从体外发出去的信号。'])

    def test_no_silent_fallback(self):
        with patch.object(p.runtime,'installed',return_value={'whisperx':False}):
            with self.assertRaisesRegex(ValueError,'WhisperX'):
                p.align([],{},None,None,None)
