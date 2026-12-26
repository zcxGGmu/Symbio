"""Strategy experiments use real sample freezes, local disclosures and auction records in a temporary DB."""
import copy
from datetime import datetime, timedelta
import json
from unittest.mock import patch

import desk
import invest_store as store
from investment import strategy, valuation
from test_invest_samples import A,B,H,NOW,EARLY,DAYS,Local,call,ingest,fact,request,seed
from test_invest_statements import mainland,hongkong
from test_invest_valuation import capital,hk_inputs


DATES = DAYS+['2026-05-20','2026-05-21','2026-05-22','2026-05-25']
END = NOW+timedelta(days=10)


def at(day,clock='18:00'):
    return datetime.fromisoformat(day+'T'+clock+':00+08:00')


def freeze(day,market='CN',**opts):
    with patch.object(store,'clock',return_value=at(day)):
        params=dict(market=market,until=at(day).isoformat(),**opts)
        before=request(**params)
        return request('investSampleFreeze',**params,expected=before['digest'],confirm=True)['id']


def series(count=4,hk=False,omit='',exit_day='',action='',benchmark=True,halt='',price='10'):
    market = 'HK' if hk else 'CN'
    index = 'HSI.HK' if hk else '000300.SH'
    closes = {A:[10,10,10,10.5,10.4,10.3,10.2],B:[10,9.5,9.5,10.3,10.4,10.2,10.1]}
    if hk:
        closes = {H:closes[A]}
    end = DATES[1+count]
    rows = [fact('calendar','open' if day in DATES else 'closed',day=day)
            for day in (f'2026-05-{n:02}' for n in range(15,int(end[8:])+1))]
    for code in closes:
        rows.extend([fact('member','in',code),fact('status','trading',code)])
    if exit_day:
        rows.append(fact('member','out',A,exit_day))
    if halt:
        rows.append(fact('status','halted',A,halt))
    if action:
        rows.append(fact('action','cash:0.98',A,action))
    with store.connect() as db:
        for code,kind in ([(B,'stock')] if not hk else [])+[(index,'index')]:
            db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',
                       (code,'合成','HKD' if hk else 'CNY',kind,'合成',EARLY.isoformat()))
        for i,day in enumerate(DATES[:count+2]):
            if i>=2:
                rows.append(fact('count',str(len(closes)-int(bool(exit_day and day>=exit_day))),day=day))
            for code,prices in closes.items():
                p = prices[i]
                op = float(price) if code!=B and i==3 else prices[max(i-1,0)]
                store.write_prices(db,code,[(day,op,max(op,p),min(op,p),p,100000)],'合成日线',at(day,'17:00').isoformat())
                if i>=3:
                    terms = f'pos:{prices[i-1]}:200' if hk else f'normal:{prices[i-1]}'
                    rows.append(fact('terms',terms,code,day))
            if benchmark:
                p = 100+i
                store.write_prices(db,index,[(day,p,p,p,p,100000)],'合成指数',at(day,'17:01').isoformat())
    ingest(*rows,when=EARLY,market=market)
    ids = []
    for i,day in enumerate(DATES[2:count+2],2):
        if i>=3 and day!=omit:
            for code,prices in closes.items():
                op = price if code!=B and i==3 else prices[i-1]
                published = at(day,'09:21' if hk else '09:25').isoformat()
                ingest(fact('auction',f'{op}:100000',code,day,published),when=at(day,'09:27'),market=market)
        ids.append(freeze(day,market))
    return ids


def config(ids,**weights):
    base = dict(hold=1,cap=50,step=1)
    mix = dict(momentum=65,volatility=35,quality=0,value=0)
    mix.update(weights)
    return dict(samples=ids,base=base,trial=dict(base,weights=mix),
                capital='10000',fees=dict(commission='3',minimum='5',slip='0',participation=10),
                benchmark='equal',test=30,seed=0)


def query(cfg,op='Run',**kw):
    with patch.object(store,'clock',return_value=END):
        return call('investStrategy'+op,config=cfg,**kw)


def save(cfg):
    return query(cfg,'Save',expected=query(cfg)['digest'],confirm=True)


def financials(test):
    for code,profit in [(A,150),(B,300)]:
        tables = mainland()
        for table in tables:
            for row in table:
                row['SECUCODE'] = code
        tables[0][0]['PARENT_NETPROFIT'] = profit
        test.ingest(tables,code)
        valuation.save(code,[capital()])


