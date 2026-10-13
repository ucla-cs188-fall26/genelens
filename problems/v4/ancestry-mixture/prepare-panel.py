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
    totals = {pop: sum(panel[i][1] == pop for rows in eligible for i in rows) for pop in populations}
    cross_population = []
    for rows in sorted(eligible, key=lambda rows: hashlib.sha256(('20261013:'+','.join(sorted(panel[i][0] for i in rows))).encode()).digest()):
        membership = {pop: sum(panel[i][1] == pop for i in rows) for pop in populations}
        cost = sum(membership[pop]*counts[pop]/(targets*max(totals[pop], 1)) for pop in populations)
        choice = int(np.argmin(cost))
        key = list(splits)[choice]
        splits[key].extend(rows)
        representatives[key].append(min(rows, key=lambda i: panel[i][0]))
        for pop in populations:
            counts[pop][choice] += membership[pop]
        if sum(value > 0 for value in membership.values()) > 1:
            cross_population.append({'rows': rows, 'populations': {pop: value for pop, value in membership.items() if value},
                                     'assignedPartition': key, 'representativeRow': representatives[key][-1]})
    return {'familyPartitions': {key: sorted(rows) for key, rows in splits.items()},
            'representatives': {key: sorted(rows) for key, rows in representatives.items()},
            'excludedConcernComponents': excluded, 'oneReferencePerFamily': True,
            'crossPopulationComponents': cross_population,
            'allocation': 'Combined per-population component-weighted occupancy/target fraction; train/calibration/test first-min tie',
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


def verify_screen(directory, fresh, identity_path, pedigree, sites, panel):
    raw = (directory/'screen.json').read_bytes()
    screen = json.loads(raw)
    n = len(panel)
    if screen.get('schema') != 'biolens-reference-kinship-screen/1' or screen.get('allReferencePairsScreened') is not True:
        raise ValueError('Complete assessable all-pair QC evidence required')
    if screen['reference'] != fresh or screen['identityReportSha256'] != hashlib.sha256(identity_path.read_bytes()).hexdigest() or screen['authoritySha256'] != hashlib.sha256((pedigree/'authority.json').read_bytes()).hexdigest():
        raise ValueError('Kinship screen source/reference changed')
    if screen['markerSha256'] != hashlib.sha256('\n'.join(sites).encode()).hexdigest() or screen['sampleIdsSha256'] != hashlib.sha256('\n'.join(row[0] for row in panel).encode()).hexdigest():
        raise ValueError('Kinship screen ordered marker/sample mismatch')
    if screen['computedPairs'] != n*(n-1)//2 or screen['threshold'] != 2**-4.5:
        raise ValueError('Incomplete traversal or changed predeclared threshold')
    array_path = directory/'all-pair-coefficients.npy'
    if hashlib.sha256(array_path.read_bytes()).hexdigest() != screen['array']['sha256']:
        raise ValueError('Kinship coefficient digest mismatch')
    values = np.load(array_path, allow_pickle=False)
    if values.shape != (n*(n-1)//2,) or values.dtype != np.float64 or not np.all(np.isfinite(values)):
        raise ValueError('Unsafe/incomplete coefficient array')
    candidate_positions = []
    for edge in screen['candidates']:
        i, j = edge['rows']
        if type(i) is not int or type(j) is not int or not 0 <= i < j < n:
            raise ValueError('Invalid candidate identity')
        position = i*(2*n-i-1)//2+j-i-1
        if edge['coefficient'] != values[position] or edge['samples'] != [panel[i][0], panel[j][0]]:
            raise ValueError('Candidate coefficient/identity mismatch')
        candidate_positions.append(position)
    if candidate_positions != np.flatnonzero(values > screen['threshold']).tolist():
        raise ValueError('Omitted/duplicated/unordered candidate edges')
    return screen, hashlib.sha256(raw).hexdigest()


def run(reference, identity_path, pedigree, output, kinship=None):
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
    kinship_digest = None
    if kinship is not None:
        screen, kinship_digest = verify_screen(kinship, fresh, identity_path, pedigree, sites, panel)
        # Recompute the union, never trust a claimed merged graph in the screen JSON.
        parent = list(range(len(panel)))
        def find(row):
            while parent[row] != row:
                parent[row] = parent[parent[row]]
                row = parent[row]
            return row
        for component in parsed['relatedComponents'] + [edge['rows'] for edge in screen['candidates']]:
            for row in component[1:]:
                parent[find(row)] = find(component[0])
        components = {}
        for row in range(len(panel)):
            components.setdefault(find(row), []).append(row)
        merged = sorted([rows for rows in components.values() if len(rows) > 1])
        if merged != screen['mergedFamilyCandidateComponents']:
            raise ValueError('Claimed pedigree/candidate union differs from recomputed graph')
        parsed = {**parsed, 'relatedComponents': merged}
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
              'genomicKinshipScreened': kinship is not None, 'kinshipScreenSha256': kinship_digest,
              'kinshipScope': 'Full-marker KING candidate QC, not proof of absent admixed/distant relatives',
              'fiveComponentContrast': diag.contrast(f[:, valid], np),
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
    parser.add_argument('--kinship-screen', type=pathlib.Path)
    args = parser.parse_args()
    run(args.reference, args.identity, args.pedigree, args.output, args.kinship_screen)
