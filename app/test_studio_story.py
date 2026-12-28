"""Offline newsroom tests with a second subject, the workbench queue and real revisions."""
import re
import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

import desk
import studio_commission as director
import studio_dossier as research
import studio_story as story
from test_studio_content import call, write, edit, confirm, TOPIC, BRIEF
from test_studio_dossier import fixture, BASE
from test_studio_jobs import run, wait

LINES = [
    BASE,
    '志愿者打开记录本，逐个记下每个窗口的光照变化，白天和夜里的采样分开保存，还记录每次拍摄的天气。',
    '一位居民说晚班回家的路上灯光变柔和了，从前总刺眼的路口换了灯罩，抬头能看得更舒服。',
    '城北天文台的研究员计划在每个路口设立相机，观察同一颗星星在不同天气里的亮度差别。',
    '附近学校的同学说，他们借来相机做了长时间的曝光试验，并在笔记本里反复对照不同的天空照片，定期测量云层的覆盖范围和大气能见度，原始记录全部留给下一届学生参考。',
    '天文台的记录员表示，云层和月光也会影响观测记录，他们把观测日期和具体的时间同时写进表格。',
    '另一组路灯观察者记录了近20个街区的灯光状态，他们把没有更换灯罩的路段单独标了出来。',
    '这次试验中有几台记录仪没能连续拍摄，研究人员后来把设备没有正常工作的时段从报告中剔除。',
]
PITCH = '''1|打开记录本|编导擅自添加的假设？|2,4,6
2|12个测量点|观测覆盖有多大？|1,2,3
3|借来相机|同学和观察员在看什么？|5,6,7'''


def model(prompt,budget,poll,temp):
    if '独立制片人' in prompt:
        return '1|2|8'
    if '纪录片导演' in prompt:
        return PITCH
    if '纪录片编剧' in prompt:
        return '观测窗口|1,2|轻快\n晚班回家|3,4|紧张\n天气记录|5,6,7,8|舒缓'
    if '逐条改写' in prompt:
        return '\n'.join('%s|灯光|%s'%(n,line) for n,line in re.findall(r'^(\d+) (.+)$',prompt,re.M))
    if '逐段核实' in prompt:
        return '\n'.join('%d|保留|准确'%(i+1) for i in range(prompt.count('原始记录：')))
    if '写转场' in prompt:
        return '1|观测窗口的光照变化，先看看记录本。\n2|晚班回家的路口换了灯罩，再看看学校的同学。'
    if '画面设计' in prompt:
        return '\n'.join('%s|城北天文台|灯光,路口|light from a dark observatory'%n
                         for n in re.findall(r'^(\d+) ',prompt,re.M))
    raise AssertionError(prompt[:60])


