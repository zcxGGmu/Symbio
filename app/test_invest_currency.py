from test_invest_ledger import VaultCase, entry, trade, CODE
from investment import ledger


class CurrencyTests(VaultCase):
    def test_corporate_actions_and_partial_sale(self):
        b = self.post(entry('initial',amount='2000'), trade(),
                      entry('split',3,code=CODE,old='100',new='200'),
                      entry('dividend',4,code=CODE,amount='100',tax='10'),
                      trade('sell','100','6','1',5))['balance']
        self.assertEqual((b['cash'],b['dividends'],b['tax'],b['realized']),('1687.00','90.00','10.00','188.00'))
        self.assertEqual(b['positions'][CODE]['cost'],'501.00')
        with self.assertRaisesRegex(ValueError,'原股数'):
            self.post(entry('split',6,code=CODE,old='200',new='100'))
        with self.assertRaisesRegex(ValueError,'股息税'):
            self.post(entry('dividend',6,code=CODE,amount='10',tax='20'))
        b = self.post(entry('split',6,code=CODE,old='100',new='25'))['balance']
        self.assertEqual(b['positions'][CODE]['cost'],'501.00')
        self.assertEqual(b['cash'],'1687.00')

    def test_expenses_not_principal(self):
        b = self.post(entry('deposit',amount='200'),entry('fee',amount='6'),entry('refund',amount='2'))['balance']
        self.assertEqual((b['fees'],b['cash'],b['realized'],b['net']),('4.00','196.00','-4.00','200.00'))
        with self.assertRaisesRegex(ValueError,'退费'):
            self.post(entry('refund',amount='5'))

    def test_native_balances_missing_expired_and_revised_rates(self):
        self.post(entry('initial',amount='500'))
        self.account('港元','HKD')
        self.post(entry('deposit',amount='700'))
        def rate(at,value):
            r = self.call('Rate',at=at,value=value)
            self.request.update(rev=r['rev'])
            return r
        self.assertIsNone(self.start()['cash']['converted'])
        with self.assertRaisesRegex(ValueError,'时间'):
            rate('2026-05-20 12:00:00','0.9')
        old = rate('2026-05-01 12:00:00','0.89')
        self.assertIsNone(old['cash']['converted'])
        at = '2026-05-18 12:00:00'
        r = rate(at,'0.91')
        self.assertEqual(r['cash']['totals'],{'CNY':'500.00','HKD':'700.00'})
        self.assertEqual(r['cash']['converted'],'1137.00')
        updated = rate(at,'0.92')
        self.assertEqual(updated['cash']['converted'],'1144.00')
        self.assertEqual(len(updated['rates']),3)
        self.assertIsNone(ledger.rate_at(updated,'2026-05-15 12:00:00'))
        self.assertEqual(ledger.rate_at(updated,'2026-05-02 12:00:00')['value'],'0.89')

    def test_import_dividend_and_split(self):
        self.post(trade('opening'))
        csv = ('日期,类型,代码,原股数,新股数,金额,股息税\n'
               '20260503,拆并股,600123,100,200,,\n'
               '20260504,分红,600123,,,100,10')
        data = dict(csv=csv,mapping=self.call('Columns',csv=csv)['mapping'])
        a = self.change('Import',permit=self.call('Preview',**data)['permit'],**data)
        self.assertEqual(a['balance']['dividends'],'90.00')
        self.assertEqual(a['balance']['positions'][CODE]['qty'],'200')
