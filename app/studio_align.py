"""Run by the isolated align-env interpreter. Input: JSON line + mono 16 kHz f32."""
import contextlib
from importlib.metadata import version
import json
import os
from pathlib import Path
import re
import sys

def symbols(text):
    return ''.join(re.findall(r'[\u3400-\u9fff0-9a-z]',text.lower()))

def main():
    import numpy as np
    import torch
    import nltk
    import whisperx
    torch.set_num_threads(min(6,os.cpu_count() or 1))
    root=Path(sys.prefix).parent
    nltk.data.path[:]=[str(root/'nltk')]
    nltk.data.find('tokenizers/punkt_tab/english/')
    shots=json.loads(sys.stdin.buffer.readline())
    pcm=np.frombuffer(sys.stdin.buffer.read(),dtype='<f4').copy()
    duration=len(pcm)/16000
    model,metadata=whisperx.load_align_model(language_code='zh',device='cpu',
        model_name=str(root/'mandarin'),model_cache_only=True)
    start=0
    transcript=[]
    for i,s in enumerate(shots):
        end=start+s['seconds']
        text=symbols(s['line'])
        if not text or start>=duration:raise ValueError('missing Mandarin speech')
        transcript.append(dict(start=start,end=min(end,duration),text=text))
        start=end
    result=whisperx.align(transcript,model,metadata,pcm,'cpu',return_char_alignments=True)
    words=[]
    for seg in result['segments']:
        words.extend(seg.get('chars') or [])
    if ''.join(x['char'] for x in words)!=''.join(s['text'] for s in transcript):
        raise ValueError('incomplete character alignment')
    for x in words:
        if not 0<=x['start']<x['end']<=duration+.05:raise ValueError('invalid alignment')
    return dict(engine='WhisperX',version=version('whisperx'),language='zh',
                model='jonatasgrosman/wav2vec2-large-xlsr-53-chinese-zh-cn',chars=words)

if __name__=='__main__':
    with contextlib.redirect_stdout(sys.stderr):
        data=main()
    print(json.dumps(data,ensure_ascii=False,allow_nan=False))
