"""Separate v3: Decimal64 near-optimum refinement with strict float certificate.

Numerical candidate only. No source basis, statistical gate or scientific input
contract is changed. Total step cap1000, refinement cap30; failure staysUNKNOWN.
"""
import decimal
import importlib.util
import pathlib
import numpy as np

spec = importlib.util.spec_from_file_location('v1', pathlib.Path(__file__).with_name('newton-fixed-frequency.py'))
v1 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v1)
D = decimal.Decimal
objective_gradient_hessian = v1.objective_gradient_hessian


def exact(value):
    return D.from_float(float(value))


def log1p(value):
    if abs(value) >= D('.01'):
        return (1+value).ln()
    power, result = value, value
    for order in range(2, 201):
        power *= -value
        term = power/order
        result += term
        if abs(term) < D('1e-65'):
            return result
    raise ValueError('Decimal log1p series budget')


def gradient_hessian(q, f, d):
    k = len(q)
    gradient = [D(0) for _ in q]
    hessian = [[D(0) for _ in q] for _ in q]
    for column, dose in enumerate(d):
        p = sum(q[row]*f[row][column] for row in range(k))
        if not 0 < p < 1:
            raise ValueError('Decimal probability outside open unit interval')
        first = (2-dose)/(1-p)-dose/p
        second = dose/(p*p)+(2-dose)/((1-p)*(1-p))
        for row in range(k):
            gradient[row] += f[row][column]*first
            for other in range(row+1):
                hessian[row][other] += f[row][column]*f[other][column]*second
    for row in range(k):
        for other in range(row):
            hessian[other][row] = hessian[row][other]
    return gradient, hessian


def delta(q, trial, f, d):
    result = D(0)
    for column, dose in enumerate(d):
        p = sum(q[row]*f[row][column] for row in range(len(q)))
        change = sum((trial[row]-q[row])*f[row][column] for row in range(len(q)))
        result -= dose*log1p(change/p)+(2-dose)*log1p(-change/(1-p))
    return result


def solve(matrix, right):
    """Partial-pivot small Decimal linear system, independent of NumPy linalg."""
    rows = [list(row)+[value] for row, value in zip(matrix, right)]
    count = len(rows)
    for column in range(count):
        pivot = max(range(column, count), key=lambda row: abs(rows[row][column]))
        if rows[pivot][column] == 0:
            raise ValueError('Singular Decimal KKT system')
        rows[column], rows[pivot] = rows[pivot], rows[column]
        scale = rows[column][column]
        rows[column] = [value/scale for value in rows[column]]
        for row in range(count):
            if row != column:
                scale = rows[row][column]
                rows[row] = [value-scale*source for value, source in zip(rows[row], rows[column])]
    return [row[-1] for row in rows]


def refine(q, frequencies, dosages, limit=30):
    with decimal.localcontext() as context:
        context.prec = 64
        f = [[exact(value) for value in row] for row in frequencies]
        d = [D(int(value)) for value in dosages]
        q = [exact(value) for value in q]
        pivot = max(range(len(q)), key=lambda row: q[row])
        q[pivot] = 1-sum(value for row, value in enumerate(q) if row != pivot)
        trace = []
        for step in range(limit+1):
            gradient, hessian = gradient_hessian(q, f, d)
            gap = max(D(0), sum(a*b for a, b in zip(q, gradient))-min(gradient))
            # Conversion must satisfy the ORIGINAL independent float objective/KKT.
            float_q = np.array([float(value) for value in q])
            objective, float_gradient = v1.contract.objective_gradient(float_q, frequencies, dosages)
            float_gap = max(0., float(float_q@float_gradient-float_gradient.min()))
            if float_gap <= 1e-7 and float_q.min() >= 0 and abs(float_q.sum()-1) <= 1e-9:
                return float_q, {'decimalSteps': step, 'decimalGap': str(gap), 'simplexDualGap': float_gap,
                                 'objective': objective, 'decimalObjectiveDeltas': trace, 'reason': None}
            if step == limit:
                break
            receiver = min(range(len(q)), key=lambda row: gradient[row])
            active = sorted({receiver}|{row for row, value in enumerate(q) if value > 0})
            matrix = [[hessian[row][other] for other in active]+[D(1)] for row in active]
            matrix.append([D(1)]*len(active)+[D(0)])
            direction = [D(0)]*len(q)
            try:
                solution = solve(matrix, [-gradient[row] for row in active]+[D(0)])
                for row, value in zip(active, solution):
                    direction[row] = value
            except ValueError:
                pass
            # Force a dependent coordinate, avoiding normal-direction roundoff.
            dependent = max(active, key=lambda row: q[row])
            direction[dependent] = -sum(value for row, value in enumerate(direction) if row != dependent)
            if any(q[row] == 0 and direction[row] < 0 for row in range(len(q))) or sum(a*b for a,b in zip(direction, gradient)) >= 0:
                donor = max((row for row, value in enumerate(q) if value > 0), key=lambda row: gradient[row])
                direction = [D(0)]*len(q)
                direction[receiver], direction[donor] = D(1), D(-1)
            upper = min([D(1)]+[-q[row]/value for row, value in enumerate(direction) if value < 0])
            amount = upper
            accepted = False
            for _ in range(80):
                trial = [value+amount*change for value, change in zip(q, direction)]
                dependent = max(range(len(trial)), key=lambda row: trial[row])
                trial[dependent] = 1-sum(value for row, value in enumerate(trial) if row != dependent)
                difference = delta(q, trial, f, d)
                if min(trial) >= 0 and difference < 0:
                    accepted = True
                    break
                amount /= 2
            if not accepted:
                return None, {'decimalSteps': step, 'decimalGap': str(gap), 'simplexDualGap': float_gap,
                              'decimalObjectiveDeltas': trace, 'reason': 'decimal-monotone-stagnation'}
            trace.append(str(difference))
            q = trial
        return None, {'decimalSteps': limit, 'decimalGap': str(gap), 'simplexDualGap': float_gap,
                      'decimalObjectiveDeltas': trace, 'reason': 'decimal-refinement-budget-exhausted'}


