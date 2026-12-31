from pathlib import Path
import threading
import time
import zipfile
from unittest.mock import patch

import desk
import knowledge as lib
import knowledge_feeds as feeds
import knowledge_library as shelf
import knowledge_rules as rules
import restore_backup
from test_knowledge import Store
from test_knowledge_feeds import PAPER


class Rules(Store):
    folder='AI / 记忆'

    def setUp(self):
        super().setUp()
        self.call('Folder',path=self.folder)
        self.cfg=dict(feeds.DEFAULT,feeds=['arXiv · 人工智能'],include='不匹配')
        self.call('Configure',config=self.cfg,enabled=False)

    def panel(self,**kw):
        return self.call('Rules',action='list',**kw)

    def save(self,mode='auto',query='memory，记忆',folder=None,**kw):
        data=dict(action='save',folder=folder or self.folder,mode=mode,query=query,
                  seen=self.panel()['seen'],allowAuto=mode=='auto')
        return self.call('Rules',**dict(data,**kw))

    def check(self,raw=PAPER):
        with patch('news_sources.download',return_value=raw),patch('knowledge_digest.run') as model:
            self.call('Rules',action='check')
            for _ in range(200):
                if not self.call('Status')['running']:break
                time.sleep(.01)
            else:self.fail('public check did not finish')
            model.assert_not_called()
        self.assertFalse(self.call('Status')['enabled'])

    def test_opt_in_keywords_and_independent_manual_check(self):
        self.save('candidate')
        self.check()
        self.assertEqual(self.panel()['groups'][0]['candidates'],1)
        self.assertFalse(self.call('List')['rows'])
        for patch_data in (dict(allowAuto=False),dict(allowAuto=1),dict(mode='all'),dict(folder='不在书架'),
                           dict(query='，\n，'),dict(practice=True)):
            with self.subTest(patch_data=patch_data),self.assertRaises(ValueError):self.save(**patch_data)
        old=self.panel()
        self.save()
        with self.assertRaises(ValueError):self.save('candidate',seen=old['seen'])
        # Enabling a rule never sweeps the old inbox.
        self.check(PAPER.replace(b'Memory',b'Other'))
        self.assertFalse(self.call('List')['rows'])
        self.check()
        row,=self.call('List')['rows']
        self.assertEqual((row['subject'],row['state'],row['coverage']),(self.folder,'收件箱','摘要'))
        self.assertFalse(self.call('Inbox'))
        self.assertFalse(self.call('List',practice=True)['rows'])
        self.assertFalse(self.panel(practice=True)['groups'])
        self.assertEqual(self.panel()['groups'][0]['last']['created'],1)

    def test_pause_edit_remove_and_ai_changes_require_new_approval(self):
        self.save()
        self.save('paused')
        self.check()
        self.assertFalse(self.call('List')['rows'])
        self.assertEqual(self.panel()['groups'][0]['mode'],'paused')
        self.save(query='视觉')
        self.check()
        self.assertFalse(self.call('List')['rows'])
        with lib.writing():feeds.track(self.folder,'Agent',feeds.tracking(self.folder))
        self.assertEqual(self.panel()['groups'][0]['mode'],'candidate')
        self.save()
        self.call('Rules',action='remove',folder=self.folder,seen=self.panel()['seen'])
        self.assertFalse(self.panel()['groups'])
        self.assertFalse(rules.permissions())

    def test_cross_folder_dedup_pending_and_no_undelete(self):
        self.save()
        self.call('Folder',path='另一目录')
        self.save(folder='另一目录')
        twice=PAPER.replace(b'</channel>',b'<item>'+PAPER.split(b'<item>')[1].split(b'</channel>')[0]+b'</channel>')
        self.check(twice)
        row,=self.call('List')['rows']
        self.assertEqual(shelf.paths(row),[self.folder,'另一目录'])
        self.check()
        self.assertEqual(lib.read(row['id'])['rev'],row['rev'])
        self.check(PAPER.replace(b'12345v2',b'12345v3').replace(b'retrieval',b'new'))
        changed=lib.read(row['id'])
        self.assertEqual((changed['version'],changed['pending'],len(changed['versions'])),(1,2,2))
        self.assertEqual(lib.version(changed)['body'],'retrieval')
        self.assertEqual(self.panel()['groups'][0]['last']['pending'],1)
        self.check(PAPER.replace(b'12345v2',b'12345v1'))
        self.assertEqual(lib.read(row['id']),changed)
        targets=[dict(id=row['id'],folder=self.folder,rev=changed['rev'])]
        self.call('Delete',targets=targets,token=self.call('DeletePlan',targets=targets)['token'])
        self.check()
        self.assertEqual(shelf.paths(lib.read(row['id'])),['另一目录'])
        self.update(lib.read(row['id']),state='已忽略')
        self.check(PAPER.replace(b'12345v2',b'12345v4'))
        self.assertEqual(len(lib.read(row['id'])['versions']),2)

    def test_implicit_folder_and_non_paper_same_url(self):
        self.call('Add',body='笔记',subject='实验 / 结果')
        self.save(folder='实验')
        normal=PAPER.replace(b'arxiv.org/abs/2412.12345v2',b'arxiv.org/news')
        self.check(normal)
        self.check(normal.replace(b'retrieval',b'changed'))
        self.check(normal.replace(b'retrieval',b'changed'))
        doc=next(r for r in self.call('List')['rows'] if r['subject']=='实验')
        row=lib.read(doc['id'])
        self.assertEqual((row['version'],row['pending'],len(row['versions'])),(1,2,2))

    def test_rename_move_preserve_identity_while_delete_restore_disarms(self):
        self.save()
        self.call('Folder',path='档案')
        for source,fields in [('AI',dict(name='课程')),('课程',dict(destination='档案'))]:
            req=dict(operation='rename' if 'name' in fields else 'move',targets=[dict(folder=source)])
            self.call('Organize',**req,token=self.call('OrganizePlan',**req)['token'],**fields)
        group,=self.panel()['groups']
        self.assertEqual((group['folder'],group['mode']),('档案 / 课程 / 记忆','auto'))
        self.check()
        self.assertEqual(self.call('List')['rows'][0]['subject'],group['folder'])
        targets=[dict(folder='档案')]
        self.call('Delete',targets=targets,token=self.call('DeletePlan',targets=targets)['token'])
        self.assertFalse(self.panel()['groups'])
        self.assertFalse(rules.permissions())
        self.call('Restore',**self.call('Trash')[0])
        self.assertEqual(self.panel()['groups'][0]['mode'],'candidate')

    def test_restore_never_authorizes_publication(self):
        self.save()
        archive=Path(desk.backup()['path'])
        with zipfile.ZipFile(archive) as z:self.assertNotIn('review/knowledge/rules.json',z.namelist())
        restored=restore_backup.restore(archive,desk.DATA/'restored')
        with patch.object(desk,'DATA',restored):
            self.assertFalse(self.call('Enter')['enabled'])
            self.check()
            self.assertEqual(self.panel()['groups'][0]['mode'],'candidate')
            self.assertFalse(self.call('List')['rows'])

    def test_source_change_and_exclusions(self):
        self.save()
        self.call('Configure',config=dict(self.cfg,hours=6),enabled=False)
        self.assertEqual(self.panel()['groups'][0]['mode'],'auto')
        self.call('Configure',config=dict(self.cfg,exclude='AGENT'),enabled=False)
        self.assertEqual(self.panel()['groups'][0]['mode'],'candidate')
        self.save()
        self.check()
        self.assertFalse(self.call('List')['rows'])
        self.call('Configure',config=dict(self.cfg,feeds=['arXiv · 机器人']),enabled=False)
        self.assertEqual(self.panel()['groups'][0]['mode'],'candidate')

    def test_changed_while_network_in_flight(self):
        self.save()
        started,release=threading.Event(),threading.Event()
        def download(_):
            started.set()
            release.wait(2)
            return PAPER
        with patch('news_sources.download',side_effect=download):
            self.call('Rules',action='check')
            try:
                self.assertTrue(started.wait(1))
                self.save('paused')
                self.save()  # A new approval of the same words is for the next check.
            finally:release.set()
            for _ in range(200):
                if not self.call('Status')['running']:break
                time.sleep(.01)
        self.assertFalse(self.call('List')['rows'])
        self.check()
        self.assertEqual(len(self.call('List')['rows']),1)

    def test_guarded_and_unreadable_entries_do_not_block_next(self):
        self.save()
        rows=[dict(watched=[self.folder],url=url,title='Memory',author='demo',body='摘要',coverage='摘要')
              for url in ('https://example.org/a?accessToken=demo','https://example.org/b')]
        with lib.writing():
            _,before=rules.snapshot(feeds.config())
            report,=rules.apply(rows,before,before).values()
        self.assertEqual((report['failed'],report['created']),(1,1))
        self.assertNotIn('accessToken',str(report))

    def test_scheduled_check_respects_local_authorization(self):
        self.save()
        with lib.writing():lib.write(lib.base()/'clock.json',dict(enabled=True))
        with patch('news_sources.download',return_value=PAPER),patch('knowledge_digest.run'):
            feeds.start(wait=True)
        self.assertEqual(len(self.call('List')['rows']),1)
        self.assertTrue(self.panel()['enabled'])

    def test_extra_public_check_preserves_scheduler_and_skips_ai(self):
        self.save()
        due=time.time()+3600
        with lib.writing():lib.write(lib.base()/'clock.json',dict(enabled=True,due=due,tries=1))
        with patch('news_sources.download',return_value=PAPER),patch('knowledge_digest.run') as model:
            feeds.start(True,wait=True,public_only=True)
            model.assert_not_called()
        state=feeds.load('clock.json',{})
        self.assertEqual((state['enabled'],state['due'],state['tries']),(True,due,1))
        self.assertEqual(len(self.call('List')['rows']),1)

    def test_auto_and_manual_targets_share_source_without_losing_candidates(self):
        self.save()
        for folder in ('备选','待研读'):
            self.call('Folder',path=folder)
            self.save('candidate',folder=folder)
        self.check()
        self.check()  # A duplicate cached candidate cannot bring back the auto target.
        self.assertEqual(self.call('Status')['counts'],{'备选':1,'待研读':1})
        entry,=self.call('Inbox')
        item=self.call('Accept',key=entry['key'],previewId=entry['previewId'],subject='备选')
        self.assertEqual(shelf.paths(item),[self.folder,'备选'])
        self.assertEqual(self.call('Inbox')[0]['watched'],['待研读'])
        targets=[dict(id=item['id'],rev=item['rev'],folder='备选')]
        self.call('Delete',targets=targets,token=self.call('DeletePlan',targets=targets)['token'])
        self.check()
        self.assertEqual(self.call('Status')['counts'],{'待研读':1})
        with self.assertRaisesRegex(ValueError,'已移除'):
            self.call('Accept',key=entry['key'],previewId=entry['previewId'],subject='备选')
        item=self.call('Accept',key=entry['key'],previewId=entry['previewId'],subject='待研读')
        self.assertEqual(shelf.paths(item),[self.folder,'待研读'])
        self.assertEqual(len(item['versions']),1)
        self.assertFalse(self.call('Inbox'))

    def test_candidate_correction_requires_a_fresh_preview(self):
        self.save('candidate')
        self.check()
        old,=self.call('Inbox')
        self.check(PAPER.replace(b'retrieval',b'corrected abstract'))
        new,=self.call('Inbox')
        self.assertEqual(old['key'],new['key'])
        self.assertNotEqual(old['previewId'],new['previewId'])
        for stale in [None,old['previewId']]:
            with self.assertRaisesRegex(ValueError,'候选内容已变化'):
                self.call('Accept',key=old['key'],previewId=stale,subject=self.folder)
        self.assertFalse(self.call('List')['rows'])
        self.assertEqual(self.call('Inbox'),[new])
        saved=self.call('Accept',key=new['key'],previewId=new['previewId'],subject=self.folder)
        self.assertEqual(lib.version(saved)['body'],'corrected abstract')
        self.assertFalse(self.call('Inbox'))

    def test_matching_existing_edition_links_without_replacing_pending_text(self):
        self.save('candidate')
        url='https://arxiv.org/abs/2412.12345'
        self.call('Add',subject='原文',body='原文一',url=url+'v1')
        old=self.call('Add',subject='原文',body='手工核对中的原文二',url=url+'v2')
        self.check()
        entry,=self.call('Inbox')
        saved=self.call('Accept',key=entry['key'],previewId=entry['previewId'],subject=self.folder)
        self.assertEqual((saved['version'],saved['pending'],saved['versions']),(1,2,old['versions']))
        self.assertEqual(shelf.paths(saved),['原文',self.folder])
        self.assertFalse(self.call('Inbox'))

    def test_catalog_and_custom_source_reorder_preserve_local_consent(self):
        cfg=dict(feeds.DEFAULT,custom=['https://example.org/b','https://example.org/a'])
        self.call('Configure',config=cfg,enabled=False)
        self.save()
        before=self.call('Status')['config']
        form=[name for name in feeds.CATALOG if name in before['feeds']]
        self.assertNotEqual(form,before['feeds'])
        submitted=dict(before,feeds=form,custom=list(reversed(before['custom'])))
        self.call('Configure',config=submitted,seenConfig=before,enabled=False)
        self.assertEqual(self.panel()['groups'][0]['mode'],'auto')
        self.assertEqual(self.call('Status')['config'],before)
        self.call('Configure',config=dict(submitted,custom=submitted['custom'][:1]),enabled=False)
        self.assertEqual(self.panel()['groups'][0]['mode'],'candidate')

    def test_brief_acceptance_keeps_other_watching_folders(self):
        from test_knowledge_daily import sample, TODAY, OK
        data=dict(sample('World model for robots',1),watched=['世界模型',self.folder])
        with lib.writing(),patch('knowledge.now',return_value=TODAY+'T09:00:00+08:00'):
            feeds.daily.publish([data],OK,feeds.daily.DEFAULTS)
            feeds.queue([data])
        item,=self.call('Inbox')
        self.call('BriefProcess',day=TODAY,key=item['key'],mode='save',subjects=['世界模型'])
        self.assertEqual(self.call('Inbox')[0]['watched'],[self.folder])

    def test_new_edition_still_reaches_the_folder_that_has_the_old_one(self):
        self.save('candidate')
        old=self.call('Add',subject=self.folder,body='已读原文',url='https://arxiv.org/abs/2412.12345v1')
        self.check()
        entry,=self.call('Inbox')
        self.assertEqual(entry['watched'],[self.folder])
        item=self.call('Accept',key=entry['key'],previewId=entry['previewId'],subject=self.folder)
        self.assertEqual((item['id'],item['version'],item['pending']),(old['id'],1,2))
        self.assertEqual(lib.version(item)['body'],'已读原文')
        self.assertFalse(self.call('Inbox'))
