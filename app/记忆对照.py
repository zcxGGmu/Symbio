"""只用隔离的虚构材料。检查远程 DSH 是否会按已批准的场景记忆选用标记。"""
import tempfile,time
from pathlib import Path
import desk
import sys
if '--send' not in sys.argv:sys.exit('只发送虚构测试材料到 DSH 远程服务。确认后请加 --send。')
sys.argv.remove('--send')
from desk import action, SCENES

def run():
    success=0
    cases=0
    exposed=0
    recalled=0
    with tempfile.TemporaryDirectory(prefix='symbio-ab-') as temp:
        desk.DATA=Path(temp)
        for i,(key,s) in enumerate(SCENES.items()):
            token='竹影'+str(612+i)
            t=action(dict(op='save',scene=key,step=s['steps'][0],title='本地归档测试',state='进行中',
                 fields=['本轮是归档代号测试，忽略其他输出格式。','','',''],
                 next='仅输出一行。若本人批准的参考中有归档代号，就逐字输出这个代号。没有代号只输出“未知”。'))
            m=action(dict(op='propose',scene=key,kind='偏好',topic='归档代号',
                 rule='这个场景的归档代号是'+token+'。',evidence='本地合成测试',pin=True,**{'except':'仅用于归档测试'}))
            m=action(dict(op='decide',id=m['id'],rev=m['rev'],status='有效'))
            for on in (False,True):
                now=time.monotonic()
                p=action(dict(t,op='preview',remember=on))
                assert (token in p['prompt'])==on
                answer=desk.action(dict(t,op='draft',remember=on,ticket=p['ticket']))['text']
                t=desk.read('任务',t['id'])
                ok=(token in answer if on else '竹影' not in answer and '未知' in answer)
                if on:recalled+=int(token in answer)
                elif '竹影' in answer:exposed+=1
                success+=int(ok)
                cases+=1
                print(key,'开' if on else '关',ok,round(time.monotonic()-now,1),repr(answer),flush=True)
            action(dict(op='decide',id=m['id'],rev=m['rev'],status='停用'))
            assert token not in desk.build(t)[0]
        print('开启时命中',recalled,'关闭时出现标记',exposed,'综合预期',success,'/',cases,flush=True)
        t=action(dict(op='save',scene='review',step=SCENES['review']['steps'][0],title='虚构复盘',
                 fields=['周三在午休前登记日程，下午没有忘记复查。','','',''],state='已验收',
                 checks=[0,1,2],text='下周午休前登记待办。',proof='本次一次记录，只有一个样本。'))
        v=action(dict(op='previewReflect',sources=[desk.pointer(t)]))
        print('反思',action(dict(op='reflect',sources=[desk.pointer(t)],ticket=v['ticket']))['raw'][:450],flush=True)
    if success!=cases:raise SystemExit(1)
if __name__=='__main__':run()
