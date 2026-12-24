"""No remote requests, no real user data and no model weights needed."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import production
import studio_auto
import studio_voice as voice
from test_production import SHOT, action

TOPIC=dict(topic='阅读练习',speaker='Serena',pace=100,count=3,generator='art',request='举例说明。')
LINES=[{k:value for k,value in dict(SHOT,line=text).items() if k not in ('seconds','locked')}
       for text in ['合上书。','讲讲看。','再举个例子。']]


class AutoFilm(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        for target,value in [('desk.DATA',self.root),('studio_voice.installed',lambda:True),
                            ('studio_comfy.installed',lambda:dict(whisperx=True,comfy=True,sdxl=True,svd=True)),
                            ('studio_render.tools',lambda:{'art':'ok'})]:
            p=patch(target,value)
            p.start()
            self.addCleanup(p.stop)

    def test_prompt_is_narrow_and_local_settings_are_bound(self):
        t=action('save',scene='media',step='选题',state='进行中',title=TOPIC['topic'],
                 fields=['私有笔记','','',''])
        d=dict(TOPIC,id=t['id'],rev=t['rev'])
        prompt,ctx=studio_auto.prepare(d,production.load('settings'))
        self.assertNotIn('私有笔记',prompt)
        self.assertNotIn('Serena',prompt)
        self.assertNotIn(t['id'],prompt)
        self.assertEqual(ctx['targets'][0]['id'],t['id'])
        with patch('engine.scoped_profile',return_value=({'info':{'configured':True}},'test')), \
                patch('engine.run',return_value=json.dumps(dict(shots=LINES))) as remote, \
                patch('production.launch') as launch:
            ticket=action('makerAutoPreview',**d)['ticket']
            with self.assertRaisesRegex(ValueError,'确认'):
                action('makerAuto',**d,ticket=ticket)
            with self.assertRaisesRegex(ValueError,'预览'):
                action('makerAuto',**dict(d,pace=90),ticket=ticket,approved=True)
            remote.assert_not_called()
            ticket=action('makerAutoPreview',**d)['ticket']
            ids=action('makerAuto',**d,ticket=ticket,approved=True)
            self.assertEqual(ids['media'],t['id'])
            self.assertTrue(launch.call_args.kwargs['direct'])
            self.assertEqual(launch.call_args.args[3]['timing'],'whisperx')
            text=desk.read('任务',ids['media'])['text']
            self.assertEqual(text,'\n\n'.join(s['line'] for s in LINES))
            self.assertEqual(text,desk.read('任务',ids['video'])['handoff']['summary'])
            self.assertEqual(desk.read('任务',ids['video'])['handoff']['status'],'已接收')
            with self.assertRaises(ValueError):action('makerAuto',**d,ticket=ticket,approved=True)
            remote.assert_called_once()
        self.assertFalse(production.ACTIVE)

    def test_invalid_settings_and_untrusted_response(self):
        for bad in [dict(speaker='../other'),dict(pace=True),dict(count=24),dict(generator='shell')]:
            with self.assertRaises(ValueError):action('makerAutoPreview',**dict(TOPIC,**bad))
        with patch('engine.generate',return_value=json.dumps({'shots':[dict(LINES[0],command='fake')]*3})):
            with self.assertRaises(ValueError):action('makerAuto',**TOPIC,approved=True)
        self.assertFalse(desk.records('任务'))
        self.assertFalse(production.ACTIVE)
        with patch('studio_voice.installed',return_value=False),patch('engine.generate') as remote:
            with self.assertRaisesRegex(ValueError,'Qwen3-TTS'):action('makerAuto',**TOPIC,approved=True)
            remote.assert_not_called()

    def test_hybrid_scope(self):
        raw=json.dumps(dict(shots=[dict(x,prompt='A book',seed=i,bucket=77) for i,x in enumerate(LINES)]))
        self.assertEqual([s['generator'] for s in studio_auto.parse(raw,dict(TOPIC,generator='hybrid'))],
                         ['svd','sdxl','sdxl'])
        with self.assertRaises(ValueError):studio_auto.parse(raw,TOPIC)
        with self.assertRaises(ValueError):studio_auto.parse(raw,dict(TOPIC,generator='svd',count=5))

    def test_voice_only_preserves_title_and_alignment(self):
        t=action('save',scene='video',title='测试',fields=['']*4,state='进行中',step='选题与证据')
        v=action('makerPlan',t,version=0,shots=[SHOT])
        v['options']=dict(timing='whisperx',cinema=True,headline='片头',series='阅读手记')
        v['files']['voice']='0'*16+'.wav'
        production.save(v)
        try:
            with patch('production.render.digest',return_value='0'*64),patch('threading.Thread'):
                row=action('makerNarrate',t,version=v['rev'],approved=True,options=TOPIC)
            self.assertTrue(row['voiceOnly'])
            self.assertEqual(row['options'],dict(v['options'],speaker='Serena',pace=100))
        finally:production.ACTIVE.pop((desk.root(),t['id']),None)

    def test_stale_or_interrupted_does_not_approve_work(self):
        t=action('save',scene='media',step='选题',title=TOPIC['topic'],state='进行中',fields=['']*4)
        def edit(*args,**kwargs):
            desk.save(dict(t,text='更新的正文'))
            return json.dumps(dict(shots=LINES))
        with patch('engine.generate',side_effect=edit),patch('production.launch') as launch:
            with self.assertRaises(ValueError):action('makerAuto',t,**TOPIC,approved=True)
            launch.assert_not_called()
        self.assertFalse(production.ACTIVE)
        video=action('save',scene='video',title='测试',fields=['']*4,state='进行中',step='选题与证据')
        v=action('makerPlan',video,version=0,shots=[SHOT])
        with self.assertRaises(ValueError):action('makerRetry',video,approved=True,version=v['rev'])
        with self.assertRaises(ValueError):action('makerStart',video,approved=True,version=v['rev'],final=True,direct=True)
        with self.assertRaises(ValueError):action('makerNarrate',video,version=v['rev'],options=TOPIC)
        v=production.load(video['id'])
        v.update(direct=True,phase='error',options=TOPIC,autoPlan={'count':3},final=True)
        production.save(v)
        with patch('engine.generate') as remote,patch('production.launch') as launch:
            action('makerRetry',video,approved=True,version=v['rev'])
            remote.assert_not_called()
            self.assertTrue(launch.call_args.kwargs['direct'])


class Narration(unittest.TestCase):
    def test_timing_preserves_samples_and_pauses(self):
        pcm=bytes(voice.RATE*2*3)
        seconds,data,row=voice.fit(pcm,2,100,True,1)
        self.assertEqual(seconds,4)
        self.assertEqual(len(data),seconds*voice.RATE*2)
        self.assertAlmostEqual(row['spokenSeconds']+row['lead']+row['tail'],seconds,places=3)
        with self.assertRaisesRegex(ValueError,'第 3 镜'):voice.fit(pcm,2,100,False,3)

    def test_track_follows_words_and_time_not_camera(self):
        files={'voice':'a.wav'}
        v=dict(files=files,audio={},shots=[dict(SHOT,motion='push')],narration={'script':voice.script_key([SHOT])})
        production.refresh_voice(v)
        self.assertIn('voice',files)
        v['shots']=[dict(SHOT,seconds=6)]
        production.refresh_voice(v)
        self.assertNotIn('voice',files)
        self.assertNotIn('narration',v)
        self.assertNotIn('audio',v)
        self.assertNotEqual(voice.clip_key('一句','Serena'),voice.clip_key('一句','Vivian'))
        self.assertNotEqual(voice.clip_key('一句','Serena'),voice.clip_key('两句','Serena'))
        files['voice']='import.wav'
        production.refresh_voice(v)
        self.assertEqual(files['voice'],'import.wav')

    def test_aborting_only_terminates_this_voice_process(self):
        def stop():raise ValueError('cancelled')
        with tempfile.TemporaryDirectory() as folder,patch('subprocess.Popen') as start:
            proc=start.return_value.__enter__.return_value
            proc.poll.return_value=None
            with self.assertRaisesRegex(ValueError,'cancelled'):
                voice.generate({'d'*64:'试读。'},Path(folder),'Serena',lambda *a:None,stop)
            proc.kill.assert_called_once()
            kwargs=start.call_args.kwargs
            self.assertEqual(kwargs['env']['HF_HUB_OFFLINE'],'1')
            self.assertNotIn('试读',str(start.call_args.args))
