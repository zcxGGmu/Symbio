"""Local, deterministic fixtures. Never contact news sites, launchd or a real model."""
from datetime import datetime, timedelta
import json
import os
from pathlib import Path
import plistlib
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import daily
import daily_schedule as schedule
import desk
import engine
import restore_backup
import review


NOW=datetime(2026,12,24,8,0,tzinfo=daily.CN)
DAY='2026-12-24'


def entry(source, number, age=1):
    return dict(source=source, title=f'AI 公开报道 {number}', kind='摘要',
                url='https://'+review.SOURCES[source][1]+'/item/'+str(number),
                text='公开报道摘要。', at=(NOW-timedelta(hours=age)).isoformat())


def fixture(source, detailed, now):
    if source=='IT之家':
        return [entry(source,1),entry(source,1),entry(source,5,39),entry(source,7,-1)]
    if source=='OpenAI':
        return [entry(source,2),entry(source,3),entry(source,4)]
    if source=='TechCrunch':
        raise OSError('offline')
    return []


def section(name,*ids):
    return dict(category=name,heading='本周的进展与局限',analysis='只有一组样本，还需要更多数据来检验这些结论。'*3,
                watch='下周是否会有公开的测试结果？',
                items=[dict(id=k,title=f'新闻事件{k}',fact='这是一段来自公开来源的事实陈述。') for k in ids])


PICK=json.dumps(dict(events=[[1,2],[3],[4]]))
WRITE=json.dumps(dict(title='模型进展和行业影响',thesis='公开材料披露了模型评测的最新情况，仍需核实实际效果。'*2,
                      sections=[section('技术',1,2),section('行业',3)]))


