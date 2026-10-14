import importlib.util
import pathlib
import unittest
from decimal import Decimal, localcontext
import numpy as np

directory = pathlib.Path(__file__).parent
def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, directory/filename)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value
candidate = load('candidate', 'newton-stable-delta.py')
original_tests = load('original_tests', 'test-newton-fixed-frequency.py')
original_tests.newton = candidate


class StableNewtonTests(original_tests.NewtonTests):
    def test_stable_difference_matches_80digit_decimal_not_large_subtraction(self):
        f = np.array([[.1, .2], [.9, .8]])
        d = np.array([1., 1.])
        for q, trial in ((np.array([.6, .4]), np.array([.6+1e-12, .4-1e-12])),
                         (np.array([.5, .5]), np.array([.5+1e-12, .5-1e-12]))):
            with localcontext() as context:
                context.prec = 80
                def objective(weights):
                    value = Decimal(0)
                    for marker in range(2):
                        p = sum(Decimal.from_float(float(weights[k]))*Decimal.from_float(float(f[k, marker])) for k in range(2))
                        value -= p.ln()+(1-p).ln()
                    return value
                expected = float(objective(trial)-objective(q))
            actual = candidate.stable_difference(q, trial, f, d)
            self.assertAlmostEqual(actual, expected, delta=max(1e-27, abs(expected)*1e-8))


if __name__ == '__main__':
    unittest.main()
