"""共生 · Symbio 3.0. Isolated local regressions. No model or personal files required."""
import json, tempfile, unittest, zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date,timedelta
from pathlib import Path
from unittest.mock import patch
import desk
from desk import action as act,SCENES,pointer
from learning import LESSONS

today=date.today().isoformat()
def rid(x):return {'id':x['id'],'rev':x['rev']}
def task(key='review',title='小结',practice=False):
    return act(dict(op='save',title=title,step=SCENES[key]['steps'][0],state='进行中',
        scene=key,fields=['素材'+key,'','',''],source='来源'+key,practice=practice))
def accept(t,signal='',practice=False):
    d=dict(t,op='save',proof='本人核实',text=t['text'] or '记录了停止条件',state='待验收',signal=signal,practice=practice)
    v=act(d)
    return act(dict(v,op='save',state='已验收',checks=[0,1,2],audited=True,practice=practice))
def note(key,text,approved=True,practice=False,**kw):
    v=dict(op='propose',scene=key,rule=text,evidence='我的记录',practice=practice,**{'except':'条件已变化时除外'})
    m=act(dict(v,**kw))
    return approve(m,practice) if approved else m
def approve(m,practice=False):
    return act(dict(op='decide',status='有效',practice=practice,**rid(m)))
def send(t,key,summary='可见摘要'):
    return act(dict(op='deliver',summary=summary,purpose='请单独复核',until=today,to=key,**rid(t)))
def move(h,op,**kw):
    return act(dict(op='transition',move=op,actor=h['handoff']['origin'] if op=='withdraw' else h['scene'],**rid(h),**kw))
def gen(t):
    with patch.object(desk.engine,'generate',return_value='本地新稿'):
        return act(dict(op='draft',**rid(t)))
def prompt(t,on=True):
    return act(dict(op='preview',remember=on,**rid(t)))['prompt']
def state():return act({'op':'state'})

