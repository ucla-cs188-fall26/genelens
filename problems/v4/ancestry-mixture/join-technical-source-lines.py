"""Pinned technical correspondence; no data I/O, worker imports or graph mutation.

The optional resource seam reads only fixed-sibling accounting source.
"""
import hashlib
import json
import re
import importlib.util
from pathlib import Path
import sys

ACTUAL_AUTHORITY = None
INPUT_LIMIT = 17 * 1024 * 1024
OUTPUT_LIMIT = 4 * 1024 * 1024
FAILURE_RESERVE = 16384
LINK_LIMIT = 100000


def _codec(value):
    if value is None: return None
    path = Path(__file__).resolve().with_name('standard-json-resource-v2.py')
    name = '_biolens_standard_json_resource_v2'
    module = sys.modules.get(name)
    if module is None:
        spec = importlib.util.spec_from_file_location(name, path)
        module = importlib.util.module_from_spec(spec)
        sys.modules[name] = module
        try: exec(compile(spec.loader.get_source(name), str(path), 'exec'), module.__dict__)
        except Exception:
            sys.modules.pop(name, None)
            raise
    if Path(module.__file__).resolve() != path or type(value) is not module.ResourceCodec or type(value.budget) is not module.LogicalBufferBudget:
        raise ValueError('Canonical fixed-sibling resource codec required')
    module._budget(value.budget)
    return value


def bounded_json(raw, limit=INPUT_LIMIT, resource_codec=None):
    try:
        if resource_codec: resource_codec.precharge_decode(raw, min(limit, 8*1024*1024))
        if not isinstance(raw, bytes) or len(raw) > limit:
            raise ValueError('Input byte limit/type')
        # Bound nesting before the JSON decoder allocates its recursive structure.
        depth = 0
        quoted = escaped = False
        for byte in raw:
            if quoted:
                if escaped:
                    escaped = False
                elif byte == 92:
                    escaped = True
                elif byte == 34:
                    quoted = False
            elif byte == 34:
                quoted = True
            elif byte in (91, 123):
                depth += 1
                if depth > 64:
                    raise ValueError('JSON depth limit')
            elif byte in (93, 125):
                depth -= 1
        def pairs(items):
            result = {}
            for key, value in items:
                if key in result:
                    raise ValueError('Duplicate JSON key')
                result[key] = value
            return result
        hooks = {'parse_int': resource_codec.parse_int, 'parse_float': resource_codec.parse_float} if resource_codec else {}
        return json.loads(raw.decode('utf-8'), object_pairs_hook=pairs,
                          parse_constant=lambda value: (_ for _ in ()).throw(ValueError('Nonfinite JSON')), **hooks)
    except Exception:
        if resource_codec: resource_codec.fail()
        raise

def encode(value, resource_codec=None):
    try:
        size = resource_codec.precharge_json(value) if resource_codec else None
        raw = json.dumps(value, ensure_ascii=True, separators=(',', ':'), allow_nan=False, sort_keys=True).encode('ascii')
        if size is not None and len(raw) != size: raise ValueError('JSON size walk mismatch')
        return raw
    except Exception:
        if resource_codec: resource_codec.fail()
        raise

def utf8(value, resource_codec=None):
    if resource_codec: resource_codec.precharge_utf8(value, 16384)
    return value.encode('utf-8')


def joined(values, resource_codec=None):
    if resource_codec: resource_codec.precharge_join(values, '\t', 16384)
    return '\t'.join(values)


def stripped(value, resource_codec=None):
    if resource_codec: resource_codec.precharge_strip(value)
    return value.strip()


def sha(raw, resource_codec=None):
    if resource_codec: resource_codec.reserve_ascii(64)
    return hashlib.sha256(raw).hexdigest()


def source_ordinal(pointer, resource_codec=None):
    if resource_codec:
        # rsplit can copy both pieces; reserve their combined logical bytes.
        resource_codec.precharge_utf8(pointer, 8*1024*1024)
    token = pointer.rsplit('/', 1)[1]
    return resource_codec.parse_int(token) if resource_codec else int(token)


