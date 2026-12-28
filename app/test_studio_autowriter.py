import unittest
from unittest.mock import patch

import studio_autowriter as a


class AutonomousWriting(unittest.TestCase):
    def test_pool_keeps_origin_and_skips_blocked(self):
        rows = [dict(id=i,ref=1 if i<100 else 2,text='摄像头测试'+str(i)+'故障'*42) for i in range(1,101)]
        d = dict(usable=list(range(1,101)),sentences=rows,blocked=[2])
        pool = a.pool(d,'摄像头测试')
        self.assertIn(100,pool)
        self.assertNotIn(2,pool)
        self.assertLessEqual(sum(len(x['text'])+6 for x in pool.values()),6600)

    def test_rejects_quantity_loss_certificate_and_experience(self):
        sources = {1:dict(text='研究人员回忆，可能有三台设备在测试时中断。')}
        for bad in ('有一台设备在测试时中断了，研究人员记得很清楚。',
                    '研究人员回忆，有三台设备在测试的时候中断。',
                    '我昨天做过这样的测试，有三台设备可能会中断。'):
            self.assertTrue(a.screen(bad,[1],'事实',sources,[])[1])
        self.assertFalse(a.screen('按研究人员的回忆，测试中可能有三台设备中断。',[1],'事实',sources,[])[1])

    def test_missing_verdict_cannot_be_published(self):
        sources = {1:dict(text='研究人员回忆，可能有三台设备在测试时中断。',ref=1)}
        def ask(prompt,*_):
            return '1|按研究人员的回忆，测试中可能有三台设备中断。'
        with self.assertRaisesRegex(ValueError,'可用事实不足'):
            a.write(dict(title='测试'),dict(limit='限制'),sources,[dict(name='开场',ids=[1])],ask,lambda *_:None)

    def test_prompt_and_tiles_do_not_make_extra_claims(self):
        row = dict(line='实验室里的设备，经过检查才重新投入使用。',kind='事实')
        a.tiles([row],lambda *_:'S1|多次爆炸|实验室,经过检查')
        self.assertNotIn('多次爆炸',row['labels'])
        self.assertTrue(all(t in row['line'] for t in row['labels']))
        self.assertFalse(a.subject('gun','a close up of a gun'))
        self.assertTrue(a.subject('phone','a phone on a wooden table'))

    def test_independent_origins_in_rundown(self):
        sources = {i:dict(ref=1+i//60,text='一幅风景，编号%d。'%i) for i in range(1,155)}
        d = dict(groups={'1':1,'2':2,'3':3},limit='示意')
        choice=dict(pick=1,ideas=[dict(approach='风景')])
        with patch.object(a.feature,'pitch',return_value=choice):
            _,chs=a.arrange(dict(title='一幅风景'),d,sources,lambda *_:'G0 G1 G2 G3')
        ids = [i for c in chs if not c['reserve'] for i in c['ids']]
        self.assertEqual({sources[i]['ref'] for i in ids},{1,2,3})
        self.assertEqual(len(ids),len(set(ids)))
        self.assertLessEqual(len(chs),12)

    def test_scope_and_causality_are_independent_of_date_overlap(self):
        for source,line in [
            ('地方报社5月2日消息，天文台近日迎来新一批望远镜。','5月2日，天文台迎来了一批新的望远镜。'),
            ('一台望远镜安放在山顶，团队赶往山顶观测。','团队赶往山顶，导致望远镜只能安放在山顶。'),
            ('据观测员回忆，望远镜只能在晴天使用。','观测员认为这台望远镜只能在晴天使用。'),
            ('小学生做出了一件名为《听星星》的作品。','小学生把自己的这件作品取名叫《看星星》。')]:
            self.assertTrue(a.screen(line,[1],'事实',{1:dict(text=source)},[])[1])

    def test_no_person_or_brand_is_sent_as_subject(self):
        self.assertFalse(a.object_view('某某人参加节目','某某人','Mou Mou Ren',0))
        self.assertFalse(a.object_view('有百分之一概率','概率','probability',1))
        result=a.object_view('某品牌相机','相机','BrandName camera',2)
        self.assertIn('camera',result)
        self.assertNotIn('BrandName',result)

    def test_the_title_cannot_answer_itself(self):
        title='望远镜为什么要上山？'
        source='为避开城区的灯光，观测员把望远镜搬到了山上。'
        rows=[dict(chapter='灯光',line=title,kind='提问',ids=[7])]
        evidence={7:dict(text=source,ref=2)}
        result=a.answer(title,evidence,[7],rows,lambda *_:'')
        self.assertEqual(result['ids'],[7])
        self.assertIn(result['line'].split('“')[1].split('”')[0],source)
        self.assertIsNone(a.answer(title,evidence,[7],rows+[result],None))

    def test_required_evidence_missing_stops_speech(self):
        with self.assertRaisesRegex(ValueError,'不配音'):
            a.answer('望远镜为什么上山？',{3:dict(text='一部望远镜。',ref=1)},[3],
                     [dict(chapter='提问',kind='提问',ids=[3],line='望远镜为什么上山？')],lambda *_:'')
