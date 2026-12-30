"""H13 production receipts with isolated files, real maker operations and no generators."""
from unittest.mock import patch

import desk
import production
import studio_delivery
import test_studio_delivery
from hub import store
from test_hub_evidence import EvidenceEditor, attach
from test_hub_graph import link
from test_production import SHOT, action
from test_studio_content import confirm, scripted


def batch(key, phase):
    """Minimal local digest fixture for the existing quick-video verifier."""
    v = production.load(key)
    v.update(phase=phase, run=desk.uid())
    root = production.folder(v)
    root.mkdir(parents=True)
    for name in ('H.mp4', 'V.mp4', 'captions.srt'):
        (root/name).write_bytes(b'local verification fixture')
    v['report'] = dict(files={k:dict(sha256=production.render.digest(root/(k+'.mp4'))) for k in 'HV'},
                       srt=production.render.digest(root/'captions.srt'))
    return production.save(v)


class Production(EvidenceEditor):
    def setUp(self):
        super().setUp()
        self.setup_project()
        self.media = self.task('media', text='不应复制的母稿')
        self.video = self.accept(self.transfer(self.media, 'video'), 'video')
        self.m = self.save(link(self.pid, self.media))
        self.v = self.save(link(self.pid, self.video, requiredState='已回执'))
        action('makerPlan', self.video, version=0, shots=[SHOT])

    def test_publication_and_channel_versions_are_not_acceptance(self):
        args = dict(channel='小红书', checked=True, title='隐去的标题', account='私人账号',
                    schedule='2026-01-03T16:00', copy='平台稿')
        action('makerChannel', self.media, version=0, **args)
        row, = self.choices('manuscript', self.m)
        self.assertEqual(row['channels'], {'小红书':'计划发布'})
        self.assertFalse(row['ready'])
        key = self.save(attach(self.pid, row))
        action('makerChannel', self.media, version=1, **args, url='https://example.org/sample')
        card = self.card(key)
        self.assertEqual(card['progress'], '待复核')
        self.assertEqual(card['source']['channels'], {'小红书':'已登记发布'})
        for private in ('隐去的标题', '私人账号', '不应复制的母稿', 'https://', 'sample'):
            self.assertNotIn(private, str(card))
        self.save(dict(action='revoke', id=self.m, projectId=self.pid))
        self.assertNotIn('source', self.card(key))
        with self.assertRaises(ValueError):
            self.choices('manuscript', self.m)

    def test_quick_sample_final_reply_bind_and_missing_delivery(self):
        batch(self.video['id'], 'proof')
        proof, = self.choices('quick', self.v)
        self.assertEqual(proof['state'], '仅有样片')
        self.assertFalse(proof['ready'])
        v = batch(self.video['id'], 'final')
        final, = self.choices('quick', self.v)
        self.assertFalse(final['ready'])
        with self.assertRaises(ValueError):
            self.preview(attach(self.pid, proof))
        done = action('makerAccept', self.video, version=v['rev'], checks=[True]*3, proof='验收')
        verified, = self.choices('quick', self.v)
        self.assertTrue(verified['ready'])
        self.assertEqual(verified['receipt'], '已接收')
        with self.assertRaises(ValueError):
            action('makerBind', self.media, version=0, channel='B 站', video=done['id'])
        action('makerReply', done, version=v['rev']+1, receipt='仅本机测试')
        sent, = self.choices('quick', self.v)
        self.assertEqual(sent['receipt'], '已回执')
        self.assertTrue(sent['ready'])
        key = self.save(attach(self.pid, sent))
        self.assertEqual(self.resolve(key)['action'], 'quick')
        action('makerBind', self.media, version=0, channel='B 站', video=done['id'])
        action('makerChannel', self.media, version=1, channel='B 站', checked=True, title='样例', account='A')
        self.assertEqual(self.choices('manuscript', self.m)[0]['channels']['B 站'], '平台稿已核对')
        (production.folder(v)/'captions.srt').unlink()
        broken = self.card(key)
        self.assertEqual(broken['progress'], '待复核')
        self.assertIn('缺失', broken['source']['state'])
        self.assertFalse(broken['source']['ready'])
        self.assertEqual(self.choices('manuscript', self.m)[0]['channels']['B 站'], '绑定成片待核对')

    def test_audition_digest_change_and_cross_project_rejection(self):
        v = production.load(self.video['id'])
        asset = desk.uid()+'.wav'
        path = production.inside('视频工程', v['id'], '导入', asset)
        path.parent.mkdir(parents=True)
        path.write_bytes(b'offline audio fixture')
        v['files']['voice'] = asset
        v['audio'] = dict(length=1, peaks=[1])
        production.save(v)
        row, = self.choices('voice', self.v)
        self.assertTrue(row['ready'])
        self.assertNotIn(asset, str(row))
        key = self.save(attach(self.pid, row))
        path.write_bytes(b'replaced')
        self.assertEqual(self.card(key)['progress'], '待复核')
        path.unlink()
        self.assertFalse(self.card(key)['source']['ready'])
        self.setup_project()
        with self.assertRaises(ValueError):
            self.preview(attach(self.pid, self.choices('voice', self.v)[0]))


class Content(EvidenceEditor):
    def setUp(self):
        super().setUp()
        self.zone = True
        self.setup_project()

    def test_no_db_creation_or_implicit_task_binding(self):
        self.assertFalse(self.choices('film'))
        self.assertFalse((desk.DATA/'练习区'/'内容视频').exists())
        project = scripted()
        row, = self.choices('demo')
        self.assertFalse(row['ready'])
        self.assertEqual(row['id'], project['projectId'])
        self.assertNotIn('抬头', str(row))
        key = self.save(attach(self.pid, row))
        self.assertEqual(self.card(key)['progress'], '等待')
        self.assertEqual(self.resolve(key)['action'], 'demo')
        self.assertFalse(desk.journal().tasks)

    def test_independent_demo_and_verified_film_have_distinct_gates(self):
        with patch.object(desk.ZONE, 'practice', True), patch.object(production, 'ACCESS', {}):
            project = test_studio_delivery.fixture(desk.DATA.parent)
            before = dict(production.ACCESS)
            demo, = self.choices('demo')
            film, = self.choices('film')
            self.assertTrue(demo['ready'])
            self.assertFalse(film['ready'])
            self.assertEqual(production.ACCESS, before)
            a = self.save(attach(self.pid, demo))
            b = self.save(attach(self.pid, film))
            self.assertEqual(self.card(a)['progress'], '已满足')
            self.assertEqual(self.card(b)['progress'], '等待')
            done = confirm(project, 'film')
            self.assertEqual(self.card(b)['progress'], '待复核')
            current, = self.choices('film')
            self.assertTrue(current['ready'])
            self.save(attach(self.pid, current, b))
            self.assertEqual(self.card(b)['progress'], '已满足')
            path = studio_delivery.recorded(done['projectId'], done['documents']['film'], 'film.mp4')
            path.unlink()
            self.assertFalse(self.card(b)['source']['ready'])
            self.assertTrue(self.card(a)['source']['ready'])
            self.assertNotIn('film.mp4', store.archive(desk.root(), True).decode())
