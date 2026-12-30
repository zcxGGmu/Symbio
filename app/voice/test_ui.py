"""Exercise the real observation service, with a deterministic stand-in for device events."""
from pathlib import Path
from unittest.mock import patch
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import server
import desk
import tempfile
from voice.test_source import pair, select, Source
import test_observation_ui
from voice import pack
from voice.tools import Tools


class LocalCards(Tools):
    def handle(self, data):
        if data['op'] not in ('voiceWorkspace', 'voicePlan', 'voiceTaskPreview', 'voiceTaskSave') or not (data.get('practice') is True or data.get('source')):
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
        VoiceTest.fixture=Source()
        server.ThreadingHTTPServer.voice_tools=LocalCards(VoiceTest.fixture)
        select(VoiceTest.fixture,root)
        orbit = sys.argv[1:] == ['--orbit']
        client = 'test_orbit.cjs' if orbit else 'test_ui.cjs'
        test_observation_ui.run(handler=VoiceTest, client=HERE/client, scene_reads=orbit)
