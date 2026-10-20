"""Pure capability orchestration. NOT a bootstrap, CLI, actual authority or GO.

Executing-byte/source-read proof and the owned supervisor remain external gates.
Schema3 explicitly observes directory inventory; schema2 does not. No local
source loader or actual metadata-entry authority is supplied here.
"""
import hashlib
import os
import re
import sys
from types import ModuleType

SCHEMA = 'biolens-technical-candidate-inner-authority/2'
INVENTORY_SCHEMA = 'biolens-technical-candidate-inner-authority/3'
PROFILE = 'candidate-standard-json-v2'
LIMIT = 4*1024*1024
AUTHORITY_LIMIT = 16384
ACTUAL_AUTHORITY = None
SOURCE_FILES = {
    'resource': 'standard-json-resource-v2.py',
    'accounting': 'standard-json-v2-entry-accounting.py',
    'reader': 'standard-json-v2-pinned-reader.py',
    'output': 'standard-json-v2-exclusive-output.py',
    'projector': 'project-technical-targets.py',
    'join': 'join-technical-source-lines.py',
    'inner': 'standard-json-v2-inner.py',
}
INVENTORY_SOURCE_FILES = {**SOURCE_FILES, 'bootstrap': 'standard-json-v2-bootstrap.py', 'inventory': 'standard-json-v2-graph-inventory.py'}
COUNTS = dict(zip(('vcf-source', 'sample-metadata', 'base-panel', 'sgdp-original', 'public-anchor-representation'), (4151, 4151, 2504, 344, 278)))
PAIRS = [dict(inspectionField='SAMPLE_NAME', targetNamespace=namespace, targetField=field)
         for namespace, field in zip(COUNTS, ('sourceSampleId', 'sourceSampleId', '0', 'SGDP_ID', 'anchorId'))]
DERIVATION = 'root-approved-validated-projection-pin/1'
ACTUAL_INPUTS = {
    'storedGraph': {'path': 'D:/BioLens-Verification-Archive/gnomad-source-id-evidence-graph-v2/evidence-graph.json.gz', 'pin': {'bytes': 694804, 'sha256': '948c03524abf9a844b62da69cedba7e7ef429ce5fea70ff3c8239936485a6db7'}},
    'decodedGraph': {'bytes': 7664562, 'sha256': '83debec1dab5d41d291743e307c430525a83728bcbe3f09b9ebe96b980d0dcec'},
    'completed': {'path': 'D:/BioLens-Verification-Archive/gnomad-source-id-evidence-graph-v2/completed.json', 'pin': {'bytes': 413, 'sha256': 'bdb2d69f93d5930356e2ffe509680b4688736ff1f1a54a50a18d329a19f3bfc5'}},
    'sentinel': {'path': 'D:/BioLens-Verification-Archive/gnomad-source-id-evidence-graph-v2/failure-or-incomplete.json', 'pin': {'bytes': 29, 'sha256': '7a4ec78ac2018be6186a802889c7bb79cda2e591c4532a70a7ac154ccdb85fe8'}},
    'inspection': {'path': 'D:/BioLens-Verification-Archive/technical-crosswalk-inspection-v1/inspection.json', 'pin': {'bytes': 1701532, 'sha256': '9be068019d8c03c77b34b6528a3658f4123c0585cd6424b92df471e58c8335a2'}},
}


def _keys(value, names, message):
    if type(value) is not dict or set(value) != set(names):
        raise ValueError(message)


def _pin(value):
    _keys(value, ('bytes', 'sha256'), 'Exact pin keys')
    if type(value['bytes']) is not int or not 0 <= value['bytes'] <= 8*1024*1024 or type(value['sha256']) is not str or not re.fullmatch('[a-f0-9]{64}', value['sha256']):
        raise ValueError('Exact bounded byte pin')


def _hash(raw, codec):
    codec.budget.reserve(64, secondary=True)
    return hashlib.sha256(raw).hexdigest()


def _check_bytes(raw, pin, codec):
    _pin(pin)
    if type(raw) is not bytes or len(raw) != pin['bytes'] or _hash(raw, codec) != pin['sha256']:
        raise ValueError('Exact immutable bytes/pin mismatch')

def _inventory_capability(module):
    expected=os.path.join(os.path.dirname(os.path.abspath(__file__)),INVENTORY_SOURCE_FILES['inventory'])
    if type(module) is not ModuleType or sys.modules.get('_biolens_standard_json_v2_graph_inventory') is not module or os.path.normcase(os.path.abspath(getattr(module,'__file__',''))) != os.path.normcase(expected):
        raise ValueError('Exact canonical inventory module capability required')