class Story(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for m in (patch.object(desk,'DATA',Path(tmp.name)), patch.object(desk.ZONE,'practice',True,create=True),
                  patch.object(story.tools,'check_models'), patch.object(story.tools,'write',side_effect=model),
                  patch.object(research.inquiry,'read_article',side_effect=AssertionError('network'))):
            m.start()
            self.addCleanup(m.stop)
        self.p,r = fixture()
        m = patch.object(research.topics,'get',return_value=r)
        m.start()
        self.addCleanup(m.stop)
        self.home = story.inputs.root(self.p['projectId'])
        self.home.mkdir(parents=True)
        grant = run(self.p,'Study',extra=[],refresh=False)
        pages = {1:dict(text=''.join(LINES[:4]),checked='now'),2:dict(text=''.join(LINES[4:]),checked='now')}
        d = research.analyse(self.p,grant['articles'],pages,[])
        d.update(entries=grant['articles'],limit=self.p['research']['study']['limit'],rounds=[],feeds=[])
        data = dict(report=d,pages={str(k):v for k,v in pages.items()},grant=grant)
        self.key = research.archive(self.p,self.home,data,lambda:None)['key']
        self.data = data
        self.sources = {x['id']:x for x in d['sentences']}

    def test_no_hallucinated_premise_and_short_sources(self):
        choice = story.pitch(self.p,self.data['report'],self.sources,lambda prompt,*args:model(prompt,1,None,.1))
        self.assertEqual(len(choice['ideas']),3)
        self.assertNotIn('擅自',str(choice))
        with self.assertRaises(ValueError):
            story.pitch(self.p,self.data['report'],self.sources,lambda *args:'1|看不见的光|无效|1,2')
        with self.assertRaisesRegex(ValueError,'可用证据不足'):
            story.evidence(dict(self.data['report'],planned=30))

    def test_mismatch_missing_review_and_repetition_fail_closed(self):
        row = dict(line=BASE,ids=[1])
        self.assertTrue(story.issue(dict(row,line=BASE.replace('12','35')),self.sources,[]))
        self.assertTrue(story.issue(row,self.sources,[row]))
        self.assertTrue(story.issue(dict(line=LINES[6].replace('近20','20'),ids=[7]),self.sources,[]))
        self.assertTrue(story.issue(dict(row,line='我在现场看到一群人。'),self.sources,[]))
        for raw in ('','8|保留|错行','1|保留|可以\n1|删除|不行','1|删除|核验有误'):
            kept,removed=story.review([row],self.sources,lambda *args:raw,lambda _:None)
            self.assertFalse(kept)
            self.assertEqual(len(removed),1)
        self.assertEqual(story.spoken('6:30，21.0975公里。'),'六点三十分，二十一点零九七五公里。')

    def test_preview_reuses_reviewed_draft_without_gates_or_urls(self):
        for i in range(2):
            run(self.p,'Start',mode='story',options=dict(key=self.key),approved=True)
            job = wait(self.p)
            self.assertEqual(job['state'],'done',job['message'])
            draft = job['story']
            self.assertEqual(job['study']['key'],self.key)
            self.assertEqual([x['line'] for x in draft['script']['shots']],draft['copy']['body'].splitlines())
            self.assertGreaterEqual(len(set(b['chapter'] for b in draft['copy']['blocks'])),3)
            self.assertNotIn('pages',draft)
            self.assertTrue(all(i in self.data['report']['usable'] for ids in draft['review']['anchors'] for i in ids))
            self.assertEqual(call('Open',projectId=self.p['projectId'])['approvals'],{})
            if i==0:
                story.tools.write.reset_mock()
        story.tools.write.assert_not_called()
        with self.assertRaises(ValueError):
            run(self.p,'Start',mode='story',options=dict(key=self.key,urls=[]),approved=True)
        with self.assertRaises(ValueError):
            run(self.p,'Start',mode='story',options=dict(key='../foo'),approved=True)
        path=next(self.home.glob('编导提案-*'))
        saved=story.inputs.read(path)
        saved['draft']['copy']['body']='篡改'
        story.inputs.save(path,saved)
        with self.assertRaisesRegex(ValueError,'核验版本'):
            story.develop(self.p,self.home,self.key,print,lambda:None)

    def test_new_evidence_only_reaches_project_on_authorised_brief(self):
        p=confirm(self.p,'topic')
        draft=story.develop(self.p,self.home,self.key,lambda _:None,lambda:None)
        self.assertEqual(len(draft['study']['sources']),1)
        with self.assertRaises(ValueError):
            write('Edit',p,part='brief',value=BRIEF,study=draft['study'])
        p=director.advance(p,'brief',lambda:None,BRIEF,draft['study'])
        p=edit(p,'copy',draft['copy'])
        self.assertEqual(p['research']['studyKey'],self.key)
        self.assertTrue(any(2 in x['refs'] for x in p['documents']['copy']['blocks']))
        old=p['rev']
        p=edit(p,'topic',dict(TOPIC,angle='新角度'))
        self.assertNotIn('studyKey',p['research'])
        self.assertEqual(len(director.materials.catalogue(p)),1)
        p=edit(confirm(p,'topic'),'brief',BRIEF)
        with self.assertRaisesRegex(ValueError,'资料版本'):
            write('Restore',p,part='copy',fromRev=old)

    def test_study_commission_requires_explicit_scope_and_resume(self):
        import studio_jobs as jobs
        for m in (patch.object(jobs.cut.voice,'installed',return_value=True),
                  patch.object(jobs.cut.design,'ready',return_value=True),
                  patch.object(jobs.cut.media,'tools',return_value=dict(ffmpeg='x',ffprobe='x')),
                  patch.object(story.tools.local,'installed',return_value=dict(comfy=True,sdxl=True,whisperx=True))):
            m.start()
            self.addCleanup(m.stop)
        lib=desk.root()/'内容视频'/'已授权配乐'
        lib.mkdir()
        (lib/'a.wav').write_bytes(b'test')
        p=self.p
        scope=run(p,'StoryScope',key=self.key)
        self.assertEqual(len(scope['urls']),2)
        self.assertEqual(scope['visuals']['library'],[])
        with self.assertRaises(ValueError):
            run(p,'Start',mode='director',options=dict(scope,visuals={'library':[{}]}),approved=True)
        with self.assertRaises(ValueError):
            run(p,'Start',mode='director',options=dict(scope,urls=scope['urls'][:1]),approved=True)
        draft=story.develop(p,self.home,self.key,lambda _:None,lambda:None)
        draft['review']['ready']=False
        with patch.object(story,'develop',return_value=draft), patch.object(director.editorial,'develop',side_effect=AssertionError):
            run(p,'Start',mode='director',options=scope,approved=True)
            self.assertIn('未达到试映',wait(p)['message'])
            self.assertEqual(call('Open',projectId=p['projectId'])['refs'],dict(topic=1))
            draft['review']['ready']=True
            with patch.object(director.pacing,'rehearse',side_effect=ValueError('测试停在试读')):
                for _ in range(2):
                    run(p,'Start',mode='director',options=scope,approved=True)
                    self.assertEqual(wait(p)['message'],'测试停在试读')
                    p=call('Open',projectId=p['projectId'])
                    scope=run(p,'Commission')
                    self.assertEqual(scope['study'],self.key)
                    self.assertEqual(scope['visuals']['library'],[])
                    with patch.object(director.visuals,'scope',return_value=dict(version=1,library=[{}])):
                        with self.assertRaisesRegex(ValueError,'画面授权库'):
                            run(p,'Commission')
                    self.assertEqual(p['approvals']['copy']['actor'],'agent')
                    self.assertNotIn('film',p['approvals'])
                    self.assertEqual(len(director.materials.catalogue(p)),2)
                    self.assertEqual(p['documents']['copy'],draft['copy'])

    def test_single_run_stops_before_approvals(self):
        grant=self.data['grant']
        with patch.object(research,'questions',return_value=[dict(question='照度记录',keys=['照度'])]), \
             patch.object(research.inquiry,'read_article',side_effect=list(self.data['pages'].values())):
            run(self.p,'Start',mode='studyStory',approved=True,options=grant)
            job=wait(self.p)
        self.assertEqual(job['state'],'done',job['message'])
        self.assertEqual(job['study']['groups'],{'1':1,'2':2})
        self.assertFalse(job['story']['review']['ready'])
        self.assertEqual(call('Open',projectId=self.p['projectId'])['approvals'],{})

    def test_visuals_cannot_claim_real_footage_or_misread_a_phrase_as_a_count(self):
        rows=[dict(chapter='现场实拍',line='换一位当事人，还会是同一件事吗？',title='还会是同一件',
                   labels=['还会是同一件'],prompt='unauthorised',ids=[1],kind='提问')]
        names=story.finish_visuals(rows,[['现场实拍','开场','轻快']],'当事人')
        self.assertNotIn('实拍',str(names))
        self.assertEqual(rows[0]['title'],'换个角度')
        self.assertFalse(rows[0]['prompt'])

    def test_long_form_target_needs_multiple_origins_and_distinct_facts(self):
        d=self.data['report']
        self.assertLess(d['planned'],120)
        with self.assertRaises(ValueError):
            story.evidence(dict(d,usable=[]))
        # Hundreds of words copied across sites are still one source group.
        pages={1:dict(text=''.join(LINES)),2:dict(text=''.join(LINES))}
        report=research.analyse(dict(documents=dict(topic=dict(seconds=600))),d['entries'],pages,[])
        self.assertEqual(len(set(report['groups'].values())),1)
        self.assertLessEqual(report['planned'],180)

    def test_eight_chapter_timing_and_citations_with_abundant_synthetic_evidence(self):
        # Synthetic, distinct strings test engineering capacity only, not writing quality.
        import random
        rng=random.Random(702)
        alphabet='观测灯亮窗前街居民志愿研究记录收集夜空气温星云信息摄影照片路在地不同角度'
        sentences=[''.join(rng.choices(alphabet,k=48))+'。' for _ in range(48)]
        sentences[:8]=LINES
        entries=[dict(url='https://paper%d.org/story'%i,title='研究资料',sourceUrl='https://paper%d.org/rss'%i,
                      published='') for i in range(4)]
        pages={i+1:dict(text=''.join(sentences[12*i:12*i+12]),checked='now') for i in range(4)}
        report=research.analyse(dict(documents=dict(topic=dict(seconds=600))),entries,pages,[])
        self.assertGreaterEqual(report['planned'],480)
        report.update(entries=entries,limit='这些资料不代表实际使用效果。')
        data=dict(report=report,pages={str(i):p for i,p in pages.items()},grant=dict(original=1))
        def scripted(prompt,budget,poll,temp):
            if '纪录片编剧' in prompt:
                return '\n'.join('片段%d|%s|舒缓'%(i,','.join(str(i*6+k) for k in range(1,7))) for i in range(8))
            return model(prompt,budget,poll,temp)
        with patch.object(story.tools,'write',side_effect=scripted):
            result=story.create(self.p,self.home,'synthetic',data,lambda _:None,lambda:None)
        self.assertEqual(len(result['outline']),8)
        self.assertGreaterEqual(result['review']['estimate'],480)
        self.assertEqual({i for r in result['copy']['blocks'] for i in r['refs']},{1,2,3,4})
        self.assertTrue(result['review']['ready'])
