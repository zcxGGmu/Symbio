"""Shared voice tools, plus the isolated launcher used by source and QA builds."""
import os
from pathlib import Path
import secrets
import sys
import tempfile
import threading

APP = Path(__file__).resolve().parents[1]
FIREFLY_ASSETS = {
    '/voice/helix.png': ('voice/helix.png', 'image/png'),
    '/voice/firefly.bin': ('voice/firefly.bin', 'application/octet-stream'),
}


def configure(server, http, storage):
    import firefly_native
    firefly_native.MODE='qa' if (APP/'voice'/'synthetic').is_file() else 'desktop'
    server.ASSETS.update({
        **FIREFLY_ASSETS,
        '/voice-a.js': ('voice/workbench.js', 'application/javascript'),
        '/voice-a.css': ('voice/workbench.css', 'text/css'),
    })
    from voice.source import Source
    from voice.tools import Tools
    http.voice_source = Source(storage/'voice-library.json', current=storage/'本地资料')
    http.voice_tools = Tools(http.voice_source)


def commands(http, lines):
    for line in lines:
        if line.startswith('TOOL_RESULT '):
            import firefly_native
            firefly_native.reply(line)
        elif line.startswith(('SOURCE ', 'SOURCE_SAVE ')):
            remember = line.startswith('SOURCE_SAVE ')
            status = http.voice_source.select(line.split(' ', 1)[1].strip(), remember)
            if remember and status == http.voice_source.key:
                status = 'saved-' + status
            print('SOURCE '+status, flush=True)
        else:
            yield line


def main():
    if sys.argv[1:] != ['--desktop'] or sys.stdin.isatty() or sys.stdout.isatty():
        raise SystemExit('请打开共生语音工作台。')
    os.umask(0o077)
    sys.path.insert(0, str(APP))
    import engine
    qa = (APP/'voice'/'synthetic').is_file()
    with tempfile.TemporaryDirectory(prefix='symbio-workbench-') as temp:
        engine.STORAGE = Path(temp) if qa else Path.home()/'Library/Application Support/Symbio Voice A'
        engine.STORAGE.mkdir(mode=0o700, parents=True, exist_ok=True)
        if qa:
            engine.status = lambda: dict(configured=False, error='离线验证')
            os.environ['CODEX_HOME'] = temp
            engine.dsh_route.DESKTOP = Path(temp)
        import server
        try:
            http = server.ThreadingHTTPServer(('127.0.0.1', 18765 if qa else 18764), server.Local)
        except OSError:
            sys.exit(48)
        configure(server, http, engine.STORAGE)
        http.daemon_threads = False
        http.desktop_key = secrets.token_hex(32)
        # The parent owns this process. The preview must not start another set of schedules.
        with http:
            threading.Thread(target=server.supervise, args=(http,commands(http, sys.stdin),sys.stdout), daemon=True).start()
            http.serve_forever(poll_interval=.15)


if __name__ == '__main__':
    main()
