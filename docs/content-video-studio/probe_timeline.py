"""R04: exercise disposable long projects and optionally decode synthetic test patterns.

python3 -B docs/content-video-studio/probe_timeline.py [--decode]
No external sources, model, scheduler, real library or existing media.
"""
from argparse import ArgumentParser
import hashlib
import json
from pathlib import Path
import resource
import subprocess
import sys
import tempfile
from time import perf_counter
import wave

APP = Path(__file__).resolve().parents[2] / 'app'
sys.path.insert(0, str(APP))
import desk
from studio_timeline import Timeline, stamp, at_rate
import studio_render as render
from test_studio_content import TOPIC, BRIEF, call, confirm, edit, write


def check(ok, label):
    if not ok:
        raise RuntimeError(label)


def size(folder):
    return sum(p.stat().st_size for p in folder.rglob('*') if p.is_file())


def structure(folder):
    desk.DATA = folder
    shots = [dict(id=f'{i:016x}', chapter=f'第 {1+i//60} 章', frames=149+2*(i % 2),
                  line=f'合成镜头 {i+1}。', visual='练习图表') for i in range(360)]
    start = perf_counter()
    p = confirm(write('Create', value=dict(TOPIC, seconds=1800)), 'topic')
    p = edit(p, 'brief', BRIEF)
    p = confirm(edit(p, 'copy', dict(body='\n'.join(x['line'] for x in shots))), 'copy')
    p = confirm(edit(p, 'script', dict(shots=shots)), 'script')
    initial = perf_counter()-start
    plan = Timeline.build(shots)
    check(plan.frames == 54000 and len(list(plan.chunks(9000))) == 6, 'timeline')
    check(at_rate(plan.frames, 24000) == 43200000, 'samples')
    start = perf_counter()
    for _ in range(20):
        reopened = call('Open', projectId=p['projectId'])
        check(reopened['documents']['script']['shots'] == shots, 'roundtrip')
    warm = (perf_counter()-start) / 20
    changed = [dict(x) for x in shots]
    changed[120]['visual'] = '另一种图表'
    edited = edit(p, 'script', dict(shots=changed))
    restored = write('Restore', edited, part='script', fromRev=p['rev'])
    check('script' not in restored['approvals'], 'stale approval')
    # Read from another process with a fresh connection and only the disposable fixture.
    code = """import sys,json
from pathlib import Path
sys.path.insert(0,sys.argv[1])
import desk
desk.DATA=Path(sys.argv[2])
result=desk.action(dict(practice=True,scene='video',op='makerContentOpen',projectId=sys.argv[3]))
print(json.dumps(result))
"""
    result = subprocess.check_output([sys.executable, '-IB', '-c', code, str(APP), str(folder),
                                      p['projectId']], timeout=20)
    state = json.loads(result)
    check(state['documents']['script']['shots'] == shots and state['rev'] == 9, 'restart')
    check(state['approvals'] == restored['approvals'], 'approvals')
    print('project', dict(shots=len(shots), frames=plan.frames, create_ms=round(initial*1000, 2),
                          reopen_ms=round(warm*1000, 2), bytes=size(folder), revision=state['rev']))
    return plan


def calibration(root, seconds):
    """A few low-amplitude nonmusical sample markers. All other samples are zero."""
    path = root / 'calibration.wav'
    digest = hashlib.sha256()
    with wave.open(str(path), 'wb') as sound:
        sound.setparams((1, 2, 24000, 0, 'NONE', 'not compressed'))
        for t in range(seconds):
            marker = 64 if t in (0, 601, seconds-1) else 0
            samples = bytes([marker, 0]) + bytes(47998)
            sound.writeframesraw(samples)
            digest.update(samples)
    return path, digest.hexdigest()


def measure(path, frames):
    info = render.run([render.tools()['ffprobe'], '-v', 'error', '-protocol_whitelist', 'file',
                       '-count_frames', '-show_entries', 'stream=codec_type,nb_read_frames,duration',
                       '-of', 'json', path])
    streams = {s['codec_type']: s for s in json.loads(info)['streams']}
    check(int(streams['video']['nb_read_frames']) == frames, 'decoded frames '+str(streams))
    check(float(streams['audio']['duration']) == frames/30, 'audio duration')
    return dict(video=streams['video']['nb_read_frames'], seconds=streams['audio']['duration'])


