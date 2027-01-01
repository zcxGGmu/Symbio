"""No live providers or personal storage. Run from app with unittest."""
from pathlib import Path
import tempfile
import unittest
import threading
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import desk
import firefly_team as team


class Teams(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        for obj, key, value in [(desk, 'DATA', self.root/'records'), (desk.engine, 'STORAGE', self.root)]:
            patcher = patch.object(obj, key, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.spec = dict(goal='研究海岸生态，整理报告，并准备视频选题', keyword='潮位', notes='核对观测日期。')

    def call(self, op, **data):
        return desk.action(dict({'practice':True, 'op':op}, **data))

    def create(self, **options):
        p = self.call('teamPlan', spec={**self.spec, **options})
        return self.call('teamCreate', spec=p['spec'], signature=p['signature'], confirmed=True)

    def test_no_implicit_access_and_confirmation_bound_to_zone_and_scope(self):
        p = self.call('teamPlan', spec=self.spec)
        self.assertFalse(self.root.joinpath('records').exists())
        self.assertEqual(p['spec']['sources'], [])
        self.assertEqual(p['spec']['outputs'], ['report','video'])
        self.assertEqual(p['roles'][-2]['needs'], ['report','video'])
        for bad in [dict(practice=False),dict(confirmed=False),dict(spec=dict(self.spec, sources=['reading']))]:
            with self.assertRaises(ValueError):
                self.call('teamCreate', **dict(dict(spec=self.spec, signature=p['signature'], confirmed=True), **bad))
        self.assertEqual(self.call('teamList')['runs'], [])
        for values in [dict(sources=['tasks']),dict(sources=['fake']),dict(outputs=[]),dict(outputs=['video']*2)]:
            with self.assertRaises(ValueError):
                self.create(**values)

    def control(self, run, command, **kw):
        return self.call('teamControl', id=run['id'], rev=run['rev'], command=command, **kw)

    def refresh(self, run):
        return self.call('teamOpen', id=run['id'])

    def step(self, run, key):
        return self.call('teamStep', id=run['id'], wave=run['wave'], key=key)

    def finish(self, run):
        for _ in range(15):
            run = self.refresh(run)
            if run['phase']!='running':
                return run
            for k,s in run['steps'].items():
                if s['ready']:
                    self.step(run,k)
        self.fail('Dependency queue did not settle')

    def test_parallel_reads_converge_once_and_acceptance_checks_each_source(self):
        self.call('knowledgeAdd', scene='review', title='潮位变化', body='第一份潮位记录')
        task = self.call('save', scene='review', title='潮位复核', state='进行中',
                         fields=['','','',''], step=desk.SCENES['review']['steps'][0])
        run = self.control(self.create(sources=['knowledge','reading','tasks'], scenes=['review']), 'start')
        with self.assertRaises(ValueError):
            self.step(run,'analysis')
        gate = threading.Barrier(4)
        execute = team.roles.execute
        def together(key, ctx):
            gate.wait(timeout=4)
            return execute(key,ctx)
        with patch.object(team.roles,'execute',side_effect=together), ThreadPoolExecutor(4) as pool:
            results = list(pool.map(lambda key:self.step(run,key),['brief','knowledge','reading','tasks']))
        self.assertEqual(max(r['done'] for r in results),4)
        with self.assertRaises(ValueError):
            self.step(run,'brief')
        run = self.finish(run)
        self.assertEqual(run['phase'],'review')
        self.assertIn('[K1]',run['steps']['report']['text'])
        self.assertIn('[T1]',run['steps']['video']['text'])
        self.assertTrue(run['steps']['verify']['issues'])
        with self.assertRaises(ValueError):
            self.control(run,'accept')
        desk.action(dict(task, op='save', practice=True, title='潮位补录'))
        self.assertNotIn('第一份潮位记录', str(self.refresh(run)))
        with self.assertRaises(ValueError):
            self.control(run,'accept',confirmed=True)
        run = self.finish(self.control(run,'restart',confirmed=True))
        run = self.control(run,'accept',confirmed=True)
        self.assertEqual(run['phase'],'accepted')
        with self.assertRaises(ValueError):
            self.control(run,'restart',confirmed=True)

    def test_reader_quotes_only_the_personal_thought_and_rechecks_its_version(self):
        book = dict(scene='read',title='海岸指南',author='季青',edition='初版',format='md',
                    synthetic=True,text='# 潮线\n故事里的海岸。')
        confirmation = self.call('bookImportPreview',**book)['confirmation']
        item = self.call('bookImport',**book,confirmation=confirmation)['item']
        addr = dict(scene='read',book=item['book'],version=item['version'],chapter='c1')
        opened = self.call('bookOpen',**addr)
        fields = dict(addr,editionRev=item['rev'],revision=opened['revision'],kind='highlight',
                      anchors=[opened['paragraphs'][-1]['anchor']])
        mark = self.call('bookMarkSave',**fields,rev=0,thought='潮位变化能解释观测结果吗？')['mark']
        run = self.finish(self.control(self.create(sources=['reading']),'start'))
        self.assertEqual(run['phase'],'review')
        self.assertNotIn('故事里的海岸',str(run))
        self.assertIn('[R1]',run['steps']['merge']['text'])
        self.assertEqual(run['steps']['reading']['cards'][0]['ref']['id'],mark['id'])
        self.call('bookMarkSave',**fields,id=mark['id'],rev=mark['rev'],thought='潮位记录需要补全。')
        stale = self.refresh(run)
        self.assertTrue(stale['stale'])
        self.assertNotIn('能解释观测结果吗',str(stale))
        with self.assertRaises(ValueError):
            self.control(run,'accept',confirmed=True)

    def test_even_valid_inherited_grants_are_outside_the_independent_task_scope(self):
        from unittest.mock import Mock
        record = dict(id='a'*16, rev=1, scene='review', at='2027-01-01', state='进行中',
                      step='梳理', title='潮位内部记录', grants=['b'*16])
        journal = Mock(tasks={record['id']:record})
        journal.problem.return_value = None
        with patch.object(desk,'journal',return_value=journal):
            run = self.finish(self.control(self.create(sources=['tasks'],scenes=['review']),'start'))
            self.assertNotIn(record['title'],str(run))
            self.assertEqual(run['steps']['tasks']['cards'],[])
            journal.problem.assert_not_called()

    def test_video_keeps_each_source_and_analysis_without_misreading_document_codes(self):
        for i in range(4):
            self.call('knowledgeAdd',scene='review',title=f'潮位样本 {i}',body=f'第 {i} 天。参见 [ISO9001] 与 [A1]。')
        self.call('save',scene='review',title='潮位复查',state='进行中',fields=['','','',''],
                  step=desk.SCENES['review']['steps'][0])
        run = self.finish(self.control(self.create(sources=['knowledge','tasks'],scenes=['review'],
                                                   outputs=['video','actions']),'start'))
        self.assertEqual(run['phase'],'review')
        self.assertIn('[T1]',run['steps']['video']['text'])
        self.assertIn('[K4]',run['steps']['merge']['text'])
        self.assertIn(run['steps']['analysis']['text'],run['steps']['merge']['text'])

    def test_late_callback_after_pause_or_cancel_is_ignored(self):
        for cmd in ('pause','cancel'):
            run = self.control(self.create(), 'start')
            started, finish = threading.Event(), threading.Event()
            def held(*_):
                started.set()
                finish.wait(3)
                return dict(text='不可见结果')
            with patch.object(team.roles,'execute',side_effect=held), ThreadPoolExecutor(1) as pool:
                work = pool.submit(self.step, run,'brief')
                self.assertTrue(started.wait(2))
                run = self.control(self.refresh(run),cmd,confirmed=True)
                finish.set()
                self.assertTrue(work.result()['discarded'])
            self.assertNotIn('不可见结果', str(self.refresh(run)))
            if cmd=='pause':
                self.assertEqual(self.finish(self.control(run,'start'))['phase'],'review')

    def test_retry_only_resets_dependent_nodes(self):
        run = self.control(self.create(),'start')
        self.step(run,'brief')
        self.step(run,'analysis')
        self.step(run,'video')
        with patch.object(team.roles,'execute',side_effect=OSError):
            self.step(run,'report')
        failed = self.refresh(run)
        self.assertEqual(failed['steps']['report']['status'],'failed')
        with self.assertRaises(ValueError):
            self.control(failed,'retry',key='video')
        self.assertEqual(self.refresh(run)['phase'],'failed')
        run = self.finish(self.control(failed,'retry',key='report'))
        self.assertEqual(run['steps']['video']['attempts'],1)
        self.assertEqual(run['steps']['report']['attempts'],2)
        run = self.finish(self.control(run,'retry',key='analysis'))
        self.assertEqual(run['steps']['brief']['attempts'],1)
        self.assertEqual(run['steps']['video']['attempts'],2)

    def model_setup(self):
        from ai_providers import codex
        import os
        cli = self.root/'synthetic-cli'
        cli.touch()
        for p in [patch.object(desk.engine,'_tickets',{}),patch.dict(os.environ,CODEX_HOME=str(self.root)),
                  patch.object(codex,'executable',return_value=cli),
                  patch.object(codex.CodexBackend,'complete',autospec=True,return_value='待验证的合成分析')]:
            mock = p.start()
            self.addCleanup(p.stop)
        run = self.control(self.create(models=['analysis']),'start')
        self.step(run,'brief')
        run = self.refresh(run)
        args = dict(id=run['id'],rev=run['rev'],wave=run['wave'],key='analysis',
                    backend='codex',model=codex.MODELS[0],effort='medium')
        preview = self.call('teamPreview',**args)
        self.assertIn(self.spec['notes'],preview['prompt'])
        return run, args, preview['ticket'], mock

    def test_no_model_without_exact_preview_and_invalid_markers_rejected(self):
        run,args,ticket,mock = self.model_setup()
        with self.assertRaises(ValueError):
            self.call('teamStep',**args)
        mock.assert_not_called()
        mock.return_value = '伪造的出处 [K7]'
        self.call('teamStep',**args,confirmed=True,ticket=ticket)
        failed = self.refresh(run)
        self.assertEqual(failed['phase'],'failed')
        self.assertNotIn('伪造的出处',str(failed))
        run = self.control(failed,'retry',key='analysis')
        args.update(rev=run['rev'],wave=run['wave'])
        self.call('teamStep',**args,confirmed=True,ticket=ticket)
        self.assertEqual(mock.call_count,1)
        run = self.control(self.refresh(run),'retry',key='analysis')
        args.update(rev=run['rev'],wave=run['wave'])
        mock.return_value='新的合成分析'
        fresh = self.call('teamPreview',**args)
        self.call('teamStep',**args,confirmed=True,ticket=fresh['ticket'])
        result = self.finish(run)
        self.assertIn('新的合成分析',result['steps']['merge']['text'])
        self.assertNotIn(fresh['ticket'],str(result))
        self.assertEqual(mock.call_count,2)

    def test_cancellation_reaches_provider_and_drops_response(self):
        run,args,ticket,mock = self.model_setup()
        started = threading.Event()
        def blocked(backend,*a,**kw):
            started.set()
            self.assertTrue(backend.cancel.wait(4))
            return '取消后才返回'
        mock.side_effect=blocked
        with ThreadPoolExecutor(1) as pool:
            work=pool.submit(self.call,'teamStep',**args,confirmed=True,ticket=ticket)
            self.assertTrue(started.wait(2))
            self.control(self.refresh(run),'pause')
            self.assertTrue(work.result()['discarded'])
        self.assertNotIn('取消后才返回',str(self.refresh(run)))

    def test_export_rechecks_acceptance_scope_version_and_existing_files(self):
        task = self.call('save',scene='review',title='潮位复查',state='进行中',fields=['','','',''],
                         step=desk.SCENES['review']['steps'][0])
        run = self.finish(self.control(self.create(sources=['tasks'],scenes=['review']),'start'))
        args = dict(id=run['id'],rev=run['rev'],confirmed=True)
        with self.assertRaises(ValueError):
            self.call('teamExport',**args)
        run = self.control(run,'accept',confirmed=True)
        args.update(rev=run['rev'])
        for invalid in [dict(confirmed=False),dict(practice=False),dict(rev=run['rev']-1)]:
            with self.assertRaises(ValueError):
                self.call('teamExport',**{**args,**invalid})
        path = Path(self.call('teamExport',**args)['path'])
        self.assertEqual(path.parent,desk.DATA/'练习区'/'导出'/'team')
        data = path.read_text(encoding='utf-8')
        for part in ('本人验收通过','[T1]',task['id'],'来源索引',run['id']):
            self.assertIn(part,data)
        self.assertEqual(self.call('teamExport',**args)['path'],str(path))
        path.write_text('用户批注',encoding='utf-8')
        with self.assertRaises(ValueError):
            self.call('teamExport',**args)
        self.assertEqual(path.read_text(encoding='utf-8'),'用户批注')
        path.unlink()
        path.symlink_to(self.root/'outside')
        with self.assertRaises(ValueError):
            self.call('teamExport',**args)
        path.unlink()
        desk.action(dict(task,op='save',practice=True,title='内容已变化'))
        with self.assertRaises(ValueError):
            self.call('teamExport',**args)
        self.assertFalse(path.exists())

    def test_versioned_plan_and_restore(self):
        from restore_backup import restore
        run = self.create(sources=['knowledge','tasks'], scenes=['read'])
        self.assertEqual(self.call('teamList', practice=False)['runs'], [])
        with self.assertRaises(ValueError):
            self.call('teamOpen', id=run['id'], practice=False)
        p = self.call('teamPlan', spec=dict(self.spec, goal='制定行动计划'))
        args = dict(id=run['id'], rev=1, spec=p['spec'], signature=p['signature'], confirmed=True)
        changed = self.call('teamRevise', **args)
        self.assertEqual(changed['rev'], 2)
        self.assertEqual(self.call('teamOpen', id=run['id']), changed)
        with self.assertRaises(ValueError):
            self.call('teamRevise', **args)
        file = self.root/'test.zip'
        with patch.object(desk.ZONE, 'practice', True):
            desk._write_backup(desk.DATA/'练习区', file)
        with self.assertRaises(ValueError):
            restore(file, self.root, practice=False)
        folder = restore(file, self.root, practice=True)
        self.assertTrue((folder/team.GROUP/run['id']/'000002.json').exists())
