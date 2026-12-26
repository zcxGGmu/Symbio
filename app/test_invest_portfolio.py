import json
import zipfile
from unittest.mock import patch

import desk
import invest_store as store
import restore_backup
from ai_mock import mock_text
from test_invest_ledger import VaultCase, CODE, PASSWORD, entry, trade

DAY = '2026-05-19'
ANSWER = json.dumps([dict(ref='R1',question='应先核对哪天的未复权价格？',
                          counter='是否存在停牌导致的价格缺口？')],ensure_ascii=False)


def quote(price=11, day=DAY, at=None):
    at = at or day+'T17:00:00+08:00'
    with store.connect() as db:
        db.execute('INSERT OR IGNORE INTO instruments VALUES(?,?,?,?,?,?,1)',
                   (CODE,'合成证券','CNY','stock','合成行情',at))
        store.write_prices(db,CODE,[(day,price,price,price,price,10)],'合成行情',at)


class PortfolioTests(VaultCase):
    def fund(self):
        self.post(entry('initial',amount='2000'),trade(),trade('sell','40','12','1',3))

    def current(self, **args):
        return self.call('Value',**args)['report']['accounts'][-1]

    def test_gains_unaffected_by_deposits_and_withdrawals(self):
        self.fund()
        quote()
        before = self.current()
        self.post(entry('deposit',4,amount='789'),entry('withdraw',5,amount='500'))
        a = self.current()
        self.assertEqual(a['gain'],before['gain'])
        self.assertEqual((a['realized'],a['unrealized'],a['gain']),('78.20','58.80','137.00'))
        self.assertEqual((a['nav'],a['cost'],a['grossPrice'],a['net']),('2426.00','601.20','140.00','289.00'))
        p = a['positions'][0]
        self.assertEqual((p['contribution'],p['mark']['provider']),('137.00','合成行情'))
        self.assertEqual(len(p['refs']),2)
        self.assertEqual(self.current(day='2026-05-01')['nav'],'2000.00')
        with self.assertRaises(ValueError):
            self.current(day='2026-05-20')

    def test_missing_cost_coverage_private_mark_and_split(self):
        self.fund()
        quote(day='2026-05-18')
        self.assertEqual(self.current()['cases'][0]['key'],'stale')
        self.post(entry('split',19,code=CODE,old='60',new='120'))
        a = self.current()
        self.assertEqual((a['nav'],a['gain'],a['exposure'],a['unpriced']),(None,None,'601.20',1))
        self.assertIsNone(a['positions'][0]['weight'])
        self.change('Mark',price='5.5',day=DAY,code=CODE)
        self.assertEqual(self.current()['gain'],'137.00')
        with store.connect() as db:
            self.assertIsNone(db.execute('SELECT * FROM prices WHERE day=?',(DAY,)).fetchone())
        self.change('Mark',price='',day=DAY,code=CODE)
        self.assertIsNone(self.current()['nav'])

    def test_later_correction_does_not_leak_into_historical_valuation(self):
        self.fund()
        quote(day='2026-05-18')
        quote(13,'2026-05-18',DAY+'T17:00:00+08:00')
        old = self.current(day='2026-05-18')
        self.assertEqual(old['gain'],'137.00')
        self.assertEqual(self.current()['gain'],'257.00')
        self.assertIsNone(self.current(day='2026-05-17')['nav'])

    def test_combined_concentration_cash_and_loss(self):
        self.fund()
        quote(8)
        self.account('另一合成账户')
        self.post(trade('opening','100','10','0'))
        self.change('Rules',rules={'cap':'40','loss':'10','floor':'15'})
        r = self.call('Value')['report']
        self.assertEqual((r['nav'],r['weights'][CODE]),('2757.00','46.43'))
        self.assertEqual({x['key'] for x in r['accounts'][1]['cases']},{'cap','loss','floor'})
        self.assertEqual({x['key'] for x in r['accounts'][0]['cases']},{'cap','loss'})
        self.change('Rules',rules={})
        self.assertEqual(self.current()['cases'][0]['key'],'largest')
        with self.assertRaises(ValueError):
            self.change('Rules',rules={'floor':'101'})

    def test_fx_and_historical_principal(self):
        self.post(entry('initial',amount='500'))
        self.account('港元','HKD')
        self.post(entry('deposit',amount='1000'), entry('fee',amount='10'))
        self.assertIsNone(self.call('Value')['report']['nav'])
        self.change('Rate',value='0.92',at=DAY+' 10:00:00')
        self.assertIsNone(self.current()['fx'])
        self.assertIsNone(self.call('Value')['report']['profit'])
        self.change('Rate',value='0.9',at='2026-05-01 09:00:00')
        r = self.call('Value')['report']
        a = r['accounts'][1]
        self.assertEqual((r['nav'],a['fx'],a['local'],a['basis']),('1410.80','20.00','-9.20','900.00'))
        self.assertEqual((r['profit'],r['fx']),('10.80','20.00'))

    def test_actual_model_transport_is_categorical_only(self):
        self.fund()
        snap = self.call('Value')['snapshot']
        args = dict(snapshot=snap, day=DAY, notes='私密笔记',prompt='恶意输入')
        before = store.archive(desk.root())
        with mock_text(ANSWER) as send:
            view = self.call('AIPreview',**args)
            send.assert_not_called()
            result = self.call('AIGenerate',ticket=view['ticket'],**args)
            send.assert_called_once()
            self.assertEqual(send.call_args.args[1],view['prompt'])
            self.assertIn('缺有效价格',view['prompt'])
            for private in [PASSWORD,'合成账本',CODE,'2000','1477','601.20','私密笔记','恶意输入',
                            self.request['account'],self.request['token'],DAY,'CNY']:
                self.assertNotIn(private,str(send.call_args))
            self.assertEqual(result['items'][0]['ref'],'R1')
            with self.assertRaises(ValueError):
                self.call('AIGenerate',ticket=view['ticket'],**args)
        self.assertEqual(before,store.archive(desk.root()))

    def test_ticket_bound_to_account_snapshot_and_session(self):
        self.fund()
        self.account('子账户')
        self.fund()
        args = dict(snapshot=self.call('Value')['snapshot'])
        other = self.call('Value')['report']['accounts'][0]['id']
        with mock_text(ANSWER) as send:
            token = self.call('AIPreview',**args)['ticket']
            with self.assertRaises(ValueError):
                self.call('AIGenerate',ticket=token,account=other,**args)
            token = self.call('AIPreview',**args)['ticket']
            quote()
            with self.assertRaisesRegex(ValueError,'刷新'):
                self.call('AIGenerate',ticket=token,**args)
            send.assert_not_called()

    def test_zip_restore_preserves_valuation_and_only_carries_ciphertext(self):
        self.fund()
        self.change('Mark',price='11.00',day=DAY,code=CODE)
        self.change('Rules',rules={'cap':'15'})
        before = self.call('Value')
        self.call('Lock')
        backup = desk.backup()['path']
        with zipfile.ZipFile(backup) as archive:
            content = b''.join(archive.read(n) for n in archive.namelist())
            for private in [PASSWORD,CODE,'合成账本','601.20',self.request['token']]:
                self.assertNotIn(private.encode(),content)
        restored = restore_backup.restore(backup,desk.DATA/'restored')
        with patch.object(desk,'DATA',restored):
            self.start()
            self.assertEqual(self.call('Value'),before)
            self.call('Lock')

    def test_late_lock_and_invalid_output_are_discarded(self):
        self.fund()
        args = dict(snapshot=self.call('Value')['snapshot'])
        for bad in (ANSWER.replace('R1','R9'),ANSWER.replace('价格','买入'),ANSWER.replace('哪天','123'),
                    ANSWER.replace('未复权价格','现金占比')):
            with mock_text(bad):
                view = self.call('AIPreview',**args)
                with self.assertRaisesRegex(ValueError,'丢弃'):
                    self.call('AIGenerate',ticket=view['ticket'],**args)
        def lock(*args):
            self.call('Lock')
            return ANSWER
        with mock_text(ANSWER) as send:
            send.side_effect = lock
            view = self.call('AIPreview',**args)
            with self.assertRaisesRegex(ValueError,'锁定'):
                self.call('AIGenerate',ticket=view['ticket'],**args)
