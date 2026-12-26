"""Offline opening-auction replay, using the actual INV-25 freeze and CSV entry points."""
from datetime import datetime
from decimal import Decimal
import json
from unittest.mock import patch

import desk
import invest_store as store
from test_invest_samples import A,H,NOW,LATE,Local,call,fact,ingest,seed,request,quote

DAY = '2026-05-20'


def clock(at):
    return datetime.fromisoformat(DAY+'T'+at+':00+08:00')


def prepare(code=A,market='CN',terms=None,days=None):
    seed(code,market)
    frame = request(market=market)
    snapshot = request('investSampleFreeze',market=market,expected=frame['digest'],confirm=True)
    ingest(*(days or [fact('calendar','open',day=DAY)]),
           fact('terms',terms or ('pos:6:200' if market=='HK' else 'normal:6'),code,DAY),
           when=NOW,market=market)
    return snapshot['id']


def opening(code=A,value='5.90:5000',seen='09:27',at=None):
    hk = code.endswith('.HK')
    stamp = clock(at or ('09:21' if hk else '09:25'))
    ingest(fact('auction',value,code,DAY,stamp.isoformat()),when=clock(seen),market='HK' if hk else 'CN')


def order(code=A,side='buy',qty=100,limit='6'):
    return dict(code=code,side=side,qty=qty,limit=limit)


def run(uid,orders=None,op='investMatch',**kw):
    data = dict(sample=uid,orders=orders if orders is not None else [order()],
                capital='10000',positions={},commission='3',minimum='5',slip='0',participation=10)
    with patch.object(store,'clock',return_value=LATE):
        return call(op,**{**data,**kw})


