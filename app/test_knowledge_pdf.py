import json
from pathlib import Path
import time
from unittest.mock import patch

import desk
import knowledge as lib
import knowledge_pdf as pdf
import restore_backup
from test_knowledge_session import SessionBase

URL='https://arxiv.org/pdf/2506.09985v1'
RAW=b'%PDF-1.7\nsample'
OUTPUT=dict(pages=[dict(ocr=False,lines=[['Figure 3 shows other results.',.12,.14],['正文',.17,.2]]),
                   dict(ocr=False,lines=[['Figure 3: Overview',.45,.46],['说明',.48,.50]]),
                   dict(ocr=True,lines=[['表 2：对照试验']])],
            author='作者',title='一篇论文',links=['https://github.com/group/source'])


class Papers(SessionBase):
    def inspect(self):
        self.call('Folder',path='记忆')
        token=self.propose('inspect',folder='记忆',url=URL.replace('/pdf/','/abs/'))
        self.assertEqual(self.c.pending['url'],URL)
        with patch('knowledge_web.request',return_value=(RAW,'application/pdf',URL)),patch.object(
                pdf,'process',return_value=json.dumps(OUTPUT).encode()):
            self.decide(token)
            for _ in range(100):
                if self.c.pending:break
                time.sleep(.01)
        shown=self.call('Poll',session=self.sid)['pending']
        self.assertNotIn('raw',json.dumps(shown))
        meta=shown['data']['origin']
        self.assertEqual(meta['pages'],3)
        self.assertEqual(meta['ocr'],[3])
        self.assertEqual([f['page'] for f in meta['figures']],[2,3])
        dest=pdf.path(meta['digest'])
        self.assertFalse(dest.exists())
        return shown,dest

    def test_approved_and_restored(self):
        p,dest=self.inspect()
        key=self.decide(p['token'])['id']
        self.assertEqual(dest.read_bytes(),RAW)
        with patch.object(pdf,'process',return_value=b'img') as read:
            self.assertIn('jpeg',self.call('Page',id=key,version=1,page=2)['image'])
            read.assert_called_once_with(RAW,2)
            for page in (0,4,True):
                with self.assertRaises(ValueError):self.call('Page',id=key,version=1,page=page)
            with self.assertRaises(ValueError):self.call('Page',id=key,version=1,page=2,practice=True)
        archive=desk.backup()
        recovered=restore_backup.restore(Path(archive['path']),desk.DATA/'restored')
        with patch.object(desk,'DATA',recovered):
            self.assertEqual(pdf.path(dest.stem).read_bytes(),RAW)
        dest.write_bytes(RAW+b'changed')
        with self.assertRaises(ValueError):self.call('Page',id=key,version=1,page=2)

    def test_rejected_and_failed(self):
        p,dest=self.inspect()
        self.call('Decide',session=self.sid,token=p['token'],approve=False)
        self.assertFalse(dest.exists())
        with self.assertRaises(ValueError):
            with pdf.attach(p['data'],RAW):
                raise ValueError('保存失败')
        self.assertFalse(dest.exists())
        self.assertFalse(self.call('List')['rows'])
        with self.assertRaises(ValueError):pdf.path('../private')
