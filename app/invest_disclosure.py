"""Company releases and cumulative accounts, kept separate from hand-entered quarters."""
from datetime import datetime, timedelta, date
from functools import lru_cache
from html import unescape
import json
import math
import re
import subprocess
from urllib.parse import urlencode

import desk
import invest_store as store

HKEX = 'https://www1.hkexnews.hk'
EM = 'https://datacenter.eastmoney.com/securities/api/data/v1/get?'
UNITS = {'CNY','HKD','USD','EUR','GBP','JPY','SGD','AUD','CAD','TWD'}


def text(s):
    return unescape(re.sub(r'<[^>]+>', ' ', s)).strip()


@lru_cache(maxsize=2)
def hk_codes(day):
    rows = store.fetch(HKEX+'/ncms/script/eds/activestock_sehk_c.json')
    return {r['c']: int(r['i']) for r in rows}


def notices(code, now):
    num, market = store.symbol(code)
    if market == 'HK':
        sid = hk_codes(now.date()).get(num)
        desk.check(sid, '未匹配披露易编号')
        url = HKEX+'/search/titleSearchServlet.do?'+urlencode(dict(
            lang='ZH',category=0,market='SEHK',searchType=1,documentType=-1,t1code=-2,t2Gcode=-2,
            t2code=-2,stockId=sid,fromDate=(now-timedelta(days=120)).strftime('%Y%m%d'),
            toDate=now.strftime('%Y%m%d'),sortDir=0,sortBy='DateTime',rowRange=40))
        for row in json.loads(store.fetch(url)['result'])[:40]:
            if num not in re.findall(r'\b\d{5}\b',row['STOCK_CODE']):
                continue
            link = row['FILE_LINK']
            if not re.fullmatch(r'/listedco/listconews/[A-Za-z0-9_./-]+',link) or '..' in link:
                continue
            stamp = datetime.strptime(row['DATE_TIME'],'%d/%m/%Y %H:%M')
            yield 'hk-'+str(int(row['NEWS_ID'])), stamp, text(row['TITLE']), HKEX+link, '港交所披露易'
    else:
        url = 'https://np-anotice-stock.eastmoney.com/api/security/ann?'+urlencode(
            dict(sr=-1,page_size=40,page_index=1,ann_type='A',stock_list=num))
        for row in store.fetch(url)['data']['list'][:40]:
            if not any(x['stock_code']==num for x in row['codes']):
                continue
            ident = row['art_code']
            if not re.fullmatch('AN[0-9]+',ident):
                continue
            stamp = datetime.strptime(row['display_time'][:19],'%Y-%m-%d %H:%M:%S')
            link = 'https://data.eastmoney.com/notices/detail/'+num+'/'+ident+'.html'
            yield 'cn-'+ident, stamp, text(row['title']), link, '东方财富 · 公司公告'


def announcements(code, now):
    out = {}
    for key, stamp, title, url, source in notices(code,now):
        if not title or stamp.replace(tzinfo=store.CN)>now:
            continue
        out[key] = dict(kind='公司',source=source,date=str(stamp.date()),time=stamp.strftime('%H:%M'),
                        title=title[:280],url=url,text='仅同步公告标题与发布时间，内容及影响请核对原文。')
    return out


def reports(code, name, size, columns='ALL'):
    query = urlencode(dict(reportName=name, columns=columns, filter='(SECUCODE="'+code+'")',
                           pageSize=size,sortColumns='REPORT_DATE',sortTypes='-1',source='F10',client='PC'))
    rows = store.fetch(EM+query)['result']['data']
    return [r for r in rows if r['SECUCODE']==code]


def accounts(code, now):
    hk = code.endswith('.HK')
    # In the HK overview CURRENCY may be the trading currency. Only accept the
    # unit for the same accounting period from the original-currency income table.
    units = {}
    if hk:
        for row in reports(code,'RPT_HKF10_FN_INCOME',480,'SECUCODE,START_DATE,REPORT_DATE,CURRENCY_CODE'):
            units.setdefault((row['START_DATE'],row['REPORT_DATE']),set()).add(row['CURRENCY_CODE'])
    rows = reports(code,'RPT_HKF10_FN_MAININDICATOR' if hk else 'RPT_F10_FINANCE_MAINFINADATA',10)
    keys = ('OPERATE_INCOME','HOLDER_PROFIT','NETCASH_OPERATE') if hk else (
        'TOTALOPERATEREVE','PARENTNETPROFIT','NETCASH_OPERATE_PK')
    out = {}
    for row in rows:
        end = date.fromisoformat(row['REPORT_DATE'][:10])
        if hk:
            currencies = units.get((row['START_DATE'],row['REPORT_DATE']),set())
            if len(currencies)!=1:
                continue
            unit = next(iter(currencies))
            start = date.fromisoformat(row['START_DATE'][:10])
            stamp = now.strftime('%Y-%m-%d %H:%M')
        else:
            unit = row['CURRENCY']
            start = end.replace(month=1,day=1)
            stamp = max(row['NOTICE_DATE'],row.get('UPDATE_DATE') or '')[:10]+' 23:59'
        numbers = [row.get(k) for k in keys]
        if unit not in UNITS or not start<=end<=now.date() or not all(
                type(n) in (int,float) and math.isfinite(n) for n in numbers):
            continue
        if not str(end)<=stamp[:10]<=str(now.date()):
            continue
        values = [round(n/1e8,6) for n in numbers]
        basis = '港股缺少准确公告时点，按本机首次见到此版本的时间记录。' if hk else '按披露与更新日期的较晚者，保守取当日末。'
        doc = dict(kind='财报',date=stamp[:10],time=stamp[11:],source='东方财富 · 累计财报',
                   title=str(end)+' 截至期末累计业绩',term=str(end),start=str(start),unit=unit,data=values,
                   text=f'{start} 至 {end} 累计，单位为亿 {unit}。营收 {values[0]}，归母净利润 {values[1]}，经营现金流 {values[2]}。'+basis)
        out['period-'+str(end)] = doc
    return out


def sync(code):
    store.symbol(code)
    with store.connect() as db:
        desk.check(db.execute("SELECT 1 FROM instruments WHERE code=? AND kind='stock'",(code,)).fetchone(),
                   '请先同步股票日线。')
    result = {}
    for key, collect in [('notices',announcements), ('accounts',accounts)]:
        try:
            rows = collect(code,store.clock())
            for doc in rows.values():
                store.event_payload(doc)
        except (ValueError, TypeError, KeyError, IndexError, AttributeError, OSError,
                ArithmeticError, subprocess.TimeoutExpired):
            result[key] = None
            continue
        with store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            for uid, doc in rows.items():
                previous = db.execute('SELECT payload FROM events WHERE code=? AND ident=?',(code,uid)).fetchone()
                if previous and key=='accounts':
                    old = json.loads(previous[0])
                    if all(doc[k]==old.get(k) for k in ('start','data','unit')):
                        continue
                    # Do not backdate a revision to the period's original release.
                    doc.update(date=str(store.clock().date()),time=store.clock().strftime('%H:%M'))
                db.execute('INSERT OR REPLACE INTO events VALUES(?,?,?,?,?)',
                           (code,uid,doc['date']+' '+doc['time'],doc['source'],json.dumps(doc,ensure_ascii=False)))
            result[key] = len(rows)
    return result
