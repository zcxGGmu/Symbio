"""Explicit UI regression. Run with Node + Playwright and optional CHROMIUM_PATH."""
import argparse
from contextlib import nullcontext
import os
from pathlib import Path
import subprocess
import tempfile
import threading
from unittest.mock import patch

import desk
import native_host
import server


def offline_research(request,cancel):
    row=dict(title='海岸潮位观测（离线演练）',url='https://example.org/coast',date='2026-12-29',host='example.org')
    if request['op']=='voiceSearch':
        return dict(rows=[row],source='离线检索',checked='2027-01-01')
    assert request['url']==row['url']
    return dict(row,summary='海岸潮位观测需要核对时间与地点。',checked='2027-01-01')


def run(preview=False, smoke=False, *, handler=server.Local, client=None, scene_reads=False):
    original = desk.action
    extra = {'makerProfileGet', 'reviewList', 'bookOpen', 'aiPanelOpen', 'investStore'} if scene_reads else set()
    if client and client.name in ('test_firefly_brief.cjs', 'test_helix.cjs', 'test_center.cjs'):
        extra.add('teamList')
    tools = client and client.name=='test_firefly_tools.cjs'
    if client and client.name in ('test_helix.cjs','test_center.cjs'):
        extra.add('toolCatalog')
    if tools:
        extra.update({'toolPreview','toolRun','toolSource','toolCatalog','toolCancel'})
    if tools or client and client.name == 'test_firefly_team.cjs':
        extra.update({'teamRoutePlan','teamRouteCreate','teamRouteRun','teamRouteHistory','teamRouteDecision'})
        extra.update({'teamRouteLink','teamRouteInspect','hubProjectIndex','hubProjectOpen','hubProjectClose',
                      'hubProjectList','hubEditPreview','hubEditCommit','hubPlanCurrent','hubPlanCancel','hubPlanPreview','hubChanges'})
        extra.update({'teamPlan', 'teamCreate', 'teamOpen', 'teamList', 'teamRevise', 'teamStep', 'teamControl',
                      'knowledgeAdd', 'aiPanelOpen', 'teamPause', 'teamModels', 'teamPreview', 'teamExport'})
    if client and client.name == 'test_firefly_brief.cjs':
        extra.update({'acceptedToday', 'bookThoughtsToday'})
        extra.update({'hubProjectOpen', 'hubProjectClose', 'hubProjectList', 'hubPlanPreview',
                      'hubPlanCurrent', 'hubPlanCommit', 'hubPlanCancel'})
        extra.update({'aiPanelOpen', 'bookThoughts', 'bookImportPreview', 'bookImport', 'bookOpen',
                      'bookMarkSave', 'reviewSave', 'knowledgeAdd', 'knowledgeList', 'reviewList', 'knowledgeVerifySource'})
    if client and client.name == 'test_firefly_memory.cjs':
        extra.update({'history', 'version', 'aiPanelOpen', 'hubProjectOpen', 'hubProjectClose',
                      'hubChanges', 'hubProjectList'})
    if scene_reads and client and client.name == 'test_center.cjs':
        extra.update({'bookLibrary', 'bookThoughts', 'bookImportPreview', 'bookImport', 'bookProgressSave',
                      'bookMarkSave', 'reviewSave', 'knowledgeAdd', 'knowledgeList', 'knowledgeEnter',
                      'knowledgeRead', 'knowledgeStatus', 'knowledgeTaskList', 'knowledgePlanList',
                      'knowledgePoll', 'knowledgeFollowupList', 'hubProjectOpen', 'hubChanges',
                      'hubProjectClose', 'hubProjectList'})

    def limited_action(data):
        if client and client.name == 'test_firefly_team.cjs' and data.get('op') == 'teamList':
            return original(data)
        if data.get('op') in ('state', 'hubAttention','teamRouteAlerts') or (data.get('practice') is True and data.get('op') in {
                'save', 'observationList', 'propose', 'decide', 'boardOpen', 'boardSave'} | extra):
            return original(data)
        raise ValueError('当前为临时练习，只开放观察、任务和候选流程。')

    with tempfile.TemporaryDirectory() as tmp, patch.object(desk, 'DATA', Path(tmp)/'records'), \
            patch.object(desk.engine, 'STORAGE', Path(tmp)), patch.dict(os.environ, CODEX_HOME=tmp, SYMBIO_HUB_MODE='full'), \
            patch.object(desk.engine, 'status', return_value=dict(configured=False, error='离线测试')), \
            patch.object(native_host, 'heartbeat', return_value=dict(online=True)), \
            patch.object(native_host, 'open_frame', side_effect=ValueError('练习区不连接外部服务。')), \
            (patch('voice.research.run',side_effect=offline_research) if tools else nullcontext()), \
            patch('knowledge_assets.schedule'), patch.object(desk, 'action', limited_action), \
            server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as http:
        worker = threading.Thread(target=http.serve_forever, daemon=True)
        worker.start()
        try:
            mode = 'preview' if preview else 'smoke' if smoke else 'test'
            subprocess.run(['node', client or Path(__file__).with_suffix('.cjs'), str(http.server_port), mode],
                           check=True, timeout=None if preview else 90)
        finally:
            http.shutdown()
            worker.join()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--preview', action='store_true', help='Open an isolated interactive practice window')
    mode.add_argument('--smoke', action='store_true', help='Check preview with real timers, then close')
    mode.add_argument('--tools', dest='client', action='store_const', const=Path(__file__).with_name('test_firefly_tools.cjs'))
    mode.add_argument('--team', dest='client', action='store_const', const=Path(__file__).with_name('test_firefly_team.cjs'))
    mode.add_argument('--brief', dest='client', action='store_const', const=Path(__file__).with_name('test_firefly_brief.cjs'))
    mode.add_argument('--memory', dest='client', action='store_const', const=Path(__file__).with_name('test_firefly_memory.cjs'))
    args = parser.parse_args()
    if args.client and args.client.name == 'test_firefly_brief.cjs':
        from hub import plans
        noon = plans.clock().replace(hour=12, minute=0)
        with patch.object(plans, 'clock', return_value=noon):
            run(**vars(args))
    else:
        run(**vars(args))
