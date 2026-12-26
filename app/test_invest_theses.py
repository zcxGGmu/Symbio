import json

import desk
import invest_reading as reading
import invest_store as store
from test_invest_ledger import VaultCase, CODE, trade
from test_invest_relevance import event, task, OTHER
from test_invest_store import NOW


def values(**kwargs):
    return dict(dict(code=CODE,decision='维持',logic='私人原始判断',alternative='还有季节性影响',
                     measure='经营现金流',failure='回款持续恶化',reason='个人核对完毕',due='2026-05-18',
                     trigger='由正转负',topic='经营现金流'),**kwargs)


def brief():
    uid = desk.uid()
    items = [dict(id='D2',code=CODE,title='合成原件',source='披露',text='经营现金流下降。',
                  page=4,offset=20,digest='a'*64,file=desk.uid())]
    rows = [dict(refs=['D2'],question='是否存在季节性？',fact='经营现金流下降',why='原因还需核对')]
    doc = dict(items=items,findings=rows,audit=reading.audit(items,rows))
    with store.connect() as db:
        db.execute("INSERT INTO notes VALUES(?,?,?,?,?,?)",
                   (uid,CODE,'2026-05-19',NOW.isoformat(),'brief',json.dumps(doc)))
    return uid


class IdeaCase(VaultCase):
    def record(self,ref,idea=None,base=None,**kwargs):
        draft = self.call('IdeaDraft',ref=ref)
        out = self.call('IdeaSave',ref=ref,stamp=draft['stamp'],idea=idea,base=base,values=values(**kwargs))
        self.request.update(rev=out['rev'])
        return out['chains'][out['idea']][-1]


class ThesisTests(IdeaCase):
    def test_task_old_version_rejection_and_privacy(self):
        t = task()
        ref = dict(kind='task',id=t['id'],rev=1)
        desk.append('任务',dict(t,fields=['更新后','','','']))
        first = self.record(ref)
        self.assertEqual(first['source']['fields'][0],'原判断')
        self.assertEqual(self.call('Focus')['items'][0]['kind'],'idea')
        self.assertNotIn('私人原始判断'.encode(),store.archive(desk.root()))
        key = first['id']
        second = self.record(dict(kind='previous',id=key,version=1),key,1,logic='拒绝解释',decision='驳回',due='')
        self.assertEqual(second['previous'],first['digest'])
        self.assertFalse(any(x['kind']=='idea' for x in self.call('Focus')['items']))
        self.assertEqual(self.call('Ideas')['chains'][key],[first,second])
        self.assertEqual(desk.read('任务',t['id'])['rev'],2)
        self.assertFalse(desk.records('经验'))
        with self.assertRaises(ValueError):
            self.record(ref,key,1)

    def test_actual_trade_keeps_historical_identity(self):
        a = self.post(trade('opening'))
        original = a['entries'][0]
        ref = dict(kind='trade',account=a['id'],id=original['id'])
        first = self.record(ref)
        self.post(trade('opening',qty='50',replaces=original['id']))
        frozen = self.call('Ideas')['chains'][first['id']][0]
        self.assertEqual(frozen['source']['trade'],original)
        with self.assertRaises(ValueError):
            self.call('IdeaDraft',ref=ref)

    def test_audited_brief_and_task_both_freeze_exact_source(self):
        event()
        uid = brief()
        direct = self.record(dict(kind='brief',id=uid,index=0))
        t = task()
        desk.append('任务',dict(t,fields=['是否存在季节性？','','',''],source='本机简报 '+uid+'　'+NOW.isoformat()))
        saved = self.record(dict(kind='task',id=t['id'],rev=2))
        self.assertEqual(saved['source']['evidence'],direct['source']['evidence'])
        with store.connect() as db:
            db.execute("UPDATE notes SET payload='{}' WHERE id=?",(uid,))
        self.assertEqual(self.call('Ideas')['chains'][saved['id']][0]['source']['evidence'][0]['page'],4)
        with self.assertRaises(ValueError):
            self.call('IdeaDraft',ref=dict(kind='brief',id=uid,index=0))

    def test_wrong_owner_changed_source_and_invalid_rules(self):
        event()
        ref = dict(kind='focus',id=self.call('Focus')['items'][0]['id'])
        draft = self.call('IdeaDraft',ref=ref)
        with self.assertRaises(ValueError):
            self.record(ref,code=OTHER)
        with self.assertRaises(ValueError):
            self.record(ref,topic='回购')
        event(title='修订材料')
        with self.assertRaises(ValueError):
            self.call('IdeaSave',ref=ref,stamp=draft['stamp'],values=values())
        with self.assertRaises(ValueError):
            self.call('Ideas',practice=True)
        self.assertFalse(self.call('Ideas')['chains'])
