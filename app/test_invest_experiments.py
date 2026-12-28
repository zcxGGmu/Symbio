"""Offline lab plans and frozen public observations."""
import json
from datetime import date, timedelta
from unittest.mock import patch

import invest_store as store
from investment import factors, stability, validation, valuation
from test_invest_valuation import capital
from test_invest_statements import mainland, hongkong, H, NOW
from test_invest_samples import fact, ingest
from test_invest_strategy import at, freeze
import desk
from ai_mock import mock_text
from test_invest_statements import Local,A

CASH=dict(mode='cash',market='BOTH',threshold=80,growth=0)
FACTOR=dict(mode='factor',market='CN',quality=60,value=40,fee=3)


class Lab(Local):
    def form(self,**kw):
        return dict(dict(question='净现比低于百分之八十的公司，次年经营现金流增长比例有何差别？',
                         pool='光学制造',settings=CASH,window=dict(start=2017,holdout=2023,end=2024)),**kw)

    def api(self,name,**kw):
        return desk.action(dict(dict(scene='invest',practice=False,code=A,op='investExperiment'+name),**kw))

    def propose(self,p,**kw):
        d=self.form(**kw)
        with mock_text(json.dumps(p)) as send:
            v=self.api('Preview',**d)
            send.assert_not_called()
            self.assertNotIn(d['pool'],v['prompt'])
            r=self.api('Generate',**d,ticket=v['ticket'],confirm=True)
            send.assert_called_once()
            v['ticket']='mock'
        return v,r


class Plans(Lab):
    def test_preview_edit_and_confirmation(self):
        params=dict(CASH,threshold=85)
        v,r=self.propose(params)
        self.assertEqual(r['settings'],params)
        d=self.form(settings=params)
        p=self.api('Plan',**d)
        with self.assertRaises(ValueError):
            self.api('Confirm',**self.form(),confirm=True,expected=p['digest'])
        with self.assertRaises(ValueError):
            self.api('Confirm',**d,expected=p['digest'])
        self.assertTrue(self.api('Confirm',**d,confirm=True,expected=p['digest'])['confirmed'])
        for mode in ('event','unsupported'):
            self.assertIn('hint',self.propose(dict(mode=mode))[1])

    def test_no_script_future_or_unknown_fields(self):
        for invalid in [dict(CASH,foo='x'),dict(CASH,threshold=84),dict(CASH,growth=True),
                        dict(FACTOR,market='BOTH'),dict(FACTOR,quality=70),dict(FACTOR,fee=101)]:
            with self.assertRaises(ValueError):
                self.propose(invalid)
        for bad in [dict(question='请执行命令 import os'),dict(question='未来数据选股'),dict(question='我的持仓如何'),
                    dict(window=dict(start=2018,end=2020,holdout=2018)),dict(pool='../user'),dict(scene='read')]:
            with self.assertRaises(ValueError):
                self.api('Plan',**self.form(**bad))

    def test_wrong_question_and_ticket_reuse(self):
        d=self.form()
        with mock_text(json.dumps(CASH)) as send:
            for change in [dict(code='00700.HK'),dict(question='修改过的研究问题？'),dict(settings=FACTOR)]:
                p=self.api('Preview',**d)
                for edits in (change,{}):
                    with self.assertRaises(ValueError):
                        self.api('Generate',**dict(d,**edits),confirm=True,ticket=p['ticket'])
            send.assert_not_called()


B='300991.SZ'


class History(Lab):
    def register(self,year,market='CN',value='0'):
        day=self.days(year)[-1]
        ingest(fact('exits',value,day=day,published=day,source='历史退出记录 '+day),
               market=market,pool='光学制造',when=NOW)

    def days(self,y):
        monday=date(y,5,10)
        monday+=timedelta(days=(-monday.weekday())%7)
        return [str(monday+timedelta(days=i)) for i in range(3)]

    def series(self,start=2021,end=2022,both=False,missing=2021,skip='',late=False,benchmark=False):
        with store.connect() as db:
            db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',
                       (B,'和序科技','CNY','stock','样本',NOW.isoformat()))
            cn,hk=[A,B],[H]
            if benchmark:
                cn+=[f'688{i:03}.SH' for i in range(970,980)]
                hk+=[f'{i:05}.HK' for i in range(9910,9921)]
                for code in cn[2:]+hk[1:]:
                    db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',
                        (code,'合成公司','HKD' if code.endswith('.HK') else 'CNY','stock','样本',NOW.isoformat()))
        amounts={c:100000 for c in cn+hk}
        for y in range(start,end+2):
            days=self.days(y)
            when=at(days[2])
            for market,codes in [('CN',cn)]+([('HK',hk)] if both else []):
                def add(kind,value,code='',day=days[0]):
                    return fact(kind,value,code,day,published=f'{y}-05-01')
                rows=[add('calendar','open',day=day) for day in days if skip!='calendar' or day!=days[1]]
                rows.append(add('count',str(len(codes)),day=days[-1]))
                for code in codes:
                    cfo=(65 if code==A else 100)+(y-start)*(8 if code==A else 1)
                    net=100
                    if benchmark:
                        i,j=(cn+hk).index(code),y-start
                        ratio=42+(17*i+23*j)%104
                        growth=(37*i+11*j)%63-30+.17*(88-ratio)
                        cfo=amounts[code]
                        net=cfo*100/ratio
                        amounts[code]=round(cfo*(1+growth/100),5)
                    year=y-1
                    with patch.object(store,'clock',return_value=at(days[-1],'20:00') if late else when):
                        if market=='HK':
                            tables=hongkong()
                            tables[0].append(dict(tables[0][0],ITEM_NAME='股东应占溢利',STD_ITEM_CODE='8',AMOUNT=96))
                            tables[0].append(dict(tables[0][0],ITEM_NAME='除税后溢利',STD_ITEM_CODE='23',AMOUNT=net))
                            for table in tables:
                                for r in table:
                                    r.update(SECUCODE=code,START_DATE=f'{year}-01-01',REPORT_DATE=f'{year}-12-31',FISCAL_YEAR='12-31')
                            tables[2][0]['AMOUNT']=cfo
                            valuation.save(code,[dict(kind='release',date=f'{year}-12-31',published=f'{y}-04-28',
                                source='披露易 · 业绩公告',uid='hk-123',url=valuation.feed.HKEX+f'/listedco/listconews/sehk/{y}/0428/123_c.pdf')])
                        else:
                            tables=mainland([year])
                            for table in tables:
                                table[0]['SECUCODE']=code
                            tables[0][0].update(NETPROFIT=net,PARENT_NETPROFIT=90 if code==A else 60)
                            tables[2][0]['NETCASH_OPERATE']=cfo
                        self.ingest(tables,code)
                    if y>end:
                        continue
                    rows.extend([add('member','in',code),add('status','trading',code)])
                    if not skip=='action':
                        rows.extend(add('action','none',code,day) for day in days[1:])
                    with store.connect() as db:
                        for i,day in enumerate(days):
                            price=10+i*(1 if code==B else 2)
                            store.write_prices(db,code,[(day,price,price,price,price,1000)],'合成历史',at(day,'17:00').isoformat())
                if y<=end:
                    ingest(*rows,market=market,pool='光学制造',when=at(days[0],'10:00'))
                    freeze(days[-1],market,pool='光学制造')
                    if y!=missing or market=='HK':
                        self.register(y,market)
        return self.form(settings=dict(CASH,market='BOTH' if both else 'CN',growth=5),
                         window=dict(start=start,end=end,holdout=end))

    def benchmark(self):
        d=self.series(2017,2024,True,benchmark=True)
        d['settings']['growth']=0
        d['window']['holdout']=2023
        d['question']='净现比低于 80% 的公司，次年经营现金流增长超过 0% 的比例是否更高？'
        return d

    def run_checked(self,d):
        a=self.api('Check',**d)
        self.assertFalse(a['issues'],a['issues'][:3])
        return self.api('Run',**d,expected=a['stamp'],confirm=True)


