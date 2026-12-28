"""The only persistent representation of a personal book is one authenticated envelope."""
import base64
import ctypes
import hashlib
import json
import secrets
import sys
import threading
import time

import desk
from desk import check
from invest_store import encoded

ID = 'private-portfolio-v1'
TTL = 300
ERROR = '无法解锁，请核对口令、资料区与备份完整性。'
LIMIT = 16_000_000
_sessions = {}
_drafts = {}  # Only sealed review edits survive a lock. Never serialize or back them up.
_guard = threading.RLock()


def aes(key, nonce, aad, data, tag=None):
    """One-shot AES-256-GCM. Never expose decrypted bytes before authentication."""
    check(len(key)==32 and len(nonce)==12 and (tag is None or len(tag)==16), ERROR)
    if sys.platform != 'darwin':
        try:
            from cryptography.hazmat.primitives.ciphers.aead import AESGCM
            from cryptography.exceptions import InvalidTag
        except ImportError:
            raise ValueError('当前系统缺少 AES-GCM，已停用个人账本。') from None
        if tag is None:
            sealed = AESGCM(key).encrypt(nonce, data, aad)
            return sealed[:-16], sealed[-16:]
        try:
            return AESGCM(key).decrypt(nonce, data+tag, aad)
        except InvalidTag:
            raise ValueError(ERROR) from None
    try:
        lib = ctypes.CDLL('/usr/lib/libSystem.B.dylib')
        call = lib.CCCryptorGCMOneshotEncrypt if tag is None else lib.CCCryptorGCMOneshotDecrypt
    except (AttributeError, OSError):
        raise ValueError('当前系统缺少 AES-GCM，已停用个人账本。') from None
    ptr, size = ctypes.c_void_p, ctypes.c_size_t
    call.argtypes = [ctypes.c_uint32]+[ptr, size]*4+[ptr, ptr, size]
    call.restype = ctypes.c_int32
    out = ctypes.create_string_buffer(len(data))
    mac = ctypes.create_string_buffer(16) if tag is None else tag
    check(call(0, key, len(key), nonce, len(nonce), aad, len(aad), data, len(data), out, mac, 16)==0, ERROR)
    return (out.raw, mac.raw) if tag is None else out.raw


def read(db):
    rows = db.execute("SELECT * FROM notes WHERE kind='ledger' OR id=?", (ID,)).fetchall()
    if not rows:
        return None
    row = rows[0]
    check(len(rows)==1 and row['id']==ID and row['kind']=='ledger' and row['code'] is None
          and row['asof']==row['created']=='', ERROR)
    try:
        env = json.loads(row['payload'])
        check(set(env)=={'v','salt','sealed'} and env['v']==1, ERROR)
        salt, sealed = (base64.b64decode(env[k], validate=True) for k in ('salt','sealed'))
        check(len(salt)==16 and 28<len(sealed)<=LIMIT+28, ERROR)
        return salt, sealed
    except (TypeError, ValueError, KeyError):
        raise ValueError(ERROR) from None


def derive(password, salt):
    check(isinstance(password,str) and 12<=len(password.strip())<=128 and len(password)<=128,
          '请使用 12 至 128 位独立长口令。')
    return hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 600000, 32)


def context(practice):
    return ID.encode()+(b'/practice' if practice else b'/personal')


def save(db, practice, key, salt, book):
    raw = encoded(book)
    check(len(raw)<=LIMIT, '账本已达容量上限，未写入。')
    nonce = secrets.token_bytes(12)
    data, tag = aes(key, nonce, context(practice), raw)
    env = dict(v=1, salt=base64.b64encode(salt).decode(),
               sealed=base64.b64encode(nonce+data+tag).decode())
    db.execute("""INSERT INTO notes VALUES (?,NULL,'','','ledger',?)
                  ON CONFLICT(id) DO UPDATE SET payload=excluded.payload""", (ID, json.dumps(env)))


def load(practice, key, envelope):
    _, blob = envelope
    return json.loads(aes(key, blob[:12], context(practice), blob[12:-16], blob[-16:]))


def expire(root, token):
    with _guard:
        if _sessions.get(root, {}).get('token')==token:
            del _sessions[root]


def _draft_scope(active, practice, unit, start):
    binding = context(practice) + b'/opinion/' + active['salt'] + encoded([unit, start])
    return desk.root(), binding


def lock(token, practice, draft=None):
    with _guard:
        try:
            if draft is None:
                return
            active = session(token)
            check(isinstance(draft, dict), '无法暂存复盘意见。')
            unit, start, text = (draft.get(k) for k in ('unit', 'start', 'text'))
            check(unit in ('week','month','year') and isinstance(start,str) and len(start)==10
                  and isinstance(text,str) and len(text)<=800, '无法暂存复盘意见。')
            scope = _draft_scope(active, practice, unit, start)
            nonce = secrets.token_bytes(12)
            _drafts[scope] = (nonce, *aes(active['key'], nonce, scope[1], encoded(text)))
        finally:
            expire(desk.root(), token)


def opinion_draft(d, period, discard=False):
    with _guard:
        active = session(d['token'])
        scope = _draft_scope(active, d['practice'], period['unit'], period['start'])
        if discard:
            _drafts.pop(scope, None)
        if scope in _drafts:
            nonce, data, tag = _drafts[scope]
            return json.loads(aes(active['key'], nonce, scope[1], data, tag))


def start(key, salt):
    root, token = desk.root(), secrets.token_urlsafe(32)
    with _guard:
        _sessions[root] = dict(token=token, key=key, salt=salt, until=time.monotonic()+TTL)
        timer = threading.Timer(TTL, expire, (root, token))
        timer.daemon = True
        timer.start()
    return token


def session(token):
    with _guard:
        active = _sessions.get(desk.root())
        check(active and active['token']==token and active['until']>time.monotonic(),
              '账本已锁定，请重新解锁。')
        return active
