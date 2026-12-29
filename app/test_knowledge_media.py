"""Media imports, review boundaries and replay against offline fixtures."""
import json
import time
from unittest.mock import patch

import desk
import knowledge as lib
import knowledge_media as media
from test_knowledge import Store


SRT="""1
00:00:00,000 --> 00:00:02,800
先收集材料

2
00:01:05,250 --> 00:01:08,000
回到原片
核实内容
"""


class Media(Store):
    def setUp(self):
        super().setUp()
        self.p=desk.DATA.parent/'private name.mp4'
        self.p.write_bytes(b'video bytes')
        self.d=dict(folder='个人 Agent / 工作台',path=str(self.p),subtitles=SRT)
        self.addCleanup(media.GRANTS.clear)
        self.addCleanup(media.JOBS.clear)

    def video(self):
        with patch.object(media,'inspect_video',return_value=(self.p,72)),patch.object(media,'speech') as asr:
            row=media.ingest(self.d,lambda _:None)
            asr.assert_not_called()
        return row

    def task(self,op,**data):
        task=self.call('Media'+op,**data)
        for _ in range(100):
            state=self.call('MediaStatus')
            self.assertEqual(state['id'],task['id'])
            if not state['running']:break
            time.sleep(.01)
        self.assertFalse(state['running'])
        self.call('MediaDone',job=task['id'])
        return state

    def test_srt_vtt_and_frame_timing(self):
        vtt='WEBVTT\r\n\r\n00:02.030 --> 00:04.470 align:left\r\n<b>试验</b>'
        self.assertEqual(media.subtitles(vtt),[[2.03,4.47,'试验']])
        with self.assertRaises(ValueError):media.subtitles('普通文本')
        cues=media.subtitles(SRT)
        with self.assertRaises(ValueError):media.timeline(cues,[],30)
        samples=[dict(at=8.15,lines=['测试画面','API key secret','https://example.org'])]
        text,spans=media.timeline(cues,samples,72,True)
        self.assertEqual(text.split('\n\n'),['字幕｜先收集材料','画面识字｜测试画面','字幕｜回到原片 核实内容'])
        self.assertEqual(spans,[[0,2.8],[8.15,8.15],[65.25,68]])
        self.assertEqual(media.timestamp(3985.1),'01:06:25')

    def test_approval_rev_scope_and_citations(self):
        row=self.video()
        ref=dict(id=row['id'],rev=row['rev'],focus='这个工作流怎么用？',include='2')
        route=dict(info=dict(model='test'))
        def generate(route,prompt,**kw):
            self.assertNotIn('先收集材料',prompt)
            self.assertNotIn(str(self.p),prompt)
            self.assertIn('[1:s2] 00:01:05',prompt)
            return '# 笔记\n\n证据 [1:s2]'
        with patch.object(media.engine,'scoped_profile',return_value=(route,'role')),patch.object(media.engine,'run',side_effect=generate) as run:
            plan=self.call('MediaPreview',**ref)
            run.assert_not_called()
            bad=self.task('Generate',**dict(ref,include='1'),ticket=plan['ticket'])
            self.assertIn('error',bad)
            run.assert_not_called()
            plan=self.call('MediaPreview',**ref)
            state=self.task('Generate',**ref,ticket=plan['ticket'])
            self.assertIn('result',state,state)
            self.assertEqual(state['result']['body'],'证据 [1:s2]')
            self.assertEqual(state['result']['title'],'笔记')
        for text in ('伪造 [1:s3]','未发送 [1:s1]','无定位 [1]','正文'):
            with self.assertRaises(ValueError):self.call('MediaSave',**ref,body=text,title='笔记')
        saved=self.call('MediaSave',**ref,title='笔记',body=state['result']['body'])
        snap=lib.version(lib.read(saved['id']))
        self.assertEqual(snap['anchors']['1:s2'],dict(seconds=65.25,unit=2,label='00:01:05',excerpt='字幕｜回到原片 核实内容'))
        self.assertEqual(snap['sources'][0]['id'],row['id'])
        self.call('Update',id=row['id'],rev=row['rev'],patch=dict(state='已撤回'))
        with self.assertRaises(ValueError):self.call('MediaSave',**ref,title='笔记',body='[1:s2]')

    def test_replay_and_reconnect_without_copying_or_rerunning(self):
        row=self.video()
        self.assertNotIn(self.p.name,json.dumps(row))
        self.assertEqual(row['rev'],self.video()['rev'])
        ref=dict(id=row['id'],version=1,unit=2)
        view=self.call('MediaPlay',**ref)
        self.assertEqual(view['seconds'],65.25)
        token=view['url'].split('/')[-1]
        self.assertEqual(media.stream(token),self.p)
        with self.assertRaises(ValueError):self.call('MediaPlay',**dict(ref,unit=0))
        with self.assertRaises(ValueError):self.call('MediaPlay',practice=True,**ref)
        moved=self.p.rename(self.p.with_name('moved.mp4'))
        with self.assertRaises(ValueError):media.stream(token)
        with patch.object(media,'inspect_video',return_value=(moved,72)),patch.object(media,'speech') as asr:
            same=media.ingest(dict(self.d,path=str(moved),subtitles=''),lambda _:None)
            asr.assert_not_called()
        self.assertEqual(same['id'],row['id'])
        self.assertEqual(media.stream(token),moved)
        moved.write_bytes(b'replaced')
        with self.assertRaises(ValueError):media.stream(token)

    def test_versions_never_retarget_old_citations(self):
        row=self.video()
        self.d['subtitles']=SRT.replace('01:05','01:06')
        updated=self.video()
        self.assertEqual(updated['pending'],2)
        self.assertEqual(updated['version'],1)
        for version,t in ((1,65.25),(2,66.25)):
            self.assertEqual(self.call('MediaPlay',id=row['id'],version=version,unit=2)['seconds'],t)
        self.call('Update',id=row['id'],rev=updated['rev'],patch=dict(state='已撤回'))
        with self.assertRaises(ValueError):self.call('MediaPlay',id=row['id'],version=1,unit=1)

    def test_public_blog_to_paragraph_report(self):
        url='https://example.org/blog'
        data='<title>我的博客</title><article><p>'+('材料收集与时间定位。'*16)+'</p><p>'+('逐条核实判断与实验。'*17)+'</p></article>'
        with patch.object(media.web,'request',return_value=(data.encode(),'text/html',url)):
            first=self.task('Import',url=url,folder='研读')['result']
            second=self.task('Import',url=url,folder='研读')['result']
        self.assertEqual(first,second)
        row=lib.read(first['id'])
        self.assertEqual(lib.version(row)['origin']['reader'],'HTML')
        sel=dict(id=row['id'],rev=row['rev'],start=1,end=2)
        with patch.object(media.engine,'generate',return_value='## 阅读\n\n判断 [1:s2]'):
            body=self.task('Generate',**sel)['result']['body']
        article=self.call('MediaSave',**sel,body=body,title='博客研读')
        anchor=lib.version(lib.read(article['id']))['anchors']['1:s2']
        self.assertEqual(anchor['label'],'第 2 段')
        self.assertNotIn('seconds',anchor)
        self.assertIn('error',self.task('Import',url='file:///tmp/post.html',folder='研读'))

    def test_noncontiguous_selection(self):
        self.assertEqual(media.selected(dict(include='1,3-5，7'),8),[1,3,4,5,7])
        for include in ('1.2','12','5-1','0','1-99999999'):
            with self.assertRaises(ValueError):media.selected(dict(include=include),8)
