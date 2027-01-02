"""Tool tests use only per-test temporary libraries and offline transports."""
import unittest
import threading
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import desk
import firefly_tools as tools
import test_firefly_team


class Tools(unittest.TestCase):
    setUp=test_firefly_team.Teams.setUp
    call=test_firefly_team.Teams.call
    create=test_firefly_team.Teams.create
    step=test_firefly_team.Teams.step
    refresh=test_firefly_team.Teams.refresh
    finish=test_firefly_team.Teams.finish
    control=test_firefly_team.Teams.control

    def test_team_rechecks_snapshots_without_reopening_sites_or_files(self):
        import firefly_route
        pointers=[]
        for kind,locator in [('file','data.csv · SHA-256'),('web','https://example.org/')]:
            x=dict(kind=kind,title='观测[W97]',text='西海岸潮位记录 [W99]',locator=locator,checked='2027-01-01')
            with patch.object(tools,'execute',return_value=dict(extract=x)):
                result=self.run_tool(self.preview())
            pointers.append(self.run_tool(self.preview('pin',handle=result['handle']))['receipt'])
        with self.assertRaises(ValueError):
            self.create(extracts=pointers*2)
        self.call('knowledgeAdd',scene='review',title='潮位记录',body='西海岸潮位观测')
        row=dict(title='复核',criteria='注明依据',date=firefly_route.today(),output='report')
        spec=dict(self.spec,stages=[row,row],extracts=pointers)
        with patch.object(tools,'execute',side_effect=AssertionError):
            self.assertEqual(self.call('teamRoutePlan',spec=spec)['spec']['extracts'],pointers)
            run=self.finish(self.control(self.create(extracts=pointers,sources=['knowledge'],
                            notes='另查 [F3]', outputs=['report','video','actions']),'start'))
            self.assertEqual(run['phase'],'review')
            for s in ['[K1]','[W1]','[F1]','都提及','2027-01-01']:
                self.assertIn(s,run['steps']['analysis']['text'])
            self.assertNotIn('[W99]',run['steps']['report']['text'])
            self.assertIn('［W97］',run['steps']['video']['text'])
            self.assertIn('［F3］',run['steps']['actions']['text'])
            self.run_tool(self.preview('withdraw',**pointers[0]))
            self.assertNotIn('西海岸',str(self.refresh(run)))
            with self.assertRaises(ValueError):
                self.control(run,'accept',confirmed=True)

    def preview(self,tool='library',**args):
        return self.call('toolPreview',tool=tool,args=args or dict(query='潮线',kinds=['knowledge']))

    def run_tool(self,p,**extra):
        return self.call('toolRun',ticket=p['ticket'],**dict({'confirmed':True},**extra))

    def test_grants_bound_to_preview_and_zone(self):
        self.call('knowledgeAdd',scene='review',title='潮线观测',body='观察湿地')
        p=self.preview()
        self.assertIn('潮线',p['summary'])
        for wrong in (dict(practice=False),dict(confirmed=False),dict(args={'query':'改变'})):
            with self.assertRaises(ValueError):
                self.run_tool(p,**wrong)
        result=self.run_tool(p)
        self.assertIn('观察湿地',str(result))
        with self.assertRaises(ValueError):
            self.run_tool(p)
        catalog=self.call('toolCatalog')
        self.assertNotIn('潮线',str(catalog))
        self.assertNotIn(p['ticket'],str(catalog))
        self.assertEqual(catalog['receipts'][0]['status'],'完成')
        self.assertEqual(self.call('toolCatalog',practice=False)['receipts'],[])

    def file(self,name,body,query='',other=None):
        import hashlib
        p=self.preview('file',name=name,size=len(body),digest=hashlib.sha256(body).hexdigest(),query=query)
        with self.assertRaises(ValueError):
            self.run_tool(p)
        return tools.upload('true',p['ticket'],body if other is None else other)['extract']

    def test_single_file_is_content_bound_and_document_text_is_locatable(self):
        import io, zipfile
        def document(files):
            dest=io.BytesIO()
            with zipfile.ZipFile(dest,'w') as z:
                for name,xml in files.items():
                    z.writestr(name,xml)
            return dest.getvalue()
        with self.assertRaises(ValueError):
            self.file('source.md',b'notes',other=b'other')
        with self.assertRaises(ValueError):
            self.file('../x.txt',b'notes')
        self.assertIn('行 2',self.file('x.md','前言\n潮线观测'.encode(),'潮线')['text'])
        self.assertIn('记录 2',self.file('x.csv',b'col,amount\n"a,b",5','a,b')['text'])
        with self.assertRaises(ValueError):
            self.file('x.xlsx',b'bad')
        xml='<doc xmlns="w"><p><r><t>潮</t><t>线</t></r></p></doc>'
        self.assertIn('段落 1',self.file('笔记.docx',document({'word/document.xml':xml}),'潮线')['text'])
        with self.assertRaises(ValueError):
            self.file('x.docx',document({'word/document.xml':'<!DOCTYPE doc>'+xml}))
        sheet=document({'xl/workbook.xml':'<root xmlns:r="r"><sheet name="明细" r:id="x"/></root>',
            'xl/_rels/workbook.xml.rels':'<r><link Id="x" Target="worksheets/sheet1.xml"/></r>',
            'xl/sharedStrings.xml':'<sst><si><t>潮位</t></si></sst>',
            'xl/worksheets/sheet1.xml':('<r><cols><col min="3" max="28" hidden="1"/></cols>'
                '<row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2"><f>1+2</f><v>3</v></c>'
                '<c r="AA2"><v>隐藏列</v></c><c r="AC2"><v>可见</v></c></row></r>')})
        text=self.file('测量.xlsx',sheet)['text']
        self.assertIn('明细 · 行 2',text)
        self.assertIn('A2 潮位 | B2 3',text)
        self.assertIn('AC2 可见',text)
        self.assertNotIn('隐藏列',text)
        self.assertNotIn('1+2',text)
        with patch('knowledge_pdf.process',return_value=b'{"pages":[{"lines":[["birds"]]}]}'):
            self.assertIn('第 1 页',self.file('x.pdf',b'%PDF-sample')['text'])
        self.assertNotIn('测量.xlsx',str(self.call('toolCatalog')))

    def test_system_tools_are_dry_in_practice_and_single_use_in_desktop(self):
        import firefly_native as native
        from datetime import datetime,timedelta
        when=(datetime.now()+timedelta(days=1)).strftime('%Y-%m-%dT%H:%M')
        with patch.object(native,'MODE','desktop'), patch.object(native,'request',return_value='done') as send:
            for name,args in [('calendar',dict(title='私人标题',when=when,minutes=30)),
                              ('reminder',dict(title='私人标题',when=when)),
                              ('browser',dict(url='https://example.org/news'))]:
                p=self.preview(name,**args)
                self.assertIn('仅作演练',p['summary'])
                self.assertTrue(self.run_tool(p)['simulated'])
            send.assert_not_called()
            with self.assertRaises(ValueError):
                self.preview('calendar',title='bad',when=when,minutes=-1)
            with self.assertRaises(ValueError):
                self.preview('browser',url='file:///private')
            with self.assertRaises(ValueError):
                self.preview('finder',path='/tmp')
            p=self.call('toolPreview',tool='calendar',args=dict(title='私人标题',when=when,minutes=15),practice=False)
            send.assert_not_called()
            self.run_tool(p,practice=False)
            with self.assertRaises(ValueError):
                self.run_tool(p,practice=False)
            self.assertEqual(send.call_count,1)
            self.assertEqual(send.call_args.args[0]['minutes'],15)
            self.assertNotIn('私人标题',str(self.call('toolCatalog',practice=False)))

    def test_control_reply_is_bound_to_request(self):
        import firefly_native as native
        import json,base64
        def respond(line,**kwargs):
            packet=json.loads(base64.b64decode(line.split()[1]))
            with self.assertRaises(ValueError):
                native.prepare_stop()
            native.reply('TOOL_RESULT other done')
            native.reply('TOOL_RESULT '+packet['id']+' cancelled')
        with patch('builtins.print',side_effect=respond):
            self.assertEqual(native.request(dict(tool='reminder')),'cancelled')
        self.assertFalse(native._waiting)
        with patch.object(native,'_closing',False):
            native.prepare_stop()
            with self.assertRaises(ValueError):
                native.request(dict(tool='reminder'))

    def test_public_queries_pin_exact_dates_and_require_a_separate_read(self):
        from voice import research
        url='https://example.org/wetlands'
        with patch.object(research,'run') as remote:
            for key,args in [('page',dict(url='https://localhost/')),('search',dict(query='password=private',range='week'))]:
                with self.assertRaises(ValueError):
                    self.preview(key,**args)
            p=self.preview('search',query='湿地保护',range='today')
            self.assertIn(str(desk.date.today()),p['summary'])
            remote.assert_not_called()
            remote.return_value=dict(rows=[dict(url=url,title='海岸动态')],checked='2027-01-02')
            result=self.run_tool(p)
            self.assertNotIn('handle',result)
            args=remote.call_args.args[0]
            self.assertEqual(args['approvedQuery'],p['summary'])
            with patch.object(research.web,'search') as search, self.assertRaises(ValueError):
                research.search(args,desk.date.today()+research.timedelta(days=1))
            search.assert_not_called()
            article=self.preview('page',url=url)
            self.assertEqual(remote.call_count,1)
            remote.return_value=dict(url=url,title='海岸动态',summary='沿海地区连续开展湿地保护的实验。',checked='2027-01-02')
            result=self.run_tool(article)
            self.assertEqual(result['extract']['locator'],url)
            self.assertNotIn(url,str(self.call('toolCatalog')))
            self.assertEqual(remote.call_count,2)

    def test_cancel_and_expire(self):
        p=self.preview()
        self.call('toolCancel',ticket=p['ticket'])
        with self.assertRaises(ValueError):
            self.run_tool(p)
        p=self.preview()
        with patch.object(tools.time,'monotonic',return_value=tools.time.monotonic()+130):
            with self.assertRaises(ValueError):
                self.run_tool(p)
        self.assertFalse(desk.DATA.exists())

    def test_cancellation_drops_late_results(self):
        p=self.preview()
        entered=threading.Event()
        def held(key,args,cancel):
            entered.set()
            cancel.wait(3)
            return dict(rows=['失效的记录'])
        with patch.object(tools,'execute',side_effect=held),ThreadPoolExecutor(1) as pool:
            future=pool.submit(self.run_tool,p)
            self.assertTrue(entered.wait(2))
            self.call('toolCancel',ticket=p['ticket'])
            with self.assertRaises(ValueError):
                future.result(4)
        self.assertEqual(self.call('toolCatalog')['receipts'][0]['status'],'已取消')

    def test_pins_are_independent_of_sessions_and_can_be_withdrawn(self):
        from restore_backup import restore
        x=dict(kind='web',title='测试资料',text='已核对的本地片段',locator='https://example.org/',checked='2027-01-01')
        with patch.object(tools,'execute',return_value=dict(extract=x)):
            result=self.run_tool(self.preview())
        self.assertNotIn('本地片段',str(self.call('toolCatalog')))
        saved=self.run_tool(self.preview('pin',handle=result['handle']))
        pointer=saved['receipt']
        self.assertEqual(self.call('toolSource',ref=pointer)['text'],x['text'])
        with patch.object(desk.ZONE,'practice',True):
            path=self.root/'test.zip'
            desk._write_backup(desk.root(),path)
        with self.assertRaises(ValueError):
            restore(path,self.root,practice=False)
        folder=restore(path,self.root,practice=True)
        self.assertTrue((folder/tools.GROUP/pointer['id']/'000001.json').exists())
        self.run_tool(self.preview('withdraw',**pointer))
        with self.assertRaises(ValueError):
            self.call('toolSource',ref=pointer)
        self.assertEqual(self.call('toolCatalog')['sources'],[])
