"""Real desktop workbench with a disposable practice vault and no external services."""
import os
from pathlib import Path
import subprocess
import tempfile
import threading
from unittest.mock import patch

import desk
import native_host
import server


def run():
    original = desk.action
    allowed = {'state', 'observationList', 'reviewList', 'boardOpen', 'aiPanelOpen',
               'knowledgeAdd', 'knowledgeList', 'knowledgeEnter', 'knowledgeRead', 'knowledgeStatus',
               'knowledgeTaskList', 'knowledgePlanList', 'knowledgeFollowupList', 'knowledgePoll',
               'knowledgeBrief', 'knowledgeUpdate', 'knowledgeRadar', 'knowledgeDecisionList',
               'bookThoughts', 'bookImportPreview', 'bookImport', 'bookMarkSave', 'bookLibrary',
               'bookOpen', 'bookLocate', 'reviewSave', 'save'}

    def practice(data):
        if data['op'] in allowed and (data['op'] in ('state', 'observationList') or data['practice'] is True):
            return original(data)
        raise ValueError('仅开放临时练习资料。')

    with tempfile.TemporaryDirectory() as tmp, patch.object(desk, 'DATA', Path(tmp)/'records'), \
            patch.object(desk.engine, 'STORAGE', Path(tmp)), patch.dict(os.environ, CODEX_HOME=tmp, SYMBIO_HUB_MODE='off'), \
            patch.object(desk.engine, 'status', return_value=dict(configured=False, error='离线测试')), \
            patch.object(native_host, 'heartbeat', return_value=dict(online=True)), \
            patch.object(native_host, 'open_frame', side_effect=ValueError('不连接外部服务。')), \
            patch('knowledge_assets.schedule'), patch.object(desk, 'action', practice), \
            server.ThreadingHTTPServer(('127.0.0.1', 0), server.Local) as http:
        worker = threading.Thread(target=http.serve_forever, daemon=True)
        worker.start()
        try:
            subprocess.run(['node', Path(__file__).with_suffix('.cjs'), str(http.server_port)],
                           check=True, timeout=105)
        finally:
            http.shutdown()
            worker.join()


if __name__ == '__main__':
    run()
