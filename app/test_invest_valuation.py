"""Offline valuation paths. Never contact providers or read a user's data directory."""
from datetime import timedelta
import json
from unittest.mock import patch

import desk
import invest_store as store
from investment import valuation as val
from test_invest_statements import Local,call,mainland,hongkong,A,H,NOW


def quotes(code,*dates,price=15,stamp=NOW):
    with store.connect() as db:
        store.write_prices(db,code,[(d,price,price,price,price,200) for d in dates],'测试',stamp.isoformat())


def capital(value=100):
    return dict(kind='capital',date='2023-01-01',published='2023-01-02',source=val.EM,
                reason='样本',value=value,multi=False)


def seed(test):
    test.ingest()
    val.save(A,[capital()])
    quotes(A,'2025-12-31','2026-04-02','2026-04-03','2026-05-18','2026-05-19')
    return call('investValuation',peers=[H])


def quarterly():
    tables=mainland()
    for i,table in enumerate(tables):
        for n,year in enumerate((2026,2025)):
            row=dict(table[n],REPORT_DATE=f'{year}-03-31',REPORT_TYPE='一季报',NOTICE_DATE=f'{year}-04-26')
            if i==0:
                row['PARENT_NETPROFIT']=[55,45][n]
            table.append(row)
    return tables


def month():
    doc=dict(code=H,id='1'*16,date='2026-05-05',digest='a'*64,pages=2)
    pages=[dict(page=1,ocr=False,text='截至月份：2026年4月30日 股份代号 00700 普通股'),
           dict(page=2,ocr=False,text='已發行股份（不包括庫存股份）數目 庫存股份數目 已發行股份總數\n本月底結存 1,000 20 1,020')]
    return doc,pages


def hk_inputs():
    doc,pages=month()
    with store.connect() as db:
        db.execute('INSERT INTO notes VALUES(?,?,?,?,?,?)',
                   (doc['id'],H,doc['date'],NOW.isoformat(),'filing',json.dumps(doc)))
    return [val.month_shares(H,doc,pages),dict(kind='release',date='2026-03-31',published='2026-05-06',
             source='披露易 · 业绩公告',uid='hk-123',url=val.feed.HKEX+'/listedco/listconews/sehk/2026/0506/123_c.pdf'),
            dict(kind='fx',date='2026-05-18',published='2026-05-18',value=.92,source=val.ECB,unit='CNY')]


def hk_valuation(test,unit):
    """Exercise the same HKD quote before and after the first usable USD fixing."""
    tables=hongkong(unit)
    for table in tables:
        for row in table:
            row.update(REPORT_DATE='2026-03-31',START_DATE='2025-04-01')
    test.ingest(tables,H)
    quotes(H,'2026-05-18','2026-05-19')
    capital,announcement,fx=hk_inputs()
    val.save(H,[capital,announcement,fx])  # CNY must never serve as a USD conversion.
    before=call('investValuation',code=H)
    val.save(H,[dict(fx,unit='USD',value=.128)])
    return before,call('investValuation',code=H)


