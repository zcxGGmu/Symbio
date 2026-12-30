"""Exercise the private speech pipe without model weights, audio devices or network."""
import json
import queue
import threading
import unittest
from unittest.mock import patch

from voice import neural


class SpeechWorker(unittest.TestCase):
    def test_reject_unknown_speaker_and_bad_length_before_loading_mlx(self):
        for voice, text in [('other', '你好'), ('Serena', ''), ('Ryan', '长'*221)]:
            with self.assertRaises(ValueError):
                list(neural.render(None, voice, text))

    def test_stale_samples_are_discarded_and_worker_recovers_after_failure(self):
        requests, responses = queue.Queue(), queue.Queue()
        replaced = threading.Event()

        def read():
            for job in iter(requests.get, None):
                yield json.dumps(job)
                if job.get('id') == 2:
                    replaced.set()

        class Sink:
            def write(self, line):
                if line.strip():
                    responses.put(json.loads(line))

            def flush(self):
                pass

        def chunks(model, voice, text):
            if text == '失败':
                raise ValueError()
            yield b'ab'
            if text == '旧':
                replaced.wait(3)
                yield b'stale'

        def send(tag, text):
            requests.put(dict(id=tag, voice='Serena', text=text))

        with patch.object(neural, 'render', chunks):
            worker = threading.Thread(target=neural.serve, args=(read(), Sink(), object), daemon=True)
            worker.start()
            try:
                send(1, '旧')
                self.assertEqual(responses.get(timeout=3), [1, 'YWI='])
                requests.put({})
                send(2, '失败')
                self.assertEqual(responses.get(timeout=3), [2, None])
                send(3, '新')
                self.assertEqual(responses.get(timeout=3), [3, 'YWI='])
                self.assertEqual(responses.get(timeout=3), [3, ''])
            finally:
                requests.put(None)
                worker.join(3)
            self.assertFalse(worker.is_alive())
