"""Frozen market fixtures only. All writes, including child processes, use Local's temporary directory."""
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from pathlib import Path
import json
import subprocess
import sys
from unittest.mock import patch

import desk
import invest_store as store
from investment import matching, paper, strategy, vault
from test_invest_strategy import Local,A,B,H,END,DATES,at,config,series,save,ingest,fact,call
from test_invest_matching import prepare,opening,clock


def paper_call(op,**data):
    with patch.object(store,'clock',return_value=END):
        return desk.action(dict(op='investPaper'+op,scene='invest',practice=False,**data))


def begin(count=4,hk=False,cap=100,hold=2,participation=1):
    cfg=config(series(count,hk=hk))
    cfg['capital']='50000'
    cfg['fees']['participation']=participation
    cfg['trial'].update(cap=cap,hold=hold)
    receipt=save(cfg)
    return paper_call('Create',confirm=True,run=receipt['report']['digest'],side='trial',slot=1)


def command(x,op,**kw):
    return paper_call(op,account=x['account'],expected=x['head'],sample=x['state']['sample'],confirm=True,**kw)


def order(code=A,qty=100,price='10',side='buy'):
    return dict(code=code,qty=qty,limit=price,side=side)


def send(x,*args):
    return command(x,'Submit',order=order(*args))


def latest(x):
    return x['history'][0]['data']


def read(x):
    return paper_call('Read',account=x['account'])


def advance(x):
    return command(x,'Advance',next=x['next'][0]['id'])