class Audits(History):
    def test_missing_and_repaired_exit_register(self):
        d=self.series(both=True)
        a=self.api('Check',**d)
        self.assertEqual(len(a['issues']),1,a['issues'])
        self.assertIn('2021',a['issues'][0]['group'])
        with self.assertRaises(ValueError):
            self.api('Run',**d,expected=a['stamp'],confirm=True)
        self.assertFalse(self.api('List')['items'])
        self.register(2021)
        record=self.run_checked(d)
        self.assertEqual(record['result']['groups'][0][0]['rate'],100)
        self.assertEqual(record['result']['groups'][0][1]['count'],2)
        self.assertEqual(self.run_checked(d)['id'],record['id'])
        uid=record['id']
        self.assertTrue(self.api('Replay',id=uid)['verified'])
        with patch.object(validation,'algorithm',return_value='different'),self.assertRaises(ValueError):
            self.api('Replay',id=uid)
        self.assertEqual(self.api('Read',id=uid),record)
        with self.assertRaises(ValueError):
            self.api('Read',id=uid,code=H)

    def test_confirmation_rebuild_and_isolation(self):
        d=self.series(missing=None)
        a=self.api('Check',**d)
        with self.assertRaises(ValueError):
            self.api('Run',**dict(d,settings=dict(d['settings'],threshold=90)),confirm=True,expected=a['stamp'])
        with self.assertRaises(ValueError):
            self.api('Run',**d,expected=a['stamp'])
        self.register(2021,value='1')
        with self.assertRaises(ValueError):
            self.api('Run',**d,expected=a['stamp'],confirm=True)
        self.assertFalse(self.api('List')['items'])

    def test_late_disclosure(self):
        d=self.series(late=True)
        self.assertIn('披露时点',[x['check'] for x in self.api('Check',**d)['issues']])

    def test_missing_actions(self):
        d=self.series(skip='action')
        self.assertIn('公司行动',[x['check'] for x in self.api('Check',**d)['issues']])

    def test_missing_calendar(self):
        d=self.series(skip='calendar')
        self.assertIn('交易日历',[x['check'] for x in self.api('Check',**d)['issues']])

    def test_empty_group_is_not_zero(self):
        d=self.series(missing=None)
        d['settings']['threshold']=60
        self.assertIsNone(self.run_checked(d)['result']['groups'][1][0]['rate'])

    def test_prototype_192(self):
        d=self.benchmark()
        self.register(2021)
        r=self.run_checked(d)
        g=r['result']['groups']
        self.assertEqual(sum(z['count'] for pair in g for z in pair),192)
        self.assertEqual([(z['hits'],z['count']) for z in g[1]],[(11,18),(14,30)])
        # Independent check from all 192 original ratios without the production classifier.
        from fractions import Fraction
        totals=[[[0,0],[0,0]],[[0,0],[0,0]]]
        for batch in r['snapshot']['batches']:
            for x in batch['rows']:
                ratio=Fraction(str(x['cfo']))/Fraction(str(x['net']))
                count=totals[int(int(batch['period'])>=2023)][int(ratio>=Fraction(4,5))]
                count[0]+=int(Fraction(str(x['next']))>Fraction(str(x['cfo'])))
                count[1]+=1
        self.assertEqual(totals,[[[x['hits'],x['count']] for x in pair] for pair in g])
        self.assertEqual(self.api('Replay',id=r['id'])['result'],r['result'])

    def test_annual_training_respects_release_cutoff(self):
        d=self.benchmark()
        self.register(2021)
        r=self.run_checked(d)
        s=r['snapshot']
        base=r['result']['stability']
        self.assertEqual(base['holdout']['count'],48)
        self.assertEqual(len(base['rolling']),2)
        for batch in s['batches']:
            if int(batch['period'])>=2023:
                for row in batch['rows']:
                    row['next']=0
        changed=stability.cash(s)
        self.assertEqual(changed['fit'],base['fit'])
        self.assertEqual(changed['rolling'],base['rolling'])
        self.assertNotEqual(changed['holdout'],base['holdout'])
        s['batches'][0]['rows'][0]['outcome']['seen']='2025-12-01T18:00:00+08:00'
        late=stability.cash(s)['fit']['candidates'][0]['score']
        self.assertEqual(late['excluded'],base['fit']['candidates'][0]['score']['excluded']+1)

    def test_strict_boundaries_and_insufficient_window(self):
        for cash,expected in [(80,1),(79.99,0),(80.01,1)]:
            side,hit=stability.classify(dict(net=100,cfo=cash,next=cash),80,0)
            self.assertEqual((side,hit),(expected,False))
        r=self.run_checked(self.series(missing=None))
        self.assertIn('reason',r['result']['stability'])
        self.assertNotIn('holdout',r['result']['stability'])

    def test_missing_original_does_not_change_saved_result(self):
        d=self.series(missing=None)
        r=self.run_checked(d)
        with store.connect() as db:
            db.execute("DELETE FROM notes WHERE kind='sample-input-v1' AND json_extract(payload,'$.item.kind')='member'")
        self.assertTrue(self.api('Check',**d)['issues'])
        self.assertTrue(self.api('Replay',id=r['id'])['verified'])


