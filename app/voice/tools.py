"""Only installed by the voice build, behind the authenticated desktop API."""
import re
import threading

from . import models, research, weather


class Tools:
    def __init__(self):
        self.lock = threading.Lock()
        self.jobs = {}

    def handle(self, data):
        op = data['op']
        if op == 'voiceModels':
            return models.catalog()
        key = data['request']
        if not isinstance(key, str) or not re.fullmatch('[a-f0-9]{32}', key):
            raise ValueError('请求标识无效。')
        with self.lock:
            if op in ('voiceCancel', 'voiceProgress'):
                job = self.jobs.get(key)
                if not job or job['zone'] is not data.get('practice'):
                    return {}
                if op == 'voiceCancel':
                    job['cancel'].set()
                    return {}
                return dict(partial=job['partial'])
            if key in self.jobs or len(self.jobs) >= 4:
                raise ValueError('正在处理其他问题，请稍后再试。')
            cancel = threading.Event()
            job = self.jobs[key] = dict(cancel=cancel, zone=data.get('practice'), partial='')

        def progress(piece):
            with self.lock:
                if not cancel.is_set():
                    job['partial'] = (job['partial']+piece)[:600]

        try:
            if op == 'voiceWeather':
                return weather.lookup(data, cancel)
            if op in ('voiceSearch', 'voiceRead'):
                return research.run(data, cancel)
            if op in ('voicePreview', 'voiceSend'):
                return models.answer(data, cancel, progress)
            raise ValueError('无法识别这项查询。')
        finally:
            with self.lock:
                self.jobs.pop(key, None)
