import tempfile,unittest
from datetime import timedelta,date
from pathlib import Path
from unittest.mock import patch
import desk
from desk import action,SCENES,audit

class LocalDeskTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        folder=patch.object(desk,'DATA',Path(self.temp.name))
        folder.start()
        self.addCleanup(folder.stop)
    def payload(self,scene='review'):
        return dict(op='save',scene=scene,title='练习',fields=[SCENES[scene]['example'],'','',''],state='待处理',step=SCENES[scene]['steps'][0])
    def accepted(self):
        return action(dict(self.payload(),state='已验收',text='核对完成',checks=[0,1,2],proof='原始记录与结果一致'))
    def test_evening_review_only_counts_new_acceptances(self):
        t=self.accepted()
        edit=action(dict(t,op='save',due=date.today().isoformat()))
        check=dict(op='acceptedToday',day=date.today().isoformat(),tasks=[dict(id=t['id'],rev=edit['rev'])])
        self.assertEqual(action(check),[dict(id=t['id'],rev=edit['rev'],acceptedRev=t['rev'])])
        read=desk.read
        def earlier(group,key,rev=0):
            row=read(group,key,rev)
            if rev==t['rev']:row['at']='2020-01-01T12:00:00'
            return row
        with patch.object(desk,'read',side_effect=earlier):
            self.assertEqual(action(check),[])
        with self.assertRaises(ValueError):
            action(dict(check,tasks=[dict(id=t['id'],rev=t['rev'])]))

    def candidate(self):
        t=self.accepted()
        return action({'op':'propose','task':t['id'],'rev':t['rev'],'rule':'先检查样音','except':'无声片段'})
    def test_all_scenes(self):
        for key in SCENES:
            t=action(self.payload(key))
            self.assertIn(SCENES[key]['name'],desk.build(t)[0])
            self.assertTrue(Path(desk.export_card(t)).is_file())
        self.assertEqual(len(desk.snapshot()['tasks']),len(SCENES))
    def test_unverified(self):
        for i in ({'proof':''},{'text':''},{'checks':[0,1]}):
            t=dict(self.payload(),state='已验收',text='稿件',checks=[0,1,2],proof='已核对')
            t.update(i)
            with self.assertRaises(ValueError):action(t)
    def test_version(self):
        t=self.accepted()
        new=action(dict(t,op='save',text='改版'))
        self.assertEqual(new['state'],'待验收')
        self.assertEqual(new['checks'],[])
        self.assertEqual(desk.read('任务',t['id'],1),t)
        with self.assertRaises(ValueError):action(dict(t,op='save'))
    def test_candidate_source(self):
        t=action(self.payload())
        with self.assertRaises(ValueError):action(dict(op='propose',task=t['id'],rev=1,rule='甲',**{'except':'乙'}))
    def test_scope(self):
        t=action(self.payload())
        m=self.candidate()
        self.assertFalse(desk.context(t))
        m=action(dict(m,op='decide',status='有效'))
        self.assertIn('先检查样音',desk.build(t)[0])
        self.assertNotIn('先检查样音',desk.build(action(self.payload('career')))[0])
        self.assertFalse(desk.live(dict(m,until=(date.today()-timedelta(days=1)).isoformat())))
        action(dict(m,op='decide',status='停用'))
        self.assertFalse(desk.context(t))
    def test_reject(self):
        m=self.candidate()
        action(dict(m,op='decide',status='驳回'))
        self.assertFalse(desk.context(action(self.payload())))
    def test_edited_during_draft(self):
        t=action(self.payload())
        def simulate(prompt,**kw):
            action(dict(t,op='save',next='新的交接'))
            return '旧稿'
        with patch.object(desk.engine,'generate',side_effect=simulate),self.assertRaises(ValueError):
            action(dict(t,op='draft'))
        self.assertEqual(desk.read('任务',t['id'])['next'],'新的交接')
    def test_handoff(self):
        t=self.accepted()
        with self.assertRaises(ValueError):
            action(dict(self.payload('read'),parent=t['id'],fields=['摘要','','','']))
        msg=action(dict(op='deliver',id=t['id'],rev=t['rev'],to='read',summary='摘要',purpose='核对',until=date.today().isoformat()))
        new=action(dict(op='transition',id=msg['id'],rev=msg['rev'],actor='read',move='accept'))
        self.assertIn('摘要',desk.build(new)[0])
        self.assertNotIn(t['fields'][0],desk.build(new)[0])
        self.assertNotIn(t['proof'],desk.build(new)[0])
    def test_export(self):
        card=action(dict(self.payload('video'),platforms=['抖音']))
        p=Path(desk.export_card(card))
        self.assertIn('### 抖音',p.read_text())
        self.assertNotIn('### 视频号',p.read_text())
        p.write_text('我写的新内容')
        with self.assertRaises(ValueError):desk.export_card(card)
        self.assertEqual(p.read_text(),'我写的新内容')
    def test_audits(self):
        pairs={'review':'导致','inspiration':'原话是“晴天”','read':'第33页','invest':'周转率','video':'0:00-0:60','film':'','career':'未提及，符合','radar':'','media':'已发布'}
        for key,v in pairs.items():
            t=action(dict(self.payload(key),text=v))
            self.assertTrue(t['flags'],key)
            if key=='film':self.assertIn('集号为 3',t['flags'][0])
            if key=='video':self.assertIn('120 秒',''.join(t['flags']))
    def test_flagged_receipt(self):
        t=action(dict(self.payload('career'),text='班次符合要求',state='待验收'))
        request=dict(t,op='save',checks=[0,1,2],state='已验收',proof='已逐项核对')
        with self.assertRaises(ValueError):action(request)
        self.assertTrue(action(dict(request,audited=True))['audited'])
    def test_limit(self):
        t=action(dict(self.payload(),fields=['测'*3000]*4))
        with self.assertRaises(ValueError):desk.build(t)
    def test_fresh_draft(self):
        t=action(self.payload())
        with patch.object(desk.engine,'generate',return_value='模拟输出'):
            n=action(dict(t,op='draft'))
        self.assertEqual((n['state'],n['text'],n['rev']),('待验收','模拟输出',2))
        self.assertFalse(desk.records('经验'))
if __name__=='__main__':unittest.main(verbosity=2)
