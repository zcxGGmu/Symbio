"""Private joins over existing, versioned local observations. Never fetch or enroll a symbol."""
from datetime import timedelta
from decimal import Decimal
import json
import re

import desk
import invest_brief
import invest_filings
import invest_store as store
from . import alerts, as_of, fingerprint, ledger, portfolio, vault

CODE = re.compile(r'(?<![0-9A-Za-z])(?:[0-9]{6}\.(?:SH|SZ|BJ)|[0-9]{5}\.HK)(?![0-9A-Za-z])')
NAMES = {'event':'公开披露','report':'财报摘要','signal':'异动提醒','gap':'资料缺口','task':'任务复查','idea':'判断复查'}


def linked_tasks(day):
    """Only an explicit exchange-qualified symbol can establish a link."""
    result = {}
    for task in desk.records('任务'):
        if task['scene']!='invest' or task['state'] in ('搁置','已验收'):
            continue
        codes = set(CODE.findall(' '.join([task['title'],task['source'],*task['fields']]).upper()))
        if len(codes)==1:
            key = next(iter(codes))
            result.setdefault(key,[]).append(dict(id=task['id'],rev=task['rev'],title=task['title'],
                due=task['due'],ready=bool(task['due'] and task['due']<=day)))
    return {code:sorted(rows,key=lambda t:(t['due'] or '9999',t['id'])) for code,rows in result.items()}


def item(code,kind,key,title,at,score,evidence,**fields):
    return dict(id=fingerprint([code,kind,key]),code=code,kind=kind,title=title,
                at=at,score=score,evidence=evidence,**fields)


def disclosures(db,code,now):
    files = invest_filings.catalogue(db,code)
    since = (now-timedelta(days=30)).date().isoformat()
    for row in db.execute("""SELECT ident,payload FROM events WHERE code=? AND
            (ident LIKE 'cn-%' OR ident LIKE 'hk-%' OR ident LIKE 'period-%' OR ident LIKE 'ex-%'
             OR ident LIKE 'manual-%')
            ORDER BY published DESC,ident LIMIT 300""",(code,)):
        versions = store.event_versions(code,row['ident'],json.loads(row['payload']))
        doc = as_of(versions,now)
        if not doc:
            continue
        if row['ident'].startswith('manual-') and doc['kind']!='订阅':
            continue
        meta = doc['evidence']
        changed = meta['revision']>1
        if (meta['visible'][:10] if changed else doc['date'])<since:
            continue
        listing = next(invest_filings.listings(dict(code=code,events=[doc])),None)
        file = next((f for f in files if listing and f['created']<=now.isoformat()
                     and all(f.get(k)==v for k,v in listing.items())),None)
        kind = {'财报':'report','订阅':'news'}.get(doc['kind'],'event')
        focus = bool(invest_brief.IMPACT.search(doc['title']) or listing and listing['report'])
        points = 70 if changed else 46 if focus else 35 if kind=='report' else 14
        external = listing['url'] if listing else ''
        evidence = [dict(doc,code=code)]
        if changed:
            evidence.append(dict(versions[meta['revision']-2],code=code))
        yield item(code,kind,[meta['version'],file and file['digest']],doc['title'],meta['visible'],
                   points,evidence,changed=changed,file=file,url=external,
                   basis='原披露出现修订' if changed else '业绩或重点事项' if focus else NAMES.get(kind,'本机资讯'))


def signals(db,code,now,disclosed):
    since = (now-timedelta(days=7)).isoformat()
    for row in db.execute("""SELECT * FROM notes WHERE kind='signal' AND code=? AND created BETWEEN ? AND ?
                              ORDER BY created DESC,rowid DESC LIMIT 50""",(code,since,now.isoformat())):
        signal = alerts.check_signal(row)
        if signal['ack']:
            continue
        packet = signal['packet']
        remaining = []
        for part in packet['items']:
            parent = disclosed.get(part['inputs'][0]['evidence']['version']) if part['kind']=='event' else None
            if parent:
                parent['alert'] = packet['id']
            else:
                remaining.append(part)
        if remaining:
            entry = item(code,'signal',signal['version'],packet['question'],packet['created'],
                         min(55,packet['score']+20),remaining,alert=packet['id'],
                         basis='、'.join(x['title'] for x in remaining))
            if signal.get('review'):
                entry['analysis'] = {k:signal['review'][k] for k in ('items','result')}
            yield entry


