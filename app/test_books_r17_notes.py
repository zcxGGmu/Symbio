"""Isolated R17 experiment. No external file access, provider, HTTP action or migration."""
import json
from unittest.mock import patch

import books
import desk
from ai_mock import mock_text
from books import library as lib
from test_books_archive import Fixture


def _decode(blob):
    lib._check(isinstance(blob, bytes) and 0 < len(blob) <= 32768)
    try:
        obj = json.loads(blob.decode('utf-8-sig'), object_pairs_hook=books._unique_fields)
    except RecursionError:
        raise ValueError('嵌套过深。') from None
    lib._check(isinstance(obj, dict) and set(obj) == {'fingerprint', 'notes'}
               and isinstance(obj['notes'], list) and 1 <= len(obj['notes']) <= 20)
    for note in obj['notes']:
        lib._check(isinstance(note, dict) and set(note) in ({'quote'}, {'quote','thought'}))
        q = note['quote']
        lib._check(isinstance(q, str) and len(q.strip()) >= 2 and len(q) <= 80
                   and q.isprintable() and q.strip() == q)
        lib._annotation(note, 'highlight')
    return obj


def review(key, blob):
    data = _decode(blob)
    with lib._database(key) as db:
        item, sections = lib._read(db, key['book'], key['version'])
        lib._check(item['fingerprint'] == data['fingerprint'] and item['format'] != 'retelling'
                   and type(key['editionRev']) is int and item['rev'] == key['editionRev'])
        current = lib._summary(db, item['version'])['marks']
    answers, seen = [], set()
    for note in data['notes']:
        quote = note['quote']
        if quote in seen:
            answers.append(dict(state='duplicate'))
            continue
        seen.add(quote)
        matches = []
        for section in sections:
            chapter = lib._chapter(item, section)
            for ordinal, (block, text) in enumerate(chapter.blocks, 1):
                start = text.find(quote)
                if start < 0:
                    continue
                matches.append(chapter.anchor(ordinal, block, start, start+len(quote)))
                # A second occurrence can overlap the first, e.g. two pairs in 哈哈哈.
                if text.find(quote, start+1) >= 0:
                    matches.append(None)
                if len(matches) > 1:
                    break
            if len(matches) > 1:
                break
        if len(matches) != 1:
            answers.append(dict(state='ambiguous' if matches else 'missing'))
            continue
        a = matches[0]
        overlaps = any(b['chapter'] == a['chapter'] and b['block'] == a['block']
                       and a['start'] < b['end'] and b['start'] < a['end']
                       for m in current if m['kind'] == 'highlight' for b in m['anchors'])
        answers.append(dict(state='conflict' if overlaps else 'unique', anchor=a, quote=quote))
    return answers


def confirm_one(key, original, selected, *, include_thought=False):
    """Recheck a process-local preview. Never trust positions in the import."""
    lib._check(type(include_thought) is bool and type(selected) is int)
    values = review(key, original)
    lib._check(0 <= selected < len(values) and values[selected]['state'] == 'unique')
    row = values[selected]
    a = row['anchor']
    source = dict(key, chapter=a['chapter'], revision=a['revision'])
    located = desk.action(dict(source, op='bookLocate', scope=[a['block']], anchor=a))
    lib._check(located['text'] == row['quote'])
    note = _decode(original)['notes'][selected]
    return desk.action(dict(source, op='bookMarkSave', rev=0, anchors=[a], kind='highlight',
                            thought=note.get('thought', '') if include_thought else ''))['mark']


class ExternalNotes(Fixture):
    def prepare(self):
        self.item = self.add('# 甲\n🌊渡口留下两道水痕。\n旧船靠岸。\n# 乙\n旧船靠岸。\n哈哈哈。\n石阶仍湿。')
        self.key = dict(book=self.item['book'], version=self.item['version'], editionRev=1,
                        scene='read', practice=False)
        self.notes = [dict(quote='两道水痕', thought='私人判断还要核实'), dict(quote='旧船靠岸'),
                      dict(quote='未写的话'), dict(quote='两道水痕'), dict(quote='哈哈'), dict(quote='石阶仍湿')]

    def payload(self, notes):
        return json.dumps(dict(fingerprint=self.item['fingerprint'], notes=notes),
                          ensure_ascii=False).encode()

    def test_preview_private_opt_in_delete_restore_and_ai_boundaries(self):
        self.prepare()
        blob = self.payload(self.notes)
        before = self.snap()
        rows = review(self.key, blob)
        self.assertEqual([r['state'] for r in rows],
                         ['unique','ambiguous','missing','duplicate','ambiguous','unique'])
        self.assertEqual(rows[0]['anchor']['start'], 5)
        self.assertNotIn('私人判断', str(rows))
        self.assertEqual(before, self.snap())
        for pos in (1, 2, 3, 4, -1, True):
            with self.assertRaises(ValueError):
                confirm_one(self.key, blob, pos)
        another = confirm_one(self.key, self.payload([dict(quote='石阶仍湿', thought='未选')]), 0)
        self.assertEqual(another['thought'], '')
        with patch.object(books, '_pending', {}), mock_text('') as send:
            saved = confirm_one(self.key, blob, 0, include_thought=True)
            a = saved['anchors'][0]
            self.assertEqual(saved['thought'], self.notes[0]['thought'])
            self.assertEqual(review(self.key, blob)[0]['state'], 'conflict')
            with self.assertRaises(ValueError):
                confirm_one(self.key, self.payload([dict(quote='水痕')]), 0)
            probe = dict(self.key, chapter='c1', revision=a['revision'])
            request = self.call('bookGuidePreview', **probe, scope=['p2'], anchors=[a], question='看到了什么？')
            self.assertNotIn('私人判断', request['prompt'])
            self.assertIn('两道水痕', request['prompt'])
            send.assert_not_called()
        snap = self.snap()
        self.call('bookMarkRemove', **probe, rev=1, id=saved['id'])
        self.assertEqual([r['state'] for r in review(self.key, blob)][::5], ['unique','conflict'])
        self.restore(self.zipread(snap))
        with patch.object(desk, 'DATA', self.out):
            self.assertEqual(review(self.key, blob)[0]['state'], 'conflict')
            book = self.call('bookOpen', **self.key, chapter='c1')
            self.assertIn(saved, book['marks'])

    def test_wrong_zone_edition_revision_retelling_and_unsafe_fields(self):
        self.prepare()
        blob = self.payload(self.notes)
        other = self.add('两道水痕', book=self.key['book'], edition='二')
        for change in (dict(version=other['version']), dict(practice=True), dict(editionRev=2)):
            with self.assertRaises(ValueError):
                confirm_one(dict(self.key, **change), blob, 0)
        before = self.snap()
        for bad in [b'{}', b'\xff', b' '*32769, b'{"x":1,"x":2}', self.payload(self.notes*4),
                    self.payload([dict(quote='两道水痕', path='/private')]),
                    self.payload([dict(quote='水痕', thought='x\0')]), self.payload([dict(quote=1)])]:
            with self.assertRaises(ValueError):
                review(self.key, bad)
        self.assertEqual(self.snap(), before)
        self.call('bookArchive', book=self.key['book'], version=self.key['version'], rev=1, archived=True)
        with self.assertRaises(ValueError):
            confirm_one(self.key, blob, 0)
        self.item = self.add('水痕', format='retelling')
        with self.assertRaises(ValueError):
            review(dict(self.key, book=self.item['book'], version=self.item['version']), self.payload(self.notes))
