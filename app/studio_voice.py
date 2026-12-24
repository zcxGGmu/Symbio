"""Local Mandarin narration, cached independently of pictures and subtitles."""
import json
import math
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
import wave

from desk import check
from studio_comfy import ROOT, signature, cache_file, register
import studio_render as render

PYTHON=ROOT/'voice-env/bin/python'
MODEL=ROOT/'qwen3-tts'
MODEL_ID='mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit'
REVISION='049ef77fe8816b536193c0c25f9a214d17921282'
SPEAKERS=('Serena','Vivian','Uncle_Fu')
RATE=24000


def installed():
    files=('config.json','vocab.json','merges.txt','tokenizer_config.json','speech_tokenizer/config.json')
    return (os.access(PYTHON,os.X_OK) and all((MODEL/n).is_file() for n in files)
            and all((MODEL/n).is_file() and (MODEL/n).stat().st_size==size for n,size in
                    [('model.safetensors',1286743170),('speech_tokenizer/model.safetensors',682293092)])
            and any((ROOT/'voice-env/lib').glob('python*/site-packages/mlx_audio/tts/models/qwen3_tts')))


def settings(speaker,pace):
    check(speaker in SPEAKERS and type(pace) is int and pace in (90,100,110),'请选择本机普通话音色与语速。')
    return dict(speaker=speaker,pace=pace)


def script_key(shots):
    return signature([(s['line'],s['seconds']) for s in shots])


def clip_key(text,speaker):
    return signature(['symbio-mlx-1',REVISION,speaker,text])


def generate(missing,cache,speaker,progress,poll):
    # Keep the model resident for one batch. The isolated worker exits before
    # ComfyUI or WhisperX starts, so the models don't compete for unified memory.
    env=dict(HOME=str(Path.home()),LANG='zh_CN.UTF-8',PATH='/usr/bin:/bin',
             HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',
             TOKENIZERS_PARALLELISM='false')
    jobs=[dict(text=line,seed=int(key[:8],16)) for key,line in missing.items()]
    worker=Path(__file__).resolve().with_name('studio_tts.py')
    with tempfile.TemporaryDirectory(prefix='symbio-tts-',dir=cache) as tmp:
        with subprocess.Popen([PYTHON,'-I','-B',worker],cwd=tmp,env=env,
                stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) as proc:
            try:
                proc.stdin.write(json.dumps(dict(speaker=speaker,jobs=jobs),ensure_ascii=False).encode())
                proc.stdin.close()
                for i,key in enumerate(missing):
                    progress('Qwen3-TTS · '+speaker+' · 合成第 %d / %d 段'%(i+1,len(jobs)))
                    path=Path(tmp)/('%02d.wav'%i)
                    deadline=time.monotonic()+240
                    while not path.is_file():
                        check(proc.poll() is None or path.is_file(),'本机配音失败，请检查 MLX 环境、语音权重或缩短单镜台词。')
                        check(time.monotonic()<deadline,'本机配音超时，已停止语音进程。')
                        time.sleep(.3)
                        poll()
                    dest=cache/(key+'.wav')
                    os.replace(path,dest)
                    register(dest,dict(speaker=speaker,seed=jobs[i]['seed']),render)
                check(proc.wait(timeout=20)==0,'配音进程未正常结束。')
            except (BrokenPipeError,subprocess.TimeoutExpired):
                raise ValueError('本机配音进程异常，请检查 MLX 和模型安装。') from None
            finally:
                if proc.poll() is None:proc.kill()


def fit(pcm,seconds,pace,auto,number):
    length=len(pcm)/(RATE*2)
    speed=pace/100
    # Manual shots keep their time windows. One-click shots follow the voice.
    if auto:seconds=max(2,math.ceil(length/speed+.38))
    check(length/(seconds-.28)<=1.18,
          '第 %d 镜口播约 %.1f 秒，请延长镜头或精简台词。'%(number,length))
    speed=max(speed,length/(seconds-.32))
    if speed!=1:
        pcm=render.run([render.tools()['ffmpeg'],'-v','error','-nostdin','-f','s16le','-ar',RATE,'-ac',1,
                        '-i','pipe:0','-af','atempo=%.6f'%speed,'-f','s16le','pipe:1'],stdin=pcm)
    free=seconds*RATE-len(pcm)//2
    check(pcm and free>=RATE*.12,'第 %d 镜配音过长，请延长镜头。'%number)
    lead=min(round(.24*RATE),free//2)
    return seconds,bytes(lead*2)+pcm+bytes((free-lead)*2),dict(
        sourceSeconds=round(length,3),speed=round(speed,4),lead=round(lead/RATE,3),
        spokenSeconds=round(len(pcm)/(RATE*2),3),tail=round((free-lead)/RATE,3))


def synthesize(shots,dest,cache,speaker,pace,auto,progress,poll):
    config=settings(speaker,pace)
    check(installed(),'本机 Qwen3-TTS 尚未就绪，请检查语音环境与权重。')
    cache.mkdir(exist_ok=True,parents=True)
    check(not cache.is_symlink() and not dest.is_symlink(),'语音目录异常。')
    start=time.monotonic()
    missing={}
    keys=[]
    for i,shot in enumerate(shots):
        text=shot['line']
        check(re.search(r'[\u3400-\u9fff]',text) and '<|' not in text and '|>' not in text,
              '第 %d 镜需要可朗读的中文台词。'%(i+1))
        key=clip_key(text,speaker)
        keys.append(key)
        if not cache_file(cache,key,'.wav',render)[1]:missing[key]=text
    if missing:generate(missing,cache,speaker,progress,poll)
    rows=[]
    result=[]
    dest.parent.mkdir(parents=True,exist_ok=True)
    try:
        with dest.open('xb') as stream,wave.open(stream,'wb') as out:
            out.setparams((1,2,RATE,0,'NONE','not compressed'))
            for i,(s,key) in enumerate(zip(shots,keys)):
                poll()
                src,record=cache_file(cache,key,'.wav',render)
                check(record,'配音片段校验失败，请重试。')
                with wave.open(str(src),'rb') as clip:
                    check(clip.getparams()[:3]==(1,2,RATE) and 0<clip.getnframes()<=RATE*60,'配音采样格式异常。')
                    pcm=clip.readframes(clip.getnframes())
                seconds,data,row=fit(pcm,s['seconds'],pace,auto,i+1)
                check(seconds<=(12 if s.get('generator')=='svd' else 60),
                      '第 %d 镜配音超出画面时长上限，请拆分或缩短台词。'%(i+1))
                result.append(dict(s,seconds=seconds))
                out.writeframesraw(data)
                rows.append(dict(row,shot=i+1,seconds=seconds,sha256=record['sha256'],
                                 seed=record['seed'],cached=key not in missing))
                missing.pop(key,None)
    except FileExistsError:raise
    except Exception:
        dest.unlink(missing_ok=True)
        raise
    return result,dict(config,engine='Qwen3-TTS',backend='MLX',model=MODEL_ID,revision=REVISION,
        sampleRate=RATE,language='zh',seconds=sum(x['seconds'] for x in result),clips=rows,
        reused=sum(row['cached'] for row in rows),script=script_key(result),sha256=render.digest(dest),
        elapsed=round(time.monotonic()-start,2))
