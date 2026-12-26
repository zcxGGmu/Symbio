"""R10 local-only outcomes, answer masking, history and restore."""
from datetime import date, timedelta
import json
from unittest.mock import patch

import desk
from ai_mock import mock_text
from books import archive as arc
from test_books_archive import Fixture
from test_books_epub import b64, package


class Outcomes(Fixture):
    def setUp(self):
        super().setUp()
        self.today = date.today().isoformat()
        item = self.add('昨日的潮水留在石阶上。\n其他材料不公开。', format='txt', title='泄题的书名')
        self.key = dict(book=item['book'], version=item['version'])
        self.opened = self.call('bookOpen', **self.key, chapter='c1')
        a = self.opened['paragraphs'][0]['anchor']
        self.data_in = dict(self.key, editionRev=1, question='如何判断？', anchors=[dict(a,start=3)],
                            mapId='', judgment='上次判断', pending='待核说明', due=self.today)

    def start(self):
        r = self.call('bookOutcomeSave', **self.data_in)
        return dict(self.key, editionRev=1, id=r['id'], rev=r['rev'])

    def test_blind_recall_append_and_restore(self):
        with mock_text('') as send:
            key = self.start()
            self.assertEqual(self.call('bookLibrary')['dueCount'], 1)
            blind = self.call('bookRecallOpen', **key)
            self.assertEqual(blind, dict(id=key['id'],rev=1,question='如何判断？'))
            with self.assertRaises(ValueError):
                self.call('bookRecallReveal', **key, answer='  ')
            r = self.call('bookRecallReveal', **key, answer='我的答案')
            self.assertEqual(r['paragraphs'][0]['text'], '潮水留在石阶上。')
            self.assertEqual(r['history'][0]['judgment'], '上次判断')
            self.assertEqual(self.call('bookOutcomeOpen', **key)['rev'], 1)
            recall = dict(answer='我的答案', judgment='改写判断', pending='', due='')
            self.call('bookRecallSave', **key, **recall)
            with self.assertRaises(ValueError):
                self.call('bookRecallSave', **key, **recall)
            key['rev'] = 2
            edit = self.call('bookOutcomeEdit', **key, judgment='新判断', pending='再验证', due=self.today)
            self.assertEqual([e['kind'] for e in edit['history']], ['start','recall','edit'])
            self.assertEqual(edit['history'][1]['answer'], recall['answer'])
            key['rev'] = 3
            counts = self.restore(self.zipread(self.snap()))
            self.assertEqual((counts['outcomes'], counts['entries'], counts['recalls'],counts['plans']), (1,3,1,1))
            with patch.object(desk,'DATA',self.out):
                self.assertEqual(self.call('bookOutcomeOpen', **key), edit)
                self.assertEqual(self.call('bookRecallOpen', **key)['question'],blind['question'])
            send.assert_not_called()

    def test_plan_cancel_archive_delete_and_zones(self):
        key = self.start()
        self.assertEqual(self.call('bookOutcomes', practice=True)['items'], [])
        with self.assertRaises(ValueError):
            self.call('bookOutcomeOpen', **key, practice=True)
        later = (date.today()+timedelta(days=3)).isoformat()
        plan = self.call('bookRecallPlan', **key, due=later)
        self.assertEqual((plan['count'], plan['due'], self.call('bookLibrary')['dueCount']), (1,later,0))
        key['rev'] = 2
        self.call('bookRecallPlan', **key, due='')
        self.call('bookArchive', **self.key, archived=True, rev=1)
        with self.assertRaises(ValueError):
            self.call('bookRecallOpen', **dict(key,rev=3,editionRev=2))
        preview = self.call('bookDeletePreview', **self.key, rev=2)
        self.assertEqual(preview['impact']['outcomes'],1)
        self.call('bookDelete', **self.key, rev=2, confirmation=preview['confirmation'])
        self.assertEqual(self.call('bookOutcomes')['items'], [])

    def test_invalid_input_rolls_back_and_history_is_validated(self):
        for fields in [dict(anchors=[]),dict(mapId='bad'),dict(editionRev=True),dict(judgment=' '),
                       dict(due='2000-12-12'),dict(due='2099-02-29'),dict(history=[]),
                       dict(anchors=[dict(self.data_in['anchors'][0], start=-1)])]:
            with self.assertRaises(ValueError):
                self.call('bookOutcomeSave', **dict(self.data_in, **fields))
        self.assertEqual(json.loads(self.snap()[arc.INDEX])['schema'], 1)
        key = self.start()
        members = self.snap()
        for update in [lambda p:p['anchors'][0].update(end=9999), lambda p:p['history'][0].update(kind='recall'),
                       lambda p:p['history'][0].update(ticket='secret'),lambda p:p.update(history=[])]:
            meta = json.loads(members[arc.INDEX])
            update(meta['outcomes'][0]['payload'])
            with self.assertRaises(ValueError):
                self.restore(dict(members, **{arc.INDEX:arc._encode(meta)}))
        self.call('bookOutcomeRemove', **key)
        self.assertEqual(json.loads(self.snap()[arc.INDEX])['schema'], 1)

    def test_epub_evidence_keeps_two_chapters(self):
        item = self.add(b64(package()),format='epub')
        key = dict(book=item['book'],version=item['version'])
        anchors = [self.call('bookOpen', **key, chapter=c)['paragraphs'][1]['anchor'] for c in ('c1','c2')]
        data = dict(self.data_in, **key, anchors=anchors)
        result = self.call('bookOutcomeSave', **data)
        self.assertEqual([p['text'] for p in result['paragraphs']], ['石阶上有水痕。','石阶已经干了。'])
        self.assertEqual(self.restore(self.snap())['outcomes'],1)
        with self.assertRaises(ValueError):
            self.call('bookOutcomeSave', **dict(data,anchors=anchors[::-1]))

    feedback = dict(aligned='留意到了石阶的水痕',limit='仍缺测量时间',ask='下一次何时测量？',
                    refs=[dict(source='s1', quote='石阶上')])

    def test_opt_in_exact_feedback_then_save_restore(self):
        key = self.start()
        args = dict(key, answer='石阶记下了潮水。')
        with mock_text(json.dumps(self.feedback)) as send:
            preview = self.call('bookRecallPreview', **args)
            send.assert_not_called()
            prompt = preview['prompt']
            self.assertIn(args['answer'],prompt)
            self.assertIn('潮水留在石阶上。',prompt)
            for hidden in ['昨日的','书名','上次判断','待核说明','其他材料','version']:
                self.assertNotIn(hidden,prompt)
            response = self.call('bookRecallGenerate', **args, ticket=preview['ticket'])
            send.assert_called_once()
            self.assertEqual(response['review'],dict(self.feedback,demo=True))
            with self.assertRaises(ValueError):
                self.call('bookRecallGenerate', **args, ticket=preview['ticket'])
        save = dict(args, reviewKey=response['reviewKey'], judgment='再测',pending='测量时间',due='')
        for change in [dict(answer='另一回答'),dict(reviewKey='wrong'),dict(review=self.feedback)]:
            with self.assertRaises(ValueError):
                self.call('bookRecallSave', **dict(save, **change))
        result = self.call('bookRecallSave', **save)
        self.assertEqual(result['history'][-1]['review'],response['review'])
        members = self.snap()
        self.assertNotIn(response['reviewKey'].encode(), members[arc.INDEX])
        self.assertEqual(self.restore(members)['recalls'], 1)
        meta = json.loads(members[arc.INDEX])
        meta['outcomes'][0]['payload']['history'][1]['review']['refs'][0]['quote'] = '原文没有的句子'
        with self.assertRaises(ValueError):
            arc._validated(dict(members, **{arc.INDEX:arc._encode(meta)}),False)

    def test_reject_changed_answer_fake_quote_and_concurrent_edit(self):
        key = self.start()
        data = dict(key,answer='潮位在上升')
        with mock_text(json.dumps(dict(self.feedback,refs=[dict(source='s1',quote='其他材料')]))) as send:
            ticket = self.call('bookRecallPreview', **data)['ticket']
            with self.assertRaises(ValueError):
                self.call('bookRecallGenerate', **dict(data,answer='改了'),ticket=ticket)
            send.assert_not_called()
            ticket = self.call('bookRecallPreview', **data)['ticket']
            with self.assertRaisesRegex(ValueError,'依据'):
                self.call('bookRecallGenerate', **data,ticket=ticket)
            def change(*args):
                self.call('bookOutcomeEdit', **key,judgment='新判断',pending='',due='')
                return json.dumps(self.feedback)
            send.side_effect = change
            ticket = self.call('bookRecallPreview', **data)['ticket']
            with self.assertRaisesRegex(ValueError,'已变'):
                self.call('bookRecallGenerate', **data,ticket=ticket)
        self.assertFalse(any('review' in h for h in self.call('bookOutcomeOpen', **dict(key,rev=2))['history']))

    def test_markdown_exact_version_safe_copy_and_reviewed_scope(self):
        key = self.start()
        self.call('bookOutcomeEdit', **key, judgment='新判断\n![图](file:///x)<script>',pending='',due='')
        args = dict(key,rev=2,entry=1,all=False,includeAI=False)
        p = self.call('bookOutcomeMarkdown', **args)
        self.assertFalse((self.data/'书籍'/'研读导出').exists())
        for part in ('上次判断','第 1 版','潮水留在石阶上。','仍待核对',key['version'],'纯文本'):
            self.assertIn(part,p['markdown'])
        self.assertNotIn('新判断',p['markdown'])
        self.assertNotIn('其他材料',p['markdown'])
        for change in (dict(all=True),dict(entry=2),dict(includeAI=True),dict(path='../private')):
            with self.assertRaises(ValueError):
                self.call('bookOutcomeExport', **dict(args,**change),confirmation=p['confirmation'])
        args['all'] = True
        preview = self.call('bookOutcomeMarkdown', **args)
        self.assertIn('第 2 版', preview['markdown'])
        self.assertNotIn('<script>',preview['markdown'])
        self.assertNotIn('![图]',preview['markdown'])
        before = self.snap()
        for _ in range(2):
            r = self.call('bookOutcomeExport', **args,confirmation=preview['confirmation'])
            file = self.data/'书籍'/'研读导出'/r['name']
            self.assertEqual(str(file),r['path'])
            self.assertEqual(file.read_text(),preview['markdown'])
        self.assertEqual(len(list(file.parent.iterdir())),2)
        self.assertEqual(before,self.snap())

    def test_retelling_and_symlink_guard(self):
        item = self.add('只是转述', format='retelling')
        key = dict(book=item['book'], version=item['version'])
        a = self.call('bookOpen',**key,chapter='c1')['paragraphs'][0]['anchor']
        result = self.call('bookOutcomeSave', **dict(self.data_in,**key,anchors=[a]))
        key.update(id=result['id'],rev=1,editionRev=1)
        with self.assertRaises(ValueError):
            self.call('bookRecallPreview', **key,answer='我的原答')
        args = dict(key,entry=1,all=True,includeAI=True)
        p = self.call('bookOutcomeMarkdown', **args)
        self.assertIn('读者转述 · 待核',p['markdown'])
        self.assertNotIn('> 只是转述',p['markdown'])
        (self.data/'书籍'/'研读导出').symlink_to(self.out, target_is_directory=True)
        with self.assertRaises(ValueError):
            self.call('bookOutcomeExport',**args,confirmation=p['confirmation'])
        self.assertFalse(list(self.out.iterdir()))

    def test_linked_map_uses_checked_sources_and_marks_removed_link(self):
        scope = dict(self.key, chapter='c1', revision=self.opened['revision'],scope=['p1'])
        guide = dict(schema=1,view='map',nodes=[dict(id='n1',kind='observation',text='石阶水痕',
                     detail='潮水留痕',ask='如何验证？',refs=[dict(source='s1',quote='石阶上')])],edges=[],missing=[])
        with mock_text(json.dumps(guide)):
            p = self.call('bookGuidePreview', **scope,question='如何判断？',anchors=self.data_in['anchors'])
            g = self.call('bookGuideGenerate', **scope,ticket=p['ticket'],snapshot=p['snapshot'])
            m = self.call('bookRecordSave',**scope,saveKey=g['saveKey'],doubts=['n1'])['item']
        with self.assertRaises(ValueError):
            self.call('bookOutcomeSave',**dict(self.data_in,mapId=m['id'],anchors=[self.opened['paragraphs'][1]['anchor']]))
        r = self.call('bookOutcomeSave',**dict(self.data_in,mapId=m['id']))
        key = dict(self.key,editionRev=1,id=r['id'],rev=1,entry=1,all=False,includeAI=True)
        p = self.call('bookOutcomeMarkdown',**key)
        self.assertIn('石阶水痕 · 存疑',p['markdown'])
        self.assertNotIn('石阶水痕',self.call('bookOutcomeMarkdown', **dict(key,includeAI=False))['markdown'])
        self.assertEqual(self.restore(self.snap())['maps'],1)
        self.call('bookRecordRemove',**scope,id=m['id'])
        self.assertIn('原地图已移除', self.call('bookOutcomeMarkdown',**key)['markdown'])
        with self.assertRaises(ValueError):
            self.call('bookOutcomeExport',**key,confirmation=p['confirmation'])
