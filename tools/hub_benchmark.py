"""Repeatable offline desktop API benchmark. Only writes to new temporary libraries."""
import argparse
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
TASKS, PROJECTS, EDGES = 1000, 50, 200


def key(i):
    return f'{i:016x}'


def seed(base):
    import desk
    from hub import links, store

    desk.DATA = base
    state = store.State(False)
    data = state.data
    goal = key(1)
    data['goals'][goal] = dict(id=goal, rev=1, title='合成目标', success='核对样稿',
                               rank=1, horizon='', status='进行中', origin=None)
    names = list(desk.SCENES)
    for i in range(TASKS):
        pid, uid, item = key(100+i//20), key(10000+i), key(20000+i)
        scene = names[i % len(names)]
        if i % 20 == 0:
            data['projects'][pid] = dict(id=pid, rev=1, title='合成项目'+pid, goalId=goal,
                ownerScene=scene, brief='', deadlineAt='', status='进行中',
                criteria=[dict(label='本人核对', confirmedAt='')])
        task = dict(id=uid, rev=1, epoch=1, scene=scene, state='进行中', parent='', title='合成任务'+uid,
                    at='2026-01-02T10:00:00+08:00', step=desk.SCENES[scene]['steps'][0],
                    text='合成文本'*50, fields=['示例','','',''], event='本人保存', platforms=[], flags=[],
                    next='', proof='', due='', source='', checks=[], recall=[], used=[], grants=[], fix='', signal='')
        path = desk.folder('任务', uid)
        path.mkdir(parents=True)
        (path/'000001.json').write_text(json.dumps(task, ensure_ascii=False), encoding='utf-8')
        data['items'][item] = dict(id=item, rev=1, projectId=pid, ref=links.source(task),
            observedVersion=dict(rev=1, epoch=1), role='工作', requiredState='已验收',
            estimateMin=15, deadlineAt='', reviewAt='')
        state.grants[item] = '2099-01-01'
        if 1 <= i % 20 <= 4:
            eid = key(30000+i)
            data['edges'][eid] = dict(id=eid, rev=1, projectId=pid, fromItem=key(20000+i-1),
                                      toItem=item, kind='硬依赖', requiredState='已验收')
    assert [len(data[k]) for k in ('items','projects','edges')] == [TASKS,PROJECTS,EDGES]
    store.save(base, state, '1'*32, '2'*64)


def stats(samples):
    values = sorted(samples)
    return dict(n=len(values), **{f'p{p}':round(values[math.ceil(len(values)*p/100)-1], 2)
                                  for p in (50, 95)})


def elapsed(fn):
    start = time.perf_counter()
    value = fn()
    return value, (time.perf_counter()-start)*1000


def worker(mode, base, repeat):
    import desk

    desk.DATA = base
    desk.engine.status = lambda:dict(configured=False)

    def action(op, **kw):
        return desk.action(dict(op=op, practice=False, **kw))

    def home():
        assert len(action('state')['tasks']) == TASKS
        if mode == 'current':
            assert not action('hubAttention')['partial']

    home()
    if not repeat:
        return
    operations = dict(home=home)
    if mode == 'current':
        from hub import store
        page = action('hubProjectOpen')
        assert page['workload']['uniqueWork'] == TASKS
        request = dict(snapshot=page['revision'], projects=[p['id'] for p in page['projects']],
                       scope=page['scope'], constraints=[], minutes=120, scenes=list(desk.SCENES))
        def preview():
            proposal = action('hubPlanPreview', **request)
            assert not proposal['partial'] and proposal['unallocatedMinutes'] == 0
            assert sum(r['end']-r['start'] for k in ('ready','conditional') for r in proposal[k]) == 120
        operations['preview'] = preview
        preview()
    for name, fn in operations.items():
        print(mode, name, stats([elapsed(fn)[1] for _ in range(repeat)]), flush=True)
    if mode == 'current':
        assert store.read(base, False).generation == page['generation']
        action('hubProjectClose', scope=page['scope'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--staged', action='store_true', help='Benchmark git write-tree instead of HEAD')
    parser.add_argument('--disk', type=Path, help='Existing parent for temporary synthetic data only')
    parser.add_argument('--repeat', type=int, default=30)
    parser.add_argument('--cold', type=int, default=5)
    args = parser.parse_args()
    if args.repeat < 1 or args.cold < 1 or not __debug__:
        parser.error('Positive counts and enabled assertions are required')
    with tempfile.TemporaryDirectory(prefix='symbio-perf-') as tmp, \
            tempfile.TemporaryDirectory(prefix='symbio-data-', dir=args.disk) as sample:
        sources = {}
        current = subprocess.check_output(['git','write-tree'], cwd=ROOT, text=True).strip() if args.staged else 'HEAD'
        for mode, revision in [('stable', 'v5.0.0'), ('current', current)]:
            sources[mode] = dest = Path(tmp)/mode
            dest.mkdir()
            with tempfile.TemporaryFile() as archive:
                subprocess.run(['git','archive',revision,'app','dsh-core'], cwd=ROOT, stdout=archive, check=True)
                archive.seek(0)
                subprocess.run(['tar','-xf','-','-C',dest], stdin=archive, check=True)
        base = Path(sample)/'synthetic'
        env = dict(PATH=os.defpath, HOME=tmp, CODEX_HOME=tmp, SYMBIO_HUB_MODE='full')
        os.environ.update(env)
        sys.path.insert(0, str(sources['current']/'app'))
        seed(base)
        print('tasks, projects, edges:', TASKS, PROJECTS, EDGES, 'ms, nearest rank', flush=True)
        for mode, source in sources.items():
            def run(count):
                subprocess.run([sys.executable,'-IB',__file__,'worker',str(source/'app'),
                                mode,str(base),str(count)], env=env, cwd=tmp, check=True)
            print(mode, 'process', stats([elapsed(lambda:run(0))[1] for _ in range(args.cold)]), flush=True)
            run(args.repeat)


if __name__ == '__main__':
    if sys.argv[1:2] == ['worker']:
        if Path(sys.argv[4]).name != 'synthetic' or not Path(sys.argv[4]).parent.name.startswith('symbio-data-'):
            sys.exit('Expected temporary synthetic records')
        sys.path.insert(0, sys.argv[2])
        worker(sys.argv[3], Path(sys.argv[4]), int(sys.argv[5]))
    else:
        main()
