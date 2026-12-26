"""R17 evaluation only. --probe compiles the existing macOS helper on synthetic pages."""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from ai_mock import mock_text
from books import pdf
from test_books_archive import Fixture
from test_books_pdf import encoded

LINES = ('清晨六时，水位上升。', '06:10   1.08 m', 'North Pier  17')


def specimen(restricted=False):
    import pymupdf as fitz
    with fitz.open() as doc, fitz.open() as source:
        for scale in (3, 0.85):
            image = source.new_page(width=370, height=240)
            for n, line in enumerate(LINES):
                image.insert_text((30, 55 + n*60), line, fontsize=22,
                                  fontname='china-s' if n == 0 else 'helv')
            pixels = image.get_pixmap(matrix=fitz.Matrix(scale, scale), colorspace=fitz.csGRAY)
            target = doc.new_page(width=370, height=240)
            target.insert_image(target.rect, stream=pixels.tobytes('png'))
        doc.new_page(width=370, height=240)
        text = doc.new_page(width=370, height=240)
        text.insert_text((20, 90), 'Reference page with a real text layer. ' * 2, fontsize=8)
        if restricted:
            return doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw='fixture',
                               permissions=fitz.PDF_PERM_PRINT)
        return doc.tobytes(deflate=True)


def probe():
    """No external input. Do not register a helper or open a live library."""
    raw = specimen()
    parsed = pdf.parse(raw)
    if parsed['empty'] != 3:
        raise ValueError('样本的文字层与预期不符。')
    source = Path(__file__).with_name('KnowledgePDF.m').read_text()
    original = '@[@"en-US",@"zh-Hans"]'
    if source.count(original) != 1:
        raise ValueError('公共辅助程序的语言设置已变，请先核对。')
    for label, languages in [('default', original), ('zh-first', '@[@"zh-Hans",@"en-US"]')]:
        print(label)
        _recognize(raw, source.replace(original, languages))


def _recognize(raw, code):
    # The alternate language order exists only in the compiler's stdin.
    with tempfile.TemporaryDirectory() as folder:
        tool = str(Path(folder) / 'KnowledgePDF')
        subprocess.run(['/usr/bin/clang', '-O2', '-fobjc-arc', '-framework', 'Cocoa', '-framework',
                        'PDFKit', '-framework', 'Vision', '-fmodules-cache-path='+folder+'/cache',
                        '-x', 'objective-c', '-', '-o', tool], input=code.encode(), check=True, timeout=60)
        result = subprocess.run([tool], input=raw, capture_output=True, check=True, timeout=60)
    pages = json.loads(result.stdout)['pages']
    if len(pages) != 4:
        raise ValueError('返回页数不一致。')
    for index, page in enumerate(pages, 1):
        normalized = [' '.join(row[0].split()) for row in page['lines']]
        text = '\n'.join(row[0] for row in page['lines'])
        print(json.dumps(dict(page=index, ocr=page['ocr'], lines=text,
                              exact=sum(line in text.splitlines() for line in LINES),
                              spacing=sum(' '.join(line.split()) in normalized for line in LINES)),
                         ensure_ascii=False))


@unittest.skipUnless(importlib.util.find_spec('pymupdf'), 'Optional PDF component unavailable')
class ScanReview(Fixture):
    def test_image_cannot_become_a_quote_or_an_index_hit(self):
        item = self.add(encoded(specimen()), format='pdf')
        key = dict(book=item['book'], version=item['version'])
        opened = self.call('bookOpen', **key, chapter='c1')
        rows = opened['paragraphs']
        self.assertEqual([p['text'] for p in rows[:3]], ['', '', ''])
        self.assertIn('Reference', rows[-1]['text'])
        anchor = rows[0]['anchor']
        addr = dict(key, chapter='c1', revision=opened['revision'])
        with mock_text('') as send:
            invented = dict(anchor, end=len(LINES[0]))
            for op in ('bookSelection', 'bookGuidePreview'):
                with self.assertRaises(ValueError):
                    self.call(op, **addr, anchors=[invented], scope=['p1'], question='水位如何？')
            mark = self.call('bookMarkSave', **addr, editionRev=1, rev=0, kind='pageNote',
                             anchors=[anchor], thought='待核手记，水位可能是 1.08 m')['mark']
            self.call('bookIndexBuild', **key, editionRev=1)
            self.assertEqual(self.call('bookFullSearch', **key, editionRev=1, term='1.08')['total'], 0)
            self.assertEqual(self.call('bookFullSearch', **key, editionRev=1, term='Reference')['total'], 2)
            before = self.snap()
            self.call('bookMarkRemove', **addr, editionRev=1, rev=mark['rev'], id=mark['id'])
            self.assertFalse(self.call('bookOpen', **key, chapter='c1')['marks'])
            self.restore(self.zipread(before))
            with patch('desk.DATA', self.out):
                restored = self.call('bookOpen', **key, chapter='c1')
                self.assertEqual(restored['marks'][0]['anchors'], [anchor])
                self.assertEqual(restored['paragraphs'][0]['text'], '')
            send.assert_not_called()

    def test_reject_restricted_before_recognition(self):
        with self.assertRaises(ValueError):
            pdf.parse(specimen(restricted=True))


if __name__ == '__main__':
    if sys.argv[1:] == ['--probe']:
        probe()
    else:
        unittest.main()
