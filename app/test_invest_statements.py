from datetime import datetime, timedelta
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import invest_disclosure as feed
import invest_store as store
from investment import statements as st

NOW = datetime(2026,5,19,18,tzinfo=store.CN)
A, H = '600519.SH','00700.HK'


def call(op='investStatements',**kw):
    return desk.action(dict(dict(op=op,scene='invest',practice=False,code=A),**kw))


def mainland(years=(2025,2024,2023)):
    data = [[],[],[]]
    for year in years:
        head = dict(SECUCODE=A,ORG_TYPE='通用',CURRENCY='CNY',REPORT_TYPE='年报',
                    REPORT_DATE=f'{year}-12-31',NOTICE_DATE=f'{year+1}-04-02')
        new = year==2025
        data[0].append(dict(head,OPERATE_INCOME=1100 if new else 1000,OPERATE_COST=600,
                            NETPROFIT=180 if new else 130,PARENT_NETPROFIT=150 if new else 120,
                            DEDUCT_PARENT_NETPROFIT=110))
        data[1].append(dict(head,TOTAL_ASSETS=1400,TOTAL_LIABILITIES=720,TOTAL_PARENT_EQUITY=550,
                            ACCOUNTS_RECE=230 if new else 130,INVENTORY=210 if new else 120))
        data[2].append(dict(head,NETCASH_OPERATE=82 if new else 145,CONSTRUCT_LONG_ASSET=115))
    return data


def hongkong(unit='CNY'):
    base = dict(SECUCODE=H,ORG_TYPE='004',REPORT_TYPE='年报',ACCOUNT_STANDARD='国际会计准则',
                START_DATE='2024-04-01',REPORT_DATE='2025-03-31',CURRENCY_CODE=unit,FISCAL_YEAR='03-31')
    return [[dict(base,ITEM_NAME='营运收入',STD_ITEM_CODE='1',AMOUNT=345),
             dict(base,ITEM_NAME='营业额',STD_ITEM_CODE='2',AMOUNT=300)],
            [dict(base,ITEM_NAME='总资产',STD_ITEM_CODE='3',AMOUNT=400)],
            [dict(base,STD_ITEM_NAME='经营业务现金净额',STD_ITEM_CODE='003999',AMOUNT=-30)]]


class Local(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        for p in [patch.object(desk,'DATA',Path(t.name)),patch.object(store,'clock',return_value=NOW),
                  patch.object(store,'fetch',side_effect=AssertionError('unexpected network'))]:
            p.start()
            self.addCleanup(p.stop)
        with store.connect() as db:
            for code in [A,H]:
                db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',
                           (code,'测试','CNY' if code==A else 'HKD','stock','样本',NOW.isoformat()))

    def ingest(self,tables=None,code=A):
        with patch.object(feed,'reports',side_effect=tables or mainland()):
            st.sync(code)


