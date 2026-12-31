"""Optional local macOS sentence similarities. No text, vectors or results are cached."""
from functools import lru_cache
import json
import math
import os
from pathlib import Path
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


def similarities(query, snippets):
    """One cosine or None per snippet. Only the first 128 inputs are considered."""
    scores = [None] * len(snippets)
    if not isinstance(query, str) or not query.strip() or not snippets:
        return scores
    parts = [s[:400].strip() if isinstance(s, str) else '' for s in snippets[:LIMIT]]
    if not any(parts):
        return scores
    try:
        with GATE:
            helper = _helper()
        if not helper:
            return scores
        raw = json.dumps(dict(query=query[:400].strip(), snippets=parts), ensure_ascii=False).encode()
        p = subprocess.run([str(helper[0])], input=raw, stdout=subprocess.PIPE,
                           stderr=subprocess.DEVNULL, timeout=10)
        if p.returncode or len(p.stdout) > 8192:
            return scores
        result = json.loads(p.stdout)
        if isinstance(result, list) and len(result) == len(parts):
            for i, value in enumerate(result):
                if type(value) in (float, int) and math.isfinite(value) and -1 <= value <= 1:
                    scores[i] = float(value)
    except (OSError, ValueError, OverflowError, subprocess.SubprocessError):
        pass
    return scores
