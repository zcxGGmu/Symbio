"""Explicit macOS loopback test for the native export path, no application or credentials."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import tempfile
import threading
import time


class Local(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        self.server.calls.append(self.path)
        assert not any(self.headers.get(h) for h in ('Authorization', 'Cookie', 'X-Symbio-Desktop', 'Referer'))
        code = {'/expired.zip': 404, '/redirect.zip': 302}.get(self.path, 200)
        self.send_response(code)
        if code == 302:
            self.send_header('Location', '/unexpected.zip')
        mime = {'srt': 'application/x-subrip', 'mp4': 'video/mp4', 'jpg': 'image/jpeg', 'zip': 'application/zip'}
        self.send_header('Content-Type', 'application/json' if self.path == '/mismatch.zip' else mime[self.path.split('.')[-1]])
        self.send_header('Content-Length', str(1024*1024))
        self.end_headers()
        try:
            for _ in range(1 if self.path == '/truncated.zip' else 32):
                self.wfile.write(bytes(range(256))*128)
                if self.path == '/cancel.zip':
                    time.sleep(.05)
        except (ConnectionError, BrokenPipeError):
            pass


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(('127.0.0.1', 0), Local) as http:
        exe = Path(tmp)/'video'
        subprocess.run(['/usr/bin/clang', '-fobjc-arc', '-framework', 'Cocoa', '-framework', 'WebKit',
                        '-mmacosx-version-min=13.0', '-Werror', Path(__file__).with_suffix('.m'), '-o', exe], check=True)
        http.calls = []
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        try:
            subprocess.run([exe, str(http.server_port), tmp], env={'HOME': tmp, 'TMPDIR': tmp},
                           timeout=25, check=True)
            assert len(http.calls) == 9 and '/unexpected.zip' not in http.calls
        finally:
            http.shutdown()
            thread.join()
