"""Run explicitly on macOS with python3 -B app/test_home.py. No installed app or personal profile."""
from pathlib import Path
import os
from types import SimpleNamespace
import uuid
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from unittest.mock import patch

import desk
import invest_store
from test_invest_store import NOW, tx
import native_host
import server
from ai_providers import codex, dsh


def offline_catalog():
    return dict(id='dsh', name='DSH', revision='test-only', model='offline-tide',
                models=[dict(id='offline-tide', efforts=['default', 'medium', 'high'], effort='default')])


def offline_profile(context):
    assert context['backend'] == 'dsh' and context['model'] == 'offline-tide'
    assert context['effort'] == 'high'
    info = dict(backend='dsh', provider='test', model=context['model'], reasoningEffort=context['effort'],
                configured=True, host='offline.invalid')
    return dict(backend='dsh', info=info, knowledge=False), context['instructions']


def offline_dsh(route, prompt, cancel, progress, tool=None):
    assert tool is None and not cancel.is_set()
    assert route['info']['model'] == 'offline-tide' and prompt == '下一次测量要保持什么不变？'
    progress('每次都')
    return '每次都使用同一把标尺。'


def offline_codex(self, route, prompt, *, timeout):
    tool = self.knowledge_tool
    if tool is None:
        assert '每次都使用同一把标尺。' in prompt and prompt.endswith('再补充一个条件。')
        return '还要固定观测点。'
    message = prompt.rsplit('\n本轮用户消息\n', 1)[-1].splitlines()[0]
    if message == '规划长期记忆研究，分方向收集并写报告。':
        result=tool(dict(action='planResearch',plan='分方向核对公开证据',folder='Agent / 长期记忆',
                         title='长期记忆技术路线',body='如何评估冲突处理对 Symbio 的影响？',report=True,
                         steps=[dict(source='https://example.org/memory/'+s,sub=folder)
                                for s,folder in [('storage','存储'),('conflict','冲突'),('obsolete','待删')]]))
        assert result.get('planId') and not result.get('id')
        return '已保存研究计划，请核对来源。'
    if message == '继续上次没有完成的研究。':
        result=tool(dict(action='resumeResearch',plan='核对上次研究进度'))
        assert '复核冲突样本' in result['context'] and '私有选择' not in str(result)
        return '上次计划先复核冲突样本。'
    if message == '持续关注潮汐复测目录的测量误差，想自动归档。':
        saved = tool(dict(action='watch', plan='跟踪测量误差相关公开订阅', folder='潮汐复测', query='测量误差，measurement error'))
        assert saved['tracking'] and '自动归档' in saved['status']
        return '测量误差跟踪已保存。'
    if message == '找出提到风力的记录，再检查引用的资料有没有重复。':
        hit=tool(dict(action='find',plan='按风力检索',query='风力'))
        assert {r['title'] for r in hit['items']}=={'气象记录1','气象记录3'}
        analysis=tool(dict(action='classify',plan='核对重复',ids=[r['id'] for r in hit['items']]))
        assert all(not r['possibleDuplicates'] for r in analysis['items'])
        return '有两份风力记录，标题和正文各不相同。'
    if message == '把这篇气象记录移到潮汐复测。':
        items = tool(dict(action='list', plan='核对要移动的资料'))['items']
        assert len(items) == 1 and items[0]['title'] == '气象记录1'
        moved = tool(dict(action='move', plan='移动当前记录', target=items[0]['id'], folder='潮汐复测'))
        assert moved['folder'] == '潮汐复测'
        return '记录已移动。'
    if message == '继续核对刚移动的记录。':
        current = tool(dict(action='read', plan='核对移动后的来源'))
        assert current['folder'] == '潮汐复测' and current['items'][0]['text'] == '测站1的风力记录。'
        return '核对完成，记录来自测站一。'
    if message == '批量收录河岸气象记录，在同目录新建复测计划并追加提醒。':
        def weather(url):
            return dict(url=url, author='观测站', kind='文章', title='气象记录'+url[-1],
                        body='测站'+url[-1]+'的风力记录。', coverage='节选', locator='岸边')
        with patch('knowledge_web.original', side_effect=weather):
            batch = tool(dict(action='batch', plan='核对三个测站的记录',
                              urls=['https://example.org/weather/'+n for n in '123']))
        assert batch['folder'] == '河岸观察'
        assert [item['index'] for item in batch['results'] if 'id' in item] == [1, 3]
        assert batch['results'][1]['skipped']
        note = tool(dict(action='createNote', plan='新建复测计划', title='复测计划', body='记录风向。'))
        assert note['folder'] == batch['folder'] and note['version'] == 1
        first = tool(dict(action='read', plan='核对原文', ids=[note['id']]))
        assert first['items'][0]['text'] == '记录风向。'
        saved = tool(dict(action='appendNote', plan='补充提醒', target=note['id'], body='带上标尺。'))
        assert saved['id'] == note['id'] and saved['version'] == 2
        return '已收录两份气象记录，复测计划已追加提醒。'
    if '创建水文研究目录' in prompt and '请核对第二次记录' not in prompt:
        result = tool(dict(action='folder', plan='准备按月收集资料', folder='河口实测/潮位'))
        assert result['status'] == '目录已创建'
        page = dict(url='https://example.org/tides', author='观测站', kind='文章', title='河口潮位记录',
                    body='第一次三厘米。第二次两厘米。', coverage='节选', locator='一号测站')
        with patch('knowledge_web.original', return_value=page):
            saved = tool(dict(action='inspect', plan='核对原始记录', url=page['url']))
        assert saved['folder'] == '河口实测 / 潮位'
        ids = [saved['id']]
        evidence = tool(dict(action='read', plan='核对两次读数', ids=ids))
        assert page['body'] in evidence['items'][0]['text']
        report = tool(dict(action='report', plan='整理观测与局限', ids=ids, title='两次潮位对照', body=(
            '> 第二次读数比第一次低一厘米 [1]。\n\n'
            '## 流程图｜如何比对两次潮位\n'
            '| 节点 | 解释 | 依据 |\n'
            '| --- | --- | --- |\n'
            '| 记录起点 | 第一次读数为三厘米。 | [1] |\n'
            '| 核对复测 | 第二次读数为两厘米。 | [1] |\n'
            '| 比较变化 | 两次读数相差一厘米。 | [1] |\n\n'
            '## 证据和局限\n\n'
            '一号测站只有两次读数 [1]。还需记录测量时刻，才能判断潮位变化的规律。')))
        assert report['folder'] == saved['folder']
        return ('目录已就绪。\n\n| 类型 | 文件 |\n|---|---|\n'
                '| 原文 | [河口潮位记录](https://example.org/tide) |\n'
                '| 报告 | **两次潮位对照** |')
    assert '第二次水位低了两厘米' in prompt
    result = tool(dict(action='read', plan='核对选中材料', ids=list(tool.grants)))
    assert len(result['items']) == 1 and '第一次记录' in result['items'][0]['text']
    return '离线核对完成，仍需复测。'


