"""Mandarin subtitle timing from WhisperX forced alignment against approved text."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys

from desk import check
from studio_align import symbols
import studio_comfy as runtime

def segments(line):
    # Keep punctuation for typesetting only. One subtitle never spans two shots.
    groups=[]
    for match in re.finditer(r'[^，。！？；：、,;?!\n]+[，。！？；：、,;?!]*',line):
        part=match.group().strip()
        if not symbols(part):continue
        while part:
            a,part=part[:14],part[14:]
            if groups and len(groups[-1])+len(a)<=12 and len(groups[-1])<=6:
                groups[-1]+=a
            else:groups.append(a)
    return groups

def cues(shots,alignment):
    chars=alignment['chars']
    times=[]
    offset=0
    pos=0
    for i,s in enumerate(shots):
        end=offset+s['seconds']*30
        start_count=len(times)
        for text in segments(s['line']):
            length=len(symbols(text))
            if not length:continue
            letters=chars[pos:pos+length]
            check(''.join(c['char'] for c in letters)==symbols(text),'逐字对齐结果与口播文稿不一致。')
            pos+=length
            a=max(offset,round(letters[0]['start']*30)-1)
            b=min(end,round(letters[-1]['end']*30)+4)
            if len(times)>start_count and times[-1]['end']>=a-4:times[-1]['end']=a
            times.append(dict(shot=i,start=a,end=b,line=text))
        check(len(times)>start_count,'镜头缺少可对齐的中文台词。')
        offset=end
    check(pos==len(chars) and all(x['start']<x['end'] for x in times),'对齐时间过密，请核对录音与分镜时长。')
    return times

def compute(shots,voice,cache,render):
    check(voice,'WhisperX 需要实际口播，请先导入录音。')
    check(runtime.installed()['whisperx'],'缺少 WhisperX 或中文对齐权重，请查看工具调用。')
    text=[dict(line=x['line'],seconds=x['seconds']) for x in shots]
    key=runtime.signature(['whisperx-zh-v1',render.digest(voice),text])
    cached=cache/('align-'+key+'.json')
    check(not cached.is_symlink(),'字幕缓存异常。')
    if cached.is_file():
        alignment=json.loads(cached.read_bytes())
    else:
        pcm=render.ff(*render.media_input(voice),'-vn','-ac','1','-ar','16000','-t','600','-f','f32le','pipe:1')
        script=Path(__file__).with_name('studio_align.py')
        env=dict(PATH='/usr/bin:/bin',HOME=str(Path.home()),LANG='zh_CN.UTF-8',
                 HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',TRANSFORMERS_OFFLINE='1',
                 NLTK_DATA=str(runtime.ROOT/'nltk'),TOKENIZERS_PARALLELISM='false')
        try:
            r=subprocess.run([runtime.ALIGN_PY,'-I','-B',script],env=env,
                input=json.dumps(text,ensure_ascii=False).encode()+b'\n'+pcm,capture_output=True,timeout=600)
        except subprocess.TimeoutExpired:
            raise ValueError('WhisperX 超时，请拆分长稿后重试。') from None
        check(not r.returncode,'WhisperX 对齐失败，请核对中文台词、录音及本机模型。')
        alignment=json.loads(r.stdout)
        cues(shots,alignment)
        tmp=cached.with_suffix('.tmp')
        check(not tmp.is_symlink(),'字幕缓存路径异常。')
        render.write(tmp,alignment)
        os.replace(tmp,cached)
    return alignment,cues(shots,alignment)
