import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import desk
import studio_director_tools as tools
import studio_inputs as inputs


class OfflineDirector(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for g in (patch.object(desk,'DATA',Path(tmp.name)),patch.object(desk.ZONE,'practice',True,create=True)):
            g.start()
            self.addCleanup(g.stop)
        self.key = 'a'*16
        self.home = inputs.root(self.key)
        self.home.mkdir(parents=True)

    def test_no_missing_or_changed_models(self):
        root = tools.directory()
        root.mkdir()
        (root/'tokenizer.json').write_text('invalid')
        for name in ('tokenizer.json','model.safetensors'):
            with self.assertRaises(ValueError):
                tools.check_models([name])

    def test_no_linked_model_dir(self):
        root = tools.directory()
        root.symlink_to(self.home)
        with self.assertRaises(ValueError):
            tools.directory()

    def test_semantic_ranking_duplicate_and_reject(self):
        match = [[.25,.16],[.21,.16],[.18,.255],[.21,.25]]
        sims = [[0]*4 for _ in range(4)]
        self.assertEqual(tools.choose(match,sims),[0,2])
        sims[2][0]=.96
        self.assertEqual(tools.choose(match,sims),[0,3])
        with self.assertRaises(ValueError):
            tools.choose([[.1],[.08]],[[1,0],[0,1]])

    def test_three_pairs_bound_to_project(self):
        import studio_direction
        pics = []
        for i in range(6):
            path=self.home/(str(i)+'.png')
            path.write_bytes(bytes([i]))
            pics.append(path)
        shots=[dict(id=str(i)*16,chapter='章节',visual='画型：场景；生成：river') for i in range(3)]
        vectors=dict(match=[[v]*3 for v in [.25,.19,.25,.28,.21,.24]],similarity=[[0]*6 for _ in pics])
        with patch.object(studio_direction,'create',side_effect=pics),patch.object(tools,'infer',return_value=vectors):
            selected,audit=tools.illustrate(shots,self.home,lambda s:None,lambda:None)
        self.assertEqual([x['selected'] for x in audit],[1,2,2])
        token = selected[shots[1]['id']]
        image = inputs.asset(self.key,'image',token)
        self.assertEqual(image.read_bytes(),bytes([3]))
        image.write_bytes(b'changed')
        with self.assertRaises(ValueError):
            inputs.asset(self.key,'image',token)

    def test_show_only_reviewed_pairs_without_model_calls(self):
        import base64
        import studio_direction as direction
        from PIL import Image
        shot=dict(id='7'*16,chapter='灯下',visual='画型：场景；生成：street lamps at dusk')
        cache=self.home/'插画'
        cache.mkdir()
        paths=[]
        for i in range(2):
            data=direction.image_request(dict(shot,id=shot['id']+'-'+str(i)))
            dest=cache/(tools.local.image_key(data)+'.png')
            Image.new('RGB',(1280,720),['gold','teal'][i]).save(dest)
            tools.local.register(dest,dict(seed=data['seed']),tools.media)
            paths.append(dest)
        hashes=list(map(tools.media.digest,paths))
        entry=dict(shot=shot['id'],selected=2,sha256=hashes[1],candidates=hashes)
        film=dict(mix=dict(director=dict(pictures=[entry])))
        p=dict(practice=True,projectId=self.key,documents=dict(script=dict(shots=[shot]),film=film))
        with patch.object(tools,'infer',side_effect=AssertionError),patch.object(direction,'create',side_effect=AssertionError):
            a,b=tools.compare(p,shot['id'])['images']
            self.assertNotEqual(a,b)
            self.assertEqual(base64.b64decode(a)[:2],bytes([255,216]))
        for sid in ('8'*16,'../../secret'):
            with self.assertRaises(ValueError):
                tools.compare(p,sid)
        with self.assertRaises(ValueError):
            tools.compare(dict(p,practice=False),shot['id'])
        paths[0].write_bytes(paths[1].read_bytes())
        with self.assertRaises(ValueError):
            tools.compare(p,shot['id'])
