import desk
from test_invest_report_ideas import IdeaFixture
from test_invest_thesis_review import ReviewCase, CODE


class Planner(IdeaFixture):
    def agenda(self):
        self.a,self.b=self.begin()
        self.auth=self.unlock()
        draft=self.private('IdeaDraft',ref=self.ref,**self.auth)
        saved=self.private('IdeaSave',ref=self.ref,stamp=draft['stamp'],values=self.values,confirm=True,**self.auth)
        self.auth['rev']=saved['rev']
        self.saved=saved
        return self.private('Calendar',code=self.code,**self.auth)

    def edit(self,view,row,mode,**kw):
        result=self.private('CalendarEdit',code=self.code,mode=mode,item=row['id'],snapshot=view['snapshot'],
                            **kw,**self.auth)
        self.auth['rev']=result['rev']
        return result

    def followup(self):
        start=self.agenda()
        report=next(x for x in start['items'] if x.get('report')==self.b['report']['id'] and x['kind']=='报告')
        result=self.edit(start,report,'create',title='核查期后回款明细',due='2026-06-30')
        return result,next(x for x in result['items'] if x['kind']=='跟进'),report


class CalendarTests(Planner):
    def test_lifecycle(self):
        view,x,src=self.followup()
        self.assertEqual(x['report'],src['report'])
        self.assertTrue(any(not r['due'] and r['kind']=='待补材料' for r in view['items']))
        self.assertTrue(any(r['kind']=='公告' for r in view['items']))
        for args in (dict(mode='create',title='核查期后 回款明细',due=''),dict(mode='finish')):
            with self.assertRaises(ValueError):
                self.edit(view,src,**args)
        later=self.edit(view,x,'move',due='2026-07-03')
        with self.assertRaises(ValueError):
            self.edit(view,x,'finish')
        done=self.edit(later,x,'finish')
        rows=[r for r in done['items'] if r['kind']=='跟进']
        self.assertEqual(len(rows),1)
        self.assertEqual((rows[0]['done'],rows[0]['original'],rows[0]['due']),(True,'2026-06-30','2026-07-03'))
        self.assertEqual(self.private('Ideas',**self.auth)['chains'],self.saved['chains'])
        self.assertEqual(self.report('Read',id=x['report']),self.b)
        self.assertFalse(desk.records('任务'))
        self.edit(done,x,'reopen')
        self.assertFalse(next(r for r in self.private('Calendar',code=self.code,**self.auth)['items']
                              if r['id']==x['id'])['done'])

    def test_calendar_is_separate_from_review_and_scoped(self):
        view=self.agenda()
        x=next(r for r in view['items'] if r['kind']=='判断复查')
        self.edit(view,x,'finish')
        self.assertEqual(self.private('Ideas',**self.auth)['chains'],self.saved['chains'])
        with self.assertRaises(ValueError):
            desk.action(dict(scene='invest',op='investLedgerCalendar',code=self.code,practice=True,**self.auth))
        self.private('Lock',token=self.auth['token'])
        with self.assertRaises(ValueError):
            self.private('Calendar',code=self.code,**self.auth)


class Goals(ReviewCase):
    def test_deadline_and_original(self):
        self.reports()
        view=self.call('Calendar',code=CODE)
        goal=next(x for x in view['items'] if x['kind']=='管理层目标')
        self.assertEqual(goal['original'],'2025-12-31')
        self.assertEqual(goal['page'],1)