def _bundle(modules, codec, output):
    if type(modules) is not dict or set(modules) != set(SOURCE_FILES)-{'inner'}:
        raise ValueError('Exact preinstalled module bundle required')
    directory = os.path.dirname(os.path.abspath(__file__))
    for role, module in modules.items():
        expected = os.path.join(directory, SOURCE_FILES[role])
        if type(module) is not ModuleType or os.path.normcase(os.path.abspath(getattr(module, '__file__', ''))) != os.path.normcase(expected):
            raise ValueError('Fixed sibling module origin required')
    resource, accounting = modules['resource'], modules['accounting']
    if sys.modules.get('_biolens_standard_json_resource_v2') is not resource or sys.modules.get('_biolens_standard_json_v2_entry_accounting') is not accounting:
        raise ValueError('Canonical preinstalled cache identity required')
    if type(codec) is not resource.ResourceCodec or type(codec.budget) is not resource.LogicalBufferBudget or resource.PROFILE != PROFILE:
        raise ValueError('One exact canonical codec required')
    if type(codec.budget.limit) is not int or not 0 <= codec.budget.limit <= resource.TOTAL_LIMIT or type(codec.budget.secondary_limit) is not int or not 0 <= codec.budget.secondary_limit <= resource.SECONDARY_LIMIT:
        raise ValueError('Lower-only128/36 MiB current ledger ceilings')
    resource._budget(codec.budget)
    if type(output) is not modules['output'].ExclusiveOutput or output.codec is not codec or output.publication.codec is not codec or not output._ready:
        raise ValueError('Existing exclusive output on the same codec required')


