"""Local editorial graphics. Only copy and explicit screen text are typeset.
No visual instructions, model commands, or interview text are interpreted as code.
"""
from functools import lru_cache
from math import cos, sin, pi
from pathlib import Path
import re

from desk import check
import studio_content as content
import studio_packaging as packaging

# paper, ink, accent, quiet
PALETTES = {
    'night': ('#102631', '#fff4d7', '#ff9457', '#527881'),
    'paper': ('#f5efde', '#112e31', '#ba4828', '#b3baa8'),
    'forest': ('#0c3c34', '#fbf7e8', '#c3ef77', '#508573'),
}
FONT = Path('/System/Library/Fonts/STHeiti Medium.ttc')


@lru_cache(maxsize=64)
def font(size):
    from PIL import ImageFont
    return ImageFont.truetype(str(FONT), size)


def ready():
    try:
        font(40)
        return True
    except (ImportError, OSError):
        return False


def clip(value, n):
    value = ' '.join(value.split())
    return value if len(value) <= n else value[:n-1]+'…'


def proposal(project):
    """Editable local starting points. Only use public-facing copy, never private briefs."""
    docs = project['documents']
    title = clip(docs['topic']['title'], 48)
    subject = title.rstrip('？?!！。') or title
    shots = docs['script']['shots']
    first, last = clip(shots[0]['chapter'], 18), clip(shots[-1]['chapter'], 18)
    lines = [s['line'] for s in shots if s['line']]
    opening = clip(' '.join(lines[:2]), 260)
    ending = clip(lines[-1], 95)
    question = next((v.strip()+'？' for v in re.findall(r'([^。！？\n]{5,32})？', '。'.join(lines)) if v.strip()), '')
    titles = [title, f'{subject}｜从「{first}」讲起', f'换个角度看「{subject}」',
              f'从{first}到{last}，聊聊{subject}', f'关于{subject}，我想多问一句',
              f'{subject}，你留意过这些细节吗？', f'拆开来看 · {subject}',
              f'把{subject}讲给第一次接触它的人', f'{subject}，还有哪些问题值得追问？',
              f'带着「{first}」这个线索，再看{subject}', f'一条线索，读懂{subject}',
              question or f'聊完{subject}，再回头看{last}']
    summaries = [opening+'\n\n这期聊的是「'+title+'」。\n\n{chapters}',
                 title+'\n\n'+opening+'\n\n'+ending+'\n\n章节导航\n{chapters}']
    return dict(titles=list(dict.fromkeys(titles)),
                artwork=[clip(title, 20), clip(question or '从「'+first+'」说起', 22), clip(last+'，然后呢？', 20)],
                introductions={name: dict(index=i+1, cover=1, description=body.replace('{chapters}', '', body.count('{chapters}')-1),
                                         comment='如果换作你，关于「'+subject+'」还想追问什么？')
                               for i,(name,body) in enumerate(zip(content.PLATFORMS, summaries))})


def validate(value):
    content.fields(value, 'titles artwork introductions')
    t, a, intro = value['titles'], value['artwork'], value['introductions']
    check(isinstance(t, list) and 10 <= len(t) <= 20 and isinstance(a, list) and len(a) == 3,
          '请给出 10 至 20 个标题和三组封面字。')
    titles = [content.text(x, 180) for x in t]
    check(len(set(titles)) == len(titles), '请移除重复标题。')
    check(isinstance(intro, dict) and set(intro) == set(content.PLATFORMS), '请核对双平台简介。')
    for row in intro.values():
        content.fields(row, 'index cover description comment')
        content.integer(row['index'], 1, len(t))
        content.integer(row['cover'], 1, 3)
        content.text(row['comment'], 1200)
        check(content.text(row['description'], 10000).count('{chapters}') == 1, '请保留一个 {chapters}。')
    return dict(titles=titles, artwork=[content.text(x, 24) for x in a], introductions=intro)


def wrap(value, count):
    """Balance headline lines, keeping closing punctuation with its phrase."""
    rows = []
    while len(value)>count:
        n = (len(value)+count-1)//count
        split = (len(value)+n-1)//n
        punctuation = '，。？！、；：,.!?”』）》'
        for i in range(max(1,split-2),min(count,len(value)-1)+1):
            if value[i-1] in punctuation and abs(i-split)<=2:
                split=i
                break
        if value[split] in punctuation and split<count:
            split+=1
        rows.append(value[:split])
        value=value[split:]
    return rows+[value]


