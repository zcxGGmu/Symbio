"""Bounded local tools. No shell strings, input URLs or executable model output."""
from array import array
from functools import lru_cache
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

import engine
from desk import check

LOCATIONS=('/opt/homebrew/bin','/usr/local/bin',*map(str,sorted(Path('/Applications/Hermes Agent.app/Contents/Resources/agent-payload/tools').glob('ffmpeg-*-darwin-*'),reverse=True)), '/Applications/Peach.app/Contents/Resources/tools/ffmpeg/bin')
FORMATS='wav,mp3,mov,flac,aac,png_pipe,jpeg_pipe,image2,matroska,webm'
SIZES={'H':(1920,1080),'V':(1080,1920)}
OPS=['核对分镜','检查素材','生成画面','编排运镜','整理口播','生成字幕','剪辑镜头','合成双画幅','检测交付文件']

def tools():
    app=engine.ROOT/'Symbio.app'/'Contents' if engine.ROOT==engine.STORAGE else engine.ROOT.parent.parent
    art=app/'Helpers'/'StudioArt'
    paths={'StudioArt':str(art) if os.access(art,os.X_OK) else ''}
    for key in ('ffmpeg','ffprobe'):
        paths[key]=next((str(Path(p)/key) for p in LOCATIONS if os.access(Path(p)/key,os.X_OK)),'')
    return paths

def run(cmd,stdin=None,timeout=360):
    try:
        r=subprocess.run(list(map(str,cmd)),input=stdin or b'',capture_output=True,timeout=timeout,
                         env={'PATH':'/usr/bin:/bin','LANG':'en_US.UTF-8'})
    except subprocess.TimeoutExpired:
        raise ValueError('本机工具超时。已停止本次进程，可检查素材后重试。') from None
    name=Path(cmd[0]).name
    check(not r.returncode,name+' 执行失败。请检查素材格式、时长、磁盘或工具版本。')
    return r.stdout

def draw(dest,spec):
    run([tools()['StudioArt'],dest],json.dumps(spec,ensure_ascii=False).encode(),timeout=30)

def probe(path):
    # Some bundled ffprobe builds lack image decoders. Read the image header
    # with macOS ImageIO before allowing FFmpeg to open an uploaded still.
    if Path(path).suffix in ('.png','.jpg'):
        header=run(['/usr/bin/sips','-g','format','-g','pixelWidth','-g','pixelHeight',path],timeout=20).decode()
        fields=dict(re.findall(r'  (format|pixelWidth|pixelHeight): (\w+)',header))
        check(fields.get('format') in ('jpeg','png'),'请导入 PNG 或 JPEG 图片。')
        w,h=int(fields['pixelWidth']),int(fields['pixelHeight'])
        check(0<w*h<=50000000,'图片无法读取，或分辨率过大。')
        return dict(streams=[dict(codec_type='video',width=w,height=h)])
    info=json.loads(run([tools()['ffprobe'],'-v','error','-protocol_whitelist','file',
                         '-format_whitelist',FORMATS,'-show_entries',
                         'stream=codec_type,width,height,nb_frames,codec_name,duration:format=duration',
                         '-of','json',path],timeout=45))
    return info

def ff(*args):
    return run([tools()['ffmpeg'],'-v','error','-xerror','-nostdin','-y',*args])

def media_input(path):
    return ['-protocol_whitelist','file','-format_whitelist',FORMATS,'-i',path]

