"""Bounded production receipts. Count work only at producer checkpoints."""
from datetime import datetime

from desk import check

KEEP = 10
MAX_STEPS = 48


def now():
    return datetime.now().astimezone().isoformat(timespec='seconds')


def previous(job):
    """Never carry options, source text, model replies or file paths into prior runs."""
    if not job.get('mode') or not job.get('id'):
        return []
    row = {k: job[k] for k in ('id', 'mode', 'state', 'rev', 'epoch', 'result', 'progress') if k in job}
    return [row, *job.get('recent', [])[:KEEP-2]]


def begin(job, prior):
    # Under the exclusive lease a leftover live record has no active owner.
    if prior.get('state') in ('working', 'stopping'):
        prior['state'] = 'interrupted'
        finish(prior)
    job.update(progress=dict(started=now(), steps=[]), recent=previous(prior))


def stamp(job, label, done=None, total=None, unit='', reused=None, version=None):
    check(label and len(label) <= 64 and (done is None or type(done) is int and done >= 0)
          and (total is None or type(total) is int and total > 0 and done is not None and done <= total)
          and (reused is None or type(reused) is int and done is not None and 0 <= reused <= done),
          '制作计数异常。')
    trace = job['progress']
    steps = trace['steps']
    item = dict(label=label, at=now())
    if done is not None:
        item.update(done=done, unit=unit)
    if total is not None:
        item['total'] = total
    if reused is not None:
        item['reused'] = reused
    if version:
        item['revision'] = version['rev']
        trace.update(rev=version['rev'], epoch=version['epoch'])
    if steps and steps[-1]['label'] == label:
        item['at'] = steps[-1]['at']
        steps[-1] = item
    else:
        steps.append(item)
        del steps[:-MAX_STEPS]
    trace['updated'] = now()


def finish(job):
    if 'progress' in job:
        field = 'interruptedAt' if job['state'] == 'interrupted' else 'ended'
        job['progress'][field] = now()


def checkpoint(report, label, *args, **kwargs):
    """A direct renderer with only a text callback need not implement job tracking."""
    if hasattr(report, 'checkpoint'):
        report.checkpoint(label, *args, **kwargs)
