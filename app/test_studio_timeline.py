import unittest

from studio_timeline import Timeline, at_rate, remap_cues, stamp


def shots(durations):
    return [dict(id=f'{i:016x}', frames=n) for i, n in enumerate(durations)]


class TimelineTest(unittest.TestCase):
    def test_duration_boundaries_and_no_sample_drift(self):
        for seconds in (300, 600, 900, 1200, 1800, 1873):
            with self.subTest(seconds=seconds):
                plan = Timeline.build(shots([149, 151]*(seconds//10) + ([90] if seconds % 10 else [])))
                self.assertEqual(plan.frames, 30*seconds)
                clips = [c for group in plan.chunks(271) for c in group]
                self.assertEqual(clips[0].start, 0)
                self.assertEqual(clips[-1].end, plan.frames)
                self.assertTrue(all(a.end == b.start for a, b in zip(clips, clips[1:])))
                for rate in (24000, 44100, 48000, 22050, 11025):
                    samples = [x.samples(rate) for x in clips]
                    self.assertEqual(sum(b-a for a, b in samples), seconds*rate)
                    self.assertTrue(all(a[1] == b[0] for a, b in zip(samples, samples[1:])))

    def test_demo_and_reordered_segments_crossing_boundaries(self):
        plan = Timeline.build(shots([149, 151]*180))
        self.assertEqual(plan.frames, 54000)
        self.assertEqual(plan.demo()[-1].end, 3600)
        demo = plan.demo([(18030, 19830), (0, 1800)])
        self.assertEqual(demo[0].offset, 30)
        self.assertEqual(demo[0].original, 18030)
        self.assertEqual(demo[-1].end, 3600)
        self.assertEqual(demo[-1].samples(24000)[1], 2880000)
        cues = [dict(start=0, end=20, line='开场'),
                dict(start=18020, end=18060, line='第 601 秒'),
                dict(start=19829, end=19840, line='交界'),
                dict(start=53900, end=54000, line='片尾')]
        self.assertEqual(list(remap_cues(demo, cues)), [
            dict(start=0, end=30, line='第 601 秒'),
            dict(start=1799, end=1800, line='交界'),
            dict(start=1800, end=1820, line='开场')])
        self.assertEqual(stamp(18030), '00:10:01,000')
        self.assertEqual(stamp(54000), '00:30:00,000')
        self.assertEqual(at_rate(54000, 24000), 43200000)
        tail = plan.segment(53990, 54000)
        self.assertEqual(list(remap_cues(tail, cues))[0]['end'], 10)

    def test_short_film_never_padded(self):
        plan = Timeline.build(shots([30, 60]))
        self.assertEqual(plan.demo()[-1].end, 90)
        for spans in ([], [(0, 89)], [(0, 45), (44, 89)], [(0, 120)], [(-1, 89)],
                      [(2, 1)], [(False, 90)], [(0, 90.0)], [None]):
            with self.subTest(spans=spans), self.assertRaises(ValueError):
                plan.demo(spans)

    def test_anchor_reorder_shorten_and_delete(self):
        original = shots([150, 135, 39])
        plan = Timeline.build(original)
        anchor = plan.locate(150)
        self.assertEqual(anchor, (original[1]['id'], 0))
        self.assertEqual(plan.relocate(*plan.locate(323)), 323)
        with self.assertRaises(ValueError):
            plan.locate(324)
        moved = Timeline.build([original[2], dict(original[1], frames=2)])
        self.assertEqual(moved.relocate(*anchor), 39)
        self.assertIsNone(moved.relocate(*plan.locate(152)))
        self.assertIsNone(moved.relocate(*plan.locate(149)))

    def test_invalid_timelines_and_overlapping_cues(self):
        for rows in ([], shots([0]), shots([60.1]), shots([1])*2, shots([86400*30, 1])):
            with self.assertRaises(ValueError):
                Timeline.build(rows)
        clips = Timeline.build(shots([14])).demo()
        with self.assertRaises(ValueError):
            list(remap_cues(clips, [dict(start=0, end=6), dict(start=4, end=10)]))
