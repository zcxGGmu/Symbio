"""Evidence checks for documentary copy. Reject ungrounded outcomes, counts and repeated takes."""
import re
from difflib import SequenceMatcher


def speak(n):
    digits='零一二三四五六七八九'
    if not n:
        return digits[0]
    if n>=100000000:
        return ''.join(digits[int(v)] for v in str(n))
    for v,u in [(10000,'万'),(1000,'千'),(100,'百'),(10,'十')]:
        if n>=v:
            head='' if v==10 and n<20 else speak(n//v)
            return head+u+(('零' if n%v<v//10 else '')+speak(n%v) if n%v else '')
    return digits[n]


def mandarin(line):
    def number(m):
        n=m[0]
        if len(n)==4 and line[m.end():].startswith('年'):
            return ''.join('零一二三四五六七八九'[int(c)] for c in n)
        return speak(int(n))
    return re.sub(r'[0-9]{1,10}',number,line)


def unsupported(source, line):
    for phrase in re.findall(r'[一二两三四五六七八九十百千1234567890]+(?:倍|成|年后|年前|分钟|小时|公里)',line):
        if phrase not in source and phrase not in mandarin(source):
            return True
    if '规模' in source:
        for part in re.split('[，。？！；]',line):
            if re.search('未必|无法|不等|不代表|不是|不能|并非|不知道|不清楚|并不|不一定|未公布|没有',part):
                continue
            if re.search('[千百万人0-9]',part) and re.search('[千百萬万]|[0-9]{3}',part):
                if re.search('报名|冲线|跑了|参加了|跑完|完赛|实际|报了|出发|站上|人跑',part):
                    return True
    for term in ('折返','同时出发','分流点','起跑时间','终点不一样','终点不同','普遍认为','全程终点','终点相同','两条赛道','同一终点',
                 '没人记录','没人统计','我看到','我采访','亲眼','我在现场','我的朋友','我问他','我问她','我听见','亲口','亲身'):
        if term in line and term not in source:
            return True
    for amount in re.findall('近([0-9]+)',source):
        n=speak(int(amount))
        if re.search('(?:'+amount+'|'+n+')[余多]',line):
            return True
    return False


def unique_lines(source, body, history):
    seen=re.split('[。？！]',history)
    out=[]
    for line in re.findall(r'[^。！？]+[。！？]+[”」]?',body):
        text=mandarin(line).strip()
        key=text.rstrip('！。？”')
        if len(key)<5 or unsupported(source,line) or any(len(s)>9 and SequenceMatcher(None,key,s).ratio()>.79 for s in seen):
            continue
        seen.append(key)
        out.append(text)
    return ''.join(out)
