"""Exercise full-film receipt, scope and approval in a throwaway project."""
from pathlib import Path
import tempfile
import unittest
import zipfile
from unittest.mock import patch

import desk
import production
import studio_delivery as delivery
from test_studio_content import call, confirm, edit, write
from test_studio_demo import fixture as demo_fixture


def fixture(root, p=None, timeline=None):
    if p is None:
        project, movie, timeline = demo_fixture(root)
        p = confirm(delivery.studio_demo.attach(project, movie, timeline), 'demo')
    timeline = dict(timeline, refs=p['refs'])
    film = delivery.film
    report = film.assemble(root, p, timeline, [(root/'demo.mp4', p['documents']['demo'])], root/'mix.wav')
    for i, color in enumerate(['red', 'blue', 'green'], 1):
        for variant, (w, h) in delivery.packaging.SIZES.items():
            film.media.ff('-f', 'lavfi', '-i', f'color={color}:s={w}x{h}', '-frames:v', '1',
                          root/(str(i)+variant+'.jpg'))
    info = {name: dict(index=i+1, cover=1, description=name+'\n{chapters}', comment='有何感想？')
            for i, name in enumerate(delivery.content.PLATFORMS)}
    copy = dict(titles=['灯与星空 '+str(i) for i in range(10)], introductions=info, artwork=['A','B','C'])
    return delivery.attach(p, root/'film.mp4', timeline, report, root, copy)


@unittest.skipUnless(delivery.media.tools()['ffmpeg'] and delivery.media.tools()['ffprobe']
                     and Path('/usr/bin/sips').exists(), '需要本机音视频工具')
class Delivery(unittest.TestCase):
    def test_read_verify_revoke(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(desk, 'DATA', Path(tmp)/'store'), \
                patch.object(production, 'ACCESS', {}), patch.object(desk.ZONE, 'practice', True, create=True):
            p = fixture(Path(tmp))
            self.assertEqual(p['stage'], 'production')
            self.assertNotIn('film', p['approvals'])
            self.assertEqual(call('Open', projectId=p['projectId'])['refs'], p['refs'])
            token = p['filmUrl'].split('/')[2]
            with self.assertRaises(ValueError):
                edit(p, 'film', {})
            with self.assertRaises(ValueError):
                production.stream(token, 'poster.jpg')
            self.assertIn('抬头', production.stream(token, 'captions.srt').read_text())
            path = production.stream(token, '2wide.jpg')
            before = path.read_bytes()
            path.write_bytes(b'changed')
            with self.assertRaises(ValueError):
                production.stream(token, '2wide.jpg')
            with self.assertRaises(ValueError):
                confirm(p, 'film')
            path.write_bytes(before)
            def package(state):
                return call('Export', **{k:state[k] for k in ('projectId','rev','epoch')})
            with self.assertRaises(ValueError):
                package(p)
            rows = p['documents']['film']['platforms']
            rows[0].update(title='灯塔',cover=2)
            with self.assertRaises(ValueError):
                write('Edition', p, part='film', value=dict(platforms=[dict(rows[0],description='无时间'),rows[1]]))
            old = p
            with self.assertRaises(ValueError):
                write('Edition',p,part='film',value=dict(platforms=rows,titles=['重复']*10))
            titles=['改题 '+str(i) for i in range(10)]
            p = write('Edition',p,part='film',value=dict(platforms=rows,titles=titles))
            self.assertEqual(p['documents']['film']['titles'],titles)
            self.assertNotEqual(old['documents']['film']['titles'],titles)
            self.assertNotEqual(p['refs']['film'], old['refs']['film'])
            self.assertEqual(p['approvals'], old['approvals'])
            with self.assertRaises(ValueError):
                production.stream(token, 'film.mp4')
            token = p['filmUrl'].split('/')[2]
            done = confirm(p, 'film')
            result = package(done)
            url = result['url'].split('/')[2]
            with zipfile.ZipFile(production.stream(url,'delivery.zip')) as z:
                self.assertIsNone(z.testzip())
                self.assertIn('2wide.jpg', z.read('B 站.txt').decode())
                self.assertIn('灯塔', z.read('B 站.txt').decode())
                self.assertEqual(len(z.read('SHA256.txt').splitlines()),13)
            with self.assertRaises(ValueError):
                write('Edition', done, part='film', value=dict(platforms=rows))
            self.assertEqual(done['stage'], 'delivered')
            self.assertEqual(done['approvals']['film']['inputs'], p['refs'])
            changed = edit(done, 'copy', dict(body='重新写'))
            self.assertNotIn('filmUrl', changed)
            with self.assertRaises(ValueError):
                production.stream(url, 'delivery.zip')
            with self.assertRaises(ValueError):
                production.stream(token, 'film.mp4')
