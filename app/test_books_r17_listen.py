"""R17 listening study. No playback. Optional macOS probe uses a constant sentence only."""
import re
import sys
import unittest

from ai_mock import mock_text
from test_books_archive import Fixture
from test_books_epub import b64, package, page


LINE = '清晨六时，水位上升。'


def cues(selection):
    """Anchors only, no retained text. A segmentation example for these Chinese samples."""
    spans = []
    for row in selection['paragraphs']:
        a = row['anchor']
        for m in re.finditer(r'[^。！？]*[。！？]+|[^。！？]+$', row['text']):
            spans.append(dict(a, start=a['start'] + m.start(), end=a['start'] + m.end()))
    return spans


class Follow:
    """A late callback must never advance a new selection or a stopped session."""
    def __init__(self, call, key):
        self.call, self.key = call, key
        self.stop()

    def stop(self):
        self.pending, self.token = [], None

    def start(self, selection, index):
        self.stop()
        spans = cues(selection)
        if type(index) is not int or not 0 <= index < len(spans):
            raise ValueError('请重新选句。')
        self.pending = spans[index:]
        return self.advance(None)

    def advance(self, token):
        if token is not self.token or not self.pending:
            return None
        a = self.pending.pop(0)
        try:
            source = dict(self.key, chapter=a['chapter'], revision=a['revision'], scope=[a['block']])
            self.call('bookSelection', **source, question='听读选文', anchors=[a])
            row = self.call('bookLocate', **source, anchor=a)
        except ValueError:
            self.stop()
            raise
        self.token = object()
        return self.token, a, row['text']


class Listening(Fixture):
    def setUp(self):
        super().setUp()
        raw = package({'O/b.xhtml': page('<p>🌊序。' + LINE * 2 + '未选。</p>'),
                       'O/a.xhtml': page('<p>石阶仍湿。后文。</p>')})
        item = self.add(b64(raw), format='epub')
        self.key = dict(book=item['book'], version=item['version'])
        anchors = [self.call('bookOpen', **self.key, chapter=c)['paragraphs'][0]['anchor']
                   for c in ('c1', 'c2')]
        self.call('bookMarkSave', **self.key, chapter='c1', revision=anchors[0]['revision'], editionRev=1,
                  rev=0, anchors=[anchors[0]], kind='highlight', thought='私密想法')
        self.selection = self.call('bookSelection', **self.key, question='听读选文', chapter='c1',
                                   revision=anchors[0]['revision'], scope=['c1/p1', 'c2/p1'],
                                   anchors=[dict(anchors[0], start=3, end=3+len(LINE)*2),
                                            dict(anchors[1], end=5)])
        self.player = Follow(self.call, dict(self.key, editionRev=1))

    def test_repeat_jump_stop_no_progress_or_private_content(self):
        before = self.snap()
        with mock_text('') as send:
            first, a, text = self.player.start(self.selection, 0)
            self.assertEqual((a['start'], text), (3, LINE))
            second, b, text = self.player.advance(first)
            self.assertEqual((b['start'], text), (3 + len(LINE), LINE))
            self.assertIsNone(self.player.advance(first))
            third, c, text = self.player.advance(second)
            self.assertEqual((c['chapter'], text), ('c2', '石阶仍湿。'))
            self.assertIsNone(self.player.advance(third))
            token, *_ = self.player.start(self.selection, 0)
            resumed, *cue = self.player.start(self.selection, 1)
            self.assertEqual(cue, [b, LINE])
            self.assertIsNone(self.player.advance(token))
            self.player.stop()
            self.assertIsNone(self.player.advance(resumed))
            self.assertEqual(self.snap(), before)
            send.assert_not_called()

    def test_unavailable_source_aborts_before_next_sentence(self):
        for bad in (-1, 3, False):
            with self.assertRaises(ValueError):
                self.player.start(self.selection, bad)
        token, *_ = self.player.start(self.selection, 0)
        self.call('bookArchive', **self.key, rev=1, archived=True)
        with self.assertRaises(ValueError):
            self.player.advance(token)
        self.assertEqual(self.player.pending, [])
        self.call('bookArchive', **self.key, rev=2, archived=False)
        with self.assertRaises(ValueError):
            self.player.start(self.selection, 0)


def probe():
    """Manual local experiment on macOS with Python 3.9, never open an audio device."""
    import wave
    import subprocess
    import tempfile
    from pathlib import Path

    times = []
    with tempfile.TemporaryDirectory() as tmp:
        for rate in (150, 210):
            path = Path(tmp) / (str(rate) + '.wav')
            subprocess.run(['/usr/bin/say', '-v', 'Tingting', '-r', str(rate), '--data-format=LEI16@22050', '-o', str(path)],
                           input=LINE.encode(), check=True, timeout=20)
            with wave.open(str(path), 'rb') as stream:
                duration = stream.getnframes() / stream.getframerate()
                signal = stream.readframes(stream.getnframes())
                if duration <= 0 or len(set(signal)) < 16:
                    raise ValueError('未检出有效语音信号。')
                print(rate, round(duration, 3), 'seconds', stream.getframerate(), 'Hz')
                times.append(duration)
    if times[0] <= times[1]:
        raise ValueError('未观察到加速。')


if __name__ == '__main__':
    if sys.argv[1:] == ['--probe']:
        probe()
    else:
        unittest.main()