class DailyTest(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.replace(desk,'DATA',self.root/'store')
        self.replace(schedule,'AGENT',self.root/'agent.plist')
        self.replace(schedule,'ctl',return_value=False)
        self.replace(schedule,'execution',return_value=(True,0))
        self.replace(daily,'clock',return_value=NOW)
        self.replace(engine,'profile',return_value=({'info':{'model':'DSH'}},None))
        self.llm=self.replace(engine,'run',side_effect=[PICK,WRITE])
        self.fetch=self.replace(review,'fetch',side_effect=fixture)
        self.base=daily.storage()

    def replace(self,module,field,*args,**kwargs):
        obj=patch.object(module,field,*args,**kwargs)
        self.addCleanup(obj.stop)
        return obj.start()

    def api(self,op,**kwargs):
        return desk.action(dict(scene='review',op=op,**kwargs))

    def test_complete_and_idempotent(self):
        self.api('reviewSave',note=dict(rev=0,topic='news',date=DAY,title='私人资料',
                   body='不发送这段私密信息',star=False,archived=False))
        self.assertEqual(daily.run(),'ready')
        result=self.api('dailyRead',date=DAY)
        report=result['report']
        self.assertEqual(report['candidates'],4)
        self.assertEqual(report['failed'],['TechCrunch'])
        self.assertEqual(len(report['sections'][0]['items'][0]['sources']),2)
        self.assertEqual((self.base/'2026/12/24/report.md').read_text(),result['markdown'])
        self.assertIn('https://ithome.com/item/1',result['markdown'])
        self.assertIn('后续',self.llm.call_args.args[1])
        self.assertNotIn('私密信息',str(self.llm.call_args_list))
        self.assertNotIn('私人资料',str(self.llm.call_args_list))
        self.assertEqual(daily.run(automatic=True),'exists')
        self.assertTrue(self.api('dailyGenerate')['existing'])
        self.assertIn('新闻编辑',engine.profile.call_args.kwargs['persona'])
        self.assertEqual(self.llm.call_count,2)
        self.assertEqual(self.fetch.call_count,len(review.SOURCES))
        self.assertEqual(self.api('dailyState')['entries'][0]['date'],DAY)
        self.assertFalse(self.api('dailyState',practice=True)['entries'])
        with self.assertRaises(ValueError):
            daily.publish(self.base,report)
        urls,topics=daily.recent(self.base,NOW.date()+timedelta(days=1))
        self.assertEqual((len(urls),len(topics)),(4,3))
        with self.assertRaises(ValueError):
            daily.collect(NOW,urls)
        self.assertEqual(daily.recent(self.base,NOW.date()+timedelta(days=3)),(set(),[]))

    def test_invalid_or_invented_citations_never_published(self):
        for bad in ([[1],[1],[2]],[[1],[3],[99]],[[True],[2],[4]],[[2],[3],[4]]):
            item=json.dumps(dict(events=bad))
            self.llm.side_effect=[item,item]
            with self.assertRaises(ValueError):
                daily.run()
            self.assertFalse(daily.day_path(self.base,DAY).exists())
            self.assertEqual(daily.latest(self.base)['stage'],'error')
            self.assertFalse(daily.running(self.base))
        invalid=WRITE.replace('"id": 2','"id": 1')
        self.llm.side_effect=[PICK,invalid,invalid]
        with self.assertRaises(ValueError):
            daily.run()
        self.assertFalse(daily.index(self.base)[0])

    def test_retry_and_backup(self):
        self.llm.side_effect=['bad response',PICK,WRITE]
        daily.run()
        schedule.file().write_text('{}')
        (self.base/'attempts.json').write_text('{}')
        backup=Path(self.api('backup')['path'])
        with zipfile.ZipFile(backup) as archive:
            self.assertEqual(set(archive.namelist()),{'清单.json','review/daily/2026/12/24/report.md',
                                                       'review/daily/2026/12/24/report.json'})
        recovered=restore_backup.restore(backup,self.root/'restored')
        self.assertEqual(daily.read(recovered/'review/daily',DAY),daily.read(self.base,DAY))

    def test_feed_markup_and_links(self):
        feed=b'''<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>New model</title>
        <link href="https://openai.com/model?src=test#tag"/><published>2026-12-23T23:00:00Z</published>
        <content type="html"><![CDATA[<script>untrusted()</script><b>actual</b>]]></content></entry></feed>'''
        row,=review.parse('OpenAI',feed,True,NOW)
        self.assertEqual((row['text'],row['kind'],row['url']),('actual','摘要','https://openai.com/model'))
        self.assertEqual(row['at'],'2026-12-24T07:00:00+08:00')
        self.assertFalse(review.parse('OpenAI',feed.replace(b'openai.com',b'openai.com.fake.net'),True,NOW))
        with self.assertRaises(ValueError):
            review.parse('OpenAI',b'<!DOCTYPE x>'+feed,True,NOW)

    def test_corrupt_archive_kept_and_link_checked(self):
        daily.run()
        path=self.base/'2026/12/24/report.json'
        report=json.loads(path.read_text())
        report['sections'][0]['items'][0]['sources'][0]['url']='https://unrelated.invalid/news'
        path.write_text(json.dumps(report))
        self.assertEqual(daily.index(self.base),([],1))
        with self.assertRaises(ValueError):
            daily.run()
        self.assertEqual(json.loads(path.read_text()),report)
        for key in ('2026-02-30','../../other','20261224',None):
            with self.assertRaises(ValueError):
                self.api('dailyRead',date=key)
        (self.base/'2027').symlink_to(self.root)
        with self.assertRaises(ValueError):
            daily.day_path(self.base,'2027-01-01')

    def test_exclusive_lock(self):
        self.base.mkdir(parents=True)
        lock=daily.claim(self.base)
        try:
            self.assertTrue(daily.running(self.base))
            self.assertEqual(daily.run(),'busy')
            self.assertFalse(self.api('dailyGenerate')['started'])
            self.fetch.assert_not_called()
        finally:
            os.close(lock)
        self.assertFalse(daily.running(self.base))

    def test_schedule_and_catch_up(self):
        self.assertEqual(daily.run(automatic=True),'waiting')
        with self.assertRaises(ValueError):
            self.api('dailySchedule',practice=True,enabled=True,time='08:00')
        with self.assertRaises(ValueError):
            schedule.configure(True,'25:00')
        with self.assertRaises(ValueError):
            schedule.configure(True,'08:00')
        self.assertFalse(schedule.settings()['enabled'])
        self.assertFalse(schedule.AGENT.exists())
        schedule.ctl.return_value=True
        self.assertTrue(schedule.configure(True,'08:00')['registered'])
        spec=plistlib.loads(schedule.AGENT.read_bytes())
        self.assertEqual(spec['ProgramArguments'][-1],'--scheduled')
        self.assertTrue(spec['ProgramArguments'][0].endswith('/Contents/MacOS/Symbio'))
        schedule.execution.return_value=True,2
        self.assertTrue(schedule.status()['failed'])
        schedule.execution.return_value=True,0
        self.assertEqual(spec['StartCalendarInterval']['Hour'],NOW.astimezone().hour)
        self.assertEqual(daily.run(now=NOW-timedelta(minutes=1),automatic=True),'waiting')
        with patch.object(daily,'start') as run:
            daily.tick()
            run.assert_called_once_with(automatic=True)
        self.assertEqual(daily.run(automatic=True),'ready')
        self.assertEqual(daily.attempts(self.base,DAY),1)
        self.assertFalse(schedule.configure(False,'08:00')['enabled'])
        self.assertFalse(schedule.AGENT.exists())

    def test_throttle_and_manual_recovery(self):
        schedule.ctl.return_value=True
        schedule.configure(True,'08:00')
        self.fetch.side_effect=OSError('feed unavailable')
        for n in range(3):
            daily.clock.return_value=NOW+timedelta(minutes=30*n)
            with self.assertRaises(ValueError):
                daily.run(automatic=True)
            self.assertEqual(daily.run(automatic=True),'waiting')
        daily.clock.return_value=NOW+timedelta(hours=2)
        self.assertEqual(daily.run(automatic=True),'limit')
        self.assertEqual(daily.attempts(self.base,'2026-12-25'),0)
        self.llm.assert_not_called()
        self.fetch.side_effect=fixture
        self.assertEqual(daily.run(),'ready')
        self.assertEqual(daily.latest(self.base)['stage'],'ready')



    def choose(self,include=(),exclude=(),mode='any',**kwargs):
        return self.api('dailyKeywords',keywords=dict(include=list(include),exclude=list(exclude),mode=mode),**kwargs)

    def single_story(self):
        self.llm.side_effect=[json.dumps({'events':[[1]]}),
                              json.dumps(dict(json.loads(WRITE),sections=[section('芯片',1)]))]
        def events(name,*args,**kwargs):
            if name!='OpenAI':
                return []
            return [dict(entry(name,1),title='Unrelated title',text='Not in the prompt'),
                    dict(entry(name,2),title='New GPUs',text='Contains an exclusion'),
                    dict(entry(name,3),title='A new architecture',text='New GPU design')]
        self.fetch.side_effect=events

    def test_bilingual_matching_and_exclusions(self):
        kw=daily.topics
        data=self.choose(['大模型','开源模型','算力芯片'],['招聘'])['keywords']
        self.assertEqual(kw.matched(data,'An open-source model trained on 4 GPUs',''),['开源模型','算力芯片'])
        self.assertEqual(kw.matched(data,'新进展','LLM 模型推理配合ＡＩ芯片'),['大模型','算力芯片'])
        self.assertIsNone(kw.matched(data,'AGPUthing',''))
        self.assertIsNone(kw.matched(data,'LLM','招聘'))
        strict=self.choose(['Qwen','DeepSeek','QWEN'],mode='all')
        self.assertIsNone(kw.matched(strict['keywords'],'Qwen4',''))
        self.assertEqual(kw.matched(strict['keywords'],'QWEN4','DeepSeek-V4'),['Qwen','DeepSeek'])
        self.assertEqual(self.choose(['deepseek','Qwen'],mode='all')['scope'],strict['scope'])
        literal=self.choose(['C++'])['keywords']
        self.assertIsNone(kw.matched(literal,'compiler',''))
        self.assertEqual(kw.matched(literal,'C++',''),['C++'])

    def test_invalid_keywords_do_not_silently_reset(self):
        saved=self.choose(['GPU'])
        for bad in ([' '], ['a'*41], ['https://example.com/'], ['a']*13,[None],['<a>']):
            with self.assertRaises(ValueError):
                self.choose(bad)
        with self.assertRaises(ValueError):
            self.choose(['GPU'],['gpu'])
        with self.assertRaises(ValueError):
            self.choose(['GPU'],mode='unknown')
        self.assertEqual(self.api('dailyKeywords'),saved)
        self.assertEqual(self.api('dailyKeywords',practice=True)['scope'],'')
        self.choose(['芯片'],practice=True)
        self.assertEqual(self.api('dailyKeywords'),saved)
        (self.base/'keywords.json').write_text('null')
        self.assertTrue(self.api('dailyState')['pref']['invalid'])
        with self.assertRaises(ValueError):
            daily.run()
        self.llm.assert_not_called()
        self.assertEqual(self.choose()['scope'],'')

    def test_narrow_scope_automatic_single_article_and_preview(self):
        self.single_story()
        saved=self.choose(['算力芯片'],['exclusion'])
        preview=self.api('dailyPreview',keywords=saved['keywords'])
        self.assertEqual(preview['count'],1)
        self.assertEqual(preview['rows'][0]['hits'],['算力芯片'])
        self.llm.assert_not_called()
        schedule.ctl.return_value=True
        schedule.configure(True,'08:00')
        self.assertEqual(daily.run(automatic=True),'ready')
        self.assertEqual(self.llm.call_count,2)
        for call in self.llm.call_args_list:
            prompt=call.args[1]
            self.assertNotIn('Not in the prompt',prompt)
            self.assertNotIn('exclusion',prompt)
            self.assertIn('New GPU design',prompt)
            self.assertIn('算力芯片',prompt)
        result=self.api('dailyRead',date=DAY)
        self.assertEqual(len(result['report']['sections']),1)
        self.assertIn('算力芯片',result['markdown'])
        self.assertNotIn('exclusion',result['markdown'])
        self.assertEqual(daily.run(automatic=True),'exists')

    def test_empty_focus_stops_before_model(self):
        self.single_story()
        self.choose(['NoSuchTopic'])
        with self.assertRaisesRegex(ValueError,'关键词没有匹配'):
            daily.run()
        self.llm.assert_not_called()
        engine.profile.assert_not_called()
        self.assertEqual(daily.index(self.base),([],0))
        self.choose(['GPU'])
        self.llm.side_effect=[json.dumps({'events':[]})]
        with self.assertRaisesRegex(ValueError,'顺带提及'):
            daily.run()
        self.assertEqual(self.llm.call_count,1)
        self.assertEqual(daily.index(self.base),([],0))

    def test_supplement_preserves_original_and_restores(self):
        self.assertEqual(daily.run(),'ready')
        before=self.api('dailyRead',date=DAY)
        pref=self.choose(['算力芯片'],['exclusion'])
        self.single_story()
        self.assertEqual(daily.run(automatic=True),'exists')
        with self.assertRaises(ValueError):
            self.api('dailyGenerate',scope='wrong')
        self.assertEqual(daily.run(),'ready')
        self.assertEqual(daily.run(),'exists')
        self.assertEqual(before,self.api('dailyRead',date=DAY))
        self.assertEqual(len(self.api('dailyState')['entries']),2)
        edition='topic-'+pref['scope']
        added=self.api('dailyRead',date=DAY,edition=edition)
        self.assertEqual(added['report']['candidates'],1)
        for bad in ('../','topic-../../test','topic-not-an-id','topic-all','topic-0123456789abcdef'):
            with self.assertRaises(ValueError):
                self.api('dailyRead',date=DAY,edition=bad)
        _,prior=daily.recent(self.base,NOW.date()+timedelta(days=1),pref['keywords'])
        self.assertEqual(prior,['A new architecture'])
        backup=Path(self.api('backup')['path'])
        restored=restore_backup.restore(backup,self.root/'restored')
        with patch.object(desk,'DATA',restored):
            self.assertEqual(self.api('dailyKeywords'),pref)
            self.assertEqual(self.api('dailyRead',date=DAY,edition=edition),added)
            self.assertEqual(self.api('dailyRead',date=DAY),before)

    def test_focus_limits_feed_cache_and_allows_domestic_custom_terms(self):
        feed='''<rss><channel><item><title>产品发布</title><link>https://ithome.com/new</link>
        <pubDate>Thu, 24 Dec 2026 07:00:00 +0800</pubDate>
        <description>全新 GPU 算力方案</description></item></channel></rss>'''.encode()
        active=self.choose(['GPU'])
        self.assertFalse(review.parse('IT之家',feed,now=NOW))
        rows=review.parse('IT之家',feed,now=NOW,focus=active['keywords'])
        self.assertNotIn('text',rows[0])
        self.assertEqual(rows[0]['hits'],['GPU'])
        self.fetch.return_value=rows
        self.fetch.side_effect=None
        self.assertEqual(self.api('reviewNews',source='IT之家')['rows'],rows)
        self.assertEqual(self.api('reviewNews',source='IT之家',cached=True)['rows'],rows)
        self.choose(['工作流自动化'])
        self.assertFalse(self.api('reviewNews',source='IT之家',cached=True))
        self.fetch.side_effect=OSError('offline')
        self.assertFalse(self.api('reviewNews',source='IT之家')['rows'])
        self.choose()
        self.assertFalse(self.api('reviewNews',source='IT之家',cached=True))


if __name__=='__main__':
    unittest.main()
