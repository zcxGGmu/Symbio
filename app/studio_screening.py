"""Chapter-level licensed music selection and inspection of decoded, rendered media."""
from array import array
import itertools
from math import log10, sqrt
from pathlib import Path
import tempfile

from desk import check
import studio_direction as direction
import studio_director_tools as tools
import studio_inputs as inputs
import studio_render as media


def profile(path):
    """Estimate relative activity and level from an authorised instrumental."""
    pcm=array('h',media.ff(*media.media_input(path),'-vn','-ar','4000','-ac','1',
                           '-t','180','-f','s16le','pipe:1'))
    if len(pcm)<16000:
        return
    power=sum(x*x for x in pcm)/len(pcm)
    if power<2500:
        return
    level=10*log10(power/32768**2)
    energy=[sqrt(sum(x*x for x in pcm[i:i+400])/400) for i in range(0,len(pcm)-400,400)]
    rhythm=sum(max(0,b-a) for a,b in zip(energy,energy[1:]))/len(energy)/sqrt(power)
    brightness=sum(abs(a-b) for a,b in zip(pcm,pcm[1:]))/len(pcm)/sqrt(power)
    return rhythm+brightness,level


def score(home,shots,outline,library,report,poll):
    report('分析授权曲库 · 测量响度与节奏起伏')
    tracks=[]
    for name,path in library.items():
        poll()
        info=profile(path)
        if info:
            tracks.append((*info,name,path))
    check(tracks,'授权曲库没有可用的音乐。')
    tracks.sort()
    moods={x[0]:x[2] for x in outline}
    sections=[(name,sum(s['frames'] for s in group)/30) for name,group in
              itertools.groupby(shots,key=lambda s:s['chapter'])]
    check(len(sections)<=16,'章节数量异常。')
    args,graph,choices=[],[],[]
    for i,(name,seconds) in enumerate(sections):
        mood=moods.get(name,'舒缓')
        target=.95 if '轻快' in mood else .68 if '紧张' in mood else .12
        def cost(j):
            uses=[r['name'] for r in choices]
            repeated=tracks[j][2] in uses[-1:]
            return abs(j/max(1,len(tracks)-1)-target)+uses.count(tracks[j][2])*.34+int(repeated)
        activity,db,title,path=tracks[min(range(len(tracks)),key=cost)]
        choices.append(dict(chapter=name,name=title,mood=mood,level=round(db,1),activity=round(activity,3)))
        args+=['-stream_loop','-1',*media.media_input(path)]
        length=seconds+int(i>0)+int(i<len(sections)-1)
        graph.append('[%d:a]aresample=48000,aformat=channel_layouts=stereo,volume=%.2fdB,atrim=duration=%.8f,asetpts=PTS-STARTPTS[t%d]'%
                     (i,max(-20,min(7,-20-db)),length,i))
        if i:
            graph.append('[%s][t%d]acrossfade=d=2:c1=qsin:c2=qsin[m%d]'%('t0' if i==1 else 'm%d'%(i-1),i,i))
    report('按章配乐 · 两秒交叉淡化')
    with tempfile.TemporaryDirectory(dir=home) as tmp:
        path=Path(tmp)/'soundtrack.wav'
        key='m%d'%(len(sections)-1) if len(sections)>1 else 't0'
        media.ff(*args,'-filter_complex',';'.join(graph),'-map','['+key+']','-c:a','pcm_s16le',path)
        return tools.keep(home,path,'music'),choices


def screen(movie,shots,frames,home,report,poll):
    """Check the actual MP4. Sample every shot, not just the generation inputs."""
    from PIL import Image, ImageStat
    report('审片 · 解码混音，检测逐镜中帧与语音电平')
    pcm=array('h',media.ff(*media.media_input(movie),'-vn','-ar',8000,'-ac',1,'-f','s16le','pipe:1'))
    check(len(pcm) and max(map(abs,pcm))<32767,'混音削波或缺失。')
    rms=10*log10(max(1,sum(x*x for x in pcm)/len(pcm))/32768**2)
    check(-40<rms<-7,'混音电平不适合试映。')
    at=0
    times=[]
    for s in shots:
        if at>=frames:
            break
        times.append((at+min(at+s['frames'],frames))//2)
        at+=s['frames']
    check(at>=frames and times,'镜长与成片不一致。')
    with tempfile.TemporaryDirectory(dir=home) as tmp:
        expr='+'.join('eq(n,%d)'%n for n in times)
        media.ff(*media.media_input(movie),'-vf',"select='"+expr+"',scale=512:288",'-fps_mode','vfr',
                 '-q:v','2',Path(tmp)/'%03d.jpg')
        paths,descriptions=[],[]
        for n in range(len(times)):
            poll()
            path=Path(tmp)/('%03d.jpg'%(n+1))
            with Image.open(path) as im:
                stat=ImageStat.Stat(im.convert('L'))
                check(6<stat.mean[0]<249 and stat.stddev[0]>5,'第 %d 镜疑似黑屏或空画面。'%(n+1))
            note=direction.instructions(shots[n])
            if note['prompt']:
                paths.append(str(path))
                descriptions.append(note['prompt'])
        check(paths,'缺少待复核的生成场景。')
        report('审片 · CLIP 复核 %d 个成片场景'%len(paths))
        pred=tools.infer('rank',dict(images=paths,prompts=descriptions),poll)
        matches=[round(row[i],4) for i,row in enumerate(pred['match'])]
        check(min(matches)>.10,'成片有图文匹配异常的镜头，请人工复查。')
        return dict(frames=frames,checked=len(times),matches=matches,rms=round(rms,1),
                    sha256=media.digest(movie))
