"""Fixed public city centres. Never send transcripts, records or device location."""
from datetime import datetime, timedelta, timezone
import json
import math
import subprocess
from urllib.parse import urlencode

CITIES = {
    '南京': (32.06, 118.78), '上海': (31.23, 121.47), '北京': (39.90, 116.41),
    '天津': (39.12, 117.20), '重庆': (29.56, 106.55), '杭州': (30.27, 120.16),
    '广州': (23.13, 113.26), '深圳': (22.54, 114.06), '武汉': (30.59, 114.31),
    '成都': (30.66, 104.07), '西安': (34.34, 108.94), '长沙': (28.23, 112.94),
    '苏州': (31.30, 120.59), '无锡': (31.49, 120.31), '常州': (31.81, 119.97),
    '扬州': (32.39, 119.41), '镇江': (32.19, 119.43), '徐州': (34.21, 117.28),
    '南通': (31.98, 120.89), '泰州': (32.46, 119.92), '淮安': (33.61, 119.02),
    '宿迁': (33.96, 118.28), '盐城': (33.35, 120.16), '连云港': (34.60, 119.22),
    '合肥': (31.82, 117.23), '宁波': (29.87, 121.55), '温州': (28.00, 120.70),
    '青岛': (36.07, 120.38), '济南': (36.65, 117.12), '郑州': (34.75, 113.63),
    '福州': (26.08, 119.30), '厦门': (24.48, 118.09), '南昌': (28.68, 115.86),
    '哈尔滨': (45.80, 126.53), '长春': (43.82, 125.32), '沈阳': (41.81, 123.43),
    '大连': (38.91, 121.61), '石家庄': (38.04, 114.51), '太原': (37.87, 112.55),
    '呼和浩特': (40.84, 111.75), '兰州': (36.06, 103.83), '西宁': (36.62, 101.78),
    '银川': (38.49, 106.23), '乌鲁木齐': (43.83, 87.62), '拉萨': (29.65, 91.14),
    '南宁': (22.82, 108.37), '贵阳': (26.65, 106.63), '昆明': (25.04, 102.71),
    '海口': (20.04, 110.33), '三亚': (18.25, 109.51), '珠海': (22.27, 113.58),
    '香港': (22.32, 114.17), '澳门': (22.20, 113.55), '台北': (25.03, 121.57),
}
CN = timezone(timedelta(hours=8))
CONDITION = {0: '晴', 1: '大部晴朗', 2: '多云', 3: '阴', 45: '雾', 48: '雾凇',
             51: '小毛毛雨', 53: '毛毛雨', 55: '强毛毛雨', 56: '冻毛毛雨', 57: '冻毛毛雨',
             61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '强冻雨', 71: '小雪',
             73: '中雪', 75: '大雪', 77: '米雪', 80: '小阵雨', 81: '阵雨', 82: '强阵雨',
             85: '阵雪', 86: '强阵雪', 95: '雷暴', 96: '雷暴伴冰雹', 99: '强雷暴伴冰雹'}
PERIODS = {'上午': range(8, 12), '下午': range(13, 18), '晚上': range(18, 23)}
DAILY = 'weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max'
CURRENT = 'temperature_2m,weather_code,wind_speed_10m'
HOURLY = 'temperature_2m,precipitation_probability,wind_speed_10m'


def require(test):
    if not test:
        raise ValueError('天气数据不完整、地点不符或已过期，暂时无法核实。')


def number(value, low=-95, high=65):
    require(type(value) in (int, float) and math.isfinite(value) and low <= value <= high)
    return value


def condition(value):
    require(type(value) is int and value in CONDITION)
    return CONDITION[value]


DAYS = ('今天', '明天', '后天', '近期', '一周', '周末', '周六', '周日')


def offsets(day, today):
    weekday = today.weekday()
    return {'今天': [0], '明天': [1], '后天': [2], '近期': [0, 1, 2], '一周': list(range(7)),
            '周末': list(range(max(0, 5-weekday), 7-weekday)),
            '周六': [(5-weekday) % 7], '周日': [6-weekday]}[day]


class Unavailable(ValueError):
    pass


