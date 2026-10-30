"""Real alternate-runtime input/artifact rejection and import-boundary checks."""
import copy
import hashlib
import importlib.util
import json
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'problems/v4/ancestry-reference'
BUNDLE = SOURCE / 'runtime-bundle'
spec = importlib.util.spec_from_file_location('actual_numeric_predictor', SOURCE / 'numeric-predictor.py')
numeric = importlib.util.module_from_spec(spec)
spec.loader.exec_module(numeric)
numeric._classifier_runtime = 'numpy-v1'


class RuntimeChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = json.loads((BUNDLE / 'validation.json').read_text())
        cls.report['numericRuntimeParityVerified'] = True
        cls.markers = (BUNDLE / 'GRCH37.sites').read_text().splitlines()
        cls.sample = json.loads((ROOT / 'e2e/helpers/public-reference-HG00096.json').read_text())['dosages']

    def predict(self, **changes):
        args = {'artifact': BUNDLE / 'classifier.npz', 'report': self.report,
                'dosages': self.sample, 'assembly': 'GRCh37', 'ordered_markers': self.markers}
        args.update(changes)
        return numeric.predict(**args)

    def test_original_public_sample_and_no_heavy_import(self):
        result = self.predict()
        self.assertEqual(result['classification'], 'EUR')
        self.assertGreaterEqual(result['classifierConfidence'], .65)
        self.assertEqual(result['numericRuntime']['id'], 'biolens-numpy-svc-v1')
        self.assertEqual(result['numericRuntime']['numpyVersion'], self.report['dependencies']['numpy'])
        self.assertEqual(result['numericRuntime']['implementationSha256'], hashlib.sha256((SOURCE / 'numpy_svc_runtime.py').read_bytes()).hexdigest())
        self.assertFalse(any(name == 'sklearn' or name.startswith('sklearn.') or name == 'scipy' or name.startswith('scipy.') for name in sys.modules))

    def test_source_and_dosage_rejections(self):
        for patch in ({'assembly': 'hg38'}, {'ordered_markers': self.markers[::-1]},
                      {'dosages': self.sample[:-1]}, {'dosages': [3] * 23770},
                      {'dosages': [True] + self.sample[1:]},
                      {'dosages': [1.0] + self.sample[1:]},
                      {'dosages': [4] + self.sample[1:]}):
            with self.subTest(patch=list(patch)):
                self.assertEqual(self.predict(**patch)['classification'], 'UNKNOWN')
        for field in ('validated', 'numericRuntimeParityVerified'):
            report = {**self.report, field: False}
            self.assertEqual(self.predict(report=report)['classification'], 'UNKNOWN')

    def test_original_exact_coverage_boundary(self):
        values = self.sample.copy()
        values[21393:] = [3] * (23770 - 21393)
        accepted = self.predict(dosages=values)
        self.assertIn('classifierConfidence', accepted)
        self.assertNotIn('reason', accepted)
        values[21392] = 3
        rejected = self.predict(dosages=values)
        self.assertEqual(rejected['classification'], 'UNKNOWN')
        self.assertEqual(rejected['reason'], 'Insufficient nonmissing genotype coverage')

    def test_actual_launcher_runtime_selection_is_not_request_controlled(self):
        import os
        spec = importlib.util.spec_from_file_location('actual_classifier_launcher', SOURCE / 'predict-classifier.py')
        launcher = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(launcher)
        manifest = json.loads((BUNDLE / 'model-manifest.json').read_text())
        payload = {'model': manifest['model'], 'dosages': self.sample,
                   'runtime': 'libsvm', 'numericRuntime': {'id': 'untrusted'}}
        with patch.dict(os.environ, {'BIOLENS_CLASSIFIER_RUNTIME': 'numpy-v1'}):
            result = launcher.infer(BUNDLE, payload)
        self.assertEqual(result['classification'], 'EUR')
        self.assertEqual(result['numericRuntime']['id'], 'biolens-numpy-svc-v1')
        with patch.dict(os.environ):
            os.environ.pop('BIOLENS_CLASSIFIER_RUNTIME', None)
            default_result = launcher.infer(BUNDLE, payload)
        self.assertEqual(default_result, result)
        with patch.dict(os.environ, {'BIOLENS_CLASSIFIER_RUNTIME': 'unsupported'}):
            with self.assertRaisesRegex(ValueError, 'Unsupported classifier numeric runtime'):
                launcher.infer(BUNDLE, payload)
        self.assertFalse(any(name == 'sklearn' or name.startswith('sklearn.') or name == 'scipy' or name.startswith('scipy.') for name in sys.modules))

    def test_artifact_and_dependency_rejections(self):
        import numpy as np
        wrong = copy.deepcopy(self.report)
        wrong['dependencies']['numpy'] = 'wrong'
        self.assertEqual(self.predict(report=wrong)['classification'], 'UNKNOWN')
        wrong = copy.deepcopy(self.report)
        wrong['dependencies']['sklearn'] = 'wrong'
        self.assertEqual(self.predict(report=wrong)['classification'], 'UNKNOWN')
        wrong = {**self.report, 'artifactSha256': '0' * 64}
        self.assertEqual(self.predict(report=wrong)['classification'], 'UNKNOWN')
        arrays = numeric.load_numeric_model(BUNDLE / 'classifier.npz', self.report)
        mutations = [lambda a: a.pop('gamma'),
                     lambda a: a.update(gamma=np.array(-1.0)),
                     lambda a: a.update(pca_variance=np.zeros(4)),
                     lambda a: a.update(classes=np.arange(5)[::-1]),
                     lambda a: a.update(probA=np.full(10, np.nan)),
                     lambda a: a.update(intercept=np.zeros(9)),
                     lambda a: a.update(n_support=np.zeros(5, dtype=int)),
                     lambda a: a.update(support_indices=np.full_like(a['support_indices'], -1))]
        with tempfile.TemporaryDirectory(prefix='biolens-numpy-runtime-') as directory:
            path = pathlib.Path(directory) / 'classifier.npz'
            for index, mutate in enumerate(mutations):
                changed = {key: value.copy() for key, value in arrays.items()}
                mutate(changed)
                np.savez(path, **changed)
                report = {**self.report, 'artifactSha256': hashlib.sha256(path.read_bytes()).hexdigest()}
                with self.subTest(mutation=index):
                    self.assertEqual(self.predict(artifact=path, report=report)['classification'], 'UNKNOWN')


if __name__ == '__main__':
    unittest.main()
