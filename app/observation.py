"""Read-only video review signals. Called under desk.LOCK, never schedules work."""
import hashlib
import json

from learning import norm


def fingerprint(*parts):
    data = json.dumps(parts, ensure_ascii=False, separators=(',', ':')).encode()
    return hashlib.sha256(data).hexdigest()


def groups(journal, practice, details=False):
    for pattern, tasks in journal.suggestion_groups():
        # Keep the exact source selection of the existing proposal workflow.
        # A mixed group with a transfer needs human review in the regular UI.
        if pattern['scene'] != 'video' or any(t.get('parent') for t in tasks):
            continue
        key = fingerprint('video-v1', practice, tasks[0].get('scope', ''), norm(pattern['topic']))
        # Cosmetic saves change rev but should not raise a new invitation.
        # Include *all* members even when the proposal shows only the latest five.
        members = sorted(fingerprint(key, t['id'], t.get('epoch', 1)) for t in tasks)
        revision = fingerprint(key, members, [(t['id'], t['rev']) for t in tasks])
        item = dict(key=key, members=members, revision=revision)
        if details:
            item.update(pattern=pattern, records=[
                dict(title=t['title'], signal=t['signal'], fix=t.get('fix', ''), rev=t['rev'])
                for t in tasks[:5]
            ])
        yield item


def matches(journal, practice, revision, sources, topic):
    return any(item['revision'] == revision and item['pattern']['sources'] == sources
               and item['pattern']['topic'] == topic
               for item in groups(journal, practice, details=True))
