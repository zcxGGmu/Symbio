import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

import desk
import studio_content as content
import studio_commission as director
import studio_jobs as jobs
import studio_topics as topics
from test_studio_content import TOPIC, BRIEF, COPY, SCRIPT, call, write, edit
from test_studio_jobs import run, wait


class Commission(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for g in (patch.object(desk,'DATA',Path(tmp.name)),patch.object(desk.ZONE,'practice',True,create=True),
                  patch.object(director.tools,'check_models'),patch.object(jobs.cut.voice,'installed',return_value=True),
                  patch.object(jobs.cut.design,'ready',return_value=True),
                  patch.object(jobs.cut.media,'tools',return_value=dict(ffmpeg='ffmpeg',ffprobe='ffprobe')),
                  patch.object(director.tools.local,'installed',return_value=dict(comfy=True,sdxl=True,whisperx=True))):
            g.start()
            self.addCleanup(g.stop)
        lib=desk.root()/'内容视频'/'已授权配乐'
        lib.mkdir(parents=True)
        self.track=lib/'a.wav'
        self.track.write_bytes(b'music')
        r=dict(id='1'*16,rev=1,ended='2026-12-28',method='test',editor='test')
        t=dict(id='x',study=dict(why='一盏灯'),hook='路灯',visual='街景',question='哪里',
               evidence=[dict(url='https://example.org/test',sourceUrl='https://example.org/rss',readAt='now')])
        with patch.object(topics,'topic',return_value=(r,t)):
            self.p=write('Pick',run=r['id'],item=t['id'],edition=0,value=TOPIC)
        self.scope=run(self.p,'Commission')

    def test_no_scope_escalation(self):
        for diff in (dict(delegate=['film']),dict(urls=[]),dict(maxPictures=80),dict(model='other')):
            with self.assertRaises(ValueError):
                run(self.p,'Start',mode='director',approved=True,options=dict(self.scope,**diff))
        self.track.write_bytes(b'changed')
        with self.assertRaises(ValueError):
            run(self.p,'Start',mode='director',approved=True,options=self.scope)
        with self.assertRaises(ValueError):
            run(self.p,'Start',mode='director',approved=False,options=run(self.p,'Commission'))

    def test_declined_unsigned_or_edited_project(self):
        with self.assertRaises(ValueError):
            run(write('Create',value=TOPIC),'Commission')
        with self.assertRaisesRegex(ValueError,'本人确认'):
            content.mutate(None,dict(op='makerContentConfirm',part='film'),None,
                           delegated=content.LOCAL_COMMISSION)
        with self.assertRaises(ValueError):
            write('Confirm',self.p,approved=True,version=1,part='topic',actor='agent')
        p=edit(write('Confirm',self.p,approved=True,version=1,part='topic'),'brief',BRIEF)
        with self.assertRaises(ValueError):
            run(p,'Commission')

    def test_stop_after_gates_and_resume_safely(self):
        draft=dict(pages={'1':dict(text='看见星星。')},outline=[['章','内容','舒缓']],changes=[],
                   brief=BRIEF,copy=COPY,script=SCRIPT)
        with patch.object(director.editorial,'develop',return_value=draft) as generate, \
             patch.object(director.pacing,'rehearse',return_value=[3600,5400]), \
             patch.object(director.tools,'illustrate',side_effect=ValueError('测试停止')):
            p=self.p
            for _ in range(2):
                run(p,'Start',approved=True,mode='director',options=run(p,'Commission'))
                status=wait(p)
                self.assertEqual(status['message'],'测试停止')
                p=call('Open',projectId=p['projectId'])
                self.assertEqual(set(p['approvals']),{'topic','copy','script'})
                self.assertEqual({v['actor'] for v in p['approvals'].values()},{'agent'})
                self.assertNotIn('film',p['refs'])
                trace=status['progress']
                self.assertEqual((trace['rev'],trace['epoch']),(p['rev'],p['epoch']))
                self.assertIn('ended',trace)
            last=status['recent'][0]
            self.assertEqual(last['state'],'failed')
            self.assertNotIn('options',last)
            self.assertIn('委托审阅 · 分镜',[s['label'] for s in last['progress']['steps']])
            generate.assert_called_once()
            with self.assertRaises(ValueError):
                run(edit(p,'copy',dict(body='新台词。')),'Commission')
