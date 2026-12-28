"""Time-coded, project-local technical review of the actual movie and locked cue sheet."""
from array import array
from statistics import mean

from studio_progress import checkpoint
from desk import check
import studio_content as content
import studio_delivery as delivery
import studio_performance as performance
import studio_render as media
import studio_soundscape as sound

# Editorial attention thresholds, not automatic grounds to reject a delivery.
FPS = 30
DRIFT_MS = 100
SIZE = 48 * 28
RATE = 8000


def scope(p):
    docs = p['documents']
    check(p['practice'] and content.zone() and not p.get('source') and 'film' in docs
          and 'film' not in p['approvals'] and 'demo' in p['approvals'], '请打开本练习区待验收的成片。')
    film = docs['film']
    shots = docs['script']['shots']
    check(film['fps'] == FPS and 0 < film['frames'] <= FPS*1200 and 0 < len(shots) <= 120
          and sum(s['frames'] for s in shots) == film['frames']
          and all(s['line'] for s in shots), '自动审片支持 20 分钟、120 镜内逐镜有声的成片。')
    check(all(media.tools()[k] for k in ('ffmpeg', 'ffprobe')), '请先检查本机审片工具。')
    return dict(project=p['projectId'], rev=p['rev'], epoch=p['epoch'], film=p['refs']['film'],
                bundle=film['bundle'], sha256=film['sha256'], captions=film['files']['captions.srt'])


