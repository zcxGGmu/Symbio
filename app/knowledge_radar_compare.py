"""Conservative text cues for local review. A cue never decides which claim is true."""
from collections import defaultdict
from decimal import Decimal
import re
import unicodedata

BREAK = re.compile(r'(?<=[。！？!?；;])|(?<=\.)(?=\s|$)|[\r\n]+')
LEAD = re.compile(r'^(?:(?:上次|本次|这次|上轮|本轮|上期|本期|上周|本周|上月|本月|旧版|新版|此前|目前|当前|'
                  r'原先|最新|实测|复测|实验结果显示|结果显示|报告显示|实测结果|上次结论|结论|勘误)\s*[:：,，]?\s*|'
                  r'(?:the|previously|currently|now|previous|current|new|updated|observed|measured)\s+)+')
# Keep qualifiers like "登录"/"注册" and "p95"/"mean" in the metric key.
METRIC = re.compile(
    r'(?:率|耗时|延时|时延|延迟|时长|用时|响应时间|执行时间|吞吐量|内存占用|峰值内存|'
    r'成本|费用|开销|满意度|准确度|精度|覆盖度|人数|独立完成|接受协助|'
    r'\b(?:rate|accuracy|(?:recall|precision)(?:@\d{1,3})?|latency|delay|response time|duration|runtime|throughput|'
    r'memory usage|peak memory|cost|coverage|p(?:50|90|95|99)|f1(?: score)?))$')
NUMBER = re.compile(
    r'(?P<metric>[^:;,。!?]{1,60}?)\s*(?:[:=]|为|是|达(?:到)?|约为|测得|录得|(?:降|升|增|提高|提升|下降|降低|增加|减少|修正)(?:至|到|为)|'
    r'\b(?:is|was|reached|stood at|measured at|rose to|fell to|increased to|decreased to))?\s*'
    r'(?P<num>\d{1,9}(?:\.\d{1,6})?)\s*'
    r'(?P<unit>%|percent|ms|milliseconds?|s|seconds?|min|minutes?|h|hours?|kb|mb|gb|qps|tokens?/s|'
    r'毫秒|秒|分钟|小时|人|次|元|美元|条/秒|/\d{1,6})')
UNITS = {'percent':'%', '毫秒':'ms', 'millisecond':'ms', 'milliseconds':'ms',
         '秒':'s', 'second':'s', 'seconds':'s', '分钟':'min', 'minute':'min', 'minutes':'min',
         '小时':'h', 'hour':'h', 'hours':'h'}
PEOPLE = re.compile(r'(?:(\d{1,6})\s*人(?:中|里)?\s*(?:有|共)?\s*)?(\d{1,6})\s*人\s*(独立完成[^,;\d]{0,24})')
GROUP = re.compile(r'(?:^|,)\s*([^,]{1,16}(?:组|数据集|训练集|测试集|验证集)|(?:in )?(?:group|cohort) [a-z0-9-]+)\s*(?=,)')
UNCERTAIN = re.compile(r'是否|能否|或许|可能|预计|预测|假设|建议|目标|至少|至多|上限|下限|'
                       r'\b(?:may|might|if|target|expected|forecast|goal|threshold|at least|at most)\b|[<>≤≥~≈]')


def measurement(clause):
    match = PEOPLE.fullmatch(clause)
    if match:
        if not match[1]:
            return match[3], '人', Decimal(match[2])
        if 0 <= int(match[2]) <= int(match[1]) and int(match[1]):
            return match[3], '/'+match[1], Decimal(match[2])
    m = NUMBER.fullmatch(clause)
    if not m:
        return
    name = m['metric'].strip()
    if not METRIC.search(name) or name in ('率', 'rate'):
        return
    value = Decimal(m['num'])
    unit = UNITS.get(m['unit'], m['unit'])
    if unit.startswith('/'):
        if not name.endswith(('率', '独立完成', 'accuracy', 'rate', 'recall', 'precision')):
            return
        if not int(unit[1:]) or value > int(unit[1:]):
            return
    return name, unit, value


# Require equality of the rest of the statement, including its subject and object.
ZH = re.compile(r'(并不|没有|不能|无法|不会|未能|不再|未|不|无)(支持|适合|允许|需要|可用|稳定|可靠|'
                r'有效|显著|提高|提升|增加|改善|降低|减少|影响|改变|优于|超过|达到|通过|完成|'
                r'保留|启用|使用|发现|验证|成立|起作用|有帮助|有用|效)')
EN = re.compile(r"\b((?:is|are|was|were|can|will|should|could|has|have) not|cannot|"
                r"(?:does|do|did) not)\s+([a-z]+)\b")


def affirm(text):
    zh = ZH.search(text)
    if zh:
        if zh[1] == '无' and zh[2] != '效':
            return
        predicate = '有效' if zh[0] == '无效' else zh[2]
        for modal in ('', '能', '能够', '会', '可以', '可'):
            yield text[:zh.start()] + modal + predicate + text[zh.end():], zh[0]
    en = EN.search(text)
    if en:
        aux, word = en[1].split()[0], en[2]
        if aux == 'does':
            verb = word + ('es' if word.endswith(('ch', 'sh', 's', 'x')) else 's')
        elif aux == 'did':
            verb = word + ('d' if word.endswith('e') else 'ed')
        elif aux == 'do':
            verb = word
        else:
            verb = ('can' if aux == 'cannot' else aux) + ' ' + word
        yield text[:en.start()] + verb + text[en.end():], en[0]


def extract(text):
    values = defaultdict(dict)
    claims = {}
    for line in BREAK.split(text):
        quote = line.strip()
        if not quote or quote.endswith(('?', '？')) or len(quote) > 480:
            continue
        s = unicodedata.normalize('NFKC', quote).casefold().rstrip('。.!;')
        s = LEAD.sub('', ' '.join(s.split()))
        s = re.sub(r'\s*\[\d+(?::[a-z]?\d+)?\]', '', s)
        s = re.sub(r"\b(is|are|was|were|do|does|did|could|should|has|have)n['’]t\b", r'\1 not', s)
        s = re.sub(r"\bcan['’]t\b", 'cannot', s)
        if not s or UNCERTAIN.search(s):
            continue
        claims.setdefault(s, quote)
        groups = tuple(GROUP.findall(s))
        for clause in s.split(','):
            item = measurement(LEAD.sub('', clause.strip()))
            if item:
                metric, unit, value = item
                values[metric, unit, groups].setdefault(value, quote)
    return values, claims


def compare(before, after):
    if not isinstance(before, str) or not isinstance(after, str):
        return None
    old, left = extract(before)
    new, right = extract(after)
    for key, values in old.items():
        other = new.get(key)
        if len(values) != 1 or not other or len(other) != 1 or values.keys() == other.keys():
            continue
        metric, unit, _ = key
        a, b = next(iter(values)), next(iter(other))
        return dict(kind='number', label=f'{metric}出现 {a}{unit} 与 {b}{unit}，请核对口径',
                    before=values[a], after=other[b])
    for first, second in ((left, right), (right, left)):
        for claim, quote in first.items():
            for opposite, cue in affirm(claim):
                if opposite in second and claim not in second and opposite not in first:
                    a, b = (quote, second[opposite]) if first is left else (second[opposite], quote)
                    return dict(kind='stance', label=f'同一表述出现“{cue}”，请核对条件', before=a, after=b)
    return None