def parse(data, city, day, period, now):
    lat, lon = CITIES[city]
    require(abs(number(data['latitude'], -90, 90)-lat) < .25 and
            abs(number(data['longitude'], -180, 180)-lon) < .25)
    require(data['utc_offset_seconds'] == 28800 and data['timezone'] == 'Asia/Shanghai')
    c, d = data['current'], data['daily']
    for key, fields, units in [('current', CURRENT, ['°C', 'wmo code', 'km/h']),
                               ('daily', DAILY, ['wmo code', '°C', '°C', '%']),
                               ('hourly', HOURLY, ['°C', '%', 'km/h'])]:
        if key == 'hourly' and not period:
            continue
        for field, unit in zip(fields.split(','), units):
            require(data[key+'_units'][field] == unit)
    stamp = datetime.strptime(c['time'], '%Y-%m-%dT%H:%M').replace(tzinfo=CN)
    if not 0 <= (now-stamp).total_seconds() <= 3600:
        raise Unavailable('天气数据时间异常或已过期，请稍后重试。')
    temp, sky = number(c['temperature_2m']), condition(c['weather_code'])
    wind = number(c['wind_speed_10m'], 0, 500)
    today = now.date()
    indices = offsets(day, today)
    rows = []
    for i in indices:
        date = (today+timedelta(days=i)).isoformat()
        require(d['time'][i] == date)
        low, high = number(d['temperature_2m_min'][i]), number(d['temperature_2m_max'][i])
        require(low <= high)
        rows.append(dict(date=date, label=['今天', '明天', '后天'][i] if i < 3 else date[5:],
                         low=low, high=high, sky=condition(d['weather_code'][i]),
                         rain=number(d['precipitation_probability_max'][i], 0, 100)))
    lines = [city]
    if 0 in indices and not period:
        lines.append(f'目前{sky}，约{temp:g}摄氏度，风速每小时{wind:g}公里。')
    for row in rows:
        if period:
            h = data['hourly']
            hours = PERIODS[period]
            slots = [h['time'].index(row['date']+f'T{hour:02}:00') for hour in hours]
            temperatures = [number(h['temperature_2m'][j]) for j in slots]
            row.update(sky='', low=min(temperatures), high=max(temperatures),
                       rain=max(number(h['precipitation_probability'][j], 0, 100) for j in slots),
                       wind=max(number(h['wind_speed_10m'][j], 0, 500) for j in slots))
        if day == '一周':
            continue
        label = row['label'].replace('-', '月')+'日' if '-' in row['label'] else row['label']
        lines.append(f"{label}{period}{row['sky']}，{row['low']:g}到{row['high']:g}度，"
                     f"最高降水概率百分之{row['rain']:g}"+(f"，最高风速每小时{row['wind']:g}公里" if period else '')+'。')
    if day == '一周':
        low, high = min(r['low'] for r in rows), max(r['high'] for r in rows)
        wet = max(rows, key=lambda r: r['rain'])
        label = wet['date'][5:].replace('-', '月')+'日'
        lines.append(f'未来七天{period}气温在{low:g}到{high:g}度之间。')
        if wet['rain']:
            lines.append(f"{label}降水概率最高，约百分之{wet['rain']:g}。")
        else:
            lines.append('预报降水概率均为零。')
        lines.append('右侧可以查看逐日预报。')
    return dict(city=city, day=day, period=period, rows=rows, text=''.join(lines),
                stamp=stamp.strftime('%m-%d %H:%M'), checked=now.strftime('%Y-%m-%d %H:%M'),
                current=f'{temp:g}°C · {sky}', source='Open-Meteo')


def fetch(url, cancel):
    # A second request goes to the same approved endpoint only on transient failures.
    for attempt in range(2):
        if cancel.is_set():
            raise Unavailable('查询已取消。')
        with subprocess.Popen(['/usr/bin/curl', '-q', '--proto', '=https', '-sS', '--connect-timeout', '3',
                               '--max-time', '5', '--max-filesize', '100000', '--write-out', '%{http_code}',
                               '--url', url], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
            while True:
                if cancel.is_set():
                    proc.kill()
                    raise Unavailable('查询已取消。')
                try:
                    raw, _ = proc.communicate(timeout=.15)
                    break
                except subprocess.TimeoutExpired:
                    continue
        if cancel.is_set():
            raise Unavailable('查询已取消。')
        status = raw[-3:] if not proc.returncode else b''
        if status == b'200' and len(raw) <= 100003:
            return raw[:-3]
        if status == b'429':
            raise Unavailable('天气服务请求过多，请稍后再查。')
        transient = proc.returncode in (5, 6, 7, 18, 28, 52, 56) or status in (b'502', b'503', b'504')
        if not attempt and transient:
            continue
        if proc.returncode == 28 or status == b'504':
            raise Unavailable('连接天气服务超时，请检查网络后重试。')
        if status:
            raise Unavailable('天气服务暂不可用，请稍后再查。')
        raise OSError()


def lookup(query, cancel):
    city, day, period = query['city'], query['day'], query['period']
    require(city in CITIES and day in DAYS
            and (period == '' or period in PERIODS))
    lat, lon = CITIES[city]
    args = dict(latitude=lat, longitude=lon, current=CURRENT, daily=DAILY,
                timezone='Asia/Shanghai', forecast_days=max(offsets(day, datetime.now(CN).date()))+1)
    if period:
        args['hourly'] = HOURLY
    url = 'https://api.open-meteo.com/v1/forecast?'+urlencode(args)
    try:
        raw = fetch(url, cancel)
        result = parse(json.loads(raw), city, day, period, datetime.now(CN))
        return dict(result, url=url)
    except Unavailable:
        raise
    except OSError:
        raise ValueError('没有取得天气数据，请检查网络后重试。') from None
    except (KeyError, TypeError, IndexError, ValueError, OverflowError, RecursionError):
        raise ValueError('天气数据不完整、地点不符或已过期，暂时无法核实。') from None
