"""Explicit isolated desktop scenarios. Run as a script with Node, Playwright and optional CHROMIUM_PATH."""
import os
from pathlib import Path
import subprocess
import tempfile
import threading
from unittest.mock import patch

import desk
import native_host
import server
from ai_providers import dsh
from test_home import offline_catalog


def run():
    with tempfile.TemporaryDirectory() as tmp, patch.object(desk,'DATA',Path(tmp)/'records'), \
         patch.object(desk.engine,'STORAGE',Path(tmp)), patch.dict(os.environ,CODEX_HOME=tmp), \
         patch.object(desk.engine,'status',return_value=dict(configured=False,error='离线练习')), \
         patch.object(native_host,'heartbeat',return_value=dict(online=True)), \
         patch.object(native_host,'open_frame',side_effect=ValueError('离线练习')), \
         patch.object(dsh,'catalog',offline_catalog), patch('knowledge_feeds.start'), \
         patch('knowledge_assets.schedule'), patch('news_sources.download',side_effect=AssertionError('offline')), \
         patch.object(desk.engine,'generate',side_effect=AssertionError('offline')), \
         server.ThreadingHTTPServer(('127.0.0.1',0),server.Local) as http:
        worker=threading.Thread(target=http.serve_forever,daemon=True)
        worker.start()
        try:
            subprocess.run(['node',Path(__file__).with_suffix('.js'),str(http.server_port)],check=True,timeout=120)
        finally:
            http.shutdown()
            worker.join()


if __name__=='__main__':
    run()
