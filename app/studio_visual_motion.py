"""Frame-accurate graphic sequences built from the frozen, evidence-bound visual plan."""
from functools import lru_cache
from pathlib import Path
import re

from studio_cinema import smooth, plate
import studio_design as design

PAPER='#fff1d4'
INK='#092932'
MUTED='#88bdb9'
RED='#ff683d'
SUN='#ffbd65'
BLUE='#6be5d6'


@lru_cache(maxsize=96)
def glyph(value,px,limit,color,heavy):
    from PIL import Image, ImageDraw, ImageFont
    latin=Path('/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf')
    number=bool(re.fullmatch(r'[0-9,. :/]+',value)) and latin.is_file()
    while True:
        face=ImageFont.truetype(str(latin),px) if number else design.font(px)
        width=face.getlength(value)
        if width<limit or px<=10:
            break
        px=max(10,int(px*limit/width)-1)
    pad=max(10,px//5)
    layer=Image.new('RGBA',(round(width)+2*pad,px*2))
    draw=ImageDraw.Draw(layer)
    draw.text((pad,px),value,font=face,anchor='lm',fill=color,stroke_width=px//49 if heavy else 0)
    return layer,pad


class Canvas:
    def __init__(self,im):
        from PIL import ImageDraw
        self.im=im
        self.scale=im.width/1920
        self.draw=ImageDraw.Draw(im)

    def xy(self,*values):
        return tuple(round(x*self.scale) for x in values)

    def text(self,x,y,value,px,color=PAPER,limit=1540,center=False,bold=False):
        if not value:
            return
        item,pad=glyph(value,*self.xy(px,limit),color,bold)
        u,v=self.xy(x,y)
        self.im.paste(item,(u-(item.width//2 if center else pad),v-item.height//2),item)

    def box(self,x,y,w,h,color):
        self.draw.rectangle(self.xy(x,y,x+w,y+h),color)

    def slash(self,x,y,w,h,color,angle=.22):
        self.draw.polygon(self.xy(x,y,x+w,y,x+w-angle*h,y+h,x-angle*h,y+h),color)

    def dot(self,x,y,r,color):
        self.draw.ellipse(self.xy(x-r,y-r,x+r,y+r),color)


def cue_time(cues,key,fallback):
    """Locate a phrase inside a measured caption, including phrases spanning a cue break."""
    text=''.join(c['text'] for c in cues)
    index=text.find(key) if key else -1
    if index<0:
        return fallback
    for c in cues:
        if index<len(c['text']):
            return c['start']+round(index*(c['end']-c['start'])/len(c['text']))
        index-=len(c['text'])
    return fallback


def cuts(row,cues,n):
    ref=row['photo']
    photo=None
    if ref:
        at=cue_time(cues,ref['tag'],n*3//4)
        length=min(143,max(90,n//5))
        begin=min(n-length,max(0,at-length//2))
        photo=(begin,begin+length)
    detail=None
    if len(row['art'])>1:
        length=min(140,n//3)
        start=n//3
        if row.get('anchor'):
            target=cue_time(cues,row['anchor'],n//2)
            start=max(min(n//3,136),min(n//2,target-length//3))
        if photo and start+length>photo[0] and start<photo[1]:
            start=photo[1]+12 if n-photo[1]>photo[0] else photo[0]-length-12
        detail=(max(0,min(n-length,start)),max(0,min(n-length,start))+length)
    return detail,photo


def background(path,size,side,dim):
    from PIL import Image
    w,h=size
    if path:
        im=plate(path,size)
    else:
        im=Image.new('RGB',size,INK)
    # Precompute gradients once per plate, including overscan for the pan.
    mask=Image.new('L',(180,100))
    mask.putdata([round(253*max(dim,.92*smooth((y-68)/22),.78*smooth((21-y)/17),side*smooth((116-x)/102)))
                  for y in range(100) for x in range(180)])
    im.paste('#031d28',(0,0,w,h),mask.resize(size,Image.Resampling.BILINEAR))
    return im


def header(c,row,photo):
    for i in range(3):
        c.slash(111+i*18,77,11,33,(RED,SUN,PAPER)[i])
    c.text(186,93,'%02d / %02d'%(row['chapter'],row['chapters']),35)
    credit='资料示例' if photo else ('生成示意' if row['art'] else '图解 · 生成背景')
    if row['ref'] and not photo:
        credit+='   /   资料 '+' · '.join(map(str,row['ref']))
    c.slash(1292,62,560,62,INK)
    c.text(1560,93,credit,30,PAPER,521,True)


def counts(c,row,t,n):
    c.slash(-20,0,1230,1080,INK,.18)
    for x,color in [(1214,RED),(1253,SUN),(1276,PAPER)]:
        c.slash(x,0,26 if x==1214 else 9,1080,color,.18)
    pairs=row['counts']
    total=max(p['number'] for p in pairs)
    for j,p in enumerate(pairs):
        y=304+298*j
        color=(BLUE,SUN)[j]
        k=smooth((t+2-j*25)/22)
        c.text(134,y-74,p['name']+'  /  '+p['unit'],44,color,710)
        c.text(125-75*(1-k),y+54,f"{p['number']:,}" if k else '—',168,PAPER,680,False,True)
        c.slash(147,y+166,840,10,'#406064')
        if k:
            c.slash(147,y+166,840*k*p['number']/total,10,color)
    if t>n*.55:
        c.dot(1520,492,165,INK)
        c.text(1520,500,'？',227,SUN,340,True,True)


def label_text(phrase):
    """A code is read digit by digit. Keep quantities in their original spoken form."""
    def code(m):
        return ''.join(str('零一二三四五六七八九'.index(x)) for x in m[0])
    return re.sub(r'(?<=[A-Z])[零一二三四五六七八九]+|(?<=数字)[零一二三四五六七八九]|[零一二三四五六七八九]{4,}',code,phrase)


def highlights(c,row,t,n,cues):
    """Cue labels against the whole subtitle stream so a split code still has one beat."""
    marks=row['phrases'][:3]
    start=[max(0,min(n-15,cue_time(cues,x,n*i//len(marks))-7)) for i,x in enumerate(marks)]
    # Two different layouts for compact identifiers and longer explanations.
    codes=all(re.fullmatch(r'[A-Z]\d{2,}',label_text(x)) for x in marks) and len(marks)==2
    if codes:
        c.slash(-42,0,1284,1080,INK,.16)
        c.slash(1242,0,17,1080,RED,.16)
        c.text(141,254,row['title'],68,PAPER,944,False,True)
        for i,key in enumerate(marks):
            y=447+185*i
            k=smooth((t-start[i]+9)/18)
            c.box(145,y-72,838,148,PAPER if k else '#20434b')
            c.box(145,y-72,12+10*k,148,RED if k else MUTED)
            c.text(216,y,'%02d'%(i+1),42,INK if k else MUTED,65,True)
            c.text(331-24*k,y,label_text(key),110,INK if k else MUTED,628,False,True)
        return
    c.slash(-50,0,1230,1080,PAPER,.12)
    c.slash(1180,0,17,1080,RED,.12)
    c.text(138,224,row['title'],69,INK,897,False,True)
    c.box(139,307,846,4,INK)
    for i,(key,at) in enumerate(zip(marks,start)):
        y=444+i*150 if len(marks)==3 else 488+i*184
        k=smooth((t-at+12)/24)
        c.box(141,y-42,78,84,INK if k else '#dacfb9')
        c.text(180,y,'%02d'%(i+1),34,SUN if k else INK,60,True)
        c.text(280-17*k,y,label_text(key),78,INK if k else '#687770',720,False,True)
        if k and t<at+80:
            c.box(263,y+60,210*k,8,RED)


def analysis(c,row,t,n,cues):
    if row.get("highlights") and not row["quotes"]:
        return highlights(c,row,t,n,cues)
    name=row['quotes'][0] if row['quotes'] else row['title']
    at=cue_time(cues,name,n//3)
    k=smooth((t-at+13)/21)
    leaf=1050+150*(1-smooth(t/18))
    c.slash(-20,0,leaf+160,1080,PAPER,.13)
    c.slash(leaf+157,0,18,1080,RED,.13)
    c.box(135,119,867,5,INK)
    for j in range(26):
        c.box(135+j*33,854,19,5,INK)
    c.text(133,277,row['title'],49,INK,810)
    c.text(120-55*(1-smooth(t/26)),501,name,186,INK,855,False,True)
    w=min(855,len(name)*190)
    if k:
        focus=row['quotes'][-1] if row['quotes'] and row['quotes'][-1] in name else name
        c.slash(137+w*name.index(focus)/len(name),642,w*k*len(focus)/len(name),19,RED)
    if t>at+17:
        tail=''.join(x['text'] for x in cues if x['start']>=at)
        phrases=re.findall(r'[^。！？，、；]{4,18}',tail)
        if phrases:
            c.text(138,755,phrases[-1],53,INK,855)


def steps(c,row,t,n,cues):
    items=row['steps']
    c.text(135,299,row['title'],78,PAPER,1250,False,True)
    span=1480/(len(items)-1)
    c.box(220,596,1480,6,'#66989c')
    for j,name in enumerate(items):
        x=220+span*j
        at=cue_time(cues,name,round((j+1)*n/(len(items)+2)))
        k=smooth((t-at+9)/13)
        if j and k:
            c.box(x-span,594,span*k,10,SUN)
        c.dot(x,599,46,INK)
        c.dot(x,599,41,SUN if k else PAPER)
        c.text(x,597,'%02d'%(j+1),36,INK,75,True)
        c.text(x,719-12*k,name,63,SUN if k else PAPER,310,True,True)


def chronology(c,row,t,n,cues):
    at=cue_time(cues,row['clock'],n//4)
    c.text(134,293,row['clock'],113,PAPER,1240,False,True)
    c.text(139,439,row['title'],58,SUN,990)
    c.box(137,648,1570,5,MUTED)
    for j in range(6):
        x=152+j*258
        k=smooth((t-at-j*7)/15)
        vanish=smooth((t-.68*n-j*12)/20)
        c.dot(x,650,12,BLUE if vanish else SUN)
        if k>vanish:
            for u in range(6):
                c.slash(x+u*34,600,34,(k-vanish)*35,PAPER if u%2 else RED,.6)
    c.text(139,740,'时间示意   /   非实际进度',37,PAPER)


def close(c,row,t,n,cues):
    if len(row['limits'])!=4:
        analysis(c,row,t,n,cues)
        return
    c.text(135,232,row['title'],56,BLUE)
    for j in range(2):
        a,b=row['limits'][2*j:2*j+2]
        y=426+230*j
        at=cue_time(cues,a,j*n//2)
        k=smooth((t-at+15)/18)
        if k:
            c.text(139-44*(1-k),y,a,72,PAPER,660,False,True)
            c.text(903,y,'≠',136,RED,142,True,True)
            c.text(1051,y,b,72,SUN,737,False,True)
            c.box(140,y+92,1640*k,3,'#60878a')


def scene(c,row,t,n,cues):
    speaker=row['speaker']
    if t<min(n*.36,152):
        y=653-40*smooth(t/18)
        text=speaker or row['title']
        width=min(1440,max(475,len(text)*74+94))
        c.slash(129,y-92,width,193,INK,.1)
        c.slash(120,y-92,16,193,RED,.1)
        c.text(183,y-50,'采访转述' if speaker else '场景示意',35,SUN)
        c.text(182,y+28,text,74,PAPER,1360,False,True)
    elif t>n*.70 and row['quotes']:
        phrase=row['quotes'][0]
        if cue_time(cues,phrase,n)<t+16:
            c.slash(116,578,min(1175,80*len(phrase)+92),126,INK)
            c.text(148,640,phrase,76,PAPER,1060,False,True)
    if row['counts'] and .34*n<t<n*.68:
        c.slash(100,343,958,248,INK,.08)
        for j,p in enumerate(row['counts']):
            c.text(138,413+108*j,p['name']+'   '+format(p['number'],',')+' '+p['unit'],69,
                   [BLUE,SUN][j],850,False,True)


def graphics(shot,index,cues,start,end,size,directed):
    from PIL import Image
    spec=directed['spec']
    row=spec['plan']
    files=directed['files']
    kind=row['kind']
    n=shot['frames']
    w,h=size
    overscan=w//14
    big=(w+overscan,h+overscan*9//16)
    detail,photo=cuts(row,cues,n)
    pair=kind=='视角切换' and 'left' in files and 'right' in files
    primary=files.get('main') or files.get('left') or files.get('right')
    flat=kind in ('步骤图解','证据收束')
    main=background(primary,big,.34 if flat else (.76 if 'main' in files else .89),
                    .58 if flat else (.23 if pair else .06))
    plates={'main':main}
    if pair:
        plates['right']=background(files['right'],big,.23,.24)
    if detail:
        plates['insert']=background(files['insert'],big,.27,0)
    if photo:
        plates['photo']=background(files['photo'],big,.12,0)

    for t in range(start,end):
        active='main'
        if detail and detail[0]<=t<detail[1]:
            active='insert'
        if photo and photo[0]<=t<photo[1]:
            active='photo'
        u=t/max(n-1,1)
        pos=round(overscan*(u if index%2==0 else 1-u))
        top=round(overscan*.25)
        im=plates[active].crop((pos,top,pos+w,top+h))
        c=Canvas(im)
        if pair:
            sep=round(w*(.71-.42*smooth((u-.17)*1.6)))
            im.paste(plates['right'].crop((sep+pos,top,pos+w,top+h)),(sep,0))
            c.box(sep*1920/w-4,0,8,1080,SUN)
        if active=='photo':
            credit=spec['photo']
            c.box(107,674,850,144,INK)
            c.box(106,674,11,144,RED)
            c.text(148,716,credit['caption'],43,PAPER,770)
            c.text(148,775,credit['author']+'   /   '+credit['license'],32,BLUE,770)
        elif active=='main':
            if kind=='数量对比':
                counts(c,row,t,n)
            elif kind=='步骤图解':
                steps(c,row,t,n,cues)
            elif kind=='时间线':
                chronology(c,row,t,n,cues)
            elif kind=='证据收束':
                close(c,row,t,n,cues)
            elif kind=='视角切换':
                c.box(597,438,726,169,INK)
                c.text(960,519,row['title'],87,PAPER,645,True,True)
            elif kind in ('原文辨析','概念图解'):
                analysis(c,row,t,n,cues)
            else:
                scene(c,row,t,n,cues)
        if kind in ('原文辨析','概念图解'):
            c.box(70,48,346,70,INK)
        header(c,row,active=='photo')
        # The same continuous line crosses cuts, chapter breaks use a two-sided wipe.
        c.box(0,1069,1920,11,INK)
        c.box(0,1069,1920*(row['offset']+t+1)/spec['frames'],11,RED)
        line=next((q['text'] for q in cues if q['start']<=t<q['end']),None)
        if kind in ('原文辨析','概念图解','数量对比'):
            c.box(0,881,1920,199,INK)
        if line:
            c.text(960,938,line,59,'#ffffff',1670,True)
        if (row['next'] and n-t<=6) or (row['previous'] and t<6):
            x=(t+6 if t<6 else t-n+6)*370-940
            c.slash(x,0,880,1080,INK)
            c.slash(x+822,0,62,1080,RED)
            c.slash(x+888,0,21,1080,SUN)
        if not row['next'] and t>=n-14:
            im=Image.blend(im,Image.new('RGB',size,INK),smooth((t+15-n)/14))
        yield im.tobytes()
