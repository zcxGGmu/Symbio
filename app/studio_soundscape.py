"""Project-local score selection, diegetic cue placement and a dialogue-led stereo master."""
from array import array
from math import log10
import re
import subprocess
import wave

import desk
from desk import check
import studio_content as content
import studio_inputs as inputs
import studio_render as media
import studio_screening as screening
from studio_visual_motion import cue_time

BALANCES=('均衡','旁白优先','纯旁白')
MOODS={'好奇':'轻快','亲切':'舒缓','明快':'轻快','沉思':'舒缓','平实':'沉稳','收束':'舒缓'}


def directory():
    root=desk.root()
    folder=root/'内容视频'/'已授权环境音'
    check(folder.resolve()==root.resolve()/'内容视频'/'已授权环境音','环境音目录异常。')
    return folder


def ambience():
    path=directory()/'清单.json'
    check(not path.is_symlink(),'环境音清单不能为链接。')
    if not path.exists():
        return []
    check(path.is_file() and path.stat().st_size<=96000,'环境音清单过大。')
    items=inputs.read(path)
    check(isinstance(items,list) and len(items)<=32,'仅支持 32 条以内的环境音库。')
    result=[]
    for item in items:
        content.fields(item,'id title source tags license sha256 approved')
        if item['approved'] is False:
            continue
        check(item['approved'] is True and item['license'] in ('CC0','自有','许可使用','原创合成'),
              '请先核实环境音的授权。')
        for key in ('title','source'):
            check(content.text(item[key],80)==item[key],'请核对音效名称和来源。')
        tags=item['tags']
        check(isinstance(tags,list) and 1<=len(tags)<=12 and all(isinstance(x,str) and 2<=len(x.strip())<=24
              for x in tags),'请为环境音标记对应的词语。')
        name=item['id']
        check(isinstance(name,str) and re.fullmatch('[a-zA-Z0-9_-]{1,48}\\.wav',name)
              and all(r['id']!=name and r['sha256']!=item['sha256'] for r in result),'环境音文件名或摘要异常。')
        clip=path.parent/name
        check(not clip.is_symlink() and clip.is_file() and clip.stat().st_size<12500000
              and media.digest(clip)==item['sha256'],'环境音文件已失联或改变。')
        with wave.open(str(clip),'rb') as src:
            rate=src.getframerate()
            check(src.getsampwidth()==2 and src.getnchannels() in (1,2) and rate in (24000,44100,48000)
                  and rate//2<=src.getnframes()<=60*rate,'请提供半秒至 60 秒的 PCM16 环境音。')
            duration=src.getnframes()/rate
        result.append(dict(item,frames=int(duration*30)))
    return result


def events(shots,sheet,library):
    result=[]
    last={}
    start=0
    for shot in shots:
        n=shot['frames']
        options=[]
        for clip in library:
            name=clip['id']
            for tag in clip['tags']:
                if tag not in shot['line']:
                    continue
                length=min(clip['frames'],n,30*7)
                cue=cue_time(sheet[shot['id']],tag,n//2)
                begin=start+min(n-length,max(0,cue-length//3))
                if (length<24 or begin-last.get(name,-10000)<30*50
                        or result and begin<result[-1]['end']+30*3):
                    continue
                row=dict(shot=shot['id'],tag=tag,start=begin,end=begin+length,
                         **{k:clip[k] for k in ('id','title','license','source','sha256')})
                options.append(((name not in last,len(tag),-begin),row))
        if options and len(result)<32:
            event=max(options,key=lambda x:x[0])[1]
            last[event['id']]=event['end']
            result.append(event)
        start+=n
    return result


def rms(path):
    pcm=array('h',media.ff(*media.media_input(path),'-map','0:a:0','-ar','8000','-ac','1','-f','s16le','pipe:1'))
    check(pcm and any(pcm),'音轨缺失或静音。')
    return 10*log10(sum(x*x for x in pcm)/len(pcm)/32768**2)


def background(shots,plans,library,home,folder,report,poll):
    """Prefer a cue composed to picture. Otherwise select and crossfade chapter beds."""
    check(library,'当前区未准备授权配乐，可选纯旁白。')
    seconds=sum(s['frames'] for s in shots)/30
    candidate=[]
    for name,path in library.items():
        poll()
        duration=float(media.probe(path)['format']['duration'])
        delta=abs(duration-seconds)
        if delta<=1/30 and screening.profile(path):
            candidate.append((delta,name,path))
    chapters={}
    for shot,plan in zip(shots,plans):
        chapters.setdefault(shot['chapter'],MOODS[plan['tone']])
    if candidate:
        _,name,path=min(candidate)
        rows=[dict(chapter=k,name=name,mood=v) for k,v in chapters.items()]
        method='整片配乐'
    else:
        token,rows=screening.score(home,shots,[(k,'',v) for k,v in chapters.items()],library,report,poll)
        path=inputs.asset(home.name,'music',token)
        method='分章配乐'
    raw=folder/'score.wav'
    media.ff(*media.media_input(path),'-vn','-ar',48000,'-ac',2,'-af',
             'apad=whole_len=%d,atrim=end_sample=%d'%(round(seconds*48000),round(seconds*48000)),'-c:a','pcm_s16le',raw)
    return raw,method,rows


def effects(folder,events,frames,poll):
    if not events:
        return None
    args,graph,labels=[],[],[]
    for i,row in enumerate(events):
        poll()
        path=directory()/row['id']
        check(not path.is_symlink() and media.digest(path)==row['sha256'],'环境音在使用中变化。')
        seconds=(row['end']-row['start'])/30
        gain=min(36,-38-rms(path))
        row['gainDb']=round(gain,2)
        fade=min(.65,seconds/4)
        args+=media.media_input(path)
        graph.append(('[%d:a]aresample=48000,aformat=channel_layouts=stereo,atrim=end_sample=%d,'
                      'highpass=f=70,lowpass=f=9000,volume=%.3fdB,afade=t=in:d=%.6f,'
                      'afade=t=out:st=%.6f:d=%.6f,adelay=%dS:all=1[e%d]')%
                     (i,(row['end']-row['start'])*1600,gain,fade,seconds-fade,fade,row['start']*1600,i))
        labels.append('[e%d]'%i)
    graph.append(''.join(labels)+'amix=inputs=%d:normalize=0,apad=whole_len=%d,atrim=end_sample=%d[fx]'%
                 (len(labels),frames*1600,frames*1600))
    dest=folder/'ambience.wav'
    media.ff(*args,'-filter_complex',';'.join(graph),'-map','[fx]','-ar',48000,'-ac',2,'-c:a','pcm_s16le',dest)
    return dest


def measure(path):
    cmd=[media.tools()['ffmpeg'],'-hide_banner','-nostats','-nostdin',*media.media_input(path),
         '-vn','-af','ebur128=peak=true:framelog=verbose','-f','null','-']
    r=subprocess.run(list(map(str,cmd)),capture_output=True,timeout=150,env={'PATH':'/usr/bin:/bin','LANG':'C'})
    log=r.stderr.decode(errors='replace').split('Summary:')[-1]
    loud=re.search(r'I:\s+(-?[\d.]+) LUFS',log)
    peak=re.search(r'Peak:\s+(-?[\d.]+) dBFS',log)
    check(r.returncode==0 and loud and peak,'音轨响度检测失败。')
    return dict(lufs=float(loud[1]),truePeak=float(peak[1]))


def mix(folder,shots,plans,score,fx,balance):
    frames=sum(s['frames'] for s in shots)
    duration=frames/30
    voice=folder/'voice.wav'
    args=media.media_input(voice)
    graph=['[0:a]highpass=f=75,treble=g=-1.5:f=6800,equalizer=f=2800:t=q:w=1.2:g=0.6,'
           'acompressor=threshold=0.25:ratio=2:attack=12:release=130,aresample=48000,aformat=channel_layouts=stereo[v]']
    labels=['[v]']
    quiet=balance=='旁白优先'
    if score:
        args+=media.media_input(score)
        graph.append('[v]asplit=2[main][speech]')
        envelopes=[]
        start=0
        for s,p in zip(shots,plans):
            end=start+s['frames']/30
            if p['tone'] in ('沉思','收束'):
                envelopes.append('0.42*clip(min((t-%.6f)/.65,(%.6f-t)/.7),0,1)'%(start,end))
            start=end
        gain=max(-28,min(18,(-33 if quiet else -29.5)-rms(score)))
        graph.append(("[1:a]highpass=f=46,equalizer=f=2300:t=q:w=0.8:g=-2,volume=%.2fdB,"
                      "volume='1-%s':eval=frame,afade=t=in:d=0.35,afade=t=out:st=%.5f:d=1.5[bg]")%
                     (gain,'-'.join(envelopes) or '0',max(0,duration-1.5)))
        graph.append('[bg][speech]sidechaincompress=threshold=0.064:ratio=2.4:attack=20:release=370[bed]')
        labels=['[main]','[bed]']
    if fx:
        args+=media.media_input(fx)
        graph.append('[%d:a]volume=%gdB[field]'%(2 if score else 1,-5 if quiet else 0))
        labels.append('[field]')
    graph.append(''.join(labels)+'amix=inputs=%d:duration=first:normalize=0,'
                 'alimiter=limit=0.78:attack=5:release=90:latency=1:level=0[sum]'%len(labels))
    raw=folder/'bus.wav'
    media.ff(*args,'-filter_complex',';'.join(graph),'-map','[sum]','-ar',48000,'-ac',2,'-c:a','pcm_s16le',raw)
    loud=measure(raw)
    gain=max(-10,min(15,-17-loud['lufs']))
    master=folder/'mix.wav'
    media.ff(*media.media_input(raw),'-af',('volume=%.2fdB,alimiter=limit=0.785:attack=5:release=90:latency=1:level=0,'
             'apad=whole_len=%d,atrim=end_sample=%d')%(gain,frames*1600,frames*1600),'-c:a','pcm_s16le',master)
    with wave.open(str(master),'rb') as src:
        check(src.getparams()[:4]==(2,2,48000,frames*1600),'混音时长与画面不一致。')
    return dict(rate=48000,gain=gain,duck=bool(score),tracks={name:media.digest(path)
                for name,path in [('voice',voice),('music',score),('effects',fx)] if path},master=media.digest(master))
