"""Independent active-set Newton simplex candidate; no SLSQP convergence dependency."""
import importlib.util
import pathlib
import numpy as np

spec = importlib.util.spec_from_file_location('objective_contract', pathlib.Path(__file__).with_name('fixed-frequency.py'))
contract = importlib.util.module_from_spec(spec)
spec.loader.exec_module(contract)


def objective_gradient_hessian(q, f, d):
    value, gradient = contract.objective_gradient(q, f, d)
    p = q@f
    weights = d/(p*p)+(2-d)/((1-p)*(1-p))
    return value, gradient, (f*weights)@f.T


def fit(frequencies, dosages, max_iterations=1000, tolerance=1e-7):
    f, d, observed = contract.inputs(frequencies, dosages)
    if type(max_iterations) is not int or max_iterations <= 0 or type(tolerance) not in (int, float) or not np.isfinite(tolerance) or tolerance <= 0:
        raise ValueError('Explicit positive iteration/KKT bounds required')
    rank = int(np.linalg.matrix_rank((f[:-1]-f[-1]).T))
    if rank < len(f)-1:
        return {'status': 'UNKNOWN', 'reason': 'unidentifiable-frequency-basis', 'coefficients': None,
                'observedMarkers': int(observed.sum()), 'contrastRank': rank}
    q = np.full(len(f), 1/len(f))
    history = []
    pairwise_fallbacks = 0
    reason = 'iteration-budget-exhausted'
    for iteration in range(max_iterations):
        value, gradient, hessian = objective_gradient_hessian(q, f, d)
        history.append(value)
        gap = max(0., float(q@gradient-gradient.min()))
        feasible = q.min() >= 0 and abs(q.sum()-1) <= 1e-9
        if feasible and gap <= tolerance:
            return {'status': 'OPTIMIZED_UNCALIBRATED', 'reason': None, 'coefficients': q.tolist(),
                    'objective': value, 'simplexDualGap': gap, 'iterations': iteration,
                    'observedMarkers': int(observed.sum()), 'contrastRank': rank, 'validatedModel': False,
                    'algorithm': 'independent-active-set-Newton-simplex/1', 'pairwiseFallbacks': pairwise_fallbacks,
                    'objectiveTrace': history, 'interpretation': 'Modern reference-component coefficients, not genealogy'}
        receiver = int(np.argmin(gradient))
        active = sorted(set(np.flatnonzero(q > 0).tolist()+[receiver]))
        h = hessian[np.ix_(active, active)]
        kkt = np.block([[h, np.ones((len(active), 1))], [np.ones((1, len(active))), np.zeros((1, 1))]])
        direction = np.zeros(len(q))
        try:
            direction[active] = np.linalg.solve(kkt, np.r_[-gradient[active], 0])[:-1]
        except np.linalg.LinAlgError:
            direction[:] = 0
        # A zero-bound coordinate cannot move negative; use an exact feasible
        # pairwise line if the reduced Newton system picks an invalid active set.
        invalid = np.any((q == 0)&(direction < 0)) or not np.all(np.isfinite(direction)) or gradient@direction >= 0
        negative = direction < 0
        upper = min(1., float(np.min(-q[negative]/direction[negative]))) if negative.any() else 0.
        if invalid or upper <= 0:
            pairwise_fallbacks += 1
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
        candidate_value, _ = contract.objective_gradient(trial, f, d)
        # Strictly monotone reported objective, not relaxed convergence tolerance.
        for _ in range(50):
            if candidate_value <= value:
                break
            amount /= 2
            trial = np.maximum(q+amount*direction, 0)
            trial /= trial.sum()
            candidate_value, _ = contract.objective_gradient(trial, f, d)
        if candidate_value > value or np.array_equal(trial, q):
            reason = 'monotone-line-search-stagnation'
            break
        q = trial
    value, gradient = contract.objective_gradient(q, f, d)
    return {'status': 'UNKNOWN', 'reason': reason, 'coefficients': None, 'objective': value,
            'simplexDualGap': max(0., float(q@gradient-gradient.min())), 'iterations': len(history),
            'observedMarkers': int(observed.sum()), 'contrastRank': rank, 'validatedModel': False,
            'algorithm': 'independent-active-set-Newton-simplex/1', 'objectiveTrace': history,
            'pairwiseFallbacks': pairwise_fallbacks}
