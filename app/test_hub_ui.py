"""Explicit browser check. Run with Node + Playwright and optional CHROMIUM_PATH."""
import os
from pathlib import Path
import subprocess
import threading
from unittest.mock import patch

import desk
import native_host
import server
from hub import api, edits, store
from test_hub_backup import fixture, REQUEST, INTENT
import test_books_dispatch
from test_hub_baseline import Sandbox
from voice import pack
from voice.test_ui import VoiceTest


class Installed(VoiceTest):
    def do_GET(self):
        if self.path == '/voice-a.js':
            return self.send(pack.script(installed=True), 'application/javascript')
        super().do_GET()


def exercise(mode, handler):
    class Practice(test_books_dispatch.Dispatch):
        def call(self, op, **values):
            self.practice = True
            return super().call(op, **values)

    case = Sandbox()
    book = Practice()
    original = desk.action
    allowed = {'state', 'observationList', 'boardOpen', 'hubProjectIndex', 'hubProjectInspect', *api.FIELDS, *edits.FIELDS}

    def limited(data):
        if data['op'] in allowed or (data['op'] in ('transition', 'bookLetterWithdraw', 'deliver',
                                                   'reviewList', 'reviewSave') and data['practice'] is True):
            return original(data)
        raise ValueError('只允许临时进度演练。')

    try:
        case.setUp()
        book.setUp()
        book.send(to='media')
        desk.action(dict(op='knowledgeAdd', scene='review', practice=True,
                         title='合成资料卡', body='不进入项目的原文'))
        for scene in desk.SCENES:
            case.task(scene, practice=True)
        for i in range(12):
            case.task('video', title=f'剪辑 <练习> {i}', practice=True)
        level = mode if mode in ('off', 'readonly') else 'full'
        if level == 'readonly':
            store.save(desk.DATA, fixture(), REQUEST, INTENT)
        with patch.object(desk.engine, 'STORAGE', book.root), \
                patch.dict(os.environ, CODEX_HOME=str(book.root), SYMBIO_HUB_MODE=level), \
                patch.object(desk.engine, 'status', return_value=dict(configured=False, error='离线测试')), \
                patch.object(native_host, 'heartbeat', return_value=dict(online=True)), \
                patch.object(native_host, 'open_frame', side_effect=ValueError('练习区不连接外部服务。')), \
                patch.object(desk, 'action', limited), patch.object(api, 'SCOPES', {}), \
                server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as http:
            worker = threading.Thread(target=http.serve_forever, daemon=True)
            worker.start()
            try:
                subprocess.run(['node', Path(__file__).with_suffix('.cjs'), str(http.server_port), mode],
                               check=True, timeout=90)
            finally:
                http.shutdown()
                worker.join()
            case.assertEqual(api.SCOPES, {})
    finally:
        book.doCleanups()
        case.doCleanups()


if __name__ == '__main__':
    for mode, handler in [('off', Installed), ('readonly', Installed), ('home', server.Local),
                          ('voice', VoiceTest), ('installed', Installed)]:
        exercise(mode, handler)
