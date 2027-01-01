"""Local fixtures for multi-day work. No live accounts or scheduled jobs."""
from datetime import timedelta
from unittest.mock import patch
import unittest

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
