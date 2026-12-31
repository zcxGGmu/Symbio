import unittest

from knowledge_radar_compare import compare


class RadarCompare(unittest.TestCase):
    def cue(self, left, right, expected):
        cue = compare(left, right)
        self.assertIsNotNone(cue)
        self.assertEqual(cue['kind'], expected)
        self.assertTrue(cue['label'])
        self.assertIn(cue['before'], left)
        self.assertIn(cue['after'], right)
        reverse = compare(right, left)
        self.assertEqual(reverse['before'], cue['after'])
        self.assertEqual(reverse['after'], cue['before'])
        return cue

    def test_exact_source_sentences_and_digits(self):
        a = '上次结论：命中率为 ８２．５％ [1]。'
        b = '本轮复测，命中率降至 73%。'
        cue = self.cue('版本 v2.3。\n'+a+'仍缺证据。', '样本 20 人。'+b+'有待核对。', 'number')
        self.assertEqual((cue['before'], cue['after']), (a, b))
        for term in ['命中率', '82.5%', '73%']:
            self.assertIn(term, cue['label'])

    def test_explicit_metrics_and_matching_units(self):
        for old, new in [
            ('独立完成 8/10。', '独立完成为 5/10。'),
            ('10 人有 8 人独立完成了首次导入。', '10 人有 5 人独立完成了首次导入。另有 3 人接受协助。'),
            ('独立完成 8 人。', '5 人独立完成。'),
            ('召回率为80%，平均延迟120毫秒。', '召回率为80%，平均延迟200ms。'),
            ('The accuracy was 93.5 percent.', 'Accuracy: 82%.'),
            ('P95 latency was 85 ms.', 'P95 latency increased to 110 milliseconds.'),
            ('Recall is 82%.', 'Recall fell to 65%.'),
            ('Recall@10: 80%.', 'Recall@10: 72%.'),
            ('Peak memory: 2 GB.', 'Peak memory was 3 GB.')
        ]:
            with self.subTest(old=old):
                self.cue(old, new, 'number')

    def test_same_proposition_explicit_negation(self):
        for old, new in [
            ('助手支持离线检索。', '助手不支持离线检索。'),
            ('缓存能降低延迟。', '缓存无法降低延迟。'),
            ('这个方法有效。', '这个方法无效。'),
            ('The system supports offline search.', 'The system does not support offline search.'),
            ('The method is effective.', "The method isn't effective."),
            ('Local indexing can improve recall.', 'Local indexing cannot improve recall.')
        ]:
            with self.subTest(old=old):
                self.cue(old, new, 'stance')

    def test_no_decision_on_ambiguous_unrelated_or_equivalent_text(self):
        for old, new in [
            ('2026-01-01 v1.3.5，集合 120 条。', '2027-02-05 v2.3.5，集合 150 条。'),
            ('2025 年 3 月 2 日，成功率为 80%。', '2026 年 4 月 6 日，成功率 80.0%。'),
            ('10 人参加了实验。', '12 人参加了实验。'),
            ('准确率为 90%。', '召回率为 70%。'),
            ('命中率达到 90%。', '命中率能否达到 70%？'),
            ('登录成功率为 90%。', '注册成功率为 80%。'),
            ('命中率从 85% 升至 90%。', '命中率为 70%。'),
            ('命中率 80%。命中率 90%。', '命中率为 70%。'),
            ('独立完成 8/10。', '独立完成 12/15。'),
            ('本轮延迟为 330 毫秒。', '上轮延迟为 0.33 秒。'),
            ('The completion rate is 81%.', 'The error rate is 31%.'),
            ('P95 latency: 150 ms.', 'P99 latency: 380 ms.'),
            ('A组，成功率为 70%。', 'B组，成功率为 85%。'),
            ('In group A, accuracy was 78%.', 'In group B, accuracy was 68%.'),
            ('延迟至 3/15。', '延迟至 4/15。'),
            ('Recall@10: 80%.', 'Recall@5: 50%.'),
            ('The accuracy was 90%.', 'Target accuracy: 97%.'),
            ('原方案有效。', '新方案无效。'),
            ('这个方法提高准确率。', '这个方法不能提高召回率。'),
            ('本地搜索支持中文。', '本地搜索不支持日文。'),
            ('The method is reliable.', 'The method is not robust.'),
            ('助手不支持离线检索。', '助手不支持离线检索。'),
            ('', '没有信息。'), (None, '新结果')
        ]:
            with self.subTest(old=old):
                self.assertIsNone(compare(old, new))
