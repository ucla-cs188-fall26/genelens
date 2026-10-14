"""Compact immutable transport/QC summary retaining full-report/range hashes."""
import argparse
import hashlib
import json
import pathlib


def summarize(source, output):
    if output.exists():
        raise ValueError('No summary overwrite')
    raw = source.read_bytes()
    report = json.loads(raw)
    for entry in report['ranges']:
        body = (source.parent/entry['file']).read_bytes()
        if hashlib.sha256(body).hexdigest() != entry['sha256'] or len(body) != entry['bytes']:
            raise ValueError('Raw range SHA/count mismatch')
    summary = {key: value for key, value in report.items() if key != 'targets'}
    summary['fullReportSha256'] = hashlib.sha256(raw).hexdigest()
    summary['fullReportBytes'] = len(raw)
    summary['fullEvidenceArchive'] = 'D:/BioLens-Verification-Archive/ancestry-mixture-sgdp-coverage20-v5'
    summary['targets'] = []
    for row in report['targets']:
        target = {key: value for key, value in row.items() if key != 'quality'}
        if 'quality' in row:
            target['quality'] = {key: value for key, value in row['quality'].items() if key not in ('samples', 'rawFields')}
        summary['targets'].append(target)
    with output.open('x') as stream:
        json.dump(summary, stream, indent=2, allow_nan=False)
    print(json.dumps({'fullReportSha256': summary['fullReportSha256'], 'verifiedRanges': len(report['ranges']), 'statusCounts': summary['statusCounts']}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=pathlib.Path)
    parser.add_argument('output', type=pathlib.Path)
    args = parser.parse_args()
    summarize(args.source, args.output)
