import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import desk
import engine
import invest_ai as ai
import invest_reading as reading
from ai_mock import mock_text
import invest_store as m
from test_invest_store import NOW, tx, BARS


def answer(ref='E1'):
    parts = {k:dict(text='测试判断',refs=[ref]) for k in ('finding','hypothesis','counter','test')}
    return json.dumps(dict(parts, ask='什么会推翻？'))


class ResearchSession(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        route={'info':{'model':'TEST'},'patch':[]}
        for p in (patch.object(desk,'DATA',Path(temp.name)), patch.object(m,'clock',return_value=NOW),
                  patch.object(engine,'scoped_profile',return_value=(route,'synthetic'))):
            p.start()
            self.addCleanup(p.stop)
        with patch.object(m,'fetch',return_value=tx()):
            m.refresh('600519.SH')
        self.args=dict(code='600519.SH',task='解释变化',question='请解释',items=self.research()['items'])

    def research(self):
        return m.snapshot()['stocks'][0]['research']

    def preview(self):
        return desk.action(dict(self.args,op='investReviewPreview'))

    def generate(self,p):
        return desk.action(dict(self.args,op='investReviewGenerate',ticket=p['ticket']))

    def test_ticket_evidence_and_history(self):
        with patch.object(engine,'run',return_value=answer()) as runner:
            preview=self.preview()
            runner.assert_not_called()
            first=self.generate(preview)
            with self.assertRaisesRegex(ValueError,'预览'):
                self.generate(preview)
            self.args.update(task='跟踪假设',previous=first['id'])
            preview=self.preview()
            self.assertIn('测试判断',preview['prompt'])
            self.assertEqual(self.generate(preview)['previous'],first['id'])
            self.assertEqual(len(self.research()['history']),2)
            self.assertEqual(runner.call_count,2)

    def test_reject_unknown_refs_and_stale_inputs(self):
        with patch.object(engine,'run',return_value=answer('E99')):
            with self.assertRaisesRegex(ValueError,'引用'):
                self.generate(self.preview())
        self.assertEqual(self.research()['history'],[])
        preview=self.preview()
        self.args['question']='其他内容'
        with self.assertRaisesRegex(ValueError,'预览'):
            self.generate(preview)
        self.args['items'][0]['text']='fake'
        with self.assertRaisesRegex(ValueError,'更新'):
            self.preview()

    def test_new_observations_trigger_review(self):
        with patch.object(engine,'run',return_value=answer()):
            self.generate(self.preview())
        with patch.object(m,'fetch',return_value=tx(bars=[BARS[0],[*BARS[1][:-1],'599']])):
            m.refresh('600519.SH',True)
        r=self.research()
        self.assertTrue(r['changed'])
        self.assertNotEqual(r['history'][0]['items'],r['items'])

    def test_exclude_manual_notes_and_nonmatching_reports(self):
        m.save_event('600519.SH',dict(event=dict(title='私人记录',source='本地',
                date='2026-05-19',time='16:00',kind='公司',text='私人内容')))
        self.assertNotIn('私人',self.preview()['prompt'])
        with self.assertRaises(ValueError):
            ai.parse('invalid',[])

    def test_each_section_and_follow_up_must_use_its_own_citations(self):
        items=[dict(id='E1',code='600519.SH',text='2025年营收100万元。'),
               dict(id='E2',code='600519.SH',text='2024年营收80万元。')]
        for key in ('finding','hypothesis','counter','test','ask'):
            reply=json.loads(answer())
            if key=='ask':
                reply[key]='2024年营收80万元'
            else:
                reply[key]['text']='2024年营收80万元'
            with self.assertRaisesRegex(ValueError,'引用'):
                ai.parse(json.dumps(reply),items,'600519.SH')
        reply=json.loads(answer())
        reply['finding']['text']='2025年营收100万元。'
        self.assertEqual(ai.parse(json.dumps(reply),items,'600519.SH'),reply)
        with self.assertRaises(ValueError):
            ai.parse(json.dumps(reply),items,'00700.HK')

    def test_review_empty_rejection_and_auditable_inputs(self):
        with mock_text('{"findings":[]}') as send:
            self.assertTrue(self.generate(self.preview())['empty'])
            self.assertEqual(self.research()['history'],[])
            invalid=json.loads(answer())
            invalid['finding']['text']='收盘 12 亿美元'
            send.return_value=json.dumps(invalid)
            with self.assertRaisesRegex(ValueError,'引用'):
                self.generate(self.preview())
            self.assertEqual(self.research()['history'],[])
            send.return_value=answer()
            out=self.generate(self.preview())
        self.assertTrue(reading.audited(out))
        self.assertEqual(len(out['items'][0]['calculation']['values']),2)
        out['result']['finding']['text']='被修改'
        self.assertFalse(reading.audited(out))

    def test_same_prompt_different_internal_version_invalidates_ticket(self):
        with mock_text(answer()) as send:
            preview=self.preview()
            with m.connect() as db:
                db.execute("UPDATE prices SET fetched='2026-05-19T17:59:59+08:00'")
            self.args['items']=self.research()['items']
            with self.assertRaisesRegex(ValueError,'预览'):
                self.generate(preview)
            send.assert_not_called()
            self.assertFalse(self.research()['history'])

    def test_tampered_history_cannot_become_prior_hypothesis(self):
        with mock_text(answer()):
            doc=self.generate(self.preview())
        with m.connect() as db:
            doc['items'][0]['text']='伪造收盘'
            db.execute('UPDATE notes SET payload=? WHERE id=?',(json.dumps(doc),doc['id']))
        self.assertEqual(self.research()['invalidHistory'],1)
        self.assertFalse(self.research()['history'])
        self.args.update(task='跟踪假设',previous=doc['id'])
        with self.assertRaisesRegex(ValueError,'历史版本'):
            self.preview()

    def test_publish_day_boundary_and_growth_inputs(self):
        code=self.args['code']
        with m.connect() as db:
            for year,value in [(2025,100),(2026,130)]:
                day=f'{year}-03-31'
                doc=dict(kind='财报',term=day,start=f'{year}-01-01',source='摘要',
                         title='一季度财报',date=f'{year}-05-19',time='23:59',unit='CNY',
                         data=[value,20,10],text=f'{year}年营收{value}亿元。')
                m.write_event(db,code,'period-'+day,doc,'date')
        self.assertFalse(any(x['title']=='同口径核验' for x in self.research()['items']))
        with patch.object(m,'clock',return_value=NOW.replace(day=20)):
            derived=next(x for x in self.research()['items'] if x['title']=='同口径核验')
        self.assertIn('+30.00%',derived['text'])
        values=derived['calculation']['values']
        self.assertIn('130亿元',values[0])
        self.assertIn('100亿元',values[1])

    def accounts(self, code='600519.SH'):
        from test_invest_statements import mainland
        tables=mainland()
        for i,(year,net,cfo,parent) in enumerate([(2025,61.75,32.21,58),(2024,46.26,53.70,43),(2023,41.20,44,39)]):
            for table in tables:
                table[i]['SECUCODE']=code
            tables[0][i].update(NETPROFIT=round(net*1e8),PARENT_NETPROFIT=parent*10**8)
            tables[1][i].update(ACCOUNTS_RECE=round((88.20 if not i else 61.40)*1e8))
            tables[2][i].update(NETCASH_OPERATE=round(cfo*1e8))
            if year==2023:
                continue
            day=f'{year}-12-31'
            doc=dict(kind='财报',term=day,start=f'{year}-01-01',source='合成财报',
                     title='累计业绩',date=f'{year+1}-04-28',time='19:36',unit='CNY',
                     data=[483.93 if not i else 448.26,parent,cfo],
                     text=f'{year} 年归母净利润 {parent}，经营现金流 {cfo}。')
            with m.connect() as db:
                m.write_event(db,code,'period-'+day,doc,'date')
        self.args.update(question='利润增长，为什么经营现金流下降？',items=self.research()['items'])
        return tables

    def test_consolidated_chart_frozen_at_generation_and_bound_to_audit(self):
        from investment import statements as st
        tables=self.accounts()
        with patch.object(st.feed,'reports',side_effect=tables):
            st.sync(self.args['code'])
        ref=self.args['items'][-1]['id']
        reply=dict(json.loads(answer(ref)),figure={'kind':'fake','ratio':900})
        with mock_text(json.dumps(reply)):
            preview=self.preview()
            self.assertNotIn('61.75',preview['prompt'])
            saved=self.generate(preview)
        figure=saved['result']['figure']
        self.assertEqual((figure['kind'],figure['ref'],figure['unit']),('consolidated',ref,'CNY'))
        self.assertEqual([round(x['ratio'],2) for x in figure['points']],[106.80,116.08,52.16])
        self.assertEqual(figure['points'][-1]['profit'],6175000000)
        self.assertEqual(figure['pins'],{})
        tables[0][0]['NETPROFIT']=100
        with patch.object(st.feed,'reports',side_effect=tables):
            st.sync(self.args['code'])
        self.assertEqual(self.research()['history'][0]['result']['figure'],figure)
        with mock_text(answer(ref)):
            new=self.generate(self.preview())['result']['figure']
        self.assertEqual(new['kind'],'summary')
        self.assertEqual(new['points'][-1]['profit'],58)
        self.assertNotIn('ratio',new['points'][-1])
        figure['points'][0]['profit']=0
        self.assertFalse(reading.audited(saved))

    def test_figure_never_guesses_basis_or_matches_unrelated_material(self):
        from investment import statements as st
        tables=self.accounts()
        tables[2][0]['NETCASH_OPERATE']+=100000
        with patch.object(st.feed,'reports',side_effect=tables):
            st.sync(self.args['code'])
        with mock_text(answer('E3')) as send:
            figure=self.generate(self.preview())['result']['figure']
            self.assertEqual(figure['kind'],'summary')
            self.assertEqual(figure['growth'],ai.change(32.21,53.70))
            send.return_value=answer('E1')
            price=self.generate(self.preview())['result']['figure']
            self.assertEqual(price['kind'],'price')
            self.assertEqual([p['close'] for p in price['points']],[11,12])
            self.assertEqual(price['growth'],ai.change(12,11))
        s=m.snapshot()['stocks'][0]
        s['research']['items'][2]['version']='wrong'
        self.assertIsNone(ai._figure(s,json.loads(answer('E3')),NOW))

    def pinned(self):
        from investment import statements as st
        tables=self.accounts(self.args['code'])
        with patch.object(st.feed,'reports',side_effect=tables):
            st.sync(self.args['code'])
        packet=st.snapshot(self.args['code'])
        packet['periods'][0]['pdf']=dict(id='annual',code=self.args['code'],digest='a'*64,
                                        created=NOW.isoformat())
        pages=[dict(page=page,ocr=False,text='单位：人民币亿元\n2025 年    2024 年\n'+line)
               for page,line in [(82,'应收账款  88.20  61.40'),(86,'净利润  61.75  46.26'),
                                 (90,'经营活动产生的现金流量净额  32.21  53.70')]]
        reply=json.loads(answer('E3'))
        reply['finding']=dict(text='归母净利润增长，经营现金流却在下降。',refs=['E2','E3'])
        reply['hypothesis']['text']='回款变慢是一种可能，采购付款提前也会压低当期现金净额。'
        reply['counter']['text']='如果销售收现仍在增长，就需要进一步检查采购支出和结算时点。'
        reply['test']['text']='核对应收账龄与期后回款明细，判断收款周期是否真的变长。'
        reply['ask']='如何区分回款变慢和付款提前？'
        with patch.object(st,'snapshot',return_value=packet), \
                patch.object(st.filings,'verified_pages',return_value=pages),mock_text(json.dumps(reply)):
            return self.generate(self.preview())

    def test_latest_page_pins_have_same_version_and_original_values(self):
        figure=self.pinned()['result']['figure']
        self.assertEqual({k:p['page'] for k,p in figure['pins'].items()},
                         dict(net=86,cfo=90,receivable=82))
        self.assertTrue(all(p['scale']==10**8 and p['id']=='annual' and p['digest']=='a'*64
                            for p in figure['pins'].values()))

    def test_selected_materials_revalidate_scope_ticket_and_follow_up(self):
        self.accounts()
        all_items=self.args['items']
        with mock_text(answer('E2')) as send:
            first=self.generate(self.preview())
            self.args.update(task='跟踪假设',previous=first['id'],selection=['E2'],items=all_items[1:2])
            p=self.preview()
            material=json.loads(p['prompt'].split('研究材料\n')[-1])
            self.assertEqual([x['id'] for x in material['evidence']],['E2'])
            self.assertEqual(material['priorHypothesis']['evidence'],[])
            self.assertNotIn(all_items[0]['text'],p['prompt'])
            self.args.update(selection=['E1','E2'],items=all_items[:2])
            with self.assertRaisesRegex(ValueError,'预览'):
                self.generate(p)
            self.assertEqual(send.call_count,1)
            self.args.update(selection=['E2'],items=all_items[1:2])
            doc=self.generate(self.preview())
            self.assertEqual(doc['items'],all_items[1:2])
            self.assertTrue(reading.audited(doc))
            self.assertFalse(self.research()['changed'])
            for selection in ([],None,'E2',['E2','E2'],['E7'],['E2','E1']):
                self.args['selection']=selection
                with self.assertRaises(ValueError):
                    self.preview()
            self.args.update(selection=['E2'],items=[dict(all_items[1],text='伪造正文')])
            with self.assertRaisesRegex(ValueError,'更新'):
                self.preview()
            self.args['items']=all_items[1:2]
            send.return_value=answer('E1')
            with self.assertRaisesRegex(ValueError,'引用'):
                self.generate(self.preview())

    def test_pool_agenda(self):
        row=dict(code='600519.SH',reason='原因',question='追问',refs=['E1'])
        p=desk.action(dict(op='investAgendaPreview'))
        self.assertNotIn('私人',p['prompt'])
        with patch.object(engine,'run',return_value=json.dumps(dict(agenda=[row]))):
            saved=desk.action(dict(op='investAgendaGenerate',ticket=p['ticket']))
        self.assertEqual(saved,m.snapshot()['agenda'])
        inputs=ai.pool(m.snapshot()['stocks'])
        self.assertEqual(ai.agenda_parse('{"agenda":[]}',inputs),[])
        for proposals in ([dict(row,code='00001.HK')],[row,row],[dict(row,refs=['E85'])],[dict(row,reason='营收 12 亿元')]):
            with self.assertRaises(ValueError):
                ai.agenda_parse(json.dumps(dict(agenda=proposals)),inputs)
        with patch.object(m,'fetch',return_value=tx(bars=[BARS[0],[*BARS[1][:-1],'301']])):
            m.refresh('600519.SH',True)
        self.assertIsNone(m.snapshot()['agenda'])
