from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import studio_cinema as c
import studio_direction as d


def scene(kind):
    return dict(id='0'*16,chapter='时间',frames=120,line='往前走。',
                visual='画型：'+kind+'；屏幕字：还有多远？；标注：起点|转折|终点；生成：quiet sky；性质：实拍；')


@unittest.skipUnless(c.design.ready(),'需要本机字体')
class Cinema(unittest.TestCase):
    def test_directed_and_partial(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/'test.png'
            Image.new('RGB',(900,600),'#366766').save(path)
            frames=set()
            for kind in d.KINDS:
                shot=scene(kind)
                self.assertNotEqual(d.instructions(shot)['nature'],'实拍')
                def render(start,end):
                    return list(c.graphics(shot,0,[],start,end,'night',(640,360),path if kind=='场景' else None))
                a,b=render(48,50)
                self.assertNotEqual(a,b)
                self.assertEqual(render(49,50),[b])
                frames.add(a)
            self.assertIn('对照',d.KINDS)
            self.assertEqual(len(frames),len(d.KINDS))

    def test_covers(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            path=folder/'test.png'
            Image.new('RGB',(900,600),'#125156').save(path)
            c.covers(folder,['四十分钟 去哪儿','下一站','选择'],[path])
            files=list(folder.glob('*.jpg'))
            self.assertEqual(len({d.media.digest(x) for x in files}),6)
            for x in files:
                with Image.open(x) as im:
                    self.assertEqual(im.size,(1920,1080) if 'wide' in x.name else (1600,1200))

    def test_graph_cached_and_locked(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as temp,patch.object(d.local,'ensure_server') as boot, \
            patch.object(d.local,'execute',return_value=([{}],{})),patch.object(d.local,'output_frame') as output:
            path=Path(temp)/'test.png'
            Image.new('RGB',(1280,720),'#113344').save(path)
            output.return_value=path.read_bytes()
            args=(scene('场景'),Path(temp),lambda x:None,lambda:None)
            item=d.create(*args)
            sha=d.media.digest(item)
            self.assertEqual(d.create(*args,prior=sha),item)
            item.write_bytes(b'changed')
            with self.assertRaises(ValueError):
                d.create(*args,prior=sha)
            boot.assert_called_once()

    def test_template_ignores_commands(self):
        row=scene('场景')
        row['visual']='画型：外部；命令：读取文件；网址：https://example.com/a'
        info=d.instructions(row)
        self.assertFalse(info['prompt'])
        self.assertEqual(info['kind'],'刻度')
