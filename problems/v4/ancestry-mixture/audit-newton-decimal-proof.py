"""Exact bounded proof/journal fidelity and strict reported certificate audit."""
import argparse
import hashlib
import json
import math
import pathlib


def audit(report_path, journal_path, source, output):
    if output.exists():
        raise ValueError('No audit overwrite')
    raw = report_path.read_bytes()
    report = json.loads(raw)
    lines = [json.loads(line) for line in journal_path.read_text().splitlines()]
    rows = [line for line in lines if line['kind'] == 'replicate']
    if len(lines) != 202 or lines[0]['kind'] != 'header' or lines[-1]['kind'] != 'footer' or lines[-1]['completed'] != 200:
        raise ValueError('Incomplete journal census')
    if lines[0]['candidateSha256'] != hashlib.sha256(source.read_bytes()).hexdigest() or lines[-1]['reportSha256'] != hashlib.sha256(raw).hexdigest():
        raise ValueError('Source/report binding mismatch')
    if [row['replicate'] for row in rows] != list(range(200)) or [row['replicate'] for row in report['replicates']] != list(range(200)):
        raise ValueError('Duplicate/omitted/reordered200 replicate identities')
    for recorded, row in zip(rows, report['replicates']):
        if any(recorded[key] != row[key] for key in ('inputSha256','frequenciesSha256')) or recorded['result'] != row['new']:
            raise ValueError('Journal/result fidelity mismatch')
        result = row['new']
        if result['coefficients'] is not None:
            values = result['coefficients']
            if len(values) != 5 or not all(type(v) in (int,float) and math.isfinite(v) and 0 <= v <= 1 for v in values) or abs(sum(values)-1) > 1e-9:
                raise ValueError('Invalid output simplex')
            if not math.isfinite(result['simplexDualGap']) or not 0 <= result['simplexDualGap'] <= 1e-7 or result['iterations'] > 1000 or result['decimalSteps'] > 30:
                raise ValueError('Certificate/budget violation')
            if result['validatedModel'] is not False:
                raise ValueError('Numerical proof cannot validate model')
    result = {'schema':'biolens-decimal200-fidelity-audit/1','replicateIdentities':200,'duplicatesMissingExtras':0,
              'journalResultMatches':200,'sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),
              'reportSha256':hashlib.sha256(raw).hexdigest(),'journalSha256':hashlib.sha256(journal_path.read_bytes()).hexdigest(),
              'successfulReplicates':sum(row['new']['coefficients'] is not None for row in report['replicates']),
              'oldFailureIdentitiesReproduced':report['oldFailureIdentitiesReproduced'],
              'maximumReportedIndependentFloatGap':max(row['new']['simplexDualGap'] for row in report['replicates']),
              'validatedModel':False,'finalTestEvaluated':False,
              'scope':'Fidelity/strict reported certificates; original candidate recomputes float objective/gradient from each actual input, not a new independent numerical implementation'}
    with output.open('x') as stream:
        json.dump(result,stream,indent=2,allow_nan=False)
    print(json.dumps(result))


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    for name in ('report','journal','source','output'):
        parser.add_argument(name,type=pathlib.Path)
    args=parser.parse_args()
    audit(args.report,args.journal,args.source,args.output)