class Strategies(Local):
    def test_original_pairwise_ranks_match_every_frozen_sample(self):
        ids=series()
        r=query(config(ids))
        self.assertFalse(r['error'])
        self.assertEqual(len(r['steps']),4)
        for uid,step in zip(ids,r['steps']):
            frozen=call('investSampleRead',id=uid)['sample']
            self.assertEqual(step['ranks']['base'],frozen['ranked'])
            self.assertEqual(step['ranks']['base'],step['ranks']['trial'])
        self.assertNotIn('submit',r['steps'][-1])
        self.assertTrue(all(p['base']==p['trial'] for p in r['points']))
        self.assertEqual(r['periods']['all']['difference'],0)
        self.assertEqual(r,query(config(ids)))

    def test_same_definition_same_version_and_independent_data_fingerprint(self):
        ids=series(2)
        cfg=config(ids)
        before=query(cfg)
        self.assertEqual(before['versions']['base'],before['versions']['trial'])
        cfg['trial']['weights'].update(momentum=75,volatility=25)
        updated=query(cfg)
        self.assertNotEqual(before['versions']['trial'],updated['versions']['trial'])
        self.assertEqual(before['versions']['base'],updated['versions']['base'])
        self.assertEqual(before['data'],updated['data'])
        self.assertNotEqual(before['digest'],updated['digest'])
        self.assertEqual(updated['meta']['dictionaryVersion'],strategy.fingerprint(strategy.FACTORS))
        self.assertEqual(before,query(dict(config(ids),capital='10000.00')))

    def test_saved_replay_remains_exact_after_future_financial_observations(self):
        ids=series(3)
        financials(self)
        cfg=config(ids,momentum=25,volatility=25,value=25,quality=25)
        saved=save(cfg)
        uid=saved['report']['digest']
        with patch.object(store,'clock',return_value=END):
            changes=mainland()
            changes[0][0]['PARENT_NETPROFIT']=-200
            self.ingest(changes)
            valuation.save(A,[capital(800)])
        self.assertEqual(query(cfg),saved['report'])
        self.assertEqual(query(None,'Replay',id=uid),dict(same=True,digest=uid))

    def test_annual_report_update_date_is_a_hard_boundary(self):
        ids=series(2)
        financials(self)
        amend=mainland()
        amend[0][0].update(PARENT_NETPROFIT=-12,UPDATE_DATE=DAYS[-1])
        self.ingest(amend)
        r=query(config(ids,momentum=0,volatility=0,quality=100))
        first,last=[s['ranks']['entries'][A] for s in r['steps']]
        self.assertEqual(first['financial']['revision'],1)
        self.assertEqual(last['financial']['revision'],2)
        self.assertAlmostEqual(last['values']['quality'],-12/1100)
        self.assertNotIn('capital',last['financial'])

    def test_missing_or_nonpositive_sales_do_not_score_as_zero(self):
        ids=series(2)
        financials(self)
        amend=mainland()
        amend[0][0]['OPERATE_INCOME']=0
        self.ingest(amend)
        r=query(config(ids,momentum=0,volatility=0,quality=100))
        self.assertIn('非正',r['error'])
        self.assertNotIn('quality',r['steps'][0]['ranks']['entries'][A]['values'])
        self.assertFalse(query(config(ids,momentum=0,volatility=0,value=100))['error'])

    def test_reject_mismatched_signal_and_outside_pool(self):
        ids=series(2)
        snapshot=call('investSampleRead',id=ids[0])['sample']
        snapshot['rows'][0]['signal']['momentum']=42
        with patch.object(strategy.matching,'frozen',return_value=snapshot),self.assertRaisesRegex(ValueError,'冻结信号'):
            query(config([ids[0]]))
        with self.assertRaises(ValueError):
            query(config([ids[0],'f'*64]))

    def test_one_close_reproduces_adjustments_without_a_future_trade(self):
        seed(extra=[fact('action','split:0.5',A,DAYS[-1])])
        uid=freeze(DAYS[-1])
        r=query(config([uid]))
        values=r['steps'][0]['ranks']['entries'][A]['values']
        self.assertAlmostEqual(values['momentum'],.2)
        self.assertAlmostEqual(values['volatility'],.1)
        self.assertEqual(r['periods'],{})
        self.assertNotIn('match',r['steps'][0])

    def test_ties_resolve_by_code_and_low_volatility_rewards_lower_values(self):
        x={B:dict(momentum=.1,volatility=.1),A:dict(momentum=.1,volatility=.1)}
        self.assertEqual(strategy.scores(x,dict(volatility=100))[1],[B,A])
        x[B]['volatility']=.2
        self.assertEqual(strategy.scores(x,dict(volatility=100))[1],[A,B])

    def test_cash_turnover_gross_and_net_close_to_close(self):
        r=query(config(series(2)))
        t=r['steps'][0]['base']['match']['orders'][0]
        self.assertEqual((t['qty'],t['price'],t['total']),(400,'10','5.04'))
        self.assertEqual(t['after']['available'],0)
        self.assertEqual(r['points'][1]['base']['equity'],'10194.96')
        total=r['periods']['all']
        self.assertEqual(total['base']['gross'],.02)
        self.assertEqual(total['base']['net'],.019496)
        self.assertEqual(total['base']['turnover'],.4)
        self.assertEqual(total['base']['fillRate'],1)
        self.assertAlmostEqual(total['benchmark'],(10.5/10+10.3/9.5)/2-1)
        self.assertNotIn('outside',r['periods'])

    def test_rebalance_frequency_and_out_of_sample_carry(self):
        cfg=config(series())
        cfg['trial']['step']=2
        r=query(cfg)
        self.assertEqual(r['steps'][1]['trial'],{})
        t=r['steps'][1]['base']['match']['orders']
        self.assertEqual([(x['code'],x['side']) for x in t],[(A,'sell'),(B,'buy')])
        self.assertEqual(t[0]['sellable'],400)
        self.assertEqual(t[1]['free'],'5994.96')
        self.assertEqual(r['points'][2]['trial']['positions'],{A:400})
        self.assertNotEqual(r['points'][2]['base']['positions'],{A:400})
        self.assertEqual(r['cut'],DATES[4])
        for key in ('base','trial'):
            p = r['periods']
            self.assertAlmostEqual((1+p['inside'][key]['net'])*(1+p['outside'][key]['net']),1+p['all'][key]['net'])
        self.assertLess(r['periods']['all']['trial']['drawdown'],0)

    def test_prefix_and_pre_order_size_are_independent_of_future_observations(self):
        ids=series(5)
        short=query(config(ids[:3]))
        long=query(config(ids))
        self.assertEqual(short['steps'][:-1],long['steps'][:2])
        self.assertEqual(short['points'],long['points'][:3])
        self.assertEqual(long['steps'][3]['submit'][:10],'2026-05-25')
        self.assertEqual([x['value'] for x in long['steps'][3]['calendar']],['closed','closed','open'])

    def test_late_price_calendar_terms_and_print_do_not_move_results(self):
        ids=series()
        cfg=config(ids)
        cfg['benchmark']='index'
        before=query(cfg)
        day=DATES[3]
        with store.connect() as db:
            for code in (A,'000300.SH'):
                store.write_prices(db,code,[(day,99,99,99,99,9999)],'更正',END.isoformat())
        ingest(fact('calendar','closed',day=day),fact('terms','risk:20',A,day),
               fact('auction','10.1:100',A,day,at(day,'09:25').isoformat()),when=END)
        self.assertEqual(query(cfg),before)
        self.assertAlmostEqual(before['periods']['all']['benchmark'],105/102-1)
        self.assertNotIn('更正',json.dumps(before,ensure_ascii=False))

    def test_real_match_rejections_and_no_optimistic_price_sizing(self):
        r=query(config(series(2,price='10.1')))
        t=r['steps'][0]['trial']['match']['orders'][0]
        self.assertEqual((t['qty'],t['result']),(400,'limit'))
        self.assertEqual(t['before'],t['after'])
        self.assertEqual(r['periods']['all']['trial']['fillRate'],0)

    def test_lot_and_budget_shortfall_does_not_invent_a_fill(self):
        cfg=config(series(2))
        cfg['capital']='50'
        r=query(cfg)
        self.assertIn('不足',r['steps'][0]['base']['plans'][0]['skip'])
        self.assertIsNone(r['periods']['all']['base']['fillRate'])
        self.assertEqual(r['points'][-1]['base']['cash'],'50.00')

    def test_full_cash_cannot_reuse_same_auction_sale(self):
        cfg=config(series(3))
        cfg['trial']['cap']=100
        r=query(cfg)
        orders=r['steps'][1]['trial']['match']['orders']
        self.assertEqual([(t['code'],t['side']) for t in orders],[(A,'sell')])
        self.assertEqual(r['points'][-1]['trial']['positions'],{})

    def test_missing_print_truncates_both_runs_without_moving_split(self):
        r=query(config(series(5,omit=DATES[4])))
        self.assertIn('竞价价量',r['error'])
        self.assertEqual(r['periods']['all']['end'],DATES[3])
        self.assertEqual(r['cut'],DATES[4])
        self.assertNotIn('outside',r['periods'])
        self.assertEqual(r['steps'][1]['base']['match']['orders'][0]['result'],'noPrint')

    def test_exit_never_drops_a_position(self):
        r=query(config(series(2,exit_day=DATES[3])))
        self.assertIn('调出',r['error'])
        self.assertFalse(r['periods'])
        self.assertAlmostEqual(float(r['steps'][0]['base']['match']['cash']),5994.96)

    def test_halt_does_not_create_a_zero_or_a_survivor_only_return(self):
        r=query(config(series(2,halt=DATES[3])))
        self.assertEqual(r['steps'][0]['trial']['match']['orders'][0]['result'],'halted')
        self.assertEqual(r['points'][-1]['trial']['cash'],'10000.00')
        self.assertIsNone(r['periods']['all']['benchmark'])
        self.assertIn('停牌',r['points'][1]['reference']['issue'])

    def test_halt_after_purchase_blocks_both_books(self):
        cfg=config(series(3,halt=DATES[4]))
        cfg['trial']['step']=5
        report=query(cfg)
        self.assertIn('停牌',report['error'])
        self.assertEqual(report['periods']['all']['days'],1)
        self.assertEqual(report['points'][1]['trial']['positions'],{A:400})

    def test_ex_date_interrupts_valuation_even_without_rebalancing(self):
        cfg=config(series(3,action=DATES[4]))
        cfg['base']['step']=cfg['trial']['step']=5
        result=query(cfg)
        self.assertIn('公司行动',result['error'])
        self.assertEqual(result['periods']['all']['days'],1)

    def test_no_index_fallback_to_wrong_interval(self):
        cfg=config(series(3,benchmark=False))
        cfg['benchmark']='index'
        result=query(cfg)
        self.assertIn('000300.SH',result['points'][1]['reference']['issue'])
        self.assertIsNone(result['periods']['all']['trial']['excess'])
        self.assertIsNone(result['periods']['all']['benchmark'])

    def test_unaligned_snapshots_and_future_signals(self):
        ids=series(3)
        for bad in (ids[::-1],ids[::2],ids*2,[],[ids[0],freeze(DATES[3],weight=40)]):
            with self.assertRaises(ValueError):
                query(config(bad))
        with self.assertRaisesRegex(ValueError,'未来信号'):
            call('investStrategyRun',config=config(ids))

    def test_quality_and_value_use_versioned_annual_inputs(self):
        ids=series(3)
        financials(self)
        cfg=config(ids,momentum=0,volatility=0,quality=50,value=50)
        r=query(cfg)
        self.assertFalse(r['error'])
        x=r['steps'][0]['ranks']
        self.assertEqual(x['base'][0],A)
        self.assertEqual(x['trial'][0],B)
        self.assertAlmostEqual(x['entries'][B]['values']['quality'],300/1100)
        self.assertAlmostEqual(x['entries'][B]['values']['value'],300/950)
        self.assertEqual(x['entries'][A]['financial']['capital']['value'],100)
        self.assertEqual(r['steps'][0]['trial']['match']['orders'][0]['code'],B)
        self.assertNotEqual(r['versions']['base'],r['versions']['trial'])

    def test_intraday_corrections_to_profit_and_shares(self):
        ids=series(2)
        financials(self)
        cfg=config(ids,momentum=0,volatility=0,value=100)
        before=query(cfg)
        with patch.object(store,'clock',return_value=NOW+timedelta(seconds=1)):
            changed=mainland()
            changed[0][0]['PARENT_NETPROFIT']=99999
            self.ingest(changed)
            valuation.save(A,[capital(500)])
        r=query(cfg)
        self.assertEqual(r['steps'][0],before['steps'][0])
        latest=r['steps'][1]['ranks']['entries'][A]['financial']
        self.assertEqual(latest['revision'],2)
        self.assertEqual(latest['capital']['value'],500)

    def test_same_day_publication_and_missing_inputs_block_only_enabled_factor(self):
        ids=series(2)
        financials(self)
        with patch.object(store,'clock',return_value=NOW):
            valuation.save(A,[dict(capital(),published=DAYS[-1],date=DAYS[-1],multi=True)])
        cfg=config(ids,momentum=0,volatility=0,value=100)
        r=query(cfg)
        self.assertFalse(r['error'])
        self.assertEqual(r['steps'][0]['ranks']['entries'][A]['financial']['capital']['value'],100)
        self.assertTrue(r['steps'][1]['ranks']['issues'])
        self.assertFalse(query(config(ids))['steps'][1]['ranks']['issues'])

    def test_missing_financials_do_not_change_eligible_universe(self):
        ids=series(2)
        self.ingest()
        cfg=config(ids,momentum=0,volatility=0,quality=100)
        r=query(cfg)
        self.assertIn(B,r['error'])
        self.assertFalse(r['steps'][0]['ranks']['trial'])
        self.assertEqual(len(r['steps'][0]['ranks']['base']),2)
        self.assertFalse(r['periods'])

    def test_hk_release_fx_lot_and_index(self):
        ids=series(2,hk=True)
        tables=hongkong()
        for table in tables:
            for row in table:
                row.update(START_DATE='2025-04-01',REPORT_DATE='2026-03-31')
        tables[0].append(dict(tables[0][0],ITEM_NAME='股东应占溢利',STD_ITEM_CODE='8',AMOUNT=96))
        self.ingest(tables,H)
        cfg=config(ids,momentum=0,volatility=0,quality=50,value=50)
        cfg['benchmark']='index'
        self.assertTrue(query(cfg)['error'])
        entries=hk_inputs()
        valuation.save(H,entries[:-1])
        self.assertIn('汇率',query(cfg)['error'])
        valuation.save(H,entries[-1:])
        result=query(cfg)
        self.assertFalse(result['error'])
        x=result['steps'][0]['ranks']['entries'][H]
        self.assertAlmostEqual(x['values']['value'],96/9200)
        self.assertEqual(x['financial']['capital']['page'],2)
        self.assertEqual(result['points'][1]['reference']['code'],'HSI.HK')
        self.assertEqual(result['steps'][0]['trial']['match']['orders'][0]['after']['available'],400)

    def test_catalog_binding_and_scope(self):
        ids=series(3)
        other=freeze(DATES[3],weight=50)
        catalog=call('investStrategyCatalog',sample=ids[1])
        self.assertEqual([x['id'] for x in catalog['items']],ids[:2])
        self.assertNotIn(other,str(catalog))
        self.assertEqual(set(catalog['dictionary']),{'momentum','volatility','quality','value'})
        for opts in (dict(practice=True),dict(scene='read'),dict(practice=1)):
            with self.assertRaises(ValueError):
                query(config(ids),**opts)

    def test_invalid_configs_and_unknown_factors(self):
        cfg=config(series(2))
        for key,value in [('test',0),('seed',True),('seed',-1),('benchmark','auto'),('capital','NaN'),
                          ('fees',{}),('orders',[]),('trial',{'hold':1})]:
            with self.assertRaises(ValueError):
                query(dict(cfg,**{key:value}))
        for key,value in [('quality',10),('value',False),('cost',0),('momentum',-1)]:
            bad=copy.deepcopy(cfg)
            bad['trial']['weights'][key]=value
            with self.assertRaises(ValueError):
                query(bad)

    def test_save_replay_and_confirmation(self):
        cfg=config(series(3))
        r=query(cfg)
        for change in [dict(seed=1),dict(capital='5000'),dict(test=75)]:
            with self.assertRaises(ValueError):
                query(dict(cfg,**change),'Save',expected=r['digest'],confirm=True)
        with self.assertRaises(ValueError):
            query(cfg,'Save',expected=r['digest'])
        saved=save(cfg)
        self.assertEqual(save(cfg),saved)
        uid=r['digest']
        self.assertEqual([x['id'] for x in call('investStrategyList')['items']],[uid])
        self.assertTrue(query(None,'Replay',id=uid)['same'])
        with patch.object(strategy,'code_version',return_value='other'),self.assertRaisesRegex(ValueError,'代码版本'):
            query(None,'Replay',id=uid)
        self.assertEqual(call('investStrategyRead',id=uid),saved)
        with self.assertRaises(ValueError):
            call('investStrategyRead',id=uid,practice=True)

    def test_archive_roundtrip_orphan_tampering_and_rollback(self):
        cfg=config(series(2))
        with patch.object(store,'LIMIT',100),self.assertRaisesRegex(ValueError,'备份容量'):
            save(cfg)
        self.assertFalse(call('investStrategyList')['items'])
        saved=save(cfg)
        uid=saved['report']['digest']
        raw=store.archive(desk.root())
        with patch.object(desk,'DATA',desk.DATA/'copy'):
            store.restore(desk.DATA,raw)
            self.assertEqual(call('investStrategyRead',id=uid),saved)
            self.assertTrue(query(None,'Replay',id=uid)['same'])
        for orphan in (True,False):
            doc=json.loads(raw)
            if orphan:
                doc['notes']=[r for r in doc['notes'] if r[0]!=cfg['samples'][0]]
            else:
                note=next(r for r in doc['notes'] if r[4]==strategy.KIND)
                note[5]=note[5].replace('10194.96','77777.77')
            with self.assertRaisesRegex(ValueError,'策略留档'):
                store.restore(desk.DATA/str(orphan),json.dumps(doc))
