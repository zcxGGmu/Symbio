"""A bounded chain of clock, workspace readers and a local comparison, with no writes."""
from datetime import date

import desk
from observation import fingerprint
from . import scenes, weather


def validate(plan):
    desk.check(isinstance(plan, dict) and set(plan)-{'weather'} == {'scenes', 'mode'}
               and plan['mode'] in ('priorities', 'brief'), '请核对工作计划。')
    names = plan['scenes']
    desk.check(isinstance(names, list) and 1 <= len(names) <= len(desk.SCENES)
               and all(isinstance(k, str) and k in desk.SCENES for k in names)
               and len(set(names)) == len(names), '请选择不重复的工作场景。')
    if 'weather' in plan:
        q = plan['weather']
        desk.check(isinstance(q, dict) and set(q) == {'city', 'day', 'period'}
                   and all(isinstance(v, str) for v in q.values()) and q['city'] in weather.CITIES
                   and q['day'] in weather.DAYS and (not q['period'] or q['period'] in weather.PERIODS),
                   '请核对计划中的城市和时间。')
    return plan


def execute(plan, data, source, cancel, forecast, *, progress=None):
    validate(plan)
    scope = plan.get('weather')
    desk.check(bool(scope) == bool(forecast) and (not scope or all(forecast[k] == v for k,v in scope.items())),
               '计划与预报不符，请重新确认查询。')
    desk.check(not cancel.is_set(), '已取消工作计划。')
    today = date.today().isoformat()
    steps = [dict(label='本机日期', result=today)]
    if forecast:
        peak = max(r['rain'] for r in forecast['rows'])
        steps.append(dict(label='Open-Meteo · '+scope['city']+scope['day']+scope['period'],
                          result=f'最高降水概率 {peak:g}%'))
    queries = [dict(scene=k) for k in plan['scenes']]
    if plan['mode'] == 'priorities':
        for query in queries:
            query['asOf'] = today

    def checkpoint(count):
        desk.check(not cancel.is_set(), '已取消工作计划。')
        if progress:
            progress(count, len(queries))

    cards = scenes.cards(queries, data, source, before_read=checkpoint)
    checkpoint(len(cards))
    candidates = []
    for card in cards:
        steps.append(dict(label=card['label'], result=f"{card['total']} 项"))
        for index, item in enumerate(card['rows']):
            rank, reason = scenes.priority(item, today)
            detail = item['detail'].removeprefix(card['label']+' · ')
            entry = dict(scene=card['scene'], label=card['label'], title=item['title'],
                         detail=detail, reason=reason)
            candidates.append((rank, index, entry))
    if plan['mode'] == 'priorities':
        # Ties take the first record from each scene before taking a second.
        candidates.sort(key=lambda c: (c[0], c[1]))
        rows = [r for _, _, r in candidates[:3]]
        label = '今日优先级'
    else:
        rows = [r for _, i, r in candidates if i == 0]
        label = '跨场景简报'
    steps.append(dict(label='按复查日和状态排序' if plan['mode'] == 'priorities' else '按场景汇总',
                      result=f'{len(rows)} 项'))
    revision = fingerprint('voice-plan-v2', today, plan, [card['revision'] for card in cards], rows,
                           data.get('forecastId'), forecast)
    result = dict(label=label, plan=plan, revision=revision, rows=rows, steps=steps,
                  linked='source' in data, today=today, total=sum(c['total'] for c in cards))
    if forecast:
        result.update(label='天气与工作安排', forecastId=data['forecastId'], forecast=forecast)
    desk.check(not cancel.is_set(), '已取消工作计划。')
    return result


def checked(data, source, cancel, forecast):
    ref = data['material']
    desk.check(set(ref) == {'plan', 'revision'} and not data.get('history'),
               '工作计划不能混入其他材料。')
    result = execute(ref['plan'], data, source, cancel, forecast)
    desk.check(result['rows'] and result['revision'] == ref['revision'], '工作进度已变化，请重新执行计划。')
    return result
