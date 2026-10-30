"""Compare the offline candidate against the actual original loaded runtime."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import time


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


def compare(candidate):
    import numpy as np
    here = pathlib.Path(__file__).resolve().parent
    original = load_module('original_numeric_predictor', here.parent / 'v4/ancestry-reference/numeric-predictor.py')
    alternate = load_module('offline_numpy_svc_comparison', here / 'numpy-svc-experiment.py')
    report_raw = (candidate / 'validation.json').read_bytes()
    if hashlib.sha256(report_raw).hexdigest() != '23c3ec22ae9fcfd6156dc7407629430f89924b643a2408764da965ef7d5fea5a':
        raise ValueError('Original report differs')
    report = json.loads(report_raw)
    arrays = original.load_numeric_model(candidate / 'classifier.npz', report)
    from sklearn.svm import _libsvm
    support = arrays['support_vectors']
    rng = np.random.default_rng(20261030)
    samples = np.vstack((support, np.zeros((1, 4)), support * 0.5,
                         rng.normal(size=(512, 4)), rng.normal(size=(512, 4)) * 100))
    samples = np.ascontiguousarray(samples)
    arguments = (samples, arrays['support_indices'].astype(np.int32), np.ascontiguousarray(support), arrays['n_support'].astype(np.int32), np.ascontiguousarray(arrays['dual_coef']), arrays['intercept'], arrays['probA'], arrays['probB'])
    parameters = {'svm_type': 0, 'kernel': 'rbf', 'degree': 3, 'cache_size': 200, 'coef0': 0, 'gamma': float(arrays['gamma'])}
    expected_labels = _libsvm.predict(*arguments, **parameters).astype(int)
    expected_probabilities = _libsvm.predict_proba(*arguments, **parameters)
    labels, probabilities = alternate.predict_pcs(arrays, samples)
    assigned = probabilities[np.arange(len(labels)), labels]
    expected_assigned = expected_probabilities[np.arange(len(labels)), expected_labels]
    # Exact coincident pairwise probabilities also exercise the coupling tie.
    tied = alternate.couple(np.full((5, 5), 0.5))
    passed = bool(np.array_equal(labels, expected_labels) and np.allclose(probabilities, expected_probabilities, atol=1e-10, rtol=1e-8) and np.allclose(assigned, expected_assigned, atol=1e-10, rtol=1e-8) and np.array_equal(assigned >= .65, expected_assigned >= .65) and np.allclose(tied, np.full(5, .2), atol=1e-10, rtol=1e-8))
    return {'schema': 'biolens-offline-numpy-svc-runtime-comparison/1', 'activated': False, 'passed': passed, 'samples': len(labels), 'labelMismatches': int(np.sum(labels != expected_labels)), 'maximumProbabilityError': float(np.max(np.abs(probabilities - expected_probabilities))), 'maximumAssignedConfidenceError': float(np.max(np.abs(assigned - expected_assigned))), 'tolerances': {'atol': 1e-10, 'rtol': 1e-8}, 'validationSha256': hashlib.sha256(report_raw).hexdigest(), 'runnerSha256': hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(), 'qualification': 'Actual original libsvm comparison at support vectors, half-support vectors, zero and seeded synthetic PCs; not exhaustive input boundaries or cold/full acceptance.'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('candidate', type=pathlib.Path)
    parser.add_argument('--output', type=pathlib.Path, required=True)
    args = parser.parse_args()
    if args.output.exists() or not args.output.parent.is_dir():
        parser.error('Fresh output in existing directory required')
    started = time.perf_counter()
    result = compare(args.candidate)
    result['totalSecondsIncludingImports'] = time.perf_counter() - started
    with args.output.open('x') as stream:
        json.dump(result, stream, indent=2)
    print(json.dumps(result))
    if not result['passed']:
        raise SystemExit(1)
