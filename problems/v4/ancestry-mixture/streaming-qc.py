"""Proposed label-blind QC ledger consumer. No dataset loader or launch path.

Consumes canonical pair rows once, retaining O(samples + known edges) state.
The writer stages bounded batches; its complete final durable receipt is required
before acceptance. No staged-row acknowledgment claims per-row durability. No unknown pair is
converted to a coefficient. This helper does not calculate KING coefficients.
An external hard process watchdog is REQUIRED: Python cannot interrupt a blocked
iterator/writer here. The eventual writer must enforce its approved 512MiB total
derived/ledger budget using actual encoded bytes BEFORE each write; this callable
acknowledgment interface alone is not a byte-budget or fsync implementation;
qc-ledger.py implements prewrite reservation and 4096-record fsynced batches.
"""
import importlib.util
import math
import pathlib
import time

spec = importlib.util.spec_from_file_location('protocol_qc', pathlib.Path(__file__).with_name('protocol-qc.py'))
protocol = importlib.util.module_from_spec(spec)
spec.loader.exec_module(protocol)


def canonical_pairs(ids):
    for i, a in enumerate(ids):
        for b in ids[i+1:]:
            yield a, b


def consume(samples, rows, config, append, finalize, known_edges=(), wall_seconds=300,
            clock=time.monotonic, max_samples=2782, edge_limit=100000, concern_excluded=()):
    start = clock()
    def deadline():
        if clock()-start > wall_seconds:
            raise ValueError('Wall budget exceeded; ledger remains partial')
    protocol.validate(config)
    if type(samples) is not dict or not callable(append) or not callable(finalize):
        raise ValueError('Literal source samples and durable ledger writer required')
    if type(max_samples) is not int or not 1 <= max_samples <= 2782 or len(samples) > max_samples:
        raise ValueError('Sample memory budget exceeded')
    if type(edge_limit) is not int or not 0 <= edge_limit <= 100000:
        raise ValueError('Invalid edge budget')
    if type(wall_seconds) not in (int, float) or not math.isfinite(wall_seconds) or not 0 < wall_seconds <= 300:
        raise ValueError('Invalid bounded wall budget')
    if any(type(name) is not str or not name for name in samples):
        raise ValueError('Literal nonempty source-qualified IDs required')
    ids = sorted(samples)
    n = config['markerCount']
    for name in ids:
        row = samples[name]
        if type(name) is not str or not name or type(row) is not dict or set(row) != {'called','hets'}:
            raise ValueError('Malformed sample identity/counts')
        if any(type(value) is not int for value in row.values()) or not 0 <= row['hets'] <= row['called'] <= n:
            raise ValueError('Malformed literal call counts')
    parent = {name: name for name in ids}
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    edges = 0
    def link(a,b):
        nonlocal edges
        if a not in parent or b not in parent or a == b:
            raise ValueError('Foreign/self relation edge')
        edges += 1
        if edges > edge_limit:
            raise ValueError('Known-edge budget exceeded')
        aa,bb = find(a),find(b)
        parent[max(aa,bb)] = min(aa,bb)
    for a,b in known_edges:
        deadline()
        link(a,b)
        deadline()
    retained = {name for name in ids if samples[name]['called']*10 >= n*9}
    exclusions = [{'sample': name, 'reason':'fixed-panel-sample-coverage'} for name in ids if name not in retained]
    if type(concern_excluded) not in (list,tuple) or len(set(concern_excluded))!=len(concern_excluded) or any(type(name)is not str or name not in samples for name in concern_excluded):
        raise ValueError('Exact documented concern exclusions required')
    concerned_roots={find(name) for name in concern_excluded}
    for name in ids:
        if find(name) in concerned_roots:
            retained.discard(name)
            exclusions.append({'sample':name,'reason':'documented-pedigree-concern-component'})
    iterator = iter(rows)
    deadline()
    processed = unknown = 0
    for a,b in canonical_pairs(ids):
        deadline()
        try:
            row = next(iterator)
        except StopIteration as error:
            raise ValueError('Incomplete pair ledger') from error
        deadline()
        if type(row) is not dict or set(row) != {'a','b','common','hetA','hetB','coefficient'} or (row['a'],row['b']) != (a,b):
            raise ValueError('Noncanonical/missing/duplicate pair row')
        if any(type(row[key]) is not int for key in ('common','hetA','hetB')):
            raise ValueError('Literal pair counts required')
        common = row['common']
        if not max(0,samples[a]['called']+samples[b]['called']-n) <= common <= min(samples[a]['called'],samples[b]['called']):
            raise ValueError('Impossible common-call count')
        for key,who in (('hetA',a),('hetB',b)):
            if not max(0,samples[who]['hets']-(samples[who]['called']-common)) <= row[key] <= min(common,samples[who]['hets']):
                raise ValueError('Impossible common heterozygosity')
        assessable = common*10 >= n*9 and min(row['hetA'],row['hetB']) > 0
        coefficient = row['coefficient']
        if assessable:
            if type(coefficient) not in (int,float) or not math.isfinite(coefficient):
                raise ValueError('Assessable pair requires finite estimator result')
        elif coefficient is not None:
            raise ValueError('Unknown pair must not publish coefficient')
        # Only staged acknowledgment; final durable census is required below.
        if append({**row,'status':'assessable' if assessable else 'unknown'}) is not True:
            raise ValueError('Pair ledger was not acknowledged')
        deadline()
        processed += 1
        if assessable and coefficient > 2**-4.5:
            link(a,b)  # Includes excluded vertices; no pedigree bridge is lost.
        if not assessable:
            unknown += 1
            if a in retained and b in retained:
                loser = sorted((a,b),key=lambda name:(-samples[name]['called'],-samples[name]['hets'],name))[-1]
                retained.remove(loser)
                exclusions.append({'sample':loser,'reason':'unassessable-retained-pair','pair':[a,b]})
    sentinel = object()
    if next(iterator,sentinel) is not sentinel:
        raise ValueError('Extra pair ledger row')
    # Genetic candidate edges can join formerly separate official components.
    # Concern exclusions apply to their FINAL component, including excluded
    # bridge vertices, not only the initial pedigree graph.
    concerned_roots={find(name) for name in concern_excluded}
    already_concerned={row['sample'] for row in exclusions if row['reason']=='documented-pedigree-concern-component'}
    for name in ids:
        if find(name) in concerned_roots:
            retained.discard(name)
            if name not in already_concerned:
                exclusions.append({'sample':name,'reason':'documented-pedigree-concern-component'})
    deadline()
    receipt=finalize(processed)
    deadline()
    if type(receipt) is not dict or receipt.get('complete') is not True or type(receipt.get('durableCount')) is not int or receipt['durableCount']!=processed:
        raise ValueError('Missing complete durable census receipt')
    components = {}
    for name in ids:
        components.setdefault(find(name),[]).append(name)
    deadline()
    return {'processedPairs':processed,'unknownPairs':unknown,'retained':sorted(retained),
            'exclusions':exclusions,'allSourceComponents':list(components.values()),
            'durableReceipt':receipt,
            'fitApproved':False,'screenEstimatorComputedHere':False}
