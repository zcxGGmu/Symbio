"""Request-local reverse references for the personal review UI. Never sent to an AI."""
from collections import defaultdict, deque
import re

import desk
import knowledge as lib
import learning
import review


class ImpactIndex:
    """Build once per request, with optional shelf and journal snapshots from the same zone."""

    def __init__(self, rows=None, journal=None):
        self._root = desk.root()
        self._edges = defaultdict(set)
        self._cards = {}
        self._runs = {}
        self._notes = {}
        with desk.LOCK:
            self._journal = journal if journal is not None else desk.journal()
            if rows is None:
                rows = lib.listing({})['rows']
            self._docs = {r['id']: r for r in rows if not r.get('trashed')
                          and r['state'] not in ('已撤回', '已忽略')}
            for row in self._docs.values():
                if not row.get('sources'):
                    continue
                node = ('reports', row['id'])
                self._cards[node] = dict(id=row['id'], title=row['title'], folder=row['subject'])
                for ref in row['sources']:
                    self._link_material(ref, node)
            self._index_notes()
            self._index_work()

    def _material(self, ref):
        # Shelf revisions include renames and annotations. Evidence pins version + epoch.
        row = self._docs.get(ref['id'])
        if (row and ref.get('version') == row['version']
                and ref.get('epoch') == row.get('epoch', 1)):
            return ('reports', row['id'])

    def _link_material(self, ref, child):
        node = self._material(ref)
        if not node:
            return
        if not ref.get('run'):
            self._edges[node].add(child)
            return
        # A study belongs to one document but may quote other documents. Other
        # studies or ordinary excerpts of the same document must remain independent.
        key = ref['id']
        if key not in self._runs:
            self._runs[key] = {run['id']: run['refs'] for run in lib.read(key).get('runs', [])}
        for part in self._runs[key].get(ref['run'], []):
            parent = self._material(part)
            if parent:
                self._edges[parent].add(child)

    def _index_notes(self):
        for path in review.storage().glob('*.json'):
            if not re.fullmatch('[0-9a-f]{16}', path.stem):
                continue
            try:
                n = review.load(path)
                ref = n.get('evidence') or n.get('research')
                if not ref:
                    continue
                key = n['id']
                node = ('notes', key)
                self._link_material(ref, node)
                self._notes[key] = (n['topic'], n.get('contentRev', 1))
                self._cards[node] = dict(id=key, title=n['title'] or '未命名笔记')
            except (OSError, KeyError, ValueError, TypeError):
                continue

    def _link_basis(self, item, child):
        ref = item.get('basis') or {}
        if ref.get('kind') == 'knowledge':
            self._link_material(ref, child)
        elif ref.get('kind') == 'note':
            key = ref['id']
            # Starring a note increases rev without invalidating its content.
            if self._notes.get(key) == (ref['scope'], ref.get('contentRev', 1)):
                self._edges['notes', key].add(child)

    def _index_work(self):
        j = self._journal
        for t in j.tasks.values():
            if t['scene'] != 'review':
                continue
            node = ('tasks', t['id'])
            self._cards[node] = dict(id=t['id'], title=t['title'], state=t['state'])
            self._link_basis(t, node)
            for ref in t.get('recall', []):
                m = j.mem.get(ref['id'])
                if m and m['scene'] == 'review' and m['rev'] == ref['rev']:
                    self._edges['memories', m['id']].add(node)
        for m in j.mem.values():
            if m['scene'] != 'review' or m['status'] not in ('候选', '有效'):
                continue
            node = ('memories', m['id'])
            # learning.label falls back to private rule text, which must stay off this list.
            self._cards[node] = dict(id=m['id'], title=m.get('topic') or '未命名记忆')
            self._link_basis(m, node)
            for ref in learning.refs(m):
                task = j.tasks.get(ref['id'])
                if task and task['scene'] == 'review' and task['state'] == '已验收' and learning.same(ref, task):
                    self._edges['tasks', task['id']].add(node)

    def impact(self, row):
        desk.check(desk.root() == self._root, '资料区已切换，请重新核对。')
        result = dict(notes=[], reports=[], tasks=[], memories=[])
        root = self._material(dict(id=row['id'], version=row['version'], epoch=row.get('epoch', 1)))
        if not root:
            return result
        seen = {root}
        queue = deque([root])
        while queue:
            for node in self._edges.get(queue.popleft(), ()):
                if node in seen:
                    continue
                seen.add(node)
                queue.append(node)
                group, key = node
                card = self._cards[node]
                if group == 'memories' and 'state' not in card:
                    card['state'] = self._journal.assess(self._journal.mem[key])[0]
                result[group].append(dict(card))
        for group in result.values():
            group.sort(key=lambda item: (item['title'], item['id']))
        return result


def impact(row, index=None):
    return (index if index is not None else ImpactIndex()).impact(row)