def associate(card,holdings,weight,tasks,pin,day):
    reasons = [card['basis']]
    if holdings:
        reasons.append('持有 · '+str(len(holdings))+' 个子账户')
        card['score'] += 40
        if weight is not None:
            reasons.append('全账户仓位 '+weight+'%')
            card['score'] += min(int(Decimal(weight)),25)
    else:
        reasons.append('自选观察 · 当前未持有')
    if pin:
        reasons.append('自选置顶')
        card['score'] += 8
    if tasks:
        reasons.append('关联投资任务 '+str(len(tasks))+' 项')
        card['score'] += 15 if any(t['ready'] for t in tasks) else 4
    if card['at'][:10]==day:
        card['score'] += 12
    card.update(reasons=reasons,held=bool(holdings),holdings=holdings,tasks=tasks)
    return card


def order(cards):
    cards.sort(key=lambda x:x['id'])
    cards.sort(key=lambda x:(x['score'],x['at']),reverse=True)


def scan(db,book,*,include_checks=False):
    from . import theses, wire, impact
    now = store.clock()
    day = now.date().isoformat()
    watched = {r['code']:r['name'] for r in db.execute(
        "SELECT code,name FROM instruments WHERE active=1 AND kind='stock' ORDER BY code")}
    settings = store.watch_settings(db)
    values = portfolio.report(db,book,day)
    held = {}
    for account in values['accounts']:
        for p in account['positions']:
            if Decimal(p['qty'])>0:
                held.setdefault(p['code'],[]).append(dict(account=account['id'],refs=p['refs']))
    pending = linked_tasks(day)
    active = {}
    for idea in theses.latest(book):
        active.setdefault(idea['code'],[]).append(idea)
    cards,errors = [],0
    market = []
    if 'news' in book.get('dailyPrefs',{}).get('sources',['news']):
        try:
            market = wire.market(db,now)
        except (ValueError,KeyError,TypeError,IndexError):
            errors += 1
    muted_codes = set()
    for code in sorted(set(watched)|set(held)|set(active)):
        rules = alerts.tracker(db,code)['rules']
        muted = rules['mute']>now.isoformat()
        if muted:
            muted_codes.add(code)
        related = pending.get(code,[])
        entries = []
        if not muted and code in watched:
            try:
                entries.extend(disclosures(db,code,now))
                by_version = {c['evidence'][0]['evidence']['version']:c for c in entries}
                entries.extend(signals(db,code,now,by_version))
                if market:
                    entries.extend(impact.leads(db,code,now,market,code in held,active.get(code,[])))
            except (ValueError,KeyError,TypeError,IndexError):
                errors += 1
                entries = []
        if code in held and not entries:
            reason = ('未在公开行情库跟踪' if code not in watched else '已静音公开提醒' if muted
                      else '未读到可核验的近期公开材料')
            entries.append(item(code,'gap',reason,reason,day,10,[],basis='仅提示覆盖缺口，未联网补采'))
        for task in related:
            if task['ready']:
                entries.append(item(code,'task',[task['id'],task['rev']],task['title'],task['due'],
                                    64,[task],basis='投资任务到期'))
        for idea in active.get(code,[]):
            if idea['due']<=day:
                entries.append(item(code,'idea',idea['digest'],idea['logic'],idea['due'],105,
                                    idea['source']['evidence'],basis='本人设定的复查日已到',idea=idea['id']))
        for card in entries:
            card['name'] = watched.get(code,'')
            card['theses'] = [dict(id=i['id'],version=i['version'],logic=i['logic'],due=i['due'],
                                   measure=i['measure'],failure=i['failure'],topic=i['topic'])
                              for i in active.get(code,[]) if card.get('idea',i['id'])==i['id']]
            if card['theses'] and card['kind']!='idea':
                card['score'] += 12
                card['basis'] += ' · 有跟踪判断'
            cards.append(associate(card,held.get(code,[]),values['weights'].get(code),related,
                                   settings.get(code,{}).get('pin'),day))
            if code not in watched and code not in held:
                card['reasons'][1]='仅跟踪判断 · 未持有'
    order(cards)
    result = dict(day=day,items=cards,held=len(held),watched=len(watched),errors=errors)
    if include_checks:
        from . import thesis_review
        result['checks'] = thesis_review.queue(db,book,now,active,watched,held,values['weights'],muted_codes)
        result['tracking'] = sum(map(len,active.values()))
    return result


def action(d):
    from . import personal_daily
    with store.connect() as db:
        db.execute('BEGIN')
        book = ledger.read_book(d,vault.read(db))
        result = personal_daily.dashboard(db,book)
        vault.session(d['token'])
        return result
