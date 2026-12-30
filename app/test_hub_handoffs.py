"""Explicit per-letter selection and refresh against the live journal."""
from unittest.mock import patch

import desk
from hub import api
from test_hub_baseline import Sandbox, SECRET, FixedDate
from test_hub_contract import validate
from test_hub_scope import begin, read, resolve
from voice import scenes


def pick(t):
    return dict(id=t['id'], rev=t['rev'])


def choices(*names):
    return desk.action(dict(op='hubTransfers', scenes=list(names), practice=False))['choices']


class Handoffs(Sandbox):
    def setUp(self):
        super().setUp()
        scope = patch.object(api, 'SCOPES', {})
        scope.start()
        self.addCleanup(scope.stop)

    def test_select_only_with_both_ends_and_current_revision(self):
        t = self.task('film')
        a = self.transfer(t, 'media')
        b = self.transfer(t, 'read')
        self.assertFalse(choices('media'))
        results = choices('film', 'media')
        self.assertEqual([r['id'] for r in results], [a['id']])
        self.assertNotIn(SECRET, str(results))
        self.assertEqual(read(begin(*desk.SCENES))['total'], 1)
        for bad in [[pick(b)], [pick(a), pick(a)], [dict(pick(a), rev=True)], [a], 'all']:
            with self.assertRaises(ValueError):
                begin('film', 'media', transfers=bad)
        key = begin(*desk.SCENES, transfers=[pick(a)])
        page = read(key)
        self.assertNotIn(SECRET, str(page))
        self.assertNotIn(b['id'], str(page))
        self.assertEqual(page['total'], 2)
        self.assertEqual(validate(page['rows'][0])['transferState'], '待接收')
        self.assertEqual(resolve(key, page, a['id'])['action'], 'mail')
        self.accept(a, 'media')
        with self.assertRaises(ValueError):
            begin('film', 'media', transfers=[pick(a)])
        with self.assertRaises(ValueError):
            resolve(key, page, a['id'])

    def test_receipt_and_return(self):
        book = self.reading()
        a = book.send()
        key = begin('read', 'review', transfers=[pick(a)])
        t = self.accept(a, 'review')
        self.assertEqual(read(key)['rows'][0]['transferState'], '已接收')
        saved = desk.action(dict(t, op='save', state='已验收', checks=[0,1,2],
                                 proof=SECRET, text=SECRET))
        self.assertEqual(validate(read(key)['rows'][0])['transferState'], '待回执')
        desk.action(dict(op='transition', actor='review', move='reply', receipt=SECRET, **pick(saved)))
        row = validate(read(key)['rows'][0])
        self.assertEqual(row['transferState'], '已回执')
        self.assertNotIn('receipt', row)
        b = book.send(to='video')
        key = begin('read', 'video', transfers=[pick(b)])
        desk.action(dict(op='transition', actor='video', move='return', reason=SECRET, **pick(b)))
        self.assertEqual(validate(read(key)['rows'][0])['transferState'], '已退回')

    def test_book_pair_recheck_withdrawal_and_downstream_freeze(self):
        book = self.reading()
        media = self.accept(book.send(to='media'), 'media')
        video = self.accept(self.transfer(media, 'video'), 'video')
        self.assertEqual(read(begin('read', 'media', 'video'))['total'], 0)
        key = begin('read', 'media', 'video', transfers=[pick(media),pick(video)])
        def items():
            result = read(key)
            self.assertEqual(result['total'], 2)
            for s in (SECRET, '区分客流和利润', '隐去的书名', '研读协作', '其他私人材料'):
                self.assertNotIn(s, str(result))
            return {r['scene']:validate(r) for r in result['rows']}
        self.assertEqual(items()['media']['availability'], 'available')
        book.edit()
        self.assertIn('NEW_EDITION', items()['media']['reasonCodes'])
        self.assertFalse(scenes.snapshot(dict(scene='video'), False)['rows'])
        book.call('bookLetterWithdraw', reason=SECRET, **pick(media))
        rows = items()
        self.assertEqual(rows['media']['transferState'], '已撤回')
        self.assertEqual(rows['video']['transferState'], '已冻结')
        for row in rows.values():
            self.assertNotIn('origin', row)
            self.assertIsNone(row['openAction'])
            with self.assertRaises(ValueError):
                resolve(key, read(key), row['id'])

    def test_expiration_and_missing_source_do_not_grant_access(self):
        t = self.task('read')
        a = self.transfer(t, 'invest')
        key = begin('read', 'invest', transfers=[pick(a)])
        self.assertEqual(read(key)['total'], 2)
        class Later(FixedDate):
            @classmethod
            def today(cls):
                return cls(2026, 2, 1)
        with patch('learning.date', Later):
            row = next(r for r in read(key)['rows'] if r['kind'] == 'handoff')
            self.assertEqual(validate(row)['transferState'], '已到期')
            self.assertNotIn('reviewAt', row)
        desk.versions('任务',t['id'])[0].unlink()
        self.assertEqual(read(key)['rows'][0]['availability'], 'blocked')

    def test_unavailable_shelf_is_partial(self):
        book = self.reading()
        letter = book.send()
        key = begin('read', 'review', transfers=[pick(letter)])
        with patch('books.dispatch.progress_sources', side_effect=ValueError('private')):
            page = read(key)
        self.assertTrue(page['partial'])
        self.assertIn('SOURCE_MISSING', page['rows'][0]['reasonCodes'])
        self.assertNotIn('private', str(page))