class Paper(Local):
    def test_partial_cash_and_actual_fees_then_sale(self):
        account=begin()
        placed=send(account,A,1600)
        self.assertEqual(placed['reserved'],'16005.16')
        self.assertEqual(placed['free'],'33994.84')
        closed=command(placed,'Match')
        t=latest(closed)['report']['orders'][0]
        self.assertEqual((t['result'],t['executed'],t['expired']),('partial',1000,600))
        self.assertEqual((t['net'],t['total']),('-10005.10','5.10'))
        self.assertEqual(closed['state']['cash'],'39994.90')
        self.assertEqual(closed['state']['available'][A],0)
        self.assertEqual(closed['reserved'],'0.00')
        with self.assertRaises(ValueError):
            send(closed,A,100,'10','sell')
        with self.assertRaises(ValueError):
            command(closed,'Cancel',orderId=placed['state']['pending'][0]['id'])
        next_day=advance(closed)
        self.assertEqual(next_day['sellable'][A],1000)
        sold=command(send(next_day,A,600,'10.5','sell'),'Match')
        self.assertEqual(sold['state']['positions'],{A:400})
        self.assertEqual((sold['state']['cash'],sold['state']['fees']),('46286.69','13.31'))
        self.assertEqual(read(sold),sold)

    def test_price_priority_then_time_and_capacity_never_reused(self):
        account=begin()
        a=send(account,A,600)
        b=send(a,A,700,'10.1')
        c=send(b,A,100)
        report=latest(command(c,'Match'))['report']
        rows=report['orders']
        self.assertEqual([t['priority'] for t in rows],[2,1,3])
        self.assertEqual([t['result'] for t in rows],['partial','filled','capacity'])
        self.assertEqual(rows[0]['executed'],300)
        self.assertEqual(report['positions'][A]['shares'],1000)
        self.assertEqual(rows[0]['used'],700)

    def test_hk_lot_rounding_and_same_day_available(self):
        a=begin(hk=True)
        self.assertEqual(latest(send(a,H,300))['rows'][0]['trade']['result'],'lot')
        b=send(read(a),H,1200)
        settled=command(b,'Match')
        trade=latest(settled)['report']['orders'][0]
        self.assertEqual(trade['rule']['minimum'],200)
        self.assertEqual(trade['executed'],1000)
        self.assertEqual(trade['fees']['stamp'],'10.00')
        self.assertEqual(settled['state']['available'],{H:1000})
        self.assertEqual(trade['rule'],matching.rules(H,DATES[3],'pos:10:200'))

    def test_partial_hk_odd_capacity_not_awarded_as_odd_lot(self):
        sample=prepare(H,'HK')
        opening(H,'6:5500')
        r=save(config([sample]))['report']
        a=paper_call('Create',run=r['digest'],slot=1,side='trial',confirm=True)
        t=latest(command(send(a,H,800,'6'),'Match'))['report']['orders'][0]
        self.assertEqual((t['capacity'],t['executed'],t['expired']),(550,400,400))

    def test_shared_rule_and_fee_path_preserves_historical_all_or_none(self):
        a=begin()
        b=send(a,A,1400)
        with patch.object(store,'clock',return_value=END):
            r=call('investMatch',sample=a['state']['sample'],positions={},orders=[order(A,1400)],
                   capital=a['spec']['capital'],**a['spec']['fees'])
        self.assertEqual(r['orders'][0]['result'],'capacity')
        actual=latest(command(b,'Match'))['report']['orders'][0]
        for k in ('rule','proof','required','tick','capacity'):
            self.assertEqual(actual[k],r['orders'][0][k])
        charges=matching.costs(actual['rule'],a['spec']['fees'],'buy',Decimal('10'),1000)
        self.assertEqual(actual['fees'],charges['fees'])

    def test_reservations_cash_hold_cap_self_trade_and_cancel(self):
        a=begin(hold=1)
        def result(x,code):
            self.assertEqual(latest(x)['rows'][0]['trade']['result'],code)
            return x
        x=result(send(a,A,5000),'cash')
        x=result(send(x,A,110),'lot')
        x=result(send(x,H),'market')
        x=result(send(x,A,100,'11.1'),'band')
        x=result(send(x,A,100,'10.001'),'tick')
        x=result(send(x,A,100,'10','sell'),'unavailable')
        x=send(x,A,4000)
        x=result(send(x,A,1100),'cash')
        x=result(send(x,B,100,'9.5'),'holdCap')
        x=result(send(x,A,100,'10','sell'),'cross')
        key=x['state']['pending'][0]['id']
        x=command(x,'Cancel',orderId=key)
        self.assertEqual(x['free'],'50000.00')
        self.assertEqual(x['count'],11)
        self.assertEqual(len(x['history']),10)
        self.assertEqual(paper_call('Read',account=x['account'],offset=10)['history'][0]['number'],1)
        self.assertEqual(latest(command(x,'Match'))['report'],None)

    def test_weight_includes_outstanding_buys(self):
        a=send(begin(cap=10),A,400)
        b=send(a,A,200)
        self.assertEqual(latest(b)['rows'][0]['trade']['result'],'weightCap')
        self.assertEqual(b['free'],a['free'])
        self.assertEqual(len(b['state']['pending']),1)

    def test_sell_reservation_partial_sale_and_cancel(self):
        a=advance(command(send(begin(participation=2),A,2000),'Match'))
        b=send(a,A,1700,'10.5','sell')
        self.assertEqual(b['sellable'][A],300)
        c=send(b,A,400,'10.5','sell')
        self.assertEqual(latest(c)['rows'][0]['trade']['result'],'unavailable')
        d=command(c,'Cancel',orderId=b['state']['pending'][0]['id'])
        self.assertEqual(d['sellable'][A],2000)
        self.assertEqual(d['free'],a['free'])

    def test_retries_are_durable_even_after_advance(self):
        a=begin()
        b=send(a,A,500)
        self.assertTrue(send(a,A,500)['duplicate'])
        with self.assertRaisesRegex(ValueError,'账户已变化'):
            send(a,A,600)
        c=command(b,'Match')
        self.assertTrue(command(b,'Match')['duplicate'])
        with self.assertRaisesRegex(ValueError,'已结算'):
            command(c,'Match')
        d=advance(c)
        for duplicate in [send(a,A,500),command(b,'Match'),advance(c),
                          paper_call('Create',run=a['spec']['run'],side='trial',slot=1,confirm=True)]:
            self.assertTrue(duplicate['duplicate'])
            self.assertEqual(duplicate['head'],d['head'])
            self.assertEqual(duplicate['count'],3)
        self.assertEqual(read(a),d)
        with self.assertRaises(ValueError):
            paper_call('Match',account=d['account'],sample=a['state']['sample'],expected=d['head'],confirm=True)

    def test_parallel_matching_exactly_once(self):
        b=send(begin(),A,1300)
        args=dict(op='investPaperMatch',scene='invest',practice=False,confirm=True,account=b['account'],
                  sample=b['state']['sample'],expected=b['head'])
        with patch.object(store,'clock',return_value=END),ThreadPoolExecutor(4) as pool:
            results=list(pool.map(desk.action,[args]*4))
        self.assertEqual(sum(not x['duplicate'] for x in results),1)
        self.assertEqual(len({x['head'] for x in results}),1)
        self.assertEqual(read(b)['count'],2)
        self.assertEqual(read(b)['state']['positions'],{A:1000})

    def test_real_process_restart_and_pending_cancellation(self):
        b=send(send(begin(),A,500),A,800)
        script="""import desk,json,sys
from pathlib import Path
desk.DATA=Path(sys.argv[1])
print(json.dumps(desk.action(json.loads(sys.argv[2]))))"""
        def child(op,**kw):
            msg=dict(op='investPaper'+op,account=b['account'],practice=False,scene='invest',**kw)
            return json.loads(subprocess.check_output([sys.executable,'-B','-c',script,str(desk.DATA),json.dumps(msg)],
                                                       cwd=Path(__file__).parent))
        self.assertEqual(child('Read'),b)
        cancelled=command(b,'Cancel',orderId=b['state']['pending'][0]['id'])
        self.assertEqual(len(child('Read')['state']['pending']),1)
        replay=command(b,'Cancel',orderId=b['state']['pending'][0]['id'])
        self.assertTrue(replay['duplicate'])
        self.assertEqual(command(cancelled,'Match')['state']['positions'],{A:800})

    def test_strategy_plan_has_no_fill_until_confirmed(self):
        a=begin(cap=30,hold=1)
        with patch.object(matching.Evidence,'opening',side_effect=AssertionError):
            plan=command(a,'Plan')
            self.assertEqual(plan['orders'],[order(A,1400,'10.0')])
            self.assertEqual(read(a)['count'],0)
            with self.assertRaises(ValueError):
                command(a,'Submit',plan='0'*64)
            b=command(a,'Submit',plan=plan['digest'])
        self.assertEqual(b['state']['cash'],a['state']['cash'])
        self.assertEqual(latest(b)['plan']['version'],a['spec']['version'])
        self.assertEqual(b['state']['pending'][0]['order'],plan['orders'][0])
        with self.assertRaises(ValueError):
            command(b,'Plan')

    def test_strategy_plan_uses_version_and_rebalance_dates(self):
        cfg=config(series())
        cfg['trial']['step']=2
        r=save(cfg)['report']
        a=paper_call('Create',slot=1,run=r['digest'],side='trial',confirm=True)
        self.assertEqual(a['spec']['version'],r['versions']['trial'])
        plan=command(a,'Plan')
        self.assertEqual(plan['orders'],r['steps'][0]['trial']['match']['input']['orders'])
        b=advance(command(command(a,'Submit',plan=plan['digest']),'Match'))
        with self.assertRaisesRegex(ValueError,'调仓日'):
            command(b,'Plan')

    def test_changed_code_blocks_mutations_but_preserves_read_and_cancel(self):
        a=send(begin())
        with patch.object(strategy,'code_version',return_value='0'*64):
            self.assertFalse(read(a)['compatible'])
            with self.assertRaisesRegex(ValueError,'版本'):
                command(a,'Match')
            self.assertFalse(command(a,'Cancel',orderId=a['state']['pending'][0]['id'])['state']['pending'])

    def test_independent_balances_zone_and_no_vault_or_outbound(self):
        a=begin()
        b=paper_call('Create',slot=2,run=a['spec']['run'],side='trial',confirm=True)
        with store.connect() as db:
            db.execute("INSERT INTO notes VALUES(?,NULL,'','','ledger','{}')",(vault.ID,))
        with patch.object(vault,'session',side_effect=AssertionError),patch.object(vault,'read',side_effect=AssertionError), \
                patch('socket.socket.connect',side_effect=AssertionError):
            pending=send(a)
            with self.assertRaises(ValueError):
                command(b,'Cancel',orderId=pending['state']['pending'][0]['id'])
            command(pending,'Match')
            self.assertEqual(b,read(b))
            for kwargs in (dict(practice=True),dict(practice=1),dict(scene='read')):
                with self.assertRaises(ValueError):
                    desk.action({**dict(op='investPaperRead',scene='invest',practice=False,account=a['account']),**kwargs})
        with store.connect() as db:
            self.assertEqual(db.execute("SELECT payload FROM notes WHERE id=?",(vault.ID,)).fetchone()[0],'{}')
        self.assertEqual(len(paper_call('List')['items']),2)

    def test_reject_untrusted_fields_and_unconfirmed_actions(self):
        a=begin()
        payload=dict(account=a['account'],expected=a['head'],sample=a['state']['sample'],order=order(),confirm=True)
        for extra in (dict(cash='1'),dict(positions={}),dict(token='private'),dict(route='live'),dict(confirm=1),
                      dict(confirm=False),dict(order={}),dict(order=None),dict(order=order(A,True)),
                      dict(order=dict(order(),account='real')),dict(order=order(A,0)),dict(orders=[])):
            with self.subTest(extra=extra),self.assertRaises(ValueError):
                paper_call('Submit',**{**payload,**extra})
        self.assertEqual(read(a),a)

    def test_missing_print_never_uses_later_revision_or_daily_bar(self):
        r=save(config(series(3,omit=DATES[3])))['report']
        a=paper_call('Create',slot=1,run=r['digest'],side='trial',confirm=True)
        b=send(a)
        ingest(fact('auction','10:2000',A,DATES[3],at(DATES[3],'09:25').isoformat()),when=END)
        c=command(b,'Match')
        self.assertEqual(latest(c)['report']['orders'][0]['result'],'noPrint')
        self.assertFalse(c['state']['positions'])
        self.assertEqual(c['free'],a['free'])

    def test_during_auction_halt_and_early_match(self):
        sample=prepare()
        opening()
        cfg=config([sample])
        with patch.object(store,'clock',return_value=clock('09:19')):
            r=call('investStrategyRun',config=cfg)
            call('investStrategySave',config=cfg,confirm=True,expected=r['digest'])
            args=dict(scene='invest',practice=False,confirm=True)
            a=desk.action(dict(args,op='investPaperCreate',slot=1,run=r['digest'],side='trial'))
            b=desk.action(dict(args,op='investPaperSubmit',sample=sample,order=order(A,100,'6'),
                               expected=a['head'],account=a['account']))
            with self.assertRaisesRegex(ValueError,'观测窗口'):
                desk.action(dict(args,op='investPaperMatch',sample=sample,expected=b['head'],account=a['account']))
        ingest(fact('status','halted',A,DATES[3]),when=clock('09:21'))
        c=command(b,'Match')
        self.assertEqual(latest(c)['report']['orders'][0]['result'],'halted')
        self.assertEqual(c['state']['cash'],a['free'])

    def test_cannot_skip_advance_or_change_frozen_sequence(self):
        a=begin()
        with self.assertRaises(ValueError):
            command(a,'Advance',next=a['spec']['samples'][1])
        b=command(a,'Match')
        for sample in (a['state']['sample'],a['spec']['samples'][2]):
            with self.assertRaises(ValueError):
                command(b,'Advance',next=sample)
        self.assertEqual(advance(b)['state']['day'],1)

    def test_single_sample_can_continue_through_new_freezes(self):
        ids=series()
        r=save(config(ids[:1]))['report']
        a=paper_call('Create',slot=1,run=r['digest'],side='base',confirm=True)
        b=command(send(a),'Match')
        self.assertEqual([x['id'] for x in b['next']],[ids[1]])
        with self.assertRaises(ValueError):
            command(b,'Advance',next=ids[2])
        self.assertEqual(advance(b)['state']['sample'],ids[1])

    def test_partial_sell_releases_unsold_quantity_and_charges_only_actual_fill(self):
        x=advance(command(send(begin(),A,1000),'Match'))
        y=advance(command(send(x,A,1000,'10.5'),'Match'))
        self.assertEqual(y['sellable'][A],2000)
        placed=send(y,A,1800,'10.4','sell')
        self.assertEqual(placed['sellable'][A],200)
        sold=command(placed,'Match')
        t=latest(sold)['report']['orders'][0]
        self.assertEqual((t['executed'],t['expired'],t['fees']['stamp']),(1000,800,'5.20'))
        self.assertEqual(sold['sellable'],{A:1000})
        self.assertEqual(Decimal(sold['free']),Decimal(y['free'])+Decimal(t['net']))

    def test_racing_cancellation_and_execution_have_one_winner(self):
        b=send(begin(),A,1000)
        base=dict(scene='invest',practice=False,confirm=True,account=b['account'],
                  sample=b['state']['sample'],expected=b['head'])
        actions=[dict(base,op='investPaperMatch'),
                 dict(base,op='investPaperCancel',orderId=b['state']['pending'][0]['id'])]
        def attempt(d):
            try:
                return desk.action(d)
            except ValueError as exc:
                self.assertIn('账户已变化',str(exc))
        with patch.object(store,'clock',return_value=END),ThreadPoolExecutor(2) as pool:
            results=list(pool.map(attempt,actions))
        winner,=[x for x in results if x]
        self.assertEqual(winner,read(b))
        self.assertEqual(winner['count'],2)
        self.assertFalse(winner['state']['pending'])
        self.assertEqual(winner['reserved'],'0.00')
        self.assertEqual(winner['free'],'50000.00' if winner['state']['phase']=='ready' else '39994.90')

    def test_strategy_orders_reflect_frozen_quality_value_signals_and_distinct_balances(self):
        from test_invest_strategy import financials
        ids=series()
        financials(self)
        r=save(config(ids,momentum=0,volatility=0,quality=50,value=50))['report']
        accounts=[paper_call('Create',slot=1,run=r['digest'],side=side,confirm=True) for side in strategy.SIDES]
        plans=[command(a,'Plan') for a in accounts]
        self.assertEqual([p['selected'] for p in plans],[[A],[B]])
        for spec,p in zip(strategy.SIDES,plans):
            self.assertEqual(p['orders'],r['steps'][0][spec]['match']['input']['orders'])
        command(command(accounts[0],'Submit',plan=plans[0]['digest']),'Match')
        self.assertEqual(read(accounts[1]),accounts[1])

    def test_unavailable_previous_holding_cannot_be_silently_dropped(self):
        r=save(config(series(exit_day=DATES[3])))['report']
        a=paper_call('Create',slot=1,run=r['digest'],side='base',confirm=True)
        b=command(send(a),'Match')
        with self.assertRaisesRegex(ValueError,'调出'):
            advance(b)
        self.assertEqual(read(a)['state']['positions'],{A:100})
        self.assertEqual(read(a)['head'],b['head'])

    def test_auction_changes_after_cutoff_do_not_change_prior_receipt(self):
        a=send(begin(),A,1200)
        b=command(a,'Match')
        ingest(fact('auction','9.5:1000000',A,DATES[3],at(DATES[3],'09:25').isoformat()),when=END)
        self.assertEqual(read(a),b)
        self.assertTrue(command(a,'Match')['duplicate'])
        raw=store.archive(desk.root())
        with patch.object(desk,'DATA',desk.DATA/'restored'):
            store.restore(desk.DATA,raw)
            self.assertEqual(read(a),b)

    def test_rollback_pending_restore_and_archive_tampering(self):
        a=send(begin(),A,1500)
        with patch.object(store,'LIMIT',5),self.assertRaisesRegex(ValueError,'备份容量'):
            command(a,'Match')
        self.assertEqual(read(a),a)
        pending=store.archive(desk.root())
        b=advance(command(a,'Match'))
        c=send(b,A,500,'10.5','sell')
        raw=store.archive(desk.root())
        for i,(doc,expected) in enumerate([(pending,a),(raw,c)]):
            with patch.object(desk,'DATA',desk.DATA/str(i)):
                store.restore(desk.DATA,doc)
                self.assertEqual(read(expected),expected)
                self.assertEqual(command(expected,'Match')['state']['positions'][A],1000 if not i else 500)
        for what in ('tail','first','cash','account','source','outOfOrder'):
            data=json.loads(raw)
            events=[row for row in data['notes'] if row[4]==paper.EVENT]
            if what=='cash':
                events[1][5]=events[1][5].replace('39994.90','39995.90')
            elif what=='outOfOrder':
                notes=data['notes']
                i,j=notes.index(events[0]),notes.index(events[1])
                notes[i],notes[j]=notes[j],notes[i]
            elif what in ('tail','first'):
                data['notes'].remove(events[-1 if what=='tail' else 0])
            else:
                kind=paper.ACCOUNT if what=='account' else strategy.KIND
                data['notes'].remove(next(row for row in data['notes'] if row[4]==kind))
            with self.subTest(what=what),self.assertRaisesRegex(ValueError,'模拟账户'):
                store.restore(desk.DATA/what,json.dumps(data))
