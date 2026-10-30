"""Offline original-input parity for the NumPy SVC experiment; no activation."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import time


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def check(directory, identity_path, candidate, runtime=False):
    import numpy as np
    here = pathlib.Path(__file__).resolve().parent
    validator = module('original_classifier_validation', here.parent / 'v4/ancestry-reference/validate-classifier.py')
    experiment = module('offline_numpy_svc', here / 'numpy-svc-experiment.py')
    actual = None
    if runtime:
        actual = module('actual_numpy_numeric_predictor', here.parent / 'v4/ancestry-reference/numeric-predictor.py')
        actual._classifier_runtime = 'numpy-v1'
    raw = (candidate / 'validation.json').read_bytes()
    if len(raw) > 4194304 or hashlib.sha256(raw).hexdigest() != '23c3ec22ae9fcfd6156dc7407629430f89924b643a2408764da965ef7d5fea5a':
        raise ValueError('Original validation report differs')
    report = json.loads(raw)
    with identity_path.open('rb') as stream:
        identity_raw = stream.read(4194305)
    if len(identity_raw) > 4194304 or hashlib.sha256(identity_raw).hexdigest() != report['identityReportSha256']:
        raise ValueError('Original identity report differs')
    identity = json.loads(identity_raw)
    fresh = validator.inspector.inspect(directory, builds=('37',))
    samples = [line.split()[0] for line in (directory / 'samples.panel').read_text().splitlines()[1:] if line.strip()]
    sites = (directory / 'GRCH37.sites').read_text().splitlines()
    validator.require_identity(identity, fresh, samples, sites)
    if report['reference'] != fresh or report['markerOrderSha256'] != validator.digest(sites) or report['sampleOrderSha256'] != validator.digest(samples):
        raise ValueError('Original reference/order proof differs')
    arrays = experiment.load_arrays(candidate / 'classifier.npz', report['artifactSha256'])
    if actual is not None:
        arrays = actual.load_numeric_model(candidate / 'classifier.npz', report)
    gold = experiment.load_arrays(candidate / 'parity-gold.npz', report['goldArtifactSha256'])
    rows = arrays['holdout_rows']
    if len(rows) != 752 or report['goldProtocol'] != {'fractions': [0, .1, .25], 'holdoutRows': rows.tolist(), 'seed': report['seed'], 'atol': 1e-10, 'rtol': 1e-8}:
        raise ValueError('Original protocol differs')
    if not validator.validation_gate(report['metrics'], report['criteria'], arrays['train_rows'].tolist(), rows.tolist()):
        raise ValueError('Original internal validation gates fail')
    if gold['pcs'].shape != (3, 752, 4) or gold['probabilities'].shape != (3, 752, 5) or gold['labels'].shape != (3, 752) or not np.array_equal(gold['holdout_rows'], rows):
        raise ValueError('Original gold shape/identity differs')
    with validator.inspector.gzip.open(directory / 'GRCH37.sites.bin.gz', 'rb') as stream:
        matrix = np.frombuffer(validator.inspector.bounded_read(stream, 23770 * 2504), dtype=np.uint8).reshape(23770, 2504).T
    outcomes = []
    for index, fraction in enumerate((0, .1, .25)):
        values = matrix[rows].copy()
        rng = np.random.default_rng(report['seed'] + int(fraction * 1000))
        for row in range(len(values)):
            available = np.flatnonzero(values[row] != 3)
            count = validator.additional_missing_count(23770, int(np.sum(values[row] == 3)), fraction)
            values[row, rng.choice(available, size=count, replace=False)] = 3
        if hashlib.sha256(values.tobytes()).hexdigest() != report['goldRowInputSha256'][index] or [hashlib.sha256(row.tobytes()).hexdigest() for row in values] != report['goldSampleInputSha256'][index]:
            raise ValueError('Original per-batch/per-sample genotype masks differ')
        started = time.perf_counter()
        if actual is not None:
            labels, probabilities, pcs = actual.raw_numeric_prediction(arrays, values)
        else:
            pcs = np.ascontiguousarray((np.asarray(values, dtype=np.float64) - arrays['pca_mean']) @ arrays['pca_components'].T / np.sqrt(arrays['pca_variance']))
            labels, probabilities = experiment.predict_pcs(arrays, pcs)
        assigned = probabilities[np.arange(752), labels]
        expected_assigned = gold['probabilities'][index, np.arange(752), gold['labels'][index]]
        rejected = (values != 3).mean(axis=1) < .9
        qc_passed = bool(np.all(rejected) if fraction == .25 else not np.any(rejected))
        passed = bool(np.array_equal(labels, gold['labels'][index]) and np.allclose(probabilities, gold['probabilities'][index], atol=1e-10, rtol=1e-8) and np.allclose(pcs, gold['pcs'][index], atol=1e-10, rtol=1e-8) and np.allclose(assigned, expected_assigned, atol=1e-10, rtol=1e-8) and np.array_equal(assigned >= .65, expected_assigned >= .65) and qc_passed)
        outcomes.append({'fraction': fraction, 'samples': 752, 'passed': passed, 'maximumPCError': float(np.max(np.abs(pcs - gold['pcs'][index]))), 'maximumProbabilityError': float(np.max(np.abs(probabilities - gold['probabilities'][index]))), 'maximumAssignedConfidenceError': float(np.max(np.abs(assigned - expected_assigned))), 'qcUnknownFraction': float(np.mean(rejected)), 'pcaAndPredictionSeconds': time.perf_counter() - started})
    return {'schema': 'biolens-offline-numpy-svc-genotype-parity/1', 'activated': False, 'runtime': 'numpy-v1' if runtime else 'offline-experiment', 'implementationSha256': hashlib.sha256((here.parent / 'v4/ancestry-reference/numpy_svc_runtime.py').read_bytes()).hexdigest() if runtime else None, 'originalInputParityVerified': all(item['passed'] for item in outcomes), 'outcomes': outcomes, 'tolerances': {'atol': 1e-10, 'rtol': 1e-8}, 'validationSha256': hashlib.sha256(raw).hexdigest(), 'identitySha256': hashlib.sha256(identity_raw).hexdigest(), 'experimentSha256': hashlib.sha256((here / 'numpy-svc-experiment.py').read_bytes()).hexdigest(), 'runnerSha256': hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(), 'qualification': 'Original reference/sample/mask/PCA/numeric/confidence/coverage parity only. Runtime boundary/source rejection and cold/full-suite performance remain unverified; not production activation.'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=pathlib.Path)
    parser.add_argument('identity', type=pathlib.Path)
    parser.add_argument('candidate', type=pathlib.Path)
    parser.add_argument('--output', type=pathlib.Path, required=True)
    parser.add_argument('--runtime', action='store_true', help='Test actual opt-in runtime and original array validator')
    args = parser.parse_args()
    if args.output.exists() or not args.output.parent.is_dir():
        parser.error('Fresh output in existing directory required')
    result = check(args.directory, args.identity, args.candidate, args.runtime)
    with args.output.open('x') as stream:
        json.dump(result, stream, indent=2)
    print(json.dumps(result))
    if not result['originalInputParityVerified']:
        raise SystemExit(1)
