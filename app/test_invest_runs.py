"""Offline tests for ordinary, per-zone research. No host, schedule or transport."""
import concurrent.futures
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import desk
import invest_store as store
from investment import research_runs as runs
from test_invest_store import NOW, tx


class ResearchFixture(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        for mock in (patch.object(desk,'DATA',self.base), patch.object(store,'clock',return_value=NOW),
                     patch.object(store,'fetch',return_value=tx())):
            mock.start()
            self.addCleanup(mock.stop)
        self.code = '600519.SH'
        store.refresh(self.code)
        self.ctx = dict(practice=False,scene='invest',code=self.code)
        self.prepare()

    def prepare(self):
        items = store.snapshot()['stocks'][0]['research']['items']
        self.args = dict(self.ctx, requestId='fixture-01', task='解释变化', question='哪些材料可核对？',
                         selection=[i['id'] for i in items], items=items)

    def start(self, **extra):
        return desk.action(dict(self.args,op='investRunStart',**extra))

    def call(self, op, r, **extra):
        body = dict(self.ctx,op='invest'+op,run=r['id'],revision=r['revision'])
        return desk.action(dict(body,**extra))

    def read(self,r):
        return self.call('RunRead',r)


class Runs(ResearchFixture):
    def test_create_once_even_when_concurrent_and_detect_conflicts(self):
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as workers:
            results=list(workers.map(lambda _:self.start(),range(6)))
        r=results[0]
        self.assertTrue(all(x==r for x in results))
        self.assertEqual(r['done'],1)
        self.assertEqual(r['status'],'awaiting')
        self.assertEqual(r['attempts'],[])
        with self.assertRaisesRegex(ValueError,'另一份计划'):
            self.start(question='替换问题')
        with self.assertRaises(ValueError):
            self.start(requestId='fixture-02',items=[dict(self.args['items'][0],code='00700.HK')])
        for invalid in (dict(steps=[]),dict(status='completed'),dict(private=True),dict(limit=True)):
            with self.assertRaises(ValueError):
                self.start(**invalid)
        changed=self.start(requestId='fixture-02',question='不同问题',replaces=r['id'],revision=r['revision'])
        self.assertEqual(self.read(r)['status'],'superseded')
        self.assertEqual((changed['case'],changed['number']),(r['case'],2))
        self.assertNotEqual(changed['planVersion'],r['planVersion'])
        with self.assertRaises(ValueError):
            self.call('RunResume',self.read(r))
        first=self.call('RunList',r,limit=1)
        self.assertTrue(first['more'])
        self.assertEqual(first['items'][0]['id'],changed['id'])
        self.assertEqual(self.call('RunList',r,limit=1,offset=1)['items'][0]['id'],r['id'])

    def test_scope_and_restart(self):
        r=self.start()
        for bad in (dict(scene='read'),dict(practice=1),dict(practice=True),dict(code='00700.HK')):
            with self.assertRaises(ValueError):
                self.call('RunRead',r,**bad)
        desk.ZONE.practice=True
        try:
            store.refresh(self.code)
        finally:
            desk.ZONE.practice=False
        other=self.start(practice=True)
        self.assertNotEqual(r['id'],other['id'])
        with store.connect() as db:
            row=runs.load(db,dict(self.ctx,run=r['id']))
            token=runs.begin(db,row,{})
        with patch.object(runs,'BOOT','new-process'):
            stopped=self.read(r)
            self.assertEqual(stopped['error'],'interrupted')
            self.assertEqual(stopped['budget']['uncertain'],1)
            resumed=self.call('RunResume',stopped)
            self.assertEqual(resumed['id'],r['id'])
            self.assertEqual(resumed['steps'][0],r['steps'][0])
            self.assertEqual(resumed['status'],'awaiting')
            self.assertEqual(resumed['attempts'][0]['id'],token)
        self.assertEqual(self.call('RunRead',other,practice=True),other)

    def test_late_mixed_zone_record_cannot_disclose_even_capacity(self):
        self.start()
        self.start(requestId='same-stock-run-2')
        with store.connect() as db:
            db.execute("""UPDATE notes SET payload=json_set(payload,'$.record.practice',json('true'))
                      WHERE rowid=(SELECT max(rowid) FROM notes WHERE kind=?)""",(runs.KIND,))
        for read in (store.snapshot,lambda: store.capacity({}),lambda: store.archive(self.base)):
            with self.subTest(read=read),self.assertRaisesRegex(ValueError,'资料区'):
                read()

    def test_pause_revoke_cancel_and_attempts(self):
        r=self.start()
        p=self.call('RunPause',r)
        self.assertEqual(p,self.call('RunPause',r))
        with self.assertRaises(ValueError):
            self.call('RunResume',r)
        with store.connect() as db:
            row=runs.load(db,dict(self.ctx,run=r['id']))
            with self.assertRaises(ValueError):
                runs.begin(db,row,{})
        r=self.call('RunResume',p)
        revoked=self.call('RunRevoke',r)
        self.assertGreater(revoked['revision'],r['revision'])
        with store.connect() as db:
            row=runs.load(db,dict(self.ctx,run=r['id']))
            runs.begin(db,row,{})
            runs.fail(db,row,'timeout',True)
        r=self.call('RunResume',self.read(r))
        self.assertEqual(r['attempts'][0]['status'],'timeout')
        self.assertEqual(r['budget']['remaining'],2)
        with store.connect() as db:
            row=runs.load(db,dict(self.ctx,run=r['id']))
            token=runs.begin(db,row,{})
        p=self.call('RunPause',self.read(r))
        self.assertTrue(p['inFlight'])
        cancelled=self.call('RunCancel',p)
        self.assertEqual(cancelled,self.call('RunCancel',p))
        with store.connect() as db:
            self.assertFalse(runs.owns(runs.load(db,dict(self.ctx,run=r['id'])),token))
        with self.assertRaises(ValueError):
            self.call('RunResume',cancelled)
