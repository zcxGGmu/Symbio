"""No real profile, data, network, subprocess or credentials are needed."""
import copy,json,time,unittest,uuid,zipfile
from pathlib import Path
from unittest.mock import patch,Mock
import boards, native_host as host, desk, dialogue, conversations, test_remote, test_v2
from restore_backup import restore

def read(scene='read',practice=False):
    return desk.action(dict(op='boardOpen',scene=scene,practice=practice))

def write(b):
    return desk.action(dict(op='boardSave',scene=b['scene'],practice=b['practice'],board=b))

def native():
    return dict(id='session-'+str(uuid.uuid4()),bucket='safe',archive='bmF0aXZl')

class Boards(unittest.TestCase):
    write=test_remote.Remote.write
    card=test_remote.Remote.card
    setUp=test_remote.Remote.setUp

    def worker(self,scene='read'):
        w=host.Web(scene,False,'http://127.0.0.1:18762')
        self.addCleanup(w.close)
        return w

    def test_all_scene_boards(self):
        for zone in [False,True]:
            for scene in desk.SCENES:
                b=read(scene,zone)
                b['notes']['note']=scene+str(zone)
                b['checks']=[['检查',True]]
                self.assertEqual(write(b)['rev'],1)
        for zone in [False,True]:
            for scene in desk.SCENES:
                b=read(scene,zone)
                self.assertEqual(b['notes']['note'],scene+str(zone))
                self.assertEqual(b['checks'],[['检查',True]])

    def test_read_no_files(self):
        b=read()
        self.assertEqual(b['rev'],0)
        self.assertEqual(boards.validate(b),b)
        self.assertFalse(desk.DATA.exists())

    def test_reject_stale_and_foreign_writes(self):
        b=read()
        write(b)
        with self.assertRaises(ValueError):write(b)
        for fields in [dict(scene='review'),dict(practice=True)]:
            req=dict(op='boardSave',scene='read',board=read())
            with self.assertRaises(ValueError):desk.action(dict(req,**fields))

    def test_reject_invalid_grid(self):
        for row in [['native',1,0,7,10],['work',0,0,5,7],['native',0,0,0,9],
                    ['native',1.2,3,7,10],['native',0,0,7,5],['file',0,0,6,9]]:
            b=copy.deepcopy(read())
            b['wide'][0]=row
            with self.assertRaises(ValueError):write(b)
        b=read()
        b['small'].pop()
        with self.assertRaises(ValueError):write(b)
        b=read()
        b['notes']['other']='not a note'
        with self.assertRaises(ValueError):write(b)

    def test_quotes_omit_path_and_disallow_cross_scene_or_inactive(self):
        q=self.card('read')
        d=dict(op='nativeQuote',scene='read',ref=dict(test_v2.rid(q),kind='task'))
        p=desk.action(d)['prompt']
        self.assertIn(q['title'],p)
        self.assertNotIn(q['source'],p)
        with self.assertRaises(ValueError):desk.action(dict(d,scene='video'))
        approved=test_v2.note('read','已核对内容')
        pending=test_v2.note('read','待核对',False)
        d['ref']=dict(test_v2.rid(approved),kind='memory')
        self.assertIn('已核对内容',desk.action(d)['prompt'])
        d['ref']=dict(test_v2.rid(pending),kind='memory')
        with self.assertRaises(ValueError):desk.action(d)

    def test_handoff_cannot_travel_outside_checked_chat(self):
        h=test_v2.move(test_v2.send(self.card('video'),'read'),'accept')
        with self.assertRaises(ValueError):
            desk.action(dict(op='nativeQuote',scene='read',ref=dict(test_v2.rid(h),kind='task')))

    def test_web_route_uses_isolated_model_credentials_and_read_only(self):
        for scene in desk.SCENES:
            w=self.worker(scene)
            info,items=host.make_route(scene,w.store,w.tmp,'http://127.0.0.1:18761','','')
            self.assertEqual(info['model'],'v4')
            self.assertNotIn('fake-secret',json.dumps(items))
            self.assertNotIn('fake-credential-never-open',json.dumps(items))
            selected={p['id']:p for p in items if 'id' in p}
            self.assertEqual(selected['permission']['config']['defaultPreset'],'read-only')
            self.assertIn(desk.SCENES[scene]['voice'],selected['system-prompt']['config']['personaPrefix'])
            self.assertEqual(selected['llm-pi-ai']['isolate'],items[1]['insert'][0]['isolate'])
            self.assertNotIn('tool-bash',json.dumps(selected['preset-standard']))
            self.assertTrue(selected['llm-deepseek-account']['disabled'])

    def test_knowledge_profile_has_no_repository_recorder(self):
        for scene in ('knowledge','review'):
            w=self.worker(scene)
            _,patches=host.make_route(scene,w.store,w.tmp,w.origin,'','')
            disabled={p['id'] for p in patches if p.get('disabled')}
            self.assertEqual('workspace-changes' in disabled,scene=='knowledge')
            if scene=='knowledge':
                self.assertTrue({'tool-fs','tool-bash','tool-web','agent-instructions'}<=disabled)

    def test_single_use_launch_and_expiration(self):
        w=self.worker()
        w.ready=True
        w.proc=Mock()
        w.proc.poll.return_value=None
        w.token='example'
        try:
            with patch.dict(host.PASSES,{'expired':(0,w),'ok':(time.monotonic()+5,w)}):
                self.assertFalse(host.redirect('expired'))
                self.assertEqual(host.redirect('ok'),'http://127.0.0.1:'+str(w.port)+'/?token=example')
                self.assertFalse(host.redirect('ok'))
        finally:w.proc=None

    def test_separate_ports(self):
        expected={'review':(28770,28777),'read':(28771,28778),'invest':(28772,28779),
                  'video':(28773,28780),'career':(28774,28781),'film':(28775,28782),
                  'radar':(28776,28783),'media':(28784,28785),'knowledge':(28786,28787),
                  'inspiration':(28788,28789)}
        self.assertEqual(set(expected),set(desk.SCENES)|{'knowledge'})
        for scene,ports in expected.items():
            for practice in [False,True]:
                w=host.Web(scene,practice,'http://127.0.0.1:18762')
                self.assertEqual(w.port,ports[practice])
                w.close()
        self.assertEqual(host.origins().split(),['http://127.0.0.1:'+str(i) for i in range(28770,28790)])

    def test_inspiration_backup_restores_notes_and_both_chats(self):
        scene='inspiration'
        board=read(scene)
        board['notes']['note']='雨天的伞'
        write(board)
        chat=conversations.blank(scene)
        conversations.save(chat,[])
        w=self.worker(scene)
        dialogue.restore(w.store,native())
        w.flush()
        backup=Path(desk.action(dict(op='backup'))['path'])
        folder=restore(backup,desk.DATA.parent/'recovery')
        with patch.object(desk,'DATA',folder):
            self.assertEqual(read(scene)['notes'],board['notes'])
            self.assertEqual(conversations.load(scene,chat['id']),chat)
            self.assertEqual(host.logs(self.worker(scene).disk)[0].read_bytes(),b'native')

    def test_legacy_copy_respects_refs_and_route_and_never_changes_original(self):
        w=self.worker()
        route=desk.engine.status()
        ok=conversations.blank('read')
        ok.update(native=native(),route=route)
        conversations.save(ok,[])
        for patch_data in [{'links':[{'kind':'task'}]},{'route':dict(route,model='old')}]:
            other=dict(ok,id='',native=native(),**patch_data)
            conversations.save(other,[])
        before={p:p.read_bytes() for p in desk.DATA.rglob('*.json')}
        w.restore(route)
        self.assertEqual(w.focus,ok['native']['id'])
        self.assertEqual(len(host.logs(w.store)),1)
        self.assertEqual(before,{p:p.read_bytes() for p in desk.DATA.rglob('*.json')})
        w.flush()
        self.assertEqual(host.logs(w.disk)[0].read_bytes(),b'native')

    def test_sync_and_backup_exclude_secrets_and_lock_files(self):
        w=self.worker()
        sid=dialogue.restore(w.store,native())
        p=host.logs(w.store)[0]
        (p.parent/'session.lock').touch()
        w.registry.parent.mkdir(parents=True)
        w.registry.write_text('{}')
        (w.home/'.credentials.yaml').write_text('EXCLUDED')
        w.flush()
        p.write_bytes(b'')
        w.flush()
        self.assertEqual(host.logs(w.disk)[0].read_bytes(),b'native')
        b=read()
        b['notes']['note']='本地笔记'
        write(b)
        test_v2.task('read',practice=True)
        backup=Path(desk.action(dict(op='backup'))['path'])
        with zipfile.ZipFile(backup) as z:
            self.assertFalse(any('credential' in n or 'lock' in n or '练习区' in n for n in z.namelist()))
        folder=restore(backup,desk.DATA.parent/'recovery')
        with patch.object(desk,'DATA',folder):
            w2=self.worker()
            w2.restore(desk.engine.status())
            self.assertEqual(read()['notes'],b['notes'])
            self.assertEqual(w2.focus,sid)
            self.assertEqual(host.logs(w2.store)[0].read_bytes(),b'native')

    def test_native_busy_shutdown_guard(self):
        w=self.worker()
        w.busy=1
        with patch.dict(host.WORKERS,{(False,'read'):w}):
            with self.assertRaises(ValueError):host.stop_all()
            self.assertFalse(w.stopped)

if __name__=='__main__':unittest.main()
