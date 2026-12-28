import unittest
from studio_pacing import fit, sample_end


class Pacing(unittest.TestCase):
    def test_align_when_requested_runtime_cannot_be_filled(self):
        shots=[dict(line='读。',frames=350,chapter='一') for _ in range(13)]
        shots[2]['locked']=True
        shots[5]['line']=''
        frames=sample_end(shots)
        self.assertEqual(sum(frames[:10]),3600)
        self.assertEqual((frames[2],frames[5]),(350,350))
        self.assertEqual(frames[10:],[350]*3)
        self.assertEqual([s['frames'] for s in shots],[350]*13)
        self.assertEqual(sample_end([dict(s,frames=n) for s,n in zip(shots,frames)]),frames)
        self.assertEqual(sample_end([dict(s,locked=True) for s in shots]),[350]*13)

    def test_preserves_locks_silence_and_whole_takes(self):
        shots=[dict(line='听。',frames=300,chapter=str(i//5)) for i in range(24)]
        shots[0]['locked']=True
        shots[-1]['line']=''
        frames=fit(shots,[800*275]*24,7200)
        self.assertEqual((frames[0],frames[-1]),(300,300))
        self.assertEqual(sum(frames),7200)
        self.assertIn(3600,[sum(frames[:i]) for i in range(24)])
        self.assertTrue(all(x>=285 for x in frames))

    def test_avoids_padding_short_scripts(self):
        shot=dict(line='早。',chapter='开场',frames=60)
        self.assertEqual(fit([shot],[24000],18000),[40])
        self.assertEqual(fit([shot],[24000*5],60),[160])
        with self.assertRaises(ValueError):
            fit([dict(shot,locked=True)],[24000*5],60)


class Attribution(unittest.TestCase):
    def test_local_only_and_no_acceptance(self):
        import studio_content as content
        from unittest.mock import patch
        with patch.object(content,'zone',return_value=True):
            for part in ['topic','copy','film']:
                with self.assertRaisesRegex(ValueError,'本人确认'):
                    content.mutate(None,dict(op='makerContentConfirm',part=part),None,delegated=True)
        with patch.object(content,'zone',return_value=False):
            with self.assertRaisesRegex(ValueError,'练习区'):
                content.mutate(None,dict(op='makerContentConfirm',part='demo'),None,delegated=True)
