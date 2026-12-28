from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import studio_packaging as pack


class Packaging(unittest.TestCase):
    def test_global_chapters(self):
        self.assertEqual(pack.chapter_text([dict(start=0, title='第一章'), dict(start=18030, title='下一章')]),
                         '00:00  第一章\n10:01  下一章')

    @unittest.skipUnless(pack.media.tools()['ffmpeg'] and Path('/usr/bin/sips').exists(), '需要本机图像工具')
    def test_dual_layouts_copy_and_corrupt_art(self):
        titles = ['标题 '+str(i) for i in range(10)]
        intro = {name: dict(index=1, cover=3, description=name+'\n{chapters}', comment='交流')
                 for name in pack.content.PLATFORMS}
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            args = ([dict(start=0, title='起')], titles, intro, ['一','二','三'], root)
            for i, color in enumerate(['red', 'blue', 'green'], 1):
                for variant, (w, h) in pack.SIZES.items():
                    pack.media.ff('-f', 'lavfi', '-i', f'color={color}:s={w}x{h}', '-frames:v', '1',
                                  root/(str(i)+variant+'.jpg'))
            result = pack.edition(*args)
            self.assertEqual(result['platforms'][0]['description'], 'B 站\n00:00  起')
            self.assertEqual(result['covers'][2]['wide']['width'], 1920)
            (root/'3wide.jpg').write_bytes((root/'3standard.jpg').read_bytes())
            with self.assertRaises(ValueError):
                pack.edition(*args)
            titles[-1] = titles[0]
            with self.assertRaisesRegex(ValueError, '标题重复'):
                pack.edition(*args)
