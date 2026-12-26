"""Synthetic EPUBs, always in disposable libraries."""
import base64
import io
import json
from pathlib import Path
import warnings
import zipfile
from unittest.mock import patch

import desk
from ai_mock import mock_text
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
    def test_local_specimen_uses_real_epub_path(self):
        with mock_text('') as send:
            info = self.call('bookEpubExample')
            self.assertFalse(self.data.exists())
            self.assertEqual((info['images'],info['notes'],len(info['headings'])),(3,3,3))
            with self.assertRaises(ValueError):
                self.call('bookEpubExample', path='private')
            item = self.add(info['text'],title=info['title'],author=info['author'],format='epub')
            for i, label in enumerate(info['headings'],1):
                result = self.call('bookOpen', book=item['book'],version=item['version'],chapter='c'+str(i))
                self.assertEqual(result['heading'],label)
                self.assertEqual(result['layout'][1]['role'],'image')
                self.assertTrue(result['layout'][3]['notes'])
            send.assert_not_called()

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

    def test_illustrated_covers_are_never_source_text(self):
        cover = page('<img alt="封面描述" src="../I/beach%20view.png"/>')
        text = page('<h1>潮线</h1><p>正文只在这里。</p>')
        for first, last, where in [(cover,text,0),(text,cover,-1)]:
            raw = package({'O/b.xhtml':first, 'O/a.xhtml':last})
            parsed = epub.parse(raw)
            self.assertEqual(parsed['images'],1)
            section, = parsed['sections']
            self.assertEqual(section['layout'][where]['alt'],'封面描述')
            self.assertEqual(section['lines'],['潮线','正文只在这里。'])
            self.assertEqual([b['ordinal'] for b in section['layout'] if 'ordinal' in b],[1,2])
        with self.assertRaisesRegex(ValueError,'纯图片'):
            epub.parse(package({'O/b.xhtml':cover, 'O/a.xhtml':cover}))

    def test_split_large_section_and_no_nested_markup(self):
        data=epub.parse(package({'O/b.xhtml':page('<p>A &lt;img&gt; <b>B</b></p>'*50)}))
        a,b,_=data['sections']
        self.assertEqual((len(a['lines']),len(b['lines'])),(48,2))
        self.assertEqual(a['lines'][0],'A <img> B')
        self.assertEqual(b['layout'][0]['ordinal'],1)


