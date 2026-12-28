"""Align the final dry track by shot, before music or selection edits."""
import json
import math
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time

from desk import check
from studio_align import symbols
import studio_comfy as runtime
import studio_inputs as inputs
import studio_render as media

FPS = 30
RATE = 24000


def groups(line,editorial=False):
    """Prefer short clauses. Retain punctuation, closing quotes and original spacing."""
    parts = []
    while len(line) > 18:
        cuts = [m.end() for m in re.finditer(r'[，。！？；：、,;?!…][”’」》\s]*',line) if 6 <= m.end() <= 18]
        if not cuts:
            # Keep a short lead-in separate when that avoids splitting the following clause.
            cuts=[m.end() for m in re.finditer(r'[，。！？；：、,;?!…][”’」》\s]*',line) if 4<=m.end()<=18]
        n = min(cuts, key=lambda x:abs(x-13)) if cuts else min(16,len(line)//2 if len(line)<26 else 16)
        if editorial:
            protected=[m.span() for m in re.finditer(
                r'“[^”]{1,16}”(?:字|两个字)?|[近约]?[一二三四五六七八九十百千万零两0-9]+(?:人|名|台|次|年|月|日|米|件|点|分|秒)?',line)]
            def allowed(pos):
                return not any(a<pos<b for a,b in protected) and symbols(line[:pos]) and symbols(line[pos:])
            choices=[pos for pos in cuts if allowed(pos)]
            if not choices:
                choices=[m.end() for m in re.finditer(r'[，。！？；：、,;?!…][”’」》\s]*',line)
                         if 18<m.end()<=21 and allowed(m.end())]
            if not choices:
                choices=[pos for pos in range(4,19) if allowed(pos)]
            if choices:
                n=min(choices,key=lambda pos:abs(pos-n))
        while n<len(line) and not symbols(line[n]) and line[n] not in '“「《':
            n += 1
        if n>=len(line) or not symbols(line[n:]):
            break
        parts.append(line[:n])
        line = line[n:]
    if line:
        parts.append(line)
    return parts


def boundaries(line, frames, chars, editorial=False):
    check(symbols(line) and ''.join(c['char'] for c in chars)==symbols(line),
          '逐字记录与口播不符，请核对原文和录音。')
    offset = 0
    for c in chars:
        a,b = c['start'],c['end']
        check(math.isfinite(a) and math.isfinite(b) and 0<=a<b<=frames/FPS+.05 and a>=offset-.005,
              '字级时间越界或逆序，请检查本镜录音。')
        offset = a
    cues = []
    pos = 0
    for part in groups(line,editorial):
        n = len(symbols(part))
        check(n>0,'请将无发音的符号合并到口播中。')
        first,last = chars[pos],chars[pos+n-1]
        pos += n
        start = max(0,round(first['start']*FPS)-1)
        end = min(frames,round(last['end']*FPS)+4)
        if cues and start <= cues[-1]['end']+3:
            check(start>cues[-1]['start'],'语音过密，请核对本镜台词。')
            cues[-1]['end']=start
        check(end>start,'请核对字级对齐时间。')
        cues.append(dict(text=part,start=start,end=end))
    return cues


def infer(batch, poll):
    """The bundled worker accepts relative durations. Bound memory and poll for cancellation."""
    script=Path(__file__).with_name('studio_align.py')
    env=dict(PATH='/usr/bin:/bin',HOME=str(Path.home()),LANG='zh_CN.UTF-8',
             HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',TRANSFORMERS_OFFLINE='1',
             NLTK_DATA=str(runtime.ROOT/'nltk'),TOKENIZERS_PARALLELISM='false')
    with tempfile.TemporaryFile() as src, tempfile.TemporaryFile() as dest:
        src.write(json.dumps([dict(line=s['line'],seconds=s['frames']/FPS)
                              for s,path in batch],ensure_ascii=False).encode()+b'\n')
        for s,path in batch:
            poll()
            src.write(media.ff('-f','s16le','-ar',RATE,'-ac',1,'-i',path,'-ar',16000,'-f','f32le','pipe:1'))
        src.seek(0)
        with subprocess.Popen([runtime.ALIGN_PY,'-I','-B',script],env=env,stdin=src,stdout=dest,
                              stderr=subprocess.DEVNULL) as proc:
            try:
                deadline=time.monotonic()+600
                while proc.poll() is None:
                    poll()
                    check(time.monotonic()<deadline,'WhisperX 对齐超时，请拆分口播。')
                    time.sleep(.25)
                check(proc.returncode==0,'WhisperX 无法完成逐字对齐，请核对语音、模型与文案。未改用估时。')
            finally:
                if proc.poll() is None:
                    proc.kill()
        dest.seek(0)
        return json.load(dest)


def align(shots, pcm, cache, report, poll, *, editorial=False):
    check(runtime.installed()['whisperx'],'缺少 WhisperX 中文对齐工具。请安装后再试或明确选择估时。')
    result, pending = {}, []
    total = 0
    def flush():
        if not pending:
            return
        report('WhisperX · 逐字对齐 %d 镜，已核验 %d 镜'%(len(pending),len(result)))
        payload=infer([(s,pcm[s['id']]) for s,path in pending],poll)
        chars=payload['chars']
        pos=at=0
        for shot,path in pending:
            poll()
            n=len(symbols(shot['line']))
            local=[dict(c,start=round(c['start']-at/FPS,4),end=round(c['end']-at/FPS,4))
                   for c in chars[pos:pos+n]]
            # WhisperX rounds seconds to milliseconds at segment boundaries.
            for c in local:
                if -.002<=c['start']<0:
                    c['start']=0
            result[shot['id']]=boundaries(shot['line'],shot['frames'],local,editorial)
            inputs.save(path,dict(engine=payload['engine'],version=payload['version'],chars=local))
            pos+=n
            at+=shot['frames']
        check(pos==len(chars),'对齐字数不符。')
        pending.clear()
    for shot in shots:
        poll()
        ident=shot['id']
        if ident not in pcm:
            continue
        if not shot['line']:
            result[ident]=[]
            continue
        check(symbols(shot['line']) and shot['frames']<=FPS*90,
              '逐字模式请使用带口播的短句，单镜最长 90 秒。')
        digest=runtime.signature(['content-zh-1',shot['line'],media.digest(pcm[ident])])
        path=cache/(digest+'.json')
        check(not path.is_symlink(),'对齐目录异常。')
        if path.is_file():
            result[ident]=boundaries(shot['line'],shot['frames'],inputs.read(path)['chars'],editorial)
            continue
        if total+shot['frames']>FPS*240 or len(pending)>=24:
            flush()
            total=0
        pending.append((shot,path))
        total+=shot['frames']
    flush()
    return result
