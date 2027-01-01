"""Exercise real ticket binding and both adapters with synthetic transports only."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

import desk
import engine
import test_remote
from ai_providers import codex, dsh
from voice.tools import Tools


class VoiceModels(unittest.TestCase):
    write = test_remote.Remote.write

    def setUp(self):
        test_remote.Remote.setUp(self)
        self.tools = Tools()
        self.base = dict(request='a'*32, practice=True, backend='dsh', model='v4', effort='default',
                         question='海边的开场白', history=[])
        for p in [patch.object(engine, '_tickets', {}), patch.dict(os.environ, CODEX_HOME=str(self.home)),
                  patch.object(codex, 'executable', return_value=Path(sys.executable))]:
            p.start()
            self.addCleanup(p.stop)

    def call(self, name, **args):
        return self.tools.handle(dict(self.base, op='voice'+name, **args))

    def test_formal_summary_bound_to_connection_even_with_unchanged_data(self):
        from voice.test_source import Source, select
        root = desk.DATA.parent/'本地资料'
        source = Source()
        self.tools = Tools(source)
        self.base.update(practice=False)
        with patch.object(desk, 'DATA', root):
            desk.action(dict(op='save', scene='video', title='远景镜头', state='进行中',
                             step=desk.SCENES['video']['steps'][0], fields=['私有原稿', '', '', '']))
        key = select(source, root)
        card = self.call('Workspace', source=key, scene='video')
        ref = {k:card[k] for k in ('scene','query','revision')}
        view = self.call('Preview', source=key, material=ref)
        self.assertIn('正式工作台只读摘要', view['prompt'])
        self.assertIn('远景镜头', view['prompt'])
        self.assertNotIn(key, str(view))
        self.assertNotIn('私有原稿', str(view))
        with patch.object(dsh, 'complete') as send:
            select(source, root)
            with self.assertRaisesRegex(ValueError, '记录已变化'):
                self.call('Send', source=key, ticket=view['ticket'], material=ref)
            send.assert_not_called()

    def test_workspace_rebuilt_with_no_history_and_rechecked_after_generation(self):
        def save(name):
            config = desk.SCENES['video']
            desk.action(dict(op='save', practice=True, scene='video', title=name, state='进行中',
                             step=config['steps'][0], fields=['内部素材', '', '', '']))
        save('海边旁白')
        card = self.call('Workspace', scene='video')
        ref = {k: card[k] for k in ('scene', 'query', 'revision')}
        view = self.call('Preview', material=ref, rows=['伪造标题'])
        self.assertIn('海边旁白', view['prompt'])
        self.assertNotIn('voiceScope', view)
        for private in ['内部素材', '伪造标题', card['revision']]:
            self.assertNotIn(private, str(view))
        for patch_data in [dict(practice=False), dict(history=[dict(question='问题', reply='回复')]),
                           dict(material=dict(ref, rows=[])), dict(forecastId='stale')]:
            with self.assertRaises(ValueError):
                self.call('Preview', **dict(dict(material=ref), **patch_data))
        with patch.object(dsh, 'complete', return_value='简短建议') as send:
            self.assertEqual(self.call('Send', material=ref, ticket=view['ticket'])['text'], '简短建议')
            self.assertEqual(send.call_args.args[1], view['prompt'])
            view = self.call('Preview', material=ref)
            send.side_effect = lambda *args, **kw: save('更新') or '过时建议'
            with self.assertRaisesRegex(ValueError, '记录已变化'):
                self.call('Send', material=ref, ticket=view['ticket'])
            with self.assertRaisesRegex(ValueError, '记录已变化'):
                self.call('Preview', material=ref)
            self.assertEqual(send.call_count, 2)

    def test_private_preview_and_two_backends(self):
        groups = self.call('Models')['groups']
        self.assertEqual({g['id'] for g in groups}, {'codex', 'dsh'})
        for backend in ('dsh', 'codex'):
            if backend == 'codex':
                self.base.update(backend=backend, model=codex.MODELS[0], effort='medium')
            with patch.object(dsh if backend == 'dsh' else codex.CodexBackend, 'complete',
                              return_value='合成回复') as send:
                v = self.call('Preview', records=[dict(title='不发送')], instructions='不发送')
                self.assertNotIn('不发送', str(v))
                self.assertNotIn('fake-secret', str(v))
                self.assertEqual(v['runtime']['backend'], backend)
                self.assertEqual(v['prompt'], self.base['question'])
                send.assert_not_called()
                reply = self.call('Send', ticket=v['ticket'])
                self.assertEqual(reply['text'], '合成回复')
                self.assertEqual(send.call_args.args[1], v['prompt'])
                with self.assertRaisesRegex(ValueError, '预览'):
                    self.call('Send', ticket=v['ticket'])
        self.assertFalse(desk.DATA.exists())
        self.run_model.assert_not_called()

    def test_forecast_preview_is_scoped_expiring_and_bound_to_backend(self):
        from voice.test_weather import fixture, read
        with patch('voice.weather.lookup', return_value=read(fixture())):
            report = self.call('Weather')
        options = dict(forecastId=report['forecastId'], question='怎么穿？')
        for backend in ('dsh', 'codex'):
            if backend == 'codex':
                self.base.update(backend='codex', model=codex.MODELS[0], effort='medium')
            with patch.object(dsh if backend == 'dsh' else codex.CodexBackend, 'complete',
                              return_value='合成建议') as send:
                view = self.call('Preview', **options, forecast='伪造高温')
                send.assert_not_called()
                self.assertIn('南京', view['prompt'])
                self.assertIn('2026-01-03 小雨，2～10°C', view['prompt'])
                self.assertNotIn('伪造', view['prompt'])
                self.assertNotIn(report['forecastId'], view['prompt'])
                self.call('Send', ticket=view['ticket'], **options)
                self.assertEqual(send.call_args.args[1], view['prompt'])
                pending = self.call('Preview', **options)
                with self.assertRaisesRegex(ValueError, '预览'):
                    self.call('Send', ticket=pending['ticket'], question=options['question'])
        with self.assertRaisesRegex(ValueError, '失效'):
            self.call('Preview', practice=False, **options)
        with self.assertRaisesRegex(ValueError, '仅发送'):
            self.call('Preview', history=[dict(question='私密',reply='私密')], **options)
        with patch('voice.tools.time.monotonic', return_value=10**12), self.assertRaisesRegex(ValueError, '失效'):
            self.call('Preview', **options)

    def test_continuous_scope_changes_with_route_or_zone_but_not_question(self):
        first = self.call('Preview')
        second = self.call('Preview', question='再举一个例子')
        self.assertEqual(first['voiceScope'], second['voiceScope'])
        self.assertNotEqual(first['ticket'], second['ticket'])
        for changed in (dict(practice=False), dict(backend='codex', model=codex.MODELS[0], effort='medium')):
            self.assertNotEqual(first['voiceScope'], self.call('Preview', **changed)['voiceScope'])
        with self.assertRaisesRegex(ValueError, '预览'):
            self.call('Send', ticket=first['voiceScope'])

    def test_bind_history_usage_and_route(self):
        self.base['history'] = [dict(question='上个问题', reply='上个回答')]
        for change in [dict(question='替换'), dict(history=[]), dict(practice=False), dict(model='unused')]:
            v = self.call('Preview')
            self.assertIn('上个回答', v['prompt'])
            with self.assertRaisesRegex(ValueError, '预览'):
                self.call('Send', ticket=v['ticket'], **change)
        with self.assertRaises(ValueError):
            self.call('Preview', history=self.base['history']*3)
        self.run_model.assert_not_called()

    def test_plan_progress_is_scoped_and_cancel_stops_between_readers(self):
        from voice import scenes
        plan = dict(mode='brief', scenes=['read','video','media'])
        entered, release = threading.Event(), threading.Event()
        original, seen = scenes.build_card, []

        def build(query, *args):
            seen.append(query['scene'])
            if len(seen) == 2:
                entered.set()
                self.assertTrue(release.wait(5))
            return original(query, *args)

        with patch.object(scenes, 'build_card', side_effect=build), ThreadPoolExecutor(1) as worker:
            task = worker.submit(self.call, 'Plan', plan=plan)
            try:
                self.assertTrue(entered.wait(5))
                self.assertEqual(self.call('Progress', practice=False), {})
                self.assertEqual(self.call('Progress', request='b'*32), {})
                self.call('Cancel', practice=False)
                self.assertEqual(self.call('Progress'), dict(plan=dict(scenesRead=1, sceneCount=3)))
                self.call('Cancel')
                self.assertEqual(self.call('Progress'), {})
            finally:
                release.set()
            with self.assertRaisesRegex(ValueError, '已取消'):
                task.result()
        self.assertEqual(seen, ['read','video'])
        self.assertEqual(self.call('Progress'), {})
        self.assertFalse(self.tools.jobs)

    def test_plan_progress_counts_validated_reads_without_changing_results(self):
        from voice import flows
        from voice.test_source import Source, pair, select
        plan = dict(mode='priorities', scenes=['read','video'])
        events = []
        def record(done, total):
            events.append((done,total))
        result = flows.execute(plan, self.base, None, threading.Event(), None, progress=record)
        self.assertEqual(events, [(0,2),(1,2),(2,2)])
        self.assertEqual(result, self.call('Plan', plan=plan))
        self.assertEqual(self.call('Progress'), {})
        events.clear()
        source = Source()
        root = desk.DATA.parent/'本地资料'
        pair(root)
        key = select(source, root)
        linked = flows.execute(plan, dict(practice=False, source=key), source, threading.Event(),
                               None, progress=record)
        self.assertTrue(linked['linked'])
        self.assertEqual(events, [(0,2),(2,2)])

    def test_approved_multistep_plan_is_rebuilt_and_bound_on_both_backends(self):
        from datetime import date
        plan = dict(mode='priorities', scenes=['invest','read','video'])
        saved = []
        for scene in plan['scenes']:
            saved.append(desk.action(dict(op='save', scene=scene, practice=True, title=scene+'跟进',
                        state='进行中', step=desk.SCENES[scene]['steps'][0], fields=['未授权材料','','',''],
                        due=date.today().isoformat() if scene=='video' else '')))
        with patch.object(desk, 'journal', wraps=desk.journal) as load:
            result = self.call('Plan', plan=plan)
            self.assertEqual(load.call_count, 1)
        self.assertEqual(result['rows'][0]['scene'], 'video')
        self.assertEqual(result['rows'][0]['reason'], '今天复查')
        self.assertEqual(len(result['steps']), 5)
        self.assertNotIn('未授权材料', str(result))
        ref = dict(plan=plan, revision=result['revision'])
        for backend in ('dsh', 'codex'):
            if backend == 'codex':
                self.base.update(backend='codex', model=codex.MODELS[0], effort='medium')
            with patch.object(dsh if backend == 'dsh' else codex.CodexBackend, 'complete') as send:
                send.return_value = json.dumps(dict(plan, tool='plan'))
                v = self.call('Preview')
                proposal = self.call('Send', ticket=v['ticket'])['proposal']
                self.assertEqual(proposal, dict(tool='plan', plan=plan))
                send.return_value = '先核对需要复查的任务。'
                view = self.call('Preview', material=ref)
                self.assertNotIn('voiceScope', view)
                for scene in plan['scenes']:
                    self.assertIn(scene+'跟进', view['prompt'])
                self.assertNotIn('未授权材料', str(view))
                self.call('Send', material=ref, ticket=view['ticket'])
                self.assertEqual(send.call_args.args[1], view['prompt'])
        view = self.call('Preview', material=ref)
        desk.action(dict(saved[0], op='save', practice=True, title='最新记录'))
        with patch.object(codex.CodexBackend, 'complete') as send, self.assertRaisesRegex(ValueError, '已变化'):
            self.call('Send', material=ref, ticket=view['ticket'])
        send.assert_not_called()

    def test_weather_and_workspace_share_an_expiring_after_approval_plan(self):
        from voice.test_weather import fixture, read
        from voice.models import proposal
        q = dict(city='南京', day='明天', period='')
        plan = dict(scenes=['video'], mode='priorities', weather=q)
        self.base.update(question='结合南京明天天气安排视频拍摄')
        self.assertEqual(proposal(json.dumps(dict(plan, tool='plan')), self.base, True)['plan'], plan)
        for invalid in [dict(q, city='上海'), dict(q, day='过去'), dict(q, url='地址'), dict(q, period=[])]:
            with self.assertRaises(ValueError):
                proposal(json.dumps(dict(plan, tool='plan', weather=invalid)), self.base, True)
        desk.action(dict(op='save', scene='video', practice=True, title='海边拍摄', state='进行中',
                         step=desk.SCENES['video']['steps'][0], fields=['未公开脚本','','','']))
        with self.assertRaises(ValueError):
            self.call('Plan', plan=plan, forecast=read(fixture()))
        with patch('voice.weather.lookup', return_value=read(fixture())) as lookup:
            key = self.call('Weather', **q)['forecastId']
            result = self.call('Plan', plan=plan, forecastId=key)
            self.assertEqual(result['steps'][1]['result'], '最高降水概率 81%')
            ref = dict(plan=plan, revision=result['revision'])
            options = dict(material=ref, forecastId=key)
            for backend in ('dsh', 'codex'):
                if backend == 'codex':
                    self.base.update(backend=backend, model=codex.MODELS[0], effort='medium')
                view = self.call('Preview', **options, forecast='伪造预报')
                self.assertIn('南京 · 明天', view['prompt'])
                self.assertIn('海边拍摄', view['prompt'])
                for text in ('未公开脚本', '伪造预报', key, 'voiceScope'):
                    self.assertNotIn(text, str(view))
                with patch.object(dsh if backend == 'dsh' else codex.CodexBackend, 'complete', return_value='备选建议') as send:
                    self.call('Send', ticket=view['ticket'], **options)
                    self.assertEqual(send.call_args.args[1], view['prompt'])
            with self.assertRaises(ValueError):
                self.call('Plan', plan=dict(plan, weather=dict(q, city='上海')), forecastId=key)
            with self.assertRaises(ValueError):
                self.call('Plan', plan=plan, practice=False, forecastId=key)
            with patch('voice.tools.time.monotonic', return_value=10**12), self.assertRaisesRegex(ValueError, '失效'):
                self.call('Preview', **options)
            lookup.assert_called_once()

    def test_plans_reject_untrusted_steps_and_cross_zone_replays(self):
        from voice import models
        plan = dict(mode='brief', scenes=['video','read'])
        for invalid in [dict(plan, mode='save'), dict(plan, scenes=['video','video']),
                        dict(plan, scenes=[]), dict(plan, scenes=['unknown']), dict(plan, command='delete')]:
            with self.assertRaises(ValueError):
                self.call('Plan', plan=invalid)
            with self.assertRaises(ValueError):
                models.proposal(json.dumps(dict(invalid, tool='plan')), self.base, True)
        self.assertEqual(self.call('Plan', plan=plan)['rows'], [])
        self.assertFalse(desk.DATA.exists())
        t = desk.action(dict(op='save', practice=True, scene='video', title='待复查', state='进行中',
                             step=desk.SCENES['video']['steps'][0], fields=['数据','','','']))
        ref = dict(plan=plan, revision=self.call('Plan', plan=plan)['revision'])
        for changed in [dict(practice=False), dict(history=[dict(question='1', reply='2')]),
                        dict(material=dict(ref, rows=['伪造'])), dict(forecastId='混入')]:
            with self.assertRaises(ValueError):
                self.call('Preview', **dict(dict(material=ref), **changed))
        view = self.call('Preview', material=ref)
        def change(*args, **kwargs):
            desk.action(dict(t, op='save', practice=True, title='已更新'))
            return '过时建议'
        with patch.object(dsh, 'complete', side_effect=change), self.assertRaisesRegex(ValueError, '已变化'):
            self.call('Send', material=ref, ticket=view['ticket'])

    def test_models_propose_one_read_without_invoking_it(self):
        self.base.update(question='明早去南京骑车合适吗')
        for backend in ('dsh', 'codex'):
            if backend == 'codex':
                self.base.update(backend=backend, model=codex.MODELS[0], effort='medium')
            with patch.object(dsh if backend == 'dsh' else codex.CodexBackend, 'complete') as send, \
                    patch('voice.weather.lookup') as weather, patch('voice.research.run') as search, \
                    patch('voice.scenes.snapshot') as read:
                for action in [dict(tool='weather', city='南京', day='明天', period='上午'),
                               dict(tool='clock'), dict(tool='search', query='城市骑行', range='week'),
                               dict(tool='workspace', scene='knowledge', query='骑行')]:
                    view = self.call('Preview')
                    self.assertIn('"tool":"weather"', view['instructions'])
                    send.return_value = json.dumps(action, ensure_ascii=False)
                    reply = self.call('Send', ticket=view['ticket'])
                    self.assertNotIn('text', reply)
                    if action['tool'] == 'workspace':
                        action.update(label='知识库')
                    self.assertEqual(reply['proposal'], action)
                for call in (weather, search, read):
                    call.assert_not_called()

    def test_invalid_model_proposals_are_not_spoken_or_executed(self):
        from voice.models import proposal
        for text in ['{"tool":"clock","tool":"clock"}', '{"tool":"clock","op":"save"}',
                     '{"tool":"weather","city":"南京","day":"今天","period":""}',
                     '{"tool":"workspace","scene":"unknown","query":""}',
                     '{"tool":"search","query":"https://example.com","range":"all"}',
                     '{"tool":"workspace","scene":"read","query":"额外内容"}',
                     '{"tool":"search","query":"密码=123","range":"all"}',
                     '{"tool":"workspace","scene":[]}', '{"tool":"save"}', '[{"tool":"clock"}]',
                     '这样查询 {"tool":"clock"}', '{"tool":"clock"']:
            with self.subTest(text=text), self.assertRaisesRegex(ValueError, '未执行'):
                proposal(text, self.base, True)
        with self.assertRaisesRegex(ValueError, '未执行'):
            proposal('{"tool":"clock"}', self.base, False)

    def test_streaming_and_cancellation(self):
        ready = threading.Event()

        def run(route, prompt, cancel, progress, tool):
            self.assertIsNone(tool)
            progress('流式草稿')
            ready.set()
            cancel.wait(3)
            return '旧回复'

        with patch.object(dsh, 'complete', side_effect=run), ThreadPoolExecutor(1) as pool:
            ticket = self.call('Preview')['ticket']
            task = pool.submit(self.call, 'Send', ticket=ticket)
            self.assertTrue(ready.wait(2))
            self.assertEqual(self.call('Progress', practice=False), {})
            self.assertEqual(self.call('Cancel', request='b'*32), {})
            self.assertEqual(self.call('Progress')['partial'], '流式草稿')
            self.call('Cancel')
            with self.assertRaisesRegex(ValueError, '取消'):
                task.result(timeout=2)
        self.assertFalse(self.tools.jobs)
        self.assertFalse(engine.mutex.locked())

    def test_scoped_research_uses_real_library_and_adaptive_reads(self):
        from voice.test_source import Source, select
        import invest_store
        root = desk.DATA.parent/'本地资料'
        source = Source()
        self.tools = Tools(source)
        with patch.object(desk, 'DATA', root):
            desk.action(dict(op='knowledgeAdd', scene='review', title='早期研究', body='合成产业的旧数据。'))
            desk.action(dict(op='knowledgeAdd', scene='review', title='私有资料', body='绝不发送的另一条。'))
            with invest_store.connect(root=root) as db:
                db.execute("INSERT INTO instruments VALUES ('X','合成产业','CNY','stock','test','2026-01-08',1)")
        self.base.update(practice=False, source=select(source, root), watch=True, topic='', range='week')
        def web(data, cancel):
            if data['op']=='voiceSearch':
                self.assertEqual(data, dict(op='voiceSearch', query='合成产业', range='week'))
                return dict(checked='now', rows=[dict(title='报告'+i, url='https://example.org/'+i,
                    date='today', host='example.org') for i in ('1','2','3')])
            return dict(url=data['url'], host='example.org', title='公开原文', summary='新闻正文'+data['url'][-1])
        for backend in ('dsh','codex'):
            if backend=='codex':
                self.base.update(backend=backend, model=codex.MODELS[0], effort='medium')
            commands = ['{"read":"W2"}']
            if backend=='codex':
                commands.append('{"read":"W1"}')
            commands.append(json.dumps(dict(conclusion='对照仍有待确认。', questions=['日期？','范围？','数量？'],
                                            sources=['W2','K1'])))
            with patch('voice.research.run', side_effect=web) as fetch, patch.object(
                    dsh if backend=='dsh' else codex.CodexBackend, 'complete', side_effect=commands) as send:
                view = self.call('StudyPreview')
                self.assertIn('合成产业的旧数据', str(view))
                self.assertNotIn('绝不发送', str(view))
                fetch.assert_not_called()
                send.assert_not_called()
                result = self.call('StudyRun', ticket=view['ticket'])
                self.assertEqual(result['rounds'], len(commands))
                stages = ['检索公开资料', '第 1 轮 · 选择公开原文', '读取第 1 篇公开原文', '第 2 轮 · 对照已读资料']
                if backend == 'codex':
                    stages.extend(['读取第 2 篇公开原文', '第 3 轮 · 对照已读资料'])
                self.assertEqual(result['stages'], stages)
                self.assertEqual(self.call('Progress'), {})
                self.assertEqual(fetch.call_count, len(commands))
                self.assertEqual(result['sources'][0]['url'], 'https://example.org/2')
                self.assertIn('新闻正文2', send.call_args_list[1].args[1])
                self.assertNotIn('新闻正文2', send.call_args_list[0].args[1])
                self.assertNotIn('绝不发送', str(send.call_args_list))
                with self.assertRaises(ValueError):
                    self.call('StudyRun', ticket=view['ticket'])
                change = self.call('StudyPreview')
                select(source, root)
                with self.assertRaisesRegex(ValueError,'已变化'):
                    self.call('StudyRun', ticket=change['ticket'])
                self.assertEqual(fetch.call_count, len(commands))

    def test_study_rejects_unread_sources_writes_and_stale_approvals(self):
        from voice.study import decision
        finish = dict(conclusion='待核对', questions=['a','b','c'], sources=['W2','K1'])
        for obj in [dict(read='W1'), dict(read='W2', url='file:///tmp'), dict(tool='save'),
                    finish, dict(finish, sources=['W1']), dict(finish, sources=['K1'])]:
            with self.assertRaises(ValueError):
                decision(json.dumps(obj), {'W2':{}}, {'W1':{}}, {'K1':{}})
        self.base.update(topic='公开产业', range='all')
        with patch('voice.research.run') as fetch:
            for change in [dict(practice=False), dict(topic='别的行业'), dict(range='week')]:
                ticket = self.call('StudyPreview')['ticket']
                with self.assertRaises(ValueError):
                    self.call('StudyRun', ticket=ticket, **change)
            ticket = self.call('StudyPreview')['ticket']
            desk.action(dict(op='knowledgeAdd', scene='review', practice=True, title='公开产业', body='后加入的摘录'))
            with self.assertRaisesRegex(ValueError, '已变化'):
                self.call('StudyRun', ticket=ticket)
            ticket = self.call('StudyPreview')['ticket']
            self.write(host='https://other.example.com')
            with self.assertRaisesRegex(ValueError, '已变化'):
                self.call('StudyRun', ticket=ticket)
            fetch.assert_not_called()

    def test_study_cancellation_stops_before_reading(self):
        self.base.update(topic='海岸', range='all')
        hit = dict(url='https://example.org/1', title='海岸', date='今天', host='example.org')
        def respond(*args):
            report = self.call('Progress')
            self.assertEqual(report['stages'], ['检索公开资料', '第 1 轮 · 选择公开原文'])
            self.assertEqual(report['step'], report['stages'][-1])
            self.assertEqual(self.call('Progress', practice=False), {})
            self.assertEqual(self.call('Progress', request='b'*32), {})
            self.call('Cancel')
            self.assertEqual(self.call('Progress'), {})
            return '{"read":"W1"}'
        ticket = self.call('StudyPreview')['ticket']
        with patch('voice.research.run', return_value=dict(rows=[hit])) as fetch, patch.object(
                dsh, 'complete', side_effect=respond), self.assertRaisesRegex(ValueError, '取消'):
            self.call('StudyRun', ticket=ticket)
        self.assertEqual(fetch.call_count, 1)
