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

    def test_region_uses_two_verified_images_only_after_send(self):
        import base64
        row=lib.read(self.uid)
        area=dict(key='a'*36,box=[.15,.35,.42,.47],page=2,caption='图 3')
        item=dict(id=self.uid,version=row['version'],rev=row['rev'],folder='世界模型',region=area,page=2)
        images=[b'\xff\xd8\xff'+label+b'\xff\xd9' for label in [b'full',b'detail']]
        frames=['data:image/jpeg;base64,'+base64.b64encode(b).decode() for b in images]
        reply=json.dumps(dict(local='预测器',whole='接收动作输入',inference='假设',limits='非因果'))
        def turn(n):
            self.c.pin(self.sid,n)
            ctx=self.c.context(self.sid,n)
            self.assertEqual(ctx['region']['pages'],[2])
            self.assertNotIn('base64',json.dumps(ctx))
            return ctx['imageRequest']
        def ask(token):
            return self.c.request(self.sid,dict(action='_region',token=token),self.signal)
        with patch.object(engine,'run',return_value=reply) as run:
            self.assertTrue(self.call('Reading',session=self.sid,stamp=1,reading=item,frames=frames)['linked'])
            self.assertTrue(self.call('Reading',session=self.sid,stamp=2,reading=item)['linked'])
            token=turn('first')
            self.call('Poll',session=self.sid,folder='新目录')
            run.assert_not_called()
            self.assertEqual(ask(token)['observation']['local'],'预测器')
            self.assertEqual(run.call_args.kwargs['images'],images)
            with self.assertRaises(ValueError):ask(token)
            self.assertEqual(ask(turn('again'))['observation']['model'],'demo')
            run.assert_called_once()
            self.assertFalse(self.c.read)
            self.assertFalse(self.c.observations)
            self.assertIsNone(self.c.pending)
            self.assertEqual(self.direct('read',ids=[self.uid])['folder'],'世界模型')
            with self.assertRaises(ValueError):self.direct('read',ids=[self.uid],folder='新目录')
            self.call('Reading',session=self.sid,stamp=3,reading=None)
            self.c.pin(self.sid,'cleared')
            self.assertIsNone(self.c.context(self.sid,'cleared'))
            with self.assertRaises(ValueError):self.direct('read',ids=[self.uid])
            self.assertFalse(self.call('Reading',session=self.sid,stamp=4,reading=item)['linked'])
            self.call('Reading',session=self.sid,stamp=5,reading=item,frames=frames)
            queued=turn('queued')
            self.update(lib.read(self.uid),state='已撤回')
            with self.assertRaises(ValueError):ask(queued)
            run.assert_called_once()

    def test_region_rejects_invalid_images_boxes_and_foreign_pages(self):
        row=lib.read(self.uid)
        area=dict(key='a'*36,box=[0,0,1,1],page=2)
        item=dict(id=self.uid,version=row['version'],rev=row['rev'],folder='世界模型',region=area)
        frames=['data:image/jpeg;base64,/9j//9k=']*2
        for invalid in [[0,0,1,1.2],[0,0,0,.4],[0,False,.2,.9],[-1,0,1,1]]:
            with self.assertRaises(ValueError):
                self.call('Reading',session=self.sid,stamp=1,reading=dict(item,region=dict(area,box=invalid)),frames=frames)
        for bad in [[],frames[:1],frames*2,['data:image/jpeg;base64,AAAA']*2,['file:///a']*2]:
            with self.assertRaises(ValueError):
                self.call('Reading',session=self.sid,stamp=1,reading=item,frames=bad)
        with patch.object(engine,'run') as run:
            other=dict(item,region=dict(area,source='b'*16,version=1))
            self.call('Reading',session=self.sid,stamp=2,reading=other,frames=frames)
            self.c.pin(self.sid,'foreign')
            with self.assertRaises(ValueError):self.c.context(self.sid,'foreign')
            run.assert_not_called()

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