def runs(raw):
    """Contiguous candidate blank frames and exact thumbnail holds within one shot."""
    start = hold = 0
    kind = previous = None
    for i in range(len(raw)//SIZE + 1):
        frame = raw[i*SIZE:(i+1)*SIZE]
        # Ignore the bottom subtitle band for black/white detection.
        center = frame[48*3:48*22]
        current = None
        if center:
            if max(center) <= 10:
                current = 'black'
            elif min(center) >= 245:
                current = 'white'
        if kind != current:
            if kind and i-start >= 6:
                yield kind, start, i
            kind, start = current, i
        if frame != previous:
            if i-hold >= FPS*4 and previous and max(previous) > 10 and min(previous) < 245:
                yield 'hold', hold, i
            hold, previous = i, frame


def examine(shots, cues, plans, raw, pcm, levels, poll):
    frames = sum(s['frames'] for s in shots)
    check(len(raw) == frames*SIZE and abs(len(pcm)-frames*RATE/FPS) < RATE*.04,
          '实际解码与脚本时长不符。')
    if plans is not None:
        check([p['shot'] for p in plans] == [s['id'] for s in shots], '声音记录与镜头不符。')
    issues, drift = [], []
    at = count = 0
    for i, s in enumerate(shots):
        poll()
        def flag(code, start, end, message, **more):
            issues.append(dict(code=code, shot=i+1, start=at+start, end=at+end, message=message, **more))

        n = s['frames']
        for code, start, end in runs(raw[at*SIZE:(at+n)*SIZE]):
            label = dict(black='疑似黑屏', white='疑似白屏', hold='缩略图连续静止，核对是否为设计停留')
            flag(code, start, end, label[code]+' · %.2f 秒'%((end-start)/FPS))
        lines = cues[s['id']]
        offsets = plans[i]['driftMs'] if plans is not None else None
        if offsets is not None:
            check(len(offsets) == len(lines) and all(type(x) is int and x >= 0 for x in offsets),
                  '起读记录与字幕不符。')
            drift.extend(offsets)
        for j, c in enumerate(lines):
            count += 1
            a, b = c['start'], c['end']
            audio = pcm[round((at+a)*RATE/FPS):round((at+b)*RATE/FPS)]
            if max(map(abs, audio), default=0) < 100:
                flag('quiet', a, b, '整条字幕对应的混音近乎静音', cue=count)
            if len(performance.symbols(c['text']))*FPS > 8*(b-a):
                flag('dense', a, b, '字幕超过每秒 8 字，请复核阅读时间', cue=count)
            if offsets is not None and offsets[j] > DRIFT_MS:
                flag('drift', a, b, '旁白起读偏差 %d 毫秒'%offsets[j], cue=count,
                     ms=offsets[j], locked=bool(s.get('locked')))
        at += n
    if not -28 <= levels['lufs'] <= -12 or levels['truePeak'] > -.5:
        issues.append(dict(code='level', shot=0, start=0, end=frames, message='请复核整片响度或真峰值'))
    issues.sort(key=lambda x: (x['start'], x['end'], x['code']))
    return dict(frames=frames, shots=len(shots), cues=count, measured=len(drift),
                maxMs=max(drift, default=None), meanMs=round(mean(drift), 1) if drift else None,
                issues=issues, thresholdMs=DRIFT_MS, **levels)


def original_offsets(home, shots, sheet, film, poll):
    """Compare SRT to saved WhisperX onsets only if the exact pre-mix WAV can be reproduced."""
    import hashlib
    from io import BytesIO
    import wave
    import studio_cut as cut
    import studio_inputs as inputs
    import studio_precision as precision

    mix=film.get('mix',{})
    track=mix.get('tracks',{}).get('voice')
    director=mix.get('director',{})
    speaker=director.get('voice')
    if (not track or mix.get('timing')!='whisperx' or speaker not in cut.voice.SPEAKERS
            or director.get('film',{}).get('sha256')!=film['sha256']):
        return None
    voices, alignments = home/'旁白', home/'逐字'
    check(not voices.is_symlink() and not alignments.is_symlink(),'干声记录目录异常。')
    # No model, microphone, downloads or cache writes during a scan.
    plans=[]
    output=BytesIO()
    with wave.open(output,'wb') as wav:
        wav.setparams((1,2,cut.RATE,0,'NONE',''))
        for i,s in enumerate(shots,1):
            poll()
            tag=cut.voice.clip_key(s['line'],speaker)
            path,record=cut.voice.cache_file(voices,tag,'.wav',media)
            if not record:
                return None
            pcm,_=cut.timing(s,path,i,True)
            wav.writeframesraw(pcm)
            key=precision.runtime.signature(['content-zh-1',s['line'],hashlib.sha256(pcm).hexdigest()])
            aligned=alignments/(key+'.json')
            if not aligned.is_file():
                return None
            entry=inputs.read(aligned)
            check(entry.get('engine')=='WhisperX','干声对齐记录来源不符。')
            chars=entry['chars']
            precision.boundaries(s['line'],s['frames'],chars,True)
            pairs=performance.anchors(sheet[s['id']],chars)
            plans.append(dict(shot=s['id'],driftMs=[round(abs(a-b)*1000) for a,b in pairs]))
    if hashlib.sha256(output.getbuffer()).hexdigest()!=track:
        return None
    return plans


def scan(movie, subtitles, shots, film, report, poll, *, home=None):
    """The timing evidence comes from the corresponding dry narration, never guessed from music."""
    report('审片 · 核对分镜原话、字幕和成片')
    sheet = performance.cue_sheet(shots, subtitles)
    poll()
    report('审片 · 逐帧检查画面和长时间静止')
    raw = media.ff(*media.media_input(movie), '-map', '0:v:0', '-vf', 'scale=48:28:flags=area,format=gray',
                   '-fps_mode', 'passthrough', '-frames:v', film['frames']+1, '-f', 'rawvideo', 'pipe:1')
    poll()
    report('审片 · 检查逐句混音、起读偏差与响度')
    pcm = array('h', media.ff(*media.media_input(movie), '-map', '0:a:0', '-ar', RATE, '-ac', 1,
                              '-t', film['frames']/FPS+1, '-f', 's16le', 'pipe:1'))
    mix = film.get('mix', {})
    plans = mix.get('sound', {}).get('plans')
    if plans is not None:
        check(mix['proof']['sha256'] == film['sha256'], '声音复核记录已失效。')
    elif home is not None:
        plans=original_offsets(home,shots,sheet,film,poll)
    result = examine(shots, sheet, plans, raw, pcm, sound.measure(movie), poll)
    check(result['cues'] == film['cues'] and media.digest(movie) == film['sha256']
          and media.digest(subtitles) == film['files']['captions.srt'], '成片或字幕已变化。')
    result['sha256'] = film['sha256']
    checkpoint(report,'技术检查 · 画面',result['frames'],unit='帧')
    checkpoint(report,'技术检查 · 字幕',result['cues'],unit='条')
    return result


def review(p, report, poll):
    scope(p)
    key = p['projectId']
    docs = p['documents']
    film = docs['film']
    delivery.verify_all(key, film)
    import studio_inputs
    return scan(delivery.recorded(key, film, 'film.mp4'), delivery.recorded(key, film, 'captions.srt'),
                docs['script']['shots'], film, report, poll, home=studio_inputs.root(key))


def offer(p):
    """A scan needs no model or library. A repair additionally binds the existing sound inputs."""
    grant = scope(p)
    mix = p['documents']['film'].get('mix', {})
    audio = mix.get('sound')
    repair = None
    note = ''
    if audio and not mix.get('repair') and any(
            not s.get('locked') and max(plan['driftMs'], default=0) > DRIFT_MS
            for s, plan in zip(p['documents']['script']['shots'], audio['plans'])):
        import studio_sound
        try:
            repair = studio_sound.scope(p)
        except ValueError as exc:
            note = str(exc)
    return dict(grant=grant, repair=repair, note=note)


def validate(p, options):
    content.fields(options, 'grant repair')
    check(options['grant'] == scope(p), '审片范围已变化，请重新打开成片。')
    if options['repair'] is None:
        return None
    check(isinstance(options['repair'], dict) and options['repair'] == offer(p)['repair'],
          '返修范围、工具或素材已变化，请重新核对。')
    audio = p['documents']['film']['mix']['sound']
    # Settings come exclusively from the current receipt.
    return dict(grant=options['repair'], voice=audio['speaker'], preset=audio['preset'],
                balance=audio['balance'], environment=bool(audio['events']))


def verify_repair(before, after, edits):
    """Never promote an edit on warning count alone. Preserve all other checks."""
    def identity(issue):
        return issue['code'], issue['shot'], issue['start'], issue['end']
    prior = {identity(x) for x in before['issues']}
    current = {identity(x) for x in after['issues']}
    removed = prior-current
    check(before['sha256'] != after['sha256'] and current < prior
          and all(k[0] == 'drift' for k in removed)
          and {e['shot'] for e in edits} == {k[1] for k in removed}
          and before['measured'] == after['measured'] == before['cues'] == after['cues']
          and before['frames'] == after['frames'] and before['shots'] == after['shots']
          and after['maxMs'] <= before['maxMs'] and after['meanMs'] <= before['meanMs']
          and abs(after['lufs']-before['lufs']) <= .5,
          '复验发现新问题或改善不足，已保留原版。')
