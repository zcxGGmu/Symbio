import json
from datetime import timedelta
from unittest.mock import patch

import desk
import engine
import invest_store as store
import invest_reading as reading
import restore_backup
from ai_mock import mock_text
from investment import personal_daily as daily
from test_invest_ledger import CODE, PASSWORD, trade
from test_invest_relevance import event, task, OTHER
from test_invest_theses import IdeaCase
from test_invest_store import NOW


def report(year=2026,cash=-8,unit='CNY',start='01-01'):
    event()
    end = f'{year}-03-31'
    doc = dict(kind='财报',term=end,start=f'{year}-{start}',date=f'{year}-05-18',time='10:00',
               title='累计财务摘要',data=[120,45,cash],unit=unit,source='第三方摘要',
               text=f'合成原文，经营现金流 {cash}。')
    with store.connect() as db:
        db.execute("DELETE FROM events WHERE ident='cn-AN123'")
        return store.write_event(db,CODE,'period-'+end,doc)


def response(ref='E1',topic='经营现金流'):
    return json.dumps([dict(ref=ref,topic=topic,question='经营现金流是否存在季节性变化？',
                            counter='应收款回收周期能否解释变化？')],ensure_ascii=False)


class DailyTests(IdeaCase):
    def idea(self,**kw):
        t = task()
        return self.record(dict(kind='task',id=t['id'],rev=t['rev']),**kw)

    def prefs(self,limit=3,sources=daily.SOURCES,topics=()):
        out = self.call('DailyPrefs',prefs=dict(limit=limit,sources=list(sources),topics=list(topics)))
        self.request['rev'] = out['rev']
        return out

    def prepare(self):
        snapshot = self.call('Focus')['snapshot']
        preview = self.call('DailyPreview',snapshot=snapshot)
        return preview,dict(snapshot=snapshot,ticket=preview['ticket'])

    def test_local_facts_outbound_privacy_and_read_once(self):
        self.post(trade('opening'))
        self.idea()
        self.idea(logic='私人第二条投资判断',trigger='同比下降')
        report(2025,15)
        report()
        with mock_text(response()) as send:
            plan = self.call('Focus')
            card = plan['items'][0]
            self.assertEqual((card['impact'],card['kind']),('触及本人条件','report'))
            self.assertEqual([x['matched'] for x in card['theses']],[True,True])
            self.assertEqual(len(card['evidence']),2)
            self.assertEqual(card['metrics']['经营现金流']['previous'],'15')
            preview,args = self.prepare()
            send.assert_not_called()
            result = self.call('DailyGenerate',**args)
            self.assertEqual(preview['prompt'],send.call_args.args[1])
            for private in [CODE,PASSWORD,self.request['token'],self.request['account'],'私人','回款持续恶化',
                            '合成原文','合成账本','120','-8','2026','CNY','全账户仓位','复查日']:
                self.assertNotIn(private,str(send.call_args))
            self.assertEqual(result['used'],1)
            self.assertFalse(result['batch'])
            self.assertEqual(result['items'][0]['answer']['ref'],'E1')
            with self.assertRaises(ValueError):
                self.call('DailyGenerate',**args)
            send.assert_called_once()
        history = self.call('DailyHistory',id=result['history'][0]['id'])
        self.assertEqual(history['sources'][0]['metrics'],card['metrics'])
        self.assertNotIn('私人第二条'.encode(),store.archive(desk.root()))
        self.assertNotIn('应收款回收周期'.encode(),store.archive(desk.root()))
        self.start()
        self.assertEqual(self.call('Focus')['used'],1)
        self.assertFalse(self.call('Focus')['batch'])

    def test_currency_period_and_missing_prior_are_unknown(self):
        self.idea()
        report()
        for old in (None,dict(unit='HKD'),dict(start='02-01')):
            if old:
                report(2025,10,**old)
            card = next(c for c in self.call('Focus')['items'] if c['kind']=='report')
            self.assertEqual(card['impact'],'缺同期可比数据')
            self.assertFalse(card['theses'][0]['matched'])

    def test_limit_scope_topic_revision_and_same_day_retry(self):
        report()
        event(title='董事会回购公告')
        plan = self.prefs(1,topics=['回购'])
        self.assertEqual(plan['items'][0]['kind'],'event')
        self.assertEqual(len(plan['batch']),1)
        self.assertFalse(self.prefs(0)['batch'])
        scope = self.prefs(1,['report'])
        self.assertEqual(scope['filtered'],1)
        with mock_text(response()) as send:
            _,args = self.prepare()
            result = self.call('DailyGenerate',**args)
            self.assertFalse(result['batch'])
            report(cash=-20)
            self.assertEqual(self.call('Focus')['status'],'今日额度已用完')
            self.assertTrue(self.prefs(2,['report'])['batch'])
            send.assert_called_once()
        with self.assertRaises(ValueError):
            self.prefs(9)

    def test_same_item_across_issuers_charged_once(self):
        event()
        event(OTHER)
        news = dict(date='2026-05-19',time='10:00',kind='订阅',title='行业现金流观察',
                    text='私人资讯，禁止上传',source='研究剪报',url='https://example.invalid/news')
        for code in [CODE,OTHER]:
            store.save_event(code,dict(event=news))
        plan = self.prefs(2,['news'])
        self.assertEqual((len(plan['items']),len(plan['batch'])),(2,1))
        self.assertEqual(len(plan['highlights']),2)
        with mock_text(response()) as send:
            _,args = self.prepare()
            result = self.call('DailyGenerate',**args)
            self.assertEqual(len({c['edition'] for c in result['items']}),1)
            self.assertNotIn('私人资讯',str(send.call_args))
            self.assertNotIn(OTHER,str(send.call_args))
            self.assertFalse(result['batch'])

    def test_busy_unconfirmed_and_unauthorized_preserve_budget(self):
        report()
        with mock_text(response()) as send:
            with engine.mutex,self.assertRaisesRegex(ValueError,'忙碌'):
                self.prepare()
            _,args = self.prepare()
            with self.assertRaisesRegex(ValueError,'确认'):
                self.call('DailyGenerate',snapshot=args['snapshot'],ticket='not-approved')
            self.assertEqual(self.call('Focus')['used'],0)
            _,args = self.prepare()
            with self.assertRaises(ValueError):
                self.call('DailyGenerate',practice=True,**args)
            report(cash=-3)
            with self.assertRaisesRegex(ValueError,'变化'):
                self.call('DailyGenerate',**args)
            send.assert_not_called()

    def test_timeout_bad_citation_and_changed_source_block_repeat(self):
        report()
        with mock_text('') as send:
            send.side_effect = ValueError('敏感服务报错')
            _,args = self.prepare()
            plan = self.call('DailyGenerate',**args)
            self.assertNotIn('敏感服务报错',str(plan))
            self.assertFalse(plan['batch'])
            self.assertEqual(plan['blocked'],1)
        report(cash=-18)
        with mock_text(response('E2')):
            _,args = self.prepare()
            plan = self.call('DailyGenerate',**args)
            self.assertEqual(plan['blocked'],2)
        report(cash=-28)
        def update(*args):
            report(cash=-38)
            return response()
        with mock_text('') as send:
            send.side_effect = update
            _,args = self.prepare()
            plan = self.call('DailyGenerate',**args)
            self.assertEqual(plan['blocked'],3)
            self.assertIn('已丢弃',plan['history'][0]['state'])
            self.assertNotIn('answer',plan['items'][0])

    def test_lock_during_generation_keeps_reservation_not_result(self):
        report()
        with mock_text('') as send:
            def lock(*args):
                self.call('Lock')
                return response()
            send.side_effect = lock
            _,args = self.prepare()
            with self.assertRaises(ValueError):
                self.call('DailyGenerate',**args)
            self.start()
            plan = self.call('Focus')
            self.assertFalse(plan['batch'])
            self.assertIsNone(plan['items'][0]['answer'])
            self.assertIn('待核对',plan['history'][0]['state'])

    def test_reuse_verified_pdf_analysis(self):
        event()
        import invest_filings
        with store.connect() as db:
            file = dict(invest_filings.lookup(db,CODE,'cn-AN123'),digest='b'*64,pages=3)
            file_id = desk.uid()
            items = [dict(id='D2',code=CODE,text='经营现金流下降。',file=file_id,
                          digest=file['digest'],page=2,ocr=False,offset=10)]
            claims = [dict(fact='经营现金流下降',why='需要核对',question='什么原因？',refs=['D2'])]
            doc = dict(items=items,findings=claims,audit=reading.audit(items,claims))
            for uid,kind,data in ((file_id,'filing',file),(desk.uid(),'brief',doc)):
                db.execute('INSERT INTO notes VALUES(?,?,?,?,?,?)',
                           (uid,CODE,'2026-05-19',NOW.isoformat(),kind,json.dumps(data)))
        with patch.object(reading,'excerpts',side_effect=AssertionError):
            plan = self.call('Focus')
        self.assertFalse(plan['batch'])
        self.assertEqual(plan['items'][0]['public']['items'],items)

    def test_next_day_resets_budget_not_history_and_zip_preserves_bindings(self):
        account = self.post(trade('opening'))
        original = self.record(dict(kind='trade',account=account['id'],id=account['entries'][0]['id']))
        report(2025,15)
        report()
        self.prefs(1,['report'])
        with mock_text(response()) as send:
            _,args = self.prepare()
            plan = self.call('DailyGenerate',**args)
            key = plan['history'][0]['id']
            frozen = self.call('DailyHistory',id=key)
            self.call('Lock')
            dest = restore_backup.restore(desk.backup()['path'],desk.DATA/'restored')
            with patch.object(desk,'DATA',dest),patch.object(store,'clock',return_value=NOW+timedelta(days=1)):
                self.start()
                self.assertEqual(self.call('DailyHistory',id=key),frozen)
                self.assertEqual(self.call('Ideas')['chains'][original['id']],[original])
                today = self.call('Focus')
                self.assertEqual(today['used'],0)
                self.assertFalse(today['batch'])
                report(cash=-9)
                self.assertEqual(len(self.call('Focus')['batch']),1)
                self.call('Lock')
            send.assert_called_once()

    def test_no_implicit_consent_from_public_brief_or_private_review(self):
        report()
        with mock_text(response()) as send:
            preview,args = self.prepare()
            self.start()
            with self.assertRaises(ValueError):
                self.call('DailyGenerate',**args)
            send.assert_not_called()
            self.assertEqual(self.call('Focus')['used'],0)
