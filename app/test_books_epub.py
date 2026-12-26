"""Synthetic EPUBs, always in disposable libraries."""
import base64
import io
import json
from pathlib import Path
import warnings
import zipfile
from unittest.mock import patch

import desk
from books import archive as arc, epub
from test_books_archive import Fixture

PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')


def page(body):
    return '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body>'+body+'</body></html>'


def package(changes=None, duplicate=False):
    files = {
        'mimetype': b'application/epub+zip',
        'META-INF/container.xml':'<container><rootfiles><rootfile full-path="O/book.opf"/></rootfiles></container>',
        'O/book.opf':'''<package><metadata><title>岛屿</title><creator>合成作者</creator></metadata>
            <manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/>
            <item id="b" href="b.xhtml" media-type="application/xhtml+xml"/>
            <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
            <item id="img" href="../I/beach%20view.png" media-type="image/png"/></manifest>
            <spine><itemref idref="b"/><itemref idref="a"/></spine></package>''',
        'O/nav.xhtml':page('<nav><a href="a.xhtml">潮线</a><a href="b.xhtml">潮线</a></nav>'),
        'I/beach view.png':PNG,
        'O/b.xhtml':page('<h1>潮线</h1><p>石阶上有水痕。<a epub:type="noteref" href="a.xhtml#n">1</a></p>'
                         '<figure><img alt="水痕示意" src="../I/beach%20view.png"/><figcaption>图一　石阶</figcaption>'
                         '</figure><blockquote><p>未选私密段。</p></blockquote>'),
        'O/a.xhtml':page('<h1>潮线</h1><p>石阶已经干了。</p><aside epub:type="footnote" id="n">昨日下雨。</aside>'),
    }
    out = io.BytesIO()
    with zipfile.ZipFile(out,'w') as z:
        for name, value in dict(files, **(changes or {})).items():
            z.writestr(name,value,zipfile.ZIP_STORED if name=='mimetype' else zipfile.ZIP_DEFLATED)
        if duplicate:
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                z.writestr('O/b.xhtml',page('...'))
    return out.getvalue()


def b64(raw):
    return base64.b64encode(raw).decode('ascii')


class EpubFixture(Fixture):
    def import_epub(self):
        self.raw = package()
        self.item = self.add(b64(self.raw),format='epub')
        self.key = dict(book=self.item['book'],version=self.item['version'])
        self.first, self.second = [self.call('bookOpen', **self.key, chapter=c) for c in ('c1','c2')]


class Epub(EpubFixture):
    def test_spine_media_order_duplicate_headings_and_reference(self):
        info = self.call('bookEpubInspect', text=b64(package()))
        self.assertEqual(info['headings'], ['潮线','潮线'])
        self.assertEqual((info['title'],info['author'],info['images'],info['notes']),('岛屿','合成作者',1,1))
        self.assertFalse(self.data.exists())
        self.import_epub()
        a,b = self.first,self.second
        self.assertEqual([x['role'] for x in a['layout']],['heading','body','image','caption','quote'])
        self.assertEqual(a['layout'][1]['notes'],[dict(label='1',text='昨日下雨。')])
        self.assertEqual(a['layout'][2]['src'],'data:image/png;base64,'+b64(PNG))
        self.assertEqual(a['paragraphs'][1]['text'],'石阶上有水痕。')
        self.assertEqual(b['paragraphs'][1]['text'],'石阶已经干了。')
        self.assertNotIn('layout',self.call('bookOpen', **self.key, chapter='c1',scope=['p2']))
        result = self.call('bookFullSearch',**self.key,editionRev=1,term='石阶')
        self.assertEqual(result['hits'][-1]['anchor']['chapter'], 'c2')
        dup = self.call('bookImportPreview',title='另一个名字',edition='一',synthetic=True,format='epub',text=b64(self.raw))
        self.assertEqual(dup['duplicate'], self.item)

    def test_zip_mixed_versions_position_and_mark_reopen(self):
        self.import_epub()
        self.add('普通正文')
        a = self.second['paragraphs'][1]['anchor']
        args = dict(self.key, chapter='c2',revision=a['revision'], editionRev=1,rev=0)
        self.call('bookMarkSave', **args, kind='highlight', color='amber', thought='水位？', anchors=[dict(a,end=2)])
        self.call('bookProgressSave', **args, anchor=a)
        before = self.call('bookOpen', **self.key, chapter='c2')
        snap = self.snap()
        self.assertEqual(json.loads(snap[arc.INDEX])['schema'],2)
        self.assertEqual(snap[arc._source(self.key['version'],'epub')],self.raw)
        self.restore(self.zipread(snap))
        with patch.object(desk,'DATA',self.out):
            self.assertEqual(self.call('bookOpen', **self.key,chapter='c2'),before)
            self.assertEqual(self.call('bookOpen', **self.key,chapter='c1')['layout'], self.first['layout'])
        result=self.call('bookBackup')
        self.assertTrue((Path(result['directory'])/result['created']).is_file())

    def test_refuse_unsafe_encrypted_invalid_and_oversized(self):
        bad = [package(duplicate=True),b'corrupt',package({'META-INF/encryption.xml':'<e/>'}),
               package({'O/book.opf':'<package><metadata><meta property="rendition:layout">pre-paginated</meta></metadata></package>'}),
               package({'../x':b'x'}),package({'padding':b'a'*4200000}),
               package({'O/a.xhtml':'<!DOCTYPE html [<!ENTITY x "abc">]>'+page('&x;')}),
               package({'I/beach view.png':b'<script/>'}),b'0'*(epub.LIMIT+1)]
        for tag in ['<script/>','<img src="https://example.org/t"/>','<iframe/>','<p onclick="x">x</p>',
                    '<a href="../../outside">x</a>','<img src="data:image/svg+xml,abc"/>']:
            bad.append(package({'O/b.xhtml':page(tag)}))
        for raw in bad:
            with self.subTest(size=len(raw)), self.assertRaises(ValueError):
                self.call('bookEpubInspect',text=b64(raw))
        self.assertFalse(self.data.exists())

    def test_split_large_section_and_no_nested_markup(self):
        data=epub.parse(package({'O/b.xhtml':page('<p>A &lt;img&gt; <b>B</b></p>'*50)}))
        a,b,_=data['sections']
        self.assertEqual((len(a['lines']),len(b['lines'])),(48,2))
        self.assertEqual(a['lines'][0],'A <img> B')
        self.assertEqual(b['layout'][0]['ordinal'],1)
