"""Offline proposed-protocol validation; does not read data or authorize fitting."""
import math

PROPOSED = {
    'status': 'proposed-not-fit-approved', 'seed': 20261013,
    'markerCount': 23770, 'sampleCoverage': .9, 'pairCoverage': .9,
    'markerGroupCoverage': .9, 'minimumObservedFrequency': 10,
    'minimumGroups': {'train': 10, 'cal': 3, 'test': 3},
    'ld': {'windowBp': 500000, 'stepBp': 100000, 'minimumCommon': 10,
           'minimumMAC': 5, 'maximumR2': .1,
           'aggregation': 'equal-five-basis-group-standardized-cross-products',
           'callCounts': 'pairwise-common-called-individuals-per-basis-group',
           'variance': 'pairwise-common-population-variance',
           'groupGuard': 'maximum-each-basis-group-r2',
           'unassessable': 'reject-later-genomic-order-marker'},
    'resolution': 'ascending-pair-id-lower-calls-lower-hets-larger-id',
}


def validate(config):
    """Reject missing, ambiguous, extra or silently altered frozen decisions."""
    def compare(actual, expected, path):
        if type(actual) is not type(expected):
            raise ValueError(f'{path}: literal type mismatch')
        if isinstance(expected, dict):
            if set(actual) != set(expected):
                raise ValueError(f'{path}: incomplete or unknown decisions')
            for key, value in expected.items():
                compare(actual[key], value, f'{path}.{key}')
        elif actual != expected:
            raise ValueError(f'{path}: changed proposed decision')
    compare(config, PROPOSED, 'protocol')
    return True


def ld_decision(groups, config):
    """Five groups of pairwise-complete literal dosages; no dataset access."""
    validate(config)
    if type(groups) is not list or len(groups) != 5:
        raise ValueError('Exactly five declared basis groups required')
    correlations = []
    for group in groups:
        if type(group) is not list:
            raise ValueError('Literal pairwise complete rows required')
        for pair in group:
            if type(pair) not in (list, tuple) or len(pair) != 2 or any(type(v) is not int or v not in (0,1,2) for v in pair):
                raise ValueError('Literal called dosages required')
        n = len(group)
        if n < 10 or any(min(sum(row[i] for row in group), 2*n-sum(row[i] for row in group)) < 5 for i in (0,1)):
            return {'rejectLater': True, 'reason': 'unassessable-counts'}
        means = [sum(row[i] for row in group)/n for i in (0,1)]
        variances = [sum((row[i]-means[i])**2 for row in group)/n for i in (0,1)]
        if min(variances) <= 0 or not all(math.isfinite(v) for v in variances):
            return {'rejectLater': True, 'reason': 'unassessable-variance'}
        covariance = sum((row[0]-means[0])*(row[1]-means[1]) for row in group)/n
        correlations.append(covariance/math.sqrt(variances[0]*variances[1]))
    aggregate = (sum(correlations)/5)**2
    maximum = max(value**2 for value in correlations)
    return {'rejectLater': aggregate > .1 or maximum > .1, 'reason': 'measured',
            'aggregateR2': aggregate, 'maximumGroupR2': maximum}


def resolve(samples, pairs, config):
    """Resolve synthetic pair-status fixtures; never infer missing coefficients.

    SYNTHETIC-FIXTURE ONLY: materializes a quadratic pair set. Do not use on the
    2,782-person dataset under its 512MiB budget; production QC must stream.
    samples maps source-qualified ID to literal called/heterozygous counts.
    pairs is a COMPLETE unordered status census with common/hetA/hetB counts.
    Known relatedness edges are intentionally outside this exclusion helper and
    must remain in the full-universe provenance graph in the eventual caller.
    """
    validate(config)
    n = config['markerCount']
    if type(samples) is not dict or type(pairs) is not list:
        raise ValueError('Literal sample dictionary and fixture pair list required')
    for identity, row in samples.items():
        if type(row) is not dict or not isinstance(identity, str) or not identity or set(row) != {'called', 'hets'}:
            raise ValueError('Malformed source-qualified sample')
        if any(type(row[key]) is not int for key in row) or not 0 <= row['hets'] <= row['called'] <= n:
            raise ValueError('Invalid literal source call counts')
    expected = {(a, b) for a in samples for b in samples if a < b}
    canonical = {}
    for row in pairs:
        if not isinstance(row, dict) or set(row) != {'a', 'b', 'common', 'hetA', 'hetB'}:
            raise ValueError('Malformed pair status')
        a, b = row['a'], row['b']
        if not isinstance(a, str) or not isinstance(b, str) or a >= b or (a, b) not in expected or (a, b) in canonical:
            raise ValueError('Missing/foreign/duplicate/noncanonical pair identity')
        if any(type(row[key]) is not int for key in ('common', 'hetA', 'hetB')):
            raise ValueError('Pair counts must be literal integers')
        if not max(0, samples[a]['called']+samples[b]['called']-n) <= row['common'] <= min(samples[a]['called'], samples[b]['called']):
            raise ValueError('Impossible common calls')
        if any(not max(0, samples[who]['hets']-(samples[who]['called']-row['common'])) <= row[key] <= min(row['common'], samples[who]['hets'])
               for key, who in (('hetA', a), ('hetB', b))):
            raise ValueError('Impossible pairwise heterozygosity')
        canonical[a, b] = row
    if set(canonical) != expected:
        raise ValueError('Incomplete descriptive pair census')
    retained = {name for name, row in samples.items() if row['called']*10 >= n*9}
    exclusions = [{'sample': name, 'reason': 'fixed-panel-sample-coverage'}
                  for name in sorted(set(samples)-retained)]
    unknown = []
    for (a, b), row in sorted(canonical.items()):
        assessable = row['common']*10 >= n*9 and min(row['hetA'], row['hetB']) > 0
        if not assessable:
            unknown.append([a, b])
            if a in retained and b in retained:
                # Larger ID loses only after both lower quality counts tie.
                loser = sorted((a, b), key=lambda name: (-samples[name]['called'],
                                                        -samples[name]['hets'], name))[-1]
                retained.remove(loser)
                exclusions.append({'sample': loser, 'reason': 'unassessable-retained-pair',
                                   'pair': [a, b], 'called': samples[loser]['called'],
                                   'hets': samples[loser]['hets']})
    return {'retained': sorted(retained), 'exclusions': exclusions,
            'unknownPairs': unknown, 'descriptivePairCount': len(canonical),
            'fitApproved': False}
