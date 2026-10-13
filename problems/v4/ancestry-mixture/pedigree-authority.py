"""Bounded official phase3 pedigree acquisition/verification, not genomic kinship."""
import argparse
import hashlib
import json
import pathlib
import re
import urllib.request

BASE = 'https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/release/20130502/'
FILES = ('integrated_call_samples_v3.20200731.ALL.ped', 'README_integrated_call_samples_v3.20250704.ALL')


def parse(raw, sample_ids):
    lines = raw.decode('utf-8').splitlines()
    header = lines[0].split('\t')
    if header[:4] != ['Family ID', 'Individual ID', 'Paternal ID', 'Maternal ID']:
        raise ValueError('Unexpected pedigree schema')
    rows = [line.split('\t') for line in lines[1:] if line.strip()]
    if any(len(row) != len(header) for row in rows):
        raise ValueError('Malformed pedigree row')
    by_id = {row[1]: row for row in rows}
    if len(by_id) != len(rows) or any(sample not in by_id for sample in sample_ids):
        raise ValueError('Duplicate/missing pedigree identities')
    parent = {sample: sample for sample in by_id}

    def find(sample):
        while parent[sample] != sample:
            parent[sample] = parent[parent[sample]]
            sample = parent[sample]
        return sample

    def join(a, b):
        if b not in parent:
            # Explicitly named relatives outside this callset remain graph nodes.
            parent[b] = b
        parent[find(a)] = find(b)

    families = {}
    relation_annotations = []
    for row in rows:
        family, sample = row[:2]
        if family not in ('0', '-9'):
            if family in families:
                join(sample, families[family])
            families[family] = sample
        for index in (2, 3, 8, 9, 10, 11):
            value = row[index]
            if value in ('0', '-9', ''):
                continue
            relations = re.findall(r'\b(?:HG|NA)\d+\b', value)
            if not relations:
                raise ValueError('Unresolved relation field '+sample+': '+value)
            for relation in relations:
                join(sample, relation)
            residual = re.sub(r'\b(?:HG|NA)\d+\b', '', value).strip(',; ')
            if residual:
                relation_annotations.append({'sample': sample, 'column': header[index], 'raw': value})
    components = {}
    for index, sample in enumerate(sample_ids):
        components.setdefault(find(sample), []).append(index)
    return {'allReferenceSamplesCovered': True, 'referenceSamples': len(sample_ids),
            'sourceSamples': len(rows), 'relatedComponents': sorted([rows for rows in components.values() if len(rows) > 1]),
            'relationAnnotations': relation_annotations,
            'externalRelationIds': sorted(set(parent)-set(by_id)),
            'comments': [{'sample': sample, 'comment': by_id[sample][12]} for sample in sample_ids
                         if by_id[sample][12] not in ('0', '')],
            'sampleIdsSha256': hashlib.sha256('\n'.join(sample_ids).encode()).hexdigest(),
            'scope': 'Official pedigree/family relationships only; not independent all-pair genomic kinship screening'}


def acquire(destination, panel):
    if destination.exists():
        raise ValueError('Refusing to overwrite authority evidence')
    payloads, sources = {}, {}
    for name in FILES:
        url = BASE+name
        with urllib.request.urlopen(url, timeout=30) as response:
            if response.geturl() != url or response.status != 200:
                raise ValueError('Unexpected pedigree transport/redirect')
            raw = response.read(1048577)
            if len(raw) > 1048576:
                raise ValueError('Pedigree metadata budget exceeded')
            payloads[name] = raw
            sources[name] = {'url': url, 'sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw),
                             'etag': response.headers.get('ETag'), 'lastModified': response.headers.get('Last-Modified')}
    sample_ids = [line.split()[0] for line in panel.read_text().splitlines()[1:] if line.strip()]
    report = {'schema': 'biolens-official-pedigree/1', 'sources': sources, **parse(payloads[FILES[0]], sample_ids),
              'panelSha256': hashlib.sha256(panel.read_bytes()).hexdigest(), 'genomicKinshipScreened': False,
              'correctionReadme': payloads[FILES[1]].decode('utf-8')}
    destination.mkdir()
    for name, raw in payloads.items():
        with (destination/name).open('xb') as stream:
            stream.write(raw)
    with (destination/'authority.json').open('x') as stream:
        json.dump(report, stream, indent=2)
    print(json.dumps({key: report[key] for key in ('referenceSamples', 'sourceSamples', 'relatedComponents', 'comments')}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('destination', type=pathlib.Path)
    parser.add_argument('panel', type=pathlib.Path)
    parser.add_argument('--acquire-official-metadata', action='store_true', required=True)
    args = parser.parse_args()
    acquire(args.destination, args.panel)
