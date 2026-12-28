from datetime import datetime, timedelta
from pathlib import Path
import json
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

import desk
import engine
import studio_content as content
import studio_sources as sources
import studio_topics as topics
from test_studio_content import TOPIC, call, write, confirm
from test_studio_sources import save
from test_studio_writer import offline

URL = 'https://example.org/news.rss'
TITLES = ['街角的老车站能否留在原地', '人工智能如何识别鸟鸣', '调查新型机器人的运行状态',
          '谁决定了学校的用餐时间', '从公路到码头的第一公里', '电动车在寒冬如何提高续航',
          '一条河流的水质监测', '失传的手艺在小城复苏', '这批候鸟不再迁往南方', '本土芯片的产能变化',
          '超级联赛里的小球员', '天气回暖后的第一次降水']


def fixture(url):
    checked = datetime.now().astimezone().isoformat()
    items = [dict(title=x, url=f'https://example.org/{i}', summary='', published='', source='测试站',
                  sourceUrl=url, checked=checked, rank=i+1, heat='', kind='标题') for i, x in enumerate(TITLES)]
    return dict(name='测试站', url=url, checked=checked, status='ok', reason='', count=len(items)), items


def wait(run):
    for _ in range(300):
        r = call('ResearchGet', run=run['id'])['run']
        if r['state'] != 'running':
            return r
        time.sleep(.01)
    raise AssertionError('timeout')


def choices(run):
    return [dict(id=t['id'], title=t['title'], angle='复核', hook='从这里开始', visual='画一张图',
                 question='这个故事的原始出处？', seconds=300) for t in run['topics']]


class Research(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        for p in [patch.object(desk, 'DATA', Path(temp.name)), patch.object(desk.ZONE, 'practice', True, create=True),
                  patch.object(engine, '_tickets', {}), patch.object(engine, 'scoped_profile', side_effect=offline),
                  patch.object(engine, 'run', side_effect=AssertionError('no model')),
                  patch('studio_discovery.fetch', side_effect=fixture)]:
            self.fetch = p.start()
            self.addCleanup(p.stop)
        self.token = uuid4().hex

    def start(self, rev=0):
        return call('ResearchStart', rev=rev, approved=True, actionId=self.token)['run']

    def test_only_sources_interest_exclusion_and_shortage(self):
        save(dict(sources.DEFAULT, mode='only', urls=[URL], directions=['AI'], excluded=['机器人']))
        run = wait(self.start(1))
        self.fetch.assert_called_once_with(URL)
        self.assertEqual(run['state'], 'partial')
        self.assertEqual(run['counts']['excluded'], 1)
        self.assertEqual(run['topics'][0]['interests'], ['AI'])
        self.assertEqual(len(run['topics']), 1)
        self.assertEqual(run['topics'][0]['evidence'][0]['title'], TITLES[1])

    def test_create_history_duplicate_and_isolation(self):
        run = wait(self.start())
        self.assertEqual(run['state'], 'ready')
        self.assertEqual(len(run['topics']), 10)
        self.assertEqual(self.start()['id'], run['id'])
        self.assertNotIn('pool', run)
        self.assertTrue(run['counts']['duplicate'])
        self.assertIsNone(call('ResearchGet', practice=False, run='')['run'])
        with self.assertRaises(ValueError):
            call('ResearchGet', practice=False, run=run['id'])
        with self.assertRaises(ValueError):
            call('ResearchGet', scene='media', run=run['id'])
        self.token = uuid4().hex
        other = wait(self.start())
        self.assertTrue(any(t['repeat'] for t in other['topics']))
        self.assertEqual(len(call('ResearchGet', run='')['history']), 2)

    def test_snapshot_bound_to_real_item_before_c1(self):
        run = wait(self.start())
        item = run['topics'][0]['id']
        result = call('ResearchMark', run=run['id'], item=item, mark='收藏')
        self.assertEqual(result['run']['marks'][item], '收藏')
        for extra in (dict(item='unknown'), dict(edition=1), dict(evidence=[])):
            with self.assertRaises(ValueError):
                write('Pick', **dict(dict(run=run['id'], item=item, edition=0, value=TOPIC), **extra))
        p = write('Pick', run=run['id'], item=item, edition=0, value=TOPIC)
        self.assertEqual(p['approvals'], {})
        self.assertEqual(p['research']['evidence'], run['topics'][0]['evidence'])
        self.assertEqual(confirm(p, 'topic')['stage'], 'writing')

    def test_stale_cancel_concurrency_and_decline(self):
        with self.assertRaises(ValueError):
            call('ResearchStart', rev=0, approved=False, actionId=self.token)
        with self.assertRaises(ValueError):
            self.start(1)
        self.fetch.assert_not_called()
        for change in (False, True):
            entered, release = threading.Event(), threading.Event()
            def block(url):
                entered.set()
                release.wait(3)
                return fixture(url)
            self.fetch.side_effect = block
            self.token = uuid4().hex
            run = self.start()
            self.assertTrue(entered.wait(2))
            self.token = uuid4().hex
            with self.assertRaises(ValueError):
                self.start()
            if change:
                save(dict(sources.DEFAULT, mode='only', urls=[URL]))
            else:
                call('ResearchCancel', run=run['id'])
            release.set()
            for worker in threading.enumerate():
                if worker.name == 'video-research-'+run['id']:
                    worker.join(3)
            result = wait(run)
            self.assertEqual(result['state'], 'obsolete' if change else 'cancelled')
            self.assertFalse(result['topics'])

    def test_agent_suggestions_cannot_forge_evidence(self):
        run = wait(self.start())
        args = dict(run=run['id'], edition=0)
        data = choices(run)
        token = call('PitchPreview', **args)['ticket']
        with patch.object(engine, 'run', return_value=json.dumps(data)):
            returned = call('PitchGenerate', **args, ticket=token)
        self.assertEqual(returned['choices'], data)
        with self.assertRaises(ValueError):
            call('PitchGenerate', **args, ticket=token)
        for bad in (data[:-1], data[:1]*len(data), [dict(data[0], url='fake')]+data[1:],
                    [dict(data[0], id='fake')]+data[1:]):
            with self.assertRaises(ValueError):
                call('PitchApply', **args, choices=bad)
        updated = call('PitchApply', **args, choices=data)['run']
        self.assertEqual(updated['initial'], run['topics'])
        self.assertEqual(updated['edition'], 1)
        self.assertEqual(updated['topics'][0]['evidence'], run['topics'][0]['evidence'])
        with self.assertRaises(ValueError):
            call('PitchApply', **args, choices=data)

    def test_failed_without_fake_topics(self):
        self.fetch.side_effect = lambda url: (dict(status='failed', reason='unavailable'), [])
        run = wait(self.start())
        self.assertEqual(run['state'], 'failed')
        self.assertFalse(run['topics'])

    def test_stalled_job_can_be_retried(self):
        now = datetime.now().astimezone()
        with content.database(create=True) as db:
            config = sources.current(db)
            key, _ = topics.reserve(db, config, 'stalled', now-timedelta(hours=1))
            _, fresh = topics.reserve(db, config, 'new', now)
            self.assertTrue(fresh)
            self.assertEqual(topics.get(db, key)['state'], 'interrupted')
