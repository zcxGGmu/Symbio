"""Local content demo audio. Only the trusted video worker supplies media files."""
from array import array
import math
import wave

from desk import check
import studio_render as render
import studio_voice as voice
from studio_content import FPS, text
from studio_timeline import Timeline, stamp

RATE = voice.RATE
SAMPLES = RATE // FPS


def selected(project):
    docs = project['documents']
    check('script' in project['approvals'] and 'selection' in docs
          and docs['selection']['scriptRev'] == project['refs']['script'], '请确认脚本并保存选段。')
    shots = docs['script']['shots']
    by_id = {s['id']: s for s in shots}
    clips = Timeline.build(shots).demo(docs['selection']['ranges'])
    return [(clip, by_id[clip.shot]) for clip in clips]


def choose_voice(project, requested=None):
    if requested is not None:
        return voice.settings(requested, 100)['speaker']
    style = project['documents']['brief']['style']
    return 'Serena' if any(s in style for s in ('聊天', '温柔', '温暖', '讲述')) else 'Vivian'


def synthesize(project, cache, speaker=None, readings=None, progress=print, poll=lambda: None):
    """Retain exact speech for partial final shots. Never start midway through a line."""
    check(voice.installed(), '请先安装本机配音工具或提供录音。')
    speaker = choose_voice(project, speaker)
    cache.mkdir(mode=0o700, exist_ok=True, parents=True)
    check(not cache.is_symlink(), '配音目录异常。')
    jobs, keys = {}, []
    for clip, shot in selected(project):
        check(not clip.offset, '请将样片起点对齐语句或提供已对齐的录音。')
        line = text((readings or {}).get(clip.shot, shot['line']), 4000)
        check('<|' not in line and '|>' not in line, '读音包含不允许的控制符。')
        key = voice.clip_key(line, speaker)
        keys.append(key)
        if not voice.cache_file(cache, key, '.wav', render)[1]:
            jobs[key] = line
    if jobs:
        voice.generate(jobs, cache, speaker, progress, poll)
    return speaker, [cache / (key+'.wav') for key in keys]


def wavefile(path, pcm):
    with wave.open(str(path), 'wb') as out:
        out.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
        out.writeframes(pcm)


def place(recording, frames, lead):
    with wave.open(str(recording), 'rb') as src:
        check((src.getnchannels(), src.getsampwidth(), src.getframerate()) == (1, 2, RATE),
              '请提供 24 kHz 单声道 PCM16 旁白。')
        check(0 < src.getnframes() <= frames*SAMPLES*1.08, '语句超出选段，请调整切点或重新录制。')
        pcm = src.readframes(src.getnframes())
        check(len(pcm) == 2*src.getnframes() and max(map(abs, array('h', pcm))) > 50, '旁白损坏或静音。')
    check(type(lead) is int and 0 <= lead < frames-3, '旁白起点无效。')
    available = (frames-lead-3)*SAMPLES
    speed = max(1, len(pcm)/2/available)
    check(speed <= 1.08, '旁白太长，请重新录制或调整镜长。')
    if speed > 1:
        pcm = render.run([render.tools()['ffmpeg'], '-v', 'error', '-f', 's16le', '-ar', RATE,
                          '-ac', 1, '-i', 'pipe:0', '-af', 'atempo=%.7f' % speed,
                          '-f', 's16le', 'pipe:1'], stdin=pcm)
    used = lead*SAMPLES + len(pcm)//2
    check(lead*SAMPLES < used < frames*SAMPLES, '本段无法保留完整尾音，请调整。')
    track = bytes(lead*SAMPLES*2)+pcm+bytes((frames*SAMPLES-used)*2)
    return track, dict(lead=lead, speed=round(speed, 6), samples=len(pcm)//2, sha256=render.digest(recording))


def assemble(project, takes, cues, folder):
    """Cues contain (source seconds, text) per phrase, tied to measured speech."""
    parts = selected(project)
    check(len(parts) == len(takes) == len(cues), '请逐镜核对旁白和字幕。')
    speech, rows, captions = bytearray(), [], []
    for (clip, shot), (path, lead), phrases in zip(parts, takes, cues):
        track, timing = place(path, clip.frames, lead)
        speech.extend(track)
        check(phrases and ''.join(line for _, line in phrases) == shot['line'], '字幕与确认稿不一致。')
        base = clip.start+lead
        start = base
        for j, (sec, line) in enumerate(phrases):
            check(sec == 0 if not j else sec > phrases[j-1][0], '字幕起点或顺序无效。')
            end = base + (round(phrases[j+1][0]*FPS/timing['speed']) if j+1 < len(phrases)
                          else math.ceil(timing['samples']/SAMPLES))
            check(start < end <= clip.end and line.strip(), '请核对字幕和语音边界。')
            captions.append(dict(start=start, end=end, text=line))
            start = end
        rows.append(dict(id=clip.shot, start=clip.start, end=clip.end, original=clip.original,
                         offset=clip.offset, line=shot['line'], visual=shot['visual'], **timing))
    wavefile(folder/'voice.wav', speech)
    subs = ''.join('%d\n%s --> %s\n%s\n\n' % (i, stamp(c['start']), stamp(c['end']), c['text'])
                   for i, c in enumerate(captions, 1))
    (folder/'captions.srt').write_text(subs, encoding='utf8')
    return dict(frames=parts[-1][0].end, fps=FPS, shots=rows, captions=captions)


def mix(folder, frames, music=None, effects=None, gain_db=0):
    check(0 < frames <= FPS*120, '混音范围无效。')
    return mix_film(folder, frames, music, effects, gain_db)


def mix_film(folder, frames, music=None, effects=None, gain_db=0):
    """48 kHz stereo mix. Fade and duck the score only, never trim the speech."""
    seconds = frames/FPS
    check(0 < seconds <= 24*3600 and -48 <= gain_db <= 6, '混音范围无效。')
    inputs = render.media_input(folder/'voice.wav')
    graph = ['[0:a]highpass=f=65,aresample=48000,aformat=channel_layouts=stereo,volume=1.35[v]']
    streams = ['[v]']
    if music:
        inputs += render.media_input(music)
        graph[0] += ';[v]asplit=2[speech][key]'
        graph += ['[1:a]aresample=48000,volume=%gdB,atrim=duration=%.8f,afade=t=in:d=0.4,'
                  'afade=t=out:st=%.8f:d=%.8f[bed]' %
                  (gain_db, seconds, max(0, seconds-2), min(2, seconds)),
                  '[bed][key]sidechaincompress=threshold=0.048:ratio=3:attack=24:release=480[score]']
        streams = ['[speech]', '[score]']
    if effects:
        inputs += render.media_input(effects)
        streams.append('[%d:a]' % (2 if music else 1))
    graph.append(''.join(streams)+'amix=inputs=%d:duration=first:normalize=0,'
                 'alimiter=limit=0.85:attack=5:release=75:latency=1,volume=-2.8dB,'
                 'apad=whole_len=%d,atrim=end_sample=%d[mix]' % (len(streams), frames*1600, frames*1600))
    render.ff(*inputs, '-filter_complex', ';'.join(graph), '-map', '[mix]', '-ar', '48000',
              '-ac', '2', '-c:a', 'pcm_s16le', folder/'mix.wav')
    return dict(rate=48000, gain=gain_db, duck=bool(music),
                tracks={name:render.digest(path) for name,path in
                        [('voice',folder/'voice.wav'),('music',music),('effects',effects)] if path})
