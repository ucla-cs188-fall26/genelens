"""Verified family-disjoint TRAIN-only 50-marker/step10 LD panel preparation."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import time
import numpy as np


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def family_partitions(panel, authority):
    groups = [list(rows) for rows in authority['relatedComponents']]
    grouped = set(sum(groups, []))
    groups += [[i] for i in range(len(panel)) if i not in grouped]
    if len(grouped) != sum(len(rows) for rows in authority['relatedComponents']):
        raise ValueError('Overlapping pedigree components')
    # Conservative QC: no free-text concerns silently accepted.
    concern_ids = {item['sample'] for item in authority['comments']}
    excluded = [rows for rows in groups if any(panel[i][0] in concern_ids for i in rows)]
    eligible = [rows for rows in groups if rows not in excluded]
    splits = {key: [] for key in ('train', 'calibration', 'test')}
    representatives = {key: [] for key in splits}
    targets = np.array([.7, .15, .15])
    populations = sorted({row[1] for row in panel})
    counts = {pop: np.zeros(3) for pop in populations}
    for rows in sorted(eligible, key=lambda rows: hashlib.sha256(('20261013:'+','.join(sorted(panel[i][0] for i in rows))).encode()).digest()):
        pop = panel[rows[0]][1]
        if any(panel[i][1] != pop for i in rows):
            raise ValueError('Cross-population pedigree requires explicit partition review')
        choice = int(np.argmin(counts[pop]/targets))
        key = list(splits)[choice]
        splits[key].extend(rows)
        representatives[key].append(min(rows, key=lambda i: panel[i][0]))
        counts[pop][choice] += len(rows)
    return {'familyPartitions': {key: sorted(rows) for key, rows in splits.items()},
            'representatives': {key: sorted(rows) for key, rows in representatives.items()},
            'excludedConcernComponents': excluded, 'oneReferencePerFamily': True,
            'scope': 'Conservative official-pedigree selection, not independent genomic all-pair kinship'}


def pairwise_r2(a, b):
    oa, ob = (a != 3).astype(float), (b != 3).astype(float)
    a, b = np.where(oa, a, 0), np.where(ob, b, 0)
    n = oa.T@ob
    safe = np.maximum(n, 1)
    sa, sb = a.T@ob, oa.T@b
    covariance = a.T@b-sa*sb/safe
    va, vb = (a*a).T@ob-sa*sa/safe, oa.T@(b*b)-sb*sb/safe
    denominator = va*vb
    valid = (n >= 10) & (denominator > 1e-12)
    return np.divide(covariance**2, denominator, out=np.zeros_like(covariance), where=valid), valid


def thin(matrix, sites, population_rows, threshold=.1):
    rejected, decisions = set(), []
    unique_pairs, windows_count = 0, 0
    for chrom in map(str, range(1, 23)):
        rows = [i for i, site in enumerate(sites) if site.split(':')[0] == chrom]
        prior_end = 0
        for start in range(0, len(rows), 10):
            indices = rows[start:start+50]
            if len(indices) < 2:
                break
            new_right = rows[max(prior_end, start):start+50]
            prior_end = max(prior_end, start+50)
            if not new_right:
                continue
            windows_count += 1
            maximum = np.zeros((len(indices), len(new_right)))
            coverage = np.zeros_like(maximum, dtype=bool)
            for samples in population_rows.values():
                r2, valid = pairwise_r2(matrix[np.ix_(samples, indices)].astype(float),
                                        matrix[np.ix_(samples, new_right)].astype(float))
                maximum = np.maximum(maximum, r2)
                coverage |= valid
            for b, right in enumerate(new_right):
                for a, left in enumerate(indices):
                    if left >= right:
                        continue
                    unique_pairs += 1
                    if unique_pairs > 1200000:
                        raise ValueError('Predeclared LD pair budget exceeded')
                    if left not in rejected and right not in rejected and coverage[a, b] and maximum[a, b] > threshold:
                        rejected.add(right)
                        decisions.append({'removedRow': right, 'retainedPartnerRow': left, 'maximumWithinPopulationR2': float(maximum[a, b])})
    retained = [i for i in range(len(sites)) if i not in rejected]
    return {'protocol': 'Chromosome-local overlapping50markers/step10, each pair cached by newest right marker',
            'threshold': threshold, 'minimumPairwiseObservedSamples': 10, 'windows': windows_count,
            'uniquePairs': unique_pairs, 'retainedRows': retained, 'exclusions': decisions,
            'retainedMarkerSha256': hashlib.sha256('\n'.join(sites[i] for i in retained).encode()).hexdigest(),
            'limitations': ['Only specified local windows; no removal of all admixture LD',
                            'Low-count/constant population pairs not assessable, not proof of independence']}


def run(reference, identity_path, pedigree, output):
    if output.exists():
        raise ValueError('Refusing overwrite')
    started = time.perf_counter()
    local = pathlib.Path(__file__).parent
    diag = load_module('diagnostic', local/'diagnose-reference.py')
    authority_parser = load_module('authority_parser', local/'pedigree-authority.py')
    contract = load_module('reference_contract', local.parent/'ancestry-reference'/'validate-classifier.py')
    fresh = contract.inspector.inspect(reference, builds=('37',))
    panel = [line.split()[:4] for line in (reference/'samples.panel').read_text().splitlines()[1:] if line.strip()]
    sites = (reference/'GRCH37.sites').read_text().splitlines()
    identity = json.loads(identity_path.read_bytes())
    contract.require_identity(identity, fresh, [row[0] for row in panel], sites)
    authority = json.loads((pedigree/'authority.json').read_text())
    if authority['panelSha256'] != hashlib.sha256((reference/'samples.panel').read_bytes()).hexdigest():
        raise ValueError('Pedigree/panel identity mismatch')
    for name in authority_parser.FILES:
        raw = (pedigree/name).read_bytes()
        source = authority['sources'][name]
        if source['url'] != authority_parser.BASE+name or source['sha256'] != hashlib.sha256(raw).hexdigest():
            raise ValueError('Pedigree authority digest/source mismatch')
    parsed = authority_parser.parse((pedigree/authority_parser.FILES[0]).read_bytes(), [row[0] for row in panel])
    if any(authority[key] != value for key, value in parsed.items()):
        raise ValueError('Pedigree graph/annotation mismatch')
    partitions = family_partitions(panel, parsed)
    train = partitions['representatives']['train']
    with contract.inspector.gzip.open(reference/'GRCH37.sites.bin.gz', 'rb') as stream:
        matrix = np.frombuffer(contract.inspector.bounded_read(stream, len(sites)*2504), dtype=np.uint8).reshape(len(sites),2504).T
    pop_rows = {pop: [i for i in train if panel[i][1] == pop] for pop in sorted({row[1] for row in panel})}
    thinning = thin(matrix, sites, pop_rows)
    f = np.array([diag.frequencies(matrix, [i for i in train if panel[i][2] == group], np)[0] for group in diag.GROUPS])[:, thinning['retainedRows']]
    valid = np.all(np.isfinite(f), axis=0)
    report = {'schema': 'biolens-mixture-panel-preparation/1', 'validatedModel': False,
              'reference': fresh, 'identitySha256': hashlib.sha256(identity_path.read_bytes()).hexdigest(),
              'pedigreeAuthoritySha256': hashlib.sha256((pedigree/'authority.json').read_bytes()).hexdigest(),
              'partitions': partitions, 'thinning': thinning, 'trainingOnly': True,
              'genomicKinshipScreened': False, 'fiveComponentContrast': diag.contrast(f[:, valid], np),
              'trainPopulationCounts': {key: len(rows) for key, rows in pop_rows.items()},
              'elapsedSeconds': time.perf_counter()-started}
    with output.open('x') as stream:
        json.dump(report, stream, indent=2, allow_nan=False)
    print(json.dumps({'elapsedSeconds': report['elapsedSeconds'], 'retainedMarkers': len(thinning['retainedRows']),
                      'uniquePairs': thinning['uniquePairs'], 'windows': thinning['windows'],
                      'representatives': {key: len(rows) for key, rows in partitions['representatives'].items()},
                      'excludedConcernComponents': len(partitions['excludedConcernComponents']),
                      'fiveComponentContrast': report['fiveComponentContrast']}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ('reference', 'identity', 'pedigree', 'output'):
        parser.add_argument(name, type=pathlib.Path)
    parser.add_argument('--prepare-train-only-panel', action='store_true', required=True)
    args = parser.parse_args()
    run(args.reference, args.identity, args.pedigree, args.output)
