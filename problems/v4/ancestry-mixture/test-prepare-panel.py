import importlib.util
import pathlib
import unittest
import numpy as np

spec = importlib.util.spec_from_file_location('preparation', pathlib.Path(__file__).with_name('prepare-panel.py'))
preparation = importlib.util.module_from_spec(spec)
spec.loader.exec_module(preparation)


class PreparationTests(unittest.TestCase):
    def test_families_never_cross_and_one_representative_concerns_excluded(self):
        panel = [(f'HG{i:05}', 'p', 'EUR') for i in range(20)]
        authority = {'relatedComponents': [[0, 1], [2, 3, 4]], 'comments': [{'sample': 'HG00003', 'comment': 'uncertain'}]}
        result = preparation.family_partitions(panel, authority)
        self.assertEqual(result, preparation.family_partitions(panel, authority))
        for rows in result['familyPartitions'].values():
            self.assertFalse(set(rows)&{2, 3, 4})
            self.assertEqual(0 in rows, 1 in rows)
        self.assertEqual(sum(0 in rows or 1 in rows for rows in result['representatives'].values()), 1)

    def test_pairwise_complete_correlation_does_not_impute_missing(self):
        a = np.array([[0.], [1.], [2.]]*5+[[3.], [3.]])
        b = np.array([[0.], [1.], [2.]]*5+[[0.], [2.]])
        r2, valid = preparation.pairwise_r2(a, b)
        self.assertTrue(valid[0, 0])
        self.assertAlmostEqual(r2[0, 0], 1.)

    def test_cross_population_component_not_split_or_dropped(self):
        panel = [(f'HG{i:05}', 'p' if i % 2 else 'q', 'EUR') for i in range(20)]
        result = preparation.family_partitions(panel, {'relatedComponents': [[0, 1]], 'comments': []})
        self.assertEqual(len(result['crossPopulationComponents']), 1)
        for rows in result['familyPartitions'].values():
            self.assertEqual(0 in rows, 1 in rows)
        self.assertEqual(sorted(sum(result['familyPartitions'].values(), [])), list(range(20)))

    def test_overlapping_windows_catch_correlation_across_disjoint_boundary(self):
        rng = np.random.default_rng(6)
        matrix = rng.integers(0, 3, (200, 75)).astype(np.uint8)
        matrix[:, 51] = matrix[:, 48]
        sites = [f'1:{i}:A:G' for i in range(75)]
        result = preparation.thin(matrix, sites, {'p': list(range(200))})
        self.assertNotIn(51, result['retainedRows'])
        self.assertTrue(any(row['removedRow'] == 51 and row['retainedPartnerRow'] == 48 for row in result['exclusions']))
        pairs = set()
        for start in range(0, 75, 10):
            rows = list(range(start, min(start+50, 75)))
            pairs.update((a, b) for a in rows for b in rows if a < b)
        self.assertEqual(result['uniquePairs'], len(pairs))


if __name__ == '__main__':
    unittest.main()
