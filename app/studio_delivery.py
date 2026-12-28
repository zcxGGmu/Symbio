"""Versioned full-film delivery inside the video workbench. No publishing or handoff."""
from datetime import datetime
from pathlib import Path
import hashlib
import re
import shutil
import tempfile

import desk
from desk import check, ident
import studio_content as content
import studio_demo
import studio_film as film
import studio_packaging as packaging
import studio_render as media

COVERS = tuple(str(i)+a+'.jpg' for i in range(1, 4) for a in packaging.SIZES)
FILES = ('film.mp4', 'captions.srt') + COVERS


def folder(key, digest):
    check(re.fullmatch('[a-f0-9]{64}', digest), '交付标识无效。')
    root = desk.root()
    path = root/'内容视频'/'成片'/ident(key)/digest
    check(path.resolve() == root.resolve()/'内容视频'/'成片'/key/digest, '成片目录异常。')
    return path


def recorded(key, receipt, name, fresh=False):
    check(name in FILES, '该文件不可预览。')
    path = folder(key, receipt['bundle'])/name
    check(not path.is_symlink() and path.is_file(), '成片或附件已失联。')
    actual = media.digest(path) if fresh else media.preview_digest(path)
    check(actual == receipt['files'][name], '成片或附件已变化，请重新核验。')
    return path


def stream(key, version, name):
    if version.startswith('history.'):
        import studio_versions
        return studio_versions.playback(key, 'film', version, name)
    version, _, digest = version.partition('.')
    with content.database() as db:
        p = content.get(db, key, desk.journal())
        check(str(p['refs'].get('film', '')) == version and version, '成片已更新，请重新打开。')
        receipt = content.documents(db, p)['film']
        if name=='previous.mp4':
            sound=receipt.get('mix',{}).get('sound',{})
            check(not digest and sound.get('previous'), '未找到可对照的声音版本。')
            previous=content.get(db,key,desk.journal(),sound['previous'])
            check(previous['refs'].get('film')==sound['previous']<p['refs']['film']
                  and previous['refs']['script']==p['refs']['script'],'对照版本已失效。')
            receipt=content.documents(db,previous)['film']
            check(receipt['sha256']==sound['previousHash'],'对照成片已变化。')
            name='film.mp4'
    if name == 'delivery.zip':
        check(digest and p['approvals'].get('film', {}).get('inputs') == p['refs'], '请先验收当前成片。')
        path = folder(key, receipt['bundle'])/('交付-v%d.zip' % p['rev'])
        check(path.is_file() and not path.is_symlink() and media.digest(path) == digest, '请重新导出交付包。')
        return path
    return recorded(key, receipt, name)


def verify_all(key, receipt):
    for name in FILES:
        recorded(key, receipt, name, fresh=True)


def attach(project, movie, timeline, report, covers, copy, guard=lambda: None):
    """Snapshot all outputs, verify streams outside the lock, then recheck C3 and inputs."""
    key = project['projectId']
    check(project['practice'] is content.zone(), content.CONFLICT)
    chapters = film.plan(project, timeline)
    parent = folder(key, '0'*64).parent
    parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.TemporaryDirectory(dir=parent) as tmp:
        scratch = Path(tmp)
        for name in ('film.mp4',)+COVERS:
            source = movie if name == 'film.mp4' else covers/name
            check(source.is_file() and not source.is_symlink(), '交付源文件异常。')
            shutil.copyfile(source, scratch/name)
        (scratch/'captions.srt').write_text(film.srt(timeline), encoding='utf8')
        result = film.encoder.verify_av(scratch/'film.mp4', timeline['frames'])
        check(all(report[k] == v for k, v in result.items()) and report['chapters'] == chapters,
              '合片记录与交付文件不符。')
        edition = packaging.edition(chapters, copy['titles'], copy['introductions'], copy['artwork'], scratch)
        result.update(edition, chapters=chapters, shots=len(timeline['shots']), cues=len(timeline['captions']),
                      inputs=project['refs'], files={name: media.digest(scratch/name) for name in FILES})
        if 'plates' in timeline:
            result.update(plates=timeline['plates'],mix=timeline['mix'])
        result['bundle'] = hashlib.sha256(content.encode(result).encode()).hexdigest()
        location = folder(key, result['bundle'])
        with desk.LOCK, content.database(create=True) as db:
            guard()
            state = content.get(db, key, desk.journal())
            check((project['rev'], project['epoch']) == (state['rev'], state['epoch']), content.CONFLICT)
            docs = content.documents(db, state)
            check(film.plan(dict(state, documents=docs), timeline) == chapters, content.CONFLICT)
            studio_demo.recorded(key, docs['demo'], 'demo.mp4')
            if not location.exists():
                scratch.rename(location)
            verify_all(key, result)
            content.transition(state, 'film', False, datetime.now().astimezone().isoformat(timespec='seconds'))
            db.execute('INSERT INTO revisions VALUES (?,?,?,?,?,?)',
                       (key, state['rev'], content.encode(state), 'Render', 'film', content.encode(result)))
            return content.view(db, state)


