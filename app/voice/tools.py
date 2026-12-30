"""Only installed by the voice build, behind the authenticated desktop API."""
import re
import threading

from . import weather


class Tools:
    def __init__(self):
        self.lock = threading.Lock()
        self.jobs = {}

    def handle(self, data):
        op, key = data['op'], data['request']
        if not isinstance(key, str) or not re.fullmatch('[a-f0-9]{32}', key):
            raise ValueError('请求标识无效。')
        with self.lock:
            if op == 'voiceCancel':
                if key in self.jobs:
                    self.jobs[key].set()
                return {}
            if key in self.jobs or len(self.jobs) >= 4:
                raise ValueError('正在处理其他问题，请稍后再试。')
            cancel = self.jobs[key] = threading.Event()
        try:
            if op == 'voiceWeather':
                return weather.lookup(data, cancel)
            raise ValueError('无法识别这项查询。')
        finally:
            with self.lock:
                self.jobs.pop(key, None)
