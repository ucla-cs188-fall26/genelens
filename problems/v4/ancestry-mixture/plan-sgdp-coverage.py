"""Offline predeclared20-rank-quantile overlap plan; performs NO HTTP."""
import hashlib
import importlib.util
import json
import pathlib

HERE = pathlib.Path(__file__).parent


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE/filename)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def plan(reference, output):
    if output.exists():
        raise ValueError('Refusing plan overwrite')
    bcf, transport = load('bcf', 'bcf-marker.py'), load('transport', 'probe-sgdp.py')
    sites = (reference/'GRCH37.sites').read_text().splitlines()
    rows = [(index, row) for index, row in enumerate(sites) if row.startswith('21:')]
    if len(rows) < 20:
        raise ValueError('Require20 originalchr21 rows')
    selected = [rows[(i*(len(rows)-1)+9)//19] for i in range(20)]
    csi_raw = (HERE/'sgdp-public-probe-v2'/'chr21.bcf.csi').read_bytes()
    csi = transport.complete_bgzf_prefix(csi_raw)
    total = 987478946
    intervals, targets = [], []
    for rank, (original_index, marker) in enumerate(selected):
        chunks, bins = bcf.point_chunks(csi, int(marker.split(':')[1]))
        target_intervals = [(begin >> 16, min(total-1, (end >> 16)+65535)) for begin, end in chunks]
        intervals.extend(target_intervals)
        targets.append({'rankQuantileNumerator': rank, 'rankQuantileDenominator': 19,
                        'originalRow': original_index, 'marker': marker,
                        'dataBins': bins, 'compressedIntervalsInclusive': target_intervals})
    merged = []
    for begin, end in sorted(intervals):
        if merged and begin <= merged[-1][1]+1:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([begin, end])
    byte_count = sum(end-begin+1 for begin, end in merged)
    requests = sum((end-begin+262144)//262144 for begin, end in merged)
    report = {'schema': 'biolens-sgdp-predeclared-overlap-plan/1', 'httpRequestsPerformed': 0,
              'selection': '20 evenly spaced original chr21 ranks; nearest integer via floor((i*(N-1)+9)/19), endpoints included; NO replacement',
              'originalChr21Rows': len(rows), 'sitesSha256': hashlib.sha256((reference/'GRCH37.sites').read_bytes()).hexdigest(),
              'csiSha256': hashlib.sha256(csi_raw).hexdigest(), 'targets': targets,
              'coalescedIntervalsInclusive': merged, 'fullChunkCarryConservativeBytes': byte_count,
              'fullChunkCarryRequestsAt256KiB': requests, 'aggregatePriorRequests': 8,
              'aggregatePriorDownloadedBytes': 730281, 'remainingRequests': 24, 'remainingBytes': 8388608-730281,
              'fullChunkCarryPlanFitsRemainingBudget': requests <= 24 and byte_count <= 8388608-730281,
              'criterion': 'Exact position/REF/ALT only; absent/mismatch/malformed/missing reported, never replacement or REF inference',
              'validatedReference': False, 'validatedModel': False}
    with output.open('x') as stream:
        json.dump(report, stream, indent=2, allow_nan=False)
    print(json.dumps({key: report[key] for key in ('originalChr21Rows', 'fullChunkCarryConservativeBytes', 'fullChunkCarryRequestsAt256KiB', 'fullChunkCarryPlanFitsRemainingBudget')}))


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('reference', type=pathlib.Path)
    parser.add_argument('output', type=pathlib.Path)
    args = parser.parse_args()
    plan(args.reference, args.output)
