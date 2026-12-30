"""H09. Fixed-time, deterministic cases. No profile, timers or external services."""
from copy import deepcopy
from datetime import datetime
import random
import unittest

from hub.planner import build
from test_hub_graph import edge, link
from test_hub_projects import Editor, goal, project

NOW = datetime.fromisoformat('2026-01-02T10:30+08:00')


def item(name, scene, duration, **kw):
    row = dict(id=name, scene=scene, kind='task', state='进行中', availability='available',
               version=dict(rev=1,epoch=1), reviewAt='', title='工作标题')
    row.update(kw)
    return dict(id=name, source=row, estimateMin=duration, role='工作', progress='可推进', until='2026-01-10')


def sample(*items):
    return dict(today='2026-01-02', goals=[dict(id='g',rank=1,status='进行中')],
                availability=[dict(localDate='2026-01-02',minutes=110,reservedMin=20,tz='+08:00')],
                projects=[dict(id='p',goalId='g',status='进行中',items=list(items),edges=[])])


def ids(rows):
    return [r['item'] for r in rows]


class Planner(unittest.TestCase):
    def test_shortfall_and_alternative_no_silent_split(self):
        v = sample(item('r','read',45),item('v','video',30),item('m','media',25))
        before = deepcopy(v)
        base = build(v,NOW)
        self.assertEqual(ids(base['ready']), ['r','v'])
        self.assertEqual(base['unallocatedMinutes'],15)
        small = build(v,NOW,minutes=30)
        self.assertEqual(ids(small['ready']), ['v'])
        self.assertIn('ALTERNATIVE',small['ready'][0]['reasonCodes'])
        self.assertEqual(small['deferred'][0]['shortfall'],15)
        self.assertEqual(build(v,NOW,prefer='media')['ready'][0]['item'],'m')
        self.assertEqual(v,before)
        self.assertEqual(base,build(v,NOW))

    def test_locked_spans_and_net_budget(self):
        v = sample(item('a','read',30),item('b','film',10))
        result = build(v,NOW,locks=[dict(start='10:45',end='11:30'),dict(start='11:00',end='12:00')])
        self.assertEqual([(a['start'],a['end']) for a in result['ready']],[(720,750),(630,640)])
        self.assertEqual(result['unallocatedMinutes'],50)
        late = build(v,NOW.replace(hour=23,minute=50))
        self.assertEqual(late['minutes'],10)
        self.assertEqual(late['conflicts'][0]['shortfall'],80)
        for args in (dict(minutes=True),dict(minutes=-2),dict(minutes=1800),
                     dict(locks=[dict(start='11:00',end='10:30')]),dict(prefer='other')):
            with self.assertRaises(ValueError):
                build(v,NOW,**args)

    def test_hard_predecessors_precede_conditional_work_and_cycles_rejected(self):
        v = sample(item('a','film',20),item('b','read',40),item('c','video',30))
        edges = v['projects'][0]['edges']
        edges.extend(dict(fromItem=a,toItem=b,kind='硬依赖',satisfied=False) for a,b in ('ab','bc'))
        result = build(v,NOW)
        self.assertEqual(ids(result['ready']),['a'])
        self.assertEqual(ids(result['conditional']),['b','c'])
        self.assertEqual(result['conditional'][1]['requires'],['b'])
        self.assertEqual(result['unallocatedMinutes'],0)
        short = build(v,NOW,minutes=10)
        self.assertFalse(short['conditional'])
        self.assertIn('BLOCKED', short['deferred'][1]['reasonCodes'])
        edges.append(dict(fromItem='c',toItem='a',kind='硬依赖',satisfied=False))
        with self.assertRaisesRegex(ValueError,'循环'):
            build(v,NOW)

    def test_missing_estimates_and_zone_are_not_zero_minutes(self):
        v = sample(item('x','career',None))
        v['availability'][0]['tz']='-04:00'
        result = build(v,NOW)
        self.assertEqual([d['kind'] for d in result['decisions']],['NO_BUDGET','NO_ESTIMATE'])
        self.assertFalse(result['ready'])
        self.assertEqual(ids(build(v,NOW,minutes=30,estimates={'x':30})['ready']),['x'])
        for override in ({'x':False},{'x':0},{'another':10}):
            with self.assertRaises(ValueError):
                build(v,NOW,estimates=override)
        with self.assertRaises(ValueError):
            build(v,NOW.replace(tzinfo=None))

    def test_inactive_unauthorized_and_review_dates(self):
        v = sample(item('a','read',10,state='搁置'),item('b','media',10,state='已验收'),
                   item('c','career',10,reviewAt='2026-01-02'),item('d','video',10),
                   item('e','film',10,transferState='待接收'))
        v['projects'][0]['items'].append(dict(id='hidden',progress='不可用'))
        out = build(v,NOW)
        self.assertTrue(out['partial'])
        self.assertEqual(ids(out['ready']),['c','d'])
        self.assertIn('REVIEW_DUE',out['ready'][0]['reasonCodes'])
        self.assertFalse(out['ready'][0]['deadlineAt'])
        self.assertNotIn('工作标题',str(out))
        self.assertIn('REVIEW_TRANSFER',str(out))

    def test_competing_capacity_and_unknown_future(self):
        v = sample(item('a','read',35),item('b','media',35))
        v['projects'][0]['deadlineAt']='2026-01-02T03:30+00:00'
        result=build(v,NOW)
        self.assertEqual(result['conflicts'][0]['shortfall'],10)
        self.assertIn('LATE_SLOT',result['ready'][-1]['reasonCodes'])
        v['projects'][0]['deadlineAt']='2026-01-09T16:00+08:00'
        self.assertEqual(build(v,NOW)['conflicts'][0]['kind'],'UNVERIFIED')

    def test_independent_fallback_and_limit(self):
        v = sample()
        v['standalone']=[item(str(i),'video',1,reviewAt='2026-01-01' if i==6 else '')['source'] for i in range(8)]
        out = build(v,NOW,estimates={str(i):10 for i in range(8)})
        self.assertEqual(out['highlights'],['6','0','1'])
        self.assertEqual(len(out['ready']),8)

    def test_generated_schedules_never_overlap_or_exceed_budget(self):
        r = random.Random(13)
        for _ in range(60):
            rows = [item(str(i),r.choice(['read','video','film']),r.randint(1,80)) for i in range(15)]
            v = sample(*rows)
            args=dict(minutes=r.randint(0,300),locks=[dict(start='11:00',end='12:15')])
            result=build(v,NOW,**args)
            r.shuffle(v['projects'][0]['items'])
            self.assertEqual(build(v,NOW,**args),result)
            last = 630
            for row in sorted(result['ready'],key=lambda x:x['start']):
                self.assertGreaterEqual(row['start'],last)
                self.assertTrue(row['end']<=660 or row['start']>=735)
                last=row['end']
            self.assertEqual(sum(a['minutes'] for a in result['ready'])+result['unallocatedMinutes'],args['minutes'])


