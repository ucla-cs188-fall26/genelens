"""Exact-pinned graph projection; no data I/O, worker imports or joins.

The optional resource seam reads only fixed-sibling accounting source.
"""
import hashlib
import json
import re
import importlib.util
from pathlib import Path
import sys

ACTUAL_AUTHORITY = None
INPUT_LIMIT = 8*1024*1024
OUTPUT_LIMIT = 8*1024*1024
RESERVE = 16384
NAMESPACES = ('vcf-source', 'sample-metadata', 'base-panel', 'sgdp-original', 'public-anchor-representation')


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


def encode(value, resource_codec=None):
    try:
        size = resource_codec.precharge_json(value) if resource_codec else None
        raw = json.dumps(value, ensure_ascii=True, allow_nan=False, sort_keys=True, separators=(',', ':')).encode('ascii')
        if size is not None and len(raw) != size: raise ValueError('JSON size walk mismatch')
        return raw
    except Exception:
        if resource_codec: resource_codec.fail()
        raise

def utf8(value, resource_codec=None):
    if resource_codec: resource_codec.precharge_utf8(value, 16384)
    return value.encode('utf-8')


def sha(raw, resource_codec=None):
    if resource_codec: resource_codec.reserve_ascii(64)
    return hashlib.sha256(raw).hexdigest()


def ordinal(value, resource_codec=None):
    # All callers are structurally bounded nonnegative source ordinals.
    if resource_codec: resource_codec.reserve_ascii(32)
    return str(value)


def pointer(parts, resource_codec=None):
    if resource_codec: resource_codec.precharge_join(parts, '', 16384)
    return ''.join(parts)


