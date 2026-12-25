"""Conservative checks. A lack of warnings never means a draft is correct."""
import re
from decimal import Decimal

# Only explicit positive pairs sharing a named unit. Never assume calendar order.
PAIR=re.compile(r'(营业收入|营收|净利润|期末应收账款|期末应收|应收账款|经营现金流)\s*分别为\s*'
                r'([0-9]{1,15}(?:\.[0-9]{1,8})?)\s*(亿元|万元|元)?\s*(?:和|与|及|、)\s*'
                r'([0-9]{1,15}(?:\.[0-9]{1,8})?)\s*(亿元|万元|元)(?=\s*(?:[。，,；;！!？?\n]|$))')

def pair_checks(raw):
    checks=[]
    for m in PAIR.finditer(raw):
        title,a,u,b,v=m.groups()
        if (u and u!=v) or Decimal(a)==0:continue
        delta=(Decimal(b)-Decimal(a))*100/Decimal(a)
        percent=f'{delta:.2f}'.rstrip('0').rstrip('.')
        checks.append(f'按原文顺序复算{title}，若两数口径相同，变化率为（{b} − {a}）÷ {a} ≈ {percent}%。请核对期序与单位（{v}），标为同比前须确认是相邻两年的相同期间。')
        if len(checks)>=6:break
    return checks

def audit(t):
    raw='\n'.join(t['fields'])+'\n'+t['next']
    out=t['text']
    key=t['scene']
    flags=[]
    if key=='review':
        if re.search('停止|取消|放弃',out):
            flags.append('请确认停止的是无效做法，保留本人仍希望达成的目标。')
        if re.search('导致|主因|肯定是|必然|延迟|未执行',out):
            flags.append('草稿含因果判断。若只有前后两次观察，请改为“可能”并注明混杂因素。')
        if not t['fields'][3] and re.search('未执行|没有执行|已经执行',out):
            flags.append('未单列上次行动记录，不能由空白推断是否执行。')
    elif key=='inspiration':
        for quote in re.findall(r'“([^”]+)”',out):
            if quote not in raw:
                flags.append('请核对引号里的内容。材料中找不到这段原话，若是新联想，请单独标明。')
                break
    elif key=='read':
        if '反例' in out:
            flags.append('反例应当削弱原主张。换一种说法支持原主张的例子，不能算作反例。')
        for ref in sorted(set(re.findall(r'第\s*\d+\s*页',out))):
            if ref not in raw: flags.append('材料里找不到 '+ref+'，请核对版本和页码。')
        if '转述' in raw or not t['source']:
            flags.append('请保留转述标记。重复作者的主张不能当成独立证据。')
    elif key=='invest':
        if out:flags.extend(pair_checks(raw))
        if '周转' in out and not ('平均应收' in raw and '赊销' in raw):
            flags.append('缺少明确的平均应收和赊销净额。不得把营收除以期末应收直接称为标准应收周转率。')
        if '同比' in out: flags.append('逐年核对同比的上年基数。没有前一年的观察值时，增速未知，不能写成 0%。')
        if not t['source']: flags.append('缺少可回查的原始披露位置，不能据此执行交易。')
    elif key=='video':
        times=re.findall(r'(?<![0-9:])(?:(\d{1,2}):)?(\d{1,3}):(\d{2})(?![0-9:])',out)
        if any(int(ss)>59 or (h and int(mm)>59) for h,mm,ss in times):
            flags.append('发现非法的分秒值，如 0:60 应写作 1:00。')
        duration=re.search(r'(\d{1,3}|两|二|一|三|四|五|十)\s*分钟',raw)
        if times and duration:
            v=duration[1]
            target=60*(int(v) if v.isdigit() else {'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'十':10}[v])
            end=max(int(h or 0)*3600+int(mm)*60+int(ss) for h,mm,ss in times)
            if end!=target: flags.append(f'材料首个时长为 {target} 秒，草稿最晚时间码为 {end} 秒。如为完整分镜，请检查缺段或超时。')
        if not re.search('许可|授权|自制|自有|原创|公有领域',raw):
            flags.append('尚无清楚的素材权利记录。“未发布”不能证明有权使用。')
    elif key=='media':
        if not t['fields'][1]:flags.append('请补充出处和素材授权。')
        if '已发布' in out and not t.get('source'):flags.append('请核实作品链接或标识。')
    elif key=='career':
        if re.search(r'(未提及|不详|未说明|无资料|未知|不明确).{0,18}(通过|符合|满足)',out):
            flags.append('有缺失条件被列为通过的可能。通勤、薪资、排班和资格未说明时应列为待问。')
        if '白班' in raw and '轮班' in raw: flags.append('材料同时出现白班与轮班。若只接受白班而岗位必须轮班，属于冲突，不应列为通过。')
    elif key=='film':
        found=re.findall(r'(?i)S(\d{1,2})E(\d{1,3})',raw)
        bounds=re.search(r'(\d{1,3})\s*(?:至|到|[-~～])\s*(\d{1,3})\s*集',raw)
        if found and bounds and len({a for a,b in found})==1:
            lo,hi=map(int,bounds.groups())
            missed=sorted(set(range(lo,hi+1))-{int(b) for a,b in found})
            if lo<=hi: flags.append('按材料的首个集号范围与同季 SxxExx 编号，未匹配集号为 '+('、'.join(map(str,missed[:25])) if missed else '无')+'。同集多版保留，需核实范围。')
        else: flags.append('缺集需核对同季的完整目录和实际清单，不能从最大集号反推。')
    elif key=='radar':
        if re.search('未实付|(?:尚无|暂无|没有|未见|缺少)实付|未付款|未付费|未成交',raw):
            flags.append('尚无实付证据。询价只说明意向，不能计入收入或复购。')
        if not re.search('停止|放弃|暂停|止损|退出',out):flags.append('需要补上实验到期后停止的条件。')
        if re.search('缺值|缺失|未知|无进展',out):flags.append('缺失的工时或成本不可当作零。把“无进展”改为有期限、能清点的停止条件。')
        if re.search('小时|工时',raw):flags.append('请核实可用工时与需求出现频率是否混写。')
    return flags
