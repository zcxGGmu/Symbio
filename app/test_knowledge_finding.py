"""Offline tests for scoped search, suggestions and subsequent approvals."""
import threading
from unittest.mock import patch

from ai_providers import knowledge as provider
import knowledge as lib
import knowledge_session as sessions
from test_knowledge_session import SessionBase


class Finding(SessionBase):
    def tool(self,**selection):
        event=threading.Event()
        self.addCleanup(event.set)
        tool=provider.KnowledgeTool(provider.scope(selection)[0],event)
        return lambda op,**kw:tool(dict(action=op,plan='仅看本地已有资料',**kw))

    def test_search_filters_and_exact_offsets_are_not_read_approvals(self):
        with patch.object(lib,'now',return_value='2026-02-09T00:00:00+08:00'):
            row=self.call('Add',title='智能体研究',url='https://lab.example.org/a',subject='研究',
                          kind='论文',author='实验室',body='ﬃ'*100+'Ａgent Memory 的局限')
        self.call('Add',title='智能体',subject='研究',kind='论文',body='只命中标题')
        params=dict(query='智能体，agent memory',kind='论文')
        with patch('knowledge_web.search',side_effect=AssertionError('必须只查本机')):
            result=self.direct('find',**params)
        self.assertEqual(result['total'],2)
        hit=result['items'][0]
        self.assertEqual(hit['id'],row['id'])
        self.assertEqual(hit['matched'],{'智能体':['标题'],'agent memory':['正文']})
        quote=hit['excerpt']
        self.assertIn('Ａgent Memory',quote['text'])
        self.assertTrue(lib.version(row)['body'][quote['offset']:].startswith(quote['text']))
        for name in ['实验室','example.org']:
            found=self.direct('find',**params,source=name,since='2026-02-09',until='2026-02-09')
            self.assertEqual(found['items'],[hit])
        self.assertEqual(self.direct('find',source='ample.org')['total'],0)
        self.assertEqual(self.direct('find',**params,until='2026-02-08')['total'],0)
        self.assertFalse(self.c.read)
        args=dict(folder='研究',ids=[row['id']],body='新摘要 [1]',title='报告')
        with self.assertRaises(ValueError):
            self.c.prepare(self.sid,dict(action='report',plan='未读',**args))
        self.direct('read',folder='研究',ids=[hit['id']])
        report=self.decide(self.propose('report',**args))
        self.assertEqual(self.direct('find',query='新摘要')['items'][0]['id'],report['id'])
        self.update(row,state='已撤回')
        result=self.direct('find',query='新摘要')
        self.assertEqual((result['total'],result['skippedInvalid']),(0,1))

    def test_search_pdf_and_web_positions(self):
        for unit,sep,origin in [('p2','\f',dict(pages=2)), ('s2','\n\n',dict(reader='HTML'))]:
            row=lib.capture(dict(url='https://example.org/'+unit,title='手册',subject='观察',
                body='开篇'+sep+'潮位变化',coverage='PDF 全文' if unit=='p2' else '网页正文',
                origin=origin),original=True)
            hit=self.direct('find',query='潮位',ids=[row['id']])['items'][0]
            self.assertEqual(hit['excerpt']['unit'],unit)
            self.assertEqual(hit['excerpt']['text'],'潮位变化')

    def test_classify_checks_other_rows_without_counting_aliases_or_writing(self):
        self.call('Folder',path='研究/机器人')
        row=self.call('Add',subject='研究',title='机器人控制',body='本周 测试',url='https://example.org/a')
        self.call('Add',subject='研究/其他',title='同一篇',body='本周 测试',url='https://example.org/a')
        second=self.call('Add',subject='研究',title='不同标题',body='本周\n测试',url='https://example.org/b')
        third=self.call('Add',subject='研究',title='机器人控制',body='并非同篇')
        self.call('Add',subject='其他',title='机器人控制',body='不在选择范围')
        before=self.call('List')
        dsh=self.direct('classify',folder='研究',ids=[row['id']])
        codex=self.tool(folder='研究')
        self.assertEqual(codex('classify',folder='研究',ids=[row['id']]),dsh)
        item=dsh['items'][0]
        self.assertEqual(item['duplicateCandidates'],2)
        matches={m['id']:m['reason'] for m in item['possibleDuplicates']}
        self.assertIn('正文一致',matches[second['id']])
        self.assertIn('同名',matches[third['id']])
        self.assertEqual(item['suggestedFolders'],[dict(folder='研究 / 机器人',reason='标题含目录名')])
        self.assertEqual(self.call('List'),before)
        token=self.propose('link',folder='研究 / 机器人',target=item['id'])
        self.assertEqual(self.call('List'),before)
        self.decide(token)
        self.assertEqual(self.direct('classify',ids=[row['id']])['items'][0]['suggestedFolders'],[])

    def test_codex_never_expands_scope_from_aliases_or_guesses(self):
        main=self.call('Add',title='潮位图',body='地点 A',subject='海岸')
        main=self.call('Add',title='潮位图',body='地点 A',subject='私密/地点')
        private=self.call('Add',title='潮位图',body='地点 B',subject='私密')
        codex=self.tool(folder='海岸')
        single=self.tool(folder='海岸',reading=dict(id=main['id'],version=1,rev=main['rev'],folder='海岸'))
        empty=self.tool(saveTo='私密')
        for op,kw in [('find',dict(query='潮位')),('classify',{})]:
            with patch.object(lib,'listing',side_effect=AssertionError('不能越界扫描')):
                self.assertEqual(empty(op,**kw)['total'],0)
                result=codex(op,**kw)
                self.assertEqual(result['total'],1)
                self.assertNotIn('私密',str(result))
                self.assertNotIn(private['id'],str(result))
                self.assertEqual(single(op,**kw)['items'][0]['folders'],[])
                self.assertIn('error',codex(op,folder='私密',**kw))
                self.assertIn('error',codex(op,ids=[private['id']],**kw))
        self.assertEqual(codex('find',query='私密')['total'],0)
        self.update(main,body='外部修改',title='潮位图',coverage='节选')
        self.assertIn('error',codex('find',query='外部修改'))
        self.assertIn('error',codex('classify'))

    def test_dsh_pinned_scope_skips_private_fields_and_other_versions(self):
        row=self.call('Add',subject='资料/新闻',title='台风',body='旧版本')
        row=self.update(row,notes='私人笔记',tags='私人标签',question='私人问题',
                        title='预报',body='待复核',coverage='节选')
        self.call('Add',subject='其他',title='报警',body='待复核 链接')
        self.call('Add',subject='资料',title='练习',body='待复核 练习',practice=True)
        for state in ('已撤回','已忽略'):
            self.update(self.call('Add',subject='资料',body='待复核 '+state),state=state)
        self.call('Reading',session=self.sid,stamp=1,reading=None,folder='资料')
        self.c.pin(self.sid,'q')
        self.c.context(self.sid,'q')
        self.call('Poll',session=self.sid,folder='其他')
        self.assertEqual(self.direct('find',query='待复核')['total'],1)
        self.assertEqual(self.direct('find',query='私人,旧版本')['total'],0)
        self.assertEqual(self.direct('find',query='待复核',folder='')['total'],2)
        result=self.direct('classify')
        self.assertEqual(result['total'],1)
        self.assertNotIn('私人',str(result))
        self.assertNotIn('旧版本',str(result))

    def test_paging_and_invalid_filters(self):
        self.call('Folder',path='项目')
        ids={self.call('NewMarkdown',parent='项目',title='研究'+str(i))['id'] for i in range(13)}
        for op,kw in [('find',dict(kind='Markdown')),('classify',{})]:
            self.assertIn(op,sessions.PROMPT)
            self.assertIn(op,provider.INSTRUCTIONS)
            a=self.direct(op,**kw)
            self.assertEqual(a['nextSkip'],10)
            b=self.direct(op,**kw,skip=a['nextSkip'])
            self.assertIsNone(b['nextSkip'])
            self.assertEqual({r['id'] for r in a['items']+b['items']},ids)
        for kw in [dict(),dict(ids=[]),dict(kind='未知类型'),dict(query='，'),
                   dict(query='a'*81),dict(query='a',skip=True),dict(url='https://example.org'),
                   dict(since='123456'),dict(since='2026-01-02',until='2026-01-01')]:
            with self.subTest(kw=kw),self.assertRaises(ValueError):
                self.direct('find',**kw)
