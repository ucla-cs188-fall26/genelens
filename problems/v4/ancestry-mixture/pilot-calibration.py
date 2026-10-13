"""Two-case/ten-replicate CAL-only resource pilot. Not acceptance validation."""
import argparse
import hashlib
import json
import pathlib
import time
import numpy as np


def chromosome_blocks(markers, sites, size):
    by_chromosome = {}
    for index, marker in enumerate(markers):
        by_chromosome.setdefault(sites[marker].split(':')[0], []).append(index)
    return {chrom: [np.array(rows[start:start+size]) for start in range(0, len(rows), size)]
            for chrom, rows in by_chromosome.items()}


def run(reference, identity_path, prepared_path, output):
    if output.exists():
        raise ValueError('Refusing pilot evidence overwrite')
    import os
    if any(os.environ.get(name) != '1' for name in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS')):
        raise ValueError('Explicit single-thread environment required')
    import importlib.util
    local = pathlib.Path(__file__).parent
    def module(name, filename):
        spec = importlib.util.spec_from_file_location(name, filename)
        value = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(value)
        return value
    contract = module('reference_contract', local.parent/'ancestry-reference'/'validate-classifier.py')
    solver = module('fixed', local/'fixed-frequency.py')
    preparation = json.loads(prepared_path.read_bytes())
    fresh = contract.inspector.inspect(reference, builds=('37',))
    panel = [line.split()[:4] for line in (reference/'samples.panel').read_text().splitlines()[1:] if line.strip()]
    sites = (reference/'GRCH37.sites').read_text().splitlines()
    contract.require_identity(json.loads(identity_path.read_bytes()), fresh, [row[0] for row in panel], sites)
    if preparation['reference'] != fresh or not preparation['genomicKinshipScreened']:
        raise ValueError('Final kinship-bound preparation required')
    rows = preparation['partitions']['representatives']
    if len(set(sum(rows.values(), []))) != sum(len(value) for value in rows.values()):
        raise ValueError('Partition overlap')
    markers = preparation['thinning']['retainedRows']
    if markers != sorted(set(markers)) or any(type(i) is not int or not 0 <= i < len(sites) for i in markers):
        raise ValueError('Malformed panel marker identity')
    if preparation['thinning']['retainedMarkerSha256'] != hashlib.sha256('\n'.join(sites[i] for i in markers).encode()).hexdigest():
        raise ValueError('Panel marker digest mismatch')
    with contract.inspector.gzip.open(reference/'GRCH37.sites.bin.gz', 'rb') as stream:
        full = np.frombuffer(contract.inspector.bounded_read(stream, len(sites)*2504), dtype=np.uint8).reshape(len(sites),2504).T
    # TEST rows deliberately never indexed, evaluated, or used as mosaic donors.
    train, calibration = full[rows['train']][:, markers], full[rows['calibration']][:, markers]
    groups = ('AFR', 'AMR', 'EAS', 'EUR', 'SAS')
    train_populations = {pop: [i for i, row in enumerate(rows['train']) if panel[row][1] == pop]
                         for pop in sorted({panel[row][1] for row in rows['train']})}
    train_group = np.array([groups.index(panel[row][2]) for row in rows['train']])
    cal_group = np.array([groups.index(panel[row][2]) for row in rows['calibration']])
    def frequencies(selected):
        result = []
        for k in range(5):
            group_rows = selected[train_group[selected] == k]
            calls = train[group_rows]
            observed = calls != 3
            # Explicit Jeffreys(.5,.5) smoothing, never invisible invalid-F clipping.
            result.append((np.where(observed, calls, 0).sum(axis=0)+.5)/(2*observed.sum(axis=0)+1))
        return np.array(result)
    rng = np.random.default_rng(20261014)
    f = frequencies(np.arange(len(train)))
    truth = np.array([.5, 0, 0, .5, 0])
    model = rng.binomial(2, truth@f).astype(np.uint8)
    mosaic = np.empty(len(markers), dtype=np.uint8)
    mosaic_components = np.empty(len(markers), dtype=np.uint8)
    donor_rows = []
    mosaic_blocks = [block for blocks in chromosome_blocks(markers, sites, 16).values() for block in blocks]
    for ordinal, block in enumerate(mosaic_blocks):
        group = 0 if ordinal % 2 == 0 else 3
        donor = int(rng.choice(np.flatnonzero(cal_group == group)))
        mosaic[block] = calibration[donor, block]
        mosaic_components[block] = group
        donor_rows.append(rows['calibration'][donor])
    mosaic_truth = np.array([(mosaic_components == group).mean() for group in range(5)])
    cases = []
    for name, d, known in [('model-generated-binomial', model, truth), ('calibration-donor-diploid-16-marker-block-mosaic', mosaic, mosaic_truth)]:
        started = time.perf_counter()
        point = solver.fit(f, d)
        estimates, times, failures = [], [], []
        for replicate in range(10):
            began = time.perf_counter()
            selected = np.concatenate([rng.choice(indices, len(indices), replace=True) for indices in train_populations.values()])
            resampled_f = frequencies(selected)
            # One joint marker-block resample shared by all frequency rows and sample.
            blocks = chromosome_blocks(markers, sites, 128)
            index = np.concatenate([values[i] for values in blocks.values() for i in rng.integers(0, len(values), len(values))])
            estimate = solver.fit(resampled_f[:, index], d[index])
            if estimate['coefficients'] is None:
                failures.append({'replicate': replicate, 'reason': estimate['reason'], 'gap': estimate.get('simplexDualGap')})
            else:
                estimates.append(estimate['coefficients'])
            times.append(time.perf_counter()-began)
        interval = np.quantile(estimates, [.025, .975], axis=0).tolist() if estimates else None
        cases.append({'name': name, 'knownMarkerWeightedComponents': known.tolist(), 'point': point,
                      'absoluteErrors': (np.abs(np.array(point['coefficients'])-known).tolist() if point['coefficients'] is not None else None),
                      'replicates': 10, 'replicateFailures': failures, 'replicateSeconds': times,
                      'uncalibratedPilotMarginalIntervals': interval, 'elapsedSeconds': time.perf_counter()-started,
                      'inputSha256': hashlib.sha256(d.tobytes()).hexdigest()})
    report = {'schema': 'biolens-mixture-resource-pilot/1', 'validatedModel': False, 'finalTestEvaluated': False,
              'seed': 20261014, 'reference': fresh, 'preparedPanelSha256': hashlib.sha256(prepared_path.read_bytes()).hexdigest(),
              'frequencies': 'TRAIN-only observed counts, explicit Jeffreys(.5,.5) smoothing',
              'referenceResampling': 'TRAIN individuals within all26 populations, frozen one/family selection',
              'blockResampling': 'Chromosome-stratified128 retained-marker contiguous blocks, conditional resource pilot only',
              'mosaic': {'donorRows': donor_rows, 'sourcePartition': 'calibration', 'phased': False,
                         'truth': 'Diploid donor-origin marker-weighted fractions, not actual recombination/genealogy'},
              'cases': cases, 'limitations': ['2cases/10replicates do not validate interval coverage or percentages',
                                             'Modern reference components, not pure ancestral populations',
                                             'No finalTEST reads as donors/evaluation; no200replicate run'],
              'approvedFutureTargets': {'perComponentKnownMosaicMae': .05, 'marginal95Coverage': .90,
                                        'unidentifiableUnknownFraction': 1, 'bootstrapReplicates': 200}}
    with output.open('x') as stream:
        json.dump(report, stream, indent=2, allow_nan=False)
    print(json.dumps({'cases': [{'name': case['name'], 'errors': case['absoluteErrors'], 'elapsedSeconds': case['elapsedSeconds'],
                                 'replicateFailures': len(case['replicateFailures']), 'replicateSecondsMean': float(np.mean(case['replicateSeconds']))}
                                for case in cases], 'validatedModel': False}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ('reference', 'identity', 'prepared', 'output'):
        parser.add_argument(name, type=pathlib.Path)
    parser.add_argument('--run-calibration-resource-pilot', action='store_true', required=True)
    args = parser.parse_args()
    run(args.reference, args.identity, args.prepared, args.output)
