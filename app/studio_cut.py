"""Shot based video worker. Every clip uses the confirmed script's absolute frame clock."""
from array import array
import hashlib
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import wave

from studio_progress import checkpoint
from desk import check
import studio_content as content
import studio_delivery as delivery
import studio_demo as demo
import studio_demo_audio as audio
import studio_design as design
import studio_cinema as cinema
import studio_direction as direction
import studio_film as film
import studio_inputs as inputs
import studio_render as media
import studio_precision as precision
import studio_voice as voice
from studio_timeline import Timeline, remap_cues

SAMPLES = audio.SAMPLES
RATE = audio.RATE
FPS = content.FPS
FORMAT = 1


def signature(data):
    return hashlib.sha256(content.encode(data).encode()).hexdigest()


def phrases(line, start, stop):
    """Estimated timing, preserving even spaces, punctuation and repeated phrases."""
    if not line:
        return []
    groups = []
    while line:
        n = min(21,len(line))
        if n<len(line):
            n = max([m.end() for m in re.finditer('[，。！？；：、,;?! ]',line[:n]) if m.end()>=8] or [n])
        while n < len(line) and line[n].isspace():
            n += 1
        groups.append(line[:n])
        line = line[n:]
    check(stop-start >= len(groups), '镜头太短，无法放入全部字幕。')
    length = sum(map(len,groups))
    at = start
    used = 0
    result = []
    for i,group in enumerate(groups,1):
        used += len(group)
        end = start+i+(stop-start-len(groups))*used//length
        result.append(dict(start=at,end=end,text=group))
        at=end
    return result


def get_voices(shots, speaker, cache, report, poll):
    """Batch the existing local synthesizer once. System voice is always explicit."""
    jobs, takes = {}, {}
    for shot in shots:
        line = shot['line']
        if not line:
            continue
        check('<|' not in line and '|>' not in line and '[[' not in line and ']]' not in line,
              '口播包含语音控制字符，请先修改文案。')
        key = voice.clip_key(line,speaker)
        path, record = voice.cache_file(cache,key,'.wav',media)
        if not record:
            jobs[key] = line
        takes[shot['id']] = path
    if jobs and speaker=='Tingting':
        for i,(key,line) in enumerate(jobs.items(),1):
            poll()
            report('系统普通话 · 合成第 %d / %d 段'%(i,len(jobs)))
            path = cache/(key+'.wav')
            with tempfile.TemporaryDirectory(dir=cache) as d:
                tmp = Path(d)/'voice.wav'
                media.run(['/usr/bin/say','-v','Tingting','-o',tmp,'--file-format=WAVE',
                           '--data-format=LEI16@24000','-f','-'],stdin=line.encode('utf8'))
                check(tmp.is_file() and tmp.stat().st_size>4096, '系统普通话不可用，请选择本机音色或导入录音。')
                tmp.replace(path)
            voice.register(path,dict(speaker=speaker),media)
    elif jobs:
        check(voice.installed(), '本机 Qwen3-TTS 未就绪，请改选系统普通话或导入录音。')
        voice.generate(jobs,cache,speaker,report,poll)
    return takes


