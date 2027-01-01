"""Only installed by the voice build, behind the authenticated desktop API."""
import re
import secrets
import threading
import time

from . import flows, models, research, scenes, study, weather


class Tools:
    def __init__(self, source=None):
        self.source = source
        self.lock = threading.Lock()
        self.jobs = {}
        self.forecasts = {}
        self.studies = study.Studies(source)

    def remember(self, report, job):
        # Only server-validated public data may become the source in a model preview.
        with self.lock:
            if job['cancel'].is_set():
                raise ValueError('查询已取消。')
            now = time.monotonic()
            self.forecasts = {k: v for k, v in self.forecasts.items() if v[0] > now}
            if len(self.forecasts) >= 16:
                self.forecasts.pop(next(iter(self.forecasts)))
            key = secrets.token_hex(16)
            self.forecasts[key] = (now+600, job['zone'], report)
            return dict(report, forecastId=key)

    def forecast(self, data):
        if 'forecastId' not in data:
            return None
        key = data['forecastId']
        with self.lock:
            entry = self.forecasts.get(key) if isinstance(key, str) else None
            if not entry or entry[0] <= time.monotonic() or entry[1] is not data['practice']:
                raise ValueError('天气预报已失效，请重新查天气。')
            return entry[2]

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
                if job['cancel'].is_set():
                    return {}
                if 'plan' in job:
                    return dict(plan=job['plan'])
                if 'stages' in job:
                    return dict(step=job['stages'][-1], stages=job['stages'][:])
                partial = job['partial']
                return dict(partial='' if partial.lstrip().startswith(('{', '[', '`', '~', '<')) else partial)
            if key in self.jobs or len(self.jobs) >= 4:
                raise ValueError('正在处理其他问题，请稍后再试。')
            cancel = threading.Event()
            job = self.jobs[key] = dict(cancel=cancel, zone=data.get('practice'), partial='')

        def progress(piece):
            with self.lock:
                if not cancel.is_set():
                    job['partial'] = (job['partial']+piece)[:600]

        def status(step):
            with self.lock:
                # Only the fixed stage labels emitted by study.run. No queries,
                # excerpts, URLs or model responses enter the progress channel.
                if not cancel.is_set():
                    job.setdefault('stages', []).append(step)

        def plan_progress(done, total):
            # Counts only. Results stay private until all validation has succeeded.
            with self.lock:
                job['plan'] = dict(scenesRead=done, sceneCount=total)

        try:
            if op in ('voiceStudyPreview', 'voiceStudyRun'):
                result = self.studies.handle(data, cancel, status)
                if op == 'voiceStudyRun':
                    if cancel.is_set():
                        raise ValueError('本轮研究已取消。')
                    result['stages'] = job['stages'][:]
                return result
            if op in ('voiceTaskPreview', 'voiceTaskSave') and self.source:
                return self.source.task(data)
            if op == 'voicePlan':
                return flows.execute(data.get('plan'), data, self.source, cancel, self.forecast(data),
                                     progress=plan_progress)
            if op == 'voiceIdeas':
                if data.get('confirmed') is not True:
                    raise ValueError('请先核对阅读想法的使用范围。')
                card, = scenes.cards([dict(scene='read', ideas=True)], data, self.source)
                if cancel.is_set():
                    raise ValueError('整理已取消。')
                if 'revision' in data and data['revision'] != card['revision']:
                    raise ValueError('读书想法或关联任务已变化，请重新整理。')
                return card
            if op == 'voiceWorkspace':
                query = dict(scene=data.get('scene'), query=data.get('query', ''))
                return scenes.cards([query], data, self.source)[0]
            if op == 'voiceWeather':
                return self.remember(weather.lookup(data, cancel), job)
            if op in ('voiceSearch', 'voiceRead'):
                return research.run(data, cancel)
            if op in ('voicePreview', 'voiceSend'):
                if 'material' in data:
                    def verify():
                        if isinstance(data['material'], dict) and 'plan' in data['material']:
                            return flows.checked(data, self.source, cancel, self.forecast(data))
                        return scenes.checked(data, self.source)
                    result = models.answer(data, cancel, None, material=verify())
                    if op == 'voiceSend':
                        verify()
                    return result
                return models.answer(data, cancel, progress, self.forecast(data))
            raise ValueError('无法识别这项查询。')
        finally:
            with self.lock:
                self.jobs.pop(key, None)
