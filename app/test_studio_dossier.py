"""Post-pitch study, exercised through the actual worker using only isolated fixtures."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import studio_dossier as research
from test_studio_content import call, edit, write, TOPIC
from test_studio_jobs import run, wait

QUESTIONS = '''城北天文台的路灯试验怎么测照度？|照度,测量点
路灯亮度下降后还有哪些限制？|路灯,亮度
城北天文台是否观测到更多星星？|天文台,星星'''
BASE = '城北天文台的路灯照度试验在夏天启动，研究人员在附近街道设立了12个测量点。'
FOLLOW = '城北天文台附近的志愿者在试验期间分组测量路灯的亮度，并且记录了有云和无云的区别。'
FEED = 'https://observer.org/feed'


def entry(site, name='路灯照度和星星', path='/night'):
    return dict(url='https://'+site+path, sourceUrl='https://'+site+'/rss', title=name)


def fixture():
    first = dict(entry('news.com.cn'), readAt='now')
    other = entry('press.com.cn')
    t = dict(id='x', study=dict(why='观察星空', finding=BASE, limit='还不能断定可见星星的数量。'),
             hook='路灯', visual='街景', question='查明城北天文台测量点的天气条件。', evidence=[first, other])
    r = dict(id='1'*16, rev=1, ended='2026-12-28', method='test', editor='test',
             pool=[], state='ready', scope=[FEED, 'https://www.youtube.com/channel/test'])
    with patch.object(research.topics, 'topic', return_value=(r, t)):
        return write('Pick', run=r['id'], item='x', edition=0, value=TOPIC), r


class Study(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for m in (patch.object(desk, 'DATA', Path(tmp.name)), patch.object(desk.ZONE, 'practice', True, create=True),
                  patch.object(research.tools, 'check_models'), patch.object(research.tools, 'write', return_value=QUESTIONS)):
            m.start()
            self.addCleanup(m.stop)
        self.p, self.run = fixture()
        m = patch.object(research.topics, 'get', return_value=self.run)
        m.start()
        self.addCleanup(m.stop)

    def test_extended_research_is_scoped_and_reads_beyond_lede(self):
        other=entry('press.com.cn','城北天文台附近的路灯为何变暗')
        noise=entry('noise.org','南城的新品发布会')
        grant=run(self.p,'Study',extra=[],refresh=True)
        pool={row['url']:row for row in (other,noise)}
        with patch.object(research.tools,'write',return_value='A1|追查路灯变化\nA2|无效\nA9|越界'):
            approved=research.supplement(self.p,[],pool,lambda x:None,lambda:None)
        self.assertEqual(set(approved),{other['url']})
        article='<title>路灯照度和星星</title>'+''.join('<p>'+BASE+str(i)+'次。</p>' for i in range(60))
        with patch.object(research.inquiry.news_sources,'download',return_value=article.encode()):
            row=grant['articles'][0]
            self.assertEqual(len(research.inquiry.read_article(row)['text']),1750)
            self.assertGreater(len(research.inquiry.read_article(row,extended=True)['text']),1750)
        lines=''.join('路灯试验第%d组在城北天文台核对记录。'%i for i in range(50))
        args=(self.p,[other],{1:dict(text=lines)},[])
        self.assertEqual(len(research.analyse(*args)['sentences']),20)
        self.assertEqual(len(research.analyse(*args,extended=True)['sentences']),50)

    def test_scope_is_offline_and_rechecked(self):
        with patch.object(research.inquiry, 'read_article', side_effect=AssertionError), \
             patch.object(research.discovery, 'fetch', side_effect=AssertionError):
            grant = run(self.p, 'Study', extra=[], refresh=False)
            self.assertEqual(grant['feeds'], [])
            for url in ('https://127.0.0.1/page', 'https://news.com.cn/news?key=token', 'http://observer.org'):
                with self.assertRaises(ValueError):
                    run(self.p, 'Study', extra=[dict(title='错误', url=url)], refresh=True)
            for change in (dict(limit=100), dict(feeds=[FEED]), dict(articles=[]), dict(projectId='2'*16)):
                with self.assertRaises(ValueError):
                    run(self.p, 'Start', mode='study', options=dict(grant, **change), approved=True)
            with self.assertRaises(ValueError):
                run(self.p, 'Start', mode='study', options=grant, approved=False)

    def test_new_sources_reposts_failures_and_archive(self):
        grant = run(self.p, 'Study', refresh=True, extra=[dict(title='城北天文台路灯试验', url='https://extra.org/missing')])
        rows = [dict(entry('observer.org', '天文台路灯亮度试验'), sourceUrl=FEED),
                dict(entry('elsewhere.org'), sourceUrl=FEED), dict(entry('observer.org', '烘焙美食', '/cake'), sourceUrl=FEED)]
        def article(e):
            if 'extra.org' in e['url']:
                return None
            return dict(text=FOLLOW if e['sourceUrl'] == FEED else BASE, checked='today')
        with patch.object(research.discovery, 'fetch', return_value=(dict(status='ok', count=3), rows)) as fetch, \
             patch.object(research.inquiry, 'read_article', side_effect=article):
            run(self.p, 'Start', mode='study', options=grant, approved=True)
            job = wait(self.p)
        fetch.assert_called_once_with(FEED)
        self.assertEqual(job['state'], 'done', job['message'])
        d = job['study']
        self.assertEqual(len(d['rounds']), 4)
        self.assertEqual(len(set(d['groups'].values())), 2)
        self.assertEqual(len(d['usable']), 2)
        self.assertLess(d['planned'], 120)
        self.assertTrue(d['issues'][0]['hits'])
        self.assertEqual(call('Open', projectId=self.p['projectId'])['approvals'], {})
        home = research.inputs.root(self.p['projectId'])
        data = research.load(self.p, home, d['key'])
        self.assertEqual(data['grant'], grant)
        changed = edit(self.p, 'topic', dict(TOPIC, angle='新题'))
        with self.assertRaises(ValueError):
            research.load(changed, home, d['key'])
        data['report']['ceiling'] = 9999
        research.inputs.save(research.path(home, d['key']), data)
        with self.assertRaises(ValueError):
            research.load(self.p, home, d['key'])

    def test_conflict_is_quarantined_and_host_is_not_ownership(self):
        self.assertEqual(research.origin('https://news.city.com.cn/post'), 'city.com.cn')
        pages = {1:dict(text=BASE), 2:dict(text=BASE.replace('12个','24个'))}
        report = research.analyse(self.p, [entry('a.cn'), entry('b.cn')], pages, [])
        self.assertEqual(report['blocked'], [1,2])
        self.assertEqual(report['usable'], [])
        self.assertEqual(report['pairs'][0]['status'], '疑似冲突')
        self.assertEqual(report['ceiling'], 0)

    def test_units_footer_and_weak_search_terms(self):
        left = '市图书馆开展假日阅读活动，活动总规模1万人，北区5000人。'
        right = left.replace('1万人','10000 人')
        self.assertFalse(research.compare([dict(text=left,id=1,ref=1),dict(text=right,id=2,ref=2)], {1:1,2:2})[1])
        self.assertEqual(research.fragments(left+'原标题：宣传文案。'), [left])
        self.run['pool'] = [dict(evidence=[entry('other.org', '全国2026年12月全国物流市场规模')])]
        grant = run(self.p, 'Study', refresh=False, extra=[])
        self.assertEqual(len(grant['articles']), 2)

    def test_no_matching_text_does_not_create_evidence(self):
        grant = run(self.p, 'Study', refresh=False, extra=[])
        with patch.object(research.inquiry, 'read_article', return_value=dict(text='食材选择、烘焙温度和面团的醒发过程完全不同。')):
            data = research.gather(self.p, grant, lambda _: None, lambda: None)
        self.assertEqual(data['report']['usable'], [])
        self.assertEqual(data['report']['groups'], {})
