"""Label-blind all-pair KING-robust QC; not proof of universal unrelatedness."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import time
import numpy as np

THRESHOLD = 2**-4.5


def masks(matrix):
    values = np.asarray(matrix)
    if values.ndim != 2 or values.dtype.kind not in 'iu' or np.any(values > 3) or np.any(values < 0):
        raise ValueError('Literal integer dosage matrix0/1/2/missing3 required')
    if not isinstance(matrix, np.ndarray) and any(isinstance(value, (bool, np.bool_)) for row in matrix for value in row):
        raise ValueError('Boolean is not a genotype dosage')
    return [[int.from_bytes(np.packbits(row, bitorder='little').tobytes(), 'little') for row in condition]
            for condition in (values != 3, values == 1, values == 0, values == 2)]


def pair(bits, i, j, within_family=False):
    observed, het, homref, homalt = bits
    common = (observed[i]&observed[j]).bit_count()
    hi, hj = (het[i]&observed[j]).bit_count(), (het[j]&observed[i]).bit_count()
    both = (het[i]&het[j]).bit_count()
    ibs0 = ((homref[i]&homalt[j]) | (homalt[i]&homref[j])).bit_count()
    if min(hi, hj) == 0:
        return None, common, ibs0
    if within_family:
        coefficient = (both-2*ibs0)/(hi+hj)
    else:
        coefficient = .5+(2*both-4*ibs0-hi-hj)/(4*min(hi, hj))
    return coefficient, common, ibs0


def run(reference, identity_path, pedigree, destination):
    if destination.exists():
        raise ValueError('Refusing to overwrite kinship evidence')
    import os
    if any(os.environ.get(name) != '1' for name in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS')):
        raise ValueError('Explicit single-thread environment required')
    started = time.perf_counter()
    local = pathlib.Path(__file__).parent
    spec = importlib.util.spec_from_file_location('preparation', local/'prepare-panel.py')
    preparation = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(preparation)
    contract = preparation.load_module('reference_contract', local.parent/'ancestry-reference'/'validate-classifier.py')
    authority_parser = preparation.load_module('authority_parser', local/'pedigree-authority.py')
    fresh = contract.inspector.inspect(reference, builds=('37',))
    panel = [line.split()[:4] for line in (reference/'samples.panel').read_text().splitlines()[1:] if line.strip()]
    sites = (reference/'GRCH37.sites').read_text().splitlines()
    identity_bytes = identity_path.read_bytes()
    contract.require_identity(json.loads(identity_bytes), fresh, [row[0] for row in panel], sites)
    authority_bytes = (pedigree/'authority.json').read_bytes()
    authority = json.loads(authority_bytes)
    if authority['panelSha256'] != hashlib.sha256((reference/'samples.panel').read_bytes()).hexdigest():
        raise ValueError('Pedigree/reference panel mismatch')
    for name in authority_parser.FILES:
        source = authority['sources'][name]
        if source['url'] != authority_parser.BASE+name or source['sha256'] != hashlib.sha256((pedigree/name).read_bytes()).hexdigest():
            raise ValueError('Changed pedigree authority')
    parsed = authority_parser.parse((pedigree/authority_parser.FILES[0]).read_bytes(), [row[0] for row in panel])
    if any(authority[key] != value for key, value in parsed.items()):
        raise ValueError('Pedigree graph changed')
    with contract.inspector.gzip.open(reference/'GRCH37.sites.bin.gz', 'rb') as stream:
        matrix = np.frombuffer(contract.inspector.bounded_read(stream, len(sites)*2504), dtype=np.uint8).reshape(len(sites),2504).T
    bits = masks(matrix)
    n = len(panel)
    family = list(range(n))
    merged = list(range(n))

    def find(parent, row):
        while parent[row] != row:
            parent[row] = parent[parent[row]]
            row = parent[row]
        return row

    for component in parsed['relatedComponents']:
        for row in component[1:]:
            family[row] = component[0]
            merged[find(merged, row)] = find(merged, component[0])
    total = n*(n-1)//2
    coefficients = np.full(total, np.nan, dtype=np.float64)
    candidates = []
    position, low_coverage, zero_heterozygosity = 0, 0, 0
    common_min = len(sites)
    second_degree = 0
    for i in range(n-1):
        for j in range(i+1, n):
            coefficient, common, ibs0 = pair(bits, i, j, family[i] == family[j])
            common_min = min(common_min, common)
            if common < len(sites)*.9:
                low_coverage += 1
            if coefficient is None:
                zero_heterozygosity += 1
            else:
                coefficients[position] = coefficient
                if coefficient > THRESHOLD:
                    merged[find(merged, j)] = find(merged, i)
                    candidates.append({'rows': [i, j], 'samples': [panel[i][0], panel[j][0]],
                                       'coefficient': coefficient, 'commonMarkers': common,
                                       'ibs0': ibs0, 'withinOfficialFamily': family[i] == family[j]})
                    second_degree += coefficient > 2**-3.5
            position += 1
        if i % 500 == 0:
            print(json.dumps({'rowsCompleted': i+1, 'pairsCompleted': position}), flush=True)
    if position != total:
        raise ValueError('Incomplete all-pair traversal')
    components = {}
    for row in range(n):
        components.setdefault(find(merged, row), []).append(row)
    finite = coefficients[np.isfinite(coefficients)]
    destination.mkdir()
    array_path = destination/'all-pair-coefficients.npy'
    np.save(array_path, coefficients, allow_pickle=False)
    report = {'schema': 'biolens-reference-kinship-screen/1', 'validatedModel': False,
              'allReferencePairsScreened': low_coverage == 0 and zero_heterozygosity == 0,
              'allPairsTraversed': True, 'expectedPairs': total, 'computedPairs': position,
              'method': 'KING-robust', 'methodVersion': 'Manichaikul2010-Eq9-within-Eq11-between-independent-bitcounts/1',
              'threshold': THRESHOLD, 'secondDegreeThreshold': 2**-3.5, 'secondDegreeCandidates': int(second_degree),
              'minimumCommonMarkers': common_min, 'lowCoveragePairs': low_coverage,
              'zeroHeterozygosityPairs': zero_heterozygosity, 'reference': fresh,
              'identityReportSha256': hashlib.sha256(identity_bytes).hexdigest(),
              'authoritySha256': hashlib.sha256(authority_bytes).hexdigest(),
              'markerCount': len(sites), 'markerSha256': hashlib.sha256('\n'.join(sites).encode()).hexdigest(),
              'sampleIdsSha256': parsed['sampleIdsSha256'],
              'coefficientQuantiles': np.quantile(finite, [0, .01, .5, .9, .99, .999, 1]).tolist(),
              'array': {'name': array_path.name, 'bytes': array_path.stat().st_size,
                        'sha256': hashlib.sha256(array_path.read_bytes()).hexdigest(),
                        'order': 'i=0..N-2,j=i+1..N-1, float64; NaN means unassessable'},
              'candidates': candidates, 'mergedFamilyCandidateComponents': sorted([rows for rows in components.values() if len(rows) > 1]),
              'labelBlindPrepartitionQc': True,
              'limitations': ['Selected sparse ancestry-informative markers not a calibrated dense kinship panel',
                              'Recent admixture/HWE departures can bias KING; absence of candidate is not unrelatedness proof',
                              'Thresholds mark conservative review/partition edges, not clinically certified relationships',
                              'Full-marker LD remains; no universal third-degree sensitivity claim'],
              'elapsedSeconds': time.perf_counter()-started}
    with (destination/'screen.json').open('x') as stream:
        json.dump(report, stream, indent=2, allow_nan=False)
    print(json.dumps({key: report[key] for key in ('computedPairs', 'minimumCommonMarkers', 'lowCoveragePairs',
                                                 'zeroHeterozygosityPairs', 'secondDegreeCandidates', 'elapsedSeconds')}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ('reference', 'identity', 'pedigree', 'destination'):
        parser.add_argument(name, type=pathlib.Path)
    parser.add_argument('--run-all-pair-screen', action='store_true', required=True)
    args = parser.parse_args()
    run(args.reference, args.identity, args.pedigree, args.destination)