def fit(frequencies, dosages, max_iterations=1000, tolerance=1e-7, decimal_limit=30):
    f, d, observed = v1.contract.inputs(frequencies, dosages)
    if type(max_iterations) is not int or not 1 <= max_iterations <= 1000 or tolerance != 1e-7 or type(tolerance) not in (int, float) or type(decimal_limit) is not int or not 0 <= decimal_limit <= 30:
        raise ValueError('Fixed strict numerical caps required')
    rank = int(np.linalg.matrix_rank((f[:-1]-f[-1]).T))
    common = {'observedMarkers': int(observed.sum()), 'contrastRank': rank, 'validatedModel': False,
              'algorithm': 'independent-Newton-Decimal64/3', 'objectiveTrace': [],
              'objectiveTracePhase': 'float coarse phase only; Decimal increments reported separately'}
    if rank < len(f)-1:
        return {**common, 'status': 'UNKNOWN', 'reason': 'unidentifiable-frequency-basis', 'coefficients': None}
    q = np.full(len(f), 1/len(f))
    for step in range(max_iterations):
        objective, gradient, hessian = v1.objective_gradient_hessian(q, f, d)
        common['objectiveTrace'].append(objective)
        gap = max(0., float(q@gradient-gradient.min()))
        if gap <= 1e-7 and q.min() >= 0 and abs(q.sum()-1) <= 1e-9:
            return {**common, 'status': 'OPTIMIZED_UNCALIBRATED', 'reason': None, 'coefficients': q.tolist(),
                    'simplexDualGap': gap, 'objective': objective, 'iterations': step, 'decimalSteps': 0}
        if gap <= 1e-4:
            result, certificate = refine(q, f, d, min(decimal_limit, max_iterations-step))
            return {**common, **certificate, 'status': 'UNKNOWN' if result is None else 'OPTIMIZED_UNCALIBRATED',
                    'coefficients': None if result is None else result.tolist(), 'iterations': step+certificate['decimalSteps']}
        receiver = int(np.argmin(gradient))
        active = sorted({receiver}|set(np.flatnonzero(q > 0)))
        matrix = np.block([[hessian[np.ix_(active,active)], np.ones((len(active),1))], [np.ones((1,len(active))), np.zeros((1,1))]])
        direction = np.zeros(len(q))
        try:
            direction[active] = np.linalg.solve(matrix, np.r_[-gradient[active], 0])[:-1]
        except np.linalg.LinAlgError:
            pass
        if np.any((q == 0)&(direction < 0)) or gradient@direction >= 0:
            donor = int(np.flatnonzero(q > 0)[np.argmax(gradient[q > 0])])
            direction[:] = 0
            direction[receiver], direction[donor] = 1., -1.
        upper = min([1.]+[-q[row]/value for row,value in enumerate(direction) if value < 0])
        amount = upper
        accepted = False
        for _ in range(50):
            trial = np.maximum(q+amount*direction,0)
            trial /= trial.sum()
            if v1.contract.objective_gradient(trial,f,d)[0] <= objective and not np.array_equal(q,trial):
                accepted = True
                break
            amount /= 2
        if not accepted:
            result, certificate = refine(q, f, d, min(decimal_limit, max_iterations-step-1))
            return {**common, **certificate, 'status': 'UNKNOWN' if result is None else 'OPTIMIZED_UNCALIBRATED',
                    'coefficients': None if result is None else result.tolist(), 'iterations': step+1+certificate['decimalSteps']}
        q = trial
    return {**common, 'status': 'UNKNOWN', 'reason': 'total-step-budget-exhausted', 'coefficients': None,
            'iterations': max_iterations, 'decimalSteps': 0}
