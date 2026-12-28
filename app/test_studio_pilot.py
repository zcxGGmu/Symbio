import unittest
from unittest.mock import patch

import studio_autowriter as writer
import studio_commission as commission
import studio_director_tools as tools
import studio_jobs as jobs
import studio_pilot as pilot
import studio_workbench
import test_studio_commission as fixture
from test_studio_content import TOPIC, write
from test_studio_jobs import run, wait


class IndependentRun(unittest.TestCase):
    def setUp(self):
        fixture.Commission.setUp(self)
        event=dict(id='2'*16,rev=1,ended='2026-12-28',method='test',editor='test')
        item=dict(id='y',study=dict(why='星星',finding='天文台',limit='仅夜间'),hook='路灯',visual='街景',question='哪里',
                  evidence=[dict(title='星空',url='https://example.org/test',sourceUrl='https://example.org/rss',readAt='now')])
        with patch('studio_topics.topic',return_value=(event,item)):
            self.long=write('Pick',run=event['id'],item='y',edition=0,value=dict(TOPIC,seconds=540))
        grant=patch.object(pilot.dossier,'scope',return_value=dict(refresh=True,extra=[],original=1,limit=12))
        grant.start()
        self.addCleanup(grant.stop)

    def test_grant_bound_to_one_unedited_long_project(self):
        with self.assertRaises(ValueError):
            run(self.p,'PilotScope')
        grant=run(self.long,'PilotScope')
        self.assertEqual(grant['extraPictures'],8)
        self.assertNotIn('film',grant['trial']['delegate'])
        for change in (dict(route=['invent']),dict(extraPictures=50),dict(research={}),
                       dict(trial=dict(grant['trial'],delegate=['film']))):
            with self.assertRaises(ValueError):
                run(self.long,'Start',mode='pilot',approved=True,options=dict(grant,**change))
        self.track.write_bytes(b'replaced')
        with self.assertRaises(ValueError):
            run(self.long,'Start',mode='pilot',approved=True,options=grant)

    def test_unattended_host_uses_worker_and_leaves_gates_on_research_failure(self):
        with patch.object(pilot.dossier,'gather',side_effect=ValueError('没有足够材料')) as gather, \
             patch.object(commission,'run') as downstream:
            job=studio_workbench.produce(self.long['projectId'])
            state=wait(self.long)
            self.assertEqual((state['id'],state['state'],state['message']),(job['id'],'failed','没有足够材料'))
            self.assertEqual(state['pilot']['started'],1)
            self.assertTrue(gather.call_args.kwargs['extended'])
            downstream.assert_not_called()
            self.assertFalse(fixture.call('Open',projectId=self.long['projectId'])['approvals'])

    def test_retake_budget_and_lower_matches(self):
        initial=dict(match=[[.18]*7 for _ in range(14)],similarity=[[.52]*14 for _ in range(14)])
        retry=dict(match=[[v]*7 for v in (.1,.22,.14,.13,.2,.21,.08,.28)])
        scenes=[(dict(id=str(i)),'still') for i in range(7)]
        pictures=list(range(14))
        with patch('studio_direction.create',side_effect=lambda s,*_: s['id']) as render, \
             patch.object(tools,'infer',side_effect=[retry,initial]):
            _,variants,log=tools.correct(scenes,pictures,initial,None,lambda _:None,lambda:None)
            self.assertEqual(render.call_count,8)
            self.assertEqual(len(log),4)
            self.assertEqual(variants[0],[3,1])
            self.assertEqual(variants[1],[0,1])
            self.assertFalse(log[1]['replaced'])
            self.assertEqual(pictures[0],'0-3')

    def test_illustration_anchor_and_caption_checks(self):
        self.assertFalse(writer.object_view('日光','钢琴','piano',0))
        self.assertIn('piano',writer.object_view('演奏钢琴','钢琴','piano',0))
        self.assertTrue(writer.screen('台设备要分给多个家庭使用，机器根本不够分。',[1],'事实',
                                      {1:dict(text='八十台设备分给多个家庭使用。')},[])[1])
        lines=['地铁站口有一架钢琴。','车站大厅正在维修。','乘客在门口留影。']
        art=pilot.shortlist(''.join(lines),lines,'钢琴和地铁站口',['地铁停运','地铁站口','车站大厅','门口留影'])
        self.assertEqual(art,['地铁站口','车站大厅','门口留影'])

    def test_subject_competes_against_background(self):
        from studio_jacket import strong
        self.assertFalse(strong([.31,.32,.30,.26]))
        self.assertFalse(strong([.20,.21,.12,.13]))
        self.assertTrue(strong([.30,.32,.24,.21]))

    def test_only_whole_phrases_and_accepted_scope(self):
        from studio_jacket import phrases
        question='在海边，潮水每天为何都会变化？'
        captions=phrases(question,[question],['潮水','每日潮汐','海边','观测站'],question+'观测站记录每日潮汐。')
        self.assertEqual(captions[0],'潮水每天为何都会变化？')
        self.assertEqual(len(set(captions)),3)
        with self.assertRaises(ValueError):
            jobs.prepare(self.long,'proof',{'bundle':'x'})

    def test_breaks_preserve_labels_and_punctuation(self):
        from studio_jacket import layout,phrases
        title='望远镜为什么要上山？'
        words=['望远镜','天文台','观测员','地平线']
        captions=phrases(title,[title,title[:-1]],words,title+'天文台观测员记录地平线。')
        self.assertEqual(len({v.rstrip('？') for v in captions}),3)
        parts=layout(title,words)
        self.assertEqual(''.join(parts),title)
        self.assertTrue(any('望远镜' in part for part in parts))
        self.assertTrue(any('为什么' in part for part in parts))
        self.assertNotIn('？',parts)
