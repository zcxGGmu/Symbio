"""Run explicitly on macOS with python3 -B app/test_home.py. No installed app or personal profile."""
from pathlib import Path
import os
import shutil
import subprocess
import tempfile
import threading
import time
from unittest.mock import patch

import desk
import invest_store
from test_invest_store import NOW, tx
import native_host
import server


class Host(server.Local):
    def do_GET(self):
        ui = self.server.ui
        prefs = {'classic': 'classic', 'rollback': 'damaged', 'restart': 'lanhuan', 'missing': 'lanhuan'}
        if self.path == '/appearance.js' and ui in prefs:
            seed = f"'use strict';localStorage.setItem('symbio.interface.v1','{prefs[ui]}');\n"
            return self.send(seed + (server.BASE / 'appearance.js').read_text(), 'application/javascript')
        if self.path == '/lanhuan.css':
            if ui in ('missing', 'missing-default'):
                return self.send({}, code=404)
            if ui == 'restart':
                time.sleep(.35)
        if self.path == '/test_home.js':
            return self.send(Path(__file__).with_suffix('.js').read_text(), 'application/javascript')
        if self.path == '/':
            page = (server.BASE / 'index.html').read_text().replace('TOKEN_PLACEHOLDER', server.TOKEN)
            page = page.replace('<html lang="zh-CN">', '<html lang="zh-CN" class="desktop">')
            review = 'review' if self.server.review_only else ''
            script = f'<script data-only="{review}" src="/test_home.js" data-ui="{self.server.ui}" defer></script>'
            return self.send(page.replace('</body>', script+'</body>'), 'text/html')
        super().do_GET()


def run(folder):
    exe = folder / 'check'
    subprocess.run(['clang', '-fobjc-arc', '-framework', 'Cocoa', '-framework', 'WebKit',
                    '-mmacosx-version-min=13.0', '-Werror', server.BASE / 'test_sidebar.m', '-o', exe], check=True)
    data=desk.DATA
    review_only = os.getenv('SYMBIO_TEST_REVIEW') == '1'
    book = dict(practice=False, scene='read', title='潮岸观察笔记', author='记录员', edition='初稿',
                format='md', text='# 早晨\n退潮后观察潮线。\n\n# 傍晚\n回看一天的记录。', synthetic=True)
    preview = desk.action(dict(book, op='bookImportPreview'))
    desk.action(dict(book, op='bookImport', confirmation=preview['confirmation']))
    desk.action(dict(op='save', scene='read', title='检查 <原文> & 引用', fields=[''] * 4,
                     due=desk.date.today().isoformat(), state='待处理', step=desk.SCENES['read']['steps'][0]))
    desk.action(dict(op='reviewSave', scene='review', note=dict(topic='reading', title='合成的复盘笔记',
                     date=desk.date.today().isoformat(), body='雪山与湖泊', star=False, archived=False, rev=0)))
    if review_only:
        desk.action(dict(op='knowledgeAdd', scene='review', title='岸线调查原始记录', subject='自然观察 / 水文',
                         body='样方 A 水位升高了三厘米。', coverage='节选', author='调查组'))
        desk.action(dict(op='reviewSave', scene='review', note=dict(topic='reading', title='潮间带的观察方法',
                         date=desk.date.today().isoformat(), body='## 怎样判断潮位变化？\n\n'+
                         '在同一块礁石上记录潮痕，**对照潮位表**并记录天气。\n\n'*24,
                         star=True, archived=False, rev=0)))
    with server.ThreadingHTTPServer(('127.0.0.1', 0), Host) as http:
        http.review_only = review_only
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        try:
            env = {'HOME':str(folder), 'TMPDIR':str(folder)}
            if os.getenv('SYMBIO_TEST_SHOTS'):
                output = Path(os.environ['SYMBIO_TEST_SHOTS']).resolve()
                output.mkdir(parents=True, exist_ok=True)
            for w,h in [(1390,890), (1280,720), (815,622)]:
                for ui in ['classic','lanhuan']:
                    desk.DATA = folder/f'{ui}-{w}'
                    shutil.copytree(data, desk.DATA)
                    http.ui = ui
                    print(f'WebKit {w}×{h} {ui}', flush=True)
                    if os.getenv('SYMBIO_TEST_SHOTS'):
                        (output / ui).mkdir(exist_ok=True)
                        env['SYMBIO_TEST_SHOTS'] = str(output / ui)
                    subprocess.run([exe, str(http.server_port), str(w), str(h)], check=True,
                                   env=env, timeout=100)
                    if ui == 'lanhuan' and not review_only:
                        http.ui = 'restart'
                        before = desk.action(dict(op='boardOpen', scene='inspiration'))
                        subprocess.run([exe, str(http.server_port), str(w), str(h)], check=True,
                                       env=env, timeout=60)
                        assert desk.action(dict(op='boardOpen', scene='inspiration')) == before
                        # Reuse the same edited records after a classic cold start.
                        desk.action(dict(op='save', scene='media', title='临时平台稿', text='观察街角的声音。',
                                         fields=[''] * 4, state='待处理', step=desk.SCENES['media']['steps'][0]))
                        with patch.object(invest_store, 'clock', return_value=NOW), \
                             patch.object(invest_store, 'fetch', return_value=tx()):
                            assert invest_store.refresh('600519.SH')['ok']
                        http.ui = 'rollback'
                        print(f'WebKit {w}×{h} classic → lanhuan → classic', flush=True)
                        subprocess.run([exe, str(http.server_port), str(w), str(h)], check=True,
                                       env=env, timeout=90)
                        assert desk.action(dict(op='boardOpen', scene='inspiration')) == before
                        if w == 1390:
                            for http.ui in ('missing', 'missing-default'):
                                subprocess.run([exe, str(http.server_port), str(w), str(h)], check=True,
                                               env=env, timeout=60)
        finally:
            desk.DATA=data
            http.shutdown()
            thread.join()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp, patch.object(desk,'DATA',Path(tmp)/'records'), \
         patch.object(desk.engine,'STORAGE',Path(tmp)), \
         patch.object(desk.engine,'status',return_value=dict(configured=False,error='离线测试')), \
         patch.object(native_host,'open_frame',side_effect=ValueError('离线测试')):
        run(Path(tmp))