class FactorCase(History):
    def data(self,weights=FACTOR,shares=True):
        self.series(2023,2024,missing=None)
        if shares:
            with patch.object(store,'clock',return_value=at('2023-04-27')):
                valuation.save(A,[capital(120)])
                valuation.save(B,[capital(60)])
        return self.form(question='在 A 股样本中，质量占 60%、价值占 40%，与动量低波的排序有何差异？',
                         settings=weights,window=dict(first='2023-01-01',last='2024-12-31',
                                                      test=30,step=5,cap=25,hold=5,slip=0))

    def test_compare_original_rankings_without_trade_figures(self):
        d=self.data()
        a=self.run_checked(d)
        b=self.run_checked(dict(d,settings=dict(FACTOR,quality=40,value=60)))
        pair=self.api('Read',id=a['id'],compare=b['id'])
        self.assertTrue(pair['aligned'])
        self.assertEqual(len(pair['left']['metrics']),2)
        self.assertTrue(all('首位对照' in m for m in pair['left']['metrics']))
        self.assertFalse(pair['left']['path'])

    def test_ranking_without_simulation(self):
        r=self.run_checked(self.data())
        with mock_text(''):
            prompt=self.api('Preview',id=r['id'],purpose='diagnosis')['prompt']
        self.assertIn('未验证持有收益',prompt)
        self.assertNotIn('费后收益',prompt)

    def test_reproduce_both_rankings(self):
        d=self.data()
        r=self.run_checked(d)
        catalog=self.api('Catalog')
        self.assertEqual(catalog,r['snapshot']['catalog'])
        self.assertEqual([x['key'] for x in catalog['items']],['quality','value','momentum','volatility'])
        self.assertEqual(len(r['result']['periods']),2)
        for period in r['result']['periods']:
            self.assertEqual(period['trial'],[A,B])
            self.assertEqual(period['points'],{A:20,B:-20})
            self.assertEqual(period['reference'],{A:30,B:-30})
            self.assertEqual(period['wins']['value'][A],-1)
        row=next(x for x in r['snapshot']['batches'][0]['rows'] if x['code']==A)
        self.assertAlmostEqual(row['values']['quality'],90/row['proof']['fields']['sales']['value'])
        self.assertAlmostEqual(row['values']['value'],90/(14*120))
        self.assertTrue(self.api('Replay',id=r['id'])['verified'])
        row['price']=17
        with self.assertRaises(ValueError):
            validation.results(r['snapshot'])

    def test_change_and_tie(self):
        d=self.data()
        r=self.run_checked(d)
        for weight in (0,40,50,100):
            d['settings']=dict(FACTOR,quality=weight,value=100-weight)
            other=self.run_checked(d)
            p=other['result']['periods'][0]
            self.assertEqual(p['trial'],[A,B] if weight>50 else [B,A])
            self.assertEqual(p['points'][A],2*weight-100)
            self.assertNotEqual(r['id'],other['id'])
            self.assertEqual(p['base'],[A,B])
        self.assertEqual(self.api('Read',id=r['id']),r)
        with patch.object(factors,'source_id',return_value='future'),self.assertRaises(ValueError):
            self.api('Replay',id=r['id'])

    def test_missing_value_input_when_active(self):
        d=self.data(shares=False)
        a=self.api('Check',**d)
        self.assertIn('股本',a['issues'][0]['reason'])
        d['settings']=dict(FACTOR,quality=100,value=0)
        r=self.run_checked(d)
        self.assertNotIn('value',r['result']['periods'][0]['wins'])

    def test_hk_disclosures_and_missing_shares(self):
        self.series(2023,2024,both=True,missing=None,benchmark=True)
        d=self.form(settings=dict(FACTOR,market='HK',quality=100,value=0),
                    window=dict(first='2023-01-01',last='2024-12-31',test=30,step=5,cap=25,hold=5,slip=0))
        r=self.run_checked(d)
        for b in r['snapshot']['batches']:
            self.assertEqual(len(b['rows']),12)
            for row in b['rows']:
                self.assertTrue(row['code'].endswith('.HK'))
                self.assertEqual(row['proof']['release']['uid'],'hk-123')
                self.assertAlmostEqual(row['values']['quality'],96/345)
        d['settings']=dict(FACTOR,market='HK')
        self.assertIn('股本',self.api('Check',**d)['issues'][0]['reason'])

    def test_bad_weight_and_versions(self):
        d=self.data()
        a=self.api('Check',**d)
        for invalid in (dict(quality=99),dict(value=-1,quality=101),dict(value=40.0),dict(expr='exec')):
            with self.assertRaises(ValueError):
                self.api('Run',**dict(d,settings=dict(FACTOR,**invalid)),confirm=True,expected=a['stamp'])
        with patch.object(factors,'source_id',return_value='future'),self.assertRaises(ValueError):
            self.api('Run',**d,confirm=True,expected=a['stamp'])
        self.assertFalse(self.api('List')['items'])