def validate_authority(value, *, resource_codec=None):
    codec = _codec(resource_codec)
    try:
        return _validate_authority(value, codec)
    except Exception:
        if codec: codec.fail()
        raise


def _validate_authority(value, resource_codec):
    if not isinstance(value, dict) or value.get('evidenceMode') not in ('SIMULATED', 'ROOT_REVIEWED_METADATA'):
        raise ValueError('Explicit reviewed authority required')
    allowed = {'evidenceMode', 'fieldPairs', 'inspection', 'targets', 'reviewedInspection'}
    if set(value) - allowed:
        raise ValueError('Unknown authority field')
    # Walk before encoding: no huge copied authority strings/containers.
    nodes = encoded = 0
    active = set()
    def charge(size):
        nonlocal nodes, encoded
        nodes += 1
        encoded += size
        if nodes > 4096 or encoded > 16384:
            raise ValueError('Authority total node/encoded byte budget')
    def visit(item, depth=0):
        if depth > 8:
            raise ValueError('Authority depth')
        if isinstance(item, str):
            if len(item) > 4096:
                raise ValueError('Authority string bound')
            charge(len(encode(item, resource_codec)))
        elif isinstance(item, dict):
            if len(item) > 64 or any(not isinstance(key, str) or len(key) > 128 for key in item):
                raise ValueError('Authority object bound')
            if id(item) in active: raise ValueError('Authority cycle')
            charge(2 + max(0, len(item)-1) + len(item))
            active.add(id(item))
            try:
                for key, child in item.items():
                    visit(key, depth+1)
                    visit(child, depth+1)
            finally: active.remove(id(item))
        elif isinstance(item, list):
            if len(item) > 64: raise ValueError('Authority list bound')
            if id(item) in active: raise ValueError('Authority cycle')
            charge(2 + max(0, len(item)-1))
            active.add(id(item))
            try:
                for child in item: visit(child, depth+1)
            finally: active.remove(id(item))
        elif item is not None and type(item) not in (int, bool):
            raise ValueError('Authority value type')
        else:
            if type(item) is int and abs(item) > 17*1024*1024:
                raise ValueError('Authority integer bound')
            charge(len(encode(item, resource_codec)))
    visit(value)
    if len(encode(value, resource_codec)) > 16384:
        raise ValueError('Authority byte bound')
    for name in ('inspection', 'targets'):
        pin = value.get(name)
        if not isinstance(pin, dict) or set(pin) != {'bytes', 'sha256'} or type(pin['bytes']) is not int or pin['bytes'] < 0 or not isinstance(pin['sha256'], str) or not re.fullmatch('[0-9a-f]{64}', pin['sha256']):
            raise ValueError('Strict byte pin schema')


def join_technical_source_lines(inspection_raw, targets_raw, authority=ACTUAL_AUTHORITY, *, resource_codec=None):
    codec = _codec(resource_codec)
    try:
        if codec and len(targets_raw) > 4*1024*1024: raise ValueError('NEW projection byte ceiling <=4MiB')
        return _join_technical_source_lines(inspection_raw, targets_raw, authority, resource_codec=codec)
    except Exception:
        if codec: codec.fail()
        raise


