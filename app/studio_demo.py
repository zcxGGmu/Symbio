"""Trusted render receipts, scoped playback and project-local review notes.

Only the video worker can publish a verified movie into the exercise or live
project. The browser may review a specific revision, never submit a file path.
"""
from datetime import datetime
from pathlib import Path
import re
import shutil
import tempfile

import desk
from desk import check, ident
import studio_content as content
import studio_demo_audio as sound
import studio_demo_render as encoder
import studio_render as media


def folder(project, digest):
    check(re.fullmatch('[a-f0-9]{64}', digest), '样片标识无效。')
    root = desk.root()
    path = root/'内容视频'/'样片'/ident(project)/digest
    check(path.resolve() == root.resolve()/'内容视频'/'样片'/project/digest, '样片目录异常。')
    return path


def recorded(project, receipt, name, fresh=True):
    check(name in ('demo.mp4', 'poster.jpg'), '该文件不可预览。')
    path = folder(project, receipt['sha256'])/name
    digest = receipt['poster'] if name == 'poster.jpg' else receipt['sha256']
    read = media.digest if fresh else media.preview_digest
    check(not path.is_symlink() and path.is_file() and read(path) == digest, '样片已失联或改变，请重新制作。')
    return path


def stream(project, version, name):
    if version.startswith('history.'):
        import studio_versions
        return studio_versions.playback(project, 'demo', version, name)
    with content.database() as db:
        p = content.get(db, project, desk.journal())
        version, _, previous = version.partition('.')
        check(str(p['refs'].get('demo', '')) == version and version, '样片已更新，请重新打开。')
        if previous:
            current = content.documents(db, p)['demo']
            check(str(current.get('previous','')) == previous, '请重新选择对照版本。')
            old = content.get(db, project, desk.journal(), int(version)-1)
            check(str(old['refs'].get('demo','')) == previous and old['refs']['selection']==p['refs']['selection'],
                  '只能对照同一选段的上一版。')
            p = old
        receipt = content.documents(db, p)['demo']
    return recorded(project, receipt, name)


def check_inputs(project, timeline):
    check(timeline['project'] == project['projectId'] and timeline['refs'] == project['refs']
          and project['practice'] is content.zone(), content.CONFLICT)
    parts = sound.selected(project)
    check(timeline['fps'] == content.FPS and timeline['frames'] == parts[-1][0].end
          and len(timeline['shots']) == len(parts), '样片时长或切点不符。')
    for (clip, shot), row in zip(parts, timeline['shots']):
        check((row['id'], row['start'], row['end'], row['original'], row['offset'], row['line'], row['visual'])
              == (clip.shot, clip.start, clip.end, clip.original, clip.offset, shot['line'], shot['visual']),
              '样片与已确认脚本不一致。')
    if 'originalCues' in timeline:
        from studio_timeline import remap_cues
        expected = []
        for clip, shot in parts:
            cues = timeline['originalCues'][clip.shot]
            check(''.join(x['text'] for x in cues)==shot['line']
                  and all(0<=x['start']<x['end']<=shot['frames'] for x in cues), '分镜字幕与原文不符。')
            expected.extend(remap_cues([clip], [dict(x,start=x['start']+clip.original-clip.offset,
                                                    end=x['end']+clip.original-clip.offset) for x in cues]))
        check(timeline['captions']==expected,'截取字幕与原始时间轴不符。')
        return
    captions = iter(timeline['captions'])
    cue = next(captions, None)
    for clip, shot in parts:
        end, lines = clip.start, []
        while cue is not None and cue['start'] < clip.end:
            start = content.integer(cue['start'], end, clip.end-1)
            end = content.integer(cue['end'], start+1, clip.end)
            lines.append(cue['text'])
            cue = next(captions, None)
        check(''.join(lines) == shot['line'], '字幕与该镜头旁白不一致。')
    check(cue is None, '字幕超出样片范围。')


def attach(project, movie, timeline, guard=lambda: None):
    """Verify outside the project lock. Reopen and recheck all inputs at commit."""
    check_inputs(project, timeline)
    result = encoder.verify(movie, timeline['frames'])
    key = project['projectId']
    location = folder(key, result['sha256'])
    location.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.TemporaryDirectory(dir=location.parent) as tmp:
        scratch = Path(tmp)
        shutil.copyfile(movie, scratch/'demo.mp4')
        check(media.digest(scratch/'demo.mp4') == result['sha256'], '制作期间样片发生变化。')
        media.ff('-ss', str(min(4, result['frames']/content.FPS/3)),
                 *media.media_input(scratch/'demo.mp4'), '-frames:v', '1', '-q:v', '2', scratch/'poster.jpg')
        result.update(poster=media.digest(scratch/'poster.jpg'), voice=content.text(timeline['voice'], 120),
                      music=desk.clean(timeline['music'], 160), mix=timeline['mix'],
                      shots=len(timeline['shots']), cues=len(timeline['captions']),
                      cuts=[dict(shot=s['id'], at=s['start']) for s in timeline['shots']],
                      script=project['refs']['script'], selection=project['refs']['selection'])
        with desk.LOCK, content.database(create=True) as db:
            guard()
            if 'recipe' in timeline:
                if state_rev := project['refs'].get('demo'):
                    result['previous'] = state_rev
                result['recipe'] = timeline['recipe']
                result['clips'] = timeline['clips']
                result['plates'] = timeline.get('plates',{})
            state = content.get(db, key, desk.journal())
            check((project['rev'], project['epoch']) == (state['rev'], state['epoch']), content.CONFLICT)
            check_inputs(dict(state, documents=content.documents(db, state)), timeline)
            if not location.exists():
                scratch.rename(location)
            for name in ('demo.mp4', 'poster.jpg'):
                recorded(key, result, name)
            state.pop('notes',None)
            content.transition(state, 'demo', False, datetime.now().astimezone().isoformat(timespec='seconds'))
            db.execute('INSERT INTO revisions VALUES (?,?,?,?,?,?)',
                       (key, state['rev'], content.encode(state), 'Render', 'demo', content.encode(result)))
            return content.view(db, state)


def note(db, state, request):
    check(content.integer(request['rev']) == state['rev'] and content.integer(request['epoch']) == state['epoch']
          and content.integer(request['version']) == state['refs'].get('demo'), content.CONFLICT)
    check('demo' not in state['approvals'], '已确认的样片不能继续批注。')
    docs = content.documents(db, state)
    recorded(state['projectId'], docs['demo'], 'demo.mp4')
    frames = docs['demo']['frames']
    start = content.integer(request['start'], 0, frames-1)
    end = content.integer(request['end'], start+1, frames)
    notes = state.setdefault('notes', [])
    check(len(notes) < 100, '本版最多保存 100 条批注。')
    affected = [clip.shot for clip, _ in sound.selected(dict(state, documents=docs))
                if clip.end > start and clip.start < end]
    notes.append(dict(start=start, end=end, body=content.text(request['body'], 1200), shots=affected,
                      version=request['version']))
    state['rev'] += 1
    state['updated'] = datetime.now().astimezone().isoformat(timespec='seconds')
