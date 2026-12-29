"""Incremental edits must keep old evidence playable and remain safe to repeat."""
import json
from unittest.mock import patch

import desk
import knowledge as lib
import knowledge_increment as inc
import knowledge_media as media
from test_knowledge import Store


class Increment(Store):
    def setUp(self):
        super().setUp()
        self.addCleanup(media.GRANTS.clear)
        self.first=self.video('first',['原片中的例子'])
        self.second=self.video('second',['另一个场景','原片中的例子','另一个场景','独立的新事实'])
        result=self.call('MediaSave',**self.ptr(self.first),title='旧专题',body='第一个判断 [1:s1]\n\n保留本段')
        self.old=lib.read(result['id'])
        self.req=dict(target=self.ptr(self.old),source=self.ptr(self.second))
        self.add=dict(kind='补充',paragraph=1,text='对照两场 [1:s1] [2:s1]',reason='新证据')

    def ptr(self,r):
        return dict(id=r['id'],rev=r['rev'])

    def video(self,title,texts):
        p=desk.DATA.parent/(title+'.mp4')
        p.write_bytes(title.encode())
        cues=[[4035+20*i,4040+20*i,t] for i,t in enumerate(texts)]
        return media.store(dict(folder='工作台',title=title),p,5000,media.digest(p),media.fingerprint(p),cues,[])

    def plan(self,**override):
        with patch.object(inc.engine,'preview',return_value=dict(ticket='only-for-tests')):
            return self.call('MediaIncrementPreview',**dict(self.req,**override))

    def save(self,p,changes,**override):
        return self.call('MediaIncrementSave',**dict(self.req,signature=p['signature'],changes=changes,**override))

    def test_two_sources_same_time_and_no_repeat(self):
        p=self.plan()
        self.assertEqual(p['remaining'],2)
        self.assertEqual(p['excluded'],{'文字重复或为空':2})
        self.assertNotIn('[2:s2]',p['prompt'])
        self.assertNotIn('[2:s3]',p['prompt'])
        self.assertNotIn(str(desk.DATA.parent),p['prompt'])
        saved=self.save(p,[self.add],title='新版',skipped=[dict(marker='[2:s4]',paragraph=2,reason='证据不足')])
        self.assertEqual(saved['id'],self.old['id'])
        row=lib.read(saved['id'])
        self.assertEqual(row['version'],2)
        self.assertEqual(row['versions'][0],lib.version(self.old))
        doc=lib.version(row)
        self.assertEqual(doc['body'],'第一个判断 [1:s1]\n\n对照两场 [1:s1] [2:s1]\n\n保留本段')
        self.assertEqual(doc['increment']['base'],1)
        self.assertEqual(len(doc['increment']['skipped']),1)
        for n,name in enumerate(('first','second'),1):
            ref=doc['sources'][n-1]
            mark=doc['anchors'][f'{n}:s1']
            play=self.call('MediaPlay',id=ref['id'],version=ref['version'],unit=mark['unit'])
            self.assertEqual(play['seconds'],4035)
            self.assertEqual(media.stream(play['url'].split('/')[-1]).stem,name)
        self.req['target']=self.ptr(row)
        none=self.plan()
        self.assertEqual(none['remaining'],0)
        self.assertNotIn('ticket',none)
        self.assertNotIn('prompt',none)
        self.assertEqual(lib.read(row['id']),row)
        self.assertEqual(self.plan(revisit=True)['remaining'],1)
        with self.assertRaises(ValueError):self.save(p,[self.add])

    def test_validating_revisions_ranges_and_exact_anchors(self):
        p=self.plan(include='1')
        for edit in [dict(text='只用旧证据 [1:s1]'),dict(text='未读 [2:s4]'),dict(text='冒用 [2:s1] [1:s2]'),
                     dict(text='保留本段 [2:s1]'),dict(text='第一个判断 [2:s1]'),
                     dict(text='修正却漏掉旧证据 [2:s1]',kind='修正'),dict(paragraph=3),dict(kind='删除')]:
            with self.assertRaises(ValueError):self.save(p,[dict(self.add,**edit)],include='1')
        with self.assertRaises(ValueError):self.save(p,[],include='1')
        with self.assertRaises(ValueError):self.save(p,[self.add],include='1,4')
        self.assertEqual(lib.read(self.old['id']),self.old)
        self.call('Update',**self.ptr(self.first),patch={'state':'已撤回'})
        with self.assertRaises(ValueError):self.save(p,[self.add],include='1')

    def test_more_segments_then_blog_preserves_series_and_indices(self):
        with lib.writing():
            self.old['topicSeries']='Agent 架构'
            lib.commit(self.old)
        self.req['target']=self.ptr(self.old)
        self.save(self.plan(include='1'),[dict(self.add,kind='修正')],include='1')
        self.req['target']=self.ptr(lib.read(self.old['id']))
        later=self.plan(include='4')
        self.assertEqual(later['index'],2)
        self.save(later,[dict(self.add,text='补读 [2:s4]')],include='4')
        post='<title>blog</title><article><p>'+('旧方法。'*55)+'</p><p>'+('新增博客证据。'*25)+'</p></article>'
        with patch.object(media.web,'request',return_value=(post.encode(),'text/html','https://example.org/post')):
            blog=media.ingest(dict(url='https://example.org/post',folder='博客'),lambda s:None)
        self.req=dict(target=self.ptr(lib.read(self.old['id'])),source=self.ptr(blog),include='2')
        p=self.plan()
        self.assertNotIn('旧方法',p['prompt'])
        self.assertEqual(p['index'],3)
        saved=self.save(p,[dict(self.add,text='对比博客 [3:s2]')])
        self.assertEqual(saved['version'],4)
        row=lib.read(saved['id'])
        self.assertEqual(row['topicSeries'],'Agent 架构')
        snap=lib.version(row)
        self.assertEqual(snap['anchors']['3:s2']['label'],'第 2 段')
        self.assertEqual(snap['anchors']['2:s1']['label'],'01:07:15')
        self.assertEqual(snap['anchors']['1:s1']['label'],'01:07:15')
        self.assertNotIn('increment',next(r for r in lib.listing({})['rows'] if r['id']==saved['id']))

    def test_model_can_decline_and_bad_patch_never_changes_article(self):
        p=self.plan()
        for data in [dict(changes=[],skipped=[dict(marker='[2:s1]',paragraph=1,reason='重复')]),
                     dict(changes=[self.add]),dict(changes=[dict(self.add,text='未知 [2:s8]')])]:
            with patch.object(inc.engine,'generate',return_value=json.dumps(data)):
                args=dict(self.req,ticket=p['ticket'],signature=p['signature'])
                if 's8' in str(data):
                    with self.assertRaises(ValueError):inc.generate(args,lambda s:None)
                else:
                    result=inc.generate(args,lambda s:None)
                    self.assertEqual(result['changes'],data['changes'])
        self.assertEqual(lib.read(self.old['id']),self.old)
