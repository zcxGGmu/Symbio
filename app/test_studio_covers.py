"""Cover redesign stays inside a single unaccepted practice film."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import desk
import production
import studio_covers as covers
import studio_delivery as delivery
from test_studio_content import call, confirm
from test_studio_delivery import fixture
from test_studio_jobs import play


class Covers(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        for guard in (patch.object(desk,'DATA',self.root/'store'), patch.object(production,'ACCESS',{}),
                      patch.object(desk.ZONE,'practice',True,create=True)):
            guard.start()
            self.addCleanup(guard.stop)
        self.ids=[str(i)*16 for i in (1,2,3)]
        self.options=dict(bundle='abc',shots=self.ids,captions=['灯火 星空','夜色','抬头看'])

    def test_only_matched_art_in_same_unaccepted_edition(self):
        art={s:dict(sha256=s*4,token=s) for s in self.ids}
        docs=dict(script=dict(shots=[dict(id=s) for s in self.ids]),
                  film=dict(plates=art,bundle='abc',inputs={}),
                  demo=dict(recipe=dict(edition=dict(art=art))))
        p=dict(documents=docs,approvals=dict(demo=dict(inputs={})),practice=True)
        self.assertEqual(covers.validate(p,self.options),list(art.values()))
        for change in [dict(bundle='old'),dict(shots=self.ids[:1]*3),dict(shots=self.ids[:2]+['a'*16]),
                       dict(captions=['空','白','分\n行']),dict(extra='https://example.org/')]:
            with self.assertRaises(ValueError):
                covers.validate(p,dict(self.options,**change))
        for change in [dict(approvals=dict(p['approvals'],film={})),dict(practice=False),dict(source='media')]:
            with self.assertRaises(ValueError):
                covers.validate(dict(p,**change),self.options)
        docs['film']['plates']={self.ids[0]:dict(sha256='other')}
        with self.assertRaises(ValueError):
            covers.validate(p,self.options)

    @unittest.skipUnless(delivery.media.tools()['ffmpeg'] and delivery.media.tools()['ffprobe']
                         and covers.cinema.design.FONT.exists(),'需要编码工具和中文字库')
    def test_worker_preserves_files_and_gate_and_records_differences(self):
        import studio_versions
        p=fixture(self.root)
        key=p['projectId']
        a=p['documents']['film']
        opts=dict(self.options,bundle=a['bundle'])
        paths={s:self.root/(str(i+1)+'wide.jpg') for i,s in enumerate(self.ids)}
        assets=[dict(sha256=delivery.media.digest(path),token=s) for s,path in paths.items()]
        with patch.object(covers,'validate',return_value=assets), \
                patch.object(covers.inputs,'asset',side_effect=lambda k,kind,s:paths[s]):
            updated=play(p,'covers',opts)
            with self.assertRaises(ValueError):
                covers.compose(p,dict(opts,captions=['灯','星','夜']),lambda s:None,lambda:None)
        b=updated['documents']['film']
        self.assertEqual((b['sha256'],b['platforms']),(a['sha256'],a['platforms']))
        self.assertEqual(b['files']['captions.srt'],a['files']['captions.srt'])
        self.assertEqual(b['coverShots'],self.ids)
        self.assertNotIn('film',updated['approvals'])
        self.assertEqual(updated['rev'],p['rev']+1)
        diff=dict(studio_versions.differences(p['documents'],updated['documents'],'film'))
        self.assertFalse(diff['封面文件'])
        self.assertTrue(diff['视频文件'])
        for data in (a,b):
            delivery.verify_all(key,data)
        self.assertEqual(call('Open',projectId=key)['rev'],updated['rev'])
        with self.assertRaises(ValueError):
            covers.validate(confirm(updated,'film'),dict(opts,bundle=b['bundle']))
