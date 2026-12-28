import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import desk
import studio_inputs as inputs
import studio_visuals as v


class Visuals(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for g in (patch.object(desk,'DATA',Path(tmp.name)),patch.object(desk.ZONE,'practice',True,create=True)):
            g.start()
            self.addCleanup(g.stop)
        self.key='c'*16
        self.home=inputs.root(self.key)
        self.home.mkdir(parents=True)
        self.shots=[dict(id=str(n)*16,frames=480,line='李女士说，她准备去看大熊猫。',chapter='观察',
                         visual='画型：场景；生成：giant panda eating bamboo') for n in range(3)]
        self.blocks=[dict(kind='事实',refs=[1])]*3
        self.pages={1:dict(text='观察大熊猫')}

    def library(self):
        from PIL import Image
        folder=v.library()
        folder.mkdir()
        path=folder/'a.jpeg'
        Image.new('RGB',(640,480),'red').save(path)
        self.entry=dict(id=path.name,title='动物园',author='创作者',license='自有',url='',
                        caption='示例图片',tags=['大熊猫'],approved=True,sha256=v.media.digest(path))
        inputs.save(folder/'清单.json',[self.entry])
        return path

    def test_photo_needs_evidence_permission_and_exact_digest(self):
        self.assertEqual(v.scope()['library'],[])
        path=self.library()
        grant=v.scope()
        def treat(pages):
            return v.treatment(self.shots,self.blocks,pages,grant)
        self.assertFalse(treat({})[0]['photo'])
        self.assertFalse(treat({1:dict(text='熊')})[0]['photo'])
        plans=treat(self.pages)
        self.assertEqual([bool(s['photo']) for s in plans],[True,False,False])
        edition,log=v.edition(self.home,grant,plans,{},[])
        self.assertEqual(log[0]['photo']['tag'],'大熊猫')
        inputs.save(path.parent/'清单.json',[dict(self.entry,approved=False)])
        with self.assertRaisesRegex(ValueError,'画面库'):
            v.edition(self.home,grant,plans,{},[])
        path.write_bytes(b'changed')
        inputs.save(path.parent/'清单.json',[self.entry])
        with self.assertRaisesRegex(ValueError,'替换'):
            v.scope()
        saved=v.resolve(self.key,edition,self.shots)[self.shots[0]['id']]['files']['photo']
        saved.write_bytes(b'changed')
        with self.assertRaises(ValueError):
            v.resolve(self.key,edition,self.shots)

    def test_gallery_rejects_escape_links_and_unknown_rights(self):
        path=self.library()
        for changes in [dict(id='../a.jpeg'),dict(license='转载'),dict(url='http://localhost/test'),dict(approved=1)]:
            inputs.save(path.parent/'清单.json',[dict(self.entry,**changes)])
            with self.assertRaises(ValueError):
                v.scope()
        inputs.save(path.parent/'清单.json',[self.entry])
        path.rename(self.home/path.name)
        path.symlink_to(self.home/path.name)
        with self.assertRaises(ValueError):
            v.scope()

    def test_shot_plans_preserve_script_and_budget_main_before_detail(self):
        plans=v.treatment(self.shots,self.blocks,self.pages,v.scope())
        with self.assertRaisesRegex(ValueError,'预算'):
            v.requests(self.shots,plans,4)
        req=v.requests(self.shots,plans,8)
        self.assertEqual([s['role'] for s in req],['主景','细节','主景','主景'])
        self.assertEqual([s['parent'] for s in req if s['role']=='主景'],[s['id'] for s in self.shots])
        self.assertEqual(plans[0]['speaker'],'李女士')
        self.assertTrue(all(v.STYLE in s['visual'] for s in req))
        self.assertNotIn(v.STYLE,self.shots[0]['visual'])

    def test_detail_keeps_subject_and_ignores_empty_camera_directions(self):
        self.assertEqual(v.detail_subject('distant view, train leaving station, sunset'),('train leaving station',False))
        self.assertEqual(v.detail_subject('close up, aerial view, medium shot'),('',False))
        self.assertEqual(v.detail_subject('wide view, giant panda, bamboo'),('giant panda',False))
        self.assertEqual(v.detail_subject('wide view, volunteers serving cups'),('volunteers serving cups',True))
        shots=[dict(s,visual='画型：场景；生成：distant view, medium shot') for s in self.shots]
        plans=v.treatment(shots,self.blocks,self.pages,v.scope())
        self.assertEqual([s['role'] for s in v.requests(shots,plans,12)],['主景']*3)

    def test_ticket_only_uses_established_setting(self):
        cue='single ticket seen from the back, focus on number and destination'
        self.assertEqual(v.subject_prompt(cue,'outdoor theatre'),cue)
        self.assertIn('railway station',v.subject_prompt(cue,'passenger train'))
        self.assertNotIn('focus on number',v.subject_prompt(cue,'passenger train'))
        self.assertEqual(v.subject_prompt('sports tickets','train'), 'sports tickets')

    def test_conservative_units_and_order(self):
        self.assertEqual([x['number'] for x in v.categories(['左三十台','右十二台'],'左三十台，右十二台')],[30,12])
        for label in ('右约十二台','右十二名','右近十二台','右十二万台'):
            self.assertFalse(v.categories(['左三十台',label],'左三十台，'+label))
        self.assertEqual(v.process('从检票到上车，最后下车。'),['检票','上车','下车'])

    def test_next_shot_can_change_first_choice_but_never_rescue_irrelevance(self):
        match=[[.22,0],[.21,0],[0,.23],[0,.13]]
        colors=[[1,0],[0,1],[0,1],[1,0]]
        sim=[[.52]*4]*4
        self.assertEqual(v.sequence(match,sim,colors),[1,2])
        match[1][0]=.134
        self.assertEqual(v.sequence(match,sim,colors),[0,2])
        match[2][1]=.11
        with self.assertRaisesRegex(ValueError,'第 2 组'):
            v.sequence(match,sim,colors)

    def test_linked_asset_changes_cache_signature(self):
        plans=v.treatment(self.shots,self.blocks,self.pages,v.scope())
        v.requests(self.shots,plans,6)
        from studio_director_tools import keep
        png=self.home/'test.png'
        def create(data):
            png.write_bytes(data)
            return dict(token=keep(self.home,png,'image'),sha256=v.media.digest(png))
        art={s['id']:create(s['id'].encode()) for s in self.shots}
        edition=dict(plans=plans,version=1,photos={},art=art)
        old=v.resolve(self.key,edition,self.shots)
        art[self.shots[0]['id']]=create(b'revision')
        new=v.resolve(self.key,edition,self.shots)
        self.assertEqual([old[s['id']]['spec']==new[s['id']]['spec'] for s in self.shots],[False,False,True])

    def test_complete_sample_for_new_unlocked_takes_only(self):
        import studio_pacing as pacing
        shots=[dict(frames=412,line='问题。') for _ in range(10)]
        self.assertEqual(sum(pacing.visual_end(shots)[:9]),3600)
        self.assertEqual(pacing.visual_end(shots)[9],412)
        shots[0]['locked']=True
        self.assertEqual(pacing.visual_end(shots),pacing.sample_end(shots))
        distant=[dict(frames=665,line='问题。') for _ in range(8)]
        self.assertEqual(pacing.visual_end(distant),[665]*8)

    def test_new_subtitles_keep_quantities_and_quoted_terms(self):
        import studio_precision as precision
        for line,term in [('来参观的人最后登记的总数有三千人、四千份问卷。','三千人'),
                          ('我们在现场第一次见到了“人工智能助手”这几个字。','“人工智能助手”')]:
            cues=precision.groups(line,True)
            self.assertEqual(''.join(cues),line)
            self.assertTrue(any(term in s for s in cues))

    def test_explanation_is_selected_from_copy_not_subject(self):
        rows=[('从提交到审核，再到签约。','步骤图解','事实'),
              ('上午八点半开始入场。','时间线','事实'),
              ('两条记录差在“可能”二字。','原文辨析','分析'),
              ('两组样本左三十台右十二台。','数量对比','事实'),
              ('换个角度看呢？','视角切换','提问'),
              ('这是报名，不能当成通过。培训也无法证明已经上岗。','证据收束','分析')]
        shots=[dict(id=str(i)*16,frames=210,line=s,chapter='核对',
                    visual='画型：对照；标注：左三十台|右十二台') for i,(s,k,t) in enumerate(rows)]
        plans=v.treatment(shots,[dict(kind=t) for s,k,t in rows],{},v.scope())
        self.assertEqual([r['kind'] for r in plans],[k for _,k,_ in rows])
        self.assertEqual(plans[-1]['limits'],['报名','通过','培训','已经上岗'])
        import studio_visual_motion as motion
        for i,(shot,row) in enumerate(zip(shots,plans)):
            link=dict(files={},spec=dict(plan=row,frames=1260))
            cues=[dict(text=shot['line'],start=6,end=195)]
            def render(a,b):
                return list(motion.graphics(shot,i,cues,a,b,(384,216),link))
            frames=render(80,84)
            self.assertEqual(render(82,84),frames[2:])
            self.assertTrue(all(len(f)==384*216*3 for f in frames))

    def test_insert_stays_inside_cut_and_photo_caption_bears_credit(self):
        import studio_visual_motion as m
        path=self.library()
        plans=v.treatment(self.shots,self.blocks,self.pages,v.scope())
        v.requests(self.shots,plans,8)
        row=plans[0]
        cues=[dict(start=350,end=430,text='去看大熊猫。')]
        detail,photo=m.cuts(row,cues,480)
        self.assertLessEqual(detail[1],photo[0])
        self.assertTrue(photo[0]<=m.cue_time(cues,'大熊猫',0)<photo[1]<=480)
        link=dict(files=dict(main=path,insert=path,photo=path),spec=dict(plan=row,frames=1440,photo=dict(self.entry)))
        def frame():
            return next(m.graphics(self.shots[0],0,cues,392,393,(384,216),link))
        first=frame()
        link['spec']['photo']['author']='另一位创作者'
        self.assertNotEqual(first,frame())