def offline_frame(data, origin):
    scene = data['scene']
    if os.getenv('SYMBIO_TEST_REVIEW') != '1' or scene not in ('review', 'knowledge'):
        raise ValueError('离线测试')
    return dict(scene=scene, practice=data['practice'], origin=origin, path='/offline/'+scene)


class Host(server.Local):
    def do_GET(self):
        ui = self.server.ui
        if self.server.review_only and self.path in ('/offline/knowledge', '/offline/review'):
            # Exercise the real native message bridge without starting a model or a user profile.
            scene = self.path.split('/')[-1]
            sid = self.server.sid
            bridge = (server.BASE / 'frame-bridge.js').read_text()
            page = f"""<!doctype html><meta charset="utf-8">
                <body><div data-chat-group-part="response" data-chat-flow-kind="assistant-step"
                    data-chat-turn="1"><p data-text-interaction-source>离线回复：需再次测量。</p></div>
                <div contenteditable="true" data-composer-input></div>
                <script>{bridge}
                symbioFrame({{scene:'{scene}',origin:location.origin,focus:'{sid}',existing:['{sid}']}})
                </script>""".encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(page)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(page)
            return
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


def seed_daily_issue():
    import daily
    from test_daily import DAY, NOW, entry

    sections = []
    for i, (category, heading) in enumerate([
        ('模型评估', '用同一批原图比较不同模型'), ('推理成本', '按有效读数核算成本'),
        ('现场应用', '固定机位后重新采样'), ('数据质量', '给低可信度的读数加标记')
    ]):
        source = entry('OpenAI', i + 1)
        item = dict(title=heading, fact='示例记录中，逆光和浪花遮挡了水位尺。复测时保留原图，标记拍摄时间和现场条件。', sources=[source])
        sections.append(dict(category=category, heading=heading, items=[item],
                             analysis='样本只覆盖了一个潮汐周期，需要把不同天气和时段的数据分开比较。', watch='下一轮复测是否保留了完整的拍摄条件？'))
    daily.publish(daily.storage(), dict(date=DAY, start=DAY+'T00:00:00+08:00', cutoff=NOW.isoformat(),
                  title='从图像识别到潮位测量，如何评估模型在现场的表现？', model='offline', failed=[], candidates=4,
                  thesis='这是一份离线示例日报。识别潮位时，机位、光照和水面反光都会影响读数。先把同一批原图交给不同模型，再对照人工记录，才能比较误差和复测成本。',
                  sections=sections))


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
        seed_daily_issue()
        desk.action(dict(op='knowledgeAdd', scene='review', title='岸线调查原始记录', subject='自然观察 / 水文',
                         body='样方 A 水位升高了三厘米。', coverage='节选', author='调查组'))
        desk.action(dict(op='reviewSave', scene='review', note=dict(topic='reading', title='潮间带的观察方法',
                         date=desk.date.today().isoformat(), body=(
                             '## 怎样判断潮位变化？\n\n'
                             '在同一块礁石上记录潮痕，**对照潮位表**并记录天气。两次读数相差三厘米，'
                             '但风向也变了。下次把相机架在同一个位置，给照片留一个固定的参照点。\n\n'
                             '> 先把观察和推测分开。光凭两张照片，还不知道水位变化的原因。\n\n'
                             '## 回到岸边时要核对什么？\n\n'
                             '| 记录项 | 现场做法 |\n| --- | --- |\n| 水位 | 从同一刻度读数 |\n'
                             '| 风向 | 拍下岸边旗子的方向 |\n| 时间 | 记下拍摄时间和预报时刻 |\n\n'
                             '## 还有哪些遗漏？\n\n'
                             '原始记录只写了样方 A。沿岸还有一处背风的小水湾，可以在那里加一个对照点。\n\n'
                             '下一次在同一个潮周期内多记几次，看看两个位置的变化是否同步。\n\n'
                             '## 回看计划\n\n'
                             '- 找回第一次观察的原图，核对拍摄时间。\n'
                             '- 补齐缺失的天气记录。\n'
                             '- 整理观测表，再决定是否调整原来的判断。\n\n'),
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
            sizes = [(1390,890), (1280,720), (815,622)]
            if review_only:
                sizes.insert(0, (1985,1158))
            for w,h in sizes:
                for ui in ['classic','lanhuan']:
                    desk.DATA = folder/f'{ui}-{w}'
                    shutil.copytree(data, desk.DATA)
                    http.ui = ui
                    print(f'WebKit {w}×{h} {ui}', flush=True)
                    if os.getenv('SYMBIO_TEST_SHOTS'):
                        (output / ui).mkdir(exist_ok=True)
                        env['SYMBIO_TEST_SHOTS'] = str(output / ui)
                    if review_only:
                        import knowledge_session
                        http.sid = 'session-'+str(uuid.uuid4())
                        worker = SimpleNamespace(ready=True, focus=http.sid, exit=threading.Event())
                        worker.channel = knowledge_session.Channel(worker)
                        signal = desk.DATA/'request'
                        signal.touch()
                        args = dict(action='folder', folder='潮汐复测', plan='先核对目录，再收集原始记录')
                        proposal = threading.Thread(target=worker.channel.request, args=(http.sid, args, signal), daemon=True)
                        import knowledge_tasks
                        attempted=set()
                        def offline_fetch(item):
                            url=item['url']
                            if '/memory/' in url:
                                if url.endswith('/conflict'):time.sleep(2)
                                return dict(url=url,title='记忆冲突评估' if url.endswith('/conflict') else '记忆存储对照',
                                            kind='文章',body='对照实验应区分新增、覆盖和撤回，分别统计陈旧记忆的命中率。',
                                            author='离线案例',coverage='节选',locator='实验记录')
                            if url.endswith('retry') and url not in attempted:
                                attempted.add(url)
                                raise ValueError('限流')
                            return dict(url=url,title='气象补录 · '+url.rsplit('/',1)[1],kind='文章',body='公开气象补录',
                                        author='测站',coverage='节选',locator='离线')
                        with patch.dict(native_host.WORKERS, {(False,'knowledge'):worker}), \
                             patch.object(knowledge_tasks,'fetch',side_effect=offline_fetch):
                            proposal.start()
                            try:
                                subprocess.run([exe, str(http.server_port), str(w), str(h)], check=True,
                                               env=env, timeout=100)
                            finally:
                                worker.exit.set()
                                proposal.join(2)
                            assert worker.channel.receipt['status'] == '目录已创建'
                        continue
                    subprocess.run([exe, str(http.server_port), str(w), str(h)], check=True,
                                   env=env, timeout=100)
                    if ui == 'lanhuan':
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
         patch.dict(os.environ, CODEX_HOME=tmp), \
         patch.object(codex,'executable',return_value=Path(sys.executable)), \
         patch.object(codex.CodexBackend,'complete',offline_codex), \
         patch.object(dsh,'catalog',offline_catalog), \
         patch.object(dsh,'resolve',offline_profile), \
         patch.object(dsh,'complete',offline_dsh), \
         patch.object(native_host,'heartbeat',return_value=dict(online=True)), \
         patch.object(native_host,'open_frame',side_effect=offline_frame):
        run(Path(tmp))
