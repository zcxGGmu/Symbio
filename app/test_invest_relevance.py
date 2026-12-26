from unittest.mock import patch

import desk
import invest_store as store
from investment import alerts
from test_invest_ledger import CODE, VaultCase, trade
from test_invest_store import NOW

OTHER = '00700.HK'


def event(code=CODE,title='季度报告更正',day='2026-05-19',uid='cn-AN123'):
    doc = dict(date=day,time='11:00',title=title,source='公开来源',kind='公司',text='仅同步公告标题与发布时间。')
    if code==OTHER:
        uid = 'hk-100'
        doc['url'] = 'https://www1.hkexnews.hk/listedco/listconews/sehk/2026/0519/100.pdf'
    else:
        doc['url'] = f'https://data.eastmoney.com/notices/detail/{code[:6]}/{uid[3:]}.html'
    with store.connect() as db:
        db.execute('INSERT OR IGNORE INTO instruments VALUES(?,?,?,?,?,?,1)',
                   (code,'样本','HKD' if code==OTHER else 'CNY','stock','公开来源',NOW.isoformat()))
        return store.write_event(db,code,uid,doc)


def task(code=CODE):
    return desk.append('任务',dict(id=desk.uid(),scene='invest',state='待处理',title='复核 '+code,
                       fields=['原判断','私人笔记','反例','复查'],source='本人核对',due='2026-05-18'))


class FocusTests(VaultCase):
    def test_local_ranking_task_and_duplicate_signal(self):
        event()
        event(OTHER)
        with store.connect() as db:
            alerts.scan(db,dict(code=CODE,name='样本'),NOW)
        before = self.call('Focus')
        self.assertEqual(len(before['items']),2)
        self.assertFalse(any(x['held'] for x in before['items']))
        self.post(trade('opening'))
        frozen = store.archive(desk.root())
        task()
        with patch('engine.generate',side_effect=AssertionError),patch('invest_store.fetch',side_effect=AssertionError):
            result = self.call('Focus')
        self.assertEqual(store.archive(desk.root()),frozen)
        self.assertEqual(result,self.call('Focus'))
        self.assertEqual([x['code'] for x in result['items']],[CODE,CODE,OTHER])
        self.assertEqual(result['highlights'],[result['items'][i]['id'] for i in (0,2)])
        card = next(x for x in result['items'] if x['kind']=='event' and x['held'])
        self.assertTrue(card['alert'])
        self.assertEqual(card['tasks'][0]['rev'],1)
        self.assertNotIn('私人笔记',str(result))
        self.assertEqual(card['id'],next(x for x in before['items'] if x['code']==CODE)['id'])
        self.assertIn('未持有',str(before))
        with self.assertRaises(ValueError):
            self.call('Focus',practice=True)

    def test_new_revision_keeps_original_and_blocks_future(self):
        old = event(title='原始季度报告')
        first = self.call('Focus')['items'][0]
        event(title='修订版')
        new = self.call('Focus')['items'][0]
        self.assertNotEqual(new['id'],first['id'])
        self.assertTrue(new['changed'])
        self.assertEqual(new['evidence'][1]['evidence'],old['evidence'])
        event(title='未来公告',day='2026-05-20')
        self.assertEqual(self.call('Focus')['items'][0],new)

    def test_untracked_holding_is_never_subscribed(self):
        self.post(trade('opening'))
        card = self.call('Focus')['items'][0]
        self.assertEqual(card['kind'],'gap')
        self.assertEqual(store.snapshot()['stocks'],[])
        self.call('Lock')
        with self.assertRaises(ValueError):
            self.call('Focus')

    def test_muted_and_closed_positions(self):
        event()
        self.post(trade('opening'),trade('sell',day=3))
        self.assertFalse(self.call('Focus')['items'][0]['held'])
        with store.connect() as db:
            state = alerts.tracker(db,CODE)
            state['rules']['mute']='2026-05-20T18:00:00+08:00'
            alerts.save_tracker(db,CODE,state,NOW.isoformat())
        self.assertFalse(self.call('Focus')['items'])
