"""Conservative repair of cue starts by redistributing quiet samples within one shot."""
from array import array
from copy import deepcopy
import wave

from desk import check
import studio_audit as audit
import studio_inputs as inputs
import studio_performance as performance
import studio_precision as precision
import studio_render as media
import studio_voice as voice

RATE = performance.RATE
BLOCK = RATE//200  # 5 ms
GUARD = 3*BLOCK
PEAK = 60  # below -54 dBFS


def gap(samples, lo, hi, remove):
    """Choose an interior splice in a quiet run. Leave guards on both sides."""
    runs = []
    start = lo
    for i in range(lo, hi-BLOCK+1, BLOCK):
        if max(map(abs, samples[i:i+BLOCK])) > PEAK:
            if i-start >= remove+2*GUARD:
                runs.append((i-start, start))
            start = i+BLOCK
    end = lo+(hi-lo)//BLOCK*BLOCK
    if end-start >= remove+2*GUARD:
        runs.append((end-start, start))
    if not runs:
        return None
    length, start = max(runs)
    return start+(length-remove)//2


def adjust(data, anchors):
    """Shift only delimited phrases. A cut rejoins low-level samples with a 5 ms fade."""
    samples = array('h', data)
    edits = []
    used = 0
    for j, (spoken, expected) in enumerate(anchors):
        error = round((spoken-expected)*1000)
        if abs(error) <= audit.DRIFT_MS:
            continue
        # Aim for a 20 ms caption lead. Never change a shot's pace or total length.
        delta = round((20-error)*RATE/1000)
        if abs(delta) > RATE//4:
            continue
        first = round(spoken*RATE)
        end = round(anchors[j+1][0]*RATE) if j+1 < len(anchors) else len(samples)
        prior = round(anchors[j-1][0]*RATE)+GUARD if j else 0
        left = gap(samples, max(used, prior, first-RATE*3//4), first, max(0, -delta))
        right = gap(samples, max(first+GUARD, end-RATE*3//4), end, max(0, delta))
        if left is None or right is None:
            continue
        for pos, change in ((right, -delta), (left, delta)):
            # Edit from the right to keep positions in the original sample coordinates.
            if change < 0:
                del samples[pos:pos-change]
            else:
                samples[pos:pos] = array('h', [0])*change
            resume = pos+max(0, change)
            for k in range(BLOCK):
                for index in (pos-k-1, resume+k):
                    samples[index] = round(samples[index]*k/BLOCK)
        used = right+max(0, delta)+GUARD
        edits.append(dict(index=j, shiftMs=20-error, startSample=left-GUARD, endSample=used))
    result = samples.tobytes()
    check(len(result) == len(data), '局部修正后镜长改变。')
    return result, edits


def alignment(home, shot, pcm):
    token = voice.signature(['content-zh-1', shot['line'], media.digest(pcm)])
    chars = inputs.read(home/'逐字'/(token+'.json'))['chars']
    precision.boundaries(shot['line'], shot['frames'], chars, editorial=True)
    return chars


def restore(shots, sheet, home, folder, recipe, report, poll):
    """Reconstruct only from the selected, verified takes. Never synthesize missing speech."""
    report('核对原试读、音色和混音前旁白')
    cache = inputs.directory(home, '声音试读')
    paths = []
    for s, plan in zip(shots, recipe['plans']):
        poll()
        n = plan['take']-1
        text = performance.reading(s['line'], plan['tone'], n)
        token = voice.signature(['performance-1', voice.REVISION, recipe['speaker'], plan['tone'], text, n])
        path, record = voice.cache_file(cache, token, '.wav', media)
        check(record and record['sha256'] == plan['sha256'], '原试读缓存缺失或有变化，已保留原版。')
        paths.append([path])
    aligned = performance.analyze(paths, shots, home, report, poll)
    with wave.open(str(folder/'voice.wav'), 'wb') as out:
        out.setparams((1, 2, RATE, 0, 'NONE', ''))
        for s, plan, (path,) in zip(shots, recipe['plans'], paths):
            poll()
            take = performance.performance(path, aligned[path.stem], sheet[s['id']], s, plan)
            check(take, '无法复现已选试读。')
            pcm = performance.speak(take, s, plan, recipe['preset'])
            (folder/s['id']).write_bytes(pcm)
            out.writeframesraw(pcm)


def repair(shots, sheet, home, folder, mix, report, poll):
    recipe = mix['sound']
    plans = deepcopy(recipe['plans'])
    restore(shots, sheet, home, folder, recipe, report, poll)
    check(media.digest(folder/'voice.wav') == mix['tracks']['voice'], '无法复现原旁白，已保留原版。')
    report('定位可调静音区间，保持发音、镜长和锁定镜头')
    candidates = {}
    edits = {}
    for i, (s, plan) in enumerate(zip(shots, plans)):
        poll()
        if s.get('locked') or max(plan['driftMs']) <= audit.DRIFT_MS:
            continue
        sid = s['id']
        path = folder/sid
        anchors = list(performance.anchors(sheet[sid], alignment(home, s, path)))
        check([round(abs(a-b)*1000) for a, b in anchors] == plan['driftMs'], '原起读记录已变化。')
        data, changes = adjust(path.read_bytes(), anchors)
        if changes:
            candidate = folder/(sid+'.new')
            candidate.write_bytes(data)
            candidates[sid] = candidate
            edits[sid] = changes
    if not candidates:
        return None
    report('仅复测有调整的镜头，未改善的镜头保持原样')
    precision.align(shots, candidates, inputs.directory(home, '逐字'), report, poll, editorial=True)
    accepted = []
    for i, (s, plan) in enumerate(zip(shots, plans)):
        sid = s['id']
        if sid not in candidates:
            continue
        path = candidates[sid]
        anchors = performance.anchors(sheet[sid], alignment(home, s, path))
        after = [round(abs(a-b)*1000) for a, b in anchors]
        prior = plan['driftMs']
        if max(after) > audit.DRIFT_MS or sum(after) >= sum(prior):
            continue
        accepted.append(dict(shot=i+1, before=prior, after=after, edits=edits[sid]))
        plan['driftMs'] = after
        path.replace(folder/sid)
    if not accepted:
        return None
    with wave.open(str(folder/'voice.wav'), 'wb') as out:
        out.setparams((1, 2, RATE, 0, 'NONE', ''))
        for s in shots:
            out.writeframesraw((folder/s['id']).read_bytes())
    return plans, accepted
