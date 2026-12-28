"""Offline tests for the feature-length editorial route. No inference, production or live pages."""
import unittest

import studio_longform as lf
import studio_story as story


class Longform(unittest.TestCase):
    def setUp(self):
        self.route = [['单元'+str(i),'不同事件具体发生了什么？',list(range(i*4+1,i*4+5)),'轻快'] for i in range(5)]
        self.sources = {i:dict(id=i,ref=1+i%3,text='图书馆展览新增加了%d件展品，借阅台开放时间保持不变。'%i)
                        for i in range(1,21)}
        self.report = dict(usable=list(self.sources),planned=540,groups={'1':1,'2':2,'3':3})
        self.project = dict(documents=dict(topic=dict(seconds=540)))

    def test_requires_duration_and_different_origins(self):
        self.assertTrue(lf.eligible(self.project,self.report))
        for change in [dict(usable=[1]*10),dict(planned=300),dict(groups={'1':1,'2':1,'3':2})]:
            self.assertFalse(lf.eligible(self.project,dict(self.report,**change)))
        self.project['documents']['topic']['seconds']=180
        self.assertFalse(lf.eligible(self.project,self.report))

    def test_chapter_sources_are_distinct_constrained_and_finite(self):
        self.assertEqual(len(lf.verify_route(self.route,self.sources)),5)
        for field,value in [(0,'单元0'),(1,'https://example.org/'),(2,[1,2,3,5]),(2,[True,6,7,8]),
                            (2,[5,6,50]),(2,[5,6,6]),(3,'戏剧')]:
            with self.subTest(value=value),self.assertRaises(ValueError):
                route=[list(section) for section in self.route]
                route[1][field]=value
                lf.verify_route(route,self.sources)
        with self.assertRaisesRegex(ValueError,'依据'):
            self.route[0].append([[[9],'展品','不在本章证据范围内的口播。']]*3)
            lf.verify_route(self.route,self.sources)

    def test_match_must_be_local_and_unique(self):
        line='图书馆展览新增加了1件展品，借阅台的开放时间会变吗？'
        self.assertFalse(lf.check_line(line,[1],self.sources,[]))
        for candidate in [line.replace('1','3'),line.replace('图书馆','X图书馆'),'我在现场看到'+line]:
            self.assertTrue(lf.check_line(candidate,[1],self.sources,[]))
        self.assertTrue(lf.check_line(line,[1],self.sources,[dict(line=line)]))
        self.assertEqual(lf.references('1,2,99',self.sources),[])
        self.assertEqual(lf.references('2，1、2',self.sources),[2,1])

    def test_missing_repeated_rejected_or_source_number_is_no_vote(self):
        c = dict(name='展览',ids=[1,2,3],takes=[[[1],'时间','图书馆展览新增加了1件展品。']])
        for response in ['','1|通过|只给资料编号','S1|通过|可用\nS1|通过|重复','S1|退回|不明']:
            with self.subTest(response=response),self.assertRaisesRegex(ValueError,'退回'):
                lf.rundown([c],self.sources,lambda *a:response,lambda s:None)
        rows,issues=lf.rundown([c],self.sources,lambda *a:'S1|通过|数字一致',lambda s:None)
        self.assertEqual((rows[0]['ids'],issues),([1],[]))

    def test_spoken_dates_amounts_numbers_and_codes(self):
        self.assertEqual(story.spoken('2026年，A 103，90%以上。'),'二零二六年，A一零三，百分之九十以上。')
        self.assertEqual(story.spoken('共11796列，4小时08分。'),'共一万一千七百九十六列，四小时八分。')
        self.assertEqual(story.spoken('登录12306。'),'登录一二三零六。')

    def test_highlights_cannot_invent_labels_or_mix_chapters(self):
        self.route[0].append([[[1],'图书馆展览','图书馆展览新增加了1件展品，借阅台的开放时间会变吗？',['不存在的标签']]]*3)
        with self.assertRaisesRegex(ValueError,'标注'):
            lf.verify_route(self.route,self.sources)

    def test_illustration_keeps_labels_out_of_the_scene(self):
        self.assertEqual(lf.illustration('Archival photo of car with A201, morning'),
                         'historical illustration of car seen from the back, morning')

    def test_skip_automatic_simulations_when_a_candidate_fails(self):
        c=dict(name='展品',ids=[1,2,3],takes=[
            [[1],'图书馆展览','图书馆展览增加1件展品。',['图书馆','展品']],
            [[2],'借阅台','借阅台的开放时间有变化吗？',['借阅台','开放时间']]])
        with self.assertRaisesRegex(ValueError,'1-2'):
            lf.rundown([c],self.sources,lambda *args:'S1|通过|可用\nS2|退回|缺少依据',lambda s:None)

    def test_age_of_footage_and_codes_are_not_fabricated(self):
        import studio_visual_motion as motion
        from unittest.mock import Mock
        self.assertEqual(motion.label_text('A零一三'),'A013')
        self.assertEqual(motion.label_text('二零二六年'),'2026年')
        self.assertEqual(motion.label_text('二百公里'),'二百公里')
        cues=[dict(text='A零',start=10,end=20),dict(text='一三',start=20,end=30)]
        row=dict(title='展品编号',phrases=['A零一三','B零一三'])
        self.assertEqual(motion.cue_time(cues,'A零一三',0),10)
        canvas=Mock()
        motion.highlights(canvas,row,19,90,cues)
        self.assertIn('A013',str(canvas.text.call_args_list))
        self.assertIn('B013',str(canvas.text.call_args_list))

    def test_feature_lengths_have_a_measured_floor_and_speed_ceiling(self):
        from studio_pacing import feature_fit
        shots=[dict(chapter=str(i//6),line='展品',frames=300) for i in range(42)]
        with self.assertRaisesRegex(ValueError,'不足'):
            feature_fit(shots,[120000]*42,16200)
        with self.assertRaisesRegex(ValueError,'精简'):
            feature_fit(shots,[380000]*42,16200)
        for samples in (276000,294000,349000):
            frames=feature_fit(shots,[samples]*42,16200)
            self.assertTrue(14400<=sum(frames)<=18000)
            self.assertTrue(all(samples/(n-5)/800<=1.07 for n in frames))
        shots[0]['locked']=True
        shots[0]['frames']=480
        with self.assertRaisesRegex(ValueError,'锁定'):
            feature_fit(shots,[349000]*42,16200)
