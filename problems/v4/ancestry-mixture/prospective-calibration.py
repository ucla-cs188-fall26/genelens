"""Prospective CAL-only 200-replicate protocol. AUTHOR ONLY until resource GO."""
import argparse
import hashlib
import importlib.util
import json
import math
import pathlib
import time
import numpy as np

SEED = 20261015
GROUPS = ('AFR', 'AMR', 'EAS', 'EUR', 'SAS')
FULL_COMPONENTS = ([.2]*5, [.4, .15, .15, .15, .15], [.15, .4, .15, .15, .15],
                   [.15, .15, .4, .15, .15], [.15, .15, .15, .4, .15])


class ProgressJournal:
    """Exclusive new append-only evidence; every replicate flushed before continuing."""
    def __init__(self, path, metadata):
        self.stream = path.open('x')
        self.started = time.perf_counter()
        self.completed = 0
        self.write({'type': 'protocol-start', **metadata})

    def write(self, record):
        self.stream.write(json.dumps(record, allow_nan=False)+'\n')
        self.stream.flush()

    def check_budget(self):
        if time.perf_counter()-self.started > 1200:
            self.write({'type': 'resource-timeout', 'completedCases': self.completed, 'success': False})
            raise RuntimeError('20-minute resource bound exceeded; partial evidence retained, no success report')

    def complete_case(self, record):
        self.completed += 1
        self.write({'type': 'case-complete', 'completedCases': self.completed, 'result': record})


def cases():
    values = []
    for component in range(5):
        q = np.zeros(5)
        q[component] = 1
        values.append((f'corner-{GROUPS[component]}', q))
    for first in range(5):
        for second in range(first+1, 5):
            for fraction in (.25, .5, .75):
                q = np.zeros(5)
                q[first], q[second] = fraction, 1-fraction
                values.append((f'pair-{GROUPS[first]}-{GROUPS[second]}-{fraction}', q))
    values += [(f'full-{index}', np.array(q)) for index, q in enumerate(FULL_COMPONENTS)]
    return values


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


def calibration_gate(metrics, results, degenerate):
    if not isinstance(metrics, list) or len(metrics) != 4:
        return False
    modes = []
    for row in metrics:
        if not isinstance(row, dict) or row.get('allPositiveCasesAssessable') is not True:
            return False
        mode, dropout = row.get('mode'), row.get('dropout')
        if mode not in ('model-generated', 'calibration-donor-mosaic') or type(dropout) not in (int, float) or not math.isfinite(dropout):
            return False
        modes.append((mode, dropout))
        for key in ('perComponentMae', 'marginal95Coverage'):
            vector = row.get(key)
            if not isinstance(vector, list) or len(vector) != 5 or any(type(value) not in (int, float) or
                    not math.isfinite(value) or not 0 <= value <= 1 for value in vector):
                return False
    if len(set(modes)) != 4 or set(modes) != {(mode, dropout) for mode in ('model-generated', 'calibration-donor-mosaic') for dropout in (0, .1)}:
        return False
    if not isinstance(degenerate, dict) or degenerate.get('status') != 'UNKNOWN' or 'coefficients' not in degenerate or degenerate['coefficients'] is not None:
        return False
    expected = {(name, mode, dropout) for name, _ in cases()
                for mode in ('model-generated', 'calibration-donor-mosaic') for dropout in (0, .1, .25)}
    if not isinstance(results, list) or any(not isinstance(row, dict) or not isinstance(row.get('case'), str) or
            row.get('mode') not in ('model-generated', 'calibration-donor-mosaic') or type(row.get('dropout')) not in (int, float) or
            not math.isfinite(row['dropout']) or row.get('status') not in ('UNKNOWN', 'OPTIMIZED_UNCALIBRATED') for row in results):
        return False
    identities = [(row['case'], row['mode'], row['dropout']) for row in results]
    if len(identities) != len(expected) or set(identities) != expected:
        return False
    positive = [row for row in results if row['dropout'] in (0, .1)]
    if any(row['status'] != 'OPTIMIZED_UNCALIBRATED' or type(row.get('replicateFailures')) is not list or
           row['replicateFailures'] or type(row.get('replicates')) is not int or row['replicates'] != 200 for row in positive):
        return False
    return (all(row['allPositiveCasesAssessable'] and max(row['perComponentMae']) <= .05 and
            min(row['marginal95Coverage']) >= .90 for row in metrics) and
            all(row['status'] == 'UNKNOWN' for row in results if row['dropout'] == .25) and degenerate['status'] == 'UNKNOWN')