def decode(raw, resource_codec=None):
    try:
        if resource_codec: resource_codec.precharge_decode(raw, INPUT_LIMIT)
        quoted = escaped = False
        depth = 0
        for byte in raw:
            if quoted:
                if escaped: escaped = False
                elif byte == 92: escaped = True
                elif byte == 34: quoted = False
            elif byte == 34: quoted = True
            elif byte in (91, 123):
                depth += 1
                if depth > 64: raise ValueError('JSON depth')
            elif byte in (93, 125): depth -= 1
        def pairs(items):
            result = {}
            for key, value in items:
                if key in result: raise ValueError('Duplicate JSON key')
                result[key] = value
            return result
        hooks = {'parse_int': resource_codec.parse_int, 'parse_float': resource_codec.parse_float} if resource_codec else {}
        return json.loads(raw.decode('utf-8'), object_pairs_hook=pairs, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Nonfinite JSON')), **hooks)
    except Exception:
        if resource_codec: resource_codec.fail()
        raise

def project_technical_targets(raw, authority=ACTUAL_AUTHORITY, *, output_limit=OUTPUT_LIMIT, resource_codec=None):
    codec = _codec(resource_codec)
    try:
        if codec and output_limit > 4*1024*1024: raise ValueError('Explicit NEW projection ceiling <=4MiB required')
        return _project_technical_targets(raw, authority, output_limit=output_limit, resource_codec=codec)
    except Exception:
        if codec: codec.fail()
        raise


def _project_technical_targets(raw, authority, *, output_limit, resource_codec):
    if type(output_limit) is not int or not RESERVE < output_limit <= OUTPUT_LIMIT:
        raise ValueError('Lower-only output ceiling above diagnostic reserve required')
    if not isinstance(authority, dict) or set(authority) != {'evidenceMode', 'graph', 'counts'} or authority['evidenceMode'] not in ('SIMULATED', 'ROOT_REVIEWED_METADATA'):
        raise ValueError('Explicit projection authority required')
    pin, counts = authority['graph'], authority['counts']
    if not isinstance(pin, dict) or set(pin) != {'bytes', 'sha256'} or type(pin['bytes']) is not int or not 0 <= pin['bytes'] <= INPUT_LIMIT or not isinstance(pin['sha256'], str) or not re.fullmatch('[a-f0-9]{64}', pin['sha256']):
        raise ValueError('Exact graph pin schema')
    if not isinstance(counts, dict) or set(counts) != set(NAMESPACES) or any(type(n) is not int or not 0 <= n <= 20000 for n in counts.values()) or sum(counts.values()) > 20000:
        raise ValueError('Explicit all-record census required')
    if not isinstance(raw, bytes) or len(raw) > INPUT_LIMIT or len(raw) != pin['bytes'] or sha(raw, resource_codec) != pin['sha256']:
        raise ValueError('Graph bytes/pin mismatch')
    graph = decode(raw, resource_codec)
    if not isinstance(graph, dict) or graph.get('schema') != 'biolens-identifier-evidence-graph/2' or graph.get('technicalFieldAuthority') != {} or any(graph.get(key) is not False for key in ('canonicalDonorsChosen', 'relatednessClosureProved', 'sealApproved', 'fitApproved')):
        raise ValueError('Graph schema or scientific claims')
    inventories = graph.get('sourceInventories')
    keys = ('inventory', 'metadataOnlyRows', 'basePanelRows', 'opaqueSgdpMetadataRows', 'sgdpRepresentationEdges')
    if not isinstance(inventories, dict) or any(not isinstance(inventories.get(key), list) or len(inventories[key]) > 20000 for key in keys):
        raise ValueError('Complete source inventories required')
    output = {'kind': 'technical-target-projection', 'schema': 'biolens-technical-target-projection/1', 'graphPin': dict(pin), 'authoritySha256': sha(encode(authority, resource_codec), resource_codec), 'records': [], 'counts': {}, 'claims': {key: False for key in ('donorIdentity', 'independence', 'eligibility', 'permission', 'candidateFiltering', 'graphMutation')}}
    used = len(encode(output, resource_codec))
    actual = dict.fromkeys(NAMESPACES, 0)
    vcf_ids, metadata_ids, metadata_lines, base_ids, anchor_ids = set(), set(), set(), set(), set()
    def unique(seen, value, label):
        if value in seen: raise ValueError('Duplicate '+label)
        seen.add(value)
    def literal(value):
        if not isinstance(value, str) or not value or len(utf8(value, resource_codec)) > 16384:
            raise ValueError('Literal identifier bound')
        return value
    def line(value):
        if type(value) is not int or value < 1: raise ValueError('Physical source line')
        return value
    def append(namespace, pointer, fields, **provenance):
        nonlocal used
        if len(output['records']) >= 20000: raise ValueError('Projection record cap')
        if any(not isinstance(k, str) or len(k) > 256 or not isinstance(v, str) or len(utf8(v, resource_codec)) > 16384 for k, v in fields.items()) or len(fields) > 64:
            raise ValueError('Literal field bounds')
        if resource_codec: resource_codec.precharge_join(['/sourceInventories/', pointer], '', 16384)
        record = {'namespace': namespace, 'sourcePointer': '/sourceInventories/'+pointer, 'fields': fields, **provenance}
        cost = len(encode(record, resource_codec))+1
        if used+cost > output_limit-RESERVE: raise ValueError('Projection output cap')
        used += cost
        output['records'].append(record)
        actual[namespace] += 1
    def metadata(row, pointer):
        if not isinstance(row, dict): raise ValueError('Metadata record')
        identity, physical = literal(row.get('sourceSampleId')), line(row.get('metadataLine'))
        unique(metadata_ids, identity, 'sample metadata source ID')
        unique(metadata_lines, physical, 'sample metadata physical line')
        append('sample-metadata', pointer, {'sourceSampleId': identity}, sourceLine=physical, provenance='recorded-metadata-physical-line')
    for index, row in enumerate(inventories['inventory']):
        if not isinstance(row, dict) or type(row.get('vcfColumn')) is not int or row['vcfColumn'] != index+9:
            raise ValueError('Original VCF column provenance')
        identity = literal(row.get('sourceSampleId'))
        unique(vcf_ids, identity, 'VCF source ID')
        append('vcf-source', pointer(['inventory/', ordinal(index, resource_codec)], resource_codec), {'sourceSampleId': identity}, sourceLine=None, sourceColumn=row['vcfColumn'], provenance='vcf-header-zero-based-column-not-physical-line')
        if row.get('metadata') is not None:
            if not isinstance(row['metadata'], dict) or row['metadata'].get('sourceSampleId') != row['sourceSampleId']: raise ValueError('Metadata concordance')
            metadata(row['metadata'], pointer(['inventory/', ordinal(index, resource_codec), '/metadata'], resource_codec))
    for index, row in enumerate(inventories['metadataOnlyRows']): metadata(row, pointer(['metadataOnlyRows/', ordinal(index, resource_codec)], resource_codec))
    for index, row in enumerate(inventories['basePanelRows']):
        if not isinstance(row, dict) or not isinstance(row.get('originalFields'), list) or not row['originalFields'] or row['originalFields'][0] != row.get('sourceSampleId') or len(row['originalFields']) > 64:
            raise ValueError('Original panel row')
        literal(row['sourceSampleId'])
        unique(base_ids, row['sourceSampleId'], 'base source ID')
        append('base-panel', pointer(['basePanelRows/', ordinal(index, resource_codec)], resource_codec), {ordinal(i, resource_codec): value for i, value in enumerate(row['originalFields'])}, sourceLine=None, rowOrdinal=index+1, provenance='retained-row-order-not-physical-line')
    sgdp = {}
    for index, row in enumerate(inventories['opaqueSgdpMetadataRows']):
        if not isinstance(row, dict): raise ValueError('SGDP record')
        identity = literal(row.get('SGDP_ID'))
        if identity in sgdp: raise ValueError('Duplicate SGDP source identity')
        sgdp[identity] = index+2
        # Whole string-valued cells retained, including opaque aliases/categories.
        # No field becomes matching authority merely by being present here.
        append('sgdp-original', pointer(['opaqueSgdpMetadataRows/', ordinal(index, resource_codec)], resource_codec), dict(row), sourceLine=index+2, provenance='sgdp-source-row-order-header-line-one')
    for index, row in enumerate(inventories['sgdpRepresentationEdges']):
        if not isinstance(row, dict) or row.get('kind') != 'explicit-anchor-representation-only' or row.get('metadataId') not in sgdp or type(row.get('sgdpLine')) is not int or row['sgdpLine'] != sgdp[row['metadataId']]:
            raise ValueError('Anchor SGDP source reference')
        anchor_id = literal(row.get('anchorId'))
        unique(anchor_ids, anchor_id, 'anchor source ID')
        append('public-anchor-representation', pointer(['sgdpRepresentationEdges/', ordinal(index, resource_codec)], resource_codec), {'anchorId': anchor_id, 'metadataId': literal(row.get('metadataId'))}, sourceLine=None, referencedSgdpLine=row['sgdpLine'], provenance='representation-reference-to-sgdp-not-anchor-file-line')
    if actual != counts: raise ValueError('Complete per-namespace census mismatch')
    output['counts'] = actual
    if len(encode(output, resource_codec)) > output_limit-RESERVE: raise ValueError('Final output cap')
    return output