def _join_technical_source_lines(inspection_raw, targets_raw, authority, *, resource_codec):
    """Return a bounded sidecar from exact-pinned bytes, not approved identity edges.

    targets is a standalone reviewed projection, NOT a graph accepted implicitly.
    Each target retains a namespace, source pointer, physical line and literal
    fields. Production projection/graph decoding requires separate authority.
    """
    validate_authority(authority, resource_codec=resource_codec)
    pairs = authority.get('fieldPairs')
    if not isinstance(pairs, list) or not 0 <= len(pairs) <= 8:
        raise ValueError('Field pair limit')
    if not isinstance(inspection_raw, bytes) or not isinstance(targets_raw, bytes) or len(inspection_raw) > 4 * 1024 * 1024 or len(targets_raw) > 8 * 1024 * 1024 or len(inspection_raw) + len(targets_raw) > INPUT_LIMIT:
        raise ValueError('Aggregate input reservation')
    for name, raw in [('inspection', inspection_raw), ('targets', targets_raw)]:
        pin = authority.get(name)
        if not isinstance(pin, dict) or pin.get('bytes') != len(raw) or pin.get('sha256') != sha(raw, resource_codec):
            raise ValueError('Exact source pin mismatch')
    inspection = bounded_json(inspection_raw, resource_codec=resource_codec)
    targets = bounded_json(targets_raw, resource_codec=resource_codec)
    if authority['evidenceMode'] == 'ROOT_REVIEWED_METADATA':
        expected = authority.get('reviewedInspection')
        if not isinstance(expected, dict) or set(expected) != {'input', 'sourcePins', 'source', 'header', 'preamble', 'rowCount', 'groupCount'}:
            raise ValueError('Exact reviewed inspection contract required')
        source = expected['source']
        if not isinstance(source, dict) or not isinstance(source.get('commit'), str) or not isinstance(source.get('sha256'), str):
            raise ValueError('Reviewed source pin type')
        if not isinstance(source, dict) or set(source) != {'evidenceMode', 'repository', 'path', 'commit', 'sha256', 'byteLength', 'url'} or source['evidenceMode'] != 'ROOT_REVIEWED_METADATA' or source['repository'] != 'igsr/1000Genomes_data_indexes' or source['path'] != 'data_collections/simons_diversity_data/simons_diversity_wgs.sequence.index' or not re.fullmatch('[0-9a-f]{40}', source.get('commit', '')) or not re.fullmatch('[0-9a-f]{64}', source.get('sha256', '')) or type(source['byteLength']) is not int or not 0 <= source['byteLength'] <= 1024*1024 or source['url'] != 'https://raw.githubusercontent.com/'+source['repository']+'/'+source['commit']+'/'+source['path']:
            raise ValueError('Reviewed raw source identity')
        input_pin = expected['input']
        if not isinstance(input_pin, dict) or set(input_pin) != {'path', 'bytes', 'sha256'} or not isinstance(input_pin['path'], str) or input_pin['bytes'] != source['byteLength'] or input_pin['sha256'] != source['sha256']:
            raise ValueError('Raw input identity disagreement')
        pins = expected['sourcePins']
        if not isinstance(pins, list) or len(pins) != 3 or {pin.get('role') for pin in pins if isinstance(pin, dict)} != {'inspector', 'entry', 'authority'}:
            raise ValueError('Exact inspector source roles')
        for pin in pins:
            if not isinstance(pin, dict) or set(pin) != {'role', 'path', 'bytes', 'sha256'} or not isinstance(pin['path'], str) or type(pin['bytes']) is not int or not 0 <= pin['bytes'] <= 65536 or not isinstance(pin['sha256'], str) or not re.fullmatch('[0-9a-f]{64}', pin['sha256']):
                raise ValueError('Inspector source pin schema')
        if not isinstance(inspection, dict) or set(inspection) != {'status', 'input', 'sourcePins', 'limitations', 'result'} or inspection['status'] != 'INSPECTED_TECHNICAL_METADATA_ONLY' or inspection['input'] != expected['input'] or inspection['sourcePins'] != expected['sourcePins']:
            raise ValueError('Inspection wrapper/source pins mismatch')
        inspection = inspection['result']
        if not isinstance(inspection, dict) or inspection.get('source') != expected['source'] or inspection.get('header') != expected['header'] or len(expected['header']) != 21 or inspection.get('tableLayout', {}).get('preamble') != expected['preamble'] or len(expected['preamble']) != 22 or type(expected['rowCount']) is not int or type(expected['groupCount']) is not int or len(inspection.get('rows', [])) != expected['rowCount'] or len(inspection.get('technicalGroups', [])) != expected['groupCount']:
            raise ValueError('Reviewed source/header/count/preamble mismatch')
        claims = inspection.get('claims')
        if not isinstance(claims, dict) or set(claims) != {'donorIdentity', 'independence', 'identicalReads', 'eligibility', 'permission', 'candidateFiltering', 'genotypes', 'modelFit'} or any(value is not False for value in claims.values()):
            raise ValueError('Unauthorized inspection claim')
    rows, header = inspection.get('rows'), inspection.get('header')
    if inspection.get('kind') != 'technical-metadata-only' or not isinstance(rows, list) or len(rows) > 5000 or not isinstance(header, list) or not 1 <= len(header) <= 64 or any(not isinstance(field, str) or not field for field in header) or len(set(header)) != len(header):
        raise ValueError('Inspection schema/row/column limit')
    required = ['SAMPLE_ID', 'SAMPLE_NAME', 'EXPERIMENT_ID', 'LIBRARY_NAME', 'RUN_ID']
    if any(field not in header for field in required):
        raise ValueError('Required technical fields')
    layout = inspection.get('tableLayout')
    first_line = 2
    if layout is not None:
        if not isinstance(layout, dict) or layout.get('format') != 'igsr-sequence-index-preamble-v1' or type(layout.get('headerLine')) is not int or layout.get('headerLine') != 23 or header[0] != '#ENA_FILE_PATH' or len(layout.get('preamble', [])) != 22:
            raise ValueError('Reviewed layout required')
        for number, line in enumerate(layout['preamble'], 1):
            if not isinstance(line, dict) or type(line.get('sourceLine')) is not int or line.get('sourceLine') != number or not isinstance(line.get('rawLine'), str) or not line['rawLine'].startswith('##') or len(utf8(line['rawLine'], resource_codec)) > 16384:
                raise ValueError('Preamble provenance')
        first_line = 24
    row_lines = {}
    for index, row in enumerate(rows):
        if not isinstance(row, dict) or type(row.get('sourceLine')) is not int or row.get('sourceLine') != first_line + index:
            raise ValueError('Exact contiguous original line provenance')
        values = row.get('values')
        if not isinstance(values, list) or len(values) != len(header) or any(not isinstance(value, str) for value in values) or row.get('fields') != dict(zip(header, values)) or len(utf8(joined(values, resource_codec), resource_codec)) > 16384:
            raise ValueError('Literal fields/values mismatch')
        if any(not row['fields'][field] or row['fields'][field] != stripped(row['fields'][field], resource_codec) for field in required):
            raise ValueError('Unresolved required field')
        row_lines[row['sourceLine']] = row
    groups = inspection.get('technicalGroups')
    if not isinstance(groups, list) or len(groups) > len(rows):
        raise ValueError('Technical group schema')
    seen = set()
    group_keys = set()
    for group in groups:
        if not isinstance(group, dict):
            raise ValueError('Group record')
        key = tuple(group.get(field) for field in ['sampleId', 'sampleName', 'experimentId', 'libraryName'])
        if any(not isinstance(value, str) for value in key) or key in group_keys:
            raise ValueError('Duplicate/invalid technical group')
        group_keys.add(key)
        lines = group.get('sourceLines')
        if not isinstance(lines, list) or not lines or len(lines) > len(rows):
            raise ValueError('Group line bounds')
        runs = []
        for line in lines:
            if not isinstance(line, int) or isinstance(line, bool) or line not in row_lines or line in seen:
                raise ValueError('Duplicate/foreign group line')
            seen.add(line)
            fields = row_lines[line]['fields']
            if tuple(fields[field] for field in required[:4]) != key:
                raise ValueError('Group fields disagree')
            if fields['RUN_ID'] not in runs:
                runs.append(fields['RUN_ID'])
        if group.get('runs') != runs:
            raise ValueError('Group runs disagree')
    if seen != set(row_lines):
        raise ValueError('Group membership incomplete')
    records = targets.get('records')
    if targets.get('kind') != 'technical-target-projection' or not isinstance(records, list) or len(records) > 20000:
        raise ValueError('Target projection bounds')
    typed = targets.get('schema') == 'biolens-technical-target-projection/1'
    namespaces = ('vcf-source', 'sample-metadata', 'base-panel', 'sgdp-original', 'public-anchor-representation')
    lineage = None
    if 'schema' in targets and not typed:
        raise ValueError('Unknown projection schema')
    if typed:
        if set(targets) != {'kind', 'schema', 'graphPin', 'authoritySha256', 'records', 'counts', 'claims'}:
            raise ValueError('Typed projection keys')
        pin = targets['graphPin']
        if not isinstance(pin, dict) or set(pin) != {'bytes', 'sha256'} or type(pin['bytes']) is not int or not 0 <= pin['bytes'] <= 8*1024*1024 or not isinstance(pin['sha256'], str) or not re.fullmatch('[a-f0-9]{64}', pin['sha256']) or not isinstance(targets['authoritySha256'], str) or not re.fullmatch('[a-f0-9]{64}', targets['authoritySha256']):
            raise ValueError('Projection lineage pins')
        if not isinstance(targets['counts'], dict) or set(targets['counts']) != set(namespaces) or any(type(n) is not int or not 0 <= n <= 20000 for n in targets['counts'].values()) or sum(targets['counts'].values()) != len(records):
            raise ValueError('Projection complete census')
        claims = targets['claims']
        if not isinstance(claims, dict) or set(claims) != {'donorIdentity', 'independence', 'eligibility', 'permission', 'candidateFiltering', 'graphMutation'} or any(value is not False for value in claims.values()):
            raise ValueError('Projection scientific claims')
        lineage = {'schema': targets['schema'], 'graphPin': dict(pin), 'authoritySha256': targets['authoritySha256'], 'counts': dict(targets['counts'])}
    elif set(targets) != {'kind', 'records'}:
        raise ValueError('Legacy projection must not mix typed tags')
    keys = set()
    actual_counts = dict.fromkeys(namespaces, 0)
    for record in records:
        if not isinstance(record, dict) or not isinstance(record.get('namespace'), str) or not record['namespace'] or not isinstance(record.get('sourcePointer'), str) or not record['sourcePointer'] or not isinstance(record.get('fields'), dict) or len(record['fields']) > 64 or any(not isinstance(k, str) or not isinstance(v, str) or len(utf8(v, resource_codec)) > 16384 for k, v in record['fields'].items()):
            raise ValueError('Target literal provenance')
        common = {'namespace', 'sourcePointer', 'sourceLine', 'fields'}
        if typed:
            namespace = record['namespace']
            forms = {
                'vcf-source': ('sourceColumn', 'vcf-header-zero-based-column-not-physical-line', r'/sourceInventories/inventory/[0-9]+'),
                'base-panel': ('rowOrdinal', 'retained-row-order-not-physical-line', r'/sourceInventories/basePanelRows/[0-9]+'),
                'public-anchor-representation': ('referencedSgdpLine', 'representation-reference-to-sgdp-not-anchor-file-line', r'/sourceInventories/sgdpRepresentationEdges/[0-9]+'),
                'sample-metadata': (None, 'recorded-metadata-physical-line', r'/sourceInventories/(?:inventory/[0-9]+/metadata|metadataOnlyRows/[0-9]+)'),
                'sgdp-original': (None, 'sgdp-source-row-order-header-line-one', r'/sourceInventories/opaqueSgdpMetadataRows/[0-9]+'),
            }
            if namespace not in forms: raise ValueError('Unknown target namespace')
            locator, provenance, pattern = forms[namespace]
            expected_keys = common | {'provenance'} | ({locator} if locator else set())
            if set(record) != expected_keys or record['provenance'] != provenance or not re.fullmatch(pattern, record['sourcePointer']):
                raise ValueError('Typed provenance form')
            if locator:
                if record['sourceLine'] is not None or type(record[locator]) is not int or record[locator] < (9 if locator == 'sourceColumn' else 1):
                    raise ValueError('Nonphysical locator must remain explicit')
                ordinal = source_ordinal(record['sourcePointer'], resource_codec)
                if locator in ('sourceColumn', 'rowOrdinal') and record[locator] != ordinal + (9 if locator == 'sourceColumn' else 1):
                    raise ValueError('Column/ordinal pointer mismatch')
            elif type(record['sourceLine']) is not int or record['sourceLine'] < 1:
                raise ValueError('Physical locator type')
            if namespace == 'sgdp-original' and record['sourceLine'] != source_ordinal(record['sourcePointer'], resource_codec)+2:
                raise ValueError('SGDP physical line mismatch')
            actual_counts[namespace] += 1
        elif set(record) != common or type(record.get('sourceLine')) is not int or record['sourceLine'] < 1:
            raise ValueError('Legacy positive physical line required')
        key = record['sourcePointer'] if typed else (record['namespace'], record['sourcePointer'], record['sourceLine'])
        if key in keys:
            raise ValueError('Duplicate target provenance')
        keys.add(key)
    if typed and actual_counts != targets['counts']:
        raise ValueError('Per-namespace census mismatch')
    result = {'schema': 'biolens-technical-source-line-sidecar/1', 'kind': 'proposed-technical-correspondence-only', 'comparisonStatus': 'NO_REVIEWED_FIELD_PAIRS' if not pairs else 'PROPOSED_TECHNICAL_COMPARISONS', 'inspectedRowCount': len(rows), 'targetRecordCount': len(records), 'pairCount': len(pairs), 'authoritySha256': sha(encode(authority, resource_codec), resource_codec), 'provenance': 'PINNED_RECEIPT_ONLY_NOT_RAW_ROW_REVALIDATION', 'sourcePins': {name: dict(authority[name]) for name in ['inspection', 'targets']}, 'rows': [], 'claims': {key: False for key in ['donorIdentity', 'independence', 'eligibility', 'permission', 'candidateFiltering', 'genotypes', 'modelFit', 'sealApproved', 'graphMutation']}}
    if typed: result['targetProjectionLineage'] = lineage
    # Charge every encoded row before retaining it. No giant cross-product list.
    used = len(encode(result, resource_codec))
    links = 0
    pair_keys = set()
    for pair in pairs:
        if not isinstance(pair, dict) or set(pair) != {'inspectionField', 'targetNamespace', 'targetField'} or any(not isinstance(value, str) or not value for value in pair.values()) or pair['inspectionField'] not in header:
            raise ValueError('Explicit namespace field pair required')
        pair_key = tuple(pair[field] for field in ['inspectionField', 'targetNamespace', 'targetField'])
        if pair_key in pair_keys:
            raise ValueError('Duplicate field pair')
        pair_keys.add(pair_key)
        index = {}
        for record in records:
            value = record['fields'].get(pair['targetField'])
            if record['namespace'] == pair['targetNamespace'] and value:
                index.setdefault(value, []).append(record)
        for row in rows:
            value = row['fields'][pair['inspectionField']]
            matches = index.get(value, [])
            if links + len(matches) > LINK_LIMIT:
                raise ValueError('Candidate link limit; no truncation')
            item = {'sourceLine': row['sourceLine'], 'fieldPair': dict(pair), 'literal': value, 'status': 'unmatched' if not matches else 'unique-literal-candidate' if len(matches) == 1 else 'ambiguous-many', 'targets': []}
            cost = len(encode(item, resource_codec)) + 1
            if used + cost > OUTPUT_LIMIT - FAILURE_RESERVE:
                raise ValueError('Output reservation')
            used += cost
            for match in matches:
                pointer = {key: match[key] for key in ['namespace', 'sourcePointer', 'sourceLine']}
                if typed:
                    for key in ('provenance', 'sourceColumn', 'rowOrdinal', 'referencedSgdpLine'):
                        if key in match: pointer[key] = match[key]
                pointer.update(field=pair['targetField'], literal=value)
                cost = len(encode(pointer, resource_codec)) + 1
                if used + cost > OUTPUT_LIMIT - FAILURE_RESERVE:
                    raise ValueError('Output reservation')
                used += cost
                item['targets'].append(pointer)
            links += len(matches)
            result['rows'].append(item)
    result['candidateLinks'] = links
    if len(encode(result, resource_codec)) > OUTPUT_LIMIT - FAILURE_RESERVE:
        raise ValueError('Final output limit')
    return result