def waveform(path):
    pcm=array('h',ff(*media_input(path),'-t','600','-vn','-ac','1','-ar','4000','-f','s16le','pipe:1'))
    check(len(pcm)>0,'录音中没有可读取的采样。')
    width=max(1,len(pcm)//400)
    return dict(length=round(len(pcm)/4000,3),peaks=[
        round(18*(max(map(abs,pcm[i:i+width]))/32768)**.5) for i in range(0,len(pcm),width)])

def stamp(frame):
    ms=round(frame*1000/30)
    return '%02d:%02d:%02d,%03d'%(ms//3600000,ms//60000%60,ms//1000%60,ms%1000)

def captions(shots):
    offset=0
    for i,s in enumerate(shots):
        texts=[]
        for piece in re.findall(r'[^，。！、？：；,?!\n]+[，。！、？：；,?!]*',s['line']):
            piece=piece.strip()
            while piece:
                part,piece=piece[:18],piece[18:]
                if texts and len(texts[-1])+len(part)<=16:texts[-1]+=part
                else:texts.append(part)
        check(texts,'口播内容为空。')
        frames=s['seconds']*30
        total=sum(map(len,texts))
        a=0
        for n,txt in enumerate(texts):
            b=round(frames*sum(map(len,texts[:n+1]))/total)
            check(b>a,'字幕分段过密，请延长镜头。')
            yield dict(shot=i,start=offset+a,end=offset+b,line=txt)
            a=b
        offset+=frames

def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for data in iter(lambda:f.read(1048576),b''):h.update(data)
    return h.hexdigest()

@lru_cache(maxsize=32)
def _digest(path, device, inode, size, modified, changed):
    return digest(path)

def preview_digest(path):
    # Project views and range requests can share a read until the file changes.
    stat = path.stat()
    return _digest(path, stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns)

def write(path,data):
    path.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')

def reframe(shot,fmt,w,h):
    # Fractions of the excess area after scaling, from left/top to right/bottom.
    zoom,x,y=shot.get('framing',{}).get(fmt,[100,50,50])
    width,height=((a*zoom+199)//200*2 for a in (w,h))
    return (f'scale={width}:{height}:force_original_aspect_ratio=increase:force_divisible_by=2,'
            f'crop={w}:{h}:(iw-ow)*{x}/100:(ih-oh)*{y}/100,setsar=1')

def motion_window(shot,generated):
    # Restrict retiming to the known 30 fps, fixed-duration SVD source.
    if not generated or 'take' not in shot:return None
    frames=shot['seconds']*30
    return tuple(round(p*frames/100) for p in shot['take'])

def motion_filter(window,frames):
    if not window:return 'fps=30,'
    a,b=window
    return (f'trim=start_frame={a}:end_frame={b},settb=1/90000,setpts=(PTS-STARTPTS)*{frames}/{b-a},'
            'tpad=stop_duration=0.6:stop_mode=clone,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,'
            f'trim=end_frame={frames},')

def process(folder,shots,source,voice,final,cache,update,options=None,prior=None,on_asset=None,narration=None):
    import studio_captions,studio_comfy
    options=options or {}
    align=options.get('timing')=='whisperx'
    cinema=options.get('cinema',False)
    headline=options.get('headline','') if cinema else ''
    series=options.get('series','') if headline else ''
    if headline:options=dict(options,series=series)
    generated={}
    verified={}
    cache.mkdir(parents=True,exist_ok=True)
    folder.mkdir(parents=True,exist_ok=False)
    check(all(tools().values()),'制作工具未就绪，检查 StudioArt、ffmpeg、ffprobe。')
    duration=sum(s['seconds'] for s in shots)
    update(0,'DSH 分镜计划 · %d 镜 · %d 帧'%(len(shots),duration*30))
    cues=list(captions(shots))
    check(shutil.disk_usage(folder).free>250_000_000+duration*1_500_000,'可用空间不足，先清理其他文件。')
    update(1,'ffprobe · 核对 %d 份导入文件'%(len(source)+int(bool(voice))))
    for i,path in source.items():
        info=probe(path)
        stream=next((v for v in info['streams'] if v['codec_type']=='video'),{})
        check(0<stream.get('width',0)*stream.get('height',0)<=50000000,'图片或视频无法读取，或分辨率过大。')
        if path.suffix in ('.mov','.mp4'):
            check(float(info['format'].get('duration',0))+.02>=shots[i]['seconds'],'第 %d 镜片段时长不够。'%(i+1))
    if voice:
        if narration:
            check(digest(voice)==narration['sha256'],'自动配音文件已变更，请重新合成。')
            shutil.copyfile(voice,folder/'旁白.wav')
            voice=folder/'旁白.wav'
            check(digest(voice)==narration['sha256'],'配音复制校验失败。')
            write(folder/'narration.json',narration)
        info=probe(voice)
        check(any(x['codec_type']=='audio' for x in info['streams']),'录音中没有音轨。')
        check(float(info['format'].get('duration',0))<=duration+.15,'录音长于成片，先调整录音或分镜，避免截断。')
    if any(s.get('generator','art')!='art' for s in shots):
        source,generated,verified=studio_comfy.materialize(folder,shots,source,cache.parent/'生成素材',
            update,sys.modules[__name__],prior.get('generated',{}) if prior is not None else None,on_asset)
    update(2,'ComfyUI · %d 个生成镜头已就绪'%len(generated) if generated else '本机绘图与导入素材 · 生成横竖版画面')
    sizes={k:(w,h) if final else (w//2,h//2) for k,(w,h) in SIZES.items()}
    windows=[motion_window(s,'video' in generated.get(str(i),{})) for i,s in enumerate(shots)]
    for k,(w,h) in sizes.items():
        for i,s in enumerate(shots):
            png=folder/f'{k}{i}.png'
            if i in source:
                seek=['-ss',windows[i][0]/30] if windows[i] else []
                ff(*seek,*media_input(source[i]),'-vf',reframe(s,k,w,h),
                   '-frames:v','1',png)
            else:
                cover=bool(i==0 and headline)
                draw(png,dict(s,width=w,height=h,title='' if cover else s['title'],
                    count='' if cover else '%02d   /   %02d'%(i+1,len(shots))))
    update(3,'时间轴 · 30 fps · 样片与成片分别从源素材渲染')
    update(4,('Qwen3-TTS · '+narration['speaker']+' · 24 kHz → 双声道 AAC') if narration else
           'FFmpeg · 录音转双声道 AAC' if voice else '未导入口播 · 制作无声字幕版')
    if voice:
        ff(*media_input(voice),'-vn','-af','apad','-ar','48000','-ac','2','-t',duration,'-c:a','aac','-b:a','160k',folder/'voice.m4a')
    alignment=None
    if align:
        update(5,'WhisperX · 中文逐字强制对齐')
        alignment,cues=studio_captions.compute(shots,voice,cache,sys.modules[__name__])
        write(folder/'alignment.json',alignment)
        update(5,'WhisperX · %d 字 · %d 条字幕'%(len(alignment['chars']),len(cues)))
    else:update(5,'字幕排版 · %d 条 · 按文稿时长分配'%len(cues))
    if prior is not None:check(prior.get('cues')==cues,'字幕时间轴与样片不一致，请重新制作样片。')
    write(folder/'timeline.json',dict(fps=30,shots=shots,cues=cues,formats=sizes,options=options))
    (folder/'captions.srt').write_text(''.join('%d\n%s --> %s\n%s\n\n'%(i+1,stamp(q['start']),stamp(q['end']),q['line'])
                                 for i,q in enumerate(cues)),encoding='utf8')
    reused=0
    for k,(w,h) in sizes.items():
        parts=[]
        for i,s in enumerate(shots):
            update(6,'FFmpeg · '+k+' · 镜头 %d / %d，复用 %d'%(i+1,len(shots),reused))
            img=folder/f'{k}{i}.png'
            movie=source.get(i)
            video=movie and movie.suffix in ('.mov','.mp4')
            offset=sum(x['seconds']*30 for x in shots[:i])
            rows=[dict(q,start=q['start']-offset,end=q['end']-offset) for q in cues if q['shot']==i]
            title=headline if i==0 else ''
            key=hashlib.sha256(json.dumps([7,dict(s,locked=False),w,h,digest(img),digest(movie) if video else None,
                rows,cinema,title,series if title else '',i==len(shots)-1],sort_keys=True).encode()).hexdigest()
            dest=cache/(key+'.mp4')
            path=folder/f'seg-{k}{i}.mp4'
            if not dest.is_file() or dest.is_symlink():
                frames=s['seconds']*30
                if video:
                    args=media_input(movie)
                    vf=motion_filter(windows[i],frames)+reframe(s,k,w,h)
                else:
                    args=['-i',img]
                    z={'push':f'1+on*0.055/{frames}','pull':f'1.055-on*0.055/{frames}','still':'1'}[s['motion']]
                    vf=f'scale=iw*2:ih*2,zoompan=z={z}:x=iw/2-iw/zoom/2:y=ih/2-ih/zoom/2:d={frames}:s={w}x{h}:fps=30,setsar=1'
                graph='[0:v]'+vf+'[v0]'
                for j,q in enumerate(rows,1):
                    label=folder/f'caption-{k}-{i}-{j}.png'
                    draw(label,dict(width=w,height=h,caption=q['line'],cinema=cinema))
                    args+=['-i',label]
                    start=q['start']
                    end=q['end']
                    graph+=f";[v{j-1}][{j}:v]overlay=enable='gte(n,{start})*lt(n,{end})'[v{j}]"
                tail=f'v{len(rows)}'
                if title:
                    label=folder/f'caption-{k}-title.png'
                    draw(label,dict(width=w,height=h,headline=title,series=series))
                    args+=['-i',label]
                    stop=min(s['seconds']-.5,4.3)
                    graph+=f';[{len(rows)+1}:v]loop=loop=-1:size=1:start=0,setpts=N/(30*TB),format=rgba,fade=t=in:st=0.12:d=0.42:alpha=1,fade=t=out:st={stop}:d=0.4:alpha=1[title]'
                    graph+=f';[{tail}][title]overlay=shortest=1[headline]'
                    tail='headline'
                if cinema and (i==0 or i==len(shots)-1):
                    fades=[]
                    if i==0:fades.append('fade=t=in:st=0:d=0.24')
                    if i==len(shots)-1:fades.append(f"fade=t=out:st={s['seconds']-.48}:d=0.48")
                    graph+=f";[{tail}]"+','.join(fades)+'[graded]'
                    tail='graded'
                ff(*args,'-filter_complex',graph,'-map',f'[{tail}]','-an','-frames:v',frames,
                   '-c:v','libx264','-threads',4,'-preset','veryfast','-crf','17' if final else '21','-pix_fmt','yuv420p',path)
                check(int(probe(path)['streams'][0].get('nb_frames',0))==frames,'镜头帧数不足，请更换素材。')
                os.replace(path,dest)
            else:reused+=1
            # Only host-generated, relative file names enter concat lists.
            shutil.copyfile(dest,path)
            parts.append("file '"+path.name+"'")
        (folder/(k+'.txt')).write_text('\n'.join(parts)+'\n')
    update(7,'FFmpeg · 双比例合成，复用 %d 个片段'%reused)
    for k in sizes:
        args=['-f','concat','-safe','1','-i',folder/(k+'.txt')]
        if voice:args+=['-i',folder/'voice.m4a','-map','0:v','-map','1:a']
        ff(*args,'-c','copy','-movflags','+faststart',folder/(k+'.mp4'))
        if headline:
            # The opening fades up from black. Export a separate fully lit cover
            # with the same typesetting, excluding the timed speech captions.
            label=folder/f'caption-{k}-title.png'
            if not label.exists():draw(label,dict(width=w,height=h,headline=headline,series=series))
            cover=folder/(k+'0.png')
            temp=folder/('caption-'+k+'-poster.png')
            ff('-i',cover,'-i',label,'-filter_complex','[0:v][1:v]overlay=format=rgb',
               '-frames:v','1',temp)
            os.replace(temp,cover)
    update(8,'ffprobe · 帧数、时长、分辨率、音轨与全片解码')
    report={'duration':duration,'audio':bool(voice),'reused':reused,'captions':len(cues),'files':{}}
    for k,(w,h) in sizes.items():
        path=folder/(k+'.mp4')
        info=probe(path)
        v=next(x for x in info['streams'] if x['codec_type']=='video')
        check(v['width']==w and v['height']==h and int(v['nb_frames'])==duration*30 and
              abs(float(v['duration'])-duration)<.05 and (not voice or any(x['codec_type']=='audio' for x in info['streams'])),
              '输出参数或帧数不匹配。')
        ff(*media_input(path),'-f','null','-')
        report['files'][k]=dict(width=w,height=h,frames=int(v['nb_frames']),size=path.stat().st_size,sha256=digest(path))
    report['srt']=digest(folder/'captions.srt')
    if voice:report['voice']=digest(voice)
    if narration:
        (folder/'母稿.txt').write_text('\n\n'.join(s['line'] for s in shots),encoding='utf-8')
        report['narration']=dict(speaker=narration['speaker'],pace=narration['pace'],
            sha256=digest(folder/'narration.json'),script=digest(folder/'母稿.txt'))
    report['timeline']=digest(folder/'timeline.json')
    report['timing']='whisperx' if align else 'script'
    report['cueList']=cues
    if generated:
        report['generation']=generated
        report['generated']=verified
        report['generationDigest']=digest(folder/'generation.json')
    if alignment:
        report['alignment']=dict(version=alignment['version'],model=alignment['model'],
            count=len(alignment['chars']),sha256=digest(folder/'alignment.json'))
    report['covers']={k+'0.png':digest(folder/(k+'0.png')) for k in sizes}
    write(folder/'report.json',report)
    for p in folder.iterdir():
        if p.name.startswith(('caption-','seg-')) or p.name in ('H.txt','V.txt','voice.m4a'):p.unlink()
    return report
