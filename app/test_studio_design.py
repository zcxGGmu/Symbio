import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import desk
import studio_design as design
import studio_packaging as packaging
import studio_writer
from test_studio_content import SCRIPT, TOPIC, COPY, scripted
from test_studio_writer import preview


class Design(unittest.TestCase):
    def setUp(self):
        self.project = dict(documents=dict(topic=TOPIC, copy=COPY, script=SCRIPT, interview=dict(
            turns=[dict(question='私密', answer='不对外')])))
        self.value = design.proposal(self.project)

    def test_balance_and_punctuation(self):
        value='哪儿会让你回头？'
        rows=design.wrap(value,7)
        self.assertEqual(''.join(rows),value)
        self.assertGreaterEqual(len(rows[-1]),3)
        for subject in ['街道','书本','算法']:
            if design.ready():
                frames=design.graphics(dict(SCRIPT['shots'][0],visual=subject),3,[],0,2,'night',(1280,720))
                self.assertEqual(len(list(frames)),2)

    def test_templates_and_model_suggestions_use_same_contract(self):
        self.assertNotIn('不对外', str(self.value))
        self.assertIn('星空', self.value['titles'][0])
        self.assertEqual(self.value, studio_writer.parse('packaging', design.content.encode(self.value), {}))
        for change in [dict(titles=['重复']*10), dict(artwork=['太长'*33]*3), dict(introductions={})]:
            with self.assertRaises(ValueError):
                design.validate(dict(self.value, **change))
        with tempfile.TemporaryDirectory() as tmp, patch.object(desk, 'DATA', Path(tmp)):
            with self.assertRaises(ValueError):
                preview(scripted(), 'packaging')

    @unittest.skipUnless(design.ready(), '需 Pillow 与本机中文字体')
    def test_layouts_and_graphics(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            design.covers(root,self.value['artwork'])
            if packaging.media.tools()['ffmpeg']:
                result = packaging.edition([dict(title='第一章',start=0)],folder=root,**self.value)
                self.assertIn('00:00  第一章',result['platforms'][0]['description'])
            shot = SCRIPT['shots'][0]
            for style in design.PALETTES:
                frames = list(design.graphics(shot,1,[dict(text=shot['line'],start=0,end=2)],
                                              0,3,style,(1280,720)))
                self.assertEqual(len(frames[0]),1280*720*3)
                self.assertNotEqual(frames[0],frames[-1])