def event_prices(code,market='CN',missing='',action=False):
    from test_invest_samples import EARLY
    index='HSI.HK' if market=='HK' else '000300.SH'
    days=['2026-05-'+str(i) for i in range(12,28)]
    rows=[fact('status','trading',code,days[0])]
    with store.connect() as db:
        db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',
                   (index,'基准','HKD' if market=='HK' else 'CNY','index','合成',EARLY.isoformat()))
        i=0
        for day in days:
            opened=date.fromisoformat(day).weekday()<5
            rows.append(fact('calendar','open' if opened else 'closed',day=day))
            if not opened:
                continue
            rows.append(fact('action','split:0.5' if action and i==5 else 'none',code,day))
            for c,px in [(code,[100,101,104,102,103,100,97,99,98,101,100,102][i]),(index,100+i*.25)]:
                if c!=missing:
                    store.write_prices(db,c,[(day,px,px,px,px,1000)],'合成日线',at(day,'17:00').isoformat())
            i+=1
    ingest(*rows,market=market,when=EARLY)


class EventStudy(Lab):
    def example(self,code=A,**kwargs):
        event_prices(code,'HK' if code==H else 'CN',**kwargs)
        with store.connect() as db:
            x=store.write_event(db,code,'cn-101',dict(kind='公司',date='2026-05-18',time='15:20',
                                title='交付变动',text='验收延期',source='合成公告'))
        return dict(code=code,event=dict(version=x['evidence']['version']),radius=3,question='验收延期后表现如何？')

    def test_event_versions_and_inputs(self):
        d=self.example(H)
        def record(**overrides):
            request=dict(d,**overrides)
            return self.api('Run',**request,expected=self.api('Check',**request)['stamp'],confirm=True)
        with patch.object(store,'clock',return_value=at('2026-05-28')):
            a=record()
            b=record(question='事件日及市场基准如何变化？')
            pair=self.api('Read',code=H,id=a['id'],compare=b['id'])
            self.assertEqual(pair['left']['metrics']['披露版本'],d['event']['version'])
            self.assertTrue(pair['aligned'])
            self.assertEqual(len(pair['left']['path']),7)
            shorter=record(radius=1)
            diff=self.api('Read',code=H,id=a['id'],compare=shorter['id'])
            self.assertFalse(diff['aligned'])
            self.assertNotEqual(diff['left']['versions']['frame'],diff['right']['versions']['frame'])

    def test_event_review_keeps_source_local(self):
        d=self.example()
        with patch.object(store,'clock',return_value=at('2026-05-28')),mock_text('') as send:
            entry=self.api('Run',**d,expected=self.api('Check',**d)['stamp'],confirm=True)
            req=dict(purpose='diagnosis',id=entry['id'])
            view=self.api('Preview',**req)
            self.assertNotIn('验收延期',view['prompt'])
            self.assertIn('资料不足',view['prompt'])
            send.return_value=json.dumps(diagnosis(view['rows'],'company'))
            self.assertEqual(self.api('Generate',**req,confirm=True,ticket=view['ticket'])['answer']['route'],'company')

    def test_after_close_and_freeze(self):
        d=self.example()
        with self.assertRaises(ValueError):
            self.api('Check',**d)
        with patch.object(store,'clock',return_value=at('2026-05-28')):
            a=self.api('Check',**d)
            self.assertEqual(a['dates'][3],'2026-05-20')
            with self.assertRaises(ValueError):
                self.api('Run',**dict(d,radius=1),expected=a['stamp'],confirm=True)
            r=self.api('Run',**d,expected=a['stamp'],confirm=True)
            self.assertEqual(r['result']['path'][2]['spread'],0)
            self.assertIsNone(r['result']['growth'])
            self.assertEqual(self.api('Replay',id=r['id'])['result'],r['result'])
            with self.assertRaises(ValueError):
                self.api('Check',**dict(d,event=dict(version='wrong')))

    def test_prior_and_subsequent_operating_results(self):
        d=self.example()
        for y,amount in [(2025,100),(2026,120)]:
            tables=mainland([y])
            tables[2][0]['NETCASH_OPERATE']=amount
            with patch.object(store,'clock',return_value=at(f'{y+1}-04-10')):
                self.ingest(tables)
        with patch.object(store,'clock',return_value=at('2027-05-01')):
            audit=self.api('Check',**d)
            entry=self.api('Run',**d,expected=audit['stamp'],confirm=True)
            self.assertAlmostEqual(entry['result']['growth'],20)
            self.assertEqual(entry['snapshot']['financial']['prior']['term'],'2025-12-31')

    def test_hk_benchmark(self):
        d=self.example(H)
        with patch.object(store,'clock',return_value=at('2026-05-28')):
            self.assertEqual(self.api('Check',**d)['index'],'HSI.HK')

    def test_missing_reference(self):
        d=self.example(missing='000300.SH')
        with patch.object(store,'clock',return_value=at('2026-05-28')),self.assertRaisesRegex(ValueError,'收盘价'):
            self.api('Check',**d)

    def test_action(self):
        d=self.example(action=True)
        with patch.object(store,'clock',return_value=at('2026-05-28')),self.assertRaisesRegex(ValueError,'公司行动'):
            self.api('Check',**d)

    def test_industry_source_and_target(self):
        from test_invest_industry import Events
        self.doCleanups()
        t=Events()
        t.setUp()
        self.addCleanup(t.doCleanups)
        topic=t.series()
        event_prices(B)
        ref=t.origin(topic)['ref']
        data=dict(event=dict(ref=ref,target=topic['nodes'][0]['id'],id=topic['id'],rev=topic['rev'],
                             version=topic['sources'][ref]['version']),radius=3,question='验收延期后表现如何？')
        with patch.object(store,'clock',return_value=at('2026-05-28')):
            audit=self.api('Check',**data)
            self.assertEqual(audit['source']['subject'],B)
            self.assertEqual(audit['source']['pin']['code'],A)
            data['event']['rev']+=1
            with self.assertRaises(ValueError):
                self.api('Check',**data)


