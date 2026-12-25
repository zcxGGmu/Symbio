import json
import time
from unittest.mock import patch

import engine
import knowledge as lib
import knowledge_pdf as pdf
import knowledge_lens as lens
from test_knowledge_session import SessionBase
from test_knowledge_pdf import OUTPUT, RAW, URL


def route(images=True):
    model=dict(id='demo',input=['text','image'] if images else ['text'])
    return dict(info=dict(provider='example',model='demo',configured=True),
                patch=[dict(id='llm-pi-ai',config=dict(providers=dict(example=dict(models=[model]))))])


class Lens(SessionBase):
    def setUp(self):
        super().setUp()
        with patch.object(pdf,'process',return_value=json.dumps(OUTPUT).encode()):
            paper=pdf.extract(RAW,URL)
        with lib.writing(),pdf.attach(paper,RAW):
            self.uid=lib.capture(dict(paper,subject='世界模型'),original=True)['id']
        self.args=dict(folder='世界模型',ids=[self.uid],pages=[2])
        self.response=json.dumps(dict(pages=[dict(page=2,visible='标签',estimate='无',limits='边界')]))
        for obj,name,value in [(engine.model_selection,'resolve',route()),(pdf,'process',b'\xff\xd8raster')]:
            mock=patch.object(obj,name,side_effect=route) if name=='resolve' else patch.object(obj,name,return_value=value)
            mock.start()
            self.addCleanup(mock.stop)

    def test_reject_and_scope(self):
        for pages in [[],[1,1],[1,2,3,4],[0]]:
            with self.assertRaises(ValueError):
                self.c.prepare(self.sid,dict(self.args,action='vision',plan='读',pages=pages))
        with patch.object(engine,'generate') as run:
            token=self.propose('vision',**self.args)
            view=self.call('Poll',session=self.sid)['pending']
            self.assertNotIn('ticket',json.dumps(view))
            self.assertNotIn('raw',view)
            self.call('Decide',token=token,session=self.sid,approve=False)
            run.assert_not_called()
            self.assertFalse(self.c.read)

    def test_authorized_images_report_and_correction(self):
        with patch.object(engine,'run',return_value=self.response) as run:
            token=self.propose('vision',**self.args)
            self.decide(token,chosen=[self.uid])
            for _ in range(100):
                if self.result:break
                time.sleep(.01)
            self.assertEqual(run.call_args.kwargs['images'],[b'\xff\xd8raster'])
            self.assertEqual(self.result[0]['observations'][0]['visible'],'标签')
        data=dict(folder='世界模型',ids=[self.uid],title='研究')
        report=self.decide(self.propose('report',body='解读 [1:f3]',**data))
        row=lib.read(report['id'])
        self.assertEqual(lib.version(row)['observations'][0]['page'],2)
        self.assertNotIn('observations',self.call('List')['rows'][0])
        with self.assertRaises(ValueError):
            self.c.prepare(self.sid,dict(data,action='report',plan='报告',body='越界 [1:p1]'))

    def test_invalid_images_and_stale(self):
        with patch.object(engine.model_selection,'resolve',return_value=route(False)):
            with self.assertRaisesRegex(ValueError,'图片输入'):
                self.c.prepare(self.sid,dict(self.args,action='vision',plan='读'))
        p=self.c.prepare(self.sid,dict(self.args,action='vision',plan='读'))
        p['raw']['images']=[b'altered']
        with self.assertRaisesRegex(ValueError,'不一致'):lens.run(p)
        with patch.object(lens,'run',return_value=dict(pages=[dict(page=1)])):
            with self.assertRaises(ValueError):lens.observe(p)
        token=self.propose('vision',**self.args)
        self.update(lib.read(self.uid),state='已撤回')
        with self.assertRaises(ValueError):self.decide(token,chosen=[self.uid])
