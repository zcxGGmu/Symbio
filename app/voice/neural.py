"""Offline, single-user speech worker. The parent owns playback and never sends microphone input."""
import base64
import json
import os
from pathlib import Path
import sys
import threading

VOICES = ('Serena', 'Uncle_Fu', 'Vivian', 'Ryan')


def render(model, voice, text):
    if voice not in VOICES or not isinstance(text, str) or not 0 < len(text) <= 220:
        raise ValueError('Invalid speech request')
    import mlx.core as mx
    import numpy as np

    mx.random.seed(26)
    # The decoder retains a history between chunks. Reset it even after an interruption.
    try:
        for chunk in model.generate_custom_voice(
                text=text, speaker=voice, language='chinese', stream=True, streaming_interval=.8,
                max_tokens=min(750, 60 + len(text)*6), temperature=.55, top_p=.9, top_k=40):
            if chunk.sample_rate != 24000:
                raise ValueError('Unexpected sample rate')
            samples = np.asarray(chunk.audio, dtype=np.float32).reshape(-1)
            yield (np.clip(samples, -1, 1)*32767).astype('<i2').tobytes()
    finally:
        model.speech_tokenizer.decoder.reset_streaming_state()
        mx.clear_cache()


def serve(source, sink, load):
    # Only the newest utterance matters. Read cancellation while MLX is generating.
    changed = threading.Condition()
    latest = None

    def receive():
        nonlocal latest
        try:
            for line in source:
                with changed:
                    latest = json.loads(line)
                    changed.notify()
        finally:
            with changed:
                latest = False
                changed.notify()

    model = load()
    threading.Thread(target=receive, daemon=True).start()
    previous = None
    while True:
        with changed:
            changed.wait_for(lambda: latest is not previous)
            job = previous = latest
        if job is False:
            return
        if not job:
            continue
        tag = job['id']
        try:
            stream = render(model, job['voice'], job['text'])
            try:
                for pcm in stream:
                    if latest is not job:
                        break
                    if pcm:
                        print(json.dumps([tag, base64.b64encode(pcm).decode('ascii')]), file=sink, flush=True)
            finally:
                stream.close()
            if latest is job:
                print(json.dumps([tag, '']), file=sink, flush=True)
        except BrokenPipeError:
            return
        except Exception:
            print(json.dumps([tag, None]), file=sink, flush=True)


if __name__ == '__main__':
    # Keep library progress messages and native diagnostics out of the protocol.
    output = os.fdopen(os.dup(1), 'w')
    os.dup2(2, 1)
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1')

    def load_local():
        from mlx_audio.tts.utils import load_model
        weights = Path(sys.prefix).parent/'qwen3-tts'
        return load_model(str(weights.resolve(strict=True)))

    serve(sys.stdin, output, load_local)
