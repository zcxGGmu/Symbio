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


if __name__=='__main__':
    unittest.main()
