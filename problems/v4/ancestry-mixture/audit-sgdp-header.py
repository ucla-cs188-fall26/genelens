"""Public permission/header naming audit; no genotypes or assembly-match claims."""
import argparse
import collections
import csv
import hashlib
import io
import json
import pathlib


def audit(metadata_raw, sample_names):
    rows = list(csv.DictReader(io.StringIO(metadata_raw.decode('latin1')), delimiter='\t'))
    permission = 'SGDP-lite category: X=FullyPublic, Y=SignedLetterNoDelay, Z=SignedLetterDelay, DO_NOT_USE=do.not.use'
    required = ('SGDP_ID', 'Population_ID', 'Region', 'Embargo', permission)
    if not rows or any(key not in rows[0] for key in required):
        raise ValueError('Unexpected public permission metadata schema')
    lookup = {}
    for row in rows:
        for field in required:
            row[field].encode('ascii')
        identifier = row['SGDP_ID']
        if not identifier or identifier in lookup:
            raise ValueError('Missing/duplicate explicit SGDP metadata identity')
        lookup[identifier] = row
    selected = []
    for name in sample_names:
        name.encode('ascii')
        # Naming assertion is explicit and reversible, not fuzzy ID matching.
        if not name.endswith('.DG') or name[:-3] not in lookup:
            raise ValueError('Unresolved exact header/metadata identity')
        row = lookup[name[:-3]]
        if row['Embargo'] != 'FullyPublic' or row[permission] != 'X':
            raise ValueError('Header contains restricted/unusable metadata sample')
        selected.append({'headerSample': name, 'metadataSample': row['SGDP_ID'],
                         'population': row['Population_ID'], 'region': row['Region'], 'permission': 'FullyPublic/X'})
    if len({row['headerSample'] for row in selected}) != len(selected):
        raise ValueError('Duplicate header sample')
    public = [row['SGDP_ID'] for row in rows if row['Embargo'] == 'FullyPublic' and row[permission] == 'X']
    selected_ids = {row['metadataSample'] for row in selected}
    return {'metadataRows': len(rows), 'fullyPublicMetadataSamples': len(public), 'authorizedHeaderSamples': len(selected),
            'restrictedHeaderSamples': 0, 'missingPublicMetadataSamples': sorted(set(public)-selected_ids),
            'namingRule': 'Exact SGDP_ID + .DG, reversible/unambiguous, not independently fingerprint verified',
            'regionCounts': dict(collections.Counter(row['region'] for row in selected)),
            'americaPopulationCounts': dict(collections.Counter(row['population'] for row in selected if row['region'] == 'America')),
            'samples': selected, 'independentFingerprintVerified': False,
            'assemblyAllelesVerified': False, 'interpretation': 'Geographical metadata groups, not pure ancestry assignments'}


def run(directory, output):
    if output.exists():
        raise ValueError('Refusing authority-audit overwrite')
    report = json.loads((directory/'probe.json').read_bytes())
    raw = (directory/'metadata.txt').read_bytes()
    if hashlib.sha256(raw).hexdigest() != report['sources']['metadata.txt']['sha256']:
        raise ValueError('Changed metadata bytes')
    result = {'schema': 'biolens-sgdp-public-header-authority/1', 'probeSha256': hashlib.sha256((directory/'probe.json').read_bytes()).hexdigest(),
              'metadataSha256': hashlib.sha256(raw).hexdigest(), **audit(raw, report['header']['samples'])}
    with output.open('x') as stream:
        json.dump(result, stream, indent=2)
    print(json.dumps({key: result[key] for key in ('metadataRows', 'fullyPublicMetadataSamples', 'authorizedHeaderSamples',
                                                 'missingPublicMetadataSamples', 'regionCounts', 'americaPopulationCounts')}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('directory', type=pathlib.Path)
    parser.add_argument('output', type=pathlib.Path)
    args = parser.parse_args()
    run(args.directory, args.output)