def run_inner(*, authority_raw, projection_authority_raw, retained_sources, modules, codec, output, inventory_module=None):
    """Run only with externally prepared canonical capabilities.

    No source exec/read, path discovery, network, subprocess, fallback or default
    authority. Caller owns source bootstrap and constructs the exclusive leaf
    and precharged failure catalog BEFORE this invocation. Same-process trusted
    capabilities are not a malicious-caller sandbox or executing-byte proof.
    """
    _bundle(modules, codec, output)  # before using any adapter/failure capability
    stage = 'authority'
    try:
        if type(authority_raw) is not bytes or len(authority_raw) > AUTHORITY_LIMIT:
            raise ValueError('Bounded explicit NEW authority bytes required')
        projector, join = modules['projector'], modules['join']
        authority = projector.decode(authority_raw, codec)
        inventoried = type(authority) is dict and authority.get('schema') == INVENTORY_SCHEMA
        fields = ('schema', 'evidenceMode', 'inputs', 'sourcePins', 'projectionAuthority', 'derivationPolicy', 'joinAuthority', 'expected', 'projectionLimit', 'publicationLimit')
        _keys(authority, fields + (('inventoryAuthority',) if inventoried else ()), 'NEW inner authority schema')
        if authority['schema'] not in (SCHEMA, INVENTORY_SCHEMA) or authority['evidenceMode'] not in ('SIMULATED', 'ROOT_REVIEWED_METADATA') or authority['derivationPolicy'] != DERIVATION:
            raise ValueError('Explicit NEW derivation policy required')
        if inventoried:
            _inventory_capability(inventory_module)
            _keys(authority['inventoryAuthority'], ('evidenceMode','directory'), 'Explicit inventory authority')
            if authority['inventoryAuthority']['evidenceMode'] != authority['evidenceMode']:
                raise ValueError('Inventory evidence mode disagreement')
        elif inventory_module is not None:
            raise ValueError('Schema2 does not accept an inventory capability')
        for field in ('projectionLimit', 'publicationLimit'):
            if type(authority[field]) is not int or not 16384 < authority[field] <= LIMIT:
                raise ValueError('Lower-only four MiB ceiling')
        if output.publication.limit != authority['publicationLimit']:
            raise ValueError('Exclusive publication ceiling disagreement')
        _keys(authority['expected'], ('counts', 'rows', 'groups'), 'Expected census keys')
        expected = authority['expected']
        _keys(expected['counts'], COUNTS, 'All namespaces required')
        if any(type(n) is not int or n < 0 for n in expected['counts'].values()) or type(expected['rows']) is not int or not 0 <= expected['rows'] <= 5000 or type(expected['groups']) is not int or not 0 <= expected['groups'] <= expected['rows']:
            raise ValueError('Explicit bounded census')
        if authority['evidenceMode'] == 'ROOT_REVIEWED_METADATA' and expected != {'counts': COUNTS, 'rows': 780, 'groups': 279}:
            raise ValueError('Actual complete11428/780/279 scope required')
        template = authority['joinAuthority']
        required = {'evidenceMode', 'fieldPairs', 'inspection'} | ({'reviewedInspection'} if authority['evidenceMode'] == 'ROOT_REVIEWED_METADATA' else set())
        _keys(template, required, 'Derived authority template must not contain a targets pin')
        if template['evidenceMode'] != authority['evidenceMode'] or template['fieldPairs'] != PAIRS:
            raise ValueError('Exact five SAMPLE_NAME literal pairs required; SAMPLE_ID is not a synonym')
        _keys(authority['inputs'], ('storedGraph', 'decodedGraph', 'completed', 'sentinel', 'inspection'), 'Exact fixed input roles')
        for role, spec in authority['inputs'].items():
            if role == 'decodedGraph': _pin(spec)
            else:
                _keys(spec, ('path', 'pin'), 'Fixed input path/pin required')
                if type(spec['path']) is not str or not os.path.isabs(spec['path']): raise ValueError('Explicit absolute input path')
                _pin(spec['pin'])
        if template['inspection'] != authority['inputs']['inspection']['pin']:
            raise ValueError('Inspection authority pin disagreement')
        if authority['evidenceMode'] == 'ROOT_REVIEWED_METADATA' and authority['inputs'] != ACTUAL_INPUTS:
            raise ValueError('Only exact root-reviewed retained input identities')
        if inventoried:
            directory=authority['inventoryAuthority']['directory']
            if type(directory) is not str: raise ValueError('Fixed inventory directory')
            for role,name in (('storedGraph','evidence-graph.json.gz'),('completed','completed.json'),('sentinel','failure-or-incomplete.json')):
                if os.path.normcase(os.path.abspath(authority['inputs'][role]['path'])) != os.path.normcase(os.path.abspath(os.path.join(directory,name))):
                    raise ValueError('Graph inputs must be exact inventory children')
        stage = 'source'
        source_files=INVENTORY_SOURCE_FILES if inventoried else SOURCE_FILES
        _keys(retained_sources, source_files, 'Exact retained source roles')
        _keys(authority['sourcePins'], source_files, 'Exact reviewed source pins')
        for role, raw in retained_sources.items():
            if type(raw) is not bytes or len(raw) > 65536: raise ValueError('Retained fixed source bound')
            _check_bytes(raw, authority['sourcePins'][role], codec)
        # No adapter is permitted to fall back to its sibling source loader.
        _bundle(modules, codec, output)
        stage = 'authority'
        if type(projection_authority_raw) is not bytes or len(projection_authority_raw) > AUTHORITY_LIMIT:
            raise ValueError('Bounded exact projection authority bytes')
        _check_bytes(projection_authority_raw, authority['projectionAuthority'], codec)
        projection_authority = projector.decode(projection_authority_raw, codec)
        if projection_authority != {'evidenceMode': authority['evidenceMode'], 'graph': authority['inputs']['decodedGraph'], 'counts': expected['counts']}:
            raise ValueError('Projection authority scope disagreement')
        stage = 'input'
        inputs = authority['inputs']
        if inventoried: _inventory_capability(inventory_module)
        inventory_snapshot=inventory_module.inspect_graph_inventory(authority['inventoryAuthority'],codec) if inventoried else None
        def read(role):
            spec = inputs[role]
            return modules['reader'].read_pinned_bytes(spec['path'], spec['pin'], codec)
        completed = projector.decode(read('completed'), codec)
        sentinel = projector.decode(read('sentinel'), codec)
        stored = read('storedGraph')
        inspection_raw = read('inspection')
        stage = 'graph'
        if sentinel != {'status': 'incomplete'} or type(completed) is not dict or completed.get('status') != 'complete' or completed.get('scientificAcceptance') is not False or completed.get('artifact') != 'evidence-graph.json.gz' or completed.get('encoding') != 'gzip' or completed.get('decodedEncoding') != 'ascii-json' or completed.get('storedBytes') != inputs['storedGraph']['pin']['bytes'] or completed.get('storedSha256') != inputs['storedGraph']['pin']['sha256'] or completed.get('decodedBytes') != inputs['decodedGraph']['bytes'] or completed.get('decodedSha256') != inputs['decodedGraph']['sha256']:
            raise ValueError('Graph completion/sentinel/pins disagree')
        decoded = codec.decode_single_gzip(stored, inputs['storedGraph']['pin'], inputs['decodedGraph'])
        stage = 'projection'
        _bundle(modules, codec, output)
        projection = projector.project_technical_targets(decoded, projection_authority, output_limit=authority['projectionLimit'], resource_codec=codec)
        _bundle(modules, codec, output)
        if projection['counts'] != expected['counts'] or len(projection['records']) != sum(expected['counts'].values()):
            raise ValueError('Complete projection census mismatch')
        projection_raw = projector.encode(projection, codec)  # EXTRA complete serialization, never reuse credit
        if len(projection_raw) > authority['projectionLimit']-16384: raise ValueError('Derived projection cap')
        projection_pin = {'bytes': len(projection_raw), 'sha256': _hash(projection_raw, codec)}
        effective = {**template, 'targets': projection_pin}
        stage = 'join'
        _bundle(modules, codec, output)
        result = join.join_technical_source_lines(inspection_raw, projection_raw, effective, resource_codec=codec)
        _bundle(modules, codec, output)
        if result['targetRecordCount'] != sum(expected['counts'].values()) or result['inspectedRowCount'] != expected['rows'] or result['pairCount'] != 5 or len(result['rows']) != expected['rows']*5 or any(value is not False for value in result['claims'].values()):
            raise ValueError('Full row/pair/census/scientific contract')
        # Root-reviewed wrapper checks enforce actual groups; simulated fixtures
        # also bind their exact group census without changing adapter validation.
        inspected = join.bounded_json(inspection_raw, resource_codec=codec)
        inspected = inspected['result'] if authority['evidenceMode'] == 'ROOT_REVIEWED_METADATA' else inspected
        if len(inspected['technicalGroups']) != expected['groups']: raise ValueError('Complete technical group census')
        if inventoried:
            _inventory_capability(inventory_module)
            inventory_module.recheck_graph_inventory(inventory_snapshot,codec)
        stage = 'output'
        sidecar_raw = join.encode(result, codec)  # final publication is another full charge
        sidecar_pin = {'bytes': len(sidecar_raw), 'sha256': _hash(sidecar_raw, codec)}
        receipt = {'status': 'complete', 'scope': 'INNER_ONLY', 'scientificAcceptance': False,
                   'bootstrapSourceGatePassed': False, 'directoryInventoryGatePassed': False,
                   'profile': PROFILE, 'sidecar': sidecar_pin, 'projection': projection_pin,
                   'derivation': {'policy': DERIVATION, 'storedGraph': inputs['storedGraph']['pin'], 'graph': inputs['decodedGraph'], 'projectorSource': authority['sourcePins']['projector'], 'projectionAuthority': authority['projectionAuthority'], 'generatedPinIndependentlyReviewed': False},
                   'authoritySha256': _hash(authority_raw, codec), 'sourcePins': authority['sourcePins'],
                   'logicalBuffersBeforeReceiptEncoding': {'used': codec.budget.used, 'secondaryUsed': codec.budget.secondary_used, 'limit': codec.budget.limit, 'secondaryLimit': codec.budget.secondary_limit},
                   'counts': expected, 'claims': result['claims']}
        if inventoried:
            receipt.update(scope='INNER_WITH_INVENTORY', directoryInventoryGatePassed=True,
                           externalExecutionAndPrepaymentProved=False,
                           inventory={'directory': inventory_snapshot.directory, 'names': list(inventory_module.NAMES),
                                      'namesSha256': inventory_snapshot.names_sha256,
                                      'sourcePin': authority['sourcePins']['inventory'],
                                      'checks': ['before-inputs','after-inputs','before-completion'],
                                      'proof': 'OBSERVATIONAL_NOT_ATOMIC_OR_CONTENT_PIN'})
        incomplete_raw = projector.encode({'status': 'incomplete', 'scope': 'INNER_ONLY', 'scientificAcceptance': False}, codec)
        receipt_raw = projector.encode(receipt, codec)
        if len(sidecar_raw)+len(incomplete_raw)+len(receipt_raw) > authority['publicationLimit']-16384-output.publication.success_used:
            raise ValueError('Aggregate publication plus failure headroom')
        _bundle(modules, codec, output)
        for name, payload in (('incomplete.json', incomplete_raw), ('sidecar.json', sidecar_raw), ('completed.json', receipt_raw)):
            if inventoried and name == 'completed.json':
                _inventory_capability(inventory_module)
                inventory_module.recheck_graph_inventory(inventory_snapshot,codec)
            if not output.publish(name, payload): raise ValueError('Exclusive publication did not complete')
        return receipt
    except Exception as error:
        codec.fail()
        try:
            if not output.publish_failure(stage): error.add_note('Inner failure receipt write was incomplete; no completion is certified.')
        except Exception: error.add_note('Inner failure receipt unavailable; outer ownership/cleanup remains unproved.')
        raise
