"""INV-79. One local study, two report editions, one ZIP, no external calls."""
import json
from unittest.mock import patch

import desk
import invest_store as store
import restore_backup
from ai_mock import mock_text
from test_invest_backup import members, repack
from test_invest_company import read
from test_invest_experiments import History, diagnosis
from test_invest_industry import Graph, H
from test_invest_ledger import PASSWORD, VaultCase, entry, trade
from test_invest_report_ideas import IdeaFixture


class JointStudy(IdeaFixture):
    def annual(self):
        super().annual()
        found = desk.action(dict(scene='invest', practice=False, op='investDiscover'))
        signal, = [x for x in found['items'] if x['kind'] == '财务变化' and x['code'] == self.code]
        self.assertIn('现金流', signal['question'])
        self.assertTrue(signal['sources'])
        self.assertFalse(self.research()['history'])

    def test_study_risk_review_and_recovery(self):
        # Helpers below use this fixture's one temporary desk root, not separate setUps.
        lab, graph, ledger = History(), Graph(), VaultCase()
        with store.connect() as db:
            db.execute('INSERT INTO instruments VALUES(?,?,?,?,?,?,1)',
                       (H, '澄海光电', 'HKD', 'stock', '合成', store.clock().isoformat()))
        settings = lab.series(missing=None, both=True)
        v1, v2 = self.begin()
        self.assertNotIn('18.40', str(v1['book']))
        self.assertIn('18.40', str(v2['book']))
        self.discussion(v2)
        self.assertEqual(self.suggest()[1]['candidate'], self.candidate)
        self.assertFalse(self.private('Status')['exists'])

        topic = graph.graph()
        self.assertEqual(topic['title'], settings['pool'])
        self.assertEqual(len(topic['edges']), 2)
        experiment = lab.run_checked(settings)
        self.assertEqual(experiment['snapshot']['plan']['code'], self.code)
        with mock_text('') as send:
            args = dict(id=experiment['id'], purpose='diagnosis')
            preview = lab.api('Preview', **args)
            send.assert_not_called()
            send.return_value = json.dumps(diagnosis(preview['rows']))
            note = lab.api('Generate', **args, confirm=True, ticket=preview['ticket'])
            send.assert_called_once()

        auth = self.unlock()
        ledger.request = dict(scene='invest', practice=False, **auth)
        ledger.account()
        ledger.post(entry('initial', amount='5000'), trade(code=self.code))
        draft = ledger.call('IdeaDraft', ref=self.ref)
        saved = ledger.call('IdeaSave', ref=self.ref, stamp=draft['stamp'], values=self.values, confirm=True)
        ledger.request.update(rev=saved['rev'])
        source = saved['chains'][saved['idea']][0]['source']
        self.assertEqual((source['id'], source['evidence'][0]['page']), (v2['report']['id'], 2))
        risk = ledger.call('Value', view='risk')
        self.assertEqual(risk['nav'], '5198.00')
        retro = ledger.call('Retro')['report']
        self.assertCountEqual([x['ref'] for x in retro['activity']],
                              [v1['report']['id'], v2['report']['id'], experiment['id']])

        files = members()
        for value in (auth['token'], PASSWORD, self.values['reason'], '合成账本'):
            self.assertNotIn(value.encode(), files[store.ARCHIVE])
        out = self.base / 'copies'
        copy = restore_backup.restore(repack(files), out, practice=False)
        # The original stays unlocked. A different root must still require authorization.
        with patch.object(desk, 'DATA', copy), mock_text('') as send:
            with self.assertRaisesRegex(ValueError, '锁定'):
                ledger.call('Ideas')
            self.assertEqual(read()['counts']['研究报告'], 2)
            for report in (v1, v2):
                self.assertEqual(self.report('Read', id=report['report']['id']), report)
            calc = self.lookup(self.read(self.run), '2025-12-31:conversion', True)
            self.assertEqual([x['locator']['page'] for x in calc['inputs']], [90, 86])
            self.assertEqual(graph.api()['topics'], [topic])
            replay = lab.api('Replay', id=experiment['id'])
            self.assertTrue(replay['verified'])
            self.assertEqual(replay['result'], experiment['result'])
            self.assertEqual(lab.api('Read', id=experiment['id'])['diagnosis'], note)
            ledger.start()
            try:
                self.assertEqual(ledger.call('Ideas')['chains'], saved['chains'])
                self.assertEqual(ledger.call('Value', view='risk'), risk)
                self.assertEqual(ledger.call('Retro')['report'], retro)
            finally:
                ledger.call('Lock')
            send.assert_not_called()
        self.assertEqual(self.private('Ideas', token=auth['token'], rev=saved['rev'])['chains'], saved['chains'])
        self.assertEqual(members(), files)
