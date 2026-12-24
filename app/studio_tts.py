"""Private MLX worker. Only preset speakers, local weights and UTF-8 text."""
import json
from pathlib import Path
import sys
import wave


def main():
    import mlx.core as mx
    import numpy as np
    from mlx_audio.tts.utils import load_model

    batch=json.load(sys.stdin)
    speaker=batch['speaker']
    if speaker not in ('Serena','Vivian','Uncle_Fu'):raise ValueError('speaker')
    root=Path(sys.prefix).parent/'qwen3-tts'
    model=load_model(str(root))
    for index,job in enumerate(batch['jobs']):
        mx.random.seed(job['seed'])
        limit=min(740,55+len(job['text'])*7)
        result,=model.generate_custom_voice(text=job['text'],speaker=speaker,language='chinese',
            temperature=.65,top_p=.9,top_k=40,max_tokens=limit)
        data=np.array(result.audio,dtype=np.float32).reshape(-1)
        rate=result.sample_rate
        if rate!=24000 or result.token_count>=limit or len(data)<rate//5 or not np.isfinite(data).all():
            raise ValueError('incomplete speech')
        # Remove only outside silence. Retain soft onsets, tails and internal pauses.
        peak=np.max(np.abs(data))
        voice=np.flatnonzero(np.abs(data)>max(.002,peak*.012))
        if peak<.012 or len(voice)<200:raise ValueError('silent output')
        data=data[max(0,voice[0]-1440):voice[-1]+2400]
        active=data[np.abs(data)>peak*.035]
        gain=min(.88/peak,.16/np.sqrt(np.mean(active**2)))
        pcm=np.rint(data*gain*32767).astype('<i2')
        dest=Path('%02d.wav'%index)
        with wave.open(str(dest.with_suffix('.part')),'wb') as out:
            out.setparams((1,2,rate,0,'NONE','not compressed'))
            out.writeframes(pcm.tobytes())
        dest.with_suffix('.part').replace(dest)
        mx.clear_cache()


if __name__=='__main__':main()
