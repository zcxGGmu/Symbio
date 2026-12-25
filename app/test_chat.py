"""Scene conversations on a temporary store. Mock only the DSH process boundary."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import threading
import unittest
from unittest.mock import patch
import uuid

import conversations as chats
import desk
from desk import action as act
import dialogue
import test_v2 as base
import test_remote as remote
from restore_backup import restore


def opened(scene='read',practice=False,**kw):
    return act(dict(op='chatOpen',scene=scene,practice=practice,**kw))


def ref(t,kind='task'):
    return dict(base.rid(t),kind=kind)


def request(x,op,**kw):
    return dict(base.rid(x),scene=x['scene'],practice=x['practice'],op=op,**kw)


def prepare(x,text='请继续',refs=()):
    d=request(x,'chatPreview',text=text,attach=list(refs))
    p=act(d)
    return p,dict(d,op='chatSend',ticket=p['ticket'])


def send(x,*args,**kw):
    return act(prepare(x,*args,**kw)[1])


def respond(route,prompt,native,progress):
    progress('本轮回复')
    return '本轮回复',native or dict(id='session-'+str(uuid.uuid4()),bucket='work',archive='bmF0aXZl')


class SceneChat(unittest.TestCase):
    write=remote.Remote.write
    card=remote.Remote.card

    def setUp(self):
        remote.Remote.setUp(self)
        p=patch.object(dialogue,'run',side_effect=respond)
        self.process=p.start()
        self.addCleanup(p.stop)

    def test_empty_open_and_preview_never_create_personal_records(self):
        for scene in desk.SCENES:
            x=opened(scene)
            self.assertFalse(x['history'] or x['sessionId'] or x['turns'])
            p,_=prepare(x)
            self.assertIn(desk.SCENES[scene]['name'],p['instructions'])
            self.assertIn(desk.SCENES[scene]['scope'],p['instructions'])
            self.assertIn(desk.SCENES[scene]['voice'],p['instructions'])
        self.assertFalse(desk.DATA.exists())
        self.process.assert_not_called()

    def test_separate_scene_bindings_and_separate_practice(self):
        ids=set()
        for practice in (False,True):
            for scene in desk.SCENES:
                x=send(opened(scene,practice),scene+str(practice))
                ids.add(x['sessionId'])
                self.assertEqual(x['scene'],scene)
                self.assertEqual(x['practice'],practice)
                self.assertEqual(opened(scene,practice),x)
                self.assertNotIn('archive',json.dumps(x))
                self.assertNotIn('fake-secret',json.dumps(x))
        self.assertEqual(len(ids),2*len(desk.SCENES))
        self.assertNotIn('turns',json.dumps(base.state()))
        self.assertEqual(self.process.call_count,2*len(desk.SCENES))

    def test_native_resume_new_and_history(self):
        a=send(opened(),'虚构的代号')
        b=send(opened(),'再说一遍')
        self.assertEqual(a['sessionId'],b['sessionId'])
        self.assertEqual(self.process.call_args.args[2]['id'],a['sessionId'])
        self.assertEqual(self.process.call_args.args[1],'再说一遍')
        blank=act(request(b,'chatNew'))
        self.assertFalse(blank['sessionId'] or blank['turns'] or blank['blocked'])
        other=send(blank,'另一本书')
        self.assertIsNone(self.process.call_args.args[2])
        self.assertNotEqual(other['sessionId'],b['sessionId'])
        back=act(request(other,'chatSelect',target=a['id']))
        self.assertEqual(opened()['sessionId'],a['sessionId'])
        self.assertEqual(back['turns'],b['turns'])
        self.assertEqual([h['count'] for h in back['history']],[2,1])
        with self.assertRaises(ValueError):prepare(b)

    def test_cannot_move_a_session_or_preview_between_zones_or_scenes(self):
        x=send(opened())
        for other in [opened('film'),opened('read',True)]:
            with self.assertRaises(ValueError):act(request(other,'chatSelect',target=x['id']))
        _,ticket=prepare(opened('film'))
        for swap in [dict(scene='review'),dict(practice=True)]:
            with self.assertRaises(ValueError):act(dict(ticket,**swap))
        with self.assertRaises(ValueError):opened('../read')

    def test_explicit_task_and_live_memory_only(self):
        card=self.card('read')
        note=base.note('read','只有允许的线索')
        extra=base.note('read','未选中的内容')
        x=opened()
        prompt=prepare(x)[0]['prompt']
        self.assertEqual(prompt,'请继续')
        refs=[ref(card),ref(note,'memory')]
        p,_=prepare(x,refs=refs)
        for text in [card['title'],note['rule'],card['fields'][0]]:self.assertIn(text,p['prompt'])
        for text in [card['source'],extra['rule']]:self.assertNotIn(text,p['prompt'])
        x=send(x,refs=refs)
        self.assertEqual(x['turns'][0]['materials'],p['prompt'])
        self.assertFalse(x['restricted'])
        self.assertEqual(prepare(x)[0]['prior'],1)

    def test_invalid_references(self):
        card=self.card('video')
        note=base.note('read','还没批准',False)
        other=base.note('career','别的场景')
        local=ref(self.card('read'))
        for refs in [[ref(card)],[ref(note,'memory')],[ref(other,'memory')],[local,local],
                     [local]*5,[dict(local,rev=88)],[dict(local,kind='file')]]:
            with self.assertRaises(ValueError):prepare(opened(),refs=refs)
        self.process.assert_not_called()

    def test_stop_replaying_changed_task(self):
        t=self.card('read')
        x=send(opened(),refs=[ref(t)])
        t=act(dict(t,op='save',next='改写任务范围'))
        self.assertIn('任务',opened()['blocked'])
        with self.assertRaises(ValueError):prepare(x)
        fresh=act(request(x,'chatNew'))
        self.assertFalse(fresh['blocked'])
        self.assertNotIn(t['title'],prepare(fresh)[0]['prompt'])

    def test_revoked_memory_freezes_previous_session(self):
        m=base.note('read','记得核对页码')
        x=send(opened(),refs=[ref(m,'memory')])
        act(dict(base.rid(m),op='decide',status='停用'))
        self.assertTrue(opened()['blocked'])
        with self.assertRaises(ValueError):prepare(x)
        self.assertEqual(opened()['turns'],x['turns'])

    def test_grant_follows_summary_and_withdrawal(self):
        t=base.task('read','绝不自动共享的标题')
        offer=base.send(t,'video')
        with self.assertRaises(ValueError):prepare(opened('video'),refs=[ref(offer)])
        accepted=base.move(offer,'accept')
        x=send(opened('video'),refs=[ref(accepted)])
        self.assertTrue(x['restricted'])
        body=x['turns'][0]['materials']
        self.assertIn('可见摘要',body)
        self.assertNotIn(t['title'],body)
        base.move(accepted,'withdraw')
        self.assertTrue(opened('video')['blocked'])
        with self.assertRaises(ValueError):prepare(x)

    def test_ticket_tampering_and_failure_do_not_commit(self):
        first=send(opened())
        _,d=prepare(first)
        with self.assertRaises(ValueError):act(dict(d,text='未经核对的变更'))
        with self.assertRaises(ValueError):act(d)
        self.process.side_effect=ValueError('网络不可达')
        with self.assertRaisesRegex(ValueError,'网络不可达'):send(first)
        self.assertEqual(opened(),first)
        self.assertFalse(chats.RUNNING)

    def test_reject_different_native_session(self):
        x=send(opened())
        self.process.side_effect=lambda r,p,n,s:respond(r,p,None,s)
        with self.assertRaisesRegex(ValueError,'身份'):send(x)
        self.assertEqual(opened(),x)

    def test_inflight_authorization_change_drops_new_turn(self):
        note=base.note('read','有效内容')
        def changed(*args):
            act(dict(base.rid(note),op='decide',status='停用'))
            return respond(*args)
        self.process.side_effect=changed
        with self.assertRaises(ValueError):send(opened(),refs=[ref(note,'memory')])
        self.assertFalse(opened()['history'] or chats.RUNNING)

    def test_pending_scope_and_duplicate_submit(self):
        started,finish=threading.Event(),threading.Event()
        def slow(route,prompt,native,progress):
            progress('一段文字')
            started.set()
            if not finish.wait(4):raise TimeoutError()
            return respond(route,prompt,native,progress)
        self.process.side_effect=slow
        _,d=prepare(opened())
        with ThreadPoolExecutor(max_workers=1) as pool:
            result=pool.submit(act,d)
            try:
                self.assertTrue(started.wait(3))
                self.assertEqual(opened(progress=True)['pending']['answer'],'一段文字')
                self.assertFalse(opened('invest',progress=True)['pending'])
                self.assertFalse(opened(practice=True)['pending'])
                with self.assertRaises(ValueError):act(d)
            finally:finish.set()
            self.assertEqual(len(result.result()['turns']),1)
        self.assertFalse(opened(progress=True).get('partial'))

    def test_model_change_requires_fresh_session(self):
        x=send(opened())
        self.write(model='new-model')
        with self.assertRaisesRegex(ValueError,'切换'):prepare(x)
        new=send(act(request(x,'chatNew')))
        self.assertEqual(new['route']['model'],'new-model')

    def test_backup_restore_preserves_binding_and_separates_zones(self):
        x=send(opened())
        send(opened('read',True),'不在正式备份')
        backup=act(dict(op='backup'))
        self.assertEqual(backup['count'],1)
        isolated=restore(Path(backup['path']),desk.DATA/'recovered')
        with patch.object(desk,'DATA',isolated):
            self.assertEqual(opened(),x)
            self.assertFalse(opened('read',True)['history'])
            self.assertEqual(send(x)['sessionId'],x['sessionId'])

    def test_invalid_native_archive_path_stays_out(self):
        _,v=respond(None,None,None,lambda s:None)
        for key,value in [('bucket','..'),('bucket','../x'),('id','/tmp/fake'),('id','../../fake')]:
            with self.assertRaises(ValueError):dialogue.restore(desk.DATA,dict(v,**{key:value}))
        self.assertFalse(desk.DATA.exists())


if __name__=='__main__':unittest.main()