class Integrated(Editor):
    def test_goal_order_risk_shared_work_and_revocation(self):
        g,h = self.save(goal()), self.save(goal('阅读'))
        p,q = self.save(project(g,deadlineAt='')),self.save(project(h,deadlineAt=''))
        for key in (p,q):
            self.status(key,'进行中')
        film, read = self.task('film'), self.task('read')
        a = self.save(link(p,film,estimateMin=30))
        b = self.save(link(q,read,estimateMin=35))
        plan=lambda:build(self.page(),NOW,minutes=90)
        self.assertEqual(ids(plan()['ready']),[a,b])
        self.save(dict(action='rank',id=h,rank=1))
        self.assertEqual(ids(plan()['ready']),[b,a])
        self.save(project(g,id=p,deadlineAt='2026-01-02T10:45+08:00'))
        self.assertEqual(ids(plan()['ready']),[a,b])
        self.assertIn('DEADLINE_RISK',plan()['ready'][0]['reasonCodes'])
        shared = self.save(link(q,film,estimateMin=25))
        self.save(edge(q,shared,b))
        self.assertEqual(plan()['unallocatedMinutes'],25)
        self.assertEqual(ids(plan()['conditional']),[b])
        self.save(dict(action='revoke',id=shared,projectId=q))
        self.assertTrue(plan()['partial'])
        self.assertNotIn(b,ids(plan()['ready']))
