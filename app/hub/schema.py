"""Logical records shared by local edits and the strict backup reader."""
from datetime import date, datetime
import re

from scenes import SCENES

KINDS = ('goals', 'projects', 'availability')
GOAL_STATES = ('进行中', '暂停', '已归档')
PROJECT_STATES = ('草稿', '进行中', '暂停', '待验收', '已完成', '已归档')


def require(ok, message='中枢记录格式、版本或关联不正确。'):
    if not ok:
        raise ValueError(message)


def keys(row, names):
    require(isinstance(row, dict) and set(row) == set(names.split()))


def identifier(value):
    require(isinstance(value, str) and re.fullmatch('[a-f0-9]{16}', value))


def integer(value, low=1, high=2**53-1):
    require(type(value) is int and low <= value <= high, '请核对整数范围。')


def text(value, size, optional=False):
    require(isinstance(value, str) and '\0' not in value and value == value.strip()
            and (optional or value) and len(value) <= size, '请核对必填内容与文字长度。')


def day(value):
    require(type(value) is str and date.fromisoformat(value).isoformat() == value, '日期无效。')


def instant(value):
    require(type(value) is str and re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?[+-]\d\d:\d\d', value)
            and datetime.fromisoformat(value).utcoffset() is not None, '请明确截止日期、时刻和时区。')


def origin(ref):
    keys(ref, 'scene id rev')
    require(ref['scene'] in SCENES)
    identifier(ref['id'])
    integer(ref['rev'])


def validate(data, grants):
    """Reject dangling internal references. External records are resolved only with a grant."""
    require(isinstance(data, dict) and set(data) == set(KINDS))
    ids, eligible = set(), set()
    for rows in data.values():
        require(isinstance(rows, dict))
        for key, row in rows.items():
            identifier(key)
            require(key not in ids and isinstance(row, dict) and row.get('id') == key)
            integer(row.get('rev'))
            ids.add(key)
    ranks = set()
    for g in data['goals'].values():
        keys(g, 'id rev title success rank horizon status origin')
        text(g['title'], 100)
        text(g['success'], 600)
        text(g['horizon'], 80, True)
        require(g['status'] in GOAL_STATES)
        integer(g['rank'])
        ranks.add(g['rank'])
        if g['origin'] is not None:
            origin(g['origin'])
            eligible.add(g['id'])
    require(ranks == set(range(1, len(data['goals'])+1)), '目标顺序不完整。')
    for p in data['projects'].values():
        keys(p, 'id rev goalId title ownerScene brief deadlineAt criteria status')
        require(p['status'] in PROJECT_STATES)
        text(p['title'], 100)
        text(p['brief'], 1200, True)
        if p['deadlineAt'] != '':
            instant(p['deadlineAt'])
        draft = p['status'] in ('草稿', '已归档')
        require(p['goalId'] in data['goals'] or (draft and p['goalId'] == ''), '请选择主目标。')
        require(p['ownerScene'] in SCENES or (draft and p['ownerScene'] == ''), '请选择主责场景。')
        require(isinstance(p['criteria'], list) and len(p['criteria']) <= 40 and (draft or p['criteria']),
                '请填写 1 到 40 条验收条件。')
        labels = set()
        for c in p['criteria']:
            keys(c, 'label confirmedAt')
            text(c['label'], 200)
            require(c['label'] not in labels, '验收条件不能重复。')
            labels.add(c['label'])
            if c['confirmedAt'] != '':
                instant(c['confirmedAt'])
            else:
                require(p['status'] != '已完成', '还有验收条件尚未确认。')
    dates = set()
    for a in data['availability'].values():
        keys(a, 'id rev localDate tz minutes reservedMin')
        day(a['localDate'])
        require(a['localDate'] not in dates)
        dates.add(a['localDate'])
        require(type(a['tz']) is str and re.fullmatch(r'[+-](?:0\d|1[0-4]):[0-5]\d', a['tz']))
        integer(a['minutes'], 0, 1440)
        integer(a['reservedMin'], 0, a['minutes'])
    require(isinstance(grants, dict) and grants.keys() <= eligible)
    for until in grants.values():
        day(until)
