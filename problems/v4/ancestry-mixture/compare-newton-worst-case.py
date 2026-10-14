"""Bounded 200-replicate comparison on the predeclared worst failed baseline case."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import time
import numpy as np

CASE = 'pair-EUR-SAS-0.25'


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def run(reference, identity, prepared_path, original_summary, output):
    if output.exists():
        raise ValueError('Refusing comparison evidence overwrite')
    local = pathlib.Path(__file__).parent
    old = load('old', local/'fixed-frequency.py')
    new = load('new', local/'newton-fixed-frequency.py')
    protocol = load('protocol', local/'prospective-calibration.py')
    pilot = load('pilot', local/'pilot-calibration.py')
    contract = load('reference_contract', local.parent/'ancestry-reference'/'validate-classifier.py')
    fresh = contract.inspector.inspect(reference, builds=('37',))
    panel = [line.split()[:4] for line in (reference/'samples.panel').read_text().splitlines()[1:] if line.strip()]
    sites = (reference/'GRCH37.sites').read_text().splitlines()
    contract.require_identity(json.loads(identity.read_bytes()), fresh, [row[0] for row in panel], sites)
    prepared = json.loads(prepared_path.read_bytes())
    original = json.loads(original_summary.read_bytes())
    if fresh != prepared['reference'] or original['preparedPanelSha256'] != hashlib.sha256(prepared_path.read_bytes()).hexdigest():
        raise ValueError('Frozen original reference/panel mismatch')
    original_case = next(row for row in original['results'] if row['case'] == CASE and row['mode'] == 'model-generated' and row['dropout'] == 0)
    with contract.inspector.gzip.open(reference/'GRCH37.sites.bin.gz', 'rb') as stream:
        matrix = np.frombuffer(contract.inspector.bounded_read(stream, len(sites)*2504), dtype=np.uint8).reshape(len(sites),2504).T
    markers = prepared['thinning']['retainedRows']
    train_rows = prepared['partitions']['representatives']['train']
    train = matrix[train_rows][:, markers]
    groups = np.array([protocol.GROUPS.index(panel[row][2]) for row in train_rows])
    populations = {pop: np.array([i for i, row in enumerate(train_rows) if panel[row][1] == pop])
                   for pop in sorted({panel[row][1] for row in train_rows})}
    def frequencies(rows):
        result = []
        for k in range(5):
            calls = train[rows[groups[rows] == k]]
            observed = calls != 3
            result.append((np.where(observed, calls, 0).sum(axis=0)+.5)/(2*observed.sum(axis=0)+1))
        return np.array(result)
    f = frequencies(np.arange(len(train)))
    target = dict(protocol.cases())[CASE]
    rng = np.random.default_rng(int.from_bytes(hashlib.sha256(f'{protocol.SEED}:{CASE}:model-generated'.encode()).digest()[:8], 'little'))
    d = rng.binomial(2, target@f).astype(np.uint8)
    if hashlib.sha256(d.tobytes()).hexdigest() != original_case['inputSha256']:
        raise ValueError('Original case did not reproduce exactly')
    blocks = pilot.chromosome_blocks(markers, sites, 128)
    results = []
    started = time.perf_counter()
    for replicate in range(200):
        rows = np.concatenate([rng.choice(indices, len(indices), replace=True) for indices in populations.values()])
        resampled_f = frequencies(rows)
        columns = np.concatenate([values[i] for values in blocks.values() for i in rng.integers(0, len(values), len(values))])
        old_result = old.fit(resampled_f[:, columns], d[columns])
        new_result = new.fit(resampled_f[:, columns], d[columns])
        results.append({'replicate': replicate, 'old': old_result, 'new': new_result,
                        'inputSha256': hashlib.sha256(d[columns].tobytes()).hexdigest(),
                        'frequenciesSha256': hashlib.sha256(resampled_f[:, columns].tobytes()).hexdigest()})
    old_failed = [row['replicate'] for row in results if row['old']['coefficients'] is None]
    expected_failed = [row['replicate'] for row in original_case['replicateFailures']]
    if old_failed != expected_failed:
        raise ValueError('Old candidate failures did not reproduce; no comparative claim')
    new_failed = [row['replicate'] for row in results if row['new']['coefficients'] is None]
    report = {'schema': 'biolens-independent-newton-case-comparison/1', 'case': CASE, 'dropout': 0,
              'mode': 'model-generated', 'originalSummarySha256': hashlib.sha256(original_summary.read_bytes()).hexdigest(),
              'originalCaseInputReproduced': True, 'oldFailureIdentitiesReproduced': True,
              'oldFailedReplicates': old_failed, 'newFailedReplicates': new_failed, 'replicates': results,
              'strictDualGapTolerance': 1e-7, 'validatedModel': False, 'finalTestEvaluated': False,
              'elapsedSeconds': time.perf_counter()-started}
    with output.open('x') as stream:
        json.dump(report, stream, indent=2, allow_nan=False)
    print(json.dumps({'case': CASE, 'oldFailures': len(old_failed), 'newFailures': len(new_failed),
                      'elapsedSeconds': report['elapsedSeconds'], 'validatedModel': False}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ('reference', 'identity', 'prepared', 'original', 'output'):
        parser.add_argument(name, type=pathlib.Path)
    parser.add_argument('--compare-one-frozen-case', action='store_true', required=True)
    args = parser.parse_args()
    run(args.reference, args.identity, args.prepared, args.original, args.output)
