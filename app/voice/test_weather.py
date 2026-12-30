from datetime import datetime
from threading import Event
import unittest
from unittest.mock import patch

from voice import weather
from voice.tools import Tools


def fixture():
    return dict(latitude=32.09, longitude=118.8, utc_offset_seconds=28800, timezone='Asia/Shanghai',
                current_units=dict(temperature_2m='°C', weather_code='wmo code', wind_speed_10m='km/h'),
                current=dict(temperature_2m=7, time='2026-01-02T11:45', weather_code=3, wind_speed_10m=9),
                daily_units=dict(temperature_2m_min='°C', temperature_2m_max='°C', weather_code='wmo code',
                                 precipitation_probability_max='%'),
                daily=dict(time=['2026-01-0'+str(i) for i in range(2, 10)],
                           weather_code=[61]*8, temperature_2m_min=[2]*8, temperature_2m_max=[10]*8,
                           precipitation_probability_max=[81]*8))


def read(data, day='明天', period=''):
    return weather.parse(data, '南京', day, period, datetime(2026, 1, 2, 12, tzinfo=weather.CN))


class Forecast(unittest.TestCase):
    def test_dates_and_units(self):
        self.assertIn('南京明天小雨，2到10度，最高降水概率百分之81', read(fixture())['text'])
        self.assertIn('目前阴', read(fixture(), '近期')['text'])
        self.assertEqual([r['date'] for r in read(fixture(), '周末')['rows']], ['2026-01-03', '2026-01-04'])

    def test_only_requested_dates_are_required(self):
        d = fixture()
        d['daily'] = {k: v[:3] for k, v in d['daily'].items()}
        self.assertEqual(len(read(d, '近期')['rows']), 3)
        d['daily']['temperature_2m_max'][2] = None
        self.assertIn('南京目前', read(d, '今天')['text'])
        with self.assertRaises(ValueError):
            read(d, '近期')
        self.assertEqual(len(read(fixture(), '一周')['rows']), 7)

    def test_retry_is_bounded_and_respects_cancellation_and_rate_limit(self):
        with patch.object(weather.subprocess, 'Popen') as open_url:
            proc = open_url.return_value.__enter__.return_value
            proc.returncode = 0
            proc.communicate.side_effect = [(b'503', None), (b'{}200', None)]
            self.assertEqual(weather.fetch('test', Event()), b'{}')
            self.assertEqual(open_url.call_count, 2)
            proc.communicate.side_effect = [(b'429', None)]
            with self.assertRaisesRegex(ValueError, '过多'):
                weather.fetch('test', Event())
            cancelled = Event()
            cancelled.set()
            with self.assertRaisesRegex(ValueError, '取消'):
                weather.fetch('test', cancelled)
            self.assertEqual(open_url.call_count, 3)

    def test_hourly(self):
        d = fixture()
        d.update(hourly_units=dict(temperature_2m='°C', precipitation_probability='%', wind_speed_10m='km/h'),
                 hourly=dict(time=['2026-01-03T'+str(i)+':00' for i in range(12, 19)],
                             temperature_2m=list(range(7)), precipitation_probability=[0, 1, 2, 3, 4, 5, 6],
                             wind_speed_10m=[20]*7))
        self.assertIn('明天下午，1到5度，最高降水概率百分之5，最高风速每小时20公里', read(d, period='下午')['text'])
        d['hourly']['time'].pop(2)
        with self.assertRaises(ValueError):
            read(d, period='下午')

    def test_stale_future_wrong_city_units_and_missing(self):
        for section, field, value in [
                ('current', 'time', '2026-01-02T10:00'), ('current', 'time', '2026-01-02T12:15'),
                ('current', 'temperature_2m', None), ('current', 'weather_code', 404),
                ('daily', 'precipitation_probability_max', [110]*8), ('daily', 'time', ['2025-01-01']*8),
                ('daily_units', 'temperature_2m_min', '°F'), ('', 'latitude', 31.2), ('', 'utc_offset_seconds', 0)]:
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                data = fixture()
                (data[section] if section else data)[field] = value
                read(data)

    def test_limits_and_cancel(self):
        tools = Tools()
        key = 'a'*32
        with patch.object(weather.subprocess, 'Popen') as popen:
            with self.assertRaises(ValueError):
                tools.handle(dict(op='voiceWeather', request=key, city='未知', day='今天', period=''))
            popen.assert_not_called()
            popen.side_effect = OSError()
            with self.assertRaisesRegex(ValueError, '网络'):
                tools.handle(dict(op='voiceWeather', request=key, city='南京', day='今天', period='', text='隐私'))
            self.assertNotIn('隐私', str(popen.call_args))
        with patch.object(weather, 'lookup', side_effect=lambda d, ev: tools.handle(dict(op='voiceCancel',
                           request=d['request']))):
            with self.assertRaisesRegex(ValueError, '取消'):
                tools.handle(dict(op='voiceWeather', request=key))
        self.assertEqual(tools.forecasts, {})
        self.assertEqual(tools.jobs, {})


if __name__ == '__main__':
    unittest.main()