class Statements(Local):
    def test_full_request_scope_and_currency(self):
        with patch.object(feed,'reports',side_effect=hongkong()),patch.object(st.sources,'reserve'):
            packet = call('investStatementSync',code=H)
        x = packet['periods'][0]
        self.assertEqual((x['start'],x['unit'],x['values']),('2024-04-01','CNY',dict(sales=345,assets=400,cfo=-30)))
        self.assertEqual(x['ids']['cfo'],'003999')
        self.assertTrue(packet['fields']['assets']['instant'])
        self.assertFalse(packet['fields']['sales']['instant'])
        for args in [dict(practice=True),dict(scene='read'),dict(code='600519.SZ'),dict(practice=0)]:
            with self.assertRaises(ValueError):
                call(**args)

    def test_security_profile_and_corrected_currency(self):
        self.ingest(hongkong('HKD'),H)
        self.ingest(hongkong(),H)
        self.ingest()
        same=dict(name='同名',library=[dict(code=A,title='2025年年度报告',date='2025-04-01')],filings=[])
        with store.connect() as db:
            x=st.profile(db,dict(same,code=H))
            self.assertEqual((x['code'],x['previousUnit'],x['unit'],x['fiscal']),(H,'HKD','CNY','03-31'))
            self.assertNotIn('publication',x)
            y=st.profile(db,dict(same,code=A))
            self.assertEqual(y['fiscal'],'12-31')
            self.assertNotEqual(x['version'],y['version'])
        self.assertTrue(st.comparable(dict(x,issuer='A'),dict(x,issuer='B')))

    def test_converted_flow_omitted_and_conflicts(self):
        rows = hongkong('HKD')
        rows[1][0]['ACCOUNT_STANDARD']='香港会计准则'
        self.ingest(rows,H)
        x = call(code=H)['periods'][0]
        self.assertEqual(x['values'],dict(sales=345))
        self.assertEqual(len(x['gaps']),2)
        for key,value in [('CURRENCY_CODE','USD'),('FISCAL_YEAR','06-30')]:
            rows = hongkong()
            rows[1][0][key]=value
            with self.assertRaises(ValueError):
                self.ingest(rows,H)

    def test_revision_cutoff_and_backup(self):
        self.ingest()
        self.ingest()
        first = call()['periods'][0]
        self.assertEqual(first['revision'],1)
        rows = mainland()
        rows[0][0]['OPERATE_INCOME']=0
        with patch.object(store,'clock',return_value=NOW+timedelta(minutes=1)):
            self.ingest(rows)
        current = call()['periods']
        self.assertEqual(current[0]['revision'],2)
        self.assertIn('重述',st.comparable(*current[:2]))
        self.assertEqual(current[0]['earlier'][0]['version'],first['version'])
        with store.connect() as db:
            self.assertEqual(st.history(db,A,NOW)[0]['version'],first['version'])
            self.assertFalse(st.history(db,A,NOW-timedelta(seconds=1)))
        raw = store.archive(desk.root())
        dest = desk.DATA/'copy'
        store.restore(dest,raw)
        with store.connect(dest) as db:
            self.assertEqual(st.history(db,A)[0]['values']['sales'],0)
        data = json.loads(raw)
        data['notes'][0][-1]=data['notes'][0][-1].replace('1100','999')
        with self.assertRaises(ValueError):
            store.restore(desk.DATA/'bad',json.dumps(data))

    def test_failed_batches_never_mix(self):
        self.ingest()
        before = call()
        for value in [None,True,float('nan'),float('inf'),'1']:
            rows = mainland()
            rows[0][0]['OPERATE_INCOME']=value
            rows[0][1]['NETPROFIT']=1
            with self.assertRaises(ValueError):
                self.ingest(rows)
        with self.assertRaises(ValueError):
            self.ingest([[],[],[]])
        self.assertEqual(before,call())

    def test_comparability(self):
        self.ingest()
        a,b = call()['periods'][:2]
        self.assertEqual(st.comparable(a,b),'')
        for k,v in [('unit','USD'),('start','2024-02-01'),('fiscal','03-31'),('report','中报')]:
            self.assertTrue(st.comparable(a,dict(b,**{k:v})))
        for n in [-3,0,None]:
            self.assertIsNone(st.growth(10,n)[0])
        self.assertEqual(st.growth(-5,10),(-150,''))

    def test_locate_rejects_ambiguous_and_reuses_validated_catalogue(self):
        self.ingest()
        x = call()['periods'][0]
        url = 'https://data.eastmoney.com/notices/detail/600519/AN123.html'
        listing = ('cn-AN123',datetime(2026,4,2,23,59),'样本2025年年度报告',url,'公开来源')
        for title in ['2024年年度报告','2025年年度报告摘要','2025年度内部控制报告']:
            self.assertFalse(st.matches(x,title,'2026-04-02'))
        self.assertTrue(st.matches(x,'2025 年報','2026-04-02'))
        with patch.object(feed,'notices',return_value=[listing,listing]),self.assertRaises(ValueError):
            st.locate(x)
        with patch.object(feed,'notices',return_value=[listing]):
            self.assertEqual(st.locate(x)['uid'],'cn-AN123')
        self.assertIn('H2_AN123_1.pdf',call()['periods'][0]['listing']['url'])
        with patch.object(st.filings,'collect') as collect:
            call('investStatementLocate',version=x['version'])
            collect.assert_called_once_with(A,'cn-AN123')
        with self.assertRaises(ValueError):
            call('investStatementLocate',version='bad')

    def test_missing_display_time(self):
        row = dict(codes=[dict(stock_code=A[:6])],art_code='AN123',display_time='',
                   notice_date='2026-04-02 00:00:00',title='2025年年度报告')
        with patch.object(store,'fetch',return_value={'data':{'list':[row]}}):
            self.assertEqual(feed.announcements(A,NOW)['cn-AN123']['time'],'23:59')

    def test_hk_results_require_exact_period(self):
        x = dict(code=H,term='2024-12-31',report='年报')
        title = '截至二零二四年十二月三十一日止年度全年業績公佈'
        self.assertTrue(st.results(x,title,'2025-03-19'))
        self.assertFalse(st.results(x,title+'之補充公告','2025-03-19'))
        self.assertFalse(st.results(dict(x,term='2024-06-30'),title,'2024-08-01'))
        self.assertFalse(st.matches(x,title,'2025-03-19'))
