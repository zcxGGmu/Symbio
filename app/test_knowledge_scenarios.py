"""Explicit isolated desktop scenarios. Run as a script with Node, Playwright and optional CHROMIUM_PATH."""
from datetime import datetime, timedelta
from email.utils import format_datetime
import os
from pathlib import Path
import subprocess
import tempfile
import threading
from unittest.mock import patch

import desk
import knowledge_feeds as feeds
import native_host
import server
from ai_providers import dsh
from test_home import offline_catalog


def payloads(version=1):
    """Based on app/test_knowledge_feeds.py:PAPER and app/test_sources.py's vLLM Atom entry."""
    if version not in (1,2):raise ValueError('Use edition 1 or 2')
    stamp=datetime.now().astimezone()-timedelta(minutes=5)
    when=format_datetime(stamp)
    action='new' if version==1 else 'replace'
    detail=('误用率为 5%。测试智能体如何检索个人记忆。' if version==1
            else '更正过期记忆误用率的统计口径，增加用户改口后撤回旧事实的对照组。')
    rss=f"""<rss version="2.0"><channel>
      <item><title>Agent Memory · 长期记忆的检索与失效（离线样本）</title>
        <link>https://arxiv.org/abs/2412.12345</link><pubDate>{when}</pubDate>
        <announce_type>{action}</announce_type>
        <description>arXiv:2412.12345v{version} Announce Type: {action} Abstract: {detail}</description>
      </item>
      <item><title>Agent Memory · 赞助广告（离线样本）</title>
        <link>https://arxiv.org/abs/2412.12346v1</link><pubDate>{when}</pubDate>
        <description>记忆管理专题推广。</description>
      </item>
    </channel></rss>"""
    atom=f"""<feed xmlns="http://www.w3.org/2005/Atom">
      <entry><title>机器人视觉推理吞吐优化（离线样本）</title>
        <link href="https://github.com/vllm-project/vllm/releases/tag/v0.3rc"/>
        <updated>{stamp.isoformat()}</updated>
        <content>针对具身智能的多路摄像头输入调整批处理策略，比较端到端延迟。</content>
      </entry>
    </feed>"""
    return {'arXiv · 人工智能':rss.encode(),'vLLM':atom.encode()}


def seed_radar():
    # Exercise actual feed parsing, exclusion, brief generation and queueing.
    rss=payloads()
    with patch.object(desk.ZONE,'practice',True,create=True), \
         patch('news_sources.download',side_effect=lambda spec:rss[spec['name']]):
        desk.action(dict(op='knowledgeConfigure',scene='review',practice=True,enabled=False,
                         config=dict(feeds.DEFAULT,feeds=list(rss),exclude='赞助广告')))
        feeds.start(manual=True,wait=True,public_only=True)
        assert len(feeds.inbox())==2


def run():
    with tempfile.TemporaryDirectory() as tmp, patch.object(desk,'DATA',Path(tmp)/'records'), \
         patch.object(desk.engine,'STORAGE',Path(tmp)), patch.dict(os.environ,CODEX_HOME=tmp), \
         patch.object(desk.engine,'status',return_value=dict(configured=False,error='离线练习')), \
         patch.object(native_host,'heartbeat',return_value=dict(online=True)), \
         patch.object(native_host,'open_frame',side_effect=ValueError('离线练习')), \
         patch.object(dsh,'catalog',offline_catalog), \
         patch('knowledge_assets.schedule'), patch('news_sources.download',side_effect=AssertionError('offline')), \
         patch.object(desk.engine,'profile',return_value=(dict(info=dict(model='离线演练',host='本机')), '离线预览')), \
         patch.object(desk.engine,'generate',side_effect=AssertionError('offline')), \
         server.ThreadingHTTPServer(('127.0.0.1',0),server.Local) as http:
        seed_radar()
        worker=threading.Thread(target=http.serve_forever,daemon=True)
        worker.start()
        try:
            subprocess.run(['node',Path(__file__).with_suffix('.js'),str(http.server_port)],check=True,timeout=120)
        finally:
            http.shutdown()
            worker.join()


if __name__=='__main__':
    run()
