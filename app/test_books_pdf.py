"""Small synthetic PDFs, never the user's library."""
import base64
import importlib.util
import json
import unittest
from unittest.mock import patch

from test_books_archive import Fixture
from books import pdf, archive
import desk


def sample(encrypted=False):
    import pymupdf as fitz
    with fitz.open() as doc:
        doc.set_metadata({'title':'雾谷', 'author':'合成作者'})
        for i in range(3):
            p = doc.new_page(width=320, height=400)
            if i==2:
                p.draw_rect((10,10,100,100))
                continue
            p.insert_text((20,25),'FIELD NOTES')
            if i==0:
                for x,y,text in [(172,110,'Third line'),(30,110,'First line'),
                                 (172,142,'Fourth line'),(30,142,'Second line')]:
                    p.insert_text((x,y),text)
            else:
                p.insert_text((20,82),'Evidence moves across pages.')
                p.set_rotation(90)
            p.insert_text((155,380),str(i+13))
        doc.set_page_labels([dict(startpage=0, prefix='', style='D',firstpagenum=13)])
        if encrypted:
            return doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw='sample',user_pw='sample')
        return doc.tobytes()


def encoded(raw):
    return base64.b64encode(raw).decode('ascii')


@unittest.skipUnless(importlib.util.find_spec('pymupdf'), 'Optional PDF component unavailable')
class PdfTest(Fixture):
    def book(self):
        self.raw = sample()
        self.item = self.add(encoded(self.raw),format='pdf')
        self.key = dict(book=self.item['book'],version=self.item['version'])
        self.opened = self.call('bookOpen', **self.key,chapter='c1')
        self.base = dict(self.key, chapter='c1', revision=self.opened['revision'],editionRev=1,rev=0)
        self.a,self.b,self.blank = [p['anchor'] for p in self.opened['paragraphs']]

    def test_order_rotation_labels_and_render(self):
        info = self.call('bookPdfInspect',text=encoded(sample()))
        self.assertEqual((info['title'],info['pages'],info['empty']),('雾谷',3,1))
        self.assertFalse(self.data.exists())
        self.book()
        a,b,c = self.opened['sheets']
        self.assertTrue(a['columns'])
        self.assertEqual(self.opened['paragraphs'][0]['text'],'First line\nSecond line\nThird line\nFourth line')
        self.assertEqual(b['rotation'],90)
        self.assertEqual(b['label'],'14')
        self.assertEqual(b['runs'][0]['start'],0)
        self.assertEqual(len(b['runs'][0]['x']),self.b['end']+1)
        self.assertFalse(c['runs'])
        self.assertTrue(a['thumb'].startswith('data:image/jpeg;base64,'))
        args = dict(self.key, editionRev=1,pages=[2,3])
        images = self.call('bookPdfRender', **args)['images']
        self.assertEqual(set(images),{'2','3'})
        self.assertNotEqual(images['2'],b['thumb'])
        for edit in [dict(pages=[0]),dict(pages=[4]),dict(pages=[True]),dict(editionRev=3),
                     dict(path='a.pdf'),dict(practice=True)]:
            with self.assertRaises(ValueError):
                self.call('bookPdfRender', **dict(args, **edit))
        self.assertNotIn('sheets',self.call('bookOpen',**self.key,chapter='c1',scope=['p2']))

    def test_across_pages_and_restore(self):
        self.book()
        spans = [dict(self.a,start=self.a['end']-11),dict(self.b,end=8)]
        fields = dict(self.base, kind='highlight',thought='复查数据',color='jade')
        self.call('bookMarkSave',**fields,anchors=spans)
        self.call('bookMarkSave',**self.base, kind='pageNote',anchors=[self.blank],thought='这是张插图')
        self.call('bookProgressSave',**self.base,anchor=self.blank)
        for bad in [[spans[0],dict(self.b,start=1)], [dict(self.a,page=2)], [self.blank],
                    [self.a,self.blank],[self.b,self.a],[dict(self.a, page=True)]]:
            with self.assertRaises(ValueError):
                self.call('bookMarkSave',**fields,anchors=bad)
        self.add(self.call('bookEpubExample')['text'], format='epub')
        self.add('普通文字')
        snap = self.snap()
        self.assertEqual(json.loads(snap[archive.INDEX])['schema'],3)
        self.assertEqual(snap[archive._source(self.key['version'],'pdf')],self.raw)
        data = json.loads(snap[archive.INDEX])
        data['marks'][0]['anchors'][1]['page']=1
        with self.assertRaises(ValueError):
            self.restore(dict(snap,**{archive.INDEX:archive._encode(data)}))
        self.assertEqual(self.restore(self.zipread(snap))['thoughts'],2)
        with patch.object(desk,'DATA',self.out):
            reopened = self.call('bookOpen',**self.key,chapter='c1')
            self.assertEqual(reopened['progress']['anchor'],self.blank)
            self.assertEqual(reopened['marks'][1]['anchors'],spans)
            self.assertEqual(reopened['sheets'],self.opened['sheets'])

    def test_invalid_encrypted_and_oversized(self):
        for raw in [b'PDF',b'%PDF-1.5\n%%EOF',sample(True),b'x'*(pdf.LIMIT+1)]:
            with self.assertRaises(ValueError):
                self.call('bookPdfInspect',text=encoded(raw))
        self.assertFalse(self.data.exists())

    def test_map_preserves_page_and_exact_quote_after_restore(self):
        from ai_mock import mock_text
        import books
        self.book()
        payload = dict(self.key,chapter='c1',revision=self.opened['revision'],scope=['p1','p2'])
        question = 'Evidence 是否和第四行有关？'
        guide = dict(schema=1,view='map',nodes=[
            dict(id='n1',kind='observation',text='左页',detail='上一页的观察。',ask='如何比较？',
                 refs=[dict(source='s1',quote='Fourth')]),
            dict(id='n2',kind='inference',text='对照',detail='需要更多证据。',ask='能验证吗？',
                 refs=[dict(source='s2',quote='Evidence')])],
            edges=[{'from':'n1','to':'n2','kind':'contrast'}],missing=[])
        with mock_text(json.dumps(guide)) as send:
            found = self.call('bookPdfClues',**self.key,editionRev=1,question=question)
            self.assertEqual([p['anchor']['page'] for p in found['paragraphs']],[1,2])
            self.assertEqual(found['matched'],1)
            anchors = [dict(self.a,start=self.a['end']-11),dict(self.b,end=8)]
            p = self.call('bookGuidePreview',**payload,question=question,anchors=anchors)
            send.assert_not_called()
            self.assertTrue(p['cross'])
            self.assertEqual(json.loads(p['prompt'].splitlines()[-1])['passages'],[
                dict(source='s1',page=1,text='Fourth line'),dict(source='s2',page=2,text='Evidence')])
            for text in ('First line','data:image','moves across','雾谷',self.key['version']):
                self.assertNotIn(text,p['prompt'])
            with self.assertRaisesRegex(ValueError,'逐页'):
                books._map(json.dumps(dict(guide,nodes=guide['nodes'][:1],edges=[])),p)
            with self.assertRaises(ValueError):
                self.call('bookGuidePreview',**dict(payload,scope=['p3']),question=question,anchors=[self.blank])
            result = self.call('bookGuideGenerate',**payload,ticket=p['ticket'],snapshot=p['snapshot'])
            send.assert_called_once()
        record = self.call('bookRecordSave',**payload,saveKey=result['saveKey'],doubts=['n2'])
        self.restore(self.zipread(self.snap()))
        with patch.object(desk,'DATA',self.out), mock_text('') as send:
            kept = self.call('bookRecordOpen',**payload,id=record['item']['id'])
            self.assertEqual(kept['guide']['nodes'][1]['refs'][0]['anchor'],anchors[1])
            self.assertEqual(kept['doubts'],['n2'])
            send.assert_not_called()

    def test_specimen_has_real_page_break_and_two_columns(self):
        info = self.call('bookPdfExample')
        self.assertEqual((info['title'],info['author'],info['pages']),('雾林集水笔记','岑青',3))
        self.assertFalse(self.data.exists())
        with self.assertRaises(ValueError):
            self.call('bookPdfExample',path='private')
        book = pdf.parse(pdf.decode(info['text']),layout=True)['sections'][0]
        self.assertEqual([p['label'] for p in book['sheets']],['17','18','19'])
        self.assertTrue(book['lines'][0].endswith('第一夜，'))
        self.assertTrue(book['lines'][1].startswith('树下收到了十八毫升水'))
        self.assertLess(book['lines'][2].index('叶尖或网丝'),book['lines'][2].index('仍需核对'))