class Valuation(Local):
    def test_release_day_and_first_observation(self):
        packet=seed(self)
        self.assertEqual(packet['peers'][0]['code'],H)
        self.assertFalse(packet['peers'][0]['points'])
        self.assertIsNone(packet['peers'][0]['spot']['ratios']['pb']['value'])
        self.assertEqual([p['ratios']['pe']['value'] for p in packet['points']],[None,None,10,10,10])
        self.assertEqual(packet['points'][0]['ratios']['annual']['value'],12.5)
        lines=packet['spot']['ratios']
        self.assertEqual([lines[k]['denominator'] for k in val.MULTIPLES],[150,550,1100,82,150])
        self.assertAlmostEqual(lines['pb']['value'],1500/550)
        strict=call('investValuation',mode='observed')
        self.assertEqual([p['ratios']['pe']['value'] for p in strict['points']],[None,None,None,None,10])
        self.assertFalse(call('investValuation',mode='observed',asof='2026-05-18')['terms'])
        self.assertEqual(call('investValuation',asof='2026-04-02')['spot']['ratios']['annual']['value'],12.5)

    def test_revised_values_do_not_rewrite_prior_views(self):
        seed(self)
        before=call('investValuation')
        self.assertEqual(val.save(A,[capital()]),0)
        next_day=NOW+timedelta(days=1)
        with patch.object(store,'clock',return_value=next_day):
            self.assertEqual(val.save(A,[capital(110)]),1)
            quotes(A,'2026-05-19',price=16,stamp=next_day)
            changed=mainland()
            changed[0][0]['PARENT_NETPROFIT']=176
            self.ingest(changed)
            for mode in ('observed','rebuild'):
                current=call('investValuation',mode=mode)
                self.assertEqual(current['spot']['capital']['revision'],2)
                self.assertEqual(current['spot']['ratios']['pe']['cap'],1760)
                self.assertEqual(current['spot']['ratios']['pe']['denominator'],176)
                self.assertEqual(call('investValuation',mode=mode,asof='2026-05-19')['spot'],before['spot'])

    def test_rolling_periods_and_negative_denominator(self):
        tables=quarterly()
        self.ingest(tables)
        quotes(A,'2026-05-19')
        val.save(A,[capital()])
        lines=call('investValuation')['spot']['ratios']
        self.assertEqual(lines['pe']['denominator'],55+150-45)
        self.assertEqual(len(lines['pe']['refs']),3)
        self.assertEqual(lines['annual']['denominator'],150)
        tables[0][0]['PARENT_NETPROFIT']=-10
        self.ingest(tables)
        lines=call('investValuation')['spot']['ratios']
        self.assertIn('版本',lines['pe']['reason'])
        self.assertIsNone(lines['annual']['value'])
        self.assertIn('亏损',lines['annual']['reason'])

    def test_missing_or_incompatible_ttm(self):
        tables=quarterly()
        for table in tables:
            table.pop()
        self.ingest(tables)
        quotes(A,'2026-05-19')
        val.save(A,[capital()])
        packet=call('investValuation')
        self.assertIn('缺少上年',packet['spot']['ratios']['pe']['reason'])
        self.assertIsNotNone(packet['spot']['ratios']['pb']['value'])

    def test_late_update_is_not_exposed_via_another_table(self):
        tables=mainland()
        tables[0][0]['UPDATE_DATE']='2026-05-18'
        self.ingest(tables)
        val.save(A,[capital()])
        quotes(A,'2026-05-18','2026-05-19')
        packet=call('investValuation',asof='2026-05-18')
        self.assertIsNone(packet['spot']['ratios']['pe']['value'])
        ref=packet['terms'][packet['spot']['ratios']['pb']['refs'][0]]
        self.assertEqual(ref['columns']['equity'],'TOTAL_PARENT_EQUITY')
        self.assertNotIn('parent',ref['values'])
        self.assertIsNone(ref['dates'][0])
        self.assertEqual(call('investValuation')['spot']['ratios']['pe']['value'],10)

    def test_selected_peers_use_independent_facts(self):
        seed(self)
        other='000001.SZ'
        with store.connect() as db:
            db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',
                       (other,'可比样本','CNY','stock','样本',NOW.isoformat()))
        tables=mainland()
        for table in tables:
            for row in table:
                row['SECUCODE']=other
        self.ingest(tables,other)
        val.save(other,[capital(200)])
        quotes(other,'2026-05-19',price=30)
        packet=call('investValuation',peers=[other])
        peer=packet['peers'][0]
        self.assertEqual(peer['spot']['ratios']['pe']['value'],40)
        self.assertEqual(packet['spot']['ratios']['pe']['value'],10)
        self.assertFalse(set(packet['terms']) & set(peer['terms']))
        self.assertFalse(call('investValuation',peers=[])['peers'])

    def test_sync_scope_and_capital_dates(self):
        self.ingest()
        quotes(A,'2026-05-18','2026-05-19')
        row=dict(SECUCODE=A,END_DATE='2026-05-12',NOTICE_DATE='2026-05-18',TOTAL_SHARES=95,H_FREE_SHARE=10)
        result={'result':{'data':[row,dict(row,SECUCODE=H),dict(row,NOTICE_DATE='2027-01-01')]}}
        with patch.object(val.sources,'reserve'),patch.object(store,'fetch',return_value=result) as fetch:
            for params in [dict(practice=True),dict(code='000001.SH'),dict(scene='read'),dict(peers=[A]),
                           dict(peers=[H,H]),dict(peers=['000001.SZ']),dict(asof='2027-01-01'),dict(mode='unsafe')]:
                with self.assertRaises(ValueError):
                    call('investValuationSync',**params)
            fetch.assert_not_called()
            packet=call('investValuationSync')
            self.assertEqual(packet['refresh']['added'],1)
            self.assertIsNone(packet['points'][0]['capital'])
            self.assertTrue(packet['spot']['capital']['multi'])
            self.assertEqual(packet['spot']['capital']['value'],95)
            self.assertIn('RPT_F10_EH_EQUITY',fetch.call_args.args[0])
            result['result']['data'].append(dict(row,TOTAL_SHARES=103))
            with self.assertRaises(ValueError):
                call('investValuationSync')
            self.assertEqual(call('investValuation')['spot']['capital']['value'],95)

    def test_monthly_return_columns(self):
        doc,pages=month()
        result=val.month_shares(H,doc,pages)
        self.assertEqual((result['date'],result['value'],result['page']),('2026-04-30',1000,2))
        for i,field,change in [(1,'ocr',True),(1,'text',pages[1]['text'].replace('1,020','1,000')),
                               (0,'text',pages[0]['text']+' H股'),(0,'text','未上市股份'),
                               (1,'text',pages[1]['text']+'\n期末結存 1,000 20 1,020')]:
            copy=[dict(p) for p in pages]
            copy[i][field]=change
            with self.assertRaises(ValueError):
                val.month_shares(H,doc,copy)
        self.assertTrue(val.published_title('2026-03-31','截至二零二六年三月三十一日止年度業績公告'))
        self.assertFalse(val.published_title('2026-03-31','截至2026年3月31日止年度業績公告之補充'))

    def test_hk_noncalendar_year_announcement_and_exchange_rate(self):
        tables=hongkong()
        for table in tables:
            for row in table:
                row.update(REPORT_DATE='2026-03-31',START_DATE='2025-04-01')
        self.ingest(tables,H)
        quotes(H,'2026-05-06','2026-05-07','2026-05-18','2026-05-19')
        inputs=hk_inputs()
        val.save(H,inputs+[dict(inputs[-1],date='2026-05-19',published='2026-05-19',value=.99)])
        packet=call('investValuation',code=H)
        a,b,c,d=packet['points']
        self.assertFalse(a['ratios']['ps']['refs'])
        self.assertEqual(b['ratios']['ps']['releases'][0]['uid'],'hk-123')
        self.assertIn('汇率',c['ratios']['ps']['reason'])
        self.assertEqual(d['rates']['CNY']['value'],.92)
        self.assertEqual(d['ratios']['ps']['value'],40)
        self.assertIsNone(d['ratios']['pcf']['value'])
        self.assertEqual(d['capital']['document'],inputs[0]['document'])
        with self.assertRaises(ValueError):
            val.save(H,[dict(inputs[0],digest='b'*64)])
        self.assertEqual(call('investValuation',code=H)['spot'],d)

    def test_hkd_same_currency_preserves_native_denominator(self):
        for packet in hk_valuation(self,'HKD'):
            spot=packet['spot']
            line=spot['ratios']['ps']
            self.assertEqual((spot['trade'],line['unit'],line['denominator']),('HKD','HKD',345))
            self.assertEqual(line['cap'],15000)
            self.assertAlmostEqual(line['value'],15000/345)
            self.assertEqual(spot['rates'],{})

    def test_usd_needs_matching_rate_available_at_the_cutoff(self):
        before,after=hk_valuation(self,'USD')
        missing=before['spot']['ratios']['ps']
        current=after['spot']
        line=current['ratios']['ps']
        self.assertEqual((current['trade'],line['unit']),('HKD','USD'))
        self.assertEqual((missing['cap'],missing['value']),(None,None))
        self.assertIn('汇率',missing['reason'])
        self.assertEqual(missing['refs'],line['refs'])
        self.assertEqual(missing['denominator'],345)
        self.assertEqual(line['denominator'],345)
        self.assertEqual(after['terms'][line['refs'][0]]['unit'],'USD')
        self.assertIsNone(after['points'][0]['ratios']['ps']['value'])
        rate=current['rates']['USD']
        self.assertEqual((rate['unit'],rate['source'],rate['date'],rate['value']),('USD',val.ECB,'2026-05-18',.128))
        self.assertAlmostEqual(line['cap'],15000*.128)
        self.assertAlmostEqual(line['value'],15000*.128/345)

    def test_fx_scope_and_stale_inputs(self):
        sample=dict(base='HKD',quote='CNY',date='2026-05-15',rate=.92)
        with patch.object(store,'fetch',return_value=[sample,dict(sample,base='USD')]) as get:
            self.assertEqual(len(val.fx_rows('CNY',NOW.date())),1)
            self.assertIn('providers=ECB',get.call_args.args[0])
            sample['rate']=0
            with self.assertRaises(ValueError):
                val.fx_rows('CNY',NOW.date())
        seed(self)
        with patch.object(store,'clock',return_value=NOW+timedelta(days=8)):
            self.assertIn('七天',call('investValuation')['spot']['ratios']['pe']['reason'])

    def test_backup_and_corruption(self):
        seed(self)
        raw=store.archive(desk.root())
        store.restore(desk.DATA/'copy',raw)
        with store.connect(desk.DATA/'copy') as db:
            self.assertEqual(val.series(db,A,True,'2026-05-19',20)['spot']['capital']['value'],100)
        data=json.loads(raw)
        row=next(r for r in data['notes'] if r[-2]==val.KIND)
        row[-1]=row[-1].replace('100','101')
        with self.assertRaises(ValueError):
            store.restore(desk.DATA/'bad',json.dumps(data))
