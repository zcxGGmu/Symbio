import tempfile
from pathlib import Path
import unittest

import studio_inputs as inputs
import studio_jobs as jobs
import studio_progress as progress


class Receipts(unittest.TestCase):
    def test_limit_and_omit_inputs(self):
        job = {}
        for i in range(14):
            prev = job
            job = dict(id=str(i), mode='demo', state='done', rev=i, options={'voice':'secret'},
                       message='secret', materials=['secret'], study=['secret'])
            progress.begin(job, prev)
            for j in range(55):
                progress.stamp(job, '阶段 %d'%j)
            progress.finish(job)
        self.assertEqual(len(job['recent']), 9)
        self.assertEqual(job['recent'][0]['rev'], 12)
        self.assertEqual(len(job['progress']['steps']), 48)
        self.assertNotIn('secret', str(job['recent']))
        self.assertNotIn('recent', job['recent'][0])

    def test_no_guessing_and_no_invalid_counts(self):
        j = {}
        progress.begin(j, {})
        progress.stamp(j, '来源', 2, unit='篇')
        self.assertNotIn('total', j['progress']['steps'][0])
        for count,total,hit in ((5,4,0),(0,0,0),(-1,4,0),(2,4,3)):
            with self.assertRaises(ValueError):
                progress.stamp(j, '片段', count, total, '段', hit)

    def test_interruption_is_observed_once_and_keeps_checkpoints(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'video'
            path.mkdir()
            j = dict(id='test', mode='film', state='working', rev=3)
            progress.begin(j, {})
            progress.stamp(j, '全片', 1, 5, '段', 1)
            inputs.save(path/'任务.json', j)
            with jobs.lock(path):
                self.assertEqual(jobs.status(path), j)
            stale = jobs.status(path)
            self.assertEqual(stale['state'], 'interrupted')
            self.assertEqual(jobs.status(path), stale)
            self.assertIn('interruptedAt', stale['progress'])
            self.assertNotIn('ended', stale['progress'])
            self.assertEqual(stale['progress']['steps'], j['progress']['steps'])
            fresh = {}
            progress.begin(fresh, j)
            self.assertEqual(fresh['recent'][0]['state'], 'interrupted')
            self.assertFalse(fresh['progress']['steps'])