def decode(folder, plan):
    check(all(render.tools()[k] for k in ['ffmpeg', 'ffprobe']), 'missing local FFmpeg')
    start = perf_counter()
    # Use a single clock, deterministic test image generation and independent sections.
    sections = list(plan.chunks(9000))
    cache = folder / 'parts.json'

    def build(limit):
        saved = json.loads(cache.read_text()) if cache.exists() else {}
        reused = 0
        for i, clips in enumerate(sections[:limit]):
            file = folder / f'part{i}.mp4'
            if file.exists() and saved.get(file.name) == render.digest(file):
                reused += 1
                continue
            count = sum(clip.frames for clip in clips)
            render.ff('-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=30',
                      '-frames:v', count, '-an', '-c:v', 'libx264', '-threads', 2,
                      '-preset', 'ultrafast', '-crf', '32', '-pix_fmt', 'yuv420p', file)
            saved[file.name] = render.digest(file)
            cache.write_text(json.dumps(saved))
        return reused

    build(3)
    (folder/'part1.mp4').write_bytes(b'interrupted')
    check(build(6) == 2, 'corruption detection')
    encode_time = perf_counter()-start
    start = perf_counter()
    check(build(6) == 6, 'warm reuse')
    reuse_time = perf_counter()-start
    listing = folder / 'chapters.txt'
    listing.write_text(''.join(f"file 'part{i}.mp4'\n" for i in range(len(sections))))
    wav, expected = calibration(folder, plan.frames//30)
    captions = folder/'cues.srt'
    cues = [(0, 30, '开场'), (18030, 18060, '第 601 秒'), (53970, 54000, '片尾')]
    captions.write_text(''.join(f'{i+1}\n{stamp(a)} --> {stamp(b)}\n{text}\n\n'
                                for i, (a, b, text) in enumerate(cues)))
    final = folder/'diagnostic.mov'
    start = perf_counter()
    render.ff('-protocol_whitelist', 'file', '-f', 'concat', '-safe', 1, '-i', listing,
              *render.media_input(wav), '-protocol_whitelist', 'file', '-f', 'srt', '-i', captions,
              '-map', '0:v:0', '-map', '1:a:0', '-map', '2:s:0',
              '-c:v', 'copy', '-c:a', 'pcm_s16le', '-c:s', 'mov_text', final)
    report = measure(final, plan.frames)
    actual = render.ff(*render.media_input(final), '-map', '0:a', '-c:a', 'pcm_s16le',
                       '-f', 'hash', '-hash', 'sha256', 'pipe:1').decode().strip()
    check(actual.lower().endswith(expected), 'PCM samples')
    subs = render.ff(*render.media_input(final), '-map', '0:s', '-f', 'srt', 'pipe:1').decode()
    for a, b, text in cues:
        check(f'{stamp(a)} --> {stamp(b)}\n{text}' in subs, 'subtitle '+text)
    window = folder/'excerpt.mov'
    render.ff('-ss', '601', *render.media_input(final), '-t', '120', '-map', '0:v', '-map', '0:a',
              '-c:v', 'libx264', '-threads', 2, '-preset', 'ultrafast', '-crf', '32',
              '-c:a', 'pcm_s16le', window)
    excerpt = measure(window, 3600)
    print('decoded', dict(film=report, excerpt=excerpt, cold_with_repair_s=round(encode_time, 3),
                          reuse_s=round(reuse_time, 3), mux_verify_extract_s=round(perf_counter()-start, 3),
                          bytes=size(folder), pcm='match', captions='start,601,tail'))


if __name__ == '__main__':
    parser = ArgumentParser()
    parser.add_argument('--decode', action='store_true')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        plan = structure(folder)
        if args.decode:
            decode(folder, plan)
        print('maxrss raw', dict(parent=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                                 child=resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss))
