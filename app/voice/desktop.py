"""Opt-in desktop flavor. Keep this store separate from both installed and source workbenches."""
import os
from pathlib import Path
import secrets
import sys
import tempfile
import threading

APP = Path(__file__).resolve().parents[1]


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
        import server
        server.ASSETS.update({
            '/voice-a.js': ('voice/workbench.js', 'application/javascript'),
            '/voice-a.css': ('voice/workbench.css', 'text/css'),
        })
        try:
            http = server.ThreadingHTTPServer(('127.0.0.1', 18764), server.Local)
        except OSError:
            sys.exit(48)
        http.daemon_threads = False
        http.desktop_key = secrets.token_hex(32)
        # The parent owns this process. The preview must not start another set of schedules.
        with http:
            threading.Thread(target=server.supervise, args=(http,sys.stdin,sys.stdout), daemon=True).start()
            http.serve_forever(poll_interval=.15)


if __name__ == '__main__':
    main()
