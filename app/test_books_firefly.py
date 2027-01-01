"""Run the desktop reader with an empty isolated library and local-only fixtures."""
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


def map_reply(route, prompt):
    payload = json.loads(prompt.splitlines()[-1])
    passages = payload['passages']
    assert ('补记观测' in prompt) == (len(passages) == 1)
    nodes = [dict(id='n'+str(i), kind='observation', text=title,
                  detail=p['text'], ask='如何核实观察条件？',
                  refs=[dict(source=p['source'], quote=p['text'][:8])])
             for i, (title, p) in enumerate(zip(['水位的变化', '记录的条件', '周期与风向'], passages), 1)]
    edges = [{'from':'n1', 'to':n['id'], 'kind':'contrast'} for n in nodes[1:]]
    return json.dumps(dict(schema=1, view='map', nodes=nodes, edges=edges, missing=[]))


def run():
    original = desk.action
    allowed = {'state', 'observationList', 'boardOpen', 'bookLibrary', 'bookImportPreview',
               'bookImport', 'bookOpen', 'bookMarkSave', 'bookProgressSave', 'bookArchive',
               'reviewList', 'knowledgeList', 'bookThoughts', 'bookGuidePreview', 'bookGuideGenerate',
               'bookLocate', 'bookRecordSave', 'bookOutcomes', 'bookOutcomeOpen',
               'bookOutcomeSave', 'bookRecallOpen', 'bookRecordOpen',
               'bookDispatches', 'bookDispatchOpen', 'bookLetterPreview', 'knowledgeAdd',
               'bookEpubExample', 'bookEpubClues', 'bookSearch'}

    def practice(data):
        if data['op'] in allowed and (data['op'] in ('state', 'observationList') or data['practice'] is True):
            return original(data)
        raise ValueError('仅开放临时练习书库。')

    with tempfile.TemporaryDirectory() as tmp, patch.object(desk, 'DATA', Path(tmp)/'records'), \
            patch.object(desk.engine, 'STORAGE', Path(tmp)), patch.dict(os.environ, CODEX_HOME=tmp, SYMBIO_HUB_MODE='off'), \
            mock_text('') as model, \
            patch.object(native_host, 'heartbeat', return_value=dict(online=True)), \
            patch.object(native_host, 'open_frame', side_effect=ValueError('不连接外部服务。')), \
            patch('knowledge_assets.schedule'), patch.object(desk, 'action', practice), \
            server.ThreadingHTTPServer(('127.0.0.1', 0), server.Local) as http:
        model.side_effect = map_reply
        worker = threading.Thread(target=http.serve_forever, daemon=True)
        worker.start()
        try:
            subprocess.run(['node', Path(__file__).with_suffix('.cjs'), str(http.server_port)],
                           check=True, timeout=90)
            assert model.call_count == 2
        finally:
            http.shutdown()
            worker.join()


if __name__ == '__main__':
    run()
