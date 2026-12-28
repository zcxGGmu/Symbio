from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import desk
import production
import studio_sound as sound
from test_studio_content import call,confirm,edit
from test_studio_delivery import fixture
from test_studio_jobs import run,wait


@contextmanager
def offline_sound(drift=22):
    def dry(shots,cues,home,folder,speaker,preset,report,poll):
        sound.media.ff('-f','lavfi','-i','sine=f=390:d=1','-ar',24000,'-ac',1,folder/'voice.wav')
        return [dict(shot=s['id'],tone='平实',focus='',take=1,costs=[.14,.17],driftMs=[drift if i==1 else 22]) for i,s in enumerate(shots)]
    with patch.object(sound.voice,'installed',return_value=True), \
         patch.object(sound.precision.runtime,'installed',return_value=dict(whisperx=True)), \
         patch.object(sound.performance,'narrate',side_effect=dry):
        yield


def fake_repair(shots,sheet,home,folder,mix,report,poll):
    from copy import deepcopy
    sound.media.ff('-f','lavfi','-i','sine=f=405:d=1','-ar',24000,'-ac',1,folder/'voice.wav')
    plans=deepcopy(mix['sound']['plans'])
    before=plans[1]['driftMs']
    plans[1]['driftMs']=[24]
    return plans,[dict(shot=2,before=before,after=[24],edits=[dict(index=0,shiftMs=-105)])]


@unittest.skipUnless(all(sound.media.tools().get(k) for k in ('ffmpeg','ffprobe')) and Path('/usr/bin/sips').exists(),
                     '需要本机编码工具')
class FixedPicture(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root=Path(tmp.name)
        for m in [patch.object(desk,'DATA',root/'store'),patch.object(production,'ACCESS',{}),
                  patch.object(desk.ZONE,'practice',True,create=True)]:
            m.start()
            self.addCleanup(m.stop)
        self.context=offline_sound()
        self.context.__enter__()
        self.addCleanup(self.context.__exit__,None,None,None)
        self.p=fixture(root)
        self.options=dict(grant=run(self.p,'SoundScope'),voice='自动',preset='自动',balance='纯旁白',environment=False)

    def test_dispatch_checks_picture_and_preserves_gates(self):
        p=self.p
        run(p,'Start',mode='sound',approved=True,options=self.options)
        status=wait(p)
        self.assertEqual(status['state'],'done',status['message'])
        new=call('Open',projectId=p['projectId'])
        self.assertEqual(new['rev'],p['rev']+3)
        self.assertEqual(new['approvals']['demo']['actor'],'agent')
        self.assertNotIn('film',new['approvals'])
        for k in ('topic','copy','script','selection'):
            self.assertEqual(new['refs'][k],p['refs'][k])
        token=new['filmUrl'].split('/')[2]
        old=production.stream(token,'previous.mp4')
        fresh=production.stream(token,'film.mp4')
        self.assertNotEqual(sound.media.digest(old),sound.media.digest(fresh))
        self.assertEqual(sound.picture(old),sound.picture(fresh))
        self.assertEqual(new['documents']['film']['files']['captions.srt'],p['documents']['film']['files']['captions.srt'])
        with self.assertRaises(ValueError):
            run(new,'Start',mode='sound',approved=True,options=self.options)
        with self.assertRaises(ValueError):
            run(confirm(new,'film'),'SoundScope')
        edit(call('Open',projectId=p['projectId']),'copy',dict(body='新文稿'))
        with self.assertRaises(ValueError):
            production.stream(token,'previous.mp4')

    def test_scope_rejects_fake_assets_and_preserves_accepted_films(self):
        p=self.p
        for change in [dict(grant=dict(self.options['grant'],delegate=['film'])),dict(voice='file:///test'),
                       dict(balance='均衡'),dict(grant=dict(self.options['grant'],ambience=[{}])),
                       dict(environment=1),dict(preset='fake')]:
            with self.assertRaises(ValueError):
                run(p,'Start',mode='sound',approved=True,options=dict(self.options,**change))
        with self.assertRaises(ValueError):
            run(p,'Start',mode='sound',approved=False,options=self.options)
        self.assertEqual(call('Open',projectId=p['projectId'])['refs'],p['refs'])

    def test_rollback_if_final_validation_fails(self):
        p=self.p
        original=sound.delivery.verify_all
        def fail(key,receipt):
            if receipt['sha256']!=p['documents']['film']['sha256']:
                raise ValueError('新版本测试终止')
            return original(key,receipt)
        with patch.object(sound.delivery,'verify_all',side_effect=fail):
            run(p,'Start',mode='sound',approved=True,options=self.options)
            self.assertIn('新版本测试终止',wait(p)['message'])
        restored=call('Open',projectId=p['projectId'])
        self.assertEqual(restored['refs'],p['refs'])
        self.assertEqual(restored['approvals'],p['approvals'])

    def test_audit_requires_specific_grant_and_rechecks_before_writing(self):
        from test_studio_jobs import play
        with offline_sound(drift=125):
            p=play(self.p,'sound',self.options)
        offer=run(p,'AuditScope')
        opts=dict(grant=offer['grant'],repair=offer['repair'])
        self.assertTrue(opts['repair'])
        for invalid in (dict(opts,grant=dict(offer['grant'],sha256='stale')),
                        dict(opts,repair=dict(offer['repair'],delegate=['film'])),
                        dict(opts,repair=True),dict(opts,shots=[1])):
            with self.assertRaises(ValueError):
                run(p,'Start',mode='audit',options=invalid,approved=True)
        with patch('studio_retouch.repair',return_value=None) as change:
            self.assertEqual(play(p,'audit',dict(opts,repair=None))['rev'],p['rev'])
            change.assert_not_called()
            self.assertEqual(play(p,'audit',opts)['rev'],p['rev'])
            change.assert_called_once()
        with patch('studio_retouch.repair',side_effect=fake_repair):
            with patch('studio_audit.verify_repair',side_effect=ValueError('拒绝复验')):
                run(p,'Start',mode='audit',options=opts,approved=True)
                self.assertEqual(wait(p)['message'],'拒绝复验')
                self.assertEqual(call('Open',projectId=p['projectId'])['refs'],p['refs'])
            result=play(p,'audit',opts)
        self.assertEqual(result['rev'],p['rev']+3)
        self.assertNotIn('film',result['approvals'])
        proof=result['documents']['film']['mix']['repair']
        self.assertEqual((proof['before']['maxMs'],proof['after']['maxMs']),(125,24))
        self.assertIsNone(run(result,'AuditScope')['repair'])
        with self.assertRaises(ValueError):
            run(result,'Start',mode='audit',approved=True,options=opts)
