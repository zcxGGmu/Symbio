"""Private calendar reports, evidence, reversible feedback and anonymous review."""
from datetime import timedelta
import json
from unittest.mock import patch

import desk
import invest_filings as filings
import invest_store as store
import restore_backup
from ai_mock import mock_text
from investment import retrospective as retro
from test_invest_ledger import CODE, entry, trade
from test_invest_portfolio import quote
from test_invest_store import NOW
from test_invest_thesis_review import ReviewCase


def reply(**options):
    obj = dict(group='G1',refs=['G1.E1'],test='B',question='复查日是否定得太早？',
               counter='是否在其他地方完成了记录？')
    return json.dumps([dict(obj,**options)],ensure_ascii=False)


def groups(report):
    return {x['kind']:x for x in report['groups']}


class CalendarReports(ReviewCase):
    def plan(self,**args):
        return self.call('Retro',**args)['report']

    def update(self,name,**options):
        r = self.call('Retro'+name,**options)
        self.request.update(rev=r['rev'])
        return r

    def feedback(self,report,target,tag,**options):
        result = self.update('Feedback',target=target,tag=tag,confirm=True,snapshot=report['snapshot'],**options)
        return result['report']

    def offer(self):
        snap = self.plan()['snapshot']
        preview = self.call('RetroPreview',snapshot=snap)
        return preview,dict(ticket=preview['ticket'],snapshot=snap)

    def test_gain_does_not_erase_missed_deadline_and_counterexample(self):
        idea = self.thesis(due='2026-05-17')
        quote(10,'2026-05-15')
        quote(12)
        f = self.reports(cash=True)
        r = self.plan()
        self.assertEqual(r['period']['start'],'2026-05-18')
        self.assertEqual(r['totals'],dict(CNY='200.00'))
        pos = r['positions'][CODE]
        self.assertEqual((pos['gain'],pos['state'],pos['late']),('200.00','支持',True))
        self.assertEqual(pos['parts'][0]['before']['mark']['day'],'2026-05-15')
        self.assertEqual(set(groups(r)),{'late','support','counter'})
        row = groups(r)['support']['rows'][0]
        self.assertEqual(r['chains'][row['idea']][row['version']-1]['digest'],idea['digest'])
        fact = r['facts'][row['fact']]
        self.assertEqual(fact['refs'][0]['digest'],f['digest'])
        self.assertEqual(fact['refs'][0]['text'],'营业收入 1100 1000')
        self.assertEqual(fact['published'][:10],'2026-05-18')
        self.assertEqual(row['day'],'2026-05-19')
        self.assertEqual(r,self.plan())

    def test_loss_can_coexist_with_supported_logic_and_periods_have_cutoffs(self):
        quote(10,'2026-05-15')
        quote(9)
        self.thesis()
        self.reports()
        r = self.plan()
        self.assertEqual(r['totals']['CNY'],'-100.00')
        self.assertEqual(r['positions'][CODE]['state'],'支持')
        self.assertNotIn('late',groups(r))
        past = self.plan(day='2026-05-11')
        self.assertEqual(past['period']['end'],'2026-05-17')
        self.assertFalse(past['period']['partial'])
        self.assertFalse(past['facts'] or past['accounts'])
        self.assertFalse(self.plan(day='2026-05-01')['chains'])
        m = self.plan(unit='month')
        self.assertEqual(m['period']['start'],'2026-05-01')
        self.assertTrue(m['period']['partial'])
        self.assertEqual(m['totals'],dict(CNY='-102.00'))
        feb = self.plan(unit='month',day='2024-02-14')['period']
        self.assertEqual((feb['end'],feb['following']),('2024-02-29','2024-03-01'))
        for bad in [dict(unit='year'),dict(day='2026-05-20')]:
            with self.assertRaises(ValueError):
                self.plan(**bad)

    def test_closed_position_deposits_dividends_fees_and_hkd_not_combined(self):
        quote(10,'2026-05-15')
        self.post(entry('deposit',18,amount='999'),entry('dividend',18,code=CODE,amount='12',tax='2'),
                  trade('sell','100','12','1',19),entry('fee',19,amount='3'))
        self.account('另一币种','HKD')
        self.post(trade('opening',code='00700.HK'))
        r = self.plan()
        self.assertEqual(r['totals'],dict(CNY='206.00',HKD=None))
        self.assertEqual(r['positions'][CODE]['gain'],'209.00')
        self.assertEqual(float(r['positions'][CODE]['qty']),0)
        a = r['accounts'][0]
        self.assertEqual((a['fees'],a['flows'],a['dividends']),('4.00','999.00','10.00'))
        self.assertEqual(len(a['trades']),4)
        for day,price in [('2026-05-17','10'),('2026-05-19','9.25')]:
            self.change('Mark',day=day,price=price,code='00700.HK')
        self.assertEqual(self.plan()['totals'],dict(CNY='206.00',HKD='-75.00'))

    def test_two_dated_counterexamples_with_later_decisions_and_point_in_time_replay(self):
        self.thesis(topic='回购',support='公告落实与终止')
        self.pdf('cn-AN301','股份回购公告','2026-05-18',[['公司已终止股份回购方案。']])
        self.decide(self.call('Focus'))
        with patch.object(store,'clock',return_value=NOW+timedelta(days=16)):
            self.pdf('cn-AN302','股份回购公告','2026-06-03',[['本公司已取消股份回购。']])
            self.decide(self.call('Focus'),reason='本人等待第二次说明')
            r = self.plan(unit='month')
            g = groups(r)['hold']
            self.assertEqual(g['days'],2)
            self.assertEqual([(x['version'],x['action'],x['current']) for x in g['rows']],
                             [(2,3,True),(1,2,False)])
            self.assertIn('维持',self.call('Focus')['retro']['attention'])
            earlier = self.plan(unit='month',day='2026-05-31')
            self.assertFalse(groups(earlier)['hold']['repeated'])
            self.assertNotIn('本人等待第二次说明',json.dumps(earlier,ensure_ascii=False))
            self.assertNotIn('cn-AN302',str(earlier))

    def test_repeated_days_not_duplicate_pdfs_and_undo_feedback(self):
        self.thesis(due='2026-05-16')
        self.thesis(due='2026-05-17',logic='另一条独立判断')
        self.reports(sales=990)
        r = self.plan()
        g = groups(r)
        self.assertEqual((g['late']['days'],len(g['weak']['rows']),g['weak']['days']),(2,2,1))
        self.assertEqual(self.call('Focus')['retro']['repeated'],1)
        self.assertEqual(self.call('Focus')['retro']['attention'],g['late']['title'])
        target = g['late']['rows'][0]['id']
        for tag in ('重复','误报','证据不足'):
            r = self.feedback(r,target,tag)
            self.assertFalse(groups(r)['late']['repeated'])
            r = self.feedback(r,target,'撤销反馈')
            self.assertTrue(groups(r)['late']['repeated'])
        r = self.feedback(r,target,'有用')
        r = self.feedback(r,'late','暂停提醒')
        self.assertNotIn('late',[x['kind'] for x in retro.material(r)[1].values()])
        self.assertEqual(self.call('Focus')['retro']['repeated'],0)
        r = self.feedback(r,'late','恢复提醒')
        self.assertEqual(self.call('Focus')['retro']['repeated'],1)
        r = self.feedback(r,'weak','优先复查',note='核对我的独立记录')
        self.assertEqual(r['groups'][0]['kind'],'weak')
        self.assertEqual(self.call('Retro')['plans'][0]['note'],'核对我的独立记录')
        self.feedback(r,'weak','撤销偏好')
        self.assertFalse(self.call('Retro')['plans'])
        self.assertEqual(len(self.call('Retro')['feedback']),11)

    def test_same_day_buys_backfills_and_no_inference_after_the_fact(self):
        self.post(entry('deposit',16,amount='6000'),trade(day=17),trade(day=19),trade(day=19))
        g = groups(self.plan())['missing']
        self.assertEqual((len(g['rows']),g['days'],g['repeated']),(3,1,False))
        self.assertTrue(g['rows'][-1]['backfill'])
        self.thesis()
        self.assertNotIn('missing',groups(self.plan()))

    def test_frozen_decision_and_gap_if_prior_pages_cannot_be_verified(self):
        idea = self.thesis()
        self.reports(sales=990)
        decided = self.decide(self.call('Focus'))
        r = self.plan()
        row = groups(r)['hold']['rows'][0]
        series = r['chains'][row['idea']]
        self.assertEqual(series[row['version']-1]['digest'],idea['digest'])
        self.assertEqual(series[row['action']-1]['reason'],decided['reason'])
        self.assertEqual(r['facts'][row['fact']]['state'],'削弱')
        saved = self.update('Save',snapshot=r['snapshot'],confirm=True)['saved']
        self.feedback(r,row['id'],'误报')
        with patch.object(filings,'verified_pages',side_effect=ValueError('bad')):
            missing = self.plan()
            self.assertFalse(missing['facts'])
            self.assertNotIn('hold',groups(missing))
            self.assertTrue(missing['gaps'])
            self.assertEqual(self.call('RetroHistory',id=saved)['report'],r)

    def test_delay_only_if_evidence_was_available_before_deadline(self):
        self.thesis(due='2026-05-17')
        self.thesis(due='2026-05-19',logic='本期验证增长')
        self.reports(sales=990)
        self.assertNotIn('delay',groups(self.plan()))
        with patch.object(store,'clock',return_value=NOW+timedelta(days=1)):
            r = self.plan()
            rows = groups(r)['delay']['rows']
            self.assertEqual(len(rows),1)
            self.assertEqual(r['chains'][rows[0]['idea']][0]['due'],'2026-05-19')
            self.assertEqual(r['facts'][rows[0]['fact']]['at'][:10],'2026-05-19')
            self.assertEqual(self.call('Focus')['retro']['focus'],'过了复查日才处理或仍未处理')

    def test_future_price_and_unknown_event_revisions_are_excluded(self):
        self.thesis()
        self.reports(sales=990)
        self.decide(self.call('Focus'))
        quote(10,'2026-05-15')
        quote(789,at=(NOW+timedelta(hours=1)).isoformat())
        r = self.plan()
        self.assertEqual(r['totals']['CNY'],'0.00')
        self.assertIn('hold',groups(r))
        with store.connect() as db:
            db.execute('DELETE FROM events WHERE ident=?',('cn-AN200',))
        r = self.plan()
        self.assertFalse(r['facts'])
        self.assertTrue(r['gaps'])

    def test_ocr_only_and_absent_quotes_stay_unknown(self):
        self.thesis()
        self.reports(ocr=True)
        r = self.plan()
        self.assertFalse(r['facts'])
        self.assertFalse(r['groups'])
        self.assertIsNone(r['totals']['CNY'])
        self.assertEqual(r['positions'][CODE]['state'],'未知')
        with self.assertRaises(ValueError):
            self.call('RetroPreview',snapshot=r['snapshot'])

    def test_private_ai_ticket_exact_binding_quota_and_encrypted_restore(self):
        self.thesis(due='2026-05-16',logic='私人计划绝不外发')
        self.reports()
        self.change_prefs(1)
        with mock_text(reply()) as send:
            p,args = self.offer()
            self.assertIn('G1.E1',p['prompt'])
            self.assertIn('低于管理层下限',p['prompt'])
            self.assertNotRegex(p['prompt'],r'私人|合成|600123|SH|2026|营业收入|2025|1100|渠道|CNY')
            self.assertNotIn(args['snapshot'],p['prompt'])
            with self.assertRaises(ValueError):
                self.call('RetroGenerate',practice=True,**args)
            send.assert_not_called()
            result = self.update('Generate',**args)
            self.assertEqual(result['outcome'],'已核验引用')
            self.assertEqual(result['usage']['used'],1)
            self.assertEqual(result['answers'][0]['ids']['G1.E1'],groups(result['report'])['late']['rows'][0]['id'])
            self.assertNotRegex(str(send.call_args),r'私人|合成|600123|营业收入|2026-05-16|渠道')
            self.assertEqual(self.call('Focus')['used'],1)
            self.assertFalse(self.call('Focus')['batch'])
            with self.assertRaises(ValueError):
                self.call('RetroGenerate',**args)
            self.assertEqual(send.call_count,1)
        self.assertNotIn('私人计划'.encode(),store.archive(desk.root()))
        self.assertNotIn('复查日是否'.encode(),store.archive(desk.root()))
        ident = result['saved']
        old = self.call('RetroHistory',id=ident)
        dest = restore_backup.restore(desk.backup()['path'],desk.DATA/'restored')
        with patch.object(desk,'DATA',dest),patch.object(store,'clock',return_value=NOW+timedelta(days=1)):
            self.start()
            self.assertEqual(self.call('RetroHistory',id=ident),old)
            self.assertEqual(self.call('Retro')['usage']['used'],0)
            self.call('Lock')

    def change_prefs(self,limit):
        self.request.update(rev=self.call('DailyPrefs',prefs=dict(limit=limit,sources=['report'],topics=[]))['rev'])

    def test_lock_during_inference_discards_answer_and_retains_reservation(self):
        self.thesis(due='2026-05-17')
        with mock_text(reply()) as send:
            _,args = self.offer()
            def lock(*a,**kw):
                self.call('Lock')
                return reply()
            send.side_effect = lock
            with self.assertRaisesRegex(ValueError,'锁定'):
                self.call('RetroGenerate',**args)
        self.start()
        r = self.call('Retro')
        self.assertFalse(r['history'] or r['answers'])
        self.assertEqual(r['usage']['used'],1)
        self.assertIn('预留',r['runs'][0]['state'])

    def test_refuse_disabled_unconfirmed_unknown_target_and_stale_editions(self):
        self.thesis(due='2026-05-16')
        self.change_prefs(0)
        r = self.plan()
        for name,args in [('Preview',{}),('Save',{}),('Feedback',dict(tag='误报',target='bad',confirm=True)),
                          ('Feedback',dict(tag='暂停提醒',target='late'))]:
            with self.assertRaises(ValueError):
                self.call('Retro'+name,snapshot=r['snapshot'],**args)
        self.change_prefs(3)
        with mock_text(reply()) as send:
            _,args = self.offer()
            quote(10,'2026-05-15')
            with self.assertRaisesRegex(ValueError,'变化'):
                self.call('RetroGenerate',**args)
            send.assert_not_called()
            _,args = self.offer()
            def adjust(*a,**kw):
                quote(14)
                return reply()
            send.side_effect = adjust
            result = self.update('Generate',**args)
            self.assertIn('丢弃',result['outcome'])
            self.assertFalse(result['history'])
            self.assertEqual(result['usage']['used'],1)

    def test_incomplete_or_mixed_citations_and_trading_advice_never_saved(self):
        self.thesis(due='2026-05-16')
        self.thesis(due='2026-05-17')
        mapping = retro.material(self.plan())[1]
        for ans in [reply(),reply(refs=['G1.E1','G2.E1']),reply(refs=['G1.E1','G1.E2'],test='X'),
                    reply(refs=['G1.E1','G1.E2'],question='复查后建议卖出吗？')]:
            with self.assertRaises(ValueError):
                retro.interpret(ans,mapping)
        with mock_text(reply()) as send:
            _,args = self.offer()
            result = self.update('Generate',**args)
            self.assertFalse(result['history'])
            self.assertEqual(result['usage']['used'],1)
            with self.assertRaisesRegex(ValueError,'预览'):
                self.call('RetroGenerate',**args)
            self.assertEqual(send.call_count,1)
        self.call('Lock')
        with self.assertRaises(ValueError):
            self.call('Retro')
