from datetime import datetime
import json
import unittest
from unittest.mock import patch

import desk
from investment import sources as s
import test_invest_store as fixture
from test_invest_store import NOW, tx


def quote(code='600519',hk=False):
    f=['']*80
    f[1:7]=['测试',code,'11','10','10','201.0']
    f[30]='2026/05/19 15:20:00' if hk else '20260519145500'
    f[33:35]=['12','9']
    f[75]='HKD' if hk else 'CNY'
    return f


class Markets(unittest.TestCase):
    def setUp(self):
        fixture.InvestmentStore.setUp(self)
        with patch.object(s.store,'fetch',return_value=tx()):
            s.store.refresh('600519.SH')
        limiter=patch.object(s,'_last',{})
        limiter.start()
        self.addCleanup(limiter.stop)

    def test_unit_and_field_validation(self):
        a=s.parse_quote('600519.SH',s.TX,quote(),NOW)
        self.assertEqual((a['volume'],a['approx'],a['change']),(20100,True,10))
        h=s.parse_quote('00700.HK',s.TX,quote('00700',True),NOW)
        self.assertEqual((h['volume'],h['currency']),(201,'HKD'))
        for i,v in [(2,'000001'),(3,'nan'),(3,'14'),(6,'-1'),(30,'20260603122200')]:
            bad=quote()
            bad[i]=v
            with self.assertRaises(ValueError):
                s.parse_quote('600519.SH',s.TX,bad,NOW)
        hk='TENCENT,测试,10,9,11,8,10,1,11,9,10,2200,220,0,0,0,0,2026/05/19,12:08'
        self.assertEqual(s.parse_quote('00700.HK',s.SINA,hk.split(','),NOW)['volume'],220)

    def test_authorization_throttle_and_fallback(self):
        args=dict(op='investQuotes',codes=['600519.SH'],practice=False,scene='invest')
        f=['0']*33
        f[:6]=['测试','10','10','11','12','9']
        f[8]='20055'
        f[30:32]=['2026-05-19','15:00:00']
        with patch.object(s,'fetch',side_effect=['','var hq_str_sh600519="'+','.join(f)+'";']) as fetch:
            for bad in [dict(practice=True),dict(scene='read'),dict(codes=['00700.HK']),dict(codes=['600519.SH']*2)]:
                with self.assertRaises(ValueError):
                    desk.action(dict(args,**bad))
            fetch.assert_not_called()
            result=desk.action(args)
            self.assertEqual(result['items'][0]['source'],s.SINA)
            self.assertEqual(result['items'][0]['volume'],20055)
            with self.assertRaisesRegex(ValueError,'频繁'):
                desk.action(args)
            self.assertEqual(fetch.call_count,2)

    def test_single_batch_until_both_sources_finish(self):
        args=dict(op='investQuotes',codes=['600519.SH'],practice=False,scene='invest')

        def in_flight(*_):
            s._last.clear()  # A slow request has already outlived its rate limit.
            with self.assertRaisesRegex(ValueError,'正在刷新'):
                desk.action(args)
            s.reserve((True,'CN'),5)
            s.reserve((False,'HK'),5)
            raise TimeoutError()

        with patch.object(s,'quote_batch',side_effect=in_flight) as batch:
            self.assertEqual(desk.action(args)['missing'],args['codes'])
            self.assertEqual(batch.call_count,2)
        with patch.object(s,'quote_batch',return_value={}):
            self.assertEqual(desk.action(args)['items'],[])
        self.assertFalse(s._running)

    def test_partial_batch_and_late_response(self):
        raw='v_sh600519="'+'~'.join(quote())+'";\nv_sh601000="'+'~'.join(quote('601000'))+'";'
        with patch.object(s,'fetch',return_value=raw):
            self.assertEqual(list(s.quote_batch(['600519.SH'],s.TX,NOW)),['600519.SH'])
        old=quote()
        old[30]='20260518151500'
        with patch.object(s,'fetch',side_effect=['v_sh600519="'+'~'.join(old)+'";',TimeoutError()]):
            result=s.quotes(dict(codes=['600519.SH'],practice=False))
            self.assertEqual(result['missing'],['600519.SH'])
            self.assertEqual(result['reasons']['600519.SH'],'腾讯证券早于日线 · 新浪财经超时')
            self.assertEqual(result['items'],[])

    def test_equity_search_and_backup_source(self):
        row=dict(Code='00700',Name='测试',PinYin='CS',Classify='HK',SecurityTypeName='港股')
        data=dict(QuotationCodeTable=dict(Status=0,Data=[row,row,dict(row,Classify='Fund')]))
        with patch.object(s,'fetch',return_value=json.dumps(data)):
            result=desk.action(dict(op='investDirectory',query='00700.HK',scene='invest',practice=False))
            self.assertEqual([x['code'] for x in result['items']],['00700.HK'])
        with patch.object(s,'fetch',side_effect=[TimeoutError(),r'v_hint="sh~600519~\u7532~J~GP-A^jj~000001~基金~JJ~KJ"']):
            self.assertEqual(s.search(dict(query='600519'))['items'][0]['name'],'甲')

    def test_calendar_and_minute_samples(self):
        when=datetime(2026,12,24,14,tzinfo=s.store.CN)
        self.assertEqual(s.session('HK',when)['label'],'半日市 · 已收盘')
        self.assertTrue(s.session('CN',when)['active'])
        self.assertEqual(s.session('HK',when.replace(day=25))['label'],'休市')
        self.assertFalse(s.session('CN',when.replace(month=10,day=1))['active'])
        self.assertTrue(s.session('HK',when.replace(year=2027))['half'])
        self.assertFalse(s.session('HK',when.replace(year=2028))['active'])
        data=dict(date='20261224',data=['0930 10 15 100','1200 10 200 2000','1300 10 200 2000'])
        raw=dict(code=0,data=dict(hk00700=dict(data=data)))
        with patch.object(s,'fetch',return_value=json.dumps(raw)):
            rows=s.minutes('00700.HK',when)
            self.assertEqual(len(rows),2)
            self.assertEqual(rows[-1]['cumulative'],200)

    def test_minute_bars_temporal_integrity(self):
        def bar(t):
            return ['20260519'+t,'11','12','13','10','20']
        now=NOW.replace(hour=13,minute=3,second=45)
        raw=[bar(t) for t in ('1303','0930','1302','1300','1201','1130','1301','1301','0931')]
        rows=s.minute_rows('600519.SH',s.TX,raw,now)
        self.assertEqual([r['at'][11:16] for r in rows],['09:31','11:30','13:01','13:02'])
        self.assertEqual(rows[0]['volume'],2000)
        with self.assertRaisesRegex(ValueError,'冲突'):
            s.minute_rows('600519.SH',s.TX,raw+[bar('0931')[:5]+['21']],now)
        with self.assertRaises(ValueError):
            s.minute_rows('600519.SH',s.TX,[bar('1304')],now)
        self.assertEqual(s.minute_rows('688981.SH',s.TX,raw,now)[0]['volume'],20)
        self.assertEqual(s.parse_quote('688981.SH',s.TX,quote('688981'),NOW)['volume'],201)
        self.assertEqual(s.store.parse('688981.SH',s.TX,tx('sh688981'),NOW)[1][-1][-1],355)

    def test_scoped_minutes_fallback_and_csv(self):
        args=dict(op='investMinutes',scene='invest',code='600519.SH',kind='bars',practice=False)
        fake=dict(rc=0,data=dict(code='600519',market=1,trends=['2026-05-19 09:31,10,11,12,9,20,200,10']))
        before=s.store.archive(desk.root())
        with patch.object(s,'fetch',side_effect=[TimeoutError(),json.dumps(fake)]) as fetch:
            for field in [dict(practice=True),dict(code='000001.SZ'),dict(kind='other')]:
                with self.assertRaises(ValueError):
                    desk.action(dict(args,**field))
            fetch.assert_not_called()
            result=desk.action(args)
            self.assertEqual((result['source'],result['rows'][0]['volume']),(s.EM,2000))
            csv='code,time,open,high,low,close,volume\n600519.SH,2026-05-19 09:31,10,12,9,11,20'
            self.assertEqual(desk.action(dict(args,csv=csv))['rows'][0]['volume'],20)
            with self.assertRaises(ValueError):
                desk.action(dict(args,csv=csv.replace('600519','600518')))
            self.assertEqual(fetch.call_count,2)
        self.assertEqual(s.store.archive(desk.root()),before)
