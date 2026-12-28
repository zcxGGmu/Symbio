"""Company filing index, no external services or shared home."""
from unittest.mock import patch
import desk
import invest_store as store
from test_invest_reports import ReportFixture
from test_invest_relevance import task
from test_invest_statements import A,H,Local
import test_invest_hypothesis as labs


def read(code=A,**args):
    return desk.action(dict(dict(op='investCompanyArchive',code=code,scene='invest',practice=False,
                                 category='全部',subject='',offset=0),**args))


class Archive(ReportFixture):
    def test_backlinks_and_versions(self):
        v1,v2,_,_=self.update()
        t=task(self.code)
        data=read()
        self.assertEqual(data['counts']['研究报告'],2)
        self.assertEqual(data['counts']['投资任务'],1)
        self.assertNotIn('私人笔记',str(data))
        self.assertEqual(read(category='投资任务')['items'][0]['id'],t['id'])
        self.assertFalse(read(subject='不存在的主题')['items'])
        self.assertEqual([x['id'] for x in read(subject='现金流',category='研究报告')['items']],
                         [v2['report']['id'],v1['report']['id']])
        supplement=next(x for x in data['items'] if x['id']==self.params['file'])
        self.assertEqual(supplement['related'],[dict(id=v2['report']['id'],number=2,page=2,ref='S1')])
        self.assertEqual(read(category='研究课题')['items'][0]['calls'],1)
        self.assertEqual(data['market'],'A 股')
        for bad in [dict(practice=True),dict(offset=-1),dict(token='unused'),dict(category='私人')]:
            with self.assertRaises(ValueError):
                read(**bad)

    def test_same_name_different_listing_and_pages(self):
        with store.connect() as db:
            db.execute("INSERT INTO instruments SELECT ?,name,'HKD',kind,provider,fetched,1 FROM instruments WHERE code=?",(H,A))
        for _ in range(25):
            task(H)
        self.assertEqual(read()['name'],read(H)['name'])
        self.assertEqual(read()['counts']['全部'],0)
        self.assertEqual(read(H)['counts']['投资任务'],25)
        self.assertTrue(read(H)['more'])
        self.assertEqual(len(read(H,offset=24)['items']),1)


class Frozen(Local):
    def test_frozen_membership_and_original_experiment(self):
        with patch.object(labs.hyp,'_plans',{}):
            entry=labs.execution(labs.proposal(labs.setup(self)))
        found=read(category='实验档案')['items']
        self.assertEqual({x['type'] for x in found},{'hyp','sample','strategy'})
        self.assertIn(entry['id'],[x['id'] for x in found])
        self.assertFalse(read(H,category='实验档案')['items'])
        self.assertNotIn('capital',str(found))
