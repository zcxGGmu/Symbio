"""Verify the shared dispatch boundary without registering production actions."""
import unittest
from unittest.mock import Mock, patch

import books
import desk
import investment


class WorkbenchRoutes(unittest.TestCase):
    def test_registered_handlers_are_scoped_and_the_zone_is_restored(self):
        original = desk.root()
        for module, op, scene in ((investment, 'investFixture', 'invest'), (books, 'bookFixture', 'read')):
            with self.subTest(op=op), patch.dict(module.ACTIONS, {op: lambda d: desk.root()}):
                for practice in (True, False):
                    path = desk.action(dict(op=op, scene=scene, practice=practice))
                    self.assertEqual(path, desk.DATA/'练习区' if practice else desk.DATA)
                    self.assertEqual(desk.root(), original)
                for invalid in (dict(scene='review', practice=True), dict(scene=scene),
                                dict(scene=scene, practice=1)):
                    with self.assertRaises(ValueError):
                        desk.action(dict(invalid, op=op))
                    self.assertEqual(desk.root(), original)

    def test_unknown_or_misplaced_handlers_do_not_run(self):
        handler = Mock()
        with patch.dict(books.ACTIONS, {'investFixture': handler}), \
                patch.dict(investment.ACTIONS, {'bookFixture': handler}):
            for op, scene in (('investFixture', 'invest'), ('bookFixture', 'read'), ('book.__dict__', 'read')):
                with self.assertRaisesRegex(ValueError, '未知操作'):
                    desk.action(dict(op=op, scene=scene, practice=False))
        handler.assert_not_called()
