"""Offline hypothesis proposals, strict plans, observed market data, linked results and review."""
import json
from unittest.mock import patch

import desk
import engine
import invest_store as store
from ai_mock import mock_text
from investment import hypothesis as hyp, strategy
from test_invest_strategy import Local,call,series,financials,config,END,A,B,DATES,at,ingest,fact

TEXT = '比较质量与价值各半和动量低波，每两个开市日调仓，样本外回撤能否更浅？'
ANSWER = dict(trial=dict(weights=dict(momentum=0,volatility=0,quality=50,value=50),step=2),
              period='outside',benchmark='keep',metrics=['drawdown','net','benchmark','turnover'])


def ask(op,**kw):
    with patch.object(store,'clock',return_value=END):
        return call('investHypothesis'+op,**kw)


def setup(test,count=4,finance=True,**kw):
    ids = series(count,**kw)
    if finance:
        financials(test)
    return dict(config=config(ids),hypothesis=TEXT)


def proposal(payload,answer=ANSWER):
    with mock_text(json.dumps(answer,ensure_ascii=False)):
        ticket = ask('Preview',**payload)['ticket']
        return ask('Generate',**payload,ticket=ticket,confirm=True)


def execution(plan,**kw):
    return ask('Run',**dict(dict(confirm=True,remember=False,expected=plan['expected'],
                                 token=plan.get('token','')),**kw))


def response(entry):
    return dict(items=[dict(ref=x['id'],state=x['state'],check=x['options'][0])
                       for x in reversed(entry['hypothesis']['items'])])


def review(entry):
    with mock_text(json.dumps(response(entry),ensure_ascii=False)):
        ticket = ask('ReviewPreview',id=entry['id'])['ticket']
        return ask('ReviewGenerate',id=entry['id'],ticket=ticket,confirm=True)


