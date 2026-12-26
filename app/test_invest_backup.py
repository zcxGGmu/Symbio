"""Public ZIP recovery tests. Use only temporary libraries and synthetic evidence."""
import hashlib
import json
import unittest
from unittest.mock import patch
import zipfile

import desk
import invest_filings as filings
import invest_store as store
import restore_backup
import test_invest_filings as fixture
import test_invest_ledger as ledger
import test_invest_paper as paper


def members():
    with zipfile.ZipFile(desk.backup()['path']) as archive:
        return {n:archive.read(n) for n in archive.namelist() if n != '清单.json'}


def repack(files):
    # A consistently edited manifest must not hide missing or extra originals.
    dest = desk.DATA/'repacked.zip'
    with zipfile.ZipFile(dest, 'w') as z:
        for name, data in files.items():
            z.writestr(name, data)
        z.writestr('清单.json',store.encoded({n:hashlib.sha256(b).hexdigest() for n,b in files.items()}))
    return dest


class Originals(unittest.TestCase):
    setUp = fixture.Filings.setUp

    def test_reject_incomplete_or_unbound_originals_and_discard_partial_output(self):
        first = filings.collect(fixture.CODE,fixture.UID)
        self.download.return_value = fixture.PDF+b'2'
        filings.collect(fixture.CODE,fixture.UID,True)
        files = members()
        old = '投资/原件/'+first['digest']+'.pdf'
        extra = b'%PDF-unrelated'
        orphan = '投资/原件/'+hashlib.sha256(extra).hexdigest()+'.pdf'
        altered = json.loads(files[store.ARCHIVE])
        row = next(r for r in altered['notes'] if r[0] == first['id'])
        row[-1] = json.dumps(dict(json.loads(row[-1]),size=1))
        for name, broken in [
            ('missing historical PDF',{k:v for k,v in files.items() if k != old}),
            ('unrelated PDF',{**files,orphan:extra}),
            ('missing database',{old:files[old]}),
            ('wrong bytes',{**files,old:extra}),
            ('wrong recorded size',{**files,store.ARCHIVE:store.encoded(altered)}),
        ]:
            with self.subTest(name=name):
                output = desk.DATA/name
                with self.assertRaisesRegex(ValueError,'投资原件'):
                    restore_backup.restore(repack(broken),output)
                self.assertFalse(list(output.glob('已恢复-*')))
        self.assertEqual(filings.original(desk.DATA,first['digest']),fixture.PDF)

    def test_legacy_rows_can_share_one_original_in_any_zip_order(self):
        doc = filings.collect(fixture.CODE,fixture.UID)
        files = members()
        rows = json.loads(files.pop(store.ARCHIVE))
        legacy = {name:rows[name] for name in store.TABLES}
        row = next(r for r in legacy['notes'] if r[0] == doc['id'])
        item = json.loads(row[-1])
        item.pop('size')
        legacy['notes'].append([desk.uid(),*row[1:-1],json.dumps(item)])
        files[store.ARCHIVE] = store.encoded(legacy)
        restored = restore_backup.restore(repack(files),desk.DATA/'restored')
        with store.connect(restored) as db:
            self.assertEqual(len(filings.catalogue(db,fixture.CODE)),2)
        self.assertEqual(filings.original(restored,doc['digest']),fixture.PDF)


class PaperRoundTrip(paper.Local):
    def test_pending_order_settles_only_once_in_the_restored_copy(self):
        pending = paper.send(paper.begin(),paper.A,1600)
        copy = restore_backup.restore(desk.backup()['path'],desk.DATA/'restored')
        with patch.object(desk,'DATA',copy):
            self.assertEqual(paper.read(pending),pending)
            settled = paper.command(pending,'Match')
            self.assertEqual(settled['state']['positions'],{paper.A:1000})
            self.assertEqual(settled['state']['cash'],'39994.90')
            self.assertTrue(paper.command(pending,'Match')['duplicate'])
            self.assertEqual(paper.read(pending),settled)
            with self.assertRaises(ValueError):
                desk.action(dict(op='investPaperRead',scene='invest',practice=True,account=pending['account']))
        self.assertEqual(paper.read(pending),pending)


class LedgerRoundTrip(ledger.VaultCase):
    def test_encrypted_books_remain_bound_to_their_own_zone(self):
        self.post(ledger.entry('initial',amount='1234567.89'))
        original = self.request.copy()
        self.request = dict(scene='invest',practice=True)
        self.start(create=True)
        self.account('练习分账')
        self.post(ledger.entry('initial',amount='2222'))
        self.call('Lock')
        self.request = original
        for practice, expected in [(False,'1234567.89'),(True,'2222.00')]:
            with self.subTest(practice=practice),patch.object(desk.ZONE,'practice',practice,create=True):
                book = dict(scene='read', practice=practice, title='随账本恢复', format='md',
                            edition='测试版', synthetic=True, text='练习原文' if practice else '正式原文')
                preview = desk.action(dict(book, op='bookImportPreview'))
                item = desk.action(dict(book, op='bookImport', confirmation=preview['confirmation']))['item']
                source = desk.backup()['path']
                with zipfile.ZipFile(source) as z:
                    raw = z.read(store.ARCHIVE)
                    for value in ('合成账本','练习分账','1234567.89',ledger.PASSWORD,original['token']):
                        self.assertNotIn(value.encode(),raw)
                copy = restore_backup.restore(source,desk.DATA/'copies',practice=practice)
                if practice:
                    copy = copy.rename(copy.parent/'练习区')
                    with patch.object(desk,'DATA',copy),self.assertRaisesRegex(ValueError,'解锁'):
                        self.call('Open',practice=False,password=ledger.PASSWORD)
                with patch.object(desk,'DATA',copy.parent if practice else copy):
                    shelf = desk.action(dict(scene='read', practice=practice, op='bookLibrary'))
                    self.assertEqual(shelf['items'], [item])
                    with self.assertRaisesRegex(ValueError,'锁定'):
                        self.call('Post',practice=practice,entries=[])
                    restored = self.call('Open',practice=practice,password=ledger.PASSWORD)
                    try:
                        self.assertEqual(restored['accounts'][0]['balance']['cash'],expected)
                    finally:
                        self.call('Lock',practice=practice,token=restored['token'])
