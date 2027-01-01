"""Exercise the real observation service, with a deterministic stand-in for device events."""
from pathlib import Path
from unittest.mock import patch
import sys
import json

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import server
import base64
import engine
import invest_store
import desk
import tempfile
from voice.test_source import pair, Source
import test_observation_ui
from voice import desktop, pack
from voice.tools import Tools


class LocalCards(Tools):
    def handle(self, data):
        if data['op'] in ('voiceProgress','voiceCancel'):
            return super().handle(data)
        if data['op'] in ('voiceStudyPreview','voiceStudyRun') and data.get('source'):
            def generate(prompt, **kwargs):
                info = json.loads(prompt)
                if not info['已读']:
                    return '{"read":"W1"}'
                return json.dumps(dict(conclusion='公开资料提到试产，知识库只记录了建设计划，量产时间仍待确认。',
                                       questions=['试产日期是否有公告？','实际产能是多少？','订单何时交付？'],
                                       sources=['W1','K1']))
            hit = dict(title='合成产业试产进度', host='example.org', date='2026-12-28', url='https://example.org/news')
            with patch.object(engine, 'preview', return_value=dict(runtime={}, ticket='fixture', voiceScope='scope',
                              instructions='在范围内选择公开原文。')), patch.object(engine, 'generate', side_effect=generate), \
                 patch('voice.research.run', side_effect=[dict(rows=[hit], checked='2026-12-30'),
                       dict(hit, summary='模拟资料显示，新生产线进入了试产阶段。')]):
                return super().handle(data)
        if data['op'] not in ('voiceWorkspace', 'voicePlan', 'voiceIdeas', 'voiceTaskPreview', 'voiceTaskSave') or not (data.get('practice') is True or data.get('source')):
            raise ValueError('仅可查询练习区。')
        return super().handle(data)


class VoiceTest(server.Local):
    def do_GET(self):
        if self.path == '/exercise-link':
            self.server.voice_source=self.fixture
            return self.send(dict(key=self.fixture.key))
        if self.path == '/voice-a.js':
            return self.send(pack.script(), 'application/javascript')
        if self.path == '/voice-a.css':
            return self.send((HERE/'workbench.css').read_text(), 'text/css')
        return super().do_GET()

    def send(self, data, kind='application/json', code=200, nonce=None):
        if self.path == '/' and kind == 'text/html':
            data = pack.page(data)
        return super().send(data,kind,code,nonce)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)/'本地资料'
        pair(root)
        with patch.object(desk, 'DATA', root):
            for scene, title in [('invest', '核对行业研究依据'), ('video', '完成海岸旁白'), ('read', '整理读书笔记')]:
                desk.action(dict(op='save', scene=scene, title=title, state='进行中',
                                 step=desk.SCENES[scene]['steps'][0], fields=['演示原稿', '', '', ''],
                                 due='2026-01-01' if scene=='video' else ''))
            desk.action(dict(op='knowledgeAdd', scene='review', title='合成产业建设记录', body='生产线仍在建设阶段。'))
            with invest_store.connect(root=root) as db:
                db.execute("INSERT INTO instruments VALUES ('X','合成产业','CNY','stock','test','2026-01-08',1)")
        settings=Path(tmp)/'link.json'
        Source(settings).select(base64.b64encode(str(root).encode()).decode(), remember=True)
        VoiceTest.fixture=Source(settings)
        server.ThreadingHTTPServer.voice_tools=LocalCards(VoiceTest.fixture)
        suites = {'--orbit': 'test_orbit.cjs', '--helix': 'test_helix.cjs', '--execution': 'test_execution.cjs'}
        suites['--center'] = 'test_center.cjs'
        client = suites.get(sys.argv[1] if len(sys.argv) == 2 else '', 'test_ui.cjs')
        layout = client != 'test_ui.cjs'
        with patch.dict(server.ASSETS, desktop.FIREFLY_ASSETS):
            test_observation_ui.run(handler=VoiceTest, client=HERE/client, scene_reads=layout)
        if not layout:
            with patch.object(desk, 'DATA', root):
                task, = [t for t in desk.journal().tasks.values() if t['title']=='研究核实 · 合成产业']
                assert task['scene']=='invest' and task['state']=='待处理' and task['rev']==1
                assert '订单何时交付？' in task['text'] and 'https://example.org/news' in task['text']