def run(reference, identity, prepared, kinship, pedigree, output, resource_pilot=False, raw_evidence=None):
    import os
    if output.exists():
        raise ValueError('Refusing prospective evidence overwrite')
    if not resource_pilot and raw_evidence is None:
        raise ValueError('Full200 run requires an exclusive new raw/partial evidence journal')
    if any(os.environ.get(name) != '1' for name in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS')):
        raise ValueError('Explicit single-thread resource scope required')
    local = pathlib.Path(__file__).parent
    solver = module('fixed', local/'fixed-frequency.py')
    prep = module('preparation', local/'prepare-panel.py')
    pilot = module('pilot', local/'pilot-calibration.py')
    authority_parser = module('authority', local/'pedigree-authority.py')
    contract = module('reference_contract', local.parent/'ancestry-reference'/'validate-classifier.py')
    fresh = contract.inspector.inspect(reference, builds=('37',))
    panel = [line.split()[:4] for line in (reference/'samples.panel').read_text().splitlines()[1:] if line.strip()]
    sites = (reference/'GRCH37.sites').read_text().splitlines()
    contract.require_identity(json.loads(identity.read_bytes()), fresh, [row[0] for row in panel], sites)
    screen, screen_hash = prep.verify_screen(kinship, fresh, identity, pedigree, sites, panel)
    preparation = json.loads(prepared.read_bytes())
    if preparation['reference'] != fresh or preparation['kinshipScreenSha256'] != screen_hash:
        raise ValueError('Preparation/kinship/reference mismatch')
    authority = authority_parser.parse((pedigree/authority_parser.FILES[0]).read_bytes(), [row[0] for row in panel])
    rebuilt = prep.family_partitions(panel, {**authority, 'relatedComponents': screen['mergedFamilyCandidateComponents']})
    if rebuilt != preparation['partitions']:
        raise ValueError('Family partitions do not reproduce frozen preparation')
    markers = preparation['thinning']['retainedRows']
    if preparation['thinning']['retainedMarkerSha256'] != hashlib.sha256('\n'.join(sites[i] for i in markers).encode()).hexdigest():
        raise ValueError('Retained marker set mismatch')
    splits = rebuilt['representatives']
    with contract.inspector.gzip.open(reference/'GRCH37.sites.bin.gz', 'rb') as stream:
        matrix = np.frombuffer(contract.inspector.bounded_read(stream, len(sites)*2504), dtype=np.uint8).reshape(len(sites),2504).T
    train, calibration = matrix[splits['train']][:, markers], matrix[splits['calibration']][:, markers]
    train_groups = np.array([GROUPS.index(panel[i][2]) for i in splits['train']])
    cal_groups = np.array([GROUPS.index(panel[i][2]) for i in splits['calibration']])
    populations = {pop: np.array([index for index, row in enumerate(splits['train']) if panel[row][1] == pop])
                   for pop in sorted({panel[row][1] for row in splits['train']})}
    def frequencies(rows):
        result = []
        for component in range(5):
            values = train[rows[train_groups[rows] == component]]
            observed = values != 3
            result.append((np.where(observed, values, 0).sum(axis=0)+.5)/(2*observed.sum(axis=0)+1))
        return np.array(result)
    f = frequencies(np.arange(len(train)))
    mosaic_blocks = [block for blocks in pilot.chromosome_blocks(markers, sites, 16).values() for block in blocks]
    boot_blocks = pilot.chromosome_blocks(markers, sites, 128)
    selected_cases = cases()[-5:] if resource_pilot else cases()
    replicates = 10 if resource_pilot else 200
    dropout_fractions = (0,) if resource_pilot else (0, .1, .25)
    results = []
    started = time.perf_counter()
    journal = ProgressJournal(raw_evidence, {'seed': SEED, 'replicates': replicates,
        'preparedPanelSha256': hashlib.sha256(prepared.read_bytes()).hexdigest(),
        'kinshipScreenSha256': screen_hash, 'caseGrid': [(name, q.tolist()) for name, q in cases()],
        'sourceSha256': {name: hashlib.sha256((local/name).read_bytes()).hexdigest() for name in
                        ('prospective-calibration.py', 'fixed-frequency.py', 'prepare-panel.py', 'pilot-calibration.py')},
        'frequencySha256': hashlib.sha256(f.tobytes()).hexdigest(), 'finalTestEvaluated': False,
        'expectedPointCases': 240 if not resource_pilot else 10,
        'expectedBootstrapReplicates': 32000 if not resource_pilot else 100}) if raw_evidence else None
    for name, target in selected_cases:
        for mode in ('model-generated', 'calibration-donor-mosaic'):
            if journal:
                journal.check_budget()
            rng = np.random.default_rng(int.from_bytes(hashlib.sha256(f'{SEED}:{name}:{mode}'.encode()).digest()[:8], 'little'))
            donors = []
            if mode == 'model-generated':
                d = rng.binomial(2, target@f).astype(np.uint8)
                truth = target
            else:
                d = np.empty(len(markers), dtype=np.uint8)
                origin = np.empty(len(markers), dtype=np.uint8)
                for block in mosaic_blocks:
                    component = int(rng.choice(5, p=target))
                    donor = int(rng.choice(np.flatnonzero(cal_groups == component)))
                    d[block], origin[block] = calibration[donor, block], component
                    donors.append(splits['calibration'][donor])
                truth = np.array([(origin == component).mean() for component in range(5)])
            for dropout in dropout_fractions:
                masked = d.copy()
                extra = max(0, int(len(masked)*dropout)-int((masked == 3).sum()))
                if extra:
                    masked[rng.choice(np.flatnonzero(masked != 3), extra, replace=False)] = 3
                callrate = float(np.mean(masked != 3))
                if callrate < .9:
                    results.append({'case': name, 'mode': mode, 'dropout': dropout, 'status': 'UNKNOWN',
                                    'reason': 'call-rate-below-frozen-point9', 'callRate': callrate})
                    if journal:
                        journal.complete_case(results[-1])
                    continue
                point = solver.fit(f, masked)
                if journal:
                    journal.write({'type': 'case-start', 'case': name, 'mode': mode, 'dropout': dropout,
                                   'point': point, 'truthMarkerWeighted': truth.tolist(), 'donorRows': donors,
                                   'inputSha256': hashlib.sha256(masked.tobytes()).hexdigest()})
                estimates, failures, timings = [], [], []
                for replicate in range(replicates):
                    if journal:
                        journal.check_budget()
                    began = time.perf_counter()
                    rows = np.concatenate([rng.choice(indices, len(indices), replace=True) for indices in populations.values()])
                    bootstrap_f = frequencies(rows)
                    columns = np.concatenate([blocks[i] for blocks in boot_blocks.values()
                                              for i in rng.integers(0, len(blocks), len(blocks))])
                    estimate = solver.fit(bootstrap_f[:, columns], masked[columns])
                    if estimate['coefficients'] is None:
                        failures.append({'replicate': replicate, 'reason': estimate['reason'], 'gap': estimate.get('simplexDualGap')})
                    else:
                        estimates.append(estimate['coefficients'])
                    timings.append(time.perf_counter()-began)
                    if journal:
                        journal.write({'type': 'replicate', 'case': name, 'mode': mode, 'dropout': dropout,
                                       'replicate': replicate, 'estimate': estimate, 'seconds': timings[-1]})
                # Failed replicates invalidate the interval; do not drop them to improve coverage.
                interval = np.quantile(estimates, [.025, .975], axis=0) if not failures else None
                covered = ((truth >= interval[0]-1e-8)&(truth <= interval[1]+1e-8)).tolist() if interval is not None else [False]*5
                results.append({'case': name, 'mode': mode, 'dropout': dropout, 'target': target.tolist(),
                                'truthMarkerWeighted': truth.tolist(), 'point': point, 'donorRows': donors,
                                'status': point['status'], 'callRate': callrate, 'inputSha256': hashlib.sha256(masked.tobytes()).hexdigest(),
                                'absoluteError': np.abs(np.array(point['coefficients'])-truth).tolist() if point['coefficients'] is not None else None,
                                'marginal95Intervals': interval.tolist() if interval is not None else None,
                                'covered': covered, 'replicates': replicates, 'replicateFailures': failures,
                                'replicateSeconds': timings})
                if journal:
                    journal.complete_case(results[-1])
                print(json.dumps({'completedCase': name, 'completedCases': len(results), 'mode': mode, 'dropout': dropout, 'failures': len(failures)}), flush=True)
    metrics = []
    for mode in ('model-generated', 'calibration-donor-mosaic'):
        for dropout in ((0,) if resource_pilot else (0, .1)):
            values = [row for row in results if row['mode'] == mode and row['dropout'] == dropout]
            complete = all(row.get('absoluteError') is not None and not row.get('replicateFailures') for row in values)
            metrics.append({'mode': mode, 'dropout': dropout, 'cases': len(values), 'allPositiveCasesAssessable': complete,
                            'perComponentMae': np.mean([row['absoluteError'] for row in values], axis=0).tolist() if complete else None,
                            'marginal95Coverage': np.mean([row.get('covered', [False]*5) for row in values], axis=0).tolist()})
    degenerate = solver.fit(np.array([[.2, .8], [.2, .8]]), np.array([1, 1], dtype=np.uint8))
    negative = [row for row in results if row['dropout'] == .25]
    accepted = not resource_pilot and calibration_gate(metrics, results, degenerate)
    report = {'schema': 'biolens-prospective-mixture-calibration/1', 'validatedModel': False,
              'calibrationTargetsMet': bool(accepted), 'resourcePilotOnly': resource_pilot, 'finalTestEvaluated': False,
              'seed': SEED, 'preparedPanelSha256': hashlib.sha256(prepared.read_bytes()).hexdigest(),
              'kinshipScreenSha256': screen_hash, 'groups': GROUPS, 'replicates': replicates,
              'caseGrid': [(name, q.tolist()) for name, q in cases()], 'results': results, 'metrics': metrics,
              'degenerateFixture': degenerate, 'negativeQcCases': len(negative), 'elapsedSeconds': time.perf_counter()-started,
              'thresholdsFrozenBeforeExecution': {'perComponentMae': .05, 'marginal95Coverage': .90,
                                                 'positiveCallRate': .9, 'negativeDropout': .25, 'numericalIntervalComparisonTolerance': 1e-8},
              'limitations': ['CAL only, finalTEST must be separately authorized after thresholds frozen',
                              'Modern reference-component mixture, not genealogical/indigenous ancestry',
                              'Single block-size protocol not calibrated worldwide coverage or universal OOD rejection']}
    report['rawEvidence'] = str(raw_evidence) if raw_evidence else None
    with output.open('x') as stream:
        json.dump(report, stream, indent=2, allow_nan=False)
    if journal:
        journal.write({'type': 'protocol-complete', 'completedCases': len(results), 'success': True,
                       'calibrationTargetsMet': bool(accepted), 'validatedModel': False,
                       'summarySha256': hashlib.sha256(output.read_bytes()).hexdigest()})
        journal.stream.close()
    print(json.dumps({'calibrationTargetsMet': bool(accepted), 'validatedModel': False, 'elapsedSeconds': report['elapsedSeconds'], 'metrics': metrics}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ('reference', 'identity', 'prepared', 'kinship', 'pedigree', 'output'):
        parser.add_argument(name, type=pathlib.Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--execute-calibration200', action='store_true')
    mode.add_argument('--resource-pilot-full-components10', action='store_true')
    parser.add_argument('--raw-evidence', type=pathlib.Path)
    args = parser.parse_args()
    run(args.reference, args.identity, args.prepared, args.kinship, args.pedigree, args.output,
        args.resource_pilot_full_components10, args.raw_evidence)
