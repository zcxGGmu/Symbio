"""Use isolated encoded movies to exercise the same reads as the workbench."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import desk
import production
import studio_versions
from test_studio_content import call, confirm, edit, write
from test_studio_delivery import fixture, delivery
from test_studio_jobs import play, run
from test_studio_sound import fake_repair, offline_sound


def read(p, part='film', left=None, right=None, **kwargs):
    args = {k: p[k] for k in ('projectId', 'rev', 'epoch')}
    if left is None:
        return call('Reels', **args, part=part, **kwargs)
    return call('Compare', **args, part=part, left=left, right=right, **kwargs)


def token(clip):
    return clip['url'].split('/')[2]


@unittest.skipUnless(all(delivery.media.tools().get(k) for k in ('ffmpeg', 'ffprobe'))
                     and Path('/usr/bin/sips').exists(), '需要本机音视频工具')
class Versions(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        for guard in [patch.object(desk, 'DATA', root/'store'), patch.object(production, 'ACCESS', {}),
                      patch.object(desk.ZONE, 'practice', True, create=True)]:
            guard.start()
            self.addCleanup(guard.stop)
        self.first = fixture(root)

    def test_repair_and_arbitrary_pair(self):
        p = self.first
        with offline_sound(drift=125):
            opts = dict(grant=run(p, 'SoundScope'), voice='自动', preset='自动', balance='纯旁白', environment=False)
            second = play(p, 'sound', opts)
            offer = run(second, 'AuditScope')
            with patch('studio_retouch.repair', side_effect=fake_repair):
                last = play(second, 'audit', dict(grant=offer['grant'], repair=offer['repair']))
        pair = read(last, left=second['rev'], right=last['rev'])
        self.assertEqual([dict(pair['diff'])[k] for k in ['文案','画面轨','旁白轨','字幕']], [True,True,False,True])
        change, = pair['right']['repairs']
        self.assertEqual((change['shot'], change['before'], change['after']), (2, 125, 24))
        older = read(last, left=p['rev'], right=last['rev'])
        self.assertIsNone(older['left']['maxMs'])
        self.assertNotIn('画面轨', dict(older['diff']))
        for side in ['left', 'right']:
            self.assertTrue(production.stream(token(older[side]), 'film.mp4').is_file())
        demos = read(last, 'demo', last['refs']['demo'], p['refs']['demo'])
        self.assertTrue(production.stream(token(demos['right']), 'demo.mp4').is_file())
        self.assertNotIn('maxMs', demos['left'])
        self.assertEqual((demos['left']['actor'], demos['right']['actor']), ('agent', 'user'))
        events = call('History', projectId=p['projectId'], before=last['rev']+1)['revisions']
        self.assertEqual(events[1]['actor'], 'agent')
        self.assertEqual([x['at'] for x in demos['left']['scenes']],
                         [x['at'] for x in last['documents']['demo']['cuts']])
        reopened = call('Open', projectId=p['projectId'])
        self.assertEqual(reopened['rev'], last['rev'])
        self.assertNotIn('film', reopened['approvals'])

    def test_edition_and_current_head_revoke(self):
        p = self.first
        rows = p['documents']['film']['platforms']
        rows[0].update(title='新标题', cover=2)
        new = write('Edition', p, part='film', value=dict(platforms=rows))
        with patch.object(studio_versions, 'PAGE', 1):
            page = read(new, before=new['rev']+1)
            self.assertTrue(page['more'])
            self.assertEqual(page['versions'][0]['kind'], '包装调整')
            self.assertFalse(read(new, before=new['rev'])['more'])
        cmp = read(new, left=p['rev'], right=new['rev'])
        self.assertTrue(dict(cmp['diff'])['视频文件'])
        self.assertFalse(dict(cmp['diff'])['发布文案与选封'])
        old = token(cmp['left'])
        for file in ['previous.mp4', 'delivery.zip', '1wide.jpg', 'captions.srt', 'demo.mp4']:
            with self.assertRaises(ValueError):
                production.stream(old, file)
        accepted = confirm(new, 'film')
        with self.assertRaises(ValueError):
            production.stream(old, 'film.mp4')
        with self.assertRaises(ValueError):
            read(new, before=new['rev']+1)
        self.assertEqual([v['rev'] for v in read(accepted, before=accepted['rev']+1)['versions']],
                         [new['rev'],p['rev']])
        after = read(accepted, left=p['rev'], right=new['rev'])
        self.assertIsNone(after['left']['actor'])
        self.assertEqual(after['right']['actor'], 'user')
        self.assertRaises(ValueError, read, accepted, 'film', accepted['rev'], p['rev'])

    def test_scope_missing_and_single_version(self):
        p = self.first
        n = p['rev']
        for part, left in [('copy', n), ('demo', n), ('film', p['refs']['demo']), ('film', True)]:
            self.assertRaises(ValueError, read, p, part, left, n)
        self.assertRaises(ValueError, read, dict(p, epoch=p['epoch']+1), before=n+1)
        with patch.object(desk.ZONE, 'practice', False), patch.object(desk, 'DATA', desk.DATA/'empty'):
            self.assertRaises(ValueError, read, p, 'film', n, n)
        old = read(p, 'film', n, n)
        self.assertIsNone(old['right'])
        with patch('production.time.monotonic', return_value=float('inf')):
            self.assertRaises(ValueError, production.stream, token(old['left']), 'film.mp4')
        changed = edit(p, 'copy', dict(body='覆盖前的版本仍可回看。'))
        self.assertNotIn('film', changed['refs'])
        self.assertEqual(changed['archived'], dict(film=True, demo=True))
        self.assertRaises(ValueError, production.stream, token(old['left']), 'film.mp4')
        self.assertFalse(read(changed, before=changed['rev']+1)['versions'][0]['active'])
        key = token(read(changed, 'film', n, n)['left'])
        movie = production.stream(key, 'film.mp4')
        movie.write_bytes(b'broken')
        self.assertRaises(ValueError, production.stream, key, 'film.mp4')
