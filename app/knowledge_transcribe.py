"""Local speech worker for knowledge videos. No network or model downloads."""
import json
import os
import subprocess
import sys


def transcribe(ffmpeg,model,source,seconds,language):
    import mlx_whisper
    import numpy as np
    for start in range(0,int(seconds)+1,300):
        if start>=seconds:break
        end=min(start+300,seconds)
        left=max(start-2,0)
        args=[ffmpeg,'-v','error','-nostdin','-protocol_whitelist','file,pipe','-format_whitelist',
              'mov,matroska,webm','-ss',str(left),'-i',source,'-t',str(end+2-left),'-vn',
              '-map','0:a:0','-ac','1','-ar','16000','-f','s16le','-']
        raw=subprocess.check_output(args,timeout=180)
        if not raw and end-start>=1:raise ValueError('Empty audio')
        if raw:
            samples=np.frombuffer(raw,dtype='<i2').astype('float32')/32768
            result=mlx_whisper.transcribe(samples,path_or_hf_repo=model,language=language or None,
                verbose=None,condition_on_previous_text=False,temperature=0.0)
            for cue in result['segments']:
                a,b=left+cue['start'],left+cue['end']
                text=cue['text'].strip()
                if not text or not start<=a<end or b<=a:continue
                print(json.dumps([round(a,2),round(min(seconds,b),2),text],ensure_ascii=False))
        print(json.dumps(dict(processed=end)),flush=True)


if __name__=='__main__':
    os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1')
    transcribe(*sys.argv[1:4],float(sys.argv[4]),sys.argv[5])
