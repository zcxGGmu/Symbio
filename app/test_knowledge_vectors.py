"""Deterministic tests of the local encoder protocol. No model, compiler or network required."""
import base64
import json
import struct
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import knowledge_vectors as vectors


def payload(*values, language='zh-Hans', revision=1):
    data = struct.pack('<%df' % len(values), *values)
    return [language, revision, base64.b64encode(data).decode()]


class Vectors(unittest.TestCase):
    def test_batches_preserve_language_revision_order_and_missing_items(self):
        left, right = payload(1, 0), payload(.6, .8)
        answers = [left, right, payload(-1, 0), payload(1, 0, language='en'),
                   payload(1, 0, revision=2), payload(1, 0, 0), None]
        with patch.object(vectors, '_request', return_value=answers):
            rows = vectors.encode(['观测记录'] * len(answers))
        a, b, opposite, english, newer, larger, missing = rows
        self.assertIsInstance(a, bytes)
        self.assertAlmostEqual(vectors.cosine(a, a), 1)
        self.assertAlmostEqual(vectors.cosine(a, b), .6)
        self.assertAlmostEqual(vectors.cosine(a, opposite), -1)
        self.assertIsNone(missing)
        for other in (english, newer, larger, missing, None, b'', 'text', 42):
            self.assertIsNone(vectors.cosine(a, other))
            self.assertIsNone(vectors.cosine(other, a))

    def test_bad_payload_and_corrupt_stored_bytes_are_not_scores(self):
        good = payload(1, 0)
        bad = [payload(0, 0), payload(0, 2), payload(float('nan')), payload(float('inf')),
               payload(1, language='xx'), payload(1, revision=True), payload(1, revision=0),
               ['en', 1, '???'], {}, [[], 1, ''], ['en', 1, 'YQ==']]
        with patch.object(vectors, '_request', return_value=[good, *bad]):
            vector, *invalid = vectors.encode(['test'] * (len(bad)+1))
        self.assertEqual(invalid, [None] * len(bad))
        for damaged in (vector[:-1], vector + b'x', b'bad!' + vector[4:],
                        vector[:-4] + struct.pack('<f', float('nan'))):
            self.assertIsNone(vectors.cosine(damaged, damaged))
            self.assertIsNone(vectors.cosine(vector, damaged))

    def test_unbounded_input_with_failed_middle_batch_and_no_invalid_text_sent(self):
        batches = []

        def run(cmd, *, input, **kwargs):
            request = json.loads(input)
            self.assertEqual(request['op'], 'encode')
            texts = request['snippets']
            batches.append(texts)
            if len(batches) == 2:
                raise OSError('unavailable')
            return SimpleNamespace(returncode=0, stdout=json.dumps([payload(1)] * len(texts)).encode())

        size = vectors.LIMIT
        texts = [None, '', '  ', '\ud800', '文'*410] + ['sample']*(size*2)
        with patch.object(vectors, '_helper', return_value=('local', None)), \
             patch('subprocess.run', side_effect=run):
            rows = vectors.encode(iter(texts))
        self.assertEqual([len(b) for b in batches], [size, size, 1])
        self.assertEqual(batches[0][0], '文'*400)
        self.assertEqual([bool(v) for v in rows], [False]*4 + [True]*size + [False]*size + [True])

    def test_optional_helper_and_legacy_scores(self):
        with patch.object(vectors, '_helper', return_value=None):
            self.assertEqual(vectors.encode(['中文', 'English']), [None, None])
            self.assertEqual(vectors.similarities('query', ['text']), [None])
        with patch.object(vectors, '_request', return_value=[.9, True, 2, -1] * 32):
            scores = vectors.similarities('query', ['text'] * 129)
        self.assertEqual(scores, [.9, None, None, -1.] * 32 + [None])

    def test_model_key_binds_available_revisions_without_loading_text(self):
        self.addCleanup(vectors.model_key.cache_clear)
        def key(response):
            vectors.model_key.cache_clear()
            with patch.object(vectors, '_request', return_value=response) as request:
                value = vectors.model_key()
                self.assertEqual(value, vectors.model_key())
                request.assert_called_once_with(dict(op='models'))
                return value
        metadata = [['zh-Hans', 1, 640], ['en', 1, 512]]
        original = key(metadata)
        self.assertEqual(key(metadata), original)
        for response in (None, [], [['zh-Hans', 2, 640], ['en', 1, 512]],
                         [['zh-Hans', 1, 640], ['en', 0, 0]]):
            self.assertNotEqual(key(response), original)
