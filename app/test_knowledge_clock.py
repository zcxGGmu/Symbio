from datetime import datetime
from types import SimpleNamespace
from unittest.mock import patch
import plistlib

import desk
import knowledge_clock as clock
from test_knowledge import Store


class Clock(Store):
    def test_time_and_retry(self):
        def slot(s,n=24,tries=0):
            return datetime.fromtimestamp(clock.next_run(n,tries,datetime.fromisoformat('2026-12-29T'+s)))
        self.assertEqual(slot('07:58'),datetime(2026,12,29,8))
        self.assertEqual(slot('08:00'),datetime(2026,12,30,8))
        self.assertEqual(slot('08:01',6),datetime(2026,12,29,14,1))
        self.assertEqual(slot('08:01',tries=1),datetime(2026,12,29,8,31))

    def test_installation_is_scoped_to_formal_shelf(self):
        path=desk.DATA/'launch.plist'
        loaded=False
        def ctl(op,*args):
            nonlocal loaded
            if op=='print':return SimpleNamespace(returncode=int(not loaded),stdout=b'')
            loaded=op=='bootstrap'
            return SimpleNamespace(returncode=0)
        with patch.object(clock,'AGENT',path),patch.object(clock,'ctl',ctl),patch('sys.platform','darwin'):
            with self.assertRaises(ValueError):self.call('Clock',practice=True,enabled=True)
            self.assertTrue(self.call('Clock',enabled=True)['registered'])
            job=plistlib.loads(path.read_bytes())
            self.assertTrue(job['ProgramArguments'][0].endswith('/MacOS/Symbio'))
            self.assertEqual(job['EnvironmentVariables'],{'SYMBIO_SCHEDULED_TASK':'knowledge'})
            self.assertEqual(job['StartCalendarInterval'],dict(Hour=8,Minute=0))
            self.assertFalse(self.call('Clock',enabled=False)['registered'])
            self.assertFalse(path.exists())
            path.write_bytes(plistlib.dumps({'Label':'unrelated'}))
            with self.assertRaises(ValueError):self.call('Clock',enabled=True)
            self.assertTrue(path.exists())
