"""Independent fixed-frequency simplex MLE, not a calibrated ancestry adapter."""
import numpy as np
from scipy.optimize import minimize


def inputs(frequencies, dosages):
    f, d = np.asarray(frequencies, dtype=float), np.asarray(dosages)
    if d.ndim != 1 or f.ndim != 2 or f.shape[0] < 2 or f.shape[1] != d.shape[0]:
        raise ValueError('Expected K x M frequencies and M diploid dosages')
    if not np.all(np.isfinite(f)) or not np.all((f > 0) & (f < 1)):
        raise ValueError('Declared frequencies must be finite and strictly within (0,1)')
    if d.dtype.kind not in 'iu' or any(isinstance(value, (bool, np.bool_)) for value in dosages) or not np.all(np.isin(d, [0, 1, 2, 3])):
        raise ValueError('Dosages must be 0/1/2 or missing 3')
    observed = d != 3
    if not observed.any():
        raise ValueError('No observed diploid markers')
    return f[:, observed], d[observed].astype(float), observed


def objective_gradient(q, f, d):
    p = q @ f
    objective = -np.sum(d*np.log(p)+(2-d)*np.log1p(-p))
    gradient = f @ ((2-d)/(1-p)-d/p)
    return float(objective), gradient


def polish(q, f, d, tolerance, maximum_steps=300):
    """Feasible convex pairwise exact line search, retaining the original KKT gate."""
    q = np.maximum(q, 0)
    q = q/q.sum()
    for step in range(maximum_steps):
        _, gradient = objective_gradient(q, f, d)
        if q@gradient-gradient.min() <= tolerance:
            return q, step
        donor = int(np.flatnonzero(q > 0)[np.argmax(gradient[q > 0])])
        receiver = int(np.argmin(gradient))
        direction = f[receiver]-f[donor]
        p = q@f
        def derivative(amount):
            probability = p+amount*direction
            return direction@((2-d)/(1-probability)-d/probability)
        upper = q[donor]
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
        q[donor] -= amount
        q[receiver] += amount
    return q, maximum_steps


def fit(frequencies, dosages, max_iterations=1000, tolerance=1e-7):
    """Return optimizer evidence; rank/convergence failures NEVER return percentages."""
    f, d, observed = inputs(frequencies, dosages)
    if type(max_iterations) is not int or max_iterations <= 0 or not np.isfinite(tolerance) or tolerance <= 0:
        raise ValueError('Explicit positive solver bounds required')
    contrasts = (f[:-1]-f[-1]).T
    rank = int(np.linalg.matrix_rank(contrasts))
    if rank < f.shape[0]-1:
        return {'status': 'UNKNOWN', 'reason': 'unidentifiable-frequency-basis', 'coefficients': None,
                'observedMarkers': int(observed.sum()), 'contrastRank': rank}
    result = minimize(lambda q: objective_gradient(q, f, d), np.full(len(f), 1/len(f)), jac=True,
                      method='SLSQP', bounds=[(0, 1)]*len(f),
                      constraints=[{'type': 'eq', 'fun': lambda q: q.sum()-1,
                                    'jac': lambda q: np.ones(len(f))}],
                      options={'maxiter': max_iterations, 'ftol': 1e-12})
    q = result.x
    polishing_steps = 0
    # Do not turn an explicitly failed/capped optimizer into a successful fit.
    if result.success and np.min(q) >= -1e-10 and abs(q.sum()-1) <= 1e-9:
        q, polishing_steps = polish(q, f, d, tolerance)
    value, gradient = objective_gradient(q, f, d)
    # Frank-Wolfe simplex dual gap bounds objective suboptimality for this convex model.
    gap = max(0., float(q @ gradient-gradient.min()))
    feasible = np.all(np.isfinite(q)) and np.min(q) >= -1e-10 and abs(q.sum()-1) <= 1e-9
    accepted = bool(result.success and feasible and np.isfinite(value) and gap <= tolerance)
    return {'status': 'OPTIMIZED_UNCALIBRATED' if accepted else 'UNKNOWN',
            'reason': None if accepted else 'solver-convergence-or-kkt-failure',
            'coefficients': q.tolist() if accepted else None, 'observedMarkers': int(observed.sum()),
            'objective': value, 'simplexDualGap': gap, 'iterations': int(result.nit),
            'solverMessage': str(result.message), 'contrastRank': rank,
            'polishingSteps': polishing_steps,
            'validatedModel': False, 'interpretation': 'Fixed reference-component coefficients; not genealogical ancestry'}


def require_kinship_evidence(evidence, reference_hash, partitions):
    """Missing kinship work cannot silently authorize validation or model release."""
    if not isinstance(evidence, dict) or evidence.get('schema') != 'biolens-reference-kinship/1':
        raise ValueError('Independent kinship evidence required before validated fitting')
    if evidence.get('referenceSha256') != reference_hash or evidence.get('allReferencePairsScreened') is not True:
        raise ValueError('Kinship evidence must bind exact reference and complete pair coverage')
    if not evidence.get('method') or not evidence.get('methodVersion') or not evidence.get('threshold'):
        raise ValueError('Declared kinship method/version/threshold required')
    owner = {row: name for name, rows in partitions.items() for row in rows}
    if len(owner) != sum(map(len, partitions.values())):
        raise ValueError('Partition overlap')
    for family in evidence.get('relatedComponents', []):
        if not isinstance(family, list) or not family or any(row not in owner for row in family):
            raise ValueError('Malformed kinship component')
        if len({owner[row] for row in family}) != 1:
            raise ValueError('Related component crosses training/calibration/test')
    return True
