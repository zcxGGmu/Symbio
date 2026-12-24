"""Only data lives in board records: no URLs, HTML, selectors, commands or scripts."""
import json
from pathlib import Path
import desk, native_host

KINDS=('native','work','note','memory','steps','goals','mail','due','overview','classic','growth')
EXTRA=('note2','note3','note4')
ALL=KINDS+EXTRA
DEFAULT=[['native',0,0,7,10],['work',7,0,5,6],['note',7,6,5,4]]
HEIGHT={'native':9,'classic':9,'work':6,'note':5}

def initial(scene):
    return dict(scene=scene,practice=bool(getattr(desk.ZONE,'practice',False)),rev=0,
                wide=[row[:] for row in DEFAULT],small=[[k,0,i,12,HEIGHT[k]] for i,(k,*_) in enumerate(DEFAULT)],
                notes={},checks=[],locked=False)

def check_grid(grid,small):
    desk.check(type(grid)==list and 1<=len(grid)<=len(ALL),'请至少保留一个组件。')
    keys=set()
    for i,row in enumerate(grid):
        desk.check(isinstance(row,list) and len(row)==5,'组件坐标无效。')
        k,x,y,w,h=row
        desk.check(k in ALL and k not in keys,'组件不在清单中或已重复。')
        keys.add(k)
        desk.check(all(type(v)==int for v in (x,y,w,h)) and 0<=x<=11 and 0<=y<=400 and
                   (4 if k in ('native','work','classic') else 3)<=w<=12-x and
                   (6 if k in ('native','classic') else 3)<=h<=20,'组件大小或位置超出范围。')
        if small:desk.check(x==0 and w==12 and y==i,'窄屏顺序有误。')
        else:
            for _,a,b,c,d in grid[:i]:
                desk.check(x>=a+c or y>=b+d or a>=x+w or b>=y+h,'组件位置重叠。')
    return keys

def validate(x):
    desk.check(x['scene'] in desk.SCENES and type(x['practice'])==bool and type(x['rev'])==int and x['rev']>=0,'场景布局信息错误。')
    desk.check(set(x)==set(initial(x['scene'])) and type(x['locked'])==bool,'不支持的布局格式。')
    desk.check(check_grid(x['wide'],False)==check_grid(x['small'],True),'请同步组件清单。')
    desk.check(type(x['notes'])==dict and all(k in ('note',*EXTRA) and type(v)==str and
              len(v)<=16000 for k,v in x['notes'].items()),'便笺内容过长。')
    desk.check(type(x['checks'])==list and len(x['checks'])<=30 and all(isinstance(c,list) and len(c)==2 and
              type(c[0])==str and 0<len(c[0])<=100 and type(c[1])==bool for c in x['checks']),'清单格式错误。')
    return x

def action(d):
    scene=d['scene']
    desk.check(isinstance(scene,str) and scene in desk.SCENES,'请选择有效场景。')
    file=desk.root()/'布局'/(scene+'.json')
    x=initial(scene)
    if file.exists():
        x=validate(json.loads(file.read_text()))
        desk.check(x['scene']==scene and x['practice']==initial(scene)['practice'],'布局与资料区不匹配。')
    if d['op']=='boardOpen':return x
    if d['op']=='boardSave':
        data=validate(d['board'])
        desk.check(data['scene']==scene and data['practice']==x['practice'],'不允许跨场景保存布局。')
        desk.check(data['rev']==x['rev'],'该布局已在另一窗口修改，当前更改保留在本页。请复制便笺后刷新。')
        data=dict(data,rev=x['rev']+1)
        native_host.atomic(file,json.dumps(data,ensure_ascii=False,separators=(',',':')).encode())
        return dict(rev=data['rev'])
    if d['op']=='nativeQuote':
        import conversations
        j=desk.journal()
        ref=d['ref']
        k=desk.ident(ref['id'])
        if ref['kind']=='task':
            t=j.tasks.get(k)
            desk.check(t and not t.get('handoff') and not t.get('grants'),'授权资料请使用经典对话，以便撤回后停止续聊。')
        elif ref['kind']=='memory':
            m=j.mem.get(k)
            desk.check(m and j.assess(m)[0]=='有效' and not j.grants({},[m]),'仅能引用不含授权的有效记忆。')
        if scene=='review':
            item=t if ref['kind']=='task' else j.mem.get(k,{})
            desk.check(item.get('scope','')==d.get('scope',''),'引用与复盘专题不符，请返回原专题。')
        text='请结合上面的资料，'
        prompt=conversations.compose(dict(text=text,attach=[ref]),conversations.blank(scene),j)[0]
        return dict(prompt=prompt.removesuffix(text).rstrip())
    raise ValueError('未知操作。')
