"""Local fixtures for multi-day work. No live accounts or scheduled jobs."""
from datetime import timedelta
from unittest.mock import patch
import unittest
import time
import threading

import desk
import firefly_route as route
import test_firefly_team


class Routes(unittest.TestCase):
    setUp = test_firefly_team.Teams.setUp
    call = test_firefly_team.Teams.call
    control = test_firefly_team.Teams.control
    refresh = test_firefly_team.Teams.refresh
    step = test_firefly_team.Teams.step
    finish = test_firefly_team.Teams.finish

    def plan(self, **options):
        start = desk.date.today()
        stages = [dict(title='整理依据', output='report', date=start.isoformat(), criteria='列出需要补证的线索'),
                  dict(title='形成选题', output='video', date=(start+timedelta(days=7)).isoformat(), criteria='包含分段')]
        return self.call('teamRoutePlan',spec=dict({**self.spec,'stages':stages},**options))

    def create(self, **options):
        return self.call('teamRouteCreate',**self.plan(**options),confirmed=True)

    def act(self,run,op='Decision',**data):
        return self.call('teamRoute'+op,id=run['id'],rev=run['rev'],**data)

    def decide(self,run,choice='approve',note='优先说明观测条件',**extra):
        return self.act(run,choice=choice,note=note,confirmed=True,**extra)

    def wait_worker(self,run):
        for _ in range(300):
            if not route._drivers:
                return self.refresh(run)
            time.sleep(.01)
        self.fail('Worker still running')

    def test_background_work_stays_in_zone_and_stops_at_review_and_model(self):
        self.call('knowledgeAdd',scene='review',title='潮位练习',body='仅在练习区')
        stages = self.plan()['spec']['stages']
        stages[1].update(date=route.today(),model=True)
        run = self.create(stages=stages,sources=['knowledge'])
        with self.assertRaises(ValueError):
            self.act(run,'Run')
        with patch.object(desk.engine,'generate',side_effect=AssertionError) as model:
            run = self.wait_worker(self.act(run,'Run',confirmed=True))
            self.assertEqual(run['phase'],'review')
            self.assertIn('仅在练习区',run['steps']['merge']['text'])
            run = self.decide(run)
            self.assertEqual(run['phase'],'draft')
            ready = self.wait_worker(self.act(run,'Run',confirmed=True))
            self.assertEqual(ready['timeline']['state'],'model')
            self.assertEqual(ready['steps']['video']['attempts'],0)
            self.assertEqual(ready['phase'],'paused')
            self.assertFalse((desk.DATA/'协作计划').exists())
            model.assert_not_called()

    def test_future_worker_is_revocable_and_never_sends_early(self):
        run = self.decide(self.finish(self.control(self.create(),'start')))
        queued = self.act(run,'Run',confirmed=True)
        self.assertEqual(queued['timeline']['state'],'scheduled')
        try:
            with self.assertRaises(ValueError):
                self.step(queued,'brief')
            with self.assertRaises(ValueError):
                self.act(queued,'Run',confirmed=True)
            self.assertEqual(queued['steps']['brief']['attempts'],0)
        finally:
            self.control(queued,'pause')
        self.assertEqual(self.wait_worker(queued)['phase'],'paused')

    def test_virtual_clock_releases_only_the_preapproved_round(self):
        run = self.decide(self.finish(self.control(self.create(),'start')))
        clock = [route.today()]
        def wake(token):
            clock[0] = route.due(run)
            return token.is_set()
        with patch.object(route,'today',side_effect=lambda:clock[0]), patch.object(route,'wait_for_date',side_effect=wake):
            result = self.wait_worker(self.act(run,'Run',confirmed=True))
        self.assertEqual(result['phase'],'review')
        self.assertEqual(result['steps']['merge']['attempts'],1)

    def test_interrupted_desktop_can_reschedule_without_replaying_a_batch(self):
        run = self.control(self.create(),'start')
        self.step(run,'brief')
        with patch.object(route,'SESSION','another-server'):
            after = self.refresh(run)
            self.assertEqual(after['phase'],after['timeline']['state'])
            self.assertEqual(after['phase'],'paused')
            with self.assertRaises(ValueError):
                self.step(run,'analysis')
            saved = self.decide(after,'defer',date=route.today())
            self.assertGreater(saved['wave'],run['wave'])
            ready = self.finish(self.control(saved,'start'))
            self.assertEqual(ready['steps']['brief']['attempts'],1)
            with self.assertRaises(ValueError):
                self.decide(ready,'defer',date=route.today())

    def test_resume_after_server_restart_keeps_completed_nodes(self):
        run = self.control(self.create(),'start')
        self.step(run,'brief')
        with patch.object(desk.ZONE,'practice',True):
            saved = route.team.load(run['id'])
            saved['autonomous']=True
            saved['steps']['analysis'].update(status='running',attempts=1)
            route.team.save(saved)
        orphan = self.refresh(run)
        self.assertEqual(orphan['phase'],'paused')
        self.assertFalse(route._drivers)
        result = self.wait_worker(self.act(orphan,'Run',confirmed=True))
        self.assertEqual(result['phase'],'review')
        self.assertEqual(result['steps']['brief']['attempts'],1)
        self.assertEqual(result['steps']['analysis']['attempts'],2)

    def test_pause_mid_batch_drops_late_result(self):
        held,release = threading.Event(),threading.Event()
        def wait(*args):
            held.set()
            release.wait(4)
            return {'text':'不可并入成果'}
        with patch.object(route.team.roles,'execute',side_effect=wait):
            r = self.act(self.create(),'Run',confirmed=True)
            self.assertTrue(held.wait(2))
            self.call('teamPause',id=r['id'],wave=r['wave'])
            release.set()
            result = self.wait_worker(r)
        self.assertEqual(result['phase'],'paused')
        self.assertNotIn('不可并入成果',str(result))

    def test_attention_is_scoped_metadata_and_never_reads_source_bodies(self):
        current = self.create(sources=['tasks'],scenes=['review'])
        with patch.object(route.team.roles,'lookup',side_effect=AssertionError):
            rows = self.call('teamRouteAlerts')['rows']
            self.assertEqual(rows[0]['state'],'ready')
            self.assertNotIn('海岸',str(rows))
            self.assertEqual(self.call('teamRouteAlerts',excluded=['review'])['rows'],[])
            self.assertEqual(self.call('teamRouteAlerts',practice=False)['rows'],[])
        done = self.wait_worker(self.act(current,'Run',confirmed=True))
        self.assertEqual(self.call('teamRouteAlerts')['rows'][0]['state'],'review')
        self.decide(done)
        self.assertEqual(self.call('teamRouteAlerts')['rows'],[])

    def test_preview_is_bound_to_scope_dates_and_order(self):
        p = self.plan()
        self.assertFalse(desk.DATA.exists())
        for override in [dict(confirmed=False),dict(practice=False)]:
            with self.assertRaises(ValueError):
                self.call('teamRouteCreate',**p,**dict({'confirmed':True},**override))
        stages = p['spec']['stages']
        stages[0]['model'] = True
        with self.assertRaises(ValueError):
            self.call('teamRouteCreate',**p,confirmed=True)
        for rows in [stages[::-1],stages[:1],[dict(stages[0],criteria=''),stages[1]]]:
            with self.assertRaises(ValueError):
                self.call('teamRoutePlan',spec=dict(self.spec,stages=rows))

    def test_each_accepted_round_advances_once_and_not_before_its_date(self):
        run = self.finish(self.control(self.create(),'start'))
        for cmd in [lambda:self.control(run,'accept',confirmed=True), lambda:self.decide(run,note=''),
                    lambda:self.act(run,choice='approve',note='unauthorized')]:
            with self.assertRaises(ValueError):
                cmd()
        nxt = self.decide(run)
        self.assertEqual(nxt['phase'],'draft')
        self.assertEqual(nxt['route']['index'],1)
        self.assertIn('优先说明观测条件',nxt['spec']['notes'])
        self.assertNotIn('缺少可引用',str(nxt['spec']))
        with self.assertRaises(ValueError):
            self.decide(run)
        with self.assertRaises(ValueError):
            self.control(nxt,'start')
        previous = self.act(nxt,'History',index=0)
        self.assertEqual(previous['rev'],run['rev'])
        with patch.object(route,'today',return_value=route.due(nxt)):
            final = self.decide(self.finish(self.control(nxt,'start')))
        self.assertEqual(final['phase'],'accepted')
        self.assertEqual(len(final['route']['past']),2)
        self.assertEqual(self.call('teamList',practice=False)['runs'],[])
        with self.assertRaises(ValueError):
            self.decide(final,'revise')

    def test_hub_progress_is_a_separate_live_read_with_no_implicit_access(self):
        import os
        from test_hub_projects import goal, project
        def create_hub(change):
            page = self.call('hubProjectOpen')
            with_scope = dict(scope=page['scope'])
            preview = self.call('hubEditPreview',**with_scope,revision=page['revision'],change=change)
            self.call('hubEditCommit',**with_scope,ticket=preview['ticket'],requestId=preview['requestId'])
            self.call('hubProjectClose',**with_scope)
            return preview['requestId'][:16]
        run = self.create()
        with patch.dict(os.environ,SYMBIO_HUB_MODE='full'):
            pid = create_hub(project(create_hub(goal()),deadlineAt=''))
            index = self.call('hubProjectIndex')
            with self.assertRaises(ValueError):
                self.act(run,'Link',project=pid,revision=index['revision'])
            with self.assertRaises(ValueError):
                self.act(run,'Link',project=pid,revision='',confirmed=True)
            linked = self.act(run,'Link',project=pid,revision=index['revision'],confirmed=True)
            self.assertNotIn('制作样稿',str(linked))
            self.assertEqual(self.act(linked,'Inspect')['title'],'制作样稿')
        with patch.dict(os.environ,SYMBIO_HUB_MODE='off'):
            with self.assertRaises(ValueError):
                self.act(linked,'Inspect')
            self.assertNotIn('project',self.act(linked,'Link',project='',confirmed=True)['route'])

    def test_comparison_and_export_redact_unavailable_prior_evidence(self):
        from pathlib import Path
        task = self.call('save',scene='review',title='潮位原始记录',state='进行中',fields=['','','',''],
                         step=desk.SCENES['review']['steps'][0])
        run = self.create(sources=['tasks'],scenes=['review'])
        run = self.decide(self.finish(self.control(run,'start')))
        desk.action(dict(task,op='save',practice=True,title='潮位更新'))
        run = self.decide(run,'defer',date=route.today())
        run = self.finish(self.control(run,'start'))
        self.assertIn('版本变化 1 条',run['steps']['merge']['text'])
        run = self.decide(run,note='允许整理选题')
        file = self.call('teamExport',id=run['id'],rev=run['rev'],confirmed=True)
        content = Path(file['path']).read_text(encoding='utf-8')
        for part in ('本轮交付件与来源已隐藏','第 1 轮','第 2 轮','允许整理选题','优先说明观测条件','潮位更新'):
            self.assertIn(part,content)
        self.assertNotIn('潮位原始记录',content)

    def test_rework_retains_checkpoints_but_old_sources_are_not_reused(self):
        t = self.call('save',scene='review',title='潮位观测',state='进行中',fields=['','','',''],
                      step=desk.SCENES['review']['steps'][0])
        run = self.finish(self.control(self.create(sources=['tasks'],scenes=['review']),'start'))
        attempted = self.decide(run,'revise','加入温度校正')
        self.assertIn('温度校正',attempted['spec']['notes'])
        self.assertGreater(attempted['wave'],run['wave'])
        run = self.decide(self.finish(self.control(attempted,'start')))
        desk.action(dict(t,op='save',practice=True,title='已核对'))
        past = self.act(run,'History',index=0)
        self.assertTrue(past['stale'])
        self.assertNotIn('潮位观测',str(past))
        run = self.decide(run,'defer',date=route.today())
        self.assertEqual(route.due(run),route.today())
        self.assertEqual(self.finish(self.control(run,'start'))['phase'],'review')
        p = self.call('teamPlan',spec=self.spec)
        with self.assertRaises(ValueError):
            self.call('teamRevise',id=run['id'],rev=self.refresh(run)['rev'],spec=p['spec'],
                      signature=p['signature'],confirmed=True)
