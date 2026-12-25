"""Offline tests for the shared board / provider boundary."""
import hashlib,json,sys,tempfile,unittest,zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock,patch

import conversations,desk,restore_backup,server


class PanelBridge(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base=Path(tmp.name)
        data=patch.object(desk,'DATA',self.base/'data')
        data.start()
        self.addCleanup(data.stop)
        self.chat=dict(id='1234567890abcdef',backend='codex',scene='read',practice=False,turns=[])
        self.rel='会话/read/codex-'+self.chat['id']+'.json'

    def test_only_six_actions_reach_panel_and_zone_is_restored(self):
        dispatch=Mock(side_effect=lambda d:(d['op'],desk.ZONE.practice))
        fake=SimpleNamespace(panel=SimpleNamespace(dispatch=dispatch))
        with patch.dict(sys.modules,ai_providers=fake),patch.object(desk.ZONE,'practice',False,create=True):
            for name in ('Open','Preview','Send','Cancel','New','Select'):
                d=dict(op='aiPanel'+name,scene='review',practice=True)
                self.assertEqual(desk.action(d),(d['op'],True))
                dispatch.assert_called_with(d)
                self.assertFalse(desk.ZONE.practice)
            with self.assertRaises(ValueError):
                desk.action(dict(op='aiPanelRun',practice=True))
            self.assertEqual(dispatch.call_count,6)
            dispatch.side_effect=ValueError('拒绝')
            with self.assertRaisesRegex(ValueError,'拒绝'):
                desk.action(d)
            self.assertFalse(desk.ZONE.practice)

    def test_assets_and_packaging(self):
        page=(server.BASE/'index.html').read_text(encoding='utf-8')
        manifest=(server.BASE/'packaging/build.py').read_text(encoding='utf-8')
        self.assertLess(page.index('src="/ai_providers/panel.js" defer'),page.index('src="/board.js"'))
        self.assertIn('href="/ai_providers/panel.css"',page)
        self.assertEqual({url for url in server.ASSETS if url.startswith('/ai_providers/')},
                         {'/ai_providers/panel.js','/ai_providers/panel.css'})
        for name in ('panel.js','panel.css','__init__.py','codex.py','panel.py'):
            self.assertIn('ai_providers/'+name,manifest.split())

    def test_backup_round_trip_without_dsh_import(self):
        for zone in (False,True):
            with patch.object(desk.ZONE,'practice',zone,create=True):
                path=desk.root()/self.rel
                path.parent.mkdir(parents=True)
                path.write_text(json.dumps(dict(self.chat,practice=zone)),encoding='utf-8')
                self.assertEqual(conversations.threads('read'),[])
                out=restore_backup.restore(desk.backup()['path'],self.base)
                self.assertEqual((out/self.rel).read_bytes(),path.read_bytes())

    def test_invalid_archive_bindings(self):
        cases=[(self.rel,dict(self.chat,**bad)) for bad in
               (dict(scene='invest'),dict(id='f'*16),dict(backend='dsh'),dict(practice=1),
                dict(turns={}),dict(native={'id':'foreign'}))]
        cases.extend([(self.rel.replace('codex-',''),self.chat),
                      (self.rel.replace('codex-','codex-00'),self.chat),
                      (self.rel.replace('read','other'),dict(self.chat,scene='other'))])
        archive=self.base/'invalid.zip'
        for rel,obj in cases:
            with self.subTest(rel=rel,obj=obj):
                data=json.dumps(obj).encode()
                with zipfile.ZipFile(archive,'w') as z:
                    z.writestr(rel,data)
                    z.writestr('清单.json',json.dumps({rel:hashlib.sha256(data).hexdigest()}))
                with self.assertRaises(ValueError):
                    restore_backup.restore(archive,self.base)
                self.assertFalse(list(self.base.glob('已恢复-*')))
