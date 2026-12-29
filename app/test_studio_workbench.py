"""Probe the practice-only shell without a network socket or personal library."""
from io import BytesIO
import json
from unittest import TestCase
from unittest.mock import patch

import server
import studio_workbench as host


class Workbench(TestCase):
    def test_scope_and_assets(self):
        source=host.helpers()
        for definition in ('const $=', 'const html=', 'function modal(', 'async function api('):
            self.assertEqual(source.count(definition), 1)
        self.assertNotIn("$('engine')",source)
        self.assertNotIn('setInterval',host.ENTRY)
        self.assertIn('makerContentJobStart',host.ALLOWED)
        self.assertIn('makerContentResearchDeepStart',host.ALLOWED)
        self.assertNotIn('shutdown',host.ALLOWED)
        self.assertNotIn('makerAuto',host.ALLOWED)
        self.assertNotIn('deliver',host.ALLOWED)

    def test_forwards_unmodified_to_authenticated_server_only(self):
        h=object.__new__(host.Host)
        h.path='/api'
        h.origin=lambda:'127.0.0.1:3000'
        h.send=lambda msg,code:code
        def post(data):
            body=json.dumps(data).encode()
            h.headers={'Content-Length':str(len(body)),'Host':h.origin()}
            h.rfile=BytesIO(body)
            return h.do_POST()
        with patch.object(server.Local,'do_POST',side_effect=lambda:json.loads(h.rfile.read())) as forward:
            for practice,op in [(False,'makerContentList'),(True,'deliver'),(True,'shutdown')]:
                self.assertEqual(post(dict(op=op,practice=practice)),403)
            forward.assert_not_called()
            good=dict(op='makerContentList',scene='video',practice=True)
            self.assertEqual(post(good),good)
            forward.assert_called_once()
