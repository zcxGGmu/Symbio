from test_invest_ledger import VaultCase, CODE
import desk
import invest_store as store

CSV = ('\ufeff成交日期,成交时间,业务名称,股票代码,成交数量,成交价,总费用,金额,成交编号\r\n'
       '20260501,090000,期初现金,,,,,"5,000",\r\n'
       '20260502,093100,买入,600123,100,10,2,,A99\r\n'
       '20260502,093100,买入,600123,100,10,2,,A98\r\n')


class ImportTests(VaultCase):
    def sample(self, csv=CSV):
        return dict(csv=csv,mapping=self.call('Columns',csv=csv)['mapping'])

    def test_preview_is_readonly_and_file_bound(self):
        data = self.sample()
        snapshot = store.archive(desk.root())
        seen = self.call('Preview',**data)
        self.assertIn(['现金','0.00','2996.00'],seen['diff'])
        self.assertIn([CODE+' 股数','0.00','200.00'],seen['diff'])
        with self.assertRaisesRegex(ValueError,'预览'):
            self.call('Import',permit=seen['permit'],**self.sample(CSV.replace('A98','other')))
        self.assertEqual(snapshot,store.archive(desk.root()))
        a = self.change('Import',permit=self.call('Preview',**data)['permit'],**data)
        self.assertEqual(a['balance']['cash'],'2996.00')
        self.assertNotIn('A98',str(a))
        repeated = self.call('Preview',**data)
        self.assertEqual([i['status'] for i in repeated['rows']],['重复']*3)
        self.assertNotIn('permit',repeated)
        conflict = self.call('Preview',**self.sample(CSV.replace('100,10','100,11')))
        self.assertIn('冲突',conflict['rows'][1]['error'])
        self.assertNotIn('permit',conflict)

    def test_no_reference_occurrences_and_manual_mapping(self):
        data = self.sample(CSV.replace('股票代码','custom'))
        data['mapping'].update(reference=-1,code=3)
        result = self.call('Preview',**data)
        self.assertTrue(all(x['inferred'] for x in result['rows']))
        a = self.change('Import',permit=result['permit'],**data)
        self.assertEqual(a['balance']['positions'][CODE]['cost'],'2004.00')
        self.assertEqual(self.call('Preview',**data)['added'],0)

    def test_bad_rows_have_fields_and_no_commit(self):
        for csv,field in [(CSV.replace('100,10','-1,10'),'股数'),(CSV.replace('10,2','10,=2'),'费用'),
                          (CSV.replace('5,000','50'),'现金'),(CSV.replace('A99','x,x'),'列数')]:
            data = self.sample(csv)
            result = self.call('Preview',**data)
            self.assertEqual(result['rows'][1]['line'],3)
            self.assertIn(field,result['rows'][1]['error'])
            self.assertNotIn('permit',result)
            with self.assertRaises(ValueError):
                self.call('Import',**data)
        self.assertFalse(self.start()['accounts'][0]['entries'])

    def test_hk_code_and_cross_account_permit(self):
        data = self.sample()
        permit = self.call('Preview',**data)['permit']
        self.account('合成港币','HKD')
        with self.assertRaises(ValueError):
            self.call('Import',permit=permit,**data)
        hk = self.call('Preview',**self.sample(CSV.replace('600123','700')))
        self.assertEqual(hk['rows'][1]['item']['code'],'00700.HK')
