"""Exercise the offline tool contracts without using a live model or microphone."""
import http.client
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import studio_ai
import studio_captions as captions
import studio_comfy as comfy
import studio_render as render
from test_production import SHOT

SHOT_AI=dict(SHOT,generator='svd',seed=42,bucket=77,prompt='Green book in soft light.')


class StudioTools(unittest.TestCase):
    def test_validate(self):
        self.assertEqual(studio_ai.plan([SHOT_AI]),[SHOT_AI])
        for bad in [dict(seed=True),dict(bucket=256),dict(prompt=''),dict(seconds=13),
                    dict(generator='custom'),dict(ckpt_name='fake'),dict(host='localhost')]:
            with self.subTest(bad=bad),self.assertRaises(ValueError):
                studio_ai.plan([dict(SHOT_AI,**bad)])

    def test_fixed_graph(self):
        still=comfy.image_graph(SHOT_AI)
        self.assertEqual(still['2']['inputs']['text'],SHOT_AI['prompt'])
        self.assertEqual(still['1']['inputs']['ckpt_name'],comfy.SDXL)
        video=comfy.movie_graph(SHOT_AI,'symbio_'+'a'*32+'.png')
        self.assertEqual(video['3']['inputs']['video_frames'],25)
        self.assertEqual(video['3']['inputs']['motion_bucket_id'],77)
        for name in ['../file.png','/tmp/file.png','file.png','']:
            with self.assertRaises(ValueError):comfy.movie_graph(SHOT_AI,name)

    def test_cache_bound_to_inputs(self):
        changed=dict(SHOT_AI,bucket=53)
        self.assertEqual(comfy.image_key(SHOT_AI),comfy.image_key(changed))
        self.assertNotEqual(comfy.image_key(SHOT_AI),comfy.image_key(dict(changed,seed=2)))
        self.assertNotEqual(comfy.movie_key(SHOT_AI,'i'),comfy.movie_key(changed,'i'))
        self.assertNotEqual(comfy.movie_key(SHOT_AI,'x'),comfy.movie_key(SHOT_AI,'y'))
        with tempfile.TemporaryDirectory() as root:
            root=Path(root)
            p=root/'old.mp4'
            p.write_bytes(b'old')
            comfy.register(p,dict(frames=25),render)
            self.assertTrue(comfy.cache_file(root,'old','.mp4',render)[1]['cached'])
            p.write_bytes(b'changed')
            self.assertIsNone(comfy.cache_file(root,'old','.mp4',render)[1])

    def test_framing_reuses_model_output(self):
        s=studio_ai.plan([dict(SHOT_AI,framing={'H':[122,85,90],'V':[100,50,50]})])[0]
        self.assertEqual(s['framing'],{'H':[122,85,90]})
        self.assertEqual(comfy.image_key(SHOT_AI),comfy.image_key(s))
        self.assertEqual(comfy.movie_key(SHOT_AI,'frame'),comfy.movie_key(s,'frame'))
        self.assertIn('scale=1172:660:',render.reframe(s,'H',960,540))
        self.assertIn('scale=540:960:',render.reframe(s,'V',540,960))
        for bad in [{'A':[100,50,50]},{'H':[120,101,50]},{'V':[False,0,0]},{'H':'50'},None]:
            with self.assertRaises(ValueError):studio_ai.plan([dict(SHOT_AI,framing=bad)])

    def test_loopback_only(self):
        with patch.object(http.client,'HTTPConnection') as constructor:
            con=constructor.return_value
            res=con.getresponse.return_value
            res.status=200
            res.read.return_value=b'{"system":{},"devices":[]}'
            self.assertTrue(comfy.online())
            constructor.assert_called_once_with('127.0.0.1',comfy.PORT,timeout=1.5)
            self.assertEqual(con.request.call_args.args[:2],('GET','/api/system_stats'))
            res.status=302
            self.assertFalse(comfy.online())
            self.assertEqual(con.close.call_count,2)

    def test_execution_receipt(self):
        key='abcd-1234'
        history={key:dict(status=dict(completed=True,status_str='success'),
                           outputs={'7':dict(images=[dict(filename='frame.png')])})}
        for expected in [1,25]:
            with patch.object(comfy,'request',side_effect=[dict(prompt_id=key),history]):
                if expected==1:
                    images,data=comfy.execute(comfy.image_graph(SHOT_AI),expected,lambda *args:None)
                    self.assertEqual(data['prompt_id'],key)
                    self.assertEqual(len(images),1)
                else:
                    with self.assertRaises(ValueError):
                        comfy.execute({},expected,lambda *args:None)

    def test_cancel_targets_one_prompt(self):
        def stop(*args):raise ValueError('cancelled')
        with patch.object(comfy,'request',return_value=dict(prompt_id='abcd1234')) as req:
            with self.assertRaisesRegex(ValueError,'cancelled'):comfy.execute({},25,stop)
            self.assertEqual(req.call_args_list[-2].args,('/queue',dict(delete=['abcd1234'])))
            self.assertEqual(req.call_args_list[-1].args,('/interrupt',dict(prompt_id='abcd1234')))

    def test_no_implicit_regeneration_at_final(self):
        with tempfile.TemporaryDirectory() as root,patch.object(comfy,'ensure_server') as run:
            with self.assertRaisesRegex(ValueError,'首帧缓存'):
                comfy.materialize(Path(root),[SHOT_AI],{},Path(root)/'cache',lambda *args:None,render,{})
            run.assert_not_called()

    def test_character_alignment(self):
        text=[dict(line='合上书。',seconds=2),dict(line='说一句！',seconds=2)]
        chars=[dict(char=c,start=i*.5,end=i*.5+.3) for i,c in zip([0,1,2,4,5,6],'合上书说一句')]
        cues=captions.cues(text,dict(chars=chars))
        self.assertEqual(cues[1],dict(shot=1,start=60,end=103,line='说一句！'))
        self.assertLessEqual(cues[0]['end'],60)
        with self.assertRaises(ValueError):captions.cues(text,dict(chars=chars[:-1]))
        with self.assertRaises(ValueError):captions.cues(text,dict(chars=chars[::-1]))
        with self.assertRaises(ValueError):captions.compute(text,None,None,None)

    def test_retime_preserves_original_generation(self):
        s=studio_ai.plan([dict(SHOT_AI,seconds=6,take=[0,52])])[0]
        self.assertEqual(render.motion_window(s,True),(0,94))
        self.assertIsNone(render.motion_window(s,False))
        self.assertEqual(comfy.movie_key(s,'img'),comfy.movie_key(dict(SHOT_AI,seconds=6),'img'))
        self.assertIn('trim=end_frame=180',render.motion_filter((0,94),180))
        for bad in [[0,34],[50,25],[1,101],[0,False],[-1,80],'50']:
            with self.assertRaises(ValueError):studio_ai.plan([dict(SHOT_AI,take=bad)])
        with self.assertRaises(ValueError):studio_ai.plan([dict(SHOT,take=[25,75])])
