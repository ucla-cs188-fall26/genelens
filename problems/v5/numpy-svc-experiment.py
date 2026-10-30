"""Offline saved-PC parity experiment. Never imported by production inference."""
import argparse
import hashlib
import io
import json
import pathlib
import time
import zipfile


def load_arrays(path, expected):
    import numpy as np
    with path.open('rb') as stream:
        raw = stream.read(8388609)
    if len(raw) > 8388608 or hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError('Artifact size/digest differs')
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        if sum(item.file_size for item in archive.infolist()) > 8388608:
            raise ValueError('Inflated artifact exceeds bound')
    with np.load(io.BytesIO(raw), allow_pickle=False) as saved:
        return {key: saved[key] for key in saved.files}


def couple(pairwise):
    # Independently expressed Wu-Lin-Weng method 2, as used by LIBSVM.
    # Primary algorithm references are recorded in the accompanying receipt.
    import numpy as np
    count = len(pairwise)
    q = np.zeros((count, count), dtype=np.float64)
    p = np.full(count, 1.0 / count, dtype=np.float64)
    for t in range(count):
        for j in range(count):
            if j != t:
                q[t, t] += pairwise[j, t] * pairwise[j, t]
                q[t, j] = -pairwise[j, t] * pairwise[t, j]
    for _ in range(max(100, count)):
        qp = np.zeros(count, dtype=np.float64)
        pqp = 0.0
        for t in range(count):
            for j in range(count):
                qp[t] += q[t, j] * p[j]
            pqp += p[t] * qp[t]
        if max(abs(qp[t] - pqp) for t in range(count)) < 0.005 / count:
            return p
        for t in range(count):
            difference = (pqp - qp[t]) / q[t, t]
            p[t] += difference
            denominator = 1.0 + difference
            pqp = (pqp + difference * (difference * q[t, t] + 2 * qp[t])) / denominator ** 2
            for j in range(count):
                qp[j] = (qp[j] + difference * q[t, j]) / denominator
                p[j] /= denominator
    raise ValueError('Probability coupling did not converge')


def predict_pcs(arrays, pcs):
    import numpy as np
    pcs = np.asarray(pcs, dtype=np.float64)
    support = arrays['support_vectors']
    starts = np.concatenate(([0], np.cumsum(arrays['n_support'])))
    votes = np.zeros((len(pcs), 5), dtype=np.int64)
    decisions = np.zeros((len(pcs), 10), dtype=np.float64)
    # Direct coordinate differences preserve the prediction kernel formula;
    # do not substitute the cancellation-prone squared-norm identity.
    kernels = np.empty((len(pcs), len(support)), dtype=np.float64)
    for index, vector in enumerate(support):
        difference = pcs - vector
        distance = np.zeros(len(pcs), dtype=np.float64)
        for coordinate in range(4):
            distance += difference[:, coordinate] * difference[:, coordinate]
        kernels[:, index] = np.exp(-float(arrays['gamma']) * distance)
    pair = 0
    for first in range(5):
        for second in range(first + 1, 5):
            score = np.zeros(len(pcs), dtype=np.float64)
            for index in range(int(starts[first]), int(starts[first + 1])):
                score += arrays['dual_coef'][second - 1, index] * kernels[:, index]
            for index in range(int(starts[second]), int(starts[second + 1])):
                score += arrays['dual_coef'][first, index] * kernels[:, index]
            score += arrays['intercept'][pair]
            decisions[:, pair] = score
            votes[:, first] += score > 0
            votes[:, second] += score <= 0
            pair += 1
    probabilities = np.empty((len(pcs), 5), dtype=np.float64)
    for row in range(len(pcs)):
        pairwise = np.zeros((5, 5), dtype=np.float64)
        pair = 0
        for first in range(5):
            for second in range(first + 1, 5):
                z = decisions[row, pair] * arrays['probA'][pair] + arrays['probB'][pair]
                probability = np.exp(-z) / (1 + np.exp(-z)) if z >= 0 else 1 / (1 + np.exp(z))
                pairwise[first, second] = min(max(probability, 1e-7), 1 - 1e-7)
                pairwise[second, first] = 1 - pairwise[first, second]
                pair += 1
        probabilities[row] = couple(pairwise)
    return np.argmax(votes, axis=1), probabilities


def experiment(candidate):
    import numpy as np
    raw = (candidate / 'validation.json').read_bytes()
    if len(raw) > 4194304:
        raise ValueError('Validation report exceeds bound')
    report = json.loads(raw)
    arrays = load_arrays(candidate / 'classifier.npz', report['artifactSha256'])
    gold = load_arrays(candidate / 'parity-gold.npz', report['goldArtifactSha256'])
    if gold['pcs'].shape != (3, 752, 4) or gold['probabilities'].shape != (3, 752, 5) or gold['labels'].shape != (3, 752):
        raise ValueError('Original gold dimensions differ')
    if not np.array_equal(gold['holdout_rows'], arrays['holdout_rows']):
        raise ValueError('Original holdout row identities differ')
    started = time.perf_counter()
    labels, probabilities = predict_pcs(arrays, gold['pcs'].reshape(-1, 4))
    expected_labels = gold['labels'].reshape(-1)
    expected_probabilities = gold['probabilities'].reshape(-1, 5)
    assigned = probabilities[np.arange(len(labels)), labels]
    expected_assigned = expected_probabilities[np.arange(len(labels)), expected_labels]
    passed = bool(np.array_equal(labels, expected_labels) and np.allclose(probabilities, expected_probabilities, atol=1e-10, rtol=1e-8) and np.allclose(assigned, expected_assigned, atol=1e-10, rtol=1e-8) and np.array_equal(assigned >= .65, expected_assigned >= .65))
    return {'schema': 'biolens-offline-saved-pc-svc-experiment/1', 'activated': False,
            'savedPCParityVerified': passed, 'samples': len(labels),
            'labelMismatches': int(np.sum(labels != expected_labels)),
            'maximumProbabilityError': float(np.max(np.abs(probabilities - expected_probabilities))),
            'maximumAssignedConfidenceError': float(np.max(np.abs(assigned - expected_assigned))),
            'inferenceSeconds': time.perf_counter() - started,
            'numpyVersion': np.__version__, 'tolerances': {'atol': 1e-10, 'rtol': 1e-8},
            'candidateArtifactSha256': report['artifactSha256'],
            'goldArtifactSha256': report['goldArtifactSha256'],
            'validationSha256': hashlib.sha256(raw).hexdigest(),
            'experimentSha256': hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(),
            'qualification': 'Saved-PC math only. No genotype/PCA/QC/source/cold/full-suite or production acceptance.'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('candidate', type=pathlib.Path)
    parser.add_argument('--output', type=pathlib.Path, required=True)
    args = parser.parse_args()
    if args.output.exists() or not args.output.parent.is_dir():
        parser.error('Fresh output in existing directory required')
    result = experiment(args.candidate)
    with args.output.open('x') as stream:
        json.dump(result, stream, indent=2)
    print(json.dumps(result))
    if not result['savedPCParityVerified']:
        raise SystemExit(1)
