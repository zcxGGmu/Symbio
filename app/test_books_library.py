"""R05. Isolated, synthetic books across both zones and the real reading dispatch."""
import json
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

import books
import desk
from ai_mock import mock_text


class Library(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        for guard in (patch.object(desk, 'DATA', Path(temp.name) / 'data'),
                      patch.object(books, '_pending', {})):
            guard.start()
            self.addCleanup(guard.stop)
        self.source = dict(title='潮汐观测簿', author='记录员', edition='第一稿', format='md',
                           text='\ufeff# 清晨\r\n🌒潮线e\u0301，潮线升高。\r\n# 夜间\n潮水退了。', synthetic=True)
        self.path = desk.DATA / '书籍' / 'library.sqlite3'

    def call(self, op, practice=False, **fields):
        return desk.action(dict(fields, op=op, scene='read', practice=practice))

    def add(self, **fields):
        data = {**self.source, **fields}
        preview = self.call('bookImportPreview', **data)
        return self.call('bookImport', **data, confirmation=preview['confirmation'])['item']

    def open(self, item, chapter='c1', **kw):
        return self.call('bookOpen', book=item['book'], version=item['version'], chapter=chapter, **kw)

    def scope(self, opened):
        return dict({k: opened[k] for k in ('book', 'version', 'chapter', 'revision')},
                    scope=[p['anchor']['block'] for p in opened['paragraphs']])

    def test_preview_digest_reopen_duplicate_and_zones(self):
        preview = self.call('bookImportPreview', **self.source)
        self.assertEqual(preview['item']['sectionCount'], 2)
        self.assertFalse(self.path.exists())
        for override in (dict(practice=True), dict(edition='新版'), dict(text='新文本')):
            with self.assertRaises(ValueError):
                self.call('bookImport', confirmation=preview['confirmation'], **{**self.source, **override})
        self.assertFalse(self.path.exists())
        first = self.add()
        other = self.add(practice=True)
        self.assertNotEqual(first['book'], other['book'])
        self.assertEqual(self.call('bookLibrary')['items'], [first])
        self.assertEqual(self.call('bookLibrary', practice=True)['items'], [other])
        with self.assertRaises(ValueError):
            self.open(first, practice=True)
        data = dict(self.source, text=self.source['text'][1:].replace('\r\n', '\n'), title='改名')
        self.assertEqual(self.call('bookImportPreview', **data), dict(duplicate=first))
        with sqlite3.connect(self.path) as db:
            self.assertEqual(db.execute('SELECT original FROM sources').fetchone()[0], self.source['text'].encode())
        opened = self.open(first)
        self.assertEqual(opened['contents'][1]['heading'], '夜间')
        hit = self.call('bookSearch', **self.scope(opened), question='潮线')['hits'][0]
        self.assertEqual(hit['anchor']['start'], 1)
        found = self.call('bookLocate', **self.scope(self.open(first)), anchor=hit['anchor'])
        self.assertEqual(found['text'], '潮线')
        self.assertNotIn('潮水退了', str(opened['paragraphs']))

    def test_rejects_unbounded_invalid_or_path_inputs_and_symlinks(self):
        for change in (dict(path='/tmp/file'), dict(synthetic=False), dict(title=' '),
                       dict(format='epub'), dict(text='\x00bad'), dict(text='   '),
                       dict(text='潮'*80000), dict(text='潮'*4001, format='excerpt'),
                       dict(page='1'), dict(book='../'), dict(text='\ud800')):
            with self.subTest(keys=list(change)), self.assertRaises(ValueError):
                self.call('bookImportPreview', **{**self.source, **change})
        self.assertFalse(desk.DATA.exists())
        desk.DATA.mkdir()
        self.path.parent.symlink_to(desk.DATA)
        with self.assertRaises(ValueError):
            self.add()

    def test_txt_sections_long_lines_and_verbatim_markdown(self):
        item = self.add(format='txt', text='第一章 海\n'+'海'*3301+'\n波\n'*55+'第二章 岸\n海岸')
        opened = self.open(item)
        self.assertEqual(len(opened['paragraphs']), 48)
        self.assertEqual([x['heading'] for x in opened['contents']], ['第一章 海', '第一章 海 · 2', '第二章 岸'])
        self.assertEqual(self.open(item, 'c3')['paragraphs'][1]['text'], '海岸')
        text = '<script>bad()</script> ![图](https://example.org/a.png) 钱箱'
        opened = self.open(self.add(text=text))
        self.assertEqual(opened['paragraphs'][0]['text'], text)
        self.assertEqual(self.call('bookSearch', **self.scope(opened), question='现金')['total'], 0)

    def test_migration_never_replaces_old_sources_or_guesses(self):
        old = self.add()
        opened = self.open(old)
        row = opened['paragraphs'][1]
        base = dict(self.scope(opened), anchor=row['anchor'])
        def match(text):
            new = self.add(book=old['book'], text=text, edition='新版')
            result = self.call('bookRelocate', **base, target=new['version'])
            if result['status'] == 'unique':
                dest = self.open(new, result['anchor']['chapter'])
                found = self.call('bookLocate', **self.scope(dest), anchor=result['anchor'])
                self.assertEqual(found['text'], row['text'])
            return result['status']
        self.assertEqual(match('# 序言\n# 入夜\n风停了。\n'+row['text']), 'unique')
        self.assertEqual(match('失去线索'), 'manual')
        self.assertEqual(match((row['text']+'\n')*2), 'manual')
        self.assertEqual(self.open(old), opened)
        same = self.add(text='一本同名书')
        with self.assertRaises(ValueError):
            self.call('bookRelocate', **base, target=same['version'])

    def test_archive_delete_requires_review_and_ignores_other_versions(self):
        old = self.add()
        opened = self.open(old)
        self.add(book=old['book'], text='二版')
        ref = dict(book=old['book'], version=old['version'], rev=1)
        with self.assertRaises(ValueError):
            self.call('bookDeletePreview', **ref)
        self.call('bookArchive', **ref, archived=True)
        with self.assertRaises(ValueError):
            self.open(old)
        ref.update(rev=2)
        preview = self.call('bookDeletePreview', **ref)
        self.assertEqual(preview['remaining'], 1)
        with self.assertRaises(ValueError):
            self.call('bookDelete', **ref)
        self.call('bookArchive', **ref, archived=False)
        self.assertEqual(self.open(old)['revision'], opened['revision'])
        with self.assertRaises(ValueError):
            self.call('bookDelete', **ref, confirmation=preview['confirmation'])
        self.call('bookArchive', **dict(ref, rev=3), archived=True)
        ref.update(rev=4)
        preview = self.call('bookDeletePreview', **ref)
        self.call('bookDelete', **ref, confirmation=preview['confirmation'])
        self.assertEqual(len(self.call('bookLibrary')['items']), 1)
        with sqlite3.connect(self.path) as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM sources').fetchone()[0], 1)
        with self.assertRaises(ValueError):
            self.call('bookLocate', **self.scope(opened), anchor=opened['paragraphs'][0]['anchor'])

    def test_interrupted_write_rolls_back_and_parallel_retry_deduplicates(self):
        original = self.add()
        with sqlite3.connect(self.path) as db:
            db.execute("""CREATE TRIGGER fail BEFORE INSERT ON sources BEGIN
                          SELECT RAISE(ABORT, 'simulate interrupted source write'); END""")
        with self.assertRaises(ValueError):
            self.add(text='新内容')
        self.assertEqual(self.call('bookLibrary')['items'], [original])
        with sqlite3.connect(self.path) as db:
            db.execute('DROP TRIGGER fail')
        data = dict(self.source, text='新内容')
        preview = self.call('bookImportPreview', **data)
        with ThreadPoolExecutor(max_workers=3) as executor:
            results = list(executor.map(lambda _: self.call(
                'bookImport', **data, confirmation=preview['confirmation']), range(3)))
        self.assertEqual(sum('item' in r for r in results), 1)
        self.assertEqual(len(self.call('bookLibrary')['items']), 2)

    def test_invalid_original_and_future_schema_preserved(self):
        item = self.add()
        with sqlite3.connect(self.path) as db:
            db.execute("UPDATE sources SET original=x'41'")
        with self.assertRaisesRegex(ValueError, '原件'):
            self.open(item)
        with sqlite3.connect(self.path) as db:
            db.execute('PRAGMA user_version=92')
        with self.assertRaisesRegex(ValueError, '不兼容'):
            self.add(text='新一本')

    def test_only_selected_passages_enter_model_and_retellings_are_not_quotes(self):
        answer = dict(schema=1, view='map', edges=[], missing=[], nodes=[
            dict(id='n1', kind='observation', text='潮线', detail='潮水改变。',
                 ask='什么时候？', refs=[dict(source='s1', quote='潮线升高')])])
        with mock_text('') as send:
            for fmt in ('md', 'excerpt', 'retelling'):
                item = self.add(format=fmt, **({} if fmt == 'md' else dict(page='23', text='潮线升高。')))
                opened = self.open(item)
                a = opened['paragraphs'][-1]['anchor']
                base = dict(self.scope(opened), scope=[a['block']])
                def generate():
                    preview = self.call('bookGuidePreview', **base, anchors=[a], question='变化？')
                    self.assertNotIn('夜间', preview['prompt'])
                    self.assertNotIn('记录员', preview['prompt'])
                    self.assertNotIn('潮汐观测簿', preview['prompt'])
                    if fmt == 'retelling':
                        self.assertIn('转述', preview['prompt'])
                    return self.call('bookGuideGenerate', **base, snapshot=preview['snapshot'], ticket=preview['ticket'])
                send.return_value = json.dumps(answer)
                if fmt != 'retelling':
                    self.assertEqual(generate()['guide']['nodes'][0]['refs'][0]['quote'], '潮线升高')
                else:
                    with self.assertRaisesRegex(ValueError, '转述'):
                        generate()
                    answer['nodes'][0].update(kind='question', refs=[])
                    send.return_value = json.dumps(answer)
                    self.assertEqual(generate()['guide'], answer)

    def test_studies_stay_practice_only_and_archive_invalidates_guide(self):
        item = self.add(practice=True)
        opened = self.open(item, practice=True)
        a = opened['paragraphs'][0]['anchor']
        base = dict(self.scope(opened), scope=['p1'], practice=True)
        for op in ('bookStudies', 'bookStudySave'):
            with self.assertRaises(ValueError):
                self.call(op, **base)
        with mock_text('unused') as send:
            p = self.call('bookGuidePreview', question='什么？', anchors=[a], **base)
            for rev in (1, 2):
                self.call('bookArchive', practice=True, book=item['book'], version=item['version'],
                          archived=rev == 1, rev=rev)
            with self.assertRaises(ValueError):
                self.call('bookGuideGenerate', **base, snapshot=p['snapshot'], ticket=p['ticket'])
            send.assert_not_called()