class Workflows(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        patcher=patch.object(desk,'DATA',Path(folder.name))
        patcher.start()
        self.addCleanup(patcher.stop)
    def test_all_directed_pairs(self):
        rows={k:task(k,'不传的标题'+k) for k in SCENES}
        for k in rows:note(k,'私有标记'+k+'结束')
        pairs=0
        for a,src in rows.items():
            for b in SCENES:
                if a==b:continue
                before=prompt(rows[b])
                mark='私有标记'+a+'结束'
                self.assertNotIn(mark,before)
                msg=send(src,b,a+'分享至'+b)
                with self.assertRaises(ValueError):prompt(msg)
                self.assertNotIn(a+'分享至'+b,prompt(rows[b]))
                work=move(msg,'accept')
                bundle=prompt(work)
                self.assertIn(a+'分享至'+b,bundle)
                self.assertIn('私有标记'+b+'结束',bundle)
                for token in [mark,src['source'],src['title'],src['fields'][0]]:self.assertNotIn(token,bundle)
                move(work,'withdraw')
                with self.assertRaises(ValueError):prompt(work)
                pairs+=1
        self.assertEqual(pairs,len(SCENES)*(len(SCENES)-1))
    def test_all_scene_memory_cases(self):
        n=0
        for k in SCENES:
            t=task(k)
            good=note(k,'正常标记'+k)
            bad=note(k,'错误标记'+k,False)
            expired=note(k,'过期标记'+k)
            expired['until']=(date.today()-timedelta(days=1)).isoformat()
            desk.append('经验',expired)
            for m,expected in [(good,True),(bad,False),(expired,False)]:
                self.assertEqual(m['rule'] in prompt(t),expected)
                self.assertNotIn(m['rule'],prompt(t,False))
                n+=1
        self.assertEqual(n,3*len(SCENES))
    def test_practice_isolation(self):
        t=task('read','虚构',True)
        note('read','专用代号',practice=True)
        self.assertFalse(state()['tasks'] or state()['memories'])
        self.assertNotIn('专用代号',prompt(task('read')))
        self.assertIn('专用代号',act(dict(op='preview',practice=True,**rid(t)))['prompt'])
        with self.assertRaises((KeyError,ValueError)):prompt(t)
        with zipfile.ZipFile(act({'op':'backup'})['path']) as z:
            self.assertFalse(any('练习区' in n or t['id'] in n for n in z.namelist()))
            self.assertIsNone(z.testzip())
    def test_legacy_and_version(self):
        t=accept(task())
        v=desk.append('经验',dict(id=desk.uid(),task=t['id'],version=t['rev'],rule='旧规则',scene='review',
                    status='有效',until=today,**{'except':'例外'}))
        self.assertIn('旧规则',prompt(task()))
        u=act(dict(op='decide',status='候选',note='修正',rule='新规则',evidence='实测',**{'except':'例外'},**rid(v)))
        self.assertNotIn('旧规则',prompt(task()))
        w=approve(u)
        a=act(dict(op='decide',status='候选',restore=1,note='恢复',**rid(w)))
        self.assertEqual(a['rule'],'旧规则')
        self.assertNotIn('旧规则',prompt(task()))
        approve(a)
        self.assertEqual(len(act(dict(op='history',id=v['id']))),5)
    def test_conflict_and_relevance(self):
        note('film','【补集】',topic='缺集',pin=False,tags='缺集')
        with self.assertRaises(ValueError):note('film','重新做',topic='缺集')
        with self.assertRaises(ValueError):note('film','补 集！')
        self.assertNotIn('【补集】',prompt(task('film')))
        self.assertIn('【补集】',prompt(task('film','缺集核查')))
        for i in range(9):note('film','电影档案'+str(i))
        self.assertEqual(len(desk.context(task('film'))),5)
    def test_real_feedback_and_pause(self):
        m=note('review','先核对异常')
        for i in range(2):
            t=accept(gen(task()))
            d=dict(op='vote',memory=m['id'],result='有误',note='反例',**rid(t))
            act(d)
            with self.assertRaises(ValueError):act(d)
        self.assertEqual(state()['memories'][0]['effective'],'自动暂停')
        self.assertNotIn(m['rule'],prompt(task()))
        self.assertNotIn(t['text'],prompt(t))
        fake=accept(task())
        with self.assertRaises(ValueError):act(dict(d,**rid(fake)))
    def test_evolve_all_scenes(self):
        for k in SCENES:
            signal=LESSONS[k][0]
            t=accept(task(k),signal)
            self.assertFalse(state()['patterns'])
            t=accept(task(k),signal)
            p=state()['patterns'][0]
            self.assertEqual(p['scene'],k)
            m=act(dict(p,op='propose',pattern=p['topic'],kind='流程'))
            self.assertFalse(state()['patterns'])
            self.assertNotIn(p['rule'],prompt(task(k)))
            approve(m)
            self.assertIn(p['rule'],prompt(task(k)))
    def test_transitive_withdrawal(self):
        t=task()
        child=accept(move(send(t,'video'),'accept'))
        sub=move(send(child,'film'),'accept')
        m=act(dict(op='propose',task=child['id'],rev=child['rev'],rule='共享经验',**{'except':'例外'}))
        approve(m)
        depends=gen(task('video'))
        self.assertIn(m['id'],depends['used'])
        move(child,'withdraw')
        for old in (sub,depends):
            with self.assertRaises(ValueError):prompt(old)
            with self.assertRaises(ValueError):act(dict(op='export',**rid(old)))
        self.assertNotIn(m['rule'],prompt(task('video')))
        self.assertEqual(state()['memories'][0]['effective'],'来源待核')
    def test_round_trip_cannot_feed_its_own_origin(self):
        first=task('read')
        second=move(send(first,'video'),'accept')
        third=accept(move(send(second,'read'),'accept'))
        memo=approve(act(dict(op='propose',task=third['id'],rev=third['rev'],rule='回流做法',**{'except':'条件改变'})))
        self.assertIn(memo['rule'],prompt(task('read')))
        self.assertNotIn(memo['rule'],prompt(first))
        self.assertEqual(act(dict(op='library',**rid(first))),[])
        with self.assertRaises(ValueError):
            act(dict(op='preview',picks=[rid(memo)],**rid(first)))
        self.assertFalse(gen(first)['grants'])
    def test_stale_source(self):
        source=task()
        msg=send(source,'video')
        act(dict(source,op='save',text='最新更正'))
        with self.assertRaises(ValueError):move(msg,'accept')
    def test_expiry(self):
        msg=send(task(),'video')
        msg['handoff']['until']='2001-01-01'
        msg=desk.append('任务',msg)
        with self.assertRaises(ValueError):move(msg,'accept')
    def test_withdraw_during_model(self):
        w=move(send(task(),'read'),'accept')
        def during(p,**kw):
            move(w,'withdraw')
            return '不应写入'
        with patch.object(desk.engine,'generate',side_effect=during), self.assertRaises(ValueError):gen_direct(w)
        self.assertEqual(desk.read('任务',w['id'])['text'],'')
    def test_change_during_model(self):
        m=note('review','已核实')
        t=task()
        def during(p,**kw):
            act(dict(op='decide',status='停用',**rid(m)))
            return '过期稿件'
        with patch.object(desk.engine,'generate',side_effect=during),self.assertRaises(ValueError):gen_direct(t)
    def test_reply(self):
        parent=task()
        x=send(parent,'career')
        self.assertEqual(x,send(parent,'career'))
        with self.assertRaises(ValueError):act(dict(op='transition',actor='film',move='accept',**rid(x)))
        t=move(x,'accept')
        with self.assertRaises(ValueError):move(t,'reply',receipt='未验收')
        t=accept(t)
        resp=move(t,'reply',receipt='回执可见')
        self.assertNotIn('回执可见',prompt(parent))
        with self.assertRaises(ValueError):move(resp,'reply',receipt='重复回执')
        n=act(dict(resp,op='save',text='修改后'))
        self.assertEqual(n['handoff']['status'],'已接收')
    def test_race(self):
        msg=send(task(),'read')
        def attempt(n):
            try:move(msg,'accept');return True
            except ValueError:return False
        with ThreadPoolExecutor(2) as pool:self.assertEqual(sum(pool.map(attempt,range(2))),1)
    def test_reflect_only_allow_selected(self):
        a=accept(task())
        b=accept(task('career','绝不进入'))
        with patch.object(desk.engine,'generate',return_value='标题\n规则\n例外') as model:
            with self.assertRaises(ValueError):act(dict(op='reflect',sources=[a,b]))
            out=act(dict(op='reflect',sources=[a]))
            self.assertNotIn('绝不进入',model.call_args.args[0])
            self.assertEqual(out['rule'],'规则')
            self.assertFalse(state()['memories'])
    def test_practice_parallel(self):
        t=task(practice=True);u=task()
        def test(n):
            s=act(dict(op='state',practice=n%2==0))
            return [i['id'] for i in s['tasks']]==[(t if n%2==0 else u)['id']]
        with ThreadPoolExecutor(5) as pool:self.assertTrue(all(pool.map(test,range(30))))

    def test_manual_readback_exact(self):
        for k in SCENES:
            one=note(k,'手动原文'+k,pin=False,topic='独立编号')
            other=note(k,'另一个无需参考的内容')
            t=task(k)
            rows=act(dict(op='library',**rid(t)))
            self.assertEqual(len(rows),2)
            self.assertEqual({row['rule'] for row in rows},{one['rule'],other['rule']})
            chosen=dict(op='preview',picks=[rid(one)],**rid(t))
            p=act(chosen)
            self.assertIn(one['rule'],p['prompt'])
            self.assertNotIn(other['rule'],p['prompt'])
            self.assertEqual(p['recall'][0]['why'],'本人指定')
            act(dict(op='decide',status='停用',**rid(one)))
            with self.assertRaises(ValueError):act(chosen)
            self.assertNotIn(one['rule'],str(act(dict(op='library',**rid(t)))))
    def test_wrong_scene_picks(self):
        t=task('video')
        m=note('review','不能被显式选择')
        with self.assertRaises(ValueError):act(dict(op='preview',picks=[rid(m)],**rid(t)))
    def test_custom_issue(self):
        for i in range(2):
            t=task('review')
            t['fix']='次日到店前再检查时间'
            t=accept(t,'预约 未确认' if i else '预约未确认')
        p=state()['patterns'][0]
        self.assertEqual(p['rule'],t['fix'])
        self.assertTrue(p['custom'])
        self.assertEqual(p['count'],2)
        act(dict(t,op='save',state='待验收'))
        self.assertFalse(state()['patterns'])
    def test_ranking_responds_to_feedback(self):
        a=note('review','第一项')
        b=note('review','第二项')
        t=accept(gen(task()))
        for m,result in [(a,'有用'),(b,'无关')]:
            act(dict(op='vote',memory=m['id'],result=result,note='测试',**rid(t)))
        rows=desk.context(task())
        self.assertEqual(rows[0]['id'],a['id'])
        self.assertGreater(rows[0]['score'],rows[-1]['score'])
    def test_memory_rebase(self):
        t=accept(task())
        m=approve(act(dict(op='propose',task=t['id'],rev=t['rev'],rule='程序复核',**{'except':'待定'})))
        t=act(dict(t,op='save',text='修改成果'))
        self.assertNotIn(m['rule'],prompt(task()))
        t=accept(t)
        self.assertEqual(state()['memories'][0]['effective'],'来源待核')
        d=dict(m,op='decide',status='候选',note='重新验证')
        with self.assertRaises(ValueError):act(d)
        u=approve(act(dict(d,rebase=True)))
        self.assertEqual(u['sources'],[pointer(t)])
        self.assertIn(u['rule'],prompt(task()))
    def test_concurrent_correction(self):
        t=accept(task())
        def change(_,**kw):
            act(dict(t,op='save',text='已更正'))
            return '甲\n乙\n丙'
        with patch.object(desk.engine,'generate',side_effect=change),self.assertRaises(ValueError):
            act(dict(op='reflect',sources=[rid(t)]))
    def test_one_click_receipt_undo(self):
        h=send(task(),'film')
        w=move(h,'return',reason='缺证据')
        self.assertEqual(w['handoff']['status'],'已退回')
        with self.assertRaises(ValueError):move(w,'accept')
    def test_read_v1_files_on_disk(self):
        t=accept(task())
        old={k:v for k,v in t.items() if k not in ['epoch','grants','signal','fix','recall']}
        old['id']=desk.uid()
        old['rev']=1
        path=desk.folder('任务',old['id'])
        path.mkdir()
        (path/'000001.json').write_text(json.dumps(old))
        desk.append('经验',dict(id=desk.uid(),task=old['id'],version=1,rule='首版条目',scene='review',
                    status='有效',until=today,**{'except':'例外'}))
        self.assertIn('首版条目',prompt(task()))
        self.assertEqual(act(dict(old,op='save',due=today))['rev'],2)
        self.assertIn('首版条目',prompt(task()))
        self.assertEqual(desk.read('任务',old['id'],1),old)


    def test_restore_isolated_copy(self):
        from restore_backup import restore
        t=accept(task())
        other=note('review','本地记录')
        act(dict(op='export',**rid(t)))
        archive=act(dict(op='backup'))
        new=restore(Path(archive['path']),desk.DATA/'独立恢复区')
        self.assertEqual(json.loads((new/'经验'/other['id']/'000002.json').read_text()),other)
        self.assertEqual(desk.read('任务',t['id']),t)
        self.assertEqual(len([f for f in new.rglob('*.md') if not f.name.startswith('._')]),1)
        self.assertNotEqual(new,restore(Path(archive['path']),desk.DATA/'独立恢复区'))
    def test_stop_verifies_instance(self):
        import server,threading,http.client
        with server.ThreadingHTTPServer(('127.0.0.1',0),server.Local) as srv:
            th=threading.Thread(target=srv.serve_forever,kwargs=dict(poll_interval=0.03),daemon=True)
            th.start()
            try:
                c=http.client.HTTPConnection('127.0.0.1',srv.server_port,timeout=2)
                c.request('POST','/api',json.dumps(dict(op='shutdown')))
                res=c.getresponse()
                self.assertEqual(res.status,403)
                res.read()
                c.close()
                with desk.engine.mutex,self.assertRaisesRegex(ValueError,'仍在工作'):
                    server.stop(srv.server_port)
                self.assertTrue(th.is_alive())
                server.stop(srv.server_port)
                th.join(2)
                self.assertFalse(th.is_alive())
            finally:srv.shutdown()
    def test_restore_updates_citations(self):
        a=note('video','原来的处理办法')
        first=gen(task('video'))
        act(dict(op='decide',status='停用',**rid(a)))
        b=note('video','后来的处理办法')
        new=gen(first)
        self.assertEqual(new['used'],[b['id']])
        n=act(dict(op='restore',version=first['rev'],**rid(new)))
        self.assertEqual(n['used'],[a['id']])
        self.assertEqual(n['recall'],first['recall'])
        self.assertNotIn(n['text'],prompt(n))
        self.assertEqual(n['state'],'进行中')
        self.assertGreater(n['rev'],new['rev'])
        with self.assertRaises(ValueError):act(dict(op='restore',version=1,**rid(new)))
    def test_rate_evidence(self):
        from verify import pair_checks
        out=pair_checks('年营收分别为 100 和 130 万元，期末应收分别为 20 和 46 万元。')
        self.assertEqual(len(out),2)
        self.assertIn('30%',out[0])
        self.assertIn('130%',out[1])
        for raw in ('营收分别为0与100元','净利润分别为1亿元和5万元','应收账款分别为15和20万元以及其他','营收分别为1和2和3元'):
            self.assertFalse(pair_checks(raw))
    def test_all_scene_draft_checks(self):
        samples={'media':('已发布','授权'),'review':('停止预留读书时间','无效做法'),
                 'inspiration':('原话是“风把伞吹走了”','找不到这段原话'),
                 'read':('反例是另一位赊账的老客','削弱原主张'),
                 'invest':('期末应收增长230%，同比0%。','130%'),
                 'video':('两分钟样片 00:10-00:30','30 秒'),
                 'career':('班次通过','轮班'),
                 'film':('称缺少第三集','集号为 3'),
                 'radar':('痛点频次为每周三小时','询价只说明意向')}
        self.assertEqual(set(samples),set(SCENES))
        for key,(text,word) in samples.items():
            t=act(dict(task(key),op='save',text=text,fields=[SCENES[key]['example'],'','','']))
            self.assertIn(word,''.join(t['flags']))
            with self.assertRaises(ValueError):
                act(dict(t,op='save',state='已验收',checks=[0,1,2],proof='仍须核对'))
    def test_invalid_backup(self):
        from restore_backup import restore
        file=desk.DATA/'演示备份.zip'
        with zipfile.ZipFile(file,'w') as z:
            z.writestr('清单.json','{}')
            z.writestr('缺失校验.txt','缺失')
        with self.assertRaises(ValueError):restore(file,desk.DATA/'副本')
        self.assertFalse((desk.DATA/'副本').exists())

def gen_direct(t):return act(dict(op='draft',**rid(t)))

if __name__=='__main__':unittest.main(verbosity=2)
