"""Isolated production tests. The model is never contacted."""
from datetime import date, timedelta
from pathlib import Path
import io
import json
import tempfile
import time
import unittest
from unittest.mock import patch

import desk
import production
import restore_backup
import studio_ai
import studio_render


SHOT=dict(title='合上书',line='用自己的话复述。',visual='书桌',seconds=2,
          op='book',motion='still',palette='jade',locked=False)


def action(op,task=None,**kw):
    if task:kw.update(id=task['id'],rev=task['rev'])
    return desk.action(dict(kw,op=op))


class Production(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        ctx=patch.object(desk,'DATA',Path(tmp.name))
        ctx.start()
        self.addCleanup(ctx.stop)
        self.media=action('save',scene='media',title='测试母稿',text='口播',fields=['读者','依据','',''],
                          step='母稿',state='进行中')
        self.inbox=action('deliver',self.media,to='video',summary='只传这段口播',purpose='横竖版',
                          until=(date.today()+timedelta(days=2)).isoformat())
        self.video=action('transition',self.inbox,actor='video',move='accept')

    def plan(self,shots=None):
        return action('makerPlan',self.video,version=0,shots=shots or [SHOT])

    def test_voice_order_bound_to_script_and_current_file(self):
        v=self.plan()
        order=action('makerVoiceOrder',self.video,version=v['rev'])
        self.assertEqual(order['brief']['transcript'][0]['text'],SHOT['line'])
        self.assertFalse(order['ready'])
        with self.assertRaises(ValueError):
            action('makerReceive',self.video,version=v['rev'],order=order['key'])
        path=Path(order['directory'])/'旁白.wav'
        path.write_bytes(b'fixture')
        with patch.object(studio_render,'probe',return_value={'streams':[{'codec_type':'audio'}]}), \
             patch.object(studio_render,'waveform',return_value=dict(length=2)):
            v=action('makerReceive',self.video,version=v['rev'],order=order['key'])
        view=action('makerOpen',self.video)
        token=view['voiceUrl'].split('/')[2]
        self.assertEqual(production.stream(token,'voice.wav').read_bytes(),b'fixture')
        with self.assertRaises(ValueError):production.stream(token,'H.mp4')
        v=action('makerDetach',self.video,slot='voice',version=v['rev'])
        with self.assertRaises(ValueError):production.stream(token,'voice.wav')
        v=action('makerPlan',self.video,version=v['rev'],shots=[dict(SHOT,line='换稿')])
        with self.assertRaises(ValueError):
            action('makerReceive',self.video,version=v['rev'],order=order['key'])

    def test_still_pass_and_approval(self):
        v=self.plan([dict(SHOT,generator='svd',seed=1,bucket=25,prompt='A book')])
        with self.assertRaises(ValueError):
            action('makerStills',self.video,version=v['rev'])
        fake={'0':{'image':{'sha256':'abc'}}}
        key='4'*64
        def make_still(folder,shots,sources,cache,*args,on_asset):
            cache.mkdir(parents=True)
            file=cache/(key+'.png')
            file.write_bytes(b'fixture')
            on_asset(0,'image',key,studio_render.digest(file))
            return {},fake,{}
        with patch.object(studio_render,'tools',return_value={'ready':True}), \
             patch('studio_comfy.materialize',side_effect=make_still) as draw:
            action('makerStills',self.video,version=v['rev'],approved=True)
            for _ in range(100):
                if not production.ACTIVE:break
                time.sleep(.01)
            v=action('makerOpen',self.video)
            self.assertEqual(draw.call_args.args[1][0]['generator'],'sdxl')
            self.assertEqual(v['phase'],'draft')
            self.assertEqual(v['stills'],fake)
            token=v['assetUrl'].split('/')[2]
            frame=production.stream(token,'shot0.png')
            self.assertEqual(frame.read_bytes(),b'fixture')
            for invalid in ('shot0.mp4','shot1.png','H.mp4','../shot0.png','shot00.png'):
                with self.assertRaises(ValueError):production.stream(token,invalid)
            frame.write_bytes(b'changed')
            with self.assertRaises(ValueError):production.stream(token,'shot0.png')
            frame.write_bytes(b'fixture')
            self.assertFalse(v.get('report'))
            self.assertEqual(v['shots'][0]['generator'],'svd')
            with self.assertRaises(ValueError):
                action('makerStart',self.video,version=v['rev'],approved=True,options={'timing':'whisperx'})
            action('makerPlan',self.video,version=v['rev'],shots=[SHOT])
            with self.assertRaises(ValueError):production.stream(token,'shot0.png')

    def test_reject_arbitrary_tool_and_timings(self):
        for shot in (dict(SHOT,op='shell'),dict(SHOT,seconds=True),dict(SHOT,seconds=-1),
                     dict(SHOT,path='/tmp'),dict(SHOT,motion='random')):
            with self.assertRaises(ValueError):self.plan([shot])
        with self.assertRaises(ValueError):self.plan([dict(SHOT,seconds=60)]*11)
        self.assertEqual(studio_ai.parse_answer(json.dumps({'shots':[SHOT]})),[SHOT])

    def test_ticket_scope_and_local_repair(self):
        prompt,ctx=studio_ai.compose(dict(self.video,mode='plan'))
        self.assertIn('只传这段口播',prompt)
        self.assertNotIn('测试母稿',prompt)
        self.assertEqual(ctx['scene'],'video')
        old=[SHOT,dict(SHOT,locked=True)]
        new=[dict(SHOT,op='note'),dict(SHOT,op='steps')]
        with patch('engine.generate',return_value=json.dumps(dict(shots=new))) as execute:
            r=action('studioGenerate',self.video,mode='change',shots=old,selected=0)
            self.assertEqual(r['shots'],[new[0],old[1]])
            with self.assertRaises(ValueError):
                action('studioGenerate',self.video,mode='change',shots=old,selected=1)
            execute.assert_called_once()
        with self.assertRaises(ValueError):action('studioGenerate',self.video,mode='plan')

    def test_lock_check_stale_edit_and_reordering(self):
        v=self.plan([dict(SHOT,locked=True),dict(SHOT,title='举例')])
        with self.assertRaises(ValueError):self.plan()
        with self.assertRaises(ValueError):
            action('makerPlan',self.video,version=v['rev'],shots=[dict(SHOT,title='改变')])
        with self.assertRaises(ValueError):action('makerMove',self.video,version=v['rev'],index=1,target=0)
        action('makerPlan',self.video,version=v['rev'],shots=[SHOT,v['shots'][1]])
        v=production.load(self.video['id'])
        v['files']['1']='0123456789abcdef.jpg'
        production.save(v)
        moved=action('makerMove',self.video,version=v['rev'],index=1,target=0)
        self.assertEqual(moved['shots'][0]['title'],'举例')
        self.assertIn('0',moved['files'])

    def test_zone_backup_and_revocation(self):
        self.plan()
        action('makerProfile',practice=True,name='练习频道',style='克制',version=0)
        self.assertEqual(action('makerProfileGet')['name'],'我的频道')
        with self.assertRaises(ValueError):action('makerExample')
        restored=restore_backup.restore(Path(action('backup')['path']),desk.DATA)
        self.assertTrue((Path(restored)/'创作'/(self.video['id']+'.json')).is_file())
        action('transition',self.video,actor='media',move='withdraw',reason='测试')
        with self.assertRaises(ValueError):action('makerOpen',self.video)

    def test_channel_gates(self):
        with self.assertRaises(ValueError):
            action('makerBind',self.media,version=0,channel='B 站',video=self.video['id'])
        with self.assertRaises(ValueError):
            action('makerChannel',self.media,version=0,channel='抖音',checked=True,account='测试',title='测试')
        v=action('makerChannel',self.media,version=0,channel='小红书',checked=True,account='测试',title='标题',copy='正文')
        self.assertNotIn('url',v['channels']['小红书'])
        t=desk.save(dict(self.media,text='修改母稿'))
        self.assertFalse(action('makerOpen',t)['channels']['小红书']['checked'])
        with self.assertRaises(ValueError):action('makerPackage',t,version=v['rev'],channel='小红书')
        with self.assertRaises(ValueError):action('makerOpen',self.video)

    def test_local_identities_calendar_and_metrics(self):
        args=dict(channel='小红书',checked=True,account='示例',title='标题',copy='正文',
                  schedule='2027-01-01T12:00',url='https://example.org/post/1')
        action('makerChannel',self.media,version=0,metric='10',window='24',**args)
        action('makerChannel',self.media,version=1,metric='20',window='72',**args)
        rows=action('makerCalendar',self.media)['rows']
        self.assertEqual(set(rows[0]['stats']),{'24','72'})
        other=action('makerProfile',version=0,create=True,name='第二频道',style='简短')
        self.assertNotEqual(other['current'],'default')
        second=action('save',scene='media',title='另一篇',fields=['']*4,step='选题',state='进行中')
        self.assertEqual(action('makerCalendar',second)['rows'],[])
        action('makerSelect',version=other['rev'],key='default')
        with self.assertRaises(ValueError):
            action('save',scene='media',title='过期选择',fields=['']*4,identity=other['current'],step='选题',state='进行中')
        args['url']='https://example.org/post/2'
        changed=action('makerChannel',self.media,version=2,metric='30',window='24',**args)
        self.assertEqual(set(changed['channels']['小红书']['stats']),{'24'})

    @unittest.skipUnless(studio_render.tools()['StudioArt'],'StudioArt not built')
    def test_text_and_cover_do_not_require_video(self):
        v=action('makerChannel',self.media,version=0,channel='小红书',checked=True,
                 title='一页笔记',account='读书',copy='写下今天的发现。')
        out=Path(action('makerPackage',self.media,version=v['rev'],channel='小红书')['directory'])
        self.assertEqual(studio_render.probe(out/'封面.png')['streams'][0]['height'],1440)
        self.assertIn('一页笔记',(out/'平台稿.txt').read_text())
        self.assertFalse((out/'成片.mp4').exists())

    def test_guard_approval_and_invalid_slot(self):
        v=self.plan()
        with self.assertRaises(ValueError):action('makerStart',self.video,version=v['rev'])
        with self.assertRaises(ValueError):action('makerStart',self.video,approved=True,version=v['rev'],final=True)
        with self.assertRaises(ValueError):
            production.upload(dict(self.video,practice='0',version=v['rev'],slot='../',ext='png',size=2),io.BytesIO(b'xx'))
        v['phase']='running'
        self.assertEqual(production.public(v)['phase'],'error')

    def test_captions_are_contiguous(self):
        cues=list(studio_render.captions([dict(SHOT,line='第一句话，第二句话。'*4),SHOT]))
        self.assertEqual(cues[0]['start'],0)
        self.assertEqual(cues[-1]['end'],120)
        self.assertTrue(all(x['end']==y['start'] for x,y in zip(cues,cues[1:])))

    def wait_render(self,v,final=False):
        action('makerStart',self.video,version=v['rev'],approved=True,final=final)
        until=time.monotonic()+120
        while production.ACTIVE and time.monotonic()<until:time.sleep(.08)
        p=action('makerOpen',self.video)
        self.assertEqual(p['phase'],'final' if final else 'proof',p.get('error'))
        return p

    @unittest.skipUnless(all(studio_render.tools().values()),'local production tools unavailable')
    def test_real_dual_render_cache_and_delivery(self):
        v=self.wait_render(self.plan())
        self.assertEqual(v['report']['files']['V']['height'],960)
        self.assertFalse(v['report']['audio'])
        token=v['url'].split('/')[2]
        self.assertTrue(production.stream(token,'H.mp4').is_file())
        v=self.wait_render(v)
        self.assertEqual(v['report']['reused'],2)
        with self.assertRaises(ValueError):production.stream(token,'H.mp4')
        v=self.wait_render(v,True)
        self.assertEqual(v['report']['files']['H']['width'],1920)
        self.assertEqual(v['report']['files']['V']['frames'],60)
        with self.assertRaises(ValueError):
            action('makerAccept',self.video,version=v['rev'],checks=[True]*2,proof='测试')
        done=action('makerAccept',self.video,version=v['rev'],checks=[True]*3,proof='仅测试')
        v=action('makerOpen',done)
        sent=action('makerReply',done,version=v['rev'],receipt='仅本地技术验证')
        self.assertEqual(sent['handoff']['status'],'已回执')
        for i,c in enumerate(('抖音','B 站')):
            p=action('makerBind',self.media,version=i,channel=c,video=done['id'])
            self.assertEqual(p['channels'][c]['format'],'V' if not i else 'H')
        p=action('makerChannel',self.media,version=p['rev'],channel='B 站',checked=True,title='标题',copy='正文',account='A')
        out=action('makerPackage',self.media,channel='B 站',version=p['rev'])
        self.assertTrue((Path(out['directory'])/'成片.mp4').exists())
        (Path(v['directory'])/'captions.srt').write_text('变更')
        with self.assertRaises(ValueError):action('makerPackage',self.media,channel='B 站',version=p['rev'])
        desk.save(dict(self.media,text='上游已经更新'))
        with self.assertRaises(ValueError):production.stream(v['url'].split('/')[2],'V.mp4')
