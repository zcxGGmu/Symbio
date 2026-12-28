"""Research runs in the video's data zone. No automatic model invocation or account access."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
import hashlib
import json
import re
import threading
from urllib.parse import urlsplit

from desk import check, ident, uid
import desk
from studio_content import database, encode, fields, integer, zone
import studio_discovery
import studio_sources

OPS = {'makerContentResearchDeepPreview':'rev actionId',
       'makerContentResearchDeepStart':'rev actionId approved grant',
       'makerContentResearchStart': 'rev actionId approved', 'makerContentResearchGet': 'run',
       'makerContentResearchCancel': 'run', 'makerContentResearchMark': 'run item mark'}
RUNNING = 'running'
FINISHED = ('ready', 'partial')
# These are editorial prompts, not evidence. Never infer an independent witness from a second listing.
FRAMES = [
    ('科学自然', '动物|卫星|火箭|探测|航天|物种|恐龙|宇宙|海洋|科考|生态保护|研究发现|气候|鲟|候鸟|天文|实验室|量子|深海|考古',
     '这一步最难在哪里', '把关键过程画成三步，标出最容易失败的一环。', '核对原始研究或项目公告，找出限制条件和失败案例。'),
    ('出行城市', '高铁|地铁|飞机|航空|列车|交通|公路|铁路|机场|大桥|车站|跨海|航线|公共交通|城墙',
     '从起点到终点，什么变了', '沿一条真实路线画出前后变化，从一个乘客或居民的视角讲成本和时间。', '核实通行日期、线路和实际状态，区分规划、试运行与正式启用。'),
    ('体育', '比赛|竞速|冠军|赛季|联赛|马拉松|世界杯|女团|男团|夺冠|判罚|跑者|乒超|球员',
     '决定结果的细节是什么', '先定格一个关键瞬间，再倒回赛前，沿时间线对照规则和结果。', '找赛事方规则原文和当事人说法，标出仍有争议的部分。'),
    ('生活', '天气|冬季|跨年|气温|冷空气|降温|寒冷|暴雪|暖气|供暖|食品|早餐|消费|洗涤|超市|家电|插座|家居|月薪|工时|加班',
     '和普通人的一天有什么关系', '从一个日常场景切入，用两种不同条件做对照，核算时间和成本。', '核对适用地区、样本与前提，寻找结论不成立的情形。'),
    ('数码出行', '汽车|门把手|比亚迪|辅助驾驶|新能源|车企|自动驾驶|电动车|智驾|新车|座舱|轿车|续航',
     '实际用起来有什么不同', '用一次完整的用车场景，对比宣传参数和真实操作步骤。', '查原厂规格、适用版本和独立测试，区分承诺与已交付功能。'),
    ('文化娱乐', '导演|电影|纪录片|艺术|博物馆|藏品|遗址|古城|非遗|文化|电视剧|收视率|乐队|展览|文旅|景区|游客|游戏|剧集|演唱会',
     '镜头之外还有什么故事', '从一件实物或一处场景展开，找出幕后取舍与观众看到的差别。', '核对创作者或机构原文，确认引用与画面使用权限。'),
    ('人工智能', '智能体|大模型|人工智能|机器人|生成式|openai|agent|claude|gpt|gemini|llm|deepseek|机器学习|(?<![a-z])ai(?![a-z])',
     '换一个任务还成立吗', '先展示最引人注意的结果，再设置一个最小对照，拆解输入、限制和失败边界。', '回到原始报告，核对版本、任务设定和可复现性。'),
    ('科技', '手机|芯片|半导体|计算机|电脑|显卡|硬件|鸿蒙|软件|开源|耳机|屏幕|发布会|linux|apple|windows|developer|code|github|python',
     '谁最能感到变化', '选一项真实任务，展示旧流程和新流程各自的步骤与代价。', '核对版本、官方变更和普通使用者的反例。'),
    ('产业商业', '市场|销量|企业|商业|行业|公司|外贸|产能|订单|产业|园区|出口|生产|工厂|制造|营收|品牌|零售',
     '沿着产业链看，谁在买单', '追踪一件产品或一笔订单，从供给、需求到终端价格逐层拆解。', '核实统计口径、时间区间和相反趋势，避免把个案推及全行业。'),
    ('国际观察', '大使|美国|法国|古巴|德国|英国|以色列|俄罗斯|乌克兰|欧盟|联合国|外交|日本|国际|意大利|非洲',
     '把各方说法放回时间线', '用地图定位，按时间还原各方表态，区分已经发生的事和仍在讨论的假设。', '对读不同立场的原始发布，分开报道、评论和预测。'),
    ('公共议题', '回应|争议|辟谣|规定|通知|政策|发文|违法|调查|标准|制度|公共|管理办法|教育|学校|高校',
     '原始记录能说明什么', '对照最早报道、正式回应与最新进展，把仍无答案的问题单独标出。', '核对发布主体、适用范围和后续更正。'),
    ('社会观察', '.*', '哪些细节值得追下去', '从最早可查的记录开始，把起因、变化和影响串成一条可视化时间线。', '寻找第二个独立来源，分清事实、推测和转述。')
]
TERMS = {'ai': '人工智能|大模型|智能体|机器学习|chatgpt|openai|deepseek|claude|agent',
         '人工智能': 'ai|大模型|智能体|机器学习|agent', '科技': '科技|人工智能|数码出行|科学自然',
         '旅游': '文旅|景区|游客|旅行', '交通': '出行城市|高铁|民航|地铁',
         '汽车': '数码出行|新能源|智驾', '商业': '产业商业|创业|零售|营收'}
AVOID = re.compile('遗体|心梗|身亡|去世|猝死|坠亡|受害者|遇难|性侵|自杀|未成年|致癌|传闻|网传|网红|疑似恋情|新冠|抗衰|'
                   'cryptoanalysis|cryptanalysis|collision attacks|exploit|0-day|攻击教程|漏洞利用', re.I)


def fingerprint(s):
    return hashlib.sha256(encode(s).encode()).hexdigest()[:24]


def normalize(s):
    return ''.join(re.findall(r'[a-z0-9\u4e00-\u9fff]+', s.casefold()))


def grams(title):
    t = normalize(title)
    return {t[i:i+2] for i in range(len(t)-1)}


def matched(phrase, content):
    terms = re.split(r'[\s，、×+|/]+', phrase.casefold())
    return any(term and (term in content or any(x in content for x in TERMS.get(term, '').split('|') if x))
               for term in terms)


def editorial(row, category, hook, angle, verify):
    subject = row['title']
    if len(subject) > 42:
        clauses = re.split(r'[，。：？！；]', subject)
        subject = next((x for x in clauses if 9 <= len(x) <= 40), subject[:55])
    question = hook if hook.endswith('线') else hook+'？'
    title = subject if '?' in subject or '？' in subject else subject.rstrip('。！')+'｜'+question
    return dict(title=title, category=category, angle=angle, question=verify, seconds=480)


def candidates(rows, profile, previous, now, pool_size=32):
    groups, seen = [], set()
    counts = dict(raw=len(rows), duplicate=0, excluded=0, unrelated=0, filtered=0)
    for row in rows:
        title = row['title']
        line = (title+' '+row['summary']).casefold()
        if len(normalize(title)) < 4 or AVOID.search(title):
            counts['filtered'] += 1
            continue
        if any(x.casefold() in line for x in profile['excluded']):
            counts['excluded'] += 1
            continue
        frame = next(f for f in FRAMES if re.search(f[1], title, re.I))
        interests = [x for x in profile['directions'] if matched(x, line+' '+frame[0])]
        if not interests and profile['directions']:
            counts['unrelated'] += 1
            continue
        sig = grams(title)
        if row['url'] in seen:
            counts['duplicate'] += 1
            continue
        seen.add(row['url'])
        # Use uncommon adjacent character pairs to avoid collapsing different events in one industry.
        joined = next((g for g in groups if 2*len(sig & g['sig']) >= .63*(len(sig)+len(g['sig']))), None)
        if joined:
            counts['duplicate'] += 1
            if len(joined['rows']) < 4:
                joined['rows'].append(row)
            continue
        groups.append(dict(rows=[row], sig=sig, frame=frame, interests=interests))
    scored = []
    for g in groups:
        news = g['rows']
        primary = news[0]
        key = fingerprint(normalize(primary['title']))
        previous_hit = key in previous or any(fingerprint(x['url']) in previous for x in news)
        positions = [x['rank'] for x in news if x['rank']]
        rank = min(positions) if positions else None
        time = max((x['published'] for x in news if x['published']), default='')
        age = max(0, (now-datetime.fromisoformat(time)).total_seconds()/3600) if time else None
        points = dict(interest=min(24, len(g['interests'])*12),
                      trend=max(2, 32-rank) if rank else 0,
                      freshness=max(1, 24-int(age)) if age is not None else 0,
                      detail=10 if any(len(x['summary']) >= 30 for x in news) else 0,
                      listings=min(10, 5*(len({urlsplit(x['sourceUrl']).hostname for x in news})-1)),
                      chinese=9 if re.search('[一-龥]', primary['title']) else 0,
                      repeat=-20 if previous_hit else 0)
        category, _, hook, angle, verify = g['frame']
        if category == '社会观察':
            points['general'] = -9
        scored.append(dict(id=key, evidence=news, interests=g['interests'], factors=points,
                           score=sum(points.values()), repeat=previous_hit,
                           **editorial(primary, category, hook, angle, verify)))
    # Greedy diversity: penalise a repeated category, domain or substantially overlapping headline.
    pool, categories, sources, recent = [], {}, {}, []
    while scored and len(pool) < max(pool_size, profile['count']):
        def utility(x):
            evidence = x['evidence'][0]
            source = urlsplit(evidence['sourceUrl']).hostname
            penalty = 18*categories.get(x['category'], 0)+7*sources.get(source, 0)
            sig = grams(evidence['title'])
            if any(len(sig & other) >= .35 * min(len(sig), len(other)) for other in recent):
                penalty += 24
            return x['score']-penalty
        chosen = max(scored, key=utility)
        scored.remove(chosen)
        channel = urlsplit(chosen['evidence'][0]['sourceUrl']).hostname
        categories[chosen['category']] = categories.get(chosen['category'], 0)+1
        sources[channel] = sources.get(channel, 0)+1
        recent.append(grams(chosen['evidence'][0]['title']))
        pool.append(chosen)
    return pool, counts


def tables(db):
    db.execute('''CREATE TABLE IF NOT EXISTS topic_runs (
        id TEXT PRIMARY KEY, action TEXT UNIQUE NOT NULL, rev INTEGER, started TEXT,
        state TEXT, data TEXT, day TEXT)''')
    db.execute('''CREATE TABLE IF NOT EXISTS topic_marks (
        run TEXT, item TEXT, mark TEXT, PRIMARY KEY(run,item))''')


def exists(db):
    return db is not None and db.execute("SELECT 1 FROM sqlite_master WHERE name='topic_runs'").fetchone()


def previous_ids(db, skip):
    result = set()
    for row in db.execute("SELECT data FROM topic_runs WHERE id!=? AND state IN ('partial','ready') ORDER BY rowid DESC LIMIT 14", (skip,)):
        for t in json.loads(row[0])['topics']:
            result.add(t['id'])
            result.update(fingerprint(e['url']) for e in t['evidence'])
    return result


def get(db, key):
    ident(key)
    row = db.execute('SELECT * FROM topic_runs WHERE id=?', (key,)).fetchone() if exists(db) else None
    check(row, '未找到此资料区的选题记录。')
    run = json.loads(row['data'])
    check(run['practice'] is zone() and run['id'] == key, '选题记录与资料区不符。')
    return run


def save(db, run):
    if run['state'] != RUNNING:
        for private in ('articles', 'notes', 'grant'):
            run.pop(private, None)
    db.execute('UPDATE topic_runs SET data=?,state=? WHERE id=?', (encode(run), run['state'], run['id']))


def listing(db, wanted):
    history = []
    if exists(db):
        history = [dict(x) for x in db.execute('SELECT id,state,started,rev FROM topic_runs ORDER BY rowid DESC LIMIT 50')]
    run = get(db, wanted or history[0]['id']) if wanted or history else None
    if run:
        run['marks'] = dict(db.execute('SELECT item,mark FROM topic_marks WHERE run=?', (run['id'],)))
        for private in ('pool', 'articles', 'notes', 'grant', 'once'):
            run.pop(private, None)
    return dict(history=history, run=run)


def reserve(db, config, action, now, day=''):
    tables(db)
    rev = config['rev']
    check(config['scope'], '请至少启用一个来源。')
    for row in db.execute('SELECT id,action,started,state,rev FROM topic_runs WHERE action=? OR state=?',
                          (action, RUNNING)):
        if row['state'] == RUNNING and now-datetime.fromisoformat(row['started']) > timedelta(minutes=12):
            old = get(db, row['id'])
            old.update(state='review_failed' if old.get('sent') else 'interrupted', error='上次研究超时，未交付。')
            save(db, old)
            if row['action'] == action:
                return row['id'], False
        elif row['action'] == action:
            check(row['rev'] == rev, '动作已用于其他版本。')
            return row['id'], False
        else:
            raise ValueError('此资料区已有研究在运行，请查看进度。')
    if day:
        prior = db.execute("SELECT id FROM topic_runs WHERE day=? AND state NOT IN ('failed','interrupted') LIMIT 1",
                           (day,)).fetchone()
        if prior:
            return prior[0], False
    key = uid()
    run = dict(id=key, practice=zone(), started=now.isoformat(timespec='seconds'), state=RUNNING,
               rev=rev, value=config['value'], scope=config['scope'], reports=[], topics=[], day=day)
    db.execute('INSERT INTO topic_runs VALUES(?,?,?,?,?,?,?)',
               (key, action, rev, run['started'], RUNNING, encode(run), day))
    return key, True


def cancelled(db, run):
    if get(db, run['id'])['state'] != RUNNING:
        return True
    if studio_sources.current(db)['rev'] != run['rev']:
        run.update(state='obsolete', error='来源或方向已变更，已停止使用本轮结果。', topics=[])
        save(db, run)
        return True
    return False


def collect(key, practice, fetch=None, now=None):
    old = zone()
    desk.ZONE.practice = practice
    try:
        with database() as db:
            run = get(db, key)
            previous = previous_ids(db, key)
        rows = []
        fetch = fetch or studio_discovery.fetch
        # Bound active downloads and check cancellation before submitting any more sources.
        with ThreadPoolExecutor(max_workers=5) as pool:
            for i in range(0, len(run['scope']), 5):
                with database(create=True) as db:
                    if cancelled(db, run):
                        return
                for report, result in pool.map(fetch, run['scope'][i:i+5]):
                    run['reports'].append(report)
                    rows.extend(result)
                with database(create=True) as db:
                    if cancelled(db, run):
                        return
                    save(db, run)
        now = now or datetime.now().astimezone()
        deep = run.get('editorMode') in ('dsh', 'codex')
        choices, counts = candidates(rows, run['value'], previous, now, pool_size=80 if deep else 32)
        if deep and choices:
            import studio_inquiry
            run.update(pool=choices, counts=counts)
            studio_inquiry.process(run)
            return
        wanted = run['value']['count']
        run.update(ended=now.isoformat(timespec='seconds'), pool=choices, counts=counts,
                   topics=choices[:wanted], method='本地筛选')
        status = 'ready' if len(choices) >= wanted else 'partial' if choices else 'empty'
        if not any(x['status'] == 'ok' for x in run['reports']):
            status = 'failed'
        with database(create=True) as db:
            if not cancelled(db, run):
                run['state'] = status
                save(db, run)
    except Exception:
        with database(create=True) as db:
            run = get(db, key)
            if run['state'] == RUNNING:
                run.update(state='review_failed' if run.get('sent') else 'failed', error='采集或存储中断，未确认任何题目。请重新运行。')
                save(db, run)
        raise
    finally:
        desk.ZONE.practice = old


def start(d):
    preview = d['op']=='makerContentResearchDeepPreview'
    deep = preview or d['op']=='makerContentResearchDeepStart'
    check(preview or d['approved'] is True, '需要先确认本轮公开来源范围。')
    token = d['actionId']
    check(isinstance(token, str) and re.fullmatch('[a-f0-9]{32}', token), '操作编号无效。')
    with database(create=not preview) as db:
        config = studio_sources.current(db)
        check(integer(d['rev'], 0) == config['rev'], '范围已更改，请刷新后重新预览。')
        if deep:
            import studio_inquiry as inquiry
            plan = inquiry.single(config, token)
            grant, runtime, instructions = inquiry.permission(plan)
            if preview:
                return dict(grant=grant,runtime=runtime,instructions=[instructions,inquiry.RESEARCH,inquiry.EDIT])
            check(grant == d['grant'], '本轮授权或模型已变化，请重新核对。')
        key, fresh = reserve(db, config, token, datetime.now().astimezone())
        if deep and fresh:
            run = get(db,key)
            run.update(editorMode='dsh',scheduleVersion=0,phase='collecting',sent=0,grant=grant,once=token)
            save(db,run)
    if fresh:
        threading.Thread(target=collect, args=(key, zone()), daemon=True, name='video-research-'+key).start()
    with database() as db:
        return listing(db, key)


def topic(db, run_id, item):
    run = get(db, run_id)
    check(run['state'] in FINISHED, '没有可以立项的有效选题。')
    choice = next((x for x in run['topics'] if x['id'] == item), None)
    check(choice, '选题已变化，请刷新。')
    return run, choice


def action(d):
    op = d['op']
    fields(d, 'op scene practice '+OPS[op])
    if op in ('makerContentResearchStart','makerContentResearchDeepStart','makerContentResearchDeepPreview'):
        return start(d)
    if op == 'makerContentResearchGet':
        with database() as db:
            data = listing(db, d['run'])
        current = data['run']
        if (current and current['state'] == RUNNING and
                datetime.now().astimezone()-datetime.fromisoformat(current['started']) > timedelta(minutes=12)):
            with database(create=True) as db:
                old = get(db, current['id'])
                if old['state'] == RUNNING:
                    old.update(state='review_failed' if old.get('sent') else 'interrupted',
                               error='研究超时，未交付。已发送的编审不自动重复扣费。')
                    save(db, old)
                return listing(db, d['run'])
        return data
    with database(create=True) as db:
        if op == 'makerContentResearchCancel':
            run = get(db, d['run'])
            check(run['state'] == RUNNING, '本轮已结束。')
            run.update(state='cancelled', error='已停止后续采集，已发出的请求返回后会被丢弃。')
            save(db, run)
        else:
            topic(db, d['run'], d['item'])
            check(d['mark'] in ('收藏', '稍后', '忽略', ''), '未知选题标记。')
            db.execute('INSERT OR REPLACE INTO topic_marks VALUES(?,?,?)', (d['run'], d['item'], d['mark']))
        return listing(db, d['run'])
