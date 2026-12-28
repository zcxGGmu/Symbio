"""Read-only comparisons. A playback ticket pins both the open head and an actual media revision."""
import json

import desk
from desk import check
import production
import studio_content as content

PAGE = 50


def source(db, key, journal, part, rev):
    state = content.get(db, key, journal, rev)
    check(state['refs'].get(part) == rev, '请选择同一工程的实际制作版本。')
    return state, content.documents(db, state)


def playback(key, part, version, name):
    check(name == part+'.mp4', '历史回放仅限所选视频。')
    _, rev, epoch, n, digest = version.split('.')
    with content.database() as db:
        journal = desk.journal()
        head = content.get(db, key, journal)
        check((str(head['rev']), str(head['epoch'])) == (rev, epoch), content.CONFLICT)
        _, docs = source(db, key, journal, part, int(n))
        receipt = docs[part]
        check(receipt['sha256'] == digest, '历史回放已失效。')
    if part == 'film':
        import studio_delivery
        return studio_delivery.recorded(key, receipt, name)
    import studio_demo
    return studio_demo.recorded(key, receipt, name)


def reels(db, head, part, before):
    rows = db.execute("""SELECT rev, event, state, payload FROM revisions
                         WHERE project=? AND part=? AND rev<? AND event IN ('Render','Edition')
                         ORDER BY rev DESC LIMIT ?""",
                      (head['projectId'], part, content.integer(before), PAGE+1))
    versions = []
    for row in rows:
        if len(versions) == PAGE:
            return dict(versions=versions, more=True)
        mix = json.loads(row['payload']).get('mix', {})
        kind = ('包装调整' if row['event'] == 'Edition' else '局部校时' if mix.get('repair')
                else '声音制作' if mix.get('sound') else '自动编导' if mix.get('director') else '制作')
        versions.append(dict(rev=row['rev'], updated=json.loads(row['state'])['updated'], kind=kind,
                             active=head['refs'].get(part) == row['rev']))
    return dict(versions=versions, more=False)


def scenes(docs, part):
    """Map the recorded cuts, including repeated/reordered demo excerpts, to their own script."""
    shots = docs['script']['shots']
    by_id = {s['id']: s for s in shots}
    record = docs[part]
    mix = record.get('mix', {})
    director = mix.get('director', {})
    visuals = {v['shot']: v for v in director.get('visuals', [])}
    pictures = {}
    for pic in director.get('pictures', []):
        pictures.setdefault(pic.get('parent') or pic['shot'], []).append(
            dict(role=pic.get('role'), selected=pic.get('selected'), matches=pic.get('matches', [])))
    plans = {s['shot']: s for s in mix.get('sound', {}).get('plans', [])}
    cuts = record.get('cuts', []) if part == 'demo' else []
    if part == 'film':
        at = 0
        for s in shots:
            cuts.append(dict(shot=s['id'], at=at))
            at += s['frames']
    result = []
    for cut in cuts:
        key = cut['shot']
        s = by_id[key]
        visual = visuals.get(key, {})
        plan = plans.get(key, {})
        result.append(dict(at=cut['at'], chapter=s['chapter'], line=s['line'], visual=s['visual'],
                           title=visual.get('title'), kind=visual.get('kind'), refs=visual.get('ref', []),
                           pictures=pictures.get(key, []), tone=plan.get('tone'), take=plan.get('take')))
    return result


def repairs(mix):
    repair = mix.get('repair')
    if not repair:
        return []
    # Cue indices in edits are per shot. The audit report uses global one-based cue numbers.
    starts = {}
    count = 0
    for i, plan in enumerate(mix['sound']['plans'], 1):
        starts[i] = count
        count += len(plan['driftMs'])
    issues = {x['cue']: x for x in repair['before']['issues'] if x['code'] == 'drift'}
    result = []
    for change in repair['changes']:
        for edit in change['edits']:
            i = edit['index']
            cue = starts[change['shot']]+i+1
            if cue in issues:
                result.append(dict(shot=change['shot'], cue=cue, at=issues[cue]['start'],
                                   before=change['before'][i], after=change['after'][i]))
    return result


