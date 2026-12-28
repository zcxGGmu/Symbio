"""Full scheduled research through actual engine tickets and a strictly offline transport."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

import desk
import engine
import studio_content as content
import studio_daily_agent as agent
import studio_inquiry as inquiry
import studio_schedule as schedule
import studio_sources as sources
import studio_topics as topics
from test_studio_content import call, write, TOPIC
from test_studio_sources import save
from test_studio_topics import TITLES, URL, fixture
from test_studio_writer import offline


def article(spec):
    number = int(urlsplit(spec['url']).path.split('/')[-1])
    return ('<title>'+TITLES[number]+'</title><script>不可发送</script><p>'+
            ('报道' + TITLES[number] + '，采访当事人记录了相关变化。')*6 + '</p>').encode()


def payload(data):
    if 'notes' in data:
        return [dict(id=n['id'], title='策划'+str(i), hook='开场', angle='角度',
                     visual='制作地图', question='核对采访记录', seconds=420)
                for i, n in enumerate(data['notes'])]
    return [dict(id=e['id'], refs=[e['ref']], finding='正文显示第'+str(i)+'项观察结果',
                 limit='缺少长期的跟踪报道', why='实际发生了哪些变化值得复核')
            for i, e in enumerate(data['sources'][:data['count']])]


def answer(route, prompt):
    return json.dumps(payload(json.loads(prompt.split('\n', 1)[1])), ensure_ascii=False)


class Inquiry(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.now = datetime.now(timezone.utc).astimezone(schedule.ZoneInfo('Asia/Shanghai')).replace(hour=8)
        for ctx in (patch.object(desk, 'DATA', Path(tmp.name)), patch.object(desk.ZONE, 'practice', True, create=True),
                    patch.object(engine, '_tickets', {}), patch('studio_discovery.fetch', side_effect=fixture),
                    patch('news_sources.download', side_effect=article),
                    patch.object(engine, 'scoped_profile', side_effect=offline),
                    patch.object(engine, 'run', side_effect=answer)):
            self.model = ctx.start()
            self.addCleanup(ctx.stop)
        self.args = dict(rev=1, version=0, value=dict(schedule.DEFAULT, editor='dsh', enabled=True, at='00:00'))

    def consent(self):
        save(dict(sources.DEFAULT, mode='only', urls=[URL]))
        grant = call('SchedulePreview', **self.args)['grant']
        call('ScheduleSet', **self.args, grant=grant, approved=True)
        self.model.assert_not_called()

    def daily(self):
        key = schedule.tick(now=self.now)
        return call('ResearchGet', run=key)['run']

    def test_single_grant_is_not_a_schedule(self):
        save(dict(sources.DEFAULT,mode='only',urls=[URL]))
        args=dict(actionId='a'*32,rev=1)
        preview=call('ResearchDeepPreview',**args)
        self.model.assert_not_called()
        with self.assertRaises(ValueError):
            call('ResearchDeepStart',actionId='b'*32,rev=1,grant=preview['grant'],approved=True)
        with patch.object(topics.threading,'Thread') as thread:
            r = call('ResearchDeepStart',**args,grant=preview['grant'],approved=True)['run']
            call('ResearchDeepStart',**args,grant=preview['grant'],approved=True)
            thread.assert_called_once()
        topics.collect(r['id'],True)
        r=call('ResearchGet',run=r['id'])['run']
        self.assertEqual((r['method'],r['sent'],len(r['topics'])),('深研编审',2,10))
        self.assertFalse('once' in r or 'grant' in r or r['day'])
        self.assertFalse(call('ScheduleGet')['active'])
        self.assertFalse(call('List')['projects'])

    def test_automatic_research_and_review_then_pick(self):
        self.consent()
        r = self.daily()
        self.assertEqual((r['state'], r['sent'], r['edition'], len(r['topics'])), ('ready', 2, 1, 10))
        self.assertEqual(self.model.call_count, 2)
        self.assertNotIn('不可发送', str(self.model.call_args_list))
        self.assertNotIn('https://', str(self.model.call_args_list))
        self.assertNotIn('local-token', str(r))
        self.assertFalse({'articles', 'notes', 'grant', 'pool'} & r.keys())
        self.assertIn('study', r['topics'][0])
        self.assertIn('readAt', r['topics'][0]['evidence'][0])
        self.assertIsNone(schedule.tick(now=self.now+timedelta(hours=1)))
        self.assertFalse(call('List')['projects'])
        project = write('Pick', run=r['id'], item=r['topics'][0]['id'], edition=1, value=TOPIC)
        self.assertFalse(project['approvals'])
        self.assertEqual(project['research']['study'], r['topics'][0]['study'])
        from test_studio_content import confirm
        from test_studio_writer import preview
        prompt = preview(confirm(project, 'topic'), 'interview')['prompt']
        self.assertIn(project['research']['study']['limit'], prompt)
        self.assertIn(project['research']['question'], prompt)
        self.assertNotIn('https://', prompt)
        self.assertEqual(self.model.call_count, 2)

    def test_no_grant_reuse_or_mode_escalation(self):
        save(dict(sources.DEFAULT, mode='only', urls=[URL]))
        for token in (None, 'bad'):
            with self.assertRaises(ValueError):
                call('ScheduleSet', **self.args, grant=token, approved=True)
        token = call('SchedulePreview', **self.args)['grant']
        for field in (dict(at='09:00'), dict(editor='codex')):
            with self.assertRaises(ValueError):
                call('ScheduleSet', rev=1, version=0, value=dict(self.args['value'], **field), grant=token, approved=True)
        self.model.assert_not_called()

    def test_missing_or_mismatched_pages_stop_before_model(self):
        self.consent()
        with patch('news_sources.download', return_value=b'<p>no readable article</p>'):
            run = self.daily()
        self.assertEqual((run['state'], run['topics']), ('review_failed', []))
        self.model.assert_not_called()
        self.assertIsNone(schedule.tick(now=self.now+timedelta(hours=2)))
        row = fixture(URL)[1][0]
        for url in ('http://example.org/1', 'https://other.example.org/page', 'https://example.org/s?wd=abc'):
            self.assertFalse(inquiry.allowed(dict(row, url=url)))

    def test_changed_route_or_sources_cannot_send(self):
        self.consent()
        route, prefix = offline({})
        with patch.object(engine, 'scoped_profile', return_value=(dict(route, private='new'), prefix)):
            self.assertEqual(self.daily()['state'], 'review_failed')
        save(dict(sources.DEFAULT, count=2), rev=1)
        self.assertIsNone(schedule.tick(now=self.now+timedelta(days=1)))
        self.model.assert_not_called()

    def test_bad_evidence_or_wrong_count_never_surface_as_success(self):
        self.consent()
        def invalid(route, prompt):
            rows = json.loads(answer(route, prompt))
            if 'refs' in rows[0]:
                rows[0]['refs'] = rows[1]['refs']
            return json.dumps(rows)
        self.model.side_effect = invalid
        self.assertEqual(self.daily()['state'], 'review_failed')
        self.assertEqual(self.model.call_count, 1)
        self.model.side_effect = lambda route, prompt: answer(route, prompt) if prompt.startswith(inquiry.RESEARCH) else '[]'
        self.now += timedelta(days=1)
        run = self.daily()
        self.assertEqual((run['state'], run['sent'], run['topics']), ('review_failed', 2, []))
        self.assertIsNone(schedule.tick(now=self.now+timedelta(hours=2)))
        self.assertEqual(self.model.call_count, 3)

    def test_revocation_in_between_phases(self):
        self.consent()
        def stop(route, prompt):
            call('ScheduleSet', value=schedule.DEFAULT, rev=1, version=1, approved=True)
            return answer(route, prompt)
        self.model.side_effect = stop
        run = self.daily()
        self.assertEqual((run['state'], run['topics']), ('cancelled', []))
        self.assertEqual(self.model.call_count, 1)

    def test_paid_stale_worker_cannot_get_another_budget(self):
        self.consent()
        key = schedule.claim(self.now)
        with content.database(create=True) as db:
            run = topics.get(db, key)
            run.update(sent=1)
            topics.save(db, run)
        self.assertIsNone(schedule.tick(now=self.now+timedelta(hours=1)))

    def test_codex_driver_uses_only_public_practice_and_own_wake(self):
        def gather(url):
            report, rows = fixture(URL)
            return report, rows
        with patch('studio_sources.BUILTINS', {URL: '测试'}), patch('studio_discovery.fetch', side_effect=gather):
            agent.execute('enable')
            local = datetime.now(timezone.utc).astimezone(schedule.ZoneInfo('Asia/Shanghai'))
            self.now = local.replace(hour=max(8, local.hour))
            self.assertIsNone(schedule.tick(now=self.now))
            key = schedule.tick(now=self.now, external=True)
            first = agent.execute('get', key)
            self.assertEqual(first['phase'], 'researching')
            self.assertFalse(call('ResearchGet', run=key)['run']['topics'])
            first_id = first['material']['sources'][0]['id']
            with self.assertRaises(ValueError):
                agent.execute('supplement', key, [dict(item=first_id, url='http://127.0.0.1/', title='fake')])
            next_step = agent.execute('notes', key, payload(first['material']))
            self.assertEqual(next_step['phase'], 'editing')
            reviewed = agent.execute('edit', key, payload(next_step['material']))
            self.assertEqual(len(reviewed['topics']), 10)
            with self.assertRaises(ValueError):
                agent.execute('edit', key, payload(next_step['material']))
            self.assertIsNone(schedule.tick(now=self.now+timedelta(hours=1), external=True))
            agent.execute('disable')
            self.model.assert_not_called()

    def test_codex_driver_rejects_personal_sources(self):
        save(dict(sources.DEFAULT, mode='only', urls=[URL]))
        with self.assertRaises(ValueError):
            agent.execute('enable')
        self.model.assert_not_called()