class AcrossChapters(EpubFixture):
    def setUp(self):
        super().setUp()
        self.import_epub()
        self.scope = dict(self.key, chapter='c1',revision=self.first['revision'],scope=['c1/p2','c2/p2'])
        self.selection = dict(question='两次观察的差异是什么？',anchors=[
            dict(c['paragraphs'][1]['anchor'],start=2,end=6) for c in (self.first,self.second)])
        self.guide = dict(schema=1,view='map',nodes=[
            dict(id='n1',kind='observation',text='起初有水',detail='水痕仍在。',ask='在何处？',
                 refs=[dict(source='s1',quote='有水痕')]),
            dict(id='n2',kind='inference',text='后来干了',detail='同一物体的变化。',ask='经过多长时间？',
                 refs=[dict(source='s2',quote='已经干')])],
            edges=[{'from':'n1','to':'n2','kind':'contrast'}],missing=['天气记录'])
        for name, obj in [('books._pending',{}),('books.records._drafts',{})]:
            override = patch(name,obj)
            override.start()
            self.addCleanup(override.stop)

    def preview(self):
        return self.call('bookGuidePreview', **self.scope, **self.selection)

    def generate(self, p):
        return self.call('bookGuideGenerate', **self.scope, ticket=p['ticket'],snapshot=p['snapshot'])

    def test_local_clues_are_editable_candidates_only(self):
        before = self.snap()
        with mock_text('') as send:
            args = dict(self.key,editionRev=1,question='石阶发生了什么变化？')
            data = self.call('bookEpubClues', **args)
            self.assertEqual([r['anchor'] for r in data['paragraphs']],
                             [chapter['paragraphs'][1]['anchor'] for chapter in (self.first,self.second)])
            self.assertEqual(data['matched'], 2)
            self.assertEqual(set(data['plates']), {'c1'})
            self.assertNotIn('昨日下雨',str(data))
            for diff in (dict(practice=True),dict(editionRev=2),dict(prompt='伪造')):
                with self.assertRaises(ValueError):
                    self.call('bookEpubClues', **dict(args,**diff))
            self.assertEqual(self.snap(),before)
            send.assert_not_called()

    def test_scope_prompt_exact_citations_and_history_after_restore(self):
        with mock_text(json.dumps(self.guide)) as send:
            p = self.preview()
            send.assert_not_called()
            self.assertTrue(p['cross'])
            for private in ('石阶','未选私密','昨日下雨','data:image',self.key['version']):
                self.assertNotIn(private,p['prompt'])
            materials = json.loads(p['prompt'].splitlines()[-1])['passages']
            self.assertEqual([d['chapter'] for d in materials], [1,2])
            result = self.generate(p)
            send.assert_called_once()
            with self.assertRaises(ValueError):
                self.generate(p)
        refs = [n['refs'][0] for n in result['guide']['nodes']]
        self.assertEqual([(r['anchor']['chapter'],r['ordinal'],r['anchor']['start']) for r in refs],
                         [('c1',2,3),('c2',2,2)])
        fields = dict(self.scope, saveKey=result['saveKey'],doubts=['n2'])
        with self.assertRaises(ValueError):
            self.call('bookRecordSave', **dict(fields,scope=['p2']))
        saved = self.call('bookRecordSave', **fields)['item']
        snap = self.snap()
        altered = json.loads(snap[arc.INDEX])
        altered['records'][0]['payload']['anchors'][1]['chapter'] = 'c1'
        with self.assertRaises(ValueError):
            self.restore(dict(snap,**{arc.INDEX:arc._encode(altered)}))
        self.assertEqual(self.restore(self.zipread(snap))['maps'],1)
        with patch.object(desk,'DATA',self.out), mock_text('') as send:
            self.assertEqual(self.call('bookOpen',**self.key,chapter='c2',history=True)['maps'],[saved])
            data = self.call('bookRecordOpen', **self.scope,id=saved['id'])
            self.assertEqual(data['guide'],result['guide'])
            self.assertEqual(data['plates']['c1'],'data:image/png;base64,'+b64(PNG))
            self.assertEqual(data['doubts'],['n2'])
            self.call('bookRecordRemove', **self.scope,id=saved['id'])
            send.assert_not_called()

    def test_wrong_zone_version_revision_duplicate_and_reordered(self):
        anchors = self.selection['anchors']
        other = self.add('不允许混用的版本')['version']
        with mock_text('') as send:
            for change in (dict(anchors=[anchors[0],dict(anchors[1],version=other)]),
                           dict(anchors=[anchors[0],dict(anchors[1],revision='invalid')]),
                           dict(anchors=[*anchors,anchors[1]],scope=['c1/p2','c2/p2','c2/p2']),
                           dict(anchors=anchors[::-1],scope=['c2/p2','c1/p2']),
                           dict(scope=['p2']),dict(practice=True)):
                with self.assertRaises(ValueError):
                    self.call('bookGuidePreview', **{**self.selection,**self.scope,**change})
            p = self.preview()
            self.call('bookArchive', **self.key, rev=1,archived=True)
            self.call('bookArchive', **self.key, rev=2,archived=False)
            with self.assertRaises(ValueError):
                self.generate(p)
            send.assert_not_called()

    def test_map_must_cite_every_chapter_exactly(self):
        for ref in [dict(source='s1',quote='有水痕'),dict(source='s2',quote='伪造引文')]:
            self.guide['nodes'][1]['refs'] = [ref]
            with mock_text(json.dumps(self.guide)), self.assertRaises(ValueError):
                self.generate(self.preview())
        self.assertEqual(self.call('bookOpen',**self.key,chapter='c2',history=True)['maps'],[])