def review_at(db, head, part, version, journal):
    # Keep only the notes and approvals made before the next edit or rendition.
    row = db.execute("""SELECT rev FROM revisions WHERE project=? AND rev>?
                        AND event NOT IN ('Note','Confirm') ORDER BY rev LIMIT 1""",
                     (head['projectId'], version)).fetchone()
    page = content.get(db, head['projectId'], journal, row['rev']-1) if row else head
    check(page['refs'].get(part) == version, content.CONFLICT)
    actor = page['approvals'].get(part, {}).get('actor')
    notes = [dict(start=n['start'], end=n['end'], body=n['body']) for n in page.get('notes', [])
             if part == 'demo' and n.get('version') == version]
    return dict(actor=actor, notes=notes)


def describe(db, head, part, journal, state, docs):
    r = docs[part]
    mix = r.get('mix', {})
    director = mix.get('director', {})
    sound = mix.get('sound', {})
    music = list(dict.fromkeys(s['name'] for s in sound.get('score', director.get('score', []))))
    proof = mix.get('proof', {})
    ticket = 'history.%d.%d.%d.%s' % (head['rev'], head['epoch'], state['rev'], r['sha256'])
    prefix = 'film:' if part == 'film' else 'content:'
    url = production.access_url((content.zone(), head['projectId'], prefix+ticket))
    result = dict(review_at(db, head, part, state['rev'], journal), rev=state['rev'],
                  url=url+part+'.mp4', frames=r['frames'], fps=r['fps'],
                  height=r['height'], shots=r['shots'], cues=r.get('cues'), script=state['refs']['script'],
                  copy=state['refs']['copy'], voice=sound.get('speaker') or director.get('voice') or r.get('voice'),
                  music='、'.join(music) or r.get('music'), lufs=proof.get('lufs'), scenes=scenes(docs, part),
                  read=director.get('read'), matched=director.get('matched'))
    if part == 'film':
        result.update(events=[e['title'] for e in sound.get('events', [])],
                      maxMs=sound.get('maxMs'), meanMs=sound.get('meanMs'), repairs=repairs(mix),
                      previous=sound.get('previous'), platforms=r.get('platforms', []))
    return result


def differences(a, b, part):
    x, y = a[part], b[part]
    m, n = x.get('mix', {}), y.get('mix', {})
    video = [v.get('proof', {}).get('video') for v in (m, n)]
    same = x['sha256'] == y['sha256']
    rows = []
    for k, title in [('copy', '文案'), ('script', '分镜'), ('selection', '选段')]:
        if k != 'selection' or part == 'demo':
            rows.append([title, a.get(k) == b.get(k)])
    # Only packet proofs, identical movies, or the verified direct remux establish picture equality.
    direct = part == 'film' and any(mix.get('sound', {}).get('previousHash') == r['sha256']
                                    for mix, r in [(m, y), (n, x)])
    if same or direct or all(video):
        rows.append(['画面轨', same or direct or video[0] == video[1]])
    if part == 'film':
        for k, title in [('voice', '旁白轨'), ('music', '音乐轨'), ('effects', '环境声轨')]:
            if all(t.get('tracks') for t in (m, n)) and any(k in t['tracks'] for t in (m, n)):
                rows.append([title, m['tracks'].get(k) == n['tracks'].get(k)])
        rows.extend([['字幕', x['files']['captions.srt'] == y['files']['captions.srt']],
                     ['发布文案与选封', x['platforms'] == y['platforms'] and x.get('titles') == y.get('titles')],
                     ['封面文件', {k: v for k, v in x['files'].items() if k.endswith('.jpg')} ==
                      {k: v for k, v in y['files'].items() if k.endswith('.jpg')}]])
    rows.append(['视频文件', same])
    return rows


def action(db, d, journal):
    part = d['part']
    check(part in ('film', 'demo'), '只能对照样片或成片。')
    head = content.get(db, d['projectId'], journal)
    check(content.integer(d['rev']) == head['rev'] and content.integer(d['epoch']) == head['epoch'],
          content.CONFLICT)
    if d['op'] == 'makerContentReels':
        return reels(db, head, part, d['before'])
    left, right = [source(db, d['projectId'], journal, part, content.integer(d[k])) for k in ('left', 'right')]
    if d['left'] == d['right']:
        return dict(left=describe(db, head, part, journal, *left), right=None, diff=[])
    return dict(left=describe(db, head, part, journal, *left), right=describe(db, head, part, journal, *right),
                diff=differences(left[1], right[1], part))
