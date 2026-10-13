import importlib.util
import pathlib
import unittest
import numpy as np

spec = importlib.util.spec_from_file_location('diagnostic', pathlib.Path(__file__).with_name('diagnose-reference.py'))
diagnostic = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diagnostic)


class DiagnosticTests(unittest.TestCase):
    def test_partitions_are_deterministic_disjoint_complete_population_stratified(self):
        panel = [(str(i), 'p'+str(i//100), 'EUR', 'male') for i in range(300)]
        split = diagnostic.partition(panel, np)
        self.assertEqual(split, diagnostic.partition(panel, np))
        self.assertEqual(sorted(sum(split.values(), [])), list(range(300)))
        for rows in split.values():
            self.assertEqual(len(rows), len(set(rows)))
        self.assertEqual([len(split[k]) for k in ('train', 'calibration', 'test')], [210, 45, 45])

    def test_frequencies_ignore_missing_not_reference_and_only_selected_rows(self):
        matrix = np.array([[0, 3, 2], [2, 1, 3], [2, 2, 0]], dtype=np.uint8)
        f, count = diagnostic.frequencies(matrix, [0, 1], np)
        np.testing.assert_allclose(f, [.5, .5, 1])
        self.assertEqual(count.tolist(), [4, 2, 2])
        f, _ = diagnostic.frequencies(matrix, [0], np)
        self.assertTrue(np.isnan(f[1]))

    def test_windows_fixed_by_keys_cover_22_without_cross_chromosome(self):
        sites = [f'{chrom}:{pos}:A:G' for chrom in range(1, 23) for pos in range(300)]
        plans = diagnostic.windows(sites)
        self.assertEqual(len(plans), 44)
        for rows in plans:
            self.assertEqual(len(rows), 50)
            self.assertEqual(len({sites[row].split(':')[0] for row in rows}), 1)

    def test_contrast_flags_identical_components(self):
        result = diagnostic.contrast(np.array([[.1, .8], [.1, .8], [.4, .2]]), np)
        self.assertEqual(result['rank'], 1)

    def test_correlations_constant_marker_not_counted_and_missing_retained(self):
        matrix = np.array([[0, 0, 0], [1, 1, 0], [2, 2, 0], [3, 3, 0]], dtype=np.uint8)
        values, missing = diagnostic.correlations(matrix, list(range(4)), list(range(3)), np)
        np.testing.assert_allclose(values, [1])
        self.assertEqual(missing, 2)


if __name__ == '__main__':
    unittest.main()