class Matching(Local):
    def test_auction_fill_and_cash_conservation(self):
        uid = prepare()
        opening()
        report = run(uid,slip='10')
        trade = report['orders'][0]
        self.assertLess(report['signal'],report['submit'])
        self.assertLess(report['submit'],trade['at'])
        self.assertEqual(trade['result'],'filled')
        self.assertEqual(trade['gross'],'590.00')
        self.assertEqual(trade['fees']['commission'],'5.00')
        self.assertEqual(trade['fees']['transfer'],'0.01')
        self.assertEqual(trade['fees']['slippage'],'0.59')
        self.assertEqual(report['cash'],'9404.40')
        self.assertEqual(report['positions'][A],dict(shares=100,available=0))
        self.assertEqual(trade['before']['cash'],'10000.00')
        self.assertEqual(trade['after']['cash'],report['cash'])
        self.assertEqual(trade['proof']['auction']['source'],'合成公告 #1')

    def test_no_future_day_bars_or_late_corrections(self):
        uid = prepare()
        with store.connect() as db:
            store.write_prices(db,A,[(DAY,6,99,1,12,9999999)],'盘后数据',LATE.isoformat())
        self.assertEqual(run(uid)['orders'][0]['result'],'noPrint')
        opening()
        initial = run(uid)
        opening(value='5.80:100',seen='09:40')
        ingest(fact('status','halted',A,DAY),fact('calendar','closed',day=DAY),
               fact('terms','risk:6',A,DAY),when=LATE)
        self.assertEqual(run(uid),initial)
        self.assertNotIn('盘后数据',json.dumps(initial,ensure_ascii=False))

    def test_cannot_spend_sale_receipts_or_reuse_sold_shares(self):
        uid = prepare()
        opening()
        r = run(uid,[order(side='sell',limit='5.7'),order(side='sell',limit='5.7')],
                capital='0',positions={A:150})
        self.assertEqual([x['result'] for x in r['orders']],['filled','unavailable'])
        self.assertEqual(r['positions'][A],dict(shares=50,available=50))
        self.assertEqual(r['cash'],'584.69')
        self.assertEqual(r['orders'][0]['fees']['stamp'],'0.30')

    def test_batch_reserves_cash_before_learning_open_price(self):
        uid = prepare()
        opening(value='5.80:5000')
        result = run(uid,[order(limit='5.70'),order()],capital='700')
        self.assertEqual([x['result'] for x in result['orders']],['limit','cash'])
        self.assertNotIn('auction',result['orders'][1]['proof'])
        self.assertEqual(result['cash'],'700.00')
        self.assertFalse(result['positions'])

    def test_sale_proceeds_cannot_finance_same_auction_purchase(self):
        from test_invest_samples import B,DAYS
        seed(extra=[fact('member','in',B),fact('status','trading',B)])
        with store.connect() as db:
            db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',
                       (B,'合成','CNY','stock','合成',NOW.isoformat()))
        quote(code=B)
        ingest(fact('count','2',day=DAYS[-1]),fact('calendar','open',day=DAY),
               fact('terms','normal:6',B,DAY),fact('terms','normal:6',A,DAY),when=NOW)
        uid=request('investSampleFreeze',expected=request()['digest'],confirm=True)['id']
        opening()
        opening(B)
        r=run(uid,[order(side='sell',limit='5.70'),order(B)],capital='100',positions={A:100})
        self.assertEqual([x['result'] for x in r['orders']],['filled','cash'])
        self.assertEqual(r['cash'],'684.69')
        self.assertEqual(r['orders'][1]['free'],'100.00')

    def test_queue_and_aggregate_participation(self):
        uid = prepare()
        opening(value='6:2000')
        r = run(uid,[order(),order(),order()])
        self.assertEqual([x['result'] for x in r['orders']],['filled','filled','capacity'])
        self.assertEqual(r['positions'][A]['shares'],200)
        self.assertEqual(len({t['id'] for t in r['orders']}),3)
        self.assertEqual(r['orders'][-1]['used'],200)
        self.assertEqual(r['orders'][-1]['before'],r['orders'][-1]['after'])

    def test_price_steps_limits_lots_and_outsiders(self):
        uid=prepare()
        opening(value='6.60:10000')
        r=run(uid,[order(qty=50),order(limit='6.001'),order(limit='6.61'),
                   order(qty=1000100),order(code=H),order(limit='6.60')])
        self.assertEqual([t['result'] for t in r['orders']],
                         ['lot','tick','band','maximum','market','queue'])
        self.assertTrue(all(t['reason'] and not t['at'] and t['before']==t['after'] for t in r['orders']))
        self.assertEqual(r['fees'],'0.00')

    def test_cn_liquidate_odd_residual_without_shorting(self):
        uid=prepare()
        opening()
        r=run(uid,[order(side='sell',qty=n,limit='5.8') for n in (40,50,50)],positions={A:50})
        self.assertEqual([t['result'] for t in r['orders']],['lot','filled','unavailable'])
        self.assertEqual(r['positions'][A]['shares'],0)

    def test_hk_half_day_lot_resale_and_costs(self):
        uid=prepare(H,'HK',days=[fact('calendar','half',day=DAY)])
        opening(H,value='5.98:10000')
        r=run(uid,[order(H),order(H,qty=200),order(H,qty=200,limit='5.995'),
                   order(H,qty=200,limit='7')],commission='0',minimum='0')
        self.assertEqual([x['result'] for x in r['orders']],['lot','filled','tick','band'])
        fill=r['orders'][1]
        self.assertTrue(fill['at'].endswith('09:21:00+08:00'))
        self.assertEqual(r['calendar'][0]['value'],'half')
        self.assertEqual(r['positions'][H],dict(shares=200,available=200))
        self.assertEqual(fill['fees'],dict(stamp='2.00',commission='0.00',exchange='0.07',
            settlement='0.05',sfc='0.03',afrc='0.00',slippage='0.00'))
        self.assertEqual(r['cash'],'8801.85')

    def test_missing_historical_lot_no_guessed_hk_default(self):
        uid=prepare(H,'HK',terms='special')
        opening(H)
        result=run(uid,[order(H,qty=200)])['orders'][0]
        self.assertEqual(result['result'],'unsupported')
        self.assertNotIn('auction',result['proof'])

    def test_halt_or_delisting_never_skips_to_next_stock_day(self):
        uid=prepare()
        opening()
        ingest(fact('status','halted',A,DAY),when=clock('09:18'))
        self.assertEqual(run(uid)['orders'][0]['result'],'halted')
        ingest(fact('status','trading',A,DAY),when=clock('09:19'))
        ingest(fact('status','delisted',A,DAY),when=clock('09:24'))
        r=run(uid)['orders'][0]
        self.assertEqual(r['proof']['status']['value'],'trading')
        self.assertEqual(r['proof']['execution']['status']['value'],'delisted')
        self.assertEqual(r['result'],'delisted')

    def test_ex_notice_first_visible_during_auction_is_rechecked(self):
        uid=prepare()
        opening()
        def notice(seen,title):
            with patch.object(store,'clock',return_value=clock(seen)),store.connect() as db:
                store.write_event(db,A,'ex-'+DAY,dict(date=DAY,time='09:16',
                    title=title,kind='公司',source='合成行情',text='提示'),'minute')
        notice('09:24','除权提示')
        result=run(uid)
        t=result['orders'][0]
        self.assertEqual(t['result'],'action')
        self.assertFalse(t['proof'].get('notice'))
        self.assertEqual(t['proof']['execution']['notice']['value'],'除权提示')
        notice('09:26','收录晚于撮合的修订')
        self.assertEqual(run(uid),result)

    def test_revised_rules_at_open_and_ex_date(self):
        uid=prepare()
        opening()
        ingest(fact('terms','risk:6',A,DAY),when=clock('09:23'))
        self.assertEqual(run(uid)['orders'][0]['result'],'changed')
        ingest(fact('action','cash:0.9',A,DAY),when=clock('09:24'))
        self.assertEqual(run(uid)['orders'][0]['result'],'action')

    def test_no_opening_before_valid_calendar_and_print(self):
        uid=prepare(days=[fact('calendar','open',day='2026-05-21')])
        self.assertEqual(run(uid)['orders'][0]['result'],'calendar')
        ingest(fact('calendar','open',day=DAY),when=clock('09:18'))
        opening(seen='09:31')
        self.assertEqual(run(uid)['orders'][0]['result'],'noPrint')
        ingest(fact('calendar','closed',day=DAY),when=clock('09:24'))
        self.assertEqual(run(uid)['orders'][0]['result'],'calendar')

    def test_next_open_includes_closed_day_and_refuses_late_terms(self):
        uid=prepare(days=[fact('calendar','closed',day=DAY),fact('calendar','open',day='2026-05-21')])
        ingest(fact('terms','normal:6',A,'2026-05-21'),when=LATE)
        r=run(uid)
        self.assertEqual([d['value'] for d in r['calendar']],['closed','open'])
        self.assertTrue(r['submit'].startswith('2026-05-21'))
        self.assertEqual(r['orders'][0]['result'],'terms')

    def test_first_print_only_and_limit_price_disagreement(self):
        uid=prepare()
        opening(value='5.95:2000')
        opening(value='5.80:3000',seen='09:28')
        r=run(uid,[order(limit='5.85')])
        self.assertEqual(r['orders'][0]['result'],'limit')
        self.assertEqual(r['orders'][0]['proof']['auction']['revision'],1)
        ingest(fact('terms','normal:6.50',A,DAY),when=clock('09:19'))
        self.assertEqual(run(uid)['orders'][0]['result'],'reference')

    def test_future_execution_waits_and_state_is_bound_to_sample(self):
        uid=prepare()
        opening()
        base=dict(sample=uid,orders=[order()],capital='5000',positions={},commission='3',
                  minimum='5',slip='0',participation=10)
        with patch.object(store,'clock',return_value=clock('09:20')):
            r=call('investMatch',**base)
            self.assertEqual(r['orders'][0]['result'],'pending')
            self.assertNotIn('auction',r['orders'][0]['proof'])
        for invalid in (dict(sample='x'),dict(practice=True),dict(scene='read'),dict(orders=[order(qty=True)]),
                        dict(commission='-5'),dict(positions={H:1}),dict(participation=101),dict(capital='1.001')):
            with self.assertRaises(ValueError):
                run(uid,**invalid)

    def test_receipts_roundtrip_and_tamper_rejection(self):
        uid=prepare()
        opening()
        report=run(uid)
        for params in [dict(expected=''),dict(confirm=False),dict(capital='1234')]:
            with self.assertRaises(ValueError):
                run(uid,op='investMatchSave',**{**dict(confirm=True,expected=report['digest']),**params})
        def save():
            return run(uid,op='investMatchSave',confirm=True,expected=report['digest'])
        receipt=save()
        self.assertEqual(receipt,save())
        self.assertEqual(len(run(uid,op='investMatchList')['items']),1)
        with self.assertRaises(ValueError):
            call('investMatchRead',id=report['digest'],practice=True)
        raw=store.archive(desk.root())
        with patch.object(desk,'DATA',desk.DATA/'copy'):
            store.restore(desk.DATA,raw)
            self.assertEqual(call('investMatchRead',id=report['digest']),receipt)
        data=json.loads(raw)
        note=next(x for x in data['notes'] if x[4]=='auction-replay-v1')
        note[5]=note[5].replace('590.00','591.00')
        with self.assertRaises(ValueError):
            store.restore(desk.DATA/'bad',json.dumps(data))

    def test_reject_wrong_precision_and_market_at_csv_import(self):
        for row in [fact('auction','5.9:1200',A,DAY,DAY),fact('terms','pos:6:200',A,DAY),
                    fact('terms','normal:0',A,DAY),fact('auction','6:0',A,DAY,clock('09:25').isoformat()),
                    fact('auction','6:200',A,DAY,clock('15:00').isoformat())]:
            with self.assertRaises(ValueError):
                ingest(row,when=LATE)

    def test_rule_boundaries_by_execution_day(self):
        from investment.matching import rules
        for c in (A,'000001.SZ'):
            self.assertEqual(rules(c,'2026-07-03','risk:10')['high'],'10.50')
            self.assertEqual(rules(c,'2026-07-06','risk:10')['high'],'11.00')
            self.assertEqual(rules(c,'2023-08-25','normal:10')['stampBp'],10)
            self.assertEqual(rules(c,'2023-08-28','normal:10')['stampBp'],5)
        self.assertIsNone(rules(A,'2023-04-07','normal:10'))
        self.assertIsNone(rules(A,'2027-01-04','normal:10'))
        self.assertIsNone(rules('300750.SZ',DAY,'risk:10'))
        self.assertEqual(rules(A,DAY,'normal:10.05')['high'],'11.06')
        self.assertEqual(rules(A,DAY,'normal:0.03')['low'],'0.02')

    def test_board_quantities_and_price_ranges(self):
        from investment.matching import rules
        cases={'688001.SH':(200,1,100000,20),'300750.SZ':(100,100,300000,20),
               '920001.BJ':(100,1,1000000,30),'000001.SZ':(100,100,1000000,10)}
        for code,expected in cases.items():
            policy=rules(code,DAY,'normal:10')
            self.assertEqual(tuple(policy[k] for k in ('minimum','step','maximum','percent')),expected)

    def test_hk_spread_phase_and_fee_boundaries(self):
        from investment.matching import rules,on_grid,costs
        def rule(dt):
            return rules(H,dt,'pos:15:100')
        self.assertFalse(on_grid(rule('2025-08-01'),Decimal('15.01')))
        self.assertTrue(on_grid(rule('2025-08-04'),Decimal('15.01')))
        self.assertFalse(on_grid(rule('2026-07-31'),Decimal('6.005')))
        self.assertTrue(on_grid(rule('2026-08-03'),Decimal('6.005')))
        self.assertFalse(on_grid(rule('2026-08-03'),Decimal('10.005')))
        self.assertTrue(on_grid(rule('2026-08-03'),Decimal('10.01')))
        def fees(dt,qty):
            return costs(rule(dt),dict(commission='0',minimum='0',slip='0'),'sell',Decimal(15),qty)['fees']
        self.assertEqual(fees('2023-11-16',1000)['stamp'],'20.00')
        self.assertEqual(fees('2023-11-17',1000)['stamp'],'15.00')
        self.assertEqual(fees('2025-06-27',100)['settlement'],'2.00')
        self.assertEqual(fees('2025-06-27',1000000)['settlement'],'100.00')
        self.assertEqual(fees('2025-06-30',100)['settlement'],'0.06')

    def test_submission_after_weekend_uses_new_risk_band(self):
        dates=['2026-07-01','2026-07-02','2026-07-03','2026-07-04','2026-07-05','2026-07-06']
        def at(day,hour):
            return datetime.fromisoformat(dates[day]+'T'+hour+':00+08:00')
        ingest(*(fact('calendar','closed' if n in [3,4] else 'open',day=dt) for n,dt in enumerate(dates)),
               fact('member','in',A),fact('status','trading',A),fact('count','1',day=dates[2]),
               fact('terms','risk:10',A,dates[5]),when=NOW)
        with store.connect() as db:
            for i in range(3):
                store.write_prices(db,A,[(dates[i],10,10,10,10,100)],'合成',at(i,'17:00').isoformat())
        with patch.object(store,'clock',return_value=at(2,'18:00')):
            args=dict(until=at(2,'18:00').isoformat())
            signal=request(**args)
            uid=request('investSampleFreeze',**args,expected=signal['digest'],confirm=True)['id']
        ingest(fact('auction','10.60:3000',A,dates[5],at(5,'09:25').isoformat()),when=at(5,'09:26'))
        with patch.object(store,'clock',return_value=at(5,'09:30')):
            r=call('investMatch',sample=uid,orders=[order(limit='10.70')],capital='5000',positions={},
                   minimum='5',commission='3',slip='0',participation=10)
        self.assertEqual([d['value'] for d in r['calendar']],['closed','closed','open'])
        self.assertEqual(r['orders'][0]['rule']['percent'],10)
        self.assertEqual(r['orders'][0]['result'],'filled')
        self.assertEqual(r['orders'][0]['rule']['edition'],dates[5])
        self.assertEqual(r['orders'][0]['at'],at(5,'09:25').isoformat())

    def test_risk_cap_and_no_future_corporate_actions(self):
        uid=prepare(terms='risk:6')
        opening(value='6:5000000')
        r=run(uid,[order(qty=500000),order()],capital='5000000')
        self.assertEqual([x['result'] for x in r['orders']],['filled','riskCap'])
        ingest(fact('action','split:0.5',A,'2026-05-21'),when=NOW)
        self.assertEqual(r,run(uid,[order(qty=500000),order()],capital='5000000'))

    def test_missing_first_open_does_not_backfill_from_tomorrow(self):
        uid=prepare()
        ingest(fact('calendar','open',day='2026-05-21'),fact('terms','normal:6',A,'2026-05-21'),when=NOW)
        ingest(fact('auction','5.90:5000',A,'2026-05-21','2026-05-21T09:25:00+08:00'),when=LATE)
        self.assertEqual(run(uid)['orders'][0]['result'],'noPrint')

    def test_price_priority_then_time_while_submission_reserves_in_input_order(self):
        uid=prepare()
        opening(value='5.9:1000')
        r=run(uid,[order(limit='5.90'),order(limit='6'),order(limit='6')])
        self.assertEqual([x['priority'] for x in r['orders']],[3,1,2])
        self.assertEqual([x['result'] for x in r['orders']],['capacity','filled','capacity'])
        self.assertEqual([x['sequence'] for x in r['orders']],[3,1,2])
        sold=run(uid,[order(side='sell',limit=p) for p in ('5.9','5.8')],positions={A:200})
        self.assertEqual([t['result'] for t in sold['orders']],['capacity','filled'])

    def test_full_odd_remainder_can_be_sold_first_but_not_split(self):
        uid=prepare()
        opening()
        def sell(n):
            return order(side='sell',qty=n,limit='5.8')
        result=run(uid,[sell(98),sell(99),sell(200)],positions={A:299})
        self.assertEqual([x['result'] for x in result['orders']],['lot','filled','filled'])
        self.assertEqual(result['positions'][A]['shares'],0)
        result=run(uid,[sell(199),sell(100)],positions={A:299})
        self.assertTrue(all(x['result']=='filled' for x in result['orders']))

    def test_same_auction_buys_never_increase_sellable_inventory(self):
        uid=prepare(H,'HK')
        opening(H)
        result=run(uid,[order(H,qty=200),order(H,qty=200,side='sell',limit='5.8')])
        self.assertEqual([x['result'] for x in result['orders']],['filled','cross'])
        self.assertEqual(result['orders'][1]['sellable'],0)
        self.assertEqual(result['orders'][1]['before']['cash'],'10000.00')
        self.assertEqual(result['positions'][H]['available'],200)

    def test_unverified_grid_and_conflicting_dates_fail_closed(self):
        uid=prepare()
        opening(value='6.79:5000')
        self.assertEqual(run(uid)['orders'][0]['result'],'badPrint')
        with self.assertRaises(ValueError):
            ingest(fact('terms','risk:-1',A,DAY),when=NOW)

    def test_intervening_closure_revised_before_next_order(self):
        uid=prepare(days=[fact('calendar','closed',day=DAY),fact('calendar','open',day='2026-05-21')])
        ingest(fact('calendar','open',day=DAY),when=clock('10:00'))
        r=run(uid)
        self.assertEqual(r['orders'][0]['result'],'calendar')
        self.assertIsNone(r['submit'])
        self.assertEqual([d['value'] for d in r['calendar']],['closed','open'])

    def test_lower_priority_cannot_bypass_unfilled_volume(self):
        uid=prepare()
        opening(value='5.90:2000')
        r=run(uid,[order(qty=300,limit='6.1'),order(limit='6.0')])
        self.assertEqual([t['result'] for t in r['orders']],['capacity','capacity'])
        self.assertEqual(r['cash'],'10000.00')

    def test_sell_at_lower_limit_and_other_unverified_instruments(self):
        uid=prepare()
        opening(value='5.40:5000')
        r=run(uid,[order(side='sell',limit='5.40'),order(code='000001.SZ')],positions={A:100})
        self.assertEqual([x['result'] for x in r['orders']],['queue','outside'])
        self.assertEqual(r['positions'][A]['shares'],100)

    def test_order_limits_and_rate_change_rechecked_on_save(self):
        uid=prepare()
        opening()
        r=run(uid)
        with self.assertRaises(ValueError):
            run(uid,op='investMatchSave',expected=r['digest'],confirm=True,commission='30')
        with self.assertRaises(ValueError):
            run(uid,orders=[order()]*51)
        with patch.object(store,'LIMIT',100), self.assertRaisesRegex(ValueError,'备份容量'):
            run(uid,op='investMatchSave',expected=r['digest'],confirm=True)
        self.assertEqual(run(uid,op='investMatchList')['items'],[])
