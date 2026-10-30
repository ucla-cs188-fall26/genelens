"""NumPy-only inference for the unchanged five-class saved SVC.

Math is independently expressed; see problems/v5/numpy-svc-experiment-20261030.txt.
Input/artifact validation remains in numeric-predictor.py.
"""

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
    # LIBSVM keeps the last iterate when its fixed iteration budget is reached.
    # Preserve that behavior rather than introducing a new rejection condition.
    return p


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


