"""Strict historical samples use only the temporary market database and synthetic releases."""
import json
from datetime import datetime, timedelta
from unittest.mock import patch

import desk
import invest_store as store
from test_invest_statements import A, H, Local, NOW, call, mainland

B = '000001.SZ'
C = '000002.SZ'
DAYS = ['2026-05-15','2026-05-18','2026-05-19']
HEADER = 'kind,date,code,value,published,source\n'
EARLY = NOW - timedelta(days=10)
LATE = NOW + timedelta(days=2)


def fact(kind,value,code='',day=DAYS[0],published='2026-05-08',source='合成公告 #1'):
    return ','.join((kind,day,code,value,published,source))


def request(op='investSample',**params):
    return call(op,**dict(dict(market='CN',pool='小样本',until=NOW.isoformat(),span=2),**params))


def ingest(*rows,when=EARLY,**params):
    with patch.object(store,'clock',return_value=when):
        data = dict(csv=HEADER+'\n'.join(rows),**params)
        preview = request('investSamplePreview',**data)
        return request('investSampleImport',**data,expected=preview['digest'],confirm=True)


def quote(code=A,values=(10,12,6),when=None):
    with store.connect() as db:
        for day,price in zip(DAYS,values):
            at = when or datetime.fromisoformat(day+'T17:00:00+08:00')
            store.write_prices(db,code,[(day,price,price,price,price,100)],'样本',at.isoformat())


def seed(code=A,market='CN',extra=()):
    days = [fact('calendar','closed' if n in (16,17) else 'open',day=f'2026-05-{n}') for n in range(15,20)]
    ingest(*days,fact('member','in',code),fact('status','trading',code),
           fact('count','1',day=DAYS[-1]),*extra,market=market)
    quote(code)