class AuctionLab(History):
    def tape(self,hk=False,n=17,omit='',change=0,volume=200000,skip=-1):
        from test_invest_samples import EARLY
        market='HK' if hk else 'CN'
        codes=[H,'09992.HK'] if hk else [A,B]
        index='HSI.HK' if hk else '000300.SH'
        days=[str(date(2026,5,11)+timedelta(days=i)) for i in range(60)]
        opens=[d for d in days if date.fromisoformat(d).weekday()<5][:n+2]
        with store.connect() as db:
            for code,kind in [(codes[1],'stock'),(index,'index')]:
                db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',
                           (code,'合成','HKD' if hk else 'CNY',kind,'合成',EARLY.isoformat()))
        records=[fact('calendar','open' if dt in opens else 'closed',day=dt) for dt in days if dt<=opens[-1]]
        for day in opens[2:]:
            records.extend([fact('count','2',day=day),fact('exits','0',day=day)])
        for j,code in enumerate(codes):
            with patch.object(store,'clock',return_value=EARLY):
                if hk:
                    tables=hongkong()
                    for table in tables:
                        for row in table:
                            row.update(SECUCODE=code,START_DATE='2025-04-01',REPORT_DATE='2026-03-31')
                    tables[0].append(dict(tables[0][0],ITEM_NAME='股东应占溢利',STD_ITEM_CODE='8',AMOUNT=90-30*j))
                    valuation.save(code,[dict(kind='release',date='2026-03-31',published='2026-05-06',
                        source='披露易 · 业绩公告',uid='hk-123',url=valuation.feed.HKEX+'/listedco/listconews/sehk/2026/0506/123_c.pdf')])
                else:
                    tables=mainland([2025])
                    for table in tables:
                        table[0]['SECUCODE']=code
                    tables[0][0]['PARENT_NETPROFIT']=90-30*j
                    valuation.save(code,[capital(120 if not j else 50)])
                self.ingest(tables,code)
            records.extend([fact('member','in',code,days[0]),fact('status','trading',code,days[0])])
        prices={}
        for i,day in enumerate(opens):
            curve=[100,101,100,103,105,102,108,106,110,107,108,104,108,112,111,115,112,117,116]
            prints=[]
            a=curve[i%len(curve)]+(change if i>=n else 0)
            with store.connect() as db:
                for code,px in zip(codes+[index],[a/10,(204-a+i%4)/10,100+i*.45+(i%3)*.5]):
                    op=prices.get(code,px)
                    store.write_prices(db,code,[(day,op,max(op,px),min(op,px),px,volume)],'本机合成',at(day,'17:00').isoformat())
                    prices[code]=px
                    if code==index:
                        continue
                    records.append(fact('action','none',code,day))
                    if i>=3:
                        terms=f'pos:{op}:200' if hk else f'normal:{op}'
                        records.append(fact('terms',terms,code,day))
                        if omit!=day:
                            published=at(day,'09:21' if hk else '09:25').isoformat()
                            prints.append(fact('auction',f'{op}:{volume}',code,day,published))
            if prints:
                ingest(*prints,when=at(day,'09:27'),market=market)
        ingest(*records,market=market,pool='光学制造',when=EARLY)
        for i,day in enumerate(opens[2:]):
            if i!=skip:
                freeze(day,market,pool='光学制造')
        return self.form(question='比较质量和价值组合与动量低波组合，计入费用后路径有什么变化？',
                         settings=dict(FACTOR,market=market,**(dict(quality=100,value=0) if hk else {})),
                         window=dict(first=opens[2],last=opens[-1],test=25,step=2,cap=80,hold=1,slip=2),
                         simulation=dict(capital=100000,minimum=5,participation=10,benchmark='index'))

    def test_diagnose_rolling_contradiction(self):
        d=self.tape()
        with patch.object(store,'clock',return_value=at('2026-08-01')),mock_text('') as send:
            r=self.run_checked(d)
            request=dict(id=r['id'],purpose='diagnosis')
            view=self.api('Preview',**request)
            self.assertIn('独立留出方向相反',view['prompt'])
            self.assertNotIn('100000',view['prompt'])
            send.return_value=json.dumps(diagnosis(view['rows'],'industry'))
            result=self.api('Generate',**request,confirm=True,ticket=view['ticket'])
            self.assertIn('上下游',result['question'])
            self.assertEqual(result['experiment'],r['id'])

    def test_compare_costs_and_exclude_mismatched_signal_curves(self):
        d=self.tape()
        with patch.object(store,'clock',return_value=at('2026-08-01')):
            a=self.run_checked(d)
            b=self.run_checked(dict(d,settings=dict(d['settings'],fee=40)))
            pair=self.api('Read',id=a['id'],compare=b['id'])
            self.assertTrue(pair['aligned'])
            self.assertFalse(pair['left']['exploratory'])
            self.assertTrue(pair['right']['exploratory'])
            self.assertNotEqual(pair['left']['path'],pair['right']['path'])
            self.assertIn('佣金 · 40 bp',pair['left']['metrics'])
            self.assertEqual(self.api('Replay',id=a['id'])['verification']['output'],pair['left']['output'])
            del d['simulation']
            signal=self.run_checked(d)
            clash=self.api('Read',id=a['id'],compare=signal['id'])
            self.assertFalse(clash['same'])
            self.assertFalse(clash['aligned'])
            self.assertFalse(clash['right']['path'])

    def test_compare_existing_engine(self):
        from investment import strategy
        from test_invest_strategy import config
        d=self.tape()
        with patch.object(store,'clock',return_value=at('2026-08-01')):
            r=self.run_checked(d)
            x=r['result']['simulation']
            cfg=config([b['id'] for b in r['snapshot']['batches']],momentum=0,volatility=0,quality=60,value=40)
            cfg.update(capital='100000',benchmark='index',test=25)
            cfg['fees']['slip']='2'
            for k in strategy.SIDES:
                cfg[k].update(step=2,cap=80)
            with store.connect() as db:
                classic=strategy.run(db,cfg,store.clock())
            self.assertEqual(x['stats'],classic['periods'])
            self.assertEqual(x['points'][1:],classic['points'][1:])
            self.assertEqual(x['ledger'][0]['trial']['orders'][0]['qty']%100,0)
            with store.connect() as db:
                db.execute("DELETE FROM notes WHERE kind='sample-input-v1'")
            self.assertEqual(self.api('Replay',id=r['id'])['result'],r['result'])

    def test_hk_lot_and_costs(self):
        d=self.tape(hk=True,n=6)
        with patch.object(store,'clock',return_value=at('2026-08-01')):
            r=self.run_checked(d)
            self.assertEqual(r['snapshot']['tape']['unit'],'HKD')
            first=r['result']['simulation']['ledger'][0]['trial']['orders'][0]
            self.assertEqual(first['qty']%200,0)
            self.assertGreater(float(first['fees']['stamp']),0)
            self.assertIn('sfc',first['fees'])

    def test_no_daily_open_fallback(self):
        d=self.tape(n=5,omit='2026-05-14')
        a=self.api('Check',**d)
        self.assertIn('竞价',a['issues'][0]['reason'])
        with self.assertRaises(ValueError):
            self.api('Run',**d,confirm=True,expected=a['stamp'])

    def test_no_skipped_session(self):
        d=self.tape(n=5,skip=1)
        self.assertIn('跳日',self.api('Check',**d)['issues'][0]['reason'])

    def test_capacity_and_invalid_fees(self):
        d=self.tape(n=5,volume=100)
        d['simulation']['benchmark']='equal'
        r=self.run_checked(d)
        self.assertEqual(r['result']['simulation']['stats']['all']['trial']['filled'],0)
        self.assertEqual(r['result']['simulation']['ledger'][0]['base']['orders'][0]['result'],'capacity')
        for value in (0,-1,1.1,True):
            with self.assertRaises(ValueError):
                self.api('Check',**dict(d,simulation=dict(d['simulation'],capital=value)))

    def test_alter_only_holdout_quotes(self):
        def result(change):
            t=AuctionLab()
            t.setUp()
            try:
                d=t.tape(change=change)
                with patch.object(store,'clock',return_value=at('2026-08-01')):
                    return t.run_checked(d)
            finally:
                t.doCleanups()
        first=result(0)
        second=result(2)
        self.assertEqual(first['snapshot']['batches'][:13],second['snapshot']['batches'][:13])
        old,new=[r['result']['stability'] for r in (first,second)]
        for key in ('fit','rolling','validation'):
            self.assertEqual(old[key],new[key])
        self.assertNotEqual(old['holdout']['metric'],new['holdout']['metric'])
        self.assertEqual(old['fit']['chosen']['score']['end'],old['validation']['start'])
        self.assertEqual(old['validation']['end'],old['holdout']['start'])
        self.assertEqual(old['holdout']['count'],4)
        self.assertEqual(len(old['rolling']),2)

    def test_sensitivity_with_fixed_costs_and_prior_result(self):
        d=self.tape()
        with patch.object(store,'clock',return_value=at('2026-08-01')):
            r=self.run_checked(d)
            self.assertFalse(r['exploratory'])
            z=r['result']['stability']
            self.assertEqual([x['param'] for x in z['costs']],[0,3,20,40,80])
            self.assertEqual([x['param'] for x in z['parameters']],[40,60,80])
            self.assertEqual(z['costs'][1]['score']['metric'],r['result']['simulation']['stats']['all']['trial']['net'])
            self.assertGreater(float(z['costs'][0]['score']['fees']),0)
            self.assertLess(z['costs'][-1]['score']['metric'],z['costs'][0]['score']['metric'])
            d['settings']=dict(FACTOR,quality=40,value=60)
            changed=self.run_checked(d)
            self.assertTrue(changed['exploratory'])
            self.assertTrue(self.api('Read',id=changed['id'])['exploratory'])
            self.assertEqual(self.api('Replay',id=r['id'])['result']['stability'],z)

    def test_disabled_factor_does_not_reuse_missing_values(self):
        d=self.tape(hk=True,n=8)
        with patch.object(store,'clock',return_value=at('2026-08-01')):
            stats=self.run_checked(d)['result']['stability']
            self.assertEqual([x['param'] for x in stats['parameters']],[100])
            self.assertIn('holdout',stats)

