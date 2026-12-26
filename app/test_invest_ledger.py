import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import invest_store as store
from investment import vault
from test_invest_store import NOW

PASSWORD = 'synthetic sample only'
CODE = '600123.SH'


def entry(kind, day=1, **fields):
    return dict(kind=kind, at=f'2026-05-{day:02} 09:35:00', **fields)


def trade(kind='buy', qty='100', price='10', fee='2', day=2, code=CODE, **more):
    return entry(kind, day, code=code, qty=qty, price=price, fee=fee, **more)


class VaultCase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for manager in (patch.object(desk, 'DATA', Path(tmp.name)), patch.object(store, 'clock', return_value=NOW)):
            manager.start()
            self.addCleanup(manager.stop)
        self.request = dict(scene='invest', practice=False)
        self.start(create=True)
        self.addCleanup(self.call,'Lock')
        self.account()

    def start(self, **args):
        result = self.call('Open', password=PASSWORD, **args)
        self.request.update(token=result['token'], rev=result['rev'])
        return result

    def call(self, op, **args):
        return desk.action(dict(self.request, op='investLedger'+op, **args))

    def change(self, op, **args):
        result = self.call(op, **args)
        self.request.update(rev=result['rev'])
        return result['accounts'][-1]

    def account(self, alias='合成账本', currency='CNY'):
        self.request['account'] = self.change('Account', alias=alias, currency=currency)['id']

    def post(self, *rows):
        return self.change('Post', entries=list(rows))


class LedgerTests(VaultCase):
    def test_basis_revision_and_rollback(self):
        a = self.post(entry('initial',amount='2000'), trade(), trade('sell','40','12','1',3))
        b = a['balance']
        self.assertEqual((b['cash'], b['initial'], b['net'], b['realized']), ('1477.00','2000.00','0.00','78.20'))
        self.assertEqual(b['positions'][CODE]['cost'],'601.20')
        first, buy, sell = a['entries']
        raw = store.archive(desk.root())
        for e in (buy, first):
            with self.assertRaises(ValueError):
                self.post(dict(kind='void', replaces=e['id']))
        self.assertEqual(raw, store.archive(desk.root()))
        updated = self.post(trade('sell','50','12','1',3,replaces=sell['id']))
        self.assertEqual(updated['balance']['realized'],'98.00')
        self.assertEqual(updated['entries'][-1]['version'],2)
        final = self.post(dict(kind='void', replaces=updated['entries'][-1]['id']))
        self.assertEqual(final['balance']['cash'],'998.00')
        self.assertEqual(final['entries'][:3],a['entries'])
        with self.assertRaises(ValueError):
            self.post(dict(kind='void', replaces=sell['id']))

    def test_shares_rounding_and_funding(self):
        a = self.post(trade('opening','3','0.333333','0'), entry('deposit',amount='5'),
                      entry('withdraw',amount='1'), entry('fee',amount='0.20'),
                      trade('sell','1','2','0',3), trade('sell','2','2','0',4))
        self.assertEqual(a['balance'],dict(initial='1.00',cash='9.80',net='4.00',fees='0.20',realized='4.80',
                         dividends='0.00',tax='0.00',expenses='0.20',
                         positions={CODE:dict(qty='0.00',cost='0.00',realized='5.00',fees='0.00',
                                              dividends='0.00',tax='0.00')}))

    def test_validation_and_account_boundaries(self):
        row = self.post(entry('initial',amount='2'))['entries'][0]
        self.account('海外','HKD')
        for bad in (trade(), entry('deposit',20,amount='12'),entry('fee',amount='1.002'),
                    entry('deposit',amount='NaN'), dict(kind='void',replaces=row['id'])):
            with self.assertRaises(ValueError):
                self.post(bad)
        self.assertEqual(self.post(entry('deposit',amount='1'))['balance']['cash'],'1.00')

    def test_zone_lock_expiry_and_revision(self):
        original = self.request.copy()
        self.post(entry('initial',amount='2000'))
        with self.assertRaisesRegex(ValueError,'版本'):
            desk.action(dict(original, op='investLedgerPost',entries=[entry('deposit',amount='2')]))
        with self.assertRaisesRegex(ValueError,'锁定'):
            self.call('Post', practice=True, entries=[])
        with patch.object(vault.time, 'monotonic',return_value=10**12), self.assertRaisesRegex(ValueError,'锁定'):
            self.post(entry('fee',amount='2'))
        self.call('Lock')
        with self.assertRaisesRegex(ValueError,'锁定'):
            self.post(entry('fee',amount='2'))

    def test_private_ciphertext_backup_and_wrong_password(self):
        self.post(entry('initial',amount='1234567.89'),trade())
        data = store.archive(desk.root())
        for raw in (data, (desk.root()/store.PATH).read_bytes(),store.encoded(store.snapshot())):
            for value in ('合成账本',CODE,PASSWORD,'1234567.89',self.request['token']):
                self.assertNotIn(value.encode(),raw)
        restored = desk.root()/'copy'
        store.restore(restored,data)
        with patch.object(desk,'DATA',restored):
            with self.assertRaisesRegex(ValueError,'解锁'):
                self.call('Open',password='wrong password')
            self.assertEqual(self.start()['accounts'][0]['balance']['cash'],'1233565.89')
            self.call('Lock')
        damaged = json.loads(data)
        damaged['notes'][0][-1] = '{}'
        with self.assertRaises(ValueError):
            store.restore(desk.root()/'broken',store.encoded(damaged))

    def test_known_aes_gcm_vector_and_authentication(self):
        key, nonce = bytes(32), bytes(12)
        body, tag = vault.aes(key,nonce,b'',bytes(16))
        self.assertEqual((body.hex(),tag.hex()),('cea7403d4d606b6e074ec5d3baf39d18','d0d1c8a799996bf0265b98b5d48ab919'))
        for aad, mac in ((b'wrong zone', tag), (b'',bytes(16))):
            with self.assertRaises(ValueError):
                vault.aes(key,nonce,aad,body,mac)
