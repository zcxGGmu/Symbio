"""Offline authorization, preview and transcript regressions via desk.action."""
import json
import unittest
from unittest.mock import patch
import zipfile

import desk
import knowledge_sharing as shares
import test_shared_panel
from ai_providers import dsh


class Sharing(unittest.TestCase):
    # Real ticket/scene routing, synthetic profiles and offline model replies.
    write = test_shared_panel.SharedPanel.write
    call = test_shared_panel.SharedPanel.call
    send = test_shared_panel.SharedPanel.send

    def setUp(self):
        test_shared_panel.SharedPanel.setUp(self)
        self.text = '首段只留本机。\n🌊明天观测潮汐。\n末段留在书架。'
        self.doc = self.source('Add', title='观测日志', body=self.text, subject='私有目录', tags='保密标签')
        self.grant = dict(id=self.doc['id'], rev=self.doc['rev'], version=1, target='read',
                          quote='明天观测潮汐。', full=False, hours=1, confirm=True)

    def source(self, name, **data):
        return desk.action(dict(dict(practice=True, scene='review'), op='knowledge'+name, **data))

    def allow(self, **params):
        return self.source('ShareGrant', **dict(self.grant, **params))['key']

    def test_excerpts_and_history_are_turn_limited_for_both_models(self):
        key = self.allow()
        quote = self.grant['quote']
        self.assertFalse(self.requests)
        self.assertNotIn(quote, next(desk.DATA.rglob('sharing.json')).read_text())
        self.assertNotIn(quote, json.dumps(self.call('Shares'), ensure_ascii=False))
        self.assertEqual(self.call('Shares', share=key)['quote'], quote)
        self.assertNotIn(quote, self.call('Preview')['prompt'])
        for params in ({}, self.codex):
            preview = self.call('Preview', share=key, quote=self.text, **params)
            self.assertIn(quote, preview['prompt'])
            for private in ('首段', '末段', '私有目录', '保密标签', '🌊', key):
                self.assertNotIn(private, preview['prompt'])
            result = self.send(share=key, **params)
            self.assertEqual(result['turns'][-1]['share']['key'], key)
            self.assertNotIn(quote, json.dumps(result, ensure_ascii=False))
            # An explicit empty exclusion list cannot opt the shared reply back in.
            later = self.call('Preview', text='后来呢', omit=[])
            self.assertEqual(later['prior'], 0)
            self.assertNotIn('问题一', later['prompt'])
            self.assertNotIn(result['turns'][-1]['answer'], later['prompt'])
        self.source('ShareRevoke', key=key, confirm=True)
        self.assertEqual(len(self.call('Open')['turns']), 2)
        self.assertEqual(self.call('Preview', omit=[])['prior'], 0)
        self.assertEqual(self.source('ShareList')['items'][0]['status'], '已撤销')

    def test_practice_scene_and_expiry_are_server_enforced(self):
        key = self.allow()
        again = self.source('Add', title='另一区同源', body=self.text, practice=False)
        self.assertEqual(again['id'], self.doc['id'])
        for options in (dict(practice=False), dict(scene='invest'), dict(scene='review')):
            self.assertEqual(self.call('Shares', **options), [])
            for op in ('Shares','Preview'):
                with self.assertRaises(ValueError):
                    self.call(op, share=key, **options)
        self.assertFalse(self.source('ShareList', practice=False)['items'])
        with self.assertRaises(ValueError):
            self.source('ShareRevoke', key=key, practice=False, confirm=True)
        with self.assertRaises(ValueError):
            self.source('ShareList', scene='invest')
        expires = self.call('Shares')[0]['expires']
        ticket = self.call('Preview', share=key)['ticket']
        with patch.object(shares.time, 'time', return_value=expires):
            self.assertEqual(self.call('Shares'), [])
            self.assertEqual(self.source('ShareList')['items'][0]['status'], '已过期')
            with self.assertRaisesRegex(ValueError, '授权'):
                self.call('Send', ticket=ticket, share=key)
        self.assertFalse(self.requests)

    def test_report_cannot_bypass_pending_upstream_evidence(self):
        a = self.source('Add', title='测站', url='https://example.org/1', body='观测记录')
        args = dict(topic='Agent 架构', backend='local', question='潮位？', materials=[dict(id=a['id'], rev=a['rev'])])
        p = self.source('TopicPreview', **args)
        r = self.source('TopicSave', **args, signature=p['signature'], body='研究结果 [1]')
        doc = self.source('Read', id=r['id'])
        key = self.allow(id=r['id'], rev=doc['rev'], quote='研究结果')
        self.assertEqual(self.call('Shares', share=key)['quote'], '研究结果')
        self.source('Add', url='https://example.org/1', body='勘误')
        self.assertEqual(self.call('Shares'), [])
        with self.assertRaisesRegex(ValueError, '授权'):
            self.call('Preview', share=key)

    def test_explicit_scope_and_confirmation(self):
        for bad in (dict(confirm=False), dict(target='knowledge'), dict(target=''), dict(hours=True),
                    dict(hours=2), dict(quote=''), dict(quote='。'), dict(quote='首段…末段'),
                    dict(quote=self.text), dict(quote='新'*6001), dict(full=True), dict(version=2)):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.allow(**bad)
        self.assertEqual(self.call('Shares'), [])
        key = self.allow(full=True, quote=self.text, hours=24)
        self.assertEqual(self.call('Shares', share=key)['quote'], self.text)
        with self.assertRaises(ValueError):
            self.allow(full=True, quote=self.text)
        with self.assertRaises(ValueError):
            self.source('ShareRevoke', key=key, confirm=False)
        self.assertTrue(self.call('Shares'))

    def test_ticket_cannot_swap_grants_or_survive_revocation_or_revision(self):
        key, other = self.allow(), self.allow(quote='首段')
        ticket = self.call('Preview', share=key)['ticket']
        with self.assertRaises(ValueError):
            self.call('Send', share=other, ticket=ticket)
        ticket = self.call('Preview', share=key)['ticket']
        self.source('ShareRevoke', key=key, confirm=True)
        with self.assertRaises(ValueError):
            self.call('Send', share=key, ticket=ticket)
        ticket = self.call('Preview', share=other)['ticket']
        updated = self.source('Update', id=self.doc['id'], rev=1,
                              patch=dict(title='更新', body='首段有变化', coverage='节选'))
        self.source('Update', id=self.doc['id'], rev=updated['rev'], patch={'use':1})
        with self.assertRaises(ValueError):
            self.call('Send', share=other, ticket=ticket)
        self.assertFalse(self.requests)
        self.assertFalse(self.call('Shares'))
        self.assertEqual(self.source('ShareList')['items'][0]['status'], '来源已变化')

    def test_withdraw_while_answering_and_do_not_back_up_permissions(self):
        key = self.allow()
        def revoke(*args, **kwargs):
            self.source('ShareRevoke', key=key, confirm=True)
            return '已失效的回复'
        with patch.object(dsh, 'complete', side_effect=revoke), self.assertRaisesRegex(ValueError, '授权'):
            self.send(share=key)
        self.assertFalse(self.call('Open')['turns'])
        self.allow()
        with patch.object(desk.ZONE, 'practice', True, create=True):
            with zipfile.ZipFile(desk.backup()['path']) as backup:
                self.assertNotIn('review/knowledge/sharing.json', backup.namelist())
                self.assertIn('review/knowledge/'+self.doc['id']+'.json', backup.namelist())

    def test_malformed_register_and_changed_text_fail_closed(self):
        key = self.allow()
        path = next(desk.DATA.rglob(self.doc['id']+'.json'))
        doc = json.loads(path.read_text())
        doc['versions'][0]['body'] = '字'*len(self.text)
        path.write_text(json.dumps(doc))
        self.assertFalse(self.call('Shares'))
        with self.assertRaises(ValueError):
            self.call('Preview', share=key)
        registry = next(desk.DATA.rglob('sharing.json'))
        registry.write_text('{}')
        with self.assertRaises(ValueError):
            self.call('Shares')
        # Unrelated questions don't load any grant records.
        self.assertTrue(self.call('Preview')['ticket'])
