"""Repeatable long-book evaluation. Run directly with --measure for timing and allocation peaks."""
import gc
import json
import statistics
import sys
import time
import tracemalloc
import unittest

from ai_mock import mock_text
from test_books_archive import Fixture
from test_books_epub import b64, package, page

# Document-wide paragraph numbers. Labels are independent of search results.
_NOTES = {
    11:'🌊潮汐表写着六点。', 4601:'请将潮汐表与实测比较。',
    49:'林望接过船桨。', 1039:'摆渡人林叔把船靠岸。', 4081:'老船长仍在等风。',
    211:'The study began.', 2309:'Two studies were repeated.', 4533:'We studied charts.',
    317:'Birds run inland.', 703:'They ran north.', 2101:'One was running south.',
    333:'He wrote the log.', 1901:'The log was written at noon.',
    101:'钟楼的影子刚好落在界碑边。', 3709:'意外发现石钟楼已拆去。',
    104:'石阶旁留有旧刻线。', 1999:'木尺的零点是旧刻线。', 3002:'后文也有旧刻线。',
    812:'岸边的灯依次熄灭。', 4170:'山脚已看不见一丝光亮。',
    199:'The runway is clear.', 302:'Runners rest.',
    1119:'街角杂货铺的林叔从未坐过船。', 2211:'A restudy is due.',
    499:'复核标号 A[2].', 4207:'复核标号 A22.',
}
# Question, query term, reader-provided aliases, relevant paragraph numbers.
_TASKS = [
    ('在哪里核对潮汐预报？', '潮汐表', [], {11, 4601}),
    ('同一个摆渡人还出现在哪些地方？', '林望', ['林叔','老船长'], {49, 1039, 4081}),
    ('研究过程有哪些表述？', 'study', [], {211, 2309, 4533}),
    ('鸟向什么方向奔跑？', 'run', [], {317, 703, 2101}),
    ('日志由谁、何时写下？', 'write', [], {333, 1901}),
    ('钟楼后来怎样了？', '钟楼', [], {101, 3709}),
    ('读到第 1999 段时已有哪些刻度证据？', '旧刻线', [], {104, 1999}),
    ('哪些地方写到了天色变暗？', '天黑', [], {812, 4170}),
    ('查找带符号的标号', 'A[2]', [], {499}),
    ('书中哪里提过冰川？', '冰川', [], set()),
]


def _corpus():
    def part(first):
        rows = []
        for i in range(first, first+2400):
            body = _NOTES.get(i, f'观察记录第{i}号。沿着海岸慢慢走，岩石和沙滩交替出现。'
                              f'清晨记下水温{12+i%13}度，午后再次测量。把两次的偏差留待次日校对。')
            rows.append('<p>'+body+'</p>')
        return page(''.join(rows))
    return b64(package({'O/b.xhtml':part(1), 'O/a.xhtml':part(2401)}))


class LongBook(Fixture):
    def prepare(self):
        item = self.add(_corpus(), format='epub')
        self.assertEqual((item['sectionCount'], item['paragraphCount']), (100, 4800))
        self.key = dict(book=item['book'], version=item['version'], editionRev=item['rev'])
        chapter, row = divmod(1999-1, 48)
        opened = self.call('bookOpen', book=item['book'], version=item['version'], chapter=f'c{chapter+1}')
        self.until = opened['paragraphs'][row]['anchor']
        return item['characters']

    def read(self, expand, i):
        _, term, aliases, _ = _TASKS[i]
        query = dict(self.key, term=term)
        if expand:
            query.update(mode='expand', aliases=aliases)
        if term == '旧刻线':
            query.update(until=self.until)
        return self.call('bookFullSearch', **query)

    def score(self, expand, indexed):
        counts = dict(hits=0, missed=0, extra=0)
        rows = []
        for i, (question, _, _, expected) in enumerate(_TASKS):
            answer = self.read(expand, i)
            self.assertEqual(answer.pop('index')['state'], 'ready' if indexed else 'empty')
            self.assertEqual(answer['total'], len(answer['hits']), question)
            rows.append(answer)
            found = set()
            for hit in answer['hits']:
                a = hit['anchor']
                position = (int(a['chapter'][1:])-1)*48 + hit['ordinal']
                self.assertEqual(hit['word'], _NOTES[position][a['start']:a['end']])
                found.add(position)
            counts['hits'] += len(found & expected)
            counts['missed'] += len(expected - found)
            counts['extra'] += len(found - expected)
        return counts, rows

    def measure(self, expand):
        # Separate clocks from allocation tracing. Retain neither prior answers nor model sessions.
        times = []
        for _ in range(3):
            for i in range(len(_TASKS)):
                start = time.perf_counter()
                self.read(expand, i)
                times.append((time.perf_counter()-start)*1000)
        gc.collect()
        tracemalloc.start()
        try:
            for i in range(len(_TASKS)):
                self.read(expand, i)
            peak = tracemalloc.get_traced_memory()[1]
        finally:
            tracemalloc.stop()
        return dict(medianMs=round(statistics.median(times), 2), peakKiB=round(peak/1024))

    def evaluate(self, timing=False):
        report = dict(characters=self.prepare(), questions=len(_TASKS))
        prior = {}
        with mock_text('') as send:
            for indexed in (False, True):
                if indexed:
                    start = time.perf_counter()
                    for expected in (48, 96, 100):
                        self.assertEqual(self.call('bookIndexBuild', **self.key)['done'], expected)
                    report['buildMs'] = round((time.perf_counter()-start)*1000, 2)
                for expand in (False, True):
                    counts, rows = self.score(expand, indexed)
                    if indexed:
                        self.assertEqual(prior[expand], rows)
                    else:
                        prior[expand] = rows
                    self.assertEqual(counts['hits'] + counts['missed'], 20)
                    if expand:
                        self.assertEqual(counts, dict(hits=18, missed=2, extra=1))
                    if timing:
                        counts.update(self.measure(expand))
                    report[('index' if indexed else 'scan')+('Expand' if expand else 'Exact')] = counts
            send.assert_not_called()
        return report

    def test_long_book_matches_annotations_and_preserves_results(self):
        self.evaluate()


if __name__ == '__main__':
    if '--measure' in sys.argv:
        case = LongBook()
        case.setUp()
        try:
            print(json.dumps(case.evaluate(True), ensure_ascii=False, indent=2))
        finally:
            case.doCleanups()
    else:
        unittest.main()
