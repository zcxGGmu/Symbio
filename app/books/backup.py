"""Local reading-only ZIPs, independent of the host's whole-workspace backup."""
from datetime import datetime
import io
import os
from pathlib import Path
import re
import tempfile
import threading
import zipfile
import zlib

import desk
from . import archive as arc, library as lib

_NAME = re.compile(r'书库-[0-9]{8}-[0-9]{6}-[a-f0-9]{8}-([a-f0-9]{64})\.zip')
_LIST = '清单.json'
_MAX_ZIP = arc.MAX_BYTES + 4 * 1024**2
_PAGE = 8
_lock = threading.Lock()


def _folder(practice):
    base = desk.backup_folder()
    folder = base / '书籍阅读' / ('练习' if practice else '正式')
    for path in (desk.DATA, base, folder.parent, folder):
        lib._check(not path.is_symlink() and (not path.exists() or path.is_dir()), '请核对备份目录。')
    return folder


def _inventory(folder, offset):
    lib._check(type(offset) is int and 0 <= offset < 10**8)
    rows = []
    if folder.exists():
        for file in folder.iterdir():
            if _NAME.fullmatch(file.name) and not file.is_symlink() and file.is_file():
                info = file.stat()
                rows.append(dict(name=file.name, size=info.st_size, modified=int(info.st_mtime*1000)))
    rows.sort(key=lambda x:(x['modified'], x['name']), reverse=True)
    return dict(directory=str(folder), offset=offset, count=len(rows), items=rows[offset:offset+_PAGE])


def _pack(members, path):
    entries = {name:lib._digest(data) for name,data in members.items()}
    with path.open('xb') as stream:
        with zipfile.ZipFile(stream, 'w', zipfile.ZIP_DEFLATED) as archive:
            for name, data in members.items():
                archive.writestr(name, data)
            archive.writestr(_LIST, arc._encode(entries))
        stream.flush()
        os.fsync(stream.fileno())
    path.chmod(0o600)


def _unpack(raw, practice):
    invalid = '书库备份目录或校验清单不正确。'
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        names = archive.namelist()
        lib._check(2 <= len(names) <= arc.MAX_FILES+1 and len(set(names)) == len(names)
                   and _LIST in names and arc.INDEX in names, invalid)
        for entry in archive.infolist():
            limit = 1024**2 if entry.filename == _LIST else arc.limit(entry.filename)
            lib._check(entry.orig_filename == entry.filename and 0 < entry.file_size <= limit
                       and not entry.flag_bits & 1 and entry.compress_type in
                       (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)
                       and (entry.external_attr >> 16) & 0o170000 in (0, 0o100000), invalid)
        entries = arc._decode(archive.read(_LIST))
        lib._check(isinstance(entries, dict) and set(entries) == set(names)-{_LIST}, invalid)
        return arc.read_members(archive, entries, practice=practice)


def _create(folder, practice):
    members = arc.snapshot(desk.root(), practice=practice)
    lib._check(members, '本区还没有已保存的书籍或摘记。')
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        file = Path(tmp) / 'backup.part'
        _pack(members, file)
        raw = file.read_bytes()
        lib._check(len(raw) <= _MAX_ZIP and _unpack(raw, practice) == members, '写入后复核失败。')
        digest = lib._digest(raw)
        name = datetime.now().strftime('书库-%Y%m%d-%H%M%S-') + desk.uid()[:8] + '-' + digest + '.zip'
        target = folder / name
        lib._check(not target.exists() and not target.is_symlink(), '备份名称冲突，请重试。')
        os.rename(file, target)
    return dict(_inventory(folder, 0), created=name, counts=arc._validated(members, practice)[1])


def _recover(folder, d, preview):
    name, practice = d['name'], d['practice']
    match = isinstance(name, str) and _NAME.fullmatch(name)
    lib._check(match, '请选择本区的书库备份。')
    path = folder / name
    lib._check(not path.is_symlink() and path.is_file() and path.stat().st_size <= _MAX_ZIP,
               '找不到可用的备份或文件过大。')
    with open(path, 'rb', opener=lambda p, flags:os.open(p, flags | os.O_NOFOLLOW)) as f:
        raw = f.read(_MAX_ZIP+1)
    digest = lib._digest(raw)
    lib._check(len(raw) <= _MAX_ZIP and match[1] == digest, '备份内容已变化或损坏，未恢复。')
    members = _unpack(raw, practice)
    base = desk.root()
    target = base / '书籍'
    can_install = not target.exists() and not target.is_symlink()
    choices = ['copy','empty'] if can_install else ['copy']
    confirmations = {choice:lib._stamp([practice, name, digest, choice]) for choice in choices}
    if preview:
        return dict(name=name, digest=digest, counts=arc._validated(members, practice)[1],
                    confirmations=confirmations)
    choice = d['target']
    lib._check(choice in choices and d['confirmation'] == confirmations[choice],
               '恢复目标或备份已变化，请重新预览。')
    if choice == 'empty':
        base.mkdir(mode=0o700, parents=True, exist_ok=True)
        counts = arc.restore(base, members, practice=practice)
        dest = base
    else:
        dest = folder / (datetime.now().strftime('已恢复-%Y%m%d-%H%M%S-') + desk.uid()[:8])
        with tempfile.TemporaryDirectory(dir=folder) as tmp:
            stage = Path(tmp) / 'verified'
            stage.mkdir(mode=0o700)
            counts = arc.restore(stage, members, practice=practice)
            lib._check(not dest.exists() and not dest.is_symlink(), '恢复目录冲突，请重试。')
            os.rename(stage, dest)
    return dict(directory=str(dest/'书籍'), target=choice, counts=counts)


def action(d):
    op = d['op']
    fields = {'bookBackups':{'offset'}, 'bookBackup':set(), 'bookRestorePreview':{'name'},
              'bookRestore':{'name','target','confirmation'}}
    lib._check(set(d) == lib._BASE | fields[op], '请核对备份操作。')
    # Serialize archive jobs, never hold the shared desk lock for compression.
    if not _lock.acquire(False):
        raise ValueError('书库正在备份或恢复，请稍后重试。')
    try:
        lib._check(type(d['practice']) is bool and d['scene']=='read'
                   and desk.root() == (desk.DATA/'练习区' if d['practice'] else desk.DATA))
        folder = _folder(d['practice'])
        lib._check(not desk.root().is_symlink(), '请核对资料区路径。')
        if op == 'bookBackups':
            return _inventory(folder, d['offset'])
        if op == 'bookBackup':
            return _create(folder, d['practice'])
        return _recover(folder, d, op == 'bookRestorePreview')
    except (zipfile.BadZipFile, zipfile.LargeZipFile, zlib.error, EOFError, UnicodeError,
            NotImplementedError, RecursionError, OverflowError):
        raise ValueError('备份压缩包不完整或格式不支持，原资料未修改。') from None
    except OSError:
        raise ValueError('书库操作失败，请检查磁盘空间和目录权限。') from None
    finally:
        _lock.release()
