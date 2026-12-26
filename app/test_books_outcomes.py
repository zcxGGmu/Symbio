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
