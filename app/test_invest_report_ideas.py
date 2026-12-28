"""End-to-end paths use synthetic PDFs, an isolated vault and a one-shot fake model."""
import json
import desk
from ai_mock import mock_text
from test_invest_company import read
from test_invest_ledger import PASSWORD
from test_invest_reports import ReportFixture
from test_invest_theses import values
from test_invest_backup import members


class IdeaFixture(ReportFixture):
    def begin(self):
        v1,v2,_,_=self.update()
        self.ref=dict(kind='report',code=self.code,id=v2['report']['id'],number=2,refs=['S1','C3','E3'])
        self.candidate=dict(logic='部分客户回款可能与结算节奏有关，仍需验证。',
            holds='同一批客户的账龄缩短，且信用条款没有放宽。',failure='应收账龄持续拉长，或信用期进一步延长。',
            alternative='经营支出提前也可能影响现金流。',measure='净现比、应收账龄与同群回款。',refs=['S1','C3'])
        self.values=values(**{k:v for k,v in self.candidate.items() if k!='refs'},code=self.code,trigger='仅人工判断',
                           roles=dict(S1='支持',C3='反向',E3='待核'),reason='样本覆盖有限，等补齐同群账龄后复查。',
                           decision='待核实',due='2026-06-30')
        return v1,v2

    def private(self,op,**extra):
        return desk.action(dict(scene='invest',practice=False,op='investLedger'+op,**extra))

    def unlock(self):
        opened=self.private('Open',password=PASSWORD,create=True)
        auth={k:opened[k] for k in ('rev','token')}
        self.addCleanup(self.private,'Lock',token=auth['token'])
        return auth

    def suggest(self):
        with mock_text(json.dumps(self.candidate)) as send:
            p=self.report('IdeaPreview',ref=self.ref)
            send.assert_not_called()
            reply=self.report('IdeaGenerate',ref=self.ref,ticket=p['ticket'])
            with self.assertRaises(ValueError):
                self.report('IdeaGenerate',ref=self.ref,ticket=p['ticket'])
            send.assert_called_once()
        p['ticket']='offline'
        return p,reply


class ReportIdeas(IdeaFixture):
    def test_public_candidate_is_scoped(self):
        self.begin()
        p,r=self.suggest()
        self.assertEqual(r['candidate'],self.candidate)
        self.assertFalse(self.private('Status')['exists'])
        with mock_text('{}') as send:
            for bad in [dict(ref=dict(self.ref,number=1)),dict(ref=dict(self.ref,refs=['S99'])),
                        dict(ref=self.ref,token='locked'),dict(ref=self.ref,practice=True)]:
                with self.assertRaises(ValueError):
                    self.report('IdeaPreview',**bad)
            one=self.report('IdeaPreview',ref=dict(self.ref,refs=['C3']))
            self.assertNotIn('18.40',one['prompt'])
            self.assertIn('52.16%',one['prompt'])
            with self.assertRaises(ValueError):
                self.report('IdeaGenerate',ref=self.ref,ticket=one['ticket'])
            send.assert_not_called()
        for bad in [dict(refs=['S2']),dict(logic='已经收到 18.4 亿元'),dict(decision='确认')]:
            with mock_text(json.dumps(dict(self.candidate,**bad))):
                token=self.report('IdeaPreview',ref=self.ref)['ticket']
                with self.assertRaises(ValueError):
                    self.report('IdeaGenerate',ref=self.ref,ticket=token)

    def test_confirmation_and_private_revision(self):
        a,b=self.begin()
        auth=self.unlock()
        draft=self.private('IdeaDraft',ref=self.ref,**auth)
        args=dict(auth,ref=self.ref,stamp=draft['stamp'],values=self.values,confirm=True)
        for bad in [dict(confirm=False),dict(stamp='bad'),dict(values=dict(self.values,holds='')),
                    dict(values=dict(self.values,roles={})),dict(values=dict(self.values,code='00700.HK')),
                    dict(values=dict(self.values,due='2026-05-16'))]:
            with self.assertRaises(ValueError):
                self.private('IdeaSave',**dict(args,**bad))
        self.assertEqual(self.private('Ideas',**auth)['chains'],{})
        saved=self.private('IdeaSave',**args)
        with self.assertRaises(ValueError):
            self.private('IdeaSave',**args)
        key=saved['idea']
        old=saved['chains'][key][0]
        self.assertEqual(old['source']['id'],b['report']['id'])
        self.assertEqual(old['source']['evidence'][0]['page'],2)
        ref=dict(kind='previous',id=key,version=1)
        new=self.private('IdeaSave',**dict(args,ref=ref,base=1,idea=key,rev=saved['rev'],
                         values=dict(self.values,logic='私人条件修订',decision='修订')))
        self.assertEqual(new['chains'][key][0],old)
        self.assertEqual(new['chains'][key][1]['previous'],old['digest'])
        self.private('Lock',token=auth['token'])
        with self.assertRaises(ValueError):
            self.private('Ideas',token=auth['token'],rev=new['rev'])
        self.assertNotIn('私人条件修订',str(read()))
        self.assertNotIn('私人条件修订',self.suggest()[0]['prompt'])
        for raw in members().values():
            self.assertNotIn('私人条件修订'.encode(),raw)
        self.assertEqual(a,self.report('Read',id=a['report']['id']))
        self.assertEqual(b,self.report('Read',id=b['report']['id']))
