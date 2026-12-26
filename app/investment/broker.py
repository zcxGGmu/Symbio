"""Strict local CSV mapping and non-persistent reconciliation before confirmation."""
import csv
from io import StringIO
import re
import secrets

from desk import check
from . import fingerprint, ledger, vault

FIELDS = {
    'at': '时间 成交日期 成交时间 交易时间 发生日期 日期',
    'time': '时分秒 交易时刻 成交时刻',
    'kind': '类型 买卖标志 买卖方向 业务名称 交易方向 方向',
    'code': '代码 证券代码 股票代码',
    'qty': '股数 数量 成交数量 持仓数量',
    'price': '单价 成交价 成交价格 成本价',
    'fee': '费用 手续费 总费用 佣金',
    'amount': '金额 发生金额',
    'tax': '股息税 红利税',
    'old': '原股数',
    'new': '新股数',
    'reference': '成交编号 成交序号 流水号 合同流水号',
}
KINDS = {'期初现金':'initial', '期初持仓':'opening', '入金':'deposit', '出金':'withdraw',
         '费用':'fee', '买入':'buy', '证券买入':'buy', '卖出':'sell', '证券卖出':'sell',
         '分红':'dividend', '现金分红':'dividend', '拆并股':'split', '退费':'refund'}


def parse(raw):
    check(isinstance(raw,str) and 0<len(raw.encode())<220000 and '\0' not in raw and '\ufffd' not in raw,
          '请检查文件大小和编码，按 200 KB 内分批。')
    reader = csv.reader(StringIO(raw.lstrip('\ufeff'),newline=''), strict=True)
    rows = []
    try:
        for row in reader:
            if not row:
                continue
            check(len(rows)<=1000 and len(row)<=80, '单次限 1000 行，80 列。')
            rows.append((reader.line_num,[s.strip() for s in row]))
    except csv.Error:
        raise ValueError(f'第 {reader.line_num} 行格式有误，请检查引号和分隔符。') from None
    check(len(rows)>1 and len(rows[0][1])>=2, '需要逗号分隔的列标题及至少一条流水。')
    header = rows[0][1]
    check(all(len(h)<=50 for h in header), '列名过长，请检查标题行。')
    return header, rows[1:]


def suggest(header):
    result = {k:next((i for i,h in enumerate(header) if h in labels.split()+[k]),-1)
              for k,labels in FIELDS.items()}
    if '成交时间' in header and '成交日期' in header:
        result.update(at=header.index('成交日期'), time=header.index('成交时间'))
    return dict(header=header, mapping=result)


def convert(values, currency):
    kind = values['kind']
    item = dict(kind=KINDS.get(kind,kind.lower()))
    date = values['at'].replace('/','-')
    if re.fullmatch('[0-9]{8}',date):
        date = date[:4]+'-'+date[4:6]+'-'+date[6:]
    time = values.get('time')
    if time and re.fullmatch('[0-9]{6}',time):
        time = time[:2]+':'+time[2:4]+':'+time[4:]
    if ' ' not in date:
        date += ' '+(time or '00:00:00')
    item['at'] = date+(':00' if date.count(':')==1 else '')
    for field in ('qty','price','fee','amount','old','new','tax'):
        v = values.get(field,'')
        if v:
            item[field] = v.replace(',','') if re.fullmatch(r'\d{1,3}(,\d{3})+(\.\d+)?',v) else v
    code = values.get('code','').upper()
    if code.isascii() and code.isdigit():
        if currency=='HKD':
            code = code.zfill(5)+'.HK'
        elif len(code)==6:
            code += '.SH' if code[0]=='6' else '.BJ' if code[0] in '489' else '.SZ'
    item['code'] = code
    return ledger.normalize(item, currency)


def preview(account, header, rows, mapping):
    check(isinstance(mapping,dict) and mapping.keys()<=FIELDS.keys()
          and all(type(i) is int and -1<=i<len(header) for i in mapping.values()), '列映射有误。')
    indices = {k:i for k,i in mapping.items() if i>=0}
    check({'at','kind'}<=indices.keys() and len(set(indices.values()))==len(indices),
          '请选择时间、类型，每列只使用一次。')
    seen = {e['source']:e['digest'] for e in account['entries'] if 'source' in e}
    occurrences, report, origins = {}, [], {}
    before = ledger.replay(account)
    for line, row in rows:
        info = dict(line=line)
        report.append(info)
        try:
            check(len(row)==len(header), '列数与表头不符，请检查分隔符。')
            values = {k:row[i] for k,i in indices.items()}
            item = convert(values,account['currency'])
            digest = fingerprint(item)
            ref = values.get('reference')
            if ref:
                check(len(ref)<=100 and ref[0] not in '=+-@', '成交编号格式有误。')
                source = fingerprint(['ref',item['at'][:10],ref])
            else:
                occurrences[digest] = occurrences.get(digest,0)+1
                source = fingerprint(['fill',digest,occurrences[digest]])
            info.update(item=item, inferred=not ref)
            if source in seen:
                check(seen[source]==digest, '同日同成交编号内容冲突，请先核对原流水。')
                info['status'] = '重复'
                continue
            seen[source] = digest
            new = ledger.append(account,item)
            new.update(source=source,digest=digest,line=line)
            origins[new['order']] = info
            info['status'] = '新增'
        except ValueError as exc:
            info.update(status='错误',error=str(exc))
    try:
        after = ledger.replay(account)
    except ValueError as exc:
        match = re.match(r'流水 #(\d+)', str(exc))
        if not match or int(match[1]) not in origins:
            raise ValueError('导入将影响已有'+str(exc)) from None
        origins[int(match[1])].update(status='错误',error=str(exc))
        after = None
    diff = []
    if after and not any('error' in r for r in report):
        for key,label in [('cash','现金'),('fees','累计费用'),('realized','已实现')]:
            diff.append([label,before[key],after[key]])
        for code, p in after['positions'].items():
            for key,label in [('qty','股数'),('cost','成本')]:
                previous = before['positions'].get(code,{}).get(key,ledger.ZERO)
                if previous!=p[key]:
                    diff.append([code+' '+label, previous,p[key]])
    return ledger.serial(dict(rows=report,diff=diff,added=len(origins)))


def process(d, account):
    header, rows = parse(d.get('csv'))
    if d['op']=='investLedgerColumns':
        return suggest(header)
    result = preview(account,header,rows,d.get('mapping'))
    session = vault.session(d['token'])
    digest = fingerprint([d['rev'],account['id'],d['csv'],d['mapping']])
    valid = result['added'] and result['diff']
    if d['op']=='investLedgerPreview':
        session.pop('import',None)
        if valid:
            result['permit'] = secrets.token_urlsafe(24)
            session['import'] = (result['permit'],digest)
        return result
    check(valid and session.pop('import',None)==(d.get('permit'),digest),
          '请先解决差异并重新预览，未写入账本。')