def diagnosis(rows,route='counter'):
    return dict(order=[dict(ref=r['ref'],option=i%2) for i,r in enumerate(reversed(rows))],
                route=route,question=0)


class Diagnosis(History):
    def test_bound_to_version_no_raw_data_reopens(self):
        d=self.series(missing=None)
        e=self.run_checked(d)
        other=self.run_checked(dict(d,settings=dict(d['settings'],threshold=100)))
        req=dict(id=e['id'],purpose='diagnosis')
        with mock_text('') as send:
            p=self.api('Preview',**req)
            for secret in (d['question'],A,B,d['pool'],e['id'],'acquired','provider'):
                self.assertNotIn(secret,p['prompt'])
            self.assertIn('达标率差',p['prompt'])
            send.assert_not_called()
            send.return_value=json.dumps(diagnosis(p['rows']))
            args=dict(req,ticket=p['ticket'],confirm=True)
            with self.assertRaises(ValueError):
                self.api('Generate',**dict(args,confirm=False))
            r=self.api('Generate',**args)
            self.assertEqual(r['findings'][0]['ref'],p['rows'][-1]['ref'])
            self.assertEqual(r['runtime']['model'],'fixture')
            with self.assertRaises(ValueError):
                self.api('Generate',**args)
            p=self.api('Preview',**req)
            with self.assertRaises(ValueError):
                self.api('Generate',**dict(args,id=other['id'],ticket=p['ticket']))
            send.assert_called_once()
        self.assertIsNone(self.api('Read',id=other['id'])['diagnosis'])
        old=self.api('Replay',id=e['id'])
        self.assertEqual(old['diagnosis'],r)
        self.assertEqual(old['result'],e['result'])
        self.assertEqual(old['snapshot'],e['snapshot'])
        for edit in (dict(code=H),dict(practice=True)):
            with self.assertRaises(ValueError):
                self.api('Preview',**dict(req,**edit))

    def test_invalid_model_rows_and_future_promises(self):
        req=dict(id=self.run_checked(self.series(missing=None))['id'],purpose='diagnosis')
        with mock_text('') as send:
            reply=diagnosis(self.api('Preview',**req)['rows'])
            rows=reply['order']
            for bad in [dict(reply,forecast='明年上涨'),dict(reply,order=rows[:-1]),
                        dict(reply,question=True),dict(reply,route='execute'),
                        *[dict(reply,order=[dict(rows[0],**item)]+rows[1:]) for item in
                          (dict(ref='E99'),dict(ref=rows[1]['ref']),dict(value=100),dict(option=-1))]]:
                send.return_value=json.dumps(bad)
                with self.assertRaises(ValueError):
                    self.api('Generate',**req,confirm=True,ticket=self.api('Preview',**req)['ticket'])
        self.assertIsNone(self.api('Read',id=req['id'])['diagnosis'])

    def test_recheck_after_model_returns(self):
        req=dict(id=self.run_checked(self.series(missing=None))['id'],purpose='diagnosis')
        with mock_text('') as send:
            p=self.api('Preview',**req)
            def change(*args,**kw):
                with store.connect() as db:
                    db.execute('DELETE FROM notes WHERE id=?',(req['id'],))
                return json.dumps(diagnosis(p['rows']))
            send.side_effect=change
            with self.assertRaisesRegex(ValueError,'本区实验'):
                self.api('Generate',**req,confirm=True,ticket=p['ticket'])
        with store.connect() as db:
            self.assertFalse(db.execute("SELECT 1 FROM notes WHERE kind='experiment-diagnosis-v1'").fetchone())

