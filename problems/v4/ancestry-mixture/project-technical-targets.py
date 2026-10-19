"""Pure exact-pinned graph projection. No I/O, imports of workers or joins."""
import hashlib
import json
import re

ACTUAL_AUTHORITY = None
INPUT_LIMIT = 8*1024*1024
OUTPUT_LIMIT = 8*1024*1024
RESERVE = 16384
NAMESPACES = ('vcf-source', 'sample-metadata', 'base-panel', 'sgdp-original', 'public-anchor-representation')


def encode(value):
    return json.dumps(value, ensure_ascii=True, allow_nan=False, sort_keys=True, separators=(',', ':')).encode('ascii')


def decode(raw):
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
    return json.loads(raw.decode('utf-8'), object_pairs_hook=pairs, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Nonfinite JSON')))


def project_technical_targets(raw, authority=ACTUAL_AUTHORITY, *, output_limit=OUTPUT_LIMIT):
    if type(output_limit) is not int or not RESERVE < output_limit <= OUTPUT_LIMIT:
        raise ValueError('Lower-only output ceiling above diagnostic reserve required')
    if not isinstance(authority, dict) or set(authority) != {'evidenceMode', 'graph', 'counts'} or authority['evidenceMode'] not in ('SIMULATED', 'ROOT_REVIEWED_METADATA'):
        raise ValueError('Explicit projection authority required')
    pin, counts = authority['graph'], authority['counts']
    if not isinstance(pin, dict) or set(pin) != {'bytes', 'sha256'} or type(pin['bytes']) is not int or not 0 <= pin['bytes'] <= INPUT_LIMIT or not isinstance(pin['sha256'], str) or not re.fullmatch('[a-f0-9]{64}', pin['sha256']):
        raise ValueError('Exact graph pin schema')
    if not isinstance(counts, dict) or set(counts) != set(NAMESPACES) or any(type(n) is not int or not 0 <= n <= 20000 for n in counts.values()) or sum(counts.values()) > 20000:
        raise ValueError('Explicit all-record census required')
    if not isinstance(raw, bytes) or len(raw) > INPUT_LIMIT or len(raw) != pin['bytes'] or hashlib.sha256(raw).hexdigest() != pin['sha256']:
        raise ValueError('Graph bytes/pin mismatch')
    graph = decode(raw)
    if not isinstance(graph, dict) or graph.get('schema') != 'biolens-identifier-evidence-graph/2' or graph.get('technicalFieldAuthority') != {} or any(graph.get(key) is not False for key in ('canonicalDonorsChosen', 'relatednessClosureProved', 'sealApproved', 'fitApproved')):
        raise ValueError('Graph schema or scientific claims')
    inventories = graph.get('sourceInventories')
    keys = ('inventory', 'metadataOnlyRows', 'basePanelRows', 'opaqueSgdpMetadataRows', 'sgdpRepresentationEdges')
    if not isinstance(inventories, dict) or any(not isinstance(inventories.get(key), list) or len(inventories[key]) > 20000 for key in keys):
        raise ValueError('Complete source inventories required')
    output = {'kind': 'technical-target-projection', 'schema': 'biolens-technical-target-projection/1', 'graphPin': dict(pin), 'authoritySha256': hashlib.sha256(encode(authority)).hexdigest(), 'records': [], 'counts': {}, 'claims': {key: False for key in ('donorIdentity', 'independence', 'eligibility', 'permission', 'candidateFiltering', 'graphMutation')}}
    used = len(encode(output))
    actual = dict.fromkeys(NAMESPACES, 0)
    vcf_ids, metadata_ids, metadata_lines, base_ids, anchor_ids = set(), set(), set(), set(), set()
    def unique(seen, value, label):
        if value in seen: raise ValueError('Duplicate '+label)
        seen.add(value)
    def literal(value):
        if not isinstance(value, str) or not value or len(value.encode('utf-8')) > 16384:
            raise ValueError('Literal identifier bound')
        return value
    def line(value):
        if type(value) is not int or value < 1: raise ValueError('Physical source line')
        return value
    def append(namespace, pointer, fields, **provenance):
        nonlocal used
        if len(output['records']) >= 20000: raise ValueError('Projection record cap')
        if any(not isinstance(k, str) or len(k) > 256 or not isinstance(v, str) or len(v.encode('utf-8')) > 16384 for k, v in fields.items()) or len(fields) > 64:
            raise ValueError('Literal field bounds')
        record = {'namespace': namespace, 'sourcePointer': '/sourceInventories/'+pointer, 'fields': fields, **provenance}
        cost = len(encode(record))+1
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
        append('vcf-source', 'inventory/'+str(index), {'sourceSampleId': identity}, sourceLine=None, sourceColumn=row['vcfColumn'], provenance='vcf-header-zero-based-column-not-physical-line')
        if row.get('metadata') is not None:
            if not isinstance(row['metadata'], dict) or row['metadata'].get('sourceSampleId') != row['sourceSampleId']: raise ValueError('Metadata concordance')
            metadata(row['metadata'], 'inventory/'+str(index)+'/metadata')
    for index, row in enumerate(inventories['metadataOnlyRows']): metadata(row, 'metadataOnlyRows/'+str(index))
    for index, row in enumerate(inventories['basePanelRows']):
        if not isinstance(row, dict) or not isinstance(row.get('originalFields'), list) or not row['originalFields'] or row['originalFields'][0] != row.get('sourceSampleId') or len(row['originalFields']) > 64:
            raise ValueError('Original panel row')
        literal(row['sourceSampleId'])
        unique(base_ids, row['sourceSampleId'], 'base source ID')
        append('base-panel', 'basePanelRows/'+str(index), {str(i): value for i, value in enumerate(row['originalFields'])}, sourceLine=None, rowOrdinal=index+1, provenance='retained-row-order-not-physical-line')
    sgdp = {}
    for index, row in enumerate(inventories['opaqueSgdpMetadataRows']):
        if not isinstance(row, dict): raise ValueError('SGDP record')
        identity = literal(row.get('SGDP_ID'))
        if identity in sgdp: raise ValueError('Duplicate SGDP source identity')
        sgdp[identity] = index+2
        # Whole string-valued cells retained, including opaque aliases/categories.
        # No field becomes matching authority merely by being present here.
        append('sgdp-original', 'opaqueSgdpMetadataRows/'+str(index), dict(row), sourceLine=index+2, provenance='sgdp-source-row-order-header-line-one')
    for index, row in enumerate(inventories['sgdpRepresentationEdges']):
        if not isinstance(row, dict) or row.get('kind') != 'explicit-anchor-representation-only' or row.get('metadataId') not in sgdp or type(row.get('sgdpLine')) is not int or row['sgdpLine'] != sgdp[row['metadataId']]:
            raise ValueError('Anchor SGDP source reference')
        anchor_id = literal(row.get('anchorId'))
        unique(anchor_ids, anchor_id, 'anchor source ID')
        append('public-anchor-representation', 'sgdpRepresentationEdges/'+str(index), {'anchorId': anchor_id, 'metadataId': literal(row.get('metadataId'))}, sourceLine=None, referencedSgdpLine=row['sgdpLine'], provenance='representation-reference-to-sgdp-not-anchor-file-line')
    if actual != counts: raise ValueError('Complete per-namespace census mismatch')
    output['counts'] = actual
    if len(encode(output)) > output_limit-RESERVE: raise ValueError('Final output cap')
    return output