class Samples(Local):
    def test_frozen_signals_survive_late_inputs_and_archive(self):
        seed(extra=[fact('action','split:0.5',A,DAYS[-1])])
        before = request()
        row = before['rows'][0]
        self.assertEqual([x['close'] for x in row['bars']],[10,12,6])
        self.assertEqual([x['factor'] for x in row['bars']],[.5,.5,1])
        self.assertAlmostEqual(row['signal']['momentum'],.2)
        self.assertAlmostEqual(row['signal']['volatility'],.1)
        frozen = request('investSampleFreeze',expected=before['digest'],confirm=True)
        with patch.object(store,'clock',return_value=LATE):
            self.ingest()
            quote(values=(15,12,9),when=LATE)
            ingest(fact('status','delisted',A),fact('status','halted',B),fact('member','in',B),
                   fact('calendar','closed',day=DAYS[-1]),fact('action','split:0.3',A,DAYS[-1]),when=LATE)
            self.assertEqual(request(),before)
            self.assertEqual(call('investSampleRead',id=frozen['id'])['sample'],before)
            with store.connect() as db:
                db.execute('UPDATE instruments SET active=0')
            self.assertEqual(request(),before)
            raw = store.archive(desk.root())
            with patch.object(desk,'DATA',desk.DATA/'restore'):
                store.restore(desk.DATA,raw)
                self.assertEqual(request(),before)
                self.assertEqual(call('investSampleRead',id=frozen['id']),frozen)

    def test_inactive_untracked_and_exited_members_are_not_dropped(self):
        seed(extra=[fact('member','in',B),fact('status','halted',B),
                    fact('member','in',C),fact('status','delisted',C,DAYS[-1])])
        with store.connect() as db:
            db.execute('UPDATE instruments SET active=0')
        packet = request()
        rows = {r['code']:r for r in packet['rows']}
        self.assertIsNotNone(rows[A]['signal'])
        self.assertIn('停牌',rows[B]['reason'])
        self.assertIn('退市',rows[C]['reason'])
        self.assertTrue(packet['bias'])
        self.assertFalse(packet['ranked'])
        ingest(fact('member','out',A,DAYS[-1]),when=NOW)
        self.assertIn('调出',next(x for x in request()['rows'] if x['code']==A)['reason'])

    def test_calendar_hk_half_day_and_signal_clock(self):
        seed(H,'HK')
        ingest(fact('calendar','half',day=DAYS[-1]),market='HK',when=NOW-timedelta(hours=8))
        def at(t):
            return request(market='HK',until=DAYS[-1]+'T'+t+':00+08:00')
        self.assertIn('尚未收盘',at('11:59')['issues'][0])
        after = at('12:00')
        self.assertEqual(after['calendar'][-1]['sessions'],[['09:30','12:00']])
        self.assertEqual(after['calendar'][-1]['revision'],2)
        self.assertEqual(after['rows'][0]['bars'][-1]['date'],DAYS[1])
        self.assertIsNone(after['rows'][0]['signal'])
        self.assertEqual(at('17:00')['ranked'],[H])
        self.assertEqual(at('09:00')['calendar'][-1]['value'],'open')
        self.assertFalse(request()['rows'])

    def test_incomplete_calendar_does_not_bridge_a_gap(self):
        ingest(fact('calendar','open',day=DAYS[-1]),fact('calendar','open'),
               fact('member','in',A),fact('status','trading',A))
        quote()
        packet = request()
        self.assertEqual(packet['calendar'][0],dict(date=DAYS[1],value='missing',sessions=[]))
        self.assertIsNone(packet['rows'][0]['signal'])
        ingest(fact('calendar','closed',day=DAYS[-1]),when=NOW)
        self.assertIn('信号日休市',request()['issues'])
        self.assertFalse(request()['ranked'])

    def test_imported_plan_is_versioned_and_never_backdated(self):
        plan = request('investSamplePlan',year=2026,market='HK')['csv']
        self.assertIn('calendar,2026-12-24,,half,-',plan)
        self.assertIn('calendar,2026-12-25,,closed,-',plan)
        ingest(*plan.splitlines()[1:],when=NOW,market='HK')
        self.assertEqual(request(market='HK')['calendar'][-1]['value'],'open')
        self.assertEqual(request(market='HK',until=EARLY.isoformat())['calendar'][-1]['value'],'missing')
        with self.assertRaises(ValueError):
            request('investSamplePlan',year=2026,market='HK')
        with self.assertRaises(ValueError):
            request('investSamplePlan',year=1995)

    def test_acquisition_publication_and_effective_days_are_distinct(self):
        seed()
        before = request()
        ingest(fact('member','out',A,'2026-05-20'),fact('action','cash:0.7',A,'2026-05-21'),
               fact('status','delisted',A,'2026-06-01'),when=NOW)
        self.assertEqual(before,request())
        ingest(fact('action','cash:0.9',A,DAYS[-1],DAYS[-1]),when=NOW)
        self.assertEqual(before,request())
        ingest(fact('status','halted',A,DAYS[-1],DAYS[-1]+'T16:00:00+08:00'),when=NOW)
        self.assertEqual(request(until=(NOW-timedelta(seconds=1)).isoformat())['ranked'],[A])
        self.assertFalse(request()['ranked'])
        self.assertIsNone(request()['rows'][0]['signal'])

    def test_missing_coverage_or_status_blocks_ranking(self):
        seed()
        ingest(fact('member','in',B),when=NOW)
        rows = request()
        self.assertTrue(rows['bias'])
        self.assertIn('状态待核',next(x['reason'] for x in rows['rows'] if x['code']==B))
        self.assertFalse(rows['ranked'])
        ingest(fact('member','in',A),pool='另一个池',when=NOW)
        other = request(pool='另一个池')
        self.assertIsNone(other['coverage'])
        self.assertFalse(other['ranked'])
        self.assertEqual(len(other['rows']),1)
        self.assertEqual(request(pool='无成分')['rows'],[])

    def test_bar_for_never_tracked_security_and_source_conflicts(self):
        seed()
        bars = [fact('bar',f'{p}:{p}:{p}:{p}:500',B,dt,dt+'T16:00:00+08:00') for p,dt in zip((1,2,3),DAYS)]
        ingest(*bars,fact('member','in',B),fact('status','trading',B),
               fact('count','2',day=DAYS[-1]),when=NOW)
        self.assertEqual(request()['ranked'],[B,A])
        with store.connect() as db:
            self.assertFalse(db.execute('SELECT 1 FROM instruments WHERE code=?',(B,)).fetchone())
        ingest(fact('bar','9:10:9:9:500',A,DAYS[0],DAYS[0]),when=NOW)
        packet = request()
        self.assertIn('来源冲突',next(x['reason'] for x in packet['rows'] if x['code']==A))
        self.assertFalse(packet['ranked'])

    def test_visible_ex_notice_requires_a_factor_and_keeps_raw_values(self):
        seed()
        with store.connect() as db:
            store.write_event(db,A,'ex-'+DAYS[1],dict(date=DAYS[1],time='00:00',
                title='除权除息',kind='公司',source='样本',text='提示'),'date')
        self.assertIn('缺少已核因子',request()['rows'][0]['reason'])
        ingest(fact('action','unknown',A,DAYS[1]),when=NOW)
        self.assertFalse(request()['ranked'])
        ingest(fact('action','cash:0.8',A,DAYS[1]),fact('action','split:0.5',A,DAYS[-1]),when=NOW)
        row = request()['rows'][0]
        self.assertEqual([x['factor'] for x in row['bars']],[.4,.5,1])
        self.assertEqual([x['close'] for x in row['bars']],[10,12,6])
        self.assertEqual(row['actions'][0]['revision'],2)
        self.assertEqual(row['notices'][0]['title'],'除权除息')

    def test_statement_revision_and_same_day_release(self):
        seed()
        tables = mainland()
        tables[0][0]['UPDATE_DATE'] = DAYS[-1]
        self.ingest(tables)
        old = request()
        self.assertEqual(old['rows'][0]['income']['term'],'2024-12-31')
        with patch.object(store,'clock',return_value=LATE):
            self.ingest()
            self.assertEqual(request(),old)

    def test_halt_resume_zero_volume_and_legacy_unknown_time(self):
        seed()
        ingest(fact('status','halted',A,DAYS[1]),fact('status','trading',A,DAYS[-1]),when=NOW)
        self.assertIn('窗口内停牌',request()['rows'][0]['reason'])
        ingest(fact('status','trading',A,DAYS[1]),when=NOW)
        self.assertEqual(request()['ranked'],[A])
        with store.connect() as db:
            db.execute("UPDATE prices SET fetched='' WHERE day=?",(DAYS[0],))
            db.execute('UPDATE prices SET volume=0 WHERE day=?',(DAYS[1],))
        result = request()
        self.assertIn('零成交',result['rows'][0]['reason'])
        self.assertIn('无当时可用原价',result['rows'][0]['reason'])
        self.assertFalse(result['ranked'])

    def test_preview_confirmation_conflicts_and_practice_scope(self):
        row = fact('member','in',A)
        data = dict(csv=HEADER+row)
        ticket = request('investSamplePreview',**data)['digest']
        for change in [dict(confirm=False),dict(practice=True),dict(csv=HEADER+fact('member','out',A))]:
            with self.assertRaises(ValueError):
                request('investSampleImport',**{**data,'confirm':True,'expected':ticket,**change})
        self.assertFalse(request()['rows'])
        seed()
        with self.assertRaises(ValueError):
            request('investSampleImport',expected=ticket,confirm=True,**data)
        self.assertEqual(ingest(row,when=NOW)['unchanged'],1)
        before = request()
        self.assertFalse(request(practice=True)['rows'])
        freeze = dict(expected=before['digest'],confirm=True)
        saved = request('investSampleFreeze',**freeze)
        self.assertEqual(request('investSampleFreeze',**freeze),saved)
        self.assertEqual(len(call('investSampleList')['items']),1)
        self.assertEqual(call('investSampleList',practice=True)['items'],[])
        with self.assertRaises(ValueError):
            call('investSampleRead',practice=True,id=saved['id'])
        ingest(fact('member','out',A),when=NOW)
        with self.assertRaises(ValueError):
            request('investSampleFreeze',**freeze)
        self.assertEqual(call('investSampleRead',id=saved['id'])['sample'],before)

    def test_reject_invalid_input_and_no_partial_commit(self):
        row = fact('member','in',A)
        for bad in [row,fact('status','trading',H),fact('calendar','half'),fact('count','-1'),
                    fact('status','halted',A,published='2027-01-01'),fact('action','split:0',A),
                    fact('member','in','000300.SH'),fact('bar','8:7:6:6:500',A),
                    fact('status','trading',A,published='2026-05-01T12:00:00')]:
            with self.assertRaises(ValueError):
                ingest(row,bad)
        self.assertEqual(request()['rows'],[])
        for change in [dict(span=True),dict(span=251),dict(weight=101),dict(scene='read'),
                       dict(practice=0),dict(until=LATE.isoformat()),dict(until='2026-05-19')]:
            with self.assertRaises(ValueError):
                request(**change)

    def test_restore_rejects_tampered_sample_and_calendar(self):
        seed()
        request('investSampleFreeze',expected=request()['digest'],confirm=True)
        raw = store.archive(desk.root())
        for kind in ['sample-input-v1','sample-frozen-v1']:
            data = json.loads(raw)
            record = next(x for x in data['notes'] if x[4]==kind)
            record[5] = record[5].replace('合成公告','被篡改')
            dest = desk.DATA/kind
            with self.assertRaises(ValueError):
                store.restore(dest,json.dumps(data))
            with store.connect(dest) as db:
                self.assertEqual(db.execute('SELECT count(*) FROM notes').fetchone()[0],0)

    def test_calendar_disputed_closure_stops_signal(self):
        seed()
        with store.connect() as db:
            store.write_prices(db,A,[('2026-05-16',11,11,11,11,200)],'合成日线',NOW.isoformat())
        packet = request()
        row = packet['rows'][0]
        self.assertIn('休市日存在成交',row['reason'])
        self.assertEqual(row['conflicts'][0]['local']['volume'],200)
        self.assertIsNone(row['bars'][0]['adjusted'])
        self.assertFalse(packet['ranked'])

    def test_version_trace_contains_no_later_prices_or_calendar(self):
        seed()
        old = request(until=(NOW-timedelta(seconds=1)).isoformat())
        quote(values=(9,12,6),when=NOW)
        ingest(fact('calendar','open',day=DAYS[-1],source='新版日历'),
               fact('member','out',A,'2026-05-16'),fact('member','in',A,'2026-05-18'),when=NOW)
        sample = request()
        row = sample['rows'][0]
        self.assertEqual(row['bars'][0]['earlier'][0]['close'],10)
        self.assertEqual(row['bars'][0]['close'],9)
        self.assertEqual([x['value'] for x in row['previous']],['in','out'])
        self.assertEqual(sample['calendar'][-1]['earlier'][0]['version'],old['calendar'][-1]['version'])
        self.assertEqual(request(until=old['until']),old)

    def test_backup_limit_rolls_back_input_and_freeze(self):
        seed()
        old = request()
        with patch.object(store,'LIMIT',100):
            with self.assertRaisesRegex(ValueError,'备份容量'):
                ingest(fact('member','out',A),when=NOW)
            with self.assertRaisesRegex(ValueError,'备份容量'):
                request('investSampleFreeze',expected=old['digest'],confirm=True)
        self.assertEqual(request(),old)
        self.assertEqual(call('investSampleList')['items'],[])
