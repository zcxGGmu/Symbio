import json
import unittest
from unittest.mock import patch

import desk
import engine
import invest_brief as brief
import invest_reading as reader
import test_invest_filings as fixture
from ai_mock import mock_text
from test_invest_filings import CODE, m, tx
from test_invest_store import BARS


def reply(ref='D2'):
    return json.dumps(dict(findings=[dict(fact='现金流同比下降', why='原因还需核对',
                                         question='是否有其他变化？', refs=[ref])]))


class Brief(unittest.TestCase):
    setUp = fixture.Filings.setUp

    def preview(self):
        return desk.action(dict(op='investBriefPreview'))

    def send(self, ticket):
        return desk.action(dict(op='investBriefGenerate',ticket=ticket))

    def test_local_scan_and_frozen_history(self):
        m.save_event(CODE,dict(event=dict(title='私人笔记',source='私人',date='2026-05-19',
                                          time='16:00',kind='公司',text='不可外传')))
        with patch.object(engine,'scoped_profile',return_value=({'info':{'model':'test'}},'')), patch.object(
                engine,'run',return_value=reply()) as model:
            self.assertFalse(m.snapshot()['daily']['picks'][0]['file'])
            self.assertFalse(desk.action(dict(op='investBriefPrepare'))['failed'])
            p=self.preview()
            self.assertNotIn('私人',p['prompt'])
            self.assertIn('现金流',p['prompt'])
            model.assert_not_called()
            out=self.send(p['ticket'])
            self.assertEqual(out['items'][0]['page'],1)
            stock=m.snapshot()['stocks'][0]
            research=stock['research']
            lead=research['lead']
            cited=[x for x in research['items'] if x['id'] in lead['refs']]
            self.assertEqual(lead['question'],out['findings'][0]['question'])
            feed=desk.action(dict(op='investDiscover',scene='invest',practice=False))
            self.assertEqual(feed['items'][0]['brief'],out['id']+'/1')
            self.assertEqual(feed['items'][0]['sources'][0]['text'],cited[0]['text'])
            self.assertNotIn('私人',str(feed))
            self.assertEqual(feed['items'][0]['summary']['why'],'原因还需核对')
            self.assertNotIn('原因还需核对',str(feed['items'][0]['sources']))
            self.assertEqual(model.call_count,1)
            self.assertEqual(cited[0]['file'],out['items'][0]['file'])
            self.assertEqual(cited[0]['text'],out['items'][0]['text'])
            review=desk.action(dict(op='investReviewPreview',code=CODE,question=lead['question'],
                                    task='解释变化',items=research['items']))
            self.assertIn('公司经营活动现金流量净额同比下降',review['prompt'])
            self.assertNotIn('原因还需核对',review['prompt'])
            daily=m.snapshot()['daily']
            self.assertTrue(daily['picks'][0]['seen'])
            self.assertEqual(daily['history'][0]['id'],out['id'])
            with self.assertRaises(ValueError):
                self.send(p['ticket'])
            desk.action(dict(op='investArchive',code=CODE))
            self.assertEqual(out,desk.action(dict(op='investBriefOpen',id=out['id'])))
            with self.assertRaises(ValueError):
                desk.action(dict(op='investBriefOpen',id=out['id'],practice=True))

    def test_missing_pdf_and_stale_evidence(self):
        self.download.side_effect=ValueError()
        self.assertEqual(len(brief.prepare()['failed']),1)
        def update(route,prompt):
            with patch.object(m,'fetch',return_value=tx(bars=[BARS[0],[*BARS[1][:-1],'501']])):
                m.refresh(CODE, True)
            return reply('M1')
        with patch.object(engine,'scoped_profile',return_value=({'info':{'model':'test'}},'')), patch.object(
                engine,'run',side_effect=update):
            p=self.preview()
            self.assertEqual(len(p['missing']),1)
            self.assertNotIn('现金流',p['prompt'].split('\n')[-1])
            with self.assertRaisesRegex(ValueError,'过期'):
                self.send(p['ticket'])
            self.assertFalse(m.snapshot()['daily']['history'])

    def test_issuer_binding(self):
        items=[dict(id='M1',code='00700.HK',text='收盘'),dict(id='D2',code=CODE,text='现金流')]
        obj=json.loads(reply())
        obj['findings'][0]['refs'].append('M1')
        with self.assertRaisesRegex(ValueError,'跨标的'):
            reader.parse(json.dumps(obj),items,daily=True)

    def test_stale_filing_removed_from_queue_while_brief_stays_frozen(self):
        brief.prepare()
        with mock_text(reply()):
            out=self.send(self.preview()['ticket'])
        self.assertTrue(reader.audited(out))
        self.assertIn('lead',m.snapshot()['stocks'][0]['research'])
        with patch.object(fixture.f,'download',return_value=fixture.PDF+b'v2'):
            fixture.f.collect(CODE,fixture.UID,True)
        self.assertNotIn('lead',m.snapshot()['stocks'][0]['research'])
        self.assertEqual(out,desk.action(dict(op='investBriefOpen',id=out['id'])))

    def test_reopen_archived_brief_and_check_missing_attachment(self):
        import restore_backup
        brief.prepare()
        with mock_text(reply()):
            out=self.send(self.preview()['ticket'])
        backup=desk.backup()
        dest=restore_backup.restore(backup['path'],desk.DATA/'recovered')
        with patch.object(desk,'DATA',dest):
            saved=desk.action(dict(op='investBriefOpen',id=out['id']))
            self.assertEqual(saved,out)
            item=saved['items'][0]
            self.assertEqual(desk.action(dict(op='investFilingOpen',id=item['file']))['doc']['digest'],item['digest'])
            self.assertEqual(m.capacity({})['files'],1)
            fixture.f.path(dest,item['digest']).unlink()
            with self.assertRaisesRegex(ValueError,'缺少公告原件'):
                m.capacity({})

    def test_partial_rejection_only_keeps_verifiable_findings(self):
        brief.prepare()
        obj=json.loads(reply())
        obj['findings'].append(dict(obj['findings'][0],fact='2024年现金流下降 12 亿元'))
        with mock_text(json.dumps(obj)):
            out=self.send(self.preview()['ticket'])
        self.assertEqual((len(out['findings']),out['rejected']),(1,1))
        self.assertEqual(out['items'][0]['file'],out['files'][0]['id'])

    def authorize(self, **kw):
        fields = dict(time='18:15',scope=dict(codes=[CODE],limit=5),days=7,budget=5)
        fields.update(kw)
        link = desk.action(dict(op='investClockPreview',**fields))
        return dict(op='investClockSet',enabled=True,ticket=link['ticket'],route=link['route'],**fields)

    def test_opt_in_once_and_skip_unchanged(self):
        from datetime import timedelta
        import invest_schedule as clock
        from test_invest_store import NOW
        info={'info':{'model':'test'}}
        with patch.object(engine,'scoped_profile',return_value=(info,'')), patch.object(
                engine,'run',return_value=reply()) as model, patch.object(
                clock.disclosure,'sync',return_value=dict(notices=1,accounts=0)), patch.object(
                m,'refresh',return_value=dict(ok=True)) as refresh:
            self.assertFalse(clock.status()['enabled'])
            clock.check_due()
            refresh.assert_not_called()
            enable=self.authorize()
            for invalid in (dict(enable,practice=True),dict(enable,time='12:00'),dict(enable,route='other')):
                with self.assertRaises(ValueError):
                    desk.action(invalid)
            desk.action(self.authorize())
            clock.check_due()
            refresh.assert_not_called()
            m.clock.return_value=NOW.replace(hour=19)
            clock.check_due()
            clock.check_due()
            self.assertEqual(model.call_count,1)
            self.assertIn('已生成',clock.status()['message'])
            self.assertEqual(len(m.snapshot()['daily']['history']),1)
            m.clock.return_value+=timedelta(days=1)
            clock.check_due()
            self.assertIn('跳过',clock.status()['message'])
            model.assert_called_once()
            m.clock.return_value+=timedelta(days=1)
            info['info']['model']='other'
            clock.check_due()
            self.assertIn('变更',clock.status()['message'])
            model.assert_called_once()
            desk.action(dict(op='investClockSet',enabled=False))
            self.assertFalse(clock.status()['enabled'])

    def test_cancel_before_send_and_offline(self):
        import invest_schedule as clock
        route={'info':{'model':'test'}}
        with patch.object(engine,'scoped_profile',return_value=(route,'')),patch.object(
                engine,'run') as run,patch.object(m,'refresh',return_value=dict(ok=False)),patch.object(
                clock.disclosure,'sync',return_value=dict(notices=None,accounts=None)):
            enable=self.authorize(time='17:30')
            desk.action(enable)
            clock.check_due()
            self.assertIn('跳过',clock.status()['message'])
            desk.action(self.authorize(time='17:30'))
            def disable(*a,**kw):
                desk.action(dict(op='investClockSet',enabled=False))
                return dict(ok=True)
            with patch.object(m,'refresh',side_effect=disable):
                clock.check_due()
            self.assertFalse(clock.status()['enabled'])
            run.assert_not_called()

    @staticmethod
    def market_reply():
        obj=json.loads(reply('M1'))
        obj['findings'][0]['fact']='收盘变化'
        return json.dumps(obj)

    def test_manual_scope_duplicate_and_replay(self):
        import invest_schedule as clock
        with patch.object(m,'fetch',return_value=tx('sh600000')):
            m.refresh('600000.SH')
        scope = dict(codes=[CODE],limit=0)
        with mock_text(self.market_reply()):
            def preview(s):
                return desk.action(dict(op='investBriefPreview',scope=s))
            for invalid in (dict(scope,codes=[]),dict(scope,codes=[CODE,CODE]),dict(scope,limit=True),
                            dict(scope,limit=6),dict(scope,codes=['99999.HK'])):
                with self.assertRaises(ValueError):
                    preview(invalid)
            desk.action(dict(op='investBriefPrepare',scope=scope))
            self.download.assert_not_called()
            p = preview(scope)
            self.assertNotIn('600000.SH',p['prompt'])
            self.assertFalse(p['files'] or p['missing'])
            def send(s):
                return desk.action(dict(op='investBriefGenerate',ticket=p['ticket'],scope=s))
            with self.assertRaises(ValueError):
                send(dict(scope,limit=1))
            p = preview(scope)
            doc = send(scope)
            self.assertEqual(doc['scope'],scope)
            self.assertEqual(preview(scope)['existing'],doc['id'])
            self.assertNotIn('ticket',preview(scope))
            other=dict(scope,codes=['600000.SH'])
            p=preview(other)
            second=send(other)
            self.assertEqual({s['code']:s['research']['lead']['id'] for s in m.snapshot()['stocks']},
                             {CODE:doc['id'],'600000.SH':second['id']})
            self.assertFalse(clock.status()['enabled'])

    def test_automatic_preview_revoke_limit_and_expiry(self):
        import invest_schedule as clock
        from datetime import timedelta
        with patch.object(engine,'scoped_profile',return_value=({'info':{'model':'test'}},'')), patch.object(
                engine,'run',return_value=self.market_reply()) as model, patch.object(
                clock.disclosure,'sync') as sync, patch.object(m,'refresh',return_value=dict(ok=True)) as refresh:
            for key, other in [('days',9), ('budget',1), ('time','19:00'), ('scope',dict(codes=[CODE],limit=1))]:
                with self.assertRaises(ValueError):
                    desk.action(dict(self.authorize(),**{key:other}))
            stale=self.authorize()
            desk.action(dict(op='investClockSet',enabled=False))
            with self.assertRaises(ValueError):
                desk.action(stale)
            clock.check_due()
            refresh.assert_not_called()
            desk.action(self.authorize(days=1,budget=1))
            m.clock.return_value+=timedelta(days=1,hours=1)
            clock.check_due()
            self.assertFalse(clock.status()['enabled'])
            refresh.assert_not_called()
            desk.action(self.authorize(scope=dict(codes=[CODE],limit=0),budget=1))
            clock.check_due()
            sync.assert_not_called()
            self.assertEqual(clock.status()['spent'],1)
            self.assertIn('已生成',clock.status()['message'])
            m.clock.return_value+=timedelta(days=1)
            clock.check_due()
            refresh.assert_called_once_with(CODE,tracked=True)
            model.assert_called_once()
            self.assertFalse(clock.status()['enabled'])

    def test_legacy_or_changed_grant_and_new_symbols(self):
        import invest_schedule as clock
        with patch.object(engine,'scoped_profile',return_value=({'info':{'model':'test'}},'')), patch.object(
                engine,'run',return_value=self.market_reply()) as model:
            enabled = self.authorize(time='17:30',scope=dict(codes=[CODE],limit=0))
            desk.action(enabled)
            with self.assertRaises(ValueError):
                desk.action(enabled)
            with patch.object(m,'fetch',return_value=tx('sh600000')):
                m.refresh('600000.SH')
            with patch.object(m,'refresh',return_value=dict(ok=True)) as refresh:
                settings = clock.config()
                settings['scope']['codes'].append('600000.SH')
                clock.save(settings)
                self.assertTrue(clock.status()['review'])
                clock.check_due()
                refresh.assert_not_called()
                model.assert_not_called()
                desk.action(self.authorize(time='17:30',scope=dict(codes=[CODE],limit=0)))
                settings = clock.config()
                del settings['scope']
                del settings['consent']
                clock.save(settings)
                clock.check_due()
                refresh.assert_not_called()
                model.assert_not_called()
                desk.action(self.authorize(time='17:30',scope=dict(codes=[CODE],limit=0)))
                clock.check_due()
                refresh.assert_called_once_with(CODE,tracked=True)
                model.assert_called_once()
                self.assertNotIn('600000.SH',str(model.call_args))

    def test_revoked_while_previewing_or_route_swapped(self):
        import invest_schedule as clock
        route={'info':{'model':'test'}}
        with patch.object(engine,'scoped_profile',return_value=(route,'')),patch.object(
                engine,'run') as model,patch.object(m,'refresh',return_value=dict(ok=True)):
            enable=self.authorize(scope=dict(codes=[CODE],limit=0),time='17:30')
            route['info']['model']='other'
            with self.assertRaises(ValueError):
                desk.action(enable)
            desk.action(self.authorize(scope=dict(codes=[CODE],limit=0),time='17:30'))
            def cancel(*args):
                desk.action(dict(op='investClockSet',enabled=False))
                return dict(ticket='old',runtime={})
            with patch.object(engine,'preview',side_effect=cancel):
                clock.check_due()
            self.assertFalse(clock.status()['enabled'])
            model.assert_not_called()

    def test_route_bound_even_after_preview(self):
        import invest_schedule as clock
        with patch.object(engine,'profile',return_value=({'info':{'model':'original'}},'')):
            ctx=dict(op='investBrief',authorized=clock.model()['route'])
            p=engine.preview('test',ctx)
        with patch.object(engine,'profile',return_value=({'info':{'model':'other'}},'')):
            with self.assertRaisesRegex(ValueError,'变更'):
                engine.generate('test',context=ctx,ticket=p['ticket'],trace={})

    def test_scheduled_refresh_never_reactivates_archived_code(self):
        desk.action(dict(op='investArchive',code=CODE))
        with patch.object(m,'fetch',return_value=tx()),self.assertRaisesRegex(ValueError,'归档'):
            m.refresh(CODE,tracked=True)
        self.assertEqual([],m.snapshot()['stocks'])
