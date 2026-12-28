"""Full-frame scene plates and frame-clocked motion diagrams for directed shots."""
from math import pi,sin,cos,hypot
from functools import lru_cache
import random

from desk import check
import studio_design as design
import studio_direction as direction

WHITE='#fffbef'
GOLD='#ffc274'
MINT='#7de7d7'


def smooth(x):
    t=min(1,max(0,x))
    return t*t*(3-2*t)


def plate(path,size,anchor=.5):
    from PIL import Image, ImageOps
    with Image.open(path) as src:
        check(src.width*src.height<=30000000,'单镜图片过大。')
        return ImageOps.fit(ImageOps.exif_transpose(src).convert('RGB'),size,
                            method=Image.Resampling.LANCZOS,centering=(anchor,.5))


def shade(im,side):
    from PIL import Image
    mask=Image.new('L',(128,72))
    mask.putdata([int(238*max(smooth((y-49)/23),.61*smooth((12-y)/12),side*smooth((78-x)/76)))
                  for y in range(72) for x in range(128)])
    im.paste('#02151f',(0,0,*im.size),mask.resize(im.size,Image.Resampling.BILINEAR))


@lru_cache(maxsize=56)
def label(value,px,width,color,bold=0):
    from PIL import Image,ImageDraw
    while px>11 and design.font(px).getlength(value)>width:
        px-=2
    face=design.font(px)
    stroke=max(1,px//22)
    im=Image.new('RGBA',(int(face.getlength(value))+24,px*2))
    d=ImageDraw.Draw(im)
    d.text((12,px+stroke),value,font=face,anchor='lm',fill='#021117c8',stroke_width=stroke,
           stroke_fill='#02111791')
    d.text((12,px),value,font=face,anchor='lm',fill=color,stroke_width=bold,stroke_fill=color)
    return im


def words(im,x,y,text,px,color=WHITE,width=.85,center=False,heavy=False):
    if not text:
        return
    w,h=im.size
    item=label(text,int(px*w/1920),int(w*width),color,round(w*px/124000) if heavy else 0)
    im.paste(item,(round(w*x-(item.width/2 if center else 12)),round(y*h-item.height/2)),item)


def board(size,pal,seed):
    from PIL import Image,ImageDraw
    w,h=size
    # Depth contours, generated locally. The lines do not represent measured geography.
    im=Image.new('RGB',size,'#061821')
    d=ImageDraw.Draw(im)
    for j in range(86,0,-1):
        r=w*j/116
        t=1-j/86
        d.ellipse((w*.58-r,h*.61-r,w*.58+r,h*.61+r),(7,24+int(37*t),35+int(39*t)))
    d=ImageDraw.Draw(im,'RGBA')
    for i in range(22):
        points=[]
        for u in range(0,1001,4):
            x=u/1000
            v=.40+i*.019+.16*sin(4*x+.4*seed+i/20)+.07*cos(x*11+i/7)+.012*sin(32*x+i/8)
            points.append((x*w,v*h))
        d.line(points,(116,215,205,23),1)
    for x in range(1,20):
        for y in range(1,11):
            a,b=x*w/20,y*h/11
            d.line((a-3,b,a+3,b),fill=(194,232,225,46))
            d.line((a,b-3,a,b+3),fill=(194,232,225,46))
    return im


def animate(im,kind,labels,t,sec,accent):
    from PIL import ImageDraw
    w,h=im.size
    d=ImageDraw.Draw(im,'RGBA')
    scale=w/1920
    stroke=max(1,round(4*scale))
    def point(x,y,r,c,outline=False):
        x,y,r=x*w,y*h,r*w
        box=(x-r,y-r,x+r,y+r)
        if outline:d.ellipse(box,outline=c,width=stroke)
        else:d.ellipse(box,fill=c)
    def pin(x,y,name,c=MINT,up=False):
        point(x,y,.017,c,True)
        point(x,y,.007,c)
        words(im,x,y+(-.075 if up else .08),name,38,WHITE,.28,True)
    def ripple(x,y,limit,color):
        for j in range(3):
            u=(sec/3+j/3)%1
            point(x,y,.012+u*limit,color+('%02x'%max(0,int(162*(1-u)))),True)
    a,b,c=(labels+['','',''])[:3]
    if kind=='对照':
        # Equally sized cards: a juxtaposition, never a quantitative comparison.
        for i,name in enumerate(labels[:3]):
            x=.5+(i-(len(labels)-1)/2)*(.395 if len(labels)<3 else .29)
            z=smooth((t-.035-i*.17)*6)
            if not z:continue
            y=.525+.09*(1-z)
            color=[accent,MINT,WHITE][i]
            span=.174 if len(labels)<3 else .13
            d.rounded_rectangle(((x-span)*w,(y-.17)*h,(x+span)*w,(y+.17)*h),
                                radius=max(4,int(.014*w)),fill='#092129e0',outline=color+'88',width=stroke)
            words(im,x,y-.086,'0'+str(i+1),36,color,.15,True,True)
            words(im,x,y+.028,name,83,WHITE,span*1.72,True,True)
            d.line(((x-span*.7)*w,(y+.108)*h,(x+span*.7*(2*z-1))*w,(y+.108)*h),color,stroke)
        if t>.62:
            d.line((.23*w,.756*h,.77*w,.756*h),'#79aaac75',stroke)
            point(.23+.54*smooth((t-.62)/.36),.756,.008,accent)
    elif kind=='三点':
        p=(.465,.546)
        nodes=[(.238,.633,a),(.605,.35,b),(.779,.67,c)]
        d.polygon([(x*w,y*h) for x,y,_ in nodes],fill='#55d6d910',outline='#76b9bb66',width=stroke)
        radius=(sec%4)*.115
        point(*p,radius,MINT+'88',True)
        for x,y,tag in nodes:
            hit=radius>=hypot((x-p[0]),(y-p[1])*h/w)
            if hit:d.line((p[0]*w,p[1]*h,x*w,y*h),accent,stroke)
            pin(x,y,tag,accent if hit else MINT,y<.5)
        point(*p,.009,WHITE)
    elif kind=='范围':
        x,y=.5,.55
        radius=.131+.013*sin(sec*1.45)
        for i in range(4):
            point(x,y,radius*(.78+.14*i),MINT+['0c','0c','09','07'][i])
        ripple(x,y,radius*1.36,MINT)
        pin(x,y,a)
        q=2*pi*t
        point(x+.108*cos(q),y+.174*sin(q),.007,accent)
        words(im,.22,.51,b,42,MINT,.24,True)
        words(im,.78,.55,c,42,accent,.24,True)
    elif kind=='脉冲':
        x=.205
        y=.55
        d.line((x*w,y*h,(1-x)*w,y*h),'#65bcb99a',stroke)
        for j in range(120):
            pos=j/120
            wave=(pos*2-sec*.39)%1
            v=.145*h*sin(j*.88)*max(0,1-abs(wave-.46)*7)**2
            u=(x+pos*(1-2*x))*w
            d.line((u,y*h-v,u,y*h+v),accent if abs(v)>h*.07 else MINT,stroke)
        ripple(x,y,.072,MINT)
        ripple(1-x,y,.06,accent)
        pin(x,y,a)
        pin(1-x,y,b,accent)
        words(im,.5,.758,c,37,MINT,.44,True)
    elif kind=='刻度':
        entries=labels or ['']
        span=.68*w
        line=h*.53
        d.line((.16*w,line,.84*w,line),'#84bbb9aa',stroke)
        u=smooth(t*1.55)
        d.line((.16*w,line,(.16+.68*u)*w,line),accent,stroke)
        for j in range(69):
            x=.16*w+span*j/68
            d.line((x,line,x,line+h*(.035 if j%4==0 else .017)),MINT,2)
        for i,title in enumerate(entries):
            pos=i/max(1,len(entries)-1) if len(entries)>1 else .5
            x=.16+.68*pos
            point(x,.53,.01,accent if u>=pos else MINT)
            words(im,x,.439 if i%2==0 else .645,title,55,accent if u>=pos else WHITE,.30,True,True)
    else:
        y=.55
        for x in (.19,.81):ripple(x,y,.089,MINT)
        edge=any(key in c for key in ('擦边','边缘'))
        shifts=[-.153,.138,.0] if kind=='分叉' else [0]
        if edge:
            shifts=[-.03]
            for x in (.19,.81):
                point(x,y,.092,'#6fc5b785',True)
        if '再设' in c and t>.41:
            ripple(.50,.397,.072,accent)
            point(.50,.397,.011,accent)
        for k,shift in enumerate(shifts):
            r=smooth((t*1.48-.21*k)*1.45)
            def coord(z):
                if edge:
                    return (.279+.442*z,y+shift*sin(pi*z))
                return (.19+.62*z,y+shift*sin(z*pi)*(1+.19*cos(z*pi*3)))
            for j in range(0,100,2):
                if j/100>=r:break
                x1,y1=coord(j/100)
                x2,y2=coord((j+1)/100)
                d.line((x1*w,y1*h,x2*w,y2*h),[accent,MINT,WHITE][k],stroke)
            if 0<r<1:point(*coord(r),.008,WHITE)
        pin(.19,y,a)
        pin(.81,y,b)
        words(im,.5,.763,c,39,accent,.48,True)


def graphics(shot,number,cues,start,end,style,size,still=None):
    from PIL import ImageDraw
    w,h=size
    info=direction.instructions(shot)
    accent={'night':GOLD,'forest':'#bce48a','paper':'#ff996e'}[style]
    if not still and (info['kind']=='场景' or not info['labels']):
        yield from design.graphics(shot,number,cues,start,end,style,size)
        return
    title=info['title']
    labels=info['labels']
    if still:
        base=plate(still,size)
        shade(base,.73)
    else:
        base=board(size,style,number)
        shade(base,0)
    rng=random.Random(number)
    motes=[(rng.random(),rng.random(),rng.uniform(.002,.012)) for _ in range(62)]
    words(base,.057,.084,design.clip(shot['chapter'],18),32,WHITE,.47)
    badge=info['nature']+('   /   '+info['credit'] if info['credit'] else '')
    words(base,.792,.084,badge,25,WHITE,.30,True)
    rows=design.wrap(title,8)
    if not still:words(base,.5,.203,title,70,WHITE,.84,True,True)
    for frame in range(start,end):
        sec=frame/30
        t=frame/shot['frames']
        im=base.copy()
        d=ImageDraw.Draw(im,'RGBA')
        if still:
            for x,y,v in motes:
                u=(x+.015*sin(sec*v*18+x*19))*w
                z=((y-sec*v)%1)*h
                r=w*v*.11
                d.ellipse((u-r,z-r,u+r,z+r),fill=(255,240,182,round(63+45*sin(x*60+sec*.86))))
            enter=smooth(sec/1.05)
            x=.065-.036*(1-enter)
            if t<.62 or not labels:
                d.rectangle((x*w,h*.299,(x+.068*enter)*w,h*.306),fill=accent)
                for j,line in enumerate(rows):
                    if sec>.18+j*.26:
                        words(im,x,.39+j*.115,line,104,WHITE if not j else accent,.46,False,True)
            else:
                for i,name in enumerate(labels):
                    if t>=.62+i*.065:
                        words(im,x,.418+i*.109,name,80 if not i else 55,accent if not i else WHITE,.49,False,True)
            if .12<t<.6 and labels:
                words(im,x,.72,labels[0],39,accent,.47)
        else:
            animate(im,info['kind'],labels,t,sec,accent)
        cue=next((x['text'] for x in cues if x['start']<=frame<x['end']),'')
        if cue:words(im,.5,.894,cue,52,WHITE,.88,True)
        d.rectangle((0,h-5,w*t,h),fill=accent)
        yield im.tobytes()


def covers(folder,artwork,pictures):
    from PIL import ImageDraw
    for i,title in enumerate(artwork):
        for name,(w,h) in design.packaging.SIZES.items():
            wide=name=='wide'
            im=plate(pictures[i%len(pictures)],(w,h),.52 if wide else .78)
            shade(im,.96)
            d=ImageDraw.Draw(im)
            accent=[GOLD,MINT,'#ffa987'][i]
            x=.06
            parts=title.split()
            lines=parts if 2<=len(parts)<=3 and max(map(len,parts))<=7 else design.wrap(title,6 if wide else 5)
            top=(.42 if wide else .37)-.083*(len(lines)-1)
            step=min(.205,.68/len(lines))
            top=max(.15,top)
            if i==1:
                d.rectangle((w*.039,h*(top-.094),w*.047,h*(top+(len(lines)-1)*step+.09)),accent)
                x=.084
            elif i==2:
                top=min(.55,1-len(lines)*step)
                d.rectangle((w*x,h*(top+step*(len(lines)-.38)),w*(x+.20),h*(top+step*(len(lines)-.38)+.012)),accent)
            else:
                d.rectangle((w*x,h*(top-.132),w*(x+.15),h*(top-.113)),accent)
            for j,line in enumerate(lines):
                words(im,x,top+j*step,line,min(202,int(step*h*1680/w)),accent if j==len(lines)-1 else WHITE,
                      .60 if wide else .69,False,True)
            im.save(folder/(str(i+1)+name+'.jpg'),quality=96,subsampling=0)