def typeset(draw, value, rect, color, size, lines=1, center=False, *, breaks=None):
    x, y, w, h = rect
    value = ' '.join(value.split())
    # Count ideographs as full em. Measure mixed Latin/CJK lines before committing.
    for px in range(size, 8, -3):
        f = font(px)
        count = max(1, int(w/px))
        if breaks and ''.join(breaks)==value:
            chunks=breaks
        elif lines == 1:
            chunks = [value]
        else:
            chunks = wrap(value,count)
        if len(chunks) <= lines and len(chunks)*px*1.18 <= h and all(f.getlength(t) <= w for t in chunks):
            break
    top = y+(h-len(chunks)*px*1.18)/2
    for i, t in enumerate(chunks):
        left = x+(w-f.getlength(t))/2 if center else x
        draw.text((left, top+px*1.18*i), t, font=f, fill=color, stroke_width=px//68, stroke_fill=color)


def motif(draw, xy, r, kind, palette, t):
    """Motion diagrams, deliberately free of invented quantitative scales."""
    bg, ink, color, soft = palette
    x, y = xy
    def pos(a, scale=1):
        return x+cos(a)*r*scale, y+sin(a)*r*scale
    def circle(pt, radius, fill=None, outline=None, width=2):
        u,v = pt
        draw.ellipse((u-radius,v-radius,u+radius,v+radius),fill,outline,width)
    if kind == 0:
        for i in range(3):
            scale = .44+.25*i
            circle(xy, r*scale, outline=soft)
            a = (i*.64+t*(1.6-i*.29))*pi
            circle(pos(a, scale), r*(.045+i*.018), (ink,color,ink)[i])
        circle(xy, r*.23, color)
        for i in range(48):
            draw.line([pos(i*pi/24),pos(i*pi/24,1.05 if i%4==0 else 1.02)],soft,3)
    elif kind == 1:
        for i in range(36):
            a = i*pi/18+t*.85
            scale = .61+.25*sin(a*3+t*6)
            draw.line([pos(a,.33),pos(a,scale+.19)],color if i<12 else ink,max(3,int(r*.034)))
            circle(pos(a, scale+.19), r*.017, color if i<12 else ink)
        circle(xy, r*.24, outline=color, width=6)
    elif kind == 3:
        # A changing horizon with windows and crossing lights.
        circle((x+r*(t-.6), y-r*(.4+.23*sin(pi*t))),r*.26,color)
        for n in range(8):
            dx=x-r+n*r*.25
            top=y+r*(.13+.24*cos(n*4.1))
            draw.rectangle((dx,top,dx+r*.22,y+r*.59),soft)
            for j in range(3):
                if (j+n)%3:
                    draw.rectangle((dx+.04*r,top+(.05+j*.095)*r,dx+.12*r,top+(.08+j*.095)*r),
                                   ink if n+j<3+t*6 else bg)
        for j in range(3):
            dx=x-r+((t*2+j*.67)%2)*r
            draw.line((dx,y+r*(.72+j*.07),dx+r*.1,y+r*(.72+j*.07)),color,4)
    elif kind == 4:
        # An opening folio.
        for sign in (-1,1):
            for j in range(3):
                f=.80+.09*j
                a=.15+j*.08+t*.09
                def page(u,v):
                    return x+sign*r*u*f,y+r*(v-u*a)
                draw.polygon([page(0,-.43),page(1,-.43),page(1,.72),page(0,.72)],
                             bg,outline=ink,width=max(2,int(r*.014)))
            for n in range(5):
                yy=-.25+n*.17
                draw.line([page(.12,yy),page(.75 if n%3 else .55,yy)],color if n==int(t*5) else soft,6)
    elif kind == 5:
        nodes=[pos(i*pi/3+t*.3,.82+.13*sin(t*4+i)) for i in range(6)]
        for i,point in enumerate(nodes):
            draw.line([point,xy,nodes[i-1],point],soft,4)
            circle(point,r*.115,color if i==int(t*6) else ink)
        circle(xy,r*.22,color)
        circle(xy,r*.094,bg)
    else:
        for j in range(4):
            path = [(x-r+i*r/60,y+sin(i*.07+j*.38+t*4)*r*(.27+j*.09)+(j-2)*r*.13) for i in range(121)]
            draw.line(path,color if j==1 else soft,max(2,int(r*.018)))
            circle(path[int(20+80*t)],r*.053,ink)
        circle(xy,r*.98,outline=soft)


def covers(folder, artwork, *, layouts=None):
    from PIL import Image, ImageDraw
    for i, (caption, pal) in enumerate(zip(artwork, PALETTES.values()), 1):
        bg, ink, accent, soft = pal
        for fmt, (w,h) in packaging.SIZES.items():
            wide = fmt == 'wide'
            im = Image.new('RGB',(w,h),bg)
            d = ImageDraw.Draw(im)
            if i == 1:
                x,y,r = (1440,530,365) if wide else (1200,760,308)
                box = (90,125 if wide else 70,925 if wide else 810,815 if wide else 1000)
                d.rectangle((100,90,405,108),accent)
            elif i == 2:
                x,y,r = (435,540,340) if wide else (795,305,230)
                box = (905,85,925,910) if wide else (110,596,1380,535)
                d.line((80,h-56,w-80,h-56),accent,10)
            else:
                x,y,r = (1470,750,315) if wide else (1160,825,292)
                box = (95,58,990 if wide else 860,940 if wide else 1090)
                d.rectangle((w-180,0,w-82,280),accent)
            motif(d,(x,y),r,i-1,pal,.28)
            typeset(d,caption,box,ink,222,4,breaks=layouts[i-1] if layouts else None)
            im.save(folder/(str(i)+fmt+'.jpg'),quality=95,subsampling=0)


def graphics(shot, number, cues, start, end, style, size, still=None):
    from PIL import Image, ImageDraw, ImageOps
    w,h = size
    pal = PALETTES[style]
    bg, ink, accent, quiet = pal
    line = shot['line'] or shot['chapter']
    screen = re.search(r'(?:屏幕字|大字|标题)\s*[：:]\s*([^；;\n]{1,26})', shot['visual'])
    parts = [s.strip() for s in re.split('[。！？；，,]', line) if s.strip()]
    emphasis = clip(screen[1] if screen else next((s for s in parts if 4<=len(s)<=18), line), 24)
    topics = ['轨道|星|圆|行星|环|月','光|时间|刻度|轮|太阳','波|线|海|流|声',
              '街|路灯|窗|店|楼|城市|小区|建筑','书|读|文稿|报纸|档案|笔记','网络|连接|芯片|算法|数据|电脑']
    subject = next((i for i in (3,4,5) if re.search(topics[i],line)), number%3)
    kind = next((i for i, pattern in enumerate(topics) if re.search(pattern,shot['visual'].split('屏幕字')[0])),
                subject)
    base = Image.new('RGB', size, bg)
    d = ImageDraw.Draw(base)
    margin = w//16
    d.rectangle((margin,h*.107,margin*1.5,h*.115),accent)
    typeset(d, '%02d    /    '%(number+1)+clip(shot['chapter'],26),
            (margin*1.8,h*.07,w*.75,h*.077), ink,w//47)
    if still:
        with Image.open(still) as image:
            check(image.width*image.height<=30000000, '单镜图片过大。')
            photo=ImageOps.fit(ImageOps.exif_transpose(image).convert('RGB'),(int(w*.46),int(h*.57)))
        base.paste(photo,(int(w*.48),int(h*.19)))
    typeset(d, emphasis,(margin,h*.18,w*(.385 if still else .47),h*.56),ink,w//15,4)
    d.line((margin,h*.795,w-margin,h*.795),quiet,2)
    current = None
    for frame in range(start,end):
        # Keep caption layout stable while the diagram and read head continue to move.
        cue = next((c['text'] for c in cues if c['start']<=frame<c['end']), '')
        if current != cue:
            current = cue
            page = base.copy()
            if cue:
                typeset(ImageDraw.Draw(page),cue,(margin,h*.83,w-2*margin,h*.105),ink,w//29,1,True)
        im = page.copy()
        draw = ImageDraw.Draw(im)
        t = frame/shot['frames']
        if not still:
            motif(draw,(w*.746,h*.47),h*.26,kind,pal,t)
        draw.line((margin,h*.795,margin+(w-2*margin)*t,h*.795),accent,5)
        yield im.tobytes()
