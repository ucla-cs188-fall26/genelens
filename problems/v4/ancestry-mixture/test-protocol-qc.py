import copy
import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('qc', pathlib.Path(__file__).with_name('protocol-qc.py'))
qc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qc)


class ProtocolTests(unittest.TestCase):
    def test_complete_decisions_required(self):
        self.assertTrue(qc.validate(copy.deepcopy(qc.PROPOSED)))
        for key in qc.PROPOSED['ld']:
            bad = copy.deepcopy(qc.PROPOSED)
            del bad['ld'][key]
            with self.assertRaises(ValueError): qc.validate(bad)
        for value in (True, 23770.0, 22684):
            bad = copy.deepcopy(qc.PROPOSED); bad['markerCount'] = value
            with self.assertRaises(ValueError): qc.validate(bad)

    def test_excluded_background_does_not_veto_retained(self):
        samples = {'A': {'called': 23770, 'hets': 4000},
                   'B': {'called': 23770, 'hets': 4000},
                   'C': {'called': 20000, 'hets': 2000}}
        pairs = [dict(a=a, b=b, common=23770 if b=='B' else 20000,
                      hetA=4000 if b=='B' else 1000, hetB=4000 if b=='B' else 2000)
                 for a, b in [('A','B'), ('A','C'), ('B','C')]]
        result = qc.resolve(samples, pairs, qc.PROPOSED)
        self.assertEqual(result['retained'], ['A', 'B'])
        self.assertEqual(len(result['unknownPairs']), 2)
        self.assertFalse(result['fitApproved'])

    def test_deterministic_pairwise_heterozygosity_exclusion(self):
        samples = {name: {'called': 22000, 'hets': 400} for name in ('A','B','C')}
        pairs = [dict(a=a,b=b,common=21500,hetA=0 if b=='B' else 400,hetB=400)
                 for a,b in [('A','B'),('A','C'),('B','C')]]
        self.assertEqual(qc.resolve(samples, pairs[::-1], qc.PROPOSED)['retained'], ['A','C'])
        self.assertEqual(samples['B']['called'], 22000)

    def test_complete_literal_pair_census(self):
        samples = {'A': {'called': 23770,'hets': 1}, 'B': {'called': 23770,'hets': 1}}
        row = dict(a='A',b='B',common=23770,hetA=1,hetB=1)
        for rows in ([], [row,row], [{**row,'hetA': True}], [{**row,'hetA': 2}]):
            with self.assertRaises(ValueError): qc.resolve(samples, rows, qc.PROPOSED)
        for rows in ([{**row,'common': 23769}], [{**row,'hetA': 0}]):
            with self.assertRaises(ValueError): qc.resolve(samples, rows, qc.PROPOSED)
        with self.assertRaises(ValueError): qc.resolve([], [], qc.PROPOSED)
        with self.assertRaises(ValueError): qc.resolve({'A': []}, [], qc.PROPOSED)

    def test_opposite_sign_groups_cannot_cancel_ld(self):
        positive = [[0,0],[2,2]]*5
        negative = [[0,2],[2,0]]*5
        result = qc.ld_decision([positive,negative,positive,negative,positive], qc.PROPOSED)
        self.assertLess(result['aggregateR2'], .1)
        self.assertEqual(result['maximumGroupR2'], 1)
        self.assertTrue(result['rejectLater'])

    def test_low_counts_and_zero_variance_are_not_independence(self):
        good = [[0,0],[2,2]]*5
        for bad in (good[:9], [[1,1]]*10):
            result = qc.ld_decision([good,good,bad,good,good], qc.PROPOSED)
            self.assertTrue(result['rejectLater'])
            self.assertTrue(result['reason'].startswith('unassessable'))


if __name__ == '__main__': unittest.main()