def timing(shot, path, number, precise=False):
    frames = shot['frames']
    if not path:
        return bytes(frames*SAMPLES*2), []
    with wave.open(str(path),'rb') as f:
        check(f.getparams()[:3]==(1,2,RATE),'配音格式异常。')
        count = f.getnframes()
        check(count>0, '配音为空，请重新生成。')
        pcm = f.readframes(count)
    speed = count/(SAMPLES*max(1,frames-5))
    check(frames>=7 and speed<=(1.12 if precise else 1.28), '第 %d 镜配音约 %.1f 秒，镜长 %.1f 秒。请将本镜调到至少 %d 帧或精简台词。'%
          (number,count/RATE,frames/FPS,(count+SAMPLES-1)//SAMPLES+6))
    if speed>1:
        pcm=media.run([media.tools()['ffmpeg'],'-v','error','-f','s16le','-ar',RATE,'-ac',1,'-i','pipe:0',
                       '-af','atempo=%.8f'%speed,'-f','s16le','pipe:1'],stdin=pcm)
    free=frames*SAMPLES-len(pcm)//2
    check(free>=SAMPLES and max(map(abs,array('h',pcm)),default=0)>50,'第 %d 镜口播过长或静音。'%number)
    lead = min(6*SAMPLES,free//2)
    data=bytes(lead*2)+pcm+bytes((free-lead)*2)
    return data, phrases(shot['line'],lead//SAMPLES,(lead+len(pcm)//2+SAMPLES-1)//SAMPLES)


def import_voice(path, temp, frames):
    dest=temp/'import.wav'
    media.ff(*media.media_input(path),'-map','0:a:0','-ar',RATE,'-ac',1,'-t',str(frames/FPS+1),
             '-c:a','pcm_s16le',dest)
    with wave.open(str(dest),'rb') as src:
        check(abs(src.getnframes()-frames*SAMPLES) <= SAMPLES, '请导入与完整分镜时长一致的旁白（误差最多一帧）。')
    return dest


def picture(dest, size, images, frames, poll):
    command=[media.tools()['ffmpeg'],'-v','error','-nostdin','-xerror','-f','rawvideo','-pix_fmt','rgb24',
             '-s','%dx%d'%size,'-framerate',FPS,'-i','pipe:0','-an','-c:v','libx264','-preset','veryfast',
             '-crf',17,'-pix_fmt','yuv420p','-bf','0','-g',60,'-video_track_timescale',90000,dest]
    with subprocess.Popen(list(map(str,command)),stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL,env={'PATH':'/usr/bin:/bin','LANG':'en_US.UTF-8'}) as proc:
        try:
            count=0
            for im in images:
                if count%15==0:
                    poll()
                proc.stdin.write(im)
                count+=1
            proc.stdin.close()
            check(count==frames and proc.wait(timeout=90)==0,'分镜编码失败。')
        finally:
            if proc.poll() is None:
                proc.kill()
    check(int(media.probe(dest)['streams'][0]['nb_frames'])==frames,'分镜编码缺帧。')


def render_part(cache, spec, size, shot, index, cues, a, b, style, still, poll, previous, directed=False):
    if isinstance(directed,dict):
        spec=[spec,'visual-cut-1',directed['spec']]
    elif directed:
        spec=[spec,'cinema-2']
    key=signature([FORMAT,spec,shot,index,cues,a,b,style,size,media.digest(still) if still else ''])
    dest=cache/(key+'.mp4')
    proof=cache/(key+'.json')
    check(not dest.is_symlink() and not proof.is_symlink(),'画面目录异常。')
    record = None
    if dest.is_file() and proof.is_file():
        try:
            data=inputs.read(proof)
            if data['sha256']==media.digest(dest):
                record=data
        except (KeyError,ValueError,TypeError):
            pass
    if previous:
        check(record and record==previous,'已确认的样片画面缓存缺失或变化，请重新制作并确认样片。')
    reused=bool(record)
    if not reused:
        with tempfile.TemporaryDirectory(dir=cache) as temp:
            temp=Path(temp)/'image.mp4'
            if isinstance(directed,dict):
                import studio_visual_motion
                stream=studio_visual_motion.graphics(shot,index,cues,a,b,size,directed)
            else:
                renderer=cinema if directed else design
                stream=renderer.graphics(shot,index,cues,a,b,style,size,still)
            picture(temp,size,stream,b-a,poll)
            temp.replace(dest)
        record=dict(width=size[0], height=size[1], frames=b-a, key=key, sha256=media.digest(dest))
        inputs.save(proof,record)
    return (dest,record),reused


def score(path, folder, segments):
    """Match the bed to absolute time even for out-of-order chapter selections."""
    if not path:
        return None
    wave_path=folder/'bed.wav'
    last=max(b for a,b in segments)
    media.ff('-stream_loop','-1',*media.media_input(path),'-vn','-ar',48000,'-ac',2,
             '-t',str(last/FPS+1),'-c:a','pcm_s16le',wave_path)
    dest=folder/'score.wav'
    with wave.open(str(wave_path),'rb') as source, wave.open(str(dest),'wb') as target:
        target.setparams((2,2,48000,0,'NONE',''))
        for a,b in segments:
            source.setpos(a*1600)
            count=(b-a)*1600
            while count:
                n=min(count,480000)
                data=source.readframes(n)
                check(len(data)==n*4,'配乐长度不足。')
                target.writeframesraw(data)
                count-=n
    return dest


def prepare(project, recipe, clips, home, temp, report, poll):
    shots=project['documents']['script']['shots']
    seq=Timeline.build(shots)
    wanted={clip.shot for clip in clips}
    original=recipe['voice']
    exact=recipe.get('timing')=='whisperx'
    if original in (*voice.SPEAKERS,'Tingting'):
        paths=get_voices([s for s in shots if s['id'] in wanted],original,
                         inputs.directory(home,'旁白'), report, poll)
        recording=None
    else:
        recording=import_voice(inputs.asset(project['projectId'],'voice',original),temp,seq.frames)
    cues, pcm, index = {}, {}, {}
    for i,shot in enumerate(shots):
        key=shot['id']
        if key not in wanted:
            continue
        poll()
        index[key]=i
        if recording:
            with wave.open(str(recording),'rb') as f:
                f.setpos((seq.stops[i]-shot['frames'])*SAMPLES)
                raw=f.readframes(shot['frames']*SAMPLES)
            check(not shot['line'] or any(raw),'第 %d 镜录音静音，请核对录音与分镜。'%(i+1))
            data=raw.ljust(shot['frames']*SAMPLES*2,b'\0')
            cues[key]=phrases(shot['line'],0,shot['frames'])
        else:
            data,cues[key]=timing(shot,paths.get(key),i+1,exact)
        pcm[key]=temp/key
        pcm[key].write_bytes(data)
    if exact:
        cache=inputs.directory(home,'逐字')
        cues=precision.align(shots,pcm,cache,report,poll,editorial=bool(recipe.get('edition')))
    return index,cues,pcm


def make(project, recipe, package, report, poll, *, screen=None):
    """One synchronous worker invocation. The caller owns the lease and revision guard."""
    final=package is not None
    key=project['projectId']
    docs=project['documents']
    home=inputs.root(key)
    seq=Timeline.build(docs['script']['shots'])
    selected=seq.demo(docs['selection']['ranges'])
    prior={}
    if final:
        receipt=docs['demo']
        check(receipt.get('recipe')==recipe and project['approvals']['demo']['inputs']==project['refs'],
              '请重新确认本次制作的样片。')
        demo.recorded(key,receipt,'demo.mp4')
        prior=receipt['clips']
        edges=sorted({0,seq.frames,*(a for span in docs['selection']['ranges'] for a in span)})
        clips=[c for a,b in zip(edges,edges[1:]) for c in seq.segment(a,b,a)]
    else:
        clips=selected
    check(all(clip.frames>0 for clip in clips),'选段缺帧。')
    frames=clips[-1].end
    size=(1920,1080) if recipe['height']==1080 else (1280,720)
    cache=inputs.directory(home,'画面')
    check(shutil.disk_usage(cache).free>150000000+frames*96000, '制作空间不足，请释放磁盘后重试。')
    with tempfile.TemporaryDirectory(dir=home) as work:
        temp=Path(work)
        track=inputs.music(project,recipe['music'])
        check((media.digest(track) if track else '')==recipe['score'],'配乐已变化，请重做样片。')
        stage='全片' if final else '样片'
        checkpoint(report,stage+' · 准备旁白')
        report('核对分镜并准备旁白')
        index,cues,pcm=prepare(project,recipe,clips,home,temp,report,poll)
        rows=[]
        captions=[]
        parts=[]
        proofs={}
        reused=0
        plates={}
        assets={}
        directed=recipe.get('cinema',False)
        visual={}
        if recipe.get('edition'):
            import studio_visuals
            visual=studio_visuals.resolve(key,recipe['edition'],docs['script']['shots'])
        previous=docs['demo'].get('plates',{}) if final else {}
        for sid,i in index.items():
            poll()
            shot=docs['script']['shots'][i]
            image=recipe['images'].get(sid)
            notes=direction.instructions(shot)
            if image:
                plates[sid]=inputs.asset(key,'image',image)
            elif recipe.get('generate') and notes['kind']=='场景' and notes['prompt']:
                plates[sid]=direction.create(shot,home,report,poll,previous.get(sid,{}).get('sha256'))
            if sid in plates:
                assets[sid]=dict(source='import' if image else 'sdxl',sha256=media.digest(plates[sid]))
        check(all(assets.get(s)==v for s,v in previous.items()),'确认后的画面素材发生了变化。')
        checkpoint(report,stage+' · 画面片段',0,len(clips),'段',0)
        with wave.open(str(temp/'voice.wav'),'wb') as out:
            out.setparams((1,2,RATE,0,'NONE',''))
            for n,clip in enumerate(clips,1):
                poll()
                i=index[clip.shot]
                shot=docs['script']['shots'][i]
                at=clip.original-clip.offset
                a,b=clip.offset,clip.offset+clip.frames
                row=dict(id=clip.shot,original=clip.original,offset=a,start=clip.start,end=clip.end,
                         line=shot['line'],visual=shot['visual'])
                if not final:
                    rows.append(row)
                    captions.extend(remap_cues([clip],[dict(x,start=at+x['start'],end=at+x['end'])
                                                       for x in cues[clip.shot]]))
                with pcm[clip.shot].open('rb') as f:
                    f.seek(a*SAMPLES*2)
                    data=f.read(clip.frames*SAMPLES*2)
                out.writeframesraw(data)
                style=recipe['styles'].get(clip.shot,recipe['style'])
                still=plates.get(clip.shot)
                report('制作画面 %d / %d · 已复用 %d 段 · %s'%(n,len(clips),reused,shot['chapter']))
                token=str(clip.original)
                part,hit=render_part(cache,hashlib.sha256(data).hexdigest(),size,shot,i,cues[clip.shot],a,b,
                                     style,still,poll,prior.get(token),visual.get(clip.shot,directed))
                reused+=int(hit)
                proofs[token]=part[1]
                parts.append(part)
                checkpoint(report,stage+' · 画面片段',n,len(clips),'段',reused)
        check(all(proofs.get(k)==v for k,v in prior.items()),'样片选段未完整复用。')
        if final:
            for i,shot in enumerate(docs['script']['shots']):
                end=seq.stops[i]
                at=end-shot['frames']
                rows.append(dict(shot,start=at,end=end))
                captions.extend(dict(x,start=x['start']+at,end=x['end']+at) for x in cues[shot['id']])
        checkpoint(report,stage+' · 混音与字幕')
        report('混合声音、检查字幕与章节')
        segments=[[0,frames]] if final else docs['selection']['ranges']
        bed=score(track,temp,segments)
        mix=(audio.mix_film if final else audio.mix)(temp,frames,bed,gain_db=recipe['gain'])
        mix.update(reused=reused,segments=len(clips),timing=recipe.get('timing','estimate'))
        timeline=dict(project=key,refs=project['refs'],fps=FPS,frames=frames,shots=rows,captions=captions,
                      voice='导入录音' if recipe['voice'] not in (*voice.SPEAKERS,'Tingting') else recipe['voice'],
                      music=recipe['music'][6:] if recipe['music'].startswith('track:') else ('导入配乐' if bed else ''),
                      mix=mix,originalCues=cues,recipe=recipe,clips=proofs,plates=assets)
        poll()
        checkpoint(report,stage+' · 合片与解码')
        report('拼接 %d 段并完整解码核验'%len(parts))
        if final:
            result=film.assemble(temp,project,timeline,parts,temp/'mix.wav')
            if screen:
                mix['director']=screen(temp/'film.mp4',frames,True)
            checkpoint(report,'双画幅封面与平台文案')
            report('绘制三组双画幅封面并核对平台文案')
            if directed and mix.get('director',{}).get('packaging',{}).get('graphic'):
                design.covers(temp,package['artwork'],layouts=mix['director']['packaging']['lines'])
            elif directed and plates:
                order=mix.get('director',{}).get('packaging',{}).get('shots',[])
                pictures=[plates[s] for s in order] if order else list(dict.fromkeys(plates.values()))
                cinema.covers(temp,package['artwork'],pictures)
            else:
                design.covers(temp,package['artwork'])
            poll()
            return delivery.attach(project,temp/'film.mp4',timeline,result,temp,package,guard=poll)
        film.join(temp,timeline,parts,temp/'mix.wav',[])
        if screen:
            mix['director']=screen(temp/'film.mp4',frames,False)
        poll()
        return demo.attach(project,temp/'film.mp4',timeline,guard=poll)
