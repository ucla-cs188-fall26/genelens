import importlib.util
import pathlib
import unittest
import numpy as np

spec = importlib.util.spec_from_file_location('fixed', pathlib.Path(__file__).with_name('fixed-frequency.py'))
fixed = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixed)


class SolverTests(unittest.TestCase):
    def test_gradient_matches_centered_difference(self):
        f = np.array([[.1, .3, .8], [.6, .7, .2], [.3, .8, .5]])
        d, q = np.array([0., 1., 2.]), np.array([.2, .3, .5])
        _, gradient = fixed.objective_gradient(q, f, d)
        for i in range(3):
            step = np.eye(3)[i]*1e-6
            difference = (fixed.objective_gradient(q+step, f, d)[0]-fixed.objective_gradient(q-step, f, d)[0])/2e-6
            self.assertAlmostEqual(difference, gradient[i], places=6)

    def test_two_component_interior_independent_exact_oracle(self):
        # All het calls have likelihood maximum p=.5; f=.1/.9 implies q=.5.
        result = fixed.fit([[.1]*20, [.9]*20], [1]*20)
        self.assertEqual(result['status'], 'OPTIMIZED_UNCALIBRATED')
        np.testing.assert_allclose(result['coefficients'], [.5, .5], atol=1e-8)

    def test_boundaries_and_missing_do_not_change_solution(self):
        result = fixed.fit([[.1, .2, .4], [.9, .8, .6]], [0, 0, 3])
        self.assertEqual(result['status'], 'OPTIMIZED_UNCALIBRATED')
        np.testing.assert_allclose(result['coefficients'], [1, 0], atol=1e-7)
        self.assertEqual(result['observedMarkers'], 2)

    def test_pairwise_polish_exact_multicomponent_oracle_without_relaxing_kkt(self):
        f = np.array([[.1, .2], [.8, .3], [.4, .9]])
        expected = np.linalg.solve(np.vstack((f.T, np.ones(3))), [.5, .5, 1])
        q, _ = fixed.polish(np.array([.98, .01, .01]), f, np.array([1., 1.]), 1e-7)
        np.testing.assert_allclose(q, expected, atol=1e-6)
        _, gradient = fixed.objective_gradient(q, f, np.array([1., 1.]))
        self.assertLessEqual(q@gradient-gradient.min(), 1e-7)

    def test_degenerate_mask_returns_unknown(self):
        result = fixed.fit([[.2, .3], [.2, .8]], [1, 3])
        self.assertEqual(result['reason'], 'unidentifiable-frequency-basis')
        self.assertIsNone(result['coefficients'])

    def test_bad_inputs_are_rejected_not_clipped(self):
        for f, d in [([[0], [.5]], [1]), ([[np.nan], [.5]], [1]), ([[.2], [.5]], [4]), ([[.2], [.5]], [3])]:
            with self.assertRaises(ValueError):
                fixed.fit(f, d)

    def test_dosage_scalar_boolean_and_float_are_not_literal_integers(self):
        for d in (1, [True], [1.], np.array([False]), [False, 1]):
            with self.assertRaises(ValueError):
                fixed.fit([[.2]*(2 if isinstance(d, list) and len(d) == 2 else 1),
                           [.5]*(2 if isinstance(d, list) and len(d) == 2 else 1)], d)

    def test_iteration_cap_no_false_convergence(self):
        result = fixed.fit([[.1]*20, [.9]*20], [0]*20, max_iterations=1)
        self.assertEqual(result['status'], 'UNKNOWN')
        self.assertIsNone(result['coefficients'])

    def test_kinship_gate_missing_or_split_families_reject(self):
        partitions = {'train': [0, 1], 'test': [2]}
        with self.assertRaises(ValueError):
            fixed.require_kinship_evidence(None, 'hash', partitions)
        evidence = {'schema': 'biolens-reference-kinship/1', 'referenceSha256': 'hash',
                    'allReferencePairsScreened': True, 'method': 'fixture', 'methodVersion': '1',
                    'threshold': .0884, 'relatedComponents': [[0, 2]]}
        with self.assertRaises(ValueError):
            fixed.require_kinship_evidence(evidence, 'hash', partitions)
        evidence['relatedComponents'] = [[0, 1]]
        self.assertTrue(fixed.require_kinship_evidence(evidence, 'hash', partitions))


if __name__ == '__main__':
    unittest.main()
