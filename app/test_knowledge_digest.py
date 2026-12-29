import json
from unittest.mock import patch

import engine
import knowledge as lib
import knowledge_daily as daily
import knowledge_digest as digest
from test_knowledge import Store
from test_knowledge_daily import TODAY, OK, sample


class Digest(Store):
    def setUp(self):
        super().setUp()
        self.route=dict(info=dict(host='test',model='offline'))
        profile=patch.object(engine,'profile',side_effect=lambda **kw:(self.route,digest.ROLE))
        profile.start()
        self.addCleanup(profile.stop)
        self.mock=patch.object(engine,'run',return_value=json.dumps([dict(index=1,finding='研究问题',
            plain='通俗解读',value='改进共生',experiment='在同一份资料上对照',
            limit='范围有限',next='还缺什么？',quote='We present a new method')]))
        self.remote=self.mock.start()
        self.addCleanup(self.mock.stop)
        self.publish(TODAY)

    def publish(self,day):
        a=dict(sample('World models',int(day[-2:]),day=day),author=daily.PRESETS[0])
        b=dict(sample('VLA sensors',int(day[-2:])+30,day=day),author='订阅 1',body='custom feed')
        with lib.writing(),patch.object(lib,'now',return_value=day+'T09:00:00+08:00'):
            daily.publish([a,b],OK,daily.DEFAULTS)
            lib.write(lib.base()/'clock.json',dict(enabled=True))

    def request(self,enable=False):
        preview=self.call('DigestPreview',day=TODAY)
        self.call('DigestRun',day=TODAY,ticket=preview['ticket'],enable=enable)

    def test_public_inputs_only_and_explicit_opt_in(self):
        self.call('Add',title='private material',body='vault secret')
        p=self.call('DigestPreview',day=TODAY)
        self.assertEqual(p['count'],1)
        self.assertIn('Symbio',p['prompt'])
        self.assertIn('最多 10 次模型调用',p['prompt'])
        for key in digest.COLUMNS:self.assertIn('"'+key+'"',p['prompt'])
        for value in ['vault secret','private material','custom feed','VLA sensors',daily.DEFAULT['世界模型']['question']]:
            self.assertNotIn(value,p['prompt'])
        self.remote.assert_not_called()
        with self.assertRaises(ValueError):self.call('DigestRun',day=TODAY,ticket='none',enable=True)
        self.assertFalse(digest.status()['enabled'])
        self.call('DigestRun',day=TODAY,ticket=p['ticket'])
        result=self.call('Brief',day=TODAY)
        self.assertFalse(result['interpretation']['enabled'])
        self.assertEqual(len(result['digest']['notes']),1)
        self.assertEqual(self.remote.call_count,1)

    def test_automatic_once_per_issue_and_cancel(self):
        self.request(enable=True)
        self.assertTrue(digest.status()['enabled'])
        next_day='2026-12-30'
        self.publish(next_day)
        with patch.object(lib,'now',return_value=next_day+'T09:00:00+08:00'):
            digest.run(next_day)
            digest.run(next_day)
        self.assertEqual(self.remote.call_count,2)
        self.assertFalse(digest.status()['error'])
        report=self.call('Brief',day=next_day)
        note,=report['digest']['notes'].values()
        self.assertEqual(note['experiment'],'在同一份资料上对照')
        self.assertNotIn('previousDigest',report)
        self.call('DigestOff')
        self.assertFalse(digest.status()['enabled'])
        self.assertNotIn('authorized',self.call('Brief',day=TODAY)['interpretation'])

    def test_upgrade_preserves_last_good_edition_and_keeps_it_local(self):
        self.request(enable=True)
        old=daily.load(TODAY)
        note,=old['digest']['notes'].values()
        for k in ('plain','value','experiment'):note.pop(k)
        note['finding']='previous private analysis'
        daily.store(old)
        valid=self.remote.return_value
        for k in ('plain','value','experiment'):
            invalid=json.loads(valid)
            invalid[0].pop(k)
            self.remote.return_value=json.dumps(invalid)
            with self.assertRaises(ValueError):self.request()
            self.assertEqual(daily.load(TODAY),old)
        self.remote.return_value=valid
        self.request()
        self.assertNotIn('previous private analysis',self.remote.call_args.args[1])
        new=self.call('Brief',day=TODAY)
        self.assertEqual(new['previousDigest'],old['digest'])
        self.assertTrue(new['interpretation']['enabled'])
        self.request()
        self.assertEqual(daily.load(TODAY)['previousDigest'],new['digest'])

    def test_changed_service_and_fake_quotes(self):
        self.request(enable=True)
        self.route['info']['host']='different'
        next_day='2026-12-30'
        self.publish(next_day)
        with patch.object(lib,'now',return_value=next_day+'T09:00:00+08:00'):
            with self.assertRaises(ValueError):digest.run(next_day)
            digest.run(next_day)
        self.assertEqual(self.remote.call_count,1)
        self.assertTrue(digest.status()['error'])
        self.remote.return_value='[{"index":1,"quote":"invented sentence"}]'
        with self.assertRaises(ValueError):self.request()
        self.assertEqual(self.call('Brief',day=TODAY)['digest']['model'],'offline')

    def test_recheck_after_skipping_the_previewed_paper(self):
        p=self.call('DigestPreview',day=TODAY)
        row=next(r for r in self.call('Brief',day=TODAY)['items'] if r['author']==daily.PRESETS[0])
        self.call('BriefProcess',day=TODAY,mode='skip',key=row['key'])
        with self.assertRaises(ValueError):self.call('DigestRun',day=TODAY,ticket=p['ticket'])
        self.remote.assert_not_called()
