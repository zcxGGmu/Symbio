"""Real desktop workbench with a disposable practice vault and no external services."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
from unittest.mock import patch

import desk
import native_host
import server
from ai_mock import mock_text


def run():
    original = desk.action
    allowed = {'state', 'observationList', 'reviewList', 'boardOpen', 'aiPanelOpen',
               'knowledgeAdd', 'knowledgeList', 'knowledgeEnter', 'knowledgeRead', 'knowledgeStatus',
               'knowledgeTaskList', 'knowledgePlanList', 'knowledgeFollowupList', 'knowledgePoll',
               'knowledgeBrief', 'knowledgeUpdate', 'knowledgeRadar', 'knowledgeDecisionList',
               'bookThoughts', 'bookImportPreview', 'bookImport', 'bookMarkSave', 'bookLibrary',
               'bookOpen', 'bookLocate', 'reviewSave', 'save',
               'knowledgeSemantic', 'knowledgeSemanticVerify', 'knowledgeSemanticProgress',
               'knowledgePreview', 'knowledgeStudy', 'knowledgeOutcomePreview',
               'knowledgeOutcomeSave', 'knowledgeOutcomeDiscard', 'knowledgePlanSave'}
    reply = dict(claims=[dict(index=1, quote='鸟群集中在潮间带觅食', claim='低潮期觅食', limit='仅覆盖一周'),
                         dict(index=2, quote='鸟群逐渐往石滩移动', claim='涨潮时迁移', limit='缺少对照点')],
                 inference='潮位可能影响觅食窗口。', counter='日照也可能改变鸟群活动。', test='固定时间重复观察。')

    def practice(data):
        if data['op'] in allowed and (data['op'] in ('state', 'observationList') or data['practice'] is True):
            return original(data)
        raise ValueError('仅开放临时练习资料。')

    with tempfile.TemporaryDirectory() as tmp, patch.object(desk, 'DATA', Path(tmp)/'records'), \
            patch.object(desk.engine, 'STORAGE', Path(tmp)), patch.dict(os.environ, CODEX_HOME=tmp, SYMBIO_HUB_MODE='off'), \
            mock_text(json.dumps(reply, ensure_ascii=False)) as model, \
            patch('knowledge_vectors.model_key', return_value='offline'), \
            patch('knowledge_vectors.cosine', return_value=None), \
            patch('knowledge_vectors.encode', side_effect=lambda rows: [s.encode() for s in rows]), \
            patch.object(native_host, 'heartbeat', return_value=dict(online=True)), \
            patch.object(native_host, 'open_frame', side_effect=ValueError('不连接外部服务。')), \
            patch('knowledge_assets.schedule'), patch.object(desk, 'action', practice), \
            server.ThreadingHTTPServer(('127.0.0.1', 0), server.Local) as http:
        worker = threading.Thread(target=http.serve_forever, daemon=True)
        worker.start()
        try:
            subprocess.run(['node', Path(__file__).with_suffix('.cjs'), str(http.server_port)],
                           check=True, timeout=105)
            assert model.call_count == 1
        finally:
            http.shutdown()
            worker.join()


if __name__ == '__main__':
    run()
