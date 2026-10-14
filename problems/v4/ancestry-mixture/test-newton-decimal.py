import decimal
import importlib.util
import pathlib
import unittest
import numpy as np

spec = importlib.util.spec_from_file_location('candidate', pathlib.Path(__file__).with_name('newton-decimal.py'))
model = importlib.util.module_from_spec(spec)
spec.loader.exec_module(model)
D = decimal.Decimal
old_spec = importlib.util.spec_from_file_location('original_tests', pathlib.Path(__file__).with_name('test-newton-fixed-frequency.py'))
original_tests = importlib.util.module_from_spec(old_spec)
old_spec.loader.exec_module(original_tests)
original_tests.newton = model


class OriginalNewtonContracts(original_tests.NewtonTests):
    pass


class DecimalCandidate(unittest.TestCase):
    def test_independent_delta_high_precision(self):
        with decimal.localcontext() as ctx:
            ctx.prec = 80
            q, trial = [D('.4'), D('.6')], [D('.40000000000000000001'), D('.59999999999999999999')]
            f, d = [[D('.2'),D('.8')], [D('.7'),D('.3')]], [D(1),D(2)]
            def nll(weights):
                value = D(0)
                for column,dose in enumerate(d):
                    p = sum(weights[row]*f[row][column] for row in range(2))
                    value -= dose*p.ln()+(2-dose)*(1-p).ln()
                return value
            oracle = nll(trial)-nll(q)
            with decimal.localcontext() as lower:
                lower.prec = 64
                actual = model.delta(q,trial,f,d)
            self.assertLess(abs(actual-oracle), D('1e-63'))

    def test_gradient_hessian_independent_difference(self):
        with decimal.localcontext() as ctx:
            ctx.prec = 64
            q, f, d = [D('.4'), D('.6')], [[D('.2'),D('.8')],[D('.7'),D('.3')]], [D(1),D(2)]
            g, h = model.gradient_hessian(q,f,d)
            epsilon = D('1e-20')
            for column in range(2):
                plus, minus = list(q), list(q)
                plus[column] += epsilon
                minus[column] -= epsilon
                gp = model.gradient_hessian(plus,f,d)[0]
                gm = model.gradient_hessian(minus,f,d)[0]
                for row in range(2):
                    self.assertLess(abs((gp[row]-gm[row])/(2*epsilon)-h[row][column]), D('1e-35'))

    def test_independent_k2_and_k3_oracles(self):
        f = np.array([[.1]*20,[.9]*20])
        d = np.array([0]*4+[1]*12+[2]*4,dtype=np.uint8)
        result = model.fit(f,d)
        self.assertEqual(result['status'],'OPTIMIZED_UNCALIBRATED')
        self.assertAlmostEqual(result['coefficients'][0],.5,places=9)
        # Two independent loci, empirical p=.44 at both, unique INTERIOR optimum.
        # A boundary FW gap is quadratic in coefficient error, so it is not an
        # oracle for 1e-8 coordinate accuracy at the unchanged1e-7 gap threshold.
        f = np.array([[.2,.2]*50,[.8,.2]*50,[.2,.8]*50])
        d = np.array([0]*12+[1]*88,dtype=np.uint8)
        result = model.fit(f,d)
        self.assertEqual(result['status'],'OPTIMIZED_UNCALIBRATED')
        np.testing.assert_allclose(result['coefficients'],[.2,.4,.4],atol=1e-8)
        self.assertLessEqual(result['simplexDualGap'],1e-7)

    def test_refinement_cap_and_strict_float_certificate(self):
        f = np.array([[.1,.2,.3],[.8,.7,.6]])
        d = np.array([0,1,2],dtype=np.uint8)
        q = np.array([.4,.6])
        point, certificate = model.refine(q,f,d,0)
        self.assertIsNone(point)
        self.assertEqual(certificate['decimalSteps'],0)
        point, certificate = model.refine(q,f,d,30)
        self.assertIsNotNone(point)
        gradient = model.v1.contract.objective_gradient(point,f,d)[1]
        self.assertLessEqual(max(0.,float(point@gradient-gradient.min())),1e-7)
        self.assertGreaterEqual(point.min(),0)
        self.assertLessEqual(abs(point.sum()-1),1e-9)
        self.assertTrue(all(D(value) < 0 for value in certificate['decimalObjectiveDeltas']))
        self.assertLessEqual(certificate['decimalSteps'],30)
        result = model.fit(f,d,max_iterations=1)
        self.assertEqual(result['status'],'UNKNOWN')
        self.assertEqual(result['iterations'],1)

    def test_missing_rank_input_caps_and_platform(self):
        f = np.array([[.2,.2],[.2,.2]])
        self.assertEqual(model.fit(f,np.array([1,1],dtype=np.uint8))['reason'],'unidentifiable-frequency-basis')
        for bad in (np.array([True,False]),np.array([1.,2.])):
            with self.assertRaises(ValueError):
                model.fit(f,bad)
        with self.assertRaises(ValueError):
            model.fit(f,np.array([1,1],dtype=np.uint8),decimal_limit=31)
        # Decimal arithmetic genuinely supplies precision even on Windows where
        # np.longdouble has the same mantissa; no extendedfloat dependency.
        with decimal.localcontext() as ctx:
            ctx.prec = 64
            self.assertNotEqual(D(1)+D('1e-50'),D(1))


if __name__ == '__main__':
    unittest.main()
