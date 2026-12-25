import json
from unittest.mock import patch

import knowledge as lib
import knowledge_evidence as evidence
import knowledge_pdf as pdf
from test_knowledge_session import SessionBase
from test_knowledge_pdf import OUTPUT, RAW, URL


class Evidence(SessionBase):
    def test_page_paragraph_figure_and_replay(self):
        folder='世界模型'
        self.call('Folder',path=folder)
        with patch.object(pdf,'process',return_value=json.dumps(OUTPUT).encode()):
            paper=pdf.extract(RAW,URL)
        with lib.writing():
            a=lib.capture(dict(paper,subject=folder),original=True)['id']
            b=lib.capture(dict(subject=folder,url='https://meta.example.org/research',title='机构',
                          body='第一段\n\n第二段',origin={'reader':'HTML'},coverage='网页正文'),original=True)['id']
        payload=self.direct('read',folder=folder,ids=[a],pages=[2])['items'][0]
        self.assertIn('【p2 · f3】',payload['text'])
        self.assertNotIn('正文',payload['text'])
        self.direct('read',folder=folder,ids=[b])
        data=dict(folder=folder,title='研究',ids=[a,b])
        for mark in ['[1]','[1:p1]','[1:t2]','[1:s1]','[1:f100]','[1:p2] [1:p99]','[1:p2] [1：p7]']:
            with self.assertRaises(ValueError):
                self.c.prepare(self.sid,dict(data,plan='报告',action='report',body=mark+' [2:s2]'))
        token=self.propose('report',body='第一点 [1:p2]\n\n[1:f3]\n\n对照 [2:s2]',**data)
        self.assertEqual(self.c.pending['anchors']['1:f3']['figure']['page'],2)
        report=self.decide(token)
        version=lib.version(lib.read(report['id']))
        self.assertEqual(version['anchors']['2:s2']['excerpt'],'第二段')
        self.assertEqual(len(version['anchors']),3)
        saved=lib.read(report['id'])
        with self.assertRaises(ValueError):
            self.update(saved,body='新位置 [1:p1] [2:s2]',coverage='综合分析',title='改写')
        corrected=self.update(saved,body='校正 [1:p2] [2:s2]',coverage='综合分析',title='改写')
        self.assertEqual(lib.version(corrected)['author'],'本地校订')
        self.assertEqual(set(lib.version(corrected)['anchors']),{'1:p2','2:s2'})
        self.assertIn('1:f3',corrected['versions'][0]['anchors'])
        self.update(lib.read(a),state='已撤回')
        self.assertFalse(lib.version(self.call('Read',id=report['id']))['sources'][0]['current'])

    def test_multi_part_reads_keep_every_read_locator_for_current_version(self):
        folder='具身智能'
        body='\n\n'.join(str(i)+' 测试'*100 for i in range(1,245))
        with lib.writing():
            uid=lib.capture(dict(subject=folder,title='OpenVLA',body=body,
                            origin={'reader':'HTML'},coverage='项目说明'),original=True)['id']
        args=dict(folder=folder,ids=[uid])
        first=self.direct('read',**args)['items'][0]
        second=self.direct('read',offset=first['nextOffset'],**args)['items'][0]
        self.assertIsNotNone(second['nextOffset'])
        self.assertIn('s144',second['locators'])
        self.assertIn('s4',first['locators'])
        self.assertNotIn('s244',self.c.allowed[uid])
        with self.assertRaises(ValueError):
            self.c.prepare(self.sid,dict(args,action='report',plan='测试',title='研究',body='未读 [1:s244]'))
        token=self.propose('report',title='研究',body='对照 [1:s4] 与 [1:s144]',**args)
        self.assertEqual(set(self.c.pending['anchors']),{'1:s4','1:s144'})
        self.call('Decide',session=self.sid,token=token,approve=False)
        self.assertEqual(len(self.call('List')['rows']),1)

    def test_reorder_two_interleaved_numeric_rows(self):
        words=[[.10,.3,'first'],[.31,.3,'80'],[.10,.315,'second'],[.31,.315,'800'],
               [.68,.301,'0%'],[.68,.315,'60%'],[.23,.9,'unrelated']]
        rows=pdf.layout(words,[.2,.5])
        self.assertEqual([l.split() for l in rows.splitlines()],[['first','80','0%'],['second','800','60%']])

    def test_continuation_never_cites_an_unread_unit(self):
        v=dict(body='第一段\n\n第二段\n\n第三段',origin={'reader':'HTML'})
        a=evidence.read(v,0,10,[])
        self.assertEqual(a['locators'],['s1'])
        self.assertTrue(evidence.validate_text(v,a))
        b=evidence.read(v,a['nextOffset'],10,[])
        self.assertEqual(b['locators'],['s2'])
        self.assertEqual(evidence.read(v,b['nextOffset'],10,[])['locators'],['s3'])
        self.assertFalse(evidence.validate_text(v,dict(a,text='捏造')))
