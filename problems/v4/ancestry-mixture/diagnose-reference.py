"""Opt-in bounded TRAIN-only reference diagnostics; never estimates user ancestry."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import platform
import time

SEED = 20261013
GROUPS = ('AFR', 'AMR', 'EAS', 'EUR', 'SAS')


def partition(panel, np):
    """Freeze population-stratified partitions before inspecting genotypes."""
    rng = np.random.default_rng(SEED)
    result = dict(train=[], calibration=[], test=[])
    for pop in sorted({row[1] for row in panel}):
        rows = np.array([i for i, row in enumerate(panel) if row[1] == pop])
        rows = rng.permutation(rows).tolist()
        a, b = int(len(rows)*.7), int(len(rows)*.85)
        result['train'].extend(rows[:a])
        result['calibration'].extend(rows[a:b])
        result['test'].extend(rows[b:])
    return {key: sorted(value) for key, value in result.items()}


def frequencies(matrix, rows, np):
    values = matrix[rows]
    observed = values != 3
    count = observed.sum(axis=0)*2
    sums = np.where(observed, values, 0).sum(axis=0)
    return np.divide(sums, count, out=np.full(count.shape, np.nan), where=count > 0), count


def windows(sites):
    """Two disjoint 50-marker windows per autosome, positions fixed from keys only."""
    result = []
    for chrom in map(str, range(1, 23)):
        rows = [i for i, site in enumerate(sites) if site.split(':')[0] == chrom]
        if len(rows) < 100:
            raise ValueError('Insufficient declared chromosome markers')
        for fraction in (.25, .75):
            start = min(len(rows)-50, max(0, int((len(rows)-1)*fraction)-25))
            result.append(rows[start:start+50])
    return result


def correlations(matrix, rows, indices, np):
    values = matrix[np.ix_(rows, indices)].astype(float)
    observed = values != 3
    counts = observed.sum(axis=0)
    means = np.divide(np.where(observed, values, 0).sum(axis=0), counts,
                      out=np.zeros(len(indices)), where=counts > 0)
    # This diagnostic uses observed-mean fill, NOT genotype inference output.
    values = np.where(observed, values-means, 0)
    cross = values.T @ values
    denom = np.sqrt(np.outer(np.diag(cross), np.diag(cross)))
    corr = np.divide(cross, denom, out=np.zeros_like(cross), where=denom > 0)
    upper = np.triu_indices(len(indices), 1)
    valid = (denom[upper] > 0)
    return (corr[upper][valid]**2).tolist(), int((~observed).sum())


def summary(values, np):
    if not values:
        return {'pairs': 0}
    return {'pairs': len(values), 'r2Quantiles': np.quantile(values, [0, .5, .9, .95, .99, 1]).tolist(),
            'fractionAbovePoint1': float(np.mean(np.array(values) > .1))}


def contrast(f, np):
    matrix = (f[:-1]-f[-1]).T
    singular = np.linalg.svd(matrix, compute_uv=False)
    return {'singularValues': singular.tolist(), 'rank': int(np.linalg.matrix_rank(matrix)),
            'condition': float(singular[0]/singular[-1]) if singular[-1] > 0 else None}


def run(directory, identity_path, destination):
    if destination.exists():
        raise ValueError('Refusing to overwrite diagnostic evidence')
    import numpy as np
    import scipy
    from scipy.optimize import minimize
    sibling = pathlib.Path(__file__).parents[1]/'ancestry-reference'/'validate-classifier.py'
    spec = importlib.util.spec_from_file_location('reference_contract', sibling)
    contract = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(contract)
    started = time.perf_counter()
    fresh = contract.inspector.inspect(directory, builds=('37',))
    identity_bytes = identity_path.read_bytes()
    if len(identity_bytes) > 4194304:
        raise ValueError('Identity report exceeds bounded contract')
    identity = json.loads(identity_bytes)
    panel = [line.split()[:4] for line in (directory/'samples.panel').read_text().splitlines()[1:] if line.strip()]
    sites = (directory/'GRCH37.sites').read_text().splitlines()
    contract.require_identity(identity, fresh, [row[0] for row in panel], sites)
    with contract.inspector.gzip.open(directory/'GRCH37.sites.bin.gz', 'rb') as stream:
        matrix = np.frombuffer(contract.inspector.bounded_read(stream, len(sites)*2504), dtype=np.uint8).reshape(len(sites),2504).T
    if np.any(matrix > 3):
        raise ValueError('Invalid dosage encoding')
    splits = partition(panel, np)
    train = splits['train']
    groups = {group: [i for i in train if panel[i][2] == group] for group in GROUPS}
    raw = [frequencies(matrix, groups[group], np) for group in GROUPS]
    f = np.array([item[0] for item in raw])
    valid = np.all(np.isfinite(f), axis=0)
    f = f[:, valid]
    four_rows = {group: [i for i in groups[group] if panel[i][1] not in ('ACB', 'ASW')]
                 for group in GROUPS if group != 'AMR'}
    f4 = np.array([frequencies(matrix, rows, np)[0] for rows in four_rows.values()])[:, valid]
    valid4 = np.all(np.isfinite(f4), axis=0)
    f4 = f4[:, valid4]
    # Independent marker folds for centroid prediction, not held-out people.
    valid_indices = np.flatnonzero(valid)[valid4]
    fit_mask = (valid_indices % 5) != 0
    others = f[[0, 2, 3, 4]][:, valid4]
    amr = f[1][valid4]
    x, y = others[:, fit_mask].T, amr[fit_mask]
    fit = minimize(lambda q: float(np.mean((x@q-y)**2)), np.full(4, .25),
                   jac=lambda q: 2*x.T@(x@q-y)/len(y), method='SLSQP',
                   bounds=[(0, 1)]*4, constraints=[{'type': 'eq', 'fun': lambda q: q.sum()-1,
                   'jac': lambda q: np.ones(4)}], options={'ftol': 1e-12, 'maxiter': 500})
    if not fit.success:
        raise ValueError('Centroid hull solver did not converge: '+fit.message)
    ld = {'pooled': [], 'withinPopulation': []}
    ld_missing = 0
    plans = windows(sites)
    for indices in plans:
        values, missing = correlations(matrix, train, indices, np)
        ld['pooled'].extend(values)
        ld_missing += missing
        for pop in sorted({panel[i][1] for i in train}):
            rows = [i for i in train if panel[i][1] == pop]
            values, _ = correlations(matrix, rows, indices, np)
            ld['withinPopulation'].extend(values)
    test_mask = ~fit_mask
    report = {'schema': 'biolens-reference-mixture-diagnostic/1', 'validatedModel': False,
        'percentageEstimatesReleased': False, 'seed': SEED, 'reference': fresh,
        'identityReportSha256': hashlib.sha256(identity_bytes).hexdigest(),
        'identityScope': contract.IDENTITY_SCOPE, 'build': 'GRCh37',
        'dependencies': {'numpy': np.__version__, 'scipy': scipy.__version__, 'python': platform.python_version()},
        'partitions': {key: {'rows': rows, 'sampleIds': [panel[i][0] for i in rows]} for key, rows in splits.items()},
        'groups': {key: len(rows) for key, rows in groups.items()},
        'trainingOnly': True, 'kinshipScreened': False, 'ldPruned': False,
        'limitations': ['Diagnostic only; kinship not independently screened',
                       '44 fixed LD windows do not establish whole-marker independence',
                       'LD observed-mean fill is diagnostic, not sample imputation',
                       'AMR centroid is a modern admixed reference component, not Indigenous ancestry',
                       'No calibration, heldout-person mixture validation or uncertainty coverage'],
        'markerCount': len(sites), 'allGroupObservedMarkerCount': int(valid.sum()),
        'fiveComponentContrast': contrast(f, np), 'fourComponentContrast': contrast(f4, np),
        'fourComponentGroups': list(four_rows),
        'amrHull': {'otherGroups': ['AFR', 'EAS', 'EUR', 'SAS'], 'weights': fit.x.tolist(),
                    'fitMarkers': int(fit_mask.sum()), 'testMarkers': int(test_mask.sum()),
                    'fitRmse': float(np.sqrt(np.mean((x@fit.x-y)**2))),
                    'heldoutMarkerRmse': float(np.sqrt(np.mean((others[:, test_mask].T@fit.x-amr[test_mask])**2))),
                    'interpretation': 'Centroid relation only, not individual ancestry proportions'},
        'ld': {**{key: summary(values, np) for key, values in ld.items()}, 'missingCallsInPooledWindows': ld_missing,
               'windows': [{'startMarker': sites[rows[0]], 'endMarker': sites[rows[-1]], 'rows': rows} for rows in plans]},
        'elapsedSeconds': time.perf_counter()-started}
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open('x') as stream:
        json.dump(report, stream, indent=2, allow_nan=False)
    print(json.dumps({key: report[key] for key in ('groups', 'fiveComponentContrast', 'fourComponentContrast', 'amrHull', 'elapsedSeconds')}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('reference', type=pathlib.Path)
    parser.add_argument('identity', type=pathlib.Path)
    parser.add_argument('output', type=pathlib.Path)
    parser.add_argument('--run-train-only-diagnostic', action='store_true', required=True)
    args = parser.parse_args()
    run(args.reference, args.identity, args.output)
