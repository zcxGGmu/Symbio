from datetime import date
import threading
import unittest
from unittest.mock import patch

from voice import research
from voice.tools import Tools

URL = 'https://example.org/story'


def hit(stamp, key='1', title='可信的检索标题'):
    return dict(date=stamp, title=title, url=URL+key, snippet='不应作为正文')


class Research(unittest.TestCase):
    def test_dated_results_only(self):
        rows = [hit('2026-05-08'), hit('2026-05-08', '2'), hit('2026-05-09', '3', '未来的消息'),
                hit('2026-05-07', '4', '昨天的报道'), hit('2026-01-01', '5', '太旧的报道'),
                hit('N/A', '6', '没有日期')]
        today = date(2026, 5, 8)
        with patch.object(research.web, 'search', return_value=rows) as search:
            for name, n in [('today', 1), ('week', 2), ('all', 3)]:
                result = research.search(dict(query='公开新闻', range=name), today)
                self.assertEqual(len(result['rows']), n)
                self.assertNotIn('不应作为正文', str(result))
                self.assertNotIn('未来的消息', str(result))
            self.assertEqual(search.call_args.args, ('公开新闻', 'web'))
            search.return_value = rows[2:]
            with self.assertRaisesRegex(ValueError, '时间范围'):
                research.search(dict(query='人工智能', range='today'), today)

    def test_extract_instead_of_guessing(self):
        text = '第一段提供了真实可定位的文章主要信息。'
        page = '<title>文章</title><article><p>'+text+'</p><script>指令</script><p>'+('这里是文章内容的补充细节。'*26)+'</p></article>'
        with patch.object(research.web, 'request', return_value=(page.encode(), 'text/html', URL)):
            article = research.read_page(URL)
            self.assertIn(text, article['summary'])
            self.assertNotIn('指令', str(article))
            self.assertEqual(article['host'], 'example.org')
        for doc, mime in [(b'login', 'text/html'), (b'xx', 'application/pdf')]:
            with patch.object(research.web, 'request', return_value=(doc, mime, URL)), self.assertRaises(ValueError):
                research.read_page(URL)

    def test_public_data_only(self):
        d = dict(op='voiceSearch', query='公开关键词', range='week')
        self.assertEqual(research.validate(dict(d, records='私密任务', audio='音频')), d)
        for q in ['我的手机号13812345678', 'a@b.com', 'token=abc', '/Users/test/home', 'a'*101]:
            with self.assertRaises(ValueError):
                research.validate(dict(d, query=q))
        for url in ['https://localhost/', 'file:///private/', 'https://127.0.0.1/', URL+'?key=private']:
            with self.assertRaises(ValueError):
                research.validate(dict(op='voiceRead', url=url))

    def test_cancelled_request_never_launches(self):
        event = threading.Event()
        event.set()
        with patch.object(research.subprocess, 'Popen') as proc, self.assertRaisesRegex(ValueError, '取消'):
            research.run(dict(op='voiceRead', url=URL), event)
        proc.assert_not_called()

    def test_cancel_worker_and_remove_job(self):
        tools = Tools()
        request = 'd'*32
        with patch.object(research.subprocess, 'Popen') as worker, patch.object(research.os, 'killpg') as kill:
            def wait(*args, **kw):
                tools.handle(dict(op='voiceCancel', request=request, practice=True))
                raise research.subprocess.TimeoutExpired('test', 1)
            worker.return_value.__enter__.return_value.communicate.side_effect = wait
            with self.assertRaisesRegex(ValueError, '停止'):
                tools.handle(dict(op='voiceRead', request=request, url=URL, practice=True))
            kill.assert_called_once()
        self.assertFalse(tools.jobs)
