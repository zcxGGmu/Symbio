"""Production receipts and live media checks. Never invoke a maker operation or mint URLs."""
import re

import desk
from observation import fingerprint
from . import schema, tasks
from .schema import require

BOUND = ('manuscript', 'quick', 'voice')
CONTENT = ('demo', 'film')
QUICK = {'draft':'分镜草稿', 'running':'制作中', 'error':'制作中断', 'proof':'仅有样片',
         'final':'成片待验收', 'accepted':'成片已验收', 'sent':'成片已回传'}


def bound(state, pid, ref):
    if ref['kind'] not in BOUND:
        return True
    today = desk.date.today().isoformat()
    return any(i['projectId'] == pid and i['ref']['kind'] in ('task', 'handoff')
               and i['ref']['id'] == ref['id'] and i['ref']['scene'] == ref['scene']
               and state.grants.get(i['id'], '') >= today for i in state.data['items'].values())


def receipt(journal, task):
    if not task.get('handoff'):
        return '无协作'
    status = journal.letter(task)['effective']
    require(status in ('已接收', '已回执'), '需先核对协作权限。')
    return status


def checked_film(task, work):
    import production
    production.check_task(task, work)
    production.verify(work)
    return (task['state'] == '已验收' and work['phase'] in ('accepted', 'sent')
            and work.get('acceptRev') and work['acceptRev'] <= task['rev']
            and work['run'] in task['proof'])


def channel_state(task, journal, name, channel):
    import production
    if channel.get('epoch') != task.get('epoch', 1):
        return '母稿已变更'
    if channel.get('video'):
        try:
            child = journal.tasks[channel['video']]
            work = production.load(child['id'])
            require(name != '小红书' and child['parent'] == task['id'] and work['run'] == channel['run']
                    and work['phase'] == 'sent' and receipt(journal, child) == '已回执'
                    and checked_film(child, work))
        except (ValueError, OSError, KeyError, TypeError):
            return '绑定成片待核对'
    if not channel.get('checked') or (name != '小红书' and not channel.get('video')):
        return '平台稿待核对'
    if channel.get('published') and re.fullmatch(r'https://[^\s]+', channel.get('url', '')):
        return '已登记发布'
    return '计划发布' if channel.get('schedule') else '平台稿已核对'


def task_projection(kind, key, journal):
    import production
    from .evidence import projection
    t = journal.tasks[key]
    require(t['scene'] == schema.EVIDENCE[kind] and not t.get('basis') and not t.get('scope'))
    desk.ensure_task(t, journal)
    reply = receipt(journal, t)
    work = production.load(key)
    epoch = t.get('epoch', 1)
    extra = dict(taskRev=t['rev'], makerRev=work['rev'], receipt=reply)
    if kind == 'manuscript':
        profile = production.load(production.PROFILE)
        identity = t.get('identity', 'default')
        require(identity == 'default' or identity in profile.get('profiles', {}))
        channels = {k:channel_state(t, journal, k, v) for k,v in work['channels'].items()}
        extra.update(channels=channels, identity=identity)
        ready = bool(t['text'].strip() and t['state'] == '已验收')
        state = '母稿已验收' if ready else ('母稿待验收' if t['text'].strip() else '待写母稿')
        title = '自媒体母稿'
    else:
        require(work['rev'] > 0 and epoch == work.get('epoch', 1))
        ready = False
        if kind == 'voice':
            title, state = '快速视频试听', '暂无可核对的旁白'
            asset = work['files'].get('voice')
            if asset and work.get('audio') and work.get('shots'):
                path = production.inside('视频工程', key, '导入', asset)
                if path.is_file() and path.stat().st_size > 0:
                    extra['voiceDigest'] = production.render.digest(path)
                    state, ready = '旁白可试听', True
                else:
                    state = '旁白文件缺失'
        else:
            title, state = '快速视频成片', QUICK[work['phase']]
            if work['phase'] == 'running' and not production.active(work):
                state = '制作中断'
            if work['phase'] in ('proof', 'final', 'accepted', 'sent'):
                try:
                    ready = bool(checked_film(t, work))
                    if work['phase'] == 'sent' and reply != '已回执':
                        ready = False
                    if work['phase'] in ('accepted', 'sent') and not ready:
                        state = '验收记录待核对'
                except (ValueError, OSError, KeyError, TypeError):
                    state = '交付文件缺失或已变化'
    stamp = fingerprint(kind, t['rev'], epoch, work, extra, state, ready)
    extra.pop('voiceDigest', None)
    extra.pop('identity', None)
    return projection(kind, key, t['rev'], epoch, state, title+' · '+key[-6:], ready, stamp, **extra)


def content_projection(kind, state, db):
    import studio_content as content
    import studio_demo
    import studio_delivery
    from .evidence import projection
    key, refs = state['projectId'], state['refs']
    title = '内容视频样片' if kind == 'demo' else '内容视频成片'
    label = {'research':'选题研究', 'writing':'文稿制作', 'demo':'样片制作', 'production':'样片已确认，未交付成片',
             'delivered':'交付待核对'}[state['stage']]
    ready = False
    gate = state['approvals'].get(kind)
    if kind in refs:
        doc = content.documents(db, state)[kind]
        try:
            if kind == 'demo':
                for name in ('demo.mp4', 'poster.jpg'):
                    studio_demo.recorded(key, doc, name, fresh=False)
            else:
                for name in studio_delivery.FILES:
                    studio_delivery.recorded(key, doc, name, fresh=False)
            inputs = {k:refs[k] for k in content.PARTS[:content.PARTS.index(kind)+1] if k in refs}
            ready = bool(gate and gate['actor'] == 'user' and gate['inputs'] == inputs
                         and (kind != 'film' or state['stage'] == 'delivered'))
            label = ('样片已本人确认' if kind == 'demo' else '成片已本人验收') if ready else (
                '样片待本人核对' if kind == 'demo' else '成片待本人验收')
        except (ValueError, OSError, TypeError, KeyError):
            label = '交付文件缺失或已变化'
    elif kind == 'film' and 'demo' in refs and 'demo' not in state['approvals']:
        label = '仅有样片，未交付成片'
    return projection(kind, key, state['rev'], state['epoch'], label, title+' · '+key[-6:], ready,
                      fingerprint(kind, state['rev'], refs, gate, label), stage=state['stage'],
                      mediaRev=refs.get(kind), receipt='独立工程不推断协作回执')


def choices(kind, selector, state):
    journal = tasks.load()
    if kind in BOUND:
        item = state.data['items'].get(selector)
        require(item and item['ref']['kind'] in ('task', 'handoff')
                and state.grants.get(selector, '') >= desk.date.today().isoformat(), '请先选择已授权的原任务。')
        return [task_projection(kind, item['ref']['id'], journal)]
    import studio_content as content
    require(kind in CONTENT and not selector)
    with content.database() as db:
        return [dict(content_projection(kind, content.get(db, p['projectId'], journal), db),
                     title=p['title']+' · '+p['projectId'][-6:]) for p in content.projects(db, journal)['projects']]


def read(kind, key):
    journal = tasks.load()
    if kind in BOUND:
        return task_projection(kind, key, journal)
    import studio_content as content
    require(kind in CONTENT)
    with content.database() as db:
        return content_projection(kind, content.get(db, key, journal), db)
