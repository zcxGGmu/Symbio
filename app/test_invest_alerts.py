"""Exercise the actual zone dispatcher, ticket validator, archive and offline PDF reader."""
from datetime import timedelta
import json
from unittest import TestCase
from unittest.mock import patch

import desk
import invest_filings
import invest_store as store
from ai_mock import mock_text
from investment import alerts, sources
import test_invest_filings as fixture
from test_invest_store import NOW, tx


CODE=fixture.CODE


def action(name='s',**kw):
    return desk.action(dict(dict(op='investAlert'+name,scene='invest',practice=False),**kw))


def response(ref='E1'):
    return json.dumps(dict(focus='E1',hypothesis=dict(text='价格变化是否与除权有关？',refs=['E1']),
                           counter=dict(text='是否有市场共振？',refs=['E1']),
                           test=dict(text='核对现金流能否排除一次性影响？',refs=[ref])))


class Alerts(TestCase):
    def setUp(self):
        fixture.Filings.setUp(self)
        for name in ('BATCHES','GRANTS','OFFERS'):
            mock=patch.object(alerts,name,{})
            mock.start()
            self.addCleanup(mock.stop)

    def quote(self,minute,price,practice=False):
        at=NOW.replace(hour=10,minute=minute)
        item=dict(code=CODE,price=price,previous=10,change=0,volume=1000,approx=True,
                  at=at.isoformat(),source='腾讯证券',currency='CNY',precision='second')
        with patch.object(sources,'_last',{}),patch.object(sources,'quote_batch',return_value={CODE:item}):
            batch=desk.action(dict(op='investQuotes',codes=[CODE],practice=False,scene='invest',monitor=True))['batch']
        return action(batch=batch,practice=practice)

    def test_persisted_evidence_acknowledgement_and_revision(self):
        first=action()
        self.assertEqual(len(first['items']),1)
        key=first['items'][0]['id']
        self.assertEqual(action(),first)
        doc=action('Detail',id=key)
        self.assertEqual([i['kind'] for i in doc['packet']['items']],['price','event'])
        old=doc['packet']['items'][1]['inputs'][0]
        self.assertEqual(old['url'],fixture.LINK)
        self.assertEqual(old['evidence']['revision'],1)
        with store.connect() as db:
            store.write_event(db,CODE,fixture.UID,dict(old,title='更正报告'))
        self.assertEqual(len(action()['items']),2)
        self.assertEqual(action('Detail',id=key)['packet'],doc['packet'])
        self.assertTrue(action('Detail',id=key,ack=True)['ack'])
        self.assertFalse(action('Detail',id=key,ack=False)['ack'])
        with self.assertRaises(ValueError):
            action('Detail',id=key,practice=True)
        saved=store.archive(desk.root())
        store.restore(desk.DATA/'练习区',saved)
        self.assertEqual(action('Detail',id=key,practice=True),doc)
        raw=json.loads(saved)
        next(r for r in raw['notes'] if r[0]==key)[5]=store.encoded(dict(doc,version='wrong')).decode()
        with self.assertRaisesRegex(ValueError,'证据'):
            store.restore(desk.DATA/'corrupt',store.encoded(raw))

    def test_threshold_reset_and_quote_receipt(self):
        with store.connect() as db:
            db.execute("DELETE FROM prices WHERE day='2026-05-19'")
        with patch.object(store,'clock',return_value=NOW.replace(hour=10,minute=55)):
            token=alerts.remember(False,[])
            with self.assertRaises(ValueError):
                action(batch=token,practice=True)
            self.assertEqual(action(batch=token)['items'],[])
            with self.assertRaises(ValueError):
                action(batch=token)
            rule=action('Rules',code=CODE,rev=0,price=5,gap=3,volume=2,cooldown=0,events=False)
            self.assertEqual(rule['rev'],1)
            first=self.quote(1,10.5)['items']
            self.assertEqual(len(first),1)
            self.assertEqual(self.quote(2,10.8)['items'],first)
            self.assertEqual(self.quote(3,10.2)['items'],first)
            self.assertEqual(self.quote(1,11)['items'],first)
            self.assertEqual(len(self.quote(4,10.6)['items']),2)
            frozen=action('Detail',id=first[0]['id'])['packet']['items'][0]
            self.assertEqual(frozen['threshold'],5)
            self.assertEqual(frozen['inputs'][0]['price'],10.5)
            self.assertEqual(frozen['value'],5)
            self.assertIn('acquired',frozen['inputs'][0])

    def test_cooldown_muting_and_stale_rules(self):
        state=dict(rules=alerts.DEFAULTS,flags={})
        for i,move,expected in [(0,6,True),(1,1,False),(2,5,False),(61,6,True),(180,7,False)]:
            at=NOW+timedelta(minutes=i)
            self.assertEqual(alerts.triggered(state,'price',move,at.isoformat(),at),expected)
        rule=action('Rules',code=CODE,rev=0,mute=True)
        self.assertEqual(action()['items'],[])
        with self.assertRaisesRegex(ValueError,'变化'):
            action('Rules',code=CODE,rev=0,mute=False)
        with self.assertRaises(ValueError):
            action('Rules',code=CODE,rev=rule['rev'],events=True,price=-1,volume=2,gap=3,cooldown=1)
        action('Rules',code=CODE,rev=rule['rev'],mute=False)
        self.assertEqual(len(action()['items']),1)
        with self.assertRaises(ValueError):
            action('Rules',code=CODE,practice=True,rev=0,mute=True)

    def test_quote_original_is_local_only_and_scoped_to_triggering_symbol(self):
        with store.connect() as db:
            db.execute("DELETE FROM prices WHERE day='2026-05-19'")
        fields=['']*40
        fields[1:7]=['样本','600519','11','10','10','45']
        fields[30]='20260519101459'
        fields[33:35]=['12','9']
        raw='v_sh600519="'+'~'.join(fields)+'";'
        with patch.object(sources,'_last',{}),patch.object(store,'clock',return_value=NOW.replace(hour=10,minute=15)), \
             patch.object(sources,'fetch',return_value=raw+'\nv_sh601000="其他证券";'):
            result=desk.action(dict(op='investQuotes',practice=False,scene='invest',codes=[CODE],monitor=True))
            self.assertNotIn('original',result['items'][0])
            key=action(batch=result['batch'])['items'][0]['id']
            item=action('Detail',id=key)['packet']['items'][0]
            self.assertEqual(item['inputs'][0]['original'],raw)
            with mock_text(response()) as send:
                prompt=action('Preview',id=key)['prompt']
                send.assert_not_called()
                self.assertNotIn('v_sh600519',prompt)
                self.assertNotIn('其他证券',prompt)
                self.assertNotIn('threshold',prompt)

    def test_volume_basis_and_matched_benchmark(self):
        with patch.object(store,'fetch',return_value=tx('sh000300')):
            store.refresh('000300.SH')
        with store.connect() as db:
            for i in range(2,21):
                day=(NOW.date()-timedelta(days=i)).isoformat()
                store.write_prices(db,CODE,[(day,10,10,10,10,1000)],'样本',NOW.isoformat())
            db.execute("UPDATE prices SET close=11 WHERE code='000300.SH'")
            state=dict(rules=alerts.DEFAULTS,flags={})
            facts=alerts.market_facts(db,CODE,state,NOW,None,None)
            self.assertEqual([x['kind'] for x in facts],['price','volume','gap'])
            self.assertEqual(len(facts[1]['inputs']),21)
            self.assertEqual(facts[1]['value'],round(35500/((19000+52100)/20),6))
            self.assertEqual(len(facts[2]['inputs']),4)
            db.execute("DELETE FROM prices WHERE code='000300.SH' AND day='2026-05-18'")
            state['flags'].clear()
            self.assertNotIn('gap',[x['kind'] for x in alerts.market_facts(db,CODE,state,NOW,None,None)])

    def test_confirmed_review_links_back_to_frozen_pdf(self):
        original=invest_filings.collect(CODE,fixture.UID)
        store.save_event(CODE,dict(event=dict(date='2026-05-19',time='16:00',kind='公司',
                                              title='私人内容',text='私人笔记',source='本地')))
        with mock_text(response('P1')) as send:
            key=action()['items'][0]['id']
            preview=action('Preview',id=key)
            send.assert_not_called()
            self.assertNotIn('私人',preview['prompt'])
            self.assertIn('公司经营活动现金流量净额同比下降',preview['prompt'])
            result=action('Generate',id=key,ticket=preview['ticket'])
            send.assert_called_once()
            review=result['review']
            item=next(x for x in review['items'] if x['id']=='P1')
            self.assertEqual((item['file'],item['page'],item['offset']),(original['id'],1,0))
            self.assertEqual(action('Detail',id=key),result)
            with self.assertRaises(ValueError):
                action('Generate',id=key,ticket=preview['ticket'])
        self.download.return_value=fixture.PDF+b'-changed'
        invest_filings.collect(CODE,fixture.UID,True)
        self.assertEqual(action('Detail',id=key)['review'],review)
        store.restore(desk.DATA/'练习区',store.archive(desk.root()))
        self.assertEqual(action('Detail',id=key,practice=True)['review'],review)

    def test_identify_cash_flow_divergence_only_on_comparable_periods(self):
        def report(year,profit,cash,unit):
            day=str(year)+'-03-31'
            return dict(date=str(year)+'-05-01',time='12:00',term=day,start=str(year)+'-01-01',
                        title='业绩',kind='财报',unit=unit,data=[10,profit,cash],text='累计摘要',source='公开摘要')
        with store.connect() as db:
            store.write_event(db,CODE,'period-2025-03-31',report(2025,1,8,'CNY'))
            store.write_event(db,CODE,'period-2026-03-31',report(2026,2,4,'HKD'))
        self.assertNotIn('反向',action()['items'][0]['title'])
        with store.connect() as db:
            store.write_event(db,CODE,'period-2026-03-31',report(2026,2,4,'CNY'))
        inbox=action()
        self.assertIn('反向',inbox['items'][0]['title'])
        self.assertEqual(inbox,action())
        item=action('Detail',id=inbox['items'][0]['id'])['packet']['items'][0]
        self.assertEqual([x['evidence']['revision'] for x in item['inputs']],[1,2])
        self.assertIn('亿 CNY',item['text'])

    def test_unreferenced_claims_and_changed_material_fail_closed(self):
        key=action()['items'][0]['id']
        for bad in [response('P9'),response().replace('"E1"','"FAKE"'),
                    json.dumps(dict(json.loads(response()),test=dict(text='利润增长了80%？',refs=['E1']))),
                    json.dumps(dict(json.loads(response()),test=dict(text='可以买入吗？',refs=['E1'])))]:
            with mock_text(bad):
                preview=action('Preview',id=key)
                with self.assertRaisesRegex(ValueError,'逐项引用'):
                    action('Generate',id=key,ticket=preview['ticket'])
        with mock_text(response()) as send:
            p=action('Preview',id=key)
            invest_filings.collect(CODE,fixture.UID)
            with self.assertRaisesRegex(ValueError,'预览'):
                action('Generate',id=key,ticket=p['ticket'])
            send.assert_not_called()
            p=action('Preview',id=key)
            send.side_effect=lambda *a,**kw:(action('Detail',id=key,ack=True),response())[1]
            with self.assertRaisesRegex(ValueError,'变化'):
                action('Generate',id=key,ticket=p['ticket'])
        self.assertNotIn('review',action('Detail',id=key))

    def test_automatic_review_needs_separate_short_lived_consent(self):
        with mock_text(response()) as send:
            first=action()['items'][0]['id']
            with self.assertRaises(ValueError):
                action('Auto',id=first)
            p=action('Preview',id=first)
            action('Permit',enabled=True,offer=p['offer'])
            with self.assertRaises(ValueError):
                action('Permit',enabled=True,offer=p['offer'])
            with self.assertRaisesRegex(ValueError,'授权后'):
                action('Auto',id=first)
            send.assert_not_called()
            self.assertIsNone(action(practice=True)['auto'])
            for n in range(1,5):
                with patch.object(store,'clock',return_value=NOW+timedelta(minutes=n)):
                    with store.connect() as db:
                        e=store.materials(db,CODE)[0]
                        store.write_event(db,CODE,fixture.UID,dict(e,title='重点修订'+str(n)))
                    key=action()['items'][0]['id']
                    if n<=3:
                        self.assertTrue(action('Auto',id=key)['review']['automatic'])
                    with self.assertRaises(ValueError):
                        action('Auto',id=key)
            self.assertEqual(send.call_count,3)
            action('Permit',enabled=False)
            self.assertIsNone(action()['auto'])

    def test_route_change_expiration_and_revocation(self):
        with mock_text(response()) as send:
            first=action()['items'][0]['id']
            def arm():
                p=action('Preview',id=first)
                action('Permit',enabled=True,offer=p['offer'])
            arm()
            with patch.object(alerts.time,'monotonic',return_value=10**14):
                self.assertIsNone(action()['auto'])
            arm()
            action('Rules',code=CODE,rev=0,mute=True)
            self.assertIsNone(action()['auto'])
            action('Rules',code=CODE,rev=1,mute=False)
            arm()
            with patch.object(store,'clock',return_value=NOW+timedelta(minutes=1)):
                with store.connect() as db:
                    e=store.materials(db,CODE)[0]
                    store.write_event(db,CODE,fixture.UID,dict(e,title='修订'))
                latest=action()['items'][0]['id']
                with patch.object(alerts,'route_key',return_value='changed'),self.assertRaisesRegex(ValueError,'模型'):
                    action('Auto',id=latest)
                self.assertIsNone(action()['auto'])
            send.assert_not_called()

    def test_stop_during_automatic_review_never_commits_an_answer(self):
        with mock_text(response()) as send:
            key=action()['items'][0]['id']
            preview=action('Preview',id=key)
            action('Permit',enabled=True,offer=preview['offer'])
            with patch.object(store,'clock',return_value=NOW+timedelta(minutes=1)):
                with store.connect() as db:
                    e=store.materials(db,CODE)[0]
                    store.write_event(db,CODE,fixture.UID,dict(e,title='重大修订'))
                latest=action()['items'][0]['id']
                send.side_effect=lambda *a,**kw:(action('Permit',enabled=False),response())[1]
                with self.assertRaisesRegex(ValueError,'停止'):
                    action('Auto',id=latest)
                self.assertNotIn('review',action('Detail',id=latest))
