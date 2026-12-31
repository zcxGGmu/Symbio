"""Local macOS sentence vectors. Cache only helper and model metadata."""
import base64
from functools import lru_cache
import json
import math
import os
from operator import mul
import platform
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import threading

NAME = 'KnowledgeSimilarity'
LIMIT = 128
GATE = threading.Lock()


@lru_cache(maxsize=1)
def _helper():
    if sys.platform != 'darwin':
        return None
    app = Path(__file__).resolve().parent
    if app.parent.parts[-3:] == ('Contents', 'Resources', 'payload'):
        exe = app.parent.parent.parent/'Helpers'/NAME
        return (exe, None) if exe.is_file() and os.access(exe, os.X_OK) else None
    # Source checkout only. Do not launch the compiler shim on machines with no CLT.
    src = app/(NAME+'.m')
    if not src.is_file():
        return None
    quiet = dict(stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        if subprocess.run(['/usr/bin/xcode-select', '-p'], timeout=3, **quiet).returncode:
            return None
        tmp = tempfile.TemporaryDirectory(prefix='symbio-vector-')
        exe = Path(tmp.name)/NAME
        cmd = ['/usr/bin/clang', '-Os', '-fobjc-arc', '-mmacosx-version-min=11.0',
               '-fmodules-cache-path='+tmp.name+'/cache', '-framework', 'Foundation',
               '-framework', 'NaturalLanguage', str(src), '-o', str(exe)]
        if subprocess.run(cmd, timeout=25, env=dict(os.environ, TMPDIR=tmp.name), **quiet).returncode:
            tmp.cleanup()
            return None
        return exe, tmp  # Keep its private directory alive for this Python process.
    except (OSError, subprocess.SubprocessError):
        return None


def _request(payload, maximum=8192):
    try:
        with GATE:
            helper = _helper()
        if not helper:
            return None
        raw = json.dumps(payload, ensure_ascii=False).encode()
        p = subprocess.run([str(helper[0])], input=raw, stdout=subprocess.PIPE,
                           stderr=subprocess.DEVNULL, timeout=10)
        if not p.returncode and len(p.stdout) <= maximum:
            return json.loads(p.stdout)
    except (OSError, ValueError, OverflowError, RecursionError, subprocess.SubprocessError):
        pass
    return None


def similarities(query, snippets):
    """One cosine or None per snippet. Only the first 128 inputs are considered."""
    scores = [None] * len(snippets)
    if not isinstance(query, str) or not query.strip() or not snippets:
        return scores
    parts = [s[:400].strip() if isinstance(s, str) else '' for s in snippets[:LIMIT]]
    if not any(parts):
        return scores
    result = _request(dict(query=query[:400].strip(), snippets=parts))
    if isinstance(result, list) and len(result) == len(parts):
        for i, value in enumerate(result):
            if type(value) in (float, int) and -1 <= value <= 1:
                scores[i] = float(value)
    return scores


# Bump the format tag when changing language routing, preprocessing or packing.
_FORMAT = b'NLS1'
_HEADER = struct.Struct('<4s8sII')  # Apple sentence model, language, revision, float count
_LANGS = {'zh-Hans': b'zh-Hans\0', 'en': b'en\0\0\0\0\0\0'}
_MAX_DIM = 4096


@lru_cache(maxsize=1)
def model_key():
    """Stable across launches for the same OS, encoder and available sentence models."""
    result = _request(dict(op='models'))
    system = platform.mac_ver()[0] if sys.platform == 'darwin' else sys.platform
    key = _FORMAT.decode() + ':' + system
    if not isinstance(result, list) or len(result) != len(_LANGS):
        return key + ':unavailable'
    for lang, item in zip(_LANGS, result):
        if (not isinstance(item, list) or len(item) != 3 or item[0] != lang
                or any(type(n) is not int or not 0 <= n <= 0xffffffff for n in item[1:])):
            return key + ':unavailable'
        key += ':%s-%d-%d' % (lang, item[1], item[2])
    return key


def _values(vector):
    """Reject invalid lengths and non-unit vectors, including zero, NaN and infinity."""
    if not isinstance(vector, bytes) or len(vector) < _HEADER.size:
        return None
    tag, language, revision, n = _HEADER.unpack_from(vector)
    if (tag != _FORMAT or language not in _LANGS.values() or not revision or not 0 < n <= _MAX_DIM
            or len(vector) != _HEADER.size + n*4):
        return None
    values = struct.unpack_from('<%df' % n, vector, _HEADER.size)
    norm = sum(map(mul, values, values))
    if not abs(norm - 1) <= 1e-5:
        return None
    return values, norm


def _pack(item):
    if not isinstance(item, list) or len(item) != 3:
        return None
    lang, revision, payload = item
    if (not isinstance(lang, str) or lang not in _LANGS or type(revision) is not int
            or not 0 < revision <= 0xffffffff or not isinstance(payload, str)):
        return None
    try:
        raw = base64.b64decode(payload, validate=True)
    except ValueError:
        return None
    vector = _HEADER.pack(_FORMAT, _LANGS[lang], revision, len(raw)//4) + raw
    return vector if _values(vector) else None


def encode(texts):
    """Return one packed vector or None per input, in order, across bounded native batches."""
    vectors = []
    pending = []

    def flush():
        result = _request(dict(op='encode', snippets=[s for _, s in pending]), len(pending)*24000)
        if isinstance(result, list) and len(result) == len(pending):
            for (index, _), item in zip(pending, result):
                vectors[index] = _pack(item)
        pending.clear()

    for i, text in enumerate(texts):
        vectors.append(None)
        if not isinstance(text, str):
            continue
        part = text[:400].strip()
        if not part:
            continue
        try:
            part.encode('utf-8')
        except UnicodeEncodeError:
            continue
        pending.append((i, part))
        if len(pending) == LIMIT:
            flush()
    if pending:
        flush()
    return vectors


def cosine(a, b):
    """Compare normalized vectors from the same language, model and revision only."""
    if not isinstance(a, bytes) or not isinstance(b, bytes) or a[:_HEADER.size] != b[:_HEADER.size]:
        return None
    x, y = _values(a), _values(b)
    if not x or not y:
        return None
    score = sum(map(mul, x[0], y[0])) / math.sqrt(x[1] * y[1])
    return max(-1.0, min(1.0, score))