class FrozenEditions(History):
    def test_retro_index_uses_frozen_experiment_at_cutoff(self):
        from investment import retrospective
        e=self.run_checked(self.series(missing=None))
        with store.connect() as db:
            def rows(end):
                return retrospective.activity(db,{},dict(start='2026-01-01',end=str(end.date())),end,False)
            self.assertEqual(rows(NOW-timedelta(days=1)),[])
            item,=rows(NOW)
            self.assertEqual(item['ref'],e['id'])
            self.assertIn('留出达标',item['summary'])

    def test_restore_environment_and_old_data(self):
        from investment import experiment_archive as archive
        d=self.series(missing=None)
        e=self.run_checked(d)
        self.assertIn('python',e['archive']['environment'])
        with mock_text('') as send:
            req=dict(id=e['id'],purpose='diagnosis')
            p=self.api('Preview',**req)
            send.return_value=json.dumps(diagnosis(p['rows']))
            review=self.api('Generate',**req,confirm=True,ticket=p['ticket'])
        raw=store.archive(desk.root())
        dest=desk.root()/'copy'
        with self.assertRaises(ValueError):
            store.restore(dest,raw,practice=True)
        future=json.loads(raw)
        next(r for r in future['notes'] if r[4]==archive.KIND)[4]='experiment-environment-v2'
        with self.assertRaisesRegex(ValueError,'实验档案版本'):
            store.restore(dest,store.encoded(future))
        for kind in (archive.KIND, 'experiment-diagnosis-v1', validation.KIND):
            broken=json.loads(raw)
            row=next(r for r in broken['notes'] if r[4]==kind)
            row[-1]=json.dumps(dict(json.loads(row[-1]),extra='wrong'))
            with self.subTest(kind=kind), self.assertRaises(ValueError):
                store.restore(dest,store.encoded(broken))
        store.restore(dest,raw,practice=False)
        with store.connect(dest) as db:
            archive.validate_archive(db,False)
            with self.assertRaises(ValueError):
                archive.validate_archive(db,True)
            request=dict(op='investExperimentReplay',id=e['id'],practice=False,code=A)
            entry=archive.view(db,request,validation.load(db,request))
            self.assertEqual(entry['verification']['output'],e['archive']['output'])
            self.assertEqual(entry['diagnosis']['id'],review['id'])
            self.assertEqual(entry['archive'],e['archive'])
            db.execute("UPDATE notes SET payload=json_set(payload,'$.runtime.python','tampered') WHERE kind=?",(archive.KIND,))
            with self.assertRaises(ValueError):
                archive.validate_archive(db,False)
        with store.connect() as db:
            db.execute('DELETE FROM notes WHERE kind=?',(archive.KIND,))
        self.assertIsNone(self.run_checked(d)['archive']['environment'])

    def test_historical_library_hides_future_diagnosis_and_versions(self):
        from test_invest_library import search
        from test_invest_company import read
        d=self.series(missing=None)
        with patch.object(store,'clock',return_value=at('2026-05-20')):
            e=self.run_checked(d)
        with patch.object(store,'clock',return_value=at('2026-05-22')),mock_text('') as send:
            req=dict(id=e['id'],purpose='diagnosis')
            p=self.api('Preview',**req)
            send.return_value=json.dumps(diagnosis(p['rows']))
            self.api('Generate',**req,confirm=True,ticket=p['ticket'])
            other=self.run_checked(dict(d,question='新版本核对'))
            cut=search(category='实验档案',until='2026-05-21T18:00',subject='净现比')
            self.assertEqual([x['id'] for x in cut['items']],[e['id']])
            self.assertIsNone(self.api('Read',id=e['id'],asOf=cut['cutoff'])['diagnosis'])
            with self.assertRaises(ValueError):
                self.api('Read',id=other['id'],asOf=cut['cutoff'])
            self.assertTrue(self.api('Read',id=e['id'])['diagnosis'])
            self.assertEqual(read(category='实验档案',subject='新版本')['items'][0]['id'],other['id'])

    def test_backdated_diagnosis_cannot_enter_history_or_restored_copy(self):
        with patch.object(store,'clock',return_value=at('2026-05-20')):
            e=self.run_checked(self.series(missing=None))
        with patch.object(store,'clock',return_value=at('2026-05-22')),mock_text('') as send:
            req=dict(id=e['id'],purpose='diagnosis')
            p=self.api('Preview',**req)
            send.return_value=json.dumps(diagnosis(p['rows']))
            result=self.api('Generate',**req,confirm=True,ticket=p['ticket'])
            raw=store.archive(desk.root())
            earlier=at('2026-05-21').isoformat()
            with store.connect() as db:
                db.execute("UPDATE notes SET created=?,asof=? WHERE id=?",(earlier,earlier[:10],result['id']))
            with self.assertRaisesRegex(ValueError,'诊断'):
                self.api('Read',id=e['id'],asOf=earlier)
            broken=json.loads(raw)
            row=next(r for r in broken['notes'] if r[0]==result['id'])
            row[2:4]=[earlier[:10],earlier]
            dest=desk.root()/'clean'
            with self.assertRaisesRegex(ValueError,'诊断'):
                store.restore(dest,store.encoded(broken))
            store.restore(dest,raw)

    def test_invalid_history_must_not_fall_back_to_latest(self):
        e=self.run_checked(self.series(missing=None))
        for cutoff in (None,False,'','2026-05-19','2039-01-01T01:00:00+08:00'):
            with self.subTest(cutoff=cutoff),self.assertRaises(ValueError):
                self.api('Read',id=e['id'],asOf=cutoff)

    def test_cash_comparison_scope_and_filter(self):
        d=self.series(missing=None)
        a=self.run_checked(d)
        b=self.run_checked(dict(d,settings=dict(d['settings'],threshold=90)))
        page=self.api('List',query='年度分组')
        self.assertEqual(page['total'],2)
        self.assertEqual(self.api('List',query=a['id'][:16])['total'],1)
        self.assertEqual(self.api('List',offset=1)['items'][0]['id'],a['id'])
        compared=self.api('Read',id=a['id'],compare=b['id'])
        self.assertTrue(compared['aligned'])
        self.assertNotEqual(compared['left']['design'],compared['right']['design'])
        self.assertIn('探索 · 实验组',compared['left']['metrics'])
        for bad in (dict(compare=a['id']),dict(compare=b['id'],code=H),dict(compare='missing')):
            with self.assertRaises(ValueError):
                self.api('Read',id=a['id'],**bad)
        with patch.object(validation,'algorithm',return_value='future'):
            self.assertFalse(self.api('Read',id=a['id'])['archive']['compatible'])
            with self.assertRaises(ValueError):
                self.api('Replay',id=a['id'])
        self.assertEqual(self.api('Read',id=a['id'])['result'],a['result'])

    def test_replay_checks_actual_output_digest_after_cutoff(self):
        e=self.run_checked(self.series(missing=None))
        # Numerically equal values can still have different serialized types.
        changed=json.loads(json.dumps(e['result']))
        changed['groups'][0][0]['count']=float(changed['groups'][0][0]['count'])
        with patch.object(validation,'results',return_value=changed) as calculate:
            with self.assertRaisesRegex(ValueError,'尚不可见'):
                self.api('Replay',id=e['id'],asOf='2020-01-01T12:00:00+08:00')
            calculate.assert_not_called()
            with self.assertRaisesRegex(ValueError,'不一致'):
                self.api('Replay',id=e['id'])
            calculate.assert_called_once()
        self.assertEqual(self.api('Replay',id=e['id'])['verification']['output'],e['archive']['output'])

    def test_distinguish_data_and_configuration(self):
        d=self.series(start=2020,end=2023,missing=None)
        a=self.run_checked(d)
        b=self.run_checked(dict(d,window=dict(d['window'],start=2021)))
        diff=self.api('Read',id=a['id'],compare=b['id'])
        self.assertFalse(diff['aligned'])
        self.assertTrue(diff['same'])
        self.assertNotEqual(diff['left']['versions'],diff['right']['versions'])
