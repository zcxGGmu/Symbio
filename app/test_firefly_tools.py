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
