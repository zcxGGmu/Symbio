from copy import deepcopy
from unittest.mock import patch

import knowledge as library
import knowledge_daily as daily
import knowledge_feeds as feeds
from test_knowledge import Store


TODAY='2026-12-29'
OK=[dict(name='arXiv',error='',count=1)]


def sample(title,n,version='v1',day=TODAY):
    return dict(title=title,url='https://arxiv.org/abs/2612.'+str(20000+n)+version,
                topic='研究',kind='论文',coverage='摘要',locator=day,
                author='arXiv',subject='AI 前沿',body='We present a new method to evaluate '+title+'.',
                topics=daily.match(library.fold(title),daily.rules(daily.DEFAULTS)))


class Daily(Store):
    def publish(self,rows,day=TODAY,results=OK):
        with library.writing(),patch('knowledge.now',return_value=day+'T09:00:00+08:00'):
            daily.publish(rows,results,daily.DEFAULTS)
        return self.call('Brief',day=day)

    def test_routing_and_cross_source_dedup(self):
        data=[sample(name,i) for i,name in enumerate(('World models for robot planning','VLA and control',
              'Agents that use tools','Multi-agent memory'))]
        with patch('engine.generate') as remote:
            issue=self.publish(data+[dict(data[0],url='https://arxiv.org/pdf/2612.20000v1.pdf')])
            self.assertEqual(len(issue['items']),4)
            self.assertEqual(issue['duplicates'],1)
            self.assertEqual(len({r['key'] for r in issue['leads'] if r['key']}),4)
            self.assertEqual(len(self.publish(data)['items']),4)
            self.assertFalse(self.call('Brief',practice=True)['items'])
            self.assertFalse(self.call('List')['rows'])
            self.assertFalse(self.publish(data,'2026-12-30')['items'])
            self.assertEqual(len(self.call('Brief',day=TODAY)['items']),4)
            remote.assert_not_called()

    def test_library_version_and_multiple_folders(self):
        first=sample('World model for robots',1)
        newer=sample(first['title'],1,'v2')
        original=self.call('Add',**dict(first,body='already have full text'))
        issue=self.publish([first,newer,sample('Agent evaluation',2,day='2026-09-19')])
        self.assertEqual((issue['known'],issue['older']),(1,1))
        item,=issue['items']
        self.assertEqual((item['kindOfMatch'],item['related']),('新版',original['id']))
        response=self.call('BriefProcess',day=TODAY,key=item['key'],mode='save',subjects=['世界模型','具身智能'])
        self.assertEqual(response,dict(id=original['id'],pending=2))
        result=self.call('Read',id=original['id'])
        self.assertEqual(result['version'],1)
        self.assertEqual(result['also'],['世界模型','具身智能'])
        self.assertEqual(len(self.call('List')['rows']),1)
        self.assertEqual(self.call('Brief',day=TODAY)['items'][0]['filed'],original['id'])

    def test_skip_restore_and_later(self):
        data=sample('Agent planning',1)
        item,=self.publish([data])['items']
        params=dict(day=TODAY,key=item['key'])
        self.call('BriefProcess',**params,mode='skip')
        self.assertTrue(self.publish([data])['items'][0]['skip'])
        self.call('BriefProcess',**params,mode='restore')
        with self.assertRaises(ValueError):self.call('BriefProcess',**params,mode='later',subjects=['outside'])
        result=self.call('BriefProcess',**params,mode='later',subjects=['Agent'],body='forged')
        row=self.call('Read',id=result['id'])
        self.assertEqual(library.version(row)['body'],data['body'])
        self.assertEqual(row['state'],'稍后')
        self.update(row,state='已撤回')
        self.assertFalse(self.call('Brief',day=TODAY)['items'])

    def test_no_false_matches_and_guarded_settings(self):
        config=deepcopy(self.call('Status')['config'])
        config['focus']['topics']['Agent']['exclude']='agent network'
        rules=daily.rules(config['focus'])
        self.assertFalse(daily.match('reagents vladimir agent network',rules))
        self.assertIn('Agent 架构',daily.match('multi agent workflows',rules))
        before=self.call('Status')['config']
        self.call('Configure',config=config,enabled=False,seenConfig=before)
        with self.assertRaises(ValueError):self.call('Configure',config=config,enabled=False,seenConfig=before)
        with self.assertRaises(ValueError):self.call('Brief',day='../../vault')
        self.assertIn('arXiv · 机器人',self.call('Status')['config']['feeds'])

    def test_same_title_alias_repeated_day_and_failure(self):
        a=sample('Agent planning for testing',5)
        saved=self.call('Add',**dict(a,url='https://example.org/archive'))
        row,=self.publish([a])['items']
        self.assertEqual(row['kindOfMatch'],'同名待核')
        self.assertEqual(row['related'],saved['id'])
        self.assertEqual(len(self.publish([],results=[dict(error='offline')])['items']),1)
        self.assertEqual(len(self.publish([sample('New agent test',8)])['items']),2)
        self.assertFalse(self.call('Brief',day='2026-12-30')['items'])

    def test_matches_survive_global_include_and_retry_does_not_duplicate(self):
        cfg=feeds.normalize(dict(feeds.DEFAULT,include='notpresent'))
        feed=b'''<rss><channel><item><title>World Model in Action</title>
        <link>https://arxiv.org/abs/2612.10000</link><pubDate>Mon, 01 Jan 2024 01:00:00 GMT</pubDate>
        <description>world model</description></item></channel></rss>'''
        with patch('news_sources.download',return_value=feed):
            item,=feeds.candidates(next(feeds.specs(cfg)),cfg)
        self.assertIn('世界模型',item['topics'])
        with library.writing():
            feeds.queue([item,dict(item,url='https://arxiv.org/pdf/2612.10000.pdf')])
        self.assertEqual(len(self.call('Inbox')),1)
