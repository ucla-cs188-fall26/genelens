"""Bounded immutable JSONL census/failure audit, not relaxed model acceptance."""
import argparse
import collections
import hashlib
import json
import pathlib


def run(raw_path, summary_path, output):
    if output.exists() or raw_path.stat().st_size > 67108864:
        raise ValueError('Refusing overwrite or journal beyond64MB audit bound')
    summary_bytes = summary_path.read_bytes()
    summary = json.loads(summary_bytes)
    types = collections.Counter()
    replicate_ids, case_ids = set(), set()
    failed_messages, failed_reasons = collections.Counter(), collections.Counter()
    failed_gaps = []
    header, footer = None, None
    unknown_points = 0
    with raw_path.open() as stream:
        for number, line in enumerate(stream, 1):
            if len(line) > 1048576:
                raise ValueError('Oversized evidence record')
            row = json.loads(line)
            kind = row['type']
            types[kind] += 1
            if kind == 'protocol-start':
                if number != 1:
                    raise ValueError('Misordered protocol header')
                header = row
            elif kind == 'protocol-complete':
                footer = row
            elif kind == 'case-complete':
                result = row['result']
                key = (result['case'], result['mode'], result['dropout'])
                if key in case_ids:
                    raise ValueError('Duplicate case completion')
                case_ids.add(key)
            elif kind == 'case-start':
                unknown_points += row['point']['status'] == 'UNKNOWN'
            elif kind == 'replicate':
                key = (row['case'], row['mode'], row['dropout'], row['replicate'])
                if key in replicate_ids:
                    raise ValueError('Duplicate replicate')
                replicate_ids.add(key)
                estimate = row['estimate']
                if estimate['status'] == 'UNKNOWN':
                    failed_messages[estimate.get('solverMessage', 'unavailable')] += 1
                    failed_reasons[estimate['reason']] += 1
                    if estimate.get('simplexDualGap') is not None:
                        failed_gaps.append(estimate['simplexDualGap'])
            elif kind == 'resource-timeout':
                raise ValueError('Resource timeout is not complete evidence')
    if header is None or footer is None or types['protocol-start'] != 1 or types['protocol-complete'] != 1:
        raise ValueError('Missing/duplicate final protocol evidence')
    names = [item[0] for item in header['caseGrid']]
    expected_cases = {(name, mode, dropout) for name in names
                      for mode in ('model-generated', 'calibration-donor-mosaic') for dropout in (0, .1, .25)}
    expected_replicates = {(name, mode, dropout, replicate) for name in names
                           for mode in ('model-generated', 'calibration-donor-mosaic') for dropout in (0, .1)
                           for replicate in range(200)}
    if len(names) != 40 or case_ids != expected_cases or replicate_ids != expected_replicates:
        raise ValueError('Missing/extra case or replicate identities')
    if footer['completedCases'] != 240 or footer['summarySha256'] != hashlib.sha256(summary_bytes).hexdigest():
        raise ValueError('Final summary/footer mismatch')
    diagnostics = []
    for mode in ('model-generated', 'calibration-donor-mosaic'):
        for dropout in (0, .1):
            rows = [row for row in summary['results'] if row['mode'] == mode and row['dropout'] == dropout]
            points = [row for row in rows if row.get('absoluteError') is not None]
            intervals = [row for row in rows if row.get('marginal95Intervals') is not None]
            diagnostics.append({'mode': mode, 'dropout': dropout, 'allCases': len(rows), 'optimizedPoints': len(points),
                                'validIntervals': len(intervals),
                                'conditionalOptimizedPointMae': [sum(row['absoluteError'][k] for row in points)/len(points) for k in range(5)] if points else None,
                                'conditionalValidIntervalCoverage': [sum(row['covered'][k] for row in intervals)/len(intervals) for k in range(5)] if intervals else None,
                                'interpretation': 'Diagnostic conditioning only; excluded UNKNOWN/failed intervals prevent acceptance, not ignored'} )
    report = {'schema': 'biolens-mixture-calibration-audit/1', 'rawSha256': hashlib.sha256(raw_path.read_bytes()).hexdigest(),
              'rawBytes': raw_path.stat().st_size, 'summarySha256': hashlib.sha256(summary_bytes).hexdigest(),
              'recordCounts': dict(types), 'exactCaseIdentities': len(case_ids), 'exactReplicateIdentities': len(replicate_ids),
              'duplicateMissingExtraIdentities': 0, 'unknownPositivePoints': unknown_points,
              'bootstrapFailureReasons': dict(failed_reasons), 'bootstrapFailureMessages': dict(failed_messages),
              'failedGapMinimumMaximum': [min(failed_gaps), max(failed_gaps)] if failed_gaps else None,
              'diagnostics': diagnostics, 'calibrationTargetsMet': summary['calibrationTargetsMet'],
              'validatedModel': False, 'finalTestEvaluated': summary['finalTestEvaluated'], 'elapsedSeconds': summary['elapsedSeconds']}
    with output.open('x') as stream:
        json.dump(report, stream, indent=2, allow_nan=False)
    print(json.dumps(report))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ('raw', 'summary', 'output'):
        parser.add_argument(name, type=pathlib.Path)
    args = parser.parse_args()
    run(args.raw, args.summary, args.output)
