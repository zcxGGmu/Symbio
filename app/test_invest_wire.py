import json
from datetime import timedelta
from unittest.mock import patch
import unittest

import desk
import invest_store as store
from investment import wire
from test_invest_store import NOW, tx
import test_invest_store

CODE = '600519.SH'
TITLE = '示例实业关于新增生产线项目进展的公告'


def call(op='investWire',**kw):
    return desk.action(dict(dict(scene='invest',op=op,practice=False,code=CODE),**kw))


def packet(key):
    if key=='hkma':
        return json.dumps(dict(header=dict(success=True),result=dict(records=[
            dict(date='2026-05-19',title='按揭贷款调查',link='https://www.hkma.gov.hk/news/1')]))).encode()
    if key=='policy':
        return json.dumps([dict(TITLE='汽车产业技术标准调整',DOCRELPUBTIME='2026-05-17',
                                URL='https://www.gov.cn/news')]).encode()
    title = dict(stats='工业增加值发布',radio='市场观察与点评',hkex='行业指数调整公告')[key]
    host = wire.FEEDS[key][2]
    at = '2026-05-18 03:00:00' if key=='stats' else 'Mon, 18 May 2026 07:10:38 +0000'
    return f"""<rss><channel><item><title>{title}</title><link>https://{host}/a?utm_id=test</link>
        <description>{title}</description><pubDate>{at}</pubDate></item></channel></rss>""".encode()


def company(uid,title=TITLE,kind='公司',day=17,time='09:30',text='仅标题'):
    with store.connect() as db:
        return store.write_event(db,CODE,uid,dict(kind=kind,title=title,source='示例公告' if kind=='公司' else '示例快讯',
            date=f'2026-05-{day}',time=time,text=text,url='https://example.org/'+uid))


class Local(unittest.TestCase):
    def setUp(self):
        test_invest_store.InvestmentStore.setUp(self)
        with patch.object(store,'fetch',return_value=tx()):
            store.refresh(CODE)
        guard = patch.object(wire,'download',side_effect=packet)
        self.fetch = guard.start()
        self.addCleanup(guard.stop)


class Wire(Local):
    def test_sync_fixed_feeds_partial_and_repeat(self):
        self.assertEqual(call('investWireSync')['changed'],5)
        self.assertCountEqual([x.args for x in self.fetch.call_args_list],[(k,) for k in wire.FEEDS])
        with self.assertRaises(ValueError):
            call('investWireSync')
        plan = call()
        self.assertEqual(len(plan['groups']),5)
        self.assertTrue(all(not g['related'] for g in plan['groups']))
        self.assertEqual(len(call(until=NOW.isoformat())['groups']),4)
        self.assertEqual(call(until=(NOW-timedelta(minutes=1)).isoformat())['groups'],[])
        self.fetch.side_effect = lambda k:b'not xml' if k=='radio' else packet(k)
        with patch.object(store,'clock',return_value=NOW+timedelta(minutes=11)):
            self.assertEqual(call('investWireSync'),dict(changed=0,success=4,total=5))
        current = call()
        self.assertEqual(current['groups'],plan['groups'])
        self.assertTrue(current['feeds'][-1]['warning'])
        self.assertEqual(current['feeds'][-1]['good'],NOW.isoformat())
        with self.assertRaises(ValueError):
            call(practice=True)
        for kw in (dict(scene='read'),dict(practice=1),dict(until='2025-01-01')):
            with self.assertRaises(ValueError):
                call(**kw)

    def test_reject_bad_source_time_and_entity(self):
        raw = packet('radio')
        for bad in (raw.replace(b'news.rthk.hk',b'news.rthk.hk.evil'),
                    raw.replace(b'2026',b'2027'),raw.replace(b'+0000',b'')):
            self.assertFalse(wire.parse('radio',bad,NOW))
        with self.assertRaises(ValueError):
            wire.parse('radio',b'<!DOCTYPE foo>'+raw,NOW)
        doc = next(iter(wire.parse('radio',raw,NOW).values()))[0]
        self.assertEqual((doc['text'],doc['url'],doc['time']),('','https://news.rthk.hk/a','15:10'))

    def test_reprints_revisions_and_stale_association(self):
        call('investWireSync')
        x = next(g['members'][0] for g in call()['groups'] if g['kind']=='快讯')
        args = dict(uid=x['uid'],version=x['evidence']['version'],link=True)
        call('investWireLink',**args)
        self.fetch.side_effect = lambda k:packet(k).replace('市场观察'.encode(),'股东权益'.encode())
        with patch.object(store,'clock',return_value=NOW+timedelta(minutes=11)):
            self.assertEqual(call('investWireSync')['changed'],1)
            with self.assertRaises(ValueError):
                call('investWireLink',**args)
            g = next(g for g in call()['groups'] if g['related'])
            self.assertTrue(g['updated'])
            new = g['members'][0]
            self.assertEqual(new['earlier'][0]['title'],x['title'])
            self.assertIn('股东权益',new['title'])
            call('investWireLink',uid=new['uid'],version=new['evidence']['version'],link=False)
            self.assertFalse(any(g['related'] for g in call()['groups']))
            old = next(g for g in call(until=NOW.isoformat())['groups'] if g['related'])
            self.assertFalse(old['updated'])
            self.assertEqual(old['members'][0]['title'],x['title'])

    def test_strict_symbol_mapping_and_backup(self):
        self.fetch.side_effect = lambda k:packet(k).replace('市场观察'.encode(),CODE.encode())
        call('investWireSync')
        self.assertEqual(sum(g['related'] for g in call()['groups']),1)
        other = desk.DATA/'other'
        raw = store.archive(desk.DATA)
        store.restore(other,raw)
        current = call()
        with patch.object(desk,'DATA',other):
            self.assertEqual(call(),current)
        with self.assertRaises(ValueError):
            store.restore(desk.DATA/'bad',raw.replace(b'600519.SH',b'600518.SH'))
        self.assertFalse(next(wire.associate([dict(uid='x',title='0'+CODE,text='')],CODE,{}))['relation'])

    def test_group_conservative_corrections_and_time(self):
        company('cn-AN100')
        company('manual-01','【转载】'+TITLE,kind='订阅',time='10:10')
        company('manual-02',TITLE,kind='订阅',time='11:22')
        company('hk-22','更正：'+TITLE,day=18)
        company('cn-AN200',day=19)
        company('cn-AN300','月报')
        company('cn-AN400','月报')
        rows = call()['groups']
        self.assertEqual(len(rows),4)
        g = next(g for g in rows if g['id']=='cn-AN100')
        self.assertEqual(len(g['members']),4)
        self.assertTrue(g['updated'])
        self.assertEqual(g['last'],'hk-22')
        self.assertFalse(call(until=(NOW-timedelta(seconds=1)).isoformat())['groups'])
