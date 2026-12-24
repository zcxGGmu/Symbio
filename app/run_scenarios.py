"""Use synthetic examples only. All records go to a temporary folder."""
import time,sys,tempfile
from pathlib import Path
import desk
import sys
if '--send' not in sys.argv:sys.exit('只发送虚构测试材料到 DSH 远程服务。确认后请加 --send。')
sys.argv.remove('--send')
from scenes import SCENES
with tempfile.TemporaryDirectory() as tmp:
    desk.DATA=Path(tmp)
    for key,s in SCENES.items():
        if sys.argv[1:] and key not in sys.argv[1:]:continue
        t0=time.monotonic()
        data=dict(scene=key,title='虚构材料测试 · '+s['name'],fields=[s['example'],'','',''],state='待处理',step=s['steps'][0])
        t=desk.save(data)
        preview=desk.action(dict(t,op='preview'))
        d=desk.draft(dict(t,ticket=preview['ticket']))
        assert len(d['text'])>=30 and d['state']=='待验收' and not d['used']
        print('##',s['name'],'·',round(time.monotonic()-t0,1),'秒\n\n'+d['text']+'\n',flush=True)
