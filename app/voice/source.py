"""A session-only, read-only feed from a folder chosen via the native file panel."""
import base64
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import stat
import threading

from learning import Journal
from observation import fingerprint, groups


@contextmanager
def directory(name, parent=None):
    fd = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
    try:
        yield fd
    finally:
        os.close(fd)


def records(root, kind):
    if kind == '评价' or (kind == '经验' and kind not in os.listdir(root)):
        return []
    rows = []
    with directory(kind, root) as folder:
        for identifier in os.listdir(folder):
            if not re.fullmatch('[a-f0-9]{16}', identifier):
                continue
            with directory(identifier, folder) as entry:
                versions = [n for n in os.listdir(entry) if re.fullmatch(r'[0-9]{6}\.json', n)]
                if not versions:
                    continue
                newest = max(versions)
                fd = os.open(newest, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=entry)
                with os.fdopen(fd, 'rb') as file:
                    meta = os.fstat(file.fileno())
                    if not stat.S_ISREG(meta.st_mode) or meta.st_size > 8_000_000:
                        raise ValueError()
                    record = json.load(file)
                if record.get('id') != identifier or record.get('rev') != int(newest[:6]):
                    raise ValueError()
                if record.get('scene') != 'video':
                    continue
                # Never follow a grant, cross-scene handoff or review pointer into
                # a second store. The main app remains responsible for those.
                if record.get('basis') or record.get('parent') or record.get('grants') or record.get('handoff'):
                    continue
                rows.append(record)
    return rows


def identity(path, root):
    info = os.fstat(root)
    return fingerprint('library-v1', str(path), info.st_dev, info.st_ino)


class Source:
    def __init__(self):
        self.lock = threading.Lock()
        self.path = None
        self.key = ''

    def select(self, encoded):
        # This method is reached only through stdin inherited from the AppKit parent.
        with self.lock:
            self.path = None
            self.key = ''
            if encoded == '-':
                return 'off'
            try:
                selected = Path(base64.b64decode(encoded, validate=True).decode())
                if not selected.is_absolute():
                    raise ValueError()
                path = selected if selected.name == '本地资料' else selected/'本地资料'
                with directory(path) as root, directory('任务', root):
                    self.key = identity(path, root)
                    self.path = path
                    return self.key
            except (OSError, ValueError):
                return 'error'

    def read(self, data):
        with self.lock:
            if self.path is None or data.get('source') != self.key or data.get('practice') is not False:
                raise ValueError('已有资料已断开，请重新连接。')
            try:
                with directory(self.path) as root:
                    if identity(self.path, root) != self.key:
                        raise ValueError()
                    journal = Journal(lambda kind: records(root, kind))
                    items = list(groups(journal, False, details=data.get('details') is True))
                    for item in items:
                        item['key'] = fingerprint(self.key, item['key'])
                        item['revision'] = fingerprint(self.key, item['revision'])
                        item['readOnly'] = True
                        if 'pattern' in item:
                            item['pattern'].pop('sources', None)
                    return dict(practice=False, source=self.key, items=items, accepted=sum(
                        t.get('state') == '已验收' for t in journal.tasks.values()))
            except (OSError, ValueError, KeyError, TypeError, AttributeError, RecursionError):
                raise ValueError('无法核实原库，请检查磁盘和资料目录，重新连接。') from None