def revise(state, receipt, value):
    """Reuse only the verified media. Text edits create a new film gate."""
    update_titles=isinstance(value,dict) and 'titles' in value
    content.fields(value,'platforms titles' if update_titles else 'platforms')
    titles=receipt['titles']
    if update_titles:
        check(isinstance(value['titles'],list) and 10<=len(value['titles'])<=20,'请准备 10 到 20 个候选标题。')
        titles=[content.text(s,180) for s in value['titles']]
        check(len(set(titles))==len(titles) and not any('\n' in s or '\r' in s for s in titles),
              '每行一个不同的标题。')
    rows = value['platforms']
    check(isinstance(rows, list) and len(rows) == len(content.PLATFORMS), '请分别核对两平台文案。')
    platforms = []
    for name, row in zip(content.PLATFORMS, rows):
        content.fields(row, 'name title cover description comment')
        check(row['name'] == name, '平台不匹配。')
        intro = content.text(row['description'], 16000)
        check(intro.count(packaging.chapter_text(receipt['chapters'])) == 1, '请保留成片章节表及准确时间。')
        platforms.append(dict(name=name, title=content.text(row['title'], 180),
                              cover=content.integer(row['cover'], 1, 3),
                              description=intro, comment=content.text(row['comment'], 1200)))
    verify_all(state['projectId'], receipt)
    return dict(receipt, platforms=platforms, titles=titles)


def export(state, receipt):
    """Local package contains accepted deliverables only, never interviews or input files."""
    import zipfile
    check(state['approvals'].get('film', {}).get('inputs') == state['refs'], '请先验收当前成片。')
    key = state['projectId']
    root = folder(key, receipt['bundle'])
    verify_all(key, receipt)
    label = '交付-v%d.zip' % state['rev']
    dest = root / label
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        path = Path(tmp)/label
        sums = dict(receipt['files'])
        with zipfile.ZipFile(path, 'x') as archive:
            for name in FILES:
                archive.write(root/name, name)
            texts = {'标题候选.txt': '\n'.join(receipt['titles']),
                     '章节.txt': packaging.chapter_text(receipt['chapters']),
                     '验收记录.json': content.encode(dict(approvals=state['approvals'],
                           platforms=receipt['platforms'], covers=receipt['covers']))}
            for item in receipt['platforms']:
                texts[item['name']+'.txt'] = '\n\n'.join([item['title'], item['description'],
                    '置顶评论建议\n'+item['comment'], '选定封面 '+str(item['cover'])+'standard.jpg / '+
                    str(item['cover'])+'wide.jpg'])
            for name, body in texts.items():
                data = body.encode('utf8')
                sums[name] = hashlib.sha256(data).hexdigest()
                archive.writestr(name, data)
            archive.writestr('SHA256.txt', ''.join(f'{v}  {k}\n' for k, v in sums.items()))
        with zipfile.ZipFile(path) as archive:
            for name, expected in sums.items():
                digest = hashlib.sha256()
                with archive.open(name) as stream:
                    for block in iter(lambda: stream.read(1048576), b''):
                        digest.update(block)
                check(digest.hexdigest() == expected, '打包期间文件发生变化。')
        path.replace(dest)
    import production
    run = 'film:%d.%s' % (state['refs']['film'], media.digest(dest))
    return dict(url=production.access_url((content.zone(), key, run))+'delivery.zip',
                bytes=dest.stat().st_size, name=label)
