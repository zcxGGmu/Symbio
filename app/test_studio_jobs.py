"""Exercise actual worker, upload and stream operations with isolated synthetic media."""
from array import array
import base64
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import desk
import production
import studio_jobs as jobs
from test_studio_content import SCRIPT, call, edit, confirm, scripted


def run(p, op, **args):
    return call('Job'+op, **{k:p[k] for k in ('projectId','rev','epoch')}, **args)


def wait(p):
    for _ in range(300):
        s=call('JobGet',projectId=p['projectId'])
        if s.get('state') not in jobs.LIVE:
            return s
        time.sleep(.08)
    raise AssertionError('Worker did not settle')


def play(p, mode, options):
    run(p,'Start',approved=True,mode=mode,options=options)
    s=wait(p)
    assert s['state']=='done',s['message']
    return call('Open',projectId=p['projectId'])


def fixture():
    p=scripted()
    p=edit(p,'script',dict(shots=[dict(s,frames=30) for s in SCRIPT['shots']]))
    return edit(confirm(p,'script'),'selection',dict(scriptRev=p['refs']['script'],ranges=[[15,60],[0,15]]))


def upload(p, slot, path):
    raw=path.read_bytes()
    args=dict(rights=True,slot=slot,ext=path.suffix[1:],size=len(raw))
    def send(token,start,end):
        return run(p,'Upload',**args,upload=token, offset=start,
                   data=base64.b64encode(raw[start:end]).decode())
    first=send('',0,len(raw)//2)
    return send(first['upload'],first['offset'],len(raw))['upload']


@unittest.skipUnless(jobs.design.ready() and jobs.cut.media.tools()['ffmpeg'] and
                     jobs.cut.media.tools()['ffprobe'], '需要系统字体、Pillow 和 FFmpeg')
class Jobs(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        for guard in [patch.object(desk,'DATA',self.root/'store'),patch.object(production,'ACCESS',{}),
                      patch.object(desk.ZONE,'practice',True,create=True)]:
            guard.start()
            self.addCleanup(guard.stop)
        self.p=fixture()
        self.raw=self.root/'clip.wav'
        jobs.cut.audio.wavefile(self.raw,array('h',[700]*40+[-700]*40)*600)
        self.token=upload(self.p,'voice',self.raw)
        self.options=dict(run(self.p,'Setup')['options'],height=720,voice=self.token)

    def test_rehearsed_voice_follows_only_matching_takes_and_cuts(self):
        import studio_pacing
        shots=[dict(s,frames=31) for s in SCRIPT['shots']]
        p=edit(self.p,'script',dict(shots=shots))
        with patch.object(jobs.cut.voice,'installed',return_value=True), \
             patch.object(jobs.cut.audio,'choose_voice',return_value='Serena'), \
             patch.object(studio_pacing,'rehearse',return_value=[45,55]):
            p=play(p,'rehearse',dict(voice='Vivian'))
            self.assertEqual(run(p,'Setup')['options']['voice'],'Serena')
            plan=dict(shots=[dict(s,frames=n) for s,n in zip(shots,[45,55])])
            p=edit(p,'script',plan)
            self.assertEqual(run(p,'Setup')['options']['voice'],'Vivian')
            p=edit(confirm(p,'script'),'selection',dict(scriptRev=p['refs']['script'],ranges=[[0,100]]))
            self.assertEqual(run(p,'Setup')['options']['voice'],'Vivian')
            plan['shots'][0]['frames']+=1
            p=edit(p,'script',plan)
            self.assertEqual(run(p,'Setup')['options']['voice'],'Serena')
            plan['shots'][0].update(frames=45,line='看见')
            plan['shots'][1]['line']='星星。抬头。'
            self.assertEqual(run(edit(p,'script',plan),'Setup')['options']['voice'],'Serena')

    def test_temporal_cut_reuse_c3_and_bundle(self):
        p=self.p
        with self.assertRaises(ValueError):
            run(p,'Start',mode='film',approved=True,options={})
        music=upload(p,'music',self.raw)
        d=play(p,'demo',dict(self.options,music=music))
        self.assertEqual(d['documents']['demo']['frames'],60)
        self.assertTrue(d['documents']['demo']['mix']['duck'])
        self.assertEqual(len(d['documents']['demo']['clips']),3)
        retry=play(d,'demo',dict(self.options,music=music,styles={SCRIPT['shots'][1]['id']:'paper'}))
        self.assertEqual(retry['documents']['demo']['mix']['reused'],2)
        job=call('JobGet',projectId=retry['projectId'])
        self.assertEqual(job['recent'][0]['result'],d['rev'])
        self.assertEqual(job['result'],retry['rev'])
        segments=[row for row in job['progress']['steps'] if row['label']=='样片 · 画面片段']
        self.assertEqual(len(segments),1)
        self.assertEqual([segments[0][k] for k in ('done','total','reused')],[3,3,2])
        previous=retry['previousDemo']
        self.assertEqual(previous['rev'],d['refs']['demo'])
        token=previous['url'].split('/')[2]
        self.assertEqual(jobs.cut.media.digest(production.stream(token,'demo.mp4')),d['documents']['demo']['sha256'])
        p=confirm(retry,'demo')
        with self.assertRaises(ValueError):
            run(p,'Start',mode='demo',approved=True,options=self.options)
        final=play(p,'film',run(p,'Setup')['packaging'])
        self.assertEqual(final['stage'],'production')
        self.assertEqual(final['documents']['film']['frames'],60)
        self.assertEqual(final['documents']['film']['cues'],2)
        self.assertEqual(confirm(final,'film')['stage'],'delivered')
        edit(call('Open',projectId=p['projectId']),'copy',dict(body='另一版。'))
        with self.assertRaises(ValueError):
            production.stream(token,'demo.mp4')

    def test_input_isolation_and_guard(self):
        p=self.p
        for opts in [dict(self.options,voice='/etc/passwd'),dict(self.options,extra=True),
                     dict(self.options,images={'bad':self.token}),dict(self.options,music=self.token)]:
            with self.assertRaises(ValueError):
                run(p,'Start',mode='demo',approved=True,options=opts)
        with self.assertRaises(ValueError):
            run(p,'Start',mode='demo',approved=False,options=self.options)
        with self.assertRaises(ValueError):
            run(fixture(),'Start',mode='demo',approved=True,options=self.options)
        with self.assertRaises(ValueError):
            run(p,'Upload',rights=False,slot='music',ext='wav',size=1,offset=0,upload='',data='aA==')
        with self.assertRaises(ValueError):
            call('JobGet',projectId=p['projectId'],practice=False)
        with self.assertRaises(ValueError):
            run(p,'Upload',rights=True,slot='image',ext='png',size=2,offset=1,upload='../',data='aA==')

    def test_cancel_and_stale(self):
        p=self.p
        for cancel in [True,False]:
            ready, release=threading.Event(),threading.Event()
            original=jobs.cut.prepare
            def barrier(*args):
                ready.set()
                release.wait(5)
                return original(*args)
            with patch.object(jobs.cut,'prepare',side_effect=barrier):
                task=run(p,'Start',approved=True,mode='demo',options=self.options)
                self.assertTrue(ready.wait(4))
                self.assertFalse(task['progress']['steps'])
                live=call('JobGet',projectId=p['projectId'])
                self.assertEqual(live['progress']['steps'][-1]['label'],'样片 · 准备旁白')
                self.assertNotIn('ended',live['progress'])
                with self.assertRaises(ValueError):
                    run(p,'Start',approved=True,mode='demo',options=self.options)
                if cancel:
                    call('JobCancel',projectId=p['projectId'],job=task['id'])
                else:
                    edit(p,'copy',dict(body='新的文字。'))
                release.set()
                self.assertEqual(wait(p)['state'],'cancelled' if cancel else 'failed')
            self.assertNotIn('demo',call('Open',projectId=p['projectId'])['refs'])

    def test_interruption_and_audio_duration(self):
        home=jobs.inputs.root(self.p['projectId'])
        jobs.inputs.save(home/'任务.json',dict(state='working'))
        self.assertEqual(call('JobGet',projectId=self.p['projectId'])['state'],'interrupted')
        with self.assertRaises(ValueError):
            jobs.cut.timing(dict(line='太长',frames=10),self.raw,3)
        text=' 变化是什么？ 还记得那天的雨吗？我们走了很长一段路。'
        cues=jobs.cut.phrases(text,10,100)
        self.assertEqual(''.join(s['text'] for s in cues),text)
        self.assertEqual(cues[-1]['end'],100)
