import json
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

    def test_cancel_and_scope(self):
        for pages in [[],[1,1],[1,2,3,4],[0]]:
            with self.assertRaises(ValueError):
                self.c.prepare(self.sid,dict(self.args,action='vision',plan='读',pages=pages))
        self.signal.unlink()
        with patch.object(engine,'generate') as run:
            with self.assertRaises(ValueError):self.direct('vision',**self.args)
            self.signal.touch()
            self.c.refused=True
            with self.assertRaises(ValueError):self.direct('vision',**self.args)
            run.assert_not_called()
            self.assertFalse(self.c.read)

    def test_automatic_images_report_and_correction(self):
        with patch.object(engine,'run',return_value=self.response) as run:
            result=self.direct('vision',**self.args)
            self.assertNotIn('ticket',json.dumps(result))
            self.assertNotIn('raw',result)
            self.assertEqual(run.call_args.kwargs['images'],[b'\xff\xd8raster'])
            self.assertEqual(result['observations'][0]['visible'],'标签')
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
        def revoke(*args,**kwargs):
            self.update(lib.read(self.uid),state='已撤回')
            return self.response
        with patch.object(engine,'run',side_effect=revoke),self.assertRaises(ValueError):
            self.direct('vision',**self.args)
        self.assertFalse(self.c.read)
        self.assertFalse(self.c.observations)
