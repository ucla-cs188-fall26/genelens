"""Separate Newton v2: compensated log1p objective differences, unchanged KKT gate."""
import importlib.util
import math
import pathlib
import numpy as np

spec = importlib.util.spec_from_file_location('newton_v1', pathlib.Path(__file__).with_name('newton-fixed-frequency.py'))
v1 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v1)
objective_gradient_hessian = v1.objective_gradient_hessian


def stable_difference(q, trial, f, d):
    p, change = q@f, (trial-q)@f
    terms = -d*np.log1p(change/p)-(2-d)*np.log1p(-change/(1-p))
    return math.fsum(terms.tolist())


def fit(frequencies, dosages, max_iterations=1000, tolerance=1e-7):
    f, d, observed = v1.contract.inputs(frequencies, dosages)
    if type(max_iterations) is not int or max_iterations <= 0 or type(tolerance) not in (int, float) or not np.isfinite(tolerance) or tolerance <= 0:
        raise ValueError('Explicit positive iteration/KKT bounds required')
    rank = int(np.linalg.matrix_rank((f[:-1]-f[-1]).T))
    if rank < len(f)-1:
        return {'status': 'UNKNOWN', 'reason': 'unidentifiable-frequency-basis', 'coefficients': None,
                'observedMarkers': int(observed.sum()), 'contrastRank': rank}
    q = np.full(len(f), 1/len(f))
    history, fallbacks = [], 0
    value = v1.contract.objective_gradient(q, f, d)[0]
    reason = 'iteration-budget-exhausted'
    for iteration in range(max_iterations):
        independent_value, gradient, hessian = v1.objective_gradient_hessian(q, f, d)
        history.append(value)
        gap = max(0., float(q@gradient-gradient.min()))
        if q.min() >= 0 and abs(q.sum()-1) <= 1e-9 and gap <= tolerance:
            return {'status': 'OPTIMIZED_UNCALIBRATED', 'reason': None, 'coefficients': q.tolist(),
                    'objective': value, 'independentObjective': independent_value,
                    'objectiveEvaluation': 'Initial NLL plus compensated log1p increments; independent final NLL retained',
                    'simplexDualGap': gap, 'iterations': iteration, 'observedMarkers': int(observed.sum()),
                    'contrastRank': rank, 'validatedModel': False, 'algorithm': 'independent-active-set-Newton-stable-delta/2',
                    'pairwiseFallbacks': fallbacks, 'objectiveTrace': history}
        receiver = int(np.argmin(gradient))
        active = sorted(set(np.flatnonzero(q > 0).tolist()+[receiver]))
        h = hessian[np.ix_(active, active)]
        kkt = np.block([[h, np.ones((len(active), 1))], [np.ones((1, len(active))), np.zeros((1, 1))]])
        direction = np.zeros(len(q))
        try:
            direction[active] = np.linalg.solve(kkt, np.r_[-gradient[active], 0])[:-1]
        except np.linalg.LinAlgError:
            direction[:] = 0
        negative = direction < 0
        upper = min(1., float(np.min(-q[negative]/direction[negative]))) if negative.any() else 0.
        if np.any((q == 0)&negative) or not np.all(np.isfinite(direction)) or gradient@direction >= 0 or upper <= 0:
            fallbacks += 1
            positive = np.flatnonzero(q > 0)
            donor = int(positive[np.argmax(gradient[positive])])
            direction[:] = 0
            direction[receiver], direction[donor] = 1., -1.
            upper = q[donor]
        p, change = q@f, direction@f
        def derivative(amount):
            probability = p+amount*change
            return float(change@((2-d)/(1-probability)-d/probability))
        if upper <= 0 or derivative(0) >= 0:
            reason = 'no-feasible-descent-direction'
            break
        if derivative(upper) <= 0:
            amount = upper
        else:
            lower = 0.
            for _ in range(50):
                middle = (lower+upper)/2
                if derivative(middle) < 0:
                    lower = middle
                else:
                    upper = middle
            amount = (lower+upper)/2
        trial = np.maximum(q+amount*direction, 0)
        trial /= trial.sum()
        difference = stable_difference(q, trial, f, d)
        for _ in range(50):
            if difference <= 0:
                break
            amount /= 2
            trial = np.maximum(q+amount*direction, 0)
            trial /= trial.sum()
            difference = stable_difference(q, trial, f, d)
        if difference > 0 or np.array_equal(trial, q):
            reason = 'monotone-line-search-stagnation'
            break
        value += difference
        q = trial
    independent_value, gradient = v1.contract.objective_gradient(q, f, d)
    return {'status': 'UNKNOWN', 'reason': reason, 'coefficients': None, 'objective': value,
            'independentObjective': independent_value, 'simplexDualGap': max(0., float(q@gradient-gradient.min())),
            'iterations': len(history), 'observedMarkers': int(observed.sum()), 'contrastRank': rank,
            'validatedModel': False, 'algorithm': 'independent-active-set-Newton-stable-delta/2',
            'objectiveTrace': history, 'pairwiseFallbacks': fallbacks}
