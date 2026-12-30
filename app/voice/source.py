"""An explicitly selected feed from a folder chosen via the native file panel."""
import base64
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import sys
import threading
import tempfile
import time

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
    if kind == '评价' or kind not in os.listdir(root):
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
    def __init__(self, settings=None, current=None):
        self.current = current
        self.settings = settings
        self.remembered = False
        self.lock = threading.Lock()
        self.pending = {}
        self.path = None
        self.key = ''
        self.epoch = ''

        if settings:
            self.restore()
            if not self.key:
                try:
                    settings.unlink(missing_ok=True)
                except OSError:
                    pass

    def restore(self):
        try:
            fd = os.open(self.settings, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
            with os.fdopen(fd, 'rb') as record:
                info = os.fstat(fd)
                if (not stat.S_ISREG(info.st_mode) or info.st_size > 16384 or
                        info.st_uid != os.getuid() or info.st_mode & 0o077):
                    return
                data = json.load(record)
            if isinstance(data, dict) and isinstance(data.get('key'), str):
                self.select(data['folder'], expected=data['key'])
        except (OSError, ValueError, TypeError, KeyError):
            pass

    def remember(self, encoded, key):
        with tempfile.NamedTemporaryFile(dir=self.settings.parent, mode='w', delete=False) as tmp:
            try:
                json.dump(dict(folder=encoded, key=key), tmp)
                tmp.flush()
                os.fsync(tmp.fileno())
                os.replace(tmp.name, self.settings)
            finally:
                Path(tmp.name).unlink(missing_ok=True)

    def connection(self):
        with self.lock:
            return dict(key=self.key, remembered=self.remembered)

    def select(self, encoded, remember=False, expected=None):
        # Only an AppKit choice or the original directory identity can authorize a link.
        with self.lock:
            if self.settings and expected is None:
                try:
                    self.settings.unlink(missing_ok=True)
                except OSError:
                    return 'forget-error'
            self.path = None
            self.key = ''
            self.epoch = secrets.token_hex(16)
            self.pending.clear()
            self.remembered = False
            try:
                if encoded == '-':
                    return 'off'
                if not isinstance(encoded, str):
                    raise ValueError()
                selected = Path(base64.b64decode(encoded, validate=True).decode())
                if not selected.is_absolute():
                    raise ValueError()
                path = selected if selected.name == '本地资料' else selected/'本地资料'
                if '练习区' in path.parts or '练习区' in path.resolve().parts:
                    raise ValueError()
                with directory(path) as root:
                    if self.current and self.current.exists() and os.path.samestat(os.fstat(root), self.current.stat()):
                        return 'current'
                    stores = {'任务', '经验', '书籍', '投资', '布局', 'review', '内容视频', '创作'}
                    present = stores.intersection(os.listdir(root))
                    if not present:
                        raise ValueError()
                    for name in present:
                        with directory(name, root):
                            pass
                    key = identity(path, root)
                    if expected is not None and expected != key:
                        raise ValueError()
                    if remember:
                        if not self.settings:
                            raise ValueError()
                        self.remember(encoded, key)
                    self.remembered = remember or expected is not None
                    self.key = key
                    self.path = path
                    return self.key
            except (OSError, ValueError):
                return 'error'

    def task(self, data):
        # Serialize revocation, preview consumption and publication. Only the
        # server's copy of a reviewed task can ever reach the writer.
        with self.lock:
            if not self.path or data.get('practice') is not False or data.get('source') != self.key:
                raise ValueError('请先连接正式工作台。')
            now = time.monotonic()
            self.pending = {k:v for k,v in self.pending.items() if v[0] > now}
            preview = data['op'] == 'voiceTaskPreview'
            if preview:
                request = dict(change=data['change'], key=self.key, epoch=self.epoch)
            else:
                item = self.pending.pop(data.get('ticket'), None)
                if not item:
                    raise ValueError('确认已过期或已经使用，请重新查询。')
                request = dict(approved=item[1])
            try:
                with directory(self.path) as fd:
                    if identity(self.path, fd) != self.key:
                        raise ValueError()
                    result = subprocess.run([sys.executable, '-IB', str(Path(__file__).with_name('formal.py')), str(fd)],
                                            pass_fds=(fd,), timeout=8, check=True, stderr=subprocess.DEVNULL,
                                            input=json.dumps(request).encode(), stdout=subprocess.PIPE)
                    response = json.loads(result.stdout)
            except (OSError, ValueError, subprocess.SubprocessError):
                raise ValueError('无法核实任务版本或写入结果，请先在正式工作台检查。') from None
            if 'error' in response:
                raise ValueError(response['error'])
            if not preview:
                return response
            ticket = secrets.token_hex(24)
            task = response['task']
            if len(self.pending) >= 8:
                self.pending.pop(next(iter(self.pending)))
            self.pending[ticket] = (now+120, task)
            return dict(ticket=ticket, before=response['before'], scene=task['scene'], title=task['title'],
                        state=task['state'], text='' if response['before'] else task['text'])

    def cards(self, queries, zone, key):
        """Only the native chooser can grant a connection. A reconnect invalidates old previews."""
        with self.lock:
            path, epoch = self.path, self.epoch
            if not path or zone is not False or key != self.key:
                raise ValueError('正式工作台已断开，请重新连接。')
        try:
            with directory(path) as fd:
                if identity(path, fd) != key:
                    raise ValueError()
                result = subprocess.run([sys.executable, '-IB', str(Path(__file__).with_name('linked.py')), str(fd)],
                                        pass_fds=(fd,), timeout=6, check=True, stderr=subprocess.DEVNULL,
                                        input=json.dumps(queries).encode(), stdout=subprocess.PIPE)
                cards = json.loads(result.stdout)
            with self.lock, directory(path) as current:
                if epoch != self.epoch or key != self.key or identity(path, current) != key:
                    raise ValueError()
            for card in cards:
                card.update(linked=True, revision=fingerprint(key, epoch, card['revision']))
            return cards
        except (OSError, ValueError, subprocess.SubprocessError):
            raise ValueError('无法核对正式工作台，请检查连接、资料版本或目录权限。') from None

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
