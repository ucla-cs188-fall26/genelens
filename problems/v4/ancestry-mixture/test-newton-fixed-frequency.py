import importlib.util
import pathlib
import unittest
import numpy as np

spec = importlib.util.spec_from_file_location('newton', pathlib.Path(__file__).with_name('newton-fixed-frequency.py'))
newton = importlib.util.module_from_spec(spec)
spec.loader.exec_module(newton)


class NewtonTests(unittest.TestCase):
    def test_hessian_matches_gradient_difference(self):
        f = np.array([[.1, .2], [.8, .3], [.4, .9]])
        q, d = np.array([.2, .3, .5]), np.array([1., 2.])
        _, _, h = newton.objective_gradient_hessian(q, f, d)
        for column in range(3):
            step = np.eye(3)[column]*1e-6
            plus = newton.objective_gradient_hessian(q+step, f, d)[1]
            minus = newton.objective_gradient_hessian(q-step, f, d)[1]
            np.testing.assert_allclose(h[:, column], (plus-minus)/2e-6, atol=1e-6)

    def test_independent_exact_two_and_three_component_oracles(self):
        for f in (np.array([[.1, .2], [.9, .8]]), np.array([[.1, .2], [.8, .3], [.4, .9]])):
            result = newton.fit(f, np.array([1, 1], dtype=np.uint8))
            self.assertEqual(result['status'], 'OPTIMIZED_UNCALIBRATED')
            expected = [.5, .5] if len(f) == 2 else np.linalg.solve(np.vstack((f.T, np.ones(3))), [.5, .5, 1])
            np.testing.assert_allclose(result['coefficients'], expected, atol=1e-6)
            self.assertLessEqual(result['simplexDualGap'], 1e-7)
            self.assertTrue(all(b <= a for a, b in zip(result['objectiveTrace'], result['objectiveTrace'][1:])))

    def test_boundary_mask_and_degeneracy(self):
        result = newton.fit([[.1, .2, .3], [.9, .8, .7]], [0, 0, 3])
        self.assertEqual(result['status'], 'OPTIMIZED_UNCALIBRATED')
        np.testing.assert_allclose(result['coefficients'], [1, 0], atol=1e-7)
        unknown = newton.fit([[.2, .3], [.2, .8]], [1, 3])
        self.assertIsNone(unknown['coefficients'])
        self.assertEqual(unknown['reason'], 'unidentifiable-frequency-basis')

    def test_maximum_iteration_and_bad_scientific_inputs(self):
        self.assertEqual(newton.fit([[.1], [.9]], [0], max_iterations=1)['status'], 'UNKNOWN')
        for d in (1, [True], [1.], [4], [3]):
            with self.assertRaises(ValueError):
                newton.fit([[.2], [.8]], d)


if __name__ == '__main__':
    unittest.main()