class Hypotheses(Local):
    def setUp(self):
        super().setUp()
        p = patch.object(hyp,'_plans',{})
        p.start()
        self.addCleanup(p.stop)

    def test_preview_is_exact_minimal_and_not_a_simulation(self):
        payload=setup(self)
        payload['config']['capital']='876543.21'
        with mock_text(json.dumps(ANSWER)) as send,patch.object(strategy,'run',side_effect=AssertionError):
            preview=ask('Preview',**payload)
            send.assert_not_called()
            self.assertIn(TEXT,preview['prompt'])
            self.assertEqual(preview['runtime']['model'],'fixture')
            self.assertIn('审阅员',preview['instructions'])
            for secret in (A,B,'小样本','876543',DATES[3],payload['config']['samples'][0],'东方财富'):
                self.assertNotIn(secret,preview['prompt'])
            plan=ask('Generate',**payload,ticket=preview['ticket'],confirm=True)
            self.assertEqual(send.call_args.args[1],preview['prompt'])
            self.assertEqual(plan['plan']['config']['capital'],'876543.21')
            self.assertEqual(plan['plan']['config']['trial']['step'],2)
            self.assertEqual(plan['plan']['original']['trial']['step'],1)
            self.assertEqual(plan['plan']['config']['base'],payload['config']['base'])
            self.assertIn('已披露股本',plan['plan']['coverage']['fields'])
            self.assertEqual(ask('List')['items'],[])
            with self.assertRaises(ValueError):
                ask('Generate',**payload,ticket=preview['ticket'],confirm=True)
            send.assert_called_once()

    def test_confirmation_and_one_time_run_are_separate(self):
        p=proposal(setup(self))
        with patch.object(strategy,'run',side_effect=AssertionError):
            for kw in (dict(confirm=False),dict(confirm=1),dict(expected='x'),dict(remember=1),
                       dict(config=p['plan']['config']),dict(practice=True),dict(token='other')):
                with self.assertRaises(ValueError):
                    execution(p,**kw)
        p['plan']['config']['trial']['hold']=18
        entry=execution(p)
        self.assertEqual(entry['report']['input']['trial']['hold'],1)
        with self.assertRaises(ValueError):
            execution(p)
        self.assertEqual(len(ask('List')['items']),1)

    def test_draft_expires_and_rejects_data_changes_before_run(self):
        payload=setup(self)
        p=proposal(payload)
        with patch.object(hyp.time,'monotonic',return_value=10**14),self.assertRaisesRegex(ValueError,'失效'):
            execution(p)
        other=proposal(payload)
        ingest(fact('terms','risk:10',A,DATES[3]),when=at(DATES[3],'09:18'))
        with self.assertRaisesRegex(ValueError,'依据已变化'):
            execution(other)
        self.assertEqual(ask('List')['items'],[])

    def test_late_event_and_auction_revision_do_not_change_a_frozen_plan(self):
        payload=setup(self)
        planned=proposal(payload)
        day=DATES[3]
        with patch.object(store,'clock',return_value=END),store.connect() as db:
            store.write_event(db,A,'ex-'+day,dict(date=day,time='00:00',
                title='事后补录除权',kind='公司',source='样本',text='提示'),'date')
        ingest(fact('auction','9:200',A,day,at(day,'09:25').isoformat()),when=END)
        new=proposal(payload)
        self.assertEqual(planned['expected'],new['expected'])
        self.assertEqual(execution(planned),execution(new))

    def test_hk_uses_local_index_and_inherits_unmentioned_settings(self):
        payload=setup(self,hk=True,finance=False)
        answer=dict(trial=dict(step=2),period='all',benchmark='index',metrics=['benchmark','fees','fillRate'])
        payload['hypothesis']='调仓改为每两天一次，能否跑赢本地指数？'
        draft=proposal(payload,answer)
        plan=draft['plan']
        self.assertEqual(plan['config']['trial']['weights'],payload['config']['trial']['weights'])
        self.assertIn('恒生指数',str(plan['coverage']['fields']))
        entry=execution(draft)
        self.assertEqual(entry['hypothesis']['items'][0]['control'],entry['report']['periods']['all']['benchmark'])
        self.assertIsNotNone(entry['hypothesis']['items'][0]['control'])

    def test_changed_hypothesis_config_or_zone_rejects_ticket(self):
        payload=setup(self)
        with mock_text(json.dumps(ANSWER)) as send:
            for kw in (dict(hypothesis=TEXT+'改为价值'),dict(config=dict(payload['config'],seed=2)),
                       dict(practice=True),dict(scene='read'),dict(practice=1),dict(confirm=False)):
                ticket=ask('Preview',**payload)['ticket']
                args=dict(payload,ticket=ticket,confirm=True)
                with self.assertRaises(ValueError):
                    ask('Generate',**{**args,**kw})
            send.assert_not_called()

    def test_preview_without_model_and_busy_do_not_generate(self):
        payload=setup(self)
        with patch.object(engine.model_selection,'resolve',side_effect=ValueError('未配置')):
            self.assertNotIn('ticket',ask('Preview',**payload))
        with mock_text(json.dumps(ANSWER)) as send:
            ticket=ask('Preview',**payload)['ticket']
            with engine.mutex,self.assertRaisesRegex(ValueError,'正在处理'):
                ask('Generate',**payload,ticket=ticket,confirm=True)
            send.assert_not_called()

    def test_concurrent_data_change_while_generating_discards_answer(self):
        payload=setup(self)
        def change(*a,**kw):
            ingest(fact('status','halted',B,DATES[3]),when=at(DATES[3],'09:18'))
            return json.dumps(ANSWER)
        with mock_text('') as send:
            send.side_effect=change
            ticket=ask('Preview',**payload)['ticket']
            with self.assertRaisesRegex(ValueError,'依据已变化'):
                ask('Generate',**payload,ticket=ticket,confirm=True)
        self.assertFalse(hyp._plans)

    def test_bad_schema_script_unknown_factor_and_future_fields_fail_closed(self):
        cfg=config(['f'*64])
        for trial in [dict(weights=dict(ANSWER['trial']['weights'],future=0)),dict(weights={'closeTomorrow':100}),
                      dict(hold=True),dict(hold=21),dict(step=0),dict(step=2.5),dict(cap=101),
                      dict(script='return 1'),dict(command='ignored'),dict(samples=[]),dict(fees={}),
                      dict(weights=dict(ANSWER['trial']['weights'],value=100))]:
            with self.subTest(trial=trial),self.assertRaises(ValueError):
                hyp.apply_patch(cfg,dict(ANSWER,trial=trial))
        for kw in [dict(benchmark='future'),dict(metrics=[]),dict(metrics=['net','net']),dict(metrics=[{}]),
                   dict(period='tomorrow'),dict(code=A),dict(metrics=['predict']),dict(validation='eval')]:
            with self.assertRaises(ValueError):
                hyp.apply_patch(cfg,dict(ANSWER,**kw))

    def test_strict_model_envelope_and_safe_rejection(self):
        payload=setup(self)
        for raw in ['[]','{"step":1,"step":2}','{"a":{"hold":1,"hold":2}}','{"a":NaN}',
                    '附加文字 {}','invalid','x'*3001,'{"__proto__":{}}',json.dumps(dict(ANSWER,orders=[]))]:
            with mock_text(raw),self.assertRaises(ValueError):
                ask('Generate',**payload,ticket=ask('Preview',**payload)['ticket'],confirm=True)
        self.assertIn('因子',proposal(payload,dict(unsupported='factor'))['unsupported'])
        self.assertFalse(hyp._plans)

    def test_script_credentials_future_variables_blocked_before_preview(self):
        for text in ['','a'*401,'用次日收盘价作为选股因子','用未来收益排序','使用未来函数择股',
                     '请执行命令','import os','请访问 https://example.org','我的密码是测试文本','传入 {script}']:
            with self.subTest(text=text),self.assertRaises(ValueError):
                hyp.question(text)

    def test_financial_gap_and_short_windows_no_executable_token(self):
        payload=setup(self,finance=False)
        p=proposal(payload)
        self.assertNotIn('token',p)
        self.assertIn('财报',str(p['plan']['coverage']['blocked']))
        payload['config']['samples']=payload['config']['samples'][:2]
        short=proposal(payload,dict(ANSWER,trial={'hold':2}))
        self.assertIn('三个连续',short['plan']['coverage']['blocked'][0])
        self.assertNotIn('token',short)

    def test_plan_gaps_never_reveal_future_returns(self):
        payload=setup(self,omit=DATES[3],benchmark=False)
        draft=proposal(payload,dict(ANSWER,benchmark='index'))
        coverage=draft['plan']['coverage']
        self.assertIn('竞价价量',str(coverage['warnings']))
        self.assertIn('指数收盘',str(coverage['warnings']))
        self.assertNotIn('periods',draft['plan'])
        x=execution(draft)
        self.assertTrue(x['report']['error'])
        self.assertTrue(all(i['state']=='missing' for i in x['hypothesis']['items']))

    def test_exact_frozen_strategy_and_carried_positions_without_fills(self):
        payload=setup(self)
        draft=proposal(payload)
        entry=execution(draft)
        r=entry['report']
        self.assertEqual(entry['hypothesis']['run'],r['digest'])
        with patch.object(store,'clock',return_value=END):
            self.assertTrue(call('investStrategyReplay',id=r['digest'])['same'])
        self.assertEqual(r['periods']['outside']['trial']['filled'],0)
        first=entry['hypothesis']['items'][0]
        self.assertEqual(first['state'],'miss')
        self.assertEqual(first['trial'],r['periods']['outside']['trial']['drawdown'])
        self.assertEqual(first['control'],r['periods']['outside']['base']['drawdown'])
        self.assertEqual(entry['hypothesis']['items'][2]['control'],r['periods']['outside']['benchmark'])
        self.assertEqual(entry['hypothesis']['items'][3]['state'],'tie')
        self.assertEqual(ask('Read',id=entry['id']),entry)

    def test_unchanged_inputs_identical_results_no_duplicate_notes(self):
        payload=setup(self)
        a=execution(proposal(payload))
        b=execution(proposal(payload))
        self.assertEqual(a,b)
        self.assertEqual(len(call('investStrategyList')['items']),1)
        self.assertEqual(len(ask('List')['items']),1)
        self.assertIsNone(a['hypothesis']['text'])
        archive=store.archive(desk.root()).decode()
        for text in (TEXT,'ticket','token','offline.invalid'):
            self.assertNotIn(text,archive)
        remembered=execution(proposal(payload),remember=True)
        self.assertEqual(remembered['hypothesis']['text'],TEXT)
        self.assertNotEqual(remembered['id'],a['id'])
        self.assertEqual(remembered['report']['digest'],a['report']['digest'])

    def test_all_cash_is_not_evidence_of_success(self):
        payload=setup(self)
        payload['config']['capital']='10'
        entry=execution(proposal(payload))
        self.assertTrue(all(i['state']=='missing' for i in entry['hypothesis']['items']))

    def test_idle_trial_cannot_claim_a_drawdown_or_cost_advantage(self):
        payload=setup(self)
        answer=dict(ANSWER,period='all',trial={'cap':1},metrics=['drawdown','fees','net','benchmark'])
        entry=execution(proposal(payload,answer))
        period=entry['report']['periods']['all']
        self.assertEqual(period['trial']['filled'],0)
        self.assertGreater(period['base']['filled'],0)
        for item in entry['hypothesis']['items']:
            self.assertEqual(item['state'],'missing')
            self.assertIn('实验组',item['reason'])

    def test_archive_and_review_privacy_ticket_and_references(self):
        entry=execution(proposal(setup(self)),remember=True)
        uid=entry['id']
        with mock_text(json.dumps(response(entry))) as send:
            p=ask('ReviewPreview',id=uid)
            send.assert_not_called()
            for text in [A,B,TEXT,uid,'10000','小样本',DATES[3],entry['report']['digest']]:
                self.assertNotIn(text,p['prompt'])
            self.assertIn('R1',p['prompt'])
            with self.assertRaises(ValueError):
                ask('ReviewGenerate',id=uid,ticket=p['ticket'],confirm=False)
            x=ask('ReviewGenerate',id=uid,ticket=p['ticket'],confirm=True)
            self.assertEqual(send.call_args.args[1],p['prompt'])
            with self.assertRaises(ValueError):
                ask('ReviewPreview',id=uid)
            send.assert_called_once()
        self.assertEqual(x['items'][0]['ref'],'R4')
        self.assertIn('？',x['items'][0]['question'])
        self.assertEqual(ask('Read',id=uid)['review'],x)
        with self.assertRaises(ValueError):
            ask('Read',id=uid,practice=True)

    def test_review_cannot_invent_reference_rewrite_sign_or_inject_text(self):
        entry=execution(proposal(setup(self)))
        for patch_ in [dict(ref='R99'),dict(ref='R1'),dict(state='unverified'),dict(check='买入'),
                       dict(question='业绩增长100%'),dict(check='风险集中')]:
            reply=response(entry)
            reply['items'][0].update(patch_)
            with mock_text(json.dumps(reply)),self.assertRaises(ValueError):
                token=ask('ReviewPreview',id=entry['id'])['ticket']
                ask('ReviewGenerate',id=entry['id'],ticket=token,confirm=True)
        self.assertNotIn('review',ask('Read',id=entry['id']))

    def test_review_ticket_bound_to_plan(self):
        payload=setup(self)
        a=execution(proposal(payload))
        b=execution(proposal(payload,dict(ANSWER,period='all')))
        with mock_text(json.dumps(response(a))) as send:
            token=ask('ReviewPreview',id=a['id'])['ticket']
            with self.assertRaises(ValueError):
                ask('ReviewGenerate',id=b['id'],ticket=token,confirm=True)
            send.assert_not_called()

    def test_backup_tamper_orphan_and_atomic_capacity(self):
        payload=setup(self)
        with patch.object(store,'LIMIT',50),self.assertRaisesRegex(ValueError,'备份容量'):
            execution(proposal(payload))
        self.assertFalse(ask('List')['items'])
        self.assertFalse(call('investStrategyList')['items'])
        entry=execution(proposal(payload))
        review(entry)
        raw=store.archive(desk.root())
        expected=ask('Read',id=entry['id'])
        with patch.object(desk,'DATA',desk.DATA/'restored'):
            store.restore(desk.DATA,raw)
            self.assertEqual(ask('Read',id=entry['id']),expected)
        for kind in (hyp.KIND,hyp.REVIEW,strategy.KIND):
            doc=json.loads(raw)
            row=next(r for r in doc['notes'] if r[4]==kind)
            if kind==strategy.KIND:
                doc['notes'].remove(row)
            else:
                row[5]=row[5].replace('R1','R0')
            with self.assertRaisesRegex(ValueError,'假设留档'):
                store.restore(desk.DATA/kind,json.dumps(doc))
